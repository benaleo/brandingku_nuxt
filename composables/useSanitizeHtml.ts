// DOMPurify needs a DOM, so it is loaded in the browser only. Until then (and during SSR, where
// the markup reaches crawlers) a strict allowlist serializer renders the same rich text safely.
const ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img',
  'li', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
])
const VOID_TAGS = new Set(['br', 'hr', 'img'])
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|template|noscript|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title', 'target', 'rel', 'class']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'class']),
  '*': new Set(['class']),
}
const SAFE_URL = /^(?:https?:|mailto:|tel:|\/(?!\/)|#)/i
const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g
const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const decodeBasic = (s: string) =>
  s.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(parseInt(d, 10) || 32))
    .replace(/&colon;/gi, ':').replace(/&tab;/gi, ' ').replace(/&newline;/gi, ' ')

export const sanitizeHtmlBasic = (html: string): string => {
  const stripped = (html || '').replace(/<!--[\s\S]*?-->/g, '').replace(DROP_WITH_CONTENT, '')
  let out = ''
  let last = 0
  const text = (s: string) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  for (const m of stripped.matchAll(TAG_RE)) {
    out += text(stripped.slice(last, m.index))
    last = m.index + m[0].length
    const [, closing, rawName, rawAttrs] = m
    const name = rawName.toLowerCase()
    if (!ALLOWED_TAGS.has(name)) continue
    if (closing) {
      if (!VOID_TAGS.has(name)) out += `</${name}>`
      continue
    }
    const allowed = new Set([...(ALLOWED_ATTRS['*'] ?? []), ...(ALLOWED_ATTRS[name] ?? [])])
    let attrs = ''
    for (const a of rawAttrs.matchAll(ATTR_RE)) {
      const key = a[1].toLowerCase()
      if (!allowed.has(key)) continue
      const value = decodeBasic(a[2] ?? a[3] ?? a[4] ?? '')
      if ((key === 'href' || key === 'src') && !SAFE_URL.test(value.replace(/[\u0000- ]/g, ''))) continue
      attrs += ` ${key}="${escapeAttr(value)}"`
    }
    if (name === 'a' && /\starget=/.test(attrs)) attrs += ' rel="noopener noreferrer"'
    out += `<${name}${attrs}>`
  }
  return out + text(stripped.slice(last))
}

type Purify = { sanitize: (html: string, cfg?: object) => string }
let lib: Purify | null = null

export const useSanitizeHtml = () => {
  const ready = useState<boolean>('sanitize-html-ready', () => false)

  if (import.meta.client) {
    onMounted(async () => {
      if (!lib) lib = (await import('dompurify')).default
      ready.value = true
    })
  }

  // reads ready.value so the template re-renders once DOMPurify arrives
  return (html?: string | null) => (ready.value && lib ? lib.sanitize(html || '', { ADD_ATTR: ['target'] }) : sanitizeHtmlBasic(html || ''))
}
