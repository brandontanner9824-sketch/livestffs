import type { Address, Order, SavedCartItem } from '../types/ecommerce';

export type CustomerAccountType =
  | 'guest'
  | 'registered'
  | 'business'
  | 'wholesale'
  | 'vip'
  | 'supplier'
  | 'support_agent'
  | 'admin'
  | 'super_admin';

export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';

export type CartChannelType = 'retail' | 'wholesale' | 'business' | 'quote' | 'bulk';

export type PaymentGatewayId =
  | 'stripe'
  | 'paypal'
  | 'payfast'
  | 'yoco'
  | 'ozow'
  | 'eft'
  | 'apple_pay'
  | 'google_pay'
  | 'card'
  | 'store_credit'
  | 'gift_card'
  | 'reward_points';

export type ShippingMethodId =
  | 'flat_rate'
  | 'weight_based'
  | 'location_based'
  | 'express_courier'
  | 'store_collection'
  | 'warehouse_collection';

export type ExtendedOrderStage =
  | 'pending_payment'
  | 'payment_received'
  | 'processing'
  | 'packed'
  | 'ready_for_dispatch'
  | 'collected_by_courier'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'refunded'
  | 'returned';

export const ORDER_LIFECYCLE_STAGES: Array<{ id: ExtendedOrderStage; label: string }> = [
  { id: 'pending_payment', label: 'Pending Payment' },
  { id: 'payment_received', label: 'Payment Received' },
  { id: 'processing', label: 'Processing' },
  { id: 'packed', label: 'Packed' },
  { id: 'ready_for_dispatch', label: 'Ready For Dispatch' },
  { id: 'collected_by_courier', label: 'Collected By Courier' },
  { id: 'in_transit', label: 'In Transit' },
  { id: 'out_for_delivery', label: 'Out For Delivery' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'completed', label: 'Completed' },
];

export interface SavedAddressEntry extends Address {
  id: string;
  label: string;
  addressType: 'home' | 'business' | 'warehouse' | 'shipping' | 'billing';
  recipientName: string;
  phone: string;
  gpsCoords?: { lat: number; lng: number };
  validated: boolean;
  isDefaultShipping?: boolean;
  isDefaultBilling?: boolean;
}

export interface TokenisedPaymentMethod {
  id: string;
  gateway: PaymentGatewayId;
  brand: string;
  last4: string;
  expiry: string;
  holderName: string;
  tokenRef: string;
  isDefault?: boolean;
}

export interface GiftCardRecord {
  code: string;
  balanceEur: number;
  status: 'active' | 'redeemed';
  addedAt: string;
}

export interface NamedWishlist {
  id: string;
  name: string;
  visibility: 'private' | 'public';
  listType: 'wishlist' | 'event' | 'gift' | 'family' | 'business_procurement';
  productIds: string[];
  createdAt: string;
}

export interface SavedCartBundle {
  id: string;
  name: string;
  cartType: CartChannelType;
  items: SavedCartItem[];
  savedAt: string;
  priceSnapshot: Record<string, number>;
}

export interface ProductAlertSubscription {
  id: string;
  alertType: 'back_in_stock' | 'price_drop' | 'new_model' | 'category' | 'brand';
  targetId: string;
  targetName: string;
  channel: 'email' | 'push' | 'sms';
  createdAt: string;
}

export interface SupportThreadMessage {
  id: string;
  senderRole: 'customer' | 'support' | 'supplier' | 'sales';
  senderName: string;
  body: string;
  attachmentName?: string;
  attachmentUrl?: string;
  createdAt: string;
}

export interface SupportConversation {
  id: string;
  channel: 'support' | 'supplier' | 'sales';
  subject: string;
  status: 'open' | 'awaiting_reply' | 'resolved';
  updatedAt: string;
  messages: SupportThreadMessage[];
}

export interface ReturnRequestRecord {
  id: string;
  orderNumber: string;
  itemSku: string;
  itemName: string;
  requestType: 'refund' | 'replacement' | 'exchange';
  reason: string;
  evidenceUrls: string[];
  status: 'submitted' | 'approved' | 'label_issued' | 'in_transit' | 'refunded' | 'completed';
  refundMethod: 'original_payment' | 'store_credit' | 'gift_card';
  trackingLabelCode: string;
  createdAt: string;
}

