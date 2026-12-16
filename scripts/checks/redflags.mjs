// Drives 高股息's 红旗 column on the real panel and worker (through scripts/preview.mjs --drive):
// checks each row's count against redflags/index.json as the fixtures have it, opens RF_CODE's
// detail, waits for its red-flag table and writes one screenshot. Fails (non-zero) when they differ.
//   RF_OUT=<png: with the detail open>  RF_TABLE_OUT=<png: the table before opening>  RF_CODE=<code to open, default 009002>
// Run with --root pointing at a data root holding fixtures/hidiv and fixtures/redflags.
const env = process.env
const code = env.RF_CODE ?? '009002'
const EXPECTED = { '009002': '2', '900002': '—', '900001': '0', '900003': '—', '009003': '0' }

export default async function drive({ evaluate, until, shot }) {
  await until(`document.querySelectorAll('tbody.item td.rf-cell').length > 0`)
  const cells = await evaluate(`Object.fromEntries([...document.querySelectorAll('tbody.item')].map((b) => [b.querySelector('.code').lastChild.textContent, { text: b.querySelector('td.rf-cell').textContent, red: b.querySelector('td.rf-cell').classList.contains('on') }]))`)
  for (const [c, want] of Object.entries(EXPECTED)) {
    const got = cells[c]
    if (!got) throw new Error(`没有 ${c} 这一行`)
    if (got.text !== want) throw new Error(`${c} 的红旗列是 ${got.text}，应为 ${want}`)
    if (got.red !== (want !== '—' && Number(want) > 0)) throw new Error(`${c} 的红旗数颜色不对`)
  }
  console.log(`红旗列：${JSON.stringify(cells)}`)
  if (env.RF_TABLE_OUT) await shot(env.RF_TABLE_OUT)
  await evaluate(`[...document.querySelectorAll('tbody.item')].find((b) => b.querySelector('.code').lastChild.textContent === ${JSON.stringify(code)}).click()`)
  await until(`!!document.querySelector('.sheet .rf-table')`)
  console.log(`${code} 详情：${await evaluate(`document.querySelectorAll('.sheet .rf-row').length`)} 项检查`)
  await evaluate(`document.querySelector('.sheet .rf-row').click()`)
  if (env.RF_OUT) await shot(env.RF_OUT)
}
