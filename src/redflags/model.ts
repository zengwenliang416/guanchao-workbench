// redflags/index.json and the per-stock files it lists, checked once where they are read, and how
// a check's status and value read on screen. Pure: no file access.
import { known } from '../shared/known'
import type { Known, Market, RedflagCheck, Redflags, RedflagsIndex, RedflagStatus } from '../protocol'
import { relativeFileProblem } from '../research/model'
import { parseJson, Reader } from '../shared/check'
import { symbolKey } from '../shared/symbol'

const MARKETS: readonly Market[] = ['A', 'US', 'FUT', 'CRYPTO']
const STATUSES: readonly RedflagStatus[] = ['ok', 'flag', 'review', 'na']

function count(r: Reader, v: unknown, path: string): number {
  const n = r.optInt(v, path, 0, 1000)
  return n ?? r.fail(path, '缺少这个字段（应为 0 或以上的整数）')
}

export function readRedflagsIndex(file: string, text: string): RedflagsIndex {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  return {
    as_of: o.as_of === null || o.as_of === undefined ? null : r.time(o.as_of, 'as_of'),
    items: r.arr(o.items, 'items').map((v, i) => {
      const p = `items[${i}]`
      const item = r.obj(v, p)
      const target = r.str(item.file, `${p}.file`)
      return {
        symbol: r.str(item.symbol, `${p}.symbol`),
        name: r.optStr(item.name, `${p}.name`),
        market: known(MARKETS, r.str(item.market, `${p}.market`)),
        file: target,
        fileProblem: relativeFileProblem(target, '.json'),
        flag_count: count(r, item.flag_count, `${p}.flag_count`)
      }
    })
  }
}

function check(r: Reader, v: unknown, p: string): RedflagCheck {
  const o = r.obj(v, p)
  return {
    key: r.str(o.key, `${p}.key`),
    name: r.str(o.name, `${p}.name`),
    value: r.optNum(o.value, `${p}.value`),
    threshold: r.optScalar(o.threshold, `${p}.threshold`),
    status: known(STATUSES, r.str(o.status, `${p}.status`)),
    detail: r.optStr(o.detail, `${p}.detail`),
    periods: r.strList(o.periods, `${p}.periods`),
    source: r.optStr(o.source, `${p}.source`)
  }
}

/** One stock's checks; `symbol` is the index's, and the file must be about the same code. */
export function readRedflags(file: string, text: string, symbol: string): Redflags {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const own = r.str(o.symbol, 'symbol')
  if (symbolKey(own) !== symbolKey(symbol)) r.fail('symbol', `是 ${own}，但 index.json 把这个文件列给了 ${symbol}`)
  return {
    symbol: own,
    name: r.optStr(o.name, 'name'),
    market: known(MARKETS, r.str(o.market, 'market')),
    as_of: r.time(o.as_of, 'as_of'),
    fiscal_basis: r.optStr(o.fiscal_basis, 'fiscal_basis'),
    checks: r.arr(o.checks, 'checks').map((c, i) => check(r, c, `checks[${i}]`)),
    flag_count: count(r, o.flag_count, 'flag_count')
  }
}

// ---- how it reads ------------------------------------------------------------------------------

const STATUS_ZH: Record<RedflagStatus, string> = { ok: '通过', flag: '红旗', review: '待复核', na: '不适用' }

/** File values outside the contract, by what they say: no data to judge, or simply not known. */
const INSUFFICIENT = /insufficient|no[_ -]?data|missing|not[_ -]?enough|pending/i

/** The status tag's text, the class that colours it and its tooltip; a status outside the contract reads 未知 or 数据不足 in Chinese, the file's own text only in the tooltip. */
export function statusTag(status: Known<RedflagStatus>): { label: string; cls: string; title: string | null } {
  if (status.known) return { label: STATUS_ZH[status.value], cls: status.value, title: null }
  return { label: INSUFFICIENT.test(status.raw) ? '数据不足' : '未知', cls: 'unknown', title: `文件里的状态值「${status.raw}」不在约定的取值（通过、红旗、待复核、不适用）里` }
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })

export const checkValue = (value: number | null): string => (value === null ? '—' : number.format(value))
