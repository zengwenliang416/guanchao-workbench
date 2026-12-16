import { assert, test } from 'orca/testing'
import { addWatch, localName, readWatchlist } from './model'

test('the watchlist: default until saved, a saved empty list stays empty, the same code in two markets is two items', () => {
  assert.deepEqual(readWatchlist(undefined).map((i) => i.symbol), ['NQ=F', 'ES=F', 'BTC-USD', 'ETH-USD'])
  assert.deepEqual(readWatchlist([]), [])
  const saved = readWatchlist([{ market: 'US', symbol: 'zexa', target: 0 }, { market: 'US', symbol: 'ZEXA' }, { market: 'XX', symbol: 'Y' }])
  assert.deepEqual(saved, [{ market: 'US', symbol: 'zexa', target: null }])
  const added = addWatch(saved, 'A', '900001', 28.6)
  assert.equal(added.ok, true)
  if (!added.ok) return
  assert.deepEqual(added.list[1], { market: 'A', symbol: '900001', target: 28.6 })
  assert.deepEqual(addWatch(added.list, 'US', 'ZEXA', null), { ok: false, reason: '已在自选里' })
  assert.equal(addWatch(added.list, 'CRYPTO', 'ZEXA', null).ok, true)
  assert.deepEqual([localName('FUT', 'NQ=F'), localName('FUT', 'NQZ26'), localName('CRYPTO', 'eth-usdt'), localName('US', 'NQ')], ['纳指 100 期货', '纳指 100 期货', '以太坊', null])
})
