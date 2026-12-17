<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import Autoplay from "embla-carousel-autoplay";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProductDetail } from "~/composables/useProductDetail";
import HeaderProduct from "~/components/HeaderProduct.vue";
import { ArrowLeftIcon, ChevronLeft, ChevronRight, Bell, BellOff, Check, Heart, MessageCircle, Minus, Plus, ShoppingCart, X } from "lucide-vue-next";
import { toast } from "vue-sonner";

const sanitize = useSanitizeHtml()

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const slug = computed(() => String(route.params.slug || ""));
const {
  data: detail,
  loading,
  error,
  setSlug,
} = useProductDetail(slug.value);
const { gqlFetch } = useGql();
const config = useRuntimeConfig();
const STORAGE_URL = config.public.STORAGE_URL;
const mediaUrl = useMediaUrl();

// Layanan branding: nama bisa diklik, satu thumbnail 150x150 berganti mengikuti pilihan dan
// otomatis maju tiap 2 detik. Klik thumbnail membuka preview.
type BrandingSample = { id: number; name: string; description: string; image: string };
const ROTATE_MS = 2000;
const sampleList = computed<BrandingSample[]>(() => detail.value?.samples || []);
const currentIndex = ref(0);
const currentSample = computed<BrandingSample | null>(() => sampleList.value[currentIndex.value] ?? null);
const previewSample = ref<BrandingSample | null>(null);
const sampleSrc = (path: string) => mediaUrl(path);

let rotateTimer: ReturnType<typeof setInterval> | null = null;
const stopRotation = () => {
  if (rotateTimer) {
    clearInterval(rotateTimer);
    rotateTimer = null;
  }
};
const startRotation = () => {
  stopRotation();
  if (!import.meta.client || sampleList.value.length < 2) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  rotateTimer = setInterval(() => {
    if (document.hidden || previewSample.value) return;
    currentIndex.value = (currentIndex.value + 1) % sampleList.value.length;
  }, ROTATE_MS);
};
// a click restarts the two seconds so the chosen sample is readable
const selectSample = (index: number) => {
  currentIndex.value = index;
  startRotation();
};
const openPreview = () => {
  if (currentSample.value) previewSample.value = currentSample.value;
};
const closePreview = () => { previewSample.value = null };

const onSampleKeydown = (event: KeyboardEvent) => {
  if (event.key === "Escape") closePreview();
};
onMounted(() => {
  startRotation();
  window.addEventListener("keydown", onSampleKeydown);
});
onBeforeUnmount(() => {
  stopRotation();
  window.removeEventListener("keydown", onSampleKeydown);
  document.body.style.overflow = "";
});
watch(sampleList, () => {
  currentIndex.value = 0;
  startRotation();
});
watch(previewSample, (open) => {
  if (import.meta.client) document.body.style.overflow = open ? "hidden" : "";
});

const { loggedIn, createWishlist } = useWishlist();

const handleAddToWishlist = async () => {
  if (!loggedIn.value) {
    router.push({ path: "/console/auth", query: { redirect: route.fullPath } });
    return;
  }

  const productId = (detail.value as any)?.id;
  if (!productId) return;
  await createWishlist(Number(productId));
};

const selectedColor = ref<string>("");
// variant is taken from additional name
const selectedVariantName = ref<string>("");

const namedVariants = computed(() => (detail.value?.additionals || []).filter((a) => a.name?.trim()));

// compute selected additional by name
const selectedAdditional = computed(() => {
  const adds = detail.value?.additionals || [];
  return adds.find((a) => a.name === selectedVariantName.value);
});

// helpers
const formatIDR = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0);

// branding methods picked by the customer; several can be combined
const selectedBrandings = ref<number[]>([]);
const brandingOptions = computed(() => detail.value?.brandings || []);
const chosenBrandings = computed(() => brandingOptions.value.filter((b) => selectedBrandings.value.includes(b.id)));
const brandingMin = computed(() => chosenBrandings.value.reduce((least, b) => Math.max(least, brandingMinQty(b.tiers)), 0));

// quantity starts at the variant's MOQ and never goes below it or a chosen branding's minimum
const variantMoq = computed(() => Math.max(1, Number(selectedAdditional.value?.moq) || 1));
const minQty = computed(() => Math.max(variantMoq.value, brandingMin.value));
const quantity = ref(1);
watch(variantMoq, (moq) => { quantity.value = Math.max(moq, brandingMin.value); }, { immediate: true });

// another product starts again from its own minimum
watch(() => detail.value?.id, () => { quantity.value = minQty.value; });

