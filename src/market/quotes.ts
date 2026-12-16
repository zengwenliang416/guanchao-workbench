// Which source quotes a code, the request codes it takes, and reading the answers. Every answer
// is checked here, where it enters: a price that is not a positive finite number, or a time that
// does not parse, drops that code (counted for the log) instead of reaching the panel.
import type { Market, Quote } from '../protocol'
import { ParseError, ZONE, zonedInstant } from './calendar'
import { BUILTIN_PAIRS, cryptoCode, resolvePair, type PairTable } from './crypto'
import { DELAY, SOURCES, type Delay, type SourceId } from './sources'

/** How one market's codes are asked for: which source, each display symbol's code there, and why each other symbol is not asked. */
export type Plan = { source: SourceId; delay: Delay; codes: Map<string, string>; missing: Map<string, string> }

/** 6xxxxx Shanghai, 0/3xxxxx Shenzhen, 4/8/92xxxx Beijing. */
export function aCode(symbol: string): string | null {
  const m = /^(?:(sh|sz|bj)\.?)?(\d{6})(?:\.(SH|SZ|BJ|SS))?$/i.exec(symbol.trim())
  if (!m) return null
  const digits = m[2]
  const exchange = (m[1] ?? m[3] ?? '').toLowerCase().replace('ss', 'sh')
  if (exchange) return `${exchange}${digits}`
  if (/^(6|9)/.test(digits) && !digits.startsWith('92')) return `sh${digits}`
  if (/^(0|2|3)/.test(digits)) return `sz${digits}`
  if (/^(4|8|92)/.test(digits)) return `bj${digits}`
  return null
}

/** CME contracts the Sina feed carries (checked against the live feed: MES and MNQ come back empty). */
const SINA_FUTURES: Record<string, string> = { ES: 'hf_ES', NQ: 'hf_NQ' }
/** The source code for a display symbol, or null when no source here carries it (the panel then shows 无实时价). Crypto goes through Kraken's pair table (`resolvePair`). */
export function sourceCode(market: Exclude<Market, 'CRYPTO'>, symbol: string): string | null {
  const s = symbol.trim().toUpperCase()
  switch (market) {
    case 'A':
      return aCode(symbol)
    case 'US':
      return /^[A-Z][A-Z0-9]{0,5}$/.test(s) ? `us${s}` : null
    case 'FUT':
      return SINA_FUTURES[/^([A-Z]+)(?:=F|\d!)?$/.exec(s)?.[1] ?? ''] ?? null
  }
}

const FUT_NAMES: Record<string, string> = { NQ: 'E-mini 纳斯达克 100', ES: 'E-mini 标普 500' }

/** What a request for `symbol` gets: the source's code, what that quote actually is, and what the request asked for that it is not. */
export type QuoteSpec = { sourceCode: string | null; source: string; instrument: string; gaps: string[] }

/** `alpaca`: whether US stocks go to Alpaca IEX first (a key is saved). */
export function quoteSpec(market: Market, symbol: string, alpaca = false): QuoteSpec {
  const s = symbol.trim().toUpperCase()
  const code = market === 'CRYPTO' ? null : sourceCode(market, symbol)
  const { source, delay } = SOURCE_OF[market]
  const label = SOURCES[source].label
  const timing = delay.kind === 'delayed' ? `延迟约 ${delay.minutes} 分钟` : '来源称实时'
  switch (market) {
    case 'A':
      return code ? { sourceCode: code, source: label, instrument: `${code} 人民币，${timing}`, gaps: [] } : { sourceCode: null, source: label, instrument: '没有对应品种', gaps: ['不是能识别的 A 股代码'] }
    case 'US':
      if (!code) return { sourceCode: null, source: label, instrument: '没有对应品种', gaps: ['不是能识别的美股代码'] }
      if (alpaca) return { sourceCode: code.slice(2), source: SOURCES.alpaca.label, instrument: `${code.slice(2)} 美元，IEX 一家交易所的最新成交；Alpaca 失败时改用腾讯 ${code}（延迟约 15 分钟）`, gaps: ['只含 IEX 成交，不是全市场（SIP）价格'] }
      return { sourceCode: code, source: label, instrument: `${code} 美元，${timing}`, gaps: ['不是交易所实时报价（没有配置 Alpaca key）'] }
    case 'FUT': {
      const m = /^([A-Z]+?)(=F|\d!|[FGHJKMNQUVXZ]\d{1,4})?$/.exec(s)
      const root = m?.[1] ?? s
      const month = m?.[2] && !/^(=F|\d!)$/.test(m[2]) ? m[2] : null
      if (code) return { sourceCode: code, source: label, instrument: `${code} CME ${FUT_NAMES[root] ?? root} 连续合约（来源不标到期月），美元，${timing}`, gaps: [] }
      if (month && FUT_NAMES[root]) return { sourceCode: null, source: label, instrument: '没有对应品种', gaps: [`请求的是 ${s} 这个到期月，来源只有连续合约，不拿连续合约顶替`] }
      return { sourceCode: null, source: label, instrument: '没有对应品种', gaps: ['来源只有 NQ、ES 两个 CME 股指期货'] }
    }
    case 'CRYPTO': {
      const c = cryptoCode(s)
      if (!c) return { sourceCode: null, source: label, instrument: '没有对应品种', gaps: ['不是能识别的加密货币代码（可写 SOL、SOL-USD、SOLUSD、SOL-USDT）'] }
      const unit = c.quote === 'USD' ? '美元' : 'USDT'
      return { sourceCode: null, source: label, instrument: `${c.shown}/${c.quote} 现货（${unit}计价），按 Kraken 交易对表找交易对，没有就不取价；来源不给成交时间（用抓取时间）`, gaps: ['无法判断来源时间是否停滞'] }
    }
  }
}

