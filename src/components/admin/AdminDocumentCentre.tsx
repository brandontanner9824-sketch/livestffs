import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  FileCheck2,
  FileText,
  Mail,
  PenTool,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  appendImmutableAuditLog,
  type AdminCommandState,
} from '../../lib/adminCommandStore';
import {
  buildVerificationQrSvg,
  COUNTRY_DOCUMENT_STANDARDS,
  computeVerificationHash,
  createDocumentFromLiveSource,
  DOCUMENT_LANGUAGES,
  DOCUMENT_TYPE_LABELS,
  loadEnterpriseDocuments,
  openEnterpriseDocumentPrint,
  runAiDocumentAssistant,
  saveEnterpriseDocuments,
  type DocumentCountryCode,
  type DocumentLanguageCode,
  type DocumentTemplateId,
  type EnterpriseDocumentRecord,
  type EnterpriseDocumentType,
} from '../../lib/documentPlatform';
import type {
  Invoice,
  Order,
  Product,
  PurchaseOrder,
  Quotation,
  Supplier,
} from '../../types/ecommerce';

interface AdminDocumentCentreProps {
  allOrders: Order[];
  allQuotes: Quotation[];
  allInvoices: Invoice[];
  allPOs: PurchaseOrder[];
  allSuppliers: Supplier[];
  allProducts: Product[];
  updateCmdState: (updater: (prev: AdminCommandState) => AdminCommandState) => void;
  onNotice: (msg: string) => void;
}

