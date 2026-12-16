// calls/index.json and each call's transcript (the .json beside the .md the index names), checked
// once where they are read. Every rule for reading the two files lives here: which md header lines
// the json already covers, how the source type is read, and which filter an operator line joins.
import type { CallMetaLine, CallSection, CallSegment, CallsData, CallSourceType, CallSummary, CallTranscript, Known } from '../protocol'
import { parseJson, Reader } from '../shared/check'
import { relativeFileProblem } from '../research/model'
import { parseTime } from '../shared/time'

const SECTIONS: readonly CallSection[] = ['operator', 'prepared', 'qa']
const SOURCE_TYPES: readonly CallSourceType[] = ['official', 'third_party']

function known<T extends string>(raw: string, values: readonly T[]): Known<T> {
  return values.includes(raw as T) ? { known: true, value: raw as T } : { known: false, raw }
}

export function readCallsIndex(file: string, text: string): CallsData {
  const r = new Reader(file)
  const items = r.arr(parseJson(file, text), '').map((v, i) => {
    const o = r.obj(v, `[${i}]`)
    const target = r.str(o.file, `[${i}].file`)
    return {
      ticker: r.str(o.ticker, `[${i}].ticker`),
      period: r.str(o.period, `[${i}].period`),
      call_date: r.str(o.call_date, `[${i}].call_date`),
      file: target,
      generated_at: r.optStr(o.generated_at, `[${i}].generated_at`),
      fileProblem: relativeFileProblem(target),
      summary_file: r.optStr(o.summary_file, `[${i}].summary_file`)
    }
  })
  return { items }
}

/** The newest `generated_at` in the index: the data time the tab shows. */
export function callsAsOf(data: CallsData): string | null {
  return data.items.map((i) => i.generated_at).filter((t): t is string => t !== null && parseTime(t) !== null).sort((a, b) => parseTime(b)!.getTime() - parseTime(a)!.getTime())[0] ?? null
}

/** The structured transcript named by an index `file`: the same name with .json for .md. */
export function transcriptFile(mdFile: string): string {
  return mdFile.replace(/\.md$/i, '.json')
}

/** `- 标签：值` lines in the md's header (before the first `## `); a line without `：` has a null label. */
export function mdHeaderLines(md: string): CallMetaLine[] {
  const head = md.split(/\n## /)[0]
  return head
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => {
      const body = line.slice(2).trim()
      const at = body.indexOf('：')
      return at > 0 ? { label: body.slice(0, at).trim(), value: body.slice(at + 1).trim() } : { label: null, value: body }
    })
}

/** The source type the md's `来源：` line states, for a json that has no `source_type`. */
function mdSourceType(lines: CallMetaLine[]): { type: Known<CallSourceType>; label: string | null } | null {
  const line = lines.find((l) => l.label === '来源')
  if (!line) return null
  const [kind, ...rest] = line.value.split('；')
  const label = rest.join('；').trim() || null
  if (kind.startsWith('第三方转播')) return { type: { known: true, value: 'third_party' }, label }
  if (kind.startsWith('公司官方回放')) return { type: { known: true, value: 'official' }, label }
  return { type: { known: false, raw: kind.trim() }, label }
}

/** md header lines the transcript already shows elsewhere: from the json, or (`来源`) read into the source type and label. */
function shownElsewhere(label: string | null, t: Pick<CallTranscript, 'source_title'>): boolean {
  switch (label) {
    case '电话会日期':
    case '来源 URL':
    case '音频时长':
    case '转写模型':
    case '生成时间':
    case '来源':
      return true
    case '来源标题 / 发布者':
      return t.source_title !== null
    default:
      return false
  }
}

/**
 * Reads the transcript json; `md` is the human copy's text (null when it is not there), whose header
 * supplies what the json lacks. Facts both state are read from the json.
 */
