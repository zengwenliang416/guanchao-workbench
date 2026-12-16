// Offline screenshots of the panel at a given width, with no network at all: the real worker runs in
// Node behind a stand-in of the worker API, its calendars, prices and logos come from the fakes
// below (never a real request), the page's clock is fixed, every page request other than this
// script's own server is failed over the DevTools protocol, and Orca's theme variables are set to
// the values of Orca's default light and dark themes.
// Usage: node scripts/offline-shots.mjs <out-dir> [--width 360] [--height 960] [--only <name>[,<name>]] [--root <data root>]
// Needs Google Chrome at the usual macOS path.
// Each shot is <out-dir>/<name>-<theme>-<width>.png; the list is SHOTS below. Shots marked `optIn` run
// only when `--only` names them.
// `--root` copies that data root instead of fixtures/ (a 高股息 JSON is added only when it has none),
// for shots of files made by the README's example scripts; `kline-crypto` needs a research card and
// bars for BTC-USD there.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { register } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (error) {
    if (!specifier.startsWith('.') || /\\.[cm]?[jt]sx?$/.test(specifier)) throw error
    return next(specifier + '.ts', context)
  }
}`)
)

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const outDir = resolve(args[0] ?? 'shots')
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const width = Number(opt('width', '360'))
const height = Number(opt('height', '960'))
const only = opt('only', null)?.split(',') ?? null
const rootArg = opt('root', null)
mkdirSync(outDir, { recursive: true })

/** fixtures/ as one data root, with a JSON beside the 高股息 CSV. */
const sampleRoot = mkdtempSync(join(tmpdir(), 'workbench-shots-'))
cpSync(rootArg ? resolve(rootArg) : join(repo, 'fixtures'), sampleRoot, { recursive: true })
if (!existsSync(join(sampleRoot, 'hidiv', 'hidiv_latest.json'))) writeFileSync(join(sampleRoot, 'hidiv', 'hidiv_latest.json'), JSON.stringify({ run_at: '2026-12-08T18:00:00+08:00', thresholds: { dividend_yield_ttm_min: 0.055, min_avg3y_yield: 0.05, payout_ratio_min: 0.25, payout_ratio_max: 0.85, debt_ratio_max: 0.65, consecutive_years_min: 3, market_cap_min_yi: 60, min_fcf_dividend_coverage: 1.2 } }))
/** A data root that does not exist, as on a new install; the panel shows it as ~/guanchao-data. */
const emptyRoot = '/home/me/guanchao-data'

const WED = '2026-12-09T10:30:00+08:00'
const WATCH = [
  { market: 'FUT', symbol: 'NQ=F', target: 21600 },
  { market: 'FUT', symbol: 'ES=F', target: null },
  { market: 'CRYPTO', symbol: 'BTC-USD', target: 98000 },
  { market: 'CRYPTO', symbol: 'ETH-USDT', target: null },
  { market: 'A', symbol: '900001', target: 46.9 },
  { market: 'US', symbol: 'ZEXA', target: null }
]
const MON_LATER = '2026-12-14T10:30:00+08:00'
/** Added on a new install for the crypto shots: two Kraken pairs, a USDT pair, and a code Kraken does not have. */
const CRYPTO_ADDS = [['CRYPTO', 'SOL-USD'], ['CRYPTO', 'BTC-USDT'], ['CRYPTO', 'ETH-USDT'], ['CRYPTO', 'NOSUCHCOIN']]

const SAMPLE_ALERTS = {
  readUpTo: '',
  list: [
    { id: 'cross:FUT:NQ=F@21600:a', at: '2026-12-09T02:20:00.000Z', kind: 'cross', key: 'FUT:NQ=F', name: '纳指 100 期货', text: '实时价 21480.5 跌到目标价 21600 以下（报价 2026-12-09 10:20）', evidence: { tab: 'watch', label: '自选' } },
    { id: 'recover:CRYPTO:BTC-USD@98000:b', at: '2026-12-09T01:10:00.000Z', kind: 'recover', key: 'CRYPTO:BTC-USD', name: '比特币', text: '实时价 98120 回到目标价 98000 以上（报价 2026-12-09 09:10）', evidence: { tab: 'watch', label: '自选' } }
  ]
}

/** name, theme, root, page clock, ui state, and an optional drive step run before the shot. */
const SHOTS = [
  ...['light', 'dark'].flatMap((theme) => [
    { name: 'hidiv', theme, root: sampleRoot, now: WED, ui: { tab: 'hidiv', hidiv: { mode: 'all' } } },
    { name: 'hidiv-redflags', theme, root: sampleRoot, now: WED, ui: { tab: 'hidiv', hidiv: { mode: 'all' } }, drive: openHidivRow('009002') },
    { name: 'watch', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, store: { watchlist: WATCH } },
    { name: 'quality', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, store: { watchlist: WATCH }, stallFutures: true, drive: openQuality },
    { name: 'sources', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, store: { watchlist: WATCH }, drive: openSources },
    { name: 'changes', theme, root: sampleRoot, now: WED, ui: { tab: 'watch', watch: { page: 'changes' } }, earlierRun: true },
    { name: 'alerts', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, store: { watchlist: WATCH }, workerStore: { alerts: SAMPLE_ALERTS }, drive: openAlerts },
    { name: 'brief', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, store: { watchlist: [...WATCH, { market: 'US', symbol: 'ZEXA', target: null }, { market: 'US', symbol: 'QOVR', target: null }] }, drive: openBriefSheet },
    { name: 'research', theme, root: sampleRoot, now: WED, ui: { tab: 'research' } },
    { name: 'kline', theme, root: sampleRoot, now: WED, ui: { tab: 'research', research: { file: '900001.md', section: null } }, drive: showKline },
    { name: 'research-redflags', theme, root: sampleRoot, now: WED, ui: { tab: 'research', research: { file: 'ZEXA.md', section: null } }, drive: async (cdp) => { await cdp.until(`!!document.querySelector('.rf-table')`); await cdp.evaluate(`document.querySelector('.rf').scrollIntoView({ block: 'start' })`) } },
    { name: 'lookup', theme, root: sampleRoot, now: WED, ui: { tab: 'research' }, drive: async (cdp) => { await cdp.until(`!!document.querySelector('.rc-head .lk-btn')`); await cdp.evaluate(`document.querySelector('.rc-head .lk-btn').click()`); await cdp.until(`!!document.querySelector('.lk-seg button')`) } },
    { name: 'macro', theme, root: sampleRoot, now: WED, ui: { tab: 'macro' } },
    { name: 'macro-points', theme, root: sampleRoot, now: WED, ui: { tab: 'macro' }, drive: openPoints },
    { name: 'macro-calendar', theme, root: sampleRoot, now: WED, ui: { tab: 'macro' }, drive: pickPage('日历') },
    { name: 'week', theme, root: sampleRoot, now: WED, ui: { tab: 'macro' }, drive: async (cdp) => { await pickPage('交易周历')(cdp); for (let i = 0; i < 2; i++) await cdp.evaluate(`document.querySelector('[aria-label="往后翻"]').click()`) } },
    { name: 'calls', theme, root: sampleRoot, now: WED, ui: { tab: 'calls' } },
    { name: 'calls-transcript', theme, root: sampleRoot, now: WED, ui: { tab: 'calls', calls: { file: 'QOVR_FY27Q3.md', filter: 'all' } }, drive: async (cdp) => { await cdp.until(`!!document.querySelector('.cl-summary')`); await cdp.evaluate(`document.querySelector('.cl-summary button.cite')?.click()`) } },
    { name: 'missing', theme, root: emptyRoot, now: WED, ui: { tab: 'hidiv' } },
    { name: 'failed-stale', theme, root: sampleRoot, now: MON_LATER, ui: { tab: 'hidiv', hidiv: { mode: 'all' } }, refuseQuotesAfter: 1, drive: waitFailed },
    { name: 'fix-closed-refused', theme, root: sampleRoot, now: '2026-12-09T14:59:56+08:00', ui: { tab: 'watch' }, store: { watchlist: WATCH }, refuseQuotesFrom: '2026-12-09T15:00:00+08:00', drive: waitClosedRefused },
    { name: 'guide-open', theme, root: sampleRoot, now: WED, ui: { tab: 'hidiv', hidiv: { mode: 'all' } }, drive: openGuide },
    { name: 'watch-add-crypto', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, drive: addWatchItems(CRYPTO_ADDS) },
    { name: 'crypto-quality', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, drive: async (cdp) => { await addWatchItems(CRYPTO_ADDS)(cdp); await openQuality(cdp); await cdp.evaluate(`document.querySelector('.w-quality').scrollIntoView({ block: 'start' })`) } },
    { name: 'coin-kline', theme, root: sampleRoot, now: WED, ui: { tab: 'watch' }, drive: openCoin('CRYPTO:BTC-USD') },
    { name: 'kline-crypto', theme, root: sampleRoot, now: WED, optIn: true, ui: { tab: 'research', research: { file: 'BTC-USD.md', section: null } }, drive: showKline }
  ])
].filter((s) => (only ? only.includes(s.name) : !s.optIn))

// ---- an earlier file of the sample data, so 数据对比 has something to compare ----------------

const { readFileSync } = await import('node:fs')
const history = await import('../src/history/model.ts')
const { loadDataset, hidivAsOf } = await import('../src/hidiv/model.ts')
const { readRedflagsIndex } = await import('../src/redflags/model.ts')

function earlierRun() {
  const csv = join(sampleRoot, 'hidiv/hidiv_latest.csv')
  const json = join(sampleRoot, 'hidiv/hidiv_latest.json')
  const dataset = loadDataset(csv, readFileSync(csv, 'utf8'), json, readFileSync(json, 'utf8'))
  const hidiv = history.hidivSummary(dataset, hidivAsOf(dataset.meta) ?? '2026-12-08')
  const risk = history.riskSummary(readRedflagsIndex('index.json', readFileSync(join(repo, 'fixtures/redflags/index.json'), 'utf8')), '2026-12-08T20:00:00+08:00')
  const back = (s, day) => ({ ...s, asOf: day, items: structuredClone(s.items) })
  const hd = back(hidiv, '2026-12-05')
  const codes = Object.keys(hd.items)
  const passed = codes.filter((k) => hd.items[k].passed)
  const failed = codes.filter((k) => !hd.items[k].passed)
  if (passed[0]) hd.items[passed[0]].passed = false
  if (failed[0]) hd.items[failed[0]].passed = true
  if (passed[1]) hd.items[passed[1]].dividend = String(Number(hd.items[passed[1]].dividend || 1) * 0.9)
  const r = back(risk, '2026-12-05T20:00:00+08:00')
  r.items['A:009001'] = { ...r.items['A:009001'], flags: 1 }
  return { enabledAt: '2026-12-05T09:00:00.000Z', hidiv: [hd], redflags: [r] }
}


// ---- fake network for the worker ----------------------------------------------------------------

let clock = new Date(WED)
const ok = (text) => ({ ok: true, body: Buffer.from(text), ms: 3, via: 'direct' })
const notFound = { ok: false, error: { kind: 'http', status: 404, retryAfterMs: null }, ms: 3 }
const pad = (n) => String(n).padStart(2, '0')

function szseMonth(url) {
  const month = /month=(\d{4}-\d{2})/.exec(url)?.[1] ?? clock.toISOString().slice(0, 7)
  const [y, m] = month.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const data = Array.from({ length: days }, (_, i) => {
    const day = `${month}-${pad(i + 1)}`
    const wd = new Date(`${day}T00:00:00Z`).getUTCDay()
    return { jyrq: day, jybz: wd === 0 || wd === 6 ? '0' : '1' }
  })
  return JSON.stringify({ data })
}

function nasdaq() {
  const d = new Date(clock.getTime() - 14 * 3600_000).toISOString().slice(0, 10)
  const fmt = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  return JSON.stringify({ data: { trade_Date: `${d}T00:00:00`, isBusinessDay: true, previousTradeDate: fmt(shift(d, -1)), nextTradeDate: fmt(shift(d, 1)), closeRaw: `${d}T16:00:00` } })
}

const PRICE = { sh900001: 46.4, sz009001: 40.2, sz009002: 28.1, sh900002: 7.02, sz009003: 11.3, sh900003: 15.5, usZEXA: 213.4, usQOVR: 61.4 }

function tencent(url) {
  const codes = /q=([^&]+)/.exec(url)?.[1].split(',') ?? []
  const bj = new Date(clock.getTime() + 8 * 3600_000)
  const stamp = `${bj.getUTCFullYear()}${pad(bj.getUTCMonth() + 1)}${pad(bj.getUTCDate())}${pad(bj.getUTCHours())}${pad(bj.getUTCMinutes())}${pad(bj.getUTCSeconds())}`
  return codes
    .map((c) => {
      const p = PRICE[c] ?? 20
      const f = Array(36).fill('0')
      f[0] = '1'; f[1] = 'NAME'; f[2] = c.slice(2); f[3] = p.toFixed(2); f[4] = (p * 1.01).toFixed(2); f[5] = p.toFixed(2); f[30] = stamp; f[31] = '-0.10'
      return `v_${c}="${f.join('~')}";`
    })
    .join('\n')
}

let stallFutures = false

function sina(url) {
  const codes = /list=([^&]+)/.exec(url)?.[1].split(',') ?? []
  const bj = new Date(clock.getTime() + 8 * 3600_000 - (stallFutures ? 20 * 60_000 : 0))
  const time = `${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}:${pad(bj.getUTCSeconds())}`
  const day = bj.toISOString().slice(0, 10)
  return codes.map((c) => `var hq_str_${c}="21480.500,,21470.250,21471.000,21520.000,21400.250,${time},21450.000,21460.000,0,14,15,${day},NAME,0";`).join('\n')
}

const { fakeAssetPairs, fakeOhlc, fakeTicker, krakenEndpoint } = await import('../src/market/kraken-fake.ts')

function kraken(url) {
  const e = krakenEndpoint(url)
  return e === 'pairs' ? fakeAssetPairs() : e === 'ticker' ? fakeTicker(url) : fakeOhlc(url, clock)
}

function fakeGet(url) {
  const host = new URL(url).host
  if (host === 'www.szse.cn') return ok(szseMonth(url))
  if (host === 'api.nasdaq.com') return ok(nasdaq())
  if (host === 'qt.gtimg.cn') return ok(tencent(url))
  if (host === 'hq.sinajs.cn') return ok(sina(url))
  if (host === 'api.kraken.com') return ok(kraken(url))
  return notFound
}

// ---- one page per shot ---------------------------------------------------------------------------

const THEME_VARS = `
html.light { --orca-background: #ffffff; --orca-foreground: #0a0a0a; --orca-muted-foreground: #737373; --orca-border: #e5e5e5; --orca-muted: #f5f5f5; --orca-accent: #f5f5f5; --orca-ring: #a3a3a3; }
html.dark { --orca-background: #0a0a0a; --orca-foreground: #fafafa; --orca-muted-foreground: #a1a1a1; --orca-border: rgb(255 255 255 / 0.07); --orca-muted: #262626; --orca-accent: #262626; --orca-ring: #737373; }`

const bundle = (await build({ entryPoints: [join(repo, 'src/panel.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8' })).outputFiles[0].text
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function shoot(shot) {
  clock = new Date(shot.now)
  stallFutures = shot.stallFutures ?? false
  const worker = await import(`../src/worker.ts?shot=${shot.name}-${shot.theme}`)
  worker.useNet({ now: () => clock, get: async (url) => fakeGet(url) })
  const handlers = new Map()
  const posts = []
  const store = new Map([...(shot.earlierRun ? [['history', earlierRun()]] : []), ...Object.entries(shot.workerStore ?? {})])
  worker.default({
    panels: { handle: (name, fn) => handlers.set(name, fn), post: (event, payload) => posts.push({ event, payload }) },
    settings: { get: async (key) => (key === 'dataRoot' ? shot.root : undefined), onDidChange: () => ({ dispose() {} }) },
    storage: { get: async (key) => store.get(key) ?? null, set: async (key, value) => void store.set(key, value) },
    secrets: { get: async () => null, set: async () => {}, delete: async () => {} },
    host: { call: async () => ({ ok: true }) },
    log: () => {}
  })
  await handlers.get('markets.get')()
  await new Promise((ok) => setTimeout(ok, 50))

  const stub = `
const RealDate = Date
const offset = ${Date.parse(shot.now)} - RealDate.now()
window.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(RealDate.now() + offset) } static now() { return RealDate.now() + offset } }
let quoteCalls = 0
window.orca = {
  plugin: {
    request: (name, input) => {
      if (name === 'quotes.get' && ${shot.refuseQuotesAfter ?? -1} >= 0 && ++quoteCalls > ${shot.refuseQuotesAfter ?? -1}) return Promise.reject(Object.assign(new Error('后台进程没有响应'), { code: 'unavailable' }))
      if (name === 'quotes.get' && ${shot.refuseQuotesFrom ? Date.parse(shot.refuseQuotesFrom) : 'Infinity'} <= Date.now()) return Promise.reject(Object.assign(new Error('后台进程没有响应'), { code: 'unavailable' }))
      return fetch('/req', { method: 'POST', body: JSON.stringify({ name, input: input ?? null }) }).then((r) => r.json()).then((r) => { if (r.error) throw new Error(r.error); return name === 'quotes.get' && (${shot.refuseQuotesAfter ?? -1} >= 0 || ${!!shot.refuseQuotesFrom}) ? { ...r.output, nextMs: 300 } : r.output })
    },
    on: (event, fn) => { (window.__on ??= {})[event] = fn; return { dispose() {} } }
  },
  storage: { get: async (key) => (key === 'ui' ? ${JSON.stringify(shot.ui)} : (${JSON.stringify(shot.store ?? {})})[key] ?? null), set: async () => {} },
  on: () => ({ dispose() {} })
}
setInterval(() => fetch('/events').then((r) => r.json()).then((list) => list.forEach(({ event, payload }) => window.__on?.[event]?.(payload))), 300)`
  const page = `<!doctype html><html class="${shot.theme}" lang="zh-CN"><head><meta charset="utf-8"><style>${THEME_VARS}</style></head><body><script>${stub}</script><script>${bundle}</script></body></html>`

  const server = createServer((req, res) => {
    if (req.url === '/events') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(posts.splice(0)))
    if (req.method === 'POST' && req.url === '/req') {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', async () => {
        const { name, input } = JSON.parse(body)
        let reply
        try {
          const handler = handlers.get(name)
          if (!handler) throw new Error(`unknown request ${name}`)
          reply = { output: await handler(input ?? undefined, { panel: 'workbench' }) }
        } catch (error) {
          reply = { error: error.message }
        }
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply))
      })
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const origin = `http://127.0.0.1:${server.address().port}`
  const cdp = await devtools()
  try {
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    cdp.onPaused((p) => (p.request.url.startsWith(origin) ? cdp.send('Fetch.continueRequest', { requestId: p.requestId }) : (blocked.push(p.request.url), cdp.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'InternetDisconnected' }))))
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
    await cdp.send('Page.navigate', { url: `${origin}/` })
    await cdp.until(`document.querySelector('.tab-main') && !document.querySelector('.tab-main > .state.dim')`)
    await new Promise((ok) => setTimeout(ok, 900))
    if (shot.drive) await shot.drive(cdp)
    await new Promise((ok) => setTimeout(ok, 400))
    const file = join(outDir, `${shot.name}-${shot.theme}-${width}.png`)
    writeFileSync(file, Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
    const overflow = await cdp.evaluate(`[document.documentElement.scrollWidth, document.querySelector('.tabs').scrollWidth, document.querySelector('.tabs').clientWidth]`)
    console.log(`${file}  页面宽 ${overflow[0]}，标签栏 ${overflow[1]}/${overflow[2]}`)
  } finally {
    cdp.close()
    server.close()
    worker.deactivate()
  }
}

const blocked = []

function openHidivRow(code) {
  return async (cdp) => {
    await cdp.until(`!!document.querySelector('tbody.item[data-key="${code}"]')`)
    await cdp.evaluate(`document.querySelector('tbody.item[data-key="${code}"] tr').click()`)
    await cdp.until(`!!document.querySelector('.sheet .rf-table')`)
  }
}

async function showKline(cdp) {
  await cdp.until(`!!document.querySelector('.kl .kl-chart canvas')`)
  await cdp.evaluate(`document.querySelector('.kl').scrollIntoView({ block: 'start' })`)
  await new Promise((ok) => setTimeout(ok, 700))
}

async function openPoints(cdp) {
  await cdp.until(`!!document.querySelector('.dt-points')`)
  await cdp.evaluate(`(() => { const d = document.querySelector('.dt-points'); d.open = true; d.closest('.dt').scrollIntoView({ block: 'start' }) })()`)
}

/** Focuses a row before the prices fail, then checks the price update kept that same row focused. */
async function waitFailed(cdp) {
  await cdp.until(`!!document.querySelector('.live-fail') && !!document.querySelector('td.stale-quote')`)
  await cdp.evaluate(`(window.__row = document.querySelector('tbody.item[data-key="009002"] tr')).focus()`)
  await cdp.evaluate(`(window.__bar = document.querySelector('.live-fail'), document.querySelector('.live-fail button').click())`)
  await cdp.until(`!!document.querySelector('.live-fail') && document.querySelector('.live-fail') !== window.__bar`)
  const kept = await cdp.evaluate(`document.activeElement === window.__row && window.__row.isConnected`)
  console.log(kept ? '价格更新后焦点仍在 009002 这一行' : '价格更新后焦点丢了')
  if (!kept) process.exitCode = 1
}

function pickPage(label) {
  return async (cdp) => {
    await cdp.evaluate(`[...document.querySelectorAll('.seg button')].find((b) => b.textContent === ${JSON.stringify(label)}).click()`)
  }
}

async function openQuality(cdp) {
  await cdp.until(`!!document.querySelector('.w-quality') && !document.querySelector('.w-quote .dim')?.textContent.includes('读取中')`)
  await cdp.evaluate(`(() => { const d = document.querySelector('.w-quality'); d.open = true; document.querySelector('.w-list').scrollIntoView({ block: 'start' }) })()`)
}

async function openBriefSheet(cdp) {
  await cdp.until(`!!document.querySelector('.w-tools button')`)
  await cdp.evaluate(`document.querySelector('.w-tools button').click()`)
  await cdp.until(`!document.querySelector('.br-save').disabled`)
}

/** A 股 15:00 收盘的同一轮里请求被拒：A 股应显示休市、不算差，币显示旧价。 */
async function waitClosedRefused(cdp) {
  await cdp.until(`!!document.querySelector('.live-fail') && document.querySelector('.w-row[data-key="A:900001"] .w-quote')?.textContent.includes('休市')`)
  const crypto = await cdp.evaluate(`document.querySelector('.w-row[data-key^="CRYPTO:"] .w-quote')?.textContent ?? ''`)
  const gap = await cdp.evaluate(`document.querySelector('.w-row[data-key="A:900001"] .w-gapv')?.textContent ?? ''`)
  const ok = crypto.includes('旧价') && !/%/.test(gap)
  console.log(ok ? 'A 股休市且不算差，币为旧价' : `收盘检查失败：币「${crypto}」，A 股差「${gap}」`)
  if (!ok) process.exitCode = 1
}

async function openSources(cdp) {
  await cdp.until(`!!document.querySelector('.w-sources')`)
  await cdp.evaluate(`(() => { const d = document.querySelector('.w-sources'); d.open = true; d.scrollIntoView({ block: 'start' }) })()`)
}

async function openAlerts(cdp) {
  await cdp.until(`!!document.querySelector('.alerts-line button')`)
  await cdp.evaluate(`document.querySelector('.alerts-line button').click()`)
}

/** New install (the default list), then each [market, code] typed into 添加自选 and submitted; ends on the crypto rows. */
function addWatchItems(items) {
  return async (cdp) => {
    for (const [market, code] of items) {
      await cdp.until(`!!document.querySelector('form.w-add:not(.src-form) select')`)
      await cdp.evaluate(`(() => {
        const f = document.querySelector('form.w-add:not(.src-form)')
        f.querySelector('select').value = ${JSON.stringify(market)}
        f.querySelector('input[aria-label="代码"]').value = ${JSON.stringify(code)}
        f.requestSubmit()
      })()`)
      await cdp.until(`!!document.querySelector('.w-row[data-key="${market}:${code}"]')`)
    }
    await cdp.until(`!document.querySelector('.w-row[data-key^="CRYPTO:BTC"] .w-quote')?.textContent.includes('读取中')`)
    await cdp.evaluate(`document.querySelector('.w-row[data-key^="CRYPTO:BTC"]').scrollIntoView({ block: 'start' })`)
  }
}

/** Clicks the name of the watch row `key` and waits for the detail sheet's chart. */
function openCoin(key) {
  return async (cdp) => {
    await cdp.until(`!!document.querySelector('.w-row[data-key="${key}"] .w-name')`)
    await cdp.evaluate(`document.querySelector('.w-row[data-key="${key}"] .w-name').click()`)
    await cdp.until(`!!document.querySelector('.sheet .kl-chart canvas')`)
    await new Promise((ok) => setTimeout(ok, 700))
  }
}

async function openGuide(cdp) {
  await cdp.evaluate(`document.querySelector('.guide summary').click()`)
}

async function devtools() {
  const port = await new Promise((ok) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => ok(port))
    })
  })
  const profile = join(tmpdir(), `workbench-shots-chrome-${port}`)
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${Math.max(width, 500)},${height}`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
  let pages = null
  for (let i = 0; i < 50 && !pages; i++) {
    pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => null)
    if (!pages) await new Promise((ok) => setTimeout(ok, 200))
  }
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((ok) => ws.addEventListener('open', ok))
  let id = 0
  const waiting = new Map()
  let paused = () => {}
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && waiting.has(msg.id)) waiting.get(msg.id)(msg)
    if (msg.method === 'Fetch.requestPaused') paused(msg.params)
    if (msg.method === 'Runtime.exceptionThrown') console.log(`[page] ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`)
  })
  const send = (method, params = {}) => new Promise((ok) => { const n = ++id; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value
  const until = async (expr) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await new Promise((ok) => setTimeout(ok, 50)) } throw new Error(`等待超时：${expr}`) }
  await send('Runtime.enable')
  return {
    send, evaluate, until,
    onPaused: (fn) => (paused = fn),
    close() {
      ws.close()
      proc.once('exit', () => rmSync(profile, { recursive: true, force: true }))
      proc.kill()
    }
  }
}

for (const shot of SHOTS) await shoot(shot)
rmSync(sampleRoot, { recursive: true, force: true })
console.log(blocked.length === 0 ? '页面没有发出任何外部请求' : `页面外部请求已拦截 ${blocked.length} 个：${[...new Set(blocked.map((u) => new URL(u).host))].join('、')}`)
process.exit(process.exitCode ?? 0)
