import { assert, test } from 'orca/testing'
import { compareAll, EMPTY_HISTORY, record, type RiskFact, type Summary } from './model'

const now = new Date('2026-12-09T02:30:00Z')

test('file history: the first file has nothing to compare, an older one is ignored, a changed 口径 never counts an item as removed', () => {
  const run = (asOf: string, schema: string, items: Record<string, RiskFact>): Summary<RiskFact> => ({ asOf, schema, items })
  let h = record(EMPTY_HISTORY, 'redflags', run('2026-12-08', 'a', { 'A:900001': { name: '示例能源', flags: 0 }, 'A:900002': { name: '示例电器', flags: 1 } }), now)
  assert.equal(compareAll(h).redflags.status, 'first')
  assert.equal(h.enabledAt, now.toISOString())
  h = record(h, 'redflags', run('2026-12-07', 'a', {}), now)
  assert.equal(h.redflags.length, 1)
  h = record(h, 'redflags', run('2026-12-09', 'a', { 'A:900001': { name: '示例能源', flags: 2 } }), now)
  const c = compareAll(h).redflags
  assert.deepEqual(c.status === 'ok' ? c.changes.map((x) => `${x.kind}:${x.key}`) : [], ['risk:A:900001', 'removed:A:900002'])
  const d = compareAll(record(h, 'redflags', run('2026-12-10', 'b', {}), now)).redflags
  assert.deepEqual(d.status === 'ok' ? [d.schemaChanged, d.changes.length] : [], [true, 0])
})
