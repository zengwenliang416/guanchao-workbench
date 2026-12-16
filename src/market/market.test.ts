import { assert, test } from 'orca/testing'
import type { Calendars, Quote, QuoteRequest, QuotesReply, TradingDays } from '../protocol'
import { isTradingDayOf, marketStatus, parseNasdaqMarketInfo, parseSzseMonth } from './calendar'
import { LiveQuotes } from './livestate'
import type { Getter, GetResult } from './net'
import { QuotePoller } from './poller'
import { BUILTIN_PAIRS } from './crypto'
import { liveYield, parseKraken, parseSina, parseTencent, planFor } from './quotes'
import { CalendarService, QuoteService } from './service'

const at = (iso: string) => new Date(iso)
const NONE: Calendars = { A: null, US: null }
const feed = (days: TradingDays) => ({ days, fetchedAt: '2026-12-01T00:00:00Z', source: 'test' })

// ---- calendars ------------------------------------------------------------------------------

test('A shares: sessions, lunch break and a holiday from the calendar', () => {
  const golden: TradingDays = {}
  for (let d = 1; d <= 8; d++) golden[`2026-10-0${d}`] = null
  const cal: Calendars = { A: feed({ ...golden, '2026-10-09': { close: '15:00' } }), US: null }
  assert.equal(marketStatus('A', cal, at('2026-10-09T10:00:00+08:00')).state, 'open')
  assert.equal(marketStatus('A', cal, at('2026-10-09T12:00:00+08:00')).state, 'break')
  const holiday = marketStatus('A', cal, at('2026-10-01T10:00:00+08:00'))
  assert.deepEqual([holiday.state, holiday.nextOpen?.toISOString(), holiday.approx], ['holiday', '2026-10-09T01:30:00.000Z', false])
  const evening = marketStatus('A', NONE, at('2026-12-08T20:00:00+08:00'))
  assert.deepEqual([evening.state, evening.nextOpen?.toISOString(), evening.approx], ['closed', '2026-12-09T01:30:00.000Z', true])
})

test('no calendar: Monday to Friday, marked approximate', () => {
  const sat = marketStatus('A', NONE, at('2026-12-12T10:00:00+08:00'))
  assert.deepEqual([sat.state, sat.nextOpen?.toISOString(), sat.approx], ['closed', '2026-12-14T01:30:00.000Z', true])
  assert.equal(marketStatus('A', NONE, at('2026-10-01T10:00:00+08:00')).state, 'open')
})

test('US hours follow daylight saving; an early close and a holiday come from the calendar', () => {
  assert.equal(marketStatus('US', NONE, at('2026-07-01T13:45:00Z')).state, 'open')
  assert.equal(marketStatus('US', NONE, at('2026-12-08T13:45:00Z')).state, 'closed')
  assert.equal(marketStatus('US', NONE, at('2026-12-08T14:45:00Z')).state, 'open')
  const cal: Calendars = { A: null, US: feed({ '2026-11-26': null, '2026-11-27': { close: '13:00' } }) }
  assert.equal(marketStatus('US', cal, at('2026-11-26T15:00:00Z')).state, 'holiday')
  assert.equal(marketStatus('US', cal, at('2026-11-27T18:30:00Z')).state, 'closed')
  assert.equal(marketStatus('FUT', cal, at('2026-11-27T18:00:00Z')).state, 'open')
  assert.equal(marketStatus('FUT', cal, at('2026-11-27T18:20:00Z')).state, 'closed')
})

test('CME equity futures: Sunday 18:00 ET to Friday 17:00 ET with a daily hour off; crypto never closes', () => {
  assert.equal(marketStatus('FUT', NONE, at('2026-12-06T22:30:00Z')).state, 'closed')
  assert.equal(marketStatus('FUT', NONE, at('2026-12-06T23:30:00Z')).state, 'open')
  assert.equal(marketStatus('FUT', NONE, at('2026-12-08T11:30:00Z')).state, 'open')
  assert.equal(marketStatus('FUT', NONE, at('2026-12-08T22:30:00Z')).state, 'closed')
  assert.equal(marketStatus('FUT', NONE, at('2026-12-11T22:30:00Z')).nextOpen?.toISOString(), '2026-12-13T23:00:00.000Z')
  assert.equal(marketStatus('CRYPTO', NONE, at('2026-12-12T03:00:00Z')).state, 'open')
})

