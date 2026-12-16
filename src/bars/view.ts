// How one series of bars becomes the chart's data: candle and volume colours and the 未完成 bar.
// Pure: no DOM, no chart library.
import type { BarSeries, Bars, ColorMode } from '../protocol'
import { redUp } from './model'

export const PARTIAL_ALPHA = 0.32
const VOLUME_ALPHA = 0.55
const PARTIAL_VOLUME_ALPHA = 0.22

export type UpDown = { up: string; down: string }

/** `#RRGGBB` or `rgb(a)(r, g, b[, a])` at `alpha`; the chart library takes rgba() but not color-mix(). */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (hex) return `rgba(${parseInt(hex[1], 16)}, ${parseInt(hex[2], 16)}, ${parseInt(hex[3], 16)}, ${alpha})`
  const rgb = /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/i.exec(color)
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})` : color
}

/** The colours of a rising and a falling bar for this setting and market. */
export function upDown(mode: ColorMode, bars: Pick<Bars, 'market'>, palette: { red: string; green: string }): UpDown {
  return redUp(mode, bars.market) ? { up: palette.red, down: palette.green } : { up: palette.green, down: palette.red }
}

/** Whether bar `i` is the last one and its period has not ended. */
export const isPartial = (s: BarSeries, i: number): boolean => s.last_partial && i === s.t.length - 1

const tone = (s: BarSeries, i: number, c: UpDown) => (s.c[i] >= s.o[i] ? c.up : c.down)

/** Candles; the unfinished one has a see-through body and a solid outline. */
export function candleData(s: BarSeries, c: UpDown) {
  return s.t.map((time, i) => {
    const bar = { time, open: s.o[i], high: s.h[i], low: s.l[i], close: s.c[i] }
    if (!isPartial(s, i)) return bar
    const solid = tone(s, i, c)
    return { ...bar, color: withAlpha(solid, PARTIAL_ALPHA), borderColor: solid, wickColor: solid }
  })
}

export function volumeData(s: BarSeries, c: UpDown) {
  return s.t.map((time, i) => ({ time, value: s.v[i], color: withAlpha(tone(s, i, c), isPartial(s, i) ? PARTIAL_VOLUME_ALPHA : VOLUME_ALPHA) }))
}

/** The 未完成 label over the last bar, when its period has not ended. */
export function partialMarkers(s: BarSeries, color: string) {
  const last = s.t.length - 1
  return last >= 0 && s.last_partial ? [{ time: s.t[last], position: 'aboveBar' as const, shape: 'arrowDown' as const, color, text: '未完成', size: 0.6 }] : []
}
