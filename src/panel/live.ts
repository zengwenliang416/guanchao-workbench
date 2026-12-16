// What the panel knows about markets: the cached exchange calendars, the latest prices for the
// codes on screen, and how both are drawn (the market bar, the banners, a price cell). This module
// owns that state; panel.ts feeds it and tabs read it when they draw.
import { isTradingDayOf, localDay, marketStatus, type MarketStatus } from '../market/calendar'
import { LiveQuotes, type Live, type QuoteFailure } from '../market/livestate'
import { liveYield } from '../market/quotes'
import { errorStatus } from '../market/sources'
import type { Calendars, Market, MarketsInfo, NetFailure, Quote, QuotesReply } from '../protocol'
import { isStale } from '../shared/time'
import { h, type Child } from './dom'

export type { Live } from '../market/livestate'

let info: MarketsInfo | null = null
const quotes = new LiveQuotes()
let retry: () => void = () => {}
let othersOpen = false

const NO_CALENDARS: Calendars = { A: null, US: null }

export function calendars(): Calendars {
  return info?.calendars ?? NO_CALENDARS
}

export function setMarketsInfo(next: MarketsInfo): void {
  info = next
}

export function applyQuotes(reply: QuotesReply): void {
  quotes.apply(reply)
}

export function quotesFailed(markets: readonly Market[], reason: string, at = new Date()): void {
  quotes.fail(markets, reason, at)
}

/** The codes on screen changed: forget which markets answered; last good quotes stay as dated references. */
export function resetQuotes(): void {
  quotes.reset()
}

/** What the 重试 button in the market bar does. */
export function setRetry(fn: () => void): void {
  retry = fn
}

export const MARKET_NAME: Record<Market, string> = { A: 'A 股', US: '美股', FUT: 'CME 股指期货', CRYPTO: '加密货币' }
export const MARKET_SHORT: Record<Market, string> = { A: 'A 股', US: '美股', FUT: '期货', CRYPTO: '加密' }

/** The markets among `markets` on whose trading days `asOf` is more than two days old. */
export function staleBy(asOf: string | null, markets: readonly Market[], now = new Date()): Market[] {
  return markets.filter((m) => isStale(asOf, now, (day) => isTradingDayOf(m, calendars(), day)))
}

/** `按美股、A 股交易日` for the tooltip and the label of 数据过期. */
export function staleWhy(by: readonly Market[]): string {
  return `距数据时间已超过 2 个交易日（按${by.map((m) => MARKET_SHORT[m]).join('、')}${by.length === 1 && by[0] === 'CRYPTO' ? '，按工作日计' : '交易日'}；没有日历时按周一到周五估算）`
}

export function status(market: Market, now = new Date()): MarketStatus {
  return marketStatus(market, calendars(), now)
}

// ---- drawing -------------------------------------------------------------------------------

const STATE_NAME = { open: '交易中', break: '午间休市', closed: '休市', holiday: '节假日休市' } as const
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const bjTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const bjSeconds = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** `今天 21:30`, `明天 09:30` or `12-14 周一 09:30`, Beijing time. */
export function whenLabel(at: Date, now = new Date()): string {
  const day = localDay(at, 'Asia/Shanghai')
  const today = localDay(now, 'Asia/Shanghai')
  const tomorrow = localDay(new Date(now.getTime() + 86_400_000), 'Asia/Shanghai')
  const prefix = day === today ? '今天' : day === tomorrow ? '明天' : `${day.slice(5)} ${WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]}`
  return `${prefix} ${bjTime.format(at)}`
}

function marketChip(market: Market, now: Date): HTMLElement {
  const s = status(market, now)
  const detail =
    market === 'CRYPTO' ? '全天交易'
    : s.state === 'open' ? (s.closesAt ? `${whenLabel(s.closesAt, now)} 收盘` : '')
    : s.nextOpen ? `下次开盘 ${whenLabel(s.nextOpen, now)}`
    : ''
  return h(
    'span',
    { class: `mk ${s.state}`, title: s.approx ? '这一段没有交易日历，按周一到周五估算' : '' },
    h('i', { class: 'mk-dot' }),
    h('b', {}, MARKET_NAME[market]),
    h('span', {}, STATE_NAME[s.state]),
    detail ? h('span', { class: 'mk-sub num' }, detail) : null,
    s.approx ? h('span', { class: 'mk-sub' }, '（估算日历）') : null
  )
}

function calendarFailure(f: NetFailure): string {
  return `${f.source}（${f.host}）${errorStatus(f.error)}`
}

const clockOf = (iso: string) => bjSeconds.format(new Date(iso))

/** Markets that failed the same way at the same second, said once. */
function groupFailures(failed: readonly QuoteFailure[]): { markets: Market[]; reason: string; at: string }[] {
  const groups = new Map<string, { markets: Market[]; reason: string; at: string }>()
  for (const f of failed) {
    const key = `${clockOf(f.at)}|${f.reason}`
    const g = groups.get(key) ?? { markets: [], reason: f.reason, at: f.at }
    g.markets.push(f.market)
    groups.set(key, g)
  }
  const order: Market[] = ['A', 'US', 'FUT', 'CRYPTO']
  return [...groups.values()].map((g) => ({ ...g, markets: [...g.markets].sort((a, b) => order.indexOf(a) - order.indexOf(b)) }))
}

