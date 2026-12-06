import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const sampleIntervalMs = 100

// PSS of one process, and whether it is a RunWarm application worker.
async function readPss(pid) {
  try {
    const [stats, commandLine] = await Promise.all([
      readFile('/proc/' + pid + '/smaps_rollup', 'utf8'),
      readFile('/proc/' + pid + '/cmdline', 'utf8'),
    ])
    const pss = Number(/^Pss:\s+(\d+) kB$/m.exec(stats)?.[1] ?? 0)
    return { pss, worker: /runwarm.*worker\.js/.test(commandLine) }
  } catch (error) {
    // A process can exit after ps lists it.
    if (error.code === 'ENOENT' || error.code === 'ESRCH') return { pss: 0, worker: false }
    throw error
  }
}

async function sampleTreePss(rootPid) {
  const { stdout } = await exec('/usr/bin/ps', ['-e', '-o', 'pid=,ppid='])
  const children = new Map()
  for (const match of stdout.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)) {
    const [, pid, parent] = match
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(pid)
  }
  const tree = [String(rootPid)]
  for (const pid of tree) tree.push(...(children.get(pid) ?? []))
  const memory = await Promise.all(tree.map(readPss))
  return {
    tree: memory.reduce((total, { pss }) => total + pss, 0),
    app: memory.reduce((total, { pss, worker }) => total + (worker ? pss : 0), 0),
  }
}

export function measureResources(command, args, options) {
  if (process.platform === 'win32') return measureWindowsResources(command, args, options)
  return measureLinuxResources(command, args, options)
}

// One PowerShell process samples every process with CIM and prints one line per
// sample: pid, parent pid, private bytes, CPU time in 100 ns units and whether the
// process is a RunWarm application worker.
const windowsSampler = `
while ($true) {
  $rows = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,PrivatePageCount,KernelModeTime,UserModeTime,CommandLine |
    ForEach-Object { '{0} {1} {2} {3} {4}' -f $_.ProcessId, $_.ParentProcessId, $_.PrivatePageCount, ($_.KernelModeTime + $_.UserModeTime), [int]($_.CommandLine -like '*runwarm*worker.js*') }
  [Console]::Out.WriteLine($rows -join ';')
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 50
}`

// Windows has no per-tree CPU accounting outside job objects, so CPU time is the
// last sampled value of every process in the tree. A process loses the CPU it used
// after its last sample, so the total slightly undercounts short-lived processes.
// Memory is private bytes (commit charge), not PSS.
async function measureWindowsResources(command, args, options) {
  const sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', windowsSampler], {
    stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
  })
  const startedAt = performance.now()
  const execution = exec(command, args, options)
  const rootPid = String(execution.child.pid)
  const cpuTicks = new Map()
  let peakTreeMemoryKiB = 0
  let peakAppMemoryKiB = 0
  let memorySamples = 0
  createInterface({ input: sampler.stdout }).on('line', line => {
    const children = new Map()
    const rows = new Map()
    for (const row of line.split(';')) {
      const [pid, parent, privateBytes, ticks, worker] = row.split(' ')
      rows.set(pid, { privateBytes: Number(privateBytes), ticks: Number(ticks), worker: worker === '1' })
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(pid)
    }
    if (!rows.has(rootPid)) return
    const tree = [rootPid]
    for (const pid of tree) tree.push(...(children.get(pid) ?? []).filter(child => child !== pid))
    let treeBytes = 0
    let appBytes = 0
    for (const pid of tree) {
      const { privateBytes, ticks, worker } = rows.get(pid)
      treeBytes += privateBytes
      if (worker) appBytes += privateBytes
      cpuTicks.set(pid, Math.max(cpuTicks.get(pid) ?? 0, ticks))
    }
    peakTreeMemoryKiB = Math.max(peakTreeMemoryKiB, treeBytes / 1024)
    peakAppMemoryKiB = Math.max(peakAppMemoryKiB, appBytes / 1024)
    memorySamples++
  })
  try {
    const completed = await execution
    const wallMs = performance.now() - startedAt
    assert.ok(memorySamples > 0, 'No process tree memory samples collected')
    const cpuSeconds = [...cpuTicks.values()].reduce((total, ticks) => total + ticks, 0) / 1e7
    return {
      ...completed,
      wallMs,
      resources: { cpuSeconds, peakTreeMemoryKiB, peakAppMemoryKiB, memoryKind: 'private', memorySamples },
    }
  } finally {
    sampler.kill()
  }
}

async function measureLinuxResources(command, args, options) {
  assert.equal(process.platform, 'linux', '--resources requires Linux, procps, GNU time and GNU timeout, or Windows')
  const cpuPath = join(options.cwd, 'cpu-seconds.txt')
  const execution = exec('/usr/bin/timeout', [
    '--kill-after=5s', (options.timeout / 1000) + 's', '/usr/bin/time', '--format=%U %S', '--output=' + cpuPath,
    '--', command, ...args,
  ], { ...options, env: { ...options.env, LC_ALL: 'C' }, timeout: 0 })

  let wallMs
  let peakTreePssKiB = 0
  let peakAppMemoryKiB = 0
  let memorySamples = 0
  const startedAt = performance.now()
  const stopSampling = new AbortController()
  const result = execution.finally(() => {
    wallMs = performance.now() - startedAt
    stopSampling.abort()
  })
  const sampler = (async () => {
    while (!stopSampling.signal.aborted) {
      const sample = await sampleTreePss(execution.child.pid)
      if (sample.tree > 0) {
        peakTreePssKiB = Math.max(peakTreePssKiB, sample.tree)
        peakAppMemoryKiB = Math.max(peakAppMemoryKiB, sample.app)
        memorySamples++
      }
      await delay(sampleIntervalMs, undefined, { signal: stopSampling.signal }).catch(error => {
        if (error.name !== 'AbortError') throw error
      })
    }
  })()
  const [completed, sampled] = await Promise.allSettled([result, sampler])
  if (completed.status === 'rejected') throw completed.reason
  if (sampled.status === 'rejected') throw sampled.reason
  const cpu = (await readFile(cpuPath, 'utf8')).trim().split(/\s+/).map(Number)
  assert.ok(cpu.length === 2 && cpu.every(value => Number.isFinite(value) && value >= 0), 'Invalid CPU sample')
  assert.ok(memorySamples > 0, 'No process tree memory samples collected')
  const [cpuUserSeconds, cpuSystemSeconds] = cpu
  return {
    ...completed.value,
    wallMs,
    resources: {
      cpuUserSeconds,
      cpuSystemSeconds,
      cpuSeconds: cpuUserSeconds + cpuSystemSeconds,
      peakTreePssKiB,
      peakTreeMemoryKiB: peakTreePssKiB,
      peakAppMemoryKiB,
      memoryKind: 'pss',
      memorySamples,
      sampleIntervalMs,
    },
  }
}
