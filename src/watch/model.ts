// The cross-market watchlist (自选): which instruments, keyed by market and code, and the target
// each is measured against. Pure: the panel owns storing it.
import type { Market } from '../protocol'
import { symbolKey } from '../shared/symbol'

/** `target`: the price the person set for the 差 and the alerts; null when none is set. */
export type WatchItem = { market: Market; symbol: string; target: number | null }

export const WATCH_KEY = 'watchlist'
export const MAX_WATCH = 30
const MARKETS: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']

/** What a new install shows: Nasdaq-100 and S&P 500 futures, Bitcoin and Ether. */
export const DEFAULT_WATCH: readonly WatchItem[] = [
  { market: 'FUT', symbol: 'NQ=F', target: null },
  { market: 'FUT', symbol: 'ES=F', target: null },
  { market: 'CRYPTO', symbol: 'BTC-USD', target: null },
  { market: 'CRYPTO', symbol: 'ETH-USD', target: null }
]

/** Names of codes that no data file names, for the list and the logo placeholder. */
export const LOCAL_NAMES: Record<string, string> = {
  'FUT:NQ': '纳指 100 期货',
  'FUT:ES': '标普 500 期货',
  'CRYPTO:BTC': '比特币',
  'CRYPTO:XBT': '比特币',
  'CRYPTO:ETH': '以太坊'
}

/** `FUT:NQ` for `NQ=F`, `CRYPTO:BTC` for `BTC-USD`: the root the local names are keyed by. */
export function localName(market: Market, symbol: string): string | null {
  const s = symbolKey(symbol)
  const root = market === 'FUT' ? /^([A-Z]+?)(?:=F|\d!|[FGHJKMNQUVXZ]\d{1,2})?$/.exec(s)?.[1] : market === 'CRYPTO' ? /^([A-Z]+?)(?:-?USDT?)?$/.exec(s)?.[1] : null
  return root ? (LOCAL_NAMES[`${market}:${root}`] ?? null) : null
}

export const watchKey = (i: { market: Market; symbol: string }) => `${i.market}:${symbolKey(i.symbol)}`

function readItem(v: unknown): WatchItem | null {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null
  if (!o || !MARKETS.includes(o.market as Market) || typeof o.symbol !== 'string' || o.symbol.trim() === '') return null
  const target = typeof o.target === 'number' && Number.isFinite(o.target) && o.target > 0 ? o.target : null
  return { market: o.market as Market, symbol: o.symbol.trim(), target }
}

/** What storage held: nothing saved yet gives the first list; a saved empty list stays empty. Malformed and repeated entries are dropped. */
export function readWatchlist(value: unknown): WatchItem[] {
  if (value === undefined || value === null) return [...DEFAULT_WATCH]
  if (!Array.isArray(value)) return [...DEFAULT_WATCH]
  const seen = new Set<string>()
  const out: WatchItem[] = []
  for (const v of value) {
    const item = readItem(v)
    if (!item || seen.has(watchKey(item))) continue
    seen.add(watchKey(item))
    out.push(item)
  }
  return out.slice(0, MAX_WATCH)
}

export type AddResult = { ok: true; list: WatchItem[] } | { ok: false; reason: string }

/** The list with `symbol` of `market` added last; the same code in another market is a different item. */
export function addWatch(list: readonly WatchItem[], market: Market, symbol: string, target: number | null): AddResult {
  const code = symbol.trim()
  if (code === '') return { ok: false, reason: '请填写代码' }
  if (!/^[\w.=!-]{1,16}$/.test(code)) return { ok: false, reason: '代码只能有字母、数字和 . = ! - _，最长 16 个字符' }
  if (target !== null && !(Number.isFinite(target) && target > 0)) return { ok: false, reason: '目标价要大于 0' }
  if (list.length >= MAX_WATCH) return { ok: false, reason: `最多 ${MAX_WATCH} 个` }
  const item: WatchItem = { market, symbol: market === 'A' ? code : code.toUpperCase(), target }
  if (list.some((i) => watchKey(i) === watchKey(item))) return { ok: false, reason: '已在自选里' }
  return { ok: true, list: [...list, item] }
}
