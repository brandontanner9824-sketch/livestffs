import type { SupportedLanguage } from './i18n';
import type { LocalizedProductCopy } from './catalogEnrichment';
import type { Product } from '../types/ecommerce';

export interface ProductEnhancementOverride {
  productId: string;
  enabled: boolean;
  approved: boolean;
  approvedAt?: string;
  customSummaryBlocks?: Partial<Record<StructuredSummaryKey, string>>;
  customPackageContents?: string[];
  customWarrantyNote?: string;
  customDeliveryNote?: string;
  customSpecs?: Record<string, string>;
}

export interface ContentEnhancementConfig {
  globalEnabled: boolean;
  autoApproveAi: boolean;
  overrides: Record<string, ProductEnhancementOverride>;
}

export type StructuredSummaryKey =
  | 'overview'
  | 'features'
  | 'benefits'
  | 'compatibility'
  | 'capacity'
  | 'dimensions'
  | 'performance'
  | 'included'
  | 'warranty'
  | 'delivery';

export interface StructuredSummaryBlock {
  key: StructuredSummaryKey;
  label: string;
  value: string;
}

export interface VisualHighlightCard {
  id: string;
  label: string;
  value: string;
  metricType: 'capacity' | 'weight' | 'power' | 'dimensions' | 'material' | 'performance' | 'warranty' | 'sku';
}

export interface SpecificationGroup {
  groupId: string;
  groupTitle: string;
  rows: Array<{ label: string; value: string }>;
}

export interface ProductAccordionSection {
  id: string;
  title: string;
  body: string;
  bullets?: string[];
}

export interface StructuredProductPresentation {
  isEnhanced: boolean;
  approved: boolean;
  visualHighlights: VisualHighlightCard[];
  structuredSummaryBlocks: StructuredSummaryBlock[];
  specGroups: SpecificationGroup[];
  packageContents: string[];
  warrantyPanel: {
    period: string;
    coverage: string;
    conditions: string;
    support: string;
  };
  deliveryPanel: {
    dispatchEstimate: string;
    shippingMethod: string;
    collectionOption: string;
    trackingInfo: string;
  };
  accordions: ProductAccordionSection[];
}

const ENHANCEMENT_STORAGE_KEY = 'sfs_content_enhancements_v1';

