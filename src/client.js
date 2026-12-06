import { connect } from 'node:net'
import { once } from 'node:events'
import { messages, receive, send } from './protocol.js'

export function defineAppProfile(profile) {
  for (const hook of ['start', 'reset', 'stop']) {
    if (typeof profile?.[hook] !== 'function') throw new TypeError('Missing profile hook: ' + hook)
  }
  return profile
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
      send(socket, { release: true })
      await receive(stream)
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
