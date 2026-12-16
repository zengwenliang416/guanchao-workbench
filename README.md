# 观潮投研工作台

<img src="docs/images/overview-dark.webp" alt="深色主题下的研究卡片：周线 K 线和财报红旗表（虚构数据）" width="440">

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

**本插件不提供任何投资建议。** 它只显示你放进数据目录的文件，不判断买卖，也不调用任何交易接口。插件里的示例数据（`fixtures/`）全部是虚构公司，数字由 `scripts/make-fixtures.mjs` 随机生成。本文的截图都用这份虚构数据或 `examples/` 里的虚构输入拍摄。

### 安装

需要 Orca 1.4.291 或更新版本。

```sh
git clone <本仓库地址> guanchao-workbench
orca plugin install ./guanchao-workbench
```

或者在开发时直接加载文件夹：`orca plugin dev load ./guanchao-workbench`。插件会申请这些权限：设置、插件自己的存储、系统通知、插件自己的 secrets（只用来保存 Alpaca key）。

### 装上之后是什么样子

#### 第一次打开

数据根目录默认是 `~/guanchao-data`。这个目录不存在时，高股息、研究卡片、宏观日历、电话会四页都显示「还没有数据」，写出面板在找的文件路径；标签名旁的小方块表示这一页有情况：没有数据、数据格式不对或数据过期，鼠标悬停可以看到是哪一种。

<img src="docs/images/missing.webp" alt="没有数据目录时的高股息页：还没有数据，并写出 ~/guanchao-data/hidiv/hidiv_latest.csv" width="330">

自选页不依赖数据目录：第一次打开时列着 `NQ=F`、`ES=F`（CME 纳指 100、标普 500 股指期货）和 `BTC-USD`、`ETH-USD` 四项，对应市场在交易时就取实时价。

#### 马上看演示效果

仓库里的 `fixtures/` 就是一份完整的数据根目录（虚构数据）。两种用法，任选一种：

- 在 设置 → 插件 → 观潮投研工作台 →「数据根目录」里填 `fixtures/` 的绝对路径，例如 `~/code/guanchao-workbench/fixtures`（`~` 会展开成主目录；不要填相对路径）。
- 或者复制一份再指过去，之后可以随意改：`cp -R fixtures ~/workbench-demo`（`~/workbench-demo` 事先不存在），然后把数据根目录填成 `~/workbench-demo`。

改完设置面板会立刻重读，不用重启。看到的效果和下面的截图一样，几处差别是数据本身造成的：

- `fixtures/` 里没有 `hidiv/hidiv_latest.json`，所以高股息页不显示阈值标签，数据时间取 CSV 的 `行情日期`。截图是 `scripts/offline-shots.mjs` 另外放了一个 JSON 拍的。
- 示例数据的日期固定在 2026 年 12 月上旬，距今超过 2 个交易日后，各页会标「数据过期」。
- 研究卡片里的「越界示例」和 K 线索引里的 `A_009001.json` 是故意写错的，用来展示面板怎么报错。
- 示例代码是虚构的，联网取实时价时可能取不到。

#### 每一页给你看什么

**高股息**：你的筛选脚本跑出来的结果。上面是通过数、数据时间和这次用的阈值，下面是可搜索、可按行业筛选的表；没通过的行下面列出原因。A 股交易时，股息率按实时价重算，和文件里的值并排。

<img src="docs/images/hidiv.webp" alt="高股息页：通过数、阈值标签、股票表和未通过原因" width="330">

**自选**：跨市场的自选列表和各交易所时钟。每一行是实时价、取价时间和来源；填了目标价就显示「差」，实时价跌到目标价以下时标「实时≤目标」并提醒。

<img src="docs/images/watch.webp" alt="自选页：交易所时钟、期货、加密货币、A 股和美股的实时价与目标价" width="330">

**研究卡片**：你用 Markdown 写的研究笔记，一次看一节；标的有财报红旗数据时，卡片上方列出每一项检查的数值、阈值和状态。

<img src="docs/images/research.webp" alt="研究卡片：财报红旗表和卡片正文" width="330">

**K 线**：研究卡片里的周线、日线图，读 `bars/` 下的文件；最后一根没走完时半透明并标「未完成」。

<img src="docs/images/kline.webp" alt="研究卡片里的周线 K 线和成交量" width="330">

**宏观日历**：宏观仪表盘（每个指标一块：最新值、上期、走势小图、信号标签）、宏观事件日历和交易周历。

