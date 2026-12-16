// Company logos: which symbol a source knows a code by, checking the image where it enters, and
// the worker's cache of them in the plugin's storage. A logo is fetched once and kept; a symbol the
// source does not know is remembered as having none for a month. The panel gets data URLs only.
import type { LogoAnswer, Market, QuoteRequest } from '../protocol'
import type { Getter } from './net'
import { cryptoCode } from './crypto'
import { aCode } from './quotes'
import { errorStatus, SOURCES, urls } from './sources'

/** The FMP symbol for a display symbol; null when the source has no logos for that market (futures) or the code is not one it knows. */
export function logoSymbol(market: Market, symbol: string): string | null {
  const s = symbol.trim().toUpperCase()
  switch (market) {
    case 'A': {
      const code = aCode(symbol)
      return code && `${code.slice(2)}.${{ sh: 'SS', sz: 'SZ', bj: 'BJ' }[code.slice(0, 2)]}`
    }
    case 'US':
      return /^[A-Z][A-Z0-9]{0,5}([.-][A-Z])?$/.test(s) ? s.replace('.', '-') : null
    case 'CRYPTO': {
      const coin = cryptoCode(s)?.shown
      return coin && /^[A-Z]{2,6}$/.test(coin) ? `${coin}USD` : null
    }
    case 'FUT':
      return null
  }
}

export const logoKey = (item: QuoteRequest) => `${item.market}:${item.symbol}`

export const MAX_LOGO_BYTES = 64 * 1024
const MAX_SIDE = 1024

export type LogoCheck = { ok: true; mime: 'image/png' | 'image/jpeg' | 'image/webp' } | { ok: false; reason: string }

/** Only PNG, JPEG and WebP by their leading bytes (never by the server's word), at most 64 KiB; a PNG no larger than 1024 px a side. SVG and anything else are refused. */
export function checkLogo(body: Uint8Array): LogoCheck {
  if (body.length < 32) return { ok: false, reason: '太小，不是图片' }
  if (body.length > MAX_LOGO_BYTES) return { ok: false, reason: `超过 ${MAX_LOGO_BYTES / 1024} KiB` }
  const at = (i: number, bytes: number[]) => bytes.every((b, k) => body[i + k] === b)
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    const view = new DataView(body.buffer, body.byteOffset, body.byteLength)
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    if (!at(12, [0x49, 0x48, 0x44, 0x52]) || width === 0 || height === 0 || width > MAX_SIDE || height > MAX_SIDE) return { ok: false, reason: 'PNG 尺寸不对' }
    return { ok: true, mime: 'image/png' }
  }
  if (at(0, [0xff, 0xd8, 0xff])) return { ok: true, mime: 'image/jpeg' }
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return { ok: true, mime: 'image/webp' }
  return { ok: false, reason: '不是 PNG、JPEG 或 WebP' }
}

export type StoredLogo = { kind: 'image'; dataUrl: string; at: string } | { kind: 'none'; at: string }

/** What storage held under a logo key; anything malformed reads as never fetched. */
export function readStoredLogo(v: unknown): StoredLogo | null {
  const o = v as Partial<StoredLogo> | null
  if (!o || typeof o !== 'object' || typeof o.at !== 'string') return null
  if (o.kind === 'none') return { kind: 'none', at: o.at }
  if (o.kind === 'image' && typeof o.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.dataUrl)) return { kind: 'image', dataUrl: o.dataUrl, at: o.at }
  return null
}

export const STORAGE_PREFIX = 'logo:'
/** A symbol the source did not know is asked again after this long. */
export const NONE_TTL_MS = 30 * 86_400_000
/** After a network failure, the same symbol is not asked again for this long. */
export const RETRY_MS = 10 * 60_000
export const CONCURRENCY = 4

type Store = { get(key: string): Promise<unknown>; set(key: string, value: never): Promise<void> }

export class LogoService {
  private readonly memory = new Map<string, StoredLogo>()
  private readonly failedAt = new Map<string, number>()
  private readonly queue: QuoteRequest[] = []
  private readonly queued = new Set<string>()
  private running = 0
  private readonly deps: { get: Getter; now: () => Date; log: (line: string) => void; store: Store; changed: () => void }

  constructor(deps: { get: Getter; now: () => Date; log: (line: string) => void; store: Store; changed: () => void }) {
    this.deps = deps
  }

  /** The cached answer for each item; items not cached yet answer `pending` and are fetched in the background, then `changed` is called. */
  async logos(items: readonly QuoteRequest[]): Promise<Record<string, LogoAnswer>> {
    const out: Record<string, LogoAnswer> = {}
    for (const item of items) {
      const key = logoKey(item)
      if (key in out) continue
      out[key] = await this.answer(item)
    }
    this.pump()
    return out
  }

  private async answer(item: QuoteRequest): Promise<LogoAnswer> {
    if (logoSymbol(item.market, item.symbol) === null) return { state: 'none' }
    const key = logoKey(item)
    let stored = this.memory.get(key)
    if (!stored) {
      const read = readStoredLogo(await this.deps.store.get(STORAGE_PREFIX + key))
      if (read) this.memory.set(key, (stored = read))
    }
    const now = this.deps.now().getTime()
    if (stored?.kind === 'image') return { state: 'image', dataUrl: stored.dataUrl }
    if (stored?.kind === 'none' && now - Date.parse(stored.at) < NONE_TTL_MS) return { state: 'none' }
    if (now - (this.failedAt.get(key) ?? -Infinity) < RETRY_MS) return { state: 'none' }
    if (!this.queued.has(key)) {
      this.queued.add(key)
      this.queue.push(item)
    }
    return { state: 'pending' }
  }

  private pump(): void {
    while (this.running < CONCURRENCY && this.queue.length > 0) {
      const item = this.queue.shift()!
      this.running++
      void this.fetch(item).finally(() => {
        this.running--
        this.queued.delete(logoKey(item))
        if (this.queue.length === 0 && this.running === 0) this.deps.changed()
        this.pump()
      })
    }
  }

  private async fetch(item: QuoteRequest): Promise<void> {
    const key = logoKey(item)
    const symbol = logoSymbol(item.market, item.symbol)!
    const source = SOURCES.fmp
    const got = await this.deps.get(urls.fmpLogo(symbol), { route: source.route, headers: source.headers, timeoutMs: source.timeoutMs })
    const at = this.deps.now().toISOString()
    let stored: StoredLogo
    if (got.ok) {
      const check = checkLogo(got.body)
      if (check.ok) {
        stored = { kind: 'image', dataUrl: `data:${check.mime};base64,${Buffer.from(got.body).toString('base64')}`, at }
        this.deps.log(`${source.host} 标志 1 个 ${got.ms} ms 200`)
      } else {
        stored = { kind: 'none', at }
        this.deps.log(`${source.host} 标志 1 个 ${got.ms} ms 200 但图片不合格（${check.reason}）`)
      }
    } else if (got.error.kind === 'http' && got.error.status === 404) {
      stored = { kind: 'none', at }
      this.deps.log(`${source.host} 标志 1 个 ${got.ms} ms 没有（404）`)
    } else {
      this.failedAt.set(key, this.deps.now().getTime())
      this.deps.log(`${source.host} 标志 1 个 ${got.ms} ms 失败 ${errorStatus(got.error)}`)
      return
    }
    this.memory.set(key, stored)
    try {
      await this.deps.store.set(STORAGE_PREFIX + key, stored as never)
    } catch (error) {
      this.deps.log(`保存标志缓存失败：${(error as Error).message}`)
    }
  }
}
