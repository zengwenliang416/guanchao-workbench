// The 财报红旗 block under 研究卡片's header and K-line chart, and in 高股息's row detail: the
// checks for one code as a table. The checks come from the worker (redflags/ under the data root).
// This module owns the blocks on the page: it asks again when the red-flag files change.
import { checkValue, statusTag } from '../redflags/model'
import type { RedflagCheck, Redflags, RedflagsLoad } from '../protocol'
import { formatTime } from '../shared/time'
import { failure, shortPath } from './common'
import { h, type Child } from './dom'

export type RedflagsBlock = {
  /** The block itself: title line and table, or 暂无红旗检查数据, or what is wrong with the file. */
  readonly el: HTMLElement
  dispose(): void
}

type Load = { state: 'loading' } | { state: 'done'; load: RedflagsLoad } | { state: 'failed'; message: string }

const mounted = new Set<{ reload(): void }>()

/** A red-flag file changed: every block on the page asks again. */
export function redflagsChanged(): void {
  for (const block of mounted) block.reload()
}

function checkRows(c: RedflagCheck): HTMLElement {
  const tag = statusTag(c.status)
  const more = [c.periods.length ? `期间：${c.periods.join('、')}` : null, c.source ? `来源：${c.source}` : null].filter(Boolean).join('\n')
  const sub = h('tr', { class: 'rf-more', hidden: true }, h('td', { colspan: 5 }, c.periods.length ? h('span', {}, h('i', {}, '期间'), c.periods.join('、')) : null, c.source ? h('span', {}, h('i', {}, '来源'), c.source) : null, !more ? h('span', { class: 'dim' }, '没有期间和来源') : null))
  const main = h(
    'tr',
    {
      class: `rf-row rf-s-${tag.cls}`,
      title: more || undefined,
      tabindex: '0',
      'aria-expanded': 'false',
      onClick: (e: Event) => toggle(e.currentTarget as HTMLElement, sub),
      onKeydown: (e: Event) => (e as KeyboardEvent).key === 'Enter' && toggle(e.currentTarget as HTMLElement, sub)
    },
    h('td', { class: 'rf-name' }, c.name),
    h('td', { class: `num rf-val${c.value === null ? ' empty' : ''}` }, checkValue(c.value)),
    h('td', { class: 'rf-th' }, c.threshold ?? '—'),
    h('td', { class: 'rf-st' }, h('span', { class: `rf-tag ${tag.cls}`, title: tag.title }, tag.label)),
    h('td', { class: 'rf-detail' }, c.detail ?? '—')
  )
  const note = c.detail ? h('tr', { class: 'rf-note', 'aria-hidden': 'true' }, h('td', { colspan: 5 }, c.detail)) : null
  return h('tbody', {}, main, note, sub)
}

function toggle(row: HTMLElement, sub: HTMLElement): void {
  const open = row.getAttribute('aria-expanded') !== 'true'
  row.setAttribute('aria-expanded', String(open))
  sub.hidden = !open
}

function table(r: Redflags): HTMLElement {
  return h(
    'table',
    { class: 'rf-table' },
    h('thead', {}, h('tr', {}, h('th', { class: 'rf-name' }, '检查项'), h('th', { class: 'num rf-v' }, '数值'), h('th', { class: 'rf-th' }, '阈值'), h('th', { class: 'rf-st' }, '状态'), h('th', { class: 'rf-detail' }, '说明'))),
    r.checks.map(checkRows)
  )
}

function report(r: Redflags): Child[] {
  return [
    h(
      'div',
      { class: 'rf-meta num' },
      r.fiscal_basis ? h('span', {}, '口径 ', h('b', {}, r.fiscal_basis)) : null,
      h('span', {}, '数据 ', h('b', {}, formatTime(r.as_of))),
      h('span', { class: r.flag_count > 0 ? 'rf-count on' : 'rf-count' }, '红旗 ', h('b', {}, r.flag_count), ' 项')
    ),
    r.checks.length === 0 ? h('p', { class: 'rf-state' }, '文件里没有检查项') : table(r),
    r.checks.length > 0 ? h('p', { class: 'rf-hint' }, '点一行看期间和来源') : null
  ]
}

function body(load: Load): Child[] {
  if (load.state === 'loading') return [h('p', { class: 'rf-state' }, '读取中…')]
  if (load.state === 'failed') return [h('p', { class: 'rf-state bad' }, `读不了红旗数据：${load.message}`)]
  const l = load.load
  if (l.status === 'none') return [h('p', { class: 'rf-state' }, '暂无红旗检查数据')]
  if (l.status === 'missing') return [h('div', { class: 'rf-state' }, h('p', {}, '暂无红旗检查数据：index.json 列出的文件不存在'), h('code', {}, shortPath(l.file)))]
  if (l.status === 'rejected') return [h('div', { class: 'rf-state bad' }, h('p', {}, `不打开这个文件：${l.reason}`), h('code', {}, l.file))]
  if (l.status === 'invalid')
    return [h('div', { class: 'rf-state bad' }, h('p', {}, `红旗数据格式不对：${l.message}`), h('dl', {}, h('dt', {}, '文件'), h('dd', {}, h('code', {}, shortPath(l.file))), l.field ? [h('dt', {}, '字段'), h('dd', {}, h('code', {}, l.field))] : null))]
  return report(l.report)
}

/** The block for `symbol` (matched to redflags/index.json the same way as the K-line bars). */
export function createRedflags(symbol: string): RedflagsBlock {
  const el = h('section', { class: 'rf', 'aria-label': '财报红旗' })
  let load: Load = { state: 'loading' }
  let asked = 0

  function render(): void {
    el.replaceChildren(h('h3', { class: 'rf-title' }, '财报红旗'), ...(body(load).filter(Boolean) as Node[]))
  }

  async function fetchFlags(): Promise<void> {
    const ticket = ++asked
    try {
      const got = await orca.plugin.request('redflags.get', { symbol })
      if (ticket === asked) load = { state: 'done', load: got }
    } catch (error) {
      if (ticket === asked) load = { state: 'failed', message: failure(error) }
    }
    render()
  }

  const handle = { reload: () => void fetchFlags() }
  mounted.add(handle)
  render()
  void fetchFlags()
  return {
    el,
    dispose() {
      mounted.delete(handle)
      asked++
    }
  }
}
