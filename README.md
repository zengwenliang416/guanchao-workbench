# 观潮投研工作台

[中文](#中文) · [English](#english)

## 中文

### 这是什么

一个 Orca 插件：在 Orca 右侧栏里只读展示你自己准备的投研数据文件。五个标签页：

| 标签页 | 内容 |
|---|---|
| 高股息 | 一张股票筛选表：搜索、行业筛选、排序、分页；A 股交易时按实时价重算股息率；有财报红旗数据时多一列「红旗」 |
| 自选 | 跨市场（A 股、美股、CME 股指期货、加密货币）自选和各交易所时钟；可以给每只设目标价，实时价穿越目标价时提醒；「数据对比」页列出高股息表和红旗索引两次更新之间的变化；可导出盘前简报（Markdown） |
| 研究卡片 | 按 Markdown 写的研究笔记，附 K 线图和财报红旗明细 |
| 宏观日历 | 宏观仪表盘、宏观事件日历和交易周历（A 股、美股、CME 期货的开收盘和节假日） |
| 电话会 | 业绩电话会文字稿和总结，总结里的引用可以跳回文字稿对应的位置 |

任一标的都能「联查」，在高股息、红旗、研究、电话会之间切换。

**本插件不提供任何投资建议。** 它只显示你放进数据目录的文件，不判断买卖，也不调用任何交易接口。插件里的示例数据（`fixtures/`）全部是虚构公司，数字由 `scripts/make-fixtures.mjs` 随机生成。

### 安装

需要 Orca 1.4.291 或更新版本。

```sh
git clone <本仓库地址> guanchao-workbench
orca plugin install ./guanchao-workbench
```

或者在开发时直接加载文件夹：`orca plugin dev load ./guanchao-workbench`。插件会申请这些权限：设置、插件自己的存储、系统通知、插件自己的 secrets（只用来保存 Alpaca key）。

### 数据放在哪

在 设置 → 插件 → 观潮投研工作台 →「数据根目录」里填一个目录，默认 `~/guanchao-data`。目录下按子目录放数据：

```
hidiv/     高股息筛选表（CSV，可附 JSON 元数据）
research/  研究卡片索引和 Markdown 卡片
macro/     宏观日历和宏观仪表盘
calls/     电话会索引、文字稿、总结
bars/      K 线
redflags/  财报红旗
```

每类文件的字段和示例见 [docs/data-format.md](docs/data-format.md)。想先看效果，把数据根目录设成本仓库的 `fixtures/` 即可。插件只读这些文件，从不写它们；文件变了会自动重读。

### 联网

插件只在后台进程里联网，只读不写，请求里只带代码：

- 交易日历：深交所、Nasdaq（每个北京日最多一次，缓存在插件存储里）。
- 实时价：A 股和美股用腾讯（美股延迟约 15 分钟），期货用新浪，加密货币用 Kraken。只在面板可见且该市场交易时请求，失败时退避。
- 美股实时价也可以用你自己的 Alpaca 免费 key（IEX 单一交易所的最新成交）：在「自选 → 数据源」里粘贴 Key ID 和 Secret。key 只存在插件的 secrets 里（系统钥匙串），不进存储、设置和日志。
- 公司标志：Financial Modeling Prep 的公开图片，按代码取，缓存在插件存储里；取不到时显示首字。
- 设置「面板关着时继续盯价」开着时（默认开），面板关着也会每分钟给设了目标价的自选取一次价，用来发到价提醒。

境外接口走系统代理（`scutil --proxy` 或 `HTTPS_PROXY`）。

### 开发

```sh
npm ci
orca plugin types .        # 写出 .orca/types（TypeScript 类型）
npm test                   # tsc 类型检查 + orca plugin test
orca plugin validate .
orca plugin check .
node scripts/make-fixtures.mjs     # 用固定种子重新生成 fixtures/ 下的全部示例数据
node scripts/checks/no-private.mjs
node scripts/offline-shots.mjs shots/   # 完全离线、用 fixtures 拍每页亮/暗截图（需要 Chrome）
```

`scripts/preview.mjs` 在无头 Chrome 里用真实 worker 渲染面板，`scripts/checks/` 下是配合它的界面检查脚本，用法写在各文件开头。

### 许可证

MIT，见 [LICENSE](LICENSE)。图表库 TradingView Lightweight Charts™ 按 Apache-2.0 打包在 `src/vendor/`，许可证和署名在同目录。

## English

### What it is

An Orca plugin that shows research data files you prepare yourself, read-only, in Orca's right sidebar. Five tabs:

| Tab | What it shows |
|---|---|
| 高股息 (High dividend) | A stock screening table with search, industry filter, sorting and paging; during A-share trading hours the dividend yield is recomputed from the live price; a red-flag column when red-flag data exists |
| 自选 (Watchlist) | A cross-market watchlist (China A-shares, US stocks, CME equity futures, crypto) with exchange clocks; set a target price per item and get an alert when the live price crosses it; a "data changes" page compares the last two versions of the screening table and the red-flag index; export a pre-market brief as Markdown |
| 研究卡片 (Research cards) | Research notes written in Markdown, with a candlestick chart and red-flag details |
| 宏观日历 (Macro) | A macro dashboard, an economic calendar and a trading-week calendar (sessions and holidays for A-shares, US stocks and CME futures) |
| 电话会 (Earnings calls) | Earnings call transcripts and summaries; citations in a summary jump to the cited part of the transcript |

Any instrument can be cross-referenced across the screening table, red flags, research and calls.

**This plugin does not give investment advice.** It only displays the files you put in the data folder; it makes no buy or sell judgement and calls no trading API. The sample data in `fixtures/` uses fictional companies; its numbers are generated at random by `scripts/make-fixtures.mjs`.

### Install

Requires Orca 1.4.291 or later.

```sh
git clone <this repository> guanchao-workbench
orca plugin install ./guanchao-workbench
```

Or, while developing, load the folder directly: `orca plugin dev load ./guanchao-workbench`. The plugin asks for: settings, its own storage, system notifications, and its own secrets (used only for the Alpaca key).

### Where the data goes

Set the data root under Settings → Plugins → 观潮投研工作台 → 数据根目录 (default `~/guanchao-data`). Put each kind of data in its own subfolder: `hidiv/`, `research/`, `macro/`, `calls/`, `bars/`, `redflags/`.

The fields and examples for every file are in [docs/data-format.md](docs/data-format.md) (in Chinese). To try the panel first, point the data root at this repository's `fixtures/`. The plugin only reads these files and never writes them; it reloads a file when it changes.

### Network

Only the plugin's background worker goes online, read-only, sending nothing but security codes:

- Trading calendars from SZSE and Nasdaq (at most once per Beijing day, cached in the plugin's storage).
- Live prices: Tencent for A-shares and US stocks (US about 15 minutes delayed), Sina for futures, Kraken for crypto. Requested only while the panel is visible and that market is trading, with backoff after failures.
- Optionally your own free Alpaca key for US prices (latest IEX trade): paste the key ID and secret under 自选 → 数据源. The key is stored only in the plugin's secrets (the system keychain), never in storage, settings or logs.
- Company logos from Financial Modeling Prep's public images, cached in the plugin's storage; a letter is shown when there is none.
- With the setting 面板关着时继续盯价 on (the default), watchlist items that have a target price are checked once a minute even while the panel is closed, for price alerts.

Overseas sources go through the system proxy (`scutil --proxy` or `HTTPS_PROXY`).

### Development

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

### License

MIT, see [LICENSE](LICENSE). The chart library, TradingView Lightweight Charts™, is bundled under Apache-2.0 in `src/vendor/` with its license and notice.
