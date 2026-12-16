// The 高股息 table as the worker holds it, built from CSV text and optional JSON metadata, and the
// queries the panel sends against it. Pure: no file access, so tests feed it strings.
import type { Column, ColumnKind, Detail, HiddenMatches, IndustryCount, Meta, Query, Row } from '../protocol'
import { FormatError, parseJson, Reader } from '../shared/check'
import { parseCsv } from '../shared/csv'
import { thresholdLabels } from './thresholds'

export const COL = {
  code: '代码',
  name: '名称',
  industry: '行业',
  passed: '通过筛选',
  reason: '未通过原因',
  quoteDate: '行情日期',
  fiscalYear: '最近会计年度',
  exempt: '资产负债率豁免(金融业)',
  dividendPerShare: 'TTM每股现金分红'
} as const

const REQUIRED = [COL.code, COL.name, COL.passed]

const KINDS: Record<string, ColumnKind> = {
  [COL.code]: 'code',
  股息率TTM: 'percent',
  近3年平均股息率: 'percent',
  派息率: 'percent',
  资产负债率: 'percent',
  连续分红年数: 'int',
  最近会计年度: 'text',
  收盘价: 'number',
  PE_TTM: 'number',
  PB: 'number',
  TTM每股现金分红: 'number',
  总市值_亿: 'yi',
  最近年度现金分红总额: 'yuan',
  最近年度归母净利润: 'yuan',
  [COL.passed]: 'bool',
  [COL.exempt]: 'bool'
}

const YEARLY = /^(.+)_(\d{4})$/
/** Amounts per year the table shows; the other yearly series stay in the detail view's year table. */
const TABLE_YEARLY = '自由现金流'
/** An unknown numeric column whose typical size is at least this is an amount in 元 (prices and ratios never are). */
const YUAN_TYPICAL = 1e6

/** The table leaves text (beyond name and industry), yearly series other than free cash flow, and the tag columns to the detail view. */
function inDetailOnly(name: string, kind: ColumnKind): boolean {
  if (name === COL.name || name === COL.industry || name === COL.code) return false
  if (kind === 'text' || kind === 'bool' || name === COL.quoteDate || name === COL.fiscalYear) return true
  const yearly = YEARLY.exec(name)
  return yearly !== null && yearly[1] !== TABLE_YEARLY
}

/** Cells rows carry beyond the table's columns, for tags, highlights, the reason line and the live-price columns. */
const EXTRA = [COL.passed, COL.exempt, COL.reason, COL.dividendPerShare]

function isNumeric(text: string): boolean {
  return text.trim() !== '' && Number.isFinite(Number(text))
}

export function kindOf(name: string, values: readonly string[]): ColumnKind {
  const known = KINDS[name]
  if (known) return known
  const filled = values.filter((v) => v !== '')
  if (filled.length === 0 || !filled.every(isNumeric)) return 'text'
  const sizes = filled.map((v) => Math.abs(Number(v))).sort((x, y) => x - y)
  return sizes[sizes.length >> 1] >= YUAN_TYPICAL ? 'yuan' : 'number'
}

/** A column's 口径: its own name first, then the `_<年>` template the JSON uses for yearly series. */
export function definitionFor(definitions: Record<string, string>, name: string): string | null {
  return definitions[name] ?? definitions[name.replace(/_\d{4}$/, '_<年>')] ?? null
}

export function isTrue(text: string): boolean {
  return /^(true|1)$/i.test(text.trim())
}

function mostCommon(values: Iterable<string>): string | null {
  const counts = new Map<string, number>()
  for (const v of values) if (v !== '') counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: string | null = null
  let most = 0
  for (const [v, n] of counts) if (n > most) [best, most] = [v, n]
  return best
}

const SORTABLE_NUMBER: ReadonlySet<ColumnKind> = new Set(['number', 'int', 'percent', 'yuan', 'yi'])

/** What the JSON beside the CSV says, checked once here. */
export type HidivJson = {
  runAt: string | null
  quoteTime: string | null
  fiscalYear: string | null
  thresholds: Record<string, unknown> | null
  total: number | null
  passed: number | null
  columns: string[] | null
  definitions: Record<string, string> | null
}