export function AdminDocumentCentre({
  allOrders,
  allQuotes,
  allInvoices,
  allPOs,
  allSuppliers,
  allProducts,
  updateCmdState: _updateCmdState,
  onNotice,
}: AdminDocumentCentreProps) {
  const { user, formatPrice, products: storeProducts } = useStore();
  const [docs, setDocs] = useState<EnterpriseDocumentRecord[]>(() => loadEnterpriseDocuments());

  // Generator controls
  const [docType, setDocType] = useState<EnterpriseDocumentType>('invoice');
  const [template, setTemplate] = useState<DocumentTemplateId>('corporate');
  const [language, setLanguage] = useState<DocumentLanguageCode>('en');
  const [country, setCountry] = useState<DocumentCountryCode>('EU');
  const [sourceKind, setSourceKind] = useState<
    'order' | 'quotation' | 'invoice' | 'purchase_order' | 'product' | 'supplier' | 'manual'
  >('order');
  const [sourceId, setSourceId] = useState('');
  const [customPartyName, setCustomPartyName] = useState('');
  const [customPartyEmail, setCustomPartyEmail] = useState('');
  const [customPartyAddr, setCustomPartyAddr] = useState('');
  const [customNotes, setCustomNotes] = useState('');

  // Search & filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [watermarkMode, setWatermarkMode] = useState('');

  // Digital Sign modal/panel state
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [signerRole, setSignerRole] = useState<'customer' | 'supplier' | 'staff' | 'executive'>('staff');
  const [signerName, setSignerName] = useState(user?.displayName || 'Authorized Signatory');

  const productPool = allProducts.length > 0 ? allProducts : storeProducts;

  const persistDocs = (next: EnterpriseDocumentRecord[]) => {
    setDocs(next);
    saveEnterpriseDocuments(next);
  };

  const todayPrefix = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const countBy = (types: EnterpriseDocumentType[]) =>
      docs.filter((d) => types.includes(d.docType)).length;
    const bytes = docs.reduce((s, d) => s + (d.estimatedBytes || 42000), 0);
    return {
      total: docs.length,
      today: docs.filter((d) => d.createdAt.startsWith(todayPrefix)).length,
      invoices: countBy(['invoice', 'proforma_invoice']),
      quotations: countBy(['quotation']),
      purchaseOrders: countBy(['purchase_order']),
      creditNotes: countBy(['credit_note']),
      returns: countBy(['return_authorisation']),
      statements: countBy(['statement']),
      warrantyDocs: countBy(['warranty_certificate']),
      contracts: countBy(['business_contract', 'supplier_agreement', 'customer_agreement']),
      certificates: countBy(['terms_acceptance', 'warranty_certificate']),
      pendingSignatures: docs.filter((d) => d.signatures.length === 0 && d.status !== 'archived' && d.status !== 'void').length,
      archived: docs.filter((d) => d.status === 'archived').length,
      storageMb: (bytes / (1024 * 1024)).toFixed(2),
      revenueCreatedEur: docs
        .filter((d) => ['invoice', 'sales_order', 'proforma_invoice'].includes(d.docType) && d.status !== 'void')
        .reduce((s, d) => s + (d.total || 0), 0),
      contractValuesEur: docs
        .filter((d) => ['business_contract', 'customer_agreement', 'supplier_agreement'].includes(d.docType))
        .reduce((s, d) => s + (d.total || 0), 0),
      supplierSpendEur: docs
        .filter((d) => ['purchase_order', 'goods_received_note'].includes(d.docType))
        .reduce((s, d) => s + (d.total || 0), 0),
      creditTotalsEur: docs
        .filter((d) => d.docType === 'credit_note')
        .reduce((s, d) => s + (d.total || 0), 0),
    };
  }, [docs, todayPrefix]);

  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return docs.filter((d) => {
      if (filterType !== 'all' && d.docType !== filterType) return false;
      if (filterStatus !== 'all' && d.status !== filterStatus) return false;
      if (!q) return true;
      return (
        d.docNumber.toLowerCase().includes(q) ||
        d.counterpartyName.toLowerCase().includes(q) ||
        d.counterpartyEmail.toLowerCase().includes(q) ||
        d.sourceRecordId.toLowerCase().includes(q) ||
        d.verificationId.toLowerCase().includes(q)
      );
    });
  }, [docs, searchTerm, filterType, filterStatus]);

  const selectedDoc = useMemo(
    () => docs.find((d) => d.docId === selectedDocId) || null,
    [docs, selectedDocId]
  );

  const handleGenerateDocument = (e: React.FormEvent) => {
    e.preventDefault();
    const order = sourceKind === 'order' ? allOrders.find((o) => (o.orderId || o.orderNumber) === sourceId) || allOrders[0] : undefined;
    const quotation = sourceKind === 'quotation' ? allQuotes.find((q) => (q.quotationId || q.quoteNumber) === sourceId) || allQuotes[0] : undefined;
    const invoice = sourceKind === 'invoice' ? allInvoices.find((i) => (i.invoiceId || i.invoiceNumber) === sourceId) || allInvoices[0] : undefined;
    const purchaseOrder = sourceKind === 'purchase_order' ? allPOs.find((p) => (p.purchaseOrderId || p.purchaseOrderNumber) === sourceId) || allPOs[0] : undefined;
    const supplier =
      sourceKind === 'supplier'
        ? allSuppliers.find((s) => s.supplierId === sourceId) || allSuppliers[0]
        : purchaseOrder
        ? allSuppliers.find((s) => s.supplierId === purchaseOrder.supplierId)
        : undefined;
    const product = sourceKind === 'product' ? productPool.find((p) => p.productId === sourceId) || productPool[0] : undefined;

    const created = createDocumentFromLiveSource({
      docType,
      template,
      language,
      country,
      createdBy: user?.email || 'Admin',
      order,
      quotation,
      invoice,
      purchaseOrder,
      supplier,
      product,
      customCounterpartyName: customPartyName,
      customCounterpartyEmail: customPartyEmail,
      customCounterpartyAddress: customPartyAddr,
      customNotes,
    });

    persistDocs([created, ...docs]);
    setSelectedDocId(created.docId);
    appendImmutableAuditLog({
      actorName: user?.email || 'Admin',
      actorRole: 'admin',
      action: 'Document Generated',
      target: 'documents',
      beforeValue: 'none',
      afterValue: `${created.docNumber} (${DOCUMENT_TYPE_LABELS[created.docType]})`,
    });
    onNotice(`Generated ${DOCUMENT_TYPE_LABELS[created.docType]} ${created.docNumber} with QR Verification ID ${created.verificationId}.`);
  };

  const updateSingleDoc = (docId: string, updater: (d: EnterpriseDocumentRecord) => EnterpriseDocumentRecord) => {
    persistDocs(docs.map((d) => (d.docId === docId ? updater(d) : d)));
  };

  const handleSignDocument = (d: EnterpriseDocumentRecord) => {
    const nowIso = new Date().toISOString();
    const sigHash = computeVerificationHash(`${d.docNumber}:${signerRole}:${signerName}:${nowIso}`);
    updateSingleDoc(d.docId, (cur) => {
      const nextStep: 'staff' | 'executive' | 'counterparty' =
        signerRole === 'executive' ? 'executive' : signerRole === 'staff' ? 'staff' : 'counterparty';
      const completed = Array.from(new Set([...cur.approvalChain.completedSteps, nextStep]));
      return {
        ...cur,
        status: 'signed',
        version: cur.version + 1,
        updatedAt: nowIso,
        signatures: [
          ...cur.signatures,
          {
            id: `sig_${Date.now()}`,
            role: signerRole,
            signerName: signerName.trim() || user?.displayName || 'Authorized Signatory',
            signerEmail: user?.email || 'signatory@supplies-for-sales.com',
            signedAt: nowIso,
            signatureHash: sigHash,
            ipNote: 'Verified Session Token',
          },
        ],
        approvalChain: { ...cur.approvalChain, completedSteps: completed },
        versions: [
          { version: cur.version + 1, updatedBy: signerName, updatedAt: nowIso, note: `Digital signature captured (${signerRole})` },
          ...cur.versions,
        ],
        auditTrail: [
          {
            id: `aud_${Date.now()}`,
            actor: signerName,
            action: 'signed',
            detail: `${signerRole.toUpperCase()} digital signature stamp ${sigHash}`,
            timestamp: nowIso,
          },
          ...cur.auditTrail,
        ],
      };
    });
    onNotice(`Cryptographic ${signerRole} signature recorded for ${d.docNumber}.`);
  };

  const handleEmailDocument = (d: EnterpriseDocumentRecord) => {
    const nowIso = new Date().toISOString();
    const subject = `${DOCUMENT_TYPE_LABELS[d.docType]} ${d.docNumber}`;
    updateSingleDoc(d.docId, (cur) => ({
      ...cur,
      status: cur.status === 'signed' ? 'signed' : 'sent',
      updatedAt: nowIso,
      emailDeliveries: [
        {
          id: `mail_${Date.now()}`,
          recipientEmail: cur.counterpartyEmail,
          sentBy: user?.email || 'system@supplies-for-sales.com',
          subject,
          sentAt: nowIso,
          status: 'dispatched',
        },
        ...cur.emailDeliveries,
      ],
      auditTrail: [
        {
          id: `aud_${Date.now()}`,
          actor: user?.email || 'Admin',
          action: 'emailed',
          detail: `Dispatched to ${cur.counterpartyEmail}`,
          timestamp: nowIso,
        },
        ...cur.auditTrail,
      ],
    }));
    const body = encodeURIComponent(
      `Document: ${d.docNumber} (v${d.version})\nVerification URL: ${d.qrPayloadUrl}\nVerification ID: ${d.verificationId}\nTotal: ${d.currency} ${d.total.toFixed(2)}`
    );
    window.open(`mailto:${encodeURIComponent(d.counterpartyEmail)}?subject=${encodeURIComponent(subject)}&body=${body}`, '_blank');
    onNotice(`Email delivery logged for ${d.docNumber} to ${d.counterpartyEmail}.`);
  };

  return (
    <div className="space-y-8">
      {/* 1. DOCUMENT CONTROL CENTRE METRICS */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total Documents', value: metrics.total },
          { label: 'Generated Today', value: metrics.today },
          { label: 'Invoices / Proforma', value: metrics.invoices },
          { label: 'Quotations', value: metrics.quotations },
          { label: 'Purchase Orders', value: metrics.purchaseOrders },
          { label: 'Credit Notes', value: metrics.creditNotes },
          { label: 'Return RMAs', value: metrics.returns },
          { label: 'Statements', value: metrics.statements },
          { label: 'Warranty Certs', value: metrics.warrantyDocs },
          { label: 'Contracts', value: metrics.contracts },
          { label: 'Certificates', value: metrics.certificates },
          { label: 'Pending Signatures', value: metrics.pendingSignatures },
          { label: 'Archived Docs', value: metrics.archived },
          { label: 'Storage Used', value: `${metrics.storageMb} MB` },
        ].map((tile) => (
          <div key={tile.label} className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-medium text-slate-500 truncate">{tile.label}</div>
            <div className="text-lg font-bold text-slate-900 font-mono-tabular mt-0.5">
              {tile.value}
            </div>
          </div>
        ))}
      </section>

      {/* EXECUTIVE DOCUMENT REPORTING SUMMARY */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 text-white rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Documented Invoice Revenue</div>
          <div className="text-xl font-bold font-mono-tabular mt-1">{formatPrice(metrics.revenueCreatedEur)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">Active Contract Portfolio</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">{formatPrice(metrics.contractValuesEur)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">Supplier PO Commitments</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">{formatPrice(metrics.supplierSpendEur)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">Issued Credit Notes</div>
          <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">{formatPrice(metrics.creditTotalsEur)}</div>
        </div>
      </section>

      {/* 2. MASTER DOCUMENT ENGINE & LIVE FIRESTORE GENERATOR */}
      <form
        onSubmit={handleGenerateDocument}
        className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Master Document Production Engine (Firestore Live-Linked)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate commercial invoices, quotes, POs, GRNs, contracts, RMAs, warranty certificates & statements in 11 languages & 13 country legal standards.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as EnterpriseDocumentType)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {(Object.keys(DOCUMENT_TYPE_LABELS) as EnterpriseDocumentType[]).map((k) => (
                <option key={k} value={k}>
                  {DOCUMENT_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Design Template</label>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as DocumentTemplateId)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="standard">Standard Marketplace Template</option>
              <option value="premium">Premium Executive Template</option>
              <option value="corporate">Corporate B2B Template</option>
              <option value="wholesale">Wholesale Bulk Template</option>
              <option value="supplier">Supplier Procurement Template</option>
              <option value="regional_eu">Regional EU VAT Template</option>
              <option value="country_specific">Country Statutory Template</option>
              <option value="industry_commercial">Industrial Fleet Template</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Document Language (11)</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as DocumentLanguageCode)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {DOCUMENT_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Country Standard & Tax</label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value as DocumentCountryCode)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {(Object.keys(COUNTRY_DOCUMENT_STANDARDS) as DocumentCountryCode[]).map((c) => (
                <option key={c} value={c}>
                  {COUNTRY_DOCUMENT_STANDARDS[c].name} · {COUNTRY_DOCUMENT_STANDARDS[c].taxName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Live Firestore Data Source</label>
            <select
              value={sourceKind}
              onChange={(e) => {
                setSourceKind(e.target.value as typeof sourceKind);
                setSourceId('');
              }}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="order">Firestore Orders ({allOrders.length})</option>
              <option value="quotation">Firestore Quotations ({allQuotes.length})</option>
              <option value="invoice">Firestore Invoices ({allInvoices.length})</option>
              <option value="purchase_order">Supplier Purchase Orders ({allPOs.length})</option>
              <option value="product">Catalog Products ({productPool.length})</option>
              <option value="supplier">Suppliers Directory ({allSuppliers.length})</option>
              <option value="manual">Standalone Agreement / Notice</option>
            </select>
          </div>

          {sourceKind !== 'manual' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Source Record</label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Latest Available Record</option>
                {sourceKind === 'order' &&
                  allOrders.map((o) => (
                    <option key={o.orderId || o.orderNumber} value={o.orderId || o.orderNumber}>
                      #{o.orderNumber} ({o.currency} {o.grandTotal})
                    </option>
                  ))}
                {sourceKind === 'quotation' &&
                  allQuotes.map((q) => (
                    <option key={q.quotationId || q.quoteNumber} value={q.quotationId || q.quoteNumber}>
                      {q.quoteNumber} ({q.total})
                    </option>
                  ))}
                {sourceKind === 'invoice' &&
                  allInvoices.map((i) => (
                    <option key={i.invoiceId || i.invoiceNumber} value={i.invoiceId || i.invoiceNumber}>
                      {i.invoiceNumber} ({i.total})
                    </option>
                  ))}
                {sourceKind === 'purchase_order' &&
                  allPOs.map((p) => (
                    <option key={p.purchaseOrderId || p.purchaseOrderNumber} value={p.purchaseOrderId || p.purchaseOrderNumber}>
                      {p.purchaseOrderNumber} ({p.total})
                    </option>
                  ))}
                {sourceKind === 'product' &&
                  productPool.slice(0, 100).map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.sku} — {p.productName}
                    </option>
                  ))}
                {sourceKind === 'supplier' &&
                  allSuppliers.map((s) => (
                    <option key={s.supplierId} value={s.supplierId}>
                      {s.supplierName}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Counterparty Override Name</label>
            <input
              placeholder="Auto from Firestore or override"
              value={customPartyName}
              onChange={(e) => setCustomPartyName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Recipient Email</label>
            <input
              type="email"
              placeholder="recipient@company.com"
              value={customPartyEmail}
              onChange={(e) => setCustomPartyEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Address / Jurisdiction Override</label>
            <input
              placeholder={COUNTRY_DOCUMENT_STANDARDS[country].addressHint}
              value={customPartyAddr}
              onChange={(e) => setCustomPartyAddr(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Commercial Notes / Contract Scope</label>
            <input
              placeholder="Optional delivery terms, warranty SLA, or contract addendum"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="lg:col-span-2">
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              Generate Document
            </button>
          </div>
        </div>
      </form>

      {/* 3. DOCUMENT SEARCH ENGINE & REPOSITORY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Document Repository ({filteredDocs.length})
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <input
                  placeholder="Optional PDF Watermark (e.g. COPY)"
                  value={watermarkMode}
                  onChange={(e) => setWatermarkMode(e.target.value)}
                  className="px-2.5 py-1 border border-slate-200 rounded bg-white text-xs w-44"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search #, customer, email, verify ID..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Document Types</option>
                {(Object.keys(DOCUMENT_TYPE_LABELS) as EnterpriseDocumentType[]).map((k) => (
                  <option key={k} value={k}>
                    {DOCUMENT_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
                <option value="signed">Signed</option>
                <option value="sent">Sent</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {filteredDocs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No documents generated yet. Use the Master Document Production Engine above to create one from any live Firestore record.
              </div>
            ) : (
              filteredDocs.map((d) => (
                <div
                  key={d.docId}
                  onClick={() => setSelectedDocId(d.docId)}
                  className={`p-3.5 cursor-pointer flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    selectedDocId === d.docId ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 font-mono-tabular">
                      {d.docNumber} · v{d.version} · {DOCUMENT_TYPE_LABELS[d.docType]}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {d.counterpartyName} ({d.counterpartyEmail}) · {d.issueDate} · {d.country} / {d.language.toUpperCase()} · {d.status.toUpperCase()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold font-mono-tabular text-slate-900">
                      {d.currency} {d.total.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEnterpriseDocumentPrint(d, { watermark: watermarkMode || undefined });
                      }}
                      className="p-1.5 border border-slate-200 rounded-md hover:bg-white text-slate-700"
                      title="Print / Download PDF"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEmailDocument(d);
                      }}
                      className="p-1.5 border border-slate-200 rounded-md hover:bg-white text-slate-700"
                      title="Email Document"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 4. INSPECTOR: QR VERIFICATION, WORKFLOW APPROVALS, DIGITAL SIGNATURES & AI ASSISTANT */}
        <div className="lg:col-span-5 space-y-4">
          {selectedDoc ? (
            <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-sm font-bold text-slate-900 font-mono-tabular">
                    {selectedDoc.docNumber} (v{selectedDoc.version})
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {DOCUMENT_TYPE_LABELS[selectedDoc.docType]} · {selectedDoc.template.toUpperCase()} · {selectedDoc.country}
                  </div>
                </div>
                <div
                  className="shrink-0 border border-slate-200 rounded-lg p-1 bg-white"
                  dangerouslySetInnerHTML={{
                    __html: buildVerificationQrSvg(selectedDoc.qrPayloadUrl, 68),
                  }}
                />
              </div>

              {/* QR Authenticity Check */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-blue-600" />
                  <span>QR Verification ID: {selectedDoc.verificationId}</span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-500 break-all">
                  {selectedDoc.qrPayloadUrl}
                </div>
              </div>

              {/* Approval Workflow Controls */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600" />
                  <span>Approval & Lifecycle Workflow ({selectedDoc.status.toUpperCase()})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nowIso = new Date().toISOString();
                      updateSingleDoc(selectedDoc.docId, (cur) => ({
                        ...cur,
                        status: 'approved',
                        updatedAt: nowIso,
                        approvalChain: { ...cur.approvalChain, completedSteps: cur.approvalChain.requiredSteps },
                        auditTrail: [
                          { id: `aud_${Date.now()}`, actor: user?.email || 'Admin', action: 'approved', detail: 'Executive approval granted', timestamp: nowIso },
                          ...cur.auditTrail,
                        ],
                      }));
                      onNotice(`Document ${selectedDoc.docNumber} approved.`);
                    }}
                    className="px-3 py-1.5 bg-teal-600 text-white text-xs font-semibold rounded-lg"
                  >
                    Approve Document
                  </button>
                  <button
                    type="button"
                    onClick={() => openEnterpriseDocumentPrint(selectedDoc, { watermark: watermarkMode || undefined })}
                    className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEmailDocument(selectedDoc)}
                    className="px-3 py-1.5 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nowIso = new Date().toISOString();
                      updateSingleDoc(selectedDoc.docId, (cur) => ({
                        ...cur,
                        status: 'archived',
                        updatedAt: nowIso,
                        auditTrail: [
                          { id: `aud_${Date.now()}`, actor: user?.email || 'Admin', action: 'archived', detail: 'Moved to document archive vault', timestamp: nowIso },
                          ...cur.auditTrail,
                        ],
                      }));
                    }}
                    className="px-3 py-1.5 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Archive</span>
                  </button>
                </div>
              </div>

              {/* Digital Signature Stamp */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-blue-600" />
                  <span>Digital Signature Platform ({selectedDoc.signatures.length} captured)</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={signerRole}
                    onChange={(e) => setSignerRole(e.target.value as typeof signerRole)}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                  >
                    <option value="staff">Staff / Operations</option>
                    <option value="executive">Executive Approver</option>
                    <option value="customer">Customer Sign-Off</option>
                    <option value="supplier">Supplier Sign-Off</option>
                  </select>
                  <input
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Signer full name"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleSignDocument(selectedDoc)}
                  className="w-full py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                >
                  Apply Cryptographic Signature
                </button>
                {selectedDoc.signatures.map((s) => (
                  <div key={s.id} className="text-[11px] bg-white border border-slate-200 rounded p-2 font-mono-tabular">
                    {s.role.toUpperCase()}: {s.signerName} · {s.signatureHash}
                  </div>
                ))}
              </div>

              {/* AI Document Assistant & Compliance Risk Detection */}
              <div className="p-3.5 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>AI Document Assistant · Score {selectedDoc.aiComplianceScore ?? 100}%</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const ai = runAiDocumentAssistant(selectedDoc);
                      updateSingleDoc(selectedDoc.docId, (cur) => ({
                        ...cur,
                        aiSummary: ai.summary,
                        aiComplianceScore: ai.complianceScore,
                        aiRiskFlags: ai.riskFlags,
                      }));
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Re-Scan
                  </button>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{selectedDoc.aiSummary}</p>
                {selectedDoc.aiRiskFlags && selectedDoc.aiRiskFlags.length > 0 && (
                  <ul className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded space-y-0.5">
                    {selectedDoc.aiRiskFlags.map((f, idx) => (
                      <li key={idx}>· {f}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Version & Audit History */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
                  <span>Version & Audit Trail ({selectedDoc.auditTrail.length})</span>
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg p-2">
                  {selectedDoc.auditTrail.map((a) => (
                    <div key={a.id} className="py-1 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-900 uppercase">{a.action}</span> · {a.detail} ({a.actor})
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2 bg-white">
              <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto" />
              <div>Select any generated document on the left to inspect QR verification, apply multi-step digital signatures, trigger email delivery, or run AI compliance checks.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
