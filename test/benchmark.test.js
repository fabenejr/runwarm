import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = new URL('../', import.meta.url)
const { packages } = JSON.parse(await readFile(new URL('package-lock.json', root), 'utf8'))

test('SQLite jobs finish before reset and isolated cases do not share orders', async () => {
  const { stdout } = await exec(process.execPath, [
    'benchmark/run.js', '--framework', 'sqlite', '--files', '2', '--cases', '2',
    '--jobs', '2', '--workers', '1', '--rounds', '1', '--bootstrap-ms', '0',
  ], { cwd: root })
  const report = JSON.parse(stdout)
  assert.equal(report.framework.sqlite, process.versions.sqlite)
  assert.equal(report.runs.length, 4)
  for (const run of report.runs) assert.equal(run.reset.count, 4)
})

for (const enabled of [true, false]) {
  test('benchmark with type-strip-only ' + enabled, async () => {
    const args = ['benchmark/run.js', '--files', '1', '--cases', '1', '--rounds', '1', '--bootstrap-ms', '0']
    if (!enabled) args.push('--no-type-strip-only')
    const { stdout } = await exec(process.execPath, args, { cwd: root })
    const report = JSON.parse(stdout)
    assert.equal(report.settings['type-strip-only'], enabled)
    assert.equal(report.framework.version, packages['node_modules/fastify'].version)
    assert.equal(report.tap, packages['node_modules/tap'].version)
    assert.deepEqual(report.runs.map(run => run.mode), ['per-case', 'per-file', 'pooled', 'instanced'])
  })
}
