import { assert, test } from 'orca/testing'
import { briefMarkdown } from './model'

test('brief: only the ticked parts, each with its time and source; stale data is marked and a stalled quote has no gap', () => {
  const md = briefMarkdown({
    at: '2026/12/09 08:50:00',
    watch: [{ name: '纳指 100 期货', symbol: 'NQ=F', market: 'CME 股指期货', price: '21,480.50', state: '报价时间停滞', time: '今天 08:30', source: '新浪期货', notes: [], target: '21600（自设）', gap: '暂停（报价时间停滞）' }],
    opens: null,
    events: { asOf: '2026-12-01T08:00:00+08:00', stale: true, days: 7, items: [{ bj: '12-10 21:30', local: '美东 08:30', country: '美国', title: '11月 CPI | 月率' }] },
    flags: null,
    calls: { asOf: null, items: [{ ticker: 'QOVR', period: 'FY27Q3', date: '2026-11-17', file: 'QOVR_FY27Q3.md', summary: 'QOVR_FY27Q3.summary.md' }] }
  })
  assert.match(md, /生成：2026\/12\/09 08:50:00/)
  assert.match(md, /暂停（报价时间停滞）/)
  assert.match(md, /calendar_latest\.json，数据时间 2026-12-01T08:00:00\+08:00 \*\*【数据过期】\*\*/)
  assert.match(md, /calls\/QOVR_FY27Q3\.summary\.md/)
  assert.equal(/## 下次开盘|## 财报红旗/.test(md), false)
})
