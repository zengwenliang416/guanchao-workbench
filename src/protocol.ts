// The panel <-> worker contract, declared once: the panel and the worker both read it.

export type TabId = 'hidiv' | 'watch' | 'research' | 'macro' | 'calls'
export const TABS: readonly TabId[] = ['hidiv', 'watch', 'research', 'macro', 'calls']
/** The tabs that show files under the data root; 自选 shows the plugin's own storage. */
export type FileTab = Exclude<TabId, 'watch'>

/** Why a tab has nothing to show: the file is not there, or it is there and wrong. */
export type TabProblem =
  | { status: 'missing'; path: string }
  | { status: 'invalid'; file: string; field: string | null; message: string }

export type TabLoad<T> = { status: 'ok'; data: T; asOf: string | null } | TabProblem

/** `markets`: whose trading days decide whether the tab's data time is stale; empty for a tab that is never stale. */
export type TabSummary = { status: 'ok' | 'missing' | 'invalid'; asOf: string | null; markets: Market[] }
export type Overview = Record<TabId, TabSummary>

// ---- 高股息 ----------------------------------------------------------------------------------

/** How a column's raw CSV text is read and shown. `yuan` is an amount in 元 shown in 亿元; `yi` is already in 亿元.
 * `redflag` is the 红旗 column the worker adds from redflags/index.json: the flag count as text, '' when the code is not listed. */
export type ColumnKind = 'code' | 'text' | 'number' | 'int' | 'percent' | 'yuan' | 'yi' | 'bool' | 'redflag'

/** `definition` is the column's 口径 from the JSON's `definitions`, null when it gives none. */
export type Column = { name: string; kind: ColumnKind; definition: string | null }

export type Threshold = { key: string; label: string }

export type Meta = {
  /** False when there is no JSON beside the CSV: every field below then comes from the CSV or is null. */
  fromJson: boolean
  runAt: string | null
  quoteTime: string | null
  /** The most common 行情日期 in the CSV; null when the column is missing or empty. */
  quoteDate: string | null
  fiscalYear: string | null
  /** null when the JSON gives none; an empty list when it gives an empty object. */
  thresholds: Threshold[] | null
  /** Counted from the CSV. */
  total: number
  passed: number
  /** What the JSON claims when it differs from the CSV count; null when they agree or there is no JSON. */
  mismatch: { total: number | null; passed: number | null } | null
}

export type SortDir = 'asc' | 'desc'
export type Sort = { column: string; dir: SortDir }

export type Query = {
  mode: 'passed' | 'all'
  search: string
  /** '' for every industry. */
  industry: string
  sort: Sort
  page: number
  pageSize: number
}

export type Row = { code: string; passed: boolean; cells: Record<string, string> }

export type IndustryCount = { name: string; count: number }

/** Rows the search finds that the mode or the industry leaves out; each null when that filter is off or there is no search. */
export type HiddenMatches = {
  /** In 仅通过: matches in the chosen industry that did not pass. */
  unpassed: number | null
  /** With an industry chosen: matches of the current mode in other industries. */
  otherIndustries: number | null
}

export type HidivPage = {
  meta: Meta
  /** Table columns in the order the JSON's `columns` gives (else the CSV's), long or per-source ones left to the detail view. */
  columns: Column[]
  /** Industries among rows of the current mode, most rows first. */
  industries: IndustryCount[]
  /** Rows of the current mode before search and industry narrow them. */
  inMode: number
  matched: number
  hidden: HiddenMatches
  page: number
  pageSize: number
  rows: Row[]
  loadMs: number
}

export type DetailField = { name: string; kind: ColumnKind; value: string; definition: string | null }

export type Detail = { status: 'ok'; fields: DetailField[] } | { status: 'gone' }

// ---- 市场与取值 ------------------------------------------------------------------------------

export type Market = 'A' | 'US' | 'FUT' | 'CRYPTO'

/** A value from a closed set, or the text the file had when it is none of them. */
export type Known<T extends string> = { known: true; value: T } | { known: false; raw: string }

// ---- 研究卡片 --------------------------------------------------------------------------------

export type ResearchItem = {
  code: string
  name: string
  updated: string | null
  one_liner: string | null
  file: string
  /** Why `file` will not be opened (outside the research folder, not .md); null when it may be. */
  fileProblem: string | null
}

export type ResearchData = { items: ResearchItem[] }

