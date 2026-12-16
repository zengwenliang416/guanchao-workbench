// File access for the worker: change stamps, optional reads, and paths confined to one directory.
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, join, sep } from 'node:path'
import { relativeFileProblem } from '../research/model'

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code
}

/** `mtime:size`, or `none` when the file does not exist; a change in either means re-read. */
export async function stamp(path: string): Promise<string> {
  try {
    const s = await stat(path)
    return `${s.mtimeMs}:${s.size}`
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return 'none'
    throw error
  }
}

/** The file's text, or null when it does not exist. */
export async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null
    throw error
  }
}

export type Confined = { status: 'ok'; path: string } | { status: 'rejected'; reason: string } | { status: 'missing' }

/** Resolves the `ext` file `file` under `dir`, following symlinks, and refuses anything that ends up outside `dir`. */
export async function confine(dir: string, file: string, ext: '.md' | '.json' = '.md'): Promise<Confined> {
  const problem = relativeFileProblem(file, ext)
  if (problem) return { status: 'rejected', reason: problem }
  let real: string
  let root: string
  try {
    root = await realpath(dir)
    real = await realpath(join(dir, file))
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { status: 'missing' }
    throw error
  }
  if (!real.startsWith(root + sep)) return { status: 'rejected', reason: `链接指向了 ${basename(dir)} 目录以外` }
  return { status: 'ok', path: real }
}
