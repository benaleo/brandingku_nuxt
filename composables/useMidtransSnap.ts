interface SnapResult { order_id?: string; transaction_status?: string; [k: string]: unknown }
interface SnapCallbacks {
  onSuccess?: (r: SnapResult) => void
  onPending?: (r: SnapResult) => void
  onError?: (r: SnapResult) => void
  onClosedWithoutPay?: () => void
}
interface SnapApi { pay: (token: string, cb: Record<string, (r?: SnapResult) => void>) => void }

const SNAP_URL = { sandbox: 'https://app.sandbox.midtrans.com/snap/snap.js', production: 'https://app.midtrans.com/snap/snap.js' }
let loading: Promise<SnapApi> | null = null

// loads snap.js once with the public client key; the server key never reaches the browser
export const useMidtransSnap = () => {
  const {midtransClientKey, midtransEnv} = useRuntimeConfig().public
  const clientKey = String(midtransClientKey || '').trim()
  const enabled = computed(() => !!clientKey)

  const load = (): Promise<SnapApi> => {
    const w = window as unknown as {snap?: SnapApi}
    if (w.snap) return Promise.resolve(w.snap)
    if (loading) return loading
    loading = new Promise<SnapApi>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SNAP_URL[midtransEnv === 'production' ? 'production' : 'sandbox']
      s.async = true
      s.setAttribute('data-client-key', clientKey)
      s.onload = () => (w.snap ? resolve(w.snap) : reject(new Error('snap unavailable')))
      s.onerror = () => { s.remove(); reject(new Error('snap load failed')) }
      document.head.appendChild(s)
    }).catch((e) => { loading = null; throw e })
    return loading
  }

  // rejects when snap.js cannot be loaded so the caller can fall back to the redirect page
  const pay = async (snapToken: string, cb: SnapCallbacks = {}) => {
    const snap = await load()
    snap.pay(snapToken, {
      onSuccess: r => cb.onSuccess?.(r || {}),
      onPending: r => cb.onPending?.(r || {}),
      onError: r => cb.onError?.(r || {}),
      onClose: () => cb.onClosedWithoutPay?.(),
    })
  }

  return {enabled, pay}
}
