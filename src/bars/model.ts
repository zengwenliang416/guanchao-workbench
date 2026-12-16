// bars/index.json and the bars files it lists, checked once where they are read; which index
// entry a code shown elsewhere matches; and which way the candles are coloured.
import { known } from '../shared/known'
import type { BarSeries, Bars, BarsIndex, BarsIndexItem, ColorMode, Known, Market } from '../protocol'
import { relativeFileProblem } from '../research/model'
import { parseJson, Reader } from '../shared/check'
import { findBySymbol, symbolKey } from '../shared/symbol'

const MARKETS: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']
const COLOR_MODES: readonly ColorMode[] = ['by_market', 'red_up', 'green_up']
const DAY = /^\d{4}-\d{2}-\d{2}/

/** The index entry for `symbol`; the first one when the index lists it twice. */
export function findBars(index: BarsIndex, symbol: string): BarsIndexItem | null {
  return findBySymbol(index.items, symbol)
}

export function readBarsIndex(file: string, text: string): BarsIndex {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  return {
    as_of: o.as_of === null || o.as_of === undefined ? null : r.time(o.as_of, 'as_of'),
    items: r.arr(o.items, 'items').map((v, i) => {
      const p = `items[${i}]`
      const item = r.obj(v, p)
      const target = r.str(item.file, `${p}.file`)
      return {
        symbol: r.str(item.symbol, `${p}.symbol`),
        name: r.optStr(item.name, `${p}.name`),
        market: known(MARKETS, r.str(item.market, `${p}.market`)),
        file: target,
        fileProblem: relativeFileProblem(target, '.json')
      }
    })
  }
}

function series(r: Reader, v: unknown, p: string): BarSeries {
  const o = r.obj(v, p)
  const lastPartial = r.optBool(o.last_partial, `${p}.last_partial`)
  if (lastPartial === null) r.fail(`${p}.last_partial`, '缺少这个字段（应为 true/false）')
  const t = r.arr(o.t, `${p}.t`).map((x, i) => {
    const s = r.str(x, `${p}.t[${i}]`)
    if (!DAY.test(s) || Number.isNaN(Date.parse(s.slice(0, 10)))) r.fail(`${p}.t[${i}]`, `应以 YYYY-MM-DD 开头，实际是 "${s}"`)
    return s.slice(0, 10)
  })
  t.forEach((day, i) => {
    if (i > 0 && day <= t[i - 1]) r.fail(`${p}.t[${i}]`, `日期 ${day} 不晚于前一根的 ${t[i - 1]}，应按时间从早到晚且不重复`)
  })
  const column = (name: string): unknown[] => {
    const xs = r.arr(o[name], `${p}.${name}`)
    if (xs.length !== t.length) r.fail(`${p}.${name}`, `有 ${xs.length} 个值，和 t 的 ${t.length} 个不一致`)
    return xs
  }
  const prices = (name: string) =>
    column(name).map((x, i) => {
      const n = r.num(x, `${p}.${name}[${i}]`)
      if (n <= 0) r.fail(`${p}.${name}[${i}]`, `价格应大于 0，实际是 ${n}`)
      return n
    })
  const [open, high, low, close] = [prices('o'), prices('h'), prices('l'), prices('c')]
  const volume = column('v').map((x, i) => {
    const n = r.num(x, `${p}.v[${i}]`)
    if (n < 0) r.fail(`${p}.v[${i}]`, `成交量不能为负，实际是 ${n}`)
    return n
  })
  t.forEach((day, i) => {
    if (high[i] < Math.max(open[i], close[i], low[i])) r.fail(`${p}.h[${i}]`, `${day} 的最高价 ${high[i]} 低于开盘、收盘或最低价`)
    if (low[i] > Math.min(open[i], close[i])) r.fail(`${p}.l[${i}]`, `${day} 的最低价 ${low[i]} 高于开盘或收盘价`)
  })
  return { last_partial: lastPartial, t, o: open, h: high, l: low, c: close, v: volume }
}

/** A bars file; `symbol` is the index's, and the file must be about the same code. */
export function readBars(file: string, text: string, symbol: string): Bars {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const own = r.str(o.symbol, 'symbol')
  if (symbolKey(own) !== symbolKey(symbol)) r.fail('symbol', `是 ${own}，但 index.json 把这个文件列给了 ${symbol}`)
  return {
    symbol: own,
    name: r.optStr(o.name, 'name'),
    market: known(MARKETS, r.str(o.market, 'market')),
    source: r.optStr(o.source, 'source'),
    as_of: o.as_of === null || o.as_of === undefined ? null : r.time(o.as_of, 'as_of'),
    weekly: series(r, o.weekly, 'weekly'),
    daily: series(r, o.daily, 'daily')
  }
}

/** The 涨跌颜色 setting as stored; anything else reads as the default. */
export function readColorMode(value: unknown): ColorMode {
  return COLOR_MODES.includes(value as ColorMode) ? (value as ColorMode) : 'by_market'
}

/** Whether a rising bar is red for this market: A 股 by default, every market when the setting says so. */
export function redUp(mode: ColorMode, market: Known<Market>): boolean {
  if (mode !== 'by_market') return mode === 'red_up'
  return market.known && market.value === 'A'
}
