// Company logos in the panel. Every logo the tabs draw goes through `logo()`, which marks the
// element with its key; this module owns what the worker answered and fills every marked element
// when an answer arrives. Images are data URLs the worker checked; nothing here loads an address.
import type { LogoAnswer, Market, QuoteRequest } from '../protocol'
import { h } from './dom'

const answers = new Map<string, LogoAnswer>()
const wanted = new Map<string, QuoteRequest>()
let asking: ReturnType<typeof setTimeout> | null = null

const ASK_DELAY_MS = 30

const keyOf = (market: Market, symbol: string) => `${market}:${symbol}`

/** The placeholder's text: the first character of a Chinese name, else the first letters of the code. */
export function initials(symbol: string, name: string | null): string {
  const first = name?.trim()[0]
  if (first && /[㐀-鿿]/.test(first)) return first
  const letters = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return letters.slice(0, 2) || '?'
}

function fill(el: HTMLElement, answer: LogoAnswer | undefined): void {
  const text = el.dataset.initials ?? '?'
  if (answer?.state === 'image') {
    el.classList.remove('ph')
    el.replaceChildren(h('img', { src: answer.dataUrl, alt: '', draggable: 'false' }))
  } else {
    el.classList.add('ph')
    el.replaceChildren(text)
  }
}

/** A square logo of the instrument, or its placeholder; `market` null means no source can have one. */
export function logo(market: Market | null, symbol: string, name: string | null, size: 'sm' | 'md' | 'lg' = 'sm'): HTMLElement {
  const el = h('span', { class: `logo ${size}`, 'aria-hidden': 'true' })
  el.dataset.initials = initials(symbol, name)
  if (market === null) {
    fill(el, { state: 'none' })
    return el
  }
  const key = keyOf(market, symbol)
  el.dataset.logo = key
  const answer = answers.get(key)
  fill(el, answer)
  if (!answer || answer.state === 'pending') {
    wanted.set(key, { market, symbol })
    schedule()
  }
  return el
}

function schedule(): void {
  asking ??= setTimeout(() => void ask(), ASK_DELAY_MS)
}

async function ask(): Promise<void> {
  asking = null
  const items = [...wanted.values()]
  wanted.clear()
  if (items.length === 0) return
  try {
    const got = await orca.plugin.request('logos.get', { items })
    for (const [key, answer] of Object.entries(got)) {
      answers.set(key, answer)
      document.querySelectorAll<HTMLElement>(`[data-logo="${CSS.escape(key)}"]`).forEach((el) => fill(el, answer))
    }
  } catch (error) {
    console.warn(`读取公司标志失败：${(error as Error).message}`)
  }
}

/** The worker finished fetching: ask again for every logo still pending. */
export function logosChanged(): void {
  for (const [key, answer] of answers) {
    if (answer.state !== 'pending') continue
    const at = key.indexOf(':')
    wanted.set(key, { market: key.slice(0, at) as Market, symbol: key.slice(at + 1) })
  }
  schedule()
}
