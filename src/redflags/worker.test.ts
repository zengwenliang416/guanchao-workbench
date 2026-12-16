import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { withColumn } from '../hidiv/model'
import { DEFAULT_SORT } from '../hidiv/view'
import * as worker from '../worker'

let root: string | undefined
let running: TestWorker | undefined
afterEach(async () => {
  await running?.deactivate()
  running = undefined
  if (root) rmSync(root, { recursive: true, force: true })
})

const FIXTURES = new URL('../../fixtures/', import.meta.url).pathname
const query = { mode: 'all' as const, search: '', industry: '', sort: DEFAULT_SORT, page: 0, pageSize: 100 }

async function mount(withFlags: boolean): Promise<TestWorker> {
  root = mkdtempSync(join(tmpdir(), 'workbench-redflags-'))
  cpSync(join(FIXTURES, 'hidiv'), join(root, 'hidiv'), { recursive: true })
  if (withFlags) cpSync(join(FIXTURES, 'redflags'), join(root, 'redflags'), { recursive: true })
  return mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
}

test('高股息 without redflags/: no 红旗 column, and every card says none', async () => {
  running = await mount(false)
  const page = await running.request('hidiv.query', query)
  assert.equal(page.status, 'ok')
  if (page.status !== 'ok') return
  assert.equal(page.data.columns.some((c) => c.kind === 'redflag'), false)
  assert.deepEqual(await running.request('redflags.get', { symbol: 'ZEXA' }), { status: 'none' })
  assert.deepEqual(running.refusals, [])
})

test('高股息 with redflags/: a 红旗 column with the index flag_count, empty for a code the index does not list', async () => {
  running = await mount(true)
  const page = await running.request('hidiv.query', query)
  assert.equal(page.status, 'ok')
  if (page.status !== 'ok') return
  assert.deepEqual(page.data.columns.at(-1), { name: '红旗', kind: 'redflag', definition: '财报红旗项数（redflags/index.json 的 flag_count）' })
  const flags = Object.fromEntries(page.data.rows.map((r) => [r.code, r.cells['红旗']]))
  assert.deepEqual(flags, { '009002': '2', '900002': '', '900001': '0', '900003': '', '009003': '0' })
})

test('redflags.get: report by code, flag_count as the file says, missing file named, unlisted code none', async () => {
  running = await mount(true)
  const zexa = await running.request('redflags.get', { symbol: 'ZEXA' })
  assert.equal(zexa.status === 'ok' && zexa.report.flag_count, 1)
  const appliance = await running.request('redflags.get', { symbol: '009001' })
  assert.equal(appliance.status === 'ok' && appliance.report.flag_count, 2)
  assert.deepEqual(await running.request('redflags.get', { symbol: '009003' }), { status: 'missing', file: join(root!, 'redflags', 'A_009003.json') })
  assert.deepEqual(await running.request('redflags.get', { symbol: 'ZEXB' }), { status: 'none' })
  writeFileSync(join(root!, 'redflags', 'US_ZEXA.json'), '{"symbol":"ZEXA"}')
  const bad = await running.request('redflags.get', { symbol: 'ZEXA' })
  assert.deepEqual(bad.status === 'invalid' && [bad.field, bad.message], ['market', '缺少这个字段（应为文本）'])
})

test('macro.dashboard: missing, then a wrong file is reported for the dashboard alone while the calendar still reads', async () => {
  root = mkdtempSync(join(tmpdir(), 'workbench-dash-'))
  cpSync(join(FIXTURES, 'macro'), join(root, 'macro'), { recursive: true })
  rmSync(join(root, 'macro', 'dashboard_latest.json'))
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
  assert.deepEqual(await running.request('macro.dashboard'), { status: 'missing', path: join(root, 'macro', 'dashboard_latest.json') })
  writeFileSync(join(root, 'macro', 'dashboard_latest.json'), JSON.stringify({ as_of: '2026-12-09T08:30:00+08:00', regions: { US: { tiles: [{ key: 'cpi' }] } } }))
  await running.request('tab.reload', { tab: 'macro' })
  const dash = await running.request('macro.dashboard')
  assert.deepEqual(dash.status === 'invalid' && dash.field, 'regions.US.tiles[0].group')
  assert.equal((await running.request('macro.get')).status, 'ok')
  cpSync(join(FIXTURES, 'macro', 'dashboard_latest.json'), join(root, 'macro', 'dashboard_latest.json'))
  await running.request('tab.reload', { tab: 'macro' })
  assert.equal((await running.request('macro.dashboard')).status, 'ok')
})

test('the 红旗 column goes where the JSON columns list it, else last', () => {
  const col = (name: string) => ({ name, kind: 'number' as const, definition: null })
  const flag = { name: '红旗', kind: 'redflag' as const, definition: null }
  const shown = [col('代码'), col('股息率TTM'), col('PB')]
  assert.deepEqual(withColumn(shown, null, flag).map((c) => c.name), ['代码', '股息率TTM', 'PB', '红旗'])
  assert.deepEqual(withColumn(shown, ['代码', '红旗', '未显示列', 'PB', '股息率TTM'], flag).map((c) => c.name), ['代码', '红旗', '股息率TTM', 'PB'])
  assert.deepEqual(withColumn(shown, ['代码', 'PB', '红旗'], flag).map((c) => c.name), ['代码', '股息率TTM', 'PB', '红旗'])
})