/** The bar under the tab strip: the markets this page shows first, the others folded; then what failed, each with its time and a retry. Times are Beijing time. */
export function marketBar(focus: readonly Market[], now = new Date()): HTMLElement {
  const missing = (['A', 'US'] as const).filter((k) => info !== null && calendars()[k] === null)
  const all: Market[] = ['A', 'US', 'FUT', 'CRYPTO']
  const shown = focus.length > 0 ? all.filter((m) => focus.includes(m)) : all
  const others = all.filter((m) => !shown.includes(m))
  const failed: QuoteFailure[] = quotes.failures()
  const fold =
    others.length > 0
      ? h(
          'details',
          { class: 'mk-more', open: othersOpen, onToggle: (e: Event) => (othersOpen = (e.currentTarget as HTMLDetailsElement).open) },
          h('summary', {}, `其他市场 ${others.length} 个`),
          h('div', { class: 'mk-row' }, others.map((m) => marketChip(m, now)))
        )
      : null
  return h(
    'div',
    { class: 'markets' },
    h('div', { class: 'mk-row' }, shown.map((m) => marketChip(m, now)), h('span', { class: 'mk-sub' }, '北京时间')),
    fold,
    missing.length > 0 ? h('div', { class: 'note warn' }, `交易日历不可用，按工作日估算（${missing.map((k) => (k === 'A' ? 'A 股' : '美股和 CME')).join('、')}）`) : null,
    info?.failure ? h('div', { class: 'note bad' }, `交易日历联网失败：${calendarFailure(info.failure)}`) : null,
    failed.length > 0
      ? h(
          'div',
          { class: 'note bad live-fail', role: 'status' },
          h(
            'span',
            {},
            '实时价已失效：',
            groupFailures(failed).map((g, i) => [i > 0 ? '；' : '', `${g.markets.map((m) => MARKET_SHORT[m]).join('、')} ${clockOf(g.at)} ${g.reason}`]),
            '。旧价只作带时间的参考，实时股息率、目标差和触达标识暂停。'
          ),
          h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => retry() }, '重试')
        )
      : null
  )
}

// ---- prices --------------------------------------------------------------------------------

export function liveOf(market: Market, symbol: string, now = new Date()): Live {
  return quotes.of(market, symbol, status(market, now).state === 'open', now)
}

const lagText = (ms: number) => (ms >= 3600_000 ? `${Math.floor(ms / 3600_000)} 小时` : `${Math.max(1, Math.round(ms / 60_000))} 分钟`)

function stalledTitle(q: Quote, lagMs: number): string {
  return `开市中，但来源的报价时间 ${q.time} 已经 ${lagText(lagMs)}没有更新（已扣除来源延迟），暂停按它计算目标差和触达`
}

function quoteTime(q: Quote, now: Date): string {
  const at = new Date(q.time)
  const sameDay = localDay(at, 'Asia/Shanghai') === localDay(now, 'Asia/Shanghai')
  return sameDay ? bjSeconds.format(at) : `${localDay(at, 'Asia/Shanghai').slice(5)} ${bjTime.format(at)}`
}

export const price = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function staleTitle(q: Quote, f: QuoteFailure): string {
  return `实时价 ${clockOf(f.at)} 获取失败：${f.reason}。这里是 ${q.time} 的旧报价，只作历史参考，不参与计算`
}

/** The 实时价 cell: price, quote time (Beijing) and source, 延迟 when the source is delayed; the old price marked 旧价 after a failure; or why there is none. */
export function liveCell(live: Live, now = new Date()): HTMLElement {
  return h('td', { class: `live${live.kind === 'quote' ? '' : live.kind === 'stale' || live.kind === 'stalled' ? ' stale-quote' : ' empty'}`, 'data-live': 'price', title: liveTitle(live) }, liveContent(live, now))
}

function liveTitle(live: Live): string {
  switch (live.kind) {
    case 'quote': {
      const q = live.quote
      const when = q.timeFromSource ? `报价时间 ${q.time}` : `拉取时间 ${q.time}（来源不给报价时间）`
      return `${q.source}，${when}${q.delayMinutes > 0 ? `，延迟约 ${q.delayMinutes} 分钟` : ''}${q.fallback ? `；${q.fallback}` : ''}`
    }
    case 'stale':
      return staleTitle(live.quote, live.failure)
    case 'stalled':
      return stalledTitle(live.quote, live.lagMs)
    case 'failed':
      return `${clockOf(live.failure.at)} 获取失败：${live.failure.reason}`
    case 'none':
      return `免费公开接口里没有这个代码的实时价：${live.reason}`
    case 'waiting':
    case 'closed':
      return ''
  }
}