<img src="docs/images/macro.webp" alt="宏观仪表盘：PMI、CPI 等指标块和收缩信号标签" width="330">

**电话会**：电话会文字稿和你写的总结；总结里的 `[@HH:MM:SS]` 引用点一下就跳到文字稿对应的位置。

<img src="docs/images/calls.webp" alt="电话会页：来源信息、机器转写提示和总结" width="330">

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

每类文件的字段和示例见 [docs/data-format.md](docs/data-format.md)。插件只读这些文件，从不写它们；文件变了会自动重读（面板可见时每 3 秒检查一次）。

### 自定义你的策略

**面板只负责展示，策略在你自己的数据生成脚本里。** 面板不筛选、不打分、不判断红旗，也不决定什么算「通过」。你用任何语言写脚本，读你自己的行情和财务数据、套你自己的规则，把结果写成 [docs/data-format.md](docs/data-format.md) 里的文件，面板照着显示。下面按标签页列出「想改什么 → 改哪个文件的哪个字段 → 面板怎么显示」。

#### 高股息

| 你想改什么 | 改哪里 | 面板怎么显示 |
|---|---|---|
| 哪些股票进表 | `hidiv/hidiv_latest.csv` 的行 | 一行一只；必需列是 `代码`、`名称`、`通过筛选` |
| 哪些算通过 | CSV 的 `通过筛选` 列（`True`/`False` 或 `1`/`0`） | 「仅通过」只列 True 的行，顶部的数字是 True 的行数 |
| 没通过的原因 | CSV 的 `未通过原因` 列，多条用 `;` 分隔 | 在那一行下面逐条列出，原文照抄 |
| 筛选阈值 | `hidiv/hidiv_latest.json` 的 `thresholds` | 翻译成标签排在顶部；面板不拿它重新筛选 |
| 主表的列和顺序 | JSON 的 `columns` | 按这个顺序排列；写 `红旗` 决定红旗列的位置 |
| 每列的口径 | JSON 的 `definitions` | 鼠标悬停列头时显示 |
| 加一列自己的指标 | CSV 里加一列 | 数字列按大小自动显示成「元」或普通数字，文字列只在详情里显示；`<名称>_<年份>` 的列进详情的分年表 |

`通过筛选` 和 `未通过原因` 完全由你的脚本决定，面板不检查它们和阈值是否一致。

`thresholds` 里面板认识这些键，显示成对应的中文标签：

| 键 | 标签 | 值 |
|---|---|---|
| `dividend_yield_ttm_min` | 股息率TTM ≥ x% | 小数，0.05 表示 5% |
| `min_avg3y_yield` | 近3年平均股息率 ≥ x% | 小数 |
| `consecutive_years_min` | 连续分红 ≥ x 年 | 整数 |
| `payout_ratio_min`、`payout_ratio_max` | 派息率 ≥ x%、≤ x%，两个都有时合成「派息率 x%–y%」 | 小数 |
| `debt_ratio_max` | 资产负债率 ≤ x% | 小数 |
| `fcf_years` | 近 x 年自由现金流 > 0 | 整数 |
| `market_cap_min_yi` | 总市值 ≥ x 亿 | 亿元 |
| `min_fcf_dividend_coverage` | FCF 股息覆盖 ≥ x | 数字 |
| `exclude_st` | 排除 ST / 不排除 ST | `true`/`false` |

不认识的键（或者认识的键配了不合适的值）按 `键：值` 原样显示，所以你可以放任何自己的阈值，例如 `"my_rule": "自己的说明"` 显示成「my_rule：自己的说明」。

示例脚本骨架：[`examples/make-hidiv.example.mjs`](examples/make-hidiv.example.mjs)。它读一张你自己的表（演示用 [`examples/hidiv-input.example.csv`](examples/hidiv-input.example.csv)，公司和数字都是虚构的），按脚本开头 `RULES` 里的规则判断每一行，写出 CSV 和 JSON。`RULES` 里的数值都是占位（`0`、`1`，等于不筛），注释写着「换成你自己的」；脚本不含任何选股方法。

```sh
node examples/make-hidiv.example.mjs examples/hidiv-input.example.csv ~/workbench-demo
# 写好了 …/workbench-demo/hidiv/hidiv_latest.csv 和 hidiv_latest.json：4 行，通过 3 行
```

它会覆盖目标目录里的 `hidiv/hidiv_latest.csv` 和 `hidiv_latest.json`。面板读到的样子（占位阈值翻译成了标签，缺数据的那行列出「缺少股息率TTM」）：