/** While its market is open, a quote whose own time lags the clock by more than its declared delay plus this has stopped moving. */
export const STALL_MS = 5 * 60_000

/** How long the quote's own time has stood still beyond the source's declared delay, or null when it is moving (or the source gives no time). */
export function stalledFor(q: Quote, now: Date): number | null {
  if (!q.timeFromSource) return null
  const lag = now.getTime() - new Date(q.time).getTime() - q.delayMinutes * 60_000
  return lag > STALL_MS ? lag : null
}

const SOURCE_OF: Record<Market, { source: SourceId; delay: Delay }> = {
  A: { source: 'tencent', delay: DELAY['tencent-a'] },
  US: { source: 'tencent', delay: DELAY['tencent-us'] },
  FUT: { source: 'sina', delay: DELAY.sina },
  CRYPTO: { source: 'kraken', delay: DELAY.kraken }
}

/** `pairs`: Kraken's pair table for crypto; the built-in BTC/ETH pairs when none has been fetched. */
export function planFor(market: Market, symbols: readonly string[], pairs: PairTable = BUILTIN_PAIRS): Plan {
  const codes = new Map<string, string>()
  const missing = new Map<string, string>()
  for (const symbol of symbols) {
    if (market === 'CRYPTO') {
      const r = resolvePair(pairs, symbol)
      if (r.ok) codes.set(symbol, r.key)
      else missing.set(symbol, r.reason)
      continue
    }
    const code = sourceCode(market, symbol)
    if (code) codes.set(symbol, code)
    else missing.set(symbol, quoteSpec(market, symbol).gaps[0] ?? '来源没有这个代码')
  }
  return { ...SOURCE_OF[market], codes, missing }
}

/** Prices by source code, and how many codes the answer had that did not pass the checks. */
export type Parsed = { prices: Map<string, { price: number; time: string | null }>; dropped: number }

const finitePositive = (text: string | undefined): number | null => {
  const n = Number(text)
  return text !== undefined && text.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null
}

/** 腾讯 `v_sh900001="1~名称~900001~30.50~…~20261208161448~…";` — field 3 is the price, field 30 the time (Beijing for A, US Eastern for US). */
export function parseTencent(text: string): Parsed {
  const prices: Parsed['prices'] = new Map()
  let dropped = 0
  const lines = [...text.matchAll(/v_([a-zA-Z]{2}[\w.]+)="([^"]*)"/g)]
  if (lines.length === 0 && !/v_\w+=/.test(text)) throw new ParseError('不是腾讯行情格式')
  for (const [, code, body] of lines) {
    const f = body.split('~')
    if (f.length < 31) {
      dropped++
      continue
    }
    const price = finitePositive(f[3])
    const time = tencentTime(code, f[30])
    if (price === null || time === null) dropped++
    else prices.set(code, { price, time })
  }
  return { prices, dropped }
}

function tencentTime(code: string, raw: string): string | null {
  const a = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(raw)
  if (a && !code.startsWith('us')) return `${a[1]}-${a[2]}-${a[3]}T${a[4]}:${a[5]}:${a[6]}+08:00`
  const us = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(raw)
  if (us && code.startsWith('us')) return zonedInstant(us[1], us[2], ZONE.US).toISOString()
  return null
}

