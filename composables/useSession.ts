// Who is signed in, for UI decisions. With the HttpOnly session the token is invisible to scripts:
// the proxy leaves a readable `logged_in` cookie (id, role, expiry; no credential) and attaches the
// real token to API calls itself. Sessions that predate it still carry the readable `token` cookie.
import { decodeToken } from '~/utils/token.helper'

export interface SessionInfo {
  userId: number | null
  secureId: string | null
  role: string
  exp: number
}

const INFO_COOKIE = 'logged_in'
const LEGACY_COOKIE = 'token'

const fromInfo = (raw: string): SessionInfo | null => {
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
    const c = JSON.parse(json)
    return { userId: typeof c.u === 'number' ? c.u : null, secureId: c.s || null, role: c.r || '', exp: Number(c.e) || 0 }
  } catch {
    return null
  }
}

const fromLegacyToken = (raw: string): SessionInfo | null => {
  const c = decodeToken(raw)
  return c ? { userId: c.user_id ?? null, secureId: c.secure_id || null, role: c.role || '', exp: c.exp || 0 } : null
}

// document.cookie is read at call time: refs from useCookie only catch up asynchronously after a
// login the proxy answered with Set-Cookie
const readCookie = (name: string): string => {
  const raw = import.meta.client
    ? document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)
    : useCookie<string | null>(name).value
  if (!raw || raw === 'null') return ''
  try {
    return decodeURIComponent(String(raw)).replace(/^"|"$/g, '')
  } catch {
    return ''
  }
}

const read = (): { info: SessionInfo | null; legacy: string } => {
  const legacy = readCookie(LEGACY_COOKIE)
  const info = fromInfoOrLegacy(readCookie(INFO_COOKIE), legacy)
  return { info, legacy }
}

const fromInfoOrLegacy = (infoRaw: string, legacy: string): SessionInfo | null => {
  const info = (infoRaw && fromInfo(infoRaw)) || (legacy && fromLegacyToken(legacy)) || null
  return info && (!info.exp || info.exp * 1000 > Date.now()) ? info : null
}

export const useSession = () => {
  const state = useState<{ info: SessionInfo | null; legacy: string }>('session', read)

  const info = computed(() => state.value.info)
  const loggedIn = computed(() => !!state.value.info)
  const userId = computed(() => state.value.info?.userId ?? null)
  const secureId = computed(() => state.value.info?.secureId ?? null)
  const role = computed(() => state.value.info?.role ?? '')
  // the readable token, only while the HttpOnly session is off; null otherwise
  const token = computed(() => state.value.legacy || null)

  // re-read the cookies after login, refresh or logout
  const sync = () => {
    state.value = read()
    return state.value.info
  }

  // headers for calls that skip the /api/gql proxy and so cannot rely on its cookie
  const authHeaders = (): Record<string, string> => (state.value.legacy ? { Authorization: `Bearer ${state.value.legacy}` } : {})

  // forgets the session here and drops the HttpOnly cookie, which only the server can delete
  const clear = async () => {
    if (import.meta.client) {
      for (const name of [INFO_COOKIE, LEGACY_COOKIE]) document.cookie = `${name}=; Max-Age=0; path=/`
    }
    state.value = { info: null, legacy: '' }
    if (import.meta.client) await $fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
  }

  return { info, loggedIn, userId, secureId, role, token, sync, authHeaders, clear }
}
