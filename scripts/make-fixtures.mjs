// Writes every file under fixtures/: a complete sample data root about fictional companies. Every
// number comes from a seeded pseudo-random generator here, so the output is the same on each run
// and owes nothing to any real security or market; nothing is read from outside this script.
// Values in data files are kept to eight significant digits (the panel rounds them for display),
// so they cannot by chance repeat a real two-place price or ratio; numbers written into Markdown
// text have at most one decimal place.
// Usage: node scripts/make-fixtures.mjs [out-dir]   (default: fixtures/ of this repository)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(process.argv[2] ?? join(repo, 'fixtures'))
const SEED = 20261216

/** mulberry32: a small, fixed pseudo-random sequence. */
function generator(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const between = (lo, hi) => lo + (hi - lo) * next()
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
  return { next, between, normal }
}
const rnd = generator(SEED)

/** The sub-folders this script owns are emptied first, so a file it no longer writes does not linger. */
for (const dir of ['bars', 'calls', 'hidiv', 'macro', 'redflags', 'research']) rmSync(join(out, dir), { recursive: true, force: true })

const long = (x) => Number(x.toPrecision(8))

function write(path, content) {
  const file = join(out, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n')
}

// ---- 公司 -----------------------------------------------------------------------------------

const CO = {
  energy: { symbol: '900001', name: '示例能源', market: 'A', industry: '电力' },
  apparel: { symbol: '900002', name: '示例服饰', market: 'A', industry: '服装家纺' },
  grid: { symbol: '900003', name: '示例电网', market: 'A', industry: '电力' },
  appliance: { symbol: '009001', name: '示例电器', market: 'A', industry: '家用电器' },
  pharma: { symbol: '009002', name: '示例制药', market: 'A', industry: '化学制药' },
  bank: { symbol: '009003', name: '示例银行', market: 'A', industry: '银行' },
  auto: { symbol: 'ZEXA', name: '示例汽车', market: 'US' },
  chip: { symbol: 'QOVR', name: '示例芯片', market: 'US' }
}

// ---- K 线 -----------------------------------------------------------------------------------

const LAST_DAY = '2026-12-09'
const DAYS = 780

/** Weekdays ending on LAST_DAY, oldest first. */
function weekdays(count) {
  const days = []
  for (let d = new Date(`${LAST_DAY}T00:00:00Z`); days.length < count; d = new Date(d.getTime() - 86_400_000)) {
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) days.push(d.toISOString().slice(0, 10))
  }
  return days.reverse()
}

/** A random walk with drift and volatility, as daily bars. */
function walk({ start, drift, vol, volume }) {
  const t = weekdays(DAYS)
  const bars = { t, o: [], h: [], l: [], c: [], v: [] }
  let close = start
  for (let i = 0; i < t.length; i++) {
    const open = long(close * (1 + rnd.normal() * vol * 0.2))
    const next = long(open * Math.exp(drift + rnd.normal() * vol))
    const high = long(Math.max(open, next) * (1 + Math.abs(rnd.normal()) * vol * 0.5))
    const low = long(Math.min(open, next) * (1 - Math.abs(rnd.normal()) * vol * 0.5))
    bars.o.push(open)
    bars.c.push(next)
    bars.h.push(Math.max(high, open, next))
    bars.l.push(Math.min(low, open, next))
    bars.v.push(Math.round(volume * Math.exp(rnd.normal() * 0.35)))
    close = next
  }
  return bars
}

const mondayOf = (day) => {
  const d = new Date(`${day}T00:00:00Z`)
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10)
}

/** Weekly bars from daily ones; each week is dated by its last day. */
function weekly(daily, count) {
  const weeks = []
  daily.t.forEach((day, i) => {
    const week = weeks.at(-1)
    if (week && week.monday === mondayOf(day)) {
      week.t = day
      week.h = Math.max(week.h, daily.h[i])
      week.l = Math.min(week.l, daily.l[i])
      week.c = daily.c[i]
      week.v += daily.v[i]
    } else weeks.push({ monday: mondayOf(day), t: day, o: daily.o[i], h: daily.h[i], l: daily.l[i], c: daily.c[i], v: daily.v[i] })
  })
  const kept = weeks.slice(-count)
  return { t: kept.map((w) => w.t), o: kept.map((w) => w.o), h: kept.map((w) => w.h), l: kept.map((w) => w.l), c: kept.map((w) => w.c), v: kept.map((w) => w.v) }
}

