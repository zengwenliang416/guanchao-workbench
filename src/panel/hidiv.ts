// 高股息 tab: the worker holds the table; this asks it for one page at a time and draws it.
import { COL } from '../hidiv/model'
import { headerLabel, detailSections, nextSort, PAGE_SIZE, splitReasons, type HidivUi } from '../hidiv/view'
import type { Column, Detail, DetailField, HidivPage, Row, TabLoad } from '../protocol'
import { formatCell } from '../shared/format'
import { count, h, icon, type Child } from './dom'
import { failure, failedState, keptBanner, kvSection, openSheet, pageGuide, problemState, tabHead, timeLine, type Failed, type Shell, type TabView } from './common'
import { lookupButton } from './lookup'
import { logo } from './logos'
import { compactPrice, liveCell, liveHead, liveOf, livePctCell, yieldOf, type Live } from './live'
import { createRedflags, type RedflagsBlock } from './redflags'
import { setUi, ui } from './state'

type Load = { state: 'loading' } | { state: 'done'; result: TabLoad<HidivPage> } | { state: 'failed'; message: string }

const SEARCH_MS = 150
const YIELD_BAR_FULL = 0.1
const CLOSE = '收盘价'
const YIELD_TTM = '股息率TTM'

const cellNumber = (row: Row, name: string): number | null => {
  const raw = row.cells[name]
  return raw !== undefined && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null
}

/** A row's live price and the yield computed from it; only a fresh quote gives a number. */
function liveFor(row: Row): { live: Live; yield: number | null | undefined } {
  const live = liveOf('A', row.code)
  return { live, yield: yieldOf(live, cellNumber(row, COL.dividendPerShare)) }
}

/** The narrow layout's yield: by the live price while it trades, else the file's 股息率TTM, each labelled. */
function compactYield(row: Row, live: Live, liveYield: number | null | undefined): HTMLElement {
  if (live.kind === 'quote' && liveYield !== null && liveYield !== undefined)
    return h('td', { class: 'n live compact', 'data-live': 'cyield' }, h('span', { class: 'live-price num' }, `${(liveYield * 100).toFixed(1)}%`), h('span', { class: 'live-sub' }, '按实时价'))
  const file = cellNumber(row, YIELD_TTM)
  return h('td', { class: 'n live compact file', 'data-live': 'cyield' }, h('span', { class: 'live-price num' }, file === null ? '—' : `${(file * 100).toFixed(1)}%`), h('span', { class: 'live-sub' }, h('span', { class: 'src-tag' }, '文件'), live.kind === 'stale' || live.kind === 'failed' || live.kind === 'stalled' ? ' · 实时暂停' : ''))
}

