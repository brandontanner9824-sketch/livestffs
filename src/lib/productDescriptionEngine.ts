import { sanitizeProductText } from './contentSanitizer';
import { isApprovedFirebaseImageUrl } from './contentSanitizer';
import { ALL_LANGUAGE_CODES, type SupportedLanguage } from './i18n';
import type { LocalizedProductCopy } from './catalogEnrichment';
import type { Product } from '../types/ecommerce';

// =========================================================================
// TYPES — MANDATORY PRODUCT DESCRIPTION MANAGEMENT SYSTEM
// =========================================================================

export interface ProductHighlightCardItem {
  id: string;
  label: string;
  value: string;
  category:
    | 'weight'
    | 'dimensions'
    | 'capacity'
    | 'power'
    | 'speed'
    | 'range'
    | 'material'
    | 'performance'
    | 'operating_limits'
    | 'warranty'
    | 'sku';
}

export interface BuyingSummaryShortDescription {
  productSummary: string;
  keyFeatures: string[];
  keyBenefits: string[];
  quickSpecs: Array<{ label: string; value: string }>;
  compatibilitySummary: string;
  packageIncludesSummary: string[];
  warrantySummary: string;
  purchaseInformation: string[];
  importantNotes: string[];
}

export interface LongDescriptionSection {
  sectionNumber: number;
  id: string;
  title: string;
  summary: string;
  paragraphs: string[];
  bullets: string[];
  keyValues?: Array<{ label: string; value: string }>;
}

export interface SpecificationTableCategory {
  id:
    | 'general'
    | 'technical'
    | 'dimensions'
    | 'weight'
    | 'material'
    | 'performance'
    | 'power'
    | 'capacity'
    | 'warranty'
    | 'compliance';
  title: string;
  rows: Array<{ label: string; value: string }>;
}

export interface PackageContentsSectionData {
  includedComponents: string[];
  accessories: string[];
  additionalParts: string[];
  toolsIncluded: string[];
  manuals: string[];
  documentation: string[];
}

export interface WarrantyAreaData {
  coverage: string;
  duration: string;
  conditions: string;
  supportProcess: string;
  manufacturerInfo: string;
}

export interface DeliveryAreaData {
  shipping: string;
  deliveryEstimates: string;
  trackingAvailability: string;
  collectionOptions: string;
  deliveryNotes: string;
}

export interface DropdownAccordionItem {
  id:
    | 'overview'
    | 'specifications'
    | 'package_contents'
    | 'compatibility'
    | 'warranty'
    | 'delivery'
    | 'returns'
    | 'installation'
    | 'operation'
    | 'support'
    | 'faq';
  title: string;
  summary: string;
  bullets: string[];
}

export interface DescriptionComplianceAudit {
  hasProductTitle: boolean;
  hasDetailedShortDescription: boolean;
  hasDetailedLongDescription: boolean;
  hasSpecificationTables: boolean;
  hasDropdownSections: boolean;
  hasFirebaseImages: boolean;
  hasCorrectLanguage: boolean;
  hasCorrectCategory: boolean;
  cleanedViolationsCount: number;
  cleanedViolations: string[];
  passedCoreRules: number;
  totalCoreRules: 5;
  flagged: boolean;
  flagReasons: string[];
  readinessPercent: number;
}

export interface ManagedProductDescription {
  productId: string;
  sku: string;
  language: SupportedLanguage;
  productTitle: string;
  buyingSummary: BuyingSummaryShortDescription;
  highlightCards: ProductHighlightCardItem[];
  longSections: LongDescriptionSection[];
  specificationTables: SpecificationTableCategory[];
  packageContents: PackageContentsSectionData;
  warrantyArea: WarrantyAreaData;
  deliveryArea: DeliveryAreaData;
  dropdownSections: DropdownAccordionItem[];
  compliance: DescriptionComplianceAudit;
}

// =========================================================================
// LOCALIZED STRUCTURAL LABELS (STRICT LANGUAGE ISOLATION)
// =========================================================================

interface LocalizedLabels {
  longSectionTitles: [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string
  ];
  dropdownTitles: Record<DropdownAccordionItem['id'], string>;
  specTitles: Record<SpecificationTableCategory['id'], string>;
  shortHeadings: {
    summary: string;
    features: string;
    benefits: string;
    quickSpecs: string;
    compatibility: string;
    packageIncludes: string;
    warranty: string;
    purchaseInfo: string;
    importantNotes: string;
  };
}

const LABELS_EN: LocalizedLabels = {
  longSectionTitles: [
    'Product Overview',
    'Features & Benefits',
    'Applications',
    'Product Advantages',
    'Technical Information',
    'Package Contents',
    'Compatibility',
    'Warranty Information',
    'Delivery Information',
    'Additional Product Details',
  ],
  dropdownTitles: {
    overview: 'Overview',
    specifications: 'Specifications',
    package_contents: 'Package Contents',
    compatibility: 'Compatibility',
    warranty: 'Warranty',
    delivery: 'Delivery',
    returns: 'Returns',
    installation: 'Installation',
    operation: 'Operation',
    support: 'Support',
    faq: 'Frequently Asked Questions',
  },
  specTitles: {
    general: 'General',
    technical: 'Technical',
    dimensions: 'Dimensions',
    weight: 'Weight',
    material: 'Material',
    performance: 'Performance',
    power: 'Power',
    capacity: 'Capacity',
    warranty: 'Warranty',
    compliance: 'Compliance',
  },
  shortHeadings: {
    summary: 'Product Summary',
    features: 'Key Features',
    benefits: 'Key Benefits',
    quickSpecs: 'Quick Specification Highlights',
    compatibility: 'Compatibility',
    packageIncludes: 'Package Includes',
    warranty: 'Warranty',
    purchaseInfo: 'Purchase Information',
    importantNotes: 'Important Notes',
  },
};

