<script setup lang="ts">
import {computed, nextTick, onMounted, reactive, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {toast} from 'vue-sonner'
import {Loader2, Store, Truck} from 'lucide-vue-next'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {Textarea} from '@/components/ui/textarea'
import {Skeleton} from '@/components/ui/skeleton'
import {useOrderService} from '~/services/order.service'
import type {CheckoutInput, CheckoutItemInput, CheckoutPreview} from '~/types/order.type'

const {t} = useI18n()
const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const STORAGE_URL = config.public.STORAGE_URL
const mediaUrl = useMediaUrl()
const { loggedIn, secureId } = useSession()
const {previewCheckout, placeOrder, requestQuotation} = useOrderService()
const {getUserProfile} = useUserProfile()
const {refresh: refreshCart} = useCart()

useHead(() => ({title: t('app.checkoutPage.metaTitle'), meta: [{name: 'robots', content: 'noindex'}]}))

// "Beli sekarang" passes one variant, and its brandings as "2,5", in the query; otherwise the cart is checked out
const buyNowItems = computed<CheckoutItemInput[] | undefined>(() => {
  const id = Number(route.query.item)
  const qty = Number(route.query.qty)
  const brandingIds = String(route.query.branding || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0)
  return id > 0 && qty > 0
    ? [{product_additional_id: id, quantity: Math.floor(qty), ...(brandingIds.length ? {branding_ids: brandingIds} : {})}]
    : undefined
})

const preview = ref<CheckoutPreview | null>(null)
const loading = ref(true)
const loadError = ref('')
const placing = ref(false)
const voucherInput = ref('')
const appliedVoucher = ref('')
const applyingVoucher = ref(false)
// one key per checkout page and action: a double submit or a retry after a timeout returns the same order
const idempotencyKey = newIdempotencyKey()
const quoteKey = newIdempotencyKey()
const requesting = ref(false)
const designFile = ref<File | null>(null)

const form = reactive({
  delivery_method: 'delivery' as 'delivery' | 'pickup',
  customer_name: '',
  customer_phone: '',
  customer_company: '',
  shipping_name: '',
  shipping_phone: '',
  shipping_address: '',
  shipping_city: '',
  shipping_postal_code: '',
  notes: '',
})

const formatIDR = (v: number) => new Intl.NumberFormat('id-ID', {style: 'currency', currency: 'IDR', maximumFractionDigits: 0}).format(v || 0)
const imageSrc = (image: string) => !image ? '/images/no-image.jpg' : mediaUrl(image)
const taxRate = computed(() => preview.value ? formatBps(preview.value.tax_rate_bps) : '')

async function loadPreview(voucher = appliedVoucher.value) {
  const res = await previewCheckout(buyNowItems.value, voucher || undefined)
  preview.value = res
  return res
}

onMounted(async () => {
  if (!loggedIn.value) {
    toast.info(t('app.checkoutPage.loginFirst'))
    await router.replace({path: '/console/auth', query: {redirect: route.fullPath}})
    return
  }
  try {
    await loadPreview()
  } catch (e: any) {
    loadError.value = cartErrorMessage(e, t('app.checkoutPage.empty'))
  } finally {
    loading.value = false
  }
  // prefill from the account; checkout still works without it
  try {
    const profile = secureId.value ? await getUserProfile(secureId.value) : null
    if (profile) {
      form.customer_name ||= profile.name || ''
      form.customer_phone ||= profile.phone || ''
      form.shipping_name ||= profile.name || ''
      form.shipping_phone ||= profile.phone || ''
      form.shipping_address ||= profile.address || ''
    }
  } catch {
    // ignore
  }
})

async function applyVoucher() {
  const code = voucherInput.value.trim().toUpperCase()
  if (!code) return
  applyingVoucher.value = true
  try {
    const res = await loadPreview(code)
    if (res.voucher_message) {
      toast.error(res.voucher_message)
      await loadPreview('')
      appliedVoucher.value = ''
    } else {
      appliedVoucher.value = code
      toast.success(t('app.checkoutPage.voucherApplied', {code}))
    }
  } catch (e: any) {
    toast.error(cartErrorMessage(e, t('app.checkoutPage.failed')))
  } finally {
    applyingVoucher.value = false
  }
}

async function removeVoucher() {
  try {
    await loadPreview('')
    appliedVoucher.value = ''
    voucherInput.value = ''
  } catch (e: any) {
    toast.error(cartErrorMessage(e, t('app.checkoutPage.failed')))
  }
}

function pickDesign([file]: File[]) {
  if (file.size > MAX_UPLOAD_BYTES || !isImageOrPdf(file)) {
    toast.error(t(file.size > MAX_UPLOAD_BYTES ? 'app.orderPage.fileTooLarge' : 'app.orderPage.fileType'))
    return
  }
  designFile.value = file
}

// inline field errors: key is the form field, id the input element it points at
type FieldKey = 'customer_name' | 'customer_phone' | 'shipping_name' | 'shipping_phone' | 'shipping_address' | 'shipping_city'
const FIELDS: Record<FieldKey, { id: string; label: string }> = {
  customer_name: {id: 'co-name', label: 'name'},
  customer_phone: {id: 'co-phone', label: 'phone'},
  shipping_name: {id: 'co-recipient', label: 'recipient'},
  shipping_phone: {id: 'co-recipient-phone', label: 'recipientPhone'},
  shipping_address: {id: 'co-address', label: 'address'},
  shipping_city: {id: 'co-city', label: 'city'},
}
const errors = reactive<Partial<Record<FieldKey, string>>>({})
const fieldAttrs = (key: FieldKey) => ({
  'aria-required': 'true' as const,
  'aria-invalid': errors[key] ? 'true' as const : undefined,
  'aria-describedby': errors[key] ? `${FIELDS[key].id}-error` : undefined,
})
// editing a field clears its message
for (const key of Object.keys(FIELDS) as FieldKey[]) {
  watch(() => form[key], () => { if (errors[key]) delete errors[key] })
}

function validate(): boolean {
  const keys: FieldKey[] = ['customer_name', 'customer_phone']
  if (form.delivery_method === 'delivery') keys.push('shipping_name', 'shipping_phone', 'shipping_address', 'shipping_city')
  let first: FieldKey | null = null
  for (const key of keys) {
    if (form[key].trim()) continue
    errors[key] = t('app.checkoutPage.required', {field: t(`app.checkoutPage.${FIELDS[key].label}`)})
    first ||= key
  }
  if (first) nextTick(() => document.getElementById(FIELDS[first!].id)?.focus())
  return !first
}

function checkoutInput(withVoucher: boolean): CheckoutInput | null {
  if (!validate()) return null
  return {
    items: buyNowItems.value,
    voucher_code: withVoucher ? appliedVoucher.value || undefined : undefined,
    delivery_method: form.delivery_method,
    customer_name: form.customer_name.trim(),
    customer_phone: form.customer_phone.trim(),
    customer_company: form.customer_company.trim(),
    notes: form.notes.trim(),
    ...(form.delivery_method === 'delivery' ? {
      shipping_name: form.shipping_name.trim(),
      shipping_phone: form.shipping_phone.trim(),
      shipping_address: form.shipping_address.trim(),
      shipping_city: form.shipping_city.trim(),
      shipping_postal_code: form.shipping_postal_code.trim(),
    } : {}),
  }
}

async function submit() {
  const input = checkoutInput(true)
  if (!input) return
  placing.value = true
  try {
    const order = await placeOrder(input, idempotencyKey)
    refreshCart().catch(() => {})
    await router.push(`/orders/${order.access_token}`)
  } catch (e: any) {
    toast.error(cartErrorMessage(e, t('app.checkoutPage.failed')))
    // prices or stock may have changed meanwhile
    loadPreview().catch(() => {})
  } finally {
    placing.value = false
  }
}

// a quotation request takes any line, including ones that cannot be paid directly
async function requestQuote() {
  const input = checkoutInput(false)
  if (!input) return
  requesting.value = true
  try {
    const file = designFile.value
      ? {file_name: designFile.value.name, content_type: designFile.value.type, content: await readFileAsDataURL(designFile.value)}
      : null
    const order = await requestQuotation(input, file, quoteKey)
    refreshCart().catch(() => {})
    await router.push(`/orders/${order.access_token}`)
  } catch (e: any) {
    toast.error(cartErrorMessage(e, t('app.checkoutPage.quoteFailed')))
  } finally {
    requesting.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-gradient-to-b from-brand-soft via-background to-background">
    <div class="app-container px-4 md:px-6 pt-28 pb-16">
      <h1 class="mb-6 text-2xl font-bold text-foreground md:text-3xl">{{ $t('app.checkoutPage.title') }}</h1>

      <div v-if="loading" role="status" aria-live="polite" aria-busy="true" class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <span class="sr-only">{{ $t('app.checkoutPage.loading') }}</span>
        <div class="space-y-6">
          <div v-for="n in 3" :key="n" class="space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <Skeleton class="h-5 w-32"/>
            <Skeleton class="h-16 w-full"/>
            <Skeleton class="h-10 w-full"/>
          </div>
        </div>
        <div class="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <Skeleton class="h-5 w-28"/>
          <Skeleton class="h-10 w-full"/>
          <Skeleton class="h-24 w-full"/>
          <Skeleton class="h-11 w-full"/>
        </div>
      </div>
      <div v-else-if="loadError || !preview" class="mx-auto max-w-md rounded-xl border bg-card p-8 text-center shadow-sm">
        <p class="text-foreground/80">{{ loadError || $t('app.checkoutPage.empty') }}</p>
        <Button class="mt-6 bg-brand text-brand-foreground hover:bg-brand-hover" @click="router.push('/cart')">{{ $t('app.checkoutPage.backToCart') }}</Button>
      </div>

      <form v-else novalidate class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start" @submit.prevent="submit">
        <div class="space-y-6">
          <!-- items -->
          <section class="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 class="mb-3 font-semibold text-foreground">{{ $t('app.checkoutPage.items') }}</h2>
            <ul class="divide-y">
              <li v-for="line in preview.lines" :key="`${line.product_additional_id}-${brandingKey(line.brandings.map(b => b.branding_method_id))}`" class="flex gap-3 py-3">
                <div class="relative size-16 shrink-0 overflow-hidden rounded-lg">
                  <AtomsLoadingImage :src="imageSrc(line.product_image)" :alt="line.product_name" class="size-full bg-muted object-cover" />
                </div>
                <div class="min-w-0 flex-1 text-sm">
                  <p class="font-medium text-foreground">{{ line.product_name }}</p>
                  <p class="text-muted-foreground">{{ line.variant_name }} · {{ line.quantity }} × {{ formatIDR(line.unit_price + line.branding_unit_price) }}</p>
                  <p v-for="b in line.brandings" :key="b.branding_method_id" class="text-xs" :class="b.available ? 'text-muted-foreground' : 'text-warning-foreground'">
                    {{ $t('app.cartPage.branding') }} {{ b.name }}<template v-if="b.available">: {{ $t('app.productPage.detail.brandingPerPcs', { price: formatIDR(b.unit_price) }) }}</template>
                  </p>
                  <p v-if="line.note" class="text-xs text-muted-foreground">{{ line.note }}</p>
                  <p v-if="line.problem" class="mt-1 text-xs font-medium text-red-600 dark:text-red-400">{{ line.problem }}</p>
                </div>
                <p class="shrink-0 text-sm font-semibold">{{ formatIDR(line.line_total) }}</p>
              </li>
            </ul>
          </section>

          <!-- contact -->
          <section class="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 class="mb-3 font-semibold text-foreground">{{ $t('app.checkoutPage.contact') }}</h2>
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <Label for="co-name">{{ $t('app.checkoutPage.name') }} *</Label>
                <Input id="co-name" v-model="form.customer_name" maxlength="150" autocomplete="name" v-bind="fieldAttrs('customer_name')"/>
                <p v-if="errors.customer_name" id="co-name-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.customer_name }}</p>
              </div>
              <div class="space-y-1.5">
                <Label for="co-phone">{{ $t('app.checkoutPage.phone') }} *</Label>
                <Input id="co-phone" v-model="form.customer_phone" maxlength="40" autocomplete="tel" inputmode="tel" v-bind="fieldAttrs('customer_phone')"/>
                <p v-if="errors.customer_phone" id="co-phone-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.customer_phone }}</p>
              </div>
              <div class="space-y-1.5 sm:col-span-2">
                <Label for="co-company">{{ $t('app.checkoutPage.company') }}</Label>
                <Input id="co-company" v-model="form.customer_company" maxlength="150" autocomplete="organization"/>
              </div>
            </div>
          </section>

          <!-- delivery -->
          <section class="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <h2 id="co-delivery-title" class="mb-3 font-semibold text-foreground">{{ $t('app.checkoutPage.delivery') }}</h2>
            <div role="radiogroup" aria-labelledby="co-delivery-title" class="grid gap-3 sm:grid-cols-2">
              <label
                v-for="opt in [
                  { value: 'delivery', icon: Truck, title: $t('app.checkoutPage.methodDelivery'), hint: $t('app.checkoutPage.methodDeliveryHint') },
                  { value: 'pickup', icon: Store, title: $t('app.checkoutPage.methodPickup'), hint: $t('app.checkoutPage.methodPickupHint') },
                ]"
                :key="opt.value"
                class="flex cursor-pointer gap-3 rounded-lg border p-3 text-sm"
                :class="form.delivery_method === opt.value ? 'border-brand bg-brand-soft' : 'hover:border-border'"
              >
                <input v-model="form.delivery_method" type="radio" :value="opt.value" class="mt-1"/>
                <component :is="opt.icon" class="mt-0.5 size-5 shrink-0 text-brand-text"/>
                <span>
                  <span class="block font-medium text-foreground">{{ opt.title }}</span>
                  <span class="text-muted-foreground">{{ opt.hint }}</span>
                </span>
              </label>
            </div>
            <div v-if="form.delivery_method === 'delivery'" class="mt-4 grid gap-3 sm:grid-cols-2">
              <div class="space-y-1.5">
                <Label for="co-recipient">{{ $t('app.checkoutPage.recipient') }} *</Label>
                <Input id="co-recipient" v-model="form.shipping_name" maxlength="150" v-bind="fieldAttrs('shipping_name')"/>
                <p v-if="errors.shipping_name" id="co-recipient-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.shipping_name }}</p>
              </div>
              <div class="space-y-1.5">
                <Label for="co-recipient-phone">{{ $t('app.checkoutPage.recipientPhone') }} *</Label>
                <Input id="co-recipient-phone" v-model="form.shipping_phone" maxlength="40" inputmode="tel" v-bind="fieldAttrs('shipping_phone')"/>
                <p v-if="errors.shipping_phone" id="co-recipient-phone-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.shipping_phone }}</p>
              </div>
              <div class="space-y-1.5 sm:col-span-2">
                <Label for="co-address">{{ $t('app.checkoutPage.address') }} *</Label>
                <Textarea id="co-address" v-model="form.shipping_address" rows="2" maxlength="500" autocomplete="street-address" v-bind="fieldAttrs('shipping_address')"/>
                <p v-if="errors.shipping_address" id="co-address-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.shipping_address }}</p>
              </div>
              <div class="space-y-1.5">
                <Label for="co-city">{{ $t('app.checkoutPage.city') }} *</Label>
                <Input id="co-city" v-model="form.shipping_city" maxlength="100" autocomplete="address-level2" v-bind="fieldAttrs('shipping_city')"/>
                <p v-if="errors.shipping_city" id="co-city-error" role="alert" class="text-xs text-red-600 dark:text-red-400">{{ errors.shipping_city }}</p>
              </div>
              <div class="space-y-1.5">
                <Label for="co-postal">{{ $t('app.checkoutPage.postalCode') }}</Label>
                <Input id="co-postal" v-model="form.shipping_postal_code" maxlength="10" inputmode="numeric" autocomplete="postal-code"/>
              </div>
            </div>
            <div class="mt-4 space-y-1.5">
              <Label for="co-notes">{{ $t('app.checkoutPage.notes') }}</Label>
              <Textarea id="co-notes" v-model="form.notes" rows="2" maxlength="1000"/>
            </div>
          </section>
        </div>

        <!-- summary -->
        <aside class="space-y-4 rounded-xl border bg-card p-5 shadow-sm lg:sticky lg:top-28">
          <h2 class="font-semibold text-foreground">{{ $t('app.checkoutPage.summary') }}</h2>

          <div class="space-y-1.5">
            <Label for="co-voucher">{{ $t('app.checkoutPage.voucher') }}</Label>
            <div v-if="appliedVoucher" class="flex items-center justify-between rounded-md border border-brand bg-brand-soft px-3 py-2 text-sm">
              <span class="font-mono font-semibold text-brand-text">{{ appliedVoucher }}</span>
              <button type="button" class="text-muted-foreground hover:text-red-600 dark:hover:text-red-400" @click="removeVoucher">{{ $t('app.checkoutPage.remove') }}</button>
            </div>
            <div v-else class="flex gap-2">
              <Input id="co-voucher" v-model="voucherInput" class="font-mono uppercase" maxlength="32" :placeholder="$t('app.checkoutPage.voucherPlaceholder')" @keydown.enter.prevent="applyVoucher"/>
              <Button type="button" variant="outline" :disabled="applyingVoucher || !voucherInput.trim()" @click="applyVoucher">
                <Loader2 v-if="applyingVoucher" class="size-4 animate-spin"/>
                {{ $t('app.checkoutPage.apply') }}
              </Button>
            </div>
          </div>

          <dl class="space-y-1.5 border-t pt-3 text-sm">
            <div class="flex justify-between"><dt class="text-muted-foreground">{{ $t('app.checkoutPage.subtotal') }}</dt><dd>{{ formatIDR(preview.subtotal) }}</dd></div>
            <div v-if="preview.discount" class="flex justify-between text-brand-text"><dt>{{ $t('app.checkoutPage.discount') }}</dt><dd>-{{ formatIDR(preview.discount) }}</dd></div>
            <div v-if="preview.tax_mode === 'exclusive'" class="flex justify-between"><dt class="text-muted-foreground">{{ $t('app.checkoutPage.tax', {rate: taxRate}) }}</dt><dd>{{ formatIDR(preview.tax_total) }}</dd></div>
            <div class="flex justify-between">
              <dt class="text-muted-foreground">{{ $t('app.checkoutPage.shipping') }}</dt>
              <dd>{{ form.delivery_method === 'pickup' ? $t('app.checkoutPage.shippingFree') : $t('app.checkoutPage.shippingPending') }}</dd>
            </div>
            <div class="flex justify-between border-t pt-2 text-base font-bold">
              <dt>{{ form.delivery_method === 'pickup' ? $t('app.checkoutPage.total') : $t('app.checkoutPage.totalNoShipping') }}</dt>
              <dd>{{ formatIDR(preview.total) }}</dd>
            </div>
            <p v-if="preview.tax_mode === 'inclusive'" class="text-xs text-muted-foreground">{{ $t('app.checkoutPage.taxIncluded', {rate: taxRate}) }}</p>
          </dl>

          <p v-if="!preview.can_pay" class="rounded-md bg-warning p-3 text-sm text-warning-foreground">{{ $t('app.checkoutPage.cannotPay') }}</p>
          <Button type="submit" class="h-11 w-full bg-brand text-brand-foreground hover:bg-brand-hover" :disabled="placing || requesting || !preview.can_pay">
            <Loader2 v-if="placing" class="size-4 animate-spin"/>
            {{ placing ? $t('app.checkoutPage.placing') : $t('app.checkoutPage.placeOrder') }}
          </Button>

          <div class="space-y-2 border-t pt-4">
            <p class="text-xs text-muted-foreground">{{ $t('app.checkoutPage.quoteHint') }}</p>
            <div class="space-y-1 text-xs text-muted-foreground">
              <label for="design-file">{{ $t('app.checkoutPage.designFile') }}</label>
              <ElementsFilePickField
                id="design-file"
                :files="designFile ? [designFile] : []"
                :label="$t('app.checkoutPage.designChoose')"
                :disabled="placing || requesting"
                @pick="pickDesign"
                @remove="designFile = null"
              />
            </div>
            <Button type="button" variant="outline" class="h-11 w-full border-brand text-brand-text hover:bg-brand-soft" :disabled="placing || requesting" @click="requestQuote">
              <Loader2 v-if="requesting" class="size-4 animate-spin"/>
              {{ requesting ? $t('app.checkoutPage.requesting') : $t('app.checkoutPage.requestQuote') }}
            </Button>
          </div>
          <Button type="button" variant="outline" class="w-full" @click="router.push('/cart')">{{ $t('app.checkoutPage.backToCart') }}</Button>
        </aside>
      </form>
    </div>
  </div>
</template>