<img src="docs/images/example-hidiv.webp" alt="示例脚本生成的高股息页：占位阈值标签和一行未通过原因" width="330">

#### 研究卡片

- `research/index.json` 是一个数组，每项一张卡：`code`、`name`、`file` 必需，`updated`（`YYYY-MM-DD`）、`one_liner` 可以是 `null`。`file` 相对于 `research/`，可以带子目录，不能是绝对路径或含 `..`。
- 卡片是普通 Markdown：第一个 `#` 是标题，第一个 `##` 之前是导语；每个 `##` 是一节，标题以「结论」「一页结论」「要点」开头的那节排在最前。
- 在句末写 `[事实]`、`[推断]`、`[观点]`、`[待核对]`，面板显示成标签，帮读者分清哪句是有出处的事实、哪句是推断或你的看法、哪句还没核对。可以组合或加注，例如 `[事实+推断]`、`[事实，10-Q]`。
- 标题或段落开头的粗体含「风险」「止损」「证伪」等词时按警示样式显示；最后一段以「来源：」开头时折叠成来源列表。
- 卡片的 `code` 同时用来找 K 线（`bars/index.json` 的 `symbol`）和财报红旗（`redflags/index.json` 的 `symbol`），按文本比较，不分大小写。

#### 财报红旗

每个检查项的名称、数值、阈值和状态都由数据给出，面板只显示。加一项自己的检查：

1. 在 `redflags/<文件>.json` 的 `checks` 数组里加一项：

   ```json
   { "key": "my_check", "name": "你的检查项名称", "value": 0.5, "threshold": "> 换成你自己的", "status": "review", "detail": "为什么这样判断", "periods": ["FY2025"], "source": "数据出处" }
   ```

   `key`、`name`、`status` 必需；`value` 是数字或 `null`（显示「—」）；`threshold` 是文字或数字，原样显示。`status` 取 `ok`（通过）、`flag`（红旗）、`review`（待复核）、`na`（不适用）；别的值显示「未知」，像 `insufficient_data` 这样的显示「数据不足」。
2. 同步改 `flag_count`：文件里的 `flag_count` 显示在卡片的红旗表上，`redflags/index.json` 里同一项的 `flag_count` 显示在高股息表的「红旗」列。面板不会替你数 `status` 为 `flag` 的项。

#### 宏观仪表盘和日历

- 加指标：在 `macro/dashboard_latest.json` 的 `regions.<地区>.tiles` 里加一块。`key`、`group`、`name`、`status` 必需；`value`、`unit`、`period`、`prev`、`series` 等可以是 `null`。`group` 相同的块排在一起，组的顺序按第一次出现的顺序。地区键 `US`、`CN` 显示成美国、中国，其他照原文。
- 信号标签：`signal` 填 `expansion`（扩张）、`contraction`（收缩）、`inverted`（倒挂）、`normal`（正常）之一，`signal_note` 写一句理由，显示在标签旁；收缩和倒挂用警示色。填 `null` 就不显示标签。什么时候算收缩、什么时候算倒挂，由你的脚本判断。
- `status`：`ok` 正常；`stale` 标「数据过期」；`unavailable` 标「暂无数据」并显示 `status_note`。
- 日历：`macro/calendar_latest.json` 的 `events`，每条必需 `time_utc`、`country`、`title`。`importance` 写 1 的事件加粗显示，也进「盘前简报」。

#### 自选和提醒

- 目标价在面板里手填：自选每一行的「目标」输入框，或者在「添加自选」时一起填。自选和目标价存在插件自己的存储里，不在数据目录。
- 「差」= 实时价 ÷ 目标价 − 1，只用新鲜的实时价算；旧价、获取失败、休市时写「暂停」。
- 提醒什么时候触发：实时价从目标价以上跌到目标价或以下时提醒一次（「跌到目标价以下」），之后回到目标价以上再提醒一次（「回到目标价以上」）。延迟价（例如没有 Alpaca key 时的美股腾讯价）、停滞、旧价、获取失败都不触发；刚加进来时第一次看到的价格只记状态，不触发。
- 提醒显示在面板的提醒条和 Orca 状态栏的「观潮」项里；设置「系统通知」开着时（默认开），另发一条系统通知，只写标的名和提醒类型。
- 后台盯价：设置「面板关着时继续盯价」开着时（默认开），面板关着也每 60 秒给设了目标价的自选取一次价，只在该市场交易时取，失败退避；关掉后面板关着时不取价。

