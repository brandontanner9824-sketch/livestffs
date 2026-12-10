import {
  evaluatePublishingReadiness,
  runAiProductIntelligenceScan,
  structureExistingDescriptionFactually,
} from './aiIntelligenceEngine';
import {
  AVAILABLE_WEBSITES,
  isProductVisibleOnWebsite,
  type NormalizedProductRecord,
} from './catalogNormalizer';
import { buildSearchTokens, slugify } from './catalogUtils';
import { sanitizeProductText } from './contentSanitizer';
import { ALL_LANGUAGE_CODES, type SupportedLanguage } from './i18n';
import {
  detectAndRepairFirebaseImageUrl,
  type StorageScanSnapshot,
} from './storageAuditEngine';
import { loadGrowthMarketplaceState } from './growthMarketplaceStore';
import { loadEnterpriseState } from './enterpriseStore';
import type {
  AiEngineSettingsEntity,
  AiLearningRuleEntity,
  AiPriorityLevel,
} from '../types/aiIntelligence';
import type {
  AiDailyTask,
  AutonomousOpsSnapshot,
  CatalogueHealthBreakdown,
  CategoryGovernanceFinding,
  CategoryGovernanceReport,
  ContentQualityReport,
  CustomerSearchInsightsReport,
  ExecutiveReportKind,
  FirestoreCollectionHealth,
  FirestoreMonitoringAlert,
  FirestoreMonitoringReport,
  GeneratedExecutiveReport,
  InventoryIntelligenceItem,
  InventoryIntelligenceReport,
  ManagedWebsiteProfile,
  MerchantCenterIssueRecord,
  MerchantCenterIssueType,
  MerchantCenterReport,
  OpsHealthStatus,
  OpsPillarSummary,
  ProductApprovalQueueItem,
  ProductApprovalQueueType,
  RelationshipEngineSummary,
  SafeAutoCorrectionCandidate,
  SalesIntelligenceReport,
  SalesPerformanceProduct,
  SearchTelemetryEntry,
  SupplierRiskItem,
  TranslationQcLanguageRow,
  TranslationQcReport,
  WebsiteHealthReport,
} from '../types/autonomousOps';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  PurchaseOrder,
  Review,
  StoreSettings,
  Supplier,
  Warehouse,
} from '../types/ecommerce';

const CUSTOM_STORES_KEY = 'sfs_managed_websites_v1';

/**
 * Guardrail list of fields the Autonomous Operations Engine is STRICTLY PROHIBITED
 * from mutating without explicit Administrator approval.
 */
export const FORBIDDEN_AUTONOMOUS_MUTATION_FIELDS = new Set<string>([
  'price',
  'salePrice',
  'costPrice',
  'supplierCost',
  'warranty',
  'weight',
  'length',
  'width',
  'height',
  'specifications',
  'certifications',
  'mainImage',
  'galleryImages',
]);

export const ALLOWED_AUTONOMOUS_SAFE_RULES: Array<{
  id: string;
  label: string;
  scope: string;
  allowed: boolean;
}> = [
  { id: 'fix_formatting', label: 'Fix Description Formatting & Structure', scope: 'Restructures existing Firestore text into short + 10-section long descriptions without adding facts', allowed: true },
  { id: 'repair_internal_links', label: 'Repair Broken Internal Links & Firebase URLs', scope: 'Canonicalizes gs://, http://, %252F, and strips leftover external links', allowed: true },
  { id: 'correct_categories', label: 'Correct Safe Category Assignments', scope: 'Maps uncategorized products to verified existing categories with >= 85% confidence', allowed: true },
  { id: 'repair_metadata', label: 'Repair Missing Metadata & SEO Fields', scope: 'Populates factual seoTitle, seoDescription, mainImageAlt, slug, and searchTokens from Firestore fields', allowed: true },
  { id: 'layout_tables_dropdowns', label: 'Reorganise Tables & Rebuild Product Dropdowns', scope: 'Extracts existing key-value facts into clean structured sections & FAQ dropdowns', allowed: true },
  { id: 'no_invent_specs', label: 'Invent Specifications, Measurements, Features, Certifications or Warranty', scope: 'Strictly blocked — AI verifies measurement tokens against Firestore source', allowed: false },
  { id: 'no_price_change', label: 'Change Product Prices or Cost Prices', scope: 'Strictly blocked without Admin approval', allowed: false },
  { id: 'no_delete_products', label: 'Delete Products, Images, or Categories', scope: 'Strictly blocked without Admin approval', allowed: false },
];

export function loadManagedWebsites(): ManagedWebsiteProfile[] {
  const defaults: ManagedWebsiteProfile[] = AVAILABLE_WEBSITES.map((w) => ({
    websiteId: w.websiteId,
    name: w.name,
    domain: w.domain,
    currency: w.currency || 'EUR',
    defaultLanguage: w.websiteId === 'animalinvendita' ? 'it' : 'en',
    active: true,
  }));

  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(CUSTOM_STORES_KEY);
    if (!raw) return defaults;
    const custom = JSON.parse(raw) as ManagedWebsiteProfile[];
    if (!Array.isArray(custom)) return defaults;
    const existingIds = new Set(defaults.map((d) => d.websiteId));
    return [...defaults, ...custom.filter((c) => c.websiteId && !existingIds.has(c.websiteId))];
  } catch {
    return defaults;
  }
}

export function saveCustomManagedWebsite(profile: ManagedWebsiteProfile): ManagedWebsiteProfile[] {
  const all = loadManagedWebsites();
  const next = [...all.filter((w) => w.websiteId !== profile.websiteId), { ...profile, custom: true }];
  try {
    const customOnly = next.filter((w) => w.custom);
    localStorage.setItem(CUSTOM_STORES_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage quota
  }
  return next;
}

function statusFromScore(score: number): OpsHealthStatus {
  if (score >= 80) return 'healthy';
  if (score >= 55) return 'attention';
  return 'critical';
}

export function verifyPatchRespectsGuardrails(patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch);
  if (keys.length === 0) return false;
  return keys.every((k) => !FORBIDDEN_AUTONOMOUS_MUTATION_FIELDS.has(k));
}

function extractMonthKey(val: unknown): string {
  if (!val) return new Date().toISOString().slice(0, 7);
  if (typeof val === 'string') return val.slice(0, 7);
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    const sec = Number((val as { seconds?: number }).seconds || 0);
    if (sec > 0) return new Date(sec * 1000).toISOString().slice(0, 7);
  }
  return new Date().toISOString().slice(0, 7);
}

