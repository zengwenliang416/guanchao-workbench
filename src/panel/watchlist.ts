// 自选 tab: the cross-market watchlist, and 数据对比 (the newest 高股息 file and red-flag index
// compared with the ones before).
import type { PriceObservation } from '../alerts/model'
import { watchKey } from '../watch/model'
import { openBrief } from './brief'
import { changesView, fetchChanges } from './changes'
import { pageGuide, type Shell, type TabView } from './common'
import { h } from './dom'
import type { Live } from './live'
import { setUi, ui, type WatchPage } from './state'
import { createWatchPage } from './watch'

/** A price against its target for the alerts: only a fresh quote from an undelayed source counts. */
function observation(key: string, name: string, target: number, live: Live): PriceObservation {
  const q = live.kind === 'quote' ? live.quote : null
  return { key, name, target, price: q?.price ?? null, quoteTime: q?.time ?? null, usable: q !== null && q.delayMinutes === 0, evidence: { tab: 'watch', label: '自选' } }
}

const PAGES: { id: WatchPage; label: string }[] = [
  { id: 'watch', label: '自选' },
  { id: 'changes', label: '数据对比' }
]

export function createWatchTab(shell: Shell): TabView {
  let started = false
  const el = h('div', { class: 'tab-body' })
  const page = () => ui().watch.page

  const watch = createWatchPage({
    itemsChanged: () => shell.quoteItemsChanged(),
    lookup: (market, symbol, name) => shell.lookup({ market, symbol, name }, market === 'A' ? 'hidiv' : 'research'),
    extra: () => h('div', { class: 'w-tools' }, h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => openBrief(watch.rows()) }, '导出盘前简报…'))
  })

  const change = (next: WatchPage) => {
    setUi((u) => ({ ...u, watch: { page: next } }))
    render()
    shell.quoteItemsChanged()
  }

  const watchGuide = () =>
    pageGuide('watch', '自选按「市场 + 代码」保存在插件存储里；只给这一页上的条目、且只在该市场交易时取价。', [
      '时钟按各交易所当地时间：A 股上海、美股纽约、CME 期货芝加哥（Globex 时段按芝加哥时间公布）、加密货币 UTC；北京时间在最前。',
      '「报价」是来源给出的成交时间；来源不给时间时（Kraken）写「抓取」，是插件取到这次价格的时间。来源本身延迟的标「延迟」。',
      '目标价自己填，不填就不算差、也不提醒。',
      '「差」= 实时价 ÷ 目标价 − 1，只用新鲜的实时价算；旧价、获取失败、休市和没有报价时写「暂停」，也不标「实时≤目标」。'
    ])

  const changesGuide = () =>
    pageGuide('changes', '对比高股息和财报红旗最近两次成功读到的文件；只存摘要，不存全文。', [
      '后台每次读到这两份文件就按文件自己的数据时间记一份摘要（是否通过、每股分红、股息率、红旗项数），只留最近两次。',
      '文件缺失或格式不对的那次不记录；两次口径不同（字段或阈值变了）时，不把缺少的条目算作剔除。',
      '开始记录之前的历史没法从 latest 文件还原。点一行打开这一只的联查。'
    ])

  function switcher(): HTMLElement {
    const now = page()
    return h(
      'div',
      { class: 'bar mc-pages' },
      h('div', { class: 'seg', role: 'tablist', 'aria-label': '自选' }, PAGES.map((p) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(p.id === now), 'aria-pressed': String(p.id === now), onClick: () => change(p.id) }, p.label)))
    )
  }

  let changes: Parameters<typeof changesView>[0] = { state: 'loading' }
  async function loadChanges(): Promise<void> {
    changes = await fetchChanges()
    if (page() === 'changes') render()
  }

  function render(): void {
    if (page() === 'changes') {
      el.replaceChildren(changesGuide(), switcher(), h('div', { class: 'tab-main' }, changesView(changes, () => void loadChanges(), (t, part) => shell.lookup(t, part))))
      if (changes.state === 'loading') void loadChanges()
      return
    }
    el.replaceChildren(watchGuide(), switcher(), h('div', { class: 'tab-main' }, watch.el))
    watch.render()
    shell.firstDraw('watch')
  }

  return {
    el,
    show() {
      if (started) return
      started = true
      render()
    },
    changed() {
      if (!started) return
      watch.filesChanged()
      void loadChanges()
    },
    quoteItems() {
      return page() === 'watch' ? watch.quoteItems() : []
    },
    liveChanged() {
      if (started && page() === 'watch') watch.liveChanged()
    },
    observations() {
      if (page() !== 'watch') return []
      return watch.rows().flatMap((r) => (r.item.target !== null ? [observation(watchKey(r.item), r.name, r.item.target, r.live)] : []))
    }
  }
}
