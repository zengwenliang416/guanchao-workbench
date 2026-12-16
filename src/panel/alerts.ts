// The panel's view of the alerts the worker keeps: the line under the market bar and the list.
// The panel reports the prices it shows (`observePrices`); the worker alone decides what is new,
// stores it and sends the system notification, so a crossing seen while the panel was closed is
// not alerted again when it opens.
import { KIND_ZH, type Alert, type PriceObservation } from '../alerts/model'
import type { TabId } from '../protocol'
import { closeSheet, failure, openSheet } from './common'
import { h } from './dom'

let list: Alert[] = []
let unread = 0
let readUpTo = ''
let changed: () => void = () => {}
let goTo: (tab: TabId, key: string) => void = () => {}

const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** `onChange`: redraw the line under the market bar. `open`: show the evidence page for a code. */
export function startAlerts(onChange: () => void, open: (tab: TabId, key: string) => void): void {
  changed = onChange
  goTo = open
  void refreshAlerts()
}

/** The worker said the list changed. */
export async function refreshAlerts(): Promise<void> {
  try {
    const v = await orca.plugin.request('alerts.get')
    list = v.list
    unread = v.unread
    readUpTo = v.readUpTo
  } catch (error) {
    console.warn(`读取提醒失败：${failure(error)}`)
  }
  changed()
}

/** Prices on screen now against their targets; the worker keeps which side each was on. */
export function observePrices(seen: PriceObservation[]): void {
  if (seen.length === 0) return
  void orca.plugin.request('alerts.observe', { seen }).catch((e: unknown) => console.warn(`上报价格失败：${failure(e)}`))
}

/** The line under the market bar: unread count and the way in; nothing while there has never been an alert. */
export function alertsLine(): HTMLElement | null {
  if (list.length === 0) return null
  return h(
    'div',
    { class: `alerts-line${unread > 0 ? ' has' : ''}` },
    h('button', { type: 'button', class: 'icon-btn link-btn', onClick: showAlerts }, unread > 0 ? `提醒 ${unread} 条未读` : `提醒 ${list.length} 条`, h('span', { class: 'dim' }, ' · 查看'))
  )
}

function showAlerts(): void {
  const before = readUpTo
  void orca.plugin.request('alerts.read').catch((e: unknown) => console.warn(`标记已读失败：${failure(e)}`))
  openSheet(
    '提醒',
    [h('span', { class: 'name' }, '提醒'), h('div', { class: 'sub' }, '只在自选的实时价首次穿越目标价及恢复时提醒；延迟、停滞或失效的报价不触发。面板关着时，后台按设了目标价的自选每分钟盯一次（开市时）。')],
    [
      h(
        'ul',
        { class: 'al-list' },
        list.map((a) =>
          h(
            'li',
            { class: `al al-${a.kind}${a.at > before ? ' new' : ''}` },
            h('div', { class: 'al-head' }, h('span', { class: 'tag' }, KIND_ZH[a.kind]), h('b', {}, a.name), h('span', { class: 'mono dim' }, a.key), h('span', { class: 'grow' }), h('span', { class: 'num dim' }, clock.format(new Date(a.at)))),
            h('p', {}, a.text),
            h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => (closeSheet(), goTo(a.evidence.tab, a.key)) }, `看证据：${a.evidence.label}`)
          )
        )
      )
    ]
  )
}
