import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { FormatError } from '../shared/check'
import { confine } from '../shared/files'
import { categories, citedSegment, findMatches, firstPage, inFilter, parseClock, readCallsIndex, readTranscript, splitCitations, transcriptFile } from './model'

const FIXTURES = new URL('../../fixtures/calls/', import.meta.url).pathname
const fixture = (name: string) => readFileSync(join(FIXTURES, name), 'utf8')

test('reads the index, refusing paths outside the calls folder, and names a wrong field', () => {
  const index = readCallsIndex('index.json', fixture('index.json'))
  assert.deepEqual(index.items.map((i) => i.fileProblem), [null, null, '不能包含 ..'])
  assert.match(readCallsIndex('i', JSON.stringify([{ ticker: 'A', period: 'Q', call_date: 'd', file: '/etc/x.md' }])).items[0].fileProblem ?? '', /绝对路径/)
  assert.throws(() => readCallsIndex('index.json', JSON.stringify([{ ticker: 'QOVR', period: 'FY27Q3', file: 'x.md' }])), (e: unknown) => e instanceof FormatError && e.field === '[0].call_date')
})

test('reads a transcript: unknown sections kept raw, the source type from the md when the json has none', () => {
  const t = readTranscript('QOVR_FY27Q3.json', fixture('QOVR_FY27Q3.json'), fixture('QOVR_FY27Q3.md'))
  assert.deepEqual(t.segments.map((s) => (s.section.known ? s.section.value : `?${s.section.raw}`)), ['operator', 'prepared', 'qa', 'operator', '?closing'])
  assert.deepEqual(t.source_type, { known: true, value: 'third_party' })
  assert.equal(t.source_label, '示例直播转播（虚构公司、虚构内容）')
  assert.deepEqual(t.extra, [{ label: '分段', value: 'Operator / 公司发言 / 问答 按关键词粗分，未区分具体说话人' }])

  const json = JSON.parse(fixture('QOVR_FY27Q3.json'))
  const official = readTranscript('x.json', JSON.stringify({ ...json, source_type: 'official', source_label: '官方回放' }), fixture('QOVR_FY27Q3.md'))
  assert.deepEqual([official.source_type, official.source_label], [{ known: true, value: 'official' }, '官方回放'])
  assert.equal(readTranscript('x.json', JSON.stringify(json), null).source_type, null)
  json.segments[1].start = '4'
  assert.throws(() => readTranscript('x.json', JSON.stringify(json), null), (e: unknown) => e instanceof FormatError && e.file === 'x.json' && e.field === 'segments[1].start')
})

test('filters by part, operator joining the part it sits in, and finds every match case-insensitively', () => {
  const t = readTranscript('x.json', fixture('QOVR_FY27Q3.json'), null)
  const cats = categories(t.segments)
  assert.deepEqual(cats, ['prepared', 'prepared', 'qa', 'qa', null])
  const texts = t.segments.map((s) => s.text)
  const all = findMatches(texts, 'starforge', () => true)
  assert.deepEqual(all, [
    { segment: 1, from: 28, to: 37 },
    { segment: 2, from: 0, to: 9 },
    { segment: 2, from: 28, to: 37 }
  ])
  assert.deepEqual(findMatches(texts, ' Starforge ', (i) => inFilter('qa', cats[i])).map((m) => m.segment), [2, 2])
  assert.deepEqual(findMatches(texts, 'thank', (i) => inFilter('prepared', cats[i])), [])
  assert.deepEqual(findMatches(texts, '   ', () => true), [])
})

test('refuses a transcript reached through a symlink out of the calls folder', async () => {
  const root = mkdtempSync(join(tmpdir(), 'calls-'))
  try {
    mkdirSync(join(root, 'calls'))
    writeFileSync(join(root, 'secret.json'), '{}')
    symlinkSync(join(root, 'secret.json'), join(root, 'calls', 'LEAK_Q1.json'))
    assert.equal(transcriptFile('LEAK_Q1.md'), 'LEAK_Q1.json')
    assert.deepEqual(await confine(join(root, 'calls'), transcriptFile('LEAK_Q1.md'), '.json'), { status: 'rejected', reason: '链接指向了 calls 目录以外' })
    assert.deepEqual(await confine(join(root, 'calls'), '../secret.json', '.json'), { status: 'rejected', reason: '不能包含 ..' })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('parses citations, single and back to back, and marks ones that are not a clock', () => {
  assert.deepEqual(splitCitations('收入 +66% [@00:05:07]'), [{ text: '收入 +66% ' }, { cite: '00:05:07', sec: 307 }])
  assert.deepEqual(splitCitations('[@00:05:07][@00:31:12]。'), [{ cite: '00:05:07', sec: 307 }, { cite: '00:31:12', sec: 1872 }, { text: '。' }])
  assert.deepEqual(splitCitations('[@5:07] [@00:61:00] [@]').filter((p) => 'cite' in p), [
    { cite: '5:07', sec: null },
    { cite: '00:61:00', sec: null },
    { cite: '', sec: null }
  ])
  assert.deepEqual(splitCitations('没有引用 [事实]'), [{ text: '没有引用 [事实]' }])
})

test('maps a citation to the last segment starting at or before it, as the transcript shows the time', () => {
  const t = readTranscript('x.json', fixture('QOVR_FY27Q3.json'), null)
  assert.equal(citedSegment(t.segments, t.duration_sec, parseClock('00:00:00')), 0)
  assert.equal(citedSegment(t.segments, t.duration_sec, parseClock('00:00:04')), 1)
  assert.equal(citedSegment(t.segments, t.duration_sec, parseClock('00:00:12')), 2)
  assert.equal(citedSegment([{ ...t.segments[0], start: 138.6 }], null, parseClock('00:02:18')), 0)
  assert.equal(citedSegment(t.segments, t.duration_sec, parseClock('00:00:31')), null)
  assert.equal(citedSegment(t.segments.slice(1), t.duration_sec, parseClock('00:00:01')), null)
  assert.equal(citedSegment(t.segments, t.duration_sec, null), null)
})

test('opens the summary when there is one, else the transcript', () => {
  assert.equal(firstPage({ status: 'ok', file: 'a.summary.md', markdown: '# x' }), 'summary')
  assert.equal(firstPage({ status: 'none' }), 'transcript')
  assert.equal(firstPage({ status: 'missing', file: '/d/calls/a.summary.md' }), 'transcript')
  assert.equal(firstPage({ status: 'rejected', file: '../a.md', reason: '不能包含 ..' }), 'transcript')
})