export function createHidivTab(shell: Shell): TabView {
  let load: Load = { state: 'loading' }
  let page = 0
  let asked = 0
  let started = false
  let drawn = false
  let refreshing = false
  let kept: Failed | null = null

  const el = h('div', { class: 'tab-body' })
  const head = h('div')
  const segPassed = h('button', { type: 'button', 'aria-pressed': 'true', onClick: () => change({ mode: 'passed' }) }, '仅通过')
  const segAll = h('button', { type: 'button', 'aria-pressed': 'false', onClick: () => change({ mode: 'all' }) }, '全部')
  const searchInput = h('input', { type: 'search', placeholder: '搜索代码或名称', 'aria-label': '搜索代码或名称', spellcheck: 'false' }) as HTMLInputElement
  const searchClear = h('button', { type: 'button', class: 'clear', style: 'visibility:hidden', 'aria-label': '清除搜索', onClick: () => setSearch('') }, '×')
  const industrySelect = h('select', { class: 'pick', 'aria-label': '按行业筛选' }, h('option', { value: '' }, '全部行业')) as HTMLSelectElement
  const bar = h(
    'div',
    { class: 'bar', role: 'toolbar', 'aria-label': '筛选' },
    h('div', { class: 'seg', role: 'group', 'aria-label': '显示范围' }, segPassed, segAll),
    h('label', { class: 'field' }, icon('search'), searchInput, searchClear),
    industrySelect
  )
  const wrap = h('div', { class: 'wrap' })
  const foot = h('footer', { class: 'foot' })
  const body = h('div', { class: 'tab-main' })

  const hui = () => ui().hidiv

  function change(part: Partial<HidivUi>): void {
    setUi((u) => ({ ...u, hidiv: { ...u.hidiv, ...part } }))
    page = 0
    wrap.scrollTop = 0
    void query()
  }

  let searchTimer: ReturnType<typeof setTimeout> | null = null
  function setSearch(text: string): void {
    searchInput.value = text
    searchClear.style.visibility = text ? 'visible' : 'hidden'
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => change({ search: text }), text ? SEARCH_MS : 0)
  }
  searchInput.addEventListener('input', () => setSearch(searchInput.value))
  industrySelect.addEventListener('change', () => change({ industry: industrySelect.value }))

  function setPage(next: number): void {
    page = next
    wrap.scrollTop = 0
    void query()
  }

  async function query(): Promise<void> {
    const ticket = ++asked
    try {
      const result = await orca.plugin.request('hidiv.query', { ...hui(), page, pageSize: PAGE_SIZE })
      if (ticket !== asked) return
      load = { state: 'done', result }
      kept = null
      if (result.status === 'ok') page = result.data.page
      shell.quoteItemsChanged()
    } catch (error) {
      if (ticket !== asked) return
      if (load.state === 'done') kept = { message: failure(error), at: new Date() }
      else load = { state: 'failed', message: failure(error) }
    }
    render()
  }

  async function refresh(): Promise<void> {
    if (refreshing) return
    refreshing = true
    renderHead()
    try {
      await orca.plugin.request('tab.reload', { tab: 'hidiv' })
      await query()
      shell.overviewChanged()
    } catch (error) {
      if (load.state === 'done') kept = { message: failure(error), at: new Date() }
      else load = { state: 'failed', message: failure(error) }
      render()
    } finally {
      refreshing = false
      renderHead()
    }
  }

  // ---- header ----------------------------------------------------------------------------------

  function renderHead(): void {
    const result = load.state === 'done' && load.result.status === 'ok' ? load.result : null
    if (!result) {
      head.replaceChildren(guide(), tabHead('A 股高股息筛选', refreshing, () => void refresh()))
      return
    }
    const m = result.data.meta
    const extra: Child[] = []
    if (m.quoteTime && m.quoteTime !== result.asOf) extra.push(h('span', {}, '行情 ', h('b', { class: 'num' }, m.quoteTime.replace('T', ' ').slice(0, 16))))
    if (m.quoteDate && !(m.quoteTime ?? result.asOf ?? '').startsWith(m.quoteDate)) extra.push(h('span', {}, '行情日期 ', h('b', { class: 'num' }, m.quoteDate)))
    if (m.fiscalYear) extra.push(h('span', {}, '财年 ', h('b', { class: 'num' }, m.fiscalYear)))
    const chips =
      m.thresholds === null
        ? [h('span', { class: 'chip none' }, '阈值：未提供')]
        : m.thresholds.length === 0
          ? [h('span', { class: 'chip none' }, '阈值：无')]
          : m.thresholds.map((t) => h('span', { class: 'chip', title: t.key }, t.label))
    head.replaceChildren(
      guide(),
      tabHead(
        'A 股高股息筛选',
        refreshing,
        () => void refresh(),
        h(
          'div',
          { class: 'stats' },
          h('span', { class: 'big num' }, count.format(m.passed)),
          h('span', { class: 'big-unit' }, '只通过'),
          h('span', { class: 'sep' }),
          h('span', { class: 'stat-sub' }, '共 ', h('b', { class: 'num' }, count.format(m.total)), ' 只')
        ),
        timeLine(m.runAt ? '运行' : '数据', result.asOf, extra, shell.marketsOf('hidiv')),
        kept ? keptBanner(kept, () => void query()) : null,
        h('div', { class: 'chips' }, chips),
        m.fromJson ? null : h('div', { class: 'note info' }, '没有元数据 JSON：总数和通过数按 CSV 计算，财年取 CSV 的「最近会计年度」。'),
        m.mismatch ? h('div', { class: 'note warn' }, `元数据记录 ${m.mismatch.total ?? '—'} 只 / 通过 ${m.mismatch.passed ?? '—'} 只，和 CSV 不一致，这里按 CSV 显示。`) : null
      )
    )
  }

  const guide = () =>
    pageGuide('hidiv', '股息率按 hidiv 文件（收盘价口径）；实时价只在 A 股交易时拉取，按它算的股息率与文件值并排。', [
      '按实时价算的股息率只用新鲜报价；实时价失效时暂停。',
      '只请求当前这一页表格里的股票的实时价；翻页、搜索、改筛选会改变请求的代码。',
      '窄宽度下每行只显示名称、价格与时间、股息率和未通过原因；休市时股息率显示文件值。点一行在详情里看全部字段。'
    ])

  // ---- toolbar ---------------------------------------------------------------------------------

  function renderBar(data: HidivPage): void {
    const u = hui()
    segPassed.replaceChildren('仅通过', h('span', { class: 'count num' }, count.format(data.meta.passed)))
    segAll.replaceChildren('全部', h('span', { class: 'count num' }, count.format(data.meta.total)))
    segPassed.setAttribute('aria-pressed', String(u.mode === 'passed'))
    segAll.setAttribute('aria-pressed', String(u.mode === 'all'))
    if (document.activeElement !== searchInput && searchInput.value !== u.search) searchInput.value = u.search
    searchClear.style.visibility = searchInput.value ? 'visible' : 'hidden'
    const options = data.industries.map((i) => ({ value: i.name, label: `${i.name}（${i.count}）` }))
    if (u.industry && !data.industries.some((i) => i.name === u.industry)) options.unshift({ value: u.industry, label: `${u.industry}（0）` })
    industrySelect.replaceChildren(h('option', { value: '' }, `全部行业（${data.industries.length}）`), ...options.map((o) => h('option', { value: o.value }, o.label)))
    industrySelect.value = u.industry
    industrySelect.classList.toggle('on', u.industry !== '')
  }

  // ---- table -----------------------------------------------------------------------------------

  function sortButton(column: Column, label: string, sub: string): HTMLElement {
    const sort = hui().sort
    const on = sort.column === column.name
    return h(
      'button',
      { type: 'button', class: `${on ? 'on' : ''}${column.definition ? ' has-def' : ''}`, title: column.definition ? `${column.name}：${column.definition}` : column.name, onClick: () => change({ sort: nextSort(sort, column.name, column.kind) }) },
      h('span', { class: 'lab' }, label, h('span', { class: 'arrow' }, on ? (sort.dir === 'asc' ? '▲' : '▼') : '')),
      sub ? h('span', { class: 'sub' }, sub) : null
    )
  }

  const isFcf = (c: Column) => c.name.startsWith('自由现金流_')

  function headerRow(data: HidivPage, columns: Column[]): HTMLElement {
    const code = data.columns.find((c) => c.name === '代码')!
    const name = data.columns.find((c) => c.name === '名称')!
    return h(
      'tr',
      {},
      h('th', { class: 'stock l' }, h('span', { class: 'pair' }, sortButton(name, '名称', ''), sortButton(code, '代码', ''))),
      liveHead('价格', '报价或文件 · 时间', 'n'),
      liveHead('股息率', '实时或文件', 'n'),
      liveHead('实时价', '时间 · 来源'),
      liveHead('股息率', '按实时价'),
      columns.map((c, i) => {
        if (c.kind === 'redflag') return h('th', { class: 'rf-col', title: c.definition ?? c.name }, h('span', { class: 'lab' }, c.name), h('span', { class: 'sub' }, '项'))
        const [label, sub] = headerLabel(c.name)
        const groupStart = isFcf(c) && !(i > 0 && isFcf(columns[i - 1]))
        const left = c.kind === 'text' || c.kind === 'code'
        return h('th', { class: [left ? 'l' : '', groupStart ? 'group-start' : ''].join(' ') }, sortButton(c, label, sub))
      })
    )
  }

  function cell(row: Row, column: Column, groupStart: boolean): HTMLElement {
    const raw = row.cells[column.name] ?? ''
    if (column.kind === 'redflag') {
      const flagged = raw !== '' && Number(raw) > 0
      return h('td', { class: `rf-cell${raw === '' ? ' empty' : ''}${flagged ? ' on' : ''}`, title: raw === '' ? '没有这只的红旗检查' : `${raw} 项红旗，点开看明细` }, raw === '' ? '—' : raw)
    }
    if (column.name === '行业') return h('td', { class: 'l industry', title: raw }, raw || '—')
    const shown = formatCell(column.kind, raw)
    const classes = [shown.numeric ? '' : 'l', shown.empty ? 'empty' : '', shown.negative ? 'neg' : '', groupStart ? 'group-start' : '']
    if (column.name === '股息率TTM' && !shown.empty) {
      const width = Math.max(0, Math.min(1, Number(raw) / YIELD_BAR_FULL))
      return h('td', { class: [...classes, 'yield'].join(' ') }, h('i', { class: 'bar-fill', style: `width: calc(${(width * 100).toFixed(1)}% - 6px)` }), h('span', {}, shown.text))
    }
    if (column.name === '资产负债率' && /^true$/i.test(row.cells['资产负债率豁免(金融业)'] ?? ''))
      return h('td', { class: classes.join(' '), title: '金融业豁免资产负债率条件' }, h('span', { class: 'tag' }, '豁免'), shown.text)
    return h('td', { class: classes.join(' ') }, shown.text)
  }

  function bodyRows(row: Row, columns: Column[]): HTMLElement {
    const show = () => void openDetail(row.code)
    const { live, yield: liveYield } = liveFor(row)
    const main = h(
      'tr',
      { tabindex: '0', 'aria-label': `${row.cells['名称'] || row.code}，回车看全部字段`, onKeydown: (e: Event) => (e as KeyboardEvent).key === 'Enter' && show() },
      h(
        'td',
        { class: 'stock l' },
        logo('A', row.code, row.cells['名称'] || null),
        h('span', { class: 'name' }, row.cells['名称'] || '—'),
        h('span', { class: 'code' }, h('i', { class: `dot${row.passed ? '' : ' fail'}`, title: row.passed ? '通过筛选' : '未通过' }), row.code)
      ),
      compactPrice(live, { price: cellNumber(row, CLOSE), time: row.cells[COL.quoteDate] || null }),
      compactYield(row, live, liveYield),
      liveCell(live),
      livePctCell(liveYield, live, 'yield'),
      columns.map((c, i) => cell(row, c, isFcf(c) && !(i > 0 && isFcf(columns[i - 1]))))
    )
    const reasons = row.passed ? [] : splitReasons(row.cells['未通过原因'] ?? '')
    const why = reasons.length > 0 ? h('tr', { class: 'why' }, h('td', { colspan: columns.length + 5 }, h('div', { class: 'why-line' }, reasons.map((r) => h('span', { class: 'r' }, r))))) : null
    return h('tbody', { class: `item${row.passed ? '' : ' failed'}`, 'data-key': row.code, onClick: show }, main, why)
  }

  /** Ways out to the matches the mode or the industry hides, each with the switch that shows them. */
  function hiddenHints(data: HidivPage, lead: string): HTMLElement[] {
    const u = hui()
    const hints: HTMLElement[] = []
    const { unpassed, otherIndustries } = data.hidden
    if (unpassed)
      hints.push(h('p', { class: 'hidden-hint' }, `${lead} ${count.format(unpassed)} 只匹配但未通过筛选`, h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => change({ mode: 'all' }) }, '切到「全部」')))
    if (otherIndustries)
      hints.push(h('p', { class: 'hidden-hint' }, `${lead} ${count.format(otherIndustries)} 只匹配但不在「${u.industry}」行业`, h('button', { type: 'button', class: 'icon-btn link-btn', onClick: () => change({ industry: '' }) }, '清除行业筛选')))
    return hints
  }

  function renderTable(data: HidivPage): void {
    const u = hui()
    if (data.matched === 0) {
      const narrowed = u.search !== '' || u.industry !== ''
      const hints = hiddenHints(data, '有')
      wrap.replaceChildren(
        h(
          'div',
          { class: 'state' },
          icon('search'),
          h('h2', {}, narrowed ? '没有符合条件的股票' : u.mode === 'passed' ? '这次没有股票通过筛选' : 'CSV 里没有股票'),
          hints,
          narrowed && hints.length === 0 ? h('button', { type: 'button', class: 'icon-btn', onClick: () => (searchInput.value = '', change({ search: '', industry: '' })) }, '清除搜索和行业') : null
        )
      )
      return
    }
    const columns = data.columns.filter((c) => c.name !== '代码' && c.name !== '名称')
    const table = h('table', { class: 'grid' }, h('thead', {}, headerRow(data, columns)), data.rows.map((r) => bodyRows(r, columns)))
    const left = wrap.scrollLeft
    const hints = hiddenHints(data, '另有')
    wrap.replaceChildren(table, hints.length ? h('div', { class: 'hidden-hints' }, hints) : '')
    wrap.scrollLeft = left
  }

  /** New prices: only the price cells and marks of each row change, so focus, rows and scroll stay. */
  function patchLive(data: HidivPage): void {
    const byCode = new Map(data.rows.map((r) => [r.code, r]))
    for (const body of Array.from(wrap.querySelectorAll<HTMLElement>('tbody.item'))) {
      const row = byCode.get(body.dataset.key ?? '')
      if (!row) continue
      const { live, yield: y } = liveFor(row)
      const swap = (role: string, next: HTMLElement) => body.querySelector(`[data-live="${role}"]`)?.replaceWith(next)
      swap('compact', compactPrice(live, { price: cellNumber(row, CLOSE), time: row.cells[COL.quoteDate] || null }))
      swap('cyield', compactYield(row, live, y))
      swap('price', liveCell(live))
      swap('yield', livePctCell(y, live, 'yield'))
    }
  }

  function renderFoot(data: HidivPage): void {
    const pages = Math.max(1, Math.ceil(data.matched / data.pageSize))
    const from = data.matched === 0 ? 0 : data.page * data.pageSize + 1
    const to = Math.min(data.matched, (data.page + 1) * data.pageSize)
    const narrowed = data.matched !== data.inMode
    foot.replaceChildren(
      h('span', { class: 'num' }, data.matched === 0 ? '0 只' : `${count.format(from)}–${count.format(to)}，共 ${count.format(data.matched)} 只`, narrowed ? `（${hui().mode === 'passed' ? '通过' : '全部'} ${count.format(data.inMode)} 只中）` : ''),
      h('span', { class: 'grow' }),
      pages > 1
        ? h(
            'span',
            { class: 'pager' },
            h('button', { type: 'button', 'aria-label': '上一页', disabled: data.page === 0, onClick: () => setPage(data.page - 1) }, '‹'),
            h('span', { class: 'pos num' }, `${data.page + 1} / ${pages}`),
            h('button', { type: 'button', 'aria-label': '下一页', disabled: data.page >= pages - 1, onClick: () => setPage(data.page + 1) }, '›')
          )
        : ''
    )
  }

  function skeleton(): HTMLElement {
    const widths = [72, 40, 44, 40, 40, 28, 40, 40, 48, 48, 48]
    return h('table', { class: 'skeleton', 'aria-label': '读取中' }, h('tbody', {}, Array.from({ length: 8 }, () => h('tr', {}, widths.map((w) => h('td', {}, h('div', { style: `width:${w}px` })))))))
  }

  function render(): void {
    renderHead()
    if (load.state === 'loading') {
      body.replaceChildren(bar, wrap, foot)
      wrap.replaceChildren(skeleton())
      foot.replaceChildren(h('span', {}, '读取中…'))
      return
    }
    if (load.state === 'failed') {
      body.replaceChildren(failedState(load.message, () => void query()))
      return
    }
    const result = load.result
    if (result.status !== 'ok') {
      body.replaceChildren(problemState(result, ' hidiv_latest.csv'))
      return
    }
    if (bar.parentNode !== body) body.replaceChildren(bar, wrap, foot)
    renderBar(result.data)
    renderTable(result.data)
    renderFoot(result.data)
    if (!drawn) {
      drawn = true
      shell.firstDraw('hidiv')
    }
  }

  // ---- detail ----------------------------------------------------------------------------------

  let open: string | null = null
  let flags: { code: string; block: RedflagsBlock } | null = null

  function closeFlags(): void {
    flags?.block.dispose()
    flags = null
  }

  /** The open row's red-flag checks, kept while the sheet redraws for the same code. */
  function flagsOf(code: string): RedflagsBlock {
    if (flags?.code !== code) {
      closeFlags()
      flags = { code, block: createRedflags(code) }
    }
    return flags.block
  }

  function fieldValue(f: DetailField): { text: string; cls: string } {
    if (f.kind === 'text' || f.kind === 'code') return { text: f.value || '—', cls: f.value ? 'text' : 'empty' }
    const shown = formatCell(f.kind, f.value)
    const unit = !shown.empty && shown.numeric && (f.kind === 'yuan' || f.kind === 'yi') ? ' 亿元' : ''
    return { text: shown.text + unit, cls: shown.empty ? 'empty' : shown.negative ? 'neg' : '' }
  }

  const detailLabel = (name: string) => (name === '总市值_亿' ? '总市值' : name.replace(/_/g, ' '))

  function drawDetail(code: string, detail: Detail | null): void {
    const result = load.state === 'done' && load.result.status === 'ok' ? load.result.data : null
    const row = result?.rows.find((r) => r.code === code)
    const fields = detail?.status === 'ok' ? detail.fields : null
    const value = (name: string) => fields?.find((f) => f.name === name)?.value ?? row?.cells[name] ?? ''
    const passed = fields ? /^(true|1)$/i.test(value('通过筛选')) : (row?.passed ?? false)
    const reasons = splitReasons(value('未通过原因'))

    const redflags = flagsOf(code)
    const body: Child[] = [redflags.el]
    if (detail === null) body.push(h('div', { class: 'sec dim' }, '读取中…'))
    else if (detail.status === 'gone') body.push(h('div', { class: 'sec dim' }, '数据已更新，这只股票不在新数据里了。'))
    else
      for (const s of detailSections(detail.fields)) {
        if (s.kind === 'fields')
          body.push(
            kvSection(
              s.title,
              s.fields.map((f) => {
                const v = fieldValue(f)
                return { label: detailLabel(f.name), value: v.text, cls: v.cls, definition: f.definition }
              })
            )
          )
        else if (s.kind === 'years')
          body.push(
            h(
              'section',
              { class: 'sec' },
              h('h3', {}, s.title),
              h(
                'table',
                { class: 'years' },
                h('thead', {}, h('tr', {}, h('th', { class: 'l' }, ''), s.years.map((y) => h('th', {}, y)))),
                h(
                  'tbody',
                  {},
                  s.rows.map((r) =>
                    h(
                      'tr',
                      {},
                      h('td', { class: 'l dim' }, r.label),
                      r.cells.map((c) => {
                        const shown = c ? formatCell(c.kind, c.value) : null
                        return h('td', { class: !shown || shown.empty ? 'empty' : shown.negative ? 'neg' : '' }, shown?.text ?? '—')
                      })
                    )
                  )
                )
              )
            )
          )
        else
          body.push(
            h(
              'section',
              { class: 'sec' },
              h('h3', {}, s.title),
              s.items.length === 0 ? h('div', { class: 'dim' }, '—') : h('ul', { class: 'list' }, s.items.map((i) => h('li', {}, i.key ? h('span', { class: 'k' }, i.key) : null, i.value)))
            )
          )
      }

    openSheet(
      `${value('名称')} 详情`,
      [
        h('span', { class: 'name' }, value('名称') || code),
        h('div', { class: 'sub' }, h('span', { class: 'mono' }, code), value('行业') ? h('span', {}, value('行业')) : null, h('span', { class: `badge ${passed ? 'pass' : 'fail'}` }, passed ? '通过筛选' : '未通过'), lookupButton(() => shell.lookup({ market: 'A', symbol: code, name: value('名称') || null }, 'hidiv'))),
        !passed && reasons.length > 0 ? h('ul', { class: 'reasons' }, reasons.map((r) => h('li', {}, r))) : null
      ],
      body,
      () => {
        open = null
        closeFlags()
      }
    )
  }

  async function openDetail(code: string): Promise<void> {
    open = code
    drawDetail(code, null)
    try {
      const detail = await orca.plugin.request('hidiv.row', { code })
      if (open === code) drawDetail(code, detail)
    } catch (error) {
      console.warn(`读取 ${code} 详情失败：${failure(error)}`)
    }
  }

  el.append(head, body)
  return {
    el,
    show() {
      if (started) return
      started = true
      searchInput.value = hui().search
      render()
      void query()
    },
    changed() {
      if (!started) return
      void query()
      if (open) void openDetail(open)
    },
    quoteItems() {
      const rows = load.state === 'done' && load.result.status === 'ok' ? load.result.data.rows : []
      return rows.map((r) => ({ market: 'A' as const, symbol: r.code }))
    },
    liveChanged() {
      if (!started) return
      renderHead()
      if (load.state === 'done' && load.result.status === 'ok') patchLive(load.result.data)
    }
  }
}