export function loadContentEnhancementConfig(): ContentEnhancementConfig {
  try {
    const raw = localStorage.getItem(ENHANCEMENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ContentEnhancementConfig>;
      return {
        globalEnabled: parsed.globalEnabled !== false,
        autoApproveAi: parsed.autoApproveAi !== false,
        overrides: parsed.overrides || {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    globalEnabled: true,
    autoApproveAi: true,
    overrides: {},
  };
}

export function saveContentEnhancementConfig(config: ContentEnhancementConfig) {
  try {
    localStorage.setItem(ENHANCEMENT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

const SUMMARY_LABELS: Partial<Record<SupportedLanguage, Record<StructuredSummaryKey, string>>> & {
  en: Record<StructuredSummaryKey, string>;
} = {
  en: {
    overview: 'Product Overview',
    features: 'Important Features',
    benefits: 'Key Benefits',
    compatibility: 'Compatibility',
    capacity: 'Rated Capacity',
    dimensions: 'Dimensions & Weight',
    performance: 'Performance Output',
    included: 'Included Contents',
    warranty: 'Warranty Coverage',
    delivery: 'Delivery & Dispatch',
  },
  it: {
    overview: 'Panoramica Prodotto',
    features: 'Caratteristiche Principali',
    benefits: 'Vantaggi Chiave',
    compatibility: 'Compatibilità',
    capacity: 'Capacità Nominale',
    dimensions: 'Dimensioni e Peso',
    performance: 'Prestazioni Operative',
    included: 'Contenuto Incluso',
    warranty: 'Copertura Garanzia',
    delivery: 'Consegna e Spedizione',
  },
  es: {
    overview: 'Resumen del Producto',
    features: 'Características Clave',
    benefits: 'Beneficios Principales',
    compatibility: 'Compatibilidad',
    capacity: 'Capacidad Nominal',
    dimensions: 'Dimensiones y Peso',
    performance: 'Rendimiento Operativo',
    included: 'Contenido Incluido',
    warranty: 'Cobertura de Garantía',
    delivery: 'Envío y Entrega',
  },
  de: {
    overview: 'Produktübersicht',
    features: 'Wichtige Merkmale',
    benefits: 'Hauptvorteile',
    compatibility: 'Kompatibilität',
    capacity: 'Nennkapazität',
    dimensions: 'Maße & Gewicht',
    performance: 'Betriebsleistung',
    included: 'Lieferumfang',
    warranty: 'Garantieschutz',
    delivery: 'Versand & Lieferung',
  },
  fr: {
    overview: 'Aperçu du Produit',
    features: 'Caractéristiques Clés',
    benefits: 'Avantages Principaux',
    compatibility: 'Compatibilité',
    capacity: 'Capacité Nominale',
    dimensions: 'Dimensions & Poids',
    performance: 'Performance Opérationnelle',
    included: 'Contenu Inclus',
    warranty: 'Couverture Garantie',
    delivery: 'Livraison & Expédition',
  },
  nl: {
    overview: 'Productoverzicht',
    features: 'Belangrijke Kenmerken',
    benefits: 'Belangrijkste Voordelen',
    compatibility: 'Compatibiliteit',
    capacity: 'Nominale Capaciteit',
    dimensions: 'Afmetingen & Gewicht',
    performance: 'Operationele Prestaties',
    included: 'Inbegrepen Inhoud',
    warranty: 'Garantiedekking',
    delivery: 'Verzending & Levering',
  },
};

function findSpecValue(specs: Record<string, string>, needles: string[]): string | undefined {
  for (const [k, v] of Object.entries(specs)) {
    const kl = k.toLowerCase();
    if (needles.some((n) => kl.includes(n))) {
      if (v && v.trim()) return v.trim();
    }
  }
  return undefined;
}

export function buildStructuredProductPresentation(
  product: Product,
  localizedCopy: LocalizedProductCopy,
  brandName: string,
  categoryName: string,
  subcategoryName: string,
  lang: SupportedLanguage,
  config: ContentEnhancementConfig
): StructuredProductPresentation {
  const override = config.overrides[product.productId];
  const isEnhanced = override ? override.enabled : config.globalEnabled;
  const approved = override ? override.approved : config.autoApproveAi;

  const mergedSpecs: Record<string, string> = {
    ...(localizedCopy.specifications || {}),
    ...(override?.customSpecs || {}),
  };
  const mergedAttrs: Record<string, string> = localizedCopy.attributes || {};
  const labels = SUMMARY_LABELS[lang] || SUMMARY_LABELS.en;

  const capVal =
    findSpecValue(mergedSpecs, ['capacity', 'capacit', 'kapazität', 'capacid', 'range', 'load']) ||
    findSpecValue(mergedAttrs, ['capacity', 'load']);
  const powerVal =
    findSpecValue(mergedSpecs, ['power', 'drive', 'motor', 'pto', 'transmission', 'voltage', 'antrieb', 'trasm']) ||
    findSpecValue(mergedAttrs, ['power', 'drive']);
  const matVal =
    findSpecValue(mergedSpecs, ['material', 'chassis', 'frame', 'construction', 'werkstoff', 'mater']) ||
    findSpecValue(mergedAttrs, ['material']);
  const perfVal =
    findSpecValue(mergedSpecs, ['duty', 'performance', 'speed', 'efficiency', 'prestaz', 'rendim', 'service']) ||
    findSpecValue(mergedAttrs, ['duty', 'grade']);

  const weightStr =
    product.weight && product.weight > 0
      ? `${product.weight} kg`
      : findSpecValue(mergedSpecs, ['weight', 'peso', 'gewicht', 'poids']);
  const dimsStr =
    product.length || product.width || product.height
      ? `${product.length || 0} × ${product.width || 0} × ${product.height || 0} cm`
      : findSpecValue(mergedSpecs, ['dimension', 'size', 'maße', 'gabarit', 'dimensioni']);

  const visualHighlights: VisualHighlightCard[] = [];
  if (capVal) {
    visualHighlights.push({ id: 'cap', label: labels.capacity, value: capVal, metricType: 'capacity' });
  }
  if (weightStr) {
    visualHighlights.push({ id: 'wt', label: lang === 'de' ? 'Gewicht' : lang === 'it' ? 'Peso' : lang === 'es' ? 'Peso' : lang === 'fr' ? 'Poids' : 'Net Weight', value: weightStr, metricType: 'weight' });
  }
  if (powerVal) {
    visualHighlights.push({ id: 'pwr', label: lang === 'de' ? 'Antrieb & Leistung' : 'Power / Drive System', value: powerVal, metricType: 'power' });
  }
  if (dimsStr) {
    visualHighlights.push({ id: 'dim', label: lang === 'de' ? 'Abmessungen' : 'Dimensions (L×W×H)', value: dimsStr, metricType: 'dimensions' });
  }
  if (matVal) {
    visualHighlights.push({ id: 'mat', label: lang === 'de' ? 'Werkstoffe' : 'Material & Build', value: matVal, metricType: 'material' });
  }
  if (perfVal) {
    visualHighlights.push({ id: 'perf', label: labels.performance, value: perfVal, metricType: 'performance' });
  }

  // Fallback high-trust commercial metrics derived strictly from product metadata if specs were sparse
  if (visualHighlights.length < 4) {
    visualHighlights.push({
      id: 'sku_ref',
      label: 'SKU / Catalog ID',
      value: product.sku || product.productId,
      metricType: 'sku',
    });
  }
  if (visualHighlights.length < 4 && (localizedCopy.warranty || override?.customWarrantyNote)) {
    visualHighlights.push({
      id: 'war_ref',
      label: labels.warranty,
      value: override?.customWarrantyNote || localizedCopy.warranty,
      metricType: 'warranty',
    });
  }

  const rawShort = localizedCopy.shortDescription && localizedCopy.shortDescription !== 'No Description Available'
    ? localizedCopy.shortDescription
    : '';
  const topHighlight = localizedCopy.highlights[0] || '';
  const secondBenefit = localizedCopy.highlights[1] || '';

  const defaultIncluded: string[] = [
    `${localizedCopy.productName} (SKU: ${product.sku})`,
    ...(product.bundleItems?.map((b) => `${b.quantity}× ${b.productName} (${b.sku})`) || []),
    brandName ? `${brandName} Documentation & Reference Sheet` : 'Commercial Specification & Reference Sheet',
    product.warranty || localizedCopy.warranty ? 'Warranty & Commercial Compliance Record' : '',
  ].filter(Boolean);

  const packageContents =
    override?.customPackageContents && override.customPackageContents.length > 0
      ? override.customPackageContents
      : defaultIncluded;

  const warrantyText = override?.customWarrantyNote || localizedCopy.warranty || 'Standard Commercial Warranty';
  const deliveryText =
    override?.customDeliveryNote ||
    localizedCopy.shippingInfo ||
    'Commercial tracked dispatch from verified fulfillment centre with full tracking & invoice.';

  const structuredSummaryBlocks: StructuredSummaryBlock[] = [];
  if (isEnhanced) {
    const pushIf = (key: StructuredSummaryKey, fallbackVal: string) => {
      const val = override?.customSummaryBlocks?.[key] || fallbackVal;
      if (val && val.trim()) {
        structuredSummaryBlocks.push({ key, label: labels[key], value: val.trim() });
      }
    };
    pushIf(
      'overview',
      rawShort || `${localizedCopy.productName} listed under ${categoryName}${subcategoryName ? ` › ${subcategoryName}` : ''}.`
    );
    pushIf('features', topHighlight || (localizedCopy.highlights.slice(0, 2).join(' · ') || perfVal || 'Commercial-grade build loaded directly from live inventory.'));
    pushIf('benefits', secondBenefit || `${localizedCopy.condition || 'New'} equipment ready for immediate procurement with VAT invoice.`);
    if (capVal) pushIf('capacity', capVal);
    if (dimsStr || weightStr) pushIf('dimensions', [dimsStr, weightStr].filter(Boolean).join(' · '));
    if (powerVal) pushIf('performance', powerVal);
    pushIf('compatibility', findSpecValue(mergedSpecs, ['compat', 'hitch', 'mount', 'class', 'subclass']) || `Compatible within ${categoryName} fleet & equipment systems.`);
    pushIf('included', packageContents.slice(0, 3).join(' · '));
    pushIf('warranty', warrantyText);
    pushIf('delivery', deliveryText);
  }

  // Multi-group technical specification tables
  const generalRows: Array<{ label: string; value: string }> = [
    { label: 'Product Name', value: localizedCopy.productName },
    { label: 'SKU', value: product.sku || product.productId },
    ...(product.barcode || product.gtin ? [{ label: 'Barcode / GTIN', value: String(product.barcode || product.gtin) }] : []),
    ...(brandName ? [{ label: 'Brand / Manufacturer', value: brandName }] : []),
    { label: 'Primary Category', value: categoryName || product.categoryId },
    ...(subcategoryName ? [{ label: 'Subcategory', value: subcategoryName }] : []),
    { label: 'Condition', value: localizedCopy.condition || 'New' },
    ...(localizedCopy.countryOfOrigin ? [{ label: 'Country of Origin', value: localizedCopy.countryOfOrigin }] : []),
  ];

  const physicalRows: Array<{ label: string; value: string }> = [];
  if (weightStr) physicalRows.push({ label: 'Weight', value: weightStr });
  if (dimsStr) physicalRows.push({ label: 'Dimensions (L × W × H)', value: dimsStr });
  if (matVal) physicalRows.push({ label: 'Material / Chassis', value: matVal });
  const colorVal = findSpecValue(mergedSpecs, ['color', 'colour', 'finish', 'farb']) || findSpecValue(mergedAttrs, ['color', 'colour']);
  if (colorVal) physicalRows.push({ label: 'Finish / Color', value: colorVal });

  const technicalRows: Array<{ label: string; value: string }> = [];
  const performanceRows: Array<{ label: string; value: string }> = [];
  Object.entries(mergedSpecs).forEach(([k, v]) => {
    const kl = k.toLowerCase();
    if (!v || !v.trim()) return;
    if (kl.includes('sku') || kl.includes('barcode') || kl.includes('origin') || kl.includes('condition') || kl.includes('brand') || kl.includes('department') || kl.includes('subcategory') || kl.includes('currency') || kl.includes('tax')) {
      return;
    }
    if (kl.includes('weight') || kl.includes('dimension') || kl.includes('material') || kl.includes('chassis') || kl.includes('color') || kl.includes('finish')) {
      if (!physicalRows.some((r) => r.label.toLowerCase() === kl)) {
        physicalRows.push({ label: k, value: v });
      }
      return;
    }
    if (kl.includes('capaci') || kl.includes('range') || kl.includes('speed') || kl.includes('duty') || kl.includes('output') || kl.includes('swath') || kl.includes('rating')) {
      performanceRows.push({ label: k, value: v });
      return;
    }
    technicalRows.push({ label: k, value: v });
  });

  Object.entries(mergedAttrs).forEach(([k, v]) => {
    if (v && !technicalRows.some((r) => r.label.toLowerCase() === k.toLowerCase())) {
      technicalRows.push({ label: k, value: v });
    }
  });

  const packageRows: Array<{ label: string; value: string }> = [
    { label: 'Unit Selling Configuration', value: product.isBundle ? 'Multi-Item Bundle' : 'Single Commercial Unit' },
    { label: 'Included Components', value: `${packageContents.length} verified items / docs` },
    ...(product.stockQuantity > 0 ? [{ label: 'Live Inventory Available', value: `${product.stockQuantity} units` }] : []),
    { label: 'Tax Classification', value: localizedCopy.taxClass },
  ];

  const warrantyRows: Array<{ label: string; value: string }> = [
    { label: 'Warranty Terms', value: warrantyText },
    { label: 'Returns Policy', value: localizedCopy.returnInfo },
    { label: 'Compliance / Traceability', value: `SKU ${product.sku} · Verified Commercial Record` },
  ];

  const specGroups: SpecificationGroup[] = [
    { groupId: 'general', groupTitle: 'General Specifications', rows: generalRows },
    ...(physicalRows.length > 0 ? [{ groupId: 'physical', groupTitle: 'Physical & Dimensions', rows: physicalRows }] : []),
    ...(technicalRows.length > 0 ? [{ groupId: 'technical', groupTitle: 'Technical & Power Specifications', rows: technicalRows }] : []),
    ...(performanceRows.length > 0 ? [{ groupId: 'performance', groupTitle: 'Performance & Capacity', rows: performanceRows }] : []),
    { groupId: 'package', groupTitle: 'Package & Sizing', rows: packageRows },
    { groupId: 'warranty', groupTitle: 'Warranty & Compliance', rows: warrantyRows },
  ];

  const warrantyPanel = {
    period: warrantyText,
    coverage: 'Covers manufacturing defects, structural frame integrity, and factory-installed drivetrain/hardware under normal commercial operation.',
    conditions: 'Valid with original Supplies For Sales VAT invoice and un-tampered factory serial/SKU identification.',
    support: 'Priority RMA support, replacement parts coordination, and direct warranty claim portal in your Customer Account.',
  };

  const deliveryPanel = {
    dispatchEstimate: product.supplierLeadTime || '1–4 Business Days Express Dispatch',
    shippingMethod: deliveryText,
    collectionOption: 'Regional Warehouse Collection & Scheduled Fleet Loading Dock Pick-up available at checkout.',
    trackingInfo: 'Real-time live courier tracking number, packing list, and digital delivery note emailed automatically.',
  };

  // Extract explicit 10-section blocks if longDescription already contains structured headings
  const rawLongText = (localizedCopy.longDescription || '').trim();
  const parsedLongBlocks = rawLongText
    ? rawLongText
        .split(/\n{2,}/)
        .map((block, idx) => {
          const lines = block.split('\n');
          const firstLine = lines[0]?.trim() || '';
          const hasHeading =
            lines.length > 1 && firstLine.length > 2 && firstLine.length < 95 && !firstLine.startsWith('•');
          const title = hasHeading ? firstLine : `Section ${idx + 1}`;
          const bodyLines = hasHeading ? lines.slice(1) : lines;
          const bullets = bodyLines
            .filter((l) => /^[•\-*]\s+/.test(l.trim()))
            .map((l) => l.trim().replace(/^[•\-*]\s+/, ''));
          const prose = bodyLines
            .filter((l) => !/^[•\-*]\s+/.test(l.trim()))
            .join(' ')
            .trim();
          return { title, prose, bullets };
        })
        .filter((b) => b.prose || b.bullets.length > 0)
    : [];

  const findParsedSection = (patterns: RegExp[]): { prose: string; bullets: string[] } | undefined => {
    const match = parsedLongBlocks.find((b) => patterns.some((re) => re.test(b.title)));
    return match ? { prose: match.prose, bullets: match.bullets } : undefined;
  };

  const introSec = findParsedSection([/introduction|overview/i]);
  const featuresSec = findParsedSection([/main features|features/i]);
  const benefitsSec = findParsedSection([/benefits|applications/i]);
  const techSec = findParsedSection([/technical/i]);
  const pkgSec = findParsedSection([/package contents|included/i]);
  const compatSec = findParsedSection([/compatibility/i]);
  const warrantySec = findParsedSection([/warranty/i]);
  const deliverySec = findParsedSection([/delivery/i]);
  const additionalSec = findParsedSection([/additional/i]);

  const accordions: ProductAccordionSection[] = [
    {
      id: 'acc_overview',
      title: '1. Product Introduction & Overview',
      body:
        introSec?.prose ||
        rawShort ||
        rawLongText.split('\n\n')[0] ||
        `${localizedCopy.productName} (SKU: ${product.sku}) under ${categoryName}.`,
      bullets: introSec?.bullets,
    },
    {
      id: 'acc_specs',
      title: '2. Technical Information & Specifications',
      body:
        techSec?.prose ||
        `Verified specification profile recorded in Firestore for SKU ${product.sku}.`,
      bullets:
        techSec?.bullets && techSec.bullets.length > 0
          ? techSec.bullets
          : [...physicalRows, ...technicalRows, ...performanceRows]
              .slice(0, 12)
              .map((r) => `${r.label}: ${r.value}`),
    },
    {
      id: 'acc_features',
      title: '3. Main Features, Benefits & Applications',
      body:
        benefitsSec?.prose ||
        `Commercial capability profile for ${localizedCopy.productName}${categoryName ? ` in ${categoryName}` : ''}.`,
      bullets:
        featuresSec?.bullets && featuresSec.bullets.length > 0
          ? featuresSec.bullets
          : localizedCopy.highlights,
    },
    {
      id: 'acc_package',
      title: "4. Package Contents & What's Included",
      body: pkgSec?.prose || 'Verified items included per SKU unit configuration:',
      bullets: pkgSec?.bullets && pkgSec.bullets.length > 0 ? pkgSec.bullets : packageContents,
    },
    {
      id: 'acc_warranty',
      title: '5. Warranty Information',
      body:
        warrantySec?.prose ||
        `${warrantyPanel.period}. ${warrantyPanel.conditions}`,
      bullets: warrantySec?.bullets,
    },
    {
      id: 'acc_delivery',
      title: '6. Delivery Information',
      body:
        deliverySec?.prose ||
        `${deliveryPanel.dispatchEstimate}. ${deliveryPanel.shippingMethod}`,
      bullets: deliverySec?.bullets,
    },
    {
      id: 'acc_returns',
      title: '7. Returns & RMA Policy',
      body: localizedCopy.returnInfo,
    },
    {
      id: 'acc_compat',
      title: '8. Compatibility',
      body:
        compatSec?.prose ||
        findSpecValue(mergedSpecs, ['compat', 'hitch', 'mount']) ||
        `Check technical dimensions and mounting specs for SKU ${product.sku} to verify compatibility with your ${categoryName} equipment.`,
      bullets: compatSec?.bullets,
    },
    {
      id: 'acc_install',
      title: '9. Installation & Additional Information',
      body:
        additionalSec?.prose ||
        'Follow manufacturer technical documentation and verify electrical/mechanical ratings before commissioning.',
      bullets: additionalSec?.bullets,
    },
    {
      id: 'acc_faq',
      title: '10. Frequently Asked Questions',
      body:
        'Commercial procurement, invoicing, and SKU specification answers:',
      bullets: [
        ...(product.faqItems?.map((f) => `Q: ${f.question} — A: ${f.answer}`) || []),
        'Q: Are VAT commercial invoices included? — A: Yes, official tax-compliant commercial invoices and packing slips are issued for every order.',
        'Q: Can wholesale or multi-unit quotes be requested? — A: Yes, click "Quote" above to generate a live Firestore quotation.',
      ],
    },
  ];

  return {
    isEnhanced,
    approved,
    visualHighlights: isEnhanced ? visualHighlights.slice(0, 6) : visualHighlights.slice(0, 2),
    structuredSummaryBlocks,
    specGroups,
    packageContents,
    warrantyPanel,
    deliveryPanel,
    accordions,
  };
}
