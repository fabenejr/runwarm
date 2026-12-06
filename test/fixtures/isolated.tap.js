import t from 'tap'
import { setTimeout } from 'node:timers/promises'
import { withApp } from 'runwarm'

// Three cases hold their applications at the same time and each must see only its own orders.
t.test('concurrent cases get isolated instances', async t => {
  const names = ['first', 'second', 'third']
  const inside = Promise.withResolvers()
  let arrived = 0
  const pids = await Promise.all(names.map(name => withApp(name, async ({ url }) => {
    if (++arrived === names.length) inside.resolve()
    const together = await Promise.race([inside.promise.then(() => true), setTimeout(10_000, false, { ref: false })])
    t.ok(together, name + ' overlapped with the other cases')
    const orders = new URL('/orders', url)
    t.same(await (await fetch(orders)).json(), [], name + ' starts empty')
    t.same(await (await fetch(orders, { method: 'POST' })).json(), { id: 1 }, name + ' creates its first order')
    t.same(await (await fetch(orders)).json(), [{ id: 1 }], name + ' sees only its own order')
    return (await fetch(new URL('/pid', url))).text()
  })))
  t.equal(new Set(pids).size, 1, 'one worker served every case')
})
