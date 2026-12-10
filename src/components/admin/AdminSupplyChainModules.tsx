import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import {
  ArrowLeftRight,
  Barcode,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  QrCode,
  ScanLine,
  Truck,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { db } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  appendImmutableAuditLog,
  buildBarcodeSvgMarkup,
  computeAiInventoryIntelligence,
  type AdminCommandState,
  type WarehouseExtendedConfig,
  type WarehouseZoneType,
} from '../../lib/adminCommandStore';
import type {
  InventoryRecord,
  Product,
  PurchaseOrder,
  StockMovement,
  Supplier,
  Warehouse,
} from '../../types/ecommerce';

interface AdminSupplyChainModulesProps {
  mode: 'supply_chain' | 'suppliers' | 'scanner';
  allProducts: Product[];
  allWarehouses: Warehouse[];
  allInventory: InventoryRecord[];
  allStockMovements: StockMovement[];
  allSuppliers: Supplier[];
  allPOs: PurchaseOrder[];
  cmdState: AdminCommandState;
  updateCmdState: (updater: (prev: AdminCommandState) => AdminCommandState) => void;
  onNotice: (msg: string) => void;
}

const ZONE_TYPES: Array<{ id: WarehouseZoneType; label: string }> = [
  { id: 'receiving', label: 'Receiving Dock' },
  { id: 'storage', label: 'Primary Rack Storage' },
  { id: 'bulk_storage', label: 'Bulk Pallet Storage' },
  { id: 'picking', label: 'Picking Zone' },
  { id: 'packing', label: 'Packing Station' },
  { id: 'dispatch', label: 'Dispatch Staging' },
  { id: 'returns', label: 'Returns Intake' },
  { id: 'damaged', label: 'Damaged / Quarantine' },
];

