import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  MapPin,
  Navigation,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { db, signInWithProviderPopup } from '../firebase';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { trackEcommerceEvent, updateSeoMeta } from '../lib/analytics';
import { appendImmutableAuditLog } from '../lib/adminCommandStore';
import {
  calculateWholesaleDiscountRate,
  evaluateOrderFraudRisk,
  openPrintableDocument,
  type PaymentGatewayId,
  type ShippingMethodId,
} from '../lib/enterpriseStore';
import type { Coupon } from '../types/ecommerce';

const PAYMENT_GATEWAYS: Array<{
  id: PaymentGatewayId;
  name: string;
  subtitle: string;
}> = [
  { id: 'stripe', name: 'Stripe', subtitle: 'Instant global cards & commercial billing' },
  { id: 'paypal', name: 'PayPal', subtitle: 'Buyer protection & business wallet' },
  { id: 'payfast', name: 'PayFast', subtitle: 'South African EFT, cards & QR' },
  { id: 'yoco', name: 'Yoco', subtitle: 'Fast Visa & Mastercard gateway' },
  { id: 'ozow', name: 'Ozow', subtitle: 'Instant verified bank EFT' },
  { id: 'eft', name: 'EFT / Bank Transfer', subtitle: 'Direct invoice wire settlement' },
  { id: 'apple_pay', name: 'Apple Pay', subtitle: 'One-tap biometric express wallet' },
  { id: 'google_pay', name: 'Google Pay', subtitle: 'Saved Google Wallet card pay' },
  { id: 'card', name: 'Credit / Debit Card', subtitle: 'Tokenised Visa / Mastercard / Amex' },
  { id: 'store_credit', name: 'Store Credit', subtitle: 'Apply account wallet balance' },
  { id: 'gift_card', name: 'Gift Cards', subtitle: 'Apply gift card voucher balance' },
  { id: 'reward_points', name: 'Reward Points', subtitle: 'Redeem accumulated loyalty balance' },
];

const SHIPPING_METHODS: Array<{
  id: ShippingMethodId;
  name: string;
  eta: string;
  baseEur: number;
}> = [
  { id: 'flat_rate', name: 'Flat Rate Commercial Courier', eta: '2-4 business days', baseEur: 14.95 },
  { id: 'weight_based', name: 'Weight-Based Freight Calculation', eta: '3-5 business days', baseEur: 12 },
  { id: 'location_based', name: 'Regional Zone Delivery', eta: '2-3 business days', baseEur: 18.5 },
  { id: 'express_courier', name: 'Priority Express Air Courier', eta: 'Next business day', baseEur: 34 },
  { id: 'store_collection', name: 'Store Counter Collection', eta: 'Ready in 2 hours', baseEur: 0 },
  { id: 'warehouse_collection', name: 'Regional Warehouse Collection', eta: 'Same-day dock pickup', baseEur: 0 },
];

