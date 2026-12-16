// Checks a parsed JSON file once, where it is read, and names the file and field that is wrong.

export class FormatError extends Error {
  readonly code = 'format'
  readonly file: string
  readonly field: string | null

  constructor(file: string, field: string | null, message: string) {
    super(message)
    this.file = file
    this.field = field
  }
}

type Obj = Record<string, unknown>

const describe = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? '数组' : typeof v === 'object' ? '对象' : typeof v === 'string' ? `文本 "${v.slice(0, 20)}"` : `${typeof v} ${String(v)}`)

/** Reads fields of one file; each method throws a FormatError naming `path` when the value has the wrong type. Absent keys read as null where null is allowed. */
export class Reader {
  readonly file: string

  constructor(file: string) {
    this.file = file
  }

  fail(path: string, message: string): never {
    throw new FormatError(this.file, path || null, message)
  }

  private want(path: string, v: unknown, what: string): never {
    return this.fail(path, v === undefined ? `缺少这个字段（应为${what}）` : `应为${what}，实际是${describe(v)}`)
  }

  obj(v: unknown, path: string): Obj {
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Obj
    return this.want(path, v, '对象')
  }

  optObj(v: unknown, path: string): Obj | null {
    return v === null || v === undefined ? null : this.obj(v, path)
  }

  arr(v: unknown, path: string): unknown[] {
    if (Array.isArray(v)) return v
    return this.want(path, v, '数组')
  }

  str(v: unknown, path: string): string {
    if (typeof v === 'string') return v
    return this.want(path, v, '文本')
  }

  optStr(v: unknown, path: string): string | null {
    return v === null || v === undefined ? null : this.str(v, path)
  }

  num(v: unknown, path: string): number {
    if (typeof v === 'number' && Number.isFinite(v)) return v
    return this.want(path, v, '数字')
  }

  /** Text, or a number as its text; null when absent. */
  optScalar(v: unknown, path: string): string | null {
    return typeof v === 'number' && Number.isFinite(v) ? String(v) : this.optStr(v, path)
  }

  optNum(v: unknown, path: string): number | null {
    return v === null || v === undefined ? null : this.num(v, path)
  }

  optInt(v: unknown, path: string, min: number, max: number): number | null {
    const n = this.optNum(v, path)
    if (n !== null && (!Number.isInteger(n) || n < min || n > max)) this.fail(path, `应为 ${min} 到 ${max} 的整数或 null，实际是 ${n}`)
    return n
  }

  optBool(v: unknown, path: string): boolean | null {
    if (v === null || v === undefined) return null
    if (typeof v === 'boolean') return v
    return this.want(path, v, 'true/false 或 null')
  }

  strList(v: unknown, path: string): string[] {
    if (v === null || v === undefined) return []
    return this.arr(v, path).map((x, i) => this.str(x, `${path}[${i}]`))
  }

  /** A time string Date can read. */
  time(v: unknown, path: string): string {
    const s = this.str(v, path)
    if (Number.isNaN(Date.parse(s))) this.fail(path, `不是能识别的时间："${s}"`)
    return s
  }

  /** `{ name: description }`; null when absent. */
  definitions(v: unknown, path: string): Record<string, string> | null {
    const o = this.optObj(v, path)
    if (!o) return null
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, this.str(x, `${path}.${k}`)]))
  }
}

/** Parses JSON text, turning a syntax error into a FormatError for `file`. */
export function parseJson(file: string, text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new FormatError(file, null, `不是合法的 JSON：${(error as Error).message}`)
  }
}
