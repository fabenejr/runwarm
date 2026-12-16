import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseArgs, promisify } from 'node:util'
import { getBenchmarkFramework } from './frameworks.js'
import { createProject } from '../test/helpers/project.js'
import { measureResources } from './resources.js'

const exec = promisify(execFile)
// instanced: each case gets its own application instance inside a shared worker.
const standardModes = ['per-case', 'per-file', 'pooled', 'instanced']
const supportedModes = standardModes
const { values } = parseArgs({
  options: {
    framework: { type: 'string', default: 'fastify' },
    resources: { type: 'boolean', default: false },
    'type-strip-only': { type: 'boolean', default: true },
    mode: { type: 'string', multiple: true, default: standardModes },
    files: { type: 'string', default: '6' },
    cases: { type: 'string', default: '4' },
    rounds: { type: 'string', default: '3' },
    jobs: { type: 'string', default: '2' },
    workers: { type: 'string', default: '2' },
    // Concurrent cases per worker in the instanced mode; defaults to --jobs.
    instances: { type: 'string' },
    'bootstrap-ms': { type: 'string', default: '150' },
    'timeout-seconds': { type: 'string', default: '120' },
  },
  allowNegative: true,
})
const {
  framework: frameworkId,
  resources: collectResources,
  mode: requestedModes,
  'type-strip-only': typeStripOnly,
  ...numericOptions
} = values
if (collectResources && !['linux', 'win32'].includes(process.platform)) throw new Error('--resources requires Linux or Windows')
for (const mode of requestedModes) {
  if (!supportedModes.includes(mode)) {
    throw new Error('Unknown benchmark mode: ' + mode + '. Expected ' + supportedModes.join(', '))
  }
}
const modes = [...new Set(requestedModes)]
const framework = getBenchmarkFramework(frameworkId)
numericOptions.instances ??= numericOptions.jobs
const settings = Object.fromEntries(Object.entries(numericOptions).map(([key, value]) => {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < (key === 'bootstrap-ms' ? 0 : 1)) {
    throw new Error('Invalid --' + key + ' value: ' + value)
  }
  return [key, number]
}))
const timeout = settings['timeout-seconds'] * 1000
if (timeout > 2_147_483_647) throw new Error('--timeout-seconds is too large')

const metricPrefix = 'runwarm metrics: '

const run0IsPooled = samples => 'queueWait' in samples[0]

function sum(samples) {
  return samples.reduce((total, sample) => total + sample, 0)
}

function summarize(samples) {
  return { count: samples.length, totalMs: sum(samples), maxMs: Math.max(0, ...samples) }
}

