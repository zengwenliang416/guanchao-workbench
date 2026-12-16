// 研究卡片 tab: a card list (left when wide, a switcher on top when narrow) and the chosen card as
// a reader: its identity header, K-line chart and 财报红旗 checks, a strip of
// its sections that follows the scroll, the conclusion first, warnings and [事实] tags marked, and
// the sources folded away.
import { cardMarket, outline, pickSection, type Outline, type Section } from '../research/outline'
import type { QuoteRequest, ResearchCard, ResearchData, ResearchItem, TabLoad } from '../protocol'
import { parseMarkdown } from '../shared/markdown'
import { h, icon, type Child } from './dom'
import { failure, failedState, keptBanner, loadingState, pageGuide, problemState, tabHead, timeLine, type Failed, type Shell, type TabView } from './common'
import { createKline, type Kline } from './kline'
import { liveOf, liveSummary } from './live'
import { lookupButton } from './lookup'
import { logo } from './logos'
import { createRedflags, type RedflagsBlock } from './redflags'
import { inline, renderBlocks } from './markdown'
import { setUi, ui } from './state'

type Load = { state: 'loading' } | { state: 'done'; result: TabLoad<ResearchData> } | { state: 'failed'; message: string }
type Card = { state: 'loading'; file: string } | { state: 'done'; card: ResearchCard; outline: Outline | null } | { state: 'failed'; file: string; message: string }

/** The newest card first; cards without a date last. */
function newestFirst(items: readonly ResearchItem[]): ResearchItem[] {
  return [...items].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))
}

