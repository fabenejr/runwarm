import { defineAppProfile } from './client.js'

const [profileURL, workerId, metricsFlag] = process.argv.slice(2)
// Loaded on first use so that import and validation errors reach the test.
let profile
const context = { workerId }
let app

process.once('disconnect', () => process.exit(1))
process.on('message', async ({ action, caseName }) => {
  let bootstrapMs
  function reply(message) {
    if (metricsFlag) message.metrics = { bootstrapMs, maxRssKiB: process.resourceUsage().maxRSS }
    process.send(message)
  }

  try {
    if (action === 'warm' || action === 'prepare') {
      profile ??= defineAppProfile((await import(profileURL)).default)
      if (!app) {
        const startedAt = metricsFlag && performance.now()
        app = await profile.start(context)
        if (metricsFlag) bootstrapMs = performance.now() - startedAt
      }
      const url = new URL(app.url)
      if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== '127.0.0.1') {
        throw new Error('Profile must expose an HTTP or HTTPS URL on 127.0.0.1')
      }
      if (action === 'prepare') {
        await profile.prepare?.(app, { workerId, caseName })
        reply({ url: url.href, workerId })
      } else {
        // Warm-up only starts the application. Its first test runs `prepare`.
        reply({ ok: true })
      }
    } else if (action === 'reset') {
      await profile.reset(app, { workerId, caseName })
      reply({ ok: true })
    } else if (action === 'stop') {
      if (app) await profile.stop(app)
      reply({ ok: true })
    }
  } catch (error) {
    reply({ error: String(error?.message ?? error).slice(0, 1024) })
  }
})
