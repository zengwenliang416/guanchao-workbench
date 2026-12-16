// The worker's two network jobs. CalendarService fetches each exchange calendar at most once a
// Beijing day and keeps it in the plugin's storage; QuoteService fetches prices only for markets
// trading now, one request per source for the codes asked, backing off after a failure. Both take
// the network, the clock and the store as arguments, so tests run them on fakes.
import type { Calendars, CalendarFeed, Market, MarketQuotes, MarketsInfo, NetError, NetFailure, QuoteRequest, QuotesReply, TradingDays } from '../protocol'
import { addDays, localDay, marketStatus, mergeDays, ParseError, parseNasdaqMarketInfo, parseSzseMonth, ZONE } from './calendar'
import type { Getter } from './net'
import type { PairTable } from './crypto'
import { alpacaPlan, bodyText, missingFrom, PARSERS, planFor, quotesFrom, type Parsed, type Plan } from './quotes'
import { alpacaHeaders, errorStatus, SOURCES, urls, type AlpacaKey, type Source, type SourceId } from './sources'

export type Store = { get(key: string): Promise<unknown>; set(key: string, value: never): Promise<void> }
export type Deps = { get: Getter; now: () => Date; log: (line: string) => void }

export const CALENDAR_KEY = 'calendars'
/** After a failed calendar fetch, the next try waits this long. */
export const CALENDAR_RETRY_MS = 30 * 60_000

/** One line per request: host, how many codes, time taken, status. Never the response. */
function logLine(source: Source, what: string, ms: number, outcome: string): string {
  return `${source.host} ${what} ${ms} ms ${outcome}`
}

/** GET and read one source; parse failures come back typed like network ones. */
export async function read<T>(deps: Deps, source: Source, url: string, what: string, parse: (text: string) => T, auth: Record<string, string> = {}): Promise<{ ok: true; value: T } | { ok: false; error: NetError }> {
  const got = await deps.get(url, { route: source.route, headers: { ...source.headers, ...auth }, timeoutMs: source.timeoutMs })
  const via = got.via === 'proxy' ? ' 经代理' : ''
  if (!got.ok) {
    deps.log(logLine(source, what, got.ms, `失败 ${errorStatus(got.error)}${via}`))
    return got
  }
  try {
    const value = parse(bodyText(source.id, got.body))
    deps.log(logLine(source, what, got.ms, `200${via}`))
    return { ok: true, value }
  } catch (error) {
    if (!(error instanceof ParseError || error instanceof SyntaxError)) throw error
    const parseError: NetError = { kind: 'parse', detail: error instanceof ParseError ? error.message : 'JSON 不合法' }
    deps.log(logLine(source, what, got.ms, `200 但${errorStatus(parseError)}${via}`))
    return { ok: false, error: parseError }
  }
}

export const failureOf = (source: Source, error: NetError, at: Date): NetFailure => ({ source: source.label, host: source.host, error, at: at.toISOString() })

// ---- calendars -----------------------------------------------------------------------------

type Feed = 'A' | 'US'
type StoredFeed = CalendarFeed & { fetchedDay: string }
type Stored = Record<Feed, StoredFeed | null>

const BEIJING = ZONE.A

