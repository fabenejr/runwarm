import { setTimeout } from 'node:timers/promises'
import { defineAppProfile } from 'runwarm'
import { getBenchmarkFramework } from './frameworks.js'

const framework = getBenchmarkFramework(process.env.BENCHMARK_FRAMEWORK ?? 'fastify')
const { default: profile } = await framework.load()
const delay = Number(process.env.BENCHMARK_BOOTSTRAP_MS || 0)

// The example profiles build all mutable state inside start(), so in the isolated
// mode each case gets a fresh instance from start() and the slow bootstrap, simulated
// by the delay, runs once per worker in boot().
export default process.env.BENCHMARK_MODE === 'instanced'
  ? defineAppProfile({
    async boot() {
      if (delay > 0) await setTimeout(delay)
    },
    instance: (_shared, context) => profile.start(context),
    dispose: (_shared, app) => profile.stop(app),
  })
  : {
    ...profile,
    async start(context) {
      if (delay > 0) await setTimeout(delay)
      return profile.start(context)
    },
  }