export type ResearchCard =
  | { status: 'ok'; file: string; markdown: string }
  | { status: 'rejected'; file: string; reason: string }
  | { status: 'missing'; file: string }

// ---- 宏观日历 --------------------------------------------------------------------------------

export type MacroEvent = {
  time_utc: string
  country: string
  title: string
  /** 1 is the most important. */
  importance: number | null
  forecast: string | null
  previous: string | null
  actual: string | null
  source: string | null
}

export type MacroData = { as_of: string; events: MacroEvent[] }

// ---- 宏观仪表盘 ------------------------------------------------------------------------------

export type Trend = 'up' | 'down' | 'flat'
export type MacroSignal = 'expansion' | 'contraction' | 'inverted' | 'normal'
export type TileStatus = 'ok' | 'stale' | 'unavailable'

/** Up to 36 points, oldest first; `v[i]` null is a gap in the line, not a zero. */
export type TileSeries = { t: string[]; v: (number | null)[] }

export type DashTile = {
  key: string
  group: string
  name: string
  value: number | null
  /** '' or null: the value has no unit. */
  unit: string | null
  period: string | null
  prev: number | null
  prev_period: string | null
  trend: Known<Trend> | null
  /** null: the indicator has no signal and is drawn with no signal colour. */
  signal: Known<MacroSignal> | null
  signal_note: string | null
  series: TileSeries | null
  source: string | null
  status: Known<TileStatus>
  status_note: string | null
  /** `extra`'s keys and values as text, in the file's order; empty when there is none. */
  extra: [string, string][]
}

/** `id` is the key under `regions` (US, CN). */
export type DashRegion = { id: string; tiles: DashTile[] }

export type Dashboard = { as_of: string; regions: DashRegion[] }

// ---- 财报红旗 --------------------------------------------------------------------------------

export type RedflagStatus = 'ok' | 'flag' | 'review' | 'na'

export type RedflagsIndexItem = {
  symbol: string
  name: string | null
  market: Known<Market>
  file: string
  /** Why `file` will not be opened (outside the redflags folder, not .json); null when it may be. */
  fileProblem: string | null
  flag_count: number
}

export type RedflagsIndex = { as_of: string | null; items: RedflagsIndexItem[] }

export type RedflagCheck = {
  key: string
  name: string
  /** null when the check could not be computed (usually `na`). */
  value: number | null
  threshold: string | null
  status: Known<RedflagStatus>
  detail: string | null
  periods: string[]
  source: string | null
}

export type Redflags = {
  symbol: string
  name: string | null
  market: Known<Market>
  as_of: string
  fiscal_basis: string | null
  checks: RedflagCheck[]
  flag_count: number
}

/** `none`: redflags/index.json is not there or does not list the symbol. */
export type RedflagsLoad =
  | { status: 'ok'; report: Redflags }
  | { status: 'none' }
  | { status: 'missing'; file: string }
  | { status: 'rejected'; file: string; reason: string }
  | { status: 'invalid'; file: string; field: string | null; message: string }

// ---- 电话会 ----------------------------------------------------------------------------------

export type CallsItem = {
  ticker: string
  period: string
  call_date: string
  /** The human copy's name in the calls folder; the transcript json has the same name with .json. */
  file: string
  generated_at: string | null
  /** Why `file` will not be opened (outside the calls folder, not .md); null when it may be. */
  fileProblem: string | null
  /** The summary's name in the calls folder; null when the index gives none. */
  summary_file: string | null
}

export type CallsData = { items: CallsItem[] }

export type CallSection = 'operator' | 'prepared' | 'qa'
export type CallSourceType = 'official' | 'third_party'

export type CallSegment = { start: number; end: number; text: string; section: Known<CallSection> }

/** A header line of the md the json does not cover; `label` null for a line without one. */
export type CallMetaLine = { label: string | null; value: string }

export type CallTranscript = {
  ticker: string
  period: string
  call_date: string
  source_url: string | null
  duration_sec: number | null
  model: string | null
  generated_at: string | null
  /** From the json's `source_type`, else the md's `来源：` line; null when neither states it. */
  source_type: Known<CallSourceType> | null
  source_label: string | null
  /** Title and uploader joined, from the json. */
  source_title: string | null
  extra: CallMetaLine[]
  /** False when the md is not there: `extra` is then empty and the source type comes only from the json. */
  hasMd: boolean
  segments: CallSegment[]
}

