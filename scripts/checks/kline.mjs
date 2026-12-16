// Drives the K 线 block under a 研究卡片 header on the real panel and worker (through
// scripts/preview.mjs --drive) and writes one screenshot. Settings come from the environment:
//   KL_OUT=<png>  KL_INTERVAL=weekly|daily  KL_HOVER=<0..1 across the chart, to rest the crosshair there>
// Run with --tab research --file <card with bars>. Fails (non-zero) when the block does not reach the expected state.
const env = process.env
const interval = env.KL_INTERVAL ?? 'weekly'
const hover = env.KL_HOVER === undefined ? null : Number(env.KL_HOVER)

export default async function drive({ evaluate, until, send, shot }) {
  const scope = '.reader'
  await until(`!!document.querySelector('${scope} .kl[data-state]')`)
  if (interval === 'daily') {
    await evaluate(`[...document.querySelectorAll('${scope} .kl .seg button')].find((b) => b.textContent === '日线').click()`)
    await until(`document.querySelector('${scope} .kl .seg button[aria-pressed="true"]')?.textContent === '日线'`)
  }
  if (hover !== null) {
    const box = await evaluate(`(() => { const r = document.querySelector('${scope} .kl-chart').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
    const x = box.x + (box.w - 60) * hover
    const y = box.y + box.h * 0.3
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await until(`document.querySelector('${scope} .kl-legend .kl-date')?.textContent !== ''`)
  }
  await new Promise((ok) => setTimeout(ok, 600))
  const state = await evaluate(`document.querySelector('${scope} .kl')?.dataset.state ?? 'absent'`)
  const legend = await evaluate(`document.querySelector('${scope} .kl-legend')?.innerText ?? ''`)
  const overflow = await evaluate(`document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.kl')].some((k) => k.scrollWidth > k.clientWidth + 1)`)
  console.log(`K 线状态 ${state}；图例 ${legend.replace(/\n/g, ' | ')}；横向溢出 ${overflow}`)
  if (overflow) throw new Error('K 线撑破了布局')
  if (env.KL_OUT) await shot(env.KL_OUT)
}
