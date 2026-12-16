// macro/dashboard_latest.json, checked once where it is read, and how a tile reads on screen:
// its groups, its text, its signal label and its sparkline. Pure: no DOM.
import { known } from '../shared/known'
import type { Dashboard, DashRegion, DashTile, Known, MacroSignal, TileSeries, TileStatus, Trend } from '../protocol'
import { parseJson, Reader } from '../shared/check'

const TRENDS: readonly Trend[] = ['up', 'down', 'flat']
const SIGNALS: readonly MacroSignal[] = ['expansion', 'contraction', 'inverted', 'normal']
const STATUSES: readonly TileStatus[] = ['ok', 'stale', 'unavailable']
export const MAX_POINTS = 36

function optKnown<T extends string>(r: Reader, values: readonly T[], v: unknown, path: string): Known<T> | null {
  const s = r.optStr(v, path)
  return s === null ? null : known(values, s)
}

function series(r: Reader, v: unknown, p: string): TileSeries | null {
  const o = r.optObj(v, p)
  if (!o) return null
  const t = r.strList(r.arr(o.t, `${p}.t`), `${p}.t`)
  const raw = r.arr(o.v, `${p}.v`)
  if (raw.length !== t.length) r.fail(`${p}.v`, `有 ${raw.length} 个值，和 t 的 ${t.length} 个不一致`)
  if (t.length > MAX_POINTS) r.fail(`${p}.t`, `有 ${t.length} 个点，最多 ${MAX_POINTS} 个`)
  return { t, v: raw.map((x, i) => r.optNum(x, `${p}.v[${i}]`)) }
}

function extra(r: Reader, v: unknown, p: string): [string, string][] {
  const o = r.optObj(v, p)
  if (!o) return []
  return Object.entries(o).map(([k, x]) => [k, x === null ? '—' : (r.optScalar(x, `${p}.${k}`) ?? '—')])
}

function tile(r: Reader, v: unknown, p: string): DashTile {
  const o = r.obj(v, p)
  return {
    key: r.str(o.key, `${p}.key`),
    group: r.str(o.group, `${p}.group`),
    name: r.str(o.name, `${p}.name`),
    value: r.optNum(o.value, `${p}.value`),
    unit: r.optStr(o.unit, `${p}.unit`),
    period: r.optStr(o.period, `${p}.period`),
    prev: r.optNum(o.prev, `${p}.prev`),
    prev_period: r.optStr(o.prev_period, `${p}.prev_period`),
    trend: optKnown(r, TRENDS, o.trend, `${p}.trend`),
    signal: optKnown(r, SIGNALS, o.signal, `${p}.signal`),
    signal_note: r.optStr(o.signal_note, `${p}.signal_note`),
    series: series(r, o.series, `${p}.series`),
    source: r.optStr(o.source, `${p}.source`),
    status: known(STATUSES, r.str(o.status, `${p}.status`)),
    status_note: r.optStr(o.status_note, `${p}.status_note`),
    extra: extra(r, o.extra, `${p}.extra`)
  }
}

export function readDashboard(file: string, text: string): Dashboard {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const regions: DashRegion[] = Object.entries(r.obj(o.regions, 'regions')).map(([id, v]) => {
    const region = r.obj(v, `regions.${id}`)
    return { id, tiles: r.arr(region.tiles, `regions.${id}.tiles`).map((t, i) => tile(r, t, `regions.${id}.tiles[${i}]`)) }
  })
  return { as_of: r.time(o.as_of, 'as_of'), regions }
}

// ---- how it reads ------------------------------------------------------------------------------

export const REGION_ZH: Record<string, string> = { US: '美国', CN: '中国' }

export type TileGroup = { group: string; tiles: DashTile[] }

/** Tiles by `group`, groups in the order they first appear, tiles in file order within each. */
export function groupTiles(tiles: readonly DashTile[]): TileGroup[] {
  const groups = new Map<string, DashTile[]>()
  for (const t of tiles) {
    const list = groups.get(t.group)
    if (list) list.push(t)
    else groups.set(t.group, [t])
  }
  return [...groups].map(([group, list]) => ({ group, tiles: list }))
}

