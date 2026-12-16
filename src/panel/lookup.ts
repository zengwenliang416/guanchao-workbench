// 联查: one detail for one instrument, keyed by market and code, that steps between 高股息, 红旗,
// 研究 and 电话会 without leaving the page it was opened from, so that page's filters stay as
// they were. Each part asks the worker for what it already reads; nothing new is fetched. A code
// listed under another market is not this instrument and is said so.
import type { DetailField, Market } from '../protocol'
import { cardMarket } from '../research/outline'
import { symbolKey } from '../shared/symbol'
import { localName } from '../watch/model'
import { failure, kvSection, openSheet } from './common'
import { add, h, type Child } from './dom'
import { MARKET_SHORT } from './live'
import { logo } from './logos'
import { createRedflags } from './redflags'

export type LookupTarget = { market: Market; symbol: string; name: string | null }
export type LookupPart = 'hidiv' | 'redflags' | 'research' | 'calls'

const PARTS: { id: LookupPart; label: string }[] = [
  { id: 'hidiv', label: '高股息' },
  { id: 'redflags', label: '红旗' },
  { id: 'research', label: '研究' },
  { id: 'calls', label: '电话会' }
]

/** Where a part sends the person: another page with a card or call open. */
export type LookupNav = { openResearch(file: string): void; openCall(file: string): void }

const same = (a: string, b: string) => symbolKey(a) === symbolKey(b)
const note = (text: string) => h('p', { class: 'lk-none' }, text)

const HIDIV_FIELDS = ['行业', '股息率TTM', '近3年平均股息率', 'TTM每股现金分红', '收盘价', '通过筛选', '未通过原因']

function fieldText(f: DetailField): string {
  if (f.value === '') return '—'
  if (f.kind === 'percent' && Number.isFinite(Number(f.value))) return `${(Number(f.value) * 100).toFixed(2)}%`
  if (f.kind === 'bool') return /^(true|1)$/i.test(f.value) ? '是' : '否'
  return f.value
}

async function hidivPart(t: LookupTarget): Promise<Child> {
  if (t.market !== 'A') return note(`高股息只筛 A 股；这是${MARKET_SHORT[t.market]}的 ${t.symbol}。`)
  const d = await orca.plugin.request('hidiv.row', { code: t.symbol })
  if (d.status !== 'ok') return note('高股息表里没有这只。')
  const byName = new Map(d.fields.map((f) => [f.name, f]))
  return kvSection('高股息（hidiv_latest）', HIDIV_FIELDS.flatMap((n) => (byName.has(n) ? [{ label: n, value: fieldText(byName.get(n)!), definition: byName.get(n)!.definition }] : [])))
}

async function redflagsPart(t: LookupTarget, keep: (dispose: () => void) => void): Promise<Child> {
  const got = await orca.plugin.request('redflags.get', { symbol: t.symbol })
  if (got.status === 'ok' && got.report.market.known && got.report.market.value !== t.market) return note(`红旗索引里的 ${t.symbol} 是${MARKET_SHORT[got.report.market.value]}，不是这一只。`)
  const block = createRedflags(t.symbol)
  keep(() => block.dispose())
  return [block.el]
}

async function researchPart(t: LookupTarget, nav: LookupNav): Promise<Child> {
  const load = await orca.plugin.request('research.get')
  if (load.status !== 'ok') return note(load.status === 'missing' ? '还没有研究卡片。' : '研究卡片索引格式不对。')
  const cards = load.data.items.filter((i) => same(i.code, t.symbol) && cardMarket(i.code) === t.market)
  if (cards.length === 0) return note('没有这只的研究卡片。')
  return h(
    'ul',
    { class: 'lk-list' },
    cards.map((c) =>
      h(
        'li',
        {},
        h('div', {}, h('b', {}, c.name), h('span', { class: 'dim num' }, ` 更新 ${c.updated ?? '—'}`)),
        c.one_liner ? h('p', {}, c.one_liner) : null,
        c.fileProblem ? h('p', { class: 'warn-text' }, c.fileProblem) : h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => nav.openResearch(c.file) }, '打开研究卡片 →')
      )
    )
  )
}

async function callsPart(t: LookupTarget, nav: LookupNav): Promise<Child> {
  if (t.market !== 'US') return note('电话会只收美股公司。')
  const load = await orca.plugin.request('calls.get')
  if (load.status !== 'ok') return note(load.status === 'missing' ? '还没有电话会。' : '电话会索引格式不对。')
  const calls = load.data.items.filter((i) => same(i.ticker, t.symbol)).sort((a, b) => b.call_date.localeCompare(a.call_date))
  if (calls.length === 0) return note('没有这只的电话会。')
  return h(
    'ul',
    { class: 'lk-list' },
    calls.map((c) => h('li', { class: 'lk-call' }, h('span', { class: 'mono' }, c.period), h('span', { class: 'num dim' }, c.call_date), c.summary_file ? h('span', { class: 'tag' }, '有总结') : null, h('span', { class: 'grow' }), c.fileProblem ? h('span', { class: 'warn-text' }, '不能打开') : h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => nav.openCall(c.file) }, '打开 →')))
  )
}

/** Opens the 联查 sheet for `t` on `part`. */
export function openLookup(t: LookupTarget, part: LookupPart, nav: LookupNav): void {
  const name = t.name ?? localName(t.market, t.symbol) ?? t.symbol
  const body = h('div', { class: 'lk-body' })
  const seg = h('div', { class: 'seg lk-seg', role: 'tablist', 'aria-label': '联查' })
  let ticket = 0
  let dispose: (() => void) | null = null

  async function show(next: LookupPart): Promise<void> {
    const mine = ++ticket
    dispose?.()
    dispose = null
    seg.replaceChildren(...PARTS.map((p) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(p.id === next), 'aria-pressed': String(p.id === next), onClick: () => void show(p.id) }, p.label)))
    body.replaceChildren(h('p', { class: 'dim lk-none' }, '读取中…'))
    let content: Child
    try {
      content =
        next === 'hidiv' ? await hidivPart(t)
        : next === 'redflags' ? await redflagsPart(t, (d) => (dispose = d))
        : next === 'research' ? await researchPart(t, nav)
        : await callsPart(t, nav)
    } catch (error) {
      content = h('p', { class: 'lk-none warn-text' }, `读取失败：${failure(error)}`)
    }
    if (mine !== ticket) return
    body.replaceChildren()
    add(body, [content])
  }

  openSheet(
    `${name} 联查`,
    [
      h('div', { class: 'lk-id' }, logo(t.market, t.symbol, name, 'md'), h('span', { class: 'name' }, name)),
      h('div', { class: 'sub' }, h('span', { class: 'mono' }, t.symbol), h('span', { class: 'tag' }, MARKET_SHORT[t.market]), h('span', { class: 'dim' }, '同一代码在不同市场分开查'))
    ],
    [h('div', { class: 'bar' }, seg), body],
    () => {
      ticket++
      dispose?.()
    }
  )
  void show(part)
}

/** A small 联查 button for a sheet head or a card header. */
export function lookupButton(open: () => void): HTMLElement {
  return h('button', { type: 'button', class: 'icon-btn link-btn lk-btn', title: '在高股息、红旗、研究、电话会之间查这一只', onClick: open }, '联查')
}
