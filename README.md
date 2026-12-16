<h1 align="center">RunWarm</h1>

<p align="center"><strong>A node-tap plugin that keeps your application running between integration tests.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/runwarm"><img alt="npm version" src="https://img.shields.io/npm/v/runwarm?logo=npm"></a>
  <a href="https://github.com/fabenejr/runwarm/actions/workflows/acceptance.yml"><img alt="Acceptance tests status" src="https://github.com/fabenejr/runwarm/actions/workflows/acceptance.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/fabenejr/runwarm"></a>
</p>

<p align="center">
  <a href="https://nodejs.org/"><img alt="Supported Node.js version" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffabenejr%2Frunwarm%2Fmain%2Fpackage.json&amp;query=%24.engines.node&amp;label=Node.js&amp;logo=nodedotjs&amp;logoColor=white&amp;color=339933"></a>
  <a href="https://tapjs.org/"><img alt="node-tap version used in tests" src="https://img.shields.io/github/package-json/dependency-version/fabenejr/runwarm/dev/tap?label=node-tap"></a>
  <a href="examples/fastify/profile.js"><img alt="Fastify version used in the example" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffabenejr%2Frunwarm%2Fmain%2Fpackage-lock.json&amp;query=%24%5B%27packages%27%5D%5B%27node_modules%2Ffastify%27%5D%5B%27version%27%5D&amp;label=Fastify%20example&amp;logo=fastify&amp;logoColor=white&amp;color=222222"></a>
  <a href="examples/express/profile.js"><img alt="Express version used in the example" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffabenejr%2Frunwarm%2Fmain%2Fpackage-lock.json&amp;query=%24%5B%27packages%27%5D%5B%27node_modules%2Fexpress%27%5D%5B%27version%27%5D&amp;label=Express%20example&amp;logo=express&amp;logoColor=white&amp;color=222222"></a>
  <a href="examples/nestjs/profile.js"><img alt="NestJS version used in the example" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffabenejr%2Frunwarm%2Fmain%2Fpackage-lock.json&amp;query=%24%5B%27packages%27%5D%5B%27node_modules%2F%40nestjs%2Fcore%27%5D%5B%27version%27%5D&amp;label=NestJS%20example&amp;logo=nestjs&amp;logoColor=white&amp;color=E0234E"></a>
  <a href="examples/https/profile.js"><img alt="selfsigned version used for TLS test certificates" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Ffabenejr%2Frunwarm%2Fmain%2Fpackage-lock.json&amp;query=%24%5B%27packages%27%5D%5B%27node_modules%2Fselfsigned%27%5D%5B%27version%27%5D&amp;label=selfsigned&amp;color=64748b"></a>
</p>

<p align="center">
  <img alt="Two separate test files share a running application worker. The worker's application state resets between uses." src="docs/assets/warm-worker-pool.webp" width="800">
</p>

When integration tests start the same app in every file, they repeat the work of loading routes, opening connections and preparing dependencies. RunWarm is a node-tap plugin: the tap runner keeps a bounded set of applications running, hands one to each test case through `t.withApp()` and resets its state afterwards, or boots the slow parts once and gives every case a fresh application instance of its own. It works with any Node.js HTTP or HTTPS application, with ready-made examples for NestJS, Fastify and Express.

| <a href="https://nodejs.org/"><img src="https://nodejs.org/static/logos/nodejsHex.svg" alt="Node.js" width="52"></a> | <a href="https://tapjs.org/"><img src="https://tapjs.org/static/small-logo.png" alt="node-tap" width="62"></a> | <a href="examples/nestjs/profile.js"><img src="https://cdn.simpleicons.org/nestjs" alt="NestJS" width="52"></a> | <a href="examples/fastify/profile.js"><picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/fastify/ffffff"><img src="https://cdn.simpleicons.org/fastify/000000" alt="Fastify" width="52"></picture></a> | <a href="examples/express/profile.js"><picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/express/ffffff"><img src="https://cdn.simpleicons.org/express/000000" alt="Express" width="52"></picture></a> |
| :---: | :---: | :---: | :---: | :---: |
| **Node.js** | **node-tap** | **NestJS** | **Fastify** | **Express** |

