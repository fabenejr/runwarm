import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

// The application under test must not open pool sessions of its own.
function workerEnv() {
  const env = { ...process.env }
  delete env.RUNWARM_SOCKET
  delete env.RUNWARM_TOKEN
  delete env.RUNWARM_IDLE
  if (env.TAP_APP_COVERAGE === '1' && env.TAP_DISABLE_COVERAGE !== '1') {
    env.NODE_V8_COVERAGE = resolve(env.TAP_CWD || process.cwd(), '.tap/coverage')
  }
  return env
}

function startWorker(profileURL, capacity, metrics, timeoutMs) {
  const workerId = randomUUID()
  const args = [profileURL, workerId, String(capacity)]
  if (metrics) args.push('--metrics')
  const child = fork(new URL('./worker.js', import.meta.url), args, {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    execArgv: [],
    env: workerEnv(),
  })
  if (metrics) child.once('spawn', () => metrics.workerStarted())
  let dead = false
  // Set when a command times out: the worker may be wedged, so it takes no new cases
  // and is killed without running its stop hook.
  let timedOut = false
  let nextId = 0
  const pending = new Map()
  const closed = new Promise(resolve => child.once('close', () => { dead = true; resolve() }))

  function failAll(error) {
    for (const { finish } of pending.values()) finish(error)
  }
  child.on('message', ({ id, metrics: sample, ...message }) => {
    if (sample) metrics?.observeWorker(sample)
    // A reply that arrives after its command timed out has no pending entry and is dropped.
    pending.get(id)?.finish(message.error ? new Error(message.error) : null, message)
  })
  child.once('exit', () => {
    for (const { action, finish } of pending.values()) finish(new Error('Worker exited during ' + action))
  })
  // Async fork failures are reported to every pending command.
  child.on('error', failAll)

  function command(action, fields) {
    if (dead || !child.connected) return Promise.reject(new Error('Worker unavailable'))
    return new Promise((resolve, reject) => {
      const id = ++nextId
      function finish(error, value) {
        clearTimeout(timer)
        pending.delete(id)
        if (error) reject(error)
        else resolve(value)
      }
      const timer = setTimeout(() => {
        timedOut = true
        finish(new Error('Worker timeout during ' + action))
      }, timeoutMs)
      pending.set(id, { action, finish })
      child.send({ id, action, ...fields }, error => { if (error) finish(error) })
    })
  }

  // Runs the stop hook while the worker still responds, then kills it. A failed
  // stop is reported after the process is gone.
  async function retire() {
    let failure
    if (!dead && !timedOut && child.connected) {
      try {
        await command('stop')
      } catch (error) {
        failure = error
      }
    }
    if (!dead) child.kill('SIGKILL')
    await closed
    if (failure) throw failure
  }

  return { command, retire, get alive() { return child.connected && !dead && !timedOut } }
}

// Each entry is one worker process position. A classic profile serves one case per
// worker; an isolated profile serves up to `capacity` cases at once, each with its
// own application instance.
export class Pool {
  constructor(profileURL, size, metrics, timeoutMs, capacity = 1) {
    this.profileURL = profileURL
    this.metrics = metrics
    this.timeoutMs = timeoutMs
    this.capacity = capacity
    this.entries = Array.from({ length: size }, () => ({ worker: null, active: 0, draining: false, retiring: null }))
    // A Set preserves arrival order and lets disconnected clients leave directly.
    this.waiters = new Set()
    this.background = new Set()
    this.closing = false
    this.leased = 0
  }

  usable(entry) {
    return !entry.draining && entry.worker?.alive === true
  }

  spawn(entry) {
    // A worker that died between cases is replaced here; the process is already gone.
    if (entry.worker) this.metrics?.workerDiscarded()
    entry.worker = startWorker(this.profileURL, this.capacity, this.metrics, this.timeoutMs)
  }

  // Prefers a running worker, even one still booting, over a cold start: joining it
  // costs at most the rest of its boot. Among running workers the least busy wins.
  pick() {
    if (this.closing) return undefined
    let best
    for (const entry of this.entries) {
      if (!this.usable(entry) || entry.active >= this.capacity) continue
      if (entry.active === 0) return entry
      if (!best || entry.active < best.active) best = entry
    }
    if (best) return best
    // A position is reused only after its previous worker has fully stopped.
    const empty = this.entries.find(entry => entry.active === 0 && !entry.retiring && !this.usable(entry))
    if (empty) this.spawn(empty)
    return empty
  }

  lease(entry) {
    entry.active++
    this.leased++
    this.metrics?.observeActive(this.leased)
    return entry
  }

  async acquire(signal) {
    signal.throwIfAborted()
    if (this.closing) throw new Error('Pool is closing')
    const entry = this.pick()
    if (entry) return this.lease(entry)
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject }
      const abort = () => {
        this.waiters.delete(waiter)
        reject(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      waiter.detach = () => signal.removeEventListener('abort', abort)
      this.waiters.add(waiter)
    })
  }

  dispatch() {
    for (const waiter of this.waiters) {
      const entry = this.pick()
      if (!entry) return
      this.waiters.delete(waiter)
      waiter.detach()
      waiter.resolve(this.lease(entry))
    }
  }

  openCase(entry, caseName) {
    return entry.worker.command('prepare', { caseName })
  }

  closeCase(entry, caseName, instanceId, offset) {
    return entry.worker.command('reset', { caseName, instanceId, offset })
  }

  // Starts up to `count` workers ahead of the first test. Cases that arrive during
  // the warm-up join the booting worker instead of starting another one. A failed
  // warm-up is not reported here: the next case starts a new worker and sees the real error.
  warm(count) {
    for (const entry of this.entries.slice(0, count)) {
      if (this.closing || entry.worker) continue
      this.spawn(entry)
      const { worker } = entry
      // Only the worker this warm-up started is discarded, never one that replaced it.
      this.track(worker.command('warm').catch(() => { if (entry.worker === worker) this.discard(entry) }))
    }
  }

  // The worker takes no new cases and is stopped once its current cases are released.
  discard(entry) {
    if (!entry.worker || entry.draining) return
    entry.draining = true
    this.metrics?.workerDiscarded()
    if (entry.active === 0) this.retire(entry)
  }

  release(entry) {
    entry.active--
    this.leased--
    if (entry.draining && entry.active === 0) this.retire(entry)
    this.dispatch()
  }

  // Stops the worker in the background, so no case waits for its stop hook. The
  // case that discarded it already failed with the original error, so a failed stop
  // is not reported.
  retire(entry) {
    entry.retiring = entry.worker.retire().catch(() => {}).finally(() => {
      entry.worker = null
      entry.draining = false
      entry.retiring = null
      this.dispatch()
    })
    this.track(entry.retiring)
  }

  track(promise) {
    this.background.add(promise)
    promise.finally(() => this.background.delete(promise))
  }

  async close() {
    this.closing = true
    for (const waiter of this.waiters) {
      waiter.detach()
      waiter.reject(new Error('Pool is closing'))
    }
    this.waiters.clear()
    // Warm-up commands and background stops are bounded by the hook timeout.
    while (this.background.size) await Promise.allSettled(this.background)
    // Every worker is retired even when another one fails to stop.
    const results = await Promise.allSettled(this.entries.map(entry => entry.worker?.retire()))
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason)
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'Workers failed to stop')
  }
}