// branding cost per piece at the current quantity
const brandingUnit = computed(() =>
  chosenBrandings.value.reduce((sum, b) => sum + (brandingPriceAt(b.tiers, quantity.value) ?? 0), 0)
);
const brandingLabel = (b: { tiers: { min_qty: number; price: number }[] }) => {
  const price = brandingPriceAt(b.tiers, quantity.value);
  if (price == null) return t("app.productPage.detail.brandingMin", { qty: brandingMinQty(b.tiers) });
  return price > 0 ? t("app.productPage.detail.brandingPerPcs", { price: formatIDR(price) }) : t("app.productPage.detail.brandingFree");
};
const toggleBranding = (b: { id: number; name: string; tiers: { min_qty: number; price: number }[] }) => {
  if (selectedBrandings.value.includes(b.id)) {
    selectedBrandings.value = selectedBrandings.value.filter((id) => id !== b.id);
    return;
  }
  selectedBrandings.value = [...selectedBrandings.value, b.id];
  const least = Math.min(brandingMinQty(b.tiers), 100000);
  if (quantity.value < least) {
    quantity.value = least;
    toast.info(t("app.productPage.detail.brandingRaised", { qty: least, name: b.name }));
  }
};

// the variant discount applied to a price per piece, rounded down like the server
const applyDiscount = (base: number) => {
  const a = selectedAdditional.value;
  const disc = Number(a?.discount) || 0;
  if (!a || disc <= 0) return Math.max(0, Math.floor(base));
  const final =
    String(a.discount_type).toUpperCase() === "PERCENTAGE"
      ? base - (base * disc) / 100
      : base - disc;
  return Math.max(0, Math.floor(final));
};

// price per piece for a quantity: the wholesale tier with the largest minimum not above it
const tierBase = (qty: number) => {
  const a = selectedAdditional.value;
  let best = Number(a?.price) || 0;
  let bestMin = 0;
  for (const t of a?.price_tiers || []) {
    if (t.min_qty <= qty && t.min_qty > bestMin) {
      best = t.price;
      bestMin = t.min_qty;
    }
  }
  return best;
};

// every price row of the selected variant: default first, then wholesale tiers
const priceRows = computed(() => {
  const a = selectedAdditional.value;
  if (!a?.price_tiers?.length) return [];
  const rows = [{ from: 1, price: applyDiscount(Number(a.price) || 0) }];
  for (const t of a.price_tiers) rows.push({ from: t.min_qty, price: applyDiscount(t.price) });
  return rows.map((r, i) => ({ ...r, to: i + 1 < rows.length ? rows[i + 1].from - 1 : null }));
});

const displayedPrice = computed(() => {
  const a = selectedAdditional.value;
  if (!a) return detail.value ? detail.value.price : 0;
  return applyDiscount(tierBase(quantity.value));
});

// no price set: the customer has to ask the admin
const isAskAdmin = computed(() => displayedPrice.value <= 0);
// without stock there is nothing to set a quantity for; the notify-me button takes over
const stockAvailable = computed(() => displayedStock.value > 0);

// while typing, follow valid numbers so the price per piece updates live; @change clamps
const previewQuantity = (value: string) => {
  if (!stockAvailable.value) return;
  const n = Math.floor(Number(value));
  if (Number.isFinite(n) && n >= minQty.value && n <= 100000) quantity.value = n;
};
const setQuantity = (value: number | string) => {
  if (!stockAvailable.value) return;
  const n = Math.floor(Number(value));
  quantity.value = Number.isFinite(n) ? Math.min(Math.max(n, minQty.value), 100000) : minQty.value;
};

// buy now skips the cart; guests sign in first and come back to the same checkout
const handleBuyNow = () => {
  const variant = selectedAdditional.value;
  if (!variant) {
    toast.error(t("app.cartPage.selectVariant"));
    return;
  }
  const branding = brandingKey(selectedBrandings.value);
  const target = `/checkout?item=${variant.id}&qty=${quantity.value}${branding ? `&branding=${branding}` : ""}`;
  if (loggedIn.value) router.push(target);
  else router.push({ path: "/console/auth", query: { redirect: target } });
};

const { add: addToCart } = useCart();
const adding = ref(false);
const handleAddToCart = async () => {
  // guests sign in first and come back to this product
  if (!loggedIn.value) {
    router.push({ path: "/console/auth", query: { redirect: route.fullPath } });
    return;
  }
  const variant = selectedAdditional.value;
  if (!variant) {
    toast.error(t("app.cartPage.selectVariant"));
    return;
  }
  adding.value = true;
  try {
    await addToCart(Number(variant.id), quantity.value, undefined, selectedBrandings.value);
    toast.success(t("app.cartPage.added", { name: detail.value?.name || variant.name }));
  } catch (e: any) {
    toast.error(cartErrorMessage(e, t("app.cartPage.failed")));
  } finally {
    adding.value = false;
  }
};
// restock alert for a sold-out variant; guests sign in first and come back here
const alertBusy = ref(false);
const toggleStockAlert = async (subscribe: boolean) => {
  const variant = selectedAdditional.value;
  if (!variant) return;
  if (!loggedIn.value) {
    router.push({ path: "/console/auth", query: { redirect: route.fullPath } });
    return;
  }
  alertBusy.value = true;
  try {
    await gqlFetch(
      subscribe
        ? `mutation subscribeStockAlert($id: Int!) { subscribeStockAlert(product_additional_id: $id) }`
        : `mutation unsubscribeStockAlert($id: Int!) { unsubscribeStockAlert(product_additional_id: $id) }`,
      { id: Number(variant.id) },
      { auth: true },
    );
    variant.stock_alert_subscribed = subscribe;
    toast.success(t(subscribe ? "app.productPage.detail.notifyOn" : "app.productPage.detail.notifyOff"));
  } catch (e: any) {
    toast.error(e?.message || t("app.productPage.detail.notifyFailed"));
  } finally {
    alertBusy.value = false;
  }
};