export function CheckoutPage() {
  const {
    user,
    customerProfile,
    cart,
    cartSubtotal,
    clearCart,
    replaceCartItems,
    products,
    customerOrders,
    formatPrice,
    currencyCode,
    settings,
    enterpriseState,
    updateEnterpriseState,
    upsertOrderExtension,
    navigate,
  } = useStore();

  useEffect(() => {
    updateSeoMeta({
      title: 'One-Page Enterprise Checkout',
      description:
        'Accelerated commercial checkout with multi-gateway payments, saved addresses, multi-currency conversion, and live order tracking.',
      canonicalPath: '/checkout',
    });
  }, []);

  const defaultAddr =
    enterpriseState.addresses.find((a) => a.isDefaultShipping) || enterpriseState.addresses[0];

  const [fullName, setFullName] = useState(
    defaultAddr?.recipientName || customerProfile?.fullName || user?.displayName || ''
  );
  const [email, setEmail] = useState(customerProfile?.email || user?.email || '');
  const [phone, setPhone] = useState(defaultAddr?.phone || customerProfile?.phone || '');
  const [line1, setLine1] = useState(defaultAddr?.line1 || '');
  const [city, setCity] = useState(defaultAddr?.city || '');
  const [stateRegion, setStateRegion] = useState(defaultAddr?.state || '');
  const [postalCode, setPostalCode] = useState(defaultAddr?.postalCode || '');
  const [country, setCountry] = useState(defaultAddr?.country || 'South Africa');
  const [gpsStatus, setGpsStatus] = useState('');

  const [shippingMethod, setShippingMethod] = useState<ShippingMethodId>('flat_rate');
  const [paymentGateway, setPaymentGateway] = useState<PaymentGatewayId>('stripe');
  const [selectedSavedCardId, setSelectedSavedCardId] = useState<string>(
    enterpriseState.paymentMethods.find((m) => m.isDefault)?.id || ''
  );
  const [notes, setNotes] = useState('');

  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [useRewardPoints, setUseRewardPoints] = useState(false);
  const [useStoreCredit, setUseStoreCredit] = useState(false);

  const [authNotice, setAuthNotice] = useState('');
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderNumber: string;
    totalEur: number;
    gateway: PaymentGatewayId;
    shippingName: string;
  } | null>(null);

  const totalUnits = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);
  const totalWeightKg = useMemo(() => {
    const pMap = new Map(products.map((p) => [p.productId, p]));
    return cart.reduce((sum, item) => {
      const w = pMap.get(item.productId)?.weight || 1.2;
      return sum + w * item.quantity;
    }, 0);
  }, [cart, products]);

  const freeThreshold = settings?.seoDefaults?.freeShippingThreshold ?? 250;

  const shippingCostEur = useMemo(() => {
    if (cart.length === 0) return 0;
    if (shippingMethod === 'store_collection' || shippingMethod === 'warehouse_collection') return 0;
    if (shippingMethod === 'flat_rate' && cartSubtotal >= freeThreshold) return 0;
    if (shippingMethod === 'weight_based') {
      return Number(Math.max(12, totalWeightKg * 2.4).toFixed(2));
    }
    if (shippingMethod === 'location_based') {
      return country.toLowerCase().includes('south africa') ? 16.5 : 32;
    }
    const found = SHIPPING_METHODS.find((m) => m.id === shippingMethod);
    return found?.baseEur ?? 14.95;
  }, [cart.length, shippingMethod, cartSubtotal, freeThreshold, totalWeightKg, country]);

  const wholesaleRate = useMemo(() => {
    if (
      enterpriseState.cartType === 'wholesale' ||
      enterpriseState.cartType === 'bulk' ||
      enterpriseState.accountType === 'wholesale' ||
      enterpriseState.accountType === 'vip'
    ) {
      return calculateWholesaleDiscountRate(totalUnits, enterpriseState.accountType);
    }
    return 0;
  }, [enterpriseState.cartType, enterpriseState.accountType, totalUnits]);

  const wholesaleDiscount = Number((cartSubtotal * wholesaleRate).toFixed(2));
  const couponDiscount = appliedCoupon
    ? appliedCoupon.discountType === 'percentage'
      ? Number(((cartSubtotal * appliedCoupon.discountValue) / 100).toFixed(2))
      : Math.min(cartSubtotal, appliedCoupon.discountValue)
    : 0;
  const pointsValueEur = useRewardPoints
    ? Math.min(cartSubtotal * 0.25, Number((enterpriseState.loyaltyPoints * 0.01).toFixed(2)))
    : 0;
  const storeCreditAppliedEur = useStoreCredit
    ? Math.min(cartSubtotal, enterpriseState.storeCreditEur)
    : 0;

  const totalDiscountEur = Number(
    (wholesaleDiscount + couponDiscount + pointsValueEur + storeCreditAppliedEur).toFixed(2)
  );
  const taxableEur = Math.max(0, cartSubtotal - totalDiscountEur);
  const taxEur = Number((taxableEur * 0.08).toFixed(2));
  const grandTotalEur = Number((taxableEur + shippingCostEur + taxEur).toFixed(2));

  const fraudAssessment = useMemo(
    () =>
      evaluateOrderFraudRisk({
        grandTotalEur,
        itemCount: totalUnits,
        country,
        isSignedIn: Boolean(user),
        recentOrderCount24h: customerOrders.length,
        paymentGateway,
      }),
    [grandTotalEur, totalUnits, country, user, customerOrders.length, paymentGateway]
  );

  const handleExpressSignIn = async (provider: 'google' | 'apple' | 'microsoft' | 'facebook') => {
    setAuthNotice('');
    try {
      const cred = await signInWithProviderPopup(provider);
      const signedUser = cred.user;
      if (signedUser?.displayName && !fullName) setFullName(signedUser.displayName);
      if (signedUser?.email && !email) setEmail(signedUser.email);
      setAuthNotice(`Authenticated via ${provider.toUpperCase()} for express checkout.`);
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : `${provider} login requires enabling that provider in Firebase Console.`
      );
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus('Locating coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(4);
        const lng = pos.coords.longitude.toFixed(4);
        setGpsStatus(`GPS verified (${lat}, ${lng})`);
        if (!line1) {
          setLine1(`Verified GPS Pin (${lat}, ${lng})`);
        }
      },
      () => setGpsStatus('Unable to read GPS location. Enter address manually.')
    );
  };

  const handleOneClickReorderLast = () => {
    const last = customerOrders[0];
    if (!last || last.items.length === 0) return;
    const pMap = new Map(products.map((p) => [p.productId, p]));
    replaceCartItems(
      last.items.map((item) => {
        const live = pMap.get(item.productId);
        return {
          productId: item.productId,
          variantId: item.variantId,
          sku: item.sku,
          productName: item.productName,
          slug: live?.slug || item.productId,
          mainImage: live?.mainImage || '',
          price: live?.price ?? item.price,
          salePrice: live?.salePrice ?? null,
          currency: live?.currency || last.currency || 'EUR',
          quantity: item.quantity,
        };
      })
    );
  };

  const applyCoupon = async () => {
    setCouponMessage('');
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setCouponMessage('Coupon code not found.');
        return;
      }
      const c = snap.data() as Coupon;
      if (c.status !== 'active') {
        setCouponMessage('Coupon inactive.');
        return;
      }
      setAppliedCoupon(c);
      setCouponMessage(`Applied ${c.code}`);
    } catch {
      setCouponMessage('Could not verify coupon.');
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);

    const orderNumber = `SFS-${Date.now().toString().slice(-6)}`;
    const uid = user?.uid || `guest_${Date.now().toString().slice(-6)}`;
    const orderId = `ord_${Date.now()}_${uid.slice(0, 6)}`;

    const items = cart.map((item) => {
      const unit =
        typeof item.salePrice === 'number' && item.salePrice > 0 && item.salePrice < item.price
          ? item.salePrice
          : item.price;
      return {
        productId: item.productId,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        sku: item.sku,
        productName: item.variantLabel
          ? `${item.productName} (${item.variantLabel})`
          : item.productName,
        quantity: item.quantity,
        price: unit,
        lineTotal: Number((unit * item.quantity).toFixed(2)),
      };
    });

    const shippingMethodObj = SHIPPING_METHODS.find((m) => m.id === shippingMethod);

    try {
      // Strictly adhere to firestore.rules when signed in and verified
      if (user?.emailVerified) {
        const batch = writeBatch(db);
        batch.set(doc(db, 'orders', orderId), {
          orderNumber,
          customerId: user.uid,
          items,
          subtotal: Number(cartSubtotal.toFixed(2)),
          discount: totalDiscountEur,
          shipping: shippingCostEur,
          tax: taxEur,
          grandTotal: grandTotalEur,
          currency: 'EUR',
          paymentMethod: paymentGateway,
          paymentStatus: 'pending',
          orderStatus: 'pending',
          notes: `${notes.trim()} | Recipient: ${fullName} | ${email} | Gateway: ${paymentGateway} | Channel: ${enterpriseState.cartType}`.slice(
            0,
            1000
          ),
          shippingAddress: {
            line1: line1.trim(),
            city: city.trim(),
            state: stateRegion.trim(),
            postalCode: postalCode.trim(),
            country: country.trim(),
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        items.forEach((item, idx) => {
          const itemId = `${orderId}_item_${idx}`;
          batch.set(doc(db, 'orderItems', itemId), {
            orderId,
            customerId: user.uid,
            productId: item.productId,
            ...(item.variantId ? { variantId: item.variantId } : {}),
            sku: item.sku,
            productName: item.productName,
            quantity: item.quantity,
            price: item.price,
            lineTotal: item.lineTotal,
          });
        });

        await batch.commit();
      }

      const warehouseLabel =
        shippingMethod === 'warehouse_collection'
          ? 'Central Distribution Dock B'
          : 'Main Fulfilment Hub';

      upsertOrderExtension({
        orderNumber,
        lifecycleStage:
          paymentGateway === 'eft' ? 'pending_payment' : 'payment_received',
        paymentGateway,
        shippingMethod,
        warehouseAllocation: warehouseLabel,
        splitShipments: [
          {
            warehouseName: warehouseLabel,
            skus: items.map((i) => i.sku),
            trackingCode: `TRK-${orderNumber.replace('SFS-', '')}`,
            status: 'Queued for pick & pack',
          },
        ],
        fraudRiskScore: fraudAssessment.score,
        fraudRiskLevel: fraudAssessment.level,
        fraudFlags: fraudAssessment.flags,
        pickedVerified: false,
        packedVerified: false,
        barcodeVerifiedCount: 0,
        refundStatus: 'none',
        customerName: fullName.trim(),
        customerEmail: email.trim(),
        timeline: [
          {
            stage: 'Order Created',
            note: `Checkout completed via ${paymentGateway.toUpperCase()} (${currencyCode})`,
            timestamp: new Date().toISOString(),
          },
          {
            stage: paymentGateway === 'eft' ? 'Pending Payment' : 'Payment Received',
            note:
              fraudAssessment.level === 'high'
                ? 'Flagged for automated fraud review queue'
                : 'Cleared into automated warehouse fulfilment queue',
            timestamp: new Date().toISOString(),
          },
        ],
      });

      const pointsEarned = Math.max(10, Math.round(grandTotalEur * 2));
      const pointsSpent = useRewardPoints ? Math.round(pointsValueEur / 0.01) : 0;

      updateEnterpriseState((prev) => ({
        ...prev,
        loyaltyPoints: Math.max(0, prev.loyaltyPoints - pointsSpent + pointsEarned),
        storeCreditEur: Math.max(0, Number((prev.storeCreditEur - storeCreditAppliedEur).toFixed(2))),
        lifetimeSpendEur: Number((prev.lifetimeSpendEur + grandTotalEur).toFixed(2)),
        notifications: [
          {
            id: `notif_ord_${Date.now()}`,
            category: 'orders',
            title: `Order #${orderNumber} Confirmed`,
            body: `Total ${formatPrice(grandTotalEur)} via ${paymentGateway.toUpperCase()}. +${pointsEarned} loyalty points earned.`,
            read: false,
            href: '/orders',
            createdAt: new Date().toISOString(),
          },
          ...prev.notifications,
        ],
      }));

      appendImmutableAuditLog({
        actorName: fullName.trim() || user?.email || 'Checkout Customer',
        actorRole: user ? 'customer' : 'guest',
        action: 'ORDER_PLACED',
        target: orderNumber,
        beforeValue: `Cart ${totalUnits} items`,
        afterValue: `${grandTotalEur.toFixed(2)} EUR · ${paymentGateway} · Fraud:${fraudAssessment.level}`,
      });

      trackEcommerceEvent('purchase', {
        transaction_id: orderNumber,
        value: grandTotalEur,
        currency: 'EUR',
      });

      clearCart();
      setConfirmedOrder({
        orderNumber,
        totalEur: grandTotalEur,
        gateway: paymentGateway,
        shippingName: shippingMethodObj?.name || 'Commercial Courier',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 lg:px-8 py-12 pb-24">
        <div className="border border-slate-200 rounded-2xl p-8 text-center space-y-5 bg-white">
          <CheckCircle2 className="w-14 h-14 text-teal-600 mx-auto" />
          <div className="text-xs font-mono-tabular text-teal-700 font-semibold">
            ORDER CONFIRMED · #{confirmedOrder.orderNumber}
          </div>
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Thank you for your order
          </h1>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">
            Order #{confirmedOrder.orderNumber} ({formatPrice(confirmedOrder.totalEur)}) via{' '}
            <span className="font-semibold uppercase">{confirmedOrder.gateway}</span> is queued under{' '}
            {confirmedOrder.shippingName}.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
            >
              Open Order Centre & Tracking
            </button>
            <button
              type="button"
              onClick={() =>
                openPrintableDocument({
                  docTitle: 'COMMERCIAL ORDER RECEIPT',
                  docNumber: confirmedOrder.orderNumber,
                  customerName: fullName || 'Customer',
                  customerEmail: email || user?.email || 'Guest',
                  shippingAddressText: `${line1}, ${city}, ${stateRegion}, ${postalCode}, ${country}`,
                  items: [],
                  subtotalFormatted: formatPrice(confirmedOrder.totalEur),
                  discountFormatted: formatPrice(0),
                  shippingFormatted: formatPrice(shippingCostEur),
                  taxFormatted: formatPrice(taxEur),
                  totalFormatted: formatPrice(confirmedOrder.totalEur),
                })
              }
              className="min-h-[44px] px-5 py-2.5 border border-slate-200 text-slate-700 text-sm font-semibold rounded-lg inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download Receipt</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-6">
      <Breadcrumbs items={[{ label: 'One-Page Checkout' }]} />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            One-Page Enterprise Checkout
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Channel: <span className="font-semibold uppercase text-slate-800">{enterpriseState.cartType}</span> ·{' '}
            Active Currency: <span className="font-mono-tabular font-semibold">{currencyCode}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {customerOrders.length > 0 && (
            <button
              type="button"
              onClick={handleOneClickReorderLast}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-800"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              <span>One-Click Reorder Last ({customerOrders[0].orderNumber})</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
            <Lock className="w-3.5 h-3.5" />
            256-Bit Tokenised Payment Flow
          </span>
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <p className="text-sm text-slate-500">Your cart is empty. Add items before checking out.</p>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="min-h-[44px] px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <>
          {/* Mobile-First Checkout Progress Indicator */}
          <div
            aria-label="Checkout progress"
            className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs"
          >
            {[
              {
                num: '1',
                label: 'Details & Address',
                done: Boolean(fullName.trim() && email.trim() && line1.trim()),
              },
              {
                num: '2',
                label: 'Delivery',
                done: Boolean(shippingMethod),
              },
              {
                num: '3',
                label: 'Payment',
                done: Boolean(paymentGateway),
              },
            ].map((step) => (
              <div
                key={step.num}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border ${
                  step.done
                    ? 'bg-white border-teal-500 text-slate-900'
                    : 'bg-white/60 border-slate-200 text-slate-600'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-bold font-mono-tabular flex items-center justify-center shrink-0 ${
                    step.done ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {step.num}
                </span>
                <span className="font-semibold truncate">{step.label}</span>
              </div>
            ))}
          </div>

          {/* Mobile Collapsible Order Summary Accordion */}
          <div className="lg:hidden border border-slate-200 rounded-2xl bg-slate-50 overflow-hidden">
            <button
              type="button"
              aria-expanded={mobileSummaryOpen}
              onClick={() => setMobileSummaryOpen((o) => !o)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left"
            >
              <span className="text-xs font-bold text-slate-900">
                {mobileSummaryOpen ? 'Hide' : 'Show'} Order Summary ({totalUnits} items)
              </span>
              <span className="text-sm font-bold text-blue-600 font-mono-tabular">
                {formatPrice(grandTotalEur)}
              </span>
            </button>
            {mobileSummaryOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-200 space-y-2 text-xs">
                {cart.map((item) => {
                  const unit =
                    typeof item.salePrice === 'number' &&
                    item.salePrice > 0 &&
                    item.salePrice < item.price
                      ? item.salePrice
                      : item.price;
                  return (
                    <div
                      key={`mob_${item.productId}::${item.variantId || ''}`}
                      className="flex justify-between gap-2"
                    >
                      <span className="text-slate-700 truncate">
                        {item.quantity}x {item.productName}
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                        {formatPrice(unit * item.quantity)}
                      </span>
                    </div>
                  );
                })}
                <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-900">
                  <span>Shipping &amp; Tax Included</span>
                  <span className="font-mono-tabular">{formatPrice(grandTotalEur)}</span>
                </div>
              </div>
            )}
          </div>

          <form
            id="sfs-checkout-form"
            onSubmit={handleSubmitOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pb-20 lg:pb-0"
          >
            {/* Left Column: Express Auth, Customer, Address, Shipping, Payment */}
            <div className="lg:col-span-8 space-y-6">
            {/* Express Checkout Acceleration */}
            {!user && (
              <section className="border border-slate-200 rounded-2xl p-5 bg-slate-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Express Account Sign-In</h2>
                    <p className="text-xs text-slate-500">
                      Sign in for saved addresses & loyalty points, or continue directly with Guest Checkout below.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-blue-600 font-semibold">
                    Guest Checkout Enabled
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'google', label: 'Google Express' },
                      { id: 'apple', label: 'Apple ID' },
                      { id: 'microsoft', label: 'Microsoft Account' },
                      { id: 'facebook', label: 'Facebook' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => void handleExpressSignIn(p.id)}
                      className="min-h-[40px] px-3.5 py-2 bg-white border border-slate-200 hover:border-blue-600 rounded-lg text-xs font-semibold text-slate-800"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {authNotice && <p className="text-xs text-blue-700 font-medium">{authNotice}</p>}
              </section>
            )}

            {/* Step 1: Customer & Shipping Address */}
            <section className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-600" />
                  <span>1. Customer Details & Delivery Address</span>
                </h2>
                <button
                  type="button"
                  onClick={handleDetectGps}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 rounded-lg"
                >
                  <Navigation className="w-3.5 h-3.5 text-blue-600" />
                  <span>GPS Pin Lookup</span>
                </button>
              </div>
              {gpsStatus && <div className="text-xs text-teal-700 font-medium">{gpsStatus}</div>}

              {enterpriseState.addresses.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-600">Use Saved Address</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {enterpriseState.addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setFullName(addr.recipientName);
                          setPhone(addr.phone);
                          setLine1(addr.line1);
                          setCity(addr.city);
                          setStateRegion(addr.state);
                          setPostalCode(addr.postalCode);
                          setCountry(addr.country);
                        }}
                        className="text-left p-3 border border-slate-200 hover:border-blue-600 rounded-xl text-xs space-y-0.5 bg-slate-50"
                      >
                        <div className="font-bold text-slate-900 uppercase">
                          {addr.label} ({addr.addressType})
                        </div>
                        <div className="text-slate-600">
                          {addr.line1}, {addr.city}, {addr.country}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
                <input
                  required
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">State / Province</label>
                  <input
                    required
                    value={stateRegion}
                    onChange={(e) => setStateRegion(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Postal Code</label>
                  <input
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                  <input
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            </section>

            {/* Step 2: Shipping Framework */}
            <section className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-600" />
                  <span>2. Logistics & Shipping Framework</span>
                </h2>
                <span className="text-xs font-mono-tabular text-slate-500">
                  Est. Weight: {totalWeightKg.toFixed(1)} kg
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SHIPPING_METHODS.map((m) => (
                  <label
                    key={m.id}
                    className={`p-3.5 border rounded-xl cursor-pointer flex items-start justify-between gap-3 transition-colors ${
                      shippingMethod === m.id
                        ? 'border-blue-600 bg-blue-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="shippingMethod"
                        checked={shippingMethod === m.id}
                        onChange={() => setShippingMethod(m.id)}
                        className="mt-1"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900">{m.name}</div>
                        <div className="text-[11px] text-slate-500">{m.eta}</div>
                      </div>
                    </div>
                    <div className="text-xs font-bold font-mono-tabular text-slate-900 shrink-0">
                      {m.baseEur === 0 ? 'Free' : formatPrice(m.baseEur)}
                    </div>
                  </label>
                ))}
              </div>
            </section>

            {/* Step 3: Unified Payment Gateway Framework */}
            <section className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span>3. Unified Payment Gateway Selection</span>
                </h2>
                <span className="text-[11px] text-slate-500">12 Modular Gateways</span>
              </div>

              {enterpriseState.paymentMethods.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">Saved Tokenised Methods</div>
                  <div className="flex flex-wrap gap-2">
                    {enterpriseState.paymentMethods.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setSelectedSavedCardId(card.id);
                          setPaymentGateway(card.gateway);
                        }}
                        className={`px-3 py-2 text-xs font-mono-tabular border rounded-lg ${
                          selectedSavedCardId === card.id
                            ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {card.brand} •••• {card.last4} ({card.expiry})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {PAYMENT_GATEWAYS.map((gw) => (
                  <button
                    key={gw.id}
                    type="button"
                    onClick={() => setPaymentGateway(gw.id)}
                    className={`p-3 border rounded-xl text-left transition-colors ${
                      paymentGateway === gw.id
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{gw.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                      {gw.subtitle}
                    </div>
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Commercial PO Reference / Delivery Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional dock instructions, VAT notes, or internal PO#"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Order Summary, Fraud Telemetry, Reward Points, Place Order */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            <div className="border border-slate-200 rounded-2xl p-5 sm:p-6 bg-slate-50 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Order Summary ({totalUnits} items)
              </h2>

              <div className="max-h-52 overflow-y-auto divide-y divide-slate-200 pr-1">
                {cart.map((item) => {
                  const unit =
                    typeof item.salePrice === 'number' &&
                    item.salePrice > 0 &&
                    item.salePrice < item.price
                      ? item.salePrice
                      : item.price;
                  return (
                    <div
                      key={`sum_${item.productId}::${item.variantId || ''}`}
                      className="py-2.5 flex justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">
                          {item.quantity}x {item.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {item.sku}
                        </div>
                      </div>
                      <div className="font-mono-tabular font-semibold text-slate-900 shrink-0">
                        {formatPrice(unit * item.quantity)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon & Wallets */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex gap-2">
                  <input
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder="Promo / Coupon Code"
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white uppercase font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={applyCoupon}
                    className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                  >
                    Apply
                  </button>
                </div>
                {couponMessage && <p className="text-[11px] text-teal-700">{couponMessage}</p>}

                {enterpriseState.loyaltyPoints > 0 && (
                  <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useRewardPoints}
                        onChange={(e) => setUseRewardPoints(e.target.checked)}
                      />
                      Redeem Points ({enterpriseState.loyaltyPoints} pts)
                    </span>
                    <span className="font-mono-tabular text-teal-700 font-semibold">
                      -{formatPrice(Number((enterpriseState.loyaltyPoints * 0.01).toFixed(2)))}
                    </span>
                  </label>
                )}

                {enterpriseState.storeCreditEur > 0 && (
                  <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useStoreCredit}
                        onChange={(e) => setUseStoreCredit(e.target.checked)}
                      />
                      Apply Store Credit
                    </span>
                    <span className="font-mono-tabular text-teal-700 font-semibold">
                      -{formatPrice(enterpriseState.storeCreditEur)}
                    </span>
                  </label>
                )}
              </div>

              {/* Financial Breakdown */}
              <div className="space-y-1.5 pt-3 border-t border-slate-200 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Merchandise Subtotal</span>
                  <span className="font-mono-tabular text-slate-900">{formatPrice(cartSubtotal)}</span>
                </div>
                {totalDiscountEur > 0 && (
                  <div className="flex justify-between text-teal-700">
                    <span>Discounts & Credits</span>
                    <span className="font-mono-tabular">-{formatPrice(totalDiscountEur)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Shipping</span>
                  <span className="font-mono-tabular text-slate-900">
                    {shippingCostEur === 0 ? 'Free' : formatPrice(shippingCostEur)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Tax Breakdown (8%)</span>
                  <span className="font-mono-tabular text-slate-900">{formatPrice(taxEur)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2.5 border-t border-slate-200">
                  <span>Final Total ({currencyCode})</span>
                  <span className="font-mono-tabular">{formatPrice(grandTotalEur)}</span>
                </div>
              </div>

              {/* Fraud Protection Engine Notice */}
              <div className="p-3 rounded-xl bg-white border border-slate-200 text-[11px] space-y-1">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    {fraudAssessment.level === 'high' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                    )}
                    Fraud Risk Score: {fraudAssessment.score}/100 ({fraudAssessment.level.toUpperCase()})
                  </span>
                </div>
                {fraudAssessment.flags.length > 0 && (
                  <div className="text-slate-500">{fraudAssessment.flags.join(' · ')}</div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {submitting ? 'Processing Order...' : `Confirm & Pay ${formatPrice(grandTotalEur)}`}
              </button>
            </div>
          </aside>
        </form>

        {/* Sticky Mobile Express Place Order Bar */}
        <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_14px_rgba(15,23,42,0.08)] px-4 py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-500">Total ({totalUnits} items)</div>
            <div className="text-base font-bold text-slate-900 font-mono-tabular">
              {formatPrice(grandTotalEur)}
            </div>
          </div>
          <button
            type="submit"
            form="sfs-checkout-form"
            disabled={submitting}
            className="px-5 py-2.5 min-h-[46px] bg-blue-600 hover:bg-blue-700 active:scale-95 disabled:bg-blue-400 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
          >
            {submitting ? 'Processing...' : 'Confirm & Pay'}
          </button>
        </div>
        </>
      )}
    </div>
  );
}