export function readHidivJson(file: string, text: string): HidivJson {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const fy = o.fiscal_year
  return {
    runAt: r.optStr(o.run_at, 'run_at'),
    quoteTime: r.optStr(o.quote_time, 'quote_time'),
    fiscalYear: typeof fy === 'number' ? String(fy) : r.optStr(fy, 'fiscal_year'),
    thresholds: r.optObj(o.thresholds, 'thresholds'),
    total: r.optNum(o.total, 'total'),
    passed: r.optNum(o.passed, 'passed'),
    columns: o.columns === undefined || o.columns === null ? null : r.strList(o.columns, 'columns'),
    definitions: r.definitions(o.definitions, 'definitions')
  }
}

export class Dataset {
  readonly header: string[]
  readonly rows: string[][]
  readonly meta: Meta
  readonly columns: Column[]
  /** The JSON's `columns`, which may name columns the worker adds beside the CSV's; null without JSON. */
  readonly listed: string[] | null
  private readonly index: Map<string, number>
  private readonly kinds: ColumnKind[]
  private readonly definitions: Record<string, string>
  private readonly numbers = new Map<number, Float64Array>()
  private readonly passed: boolean[]

  constructor(header: string[], rows: string[][], json: HidivJson | null) {
    this.header = header
    this.rows = rows
    this.index = new Map(header.map((name, i) => [name, i]))
    this.kinds = header.map((name, i) => kindOf(name, rows.map((r) => r[i] ?? '')))
    this.definitions = json?.definitions ?? {}
    const passedAt = this.index.get(COL.passed)!
    this.passed = rows.map((r) => isTrue(r[passedAt] ?? ''))
    this.listed = json?.columns ?? null
    const order = [...(json?.columns ?? []).filter((n) => this.index.has(n)), ...header.filter((n) => !json?.columns?.includes(n))]
    this.columns = [...new Set(order)].filter((name) => !inDetailOnly(name, this.kinds[this.index.get(name)!])).map((name) => this.column(name))
    this.meta = buildMeta(this, json)
  }

  private column(name: string): Column {
    return { name, kind: this.kinds[this.index.get(name)!], definition: definitionFor(this.definitions, name) }
  }

  cell(row: string[], name: string): string {
    const i = this.index.get(name)
    return i === undefined ? '' : (row[i] ?? '')
  }

  isPassed(rowIndex: number): boolean {
    return this.passed[rowIndex]
  }

  private numbersOf(i: number): Float64Array {
    let column = this.numbers.get(i)
    if (!column) {
      column = Float64Array.from(this.rows, (r) => (isNumeric(r[i] ?? '') ? Number(r[i]) : NaN))
      this.numbers.set(i, column)
    }
    return column
  }

  query(q: Query): { industries: IndustryCount[]; inMode: number; matched: number; hidden: HiddenMatches; page: number; rows: Row[] } {
    const inMode: number[] = []
    for (let i = 0; i < this.rows.length; i++) if (q.mode === 'all' || this.passed[i]) inMode.push(i)

    const industryAt = this.index.get(COL.industry)
    const industryOf = (i: number) => (industryAt === undefined ? '' : (this.rows[i][industryAt] ?? '')) || '未分类'
    const counts = new Map<string, number>()
    for (const i of inMode) counts.set(industryOf(i), (counts.get(industryOf(i)) ?? 0) + 1)
    const industries = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))

    const needle = q.search.trim().toLowerCase()
    const codeAt = this.index.get(COL.code)!
    const nameAt = this.index.get(COL.name)!
    const found = (i: number) => needle === '' || this.rows[i][codeAt].toLowerCase().includes(needle) || this.rows[i][nameAt].toLowerCase().includes(needle)
    const inIndustry = (i: number) => q.industry === '' || industryOf(i) === q.industry
    const matched = inMode.filter((i) => inIndustry(i) && found(i))
    const hidden: HiddenMatches = { unpassed: null, otherIndustries: null }
    if (needle !== '') {
      if (q.mode === 'passed') hidden.unpassed = this.rows.reduce((n, _, i) => n + (!this.passed[i] && inIndustry(i) && found(i) ? 1 : 0), 0)
      if (q.industry !== '') hidden.otherIndustries = inMode.reduce((n, i) => n + (!inIndustry(i) && found(i) ? 1 : 0), 0)
    }

    this.sortRows(matched, q.sort.column, q.sort.dir)
    const pages = Math.max(1, Math.ceil(matched.length / q.pageSize))
    const page = Math.min(Math.max(0, q.page), pages - 1)
    const slice = matched.slice(page * q.pageSize, (page + 1) * q.pageSize)
    const carried = [...new Set([...this.columns.map((c) => c.name), ...EXTRA.filter((n) => this.index.has(n))])]
    const rows = slice.map((i) => ({
      code: this.rows[i][codeAt],
      passed: this.passed[i],
      cells: Object.fromEntries(carried.map((name) => [name, this.cell(this.rows[i], name)]))
    }))
    return { industries, inMode: inMode.length, matched: matched.length, hidden, page, rows }
  }

  /** Sorts row indexes in place; empty cells go last in either direction, ties keep CSV order. */
  sortRows(indexes: number[], column: string, dir: 'asc' | 'desc'): void {
    const at = this.index.get(column)
    if (at === undefined) return
    const sign = dir === 'asc' ? 1 : -1
    if (SORTABLE_NUMBER.has(this.kinds[at])) {
      const values = this.numbersOf(at)
      indexes.sort((a, b) => {
        const x = values[a]
        const y = values[b]
        if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? a - b : Number.isNaN(x) ? 1 : -1
        return (x - y) * sign || a - b
      })
      return
    }
    const collator = new Intl.Collator('zh-CN', { numeric: true })
    indexes.sort((a, b) => {
      const x = this.rows[a][at] ?? ''
      const y = this.rows[b][at] ?? ''
      if (x === '' || y === '') return x === y ? a - b : x === '' ? 1 : -1
      return collator.compare(x, y) * sign || a - b
    })
  }

  detail(code: string): Detail {
    const at = this.index.get(COL.code)!
    const row = this.rows.find((r) => r[at] === code)
    if (!row) return { status: 'gone' }
    return {
      status: 'ok',
      fields: this.header.map((name, i) => ({ name, kind: this.kinds[i], value: row[i] ?? '', definition: definitionFor(this.definitions, name) }))
    }
  }
}

