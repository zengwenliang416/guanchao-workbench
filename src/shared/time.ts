// Dates as the panel reads them: Beijing calendar days, trading-day staleness, Beijing and US Eastern clock times.

const BEIJING = 'Asia/Shanghai'
const EASTERN = 'America/New_York'

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: BEIJING, year: 'numeric', month: '2-digit', day: '2-digit' })

/** `YYYY-MM-DD` of the instant on Beijing's calendar. */
export function beijingDay(at: Date): string {
  return dayFormat.format(at)
}

/** A time string as an instant; a bare `YYYY-MM-DD` is midnight Beijing time. */
export function parseTime(value: string): Date | null {
  const bare = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+08:00` : value
  const ms = Date.parse(bare)
  return Number.isNaN(ms) ? null : new Date(ms)
}

/** Trading days after the day of `asOf` up to and including today, both on Beijing's calendar, as `isTradingDay` (given a Beijing `YYYY-MM-DD`) counts them. */
export function tradingDaysSince(asOf: Date, now: Date, isTradingDay: (day: string) => boolean): number {
  const from = beijingDay(asOf)
  const to = beijingDay(now)
  let days = 0
  const cursor = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  while (cursor < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1)
    if (isTradingDay(cursor.toISOString().slice(0, 10))) days++
  }
  return days
}

export const STALE_AFTER_TRADING_DAYS = 2

/** More than two trading days have passed since the data's time. */
export function isStale(asOf: string | null, now: Date, isTradingDay: (day: string) => boolean): boolean {
  const at = asOf === null ? null : parseTime(asOf)
  return at !== null && tradingDaysSince(at, now, isTradingDay) > STALE_AFTER_TRADING_DAYS
}

const clock = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const bjClock = clock(BEIJING)
const etClock = clock(EASTERN)
const etName = new Intl.DateTimeFormat('en-US', { timeZone: EASTERN, timeZoneName: 'short' })
const etDay = new Intl.DateTimeFormat('en-CA', { timeZone: EASTERN, year: 'numeric', month: '2-digit', day: '2-digit' })

export type ZoneTimes = { bjDay: string; bjTime: string; etDay: string; etTime: string; etZone: string }

/** One instant on Beijing and US Eastern clocks; the Eastern zone name (EST or EDT) comes from Intl, so daylight saving follows the tz database. */
export function zoneTimes(at: Date): ZoneTimes {
  const zone = etName.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'ET'
  return { bjDay: beijingDay(at), bjTime: bjClock.format(at), etDay: etDay.format(at), etTime: etClock.format(at), etZone: zone }
}

/** `2026-12-08T16:49:24+08:00` reads `2026-12-08 16:49`, the wall time the file states; anything else reads as written. */
export function formatTime(value: string | null): string | null {
  if (value === null) return null
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(value)
  return m ? `${m[1]} ${m[2]}` : value
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** `2026-12-08` reads `12月8日 周二`. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${m}月${d}日 ${WEEKDAYS[weekday]}`
}