test('reads the exchange calendar answers', () => {
  assert.deepEqual(parseSzseMonth('{"data":[{"jybz":"1","jyrq":"2026-12-04"},{"jybz":"0","jyrq":"2026-12-05"}]}'), { '2026-12-04': { close: '15:00' }, '2026-12-05': null })
  assert.throws(() => parseSzseMonth('{"data":[{"jyrq":"x"}]}'), /jyrq/)
  const us = parseNasdaqMarketInfo(
    JSON.stringify({ data: { trade_Date: '2026-11-27T00:00:00', isBusinessDay: true, previousTradeDate: 'Nov 25, 2026', nextTradeDate: 'Nov 30, 2026', closeRaw: '2026-11-27T13:00:00' } })
  )
  assert.deepEqual(us, { '2026-11-25': { close: '16:00' }, '2026-11-26': null, '2026-11-27': { close: '13:00' }, '2026-11-28': null, '2026-11-29': null, '2026-11-30': { close: '16:00' } })
})

// ---- prices ---------------------------------------------------------------------------------

const TENCENT = [
  `v_sh900001="1~NAME~900001~31.1~31.2~31.3~124690~137035~149380~31.4~161725~31.5~174070~31.6~186415~31.7~198760~31.8~211105~31.0~223450~31.1~235795~31.2~248140~31.3~260485~31.4~272830~~20261208161448~-0.6";`,
  `v_sz009001="51~NAME~009001~0.00~41.2~41.3~297520~309865~322210~41.4~334555~41.5~346900~41.6~359245~41.7~371590~41.8~383935~41.0~396280~41.1~5~41.2~1~41.3~408625~41.4~420970~~20261208161454~-0.6";`,
  `v_usZEXB="200~NAME~ZEXB.OQ~212.1~212.2~212.3~433315~0~0~212.4~445660~0~0~0~0~0~0~0~0~212.5~458005~0~0~0~0~0~0~0~0~~2026-12-07 16:00:01~-0.6";`
].join('\n')

test('reads quotes and drops prices that are not positive', () => {
  const t = parseTencent(TENCENT)
  assert.deepEqual(Object.fromEntries(t.prices), { sh900001: { price: 31.1, time: '2026-12-08T16:14:48+08:00' }, usZEXB: { price: 212.1, time: '2026-12-07T21:00:01.000Z' } })
  assert.equal(t.dropped, 1)
  const s = parseSina('var hq_str_hf_ES="6120.5,,6118.25,6119.75,6131.5,6102.375,19:33:48,6110.5,6112.75,0,14,15,2026-12-08,NAME,0";\nvar hq_str_hf_MES="";\nvar hq_str_hf_NQ="-1,,,,,,19:33:53,,,,,,2026-12-08,NAME,0";')
  assert.deepEqual([Object.fromEntries(s.prices), s.dropped], [{ hf_ES: { price: 6120.5, time: '2026-12-08T19:33:48+08:00' } }, 1])
  const k = parseKraken('{"error":[],"result":{"XXBTZUSD":{"c":["47793.4","0.1"]},"XETHZUSD":{"c":["NaN","1"]}}}')
  assert.deepEqual([Object.fromEntries(k.prices), k.dropped], [{ XXBTZUSD: { price: 47793.4, time: null } }, 1])
  assert.throws(() => parseTencent('<html>blocked</html>'), /腾讯/)
})

test('maps display symbols to source codes; others have none', () => {
  assert.deepEqual([...planFor('A', ['900001', '009001', '839901', 'X']).codes], [['900001', 'sh900001'], ['009001', 'sz009001'], ['839901', 'bj839901']])
  assert.deepEqual([...planFor('FUT', ['ES=F', 'NQ=F', 'MES=F', 'RB0']).codes], [['ES=F', 'hf_ES'], ['NQ=F', 'hf_NQ']])
  assert.deepEqual([...planFor('CRYPTO', ['BTC-USD', 'ETH', 'DOGE']).codes], [['BTC-USD', 'XXBTZUSD'], ['ETH', 'XETHZUSD']])
})