/** A call's summary: its Markdown, none named in the index, named but not there, or refused. */
export type CallSummary =
  | { status: 'ok'; file: string; markdown: string }
  | { status: 'none' }
  | { status: 'missing'; file: string }
  | { status: 'rejected'; file: string; reason: string }

export type CallReply =
  | { status: 'ok'; file: string; transcript: CallTranscript; summary: CallSummary }
  | { status: 'rejected'; file: string; reason: string }
  | { status: 'missing'; file: string }
  | { status: 'invalid'; file: string; field: string | null; message: string }

// ---- 交易日历与实时价 --------------------------------------------------------------------------

/** Why a network read failed, by type: the panel words it, nothing branches on message text. */
export type NetError =
  | { kind: 'timeout'; ms: number }
  | { kind: 'http'; status: number; retryAfterMs: number | null }
  | { kind: 'proxy'; status: number }
  | { kind: 'network'; code: string }
  | { kind: 'parse'; detail: string }

/** One exchange-local day: its close as `HH:MM`, or null when the exchange is shut all day. */
export type DayHours = { close: string } | null

/** What a calendar source has said, keyed by exchange-local `YYYY-MM-DD`; days it has not covered are absent. */
export type TradingDays = Record<string, DayHours>

export type CalendarFeed = { days: TradingDays; fetchedAt: string; source: string }

/** The two fetched calendars; CME equity futures derive from the US one, crypto needs none. null: never fetched and nothing cached. */
export type Calendars = { A: CalendarFeed | null; US: CalendarFeed | null }

export type NetFailure = { source: string; host: string; error: NetError; at: string }

export type MarketsInfo = { calendars: Calendars; failure: NetFailure | null }

export type QuoteRequest = { market: Market; symbol: string }

export type Quote = {
  price: number
  /** When the source says the price was struck; for sources that give no time, when it was fetched. */
  time: string
  timeFromSource: boolean
  source: string
  delayMinutes: number
  /** Why this quote is not from the preferred source (Alpaca failed, 腾讯 stood in); null when it is. */
  fallback: string | null
}

/** Per market: not asked (closed), quotes by symbol with the reason for each asked symbol that has none, or the failure. */
export type MarketQuotes =
  | { state: 'closed' }
  | { state: 'live'; quotes: Record<string, Quote>; missing: Record<string, string> }
  | { state: 'failed'; failure: NetFailure; retryAt: string }

export type QuotesReply = { markets: Partial<Record<Market, MarketQuotes>>; nextMs: number }

/** A company logo as the panel may show it: an image already checked and inlined, none, or still being fetched. */
export type LogoAnswer = { state: 'image'; dataUrl: string } | { state: 'none' } | { state: 'pending' }

// ---- K 线 ------------------------------------------------------------------------------------

/** One period's bars, oldest first, every array as long as `t`. */
export type BarSeries = {
  /** The last bar's period has not ended. */
  last_partial: boolean
  /** `YYYY-MM-DD` of each bar, strictly increasing. */
  t: string[]
  o: number[]
  h: number[]
  l: number[]
  c: number[]
  v: number[]
}

export type BarInterval = 'weekly' | 'daily'

export type Bars = {
  symbol: string
  name: string | null
  market: Known<Market>
  source: string | null
  as_of: string | null
  weekly: BarSeries
  daily: BarSeries
}

export type BarsIndexItem = { symbol: string; name: string | null; market: Known<Market>; file: string; fileProblem: string | null }

export type BarsIndex = { as_of: string | null; items: BarsIndexItem[] }

/** The 涨跌颜色 setting: by market (A 股 red up, the rest green up), or one rule for all. */
export type ColorMode = 'by_market' | 'red_up' | 'green_up'

/** Where shown bars came from: a bars file, or Kraken's public candles (each interval with its fetch time; `failure` is the last failed refetch while older candles stand in). */
export type BarsOrigin = { kind: 'file' } | { kind: 'kraken'; pair: string; fetchedAt: Record<BarInterval, string>; failure: NetFailure | null }

/** `none`: bars/index.json is not there or does not list the symbol, and the symbol is not a coin to fetch. `unavailable`: a coin with no bars file whose candles could not be fetched, and why. */
export type BarsLoad =
  | { status: 'ok'; bars: Bars; origin: BarsOrigin }
  | { status: 'none' }
  | { status: 'unavailable'; reason: string }
  | { status: 'missing'; file: string }
  | { status: 'rejected'; file: string; reason: string }
  | { status: 'invalid'; file: string; field: string | null; message: string }