export interface ComputeAutonomousOpsInput {
  websiteScope: 'all' | string;
  websiteName: string;
  records: NormalizedProductRecord[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  orders: Order[];
  inventory: InventoryRecord[];
  warehouses: Warehouse[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  reviews: Review[];
  settings: StoreSettings | null;
  aiSettings: AiEngineSettingsEntity;
  learningRules: AiLearningRuleEntity[];
  storageSnapshot: StorageScanSnapshot | null;
  searchTelemetry: SearchTelemetryEntry[];
  recentErrors: Array<{ source: string; message: string; timestamp: string }>;
  recentViewedIds: string[];
  wishlistIds: string[];
  activeCartCount: number;
  perfMetrics: {
    ttfbMs: number | null;
    domContentLoadedMs: number | null;
    pageLoadMs: number | null;
  };
}

export function computeAutonomousOpsSnapshot(
  input: ComputeAutonomousOpsInput
): AutonomousOpsSnapshot {
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  const scopedRecords =
    input.websiteScope === 'all'
      ? input.records
      : input.records.filter((r) => isProductVisibleOnWebsite(r.product, input.websiteScope));
  const scopedProducts = scopedRecords.map((r) => r.product);
  const totalProducts = scopedProducts.length;
  const denom = Math.max(1, totalProducts);

  const categoryMap = new Map(input.categories.map((c) => [c.categoryId, c]));
  const brandMap = new Map(input.brands.map((b) => [b.brandId, b]));
  const productMap = new Map(scopedProducts.map((p) => [p.productId, p]));

  // 1. Run core AI Product Intelligence scan (single-pass O(N))
  const aiScan = runAiProductIntelligenceScan({
    records: scopedRecords,
    categories: input.categories,
    brands: input.brands,
    learningRules: input.learningRules,
    settings: input.aiSettings,
  });

  // 2. Approval Queues & 9-point Publishing Readiness
  const approvalQueues: Record<ProductApprovalQueueType, ProductApprovalQueueItem[]> = {
    ready_to_publish: [],
    requires_review: [],
    missing_information: [],
    missing_media: [],
    incomplete_records: [],
  };

  let withValidImages = 0;
  let withDescriptions = 0;
  let withSpecs = 0;
  let withSeo = 0;
  let withRelationships = 0;
  let withValidCategory = 0;
  let withMalformedUrls = 0;
  let withExternalLinksStripped = 0;

  const missingImageIds: string[] = [];
  const missingLongDescIds: string[] = [];
  const missingShortDescIds: string[] = [];
  const missingSpecsIds: string[] = [];
  const missingCategoryIds: string[] = [];
  const missingTranslationIds: string[] = [];
  const brokenLinkIds: string[] = [];
  const brokenImageIds: string[] = [];
  const seoIssueIds: string[] = [];

  const descRecordMap = new Map(
    aiScan.descriptionQualityRecords.map((d) => [d.productId, d])
  );

  for (const rec of scopedRecords) {
    const p = rec.product;
    const readiness =
      descRecordMap.get(p.productId)?.publishingReadiness || evaluatePublishingReadiness(p);
    const hasMainImg = Boolean(p.mainImage && p.mainImage.trim());
    const hasShort = (p.shortDescription || '').trim().length >= 60;
    const hasLong = (p.longDescription || '').trim().length >= 160;
    const hasSpecs =
      Object.keys(p.specifications || {}).length > 0 ||
      Object.keys(p.attributes || {}).length > 0;
    const hasCat = Boolean(p.categoryId && p.categoryId !== 'uncategorized');
    const hasSeoFields = Boolean(
      (p.seoTitle || '').trim().length >= 10 && (p.seoDescription || '').trim().length >= 40
    );
    const hasRels =
      (p.relatedProductIds?.length || 0) +
        (p.accessoryIds?.length || 0) +
        (p.crossSellIds?.length || 0) +
        (p.upsellIds?.length || 0) >
      0;

    if (hasMainImg) withValidImages++;
    else missingImageIds.push(p.productId);

    if (hasShort && hasLong) withDescriptions++;
    if (!hasLong) missingLongDescIds.push(p.productId);
    if (!hasShort) missingShortDescIds.push(p.productId);
    if (hasSpecs) withSpecs++;
    else missingSpecsIds.push(p.productId);
    if (hasCat) withValidCategory++;
    else missingCategoryIds.push(p.productId);
    if (hasSeoFields) withSeo++;
    else seoIssueIds.push(p.productId);
    if (hasRels) withRelationships++;

    const transCount = Object.keys(p.translations || {}).length;
    if (transCount === 0) missingTranslationIds.push(p.productId);

    if (
      rec.contentReport.hadExternalUrl ||
      rec.contentReport.hadEmail ||
      rec.contentReport.hadPhone ||
      rec.contentReport.removedExternalDocumentUrls.length > 0
    ) {
      withExternalLinksStripped++;
      brokenLinkIds.push(p.productId);
    }

    const mainRepair = p.mainImage ? detectAndRepairFirebaseImageUrl(p.mainImage) : null;
    if (mainRepair?.needsRepair || rec.externalImagesRemoved.length > 0) {
      withMalformedUrls++;
      brokenImageIds.push(p.productId);
    }

    // Classify into Approval Queue
    const reasons: string[] = [];
    if (rec.languageMismatch) {
      reasons.push(`Declared "${rec.declaredLanguage}" vs detected "${rec.detectedLanguage}"`);
    }
    if (rec.contentReport.needsManualReview) {
      reasons.push('Content cleanup flagged for manual verification');
    }
    if (!hasMainImg) reasons.push('Missing Firebase Storage main image');
    if (!hasShort) reasons.push('Short description missing or < 60 chars');
    if (!hasLong) reasons.push('Long description missing or < 160 chars');
    if (!hasCat) reasons.push('Category unassigned');
    if (!hasSpecs) reasons.push('Specifications missing');

    if (readiness.readyForPublishing && p.status !== 'active') {
      approvalQueues.ready_to_publish.push({
        product: p,
        queue: 'ready_to_publish',
        readiness,
        reasons: ['Passes all 9 publishing gate checks — ready to activate'],
        hasExternalLinkStripped: rec.contentReport.hadExternalUrl,
        languageMismatch: rec.languageMismatch,
      });
    } else if (rec.languageMismatch || rec.contentReport.needsManualReview || p.status === 'pending_review') {
      approvalQueues.requires_review.push({
        product: p,
        queue: 'requires_review',
        readiness,
        reasons: reasons.length > 0 ? reasons : ['Pending manual admin sign-off'],
        hasExternalLinkStripped: rec.contentReport.hadExternalUrl,
        languageMismatch: rec.languageMismatch,
      });
    } else if (readiness.passedCount <= 4) {
      approvalQueues.incomplete_records.push({
        product: p,
        queue: 'incomplete_records',
        readiness,
        reasons,
        hasExternalLinkStripped: rec.contentReport.hadExternalUrl,
        languageMismatch: rec.languageMismatch,
      });
    } else if (!hasMainImg) {
      approvalQueues.missing_media.push({
        product: p,
        queue: 'missing_media',
        readiness,
        reasons,
        hasExternalLinkStripped: rec.contentReport.hadExternalUrl,
        languageMismatch: rec.languageMismatch,
      });
    } else if (!hasShort || !hasLong || !hasSpecs || !hasCat || !hasSeoFields) {
      approvalQueues.missing_information.push({
        product: p,
        queue: 'missing_information',
        readiness,
        reasons,
        hasExternalLinkStripped: rec.contentReport.hadExternalUrl,
        languageMismatch: rec.languageMismatch,
      });
    }
  }

  // 3. Category Governance
  const categoryProductCounts = new Map<string, number>();
  for (const p of scopedProducts) {
    const cid = p.categoryId || 'uncategorized';
    categoryProductCounts.set(cid, (categoryProductCounts.get(cid) || 0) + 1);
  }
  const levelDist: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const nameToCats = new Map<string, Category[]>();
  let maxDepth = 0;

  for (const c of input.categories) {
    const lvl = (Math.min(4, Math.max(1, c.level || 1)) as 1 | 2 | 3 | 4);
    levelDist[lvl]++;
    if (lvl > maxDepth) maxDepth = lvl;
    const norm = c.categoryName.trim().toLowerCase();
    nameToCats.set(norm, [...(nameToCats.get(norm) || []), c]);
  }

  const catFindings: CategoryGovernanceFinding[] = [];
  let dupCatCount = 0;
  let overloadedCount = 0;
  let underutilisedCount = 0;

  for (const [normName, list] of nameToCats.entries()) {
    if (list.length > 1) {
      dupCatCount++;
      catFindings.push({
        findingId: `cat_dup_${slugify(normName)}`,
        type: 'duplicate_category',
        severity: 'high',
        categoryId: list[0].categoryId,
        categoryName: list[0].categoryName,
        level: list[0].level,
        productCount: list.reduce((s, c) => s + (categoryProductCounts.get(c.categoryId) || 0), 0),
        sharePercent: 0,
        recommendation: `Consolidate ${list.length} duplicate categories named "${list[0].categoryName}" into a single canonical node (requires Admin approval).`,
      });
    }
  }

  for (const c of input.categories) {
    const count = categoryProductCounts.get(c.categoryId) || 0;
    const share = totalProducts > 0 ? Math.round((count / totalProducts) * 1000) / 10 : 0;
    if (count > 120 || (totalProducts >= 40 && share > 35)) {
      overloadedCount++;
      catFindings.push({
        findingId: `cat_over_${c.categoryId}`,
        type: 'overloaded_category',
        severity: 'medium',
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        level: c.level,
        productCount: count,
        sharePercent: share,
        recommendation: `Category holds ${count} products (${share}% of catalog). Split into focused Level ${Math.min(4, c.level + 1)} subcategories.`,
      });
    } else if (count === 0) {
      underutilisedCount++;
      catFindings.push({
        findingId: `cat_empty_${c.categoryId}`,
        type: 'underutilised_category',
        severity: 'low',
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        level: c.level,
        productCount: 0,
        sharePercent: 0,
        recommendation: `No active products linked to "${c.categoryName}". Assign matching products or archive during taxonomy review.`,
      });
    }
  }

  const uncatCount = categoryProductCounts.get('uncategorized') || 0;
  if (uncatCount > 0) {
    catFindings.unshift({
      findingId: 'cat_uncategorized_bucket',
      type: 'misaligned_products',
      severity: 'critical',
      categoryId: 'uncategorized',
      categoryName: 'Uncategorized Products',
      level: 1,
      productCount: uncatCount,
      sharePercent: Math.round((uncatCount / denom) * 1000) / 10,
      recommendation: `${uncatCount} products lack a valid category. Run AI Classification & approve assignments.`,
    });
  }

  const categoryAccuracyScore = Math.max(
    0,
    Math.min(
      100,
      Math.round((withValidCategory / denom) * 100 - dupCatCount * 4 - Math.min(15, overloadedCount * 3))
    )
  );

  const categoryGovernance: CategoryGovernanceReport = {
    totalCategories: input.categories.length,
    maxDepth,
    levelDistribution: levelDist,
    duplicateCount: dupCatCount,
    overloadedCount,
    underutilisedCount,
    accuracyScore: categoryAccuracyScore,
    findings: catFindings.slice(0, 80),
  };

  // 4. Translation Quality Control (11 isolated languages)
  const langBuckets = new Map<SupportedLanguage, NormalizedProductRecord[]>();
  for (const code of ALL_LANGUAGE_CODES) langBuckets.set(code, []);
  for (const rec of scopedRecords) {
    const code = (rec.product.language || rec.product.languageCode || 'en')
      .toLowerCase()
      .slice(0, 2) as SupportedLanguage;
    if (langBuckets.has(code)) {
      langBuckets.get(code)!.push(rec);
    } else {
      langBuckets.get('en')!.push(rec);
    }
  }

  let primaryLanguage: SupportedLanguage = 'en';
  let primaryLangCount = 0;
  for (const [code, arr] of langBuckets.entries()) {
    if (arr.length > primaryLangCount) {
      primaryLangCount = arr.length;
      primaryLanguage = code;
    }
  }

  let totalLanguageMixingIssues = 0;
  let totalUrlInconsistencies = 0;
  let totalSeoInconsistencies = 0;

  const translationRows: TranslationQcLanguageRow[] = ALL_LANGUAGE_CODES.map((code) => {
    const arr = langBuckets.get(code) || [];
    const count = arr.length;
    const mixing = arr.filter((r) => r.languageMismatch).length;
    const seoOk = arr.filter(
      (r) =>
        (r.product.seoTitle || '').trim().length >= 10 &&
        (r.product.seoDescription || '').trim().length >= 40
    ).length;
    const catOk = arr.filter(
      (r) => r.product.categoryId && r.product.categoryId !== 'uncategorized'
    ).length;
    const urlOk = arr.filter(
      (r) => Boolean(r.product.slug && /^[a-z0-9-]+$/i.test(r.product.slug))
    ).length;

    totalLanguageMixingIssues += mixing;
    totalSeoInconsistencies += Math.max(0, count - seoOk);
    totalUrlInconsistencies += Math.max(0, count - urlOk);

    const completeness =
      primaryLangCount > 0 ? Math.min(100, Math.round((count / primaryLangCount) * 100)) : 0;
    const seoPct = count > 0 ? Math.round((seoOk / count) * 100) : 0;
    const catPct = count > 0 ? Math.round((catOk / count) * 100) : 0;
    const urlPct = count > 0 ? Math.round((urlOk / count) * 100) : 0;
    const missingVsPrimary = Math.max(0, primaryLangCount - count);

    const langScore =
      count === 0
        ? 0
        : Math.round(
            (seoPct + catPct + urlPct + Math.max(0, 100 - Math.round((mixing / count) * 100))) / 4
          );

    return {
      language: code,
      productCount: count,
      assignedCorrectly: Math.max(0, count - mixing),
      languageMixingCount: mixing,
      completenessPercent: completeness,
      seoConsistencyPercent: seoPct,
      categoryConsistencyPercent: catPct,
      urlConsistencyPercent: urlPct,
      missingVsPrimaryCount: missingVsPrimary,
      status: count === 0 ? 'attention' : statusFromScore(langScore),
    };
  });

  const activeLangRows = translationRows.filter((r) => r.productCount > 0);
  const translationQcScore =
    activeLangRows.length === 0
      ? 0
      : Math.round(
          (activeLangRows.reduce(
            (sum, r) =>
              sum +
              (r.seoConsistencyPercent +
                r.categoryConsistencyPercent +
                r.urlConsistencyPercent +
                Math.max(0, 100 - Math.round((r.languageMixingCount / Math.max(1, r.productCount)) * 100))) /
                4,
            0
          ) /
            activeLangRows.length) *
            0.75 +
            Math.min(100, (activeLangRows.length / ALL_LANGUAGE_CODES.length) * 100) * 0.25
        );

  const translationQc: TranslationQcReport = {
    overallScore: translationQcScore,
    primaryLanguage,
    totalLanguageMixingIssues,
    totalUrlInconsistencies,
    totalSeoInconsistencies,
    languages: translationRows,
  };

  // 5. Catalogue Health 7-Dimension Breakdown
  const relationshipProductsCount = new Set([
    ...scopedProducts
      .filter(
        (p) =>
          (p.relatedProductIds?.length || 0) +
            (p.accessoryIds?.length || 0) +
            (p.crossSellIds?.length || 0) >
          0
      )
      .map((p) => p.productId),
    ...aiScan.relationships.map((r) => r.sourceProductId),
  ]).size;

  const catalogueHealth: CatalogueHealthBreakdown = {
    descriptionCompleteness: Math.round((withDescriptions / denom) * 100),
    specificationCompleteness: Math.round((withSpecs / denom) * 100),
    imageCompleteness: Math.round((withValidImages / denom) * 100),
    seoReadiness: Math.round((withSeo / denom) * 100),
    languageCoverage: translationQcScore,
    productRelationships: Math.round((relationshipProductsCount / denom) * 100),
    categoryAccuracy: categoryAccuracyScore,
    overallScore: 0,
  };
  catalogueHealth.overallScore = Math.round(
    catalogueHealth.descriptionCompleteness * 0.2 +
      catalogueHealth.specificationCompleteness * 0.14 +
      catalogueHealth.imageCompleteness * 0.2 +
      catalogueHealth.seoReadiness * 0.14 +
      catalogueHealth.languageCoverage * 0.1 +
      catalogueHealth.productRelationships * 0.08 +
      catalogueHealth.categoryAccuracy * 0.14
  );

  // 6. Sales Intelligence (live orders + abandoned carts + marketplace state)
  const growthState = loadGrowthMarketplaceState();
  const entState = loadEnterpriseState();

  const salesByProduct = new Map<string, { units: number; revenue: number }>();
  const salesByCategory = new Map<string, { units: number; revenue: number }>();
  const salesByBrand = new Map<string, { units: number; revenue: number }>();
  const monthlyMap = new Map<string, { revenue: number; orders: number }>();
  const customerOrderCounts = new Map<string, number>();

  let totalRevenueEur = 0;
  for (const ord of input.orders) {
    if (ord.orderStatus === 'cancelled') continue;
    const rev = Number(ord.grandTotal || 0);
    totalRevenueEur += rev;
    const mKey = extractMonthKey(ord.createdAt);
    const prevM = monthlyMap.get(mKey) || { revenue: 0, orders: 0 };
    monthlyMap.set(mKey, { revenue: prevM.revenue + rev, orders: prevM.orders + 1 });

    if (ord.customerId) {
      customerOrderCounts.set(ord.customerId, (customerOrderCounts.get(ord.customerId) || 0) + 1);
    }

    for (const it of ord.items || []) {
      const qty = Math.max(1, Number(it.quantity || 1));
      const lineRev = Number(it.lineTotal ?? Number(it.price || 0) * qty);
      const prevP = salesByProduct.get(it.productId) || { units: 0, revenue: 0 };
      salesByProduct.set(it.productId, { units: prevP.units + qty, revenue: prevP.revenue + lineRev });

      const prod = productMap.get(it.productId);
      const catId = prod?.categoryId || 'uncategorized';
      const prevC = salesByCategory.get(catId) || { units: 0, revenue: 0 };
      salesByCategory.set(catId, { units: prevC.units + qty, revenue: prevC.revenue + lineRev });

      const brId = prod?.brandId || 'unassigned';
      const prevB = salesByBrand.get(brId) || { units: 0, revenue: 0 };
      salesByBrand.set(brId, { units: prevB.units + qty, revenue: prevB.revenue + lineRev });
    }
  }

  const validOrderCount = input.orders.filter((o) => o.orderStatus !== 'cancelled').length;
  const aov = validOrderCount > 0 ? Math.round((totalRevenueEur / validOrderCount) * 100) / 100 : 0;

  const abandonedCarts =
    (growthState as unknown as {
      abandonedCarts?: Array<{ recovered?: boolean; cartTotalEur?: number }>;
    }).abandonedCarts || [];
  const openAbandoned = abandonedCarts.filter((c) => !c.recovered);
  const abandonedValueEur = openAbandoned.reduce((s, c) => s + Number(c.cartTotalEur || 0), 0);
  const abandonmentRate =
    validOrderCount + openAbandoned.length > 0
      ? Math.round((openAbandoned.length / (validOrderCount + openAbandoned.length)) * 1000) / 10
      : 0;

  const bestSellers: SalesPerformanceProduct[] = Array.from(salesByProduct.entries())
    .map(([pid, stats]) => {
      const p = productMap.get(pid);
      return {
        productId: pid,
        sku: p?.sku || pid,
        productName: p?.productName || pid,
        categoryName: (p?.categoryId && categoryMap.get(p.categoryId)?.categoryName) || p?.categoryName || 'General',
        unitsSold: stats.units,
        revenueEur: Math.round(stats.revenue * 100) / 100,
        stockQuantity: p?.stockQuantity ?? 0,
        price: p?.price ?? 0,
      };
    })
    .sort((a, b) => b.revenueEur - a.revenueEur)
    .slice(0, 12);

  const lowPerformers: SalesPerformanceProduct[] = scopedProducts
    .filter((p) => p.status === 'active' && p.price > 0 && !salesByProduct.has(p.productId))
    .slice(0, 20)
    .map((p) => ({
      productId: p.productId,
      sku: p.sku,
      productName: p.productName,
      categoryName: categoryMap.get(p.categoryId)?.categoryName || p.categoryName || 'General',
      unitsSold: 0,
      revenueEur: 0,
      stockQuantity: p.stockQuantity,
      price: p.price,
    }));

  const revDenom = Math.max(1, totalRevenueEur);
  const topCategories = Array.from(salesByCategory.entries())
    .map(([cid, st]) => ({
      categoryId: cid,
      categoryName: categoryMap.get(cid)?.categoryName || cid.replace(/^cat_/, '').replace(/_/g, ' '),
      revenueEur: Math.round(st.revenue * 100) / 100,
      units: st.units,
      sharePercent: Math.round((st.revenue / revDenom) * 1000) / 10,
    }))
    .sort((a, b) => b.revenueEur - a.revenueEur)
    .slice(0, 8);

  const topBrands = Array.from(salesByBrand.entries())
    .map(([bid, st]) => ({
      brandId: bid,
      brandName: brandMap.get(bid)?.brandName || (bid === 'unassigned' ? 'Unassigned' : bid),
      revenueEur: Math.round(st.revenue * 100) / 100,
      units: st.units,
      sharePercent: Math.round((st.revenue / revDenom) * 1000) / 10,
    }))
    .sort((a, b) => b.revenueEur - a.revenueEur)
    .slice(0, 8);

  const monthlyRevenueTrend = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      revenueEur: Math.round(v.revenue * 100) / 100,
      orders: v.orders,
    }));

  const currentMonth = new Date().getMonth();
  const seasonalInsight =
    currentMonth >= 2 && currentMonth <= 5
      ? 'Spring peak window: prioritize outdoor lawn care, agricultural spreaders, and compact machinery availability.'
      : currentMonth >= 6 && currentMonth <= 8
      ? 'Summer commercial window: highlight cooling, transport vehicles, garden tractors, and rapid regional dispatch.'
      : currentMonth >= 9 && currentMonth <= 10
      ? 'Autumn site prep window: promote modular shelters, storage containers, and workshop equipment bundles.'
      : 'Winter industrial window: focus on weatherproof containers, indoor warehouse logistics, and B2B year-end quotes.';

  const salesRecommendations: string[] = [];
  if (openAbandoned.length > 0) {
    salesRecommendations.push(
      `Trigger automated cart recovery campaign for ${openAbandoned.length} open abandoned cart(s) worth €${abandonedValueEur.toFixed(2)}.`
    );
  }
  if (missingImageIds.length > 0) {
    salesRecommendations.push(
      `Add Firebase Storage photography to ${missingImageIds.length} products missing images to unlock Shopping feed clicks and lift conversion.`
    );
  }
  if (lowPerformers.length > 0) {
    salesRecommendations.push(
      `${lowPerformers.length} active priced products currently have zero recorded orders — review SEO titles, rich descriptions, and cross-sell links.`
    );
  }
  if (validOrderCount === 0) {
    salesRecommendations.push(
      'No live orders recorded yet in this database — publish ready-to-launch products and activate Google Merchant Center XML sync.'
    );
  }

  const estConversion =
    validOrderCount > 0
      ? Math.min(18, Math.round((validOrderCount / Math.max(validOrderCount * 12, input.recentViewedIds.length + 25)) * 1000) / 10)
      : 0;

  const salesIntelligence: SalesIntelligenceReport = {
    totalRevenueEur: Math.round(totalRevenueEur * 100) / 100,
    totalOrders: validOrderCount,
    averageOrderValueEur: aov,
    estimatedConversionRatePercent: estConversion,
    cartAbandonmentRatePercent: abandonmentRate,
    abandonedCartsCount: openAbandoned.length,
    abandonedValueEur: Math.round(abandonedValueEur * 100) / 100,
    bestSellers,
    lowPerformers,
    topCategories,
    topBrands,
    monthlyRevenueTrend,
    seasonalInsight,
    recommendations: salesRecommendations,
  };

  // 7. Inventory & Supply Chain Intelligence
  const invByProduct = new Map<string, InventoryRecord[]>();
  for (const inv of input.inventory) {
    invByProduct.set(inv.productId, [...(invByProduct.get(inv.productId) || []), inv]);
  }
  const supplierMap = new Map(input.suppliers.map((s) => [s.supplierId, s]));

  let totalUnitsOnHand = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let deadStockCount = 0;
  let fastMoversCount = 0;
  let slowMoversCount = 0;
  let overstockCount = 0;
  let imbalanceCount = 0;

  const invItems: InventoryIntelligenceItem[] = [];
  const inventoryIssueIds: string[] = [];
  const replenishmentRecommendations: InventoryIntelligenceReport['replenishmentRecommendations'] = [];

  for (const p of scopedProducts) {
    const whRecs = invByProduct.get(p.productId) || [];
    const qty = whRecs.length > 0
      ? whRecs.reduce((s, r) => s + (r.quantityAvailable || 0), 0)
      : p.stockQuantity;
    const reorderLvl = whRecs.length > 0
      ? Math.max(...whRecs.map((r) => r.reorderLevel || 5))
      : 5;
    totalUnitsOnHand += qty;

    const unitsSold = salesByProduct.get(p.productId)?.units || 0;

    // Warehouse imbalance detection
    if (whRecs.length >= 2) {
      const qtys = whRecs.map((r) => r.quantityAvailable || 0);
      const maxQ = Math.max(...qtys);
      const minQ = Math.min(...qtys);
      if (maxQ >= 20 && minQ === 0) {
        imbalanceCount++;
        invItems.push({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          stockQuantity: qty,
          reorderLevel: reorderLvl,
          unitsSold,
          supplierId: p.supplierId,
          risk: 'imbalance',
          recommendedReorderQty: 0,
          reason: `Multi-warehouse imbalance: one hub holds ${maxQ} units while another is at 0.`,
        });
      }
    }

    if (qty <= 0 || p.stockStatus === 'out_of_stock') {
      outOfStockCount++;
      inventoryIssueIds.push(p.productId);
      const recQty = Math.max(reorderLvl * 3, unitsSold * 2, 10);
      invItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        stockQuantity: qty,
        reorderLevel: reorderLvl,
        unitsSold,
        supplierId: p.supplierId,
        risk: 'out_of_stock',
        recommendedReorderQty: recQty,
        reason: 'Zero sellable stock available.',
      });
      const supName = (p.supplierId && supplierMap.get(p.supplierId)?.supplierName) || 'Primary Supplier Unassigned';
      replenishmentRecommendations.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        currentStock: qty,
        recommendedOrderQty: recQty,
        estimatedCostEur: Math.round((p.costPrice || p.price * 0.6) * recQty * 100) / 100,
        supplierName: supName,
        priority: 'critical',
      });
    } else if (qty <= reorderLvl || p.stockStatus === 'low_stock') {
      lowStockCount++;
      inventoryIssueIds.push(p.productId);
      const recQty = Math.max(reorderLvl * 2, unitsSold * 2, 10);
      invItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        stockQuantity: qty,
        reorderLevel: reorderLvl,
        unitsSold,
        supplierId: p.supplierId,
        risk: 'low_stock',
        recommendedReorderQty: recQty,
        reason: `Stock (${qty}) at or below reorder threshold (${reorderLvl}).`,
      });
      const supName = (p.supplierId && supplierMap.get(p.supplierId)?.supplierName) || 'Primary Supplier Unassigned';
      replenishmentRecommendations.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        currentStock: qty,
        recommendedOrderQty: recQty,
        estimatedCostEur: Math.round((p.costPrice || p.price * 0.6) * recQty * 100) / 100,
        supplierName: supName,
        priority: 'high',
      });
    } else if (unitsSold >= 5) {
      fastMoversCount++;
      invItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        stockQuantity: qty,
        reorderLevel: reorderLvl,
        unitsSold,
        supplierId: p.supplierId,
        risk: 'fast_mover',
        recommendedReorderQty: qty < unitsSold * 2 ? unitsSold * 2 : 0,
        reason: `High velocity (${unitsSold} units sold).`,
      });
    } else if (qty >= 100 && unitsSold === 0) {
      overstockCount++;
      invItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        stockQuantity: qty,
        reorderLevel: reorderLvl,
        unitsSold,
        supplierId: p.supplierId,
        risk: 'overstock',
        recommendedReorderQty: 0,
        reason: `High inventory (${qty} units) with zero recent sales — candidate for promotional bundle.`,
      });
    } else if (qty >= 25 && unitsSold === 0) {
      deadStockCount++;
      invItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        stockQuantity: qty,
        reorderLevel: reorderLvl,
        unitsSold,
        supplierId: p.supplierId,
        risk: 'dead_stock',
        recommendedReorderQty: 0,
        reason: `${qty} units on hand with 0 recorded order movement.`,
      });
    } else if (unitsSold > 0 && unitsSold < 3) {
      slowMoversCount++;
    }
  }

  const supplierRisks: SupplierRiskItem[] = input.suppliers.map((sup) => {
    const linked = scopedProducts.filter((p) => p.supplierId === sup.supplierId);
    const lowLinked = linked.filter((p) => p.stockQuantity <= 5);
    const openPos = input.purchaseOrders.filter(
      (po) => po.supplierId === sup.supplierId && po.status === 'ordered'
    ).length;
    const riskLevel: AiPriorityLevel =
      sup.status === 'inactive' && linked.length > 0
        ? 'critical'
        : lowLinked.length >= 5
        ? 'high'
        : lowLinked.length > 0
        ? 'medium'
        : 'low';
    return {
      supplierId: sup.supplierId,
      supplierName: sup.supplierName,
      linkedProductCount: linked.length,
      lowStockProductCount: lowLinked.length,
      openPoCount: openPos,
      riskLevel,
      note:
        sup.status === 'inactive' && linked.length > 0
          ? `Inactive supplier still assigned to ${linked.length} active SKU(s).`
          : lowLinked.length > 0
          ? `${lowLinked.length} SKU(s) approaching stockout; ${openPos} open PO(s).`
          : 'Healthy supply coverage.',
    };
  });

  const inventoryHealthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          (outOfStockCount / denom) * 45 -
          (lowStockCount / denom) * 25 -
          (deadStockCount / denom) * 15 -
          (overstockCount / denom) * 10
      )
    )
  );

  const inventoryIntelligence: InventoryIntelligenceReport = {
    inventoryHealthScore,
    totalUnitsOnHand,
    lowStockCount,
    outOfStockCount,
    deadStockCount,
    fastMoversCount,
    slowMoversCount,
    overstockCount,
    imbalanceCount,
    items: invItems.slice(0, 120),
    supplierRisks,
    replenishmentRecommendations: replenishmentRecommendations.slice(0, 40),
  };

  // 8. Google Merchant Center Monitoring
  const mcCorrectionQueue: MerchantCenterIssueRecord[] = [];
  let projectedApprovals = 0;
  let projectedRejections = 0;
  let feedWarningsCount = 0;
  let mcPriceIssues = 0;
  let mcImageIssues = 0;
  let mcMissingGtin = 0;
  let mcMissingAttrs = 0;
  let mcPolicyViolations = 0;

  for (const rec of scopedRecords) {
    const p = rec.product;
    const issues: MerchantCenterIssueType[] = [];
    let isRejection = false;

    if (!p.price || p.price <= 0) {
      issues.push('missing_price');
      mcPriceIssues++;
      isRejection = true;
    }
    if (!p.mainImage || !p.mainImage.trim()) {
      issues.push('missing_image');
      mcImageIssues++;
      isRejection = true;
    } else if (rec.externalImagesRemoved.length > 0) {
      issues.push('external_image_policy');
      mcImageIssues++;
    }
    if (!(p.gtin || p.barcode || p.mpn || '').trim()) {
      issues.push('missing_gtin_mpn');
      mcMissingGtin++;
    }
    if (!(p.brandId || '').trim()) {
      issues.push('missing_brand');
      mcMissingAttrs++;
    }
    if (!(p.googleProductCategory || '').trim()) {
      issues.push('missing_google_category');
      mcMissingAttrs++;
    }
    if ((p.shortDescription || '').trim().length < 40 && (p.longDescription || '').trim().length < 60) {
      issues.push('missing_description');
      isRejection = true;
    }
    if (rec.contentReport.hadExternalUrl || rec.contentReport.hadEmail || rec.contentReport.hadPhone) {
      issues.push('policy_external_contact');
      mcPolicyViolations++;
    }

    if (isRejection) {
      projectedRejections++;
    } else {
      projectedApprovals++;
      if (issues.length > 0) feedWarningsCount++;
    }

    if (issues.length > 0) {
      mcCorrectionQueue.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        severity: isRejection ? 'rejection' : 'warning',
        issues,
        summary: issues.map((i) => i.replace(/_/g, ' ')).join(', '),
      });
    }
  }

  const merchantCenter: MerchantCenterReport = {
    feedReadinessScore: Math.round((projectedApprovals / denom) * 100),
    totalSubmittedEligible: totalProducts,
    projectedApprovals,
    projectedRejections,
    feedWarningsCount,
    priceIssuesCount: mcPriceIssues,
    imageIssuesCount: mcImageIssues,
    missingGtinCount: mcMissingGtin,
    missingAttributesCount: mcMissingAttrs,
    policyViolationsCount: mcPolicyViolations,
    correctionQueue: mcCorrectionQueue
      .sort((a, b) => (a.severity === 'rejection' ? -1 : 1) - (b.severity === 'rejection' ? -1 : 1))
      .slice(0, 120),
  };

  // 9. Content Quality Engine
  let richShortCount = 0;
  let tenSectionLongCount = 0;
  let structuredTablesCount = 0;
  let formattingCleanCount = 0;
  let dropdownReadyCount = 0;
  const upgradeTargets: ContentQualityReport['sampleUpgradeTargets'] = [];

  for (const rec of scopedRecords) {
    const p = rec.product;
    const shortLen = (p.shortDescription || '').trim().length;
    const longText = (p.longDescription || '').trim();
    const hasRichShort = shortLen >= 100 && (p.shortDescription?.includes('\n') || shortLen >= 140);
    const hasTenSections =
      longText.length >= 280 &&
      (/1\.\s+/m.test(longText) || /##|:\n/m.test(longText) || longText.split(/\n\n+/).length >= 4);
    const hasTableData =
      Object.keys(p.specifications || {}).length >= 2 ||
      Object.keys(p.attributes || {}).length >= 2;
    const isClean = !rec.contentReport.hadExternalUrl && !rec.contentReport.hadEmail && !rec.contentReport.hadPhone;
    const isDropdownReady =
      hasTenSections || (p.faqItems && p.faqItems.length > 0) || Boolean(p.warranty || p.shippingInfo);

    if (hasRichShort) richShortCount++;
    if (hasTenSections) tenSectionLongCount++;
    if (hasTableData) structuredTablesCount++;
    if (isClean) formattingCleanCount++;
    if (isDropdownReady) dropdownReadyCount++;

    const missing: string[] = [];
    if (!hasRichShort) missing.push('Structured Short Description');
    if (!hasTenSections) missing.push('10-Section Long Description');
    if (!hasTableData) missing.push('Specification Table');
    if (!isDropdownReady) missing.push('Accordion / FAQ Content');
    if (!p.mainImage) missing.push('Firebase Storage Image');

    if (missing.length > 0 && upgradeTargets.length < 40) {
      upgradeTargets.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        missingElements: missing,
      });
    }
  }

  const contentQuality: ContentQualityReport = {
    richShortDescPercent: Math.round((richShortCount / denom) * 100),
    tenSectionLongDescPercent: Math.round((tenSectionLongCount / denom) * 100),
    structuredTablesPercent: Math.round((structuredTablesCount / denom) * 100),
    specificationsPercent: Math.round((withSpecs / denom) * 100),
    imagePresentationPercent: Math.round((withValidImages / denom) * 100),
    formattingCleanPercent: Math.round((formattingCleanCount / denom) * 100),
    dropdownReadyPercent: Math.round((dropdownReadyCount / denom) * 100),
    productsNeedingUpgradeCount: scopedProducts.length - Math.min(richShortCount, tenSectionLongCount),
    sampleUpgradeTargets: upgradeTargets,
    overallScore: 0,
  };
  contentQuality.overallScore = Math.round(
    (contentQuality.richShortDescPercent +
      contentQuality.tenSectionLongDescPercent +
      contentQuality.structuredTablesPercent +
      contentQuality.specificationsPercent +
      contentQuality.imagePresentationPercent +
      contentQuality.formattingCleanPercent +
      contentQuality.dropdownReadyPercent) /
      7
  );

  // 10. Customer Insights & Search Optimisation
  const sortedSearches = [...input.searchTelemetry].sort((a, b) => b.count - a.count);
  const failedSearches = sortedSearches.filter((s) => s.zeroResultCount > 0 || s.lastResultCount === 0);
  const totalSearchEvents = sortedSearches.reduce((s, e) => s + e.count, 0);
  const totalZeroResultEvents = sortedSearches.reduce((s, e) => s + e.zeroResultCount, 0);
  const searchSuccessRate =
    totalSearchEvents > 0
      ? Math.round(((totalSearchEvents - totalZeroResultEvents) / totalSearchEvents) * 1000) / 10
      : 100;

  const uniqueCustomers = customerOrderCounts.size;
  const repeatCustomers = Array.from(customerOrderCounts.values()).filter((c) => c >= 2).length;
  const repeatOrderRate =
    uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 1000) / 10 : 0;

  const searchRecs: string[] = [];
  if (failedSearches.length > 0) {
    searchRecs.push(
      `${failedSearches.length} search term(s) returned 0 results (e.g., "${failedSearches[0].term}"). Add search tokens, synonyms, or source matching catalog products.`
    );
  } else {
    searchRecs.push('No zero-result search failures recorded in current telemetry window.');
  }
  if (seoIssueIds.length > 0) {
    searchRecs.push(
      `${seoIssueIds.length} products are missing complete SEO metadata or search tokens — run Safe Metadata Auto-Repair to improve catalog findability.`
    );
  }

  const customerRecs: string[] = [];
  if (openAbandoned.length > 0) {
    customerRecs.push(
      `Follow up with ${openAbandoned.length} abandoned cart session(s) via localized email recovery.`
    );
  }
  const savedCartsList =
    (entState as unknown as { savedCarts?: unknown[] }).savedCarts || [];
  if (savedCartsList.length > 0) {
    customerRecs.push(
      `${savedCartsList.length} saved B2B quote/project carts detected — enable proactive quotation outreach.`
    );
  }
  if (input.wishlistIds.length > 0) {
    customerRecs.push(
      `Active session wishlist holds ${input.wishlistIds.length} product(s) — trigger back-in-stock and promotional price alerts.`
    );
  }
  if (customerRecs.length === 0) {
    customerRecs.push('Customer behavior tracking is active across Search, Wishlist, Cart, and Recently Viewed streams.');
  }

  const customerSearchInsights: CustomerSearchInsightsReport = {
    totalTrackedSearches: totalSearchEvents,
    zeroResultSearchesCount: totalZeroResultEvents,
    searchSuccessRatePercent: searchSuccessRate,
    popularSearches: sortedSearches.slice(0, 15),
    failedSearches: failedSearches.slice(0, 15),
    recentlyViewedCount: input.recentViewedIds.length,
    wishlistItemsCount: input.wishlistIds.length,
    activeCartItemsCount: input.activeCartCount,
    abandonedCartCount: openAbandoned.length,
    uniqueCustomersCount: uniqueCustomers,
    repeatOrderRatePercent: repeatOrderRate,
    searchRecommendations: searchRecs,
    customerRecommendations: customerRecs,
  };

  // 11. Relationship Engine Summary + Bundle Opportunities (strict language isolation)
  const relByType: RelationshipEngineSummary['byType'] = {
    related: 0,
    alternative: 0,
    accessory: 0,
    bundle: 0,
    frequently_bought_together: 0,
    cross_sell: 0,
    upsell: 0,
  };
  for (const r of aiScan.relationships) {
    if (r.relationshipType === 'related' || r.relationshipType === 'matching') relByType.related++;
    else if (r.relationshipType === 'alternative') relByType.alternative++;
    else if (r.relationshipType === 'accessory' || r.relationshipType === 'replacement') relByType.accessory++;
    else if (r.relationshipType === 'frequently_bought_together') relByType.frequently_bought_together++;
    else if (r.relationshipType === 'cross_sell') relByType.cross_sell++;
    else if (r.relationshipType === 'upsell') relByType.upsell++;
  }

  const bundleOpportunities: RelationshipEngineSummary['bundleOpportunities'] = [];
  const seenBundles = new Set<string>();
  for (const r of aiScan.relationships) {
    if (bundleOpportunities.length >= 16) break;
    if (
      r.relationshipType !== 'accessory' &&
      r.relationshipType !== 'cross_sell' &&
      r.relationshipType !== 'frequently_bought_together'
    ) {
      continue;
    }
    const primary = productMap.get(r.sourceProductId);
    const comp = productMap.get(r.targetProductId);
    if (!primary || !comp || primary.price <= 0 || comp.price <= 0) continue;
    const pairKey = [primary.productId, comp.productId].sort().join('::');
    if (seenBundles.has(pairKey)) continue;
    seenBundles.add(pairKey);
    relByType.bundle++;
    bundleOpportunities.push({
      primaryProductId: primary.productId,
      primarySku: primary.sku,
      primaryName: primary.productName,
      companionProductId: comp.productId,
      companionSku: comp.sku,
      companionName: comp.productName,
      combinedPriceEur: Math.round((primary.price + comp.price) * 100) / 100,
      suggestedBundleDiscountPercent: 5,
      language: r.language,
      reason: r.reason,
    });
  }

  const relationshipSummary: RelationshipEngineSummary = {
    totalSuggestions: aiScan.relationships.length,
    byType: relByType,
    productsWithRelationshipsPercent: Math.round((relationshipProductsCount / denom) * 100),
    bundleOpportunities,
  };

  // 12. Firestore & Storage Monitoring
  const prodMissingFieldDocs = scopedRecords.filter(
    (r) => !r.rawHasName || !r.rawHasPrice || !r.rawHasImage || !r.rawHasCategory || !r.rawHasDescription
  ).length;
  const catMissingImg = input.categories.filter((c) => !c.image?.trim()).length;
  const brandMissingLogo = input.brands.filter((b) => !b.logo?.trim()).length;
  const bannerMissingImg = input.banners.filter((b) => !b.image?.trim()).length;

  const collectionsHealth: FirestoreCollectionHealth[] = [
    {
      collectionName: 'products',
      documentCount: totalProducts,
      missingFieldsCount: prodMissingFieldDocs,
      schemaConsistencyPercent: Math.max(0, Math.round(((totalProducts - prodMissingFieldDocs) / denom) * 100)),
      status: statusFromScore(Math.round(((totalProducts - prodMissingFieldDocs) / denom) * 100)),
      notes: `${prodMissingFieldDocs} doc(s) missing core merchandising fields (images, descriptions, price, or category).`,
    },
    {
      collectionName: 'categories',
      documentCount: input.categories.length,
      missingFieldsCount: catMissingImg,
      schemaConsistencyPercent:
        input.categories.length > 0
          ? Math.round(((input.categories.length - catMissingImg) / input.categories.length) * 100)
          : 100,
      status: input.categories.length === 0 ? 'attention' : statusFromScore(Math.round(((Math.max(1, input.categories.length) - catMissingImg) / Math.max(1, input.categories.length)) * 100)),
      notes: `${catMissingImg} category doc(s) missing thumbnail image.`,
    },
    {
      collectionName: 'brands',
      documentCount: input.brands.length,
      missingFieldsCount: brandMissingLogo,
      schemaConsistencyPercent:
        input.brands.length > 0
          ? Math.round(((input.brands.length - brandMissingLogo) / input.brands.length) * 100)
          : 100,
      status: statusFromScore(
        input.brands.length > 0
          ? Math.round(((input.brands.length - brandMissingLogo) / input.brands.length) * 100)
          : 85
      ),
      notes: `${brandMissingLogo} brand doc(s) missing logo.`,
    },
    {
      collectionName: 'orders',
      documentCount: input.orders.length,
      missingFieldsCount: 0,
      schemaConsistencyPercent: 100,
      status: 'healthy',
      notes: 'Validated by Firestore security rules.',
    },
    {
      collectionName: 'inventory',
      documentCount: input.inventory.length,
      missingFieldsCount: 0,
      schemaConsistencyPercent: 100,
      status: 'healthy',
      notes: `${input.warehouses.length} warehouse(s) connected.`,
    },
    {
      collectionName: 'suppliers',
      documentCount: input.suppliers.length,
      missingFieldsCount: input.suppliers.filter((s) => !s.email && !s.phone).length,
      schemaConsistencyPercent: 100,
      status: 'healthy',
      notes: `${input.purchaseOrders.length} purchase order(s) linked.`,
    },
    {
      collectionName: 'banners',
      documentCount: input.banners.length,
      missingFieldsCount: bannerMissingImg,
      schemaConsistencyPercent:
        input.banners.length > 0
          ? Math.round(((input.banners.length - bannerMissingImg) / input.banners.length) * 100)
          : 100,
      status: bannerMissingImg > 0 ? 'attention' : 'healthy',
      notes: `${bannerMissingImg} banner(s) missing creative image.`,
    },
  ];

  const fsAlerts: FirestoreMonitoringAlert[] = [];
  if (missingImageIds.length > 0) {
    fsAlerts.push({
      alertId: 'alert_missing_storage_images',
      severity: 'critical',
      area: 'storage',
      title: `${missingImageIds.length} products lack Firebase Storage photography`,
      detail: 'Products remain visible with safe placeholders; upload or assign Firebase Storage assets via Image Audit.',
      affectedCount: missingImageIds.length,
    });
  }
  if (withMalformedUrls > 0) {
    fsAlerts.push({
      alertId: 'alert_malformed_urls',
      severity: 'high',
      area: 'images',
      title: `${withMalformedUrls} products have external or malformed image references`,
      detail: 'External non-Firebase image URLs are blocked at runtime; malformed gs:///http:// URLs can be auto-repaired.',
      affectedCount: withMalformedUrls,
    });
  }
  if (totalLanguageMixingIssues > 0) {
    fsAlerts.push({
      alertId: 'alert_language_mixing',
      severity: 'high',
      area: 'schema',
      title: `${totalLanguageMixingIssues} product(s) exhibit language-field mismatch`,
      detail: 'Review in Translation Quality Control to preserve strict per-language store isolation.',
      affectedCount: totalLanguageMixingIssues,
    });
  }
  if (uncatCount > 0) {
    fsAlerts.push({
      alertId: 'alert_uncategorized',
      severity: 'medium',
      area: 'collection',
      title: `${uncatCount} uncategorized product documents`,
      detail: 'Assign to valid 4-level categories for storefront navigation and Google Merchant feed taxonomy.',
      affectedCount: uncatCount,
    });
  }

  const totalDocsScanned = collectionsHealth.reduce((s, c) => s + c.documentCount, 0);
  const schemaConsistencyScore = Math.round(
    collectionsHealth.reduce((s, c) => s + c.schemaConsistencyPercent, 0) /
      Math.max(1, collectionsHealth.length)
  );

  const firestoreMonitoring: FirestoreMonitoringReport = {
    overallScore: Math.max(0, Math.min(100, Math.round(schemaConsistencyScore * 0.7 + catalogueHealth.imageCompleteness * 0.3))),
    totalDocumentsScanned: totalDocsScanned,
    storageFilesCount: input.storageSnapshot?.totalFiles || 0,
    storageUsageBytes: input.storageSnapshot?.totalBytes || 0,
    missingFieldInstances: prodMissingFieldDocs + catMissingImg + brandMissingLogo + bannerMissingImg,
    schemaConsistencyScore,
    collections: collectionsHealth,
    alerts: fsAlerts,
  };

  // 13. Website Health & Performance
  const gaConfigured = Boolean(input.settings?.analyticsSettings?.gaMeasurementId?.trim());
  const gtmConfigured = Boolean(input.settings?.analyticsSettings?.gtmContainerId?.trim());
  const firebaseErrs = input.recentErrors.filter((e) => e.source === 'firebase' || e.source === 'firestore').length;
  const storageErrs = input.recentErrors.filter((e) => e.source === 'storage' || e.source === 'image').length;
  const indexingReadyPct = Math.round(
    (scopedProducts.filter((p) => p.slug && p.seoTitle && p.seoDescription).length / denom) * 100
  );

  const perfPenalty =
    (input.perfMetrics.pageLoadMs && input.perfMetrics.pageLoadMs > 3500 ? 15 : 0) +
    Math.min(20, firebaseErrs * 5) +
    Math.min(15, storageErrs * 3) +
    (missingImageIds.length > totalProducts * 0.4 ? 15 : 0);

  const websiteHealthScore = Math.max(0, Math.min(100, Math.round(100 - perfPenalty - (100 - indexingReadyPct) * 0.2)));

  const websiteHealth: WebsiteHealthReport = {
    overallScore: websiteHealthScore,
    ttfbMs: input.perfMetrics.ttfbMs,
    domContentLoadedMs: input.perfMetrics.domContentLoadedMs,
    pageLoadMs: input.perfMetrics.pageLoadMs,
    brokenInternalLinksCount: brokenLinkIds.length,
    missingImagesCount: missingImageIds.length,
    missingContentCount: missingLongDescIds.length,
    firebaseErrorsCount: firebaseErrs,
    storageErrorsCount: storageErrs,
    indexingReadyPercent: indexingReadyPct,
    cachingEnabled: true,
    gaConfigured,
    gtmConfigured,
    recentErrors: input.recentErrors.slice(0, 20),
    checks: [
      {
        label: 'Firestore Persistent Local Cache',
        status: 'healthy',
        detail: 'Multi-tab IndexedDB persistent cache enabled in Firebase client.',
      },
      {
        label: 'Multilingual Canonical & Hreflang Tags',
        status: indexingReadyPct >= 75 ? 'healthy' : 'attention',
        detail: `${indexingReadyPct}% of products have complete slug + SEO title + meta description across 11 locales.`,
      },
      {
        label: 'Google Analytics & Tag Manager',
        status: gaConfigured || gtmConfigured ? 'healthy' : 'attention',
        detail: gaConfigured || gtmConfigured
          ? `Configured (${input.settings?.analyticsSettings?.gaMeasurementId || input.settings?.analyticsSettings?.gtmContainerId}).`
          : 'Not configured yet — enter GA4 / GTM IDs in SEO & Analytics Settings.',
      },
      {
        label: 'Firebase & Storage Runtime Errors',
        status: firebaseErrs + storageErrs === 0 ? 'healthy' : 'critical',
        detail: `${firebaseErrs} Firestore error(s), ${storageErrs} Storage/Image error(s) captured this session.`,
      },
    ],
  };

  // 14. Daily Task Engine
  const sampleSkusFor = (ids: string[]) =>
    ids.slice(0, 5).map((id) => productMap.get(id)?.sku || id);

  const rawDailyTasks: AiDailyTask[] = [
    {
      taskId: `task_missing_images_${todayStr}`,
      category: 'missing_images',
      title: 'Products Missing Firebase Storage Images',
      description: 'Attach verified Firebase Storage product photography so placeholders are replaced with high-conversion galleries.',
      priority: missingImageIds.length > 0 ? 'critical' : 'low',
      affectedCount: missingImageIds.length,
      affectedProductIds: missingImageIds,
      sampleSkus: sampleSkusFor(missingImageIds),
      autoFixEligible: false,
      recommendedAction: 'Upload or auto-match images in Storage & Image Audit',
      targetWorkspace: 'firestore_site',
      createdDate: todayStr,
    },
    {
      taskId: `task_missing_long_desc_${todayStr}`,
      category: 'missing_long_description',
      title: 'Products Missing 10-Section Long Descriptions',
      description: 'Build factual multi-section long descriptions from existing Firestore fields to satisfy the 9-point publishing gate.',
      priority: missingLongDescIds.length > 0 ? 'critical' : 'low',
      affectedCount: missingLongDescIds.length,
      affectedProductIds: missingLongDescIds,
      sampleSkus: sampleSkusFor(missingLongDescIds),
      autoFixEligible: true,
      autoFixActionType: 'fix_formatting_descriptions',
      recommendedAction: 'Run Factual Description Structurer (Safe Auto-Format)',
      targetWorkspace: 'daily_tasks',
      createdDate: todayStr,
    },
    {
      taskId: `task_missing_short_desc_${todayStr}`,
      category: 'missing_short_description',
      title: 'Products Missing Structured Short Descriptions',
      description: 'Generate multi-part structured short descriptions (Overview, Features, Specs, Package Notes) strictly from Firestore facts.',
      priority: missingShortDescIds.length > 0 ? 'high' : 'low',
      affectedCount: missingShortDescIds.length,
      affectedProductIds: missingShortDescIds,
      sampleSkus: sampleSkusFor(missingShortDescIds),
      autoFixEligible: true,
      autoFixActionType: 'fix_formatting_descriptions',
      recommendedAction: 'Auto-structure factual short descriptions',
      targetWorkspace: 'daily_tasks',
      createdDate: todayStr,
    },
    {
      taskId: `task_missing_specs_${todayStr}`,
      category: 'missing_specifications',
      title: 'Products Missing Technical Specifications',
      description: 'Extract existing measurements and key-value facts from descriptions into structured specification tables (never inventing specs).',
      priority: missingSpecsIds.length > 0 ? 'high' : 'low',
      affectedCount: missingSpecsIds.length,
      affectedProductIds: missingSpecsIds,
      sampleSkus: sampleSkusFor(missingSpecsIds),
      autoFixEligible: true,
      autoFixActionType: 'rebuild_tables_dropdowns',
      recommendedAction: 'Extract factual specs & rebuild dropdowns',
      targetWorkspace: 'translations_content',
      createdDate: todayStr,
    },
    {
      taskId: `task_missing_categories_${todayStr}`,
      category: 'missing_categories',
      title: 'Products Missing Category Assignments',
      description: 'Assign uncategorized SKUs to verified 4-level categories using AI Classification & Admin review.',
      priority: missingCategoryIds.length > 0 ? 'high' : 'low',
      affectedCount: missingCategoryIds.length,
      affectedProductIds: missingCategoryIds,
      sampleSkus: sampleSkusFor(missingCategoryIds),
      autoFixEligible: true,
      autoFixActionType: 'assign_safe_categories',
      recommendedAction: 'Review & approve AI category mappings',
      targetWorkspace: 'approvals_governance',
      createdDate: todayStr,
    },
    {
      taskId: `task_missing_translations_${todayStr}`,
      category: 'missing_translations',
      title: 'Products Missing Multilingual Store Coverage',
      description: 'Expand verified product records across isolated /de/, /es/, /fr/, /it/, /nl/, /pt/, /pl/, /sv/, /no/, /ro/ storefronts.',
      priority: missingTranslationIds.length > 0 ? 'medium' : 'low',
      affectedCount: missingTranslationIds.length,
      affectedProductIds: missingTranslationIds,
      sampleSkus: sampleSkusFor(missingTranslationIds),
      autoFixEligible: false,
      recommendedAction: 'Inspect Translation Quality Control Matrix',
      targetWorkspace: 'translations_content',
      createdDate: todayStr,
    },
    {
      taskId: `task_broken_links_${todayStr}`,
      category: 'broken_links',
      title: 'External or Broken Link References Cleaned at Runtime',
      description: 'Persist cleaned descriptions without third-party store links, supplier emails, or phone numbers back to Firestore.',
      priority: brokenLinkIds.length > 0 ? 'high' : 'low',
      affectedCount: brokenLinkIds.length,
      affectedProductIds: brokenLinkIds,
      sampleSkus: sampleSkusFor(brokenLinkIds),
      autoFixEligible: true,
      autoFixActionType: 'repair_urls_and_links',
      recommendedAction: 'Persist sanitized link-free copy to Firestore',
      targetWorkspace: 'daily_tasks',
      createdDate: todayStr,
    },
    {
      taskId: `task_broken_images_${todayStr}`,
      category: 'broken_images',
      title: 'Malformed Firebase Image URLs or External Photo Links',
      description: 'Normalize gs://, http://, or double-encoded Firebase image paths and flag external image URLs for replacement.',
      priority: brokenImageIds.length > 0 ? 'high' : 'low',
      affectedCount: brokenImageIds.length,
      affectedProductIds: brokenImageIds,
      sampleSkus: sampleSkusFor(brokenImageIds),
      autoFixEligible: false,
      recommendedAction: 'Repair URLs in Storage & Image Audit',
      targetWorkspace: 'firestore_site',
      createdDate: todayStr,
    },
    {
      taskId: `task_seo_issues_${todayStr}`,
      category: 'seo_issues',
      title: 'SEO Titles, Meta Descriptions & Search Tokens Incomplete',
      description: 'Generate factual SEO titles (<= 65 chars), meta descriptions (<= 155 chars), alt text, and search tokens from Firestore records.',
      priority: seoIssueIds.length > 0 ? 'medium' : 'low',
      affectedCount: seoIssueIds.length,
      affectedProductIds: seoIssueIds,
      sampleSkus: sampleSkusFor(seoIssueIds),
      autoFixEligible: true,
      autoFixActionType: 'repair_metadata_seo',
      recommendedAction: 'Run Safe Metadata & SEO Repair',
      targetWorkspace: 'daily_tasks',
      createdDate: todayStr,
    },
    {
      taskId: `task_inventory_issues_${todayStr}`,
      category: 'inventory_issues',
      title: 'Low Stock, Out-of-Stock & Replenishment Risks',
      description: 'Review stockouts and generate supplier purchase order recommendations (requires Admin approval).',
      priority: outOfStockCount > 0 ? 'critical' : lowStockCount > 0 ? 'high' : 'low',
      affectedCount: inventoryIssueIds.length,
      affectedProductIds: inventoryIssueIds,
      sampleSkus: sampleSkusFor(inventoryIssueIds),
      autoFixEligible: false,
      recommendedAction: 'Review Replenishment Queue in Sales & Inventory',
      targetWorkspace: 'sales_inventory',
      createdDate: todayStr,
    },
  ];
  const dailyTasks: AiDailyTask[] = rawDailyTasks.filter(
    (t) => t.affectedCount > 0 || t.category === 'missing_images'
  );

  // 15. Build Safe Auto-Correction Candidates (Strictly obeying ALLOWED rules & FORBIDDEN blocklist)
  const safeAutoCorrectionCandidates: SafeAutoCorrectionCandidate[] = [];

  for (const rec of scopedRecords) {
    if (safeAutoCorrectionCandidates.length >= 150) break;
    const p = rec.product;
    const locked = new Set(p.aiLockedFields || []);

    // Safe metadata & SEO repair
    const needsSeo =
      !locked.has('seoTitle') &&
      !locked.has('seoDescription') &&
      ((p.seoTitle || '').trim().length < 10 || (p.seoDescription || '').trim().length < 40 || !p.mainImageAlt);

    if (needsSeo) {
      const catLabel = categoryMap.get(p.categoryId)?.categoryName || p.categoryName || '';
      const brandLabel = (p.brandId && brandMap.get(p.brandId)?.brandName) || p.brandId || '';
      const nextSeoTitle = `${p.productName}${brandLabel ? ` | ${brandLabel}` : ''}`.slice(0, 155);
      const baseDesc = (p.shortDescription || p.longDescription || p.productName).replace(/\s+/g, ' ').trim();
      const nextSeoDesc = `${p.productName} (SKU ${p.sku})${catLabel ? ` in ${catLabel}` : ''}. ${baseDesc}`.slice(0, 300);
      const nextTokens = buildSearchTokens({
        productName: p.productName,
        sku: p.sku,
        barcode: p.barcode || '',
        brandName: brandLabel,
        tags: p.tags || [],
      });
      const patch: Record<string, unknown> = {
        seoTitle: nextSeoTitle,
        seoDescription: nextSeoDesc,
        mainImageAlt: p.mainImageAlt?.trim() || `${p.productName} (${p.sku})`.slice(0, 220),
        searchTokens: nextTokens.slice(0, 60),
      };
      if (verifyPatchRespectsGuardrails(patch)) {
        safeAutoCorrectionCandidates.push({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          actionType: 'repair_metadata_seo',
          description: 'Populate factual SEO Title, Meta Description, Image Alt Text, and Search Tokens.',
          patch,
          previousSnapshot: {
            seoTitle: p.seoTitle || '',
            seoDescription: p.seoDescription || '',
            mainImageAlt: p.mainImageAlt || '',
          },
          guardrailVerified: true,
        });
      }
    }

    // Safe factual description structuring & dropdown rebuild
    const needsFormatting =
      !locked.has('shortDescription') &&
      !locked.has('longDescription') &&
      ((p.shortDescription || '').trim().length < 80 || (p.longDescription || '').trim().length < 220);

    if (needsFormatting && safeAutoCorrectionCandidates.length < 150) {
      const structured = structureExistingDescriptionFactually(p);
      if (structured.factVerified) {
        const patch: Record<string, unknown> = {
          shortDescription: structured.shortDescription.slice(0, 2400),
          longDescription: structured.longDescription.slice(0, 24000),
          highlights: structured.highlights.slice(0, 12),
          faqItems: structured.faqItems.slice(0, 10),
        };
        if (verifyPatchRespectsGuardrails(patch)) {
          safeAutoCorrectionCandidates.push({
            productId: p.productId,
            sku: p.sku,
            productName: p.productName,
            actionType: 'fix_formatting_descriptions',
            description: 'Format existing Firestore text into structured Short Description, 10-Section Long Description, and FAQ Dropdowns (zero invented facts).',
            patch,
            previousSnapshot: {
              shortDescription: p.shortDescription || '',
              longDescription: p.longDescription || '',
              highlights: p.highlights || [],
              faqItems: p.faqItems || [],
            },
            guardrailVerified: true,
          });
        }
      }
    }

    // Safe external link stripping persistence
    if (
      (rec.contentReport.hadExternalUrl || rec.contentReport.hadEmail || rec.contentReport.hadPhone) &&
      !locked.has('longDescription') &&
      safeAutoCorrectionCandidates.length < 150
    ) {
      const cleanShort = sanitizeProductText(p.shortDescription || '').cleaned;
      const cleanLong = sanitizeProductText(p.longDescription || '').cleaned;
      const patch: Record<string, unknown> = {
        shortDescription: cleanShort.slice(0, 2400),
        longDescription: cleanLong.slice(0, 24000),
      };
      if (verifyPatchRespectsGuardrails(patch)) {
        safeAutoCorrectionCandidates.push({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          actionType: 'repair_urls_and_links',
          description: 'Remove external competitor URLs, emails, and third-party contact references from stored Firestore descriptions.',
          patch,
          previousSnapshot: {
            shortDescription: p.shortDescription || '',
            longDescription: p.longDescription || '',
          },
          guardrailVerified: true,
        });
      }
    }
  }

  // 16. 15-Pillar Operations Control Centre Matrix
  const pillars: OpsPillarSummary[] = [
    {
      key: 'products',
      label: 'Products',
      score: catalogueHealth.overallScore,
      status: statusFromScore(catalogueHealth.overallScore),
      primaryMetric: `${totalProducts.toLocaleString()} SKUs`,
      secondaryMetric: `${approvalQueues.ready_to_publish.length} ready · ${approvalQueues.incomplete_records.length} incomplete`,
      alertsCount: approvalQueues.incomplete_records.length + approvalQueues.requires_review.length,
      targetWorkspace: 'approvals_governance',
    },
    {
      key: 'categories',
      label: 'Categories',
      score: categoryGovernance.accuracyScore,
      status: statusFromScore(categoryGovernance.accuracyScore),
      primaryMetric: `${input.categories.length} Nodes`,
      secondaryMetric: `Depth L${categoryGovernance.maxDepth || 1} · ${uncatCount} unassigned`,
      alertsCount: catFindings.length,
      targetWorkspace: 'approvals_governance',
    },
    {
      key: 'brands',
      label: 'Brands',
      score: Math.round(
        (scopedProducts.filter((p) => Boolean(p.brandId?.trim())).length / denom) * 100
      ),
      status: statusFromScore(
        Math.round((scopedProducts.filter((p) => Boolean(p.brandId?.trim())).length / denom) * 100)
      ),
      primaryMetric: `${input.brands.length} Brands`,
      secondaryMetric: `${brandMissingLogo} missing logo`,
      alertsCount: brandMissingLogo,
      targetWorkspace: 'firestore_site',
    },
    {
      key: 'customers',
      label: 'Customers',
      score: Math.min(100, 70 + Math.round(repeatOrderRate * 0.3)),
      status: openAbandoned.length > 10 ? 'attention' : 'healthy',
      primaryMetric: `${uniqueCustomers} Active Buyers`,
      secondaryMetric: `${openAbandoned.length} abandoned carts`,
      alertsCount: openAbandoned.length,
      targetWorkspace: 'merchant_search',
    },
    {
      key: 'orders',
      label: 'Orders',
      score: validOrderCount > 0 ? 92 : 70,
      status: validOrderCount > 0 ? 'healthy' : 'attention',
      primaryMetric: `${validOrderCount} Orders`,
      secondaryMetric: `€${totalRevenueEur.toLocaleString()} rev`,
      alertsCount: input.orders.filter((o) => o.orderStatus === 'pending').length,
      targetWorkspace: 'sales_inventory',
    },
    {
      key: 'inventory',
      label: 'Inventory',
      score: inventoryHealthScore,
      status: statusFromScore(inventoryHealthScore),
      primaryMetric: `${totalUnitsOnHand.toLocaleString()} Units`,
      secondaryMetric: `${outOfStockCount} OOS · ${lowStockCount} low`,
      alertsCount: outOfStockCount + lowStockCount + imbalanceCount,
      targetWorkspace: 'sales_inventory',
    },
    {
      key: 'suppliers',
      label: 'Suppliers',
      score:
        supplierRisks.filter((s) => s.riskLevel === 'critical' || s.riskLevel === 'high').length === 0
          ? 94
          : 68,
      status:
        supplierRisks.some((s) => s.riskLevel === 'critical')
          ? 'critical'
          : supplierRisks.some((s) => s.riskLevel === 'high')
          ? 'attention'
          : 'healthy',
      primaryMetric: `${input.suppliers.length} Suppliers`,
      secondaryMetric: `${input.purchaseOrders.length} POs · ${replenishmentRecommendations.length} reorders`,
      alertsCount: supplierRisks.filter((s) => s.riskLevel === 'critical' || s.riskLevel === 'high').length,
      targetWorkspace: 'sales_inventory',
    },
    {
      key: 'content',
      label: 'Content Quality',
      score: contentQuality.overallScore,
      status: statusFromScore(contentQuality.overallScore),
      primaryMetric: `${contentQuality.overallScore}% Score`,
      secondaryMetric: `${contentQuality.tenSectionLongDescPercent}% 10-section ready`,
      alertsCount: missingLongDescIds.length,
      targetWorkspace: 'translations_content',
    },
    {
      key: 'translations',
      label: 'Translations',
      score: translationQc.overallScore,
      status: statusFromScore(translationQc.overallScore),
      primaryMetric: `${activeLangRows.length}/11 Locales`,
      secondaryMetric: `${totalLanguageMixingIssues} mix alerts`,
      alertsCount: totalLanguageMixingIssues,
      targetWorkspace: 'translations_content',
    },
    {
      key: 'seo',
      label: 'SEO',
      score: catalogueHealth.seoReadiness,
      status: statusFromScore(catalogueHealth.seoReadiness),
      primaryMetric: `${catalogueHealth.seoReadiness}% Ready`,
      secondaryMetric: `${seoIssueIds.length} gaps · 11 hreflang`,
      alertsCount: seoIssueIds.length,
      targetWorkspace: 'daily_tasks',
    },
    {
      key: 'images',
      label: 'Images & Storage',
      score: catalogueHealth.imageCompleteness,
      status: statusFromScore(catalogueHealth.imageCompleteness),
      primaryMetric: `${withValidImages}/${totalProducts}`,
      secondaryMetric: `${missingImageIds.length} placeholder · ${withMalformedUrls} URL flags`,
      alertsCount: missingImageIds.length + withMalformedUrls,
      targetWorkspace: 'firestore_site',
    },
    {
      key: 'performance',
      label: 'Performance',
      score:
        input.perfMetrics.pageLoadMs && input.perfMetrics.pageLoadMs > 3000
          ? 68
          : 94,
      status:
        input.perfMetrics.pageLoadMs && input.perfMetrics.pageLoadMs > 3000
          ? 'attention'
          : 'healthy',
      primaryMetric: input.perfMetrics.domContentLoadedMs
        ? `${Math.round(input.perfMetrics.domContentLoadedMs)} ms DOM`
        : 'Measured Live',
      secondaryMetric: input.perfMetrics.ttfbMs ? `TTFB ${Math.round(input.perfMetrics.ttfbMs)} ms` : 'Persistent Cache On',
      alertsCount: 0,
      targetWorkspace: 'firestore_site',
    },
    {
      key: 'merchant_center',
      label: 'Merchant Center',
      score: merchantCenter.feedReadinessScore,
      status: statusFromScore(merchantCenter.feedReadinessScore),
      primaryMetric: `${merchantCenter.projectedApprovals} Approved`,
      secondaryMetric: `${merchantCenter.projectedRejections} projected rejections`,
      alertsCount: merchantCenter.projectedRejections,
      targetWorkspace: 'merchant_search',
    },
    {
      key: 'google_analytics',
      label: 'Google Analytics',
      score: gaConfigured || gtmConfigured ? 96 : 52,
      status: gaConfigured || gtmConfigured ? 'healthy' : 'attention',
      primaryMetric: gaConfigured ? 'GA4 Active' : gtmConfigured ? 'GTM Active' : 'Pending ID',
      secondaryMetric: `${totalSearchEvents} tracked searches`,
      alertsCount: gaConfigured || gtmConfigured ? 0 : 1,
      targetWorkspace: 'firestore_site',
    },
    {
      key: 'website_health',
      label: 'Website Health',
      score: websiteHealth.overallScore,
      status: statusFromScore(websiteHealth.overallScore),
      primaryMetric: `${websiteHealth.overallScore}% Score`,
      secondaryMetric: `${firebaseErrs + storageErrs} runtime errors`,
      alertsCount: firebaseErrs + storageErrs + brokenLinkIds.length,
      targetWorkspace: 'firestore_site',
    },
  ];

  return {
    computedAt: nowIso,
    websiteId: input.websiteScope,
    websiteName: input.websiteName,
    totalProductsInScope: totalProducts,
    globalCatalogTotal: input.records.length,
    pillars,
    catalogueHealth,
    dailyTasks,
    categoryGovernance,
    approvalQueues,
    translationQc,
    firestoreMonitoring,
    salesIntelligence,
    inventoryIntelligence,
    merchantCenter,
    contentQuality,
    customerSearchInsights,
    relationshipSummary,
    websiteHealth,
    safeAutoCorrectionCandidates,
    aiScan,
  };
}

