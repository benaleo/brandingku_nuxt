import { getCookie, getHeader, getRequestIP, getRequestProtocol, setCookie, deleteCookie, type H3Event } from 'h3'

// HttpOnly copy of the login token (NUXT_HTTP_ONLY_SESSION). The readable `token` cookie is the
// legacy store, still read so sessions that predate the switch keep working.
export const SESSION_COOKIE = 'auth_token'
// readable, non-sensitive session summary for UI state (see composables/useSession.ts); never the token
export const SESSION_INFO_COOKIE = 'logged_in'
const LEGACY_COOKIE = 'token'
const BEARER = /^Bearer [A-Za-z0-9._~+\/-]+=*$/
const GUEST_ID = /^[A-Za-z0-9_-]{1,64}$/
const IP_CHARS = /^[0-9a-fA-F:.]{2,45}$/

// explicit header, then the HttpOnly cookie, then the legacy readable cookie
export const readAuthToken = (event: H3Event): string => {
  const header = (getHeader(event, 'authorization') || '').trim()
  if (header && header.length <= 4096 && BEARER.test(header)) return header.slice(7)
  return getCookie(event, SESSION_COOKIE) || getCookie(event, LEGACY_COOKIE) || ''
}

// the only request headers the API ever receives from a visitor; everything else is dropped
export const upstreamAuthHeaders = (event: H3Event, headers: Record<string, string> = {}) => {
  const token = readAuthToken(event)
  if (token) headers['Authorization'] = `Bearer ${token}`
  const guestId = getHeader(event, 'x-chat-guest-id') || ''
  if (GUEST_ID.test(guestId)) headers['X-Chat-Guest-Id'] = guestId
  // cf-connecting-ip is written by the Cloudflare edge; x-forwarded-for is client-controlled, so
  // outside Cloudflare fall back to the socket peer instead of trusting it
  const edgeIP = (getHeader(event, 'cf-connecting-ip') || '').trim()
  const ip = IP_CHARS.test(edgeIP) ? edgeIP : getRequestIP(event) || ''
  if (ip && IP_CHARS.test(ip)) headers['X-Forwarded-For'] = ip
  return headers
}

const cookieOptions = (event: H3Event) => ({
  httpOnly: true,
  secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https',
  sameSite: 'lax' as const,
  path: '/',
})

const tokenMaxAge = (token: string) => {
  try {
    const exp = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8')).exp
    const left = Number(exp) - Math.floor(Date.now() / 1000)
    if (left > 0) return left
  } catch { /* opaque token: fall through */ }
  return 60 * 60 * 24
}

const jwtPayload = (token: string): Record<string, any> => {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8')) || {}
  } catch {
    return {}
  }
}

export const setSessionCookie = (event: H3Event, token: string) => {
  setCookie(event, SESSION_COOKIE, token, { ...cookieOptions(event), maxAge: tokenMaxAge(token) })
  // drop any readable copy left from before the switch, it would keep the token visible to scripts
  deleteCookie(event, LEGACY_COOKIE, { path: '/' })
}

// what the UI needs to know about the session: id, role and expiry, without the credential
export const setSessionInfoCookie = (event: H3Event, token: string) => {
  const claims = jwtPayload(token)
  const info = { u: claims.user_id, s: claims.secure_id, r: claims.role, e: claims.exp }
  setCookie(event, SESSION_INFO_COOKIE, Buffer.from(JSON.stringify(info)).toString('base64url'), {
    ...cookieOptions(event),
    httpOnly: false,
    maxAge: tokenMaxAge(token),
  })
}

export const clearSessionCookie = (event: H3Event) => {
  deleteCookie(event, SESSION_COOKIE, cookieOptions(event))
  deleteCookie(event, SESSION_INFO_COOKIE, { ...cookieOptions(event), httpOnly: false })
  deleteCookie(event, LEGACY_COOKIE, { path: '/' })
}

// the GraphQL endpoint of the API, or '' when API_URL is not a valid URL
export const upstreamGraphqlUrl = (): string => {
  const config = useRuntimeConfig()
  try {
    const base = new URL(String(config.public.API_URL))
    const path = String(config.public.graphqlPath || '/query').replace(/^\/+/, '')
    return [base.origin, base.pathname.replace(/^\/+|\/+$/g, ''), path].filter(Boolean).join('/')
  } catch {
    return ''
  }
}
