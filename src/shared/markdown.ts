// Markdown to a plain tree the panel turns into DOM with createElement and textContent only.
// There is no HTML node: raw HTML in the source stays literal text. Links and images keep their
// text and address for display; nothing here fetches or navigates.

export type Inline =
  | { t: 'text'; text: string }
  | { t: 'strong'; children: Inline[] }
  | { t: 'em'; children: Inline[] }
  | { t: 'code'; text: string }
  | { t: 'link'; children: Inline[]; href: string }
  | { t: 'image'; alt: string; src: string }

/** A list item and the items indented under it (one level deep; deeper ones join that level). */
export type ListItem = { text: Inline[]; sub: Inline[][] }

export type Align = 'left' | 'center' | 'right' | null

export type Block =
  | { t: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { t: 'para'; children: Inline[] }
  | { t: 'list'; ordered: boolean; items: ListItem[] }
  | { t: 'quote'; children: Block[] }
  | { t: 'code'; text: string }
  | { t: 'table'; head: Inline[][]; align: Align[]; rows: Inline[][][] }
  | { t: 'hr' }

const ESCAPABLE = /\\([\\`*_{}[\]()#+\-.!|<>~])/

/** Inline spans: code, images, links, strong, emphasis; anything else, `<tags>` included, is text. */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = []
  let text = ''
  const flush = () => {
    if (text) out.push({ t: 'text', text })
    text = ''
  }
  let i = 0
  while (i < src.length) {
    const rest = src.slice(i)
    const esc = ESCAPABLE.exec(rest)
    if (esc && esc.index === 0) {
      text += esc[1]
      i += 2
      continue
    }
    const code = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest)
    if (code) {
      flush()
      out.push({ t: 'code', text: code[2].trim() })
      i += code[0].length
      continue
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/.exec(rest)
    if (image) {
      flush()
      out.push({ t: 'image', alt: image[1], src: image[2] })
      i += image[0].length
      continue
    }
    const link = /^\[([^\]]+)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/.exec(rest)
    if (link) {
      flush()
      out.push({ t: 'link', children: parseInline(link[1]), href: link[2] })
      i += link[0].length
      continue
    }
    const strong = /^(\*\*|__)(?=\S)([\s\S]*?\S)\1/.exec(rest)
    if (strong) {
      flush()
      out.push({ t: 'strong', children: parseInline(strong[2]) })
      i += strong[0].length
      continue
    }
    const em = /^(\*|_)(?=\S)([\s\S]*?\S)\1/.exec(rest)
    if (em && !(em[1] === '_' && /\w/.test(src[i - 1] ?? ''))) {
      flush()
      out.push({ t: 'em', children: parseInline(em[2]) })
      i += em[0].length
      continue
    }
    text += src[i]
    i++
  }
  flush()
  return out
}

function cells(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const out: string[] = []
  let cell = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cell += '|'
      i++
    } else if (s[i] === '|') {
      out.push(cell.trim())
      cell = ''
    } else cell += s[i]
  }
  out.push(cell.trim())
  return out
}

const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const LIST_ITEM = /^\s{0,3}([-*+]|\d{1,9}[.)])\s+(.*)$/
const BLOCK_START = /^\s{0,3}(#{1,6}\s|```|~~~|>|([-*_])(\s*\2){2,}\s*$|[-*+]\s|\d{1,9}[.)]\s)/

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }
    const fence = /^\s{0,3}(```|~~~)/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++])
      i++
      blocks.push({ t: 'code', text: body.join('\n') })
      continue
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (heading) {
      blocks.push({ t: 'heading', level: heading[1].length as 1, children: parseInline(heading[2]) })
      i++
      continue
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ t: 'hr' })
      i++
      continue
    }
    if (/^\s{0,3}>/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}>\s?/, ''))
      blocks.push({ t: 'quote', children: parseMarkdown(body.join('\n')) })
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && DELIMITER.test(lines[i + 1])) {
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c): Align => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null))
      i += 2
      const rows: Inline[][][] = []
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        const row = cells(lines[i++])
        rows.push(head.map((_, c) => parseInline(row[c] ?? '')))
      }
      blocks.push({ t: 'table', head: head.map(parseInline), align: head.map((_, c) => align[c] ?? null), rows })
      continue
    }
    const item = LIST_ITEM.exec(line)
    if (item) {
      const ordered = /\d/.test(item[1])
      const items: { text: string; sub: string[] }[] = []
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i])
        const nested = /^\s{2,}([-*+]|\d{1,9}[.)])\s+(.*)$/.exec(lines[i])
        const last = items[items.length - 1]
        if (nested && last) last.sub.push(nested[2])
        else if (m && /\d/.test(m[1]) === ordered) items.push({ text: m[2], sub: [] })
        else if (lines[i].trim() !== '' && /^\s+/.test(lines[i]) && last) {
          if (last.sub.length > 0) last.sub[last.sub.length - 1] += ' ' + lines[i].trim()
          else last.text += ' ' + lines[i].trim()
        } else break
        i++
      }
      blocks.push({ t: 'list', ordered, items: items.map((it) => ({ text: parseInline(it.text), sub: it.sub.map(parseInline) })) })
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() !== '' && !(para.length > 0 && BLOCK_START.test(lines[i]))) {
      if (lines[i].includes('|') && i + 1 < lines.length && DELIMITER.test(lines[i + 1])) break
      para.push(lines[i++].trim())
    }
    blocks.push({ t: 'para', children: parseInline(para.join(' ')) })
  }
  return blocks
}