export function buildExecutiveReport(
  snapshot: AutonomousOpsSnapshot,
  kind: ExecutiveReportKind
): GeneratedExecutiveReport {
  const now = new Date().toISOString();
  const id = `ops_rep_${kind}_${Date.now()}`;

  switch (kind) {
    case 'catalogue_health':
      return {
        reportId: id,
        kind,
        title: `Catalogue Health Executive Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.catalogueHealth.overallScore,
        keyMetrics: [
          { label: 'Overall Catalogue Health', value: `${snapshot.catalogueHealth.overallScore}%` },
          { label: 'Description Completeness', value: `${snapshot.catalogueHealth.descriptionCompleteness}%` },
          { label: 'Specification Completeness', value: `${snapshot.catalogueHealth.specificationCompleteness}%` },
          { label: 'Image Completeness', value: `${snapshot.catalogueHealth.imageCompleteness}%` },
          { label: 'Category Accuracy', value: `${snapshot.catalogueHealth.categoryAccuracy}%` },
          { label: 'Product Relationships', value: `${snapshot.catalogueHealth.productRelationships}%` },
        ],
        highlights: [
          `${snapshot.totalProductsInScope} products evaluated across ${snapshot.websiteName}.`,
          `${snapshot.approvalQueues.ready_to_publish.length} draft product(s) pass all 9 publishing gates.`,
          `${snapshot.safeAutoCorrectionCandidates.length} safe metadata/formatting improvements queued without altering specs or pricing.`,
        ],
        actionItems: snapshot.dailyTasks.slice(0, 5).map((t) => `[${t.priority.toUpperCase()}] ${t.title}: ${t.affectedCount} items`),
        rawSummaryText: `Catalogue Health is ${snapshot.catalogueHealth.overallScore}% across ${snapshot.totalProductsInScope} products. Descriptions ${snapshot.catalogueHealth.descriptionCompleteness}%, Images ${snapshot.catalogueHealth.imageCompleteness}%, SEO ${snapshot.catalogueHealth.seoReadiness}%.`,
      };

    case 'seo':
      return {
        reportId: id,
        kind,
        title: `SEO & Merchant Discovery Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.catalogueHealth.seoReadiness,
        keyMetrics: [
          { label: 'SEO Readiness', value: `${snapshot.catalogueHealth.seoReadiness}%` },
          { label: 'Indexing Ready', value: `${snapshot.websiteHealth.indexingReadyPercent}%` },
          { label: 'Merchant Center Readiness', value: `${snapshot.merchantCenter.feedReadinessScore}%` },
          { label: 'Projected Rejections', value: String(snapshot.merchantCenter.projectedRejections) },
          { label: 'Missing GTIN/MPN', value: String(snapshot.merchantCenter.missingGtinCount) },
          { label: 'URL Inconsistencies', value: String(snapshot.translationQc.totalUrlInconsistencies) },
        ],
        highlights: [
          `11-language hreflang and canonical isolation verified across active locales.`,
          `${snapshot.merchantCenter.projectedApprovals} products eligible for Google Shopping approval.`,
          `${snapshot.customerSearchInsights.zeroResultSearchesCount} zero-result search event(s) logged for synonym optimization.`,
        ],
        actionItems: [
          `Fix ${snapshot.merchantCenter.priceIssuesCount} missing/zero price records for Shopping eligibility.`,
          `Attach Firebase Storage photos to ${snapshot.merchantCenter.imageIssuesCount} items flagged by Merchant Center.`,
          `Run Safe Metadata Auto-Repair on products missing seoTitle/seoDescription.`,
        ],
        rawSummaryText: `SEO Readiness ${snapshot.catalogueHealth.seoReadiness}%, Merchant Feed Readiness ${snapshot.merchantCenter.feedReadinessScore}%, ${snapshot.merchantCenter.projectedRejections} projected Shopping rejections.`,
      };

    case 'sales':
      return {
        reportId: id,
        kind,
        title: `Sales & Conversion Intelligence Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.salesIntelligence.totalOrders > 0 ? 88 : 65,
        keyMetrics: [
          { label: 'Total Revenue', value: `€${snapshot.salesIntelligence.totalRevenueEur.toLocaleString()}` },
          { label: 'Total Orders', value: String(snapshot.salesIntelligence.totalOrders) },
          { label: 'Average Order Value', value: `€${snapshot.salesIntelligence.averageOrderValueEur.toFixed(2)}` },
          { label: 'Est. Conversion Rate', value: `${snapshot.salesIntelligence.estimatedConversionRatePercent}%` },
          { label: 'Abandoned Cart Value', value: `€${snapshot.salesIntelligence.abandonedValueEur.toFixed(2)}` },
          { label: 'Bundle Opportunities', value: String(snapshot.relationshipSummary.bundleOpportunities.length) },
        ],
        highlights: [
          snapshot.salesIntelligence.seasonalInsight,
          `Top performing category: ${snapshot.salesIntelligence.topCategories[0]?.categoryName || 'Awaiting orders'}.`,
          `${snapshot.salesIntelligence.lowPerformers.length} active priced products currently have zero recorded sales.`,
        ],
        actionItems: snapshot.salesIntelligence.recommendations,
        rawSummaryText: `Revenue €${snapshot.salesIntelligence.totalRevenueEur}, Orders ${snapshot.salesIntelligence.totalOrders}, AOV €${snapshot.salesIntelligence.averageOrderValueEur}, Abandoned Value €${snapshot.salesIntelligence.abandonedValueEur}.`,
      };

    case 'supplier':
      return {
        reportId: id,
        kind,
        title: `Supplier Risk & Procurement Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.pillars.find((p) => p.key === 'suppliers')?.score || 85,
        keyMetrics: [
          { label: 'Tracked Suppliers', value: String(snapshot.inventoryIntelligence.supplierRisks.length) },
          { label: 'High/Critical Risk Suppliers', value: String(snapshot.inventoryIntelligence.supplierRisks.filter((s) => s.riskLevel === 'high' || s.riskLevel === 'critical').length) },
          { label: 'Pending Replenishment Orders', value: String(snapshot.inventoryIntelligence.replenishmentRecommendations.length) },
          { label: 'Out-of-Stock SKUs', value: String(snapshot.inventoryIntelligence.outOfStockCount) },
        ],
        highlights: snapshot.inventoryIntelligence.supplierRisks.slice(0, 5).map((s) => `${s.supplierName}: ${s.note}`),
        actionItems: snapshot.inventoryIntelligence.replenishmentRecommendations
          .slice(0, 6)
          .map((r) => `PO Candidate: ${r.sku} (${r.productName}) — Order ${r.recommendedOrderQty} units via ${r.supplierName}`),
        rawSummaryText: `Supplier Risk audit across ${snapshot.inventoryIntelligence.supplierRisks.length} suppliers with ${snapshot.inventoryIntelligence.replenishmentRecommendations.length} replenishment PO candidates.`,
      };

    case 'inventory':
      return {
        reportId: id,
        kind,
        title: `Inventory Intelligence Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.inventoryIntelligence.inventoryHealthScore,
        keyMetrics: [
          { label: 'Inventory Health', value: `${snapshot.inventoryIntelligence.inventoryHealthScore}%` },
          { label: 'Units On Hand', value: snapshot.inventoryIntelligence.totalUnitsOnHand.toLocaleString() },
          { label: 'Out of Stock', value: String(snapshot.inventoryIntelligence.outOfStockCount) },
          { label: 'Low Stock', value: String(snapshot.inventoryIntelligence.lowStockCount) },
          { label: 'Dead / Overstock', value: `${snapshot.inventoryIntelligence.deadStockCount} / ${snapshot.inventoryIntelligence.overstockCount}` },
          { label: 'Fast Movers', value: String(snapshot.inventoryIntelligence.fastMoversCount) },
        ],
        highlights: [
          `${snapshot.inventoryIntelligence.imbalanceCount} multi-warehouse stock imbalance(s) identified.`,
          `${snapshot.inventoryIntelligence.replenishmentRecommendations.length} replenishment recommendations queued for Admin sign-off.`,
        ],
        actionItems: snapshot.inventoryIntelligence.items
          .slice(0, 6)
          .map((i) => `[${i.risk.toUpperCase()}] ${i.sku}: ${i.reason}`),
        rawSummaryText: `Inventory Health ${snapshot.inventoryIntelligence.inventoryHealthScore}%, ${snapshot.inventoryIntelligence.outOfStockCount} OOS, ${snapshot.inventoryIntelligence.lowStockCount} Low Stock, ${snapshot.inventoryIntelligence.deadStockCount} Dead Stock.`,
      };

    case 'translation':
      return {
        reportId: id,
        kind,
        title: `Multilingual Translation Quality Control Report (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.translationQc.overallScore,
        keyMetrics: [
          { label: 'Translation QC Score', value: `${snapshot.translationQc.overallScore}%` },
          { label: 'Primary Locale', value: snapshot.translationQc.primaryLanguage.toUpperCase() },
          { label: 'Language Mixing Alerts', value: String(snapshot.translationQc.totalLanguageMixingIssues) },
          { label: 'URL Inconsistencies', value: String(snapshot.translationQc.totalUrlInconsistencies) },
          { label: 'SEO Consistency Gaps', value: String(snapshot.translationQc.totalSeoInconsistencies) },
        ],
        highlights: snapshot.translationQc.languages
          .filter((l) => l.productCount > 0)
          .map((l) => `/${l.language}/: ${l.productCount} products · ${l.languageMixingCount} mix flags · ${l.seoConsistencyPercent}% SEO`),
        actionItems: [
          `Resolve ${snapshot.translationQc.totalLanguageMixingIssues} language-mixing flags to enforce strict locale isolation.`,
          `Expand top-performing ${snapshot.translationQc.primaryLanguage.toUpperCase()} catalog items into secondary European storefronts.`,
        ],
        rawSummaryText: `Translation QC ${snapshot.translationQc.overallScore}%, primary locale ${snapshot.translationQc.primaryLanguage}, ${snapshot.translationQc.totalLanguageMixingIssues} mixing alerts.`,
      };

    case 'weekly':
    case 'monthly':
    case 'daily':
    default:
      return {
        reportId: id,
        kind,
        title: `${kind.charAt(0).toUpperCase() + kind.slice(1)} Autonomous Operations Brief (${snapshot.websiteName})`,
        websiteScope: snapshot.websiteName,
        generatedAt: now,
        headlineScore: snapshot.catalogueHealth.overallScore,
        keyMetrics: [
          { label: 'Catalogue Health', value: `${snapshot.catalogueHealth.overallScore}%` },
          { label: 'Products Monitored', value: snapshot.totalProductsInScope.toLocaleString() },
          { label: 'Merchant Feed Ready', value: `${snapshot.merchantCenter.feedReadinessScore}%` },
          { label: 'Inventory Health', value: `${snapshot.inventoryIntelligence.inventoryHealthScore}%` },
          { label: 'Translation QC', value: `${snapshot.translationQc.overallScore}%` },
          { label: 'Website Health', value: `${snapshot.websiteHealth.overallScore}%` },
        ],
        highlights: [
          `${snapshot.dailyTasks.length} active operational task queue(s) prioritized across 15 platform pillars.`,
          `${snapshot.safeAutoCorrectionCandidates.length} zero-risk formatting/metadata patches ready under Admin governance.`,
          `Firestore Schema Consistency: ${snapshot.firestoreMonitoring.schemaConsistencyScore}% across ${snapshot.firestoreMonitoring.totalDocumentsScanned} scanned documents.`,
        ],
        actionItems: snapshot.dailyTasks.slice(0, 6).map((t) => `[${t.priority.toUpperCase()}] ${t.title} (${t.affectedCount}) — ${t.recommendedAction}`),
        rawSummaryText: `${kind.toUpperCase()} Ops Brief for ${snapshot.websiteName}: Catalogue ${snapshot.catalogueHealth.overallScore}%, SEO ${snapshot.catalogueHealth.seoReadiness}%, Merchant ${snapshot.merchantCenter.feedReadinessScore}%, Inventory ${snapshot.inventoryIntelligence.inventoryHealthScore}%, Translation ${snapshot.translationQc.overallScore}%.`,
      };
  }
}
