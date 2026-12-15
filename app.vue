<template>
  <UiToaster rich-colors :position="isConsole ? 'top-right' : undefined" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <LazyChatWidget hydrate-on-idle />
  <ElementsGlobalLoading />
</template>

<script setup lang="ts">
const isConsole = computed(() => useRoute().path.startsWith('/console'))

// <html lang> follows the active locale; hreflang/canonical stay with usePageSeo (strategy is no_prefix)
const localeHead = useLocaleHead({ seo: false, dir: false })
useHead(() => ({ htmlAttrs: { lang: localeHead.value.htmlAttrs?.lang } }))
</script>
