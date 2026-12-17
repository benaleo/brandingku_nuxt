<script setup lang="ts">
// Catalogue card of a product: picture, category, name and starting price. A plain link, so
// it also gives crawlers an internal link when rendered on the server.
const props = defineProps<{
  product: {
    id: string | number
    slug: string
    name: string
    image?: string | null
    category?: { name?: string | null } | null
    additionals?: { price: number; is_active?: boolean }[] | null
  }
}>()

const STORAGE_URL = useRuntimeConfig().public.STORAGE_URL
const mediaUrl = useMediaUrl()
const broken = ref(false)
const CARD_SIZES = '(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw'

const minPrice = computed(() => {
  const prices = (props.product.additionals || [])
    .filter((a) => a?.is_active !== false)
    .map((a) => Number(a?.price) || 0)
    .filter((n) => n > 0)
  return prices.length ? Math.min(...prices) : 0
})
const formatPrice = (n: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
</script>

<template>
  <article class="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-lg">
    <NuxtLink :to="`/product/${product.slug}`" class="flex flex-1 flex-col">
      <div class="relative aspect-square overflow-hidden bg-muted">
        <img
          v-if="product.image && !broken"
          v-bind="responsiveImage(mediaUrl(product.image), CARD_SIZES, false)"
          :alt="product.name"
          loading="lazy"
          decoding="async"
          width="400"
          height="400"
          class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          @error="onResponsiveImageError($event) && (broken = true)"
        />
        <div v-else class="flex h-full w-full items-center justify-center text-4xl font-bold uppercase text-brand-text/40">
          {{ product.name?.charAt(0) }}
        </div>
      </div>
      <div class="flex flex-1 flex-col p-3 sm:p-4">
        <p v-if="product.category?.name" class="truncate text-[11px] font-medium uppercase tracking-wide text-brand-text sm:text-xs">
          {{ product.category.name }}
        </p>
        <h3 class="mt-0.5 line-clamp-2 text-sm font-semibold text-foreground sm:text-base">{{ product.name }}</h3>
        <div class="mt-auto pt-2">
          <template v-if="minPrice > 0">
            <span class="block text-[11px] text-muted-foreground">{{ $t('app.productPage.startingFrom') }}</span>
            <span class="text-sm font-bold text-foreground sm:text-base">{{ formatPrice(minPrice) }}</span>
            <span class="text-xs text-muted-foreground">{{ $t('app.productPage.perPcs') }}</span>
          </template>
          <span v-else class="text-sm font-bold text-brand-text">{{ $t('app.productPage.askNow') }}</span>
        </div>
      </div>
    </NuxtLink>
  </article>
</template>
