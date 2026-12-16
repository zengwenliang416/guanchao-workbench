// 自选: the cross-market watchlist. Each market's clock, then one block per instrument with
// its quote (source time or fetch time, 延迟), and the gap to its target. Only a fresh quote measures
// the gap; an old, failed or delayed one never marks 触达. This module owns the saved list.
import { quoteSpec, STALL_MS } from '../market/quotes'
import type { Market, QuoteRequest } from '../protocol'
import { addWatch, localName, readWatchlist, WATCH_KEY, watchKey, type WatchItem } from '../watch/model'
import { add, h, type Child } from './dom'
import { logo } from './logos'
import { openCoinDetail } from './coin'
import { alpacaConfigured, onSourcesChanged, sourcesBlock } from './datasource'
import { liveOf, MARKET_NAME, MARKET_SHORT, price, status, whenLabel, type Live } from './live'

const MARKETS: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']

/** Where each market's clock is read: the exchange's own city (CME's Globex hours are set in Chicago time). */
export const LOCAL: Record<Market, { zone: string; label: string }> = {
  A: { zone: 'Asia/Shanghai', label: '上海' },
  US: { zone: 'America/New_York', label: '纽约' },
  FUT: { zone: 'America/Chicago', label: '芝加哥' },
  CRYPTO: { zone: 'UTC', label: 'UTC' }
}

const hm = new Map<string, Intl.DateTimeFormat>()
export function clockIn(zone: string, at: Date): string {
  let f = hm.get(zone)
  if (!f) hm.set(zone, (f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })))
  return f.format(at)
}

const bjSeconds = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

export type WatchRow = { item: WatchItem; name: string; live: Live; gap: number | null; touched: boolean; paused: string | null }

/** Why the gap is not computed from this quote, or null when it is. */
export function pauseReason(live: Live): string | null {
  switch (live.kind) {
    case 'quote':
      return null
    case 'stale':
    case 'failed':
      return '实时价失效'
    case 'stalled':
      return '报价时间停滞'
    case 'closed':
      return '休市'
    case 'waiting':
      return '读取中'
    case 'none':
      return '无实时价'
  }
}

/** `fileName`: the name a data file gives the code, null when none does. */
export function watchRow(item: WatchItem, fileName: string | null): WatchRow {
  const live = liveOf(item.market, item.symbol)
  const paused = pauseReason(live)
  const gap = paused === null && live.kind === 'quote' && item.target !== null ? live.quote.price / item.target - 1 : null
  return { item, name: fileName ?? localName(item.market, item.symbol) ?? item.symbol, live, gap, touched: gap !== null && gap <= 0, paused }
}

function clocks(now: Date): HTMLElement {
  return h(
    'div',
    { class: 'clocks' },
    h('div', { class: 'clk bj' }, h('b', {}, '北京'), h('span', { class: 'num clk-t' }, clockIn('Asia/Shanghai', now))),
    MARKETS.map((m) => {
      const s = status(m, now)
      const next = m === 'CRYPTO' ? '全天交易' : s.state === 'open' ? (s.closesAt ? `${whenLabel(s.closesAt, now)} 收` : '') : s.nextOpen ? `${whenLabel(s.nextOpen, now)} 开` : ''
      return h(
        'div',
        { class: `clk${s.state === 'open' ? ' open' : ''}`, title: s.approx ? '这一段没有交易日历，按估算' : '' },
        h('b', {}, MARKET_SHORT[m]),
        h('span', { class: 'num clk-t' }, `${LOCAL[m].label} ${clockIn(LOCAL[m].zone, now)}`),
        h('span', { class: 'clk-s' }, s.state === 'open' ? '交易中' : s.state === 'break' ? '午间休市' : s.state === 'holiday' ? '节假日' : '休市', s.approx ? '·估算' : ''),
        next ? h('span', { class: 'clk-n num' }, next) : null
      )
    })
  )
}