// other products of the category, fetched on the server so the page carries the links
type SimilarProduct = { id: string; slug: string; name: string; image?: string | null; category?: { name?: string } | null; additionals?: { price: number; is_active?: boolean }[] };
// pauses while hovered or focused so it never moves under the visitor
const similarAutoplay = [Autoplay({ delay: 4000, stopOnInteraction: false, stopOnMouseEnter: true, stopOnFocusIn: true })];
const { data: similar } = await useAsyncData<SimilarProduct[]>(
  () => `product-similar-${slug.value}`,
  async () => {
    if (!slug.value) return [];
    try {
      const res = await gqlFetch<{ getSimilarProducts: SimilarProduct[] }>(
        `query getSimilarProducts($slug: String!, $limit: Int) {
          getSimilarProducts(slug: $slug, limit: $limit) {
            id slug name image category { name } additionals { price is_active }
          }
        }`,
        { slug: slug.value, limit: 12 },
      );
      return res?.getSimilarProducts || [];
    } catch {
      return [];
    }
  },
  { watch: [slug], default: () => [] },
);

const { openChat } = useChatWidget();
const askAdmin = () => {
  const name = detail.value?.name || "";
  const variant = selectedVariantName.value ? ` (${selectedVariantName.value})` : "";
  openChat(t("app.productPage.detail.askPriceMessage", { name, variant }));
};

// the default price, struck through when a discount or wholesale tier makes it cheaper
const displayedOriginal = computed(() => {
  const a = selectedAdditional.value;
  if (!a) return detail.value?.originalPrice || null;
  const base = Math.floor(Number(a.price) || 0);
  return displayedPrice.value < base ? base : null;
});

const activeRow = computed(() => {
  const rows = priceRows.value;
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].from <= quantity.value) return i;
  return 0;
});

const displayedStock = computed(() =>
  selectedAdditional.value
    ? Number(selectedAdditional.value.stock) || 0
    : detail.value?.inStock
    ? 1
    : 0
);
const displayedMoq = computed(() =>
  selectedAdditional.value ? Number(selectedAdditional.value.moq) || 0 : null
);
const displayedDiscountInfo = computed(() => {
  const a = selectedAdditional.value;
  if (!a) return null;
  const disc = Number(a.discount) || 0;
  if (disc <= 0) return null;
  const type = String(a.discount_type).toUpperCase();
  return type === "PERCENTAGE" ? `${disc}%` : formatIDR(disc);
});

// derive attributes/colors for the selected variant
const variantAttributes = computed<{ key: string; value: string }[] | null>(
  () => {
    const a = selectedAdditional.value;
    if (!a || !a.attributes) return null;
    try {
      const parsed = JSON.parse(a.attributes);
      if (!Array.isArray(parsed)) return null;
      return parsed
        .filter(
          (it: any) =>
            it && typeof it.key === "string" && typeof it.value === "string"
        )
        .map((it: any) => ({ key: it.key, value: it.value }));
    } catch {
      return null;
    }
  }
);

// colour variants take precedence over colour attributes on the price variants
const colorOptions = computed<string[]>(() => {
  const named = detail.value?.colorVariants?.map((c) => c.name) || [];
  if (named.length) return named;
  return variantColors.value?.length ? variantColors.value : detail.value?.colors || [];
});
// the gallery shows the chosen colour's picture, or the main image when it has none
const focusImage = computed(() => {
  const img = detail.value?.colorVariants?.find((c) => c.name === selectedColor.value)?.image;
  return img ? mediaUrl(img) : undefined;
});