/** 新浪 `var hq_str_hf_ES="7258.342,,…,19:33:48,…,2026-12-08,名称,0";` — field 0 the price, 6 the time and 12 the date, both Beijing. Empty strings are codes Sina does not carry. */
export function parseSina(text: string): Parsed {
  const prices: Parsed['prices'] = new Map()
  let dropped = 0
  const lines = [...text.matchAll(/hq_str_(\w+)="([^"]*)"/g)]
  if (lines.length === 0) throw new ParseError('不是新浪行情格式')
  for (const [, code, body] of lines) {
    if (body === '') continue
    const f = body.split(',')
    const price = finitePositive(f[0])
    const ok = /^\d{2}:\d{2}:\d{2}$/.test(f[6] ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(f[12] ?? '')
    if (price === null || !ok) dropped++
    else prices.set(code, { price, time: `${f[12]}T${f[6]}+08:00` })
  }
  return { prices, dropped }
}

/** Kraken `{ error: [], result: { XXBTZUSD: { c: ['47793.4', '0.11'] } } }`: `c[0]` is the last trade, keyed by the pair key the request named. */
export function parseKraken(text: string): Parsed {
  const body = JSON.parse(text) as { error?: unknown; result?: Record<string, { c?: unknown } | null> }
  if (!Array.isArray(body?.error)) throw new ParseError('缺少 error 数组')
  if (body.error.length > 0) throw new ParseError(`Kraken 报错：${String(body.error[0]).slice(0, 60)}`)
  if (!body.result || typeof body.result !== 'object') throw new ParseError('缺少 result')
  const prices: Parsed['prices'] = new Map()
  let dropped = 0
  for (const [key, entry] of Object.entries(body.result)) {
    const price = entry && Array.isArray(entry.c) ? finitePositive(String(entry.c[0])) : null
    if (price === null) dropped++
    else prices.set(key, { price, time: null })
  }
  return { prices, dropped }
}

/** Alpaca `{ trades: { ZEXB: { p: 214.5, t: '2022-08-17T09:50:43.361102308Z', … } } }`: the last IEX trade, keyed by ticker. */
export function parseAlpaca(text: string): Parsed {
  const body = JSON.parse(text) as { trades?: Record<string, { p?: unknown; t?: unknown }> }
  if (!body || typeof body.trades !== 'object' || body.trades === null) throw new ParseError('缺少 trades')
  const prices: Parsed['prices'] = new Map()
  let dropped = 0
  for (const [symbol, trade] of Object.entries(body.trades)) {
    const price = typeof trade?.p === 'number' && Number.isFinite(trade.p) && trade.p > 0 ? trade.p : null
    const at = typeof trade?.t === 'string' ? Date.parse(trade.t.replace(/(\.\d{3})\d+/, '$1')) : NaN
    if (price === null || !Number.isFinite(at)) dropped++
    else prices.set(symbol, { price, time: new Date(at).toISOString() })
  }
  return { prices, dropped }
}

/** The Alpaca plan for US symbols: the ticker itself is the code. */
export function alpacaPlan(symbols: readonly string[]): Plan {
  const codes = new Map<string, string>()
  const missing = new Map<string, string>()
  for (const symbol of symbols) {
    const s = symbol.trim().toUpperCase()
    if (/^[A-Z][A-Z0-9]{0,5}(\.[A-Z])?$/.test(s)) codes.set(symbol, s)
    else missing.set(symbol, '不是能识别的美股代码')
  }
  return { source: 'alpaca', delay: DELAY.alpaca, codes, missing }
}

export const PARSERS: Record<SourceId, ((text: string) => Parsed) | null> = { tencent: parseTencent, sina: parseSina, kraken: parseKraken, alpaca: parseAlpaca, szse: null, nasdaq: null, fmp: null }

/** The answer's bytes as text: Tencent and Sina answer in GBK, whose non-ASCII parts (names) are never read. */
export function bodyText(source: SourceId, body: Buffer): string {
  return source === 'tencent' || source === 'sina' ? body.toString('latin1') : body.toString('utf8')
}

/** Display symbol → quote, for the symbols the plan asked for and the answer carried. */
export function quotesFrom(plan: Plan, parsed: Parsed, fetchedAt: Date): Record<string, Quote> {
  const out: Record<string, Quote> = {}
  for (const [symbol, code] of plan.codes) {
    const p = parsed.prices.get(code)
    if (!p) continue
    out[symbol] = {
      price: p.price,
      time: p.time ?? fetchedAt.toISOString(),
      timeFromSource: p.time !== null,
      source: SOURCES[plan.source].label,
      delayMinutes: plan.delay.kind === 'delayed' ? plan.delay.minutes : 0,
      fallback: null
    }
  }
  return out
}

/** Why each asked symbol has no quote: the plan's reasons, and `来源这次没有返回这个代码` for a code the answer left out. */
export function missingFrom(plan: Plan, quotes: Record<string, Quote>): Record<string, string> {
  const out: Record<string, string> = Object.fromEntries(plan.missing)
  for (const symbol of plan.codes.keys()) if (!quotes[symbol]) out[symbol] = '来源这次没有返回这个代码'
  return out
}

// ---- what a live price changes --------------------------------------------------------------

/** Trailing dividend per share over the live price; null without a dividend. */
export function liveYield(price: number, dividendPerShare: number | null): number | null {
  return dividendPerShare !== null && dividendPerShare >= 0 ? dividendPerShare / price : null
}
