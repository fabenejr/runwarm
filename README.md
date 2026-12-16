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

These runs use [commit c623de0](https://github.com/fabenejr/runwarm/commit/c623de0fb90ebdd38dba775f8f9087f9506fdbc8), Windows 11, Node.js 24.22.2 and tap 21.8.1. Each run covers 24 HTTP cases in 12 files with four jobs, up to four application workers and no artificial bootstrap delay. Coverage and the Node compile cache were disabled. The table shows the median wall time for the entire suite and the median sampled peak private memory of the whole process tree over three rounds.

| Framework | Per file | Pooled | Instanced |
| --- | ---: | ---: | ---: |
| [Fastify](benchmark/results/windows-local-fastify-24-cases-node24.json) | 3.31 s / 586 MiB | 2.89 s / 594 MiB | 2.76 s / 496 MiB |
| [Express](benchmark/results/windows-local-express-24-cases-node24.json) | 2.99 s / 496 MiB | 2.76 s / 583 MiB | 2.70 s / 489 MiB |
| [NestJS](benchmark/results/windows-local-nestjs-24-cases-node24.json) | 4.40 s / 662 MiB | 3.04 s / 662 MiB | 2.92 s / 509 MiB |
| [Fastify + SQLite](benchmark/results/windows-local-sqlite-24-cases-node24.json) | 3.34 s / 546 MiB | 2.87 s / 597 MiB | 3.03 s / 496 MiB |

With SQLite 3.53.4, the pool finished fastest. Instances used 101 MiB less peak memory than the pool. The SQLite workload also ran with a new application per case, taking 3.39 s.

The [matched Express run with tap's default loader](benchmark/results/windows-local-express-default-loader-24-cases-node24.json) isolates the loader setting. Switching to native type stripping reduced wall time by 36% to 41%. Both runs used the same RunWarm code.

| Express mode | Wall time, default → native | Peak tree memory, default → native |
| --- | ---: | ---: |
| Per file | 4.67 s → 2.99 s (−36%) | 1066 MiB → 496 MiB (−53%) |
| Pooled | 4.45 s → 2.76 s (−38%) | 1197 MiB → 583 MiB (−51%) |
| Instanced | 4.60 s → 2.70 s (−41%) | 1091 MiB → 489 MiB (−55%) |

Reproduce the Express run with the command below. Append `--no-type-strip-only` for the default loader.

```sh
npm run --silent benchmark -- --framework express --files 12 --cases 2 --jobs 4 --workers 4 --bootstrap-ms 0 --mode per-file --mode pooled --mode instanced --resources
```

### GitHub Actions vs a local machine

We ran 120 cases across 30 files on [GitHub Actions](https://github.com/fabenejr/runwarm/actions/runs/49685694087) with two jobs on Linux and on Windows 11 with 12 jobs locally. Both used native type stripping. The charts compare instances with the pool on each machine. Percentages throughout use unrounded measurements.

<p align="center">
  <img alt="Peak worker memory for 120 cases. Instances used 74% to 91% less memory than the pool locally and 3% to 36% less on Actions." src="docs/assets/benchmark-ci-vs-local-app-memory.svg" width="760">
</p>

<p align="center">
  <img alt="CPU time for 120 cases. Locally, instances reduced CPU time by 8% to 21% compared with the pool." src="docs/assets/benchmark-ci-vs-local-cpu.svg" width="760">
</p>

<p align="center">
  <img alt="Time to run 120 cases. The pool finished fastest on Linux. Instances finished fastest locally for Express and NestJS." src="docs/assets/benchmark-ci-vs-local-wall.svg" width="760">
</p>

| Pool → instances | App startups | Peak worker memory | CPU time | Wall time |
| --- | ---: | ---: | ---: | ---: |
| Fastify, Actions | 2 → 1 | 72 MiB → 70 MiB (−3%) | 23.0 s → 23.6 s (+2%) | 8.8 s → 8.9 s (+1%) |
| Fastify, local | 12 → 1 | 434 MiB → 111 MiB (−74%) | 29.5 s → 27.1 s (−8%) | 4.4 s → 4.8 s (+9%) |
| Express, Actions | 2 → 1 | 64 MiB → 41 MiB (−36%) | 23.8 s → 24.0 s (+1%) | 9.2 s → 9.4 s (+2%) |
| Express, local | 12 → 1 | 401 MiB → 37 MiB (−91%) | 27.2 s → 25.0 s (−8%) | 4.7 s → 4.1 s (−14%) |
| NestJS, Actions | 2 → 1 | 100 MiB → 78 MiB (−22%) | 15.5 s → 16.3 s (+5%) | 5.9 s → 6.4 s (+8%) |
| NestJS, local | 12 → 1 | 631 MiB → 78 MiB (−88%) | 34.3 s → 27.0 s (−21%) | 5.8 s → 5.7 s (−3%) |

With 12 local jobs, switching from the pool to instances reduced application startups from 12 to one. Express finished 14% sooner and NestJS finished 3% sooner. Fastify took 9% longer despite using less CPU time and worker memory. On the two-job Linux runner instances took 1% to 8% longer than the pool.

Each figure is the median of three rounds. Worker memory is proportional set size (PSS) on Linux and private bytes on Windows. Compare modes within each machine. Windows CPU time sums the last observed value for each process and can undercount short-lived processes.

### 1,000 HTTP test files

Each Linux run used eight jobs and one case per file. The baseline starts a new app for each case. The pool allows up to eight workers and the instanced profile shares one worker. Each 1,000-file result is a single run. The [10- and 100-file workloads](benchmark/results) use three rounds each.

<p align="center">
  <img alt="Wall time on Linux for 1,000 files using a new application per case, the pool or instances. The table includes the SQLite workload." src="docs/assets/benchmark-1000-wall.svg" width="760">
</p>

<p align="center">
  <img alt="Total user and system CPU time for the same 1,000-file Linux runs." src="docs/assets/benchmark-1000-cpu.svg" width="760">
</p>

| 1,000 files on Linux | App startups | Wall time | CPU time | Peak tree memory |
| --- | ---: | ---: | ---: | ---: |
| Fastify, pool | 1000 → 8 | 249 s → 192 s (−23%) | 838 s → 629 s (−25%) | 801 MiB → 940 MiB |
| Fastify, instances | 1000 → 1 | 249 s → 193 s (−22%) | 838 s → 641 s (−24%) | 801 MiB → 843 MiB |
| Express, pool | 1000 → 8 | 292 s → 245 s (−16%) | 971 s → 803 s (−17%) | 736 MiB → 834 MiB |
| Express, instances | 1000 → 1 | 292 s → 245 s (−16%) | 971 s → 816 s (−16%) | 736 MiB → 723 MiB |
| NestJS, pool | 1000 → 8 | 320 s → 188 s (−41%) | 1101 s → 629 s (−43%) | 897 MiB → 955 MiB |
| NestJS, instances | 1000 → 1 | 320 s → 187 s (−42%) | 1101 s → 634 s (−42%) | 897 MiB → 796 MiB |
| Fastify + SQLite, pool | 1000 → 8 | 215 s → 160 s (−25%) | 740 s → 543 s (−27%) | 853 MiB → 919 MiB |
| Fastify + SQLite, instances | 1000 → 1 | 215 s → 161 s (−25%) | 740 s → 550 s (−26%) | 853 MiB → 848 MiB |

Across these four workloads, the pool and instances cut wall time by 16% to 42% compared with starting an application per case. The pool used more peak tree memory in all four runs. For NestJS, switching from the pool to instances reduced peak tree memory from 955 to 796 MiB with about one second of difference in elapsed time. The SQLite run used SQLite 3.54.1.

GitHub Actions stress runs for [NestJS](https://github.com/fabenejr/runwarm/actions/runs/49685699196), [Fastify](https://github.com/fabenejr/runwarm/actions/runs/49685705305), [Express](https://github.com/fabenejr/runwarm/actions/runs/49685709520), [SQLite](https://github.com/fabenejr/runwarm/actions/runs/49685713888).

### Smaller suites on Linux, Windows and macOS

<p align="center">
  <img alt="Wall time for 120 cases on Linux. The pool reduced elapsed time by 13% to 35% compared with a new app per file." src="docs/assets/benchmark-wall-linux.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 cases on Windows. Instances finished fastest for all three frameworks." src="docs/assets/benchmark-wall-windows.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 cases on macOS. Instances finished fastest for Fastify and NestJS. Express finished fastest with a new app per file." src="docs/assets/benchmark-wall-macos.svg" width="760">
</p>

| Fastify 5.12.8 | 10.9 s → 8.8 s (−19%) / 8.9 s (−18%) | 3.7 s → 3.6 s (−2%) / 3.5 s (−6%) | 3.1 s → 3.2 s (+5%) / 2.8 s (−8%) |
| Express 5.3.0 | 10.6 s → 9.2 s (−13%) / 9.4 s (−12%) | 3.6 s → 3.4 s (−6%) / 3.3 s (−7%) | 2.2 s → 2.5 s (+15%) / 3.2 s (+47%) |
| NestJS 11.2.12 | 9.0 s → 5.9 s (−35%) / 6.4 s (−29%) | 3.2 s → 2.3 s (−29%) / 2.3 s (−30%) | 3.2 s → 2.7 s (−17%) / 2.4 s (−26%) |

### Run it yourself

The Actions figures come from the `Application pool benchmark` workflow on GitHub Actions (Node.js 24, node-tap 21.8.1), and the local ones from the same script on a Windows 11 machine. The raw results are in [benchmark/results](benchmark/results), with the local runs in the `windows-local-*` files.

```sh
npm run --silent benchmark -- --framework fastify --bootstrap-ms 0
```

`--framework` accepts `fastify`, `express`, `nestjs` and `sqlite`, and `--mode` picks `per-case`, `per-file`, `pooled` or `instanced` (all four by default). `--instances` sets the cases each worker serves in the `instanced` mode and defaults to `--jobs`. Pass `--no-type-strip-only` to measure with tap's default TypeScript loader. The JSON output records which setting was used. `--resources` adds CPU and memory sampling: on Linux with procps, GNU `time` and GNU `timeout`, and on Windows through CIM in PowerShell. To reproduce the 120-case local comparison with 12 jobs, run `npm run --silent benchmark -- --framework nestjs --files 30 --cases 4 --jobs 12 --workers 12 --bootstrap-ms 0 --mode per-file --mode pooled --mode instanced --resources`. `node benchmark/chart.js` draws the charts from the result files.

## Status and roadmap

RunWarm is at version 0.x: until 1.0.0, a minor version can still change options or profile hook behavior, and the [changelog](CHANGELOG.md) marks each such change. The acceptance suite installs the package as a user would and covers reuse and reset, concurrent reservations, failing profiles, crashed workers, disconnected clients and interrupted runs.

- Compare the SQLite benchmark with a production CI suite using an external database and job queue.
- Evaluate multiple profiles per run.

## Contributing

See the [contributing guide](CONTRIBUTING.md) for the development setup and commit conventions.

## License

[MIT](LICENSE) © 2026 Paulo Fabene.
