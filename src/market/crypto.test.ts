import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import type { BarsLoad, Calendars } from '../protocol'
import { FormatError } from '../shared/check'
import * as worker from '../worker'
import { BUILTIN_PAIRS, cryptoCode, isCryptoCardCode, krakenBars, parseAssetPairs, parseOhlc, resolvePair, type PairTable } from './crypto'
import { BARS_TTL_MS, CryptoBars, PairBook, PAIRS_TTL_MS } from './cryptoservice'
import { fakeAssetPairs, fakeOhlc, fakeTicker, krakenEndpoint } from './kraken-fake'
import { httpsGet, type Getter, type GetResult } from './net'
import { QuoteService } from './service'

const ok = (text: string): GetResult => ({ ok: true, body: Buffer.from(text), ms: 2, via: 'direct' })
const down: GetResult = { ok: false, error: { kind: 'network', code: 'ECONNRESET' }, ms: 2, via: 'direct' }
const NONE: Calendars = { A: null, US: null }

/** A fake network answering Kraken's endpoints, a clock, a store, and a switch that makes every request fail. */
function rig(start: string) {
  const urls: string[] = []
  const state = { now: new Date(start), fail: false }
  const get: Getter = async (url) => {
    urls.push(url)
    if (state.fail) return down
    const e = krakenEndpoint(url)
    return ok(e === 'pairs' ? fakeAssetPairs() : e === 'ticker' ? fakeTicker(url) : fakeOhlc(url, state.now))
  }
  const data = new Map<string, unknown>()
  const store = { get: async (k: string) => data.get(k), set: async (k: string, v: never) => void data.set(k, structuredClone(v)) }
  const deps = { get, now: () => state.now, log: () => {}, store }
  return { urls, state, data, store, deps, advance: (ms: number) => (state.now = new Date(state.now.getTime() + ms)) }
}

const TABLE: PairTable = { pairs: parseAssetPairs(fakeAssetPairs()), fetchedAt: '2026-12-09T00:00:00.000Z' }

test('codes: SOL, SOL-USD and SOLUSD are SOL/USD; BTC and XBT are one coin; USDT is its own quote and never takes the USD pair', () => {
  assert.deepEqual(['SOL', 'sol-usd', 'SOLUSD'].map((s) => resolvePair(TABLE, s)), Array(3).fill({ ok: true, key: 'SOLUSD', pair: 'SOL/USD' }))
  assert.deepEqual(['BTC', 'XBT', 'BTC-USD', 'XBTUSD'].map((s) => resolvePair(TABLE, s)), Array(4).fill({ ok: true, key: 'XXBTZUSD', pair: 'BTC/USD' }))
  assert.deepEqual(resolvePair(TABLE, 'BTC-USDT'), { ok: true, key: 'XBTUSDT', pair: 'BTC/USDT' })
  assert.deepEqual(resolvePair(TABLE, 'DOGE'), { ok: true, key: 'XDGUSD', pair: 'DOGE/USD' })
  assert.deepEqual(resolvePair(TABLE, 'SOL-USDT'), { ok: false, reason: 'Kraken 没有 SOL/USDT 交易对，只有 SOL/USD（美元），不拿美元价顶替' })
  assert.deepEqual(resolvePair(TABLE, 'NOSUCHCOIN-USD'), { ok: false, reason: 'Kraken 没有 NOSUCHCOIN/USD 交易对' })
  assert.deepEqual(resolvePair(TABLE, 'NOSUCHCOINXYZ'), { ok: false, reason: 'Kraken 没有 NOSUCHCOINXYZ/USD 交易对' })
  assert.deepEqual(resolvePair(TABLE, 'OLD'), { ok: false, reason: 'Kraken 没有 OLD/USD 交易对' })
  assert.equal(resolvePair(TABLE, 'BTC.X').ok, false)
  assert.equal(cryptoCode('USDT')?.base, 'USDT')
  assert.deepEqual(resolvePair(BUILTIN_PAIRS, 'SOL-USD'), { ok: false, reason: 'Kraken 没有 SOL/USD 交易对（Kraken 交易对表还没取到，暂时只认 BTC、ETH 对美元）' })
  assert.deepEqual([isCryptoCardCode('BTC-USD'), isCryptoCardCode('sol-usdt'), isCryptoCardCode('BTC'), isCryptoCardCode('ZEXA')], [true, true, false, false])
})

test('reads AssetPairs: USD and USDT pairs still trading, by wsname; an error or a table without XBT/USD is refused', () => {
  assert.deepEqual(parseAssetPairs(fakeAssetPairs()), { 'XBT/USD': 'XXBTZUSD', 'XBT/USDT': 'XBTUSDT', 'ETH/USD': 'XETHZUSD', 'ETH/USDT': 'ETHUSDT', 'SOL/USD': 'SOLUSD', 'XDG/USD': 'XDGUSD' })
  assert.throws(() => parseAssetPairs('{"error":["EService:Unavailable"]}'), /Kraken 报错/)
  assert.throws(() => parseAssetPairs('{"error":[],"result":{"SOLUSD":{"wsname":"SOL/USD"}}}'), /XBT\/USD/)
})

