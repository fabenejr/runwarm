# Changelog

## Unreleased

- Enable `--app-track-imports` on Node.js 24 to include worker imports in `tap --changed`. Runs with no selected tests now exit without starting a coordinator.
- Cancel queued reservations without rebuilding the waiting list and stop searching for a worker as soon as an idle one is available.
- Enable `--app-coverage` to include V8 coverage from application workers in tap reports.
- Run the Fastify benchmark with `--framework sqlite` on Node.js 24 to exercise a temporary database and queued jobs.

## 0.3.1

- Workers now finish disposing outstanding instances and run `shutdown` even when a synchronous `dispose` hook returns nothing or throws. The first cleanup failure is preserved.
- Benchmarks use locked dependencies and report the framework and tap versions installed in the temporary project.

## 0.3.0

- Isolated profiles: a profile with `boot`, `instance`, `dispose` and `shutdown` hooks boots shared state once per worker and gives every case an application instance of its own, so no case waits for a reset. With the new `app-instances` option above `1`, one worker serves that many cases at the same time. A disconnected case only disposes its instance. Globals that appear in a worker after a case are reported on stderr and counted in `isolationWarnings`.
- A case now goes to a running worker before a new one is started, so it no longer pays a cold start while another worker sits idle.
- A discarded worker is stopped in the background: the failing case gets its error at once, and the worker's position is reused after `stop` finishes. With `app-instances` above `1`, the worker's other cases finish first.
- The metrics report adds `processStart` and `profileImport`, which with `bootstrap` make up a worker's cold start, and `peakConcurrentCases`.
- The benchmark adds the `instanced` mode, measures CPU and memory on Windows as well as Linux, and reports the memory of the application processes alone. The README compares GitHub Actions with a local 12-core machine, where instances use 81% to 90% less memory for the application processes than the pool.
- Lifecycle commands carry an id, so a late answer from a worker that timed out is never taken for another command's answer.
- `app-prewarm` option starts the given number of applications in the background before the first test asks for one, so a slow `start` overlaps with tap loading the test files. It is off by default. A warm-up that fails discards the worker, and the next test starts a new one and sees the real error.
- `app-metrics-file` option writes the metrics report as JSON to a file, so CI can read it without relying on the runner's stderr.
- The metrics report adds `workersDiscarded`, `resetFailures` and a `prepare` timing. The existing fields keep their meaning, and `prepare` and `reset` count every attempt, including failed ones.
- **Changed:** `withApp` now tells a loaded plugin without `app-profile` (`RunWarm is idle`) from a project without the plugin (`RunWarm is not running`). Code that matched the old message for the first case needs updating.
- A metrics file that cannot be written is reported on stderr and does not fail the run.
- The README documents the `EPERM` symlink error when adding the plugin on Windows and explains why `app-metrics` output may not show in the default reporter.

## 0.2.0

First release outside the alpha channel. RunWarm follows semantic versioning: until 1.0.0, a minor version can change options or profile hook behavior, and each such change is marked below.

- **Changed:** the case name passed by `t.withApp()` is now the full name of `t`, including the test file and parent tests, such as `test/orders.test.js > checkout > pays by card`. Profiles that match on the bare test name need updating. Names passed to `withApp(caseName, callback)` are unchanged.
- **Changed:** a worker retired after a failed preparation or reset, or a disconnected client, now runs its `stop` hook before it is killed, unless it timed out. `stop` must cope with an application whose state was not reset.
- `app-timeout` option for the profile hook timeout, still 30 seconds by default.
- Application workers no longer inherit the pool's socket address and token.
- Shutdown stops every worker even when one `stop` hook fails, and reports all failures.
- The control message size limit applies to each message.
- The README explains how to use a TypeScript profile and shows benchmark results for 1,000 HTTP test files and for smaller suites on Linux, Windows and macOS.

## 0.1.0-alpha.1

- Type declarations for `defineAppProfile` and `withApp`.
- `funding` field pointing to GitHub Sponsors.
- The npm page now shows the npm install instructions and describes how the pool works without a Mermaid diagram.

## 0.1.0-alpha.0

First pre-release.

- node-tap plugin (`runwarm/plugin`) with `t.withApp()` and the `app-profile`, `app-workers` and `app-metrics` options.
- Bounded pool of application workers with `start`, `prepare`, `reset` and `stop` profile hooks.
- Workers are discarded after a failed preparation or reset, a crash or a disconnected client.