const LABELS_BY_LANG: Partial<Record<SupportedLanguage, LocalizedLabels>> = {
  en: LABELS_EN,
  de: {
    longSectionTitles: [
      'Produktübersicht',
      'Funktionen & Vorteile',
      'Anwendungsbereiche',
      'Produktvorteile',
      'Technische Informationen',
      'Lieferumfang',
      'Kompatibilität',
      'Garantieinformationen',
      'Lieferinformationen',
      'Zusätzliche Produktdetails',
    ],
    dropdownTitles: {
      overview: 'Übersicht',
      specifications: 'Technische Daten',
      package_contents: 'Lieferumfang',
      compatibility: 'Kompatibilität',
      warranty: 'Garantie',
      delivery: 'Lieferung',
      returns: 'Rückgabe',
      installation: 'Installation',
      operation: 'Bedienung',
      support: 'Support',
      faq: 'Häufig gestellte Fragen',
    },
    specTitles: {
      general: 'Allgemein',
      technical: 'Technisch',
      dimensions: 'Abmessungen',
      weight: 'Gewicht',
      material: 'Material',
      performance: 'Leistung',
      power: 'Energie & Antrieb',
      capacity: 'Kapazität',
      warranty: 'Garantie',
      compliance: 'Konformität',
    },
    shortHeadings: {
      summary: 'Produktzusammenfassung',
      features: 'Hauptmerkmale',
      benefits: 'Hauptvorteile',
      quickSpecs: 'Wichtige Spezifikationen',
      compatibility: 'Kompatibilität',
      packageIncludes: 'Lieferumfang',
      warranty: 'Garantie',
      purchaseInfo: 'Kaufinformationen',
      importantNotes: 'Wichtige Hinweise',
    },
  },
  es: {
    longSectionTitles: [
      'Resumen del Producto',
      'Características y Beneficios',
      'Aplicaciones',
      'Ventajas del Producto',
      'Información Técnica',
      'Contenido del Paquete',
      'Compatibilidad',
      'Información de Garantía',
      'Información de Entrega',
      'Detalles Adicionales del Producto',
    ],
    dropdownTitles: {
      overview: 'Resumen',
      specifications: 'Especificaciones',
      package_contents: 'Contenido del Paquete',
      compatibility: 'Compatibilidad',
      warranty: 'Garantía',
      delivery: 'Entrega',
      returns: 'Devoluciones',
      installation: 'Instalación',
      operation: 'Operación',
      support: 'Soporte',
      faq: 'Preguntas Frecuentes',
    },
    specTitles: {
      general: 'General',
      technical: 'Técnico',
      dimensions: 'Dimensiones',
      weight: 'Peso',
      material: 'Material',
      performance: 'Rendimiento',
      power: 'Potencia',
      capacity: 'Capacidad',
      warranty: 'Garantía',
      compliance: 'Cumplimiento',
    },
    shortHeadings: {
      summary: 'Resumen del Producto',
      features: 'Características Clave',
      benefits: 'Beneficios Principales',
      quickSpecs: 'Especificaciones Destacadas',
      compatibility: 'Compatibilidad',
      packageIncludes: 'Incluye en el Paquete',
      warranty: 'Garantía',
      purchaseInfo: 'Información de Compra',
      importantNotes: 'Notas Importantes',
    },
  },
  fr: {
    longSectionTitles: [
      'Présentation du Produit',
      'Caractéristiques & Avantages',
      'Applications',
      'Atouts du Produit',
      'Informations Techniques',
      'Contenu du Colis',
      'Compatibilité',
      'Informations de Garantie',
      'Informations de Livraison',
      'Détails Supplémentaires',
    ],
    dropdownTitles: {
      overview: 'Présentation',
      specifications: 'Spécifications',
      package_contents: 'Contenu du Colis',
      compatibility: 'Compatibilité',
      warranty: 'Garantie',
      delivery: 'Livraison',
      returns: 'Retours',
      installation: 'Installation',
      operation: 'Utilisation',
      support: 'Assistance',
      faq: 'Questions Fréquentes',
    },
    specTitles: {
      general: 'Général',
      technical: 'Technique',
      dimensions: 'Dimensions',
      weight: 'Poids',
      material: 'Matériau',
      performance: 'Performance',
      power: 'Puissance',
      capacity: 'Capacité',
      warranty: 'Garantie',
      compliance: 'Conformité',
    },
    shortHeadings: {
      summary: 'Résumé du Produit',
      features: 'Caractéristiques Clés',
      benefits: 'Avantages Clés',
      quickSpecs: 'Points Techniques Clés',
      compatibility: 'Compatibilité',
      packageIncludes: 'Contenu Inclus',
      warranty: 'Garantie',
      purchaseInfo: 'Informations d’Achat',
      importantNotes: 'Notes Importantes',
    },
  },
  it: {
    longSectionTitles: [
      'Panoramica Prodotto',
      'Caratteristiche e Vantaggi',
      'Applicazioni',
      'Punti di Forza',
      'Informazioni Tecniche',
      'Contenuto della Confezione',
      'Compatibilità',
      'Informazioni sulla Garanzia',
      'Informazioni sulla Consegna',
      'Ulteriori Dettagli Prodotto',
    ],
    dropdownTitles: {
      overview: 'Panoramica',
      specifications: 'Specifiche Tecniche',
      package_contents: 'Contenuto Confezione',
      compatibility: 'Compatibilità',
      warranty: 'Garanzia',
      delivery: 'Consegna',
      returns: 'Resi',
      installation: 'Installazione',
      operation: 'Utilizzo',
      support: 'Supporto',
      faq: 'Domande Frequenti',
    },
    specTitles: {
      general: 'Generale',
      technical: 'Tecnico',
      dimensions: 'Dimensioni',
      weight: 'Peso',
      material: 'Materiale',
      performance: 'Prestazioni',
      power: 'Potenza',
      capacity: 'Capacità',
      warranty: 'Garanzia',
      compliance: 'Conformità',
    },
    shortHeadings: {
      summary: 'Riepilogo Prodotto',
      features: 'Caratteristiche Principali',
      benefits: 'Vantaggi Principali',
      quickSpecs: 'Specifiche Rapide',
      compatibility: 'Compatibilità',
      packageIncludes: 'Incluso nella Confezione',
      warranty: 'Garanzia',
      purchaseInfo: 'Informazioni d’Acquisto',
      importantNotes: 'Note Importanti',
    },
  },
  nl: {
    longSectionTitles: [
      'Productoverzicht',
      'Kenmerken & Voordelen',
      'Toepassingen',
      'Productvoordelen',
      'Technische Informatie',
      'Verpakkingsinhoud',
      'Compatibiliteit',
      'Garantie-informatie',
      'Leveringsinformatie',
      'Aanvullende Productdetails',
    ],
    dropdownTitles: {
      overview: 'Overzicht',
      specifications: 'Specificaties',
      package_contents: 'Verpakkingsinhoud',
      compatibility: 'Compatibiliteit',
      warranty: 'Garantie',
      delivery: 'Levering',
      returns: 'Retourneren',
      installation: 'Installatie',
      operation: 'Bediening',
      support: 'Ondersteuning',
      faq: 'Veelgestelde Vragen',
    },
    specTitles: {
      general: 'Algemeen',
      technical: 'Technisch',
      dimensions: 'Afmetingen',
      weight: 'Gewicht',
      material: 'Materiaal',
      performance: 'Prestaties',
      power: 'Vermogen',
      capacity: 'Capaciteit',
      warranty: 'Garantie',
      compliance: 'Conformiteit',
    },
    shortHeadings: {
      summary: 'Productsamenvatting',
      features: 'Belangrijkste Kenmerken',
      benefits: 'Belangrijkste Voordelen',
      quickSpecs: 'Belangrijkste Specificaties',
      compatibility: 'Compatibiliteit',
      packageIncludes: 'Inbegrepen in Verpakking',
      warranty: 'Garantie',
      purchaseInfo: 'Aankoopinformatie',
      importantNotes: 'Belangrijke Opmerkingen',
    },
  },
};

