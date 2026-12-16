import { connect } from 'node:net'
import { once } from 'node:events'
import { messages, receive, send } from './protocol.js'

// A profile either starts one application that every case shares and resets
// (start, reset, stop), or boots shared state once and gives each case an
// application instance of its own (boot, instance, dispose, shutdown).
const classicHooks = ['start', 'reset', 'stop']
const isolatedHooks = ['instance', 'dispose']

export function isIsolatedProfile(profile) {
  return typeof profile?.instance === 'function'
}

export function defineAppProfile(profile) {
  const isolated = ['boot', 'instance', 'dispose', 'shutdown'].some(hook => profile?.[hook] !== undefined)
  if (isolated && ['start', 'prepare', 'reset', 'stop'].some(hook => profile[hook] !== undefined)) {
    throw new TypeError('A profile uses either start, prepare, reset and stop, or boot, instance, dispose and shutdown')
  }
  for (const hook of isolated ? isolatedHooks : classicHooks) {
    if (typeof profile?.[hook] !== 'function') throw new TypeError('Missing profile hook: ' + hook)
  }
  return profile
}

const offsets = new Map()

async function release(socket, stream, workerId) {
  const offset = offsets.get(workerId)
  send(socket, { release: true, offset })
  let reply = await receive(stream)
  if (!reply.file) return
  // tap 21 stores dependencies here until the test process exits.
  const info = globalThis[Symbol.for('@tapjs/processinfo.ProcessInfoNodeData')]
  if (!Array.isArray(info?.files)) throw new Error('app-track-imports requires tap processinfo')
  let count = offset ?? 0
  while (reply.file) {
    info.files.push(reply.file)
    count++
    reply = await receive(stream)
  }
  // Concurrent cases can finish out of order.
  offsets.set(workerId, Math.max(count, offsets.get(workerId) ?? 0))
}

export async function withApp(caseName, run) {
  const path = process.env.RUNWARM_SOCKET
  const token = process.env.RUNWARM_TOKEN
  if (!path || !token) {
    if (process.env.RUNWARM_IDLE) {
      throw new Error('RunWarm is idle: the plugin is loaded but there is no profile. Pass --app-profile=<module> or set app-profile in .taprc')
    }
    throw new Error('RunWarm is not running. Add the runwarm/plugin tap plugin (npx tap plugin add runwarm/plugin) and set app-profile')
  }
  const socket = connect(path)
  try {
    await once(socket, 'connect')
    const stream = messages(socket)
    send(socket, { token, caseName })
    const { url, workerId } = await receive(stream)
    let result
    let callbackFailed = false
    let callbackError
    try {
      result = await run({ url, workerId })
    } catch (error) {
      callbackFailed = true
      callbackError = error
    }
    try {
      await release(socket, stream, workerId)
    } catch (error) {
      if (callbackFailed) throw new AggregateError([callbackError, error], 'Test and cleanup failed')
      throw error
    }
    if (callbackFailed) throw callbackError
    return result
  } finally {
    socket.destroy()
  }
}
