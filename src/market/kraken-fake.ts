// Synthetic answers in the shape of Kraken's public endpoints (AssetPairs, Ticker, OHLC), for the
// tests and the offline screenshots. Made-up prices; nothing here reaches the network.

/** Pairs as Kraken lists them: SOL and DOGE (XDG) have only USD; one EUR pair and one pair no longer trading are left out by the reader. */
const PAIRS: Record<string, { wsname: string; status: string }> = {
  XXBTZUSD: { wsname: 'XBT/USD', status: 'online' },
  XBTUSDT: { wsname: 'XBT/USDT', status: 'online' },
  XETHZUSD: { wsname: 'ETH/USD', status: 'online' },
  ETHUSDT: { wsname: 'ETH/USDT', status: 'online' },
  SOLUSD: { wsname: 'SOL/USD', status: 'online' },
  XDGUSD: { wsname: 'XDG/USD', status: 'online' },
  XXBTZEUR: { wsname: 'XBT/EUR', status: 'online' },
  OLDUSD: { wsname: 'OLD/USD', status: 'cancel_only' }
}

const PRICES: Record<string, number> = { XXBTZUSD: 96880.4, XBTUSDT: 96850.1, XETHZUSD: 3620.5, ETHUSDT: 3619.8, SOLUSD: 212.35, XDGUSD: 0.3871 }

export function fakeAssetPairs(): string {
  const result = Object.fromEntries(Object.entries(PAIRS).map(([key, p]) => [key, { altname: key.replace(/^X(\w{3})Z/, '$1'), wsname: p.wsname, base: p.wsname.split('/')[0], quote: p.wsname.split('/')[1], status: p.status }]))
  return JSON.stringify({ error: [], result })
}

/** The Ticker answer for the pairs in the request's `pair=`; an unknown pair is an error, as Kraken answers. */
export function fakeTicker(url: string): string {
  const asked = new URL(url).searchParams.get('pair')?.split(',') ?? []
  if (asked.some((k) => !(k in PRICES))) return JSON.stringify({ error: ['EQuery:Unknown asset pair'] })
  return JSON.stringify({ error: [], result: Object.fromEntries(asked.map((k) => [k, { a: [String(PRICES[k]), '1', '1.000'], b: [String(PRICES[k]), '1', '1.000'], c: [String(PRICES[k]), '0.01'], o: String(PRICES[k]) }])) })
}

/** `count` bars ending at the period that contains `now`, a smooth made-up walk around the pair's price. */
export function fakeOhlc(url: string, now: Date, count = 300): string {
  const q = new URL(url).searchParams
  const key = q.get('pair') ?? ''
  const minutes = Number(q.get('interval'))
  const step = minutes * 60
  const end = Math.floor(now.getTime() / 1000 / step) * step
  const base = PRICES[key] ?? 100
  const rows = Array.from({ length: count }, (_, i) => {
    const t = end - (count - 1 - i) * step
    const mid = base * (1 + 0.18 * Math.sin(i / 23) + 0.06 * Math.sin(i / 5) - 0.12 * (1 - i / count))
    const open = mid * (1 + 0.012 * Math.sin(i * 1.7))
    const close = mid * (1 + 0.012 * Math.cos(i * 1.3))
    const high = Math.max(open, close) * (1 + 1 / 70)
    const low = Math.min(open, close) * (1 - 1 / 70)
    const f = (n: number) => n.toFixed(base < 1 ? 5 : 1)
    return [t, f(open), f(high), f(low), f(close), f(mid), (1000 + 400 * Math.abs(Math.sin(i / 3))).toFixed(8), 900 + i]
  })
  return JSON.stringify({ error: [], result: { [key]: rows, last: end } })
}

/** Which Kraken endpoint a URL is, for fakes that answer each one. */
export function krakenEndpoint(url: string): 'pairs' | 'ticker' | 'ohlc' | null {
  const path = new URL(url).pathname
  return path === '/0/public/AssetPairs' ? 'pairs' : path === '/0/public/Ticker' ? 'ticker' : path === '/0/public/OHLC' ? 'ohlc' : null
}
