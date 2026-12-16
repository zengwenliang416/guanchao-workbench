// Tiny DOM helpers every tab draws with. Text always goes in as text nodes, never as HTML.

export type Child = Node | string | number | false | null | undefined | Child[]
export type Props = Record<string, string | number | boolean | null | undefined | EventListener>

export function add(el: Element, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    if (Array.isArray(child)) add(el, child)
    else el.append(child instanceof Node ? child : String(child))
  }
}

export function h(tag: string, props: Props = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value)
    else if (key === 'class') el.className = String(value)
    else el.setAttribute(key, value === true ? '' : String(value))
  }
  add(el, children)
  return el
}

const SVG = 'http://www.w3.org/2000/svg'

/** A stroke icon from our own fixed path data. */
export function icon(name: keyof typeof ICONS): SVGElement {
  const el = document.createElementNS(SVG, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) el.setAttribute(k, v)
  for (const shape of ICONS[name]) {
    const [tag, attrs] = shape
    const node = document.createElementNS(SVG, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
    el.append(node)
  }
  return el
}

type Shape = readonly [string, Record<string, string | number>]

export const ICONS = {
  refresh: [['path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }], ['path', { d: 'M21 3v6h-6' }]],
  search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', { d: 'm20 20-3.5-3.5' }]],
  chart: [['path', { d: 'M3 3v18h18' }], ['rect', { x: 7, y: 12, width: 3, height: 6, rx: 1 }], ['rect', { x: 12, y: 8, width: 3, height: 10, rx: 1 }], ['rect', { x: 17, y: 5, width: 3, height: 13, rx: 1 }]],
  alert: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v6' }], ['path', { d: 'M12 16.5v.5' }]],
  close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
  back: [['path', { d: 'm15 18-6-6 6-6' }]],
  file: [['path', { d: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z' }], ['path', { d: 'M14 3v5h5' }]],
  calendar: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', { d: 'M3 10h18M8 3v4M16 3v4' }]]
} satisfies Record<string, readonly Shape[]>

export const count = new Intl.NumberFormat('zh-CN')
