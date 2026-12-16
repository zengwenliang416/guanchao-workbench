// What the panel shows that does not need the DOM: column headers, stored UI state, detail sections.
import type { ColumnKind, DetailField, Query, Sort } from '../protocol'

export const DEFAULT_SORT: Sort = { column: '股息率TTM', dir: 'desc' }
export const PAGE_SIZE = 100

export type HidivUi = Pick<Query, 'mode' | 'search' | 'industry' | 'sort'>

export const DEFAULT_HIDIV_UI: HidivUi = { mode: 'passed', search: '', industry: '', sort: { ...DEFAULT_SORT } }

/** What storage held, with anything malformed replaced by the default. */
export function readHidivUi(value: unknown): HidivUi {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const s = (v.sort && typeof v.sort === 'object' ? v.sort : {}) as Record<string, unknown>
  const sort: Sort =
    typeof s.column === 'string' && (s.dir === 'asc' || s.dir === 'desc') ? { column: s.column, dir: s.dir } : { ...DEFAULT_SORT }
  return {
    mode: v.mode === 'all' ? 'all' : 'passed',
    search: typeof v.search === 'string' ? v.search : '',
    industry: typeof v.industry === 'string' ? v.industry : '',
    sort
  }
}

const LABELS: Record<string, [string, string]> = {
  收盘价: ['收盘价', '元'],
  股息率TTM: ['股息率', 'TTM'],
  TTM每股现金分红: ['每股分红', 'TTM · 元'],
  预期DPS: ['预期 DPS', '元'],
  近3年平均股息率: ['股息率', '近3年均'],
  连续分红年数: ['连续分红', '年'],
  派息率: ['派息率', ''],
  资产负债率: ['负债率', ''],
  PE_TTM: ['PE', 'TTM'],
  PB: ['PB', ''],
  总市值_亿: ['总市值', '亿元'],
  未通过原因: ['未通过原因', '']
}

/** A header's two lines: the label and, smaller, its unit or period. */
export function headerLabel(name: string): [string, string] {
  const fcf = /^自由现金流_(\d{4})$/.exec(name)
  if (fcf) return ['自由现金流', `${fcf[1]} · 亿元`]
  if (LABELS[name]) return LABELS[name]
  const cut = name.lastIndexOf('_')
  return cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name, '']
}

const NUMERIC: ReadonlySet<ColumnKind> = new Set(['number', 'int', 'percent', 'yuan', 'yi'])

/** A header click: the same column flips; a new one starts high-to-low for numbers, A-to-Z for text. */
export function nextSort(current: Sort, column: string, kind: ColumnKind): Sort {
  if (current.column === column) return { column, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { column, dir: NUMERIC.has(kind) ? 'desc' : 'asc' }
}

export function splitReasons(text: string): string[] {
  return text
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export type DetailSection =
  | { kind: 'fields'; title: string; fields: DetailField[] }
  | { kind: 'years'; title: string; years: string[]; rows: { label: string; cells: (DetailField | null)[] }[] }
  | { kind: 'list'; title: string; items: { key: string; value: string }[] }

const GROUPS: { title: string; names: string[] }[] = [
  { title: '行情与估值', names: ['收盘价', '行情日期', 'PE_TTM', 'PB', '总市值_亿'] },
  { title: '分红', names: ['股息率TTM', '近3年平均股息率', 'TTM每股现金分红', '连续分红年数', '派息率', '最近会计年度', '最近年度现金分红总额', '最近年度归母净利润'] },
  { title: '负债', names: ['资产负债率', '资产负债率豁免(金融业)'] }
]
const HEADLINE = new Set(['代码', '名称', '行业', '通过筛选', '未通过原因'])
const YEARLY = /^(.+)_(\d{4})$/

/** Every column of one row, grouped; columns no group names land in 其他, so nothing is hidden. */
export function detailSections(fields: DetailField[]): DetailSection[] {
  const byName = new Map(fields.map((f) => [f.name, f]))
  const used = new Set<string>(HEADLINE)
  const sections: DetailSection[] = []
  for (const g of GROUPS) {
    const present = g.names.map((n) => byName.get(n)).filter((f): f is DetailField => !!f)
    present.forEach((f) => used.add(f.name))
    if (present.length > 0) sections.push({ kind: 'fields', title: g.title, fields: present })
  }

  const yearly = fields.filter((f) => YEARLY.test(f.name))
  if (yearly.length > 0) {
    const years = [...new Set(yearly.map((f) => YEARLY.exec(f.name)![2]))].sort()
    const labels = [...new Set(yearly.map((f) => YEARLY.exec(f.name)![1]))]
    yearly.forEach((f) => used.add(f.name))
    sections.push({
      kind: 'years',
      title: '分年数据（亿元）',
      years,
      rows: labels.map((label) => ({ label, cells: years.map((y) => byName.get(`${label}_${y}`) ?? null) }))
    })
  }

  const plan = byName.get('TTM分红明细')
  if (plan) {
    used.add(plan.name)
    sections.push({ kind: 'list', title: 'TTM 分红明细', items: splitReasons(plan.value).map((value) => ({ key: '', value })) })
  }

  const sources = fields.filter((f) => f.name.startsWith('来源_'))
  sources.forEach((f) => used.add(f.name))
  if (sources.length > 0) sections.push({ kind: 'list', title: '数据来源', items: sources.map((f) => ({ key: f.name.slice(3), value: f.value || '—' })) })

  const rest = fields.filter((f) => !used.has(f.name))
  if (rest.length > 0) sections.push({ kind: 'fields', title: '其他', fields: rest })
  return sections
}
