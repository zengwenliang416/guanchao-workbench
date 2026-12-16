// 宏观日历 tab, in two pages switched at the top: 仪表盘 (the US and China macro tiles, by group,
// each with its latest value, trend and a small line) and 日历 (events grouped by Beijing day, each
// with Beijing and US Eastern times). 仪表盘 opens first.
import { groupTiles, REGION_ZH, sparkline, tileFace, type TileFace } from '../macro/dashboard'
import { eventTone, groupByBeijingDay } from '../macro/model'
import type { Dashboard, DashRegion, DashTile, MacroData, MacroEvent, TabLoad } from '../protocol'
import { dayLabel, zoneTimes } from '../shared/time'
import { h, icon, type Child } from './dom'
import { calendars } from './live'
import { weekView, type WeekState } from './week'
import { failure, failedState, keptBanner, loadingState, pageGuide, problemState, tabHead, timeLine, type Failed, type Shell, type TabView } from './common'

type Load<T> = { state: 'loading' } | { state: 'done'; result: TabLoad<T> } | { state: 'failed'; message: string }

type Page = 'dashboard' | 'calendar' | 'week'
const PAGES: { id: Page; label: string }[] = [
  { id: 'dashboard', label: '仪表盘' },
  { id: 'calendar', label: '日历' },
  { id: 'week', label: '交易周历' }
]

export const DASHBOARD_NOTE = '宏观背景，仅用于情景和风险判断，不作为买卖信号'

// ---- 日历 --------------------------------------------------------------------------------------

function event(e: MacroEvent): HTMLElement {
  const t = zoneTimes(new Date(e.time_utc))
  const tone = eventTone(e)
  const value = (v: string | null, cls: string) => h('span', { class: `ev-v num ${cls}${v === null ? ' empty' : ''}` }, v ?? '—')
  return h(
    'li',
    { class: `ev ${tone}` },
    h('span', { class: 'ev-time num' }, h('b', {}, t.bjTime), h('span', { title: t.etDay !== t.bjDay ? `美东 ${t.etDay}` : '' }, `${t.etTime} ${t.etZone}`, t.etDay < t.bjDay ? '·前日' : '')),
    h('span', { class: 'ev-cc' }, e.country),
    h('span', { class: 'ev-body' }, h('span', { class: 'ev-title' }, e.title), e.source ? h('span', { class: 'ev-src' }, e.source) : null),
    value(e.actual, 'actual'),
    value(e.forecast, ''),
    value(e.previous, '')
  )
}

const columns = () => h('div', { class: 'ev ev-cols', 'aria-hidden': 'true' }, h('span', {}, '北京 / 美东'), h('span', {}, '国家'), h('span', {}, '事件'), h('span', { class: 'ev-v' }, '实际'), h('span', { class: 'ev-v' }, '预期'), h('span', { class: 'ev-v' }, '前值'))

// ---- 仪表盘 ------------------------------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg'
const SPARK_W = 120
const SPARK_H = 28

function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  return el
}

/** The series as a line with gaps where a value is null, and a dot on the last point; no axes. */
function spark(t: DashTile): Element | null {
  if (!t.series || t.series.v.every((v) => v === null)) return null
  const line = sparkline(t.series.v, SPARK_W, SPARK_H)
  const el = svg('svg', { class: 'dt-spark', viewBox: `0 0 ${SPARK_W} ${SPARK_H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${t.series.t[0] ?? ''} 到 ${t.series.t[t.series.t.length - 1] ?? ''} 的走势` })
  for (const d of line.runs) el.append(svg('path', { d, 'vector-effect': 'non-scaling-stroke' }))
  if (line.last) el.append(svg('path', { class: 'dt-dot', d: `M${line.last.x} ${line.last.y} h0`, 'vector-effect': 'non-scaling-stroke' }))
  return el
}

/** The line's time range, and every point as a table that the keyboard and a screen reader can step through. */
function pointsTable(name: string, span: string, series: NonNullable<DashTile['series']>): HTMLElement {
  const drawn = series.v.filter((v) => v !== null).length
  return h(
    'details',
    { class: 'dt-points' },
    h('summary', {}, h('span', { class: 'num' }, span), h('span', { class: 'dim' }, ` · ${series.t.length} 个点${drawn < series.t.length ? `（${series.t.length - drawn} 个缺值）` : ''} · 逐点查看`)),
    h(
      'div',
      { class: 'dt-table-wrap', tabindex: '0', role: 'region', 'aria-label': `${name} 走势逐点，可用方向键滚动` },
      h(
        'table',
        { class: 'dt-table num' },
        h('thead', {}, h('tr', {}, h('th', { class: 'l', scope: 'col' }, '时间'), h('th', { scope: 'col' }, '值'))),
        h('tbody', {}, series.t.map((when, i) => h('tr', {}, h('th', { class: 'l', scope: 'row' }, when), h('td', { class: series.v[i] === null ? 'empty' : '' }, series.v[i] === null ? '缺值' : String(series.v[i])))))
      )
    )
  )
}