const lastDays = (d, n) => Object.fromEntries(Object.entries(d).map(([k, xs]) => [k, xs.slice(-n)]))

const BARS = [
  { file: 'FUT_NQ_F.json', symbol: 'NQ=F', name: '纳指100期货', market: 'FUT', walk: { start: 14200, drift: 0.0006, vol: 0.012, volume: 480_000 }, partial: { weekly: true, daily: true } },
  { file: 'A_900001.json', ...CO.energy, walk: { start: 23.6, drift: 0.0003, vol: 0.013, volume: 180_000_000 }, partial: { weekly: true, daily: false } },
  { file: 'US_QOVR.json', ...CO.chip, walk: { start: 78, drift: 0.0011, vol: 0.026, volume: 42_000_000 }, partial: { weekly: true, daily: false } }
]

const AS_OF_BARS = '2026-12-09T15:00:00+08:00'
for (const b of BARS) {
  const daily = walk(b.walk)
  write(`bars/${b.file}`, JSON.stringify({
    symbol: b.symbol, name: b.name, market: b.market, source: '示例数据', as_of: AS_OF_BARS,
    weekly: { last_partial: b.partial.weekly, ...weekly(daily, 156) },
    daily: { last_partial: b.partial.daily, ...lastDays(daily, 260) }
  }) + '\n')
}
write('bars/index.json', {
  as_of: AS_OF_BARS,
  items: [
    ...BARS.map((b) => ({ symbol: b.symbol, name: b.name, market: b.market, file: b.file })),
    { symbol: CO.appliance.symbol, name: CO.appliance.name, market: 'A', file: 'A_009001.json' }
  ]
})

// ---- 高股息 -----------------------------------------------------------------------------------

/** [company, yield range, 3-year yield range, market cap range (亿), passed, reasons] — thresholds: 股息率 ≥ 5.5%, 3 年均 ≥ 5%, 派息率 25%–85%. */
const HIDIV = [
  [CO.pharma, [0.09, 0.13], [0.07, 0.09], [200, 320], true, ''],
  [CO.apparel, [0.07, 0.1], [0.06, 0.08], [280, 420], true, ''],
  [CO.energy, [0.028, 0.045], [0.028, 0.045], [700, 1100], false, '股息率TTM<5.5%; 近3年平均股息率<5%'],
  [CO.grid, [0.025, 0.045], [0.051, 0.06], [600, 1000], false, '股息率TTM<5.5%'],
  [CO.bank, [0.056, 0.07], [0.052, 0.065], [1500, 2600], false, '派息率不在25%-85%']
]
const csvCell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
write('hidiv/hidiv_latest.csv', '﻿' + [
  '代码,名称,行业,股息率TTM,近3年平均股息率,总市值_亿,通过筛选,未通过原因',
  ...HIDIV.map(([c, y, y3, cap, passed, why]) => [c.symbol, c.name, c.industry, long(rnd.between(...y)), long(rnd.between(...y3)), long(rnd.between(...cap)), passed ? 'True' : 'False', csvCell(why)].join(','))
].join('\n') + '\n')

// ---- 财报红旗 ---------------------------------------------------------------------------------