test('reads OHLC into the panel bars, through the bars-file checks; a broken bar fails the answer', () => {
  const now = new Date('2026-12-09T02:30:00Z')
  const daily = parseOhlc(fakeOhlc('https://api.kraken.com/0/public/OHLC?pair=XXBTZUSD&interval=1440', now, 5), 'XXBTZUSD')
  assert.deepEqual([daily.t, daily.last_partial], [['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'], true])
  const weekly = parseOhlc(fakeOhlc('https://api.kraken.com/0/public/OHLC?pair=XXBTZUSD&interval=10080', now, 3), 'XXBTZUSD')
  const bars = krakenBars('BTC-USD', '比特币', { weekly, daily }, now.toISOString())
  assert.deepEqual([bars.market, bars.source, bars.daily.c.length, bars.weekly.t.length], [{ known: true, value: 'CRYPTO' }, 'Kraken 公开行情', 5, 3])
  assert.throws(() => parseOhlc('{"error":[],"result":{"last":1}}', 'XXBTZUSD'), /没有 XXBTZUSD/)
  const broken = { ...daily, h: daily.h.map((v, i) => (i === 2 ? daily.l[2] / 2 : v)) }
  assert.throws(() => krakenBars('BTC-USD', null, { weekly, daily: broken }, now.toISOString()), (e: unknown) => e instanceof FormatError && /最高价/.test(e.message))
})

test('pair table: built-in BTC/ETH until one is fetched; fetched once a day and kept in storage; a failed refetch keeps the old table', async () => {
  const r = rig('2026-12-09T02:00:00Z')
  r.state.fail = true
  const book = new PairBook(r.deps)
  assert.equal(await book.table(), BUILTIN_PAIRS)
  assert.equal(await book.table(), BUILTIN_PAIRS)
  assert.equal(r.urls.length, 1)
  r.state.fail = false
  r.advance(31 * 60_000)
  const fetched = await book.table()
  assert.deepEqual([fetched.pairs['SOL/USD'], r.urls.length], ['SOLUSD', 2])

  const again = new PairBook(r.deps)
  r.advance(PAIRS_TTL_MS - 60_000)
  assert.equal((await again.table()).pairs['SOL/USD'], 'SOLUSD')
  assert.equal(r.urls.length, 2)
  r.advance(2 * 60_000)
  r.state.fail = true
  assert.equal((await again.table()).pairs['SOL/USD'], 'SOLUSD')
  assert.equal(r.urls.length, 3)
  assert.deepEqual(r.urls.map((u) => u.replace(/\?.*/, '')), Array(3).fill('https://api.kraken.com/0/public/AssetPairs'))
})

test('crypto prices: every resolvable code in one Ticker request carrying only pair keys; each other code says why', async () => {
  const r = rig('2026-12-09T02:00:00Z')
  const book = new PairBook(r.deps)
  const service = new QuoteService({ ...r.deps, calendars: async () => NONE, interval: async () => 15_000, alpacaKey: async () => null, krakenPairs: () => book.table() })
  const symbols = ['SOL-USD', 'ETH-USDT', 'BTC-USDT', 'XBT', 'SOL-USDT', 'NOSUCHCOIN']
  const reply = await service.quotes(symbols.map((symbol) => ({ market: 'CRYPTO' as const, symbol })))
  const m = reply.markets.CRYPTO
  assert.equal(m?.state, 'live')
  if (m?.state !== 'live') return
  assert.deepEqual(Object.fromEntries(Object.entries(m.quotes).map(([k, q]) => [k, q.price])), { 'SOL-USD': 212.35, 'ETH-USDT': 3619.8, 'BTC-USDT': 96850.1, XBT: 96880.4 })
  assert.deepEqual(m.missing, { 'SOL-USDT': 'Kraken 没有 SOL/USDT 交易对，只有 SOL/USD（美元），不拿美元价顶替', NOSUCHCOIN: 'Kraken 没有 NOSUCHCOIN/USD 交易对' })
  const tickers = r.urls.filter((u) => krakenEndpoint(u) === 'ticker')
  assert.deepEqual(tickers, ['https://api.kraken.com/0/public/Ticker?pair=SOLUSD,ETHUSDT,XBTUSDT,XXBTZUSD'])
  await service.quotes(symbols.map((symbol) => ({ market: 'CRYPTO' as const, symbol })))
  assert.equal(r.urls.filter((u) => krakenEndpoint(u) === 'ticker').length, 1)
})

