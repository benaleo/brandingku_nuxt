// browser-only error capture; @sentry/vue is imported lazily so nothing loads or connects without a DSN
const NOISE = [
  /ResizeObserver loop/i,
  /^Non-Error promise rejection captured/i,
  /AbortError/i,
  /The user aborted a request/i,
  /Load failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
  /ChunkLoadError/i,
  /Loading (CSS )?chunk .* failed/i,
]
const THIRD_PARTY = [/midtrans\.com/i, /gtflabs\.io/i, /cloudflareinsights\.com/i, /^chrome-extension:/i, /^moz-extension:/i, /^safari-extension:/i]

const stripQuery = (u?: string) => (u ? u.replace(/[?#].*$/, '') : u)

export default defineNuxtPlugin((nuxtApp) => {
  const cfg = useRuntimeConfig().public
  const dsn = String(cfg.sentryDsn || '').trim()
  if (!dsn) return

  import('@sentry/vue').then((Sentry) => {
    Sentry.init({
      app: nuxtApp.vueApp,
      dsn,
      environment: String(cfg.sentryEnv || 'production'),
      release: String(cfg.sentryRelease || '') || undefined,
      sendDefaultPii: false,
      tracesSampleRate: Number(cfg.sentryTracesSampleRate) || 0,
      // no replay, no feedback widget, no request-body capture
      integrations: (defaults) => defaults.filter((i) => !/replay|feedback/i.test(i.name)),
      ignoreErrors: NOISE,
      denyUrls: THIRD_PARTY,
      beforeSend(event) {
        const frames = event.exception?.values?.flatMap((v) => v.stacktrace?.frames || []) || []
        const last = frames[frames.length - 1]
        if (last?.filename && THIRD_PARTY.some((re) => re.test(last.filename!))) return null
        if (event.request) {
          event.request.url = stripQuery(event.request.url)
          delete event.request.cookies
          delete event.request.data
          delete event.request.query_string
          if (event.request.headers) {
            for (const h of Object.keys(event.request.headers)) {
              if (/^(cookie|authorization|x-.*token.*)$/i.test(h)) delete event.request.headers[h]
            }
          }
        }
        delete event.user
        return event
      },
      beforeBreadcrumb(crumb) {
        if (crumb.category === 'ui.input') return null
        const data = crumb.data as Record<string, any> | undefined
        if (data) {
          for (const k of ['url', 'from', 'to']) if (typeof data[k] === 'string') data[k] = stripQuery(data[k])
          delete data.request_body_size
        }
        return crumb
      },
    })
  }).catch(() => { /* blocked by an extension or offline: never break the app */ })
})