export interface AccountNotificationItem {
  id: string;
  category:
    | 'orders'
    | 'payments'
    | 'returns'
    | 'rewards'
    | 'offers'
    | 'price_drops'
    | 'back_in_stock'
    | 'wishlist'
    | 'support'
    | 'system';
  title: string;
  body: string;
  read: boolean;
  href: string;
  createdAt: string;
}

export interface SecuritySessionLog {
  id: string;
  deviceLabel: string;
  locationLabel: string;
  method: string;
  timestamp: string;
  current?: boolean;
  suspicious?: boolean;
}

export interface BusinessProcurementConfig {
  companyName: string;
  registrationNumber: string;
  vatTaxId: string;
  costCentreCode: string;
  approvalThresholdEur: number;
  requireManagerApproval: boolean;
  companyUsers: Array<{ id: string; name: string; email: string; role: string; costCentre: string }>;
  taxExemptVerified: boolean;
}

export interface OrderExtensionRecord {
  orderNumber: string;
  lifecycleStage: ExtendedOrderStage;
  paymentGateway: PaymentGatewayId;
  shippingMethod: ShippingMethodId;
  warehouseAllocation: string;
  splitShipments: Array<{ warehouseName: string; skus: string[]; trackingCode: string; status: string }>;
  fraudRiskScore: number;
  fraudRiskLevel: 'low' | 'medium' | 'high';
  fraudFlags: string[];
  pickedVerified: boolean;
  packedVerified: boolean;
  barcodeVerifiedCount: number;
  refundStatus?: 'none' | 'requested' | 'partial_refund' | 'full_refund' | 'store_credit_issued';
  refundAmountEur?: number;
  timeline: Array<{ stage: string; note: string; timestamp: string }>;
  customerName?: string;
  customerEmail?: string;
}

export interface EnterpriseAccountState {
  accountType: CustomerAccountType;
  rolePermissions: Record<CustomerAccountType, string[]>;
  loyaltyPoints: number;
  storeCreditEur: number;
  lifetimeSpendEur: number;
  referralCode: string;
  referralCount: number;
  badges: string[];
  addresses: SavedAddressEntry[];
  paymentMethods: TokenisedPaymentMethod[];
  giftCards: GiftCardRecord[];
  wishlists: NamedWishlist[];
  savedForLater: SavedCartItem[];
  savedCartBundles: SavedCartBundle[];
  cartType: CartChannelType;
  productAlerts: ProductAlertSubscription[];
  conversations: SupportConversation[];
  returns: ReturnRequestRecord[];
  notifications: AccountNotificationItem[];
  businessConfig: BusinessProcurementConfig;
  twoFactorEnabled: boolean;
  otpVerified: boolean;
  sessions: SecuritySessionLog[];
  suspendedByAdmin?: boolean;
}

export const DEFAULT_ROLE_PERMISSIONS: Record<CustomerAccountType, string[]> = {
  guest: ['catalog:browse', 'cart:manage', 'checkout:guest'],
  registered: ['catalog:browse', 'cart:manage', 'wishlist:multi', 'orders:track', 'returns:request'],
  business: ['catalog:browse', 'quotes:request', 'procurement:lists', 'approvals:workflow', 'invoices:tax'],
  wholesale: ['catalog:browse', 'wholesale:tiered_pricing', 'bulk:order', 'quotes:negotiate'],
  vip: ['catalog:browse', 'priority:dispatch', 'rewards:2x', 'concierge:support'],
  supplier: ['supplier:catalog', 'supplier:fulfilment', 'messaging:customer'],
  support_agent: ['orders:read', 'returns:assist', 'messaging:customer', 'tickets:resolve'],
  admin: ['orders:command', 'customers:manage', 'inventory:write', 'refunds:approve'],
  super_admin: ['system:all', 'rbac:edit', 'currency:configure', 'fraud:override'],
};

