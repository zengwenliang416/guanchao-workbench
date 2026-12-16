// The trading plan of the coming days (宏观日历 → 交易周历): each market's sessions grouped by the
// Beijing day they open on, with the A-share lunch break, early closes, holidays, sessions that run
// past Beijing midnight, and the macro events of the same day. Pure, from the cached calendars and
// the local hours table; nothing is fetched.
import type { Calendars, MacroEvent, Market } from '../protocol'
import { addDays, dayHours, localDay, sessionsOf, usDay, weekday, ZONE } from './calendar'
import { CME_EQUITY, covered } from './exchange-hours'

const BJ = 'Asia/Shanghai'
export const PLAN_MARKETS: readonly Market[] = ['A', 'US', 'FUT']

export type PlanSession = { start: Date; end: Date; crossesDay: boolean }

export type PlanRow = {
  market: Market
  /** The exchange's own trade date. */
  tradeDate: string
  /** Empty: the exchange is shut this weekday. */
  sessions: PlanSession[]
  /** Between two sessions of the day (the A-share lunch break). */
  pause: { start: Date; end: Date } | null
  early: boolean
  /** Why the day is special: a holiday or early close name; `节假日休市` when only the calendar says shut. */
  note: string | null
  /** The day is not covered by a fetched calendar or the local table: Monday to Friday assumed. */
  approx: boolean
}

export type PlanDay = { day: string; rows: PlanRow[]; events: MacroEvent[] }

const hmIn = (zone: string, at: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
const isWeekday = (day: string) => weekday(day) !== 0 && weekday(day) !== 6

function closedRow(market: Market, day: string, calendars: Calendars): PlanRow | null {
  if (!isWeekday(day)) return null
  if (market === 'A') {
    const { approx } = dayHours(calendars.A?.days ?? null, day, '15:00')
    return { market, tradeDate: day, sessions: [], pause: null, early: false, note: '节假日休市', approx }
  }
  const us = usDay(calendars, day)
  if (market === 'US') return { market, tradeDate: day, sessions: [], pause: null, early: false, note: us.note ?? '节假日休市', approx: us.approx }
  const cme = covered(CME_EQUITY, day) ? CME_EQUITY.days[day] : undefined
  return { market, tradeDate: day, sessions: [], pause: null, early: false, note: cme?.note ?? us.note ?? '节假日休市', approx: cme ? !cme.confirmed : true }
}

/** `days` Beijing days from `from` (a Beijing `YYYY-MM-DD`), each with its sessions and events. */
export function tradingPlan(calendars: Calendars, from: string, days: number, events: readonly MacroEvent[]): PlanDay[] {
  const out: PlanDay[] = Array.from({ length: days }, (_, i) => ({ day: addDays(from, i), rows: [], events: [] }))
  const at = new Map(out.map((d) => [d.day, d]))
  for (const market of PLAN_MARKETS) {
    for (let i = -2; i <= days + 1; i++) {
      const trade = addDays(from, i)
      const sessions = sessionsOf(market, trade, calendars)
      let row: PlanRow | null
      if (sessions.length === 0) row = closedRow(market, trade, calendars)
      else {
        const endHm = hmIn(ZONE[market], sessions[sessions.length - 1].end)
        const regular = market === 'A' ? '15:00' : market === 'US' ? '16:00' : '17:00'
        row = {
          market,
          tradeDate: trade,
          sessions: sessions.map((s) => ({ start: s.start, end: s.end, crossesDay: localDay(s.start, BJ) !== localDay(new Date(s.end.getTime() - 1), BJ) })),
          pause: sessions.length > 1 ? { start: sessions[0].end, end: sessions[1].start } : null,
          early: endHm !== regular,
          note: sessions[0].note,
          approx: sessions.some((s) => s.approx)
        }
      }
      if (!row) continue
      const bjDay = row.sessions.length > 0 ? localDay(row.sessions[0].start, BJ) : trade
      at.get(bjDay)?.rows.push(row)
    }
  }
  for (const e of events) at.get(localDay(new Date(e.time_utc), BJ))?.events.push(e)
  for (const d of out) d.events.sort((a, b) => a.time_utc.localeCompare(b.time_utc))
  return out
}
