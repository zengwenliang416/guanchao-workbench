import { assert, test } from 'orca/testing'
import { notificationText, priceAlerts, type CrossState, type PriceObservation } from './model'

const now = new Date('2026-12-09T02:30:00Z')
const obs = (price: number, usable = true): PriceObservation => ({ key: 'FUT:NQ=F', name: '纳指', target: 21500, price, quoteTime: '2026-12-09T10:30:00+08:00', usable, evidence: { tab: 'watch', label: '自选' } })

test('price alerts: the first sight sets the side, only a crossing and its recovery alert; repeats and delayed or stale quotes never do', () => {
  const state: CrossState = new Map()
  assert.equal(priceAlerts(state, [obs(21600)], now).length, 0)
  assert.equal(priceAlerts(state, [obs(21400, false)], now).length, 0)
  assert.deepEqual(priceAlerts(state, [obs(21400)], now).map((a) => a.kind), ['cross'])
  assert.equal(priceAlerts(state, [obs(21390)], now).length, 0)
  assert.deepEqual(priceAlerts(state, [obs(21550)], now).map((a) => a.kind), ['recover'])
  const n = notificationText(priceAlerts(state, [obs(21000)], now))
  assert.deepEqual([n.title, n.body], ['观潮：1 条新提醒', '纳指 触价'])
})
