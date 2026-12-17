import { defineEventHandler, readBody, getHeader, setResponseStatus } from 'h3'
import type { H3Event } from 'h3'
import { useRuntimeConfig } from '#imports'

// login, register, refresh and changePassword hand the token to the proxy. It always sets the readable session
// summary; with NUXT_HTTP_ONLY_SESSION it also keeps the token in an HttpOnly cookie and strips it
// from the response, so it never reaches browser JavaScript.
const syncSessionCookie = (event: H3Event, data: any) => {
  if (!data || typeof data !== 'object') return
  const holder = [data.login, data.register, data.refreshToken, data.changePassword].find((h) => typeof h?.token === 'string' && h.token)
  if (holder) {
    setSessionInfoCookie(event, holder.token)
    if (useRuntimeConfig(event).httpOnlySession) {
      setSessionCookie(event, holder.token)
      holder.token = ''
    }
  } else if (data.logout === true || data.logoutAllSessions === true) clearSessionCookie(event)
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const API_URL = config.public.API_URL
  const GRAPHQL_PATH = String(config.public.graphqlPath || '/query')
  if (!API_URL) {
    setResponseStatus(event, 500)
    return { errors: [{ message: 'Service is not available' }] }
  }

  try {
    let body: { query?: string; variables?: Record<string, any> } | undefined
    try {
      body = await readBody(event)
    } catch {
      setResponseStatus(event, 400)
      return { errors: [{ message: 'Invalid request body' }] }
    }
    const { query, variables } = body && typeof body === 'object' ? body : ({} as NonNullable<typeof body>)
    if (!query || typeof query !== 'string') {
      setResponseStatus(event, 400)
      return { errors: [{ message: 'Invalid GraphQL query' }] }
    }

    const headers = upstreamAuthHeaders(event, {
      'Content-Type': 'application/json',
      'Accept': '*/*',
    })

    // Normalize upstream endpoint and detect potential recursion
    let upstream = ''
    try {
      const normalized = new URL(API_URL)
      // Ensure no trailing slash duplication
      normalized.pathname = normalized.pathname.replace(/\/$/, '')
      const path = (GRAPHQL_PATH || '').trim()
      // Build upstream robustly to avoid double slashes regardless of inputs
      const baseParts = [
        normalized.origin,
        normalized.pathname.replace(/^\/+|\/+$/g, ''),
      ].filter(Boolean)
      const pathPart = path.replace(/^\/+/, '')
      upstream = [...baseParts, ...(pathPart ? [pathPart] : [])].join('/')

      const host = (getHeader(event, 'host') || '').toLowerCase()
      const apiHost = normalized.host.toLowerCase()
      if (host && apiHost && host === apiHost) {
        // If API_URL points to same host, it likely recurses to this Nuxt app.
        // This often returns HTML or causes re-entrant calls in production.
        console.warn('[gql.post] Detected API_URL host equals current host. This can cause recursion. Configure NUXT_PUBLIC_API_URL to your backend origin.', {
          host,
        })
      }
    } catch (e) {
      console.error('[gql.post] API_URL is not a valid URL')
      setResponseStatus(event, 500)
      return { errors: [{ message: 'Service is not available' }] }
    }

    const res = await $fetch<any>(upstream, {
      method: 'POST',
      headers,
      body: { query, variables },
      // Prevent hanging the request forever in production; chat mutations call an LLM
      // backend (bounded at 60s server-side), so give this more room than a typical query.
      timeout: 65000,
      retry: 0,
      responseType: 'json',
    })

    // Validate shape explicitly to avoid passing HTML/invalid payloads with 200
    if (res && typeof res === 'object') {
      if (Array.isArray(res.errors) && res.errors.length) {
        // GraphQL application errors are not gateway failures.
        return res
      }
      if ('data' in res) {
        syncSessionCookie(event, res.data)
        return res
      }
    }

    setResponseStatus(event, 502)
    return { errors: [{ message: 'Unexpected response from the service' }] }
  } catch (err: any) {
    // the raw message names the upstream url: it stays in the server log, never in the response
    console.error('[gql.post] Upstream GraphQL error', {
      message: err?.message,
      name: err?.name,
      stack: err?.stack,
      cause: err?.cause,
    })
    setResponseStatus(event, 502)
    return { errors: [{ message: 'Service temporarily unavailable, please try again' }] }
  }
})