export type BarsReply = { colors: ColorMode; load: BarsLoad }

import type { HistoryReply } from './history/model'
import type { AlertView } from './alerts/book'
import type { PriceObservation } from './alerts/model'

declare module 'orca' {
  interface PluginRequests {
    /** Each tab's status and data time, for the tab strip. */
    'overview.get': { output: Overview }
    'hidiv.query': { input: Query; output: TabLoad<HidivPage> }
    'hidiv.row': { input: { code: string }; output: Detail }
    'research.get': { output: TabLoad<ResearchData> }
    'research.card': { input: { file: string }; output: ResearchCard }
    'macro.get': { output: TabLoad<MacroData> }
    /** macro/dashboard_latest.json, for the 仪表盘 page of 宏观日历. */
    'macro.dashboard': { output: TabLoad<Dashboard> }
    /** The red-flag checks for `symbol` as redflags/index.json lists it. */
    'redflags.get': { input: { symbol: string }; output: RedflagsLoad }
    'calls.get': { output: TabLoad<CallsData> }
    /** One call's transcript; `file` is the index's .md name, the json beside it is read. */
    'calls.transcript': { input: { file: string }; output: CallReply }
    /** Re-reads one tab's files now, whether or not they changed. */
    'tab.reload': { input: { tab: FileTab }; output: null }
    /** A tab's first rows are in the page's DOM, `ms` after the page started loading; the worker logs it. */
    'panel.firstDraw': { input: { tab: TabId; ms: number; visible: boolean } }
    /** The panel was shown or hidden; the worker checks file fingerprints less often while it is hidden. */
    'panel.visible': { input: { visible: boolean }; output: null }
    /** The cached exchange calendars; a day's first ask starts that day's fetch in the background, then `markets.changed` follows. */
    'markets.get': { output: MarketsInfo }
    /** Prices for the codes on screen, fetched only for markets that are trading now. `nextMs` is when to ask again. */
    'quotes.get': { input: { items: QuoteRequest[] }; output: QuotesReply }
    /** Logos keyed `market:symbol`; `pending` ones are being fetched and `logos.changed` follows. */
    'logos.get': { input: { items: QuoteRequest[] }; output: Record<string, LogoAnswer> }
    /** Names the data files give these codes, keyed `market:SYMBOL`; a code no file names is absent. */
    'names.get': { input: { items: QuoteRequest[] }; output: Record<string, string> }
    /**
     * The bars for `symbol` as bars/index.json lists it, and the 涨跌颜色 setting. Without a bars file, a coin's
     * candles come from Kraken: `market` CRYPTO (自选), or `market` null (研究卡片) with a code like `BTC-USD`.
     */
    'bars.get': { input: { symbol: string; market: Market | null }; output: BarsReply }
    /** The newest 高股息 file and red-flag index compared with the ones before (summaries kept in the plugin's storage). */
    'history.get': { output: HistoryReply }
    /** Whether an Alpaca key is saved; the key itself never comes back. */
    'alpaca.status': { output: { configured: boolean } }
    /** Saves the Alpaca key id and secret to the plugin's secrets. */
    'alpaca.save': { input: { keyId: string; secret: string }; output: { ok: true } | { ok: false; reason: string } }
    'alpaca.clear': { output: null }
    /** The alert list (newest first) and how many are unread. */
    'alerts.get': { output: AlertView }
    'alerts.read': { output: null }
    /** Prices the panel shows against their targets; the worker decides what is a new crossing. */
    'alerts.observe': { input: { seen: PriceObservation[] }; output: null }
  }
  interface PluginPanelEvents {
    /** The calendars were fetched again (or the fetch failed). */
    'markets.changed': { at: string }
    /** Logos that were pending have been fetched (or found missing). */
    'logos.changed': Record<string, never>
    /** Posted after the worker found a tab's files changed and read them again, or the data root setting changed (`tab` null: every tab). */
    'tab.changed': { tab: TabId | null }
    /** A bars file or the 涨跌颜色 setting changed: ask `bars.get` again. */
    'bars.changed': Record<string, never>
    /** redflags/index.json or a file it lists changed: ask `redflags.get` and `hidiv.query` again. */
    'redflags.changed': Record<string, never>
    /** A new run's summary was kept: ask `history.get` again. */
    'history.changed': Record<string, never>
    /** The alert list or what is read changed: ask `alerts.get` again. */
    'alerts.changed': Record<string, never>
  }
}
