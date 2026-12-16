import { assert, test } from 'orca/testing'
import type { GetResult } from './net'
import { checkLogo, LogoService, logoSymbol, MAX_LOGO_BYTES, STORAGE_PREFIX } from './logos'
import { initials } from '../panel/logos'
import { eventTone } from '../macro/model'

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]
function png(width: number, height: number, size = 64): Uint8Array {
  const b = new Uint8Array(size)
  b.set(PNG_HEAD)
  new DataView(b.buffer).setUint32(16, width)
  new DataView(b.buffer).setUint32(20, height)
  return b
}

test('accepts PNG, JPEG and WebP by their bytes only; refuses SVG, HTML and oversized files', () => {
  assert.deepEqual(checkLogo(png(128, 128)), { ok: true, mime: 'image/png' })
  assert.equal(checkLogo(png(4000, 10)).ok, false)
  assert.equal(checkLogo(png(64, 64, MAX_LOGO_BYTES + 1)).ok, false)
  assert.deepEqual(checkLogo(Uint8Array.from([0xff, 0xd8, 0xff, ...new Array(40).fill(0)])), { ok: true, mime: 'image/jpeg' })
  assert.equal(checkLogo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')).ok, false)
  assert.equal(checkLogo(new TextEncoder().encode('<html><body>Not found, sorry, nothing here</body></html>')).ok, false)
})

test('maps codes to the logo source and has none for futures', () => {
  assert.deepEqual(['900001', '009001', '839901'].map((c) => logoSymbol('A', c)), ['900001.SS', '009001.SZ', '839901.BJ'])
  assert.deepEqual([logoSymbol('US', 'ZEXA'), logoSymbol('US', 'BRK.B'), logoSymbol('CRYPTO', 'BTC-USD'), logoSymbol('FUT', 'ES=F')], ['ZEXA', 'BRK-B', 'BTCUSD', null])
})

test('fetches a logo once, then answers from storage; a 404 is remembered as none', async () => {
  const store = new Map<string, unknown>()
  const storage = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: unknown) => void store.set(k, v) }
  const asked: string[] = []
  let changed = 0
  const make = () =>
    new LogoService({
      now: () => new Date('2026-12-08T12:00:00Z'),
      log: () => {},
      store: storage,
      changed: () => changed++,
      get: async (url): Promise<GetResult> => {
        asked.push(url)
        return url.includes('ZEXA') ? { ok: true, body: Buffer.from(png(100, 100)), ms: 3, via: 'proxy' } : { ok: false, error: { kind: 'http', status: 404, retryAfterMs: null }, ms: 3, via: 'proxy' }
      }
    })
  const service = make()
  const items = [{ market: 'US' as const, symbol: 'ZEXA' }, { market: 'A' as const, symbol: '900007' }, { market: 'FUT' as const, symbol: 'ES=F' }]
  assert.deepEqual(await service.logos(items), { 'US:ZEXA': { state: 'pending' }, 'A:900007': { state: 'pending' }, 'FUT:ES=F': { state: 'none' } })
  while (changed === 0) await new Promise((r) => setTimeout(r, 1))
  assert.deepEqual(asked, ['https://financialmodelingprep.com/image-stock/ZEXA.png', 'https://financialmodelingprep.com/image-stock/900007.SS.png'])
  const again = await make().logos(items)
  assert.match((again['US:ZEXA'] as { dataUrl: string }).dataUrl, /^data:image\/png;base64,/)
  assert.deepEqual(again['A:900007'], { state: 'none' })
  assert.equal(asked.length, 2)
  assert.ok(store.has(`${STORAGE_PREFIX}US:ZEXA`))
})

test('the placeholder shows the first Chinese character or the first letters of the code', () => {
  assert.deepEqual([initials('900001', '示例能源'), initials('ZEXA', '汽车示例'), initials('ES=F', 'E-mini S&P'), initials('BTC-USD', null)], ['示', '汽', 'ES', 'BT'])
})

test('macro events: importance 1 stands out, every other value is drawn plainly', () => {
  assert.deepEqual([1, 0, null, 3].map((importance) => eventTone({ importance })), ['key', 'normal', 'normal', 'normal'])
})