function median(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

async function measure(cwd, files, mode) {
  const pooled = mode === 'pooled' || mode === 'instanced'
  const typeScriptArg = typeStripOnly ? '--type-strip-only' : '--no-type-strip-only'
  const tapArgs = ['--jobs=' + settings.jobs, '--disable-coverage', '--reporter=terse', typeScriptArg, ...files]
  const args = pooled
    ? [project.tap, '--app-profile=benchmark/profile.js', '--app-workers=' + settings.workers,
        '--app-instances=' + (mode === 'instanced' ? settings.instances : 1), '--app-metrics', ...tapArgs]
    : [project.tap, ...tapArgs]
  const env = {
    ...process.env,
    BENCHMARK_FRAMEWORK: frameworkId,
    BENCHMARK_MODE: mode,
    BENCHMARK_CASES: String(settings.cases),
    BENCHMARK_BOOTSTRAP_MS: String(settings['bootstrap-ms']),
  }
  delete env.NODE_TEST_CONTEXT
  delete env.TAP
  const startedAt = performance.now()
  const execute = collectResources ? measureResources : exec
  const execution = await execute(process.execPath, args, { cwd, env, timeout, maxBuffer: 8 * 1024 * 1024 }).catch(error => {
    const details = [error.message, error.stdout, error.stderr].filter(Boolean).join('\n')
    throw new Error(framework.name + ' ' + mode + ' benchmark failed\n' + details, { cause: error })
  })
  const { stderr, wallMs = performance.now() - startedAt } = execution
  const run = { mode, wallMs, testProcesses: files.length }
  if (execution.resources) run.resources = execution.resources
  if (pooled) {
    const line = stderr.split(/\r?\n/).find(line => line.startsWith(metricPrefix))
    assert.ok(line, 'Missing pool metrics')
    const metrics = JSON.parse(line.slice(metricPrefix.length))
    assert.ok(metrics.bootstrap.count >= 1 && metrics.bootstrap.count <= settings.workers)
    assert.equal(metrics.workersStarted, metrics.bootstrap.count)
    assert.equal(metrics.queueWait.count, settings.files * settings.cases)
    assert.equal(metrics.reset.count, settings.files * settings.cases)
    return { ...run, ...metrics }
  }

  const samples = await Promise.all(files.map(async (_, index) =>
    JSON.parse(await readFile(join(cwd, 'sample-' + index + '.json'), 'utf8'))))
  const bootstrap = summarize(samples.flatMap(sample => sample.bootstrap))
  const reset = summarize(samples.flatMap(sample => sample.reset))
  assert.equal(bootstrap.count, mode === 'per-file' ? settings.files : settings.files * settings.cases)
  assert.equal(reset.count, settings.files * settings.cases)
  return {
    ...run, bootstrap, reset,
    maxAppProcessRssKiB: Math.max(...samples.map(sample => sample.maxAppProcessRssKiB)),
  }
}

// The plugin is measured the way users install it: packed, installed and built.
const project = await createProject()
const cwd = project.dir
const require = createRequire(join(cwd, 'package.json'))
try {
  const files = Array.from({ length: settings.files }, (_, index) => 'order-' + index + '.test.mjs')
  await Promise.all(files.map((file, index) => writeFile(join(cwd, file),
    "import { runFile } from './benchmark/case.js'\nawait runFile(" + index + ')\n')))
  const runs = []
  for (let round = 0; round < settings.rounds; round++) {
    for (let offset = 0; offset < modes.length; offset++) {
      const mode = modes[(round + offset) % modes.length]
      runs.push({ round: round + 1, ...await measure(cwd, files, mode) })
    }
  }
  const summary = modes.map(mode => {
    const samples = runs.filter(run => run.mode === mode)
    const resources = collectResources ? {
      medianCpuSeconds: median(samples.map(run => run.resources.cpuSeconds)),
      medianPeakTreePssKiB: median(samples.map(run => run.resources.peakTreePssKiB)),
      // Whole tap process tree, and only the RunWarm application workers in it.
      medianPeakTreeMemoryKiB: median(samples.map(run => run.resources.peakTreeMemoryKiB)),
      medianPeakAppMemoryKiB: median(samples.map(run => run.resources.peakAppMemoryKiB)),
      memoryKind: samples[0].resources.memoryKind,
    } : undefined
    return {
      mode,
      medianWallMs: median(samples.map(run => run.wallMs)),
      medianBootstraps: median(samples.map(run => run.bootstrap.count)),
      medianTestProcesses: median(samples.map(run => run.testProcesses)),
      medianBootstrapTotalMs: median(samples.map(run => run.bootstrap.totalMs)),
      medianQueueWaitTotalMs: run0IsPooled(samples) ? median(samples.map(run => run.queueWait.totalMs)) : null,
      medianResetTotalMs: median(samples.map(run => run.reset.totalMs)),
      maxAppProcessRssKiB: Math.max(...samples.map(run => run.maxAppProcessRssKiB)),
      resources,
    }
  })
  console.log(JSON.stringify({
    framework: {
      id: frameworkId,
      name: framework.name,
      version: require(framework.packageName + '/package.json').version,
      ...(frameworkId === 'sqlite' && { sqlite: process.versions.sqlite }),
    },
    settings: { ...settings, 'type-strip-only': typeStripOnly },
    node: process.version, tap: require('tap/package.json').version, platform: process.platform, summary, runs,
  }, null, 2))
} finally {
  await project.remove()
}
