import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Printer,
  RefreshCcw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { uploadToStorage } from '../firebase';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { CustomerOperatingCentre } from '../components/account/CustomerOperatingCentre';
import { updateSeoMeta } from '../lib/analytics';
import { formatCurrency, getEffectivePrice } from '../lib/catalogUtils';
import {
  ORDER_LIFECYCLE_STAGES,
  openPrintableDocument,
  type NamedWishlist,
  type ReturnRequestRecord,
} from '../lib/enterpriseStore';
import { getUiText } from '../lib/i18n';

export function WishlistPage() {
  const {
    products,
    wishlistIds,
    enterpriseState,
    updateEnterpriseState,
    navigate,
  } = useStore();

  const [selectedListId, setSelectedListId] = useState(
    enterpriseState.wishlists[0]?.id || 'wl_primary'
  );
  const [newListName, setNewListName] = useState('');
  const [newListType, setNewListType] = useState<NamedWishlist['listType']>('wishlist');
  const [newListVis, setNewListVis] = useState<'private' | 'public'>('private');

  const activeList =
    enterpriseState.wishlists.find((w) => w.id === selectedListId) ||
    enterpriseState.wishlists[0];

  const items = useMemo(() => {
    const activeSet = new Set(
      activeList?.id === 'wl_primary'
        ? Array.from(new Set([...wishlistIds, ...(activeList?.productIds || [])]))
        : activeList?.productIds || []
    );
    return products.filter((p) => activeSet.has(p.productId));
  }, [products, wishlistIds, activeList]);

  useEffect(() => {
    updateSeoMeta({
      title: 'Wishlists & Procurement Lists',
      description: 'Manage multiple private, public, gift, event, and business procurement wishlists.',
      canonicalPath: '/wishlist',
    });
  }, []);

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const id = `wl_${Date.now()}`;
    updateEnterpriseState((prev) => ({
      ...prev,
      wishlists: [
        ...prev.wishlists,
        {
          id,
          name: newListName.trim(),
          visibility: newListVis,
          listType: newListType,
          productIds: wishlistIds.slice(0, 10),
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setSelectedListId(id);
    setNewListName('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-6">
      <Breadcrumbs items={[{ label: 'Wishlists & Procurement Lists' }]} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Multi-List Wishlist Centre ({items.length})
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Organize Private, Public, Event, Gift, Family, and Business Procurement lists
          </p>
        </div>

        <form onSubmit={handleCreateList} className="flex flex-wrap items-center gap-2">
          <input
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="New List Name"
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
          <select
            value={newListType}
            onChange={(e) => setNewListType(e.target.value as NamedWishlist['listType'])}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="wishlist">Standard</option>
            <option value="business_procurement">Business Procurement</option>
            <option value="gift">Gift List</option>
            <option value="event">Event List</option>
            <option value="family">Family List</option>
          </select>
          <select
            value={newListVis}
            onChange={(e) => setNewListVis(e.target.value as 'private' | 'public')}
            className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="private">Private</option>
            <option value="public">Public</option>
          </select>
          <button
            type="submit"
            className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create List</span>
          </button>
        </form>
      </div>

      {/* Switcher */}
      <div className="flex flex-wrap gap-2">
        {enterpriseState.wishlists.map((wl) => (
          <button
            key={wl.id}
            type="button"
            onClick={() => setSelectedListId(wl.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              activeList?.id === wl.id
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {wl.name} · {wl.listType.replace('_', ' ')} ({wl.visibility})
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">No products saved inside this list yet.</p>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {items.map((p) => (
            <ProductCard key={p.productId} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export function ComparePage() {
  const { language, products, compareIds, toggleCompare, addToCart, brandMap, navigate } = useStore();
  const t = getUiText(language);
  const items = useMemo(
    () => products.filter((p) => compareIds.includes(p.productId)),
    [products, compareIds]
  );

  const allSpecKeys = useMemo(() => {
    const keys = new Set<string>();
    items.forEach((p) => {
      Object.keys(p.attributes || {}).forEach((k) => keys.add(k));
      Object.keys(p.specifications || {}).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [items]);

  useEffect(() => {
    updateSeoMeta({
      title: 'Compare Products',
      description: 'Side-by-side product specification comparison.',
      canonicalPath: '/compare',
    });
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-6">
      <Breadcrumbs items={[{ label: 'Compare Products' }]} />
      <h1 className="font-display text-3xl font-bold text-slate-900">
        Product Comparison ({items.length})
      </h1>

      {items.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">
            Select up to 4 products from the catalog to compare specifications side by side.
          </p>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Browse Products
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="p-4 text-xs font-semibold text-slate-500 w-44">Specification</th>
                {items.map((p) => (
                  <th key={p.productId} className="p-4 min-w-[220px] align-top">
                    <div className="space-y-2">
                      {p.mainImage && (
                        <img
                          src={p.mainImage}
                          alt={p.productName}
                          referrerPolicy="no-referrer"
                          className="h-24 w-auto object-contain"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${p.slug}`)}
                        className="font-semibold text-slate-900 hover:text-blue-600 text-left block"
                      >
                        {p.productName}
                      </button>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => addToCart(p, 1)}
                          className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-md"
                        >
                          Add to Cart
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(p.productId)}
                          className="px-2.5 py-1.5 border border-slate-200 text-xs text-slate-600 rounded-md"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-4 font-medium text-slate-500">Price</td>
                {items.map((p) => (
                  <td key={p.productId} className="p-4 font-bold font-mono-tabular text-slate-900">
                    {getEffectivePrice(p) > 0
                      ? formatCurrency(getEffectivePrice(p), p.currency || 'EUR')
                      : t.quoteAvailable}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-slate-500">SKU</td>
                {items.map((p) => (
                  <td key={p.productId} className="p-4 font-mono-tabular text-slate-700">
                    {p.sku}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-slate-500">Brand</td>
                {items.map((p) => (
                  <td key={p.productId} className="p-4 text-slate-700">
                    {(p.brandId && brandMap.get(p.brandId)?.brandName) || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-slate-500">Stock</td>
                {items.map((p) => (
                  <td key={p.productId} className="p-4 font-mono-tabular text-slate-700">
                    {p.stockQuantity} ({p.stockStatus.replace('_', ' ')})
                  </td>
                ))}
              </tr>
              {allSpecKeys.map((key) => (
                <tr key={key}>
                  <td className="p-4 font-medium text-slate-500 capitalize">{key}</td>
                  {items.map((p) => (
                    <td key={p.productId} className="p-4 text-slate-700">
                      {p.attributes?.[key] || p.specifications?.[key] || '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function OrdersPage() {
  const {
    user,
    signIn,
    products,
    customerOrders,
    customerQuotes,
    customerInvoices,
    orderExtensions,
    enterpriseState,
    updateEnterpriseState,
    replaceCartItems,
    formatPrice,
    navigate,
  } = useStore();

  const [returnTargetOrder, setReturnTargetOrder] = useState<string | null>(null);
  const [returnSku, setReturnSku] = useState('');
  const [returnType, setReturnType] = useState<ReturnRequestRecord['requestType']>('refund');
  const [returnRefundMethod, setReturnRefundMethod] =
    useState<ReturnRequestRecord['refundMethod']>('store_credit');
  const [returnReason, setReturnReason] = useState('');
  const [returnEvidenceUrl, setReturnEvidenceUrl] = useState('');
  const [orderNotice, setOrderNotice] = useState('');

  useEffect(() => {
    updateSeoMeta({
      title: 'Order Centre, Tracking, Returns & Invoices',
      description: 'Track orders, download invoices & warranties, submit returns with photos, and repeat orders.',
      canonicalPath: '/orders',
    });
  }, []);

  const handleRepeatOrder = (orderNumber: string) => {
    const ord = customerOrders.find((o) => o.orderNumber === orderNumber);
    if (!ord) return;
    const pMap = new Map(products.map((p) => [p.productId, p]));
    replaceCartItems(
      ord.items.map((item) => {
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
          currency: live?.currency || 'EUR',
          quantity: item.quantity,
        };
      })
    );
    navigate('/checkout');
  };

  const handleSubmitReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTargetOrder || !returnReason.trim()) return;
    const rmaId = `RMA-${Date.now().toString().slice(-6)}`;
    const record: ReturnRequestRecord = {
      id: rmaId,
      orderNumber: returnTargetOrder,
      itemSku: returnSku || 'FULL-ORDER',
      itemName: returnSku || `Order #${returnTargetOrder}`,
      requestType: returnType,
      reason: returnReason.trim(),
      evidenceUrls: returnEvidenceUrl ? [returnEvidenceUrl] : [],
      status: 'label_issued',
      refundMethod: returnRefundMethod,
      trackingLabelCode: `RET-LBL-${rmaId.slice(-4)}`,
      createdAt: new Date().toISOString(),
    };
    updateEnterpriseState((prev) => ({
      ...prev,
      returns: [record, ...prev.returns],
      notifications: [
        {
          id: `notif_ret_${Date.now()}`,
          category: 'returns',
          title: `Return Label Issued (${rmaId})`,
          body: `Your ${returnType} request for Order #${returnTargetOrder} has an active return label.`,
          read: false,
          href: '/orders',
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));
    setOrderNotice(`Return ${rmaId} registered and printable return label generated.`);
    setReturnTargetOrder(null);
    setReturnReason('');
    setReturnEvidenceUrl('');
  };

  if (!user && Object.keys(orderExtensions).length === 0) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-12">
        <div className="max-w-md mx-auto border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Sign in to view your Order Centre</h1>
          <p className="text-sm text-slate-600">
            Access live order lifecycle tracking, warranty certificates, return labels, and invoices.
          </p>
          <button
            type="button"
            onClick={() => void signIn()}
            className="px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg"
          >
            Sign In with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-10">
      <Breadcrumbs items={[{ label: 'Order & Returns Centre' }]} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Enterprise Order & Returns Centre
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track live fulfilment stages, download tax invoices & warranties, or request automated returns
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/account')}
          className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          Customer Operating Centre
        </button>
      </div>

      {orderNotice && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium rounded-xl">
          {orderNotice}
        </div>
      )}

      {customerOrders.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
          No active orders recorded yet. Place an order via One-Page Checkout to see live lifecycle tracking here.
        </div>
      ) : (
        <div className="space-y-5">
          {customerOrders.map((ord) => {
            const ext = orderExtensions[ord.orderNumber];
            const activeStageId = ext?.lifecycleStage || (ord.orderStatus as string);
            const activeStageIdx = Math.max(
              0,
              ORDER_LIFECYCLE_STAGES.findIndex((s) => s.id === activeStageId)
            );
            const customerEmailText = ext?.customerEmail || user?.email || 'Buyer';

            const printDoc = (title: string, prefix: string) =>
              openPrintableDocument({
                docTitle: title,
                docNumber: `${prefix}-${ord.orderNumber}`,
                customerName: ext?.customerName || user?.displayName || 'Customer',
                customerEmail: customerEmailText,
                shippingAddressText: `${ord.shippingAddress?.line1 || ''}, ${
                  ord.shippingAddress?.city || ''
                }, ${ord.shippingAddress?.country || ''}`,
                items: ord.items.map((item) => ({
                  sku: item.sku,
                  productName: item.productName,
                  quantity: item.quantity,
                  priceFormatted: formatPrice(item.price),
                  lineTotalFormatted: formatPrice(item.lineTotal),
                })),
                subtotalFormatted: formatPrice(ord.subtotal),
                discountFormatted: formatPrice(ord.discount),
                shippingFormatted: formatPrice(ord.shipping),
                taxFormatted: formatPrice(ord.tax),
                totalFormatted: formatPrice(ord.grandTotal),
                notes: ext
                  ? `Gateway: ${ext.paymentGateway} · Warehouse: ${ext.warehouseAllocation}`
                  : undefined,
              });

            return (
              <div
                key={ord.orderNumber}
                className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 bg-white"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="text-base font-bold font-mono-tabular text-slate-900">
                      Order #{ord.orderNumber}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Stage: <span className="font-semibold text-blue-600 uppercase">{activeStageId.replace(/_/g, ' ')}</span> ·
                      Payment: <span className="font-semibold text-slate-800">{ord.paymentStatus}</span>
                      {ext?.warehouseAllocation ? ` · Hub: ${ext.warehouseAllocation}` : ''}
                    </div>
                  </div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900">
                    {formatPrice(ord.grandTotal)}
                  </div>
                </div>

                {/* Live Fulfilment Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5">
                  {ORDER_LIFECYCLE_STAGES.map((stage, idx) => {
                    const reached = idx <= activeStageIdx;
                    return (
                      <div
                        key={stage.id}
                        className={`p-2 rounded-lg border text-[10px] leading-tight ${
                          reached
                            ? 'bg-teal-50 border-teal-200 text-teal-900 font-semibold'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-0.5">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>{idx + 1}</span>
                        </div>
                        <div>{stage.label}</div>
                      </div>
                    );
                  })}
                </div>

                {/* Items */}
                <div className="space-y-1.5 text-xs text-slate-600 bg-slate-50 rounded-xl p-3.5">
                  {ord.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span>
                        {item.quantity}x {item.productName} ({item.sku})
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {formatPrice(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => printDoc('TAX INVOICE', 'INV')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Invoice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => printDoc('PAYMENT RECEIPT', 'RCP')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => printDoc('WARRANTY & COMPLIANCE CERTIFICATE', 'WAR')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Warranty</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => printDoc('ORDER PACKING SLIP', 'PCK')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Docs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRepeatOrder(ord.orderNumber)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" />
                    <span>Repeat Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnTargetOrder(ord.orderNumber);
                      setReturnSku(ord.items[0]?.sku || '');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-amber-300 bg-amber-50 text-amber-900 rounded-lg text-xs font-semibold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Return / Refund</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        `Order #${ord.orderNumber} (${formatPrice(ord.grandTotal)})`
                      );
                      setOrderNotice(`Purchase summary for #${ord.orderNumber} copied.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Purchase</span>
                  </button>
                </div>

                {/* Inline Return Submission Form */}
                {returnTargetOrder === ord.orderNumber && (
                  <form
                    onSubmit={handleSubmitReturn}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                  >
                    <div className="text-sm font-bold text-slate-900">
                      Request Return / Refund / Exchange for #{ord.orderNumber}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <select
                        value={returnType}
                        onChange={(e) =>
                          setReturnType(e.target.value as ReturnRequestRecord['requestType'])
                        }
                        className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="refund">Request Refund</option>
                        <option value="replacement">Request Replacement</option>
                        <option value="exchange">Request Exchange</option>
                      </select>
                      <select
                        value={returnRefundMethod}
                        onChange={(e) =>
                          setReturnRefundMethod(
                            e.target.value as ReturnRequestRecord['refundMethod']
                          )
                        }
                        className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="store_credit">Refund via Store Credit (Instant)</option>
                        <option value="original_payment">Refund to Original Payment</option>
                        <option value="gift_card">Refund via Gift Card Voucher</option>
                      </select>
                      <label className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer inline-flex items-center gap-2">
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        <span>{returnEvidenceUrl ? 'Photo Attached' : 'Upload Photo Proof'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              setReturnEvidenceUrl(
                                await uploadToStorage('customers', f, user?.uid || 'guest')
                              );
                            } catch {
                              setReturnEvidenceUrl(URL.createObjectURL(f));
                            }
                          }}
                        />
                      </label>
                    </div>
                    <textarea
                      required
                      rows={2}
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      placeholder="Describe reason or damaged parcel note..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                      >
                        Submit & Issue Return Label
                      </button>
                      <button
                        type="button"
                        onClick={() => setReturnTargetOrder(null)}
                        className="px-4 py-2 border border-slate-200 bg-white text-xs rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Active Returns History */}
      {enterpriseState.returns.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            Active Return & RMA Requests ({enterpriseState.returns.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {enterpriseState.returns.map((r) => (
              <div key={r.id} className="border border-slate-200 rounded-xl p-4 space-y-2 bg-white">
                <div className="flex justify-between text-sm font-bold">
                  <span className="font-mono-tabular">
                    {r.id} · Order #{r.orderNumber}
                  </span>
                  <span className="text-xs uppercase text-blue-600">{r.status.replace('_', ' ')}</span>
                </div>
                <div className="text-xs text-slate-600">
                  Type: {r.requestType} · Settlement: {r.refundMethod.replace('_', ' ')}
                </div>
                <div className="text-xs text-slate-500">Reason: {r.reason}</div>
                <button
                  type="button"
                  onClick={() =>
                    openPrintableDocument({
                      docTitle: 'AUTHORIZED RETURN SHIPPING LABEL',
                      docNumber: r.trackingLabelCode,
                      customerName: user?.displayName || 'Customer',
                      customerEmail: user?.email || '',
                      shippingAddressText: 'SuppliesForSales Returns Processing Dock, Bay 4',
                      items: [
                        {
                          sku: r.itemSku,
                          productName: `${r.itemName} (${r.requestType})`,
                          quantity: 1,
                          priceFormatted: 'RMA',
                          lineTotalFormatted: r.id,
                        },
                      ],
                      subtotalFormatted: 'N/A',
                      discountFormatted: 'N/A',
                      shippingFormatted: 'Prepaid RMA',
                      taxFormatted: 'N/A',
                      totalFormatted: r.trackingLabelCode,
                      notes: `Reason: ${r.reason}`,
                    })
                  }
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Download Return Shipping Label ({r.trackingLabelCode})
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {customerQuotes.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Quotations</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customerQuotes.map((q) => (
              <div key={q.quoteNumber} className="border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="flex justify-between text-sm font-bold">
                  <span className="font-mono-tabular">{q.quoteNumber}</span>
                  <span className="font-mono-tabular">{formatCurrency(q.total)}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Status: {q.status} · Valid until: {q.validUntil}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {customerInvoices.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Invoices</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customerInvoices.map((inv) => (
              <div key={inv.invoiceNumber} className="border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="flex justify-between text-sm font-bold">
                  <span className="font-mono-tabular">{inv.invoiceNumber}</span>
                  <span className="font-mono-tabular">{formatCurrency(inv.total)}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Status: {inv.status} · Due: {inv.dueDate}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function AccountPage() {
  useEffect(() => {
    updateSeoMeta({
      title: 'Customer Operating Centre',
      description:
        'Complete customer account operating centre: loyalty rewards, saved carts, multiple addresses, tokenised wallets, messaging desk, and security.',
      canonicalPath: '/account',
    });
  }, []);

  return <CustomerOperatingCentre />;
}