test('recomputes the dividend yield from the live price', () => {
  assert.equal(Number(liveYield(28, 1.37)!.toFixed(4)), 0.0489)
  assert.equal(liveYield(30, null), null)
})

// ---- services -------------------------------------------------------------------------------

function fakeNet(answer: (url: string) => GetResult) {
  const urls: string[] = []
  const get: Getter = async (url) => {
    urls.push(url)
    return answer(url)
  }
  return { get, urls }
}
const ok = (text: string): GetResult => ({ ok: true, body: Buffer.from(text), ms: 5, via: 'direct' })

function quoteService(now: { t: Date }, get: Getter, calendars: Calendars = NONE) {
  const logs: string[] = []
  const service = new QuoteService({ get, now: () => now.t, log: (l) => logs.push(l), calendars: async () => calendars, interval: async () => 15_000, alpacaKey: async () => null, krakenPairs: async () => BUILTIN_PAIRS })
  return { service, logs }
}

test('asks nothing for a closed market and one request for all codes of an open one', async () => {
  const net = fakeNet(() => ok(TENCENT))
  const now = { t: at('2026-12-08T20:00:00+08:00') }
  const { service, logs } = quoteService(now, net.get)
  const items: QuoteRequest[] = [{ market: 'A', symbol: '900001' }, { market: 'A', symbol: '009001' }]
  assert.deepEqual((await service.quotes(items)).markets, { A: { state: 'closed' } })
  assert.equal(net.urls.length, 0)

  now.t = at('2026-12-09T10:00:00+08:00')
  const reply = await service.quotes(items)
  assert.deepEqual(net.urls, ['https://qt.gtimg.cn/q=sh900001,sz009001'])
  const a = reply.markets.A
  assert.equal(a?.state, 'live')
  if (a?.state !== 'live') return
  assert.deepEqual(Object.keys(a.quotes), ['900001'])
  assert.equal(a.quotes['900001'].price, 31.1)
  assert.ok(logs.some((l) => /qt\.gtimg\.cn 2 个代码 5 ms 200/.test(l)))
  assert.ok(logs.some((l) => /丢弃 1 个/.test(l)))
  assert.ok(!logs.some((l) => l.includes('NAME')))
})

test('backs off after an error and honours Retry-After', async () => {
  let calls = 0
  const net = fakeNet(() => (calls++, { ok: false, error: { kind: 'http', status: 429, retryAfterMs: 120_000 }, ms: 3, via: 'proxy' }))
  const now = { t: at('2026-12-12T03:00:00Z') }
  const { service } = quoteService(now, net.get)
  const items: QuoteRequest[] = [{ market: 'CRYPTO', symbol: 'BTC-USD' }]
  const first = (await service.quotes(items)).markets.CRYPTO
  assert.equal(first?.state, 'failed')
  if (first?.state !== 'failed') return
  assert.deepEqual(first.failure.error, { kind: 'http', status: 429, retryAfterMs: 120_000 })
  assert.equal(first.retryAt, '2026-12-12T03:02:00.000Z')
  now.t = at('2026-12-12T03:01:00Z')
  assert.equal((await service.quotes(items)).markets.CRYPTO?.state, 'failed')
  assert.equal(calls, 1)
  now.t = at('2026-12-12T03:02:01Z')
  await service.quotes(items)
  assert.equal(calls, 2)
})

