export function createRunMetrics() {
  const startedAt = performance.now()
  const timing = () => ({ count: 0, totalMs: 0, maxMs: 0 })
  const totals = {
    workersStarted: 0,
    workersDiscarded: 0,
    resetFailures: 0,
    isolationWarnings: 0,
    peakConcurrentCases: 0,
    maxAppProcessRssKiB: 0,
    // A worker's cold start is processStart + profileImport + bootstrap.
    processStart: timing(),
    profileImport: timing(),
    bootstrap: timing(),
    queueWait: timing(),
    prepare: timing(),
    reset: timing(),
  }

  function record(stage, durationMs) {
    const entry = totals[stage]
    entry.count++
    entry.totalMs += durationMs
    entry.maxMs = Math.max(entry.maxMs, durationMs)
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
    isolationWarning() {
      totals.isolationWarnings++
    },
    observeActive(cases) {
      totals.peakConcurrentCases = Math.max(totals.peakConcurrentCases, cases)
    },
    record,
    observeWorker({ processStartMs, importMs, bootstrapMs, maxRssKiB }) {
      if (bootstrapMs !== undefined) {
        record('processStart', processStartMs)
        record('profileImport', importMs)
        record('bootstrap', bootstrapMs)
      }
      totals.maxAppProcessRssKiB = Math.max(totals.maxAppProcessRssKiB, maxRssKiB)
    },
    report() {
      return { version: 1, durationMs: performance.now() - startedAt, ...totals }
    },
  }
}
