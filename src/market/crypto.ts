// Crypto codes on Kraken: how a watchlist or research code (SOL, SOL-USD, SOLUSD, BTC-USDT, XBT)
// becomes a Kraken pair, reading Kraken's pair table (/0/public/AssetPairs) and its candles
// (/0/public/OHLC). Pure: the worker fetches and caches, tests feed text.
import type { BarSeries, Bars } from '../protocol'
import { readBars } from '../bars/model'
import { ParseError } from './calendar'

export type CryptoQuote = 'USD' | 'USDT'

/** A code as written: the coin in Kraken's spelling (`XBT` for BTC) and what it is priced in. */
export type CryptoCode = { base: string; quote: CryptoQuote; shown: string }

/** Pairs by `BASE/QUOTE` in Kraken's spelling (its `wsname`), each the key Kraken uses for it in requests and answers. */
export type PairTable = { pairs: Record<string, string>; fetchedAt: string | null }

/** Used until the first pair table arrives, and whenever no table could be fetched: the two pairs this plugin always had. */
export const BUILTIN_PAIRS: PairTable = { pairs: { 'XBT/USD': 'XXBTZUSD', 'ETH/USD': 'XETHZUSD' }, fetchedAt: null }

/** Common names Kraken spells differently. */
const KRAKEN_NAME: Record<string, string> = { BTC: 'XBT', DOGE: 'XDG' }
const COMMON_NAME: Record<string, string> = { XBT: 'BTC', XDG: 'DOGE' }

/** `SOL`, `SOL-USD`, `SOLUSD`, `sol-usdt`, `XBT`; null for anything else. No suffix means USD. */
export function cryptoCode(symbol: string): CryptoCode | null {
  const m = /^([A-Z0-9]{1,16}?)(?:[-/]?(USDT|USD))?$/.exec(symbol.trim().toUpperCase())
  if (!m) return null
  const shown = COMMON_NAME[m[1]] ?? m[1]
  return { base: KRAKEN_NAME[m[1]] ?? m[1], quote: (m[2] as CryptoQuote | undefined) ?? 'USD', shown }
}

/** A research card's code that names a coin: one written with its quote after a dash (`BTC-USD`, `SOL-USDT`), so it is never a stock ticker. */
export function isCryptoCardCode(code: string): boolean {
  return /^[A-Z0-9]{2,12}-USDT?$/i.test(code.trim())
}

export type Resolution = { ok: true; key: string; pair: string } | { ok: false; reason: string }

/** The Kraken pair for `symbol`, or why there is none. A USDT code never takes the USD pair. */
export function resolvePair(table: PairTable, symbol: string): Resolution {
  const code = cryptoCode(symbol)
  if (!code) return { ok: false, reason: '不是能识别的加密货币代码（可写 SOL、SOL-USD、SOLUSD、SOL-USDT）' }
  const pair = `${code.base}/${code.quote}`
  const key = table.pairs[pair]
  if (key) return { ok: true, key, pair: `${code.shown}/${code.quote}` }
  const builtin = table.fetchedAt === null ? '（Kraken 交易对表还没取到，暂时只认 BTC、ETH 对美元）' : ''
  if (code.quote === 'USDT' && table.pairs[`${code.base}/USD`]) return { ok: false, reason: `Kraken 没有 ${code.shown}/USDT 交易对，只有 ${code.shown}/USD（美元），不拿美元价顶替${builtin}` }
  return { ok: false, reason: `Kraken 没有 ${code.shown}/${code.quote} 交易对${builtin}` }
}

const krakenBody = (text: string): Record<string, unknown> => {
  const body = JSON.parse(text) as { error?: unknown; result?: unknown }
  if (!Array.isArray(body?.error)) throw new ParseError('缺少 error 数组')
  if (body.error.length > 0) throw new ParseError(`Kraken 报错：${String(body.error[0]).slice(0, 60)}`)
  if (!body.result || typeof body.result !== 'object') throw new ParseError('缺少 result')
  return body.result as Record<string, unknown>
}

/** AssetPairs `{ result: { XXBTZUSD: { wsname: 'XBT/USD', quote: 'ZUSD', status: 'online', … } } }`: the USD and USDT pairs still trading. */
export function parseAssetPairs(text: string): Record<string, string> {
  const pairs: Record<string, string> = {}
  for (const [key, v] of Object.entries(krakenBody(text))) {
    const o = v as { wsname?: unknown; status?: unknown } | null
    if (!o || typeof o.wsname !== 'string' || (o.status !== undefined && o.status !== 'online')) continue
    if (/^[A-Z0-9]{1,12}\/(USD|USDT)$/.test(o.wsname) && /^[A-Z0-9]{1,16}$/.test(key)) pairs[o.wsname] = key
  }
  if (!pairs['XBT/USD']) throw new ParseError('交易对表里没有 XBT/USD')
  return pairs
}

const day = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10)

/** OHLC `{ result: { XXBTZUSD: [[open time s, o, h, l, c, vwap, volume, count], …], last } }`: oldest first; the last bar has not closed. */
export function parseOhlc(text: string, key: string): BarSeries {
  const rows = krakenBody(text)[key]
  if (!Array.isArray(rows)) throw new ParseError(`应答里没有 ${key} 的 K 线`)
  const s: BarSeries = { last_partial: rows.length > 0, t: [], o: [], h: [], l: [], c: [], v: [] }
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7 || typeof row[0] !== 'number') throw new ParseError('K 线行格式不对')
    s.t.push(day(row[0]))
    s.o.push(Number(row[1]))
    s.h.push(Number(row[2]))
    s.l.push(Number(row[3]))
    s.c.push(Number(row[4]))
    s.v.push(Number(row[6]))
  }
  return s
}

export const KRAKEN_BARS_SOURCE = 'Kraken 公开行情'

/** Both series as the panel's bars, put through the same checks a bars file gets; a bar that breaks them fails the whole answer. */
export function krakenBars(symbol: string, name: string | null, series: { weekly: BarSeries; daily: BarSeries }, asOf: string): Bars {
  const text = JSON.stringify({ symbol, name, market: 'CRYPTO', source: KRAKEN_BARS_SOURCE, as_of: asOf, ...series })
  return readBars('Kraken OHLC', text, symbol)
}