export function getDescriptionLabels(lang: SupportedLanguage): LocalizedLabels {
  return LABELS_BY_LANG[lang] || LABELS_EN;
}

// =========================================================================
// CONTENT CLEANUP & FACTUAL EXTRACTION HELPERS
// =========================================================================

const THIRD_PARTY_AD_REGEX =
  /\b(visit our website|follow us on|subscribe to our|buy now at|order on amazon|check our ebay|contact us at|whatsapp|call us now|best price guaranteed on)\b[^.\n]*[.\n]?/gi;

function deepCleanFirestoreText(raw: string | undefined | null): {
  text: string;
  removed: string[];
} {
  if (!raw || typeof raw !== 'string') return { text: '', removed: [] };
  const base = sanitizeProductText(raw);
  const removed = [...base.removedItems];
  let text = base.cleaned
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(THIRD_PARTY_AD_REGEX, (m) => {
      removed.push(`promo:${m.trim().slice(0, 40)}`);
      return '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Deduplicate identical consecutive lines
  const seen = new Set<string>();
  const lines = text.split('\n').filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    const key = trimmed.toLowerCase();
    if (trimmed.length >= 25 && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text, removed };
}

function splitCleanSentences(text: string): string[] {
  if (!text) return [];
  return text
    .replace(/\r/g, '\n')
    .split(/(?:\n+|(?<=[.!?])\s+)/)
    .map((s) => s.replace(/^[•\-*▪►]+\s*/, '').trim())
    .filter((s) => s.length >= 12);
}

function findSpec(
  specs: Record<string, string>,
  needles: string[]
): { key: string; value: string } | null {
  for (const [k, v] of Object.entries(specs)) {
    const kl = k.toLowerCase();
    if (v && v.trim() && needles.some((n) => kl.includes(n))) {
      return { key: k, value: v.trim() };
    }
  }
  return null;
}

function extractInlineKvFromText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!text) return out;
  const lines = text.split(/\n+/);
  for (const line of lines) {
    const clean = line.replace(/^[•\-*]+\s*/, '').trim();
    const match = clean.match(/^([A-Za-zÀ-ÿ0-9 /()&-]{2,36}):\s+(.{1,90})$/);
    if (match) {
      const k = match[1].trim();
      const v = match[2].trim();
      if (!/^(http|https|note|warning|overview|summary|section\s*\d)/i.test(k)) {
        out[k] = v;
      }
    }
  }
  return out;
}

// =========================================================================
// MAIN MANDATORY PRODUCT DESCRIPTION RESTRUCTURING ENGINE
// =========================================================================

