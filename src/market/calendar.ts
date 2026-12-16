// Exchange calendars as the worker and the panel both read them: which days trade, each market's
// sessions, whether a market is trading at an instant and when it next opens. Pure, so tests can
// pass any instant. A day the fetched calendar has not covered falls back to Monday to Friday, and
// the answer says so (`approx`).
import type { Calendars, DayHours, Market, TradingDays } from '../protocol'
import { CME_EQUITY, covered, NYSE } from './exchange-hours'

export const ZONE: Record<Market, string> = { A: 'Asia/Shanghai', US: 'America/New_York', FUT: 'America/New_York', CRYPTO: 'UTC' }

// ---- days and zones ------------------------------------------------------------------------

const dayFormats = new Map<string, Intl.DateTimeFormat>()
const partFormats = new Map<string, Intl.DateTimeFormat>()

/** `YYYY-MM-DD` of the instant on `zone`'s calendar. */
export function localDay(at: Date, zone: string): string {
  let f = dayFormats.get(zone)
  if (!f) dayFormats.set(zone, (f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })))
  return f.format(at)
}

function offsetMs(zone: string, at: Date): number {
  let f = partFormats.get(zone)
  if (!f) partFormats.set(zone, (f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })))
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]))
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wall - Math.floor(at.getTime() / 1000) * 1000
}

/** The instant a wall clock in `zone` reads `time` (`HH:MM` or `HH:MM:SS`) on `day`; daylight saving follows the tz database. */
export function zonedInstant(day: string, time: string, zone: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  const [hh, mm, ss = 0] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, hh, mm, ss)
  let t = wall - offsetMs(zone, new Date(wall))
  t = wall - offsetMs(zone, new Date(t))
  return new Date(t)
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function weekday(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay()
}

const isWeekday = (day: string) => weekday(day) !== 0 && weekday(day) !== 6

/** Whether `day` trades and its close, from the calendar when it covers the day, else Monday to Friday with the regular close. */
export function dayHours(days: TradingDays | null, day: string, regularClose: string): { hours: DayHours; approx: boolean } {
  if (days && day in days) return { hours: days[day], approx: false }
  return { hours: isWeekday(day) ? { close: regularClose } : null, approx: true }
}

/** A trading day of the Shanghai and Shenzhen exchanges, by the fetched calendar or else Monday to Friday. */
export function isATradingDay(calendars: Calendars, day: string): boolean {
  return dayHours(calendars.A?.days ?? null, day, A_CLOSE).hours !== null
}

/** A trading day of `market`: A shares by the SZSE calendar, US stocks and CME futures by the US one, crypto Monday to Friday (the research files are a weekday product). */
export function isTradingDayOf(market: Market, calendars: Calendars, day: string): boolean {
  if (market === 'A') return isATradingDay(calendars, day)
  if (market === 'CRYPTO') return isWeekday(day)
  return usDay(calendars, day).hours !== null
}

/** A NYSE day: the fetched calendar when it covers the day, else the local table (exchange-hours.ts), else Monday to Friday estimated. */
export function usDay(calendars: Calendars, day: string): { hours: DayHours; approx: boolean; note: string | null } {
  const days = calendars.US?.days ?? null
  if (days && day in days) return { hours: days[day], approx: false, note: NYSE.days[day]?.note ?? null }
  if (covered(NYSE, day)) {
    const t = NYSE.days[day]
    if (t) return { hours: t.closed ? null : { close: t.close }, approx: false, note: t.note }
    return { hours: isWeekday(day) ? { close: US_CLOSE } : null, approx: false, note: null }
  }
  return { ...dayHours(null, day, US_CLOSE), note: null }
}

// ---- sessions ------------------------------------------------------------------------------

/** `note`: why the day is special (a holiday name, an early close), from the local hours table. */
export type Session = { start: Date; end: Date; approx: boolean; note: string | null }

