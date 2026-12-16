import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import * as worker from '../worker'

let root: string | undefined
let running: TestWorker | undefined
afterEach(async () => {
  await running?.deactivate()
  running = undefined
  if (root) rmSync(root, { recursive: true, force: true })
})

const FIXTURES = new URL('../../fixtures/bars/', import.meta.url).pathname

test('bars.get: by index entry, none when not listed or no bars folder, missing when the listed file is not there', async () => {
  root = mkdtempSync(join(tmpdir(), 'workbench-bars-'))
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root, klineColors: 'green_up' } }) })
  assert.deepEqual(await running.request('bars.get', { symbol: 'NQ=F', market: null }), { colors: 'green_up', load: { status: 'none' } })

  await running.deactivate()

  cpSync(FIXTURES, join(root, 'bars'), { recursive: true })
  running = await mountWorker(worker, { host: mockHost({ settings: { dataRoot: root } }) })
  const nq = await running.request('bars.get', { symbol: 'NQ=F', market: null })
  assert.equal(nq.colors, 'by_market')
  assert.equal(nq.load.status === 'ok' && nq.load.bars.weekly.last_partial, true)
  assert.deepEqual(await running.request('bars.get', { symbol: 'ZEXB', market: null }), { colors: 'by_market', load: { status: 'none' } })
  assert.deepEqual(await running.request('bars.get', { symbol: '009001', market: null }), { colors: 'by_market', load: { status: 'missing', file: join(root, 'bars', 'A_009001.json') } })
  assert.deepEqual(running.refusals, [])
})