test('crypto candles: fetched per interval, reused within 10 minutes (daily) and an hour (weekly); a failed refetch keeps the old candles and says so', async () => {
  const r = rig('2026-12-09T02:00:00Z')
  const bars = new CryptoBars({ ...r.deps, pairs: async () => TABLE, name: () => '比特币' })
  const ohlc = () => r.urls.filter((u) => krakenEndpoint(u) === 'ohlc').map((u) => new URL(u).search)
  const first = await bars.bars('BTC-USD')
  assert.equal(first.status, 'ok')
  if (first.status !== 'ok') return
  assert.deepEqual(first.origin, { kind: 'kraken', pair: 'BTC/USD', fetchedAt: { weekly: '2026-12-09T02:00:00.000Z', daily: '2026-12-09T02:00:00.000Z' }, failure: null })
  assert.deepEqual(ohlc(), ['?pair=XXBTZUSD&interval=10080', '?pair=XXBTZUSD&interval=1440'])

  r.advance(BARS_TTL_MS.daily - 1000)
  await bars.bars('BTC-USD')
  assert.equal(ohlc().length, 2)
  r.advance(2000)
  await bars.bars('BTC-USD')
  assert.deepEqual(ohlc().slice(2), ['?pair=XXBTZUSD&interval=1440'])

  r.advance(BARS_TTL_MS.weekly)
  r.state.fail = true
  const stale = await bars.bars('BTC-USD')
  assert.equal(ohlc().length, 5)
  assert.deepEqual(stale.status === 'ok' && [stale.origin.kind === 'kraken' && stale.origin.failure?.error, stale.bars.daily.t.length], [{ kind: 'network', code: 'ECONNRESET' }, 300])
  await bars.bars('BTC-USD')
  assert.equal(ohlc().length, 5, 'backing off: no request right after a failure')

  const fresh = new CryptoBars({ ...r.deps, pairs: async () => TABLE, name: () => null })
  assert.equal((await fresh.bars('BTC-USD')).status, 'ok', 'storage keeps the candles for the next worker')
  const none: BarsLoad = await fresh.bars('SOL-USDT')
  assert.deepEqual(none, { status: 'unavailable', reason: 'Kraken 没有 SOL/USDT 交易对，只有 SOL/USD（美元），不拿美元价顶替' })
  const never = await new CryptoBars({ ...r.deps, store: { get: async () => undefined, set: async () => {} }, pairs: async () => TABLE, name: () => null }).bars('ETH-USD')
  assert.equal(never.status === 'unavailable' && never.reason, 'Kraken（api.kraken.com）取 K 线失败，也没有之前取到的数据')
})

let root: string | undefined
let running: TestWorker | undefined
afterEach(async () => {
  await running?.deactivate()
  running = undefined
  if (root) rmSync(root, { recursive: true, force: true })
  worker.useNet({ get: httpsGet, now: () => new Date() })
})

test('bars.get: a bars file wins over the network; a coin without one comes from Kraken; stocks never go to the network', async () => {
  const r = rig('2026-12-09T02:00:00Z')
  worker.useNet({ get: r.deps.get, now: r.deps.now })
  root = mkdtempSync(join(tmpdir(), 'workbench-crypto-'))
  cpSync(new URL('../../fixtures/bars/', import.meta.url).pathname, join(root, 'bars'), { recursive: true })
  const series = { last_partial: false, t: ['2026-12-01'], o: [1], h: [2], l: [0.5], c: [1.5], v: [10] }
  writeFileSync(join(root, 'bars', 'CRYPTO_BTC-USD.json'), JSON.stringify({ symbol: 'BTC-USD', name: '比特币', market: 'CRYPTO', source: '自己存的', as_of: '2026-12-08T00:00:00Z', weekly: series, daily: series }))
  const index = JSON.parse(await import('node:fs').then((fs) => fs.readFileSync(join(root!, 'bars', 'index.json'), 'utf8')))
  index.items.push({ symbol: 'BTC-USD', market: 'CRYPTO', file: 'CRYPTO_BTC-USD.json' })
  writeFileSync(join(root, 'bars', 'index.json'), JSON.stringify(index))
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })

  const file = await running.request('bars.get', { symbol: 'BTC-USD', market: 'CRYPTO' })
  assert.deepEqual(file.load.status === 'ok' && [file.load.origin, file.load.bars.source], [{ kind: 'file' }, '自己存的'])
  assert.equal(r.urls.length, 0)

  const fromCard = await running.request('bars.get', { symbol: 'SOL-USD', market: null })
  assert.equal(fromCard.load.status === 'ok' && fromCard.load.origin.kind, 'kraken')
  const sol = await running.request('bars.get', { symbol: 'SOL', market: 'CRYPTO' })
  assert.equal(sol.load.status === 'ok' && sol.load.bars.source, 'Kraken 公开行情')
  assert.deepEqual(await running.request('bars.get', { symbol: 'ZEXB', market: 'US' }), { colors: 'by_market', load: { status: 'none' } })
  assert.deepEqual(await running.request('bars.get', { symbol: 'SOL', market: null }), { colors: 'by_market', load: { status: 'none' } })
  assert.ok(r.urls.every((u) => u.startsWith('https://api.kraken.com/0/public/')))
  assert.deepEqual(r.urls.filter((u) => krakenEndpoint(u) === 'ohlc').length, 2)
  assert.deepEqual(running.refusals, [])
})
