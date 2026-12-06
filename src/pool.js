import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'

// The application under test must not open pool sessions of its own.
function workerEnv() {
  const env = { ...process.env }
  delete env.RUNWARM_SOCKET
  delete env.RUNWARM_TOKEN
  return env
}

function startWorker(profileURL, metrics, timeoutMs) {
  const workerId = randomUUID()
  const args = [profileURL, workerId]
  if (metrics) args.push('--metrics')
  const child = fork(new URL('./worker.js', import.meta.url), args, {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    execArgv: [],
    env: workerEnv(),
  })
  if (metrics) child.once('spawn', () => metrics.workerStarted())
  let dead = false
  // Set when a command times out: the worker may still answer it later, so it gets no further commands.
  let stuck = false
  const closed = new Promise(resolve => child.once('close', () => { dead = true; resolve() }))
  // Async fork failures are also reported to any pending command.
  child.on('error', () => {})

  function command(action, caseName) {
    if (dead || stuck || !child.connected) return Promise.reject(new Error('Worker unavailable'))
    return new Promise((resolve, reject) => {
      function finish(error, value) {
        clearTimeout(timer)
        child.off('message', onMessage)
        child.off('exit', onExit)
        child.off('error', onError)
        if (error) reject(error)
        else resolve(value)
      }
      const onMessage = ({ metrics: sample, ...message }) => {
        if (sample) metrics?.observeWorker(sample)
        finish(message.error ? new Error(message.error) : null, message)
      }
      const onExit = () => finish(new Error('Worker exited during ' + action))
      const onError = error => finish(error)
      const timer = setTimeout(() => {
        stuck = true
        finish(new Error('Worker timeout during ' + action))
      }, timeoutMs)
      child.once('message', onMessage)
      child.once('exit', onExit)
      child.once('error', onError)
      child.send({ action, caseName }, error => { if (error) finish(error) })
    })
  }

  // Runs the stop hook while the worker still responds, then kills it. A failed
  // stop is reported after the process is gone.
  async function retire() {
    let failure
    if (!dead && !stuck && child.connected) {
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

  return { command, retire, get alive() { return child.connected && !dead && !stuck } }
}

export class Pool {
  constructor(profileURL, size, metrics, timeoutMs) {
    this.profileURL = profileURL
    this.metrics = metrics
    this.timeoutMs = timeoutMs
    this.slots = Array.from({ length: size }, () => ({ busy: false, worker: null }))
    this.waiters = []
    this.warming = null
    this.closing = false
  }

  async acquire(signal) {
    signal.throwIfAborted()
    if (this.closing) throw new Error('Pool is closing')
    const slot = this.slots.find(candidate => !candidate.busy)
    if (slot) {
      slot.busy = true
      return slot
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject }
      const abort = () => {
        this.waiters = this.waiters.filter(item => item !== waiter)
        reject(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      waiter.detach = () => signal.removeEventListener('abort', abort)
      this.waiters.push(waiter)
    })
  }

  async prepare(slot, caseName) {
    if (!slot.worker?.alive) {
      // A worker that died or timed out is replaced; the old process is already gone or stuck.
      if (slot.worker) this.metrics?.workerDiscarded()
      slot.worker = startWorker(this.profileURL, this.metrics, this.timeoutMs)
    }
    return slot.worker.command('prepare', caseName)
  }

  // Starts up to `count` applications ahead of the first test. Each slot stays busy
  // until its application is ready, so no command overlaps the warm-up command.
  warm(count) {
    const targets = this.slots.slice(0, count)
    this.warming = Promise.allSettled(targets.map(async slot => {
      if (slot.busy || this.closing) return
      slot.busy = true
      try {
        slot.worker = startWorker(this.profileURL, this.metrics, this.timeoutMs)
        await slot.worker.command('warm')
      } catch {
        await slot.worker?.retire().catch(() => {})
        slot.worker = null
        this.metrics?.workerDiscarded()
      } finally {
        this.release(slot)
      }
    }))
  }

  release(slot) {
    const waiter = this.waiters.shift()
    if (!waiter) { slot.busy = false; return }
    waiter.detach()
    waiter.resolve(slot)
  }

  async close() {
    this.closing = true
    for (const waiter of this.waiters.splice(0)) {
      waiter.detach()
      waiter.reject(new Error('Pool is closing'))
    }
    // A warm-up command is bounded by the hook timeout and must finish before the stop command.
    await this.warming
    // Every worker is retired even when another one fails to stop.
    const results = await Promise.allSettled(this.slots.map(slot => slot.worker?.retire()))
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason)
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'Workers failed to stop')
  }
}
