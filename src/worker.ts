// The plugin's worker: reads the tabs' files, the macro dashboard, the K-line bars and the
// red-flag checks under the data root (never writes them), answers the panel, and re-reads a
// source when its files change.
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { findBars, readBars, readBarsIndex, readColorMode } from './bars/model'
import { callsAsOf, readCallsIndex, readTranscript, transcriptFile } from './calls/model'
import { httpsGet, type Getter } from './market/net'
import type { AlpacaKey } from './market/sources'
import { AlertBook } from './alerts/book'
import { notificationText } from './alerts/model'
import { HiddenWatch } from './market/watcher'
import { isCryptoCardCode } from './market/crypto'
import { CryptoBars, PairBook } from './market/cryptoservice'
import { localName, readWatchlist, WATCH_KEY, watchKey } from './watch/model'
import { LogoService } from './market/logos'
import { CalendarService, intervalMs, QuoteService } from './market/service'
import { COL, hidivAsOf, loadDataset, withColumn, type Dataset } from './hidiv/model'
import { readDashboard } from './macro/dashboard'
import { readMacro } from './macro/model'
import { TABS, type BarsIndex, type BarsLoad, type CallReply, type CallsData, type CallSummary, type Dashboard, type FileTab, type HidivPage, type Known, type MacroData, type Market, type QuoteRequest, type Overview, type RedflagsIndex, type RedflagsLoad, type ResearchData, type TabId, type TabLoad, type TabProblem } from './protocol'
import { readRedflags, readRedflagsIndex } from './redflags/model'
import { readResearchIndex, researchAsOf } from './research/model'
import { cardMarket } from './research/outline'
import { FormatError } from './shared/check'
import { confine, readOptional, stamp } from './shared/files'
import { findBySymbol, symbolKey } from './shared/symbol'
import { compareAll, hidivSummary, HISTORY_KEY, readHistory, record, riskSummary, type History } from './history/model'

export const DEFAULT_ROOT = '~/guanchao-data'
const ALPACA_ID = 'alpacaKeyId'
const ALPACA_SECRET = 'alpacaSecret'
/** How often the loaded sources' files are checked for changes while the panel is visible, and while it is hidden. */
export const POLL_MS = 3_000
export const HIDDEN_POLL_MS = 30_000
/** A check round slower than this is logged with its file count. */
const SLOW_ROUND_MS = 200
/** How long after its last word a panel still counts as showing. */
const PANEL_ALIVE_MS = 90_000
/** Besides the first and slow ones, one round in this many is logged. */
const LOG_EVERY_ROUNDS = 600

export function resolveRoot(setting: string, home = homedir()): string {
  const path = setting.trim() || DEFAULT_ROOT
  return path === '~' ? home : path.startsWith('~/') ? join(home, path.slice(2)) : path
}

type Data = { hidiv: Dataset; research: ResearchData; macro: MacroData; calls: CallsData; bars: BarsIndex; dashboard: Dashboard; redflags: RedflagsIndex }

/** A tab, or what several tabs read beside their own files (bars, red flags) or a second page of one (dashboard): what the worker reads and watches. */
type Source = keyof Data

/** Sources the 刷新 button of a tab reads again beside the tab's own. */
const ALSO_RELOAD: Partial<Record<FileTab, Source[]>> = { macro: ['dashboard'] }

const REDFLAG_COLUMN = { name: '红旗', kind: 'redflag' as const, definition: '财报红旗项数（redflags/index.json 的 flag_count）' }

/** What one read of a source came to, and the files whose change means reading it again. */
type Loaded<K extends Source> = { load: TabLoad<Data[K]>; files: string[]; ms: number }

function problem(error: unknown, fallbackFile: string): Extract<TabProblem, { status: 'invalid' }> {
  if (error instanceof FormatError) return { status: 'invalid', file: error.file, field: error.field, message: error.message }
  return { status: 'invalid', file: fallbackFile, field: null, message: `读取失败：${(error as Error).message}` }
}

async function jsonTab<T>(path: string, read: (file: string, text: string) => T, asOf: (data: T) => string | null): Promise<TabLoad<T>> {
  try {
    const text = await readOptional(path)
    if (text === null) return { status: 'missing', path }
    const data = read(path, text)
    return { status: 'ok', data, asOf: asOf(data) }
  } catch (error) {
    return problem(error, path)
  }
}

