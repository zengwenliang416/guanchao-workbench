import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { FormatError } from '../shared/check'
import { findBySymbol } from '../shared/symbol'
import { checkValue, readRedflags, readRedflagsIndex, statusTag } from './model'

const FIXTURES = new URL('../../fixtures/redflags/', import.meta.url).pathname
const fixture = (name: string) => JSON.parse(readFileSync(FIXTURES + name, 'utf8'))
const read = (data: unknown, symbol = 'ZEXA') => readRedflags('US_ZEXA.json', JSON.stringify(data), symbol)
const failsAt = (data: unknown, field: string, message: RegExp) =>
  assert.throws(() => read(data), (e) => e instanceof FormatError && e.file === 'US_ZEXA.json' && e.field === field && message.test(e.message))

test('index: files outside redflags/ refused, matched by code with leading zeros kept', () => {
  const index = readRedflagsIndex('index.json', JSON.stringify({ ...fixture('index.json'), items: [...fixture('index.json').items, { symbol: 'X', market: 'FX', file: '../bars/x.json', flag_count: 0 }] }))
  assert.equal(findBySymbol(index.items, ' zexa ')?.file, 'US_ZEXA.json')
  assert.equal(findBySymbol(index.items, '009001')?.flag_count, 2)
  assert.equal(findBySymbol(index.items, '9001'), null)
  assert.deepEqual([index.items[5].market, index.items[5].fileProblem], [{ known: false, raw: 'FX' }, '不能包含 ..'])
  assert.throws(
    () => readRedflagsIndex('index.json', JSON.stringify({ items: [{ symbol: 'A', market: 'A', file: 'a.json', flag_count: -1 }] })),
    (e) => e instanceof FormatError && e.field === 'items[0].flag_count'
  )
})

test('reads a report: null value shows —, unknown status keeps its text marked 未知', () => {
  const zexa = read(fixture('US_ZEXA.json'))
  assert.deepEqual(zexa.checks.map((c) => statusTag(c.status).cls), ['ok', 'flag', 'review', 'ok', 'ok', 'na'])
  assert.equal(checkValue(zexa.checks[5].value), '—')
  assert.equal(zexa.checks[5].detail, '示例：没有该披露项，需读年报附注')
  const energy = readRedflags('A_900001.json', JSON.stringify(fixture('A_900001.json')), '900001')
  assert.deepEqual([statusTag(energy.checks[3].status).label, statusTag(energy.checks[3].status).cls], ['未知', 'unknown'])
  assert.match(statusTag(energy.checks[3].status).title ?? '', /unknown_status/)
  assert.equal(statusTag({ known: false, raw: 'insufficient_data' }).label, '数据不足')
})

test('flag_count is required; the file must be about the code the index lists', () => {
  const data = fixture('US_ZEXA.json')
  delete data.flag_count
  failsAt(data, 'flag_count', /缺少这个字段/)
  failsAt({ ...fixture('US_ZEXA.json'), flag_count: 1.5 }, 'flag_count', /整数/)
  failsAt({ ...fixture('US_ZEXA.json'), checks: [{ key: 'k', name: 'n', value: 'x', status: 'ok' }] }, 'checks[0].value', /应为数字/)
  assert.throws(() => read(fixture('US_ZEXA.json'), 'QOVR'), (e) => e instanceof FormatError && e.field === 'symbol' && /index.json 把这个文件列给了 QOVR/.test(e.message))
})
