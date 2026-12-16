import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as nodeModule from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import selfsigned from 'selfsigned'
import { Pool } from '../src/pool.js'
import { createProject } from './helpers/project.js'

// The tap plugin build creates symlinks, which Windows only allows with
// developer mode or elevation. CI must never skip.
function canSymlink() {
  const dir = fs.mkdtempSync(join(tmpdir(), 'runwarm-link-'))
  try {
    fs.mkdirSync(join(dir, 'target'))
    fs.symlinkSync(join(dir, 'target'), join(dir, 'link'), 'dir')
    return true
  } catch (error) {
    if (error.code === 'EPERM' && !process.env.CI) return false
    throw error
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const skip = canSymlink() ? false : 'symlinks are not permitted on this host'

const alive = pid => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

test('queued reservations keep FIFO order through cancellation and shutdown', async () => {
  const pool = new Pool('', 1, undefined, 10000)
  const slot = pool.entries[0]
  slot.worker = { alive: true, async retire() {} }
  const clients = Array.from({ length: 5 }, () => new AbortController())
  const order = []
  const requests = clients.map(({ signal }, index) => pool.acquire(signal).then(entry => {
    order.push(index)
    return entry
  }))
  const held = await requests[0]
  clients[2].abort()
  await assert.rejects(requests[2], { name: 'AbortError' })
  pool.release(held)
  pool.release(await requests[1])
  const next = await requests[3]
  assert.deepEqual(order, [0, 1, 3])
  const rejected = assert.rejects(requests[4], /Pool is closing/)
  await pool.close()
  await rejected
  pool.release(next)
  assert.equal(pool.leased, 0)
  assert.equal(pool.waiters.size, 0)
})

for (const first of ['sync', 'throw', 'reject']) {
  test('worker drains outstanding instances on stop with dispose mode ' + first, async t => {
    const dir = await mkdtemp(join(tmpdir(), 'runwarm-stop-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const profile = join(dir, 'profile.mjs')
    await writeFile(profile, `
      import { appendFileSync } from 'node:fs'
      const record = event => appendFileSync(new URL('./events', import.meta.url), event + '\\n')
      export default {
        instance() { return { url: 'http://127.0.0.1' } },
        dispose(shared, instance, { caseName }) {
          record(caseName)
          if (caseName === 'throw') throw new Error('sync failure')
          if (caseName === 'reject') return Promise.reject(new Error('async failure'))
        },
        shutdown() {
          record('shutdown')
          if (${first === 'throw'}) throw new Error('secondary shutdown failure')
        },
      }
    `)
    const pool = new Pool(pathToFileURL(profile).href, 1, undefined, 10000, 2)
    try {
      for (const name of [first, 'second']) {
        const slot = await pool.acquire(new AbortController().signal)
        await pool.openCase(slot, name)
      }
    } finally {
      if (first === 'sync') await pool.close()
      else await assert.rejects(pool.close(), { message: first === 'throw' ? 'sync failure' : 'async failure' })
    }
    assert.equal(await readFile(join(dir, 'events'), 'utf8'), first + '\nsecond\nshutdown\n')
  })
}

describe('runwarm tap plugin', { skip }, () => {
  let project
  before(async () => { project = await createProject() })
  after(async () => { await project?.remove() })

  async function scenario(t) {
    const dir = await mkdtemp(join(tmpdir(), 'runwarm-case-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const log = join(dir, 'events.jsonl')
    const env = { ...process.env, FIXTURE_LOG: log, FIXTURE_FRAMEWORK: 'fastify' }
    delete env.NODE_TEST_CONTEXT
    const events = async () => (await readFile(log, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return ''
      throw error
    })).split('\n').filter(Boolean).map(line => JSON.parse(line))
    return { dir, env, events }
  }

  // Resolves with the exit code instead of rejecting, so failures can be asserted.
  const tap = (args, env) => new Promise(resolve => {
    execFile(process.execPath, [project.tap, ...args], { cwd: project.dir, env, timeout: 90_000 },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, killed: error?.killed, output: stdout + stderr, stdout, stderr }))
  })

  const runArgs = (files, { profile = 'test/fixtures/audited-profile.js', workers = 1, extra = [] } = {}) => [
    '--disable-coverage', '--reporter=tap', '--jobs=2', '--app-profile=' + profile,
    '--app-workers=' + workers, ...extra, ...files,
  ]
  const fixtures = (...names) => names.map(name => 'test/fixtures/' + name + '.tap.js')
  const passed = result => assert.equal(result.code, 0, result.output)
  const failed = (result, message) => {
    assert.ok(!result.killed, 'tap hung\n' + result.output)
    assert.notEqual(result.code, 0, result.output)
    assert.match(result.output, message)
  }

  // Writes a throwaway file inside the project and returns its relative path.
  async function source(name, content) {
    await mkdir(join(project.dir, 'cases'), { recursive: true })
    await writeFile(join(project.dir, 'cases', name), content)
    return 'cases/' + name
  }
  const passingCase = () => source('basic.test.js', `
    import t from 'tap'
    t.test('creates the first order', t => t.withApp(async ({ url }) => {
      const response = await fetch(new URL('/orders', url), { method: 'POST' })
      t.same(await response.json(), { id: 1 })
    }))
  `)

  test('tap --changed selects only consumers of worker imports', async t => {
    const { env } = await scenario(t)
    const file = await passingCase()
    const other = await source('unrelated.test.js', "import t from 'tap'; t.pass('unrelated')")
    const dep = await source('worker-only.js', 'export const value = 1')
    const profile = await source('tracked.js', `
      import './worker-only.js'
      export { default } from '../examples/fastify/profile.js'
    `)
    const args = runArgs([file, other], { profile, extra: ['--app-track-imports'] })
    const initial = await tap(args, env)
    if (!nodeModule.registerHooks) {
      failed(initial, /app-track-imports requires Node.js/)
      return
    }
    passed(initial)
    const unchanged = await tap(['--changed', ...args], env)
    passed(unchanged)
    assert.match(unchanged.output, /No new tests to run/)
    await source('worker-only.js', 'export const value = 2')
    const changed = await tap(['--changed', ...args], env)
    passed(changed)
    assert.match(changed.output, /creates the first order/)
    assert.doesNotMatch(changed.output, /unrelated/)
    await rm(join(project.dir, dep))
    const deleted = await tap(['list', '--changed', ...args], env)
    passed(deleted)
    assert.match(deleted.output, /basic\.test\.js/)
    assert.doesNotMatch(deleted.output, /unrelated/)
  })

  test('app-coverage includes the HTTP handler in the tap report', async t => {
    const { env } = await scenario(t)
    const file = await passingCase()
    passed(await tap(['--app-profile=examples/fastify/profile.js', '--app-coverage',
      '--coverage-report=json', '--allow-incomplete-coverage', '--reporter=tap', file], env))
    const report = JSON.parse(await readFile(join(project.dir, '.tap/report/coverage-final.json'), 'utf8'))
    const entry = Object.values(report).find(item => item.path.replaceAll('\\', '/').endsWith('/examples/fastify/profile.js'))
    assert.ok(entry, 'profile is included in the coverage report')
    const lines = (await readFile(entry.path, 'utf8')).split('\n')
    const handler = Object.keys(entry.statementMap).find(id =>
      lines[entry.statementMap[id].start.line - 1].includes('orders.push('))
    assert.ok(entry.s[handler] > 0, 'POST handler executed')
  })

  for (const framework of ['https', 'fastify']) {
    test(framework + ' reuses one app across two files and resets each case', async t => {
      const { dir, env, events } = await scenario(t)
      env.FIXTURE_FRAMEWORK = framework
      if (framework === 'https') {
        const pair = await selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
          algorithm: 'sha256',
          extensions: [{ name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }] }],
        })
        env.EXAMPLE_TLS_CERT = join(dir, 'cert.pem')
        env.EXAMPLE_TLS_KEY = join(dir, 'key.pem')
        env.NODE_EXTRA_CA_CERTS = env.EXAMPLE_TLS_CERT
        await writeFile(env.EXAMPLE_TLS_CERT, pair.cert)
        await writeFile(env.EXAMPLE_TLS_KEY, pair.private, { mode: 0o600 })
      }
      passed(await tap(runArgs(fixtures('customer', 'merchant')), env))
      const rows = await events()
      assert.deepEqual(rows.map(row => row.event), ['start', 'prepare', 'reset', 'prepare', 'reset', 'stop'])
      assert.equal(new Set(rows.map(row => row.pid)).size, 1)
    })
  }

  test('t.withApp reuses the app and reports metrics', async t => {
    const { env, events } = await scenario(t)
    const file = await passingCase()
    const result = await tap(runArgs([file], { extra: ['--app-metrics'] }), env)
    passed(result)
    const report = JSON.parse(/^runwarm metrics: (.+)$/m.exec(result.stderr)[1])
    assert.equal(report.workersStarted, 1)
    assert.equal(report.reset.count, 1)
    const rows = await events()
    assert.deepEqual(rows.map(row => row.event), ['start', 'prepare', 'reset', 'stop'])
    assert.equal(rows[0].sessionEnv, false)
    assert.equal(rows[1].caseName, file + ' > creates the first order')
  })

  test('a failed reset stops and retires the worker', async t => {
    const { env, events } = await scenario(t)
    passed(await tap(runArgs(fixtures('recovery')), env))
    const rows = await events()
    assert.deepEqual(rows.map(row => row.event), ['start', 'prepare', 'reset', 'stop', 'start', 'prepare', 'reset', 'stop'])
    const starts = rows.filter(row => row.event === 'start')
    assert.equal(starts.length, 2)
    assert.notEqual(starts[0].workerId, starts[1].workerId)
  })

  test('two workers handle overlapping clients', async t => {
    const { env, events } = await scenario(t)
    passed(await tap(runArgs(fixtures('concurrency'), { workers: 2 }), env))
    assert.equal(new Set((await events()).filter(row => row.event === 'start').map(row => row.pid)).size, 2)
  })

  const isolatedProfile = 'test/fixtures/isolated-profile.js'

  test('an isolated profile serves concurrent cases from one worker, each with its own instance', async t => {
    const { env, events } = await scenario(t)
    const result = await tap(runArgs(fixtures('isolated', 'customer'), {
      profile: isolatedProfile, extra: ['--app-instances=4', '--app-metrics'],
    }), env)
    passed(result)
    const report = JSON.parse(/^runwarm metrics: (.+)$/m.exec(result.stderr)[1])
    assert.equal(report.workersStarted, 1)
    assert.ok(report.peakConcurrentCases >= 3, 'cases did not overlap: ' + report.peakConcurrentCases)
    assert.equal(report.reset.count, 4)
    assert.equal(report.isolationWarnings, 0)
    assert.ok(report.profileImport.count === 1 && report.processStart.count === 1)
    const rows = await events()
    assert.deepEqual(rows.filter(row => row.event === 'boot').length, 1)
    const opened = rows.filter(row => row.event === 'instance').map(row => row.instanceId)
    assert.equal(new Set(opened).size, 4)
    assert.deepEqual(rows.filter(row => row.event === 'dispose').map(row => row.instanceId).toSorted(), opened.toSorted())
    assert.equal(rows.at(-1).event, 'shutdown')
    assert.equal(new Set(rows.map(row => row.pid)).size, 1)
  })

  test('a disconnected isolated case disposes its instance and keeps the worker', async t => {
    const { env, events } = await scenario(t)
    const file = await source('abandon-isolated.test.js', `
      import t from 'tap'
      import { fork } from 'node:child_process'
      import { once } from 'node:events'
      import { withApp } from 'runwarm'
      t.test('an abandoned case leaves the worker in service', async t => {
        const child = fork(new URL('../test/fixtures/abandon.js', import.meta.url), {
          stdio: ['ignore', 'inherit', 'inherit', 'ipc'], execArgv: [],
        })
        const [worker] = await once(child, 'message')
        await once(child, 'exit')
        await withApp('next client', async ({ url, workerId }) => {
          t.equal(workerId, worker)
          t.same(await (await fetch(new URL('/orders', url))).json(), [])
        })
      })
    `)
    passed(await tap(runArgs([file], { profile: isolatedProfile, extra: ['--app-instances=2'] }), env))
    // The abandoned instance may be disposed while the next case already has its own.
    const rows = await events()
    const count = event => rows.filter(row => row.event === event).length
    assert.deepEqual([count('boot'), count('instance'), count('dispose')], [1, 2, 2])
    assert.equal(rows.at(-1).event, 'shutdown')
    assert.equal(new Set(rows.map(row => row.pid)).size, 1)
  })

  test('a failed instance discards the worker and the next case gets a fresh one', async t => {
    const { env, events } = await scenario(t)
    const file = await source('broken-instance.test.js', `
      import t from 'tap'
      import { withApp } from 'runwarm'
      await t.test('broken instance', async t => {
        await t.rejects(withApp(t.name, () => {}), /fixture instance failed/)
      })
      await t.test('next case', t => t.withApp(async ({ url }) => t.equal((await fetch(new URL('/orders', url))).status, 200)))
    `)
    passed(await tap(runArgs([file], { profile: isolatedProfile, extra: ['--app-instances=2'] }), env))
    const rows = await events()
    assert.equal(rows.filter(row => row.event === 'boot').length, 2)
    assert.equal(new Set(rows.map(row => row.pid)).size, 2)
  })

  test('app-instances above 1 with a start/reset/stop profile fails the case', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { extra: ['--app-instances=2'] }), env),
      /app-instances above 1 needs a profile with instance and dispose hooks/)
  })

  test('an invalid instance count fails the run', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { extra: ['--app-instances=0'] }), env), /app-instances must be a positive integer/)
  })

  test('a disconnected client releases the slot and forces a fresh worker', async t => {
    const { env, events } = await scenario(t)
    passed(await tap(runArgs(fixtures('disconnect')), env))
    assert.deepEqual((await events()).map(row => row.event), ['start', 'prepare', 'stop', 'start', 'prepare', 'reset', 'stop'])
  })

  test('a worker that dies during a case is replaced', async t => {
    const { env } = await scenario(t)
    const file = await source('crash.test.js', `
      import t from 'tap'
      let first
      await t.test('kills its worker', async t => {
        const error = await t.withApp(async ({ url, workerId }) => {
          first = workerId
          await fetch(new URL('/crash', url)).catch(() => {})
        }).catch(error => error)
        t.match(error.message, /Worker/)
      })
      await t.test('gets a replacement', t => t.withApp(({ workerId }) => t.not(workerId, first)))
    `)
    const profile = await source('crash-profile.js', `
      import Fastify from 'fastify'
      export default {
        async start() {
          const server = Fastify()
          server.get('/crash', () => process.exit(7))
          return { server, url: await server.listen({ host: '127.0.0.1', port: 0 }) }
        },
        reset() {},
        stop: ({ server }) => server.close(),
      }
    `)
    passed(await tap(runArgs([file], { profile }), env))
  })

  test('a hook that exceeds app-timeout discards its worker', async t => {
    const { env } = await scenario(t)
    const profile = await source('slow-profile.js', `
      import { setTimeout } from 'node:timers/promises'
      export default {
        async start() {
          await setTimeout(10_000)
          return { url: 'http://127.0.0.1:1' }
        },
        reset() {},
        stop() {},
      }
    `)
    const startedAt = performance.now()
    failed(await tap(runArgs([await passingCase()], { profile, extra: ['--app-timeout=1'] }), env), /Worker timeout during prepare/)
    assert.ok(performance.now() - startedAt < 9_000, 'the run waited for the slow start')
  })

  test('a missing profile fails the run', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { profile: 'cases/nope.js' }), env), /app-profile not found/)
  })

  for (const [name, content, message] of [
    ['without the required hooks', 'export default { start() {} }', /Missing profile hook: reset/],
    ['whose start throws', "export default { start() { throw new Error('no database') }, reset() {}, stop() {} }", /no database/],
    ['that cannot be imported', "import 'does-not-exist'", /does-not-exist/],
  ]) {
    test('a profile ' + name + ' fails the test without hanging', async t => {
      const { env } = await scenario(t)
      const profile = await source('bad-profile.js', content)
      failed(await tap(runArgs([await passingCase()], { profile }), env), message)
    })
  }

  test('an invalid worker count fails the run', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { workers: 0 }), env), /app-workers must be a positive integer/)
  })

  test('an invalid timeout fails the run', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { extra: ['--app-timeout=0'] }), env), /app-timeout must be a positive number/)
  })

  test('t.withApp without a profile explains how to configure it', async t => {
    const { env } = await scenario(t)
    failed(await tap(['--disable-coverage', '--reporter=tap', await passingCase()], env), /RunWarm is idle.*set app-profile/)
  })

  test('withApp outside the tap runner says the plugin is missing', async t => {
    const { env } = await scenario(t)
    for (const name of ['RUNWARM_SOCKET', 'RUNWARM_TOKEN', 'RUNWARM_IDLE']) delete env[name]
    const file = await source('outside.js', `
      import { withApp } from 'runwarm'
      await withApp('outside', () => {}).catch(error => console.log(error.message))
    `)
    const output = await new Promise((resolve, reject) => {
      execFile(process.execPath, [file], { cwd: project.dir, env }, (error, stdout) => error ? reject(error) : resolve(stdout))
    })
    assert.match(output, /RunWarm is not running.*tap plugin add runwarm\/plugin/)
  })

  test('metrics count failed resets and discarded workers', async t => {
    const { env } = await scenario(t)
    const result = await tap(runArgs(fixtures('recovery'), { extra: ['--app-metrics'] }), env)
    passed(result)
    const report = JSON.parse(/^runwarm metrics: (.+)$/m.exec(result.stderr)[1])
    assert.equal(report.workersStarted, 2)
    assert.equal(report.workersDiscarded, 1)
    assert.equal(report.resetFailures, 1)
    assert.equal(report.prepare.count, 2)
  })

  test('app-prewarm starts the application before the first test asks for it', async t => {
    const { dir, env } = await scenario(t)
    const profile = await source('warm-profile.js', `
      import { createServer } from 'node:http'
      import { once } from 'node:events'
      import { setTimeout } from 'node:timers/promises'
      export default {
        async start() {
          await setTimeout(1500)
          const server = createServer((_request, response) => response.end('ok'))
          server.listen(0, '127.0.0.1')
          await once(server, 'listening')
          return { server, url: 'http://127.0.0.1:' + server.address().port }
        },
        reset() {},
        stop: ({ server }) => new Promise(resolve => server.close(resolve)),
      }
    `)
    // The case waits longer than the start takes, so only a warm worker is ready on arrival.
    const file = await source('late.test.js', `
      import t from 'tap'
      import { setTimeout } from 'node:timers/promises'
      t.test('asks late', async t => {
        await setTimeout(3000)
        await t.withApp(async ({ url }) => t.equal(await (await fetch(url)).text(), 'ok'))
      })
    `)
    const metricsFile = join(dir, 'metrics.json')
    passed(await tap(runArgs([file], { profile, extra: ['--app-prewarm=1', '--app-metrics-file=' + metricsFile] }), env))
    const report = JSON.parse(await readFile(metricsFile, 'utf8'))
    assert.equal(report.workersStarted, 1)
    assert.ok(report.bootstrap.totalMs >= 1400, 'the application did not start through the profile')
    assert.ok(report.prepare.maxMs < 1000, 'the case waited for the start: ' + report.prepare.maxMs)
  })

  test('an unwritable metrics file does not fail the run', async t => {
    const { env } = await scenario(t)
    const missing = join(project.dir, 'no-such-dir', 'metrics.json')
    passed(await tap(runArgs([await passingCase()], { extra: ['--app-metrics-file=' + missing] }), env))
  })

  test('an invalid prewarm count fails the run', async t => {
    const { env } = await scenario(t)
    failed(await tap(runArgs([await passingCase()], { extra: ['--app-prewarm=-1'] }), env), /app-prewarm must be a non-negative integer/)
  })

  test('options are read from .taprc, also by list and replay', async t => {
    const { env, events } = await scenario(t)
    const rc = join(project.dir, '.taprc')
    const original = await readFile(rc, 'utf8')
    t.after(() => writeFile(rc, original))
    await writeFile(rc, original + '\napp-profile: test/fixtures/audited-profile.js\ndisable-coverage: true\n')
    const file = await passingCase()
    passed(await tap(['--reporter=tap', file], env))
    assert.equal((await events()).filter(row => row.event === 'reset').length, 1)
    for (const command of ['list', 'replay']) {
      const result = await tap([command, '--reporter=tap', file], env)
      assert.ok(!result.killed, command + ' hung\n' + result.output)
      passed(result)
    }
  })

  test('simultaneous runs keep separate pools', async t => {
    const first = await scenario(t)
    const second = await scenario(t)
    const file = await passingCase()
    for (const result of await Promise.all([first, second].map(run => tap(runArgs([file]), run.env)))) passed(result)
    for (const run of [first, second]) {
      assert.deepEqual((await run.events()).map(row => row.event), ['start', 'prepare', 'reset', 'stop'])
    }
  })

  for (const signal of ['SIGINT', 'SIGTERM']) {
    test(signal + ' on the runner leaves no worker or socket behind', async t => {
      const { dir, env, events } = await scenario(t)
      // Isolates the socket directory the plugin creates on Unix.
      env.TMPDIR = dir
      const file = await source('wait.test.js', `
        import t from 'tap'
        t.test('waits', t => t.withApp(() => new Promise(resolve => setTimeout(resolve, 60_000))))
      `)
      const runner = spawn(process.execPath, [project.tap, ...runArgs([file])], { cwd: project.dir, env, stdio: 'ignore' })
      t.after(() => runner.kill('SIGKILL'))
      const exited = new Promise(resolve => runner.once('exit', resolve))
      let worker
      for (let attempt = 0; !worker && attempt < 300; attempt++) {
        await delay(100)
        worker = (await events()).find(row => row.event === 'prepare')?.pid
      }
      assert.ok(worker, 'the worker never started')
      runner.kill(signal)
      await exited
      for (let attempt = 0; alive(worker) && attempt < 100; attempt++) await delay(100)
      assert.ok(!alive(worker), 'orphan worker ' + worker)
      if (process.platform !== 'win32') {
        assert.deepEqual((await readdir(dir)).filter(name => name.startsWith('runwarm-')), [])
      }
    })
  }
})