const LOADERS: { [K in Source]: (root: string) => Promise<{ load: TabLoad<Data[K]>; files: string[] }> } = {
  async hidiv(root) {
    const csv = join(root, 'hidiv', 'hidiv_latest.csv')
    const json = join(root, 'hidiv', 'hidiv_latest.json')
    const files = [csv, json]
    try {
      const csvText = await readOptional(csv)
      if (csvText === null) return { load: { status: 'missing', path: csv }, files }
      const data = loadDataset(csv, csvText, json, await readOptional(json))
      return { load: { status: 'ok', data, asOf: hidivAsOf(data.meta) }, files }
    } catch (error) {
      return { load: problem(error, csv), files }
    }
  },
  async research(root) {
    const dir = join(root, 'research')
    const index = join(dir, 'index.json')
    const load = await jsonTab(index, readResearchIndex, researchAsOf)
    const cards = load.status === 'ok' ? load.data.items.filter((i) => i.fileProblem === null).map((i) => join(dir, i.file)) : []
    return { load, files: [index, ...cards] }
  },
  async macro(root) {
    const file = join(root, 'macro', 'calendar_latest.json')
    return { load: await jsonTab(file, readMacro, (d) => d.as_of), files: [file] }
  },
  async calls(root) {
    const dir = join(root, 'calls')
    const index = join(dir, 'index.json')
    const load = await jsonTab(index, readCallsIndex, callsAsOf)
    const items = load.status === 'ok' ? load.data.items.filter((i) => i.fileProblem === null) : []
    const summaries = items.flatMap((i) => (i.summary_file ? [join(dir, i.summary_file)] : []))
    return { load, files: [index, ...items.flatMap((i) => [join(dir, i.file), join(dir, transcriptFile(i.file))]), ...summaries] }
  },
  async bars(root) {
    const dir = join(root, 'bars')
    const index = join(dir, 'index.json')
    const load = await jsonTab(index, readBarsIndex, (d) => d.as_of)
    const files = load.status === 'ok' ? load.data.items.filter((i) => i.fileProblem === null).map((i) => join(dir, i.file)) : []
    return { load, files: [index, ...files] }
  },
  async dashboard(root) {
    const file = join(root, 'macro', 'dashboard_latest.json')
    return { load: await jsonTab(file, readDashboard, (d) => d.as_of), files: [file] }
  },
  async redflags(root) {
    const dir = join(root, 'redflags')
    const index = join(dir, 'index.json')
    const load = await jsonTab(index, readRedflagsIndex, (d) => d.as_of)
    const files = load.status === 'ok' ? load.data.items.filter((i) => i.fileProblem === null).map((i) => join(dir, i.file)) : []
    return { load, files: [index, ...files] }
  }
}

async function readRedflagsFor(dir: string, index: TabLoad<RedflagsIndex>, symbol: string): Promise<RedflagsLoad> {
  if (index.status === 'missing') return { status: 'none' }
  if (index.status === 'invalid') return index
  const item = findBySymbol(index.data.items, symbol)
  if (item === null) return { status: 'none' }
  const where = await confine(dir, item.file, '.json')
  if (where.status === 'rejected') return { status: 'rejected', file: item.file, reason: where.reason }
  if (where.status === 'missing') return { status: 'missing', file: join(dir, item.file) }
  try {
    const text = await readOptional(where.path)
    if (text === null) return { status: 'missing', file: join(dir, item.file) }
    return { status: 'ok', report: readRedflags(where.path, text, item.symbol) }
  } catch (error) {
    return problem(error, where.path)
  }
}

/** The page with the 红旗 column where the JSON's `columns` lists it (else last), when redflags/index.json is there and valid. */
function withRedflags(page: HidivPage, dataset: Dataset, index: TabLoad<RedflagsIndex>): HidivPage {
  if (index.status !== 'ok') return page
  return {
    ...page,
    columns: withColumn(page.columns, dataset.listed, REDFLAG_COLUMN),
    rows: page.rows.map((row) => ({ ...row, cells: { ...row.cells, [REDFLAG_COLUMN.name]: String(findBySymbol(index.data.items, row.code)?.flag_count ?? '') } }))
  }
}

async function readBarsFor(dir: string, index: TabLoad<BarsIndex>, symbol: string): Promise<BarsLoad> {
  if (index.status === 'missing') return { status: 'none' }
  if (index.status === 'invalid') return index
  const item = findBars(index.data, symbol)
  if (item === null) return { status: 'none' }
  const where = await confine(dir, item.file, '.json')
  if (where.status === 'rejected') return { status: 'rejected', file: item.file, reason: where.reason }
  if (where.status === 'missing') return { status: 'missing', file: join(dir, item.file) }
  try {
    const text = await readOptional(where.path)
    if (text === null) return { status: 'missing', file: join(dir, item.file) }
    return { status: 'ok', bars: readBars(where.path, text, item.symbol), origin: { kind: 'file' } }
  } catch (error) {
    return problem(error, where.path)
  }
}

