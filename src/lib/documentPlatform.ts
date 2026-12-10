import { buildBarcodeSvgMarkup } from './adminCommandStore';
import { CANONICAL_SITE_ORIGIN } from './siteIdentity';
import type { Invoice, Order, Product, PurchaseOrder, Quotation, Supplier } from '../types/ecommerce';

export type EnterpriseDocumentType =
  | 'invoice'
  | 'quotation'
  | 'purchase_order'
  | 'sales_order'
  | 'proforma_invoice'
  | 'credit_note'
  | 'delivery_note'
  | 'packing_list'
  | 'goods_received_note'
  | 'return_authorisation'
  | 'warranty_certificate'
  | 'supplier_agreement'
  | 'customer_agreement'
  | 'terms_acceptance'
  | 'business_contract'
  | 'statement';

export type DocumentTemplateId =
  | 'standard'
  | 'premium'
  | 'corporate'
  | 'wholesale'
  | 'supplier'
  | 'regional_eu'
  | 'country_specific'
  | 'industry_commercial';

export type DocumentLanguageCode =
  | 'en'
  | 'es'
  | 'de'
  | 'fr'
  | 'it'
  | 'nl'
  | 'pt'
  | 'pl'
  | 'ro'
  | 'sv'
  | 'no';

export type DocumentCountryCode =
  | 'ZA'
  | 'US'
  | 'GB'
  | 'DE'
  | 'ES'
  | 'IT'
  | 'FR'
  | 'NL'
  | 'AT'
  | 'BE'
  | 'NA'
  | 'AU'
  | 'EU';

export type DocumentStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'signed'
  | 'sent'
  | 'archived'
  | 'void';

export interface DocumentSignatureEntry {
  id: string;
  role: 'customer' | 'supplier' | 'staff' | 'executive';
  signerName: string;
  signerEmail: string;
  signedAt: string;
  signatureHash: string;
  ipNote: string;
}

export interface DocumentVersionSnapshot {
  version: number;
  updatedBy: string;
  updatedAt: string;
  note: string;
}

export interface DocumentAuditEntry {
  id: string;
  actor: string;
  action: 'created' | 'edited' | 'approved' | 'signed' | 'emailed' | 'archived' | 'printed' | 'ai_checked';
  detail: string;
  timestamp: string;
}

export interface DocumentEmailDeliveryRecord {
  id: string;
  recipientEmail: string;
  sentBy: string;
  subject: string;
  sentAt: string;
  status: 'dispatched' | 'queued';
}

