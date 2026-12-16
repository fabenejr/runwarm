import { defineAppProfile, isIsolatedProfile } from './client.js'
import { takeCoverage } from 'node:v8'

// Time from process start to this module, reported as part of the cold start.
const processStartMs = performance.now()
const [profileURL, workerId, capacityArg, metricsFlag] = process.argv.slice(2)
const capacity = Number(capacityArg)
const context = { workerId }

let loading
let booting
let importMs
let bootstrapMs
let coldStartReported = false
// Isolated profiles: instances still open, and the globals that existed after boot.
const instances = new Map()
let nextInstance = 0
let baseline

// Load hooks run only in the application process. Keep a stable order so a test
// process can request just the imports added since it last used this worker.
let imports
async function trackImports() {
  const module = await import('node:module')
  if (!module.registerHooks) throw new Error('app-track-imports requires Node.js with module.registerHooks')
  const { fileURLToPath } = await import('node:url')
  const seen = new Set()
  imports = []
  module.registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context)
      if (!url.startsWith('file:') || url.includes('/node_modules/')) return result
      const file = fileURLToPath(url)
      if (!seen.has(file)) {
        seen.add(file)
        imports.push(file)
      }
      return result
    },
  })
}

// Loaded on first use so that import and validation errors reach the test.
function load() {
  loading ??= (async () => {
    if (process.env.TAP_APP_TRACK_IMPORTS === '1') await trackImports()
    const startedAt = performance.now()
    const profile = defineAppProfile((await import(profileURL)).default)
    importMs = performance.now() - startedAt
    if (capacity > 1 && !isIsolatedProfile(profile)) {
      throw new Error('app-instances above 1 needs a profile with instance and dispose hooks')
    }
    return profile
  })()
  return loading
}

// Starts the application once per worker, also when several commands ask at the same time.
function boot() {
  booting ??= (async () => {
    const profile = await load()
    const startedAt = performance.now()
    const shared = isIsolatedProfile(profile) ? await profile.boot?.(context) : await profile.start(context)
    bootstrapMs = performance.now() - startedAt
    baseline = new Set(Reflect.ownKeys(globalThis))
    return { profile, shared }
  })()
  return booting
}

function checkURL(app) {
  const url = new URL(app?.url)
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== '127.0.0.1') {
    throw new Error('Profile must expose an HTTP or HTTPS URL on 127.0.0.1')
  }
  return url.href
}

// Globals that appear while instances run are shared by every later case in this worker.
// With concurrent cases, the case that closes first is named even if another one added them.
function newGlobals() {
  const added = Reflect.ownKeys(globalThis).filter(key => !baseline.has(key))
  for (const key of added) baseline.add(key)
  return added.length ? added.map(String) : undefined
}

async function open(caseName) {
  const { profile, shared } = await boot()
  if (!isIsolatedProfile(profile)) {
    const url = checkURL(shared)
    await profile.prepare?.(shared, { workerId, caseName })
    return { url, workerId }
  }
  const instanceId = workerId.slice(0, 8) + '-' + ++nextInstance
  const instance = await profile.instance(shared, { workerId, instanceId, caseName })
  instances.set(instanceId, { instance, caseName })
  return { url: checkURL(instance), workerId, instanceId }
}

async function close(caseName, instanceId) {
  const { profile, shared } = await boot()
  if (!isIsolatedProfile(profile)) {
    await profile.reset(shared, { workerId, caseName })
    return { ok: true }
  }
  const entry = instances.get(instanceId)
  if (!entry) throw new Error('Unknown application instance ' + instanceId)
  instances.delete(instanceId)
  await profile.dispose(shared, entry.instance, { workerId, instanceId, caseName })
  return { ok: true, leakedGlobals: newGlobals() }
}

async function stop() {
  // An application that never started has nothing to stop.
  const booted = await booting?.catch(() => undefined)
  if (!booted) return { ok: true }
  const { profile, shared } = booted
  if (!isIsolatedProfile(profile)) {
    await profile.stop(shared)
    return { ok: true }
  }
  // Instances of cases that never released are closed before the shared state goes away.
  const failures = []
  for (const [instanceId, { instance, caseName }] of instances) {
    try {
      await profile.dispose(shared, instance, { workerId, instanceId, caseName })
    } catch (error) {
      failures.push(error)
    }
  }
  instances.clear()
  try {
    await profile.shutdown?.(shared)
  } catch (error) {
    failures.push(error)
  }
  if (failures.length) throw failures[0]
  return { ok: true }
}

const actions = {
  warm: () => boot().then(() => ({ ok: true })),
  prepare: ({ caseName }) => open(caseName),
  reset: ({ caseName, instanceId }) => close(caseName, instanceId),
  stop,
}

process.once('disconnect', () => process.exit(1))
// Commands carry an id, so several cases can share this worker and a late answer
// to a timed-out command is never taken for the answer to another one.
process.on('message', async ({ id, action, ...fields }) => {
  let message
  try {
    message = await actions[action](fields)
    if (imports && action === 'reset') message.imports = imports.slice(fields.offset ?? 0)
  } catch (error) {
    message = { error: String(error?.message ?? error).slice(0, 1024) }
  }
  if (metricsFlag) {
    message.metrics = { maxRssKiB: process.resourceUsage().maxRSS }
    if (bootstrapMs !== undefined && !coldStartReported) {
      coldStartReported = true
      Object.assign(message.metrics, { processStartMs, importMs, bootstrapMs })
    }
  }
  // The pool kills the worker immediately after the stop reply, before Node's exit flush.
  if (action === 'stop' && process.env.NODE_V8_COVERAGE) takeCoverage()
  process.send({ id, ...message })
})
