import type { NormalizedProductRecord } from './catalogNormalizer';
import { suggestCategoryForProduct } from './catalogNormalizer';
import { classifyImagePriority, sanitizeProductText } from './contentSanitizer';
import { buildSearchTokens, slugify } from './catalogUtils';
import { ALL_LANGUAGE_CODES, detectContentLanguage, type SupportedLanguage } from './i18n';
import type { Brand, Category, Product } from '../types/ecommerce';
import type {
  AiCatalogScanResult,
  AiEngineSettingsEntity,
  AiIntelligenceReportEntity,
  AiLearningRuleEntity,
  AiModuleType,
  AiPriorityLevel,
  AiPriorityTaskItem,
  AiRecommendationEntity,
  CategoryHealthIssue,
  DescriptionQualityIssueType,
  DescriptionQualityRecord,
  DescriptionQualitySummary,
  DuplicateCluster,
  ImageAuditFinding,
  LanguageAuditSummary,
  ProductIntelligenceScore,
  ProductRelationshipCandidate,
  PublishingGateCheckItem,
  PublishingReadinessResult,
  StructuredDescriptionOutput,
} from '../types/aiIntelligence';

const MAX_SCAN_RECOMMENDATIONS = 600;
const MAX_RELATIONSHIPS = 800;

export function getDefaultAiSettings(): AiEngineSettingsEntity {
  return {
    settingId: 'global',
    continuousMonitoringEnabled: false,
    scanIntervalMinutes: 30,
    autoApproveFormattingOnly: false,
    autoApproveConfidenceThreshold: 95,
    strictNoSpecInvention: true,
    strictLanguageIsolation: true,
    batchSize: 2500,
    updatedAt: new Date().toISOString(),
  };
}

