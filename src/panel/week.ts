// 宏观日历 → 交易周历: the next 7 or 30 Beijing days, paged, each with every market's sessions in
// Beijing time and the exchange's own time, the lunch break, early closes, holidays, sessions that
// run past midnight, and that day's macro events. Built from the cached calendars and the local
// hours table only.
import { eventTone } from '../macro/model'
import { addDays } from '../market/calendar'
import { CME_EQUITY, NYSE } from '../market/exchange-hours'
import { tradingPlan, type PlanDay, type PlanRow } from '../market/week'
import type { Calendars, MacroEvent } from '../protocol'
import { beijingDay, dayLabel, zoneTimes } from '../shared/time'
import { h, type Child } from './dom'
import { MARKET_SHORT } from './live'
import { clockIn, LOCAL } from './watch'

export type WeekState = { span: 7 | 30; offset: number }

const range = (r: PlanRow, zone: string) => {
  const parts = r.sessions.map((s) => {
    const endDay = dayIn(zone, new Date(s.end.getTime() - 1))
    const startDay = dayIn(zone, s.start)
    return `${clockIn(zone, s.start)}–${endDay !== startDay ? '次日 ' : ''}${clockIn(zone, s.end)}`
  })
  return parts.join(' · ')
}

const dayFmt = new Map<string, Intl.DateTimeFormat>()
function dayIn(zone: string, at: Date): string {
  let f = dayFmt.get(zone)
  if (!f) dayFmt.set(zone, (f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })))
  return f.format(at)
}

function planRow(r: PlanRow): HTMLElement {
  const tags: Child[] = [
    r.sessions.some((s) => s.crossesDay) ? h('span', { class: 'tag' }, '跨日') : null,
    r.early ? h('span', { class: 'tag hot' }, '提前收市') : null,
    r.approx ? h('span', { class: 'tag', title: '没有交易日历或本地时段表覆盖这一天，按周一到周五估算' }, '估算') : null
  ]
  if (r.sessions.length === 0)
    return h('li', { class: 'wk-row shut' }, h('b', {}, MARKET_SHORT[r.market]), h('span', { class: 'wk-bj' }, '休市'), h('span', { class: 'wk-note' }, r.note ?? ''), h('span', { class: 'wk-tags' }, tags))
  const local = LOCAL[r.market]
  return h(
    'li',
    { class: 'wk-row' },
    h('b', {}, MARKET_SHORT[r.market]),
    h('span', { class: 'wk-bj num' }, range(r, 'Asia/Shanghai')),
    r.market === 'A' ? null : h('span', { class: 'wk-local num' }, `${local.label} ${range(r, local.zone)}`),
    r.pause ? h('span', { class: 'wk-local num' }, `午休 ${clockIn('Asia/Shanghai', r.pause.start)}–${clockIn('Asia/Shanghai', r.pause.end)}`) : null,
    r.note ? h('span', { class: 'wk-note' }, r.note) : null,
    h('span', { class: 'wk-tags' }, tags)
  )
}

function eventLine(e: MacroEvent): HTMLElement {
  const t = zoneTimes(new Date(e.time_utc))
  return h('li', { class: `wk-ev ${eventTone(e)}` }, h('span', { class: 'num' }, t.bjTime), h('span', { class: 'dim num' }, `美东 ${t.etTime}`), h('span', { class: 'ev-cc' }, e.country), h('span', {}, e.title))
}

function dayBlock(d: PlanDay, today: string): HTMLElement {
  return h(
    'section',
    { class: 'wk-day' },
    h('h3', { class: 'day-head' }, dayLabel(d.day), d.day === today ? h('span', { class: 'tag hot' }, '今天') : null, h('span', { class: 'num' }, d.day)),
    d.rows.length === 0 ? h('p', { class: 'dim wk-empty' }, '周末，A 股、美股、CME 期货都不交易') : h('ul', { class: 'wk-rows' }, d.rows.map(planRow)),
    d.events.length > 0 ? h('ul', { class: 'wk-evs' }, d.events.map(eventLine)) : null
  )
}

export function weekView(state: WeekState, calendars: Calendars, events: readonly MacroEvent[] | null, set: (next: WeekState) => void, now = new Date()): HTMLElement {
  const today = beijingDay(now)
  const from = addDays(today, state.offset * state.span)
  const days = tradingPlan(calendars, from, state.span, events ?? [])
  const last = days[days.length - 1].day
  const seg = (span: 7 | 30) => h('button', { type: 'button', 'aria-pressed': String(state.span === span), onClick: () => set({ span, offset: 0 }) }, `${span} 天`)
  const aCover = calendars.A ? Object.keys(calendars.A.days).sort() : []
  return h(
    'div',
    { class: 'wk' },
    h(
      'div',
      { class: 'bar' },
      h('div', { class: 'seg', role: 'group', 'aria-label': '范围' }, seg(7), seg(30)),
      h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'icon-btn', disabled: state.offset === 0, onClick: () => set({ ...state, offset: state.offset - 1 }), 'aria-label': '往前翻' }, '‹ 往前'),
      h('span', { class: 'num dim' }, `${from.slice(5)} – ${last.slice(5)}`),
      h('button', { type: 'button', class: 'icon-btn', onClick: () => set({ ...state, offset: state.offset + 1 }), 'aria-label': '往后翻' }, '往后 ›')
    ),
    h(
      'details',
      { class: 'note info wk-basis' },
      h('summary', {}, '时段依据（北京时间在前，交易所当地时间在后；加密货币全天交易，不列出）'),
      h('p', {}, `A 股：深交所交易日历缓存${aCover.length > 0 ? `（${aCover[0]} 至 ${aCover[aCover.length - 1]}）` : '（没有缓存）'}，没覆盖的日子按周一到周五估算。`),
      h('p', {}, `美股：Nasdaq 市场信息缓存，其余日子按本地表（${NYSE.covers.from} 至 ${NYSE.covers.to}）。依据：${NYSE.basis}`),
      h('p', {}, `CME 股指期货（NQ、ES）：单独按本地 CME 时段表（${CME_EQUITY.covers.from} 至 ${CME_EQUITY.covers.to}），美股休市不等于期货休市。依据：${CME_EQUITY.basis}`),
      h('p', {}, '这些表不联网更新；表外的日子标「估算」。')
    ),
    events === null ? h('p', { class: 'note warn' }, '宏观事件没有读到（macro/calendar_latest.json），下面只有交易时段。') : null,
    h('div', { class: 'wk-days' }, days.map((d) => dayBlock(d, today)))
  )
}