const AS_OF_FLAGS = '2026-12-08T20:00:00+08:00'
const FY5 = ['FY2021', 'FY2022', 'FY2023', 'FY2024', 'FY2025']
const NOTE = '示例数值，仅用于展示格式'
/** One check; `range` is where its random value falls, chosen to agree with `status`. */
const check = (key, name, threshold, status, range, detail, periods, source = '示例年报') => ({
  key, name, value: range === null ? null : long(rnd.between(...range)), threshold, status, detail, periods, source
})
const CHECKS = {
  appliance: [
    check('cfo_ni_5y', '近5年累计净现比', '< 0.6', 'flag', [0.4, 0.58], NOTE, FY5),
    check('ar_growth', '应收增速 − 营收增速', '> 0.15', 'flag', [0.17, 0.3], NOTE, ['FY2024', 'FY2025']),
    check('other_receivables', '其他应收 / 总资产', '> 0.05', 'ok', [0.005, 0.03], '', ['FY2025']),
    check('goodwill_equity', '商誉 / 净资产', '> 0.45', 'ok', [0.01, 0.1], NOTE, ['FY2025']),
    check('audit', '审计意见', '非标', 'review', null, NOTE, ['FY2025'])
  ],
  pharma: [
    check('cfo_ni_5y', '近5年累计净现比', '< 0.6', 'flag', [0.4, 0.58], NOTE, FY5),
    check('ar_growth', '应收增速 − 营收增速', '> 0.15', 'flag', [0.17, 0.35], NOTE, ['FY2024', 'FY2025']),
    check('rd_cap', '研发资本化率', '> 30%', 'na', null, NOTE, [], null)
  ],
  energy: [
    check('cfo_ni_5y', '近5年累计净现比', '< 0.6', 'ok', [1.3, 2], NOTE, FY5),
    check('ar_growth', '应收增速 − 营收增速', '> 0.15', 'ok', [-0.06, 0.05], '', ['FY2024', 'FY2025']),
    check('debt_cost', '有息负债 / 净资产', '> 1.5', 'ok', [0.6, 1.2], '新电站并表后', ['FY2025']),
    check('related_party', '关联交易占营收', '> 5%', 'unknown_status', [0.02, 0.09], '状态值不在约定里，显示原文', ['FY2025'])
  ],
  auto: [
    check('cfo_ni_5y', '近5年累计净现比', '< 0.6', 'ok', [1, 1.6], NOTE, FY5),
    check('ar_growth', '应收增速 − 营收增速', '> 0.15', 'flag', [0.16, 0.25], NOTE, ['FY2024', 'FY2025']),
    check('inventory_days', '存货周转天数变化', '> 15 天', 'review', [9, 14], NOTE, ['FY2024', 'FY2025']),
    check('goodwill_equity', '商誉 / 净资产', '> 0.45', 'ok', [0.01, 0.05], NOTE, ['FY2025']),
    check('capex_dep', '资本开支 / 折旧', '> 3', 'ok', [1.5, 2.6], '扩产期，仍在阈值内', FY5),
    check('related_party', '关联交易占营收', '> 5%', 'na', null, '示例：没有该披露项，需读年报附注', [], null)
  ]
}
const FLAGGED = [
  [CO.auto, 'US_ZEXA.json', CHECKS.auto, 'FY2021–FY2025 + TTM'],
  [CO.appliance, 'A_009001.json', CHECKS.appliance, 'FY2021–FY2025'],
  [CO.energy, 'A_900001.json', CHECKS.energy, 'FY2021–FY2025'],
  [CO.pharma, 'A_009002.json', CHECKS.pharma, 'FY2021–FY2025']
]
const flags = (checks) => checks.filter((c) => c.status === 'flag').length
for (const [c, file, checks, basis] of FLAGGED)
  write(`redflags/${file}`, { symbol: c.symbol, name: c.name, market: c.market, as_of: AS_OF_FLAGS, fiscal_basis: basis, checks, flag_count: flags(checks) })
write('redflags/index.json', {
  as_of: AS_OF_FLAGS,
  items: [
    ...FLAGGED.map(([c, file, checks]) => ({ symbol: c.symbol, name: c.name, market: c.market, file, flag_count: flags(checks) })),
    { symbol: CO.bank.symbol, name: CO.bank.name, market: 'A', file: 'A_009003.json', flag_count: 0 }
  ]
})

// ---- 研究卡片 ---------------------------------------------------------------------------------

/** A row of three yearly values growing by about `growth` a year from `start`. */
function series3(start, growth) {
  const xs = [start]
  for (let i = 1; i < 3; i++) xs.push(xs[i - 1] * (1 + growth + rnd.normal() * 0.04))
  return xs.map((x) => x.toFixed(1))
}
const row = (label, xs) => `| ${label} | ${xs.join(' | ')} |`

