// 电话会 tab: the calls grouped by stock (left when wide, a switcher on top when narrow) and the
// chosen call's machine transcript: its source, a warning that stays on top, a filter by part and a
// search. The transcript is drawn once per load in chunks the browser lays out only near the view;
// filtering flips one attribute and search paints CSS highlights, so neither rebuilds the text.
// Above it, two pages: the summary, whose [@HH:MM:SS] citations jump to their segment, and the transcript.
import { categories, citedSegment, clock, findMatches, firstPage, inFilter, type CallFilter, type CallPage, type Category, type Match } from '../calls/model'
import type { CallReply, CallsData, CallsItem, CallSummary, CallTranscript, QuoteRequest, ResearchData, TabLoad } from '../protocol'
import { cardMarket } from '../research/outline'
import { parseMarkdown } from '../shared/markdown'
import { renderBlocks } from './markdown'
import { formatTime } from '../shared/time'
import { count, h, icon, type Child } from './dom'
import { failure, failedState, keptBanner, loadingState, pageGuide, problemState, tabHead, type Failed, type Shell, type TabView } from './common'
import { lookupButton } from './lookup'
import { logo } from './logos'
import { setUi, ui } from './state'

type Load = { state: 'loading' } | { state: 'done'; result: TabLoad<CallsData> } | { state: 'failed'; message: string }
type Call = { state: 'loading'; file: string } | { state: 'done'; reply: CallReply; view: TranscriptView | null; pages: Pages | null } | { state: 'failed'; file: string; message: string }

/** The 总结 / 文字稿 switch of one loaded call, drawn once and flipped in place so each page keeps its scroll. */
type Pages = { tabs: HTMLElement; back: HTMLElement; summary: HTMLElement; attach(pane: HTMLElement): void }

const FILTER_NAMES: Record<CallFilter, string> = { all: '全部', prepared: '公司发言', qa: '问答' }
const PAGE_NAMES: Record<CallPage, string> = { summary: '总结', transcript: '文字稿' }
const PREVIEW_CHARS = 160
const CHUNK_ROWS = 40
const HIT = 'call-hit'
const HIT_NOW = 'call-hit-now'
// TypeScript's DOM lib declares HighlightRegistry without the Map methods the browser gives it.
const highlights = CSS.highlights as unknown as Map<string, Highlight>

/** Stocks whose newest call is newest first; within a stock, newest call first. */
export function groupCalls(items: readonly CallsItem[]): { ticker: string; items: CallsItem[] }[] {
  const groups = new Map<string, CallsItem[]>()
  for (const item of [...items].sort((a, b) => b.call_date.localeCompare(a.call_date))) groups.set(item.ticker, [...(groups.get(item.ticker) ?? []), item])
  return [...groups].map(([ticker, list]) => ({ ticker, items: list }))
}

/** The transcript's text as drawn once, and the search state over it. */
type TranscriptView = {
  body: HTMLElement
  bar: HTMLElement
  apply(filter: CallFilter): void
  search(query: string): void
  query(): string
  /** Shows segment `i`, dropping a filter that hides it, scrolled into view and flashed. */
  reveal(i: number): void
}

