// The K-line chart under 研究卡片's header and in a coin's 自选 detail: candles and volume in two
// panes of one lightweight-charts chart, so they share the time axis, zoom and crosshair. The bars
// come from the worker (bars/ under the data root, or Kraken's candles for a coin with no bars
// file); nothing here loads an address. This module
// owns the charts on the page: it redraws them when the bars or the theme change.
import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, CrosshairMode, HistogramSeries, LineStyle, type IChartApi, type ISeriesMarkersPluginApi, type MouseEventParams, type Time } from '../vendor/lightweight-charts.mjs'
import { redUp } from '../bars/model'
import { candleData, partialMarkers, upDown, volumeData } from '../bars/view'
import { MARKET_ZH, zh } from '../shared/known'
import type { BarInterval, BarSeries, Bars, BarsOrigin, BarsReply, Market } from '../protocol'
import { formatTime } from '../shared/time'
import { failure, shortPath } from './common'
import { whenLabel } from './live'
import { h } from './dom'

/** Bars shown before any zoom: about a year of each interval. */
export const DEFAULT_SPAN: Record<BarInterval, number> = { weekly: 52, daily: 250 }
const INTERVAL_ZH: Record<BarInterval, string> = { weekly: '周线', daily: '日线' }
const RIGHT_GAP = 3
/** Empty bars kept left of the first one shown, so the first date label is not cut at the edge. */
const LEFT_GAP = 2

export type Kline = { readonly el: HTMLElement; dispose(): void }

type Load = { state: 'loading' } | { state: 'done'; reply: BarsReply } | { state: 'failed'; message: string }

/** `none` hides the block (研究卡片 shows a chart only for codes the bars have); `empty` says 暂无 K 线数据. */
export type WhenNone = 'hide' | 'empty'

const mounted = new Set<{ reload(): void; restyle(): void }>()
let themeWatch: MutationObserver | null = null

/** Orca's theme changed: every chart takes the new colours. */
export function themeChanged(): void {
  for (const chart of mounted) chart.restyle()
}

/** A bars file or the 涨跌颜色 setting changed: every chart on the page asks again. */
export function barsChanged(): void {
  for (const chart of mounted) chart.reload()
}

type Palette = { bg: string; fg: string; dim: string; faint: string; hair: string; red: string; green: string; font: string }

let probe: CanvasRenderingContext2D | null = null

/** A theme colour as `rgba(…)`: Orca's variables may be any CSS colour (oklch, color-mix), which the chart library cannot read, so it is painted once and read back. */
function rgb(css: string): string {
  probe ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  if (!probe) return css
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#000'
  probe.fillStyle = css
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`
}

function palette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => rgb(css.getPropertyValue(name).trim())
  return { bg: v('--bg'), fg: v('--fg'), dim: v('--dim'), faint: v('--faint'), hair: v('--hair'), red: v('--signal'), green: v('--up-green'), font: css.getPropertyValue('--sans').trim() }
}

function fmtVolume(v: number): string {
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`
  if (v >= 1e4) return `${(v / 1e4).toFixed(1)}万`
  return String(Math.round(v))
}

const fmt = (v: number | null, digits = 2) => (v === null ? '—' : v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits }))

/** The panes of one chart and how they are drawn from one series of bars. */
function buildChart(host: HTMLElement, p: Palette) {
  const chart = createChart(host, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.dim, fontFamily: p.font, fontSize: 11, attributionLogo: true, panes: { separatorColor: p.hair, separatorHoverColor: p.hair, enableResize: false } },
    grid: { vertLines: { visible: false }, horzLines: { color: p.hair } },
    rightPriceScale: { borderColor: p.hair, minimumWidth: 52 },
    timeScale: { borderColor: p.hair, rightOffset: RIGHT_GAP, minBarSpacing: 1 },
    crosshair: { mode: CrosshairMode.Normal, vertLine: { color: p.dim, labelBackgroundColor: p.fg, style: LineStyle.Dashed }, horzLine: { color: p.dim, labelBackgroundColor: p.fg, style: LineStyle.Dashed } },
    localization: { locale: 'zh-CN', dateFormat: 'yyyy-MM-dd' }
  })
  const candles = chart.addSeries(CandlestickSeries, { priceLineVisible: false }, 0)
  const volume = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: fmtVolume, minMove: 1 } }, 1)
  const panes = chart.panes()
  panes[0].setStretchFactor(3.2)
  panes[1].setStretchFactor(1)
  const markers: ISeriesMarkersPluginApi<Time> = createSeriesMarkers(candles, [])
  return { chart, candles, volume, markers }
}