test('calendars: fetched once a day into storage; offline with no cache stays empty', async () => {
  const store = new Map<string, unknown>()
  const storage = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: unknown) => void store.set(k, v) }
  const now = { t: at('2026-12-08T20:00:00+08:00') }
  const offline = fakeNet(() => ({ ok: false, error: { kind: 'network', code: 'ENOTFOUND' }, ms: 1, via: 'direct' }))
  const dead = new CalendarService({ get: offline.get, now: () => now.t, log: () => {}, store: storage, changed: () => {} })
  await dead.refresh()
  const info = await dead.info()
  assert.deepEqual(info.calendars, NONE)
  assert.equal(info.failure?.error.kind, 'network')

  const live = fakeNet((url) =>
    ok(url.includes('szse') ? '{"data":[{"jybz":"1","jyrq":"2026-12-09"}]}' : JSON.stringify({ data: { trade_Date: '2026-12-08T00:00:00', isBusinessDay: true, previousTradeDate: 'Dec 7, 2026', nextTradeDate: 'Dec 9, 2026', closeRaw: '2026-12-08T16:00:00' } }))
  )
  const service = new CalendarService({ get: live.get, now: () => now.t, log: () => {}, store: storage, changed: () => {} })
  await service.refresh()
  assert.equal(live.urls.length, 4)
  await service.refresh()
  assert.equal(live.urls.length, 4)
  const again = new CalendarService({ get: live.get, now: () => now.t, log: () => {}, store: storage, changed: () => {} })
  assert.deepEqual((await again.info()).calendars.A?.days, { '2026-12-09': { close: '15:00' } })
  assert.equal(live.urls.length, 4)
})

// ---- the panel's poller ---------------------------------------------------------------------

function poller(state: { visible: boolean; open: boolean }) {
  const asked: QuoteRequest[][] = []
  const replies: QuotesReply[] = []
  const timers: { fn: () => void; ms: number }[] = []
  const p = new QuotePoller({
    request: async (items) => (asked.push(items), { markets: { A: { state: 'live', quotes: {}, missing: {} } }, nextMs: 15_000 }),
    visible: () => state.visible,
    isOpen: () => state.open,
    schedule: (fn, ms) => {
      const t = { fn, ms }
      timers.push(t)
      return () => timers.splice(timers.indexOf(t), 1)
    },
    onReply: (r) => replies.push(r),
    onError: () => {}
  })
  return { p, asked, replies, timers }
}

test('the panel asks only while visible and a market is open', async () => {
  const state = { visible: false, open: true }
  const { p, asked, replies, timers } = poller(state)
  p.setItems([{ market: 'A', symbol: '900001' }])
  assert.deepEqual([asked.length, timers.length], [0, 0])

  state.visible = true
  state.open = false
  p.visibilityChanged()
  assert.deepEqual([asked.length, replies[0].markets.A], [0, { state: 'closed' }])

  state.open = true
  timers[0].fn()
  await Promise.resolve()
  assert.equal(asked.length, 1)
  assert.equal(timers.at(-1)?.ms, 15_000)

  state.visible = false
  p.visibilityChanged()
  assert.deepEqual([asked.length, timers.length], [1, 0])
})

test('mixed markets: each judged on its own trading days, so an A-share holiday is no proof for US data', () => {
  const calendars: Calendars = { A: feed({ '2026-10-05': null }), US: feed({ '2026-11-26': null }) }
  assert.deepEqual((['A', 'US', 'FUT', 'CRYPTO'] as const).map((m) => isTradingDayOf(m, calendars, '2026-10-05')), [false, true, true, true])
  assert.deepEqual((['A', 'US', 'FUT', 'CRYPTO'] as const).map((m) => isTradingDayOf(m, calendars, '2026-11-26')), [true, false, false, true])
})

