import { assert, test } from 'orca/testing'
import { parseMarkdown } from '../shared/markdown'
import { cardMarket, isWarningLead, numericColumns, outline, pickSection, shortLabel, splitTags } from './outline'

const CARD = `# 示例汽车（ZEXA）研究卡

> 方法说明 [事实]

## 1. Business｜业务线

| 业务 | 收入 |
|---|---|
| 汽车 | 200.9 亿 |
| 储能 | — |

## 一页结论

1. **生意**：卖车。[推断]
2. **数字**：
   - FCF 33 亿；
   - SBC 43 亿。[事实+推断]

## 10. Tracking｜跟踪

- **Thesis Stop**（[观点]）：收费里程停止增长。

来源：SEC 10-Q、8-K 2026-12-07；yfinance 2026-12-08`

test('outlines a card: title, lead, conclusion first, sources folded', () => {
  const o = outline(parseMarkdown(CARD))
  assert.equal(o.title, '示例汽车（ZEXA）研究卡')
  assert.equal(o.lead[0].t, 'quote')
  assert.deepEqual(o.sections.map((s) => [s.label, s.kind]), [['一页结论', 'conclusion'], ['1. 业务线', 'normal'], ['10. 跟踪', 'normal']])
  assert.deepEqual(o.sources, ['SEC 10-Q', '8-K 2026-12-07', 'yfinance 2026-12-08'])
  const list = o.sections[0].blocks[0]
  assert.ok(list.t === 'list' && list.items[1].sub.length === 2)
  const stop = o.sections[2].blocks[0]
  assert.ok(stop.t === 'list' && isWarningLead(stop.items[0].text))
  const table = o.sections[1].blocks[0]
  assert.ok(table.t === 'table' && numericColumns(table.rows, 2).join() === 'false,true')
})

test('reads tags, markets and section labels', () => {
  assert.deepEqual(splitTags('卖车。[事实+推断] 结束'), [{ text: '卖车。' }, { tag: 'fact', label: '事实+推断' }, { text: ' 结束' }])
  assert.deepEqual(splitTags('[待核对]'), [{ tag: 'check', label: '待核对' }])
  assert.deepEqual([cardMarket('900001'), cardMarket('ZEXA'), cardMarket('BTC-USD')], ['A', 'US', null])
  assert.equal(shortLabel('3. Moat｜护城河（五类，[观点] 打分 1–5）'), '3. 护城河')
})

test('the reader shows one section: the one picked, else the conclusion first', () => {
  const o = outline(parseMarkdown(CARD))
  assert.equal(pickSection(o, null)?.label, '一页结论')
  assert.equal(pickSection(o, 'gone')?.label, '一页结论')
  const business = o.sections.find((s) => s.label === '1. 业务线')!
  const shown = pickSection(o, business.id)!
  assert.equal(shown.label, '1. 业务线')
  assert.deepEqual(shown.blocks.map((b) => b.t), ['table'])
})
