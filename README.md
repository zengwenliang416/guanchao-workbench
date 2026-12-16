# 观潮投研工作台

English | [简体中文](README.zh-CN.md)

<img src="docs/images/overview-dark.webp" alt="A research card in the dark theme: weekly candles and the red-flag table (fictional data)" width="440">

## What it is

An Orca plugin that shows research data files you prepare yourself, read-only, in Orca's right sidebar. Five tabs:

| Tab | What it shows |
|---|---|
| 高股息 (High dividend) | A stock screening table with search, industry filter, sorting and paging; during A-share trading hours the dividend yield is recomputed from the live price; a red-flag column when red-flag data exists |
| 自选 (Watchlist) | A cross-market watchlist (China A-shares, US stocks, CME equity futures, crypto) with exchange clocks; set a target price per item and get an alert when the live price crosses it; a "data changes" page compares the last two versions of the screening table and the red-flag index; export a pre-market brief as Markdown |
| 研究卡片 (Research cards) | Research notes written in Markdown, with a candlestick chart and red-flag details |
| 宏观日历 (Macro) | A macro dashboard, an economic calendar and a trading-week calendar (sessions and holidays for A-shares, US stocks and CME futures) |
| 电话会 (Earnings calls) | Earnings call transcripts and summaries; citations in a summary jump to the cited part of the transcript |

Any instrument can be cross-referenced across the screening table, red flags, research and calls.

**This plugin does not give investment advice.** It only displays the files you put in the data folder; it makes no buy or sell judgement and calls no trading API. The sample data in `fixtures/` uses fictional companies; its numbers are generated at random by `scripts/make-fixtures.mjs`. Every screenshot in this README is taken from that fictional data or from the fictional input in `examples/`. The panel's interface is in Chinese; the labels quoted below are what you will see on screen.

## Install

Requires Orca 1.4.291 or later.

```sh
git clone <this repository> guanchao-workbench
orca plugin install ./guanchao-workbench
```

Or, while developing, load the folder directly: `orca plugin dev load ./guanchao-workbench`. The plugin asks for: settings, its own storage, system notifications, and its own secrets (used only for the Alpaca key).

## What you see after installing

### First open

The data root defaults to `~/guanchao-data`. While that folder does not exist, the 高股息, 研究卡片, 宏观日历 and 电话会 tabs show 还没有数据 ("no data yet") with the path of the file the panel is looking for; the small square next to a tab name marks a tab that needs attention (no data, a malformed file or stale data; hover over it to see which).

<img src="docs/images/missing.webp" alt="The high-dividend tab without a data folder: no data yet, looking for ~/guanchao-data/hidiv/hidiv_latest.csv" width="330">

The watchlist does not need the data folder: on first open it lists `NQ=F` and `ES=F` (CME Nasdaq-100 and S&P 500 futures) and `BTC-USD` and `ETH-USD`, and fetches live prices while each market is trading.

### See the demo right away

`fixtures/` in this repository is a complete data root of fictional data. Either:

- Set Settings → Plugins → 观潮投研工作台 → 数据根目录 to the absolute path of `fixtures/`, e.g. `~/code/guanchao-workbench/fixtures` (`~` expands to your home folder; do not use a relative path), or
- copy it and point the setting at the copy, which you can then edit freely: `cp -R fixtures ~/workbench-demo` (with `~/workbench-demo` not existing yet), then set the data root to `~/workbench-demo`.

The panel rereads as soon as the setting changes; no restart. What you see matches the screenshots below, with a few differences that come from the data itself:

- `fixtures/` has no `hidiv/hidiv_latest.json`, so the 高股息 tab shows no threshold labels and takes its data time from the CSV's `行情日期`. The screenshot was taken with a JSON that `scripts/offline-shots.mjs` adds.
- The sample data is dated early December 2026; once that is more than 2 trading days ago, the tabs are marked 数据过期 (stale).
- The 越界示例 research card and `A_009001.json` in the bars index are wrong on purpose, to show how the panel reports errors.
- The sample codes are fictional, so live prices may not be found for them.

### What each tab shows you

**高股息 (High dividend)**: the output of your screening script. At the top, how many passed, the data time and the thresholds used; below, a searchable table you can filter by industry, with the reasons listed under each row that did not pass. During A-share trading hours the yield is recomputed from the live price and shown beside the file's value.

<img src="docs/images/hidiv.webp" alt="High-dividend tab: pass count, threshold labels, stock table and reasons for not passing" width="330">

