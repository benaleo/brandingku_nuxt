import type { LineBranding, OrderItemBranding } from './branding.type'

export type OrderStatus =
  | 'awaiting_shipping_fee'
  | 'pending_payment'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'completed'
  | 'cancelled'
  | 'expired'
  // a paid purchase an admin refunded
  | 'refunded'
  // quotation requests
  | 'requested'
  | 'quoted'
  | 'revision_requested'
  | 'accepted'
  | 'rejected'

export type OrderItem = {
  id: number
  product_id: number
  product_additional_id: number
  product_name: string
  product_slug: string
  product_image: string
  variant_name: string
  quantity: number
  unit_price: number
  original_unit_price: number
  brandings: OrderItemBranding[]
  branding_unit_price: number
  // (unit_price + branding_unit_price) * quantity
  line_total: number
  note: string
}

export type OrderPayment = {
  id: number
  amount: number
  method: string
  proof_path: string
  payer_name: string
  note: string
  paid_on: string
  status: 'pending' | 'verified' | 'rejected' | 'refunded'
  reject_reason?: string | null
  created_at: string
}

export type OrderInvoice = {
  id: number
  number: string
  status: string
  public_token: string
  due_date: string
  subtotal: number
  discount_total: number
  shipping_fee: number
  tax_mode: 'none' | 'exclusive' | 'inclusive'
  tax_rate_bps: number
  tax_base: number
  tax_total: number
  total: number
  amount_due: number
  paid_amount: number
  payments: OrderPayment[]
  bank_accounts: { bank: string; number: string; name: string }[]
}

export type OrderDocument = {
  id: number
  number: string
  type: 'invoice' | 'quotation' | 'deal' | 'dp' | 'final'
  status: string
  public_token: string
  issue_date: string
  due_date: string
  total: number
  amount_due: number
  paid_amount: number
  payments: OrderPayment[]
}

// production steps an admin reports on a quotation order after its first payment
export type ProductionStep = 'mockup' | 'sample' | 'mass_production' | 'qc' | 'ready_to_ship'

export type OrderProgressFile = {
  file_name: string
  // image/webp for pictures, application/pdf, or application/octet-stream
  content_type: string
  size: number
  path: string
}

export type OrderProgress = {
  id: number
  stage: ProductionStep
  note: string
  files: OrderProgressFile[]
  // mockup and sample: '' while waiting for the customer
  decision: '' | 'approved' | 'revision'
  decision_note: string
  decided_at?: string | null
  created_at: string
}

export type PaymentPlanOptions = {
  deal_number: string
  deal_total: number
  // half the deal, rounded up
  min_dp_amount: number
}

export type PaymentPlanInput = {
  plan: 'dp' | 'full'
  dp_percent_bps?: number | null
  dp_amount?: number | null
}

export type OrderRefund = {
  status: 'processing' | 'succeeded' | 'failed'
  // midtrans: returned through the gateway; manual: only recorded (cash, transfer)
  method: 'midtrans' | 'manual'
  amount: number
  // console only
  reason?: string | null
  error?: string | null
  restocked_units: number
  completed_at?: string | null
  created_at: string
}

export type RefundOrderInput = {
  order_id: number
  reason: string
  // default true: put back the stock of lines that took it
  restock?: boolean
  // record the refund without calling Midtrans
  mark_manual?: boolean
}

