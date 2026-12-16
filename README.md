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

**K-line chart**: weekly and daily candles inside a research card, read from the files under `bars/`; an unfinished last bar is drawn translucent and marked 未完成.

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

### Where crypto prices come from today

| | Current behaviour |
|---|---|
| Source | Kraken's public ticker `https://api.kraken.com/0/public/Ticker?pair=…`, last trade price (`c[0]`) |
| Instruments | BTC/USD and ETH/USD only (`KRAKEN_PAIRS` in `src/market/quotes.ts`) |
| How to write the code | `BTC`, `BTCUSD`, `BTC-USD`, `ETH`, `ETHUSD`, `ETH-USD`, any case; `XBT` is not recognised |
| USDT pairs | `BTC-USDT` and `ETH-USDT` get no price: the source only has USD, and the panel does not pass a USD price off as a USDT one; the row reads 免费来源里没有这个代码 ("this code is not in the free sources") |
| Key | None. The request carries only the pair codes |
| Network | Through the system proxy (`HTTPS_PROXY`/`ALL_PROXY`, else the macOS system proxy), 8-second timeout |
| Frequency | While the panel is visible, every 实时价刷新间隔 (refresh interval setting: default 15 seconds, at least 10); all crypto codes in one request; a price younger than the interval is served from cache |
| Failures | Backoff: interval × 2^consecutive failures, at most 5 minutes, or the server's Retry-After when longer; meanwhile the row shows the old price or 获取失败 (fetch failed) |
| Time | Kraken gives no trade time, so the panel shows the fetch time (抓取) and cannot tell whether the source has stalled |
| Trading hours | Crypto trades around the clock: no calendar, never closed (data files' staleness still counts Monday to Friday) |
| Alerts | Kraken prices count as real-time, so they take part in price alerts and in watching while hidden |

The crypto source is set in code today; there is no setting to change it.

### Adding BTC and ETH to the watchlist

1. Open the 自选 tab. A new install already lists `BTC-USD` and `ETH-USD`; if you removed them, add them again under 添加自选 (add to watchlist) at the bottom of the page.
2. In 添加自选, pick 加密货币 (crypto) as the market, type `BTC-USD` (or `ETH-USD`) as the code, optionally a target price, and press 添加 (add).
3. The new row appears and shows Kraken's price and fetch time within seconds. For price alerts, type a price into the row's 目标 box.

A code the source does not have can still be added; its row just reads 免费来源里没有这个代码, like `SOL-USD` and `ETH-USDT` below:

<img src="docs/images/watch-crypto.webp" alt="Watchlist: BTC-USD and ETH-USD with Kraken prices; SOL-USD and ETH-USDT not in the free sources" width="330">

### Crypto K-lines

K-lines are **read from data files only**; the panel never fetches them. They are shown only in research cards, so a BTC chart needs two things:

1. An item in `bars/index.json` with `symbol` `BTC-USD` and `market` `CRYPTO`, and the bars file it points to. The format is in [docs/data-format.md](docs/data-format.md#k-线bars): `weekly` and `daily`, each with column arrays `t`, `o`, `h`, `l`, `c`, `v`; `t` is `YYYY-MM-DD`, oldest first; `last_partial: true` marks the last bar unfinished.
2. A card in `research/index.json` whose `code` is `BTC-USD` (write whatever you like in it).

The example script [`examples/make-crypto-bars.example.mjs`](examples/make-crypto-bars.example.mjs) builds step 1 from Kraken's public OHLC endpoint `https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440` (daily; weekly is `interval=10080`). It sends no key, only the pair and the interval. Each bar in the answer is `[open time in seconds, open, high, low, close, vwap, volume, count]`; the script maps it to the panel's format, marks the last bar unfinished, and adds (or replaces) the item in `bars/index.json`, keeping the other items.

```sh
node examples/make-crypto-bars.example.mjs ~/workbench-demo --pair XBTUSD --symbol BTC-USD --name 比特币
# behind a proxy (Node 24+): NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:<port> node examples/make-crypto-bars.example.mjs …
# offline, from saved answers <dir>/1440.json and <dir>/10080.json: add --from-dir <dir>
```

Then add a card to `~/workbench-demo/research/index.json`:

```json
{ "code": "BTC-USD", "name": "比特币", "updated": "2026-12-09", "one_liner": null, "file": "BTC-USD.md" }
```

and create `~/workbench-demo/research/BTC-USD.md` (a `#` title is enough). Choose that card under 研究卡片 to see the chart (the screenshot uses synthetic bars):

<img src="docs/images/kline-crypto.webp" alt="Weekly candles in the BTC-USD research card, source Kraken OHLC (synthetic data)" width="330">

For another exchange, change only `fetchOhlc` (address and interval parameter) and `toSeries` (field positions) in the script.

### A coin the source does not have

When a row reads 免费来源里没有这个代码, you can:

1. **Write the code differently.** Only BTC and ETH against USD are recognised, written like `BTC-USD` / `ETH-USD`; `XBT`, `BTC-USDT` and `BTC/USD` get nothing (`/` is refused when adding).
2. **Add a coin to Kraken** (the smallest change). When Kraken has a USD pair for the coin, add one entry to `KRAKEN_PAIRS` in `src/market/quotes.ts`: `pair` is the pair to request, `key` the key of `result` in the answer (they can differ: BTC is `XBTUSD` and `XXBTZUSD`; request `https://api.kraken.com/0/public/Ticker?pair=<pair>` once to see).

   ```ts
   export const KRAKEN_PAIRS: Record<string, { pair: string; key: string }> = {
     BTC: { pair: 'XBTUSD', key: 'XXBTZUSD' },
     ETH: { pair: 'ETHUSD', key: 'XETHZUSD' },
     SOL: { pair: 'SOLUSD', key: 'SOLUSD' }
   }
   ```

   After that, `SOL`, `SOL-USD` and `SOLUSD` all get Kraken's SOL/USD. Also update the sentence 来源只有 BTC、ETH 对美元 in `quoteSpec` in the same file and Kraken BTC/USD、ETH/USD in the 数据源 list in `src/panel/datasource.ts`; for a Chinese name, add `'CRYPTO:SOL'` to `LOCAL_NAMES` in `src/watch/model.ts`.
3. **Connect a new source.** Every source is declared in `src/market/sources.ts`, but fetching also involves `quotes.ts` and `service.ts`:

   | File | What to change |
   |---|---|
   | `src/market/sources.ts` | add an id to `SourceId`; an entry to `SOURCES` (`label`, `host`, `route`, `headers`, `timeoutMs`); its delay to `DELAY`; a URL builder to `urls` that puts only the codes into the address |
   | `src/market/quotes.ts` | in `sourceCode`, the `CRYPTO` branch maps a display code to the source's code, or `null` when it cannot; write a `parse…` function returning `{ prices, dropped }`; register it in `PARSERS`; point `SOURCE_OF.CRYPTO` at the new source; update the wording in `quoteSpec` |
   | `src/market/service.ts` | in `QuoteService`'s `fetch`, add the new source to the line that picks the URL by id |
   | Tests | add a parser test to `src/market/market.test.ts`; when replacing Kraken, also change the two lines in `src/worker.test.ts` that expect requests to `api.kraken.com` |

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

   // quotes.ts: the CRYPTO branch of sourceCode
   case 'CRYPTO':
     return /^[A-Z0-9]{2,10}-?USDT?$/.test(s) ? s.replace('-', '') : null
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

   `SOURCE_OF` maps one market to one source, so the code above moves all crypto to the new source. To keep two sources side by side (say USD from Kraken and USDT from the new one), split the codes into two `Plan`s in `QuoteService`'s `market()` and merge the results, the way US stocks do with Alpaca; that is a larger change. List the new host in this README's Network section too.

## Network

Only the plugin's background worker goes online, read-only, sending nothing but security codes:

- Trading calendars from SZSE and Nasdaq (at most once per Beijing day, cached in the plugin's storage).
- Live prices: Tencent for A-shares and US stocks (US about 15 minutes delayed), Sina for futures, Kraken for crypto. Requested only while the panel is visible and that market is trading, with backoff after failures.
- Optionally your own free Alpaca key for US prices (latest IEX trade): paste the key ID and secret under 自选 → 数据源. The key is stored only in the plugin's secrets (the system keychain), never in storage, settings or logs.
- Company logos from Financial Modeling Prep's public images, cached in the plugin's storage; a letter is shown when there is none.
- With the setting 面板关着时继续盯价 on (the default), watchlist items that have a target price are checked once a minute even while the panel is closed, for price alerts.

Overseas sources go through the system proxy (`scutil --proxy` or `HTTPS_PROXY`). K-lines and every other data file come from the data folder only, never from the network.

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

The screenshots in this README are taken with `node scripts/offline-shots.mjs <dir> --width 440 --height 900 --only <names>` and converted to webp in `docs/images/`. The ones of the example scripts' output add `--root <data root>` pointing at a folder built with the steps above (`kline-crypto` runs only when `--only` names it, and needs a `BTC-USD` card and bars in that folder).

## License

MIT, see [LICENSE](LICENSE). The chart library, TradingView Lightweight Charts™, is bundled under Apache-2.0 in `src/vendor/` with its license and notice.
