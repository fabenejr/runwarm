import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import t from 'tap'
import { withApp } from 'runwarm'

async function registerOrders(suite, { withApp }) {
  const cases = Number(process.env.BENCHMARK_CASES)
  for (let index = 1; index <= cases; index++) {
    await suite.test('order ' + index, async test => {
      await withApp(test.name, async ({ url }) => {
        const endpoint = new URL('/orders', url)
        const initial = await fetch(endpoint)
        test.equal(initial.status, 200)
        test.same(await initial.json(), [])
        const created = await fetch(endpoint, { method: 'POST' })
        test.equal(created.status, 200)
        test.same(await created.json(), { id: 1 })
        const final = await fetch(endpoint)
        test.same(await final.json(), [{ id: 1 }])
      })
    })
  }
}

export async function runFile(fileIndex) {
  const mode = process.env.BENCHMARK_MODE
  const viaPool = mode === 'pooled' || mode === 'instanced'
  const profile = viaPool ? undefined : (await import('./profile.js')).default
  const sample = { bootstrap: [], reset: [], maxAppProcessRssKiB: 0 }
  let fileApp

  async function start() {
    const startedAt = performance.now()
    const workerId = randomUUID()
    const app = await profile.start({ workerId })
    sample.bootstrap.push(performance.now() - startedAt)
    return { app, workerId }
  }

  async function runLocally(caseName, check) {
    const { app, workerId } = fileApp ?? await start()
    const context = { workerId, caseName }
    try {
      await profile.prepare?.(app, context)
      await check(app)
    } finally {
      const startedAt = performance.now()
      try {
        await profile.reset(app, context)
        sample.reset.push(performance.now() - startedAt)
      } finally {
        if (!fileApp) await profile.stop(app)
      }
    }
  }

  if (mode === 'per-file') fileApp = await start()
  const withTestApp = viaPool ? withApp : runLocally
  try {
    await registerOrders(t, { withApp: withTestApp })
  } finally {
    if (fileApp) await profile.stop(fileApp.app)
    if (!viaPool) {
      sample.maxAppProcessRssKiB = process.resourceUsage().maxRSS
      await writeFile('sample-' + fileIndex + '.json', JSON.stringify(sample))
    }
  }
}
