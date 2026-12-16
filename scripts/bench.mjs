// Times loading and querying a screening CSV the way the worker does. Reads only.
// Usage: node scripts/bench.mjs [csv] [runs]   (Node 22.6+ for TypeScript type stripping)
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (error) {
    if (!specifier.startsWith('.') || /\\.[cm]?[jt]sx?$/.test(specifier)) throw error
    return next(specifier + '.ts', context)
  }
}`)
)

const { loadDataset } = await import('../src/hidiv/model.ts')
const { DEFAULT_SORT } = await import('../src/hidiv/view.ts')
const csv = process.argv[2] ?? join(homedir(), 'guanchao-data/hidiv/hidiv_latest.csv')
const jsonFile = csv.replace(/\.csv$/i, '.json')
const runs = Number(process.argv[3] ?? 5)
const json = (() => {
  try {
    return readFileSync(csv.replace(/\.csv$/i, '.json'), 'utf8')
  } catch {
    return null
  }
})()
const ms = (f) => {
  const t = performance.now()
  const out = f()
  return [performance.now() - t, out]
}
const load = []
const query = []
for (let i = 0; i < runs; i++) {
  const [a, data] = ms(() => loadDataset(csv, readFileSync(csv, 'utf8'), jsonFile, json))
  const [b, result] = ms(() => data.query({ mode: 'all', search: '', industry: '', sort: DEFAULT_SORT, page: 0, pageSize: 100 }))
  load.push(a)
  query.push(b)
  if (i === 0) console.log(`rows=${data.rows.length} passed=${data.meta.passed} matched=${result.matched} json=${json !== null}`)
}
const fmt = (xs) => `min ${Math.min(...xs).toFixed(1)} / median ${xs.toSorted((x, y) => x - y)[xs.length >> 1].toFixed(1)} / max ${Math.max(...xs).toFixed(1)} ms`
console.log(`load  (read+parse+build): ${fmt(load)}`)
console.log(`query (all, sort 股息率TTM, page 1): ${fmt(query)}`)