test('after one good reply a refused request turns prices stale: no live number, no derived metrics; the next good reply restores them', async () => {
  const quote: Quote = { price: 28, time: '2026-12-09T10:00:00+08:00', timeFromSource: true, source: '腾讯', delayMinutes: 0, fallback: null }
  const answers: (() => Promise<QuotesReply>)[] = [
    async () => ({ markets: { A: { state: 'live', quotes: { '900001': quote }, missing: {} } }, nextMs: 15_000 }),
    async () => Promise.reject(Object.assign(new Error('worker gone'), { code: 'unavailable' })),
    async () => ({ markets: { A: { state: 'live', quotes: { '900001': { ...quote, price: 27.5, time: '2026-12-09T10:01:00+08:00' } }, missing: {} } }, nextMs: 15_000 })
  ]
  const live = new LiveQuotes()
  const timers: (() => void)[] = []
  const p = new QuotePoller({
    request: () => answers.shift()!(),
    visible: () => true,
    isOpen: () => true,
    schedule: (fn) => (timers.push(fn), () => {}),
    onReply: (r) => live.apply(r),
    onError: (_e, markets) => live.fail(markets, '后台进程没有运行', at('2026-12-09T02:00:30Z'))
  })
  const metrics = () => {
    const now = live.of('A', '900001', true, at('2026-12-09T10:01:00+08:00'))
    return now.kind === 'quote' ? liveYield(now.quote.price, 1.37) : null
  }
  const settle = () => new Promise((ok) => setTimeout(ok, 0))

  p.setItems([{ market: 'A', symbol: '900001' }])
  await settle()
  assert.equal(live.of('A', '900001', true, at('2026-12-09T10:01:00+08:00')).kind, 'quote')
  assert.equal(typeof metrics(), 'number')

  timers.shift()!()
  await settle()
  const failed = live.of('A', '900001', true, at('2026-12-09T10:01:00+08:00'))
  assert.equal(failed.kind, 'stale')
  if (failed.kind !== 'stale') return
  assert.deepEqual([failed.quote.price, failed.quote.time, failed.failure.at], [28, '2026-12-09T10:00:00+08:00', '2026-12-09T02:00:30.000Z'])
  assert.equal(metrics(), null)
  assert.deepEqual(live.failures().map((f) => f.market), ['A'])

  p.retryNow()
  await settle()
  const back = live.of('A', '900001', true, at('2026-12-09T10:01:00+08:00'))
  assert.deepEqual([back.kind, back.kind === 'quote' ? back.quote.price : null], ['quote', 27.5])
  assert.equal(typeof metrics(), 'number')
  assert.deepEqual(live.failures(), [])
})

test('a market that closed is applied as closed before the request, so a refused request leaves no live A-share price (after close, lunch break, next day)', async () => {
  const clock = { t: at('2026-12-09T10:00:00+08:00') }
  const quote = (price: number): Quote => ({ price, time: clock.t.toISOString(), timeFromSource: true, source: '测试', delayMinutes: 0, fallback: null })
  let refuse = false
  const live = new LiveQuotes()
  const p = new QuotePoller({
    request: async (items) => {
      if (refuse) throw Object.assign(new Error('refused'), { code: 'unavailable' })
      const markets: QuotesReply['markets'] = {}
      for (const i of items) markets[i.market] = { state: 'live', quotes: { [i.symbol]: quote(i.market === 'A' ? 28 : 90_000) }, missing: {} }
      return { markets, nextMs: 15_000 }
    },
    visible: () => true,
    isOpen: (m) => marketStatus(m, NONE, clock.t).state === 'open',
    schedule: () => () => {},
    onReply: (r) => live.apply(r),
    onError: (_e, markets) => live.fail(markets, '后台进程没有运行', clock.t)
  })
  const settle = () => new Promise((ok) => setTimeout(ok, 0))
  const turn = async (iso: string, refused: boolean) => {
    clock.t = at(iso)
    refuse = refused
    p.retryNow()
    await settle()
    const open = (m: 'A' | 'CRYPTO') => marketStatus(m, NONE, clock.t).state === 'open'
    return { a: live.of('A', '900001', open('A'), clock.t).kind, crypto: live.of('CRYPTO', 'BTC-USD', open('CRYPTO'), clock.t).kind }
  }
  p.setItems([{ market: 'A', symbol: '900001' }, { market: 'CRYPTO', symbol: 'BTC-USD' }])
  await settle()
  assert.deepEqual(await turn('2026-12-09T10:00:00+08:00', false), { a: 'quote', crypto: 'quote' })
  assert.deepEqual(await turn('2026-12-09T15:30:00+08:00', true), { a: 'closed', crypto: 'stale' })
  assert.deepEqual(await turn('2026-12-10T11:00:00+08:00', false), { a: 'quote', crypto: 'quote' })
  assert.deepEqual(await turn('2026-12-10T12:00:00+08:00', true), { a: 'closed', crypto: 'stale' })
  assert.deepEqual(await turn('2026-12-10T14:00:00+08:00', false), { a: 'quote', crypto: 'quote' })
  assert.deepEqual(await turn('2026-12-10T20:00:00+08:00', true), { a: 'closed', crypto: 'stale' })
  assert.deepEqual(await turn('2026-12-11T09:31:00+08:00', true), { a: 'stale', crypto: 'stale' })
  assert.deepEqual(await turn('2026-12-11T09:31:15+08:00', false), { a: 'quote', crypto: 'quote' })
})

