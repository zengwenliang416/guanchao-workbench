// What every tab draws the same way: its header with time and refresh, the missing and invalid
// states, the side sheet for details, and label/value rows with their 口径.
import type { PriceObservation } from '../alerts/model'
import type { LookupPart, LookupTarget } from './lookup'
import type { Market, QuoteRequest, TabId, TabProblem } from '../protocol'
import { formatTime } from '../shared/time'
import { h, icon, type Child } from './dom'
import { staleBy, staleWhy } from './live'

/** One tab of the panel. `show` loads what it needs the first time and draws; `changed` re-reads after the worker saw its files change. */
export interface TabView {
  readonly el: HTMLElement
  show(): void
  changed(): void
  /** The codes whose live prices this tab shows now; empty when it shows none. */
  quoteItems(): QuoteRequest[]
  /** New prices or calendars arrived: draw again. */
  liveChanged(): void
  /** Prices on screen measured against a target, for the alerts; absent on tabs with none. */
  observations?(): PriceObservation[]
}

export type Shell = {
  /** The tab strip's times and states may have changed. */
  overviewChanged(): void
  firstDraw(tab: TabId): void
  /** The codes this tab shows changed (another page, filter or file). */
  quoteItemsChanged(): void
  /** Switches to 研究卡片 with the card `file` (as research/index.json names it) open. */
  openResearch(file: string): void
  /** Opens the 联查 sheet for one instrument on `part`, over the current page. */
  lookup(target: LookupTarget, part: LookupPart): void
  /** Whose trading days judge the tab's data time, as the worker reported. */
  marketsOf(tab: TabId): Market[]
}

/** `~/…` for paths under the home folder the worker reported, so long paths stay readable. */
export function shortPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+\//, '~/').replace(/^\/home\/[^/]+\//, '~/')
}

export function refreshButton(busy: boolean, onPress: () => void): HTMLElement {
  return h('button', { type: 'button', class: `icon-btn${busy ? ' busy' : ''}`, onClick: onPress, title: '重新读取数据文件' }, icon('refresh'), busy ? '读取中' : '刷新')
}

/** The time line under a tab's title, with 数据过期 when more than two trading days old on any of `markets`' calendars. */
export function timeLine(label: string, asOf: string | null, extra: Child[] = [], markets: readonly Market[] = ['A']): HTMLElement {
  const by = staleBy(asOf, markets)
  return h(
    'div',
    { class: 'times' },
    asOf ? h('span', {}, `${label} `, h('b', { class: 'num' }, formatTime(asOf))) : h('span', {}, `${label} `, h('b', {}, '无时间')),
    by.length > 0 ? h('span', { class: 'stale', title: staleWhy(by) }, '数据过期') : null,
    extra
  )
}

const guideOpen = new Map<string, boolean>()

/** The page's first line: what the file and the live prices mean, one sentence; opened, how to use the page. Folded by default and remembered per page while the panel lives. */
export function pageGuide(id: string, summary: string, details: Child[]): HTMLElement {
  return h(
    'details',
    { class: 'guide', open: guideOpen.get(id) ?? false, onToggle: (e: Event) => guideOpen.set(id, (e.currentTarget as HTMLDetailsElement).open) },
    h('summary', {}, h('span', { class: 'guide-k' }, '口径'), h('span', {}, summary)),
    h('ul', {}, details.map((d) => h('li', {}, d)))
  )
}

export function tabHead(title: string, busy: boolean, onRefresh: () => void, ...rest: Child[]): HTMLElement {
  return h('header', { class: 'head' }, h('div', { class: 'title-row' }, h('h1', { class: 'title' }, title), h('span', { class: 'grow' }), refreshButton(busy, onRefresh)), rest)
}

export type Failed = { message: string; at: Date }

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** A refresh failed while older data is still on screen: say so, when, and offer a retry. */
export function keptBanner(f: Failed, retry: () => void): HTMLElement {
  return h('div', { class: 'note bad kept', role: 'status' }, h('span', {}, `${clock.format(f.at)} 重新读取失败：${f.message}。下面是此前读到的旧数据。`), h('button', { type: 'button', class: 'icon-btn link-btn', onClick: retry }, '重试'))
}

