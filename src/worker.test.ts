import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { DEFAULT_SORT } from './hidiv/view'
import { httpsGet } from './market/net'
import * as worker from './worker'
import { resolveRoot } from './worker'

let root: string | undefined
let running: TestWorker | undefined
afterEach(async () => {
  await running?.deactivate()
  running = undefined
  if (root) rmSync(root, { recursive: true, force: true })
})

const query = { mode: 'passed' as const, search: '', industry: '', sort: DEFAULT_SORT, page: 0, pageSize: 100 }
const FIXTURES = new URL('../fixtures/', import.meta.url).pathname

test('resolves ~ in the data root and falls back to the default', () => {
  assert.equal(resolveRoot('~/d', '/home/me'), '/home/me/d')
  assert.equal(resolveRoot('  ', '/home/me'), '/home/me/guanchao-data')
})

test('answers missing until the CSV appears, then reads it without JSON', async () => {
  root = mkdtempSync(join(tmpdir(), 'workbench-'))
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
  assert.deepEqual(await running.request('hidiv.query', query), { status: 'missing', path: join(root, 'hidiv', 'hidiv_latest.csv') })

  mkdirSync(join(root, 'hidiv'))
  writeFileSync(join(root, 'hidiv', 'hidiv_latest.csv'), '﻿代码,名称,行业,股息率TTM,通过筛选,未通过原因\n009002,示例制药,化学制药,0.12,True,\n009003,示例银行,银行,0.03,False,股息率TTM<5.5%\n')
  await running.request('tab.reload', { tab: 'hidiv' })
  const result = await running.request('hidiv.query', query)
  assert.equal(result.status, 'ok')
  if (result.status !== 'ok') return
  assert.deepEqual([result.data.meta.total, result.data.meta.passed, result.data.meta.fromJson, result.data.meta.thresholds], [2, 1, false, null])
  assert.deepEqual(result.data.rows.map((r) => r.code), ['009002'])
  assert.deepEqual(running.refusals, [])
})

test('a wrong file breaks only its own tab, naming file and field', async () => {
  root = mkdtempSync(join(tmpdir(), 'workbench-'))
  cpSync(FIXTURES, root, { recursive: true })
  writeFileSync(join(root, 'macro', 'calendar_latest.json'), JSON.stringify({ as_of: '2026-12-08T16:00:00+08:00', events: [{ country: '美国', title: 'x' }] }))
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
  const overview = await running.request('overview.get')
  assert.deepEqual(Object.fromEntries(Object.entries(overview).map(([k, v]) => [k, v.status])), { hidiv: 'ok', watch: 'ok', research: 'ok', macro: 'invalid', calls: 'ok' })
  const macro = await running.request('macro.get')
  assert.deepEqual(macro.status === 'invalid' && [macro.file, macro.field], [join(root, 'macro', 'calendar_latest.json'), 'events[0].time_utc'])
  assert.deepEqual(await running.request('research.card', { file: '../macro/calendar_latest.json' }), { status: 'rejected', reason: '不能包含 ..', file: '../macro/calendar_latest.json' })
  const card = await running.request('research.card', { file: '900001.md' })
  assert.equal(card.status, 'ok')
  const call = await running.request('calls.transcript', { file: 'QOVR_FY27Q3.md' })
  assert.equal(call.status === 'ok' && call.transcript.segments.length, 5)
  assert.equal(call.status === 'ok' && call.summary.status, 'ok')
  assert.deepEqual(await running.request('calls.transcript', { file: '../research/900001.md' }), { status: 'rejected', reason: '不能包含 ..', file: '../research/900001.md' })
  assert.deepEqual(await running.request('calls.transcript', { file: 'QOVR_FY27Q2.md' }), { status: 'missing', file: join(root, 'calls', 'QOVR_FY27Q2.json') })
})

test('answers calendars and prices through the network it is given, and asks nothing for a closed market', async () => {
  const asked: string[] = []
  worker.useNet({
    now: () => new Date('2026-12-08T20:00:00+08:00'),
    get: async (url) => (asked.push(url), { ok: false, error: { kind: 'network', code: 'ENOTFOUND' }, ms: 1, via: 'direct' })
  })
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: '/nonexistent', quoteIntervalSec: 5 } }) })
  const first = await running.request('markets.get')
  assert.deepEqual(first.calendars, { A: null, US: null })
  const reply = await running.request('quotes.get', { items: [{ market: 'A', symbol: '900001' }, { market: 'CRYPTO', symbol: 'BTC-USD' }] })
  assert.deepEqual(reply.markets.A, { state: 'closed' })
  assert.equal(reply.markets.CRYPTO?.state, 'failed')
  assert.equal(reply.nextMs, 10_000)
  assert.ok(asked.every((u) => /^https:\/\/(www\.szse\.cn|api\.nasdaq\.com|api\.kraken\.com)\//.test(u)))
  assert.ok(asked.some((u) => u.startsWith('https://api.kraken.com/0/public/Ticker?pair=XXBTZUSD')))
  assert.ok(running.logs.some((l) => l.startsWith('api.kraken.com 1 个代码 1 ms 失败 连不上（域名解析失败）')))
  worker.useNet({ get: httpsGet, now: () => new Date() })
})

test('names.get: a watch code takes the name any data file gives it, by market; a code no file names is left out', async () => {
  root = mkdtempSync(join(tmpdir(), 'workbench-'))
  cpSync(FIXTURES, root, { recursive: true })
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
  const names = await running.request('names.get', { items: [{ market: 'A', symbol: '900001' }, { market: 'US', symbol: 'QOVR' }, { market: 'US', symbol: 'zexa' }, { market: 'US', symbol: '900001' }, { market: 'A', symbol: '123456' }] })
  assert.deepEqual(names, { 'A:900001': '示例能源', 'US:QOVR': '示例芯片', 'US:ZEXA': '示例汽车' })
})
