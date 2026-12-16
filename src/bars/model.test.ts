import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { FormatError } from '../shared/check'
import { findBars, readBars, readBarsIndex, readColorMode, redUp } from './model'
import { candleData, partialMarkers, upDown, volumeData } from './view'

const FIXTURES = new URL('../../fixtures/bars/', import.meta.url).pathname
const fixture = (name: string) => JSON.parse(readFileSync(FIXTURES + name, 'utf8'))
const read = (data: unknown, symbol = 'NQ=F') => readBars('FUT_NQ_F.json', JSON.stringify(data), symbol)
const failsAt = (data: unknown, field: string, message: RegExp) =>
  assert.throws(() => read(data), (e) => e instanceof FormatError && e.file === 'FUT_NQ_F.json' && e.field === field && message.test(e.message))

test('reads the index: unknown market kept as written, files outside bars/ refused, matched by code', () => {
  const index = readBarsIndex('index.json', JSON.stringify({ as_of: '2026-12-09T15:00:00+08:00', items: [{ symbol: 'nq=f', market: 'FUT', file: 'FUT_NQ_F.json' }, { symbol: 'X', market: 'FX', file: '../other/x.json' }] }))
  assert.deepEqual(index.items.map((i) => [i.market, i.fileProblem]), [[{ known: true, value: 'FUT' }, null], [{ known: false, raw: 'FX' }, '不能包含 ..']])
  assert.equal(findBars(index, ' NQ=F ')?.file, 'FUT_NQ_F.json')
  assert.equal(findBars(index, '900001'), null)
})

test('reads the fixtures; an unknown market is kept as written', () => {
  const qovr = readBars('US_QOVR.json', JSON.stringify(fixture('US_QOVR.json')), 'QOVR')
  assert.equal(qovr.weekly.t.length, 156)
  assert.equal(qovr.daily.t.length, 260)
  const unknownMarket = { ...fixture('US_QOVR.json'), market: 'FX' }
  assert.deepEqual(readBars('US_QOVR.json', JSON.stringify(unknownMarket), 'QOVR').market, { known: false, raw: 'FX' })
})

test('refuses a whole file for unequal lengths, prices at or below 0, impossible OHLC, naming file and field', () => {
  const short = fixture('FUT_NQ_F.json')
  short.daily.v.pop()
  failsAt(short, 'daily.v', /259 个值，和 t 的 260 个不一致/)
  const zero = fixture('FUT_NQ_F.json')
  zero.weekly.l[3] = 0
  failsAt(zero, 'weekly.l[3]', /应大于 0/)
  const high = fixture('FUT_NQ_F.json')
  high.weekly.h[5] = high.weekly.l[5] - 1
  failsAt(high, 'weekly.h[5]', /最高价/)
  const order = fixture('FUT_NQ_F.json')
  order.daily.t[10] = order.daily.t[9]
  failsAt(order, 'daily.t[10]', /从早到晚/)
  assert.throws(() => read(fixture('FUT_NQ_F.json'), '900001'), (e) => e instanceof FormatError && e.field === 'symbol' && /900001/.test(e.message))
})

test('marks only the unfinished last bar', () => {
  const nq = read(fixture('FUT_NQ_F.json'))
  assert.equal(nq.weekly.last_partial, true)
  const colors = { up: '#1E7F5A', down: '#E30613' }
  const candles = candleData(nq.weekly, colors)
  const last = candles[candles.length - 1] as { color?: string; borderColor?: string }
  assert.match(last.color ?? '', /^rgba\(.*, 0\.32\)$/)
  assert.ok(last.borderColor === colors.up || last.borderColor === colors.down)
  assert.ok(candles.slice(0, -1).every((c) => !('color' in c)))
  assert.match(volumeData(nq.weekly, colors).at(-1)!.color, /0\.22\)$/)
  assert.deepEqual(partialMarkers(nq.weekly, '#999').map((m) => [m.time, m.text]), [[nq.weekly.t.at(-1), '未完成']])
  const a = readBars('A_900001.json', JSON.stringify(fixture('A_900001.json')), '900001')
  assert.equal(a.daily.last_partial, false)
  assert.deepEqual(partialMarkers(a.daily, '#999'), [])
  assert.ok(candleData(a.daily, colors).every((c) => !('color' in c)))
})

test('up/down colours follow the market by default, or one rule for all', () => {
  const p = { red: 'R', green: 'G' }
  const A = { market: { known: true as const, value: 'A' as const } }
  const US = { market: { known: true as const, value: 'US' as const } }
  const odd = { market: { known: false as const, raw: 'FX' } }
  assert.deepEqual([upDown('by_market', A, p), upDown('by_market', US, p), upDown('by_market', odd, p)], [{ up: 'R', down: 'G' }, { up: 'G', down: 'R' }, { up: 'G', down: 'R' }])
  assert.deepEqual([upDown('red_up', US, p), upDown('green_up', A, p)], [{ up: 'R', down: 'G' }, { up: 'G', down: 'R' }])
  assert.equal(readColorMode('nonsense'), 'by_market')
  assert.equal(redUp(readColorMode(undefined), A.market), true)
})