write('research/index.json', [
  { code: CO.energy.symbol, name: CO.energy.name, updated: '2026-12-08', one_liner: '虚构的水电运营商：现金流稳定，分红逐年提高。', file: '900001.md' },
  { code: CO.auto.symbol, name: CO.auto.name, updated: '2026-12-07', one_liner: '虚构的电动车厂商：储能业务增长快，汽车利润率下行；应收红旗待解释。', file: 'ZEXA.md' },
  { code: CO.appliance.symbol, name: CO.appliance.name, updated: '2026-12-05', one_liner: '虚构的家电厂商：放在子目录里的卡片。', file: 'cards/009001.md' },
  { code: '999999', name: '越界示例', updated: '2026-12-01', one_liner: 'file 指向 research 目录以外，插件拒绝打开。', file: '../macro/calendar_latest.json' }
])

write('research/900001.md', `# 示例能源（900001）研究卡

> 一句话：虚构的水电运营商，所有数字都是脚本随机生成的，只用来展示卡片的排版。

## 一页结论

1. **生意**：靠来水发电，成本以折旧为主。[事实]
2. **现金流**：经营现金流连续三年高于净利润。[推断]
3. **分红**：每股分红逐年提高。[观点]

## 1. 从利润到现金

| 项目 | 2023 | 2024 | 2025 |
|:---|---:|---:|---:|
${row('归母净利润（亿元）', series3(rnd.between(40, 60), 0.08))}
${row('经营现金流（亿元）', series3(rnd.between(80, 110), 0.06))}
${row('每股分红（分）', series3(rnd.between(30, 50), 0.1))}

- **基本面**：来水正常年份利润稳定。
- **负债**：有息负债逐年下降。[待核对]

## 2. 风险

1. **风险**：来水偏枯导致发电量下滑。
2. 电价政策调整。

来源见 [示例年报](https://example.com/report)，图片不加载：![发电量走势](https://example.com/chart.png)

<script>alert('这段 HTML 只按文字显示')</script>

\`代码\` 和 **粗体** 正常显示。

来源：示例年报 2023–2025；示例行情 2026-12-08
`)

write('research/ZEXA.md', `# 示例汽车（ZEXA）研究卡

> 一句话：虚构的电动车厂商，储能业务增长快，汽车利润率下行，等应收和存货的红旗解释清楚再看。

## 从利润到现金

| 项目 | FY2023 | FY2024 | FY2025 |
|:---|---:|---:|---:|
${row('净利润（亿美元）', series3(rnd.between(30, 45), -0.12))}
${row('经营现金流（亿美元）', series3(rnd.between(45, 60), 0.04))}

- **基本面**：汽车毛利率连续下行，储能业务增速高。[事实]
- **估值**：按自由现金流计偏贵。[观点]

## 风险

1. 应收增速明显快于营收（见财报红旗）。
2. 新车型备货推高存货周转天数。
`)

write('research/cards/009001.md', `# 示例电器（009001）

虚构的家电厂商，这张卡片放在 \`research/cards/\` 子目录里，用来展示 \`file\` 可以带子目录。

- 空调和小家电两条业务线
- 两项财报红旗待解释
`)

// ---- 电话会（时间是随手写的整数秒） ----------------------------------------------------------------

