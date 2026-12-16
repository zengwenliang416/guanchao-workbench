// When the panel asks for prices: only while the page is visible and at least one market of the
// codes on screen is trading, every `nextMs` the worker answers with. No DOM here, so tests drive
// it with a fake clock and a fake request.
import type { Market, QuoteRequest, QuotesReply } from '../protocol'

/** While nothing on screen is trading, how often the clock is checked again (no request is sent). */
export const CLOSED_RECHECK_MS = 60_000
/** After the worker itself fails to answer, the wait before asking again. */
export const WORKER_RETRY_MS = 30_000

export type PollerDeps = {
  request(items: QuoteRequest[]): Promise<QuotesReply>
  visible(): boolean
  isOpen(market: Market): boolean
  schedule(fn: () => void, ms: number): () => void
  /** A reply to show: from the worker for the open markets, or built here for the closed ones before anything is asked. */
  onReply(reply: QuotesReply): void
  /** The request itself failed (the worker refused or did not answer) for these open markets. */
  onError(error: unknown, markets: Market[]): void
}

export class QuotePoller {
  private items: QuoteRequest[] = []
  private key = ''
  private cancel: (() => void) | null = null
  private generation = 0

  private readonly deps: PollerDeps

  constructor(deps: PollerDeps) {
    this.deps = deps
  }

  /** The codes on screen now; a different set asks at once. */
  setItems(items: QuoteRequest[]): void {
    const key = items.map((i) => `${i.market}:${i.symbol}`).sort().join(',')
    if (key === this.key) return
    this.key = key
    this.items = items
    this.tick()
  }

  /** Asks again now instead of waiting for the next turn (the 重试 button). */
  retryNow(): void {
    this.tick()
  }

  /** The page was shown or hidden. Hidden stops every request until it is shown again. */
  visibilityChanged(): void {
    this.tick()
  }

  stop(): void {
    this.generation++
    this.cancel?.()
    this.cancel = null
  }

  private wait(ms: number): void {
    this.cancel = this.deps.schedule(() => this.tick(), ms)
  }

  private tick(): void {
    this.stop()
    const generation = this.generation
    if (!this.deps.visible() || this.items.length === 0) return
    const markets = [...new Set(this.items.map((i) => i.market))]
    const open = markets.filter((m) => this.deps.isOpen(m))
    const closed = markets.filter((m) => !open.includes(m))
    if (closed.length > 0) this.deps.onReply({ markets: Object.fromEntries(closed.map((m) => [m, { state: 'closed' }])), nextMs: CLOSED_RECHECK_MS })
    if (open.length === 0) {
      this.wait(CLOSED_RECHECK_MS)
      return
    }
    this.deps.request(this.items.filter((i) => open.includes(i.market))).then(
      (reply) => {
        if (generation !== this.generation) return
        this.deps.onReply(reply)
        this.wait(reply.nextMs)
      },
      (error: unknown) => {
        if (generation !== this.generation) return
        this.deps.onError(error, open)
        this.wait(WORKER_RETRY_MS)
      }
    )
  }
}