function readStoredFeed(v: unknown): StoredFeed | null {
  const o = v as Partial<StoredFeed> | null
  if (!o || typeof o !== 'object' || typeof o.fetchedAt !== 'string' || typeof o.fetchedDay !== 'string' || typeof o.source !== 'string' || !o.days || typeof o.days !== 'object') return null
  const days: TradingDays = {}
  for (const [day, hours] of Object.entries(o.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
    if (hours === null) days[day] = null
    else if (typeof hours === 'object' && typeof (hours as { close?: unknown }).close === 'string' && /^\d{2}:\d{2}$/.test((hours as { close: string }).close)) days[day] = { close: (hours as { close: string }).close }
    else return null
  }
  return { days, fetchedAt: o.fetchedAt, fetchedDay: o.fetchedDay, source: o.source }
}

/** What storage held; a malformed feed reads as never fetched. */
export function readStoredCalendars(v: unknown): Stored {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return { A: readStoredFeed(o.A), US: readStoredFeed(o.US) }
}

export class CalendarService {
  private stored: Stored | null = null
  private failure: NetFailure | null = null
  private readonly attempted: Record<Feed, number> = { A: -Infinity, US: -Infinity }
  private refreshing: Promise<void> | null = null

  private readonly deps: Deps & { store: Store; changed: () => void }

  constructor(deps: Deps & { store: Store; changed: () => void }) {
    this.deps = deps
  }

  /** The cached calendars now; when a feed is not yet fetched today, starts that fetch and calls `changed` when it ends. */
  async info(): Promise<MarketsInfo> {
    const stored = await this.load()
    if (this.due().length > 0) void this.refresh()
    return { calendars: calendarsOf(stored), failure: this.failure }
  }

  /** Fetches every due feed; resolves when done. One refresh runs at a time. */
  refresh(): Promise<void> {
    this.refreshing ??= this.fetchDue().finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  private async load(): Promise<Stored> {
    this.stored ??= readStoredCalendars(await this.deps.store.get(CALENDAR_KEY))
    return this.stored
  }

  private today(): string {
    return localDay(this.deps.now(), BEIJING)
  }

  private due(): Feed[] {
    const now = this.deps.now().getTime()
    return (['A', 'US'] as const).filter((f) => this.stored?.[f]?.fetchedDay !== this.today() && now - this.attempted[f] >= CALENDAR_RETRY_MS)
  }

  private async fetchDue(): Promise<void> {
    const stored = await this.load()
    const due = this.due()
    if (due.length === 0) return
    const today = this.today()
    const failures: NetFailure[] = []
    for (const feed of due) {
      this.attempted[feed] = this.deps.now().getTime()
      const got = feed === 'A' ? await this.fetchA(today) : await this.fetchUS()
      if (!got.ok) {
        failures.push(failureOf(SOURCES[feed === 'A' ? 'szse' : 'nasdaq'], got.error, this.deps.now()))
        continue
      }
      stored[feed] = { days: mergeDays(stored[feed]?.days ?? null, got.value, today), fetchedAt: this.deps.now().toISOString(), fetchedDay: today, source: SOURCES[feed === 'A' ? 'szse' : 'nasdaq'].label }
    }
    this.failure = failures[0] ?? null
    try {
      await this.deps.store.set(CALENDAR_KEY, stored as never)
    } catch (error) {
      this.deps.log(`保存交易日历缓存失败：${(error as Error).message}`)
    }
    this.deps.changed()
  }

  /** The Beijing month before, of and after `today`: enough for staleness and the next open across the Spring Festival. */
  private async fetchA(today: string): Promise<{ ok: true; value: TradingDays } | { ok: false; error: NetError }> {
    const month = today.slice(0, 7)
    const months = [addDays(`${month}-01`, -1).slice(0, 7), month, addDays(`${month}-28`, 7).slice(0, 7)]
    let days: TradingDays = {}
    for (const m of months) {
      const got = await read(this.deps, SOURCES.szse, urls.szseMonth(m), `日历 ${m}`, parseSzseMonth)
      if (!got.ok) return got
      days = { ...days, ...got.value }
    }
    return { ok: true, value: days }
  }

  private fetchUS() {
    return read(this.deps, SOURCES.nasdaq, urls.nasdaqMarketInfo(), '日历', parseNasdaqMarketInfo)
  }
}

function calendarsOf(stored: Stored): Calendars {
  const feed = (f: StoredFeed | null): CalendarFeed | null => f && { days: f.days, fetchedAt: f.fetchedAt, source: f.source }
  return { A: feed(stored.A), US: feed(stored.US) }
}

// ---- quotes --------------------------------------------------------------------------------

export const MIN_INTERVAL_MS = 10_000
export const DEFAULT_INTERVAL_MS = 15_000
export const MAX_BACKOFF_MS = 5 * 60_000

/** The refresh interval setting (seconds) in ms, never under ten seconds. */
export function intervalMs(setting: unknown): number {
  return typeof setting === 'number' && Number.isFinite(setting) ? Math.max(MIN_INTERVAL_MS, Math.round(setting * 1000)) : DEFAULT_INTERVAL_MS
}

type CachedPrice = { price: number; time: string | null; at: number }
type SourceState = { failures: number; until: number; failure: NetFailure | null; cache: Map<string, CachedPrice>; inflight: Promise<void> | null }

export type QuoteDeps = Deps & {
  calendars: () => Promise<Calendars>
  interval: () => Promise<number>
  /** The saved Alpaca key, or null when none is saved; read on every US request so saving or clearing takes effect at once. */
  alpacaKey: () => Promise<AlpacaKey | null>
  /** Kraken's pair table for crypto codes (the built-in BTC/ETH pairs until one is fetched). */
  krakenPairs: () => Promise<PairTable>
}

export class QuoteService {
  private readonly sources = new Map<SourceId, SourceState>()

  private readonly deps: QuoteDeps

  constructor(deps: QuoteDeps) {
    this.deps = deps
  }

  private state(id: SourceId): SourceState {
    let s = this.sources.get(id)
    if (!s) this.sources.set(id, (s = { failures: 0, until: 0, failure: null, cache: new Map(), inflight: null }))
    return s
  }

  /** `every`: how often the caller will ask again (the panel's setting, or the hidden watch's minute); cached prices younger than that are reused. */
  async quotes(items: readonly QuoteRequest[], every?: number): Promise<QuotesReply> {
    const interval = every ?? (await this.deps.interval())
    const calendars = await this.deps.calendars()
    const byMarket = new Map<Market, string[]>()
    for (const { market, symbol } of items) byMarket.set(market, [...(byMarket.get(market) ?? []), symbol])
    const markets: QuotesReply['markets'] = {}
    await Promise.all(
      [...byMarket].map(async ([market, symbols]) => {
        markets[market] = await this.market(market, [...new Set(symbols)], calendars, interval)
      })
    )
    return { markets, nextMs: interval }
  }

  private async market(market: Market, symbols: string[], calendars: Calendars, interval: number): Promise<MarketQuotes> {
    if (marketStatus(market, calendars, this.deps.now()).state !== 'open') return { state: 'closed' }
    if (market === 'US') {
      const key = await this.deps.alpacaKey()
      if (key) {
        const viaAlpaca = await this.from(alpacaPlan(symbols), interval, key)
        if (viaAlpaca.state !== 'failed') return viaAlpaca
        const stand = await this.from(planFor('US', symbols), interval, null)
        if (stand.state !== 'live') return stand
        const why = `Alpaca ${errorStatus(viaAlpaca.failure.error)}，改用腾讯延迟价`
        return { ...stand, quotes: Object.fromEntries(Object.entries(stand.quotes).map(([k, q]) => [k, { ...q, fallback: why }])) }
      }
    }
    return this.from(planFor(market, symbols, market === 'CRYPTO' ? await this.deps.krakenPairs() : undefined), interval, null)
  }

  private async from(plan: Plan, interval: number, key: AlpacaKey | null): Promise<MarketQuotes> {
    if (plan.codes.size === 0) return { state: 'live', quotes: {}, missing: Object.fromEntries(plan.missing) }
    const s = this.state(plan.source)
    const codes = [...new Set(plan.codes.values())]
    const fresh = () => codes.every((c) => (s.cache.get(c)?.at ?? -Infinity) > this.deps.now().getTime() - interval + 1000)
    while (s.inflight) await s.inflight
    if (this.deps.now().getTime() < s.until && s.failure) return { state: 'failed', failure: s.failure, retryAt: new Date(s.until).toISOString() }
    if (!fresh()) {
      s.inflight = this.fetch(plan.source, codes, s, interval, key).finally(() => (s.inflight = null))
      await s.inflight
      if (s.failure) return { state: 'failed', failure: s.failure, retryAt: new Date(s.until).toISOString() }
    }
    const parsed: Parsed = { prices: new Map(codes.flatMap((c) => (s.cache.has(c) ? [[c, s.cache.get(c)!]] : []))), dropped: 0 }
    const quotes = quotesFrom(plan, parsed, new Date(Math.max(...codes.map((c) => s.cache.get(c)?.at ?? 0))))
    return { state: 'live', quotes, missing: missingFrom(plan, quotes) }
  }

  private async fetch(id: SourceId, codes: string[], s: SourceState, interval: number, key: AlpacaKey | null): Promise<void> {
    const source = SOURCES[id]
    const url = id === 'tencent' ? urls.tencent(codes) : id === 'sina' ? urls.sina(codes) : id === 'alpaca' ? urls.alpaca(codes) : urls.kraken(codes)
    const got = await read(this.deps, source, url, `${codes.length} 个代码`, PARSERS[id]!, key ? alpacaHeaders(key) : {})
    const now = this.deps.now()
    if (!got.ok) {
      s.failures++
      const retryAfter = got.error.kind === 'http' ? (got.error.retryAfterMs ?? 0) : 0
      s.until = now.getTime() + Math.max(retryAfter, Math.min(MAX_BACKOFF_MS, interval * 2 ** s.failures))
      s.failure = failureOf(source, got.error, now)
      for (const c of codes) s.cache.delete(c)
      return
    }
    if (got.value.dropped > 0) this.deps.log(`${source.host} 丢弃 ${got.value.dropped} 个不合理的报价（价格不是正数或时间不对）`)
    s.failures = 0
    s.until = 0
    s.failure = null
    for (const c of codes) {
      const p = got.value.prices.get(c)
      if (p) s.cache.set(c, { ...p, at: now.getTime() })
      else s.cache.delete(c)
    }
  }

  /** Forgets Alpaca's backoff and cache, after the key was saved or cleared. */
  resetAlpaca(): void {
    this.sources.delete('alpaca')
  }
}
