import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { FormatError } from '../shared/check'
import { groupTiles, readDashboard, sparkline, tileFace } from './dashboard'

const FIXTURE = new URL('../../fixtures/macro/dashboard_latest.json', import.meta.url).pathname
const fixture = () => JSON.parse(readFileSync(FIXTURE, 'utf8'))
const read = (data: unknown) => readDashboard('dashboard_latest.json', JSON.stringify(data))
const firstTile = (data: { regions: { US: { tiles: Record<string, unknown>[] } } }) => data.regions.US.tiles[0]
const failsAt = (data: unknown, field: string, message: RegExp) =>
  assert.throws(() => read(data), (e) => e instanceof FormatError && e.file === 'dashboard_latest.json' && e.field === field && message.test(e.message))

test('reads the fixture: two regions in file order, seven keys each, groups in first-seen order', () => {
  const d = read(fixture())
  assert.deepEqual(d.regions.map((r) => r.id), ['US', 'CN'])
  for (const r of d.regions) assert.deepEqual(r.tiles.map((t) => t.key), ['growth_pmi', 'cpi', 'core_cpi', 'term_spread', 'credit', 'dxy', 'mktcap_gdp'])
  assert.deepEqual(groupTiles(d.regions[0].tiles).map((g) => [g.group, g.tiles.length]), [['增长', 1], ['物价', 2], ['利率', 1], ['信用', 1], ['美元', 1], ['估值', 1]])
  assert.deepEqual(d.regions[0].tiles[3].extra, [['10Y', '4.3001446'], ['3M', '4.6347637']])
})

test('group order follows the data, not a fixed list', () => {
  const data = fixture()
  data.regions.US.tiles.reverse()
  assert.deepEqual(groupTiles(read(data).regions[0].tiles).map((g) => g.group), ['估值', '美元', '信用', '利率', '物价', '增长'])
})

test('unknown trend, signal and status keep the file text, marked 未知; nothing throws', () => {
  const data = fixture()
  Object.assign(firstTile(data), { trend: 'sideways', signal: 'overheating', status: 'partial' })
  const face = tileFace(read(data).regions[0].tiles[0])
  assert.deepEqual(face.trend, { arrow: '?', label: 'sideways（未知）', unknown: true })
  assert.deepEqual(face.signal, { label: 'overheating', tone: 'unknown', note: '连续 3 个月 < 50' })
  assert.deepEqual(face.status, { label: 'partial', note: null, unknown: true })
})

test('series: t and v must be as long as each other and at most 36 points; null points stay null', () => {
  const data = fixture()
  firstTile(data).series = { t: ['2026-10', '2026-11'], v: [1] }
  failsAt(data, 'regions.US.tiles[0].series.v', /1 个值，和 t 的 2 个不一致/)
  const months = Array.from({ length: 37 }, (_, i) => `m${i}`)
  firstTile(data).series = { t: months, v: months.map(() => 1) }
  failsAt(data, 'regions.US.tiles[0].series.t', /37 个点，最多 36 个/)
  firstTile(data).series = { t: ['a', 'b', 'c'], v: [1, null, 'x'] }
  failsAt(data, 'regions.US.tiles[0].series.v[2]', /应为数字/)
  firstTile(data).series = { t: ['a', 'b', 'c'], v: [1, null, 3] }
  assert.deepEqual(read(data).regions[0].tiles[0].series?.v, [1, null, 3])
})

test('missing fields and a wrong as_of name the field', () => {
  const data = fixture()
  delete firstTile(data).status
  failsAt(data, 'regions.US.tiles[0].status', /缺少这个字段/)
  failsAt({ ...fixture(), as_of: 'soon' }, 'as_of', /不是能识别的时间/)
  failsAt({ as_of: '2026-12-09T08:30:00+08:00', regions: [] }, 'regions', /应为对象/)
})

test('a tile without a signal gets no signal label and no tone; with one, 收缩/倒挂 are alert and 扩张/正常 calm', () => {
  const [us, cn] = read(fixture()).regions
  const cpi = tileFace(us.tiles[1])
  assert.equal(cpi.signal, null)
  assert.equal(tileFace(us.tiles[0]).signal?.tone, 'alert')
  assert.equal(tileFace(us.tiles[3]).signal?.tone, 'alert')
  assert.equal(tileFace(cn.tiles[0]).signal?.tone, 'calm')
  assert.equal(tileFace(cn.tiles[3]).signal?.tone, 'calm')
  const falling = us.tiles.find((t) => t.trend?.known && t.trend.value === 'down')!
  assert.equal(tileFace(falling).trend?.arrow, '↓')
})

test('unavailable: 暂无数据 with its note, every other field —, no signal and no line', () => {
  const data = fixture()
  Object.assign(data.regions.CN.tiles[4], { value: 3.1, prev: 3.0, signal: 'contraction', series: { t: ['a'], v: [1] } })
  const face = tileFace(read(data).regions[1].tiles[4])
  assert.deepEqual([face.value, face.unit, face.period, face.prev, face.prevPeriod, face.trend, face.signal, face.hasData], ['—', '', '—', '—', '—', null, null, false])
  assert.deepEqual(face.status, { label: '暂无数据', note: '源接口本月改版，待接入', unknown: false })
  assert.equal(tileFace(read(fixture()).regions[0].tiles[4]).status?.label, '数据过期')
})

test('sparkline: a null breaks the line instead of dropping to 0; the dot sits on the last drawn point', () => {
  const line = sparkline([1, 2, null, 3, null], 100, 20, 0)
  assert.deepEqual(line.runs, ['M0 20 L25 10', 'M75 0 h0'])
  assert.deepEqual(line.last, { x: 75, y: 0 })
  assert.deepEqual(sparkline([null, null], 100, 20), { runs: [], last: null })
  assert.deepEqual(sparkline([5, 5], 100, 20, 0).runs, ['M0 10 L100 10'])
})