function transcriptView(t: CallTranscript, file: string): TranscriptView {
  const started = performance.now()
  const cats = categories(t.segments)
  const texts = t.segments.map((s) => s.text)
  const nodes: Text[] = []
  const rows: HTMLElement[] = []
  const body = h('div', { class: 'cl-body', 'data-filter': ui().calls.filter })
  for (let at = 0; at < t.segments.length; at += CHUNK_ROWS) {
    const chunk = h('div', { class: 'cl-chunk' })
    const inChunk = new Set<Category>()
    t.segments.slice(at, at + CHUNK_ROWS).forEach((s, k) => {
      const cat = cats[at + k]
      inChunk.add(cat)
      const text = document.createTextNode(s.text)
      nodes.push(text)
      const tag = !s.section.known ? h('span', { class: 'seg-tag unknown' }, `未知：${s.section.raw}`) : s.section.value === 'operator' ? h('span', { class: 'seg-tag' }, 'Operator') : null
      const row = h('div', { class: `cl-seg c-${cat ?? 'unknown'}` }, h('span', { class: 'ts mono' }, clock(s.start)), h('div', { class: 'tx' }, tag, h('p', {}, text)))
      rows.push(row)
      chunk.append(row)
    })
    for (const cat of inChunk) chunk.classList.add(`has-${cat ?? 'unknown'}`)
    body.append(chunk)
  }

  const counts: Record<CallFilter, number> = { all: cats.length, prepared: cats.filter((c) => c === 'prepared').length, qa: cats.filter((c) => c === 'qa').length }
  let filter = ui().calls.filter
  let query = ''
  let matches: Match[] = []
  let now = 0

  const input = h('input', { type: 'search', placeholder: '搜索文字稿', 'aria-label': '搜索文字稿', spellcheck: 'false' }) as HTMLInputElement
  const tally = h('span', { class: 'hits num', 'aria-live': 'polite' })
  const step = (by: number) => () => {
    if (matches.length === 0) return
    now = (now + by + matches.length) % matches.length
    paint(true)
  }
  const prev = h('button', { type: 'button', class: 'icon-btn', title: '上一处（Shift+Enter）', onClick: step(-1) }, '↑')
  const next = h('button', { type: 'button', class: 'icon-btn', title: '下一处（Enter）', onClick: step(1) }, '↓')
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '按部分筛选' })
  const drawSeg = () =>
    seg.replaceChildren(
      ...(Object.keys(FILTER_NAMES) as CallFilter[]).map((f) =>
        h('button', { type: 'button', 'aria-pressed': String(f === filter), onClick: () => view.apply(f) }, FILTER_NAMES[f], h('span', { class: 'count' }, count.format(counts[f])))
      )
    )
  input.addEventListener('input', () => view.search(input.value))
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    step(e.shiftKey ? -1 : 1)()
  })
  const bar = h('div', { class: 'bar cl-bar' }, seg, h('label', { class: 'field' }, icon('search'), input), h('span', { class: 'hit-nav' }, tally, prev, next))

  function range(m: Match): Range {
    const r = new Range()
    r.setStart(nodes[m.segment], m.from)
    r.setEnd(nodes[m.segment], m.to)
    return r
  }

  function paint(scroll: boolean): void {
    highlights.set(HIT, new Highlight(...matches.map(range)))
    highlights.set(HIT_NOW, matches.length ? new Highlight(range(matches[now])) : new Highlight())
    tally.textContent = query.trim() === '' ? '' : matches.length === 0 ? '没有匹配' : `${now + 1} / ${count.format(matches.length)}`
    prev.toggleAttribute('disabled', matches.length === 0)
    next.toggleAttribute('disabled', matches.length === 0)
    if (scroll && matches.length) rows[matches[now].segment].scrollIntoView({ block: 'center' })
  }

  function rematch(): void {
    const t0 = performance.now()
    matches = findMatches(texts, query, (i) => inFilter(filter, cats[i]))
    now = 0
    paint(true)
    if (query.trim()) console.info(`电话会搜索「${query}」：${matches.length} 处，用时 ${(performance.now() - t0).toFixed(1)} ms`)
  }

  const view: TranscriptView = {
    body,
    bar,
    apply(f) {
      filter = f
      body.dataset.filter = f
      setUi((u) => ({ ...u, calls: { ...u.calls, filter: f } }))
      drawSeg()
      rematch()
    },
    search(q) {
      query = q
      if (input.value !== q) input.value = q
      rematch()
    },
    query: () => query,
    reveal(i) {
      if (!inFilter(filter, cats[i])) view.apply('all')
      body.querySelector('.cl-seg.flash')?.classList.remove('flash')
      void rows[i].offsetWidth
      rows[i].classList.add('flash')
      rows[i].scrollIntoView({ block: 'center' })
    }
  }
  drawSeg()
  paint(false)
  requestAnimationFrame(() => console.info(`电话会「${file}」：${t.segments.length} 段建好并进入页面用时 ${(performance.now() - started).toFixed(1)} ms`))
  return view
}

