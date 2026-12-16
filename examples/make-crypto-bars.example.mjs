// 示例骨架：想自己存文件、离线用时，把交易所公开 K 线接口的数据存成面板「K 线」读的文件。
// 不跑这个脚本也行：数据目录里没有某个币的 bars 文件时，插件会自己从 Kraken 公开行情取它的日线和周线；
// 有文件时面板优先读文件。写进 <数据根目录>/bars/：
//   bars/CRYPTO_<代码>.json  一个币的周线和日线
//   bars/index.json          K 线索引；已有的条目保留，同一个 symbol 的条目换成新的
// 用法：node examples/make-crypto-bars.example.mjs <数据根目录> [--pair XBTUSD] [--symbol BTC-USD] [--name 比特币]
//        [--from-dir <目录>]
// 默认联网读 Kraken 的公开 OHLC 接口（不用 key，请求里只有交易对和周期）。要走代理时，Node 24 起可以
// 加环境变量：NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:端口 node examples/...
// --from-dir：不联网，改读 <目录>/1440.json（日线）和 <目录>/10080.json（周线），内容是接口的原始应答，
// 可以先用 curl 存下来，也方便离线试。
// 换别的交易所时，只改 fetchOhlc 和 toSeries：地址、周期参数、字段位置。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 ? args[at + 1] : fallback
}
if (!args[0] || args[0].startsWith('--')) {
  console.error('用法：node examples/make-crypto-bars.example.mjs <数据根目录> [--pair XBTUSD] [--symbol BTC-USD] [--name 比特币] [--from-dir <目录>]')
  process.exit(2)
}
const root = resolve(args[0].replace(/^~(?=\/|$)/, homedir()))
const pair = opt('pair', 'XBTUSD')
const symbol = opt('symbol', 'BTC-USD')
const name = opt('name', '比特币')
const fromDir = opt('from-dir', null)

/** 日线 1440、周线 10080（分钟）。 */
const INTERVALS = { daily: 1440, weekly: 10080 }

/**
 * Kraken 公开接口 GET https://api.kraken.com/0/public/OHLC?pair=<交易对>&interval=<分钟>
 * 应答 { error: [], result: { <交易对的内部名>: [[开盘时间秒, 开, 高, 低, 收, 均价, 成交量, 笔数], …], last } }
 * 最多返回最近 720 根，最后一根是还没走完的那根。
 */
async function fetchOhlc(interval) {
  const text = fromDir
    ? readFileSync(join(fromDir, `${interval}.json`), 'utf8')
    : await fetch(`https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${interval}`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.text()
      })
  const body = JSON.parse(text)
  if (body.error?.length) throw new Error(`Kraken 报错：${body.error[0]}`)
  const key = Object.keys(body.result ?? {}).find((k) => k !== 'last')
  if (!key) throw new Error('应答里没有 K 线')
  return body.result[key]
}

/** 接口的一行行 K 线 → 面板要的列式数组。t 用 UTC 日期；最后一根标成未完成。 */
function toSeries(rows) {
  const s = { last_partial: rows.length > 0, t: [], o: [], h: [], l: [], c: [], v: [] }
  for (const [time, o, h, l, c, , v] of rows) {
    s.t.push(new Date(time * 1000).toISOString().slice(0, 10))
    s.o.push(Number(o))
    s.h.push(Number(h))
    s.l.push(Number(l))
    s.c.push(Number(c))
    s.v.push(Number(v))
  }
  return s
}

const asOf = new Date().toISOString()
const file = `CRYPTO_${symbol.replace(/[^\w.-]/g, '_')}.json`
const bars = {
  symbol,
  name,
  market: 'CRYPTO',
  source: fromDir ? `Kraken OHLC（本地文件 ${pair}）` : `Kraken OHLC ${pair}`,
  as_of: asOf,
  weekly: toSeries(await fetchOhlc(INTERVALS.weekly)),
  daily: toSeries(await fetchOhlc(INTERVALS.daily))
}

const dir = join(root, 'bars')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, file), JSON.stringify(bars) + '\n')

const indexPath = join(dir, 'index.json')
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { as_of: null, items: [] }
const same = (s) => s.trim().toUpperCase() === symbol.trim().toUpperCase()
index.items = [...index.items.filter((i) => !same(i.symbol)), { symbol, name, market: 'CRYPTO', file }]
index.as_of = asOf
writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n')
console.log(`写好了 ${join(dir, file)}：周线 ${bars.weekly.t.length} 根，日线 ${bars.daily.t.length} 根；index.json 共 ${index.items.length} 项`)
