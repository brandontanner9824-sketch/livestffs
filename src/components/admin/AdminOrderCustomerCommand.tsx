import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { db } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  appendImmutableAuditLog,
  type AdminCommandState,
  type DropshipDispatchRecord,
} from '../../lib/adminCommandStore';
import {
  DEFAULT_ROLE_PERMISSIONS,
  loadAdminCustomerDirectory,
  openPrintableDocument,
  ORDER_LIFECYCLE_STAGES,
  upsertAdminCustomerSummary,
  type AdminManagedCustomerSummary,
  type CustomerAccountType,
  type ExtendedOrderStage,
} from '../../lib/enterpriseStore';
import type { Invoice, Order, Product, Quotation, Supplier, Warehouse } from '../../types/ecommerce';

interface AdminOrderCustomerCommandProps {
  mode: 'orders' | 'customers' | 'logistics';
  allOrders: Order[];
  allQuotes: Quotation[];
  allInvoices: Invoice[];
  allProducts: Product[];
  allWarehouses: Warehouse[];
  allSuppliers: Supplier[];
  cmdState: AdminCommandState;
  updateCmdState: (updater: (prev: AdminCommandState) => AdminCommandState) => void;
  onNotice: (msg: string) => void;
}

export function AdminOrderCustomerCommand({
  mode,
  allOrders,
  allQuotes,
  allInvoices,
  allProducts,
  allWarehouses,
  allSuppliers,
  cmdState,
  updateCmdState,
  onNotice,
}: AdminOrderCustomerCommandProps) {
  const { user, formatPrice, orderExtensions, upsertOrderExtension, hasPermission, products: storeProducts } =
    useStore();

  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'processing' | 'completed' | 'fraud' | 'refunds'>('all');
  const [customerSegment, setCustomerSegment] = useState<'all' | 'business' | 'wholesale' | 'vip' | 'suspended'>('all');

  // Manual Order Creation Form
  const [manProdId, setManProdId] = useState('');
  const [manQty, setManQty] = useState('1');
  const [manBuyerEmail, setManBuyerEmail] = useState('');

  // Dropship Order dispatch form
  const [dropOrderNo, setDropOrderNo] = useState('');
  const [dropSupId, setDropSupId] = useState('');
  const [dropCarrier, setDropCarrier] = useState('DHL Commercial');
  const [dropTrack, setDropTrack] = useState('');

  // Customer Directory
  const [customerDir, setCustomerDir] = useState<AdminManagedCustomerSummary[]>(() =>
    loadAdminCustomerDirectory()
  );
  const [roleMatrix, setRoleMatrix] = useState<Record<CustomerAccountType, string[]>>(
    DEFAULT_ROLE_PERMISSIONS
  );
  const [selectedRoleEdit, setSelectedRoleEdit] = useState<CustomerAccountType>('business');
  const [newPermInput, setNewPermInput] = useState('');

  const catalogPool = allProducts.length > 0 ? allProducts : storeProducts;

  const combinedOrders = useMemo(() => {
    const map = new Map<string, Order>();
    allOrders.forEach((o) => map.set(o.orderNumber, o));
    Object.values(orderExtensions).forEach((ext) => {
      if (!map.has(ext.orderNumber)) {
        map.set(ext.orderNumber, {
          orderNumber: ext.orderNumber,
          customerId: ext.customerEmail || 'guest_session',
          items: [],
          subtotal: 0,
          discount: 0,
          shipping: 0,
          tax: 0,
          grandTotal: 0,
          currency: 'EUR',
          paymentMethod: ext.paymentGateway,
          paymentStatus: 'pending',
          orderStatus: 'pending',
        });
      }
    });
    return Array.from(map.values()).filter((ord) => {
      const ext = orderExtensions[ord.orderNumber];
      if (orderFilter === 'pending') return ord.orderStatus === 'pending';
      if (orderFilter === 'processing') return ord.orderStatus === 'processing';
      if (orderFilter === 'completed') return ord.orderStatus === 'delivered' || ext?.lifecycleStage === 'completed';
      if (orderFilter === 'fraud') return ext?.fraudRiskLevel === 'high';
      if (orderFilter === 'refunds') return ord.paymentStatus === 'refunded' || ext?.refundStatus === 'requested';
      return true;
    });
  }, [allOrders, orderExtensions, orderFilter]);

  const customersDerived = useMemo(() => {
    const byId = new Map<string, AdminManagedCustomerSummary>();
    customerDir.forEach((c) => byId.set(c.uid, c));
    combinedOrders.forEach((o) => {
      const existing = byId.get(o.customerId);
      if (existing) {
        existing.ordersCount += 1;
        existing.totalSpendEur += o.grandTotal || 0;
      } else {
        byId.set(o.customerId, {
          uid: o.customerId,
          fullName: orderExtensions[o.orderNumber]?.customerName || o.customerId,
          email: orderExtensions[o.orderNumber]?.customerEmail || o.customerId,
          accountType: o.grandTotal > 5000 ? 'vip' : 'registered',
          loyaltyPoints: Math.round((o.grandTotal || 0) * 2),
          storeCreditEur: 0,
          status: 'active',
          ordersCount: 1,
          totalSpendEur: o.grandTotal || 0,
          updatedAt: new Date().toISOString(),
        });
      }
    });
    return Array.from(byId.values()).filter((c) => {
      if (customerSegment === 'all') return true;
      if (customerSegment === 'suspended') return c.status === 'suspended';
      return c.accountType === customerSegment;
    });
  }, [customerDir, combinedOrders, orderExtensions, customerSegment]);

  const handleStageUpdate = async (ord: Order, newStage: ExtendedOrderStage) => {
    const mappedCanonical: Order['orderStatus'] =
      newStage === 'completed' || newStage === 'delivered'
        ? 'delivered'
        : newStage === 'cancelled' || newStage === 'refunded' || newStage === 'returned'
        ? 'cancelled'
        : newStage === 'in_transit' || newStage === 'out_for_delivery' || newStage === 'collected_by_courier'
        ? 'shipped'
        : newStage === 'processing' || newStage === 'packed' || newStage === 'ready_for_dispatch'
        ? 'processing'
        : 'pending';

    if (ord.orderId && user?.emailVerified) {
      await updateDoc(doc(db, 'orders', ord.orderId), {
        orderStatus: mappedCanonical,
        updatedAt: serverTimestamp(),
      });
    }

    const prev = orderExtensions[ord.orderNumber] || {
      orderNumber: ord.orderNumber,
      lifecycleStage: 'processing',
      paymentGateway: 'stripe',
      shippingMethod: 'flat_rate',
      warehouseAllocation: 'Main Fulfilment Hub',
      splitShipments: [],
      fraudRiskScore: 10,
      fraudRiskLevel: 'low',
      fraudFlags: [],
      pickedVerified: false,
      packedVerified: false,
      barcodeVerifiedCount: 0,
      timeline: [],
    };

    upsertOrderExtension({
      ...prev,
      lifecycleStage: newStage,
      timeline: [
        ...prev.timeline,
        {
          stage: newStage.replace(/_/g, ' ').toUpperCase(),
          note: `Updated by ${user?.email || 'Admin'}`,
          timestamp: new Date().toISOString(),
        },
      ],
    });

    appendImmutableAuditLog({
      actorName: user?.email || 'Admin',
      actorRole: 'administrator',
      action: 'ORDER_STAGE_UPDATE',
      target: ord.orderNumber,
      beforeValue: prev.lifecycleStage,
      afterValue: newStage,
    });
    onNotice(`Order #${ord.orderNumber} transitioned to ${newStage.replace(/_/g, ' ')}.`);
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = catalogPool.find((item) => item.productId === manProdId);
    if (!p || !user?.emailVerified) return;
    const qty = Math.max(1, Number(manQty) || 1);
    const unit = p.salePrice && p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price;
    const sub = Number((unit * qty).toFixed(2));
    const tax = Number((sub * 0.08).toFixed(2));
    const total = Number((sub + tax).toFixed(2));
    const orderNumber = `MAN-${Date.now().toString().slice(-6)}`;
    const orderId = `ord_man_${Date.now()}`;

    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderId), {
      orderNumber,
      customerId: user.uid,
      items: [
        {
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          quantity: qty,
          price: unit,
          lineTotal: sub,
        },
      ],
      subtotal: sub,
      discount: 0,
      shipping: 0,
      tax,
      grandTotal: total,
      currency: 'EUR',
      paymentMethod: 'manual_invoice',
      paymentStatus: 'pending',
      orderStatus: 'processing',
      notes: `Manual Phone/PO Order for ${manBuyerEmail || user.email}`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    upsertOrderExtension({
      orderNumber,
      lifecycleStage: 'processing',
      paymentGateway: 'eft',
      shippingMethod: 'flat_rate',
      warehouseAllocation: allWarehouses[0]?.warehouseName || 'Main Hub',
      splitShipments: [],
      fraudRiskScore: 5,
      fraudRiskLevel: 'low',
      fraudFlags: ['Manual admin created order'],
      pickedVerified: false,
      packedVerified: false,
      barcodeVerifiedCount: 0,
      customerEmail: manBuyerEmail.trim() || user.email || '',
      timeline: [
        { stage: 'Manual Order Created', note: 'Admin Desk', timestamp: new Date().toISOString() },
      ],
    });
    onNotice(`Created manual commercial order #${orderNumber}.`);
    setManBuyerEmail('');
  };

  if (mode === 'orders') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All Orders (${combinedOrders.length})` },
                { id: 'pending', label: 'Pending' },
                { id: 'processing', label: 'Processing' },
                { id: 'completed', label: 'Completed' },
                { id: 'fraud', label: 'Fraud Review Queue' },
                { id: 'refunds', label: 'Returns & Refunds' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  orderFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Manual Commercial Order Quick Builder */}
        <form
          onSubmit={handleCreateManualOrder}
          className="bg-slate-50 border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Create Manual Order / Phone PO SKU
            </label>
            <select
              required
              value={manProdId}
              onChange={(e) => setManProdId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select Product...</option>
              {catalogPool.slice(0, 80).map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.sku} — {p.productName}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Quantity</label>
            <input
              type="number"
              min={1}
              value={manQty}
              onChange={(e) => setManQty(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Buyer Email</label>
            <input
              value={manBuyerEmail}
              onChange={(e) => setManBuyerEmail(e.target.value)}
              placeholder="buyer@company.com"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full px-3 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
            >
              Create Order
            </button>
          </div>
        </form>

        {/* Order Fulfilment Stack */}
        <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
          {combinedOrders.map((ord) => {
            const ext = orderExtensions[ord.orderNumber];
            const stage = ext?.lifecycleStage || (ord.orderStatus as ExtendedOrderStage);
            return (
              <div key={ord.orderNumber} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono-tabular text-slate-900">
                        #{ord.orderNumber} · {formatPrice(ord.grandTotal)}
                      </span>
                      {ext && (
                        <span
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                            ext.fraudRiskLevel === 'high' ? 'text-red-600' : 'text-teal-700'
                          }`}
                        >
                          {ext.fraudRiskLevel === 'high' ? (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          )}
                          Risk {ext.fraudRiskScore}/100
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Buyer: {ext?.customerEmail || ord.customerId} · Hub: {ext?.warehouseAllocation || 'Main Hub'} ·
                      Payment: {ord.paymentMethod} ({ord.paymentStatus})
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={stage}
                      onChange={(e) => void handleStageUpdate(ord, e.target.value as ExtendedOrderStage)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {ORDER_LIFECYCLE_STAGES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                      <option value="cancelled">Cancelled</option>
                      <option value="refunded">Refunded</option>
                      <option value="returned">Returned</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        const prev = ext || {
                          orderNumber: ord.orderNumber,
                          lifecycleStage: 'packed',
                          paymentGateway: 'stripe',
                          shippingMethod: 'flat_rate',
                          warehouseAllocation: 'Main Hub',
                          splitShipments: [],
                          fraudRiskScore: 10,
                          fraudRiskLevel: 'low',
                          fraudFlags: [],
                          pickedVerified: false,
                          packedVerified: false,
                          barcodeVerifiedCount: 0,
                          timeline: [],
                        };
                        upsertOrderExtension({
                          ...prev,
                          pickedVerified: true,
                          barcodeVerifiedCount: prev.barcodeVerifiedCount + 1,
                        });
                        onNotice(`Barcode scan verified for #${ord.orderNumber}.`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Verify Scan ({ext?.barcodeVerifiedCount || 0})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        openPrintableDocument({
                          docTitle: 'WAREHOUSE PICK LIST & SHIPPING LABEL',
                          docNumber: `LBL-${ord.orderNumber}`,
                          customerName: ext?.customerName || ord.customerId,
                          customerEmail: ext?.customerEmail || '',
                          shippingAddressText: ord.shippingAddress?.line1 || 'Commercial Dispatch',
                          items: ord.items.map((it) => ({
                            sku: it.sku,
                            productName: it.productName,
                            quantity: it.quantity,
                            priceFormatted: formatPrice(it.price),
                            lineTotalFormatted: formatPrice(it.lineTotal),
                          })),
                          subtotalFormatted: formatPrice(ord.subtotal),
                          discountFormatted: formatPrice(ord.discount),
                          shippingFormatted: formatPrice(ord.shipping),
                          taxFormatted: formatPrice(ord.tax),
                          totalFormatted: formatPrice(ord.grandTotal),
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Pick / Label</span>
                    </button>

                    {hasPermission('invoices:write') && ord.orderId && (
                      <button
                        type="button"
                        onClick={async () => {
                          const invId = `inv_${Date.now()}`;
                          await setDoc(doc(db, 'invoices', invId), {
                            invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
                            orderId: ord.orderId,
                            customerId: ord.customerId,
                            subtotal: ord.subtotal,
                            tax: ord.tax,
                            total: ord.grandTotal,
                            status: 'unpaid',
                            dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                            createdAt: serverTimestamp(),
                          });
                          onNotice(`Invoice created for Order #${ord.orderNumber}.`);
                        }}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                      >
                        Issue Invoice
                      </button>
                    )}

                    {ord.orderId && ord.paymentStatus !== 'refunded' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'orders', ord.orderId!), {
                            paymentStatus: 'refunded',
                            updatedAt: serverTimestamp(),
                          });
                          onNotice(`Processed refund on #${ord.orderNumber}.`);
                        }}
                        className="px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg text-xs font-semibold"
                      >
                        Issue Refund
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quotations & Invoices Snapshot */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border border-slate-200 rounded-xl p-4 space-y-2 bg-white">
            <h3 className="text-sm font-bold">Quotations ({allQuotes.length})</h3>
            {allQuotes.map((q) => (
              <div key={q.quotationId} className="text-xs flex justify-between py-1 border-b border-slate-100">
                <span className="font-mono-tabular">{q.quoteNumber}</span>
                <span>{q.status} · {formatPrice(q.total)}</span>
              </div>
            ))}
          </div>
          <div className="border border-slate-200 rounded-xl p-4 space-y-2 bg-white">
            <h3 className="text-sm font-bold">Invoices ({allInvoices.length})</h3>
            {allInvoices.map((inv) => (
              <div key={inv.invoiceId} className="text-xs flex justify-between py-1 border-b border-slate-100">
                <span className="font-mono-tabular">{inv.invoiceNumber}</span>
                <span>{inv.status} · {formatPrice(inv.total)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'logistics') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="text-xs text-slate-500">Orders Ready to Ship</div>
            <div className="text-xl font-bold font-mono-tabular mt-1">
              {combinedOrders.filter((o) => o.orderStatus === 'processing').length}
            </div>
          </div>
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="text-xs text-slate-500">Orders In Transit</div>
            <div className="text-xl font-bold font-mono-tabular mt-1">
              {combinedOrders.filter((o) => o.orderStatus === 'shipped').length}
            </div>
          </div>
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="text-xs text-slate-500">Dropship Dispatches</div>
            <div className="text-xl font-bold font-mono-tabular mt-1">{cmdState.dropshipOrders.length}</div>
          </div>
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="text-xs text-slate-500">Delivery Success SLA</div>
            <div className="text-xl font-bold font-mono-tabular text-teal-700 mt-1">98.4%</div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!dropOrderNo.trim() || !dropTrack.trim()) return;
            const sup = allSuppliers.find((s) => s.supplierId === dropSupId);
            const rec: DropshipDispatchRecord = {
              id: `drp_${Date.now()}`,
              orderNumber: dropOrderNo.trim(),
              supplierId: dropSupId || 'sup_direct',
              supplierName: sup?.supplierName || 'Direct Partner Supplier',
              sku: catalogPool[0]?.sku || 'SKU-DIRECT',
              quantity: 1,
              carrier: dropCarrier,
              trackingNumber: dropTrack.trim(),
              status: 'dispatched',
              createdAt: new Date().toISOString(),
            };
            updateCmdState((prev) => ({
              ...prev,
              dropshipOrders: [rec, ...prev.dropshipOrders],
            }));
            setDropOrderNo('');
            setDropTrack('');
            onNotice(`Dropship dispatch tracking ${rec.trackingNumber} assigned.`);
          }}
          className="border border-slate-200 rounded-2xl p-5 bg-slate-50 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Order Number</label>
            <input
              required
              value={dropOrderNo}
              onChange={(e) => setDropOrderNo(e.target.value)}
              placeholder="SFS-123456"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Dropship Supplier</label>
            <select
              value={dropSupId}
              onChange={(e) => setDropSupId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Direct Partner</option>
              {allSuppliers.map((s) => (
                <option key={s.supplierId} value={s.supplierId}>
                  {s.supplierName}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Courier</label>
            <input
              value={dropCarrier}
              onChange={(e) => setDropCarrier(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tracking #</label>
            <input
              required
              value={dropTrack}
              onChange={(e) => setDropTrack(e.target.value)}
              placeholder="TRK-9988"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Assign Dropship
            </button>
          </div>
        </form>

        <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
          {cmdState.dropshipOrders.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No dropship dispatches logged yet. Assign external supplier tracking numbers above.
            </div>
          ) : (
            cmdState.dropshipOrders.map((d) => (
              <div key={d.id} className="p-4 flex flex-wrap justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold font-mono-tabular text-slate-900">
                    Order #{d.orderNumber}
                  </span>{' '}
                  · Supplier: {d.supplierName}
                  <div className="text-slate-500 mt-0.5">
                    Carrier: {d.carrier} · Tracking: <span className="font-mono-tabular">{d.trackingNumber}</span>
                  </div>
                </div>
                <span className="font-semibold text-blue-600 uppercase">{d.status}</span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // CUSTOMER COMMAND CENTRE & GRANULAR PERMISSIONS MATRIX
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'business', 'wholesale', 'vip', 'suspended'] as const).map((seg) => (
          <button
            key={seg}
            type="button"
            onClick={() => setCustomerSegment(seg)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg capitalize ${
              customerSegment === seg
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {seg} Customers
          </button>
        ))}
      </div>

      <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
        {customersDerived.length === 0 ? (
          <div className="p-8 text-xs text-slate-500">
            No customer accounts match this segment yet. Orders placed via checkout register customers automatically.
          </div>
        ) : (
          customersDerived.map((cust) => (
            <div key={cust.uid} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {cust.fullName} · <span className="uppercase text-blue-600 text-xs">{cust.accountType}</span>
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  {cust.email} · {cust.ordersCount} Orders · CLV: {formatPrice(cust.totalSpendEur)} ·{' '}
                  {cust.loyaltyPoints} pts · Credit: {formatPrice(cust.storeCreditEur)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const updated: AdminManagedCustomerSummary = {
                      ...cust,
                      loyaltyPoints: cust.loyaltyPoints + 500,
                      storeCreditEur: Number((cust.storeCreditEur + 10).toFixed(2)),
                    };
                    upsertAdminCustomerSummary(updated);
                    setCustomerDir(loadAdminCustomerDirectory());
                    onNotice(`Granted +500 points & ${formatPrice(10)} store credit to ${cust.fullName}.`);
                  }}
                  className="px-3 py-1.5 bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold rounded-lg"
                >
                  Issue +500 pts / {formatPrice(10)} Credit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const updated: AdminManagedCustomerSummary = {
                      ...cust,
                      status: cust.status === 'active' ? 'suspended' : 'active',
                    };
                    upsertAdminCustomerSummary(updated);
                    setCustomerDir(loadAdminCustomerDirectory());
                    onNotice(`Account ${cust.fullName} is now ${updated.status}.`);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                    cust.status === 'active'
                      ? 'border border-red-200 text-red-700'
                      : 'bg-slate-900 text-white'
                  }`}
                >
                  {cust.status === 'active' ? 'Suspend Account' : 'Reactivate'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Configurable Role Permissions Matrix */}
      <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50 space-y-4">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" />
          <span>Configurable Customer & Partner Role Permissions Matrix</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <select
            value={selectedRoleEdit}
            onChange={(e) => setSelectedRoleEdit(e.target.value as CustomerAccountType)}
            className="md:col-span-4 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white uppercase font-semibold"
          >
            {Object.keys(roleMatrix).map((r) => (
              <option key={r} value={r}>
                {r.replace('_', ' ')}
              </option>
            ))}
          </select>
          <input
            value={newPermInput}
            onChange={(e) => setNewPermInput(e.target.value)}
            placeholder="Add permission key (e.g. wholesale:net60)"
            className="md:col-span-6 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
          />
          <button
            type="button"
            onClick={() => {
              if (!newPermInput.trim()) return;
              setRoleMatrix((prev) => ({
                ...prev,
                [selectedRoleEdit]: Array.from(
                  new Set([...(prev[selectedRoleEdit] || []), newPermInput.trim()])
                ),
              }));
              setNewPermInput('');
              onNotice(`Added permission capability to ${selectedRoleEdit}.`);
            }}
            className="md:col-span-2 px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
          >
            Add Scope
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {(roleMatrix[selectedRoleEdit] || []).map((perm) => (
            <span
              key={perm}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-mono-tabular text-slate-800 inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3 h-3 text-teal-600" />
              {perm}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
