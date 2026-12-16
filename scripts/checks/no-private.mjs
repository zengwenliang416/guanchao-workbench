// Fails when any file of the repository (tracked, or new and not ignored) holds a local path, a
// term from a private term list, or a security code taken from a private data folder.
// Usage: node scripts/checks/no-private.mjs [--terms <file>] [--codes-from <data root>]
// `--terms` (default `.no-private/terms.tsv`, which git ignores) holds one `label<TAB>regex` per
// line (`#` starts a comment); each regex is tested case-insensitively, line by line. The list is
// kept out of the repository because the terms themselves are what must not be published.
// `--codes-from` (or the env NO_PRIVATE_CODES_FROM) reads that folder without writing to it and
// collects every A-share and US code its files name (the `代码` column of CSVs, `symbol` / `code` /
// `ticker` fields of JSON, `<market>_<symbol>` file names); the list lives only in memory. Futures
// and crypto symbols are public instruments, not companies, and are left out. In JSON files only
// string values are searched for codes, so a six-digit volume is not taken for one.
// With `--codes-from`, also compares the decimals (two or more places, four or more significant
// digits) of each of our files with the ones in that folder and in each `--also-from <dir>` (read
// only, kept in memory); see MIN_DIGITS and MAX_SHARED.
// A part that has no input is skipped and the output says so; a terms file that git tracks fails.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = resolve(fileURLToPath(import.meta.url), '../../..')
const args = process.argv.slice(2)
const opt = (name) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : null
}
const home = (path) => resolve(path.replace(/^~(?=\/|$)/, homedir()))

/** Local paths are never needed in this repository, whoever runs the check. */
const PATHS = [['本机路径', /\/Users\/|\/Volumes\/|[A-Z]:\\Users\\|\/home\/(?!me\b)[a-z]/]]

function readTerms(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => {
      const [label, pattern] = line.split('\t')
      if (!pattern) throw new Error(`${file}：这一行应为「标签<TAB>正则」：${line}`)
      return [label, new RegExp(pattern, 'i')]
    })
}

const termsFile = home(opt('terms') ?? join(repo, '.no-private/terms.tsv'))
const terms = existsSync(termsFile) ? readTerms(termsFile) : null
const WORDS = [...PATHS, ...(terms ?? [])]

/** The author's public handle (LICENSE) is removed from a line before the terms are tested. */
const AUTHOR = 'Zengwenliang0416'

function files() {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: repo, encoding: 'utf8' })
  return out.split('\0').filter(Boolean)
}

function collectCodes(dir) {
  const codes = new Set()
  let skipped = 0
  const add = (symbol, market) => {
    if (typeof symbol !== 'string') return
    const s = symbol.trim()
    if (s === '') return
    if (market === 'FUT' || market === 'CRYPTO' || /=F$|-USDT?$/i.test(s)) return void skipped++
    codes.add(s)
  }
  const walkJson = (v, market) => {
    if (Array.isArray(v)) return v.forEach((x) => walkJson(x, market))
    if (!v || typeof v !== 'object') return
    const m = typeof v.market === 'string' ? v.market : market
    for (const key of ['symbol', 'code', 'ticker']) if (typeof v[key] === 'string') add(v[key], m)
    for (const x of Object.values(v)) if (x && typeof x === 'object') walkJson(x, m)
  }
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name)
      if (statSync(path).isDirectory()) {
        walk(path)
        continue
      }
      const fromName = /^(A|US|FUT|CRYPTO)_(.+)\.json$/.exec(name)
      if (fromName) add(fromName[1] === 'FUT' || fromName[1] === 'CRYPTO' ? '' : fromName[2], fromName[1])
      if (extname(name) === '.json') {
        try {
          walkJson(JSON.parse(readFileSync(path, 'utf8')), null)
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error
        }
      }
      if (extname(name) === '.csv') {
        const [head, ...rows] = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
        const at = head.split(',').indexOf('代码')
        if (at >= 0) for (const row of rows) add(row.split(',')[at], 'A')
      }
    }
  }
  walk(dir)
  return { codes, skipped }
}

const codesFrom = opt('codes-from') ?? process.env.NO_PRIVATE_CODES_FROM ?? null
const codeDir = codesFrom ? home(codesFrom) : null
const { codes, skipped } = codeDir ? collectCodes(codeDir) : { codes: new Set(), skipped: 0 }

/** A decimal with two or more places, not part of a version (0.28.2) or a clock time (15:00:01.123). */
const DECIMAL = /(?<![\d.:])-?\d+\.\d{2,}(?![\d.])/g
const canonical = (text) => String(Number(text))
/**
 * Only numbers of four or more significant digits are compared. Shorter ones (0.05, 1.55, 30.1)
 * are not a fingerprint: measured against the private data, 94% of random two-place decimals
 * under 1 and 92% under 100 already occur in it, so any file of numbers would match.
 */
