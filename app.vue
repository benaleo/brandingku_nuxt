<template>
  <UiToaster rich-colors :position="isConsole ? 'top-right' : undefined" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <LazyChatWidget hydrate-on-idle />
  <ElementsGlobalLoading />
</template>

<script setup lang="ts">
const route = useRoute()
const isConsole = computed(() => route.path.startsWith('/console'))

// <html lang> follows the active locale; hreflang/canonical stay with usePageSeo (strategy is no_prefix)
const localeHead = useLocaleHead({ seo: false, dir: false })
useHead(() => ({ htmlAttrs: { lang: localeHead.value.htmlAttrs?.lang } }))

// Cloudflare Web Analytics: public storefront only, and only when a token is configured
const cfToken = String(useRuntimeConfig().public.cfAnalyticsToken || '').trim()
if (cfToken) {
  useHead({
    script: computed(() => isConsole.value ? [] : [{
      key: 'cf-beacon',
      src: 'https://static.cloudflareinsights.com/beacon.min.js',
      defer: true,
      'data-cf-beacon': JSON.stringify({ token: cfToken }),
    }]),
  })
}
</script>