function stableHashId(prefix: string, rawKey: string): string {
  let h = 2166136261;
  for (let i = 0; i < rawKey.length; i++) {
    h ^= rawKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const clean = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `${prefix}_${clean}_${(h >>> 0).toString(36)}`.slice(0, 120);
}

function extractMeasurementTokens(text: string): string[] {
  const matches = text.match(
    /\b\d+(?:[.,]\d+)?\s*(?:mm|cm|m|km|kg|g|mg|l|ml|w|kw|v|kv|hz|khz|bar|psi|rpm|a|ah|mah|db|dba|year|years|jahr|jahre|month|months|monate|%)\b/gi
  );
  return matches
    ? Array.from(new Set(matches.map((m) => m.toLowerCase().replace(/\s+/g, ''))))
    : [];
}

/**
 * Strictly factual attribute extraction: ONLY extracts values explicitly stated
 * in existing Firestore product text/fields and quotes exact verbatim evidence.
 */
export function extractFactualAttributes(product: Product): {
  attributes: Record<string, string>;
  evidenceSnippets: string[];
} {
  const plainDesc = sanitizeProductText(
    `${product.productName || ''} ${product.shortDescription || ''} ${product.longDescription || ''}`
  ).cleaned;
  const specText = Object.entries(product.specifications || {})
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');
  const combined = `${plainDesc}\n${specText}`;
  const out: Record<string, string> = {};
  const evidence: string[] = [];

  const capture = (attrKey: string, regex: RegExp, formatter?: (m: RegExpMatchArray) => string) => {
    const m = combined.match(regex);
    if (m && m[0]) {
      const val = formatter ? formatter(m) : (m[1] || m[0]).trim();
      if (val && !product.attributes?.[attrKey]) {
        out[attrKey] = val;
        evidence.push(`${attrKey}: "${m[0].trim()}"`);
      }
    }
  };

  capture('Voltage', /\b(\d+(?:[.,]\d+)?\s*(?:V|kV|VDC|VAC|Volt))\b/i);
  capture('Power', /\b(\d+(?:[.,]\d+)?\s*(?:kW|W|Watt|HP|PS))\b/i);
  capture('Weight', /\b(?:weight|gewicht|peso|poids|gewicht|vikt|vekt|greutate)?[:\s-]*(\d+(?:[.,]\d+)?\s*(?:kg|g|t|tons?))\b/i, (m) => m[1].trim());
  capture('Dimensions', /\b(\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*(?:mm|cm|m|in|ft))\b/i);
  capture('Capacity', /\b(\d+(?:[.,]\d+)?\s*(?:L|ml|m3|m³|litres?|liters?|Ah|mAh|kg))\b/i);
  capture(
    'Material',
    /\b(stainless steel|galvanized steel|powder[- ]coated steel|aluminum|aluminium|cast iron|polyethylene|hdpe|polypropylene|abs plastic|edelstahl|stahl|acero|acier)\b/i
  );
  capture(
    'Colour',
    /\b(black|white|grey|gray|silver|blue|red|green|yellow|orange|schwarz|weiß|weiss|grau|rot|blau|grün|gelb|noir|blanc|rouge|bleu|vert|negro|blanco|rojo|azul)\b/i
  );

  return {
    attributes: out,
    evidenceSnippets: Array.from(new Set(evidence)).slice(0, 8),
  };
}

function isPlaceholderDescription(text?: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return true;
  if (/^(?:no description available|n\/a|tbd|placeholder|coming soon|lorem ipsum)$/i.test(clean)) {
    return true;
  }
  return clean.length < 35;
}

/**
 * Evaluates the 9-Point Publishing Readiness / Catalogue Completeness Gate for a single product.
 */
export function evaluatePublishingReadiness(
  product: Product,
  hasValidCategoryAssigned = true
): PublishingReadinessResult {
  const hasImages = Boolean(
    (product.mainImage && product.mainImage.trim()) ||
      (product.galleryImages && product.galleryImages.length > 0)
  );
  const hasPrice = typeof product.price === 'number' && Number.isFinite(product.price) && product.price > 0;
  const hasCat = Boolean(
    hasValidCategoryAssigned &&
      product.categoryId &&
      !/^(?:uncategorized|import_staging|import_staging_simple|general|default|none)$/i.test(
        product.categoryId
      )
  );

  const shortClean = sanitizeProductText(product.shortDescription || '').cleaned;
  const longClean = sanitizeProductText(product.longDescription || '').cleaned;
  const hasShortDesc = !isPlaceholderDescription(shortClean) && shortClean.length >= 60;
  const hasLongDesc = !isPlaceholderDescription(longClean) && longClean.length >= 160;

  const specCount =
    Object.keys(product.specifications || {}).length +
    Object.keys(product.attributes || {}).length +
    (product.weight ? 1 : 0) +
    (product.length || product.width || product.height ? 1 : 0);
  const hasSpecs = specCount >= 2;

  const langCode = (product.language || product.languageCode || '').trim().toLowerCase();
  const hasLanguage = ALL_LANGUAGE_CODES.includes(langCode as SupportedLanguage);

  const hasSeo = Boolean(
    product.seoTitle &&
      product.seoTitle.trim().length >= 10 &&
      product.seoDescription &&
      product.seoDescription.trim().length >= 30
  );

  const isStatusApproved = product.status === 'active';

  const checks: PublishingGateCheckItem[] = [
    {
      key: 'images_present',
      label: 'Images Present',
      passed: hasImages,
      detail: hasImages
        ? `${Math.max(1, product.galleryImages?.length || 0)} Firebase Storage image(s) linked`
        : 'Missing Firebase Storage image (placeholder shown on storefront)',
    },
    {
      key: 'price_present',
      label: 'Price Present',
      passed: hasPrice,
      detail: hasPrice ? `${product.currency || 'EUR'} ${product.price.toFixed(2)}` : 'Price is 0 or missing',
    },
    {
      key: 'category_assigned',
      label: 'Category Assigned',
      passed: hasCat,
      detail: hasCat ? product.categoryId : `Unassigned or staging category (${product.categoryId || 'none'})`,
    },
    {
      key: 'short_description_present',
      label: 'Short Description Present',
      passed: hasShortDesc,
      detail: hasShortDesc
        ? `${shortClean.length} chars structured summary`
        : 'Mandatory multi-part Short Description missing or too brief (< 60 chars)',
    },
    {
      key: 'long_description_present',
      label: 'Long Description Present',
      passed: hasLongDesc,
      detail: hasLongDesc
        ? `${longClean.length} chars detailed catalog copy`
        : 'Mandatory 10-section Long Description missing or too brief (< 160 chars)',
    },
    {
      key: 'specifications_present',
      label: 'Specifications Present',
      passed: hasSpecs,
      detail: hasSpecs ? `${specCount} specification/attribute fields` : 'Fewer than 2 verified specs/attributes',
    },
    {
      key: 'language_assigned',
      label: 'Language Assigned',
      passed: hasLanguage,
      detail: hasLanguage ? langCode.toUpperCase() : 'Missing valid ISO language code',
    },
    {
      key: 'seo_fields_present',
      label: 'SEO Fields Present',
      passed: hasSeo,
      detail: hasSeo ? 'SEO Title & Meta Description populated' : 'Missing SEO Title or Meta Description',
    },
    {
      key: 'status_approved',
      label: 'Product Status Approved',
      passed: isStatusApproved,
      detail: `Status: ${product.status}`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const blockers = checks.filter((c) => !c.passed).map((c) => c.label);

  return {
    passedCount,
    totalChecks: 9,
    readyForPublishing: passedCount === 9,
    mandatoryDescriptionsPassed: hasShortDesc && hasLongDesc,
    checks,
    blockers,
  };
}

/**
 * Strictly factual description structurer: reformats existing Firestore copy into
 * a rich multi-part Short Description, 10-Section Long Description, Highlights,
 * Specification Rows, and Dropdown FAQs without inventing any specs or claims.
 */
export function structureExistingDescriptionFactually(product: Product): StructuredDescriptionOutput {
  const lang = ((product.language || product.languageCode || 'en').slice(0, 2) || 'en') as SupportedLanguage;
  const rawShort = sanitizeProductText(product.shortDescription || '').cleaned;
  const rawLong = sanitizeProductText(product.longDescription || '').cleaned;
  const safeShort = isPlaceholderDescription(rawShort) ? '' : rawShort;
  const safeLong = isPlaceholderDescription(rawLong) ? '' : rawLong;

  const combinedSource = `${product.productName || ''}. ${safeShort} ${safeLong} ${Object.entries(
    product.specifications || {}
  )
    .map(([k, v]) => `${k}: ${v}`)
    .join('. ')} ${Object.entries(product.attributes || {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('. ')} ${product.warranty || ''} ${product.shippingInfo || ''} ${product.returnInfo || ''}`;

  const sentences = `${safeShort} ${safeLong}`
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[•\-*]\s*/, '').trim())
    .filter((s) => s.length >= 12 && !/lorem ipsum/i.test(s));

  const uniqueSentences = Array.from(new Set(sentences));
  const highlights =
    product.highlights && product.highlights.length > 0
      ? product.highlights.slice(0, 8)
      : uniqueSentences.slice(0, 5).map((s) => (s.length > 140 ? `${s.slice(0, 137)}...` : s));

  const specificationRows: Array<{ key: string; value: string }> = Object.entries(
    product.specifications || {}
  )
    .filter(([, v]) => Boolean(v && String(v).trim()))
    .map(([key, value]) => ({ key, value: String(value).trim() }));

  for (const [k, v] of Object.entries(product.attributes || {})) {
    if (v && !specificationRows.some((r) => r.key.toLowerCase() === k.toLowerCase())) {
      specificationRows.push({ key: k, value: String(v).trim() });
    }
  }

  const extracted = extractFactualAttributes(product);
  for (const [k, v] of Object.entries(extracted.attributes)) {
    if (!specificationRows.some((r) => r.key.toLowerCase() === k.toLowerCase())) {
      specificationRows.push({ key: k, value: v });
    }
  }

  if (product.weight && product.weight > 0 && !specificationRows.some((r) => /weight/i.test(r.key))) {
    specificationRows.push({ key: 'Weight', value: `${product.weight} kg` });
  }
  if (
    (product.length || product.width || product.height) &&
    !specificationRows.some((r) => /dimension/i.test(r.key))
  ) {
    specificationRows.push({
      key: 'Dimensions (L × W × H)',
      value: `${product.length || 0} × ${product.width || 0} × ${product.height || 0} cm`,
    });
  }

  const findRow = (re: RegExp) => specificationRows.find((r) => re.test(r.key))?.value;
  const dimsVal = findRow(/dimension|size|maße/i);
  const weightVal = findRow(/weight|gewicht|peso|poids/i);
  const capVal = findRow(/capacity|capacit|kapazität|load|volume/i);
  const matVal = findRow(/material|chassis|frame|construction|werkstoff/i);
  const compatVal = findRow(/compat|hitch|mount|fit/i);

  // Build rich multi-part Short Description (strictly factual, structured, never 1 sentence)
  const overviewLine =
    uniqueSentences[0] ||
    safeShort ||
    `${product.productName} (SKU: ${product.sku}) listed in ${product.categoryName || product.categoryId || 'commercial catalog'}${product.condition ? `, condition: ${product.condition}` : ''}.`;

  const featureBullets = (highlights.length > 0 ? highlights : uniqueSentences.slice(0, 3))
    .slice(0, 4)
    .map((h) => `• ${h}`);

  const specBullets = specificationRows
    .slice(0, 6)
    .map((r) => `• ${r.key}: ${r.value}`);

  const packageItemsList = [
    `1× ${product.productName} (SKU: ${product.sku})`,
    ...(product.bundleItems?.map((b) => `${b.quantity}× ${b.productName} (${b.sku})`) || []),
  ];

  const shortParts: string[] = [
    `Product Overview:\n${overviewLine}`,
    ...(featureBullets.length > 0 ? [`Main Features & Key Benefits:\n${featureBullets.join('\n')}`] : []),
    ...(specBullets.length > 0 ? [`Important Specifications:\n${specBullets.join('\n')}`] : []),
    ...([
      dimsVal || weightVal ? `Dimensions & Weight: ${[dimsVal, weightVal].filter(Boolean).join(' · ')}` : '',
      capVal ? `Capacity Information: ${capVal}` : '',
      matVal ? `Material Information: ${matVal}` : '',
      compatVal ? `Compatibility Information: ${compatVal}` : '',
    ].filter(Boolean).length > 0
      ? [
          [
            dimsVal || weightVal ? `• Dimensions & Weight: ${[dimsVal, weightVal].filter(Boolean).join(' · ')}` : '',
            capVal ? `• Capacity: ${capVal}` : '',
            matVal ? `• Material: ${matVal}` : '',
            compatVal ? `• Compatibility: ${compatVal}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        ]
      : []),
    `Package Contents:\n• ${packageItemsList.join('\n• ')}`,
    `Important Notes:\n• SKU ${product.sku}${product.barcode ? ` · GTIN/Barcode ${product.barcode}` : ''}${product.warranty ? ` · ${product.warranty}` : ''}`,
  ];
  const shortDescription = shortParts.join('\n\n').slice(0, 2400);

  // Build 10-Section Long Description (strictly factual, no invented claims)
  const techBullets = specificationRows.map((r) => `• ${r.key}: ${r.value}`).join('\n');
  const introBody =
    uniqueSentences.slice(0, 3).join(' ') ||
    `${product.productName} (SKU: ${product.sku}) is documented in our live catalog under ${product.categoryName || product.categoryId || 'commercial equipment'}.`;
  const benefitsText =
    uniqueSentences.slice(2, 5).join(' ') ||
    `Direct SKU identification (${product.sku}), verified inventory status (${product.stockQuantity} units), and structured technical documentation.`;
  const applicationsText =
    `${product.categoryName || product.categoryId ? `Intended for ${product.categoryName || product.categoryId} workflows.` : 'Catalogued for commercial & professional supply applications.'}${product.condition ? ` Supplied in ${product.condition} condition.` : ''}`;

  const longSections: string[] = [
    `1. Product Introduction\n${introBody}`,
    `2. Main Features\n${featureBullets.length > 0 ? featureBullets.join('\n') : `• Product Name: ${product.productName}\n• Catalog SKU: ${product.sku}`}`,
    `3. Benefits\n${benefitsText}`,
    `4. Applications\n${applicationsText}`,
    `5. Technical Information\n${techBullets || `• Catalog SKU: ${product.sku}\n• Condition: ${product.condition || 'New'}`}`,
    `6. Package Contents\n• ${packageItemsList.join('\n• ')}`,
    `7. Compatibility\n${compatVal || `Refer to SKU ${product.sku} specifications${product.categoryName ? ` and ${product.categoryName} system parameters` : ''} to confirm fitment before deployment.`}`,
    `8. Warranty Information\n${product.warranty?.trim() || 'Refer to official invoice and commercial warranty terms recorded at purchase.'}`,
    `9. Delivery Information\n${product.shippingInfo?.trim() || 'Tracked commercial dispatch available per checkout logistics schedule.'}${product.supplierLeadTime ? ` Estimated lead time: ${product.supplierLeadTime}.` : ''}`,
    `10. Additional Information\n• SKU: ${product.sku}${product.barcode ? `\n• Barcode / GTIN: ${product.barcode}` : ''}${product.countryOfOrigin ? `\n• Country of Origin: ${product.countryOfOrigin}` : ''}${product.returnInfo ? `\n• Returns: ${product.returnInfo}` : ''}`,
  ];
  const longDescription = longSections.join('\n\n').slice(0, 24000);

  const faqItems: Array<{ question: string; answer: string }> = [];
  if (product.warranty && product.warranty.trim()) {
    faqItems.push({
      question:
        lang === 'de'
          ? 'Welche Garantie gilt für dieses Produkt?'
          : lang === 'es'
          ? '¿Qué garantía incluye este producto?'
          : lang === 'fr'
          ? 'Quelle garantie s’applique à ce produit ?'
          : 'What warranty information is listed for this product?',
      answer: product.warranty.trim(),
    });
  }
  if (product.shippingInfo && product.shippingInfo.trim()) {
    faqItems.push({
      question:
        lang === 'de'
          ? 'Wie sind die Versandinformationen?'
          : lang === 'es'
          ? '¿Cuál es la información de envío?'
          : lang === 'fr'
          ? 'Quelles sont les informations de livraison ?'
          : 'What shipping details apply to this SKU?',
      answer: product.shippingInfo.trim(),
    });
  }
  if (specificationRows.length > 0) {
    const summaryPairs = specificationRows
      .slice(0, 5)
      .map((r) => `${r.key}: ${r.value}`)
      .join(' · ');
    faqItems.push({
      question:
        lang === 'de'
          ? 'Welche technischen Daten sind in der Produktbeschreibung angegeben?'
          : lang === 'es'
          ? '¿Qué especificaciones figuran para este producto?'
          : lang === 'fr'
          ? 'Quelles spécifications sont indiquées pour cet article ?'
          : 'Which verified specifications are documented for this item?',
      answer: summaryPairs,
    });
  }

  const sourceTokens = new Set(extractMeasurementTokens(combinedSource));
  const emittedTokens = extractMeasurementTokens(
    `${shortDescription} ${longDescription} ${highlights.join(' ')} ${specificationRows
      .map((r) => `${r.key} ${r.value}`)
      .join(' ')}`
  );
  const flaggedUnverifiedTokens = emittedTokens.filter((t) => !sourceTokens.has(t));

  return {
    productId: product.productId,
    language: lang,
    shortDescription,
    longDescription,
    highlights,
    specificationRows,
    faqItems,
    evidenceSnippets: [
      ...(safeShort ? [`shortDescription: "${safeShort.slice(0, 120)}"`] : []),
      ...(safeLong ? [`longDescription: "${safeLong.slice(0, 120)}"`] : []),
      ...extracted.evidenceSnippets,
    ].slice(0, 8),
    factVerified: flaggedUnverifiedTokens.length === 0,
    flaggedUnverifiedTokens,
  };
}

/**
 * Calls server-side Gemini factual AI Product Intelligence endpoint (/api/ai/product-intelligence).
 */
export async function requestServerAiIntelligence(params: {
  action: 'rewrite_description' | 'classify_and_extract';
  product: Product;
  availableCategories?: string[];
}): Promise<Record<string, unknown>> {
  const res = await fetch('/api/ai/product-intelligence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: params.action,
      product: {
        productId: params.product.productId,
        productName: params.product.productName,
        sku: params.product.sku,
        brandName: params.product.brandId,
        categoryName: params.product.categoryName || params.product.categoryId,
        language: params.product.language || params.product.languageCode || 'en',
        shortDescription: params.product.shortDescription,
        longDescription: params.product.longDescription,
        highlights: params.product.highlights,
        specifications: params.product.specifications,
        attributes: params.product.attributes,
        warranty: params.product.warranty,
        shippingInfo: params.product.shippingInfo,
        returnInfo: params.product.returnInfo,
        seoTitle: params.product.seoTitle,
        seoDescription: params.product.seoDescription,
      },
      availableCategories: params.availableCategories,
    }),
  });
  const payload = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(payload.error || 'AI Product Intelligence request failed.'));
  }
  return payload;
}

/**
 * Runs a complete, chunked AI Product Intelligence scan across products, categories,
 * brands, images, languages, duplicates, SEO, relationships, and learned rules.
 */
export function runAiProductIntelligenceScan(params: {
  records: NormalizedProductRecord[];
  categories: Category[];
  brands: Brand[];
  learningRules: AiLearningRuleEntity[];
  settings?: AiEngineSettingsEntity;
}): AiCatalogScanResult {
  const settings = params.settings || getDefaultAiSettings();
  const activeRecords = params.records.slice(0, Math.max(100, settings.batchSize || 2500));
  const products = activeRecords.map((r) => r.product);

  const rejectedRuleKeys = new Set<string>();
  const lockedFieldRules = new Set<string>();
  const learnedCategoryMappings = new Map<string, { target: string; boost: number }>();

  for (const rule of params.learningRules) {
    if (!rule.active) continue;
    if (rule.ruleType === 'rejected_suggestion' || rule.rejected) {
      rejectedRuleKeys.add(rule.matchKey.toLowerCase());
    }
    if (rule.ruleType === 'field_lock') {
      lockedFieldRules.add(rule.matchKey.toLowerCase());
    }
    if (rule.ruleType === 'category_mapping' && !rule.rejected) {
      learnedCategoryMappings.set(rule.matchKey.toLowerCase(), {
        target: rule.targetValue,
        boost: rule.confidenceBoost,
      });
    }
  }

  // Translation group mapping for translation coverage calculation
  const groupLanguages = new Map<string, Set<string>>();
  for (const p of products) {
    const gk = (p.translationGroupId || p.sku || p.productId).toLowerCase();
    const lang = (p.language || p.languageCode || 'en').slice(0, 2);
    if (!groupLanguages.has(gk)) groupLanguages.set(gk, new Set());
    groupLanguages.get(gk)!.add(lang);
    if (p.translations) {
      for (const tLang of Object.keys(p.translations)) {
        groupLanguages.get(gk)!.add(tLang.slice(0, 2));
      }
    }
  }

  // Duplicate maps
  const skuMap = new Map<string, Product[]>();
  const normNameMap = new Map<string, Product[]>();
  const imageUsageMap = new Map<string, Product[]>();
  const seoTitleMap = new Map<string, Product[]>();

  for (const p of products) {
    const sk = (p.sku || '').trim().toLowerCase();
    if (sk) {
      skuMap.set(sk, [...(skuMap.get(sk) || []), p]);
    }
    const nm = p.productName.trim().toLowerCase();
    if (nm && !/^untitled/i.test(nm) && !/^product\s+\d+$/i.test(nm)) {
      const langKey = `${p.language || 'en'}::${nm}`;
      normNameMap.set(langKey, [...(normNameMap.get(langKey) || []), p]);
    }
    if (p.mainImage) {
      imageUsageMap.set(p.mainImage, [...(imageUsageMap.get(p.mainImage) || []), p]);
    }
    if (p.seoTitle && p.seoTitle.trim().length > 5) {
      const st = `${p.language || 'en'}::${p.seoTitle.trim().toLowerCase()}`;
      seoTitleMap.set(st, [...(seoTitleMap.get(st) || []), p]);
    }
  }

  const categoryMap = new Map(params.categories.map((c) => [c.categoryId, c]));
  const categoryProductCounts = new Map<string, number>();
  for (const p of products) {
    if (p.categoryId) {
      categoryProductCounts.set(p.categoryId, (categoryProductCounts.get(p.categoryId) || 0) + 1);
    }
  }

  const scores: ProductIntelligenceScore[] = [];
  const recommendations: AiRecommendationEntity[] = [];
  const categoryIssues: CategoryHealthIssue[] = [];
  const imageFindings: ImageAuditFinding[] = [];
  const languageAgg = new Map<
    SupportedLanguage,
    { count: number; contamination: number; missingTrans: number; seoGaps: number }
  >();
  for (const l of ALL_LANGUAGE_CODES) {
    languageAgg.set(l, { count: 0, contamination: 0, missingTrans: 0, seoGaps: 0 });
  }

  let seoIssueTotal = 0;
  let seoScoreSum = 0;
  let translationCoverageSum = 0;
  let overallScoreSum = 0;
  const nowIso = new Date().toISOString();

  const pushRec = (rec: Omit<AiRecommendationEntity, 'recommendationId' | 'createdAt' | 'updatedAt'>) => {
    if (recommendations.length >= MAX_SCAN_RECOMMENDATIONS) return;
    const rejectKey = `${rec.targetId}::${rec.module}`.toLowerCase();
    if (rejectedRuleKeys.has(rejectKey)) return;

    const lockedFields = new Set(
      (
        (products.find((p) => p.productId === rec.targetId) as Product & { aiLockedFields?: string[] })
          ?.aiLockedFields || []
      ).map((f) => f.toLowerCase())
    );
    const patchKeys = Object.keys(rec.proposedPatch);
    const isProtected =
      rec.adminLockProtected ||
      patchKeys.some(
        (k) =>
          lockedFields.has(k.toLowerCase()) ||
          lockedFieldRules.has(`${rec.targetId}::${k}`.toLowerCase())
      );

    if (isProtected) return; // NEVER overwrite admin-locked fields

    recommendations.push({
      ...rec,
      recommendationId: stableHashId('ai_rec', `${rec.targetId}_${rec.module}_${rec.language}`),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  for (const rec of activeRecords) {
    const p = rec.product;
    const lang = ((p.language || p.languageCode || 'en').slice(0, 2) || 'en') as SupportedLanguage;
    const langBucket = languageAgg.get(lang) || languageAgg.get('en')!;
    langBucket.count += 1;

    const langCheck = detectContentLanguage({
      declaredLanguage: p.declaredLanguage || p.language || 'en',
      name: p.productName,
      category: rec.rawCategoryString || p.categoryId,
      description: p.longDescription || p.shortDescription,
    });
    if (langCheck.mismatch || rec.languageMismatch) {
      langBucket.contamination += 1;
    }

    const gk = (p.translationGroupId || p.sku || p.productId).toLowerCase();
    const langsAvailable = groupLanguages.get(gk)?.size || 1;
    const translationAvailability = Math.min(100, Math.round((langsAvailable / 11) * 100));
    if (langsAvailable < 3) {
      langBucket.missingTrans += 1;
    }
    translationCoverageSum += translationAvailability;

    const suggestedCatName = suggestCategoryForProduct(p);
    const learnedCat = learnedCategoryMappings.get(p.productName.toLowerCase()) ||
      learnedCategoryMappings.get((p.categoryId || '').toLowerCase());
    const finalSuggestedCategory = learnedCat ? learnedCat.target : suggestedCatName;

    const categoryAccuracy = !rec.rawHasCategory
      ? 0
      : rec.isStagingOrUncategorized
      ? 35
      : categoryMap.has(p.categoryId) || !/uncategorized/i.test(p.categoryId)
      ? 100
      : 70;

    const galleryCount = p.galleryImages?.length || 0;
    const imageQuality = !rec.rawHasImage ? 0 : galleryCount >= 3 ? 100 : galleryCount === 2 ? 85 : 65;

    const specCount = Object.keys(p.specifications || {}).length + Object.keys(p.attributes || {}).length;
    const specCompleteness = specCount >= 4 ? 100 : specCount >= 2 ? 75 : specCount === 1 ? 50 : 0;

    const descriptionQuality = rec.rawHasDescription
      ? rec.rawShortDescriptionOnly
        ? 60
        : (p.highlights?.length || 0) > 0
        ? 100
        : 85
      : 0;

    const hasMetaTitle = Boolean(p.seoTitle && p.seoTitle.trim().length >= 15 && p.seoTitle.trim().length <= 70);
    const hasMetaDesc = Boolean(
      p.seoDescription && p.seoDescription.trim().length >= 50 && p.seoDescription.trim().length <= 165
    );
    const hasCleanSlug = Boolean(p.slug && /^[a-z0-9-]+$/.test(p.slug));
    const seoReadiness =
      (rec.rawHasName ? 25 : 0) +
      (hasMetaTitle ? 30 : p.seoTitle ? 15 : 0) +
      (hasMetaDesc ? 30 : p.seoDescription ? 15 : 0) +
      (hasCleanSlug ? 15 : 0);
    if (seoReadiness < 75) {
      seoIssueTotal += 1;
      langBucket.seoGaps += 1;
    }
    seoScoreSum += seoReadiness;

    const visibility =
      (p.status === 'active' ? 60 : 0) +
      (rec.rawHasWebsiteAssignment ? 25 : 10) +
      ((p.searchTokens?.length || 0) > 0 ? 15 : 0);

    const overallScore = Math.round(
      categoryAccuracy * 0.15 +
        imageQuality * 0.2 +
        specCompleteness * 0.15 +
        descriptionQuality * 0.2 +
        seoReadiness * 0.15 +
        translationAvailability * 0.05 +
        visibility * 0.1
    );
    overallScoreSum += overallScore;

    const missingAreas: string[] = [];
    if (categoryAccuracy < 80) missingAreas.push('Category');
    if (imageQuality < 60) missingAreas.push('Images');
    if (specCompleteness < 50) missingAreas.push('Specifications');
    if (descriptionQuality < 60) missingAreas.push('Description');
    if (seoReadiness < 70) missingAreas.push('SEO');
    if (visibility < 75) missingAreas.push('Visibility');

    const priorityRank: AiPriorityLevel =
      overallScore < 45
        ? 'critical'
        : overallScore < 65
        ? 'high'
        : overallScore < 85
        ? 'medium'
        : 'low';

    const lockedList =
      (p as Product & { aiLockedFields?: string[] }).aiLockedFields || [];

    scores.push({
      productId: p.productId,
      sku: p.sku,
      productName: p.productName,
      language: lang,
      categoryAccuracy,
      imageQuality,
      specCompleteness,
      descriptionQuality,
      seoReadiness,
      translationAvailability,
      visibility,
      overallScore,
      priorityRank,
      missingAreas,
      adminLockedFields: lockedList,
    });

    // 1) Classification & Category Fix Recommendations
    if (rec.isStagingOrUncategorized && finalSuggestedCategory) {
      const catSlug = slugify(finalSuggestedCategory);
      const evidence = [`productName: "${p.productName}"`, `rawCategory: "${rec.rawCategoryString || 'none'}"`];
      pushRec({
        module: 'classification',
        targetType: 'product',
        targetId: p.productId,
        sku: p.sku,
        targetName: p.productName,
        language: lang,
        title: `Classify into "${finalSuggestedCategory}"`,
        summary: `Product sits in "${rec.rawCategoryString || 'uncategorized'}". Matched taxonomy signals for ${finalSuggestedCategory}.`,
        confidence: learnedCat ? Math.min(99, 88 + learnedCat.boost) : 87,
        priority: 'high',
        evidenceSnippets: evidence,
        proposedPatch: {
          categoryId: catSlug,
          categoryName: finalSuggestedCategory,
        },
        previousSnapshot: {
          categoryId: p.categoryId,
          categoryName: p.categoryName || '',
        },
        status: 'pending',
        autoSafeEligible: false,
        adminLockProtected: false,
      });

      categoryIssues.push({
        issueId: `cat_mis_${p.productId}`,
        issueType: 'misclassified_product',
        severity: 'high',
        categoryId: p.categoryId,
        categoryName: rec.rawCategoryString || 'uncategorized',
        affectedProductIds: [p.productId],
        suggestedCategoryName: finalSuggestedCategory,
        detail: `${p.productName} (${p.sku}) belongs in "${finalSuggestedCategory}".`,
      });
    }

    // 2) Strictly Factual Attribute Extraction Recommendations
    const extracted = extractFactualAttributes(p);
    if (Object.keys(extracted.attributes).length > 0) {
      pushRec({
        module: 'attribute_extraction',
        targetType: 'product',
        targetId: p.productId,
        sku: p.sku,
        targetName: p.productName,
        language: lang,
        title: `Extract ${Object.keys(extracted.attributes).length} factual attribute(s)`,
        summary: `Extracted directly from existing Firestore text: ${Object.entries(extracted.attributes)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}`,
        confidence: 96,
        priority: 'medium',
        evidenceSnippets: extracted.evidenceSnippets,
        proposedPatch: {
          attributes: { ...(p.attributes || {}), ...extracted.attributes },
        },
        previousSnapshot: {
          attributes: p.attributes || {},
        },
        status: 'pending',
        autoSafeEligible: true,
        adminLockProtected: false,
      });
    }

    // 3) Strictly Factual Description Structuring Recommendations
    if (
      rec.rawHasDescription &&
      (!(p.highlights && p.highlights.length > 0) || !(p as Product & { faqItems?: unknown[] }).faqItems?.length)
    ) {
      const structured = structureExistingDescriptionFactually(p);
      if (structured.factVerified && (structured.highlights.length > 0 || structured.faqItems.length > 0)) {
        pushRec({
          module: 'description_rewrite',
          targetType: 'product',
          targetId: p.productId,
          sku: p.sku,
          targetName: p.productName,
          language: lang,
          title: 'Structure existing description into highlights & FAQ blocks',
          summary:
            'Reformats existing Firestore text into highlights, spec rows, and dropdown FAQs without inventing specs.',
          confidence: 94,
          priority: 'medium',
          evidenceSnippets: structured.evidenceSnippets,
          proposedPatch: {
            shortDescription: structured.shortDescription,
            longDescription: structured.longDescription,
            highlights: structured.highlights,
            faqItems: structured.faqItems,
          },
          previousSnapshot: {
            shortDescription: p.shortDescription || '',
            longDescription: p.longDescription || '',
            highlights: p.highlights || [],
          },
          status: 'pending',
          autoSafeEligible: settings.autoApproveFormattingOnly,
          adminLockProtected: false,
        });
      }
    }

    // 4) Language Isolation Fix Recommendations
    if (langCheck.mismatch) {
      pushRec({
        module: 'language_fix',
        targetType: 'product',
        targetId: p.productId,
        sku: p.sku,
        targetName: p.productName,
        language: langCheck.detected,
        title: `Isolate language tag (${langCheck.declared.toUpperCase()} → ${langCheck.detected.toUpperCase()})`,
        summary: `Product metadata declares "${langCheck.declared}", while text analysis detected "${langCheck.detected}".`,
        confidence: 93,
        priority: 'high',
        evidenceSnippets: [`productName: "${p.productName}"`, `detectedLanguage: ${langCheck.detected}`],
        proposedPatch: {
          language: langCheck.detected,
          languageCode: langCheck.detected,
        },
        previousSnapshot: {
          language: p.language || 'en',
          languageCode: p.languageCode || 'en',
        },
        status: 'pending',
        autoSafeEligible: false,
        adminLockProtected: false,
      });
    }

    // 5) SEO Readiness Recommendations (Strictly Factual)
    if (!hasMetaTitle || !hasMetaDesc) {
      const cleanName = sanitizeProductText(p.productName).cleaned;
      const factualSeoTitle = `${cleanName} | SuppliesForSales`.slice(0, 68);
      const factualBase = sanitizeProductText(p.shortDescription || p.longDescription || cleanName).cleaned;
      const factualSeoDesc = factualBase.slice(0, 158);
      const tokens = buildSearchTokens({
        productName: cleanName,
        sku: p.sku,
        brandName: p.brandId,
        tags: p.tags,
      });
      pushRec({
        module: 'seo_fix',
        targetType: 'product',
        targetId: p.productId,
        sku: p.sku,
        targetName: p.productName,
        language: lang,
        title: 'Complete factual SEO Title, Description & Search Tokens',
        summary: 'Generates factual metadata strictly from existing product name and cleaned description.',
        confidence: 96,
        priority: 'medium',
        evidenceSnippets: [`productName: "${cleanName}"`],
        proposedPatch: {
          seoTitle: factualSeoTitle,
          seoDescription: factualSeoDesc,
          searchTokens: tokens,
        },
        previousSnapshot: {
          seoTitle: p.seoTitle || '',
          seoDescription: p.seoDescription || '',
          searchTokens: p.searchTokens || [],
        },
        status: 'pending',
        autoSafeEligible: settings.autoApproveFormattingOnly,
        adminLockProtected: false,
      });
    }

    // 6) Image Audit Findings (Firebase Images Only)
    if (!rec.rawHasImage) {
      imageFindings.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        issueType: rec.externalImagesRemoved.length > 0 ? 'external_only' : 'missing_image',
        galleryCount: 0,
        detail:
          rec.externalImagesRemoved.length > 0
            ? `Blocked ${rec.externalImagesRemoved.length} external URL(s); requires Firebase Storage image upload.`
            : 'No Firebase Storage product image attached.',
      });
    } else {
      if (galleryCount === 1) {
        imageFindings.push({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          issueType: 'single_image_only',
          imageUrl: p.mainImage,
          galleryCount: 1,
          detail: 'Only 1 Firebase image found; add angle/detail/spec gallery photos.',
        });
      }
      if (p.galleryImages && p.galleryImages.length > 1) {
        const sortedUrls = [...p.galleryImages].sort(
          (a, b) => classifyImagePriority(a) - classifyImagePriority(b)
        );
        if (sortedUrls[0] !== p.galleryImages[0]) {
          imageFindings.push({
            productId: p.productId,
            sku: p.sku,
            productName: p.productName,
            issueType: 'suboptimal_order',
            imageUrl: p.mainImage,
            galleryCount,
            detail: 'Hero image priority order can be improved to lead with primary product view.',
          });
          pushRec({
            module: 'image_issue',
            targetType: 'product',
            targetId: p.productId,
            sku: p.sku,
            targetName: p.productName,
            language: lang,
            title: 'Optimize Firebase gallery image display order',
            summary: 'Reorders existing Firebase Storage gallery images so primary hero view renders first.',
            confidence: 92,
            priority: 'low',
            evidenceSnippets: [`Current hero: ${p.galleryImages[0]}`, `Primary candidate: ${sortedUrls[0]}`],
            proposedPatch: {
              mainImage: sortedUrls[0],
              galleryImages: sortedUrls,
            },
            previousSnapshot: {
              mainImage: p.mainImage || '',
              galleryImages: p.galleryImages,
            },
            status: 'pending',
            autoSafeEligible: settings.autoApproveFormattingOnly,
            adminLockProtected: false,
          });
        }
      }
    }
  }

  // Category Health Audit: empty, duplicate, conflict
  const categoryNameCounts = new Map<string, Category[]>();
  for (const cat of params.categories) {
    const key = cat.categoryName.trim().toLowerCase();
    categoryNameCounts.set(key, [...(categoryNameCounts.get(key) || []), cat]);
    const count = categoryProductCounts.get(cat.categoryId) || 0;
    if (count === 0) {
      categoryIssues.push({
        issueId: `cat_empty_${cat.categoryId}`,
        issueType: 'empty_category',
        severity: 'low',
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        affectedProductIds: [],
        detail: `Category "${cat.categoryName}" has 0 assigned products.`,
      });
    }
    if (cat.parentCategory && !categoryMap.has(cat.parentCategory)) {
      categoryIssues.push({
        issueId: `cat_conflict_${cat.categoryId}`,
        issueType: 'category_conflict',
        severity: 'medium',
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        affectedProductIds: [],
        detail: `Category "${cat.categoryName}" references missing parent "${cat.parentCategory}".`,
      });
    }
  }

  // Duplicate detection: SKUs, Names, Images, Categories, Brands
  const duplicateClusters: DuplicateCluster[] = [];
  for (const [skuKey, list] of skuMap.entries()) {
    if (list.length > 1) {
      duplicateClusters.push({
        clusterId: `dup_sku_${skuKey}`,
        kind: 'product_sku',
        matchKey: skuKey,
        itemIds: list.map((p) => p.productId),
        labels: list.map((p) => `${p.productName} (${p.productId})`),
        severity: 'critical',
        detail: `${list.length} product documents share identical SKU "${skuKey}".`,
      });
      pushRec({
        module: 'duplicate_merge',
        targetType: 'product',
        targetId: list[0].productId,
        sku: list[0].sku,
        targetName: list[0].productName,
        language: ((list[0].language || 'en').slice(0, 2) || 'en') as SupportedLanguage,
        title: `Review duplicate SKU "${skuKey}" (${list.length} records)`,
        summary: `Detected ${list.length} Firestore product IDs sharing SKU "${skuKey}": ${list
          .map((p) => p.productId)
          .join(', ')}.`,
        confidence: 98,
        priority: 'critical',
        evidenceSnippets: list.map((p) => `${p.productId}: ${p.productName}`),
        proposedPatch: { status: list[0].status },
        previousSnapshot: { duplicateIds: list.map((p) => p.productId) },
        status: 'pending',
        autoSafeEligible: false,
        adminLockProtected: false,
      });
    }
  }

  for (const [nameKey, list] of normNameMap.entries()) {
    if (list.length > 1) {
      duplicateClusters.push({
        clusterId: stableHashId('dup_name', nameKey),
        kind: 'product_name',
        matchKey: nameKey,
        itemIds: list.map((p) => p.productId),
        labels: list.map((p) => `${p.sku} (${p.productId})`),
        severity: 'high',
        detail: `${list.length} products share identical title within the same language.`,
      });
    }
  }

  for (const [imgUrl, list] of imageUsageMap.entries()) {
    if (list.length > 2) {
      duplicateClusters.push({
        clusterId: stableHashId('dup_img', imgUrl),
        kind: 'image_url',
        matchKey: imgUrl.slice(-48),
        itemIds: list.map((p) => p.productId),
        labels: list.map((p) => `${p.productName} (${p.sku})`),
        severity: 'medium',
        detail: `Identical Firebase Storage hero image reused across ${list.length} distinct products.`,
      });
    }
  }

  for (const [catNameKey, list] of categoryNameCounts.entries()) {
    if (list.length > 1) {
      duplicateClusters.push({
        clusterId: stableHashId('dup_cat', catNameKey),
        kind: 'category',
        matchKey: catNameKey,
        itemIds: list.map((c) => c.categoryId),
        labels: list.map((c) => `${c.categoryName} (${c.categoryId})`),
        severity: 'medium',
        detail: `${list.length} category nodes share name "${catNameKey}".`,
      });
      categoryIssues.push({
        issueId: stableHashId('cat_dup', catNameKey),
        issueType: 'duplicate_category',
        severity: 'medium',
        categoryId: list[0].categoryId,
        categoryName: list[0].categoryName,
        affectedProductIds: [],
        detail: `${list.length} categories share "${list[0].categoryName}".`,
      });
    }
  }

  const brandNameCounts = new Map<string, Brand[]>();
  for (const b of params.brands) {
    const key = b.brandName.trim().toLowerCase();
    brandNameCounts.set(key, [...(brandNameCounts.get(key) || []), b]);
  }
  for (const [bKey, list] of brandNameCounts.entries()) {
    if (list.length > 1) {
      duplicateClusters.push({
        clusterId: stableHashId('dup_brand', bKey),
        kind: 'brand',
        matchKey: bKey,
        itemIds: list.map((b) => b.brandId),
        labels: list.map((b) => `${b.brandName} (${b.brandId})`),
        severity: 'low',
        detail: `${list.length} brand records share "${bKey}".`,
      });
    }
  }

  // Product Relationships Engine (same-language isolation enforced)
  const relationships: ProductRelationshipCandidate[] = [];
  const byCategoryAndLang = new Map<string, Product[]>();
  for (const p of products) {
    const lang = (p.language || 'en').slice(0, 2);
    const key = `${lang}::${p.categoryId}`;
    byCategoryAndLang.set(key, [...(byCategoryAndLang.get(key) || []), p]);
  }

  for (const p of products) {
    if (relationships.length >= MAX_RELATIONSHIPS) break;
    const lang = ((p.language || 'en').slice(0, 2) || 'en') as SupportedLanguage;
    const peers = (byCategoryAndLang.get(`${lang}::${p.categoryId}`) || []).filter(
      (o) => o.productId !== p.productId
    );
    if (peers.length === 0) continue;

    const accessoryTargets: string[] = [];
    const upsellTargets: string[] = [];
    const relatedTargets: string[] = [];

    for (const candidate of peers.slice(0, 12)) {
      const cName = candidate.productName.toLowerCase();
      let relType: ProductRelationshipCandidate['relationshipType'] = 'related';
      let reason = `Shared category "${p.categoryId}" (${lang.toUpperCase()})`;

      if (/(cover|battery|charger|cable|filter|blade|attachment|kit|bracket|seal|spare|part)/i.test(cName)) {
        relType = candidate.price < p.price * 0.45 ? 'accessory' : 'replacement';
        reason = `Accessory/spare pattern match in "${p.categoryId}"`;
        accessoryTargets.push(candidate.productId);
      } else if (candidate.price > p.price * 1.18 && candidate.price <= p.price * 2.2) {
        relType = 'upsell';
        reason = `Higher-tier specification option (+${Math.round(((candidate.price - p.price) / Math.max(1, p.price)) * 100)}%)`;
        upsellTargets.push(candidate.productId);
      } else if (Math.abs(candidate.price - p.price) <= Math.max(25, p.price * 0.25)) {
        relType = 'alternative';
        reason = 'Comparable price tier within category';
        relatedTargets.push(candidate.productId);
      } else {
        relType = 'cross_sell';
        relatedTargets.push(candidate.productId);
      }

      if (relationships.length < MAX_RELATIONSHIPS) {
        relationships.push({
          sourceProductId: p.productId,
          targetProductId: candidate.productId,
          targetSku: candidate.sku,
          targetName: candidate.productName,
          relationshipType: relType,
          confidence: 84,
          reason,
          language: lang,
        });
      }
    }

    if (
      (!(p.relatedProductIds && p.relatedProductIds.length > 0) && relatedTargets.length > 0) ||
      (!(p.accessoryIds && p.accessoryIds.length > 0) && accessoryTargets.length > 0)
    ) {
      pushRec({
        module: 'relationship',
        targetType: 'product',
        targetId: p.productId,
        sku: p.sku,
        targetName: p.productName,
        language: lang,
        title: `Link ${relatedTargets.length + accessoryTargets.length + upsellTargets.length} related/accessory SKUs`,
        summary: `Detected same-language (${lang.toUpperCase()}) accessories, alternatives, and upsells inside "${p.categoryId}".`,
        confidence: 86,
        priority: 'medium',
        evidenceSnippets: [`Category: ${p.categoryId}`, `Language: ${lang}`],
        proposedPatch: {
          relatedProductIds: relatedTargets.slice(0, 6),
          accessoryIds: accessoryTargets.slice(0, 6),
          upsellIds: upsellTargets.slice(0, 4),
        },
        previousSnapshot: {
          relatedProductIds: p.relatedProductIds || [],
          accessoryIds: p.accessoryIds || [],
          upsellIds: p.upsellIds || [],
        },
        status: 'pending',
        autoSafeEligible: false,
        adminLockProtected: false,
      });
    }
  }

  const languageSummaries: LanguageAuditSummary[] = ALL_LANGUAGE_CODES.map((l) => {
    const b = languageAgg.get(l)!;
    return {
      language: l,
      productCount: b.count,
      contaminationCount: b.contamination,
      missingTranslationCount: b.missingTrans,
      seoGapCount: b.seoGaps,
    };
  });

  const totalProducts = products.length;
  const averageProductScore = totalProducts > 0 ? Math.round(overallScoreSum / totalProducts) : 0;
  const seoHealthScore = totalProducts > 0 ? Math.round(seoScoreSum / totalProducts) : 0;
  const translationCoverageScore =
    totalProducts > 0 ? Math.round(translationCoverageSum / totalProducts) : 0;
  const catalogueHealthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        averageProductScore * 0.65 +
          seoHealthScore * 0.2 +
          Math.max(0, 100 - Math.min(40, duplicateClusters.length * 2)) * 0.15
      )
    )
  );

  // Build priority tasks summary
  const moduleCounts = new Map<AiModuleType, { count: number; priority: AiPriorityLevel }>();
  for (const r of recommendations) {
    const cur = moduleCounts.get(r.module) || { count: 0, priority: r.priority };
    cur.count += 1;
    if (r.priority === 'critical') cur.priority = 'critical';
    moduleCounts.set(r.module, cur);
  }
  const priorityTasks: AiPriorityTaskItem[] = Array.from(moduleCounts.entries())
    .map(([module, meta]) => ({
      priority: meta.priority,
      module,
      count: meta.count,
      summary: `${meta.count} ${module.replace(/_/g, ' ')} candidate(s) queued for verification.`,
    }))
    .sort((a, b) => b.count - a.count);

  // Admin Description Quality Checks & 9-Point Publishing Readiness Gate
  const shortBodyCounts = new Map<string, number>();
  const longBodyCounts = new Map<string, number>();
  for (const rec of activeRecords) {
    const p = rec.product;
    const sc = sanitizeProductText(p.shortDescription || '').cleaned.trim().toLowerCase();
    const lc = sanitizeProductText(p.longDescription || '').cleaned.trim().toLowerCase();
    if (sc && !isPlaceholderDescription(sc)) {
      shortBodyCounts.set(sc, (shortBodyCounts.get(sc) || 0) + 1);
    }
    if (lc && !isPlaceholderDescription(lc)) {
      longBodyCounts.set(lc, (longBodyCounts.get(lc) || 0) + 1);
    }
  }

  const descriptionQualityRecords: DescriptionQualityRecord[] = [];
  let missingShortCount = 0;
  let missingLongCount = 0;
  let lowQualityCount = 0;
  let duplicateDescriptionCount = 0;
  let missingSpecificationsCount = 0;
  let missingTablesCount = 0;
  let missingPackageInfoCount = 0;
  let catalogueCompleteCount = 0;
  let blockedFromPublishingCount = 0;

  for (const rec of activeRecords) {
    const p = rec.product;
    const lang = ((p.language || p.languageCode || 'en').slice(0, 2) || 'en') as SupportedLanguage;
    const shortClean = sanitizeProductText(p.shortDescription || '').cleaned;
    const longClean = sanitizeProductText(p.longDescription || '').cleaned;
    const issues: DescriptionQualityIssueType[] = [];

    const missingShort = isPlaceholderDescription(shortClean);
    const missingLong = isPlaceholderDescription(longClean);
    if (missingShort) {
      missingShortCount++;
      issues.push('missing_short_description');
    }
    if (missingLong) {
      missingLongCount++;
      issues.push('missing_long_description');
    }

    const isLowQuality =
      (!missingShort && shortClean.length < 85) ||
      (!missingLong && longClean.length < 220) ||
      (!shortClean.includes('\n') && !shortClean.includes('•') && shortClean.length < 160);
    if (isLowQuality) {
      lowQualityCount++;
      issues.push('low_quality_description');
    }

    const dupShort = !missingShort && (shortBodyCounts.get(shortClean.trim().toLowerCase()) || 0) > 1;
    const dupLong = !missingLong && (longBodyCounts.get(longClean.trim().toLowerCase()) || 0) > 1;
    if (dupShort || dupLong) {
      duplicateDescriptionCount++;
      issues.push('duplicate_description');
    }

    const specCount =
      Object.keys(p.specifications || {}).length +
      Object.keys(p.attributes || {}).length +
      (p.weight ? 1 : 0) +
      (p.length || p.width || p.height ? 1 : 0);
    if (specCount === 0) {
      missingSpecificationsCount++;
      issues.push('missing_specifications');
    }
    if (specCount < 2) {
      missingTablesCount++;
      issues.push('missing_tables');
    }

    const hasPackageMention =
      (p.bundleItems && p.bundleItems.length > 0) ||
      /package contents|included|what's included|lieferumfang|contenu|contenido/i.test(
        `${shortClean}\n${longClean}`
      );
    if (!hasPackageMention) {
      missingPackageInfoCount++;
      issues.push('missing_package_info');
    }

    const publishingReadiness = evaluatePublishingReadiness(p, !rec.isStagingOrUncategorized);
    if (publishingReadiness.readyForPublishing) {
      catalogueCompleteCount++;
    }
    if (!publishingReadiness.mandatoryDescriptionsPassed) {
      blockedFromPublishingCount++;
    }

    descriptionQualityRecords.push({
      productId: p.productId,
      sku: p.sku,
      productName: p.productName,
      language: lang,
      status: p.status,
      shortLength: shortClean.length,
      longLength: longClean.length,
      specCount,
      issues,
      publishingReadiness,
    });
  }

  const descriptionQualitySummary: DescriptionQualitySummary = {
    totalAudited: activeRecords.length,
    missingShortCount,
    missingLongCount,
    lowQualityCount,
    duplicateDescriptionCount,
    missingSpecificationsCount,
    missingTablesCount,
    missingPackageInfoCount,
    catalogueCompleteCount,
    blockedFromPublishingCount,
  };

  return {
    scannedAt: nowIso,
    totalProducts,
    totalCategories: params.categories.length,
    totalBrands: params.brands.length,
    catalogueHealthScore,
    seoHealthScore,
    translationCoverageScore,
    averageProductScore,
    scores: scores.sort((a, b) => a.overallScore - b.overallScore),
    recommendations,
    categoryIssues,
    duplicateClusters,
    languageSummaries,
    imageFindings,
    relationships,
    seoIssuesCount: seoIssueTotal,
    priorityTasks,
    descriptionQualitySummary,
    descriptionQualityRecords,
  };
}

export function buildExecutiveReportSnapshot(
  scan: AiCatalogScanResult,
  cadence: AiIntelligenceReportEntity['cadence']
): AiIntelligenceReportEntity {
  const now = new Date().toISOString();
  const languageBreakdown: Record<string, number> = {};
  for (const row of scan.languageSummaries) {
    languageBreakdown[row.language] = row.productCount;
  }

  return {
    reportId: `ai_rep_${cadence}_${Date.now()}`,
    cadence,
    generatedAt: now,
    totalProducts: scan.totalProducts,
    catalogueHealthScore: scan.catalogueHealthScore,
    seoHealthScore: scan.seoHealthScore,
    translationCoverageScore: scan.translationCoverageScore,
    averageProductScore: scan.averageProductScore,
    languageBreakdown,
    categoryConflictsCount: scan.categoryIssues.length,
    duplicateGroupsCount: scan.duplicateClusters.length,
    imageAuditIssuesCount: scan.imageFindings.length,
    pendingRecommendationsCount: scan.recommendations.length,
    priorityTasks: scan.priorityTasks,
    summary: `${cadence.toUpperCase()} AI Executive Digest: ${scan.totalProducts} products audited. Catalogue Health ${scan.catalogueHealthScore}%, SEO Health ${scan.seoHealthScore}%, Translation Coverage ${scan.translationCoverageScore}%. Detected ${scan.recommendations.length} factual improvement items, ${scan.categoryIssues.length} category findings, ${scan.duplicateClusters.length} duplicate clusters, and ${scan.imageFindings.length} Firebase image findings.`,
  };
}
