// The screening thresholds the JSON lists, as labels.
import type { Threshold } from '../protocol'

function trimNumber(n: number): string {
  return String(Number(n.toFixed(4)))
}

function pct(v: unknown): string | null {
  return typeof v === 'number' && Number.isFinite(v) ? `${trimNumber(v * 100)}%` : null
}

function num(v: unknown): string | null {
  return typeof v === 'number' && Number.isFinite(v) ? trimNumber(v) : null
}

function raw(key: string, v: unknown): string {
  return `${key}：${typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}`
}

type Rule = (v: unknown) => string | null

const RULES: Record<string, Rule> = {
  dividend_yield_ttm_min: (v) => (pct(v) ? `股息率TTM ≥ ${pct(v)}` : null),
  min_avg3y_yield: (v) => (pct(v) ? `近3年平均股息率 ≥ ${pct(v)}` : null),
  consecutive_years_min: (v) => (num(v) ? `连续分红 ≥ ${num(v)} 年` : null),
  payout_ratio_min: (v) => (pct(v) ? `派息率 ≥ ${pct(v)}` : null),
  payout_ratio_max: (v) => (pct(v) ? `派息率 ≤ ${pct(v)}` : null),
  debt_ratio_max: (v) => (pct(v) ? `资产负债率 ≤ ${pct(v)}` : null),
  fcf_years: (v) => (num(v) ? `近 ${num(v)} 年自由现金流 > 0` : null),
  market_cap_min_yi: (v) => (num(v) ? `总市值 ≥ ${num(v)} 亿` : null),
  min_fcf_dividend_coverage: (v) => (num(v) ? `FCF 股息覆盖 ≥ ${num(v)}` : null),
  exclude_st: (v) => (typeof v === 'boolean' ? (v ? '排除 ST' : '不排除 ST') : null)
}

/** One label per key the JSON has, in its order; keys this plugin does not know read `key：value`. */
export function thresholdLabels(thresholds: Record<string, unknown>): Threshold[] {
  const out: Threshold[] = []
  const min = pct(thresholds.payout_ratio_min)
  const max = pct(thresholds.payout_ratio_max)
  for (const [key, value] of Object.entries(thresholds)) {
    if (min && max && key === 'payout_ratio_max') continue
    if (min && max && key === 'payout_ratio_min') {
      out.push({ key, label: `派息率 ${min}–${max}` })
      continue
    }
    out.push({ key, label: RULES[key]?.(value) ?? raw(key, value) })
  }
  return out
}
