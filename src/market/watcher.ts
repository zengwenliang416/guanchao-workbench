// Watching prices while the panel is closed: every minute, for the watchlist items that have a
// target, ask the quote service (which fetches only markets trading now and backs off after a
// failure) and report usable prices to the alert book; the status bar shows the unread count and
// the last fetch. It does nothing while a panel is showing (the panel's own prices count then) or
// when the setting is off. No DOM, no clock of its own: tests drive it.
import type { PriceObservation } from '../alerts/model'
import type { Market, QuoteRequest, QuotesReply } from '../protocol'
import { localName, watchKey, type WatchItem } from '../watch/model'
import { stalledFor } from './quotes'

export const HIDDEN_WATCH_MS = 60_000

export type WatchStatus = { text: string; tooltip: string; tone: 'neutral' | 'accent' | 'warning' }

export type WatcherDeps = {
  enabled(): Promise<boolean>
  panelActive(): boolean
  watchlist(): Promise<WatchItem[]>
  quotes(items: QuoteRequest[], every: number): Promise<QuotesReply>
  observe(seen: PriceObservation[]): Promise<void>
  unread(): Promise<number>
  status(s: WatchStatus): void
  now(): Date
  schedule(fn: () => void, ms: number): () => void
  log(line: string): void
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

export class HiddenWatch {
  private cancel: (() => void) | null = null
  private lastFetch: Date | null = null
  private last: WatchStatus = { text: '观潮', tooltip: '观潮投研工作台', tone: 'neutral' }
  private stopped = false
  private readonly deps: WatcherDeps

  constructor(deps: WatcherDeps) {
    this.deps = deps
  }

  start(): void {
    this.cancel = this.deps.schedule(() => void this.tick(), 0)
  }

  stop(): void {
    this.stopped = true
    this.cancel?.()
  }

  /** The unread count changed: redraw the badge, keeping the last tooltip. */
  async refreshBadge(): Promise<void> {
    const unread = await this.deps.unread()
    this.show({ ...this.last, text: unread > 0 ? `观潮 提醒 ${unread}` : '观潮', tone: this.last.tone === 'warning' ? 'warning' : unread > 0 ? 'accent' : 'neutral' })
  }

  private show(s: WatchStatus): void {
    this.last = s
    this.deps.status(s)
  }

  /** One round; schedules the next. */
  async tick(): Promise<void> {
    try {
      await this.round()
    } catch (error) {
      this.deps.log(`面板关着时盯价这一轮失败：${(error as Error).message}`)
    }
    if (!this.stopped) this.cancel = this.deps.schedule(() => void this.tick(), HIDDEN_WATCH_MS)
  }

  private async round(): Promise<void> {
    const unread = await this.deps.unread()
    const badge = unread > 0 ? `观潮 提醒 ${unread}` : '观潮'
    if (!(await this.deps.enabled())) return this.show({ text: badge, tooltip: '面板关着时不盯价（设置「面板关着时继续盯价」已关）', tone: 'neutral' })
    if (this.deps.panelActive()) return this.show({ text: badge, tooltip: '面板开着：提醒按面板上的实时价判断', tone: unread > 0 ? 'accent' : 'neutral' })
    const watched: { item: WatchItem; name: string; target: number }[] = []
    for (const item of await this.deps.watchlist()) if (item.target !== null) watched.push({ item, name: localName(item.market, item.symbol) ?? item.symbol, target: item.target })
    if (watched.length === 0) return this.show({ text: badge, tooltip: '面板关着：自选里没有设目标价的标的，不取价', tone: 'neutral' })
    const reply = await this.deps.quotes(watched.map((w) => ({ market: w.item.market, symbol: w.item.symbol })), HIDDEN_WATCH_MS)
    const now = this.deps.now()
    const asked = (Object.values(reply.markets) as NonNullable<QuotesReply['markets'][Market]>[]).some((m) => m.state !== 'closed')
    if (asked) this.lastFetch = now
    const seen: PriceObservation[] = watched.map((w) => {
      const m = reply.markets[w.item.market]
      const q = m?.state === 'live' ? (m.quotes[w.item.symbol] ?? null) : null
      return { key: watchKey(w.item), name: w.name, target: w.target, price: q?.price ?? null, quoteTime: q?.time ?? null, usable: q !== null && q.delayMinutes === 0 && stalledFor(q, now) === null, evidence: { tab: 'watch', label: '自选' } }
    })
    await this.deps.observe(seen)
    const after = await this.deps.unread()
    const failed = (Object.values(reply.markets) as NonNullable<QuotesReply['markets'][Market]>[]).some((m) => m.state === 'failed')
    this.show({
      text: after > 0 ? `观潮 提醒 ${after}` : '观潮',
      tooltip: `面板关着：盯 ${watched.length} 个设了目标价的自选，开市时每 60 秒取一次价，休市不取；最后取价 ${this.lastFetch ? clock.format(this.lastFetch) : '还没有'}（北京时间）${failed ? '；有市场取价失败，正在退避' : ''}`,
      tone: failed ? 'warning' : after > 0 ? 'accent' : 'neutral'
    })
  }
}