async function readSummary(dir: string, file: string | null): Promise<CallSummary> {
  if (file === null) return { status: 'none' }
  const where = await confine(dir, file)
  if (where.status === 'rejected') return { ...where, file }
  const markdown = where.status === 'ok' ? await readOptional(where.path) : null
  return markdown === null ? { status: 'missing', file: join(dir, file) } : { status: 'ok', file, markdown }
}

async function readCall(dir: string, file: string, summaryFile: string | null): Promise<CallReply> {
  const md = await confine(dir, file)
  if (md.status === 'rejected') return { ...md, file }
  const json = await confine(dir, transcriptFile(file), '.json')
  if (json.status === 'rejected') return { ...json, file: transcriptFile(file) }
  if (json.status === 'missing') return { status: 'missing', file: join(dir, transcriptFile(file)) }
  try {
    const text = await readFile(json.path, 'utf8')
    const transcript = readTranscript(json.path, text, md.status === 'ok' ? await readOptional(md.path) : null)
    return { status: 'ok', file, transcript, summary: await readSummary(dir, summaryFile) }
  } catch (error) {
    return problem(error, json.path)
  }
}

async function fingerprint(files: readonly string[]): Promise<string> {
  return (await Promise.all(files.map(async (f) => `${f}=${await stamp(f)}`))).join('|')
}

function describe(load: TabLoad<unknown>): string {
  if (load.status === 'ok') return '正常'
  if (load.status === 'missing') return `没有文件 ${load.path}`
  return `格式不对 ${load.file} ${load.field ?? ''} ${load.message}`
}

const DEFAULT_MARKETS: Record<TabId, Market[]> = { hidiv: ['A'], watch: [], research: ['A'], macro: ['A', 'US'], calls: [] }
const MARKET_ORDER: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']

/** Whose trading days judge a tab's data time: the markets its rows are in, A shares when it has none. */
function marketsOf(tab: FileTab, data: Data[FileTab]): Market[] {
  const found = new Set<Market>()
  if (tab === 'research') for (const i of (data as ResearchData).items) { const m = cardMarket(i.code); if (m) found.add(m) }
  const list = MARKET_ORDER.filter((m) => found.has(m))
  return list.length > 0 ? list : DEFAULT_MARKETS[tab]
}

let stop: (() => void) | null = null

/** The network and clock the market services use; tests swap them through `useNet` before mounting. */
let net: { get: Getter; now: () => Date } = { get: httpsGet, now: () => new Date() }
export function useNet(next: { get: Getter; now: () => Date }): void {
  net = next
}