/** `columns` with `extra` added where the JSON's `columns` lists it (before the next listed column shown), else at the end. */
export function withColumn(columns: readonly Column[], listed: readonly string[] | null, extra: Column): Column[] {
  const at = listed?.indexOf(extra.name) ?? -1
  const later = at < 0 ? [] : listed!.slice(at + 1)
  const before = columns.findIndex((c) => later.includes(c.name))
  return before < 0 ? [...columns, extra] : [...columns.slice(0, before), extra, ...columns.slice(before)]
}

function buildMeta(data: Dataset, json: HidivJson | null): Meta {
  const total = data.rows.length
  let passed = 0
  for (let i = 0; i < total; i++) if (data.isPassed(i)) passed++
  const quoteDate = mostCommon(data.rows.map((r) => data.cell(r, COL.quoteDate)))
  const csvFiscalYear = () => mostCommon(data.rows.map((r) => data.cell(r, COL.fiscalYear)))
  if (!json) return { fromJson: false, runAt: null, quoteTime: null, quoteDate, fiscalYear: csvFiscalYear(), thresholds: null, total, passed, mismatch: null }
  const differs = (json.total !== null && json.total !== total) || (json.passed !== null && json.passed !== passed)
  return {
    fromJson: true,
    runAt: json.runAt,
    quoteTime: json.quoteTime,
    quoteDate,
    fiscalYear: json.fiscalYear ?? csvFiscalYear(),
    thresholds: json.thresholds ? thresholdLabels(json.thresholds) : null,
    total,
    passed,
    mismatch: differs ? { total: json.total, passed: json.passed } : null
  }
}

/** Builds the dataset from the CSV text and, when there is one, the JSON text beside it; a wrong file throws a FormatError naming it. */
export function loadDataset(csvFile: string, csvText: string, jsonFile: string, jsonText: string | null): Dataset {
  const [header, ...rows] = parseCsv(csvText)
  if (!header) throw new FormatError(csvFile, null, 'CSV 是空的')
  const missing = REQUIRED.filter((name) => !header.includes(name))
  if (missing.length > 0) throw new FormatError(csvFile, missing.join('、'), `缺少列：${missing.join('、')}`)
  const body = rows.filter((r) => !(r.length === 1 && r[0] === ''))
  return new Dataset(header, body, jsonText === null ? null : readHidivJson(jsonFile, jsonText))
}

/** The time the tab strip shows: when the screen ran, else when quotes were taken. */
export function hidivAsOf(meta: Meta): string | null {
  return meta.runAt ?? meta.quoteTime ?? meta.quoteDate
}