export function getLoyaltyTierInfo(points: number): {
  tier: LoyaltyTier;
  nextTier: LoyaltyTier | null;
  minPoints: number;
  nextThreshold: number;
  progressPercent: number;
  multiplier: string;
} {
  if (points >= 25000) {
    return { tier: 'Diamond', nextTier: null, minPoints: 25000, nextThreshold: 25000, progressPercent: 100, multiplier: '2.5x' };
  }
  if (points >= 10000) {
    return {
      tier: 'Platinum',
      nextTier: 'Diamond',
      minPoints: 10000,
      nextThreshold: 25000,
      progressPercent: Math.min(100, Math.round(((points - 10000) / 15000) * 100)),
      multiplier: '2.0x',
    };
  }
  if (points >= 3500) {
    return {
      tier: 'Gold',
      nextTier: 'Platinum',
      minPoints: 3500,
      nextThreshold: 10000,
      progressPercent: Math.min(100, Math.round(((points - 3500) / 6500) * 100)),
      multiplier: '1.5x',
    };
  }
  if (points >= 1000) {
    return {
      tier: 'Silver',
      nextTier: 'Gold',
      minPoints: 1000,
      nextThreshold: 3500,
      progressPercent: Math.min(100, Math.round(((points - 1000) / 2500) * 100)),
      multiplier: '1.25x',
    };
  }
  return {
    tier: 'Bronze',
    nextTier: 'Silver',
    minPoints: 0,
    nextThreshold: 1000,
    progressPercent: Math.min(100, Math.round((points / 1000) * 100)),
    multiplier: '1.0x',
  };
}

export function calculateWholesaleDiscountRate(totalUnits: number, accountType: CustomerAccountType): number {
  let rate = 0;
  if (totalUnits >= 50) rate = 0.15;
  else if (totalUnits >= 25) rate = 0.10;
  else if (totalUnits >= 10) rate = 0.05;
  if (accountType === 'wholesale') rate = Math.max(rate, 0.08);
  if (accountType === 'vip') rate += 0.03;
  return Math.min(0.25, rate);
}

export function evaluateOrderFraudRisk(params: {
  grandTotalEur: number;
  itemCount: number;
  country: string;
  isSignedIn: boolean;
  recentOrderCount24h: number;
  paymentGateway: PaymentGatewayId;
}): { score: number; level: 'low' | 'medium' | 'high'; flags: string[] } {
  let score = 8;
  const flags: string[] = [];

  if (!params.isSignedIn) {
    score += 18;
    flags.push('Guest checkout session');
  }
  if (params.grandTotalEur > 10000) {
    score += 28;
    flags.push('High-value commercial order (>€10,000)');
  } else if (params.grandTotalEur > 3500) {
    score += 12;
  }
  if (params.itemCount > 25) {
    score += 14;
    flags.push('Bulk line quantity velocity check');
  }
  if (params.recentOrderCount24h >= 3) {
    score += 24;
    flags.push('Multiple rapid orders within 24h');
  }
  if (params.paymentGateway === 'eft' && params.grandTotalEur > 5000) {
    flags.push('Requires EFT settlement clearing');
  }

  const level = score >= 55 ? 'high' : score >= 30 ? 'medium' : 'low';
  return { score: Math.min(99, score), level, flags };
}