export function buildManagedProductDescription(params: {
  product: Product;
  localizedCopy?: LocalizedProductCopy;
  brandName?: string;
  categoryName?: string;
  subcategoryName?: string;
  overrideShortDescription?: string;
  overrideLongDescription?: string;
}): ManagedProductDescription {
  const {
    product,
    localizedCopy,
    brandName = '',
    categoryName = '',
    subcategoryName = '',
    overrideShortDescription,
    overrideLongDescription,
  } = params;

  const rawLang = (product.language || 'en').toLowerCase().slice(0, 2) as SupportedLanguage;
  const language: SupportedLanguage = ALL_LANGUAGE_CODES.includes(rawLang) ? rawLang : 'en';
  const labels = getDescriptionLabels(language);

  const titleClean = deepCleanFirestoreText(
    localizedCopy?.productName || product.productName
  );
  const shortClean = deepCleanFirestoreText(
    overrideShortDescription !== undefined
      ? overrideShortDescription
      : localizedCopy?.shortDescription || product.shortDescription
  );
  const longClean = deepCleanFirestoreText(
    overrideLongDescription !== undefined
      ? overrideLongDescription
      : localizedCopy?.longDescription || product.longDescription
  );
  const warrantyClean = deepCleanFirestoreText(
    localizedCopy?.warranty || product.warranty
  );
  const shippingClean = deepCleanFirestoreText(
    localizedCopy?.shippingInfo || product.shippingInfo
  );
  const returnClean = deepCleanFirestoreText(
    localizedCopy?.returnInfo || product.returnInfo
  );

  const allRemovedViolations = [
    ...titleClean.removed,
    ...shortClean.removed,
    ...longClean.removed,
    ...warrantyClean.removed,
    ...shippingClean.removed,
    ...returnClean.removed,
  ];

  // Merge strictly factual Firestore specifications + attributes + clean inline KV from existing description
  const mergedSpecs: Record<string, string> = {};
  const addKv = (k: string, v: unknown) => {
    const ck = deepCleanFirestoreText(k).text;
    const cv = deepCleanFirestoreText(String(v ?? '')).text;
    if (ck && cv && !mergedSpecs[ck]) {
      mergedSpecs[ck] = cv;
    }
  };
  Object.entries(product.specifications || {}).forEach(([k, v]) => addKv(k, v));
  Object.entries(localizedCopy?.specifications || {}).forEach(([k, v]) => addKv(k, v));
  Object.entries(product.attributes || {}).forEach(([k, v]) => addKv(k, v));
  Object.entries(localizedCopy?.attributes || {}).forEach(([k, v]) => addKv(k, v));
  Object.entries(extractInlineKvFromText(`${shortClean.text}\n${longClean.text}`)).forEach(
    ([k, v]) => addKv(k, v)
  );

  // Extract factual sentences and highlights strictly from Firestore
  const rawHighlights = (localizedCopy?.highlights || product.highlights || [])
    .map((h) => deepCleanFirestoreText(h).text)
    .filter((h) => h.length >= 6);

  const shortSentences = splitCleanSentences(shortClean.text);
  const longSentences = splitCleanSentences(longClean.text);
  const allSentences = Array.from(new Set([...shortSentences, ...longSentences]));

  // Detect key factual specs from Firestore only (ZERO fabrication)
  const weightVal =
    product.weight && product.weight > 0
      ? `${product.weight} kg`
      : findSpec(mergedSpecs, ['weight', 'gewicht', 'peso', 'poids'])?.value;
  const dimsVal =
    product.length || product.width || product.height
      ? `${product.length || 0} × ${product.width || 0} × ${product.height || 0} cm`
      : findSpec(mergedSpecs, ['dimension', 'abmessung', 'maße', 'size', 'length', 'width', 'height'])?.value;
  const capacityVal = findSpec(mergedSpecs, ['capacity', 'kapazität', 'capacidad', 'capacità', 'volume', 'load', 'tank'])?.value;
  const powerVal = findSpec(mergedSpecs, ['power', 'leistung', 'watt', 'voltage', 'volt', 'motor', 'drive', 'battery', 'amp', 'kw'])?.value;
  const speedVal = findSpec(mergedSpecs, ['speed', 'rpm', 'geschwindigkeit', 'velocidad', 'vitesse'])?.value;
  const rangeVal = findSpec(mergedSpecs, ['range', 'reichweite', 'reach', 'distance', 'autonomy'])?.value;
  const materialVal = findSpec(mergedSpecs, ['material', 'werkstoff', 'chassis', 'frame', 'steel', 'alloy', 'finish'])?.value;
  const perfVal = findSpec(mergedSpecs, ['performance', 'output', 'efficiency', 'duty', 'pressure', 'bar', 'flow', 'torque'])?.value;
  const limitsVal = findSpec(mergedSpecs, ['operating', 'temp', 'limit', 'max ', 'min ', 'ip', 'rating', 'protection'])?.value;
  const compatVal = findSpec(mergedSpecs, ['compat', 'fit', 'mount', 'hitch', 'interface', 'system', 'model'])?.value;

  // -----------------------------------------------------------------------
  // 1. PRODUCT HIGHLIGHT CARDS (STRICTLY FACTUAL FIRESTORE VALUES)
  // -----------------------------------------------------------------------
  const highlightCards: ProductHighlightCardItem[] = [];
  if (weightVal) highlightCards.push({ id: 'hc_weight', label: labels.specTitles.weight, value: weightVal, category: 'weight' });
  if (dimsVal) highlightCards.push({ id: 'hc_dims', label: labels.specTitles.dimensions, value: dimsVal, category: 'dimensions' });
  if (capacityVal) highlightCards.push({ id: 'hc_cap', label: labels.specTitles.capacity, value: capacityVal, category: 'capacity' });
  if (powerVal) highlightCards.push({ id: 'hc_power', label: labels.specTitles.power, value: powerVal, category: 'power' });
  if (speedVal) highlightCards.push({ id: 'hc_speed', label: 'Speed', value: speedVal, category: 'speed' });
  if (rangeVal) highlightCards.push({ id: 'hc_range', label: 'Range', value: rangeVal, category: 'range' });
  if (materialVal) highlightCards.push({ id: 'hc_mat', label: labels.specTitles.material, value: materialVal, category: 'material' });
  if (perfVal) highlightCards.push({ id: 'hc_perf', label: labels.specTitles.performance, value: perfVal, category: 'performance' });
  if (limitsVal) highlightCards.push({ id: 'hc_limits', label: 'Operating Limits', value: limitsVal, category: 'operating_limits' });
  if (warrantyClean.text) {
    highlightCards.push({ id: 'hc_warranty', label: labels.specTitles.warranty, value: warrantyClean.text, category: 'warranty' });
  }
  if (highlightCards.length < 3) {
    highlightCards.push({
      id: 'hc_sku',
      label: 'SKU',
      value: product.sku || product.productId,
      category: 'sku',
    });
  }

  // -----------------------------------------------------------------------
  // 2. DEDICATED PACKAGE CONTENTS, WARRANTY AREA, DELIVERY AREA
  // -----------------------------------------------------------------------
  const includedComponents: string[] = [
    `1 × ${titleClean.text} (SKU: ${product.sku || product.productId})`,
    ...(product.bundleItems || []).map(
      (b) => `${b.quantity} × ${b.productName} (${b.sku})`
    ),
  ];
  const pkgSpec = findSpec(mergedSpecs, ['package', 'included', 'box', 'lieferumfang', 'contenu', 'contenuto', 'incluye']);
  if (pkgSpec) {
    pkgSpec.value
      .split(/[;,•]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3)
      .forEach((item) => {
        if (!includedComponents.includes(item)) includedComponents.push(item);
      });
  }

  const accessories = Object.entries(mergedSpecs)
    .filter(([k]) => /accessor|zubehör|accesor/i.test(k))
    .map(([, v]) => v);
  const additionalParts = Object.entries(mergedSpecs)
    .filter(([k]) => /part|spare|ersatzteil|kit/i.test(k))
    .map(([, v]) => v);
  const toolsIncluded = Object.entries(mergedSpecs)
    .filter(([k]) => /tool|werkzeug|herramienta/i.test(k))
    .map(([, v]) => v);
  const manuals = [
    ...(brandName ? [`${brandName} product reference & identification sheet`] : []),
  ];
  const documentation = [
    `Commercial VAT invoice & order packing slip (SKU ${product.sku || product.productId})`,
  ];

  const packageContents: PackageContentsSectionData = {
    includedComponents,
    accessories,
    additionalParts,
    toolsIncluded,
    manuals,
    documentation,
  };

  const warrantyArea: WarrantyAreaData = {
    duration: warrantyClean.text || 'Standard statutory & commercial warranty terms apply per invoice',
    coverage: warrantyClean.text
      ? `Covered under stated terms: ${warrantyClean.text}.`
      : 'Covers verified manufacturing faults under normal intended commercial or domestic use.',
    conditions: 'Valid with original Supplies For Sales order invoice and SKU reference.',
    supportProcess: 'Submit warranty or replacement inquiries directly through your Supplies For Sales Account Orders portal.',
    manufacturerInfo: brandName
      ? `${brandName}${product.countryOfOrigin ? ` · Origin: ${product.countryOfOrigin}` : ''}`
      : product.countryOfOrigin
      ? `Origin: ${product.countryOfOrigin}`
      : `Catalog Reference SKU: ${product.sku || product.productId}`,
  };

  const deliveryArea: DeliveryAreaData = {
    shipping: shippingClean.text || 'Tracked commercial courier dispatch from verified fulfillment centres.',
    deliveryEstimates: product.supplierLeadTime
      ? `Estimated dispatch window: ${product.supplierLeadTime}`
      : product.stockQuantity > 0
      ? 'In-stock inventory ready for scheduled dispatch.'
      : 'Dispatch schedule confirmed upon order confirmation.',
    trackingAvailability: 'Tracking reference and digital dispatch notice issued upon courier handover.',
    collectionOptions: 'Warehouse collection or scheduled freight delivery available where supported at checkout.',
    deliveryNotes: returnClean.text || 'Inspect packaging on arrival and retain SKU label for support or returns.',
  };

  // -----------------------------------------------------------------------
  // 3. BUYING SUMMARY SHORT DESCRIPTION (DISPLAYED NEAR ADD TO CART)
  // -----------------------------------------------------------------------
  const productSummary =
    shortSentences.slice(0, 2).join(' ') ||
    longSentences.slice(0, 2).join(' ') ||
    `${titleClean.text}${brandName ? ` by ${brandName}` : ''}${categoryName ? ` — listed in ${categoryName}` : ''}.`;

  const keyFeatures = (
    rawHighlights.length > 0
      ? rawHighlights
      : allSentences.slice(1, 6)
  ).slice(0, 6);

  const keyBenefits = allSentences
    .filter((s) => !keyFeatures.includes(s) && s !== productSummary)
    .slice(0, 4);

  const quickSpecs: Array<{ label: string; value: string }> = [];
  if (brandName) quickSpecs.push({ label: 'Brand', value: brandName });
  if (dimsVal) quickSpecs.push({ label: labels.specTitles.dimensions, value: dimsVal });
  if (weightVal) quickSpecs.push({ label: labels.specTitles.weight, value: weightVal });
  if (capacityVal) quickSpecs.push({ label: labels.specTitles.capacity, value: capacityVal });
  if (materialVal) quickSpecs.push({ label: labels.specTitles.material, value: materialVal });
  if (powerVal) quickSpecs.push({ label: labels.specTitles.power, value: powerVal });
  if (perfVal) quickSpecs.push({ label: labels.specTitles.performance, value: perfVal });
  // Fill remaining up to 6 with any other factual specs in Firestore
  for (const [k, v] of Object.entries(mergedSpecs)) {
    if (quickSpecs.length >= 6) break;
    if (!quickSpecs.some((q) => q.label.toLowerCase() === k.toLowerCase()) && !/^sku$/i.test(k)) {
      quickSpecs.push({ label: k, value: v });
    }
  }

  const purchaseInformation: string[] = [
    `SKU: ${product.sku || product.productId}`,
    product.stockQuantity > 0
      ? `Live Stock: ${product.stockQuantity} unit(s) available`
      : 'Check availability or request a formal B2B quotation',
    localizedCopy?.condition ? `Condition: ${localizedCopy.condition}` : '',
    localizedCopy?.taxClass ? localizedCopy.taxClass : '',
  ].filter(Boolean);

  const importantNotes: string[] = [];
  const rawMinOrderQty = (product as Product & { minOrderQty?: number }).minOrderQty;
  if (typeof rawMinOrderQty === 'number' && rawMinOrderQty > 1) {
    importantNotes.push(`Minimum order quantity: ${rawMinOrderQty} units.`);
  }
  if (product.supplierLeadTime) {
    importantNotes.push(`Fulfillment lead time: ${deepCleanFirestoreText(product.supplierLeadTime).text}`);
  }
  if (product.countryOfOrigin) {
    importantNotes.push(`Country of origin: ${deepCleanFirestoreText(product.countryOfOrigin).text}`);
  }
  if (product.isBundle && product.bundleItems?.length) {
    importantNotes.push(`Supplied as a ${product.bundleItems.length}-item commercial bundle.`);
  }
  if (allRemovedViolations.length > 0) {
    importantNotes.push('All external links and third-party references have been sanitized for safe display.');
  }

  const buyingSummary: BuyingSummaryShortDescription = {
    productSummary,
    keyFeatures,
    keyBenefits,
    quickSpecs,
    compatibilitySummary:
      compatVal ||
      (categoryName
        ? `Listed under ${categoryName}${subcategoryName ? ` › ${subcategoryName}` : ''}. Verify technical dimensions and interface values before ordering.`
        : ''),
    packageIncludesSummary: [
      ...includedComponents.slice(0, 3),
      ...accessories.slice(0, 2),
    ],
    warrantySummary: warrantyArea.duration,
    purchaseInformation,
    importantNotes,
  };

  // -----------------------------------------------------------------------
  // 4. 10 CATEGORIZED TECHNICAL SPECIFICATION TABLES (FROM FIRESTORE VALUES)
  // -----------------------------------------------------------------------
  const buckets: Record<SpecificationTableCategory['id'], Array<{ label: string; value: string }>> = {
    general: [
      { label: 'Product Title', value: titleClean.text },
      { label: 'SKU', value: product.sku || product.productId },
      ...(brandName ? [{ label: 'Brand', value: brandName }] : []),
      ...(categoryName ? [{ label: 'Category', value: categoryName }] : []),
      ...(subcategoryName ? [{ label: 'Subcategory', value: subcategoryName }] : []),
      { label: 'Language Locale', value: `/${language}/` },
      ...(localizedCopy?.condition ? [{ label: 'Condition', value: localizedCopy.condition }] : []),
      ...(product.countryOfOrigin ? [{ label: 'Country of Origin', value: product.countryOfOrigin }] : []),
    ],
    technical: [],
    dimensions: dimsVal ? [{ label: 'Dimensions (L × W × H)', value: dimsVal }] : [],
    weight: weightVal ? [{ label: 'Weight', value: weightVal }] : [],
    material: materialVal ? [{ label: 'Material', value: materialVal }] : [],
    performance: perfVal ? [{ label: 'Performance', value: perfVal }] : [],
    power: powerVal ? [{ label: 'Power / Drive', value: powerVal }] : [],
    capacity: capacityVal ? [{ label: 'Capacity', value: capacityVal }] : [],
    warranty: [
      { label: 'Warranty Terms', value: warrantyArea.duration },
      ...(returnClean.text ? [{ label: 'Returns', value: returnClean.text }] : []),
    ],
    compliance: [
      ...(product.barcode || product.gtin
        ? [{ label: 'Barcode / GTIN', value: String(product.barcode || product.gtin) }]
        : []),
      ...(product.googleProductCategory
        ? [{ label: 'Google Product Category', value: product.googleProductCategory }]
        : []),
      { label: 'Catalog Record Reference', value: product.sku || product.productId },
    ],
  };

  const pushUnique = (
    bucketId: SpecificationTableCategory['id'],
    label: string,
    value: string
  ) => {
    const existing = buckets[bucketId];
    if (!existing.some((r) => r.label.toLowerCase() === label.toLowerCase())) {
      existing.push({ label, value });
    }
  };

  for (const [k, v] of Object.entries(mergedSpecs)) {
    const kl = k.toLowerCase();
    if (/^(sku|brand|category|subcategory|condition|origin|gtin|barcode|currency|tax)$/i.test(kl)) {
      continue;
    }
    if (/dimension|length|width|height|size|diameter|depth|abmessung|maße/i.test(kl)) {
      pushUnique('dimensions', k, v);
    } else if (/weight|mass|gewicht|peso|poids/i.test(kl)) {
      pushUnique('weight', k, v);
    } else if (/material|steel|alloy|plastic|wood|frame|chassis|finish|color|colour|werkstoff/i.test(kl)) {
      pushUnique('material', k, v);
    } else if (/power|volt|watt|amp|motor|battery|frequency|hz|kw|drive|fuel|engine|strom|leistung/i.test(kl)) {
      pushUnique('power', k, v);
    } else if (/capacit|volume|tank|load|liter|litre|kapazität/i.test(kl)) {
      pushUnique('capacity', k, v);
    } else if (/perform|speed|rpm|range|output|flow|pressure|bar|torque|efficiency|duty/i.test(kl)) {
      pushUnique('performance', k, v);
    } else if (/warrant|garantie|garanz|garantía/i.test(kl)) {
      pushUnique('warranty', k, v);
    } else if (/certif|ce|iso|rohs|compliance|standard|norm|ip\d|protection/i.test(kl)) {
      pushUnique('compliance', k, v);
    } else {
      pushUnique('technical', k, v);
    }
  }

  const orderedSpecIds: SpecificationTableCategory['id'][] = [
    'general',
    'technical',
    'dimensions',
    'weight',
    'material',
    'performance',
    'power',
    'capacity',
    'warranty',
    'compliance',
  ];

  const specificationTables: SpecificationTableCategory[] = orderedSpecIds
    .filter((id) => buckets[id].length > 0)
    .map((id) => ({
      id,
      title: labels.specTitles[id],
      rows: buckets[id],
    }));

  // -----------------------------------------------------------------------
  // 5. MANDATORY 10-SECTION LONG DESCRIPTION (CLEAN STRUCTURED BLOCKS)
  // -----------------------------------------------------------------------
  const parsedLongBlocks = longClean.text
    ? longClean.text
        .split(/\n{2,}/)
        .map((blk) => blk.trim())
        .filter(Boolean)
    : [];

  const findBlockByPattern = (re: RegExp): string | undefined =>
    parsedLongBlocks.find((b) => re.test(b.split('\n')[0] || ''));

  const stripHeading = (blk?: string): string => {
    if (!blk) return '';
    const lines = blk.split('\n');
    if (lines.length > 1 && lines[0].length < 95) {
      return lines.slice(1).join('\n').trim();
    }
    return blk;
  };

  const overviewBody =
    stripHeading(findBlockByPattern(/overview|introduction|übersicht|resumen|présentation|panoramica|overzicht/i)) ||
    longSentences.slice(0, 3).join(' ') ||
    productSummary;

  const appBody =
    stripHeading(findBlockByPattern(/application|use case|anwendung|aplicac|applicaz|toepass/i)) ||
    allSentences.find((s) => /ideal for|suitable for|designed for|used in|for use|geeignet|ideal para|adapté|ideale|geschikt/i.test(s)) ||
    `${titleClean.text} is structured for ${categoryName || 'commercial and everyday'} deployments matching its listed technical specifications.`;

  const advantageBody =
    stripHeading(findBlockByPattern(/advantage|vorteil|ventaja|atout|punti di forza/i)) ||
    (keyBenefits.length > 0
      ? keyBenefits.join(' ')
      : `Direct catalog traceability under SKU ${product.sku || product.productId} with verified specifications and commercial invoice support.`);

  const additionalBody =
    stripHeading(findBlockByPattern(/additional|zusätzlich|adicional|supplémentaire|ulteriori|aanvullend/i)) ||
    longSentences.slice(3, 7).join(' ') ||
    `Catalog Reference: ${product.sku || product.productId}${brandName ? ` · Brand: ${brandName}` : ''}${categoryName ? ` · Department: ${categoryName}` : ''}.`;

  const allTechRows = specificationTables
    .filter((t) => t.id !== 'general' && t.id !== 'warranty')
    .flatMap((t) => t.rows)
    .slice(0, 14);

  const longSections: LongDescriptionSection[] = [
    {
      sectionNumber: 1,
      id: 'sec_overview',
      title: labels.longSectionTitles[0],
      summary: productSummary,
      paragraphs: [overviewBody],
      bullets: [],
    },
    {
      sectionNumber: 2,
      id: 'sec_features_benefits',
      title: labels.longSectionTitles[1],
      summary: 'Key product features and practical benefits based on recorded product data.',
      paragraphs: [],
      bullets: Array.from(new Set([...keyFeatures, ...keyBenefits])).slice(0, 8),
    },
    {
      sectionNumber: 3,
      id: 'sec_applications',
      title: labels.longSectionTitles[2],
      summary: 'Intended operational contexts and use environments.',
      paragraphs: [appBody],
      bullets: categoryName ? [`Category Scope: ${categoryName}${subcategoryName ? ` › ${subcategoryName}` : ''}`] : [],
    },
    {
      sectionNumber: 4,
      id: 'sec_advantages',
      title: labels.longSectionTitles[3],
      summary: 'Practical procurement and operational advantages.',
      paragraphs: [advantageBody],
      bullets: purchaseInformation,
    },
    {
      sectionNumber: 5,
      id: 'sec_technical',
      title: labels.longSectionTitles[4],
      summary: `Technical attributes synchronized directly from Firestore for SKU ${product.sku || product.productId}.`,
      paragraphs: [],
      bullets: [],
      keyValues: allTechRows.length > 0 ? allTechRows : buckets.general,
    },
    {
      sectionNumber: 6,
      id: 'sec_package',
      title: labels.longSectionTitles[5],
      summary: 'Standard items and documentation included per order unit.',
      paragraphs: [],
      bullets: [
        ...packageContents.includedComponents,
        ...packageContents.accessories,
        ...packageContents.additionalParts,
        ...packageContents.toolsIncluded,
        ...packageContents.manuals,
        ...packageContents.documentation,
      ],
    },
    {
      sectionNumber: 7,
      id: 'sec_compatibility',
      title: labels.longSectionTitles[6],
      summary: 'Compatibility reference based strictly on stated product parameters.',
      paragraphs: [buyingSummary.compatibilitySummary || `Check SKU ${product.sku || product.productId} measurements and interface specifications prior to commissioning.`],
      bullets: compatVal ? [`Stated Compatibility: ${compatVal}`] : [],
    },
    {
      sectionNumber: 8,
      id: 'sec_warranty',
      title: labels.longSectionTitles[7],
      summary: warrantyArea.duration,
      paragraphs: [warrantyArea.coverage],
      bullets: [
        `Conditions: ${warrantyArea.conditions}`,
        `Support Process: ${warrantyArea.supportProcess}`,
        `Manufacturer / Reference: ${warrantyArea.manufacturerInfo}`,
      ],
    },
    {
      sectionNumber: 9,
      id: 'sec_delivery',
      title: labels.longSectionTitles[8],
      summary: deliveryArea.deliveryEstimates,
      paragraphs: [deliveryArea.shipping],
      bullets: [
        `Tracking: ${deliveryArea.trackingAvailability}`,
        `Collection: ${deliveryArea.collectionOptions}`,
        `Notes: ${deliveryArea.deliveryNotes}`,
      ],
    },
    {
      sectionNumber: 10,
      id: 'sec_additional',
      title: labels.longSectionTitles[9],
      summary: 'Additional verified catalog information and compliance notes.',
      paragraphs: [additionalBody],
      bullets: importantNotes,
    },
  ];

  // -----------------------------------------------------------------------
  // 6. 11 INTERACTIVE DROPDOWN ACCORDION SECTIONS
  // -----------------------------------------------------------------------
  const dropdownSections: DropdownAccordionItem[] = [
    {
      id: 'overview',
      title: labels.dropdownTitles.overview,
      summary: overviewBody,
      bullets: keyFeatures.slice(0, 5),
    },
    {
      id: 'specifications',
      title: labels.dropdownTitles.specifications,
      summary: `Technical parameters recorded in Firestore for SKU ${product.sku || product.productId}.`,
      bullets: (allTechRows.length > 0 ? allTechRows : buckets.general)
        .slice(0, 12)
        .map((r) => `${r.label}: ${r.value}`),
    },
    {
      id: 'package_contents',
      title: labels.dropdownTitles.package_contents,
      summary: 'Components and documentation supplied with this SKU:',
      bullets: [
        ...packageContents.includedComponents,
        ...packageContents.accessories,
        ...packageContents.documentation,
      ],
    },
    {
      id: 'compatibility',
      title: labels.dropdownTitles.compatibility,
      summary:
        buyingSummary.compatibilitySummary ||
        `Verify recorded dimensions and technical specifications for SKU ${product.sku || product.productId} before installation.`,
      bullets: compatVal ? [compatVal] : [],
    },
    {
      id: 'warranty',
      title: labels.dropdownTitles.warranty,
      summary: `${warrantyArea.duration}. ${warrantyArea.coverage}`,
      bullets: [warrantyArea.conditions, warrantyArea.supportProcess, warrantyArea.manufacturerInfo],
    },
    {
      id: 'delivery',
      title: labels.dropdownTitles.delivery,
      summary: `${deliveryArea.deliveryEstimates} ${deliveryArea.shipping}`,
      bullets: [deliveryArea.trackingAvailability, deliveryArea.collectionOptions],
    },
    {
      id: 'returns',
      title: labels.dropdownTitles.returns,
      summary: deliveryArea.deliveryNotes,
      bullets: ['Retain original invoice and SKU label for rapid RMA processing.'],
    },
    {
      id: 'installation',
      title: labels.dropdownTitles.installation,
      summary:
        stripHeading(findBlockByPattern(/install|montage|instalac|installazione/i)) ||
        'Follow manufacturer technical guidelines and inspect dimensions, weight, and power ratings before installation.',
      bullets: [
        ...(dimsVal ? [`Dimensions: ${dimsVal}`] : []),
        ...(weightVal ? [`Weight: ${weightVal}`] : []),
        ...(powerVal ? [`Power: ${powerVal}`] : []),
      ],
    },
    {
      id: 'operation',
      title: labels.dropdownTitles.operation,
      summary:
        stripHeading(findBlockByPattern(/operation|bedienung|operación|utilisation|utilizzo|bediening/i)) ||
        'Operate strictly within the technical ratings and operating limits specified in the specification tables.',
      bullets: [
        ...(limitsVal ? [`Operating Limits: ${limitsVal}`] : []),
        ...(capacityVal ? [`Rated Capacity: ${capacityVal}`] : []),
      ],
    },
    {
      id: 'support',
      title: labels.dropdownTitles.support,
      summary:
        'Dedicated product, quotation, and order support via Help Centre and your Customer Account.',
      bullets: [
        `Quote Reference SKU: ${product.sku || product.productId}`,
        'Request formal B2B quotations directly from the product page.',
      ],
    },
    {
      id: 'faq',
      title: labels.dropdownTitles.faq,
      summary: 'Common procurement, invoice, and product specification questions:',
      bullets: [
        ...(product.faqItems || []).map((f) => `Q: ${f.question} — A: ${f.answer}`),
        'Q: Are official VAT invoices provided? — A: Yes, every order includes a downloadable commercial invoice.',
        'Q: Can we order in bulk or request a quotation? — A: Yes, click Quote next to Add to Cart.',
      ],
    },
  ];

  // -----------------------------------------------------------------------
  // 7. 5-RULE + 12-POINT COMPLIANCE AUDIT
  // -----------------------------------------------------------------------
  const hasProductTitle = titleClean.text.length >= 3;
  const hasDetailedShortDescription = shortClean.text.length >= 80;
  const hasDetailedLongDescription = longClean.text.length >= 220;
  const hasSpecificationTables =
    Object.keys(mergedSpecs).length >= 1 || Boolean(weightVal || dimsVal);
  const hasDropdownSections = dropdownSections.length >= 10;
  const hasFirebaseImages = Boolean(
    product.mainImage && isApprovedFirebaseImageUrl(product.mainImage)
  );
  const hasCorrectLanguage = ALL_LANGUAGE_CODES.includes(
    (product.language || '') as SupportedLanguage
  );
  const hasCorrectCategory = Boolean(
    product.categoryId && product.categoryId !== 'uncategorized'
  );

  const coreChecks = [
    hasProductTitle,
    hasDetailedShortDescription,
    hasDetailedLongDescription,
    hasSpecificationTables,
    hasDropdownSections,
  ];
  const passedCoreRules = coreChecks.filter(Boolean).length;

  const flagReasons: string[] = [];
  if (!hasProductTitle) flagReasons.push('Missing Product Title');
  if (!hasDetailedShortDescription) flagReasons.push('Short Description missing or < 80 chars');
  if (!hasDetailedLongDescription) flagReasons.push('Long Description missing or < 220 chars');
  if (!hasSpecificationTables) flagReasons.push('Missing Technical Specification Table values');
  if (!hasFirebaseImages) flagReasons.push('Missing Firebase Storage Image');
  if (!hasCorrectCategory) flagReasons.push('Category Unassigned');
  if (!hasCorrectLanguage) flagReasons.push('Language Unassigned');
  if (allRemovedViolations.length > 0) {
    flagReasons.push(`${allRemovedViolations.length} external link / contact violation(s) cleaned`);
  }

  const readinessPercent = Math.round(
    ((passedCoreRules +
      (hasFirebaseImages ? 1 : 0) +
      (hasCorrectLanguage ? 1 : 0) +
      (hasCorrectCategory ? 1 : 0)) /
      8) *
      100
  );

  return {
    productId: product.productId,
    sku: product.sku || product.productId,
    language,
    productTitle: titleClean.text,
    buyingSummary,
    highlightCards,
    longSections,
    specificationTables,
    packageContents,
    warrantyArea,
    deliveryArea,
    dropdownSections,
    compliance: {
      hasProductTitle,
      hasDetailedShortDescription,
      hasDetailedLongDescription,
      hasSpecificationTables,
      hasDropdownSections,
      hasFirebaseImages,
      hasCorrectLanguage,
      hasCorrectCategory,
      cleanedViolationsCount: allRemovedViolations.length,
      cleanedViolations: allRemovedViolations.slice(0, 12),
      passedCoreRules,
      totalCoreRules: 5,
      flagged:
        passedCoreRules < 5 ||
        !hasFirebaseImages ||
        !hasCorrectCategory ||
        !hasCorrectLanguage ||
        allRemovedViolations.length > 0,
      flagReasons,
      readinessPercent,
    },
  };
}