### 接入 BTC 和其他加密货币

#### 现在的实时价从哪里来

| 项目 | 现在的实际行为 |
|---|---|
| 来源 | Kraken 公开行情接口 `https://api.kraken.com/0/public/Ticker?pair=…`，取最新成交价（`c[0]`） |
| 品种 | 只有 BTC/USD 和 ETH/USD（`src/market/quotes.ts` 的 `KRAKEN_PAIRS`） |
| 代码写法 | `BTC`、`BTCUSD`、`BTC-USD`、`ETH`、`ETHUSD`、`ETH-USD`，不分大小写；`XBT` 不认 |
| USDT 计价 | `BTC-USDT`、`ETH-USDT` 不取价：来源只有美元价，面板不拿美元价顶替 USDT 价，显示「免费来源里没有这个代码」 |
| key | 不需要。请求里只有交易对代码 |
| 网络 | 走系统代理（`HTTPS_PROXY`/`ALL_PROXY`，否则 macOS 系统代理），超时 8 秒 |
| 频率 | 面板可见时按设置「实时价刷新间隔」取价（默认 15 秒，最少 10 秒）；所有加密代码合成一次请求；比间隔新的价直接用缓存 |
| 失败 | 退避：间隔 × 2^连续失败次数，最长 5 分钟；服务器给了 Retry-After 且更长时按它；失败期间显示旧价或「获取失败」 |
| 时间 | Kraken 不给成交时间，面板显示「抓取」时间；所以无法判断来源是否停滞 |
| 交易时间 | 加密货币按全天交易，不看日历、不休市（数据文件的「过期」判断仍按周一到周五计） |
| 提醒 | Kraken 价算实时价，参与到价提醒和后台盯价 |

加密货币的报价来源目前是写在代码里的，没有设置项可以换。

#### 在自选里加 BTC、ETH

1. 打开「自选」页。新装的插件已经列着 `BTC-USD` 和 `ETH-USD`；删过的话在页面最下面的「添加自选」重新加。
2. 「添加自选」里市场选「加密货币」，代码填 `BTC-USD`（或 `ETH-USD`），目标价可空，点「添加」。
3. 新的一行出现在列表里，几秒内显示 Kraken 的价格和抓取时间。想要到价提醒，在这一行的「目标」里填价格。

来源里没有的代码也能加进去，只是那一行显示「免费来源里没有这个代码」，比如下图的 `SOL-USD` 和 `ETH-USDT`：

<img src="docs/images/watch-crypto.webp" alt="自选页：BTC-USD 和 ETH-USD 有 Kraken 价格，SOL-USD 和 ETH-USDT 显示免费来源里没有这个代码" width="330">

#### 加密货币的 K 线

K 线**只从数据文件读**，面板不会联网取 K 线。K 线目前只显示在研究卡片里，所以要看 BTC 的 K 线需要两样东西：

