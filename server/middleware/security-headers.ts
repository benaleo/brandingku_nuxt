import { defineEventHandler, getRequestProtocol, setResponseHeaders } from 'h3'
import { useRuntimeConfig } from '#imports'

// Midtrans Snap (checkout redirect or embedded popup) and Cloudflare Web Analytics
const MIDTRANS = ['https://app.midtrans.com', 'https://app.sandbox.midtrans.com', 'https://api.midtrans.com', 'https://api.sandbox.midtrans.com']
// snap.js loads its iframe app, styles, fonts and images from these; sandbox and production both live under midtrans.com
const MIDTRANS_ASSETS = ['https://*.gtflabs.io', 'https://*.midtrans.com']
// @nuxt/icon falls back to the Iconify API for icons missing from the bundle
const ICONIFY = ['https://api.iconify.design', 'https://api.simplesvg.com', 'https://api.unisvg.com']
const CF_INSIGHTS = ['https://static.cloudflareinsights.com', 'https://cloudflareinsights.com']
// Sentry SaaS ingest hosts; a self-hosted or GlitchTip DSN adds its own origin
const SENTRY_INGEST = ['https://*.ingest.sentry.io', 'https://*.ingest.de.sentry.io', 'https://*.ingest.us.sentry.io']

const originOf = (url: unknown) => {
  try {
    return new URL(String(url || '')).origin
  } catch {
    return ''
  }
}

// computed once: the origins come from runtime config, which is fixed for the process
let cached: string | null = null
const buildCsp = () => {
  if (cached) return cached
  const { API_URL, STORAGE_URL, mediaUrl, sentryDsn } = useRuntimeConfig().public
  const dsn = String(sentryDsn || '').trim()
  const sentry = dsn ? [...new Set([originOf(dsn), ...SENTRY_INGEST].filter(Boolean))] : []
  const api = originOf(API_URL)
  const storage = originOf(STORAGE_URL)
  const media = originOf(mediaUrl)
  const ws = api ? [api.replace(/^http/, 'ws')] : []

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'self'"],
    'form-action': ["'self'", ...MIDTRANS],
    // Nuxt inlines the hydration payload and the color-mode bootstrap script; without a per-request
    // nonce pipeline that needs 'unsafe-inline'
    'script-src': ["'self'", "'unsafe-inline'", ...MIDTRANS, ...MIDTRANS_ASSETS, ...CF_INSIGHTS],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', ...MIDTRANS_ASSETS],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com', ...MIDTRANS_ASSETS],
    // rich text and R2 media can point at any https image
    'img-src': ["'self'", 'data:', 'blob:', 'https:', ...(media ? [media] : [])],
    'media-src': ["'self'", 'blob:', ...(storage ? [storage] : [])],
    'connect-src': ["'self'", ...(api ? [api] : []), ...ws, ...(storage ? [storage] : []), ...MIDTRANS, ...MIDTRANS_ASSETS, ...CF_INSIGHTS, ...sentry, ...ICONIFY],
    'frame-src': ["'self'", 'blob:', ...(storage ? [storage] : []), ...MIDTRANS, ...MIDTRANS_ASSETS],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
  }
  cached = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')
  return cached
}

export default defineEventHandler((event) => {
  const headers: Record<string, string> = {
    'Content-Security-Policy': buildCsp(),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  }
  if (getRequestProtocol(event, { xForwardedProto: true }) === 'https') {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
  }
  setResponseHeaders(event, headers)
})
