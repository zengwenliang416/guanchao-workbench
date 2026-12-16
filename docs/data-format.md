# 数据格式

面板只读一个「数据根目录」下的文件，从不写它。目录在 设置 → 插件 → 观潮投研工作台 →「数据根目录」里填，默认 `~/guanchao-data`。每类数据放在自己的子目录里，哪个子目录不存在，对应的页面就显示「还没有数据」，其余页面照常工作。

本仓库的 `fixtures/` 就是一份完整的合成数据根目录（虚构公司，数字全部由 `scripts/make-fixtures.mjs` 用固定种子随机生成），可以直接把数据根目录设成它看效果，也可以照着它生成自己的数据。

```
<数据根目录>/
  hidiv/hidiv_latest.csv     高股息筛选表（必需）
  hidiv/hidiv_latest.json    高股息元数据（可选）
  research/index.json        研究卡片索引，及它列出的 .md
  macro/calendar_latest.json 宏观日历
  macro/dashboard_latest.json 宏观仪表盘
  calls/index.json           电话会索引，及它列出的 .md、同名 .json、总结 .md
  bars/index.json            K 线索引，及它列出的 .json
  redflags/index.json        财报红旗索引，及它列出的 .json
```

## 通用约定

- 文本一律 UTF-8；CSV 可以带 BOM。
- 时间（`as_of`、`time_utc`、`run_at` 等）写 ISO 8601，带时区，例如 `2026-12-08T16:00:00+08:00` 或 `2026-12-09T01:30:00Z`。
- `market` 只认 `A`（A 股）、`US`（美股）、`FUT`（期货）、`CRYPTO`（加密货币）。其他值照原文显示，标「未知」。
- 代码按文本比较，去掉首尾空格、不分大小写；A 股代码保留前导零（`009001` 不能写成 `9001`）。
- 索引里的 `file` 是相对于该子目录的路径，可以带子目录；不能是绝对路径、不能含 `..`，经符号链接指到子目录以外的也会被拒绝。
- 每个文件读入时整份校验一次。格式不对时只有用到它的那一页显示中文错误，写明文件和字段。
- 数据时间距今超过 2 个交易日，页面标「数据过期」（电话会除外）。
- 文件变了（修改时间或大小变化）面板会自动重读，不用重启。

## 高股息：`hidiv/hidiv_latest.csv`

一行一只股票。必需的列：`代码`、`名称`、`通过筛选`（`True`/`False` 或 `1`/`0`）。其余列都可以有也可以没有，面板按列名认识这些：

| 列 | 含义 | 显示 |
|---|---|---|
| `行业` | 行业名 | 行业筛选 |
| `收盘价` | 元 | 数字 |
| `行情日期` | `YYYY-MM-DD` | 没有 JSON 时作为数据时间 |
| `股息率TTM`、`近3年平均股息率`、`派息率`、`资产负债率` | 小数（0.05 表示 5%） | 百分比 |
| `TTM每股现金分红` | 元 | 数字；实时价下用它算实时股息率 |
| `TTM分红明细` | 用 `;` 分隔的多条文字 | 详情里按条列出 |
| `连续分红年数` | 整数 | 数字 |
| `最近会计年度` | 文本 | 没有 JSON 时作为财年 |
| `最近年度现金分红总额`、`最近年度归母净利润` | 元 | 亿元 |
| `总市值_亿` | 亿元 | 亿元 |
| `<名称>_<年份>`，如 `自由现金流_2025` | 元 | 详情里的分年表；`自由现金流_*` 也进主表 |
| `资产负债率豁免(金融业)` | 布尔 | 负债率旁标「豁免」 |
| `未通过原因` | 用 `;` 分隔 | 未通过的行下方列出 |
| `来源_<项目>` | 文本 | 详情里的「数据来源」 |

不认识的数字列按数值大小自动当作「元」或普通数字，文字列只在详情里显示。

```csv
代码,名称,行业,股息率TTM,近3年平均股息率,总市值_亿,通过筛选,未通过原因
009002,示例制药,化学制药,0.10516234,0.077314858,237.34323,True,
900001,示例能源,电力,0.03079965,0.038230677,724.39947,False,股息率TTM<5.5%; 近3年平均股息率<5%
```

### `hidiv/hidiv_latest.json`（可选）