export default function activate(orca: OrcaWorkerApi): void {
  type Slot = { loaded: Promise<Loaded<Source>>; print: string | null }
  const slots = new Map<Source, Slot>()

  const root = async (): Promise<string> => {
    const value = await orca.settings.get('dataRoot')
    return resolveRoot(typeof value === 'string' ? value : DEFAULT_ROOT)
  }

  const book = new AlertBook({
    get: (key) => orca.storage.get(key),
    set: (key, value) => orca.storage.set(key, value),
    now: () => net.now(),
    log: (line) => orca.log(line),
    changed: () => {
      orca.panels.post('alerts.changed', {})
      void watcher.refreshBadge()
    },
    async notify(added) {
      try {
        if ((await orca.settings.get('notifySystem')) === false) return
        await orca.host.call('notifications.show', notificationText(added))
      } catch (error) {
        orca.log(`系统通知没有发出（${(error as { code?: string }).code ?? '未知'}）`)
      }
    }
  })

  /** Each successful read of 高股息 or the red-flag index is summarised and kept by its data time; writes run one after another. */
  let history: Promise<History> = orca.storage.get(HISTORY_KEY).then(readHistory, () => readHistory(null))
  const remember = (source: Source, load: TabLoad<unknown>): void => {
    if (load.status !== 'ok' || load.asOf === null) return
    const asOf = load.asOf
    history = history.then(async (h) => {
      const next =
        source === 'hidiv' ? record(h, 'hidiv', hidivSummary(load.data as Dataset, asOf), net.now())
        : source === 'redflags' ? record(h, 'redflags', riskSummary(load.data as RedflagsIndex, asOf), net.now())
        : h
      if (next === h) return h
      try {
        await orca.storage.set(HISTORY_KEY, next as never)
      } catch (error) {
        orca.log(`保存数据摘要失败：${(error as Error).message}`)
      }
      orca.panels.post('history.changed', {})
      return next
    })
  }

  const read = <K extends Source>(tab: K): Promise<Loaded<K>> => {
    const slot: Slot = { loaded: Promise.resolve() as never, print: null }
    const loaded = (async (): Promise<Loaded<K>> => {
      const started = performance.now()
      const { load, files } = await LOADERS[tab](await root())
      slot.print = await fingerprint(files)
      const ms = Math.round(performance.now() - started)
      orca.log(`读取「${tab}」：${describe(load)}，用时 ${ms} ms`)
      remember(tab, load)
      return { load, files, ms }
    })()
    slot.loaded = loaded as Promise<Loaded<Source>>
    slots.set(tab, slot)
    return loaded
  }
  const get = <K extends Source>(tab: K): Promise<Loaded<K>> => (slots.get(tab)?.loaded as Promise<Loaded<K>> | undefined) ?? read(tab)

  /** One check of every loaded source's files; the next is scheduled only after this one ends, so slow rounds never overlap. */
  let visible = true
  let rounds = 0
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const checkRound = async (): Promise<void> => {
    pollTimer = null
    const started = performance.now()
    let files = 0
    for (const [tab, slot] of slots) {
      if (slot.print === null) continue
      try {
        const loaded = await slot.loaded
        files += loaded.files.length
        if ((await fingerprint(loaded.files)) === slot.print) continue
        await read(tab)
        if (tab === 'bars') orca.panels.post('bars.changed', {})
        else if (tab === 'redflags') orca.panels.post('redflags.changed', {})
        else orca.panels.post('tab.changed', { tab: tab === 'dashboard' ? 'macro' : tab })
      } catch (error) {
        orca.log(`检查「${tab}」文件变化失败：${(error as Error).message}`)
      }
    }
    const ms = Math.round(performance.now() - started)
    rounds++
    if (files > 0 && (rounds === 1 || ms > SLOW_ROUND_MS || rounds % LOG_EVERY_ROUNDS === 0)) orca.log(`文件变化检查：${slots.size} 个来源 ${files} 个文件，本轮 ${ms} ms（面板${visible ? '可见，每 3 秒' : '隐藏，每 30 秒'}）`)
    schedule()
  }
  const schedule = (): void => {
    if (stopped) return
    if (pollTimer) clearTimeout(pollTimer)
    pollTimer = setTimeout(() => void checkRound(), visible ? POLL_MS : HIDDEN_POLL_MS)
  }
  schedule()
  const settingsWatch = orca.settings.onDidChange(({ key }) => {
    if (key === 'klineColors') orca.panels.post('bars.changed', {})
    if (key !== 'dataRoot') return
    slots.clear()
    orca.panels.post('tab.changed', { tab: null })
    orca.panels.post('bars.changed', {})
    orca.panels.post('redflags.changed', {})
  })

  const log = (line: string) => orca.log(line)
  const reach = { get: net.get, now: net.now }
  const calendars = new CalendarService({ ...reach, log, store: orca.storage, changed: () => orca.panels.post('markets.changed', { at: net.now().toISOString() }) })
  /** The Alpaca key lives only in the plugin's secrets; undefined until first read. Never logged or sent to the panel. */
  let alpaca: AlpacaKey | null | undefined
  const alpacaKey = async (): Promise<AlpacaKey | null> => {
    if (alpaca === undefined) {
      try {
        const [id, secret] = await Promise.all([orca.secrets.get(ALPACA_ID), orca.secrets.get(ALPACA_SECRET)])
        alpaca = id && secret ? { id, secret } : null
      } catch (error) {
        orca.log(`读取 Alpaca key 失败（${(error as { code?: string }).code ?? '未知'}），美股改用腾讯延迟价`)
        alpaca = null
      }
    }
    return alpaca
  }
  const krakenPairs = new PairBook({ ...reach, log, store: orca.storage })
  const cryptoBars = new CryptoBars({ ...reach, log, store: orca.storage, pairs: () => krakenPairs.table(), name: (symbol) => localName('CRYPTO', symbol) })
  const quotes = new QuoteService({
    ...reach,
    log,
    alpacaKey,
    krakenPairs: () => krakenPairs.table(),
    calendars: async () => (await calendars.info()).calendars,
    interval: async () => intervalMs(await orca.settings.get('quoteIntervalSec'))
  })
  orca.panels.handle('markets.get', () => calendars.info())
  orca.panels.handle('alpaca.status', async () => ({ configured: (await alpacaKey()) !== null }))
  orca.panels.handle('alpaca.save', async ({ keyId, secret }) => {
    const id = keyId.trim()
    const sec = secret.trim()
    if (!/^[A-Za-z0-9]{8,64}$/.test(id)) return { ok: false as const, reason: 'Key ID 应是 8–64 位字母和数字' }
    if (!/^\S{16,128}$/.test(sec)) return { ok: false as const, reason: 'Secret 应是 16–128 位、不含空格' }
    try {
      await orca.secrets.set(ALPACA_ID, id)
      await orca.secrets.set(ALPACA_SECRET, sec)
    } catch (error) {
      const code = (error as { code?: string }).code ?? '未知'
      orca.log(`保存 Alpaca key 失败（${code}）`)
      return { ok: false as const, reason: `保存失败（${code}）：系统钥匙串可能不可用` }
    }
    alpaca = { id, secret: sec }
    quotes.resetAlpaca()
    orca.log('已保存 Alpaca key（内容不记录）')
    return { ok: true as const }
  })
  orca.panels.handle('alpaca.clear', async () => {
    await orca.secrets.delete(ALPACA_ID)
    await orca.secrets.delete(ALPACA_SECRET)
    alpaca = null
    quotes.resetAlpaca()
    orca.log('已清除 Alpaca key')
    return null
  })
  orca.panels.handle('quotes.get', ({ items }) => quotes.quotes(items))
  const logos = new LogoService({ ...reach, log, store: orca.storage, changed: () => orca.panels.post('logos.changed', {}) })
  orca.panels.handle('logos.get', ({ items }) => logos.logos(items))

  /** A watch item's name from the first file that names it: 高股息 (A shares), the bars index, the research index, the red-flag index. */
  orca.panels.handle('names.get', async ({ items }) => {
    const [hidiv, bars, research, redflags] = await Promise.all([get('hidiv'), get('bars'), get('research'), get('redflags')])
    const same = (a: string, b: string) => symbolKey(a) === symbolKey(b)
    const byMarket = (list: readonly { symbol: string; name: string | null; market: Known<Market> }[], item: QuoteRequest) =>
      list.find((i) => i.market.known && i.market.value === item.market && same(i.symbol, item.symbol))?.name ?? null
    const nameOf = (item: QuoteRequest): string | null => {
      if (item.market === 'A' && hidiv.load.status === 'ok') {
        const data = hidiv.load.data
        const row = data.rows.find((r) => same(data.cell(r, COL.code), item.symbol))
        const name = row ? data.cell(row, COL.name) : ''
        if (name !== '') return name
      }
      return (
        (bars.load.status === 'ok' ? byMarket(bars.load.data.items, item) : null) ??
        (research.load.status === 'ok' ? (research.load.data.items.find((i) => cardMarket(i.code) === item.market && same(i.code, item.symbol))?.name ?? null) : null) ??
        (redflags.load.status === 'ok' ? byMarket(redflags.load.data.items, item) : null)
      )
    }
    const out: Record<string, string> = {}
    for (const item of items) {
      const name = nameOf(item)
      if (name) out[watchKey(item)] = name
    }
    return out
  })

  orca.panels.handle('overview.get', async () => {
    const entries = await Promise.all(
      TABS.map(async (tab) => {
        if (tab === 'watch') return [tab, { status: 'ok' as const, asOf: null, markets: DEFAULT_MARKETS.watch }] as const
        const { load } = await get(tab)
        return [tab, { status: load.status, asOf: load.status === 'ok' ? load.asOf : null, markets: load.status === 'ok' ? marketsOf(tab, load.data as Data[typeof tab]) : DEFAULT_MARKETS[tab] }] as const
      })
    )
    return Object.fromEntries(entries) as Overview
  })

  orca.panels.handle('hidiv.query', async (query) => {
    const { load, ms } = await get('hidiv')
    if (load.status !== 'ok') return load
    const page = { meta: load.data.meta, columns: load.data.columns, pageSize: query.pageSize, loadMs: ms, ...load.data.query(query) }
    return { status: 'ok' as const, asOf: load.asOf, data: withRedflags(page, load.data, (await get('redflags')).load) }
  })

  orca.panels.handle('hidiv.row', async ({ code }) => {
    const { load } = await get('hidiv')
    return load.status === 'ok' ? load.data.detail(code) : { status: 'gone' as const }
  })

  orca.panels.handle('history.get', async () => {
    await Promise.all((['hidiv', 'redflags'] as const).map((source) => get(source)))
    return compareAll(await history)
  })

  orca.panels.handle('research.get', async () => (await get('research')).load)
  orca.panels.handle('macro.get', async () => (await get('macro')).load)
  orca.panels.handle('macro.dashboard', async () => (await get('dashboard')).load)
  orca.panels.handle('redflags.get', async ({ symbol }) => readRedflagsFor(join(await root(), 'redflags'), (await get('redflags')).load, symbol))

  orca.panels.handle('research.card', async ({ file }) => {
    const where = await confine(join(await root(), 'research'), file)
    if (where.status !== 'ok') return { ...where, file }
    const markdown = await readOptional(where.path)
    return markdown === null ? { status: 'missing' as const, file } : { status: 'ok' as const, file, markdown }
  })

  orca.panels.handle('calls.get', async () => (await get('calls')).load)
  orca.panels.handle('calls.transcript', async ({ file }) => {
    const started = performance.now()
    const { load } = await get('calls')
    const summaryFile = load.status === 'ok' ? (load.data.items.find((i) => i.file === file)?.summary_file ?? null) : null
    const reply = await readCall(join(await root(), 'calls'), file, summaryFile)
    orca.log(`读取电话会「${file}」：${reply.status}${reply.status === 'ok' ? ` ${reply.transcript.segments.length} 段` : ''}，用时 ${Math.round(performance.now() - started)} ms`)
    return reply
  })

  orca.panels.handle('bars.get', async ({ symbol, market }) => {
    const { load } = await get('bars')
    const colors = readColorMode(await orca.settings.get('klineColors'))
    const fromFile = await readBarsFor(join(await root(), 'bars'), load, symbol)
    const coin = market === 'CRYPTO' || (market === null && isCryptoCardCode(symbol))
    return { colors, load: fromFile.status === 'none' && coin ? await cryptoBars.bars(symbol) : fromFile }
  })

  orca.panels.handle('tab.reload', async ({ tab }) => {
    await Promise.all([tab, ...(ALSO_RELOAD[tab] ?? [])].map((source) => read(source)))
    return null
  })

  orca.panels.handle('alerts.get', () => book.view())
  orca.panels.handle('alerts.read', async () => {
    await book.markRead()
    return null
  })
  orca.panels.handle('alerts.observe', async ({ seen }) => {
    await book.observe(seen)
    return null
  })

  orca.panels.handle('panel.visible', ({ visible: now }) => {
    const shown = now && !visible
    visible = now
    panelSeenAt = now ? net.now().getTime() : 0
    if (shown && pollTimer) {
      clearTimeout(pollTimer)
      pollTimer = setTimeout(() => void checkRound(), 0)
    }
    return null
  })

  orca.panels.handle('panel.firstDraw', ({ tab, ms, visible }) => {
    orca.log(`首屏：面板页面开始加载到「${tab}」内容进入页面 ${ms} ms（页面${visible ? '可见' : '在后台'}）`)
    return null
  })

  /** A panel counts as showing while it said so within the last PANEL_ALIVE_MS (it repeats every 30 s). */
  let panelSeenAt = 0
  const watcher = new HiddenWatch({
    enabled: async () => (await orca.settings.get('watchWhenHidden')) !== false,
    panelActive: () => visible && net.now().getTime() - panelSeenAt < PANEL_ALIVE_MS,
    watchlist: async () => readWatchlist(await orca.storage.get(WATCH_KEY)),
    quotes: (items, every) => quotes.quotes(items, every),
    observe: (seen) => book.observe(seen),
    unread: async () => (await book.view()).unread,
    status: ({ text, tooltip, tone }) => void orca.host.call('statusBar.update', { id: 'watch', text, tooltip, tone, visible: true }).catch((e: { code?: string }) => orca.log(`更新状态栏失败（${e.code ?? '未知'}）`)),
    now: () => net.now(),
    schedule: (fn, ms) => {
      const t = setTimeout(fn, ms)
      return () => clearTimeout(t)
    },
    log: (line) => orca.log(line)
  })
  watcher.start()

  stop = () => {
    watcher.stop()
    stopped = true
    if (pollTimer) clearTimeout(pollTimer)
    settingsWatch.dispose()
  }
}

export function deactivate(): void {
  stop?.()
  stop = null
}
