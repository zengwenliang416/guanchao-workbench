// Price alerts: only when a fresh, undelayed price first crosses a target and when it recovers. A
// repeated value, a delayed, stalled, old or failed quote, and the first sight of a code never
// alert. Pure: the worker keeps the state and the list.
import type { TabId } from '../protocol'
import { formatTime } from '../shared/time'

export const ALERTS_KEY = 'alerts'
export const MAX_ALERTS = 50

export type AlertKind = 'cross' | 'recover'

/** `evidence`: the page that shows why, and the code to open there. */
export type Alert = { id: string; at: string; kind: AlertKind; key: string; name: string; text: string; evidence: { tab: TabId; label: string } }

/** Per `market:SYMBOL:target`, whether the last usable price was at or under the target. */
export type CrossState = Map<string, boolean>

export type PriceObservation = { key: string; name: string; target: number; price: number | null; quoteTime: string | null; usable: boolean; evidence: Alert['evidence'] }

export function priceAlerts(state: CrossState, seen: readonly PriceObservation[], now: Date): Alert[] {
  const out: Alert[] = []
  for (const o of seen) {
    if (!o.usable || o.price === null) continue
    const id = `${o.key}@${o.target}`
    const under = o.price <= o.target
    const before = state.get(id)
    state.set(id, under)
    if (before === undefined || before === under) continue
    out.push({
      id: `${under ? 'cross' : 'recover'}:${id}:${o.quoteTime ?? now.toISOString()}`,
      at: now.toISOString(),
      kind: under ? 'cross' : 'recover',
      key: o.key,
      name: o.name,
      text: under ? `实时价 ${o.price} 跌到目标价 ${o.target} 以下（报价 ${formatTime(o.quoteTime) ?? '—'}）` : `实时价 ${o.price} 回到目标价 ${o.target} 以上（报价 ${formatTime(o.quoteTime) ?? '—'}）`,
      evidence: o.evidence
    })
  }
  return out
}

/** The list with `fresh` alerts that are not in it yet first, newest first, at most MAX_ALERTS; and the ones that were new. */
export function merge(list: readonly Alert[], fresh: readonly Alert[]): { list: Alert[]; added: Alert[] } {
  const ids = new Set(list.map((a) => a.id))
  const added = fresh.filter((a) => !ids.has(a.id))
  return { list: [...added, ...list].slice(0, MAX_ALERTS), added }
}

export function readAlerts(value: unknown): Alert[] {
  return Array.isArray(value) ? (value.filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.text === 'string') as Alert[]).slice(0, MAX_ALERTS) : []
}

const KIND_ZH: Record<AlertKind, string> = { cross: '触价', recover: '恢复' }

/** A system notification's words: how many, and each instrument's name with what happened; never a price, a target or a code. */
export function notificationText(added: readonly Alert[]): { title: string; body: string } {
  const shown = added.slice(0, 4).map((a) => `${a.name} ${KIND_ZH[a.kind]}`)
  return { title: `观潮：${added.length} 条新提醒`, body: shown.join('；') + (added.length > shown.length ? `；等 ${added.length} 条` : '') }
}

export { KIND_ZH }
