// The panel: an HTML page in Orca's isolated frame. A strip of five equal tabs over the open tab's
// page; each page's title carries its data time and 数据过期, the strip only a mark when a tab's
// data is stale, wrong or missing. Colours come from Orca's theme variables (see panel/style.ts).
import { QuotePoller } from './market/poller'
import { TABS, type Market, type Overview, type TabId } from './protocol'
import { closeSheet, failure, sheetMount, type Shell, type TabView } from './panel/common'
import { openLookup, type LookupPart, type LookupTarget } from './panel/lookup'
import { h } from './panel/dom'
import { createCallsTab } from './panel/calls'
import { createHidivTab } from './panel/hidiv'
import { barsChanged, themeChanged } from './panel/kline'
import { createMacroTab } from './panel/macro'
import { logosChanged } from './panel/logos'
import { applyQuotes, marketBar, quotesFailed, resetQuotes, setMarketsInfo, setRetry, staleBy, staleWhy, status } from './panel/live'
import { redflagsChanged } from './panel/redflags'
import { alertsLine, observePrices, refreshAlerts, startAlerts } from './panel/alerts'
import { createResearchTab } from './panel/research'
import { createWatchTab } from './panel/watchlist'
import { loadUi, setUi, ui } from './panel/state'
import { STYLE } from './panel/style'
import { beijingDay } from './shared/time'

const TITLES: Record<TabId, string> = { hidiv: '高股息', watch: '自选', research: '研究卡片', macro: '宏观日历', calls: '电话会' }

/** How often the market bar redraws so open, closed and the next open follow the clock; a new Beijing day also re-judges 数据过期. A visible panel also tells the worker it is still showing, so the hidden-panel watch stays off. */
const BAR_TICK_MS = 30_000

let overview: Overview | null = null
/** After 联查 sent the person to another page: the page and the instrument to come back to. */
let returnTo: { tab: TabId; target: LookupTarget; part: LookupPart } | null = null
const firstDrawn = new Set<TabId>()
let today = beijingDay(new Date())

const strip = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '观潮投研工作台' })
const bar = h('div')
const stage = h('div', { class: 'stage', role: 'tabpanel', id: 'stage' })

const WATCH_MARKETS: Market[] = ['A', 'US', 'FUT', 'CRYPTO']
const marketsOf = (tab: TabId): Market[] => (tab === 'watch' ? WATCH_MARKETS : (overview?.[tab]?.markets ?? (tab === 'calls' ? [] : tab === 'macro' ? ['A', 'US'] : ['A'])))

const shell: Shell = {
  overviewChanged: () => void loadOverview(),
  quoteItemsChanged: () => setItems(),
  openResearch(file) {
    setUi((u) => ({ ...u, research: { file, section: null } }))
    select('research')
    views.research.changed()
  },
  lookup(target, part) {
    const from = ui().tab
    const leave = (go: () => void, to: LookupPart) => {
      returnTo = { tab: from, target, part: to }
      closeSheet()
      go()
    }
    openLookup(target, part, {
      openResearch: (file) => leave(() => shell.openResearch(file), 'research'),
      openCall: (file) =>
        leave(() => {
          setUi((u) => ({ ...u, calls: { ...u.calls, file } }))
          select('calls')
          views.calls.changed()
        }, 'calls')
    })
  },
  firstDraw(tab) {
    if (firstDrawn.has(tab)) return
    firstDrawn.add(tab)
    const ms = Math.round(performance.now())
    void orca.plugin.request('panel.firstDraw', { tab, ms, visible: document.visibilityState === 'visible' }).catch((e: Error) => console.warn(`上报首屏耗时失败：${e.message}`))
  },
  marketsOf
}

const views: Record<TabId, TabView> = {
  hidiv: createHidivTab(shell),
  watch: createWatchTab(shell),
  research: createResearchTab(shell),
  macro: createMacroTab(shell),
  calls: createCallsTab(shell)
}

const poller = new QuotePoller({
  request: (items) => orca.plugin.request('quotes.get', { items }),
  visible: () => document.visibilityState === 'visible',
  isOpen: (market) => status(market).state === 'open',
  schedule: (fn, ms) => {
    const timer = setTimeout(fn, ms)
    return () => clearTimeout(timer)
  },
  onReply: (reply) => {
    applyQuotes(reply)
    liveChanged()
  },
  onError: (error, markets) => {
    quotesFailed(markets, failure(error))
    liveChanged()
  }
})
setRetry(() => poller.retryNow())

/** The codes the open page shows now are the codes asked for: a filter change changes both. */
let itemsKey = ''
function setItems(): void {
  const items = views[ui().tab].quoteItems()
  const key = items.map((i) => `${i.market}:${i.symbol}`).sort().join(',')
  if (key !== itemsKey) resetQuotes()
  itemsKey = key
  poller.setItems(items)
}

function backLine(): HTMLElement | null {
  const r = returnTo
  if (!r || r.tab === ui().tab) return null
  return h(
    'div',
    { class: 'back-line' },
    h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => {
      returnTo = null
      select(r.tab)
      shell.lookup(r.target, r.part)
    } }, `← 返回${TITLES[r.tab]}（筛选不变）· ${r.target.name ?? r.target.symbol} 联查`)
  )
}

function drawBar(): void {
  const line = alertsLine()
  const back = backLine()
  bar.replaceChildren(marketBar(marketsOf(ui().tab)), ...(line ? [line] : []), ...(back ? [back] : []))
}