test('trading plan: CME futures follow the local CME table, not the NYSE holiday; sessions past Beijing midnight, the lunch break and estimates are marked', async () => {
  const { tradingPlan } = await import('./week')
  const row = (days: ReturnType<typeof tradingPlan>, day: string, m: string) => days.find((d) => d.day === day)?.rows.find((r) => r.market === m)
  const mlk = tradingPlan(NONE, '2027-01-18', 3, [])
  assert.deepEqual([row(mlk, '2027-01-18', 'US')?.sessions.length, row(mlk, '2027-01-18', 'US')?.note], [0, '马丁·路德·金纪念日'])
  const fut = row(mlk, '2027-01-18', 'FUT')
  assert.deepEqual([fut?.sessions.length, fut?.early, fut?.approx, fut?.sessions[0].end.toISOString()], [1, true, false, '2027-01-18T18:00:00.000Z'])
  assert.equal(marketStatus('FUT', NONE, at('2027-01-18T17:00:00Z')).state, 'open')
  const xmas = tradingPlan(NONE, '2026-12-24', 2, [{ time_utc: '2026-12-24T13:30:00Z', country: 'US', title: '初请', importance: 1, forecast: null, previous: null, actual: null, source: null }])
  assert.deepEqual([row(xmas, '2026-12-24', 'FUT')?.early, row(xmas, '2026-12-25', 'FUT')?.sessions.length, row(xmas, '2026-12-25', 'FUT')?.note], [true, 0, '圣诞节'])
  assert.deepEqual([row(xmas, '2026-12-24', 'US')?.early, row(xmas, '2026-12-24', 'US')?.sessions[0].crossesDay], [true, true])
  assert.equal(xmas[0].events.length, 1)
  const a = row(xmas, '2026-12-24', 'A')
  assert.deepEqual([a?.pause?.start.toISOString(), a?.approx], ['2026-12-24T03:30:00.000Z', true])
  assert.equal(row(tradingPlan(NONE, '2028-03-06', 1, []), '2028-03-06', 'FUT')?.approx, true)
})

test('quote quality: USD is not USDT and a continuous contract is not an expiry month; a quote whose own time stops moving while open pauses the target', async () => {
  const { quoteSpec } = await import('./quotes')
  assert.match(quoteSpec('CRYPTO', 'ETH-USDT').instrument, /^ETH\/USDT 现货（USDT计价）/)
  assert.match(quoteSpec('CRYPTO', 'XBT').instrument, /^BTC\/USD 现货（美元计价）/)
  assert.deepEqual([quoteSpec('FUT', 'NQ=F').sourceCode, quoteSpec('FUT', 'NQZ26').sourceCode], ['hf_NQ', null])
  assert.match(quoteSpec('FUT', 'NQ=F').instrument, /连续合约/)
  assert.match(quoteSpec('FUT', 'NQZ26').gaps[0], /到期月/)
  const usdt = planFor('CRYPTO', ['BTC-USDT'])
  assert.deepEqual([usdt.codes.size, usdt.missing.get('BTC-USDT')], [0, 'Kraken 没有 BTC/USDT 交易对，只有 BTC/USD（美元），不拿美元价顶替（Kraken 交易对表还没取到，暂时只认 BTC、ETH 对美元）'])

  const live = new LiveQuotes()
  const q = (time: string, timeFromSource = true): Quote => ({ price: 21000, time, timeFromSource, source: '新浪期货', delayMinutes: 0, fallback: null })
  live.apply({ markets: { FUT: { state: 'live', quotes: { 'NQ=F': q('2026-12-09T10:00:00+08:00') }, missing: {} }, CRYPTO: { state: 'live', quotes: { BTC: q('2026-12-09T10:00:00+08:00', false) }, missing: {} } }, nextMs: 15_000 })
  assert.equal(live.of('FUT', 'NQ=F', true, at('2026-12-09T10:04:00+08:00')).kind, 'quote')
  const stuck = live.of('FUT', 'NQ=F', true, at('2026-12-09T10:06:00+08:00'))
  assert.equal(stuck.kind, 'stalled')
  assert.equal(live.of('CRYPTO', 'BTC', true, at('2026-12-09T10:30:00+08:00')).kind, 'quote')
})