function quoteLine(live: Live, now: Date): Child {
  switch (live.kind) {
    case 'quote': {
      const q = live.quote
      const at = new Date(q.time)
      return [
        h('b', { class: 'w-price num' }, price.format(q.price)),
        h('span', { class: 'w-time num' }, q.timeFromSource ? '报价 ' : '抓取 ', now.getTime() - at.getTime() < 12 * 3600_000 ? bjSeconds.format(at) : whenLabel(at, now)),
        h('span', { class: 'w-src' }, q.source),
        q.delayMinutes > 0 ? h('span', { class: 'delay', title: `来源延迟约 ${q.delayMinutes} 分钟，不参与触价提醒` }, `延迟 ${q.delayMinutes} 分`) : null,
        q.fallback ? h('span', { class: 'old', title: q.fallback }, '备用源') : null
      ]
    }
    case 'stalled':
      return [h('b', { class: 'w-price num old-price' }, price.format(live.quote.price)), h('span', { class: 'old' }, '停滞'), h('span', { class: 'w-time num', title: '开市中但来源报价时间不再更新' }, '报价 ', whenLabel(new Date(live.quote.time), now))]
    case 'stale':
      return [h('b', { class: 'w-price num old-price' }, price.format(live.quote.price)), h('span', { class: 'old' }, '旧价'), h('span', { class: 'w-time num' }, whenLabel(new Date(live.quote.time), now))]
    case 'failed':
      return h('span', { class: 'warn-text' }, `获取失败 ${bjSeconds.format(new Date(live.failure.at))}`)
    case 'closed':
      return h('span', { class: 'dim' }, '休市，不取价')
    case 'waiting':
      return h('span', { class: 'dim' }, '读取中…')
    case 'none':
      return h('span', { class: 'dim', title: live.reason }, '免费来源里没有这个代码')
  }
}

const nameParts = (r: WatchRow): Child[] => [h('b', {}, r.name), r.name === r.item.symbol ? null : h('span', { class: 'code' }, r.item.symbol), h('span', { class: 'tag' }, MARKET_SHORT[r.item.market])]

function freshness(live: Live, now: Date): string {
  switch (live.kind) {
    case 'quote': {
      const q = live.quote
      const age = Math.max(0, Math.round((now.getTime() - new Date(q.time).getTime()) / 1000))
      return q.timeFromSource ? `报价时间距今 ${age} 秒${q.delayMinutes > 0 ? `（来源延迟约 ${q.delayMinutes} 分钟）` : ''}` : `抓取时间距今 ${age} 秒；来源不给成交时间`
    }
    case 'stalled':
      return `停滞：开市中报价时间超过 ${STALL_MS / 60_000} 分钟（扣除来源延迟后）不动，目标计算暂停`
    case 'stale':
      return `失效：${live.failure.reason}；只剩 ${whenLabel(new Date(live.quote.time), now)} 的旧价`
    case 'failed':
      return `失效：${live.failure.reason}`
    case 'closed':
      return '休市，不取价'
    case 'waiting':
      return '等待第一次报价'
    case 'none':
      return `没有实时价：${live.reason}`
  }
}

/** Per row: the code asked for, the instrument the quote actually is, how fresh it is, and what is missing. */
function quality(rows: readonly WatchRow[], now: Date, open: boolean, toggle: (open: boolean) => void): HTMLElement {
  return h(
    'details',
    { class: 'w-quality', open, onToggle: (e: Event) => toggle((e.currentTarget as HTMLDetailsElement).open) },
    h('summary', {}, '行情质量', h('span', { class: 'dim' }, ' 请求代码 · 实际品种 · 时效 · 缺口')),
    h(
      'dl',
      { class: 'q-list' },
      rows.map((r) => {
        const spec = quoteSpec(r.item.market, r.item.symbol, alpacaConfigured())
        return [
          h('dt', {}, h('span', { class: 'mono' }, r.item.symbol), h('span', { class: 'tag' }, MARKET_SHORT[r.item.market])),
          h('dd', {}, h('span', {}, `${spec.source}：${spec.instrument}`), h('span', { class: 'dim' }, freshness(r.live, now)), spec.gaps.map((g) => h('span', { class: 'q-gap' }, `缺口：${g}`)))
        ]
      })
    )
  )
}

