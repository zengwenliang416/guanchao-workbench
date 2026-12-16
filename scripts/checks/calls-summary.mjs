// The 电话会 summary through the real panel and worker in headless Chrome: every citation resolves,
// a click opens the transcript at the cited segment (clearing a filter that hides it) and
// 返回总结 restores the summary's scroll. Run it with
//   node scripts/preview.mjs - --tab calls --call QOVR_FY27Q3.md --filter qa --drive scripts/checks/calls-summary.mjs
// It exits non-zero when something is wrong.
export default async function check({ evaluate, until }) {
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
  const fail = (message) => {
    throw new Error(message)
  }
  await until(`document.querySelector('.cl-summary .cite') || document.querySelector('.cl-nosum')`)
  const page = () => evaluate(`document.querySelector('.cl-pane').dataset.page`)
  if ((await page()) !== 'summary') fail(`有总结时应先打开「总结」，实际 ${await page()}`)
  const [good, bad] = await evaluate(`[document.querySelectorAll('.cl-summary button.cite').length, document.querySelectorAll('.cl-summary .cite.bad').length]`)
  console.log(`引用 ${good} 处能跳转，${bad} 处失效`)
  if (good === 0) fail('总结里没有能跳转的引用')
  const toSeconds = (c) => c.split(':').reduce((n, x) => n * 60 + Number(x), 0)
  let cleared = 0
  for (let k = 0; k < good; k++) {
    const before = await evaluate(`(() => { const p = document.querySelector('.cl-pane'); p.scrollTop = Math.min(p.scrollHeight, 300 + ${k} * 37); return p.scrollTop })()`)
    const res = await evaluate(`(() => {
      const filter = document.querySelector('.cl-body').dataset.filter
      const b = document.querySelectorAll('.cl-summary button.cite')[${k}]
      const cite = b.textContent
      b.click()
      const row = document.querySelector('.cl-seg.flash')
      const r = row?.getBoundingClientRect()
      return { cite, filter, after: document.querySelector('.cl-body').dataset.filter, page: document.querySelector('.cl-pane').dataset.page,
        ts: row?.querySelector('.ts').textContent, next: row?.nextElementSibling?.querySelector('.ts')?.textContent ?? null,
        shown: !!row && getComputedStyle(row).display !== 'none', inView: !!r && r.top >= 0 && r.bottom <= innerHeight,
        back: !document.querySelector('.cl-back').hidden }
    })()`)
    const at = toSeconds(res.cite)
    if (res.page !== 'transcript' || !res.shown || !res.inView || !res.back) fail(`${res.cite}：没有在文字稿里显示目标段 ${JSON.stringify(res)}`)
    if (toSeconds(res.ts) > at || (res.next && toSeconds(res.next) <= at && res.next !== res.ts)) fail(`${res.cite} 跳到了 ${res.ts}`)
    if (res.filter !== res.after) cleared++
    await evaluate(`document.querySelector('.cl-back').click()`)
    const restored = await evaluate(`[document.querySelector('.cl-pane').dataset.page, document.querySelector('.cl-pane').scrollTop]`)
    if (restored[0] !== 'summary' || Math.abs(restored[1] - before) > 1) fail(`${res.cite}：返回总结后应回到滚动位置 ${before}，实际 ${JSON.stringify(restored)}`)
    await evaluate(`[...document.querySelectorAll('.cl-bar .seg button')].find((b) => b.textContent.startsWith('问答')).click()`)
    await pause(10)
  }
  console.log(`ok 全部 ${good} 处引用都跳到 start ≤ 引用时间的最后一段，并能返回总结原位置；其中 ${cleared} 次清掉了挡住目标的筛选`)
  if (bad > 0) fail(`有 ${bad} 处引用失效`)
}
