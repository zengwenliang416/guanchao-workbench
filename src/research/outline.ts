// How a research card is read for display: its title and lead, the `##` sections the reader can
// jump between, which section is the conclusion, which paragraphs are warnings, the [事实] style
// tags, and the trailing source list. Every recognition rule lives here. Pure: no DOM.
import type { Block, Inline } from '../shared/markdown'
import type { Market } from '../protocol'

export type TagKind = 'fact' | 'inference' | 'view' | 'check'

const TAG_KIND: Record<string, TagKind> = { 事实: 'fact', 推断: 'inference', 观点: 'view', 待核对: 'check' }

/** `[事实]`, `[推断]`, `[观点]`, `[待核对]` and variants such as `[事实+推断]` or `[事实，10-Q]`. */
const TAG = /\[(事实|推断|观点|待核对)([^\][\n]{0,48})\]/g

export type TextPart = { text: string } | { tag: TagKind; label: string }

/** Text with its tags cut out as their own parts; a combined tag takes the kind of its first word. */
export function splitTags(text: string): TextPart[] {
  const out: TextPart[] = []
  let at = 0
  for (const m of text.matchAll(TAG)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ tag: TAG_KIND[m[1]], label: `${m[1]}${m[2]}` })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}

export function plainText(nodes: readonly Inline[]): string {
  return nodes.map((n) => (n.t === 'text' || n.t === 'code' ? n.text : n.t === 'image' ? n.alt : plainText(n.children))).join('')
}

/** Titles or leading words that mark a block as a warning: what would prove the thesis wrong, vetoes, risks. */
const WARNING = /thesis\s*stop|证伪|认错|止损|风险/i
const CONCLUSION = /^(一页)?结论|^summary|^要点/i
const SOURCES = /^\s*(来源|数据来源|参考)\s*[：:]/

/** A paragraph or list item is a warning when its opening bold words say so. */
export function isWarningLead(nodes: Inline[]): boolean {
  const first = nodes.find((n) => !(n.t === 'text' && n.text.trim() === ''))
  return first?.t === 'strong' && WARNING.test(plainText(first.children))
}

export type SectionKind = 'conclusion' | 'warning' | 'normal'

export type Section = { id: string; title: Inline[]; label: string; kind: SectionKind; blocks: Block[] }

export type Outline = {
  title: string | null
  /** Blocks before the first `##` other than the `#` title (usually the card's note on method). */
  lead: Block[]
  sections: Section[]
  /** The card's closing source line split into entries; null when it has none. */
  sources: string[] | null
}

/** `## 3. Moat｜护城河（…）` reads `3. 护城河` in the section strip: the number, then the Chinese half of a bilingual title, without the bracketed note. */
export function shortLabel(title: string): string {
  const number = /^\s*(\d+)[.、]\s*/.exec(title)
  let rest = number ? title.slice(number[0].length) : title
  const bilingual = rest.split(/[｜|]/)
  if (bilingual.length > 1) rest = bilingual[bilingual.length - 1]
  rest = rest.replace(/[（(][^）)]*[）)]/g, '').trim()
  return number ? `${number[1]}. ${rest}` : rest
}

export function outline(blocks: readonly Block[]): Outline {
  let title: string | null = null
  const lead: Block[] = []
  const sections: Section[] = []
  for (const b of blocks) {
    if (b.t === 'heading' && b.level === 1 && title === null && sections.length === 0) {
      title = plainText(b.children)
      continue
    }
    if (b.t === 'heading' && b.level === 2) {
      const text = plainText(b.children)
      sections.push({ id: `s${sections.length}`, title: b.children, label: shortLabel(text), kind: CONCLUSION.test(text.trim()) ? 'conclusion' : WARNING.test(text) ? 'warning' : 'normal', blocks: [] })
      continue
    }
    ;(sections.length > 0 ? sections[sections.length - 1].blocks : lead).push(b)
  }
  let sources: string[] | null = null
  const lastBlocks = sections.length > 0 ? sections[sections.length - 1].blocks : lead
  const last = lastBlocks[lastBlocks.length - 1]
  if (last?.t === 'para' && SOURCES.test(plainText(last.children))) {
    lastBlocks.pop()
    sources = plainText(last.children)
      .replace(SOURCES, '')
      .split(/[；;]|、(?=[A-Za-z0-9一-龥])/)
      .map((s) => s.trim().replace(/[。.]$/, ''))
      .filter(Boolean)
  }
  if (sections.length > 0 && sections[0].kind === 'conclusion') return { title, lead, sections, sources }
  const at = sections.findIndex((s) => s.kind === 'conclusion')
  if (at > 0) sections.unshift(...sections.splice(at, 1))
  return { title, lead, sections, sources }
}

/** A paragraph that only cites where a table or claim came from, drawn small. */
export function isSourceLine(nodes: Inline[]): boolean {
  return SOURCES.test(plainText(nodes))
}

/** The market a card's code is quoted in: six digits are A shares, a ticker of letters is US. */
export function cardMarket(code: string): Market | null {
  if (/^\d{6}$/.test(code.trim())) return 'A'
  if (/^[A-Z][A-Z.]{0,5}$/.test(code.trim())) return 'US'
  return null
}

const NUMERIC_CELL = /^[+\-−–]?[$¥]?[\d,]+(\.\d+)?\s*(%|亿|万|倍|x|bp|GWh)?\**(（[^）]*）)?$/i
const EMPTY_CELL = /^[—\-–]?$/

/** Columns whose filled cells are mostly numbers, to right-align; a column the Markdown aligns itself keeps that. */
export function numericColumns(rows: readonly (readonly Inline[])[][], columns: number): boolean[] {
  return Array.from({ length: columns }, (_, c) => {
    const cells = rows.map((r) => plainText(r[c] ?? []).trim()).filter((t) => !EMPTY_CELL.test(t))
    return cells.length > 0 && cells.filter((t) => NUMERIC_CELL.test(t)).length * 2 >= cells.length
  })
}

/** The section the reader shows: the one with `id`, else the first (the conclusion when the card has one). */
export function pickSection(o: Outline, id: string | null): Section | null {
  return o.sections.find((s) => s.id === id) ?? o.sections[0] ?? null
}
