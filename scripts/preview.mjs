// Renders the panel outside Orca, in headless Chrome: for a dark-theme look when Orca's own window
// is on screen and `orca plugin shot --theme` cannot repaint it. The plugin's real worker runs here
// in Node behind a stand-in of the worker API and answers the page's requests over local HTTP; the
// worker's posts reach the page by polling. Reads files only; the worker's calendar, price and logo
// requests go out for real, and its storage is kept in memory.
// Usage: node scripts/preview.mjs <out.png> [--theme dark|light] [--tab hidiv|watch|research|macro|calls]
//          [--mode passed|all] [--file <research card>] [--section s0] [--root <data root>]
//          [--call <calls md file>] [--filter all|prepared|qa] [--search <text>] [--next <n>]
//          [--width 520] [--height 900] [--frame <px>] [--unreachable] [--store <file.json>]
// `--search` types into the 电话会 search box once the transcript is drawn, then presses 下一处 `--next` times.
// `--frame` shoots a viewport that many px wide over the DevTools protocol, for widths under Chrome's 500 px window minimum.
// The page's console lines are printed after the shot.
// `--drive <module.mjs>` takes no shot: it calls the module's default export with the DevTools page ({ send, evaluate, until, shot(file) }).
// `--measure <query>` takes no shot: it drives the 电话会 tab in real time over the DevTools protocol, 5 runs each of
// opening the `--call` transcript (from the click to the next frame after it is drawn) and searching for <query>.
// `--store` keeps the worker's storage in a file between runs, so the calendars are fetched once a day, not per shot.
// `--unreachable` sends every calendar and price request to `unreachable.invalid`, to see the failure banners.
import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { register } from 'node:module'
import { homedir } from 'node:os'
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

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const out = resolve(args[0] ?? 'preview.png')
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const theme = opt('theme', 'dark')
// Headless Chrome lays out at least 500 px wide whatever the window size, so narrower shots crop.
const width = Math.max(500, Number(opt('width', '520')))
const height = Number(opt('height', '900'))
const dataRoot = resolve(opt('root', join(homedir(), 'guanchao-data')))
const stored = { tab: opt('tab', 'hidiv'), hidiv: { mode: opt('mode', 'passed') }, watch: { page: 'watch' }, research: { file: opt('file', null), section: opt('section', null) }, calls: { file: opt('call', null), filter: opt('filter', 'all') } }
const frame = opt('frame', null)
const search = opt('search', null)

const handlers = new Map()
const posts = []
const src = join(root, 'src')
const worker = await import(join(src, 'worker.ts'))
if (args.includes('--unreachable')) {
  const { httpsGet } = await import('../src/market/net.ts')
  worker.useNet({ now: () => new Date(), get: (url, options) => httpsGet(url.replace(/^https:\/\/[^/]+/, 'https://unreachable.invalid'), options) })
}
const storeFile = opt('store', null)
const store = new Map(storeFile && existsSync(storeFile) ? Object.entries(JSON.parse(readFileSync(storeFile, 'utf8'))) : [])
worker.default({
  panels: { handle: (name, fn) => handlers.set(name, fn), post: (event, payload) => posts.push({ event, payload }) },
  settings: { get: async (key) => (key === 'dataRoot' ? dataRoot : undefined), onDidChange: () => ({ dispose() {} }) },
  storage: {
    get: async (key) => store.get(key) ?? null,
    set: async (key, value) => {
      store.set(key, value)
      if (storeFile) writeFileSync(storeFile, JSON.stringify(Object.fromEntries(store)))
    }
  },
  host: { call: async () => null },
  log: (line) => console.log(`[worker] ${line}`)
})

// Fetch the calendars before the page asks, since this stand-in cannot post `markets.changed`.
let warmed = false
const calendarsDeadline = Date.now() + 15_000
while (!warmed && Date.now() < calendarsDeadline) {
  const info = await handlers.get('markets.get')()
  warmed = (info.calendars.A !== null && info.calendars.US !== null) || info.failure !== null
  if (!warmed) await new Promise((ok) => setTimeout(ok, 300))
}