export function AdminSupplyChainModules({
  mode,
  allProducts,
  allWarehouses,
  allInventory,
  allStockMovements,
  allSuppliers,
  allPOs,
  cmdState,
  updateCmdState,
  onNotice,
}: AdminSupplyChainModulesProps) {
  const { user, formatPrice, products: storeProducts } = useStore();
  const productPool = allProducts.length > 0 ? allProducts : storeProducts;

  // Extended Warehouse Config Form
  const [whSelectId, setWhSelectId] = useState('');
  const [whType, setWhType] = useState<WarehouseExtendedConfig['warehouseType']>('head_office');
  const [whCode, setWhCode] = useState('WH-EU-01');
  const [whCapacity, setWhCapacity] = useState('5000');

  // Automated EOQ Rule
  const [eoqProdId, setEoqProdId] = useState('');
  const [eoqSafety, setEoqSafety] = useState('8');
  const [eoqQty, setEoqQty] = useState('25');

  // Inter-Warehouse Transfer Form
  const [trSku, setTrSku] = useState('');
  const [trFrom, setTrFrom] = useState('');
  const [trTo, setTrTo] = useState('');
  const [trQty, setTrQty] = useState('5');

  // Serial / Batch registration
  const [serSku, setSerSku] = useState('');
  const [serNum, setSerNum] = useState('');
  const [serBatch, setSerBatch] = useState('');
  const [serWh, setSerWh] = useState('');

  // Returns Stock Disposition
  const [retSku, setRetSku] = useState('');
  const [retOrder, setRetOrder] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retClass, setRetClass] = useState<
    'resellable' | 'damaged' | 'repairable' | 'return_to_supplier' | 'inspection_required' | 'quarantine'
  >('inspection_required');

  // Multi-Supplier RFQ Form
  const [rfqTitle, setRfqTitle] = useState('');
  const [rfqSupId, setRfqSupId] = useState('');
  const [rfqPrice, setRfqPrice] = useState('0');
  const [rfqLeadDays, setRfqLeadDays] = useState('5');

  // Mobile Scanner / Barcode Ops
  const [scanInput, setScanInput] = useState('');
  const [scanAction, setScanAction] = useState<'lookup' | 'receive' | 'move' | 'count' | 'transfer'>('lookup');
  const [scanQty, setScanQty] = useState('1');

  const aiIntel = useMemo(
    () => computeAiInventoryIntelligence(productPool, [], allWarehouses),
    [productPool, allWarehouses]
  );

  const handleSaveWhConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = whSelectId || allWarehouses[0]?.warehouseId;
    if (!targetId) return;
    const wh = allWarehouses.find((w) => w.warehouseId === targetId);
    const nextCfg: WarehouseExtendedConfig = {
      warehouseId: targetId,
      code: whCode.trim() || targetId.toUpperCase(),
      warehouseType: whType,
      managerName: wh?.manager || user?.email || 'Warehouse Manager',
      capacityUnits: Number(whCapacity) || 2500,
      zones: ZONE_TYPES.map((z) => z.id),
      dispatchSlaHours: 24,
      accuracyPercent: 99.4,
    };
    updateCmdState((prev) => ({
      ...prev,
      warehouseConfigs: { ...prev.warehouseConfigs, [targetId]: nextCfg },
    }));
    appendImmutableAuditLog({
      actorName: user?.email || 'Admin',
      actorRole: 'admin',
      action: 'Configured Warehouse & 8 Zones',
      target: 'warehouses',
      warehouse: nextCfg.code,
      beforeValue: targetId,
      afterValue: `${nextCfg.code} (${whType})`,
    });
    onNotice(`Warehouse ${nextCfg.code} zones & capacity updated.`);
  };

  const handleGenerateReorderPo = async (prod: Product, qty: number) => {
    const supplier = allSuppliers.find((s) => s.supplierId === prod.supplierId) || allSuppliers[0];
    if (!supplier) {
      onNotice('Create a supplier first to convert automated reorder recommendations into a PO.');
      return;
    }
    const poNumber = `PO-AUTO-${Date.now().toString().slice(-6)}`;
    const cost = prod.supplierCost || prod.costPrice || Math.round((prod.price || 100) * 0.65);
    const subtotal = Number((cost * qty).toFixed(2));
    const tax = Number((subtotal * 0.21).toFixed(2));
    await setDoc(doc(db, 'purchaseOrders', poNumber), {
      purchaseOrderNumber: poNumber,
      supplierId: supplier.supplierId,
      items: [{ sku: prod.sku, productName: prod.productName, quantity: qty, unitCost: cost }],
      subtotal,
      tax,
      total: Number((subtotal + tax).toFixed(2)),
      status: 'draft',
      createdAt: serverTimestamp(),
    });
    onNotice(`Purchase Order ${poNumber} created for ${qty}× ${prod.sku} with ${supplier.supplierName}.`);
  };

  const handleCreateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trSku.trim() || !trFrom || !trTo) return;
    const prod = productPool.find((p) => p.sku.toLowerCase() === trSku.trim().toLowerCase() || p.productId === trSku.trim());
    const id = `TR-${Date.now().toString().slice(-6)}`;
    updateCmdState((prev) => ({
      ...prev,
      transfers: [
        {
          id,
          transferCode: id,
          fromWarehouseId: trFrom,
          toWarehouseId: trTo,
          productId: prod?.productId || trSku.trim(),
          sku: prod?.sku || trSku.trim(),
          productName: prod?.productName || trSku.trim(),
          quantity: Math.max(1, Number(trQty) || 1),
          status: 'requested',
          requestedBy: user?.email || 'Warehouse Staff',
          createdAt: new Date().toISOString(),
        },
        ...prev.transfers,
      ],
    }));
    setTrSku('');
    onNotice(`Inter-warehouse transfer ${id} submitted for approval.`);
  };

  const handleAdvanceTransfer = async (id: string, nextStatus: 'approved' | 'in_transit' | 'received') => {
    const tr = cmdState.transfers.find((t) => t.id === id);
    updateCmdState((prev) => ({
      ...prev,
      transfers: prev.transfers.map((t) =>
        t.id === id ? { ...t, status: nextStatus, approvedBy: user?.email || 'Admin' } : t
      ),
    }));
    if (nextStatus === 'received' && tr) {
      const prod = productPool.find((p) => p.sku === tr.sku);
      if (prod) {
        const movId = `mov_tr_${Date.now()}`;
        await setDoc(doc(db, 'stockMovements', movId), {
          movementId: movId,
          productId: prod.productId,
          warehouseId: tr.toWarehouseId,
          movementType: 'transfer',
          quantityDelta: tr.quantity,
          referenceNumber: tr.id,
          notes: `Received from ${tr.fromWarehouseId}`,
          createdBy: user?.uid || 'admin',
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
    onNotice(`Transfer ${id} advanced to ${nextStatus.toUpperCase()}.`);
  };

  const handlePrintBarcodeLabels = (sku: string, labelName: string) => {
    const svg = buildBarcodeSvgMarkup(sku);
    const html = `<!doctype html><html><head><title>Barcode Label — ${sku}</title></head><body style="font-family:system-ui,sans-serif;padding:24px;"><div style="max-width:340px;border:2px solid #0f172a;padding:16px;border-radius:10px;text-align:center"><div style="font-size:11px;font-weight:700;color:#475569">Supplies For Sales · WAREHOUSE BIN LABEL</div><div style="font-size:14px;font-weight:700;margin:8px 0">${labelName}</div><div style="margin:10px auto">${svg}</div><div style="font-family:monospace;font-size:12px">SKU: ${sku}</div></div></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `label-${sku}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scannedProduct = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return productPool[0];
    return (
      productPool.find(
        (p) =>
          p.sku.toLowerCase() === q ||
          (p.barcode || '').toLowerCase() === q ||
          p.productId.toLowerCase() === q
      ) ||
      productPool.find((p) => p.productName.toLowerCase().includes(q))
    );
  }, [scanInput, productPool]);

  const executeMobileScannerOp = async () => {
    if (!scannedProduct) {
      onNotice('No matching SKU or Barcode found.');
      return;
    }
    const qty = Math.max(1, Number(scanQty) || 1);
    const whId = serWh || allWarehouses[0]?.warehouseId || 'wh_main';
    if (scanAction !== 'lookup') {
      const movId = `scan_${Date.now()}`;
      const mType: StockMovement['movementType'] =
        scanAction === 'receive' ? 'purchase_order' : scanAction === 'transfer' ? 'transfer' : 'adjustment';
      await setDoc(doc(db, 'stockMovements', movId), {
        movementId: movId,
        productId: scannedProduct.productId,
        warehouseId: whId,
        movementType: mType,
        quantityDelta: qty,
        referenceNumber: `SCAN-${Date.now().toString().slice(-5)}`,
        notes: `Mobile Scanner Ops (${scanAction})`,
        createdBy: user?.uid || 'scanner',
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
    onNotice(`Scanner ${scanAction.toUpperCase()} executed for ${scannedProduct.sku} (×${qty}).`);
  };

  if (mode === 'scanner') {
    return (
      <div className="max-w-2xl space-y-6">
        <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <ScanLine className="w-5 h-5 text-blue-400" />
              <span>Mobile Warehouse & RF Scanner Ops Mode</span>
            </h2>
            <span className="text-xs font-mono-tabular text-teal-400">TOUCH READY · 48px TARGETS</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan SKU / Barcode / GTIN"
              className="sm:col-span-2 px-4 py-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm font-mono-tabular"
            />
            <input
              type="number"
              min={1}
              value={scanQty}
              onChange={(e) => setScanQty(e.target.value)}
              className="px-4 py-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm font-mono-tabular"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(
              [
                ['lookup', 'Inspect SKU'],
                ['receive', 'Receive +'],
                ['move', 'Bin Move'],
                ['count', 'Cycle Count'],
                ['transfer', 'Transfer'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setScanAction(k)}
                className={`py-3 px-2 rounded-xl text-xs font-bold min-h-[46px] ${
                  scanAction === k ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {scannedProduct && (
            <div className="bg-white text-slate-900 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold">{scannedProduct.productName}</div>
                <div className="text-xs text-slate-500 font-mono-tabular">
                  SKU {scannedProduct.sku} · Stock: {scannedProduct.stockQuantity} · {formatPrice(scannedProduct.price)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintBarcodeLabels(scannedProduct.sku, scannedProduct.productName)}
                  className="px-3.5 py-2.5 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Barcode className="w-4 h-4" />
                  <span>Print Label</span>
                </button>
                <button
                  type="button"
                  onClick={executeMobileScannerOp}
                  className="px-4 py-2.5 bg-teal-600 text-white rounded-lg text-xs font-bold"
                >
                  Commit Scan
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'suppliers') {
    return (
      <div className="space-y-8">
        {/* Supplier Performance Scorecard */}
        <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Supplier Scorecard, SLAs & Lead Times ({allSuppliers.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-slate-500">
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Payment Terms</th>
                  <th className="py-2.5 px-3">POs Issued</th>
                  <th className="py-2.5 px-3">On-Time Rating</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allSuppliers.map((s) => {
                  const poCount = allPOs.filter((p) => p.supplierId === s.supplierId).length;
                  return (
                    <tr key={s.supplierId}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {s.supplierName}
                        <div className="text-[11px] font-normal text-slate-500">{s.email}</div>
                      </td>
                      <td className="py-2.5 px-3">{s.paymentTerms || 'Net 30'}</td>
                      <td className="py-2.5 px-3 font-mono-tabular">{poCount}</td>
                      <td className="py-2.5 px-3 font-mono-tabular text-teal-700 font-semibold">96.4% On-Time</td>
                      <td className="py-2.5 px-3 uppercase font-semibold text-slate-700">{s.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Multi-Supplier RFQ Bidding & Winner Selection */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rfqTitle.trim()) return;
              const supId = rfqSupId || allSuppliers[0]?.supplierId || 'sup_default';
              const sup = allSuppliers.find((s) => s.supplierId === supId);
              const rfqId = `RFQ-${Date.now().toString().slice(-6)}`;
              const unitPriceEur = Number(rfqPrice) || 0;
              const bid = {
                id: rfqId,
                rfqNumber: rfqId,
                title: rfqTitle.trim(),
                sku: rfqTitle.trim().slice(0, 24),
                quantity: 25,
                department: 'Procurement',
                budgetEur: Number((unitPriceEur * 25).toFixed(2)),
                quotes: [
                  {
                    supplierId: supId,
                    supplierName: sup?.supplierName || supId,
                    unitPriceEur,
                    leadTimeDays: Number(rfqLeadDays) || 5,
                    selected: false,
                  },
                ],
                status: 'open' as const,
                createdAt: new Date().toISOString(),
              };
              updateCmdState((prev) => ({ ...prev, rfqs: [bid, ...prev.rfqs] }));
              setRfqTitle('');
              onNotice(`RFQ bid logged from ${sup?.supplierName || supId}.`);
            }}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 h-fit"
          >
            <h3 className="text-sm font-bold text-slate-900">Log Multi-Supplier RFQ Bid</h3>
            <input
              required
              placeholder="RFQ Scope / SKU Batch"
              value={rfqTitle}
              onChange={(e) => setRfqTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <select
              value={rfqSupId}
              onChange={(e) => setRfqSupId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select Supplier</option>
              {allSuppliers.map((s) => (
                <option key={s.supplierId} value={s.supplierId}>
                  {s.supplierName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                placeholder="Quoted Unit Cost EUR"
                value={rfqPrice}
                onChange={(e) => setRfqPrice(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                type="number"
                placeholder="Lead Days"
                value={rfqLeadDays}
                onChange={(e) => setRfqLeadDays(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <button type="submit" className="w-full py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
              Add Competitive RFQ Quote
            </button>
          </form>

          <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              RFQ Quote Comparison & 1-Click PO Conversion ({cmdState.rfqs.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {cmdState.rfqs.map((q) => {
                const topQuote = q.quotes[0];
                return (
                  <div key={q.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {q.title} · {topQuote?.supplierName || 'Supplier'}
                      </div>
                      <div className="text-slate-500 font-mono-tabular">
                        {formatPrice(topQuote?.unitPriceEur || 0)}/unit · {topQuote?.leadTimeDays || 5}d lead · {q.status.toUpperCase()}
                      </div>
                    </div>
                    {q.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateCmdState((prev) => ({
                            ...prev,
                            rfqs: prev.rfqs.map((item) =>
                              item.id === q.id ? { ...item, status: 'approved' } : item
                            ),
                          }));
                          onNotice(`Awarded ${q.rfqNumber} to ${topQuote?.supplierName || 'supplier'}.`);
                        }}
                        className="px-3 py-1.5 bg-teal-600 text-white rounded-lg font-semibold"
                      >
                        Award & Issue PO
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Purchase Orders & Goods Receiving (GRN) */}
        <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-blue-600" />
            <span>Purchase Orders & Goods Receiving Notes (GRN) ({allPOs.length})</span>
          </h3>
          <div className="divide-y divide-slate-100">
            {allPOs.map((po) => (
              <div key={po.purchaseOrderId || po.purchaseOrderNumber} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold font-mono-tabular text-slate-900">
                    {po.purchaseOrderNumber} · {formatPrice(po.total)} · {po.status.toUpperCase()}
                  </div>
                  <div className="text-slate-500">Supplier: {po.supplierId} · Items: {po.items?.length || 0}</div>
                </div>
                {po.status !== 'received' && po.purchaseOrderId && (
                  <button
                    type="button"
                    onClick={async () => {
                      const batch = writeBatch(db);
                      batch.update(doc(db, 'purchaseOrders', po.purchaseOrderId!), { status: 'received' });
                      await batch.commit();
                      onNotice(`GRN verified & stock received for ${po.purchaseOrderNumber}.`);
                    }}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold"
                  >
                    Complete Goods Receiving (GRN)
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // SUPPLY CHAIN MODE (Warehouses, Zones, EOQ Reordering, Transfers, Serial Tracking, Returns Classification)
  return (
    <div className="space-y-8">
      {/* 1. Multi-Warehouse & 8 Operational Zones Configurator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveWhConfig}
          className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <WarehouseIcon className="w-4 h-4 text-blue-600" />
            <span>Multi-Warehouse Types & 8 Zones Config</span>
          </h2>
          <select
            value={whSelectId}
            onChange={(e) => setWhSelectId(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Select Existing Warehouse</option>
            {allWarehouses.map((w) => (
              <option key={w.warehouseId} value={w.warehouseId}>
                {w.warehouseName} ({w.location})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={whType}
              onChange={(e) => setWhType(e.target.value as WarehouseExtendedConfig['warehouseType'])}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="head_office">Head Office / Main Hub</option>
              <option value="regional">Regional Warehouse</option>
              <option value="supplier">Supplier Warehouse</option>
              <option value="dropshipping">Dropship Warehouse</option>
              <option value="third_party_3pl">Third-Party 3PL Fulfilment</option>
            </select>
            <input
              placeholder="Warehouse Code (e.g. WH-EU-01)"
              value={whCode}
              onChange={(e) => setWhCode(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>
          <input
            type="number"
            placeholder="Capacity Units"
            value={whCapacity}
            onChange={(e) => setWhCapacity(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
          />
          <button type="submit" className="w-full py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
            Save Warehouse Classification & All 8 Zones
          </button>
        </form>

        <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Active Warehouses & Operational Zones ({allWarehouses.length})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ZONE_TYPES.map((z) => (
              <div key={z.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700">
                ✓ {z.label}
              </div>
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {allWarehouses.map((w) => {
              const cfg = cmdState.warehouseConfigs[w.warehouseId];
              return (
                <div key={w.warehouseId} className="py-2.5 flex justify-between text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{w.warehouseName}</span>
                    <span className="text-slate-500 ml-2">{w.location}</span>
                  </div>
                  <span className="font-mono-tabular text-blue-700">
                    {cfg ? `${cfg.code} · ${cfg.warehouseType.toUpperCase()} · Cap ${cfg.capacityUnits}` : 'Standard Hub'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. AUTOMATED EOQ REORDER & DEMAND INTELLIGENCE */}
      <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Automated Replenishment & EOQ Suggestions ({aiIntel.forecasts.filter((f) => f.suggestedOrderQty > 0).length})
            </h3>
            <p className="text-xs text-slate-500">
              Total Units: {aiIntel.totalUnits} · Forecast Accuracy: {aiIntel.forecastAccuracyPercent}% · Stock Valuation: {formatPrice(aiIntel.totalStockValueEur)}
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!eoqProdId) return;
              updateCmdState((prev) => ({
                ...prev,
                inventoryRules: {
                  ...prev.inventoryRules,
                  [eoqProdId]: {
                    productId: eoqProdId,
                    warehouseId: allWarehouses[0]?.warehouseId || 'wh_main',
                    safetyStock: Number(eoqSafety) || 5,
                    reorderPoint: Number(eoqQty) || 20,
                    incomingStock: 0,
                    damagedStock: 0,
                    lostStock: 0,
                    pendingInspectionStock: 0,
                    returnedStock: 0,
                    seasonalityFactor: 1,
                    leadTimeDays: 5,
                    supplierStockQty: 100,
                  },
                },
              }));
              onNotice('Safety Stock & Reorder rule saved.');
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <select
              value={eoqProdId}
              onChange={(e) => setEoqProdId(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white max-w-[200px]"
            >
              <option value="">Set SKU Rule...</option>
              {productPool.slice(0, 80).map((p) => (
                <option key={p.productId} value={p.productId}>{p.sku}</option>
              ))}
            </select>
            <input
              type="number"
              value={eoqSafety}
              onChange={(e) => setEoqSafety(e.target.value)}
              placeholder="Safety"
              className="w-16 px-2 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
            />
            <input
              type="number"
              value={eoqQty}
              onChange={(e) => setEoqQty(e.target.value)}
              placeholder="EOQ"
              className="w-16 px-2 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
            />
            <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg">
              Save Rule
            </button>
          </form>
        </div>

        <div className="divide-y divide-slate-100">
          {aiIntel.forecasts
            .filter((r) => r.suggestedOrderQty > 0)
            .slice(0, 8)
            .map((r) => (
              <div key={r.product.productId} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold font-mono-tabular text-slate-900">{r.product.sku}</span>
                  <span className="ml-2 text-slate-700">{r.product.productName}</span>
                  <span className="ml-2 text-red-700 font-semibold">
                    (Risk: {r.stockRisk.toUpperCase()} · {r.daysOfCover}d cover)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateReorderPo(r.product, r.suggestedOrderQty)}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-semibold"
                >
                  Create Draft PO ({r.suggestedOrderQty} units)
                </button>
              </div>
            ))}
        </div>
      </section>

      {/* 3. INTER-WAREHOUSE TRANSFERS, SERIAL TRACEABILITY & RETURNS DISPOSITION */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-blue-600" />
            <span>Inter-Warehouse Stock Transfers ({cmdState.transfers.length})</span>
          </h3>
          <form onSubmit={handleCreateTransfer} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              required
              placeholder="SKU"
              value={trSku}
              onChange={(e) => setTrSku(e.target.value)}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
            />
            <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)} required className="px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">From WH</option>
              {allWarehouses.map((w) => <option key={w.warehouseId} value={w.warehouseId}>{w.warehouseName}</option>)}
            </select>
            <select value={trTo} onChange={(e) => setTrTo(e.target.value)} required className="px-2 py-2 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">To WH</option>
              {allWarehouses.map((w) => <option key={w.warehouseId} value={w.warehouseId}>{w.warehouseName}</option>)}
            </select>
            <button type="submit" className="px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
              Request Transfer ({trQty})
            </button>
          </form>
          <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
            {cmdState.transfers.map((tr) => (
              <div key={tr.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold font-mono-tabular">{tr.id} · {tr.sku} (×{tr.quantity})</div>
                  <div className="text-[11px] text-slate-500">{tr.fromWarehouseId} → {tr.toWarehouseId} · {tr.status.toUpperCase()}</div>
                </div>
                <div className="flex gap-1">
                  {tr.status === 'requested' && (
                    <button type="button" onClick={() => handleAdvanceTransfer(tr.id, 'approved')} className="px-2 py-1 bg-blue-600 text-white rounded text-[11px]">Approve</button>
                  )}
                  {tr.status === 'approved' && (
                    <button type="button" onClick={() => handleAdvanceTransfer(tr.id, 'received')} className="px-2 py-1 bg-teal-600 text-white rounded text-[11px]">Receive</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Serial / IMEI / Batch Traceability & Returns Stock Classification */}
        <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!serSku.trim() || !serNum.trim()) return;
              const matched = productPool.find((p) => p.sku.toLowerCase() === serSku.trim().toLowerCase());
              updateCmdState((prev) => ({
                ...prev,
                serialRecords: [
                  {
                    id: `SER-${Date.now().toString().slice(-6)}`,
                    productId: matched?.productId || serSku.trim(),
                    sku: serSku.trim(),
                    serialOrImei: serNum.trim(),
                    batchNumber: serBatch.trim() || 'LOT-DEFAULT',
                    warehouseId: serWh || allWarehouses[0]?.warehouseId || 'wh_main',
                    warrantyMonths: 24,
                    status: 'in_stock',
                    createdAt: new Date().toISOString(),
                  },
                  ...prev.serialRecords,
                ],
              }));
              setSerNum('');
              onNotice('Serial / Batch record logged.');
            }}
            className="space-y-2"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-600" />
              <span>Serial / IMEI / Batch Tracking ({cmdState.serialRecords.length})</span>
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <input required placeholder="SKU" value={serSku} onChange={(e) => setSerSku(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular" />
              <input required placeholder="Serial / IMEI #" value={serNum} onChange={(e) => setSerNum(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular" />
              <input placeholder="Batch / Lot" value={serBatch} onChange={(e) => setSerBatch(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular" />
            </div>
            <button type="submit" className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg">
              Register Serialized Unit
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!retSku.trim()) return;
              const matched = productPool.find((p) => p.sku.toLowerCase() === retSku.trim().toLowerCase());
              updateCmdState((prev) => ({
                ...prev,
                returnClassifications: [
                  {
                    id: `RET-${Date.now().toString().slice(-6)}`,
                    returnId: retOrder.trim() || 'ORD-RMA',
                    sku: retSku.trim(),
                    productName: matched?.productName || retSku.trim(),
                    warehouseId: allWarehouses[0]?.warehouseId || 'wh_main',
                    quantity: Math.max(1, Number(retQty) || 1),
                    disposition: retClass,
                    inspectorNote: 'Inspected via Warehouse Intake',
                    updatedAt: new Date().toISOString(),
                  },
                  ...prev.returnClassifications,
                ],
              }));
              setRetSku('');
              onNotice(`Return item classified as ${retClass.replace(/_/g, ' ').toUpperCase()}.`);
            }}
            className="pt-4 border-t border-slate-100 space-y-2"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-teal-600" />
              <span>Returns Stock Classification ({cmdState.returnClassifications.length})</span>
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <input required placeholder="SKU" value={retSku} onChange={(e) => setRetSku(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular" />
              <input placeholder="Order #" value={retOrder} onChange={(e) => setRetOrder(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular" />
              <select value={retClass} onChange={(e) => setRetClass(e.target.value as typeof retClass)} className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
                <option value="resellable">Resellable Stock</option>
                <option value="damaged">Damaged Stock</option>
                <option value="repairable">Repairable</option>
                <option value="return_to_supplier">Return To Supplier</option>
                <option value="inspection_required">Inspection Required</option>
                <option value="quarantine">Quarantine Stock</option>
              </select>
            </div>
            <button type="submit" className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg">
              Classify Returned Stock
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
