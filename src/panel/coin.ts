// A coin's detail from 自选: its live price line and its K-line (weekly/daily). The candles come
// from a bars file when the data root has one for this code, else from Kraken through the worker;
// the chart says which and when.
import type { WatchItem } from '../watch/model'
import { openSheet } from './common'
import { h } from './dom'
import { createKline } from './kline'
import { liveOf, liveSummary, MARKET_SHORT } from './live'
import { logo } from './logos'

export function openCoinDetail(item: WatchItem, name: string): void {
  const kline = createKline(item.symbol, 'empty', 'CRYPTO')
  openSheet(
    `${name} 详情`,
    [
      h('div', { class: 'lk-id' }, logo(item.market, item.symbol, name, 'md'), h('span', { class: 'name' }, name)),
      h('div', { class: 'sub coin-sub' }, h('span', { class: 'mono' }, item.symbol), h('span', { class: 'tag' }, MARKET_SHORT[item.market]), liveSummary(liveOf(item.market, item.symbol)))
    ],
    [h('div', { class: 'coin-body' }, kline.el)],
    () => kline.dispose()
  )
}