const SIGNAL_ZH: Record<MacroSignal, string> = { expansion: '扩张', contraction: '收缩', inverted: '倒挂', normal: '正常' }
const TREND_ARROW: Record<Trend, string> = { up: '↑', down: '↓', flat: '→' }
const TREND_ZH: Record<Trend, string> = { up: '上行', down: '下行', flat: '持平' }

/** `alert` (收缩, 倒挂) is outlined in the signal red, `calm` (扩张, 正常) in black; `unknown` is the file's text, marked. */
export type SignalTone = 'alert' | 'calm' | 'unknown'

export type TileFace = {
  value: string
  unit: string
  period: string
  prev: string
  prevPeriod: string
  /** null when the file gives no trend. */
  trend: { arrow: string; label: string; unknown: boolean } | null
  /** null when the tile has no signal: then nothing on the tile is coloured. */
  signal: { label: string; tone: SignalTone; note: string | null } | null
  /** 数据过期, 暂无数据, or an unknown status as written; null when ok. */
  status: { label: string; note: string | null; unknown: boolean } | null
  /** False when unavailable: every other field reads —, and no line is drawn. */
  hasData: boolean
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
const shown = (v: number | null) => (v === null ? '—' : number.format(v))

export function tileFace(t: DashTile): TileFace {
  const hasData = !(t.status.known && t.status.value === 'unavailable')
  const dash = (s: string | null) => (hasData && s ? s : '—')
  const trend = !hasData || t.trend === null ? null : t.trend.known ? { arrow: TREND_ARROW[t.trend.value], label: TREND_ZH[t.trend.value], unknown: false } : { arrow: '?', label: `${t.trend.raw}（未知）`, unknown: true }
  const signal =
    !hasData || t.signal === null
      ? null
      : t.signal.known
        ? { label: SIGNAL_ZH[t.signal.value], tone: (t.signal.value === 'contraction' || t.signal.value === 'inverted' ? 'alert' : 'calm') as SignalTone, note: t.signal_note }
        : { label: t.signal.raw, tone: 'unknown' as const, note: t.signal_note }
  const status = !t.status.known
    ? { label: t.status.raw, note: t.status_note, unknown: true }
    : t.status.value === 'stale'
      ? { label: '数据过期', note: t.status_note, unknown: false }
      : t.status.value === 'unavailable'
        ? { label: '暂无数据', note: t.status_note, unknown: false }
        : null
  return {
    value: hasData ? shown(t.value) : '—',
    unit: hasData && t.value !== null ? (t.unit ?? '') : '',
    period: dash(t.period),
    prev: hasData ? shown(t.prev) : '—',
    prevPeriod: dash(t.prev_period),
    trend,
    signal,
    status,
    hasData
  }
}

export type Sparkline = { runs: string[]; last: { x: number; y: number } | null }

/** SVG path data for each unbroken run of `v` in a `width`×`height` box (a null ends a run), and the last point drawn. */
export function sparkline(v: readonly (number | null)[], width: number, height: number, pad = 2): Sparkline {
  const values = v.filter((x): x is number => x !== null)
  if (values.length === 0) return { runs: [], last: null }
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const step = v.length > 1 ? (width - 2 * pad) / (v.length - 1) : 0
  const x = (i: number) => +(pad + (v.length > 1 ? i * step : (width - 2 * pad) / 2)).toFixed(2)
  const y = (n: number) => +(hi === lo ? height / 2 : pad + ((hi - n) / (hi - lo)) * (height - 2 * pad)).toFixed(2)
  const runs: string[] = []
  let run: string[] = []
  let last: { x: number; y: number } | null = null
  v.forEach((n, i) => {
    if (n === null) {
      if (run.length) runs.push(run.join(' '))
      run = []
      return
    }
    last = { x: x(i), y: y(n) }
    run.push(`${run.length ? 'L' : 'M'}${last.x} ${last.y}`)
  })
  if (run.length) runs.push(run.join(' '))
  return { runs: runs.map((d) => (d.includes('L') ? d : `${d} h0`)), last }
}
