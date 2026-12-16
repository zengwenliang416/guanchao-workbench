// The panel's view state: which tab is open and each tab's filters. This module owns it; tabs
// change it through `setUi`, which saves it to the plugin's storage so a reopened panel comes back the same.
import { TABS, type TabId } from '../protocol'
import { DEFAULT_HIDIV_UI, readHidivUi, type HidivUi } from '../hidiv/view'
import type { CallFilter } from '../calls/model'

export const UI_KEY = 'ui'
const SAVE_MS = 300

export type WatchPage = 'watch' | 'changes'
const WATCH_PAGES: readonly WatchPage[] = ['watch', 'changes']
export type CallsUi = { file: string | null; filter: CallFilter }
export type Ui = { tab: TabId; hidiv: HidivUi; watch: { page: WatchPage }; research: { file: string | null; section: string | null }; calls: CallsUi }

export const DEFAULT_UI: Ui = { tab: 'hidiv', hidiv: DEFAULT_HIDIV_UI, watch: { page: 'watch' }, research: { file: null, section: null }, calls: { file: null, filter: 'all' } }

const FILTERS: readonly CallFilter[] = ['all', 'prepared', 'qa']


/** What storage held, with anything malformed replaced by the default. */
export function readUi(value: unknown): Ui {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const watch = (v.watch && typeof v.watch === 'object' ? v.watch : {}) as Record<string, unknown>
  const research = (v.research && typeof v.research === 'object' ? v.research : {}) as Record<string, unknown>
  const calls = (v.calls && typeof v.calls === 'object' ? v.calls : {}) as Record<string, unknown>
  return {
    tab: TABS.includes(v.tab as TabId) ? (v.tab as TabId) : 'hidiv',
    hidiv: readHidivUi(v.hidiv),
    watch: { page: WATCH_PAGES.includes(watch.page as WatchPage) ? (watch.page as WatchPage) : 'watch' },
    research: { file: typeof research.file === 'string' ? research.file : null, section: typeof research.section === 'string' ? research.section : null },
    calls: { file: typeof calls.file === 'string' ? calls.file : null, filter: FILTERS.includes(calls.filter as CallFilter) ? (calls.filter as CallFilter) : 'all' }
  }
}

let current: Ui = DEFAULT_UI
let timer: ReturnType<typeof setTimeout> | null = null

export function ui(): Ui {
  return current
}

export async function loadUi(): Promise<Ui> {
  try {
    current = readUi(await orca.storage.get(UI_KEY))
  } catch (error) {
    console.warn(`读取界面状态失败：${(error as Error).message}`)
  }
  return current
}

export function setUi(change: (previous: Ui) => Ui): void {
  current = change(current)
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void orca.storage.set(UI_KEY, current).catch((e: Error) => console.warn(`保存界面状态失败：${e.message}`)), SAVE_MS)
}