type Built = ReturnType<typeof buildChart>

function style(b: Built, p: Palette): void {
  b.chart.applyOptions({
    layout: { background: { type: ColorType.Solid, color: p.bg }, textColor: p.dim, panes: { separatorColor: p.hair, separatorHoverColor: p.hair } },
    grid: { horzLines: { color: p.hair } },
    rightPriceScale: { borderColor: p.hair },
    timeScale: { borderColor: p.hair },
    crosshair: { vertLine: { color: p.dim, labelBackgroundColor: p.fg }, horzLine: { color: p.dim, labelBackgroundColor: p.fg } }
  })
}

function fill(b: Built, s: BarSeries, colors: { up: string; down: string }, p: Palette): void {
  const t = <T extends { time: string }>(xs: T[]) => xs as (Omit<T, 'time'> & { time: Time })[]
  b.candles.applyOptions({ upColor: colors.up, downColor: colors.down, borderUpColor: colors.up, borderDownColor: colors.down, wickUpColor: colors.up, wickDownColor: colors.down })
  b.candles.setData(t(candleData(s, colors)))
  b.volume.setData(t(volumeData(s, colors)))
  b.markers.setMarkers(t(partialMarkers(s, p.dim)))
}

function showRecent(chart: IChartApi, count: number, interval: BarInterval): void {
  const span = DEFAULT_SPAN[interval]
  chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, count - span) - LEFT_GAP, to: count - 1 + RIGHT_GAP })
}

/** Where the bars came from and when, for the line under the chart. */
function originParts(origin: BarsOrigin, bars: Bars, interval: BarInterval): HTMLElement[] {
  if (origin.kind === 'file') return [h('span', {}, '来源 数据文件'), bars.as_of ? h('span', {}, `文件生成 ${formatTime(bars.as_of)}`) : null, bars.source ? h('span', {}, `文件写的来源 ${bars.source}`) : null].filter(Boolean) as HTMLElement[]
  return [
    h('span', { title: `交易对 ${origin.pair}` }, `来源 ${bars.source ?? 'Kraken'} ${origin.pair}`),
    h('span', { title: origin.fetchedAt[interval] }, `${INTERVAL_ZH[interval]}取于 ${whenLabel(new Date(origin.fetchedAt[interval]))}（北京时间）`),
    ...(origin.failure ? [h('span', { class: 'kl-partial', title: `${origin.failure.source}（${origin.failure.host}）` }, `重新取数失败，显示的是之前取到的数据`)] : [])
  ]
}

