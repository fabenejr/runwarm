// node-tap plugin. The tap runner hosts the application pool and
// test files reach it through t.withApp().
import { randomBytes } from 'node:crypto'
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { withApp } from './client.js'
import { startCoordinator } from './coordinator.js'
import { createRunMetrics } from './metrics.js'

export const config = {
  'app-profile': {
    type: 'string',
    description: 'Module whose default export is a RunWarm application profile',
  },
  'app-workers': {
    type: 'number',
    default: 1,
    description: 'Maximum number of warm application workers',
  },
  'app-coverage': {
    type: 'boolean',
    description: 'Include application worker V8 coverage in the tap report',
  },
  'app-track-imports': {
    type: 'boolean',
    description: 'Track worker imports for tap --changed (requires Node module.registerHooks)',
  },
  'app-metrics': {
    type: 'boolean',
    description: 'Print pool metrics to stderr when the run ends',
  },
  'app-metrics-file': {
    type: 'string',
    description: 'Write the pool metrics as JSON to this file when the run ends',
  },
  'app-prewarm': {
    type: 'number',
    default: 0,
    description: 'Number of application workers to start before the first test asks for one',
  },
  'app-instances': {
    type: 'number',
    default: 1,
    description: 'Cases each worker serves at the same time, each with its own application instance. Above 1 needs a profile with instance and dispose hooks',
  },
  'app-timeout': {
    type: 'number',
    default: 30,
    description: 'Seconds each profile hook may take before its worker is discarded',
  },
}

function host(t) {
  const profile = process.env.TAP_APP_PROFILE
  if (!profile) {
    // Lets withApp() tell a loaded plugin without a profile from a missing plugin.
    process.env.RUNWARM_IDLE = '1'
    return
  }
  const size = Number(process.env.TAP_APP_WORKERS || 1)
  if (!Number.isSafeInteger(size) || size < 1) throw new Error('app-workers must be a positive integer')
  const timeoutMs = Number(process.env.TAP_APP_TIMEOUT || 30) * 1000
  // setTimeout() treats delays above 2^31 - 1 ms as 1 ms.
  if (!(timeoutMs > 0 && timeoutMs <= 2_147_483_647)) {
    throw new Error('app-timeout must be a positive number of seconds up to 2147483')
  }
  const file = resolve(profile)
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('app-profile not found: ' + file)
  }
  const prewarm = Number(process.env.TAP_APP_PREWARM || 0)
  if (!Number.isSafeInteger(prewarm) || prewarm < 0) throw new Error('app-prewarm must be a non-negative integer')
  const instances = Number(process.env.TAP_APP_INSTANCES || 1)
  if (!Number.isSafeInteger(instances) || instances < 1) throw new Error('app-instances must be a positive integer')
  const metricsFile = process.env.TAP_APP_METRICS_FILE ? resolve(process.env.TAP_APP_METRICS_FILE) : undefined
  const printMetrics = process.env.TAP_APP_METRICS === '1'
  const metrics = printMetrics || metricsFile ? createRunMetrics() : undefined

  // Plugins load synchronously and the runner copies process.env right after,
  // so the address and token are chosen here instead of read back from listen().
  const dir = process.platform === 'win32' ? undefined : join(tmpdir(), 'runwarm-' + randomBytes(8).toString('hex'))
  const path = dir ? join(dir, 'pool.sock') : '\\\\.\\pipe\\runwarm-' + randomBytes(16).toString('hex')
  const token = randomBytes(32).toString('hex')
  process.env.RUNWARM_SOCKET = path
  process.env.RUNWARM_TOKEN = token

  // With no changed tests tap returns without running teardown. Start only when
  // tap queues a file, after registering its reporter but before spawning tests.
  t.once('subtestAdd', () => {
    if (dir) mkdirSync(dir, { mode: 0o700 })
    const pool = startCoordinator(pathToFileURL(file).href, size, metrics, { path, token, timeoutMs, prewarm, instances })
    pool.catch(() => {}) // Reported by closePool.
    t.t.teardown(() => closePool(pool))
  })

  async function closePool(pool) {
    try {
      await (await pool).close()
    } finally {
      if (dir) rmSync(dir, { recursive: true, force: true })
      if (metrics) {
        const report = JSON.stringify(metrics.report())
        if (printMetrics) process.stderr.write('runwarm metrics: ' + report + '\n')
        // A report that cannot be written must not fail the run or hide a pool shutdown error.
        if (metricsFile) {
          try {
            writeFileSync(metricsFile, report + '\n')
          } catch (error) {
            process.stderr.write('runwarm: cannot write app-metrics-file: ' + error.message + '\n')
          }
        }
      }
    }
  }
}

// The test file followed by the names of the test and its parents, so cases with
// the same name in different files stay apart. tap's own fullname also includes
// the name of the root test, which is always "TAP".
function caseName(test) {
  const names = []
  let root = test
  for (; root.parent; root = root.parent) names.unshift(root.name)
  const suffix = ' > ' + root.name
  const file = root.fullname.endsWith(suffix) ? root.fullname.slice(0, -suffix.length) : root.fullname
  return [file, ...names].join(' > ')
}

export function plugin(t, opts) {
  if (opts?.context === Symbol.for('tap.isRunner')) host(t)
  return {
    withApp(run) {
      return withApp(caseName(t.t), run)
    },
  }
}
