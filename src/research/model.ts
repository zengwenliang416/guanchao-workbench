// research/index.json, checked once where it is read, and which card files it may name.
import type { ResearchData } from '../protocol'
import { parseJson, Reader } from '../shared/check'
import { parseTime } from '../shared/time'

/** Why `file`, as written in an index, may not be opened from its directory as an `ext` file; null when it may. */
export function relativeFileProblem(file: string, ext: '.md' | '.json' = '.md'): string | null {
  if (file.trim() === '') return '文件名是空的'
  if (/^[a-zA-Z]:/.test(file) || file.startsWith('/') || file.startsWith('\\')) return '不能是绝对路径'
  if (file.split(/[\\/]/).some((part) => part === '..')) return '不能包含 ..'
  if (!file.toLowerCase().endsWith(ext)) return `只能是 ${ext} 文件`
  return null
}

export function readResearchIndex(file: string, text: string): ResearchData {
  const r = new Reader(file)
  const items = r.arr(parseJson(file, text), '').map((v, i) => {
    const o = r.obj(v, `[${i}]`)
    const target = r.str(o.file, `[${i}].file`)
    return {
      code: r.str(o.code, `[${i}].code`),
      name: r.str(o.name, `[${i}].name`),
      updated: r.optStr(o.updated, `[${i}].updated`),
      one_liner: r.optStr(o.one_liner, `[${i}].one_liner`),
      file: target,
      fileProblem: relativeFileProblem(target)
    }
  })
  return { items }
}

/** The newest `updated` among the cards: what the tab strip shows as the data time. */
export function researchAsOf(data: ResearchData): string | null {
  return data.items.map((i) => i.updated).filter((u): u is string => u !== null && parseTime(u) !== null).sort((a, b) => parseTime(b)!.getTime() - parseTime(a)!.getTime())[0] ?? null
}