```json
{
  "run_at": "2026-12-08T18:00:00+08:00",
  "quote_time": "2026-12-08T15:00:00+08:00",
  "fiscal_year": 2025,
  "total": 5,
  "passed": 2,
  "thresholds": { "dividend_yield_ttm_min": 0.055, "payout_ratio_min": 0.25, "payout_ratio_max": 0.85 },
  "columns": ["名称", "代码", "股息率TTM", "红旗"],
  "definitions": { "股息率TTM": "近 12 个月每股现金分红 ÷ 收盘价", "自由现金流_<年>": "经营现金流 − 资本开支" }
}
```

- `run_at` 是数据时间；没有时用 `quote_time`，再没有就用 CSV 里最常见的 `行情日期`。
- `total`、`passed` 和 CSV 数出来的不一致时，面板按 CSV 显示并提示。
- `thresholds` 是生成这份数据时用的筛选阈值，面板只负责翻译成标签，不参与筛选。认识的键：`dividend_yield_ttm_min`、`min_avg3y_yield`、`consecutive_years_min`、`payout_ratio_min`、`payout_ratio_max`、`debt_ratio_max`、`fcf_years`、`market_cap_min_yi`、`min_fcf_dividend_coverage`、`exclude_st`；不认识的键按 `键：值` 原样显示。
- `columns` 决定主表的列序；列出 `红旗` 时，财报红旗列放在那个位置，否则放最后。
- `definitions` 是每列的口径，鼠标悬停列头可见；分年的列用 `_<年>` 模板。

## 研究卡片：`research/index.json`

```json
[
  { "code": "900001", "name": "示例能源", "updated": "2026-12-08", "one_liner": "一句话摘要", "file": "900001.md" },
  { "code": "009001", "name": "示例电器", "updated": "2026-12-05", "one_liner": null, "file": "cards/009001.md" }
]
```

- `code`、`name`、`file` 必需；`updated`、`one_liner` 可以是 null。最新的 `updated` 是这一页的数据时间。
- 六位数字的 `code` 算 A 股，字母代码算美股；K 线和财报红旗按 `code` 去找。

卡片是 Markdown，面板按这些约定排版：

- 第一个 `#` 是标题；第一个 `##` 之前的内容是导语。
- 每个 `##` 是一节，阅读时一次显示一节；标题以「结论」「一页结论」「要点」开头的那节排在最前。
- 标题或段落开头的粗体含「风险」「止损」「证伪」等词时，按警示样式显示。
- `[事实]`、`[推断]`、`[观点]`、`[待核对]`（也可以写成 `[事实+推断]`、`[事实，10-Q]`）显示为标签。
- 最后一段以「来源：」开头时，折叠成来源列表。
- 原始 HTML 按文字显示；图片只显示说明文字；链接只显示地址，不跳转。

## 宏观日历：`macro/calendar_latest.json`

```json
{
  "as_of": "2026-12-08T16:00:00+08:00",
  "events": [
    { "time_utc": "2026-12-10T13:30:00Z", "country": "美国", "title": "11月 CPI 月率", "importance": 1, "forecast": "0.3%", "previous": "0.2%", "actual": null, "source": "示例数据" }
  ]
}
```

`time_utc`、`country`、`title` 必需。`importance` 是 0–10 的整数，1 最重要（加粗显示，也进「盘前简报」）。`forecast`、`previous`、`actual` 可以是文本、数字或 null。

## 宏观仪表盘：`macro/dashboard_latest.json`

```json
{
  "as_of": "2026-12-08T16:00:00+08:00",
  "regions": {
    "US": { "tiles": [
      {
        "key": "growth_pmi", "group": "增长", "name": "制造业 PMI",
        "value": 48.7, "unit": "", "period": "2026-11", "prev": 49.1, "prev_period": "2026-10",
        "trend": "down", "signal": "contraction", "signal_note": "连续 3 个月 < 50",
        "series": { "t": ["2026-09", "2026-10", "2026-11"], "v": [49.5, 49.1, 48.7] },
        "source": "示例数据", "status": "ok", "status_note": null,
        "extra": { "10Y": 4.5 }
      }
    ] },
    "CN": { "tiles": [] }
  }
}
```

- `regions` 的键是地区，`US`、`CN` 显示为美国、中国，其他照原文显示。
- 每个 tile 必需 `key`、`group`、`name`、`status`；其余可以是 null。
- `trend`：`up`、`down`、`flat`。`signal`：`expansion`、`contraction`、`inverted`、`normal`，或 null（不上信号色）。`status`：`ok`、`stale`（标「数据过期」）、`unavailable`（标「暂无数据」和 `status_note`）。
- `series` 最多 36 个点，`t` 和 `v` 一样长，`v` 里的 null 是断点。
- 组的顺序按数据里第一次出现的顺序。