write('calls/index.json', [
  { ticker: 'QOVR', period: 'FY27Q3', call_date: '2026-11-17', file: 'QOVR_FY27Q3.md', generated_at: '2026-12-09T00:38:49-05:00', summary_file: 'QOVR_FY27Q3.summary.md' },
  { ticker: 'QOVR', period: 'FY27Q2', call_date: '2026-08-26', file: 'QOVR_FY27Q2.md', generated_at: '2026-12-08T22:00:00-05:00' },
  { ticker: 'XX', period: 'FY26Q1', call_date: '2026-05-01', file: '../research/900001.md', generated_at: null }
])
write('calls/QOVR_FY27Q3.json', {
  ticker: 'QOVR', period: 'FY27Q3', call_date: '2026-11-17', source_url: 'https://example.com/calls/qovr-fy27q3', duration_sec: 30, model: '示例转写模型', generated_at: '2026-12-09T00:38:49-05:00',
  segments: [
    { start: 0, end: 3, text: 'All lines have been placed on mute.', section: 'operator' },
    { start: 4, end: 9, text: 'Good afternoon and welcome. Starforge is ramping.', section: 'prepared' },
    { start: 10, end: 14, text: 'Starforge demand is strong. STARFORGE again.', section: 'qa' },
    { start: 15, end: 17, text: 'Your next question comes from Example Securities.', section: 'operator' },
    { start: 18, end: 20, text: 'Thank you all.', section: 'closing' }
  ]
})
write('calls/QOVR_FY27Q3.md', `# QOVR FY27Q3 业绩电话会文字稿

> **机器转写，可能有错。** 人名、数字和专有名词请以公司公告或原始录音为准。

- 电话会日期：2026-11-17（美东）
- 来源：第三方转播，非公司官方回放；示例直播转播（虚构公司、虚构内容）
- 来源 URL：https://example.com/calls/qovr-fy27q3
- 音频时长：00:00:30（30 秒）
- 转写模型：示例转写模型
- 生成时间：2026-12-09T00:38:49-05:00
- 分段：Operator / 公司发言 / 问答 按关键词粗分，未区分具体说话人

## 公司发言

**[00:00:00]** Operator：All lines have been placed on mute.

## 问答

**[00:00:10]** Starforge demand is strong.
`)
write('calls/QOVR_FY27Q3.summary.md', `# QOVR FY27Q3 电话会总结（示例）

> 示例：虚构公司「示例芯片」的虚构电话会，按 docs/data-format.md 的约定写成，用来展示总结页和引用跳转。

## 一句话结论

新产品线 Starforge 开始放量，问答里需求表述积极。[推断]

## 关键数字

| 项目 | 数值 | 出处 |
|---|---:|---|
| 开场到正式发言 | 约 4 秒 | [@00:00:04] |
| 问答开始 | 第 10 秒 | [@00:00:10] |

- 管理层说 Starforge 正在爬坡。[事实] [@00:00:04]
- 问答第一题就提到需求强。[事实] [@00:00:10]

## 问答要点

- Example Securities 提问。[@00:00:15]

## 风险和跟踪

- 结束语之后没有更多内容。[@00:00:18]
`)

// ---- 宏观 -------------------------------------------------------------------------------------

const MONTHS = Array.from({ length: 36 }, (_, i) => {
  const m = 12 + i // 2023-12 … 2026-11
  return `${2023 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}`
})

/** `n` points of a mean-reverting walk around `level`, last one last; `gaps` are indexes left null. */
function path(n, level, step, gaps = []) {
  const xs = []
  let x = level + rnd.normal() * step * 3
  for (let i = 0; i < n; i++) {
    x += (level - x) * 0.15 + rnd.normal() * step
    xs.push(gaps.includes(i) ? null : long(x))
  }
  return xs
}

const trendOf = (now, prev) => (now > prev ? 'up' : now < prev ? 'down' : 'flat')

/** A tile whose value and previous value are the last two points of its series. */
function tile(t) {
  const n = t.points ?? 36
  const v = path(n, t.level, t.step, t.gaps)
  const value = v.at(-1)
  const prev = v.at(-2) ?? v.at(-3)
  return {
    key: t.key, group: t.group, name: t.name, value, unit: t.unit, period: t.period ?? '2026-11', prev, prev_period: t.prev_period ?? '2026-10',
    trend: t.trend ?? trendOf(value, prev), signal: t.signal ?? null, signal_note: t.signal_note ?? null,
    series: { t: MONTHS.slice(-n), v }, source: '示例数据', status: t.status ?? 'ok', status_note: t.status_note ?? null,
    ...(t.extra ? { extra: Object.fromEntries(t.extra.map(([k, level]) => [k, long(level + rnd.normal() * 0.1)])) } : {})
  }
}

