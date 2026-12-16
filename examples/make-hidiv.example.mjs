// 示例骨架：读你自己的一张表，套你自己的筛选规则，写出面板「高股息」页要的两个文件：
//   <数据根目录>/hidiv/hidiv_latest.csv   每行一只股票，带「通过筛选」「未通过原因」
//   <数据根目录>/hidiv/hidiv_latest.json  数据时间、通过数、阈值、列序、口径
// 用法：node examples/make-hidiv.example.mjs <输入表.csv> <数据根目录>
// 例如：node examples/make-hidiv.example.mjs examples/hidiv-input.example.csv ~/guanchao-data
// 输入表 examples/hidiv-input.example.csv 里的公司和数字都是虚构的。脚本只演示「读表 → 判断 → 写文件」
// 的形状，不含任何选股方法；下面 RULES 里的数值全是占位，换成你自己的。
// 这里的 CSV 读法很简单：不支持带引号、带逗号的单元格；你的表复杂时换成正经的 CSV 库。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const [input, rootArg] = process.argv.slice(2)
if (!input || !rootArg) {
  console.error('用法：node examples/make-hidiv.example.mjs <输入表.csv> <数据根目录>')
  process.exit(2)
}
const root = resolve(rootArg.replace(/^~(?=\/|$)/, homedir()))

/**
 * 你的筛选规则。每条：
 * - key：写进 hidiv_latest.json 的 thresholds。用面板认识的键（见 README.zh-CN.md「高股息」一节）会显示成中文标签，
 *   比如 dividend_yield_ttm_min 显示为「股息率TTM ≥ x%」；别的键原样显示为「键：值」。
 * - column：拿哪一列比；op：'>=' 或 '<='；value：和多少比。
 * 数值全是占位（0 和 1 等于不筛），换成你自己的。规则可以增删。
 */
const RULES = [
  { key: 'dividend_yield_ttm_min', column: '股息率TTM', op: '>=', value: 0 /* 换成你自己的 */, percent: true },
  { key: 'consecutive_years_min', column: '连续分红年数', op: '>=', value: 0 /* 换成你自己的 */, percent: false },
  { key: 'debt_ratio_max', column: '资产负债率', op: '<=', value: 1 /* 换成你自己的 */, percent: true }
]

function readCsv(text) {
  const [head, ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
  const names = head.split(',').map((s) => s.trim())
  return lines.map((line) => Object.fromEntries(line.split(',').map((v, i) => [names[i], v.trim()])))
}

const num = (s) => (s === undefined || s === '' || !Number.isFinite(Number(s)) ? null : Number(s))
const show = (rule) => (rule.percent ? `${rule.value * 100}%` : String(rule.value))

/** 你的表里没有、要自己算的列。这里只演示一种口径：每股分红 ÷ 收盘价。 */
function derive(row) {
  const price = num(row['收盘价'])
  const dps = num(row['TTM每股现金分红'])
  return { ...row, 股息率TTM: price && dps !== null ? String(dps / price) : '' }
}

/** 一行没过的原因；空数组就是通过。原因写什么，面板就在那一行下面列什么。 */
function failures(row) {
  return RULES.flatMap((rule) => {
    const v = num(row[rule.column])
    if (v === null) return [`缺少${rule.column}`]
    const ok = rule.op === '>=' ? v >= rule.value : v <= rule.value
    return ok ? [] : [`${rule.column}${rule.op === '>=' ? '<' : '>'}${show(rule)}`]
  })
}

const rows = readCsv(readFileSync(input, 'utf8')).map(derive)
const COLUMNS = ['代码', '名称', '行业', '收盘价', 'TTM每股现金分红', '股息率TTM', '连续分红年数', '资产负债率', '通过筛选', '未通过原因']
const out = rows.map((row) => {
  const why = failures(row)
  return { ...row, 通过筛选: why.length === 0 ? 'True' : 'False', 未通过原因: why.join('; ') }
})

const dir = join(root, 'hidiv')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'hidiv_latest.csv'), [COLUMNS.join(','), ...out.map((r) => COLUMNS.map((c) => r[c] ?? '').join(','))].join('\n') + '\n')
writeFileSync(
  join(dir, 'hidiv_latest.json'),
  JSON.stringify(
    {
      run_at: new Date().toISOString(),
      total: out.length,
      passed: out.filter((r) => r.通过筛选 === 'True').length,
      thresholds: Object.fromEntries(RULES.map((r) => [r.key, r.value])),
      columns: ['名称', '代码', '行业', '收盘价', '股息率TTM', '连续分红年数', '资产负债率', '红旗'],
      definitions: { 股息率TTM: 'TTM每股现金分红 ÷ 收盘价（示例口径，换成你自己的）' }
    },
    null,
    2
  ) + '\n'
)
console.log(`写好了 ${join(dir, 'hidiv_latest.csv')} 和 hidiv_latest.json：${out.length} 行，通过 ${out.filter((r) => r.通过筛选 === 'True').length} 行`)