function signalTag(face: TileFace): HTMLElement | null {
  const s = face.signal
  if (!s) return null
  return h('p', { class: 'dt-signal' }, h('span', { class: `dt-tag ${s.tone}` }, s.label, s.tone === 'unknown' ? h('i', {}, '未知') : null), s.note ? h('span', { class: 'dt-note' }, s.note) : null)
}

function tileCard(t: DashTile): HTMLElement {
  const face = tileFace(t)
  const span = t.series && t.series.t.length > 0 ? `${t.series.t[0]} – ${t.series.t[t.series.t.length - 1]}` : null
  return h(
    'article',
    { class: `dt${face.signal ? ' has-signal' : ''}${face.hasData ? '' : ' off'}`, 'data-key': t.key },
    h(
      'header',
      { class: 'dt-head' },
      h('span', { class: 'dt-name' }, t.name),
      face.status ? h('span', { class: 'dt-status' }, face.status.label, face.status.unknown ? h('i', {}, '未知') : null) : null,
      face.trend ? h('span', { class: 'dt-trend', title: face.trend.label }, face.trend.arrow, face.trend.unknown ? h('i', {}, face.trend.label) : null) : null
    ),
    h('div', { class: 'dt-value num' }, h('b', {}, face.value), face.unit ? h('span', { class: 'dt-unit' }, face.unit) : null, h('span', { class: 'dt-period' }, face.period)),
    h('div', { class: 'dt-prev num' }, '上期 ', h('b', {}, face.prev), h('span', {}, face.prevPeriod)),
    face.hasData ? h('div', { class: 'dt-line' }, spark(t) ?? h('span', { class: 'dt-noline' }, '没有走势数据')) : null,
    face.hasData && span && t.series ? pointsTable(t.name, span, t.series) : null,
    face.status?.note ? h('p', { class: 'dt-status-note' }, face.status.note) : null,
    signalTag(face),
    face.hasData && t.extra.length > 0 ? h('dl', { class: 'dt-extra num' }, t.extra.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])) : null,
    t.source ? h('p', { class: 'dt-src' }, t.source) : null
  )
}

function region(r: DashRegion): HTMLElement {
  const zh = REGION_ZH[r.id]
  return h(
    'section',
    { class: 'db-region' },
    h('h3', { class: 'db-region-head' }, zh ?? r.id, zh ? null : h('i', { class: 'dt-unknown' }, '未知')),
    r.tiles.length === 0 ? h('p', { class: 'dim db-empty' }, '这一栏没有指标') : groupTiles(r.tiles).map((g) => h('div', { class: 'db-group' }, h('h4', {}, g.group), g.tiles.map(tileCard)))
  )
}

function dashboardView(load: Load<Dashboard>, retry: () => void): Child {
  if (load.state === 'loading') return loadingState()
  if (load.state === 'failed') return failedState(load.message, retry)
  if (load.result.status === 'missing') return h('div', { class: 'state' }, icon('chart'), h('h2', {}, '还没有宏观仪表盘数据'), h('p', {}, '把 macro/dashboard_latest.json 放进数据根目录后，这里会自动显示。'))
  if (load.result.status === 'invalid') return problemState(load.result, ' macro/dashboard_latest.json')
  const { regions } = load.result.data
  if (regions.length === 0) return h('div', { class: 'state' }, icon('chart'), h('h2', {}, '仪表盘里没有地区'))
  return h('div', { class: 'wrap db' }, h('div', { class: 'db-regions' }, regions.map(region)))
}

// ---- tab ---------------------------------------------------------------------------------------

