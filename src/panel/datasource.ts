// 数据源: which source quotes each market, and the Alpaca key for real-time US prices. The key is
// typed here once and handed to the worker, which keeps it in the plugin's secrets; it is never
// shown again, stored elsewhere or logged. This module owns whether a key is saved.
import { failure } from './common'
import { h } from './dom'

let configured: boolean | null = null
let asked = false
let message = ''
const listeners = new Set<() => void>()

export function alpacaConfigured(): boolean {
  if (!asked) {
    asked = true
    void refresh()
  }
  return configured === true
}

export function onSourcesChanged(fn: () => void): void {
  listeners.add(fn)
}

async function refresh(): Promise<void> {
  try {
    configured = (await orca.plugin.request('alpaca.status')).configured
  } catch (error) {
    message = `读取数据源状态失败：${failure(error)}`
  }
  for (const fn of listeners) fn()
}

export function sourcesBlock(open: boolean, toggle: (open: boolean) => void): HTMLElement {
  const id = h('input', { class: 'w-in', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Key ID', 'aria-label': 'Alpaca Key ID' }) as HTMLInputElement
  const secret = h('input', { class: 'w-in', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Secret Key', 'aria-label': 'Alpaca Secret Key' }) as HTMLInputElement
  const save = async (e: Event) => {
    e.preventDefault()
    const got = await orca.plugin.request('alpaca.save', { keyId: id.value, secret: secret.value }).catch((error: unknown) => ({ ok: false as const, reason: failure(error) }))
    id.value = ''
    secret.value = ''
    message = got.ok ? '已保存。美股下一次取价起改用 Alpaca IEX。' : got.reason
    if (got.ok) configured = true
    for (const fn of listeners) fn()
  }
  const clear = async () => {
    try {
      await orca.plugin.request('alpaca.clear')
      configured = false
      message = '已清除。美股改用腾讯延迟 15 分钟的报价。'
    } catch (error) {
      message = `清除失败：${failure(error)}`
    }
    for (const fn of listeners) fn()
  }
  return h(
    'details',
    { class: 'w-quality w-sources', open, onToggle: (e: Event) => toggle((e.currentTarget as HTMLDetailsElement).open) },
    h('summary', {}, '数据源', h('span', { class: 'dim' }, configured ? ' 美股：Alpaca IEX 实时' : ' 美股：腾讯延迟 15 分钟')),
    h(
      'ul',
      { class: 'src-list' },
      h('li', {}, h('b', {}, 'A 股'), ' 腾讯行情（来源称实时）'),
      h('li', {}, h('b', {}, '美股'), configured ? ' Alpaca IEX 实时（单一交易所，免费档）；失败时退回腾讯延迟价并标「备用源」' : ' 腾讯行情，延迟约 15 分钟（没有 Alpaca key）'),
      h('li', {}, h('b', {}, 'CME 期货'), ' 新浪 NQ、ES 连续合约'),
      h('li', {}, h('b', {}, '加密货币'), ' Kraken 上有的币对美元或 USDT（按 Kraken 交易对表，每天更新）；没有 bars 文件时 K 线也从 Kraken 取')
    ),
    h(
      'form',
      { class: 'w-add src-form', onSubmit: save },
      h('h3', {}, 'Alpaca key', h('span', { class: 'dim' }, configured ? '（已保存，不显示）' : '（未保存）')),
      h('p', { class: 'dim src-hint' }, '免费档在 alpaca.markets 注册后取得；只存在 Orca 为插件加密保存的 secrets 里，取价时只作为请求头发给 data.alpaca.markets，请求里只带股票代码。'),
      id,
      secret,
      h('button', { type: 'submit', class: 'icon-btn' }, '保存'),
      configured ? h('button', { type: 'button', class: 'icon-btn', onClick: () => void clear() }, '清除') : null,
      message ? h('p', { class: 'w-err src-msg', role: 'status' }, message) : null
    )
  )
}