const variantColors = computed<string[] | null>(() => {
  const attrs = variantAttributes.value;
  if (!attrs) return null;
  const colorValues = attrs
    .filter((kv) => /color/i.test(kv.key))
    .flatMap((kv) =>
      kv.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
  const unique = Array.from(new Set(colorValues));
  return unique.length ? unique : null;
});

const handleBack = () => {
  if (process.client) {
    const lastHistory = localStorage.getItem('lastHistory') || '/';
    navigateTo(lastHistory);
  } else {
    navigateTo('/');
  }
}

watch(
  detail,
  (v) => {
    if (!v) return;
    // no colour is chosen up front: the gallery opens on the product's main picture
    // default variant: first additional name
    if (!selectedVariantName.value && (v.additionals?.length || 0) > 0) {
      selectedVariantName.value = v.additionals?.[0]?.name || "";
    }
  },
  { immediate: true }
);

// lifts the chat widget above the mobile action bar
useHead({ htmlAttrs: { class: "has-bottom-bar" } });

usePageSeo({
  title: () =>
    detail.value?.name
      ? t("app.productPage.detail.metaTitle", { name: detail.value.name })
      : t("app.productPage.detail.metaFallback"),
  description: () =>
    detail.value?.description ||
    (detail.value?.name ? t("app.productPage.detail.metaDescription", { name: detail.value.name }) : ""),
  image: () => (detail.value?.images[0] ? mediaUrl(detail.value.images[0]) : null),
});

// structured data so search engines can show the product with price and stock
const siteOrigin = useSiteOrigin();
useHead({
  script: [{
    type: "application/ld+json",
    key: "product-schema",
    innerHTML: computed(() => {
      const p = detail.value;
      if (!p) return "";
      const url = `${siteOrigin}/product/${encodeURIComponent(p.slug)}`;
      return JSON.stringify([
        {
          "@context": "https://schema.org",
          "@type": "Product",
          name: p.name,
          sku: p.slug,
          url,
          image: p.images.map((img) => mediaUrl(img)),
          ...(toPlainText(p.description) ? { description: toPlainText(p.description) } : {}),
          ...(p.category ? { category: p.category } : {}),
          brand: { "@type": "Brand", name: "Brandingku" },
          // price is the lowest per-piece price; unpriced products carry no offer rather than a Rp0 one
          ...(p.price > 0
            ? {
                offers: {
                  "@type": "Offer",
                  url,
                  priceCurrency: "IDR",
                  price: p.price,
                  availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                  itemCondition: "https://schema.org/NewCondition",
                  seller: { "@type": "Organization", name: "Brandingku" },
                },
              }
            : {}),
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: siteOrigin },
            { "@type": "ListItem", position: 2, name: t("app.productPage.title"), item: `${siteOrigin}/product` },
            { "@type": "ListItem", position: 3, name: p.name, item: url },
          ],
        },
      // "<" escaped so a closing script tag inside a description cannot end the block
      ]).replace(/</g, "\\u003c");
    }),
  }],
});

// Handle same-route param changes; the new slug refetches through useProductDetail
watch(slug, (val) => {
  selectedBrandings.value = [];
  setSlug(val);
});

definePageMeta({
  layout: "page-layout",
});
</script>