const MIN_DIGITS = 4
const telling = (n) => n.replace(/^-/, '').replace('.', '').replace(/^0+/, '').length >= MIN_DIGITS
const decimals = (text) => new Set([...text.matchAll(DECIMAL)].map((m) => canonical(m[0])).filter(telling))

function collectNumbers(dirs) {
  const numbers = new Set()
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const path = join(d, name)
      if (statSync(path).isDirectory()) walk(path)
      else for (const n of decimals(readFileSync(path, 'utf8'))) numbers.add(n)
    }
  }
  for (const d of dirs) walk(d)
  return numbers
}

/** Third-party files copied unchanged; their numbers say nothing about our data. */
const NOT_OURS = /^src\/vendor\/|^package-lock\.json$/
/** A file whose numbers overlap the private ones in more than this many distinct values, or in more than this share of its own, fails. */
const MAX_SHARED = 3
const MAX_SHARE = 0.05

const alsoFrom = args.flatMap((a, i) => (args[i - 1] === '--also-from' ? [home(a)] : []))
const numbers = codeDir ? collectNumbers([codeDir, ...alsoFrom]) : null
const numberRows = []

const hits = []
const list = files()
const inRepo = relative(repo, termsFile)
if (!inRepo.startsWith('..') && list.includes(inRepo) && execFileSync('git', ['ls-files', inRepo], { cwd: repo, encoding: 'utf8' }).trim() !== '') hits.push(`${inRepo}: 私有词表被 git 跟踪了，应只放在本机`)
for (const file of list) {
  for (const [label, re] of WORDS) if (re.test(file)) hits.push(`${file}: 文件名含「${label}」`)
  for (const part of file.split(/[/._\-]/)) if (codes.has(part)) hits.push(`${file}: 文件名含真实代码 ${part}`)
  const text = readFileSync(join(repo, file)).toString('utf8')
  if (numbers && !NOT_OURS.test(file)) {
    const own = decimals(text)
    const shared = [...own].filter((n) => numbers.has(n))
    if (own.size > 0) numberRows.push({ file, total: own.size, shared: shared.length })
    if (shared.length > MAX_SHARED || (own.size > 0 && shared.length / own.size > MAX_SHARE))
      hits.push(`${file}: ${own.size} 个小数里有 ${shared.length} 个和私有数据相同（${shared.slice(0, 6).join('、')}${shared.length > 6 ? '…' : ''}）`)
  }
  text.split('\n').forEach((line, i) => {
    const own = line.replaceAll(AUTHOR, '')
    for (const [label, re] of WORDS) if (re.test(own)) hits.push(`${file}:${i + 1}: 「${label}」 ${line.trim().slice(0, 120)}`)
    if (codes.size === 0) return
    const scanned = file.endsWith('.json') ? (line.match(/"(?:[^"\\]|\\.)*"/g) ?? []).join(' ') : line
    for (const m of scanned.matchAll(/(?<![0-9])\d{6}(?![0-9])|(?<![A-Za-z0-9])[A-Z]{1,6}(?![A-Za-z0-9])/g)) if (codes.has(m[0])) hits.push(`${file}:${i + 1}: 真实代码 ${m[0]}`)
  })
}

console.log(`扫描 ${list.length} 个文件`)
console.log(terms ? `私有词表 ${terms.length} 条（${relative(repo, termsFile).startsWith('..') ? termsFile.replace(homedir(), '~') : relative(repo, termsFile)}，不在仓库里）＋本机路径` : `没有私有词表（${termsFile.replace(homedir(), '~')}），只查本机路径`)
console.log(codeDir ? `真实代码 ${codes.size} 个（只在内存里，取自 --codes-from 指定的目录；另有 ${skipped} 处期货、加密代码不算）` : '没有给 --codes-from，跳过真实代码扫描')
if (numbers) {
  console.log(`数字指纹：私有数据里两位以上、${MIN_DIGITS} 位以上有效数字的小数 ${numbers.size} 个（取自 --codes-from${alsoFrom.length ? ` 和 ${alsoFrom.length} 个 --also-from 目录` : ''}，只在内存里）；每个文件重合超过 ${MAX_SHARED} 个或超过 ${MAX_SHARE * 100}% 即失败`)
  if (args.includes('--numbers-table')) for (const r of numberRows) console.log(`  ${r.shared}/${r.total}  ${r.file}`)
} else console.log('没有给 --codes-from，跳过数字指纹检查')
if (hits.length > 0) {
  console.log(`发现 ${hits.length} 处：`)
  for (const h of hits) console.log(`  ${h}`)
  process.exit(1)
}
console.log('通过：没有发现')
