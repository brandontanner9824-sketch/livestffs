import { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  BookmarkPlus,
  Copy,
  Download,
  FileText,
  GitCompare,
  Heart,
  Minus,
  Plus,
  Printer,
  Share2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { useStore } from '../context/StoreContext';
import { CANONICAL_SITE_ORIGIN } from '../lib/siteIdentity';
import { trackEcommerceEvent } from '../lib/analytics';
import {
  calculateWholesaleDiscountRate,
  openPrintableDocument,
  type CartChannelType,
} from '../lib/enterpriseStore';
import type { Coupon } from '../types/ecommerce';
import { ProductImage } from './ProductImage';

const CART_CHANNEL_LABELS: Array<{ id: CartChannelType; label: string }> = [
  { id: 'retail', label: 'Retail' },
  { id: 'wholesale', label: 'Wholesale' },
  { id: 'business', label: 'Business' },
  { id: 'quote', label: 'Request Quote' },
  { id: 'bulk', label: 'Bulk Order' },
];

export function CartDrawer() {
  const {
    user,
    cart,
    cartOpen,
    setCartOpen,
    updateCartQty,
    removeFromCart,
    replaceCartItems,
    cartSubtotal,
    settings,
    formatPrice,
    currencyCode,
    toggleWishlist,
    toggleCompare,
    enterpriseState,
    setCartChannelType,
    moveCartItemToSavedForLater,
    restoreSavedForLaterItem,
    saveCurrentCartBundle,
    updateEnterpriseState,
    navigate,
  } = useStore();

  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [drawerNotice, setDrawerNotice] = useState('');

  const totalUnits = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);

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

  if (!cartOpen) return null;

  const freeThreshold = settings?.seoDefaults?.freeShippingThreshold ?? 250;
  const wholesaleDiscount = Number((cartSubtotal * wholesaleRate).toFixed(2));
  const couponDiscount = appliedCoupon
    ? appliedCoupon.discountType === 'percentage'
      ? Number(((cartSubtotal * appliedCoupon.discountValue) / 100).toFixed(2))
      : Math.min(cartSubtotal, appliedCoupon.discountValue)
    : 0;
  const totalDiscount = wholesaleDiscount + couponDiscount;
  const shipping = cartSubtotal >= freeThreshold || cartSubtotal === 0 ? 0 : 14.95;
  const taxable = Math.max(0, cartSubtotal - totalDiscount);
  const tax = Number((taxable * 0.08).toFixed(2));
  const grandTotal = Number((taxable + shipping + tax).toFixed(2));

  const applyCoupon = async () => {
    setCouponError('');
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setCouponError('Coupon code not found.');
        return;
      }
      const c = snap.data() as Coupon;
      if (c.status !== 'active') {
        setCouponError('This coupon is no longer active.');
        return;
      }
      if (cartSubtotal < (c.minimumSpend || 0)) {
        setCouponError(`Minimum spend of ${formatPrice(c.minimumSpend || 0)} required.`);
        return;
      }
      setAppliedCoupon(c);
      setDrawerNotice(`Promo code ${c.code} applied.`);
    } catch {
      setCouponError('Could not verify coupon code.');
    }
  };

  const handleSaveBundle = () => {
    const label = `${enterpriseState.cartType.toUpperCase()} Cart (${totalUnits} items)`;
    saveCurrentCartBundle(label);
    setDrawerNotice(`Saved "${label}" to your Account Operating Centre.`);
  };

  const handleDuplicateCart = () => {
    const label = `Duplicate Copy (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
    saveCurrentCartBundle(label);
    setDrawerNotice(`Duplicated current cart to "${label}".`);
  };

  const handleShareCart = async () => {
    const minimal = cart.map((c) => ({
      productId: c.productId,
      sku: c.sku,
      productName: c.productName,
      slug: c.slug,
      mainImage: c.mainImage || '',
      price: c.price,
      salePrice: c.salePrice ?? null,
      currency: c.currency,
      quantity: c.quantity,
    }));
    const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(minimal)))));
    const shareUrl = `${CANONICAL_SITE_ORIGIN}/?importCart=${encoded}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setDrawerNotice('Shareable cart link copied to clipboard.');
    } catch {
      setDrawerNotice(`Share link ready: ${shareUrl.slice(0, 64)}...`);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      'SKU,Product,Quantity,UnitEUR,LineTotalEUR',
      ...cart.map((item) => {
        const unit =
          typeof item.salePrice === 'number' && item.salePrice > 0 && item.salePrice < item.price
            ? item.salePrice
            : item.price;
        return `"${item.sku}","${item.productName.replace(/"/g, '""')}",${item.quantity},${unit.toFixed(2)},${(
          unit * item.quantity
        ).toFixed(2)}`;
      }),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplies-for-sales-cart-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setDrawerNotice('Exported cart items as CSV.');
  };

  const handlePrintCart = () => {
    openPrintableDocument({
      docTitle: `${enterpriseState.cartType.toUpperCase()} CART SUMMARY`,
      docNumber: `CRT-${Date.now().toString().slice(-6)}`,
      customerName: user?.displayName || 'Marketplace Buyer',
      customerEmail: user?.email || 'Guest Checkout Session',
      shippingAddressText: 'Pending Final Destination Confirmation',
      items: cart.map((item) => {
        const unit =
          typeof item.salePrice === 'number' && item.salePrice > 0 && item.salePrice < item.price
            ? item.salePrice
            : item.price;
        return {
          sku: item.sku,
          productName: item.productName,
          quantity: item.quantity,
          priceFormatted: formatPrice(unit),
          lineTotalFormatted: formatPrice(unit * item.quantity),
        };
      }),
      subtotalFormatted: formatPrice(cartSubtotal),
      discountFormatted: formatPrice(totalDiscount),
      shippingFormatted: shipping === 0 ? 'Free' : formatPrice(shipping),
      taxFormatted: formatPrice(tax),
      totalFormatted: formatPrice(grandTotal),
      notes: `Cart Channel: ${enterpriseState.cartType}`,
    });
  };

  const handleRequestQuoteFromCart = async () => {
    if (cart.length === 0) return;
    const quoteNumber = `QT-${Date.now().toString().slice(-6)}`;
    const itemsPayload = cart.map((item) => {
      const unit =
        typeof item.salePrice === 'number' && item.salePrice > 0 && item.salePrice < item.price
          ? item.salePrice
          : item.price;
      return {
        productId: item.productId,
        sku: item.sku,
        productName: item.productName,
        quantity: item.quantity,
        price: unit,
        lineTotal: Number((unit * item.quantity).toFixed(2)),
      };
    });

    if (user?.emailVerified) {
      try {
        await setDoc(doc(db, 'quotations', quoteNumber), {
          quoteNumber,
          customerId: user.uid,
          items: itemsPayload,
          subtotal: Number(cartSubtotal.toFixed(2)),
          tax,
          total: grandTotal,
          validUntil: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          status: 'draft',
          createdAt: serverTimestamp(),
        });
      } catch {
        // fallback cleanly to local bundle
      }
    }

    saveCurrentCartBundle(`RFQ Quote #${quoteNumber}`);
    updateEnterpriseState((prev) => ({
      ...prev,
      notifications: [
        {
          id: `notif_qt_${Date.now()}`,
          category: 'orders',
          title: `Quotation #${quoteNumber} Created`,
          body: `${totalUnits} SKU(s) submitted for commercial quote pricing & approval.`,
          read: false,
          href: '/orders',
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));
    setDrawerNotice(`Quote request #${quoteNumber} created and saved.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-slate-900/50" onClick={() => setCartOpen(false)} />
      <aside className="relative w-full max-w-lg bg-white h-full shadow-2xl flex flex-col z-10">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Enterprise Cart ({totalUnits})
            </h2>
            <p className="text-[11px] text-slate-500 font-mono-tabular">
              Synced cross-device · Currency: {currencyCode}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close cart drawer"
            onClick={() => setCartOpen(false)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Multiple Cart Types Bar */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto">
          {CART_CHANNEL_LABELS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setCartChannelType(ch.id)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                enterpriseState.cartType === ch.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {drawerNotice && (
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium">
              {drawerNotice}
            </div>
          )}

          {cart.length === 0 ? (
            <div className="py-10 text-center space-y-4">
              <p className="text-sm text-slate-500">Your active cart is currently empty.</p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/search');
                }}
                className="min-h-[44px] px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
              >
                Browse Marketplace Catalog
              </button>
            </div>
          ) : (
            <>
              {/* Delivery Progress & Abandoned Cart Recovery Banner */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="text-xs font-medium text-slate-800">
                  {cartSubtotal >= freeThreshold
                    ? 'Free commercial freight & standard delivery unlocked.'
                    : `Add ${formatPrice(freeThreshold - cartSubtotal)} more to unlock free delivery.`}
                </div>
                {wholesaleRate > 0 && (
                  <div className="text-[11px] font-semibold text-teal-700 font-mono-tabular">
                    Volume & Account Tier Discount Applied: {Math.round(wholesaleRate * 100)}% (-
                    {formatPrice(wholesaleDiscount)})
                  </div>
                )}
                {totalUnits >= 1 && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                      Price & stock lock active across devices
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        navigate('/checkout');
                      }}
                      className="text-blue-600 font-semibold hover:underline"
                    >
                      Fast Checkout
                    </button>
                  </div>
                )}
              </div>

              {/* Cart Utility Toolbar */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveBundle}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save Cart</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateCart}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareCart()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintCart}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRequestQuoteFromCart()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900 text-white rounded-md text-[11px] font-semibold hover:bg-blue-600 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Request Quote</span>
                </button>
              </div>

              {/* Cart Items */}
              <div className="divide-y divide-slate-100">
                {cart.map((item) => {
                  const unit =
                    typeof item.salePrice === 'number' &&
                    item.salePrice > 0 &&
                    item.salePrice < item.price
                      ? item.salePrice
                      : item.price;
                  return (
                    <div
                      key={`${item.productId}::${item.variantId || ''}`}
                      className="py-4 flex gap-3.5"
                    >
                      <div className="w-16 h-16 bg-slate-50 border border-slate-200 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                        <ProductImage
                          sources={[item.mainImage]}
                          alt={item.productName}
                          iconSize="xs"
                          showUnavailableLabel={false}
                          className="w-full h-full object-contain p-1"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCartOpen(false);
                            navigate(`/product/${item.slug}`);
                          }}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-600 text-left line-clamp-1"
                        >
                          {item.productName}
                        </button>
                        <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                          {item.sku} · {unit > 0 ? formatPrice(unit) : 'Quote Item'}
                        </div>
                        {item.variantLabel && (
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {item.variantLabel}
                          </div>
                        )}
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center border border-slate-200 rounded-md">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() =>
                                updateCartQty(item.productId, item.quantity - 1, item.variantId)
                              }
                              className="p-1.5 text-slate-600 hover:bg-slate-50"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2.5 text-xs font-mono-tabular">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() =>
                                updateCartQty(item.productId, item.quantity + 1, item.variantId)
                              }
                              className="p-1.5 text-slate-600 hover:bg-slate-50"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Save for later"
                              onClick={() => {
                                moveCartItemToSavedForLater(item);
                                setDrawerNotice(`Saved "${item.productName}" for later.`);
                              }}
                              className="px-2 py-1 text-[11px] text-slate-600 hover:text-blue-600"
                            >
                              Save later
                            </button>
                            <button
                              type="button"
                              title="Move to wishlist"
                              onClick={() => {
                                void toggleWishlist(item.productId);
                                removeFromCart(item.productId, item.variantId);
                              }}
                              className="p-1 text-slate-400 hover:text-red-500"
                            >
                              <Heart className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Compare product"
                              onClick={() => void toggleCompare(item.productId)}
                              className="p-1 text-slate-400 hover:text-blue-600"
                            >
                              <GitCompare className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.productId, item.variantId)}
                              aria-label="Remove item"
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon Box */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Promo Code</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    placeholder="Enter coupon code"
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg uppercase font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={applyCoupon}
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                  >
                    Apply
                  </button>
                </div>
                {couponError && <p className="text-xs text-red-600">{couponError}</p>}
              </div>
            </>
          )}

          {/* Saved For Later List */}
          {enterpriseState.savedForLater.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Saved For Later ({enterpriseState.savedForLater.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    replaceCartItems([...cart, ...enterpriseState.savedForLater]);
                    updateEnterpriseState((prev) => ({ ...prev, savedForLater: [] }));
                  }}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Move all to cart
                </button>
              </div>
              <div className="space-y-2">
                {enterpriseState.savedForLater.map((saved) => (
                  <div
                    key={`saved_${saved.productId}`}
                    className="p-2.5 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">
                        {saved.productName}
                      </div>
                      <div className="text-slate-500 font-mono-tabular">
                        {saved.sku} · {saved.price > 0 ? formatPrice(saved.price) : 'Quote'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => restoreSavedForLaterItem(saved)}
                      className="px-2.5 py-1.5 bg-slate-900 text-white text-[11px] font-semibold rounded-md shrink-0"
                    >
                      Move to Cart
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Summary & Primary Checkout Action */}
        {cart.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono-tabular text-slate-900">
                  {formatPrice(cartSubtotal)}
                </span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-teal-700">
                  <span>Discounts</span>
                  <span className="font-mono-tabular">-{formatPrice(totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Estimated Shipping</span>
                <span className="font-mono-tabular text-slate-900">
                  {shipping === 0 ? 'Free' : formatPrice(shipping)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Estimated Tax (8%)</span>
                <span className="font-mono-tabular text-slate-900">{formatPrice(tax)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="font-mono-tabular">{formatPrice(grandTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                trackEcommerceEvent('begin_checkout', { value: grandTotal, currency: currencyCode });
                setCartOpen(false);
                navigate('/checkout');
              }}
              className="w-full min-h-[48px] py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
            >
              Proceed to One-Page Checkout
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
