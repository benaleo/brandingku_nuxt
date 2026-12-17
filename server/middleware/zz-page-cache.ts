import { defineEventHandler, getRequestHeader, getRequestURL, setResponseHeader, setResponseHeaders, setResponseStatus } from 'h3'
import { defineCachedFunction, useNitroApp, useRuntimeConfig } from '#imports'

// Shared SWR cache for anonymous public pages. The SSR output depends on the `lang` cookie and, for
// signed-in visitors, on their session, so this is a hand-rolled layer instead of routeRules `swr`
// (Nitro's cache only forwards `varies` headers to the renderer, which would drop the language cookie
// and cannot bypass per request). Policy: AGENTS.md workspace "Implementation conventions" / PLAN-PERBAIKAN Fase 4 item 4.
const CACHEABLE = /^\/(?:|category(?:\/[^/]+)?|product(?:\/[^/]+)?|portfolio(?:\/[^/]+)?|services|tentang|kontak|tnc)\/?$/
// the only query parameter a cacheable page reads; anything else would let a client mint unlimited keys
const ALLOWED_QUERY = new Set(['sub'])
// any of these means the response may be personalised
const SESSION_COOKIES = ['auth_token', 'logged_in', 'token']
const INNER_HEADER = 'x-page-cache-inner'
const MAX_AGE = 60
const STALE_MAX_AGE = 600
const SHARED = `public, max-age=0, s-maxage=${MAX_AGE}, stale-while-revalidate=${STALE_MAX_AGE}`
const DROP = new Set(['content-length', 'content-encoding', 'transfer-encoding', 'connection', 'set-cookie', 'etag', 'last-modified', 'date', 'keep-alive'])

interface Entry { status: number; headers: Record<string, string>; body: string; setsCookie: boolean }

const cookieNames = (raw: string) => raw.split(';').map((c) => c.split('=')[0]!.trim()).filter(Boolean)
const langOf = (raw: string) => {
  const m = raw.split(';').map((c) => c.trim()).find((c) => c.startsWith('lang='))
  return m && decodeURIComponent(m.slice(5)).replace(/^"|"$/g, '') === 'en' ? 'en' : 'id'
}

const render = defineCachedFunction(
  async (path: string, lang: string, host: string, proto: string): Promise<Entry> => {
    const headers: Record<string, string> = { [INNER_HEADER]: '1', host, 'x-forwarded-proto': proto, accept: 'text/html' }
    if (lang === 'en') headers.cookie = 'lang=en'
    const res = await useNitroApp().localFetch(path, { headers })
    const out: Record<string, string> = {}
    res.headers.forEach((v, k) => { if (!DROP.has(k)) out[k] = v })
    return { status: res.status, headers: out, body: await res.text(), setsCookie: res.headers.has('set-cookie') }
  },
  {
    name: 'page',
    group: 'brandingku',
    maxAge: MAX_AGE,
    staleMaxAge: STALE_MAX_AGE,
    swr: true,
    getKey: (path: string, lang: string, host: string) => `${host}:${lang}:${path}`.replace(/[^\w.:/-]/g, '_'),
    validate: (entry) => !!entry.value && entry.value.status === 200 && !entry.value.setsCookie && /text\/html/.test(entry.value.headers['content-type'] || ''),
  },
)

export default defineEventHandler(async (event) => {
  if (event.method !== 'GET' || getRequestHeader(event, INNER_HEADER)) return
  const url = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true })
  if (!CACHEABLE.test(url.pathname)) return

  // never let a shared cache store these, whatever happens below
  setResponseHeader(event, 'Vary', 'Cookie')
  const cookie = getRequestHeader(event, 'cookie') || ''
  const personal = cookieNames(cookie).some((n) => SESSION_COOKIES.includes(n)) || !!getRequestHeader(event, 'authorization')
  const plainQuery = [...url.searchParams.keys()].every((k) => ALLOWED_QUERY.has(k)) && url.search.length <= 200
  if (personal || !plainQuery) {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    return
  }

  const base = String(useRuntimeConfig().public.BASE_URL || '')
  let host = url.host
  try { if (base) host = new URL(base).host } catch { /* keep request host */ }
  const params = new URLSearchParams(url.searchParams)
  params.sort()
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const lang = langOf(cookie)
  const entry = await render(`${path}${params.size ? `?${params}` : ''}`, lang, host, url.protocol.replace(':', ''))

  setResponseStatus(event, entry.status)
  setResponseHeaders(event, entry.headers)
  const cacheable = entry.status === 200 && !entry.setsCookie
  setResponseHeader(event, 'Cache-Control', cacheable ? SHARED : 'private, no-store')
  setResponseHeader(event, 'Vary', 'Cookie')
  return entry.body
})