export function createResearchTab(shell: Shell): TabView {
  let load: Load = { state: 'loading' }
  let card: Card | null = null
  let started = false
  let drawn = false
  let refreshing = false
  const el = h('div', { class: 'tab-body' })
  let liveSlot: HTMLElement | null = null
  let chart: { code: string; kline: Kline } | null = null
  let flags: { code: string; block: RedflagsBlock } | null = null

  const items = () => (load.state === 'done' && load.result.status === 'ok' ? newestFirst(load.result.data.items) : [])
  const current = (): ResearchItem | null => items().find((i) => i.file === ui().research.file) ?? items().find((i) => i.fileProblem === null) ?? null

  let kept: Failed | null = null

  async function fetchIndex(): Promise<void> {
    try {
      load = { state: 'done', result: await orca.plugin.request('research.get') }
      kept = null
    } catch (error) {
      if (load.state === 'done') kept = { message: failure(error), at: new Date() }
      else load = { state: 'failed', message: failure(error) }
    }
    const item = current()
    if (item && item.fileProblem === null) await fetchCard(item.file)
    else render()
    shell.quoteItemsChanged()
  }

  async function fetchCard(file: string): Promise<void> {
    card = { state: 'loading', file }
    render()
    try {
      const got = await orca.plugin.request('research.card', { file })
      card = { state: 'done', card: got, outline: got.status === 'ok' ? outline(parseMarkdown(got.markdown)) : null }
    } catch (error) {
      card = { state: 'failed', file, message: failure(error) }
    }
    render()
  }

  function choose(item: ResearchItem): void {
    setUi((u) => ({ ...u, research: { file: item.file, section: null } }))
    card = null
    shell.quoteItemsChanged()
    if (item.fileProblem === null) void fetchCard(item.file)
    else render()
  }

  async function refresh(): Promise<void> {
    if (refreshing) return
    refreshing = true
    render()
    try {
      await orca.plugin.request('tab.reload', { tab: 'research' })
      shell.overviewChanged()
    } catch (error) {
      console.warn(`刷新失败：${failure(error)}`)
    }
    refreshing = false
    await fetchIndex()
  }

  // ---- card list and switcher ------------------------------------------------------------------

  function list(all: ResearchItem[], chosen: ResearchItem | null): HTMLElement {
    return h(
      'nav',
      { class: 'cards', 'aria-label': '研究卡片' },
      all.map((i) =>
        h(
          'button',
          { type: 'button', class: 'card-item', 'aria-current': i === chosen ? 'true' : 'false', onClick: () => choose(i) },
          h('span', { class: 'ci-top' }, logo(cardMarket(i.code), i.code, i.name, 'md'), h('span', { class: 'name' }, i.name), h('span', { class: 'mono dim' }, i.code)),
          i.one_liner ? h('span', { class: 'ci-line' }, i.one_liner) : null,
          h('span', { class: 'ci-meta' }, i.updated ? `更新 ${i.updated}` : '没有更新时间', i.fileProblem ? h('span', { class: 'bad' }, ` · 文件被拒绝：${i.fileProblem}`) : null)
        )
      )
    )
  }

  /** Narrow only, and only with more than one card: a row of tabs, one per card. */
  function switcher(all: ResearchItem[], chosen: ResearchItem | null): HTMLElement | null {
    if (all.length < 2) return null
    return h(
      'div',
      { class: 'rc-switch', role: 'tablist', 'aria-label': '研究卡片' },
      all.map((i) => h('button', { type: 'button', role: 'tab', class: 'switch-tab', 'aria-selected': String(i === chosen), onClick: () => choose(i) }, logo(cardMarket(i.code), i.code, i.name, 'sm'), i.name, h('span', { class: 'mono' }, i.code)))
    )
  }

  // ---- reader ----------------------------------------------------------------------------------

  /** The chosen card's chart, kept across redraws so its zoom and interval stay; shown only when the bars have the code. */
  function klineOf(item: ResearchItem): HTMLElement {
    if (chart?.code !== item.code) {
      chart?.kline.dispose()
      chart = { code: item.code, kline: createKline(item.code, 'hide', cardMarket(item.code)) }
    }
    return chart.kline.el
  }

  /** The chosen card's red-flag checks, kept across redraws so an opened row stays open. */
  function flagsOf(item: ResearchItem): RedflagsBlock {
    if (flags?.code !== item.code) {
      flags?.block.dispose()
      flags = { code: item.code, block: createRedflags(item.code) }
    }
    return flags.block
  }

  function header(item: ResearchItem, o: Outline | null): HTMLElement {
    const market = cardMarket(item.code)
    liveSlot = h('span', { class: 'rc-live' }, market ? liveSummary(liveOf(market, item.code)) : null)
    return h(
      'header',
      { class: 'rc-head' },
      logo(market, item.code, item.name, 'lg'),
      h('div', { class: 'rc-id' }, h('span', { class: 'rc-name' }, item.name), h('span', { class: 'rc-code mono' }, item.code), market ? lookupButton(() => shell.lookup({ market, symbol: item.code, name: item.name }, 'research')) : null),
      item.one_liner ? h('p', { class: 'rc-line' }, item.one_liner) : o?.title ? h('p', { class: 'rc-line' }, o.title) : null,
      h('div', { class: 'rc-meta num' }, item.updated ? h('span', {}, '更新 ', h('b', {}, item.updated)) : null, market ? liveSlot : null)
    )
  }

  function openSection(id: string): void {
    setUi((u) => ({ ...u, research: { ...u.research, section: id } }))
    render()
  }

  function toc(o: Outline, current: Section): HTMLElement | null {
    if (o.sections.length < 2) return null
    return h(
      'nav',
      { class: 'toc', role: 'tablist', 'aria-label': '章节' },
      o.sections.map((s) => h('button', { type: 'button', role: 'tab', class: `toc-chip ${s.kind}${s === current ? ' on' : ''}`, 'aria-selected': String(s === current), onClick: () => openSection(s.id) }, s.label))
    )
  }

  function section(s: Section): HTMLElement {
    return h('section', { class: `rc-sec ${s.kind === 'conclusion' ? 'conc' : s.kind}` }, h('h2', {}, inline(s.title)), renderBlocks(s.blocks))
  }

  /** One section at a time; the card's note on method only above the conclusion (the first page). */
  function cardBody(o: Outline, current: Section): Child[] {
    return [
      current === o.sections[0] && o.lead.length > 0 ? h('div', { class: 'rc-lead' }, renderBlocks(o.lead)) : null,
      section(current),
      o.sources ? h('details', { class: 'rc-sources' }, h('summary', {}, `来源（${o.sources.length} 条）`), h('ol', {}, o.sources.map((s) => h('li', {}, s)))) : null
    ]
  }

  /** Brings the chosen tab into the strip's visible part. */
  function revealChosen(reader: HTMLElement): void {
    const chip = reader.querySelector<HTMLElement>('.toc-chip.on')
    const strip = chip?.parentElement
    if (!chip || !strip) return
    if (chip.offsetLeft < strip.scrollLeft || chip.offsetLeft + chip.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = chip.offsetLeft - 16
  }

  function readerView(all: ResearchItem[], chosen: ResearchItem | null): HTMLElement {
    const reader = h('div', { class: 'reader' })
    const top = switcher(all, chosen)
    if (!chosen) {
      reader.append(h('div', { class: 'state dim' }, icon('file'), h('p', {}, '没有能打开的卡片')))
      return reader
    }
    let body: Child
    if (chosen.fileProblem) body = h('div', { class: 'state' }, icon('alert'), h('h2', {}, '不打开这个文件'), h('p', {}, chosen.fileProblem), h('code', {}, chosen.file))
    else if (card === null || card.state === 'loading') body = loadingState()
    else if (card.state === 'failed') body = failedState(card.message, () => void fetchCard(chosen.file))
    else if (card.card.status === 'rejected') body = h('div', { class: 'state' }, icon('alert'), h('h2', {}, '不打开这个文件'), h('p', {}, card.card.reason), h('code', {}, card.card.file))
    else if (card.card.status === 'missing') body = h('div', { class: 'state' }, icon('alert'), h('h2', {}, '卡片文件不存在'), h('code', {}, card.card.file))
    else body = null
    const o = card?.state === 'done' ? card.outline : null
    const current = o && body === null ? pickSection(o, ui().research.section) : null
    if (o && current === null && body === null) body = h('div', { class: 'state dim' }, h('p', {}, '这张卡片没有内容'))
    const redflags = flagsOf(chosen)
    reader.append(...([top, header(chosen, o), klineOf(chosen), redflags.el, o && current ? toc(o, current) : null, h('article', { class: 'md rc-body' }, body ?? (o && current ? cardBody(o, current) : null))].filter(Boolean) as HTMLElement[]))
    return reader
  }

  function render(): void {
    const result = load.state === 'done' && load.result.status === 'ok' ? load.result : null
    const head = tabHead('研究卡片', refreshing, () => void refresh(), result ? timeLine('最近更新', result.asOf, [h('span', {}, `${result.data.items.length} 张卡片`)], shell.marketsOf('research')) : null, kept ? keptBanner(kept, () => void fetchIndex()) : null)
    const guide = pageGuide('research', '卡片正文按 research/ 下的 Markdown；卡片头的报价只在该市场交易时拉取，旧报价会标明已失效。', [
      '数据时间按卡片所在市场的交易日判断是否过期，混有美股时任一市场超过 2 个交易日都标「数据过期」。',
      'K 线的「图表截止」是最后一根 K 线的日期，和报价时间、卡片更新时间各自标注。',
      '只请求当前打开这张卡片的代码的实时价。'
    ])
    let main: Child
    if (load.state === 'loading') main = loadingState()
    else if (load.state === 'failed') main = failedState(load.message, () => void fetchIndex())
    else if (load.result.status !== 'ok') main = problemState(load.result, ' research/index.json')
    else if (load.result.data.items.length === 0) main = h('div', { class: 'state' }, icon('file'), h('h2', {}, '还没有研究卡片'), h('p', {}, 'index.json 是空的。'))
    else {
      const all = items()
      const chosen = current()
      main = h('div', { class: `rs${all.length > 1 ? ' many' : ''}` }, list(all, chosen), readerView(all, chosen))
      if (!drawn) {
        drawn = true
        shell.firstDraw('research')
      }
    }
    el.replaceChildren(guide, head, h('div', { class: 'tab-main' }, main))
    const reader = el.querySelector<HTMLElement>('.reader')
    if (reader) revealChosen(reader)
  }

  return {
    el,
    show() {
      if (started) return
      started = true
      render()
      void fetchIndex()
    },
    changed() {
      if (started) void fetchIndex()
    },
    quoteItems(): QuoteRequest[] {
      const item = current()
      const market = item ? cardMarket(item.code) : null
      return item && market ? [{ market, symbol: item.code }] : []
    },
    liveChanged() {
      const item = current()
      const market = item ? cardMarket(item.code) : null
      if (liveSlot && item && market) liveSlot.replaceChildren(h('span', {}, liveSummary(liveOf(market, item.code))))
    }
  }
}