## Quick start

RunWarm needs Node.js 22.12.0 or later and node-tap 21.8.1 or later. Install it from npm.

```sh
npm install --save-dev runwarm
npx tap plugin add runwarm/plugin
npx tap --disable-coverage --app-profile=profile.js
```

On Windows, `tap plugin add` needs permission to create symlinks (developer mode or an elevated shell).

## Write a test

```js
import t from 'tap'

t.test('a new customer has no orders', t => t.withApp(async ({ url }) => {
  const response = await fetch(new URL('/orders', url))
  t.equal(response.status, 200)
  t.same(await response.json(), [])
}))
```

Await all requests and background operations owned by the test before the callback returns. The callback also receives a `workerId` for diagnostics. The case name passed to the profile hooks is the full name of `t`, which starts with the test file and includes the parent tests, such as `test/orders.test.js > checkout > pays by card`. Outside a `t`, or to name the case yourself, import `withApp(caseName, callback)` from `runwarm`.

## Options

Pass them on the command line or set them in `.taprc`.

| Option | Default | Purpose |
| --- | --- | --- |
| `app-profile` | none | Module whose default export is the application profile. The plugin stays idle without it |
| `app-workers` | `1` | Maximum number of running applications |
| `app-coverage` | off | Include worker V8 coverage in the [tap report](#application-coverage) |
| `app-track-imports` | off | Record application imports for [changed test selection](#running-changed-tests) |
| `app-metrics` | off | Write one `runwarm metrics: {...}` JSON line to stderr when the run ends. The default tap reporter hides the runner's stderr, so use `2>&1` or `app-metrics-file` |
| `app-metrics-file` | none | Write the same metrics as JSON to this file when the run ends. It works without `app-metrics` |
| `app-instances` | `1` | Cases each worker serves at the same time, each with an application instance of its own. Above `1` needs a profile with `instance` and `dispose` hooks, see [Isolated instances](#isolated-instances) |
| `app-prewarm` | `0` | Number of applications to start in the background before the first test asks for one, up to `app-workers`. Use it when `start` is slow. The applications start even if no test calls `withApp` |
| `app-timeout` | `30` | Seconds each profile hook may take, including `start`. A worker that runs over is discarded |

```yaml
app-profile: test/profile.js
app-workers: 4
disable-coverage: true
```

`app-workers` limits running application processes, `app-instances` limits the cases each of them serves at once, and tap's `--jobs` limits concurrent test files.

The metrics report includes total duration, workers started and discarded, failed resets, the highest number of cases served at once (`peakConcurrentCases`), globals left behind by isolated cases (`isolationWarnings`), each worker's cold start split into process start (`processStart`), profile import (`profileImport`) and the `start` or `boot` hook (`bootstrap`), time waiting for a free worker (`queueWait`), time to prepare a worker for a case (`prepare`, which includes `start` for the first case that reaches a new worker, or `instance` for isolated profiles), reset round-trip time (`dispose` for isolated profiles) and the highest peak RSS of any application process. The `prepare` and `reset` timings count every attempt, including failed ones, and `resetFailures` counts the failures.

## Define an application profile

Export the result of `defineAppProfile` as the default export of the module named by `app-profile`. The pool loads one profile per run. The repository includes working profiles for [Fastify](examples/fastify/profile.js), [Express](examples/express/profile.js), [NestJS](examples/nestjs/profile.js), and [Node.js HTTPS](examples/https/profile.js).

The application runs in a plain Node.js process, without the loaders tap adds to test files. A TypeScript profile (`profile.ts`) works on Node.js 22.18.0 or later, which strips types by default. On older versions, or for syntax that type stripping does not support, compile the profile first or pass a loader through `NODE_OPTIONS`.

| Hook | Responsibility |
| --- | --- |
| `start({ workerId })` | Start the server on an available port on `127.0.0.1`. Wait until it can accept requests, then return an object containing its `url` and any resources the other hooks need. |
| `prepare(app, { workerId, caseName })` | Optionally set up fixtures before the test receives the application. |
| `reset(app, { workerId, caseName })` | Drain outstanding work and restore the initial state, including after a test callback throws. |
| `stop(app)` | Close the server and release its resources during normal shutdown. |

Each worker gets a fresh UUID. A profile can use it to isolate database schemas or queues across workers. Include caches and fakes in the reset, and arrange cleanup for external resources that can outlive a crashed worker.

### Isolated instances

Importing a framework and the application's modules is usually most of a cold start: about 80 ms for Express or Fastify and over 300 ms for NestJS before `start` even runs. An isolated profile pays that once per worker in `boot`, then gives every case a fresh application instance, which takes about 1 ms once the worker is warm. With `app-instances` above `1`, one worker serves several cases at the same time, and a case never waits for a reset.

```js
import Fastify from 'fastify'
import { defineAppProfile } from 'runwarm'
import { connectDatabase, createSchema, routes } from '../src/app.js'

export default defineAppProfile({
  // Once per worker: everything slow and read-only, such as a database pool.
  async boot() {
    return { db: await connectDatabase() }
  },
  // Once per case: everything the case can change.
  async instance({ db }, { instanceId }) {
    const schema = 'case_' + instanceId.replaceAll('-', '_')
    await createSchema(db, schema)
    const server = Fastify()
    server.register(routes, { db, schema })
    return { server, schema, url: await server.listen({ host: '127.0.0.1', port: 0 }) }
  },
  async dispose({ db }, { server, schema }) {
    await server.close()
    await db.query('DROP SCHEMA ' + schema + ' CASCADE')
  },
  shutdown: ({ db }) => db.end(),
})
```

| Hook | Responsibility |
| --- | --- |
| `boot({ workerId })` | Optional. Create the state every case may share and none may change. Its result is passed to the other hooks. |
| `instance(shared, { workerId, instanceId, caseName })` | Build an application for one case and return an object with its `url`. `instanceId` is unique within the run. |
| `dispose(shared, instance, { workerId, instanceId, caseName })` | Close the instance and remove what it created. It also runs when the test disconnects early. |
| `shutdown(shared)` | Optional. Release the shared state when the worker stops. |

Cases share the worker's process, so isolation depends on where state lives:

- Keep everything a case can change in its instance: in-memory stores, caches, fakes and the server itself. Module-level variables and `boot` state are shared by every case in the worker.
- Give each instance its own slice of external state, such as a database schema, a transaction or a key prefix named after `instanceId`. Measure it: building a schema for every case can cost more than the reset it replaces.
- RunWarm compares the worker's globals after each `dispose` with those present after `boot`, prints a warning naming any new global and the case it was found after, and counts it in `isolationWarnings`.
- A failed `instance` or `dispose`, a timeout or a crash discards the worker, because its state is no longer known. Other cases already running in that worker finish first, unless the process died.

The HTTPS example reads PEM files from `EXAMPLE_TLS_CERT` and `EXAMPLE_TLS_KEY`. Its acceptance test generates a temporary certificate and configures trust in the child processes with `NODE_EXTRA_CA_CERTS`.

### How the pool works

1. The tap runner loads the plugin, which starts the pool coordinator.
2. Each test file reserves a worker from the coordinator over a local socket.
3. The coordinator sends lifecycle commands to the application worker over IPC, and the worker runs your profile.
4. The test sends HTTP or HTTPS requests straight to the application.
5. On release, the worker resets the application, or disposes the case's instance, and takes the next case.

The runner listens on a Unix socket in a private temporary directory, or on a named pipe on Windows, with a random token for each run. Workers start on demand. A case goes to a running worker with room for it, even one that is still starting, before a new worker is started, and callers queue in arrival order when all are busy. Test requests go directly to the application. If preparation or reset fails, or the client disconnects during a reservation, the coordinator discards the worker: it takes no new cases, and once its current cases end it runs the `stop` hook while it still responds and is killed. The failing case gets its error without waiting for that. A disconnected case of an isolated profile only disposes its instance. Lifecycle commands time out after `app-timeout` seconds. A worker that times out is discarded without `stop`. Application workers do not inherit the pool's socket address and token.

## Troubleshooting

- `RunWarm is not running`: the plugin is not installed in this project. Run `npx tap plugin add runwarm/plugin`.
- `RunWarm is idle`: the plugin is loaded but no profile is set. Pass `--app-profile=<module>` or set `app-profile` in `.taprc`.
- `EPERM: operation not permitted, symlink` on Windows while running `tap plugin add`: Windows only lets a process create directory symlinks with developer mode (Settings > System > For developers) or an elevated shell. Reopen the terminal and the editor after enabling it. This comes from node-tap's plugin build, not from RunWarm. To check the permission, run `node -e "require('fs').symlinkSync(process.cwd(), 'link-test', 'dir')"` and delete `link-test` afterwards.

## Application coverage

Use `npx tap --app-profile=profile.js --app-coverage --coverage-report=html` to include worker code in tap's report. Remove `disable-coverage: true` from your configuration first. Worker coverage is off by default.

RunWarm writes V8 data to `.tap/coverage` after the worker's stop hook and before tap builds its report. Coverage includes all cases served by that worker. A worker that crashes or times out before it can flush may contribute no data. Per-test coverage maps do not filter worker output.

## Running changed tests

On Node.js 24 with tap 21, enable `app-track-imports: true` in `.taprc` and run the full suite once. Then use `npx tap --changed`. To check the selection without running tests, use `npx tap list --changed`.

When a case releases its application, RunWarm records the local modules loaded so far by that worker in the test process's tap dependency list. Later cases in the same process receive only new paths from that worker. A shared worker can therefore cause extra tests to run. Files read through the filesystem, dependencies under `node_modules` and imports made only during shutdown are excluded. Rerun the full suite after switching profiles or enabling tracking.

Tracking requires Node's `module.registerHooks` and tap 21's process information record. On Node.js 22.12, leave this option off.

## Limitations

- Each run loads one profile.
- node-tap still runs every test file in its own process. RunWarm saves application startups, not test process startups.
- Interrupting the runner behaves as in plain node-tap, which can wait for the test timeout before exiting. If the runner is killed, workers exit without running `stop`.

## Benchmarks

The benchmark packs RunWarm, installs it in a temporary project, adds the plugin and runs the same HTTP cases against a real Fastify, Express or NestJS application with no artificial startup delay. Each case lists, creates and lists orders. It compares a new application per case or per file with the RunWarm pool (`start`/`reset`/`stop`, one case per worker at a time) and with RunWarm instances (an [isolated profile](#isolated-instances) with `app-instances` equal to the tap jobs, so one worker serves every case).

The benchmark now enables tap's [`type-strip-only` option](https://node-tap.org/cli/#--type-strip-only) for every mode. The generated tests are JavaScript, so they can skip initializing the `ts-node` loader in each test process. To use the same setting in a compatible suite, add this to `.taprc`:

```yaml
type-strip-only: true
```

For TypeScript tests, this uses Node's native type stripping and bypasses tap's TypeScript compilation and type checking.

### SQLite and background jobs

On Node.js 24, run the [Fastify and SQLite profile](examples/sqlite/profile.js) across all four modes with the following command.

```sh
npm run --silent benchmark -- --framework sqlite --files 12 --cases 2 --jobs 4 --workers 4 --bootstrap-ms 0
```

Each application opens a private temporary SQLite database. A POST inserts an order and queues a job to mark it as indexed on a later event-loop turn. GET waits for queued jobs and returns only indexed orders. Reset waits for the queue before deleting rows. Closing the database removes its temporary storage. The report records both Fastify and SQLite versions.

### Local benchmark with native type stripping

These Windows runs use Node.js 24.22.2, tap 21.8.1, 12 files, two HTTP cases per file, four jobs, up to four application workers and no artificial bootstrap delay. Coverage and the Node compile cache were disabled. The table reports medians across three rounds. Peak memory is the sampled private memory of the whole process tree.

| Framework | Per file | Pooled | Instanced |
| --- | ---: | ---: | ---: |
| [Express](benchmark/results/windows-local-express-24-cases-node24.json) | 3.70 s / 511 MiB | 3.32 s / 576 MiB | 3.59 s / 486 MiB |
| [Fastify](benchmark/results/windows-local-fastify-24-cases-node24.json) | 3.92 s / 508 MiB | 3.74 s / 593 MiB | 3.86 s / 524 MiB |
| [NestJS](benchmark/results/windows-local-nestjs-24-cases-node24.json) | 5.92 s / 725 MiB | 3.63 s / 665 MiB | 4.33 s / 502 MiB |

In the matched Express run with tap's default loader, per-file, pooled and instanced took 5.40 s, 5.32 s and 5.44 s, respectively. Enabling `type-strip-only` reduced wall time by 32% to 38% across those modes. In the instanced mode, it also reduced peak tree memory from 1,103 to 486 MiB (56%). [Default-loader results](benchmark/results/windows-local-express-default-loader-24-cases-node24.json)

Reproduce the Express run with the command below. Use `--no-type-strip-only` for the same run with tap's default loader.

```sh
npm run --silent benchmark -- --framework express --files 12 --cases 2 --jobs 4 --workers 4 --bootstrap-ms 0 --mode per-file --mode pooled --mode instanced --resources
```

### GitHub Actions vs a local machine

This comparison and the historical cross-platform and stress results below used tap's default TypeScript loader.

On a developer machine tap runs as many test files at once as there are CPU cores. The pool then keeps one application process per busy job, while instances serve every job from one process. The same 120 cases were run on GitHub Actions (Linux, 2 jobs) and on a local Windows 11 machine with 12 cores (12 jobs). Each chart shows the two machines as separate blocks, and the percentage next to each instances bar compares it with the pool on the same machine.

<p align="center">
  <img alt="Memory of the application processes, pool then instances. GitHub Actions, 2 jobs: Fastify 75 to 70 MiB (−6%), Express 61 to 37 MiB (−39%), NestJS 101 to 76 MiB (−24%). Local machine, 12 jobs: Fastify 407 to 76 MiB (−81%), Express 365 to 36 MiB (−90%), NestJS 633 to 78 MiB (−88%)." src="docs/assets/benchmark-ci-vs-local-app-memory.svg" width="760">
</p>

<p align="center">
  <img alt="CPU time per file, pooled and with instances. GitHub Actions: Fastify 32.2, 28.2 and 27.8 s (−2% against the pool), Express 32.1, 30.8 and 31.1 s (+1%), NestJS 59.5, 45.6 and 46.0 s (+1%). Local machine: Fastify 59.6, 53.3 and 48.8 s (−9%), Express 56.3, 53.1 and 49.0 s (−8%), NestJS 78.8, 56.6 and 51.2 s (−10%)." src="docs/assets/benchmark-ci-vs-local-cpu.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time per file, pooled and with instances. GitHub Actions: Fastify 13.6, 12.1 and 12.0 s (−1% against the pool), Express 13.3, 12.8 and 13.1 s (+2%), NestJS 24.9, 19.6 and 19.8 s (+1%). Local machine: Fastify 8.4, 7.9 and 6.7 s (−14%), Express 8.0, 7.8 and 7.6 s (−2%), NestJS 10.5, 8.0 and 7.8 s (−3%)." src="docs/assets/benchmark-ci-vs-local-wall.svg" width="760">
</p>

| Pool → instances | Application processes | Their peak memory | CPU time | Wall time |
| --- | ---: | ---: | ---: | ---: |
| NestJS, Actions | 2 → **1** | 101 → **76 MiB** (−24%) | 45.6 → 46.0 s (+1%) | 19.6 → 19.8 s (+1%) |
| NestJS, local | 12 → **1** | 633 → **78 MiB** (−88%) | 56.6 → **51.2 s** (−10%) | 8.0 → 7.8 s (−3%) |
| Fastify, Actions | 2 → **1** | 75 → **70 MiB** (−6%) | 28.2 → 27.8 s (−2%) | 12.1 → 12.0 s (−1%) |
| Fastify, local | 11 → **1** | 407 → **76 MiB** (−81%) | 53.3 → **48.8 s** (−9%) | 7.9 → **6.7 s** (−14%) |
| Express, Actions | 2 → **1** | 61 → **37 MiB** (−39%) | 30.8 → 31.1 s (+1%) | 12.8 → 13.1 s (+2%) |
| Express, local | 11 → **1** | 365 → **36 MiB** (−90%) | 53.1 → **49.0 s** (−8%) | 7.8 → 7.6 s (−2%) |

Instances pay off where tap runs many jobs: locally they cut the memory of the application processes by 81% to 90% and CPU time by 8% to 10% against the pool, because one process replaces a cold start per job. On a CI runner with 2 jobs the pool already needs only 2 applications, so instances match it. Both stay ahead of a new application per file on both machines. The whole process tree, dominated by tap's own test processes, uses about the same memory in every mode: about 600 MiB on Actions and 3 GiB locally.

The local figures come from one machine and the median of 3 rounds. Memory is PSS on Linux and private bytes on Windows, so compare modes within one machine, not machines with each other. Windows has no CPU accounting for a process tree, so the local CPU time adds the last sample of each process and slightly undercounts short-lived ones.

### 1,000 HTTP test files

The largest run has 1,000 tap files with one HTTP case each, 8 tap jobs and up to 8 pool workers. Without RunWarm, every file starts its own application. The pool starts 5 or fewer, and instances start one.

<p align="center">
  <img alt="Wall time for 1,000 HTTP test files on Linux. Fastify: 375 s with a new app per case, 338 s with the RunWarm pool, 323 s with RunWarm instances. Express: 367 s, 330 s and 333 s. NestJS: 534 s, 389 s and 378 s." src="docs/assets/benchmark-1000-wall.svg" width="760">
</p>

<p align="center">
  <img alt="CPU time for 1,000 HTTP test files on Linux. Fastify: 1,249 s with a new app per case, 1,112 s with the RunWarm pool, 1,066 s with RunWarm instances. Express: 1,256 s, 1,129 s and 1,140 s. NestJS: 1,777 s, 1,281 s and 1,253 s." src="docs/assets/benchmark-1000-cpu.svg" width="760">
</p>

| 1,000 files on Linux | App startups | Wall time | CPU time | Peak memory |
| --- | ---: | ---: | ---: | ---: |
| NestJS 11.2.12, pool | 1,000 → **5** | 534 s → **389 s** (−27%) | 1,777 s → **1,281 s** (−28%) | 1,930 → 1,797 MiB |
| NestJS 11.2.12, instances | 1,000 → **1** | 534 s → **378 s** (−29%) | 1,777 s → **1,253 s** (−29%) | 1,930 → 1,838 MiB |
| Fastify 5.12.8, pool | 1,000 → **3** | 375 s → **338 s** (−10%) | 1,249 s → **1,112 s** (−11%) | 1,821 → 1,675 MiB |
| Fastify 5.12.8, instances | 1,000 → **1** | 375 s → **323 s** (−14%) | 1,249 s → **1,066 s** (−15%) | 1,821 → 1,821 MiB |
| Express 5.3.0, pool | 1,000 → **5** | 367 s → **330 s** (−10%) | 1,256 s → **1,129 s** (−10%) | 1,861 → 1,746 MiB |
| Express 5.3.0, instances | 1,000 → **1** | 367 s → **333 s** (−9%) | 1,256 s → **1,140 s** (−9%) | 1,861 → 1,676 MiB |

CPU time is the user and system time of the whole process tree, and peak memory is its proportional set size (PSS). RunWarm saves machine time as well as wall time: the NestJS run uses about 8 fewer CPU minutes, which matters on shared CI runners and machines that run several suites at once. Peak memory barely moves, because the 8 tap jobs and their test processes dominate it. The 1,000-file figures come from one round each; the [10- and 100-file runs](benchmark/results) show the same trend with 3 rounds each.

### Smaller suites on Linux, Windows and macOS

<p align="center">
  <img alt="Wall time for 120 HTTP test cases on Linux. Fastify: 13.6 s per file, 12.1 s pooled, 12.0 s with instances. Express: 13.3 s, 12.8 s, 13.1 s. NestJS: 24.9 s, 19.6 s, 19.8 s." src="docs/assets/benchmark-wall-linux.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 HTTP test cases on Windows. Fastify: 6.1 s per file, 5.9 s pooled, 5.6 s with instances. Express: 5.9 s, 5.5 s, 5.6 s. NestJS: 7.8 s, 6.1 s, 6.7 s." src="docs/assets/benchmark-wall-windows.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 HTTP test cases on macOS. Fastify: 3.1 s per file, 3.0 s pooled, 3.4 s with instances. Express: 2.6 s, 2.6 s, 2.4 s. NestJS: 5.2 s, 3.6 s, 3.8 s." src="docs/assets/benchmark-wall-macos.svg" width="760">
</p>

| New app per file → pool / instances | Linux, 120 cases | Windows, 24 cases | macOS, 24 cases |
| --- | ---: | ---: | ---: |
| NestJS 11.2.12 | 24.9 s → **19.6 s** (−21%) / **19.8 s** (−20%) | 7.8 s → **6.1 s** (−22%) / **6.7 s** (−15%) | 5.2 s → **3.6 s** (−31%) / **3.8 s** (−26%) |
| Fastify 5.12.8 | 13.6 s → **12.1 s** (−11%) / **12.0 s** (−12%) | 6.1 s → **5.9 s** (−4%) / **5.6 s** (−8%) | 3.1 s → 3.0 s (−5%) / 3.4 s (+8%) |
| Express 5.3.0 | 13.3 s → **12.8 s** (−4%) / **13.1 s** (−1%) | 5.9 s → **5.5 s** (−6%) / **5.6 s** (−5%) | 2.6 s → 2.6 s (+3%) / **2.4 s** (−5%) |

These runs use 2 tap jobs and up to 2 workers and report the median of 3 rounds. With 2 jobs, the pool and instances are within the run-to-run variation of a shared runner of each other. The gain grows with the cost of starting the application: NestJS builds a dependency injection container on every start, while a minimal Express app starts quickly and saves little, because tap still starts a process for every test file. Applications that connect to databases, run migrations or warm caches at startup should save more than these minimal examples.

### Run it yourself

The Actions figures come from the `Application pool benchmark` workflow on GitHub Actions (Node.js 24, node-tap 21.8.1), and the local ones from the same script on a Windows 11 machine. The raw results are in [benchmark/results](benchmark/results), with the local runs in the `windows-local-*` files.

```sh
npm run --silent benchmark -- --framework fastify --bootstrap-ms 0
```

`--framework` accepts `fastify`, `express`, `nestjs` and `sqlite`, and `--mode` picks `per-case`, `per-file`, `pooled` or `instanced` (all four by default). `--instances` sets the cases each worker serves in the `instanced` mode and defaults to `--jobs`. Pass `--no-type-strip-only` to measure with tap's default TypeScript loader. The JSON output records which setting was used. `--resources` adds CPU and memory sampling: on Linux with procps, GNU `time` and GNU `timeout`, and on Windows through CIM in PowerShell. To reproduce the historical local comparison on a 12-core machine, run `npm run --silent benchmark -- --framework nestjs --files 30 --cases 4 --jobs 12 --workers 12 --bootstrap-ms 0 --mode per-file --mode pooled --mode instanced --no-type-strip-only --resources`. `node benchmark/chart.js` draws the charts from the result files.

## Status and roadmap

RunWarm is at version 0.x: until 1.0.0, a minor version can still change options or profile hook behavior, and the [changelog](CHANGELOG.md) marks each such change. The acceptance suite installs the package as a user would and covers reuse and reset, concurrent reservations, failing profiles, crashed workers, disconnected clients and interrupted runs.

- Compare the SQLite benchmark with a production CI suite using an external database and job queue.
- Evaluate multiple profiles per run.

## Contributing

See the [contributing guide](CONTRIBUTING.md) for the development setup and commit conventions.

## License

[MIT](LICENSE) © 2026 Paulo Fabene.