export type Order = {
  // YYYY-MM-DD, null when unset
  due_date?: string | null
  placed_by_admin?: boolean
  id: number
  code: string
  // unguessable id of the customer's order page: /orders/<access_token>
  access_token: string
  type: 'purchase' | 'quotation'
  status: OrderStatus
  user_id: number
  customer_name: string
  customer_email: string
  customer_phone: string
  customer_company: string
  delivery_method: 'delivery' | 'pickup'
  shipping_name: string
  shipping_phone: string
  shipping_address: string
  shipping_city: string
  shipping_postal_code: string
  shipping_fee: number
  shipping_note: string
  tracking_number: string
  notes: string
  subtotal: number
  discount_total: number
  voucher_code: string
  expires_at?: string | null
  paid_at?: string | null
  cancelled_at?: string | null
  cancel_reason?: string | null
  can_cancel: boolean
  can_submit_payment: boolean
  can_respond_quotation: boolean
  can_pay_online: boolean
  // console: a paid purchase that can still be refunded
  can_refund: boolean
  // console: stock ran short when the payment landed
  stock_short: boolean
  // console: units a refund would put back
  restockable_units: number
  refund?: OrderRefund | null
  design_file_path: string
  design_file_name: string
  documents: OrderDocument[]
  payable_documents: OrderDocument[]
  items: OrderItem[]
  events: { id: number; action: string; actor: string; note: string; created_at: string }[]
  invoice?: OrderInvoice | null
  // quotation requests: the customer's first payment, empty until chosen
  payment_plan: '' | 'dp' | 'full'
  // the admin's next production step, 'done' when ready to ship; empty until the first payment
  production_stage: '' | ProductionStep | 'done'
  progress: OrderProgress[]
  // set while the customer may choose how to pay first
  payment_options?: PaymentPlanOptions | null
  // the customer may approve the latest mockup or sample
  can_review_progress: boolean
  // production done and everything paid
  can_ship: boolean
  created_at: string
  updated_at: string
}

// the profile page's view of the signed-in account's orders
export type MyOrderSummary = {
  total: number
  // not completed, rejected, cancelled or expired yet
  active: number
  completed: number
  // received on the account's invoices, down payments and balances included
  total_paid: number
  // the running orders that changed last, at most 5
  active_orders: Order[]
}

export type CheckoutItemInput ={ product_additional_id: number; quantity: number; note?: string; branding_ids?: number[] }

export type CheckoutLine = {
  product_id: number
  product_additional_id: number
  product_name: string
  product_slug: string
  product_image: string
  variant_name: string
  quantity: number
  moq: number
  stock: number
  unit_price: number
  original_unit_price: number
  brandings: LineBranding[]
  branding_unit_price: number
  line_total: number
  note: string
  problem: string
  // excluded from the totals; problem says why
  blocked: boolean
}

export type CheckoutPreview = {
  lines: CheckoutLine[]
  subtotal: number
  discount: number
  voucher_code: string
  voucher_message: string
  tax_mode: 'none' | 'exclusive' | 'inclusive'
  tax_rate_bps: number
  tax_base: number
  tax_total: number
  total: number
  shipping_fee: number
  can_pay: boolean
  // staged with a first payment: what the first invoice bills
  first_payment_amount?: number | null
}

export type CheckoutInput = {
  items?: CheckoutItemInput[]
  voucher_code?: string
  delivery_method: 'delivery' | 'pickup'
  customer_name: string
  customer_phone: string
  customer_company?: string
  shipping_name?: string
  shipping_phone?: string
  shipping_address?: string
  shipping_city?: string
  shipping_postal_code?: string
  notes?: string
}

export type AdminBrandingPriceInput = { branding_method_id: number; unit_price: number }

export type AdminOrderItemInput = { product_additional_id: number; quantity: number; branding_ids?: number[]; branding_prices?: AdminBrandingPriceInput[]; note?: string; unit_price?: number }

export type AdminOrderInput = {
  user_id: number
  items: AdminOrderItemInput[]
  delivery_method: 'delivery' | 'pickup'
  customer_name: string
  customer_phone: string
  customer_company?: string
  shipping_name?: string
  shipping_phone?: string
  shipping_address?: string
  shipping_city?: string
  shipping_postal_code?: string
  notes?: string
  voucher_code?: string
  shipping_fee?: number
  // YYYY-MM-DD
  due_date?: string
  payment_flow?: 'direct' | 'staged'
  first_payment?: PaymentPlanInput | null
}
