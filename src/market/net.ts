// How the worker reaches the quote and calendar hosts. Orca starts plugin workers with a trimmed
// environment, so Node goes out directly and ignores the proxy the rest of the machine uses.
// A source whose route is `system-proxy` follows HTTPS_PROXY / ALL_PROXY when set, else the macOS
// system HTTPS proxy, and tunnels through it with HTTP CONNECT; a `direct` source never uses a proxy.
// Adapted from orca-skills-panel's src/net.ts.
import { execFile } from 'node:child_process'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest, type RequestOptions } from 'node:https'
import { connect as tlsConnect } from 'node:tls'
import type { NetError } from '../protocol'
import type { Route } from './sources'

export type Proxy = { host: string; port: number }

/** `http://host:port` (a trailing slash allowed); other schemes are not supported, so null. */
export function parseProxyUrl(value: string | undefined): Proxy | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  if (url.protocol !== 'http:' || !url.hostname || url.username) return null
  return { host: url.hostname, port: Number(url.port) || 80 }
}

/** The HTTPS proxy in `scutil --proxy` output, when it is enabled and `host` is not excepted. */
export function parseScutil(text: string, host: string): Proxy | null {
  const field = (name: string) => new RegExp(`^\\s*${name}\\s*:\\s*(.+?)\\s*$`, 'm').exec(text)?.[1]
  if (field('HTTPSEnable') !== '1') return null
  const proxyHost = field('HTTPSProxy')
  const port = Number(field('HTTPSPort'))
  if (!proxyHost || !Number.isInteger(port) || port <= 0) return null
  const list = /ExceptionsList\s*:\s*<array>\s*\{([\s\S]*?)\}/.exec(text)?.[1] ?? ''
  const exceptions = [...list.matchAll(/:\s*(\S+)/g)].map((m) => m[1].replace(/^\*\.?/, '.'))
  if (exceptions.some((e) => host === e.replace(/^\./, '') || (e.startsWith('.') && host.endsWith(e)))) return null
  return { host: proxyHost, port }
}

function scutilProxy(): Promise<string | null> {
  if (process.platform !== 'darwin') return Promise.resolve(null)
  return new Promise((resolve) => execFile('/usr/sbin/scutil', ['--proxy'], { timeout: 2000 }, (error, stdout) => resolve(error ? null : stdout)))
}

export async function findProxy(host: string, env: NodeJS.ProcessEnv = process.env): Promise<Proxy | null> {
  const fromEnv = parseProxyUrl(env.HTTPS_PROXY ?? env.https_proxy ?? env.ALL_PROXY ?? env.all_proxy)
  if (fromEnv) return fromEnv
  const text = await scutilProxy()
  return text === null ? null : parseScutil(text, host)
}

export type GetOptions = { route: Route; headers: Record<string, string>; timeoutMs: number }

/** What one GET came to. `via` is `proxy` when it went through a tunnel. */
export type GetResult = { ok: true; body: Buffer; ms: number; via: 'direct' | 'proxy' } | { ok: false; error: NetError; ms: number; via: 'direct' | 'proxy' }

/** One HTTPS GET; the only network call the plugin makes. Tests pass a fake in its place. */
export type Getter = (url: string, options: GetOptions) => Promise<GetResult>

const MAX_BODY = 2 * 1024 * 1024

function retryAfterMs(value: string | string[] | undefined): number | null {
  const text = Array.isArray(value) ? value[0] : value
  if (!text) return null
  const seconds = Number(text)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const at = Date.parse(text)
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now())
}

export const httpsGet: Getter = async (target, { route, headers, timeoutMs }) => {
  const url = new URL(target)
  const port = Number(url.port) || 443
  const proxy = route === 'system-proxy' ? await findProxy(url.hostname) : null
  const via = proxy ? 'proxy' : 'direct'
  const started = performance.now()
  const elapsed = () => Math.round(performance.now() - started)
  return new Promise<GetResult>((resolve) => {
    let settled = false
    const finish = (result: { ok: true; body: Buffer } | { ok: false; error: NetError }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ...result, ms: elapsed(), via })
    }
    const cleanups: (() => void)[] = []
    const timer = setTimeout(() => {
      finish({ ok: false, error: { kind: 'timeout', ms: timeoutMs } })
      for (const c of cleanups) c()
    }, timeoutMs)
    const networkError = (error: NodeJS.ErrnoException) => finish({ ok: false, error: { kind: 'network', code: error.code ?? 'UNKNOWN' } })

    const send = (options: RequestOptions) => {
      const req = httpsRequest({ host: url.hostname, port, path: `${url.pathname}${url.search}`, method: 'GET', headers, ...options }, (res) => {
        const status = res.statusCode ?? 0
        if (status !== 200) {
          res.resume()
          finish({ ok: false, error: { kind: 'http', status, retryAfterMs: retryAfterMs(res.headers['retry-after']) } })
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BODY) {
            req.destroy()
            finish({ ok: false, error: { kind: 'parse', detail: '响应超过 2 MiB' } })
            return
          }
          chunks.push(chunk)
        })
        res.on('error', networkError)
        res.on('end', () => finish({ ok: true, body: Buffer.concat(chunks) }))
      })
      cleanups.push(() => req.destroy())
      req.on('error', networkError)
      req.end()
    }

    if (!proxy) {
      send({})
      return
    }
    const tunnel = httpRequest({ host: proxy.host, port: proxy.port, method: 'CONNECT', path: `${url.hostname}:${port}`, headers: { host: `${url.hostname}:${port}` } })
    cleanups.push(() => tunnel.destroy())
    tunnel.on('error', networkError)
    tunnel.on('connect', (answer, socket) => {
      if (answer.statusCode !== 200) {
        socket.destroy()
        finish({ ok: false, error: { kind: 'proxy', status: answer.statusCode ?? 0 } })
        return
      }
      cleanups.push(() => socket.destroy())
      send({ createConnection: () => tlsConnect({ socket, servername: url.hostname }) })
    })
    tunnel.end()
  })
}