export function problemState(p: TabProblem, what: string): HTMLElement {
  if (p.status === 'missing')
    return h(
      'div',
      { class: 'state' },
      icon('chart'),
      h('h2', {}, '还没有数据'),
      h('p', {}, `把${what}放进数据根目录后，这里会自动显示。格式见 docs/data-format.md。`),
      h('code', {}, shortPath(p.path)),
      h('p', { class: 'hint' }, '数据根目录可在 设置 → 插件 → 观潮投研工作台 里修改。')
    )
  return h(
    'div',
    { class: 'state' },
    icon('alert'),
    h('h2', {}, '数据格式不对'),
    h('p', {}, p.message),
    h('dl', { class: 'where' }, h('dt', {}, '文件'), h('dd', {}, h('code', {}, shortPath(p.file))), p.field ? [h('dt', {}, '字段'), h('dd', {}, h('code', {}, p.field))] : null)
  )
}

export function failedState(message: string, retry?: () => void): HTMLElement {
  return h('div', { class: 'state' }, icon('alert'), h('h2', {}, '读不了数据'), h('p', {}, `${clock.format(new Date())} ${message}`), retry ? h('button', { type: 'button', class: 'icon-btn', onClick: retry }, icon('refresh'), '重试') : null)
}

/** Filters leave nothing: say so and how to undo them. */
export function noMatchState(title: string, clear?: { label: string; run: () => void }): HTMLElement {
  return h('div', { class: 'state' }, icon('search'), h('h2', {}, title), clear ? h('button', { type: 'button', class: 'icon-btn', onClick: clear.run }, clear.label) : null)
}

export function loadingState(): HTMLElement {
  return h('div', { class: 'state dim' }, '读取中…')
}

export function failure(error: unknown): string {
  const e = error as { code?: string; message?: string }
  if (e?.code === 'timeout') return '后台读取超时，稍后点「刷新」重试'
  if (e?.code === 'unavailable') return '后台进程没有运行：请确认插件已启用'
  return e?.message ?? String(error)
}

// ---- side sheet ------------------------------------------------------------------------------

const sheetRoot = h('div', { class: 'sheet-root' })
let onClose: (() => void) | null = null

export function sheetMount(): HTMLElement {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet()
  })
  return sheetRoot
}

export function openSheet(label: string, head: Child[], body: Child[], closed?: () => void): void {
  onClose = closed ?? null
  sheetRoot.replaceChildren(
    h('div', { class: 'sheet-back', onClick: closeSheet }),
    h(
      'aside',
      { class: 'sheet', role: 'dialog', 'aria-label': label },
      h('div', { class: 'sheet-head' }, head, h('button', { type: 'button', class: 'icon-btn close', 'aria-label': '关闭详情', onClick: closeSheet }, icon('close'))),
      body,
      h('div', { style: 'height:16px' })
    )
  )
}

export function closeSheet(): void {
  if (!sheetRoot.firstChild) return
  sheetRoot.replaceChildren()
  const done = onClose
  onClose = null
  done?.()
}

/** A titled block of label/value rows; a row with a 口径 shows it under the label. */
export function kvSection(title: string, rows: { label: string; value: Child; cls?: string; definition?: string | null }[]): HTMLElement {
  return h(
    'section',
    { class: 'sec' },
    h('h3', {}, title),
    h(
      'dl',
      { class: 'kv' },
      rows.map((r) => [h('dt', {}, r.label, r.definition ? h('span', { class: 'def' }, r.definition) : null), h('dd', { class: r.cls ?? '' }, r.value)])
    )
  )
}

/** A number with fixed decimals, or — when the file had null. */
export function fmtNum(v: number | null, digits = 2): string {
  return v === null ? '—' : v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function fmtPct(v: number | null, digits = 1): string {
  return v === null ? '—' : `${(v * 100).toFixed(digits)}%`
}

export function fmtBool(v: boolean | null): string {
  return v === null ? '—' : v ? '是' : '否'
}
