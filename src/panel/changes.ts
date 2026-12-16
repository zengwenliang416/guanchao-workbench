// 自选 → 数据对比: the newest 高股息 file and red-flag index compared with the ones before, from the
// summaries the worker keeps. Clicking a change opens 联查 for it.
import type { Change, ChangeKind, Compare, HistoryReply } from '../history/model'
import type { Market } from '../protocol'
import { formatTime } from '../shared/time'
import { failure, failedState, loadingState } from './common'
import { h, type Child } from './dom'
import type { LookupPart, LookupTarget } from './lookup'

const KIND: Record<ChangeKind, string> = { added: '入选', removed: '剔除', dividend: '分红', risk: '风险' }
const SOURCES: { id: keyof Omit<HistoryReply, 'enabledAt'>; title: string; file: string; part: LookupPart }[] = [
  { id: 'hidiv', title: '高股息', file: 'hidiv/hidiv_latest.csv', part: 'hidiv' },
  { id: 'redflags', title: '财报红旗', file: 'redflags/index.json', part: 'redflags' }
]

const bj = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function target(c: Change): LookupTarget {
  const at = c.key.indexOf(':')
  return { market: c.key.slice(0, at) as Market, symbol: c.key.slice(at + 1), name: c.name }
}

function changeRow(c: Change, part: LookupPart, open: (t: LookupTarget, part: LookupPart) => void): HTMLElement {
  const from = c.from ?? '—'
  const to = c.to ?? '—'
  return h(
    'li',
    { class: `chg chg-${c.kind}` },
    h('span', { class: 'tag' }, KIND[c.kind]),
    h('button', { type: 'button', class: 'chg-name', title: '联查', onClick: () => open(target(c), part) }, h('b', {}, c.name), h('span', { class: 'mono dim' }, c.key.slice(c.key.indexOf(':') + 1))),
    h('span', { class: 'chg-v num' }, `${from} → ${to}`)
  )
}

function section(title: string, file: string, c: Compare, part: LookupPart, open: (t: LookupTarget, part: LookupPart) => void): HTMLElement {
  let body: Child
  if (c.status === 'none') body = h('p', { class: 'dim' }, `还没有成功读到过 ${file}，没有可对比的记录。`)
  else if (c.status === 'first') body = h('p', { class: 'dim' }, `已记下 ${formatTime(c.asOf)} 这一次；文件下一次更新后开始对比。`)
  else
    body = [
      h('p', { class: 'chg-span num' }, `${formatTime(c.from)} → ${formatTime(c.to)}`, h('span', { class: 'dim' }, ` · ${c.changes.length} 处变化`)),
      c.schemaChanged ? h('p', { class: 'note warn' }, '两次的口径不同（字段、参数或阈值变了），这次不把缺少的条目算作剔除。') : null,
      c.changes.length === 0 ? h('p', { class: 'dim' }, '没有变化。') : h('ul', { class: 'chg-list' }, c.changes.map((x) => changeRow(x, part, open)))
    ]
  return h('section', { class: 'sec chg-sec' }, h('h3', {}, title), body)
}

export function changesView(load: { state: 'loading' } | { state: 'done'; reply: HistoryReply } | { state: 'failed'; message: string }, retry: () => void, open: (t: LookupTarget, part: LookupPart) => void): Child {
  if (load.state === 'loading') return loadingState()
  if (load.state === 'failed') return failedState(load.message, retry)
  const r = load.reply
  return h(
    'div',
    { class: 'chg-page' },
    h('p', { class: 'note info' }, r.enabledAt ? `从 ${bj.format(new Date(r.enabledAt))}（北京时间）开始记录每次文件的摘要；在这之前的历史无法从 latest 文件还原。` : '还没有记录；之前的历史无法从 latest 文件还原。', ' 文件缺失、格式不对或没有数据时间的那次不记录，也不算剔除；只保留最近两次成功的摘要。'),
    SOURCES.map((s) => section(s.title, s.file, r[s.id], s.part, open))
  )
}

export async function fetchChanges(): Promise<{ state: 'done'; reply: HistoryReply } | { state: 'failed'; message: string }> {
  try {
    return { state: 'done', reply: await orca.plugin.request('history.get') }
  } catch (error) {
    return { state: 'failed', message: failure(error) }
  }
}