<template>
  <HeaderProduct :title="detail?.name || (error ? $t('app.productPage.detail.product') : '')" />

  <!-- back fixed button -->
  <button
    class="group fixed right-5 lg:right-20 top-24 z-50 p-4 bg-green-200 hover:bg-green-400 dark:bg-brand/30 dark:hover:bg-brand/50 rounded-full flex gap-2"
    @click="handleBack"
  >
    <span class="group-hover:block hidden">{{ $t('app.productPage.detail.back') }}</span>
    <ArrowLeftIcon class="w-6 h-6" />
  </button>

  <div class="bg-card app-container px-4 pt-8 pb-28 md:pt-10 lg:pb-12">
    <!-- skeleton until the product arrives -->
    <div v-if="loading || (!detail && !error)" class="space-y-8" role="status" :aria-label="$t('app.productPage.detail.loading')">
      <Skeleton class="h-4 w-56" />
      <div class="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        <div class="-mx-4 space-y-3 sm:mx-0">
          <Skeleton class="aspect-square w-full rounded-none sm:rounded-xl" />
          <div class="flex gap-2 px-4 sm:px-0">
            <Skeleton v-for="i in 4" :key="i" class="size-16 rounded-lg" />
          </div>
        </div>
        <div class="space-y-6 pr-0 md:pr-12">
          <div class="space-y-2">
            <Skeleton class="h-8 w-3/4" />
            <Skeleton class="h-4 w-1/3" />
          </div>
          <Skeleton class="h-9 w-40" />
          <div class="space-y-2">
            <Skeleton class="h-4 w-16" />
            <div class="flex gap-2">
              <Skeleton v-for="i in 3" :key="i" class="h-9 w-20 rounded-full" />
            </div>
          </div>
          <div class="space-y-2">
            <Skeleton class="h-4 w-16" />
            <Skeleton class="h-9 w-[220px]" />
          </div>
          <Skeleton class="h-9 w-36" />
          <div class="hidden gap-3 lg:flex">
            <Skeleton class="h-9 flex-1" />
            <Skeleton class="size-9" />
            <Skeleton class="size-9" />
          </div>
          <div class="space-y-2">
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-2/3" />
          </div>
        </div>
      </div>
    </div>
    <div v-else-if="error" class="flex flex-col items-center gap-4 py-10 text-center">
      <p class="text-lg font-semibold text-foreground">
        {{ error === "Product not found" ? $t('app.productPage.detail.notFound') : $t('app.productPage.detail.loadFailed') }}
      </p>
      <NuxtLink
        to="/product"
        class="inline-flex items-center justify-center rounded-lg bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-hover"
      >
        {{ $t('app.productPage.detail.browseAll') }}
      </NuxtLink>
    </div>

    <div v-else-if="detail" class="space-y-8">
      
    <!-- Breadcrumb -->
    <div class="app-container mx-auto text-sm text-muted-foreground">
      <NuxtLink to="/" class="hover:text-primary">{{ $t('app.productPage.detail.home') }}</NuxtLink>
      <span class="mx-1">/</span>
      <span class="hover:text-primary">{{
        detail.category || $t('app.productPage.detail.product')
      }}</span>
      <span class="mx-1">/</span>
      <span class="text-primary">{{ detail.name }}</span>
    </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
        <!-- Gallery -->
        <div class="-mx-4 sm:mx-0">
          <AtomsProductThumbnail
            :images="detail.images.map((img: string) => mediaUrl(img))"
            :focus="focusImage"
            class="lg:sticky lg:top-24"
          />
        </div>

        <!-- Info -->
        <div class="pr-0 md:pr-12">
          <h1 class="text-2xl md:text-3xl font-bold tracking-tight">
            {{ detail.name }}
          </h1>
          <p v-if="detail.category" class="text-muted-foreground mt-1">
            {{ detail.category }}
          </p>

          <!-- Price -->
          <div v-if="!isAskAdmin" class="mt-6 flex items-center gap-3">
            <span class="text-3xl font-bold">
              {{ formatIDR(displayedPrice) }}
            </span>
            <span
              v-if="displayedOriginal"
              class="text-lg text-muted-foreground line-through"
            >
              {{ formatIDR(displayedOriginal as number) }}
            </span>
          </div>
          <p v-if="!isAskAdmin && brandingUnit > 0" class="mt-1 text-sm text-foreground/80">
            {{ $t('app.productPage.detail.brandingTotal', { branding: formatIDR(brandingUnit), total: formatIDR(displayedPrice + brandingUnit) }) }}
          </p>

          <!-- Stock status of the selected variant, above the pickers -->
          <div class="mt-6" role="status">
            <Badge v-if="displayedStock > 0" variant="secondary" class="bg-brand-soft-strong text-brand-text">{{ $t('app.productPage.detail.available') }}</Badge>
            <Badge v-else variant="secondary" class="bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400">{{ $t('app.productPage.detail.unavailable') }}</Badge>
          </div>

          <!-- Color: the product's colour variants, else colours from the selected variant's attributes -->
          <div v-if="colorOptions.length" class="mt-6">
            <h3 class="text-sm font-medium mb-2">
              {{ $t('app.productPage.detail.color') }}<span v-if="selectedColor" class="font-normal text-muted-foreground">: {{ selectedColor }}</span>
            </h3>
            <div v-if="detail.colorVariants.length" class="flex flex-wrap gap-2">
              <button
                v-for="c in detail.colorVariants"
                :key="c.name"
                type="button"
                :title="c.name"
                :aria-label="c.name"
                :aria-pressed="c.name === selectedColor"
                class="flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-all"
                :class="c.name === selectedColor ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:border-input'"
                @click="selectedColor = c.name"
              >
                <img
                  v-if="c.image"
                  :src="mediaUrl(c.image)"
                  alt=""
                  class="size-7 rounded-full object-cover"
                  loading="lazy"
                />
                <span v-else class="size-7 rounded-full bg-muted"></span>
                {{ c.name }}
              </button>
            </div>
            <div v-else class="flex gap-2 flex-wrap">
              <button
                v-for="color in colorOptions"
                :key="color"
                @click="selectedColor = color"
                class="px-3 py-1.5 border rounded-full text-sm transition-all"
                :class="{
                  'border-primary bg-primary/10 text-primary':
                    color === selectedColor,
                  'border-border hover:border-input':
                    color !== selectedColor,
                }"
              >
                {{ color }}
              </button>
            </div>
          </div>

          <!-- Variant (from additional name) -->
          <div v-if="detail.additionals?.length" class="mt-6">
            <!-- an unnamed variant cannot be a select option (empty values throw and break navigation) -->
            <template v-if="namedVariants.length">
              <h3 class="text-sm font-medium mb-2">{{ $t('app.productPage.detail.variant') }}</h3>
              <Select v-model="selectedVariantName">
                <SelectTrigger class="w-[220px]">
                  <SelectValue :placeholder="$t('app.productPage.detail.selectVariant')" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="a in namedVariants"
                    :key="a.id"
                    :value="a.name"
                  >
                    {{ a.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </template>
            <!-- branding methods, priced per piece at the chosen quantity -->
            <div v-if="brandingOptions.length" class="mt-6">
              <h3 class="text-sm font-medium">{{ $t('app.productPage.detail.branding') }}</h3>
              <p class="mb-2 text-xs text-muted-foreground">{{ $t('app.productPage.detail.brandingHint') }}</p>
              <div class="flex flex-col gap-2">
                <button
                  v-for="b in brandingOptions"
                  :key="b.id"
                  type="button"
                  :aria-pressed="selectedBrandings.includes(b.id)"
                  class="flex items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors"
                  :class="selectedBrandings.includes(b.id) ? 'border-brand bg-brand-soft' : 'border-border hover:border-input'"
                  @click="toggleBranding(b)"
                >
                  <span
                    class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border"
                    :class="selectedBrandings.includes(b.id) ? 'border-brand bg-brand text-white' : 'border-input bg-card'"
                  >
                    <Check v-if="selectedBrandings.includes(b.id)" class="size-3" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-baseline justify-between gap-2">
                      <span class="font-medium text-foreground">{{ b.name }}</span>
                      <span
                        class="shrink-0 text-xs font-semibold"
                        :class="brandingPriceAt(b.tiers, quantity) == null ? 'text-amber-700 dark:text-warning-foreground' : 'text-brand-text'"
                      >{{ brandingLabel(b) }}</span>
                    </span>
                    <span v-if="b.description" class="mt-0.5 block text-xs text-muted-foreground">{{ b.description }}</span>
                    <span v-if="b.tiers.length > 1" class="mt-0.5 block text-xs text-muted-foreground">{{ describeBrandingTiers(b.tiers) }}</span>
                  </span>
                </button>
              </div>
            </div>

            <div v-if="selectedAdditional" class="mt-4">
              <h3 class="text-sm font-medium mb-2">{{ $t('app.cartPage.quantity') }}</h3>
              <div class="inline-flex items-center rounded-md border" :class="{ 'opacity-60': !stockAvailable }">
                <button
                  type="button"
                  class="inline-flex size-9 items-center justify-center text-muted-foreground hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-40"
                  :aria-label="$t('app.cartPage.decrease')"
                  :disabled="!stockAvailable || quantity <= minQty"
                  @click="setQuantity(quantity - 1)"
                >
                  <Minus class="size-4" />
                </button>
                <input
                  :value="quantity"
                  type="number"
                  inputmode="numeric"
                  :min="minQty"
                  :aria-label="$t('app.cartPage.quantity')"
                  :title="stockAvailable ? undefined : $t('app.productPage.detail.outOfStock')"
                  :disabled="!stockAvailable"
                  class="h-9 w-20 border-x text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground/70"
                  @input="previewQuantity(($event.target as HTMLInputElement).value)"
                  @change="setQuantity(($event.target as HTMLInputElement).value)"
                />
                <button
                  type="button"
                  class="inline-flex size-9 items-center justify-center text-muted-foreground hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-40"
                  :aria-label="$t('app.cartPage.increase')"
                  :disabled="!stockAvailable"
                  @click="setQuantity(quantity + 1)"
                >
                  <Plus class="size-4" />
                </button>
              </div>
              <p v-if="!stockAvailable" class="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                {{ $t('app.productPage.detail.outOfStock') }} — {{ $t('app.productPage.detail.quantityLocked') }}
              </p>
              <p v-else-if="minQty > 1" class="mt-1 text-xs text-muted-foreground">{{ $t('app.cartPage.minQty', { moq: minQty }) }}</p>
              <p v-if="!isAskAdmin && (quantity > 1 || brandingUnit > 0)" class="mt-1 text-sm text-foreground/80">
                {{ $t('app.productPage.detail.subtotalFor', { qty: quantity, total: formatIDR((displayedPrice + brandingUnit) * quantity) }) }}
              </p>
            </div>

            <!-- wholesale price list of the selected variant -->
            <div v-if="priceRows.length" class="mt-4 max-w-sm overflow-hidden rounded-lg border">
              <p class="bg-muted/50 px-3 py-2 text-sm font-medium">{{ $t('app.productPage.detail.wholesale') }}</p>
              <table class="w-full text-sm">
                <thead class="text-left text-xs text-muted-foreground">
                  <tr>
                    <th class="px-3 py-1.5 font-normal">{{ $t('app.productPage.detail.wholesaleQty') }}</th>
                    <th class="px-3 py-1.5 text-right font-normal">{{ $t('app.productPage.detail.wholesalePrice') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, i) in priceRows"
                    :key="row.from"
                    class="border-t"
                    :class="[
                      i === activeRow ? 'bg-brand-soft font-semibold text-brand-text' : 'hover:bg-muted/50',
                      stockAvailable ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                    ]"
                    :aria-current="i === activeRow ? 'true' : undefined"
                    @click="setQuantity(row.from)"
                  >
                    <td class="px-3 py-1.5">
                      {{ row.to ? $t('app.productPage.detail.qtyRange', { from: row.from, to: row.to }) : $t('app.productPage.detail.qtyFrom', { from: row.from }) }}
                    </td>
                    <td class="px-3 py-1.5 text-right">{{ formatIDR(row.price) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="mt-3 text-sm text-foreground/80 space-y-1">
              <div v-if="displayedMoq != null">
                <span class="text-muted-foreground">{{ $t('app.productPage.detail.moq') }}</span>
                <span class="font-medium">{{ displayedMoq }}</span>
              </div>
              <div v-if="displayedDiscountInfo">
                <span class="text-muted-foreground">{{ $t('app.productPage.detail.discount') }}</span>
                <span class="font-medium">{{ displayedDiscountInfo }}</span>
              </div>
            </div>
          </div>

          <!-- Add to Cart -->
          <!-- fixed action bar on mobile, inline from lg -->
          <div
            class="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur lg:static lg:z-auto lg:mt-8 lg:gap-6 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none"
          >
            <template v-if="selectedAdditional && displayedStock <= 0">
              <Button
                v-if="selectedAdditional.stock_alert_subscribed"
                variant="outline"
                class="h-11 flex-1 gap-2 border-brand text-brand-text hover:bg-brand-soft lg:h-9"
                :disabled="alertBusy"
                @click="toggleStockAlert(false)"
              >
                <BellOff class="h-4 w-4" />
                <span class="truncate">{{ $t('app.productPage.detail.notifySubscribed') }}</span>
                <span class="text-xs font-normal underline">{{ $t('app.productPage.detail.notifyCancel') }}</span>
              </Button>
              <Button v-else class="h-11 flex-1 gap-2 bg-brand text-white hover:bg-brand-hover lg:h-9" :disabled="alertBusy" @click="toggleStockAlert(true)">
                <Bell class="h-4 w-4" />
                {{ $t('app.productPage.detail.notifyMe') }}
              </Button>
            </template>
            <template v-else-if="isAskAdmin">
              <Button variant="outline" class="h-11 flex-1 gap-2 border-brand text-brand-text hover:bg-brand-soft lg:h-9" @click="askAdmin">
                <MessageCircle class="h-4 w-4" />
                {{ $t('app.productPage.detail.askAdmin') }}
              </Button>
              <Button v-if="selectedAdditional" class="h-11 flex-1 bg-brand text-white hover:bg-brand-hover lg:h-9" @click="handleBuyNow">
                {{ $t('app.productPage.detail.requestQuote') }}
              </Button>
            </template>
            <template v-else>
              <Button class="h-11 flex-1 bg-brand text-white hover:bg-brand-hover lg:h-9" :disabled="adding" @click="handleBuyNow">{{ $t('app.productPage.detail.buyNow') }}</Button>
              <Button variant="outline" :aria-label="$t('app.productPage.detail.addToCart')" :title="$t('app.productPage.detail.addToCart')" class="h-11 w-11 shrink-0 border-green-200 dark:border-brand/30 text-brand-text hover:bg-brand-soft lg:h-9 lg:w-9" :disabled="adding" @click="handleAddToCart">
                <ShoppingCart class="size-5" />
              </Button>
            </template>
            <Button variant="outline" :aria-label="$t('app.productPage.wishlistAdd')" :title="$t('app.productPage.wishlistAdd')" class="h-11 w-11 shrink-0 border-green-200 dark:border-brand/30 text-brand-text hover:bg-brand-soft lg:h-9 lg:w-9" @click="handleAddToWishlist">
              <Heart class="size-5" />
            </Button>
          </div>

          <!-- Layanan branding: klik nama untuk ganti sample, otomatis berganti tiap 2 detik -->
          <section v-if="sampleList.length" class="mt-8" aria-labelledby="branding-services-title">
            <h3 id="branding-services-title" class="mb-3 font-medium">
              {{ $t('app.productPage.detail.brandingServices') }}
            </h3>
            <div
              class="flex items-start justify-between gap-4 rounded-xl border bg-card p-4"
              @mouseenter="stopRotation"
              @mouseleave="startRotation"
              @focusin="stopRotation"
              @focusout="startRotation"
            >
              <ul class="min-w-0 flex-1">
                <li v-for="(sample, index) in sampleList" :key="sample.id">
                  <button
                    type="button"
                    class="w-full rounded-lg px-2 py-1.5 text-left text-sm transition-colors"
                    :class="index === currentIndex ? 'bg-brand-soft font-medium text-brand-text' : 'text-foreground/80 hover:bg-muted/50'"
                    :aria-pressed="index === currentIndex"
                    @click="selectSample(index)"
                  >
                    {{ sample.name }}
                    <span v-if="sample.description" class="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                      {{ sample.description }}
                    </span>
                  </button>
                </li>
              </ul>
              <button
                v-if="currentSample"
                type="button"
                class="shrink-0 self-center overflow-hidden rounded-lg ring-1 ring-border transition hover:ring-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                :aria-label="currentSample.name"
                @click="openPreview"
              >
                <Transition name="sample-fade" mode="out-in">
                  <img
                    :key="currentSample.id"
                    :src="sampleSrc(currentSample.image)"
                    :alt="currentSample.name"
                    width="150"
                    height="150"
                    class="h-[150px] w-[150px] bg-card object-contain"
                  />
                </Transition>
              </button>
            </div>
          </section>

          <!-- Description -->
          <div v-if="detail.description" class="mt-8">
            <h3 class="font-medium mb-3">{{ $t('app.productPage.detail.description') }}</h3>
            <div
              v-html="sanitize(detail.description)"
              class="prose prose-stone prose-a:text-primary prose-a:no-underline prose-a:hover:underline"
            ></div>
          </div>

          <!-- Details (Specifications depend on selected variant) -->
          <div
            v-if="
              (variantAttributes && variantAttributes.length) ||
              detail.details?.length
            "
            class="mt-8 pt-6 border-t"
          >
            <h3 class="font-medium mb-3">{{ $t('app.productPage.detail.specifications') }}</h3>
            <div class="flex flex-col">
              <div
                v-for="(kv, idx) in variantAttributes &&
                variantAttributes.length
                  ? variantAttributes
                  : detail.details"
                :key="idx"
                class="flex justify-between gap-4 border-b py-2"
              >
                <span class="shrink-0 text-muted-foreground">{{ kv.key }}</span>
                <span class="text-right font-medium">{{ kv.value }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ElementsProductReviews v-if="detail.haveTestimonial && Number((detail as any).id)" :key="(detail as any).id" :product-id="Number((detail as any).id)" />

      <!-- client projects that used this product -->
      <ElementsPortfolioCarousel v-if="detail.havePortfolio" :product-id="Number((detail as any).id) || null" linked-only />

      <!-- more of the same category -->
      <section v-if="similar.length" class="mt-10" aria-labelledby="similar-products-title">
        <Carousel v-slot="{ canScrollPrev, canScrollNext, scrollPrev, scrollNext }" :opts="{ align: 'start', slidesToScroll: 'auto', loop: true }" :plugins="similarAutoplay" class="mt-4">
          <div class="flex items-center justify-between gap-3">
            <h2 id="similar-products-title" class="text-xl font-semibold text-foreground">{{ $t('app.productPage.detail.similar') }}</h2>
            <div class="flex gap-2">
              <Button variant="outline" size="icon" class="size-9 rounded-full" :disabled="!canScrollPrev" :aria-label="$t('app.common.previous')" @click="scrollPrev">
                <ChevronLeft class="size-4" />
              </Button>
              <Button variant="outline" size="icon" class="size-9 rounded-full" :disabled="!canScrollNext" :aria-label="$t('app.common.next')" @click="scrollNext">
                <ChevronRight class="size-4" />
              </Button>
            </div>
          </div>
          <CarouselContent class="mt-4 -ml-3 sm:-ml-4">
            <CarouselItem v-for="p in similar" :key="p.id" class="basis-1/2 pl-3 sm:pl-4 md:basis-1/4 lg:basis-1/6">
              <ElementsProductCard :product="p" class="h-full" />
            </CarouselItem>
          </CarouselContent>
        </Carousel>
      </section>
    </div>
  </div>

  <!-- preview of one branding sample -->
  <Teleport to="body">
    <div
      v-if="previewSample"
      class="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      :aria-label="previewSample.name"
      @click.self="closePreview"
    >
      <button
        type="button"
        class="absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        aria-label="Tutup"
        @click="closePreview"
      >
        <X class="size-5" />
      </button>
      <figure class="max-h-[88vh] max-w-[92vw]">
        <img
          :src="sampleSrc(previewSample.image)"
          :alt="previewSample.name"
          class="max-h-[80vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
        />
        <figcaption class="mt-3 text-center text-sm text-white/90">{{ previewSample.name }}</figcaption>
      </figure>
    </div>
  </Teleport>
</template>

<style scoped>
.sample-fade-enter-active,
.sample-fade-leave-active {
  transition: opacity 0.15s ease;
}
.sample-fade-enter-from,
.sample-fade-leave-to {
  opacity: 0;
}
</style>
