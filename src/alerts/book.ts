// The worker's alert book: the one owner of the alert list, which side of its target each price
// was last seen on, and what has been read. The panel reports the prices it shows; the hidden-panel
// watch reports what it fetched. Everything new is kept in the plugin's storage and, when allowed,
// sent as one system notification.
import { ALERTS_KEY, merge, priceAlerts, readAlerts, type Alert, type CrossState, type PriceObservation } from './model'

export type AlertView = { list: Alert[]; unread: number; readUpTo: string }

export type BookDeps = {
  get(key: string): Promise<unknown>
  set(key: string, value: never): Promise<void>
  now(): Date
  /** Shows a system notification for these new alerts, when the setting allows. */
  notify(added: Alert[]): Promise<void>
  changed(): void
  log(line: string): void
}

export class AlertBook {
  private list: Alert[] = []
  private readUpTo = ''
  private readonly cross: CrossState = new Map()
  private readonly loaded: Promise<void>
  private readonly deps: BookDeps
  /** Additions run one after another so two reports never interleave their writes. */
  private queue: Promise<void> = Promise.resolve()

  constructor(deps: BookDeps) {
    this.deps = deps
    this.loaded = deps.get(ALERTS_KEY).then(
      (saved) => {
        const v = saved as { list?: unknown; readUpTo?: unknown } | null
        this.list = readAlerts(v?.list)
        this.readUpTo = typeof v?.readUpTo === 'string' ? v.readUpTo : ''
      },
      (error: Error) => deps.log(`读取提醒失败：${error.message}`)
    )
  }

  observe(seen: PriceObservation[]): Promise<void> {
    return this.add(() => priceAlerts(this.cross, seen, this.deps.now()))
  }

  async view(): Promise<AlertView> {
    await this.loaded
    return { list: this.list, unread: this.list.filter((a) => a.at > this.readUpTo).length, readUpTo: this.readUpTo }
  }

  async markRead(): Promise<void> {
    await this.loaded
    this.readUpTo = this.list[0]?.at ?? this.readUpTo
    await this.save()
    this.deps.changed()
  }

  private add(fresh: () => Alert[]): Promise<void> {
    this.queue = this.queue.then(async () => {
      await this.loaded
      const got = merge(this.list, fresh())
      if (got.added.length === 0) return
      this.list = got.list
      await this.save()
      this.deps.changed()
      await this.deps.notify(got.added)
    })
    return this.queue
  }

  private async save(): Promise<void> {
    try {
      await this.deps.set(ALERTS_KEY, { list: this.list, readUpTo: this.readUpTo } as never)
    } catch (error) {
      this.deps.log(`保存提醒失败：${(error as Error).message}`)
    }
  }
}