function liveChanged(): void {
  drawBar()
  const view = views[ui().tab]
  view.liveChanged()
  observePrices(view.observations?.() ?? [])
}

async function loadMarkets(): Promise<void> {
  try {
    setMarketsInfo(await orca.plugin.request('markets.get'))
  } catch (error) {
    console.warn(`读取交易日历失败：${failure(error)}`)
  }
  liveChanged()
  renderStrip()
  setItems()
}

function mark(tab: TabId): HTMLElement | null {
  const s = overview?.[tab]
  if (!s) return null
  if (s.status === 'missing') return h('span', { class: 'tab-mark', title: '还没有数据' }, h('span', { class: 'sr' }, '，还没有数据'))
  if (s.status === 'invalid') return h('span', { class: 'tab-mark bad', title: '数据格式不对' }, h('span', { class: 'sr' }, '，数据格式不对'))
  const by = staleBy(s.asOf, s.markets)
  return by.length > 0 ? h('span', { class: 'tab-mark bad', title: `数据过期：${staleWhy(by)}` }, h('span', { class: 'sr' }, '，数据过期')) : null
}

function renderStrip(): void {
  const current = ui().tab
  const focused = strip.contains(document.activeElement)
  strip.replaceChildren(
    ...TABS.map((tab) =>
      h(
        'button',
        { type: 'button', role: 'tab', id: `tab-${tab}`, class: 'tab', 'aria-selected': String(current === tab), 'aria-controls': 'stage', tabindex: current === tab ? '0' : '-1', onClick: () => select(tab) },
        h('span', { class: 'tab-name' }, TITLES[tab]),
        mark(tab)
      )
    )
  )
  stage.setAttribute('aria-labelledby', `tab-${current}`)
  if (focused) strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}

strip.addEventListener('keydown', (e) => {
  const at = TABS.indexOf(ui().tab)
  const next = e.key === 'ArrowRight' ? (at + 1) % TABS.length : e.key === 'ArrowLeft' ? (at + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1
  if (next < 0) return
  e.preventDefault()
  select(TABS[next])
  strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
})

async function loadOverview(): Promise<void> {
  try {
    overview = await orca.plugin.request('overview.get')
  } catch (error) {
    console.warn(`读取各标签页状态失败：${failure(error)}`)
  }
  renderStrip()
  drawBar()
}

/** Each page's scrolled boxes as it was left, restored when it is shown again. */
const scrolls = new Map<TabId, [Element, number, number][]>()

function saveScroll(tab: TabId): void {
  const kept: [Element, number, number][] = []
  for (const el of Array.from(views[tab].el.querySelectorAll('*'))) if (el.scrollTop > 0 || el.scrollLeft > 0) kept.push([el, el.scrollTop, el.scrollLeft])
  scrolls.set(tab, kept)
}

function restoreScroll(tab: TabId): void {
  for (const [el, top, left] of scrolls.get(tab) ?? []) {
    if (!el.isConnected) continue
    el.scrollTop = top
    el.scrollLeft = left
  }
}

function select(tab: TabId): void {
  if (returnTo?.tab === tab) returnTo = null
  const from = ui().tab
  if (stage.firstChild) saveScroll(from)
  setUi((u) => ({ ...u, tab }))
  renderStrip()
  stage.replaceChildren(views[tab].el)
  views[tab].show()
  restoreScroll(tab)
  drawBar()
  setItems()
}

/** A new Beijing day or the page shown again: 数据过期 and the market states may have changed. */
function rejudge(): void {
  today = beijingDay(new Date())
  renderStrip()
  liveChanged()
}

function tellVisibility(): void {
  void orca.plugin.request('panel.visible', { visible: document.visibilityState === 'visible' }).catch((e: Error) => console.warn(`告知后台面板可见状态失败：${e.message}`))
}

async function start(): Promise<void> {
  const style = document.createElement('style')
  style.textContent = STYLE
  document.head.append(style)
  document.title = '观潮投研工作台'
  document.documentElement.lang = 'zh-CN'
  document.body.replaceChildren(strip, bar, stage, sheetMount())
  orca.plugin.on('tab.changed', ({ tab }) => {
    for (const t of tab === null ? TABS : [tab, 'watch' as const]) views[t].changed()
    void loadOverview()
  })
  orca.plugin.on('markets.changed', () => void loadMarkets())
  orca.plugin.on('logos.changed', logosChanged)
  orca.plugin.on('history.changed', () => views.watch.changed())
  orca.plugin.on('alerts.changed', () => void refreshAlerts())
  orca.plugin.on('bars.changed', barsChanged)
  orca.plugin.on('redflags.changed', () => {
    redflagsChanged()
    views.hidiv.changed()
  })
  orca.on('theme', () => themeChanged())
  document.addEventListener('visibilitychange', () => {
    tellVisibility()
    if (document.visibilityState === 'visible') rejudge()
    poller.visibilityChanged()
  })
  setInterval(() => {
    if (beijingDay(new Date()) !== today) rejudge()
    else drawBar()
    if (document.visibilityState === 'visible') tellVisibility()
  }, BAR_TICK_MS)
  renderStrip()
  startAlerts(drawBar, (tab) => select(tab))
  await loadUi()
  select(ui().tab)
  tellVisibility()
  void loadOverview()
  void loadMarkets()
}

void start()
