// Closed sets read from files: a value the set has, or the file's text kept for display as 未知.
import type { Known, Market } from '../protocol'

export function known<T extends string>(values: readonly T[], raw: string): Known<T> {
  return (values as readonly string[]).includes(raw) ? { known: true, value: raw as T } : { known: false, raw }
}

export const MARKET_ZH: Record<Market, string> = { A: 'A 股', US: '美股', FUT: '期货', CRYPTO: '加密' }

/** The label of a known value, or 未知 with the file's text. */
export function zh<T extends string>(table: Record<T, string>, v: Known<T>): { text: string; unknown: boolean; raw: string | null } {
  return v.known ? { text: table[v.value], unknown: false, raw: null } : { text: '未知', unknown: true, raw: v.raw }
}
