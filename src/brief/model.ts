// 盘前简报: the parts the person ticked, from what the panel shows now, as Markdown with each part's
// time, source and 过期 marks. Pure, so the exact text shown before saving is the text saved. No
// transcript or card text goes in; nothing is fetched or sent.

export type BriefWatch = { name: string; symbol: string; market: string; price: string | null; state: string; time: string | null; source: string | null; notes: string[]; target: string | null; gap: string | null }
export type BriefOpen = { market: string; state: string; next: string | null; approx: boolean }
export type BriefEvent = { bj: string; local: string; country: string; title: string }
export type BriefFlag = { name: string; symbol: string; market: string; flags: number; asOf: string | null }
export type BriefCall = { ticker: string; period: string; date: string; file: string; summary: string | null }

/** null: the part was not ticked. `stale`: the file's data time is older than two trading days. */
export type BriefInput = {
  at: string
  watch: BriefWatch[] | null
  opens: BriefOpen[] | null
  events: { asOf: string | null; stale: boolean; days: number; items: BriefEvent[] } | null
  flags: { asOf: string | null; stale: boolean; items: BriefFlag[]; missing: string[] } | null
  calls: { asOf: string | null; items: BriefCall[] } | null
}

const cell = (s: string | null) => (s ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ')
const staleMark = (stale: boolean) => (stale ? ' **【数据过期】**' : '')

export function briefMarkdown(b: BriefInput): string {
  const out: string[] = [`# 盘前简报`, '', `生成：${b.at}（北京时间），按观潮投研工作台当时显示的数据；不含研究卡片和电话会全文。`, '']
  if (b.opens) {
    out.push('## 下次开盘', '', '| 市场 | 现在 | 下次开盘（北京时间） |', '|---|---|---|')
    for (const o of b.opens) out.push(`| ${cell(o.market)} | ${cell(o.state)} | ${cell(o.next)}${o.approx ? '（估算日历）' : ''} |`)
    out.push('', '来源：插件缓存的深交所、Nasdaq 交易日历和插件自带的 CME、NYSE 时段表。', '')
  }
  if (b.watch) {
    out.push('## 自选', '', '| 标的 | 价格 | 状态与时间 | 来源 | 目标 | 差 |', '|---|---|---|---|---|---|')
    for (const w of b.watch) out.push(`| ${cell(w.name)} ${cell(w.symbol)}（${w.market}） | ${cell(w.price)} | ${cell([w.state, w.time, ...w.notes].filter(Boolean).join('，'))} | ${cell(w.source)} | ${cell(w.target)} | ${cell(w.gap)} |`)
    out.push('', '差 = 实时价 ÷ 目标价 − 1，只按新鲜报价计算；旧价、停滞、失败、休市时不计算。', '')
  }
  if (b.events) {
    out.push(`## 重要宏观事件（未来 ${b.events.days} 天）`, '', `来源：macro/calendar_latest.json，数据时间 ${b.events.asOf ?? '无'}${staleMark(b.events.stale)}`, '')
    if (b.events.items.length === 0) out.push('无。')
    for (const e of b.events.items) out.push(`- ${e.bj}（${e.local}）${e.country} ${e.title}`)
    out.push('')
  }
  if (b.flags) {
    out.push('## 财报红旗（自选里的标的）', '', `来源：redflags/index.json，数据时间 ${b.flags.asOf ?? '无'}${staleMark(b.flags.stale)}`, '')
    if (b.flags.items.length === 0) out.push('自选里没有列入红旗检查的标的。')
    for (const f of b.flags.items) out.push(`- ${f.name} ${f.symbol}（${f.market}）：${f.flags} 项红旗`)
    if (b.flags.missing.length > 0) out.push(`- 没有检查数据：${b.flags.missing.join('、')}`)
    out.push('')
  }
  if (b.calls) {
    out.push('## 电话会引用', '', `来源：calls/index.json，索引时间 ${b.calls.asOf ?? '无'}（只列出处，不含文字稿）`, '')
    if (b.calls.items.length === 0) out.push('自选里的美股没有电话会。')
    for (const c of b.calls.items) out.push(`- ${c.ticker} ${c.period}，${c.date}（美东）：calls/${c.file}${c.summary ? `；总结 calls/${c.summary}` : ''}`)
    out.push('')
  }
  return out.join('\n')
}
