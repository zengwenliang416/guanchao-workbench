import { assert, test } from 'orca/testing'
import type { Query } from '../protocol'
import { FormatError } from '../shared/check'
import { parseCsv } from '../shared/csv'
import { formatCell } from '../shared/format'
import { loadDataset as load } from './model'
import { DEFAULT_SORT, detailSections } from './view'

const loadDataset = (csv: string, json: string | null) => load('hidiv_latest.csv', csv, 'hidiv_latest.json', json)

const HEADER = '代码,名称,行业,股息率TTM,TTM分红明细,总市值_亿,自由现金流_2024,自由现金流_2023,通过筛选,未通过原因'
const CSV = [
  '﻿' + HEADER,
  '009002,示例制药,化学制药,0.11873,"2026-06-16 每股1.37元; 2026-10-14 每股1.06元",281.937,2391175604,2417306625,True,',
  '900002,示例服饰,服装家纺,0.09412,,352.618,-975417753,4583310496,True,',
  '009003,示例银行,银行,,,2100,,,False,"股息率TTM<5.5%; 总市值<60亿"',
  '339001,"示例设备, 测试",电网设备,0.02,,50,1,1,False,"派息率不在25%-85%"'
].join('\r\n') + '\r\n'

const q = (change: Partial<Query> = {}): Query => ({ mode: 'all', search: '', industry: '', sort: DEFAULT_SORT, page: 0, pageSize: 100, ...change })

test('parses BOM, quoted commas, doubled quotes, empty fields and keeps leading zeros', () => {
  const rows = parseCsv('﻿a,b,c\n"x, y","say ""hi""",\n009003,,"multi\nline"\n')
  assert.deepEqual(rows, [
    ['a', 'b', 'c'],
    ['x, y', 'say "hi"', ''],
    ['009003', '', 'multi\nline']
  ])
  const data = loadDataset(CSV, null)
  assert.equal(data.header[0], '代码')
  assert.deepEqual(data.rows.map((r) => r[0]), ['009002', '900002', '009003', '339001'])
  assert.equal(data.cell(data.rows[3], '名称'), '示例设备, 测试')
  assert.equal(data.cell(data.rows[0], 'TTM分红明细'), '2026-06-16 每股1.37元; 2026-10-14 每股1.06元')
})

test('sorts numbers as numbers, empty cells last both ways, text by Chinese collation', () => {
  const data = loadDataset(CSV, null)
  const codes = (r: { rows: { code: string }[] }) => r.rows.map((x) => x.code)
  assert.deepEqual(codes(data.query(q({ sort: { column: '股息率TTM', dir: 'desc' } }))), ['009002', '900002', '339001', '009003'])
  assert.deepEqual(codes(data.query(q({ sort: { column: '股息率TTM', dir: 'asc' } }))), ['339001', '900002', '009002', '009003'])
  assert.deepEqual(codes(data.query(q({ sort: { column: '总市值_亿', dir: 'asc' } }))), ['339001', '009002', '900002', '009003'])
  assert.deepEqual(codes(data.query(q({ sort: { column: '自由现金流_2024', dir: 'asc' } }))), ['900002', '339001', '009002', '009003'])
  assert.deepEqual(codes(data.query(q({ sort: { column: '代码', dir: 'asc' } }))), ['009002', '009003', '339001', '900002'])
})

test('shows passed rows by default mode, narrows by search and industry, counts industries per mode', () => {
  const data = loadDataset(CSV, null)
  const passed = data.query(q({ mode: 'passed' }))
  assert.deepEqual([passed.inMode, passed.matched], [2, 2])
  assert.deepEqual(passed.industries.map((i) => i.name).sort(), ['化学制药', '服装家纺'])
  assert.deepEqual(data.query(q({ search: '9002' })).rows.map((r) => r.code), ['009002'])
  assert.deepEqual(data.query(q({ search: '服饰' })).rows.map((r) => r.code), ['900002'])
  assert.deepEqual(data.query(q({ industry: '银行' })).rows.map((r) => r.cells['未通过原因']), ['股息率TTM<5.5%; 总市值<60亿'])
  assert.equal(data.query(q({ mode: 'passed', industry: '银行' })).matched, 0)
  const paged = data.query(q({ pageSize: 3, page: 5 }))
  assert.deepEqual([paged.page, paged.rows.length], [1, 1])
})

