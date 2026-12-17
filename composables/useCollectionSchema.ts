import { computed, toValue, type MaybeRefOrGetter } from 'vue'

type CollectionItem = { name: string; path: string; image?: string | null }

// CollectionPage + ItemList structured data for list-style pages (categories, portfolio)
export const useCollectionSchema = (opts: {
  name: MaybeRefOrGetter<string>
  description?: MaybeRefOrGetter<string | null | undefined>
  items: MaybeRefOrGetter<CollectionItem[]>
}) => {
  const origin = useSiteOrigin()
  const route = useRoute()
  const absolute = (u: string) => (/^https?:\/\//.test(u) ? u : `${origin}${u.startsWith('/') ? '' : '/'}${u}`)

  useHead({
    script: [{
      type: 'application/ld+json',
      key: 'collection-schema',
      innerHTML: computed(() => {
        const name = toValue(opts.name)
        if (!name) return ''
        const items = toValue(opts.items) || []
        const description = toPlainText(toValue(opts.description))
        return JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name,
          ...(description ? { description } : {}),
          url: `${origin}${route.path.replace(/\/+$/, '')}`,
          isPartOf: { '@id': `${origin}/#website` },
          ...(items.length
            ? {
                mainEntity: {
                  '@type': 'ItemList',
                  numberOfItems: items.length,
                  itemListElement: items.map((item, i) => ({
                    '@type': 'ListItem',
                    position: i + 1,
                    name: item.name,
                    url: absolute(item.path),
                    ...(item.image ? { image: absolute(item.image) } : {}),
                  })),
                },
              }
            : {}),
        }).replace(/</g, '\\u003c')
      }),
    }],
  })
}