const A_CLOSE = '15:00'
const US_CLOSE = '16:00'
const US_OPEN = '09:30'
/** CME Globex equity index futures: each trade date runs from 18:00 ET the evening before to 17:00 ET. */
const FUT_OPEN = '18:00'
const FUT_CLOSE = '17:00'
/** On a weekday the NYSE is shut, CME equity futures halt at 13:00 ET; on an NYSE early close, at 13:15 ET. */
const FUT_HOLIDAY_HALT = '13:00'
const FUT_EARLY_HALT = '13:15'

/** Western Easter Sunday (Anonymous Gregorian algorithm), for Good Friday. */
function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Outside the local CME table: NYSE holidays on which CME equity futures are assumed not to trade at all: New Year's Day, Good Friday, Christmas (and the weekdays they are observed on). */
export function cmeFullClose(day: string): boolean {
  const md = day.slice(5)
  if (['12-24', '12-25', '12-26', '12-31', '01-01', '01-02'].includes(md)) return true
  return day === addDays(easter(Number(day.slice(0, 4))), -2)
}

/** The sessions whose trade date is `day` (exchange-local), in order. */
export function sessionsOf(market: Market, day: string, calendars: Calendars): Session[] {
  const zone = ZONE[market]
  const at = (d: string, hm: string) => zonedInstant(d, hm, zone)
  switch (market) {
    case 'A': {
      const { hours, approx } = dayHours(calendars.A?.days ?? null, day, A_CLOSE)
      if (!hours) return []
      return [
        { start: at(day, '09:30'), end: at(day, '11:30'), approx, note: null },
        { start: at(day, '13:00'), end: at(day, hours.close), approx, note: null }
      ]
    }
    case 'US': {
      const { hours, approx, note } = usDay(calendars, day)
      return hours ? [{ start: at(day, US_OPEN), end: at(day, hours.close), approx, note }] : []
    }
    case 'FUT': {
      if (!isWeekday(day)) return []
      if (covered(CME_EQUITY, day)) {
        const t = CME_EQUITY.days[day]
        if (t?.closed) return []
        return [{ start: at(addDays(day, -1), FUT_OPEN), end: at(day, t ? t.halt : FUT_CLOSE), approx: t ? !t.confirmed : false, note: t?.note ?? null }]
      }
      const { hours } = usDay(calendars, day)
      if (!hours && cmeFullClose(day)) return []
      const halt = !hours ? FUT_HOLIDAY_HALT : hours.close === US_CLOSE ? FUT_CLOSE : FUT_EARLY_HALT
      return [{ start: at(addDays(day, -1), FUT_OPEN), end: at(day, halt), approx: true, note: null }]
    }
    case 'CRYPTO':
      return [{ start: at(day, '00:00'), end: at(addDays(day, 1), '00:00'), approx: false, note: null }]
  }
}

// ---- status --------------------------------------------------------------------------------

/** `break`: between two sessions of the same trading day (the A-share lunch break). `holiday`: a weekday the exchange is shut. */
export type MarketState = 'open' | 'break' | 'closed' | 'holiday'

export type MarketStatus = { state: MarketState; nextOpen: Date | null; closesAt: Date | null; approx: boolean }

const LOOK_AHEAD_DAYS = 21

