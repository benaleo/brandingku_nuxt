<script setup lang="ts">
// <img> with a shimmer placeholder until the picture has loaded, then a fade-out of the placeholder.
// Renders the img plus its overlays as siblings, so the parent must be `relative` and sized (aspect
// box) to avoid layout shift. A failed picture is replaced by a neutral placeholder and reported
// through @error. Other attributes (class, loading, width, height, decoding...) go to the img.
import { ImageOff } from 'lucide-vue-next'
import { Skeleton } from '@/components/ui/skeleton'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  src?: string | null
  sizes?: string
  alt: string
}>()
const emit = defineEmits<{ error: [event?: Event] }>()

const loaded = ref(false)
const failed = ref(false)
const img = ref<HTMLImageElement>()

// responsive copies when the picture has them; the failure fallback below is handled here
const bound = computed(() => responsiveImage(props.src, props.sizes || '100vw', false))

function fail() {
  const el = img.value
  // a srcset candidate failed: retry the original src before giving up
  if (el?.hasAttribute('srcset')) {
    el.removeAttribute('srcset')
    el.removeAttribute('sizes')
    return
  }
  failed.value = true
  emit('error')
}

// the picture may have finished (or failed) before hydration attached the listeners
function sync() {
  const el = img.value
  if (!el || !el.complete) return
  if (el.naturalWidth > 0) loaded.value = true
  else fail()
}

onMounted(sync)
watch(() => props.src, () => {
  loaded.value = false
  failed.value = false
  nextTick(sync)
})
</script>

<template>
  <img
    ref="img"
    v-bind="{ ...$attrs, ...bound }"
    :alt="alt"
    :class="{ invisible: failed }"
    @load="loaded = true"
    @error="fail"
  />
  <Transition leave-active-class="transition-opacity duration-300 motion-reduce:transition-none" leave-to-class="opacity-0">
    <Skeleton v-if="!loaded && !failed" class="loading-image-skeleton pointer-events-none absolute inset-0 rounded-none bg-foreground/[0.06]" aria-hidden="true" />
  </Transition>
  <div v-if="failed" class="absolute inset-0 flex items-center justify-center bg-muted text-muted-foreground" role="img" :aria-label="alt">
    <ImageOff class="size-1/4 max-h-8 max-w-8 min-h-4 min-w-4 opacity-60" aria-hidden="true" />
  </div>
</template>

<style scoped>
/* appears only after a short delay so cached pictures never flash it */
.loading-image-skeleton {
  animation: loading-image-in 120ms linear 150ms backwards, loading-image-shimmer 1.4s ease-in-out infinite;
  background-image: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--foreground) 9%, transparent) 50%, transparent 100%);
  background-size: 200% 100%;
  background-repeat: no-repeat;
}
@keyframes loading-image-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes loading-image-shimmer { from { background-position: 200% 0 } to { background-position: -100% 0 } }
@media (prefers-reduced-motion: reduce) {
  .loading-image-skeleton { animation: loading-image-in 120ms linear 150ms backwards; background-image: none; }
}
</style>
