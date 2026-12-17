// Pictures uploaded through the API come with 320/640/1280 px WebP copies stored next to them
// ("<name>-r.webp" -> "<name>-r@320.webp"). The "-r" before the extension marks an upload that has
// them; older pictures lack it and keep their plain src, so they never request a missing copy.
// A narrow original has no wider copies, so a failed srcset candidate falls back to the original.
const VARIANT_WIDTHS = [320, 640, 1280]
const MARKED = /-r\.webp(?=$|[?#])/

// drops the srcset of an <img> whose candidate failed so the browser reloads the original src
const DROP_SRCSET = "if(this.getAttribute('srcset')){this.removeAttribute('srcset');this.removeAttribute('sizes')}"

export type ResponsiveImageAttrs = {
  src: string
  srcset?: string
  sizes?: string
  onerror?: string
}

export const hasImageVariants = (url?: string | null): boolean => !!url && MARKED.test(url)

export const imageVariantUrl = (url: string, width: number): string => url.replace(MARKED, `-r@${width}.webp`)

// inlineFallback adds a plain onerror attribute, which also works before hydration. Leave it off
// where a Vue @error handler already exists and call onResponsiveImageError from it instead.
export function responsiveImage(url: string | null | undefined, sizes: string, inlineFallback = true): ResponsiveImageAttrs {
  const src = url || ''
  if (!hasImageVariants(src)) return { src }
  const attrs: ResponsiveImageAttrs = {
    src,
    srcset: VARIANT_WIDTHS.map((w) => `${imageVariantUrl(src, w)} ${w}w`).join(', '),
    sizes,
  }
  if (inlineFallback) attrs.onerror = DROP_SRCSET
  return attrs
}

// For @error on an <img> bound with responsiveImage(..., false). Returns true when the picture
// really failed; false when a srcset candidate failed and the original src is being retried.
export function onResponsiveImageError(event: Event): boolean {
  const img = event.target as HTMLImageElement | null
  if (img?.hasAttribute('srcset')) {
    img.removeAttribute('srcset')
    img.removeAttribute('sizes')
    return false
  }
  return true
}

export const useResponsiveImage = () => ({ responsiveImage, onResponsiveImageError, hasImageVariants, imageVariantUrl })