export function createCallsTab(shell: Shell): TabView {
  let load: Load = { state: 'loading' }
  let call: Call | null = null
  let researchFiles = new Map<string, string>()
  let started = false
  let drawn = false
  let refreshing = false
  const el = h('div', { class: 'tab-body' })
  let currentPage: CallPage = 'transcript'

  const items = () => (load.state === 'done' && load.result.status === 'ok' ? groupCalls(load.result.data.items).flatMap((g) => g.items) : [])
  const current = (): CallsItem | null => items().find((i) => i.file === ui().calls.file) ?? items().find((i) => i.fileProblem === null) ?? null

  async function fetchResearch(): Promise<void> {
    try {
      const got: TabLoad<ResearchData> = await orca.plugin.request('research.get')
      researchFiles = new Map(got.status === 'ok' ? got.data.items.filter((i) => i.fileProblem === null).map((i) => [i.code, i.file]) : [])
    } catch (error) {
      console.warn(`读取研究卡片目录失败：${failure(error)}`)
    }
  }

  let kept: Failed | null = null

  async function fetchIndex(): Promise<void> {
    try {
      const [result] = await Promise.all([orca.plugin.request('calls.get'), fetchResearch()])
      load = { state: 'done', result }
      kept = null
    } catch (error) {
      if (load.state === 'done') kept = { message: failure(error), at: new Date() }
      else load = { state: 'failed', message: failure(error) }
    }
    const item = current()
    if (item && item.fileProblem === null) await fetchCall(item.file)
    else render()
  }

  async function fetchCall(file: string): Promise<void> {
    const query = call?.state === 'done' ? (call.view?.query() ?? '') : ''
    const previous = call?.state === 'done' && call.pages ? { state: 'done' as const, reply: call.reply, page: currentPage } : null
    call = { state: 'loading', file }
    render()
    try {
      const reply = await orca.plugin.request('calls.transcript', { file })
      const view = reply.status === 'ok' ? transcriptView(reply.transcript, file) : null
      const keep = previous?.state === 'done' && previous.reply.status === 'ok' && previous.reply.file === file ? previous.page : null
      call = { state: 'done', reply, view, pages: reply.status === 'ok' && view ? pages(reply.transcript, reply.summary, view, keep) : null }
    } catch (error) {
      call = { state: 'failed', file, message: failure(error) }
    }
    render()
    if (call.state === 'done' && call.view && query) call.view.search(query)
  }

  function choose(item: CallsItem): void {
    setUi((u) => ({ ...u, calls: { ...u.calls, file: item.file } }))
    if (item.fileProblem === null) void fetchCall(item.file)
    else {
      call = null
      render()
    }
  }

  async function refresh(): Promise<void> {
    if (refreshing) return
    refreshing = true
    render()
    try {
      await orca.plugin.request('tab.reload', { tab: 'calls' })
      shell.overviewChanged()
    } catch (error) {
      console.warn(`刷新失败：${failure(error)}`)
    }
    refreshing = false
    await fetchIndex()
  }

  // ---- summary and pages ----------------------------------------------------------------------

  function summaryView(t: CallTranscript, summary: CallSummary, jump: (segment: number) => void): HTMLElement {
    if (summary.status === 'none') return h('div', { class: 'state dim cl-nosum' }, icon('file'), h('h2', {}, '还没有总结稿'), h('p', {}, '索引里给出 summary_file 后，这里会显示总结，并能从引用跳回文字稿。'))
    if (summary.status === 'missing') return h('div', { class: 'state dim cl-nosum' }, icon('file'), h('h2', {}, '还没有总结稿'), h('code', {}, summary.file))
    if (summary.status === 'rejected') return h('div', { class: 'state cl-nosum' }, icon('alert'), h('h2', {}, '不打开这个总结文件'), h('p', {}, summary.reason), h('code', {}, summary.file))
    const preview = (i: number) => {
      const text = t.segments.slice(i, i + 2).map((s) => s.text).join(' ')
      return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text
    }
    const article = h(
      'article',
      { class: 'md rc-body cl-summary' },
      renderBlocks(parseMarkdown(summary.markdown), (cite, sec) => {
        const i = citedSegment(t.segments, t.duration_sec, sec)
        if (i === null) return h('span', { class: 'cite bad mono', title: `引用失效：${cite} 不在文字稿的时间范围内` }, cite, ' 引用失效')
        return h('button', { type: 'button', class: 'cite mono', 'data-preview': preview(i), 'aria-label': `跳到文字稿 ${cite}`, onClick: () => jump(i) }, cite)
      })
    )
    const pop = h('div', { class: 'cite-pop', role: 'tooltip' })
    const show = (e: Event) => {
      const cite = (e.target as HTMLElement).closest<HTMLElement>('.cite[data-preview]')
      if (!cite) return
      const box = cite.getBoundingClientRect()
      pop.textContent = cite.dataset.preview ?? ''
      pop.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - 328))}px`
      pop.style.top = `${box.bottom + 6}px`
      pop.classList.add('on')
    }
    const hide = () => pop.classList.remove('on')
    article.addEventListener('mouseover', show)
    article.addEventListener('focusin', show)
    article.addEventListener('mouseout', hide)
    article.addEventListener('focusout', hide)
    article.append(pop)
    return article
  }

  function pages(t: CallTranscript, summary: CallSummary, view: TranscriptView, keep: CallPage | null): Pages {
    let pane: HTMLElement | null = null
    const scrollOf: Record<CallPage, number> = { summary: 0, transcript: 0 }
    let fromSummary = false
    const tabs = h('nav', { class: 'toc cl-pages', role: 'tablist', 'aria-label': '总结和文字稿' })
    const back = h('button', { type: 'button', class: 'icon-btn link-btn cl-back', onClick: () => open('summary') }, '← 返回总结')
    const drawTabs = () =>
      tabs.replaceChildren(
        ...(Object.keys(PAGE_NAMES) as CallPage[]).map((p) =>
          h('button', { type: 'button', role: 'tab', class: `toc-chip${p === currentPage ? ' on' : ''}`, 'aria-selected': String(p === currentPage), onClick: () => open(p) }, PAGE_NAMES[p])
        )
      )
    function open(page: CallPage): void {
      if (pane) scrollOf[currentPage] = pane.scrollTop
      if (page === 'summary') fromSummary = false
      currentPage = page
      drawTabs()
      back.hidden = !(page === 'transcript' && fromSummary)
      if (!pane) return
      pane.dataset.page = page
      pane.scrollTop = scrollOf[page]
    }
    const summaryEl = summaryView(t, summary, (i) => {
      open('transcript')
      fromSummary = true
      back.hidden = false
      view.reveal(i)
    })
    currentPage = keep ?? firstPage(summary)
    drawTabs()
    back.hidden = true
    return {
      tabs,
      back,
      summary: summaryEl,
      attach(el) {
        pane = el
        el.dataset.page = currentPage
      }
    }
  }

  // ---- list and switcher -----------------------------------------------------------------------

  function list(chosen: CallsItem | null, all: CallsItem[]): HTMLElement {
    return h(
      'nav',
      { class: 'cards', 'aria-label': '电话会' },
      groupCalls(all).map((g) =>
        h(
          'section',
          { class: 'cl-group' },
          h('h3', { class: 'cl-group-head' }, logo(cardMarket(g.ticker), g.ticker, null, 'md'), h('span', { class: 'mono' }, g.ticker), h('span', { class: 'dim num' }, `${g.items.length} 场`)),
          g.items.map((i) =>
            h(
              'button',
              { type: 'button', class: 'card-item cl-item', 'aria-current': i === chosen ? 'true' : 'false', onClick: () => choose(i) },
              h('span', { class: 'ci-top' }, h('span', { class: 'name mono' }, i.period), h('span', { class: 'grow' }), h('span', { class: 'dim num' }, i.call_date)),
              i.fileProblem ? h('span', { class: 'ci-meta bad' }, `文件被拒绝：${i.fileProblem}`) : null
            )
          )
        )
      )
    )
  }

  function switcher(chosen: CallsItem | null, all: CallsItem[]): HTMLElement | null {
    if (all.length < 2) return null
    return h(
      'div',
      { class: 'rc-switch', role: 'tablist', 'aria-label': '电话会' },
      all.map((i) => h('button', { type: 'button', role: 'tab', class: 'switch-tab', 'aria-selected': String(i === chosen), onClick: () => choose(i) }, logo(cardMarket(i.ticker), i.ticker, null, 'sm'), h('span', { class: 'mono' }, `${i.ticker} ${i.period}`)))
    )
  }

  // ---- transcript ------------------------------------------------------------------------------

  function sourceBadge(t: CallTranscript): HTMLElement {
    if (t.source_type === null) return h('span', { class: 'src-badge none' }, '来源类型未注明')
    if (!t.source_type.known) return h('span', { class: 'src-badge none' }, `来源类型：${t.source_type.raw}（未知）`)
    return t.source_type.value === 'third_party' ? h('span', { class: 'src-badge third' }, '第三方转播') : h('span', { class: 'src-badge' }, '公司官方回放')
  }

  function head(item: CallsItem, t: CallTranscript | null): HTMLElement {
    const research = researchFiles.get(item.ticker)
    return h(
      'header',
      { class: 'rc-head cl-head' },
      logo(cardMarket(item.ticker), item.ticker, null, 'lg'),
      h('div', { class: 'rc-id' }, h('span', { class: 'rc-name mono' }, item.ticker), h('span', { class: 'rc-code mono' }, item.period), t ? sourceBadge(t) : null, cardMarket(item.ticker) === 'US' ? lookupButton(() => shell.lookup({ market: 'US', symbol: item.ticker, name: null }, 'calls')) : null),
      h(
        'div',
        { class: 'rc-meta num' },
        h('span', {}, '电话会 ', h('b', {}, item.call_date), '（美东）'),
        research ? h('button', { type: 'button', class: 'icon-btn link-btn', title: `打开 ${item.ticker} 的研究卡片`, onClick: () => shell.openResearch(research) }, '研究卡片 →') : null
      )
    )
  }

  function meta(t: CallTranscript): HTMLElement {
    const rows: [string, Child][] = [
      ['来源', t.source_label ?? '—'],
      ['来源 URL', t.source_url ? h('span', { class: 'url mono' }, t.source_url) : '—'],
      ...(t.source_title ? ([['标题 / 发布者', t.source_title]] as [string, Child][]) : []),
      ['音频时长', t.duration_sec === null ? '—' : h('span', { class: 'num' }, clock(t.duration_sec))],
      ['转写模型', t.model ? h('span', { class: 'mono' }, t.model) : '—'],
      ['生成时间', h('span', { class: 'num' }, formatTime(t.generated_at) ?? '—')],
      ...t.extra.map((l): [string, Child] => [l.label ?? '附注', l.value])
    ]
    return h('dl', { class: 'cl-meta' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]), t.hasMd ? null : [h('dt', {}, '人读版'), h('dd', { class: 'dim' }, '没有找到 .md，只显示 json 里的信息')])
  }

  function pane(all: CallsItem[], chosen: CallsItem | null): HTMLElement {
    const el = h('div', { class: 'reader cl-pane' })
    const top = switcher(chosen, all)
    if (top) el.append(top)
    if (!chosen) {
      el.append(h('div', { class: 'state dim' }, icon('file'), h('p', {}, '没有能打开的文字稿')))
      return el
    }
    const t = call?.state === 'done' && call.reply.status === 'ok' ? call.reply.transcript : null
    el.append(head(chosen, t))
    let body: Child
    if (chosen.fileProblem) body = h('div', { class: 'state' }, icon('alert'), h('h2', {}, '不打开这个文件'), h('p', {}, chosen.fileProblem), h('code', {}, chosen.file))
    else if (call === null || call.state === 'loading') body = loadingState()
    else if (call.state === 'failed') body = failedState(call.message, () => void fetchCall(chosen.file))
    else if (call.reply.status === 'rejected') body = h('div', { class: 'state' }, icon('alert'), h('h2', {}, '不打开这个文件'), h('p', {}, call.reply.reason), h('code', {}, call.reply.file))
    else if (call.reply.status === 'missing') body = problemState({ status: 'missing', path: call.reply.file }, '这场电话会的结构化文字稿')
    else if (call.reply.status === 'invalid') body = problemState(call.reply, '')
    else body = null
    if (body !== null || !t || call?.state !== 'done' || !call.view || !call.pages) {
      el.append(h('div', { class: 'cl-state' }, body))
      return el
    }
    el.append(
      meta(t),
      h('div', { class: 'cl-sticky' }, h('p', { class: 'note warn cl-warn' }, h('b', {}, '机器转写，可能有错。'), '人名、数字和专有名词以公司公告或原始录音为准。'), h('div', { class: 'cl-pagebar' }, call.pages.tabs, call.pages.back), call.view.bar),
      call.pages.summary,
      call.view.body
    )
    call.pages.attach(el)
    return el
  }

  function render(): void {
    const result = load.state === 'done' && load.result.status === 'ok' ? load.result : null
    const times = result
      ? h('div', { class: 'times' }, result.asOf ? h('span', {}, '生成 ', h('b', { class: 'num' }, formatTime(result.asOf))) : null, h('span', {}, `${result.data.items.length} 份文字稿`))
      : null
    let main: Child
    if (load.state === 'loading') main = loadingState()
    else if (load.state === 'failed') main = failedState(load.message, () => void fetchIndex())
    else if (load.result.status !== 'ok') main = problemState(load.result, '电话会文字稿 calls/index.json')
    else if (load.result.data.items.length === 0) main = h('div', { class: 'state' }, icon('file'), h('h2', {}, '还没有数据'), h('p', {}, 'calls/index.json 是空的。'))
    else {
      const all = items()
      const chosen = current()
      main = h('div', { class: `rs cs${all.length > 1 ? ' many' : ''}` }, list(chosen, all), pane(all, chosen))
      if (!drawn) {
        drawn = true
        shell.firstDraw('calls')
      }
    }
    const guide = pageGuide('calls', '文字稿按 calls/ 下的转写文件，机器转写可能有错；这一页不拉行情，也不判断过期。', [
      '有总结稿时先开「总结」，点时间戳跳到「文字稿」对应段落，可返回总结原位置。',
      '搜索不分大小写，回车跳到下一处。'
    ])
    el.replaceChildren(guide, tabHead('电话会', refreshing, () => void refresh(), times, kept ? keptBanner(kept, () => void fetchIndex()) : null), h('div', { class: 'tab-main' }, main))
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
    quoteItems: (): QuoteRequest[] => [],
    liveChanged() {}
  }
}
