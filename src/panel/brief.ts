// The 盘前简报 sheet: pick the parts, see the exact Markdown, save it through Orca's save dialog.
// Everything comes from what the panel already holds or the worker already reads; nothing is
// fetched from the network and nothing is sent anywhere.
import { briefMarkdown, type BriefInput } from '../brief/model'
import type { Market } from '../protocol'
import { zoneTimes } from '../shared/time'
import { failure, openSheet } from './common'
import { h } from './dom'
import { MARKET_NAME, price, staleBy, status, whenLabel } from './live'
import type { WatchRow } from './watch'

type Part = 'opens' | 'watch' | 'events' | 'flags' | 'calls'
const PARTS: { id: Part; label: string }[] = [
  { id: 'watch', label: '自选标的' },
  { id: 'opens', label: '下次开盘' },
  { id: 'events', label: '重要宏观事件（7 天）' },
  { id: 'flags', label: '财报红旗' },
  { id: 'calls', label: '电话会引用' }
]
const MARKETS: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']
const EVENT_DAYS = 7

const bj = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const fileStamp = (d: Date) => bj.format(d).replace(/\D/g, '').slice(0, 12)

function watchPart(rows: readonly WatchRow[], now: Date): NonNullable<BriefInput['watch']> {
  return rows.map((r) => {
    const l = r.live
    const q = l.kind === 'quote' || l.kind === 'stale' || l.kind === 'stalled' ? l.quote : null
    const state =
      l.kind === 'quote' ? (l.quote.timeFromSource ? '报价' : '抓取')
      : l.kind === 'stalled' ? '报价时间停滞'
      : l.kind === 'stale' ? '旧价（实时价失效）'
      : l.kind === 'failed' ? '获取失败'
      : l.kind === 'closed' ? '休市'
      : l.kind === 'none' ? '来源没有这个代码'
      : '读取中'
    return {
      name: r.name,
      symbol: r.item.symbol,
      market: MARKET_NAME[r.item.market],
      price: q ? price.format(q.price) : null,
      state,
      time: q ? whenLabel(new Date(q.time), now) : null,
      source: q?.source ?? null,
      notes: q && q.delayMinutes > 0 ? [`来源延迟约 ${q.delayMinutes} 分钟`] : [],
      target: r.item.target === null ? null : String(r.item.target),
      gap: r.gap === null ? (r.item.target !== null ? `暂停（${r.paused ?? '—'}）` : null) : `${r.gap > 0 ? '+' : ''}${(r.gap * 100).toFixed(2)}%`
    }
  })
}

function opensPart(now: Date): NonNullable<BriefInput['opens']> {
  return MARKETS.map((m) => {
    const s = status(m, now)
    const state = m === 'CRYPTO' ? '全天交易' : s.state === 'open' ? '交易中' : s.state === 'break' ? '午间休市' : s.state === 'holiday' ? '节假日休市' : '休市'
    const next = s.state === 'open' ? (s.closesAt ? `交易中，${whenLabel(s.closesAt, now)} 收盘` : null) : s.nextOpen ? whenLabel(s.nextOpen, now) : null
    return { market: MARKET_NAME[m], state, next, approx: s.approx }
  })
}

