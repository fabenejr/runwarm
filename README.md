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

When integration tests start the same app in every file, they repeat the work of loading routes, opening connections and preparing dependencies. RunWarm is a node-tap plugin: the tap runner keeps a bounded set of applications running, hands one to each test case through `t.withApp()` and resets its state afterwards. It works with any Node.js HTTP or HTTPS application, with ready-made examples for NestJS, Fastify and Express.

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

The metrics report includes total duration, workers started and discarded, failed resets, the highest number of cases served at once (`peakConcurrentCases`), globals left behind by isolated cases (`isolationWarnings`), each worker's cold start split into process start (`processStart`), profile import (`profileImport`) and the `start` or `boot` hook (`bootstrap`), time waiting for a free worker (`queueWait`), time to prepare a worker for a case (`prepare`, which includes `start` for the first case that reaches a new worker, or `instance` for isolated profiles), reset round-trip time (`dispose` for isolated profiles) and the highest peak RSS of any application process. The `reset` timings count every attempt, including failed ones, and `resetFailures` counts the failures.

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

## Limitations

- Coverage and `--changed` do not follow the application process.
- Each run loads one profile.
- node-tap still runs every test file in its own process. RunWarm saves application startups, not test process startups.
- Interrupting the runner behaves as in plain node-tap, which can wait for the test timeout before exiting. If the runner is killed, workers exit without running `stop`.

## Benchmarks

The benchmark packs RunWarm, installs it in a temporary project, adds the plugin and runs the same HTTP cases against a real Fastify, Express or NestJS application with no artificial startup delay. Each case lists, creates and lists orders. It compares a new application per case or per file with the RunWarm pool.

### 1,000 HTTP test files

The largest run has 1,000 tap files with one HTTP case each, 8 tap jobs and 8 pool workers. Without the pool, every file starts its own application. With it, the whole run starts 8 or fewer.

<p align="center">
  <img alt="Wall time for 1,000 HTTP test files on Linux. Fastify: 502 s with a new app per case, 433 s with the RunWarm pool. Express: 534 s and 493 s. NestJS: 623 s and 464 s." src="docs/assets/benchmark-1000-wall.svg" width="760">
</p>

<p align="center">
  <img alt="CPU time for 1,000 HTTP test files on Linux. Fastify: 1,728 s with a new app per case, 1,476 s with the RunWarm pool. Express: 1,761 s and 1,612 s. NestJS: 2,124 s and 1,559 s." src="docs/assets/benchmark-1000-cpu.svg" width="760">
</p>

| 1,000 files on Linux | App startups | Wall time | CPU time | Peak memory |
| --- | ---: | ---: | ---: | ---: |
| NestJS 11.2.12 | 1,000 → **8** | 623 s → **464 s** (−25%) | 2,124 s → **1,559 s** (−27%) | 1,926 → 1,991 MiB |
| Fastify 5.12.8 | 1,000 → **6** | 502 s → **433 s** (−14%) | 1,728 s → **1,476 s** (−15%) | 1,795 → 1,819 MiB |
| Express 5.3.0 | 1,000 → **7** | 534 s → **493 s** (−8%) | 1,761 s → **1,612 s** (−8%) | 1,698 → 1,800 MiB |

CPU time is the user and system time of the whole process tree, and peak memory is its proportional set size (PSS). The pool saves machine time as well as wall time: the NestJS run uses about 9 fewer CPU minutes, which matters on shared CI runners and machines that run several suites at once. Peak memory does not drop, because the 8 tap jobs and their test processes dominate it, and the warm applications add a little. The 1,000-file figures come from one round each; the [10- and 100-file runs](benchmark/results) show the same trend with 3 rounds each.

### Smaller suites on Linux, Windows and macOS

<p align="center">
  <img alt="Wall time for 120 HTTP test cases on Linux. Fastify: 14.2 s per case, 13.8 s per file, 12.1 s pooled. Express: 13.6 s, 13.7 s, 12.9 s. NestJS: 19.8 s, 18.9 s, 15.0 s." src="docs/assets/benchmark-wall-linux.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 HTTP test cases on Windows. Fastify: 4.1 s per case, 4.1 s per file, 3.6 s pooled. Express: 3.6 s, 3.6 s, 3.4 s. NestJS: 8.6 s, 8.0 s, 6.1 s." src="docs/assets/benchmark-wall-windows.svg" width="760">
</p>

<p align="center">
  <img alt="Wall time for 24 HTTP test cases on macOS. Fastify: 4.9 s per case, 4.8 s per file, 4.5 s pooled. Express: 4.1 s, 3.6 s, 3.4 s. NestJS: 6.5 s, 6.0 s, 3.6 s." src="docs/assets/benchmark-wall-macos.svg" width="760">
</p>

| Pool vs. new app per file | Linux, 120 cases | Windows, 24 cases | macOS, 24 cases |
| --- | ---: | ---: | ---: |
| NestJS 11.2.12 | 18.9 s → **15.0 s** (−21%) | 8.0 s → **6.1 s** (−23%) | 6.0 s → **3.6 s** (−39%) |
| Fastify 5.12.8 | 13.8 s → **12.1 s** (−12%) | 4.1 s → **3.6 s** (−11%) | 4.8 s → **4.5 s** (−6%) |
| Express 5.3.0 | 13.7 s → **12.9 s** (−6%) | 3.6 s → **3.4 s** (−6%) | 3.6 s → **3.4 s** (−7%) |

These runs use 2 tap jobs and 2 pool workers and report the median of 3 rounds. On Linux the pool also cut CPU time by 6% to 23% with about the same peak memory. The gain grows with the cost of starting the application: NestJS builds a dependency injection container on every start, while a minimal Express app starts quickly and saves little, because tap still starts a process for every test file. Applications that connect to databases, run migrations or warm caches at startup should save more than these minimal examples.

### Run it yourself

All figures come from the `Application pool benchmark` workflow on GitHub Actions (Node.js 24, node-tap 21.8.1). The raw results are in [benchmark/results](benchmark/results).

```sh
npm run --silent benchmark -- --framework fastify --bootstrap-ms 0
```

`--framework` accepts `fastify`, `express` and `nestjs`. `--resources` adds CPU and memory sampling on Linux with procps, GNU `time` and GNU `timeout`. `node benchmark/chart.js` draws the charts from the result files.

## Status and roadmap

RunWarm is at version 0.x: until 1.0.0, a minor version can still change options or profile hook behavior, and the [changelog](CHANGELOG.md) marks each such change. The acceptance suite installs the package as a user would and covers reuse and reset, concurrent reservations, failing profiles, crashed workers, disconnected clients and interrupted runs.

- Measure a real CI suite with a database-backed profile and background jobs.
- Collect application coverage and track changed files for `tap --changed`.
- Evaluate multiple profiles per run.

## Contributing

See the [contributing guide](CONTRIBUTING.md) for the development setup and commit conventions.

## License

[MIT](LICENSE) © 2026 Paulo Fabene.