function liveContent(live: Live, now: Date): Child {
  switch (live.kind) {
    case 'waiting':
      return '…'
    case 'closed':
      return '休市'
    case 'failed':
      return [h('span', { class: 'live-price' }, '获取失败'), h('span', { class: 'live-sub num' }, clockOf(live.failure.at))]
    case 'none':
      return '无实时价'
    case 'stale':
      return [h('span', { class: 'live-price num' }, price.format(live.quote.price)), h('span', { class: 'live-sub num' }, h('span', { class: 'old' }, '旧价'), quoteTime(live.quote, now))]
    case 'stalled':
      return [h('span', { class: 'live-price num' }, price.format(live.quote.price)), h('span', { class: 'live-sub num' }, h('span', { class: 'old' }, '停滞'), quoteTime(live.quote, now))]
    case 'quote': {
      const q = live.quote
      return [h('span', { class: 'live-price num' }, price.format(q.price)), h('span', { class: 'live-sub num' }, q.delayMinutes > 0 ? h('span', { class: 'delay' }, '延迟') : null, `${quoteTime(q, now)} ${q.source}`)]
    }
  }
}

/** Only a fresh quote gives a yield; a stale or failed one gives none (undefined), a quote without a dividend null. */
export function yieldOf(live: Live, dividendPerShare: number | null): number | null | undefined {
  return live.kind === 'quote' ? liveYield(live.quote.price, dividendPerShare) : undefined
}

/** A ratio cell computed from the live price, or — without one (and 暂停 while prices have failed). */
export function livePctCell(v: number | null | undefined, live: Live, role: string): HTMLElement {
  if (live && (live.kind === 'stale' || live.kind === 'failed' || live.kind === 'stalled')) return h('td', { class: 'live-calc empty', 'data-live': role, title: live.kind === 'stalled' ? '报价时间停滞，暂停按实时价计算' : '实时价失效，暂停按实时价计算' }, '暂停')
  if (v === null || v === undefined) return h('td', { class: 'live-calc empty', 'data-live': role }, '—')
  return h('td', { class: 'live-calc num', 'data-live': role }, `${(v * 100).toFixed(1)}%`)
}

export const LIVE_HINT = '按实时价计算，和文件里的值并排显示，不覆盖文件'

export function liveHead(label: string, sub: string, cls = ''): Child {
  return h('th', { class: `live-head ${cls}`, title: LIVE_HINT }, h('span', { class: 'th' }, h('span', { class: 'lab' }, label), h('span', { class: 'sub' }, sub)))
}

/** The narrow layout's one price cell: a fresh or old quote with its time, else the file's price with the file's time. */
export function compactPrice(live: Live, file: { price: number | null; time: string | null }, now = new Date()): HTMLElement {
  if (live.kind === 'quote' || live.kind === 'stale' || live.kind === 'stalled') return h('td', { class: `n live compact${live.kind === 'quote' ? '' : ' stale-quote'}`, 'data-live': 'compact', title: liveTitle(live) }, liveContent(live, now))
  const note = live.kind === 'failed' ? '获取失败' : live.kind === 'waiting' ? '读取中' : live.kind === 'none' ? '无实时价' : '休市'
  return h(
    'td',
    { class: 'n live compact file', 'data-live': 'compact', title: live.kind === 'failed' ? liveTitle(live) : '' },
    h('span', { class: 'live-price num' }, file.price === null ? '—' : price.format(file.price)),
    h('span', { class: 'live-sub num' }, h('span', { class: 'src-tag' }, '文件价'), file.time ? fileTime(file.time) : '', ` · ${note}`)
  )
}

/** `12-08 16:30` from a file's time text; the text itself when it does not parse. */
export function fileTime(text: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(text)
  return m ? `${m[1]}-${m[2]}${m[3] ? ` ${m[3]}` : ''}` : text
}

/** One line for a card header: the live price with its time and source, or why there is none. */
export function liveSummary(live: Live, now = new Date()): Child {
  switch (live.kind) {
    case 'waiting':
      return h('span', { class: 'dim' }, '实时价读取中…')
    case 'closed':
      return h('span', { class: 'dim' }, '休市，无实时价')
    case 'failed':
      return h('span', { class: 'warn-text' }, `实时价 ${clockOf(live.failure.at)} 获取失败`)
    case 'none':
      return h('span', { class: 'dim' }, '无实时价')
    case 'stalled':
      return h('span', { title: stalledTitle(live.quote, live.lagMs) }, h('span', { class: 'warn-text' }, `报价停滞 ${lagText(live.lagMs)}`), h('span', { class: 'dim' }, ` ${price.format(live.quote.price)}（${quoteTime(live.quote, now)}）`))
    case 'stale':
      return h('span', { title: staleTitle(live.quote, live.failure) }, h('span', { class: 'warn-text' }, '实时价已失效'), h('span', { class: 'dim' }, ` 旧价 ${price.format(live.quote.price)}（${quoteTime(live.quote, now)}）`))
    case 'quote': {
      const q = live.quote
      return h('span', {}, '报价 ', h('b', {}, price.format(q.price)), h('span', { class: 'dim' }, ` ${quoteTime(q, now)} ${q.source}`), q.delayMinutes > 0 ? h('span', { class: 'delay' }, ' 延迟') : null)
    }
  }
}