export type WatchPage = {
  readonly el: HTMLElement
  render(): void
  liveChanged(): void
  quoteItems(): QuoteRequest[]
  rows(): WatchRow[]
  /** The data files changed: ask for the names again. */
  filesChanged(): void
}

export type WatchDeps = {
  itemsChanged(): void
  lookup?(market: Market, symbol: string, name: string | null): void
  /** Drawn between the clocks and the list. */
  extra(): Child
}

export function createWatchPage(deps: WatchDeps): WatchPage {
  let list: WatchItem[] | null = null
  let names: Record<string, string> = {}
  let loading = false
  let error = ''
  let qualityOpen = false
  let sourcesOpen = false
  onSourcesChanged(() => {
    if (list !== null && el.isConnected) render()
  })
  let draft: { market: Market; symbol: string; target: string } = { market: 'US', symbol: '', target: '' }
  const el = h('div', { class: 'watch' })

  async function load(): Promise<void> {
    loading = true
    try {
      list = readWatchlist(await orca.storage.get(WATCH_KEY))
    } catch (e) {
      list = readWatchlist(undefined)
      console.warn(`读取自选失败：${(e as Error).message}`)
    }
    render()
    deps.itemsChanged()
    void loadNames()
  }

  /** Names from the data files; until they arrive (or when the worker cannot answer) rows show the local name or the code. */
  async function loadNames(): Promise<void> {
    const items = (list ?? []).map((i) => ({ market: i.market, symbol: i.symbol }))
    try {
      names = await orca.plugin.request('names.get', { items })
    } catch (e) {
      console.warn(`读取自选名称失败：${(e as Error).message}`)
      return
    }
    if (el.isConnected) render()
  }

  function save(next: WatchItem[]): void {
    list = next
    void orca.storage.set(WATCH_KEY, next).catch((e: Error) => console.warn(`保存自选失败：${e.message}`))
    render()
    deps.itemsChanged()
    void loadNames()
  }

  const rows = () => (list ?? []).map((i) => watchRow(i, names[watchKey(i)] ?? null))

  function gapEl(r: WatchRow): HTMLElement {
    if (r.item.target === null) return h('span', { class: 'w-gapv dim' }, '未设目标')
    if (r.gap === null) return h('span', { class: 'w-gapv dim', title: '只用新鲜的实时价计算' }, `暂停（${r.paused ?? '—'}）`)
    return h('b', { class: `w-gapv num${r.touched ? ' under-text' : ''}` }, `${r.gap > 0 ? '+' : ''}${(r.gap * 100).toFixed(2)}%`)
  }

  function rowEl(r: WatchRow, now: Date): HTMLElement {
    const i = r.item
    const targetInput = h('input', { class: 'w-target num', type: 'number', min: '0', step: 'any', inputmode: 'decimal', 'aria-label': `${r.name} 的目标价`, placeholder: '目标价', value: i.target ?? '' }) as HTMLInputElement
    targetInput.addEventListener('change', () => {
      const v = targetInput.value.trim() === '' ? null : Number(targetInput.value)
      if (v !== null && !(Number.isFinite(v) && v > 0)) {
        targetInput.value = i.target === null ? '' : String(i.target)
        return
      }
      save((list ?? []).map((x) => (watchKey(x) === watchKey(i) ? { ...x, target: v } : x)))
    })
    return h(
      'li',
      { class: `w-row${r.touched ? ' under' : ''}`, 'data-key': watchKey(i) },
      h(
        'div',
        { class: 'w-head' },
        logo(i.market, i.symbol, r.name),
        i.market === 'CRYPTO'
          ? h('button', { type: 'button', class: 'w-name', title: '看实时价和 K 线', onClick: () => openCoinDetail(i, r.name) }, nameParts(r))
          : deps.lookup
          ? h('button', { type: 'button', class: 'w-name', title: '联查这只标的', onClick: () => deps.lookup?.(i.market, i.symbol, r.name === i.symbol ? null : r.name) }, nameParts(r))
          : h('span', { class: 'w-name' }, nameParts(r)),
        h('span', { class: 'w-mark' }, r.touched ? h('span', { class: 'target-tag' }, '实时≤目标') : null),
        h('button', { type: 'button', class: 'icon-btn w-del', 'aria-label': `从自选移除 ${r.name}`, onClick: () => save((list ?? []).filter((x) => watchKey(x) !== watchKey(i))) }, '移除')
      ),
      h('div', { class: 'w-quote' }, quoteLine(r.live, now)),
      h('div', { class: 'w-gap' }, h('span', { class: 'dim' }, '目标'), targetInput, h('span', { class: 'grow' }), h('span', { class: 'dim' }, '差'), gapEl(r))
    )
  }

  function form(): HTMLElement {
    const market = h('select', { class: 'pick', 'aria-label': '市场' }, MARKETS.map((m) => h('option', { value: m }, MARKET_NAME[m]))) as HTMLSelectElement
    market.value = draft.market
    const symbol = h('input', { class: 'w-in', placeholder: '代码，如 ZEXA、900001', 'aria-label': '代码', value: draft.symbol }) as HTMLInputElement
    const target = h('input', { class: 'w-in num', type: 'number', min: '0', step: 'any', placeholder: '目标价（可空）', 'aria-label': '目标价', value: draft.target }) as HTMLInputElement
    const submit = (e: Event) => {
      e.preventDefault()
      draft = { market: market.value as Market, symbol: symbol.value, target: target.value }
      const t = target.value.trim() === '' ? null : Number(target.value)
      const got = addWatch(list ?? [], draft.market, draft.symbol, t)
      if (!got.ok) {
        error = got.reason
        render()
        return
      }
      error = ''
      draft = { ...draft, symbol: '', target: '' }
      save(got.list)
    }
    return h('form', { class: 'w-add', onSubmit: submit }, h('h3', {}, '添加自选'), market, symbol, target, h('button', { type: 'submit', class: 'icon-btn' }, '添加'), error ? h('p', { class: 'w-err', role: 'alert' }, error) : null)
  }

  function render(): void {
    const now = new Date()
    if (list === null) {
      el.replaceChildren(h('div', { class: 'state dim' }, '读取中…'))
      if (!loading) void load()
      return
    }
    const all = rows()
    el.replaceChildren()
    add(el, [
      clocks(now),
      deps.extra(),
      all.length === 0 ? h('div', { class: 'state' }, h('h2', {}, '自选是空的'), h('p', {}, '在下面按市场和代码添加。')) : h('ul', { class: 'w-list' }, all.map((r) => rowEl(r, now))),
      all.length > 0 ? quality(all, now, qualityOpen, (o) => (qualityOpen = o)) : null,
      sourcesBlock(sourcesOpen, (o) => (sourcesOpen = o)),
      form()
    ])
  }

  /** New prices: only each row's quote line, gap and mark change, so a target being typed keeps focus. */
  function liveChanged(): void {
    if (list === null || !el.isConnected) return
    if (!el.querySelector('.w-list')) return render()
    const now = new Date()
    el.querySelector('.clocks')?.replaceWith(clocks(now))
    const all = rows()
    el.querySelector('.w-quality')?.replaceWith(quality(all, now, qualityOpen, (o) => (qualityOpen = o)))
    for (const r of all) {
      const row = el.querySelector<HTMLElement>(`.w-row[data-key="${CSS.escape(watchKey(r.item))}"]`)
      if (!row) continue
      const line = row.querySelector('.w-quote')
      if (line) {
        line.replaceChildren()
        add(line, [quoteLine(r.live, now)])
      }
      row.querySelector('.w-gapv')?.replaceWith(gapEl(r))
      row.querySelector('.w-mark')?.replaceChildren(...(r.touched ? [h('span', { class: 'target-tag' }, '实时≤目标')] : []))
      row.classList.toggle('under', r.touched)
    }
  }

  return {
    el,
    render,
    liveChanged,
    quoteItems: () => (list ?? []).map((i) => ({ market: i.market, symbol: i.symbol })),
    rows,
    filesChanged: () => void loadNames()
  }
}
