// Pictures of products and portfolios are served by the API at /media/..., which lays the logo
// over them. Every other stored file (categories, clients, proofs) keeps coming from the storage
// domain. Paths already absolute (http, data) pass through untouched. mediaUrl (a CDN host that
// proxies only /media to the API) is the base when set, otherwise the API URL.
type MediaCfg = { API_URL?: string; STORAGE_URL?: string; mediaUrl?: string }
const WATERMARKED = /^\/?(products|portfolios)\//

export const mediaUrlFor = (cfg: MediaCfg) => (path?: string | null): string => {
  if (!path) return ''
  if (/^(https?:|data:|blob:)/.test(path)) return path
  const base = cfg.mediaUrl || cfg.API_URL
  if (WATERMARKED.test(path) && base) {
    return `${String(base).replace(/\/+$/, '')}/media/${path.replace(/^\/+/, '')}`
  }
  return `${cfg.STORAGE_URL || ''}${path}`
}

// call in setup, then use the returned function anywhere (also after an await)
export const useMediaUrl = () => mediaUrlFor(useRuntimeConfig().public as MediaCfg)
