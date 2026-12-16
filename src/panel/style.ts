// The panel's stylesheet, in the Swiss grid style: the host's background and foreground, hairlines
// instead of boxes, a strict left edge, and one signal red for what is selected, important or a
// warning. Green and amber appear only on K-line candles and 财报红旗 status
// tags. Neutral colours come from Orca's theme variables (--orca-*), so the panel follows Orca's
// light and dark themes; the fallbacks after each var() apply only outside Orca. The signal colours
// are the panel's own, one set per theme, each at least 4.5:1 against its theme's background.
export const STYLE = String.raw`
:root {
  --sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif;
  --mono: var(--orca-font-mono, ui-monospace, "SF Mono", Menlo, monospace);
  --bg: var(--orca-background, #FFFFFF);
  --fg: var(--orca-foreground, #111111);
  --dim: var(--orca-muted-foreground, #5F5F5F);
  --faint: var(--dim);
  --muted: var(--orca-muted, #F3F3F3);
  --hover: var(--orca-accent, #F4F4F4);
  --hair: var(--orca-border, #E4E4E4);
  --rule: var(--fg);
  --ring: var(--orca-ring, #111111);
  --signal: #D70015;
  --on-signal: #FFFFFF;
  --signal-soft: color-mix(in srgb, var(--signal) 7%, transparent);
  --up-green: #1A7A55;
  --amber: #9A5A00;
  --hit: color-mix(in srgb, var(--fg) 16%, transparent);
  --logo-bg: #FFFFFF;
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  color-scheme: light;
}
html.dark {
  --bg: var(--orca-background, #0E0E0E);
  --fg: var(--orca-foreground, #F2F2F2);
  --dim: var(--orca-muted-foreground, #A3A3A3);
  --muted: var(--orca-muted, #1C1C1C);
  --hover: var(--orca-accent, #1A1A1A);
  --hair: var(--orca-border, #2A2A2A);
  --ring: var(--orca-ring, #F2F2F2);
  --signal: #FF5A4F;
  --on-signal: #000000;
  --up-green: #3DBB8A;
  --amber: #E0A84A;
  --logo-bg: #F2F2F2;
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body > * { min-width: 0; }
body {
  display: flex; flex-direction: column; overflow: hidden;
  font: 12px/1.5 var(--sans);
  color: var(--fg); background: var(--bg);
  -webkit-font-smoothing: antialiased;
}
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
.num { font-variant-numeric: tabular-nums; }
.mono { font-family: var(--mono); }
.dim { color: var(--dim); }
.grow { flex: 1; }
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--fg) 18%, transparent); border: 2px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-corner { background: transparent; }

/* shell: five equal tabs in one row at any width, market bar */
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); border-bottom: 1px solid var(--rule); flex: none; }
.tab { all: unset; box-sizing: border-box; cursor: pointer; position: relative; display: flex; align-items: center; justify-content: center; gap: 3px; min-width: 0; padding: 11px 2px 10px; color: var(--dim); white-space: nowrap; }
.tab:hover { color: var(--fg); }
.tab[aria-selected="true"] { color: var(--fg); }
.tab[aria-selected="true"]::after { content: ""; position: absolute; left: 6px; right: 6px; bottom: -1px; height: 3px; background: var(--signal); }
.tab:focus-visible { outline: 2px solid var(--ring); outline-offset: -3px; }
.tab-name { font-size: 13px; font-weight: 700; overflow: hidden; }
.tab-mark { flex: none; align-self: flex-start; width: 5px; height: 5px; margin-top: 3px; background: var(--dim); }
.tab-mark.bad { background: var(--signal); }
.guide { padding: 8px 16px; border-bottom: 1px solid var(--hair); font-size: 11.5px; line-height: 1.55; color: var(--dim); }
.guide summary { cursor: pointer; list-style: none; display: flex; gap: 8px; align-items: baseline; }
.guide summary::-webkit-details-marker { display: none; }
.guide summary::after { content: "展开"; margin-left: auto; flex: none; color: var(--fg); font-weight: 700; }
.guide[open] summary::after { content: "收起"; }
.guide summary:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.guide-k { flex: none; color: var(--fg); font-weight: 700; }
.guide ul { margin: 6px 0 2px; padding-left: 16px; }
.guide li { margin: 2px 0; }
.stage, .tab-body, .tab-main { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
.markets { padding: 7px 16px 8px; border-bottom: 1px solid var(--hair); display: flex; flex-direction: column; gap: 6px; }
.markets .note { margin-top: 0; }
.mk-row { display: flex; flex-wrap: wrap; gap: 3px 14px; align-items: center; font-size: 11px; color: var(--dim); }
.mk { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.mk b { color: var(--fg); font-weight: 700; }
.mk-dot { width: 6px; height: 6px; border: 1px solid var(--dim); }
.mk.open .mk-dot { background: var(--fg); border-color: var(--fg); }
.mk.open > span:not(.mk-sub) { color: var(--fg); font-weight: 500; }
.mk-sub { color: var(--dim); font-size: 10.5px; }
.mk-more summary { cursor: pointer; width: max-content; font-size: 11px; color: var(--dim); }
.mk-more summary:hover { color: var(--fg); }
.mk-more[open] summary { margin-bottom: 3px; }
.note.live-fail, .note.kept { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
.note .link-btn { color: var(--signal); border-bottom-color: currentColor; }

/* tab head */
.head { padding: 16px 16px 12px; border-bottom: 1px solid var(--hair); }
.title-row { display: flex; align-items: center; gap: 8px; }
.title { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
.icon-btn { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 2px; border: 0; border-bottom: 1px solid transparent; background: transparent; color: var(--dim); font-size: 12px; }
.icon-btn:hover { color: var(--fg); border-bottom-color: var(--fg); }
.icon-btn svg { width: 13px; height: 13px; }
.icon-btn.busy svg { animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.stats { display: flex; align-items: baseline; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
.big { font-size: 32px; line-height: 1; font-weight: 700; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.big-unit { font-size: 12px; color: var(--dim); }
.stats .sep { width: 1px; height: 14px; background: var(--hair); margin: 0 8px; align-self: center; }
.stat-sub { font-size: 12px; color: var(--dim); }
.stat-sub b { color: var(--fg); font-weight: 700; }
.stat-sub.warn-text b, .key-count b { color: var(--signal); }
.times { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--dim); }
.times b { color: var(--fg); font-weight: 500; }
.stale { color: var(--signal); font-weight: 700; }
.chips { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 10px; }
.chip { color: var(--dim); font-size: 11px; line-height: 18px; white-space: nowrap; }
.chip::before { content: "— "; color: var(--faint); }
.chip.none { color: var(--faint); }
.note { margin-top: 8px; padding: 5px 0 5px 10px; font-size: 11px; line-height: 1.45; box-shadow: inset 2px 0 0 var(--fg); }
.note.warn { color: var(--fg); }
.note.info { color: var(--dim); box-shadow: inset 2px 0 0 var(--hair); }
.note.bad { color: var(--signal); box-shadow: inset 2px 0 0 var(--signal); }

/* toolbar */
.bar { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; padding: 10px 16px; border-bottom: 1px solid var(--hair); }
.seg { display: inline-flex; gap: 12px; }
.seg button { border: 0; background: transparent; padding: 3px 0; color: var(--dim); white-space: nowrap; border-bottom: 2px solid transparent; }
.seg button[aria-pressed="true"] { color: var(--fg); font-weight: 700; border-bottom-color: var(--fg); }
.seg .count { margin-left: 4px; font-size: 11px; font-variant-numeric: tabular-nums; }
.field { display: flex; align-items: center; gap: 6px; height: 28px; flex: 1 1 140px; min-width: 0; border-bottom: 1px solid var(--hair); }
.field:focus-within { border-bottom-color: var(--fg); }
.field svg { width: 13px; height: 13px; color: var(--dim); flex: none; }
.field input { border: 0; outline: 0; background: transparent; min-width: 0; flex: 1; padding: 0; }
.field input::placeholder { color: var(--faint); }
.field .clear { border: 0; background: none; color: var(--dim); padding: 0 2px; font-size: 14px; line-height: 1; }
select.pick {
  height: 28px; flex: 0 1 150px; min-width: 110px; padding: 0 20px 0 0;
  border: 0; border-bottom: 1px solid var(--hair); border-radius: 0; background-color: transparent;
  appearance: none; -webkit-appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--fg) 50%), linear-gradient(135deg, var(--fg) 50%, transparent 50%);
  background-position: calc(100% - 9px) 12px, calc(100% - 5px) 12px; background-size: 4px 4px; background-repeat: no-repeat;
}
select.pick.on { border-bottom-color: var(--fg); font-weight: 700; }

/* tables */
.wrap { flex: 1; min-height: 0; min-width: 0; overflow: auto; position: relative; }
table { border-collapse: separate; border-spacing: 0; min-width: 100%; font-variant-numeric: tabular-nums; }
th, td { padding: 0 10px; height: 40px; border-bottom: 1px solid var(--hair); white-space: nowrap; text-align: right; }
th { position: sticky; top: 0; z-index: 2; height: 42px; background: var(--bg); font-weight: 500; vertical-align: bottom; padding-bottom: 7px; border-bottom: 1px solid var(--rule); }
th button { all: unset; cursor: pointer; display: inline-flex; flex-direction: column; align-items: flex-end; color: var(--dim); }
th button:hover, th button.on { color: var(--fg); }
th button.on .lab { font-weight: 700; }
th button:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
th .sub { font-size: 10px; font-weight: 400; color: var(--faint); line-height: 1.2; }
th .lab { line-height: 1.3; display: inline-flex; align-items: center; gap: 2px; }
th .arrow { font-size: 9px; width: 8px; display: inline-block; color: var(--fg); }
th .th { display: inline-flex; flex-direction: column; align-items: flex-end; color: var(--dim); }
th.l .th { align-items: flex-start; }
th.l, td.l { text-align: left; }
th.l button { align-items: flex-start; }
th button.has-def .lab { text-decoration: underline dotted var(--faint); text-underline-offset: 3px; }
th.stock, td.stock { position: sticky; left: 0; z-index: 1; background: var(--bg); padding-left: 16px; box-shadow: inset -1px 0 0 var(--hair); }
th.stock { z-index: 3; }
th.stock .pair { display: inline-flex; gap: 8px; }
th.group-start, td.group-start { box-shadow: inset 1px 0 0 var(--hair); }
tbody.item { cursor: pointer; }
tbody.item:hover td { background: var(--hover); }
tbody.item:has(tr.why) tr:first-child td { border-bottom: 0; }
td.stock { min-width: 132px; max-width: 230px; }
td.stock .name, td.stock .code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
td.stock .logo { float: left; margin: 2px 8px 0 0; }
.name { display: block; font-size: 12.5px; font-weight: 700; color: var(--fg); line-height: 1.25; }
.code { display: flex; align-items: center; gap: 5px; font: 10.5px/1.3 var(--mono); color: var(--dim); }
.dot { width: 6px; height: 6px; background: var(--fg); flex: none; }
.dot.fail { background: transparent; box-shadow: inset 0 0 0 1px var(--faint); }
td.industry { color: var(--dim); max-width: 92px; overflow: hidden; text-overflow: ellipsis; }
td.empty { color: var(--faint); }
td.neg { color: var(--fg); }
td.yield { position: relative; font-weight: 700; }
td.yield .bar-fill { position: absolute; right: 6px; top: 50%; height: 2px; transform: translateY(8px); background: var(--fg); }
td.yield span { position: relative; }
.tag { display: inline-block; margin-right: 5px; padding: 0 3px; font-size: 10px; line-height: 14px; color: var(--dim); box-shadow: inset 0 0 0 1px var(--hair); vertical-align: 1px; }
tr.why td { height: auto; padding: 0 0 8px; text-align: left; white-space: normal; }
.why-line { position: sticky; left: 16px; max-width: calc(100vw - 32px); display: flex; flex-wrap: wrap; gap: 2px 10px; }
.why-line .r { font-size: 10.5px; line-height: 16px; color: var(--dim); white-space: nowrap; }
.why-line .r::before { content: "× "; color: var(--faint); }
tbody.failed tr:first-child td:not(.stock) { color: var(--dim); }
tbody.failed .name { font-weight: 500; }
.target-tag { margin-left: 6px; font-size: 10px; font-weight: 700; color: var(--signal); vertical-align: 1px; }
.skeleton td div { height: 8px; background: var(--muted); animation: pulse 1.2s ease-in-out infinite alternate; }
@keyframes pulse { to { opacity: 0.45; } }

/* footer */
.foot { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-top: 1px solid var(--rule); color: var(--dim); font-size: 11px; font-variant-numeric: tabular-nums; }
.pager { display: inline-flex; align-items: center; gap: 6px; }
.pager button { width: 22px; height: 22px; border: 0; background: transparent; color: var(--fg); font-size: 14px; line-height: 1; }
.pager button:disabled { color: var(--faint); cursor: default; }
.pager .pos { min-width: 52px; text-align: center; }
.legend { display: inline-flex; align-items: center; gap: 5px; margin-left: 12px; }
.legend .sw { width: 10px; height: 10px; display: inline-block; }

/* empty and error */
.state { flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding: 28px 16px; gap: 6px; }
.state svg { width: 28px; height: 28px; color: var(--fg); margin-bottom: 6px; }
.state h2 { margin: 0; font-size: 16px; font-weight: 700; }
.state p { margin: 0; color: var(--dim); max-width: 340px; line-height: 1.6; }
.state code { font: 11px/1.5 var(--mono); word-break: break-all; color: var(--fg); }
.state .hint { font-size: 11px; margin-top: 6px; }
.state button { margin-top: 8px; }
.state.dim { color: var(--dim); }
.state dl.where { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; margin: 6px 0 0; max-width: 100%; }
.state dl.where dt { color: var(--dim); }
.state dl.where dd { margin: 0; }

/* detail sheet */
.sheet-back { position: fixed; inset: 0; z-index: 10; background: color-mix(in srgb, var(--bg) 55%, transparent); animation: fade 160ms var(--ease); }
.sheet { position: fixed; inset: 0 0 0 auto; width: min(100%, 440px); z-index: 11; overflow-y: auto; background: var(--bg); border-left: 1px solid var(--rule); animation: slide 200ms var(--ease); }
@keyframes slide { from { transform: translateX(24px); opacity: 0; } }
@keyframes fade { from { opacity: 0; } }
.sheet-head { position: sticky; top: 0; background: var(--bg); padding: 16px 16px 12px; border-bottom: 1px solid var(--rule); }
.sheet-head .name { font-size: 18px; }
.sheet-head .sub { display: flex; gap: 10px; align-items: center; margin-top: 4px; color: var(--dim); }
.sheet-head .coin-sub { flex-wrap: wrap; row-gap: 2px; }
.coin-body .kl { border-bottom: 0; }
.sheet-head .close { position: absolute; right: 12px; top: 12px; }
.badge { font-size: 11px; font-weight: 700; }
.badge.pass { color: var(--fg); }
.badge.fail { color: var(--signal); }
.reasons { margin: 10px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; }
.reasons li { font-size: 11.5px; color: var(--fg); padding-left: 12px; position: relative; }
.reasons li::before { content: ""; position: absolute; left: 0; top: 8px; width: 6px; height: 1px; background: var(--signal); }
.reasons.warn li { color: var(--signal); }
.sec { padding: 14px 16px 4px; }
.sec h3 { margin: 0 0 6px; font-size: 11px; font-weight: 700; color: var(--fg); letter-spacing: 0.04em; }
.kv { display: grid; grid-template-columns: minmax(96px, auto) 1fr; gap: 0 12px; }
.kv dt, .kv dd { margin: 0; padding: 5px 0; border-bottom: 1px solid var(--hair); }
.kv dt { color: var(--dim); }
.kv dt .def { display: block; font-size: 10.5px; line-height: 1.4; color: var(--faint); margin-top: 1px; max-width: 220px; }
.kv dd { text-align: right; font-variant-numeric: tabular-nums; word-break: break-all; }
.kv dd.text { text-align: left; word-break: normal; overflow-wrap: anywhere; }
.kv dd.empty { color: var(--faint); }
.years { width: 100%; }
.years th, .years td { height: 28px; padding: 0 6px; position: static; background: none; vertical-align: middle; font-size: 11.5px; }
.years th { color: var(--dim); font-weight: 500; padding-bottom: 0; }
.list { margin: 0; padding: 0; list-style: none; }
.list li { padding: 5px 0; border-bottom: 1px solid var(--hair); font-size: 11.5px; line-height: 1.5; }
.list li .k { color: var(--dim); margin-right: 6px; }

/* logos: one square size per place, always on a light tile so dark logos read in the dark theme */
.logo { display: inline-flex; align-items: center; justify-content: center; flex: none; overflow: hidden; background: var(--logo-bg); box-shadow: inset 0 0 0 1px var(--hair); vertical-align: middle; }
.logo img { width: 100%; height: 100%; object-fit: contain; padding: 2px; }
.logo.ph { background: var(--bg); box-shadow: inset 0 0 0 1px var(--fg); color: var(--fg); font-weight: 700; letter-spacing: -0.02em; }
.logo.sm { width: 24px; height: 24px; font-size: 10px; }
.logo.md { width: 28px; height: 28px; font-size: 11px; }
.logo.lg { width: 44px; height: 44px; font-size: 16px; }

/* values outside the file's contract, warnings */
.unknown .tag { margin: 0 0 0 4px; }
.warn-text, .warn-text b { color: var(--signal); }

/* live prices */
th.live-head .lab { color: var(--fg); font-weight: 700; }
td.live { text-align: right; line-height: 1.25; }
td.live.empty { color: var(--faint); font-size: 11px; }
.live-price { display: block; font-weight: 700; }
.live-sub { display: block; font-size: 9.5px; color: var(--dim); white-space: nowrap; }
.delay { color: var(--fg); font-weight: 700; margin-right: 3px; }
td.stale-quote .live-price { color: var(--dim); font-weight: 500; }
.old { color: var(--signal); font-weight: 700; margin-right: 3px; }
.src-tag { color: var(--dim); font-weight: 700; margin-right: 3px; }
td.file-price { line-height: 1.25; }
td.live.compact.file .live-price { font-weight: 500; }
.mk-tag { font-family: var(--sans); font-size: 10px; color: var(--dim); }

/* 360 px is the default: a table keeps its key columns (name, price with its time, the yield) on one line, the reasons under it, and the rest in the detail sheet */
@media (max-width: 520px) {
  .grid { width: 100%; }
  .grid tr:not(.why) > :not(.stock):not(.n) { display: none; }
  th.stock, td.stock { box-shadow: none; }
  td.stock { max-width: none; width: 100%; }
  tr.why td { padding-left: 52px; padding-right: 16px; }
  .why-line { position: static; max-width: none; }
}
@media (min-width: 521px) { .grid .n { display: none; } }

/* 研究卡片 */
.rs { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr; overflow: hidden; }
.rs .cards { display: none; overflow-y: auto; }
.rs .reader { min-width: 0; overflow-y: auto; overscroll-behavior: contain; }
@media (min-width: 720px) {
  .rs.many { grid-template-columns: minmax(220px, 30%) 1fr; }
  .rs.many .cards { display: block; border-right: 1px solid var(--rule); }
  .rs .rc-switch { display: none; }
}
.card-item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 12px 16px; border-bottom: 1px solid var(--hair); }
.card-item:hover { background: var(--hover); }
.card-item[aria-current="true"] { box-shadow: inset 3px 0 0 var(--signal); }
.card-item:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
.ci-top { display: flex; align-items: center; gap: 8px; }
.ci-top .name { display: inline; font-size: 13px; }
.ci-top .mono { font-size: 10.5px; }
.ci-line { color: var(--fg); font-size: 11.5px; line-height: 1.5; padding-left: 36px; }
.ci-meta { font-size: 10.5px; color: var(--dim); padding-left: 36px; font-variant-numeric: tabular-nums; }
.ci-meta .bad { color: var(--signal); }
.rc-switch { display: flex; gap: 18px; overflow-x: auto; scrollbar-width: none; padding: 0 16px; border-bottom: 1px solid var(--hair); }
.switch-tab { flex: none; display: inline-flex; gap: 6px; align-items: center; padding: 9px 0 8px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--dim); font-size: 12px; }
.switch-tab .mono { font-size: 10.5px; }
.switch-tab[aria-selected="true"] { color: var(--fg); font-weight: 700; border-bottom-color: var(--signal); }
.rc-head { display: grid; grid-template-columns: 44px 1fr; column-gap: 14px; row-gap: 4px; padding: 18px 16px 14px; }
.rc-head > .logo { grid-row: 1 / span 3; }
.rc-id { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; }
.rc-name { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; }
.rc-code { color: var(--dim); font-size: 12px; }
.rc-line { margin: 2px 0 0; font-size: 13px; line-height: 1.6; font-weight: 500; }
.rc-meta { display: flex; flex-wrap: wrap; gap: 2px 16px; color: var(--dim); font-size: 11.5px; }
.rc-meta b { color: var(--fg); font-weight: 700; }
.toc { position: sticky; top: 0; z-index: 2; display: flex; gap: 16px; overflow-x: auto; scrollbar-width: none; padding: 0 16px; background: var(--bg); border-top: 1px solid var(--rule); border-bottom: 1px solid var(--hair); }
.toc::-webkit-scrollbar { display: none; }
.toc-chip { flex: none; padding: 8px 0 7px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--dim); font-size: 11.5px; white-space: nowrap; }
.toc-chip:hover { color: var(--fg); }
.toc-chip.on { color: var(--fg); font-weight: 700; border-bottom-color: var(--signal); }
.rc-body { padding: 6px 16px 36px; font-size: 13px; line-height: 1.75; max-width: 720px; text-autospace: ideograph-alpha ideograph-numeric; overflow-wrap: anywhere; }
.rc-body h2 { font-size: 16px; font-weight: 700; letter-spacing: -0.01em; margin: 18px 0 10px; padding-top: 10px; border-top: 1px solid var(--rule); line-height: 1.35; }
.rc-sec.conc { margin-top: 18px; }
.rc-sec.conc h2 { margin-top: 0; border-top: 3px solid var(--signal); font-size: 18px; }
.rc-sec.conc ol { padding-left: 0; list-style: none; counter-reset: c; }
.rc-sec.conc ol > li { counter-increment: c; position: relative; padding: 8px 0 8px 34px; margin: 0; border-bottom: 1px solid var(--hair); }
.rc-sec.conc ol > li::before { content: counter(c); position: absolute; left: 0; top: 6px; font-size: 20px; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
.rc-sec.conc ol > li.warn-block { margin: 0; padding: 8px 0 8px 34px; border-left: 0; }
.rc-sec.conc ol > li.warn-block::before { color: var(--signal); }
.rc-sec.warning h2 { color: var(--signal); }
.rc-lead blockquote { margin-top: 10px; }

/* Markdown */
.md p { margin: 8px 0; }
.md ul, .md ol { margin: 8px 0; padding-left: 20px; }
.md li { margin: 3px 0; }
.md li > ul { margin: 4px 0 2px; }
.md h1, .md h3, .md h4 { line-height: 1.35; margin: 20px 0 6px; font-weight: 700; }
.md h3 { font-size: 13.5px; } .md h4 { font-size: 13px; }
.md strong { font-weight: 700; }
.md code { font: 11.5px var(--mono); background: var(--muted); padding: 0 4px; }
.md pre { background: var(--muted); padding: 10px 12px; overflow-x: auto; }
.md pre code { background: none; padding: 0; }
.md blockquote { margin: 12px 0; padding: 2px 0 2px 14px; border-left: 3px solid var(--fg); color: var(--dim); }
.md blockquote p { margin: 0; }
.md hr { border: 0; border-top: 1px solid var(--hair); margin: 16px 0; }
.md .md-table { overflow: auto; max-height: 440px; margin: 12px 0; border-top: 2px solid var(--rule); border-bottom: 1px solid var(--rule); }
.md table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.md th, .md td { position: static; height: auto; padding: 6px 10px 6px 0; border-bottom: 1px solid var(--hair); text-align: left; white-space: nowrap; background: none; font-size: 12px; }
.md th { position: sticky; top: 0; z-index: 1; background: var(--bg); font-weight: 700; color: var(--fg); vertical-align: bottom; border-bottom: 1px solid var(--rule); }
.md tr:last-child td { border-bottom: 0; }
.md .md-link { color: var(--fg); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--faint); }
.md .md-href { font-size: 10.5px; color: var(--dim); word-break: break-all; }
.md .md-img { color: var(--dim); }
.md .src-line { font-size: 11px; color: var(--dim); line-height: 1.55; }
.md .warn-block { margin: 12px 0; padding: 6px 0 6px 12px; border-left: 3px solid var(--signal); }
.md li.warn-block { padding-left: 12px; }
.md .warn-block > strong:first-child { color: var(--signal); }
.tag-badge { display: inline-block; margin: 0 2px; padding: 0 4px; font-size: 10px; line-height: 15px; vertical-align: 1px; white-space: nowrap; letter-spacing: 0.02em; }
.tag-badge.fact { color: var(--bg); background: var(--fg); font-weight: 700; }
.tag-badge.inference { color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg); font-weight: 700; }
.tag-badge.view { color: var(--dim); box-shadow: inset 0 0 0 1px var(--faint); }
.tag-badge.check { color: var(--dim); outline: 1px dashed var(--faint); outline-offset: -1px; }
.rc-sources { margin: 26px 0 0; border-top: 1px solid var(--rule); padding-top: 10px; font-size: 11.5px; color: var(--dim); }
.rc-sources summary { cursor: pointer; font-weight: 700; color: var(--fg); }
.rc-sources ol { margin: 8px 0 0; padding-left: 20px; line-height: 1.6; }

/* 宏观日历 */
.cal { padding: 0 0 16px; }
.ev { display: grid; grid-template-columns: 74px 26px minmax(0, 1fr) 50px 50px 50px; column-gap: 8px; align-items: baseline; padding: 9px 16px; border-bottom: 1px solid var(--hair); }
.ev-cols { position: sticky; top: 0; z-index: 2; background: var(--bg); padding-top: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--rule); color: var(--dim); font-size: 10.5px; }
.day-head { position: sticky; top: 29px; z-index: 1; display: flex; align-items: baseline; gap: 10px; margin: 0; padding: 16px 16px 6px; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; background: var(--bg); border-bottom: 1px solid var(--rule); }
.day-head .num { font-size: 11px; font-weight: 400; color: var(--dim); }
.events { list-style: none; margin: 0; padding: 0; }
.ev-time { display: flex; flex-direction: column; }
.ev-time b { font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.ev-time span { font-size: 10px; color: var(--dim); white-space: nowrap; }
.ev-cc { font-size: 10.5px; font-weight: 700; color: var(--dim); }
.ev-body { display: flex; flex-direction: column; min-width: 0; }
.ev-title { font-size: 12.5px; line-height: 1.4; }
.ev-src { font-size: 10px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ev-v { text-align: right; font-size: 12px; white-space: nowrap; }
.ev-v.empty { color: var(--faint); }
.ev-v.actual { font-weight: 700; }
.ev.key { box-shadow: inset 3px 0 0 var(--signal); }
.ev.key .ev-time b, .ev.key .ev-v.actual { color: var(--signal); }
.ev.key .ev-title { font-weight: 700; }
@media (max-width: 420px) { .ev { grid-template-columns: 64px 24px minmax(0, 1fr) 44px 44px 44px; column-gap: 6px; } }

.hidden-hint { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin: 0; color: var(--fg); }
.state .hidden-hint { font-size: 13px; color: var(--fg); max-width: none; }
.hidden-hints { position: sticky; left: 0; max-width: 100vw; padding: 10px 16px; border-top: 1px solid var(--hair); font-size: 12px; }
.link-btn { height: 18px; color: var(--fg); font-weight: 700; }

/* 电话会 (list and narrow switcher reuse 研究卡片's .rs, .cards, .card-item, .rc-switch, .rc-head) */
.cl-group + .cl-group { border-top: 1px solid var(--rule); }
.cl-group-head { display: flex; align-items: center; gap: 8px; margin: 0; padding: 12px 16px 8px; font-size: 13px; font-weight: 700; }
.cl-group-head .dim { font-size: 10.5px; font-weight: 400; }
.cl-item { padding: 8px 16px 8px 52px; }
.cl-item .name { font-size: 12px; }
.cl-pane { display: flex; flex-direction: column; }
.cl-head { grid-template-columns: 44px minmax(0, 1fr); }
.cl-head .rc-id { align-items: center; }
.src-badge { display: inline-block; padding: 0 6px; font-size: 11px; line-height: 19px; font-weight: 700; color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg); white-space: nowrap; }
.src-badge.third { color: var(--on-signal); background: var(--signal); box-shadow: none; }
.src-badge.none { color: var(--dim); font-weight: 500; box-shadow: inset 0 0 0 1px var(--hair); white-space: normal; }
.cl-meta { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 3px 12px; margin: 0; padding: 0 16px 14px; font-size: 11.5px; line-height: 1.5; }
.cl-meta dt { color: var(--dim); }
.cl-meta dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.cl-meta .url { font-size: 11px; word-break: break-all; }
.cl-sticky { position: sticky; top: 0; z-index: 2; background: var(--bg); border-top: 1px solid var(--rule); }
.cl-warn { margin: 0; padding: 7px 16px; box-shadow: inset 3px 0 0 var(--signal); border-bottom: 1px solid var(--hair); }
.cl-warn b { color: var(--signal); }
.cl-bar { padding: 8px 16px; }
.cl-bar .field { flex: 1 1 160px; }
.cl-bar input::-webkit-search-cancel-button { display: none; }
.hit-nav { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
.hits { min-width: 56px; text-align: right; color: var(--dim); font-size: 11px; white-space: nowrap; }
.hit-nav .icon-btn { width: 22px; justify-content: center; font-size: 13px; }
.hit-nav .icon-btn:disabled { color: var(--faint); border-bottom-color: transparent; cursor: default; }
.cl-state { flex: 1; display: flex; flex-direction: column; border-top: 1px solid var(--rule); }
.cl-body { padding: 4px 0 36px; }
.cl-chunk { content-visibility: auto; contain-intrinsic-size: auto 1600px; }
.cl-body[data-filter="prepared"] .cl-chunk:not(.has-prepared), .cl-body[data-filter="qa"] .cl-chunk:not(.has-qa) { display: none; }
.cl-body[data-filter="prepared"] .cl-seg:not(.c-prepared), .cl-body[data-filter="qa"] .cl-seg:not(.c-qa) { display: none; }
.cl-seg { display: grid; grid-template-columns: 58px minmax(0, 1fr); column-gap: 10px; padding: 5px 16px; }
.cl-seg .ts { padding-top: 2px; color: var(--dim); font-size: 10.5px; line-height: 20px; font-variant-numeric: tabular-nums; }
.cl-seg .tx { min-width: 0; max-width: 720px; }
.cl-seg p { margin: 0; font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
.seg-tag { display: inline-block; margin-bottom: 1px; font-size: 10px; line-height: 15px; font-weight: 700; color: var(--dim); letter-spacing: 0.02em; }
.seg-tag.unknown { padding: 0 4px; color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); }
.cl-body[data-filter="all"] .c-prepared + .c-qa { border-top: 1px solid var(--rule); margin-top: 6px; padding-top: 11px; }
.cl-pagebar { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--hair); }
.cl-pages { position: static; flex: 1; border: 0; }
.cl-back { margin-right: 16px; white-space: nowrap; color: var(--signal); }
.cl-back[hidden] { display: none; }
.cl-pane[data-page="summary"] .cl-bar, .cl-pane[data-page="summary"] .cl-body, .cl-pane[data-page="transcript"] .cl-summary, .cl-pane[data-page="transcript"] .cl-nosum { display: none; }
.cl-nosum { flex: 0 0 auto; }
.cl-summary { padding-top: 4px; }
.cl-summary h1 { font-size: 18px; margin: 12px 0 8px; }
.cite { display: inline-block; margin: 0 1px; padding: 0 4px; border: 0; background: var(--muted); color: var(--fg); font-size: 10.5px; line-height: 16px; vertical-align: 1px; white-space: nowrap; box-shadow: inset 0 -1px 0 var(--faint); }
.cite:hover, .cite:focus-visible { color: var(--bg); background: var(--fg); box-shadow: none; }
.cite.bad { background: transparent; color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); cursor: default; }
.cite-pop { position: fixed; z-index: 30; display: none; width: 320px; max-width: calc(100vw - 16px); padding: 0 9px; border-block: 6px solid var(--fg); background: var(--fg); color: var(--bg); font: 11.5px/1.5 var(--sans); overflow: hidden; }
.cite-pop.on { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; max-height: calc(3em + 12px); }
@keyframes cite-flash { from { background: color-mix(in srgb, var(--signal) 22%, transparent); } to { background: transparent; } }
.cl-seg.flash { animation: cite-flash 3s var(--ease); box-shadow: inset 3px 0 0 var(--signal); }
::highlight(call-hit) { background-color: var(--hit); color: var(--fg); }
::highlight(call-hit-now) { background-color: var(--signal); color: var(--on-signal); }
/* K 线: candles and volume in one chart; the legend above follows the crosshair */
.kl { padding: 14px 16px 10px; border-bottom: 1px solid var(--hair); min-width: 0; }
.kl[hidden] { display: none; }
.kl-head { display: flex; align-items: center; gap: 10px; min-height: 24px; }
.kl-head h3 { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; }
.kl-market { color: var(--dim); font-size: 11px; }
.kl-legend { margin-top: 6px; min-height: 34px; display: flex; flex-direction: column; gap: 1px; font-size: 11px; line-height: 16px; }
.kl-row { display: flex; flex-wrap: wrap; gap: 0 10px; align-items: baseline; }
.kl-date { font-weight: 700; }
.kl-v { white-space: nowrap; }
.kl-v i { font-style: normal; color: var(--dim); margin-right: 3px; }
.kl-v.up { color: var(--kl-up); }
.kl-v.down { color: var(--kl-down); }
.kl-v.k i { box-shadow: inset 0 -2px 0 var(--fg); }
.kl-v.d i { box-shadow: inset 0 -2px 0 var(--dim); }
.kl-v.j i { box-shadow: inset 0 -2px 0 var(--signal); }
.kl-partial { color: var(--dim); font-size: 10.5px; padding: 0 4px; line-height: 15px; box-shadow: inset 0 0 0 1px var(--hair); white-space: nowrap; }
.kl-chart { position: relative; height: 380px; margin-top: 6px; min-width: 0; overflow: hidden; }
/* the chart lays its panes out in a table: keep the page's table styles off it */
.kl-chart table { min-width: 0; }
.kl-chart th, .kl-chart td { padding: 0; height: auto; border: 0; white-space: normal; text-align: left; position: static; background: none; }
.kl-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 6px; color: var(--dim); font-size: 10.5px; }
.kl-meta .kl-partial { padding: 0; box-shadow: none; }
.kl-state { padding: 14px 0 6px; color: var(--dim); display: flex; flex-direction: column; gap: 4px; }
.kl-state p { margin: 0; font-size: 12px; }
.kl-state code { font: 10.5px/1.5 var(--mono); word-break: break-all; color: var(--fg); }
.kl-state.bad p { color: var(--signal); }
.kl-state dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 2px 0 0; }
.kl-state dt { color: var(--dim); }
.kl-state dd { margin: 0; }
@media (max-width: 420px) { .kl { padding: 12px 12px 8px; } .kl-chart { height: 340px; } }
/* 宏观仪表盘: no signal colours unless a tile has a signal; trend arrows stay neutral */
.mc-pages { padding-top: 8px; padding-bottom: 8px; }
.db-note { margin: 6px 0 0; font-size: 11px; color: var(--dim); }
.db { padding: 0 0 16px; }
.db-regions { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
.db-region { min-width: 0; padding: 0 16px; }
.db-region + .db-region { border-left: 1px solid var(--hair); }
.db-region-head { display: flex; align-items: baseline; gap: 8px; margin: 0; padding: 14px 0 6px; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; border-bottom: 1px solid var(--rule); }
.db-region-head .mono, .db-region-head i { font-size: 10.5px; font-weight: 400; font-style: normal; color: var(--dim); }
.db-empty { padding: 12px 0; }
.db-group h4 { margin: 14px 0 0; font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; color: var(--dim); }
.dt { padding: 10px 0 11px; border-bottom: 1px solid var(--hair); display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dt-head { display: flex; align-items: baseline; gap: 8px; }
.dt-name { flex: 1; min-width: 0; font-size: 12px; font-weight: 700; }
.dt-trend { font-size: 13px; line-height: 1; color: var(--dim); }
.dt-trend i, .dt-status i, .dt-tag i, .dt-unknown { margin-left: 4px; font-size: 10px; font-style: normal; color: var(--dim); }
.dt-status { font-size: 10.5px; line-height: 16px; padding: 0 4px; color: var(--dim); box-shadow: inset 0 0 0 1px var(--hair); white-space: nowrap; }
.dt-value { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; }
.dt-value b { font: 700 20px/1.15 var(--mono); letter-spacing: -0.02em; }
.dt-unit { font-size: 11px; color: var(--dim); }
.dt-period { margin-left: auto; font-size: 10.5px; color: var(--dim); font-family: var(--mono); }
.dt-prev { font-size: 10.5px; color: var(--dim); display: flex; gap: 6px; }
.dt-prev b { font-family: var(--mono); font-weight: 500; color: var(--fg); }
.dt-line { height: 28px; margin-top: 2px; }
.dt-spark { display: block; width: 100%; height: 28px; overflow: visible; }
.dt-spark path { fill: none; stroke: var(--fg); stroke-width: 1.25; stroke-linejoin: round; stroke-linecap: round; }
.dt-spark .dt-dot { stroke-width: 4.5; }
.dt-noline { font-size: 10.5px; color: var(--faint); }
.dt-points { font-size: 10.5px; color: var(--dim); }
.dt-points summary { cursor: pointer; width: max-content; max-width: 100%; }
.dt-points summary:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.dt-table-wrap { max-height: 196px; overflow-y: auto; margin-top: 4px; }
.dt-table-wrap:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.dt-table { width: 100%; min-width: 0; }
.dt-table thead th { position: sticky; top: 0; background: var(--bg); }
.dt-table th, .dt-table td { position: static; height: auto; padding: 2px 0; background: none; font-size: 11px; font-weight: 400; text-align: right; border-bottom: 1px solid var(--hair); vertical-align: baseline; }
.dt-table th.l { text-align: left; color: var(--dim); }
.dt-table thead th { color: var(--dim); border-bottom: 1px solid var(--rule); }
.dt.off .dt-value b, .dt.off .dt-prev b { color: var(--faint); }
.dt-status-note { margin: 0; font-size: 11px; color: var(--dim); }
.dt-signal { margin: 2px 0 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; font-size: 11px; }
.dt-tag { padding: 0 5px; font-size: 10.5px; font-weight: 700; line-height: 16px; white-space: nowrap; color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg); }
.dt-tag.alert { color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); }
.dt-tag.unknown { font-weight: 400; color: var(--dim); box-shadow: inset 0 0 0 1px var(--hair); }
.dt-note { color: var(--dim); }
.dt-extra { display: grid; grid-template-columns: auto 1fr; gap: 0 8px; margin: 2px 0 0; font-size: 10.5px; }
.dt-extra dt { color: var(--dim); }
.dt-extra dd { margin: 0; }
.dt-src { margin: 0; font-size: 10px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 520px) { .db-region + .db-region { border-left: 0; } }

/* 财报红旗: colour only on the status tag */
.rf { padding: 12px 16px 12px; border-bottom: 1px solid var(--hair); min-width: 0; }
.sheet .rf { padding: 12px 16px; }
.rf-title { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; }
.rf-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 4px; color: var(--dim); font-size: 11px; }
.rf-meta b { color: var(--fg); font-weight: 500; }
.rf-count.on b { color: var(--signal); font-weight: 700; }
.rf-table { width: 100%; min-width: 0; margin-top: 8px; border-collapse: collapse; font-size: 11.5px; table-layout: fixed; }
.rf-table th.rf-name { width: 24%; }
.rf-table th.rf-v { width: 12%; }
.rf-table th.rf-th { width: 24%; }
.rf-table th.rf-st { width: 13%; }
.rf-table th { text-align: left; font-size: 10.5px; font-weight: 400; color: var(--dim); padding: 0 8px 4px 0; border-bottom: 1px solid var(--rule); white-space: nowrap; position: static; height: auto; background: none; }
.rf-table td { padding: 6px 8px 6px 0; border-bottom: 1px solid var(--hair); vertical-align: top; white-space: normal; overflow-wrap: anywhere; height: auto; position: static; background: none; text-align: left; }
.rf-table .num { text-align: right; font-family: var(--mono); white-space: nowrap; }
.rf-table td.rf-name { font-weight: 500; }
.rf-table td.rf-th { color: var(--dim); font-size: 11px; }
.rf-table .rf-detail { color: var(--dim); font-size: 11px; }
.rf-table td.empty { color: var(--faint); }
.rf-row { cursor: pointer; }
.rf-row:hover td { background: var(--hover); }
.rf-row[aria-expanded="true"] td { border-bottom-color: transparent; }
.rf-more td { padding: 0 0 8px; font-size: 10.5px; color: var(--dim); display: table-cell; }
.rf-more span { display: block; }
.rf-more i { font-style: normal; color: var(--faint); margin-right: 6px; }
.rf-tag { display: inline-block; max-width: 100%; padding: 0 4px; font-size: 10.5px; font-weight: 700; line-height: 16px; white-space: normal; overflow-wrap: anywhere; box-shadow: inset 0 0 0 1px currentColor; }
.rf-note { display: none; }
.rf-tag.flag { color: var(--signal); }
.rf-tag.review { color: var(--amber); }
.rf-tag.ok { color: var(--up-green); font-weight: 400; }
.rf-tag.na { color: var(--faint); font-weight: 400; }
.rf-tag.unknown { color: var(--dim); font-weight: 400; box-shadow: inset 0 0 0 1px var(--hair); }
.rf-row.rf-s-na .rf-detail { color: var(--dim); }
.rf-hint { margin: 6px 0 0; font-size: 10.5px; color: var(--faint); }
.rf-state { margin: 6px 0 0; font-size: 12px; color: var(--dim); }
.rf-state p { margin: 0; }
.rf-state code { font: 10.5px/1.5 var(--mono); word-break: break-all; color: var(--fg); }
.rf-state.bad, .rf-state.bad p { color: var(--signal); }
.rf-state dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 4px 0 0; }
.rf-state dt { color: var(--dim); }
.rf-state dd { margin: 0; }
td.rf-cell { text-align: right; font-family: var(--mono); }
td.rf-cell.on { color: var(--signal); font-weight: 700; }
td.rf-cell.empty { color: var(--faint); }
th.rf-col { text-align: right; color: var(--dim); }
th.rf-col span { display: block; }
@media (max-width: 520px) {
  .rf { padding: 10px 12px; }
  .rf-table th.rf-name { width: 34%; } .rf-table th.rf-v { width: 18%; } .rf-table th.rf-th { width: 28%; } .rf-table th.rf-st { width: 20%; }
  .rf-table .rf-detail { display: none; }
  .rf-row:has(+ .rf-note) td { border-bottom-color: transparent; padding-bottom: 2px; }
  .rf-note { display: table-row; }
  .rf-note td { padding: 0 0 6px; color: var(--dim); font-size: 11px; border-bottom: 1px solid var(--hair); white-space: normal; overflow-wrap: anywhere; }
  .rf-row[aria-expanded="true"] + .rf-note td { border-bottom-color: transparent; }
}
/* 交易周历 */
.wk-basis { margin: 8px 16px 0; }
.wk-basis summary { cursor: pointer; }
.wk-basis p { margin: 4px 0 0; }
.wk-day { padding: 8px 16px 6px; border-bottom: 1px solid var(--hair); }
.wk-day .day-head { display: flex; align-items: baseline; gap: 8px; margin: 0 0 4px; font-size: 12px; }
.wk-day .day-head .num { margin-left: auto; color: var(--dim); font-weight: 400; font-size: 11px; }
.wk-rows, .wk-evs { list-style: none; margin: 0; padding: 0; }
.wk-row { display: grid; grid-template-columns: 3em 1fr; gap: 0 8px; padding: 3px 0; font-size: 11px; }
.wk-row > b { grid-row: span 4; }
.wk-row > :not(b) { grid-column: 2; }
.wk-row .wk-local, .wk-row .wk-note { color: var(--dim); font-size: 10.5px; }
.wk-row.shut .wk-bj { color: var(--dim); }
.wk-tags { display: flex; gap: 4px; }
.wk-tags:empty { display: none; }
.wk-tags .tag { margin: 2px 0 0; }
.tag.hot { color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); }
.wk-empty { margin: 2px 0; font-size: 11px; }
.wk-evs { margin-top: 4px; border-top: 1px dashed var(--hair); padding-top: 3px; }
.wk-ev { display: grid; grid-template-columns: 3em 6.5em 2em 1fr; gap: 0 6px; font-size: 11px; line-height: 1.6; }
.wk-ev.key { font-weight: 700; }
.wk-ev.key > span:last-child { color: var(--signal); }
/* 联查 */
.lk-btn { margin-left: 4px; font-size: 11px; height: auto; }
.lk-id { display: flex; align-items: center; gap: 8px; }
.lk-seg { gap: 10px; flex-wrap: wrap; }
.lk-body { min-height: 120px; }
.lk-none { margin: 14px 16px; font-size: 12px; color: var(--dim); }
.lk-list { list-style: none; margin: 0; padding: 4px 16px; }
.lk-list li { padding: 8px 0; border-bottom: 1px solid var(--hair); }
.lk-list p { margin: 3px 0; font-size: 11.5px; }
.lk-call { display: flex; align-items: baseline; gap: 8px; }
.lk-list .tag { margin-left: 6px; }
.back-line { margin-top: 4px; font-size: 11px; }
/* 研判对比 */
.chg-page > .note { margin: 10px 16px 0; }
.chg-span { margin: 0 0 4px; font-size: 11px; }
.chg-list { list-style: none; margin: 0; padding: 0; }
.chg { display: grid; grid-template-columns: 4.8em 1fr; gap: 0 8px; padding: 6px 0; border-bottom: 1px solid var(--hair); font-size: 11.5px; }
.chg .tag { align-self: start; justify-self: start; margin-top: 2px; }
.chg-name { display: flex; gap: 6px; align-items: baseline; padding: 0; border: 0; background: transparent; text-align: left; }
.chg-name:hover b { text-decoration: underline; }
.chg-v { grid-column: 2; color: var(--dim); word-break: break-all; }
.chg-removed .tag { color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); }
/* 盘前简报 */
.w-tools { display: flex; justify-content: flex-end; padding: 6px 16px; border-bottom: 1px solid var(--hair); font-size: 11px; }
.br-parts { margin: 8px 16px 0; padding: 0; border: 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; }
.br-parts legend { padding: 0; margin-bottom: 4px; font-size: 11px; font-weight: 700; }
.br-parts label { display: inline-flex; align-items: center; gap: 4px; }
.br-parts input { accent-color: var(--fg); }
.br-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 10px 16px; }
.br-save { color: var(--fg); font-weight: 700; border-bottom-color: var(--fg); }
.br-save:disabled { color: var(--dim); border-bottom-color: transparent; cursor: default; }
.br-result { margin: 0; font-size: 11px; color: var(--dim); }
.br-preview { margin: 0 16px; padding: 8px 10px; max-height: 60vh; overflow: auto; white-space: pre-wrap; word-break: break-all; font: 11px/1.5 var(--mono); background: var(--muted); }
/* 提醒 */
.alerts-line { margin-top: 4px; font-size: 11px; }
.alerts-line.has .link-btn { color: var(--signal); font-weight: 700; }
.al-list { list-style: none; margin: 0; padding: 0 16px; }
.al { padding: 8px 0; border-bottom: 1px solid var(--hair); }
.al.new { box-shadow: inset 3px 0 0 var(--signal); padding-left: 10px; }
.al-head { display: flex; align-items: baseline; gap: 6px; font-size: 11px; }
.al p { margin: 3px 0; font-size: 11.5px; }
.al-cross .tag { color: var(--signal); box-shadow: inset 0 0 0 1px var(--signal); }
/* 数据源 */
.src-list { list-style: none; margin: 6px 0 0; padding: 0; font-size: 11px; }
.src-list li { padding: 2px 0; }
.src-list b { display: inline-block; width: 5em; }
.w-add.src-form { padding: 8px 0 4px; }
.src-hint { width: 100%; margin: 0; font-size: 10.5px; line-height: 1.45; }
.src-msg { color: var(--fg); }
/* 自选 */
.w-quality { padding: 8px 16px; border-bottom: 1px solid var(--hair); }
.w-quality summary { cursor: pointer; font-weight: 700; font-size: 11px; }
.q-list { margin: 6px 0 0; }
.q-list dt { display: flex; gap: 6px; align-items: baseline; margin-top: 6px; font-size: 11px; }
.q-list dd { display: flex; flex-direction: column; margin: 1px 0 0; padding-bottom: 6px; border-bottom: 1px solid var(--hair); font-size: 10.5px; line-height: 1.45; word-break: break-all; }
.q-gap { color: var(--signal); }
.clocks { padding: 6px 16px 8px; border-bottom: 1px solid var(--hair); }
.clk { display: flex; align-items: baseline; gap: 8px; padding: 3px 0; font-size: 11px; color: var(--dim); white-space: nowrap; }
.clk + .clk { border-top: 1px solid var(--hair); }
.clk b { width: 3em; flex: none; color: var(--fg); }
.clk .clk-t { color: var(--fg); }
.clk .clk-n { margin-left: auto; font-size: 10.5px; }
.clk.open .clk-s { color: var(--fg); font-weight: 700; }
.w-list { list-style: none; margin: 0; padding: 0; }
.w-row { padding: 9px 16px; border-bottom: 1px solid var(--hair); }
.w-row.under { box-shadow: inset 3px 0 0 var(--signal); }
.w-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.w-name { display: flex; align-items: baseline; gap: 6px; min-width: 0; flex: 1; padding: 0; border: 0; background: transparent; text-align: left; overflow: hidden; }
.w-name b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-name .code { font: 10.5px var(--mono); color: var(--dim); }
button.w-name:hover b { text-decoration: underline; }
.w-del { flex: none; }
.w-quote { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin: 4px 0 0 30px; font-size: 11px; color: var(--dim); }
.w-price { font-size: 15px; color: var(--fg); }
.old-price { color: var(--dim); text-decoration: line-through; text-decoration-thickness: 1px; }
.w-gap { display: flex; align-items: center; gap: 6px; margin: 4px 0 0 30px; font-size: 11px; }
.w-target { width: 84px; height: 22px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--hair); background: transparent; text-align: right; }
.w-target:focus { border-bottom-color: var(--fg); outline: none; }
.under-text { color: var(--signal); }
.w-add { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 12px 16px 16px; }
.w-add h3 { width: 100%; margin: 0; font-size: 11px; }
.w-in { flex: 1 1 110px; min-width: 0; height: 26px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--hair); background: transparent; }
.w-in:focus { border-bottom-color: var(--fg); outline: none; }
.w-err { width: 100%; margin: 0; color: var(--signal); font-size: 11px; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`