**自选 (Watchlist)**: a cross-market watchlist with exchange clocks. Each row shows the live price, its time and source; with a target price set it shows the gap (差), and when the live price falls to or below the target it is marked 实时≤目标 and you get an alert.

<img src="docs/images/watch.webp" alt="Watchlist: exchange clocks and live prices with targets for futures, crypto, an A-share and a US stock" width="330">

**研究卡片 (Research cards)**: your research notes in Markdown, one section at a time; when the instrument has red-flag data, the card lists each check's value, threshold and status above the text.

<img src="docs/images/research.webp" alt="Research card: the red-flag table and the card text" width="330">

**K-line chart**: weekly and daily candles inside a research card, read from the files under `bars/`; an unfinished last bar is drawn translucent and marked 未完成. A coin's chart also opens from the watchlist, and comes from Kraken when there is no bars file (see [Crypto K-lines](#crypto-k-lines)).

<img src="docs/images/kline.webp" alt="Weekly candles and volume in a research card" width="330">

**宏观日历 (Macro)**: a macro dashboard (one tile per indicator: latest value, previous value, a sparkline and a signal label), an economic calendar and a trading-week calendar.

<img src="docs/images/macro.webp" alt="Macro dashboard: PMI and CPI tiles with a contraction signal label" width="330">

**电话会 (Earnings calls)**: transcripts and your summaries; click a `[@HH:MM:SS]` citation in a summary to jump to that point of the transcript.

<img src="docs/images/calls.webp" alt="Earnings calls tab: source details, a machine-transcription notice and the summary" width="330">

## Where the data goes

Set the data root under Settings → Plugins → 观潮投研工作台 → 数据根目录 (default `~/guanchao-data`). Put each kind of data in its own subfolder: `hidiv/`, `research/`, `macro/`, `calls/`, `bars/`, `redflags/`.

The fields and examples for every file are in [docs/data-format.md](docs/data-format.md) (in Chinese). The plugin only reads these files and never writes them; it reloads a file when it changes (checked every 3 seconds while the panel is visible).

## Customising your strategy

**The panel only displays; your strategy lives in your own data-generating scripts.** The panel does not screen, score, judge red flags or decide what "passes". Write a script in any language that reads your own market and financial data, applies your own rules and writes the files described in [docs/data-format.md](docs/data-format.md); the panel shows what they say. Below, tab by tab: what you want to change → which field of which file → what the panel shows.

### 高股息 (High dividend)

| You want to change | Change this | The panel shows |
|---|---|---|
| Which stocks are listed | the rows of `hidiv/hidiv_latest.csv` | one row per stock; required columns are `代码` (code), `名称` (name), `通过筛选` (passed) |
| Which ones pass | the CSV's `通过筛选` column (`True`/`False` or `1`/`0`) | 仅通过 (passed only) lists the True rows; the big number at the top counts them |
| Why one did not pass | the CSV's `未通过原因` column, several reasons separated by `;` | each reason, verbatim, under that row |
| The screening thresholds | `thresholds` in `hidiv/hidiv_latest.json` | labels at the top; the panel never re-screens with them |
| Which columns, in what order | the JSON's `columns` | that order; listing `红旗` places the red-flag column |
| What each column means | the JSON's `definitions` | shown when hovering the column header |
| A column of your own | add a column to the CSV | numeric columns are shown as yuan or plain numbers by size, text columns only in the details; `<name>_<year>` columns go into the per-year table in the details |

`通过筛选` and `未通过原因` are entirely up to your script; the panel does not check them against the thresholds.

The panel knows these `thresholds` keys and shows them as these labels:

| Key | Label | Value |
|---|---|---|
| `dividend_yield_ttm_min` | 股息率TTM ≥ x% (trailing yield) | a fraction, 0.05 for 5% |
| `min_avg3y_yield` | 近3年平均股息率 ≥ x% (3-year average yield) | a fraction |
| `consecutive_years_min` | 连续分红 ≥ x 年 (years of dividends in a row) | an integer |
| `payout_ratio_min`, `payout_ratio_max` | 派息率 ≥ x%, ≤ x% (payout ratio); with both, one label 派息率 x%–y% | fractions |
| `debt_ratio_max` | 资产负债率 ≤ x% (debt ratio) | a fraction |
| `fcf_years` | 近 x 年自由现金流 > 0 (positive free cash flow for x years) | an integer |
| `market_cap_min_yi` | 总市值 ≥ x 亿 (market cap, in 100 million yuan) | a number |
| `min_fcf_dividend_coverage` | FCF 股息覆盖 ≥ x (FCF dividend cover) | a number |
| `exclude_st` | 排除 ST / 不排除 ST (exclude ST stocks or not) | `true`/`false` |

