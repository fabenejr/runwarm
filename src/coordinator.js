import { createServer } from 'node:net'
import { once } from 'node:events'
import { Pool } from './pool.js'
import { messages, receive, send } from './protocol.js'

export async function startCoordinator(profileURL, size, metrics, { path, token, timeoutMs, prewarm = 0, instances = 1 }) {
  const pool = new Pool(profileURL, size, metrics, timeoutMs, instances)
  const sessions = new Set()
  const sockets = new Set()
  const reportedGlobals = new Set()

  function reportGlobals(caseName, keys) {
    metrics?.isolationWarning()
    for (const key of keys) {
      if (reportedGlobals.has(key)) continue
      reportedGlobals.add(key)
      process.stderr.write('runwarm: the application worker gained the global ' + JSON.stringify(key) +
        ' by the end of "' + caseName + '"' + (instances > 1 ? ' (or of a case running at the same time)' : '') +
        '; state kept in globals is shared by every case in that worker\n')
    }
  }

  async function serve(socket) {
    const controller = new AbortController()
    const cancel = () => controller.abort(new Error('Test disconnected'))
    socket.once('close', cancel)
    socket.once('end', cancel)
    socket.on('error', cancel)
    const stream = messages(socket)
    let slot
    let caseName
    // An isolated instance that was opened but not closed yet.
    let instanceId
    // Set once the worker was asked to prepare the case; a case that ends before
    // that leaves the worker untouched.
    let opened = false
    let closing = false
    async function closeCase(offset) {
      closing = true
      const resetAt = metrics && performance.now()
      try {
        const { leakedGlobals, imports } = await pool.closeCase(slot, caseName, instanceId, offset)
        if (leakedGlobals) reportGlobals(caseName, leakedGlobals)
        return imports
      } catch (error) {
        metrics?.resetFailed()
        throw error
      } finally {
        metrics?.record('reset', performance.now() - resetAt)
      }
    }
    try {
      socket.setTimeout(5000, () => socket.destroy())
      const hello = await receive(stream)
      if (hello.token !== token) throw new Error('Invalid session')
      if (typeof hello.caseName !== 'string' || hello.caseName.length > 4096) {
        throw new Error('Invalid test case name')
      }
      caseName = hello.caseName
      socket.setTimeout(0)
      const queuedAt = metrics && performance.now()
      slot = await pool.acquire(controller.signal)
      metrics?.record('queueWait', performance.now() - queuedAt)
      controller.signal.throwIfAborted()
      const preparedAt = metrics && performance.now()
      opened = true
      let app
      try {
        app = await pool.openCase(slot, caseName)
      } finally {
        metrics?.record('prepare', performance.now() - preparedAt)
      }
      instanceId = app.instanceId
      controller.signal.throwIfAborted()
      send(socket, { url: app.url, workerId: app.workerId })
      const request = await receive(stream)
      if (request.release !== true) throw new Error('Expected release')
      const imports = await closeCase(Number.isSafeInteger(request.offset) && request.offset >= 0 ? request.offset : 0)
      // Frame paths separately so a large import graph fits the protocol limit.
      if (imports?.length) socket.write(imports.map(file => JSON.stringify({ file }) + '\n').join(''))
      send(socket, { ok: true })
    } catch (error) {
      if (slot?.worker && opened) {
        // A case that ends early still disposes its own instance; the worker stays
        // only if that works. A shared application is in an unknown state instead.
        let kept = false
        if (instanceId && !closing) {
          kept = await closeCase().then(() => true, () => false)
        }
        if (!kept) pool.discard(slot)
      }
      if (!socket.destroyed && socket.writable) send(socket, { error: error.message })
    } finally {
      if (slot) pool.release(slot)
      socket.end()
    }
  }

  const server = createServer(socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    const session = serve(socket)
    sessions.add(session)
    session.finally(() => sessions.delete(session))
  })
  // listen() runs before the first await, so the caller can hand the path to test
  // processes without waiting for this function to resolve.
  server.listen(path)
  await once(server, 'listening')
  // Starts applications in the background while tap loads the test files.
  if (prewarm > 0) pool.warm(prewarm)
  return {
    async close() {
      const closed = new Promise(resolve => server.close(resolve))
      for (const socket of sockets) socket.destroy()
      await Promise.allSettled(sessions)
      try {
        await pool.close()
      } finally {
        await closed
      }
    },
  }
}