export function createInitialEnterpriseState(uid?: string): EnterpriseAccountState {
  const shortRef = uid ? uid.slice(0, 6).toUpperCase() : 'GUEST1';
  return {
    accountType: uid ? 'registered' : 'guest',
    rolePermissions: DEFAULT_ROLE_PERMISSIONS,
    loyaltyPoints: uid ? 450 : 0,
    storeCreditEur: 0,
    lifetimeSpendEur: 0,
    referralCode: `SFS-${shortRef}`,
    referralCount: 0,
    badges: uid ? ['Verified Member'] : ['Guest Shopper'],
    addresses: [],
    paymentMethods: [],
    giftCards: [],
    wishlists: [
      {
        id: 'wl_primary',
        name: 'Saved Favorites',
        visibility: 'private',
        listType: 'wishlist',
        productIds: [],
        createdAt: new Date().toISOString(),
      },
    ],
    savedForLater: [],
    savedCartBundles: [],
    cartType: 'retail',
    productAlerts: [],
    conversations: [
      {
        id: 'conv_welcome',
        channel: 'support',
        subject: 'Account & Procurement Onboarding Desk',
        status: 'open',
        updatedAt: new Date().toISOString(),
        messages: [
          {
            id: 'msg_init',
            senderRole: 'support',
            senderName: 'SuppliesForSales Account Desk',
            body: 'Welcome to the Supplies For Sales Operating Centre. Reach out anytime for bulk quotations, carrier logistics updates, or fleet parts sourcing.',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ],
    returns: [],
    notifications: [
      {
        id: 'notif_welcome',
        category: 'rewards',
        title: 'Loyalty Program Activated',
        body: 'Earn points on every EUR spent, verified reviews, and referral signups across Bronze to Diamond tiers.',
        read: false,
        href: '/account',
        createdAt: new Date().toISOString(),
      },
    ],
    businessConfig: {
      companyName: '',
      registrationNumber: '',
      vatTaxId: '',
      costCentreCode: 'HQ-01',
      approvalThresholdEur: 2500,
      requireManagerApproval: false,
      companyUsers: [],
      taxExemptVerified: false,
    },
    twoFactorEnabled: false,
    otpVerified: false,
    sessions: [
      {
        id: 'sess_current',
        deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 48) : 'Current Browser',
        locationLabel: 'Active Web Session',
        method: 'Primary Session',
        timestamp: new Date().toISOString(),
        current: true,
      },
    ],
  };
}

const ENTERPRISE_STATE_PREFIX = 'sfs_enterprise_acct_v1_';
const ORDER_EXT_STORAGE_KEY = 'sfs_order_extensions_v1';
const ADMIN_CUSTOMERS_KEY = 'sfs_admin_customer_directory_v1';

export function loadEnterpriseState(uid?: string): EnterpriseAccountState {
  const key = `${ENTERPRISE_STATE_PREFIX}${uid || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createInitialEnterpriseState(uid);
    return { ...createInitialEnterpriseState(uid), ...(JSON.parse(raw) as Partial<EnterpriseAccountState>) };
  } catch {
    return createInitialEnterpriseState(uid);
  }
}

export function saveEnterpriseState(uid: string | undefined, state: EnterpriseAccountState) {
  const key = `${ENTERPRISE_STATE_PREFIX}${uid || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function loadOrderExtensions(): Record<string, OrderExtensionRecord> {
  try {
    const raw = localStorage.getItem(ORDER_EXT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, OrderExtensionRecord>) : {};
  } catch {
    return {};
  }
}

export function saveOrderExtension(record: OrderExtensionRecord) {
  try {
    const map = loadOrderExtensions();
    map[record.orderNumber] = record;
    localStorage.setItem(ORDER_EXT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export interface AdminManagedCustomerSummary {
  uid: string;
  fullName: string;
  email: string;
  accountType: CustomerAccountType;
  loyaltyPoints: number;
  storeCreditEur: number;
  status: 'active' | 'suspended';
  ordersCount: number;
  totalSpendEur: number;
  updatedAt: string;
}

export function loadAdminCustomerDirectory(): AdminManagedCustomerSummary[] {
  try {
    const raw = localStorage.getItem(ADMIN_CUSTOMERS_KEY);
    return raw ? (JSON.parse(raw) as AdminManagedCustomerSummary[]) : [];
  } catch {
    return [];
  }
}

export function upsertAdminCustomerSummary(summary: AdminManagedCustomerSummary) {
  try {
    const list = loadAdminCustomerDirectory();
    const idx = list.findIndex((c) => c.uid === summary.uid);
    if (idx >= 0) list[idx] = summary;
    else list.unshift(summary);
    localStorage.setItem(ADMIN_CUSTOMERS_KEY, JSON.stringify(list.slice(0, 500)));
  } catch {
    // ignore
  }
}

export function computeCustomerAiInsights(
  orders: Order[],
  state: EnterpriseAccountState,
  cartCount: number,
  cartSubtotalEur: number
) {
  const totalOrdersSpend = orders.reduce((s, o) => s + (o.grandTotal || 0), 0);
  const effectiveClv = Math.max(state.lifetimeSpendEur, totalOrdersSpend);
  const avgOrderValue = orders.length > 0 ? totalOrdersSpend / orders.length : cartSubtotalEur || 0;
  const engagementScore = Math.min(
    100,
    25 +
      orders.length * 14 +
      state.wishlists.reduce((s, w) => s + w.productIds.length, 0) * 3 +
      state.productAlerts.length * 6 +
      (state.twoFactorEnabled ? 10 : 0)
  );
  const healthScore = Math.min(
    100,
    Math.round(engagementScore * 0.65 + (state.returns.length === 0 ? 35 : Math.max(10, 35 - state.returns.length * 6)))
  );
  const predictedNextOrderEur = Number(
    (avgOrderValue > 0 ? avgOrderValue * 1.12 : cartSubtotalEur * 1.05).toFixed(2)
  );
  return {
    customerValueEur: effectiveClv,
    predictedNextOrderEur,
    abandonedCartValueEur: cartCount > 0 ? cartSubtotalEur : 0,
    engagementScore,
    healthScore,
  };
}

export function openPrintableDocument(params: {
  docTitle: string;
  docNumber: string;
  customerName: string;
  customerEmail: string;
  shippingAddressText: string;
  items: Array<{ sku: string; productName: string; quantity: number; priceFormatted: string; lineTotalFormatted: string }>;
  subtotalFormatted: string;
  discountFormatted: string;
  shippingFormatted: string;
  taxFormatted: string;
  totalFormatted: string;
  notes?: string;
}) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${params.docTitle} - ${params.docNumber}</title>
  <style>body{font-family:system-ui,-apple-system,sans-serif;color:#0f172a;padding:36px;max-width:820px;margin:0 auto;}
  .top{display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:16px;margin-bottom:24px;}
  table{width:100%;border-collapse:collapse;margin:20px 0;}th,td{padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:13px;}
  th{background:#f8fafc;font-weight:600;}.right{text-align:right;}.totals{width:280px;margin-left:auto;font-size:13px;}
  .totals div{display:flex;justify-content:space-between;padding:4px 0;}.grand{font-weight:700;font-size:16px;border-top:2px solid #0f172a;margin-top:6px;padding-top:8px;}
  </style></head><body>
  <div class="top"><div><h1 style="margin:0;font-size:20px;">Supplies For Sales</h1><div style="font-size:12px;color:#475569;margin-top:4px;">Commercial Marketplace & Fulfilment Centre</div></div>
  <div class="right"><div style="font-weight:700;font-size:16px;">${params.docTitle}</div><div style="font-size:12px;font-family:monospace;">${params.docNumber}</div><div style="font-size:12px;color:#475569;">${new Date().toLocaleDateString()}</div></div></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;font-size:13px;margin-bottom:18px;">
  <div><strong>Customer:</strong><br>${params.customerName}<br>${params.customerEmail}</div>
  <div><strong>Destination / Warehouse Route:</strong><br>${params.shippingAddressText}</div></div>
  <table><thead><tr><th>SKU</th><th>Description</th><th class="right">Qty</th><th class="right">Unit</th><th class="right">Total</th></tr></thead><tbody>
  ${params.items.map((i) => `<tr><td style="font-family:monospace">${i.sku}</td><td>${i.productName}</td><td class="right">${i.quantity}</td><td class="right">${i.priceFormatted}</td><td class="right">${i.lineTotalFormatted}</td></tr>`).join('')}
  </tbody></table>
  <div class="totals"><div><span>Subtotal</span><span>${params.subtotalFormatted}</span></div><div><span>Discount</span><span>-${params.discountFormatted}</span></div><div><span>Shipping</span><span>${params.shippingFormatted}</span></div><div><span>Tax</span><span>${params.taxFormatted}</span></div><div class="grand"><span>Total</span><span>${params.totalFormatted}</span></div></div>
  ${params.notes ? `<p style="font-size:12px;color:#475569;margin-top:24px;"><strong>Notes:</strong> ${params.notes}</p>` : ''}
  </body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.docNumber}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
