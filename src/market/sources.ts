// Every network source the plugin reads, in one place: address, what it covers, how late its
// prices are, and whether it goes direct or through the system proxy. Requests carry only the
// codes being quoted; none of them needs a key, and none of them can trade or reach an account.

import type { NetError } from '../protocol'

/** `direct`: never through a proxy (hosts inside mainland China). `system-proxy`: through the system proxy when one is set. */
export type Route = 'direct' | 'system-proxy'

/** How late a source's prices are. `realtime` sources still show their quote time. */
export type Delay = { kind: 'realtime' } | { kind: 'delayed'; minutes: number }

export type SourceId = 'szse' | 'nasdaq' | 'tencent' | 'sina' | 'kraken' | 'fmp' | 'alpaca'

export type Source = {
  id: SourceId
  /** Shown beside prices and in errors. */
  label: string
  host: string
  route: Route
  /** Headers every request to this source sends; none of them says anything about this machine. */
  headers: Record<string, string>
  timeoutMs: number
}

/** The person's Alpaca key, kept only in the plugin's secrets; it goes out as the two auth headers and nowhere else. */
export type AlpacaKey = { id: string; secret: string }

export const alpacaHeaders = (key: AlpacaKey): Record<string, string> => ({ 'APCA-API-KEY-ID': key.id, 'APCA-API-SECRET-KEY': key.secret })

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

export const SOURCES: Record<SourceId, Source> = {
  /**
   * 深交所交易日历, one month per request: `jybz` is 1 on a trading day. The Shanghai and Shenzhen
   * exchanges share one holiday schedule. Published for the current year; next year's appears after
   * the State Council announces its holidays (usually in November or December).
   */
  szse: { id: 'szse', label: '深交所交易日历', host: 'www.szse.cn', route: 'direct', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
  /**
   * Nasdaq market info: today's NYSE/Nasdaq session in US Eastern time (an early close shows as an
   * earlier close), the previous and the next trading day. Each fetch covers those three days; the
   * plugin keeps what earlier fetches learned.
   */
  nasdaq: { id: 'nasdaq', label: 'Nasdaq 市场信息', host: 'api.nasdaq.com', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
  /** 腾讯行情 qt.gtimg.cn: A shares (sh/sz/bj) and US stocks (us), many codes per request. GBK text; only the ASCII fields are read. */
  tencent: { id: 'tencent', label: '腾讯行情', host: 'qt.gtimg.cn', route: 'direct', headers: { 'user-agent': UA }, timeoutMs: 6000 },
  /** 新浪外盘期货 hq.sinajs.cn `hf_ES` / `hf_NQ`: CME E-mini S&P 500 and Nasdaq 100. Refuses requests without a Sina referer. */
  sina: { id: 'sina', label: '新浪期货', host: 'hq.sinajs.cn', route: 'direct', headers: { 'user-agent': UA, referer: 'https://finance.sina.com.cn/' }, timeoutMs: 6000 },
  /**
   * Kraken public market data, no key: the pair table `/0/public/AssetPairs` (which coins it has against USD
   * and USDT), the ticker `/0/public/Ticker` (last trade; no quote time, so the fetch time stands in) and
   * daily and weekly candles `/0/public/OHLC`. Requests carry only pair codes and the interval.
   */
  kraken: { id: 'kraken', label: 'Kraken', host: 'api.kraken.com', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
  /**
   * Financial Modeling Prep company logos, `/image-stock/<symbol>.png`, free and without a key: US
   * tickers (`ZEXA`), A shares with a Yahoo-style suffix (`900001.SS`, `009001.SZ`) and major coins
   * (`BTCUSD`). An unknown symbol answers 404. No futures. The symbol is the only thing sent.
   */
  /**
   * Alpaca Market Data, latest trades `/v2/stocks/trades/latest?symbols=…&feed=iex`: US stocks in real
   * time from the IEX exchange alone (the free Basic plan; 200 requests a minute). Needs the person's
   * key id and secret, sent only as the APCA-API-KEY-ID / APCA-API-SECRET-KEY headers; the request
   * carries only the tickers. Without a key, or when it fails, US prices come from 腾讯 15 minutes late.
   */
  alpaca: { id: 'alpaca', label: 'Alpaca IEX 实时（单一交易所）', host: 'data.alpaca.markets', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
  fmp: { id: 'fmp', label: 'FMP 公司标志', host: 'financialmodelingprep.com', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'image/png,image/jpeg,image/webp' }, timeoutMs: 8000 }
}

export const DELAY: Record<'tencent-a' | 'tencent-us' | 'sina' | 'kraken' | 'alpaca', Delay> = {
  alpaca: { kind: 'realtime' },
  'tencent-a': { kind: 'realtime' },
  'tencent-us': { kind: 'delayed', minutes: 15 },
  sina: { kind: 'realtime' },
  kraken: { kind: 'realtime' }
}

export const urls = {
  szseMonth: (month: string) => `https://${SOURCES.szse.host}/api/report/exchange/onepersistenthour/monthList?month=${month}`,
  nasdaqMarketInfo: () => `https://${SOURCES.nasdaq.host}/api/market-info`,
  tencent: (codes: readonly string[]) => `https://${SOURCES.tencent.host}/q=${codes.join(',')}`,
  sina: (codes: readonly string[]) => `https://${SOURCES.sina.host}/list=${codes.join(',')}`,
  kraken: (pairs: readonly string[]) => `https://${SOURCES.kraken.host}/0/public/Ticker?pair=${pairs.join(',')}`,
  krakenPairs: () => `https://${SOURCES.kraken.host}/0/public/AssetPairs`,
  krakenOhlc: (pair: string, minutes: number) => `https://${SOURCES.kraken.host}/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${minutes}`,
  alpaca: (symbols: readonly string[]) => `https://${SOURCES.alpaca.host}/v2/stocks/trades/latest?symbols=${encodeURIComponent(symbols.join(','))}&feed=iex`,
  fmpLogo: (symbol: string) => `https://${SOURCES.fmp.host}/image-stock/${encodeURIComponent(symbol)}.png`
}

const NETWORK_CODE_ZH: Record<string, string> = {
  ENOTFOUND: '域名解析失败',
  EAI_AGAIN: '域名解析暂时失败',
  ECONNREFUSED: '连接被拒绝',
  ECONNRESET: '连接被重置',
  ETIMEDOUT: '连接超时',
  EHOSTUNREACH: '主机不可达',
  ENETUNREACH: '网络不可达',
  OFFLINE: '离线',
  CERT_HAS_EXPIRED: '证书过期',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: '证书无法验证'
}

/** A failure in words, by its type. */
export function errorStatus(error: NetError): string {
  switch (error.kind) {
    case 'timeout':
      return `超时（${error.ms} ms）`
    case 'http':
      return error.status === 429 ? '被限流（HTTP 429）' : `HTTP ${error.status}`
    case 'proxy':
      return `代理拒绝连接（${error.status}）`
    case 'network':
      return `连不上（${NETWORK_CODE_ZH[error.code] ?? '其他网络错误'}）`
    case 'parse':
      return `返回内容解析失败（${error.detail}）`
  }
}
