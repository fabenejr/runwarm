import { createServer } from 'node:net'
import { once } from 'node:events'
import { Pool } from './pool.js'
import { messages, receive, send } from './protocol.js'

export async function startCoordinator(profileURL, size, metrics, { path, token, timeoutMs, prewarm = 0 }) {
  const pool = new Pool(profileURL, size, metrics, timeoutMs)
  const sessions = new Set()
  const sockets = new Set()

  async function serve(socket) {
    const controller = new AbortController()
    const cancel = () => controller.abort(new Error('Test disconnected'))
    socket.once('close', cancel)
    socket.once('end', cancel)
    socket.on('error', cancel)
    const stream = messages(socket)
    let slot
    try {
      socket.setTimeout(5000, () => socket.destroy())
      const hello = await receive(stream)
      if (hello.token !== token) throw new Error('Invalid session')
      if (typeof hello.caseName !== 'string' || hello.caseName.length > 4096) {
        throw new Error('Invalid test case name')
      }
      socket.setTimeout(0)
      const queuedAt = metrics && performance.now()
      slot = await pool.acquire(controller.signal)
      metrics?.record('queueWait', performance.now() - queuedAt)
      controller.signal.throwIfAborted()
      const preparedAt = metrics && performance.now()
      const app = await pool.prepare(slot, hello.caseName)
      metrics?.record('prepare', performance.now() - preparedAt)
      controller.signal.throwIfAborted()
      send(socket, app)
      const request = await receive(stream)
      if (request.release !== true) throw new Error('Expected release')
      const resetAt = metrics && performance.now()
      try {
        await slot.worker.command('reset', hello.caseName)
      } catch (error) {
        metrics?.resetFailed()
        throw error
      } finally {
        metrics?.record('reset', performance.now() - resetAt)
      }
      send(socket, { ok: true })
    } catch (error) {
      if (slot?.worker) {
        // The case already failed with the original error, so a failed stop is not reported.
        await slot.worker.retire().catch(() => {})
        slot.worker = null
        metrics?.workerDiscarded()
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
  // Starts applications in the background while tap loads the test files. A failed
  // warm-up is not reported here: the next test that needs the application starts
  // a new worker and sees the real error.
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
