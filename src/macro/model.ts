// macro/calendar_latest.json, checked once where it is read, and its events by Beijing day.
import type { MacroData, MacroEvent } from '../protocol'
import { parseJson, Reader } from '../shared/check'
import { beijingDay } from '../shared/time'

export function readMacro(file: string, text: string): MacroData {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const events: MacroEvent[] = r.arr(o.events, 'events').map((v, i) => {
    const e = r.obj(v, `events[${i}]`)
    const p = `events[${i}]`
    return {
      time_utc: r.time(e.time_utc, `${p}.time_utc`),
      country: r.str(e.country, `${p}.country`),
      title: r.str(e.title, `${p}.title`),
      importance: r.optInt(e.importance, `${p}.importance`, 0, 10),
      forecast: r.optScalar(e.forecast, `${p}.forecast`),
      previous: r.optScalar(e.previous, `${p}.previous`),
      actual: r.optScalar(e.actual, `${p}.actual`),
      source: r.optStr(e.source, `${p}.source`)
    }
  })
  return { as_of: r.time(o.as_of, 'as_of'), events }
}

export type DayGroup = { day: string; events: MacroEvent[] }

/** Events by Beijing calendar day, days and events in time order. */
export function groupByBeijingDay(events: readonly MacroEvent[]): DayGroup[] {
  const sorted = [...events].sort((a, b) => Date.parse(a.time_utc) - Date.parse(b.time_utc))
  const groups: DayGroup[] = []
  for (const e of sorted) {
    const day = beijingDay(new Date(e.time_utc))
    const last = groups[groups.length - 1]
    if (last?.day === day) last.events.push(e)
    else groups.push({ day, events: [e] })
  }
  return groups
}

/** How an event is drawn: `key` (importance 1, the most important) stands out; every other importance, or none, is drawn plainly. */
export function eventTone(e: Pick<MacroEvent, 'importance'>): 'key' | 'normal' {
  return e.importance === 1 ? 'key' : 'normal'
}
