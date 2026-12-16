// Kraken's pair table and candles, fetched by the worker and kept in the plugin's storage.
// PairBook refetches the pair table at most once a day and keeps the last good one when a fetch
// fails; without any, the built-in BTC/ETH pairs stand. CryptoBars fetches a coin's daily and
// weekly candles only when no bars file has them, reuses each for its own interval, and backs off
// after a failure while keeping the last good candles on screen with their time.
import type { BarInterval, BarSeries, BarsLoad, NetFailure } from '../protocol'
import { FormatError } from '../shared/check'
import { BUILTIN_PAIRS, krakenBars, parseAssetPairs, parseOhlc, resolvePair, type PairTable } from './crypto'
import { failureOf, read, type Deps, type Store } from './service'
import { SOURCES, urls } from './sources'

export const PAIRS_KEY = 'krakenPairs'
export const PAIRS_TTL_MS = 24 * 3600_000
/** After a failed pair-table fetch, the next try waits this long. */
export const PAIRS_RETRY_MS = 30 * 60_000

type StoredPairs = { pairs: Record<string, string>; fetchedAt: string }

function readStoredPairs(v: unknown): StoredPairs | null {
  const o = v as Partial<StoredPairs> | null
  if (!o || typeof o !== 'object' || typeof o.fetchedAt !== 'string' || Number.isNaN(Date.parse(o.fetchedAt)) || !o.pairs || typeof o.pairs !== 'object') return null
  const pairs = Object.fromEntries(Object.entries(o.pairs).filter(([k, v]) => typeof v === 'string' && /^[A-Z0-9]{1,12}\/USDT?$/.test(k)))
  return Object.keys(pairs).length > 0 ? { pairs, fetchedAt: o.fetchedAt } : null
}

export class PairBook {
  private stored: StoredPairs | null | undefined
  private attempted = -Infinity
  private fetching: Promise<void> | null = null
  private readonly deps: Deps & { store: Store }

  constructor(deps: Deps & { store: Store }) {
    this.deps = deps
  }

  /** The table to resolve codes with: refreshed first when older than a day (one fetch at a time). */
  async table(): Promise<PairTable> {
    if (this.stored === undefined) this.stored = readStoredPairs(await this.deps.store.get(PAIRS_KEY))
    const now = this.deps.now().getTime()
    const fresh = this.stored !== null && now - Date.parse(this.stored.fetchedAt) < PAIRS_TTL_MS
    if (!fresh && now - this.attempted >= PAIRS_RETRY_MS) {
      this.fetching ??= this.fetch().finally(() => (this.fetching = null))
      await this.fetching
    }
    return this.stored ?? BUILTIN_PAIRS
  }

  private async fetch(): Promise<void> {
    this.attempted = this.deps.now().getTime()
    const got = await read(this.deps, SOURCES.kraken, urls.krakenPairs(), '交易对表', parseAssetPairs)
    if (!got.ok) return
    this.stored = { pairs: got.value, fetchedAt: this.deps.now().toISOString() }
    try {
      await this.deps.store.set(PAIRS_KEY, this.stored as never)
    } catch (error) {
      this.deps.log(`保存 Kraken 交易对表失败：${(error as Error).message}`)
    }
  }
}

export const BARS_KEY = 'krakenBars'
/** A series younger than this is not fetched again. */
export const BARS_TTL_MS: Record<BarInterval, number> = { daily: 10 * 60_000, weekly: 60 * 60_000 }
const MINUTES: Record<BarInterval, number> = { daily: 1440, weekly: 10080 }
const BARS_RETRY_MS = 60_000
const MAX_BARS_BACKOFF_MS = 60 * 60_000
/** How many coins' candles storage keeps; the least recently fetched go first. */
const MAX_STORED_COINS = 30

type StoredSeries = { series: BarSeries; fetchedAt: string }
type StoredCoin = Partial<Record<BarInterval, StoredSeries>>
type Backoff = { failures: number; until: number; failure: NetFailure }

function readStoredSeries(v: unknown): StoredSeries | null {
  const o = v as Partial<StoredSeries> | null
  if (!o || typeof o !== 'object' || typeof o.fetchedAt !== 'string' || Number.isNaN(Date.parse(o.fetchedAt))) return null
  const s = o.series as BarSeries | undefined
  if (!s || typeof s.last_partial !== 'boolean' || !['t', 'o', 'h', 'l', 'c', 'v'].every((k) => Array.isArray(s[k as keyof BarSeries]))) return null
  return { series: s, fetchedAt: o.fetchedAt }
}