Any other key (or a known key with a value of the wrong kind) is shown as `key：value`, so you can list any threshold of your own: `"my_rule": "my note"` shows as `my_rule：my note`.

Example script skeleton: [`examples/make-hidiv.example.mjs`](examples/make-hidiv.example.mjs). It reads a table of your own (the demo uses [`examples/hidiv-input.example.csv`](examples/hidiv-input.example.csv), fictional companies and numbers), judges each row by the `RULES` at the top of the script and writes the CSV and the JSON. The values in `RULES` are placeholders (`0` and `1`, which screen nothing out), commented 换成你自己的 ("replace with your own"); the script contains no stock-picking method.

```sh
node examples/make-hidiv.example.mjs examples/hidiv-input.example.csv ~/workbench-demo
```

It overwrites `hidiv/hidiv_latest.csv` and `hidiv_latest.json` in that folder. What the panel then shows (the placeholder thresholds as labels, and 缺少股息率TTM, "missing trailing yield", under the row without data):

<img src="docs/images/example-hidiv.webp" alt="High-dividend tab from the example script: placeholder threshold labels and one reason for not passing" width="330">

### 研究卡片 (Research cards)

- `research/index.json` is an array, one item per card: `code`, `name` and `file` are required; `updated` (`YYYY-MM-DD`) and `one_liner` may be `null`. `file` is relative to `research/`, may include subfolders, and may not be absolute or contain `..`.
- A card is plain Markdown: the first `#` is the title, everything before the first `##` is the lead; each `##` is a section, and a section whose title starts with 结论, 一页结论 or 要点 (conclusion, key points) comes first.
- Write `[事实]` (fact), `[推断]` (inference), `[观点]` (opinion) or `[待核对]` (to be checked) at the end of a sentence and the panel shows it as a tag, so a reader can tell sourced facts from inferences, your views and unchecked claims. They can be combined or annotated, e.g. `[事实+推断]`, `[事实，10-Q]`.
- A heading or a paragraph starting in bold with 风险 (risk), 止损 (stop-loss) or 证伪 (falsified) is shown in a warning style; a last paragraph starting with 来源： (sources) folds into a source list.
- The card's `code` is also how its K-line (`symbol` in `bars/index.json`) and red flags (`symbol` in `redflags/index.json`) are found: compared as text, ignoring case.

### Red flags

Every check's name, value, threshold and status come from the data; the panel only displays them. To add a check of your own:

1. Add an item to the `checks` array of `redflags/<file>.json`:

   ```json
   { "key": "my_check", "name": "your check", "value": 0.5, "threshold": "> your own", "status": "review", "detail": "why", "periods": ["FY2025"], "source": "where from" }
   ```

   `key`, `name` and `status` are required; `value` is a number or `null` (shown as —); `threshold` is text or a number, shown as is. `status` is `ok` (通过, passed), `flag` (红旗, red flag), `review` (待复核, to review) or `na` (不适用, not applicable); any other value reads 未知 (unknown), and values like `insufficient_data` read 数据不足 (insufficient data).
2. Update `flag_count` yourself: the file's `flag_count` is shown on the card's red-flag table, and the same item's `flag_count` in `redflags/index.json` is shown in the 红旗 column of the high-dividend table. The panel does not count the `flag` checks for you.

### Macro dashboard and calendar

- To add an indicator, add a tile to `regions.<region>.tiles` in `macro/dashboard_latest.json`. `key`, `group`, `name` and `status` are required; `value`, `unit`, `period`, `prev`, `series` and the rest may be `null`. Tiles with the same `group` are shown together, groups in the order they first appear. Region keys `US` and `CN` are shown as 美国 and 中国, others as written.
- Signal label: set `signal` to `expansion` (扩张), `contraction` (收缩), `inverted` (倒挂) or `normal` (正常), and `signal_note` to a one-line reason shown beside it; contraction and inverted use the warning colour. `null` shows no label. When something counts as contraction or inversion is your script's call.
- `status`: `ok`; `stale` is marked 数据过期 (stale); `unavailable` is marked 暂无数据 (no data) with `status_note`.
- Calendar: `events` in `macro/calendar_latest.json`, each with `time_utc`, `country` and `title`. Events with `importance` 1 are bold and go into the pre-market brief.