1. `bars/index.json` 里有一项 `symbol` 是 `BTC-USD`、`market` 是 `CRYPTO`，以及它指向的 K 线文件。格式见 [docs/data-format.md](docs/data-format.md#k-线bars)：`weekly` 和 `daily` 两组列式数组 `t`、`o`、`h`、`l`、`c`、`v`，`t` 是 `YYYY-MM-DD`、从早到晚，`last_partial` 为 `true` 时最后一根标「未完成」。
2. `research/index.json` 里有一张 `code` 为 `BTC-USD` 的卡片（内容随你写）。

示例脚本 [`examples/make-crypto-bars.example.mjs`](examples/make-crypto-bars.example.mjs) 用 Kraken 的公开 K 线接口 `https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440`（日线；周线 `interval=10080`）生成第 1 步的文件。它不带任何 key，请求里只有交易对和周期；应答每根是 `[开盘时间秒, 开, 高, 低, 收, 均价, 成交量, 笔数]`，脚本把它映射成面板的格式，最后一根标成未完成，并在 `bars/index.json` 里加上（或替换）这一项，其余条目保留。

```sh
node examples/make-crypto-bars.example.mjs ~/workbench-demo --pair XBTUSD --symbol BTC-USD --name 比特币
# 需要代理时（Node 24 起）：NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://127.0.0.1:<端口> node examples/make-crypto-bars.example.mjs …
# 不联网、改读事先存好的接口应答 <目录>/1440.json 和 <目录>/10080.json：加 --from-dir <目录>
```

然后在 `~/workbench-demo/research/index.json` 里加一张卡：

```json
{ "code": "BTC-USD", "name": "比特币", "updated": "2026-12-09", "one_liner": null, "file": "BTC-USD.md" }
```

并新建 `~/workbench-demo/research/BTC-USD.md`（随便写一个 `#` 标题即可）。研究卡片里选这张卡，就能看到 K 线（下图用合成的 K 线数据拍摄）：

<img src="docs/images/kline-crypto.webp" alt="BTC-USD 研究卡片里的周线 K 线，来源 Kraken OHLC（合成数据）" width="330">

换别的交易所时只改脚本里的 `fetchOhlc`（地址和周期参数）和 `toSeries`（字段位置）。

#### 来源里没有的币

面板显示「免费来源里没有这个代码」时，可以：

1. **换代码写法**。现在只认 BTC、ETH 对美元，写成 `BTC-USD` / `ETH-USD` 这类；`XBT`、`BTC-USDT`、`BTC/USD` 都取不到（`/` 在添加时就会被拒绝）。
2. **给 Kraken 加一个币**（最小改动）。Kraken 有这个币的美元交易对时，只要在 `src/market/quotes.ts` 的 `KRAKEN_PAIRS` 里加一项：`pair` 是请求用的交易对，`key` 是应答 `result` 里的键（两者可能不同，例如 BTC 是 `XBTUSD` 和 `XXBTZUSD`；可以先请求一次 `https://api.kraken.com/0/public/Ticker?pair=<交易对>` 看应答）。

   ```ts
   export const KRAKEN_PAIRS: Record<string, { pair: string; key: string }> = {
     BTC: { pair: 'XBTUSD', key: 'XXBTZUSD' },
     ETH: { pair: 'ETHUSD', key: 'XETHZUSD' },
     SOL: { pair: 'SOLUSD', key: 'SOLUSD' }
   }
   ```

   改完 `SOL`、`SOL-USD`、`SOLUSD` 都会取 Kraken 的 SOL/USD。顺手改掉同一文件 `quoteSpec` 里「来源只有 BTC、ETH 对美元」这句，和 `src/panel/datasource.ts`「数据源」列表里的「Kraken BTC/USD、ETH/USD」；想显示中文名，在 `src/watch/model.ts` 的 `LOCAL_NAMES` 加 `'CRYPTO:SOL'`。
3. **接一个新来源**。所有来源集中在 `src/market/sources.ts`，但取价还要改 `quotes.ts` 和 `service.ts`：

   | 文件 | 改什么 |
   |---|---|
   | `src/market/sources.ts` | `SourceId` 加一个 id；`SOURCES` 加一项（`label`、`host`、`route`、`headers`、`timeoutMs`）；`DELAY` 写明实时还是延迟几分钟；`urls` 加拼地址的函数，只把代码拼进去 |
   | `src/market/quotes.ts` | `sourceCode` 的 `CRYPTO` 分支把显示代码换成来源的代码，认不出时返回 `null`；写一个 `parse…` 函数，返回 `{ prices, dropped }`；在 `PARSERS` 里登记；把 `SOURCE_OF.CRYPTO` 指向新来源；改 `quoteSpec` 的说明文字 |
   | `src/market/service.ts` | `QuoteService` 的 `fetch` 里按 id 选地址的那一行，加上新来源 |
   | 测试 | 在 `src/market/market.test.ts` 加解析测试；替换 Kraken 时，`src/worker.test.ts` 里断言请求 `api.kraken.com` 的两行也要改 |

   要遵守的约束：
   - **请求里只带代码**：不带账号、机器信息或任何 key；`headers` 只放通用的 `user-agent`、`accept`。需要 key 的来源要像 Alpaca 那样存进插件 secrets，那是另一回事。
   - **境外地址走系统代理**：`route: 'system-proxy'`；`direct` 只用于中国大陆的地址。
   - **失败退避**：不用自己写。解析函数遇到格式不对就 `throw new ParseError(…)`，HTTP 错误、超时、解析失败都会由 `QuoteService` 统一退避（最长 5 分钟）并显示「获取失败」。
   - **在入口检查数据**：价格不是正的有限数就丢弃（`dropped++`）；来源给成交时间就转成 ISO 时间，不给就填 `null`，面板显示抓取时间。

   最小示例（假想的来源 `api.example.com`，应答 `{ data: [{ symbol: 'BTCUSDT', price: '…', time: <毫秒> }] }`，换成你要接的接口）：

   ```ts
   // sources.ts
   export type SourceId = 'szse' | 'nasdaq' | 'tencent' | 'sina' | 'kraken' | 'fmp' | 'alpaca' | 'mycrypto'
   // SOURCES 里加：
   mycrypto: { id: 'mycrypto', label: '我的加密来源', host: 'api.example.com', route: 'system-proxy', headers: { 'user-agent': UA, accept: 'application/json' }, timeoutMs: 8000 },
   // DELAY 的类型和内容里加 'mycrypto'：
   mycrypto: { kind: 'realtime' },
   // urls 里加：
   mycrypto: (codes: readonly string[]) => `https://${SOURCES.mycrypto.host}/v1/ticker?symbols=${encodeURIComponent(codes.join(','))}`,

   // quotes.ts：sourceCode 的 CRYPTO 分支
   case 'CRYPTO':
     return /^[A-Z0-9]{2,10}-?USDT?$/.test(s) ? s.replace('-', '') : null
   // SOURCE_OF
   CRYPTO: { source: 'mycrypto', delay: DELAY.mycrypto }
   // 解析函数，并在 PARSERS 里加 mycrypto: parseMyCrypto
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

   // service.ts：QuoteService.fetch 里
   const url = id === 'tencent' ? urls.tencent(codes) : id === 'sina' ? urls.sina(codes) : id === 'alpaca' ? urls.alpaca(codes) : id === 'mycrypto' ? urls.mycrypto(codes) : urls.kraken(codes)
   ```

   `SOURCE_OF` 是「一个市场一个来源」。上面的写法是把加密货币整体换到新来源；要两个来源并存（比如 USD 走 Kraken、USDT 走新来源），得像美股的 Alpaca 那样在 `QuoteService` 的 `market()` 里按代码拆成两个 `Plan` 再合并结果，改动会大一些。新来源也记得写进本文的「联网」一节。

### 联网

插件只在后台进程里联网，只读不写，请求里只带代码：

- 交易日历：深交所、Nasdaq（每个北京日最多一次，缓存在插件存储里）。
- 实时价：A 股和美股用腾讯（美股延迟约 15 分钟），期货用新浪，加密货币用 Kraken。只在面板可见且该市场交易时请求，失败时退避。
- 美股实时价也可以用你自己的 Alpaca 免费 key（IEX 单一交易所的最新成交）：在「自选 → 数据源」里粘贴 Key ID 和 Secret。key 只存在插件的 secrets 里（系统钥匙串），不进存储、设置和日志。
- 公司标志：Financial Modeling Prep 的公开图片，按代码取，缓存在插件存储里；取不到时显示首字。
- 设置「面板关着时继续盯价」开着时（默认开），面板关着也会每分钟给设了目标价的自选取一次价，用来发到价提醒。

境外接口走系统代理（`scutil --proxy` 或 `HTTPS_PROXY`）。K 线和其他数据文件都不联网，只读数据目录。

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

本文的截图用 `node scripts/offline-shots.mjs <目录> --width 440 --height 900 --only <名字>` 拍摄，再转成 webp 放进 `docs/images/`。示例脚本生成的那几张加 `--root <数据根目录>`，拍按上面步骤生成好的目录（`kline-crypto` 只在 `--only` 点名时才拍，需要该目录里有 `BTC-USD` 的卡片和 K 线）。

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

**This plugin does not give investment advice.** It only displays the files you put in the data folder; it makes no buy or sell judgement and calls no trading API. The sample data in `fixtures/` uses fictional companies; its numbers are generated at random by `scripts/make-fixtures.mjs`. Every screenshot in this README is taken from that fictional data or from the fictional input in `examples/`. The panel's interface is in Chinese; the labels quoted below are what you will see on screen.

### Install

Requires Orca 1.4.291 or later.

```sh
git clone <this repository> guanchao-workbench
orca plugin install ./guanchao-workbench
```

Or, while developing, load the folder directly: `orca plugin dev load ./guanchao-workbench`. The plugin asks for: settings, its own storage, system notifications, and its own secrets (used only for the Alpaca key).

### What you see after installing

#### First open

The data root defaults to `~/guanchao-data`. While that folder does not exist, the 高股息, 研究卡片, 宏观日历 and 电话会 tabs show 还没有数据 ("no data yet") with the path of the file the panel is looking for; the small square next to a tab name marks a tab that needs attention (no data, a malformed file or stale data; hover over it to see which).

<img src="docs/images/missing.webp" alt="The high-dividend tab without a data folder: no data yet, looking for ~/guanchao-data/hidiv/hidiv_latest.csv" width="330">

The watchlist does not need the data folder: on first open it lists `NQ=F` and `ES=F` (CME Nasdaq-100 and S&P 500 futures) and `BTC-USD` and `ETH-USD`, and fetches live prices while each market is trading.

#### See the demo right away

`fixtures/` in this repository is a complete data root of fictional data. Either:

- Set Settings → Plugins → 观潮投研工作台 → 数据根目录 to the absolute path of `fixtures/`, e.g. `~/code/guanchao-workbench/fixtures` (`~` expands to your home folder; do not use a relative path), or
- copy it and point the setting at the copy, which you can then edit freely: `cp -R fixtures ~/workbench-demo` (with `~/workbench-demo` not existing yet), then set the data root to `~/workbench-demo`.

The panel rereads as soon as the setting changes; no restart. What you see matches the screenshots below, with a few differences that come from the data itself:

- `fixtures/` has no `hidiv/hidiv_latest.json`, so the 高股息 tab shows no threshold labels and takes its data time from the CSV's `行情日期`. The screenshot was taken with a JSON that `scripts/offline-shots.mjs` adds.
- The sample data is dated early December 2026; once that is more than 2 trading days ago, the tabs are marked 数据过期 (stale).
- The 越界示例 research card and `A_009001.json` in the bars index are wrong on purpose, to show how the panel reports errors.
- The sample codes are fictional, so live prices may not be found for them.

#### What each tab shows you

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

### Where the data goes

Set the data root under Settings → Plugins → 观潮投研工作台 → 数据根目录 (default `~/guanchao-data`). Put each kind of data in its own subfolder: `hidiv/`, `research/`, `macro/`, `calls/`, `bars/`, `redflags/`.

The fields and examples for every file are in [docs/data-format.md](docs/data-format.md) (in Chinese). The plugin only reads these files and never writes them; it reloads a file when it changes (checked every 3 seconds while the panel is visible).

### Customising your strategy

**The panel only displays; your strategy lives in your own data-generating scripts.** The panel does not screen, score, judge red flags or decide what "passes". Write a script in any language that reads your own market and financial data, applies your own rules and writes the files described in [docs/data-format.md](docs/data-format.md); the panel shows what they say. Below, tab by tab: what you want to change → which field of which file → what the panel shows.

#### 高股息 (High dividend)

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

#### 研究卡片 (Research cards)

- `research/index.json` is an array, one item per card: `code`, `name` and `file` are required; `updated` (`YYYY-MM-DD`) and `one_liner` may be `null`. `file` is relative to `research/`, may include subfolders, and may not be absolute or contain `..`.
- A card is plain Markdown: the first `#` is the title, everything before the first `##` is the lead; each `##` is a section, and a section whose title starts with 结论, 一页结论 or 要点 (conclusion, key points) comes first.
- Write `[事实]` (fact), `[推断]` (inference), `[观点]` (opinion) or `[待核对]` (to be checked) at the end of a sentence and the panel shows it as a tag, so a reader can tell sourced facts from inferences, your views and unchecked claims. They can be combined or annotated, e.g. `[事实+推断]`, `[事实，10-Q]`.
- A heading or a paragraph starting in bold with 风险 (risk), 止损 (stop-loss) or 证伪 (falsified) is shown in a warning style; a last paragraph starting with 来源： (sources) folds into a source list.
- The card's `code` is also how its K-line (`symbol` in `bars/index.json`) and red flags (`symbol` in `redflags/index.json`) are found: compared as text, ignoring case.

#### Red flags

Every check's name, value, threshold and status come from the data; the panel only displays them. To add a check of your own:

1. Add an item to the `checks` array of `redflags/<file>.json`:

   ```json
   { "key": "my_check", "name": "your check", "value": 0.5, "threshold": "> your own", "status": "review", "detail": "why", "periods": ["FY2025"], "source": "where from" }
   ```

   `key`, `name` and `status` are required; `value` is a number or `null` (shown as —); `threshold` is text or a number, shown as is. `status` is `ok` (通过, passed), `flag` (红旗, red flag), `review` (待复核, to review) or `na` (不适用, not applicable); any other value reads 未知 (unknown), and values like `insufficient_data` read 数据不足 (insufficient data).
2. Update `flag_count` yourself: the file's `flag_count` is shown on the card's red-flag table, and the same item's `flag_count` in `redflags/index.json` is shown in the 红旗 column of the high-dividend table. The panel does not count the `flag` checks for you.

#### Macro dashboard and calendar

- To add an indicator, add a tile to `regions.<region>.tiles` in `macro/dashboard_latest.json`. `key`, `group`, `name` and `status` are required; `value`, `unit`, `period`, `prev`, `series` and the rest may be `null`. Tiles with the same `group` are shown together, groups in the order they first appear. Region keys `US` and `CN` are shown as 美国 and 中国, others as written.
- Signal label: set `signal` to `expansion` (扩张), `contraction` (收缩), `inverted` (倒挂) or `normal` (正常), and `signal_note` to a one-line reason shown beside it; contraction and inverted use the warning colour. `null` shows no label. When something counts as contraction or inversion is your script's call.
- `status`: `ok`; `stale` is marked 数据过期 (stale); `unavailable` is marked 暂无数据 (no data) with `status_note`.
- Calendar: `events` in `macro/calendar_latest.json`, each with `time_utc`, `country` and `title`. Events with `importance` 1 are bold and go into the pre-market brief.

#### Watchlist and alerts

- Target prices are typed in the panel: the 目标 (target) box on each watchlist row, or when adding an item. The watchlist and its targets live in the plugin's own storage, not in the data folder.
- 差 (gap) = live price ÷ target − 1, computed only from fresh live prices; it reads 暂停 (paused) on old prices, failed fetches and closed markets.
- When an alert fires: once when the live price goes from above the target to at or below it (跌到目标价以下), and once more when it goes back above (回到目标价以上). Delayed prices (such as Tencent's US prices without an Alpaca key), stalled, old and failed quotes never alert, and the first price seen after adding an item only sets the state.
- Alerts show in the panel's alert bar and in the 观潮 item of Orca's status bar; with the setting 系统通知 (system notification) on (the default), a system notification is also sent, naming only the instrument and the kind of alert.
- Watching while hidden: with the setting 面板关着时继续盯价 on (the default), watchlist items with a target are fetched once every 60 seconds even while the panel is closed, only while their market is trading, with backoff after failures; turn it off and nothing is fetched while the panel is closed.

### Adding BTC and other crypto

#### Where crypto prices come from today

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

#### Adding BTC and ETH to the watchlist

1. Open the 自选 tab. A new install already lists `BTC-USD` and `ETH-USD`; if you removed them, add them again under 添加自选 (add to watchlist) at the bottom of the page.
2. In 添加自选, pick 加密货币 (crypto) as the market, type `BTC-USD` (or `ETH-USD`) as the code, optionally a target price, and press 添加 (add).
3. The new row appears and shows Kraken's price and fetch time within seconds. For price alerts, type a price into the row's 目标 box.

A code the source does not have can still be added; its row just reads 免费来源里没有这个代码, like `SOL-USD` and `ETH-USDT` below:

<img src="docs/images/watch-crypto.webp" alt="Watchlist: BTC-USD and ETH-USD with Kraken prices; SOL-USD and ETH-USDT not in the free sources" width="330">

#### Crypto K-lines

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

#### A coin the source does not have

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

### Network

Only the plugin's background worker goes online, read-only, sending nothing but security codes:

- Trading calendars from SZSE and Nasdaq (at most once per Beijing day, cached in the plugin's storage).
- Live prices: Tencent for A-shares and US stocks (US about 15 minutes delayed), Sina for futures, Kraken for crypto. Requested only while the panel is visible and that market is trading, with backoff after failures.
- Optionally your own free Alpaca key for US prices (latest IEX trade): paste the key ID and secret under 自选 → 数据源. The key is stored only in the plugin's secrets (the system keychain), never in storage, settings or logs.
- Company logos from Financial Modeling Prep's public images, cached in the plugin's storage; a letter is shown when there is none.
- With the setting 面板关着时继续盯价 on (the default), watchlist items that have a target price are checked once a minute even while the panel is closed, for price alerts.

Overseas sources go through the system proxy (`scutil --proxy` or `HTTPS_PROXY`). K-lines and every other data file come from the data folder only, never from the network.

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

The screenshots in this README are taken with `node scripts/offline-shots.mjs <dir> --width 440 --height 900 --only <names>` and converted to webp in `docs/images/`. The ones of the example scripts' output add `--root <data root>` pointing at a folder built with the steps above (`kline-crypto` runs only when `--only` names it, and needs a `BTC-USD` card and bars in that folder).

### License

MIT, see [LICENSE](LICENSE). The chart library, TradingView Lightweight Charts™, is bundled under Apache-2.0 in `src/vendor/` with its license and notice.
