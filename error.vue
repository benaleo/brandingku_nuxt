<template>
  <NuxtLayout>
    <main class="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p class="text-sm font-medium text-muted-foreground">{{ status }}</p>
      <h1 class="mt-2 text-2xl font-semibold text-foreground">{{ heading }}</h1>
      <p class="mt-3 text-muted-foreground">{{ message }}</p>
      <button
        type="button"
        class="mt-8 inline-flex h-11 items-center rounded-md bg-brand px-6 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        @click="handleError"
      >
        {{ $t('common.backHome', 'Kembali ke beranda') }}
      </button>
    </main>
  </NuxtLayout>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const status = computed(() => props.error?.statusCode || 500)
const isNotFound = computed(() => status.value === 404)
const heading = computed(() => (isNotFound.value ? 'Halaman tidak ditemukan' : 'Terjadi kesalahan'))
const message = computed(() =>
  isNotFound.value
    ? 'Halaman yang Anda cari tidak ada atau sudah dipindahkan.'
    : 'Silakan coba lagi beberapa saat lagi.',
)

useHead({ title: () => `${status.value} - Brandingku`, meta: [{ name: 'robots', content: 'noindex' }] })

const handleError = () => clearError({ redirect: '/' })
</script>
