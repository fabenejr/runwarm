import { appendFile } from 'node:fs/promises'
import Fastify from 'fastify'
import { defineAppProfile } from 'runwarm'

async function record(event, context) {
  await appendFile(process.env.FIXTURE_LOG, JSON.stringify({ event, pid: process.pid, ...context }) + '\n')
}

// Shared state is booted once per worker; every case gets a Fastify instance with
// orders of its own, so concurrent cases in one worker cannot see each other's data.
export default defineAppProfile({
  async boot(context) {
    await record('boot', context)
    return { bootedAt: Date.now() }
  },
  async instance(_shared, context) {
    await record('instance', context)
    if (context.caseName.endsWith('broken instance')) throw new Error('fixture instance failed')
    const server = Fastify()
    const orders = []
    server.get('/orders', async () => orders)
    server.post('/orders', async () => {
      orders.push({ id: orders.length + 1 })
      return orders.at(-1)
    })
    server.get('/pid', async () => process.pid)
    return { server, url: await server.listen({ host: '127.0.0.1', port: 0 }) }
  },
  async dispose(_shared, { server }, context) {
    await server.close()
    await record('dispose', context)
  },
  async shutdown() {
    await record('shutdown', {})
  },
})