### Watchlist and alerts

- Target prices are typed in the panel: the 目标 (target) box on each watchlist row, or when adding an item. The watchlist and its targets live in the plugin's own storage, not in the data folder.
- 差 (gap) = live price ÷ target − 1, computed only from fresh live prices; it reads 暂停 (paused) on old prices, failed fetches and closed markets.
- When an alert fires: once when the live price goes from above the target to at or below it (跌到目标价以下), and once more when it goes back above (回到目标价以上). Delayed prices (such as Tencent's US prices without an Alpaca key), stalled, old and failed quotes never alert, and the first price seen after adding an item only sets the state.
- Alerts show in the panel's alert bar and in the 观潮 item of Orca's status bar; with the setting 系统通知 (system notification) on (the default), a system notification is also sent, naming only the instrument and the kind of alert.
- Watching while hidden: with the setting 面板关着时继续盯价 on (the default), watchlist items with a target are fetched once every 60 seconds even while the panel is closed, only while their market is trading, with backoff after failures; turn it off and nothing is fetched while the panel is closed.

## Adding BTC and other crypto

Any coin Kraken trades against USD or USDT works: add it to the watchlist and it gets a price. No code to change.

### Where crypto prices come from

| | Behaviour |
|---|---|
| Source | Kraken's public API: the pair table `https://api.kraken.com/0/public/AssetPairs`, then the ticker `https://api.kraken.com/0/public/Ticker?pair=…` for the last trade price (`c[0]`) |
| Instruments | Every Kraken pair against USD or USDT that is still trading |
| How to write the code | `SOL`, `SOL-USD`, `SOLUSD` (no suffix means USD), `SOL-USDT`, `SOLUSDT`, any case. `BTC` and `XBT` are the same coin, so are `DOGE` and `XDG` (Kraken's own names) |
| USDT pairs | `BTC-USDT` gets Kraken's BTC/USDT price. When Kraken has only the USD pair, the row reads 免费来源里没有这个代码 ("this code is not in the free sources") and the tooltip says why; a USD price is never passed off as a USDT one |
| Pair table | Fetched when first needed and then at most once every 24 hours, kept in the plugin's storage. When a fetch fails the last table stays in use (retried after 30 minutes); before the first table arrives, only BTC/USD and ETH/USD are recognised |
| Key | None. Requests carry only Kraken pair codes |
| Network | Through the system proxy (`HTTPS_PROXY`/`ALL_PROXY`, else the macOS system proxy), 8-second timeout |
| Frequency | While the panel is visible, every 实时价刷新间隔 (refresh interval setting: default 15 seconds, at least 10); all crypto codes in one request; a price younger than the interval is served from cache |
| Failures | Backoff: interval × 2^consecutive failures, at most 5 minutes, or the server's Retry-After when longer; meanwhile the row shows the old price or 获取失败 (fetch failed) |
| Time | Kraken gives no trade time, so the panel shows the fetch time (抓取) and cannot tell whether the source has stalled |
| Trading hours | Crypto trades around the clock: no calendar, never closed (data files' staleness still counts Monday to Friday) |
| Alerts | Kraken prices count as real-time, so they take part in price alerts and in watching while hidden |

### Adding a coin to the watchlist

1. Open the 自选 tab. A new install already lists `BTC-USD` and `ETH-USD`.
2. Under 添加自选 (add to watchlist) at the bottom, pick 加密货币 (crypto) as the market, type the code (`SOL-USD`, `BTC-USDT`, …), optionally a target price, and press 添加 (add).
3. The row shows Kraken's price and fetch time within seconds. For price alerts, type a price into the row's 目标 box.

A code Kraken does not have can still be added; its row reads 免费来源里没有这个代码, and hovering it (or opening 行情质量, quote quality) shows the reason, like `NOSUCHCOIN` below (synthetic prices):

<img src="docs/images/watch-crypto.webp" alt="Watchlist: SOL-USD, BTC-USDT and ETH-USDT with Kraken prices; NOSUCHCOIN not in the free sources" width="330">

<img src="docs/images/crypto-reason.webp" alt="Quote quality: each crypto code's pair and quote currency; NOSUCHCOIN has no price because Kraken has no NOSUCHCOIN/USD pair" width="330">

### Crypto K-lines

Click a coin's name in the watchlist to open its detail: the live price and its K-line, weekly or daily. A research card whose `code` names a coin with its quote after a dash (`BTC-USD`, `SOL-USDT`) shows the same chart.

- **A bars file comes first.** When `bars/index.json` in the data folder lists the code, the chart reads that file (format in [docs/data-format.md](docs/data-format.md#k-线bars)) and the line under it says 来源 数据文件 (source: data file).
- **Otherwise the worker fetches the candles from Kraken**: `https://api.kraken.com/0/public/OHLC?pair=<pair>&interval=1440` (daily) and `interval=10080` (weekly), up to 720 bars each; the last bar is marked unfinished. Daily candles are not fetched again within 10 minutes, weekly within an hour; both are kept in the plugin's storage. After a failure it backs off (one minute, doubling up to an hour) and keeps showing the last candles it got. The line under the chart says 来源 Kraken 公开行情 with the pair and when each interval was fetched (Beijing time), and marks when a refetch failed.
- A-shares, US stocks and futures still read K-lines from bars files only.

<img src="docs/images/kline-crypto.webp" alt="BTC-USD detail opened from the watchlist: weekly candles, source Kraken public market data and fetch time (synthetic data)" width="330">

**Keeping your own files, or working offline.** The example script [`examples/make-crypto-bars.example.mjs`](examples/make-crypto-bars.example.mjs) saves a coin's candles from the same OHLC endpoint as a bars file and adds it to `bars/index.json`, keeping the other items. Files win over the network, so the chart then shows your file.

```sh
node examples/make-crypto-bars.example.mjs ~/workbench-demo --pair XBTUSD --symbol BTC-USD --name 比特币
# behind a proxy (Node 24+): NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:<port> node examples/make-crypto-bars.example.mjs …
# offline, from saved answers <dir>/1440.json and <dir>/10080.json: add --from-dir <dir>
```

For another exchange, change only `fetchOhlc` (address and interval parameter) and `toSeries` (field positions) in the script.

### Advanced: connecting another source

Kraken covers most coins. To take crypto prices from a different exchange instead, every source is declared in `src/market/sources.ts`, but fetching also involves `quotes.ts` and `service.ts`:

| File | What to change |
|---|---|
| `src/market/sources.ts` | add an id to `SourceId`; an entry to `SOURCES` (`label`, `host`, `route`, `headers`, `timeoutMs`); its delay to `DELAY`; a URL builder to `urls` that puts only the codes into the address |
| `src/market/quotes.ts` | in `planFor`, the `CRYPTO` branch maps each display code to the source's code (today through Kraken's pair table, `resolvePair` in `src/market/crypto.ts`) or records why it cannot; write a `parse…` function returning `{ prices, dropped }`; register it in `PARSERS`; point `SOURCE_OF.CRYPTO` at the new source; update the wording in `quoteSpec` |
| `src/market/service.ts` | in `QuoteService`'s `fetch`, add the new source to the line that picks the URL by id |
| Tests | add a parser test to `src/market/market.test.ts`; when replacing Kraken, also change the tests in `src/market/crypto.test.ts` and `src/worker.test.ts` that expect requests to `api.kraken.com` |

The rules:
- **Requests carry only codes**: no account, machine details or keys; `headers` hold only a generic `user-agent` and `accept`. A source that needs a key must keep it in the plugin's secrets the way Alpaca does, which is a bigger change.
- **Overseas hosts go through the system proxy**: `route: 'system-proxy'`; `direct` is only for hosts in mainland China.
- **Back off after failures**: nothing to write. Have the parser `throw new ParseError(…)` on a malformed answer; HTTP errors, timeouts and parse failures all go through `QuoteService`'s backoff (at most 5 minutes) and show 获取失败.
- **Check data where it enters**: drop a price that is not a positive finite number (`dropped++`); turn the source's trade time into an ISO time, or `null` when it gives none, and the panel shows the fetch time.

A minimal example (a made-up source `api.example.com` answering `{ data: [{ symbol: 'BTCUSDT', price: '…', time: <ms> }] }`; replace it with the API you connect):

```ts
// sources.ts
export type SourceId = 'szse' | 'nasdaq' | 'tencent' | 'sina' | 'kraken' | 'fmp' | 'alpaca' | 'mycrypto'
// in SOURCES:
mycrypto: { id: 'mycrypto', label: '我的加密来源', host: 'api.example.com', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
// in DELAY (its type and its value):
mycrypto: { kind: 'realtime' },
// in urls:
mycrypto: (codes: readonly string[]) => `https://${SOURCES.mycrypto.host}/v1/ticker?symbols=${encodeURIComponent(codes.join(','))}`,

// quotes.ts: the CRYPTO branch of planFor
if (market === 'CRYPTO') {
  const s = symbol.trim().toUpperCase()
  if (/^[A-Z0-9]{2,10}-?USDT?$/.test(s)) codes.set(symbol, s.replace('-', ''))
  else missing.set(symbol, '不是这个来源认得的代码')
  continue
}
// SOURCE_OF
CRYPTO: { source: 'mycrypto', delay: DELAY.mycrypto }
// the parser, plus mycrypto: parseMyCrypto in PARSERS
export function parseMyCrypto(text: string): Parsed {
  const body = JSON.parse(text) as { data?: { symbol?: unknown; price?: unknown; time?: unknown }[] }
  if (!Array.isArray(body?.data)) throw new ParseError('缺少 data 数组')
  const prices: Parsed['prices'] = new Map()
  let dropped = 0
  for (const row of body.data) {
    const price = finitePositive(String(row.price))
    const time = typeof row.time === 'number' && Number.isFinite(row.time) ? new Date(row.time).toISOString() : null
    if (typeof row.symbol !== 'string' || price === null) dropped++
    else prices.set(row.symbol, { price, time })
  }
  return { prices, dropped }
}

// service.ts: in QuoteService.fetch
const url = id === 'tencent' ? urls.tencent(codes) : id === 'sina' ? urls.sina(codes) : id === 'alpaca' ? urls.alpaca(codes) : id === 'mycrypto' ? urls.mycrypto(codes) : urls.kraken(codes)
```

`SOURCE_OF` maps one market to one source, so the code above moves all crypto prices to the new source (K-lines without a bars file still come from Kraken). To keep two sources side by side (say USD from Kraken and USDT from the new one), split the codes into two `Plan`s in `QuoteService`'s `market()` and merge the results, the way US stocks do with Alpaca; that is a larger change. List the new host in this README's Network section too.

## Network

Only the plugin's background worker goes online, read-only, sending nothing but security codes:

- Trading calendars from SZSE and Nasdaq (at most once per Beijing day, cached in the plugin's storage).
- Live prices: Tencent for A-shares and US stocks (US about 15 minutes delayed), Sina for futures, Kraken for crypto. Requested only while the panel is visible and that market is trading, with backoff after failures.
- For crypto, Kraken's pair table (at most once every 24 hours) and, for a coin with no bars file, its daily and weekly candles (daily at most every 10 minutes, weekly every hour, only while its chart is open), cached in the plugin's storage.
- Optionally your own free Alpaca key for US prices (latest IEX trade): paste the key ID and secret under 自选 → 数据源. The key is stored only in the plugin's secrets (the system keychain), never in storage, settings or logs.
- Company logos from Financial Modeling Prep's public images, cached in the plugin's storage; a letter is shown when there is none.
- With the setting 面板关着时继续盯价 on (the default), watchlist items that have a target price are checked once a minute even while the panel is closed, for price alerts.

Overseas sources go through the system proxy (`scutil --proxy` or `HTTPS_PROXY`). Every data file comes from the data folder only, never from the network; the one exception is crypto K-lines when the data folder has no bars file for the coin.

## Development

```sh
npm ci
orca plugin types .        # writes .orca/types (TypeScript typings)
npm test                   # tsc type check + orca plugin test
orca plugin validate .
orca plugin check .
node scripts/make-fixtures.mjs     # regenerates every file under fixtures/ from a fixed seed
node scripts/checks/no-private.mjs
node scripts/offline-shots.mjs shots/   # fully offline light/dark screenshots of every tab from fixtures (needs Chrome)
```

The screenshots in this README are taken with `node scripts/offline-shots.mjs <dir> --width 440 --height 900 --only <names>` and converted to webp in `docs/images/`. The ones of the example scripts' output add `--root <data root>` pointing at a folder built with the steps above (`kline-crypto` runs only when `--only` names it, and needs a `BTC-USD` card in that folder). The crypto shots in this section are `watch-add-crypto`, `crypto-quality` and `coin-kline`, answered by Kraken-shaped synthetic data from `src/market/kraken-fake.ts`.

## License

MIT, see [LICENSE](LICENSE). The chart library, TradingView Lightweight Charts™, is bundled under Apache-2.0 in `src/vendor/` with its license and notice.