const bundle = await build({ entryPoints: [join(src, 'panel.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8' })
const stub = `
window.orca = {
  plugin: {
    request: (name, input) => fetch('/req', { method: 'POST', body: JSON.stringify({ name, input: input ?? null }) }).then((r) => r.json()).then((r) => { if (r.error) throw new Error(r.error); return r.output }),
    on: (event, fn) => {
      (window.__on ??= {})[event] = fn
      return { dispose() {} }
    }
  },
  storage: { get: async () => (${JSON.stringify(stored)}), set: async () => {} },
  on: () => ({ dispose() {} })
}`
const relay = `setInterval(() => fetch('/events').then((r) => r.json()).then((list) => list.forEach(({ event, payload }) => window.__on?.[event]?.(payload))), 400)`
const typer = search === null ? '' : `
const typed = setInterval(() => {
  const input = document.querySelector('.cl-bar input')
  if (!input || !document.querySelector('.cl-body')) return
  clearInterval(typed)
  input.value = ${JSON.stringify(search)}
  input.dispatchEvent(new Event('input'))
  for (let i = 0; i < ${Number(opt('next', '0'))}; i++) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
}, 100)`
const page = `<!doctype html><html class="${theme}" lang="zh-CN"><head><meta charset="utf-8"></head><body><script>${stub}; ${relay}; ${typer}</script><script>${bundle.outputFiles[0].text}</script></body></html>`

const server = createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(posts.splice(0)))
    return
  }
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
const url = `http://127.0.0.1:${server.address().port}/`
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const profile = join('/tmp', 'workbench-preview-chrome')
const drive = opt('drive', null)
if (drive !== null) {
  const page = await devtools(frame ? Number(frame) : null)
  try {
    await (await import(resolve(drive))).default(page)
  } finally {
    page.close()
    server.close()
    worker.deactivate()
  }
  process.exit(0)
}
const measure = opt('measure', null)
if (measure !== null) {
  await measureCalls(measure)
  server.close()
  worker.deactivate()
  process.exit(0)
}
rmSync(out, { force: true })
if (frame) {
  await frameShot()
  server.close()
  worker.deactivate()
  console.log(out)
  process.exit(0)
}
const consoleLines = await new Promise((ok, fail) =>
  execFile(
    chrome,
    ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${out}`, `--user-data-dir=${profile}`, '--enable-logging=stderr', '--v=0', url],
    // Chrome can exit non-zero on teardown after writing the screenshot; the file is the result.
    (error, _stdout, stderr) => (error && !existsSync(out) ? fail(error) : ok(String(stderr).split('\n').filter((l) => l.includes(':CONSOLE'))))
  )
)
for (const line of consoleLines) console.log(`[page] ${/"(.*)", source:/.exec(line)?.[1] ?? line}`)
server.close()
worker.deactivate()
console.log(out)

/** Headless Chrome on `url` driven over the DevTools protocol; the page's console lines are printed. */
async function devtools(viewport) {
  // Its own port and profile per run, so previews run side by side do not drive each other's page.
  const port = await new Promise((ok) => { const probe = createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => ok(port)) }) })
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${width},${height}`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}-cdp-${port}`, 'about:blank'], { stdio: 'ignore' })
  let pages = null
  for (let i = 0; i < 50 && !pages; i++) {
    pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => null)
    if (!pages) await new Promise((ok) => setTimeout(ok, 200))
  }
  const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((ok) => ws.addEventListener('open', ok))
  let id = 0
  const waiting = new Map()
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && waiting.has(msg.id)) waiting.get(msg.id)(msg)
    if (msg.method === 'Runtime.consoleAPICalled') console.log(`[page] ${msg.params.args.map((a) => a.value).join(' ')}`)
  })
  const send = (method, params = {}) => new Promise((ok) => { const n = ++id; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })) })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result.value
  const until = async (expr) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await new Promise((ok) => setTimeout(ok, 50)) } throw new Error(`timed out: ${expr}`) }
  await send('Runtime.enable')
  if (viewport) await send('Emulation.setDeviceMetricsOverride', { width: viewport, height, deviceScaleFactor: 2, mobile: false })
  await send('Page.navigate', { url })
  const shot = async (file) => writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
  const close = () => {
    ws.close()
    proc.once('exit', () => rmSync(`${profile}-cdp-${port}`, { recursive: true, force: true }))
    proc.kill()
  }
  return { send, evaluate, until, shot, close }
}

/** A shot `frame` px wide, under the 500 px headless Chrome lays a window out at. */
async function frameShot() {
  const page = await devtools(Number(frame))
  try {
    await page.until(`document.querySelector('.tab-main') && !document.querySelector('.tab-main .state.dim') && (${search === null} || (document.querySelector('.hits')?.textContent ?? '') !== '')`)
    await new Promise((ok) => setTimeout(ok, 2000))
    const shot = await page.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
  } finally {
    page.close()
  }
}

async function measureCalls(query) {
  const page = await devtools(null)
  const { evaluate, until } = page
  try {
    await until(`!!document.querySelector('.cl-body')`)
    const target = JSON.stringify(opt('call', ''))
    const open = (n) => `new Promise((ok) => {
      const t0 = performance.now()
      document.querySelectorAll('.cl-item')[${n}].click()
      const wait = () => document.querySelector('.cl-item[aria-current="true"]') === document.querySelectorAll('.cl-item')[${n}] && document.querySelector('.cl-body') && document.querySelector('.cl-sticky') ? requestAnimationFrame(() => ok(performance.now() - t0)) : setTimeout(wait, 1)
      wait()
    })`
    const index = await evaluate(`[...document.querySelectorAll('.cl-item')].findIndex((b) => b.textContent.includes(${JSON.stringify(stored.calls.file?.replace(/^.*_|\.md$/g, '') ?? '')}))`)
    const other = index === 0 ? 1 : 0
    const opens = []
    for (let run = 0; run < 5; run++) {
      await evaluate(open(other))
      opens.push(await evaluate(open(index)))
    }
    const searches = []
    for (let run = 0; run < 5; run++) {
      searches.push(await evaluate(`new Promise((ok) => {
        const input = document.querySelector('.cl-bar input')
        input.value = ''; input.dispatchEvent(new Event('input'))
        const t0 = performance.now()
        input.value = ${JSON.stringify(query)}; input.dispatchEvent(new Event('input'))
        requestAnimationFrame(() => setTimeout(() => ok({ ms: performance.now() - t0, tally: document.querySelector('.hits').textContent })))
      })`))
    }
    const spread = (xs) => `中位 ${[...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)].toFixed(1)} ms，最小 ${Math.min(...xs).toFixed(1)}，最大 ${Math.max(...xs).toFixed(1)}（${xs.length} 次）`
    console.log(`打开 ${target}：${spread(opens)}`)
    console.log(`搜索「${query}」到下一帧：${spread(searches.map((s) => s.ms))}，计数 ${searches[0].tally}`)
  } finally {
    page.close()
  }
}