function readStoredBars(v: unknown): Record<string, StoredCoin> {
  const out: Record<string, StoredCoin> = {}
  if (!v || typeof v !== 'object') return out
  for (const [key, coin] of Object.entries(v)) {
    if (!coin || typeof coin !== 'object') continue
    const c = coin as Record<string, unknown>
    const daily = readStoredSeries(c.daily)
    const weekly = readStoredSeries(c.weekly)
    out[key] = { ...(daily ? { daily } : {}), ...(weekly ? { weekly } : {}) }
  }
  return out
}

export class CryptoBars {
  private stored: Record<string, StoredCoin> | null = null
  private readonly backoff = new Map<string, Backoff>()
  private readonly inflight = new Map<string, Promise<void>>()
  private readonly deps: Deps & { store: Store; pairs: () => Promise<PairTable>; name: (symbol: string) => string | null }

  constructor(deps: Deps & { store: Store; pairs: () => Promise<PairTable>; name: (symbol: string) => string | null }) {
    this.deps = deps
  }

  /** `symbol`'s daily and weekly candles from Kraken: fetched when older than their interval's TTL and not backing off; the last good ones otherwise. */
  async bars(symbol: string): Promise<BarsLoad> {
    const r = resolvePair(await this.deps.pairs(), symbol)
    if (!r.ok) return { status: 'unavailable', reason: r.reason }
    this.stored ??= readStoredBars(await this.deps.store.get(BARS_KEY))
    const intervals: BarInterval[] = ['weekly', 'daily']
    await Promise.all(intervals.map((iv) => this.refresh(r.key, iv)))
    const coin = this.stored[r.key] ?? {}
    const failure = intervals.map((iv) => this.backoff.get(`${r.key}:${iv}`)?.failure).find((f) => f !== undefined) ?? null
    const { weekly, daily } = coin
    if (!weekly || !daily) return { status: 'unavailable', reason: failure ? `${failure.source}（${failure.host}）取 K 线失败，也没有之前取到的数据` : 'Kraken 没有返回 K 线' }
    try {
      const bars = krakenBars(symbol, this.deps.name(symbol), { weekly: weekly.series, daily: daily.series }, [weekly.fetchedAt, daily.fetchedAt].sort().at(-1)!)
      return { status: 'ok', bars, origin: { kind: 'kraken', pair: r.pair, fetchedAt: { weekly: weekly.fetchedAt, daily: daily.fetchedAt }, failure } }
    } catch (error) {
      if (!(error instanceof FormatError)) throw error
      return { status: 'unavailable', reason: `Kraken 的 K 线没通过检查：${error.message}` }
    }
  }

  private refresh(key: string, interval: BarInterval): Promise<void> {
    const id = `${key}:${interval}`
    const running = this.inflight.get(id)
    if (running) return running
    const now = this.deps.now().getTime()
    const have = this.stored?.[key]?.[interval]
    if (have && now - Date.parse(have.fetchedAt) < BARS_TTL_MS[interval]) return Promise.resolve()
    if (now < (this.backoff.get(id)?.until ?? -Infinity)) return Promise.resolve()
    const job = this.fetch(key, interval).finally(() => this.inflight.delete(id))
    this.inflight.set(id, job)
    return job
  }

  private async fetch(key: string, interval: BarInterval): Promise<void> {
    const id = `${key}:${interval}`
    const got = await read(this.deps, SOURCES.kraken, urls.krakenOhlc(key, MINUTES[interval]), `K 线 ${interval === 'daily' ? '日线' : '周线'}`, (text) => parseOhlc(text, key))
    const now = this.deps.now()
    if (!got.ok) {
      const failures = (this.backoff.get(id)?.failures ?? 0) + 1
      this.backoff.set(id, { failures, until: now.getTime() + Math.min(MAX_BARS_BACKOFF_MS, BARS_RETRY_MS * 2 ** (failures - 1)), failure: failureOf(SOURCES.kraken, got.error, now) })
      return
    }
    this.backoff.delete(id)
    const stored = (this.stored ??= {})
    stored[key] = { ...stored[key], [interval]: { series: got.value, fetchedAt: now.toISOString() } }
    const newest = (c: StoredCoin) => [c.daily?.fetchedAt ?? '', c.weekly?.fetchedAt ?? ''].sort().at(-1)!
    const keep = Object.entries(stored).sort(([, a], [, b]) => newest(b).localeCompare(newest(a))).slice(0, MAX_STORED_COINS)
    this.stored = Object.fromEntries(keep)
    try {
      await this.deps.store.set(BARS_KEY, this.stored as never)
    } catch (error) {
      this.deps.log(`保存 Kraken K 线缓存失败：${(error as Error).message}`)
    }
  }
}