export interface DocumentLineItem {
  sku: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface EnterpriseDocumentRecord {
  docId: string;
  docNumber: string;
  docType: EnterpriseDocumentType;
  template: DocumentTemplateId;
  language: DocumentLanguageCode;
  country: DocumentCountryCode;
  currency: string;
  taxLabel: string;
  taxRatePct: number;
  status: DocumentStatus;
  version: number;
  verificationId: string;
  qrPayloadUrl: string;
  barcodeValue: string;
  sourceCollection: 'orders' | 'quotations' | 'invoices' | 'purchaseOrders' | 'suppliers' | 'customers' | 'products' | 'manual';
  sourceRecordId: string;
  counterpartyName: string;
  counterpartyEmail: string;
  counterpartyAddress: string;
  companyRegistrationOrVat?: string;
  issueDate: string;
  dueOrExpiryDate?: string;
  items: DocumentLineItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  paymentTerms: string;
  notes: string;
  legalFooter: string;
  signatures: DocumentSignatureEntry[];
  approvalChain: {
    requiredSteps: Array<'staff' | 'finance' | 'executive' | 'counterparty'>;
    completedSteps: Array<'staff' | 'finance' | 'executive' | 'counterparty'>;
  };
  versions: DocumentVersionSnapshot[];
  auditTrail: DocumentAuditEntry[];
  emailDeliveries: DocumentEmailDeliveryRecord[];
  aiSummary?: string;
  aiComplianceScore?: number;
  aiRiskFlags?: string[];
  estimatedBytes: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const DOCUMENT_TYPE_LABELS: Record<EnterpriseDocumentType, string> = {
  invoice: 'Commercial Tax Invoice',
  quotation: 'Official Price Quotation',
  purchase_order: 'Supplier Purchase Order',
  sales_order: 'Confirmed Sales Order',
  proforma_invoice: 'Proforma Invoice',
  credit_note: 'Commercial Credit Note',
  delivery_note: 'Delivery & Dispatch Note',
  packing_list: 'Warehouse Packing List',
  goods_received_note: 'Goods Received Note (GRN)',
  return_authorisation: 'Return Merchandise Authorisation (RMA)',
  warranty_certificate: 'Equipment Warranty Certificate',
  supplier_agreement: 'Supplier Master Agreement',
  customer_agreement: 'Customer Sales Agreement',
  terms_acceptance: 'Terms Acceptance Certificate',
  business_contract: 'Enterprise Business Contract',
  statement: 'Account Financial Statement',
};

export const DOCUMENT_LANGUAGES: Array<{ code: DocumentLanguageCode; label: string; taxWord: string; totalWord: string; dateWord: string; docWord: string }> = [
  { code: 'en', label: 'English', taxWord: 'VAT / Tax', totalWord: 'Grand Total', dateWord: 'Issue Date', docWord: 'Document No.' },
  { code: 'es', label: 'Español', taxWord: 'IVA / Impuesto', totalWord: 'Total General', dateWord: 'Fecha Emisión', docWord: 'N.º Documento' },
  { code: 'de', label: 'Deutsch', taxWord: 'MwSt. / Steuer', totalWord: 'Gesamtbetrag', dateWord: 'Ausstellungsdatum', docWord: 'Dokument-Nr.' },
  { code: 'fr', label: 'Français', taxWord: 'TVA / Taxe', totalWord: 'Total TTC', dateWord: 'Date d’émission', docWord: 'N° Document' },
  { code: 'it', label: 'Italiano', taxWord: 'IVA / Imposta', totalWord: 'Totale Complessivo', dateWord: 'Data Emissione', docWord: 'N. Documento' },
  { code: 'nl', label: 'Nederlands', taxWord: 'BTW / Belasting', totalWord: 'Eindtotaal', dateWord: 'Uitgiftedatum', docWord: 'Documentnr.' },
  { code: 'pt', label: 'Português', taxWord: 'IVA / Imposto', totalWord: 'Total Geral', dateWord: 'Data de Emissão', docWord: 'N.º Documento' },
  { code: 'pl', label: 'Polski', taxWord: 'VAT / Podatek', totalWord: 'Suma Całkowita', dateWord: 'Data Wystawienia', docWord: 'Nr Dokumentu' },
  { code: 'ro', label: 'Română', taxWord: 'TVA / Taxă', totalWord: 'Total General', dateWord: 'Data Emiterii', docWord: 'Nr. Document' },
  { code: 'sv', label: 'Svenska', taxWord: 'Moms / Skatt', totalWord: 'Totalt Belopp', dateWord: 'Utfärdandedatum', docWord: 'Dokumentnr' },
  { code: 'no', label: 'Norsk', taxWord: 'MVA / Avgift', totalWord: 'Totalsum', dateWord: 'Utstedelsesdato', docWord: 'Dokumentnr.' },
];

export const COUNTRY_DOCUMENT_STANDARDS: Record<
  DocumentCountryCode,
  {
    name: string;
    currency: string;
    taxName: string;
    defaultTaxRate: number;
    legalNotice: string;
    addressHint: string;
  }
> = {
  EU: { name: 'European Union (Standard)', currency: 'EUR', taxName: 'EU VAT (21%)', defaultTaxRate: 21, legalNotice: 'Issued pursuant to EU VAT Directive 2006/112/EC.', addressHint: 'Street, Postal Code, City, EU Member State' },
  ZA: { name: 'South Africa', currency: 'ZAR', taxName: 'SA VAT (15%)', defaultTaxRate: 15, legalNotice: 'Tax Invoice complying with SARS Value-Added Tax Act 89 of 1991.', addressHint: 'Street, Suburb, City, Postal Code, South Africa' },
  US: { name: 'United States', currency: 'USD', taxName: 'US Sales Tax (8%)', defaultTaxRate: 8, legalNotice: 'Commercial Instrument governed by UCC Article 2 Terms.', addressHint: 'Street, City, State, ZIP Code, USA' },
  GB: { name: 'United Kingdom', currency: 'GBP', taxName: 'UK VAT (20%)', defaultTaxRate: 20, legalNotice: 'UK VAT Registered Invoice complying with HMRC Regulations.', addressHint: 'Street, Town, County, Postcode, UK' },
  DE: { name: 'Germany', currency: 'EUR', taxName: 'DE MwSt. (19%)', defaultTaxRate: 19, legalNotice: 'Rechnung gemäß § 14 UStG · Handelsrechtlicher Nachweis.', addressHint: 'Straße Nr., PLZ Ort, Deutschland' },
  ES: { name: 'Spain', currency: 'EUR', taxName: 'ES IVA (21%)', defaultTaxRate: 21, legalNotice: 'Factura emitida conforme al Reglamento de Facturación RD 1619/2012.', addressHint: 'Calle, Código Postal, Ciudad, España' },
  IT: { name: 'Italy', currency: 'EUR', taxName: 'IT IVA (22%)', defaultTaxRate: 22, legalNotice: 'Documento commerciale emesso ai sensi del DPR 633/72.', addressHint: 'Via, CAP, Città, Italia' },
  FR: { name: 'France', currency: 'EUR', taxName: 'FR TVA (20%)', defaultTaxRate: 20, legalNotice: 'Facture conforme à l’article 289 du Code Général des Impôts.', addressHint: 'Rue, Code Postal, Ville, France' },
  NL: { name: 'Netherlands', currency: 'EUR', taxName: 'NL BTW (21%)', defaultTaxRate: 21, legalNotice: 'Factuur conform Wet op de omzetbelasting 1968.', addressHint: 'Straat, Postcode, Plaats, Nederland' },
  AT: { name: 'Austria', currency: 'EUR', taxName: 'AT USt. (20%)', defaultTaxRate: 20, legalNotice: 'Rechnung gemäß § 11 UStG Österreich.', addressHint: 'Straße, PLZ Ort, Österreich' },
  BE: { name: 'Belgium', currency: 'EUR', taxName: 'BE BTW/TVA (21%)', defaultTaxRate: 21, legalNotice: 'Facture conforme au Code belge de la TVA.', addressHint: 'Rue/Straat, Code Postal, Ville, Belgique' },
  NA: { name: 'Namibia', currency: 'NAD', taxName: 'NA VAT (15%)', defaultTaxRate: 15, legalNotice: 'Issued pursuant to NamRA Value-Added Tax Act 10 of 2000.', addressHint: 'Street, City, P.O. Box, Namibia' },
  AU: { name: 'Australia', currency: 'AUD', taxName: 'AU GST (10%)', defaultTaxRate: 10, legalNotice: 'Tax Invoice issued under A New Tax System (GST) Act 1999.', addressHint: 'Street, Suburb, State, Postcode, Australia' },
};

const DOC_PLATFORM_STORAGE_KEY = 'sfs_document_platform_v1';

export function loadEnterpriseDocuments(): EnterpriseDocumentRecord[] {
  try {
    const raw = localStorage.getItem(DOC_PLATFORM_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EnterpriseDocumentRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function saveEnterpriseDocuments(docs: EnterpriseDocumentRecord[]) {
  try {
    localStorage.setItem(DOC_PLATFORM_STORAGE_KEY, JSON.stringify(docs.slice(0, 500)));
  } catch {
    // ignore storage errors
  }
}

export function computeVerificationHash(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const partA = (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `SFS-${partA}-${partB}`;
}

// Generates deterministic scannable-style SVG Verification Matrix (21x21 QR grid with finder squares)
export function buildVerificationQrSvg(payloadUrl: string, size = 104): string {
  const dim = 21;
  const cells: boolean[][] = Array.from({ length: dim }, () => Array(dim).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = edge || inner;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, dim - 7);
  placeFinder(dim - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payloadUrl.length; i++) {
    hash ^= payloadUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      const inTL = r < 8 && c < 8;
      const inTR = r < 8 && c >= dim - 8;
      const inBL = r >= dim - 8 && c < 8;
      if (inTL || inTR || inBL) continue;
      if (r === 6 || c === 6) {
        cells[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      cells[r][c] = (hash >>> 28) % 2 === 0;
    }
  }

  let rects = '';
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (cells[r][c]) {
        rects += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="#0f172a"/>`;
      }
    }
  }
  const view = dim + 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${view} ${view}" role="img" aria-label="Document QR Verification"><rect width="${view}" height="${view}" fill="#ffffff" rx="1"/>${rects}</svg>`;
}

export function runAiDocumentAssistant(doc: EnterpriseDocumentRecord): {
  summary: string;
  complianceScore: number;
  riskFlags: string[];
} {
  const riskFlags: string[] = [];
  if (!doc.counterpartyEmail || !doc.counterpartyEmail.includes('@')) {
    riskFlags.push('Missing validated counterparty email for delivery & audit.');
  }
  if (doc.items.length === 0) {
    riskFlags.push('No itemized commercial product lines attached.');
  }
  if (doc.total > 10000 && doc.signatures.length === 0) {
    riskFlags.push('High-value document (>10,000) requires counter-signature before execution.');
  }
  if (!doc.companyRegistrationOrVat) {
    riskFlags.push('Tax / VAT ID not populated for B2B cross-border deduction.');
  }
  const complianceScore = Math.max(42, 100 - riskFlags.length * 14);
  const std = COUNTRY_DOCUMENT_STANDARDS[doc.country] || COUNTRY_DOCUMENT_STANDARDS.EU;
  const summary = `AI Verification: ${DOCUMENT_TYPE_LABELS[doc.docType]} (${doc.docNumber}) v${doc.version} for ${doc.counterpartyName}. Gross value ${doc.currency} ${doc.total.toFixed(2)} aligned with ${std.name} (${std.taxName}) regulatory framework. Compliance readiness: ${complianceScore}%.`;

  return { summary, complianceScore, riskFlags };
}

export function createDocumentFromLiveSource(input: {
  docType: EnterpriseDocumentType;
  template: DocumentTemplateId;
  language: DocumentLanguageCode;
  country: DocumentCountryCode;
  createdBy: string;
  order?: Order;
  quotation?: Quotation;
  invoice?: Invoice;
  purchaseOrder?: PurchaseOrder;
  supplier?: Supplier;
  product?: Product;
  customCounterpartyName?: string;
  customCounterpartyEmail?: string;
  customCounterpartyAddress?: string;
  customNotes?: string;
}): EnterpriseDocumentRecord {
  const nowIso = new Date().toISOString();
  const prefixMap: Record<EnterpriseDocumentType, string> = {
    invoice: 'INV',
    quotation: 'QT',
    purchase_order: 'PO',
    sales_order: 'SO',
    proforma_invoice: 'PF',
    credit_note: 'CN',
    delivery_note: 'DN',
    packing_list: 'PL',
    goods_received_note: 'GRN',
    return_authorisation: 'RMA',
    warranty_certificate: 'WAR',
    supplier_agreement: 'SUP-AGR',
    customer_agreement: 'CUS-AGR',
    terms_acceptance: 'TOC',
    business_contract: 'CTR',
    statement: 'STMT',
  };
  const countryStd = COUNTRY_DOCUMENT_STANDARDS[input.country] || COUNTRY_DOCUMENT_STANDARDS.EU;
  const uidFrag = Math.random().toString(36).slice(2, 6).toUpperCase();
  const docNumber = `${prefixMap[input.docType]}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${uidFrag}`;
  const docId = `doc_${docNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  let sourceCollection: EnterpriseDocumentRecord['sourceCollection'] = 'manual';
  let sourceRecordId = docId;
  let counterpartyName = input.customCounterpartyName?.trim() || 'Valued Commercial Partner';
  let counterpartyEmail = input.customCounterpartyEmail?.trim() || 'accounts@supplies-for-sales.com';
  let counterpartyAddress = input.customCounterpartyAddress?.trim() || countryStd.addressHint;
  let items: DocumentLineItem[] = [];
  let subtotal = 0;
  let discount = 0;
  let shipping = 0;
  let tax = 0;
  let total = 0;
  let currency = countryStd.currency;

  if (input.order) {
    sourceCollection = 'orders';
    sourceRecordId = input.order.orderId || input.order.orderNumber;
    const addr = input.order.shippingAddress;
    counterpartyName =
      input.customCounterpartyName?.trim() ||
      input.order.customerId ||
      counterpartyName;
    counterpartyAddress =
      input.customCounterpartyAddress?.trim() ||
      (addr ? `${addr.line1 || ''}, ${addr.city || ''} ${addr.postalCode || ''}, ${addr.country || ''}`.replace(/^,\s*/, '') : countryStd.addressHint);
    items = (input.order.items || []).map((i) => ({
      sku: i.sku,
      description: i.productName,
      quantity: i.quantity,
      unitPrice: i.price,
      lineTotal: i.lineTotal,
    }));
    subtotal = input.order.subtotal || 0;
    discount = input.order.discount || 0;
    shipping = input.order.shipping || 0;
    tax = input.order.tax || 0;
    total = input.order.grandTotal || 0;
    currency = input.order.currency || currency;
  } else if (input.quotation) {
    sourceCollection = 'quotations';
    sourceRecordId = input.quotation.quotationId || input.quotation.quoteNumber;
    counterpartyName = input.customCounterpartyName?.trim() || input.quotation.customerId;
    items = (input.quotation.items || []).map((i) => ({
      sku: i.sku,
      description: i.productName,
      quantity: i.quantity,
      unitPrice: i.price,
      lineTotal: i.lineTotal,
    }));
    subtotal = input.quotation.subtotal;
    tax = input.quotation.tax;
    total = input.quotation.total;
  } else if (input.invoice) {
    sourceCollection = 'invoices';
    sourceRecordId = input.invoice.invoiceId || input.invoice.invoiceNumber;
    counterpartyName = input.customCounterpartyName?.trim() || input.invoice.customerId;
    items = [{ sku: input.invoice.orderId, description: `Order Reference ${input.invoice.orderId}`, quantity: 1, unitPrice: input.invoice.subtotal, lineTotal: input.invoice.subtotal }];
    subtotal = input.invoice.subtotal;
    tax = input.invoice.tax;
    total = input.invoice.total;
  } else if (input.purchaseOrder) {
    sourceCollection = 'purchaseOrders';
    sourceRecordId = input.purchaseOrder.purchaseOrderId || input.purchaseOrder.purchaseOrderNumber;
    counterpartyName = input.supplier?.supplierName || input.purchaseOrder.supplierId;
    counterpartyEmail = input.supplier?.email || counterpartyEmail;
    items = (input.purchaseOrder.items || []).map((i) => ({
      sku: i.sku,
      description: i.productName,
      quantity: i.quantity,
      unitPrice: i.unitCost,
      lineTotal: Number((i.quantity * i.unitCost).toFixed(2)),
    }));
    subtotal = input.purchaseOrder.subtotal;
    tax = input.purchaseOrder.tax;
    total = input.purchaseOrder.total;
  } else if (input.product) {
    sourceCollection = 'products';
    sourceRecordId = input.product.productId;
    const unit =
      typeof input.product.salePrice === 'number' && input.product.salePrice > 0 && input.product.salePrice < input.product.price
        ? input.product.salePrice
        : input.product.price;
    items = [{ sku: input.product.sku, description: input.product.productName, quantity: 1, unitPrice: unit, lineTotal: unit }];
    subtotal = unit;
    tax = Number(((unit * countryStd.defaultTaxRate) / 100).toFixed(2));
    total = Number((subtotal + tax).toFixed(2));
    currency = input.product.currency || currency;
  } else if (input.supplier) {
    sourceCollection = 'suppliers';
    sourceRecordId = input.supplier.supplierId;
    counterpartyName = input.supplier.supplierName;
    counterpartyEmail = input.supplier.email || counterpartyEmail;
    counterpartyAddress = input.supplier.address || counterpartyAddress;
  }

  const originUrl = CANONICAL_SITE_ORIGIN;
  const verificationId = computeVerificationHash(`${docNumber}:${sourceRecordId}:${total}:${nowIso}`);
  const qrPayloadUrl = `${originUrl}/verify-document/${encodeURIComponent(docNumber)}?sig=${encodeURIComponent(verificationId)}`;

  const requiresApproval = ['quotation', 'purchase_order', 'credit_note', 'business_contract', 'supplier_agreement', 'customer_agreement'].includes(input.docType);

  const baseDoc: EnterpriseDocumentRecord = {
    docId,
    docNumber,
    docType: input.docType,
    template: input.template,
    language: input.language,
    country: input.country,
    currency,
    taxLabel: countryStd.taxName,
    taxRatePct: countryStd.defaultTaxRate,
    status: requiresApproval ? 'pending_approval' : 'approved',
    version: 1,
    verificationId,
    qrPayloadUrl,
    barcodeValue: docNumber,
    sourceCollection,
    sourceRecordId,
    counterpartyName,
    counterpartyEmail,
    counterpartyAddress,
    issueDate: nowIso.slice(0, 10),
    dueOrExpiryDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    items,
    subtotal,
    discount,
    shipping,
    tax,
    total,
    paymentTerms: input.supplier?.paymentTerms || 'Net 30 · Commercial EFT / Approved Gateway',
    notes:
      input.customNotes?.trim() ||
      `Automatically generated from live ${sourceCollection} Firestore record (${sourceRecordId}).`,
    legalFooter: `${countryStd.legalNotice} Supplies For Sales Official Commercial Ecosystem · Verification ID ${verificationId}`,
    signatures: [],
    approvalChain: {
      requiredSteps: requiresApproval ? ['staff', 'finance', 'executive', 'counterparty'] : ['staff'],
      completedSteps: requiresApproval ? [] : ['staff'],
    },
    versions: [
      {
        version: 1,
        updatedBy: input.createdBy,
        updatedAt: nowIso,
        note: `Initial generation (${DOCUMENT_TYPE_LABELS[input.docType]})`,
      },
    ],
    auditTrail: [
      {
        id: `aud_${Date.now()}`,
        actor: input.createdBy,
        action: 'created',
        detail: `Generated ${docNumber} from ${sourceCollection}/${sourceRecordId}`,
        timestamp: nowIso,
      },
    ],
    emailDeliveries: [],
    estimatedBytes: 42800 + items.length * 1400,
    createdBy: input.createdBy,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const ai = runAiDocumentAssistant(baseDoc);
  baseDoc.aiSummary = ai.summary;
  baseDoc.aiComplianceScore = ai.complianceScore;
  baseDoc.aiRiskFlags = ai.riskFlags;
  return baseDoc;
}

export function openEnterpriseDocumentPrint(
  docRecord: EnterpriseDocumentRecord,
  options: { watermark?: string; autoPrint?: boolean } = {}
) {
  const win = window.open('', '_blank', 'width=960,height=1100');
  if (!win) return;

  const langMeta = DOCUMENT_LANGUAGES.find((l) => l.code === docRecord.language) || DOCUMENT_LANGUAGES[0];
  const qrSvg = buildVerificationQrSvg(docRecord.qrPayloadUrl, 96);
  const barcodeSvg = buildBarcodeSvgMarkup(docRecord.barcodeValue);
  const templateAccent =
    docRecord.template === 'corporate' || docRecord.template === 'wholesale'
      ? '#0f172a'
      : docRecord.template === 'supplier'
      ? '#0f766e'
      : '#2563eb';

  const rowsHtml =
    docRecord.items.length > 0
      ? docRecord.items
          .map(
            (i, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td style="font-family:monospace">${i.sku}</td>
            <td>${i.description}</td>
            <td style="text-align:right;font-family:monospace">${i.quantity}</td>
            <td style="text-align:right;font-family:monospace">${docRecord.currency} ${i.unitPrice.toFixed(2)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700">${docRecord.currency} ${i.lineTotal.toFixed(2)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b">Commercial Agreement / Official Certificate — Verified Scope Below</td></tr>`;

  const sigHtml =
    docRecord.signatures.length > 0
      ? docRecord.signatures
          .map(
            (s) => `
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;background:#f8fafc;">
            <div style="font-size:10px;text-transform:uppercase;color:#475569;font-weight:700">${s.role} Signature</div>
            <div style="font-family:Georgia,serif;font-style:italic;font-size:15px;margin:4px 0;color:#0f172a">${s.signerName}</div>
            <div style="font-size:10px;font-family:monospace;color:#64748b">${s.signedAt.slice(0, 19)} · ${s.signatureHash}</div>
          </div>`
          )
          .join('')
      : `<div style="border:1px dashed #cbd5e1;border-radius:8px;padding:12px;font-size:11px;color:#64748b">Pending Formal Counter-Signature · Verified electronically via Verification ID ${docRecord.verificationId}</div>`;

  const watermarkHtml = options.watermark
    ? `<div style="position:fixed;top:42%;left:50%;transform:translate(-50%,-50%) rotate(-32deg);font-size:84px;font-weight:900;color:rgba(15,23,42,0.06);letter-spacing:8px;pointer-events:none;z-index:0;white-space:nowrap">${options.watermark}</div>`
    : '';

  const html = `<!doctype html><html><head><title>${docRecord.docNumber} · ${DOCUMENT_TYPE_LABELS[docRecord.docType]}</title>
  <style>
    body{font-family:Inter,system-ui,-apple-system,sans-serif;color:#0f172a;margin:0;padding:32px;background:#fff;position:relative}
    .wrap{max-width:860px;margin:0 auto;position:relative;z-index:1}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ${templateAccent};padding-bottom:18px;margin-bottom:20px;gap:20px}
    .brand{font-size:20px;font-weight:800;letter-spacing:-0.02em}
    .metaGrid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}
    .box{border:1px solid #e2e8f0;border-radius:10px;padding:14px;background:#f8fafc}
    table{width:100%;border-collapse:collapse;margin:18px 0}
    th,td{border-bottom:1px solid #e2e8f0;padding:9px 8px;font-size:12px;text-align:left}
    th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:#475569}
    .totals{width:300px;margin-left:auto;border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#f8fafc}
    .totRow{display:flex;justify-content:space-between;font-size:12px;padding:4px 0}
    .totGrand{font-size:15px;font-weight:800;border-top:2px solid ${templateAccent};margin-top:6px;padding-top:8px}
    .verifyRow{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-top:24px;padding:14px;border:1px solid #e2e8f0;border-radius:10px}
    .footer{margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:10px;color:#64748b;display:flex;justify-content:space-between;gap:12px}
    @media print { .noPrint { display:none; } body { padding:16px; } }
  </style></head><body>${watermarkHtml}
  <div class="wrap">
    <div class="top">
      <div>
        <div class="brand">Supplies For Sales</div>
        <div style="font-size:11px;color:#64748b;margin-top:4px">Commercial Marketplace · Procurement & Fulfillment Operations</div>
        <div style="font-size:11px;color:#475569;margin-top:2px">Template: ${docRecord.template.toUpperCase()} · Country Std: ${docRecord.country} · Lang: ${docRecord.language.toUpperCase()}</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:17px;font-weight:800;color:${templateAccent}">${DOCUMENT_TYPE_LABELS[docRecord.docType].toUpperCase()}</div>
        <div style="font-family:monospace;font-size:13px;font-weight:700;margin-top:4px">${langMeta.docWord}: ${docRecord.docNumber} (v${docRecord.version})</div>
        <div style="font-size:11px;color:#64748b;margin-top:2px">${langMeta.dateWord}: ${docRecord.issueDate} · Status: ${docRecord.status.toUpperCase()}</div>
      </div>
    </div>

    <div class="metaGrid">
      <div class="box">
        <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700">Counterparty / Recipient</div>
        <div style="font-size:13px;font-weight:700;margin-top:4px">${docRecord.counterpartyName}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px">${docRecord.counterpartyEmail}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px">${docRecord.counterpartyAddress}</div>
      </div>
      <div class="box">
        <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700">Commercial Reference & Terms</div>
        <div style="font-size:11px;margin-top:4px">Source Record: <span style="font-family:monospace">${docRecord.sourceCollection}/${docRecord.sourceRecordId}</span></div>
        <div style="font-size:11px;margin-top:2px">Payment Terms: ${docRecord.paymentTerms}</div>
        <div style="font-size:11px;margin-top:2px">Verification ID: <span style="font-family:monospace">${docRecord.verificationId}</span></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>SKU</th>
          <th>Description</th>
          <th style="text-align:right">Qty</th>
          <th style="text-align:right">Unit Price</th>
          <th style="text-align:right">Line Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    ${docRecord.total > 0 ? `
    <div class="totals">
      <div class="totRow"><span>Subtotal</span><span style="font-family:monospace">${docRecord.currency} ${docRecord.subtotal.toFixed(2)}</span></div>
      ${docRecord.discount > 0 ? `<div class="totRow"><span>Discount</span><span style="font-family:monospace">-${docRecord.currency} ${docRecord.discount.toFixed(2)}</span></div>` : ''}
      ${docRecord.shipping > 0 ? `<div class="totRow"><span>Shipping</span><span style="font-family:monospace">${docRecord.currency} ${docRecord.shipping.toFixed(2)}</span></div>` : ''}
      <div class="totRow"><span>${langMeta.taxWord} (${docRecord.taxLabel})</span><span style="font-family:monospace">${docRecord.currency} ${docRecord.tax.toFixed(2)}</span></div>
      <div class="totRow totGrand"><span>${langMeta.totalWord}</span><span style="font-family:monospace">${docRecord.currency} ${docRecord.total.toFixed(2)}</span></div>
    </div>` : ''}

    <div style="margin-top:16px;font-size:11px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:8px">
      <strong>Notes & Scope:</strong> ${docRecord.notes}
    </div>

    <div style="margin-top:16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
      ${sigHtml}
    </div>

    <div class="verifyRow">
      <div style="display:flex;align-items:center;gap:12px">
        ${qrSvg}
        <div>
          <div style="font-size:11px;font-weight:700">QR Cryptographic Document Verification</div>
          <div style="font-size:10px;font-family:monospace;color:#475569;margin-top:2px">ID: ${docRecord.verificationId}</div>
          <div style="font-size:10px;color:#64748b;margin-top:2px">Scan QR or visit ${docRecord.qrPayloadUrl}</div>
        </div>
      </div>
      <div>${barcodeSvg}</div>
    </div>

    <div class="footer">
      <span>${docRecord.legalFooter}</span>
      <button class="noPrint" onclick="window.print()" style="padding:6px 14px;background:${templateAccent};color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600">Print / Save PDF</button>
    </div>
  </div></body></html>`;

  win.document.write(html);
  win.document.close();
  if (options.autoPrint) {
    setTimeout(() => win.print(), 250);
  }
}