/** The block for `symbol`; bars/index.json decides which file that is. `market` CRYPTO (or null with a code like BTC-USD) lets the worker fetch a coin's candles when no file has them. */
export function createKline(symbol: string, whenNone: WhenNone, market: Market | null): Kline {
  const el = h('section', { class: 'kl', 'aria-label': `${symbol} K 线` })
  let load: Load = { state: 'loading' }
  let interval: BarInterval = 'weekly'
  let built: Built | null = null
  let shown: { interval: BarInterval; bars: Bars } | null = null
  let hovered: number | null = null
  let legend: HTMLElement | null = null
  let span: HTMLElement | null = null
  let asking = 0

  async function fetchBars(): Promise<void> {
    const ask = ++asking
    try {
      const reply = await orca.plugin.request('bars.get', { symbol, market })
      if (ask !== asking) return
      load = { state: 'done', reply }
    } catch (error) {
      if (ask !== asking) return
      load = { state: 'failed', message: failure(error) }
    }
    render()
  }

  function dropChart(): void {
    built?.chart.remove()
    built = null
    shown = null
  }

  function legendLine(s: BarSeries, at: number | null): HTMLElement[] {
    const i = at === null || at < 0 || at >= s.t.length ? s.t.length - 1 : at
    if (i < 0) return []
    const prev = i > 0 ? s.c[i - 1] : null
    const change = prev === null ? null : (s.c[i] - prev) / prev
    const tone = s.c[i] >= s.o[i] ? 'up' : 'down'
    const pair = (label: string, value: string, cls = '') => h('span', { class: `kl-v ${cls}` }, h('i', {}, label), value)
    return [
      h(
        'div',
        { class: 'kl-row' },
        h('b', { class: 'kl-date' }, s.t[i]),
        s.last_partial && i === s.t.length - 1 ? h('span', { class: 'kl-partial' }, '未完成') : null,
        pair('开', fmt(s.o[i])),
        pair('高', fmt(s.h[i])),
        pair('低', fmt(s.l[i])),
        pair('收', fmt(s.c[i]), tone),
        change === null ? null : h('span', { class: `kl-v ${tone}` }, `${change >= 0 ? '+' : ''}${(change * 100).toFixed(2)}%`),
        pair('量', fmtVolume(s.v[i]))
      )
    ]
  }

  function updateLegend(): void {
    if (legend && shown) legend.replaceChildren(...legendLine(shown.bars[shown.interval], hovered))
  }

  function updateSpan(): void {
    if (!span || !shown || !built) return
    const s = shown.bars[shown.interval]
    const range = built.chart.timeScale().getVisibleLogicalRange()
    if (!range || s.t.length === 0) return
    const from = Math.max(0, Math.ceil(range.from))
    const to = Math.min(s.t.length - 1, Math.floor(range.to))
    span.textContent = to < from ? '可视区间没有 K 线' : `显示 ${s.t[from]} 至 ${s.t[to]}（${to - from + 1} 根）`
  }

  function onCrosshair(param: MouseEventParams<Time>): void {
    const next = param.logical === undefined || param.point === undefined ? null : Math.round(param.logical)
    if (next === hovered) return
    hovered = next
    updateLegend()
  }

  function pick(next: BarInterval): void {
    if (next === interval) return
    interval = next
    render()
  }

  function head(bars: Bars | null): HTMLElement {
    const market = bars ? zh(MARKET_ZH, bars.market) : null
    return h(
      'div',
      { class: 'kl-head' },
      h('h3', {}, 'K 线'),
      market ? h('span', { class: market.unknown ? 'kl-market unknown' : 'kl-market', title: market.unknown ? `文件里的市场「${market.raw}」不在约定的取值里` : null }, market.unknown ? '未知市场' : market.text) : null,
      h('span', { class: 'grow' }),
      bars
        ? h(
            'div',
            { class: 'seg', role: 'group', 'aria-label': '周期' },
            (['weekly', 'daily'] as const).map((iv) => h('button', { type: 'button', 'aria-pressed': String(iv === interval), onClick: () => pick(iv) }, INTERVAL_ZH[iv]))
          )
        : null
    )
  }

  function note(text: string, ...rest: (HTMLElement | null)[]): HTMLElement {
    return h('div', { class: 'kl-state' }, h('p', {}, text), ...rest)
  }

  function render(): void {
    if (load.state === 'loading') {
      el.hidden = whenNone === 'hide'
      el.replaceChildren(head(null), note('读取 K 线…'))
      return
    }
    if (load.state === 'failed') {
      dropChart()
      el.hidden = false
      el.replaceChildren(head(null), note(`读不了 K 线：${load.message}`))
      return
    }
    const { load: got, colors } = load.reply
    if (got.status !== 'ok') {
      dropChart()
      el.hidden = got.status === 'none' && whenNone === 'hide'
      el.dataset.state = got.status
      if (got.status === 'none') el.replaceChildren(head(null), note('暂无 K 线数据'))
      else if (got.status === 'unavailable') el.replaceChildren(head(null), note('暂无 K 线数据', h('span', {}, got.reason)))
      else if (got.status === 'missing') el.replaceChildren(head(null), note('暂无 K 线数据', h('code', {}, `index.json 列了 ${shortPath(got.file)}，但文件不存在`)))
      else if (got.status === 'rejected') el.replaceChildren(head(null), note('不打开这个 K 线文件', h('span', {}, got.reason), h('code', {}, got.file)))
      else
        el.replaceChildren(
          head(null),
          h('div', { class: 'kl-state bad' }, h('p', {}, `K 线数据格式不对：${got.message}`), h('dl', {}, h('dt', {}, '文件'), h('dd', {}, h('code', {}, shortPath(got.file))), got.field ? [h('dt', {}, '字段'), h('dd', {}, h('code', {}, got.field))] : null))
        )
      return
    }
    const bars = got.bars
    const s = bars[interval]
    el.hidden = false
    const p = palette()
    const freshChart = built === null
    const canvasHost = freshChart ? h('div', { class: 'kl-chart' }) : (el.querySelector<HTMLElement>('.kl-chart') as HTMLElement)
    legend = h('div', { class: 'kl-legend num' })
    const meta = h(
      'div',
      { class: 'kl-meta num' },
      h('span', {}, `${INTERVAL_ZH[interval]}共 ${s.t.length} 根`),
      (span = h('span', { class: 'kl-span' })),
      s.t.length > 0 ? h('span', { title: '最后一根 K 线的日期；文件价和实时报价的时间各自另标' }, `图表截止 ${s.t[s.t.length - 1]}`) : null,
      ...originParts(got.origin, bars, interval),
      s.last_partial ? h('span', { class: 'kl-partial' }, `最后一根${interval === 'weekly' ? '本周' : '当天'}未完成`) : null
    )
    el.replaceChildren(head(bars), legend, canvasHost, meta)
    el.dataset.state = 'chart'
    if (s.t.length === 0) {
      dropChart()
      el.replaceChildren(head(bars), note(`${INTERVAL_ZH[interval]}没有数据`))
      return
    }
    if (freshChart) {
      built = buildChart(canvasHost, p)
      built.chart.subscribeCrosshairMove(onCrosshair)
      built.chart.timeScale().subscribeVisibleLogicalRangeChange(updateSpan)
    }
    const b = built!
    const red = redUp(colors, bars.market)
    el.style.setProperty('--kl-up', red ? 'var(--signal)' : 'var(--up-green)')
    el.style.setProperty('--kl-down', red ? 'var(--up-green)' : 'var(--signal)')
    const resetRange = shown === null || shown.interval !== interval
    fill(b, s, upDown(colors, bars, p), p)
    if (resetRange) showRecent(b.chart, s.t.length, interval)
    shown = { interval, bars }
    hovered = null
    updateLegend()
    updateSpan()
  }

  const handle = {
    reload: () => void fetchBars(),
    restyle() {
      if (!built || !shown || load.state !== 'done') return
      const p = palette()
      style(built, p)
      fill(built, shown.bars[shown.interval], upDown(load.reply.colors, shown.bars, p), p)
    }
  }
  mounted.add(handle)
  themeWatch ??= watchTheme()
  render()
  void fetchBars()

  return {
    el,
    dispose() {
      mounted.delete(handle)
      asking++
      dropChart()
    }
  }
}

function watchTheme(): MutationObserver {
  const observer = new MutationObserver(() => {
    for (const chart of mounted) chart.restyle()
  })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] })
  return observer
}