test('without JSON counts from the CSV and reports no thresholds; with JSON shows its keys and flags a mismatch', () => {
  const bare = loadDataset(CSV, null).meta
  assert.deepEqual([bare.fromJson, bare.total, bare.passed, bare.thresholds, bare.runAt], [false, 4, 2, null, null])
  const json = JSON.stringify({
    run_at: '2026-12-08T16:49:24+08:00',
    fiscal_year: 2025,
    thresholds: { dividend_yield_ttm_min: 0.055, payout_ratio_min: 0.25, payout_ratio_max: 0.85, brand_new_rule: 7 },
    total: 4,
    passed: 3
  })
  const meta = loadDataset(CSV, json).meta
  assert.equal(meta.fiscalYear, '2025')
  assert.deepEqual(meta.thresholds?.map((t) => t.label), ['股息率TTM ≥ 5.5%', '派息率 25%–85%', 'brand_new_rule：7'])
  assert.deepEqual(meta.mismatch, { total: 4, passed: 3 })
  assert.throws(() => loadDataset(CSV, '{oops'), (e) => e instanceof FormatError && e.file === 'hidiv_latest.json' && /不是合法的 JSON/.test(e.message))
  assert.throws(() => loadDataset(CSV, '{"thresholds": 5}'), (e) => e instanceof FormatError && e.field === 'thresholds')
})

test('formats percents, amounts in 亿元 and blanks', () => {
  assert.equal(formatCell('percent', '0.09873051962847316').text, '9.87%')
  assert.deepEqual(formatCell('yuan', '-975417753'), { text: '-9.75', empty: false, negative: true, numeric: true })
  assert.equal(formatCell('yi', '2272.1').text, '2,272.10')
  assert.equal(formatCell('number', '').text, '—')
  const detail = loadDataset(CSV, null).detail('900002')
  assert.equal(detail.status, 'ok')
  const years = detail.status === 'ok' ? detailSections(detail.fields).find((s) => s.kind === 'years') : undefined
  assert.deepEqual(years?.kind === 'years' ? years.years : null, ['2023', '2024'])
})

test('orders columns by the JSON, shows new ones with their 口径, and works without definitions', () => {
  const csv = HEADER + ',分红覆盖倍数\n' + CSV.split('\r\n').slice(1, 3).map((l) => l + ',1.8').join('\n') + '\n'
  const json = JSON.stringify({ columns: ['名称', '代码', '分红覆盖倍数', '股息率TTM'], definitions: { 分红覆盖倍数: '自由现金流 ÷ 现金分红' } })
  const withDefs = loadDataset(csv, json)
  assert.deepEqual(withDefs.columns.slice(0, 4).map((c) => c.name), ['名称', '代码', '分红覆盖倍数', '股息率TTM'])
  assert.equal(withDefs.columns.find((c) => c.name === '分红覆盖倍数')?.definition, '自由现金流 ÷ 现金分红')
  assert.equal(withDefs.columns.some((c) => c.name === 'TTM分红明细' || c.name === '未通过原因'), false)
  assert.equal(withDefs.query(q()).rows[0].cells['分红覆盖倍数'], '1.8')
  const bare = loadDataset(csv, null)
  assert.deepEqual(bare.columns.map((c) => c.name).slice(0, 3), ['代码', '名称', '行业'])
  assert.ok(bare.columns.every((c) => c.definition === null))
  assert.ok(bare.columns.some((c) => c.name === '分红覆盖倍数'))
})

test('search matches the code as text, leading zeros included, and counts what 仅通过 or the industry hides', () => {
  const data = loadDataset(CSV, null)
  assert.deepEqual(data.query(q({ search: '009003' })).rows.map((r) => r.code), ['009003'])
  assert.deepEqual(data.query(q({ search: '0090' })).rows.map((r) => r.code), ['009002', '009003'])

  const none = data.query(q({ mode: 'passed', search: '示例银行' }))
  assert.deepEqual([none.matched, none.hidden], [0, { unpassed: 1, otherIndustries: null }])
  const some = data.query(q({ mode: 'passed', search: '00' }))
  assert.deepEqual([some.matched, some.hidden.unpassed], [2, 2])
  assert.deepEqual(data.query(q({ mode: 'all', search: '示例银行' })).hidden, { unpassed: null, otherIndustries: null })
  assert.deepEqual(data.query(q({ mode: 'passed' })).hidden, { unpassed: null, otherIndustries: null })

  const elsewhere = data.query(q({ mode: 'all', search: '示例银行', industry: '化学制药' }))
  assert.deepEqual([elsewhere.matched, elsewhere.hidden], [0, { unpassed: null, otherIndustries: 1 }])
})