async function gather(rows: readonly WatchRow[], now: Date): Promise<Omit<BriefInput, 'at'>> {
  const [macro, calls, flags] = await Promise.all([
    orca.plugin.request('macro.get').catch(() => null),
    orca.plugin.request('calls.get').catch(() => null),
    Promise.all(rows.map(async (r) => ({ r, got: await orca.plugin.request('redflags.get', { symbol: r.item.symbol }).catch(() => null) })))
  ])
  const until = now.getTime() + EVENT_DAYS * 86_400_000
  const events = macro?.status === 'ok'
    ? {
        asOf: macro.asOf,
        stale: staleBy(macro.asOf, ['A', 'US'], now).length > 0,
        days: EVENT_DAYS,
        items: macro.data.events
          .filter((e) => e.importance === 1 && Date.parse(e.time_utc) >= now.getTime() && Date.parse(e.time_utc) <= until)
          .map((e) => {
            const t = zoneTimes(new Date(e.time_utc))
            return { bj: `${t.bjDay.slice(5)} ${t.bjTime}`, local: `美东 ${t.etTime}`, country: e.country, title: e.title }
          })
      }
    : { asOf: null, stale: false, days: EVENT_DAYS, items: [] }
  const hits = flags.flatMap(({ r, got }) => (got?.status === 'ok' && (!got.report.market.known || got.report.market.value === r.item.market) ? [{ r, report: got.report }] : []))
  const flagAsOf = hits.map((x) => x.report.as_of).sort().at(-1) ?? null
  const flagPart = {
    asOf: flagAsOf,
    stale: hits.length > 0 && staleBy(flagAsOf, [...new Set(hits.map((x) => x.r.item.market))], now).length > 0,
    items: hits.map(({ r, report }) => ({ name: r.name, symbol: r.item.symbol, market: MARKET_NAME[r.item.market], flags: report.flag_count, asOf: report.as_of })),
    missing: flags.filter(({ r }) => !hits.some((x) => x.r === r)).map(({ r }) => r.item.symbol)
  }
  const usTickers = new Set(rows.filter((r) => r.item.market === 'US').map((r) => r.item.symbol.toUpperCase()))
  const callItems = calls?.status === 'ok' ? calls.data.items.filter((c) => usTickers.has(c.ticker.toUpperCase()) && c.fileProblem === null) : []
  return {
    watch: watchPart(rows, now),
    opens: opensPart(now),
    events,
    flags: flagPart,
    calls: { asOf: calls?.status === 'ok' ? calls.asOf : null, items: callItems.map((c) => ({ ticker: c.ticker, period: c.period, date: c.call_date, file: c.file, summary: c.summary_file })) }
  }
}

export function openBrief(rows: readonly WatchRow[]): void {
  const now = new Date()
  const picked = new Set<Part>(PARTS.map((p) => p.id))
  const preview = h('pre', { class: 'br-preview', tabindex: '0', 'aria-label': '将要保存的 Markdown' }, '读取中…')
  const result = h('p', { class: 'br-result', role: 'status' })
  let data: Omit<BriefInput, 'at'> | null = null
  let text = ''

  const compose = () => {
    if (!data) return
    const d = data
    text = briefMarkdown({ at: bj.format(now), watch: picked.has('watch') ? d.watch : null, opens: picked.has('opens') ? d.opens : null, events: picked.has('events') ? d.events : null, flags: picked.has('flags') ? d.flags : null, calls: picked.has('calls') ? d.calls : null })
    preview.textContent = text
  }

  const save = h('button', { type: 'button', class: 'icon-btn br-save', disabled: true }, '保存为 Markdown…') as HTMLButtonElement
  save.addEventListener('click', () => {
    const name = `盘前简报-${fileStamp(now)}.md`
    if (!orca.files) {
      result.textContent = '这里没有保存对话框（只有 Orca 桌面版提供），没有保存。'
      return
    }
    void orca.files.saveAs({ suggestedName: name, mimeType: 'text/markdown', data: text }).then(
      (r) => (result.textContent = r.status === 'saved' ? `已保存（${text.length} 个字符，就是上面预览的内容）。` : '已取消，没有保存。'),
      (e: unknown) => (result.textContent = `没有保存：${failure(e)}`)
    )
  })

  openSheet(
    '导出盘前简报',
    [h('span', { class: 'name' }, '导出盘前简报'), h('div', { class: 'sub' }, '按面板现在显示的数据生成，带时间、来源和过期标记；不另外取数据，不发给任何人，不含全文。')],
    [
      h(
        'fieldset',
        { class: 'br-parts' },
        h('legend', {}, '包含'),
        PARTS.map((p) => {
          const box = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement
          box.addEventListener('change', () => {
            if (box.checked) picked.add(p.id)
            else picked.delete(p.id)
            compose()
          })
          return h('label', {}, box, p.label)
        })
      ),
      h('div', { class: 'br-actions' }, save, result),
      preview
    ]
  )

  void gather(rows, now).then(
    (d) => {
      data = d
      compose()
      save.disabled = false
    },
    (e: unknown) => (preview.textContent = `读取失败：${failure(e)}`)
  )
}
