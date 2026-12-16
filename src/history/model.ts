// What each data file said, kept as small summaries so the next file can be compared with the
// last: per source (高股息, 财报红旗) the two newest successful reads by their own data time. A
// missing file is never recorded, and a file whose 口径 differs from the last is compared without
// counting anything as removed. Pure: the worker stores the result.
import type { Known, RedflagsIndex } from '../protocol'
import type { Dataset } from '../hidiv/model'
import { COL } from '../hidiv/model'
import { symbolKey } from '../shared/symbol'

export const HISTORY_KEY = 'history'

export type HidivFact = { name: string; passed: boolean; dividend: string; yield: string }
export type RiskFact = { name: string | null; flags: number }

export type Summary<T> = { asOf: string; schema: string; items: Record<string, T> }
export type Facts = { hidiv: HidivFact; redflags: RiskFact }
export type HistoryKind = keyof Facts

/** `enabledAt`: when the first summary was kept; nothing before it can be rebuilt from the latest files. */
export type History = { enabledAt: string | null } & { [K in HistoryKind]: Summary<Facts[K]>[] }

export const EMPTY_HISTORY: History = { enabledAt: null, hidiv: [], redflags: [] }

const raw = <T extends string>(k: Known<T>): string => (k.known ? k.value : k.raw)

const YIELD = '股息率TTM'

export function hidivSummary(data: Dataset, asOf: string): Summary<HidivFact> {
  const items: Record<string, HidivFact> = {}
  data.rows.forEach((row, i) => {
    items[`A:${symbolKey(data.cell(row, COL.code))}`] = { name: data.cell(row, COL.name), passed: data.isPassed(i), dividend: data.cell(row, COL.dividendPerShare), yield: data.cell(row, YIELD) }
  })
  const thresholds = data.meta.thresholds?.map((t) => t.key) ?? null
  return { asOf, schema: JSON.stringify([[...data.header].sort(), thresholds]), items }
}

export function riskSummary(index: RedflagsIndex, asOf: string): Summary<RiskFact> {
  const items: Record<string, RiskFact> = {}
  for (const i of index.items) items[`${raw(i.market)}:${symbolKey(i.symbol)}`] = { name: i.name, flags: i.flag_count }
  return { asOf, schema: 'index', items }
}

/** `history` with `summary` kept: a newer data time goes first (two kept); the same data time replaces the newest; an older one is ignored. */
export function record<K extends HistoryKind>(history: History, kind: K, summary: Summary<Facts[K]>, now: Date): History {
  const list = history[kind] as Summary<Facts[K]>[]
  const newest = list[0]
  let next: Summary<Facts[K]>[]
  if (!newest || summary.asOf > newest.asOf) next = [summary, ...list].slice(0, 2)
  else if (summary.asOf === newest.asOf) next = [summary, ...list.slice(1)]
  else return history
  return { ...history, enabledAt: history.enabledAt ?? now.toISOString(), [kind]: next }
}

/** What storage held; anything malformed starts over. */
export function readHistory(value: unknown): History {
  const v = value && typeof value === 'object' ? (value as Partial<History>) : null
  if (!v || !Array.isArray(v.hidiv) || !Array.isArray(v.redflags)) return EMPTY_HISTORY
  return { enabledAt: typeof v.enabledAt === 'string' ? v.enabledAt : null, hidiv: v.hidiv.slice(0, 2), redflags: v.redflags.slice(0, 2) }
}

// ---- comparing two runs ------------------------------------------------------------------------

export type ChangeKind = 'added' | 'removed' | 'dividend' | 'risk'

/** `key` is `market:SYMBOL`; `from` / `to` are display text. */
export type Change = { kind: ChangeKind; key: string; name: string; from: string | null; to: string | null }

export type Compare =
  | { status: 'none' }
  | { status: 'first'; asOf: string }
  | { status: 'ok'; from: string; to: string; schemaChanged: boolean; changes: Change[] }

function diff<T>(list: Summary<T>[], each: (key: string, prev: T | undefined, next: T | undefined) => Change[]): Compare {
  const [next, prev] = list
  if (!next) return { status: 'none' }
  if (!prev) return { status: 'first', asOf: next.asOf }
  const schemaChanged = prev.schema !== next.schema
  const changes: Change[] = []
  for (const key of new Set([...Object.keys(prev.items), ...Object.keys(next.items)])) {
    const found = each(key, prev.items[key], next.items[key])
    changes.push(...(schemaChanged ? found.filter((c) => c.kind !== 'removed') : found))
  }
  return { status: 'ok', from: prev.asOf, to: next.asOf, schemaChanged, changes }
}

export function compareHidiv(list: Summary<HidivFact>[]): Compare {
  return diff(list, (key, a, b) => {
    const name = b?.name ?? a?.name ?? key
    const was = a?.passed ?? false
    const is = b?.passed ?? false
    const out: Change[] = []
    if (!was && is) out.push({ kind: 'added', key, name, from: a ? '未通过' : '不在表里', to: '通过' })
    if (was && !is) out.push({ kind: 'removed', key, name, from: '通过', to: b ? '未通过' : '不在表里' })
    if (a && b && (was || is) && a.dividend !== b.dividend) out.push({ kind: 'dividend', key, name, from: a.dividend || '—', to: b.dividend || '—' })
    return out
  })
}

export function compareRisk(list: Summary<RiskFact>[]): Compare {
  return diff(list, (key, a, b) => {
    const name = b?.name ?? a?.name ?? key
    const out: Change[] = []
    if ((a?.flags ?? 0) !== (b?.flags ?? 0) && a && b) out.push({ kind: 'risk', key, name, from: `${a.flags} 项红旗`, to: `${b.flags} 项红旗` })
    if (a && !b) out.push({ kind: 'removed', key, name, from: `${a.flags} 项红旗`, to: null })
    return out
  })
}

export type HistoryReply = { enabledAt: string | null; hidiv: Compare; redflags: Compare }

export function compareAll(h: History): HistoryReply {
  return { enabledAt: h.enabledAt, hidiv: compareHidiv(h.hidiv), redflags: compareRisk(h.redflags) }
}
