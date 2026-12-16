// The panel's live prices per market: fresh quotes, closed, or failed. A failure keeps the last
// good quote of each code only as a dated historical reference; it is never a live price, so no
// yield, target gap or under-target mark is computed from it. No DOM here, so tests drive it directly.
import type { Market, Quote, QuotesReply } from '../protocol'
import { stalledFor } from './quotes'
import { errorStatus } from './sources'

export type QuoteFailure = { market: Market; reason: string; at: string; retryAt: string | null }

type MarketState = { state: 'closed' } | { state: 'live' } | { state: 'failed'; failure: QuoteFailure }

export type Live =
  | { kind: 'waiting' }
  | { kind: 'closed' }
  /** The market answered without this code; `reason` says why (the source does not carry it, or left it out this time). */
  | { kind: 'none'; reason: string }
  | { kind: 'quote'; quote: Quote }
  /** The market is open but the quote's own time has not moved for `lagMs` beyond its delay: shown, never computed from. */
  | { kind: 'stalled'; quote: Quote; lagMs: number }
  /** The request failed; `quote` is the last good one, shown only with its time. */
  | { kind: 'stale'; quote: Quote; failure: QuoteFailure }
  | { kind: 'failed'; failure: QuoteFailure }

const key = (market: Market, symbol: string) => `${market}:${symbol}`

export class LiveQuotes {
  private readonly markets = new Map<Market, MarketState>()
  private readonly fresh = new Map<string, Quote>()
  private readonly lastGood = new Map<string, Quote>()
  private readonly missing = new Map<string, string>()

  /** The codes on screen changed: nothing is known about the new set yet. Last good quotes stay as references. */
  reset(): void {
    this.markets.clear()
    this.fresh.clear()
    this.missing.clear()
  }

  apply(reply: QuotesReply): void {
    for (const [market, m] of Object.entries(reply.markets) as [Market, NonNullable<QuotesReply['markets'][Market]>][]) {
      for (const k of [...this.fresh.keys()]) if (k.startsWith(`${market}:`)) this.fresh.delete(k)
      for (const k of [...this.missing.keys()]) if (k.startsWith(`${market}:`)) this.missing.delete(k)
      if (m.state === 'closed') this.markets.set(market, { state: 'closed' })
      else if (m.state === 'failed')
        this.markets.set(market, { state: 'failed', failure: { market, reason: `${m.failure.source}（${m.failure.host}）${errorStatus(m.failure.error)}`, at: m.failure.at, retryAt: m.retryAt } })
      else {
        this.markets.set(market, { state: 'live' })
        for (const [symbol, quote] of Object.entries(m.quotes)) {
          this.fresh.set(key(market, symbol), quote)
          this.lastGood.set(key(market, symbol), quote)
        }
        for (const [symbol, reason] of Object.entries(m.missing)) this.missing.set(key(market, symbol), reason)
      }
    }
  }

  /** The request itself was refused (the worker did not answer): every asked market fails now. */
  fail(markets: readonly Market[], reason: string, at: Date): void {
    for (const market of markets) {
      for (const k of [...this.fresh.keys()]) if (k.startsWith(`${market}:`)) this.fresh.delete(k)
      this.markets.set(market, { state: 'failed', failure: { market, reason, at: at.toISOString(), retryAt: null } })
    }
  }

  /** `open`: whether the market trades now, for a code nothing was asked about yet and to judge a quote that stopped moving. */
  of(market: Market, symbol: string, open: boolean, now = new Date()): Live {
    const m = this.markets.get(market)
    if (!m) return open ? { kind: 'waiting' } : { kind: 'closed' }
    if (m.state === 'closed') return { kind: 'closed' }
    if (m.state === 'failed') {
      const last = this.lastGood.get(key(market, symbol))
      return last ? { kind: 'stale', quote: last, failure: m.failure } : { kind: 'failed', failure: m.failure }
    }
    const quote = this.fresh.get(key(market, symbol))
    if (!quote) return { kind: 'none', reason: this.missing.get(key(market, symbol)) ?? '来源没有返回这个代码' }
    const lagMs = open ? stalledFor(quote, now) : null
    return lagMs === null ? { kind: 'quote', quote } : { kind: 'stalled', quote, lagMs }
  }

  failures(): QuoteFailure[] {
    return [...this.markets.values()].flatMap((m) => (m.state === 'failed' ? [m.failure] : []))
  }
}
