// How a table cell reads on screen, by column kind.
import type { ColumnKind } from '../protocol'

const NUMBER_KINDS: ReadonlySet<ColumnKind> = new Set(['number', 'int', 'percent', 'yuan', 'yi'])

const formats = {
  two: new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  upToThree: new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 3 }),
  int: new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
}

export type Shown = { text: string; empty: boolean; negative: boolean; numeric: boolean }

/** A cell as the table shows it. `yuan` reads in 亿元 without the unit, which the column header carries. */
export function formatCell(kind: ColumnKind, value: string): Shown {
  const numeric = NUMBER_KINDS.has(kind)
  if (value.trim() === '') return { text: '—', empty: true, negative: false, numeric }
  if (kind === 'bool') return { text: /^(true|1)$/i.test(value.trim()) ? '是' : '否', empty: false, negative: false, numeric: false }
  if (!numeric) return { text: value, empty: false, negative: false, numeric: false }
  const n = Number(value)
  if (!Number.isFinite(n)) return { text: value, empty: false, negative: false, numeric: false }
  const text =
    kind === 'percent'
      ? `${formats.two.format(n * 100)}%`
      : kind === 'yuan'
        ? formats.two.format(n / 1e8)
        : kind === 'yi'
          ? formats.two.format(n)
          : kind === 'int'
            ? formats.int.format(n)
            : formats.upToThree.format(n)
  return { text, empty: false, negative: n < 0, numeric: true }
}