export function createMacroTab(shell: Shell): TabView {
  let calendar: Load<MacroData> = { state: 'loading' }
  let dashboard: Load<Dashboard> = { state: 'loading' }
  let page: Page = 'dashboard'
  let week: WeekState = { span: 7, offset: 0 }
  let started = false
  let drawn = false
  let refreshing = false
  const el = h('div', { class: 'tab-body' })

  let kept: Failed | null = null

  async function fetchData(): Promise<void> {
    const [cal, dash] = await Promise.allSettled([orca.plugin.request('macro.get'), orca.plugin.request('macro.dashboard')])
    const failedNow = [cal, dash].find((r): r is PromiseRejectedResult => r.status === 'rejected')
    kept = failedNow && (calendar.state === 'done' || dashboard.state === 'done') ? { message: failure(failedNow.reason), at: new Date() } : null
    if (cal.status === 'fulfilled') calendar = { state: 'done', result: cal.value }
    else if (calendar.state !== 'done') calendar = { state: 'failed', message: failure(cal.reason) }
    if (dash.status === 'fulfilled') dashboard = { state: 'done', result: dash.value }
    else if (dashboard.state !== 'done') dashboard = { state: 'failed', message: failure(dash.reason) }
    render()
  }

  async function refresh(): Promise<void> {
    if (refreshing) return
    refreshing = true
    render()
    try {
      await orca.plugin.request('tab.reload', { tab: 'macro' })
      shell.overviewChanged()
    } catch (error) {
      console.warn(`刷新失败：${failure(error)}`)
    }
    refreshing = false
    await fetchData()
  }

  function pick(next: Page): void {
    page = next
    render()
  }

  function switcher(): HTMLElement {
    return h(
      'div',
      { class: 'bar mc-pages' },
      h('div', { class: 'seg', role: 'tablist', 'aria-label': '宏观' }, PAGES.map((p) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(p.id === page), 'aria-pressed': String(p.id === page), onClick: () => pick(p.id) }, p.label)))
    )
  }

  const guide = () =>
    pageGuide('macro', '仪表盘按 macro/dashboard_latest.json，日历按 macro/calendar_latest.json；这一页不拉行情。', [
      '每个指标的迷你折线下写明走势的时间范围，展开「逐点查看」可用键盘逐行读每个点。',
      '数据时间按 A 股和美股交易日判断是否过期，任一市场超过 2 个交易日都标「数据过期」。',
      '日历按北京日期分组，同时给出美东时间（夏令时随时区库）。',
      '交易周历只用已缓存的交易日历和插件自带的 CME、NYSE 时段表，不联网；没覆盖到的日子标「估算」。CME 股指期货单独按 CME 时段表，美股放假时期货通常只是提前收市。'
    ])

  function dashboardHead(): HTMLElement {
    const result = dashboard.state === 'done' && dashboard.result.status === 'ok' ? dashboard.result : null
    return tabHead('宏观仪表盘', refreshing, () => void refresh(), h('p', { class: 'db-note' }, DASHBOARD_NOTE), result ? timeLine('数据', result.asOf, [], shell.marketsOf('macro')) : null, kept ? keptBanner(kept, () => void fetchData()) : null)
  }

  function calendarHead(): HTMLElement {
    const result = calendar.state === 'done' && calendar.result.status === 'ok' ? calendar.result : null
    return tabHead(
      '宏观日历',
      refreshing,
      () => void refresh(),
      result
        ? [
            h('div', { class: 'stats' }, h('span', { class: 'big num' }, result.data.events.length), h('span', { class: 'big-unit' }, '个事件'), h('span', { class: 'sep' }), h('span', { class: 'stat-sub key-count' }, '重要 ', h('b', { class: 'num' }, result.data.events.filter((e) => eventTone(e) === 'key').length))),
            timeLine('数据', result.asOf, [h('span', { class: 'dim' }, '时间：北京 / 美东（自动处理夏令时）')], shell.marketsOf('macro')),
            kept ? keptBanner(kept, () => void fetchData()) : null
          ]
        : null
    )
  }

  function calendarView(): Child {
    if (calendar.state === 'loading') return loadingState()
    if (calendar.state === 'failed') return failedState(calendar.message, () => void fetchData())
    if (calendar.result.status !== 'ok') return problemState(calendar.result, ' macro/calendar_latest.json')
    if (calendar.result.data.events.length === 0) return h('div', { class: 'state' }, icon('calendar'), h('h2', {}, '这段时间没有事件'))
    return h(
      'div',
      { class: 'wrap cal' },
      columns(),
      groupByBeijingDay(calendar.result.data.events).map((g) => h('section', { class: 'day' }, h('h3', { class: 'day-head' }, dayLabel(g.day), h('span', { class: 'num' }, g.day)), h('ul', { class: 'events' }, g.events.map(event))))
    )
  }

  function weekHead(): HTMLElement {
    return tabHead('交易周历', refreshing, () => void refresh(), h('div', { class: 'times' }, h('span', { class: 'dim' }, '开收盘、午休、提前收市、跨日交易和宏观事件叠在一起；北京时间 / 交易所当地时间')), kept ? keptBanner(kept, () => void fetchData()) : null)
  }

  function weekBody(): Child {
    const events = calendar.state === 'done' && calendar.result.status === 'ok' ? calendar.result.data.events : calendar.state === 'loading' ? [] : null
    return weekView(week, calendars(), events, (next) => {
      week = next
      render()
    })
  }

  function render(): void {
    const onDashboard = page === 'dashboard'
    const head = page === 'dashboard' ? dashboardHead() : page === 'calendar' ? calendarHead() : weekHead()
    const body = page === 'dashboard' ? dashboardView(dashboard, () => void fetchData()) : page === 'calendar' ? calendarView() : weekBody()
    el.replaceChildren(guide(), switcher(), head, h('div', { class: 'tab-main' }, body))
    const shown = onDashboard ? dashboard : calendar
    if (!drawn && shown.state === 'done' && shown.result.status === 'ok') {
      drawn = true
      shell.firstDraw('macro')
    }
  }

  return {
    el,
    show() {
      if (started) return
      started = true
      render()
      void fetchData()
    },
    changed() {
      if (started) void fetchData()
    },
    quoteItems: () => [],
    liveChanged() {
      if (started) render()
    }
  }
}
