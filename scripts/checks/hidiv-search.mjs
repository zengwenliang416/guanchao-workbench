// The 高股息 search through the real panel and worker in headless Chrome. Run it with
//   node scripts/preview.mjs - --tab hidiv --mode passed --root fixtures --drive scripts/checks/hidiv-search.mjs [--frame 520]
// It types as an input method does (composition events, pinyin in the box until the commit) and
// fails with a non-zero exit when what the table shows is wrong. SHOTS=<dir> also saves screenshots.
import { join } from 'node:path'

const shots = process.env.SHOTS ?? null

export default async function check(page) {
  const { evaluate, until, shot } = page
  const view = async () => JSON.parse(await evaluate(`JSON.stringify({
    mode: document.querySelector('.bar .seg button[aria-pressed="true"]')?.firstChild?.textContent,
    input: document.querySelector('.bar input').value,
    codes: [...document.querySelectorAll('tbody.item .code')].map((e) => e.textContent),
    why: [...document.querySelectorAll('.why-line')].map((e) => e.textContent),
    hints: [...document.querySelectorAll('.hidden-hint')].map((e) => e.firstChild.textContent)
  })`))
  const settled = () => until(`!document.querySelector('.wrap .skeleton') && document.querySelector('.foot')?.textContent !== ''`)
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
  const type = async (text) => {
    await evaluate(`(() => {
      const i = document.querySelector('.bar input')
      i.focus()
      i.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
      for (const p of ['chang', "chang'jiang", "chang'jiang'dian'li"]) {
        i.value = p
        i.dispatchEvent(new CompositionEvent('compositionupdate', { data: p }))
        i.dispatchEvent(new InputEvent('input', { data: p, isComposing: true, inputType: 'insertCompositionText' }))
      }
      i.value = ${JSON.stringify(text)}
      i.dispatchEvent(new InputEvent('input', { data: ${JSON.stringify(text)}, isComposing: true, inputType: 'insertCompositionText' }))
      i.dispatchEvent(new CompositionEvent('compositionend', { data: ${JSON.stringify(text)} }))
    })()`)
    await pause(400)
    await settled()
  }
  const press = async (selector, label) => {
    const found = await evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.startsWith(${JSON.stringify(label)})); b?.click(); return !!b })()`)
    if (!found) throw new Error(`没有找到按钮「${label}」`)
    await pause(300)
    await settled()
  }
  const expect = (what, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}：应为 ${JSON.stringify(want)}，实际 ${JSON.stringify(got)}`)
    console.log(`ok ${what}`)
  }

  await until(`document.querySelectorAll('tbody.item').length > 0`)
  await press('.bar .seg button', '仅通过')
  await type('示例能源')
  let v = await view()
  expect('仅通过下搜示例能源：没有行，提示 1 只未通过', [v.codes, v.hints], [[], ['有 1 只匹配但未通过筛选']])
  if (shots) await shot(join(shots, 'hidiv-passed-hint.png'))
  await press('.hidden-hint button', '切到「全部」')
  v = await view()
  expect('点「切到全部」后保留搜索词并显示 900001 和未通过原因', [v.mode, v.input, v.codes, v.why], ['全部', '示例能源', ['900001'], ['股息率TTM<5.5%近3年平均股息率<5%']])
  if (shots) await shot(join(shots, 'hidiv-all-row.png'))

  await type('')
  await press('.bar .seg button', '仅通过')
  await type('电力')
  v = await view()
  expect('仅通过下搜电力：0 行，提示 2 只未通过', [v.codes, v.hints], [[], ['有 2 只匹配但未通过筛选']])
  await press('.bar .seg button', '全部')
  v = await view()
  expect('直接点「全部」：带着搜索词重新查询', v.codes, ['900001', '900003'])

  await type('900001')
  v = await view()
  expect('按代码搜 900001', v.codes, ['900001'])
  await type('00051')
  v = await view()
  expect('代码前导零按文字匹配', v.codes, ['009002'])

  await type('')
  await evaluate(`(() => { const s = document.querySelector('select.pick'); s.value = '银行'; s.dispatchEvent(new Event('change')) })()`)
  await pause(300)
  await settled()
  await type('示例能源')
  v = await view()
  expect('选着「银行」行业时搜示例能源：提示在其他行业', [v.codes, v.hints], [[], ['有 1 只匹配但不在「银行」行业']])
  await press('.hidden-hint button', '清除行业筛选')
  v = await view()
  expect('清除行业后显示 900001', v.codes, ['900001'])
}