test('US prices: with a saved key Alpaca IEX first (key only in headers); without one 腾讯 15 minutes late; when Alpaca fails 腾讯 stands in and says so', async () => {
  const now = at('2026-12-08T23:00:00+08:00')
  const tencentBody = `v_usZEXB="${['200', 'Apple', 'ZEXB.OQ', '213.4', ...Array(26).fill('0'), '2026-12-08 09:45:00', ...Array(5).fill('0')].join('~')}";`
  const run = async (key: { id: string; secret: string } | null, alpacaOk: boolean) => {
    const seen: { url: string; headers: Record<string, string> }[] = []
    const logs: string[] = []
    const get: Getter = async (url, o) => {
      seen.push({ url, headers: o.headers })
      if (url.includes('alpaca')) return alpacaOk ? { ok: true, body: Buffer.from(JSON.stringify({ trades: { ZEXB: { p: 214.5, t: '2026-12-08T15:00:01.123456789Z', s: 1, x: 'V', i: 1, c: [], z: 'C' } } })), ms: 1, via: 'proxy' } : { ok: false, error: { kind: 'http', status: 403, retryAfterMs: null }, ms: 1, via: 'proxy' }
      return { ok: true, body: Buffer.from(tencentBody), ms: 1, via: 'direct' }
    }
    const service = new QuoteService({ get, now: () => now, log: (l) => logs.push(l), calendars: async () => NONE, interval: async () => 15_000, alpacaKey: async () => key, krakenPairs: async () => BUILTIN_PAIRS })
    const reply = await service.quotes([{ market: 'US', symbol: 'ZEXB' }])
    const m = reply.markets.US
    return { seen, logs, quote: m?.state === 'live' ? m.quotes.ZEXB : null }
  }
  const key = { id: 'PKTESTKEYID1234', secret: 'secret-value-not-logged-000' }
  const viaAlpaca = await run(key, true)
  assert.match(viaAlpaca.seen[0].url, /^https:\/\/data\.alpaca\.markets\/v2\/stocks\/trades\/latest\?symbols=ZEXB&feed=iex$/)
  assert.deepEqual([viaAlpaca.seen[0].headers['APCA-API-KEY-ID'], viaAlpaca.seen[0].headers['APCA-API-SECRET-KEY']], [key.id, key.secret])
  assert.deepEqual([viaAlpaca.quote?.price, viaAlpaca.quote?.source, viaAlpaca.quote?.delayMinutes, viaAlpaca.quote?.time, viaAlpaca.quote?.fallback], [214.5, 'Alpaca IEX 实时（单一交易所）', 0, '2026-12-08T15:00:01.123Z', null])
  assert.equal(viaAlpaca.seen[0].url.includes(key.id) || viaAlpaca.logs.some((l) => l.includes(key.secret) || l.includes(key.id)), false)

  const noKey = await run(null, true)
  assert.deepEqual([noKey.seen.length, noKey.seen[0].url.startsWith('https://qt.gtimg.cn/'), noKey.quote?.delayMinutes, noKey.quote?.fallback], [1, true, 15, null])

  const failed = await run(key, false)
  assert.deepEqual(failed.seen.map((s) => new URL(s.url).host), ['data.alpaca.markets', 'qt.gtimg.cn'])
  assert.equal(failed.seen[1].headers['APCA-API-KEY-ID'], undefined)
  assert.deepEqual([failed.quote?.price, failed.quote?.delayMinutes], [213.4, 15])
  assert.match(failed.quote?.fallback ?? '', /Alpaca HTTP 403，改用腾讯延迟价/)
})