const US = [
  { key: 'growth_pmi', group: '增长', name: 'ISM 制造业 PMI', unit: '', level: 48, step: 0.6, signal: 'contraction', signal_note: '连续 3 个月 < 50' },
  { key: 'cpi', group: '物价', name: 'CPI 同比', unit: '%', level: 2.8, step: 0.12 },
  { key: 'core_cpi', group: '物价', name: '核心 CPI 同比', unit: '%', level: 3.1, step: 0.1, gaps: [13] },
  { key: 'term_spread', group: '利率', name: '10Y-3M 期限利差', unit: 'pct', level: -0.2, step: 0.08, gaps: [20, 21], signal: 'inverted', signal_note: '倒挂第 4 个月，幅度收窄', extra: [['10Y', 4.3], ['3M', 4.5]] },
  { key: 'credit', group: '信用', name: '高收益债利差', unit: '%', level: 3.6, step: 0.12, status: 'stale', status_note: '上游 2026-11-28 后未更新' },
  { key: 'dxy', group: '美元', name: '美元指数 DXY', unit: '', level: 104, step: 0.9 },
  { key: 'mktcap_gdp', group: '估值', name: '股市总市值 / GDP', unit: '倍', level: 1.8, step: 0.03, points: 12, period: '2026-Q3', prev_period: '2026-Q2', signal: 'sideways', signal_note: '高于 10 年 90% 分位' }
]
const CN = [
  { key: 'growth_pmi', group: '增长', name: '官方制造业 PMI', unit: '', level: 50.2, step: 0.4, signal: 'expansion', signal_note: '重回 50 以上' },
  { key: 'cpi', group: '物价', name: 'CPI 同比', unit: '%', level: 0.5, step: 0.12 },
  { key: 'core_cpi', group: '物价', name: '核心 CPI 同比', unit: '%', level: 0.8, step: 0.06 },
  { key: 'term_spread', group: '利率', name: '10Y-1Y 国债利差', unit: 'pct', level: 0.4, step: 0.04, signal: 'normal', signal_note: '曲线正常向上', extra: [['10Y', 1.8], ['1Y', 1.4]] },
  null,
  { key: 'dxy', group: '汇率', name: '美元兑人民币中间价', unit: '', level: 7.15, step: 0.03, trend: 'sideways' },
  { key: 'mktcap_gdp', group: '估值', name: 'A 股总市值 / GDP', unit: '倍', level: 0.75, step: 0.015, points: 12, period: '2026-Q3', prev_period: '2026-Q2' }
]
const unavailable = { key: 'credit', group: '信用', name: '社融存量同比', value: null, unit: '%', period: '2026-11', prev: null, prev_period: '2026-10', trend: null, signal: null, signal_note: null, series: null, source: '示例数据', status: 'unavailable', status_note: '源接口本月改版，待接入' }
write('macro/dashboard_latest.json', {
  as_of: '2026-12-09T08:30:00+08:00',
  regions: { US: { tiles: US.map(tile) }, CN: { tiles: CN.map((t) => (t ? tile(t) : unavailable)) } }
})

const pct = (lo, hi) => `${rnd.between(lo, hi).toFixed(1)}%`
write('macro/calendar_latest.json', {
  as_of: '2026-12-08T16:00:00+08:00',
  events: [
    { time_utc: '2026-12-09T01:30:00Z', country: '中国', title: '11月 CPI 年率', importance: 2, forecast: pct(0.2, 0.8), previous: pct(0.1, 0.6), actual: null, source: '示例数据' },
    { time_utc: '2026-12-09T01:30:00Z', country: '中国', title: '11月 PPI 年率', importance: 2, forecast: pct(-2.5, -1), previous: pct(-2.5, -1), actual: null, source: '示例数据' },
    { time_utc: '2026-12-10T13:30:00Z', country: '美国', title: '11月 CPI 月率', importance: 1, forecast: pct(0.1, 0.4), previous: pct(0.1, 0.4), actual: null, source: '示例数据' },
    { time_utc: '2026-12-10T13:30:00Z', country: '美国', title: '11月核心 CPI 年率', importance: 1, forecast: pct(2.6, 3.4), previous: pct(2.6, 3.4), actual: null, source: '示例数据' },
    { time_utc: '2026-12-11T19:00:00Z', country: '美国', title: '美联储利率决议（上限）', importance: 1, forecast: pct(3.5, 4.5), previous: pct(3.5, 4.5), actual: null, source: '示例数据' },
    { time_utc: '2026-12-12T02:00:00Z', country: '中国', title: '11月社会融资规模增量（亿元）', importance: 3, forecast: null, previous: String(Math.round(rnd.between(8000, 20000) / 100) * 100), actual: null, source: null },
    { time_utc: '2026-12-08T07:00:00Z', country: '德国', title: '11月 CPI 终值 年率', importance: 3, forecast: pct(1.5, 2.5), previous: pct(1.5, 2.5), actual: pct(1.5, 2.5), source: '示例数据' }
  ]
})

console.log(`已写入 ${out}`)
