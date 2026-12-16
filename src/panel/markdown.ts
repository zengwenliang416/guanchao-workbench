// Draws a parsed Markdown tree with createElement and text nodes only. Links show their text with
// the address beside it and do not navigate; images show their alt text and are never loaded.
// [事实] style tags become small badges; a paragraph or item led by a warning word becomes a
// warning block; a source line is drawn small; numeric table columns align right.
import { splitCitations } from '../calls/model'
import { isSourceLine, isWarningLead, numericColumns, splitTags } from '../research/outline'
import { parseMarkdown, type Block, type Inline } from '../shared/markdown'
import { h, type Child } from './dom'

/** Draws a `[@HH:MM:SS]` citation (`sec` null when it is not a clock); absent, citations stay plain text. */
export type CiteRenderer = (cite: string, sec: number | null) => Child

const TAG_TITLE = { fact: '事实：直接来自财报或行情', inference: '推断：由事实计算或推理得到', view: '观点：判断，需要定稿', check: '待核对' } as const

function tagged(value: string): Child[] {
  return splitTags(value).map((p) => ('tag' in p ? h('span', { class: `tag-badge ${p.tag}`, title: TAG_TITLE[p.tag] }, p.label) : p.text))
}

function text(value: string, cite?: CiteRenderer): Child[] {
  if (!cite) return tagged(value)
  return splitCitations(value).map((p) => ('cite' in p ? cite(p.cite, p.sec) : tagged(p.text)))
}

export function inline(nodes: Inline[], cite?: CiteRenderer): Child[] {
  return nodes.map((n): Child => {
    switch (n.t) {
      case 'text':
        return text(n.text, cite)
      case 'strong':
        return h('strong', {}, inline(n.children, cite))
      case 'em':
        return h('em', {}, inline(n.children, cite))
      case 'code':
        return h('code', {}, n.text)
      case 'link':
        return h('span', { class: 'md-link', title: n.href }, inline(n.children), n.href ? h('span', { class: 'md-href' }, ` (${n.href})`) : null)
      case 'image':
        return h('span', { class: 'md-img', title: n.src }, `［图片：${n.alt || '无说明'}］`)
    }
  })
}

function block(b: Block, cite?: CiteRenderer): HTMLElement {
  const inline_ = (nodes: Inline[]) => inline(nodes, cite)
  switch (b.t) {
    case 'heading':
      return h(`h${b.level}`, {}, inline_(b.children))
    case 'para':
      if (isWarningLead(b.children)) return h('p', { class: 'warn-block' }, inline_(b.children))
      return h('p', { class: isSourceLine(b.children) ? 'src-line' : '' }, inline_(b.children))
    case 'list':
      return h(
        b.ordered ? 'ol' : 'ul',
        {},
        b.items.map((i) => h('li', { class: isWarningLead(i.text) ? 'warn-block' : '' }, inline_(i.text), i.sub.length > 0 ? h('ul', {}, i.sub.map((s) => h('li', {}, inline_(s)))) : null))
      )
    case 'quote':
      return h('blockquote', {}, b.children.map((c) => block(c, cite)))
    case 'code':
      return h('pre', {}, h('code', {}, b.text))
    case 'hr':
      return h('hr')
    case 'table': {
      const numeric = numericColumns(b.rows, b.head.length)
      const style = (i: number) => (b.align[i] ? `text-align:${b.align[i]}` : numeric[i] ? 'text-align:right' : undefined)
      return h(
        'div',
        { class: 'md-table' },
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, b.head.map((c, i) => h('th', { style: style(i) }, inline_(c))))),
          h('tbody', {}, b.rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { style: style(i), class: numeric[i] ? 'num' : '' }, inline_(c))))))
        )
      )
    }
  }
}

export function renderBlocks(blocks: readonly Block[], cite?: CiteRenderer): HTMLElement[] {
  return blocks.map((b) => block(b, cite))
}

export function renderMarkdown(source: string): HTMLElement {
  return h('article', { class: 'md' }, renderBlocks(parseMarkdown(source)))
}