export function readTranscript(file: string, text: string, md: string | null): CallTranscript {
  const r = new Reader(file)
  const o = r.obj(parseJson(file, text), '')
  const segments: CallSegment[] = r.arr(o.segments, 'segments').map((v, i) => {
    const s = r.obj(v, `segments[${i}]`)
    return {
      start: r.num(s.start, `segments[${i}].start`),
      end: r.num(s.end, `segments[${i}].end`),
      text: r.str(s.text, `segments[${i}].text`),
      section: known(r.str(s.section, `segments[${i}].section`), SECTIONS)
    }
  })
  const lines = md === null ? [] : mdHeaderLines(md)
  const jsonType = r.optStr(o.source_type, 'source_type')
  const fromMd = jsonType === null ? mdSourceType(lines) : null
  const source_title = r.optStr(o.source_title, 'source_title')
  const uploader = r.optStr(o.source_uploader, 'source_uploader')
  const base = {
    ticker: r.str(o.ticker, 'ticker'),
    period: r.str(o.period, 'period'),
    call_date: r.str(o.call_date, 'call_date'),
    source_url: r.optStr(o.source_url, 'source_url'),
    duration_sec: r.optNum(o.duration_sec, 'duration_sec'),
    model: r.optStr(o.model, 'model'),
    generated_at: r.optStr(o.generated_at, 'generated_at'),
    source_type: jsonType !== null ? known(jsonType, SOURCE_TYPES) : (fromMd?.type ?? null),
    source_label: jsonType !== null ? r.optStr(o.source_label, 'source_label') : (fromMd?.label ?? null),
    source_title: source_title === null ? null : uploader ? `${source_title} / ${uploader}` : source_title
  }
  return { ...base, extra: lines.filter((l) => !shownElsewhere(l.label, base)), hasMd: md !== null, segments }
}

// ---- filter and search -----------------------------------------------------------------------

export type CallFilter = 'all' | 'prepared' | 'qa'
/** Which filter shows a segment besides 全部; null for an unknown section, shown only under 全部. */
export type Category = 'prepared' | 'qa' | null

/** An operator line joins the part it sits in: 公司发言 before the first Q&A segment, 问答 from it on. */
export function categories(segments: readonly CallSegment[]): Category[] {
  const firstQa = segments.findIndex((s) => s.section.known && s.section.value === 'qa')
  return segments.map((s, i) => {
    if (!s.section.known) return null
    switch (s.section.value) {
      case 'prepared':
        return 'prepared'
      case 'qa':
        return 'qa'
      case 'operator':
        return firstQa >= 0 && i > firstQa ? 'qa' : 'prepared'
    }
  })
}

export function inFilter(filter: CallFilter, category: Category): boolean {
  return filter === 'all' || filter === category
}

export type Match = { segment: number; from: number; to: number }

/** Every case-insensitive occurrence of `query` in the segments `shown` lets through, in reading order. */
export function findMatches(texts: readonly string[], query: string, shown: (segment: number) => boolean): Match[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return []
  const out: Match[] = []
  texts.forEach((text, segment) => {
    if (!shown(segment)) return
    const hay = text.toLowerCase()
    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) out.push({ segment, from: at, to: at + needle.length })
  })
  return out
}

/** Seconds as `HH:MM:SS`. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

// ---- summary citations -----------------------------------------------------------------------

export type SummaryPart = { text: string } | { cite: string; sec: number | null }

const CITE = /\[@([^\]\n]{0,16})\]/g

/** `HH:MM:SS` as seconds; null for anything else. */
export function parseClock(value: string): number | null {
  const m = /^(\d{2}):([0-5]\d):([0-5]\d)$/.exec(value.trim())
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null
}

/** Text split around `[@HH:MM:SS]` citations; a citation that is not a clock has `sec` null. */
export function splitCitations(text: string): SummaryPart[] {
  const out: SummaryPart[] = []
  let at = 0
  for (const m of text.matchAll(CITE)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ cite: m[1], sec: parseClock(m[1]) })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

/**
 * The segment a citation of `sec` points to: the last one whose start, in whole seconds as the
 * transcript shows it, is at or before it; null past the audio's end or before the first segment.
 */
export function citedSegment(segments: readonly CallSegment[], durationSec: number | null, sec: number | null): number | null {
  if (sec === null || (durationSec !== null && sec > durationSec)) return null
  let found: number | null = null
  for (let i = 0; i < segments.length && Math.floor(segments[i].start) <= sec; i++) found = i
  return found
}

export type CallPage = 'summary' | 'transcript'

/** The page a call opens on: its summary when there is one to show. */
export function firstPage(summary: CallSummary): CallPage {
  return summary.status === 'ok' ? 'summary' : 'transcript'
}
