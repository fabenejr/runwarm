import { DatabaseSync } from 'node:sqlite'
import { setImmediate } from 'node:timers/promises'
import Fastify from 'fastify'
import { defineAppProfile } from 'runwarm'

export default defineAppProfile({
  async start() {
    // An empty filename opens a private temporary database removed on close.
    const db = new DatabaseSync('')
    const server = Fastify()
    try {
      db.exec('CREATE TABLE orders (id INTEGER PRIMARY KEY, indexed INTEGER DEFAULT 0)')
      const insert = db.prepare('INSERT INTO orders DEFAULT VALUES')
      const index = db.prepare('UPDATE orders SET indexed = 1 WHERE id = ?')
      const list = db.prepare('SELECT id FROM orders WHERE indexed = 1 ORDER BY id')
      let jobs = Promise.resolve()
      server.post('/orders', async () => {
        const id = insert.run().lastInsertRowid
        // Queue work after the write. Keep failures observable until the next drain.
        jobs = jobs.then(() => setImmediate()).then(() => index.run(id))
        jobs.catch(() => {})
        return { id }
      })
      server.get('/orders', async () => {
        await jobs
        return list.all()
      })
      const url = await server.listen({ host: '127.0.0.1', port: 0 })
      return { url, server, db, drain: () => jobs }
    } catch (error) {
      db.close()
      throw error
    }
  },
  async reset({ db, drain }) {
    await drain()
    db.exec('DELETE FROM orders')
  },
  async stop({ server, db, drain }) {
    try {
      await server.close()
      await drain()
    } finally {
      db.close()
    }
  },
})