export function marketStatus(market: Market, calendars: Calendars, now: Date): MarketStatus {
  if (market === 'CRYPTO') return { state: 'open', nextOpen: null, closesAt: null, approx: false }
  const today = localDay(now, ZONE[market])
  let approx = false
  for (const day of [today, addDays(today, 1)]) {
    for (const s of sessionsOf(market, day, calendars)) if (s.start <= now && now < s.end) return { state: 'open', nextOpen: null, closesAt: s.end, approx: s.approx }
  }
  let nextOpen: Date | null = null
  for (let i = 0; i <= LOOK_AHEAD_DAYS && !nextOpen; i++) {
    const s = sessionsOf(market, addDays(today, i), calendars).find((x) => x.start > now)
    if (s) {
      nextOpen = s.start
      approx ||= s.approx
    }
  }
  const todays = sessionsOf(market, today, calendars)
  const todayHours = market === 'A' ? dayHours(calendars.A?.days ?? null, today, A_CLOSE) : usDay(calendars, today)
  approx ||= todayHours.approx
  const inBreak = todays.length > 1 && todays[0].end <= now && now < todays[todays.length - 1].start
  const holiday = isWeekday(today) && todayHours.hours === null
  return { state: inBreak ? 'break' : holiday ? 'holiday' : 'closed', nextOpen, closesAt: null, approx }
}

// ---- calendar sources ----------------------------------------------------------------------

export class ParseError extends Error {
  readonly code = 'parse'
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** 深交所 monthList: `{ data: [{ jyrq: 'YYYY-MM-DD', jybz: '1' | '0' }] }`. An empty month (not yet published) gives no days. */
export function parseSzseMonth(text: string): TradingDays {
  const body = JSON.parse(text) as { data?: unknown }
  if (!body || !Array.isArray(body.data)) throw new ParseError('缺少 data 数组')
  const days: TradingDays = {}
  for (const entry of body.data as { jyrq?: unknown; jybz?: unknown }[]) {
    if (typeof entry?.jyrq !== 'string' || !DAY.test(entry.jyrq) || (entry.jybz !== '0' && entry.jybz !== '1')) throw new ParseError('data 里有一项不是 { jyrq, jybz }')
    days[entry.jyrq] = entry.jybz === '1' ? { close: A_CLOSE } : null
  }
  return days
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function nasdaqDate(text: unknown): string {
  const m = typeof text === 'string' ? /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(text) : null
  const month = m ? MONTHS.indexOf(m[1]) : -1
  if (!m || month < 0) throw new ParseError(`日期格式不认识：${String(text).slice(0, 20)}`)
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`
}

/**
 * Nasdaq market-info: the trade date's session, the previous and next trading days. Every day
 * between the previous and the next one other than the trade date (when it is a business day) is shut.
 */
export function parseNasdaqMarketInfo(text: string): TradingDays {
  const body = JSON.parse(text) as { data?: Record<string, unknown> }
  const d = body?.data
  if (!d || typeof d !== 'object') throw new ParseError('缺少 data')
  const trade = typeof d.trade_Date === 'string' ? d.trade_Date.slice(0, 10) : ''
  if (!DAY.test(trade) || typeof d.isBusinessDay !== 'boolean') throw new ParseError('缺少 trade_Date 或 isBusinessDay')
  const prev = nasdaqDate(d.previousTradeDate)
  const next = nasdaqDate(d.nextTradeDate)
  if (!(prev < trade && trade < next) || addDays(prev, 15) < next) throw new ParseError('前后交易日不合理')
  const close = typeof d.closeRaw === 'string' ? /T(\d{2}:\d{2})/.exec(d.closeRaw)?.[1] : undefined
  if (d.isBusinessDay && (!close || d.closeRaw!.toString().slice(0, 10) !== trade)) throw new ParseError('缺少当天收盘时间 closeRaw')
  const days: TradingDays = {}
  for (let day = prev; day <= next; day = addDays(day, 1)) days[day] = null
  days[prev] = { close: US_CLOSE }
  days[next] = { close: US_CLOSE }
  if (d.isBusinessDay) days[trade] = { close: close! }
  return days
}

/** Older days first, newer fetches win; days more than `keepDays` before `today` are dropped. */
export function mergeDays(older: TradingDays | null, newer: TradingDays, today: string, keepDays = 120): TradingDays {
  const from = addDays(today, -keepDays)
  const out: TradingDays = {}
  for (const [day, hours] of Object.entries({ ...older, ...newer })) if (day >= from) out[day] = hours
  return out
}