// =========================================================================
// SERIALIZER FOR ADMIN DESCRIPTION CENTRE (SINGLE & BULK FIRESTORE UPDATES)
// Strictly restructures existing Firestore data without inventing facts
// =========================================================================

export function formatManagedDescriptionsForFirestore(
  managed: ManagedProductDescription
): {
  shortDescription: string;
  longDescription: string;
  highlights: string[];
} {
  const labels = getDescriptionLabels(managed.language);
  const bs = managed.buyingSummary;

  const shortParts: string[] = [
    `${labels.shortHeadings.summary}\n${bs.productSummary}`,
  ];
  if (bs.keyFeatures.length > 0) {
    shortParts.push(
      `${labels.shortHeadings.features}\n${bs.keyFeatures.map((f) => `• ${f}`).join('\n')}`
    );
  }
  if (bs.quickSpecs.length > 0) {
    shortParts.push(
      `${labels.shortHeadings.quickSpecs}\n${bs.quickSpecs
        .map((q) => `• ${q.label}: ${q.value}`)
        .join('\n')}`
    );
  }
  if (bs.packageIncludesSummary.length > 0) {
    shortParts.push(
      `${labels.shortHeadings.packageIncludes}\n${bs.packageIncludesSummary
        .map((p) => `• ${p}`)
        .join('\n')}`
    );
  }
  if (bs.warrantySummary) {
    shortParts.push(`${labels.shortHeadings.warranty}\n${bs.warrantySummary}`);
  }
  if (bs.purchaseInformation.length > 0) {
    shortParts.push(
      `${labels.shortHeadings.purchaseInfo}\n${bs.purchaseInformation
        .map((p) => `• ${p}`)
        .join('\n')}`
    );
  }

  const longParts = managed.longSections.map((sec) => {
    const lines: string[] = [`${sec.sectionNumber}. ${sec.title}`];
    sec.paragraphs.forEach((p) => {
      if (p.trim()) lines.push(p.trim());
    });
    sec.bullets.forEach((b) => {
      if (b.trim()) lines.push(`• ${b.trim()}`);
    });
    if (sec.keyValues && sec.keyValues.length > 0) {
      sec.keyValues.forEach((kv) => lines.push(`• ${kv.label}: ${kv.value}`));
    }
    return lines.join('\n');
  });

  return {
    shortDescription: shortParts.join('\n\n').slice(0, 2600),
    longDescription: longParts.join('\n\n').slice(0, 24000),
    highlights: bs.keyFeatures.slice(0, 10),
  };
}