## 电话会：`calls/`

`calls/index.json`：

```json
[
  { "ticker": "QOVR", "period": "FY27Q3", "call_date": "2026-11-17", "file": "QOVR_FY27Q3.md", "generated_at": "2026-12-09T00:38:49-05:00", "summary_file": "QOVR_FY27Q3.summary.md" }
]
```

每场电话会三个文件，`file` 只写 `.md`，面板找同名 `.json`：

- `QOVR_FY27Q3.json`：文字稿正文，必需。

  ```json
  {
    "ticker": "QOVR", "period": "FY27Q3", "call_date": "2026-11-17",
    "source_url": "https://example.com/calls/qovr-fy27q3", "duration_sec": 30.0,
    "model": "转写模型名", "generated_at": "2026-12-09T00:38:49-05:00",
    "source_type": "third_party", "source_label": "示例直播转播",
    "segments": [
      { "start": 0.0, "end": 3.2, "text": "All lines have been placed on mute.", "section": "operator" },
      { "start": 4.0, "end": 9.0, "text": "Good afternoon and welcome.", "section": "prepared" },
      { "start": 10.0, "end": 14.0, "text": "First question.", "section": "qa" }
    ]
  }
  ```

  `section` 为 `operator`、`prepared`（公司发言）、`qa`（问答）；其他值只在「全部」里显示并标「未知」。`source_type` 为 `official` 或 `third_party`。
- `QOVR_FY27Q3.md`：给人读的副本，可选。面板只读其中 `## ` 之前的 `- 标签：值` 行，补充 json 里没有的信息；json 没有 `source_type` 时，按 `- 来源：第三方转播…` 或 `- 来源：公司官方回放…` 判断。
- `QOVR_FY27Q3.summary.md`：总结，可选，由索引的 `summary_file` 指出。标准 Markdown，排版规则同研究卡片。在要点后写 `[@HH:MM:SS]` 引用文字稿：点击后跳到 `start` 不晚于这个时间的最后一段；超出 `duration_sec` 的引用标「引用失效」。

## K 线：`bars/`

加密货币例外：数据目录里没有某个币的文件时，插件从 Kraken 公开行情取它的日线和周线（见 README「加密货币的 K 线」）；有文件时用文件。其他市场只读这里的文件。

`bars/index.json`：

```json
{ "as_of": "2026-12-09T15:00:00+08:00", "items": [ { "symbol": "900001", "name": "示例能源", "market": "A", "file": "A_900001.json" } ] }
```

每个文件：

```json
{
  "symbol": "900001", "name": "示例能源", "market": "A", "source": "示例数据", "as_of": "2026-12-09T15:00:00+08:00",
  "weekly": { "last_partial": true, "t": ["2026-11-27", "2026-12-04"], "o": [30.1, 30.4], "h": [30.9, 31.0], "l": [29.8, 30.2], "c": [30.4, 30.8], "v": [1200000, 980000] },
  "daily":  { "last_partial": false, "t": [], "o": [], "h": [], "l": [], "c": [], "v": [] }
}
```

- `symbol` 要和索引里列的一致。
- 每个数组和 `t` 一样长；`t` 是 `YYYY-MM-DD`，从早到晚、不重复；价格大于 0；最高价不低于开、收、低；最低价不高于开、收；成交量不为负。
- `last_partial` 为 true 时最后一根半透明，标「未完成」。

## 财报红旗：`redflags/`

`redflags/index.json`：

```json
{ "as_of": "2026-12-08T20:00:00+08:00", "items": [ { "symbol": "009001", "name": "示例电器", "market": "A", "file": "A_009001.json", "flag_count": 2 } ] }
```

`flag_count` 是 0 以上的整数，显示在高股息表的「红旗」列。每个文件：

```json
{
  "symbol": "009001", "name": "示例电器", "market": "A", "as_of": "2026-12-08T20:00:00+08:00", "fiscal_basis": "FY2021–FY2025",
  "flag_count": 2,
  "checks": [
    { "key": "cfo_ni_5y", "name": "近5年累计净现比", "value": 0.52, "threshold": "< 0.6", "status": "flag", "detail": "说明文字", "periods": ["FY2021", "FY2025"], "source": "示例年报" }
  ]
}
```

`status` 为 `ok`（通过）、`flag`（红旗）、`review`（待复核）、`na`（不适用）；其他值显示「未知」，像 `insufficient_data` 这类显示「数据不足」。检查项的名称、阈值和判断都由数据文件给出，面板只负责显示。
