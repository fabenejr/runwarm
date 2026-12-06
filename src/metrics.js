export function createRunMetrics() {
  const startedAt = performance.now()
  const totals = {
    workersStarted: 0,
    workersDiscarded: 0,
    resetFailures: 0,
    maxAppProcessRssKiB: 0,
    bootstrap: { count: 0, totalMs: 0, maxMs: 0 },
    queueWait: { count: 0, totalMs: 0, maxMs: 0 },
    prepare: { count: 0, totalMs: 0, maxMs: 0 },
    reset: { count: 0, totalMs: 0, maxMs: 0 },
  }

  function record(stage, durationMs) {
    const timing = totals[stage]
    timing.count++
    timing.totalMs += durationMs
    timing.maxMs = Math.max(timing.maxMs, durationMs)
  }

  return {
    workerStarted() {
      totals.workersStarted++
    },
    workerDiscarded() {
      totals.workersDiscarded++
    },
    resetFailed() {
      totals.resetFailures++
    },
    record,
    observeWorker({ bootstrapMs, maxRssKiB }) {
      if (bootstrapMs !== undefined) record('bootstrap', bootstrapMs)
      totals.maxAppProcessRssKiB = Math.max(totals.maxAppProcessRssKiB, maxRssKiB)
    },
    report() {
      return { version: 1, durationMs: performance.now() - startedAt, ...totals }
    },
  }
}
