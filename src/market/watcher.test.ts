import { assert, test } from 'orca/testing'
import { AlertBook } from '../alerts/book'
import type { Alert } from '../alerts/model'
import type { Quote, QuoteRequest, QuotesReply } from '../protocol'
import type { WatchItem } from '../watch/model'
import { HIDDEN_WATCH_MS, HiddenWatch, type WatchStatus } from './watcher'

test('panel closed: only watch items with a target are asked, once a minute; a crossing alerts by name and type; nothing is asked while the panel shows or the setting is off', async () => {
  const now = new Date('2026-12-09T02:30:00Z')
  const state = { enabled: true, panel: false, price: 21_700 }
  const asked: QuoteRequest[][] = []
  const timers: { fn: () => void; ms: number }[] = []
  const notified: Alert[][] = []
  const statuses: WatchStatus[] = []
  const store = new Map<string, unknown>()
  const book = new AlertBook({ get: async (k) => store.get(k) ?? null, set: async (k, v) => void store.set(k, v), now: () => now, notify: async (a) => void notified.push(a), changed: () => {}, log: () => {} })
  const list: WatchItem[] = [
    { market: 'FUT', symbol: 'NQ=F', target: 21_600 },
    { market: 'CRYPTO', symbol: 'BTC-USD', target: null },
    { market: 'A', symbol: '900001', target: 28.6 }
  ]
  const quote = (price: number): Quote => ({ price, time: now.toISOString(), timeFromSource: true, source: '新浪期货', delayMinutes: 0, fallback: null })
  const watch = new HiddenWatch({
    enabled: async () => state.enabled,
    panelActive: () => state.panel,
    watchlist: async () => list,
    quotes: async (items, every): Promise<QuotesReply> => {
      asked.push(items)
      assert.equal(every, HIDDEN_WATCH_MS)
      return { markets: { FUT: { state: 'live', quotes: { 'NQ=F': quote(state.price) }, missing: {} }, A: { state: 'closed' } }, nextMs: every }
    },
    observe: (seen) => book.observe(seen),
    unread: async () => (await book.view()).unread,
    status: (s) => void statuses.push(s),
    now: () => now,
    schedule: (fn, ms) => (timers.push({ fn, ms }), () => {}),
    log: () => {}
  })

  await watch.tick()
  assert.deepEqual(asked[0].map((i) => i.symbol), ['NQ=F', '900001'])
  assert.equal(timers.at(-1)?.ms, 60_000)
  state.price = 21_500
  await watch.tick()
  assert.deepEqual(notified.map((a) => a.map((x) => `${x.name}:${x.kind}`)), [['纳指 100 期货:cross']])
  assert.match(statuses.at(-1)?.text ?? '', /提醒 1/)
  assert.match(statuses.at(-1)?.tooltip ?? '', /最后取价 10:30:00/)

  state.panel = true
  await watch.tick()
  state.panel = false
  state.enabled = false
  await watch.tick()
  assert.equal(asked.length, 2)
})
