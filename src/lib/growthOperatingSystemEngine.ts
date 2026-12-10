import { suggestCategoryForProduct } from './catalogNormalizer';
import { getEffectivePrice, slugify } from './catalogUtils';
import { isApprovedFirebaseImageUrl } from './contentSanitizer';
import {
  ALL_LANGUAGE_CODES,
  detectContentLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from './i18n';
import {
  runMarketplaceGovernanceEngine,
  stageGovernanceProposalForApproval,
  type MarketplaceGovernanceReport,
} from './marketplaceGovernanceEngine';
import { buildManagedProductDescription } from './productDescriptionEngine';
import {
  loadGovernedProposals,
  type GovernedChangeCategory,
  type GovernedChangeProposal,
} from './productionDataProtection';
import { loadRevenueTelemetry } from './revenueIntelligenceEngine';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  Review,
  Supplier,
} from '../types/ecommerce';

// ============================================================================
// 1. LIVE CUSTOMER BEHAVIOUR SIGNAL TRACKER (WISHLIST / COMPARE / BRANDS)
// ============================================================================

const CUSTOMER_INTEL_SIGNALS_KEY = 'sfs_customer_intel_signals_v1';
const ONBOARDING_STORE_KEY = 'sfs_partner_onboarding_v1';

export interface CustomerBehaviourSignalStore {
  wishlistEvents: number;
  compareEvents: number;
  wishlistByProduct: Record<string, number>;
  compareByProduct: Record<string, number>;
  brandInterests: Record<string, number>;
  categoryInterests: Record<string, number>;
  updatedAt: string;
}

function emptyCustomerSignals(): CustomerBehaviourSignalStore {
  return {
    wishlistEvents: 0,
    compareEvents: 0,
    wishlistByProduct: {},
    compareByProduct: {},
    brandInterests: {},
    categoryInterests: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadCustomerBehaviourSignals(): CustomerBehaviourSignalStore {
  if (typeof window === 'undefined') return emptyCustomerSignals();
  try {
    const raw = localStorage.getItem(CUSTOMER_INTEL_SIGNALS_KEY);
    if (!raw) return emptyCustomerSignals();
    const parsed = JSON.parse(raw) as Partial<CustomerBehaviourSignalStore>;
    return {
      wishlistEvents: Number(parsed.wishlistEvents || 0),
      compareEvents: Number(parsed.compareEvents || 0),
      wishlistByProduct: parsed.wishlistByProduct || {},
      compareByProduct: parsed.compareByProduct || {},
      brandInterests: parsed.brandInterests || {},
      categoryInterests: parsed.categoryInterests || {},
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return emptyCustomerSignals();
  }
}

export function recordCustomerBehaviourSignal(params: {
  event: 'wishlist_add' | 'compare_add' | 'brand_view' | 'category_view';
  productId?: string;
  categoryId?: string;
  brandName?: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const store = loadCustomerBehaviourSignals();
    if (params.event === 'wishlist_add' && params.productId) {
      store.wishlistEvents += 1;
      store.wishlistByProduct[params.productId] =
        (store.wishlistByProduct[params.productId] || 0) + 1;
    }
    if (params.event === 'compare_add' && params.productId) {
      store.compareEvents += 1;
      store.compareByProduct[params.productId] =
        (store.compareByProduct[params.productId] || 0) + 1;
    }
    if (params.categoryId && params.categoryId !== 'uncategorized') {
      store.categoryInterests[params.categoryId] =
        (store.categoryInterests[params.categoryId] || 0) + 1;
    }
    if (params.brandName && params.brandName.trim()) {
      const key = params.brandName.trim();
      store.brandInterests[key] = (store.brandInterests[key] || 0) + 1;
    }
    store.updatedAt = new Date().toISOString();
    localStorage.setItem(CUSTOMER_INTEL_SIGNALS_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================================
// 2. SUPPLIER, BRAND & DISTRIBUTOR ONBOARDING SYSTEM
// ============================================================================

export type PartnerOnboardingType = 'brand' | 'supplier' | 'distributor';
export type PartnerVerificationStatus =
  | 'submitted'
  | 'document_review'
  | 'verified_ready'
  | 'staged_for_approval'
  | 'active_partner';

export interface PartnerDocumentChecklist {
  businessRegistration: boolean;
  vatOrTaxCertificate: boolean;
  brandAuthorizationLetter: boolean;
  productComplianceDatasheets: boolean;
  liabilityInsurance: boolean;
}

export interface PartnerOnboardingRecord {
  onboardingId: string;
  partnerType: PartnerOnboardingType;
  organizationName: string;
  contactName: string;
  contactEmail: string;
  country: string;
  websiteUrl?: string;
  primaryCategories: string[];
  estimatedSkuCount: number;
  leadTimeDays?: number;
  verificationStatus: PartnerVerificationStatus;
  documents: PartnerDocumentChecklist;
  relationshipOwner: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export function loadPartnerOnboardingRecords(): PartnerOnboardingRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ONBOARDING_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PartnerOnboardingRecord[]) : [];
  } catch {
    return [];
  }
}

export function savePartnerOnboardingRecord(record: PartnerOnboardingRecord): PartnerOnboardingRecord[] {
  const existing = loadPartnerOnboardingRecords();
  const next = [record, ...existing.filter((r) => r.onboardingId !== record.onboardingId)].slice(
    0,
    200
  );
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ONBOARDING_STORE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function computeOnboardingVerificationScore(docs: PartnerDocumentChecklist): number {
  const vals = Object.values(docs);
  const done = vals.filter(Boolean).length;
  return Math.round((done / vals.length) * 100);
}

export function stageOnboardingApprovalProposal(
  record: PartnerOnboardingRecord
): GovernedChangeProposal {
  const isBrand = record.partnerType === 'brand';
  const targetCollection = isBrand ? 'brands' : 'suppliers';
  const targetId = slugify(record.organizationName) || record.onboardingId;
  const afterState: Record<string, unknown> = isBrand
    ? {
        brandId: targetId,
        brandName: record.organizationName,
        slug: targetId,
        status: 'active',
        description: `${record.organizationName} verified marketplace brand (${record.country}).`,
        seoTitle: `${record.organizationName} Official Products`,
        seoDescription: `Browse verified ${record.organizationName} products supplied.`,
      }
    : {
        supplierId: targetId,
        name: record.organizationName,
        contactEmail: record.contactEmail,
        contactName: record.contactName,
        country: record.country,
        partnerType: record.partnerType,
        leadTimeDays: record.leadTimeDays || 5,
        status: 'active',
      };

  return stageGovernanceProposalForApproval({
    id: `onboard_${record.onboardingId}`,
    title: `Activate Verified ${record.partnerType.toUpperCase()}: ${record.organizationName}`,
    summary: `All required onboarding & document checks reviewed (${computeOnboardingVerificationScore(
      record.documents
    )}%). Creates additive ${targetCollection} record without modifying existing data.`,
    aiProcess: 'AI Brand & Supplier Onboarding Desk',
    changeCategory: 'bulk_product_update',
    targetType: isBrand ? 'brand' : 'product',
    targetCollection,
    targetId,
    targetName: record.organizationName,
    beforeState: {},
    afterState,
  });
}

// ============================================================================
// 3. GROWTH OPERATING SYSTEM — REPORT INTERFACES
// ============================================================================

export interface GrowthCommandKpis {
  productGrowth: {
    totalProducts: number;
    activeProducts: number;
    readyToPublishCount: number;
    needsReviewCount: number;
  };
  categoryGrowth: {
    totalCategories: number;
    activeCategories: number;
    gapRecommendationsCount: number;
  };
  brandGrowth: {
    publishedBrands: number;
    discoveredProductBrands: number;
    brandsAwaitingPages: number;
  };
  languageCoverage: {
    supportedLanguagesCount: 11;
    activeLanguagesCount: number;
    isolationScorePercent: number;
  };
  revenue: {
    totalRevenueEur: number;
    orderCount: number;
    averageOrderValueEur: number;
  };
  traffic: {
    totalSessions: number;
    topSource: string;
    activeLanguageSessions: number;
  };
  searchBehaviour: {
    totalSearches: number;
    uniqueQueries: number;
    zeroResultQueries: number;
    searchCtrPercent: number;
  };
  cartActivity: {
    totalAddToCarts: number;
    abandonedCartCount: number;
    abandonedValueEur: number;
  };
  customerBehaviour: {
    totalProductViews: number;
    wishlistAdds: number;
    compareActions: number;
    repeatCustomersCount: number;
    returnRatePercent: number;
  };
  inventoryHealth: {
    inStockPercent: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  merchantCenterHealth: {
    overallScore: number;
    approvedProductsCount: number;
    correctionNeededCount: number;
  };
  seoHealth: {
    overallScore: number;
    issuesDetected: number;
  };
  catalogueHealth: {
    overallScore: number;
    elevenPointPassRatePercent: number;
  };
}

export interface ProductExpansionItem {
  productId: string;
  sku: string;
  productName: string;
  currentCategory: string;
  suggestedCategory: string;
  detectedBrand: string;
  declaredLanguage: SupportedLanguage;
  detectedLanguage: SupportedLanguage;
  checks: {
    imageValid: boolean;
    pricingValid: boolean;
    descriptionValid: boolean;
    specsValid: boolean;
    categoryValid: boolean;
    languageAligned: boolean;
  };
  readinessPercent: number;
  publishRecommendation: 'ready_to_publish' | 'review_queue';
  proposedPatch: Record<string, unknown>;
}

export interface CategoryExpansionProposal {
  id: string;
  proposalKind: 'new_category' | 'new_subcategory' | 'new_collection' | 'navigation_filter_gap';
  suggestedName: string;
  suggestedSlug: string;
  parentSuggestion: string;
  demandProductCount: number;
  searchDemandHits: number;
  recommendedFilters: string[];
  rationale: string;
}

export interface BrandManagementBlueprint {
  brandKey: string;
  brandName: string;
  slug: string;
  isPublishedInFirestore: boolean;
  liveProductCount: number;
  languagesPresent: SupportedLanguage[];
  categoriesCovered: string[];
  minPriceEur: number;
  maxPriceEur: number;
  inStockCount: number;
  seoTitle: string;
  seoDescription: string;
  generatedFilters: string[];
  generatedFaqs: Array<{ question: string; answer: string }>;
  relatedBrands: string[];
}

export interface AutonomousContentPiece {
  id: string;
  contentType:
    | 'buying_guide'
    | 'category_guide'
    | 'brand_education'
    | 'product_comparison'
    | 'faq_library'
    | 'support_content'
    | 'discovery_collection';
  title: string;
  slug: string;
  language: SupportedLanguage;
  sourceSkuCount: number;
  summary: string;
  sections: Array<{ heading: string; body: string; bullets?: string[] }>;
  factualBasisNote: string;
}

export interface CustomerIntelligenceSummary {
  totalViews: number;
  totalSearches: number;
  totalWishlistAdds: number;
  totalCompareActions: number;
  totalAddToCarts: number;
  totalOrders: number;
  totalReturns: number;
  repeatCustomersCount: number;
  topSearches: Array<{ query: string; count: number; resultCount: number; language: string }>;
  zeroResultSearches: Array<{ query: string; count: number; language: string }>;
  topCategoryInterests: Array<{ categoryId: string; label: string; score: number }>;
  topBrandInterests: Array<{ brandName: string; score: number }>;
  topViewedProducts: Array<{
    productId: string;
    sku: string;
    productName: string;
    views: number;
    addToCarts: number;
    wishlists: number;
  }>;
}

export interface ProductRelationshipCoverage {
  totalScanned: number;
  typeCoverage: Array<{
    type:
      | 'Related Products'
      | 'Alternative Products'
      | 'Replacement Products'
      | 'Accessories'
      | 'Frequently Bought Together'
      | 'Cross Sells'
      | 'Upsells'
      | 'Bundles';
    populatedCount: number;
    missingCount: number;
    coveragePercent: number;
  }>;
  actionableSuggestions: Array<{
    productId: string;
    sku: string;
    productName: string;
    language: SupportedLanguage;
    relatedProductIds: string[];
    alternativeIds: string[];
    replacementPartIds: string[];
    accessoryIds: string[];
    crossSellIds: string[];
    upsellIds: string[];
    bundleSuggestionLabel: string;
  }>;
}

export interface MultilingualOperationsRow {
  code: SupportedLanguage;
  nativeLabel: string;
  locale: string;
  urlPrefix: string;
  productCount: number;
  inStockCount: number;
  imageCoveragePercent: number;
  merchantReadyCount: number;
  contaminationFlags: number;
  isolationStatus: 'isolated' | 'attention' | 'awaiting_products';
}

export interface SeoManagementFinding {
  id: string;
  surface: 'product' | 'category' | 'brand' | 'guide' | 'landing_page' | 'faq';
  entityId: string;
  entityLabel: string;
  issueKind:
    | 'missing_metadata'
    | 'broken_internal_link'
    | 'seo_risk'
    | 'duplicate_content'
    | 'language_issue';
  severity: 'critical' | 'high' | 'medium';
  detail: string;
  recommendedFix: string;
  proposedAfterState?: Record<string, unknown>;
}

export interface MerchantCenterOperationsReport {
  overallReadinessPercent: number;
  approvedProducts: Array<{ productId: string; sku: string; productName: string; language: string; price: number }>;
  correctionReport: Array<{
    productId: string;
    sku: string;
    productName: string;
    language: string;
    failedChecks: string[];
  }>;
  languageFeeds: Array<{
    language: SupportedLanguage;
    label: string;
    totalProducts: number;
    approvedCount: number;
    rejectedCount: number;
    readinessPercent: number;
  }>;
}

export interface ProductQualityAuditItem {
  productId: string;
  sku: string;
  productName: string;
  language: SupportedLanguage;
  passedCriteriaCount: number;
  totalCriteria: 11;
  scorePercent: number;
  missingCriteria: string[];
}

export interface AiOperationsRoleProfile {
  roleId:
    | 'ai_catalogue_manager'
    | 'ai_brand_manager'
    | 'ai_category_manager'
    | 'ai_seo_manager'
    | 'ai_quality_auditor'
    | 'ai_customer_analyst'
    | 'ai_translation_auditor'
    | 'ai_merchant_center_auditor'
    | 'ai_marketplace_director';
  roleTitle: string;
  mandate: string;
  status: 'optimal' | 'active_queue' | 'escalation_required';
  metrics: Array<{ label: string; value: string }>;
  tasks: Array<{ title: string; priority: 'critical' | 'high' | 'medium' | 'low'; count: number }>;
  executiveReport: string;
  escalationRules: string[];
  approvalWorkflowAction: {
    label: string;
    changeCategory: GovernedChangeCategory;
    targetType: GovernedChangeProposal['targetType'];
    targetCollection: string;
    targetId: string;
    targetName: string;
    summary: string;
    beforeState: Record<string, unknown>;
    afterState: Record<string, unknown>;
  };
}

export type AdminReviewQueueKey =
  | 'products_requiring_review'
  | 'missing_images'
  | 'missing_descriptions'
  | 'missing_specifications'
  | 'category_issues'
  | 'brand_issues'
  | 'translation_issues'
  | 'seo_issues'
  | 'merchant_center_issues'
  | 'sync_issues';

export interface AdminReviewQueueItem {
  id: string;
  queue: AdminReviewQueueKey;
  entityType: 'product' | 'category' | 'brand' | 'sync';
  entityId: string;
  label: string;
  sku?: string;
  language?: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  detail: string;
  recommendedAction: string;
  approvalCategory?: GovernedChangeCategory;
  proposedBeforeState?: Record<string, unknown>;
  proposedAfterState?: Record<string, unknown>;
}

export interface GrowthOperatingSystemReport {
  generatedAt: string;
  governance: MarketplaceGovernanceReport;
  kpis: GrowthCommandKpis;
  productExpansionQueue: ProductExpansionItem[];
  categoryExpansionProposals: CategoryExpansionProposal[];
  brandBlueprints: BrandManagementBlueprint[];
  contentLibrary: AutonomousContentPiece[];
  customerIntelligence: CustomerIntelligenceSummary;
  relationshipEngine: ProductRelationshipCoverage;
  multilingualOperations: MultilingualOperationsRow[];
  seoFindings: SeoManagementFinding[];
  merchantCenter: MerchantCenterOperationsReport;
  qualityEnforcement: {
    totalAudited: number;
    fullyCompliantCount: number;
    reviewQueueCount: number;
    criteriaPassCounts: Array<{ criterion: string; passed: number; failed: number }>;
    flaggedProducts: ProductQualityAuditItem[];
  };
  aiOperationsTeam: AiOperationsRoleProfile[];
  reviewCentre: Record<AdminReviewQueueKey, AdminReviewQueueItem[]>;
}

// ============================================================================
// 4. CORE GROWTH OPERATING SYSTEM ENGINE
// ============================================================================

function inferBrandLabel(p: Product, brandMap: Map<string, Brand>): string {
  if (p.brandId && brandMap.has(p.brandId)) {
    return brandMap.get(p.brandId)!.brandName;
  }
  const attrBrand = p.attributes?.Brand || p.attributes?.Manufacturer || p.specifications?.Brand;
  if (attrBrand && attrBrand.trim().length >= 2) return attrBrand.trim();
  if (p.brandId && p.brandId.trim().length >= 2 && p.brandId !== 'unbranded') {
    return p.brandId
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  }
  return '';
}

export function runGrowthOperatingSystemEngine(params: {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  orders: Order[];
  inventory: InventoryRecord[];
  suppliers: Supplier[];
  reviews: Review[];
  syncEventCount: number;
  lastSyncedAt: string | null;
  activeProductsCollection: string;
}): GrowthOperatingSystemReport {
  const {
    products,
    categories,
    brands,
    banners,
    orders,
    inventory,
    suppliers,
    reviews,
    syncEventCount,
    lastSyncedAt,
    activeProductsCollection,
  } = params;

  const governance = runMarketplaceGovernanceEngine({
    products,
    categories,
    brands,
    banners,
    orders,
    inventory,
    syncEventCount,
    lastSyncedAt,
  });

  const telemetry = loadRevenueTelemetry();
  const customerSignals = loadCustomerBehaviourSignals();
  const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));
  const brandMap = new Map(brands.map((b) => [b.brandId, b]));
  const totalProducts = products.length;

  // --------------------------------------------------------------------------
  // A. PRODUCT QUALITY ENFORCEMENT (11 MANDATORY CRITERIA) & PRODUCT EXPANSION
  // --------------------------------------------------------------------------
  const criteriaLabels = [
    'Images',
    'Price',
    'Brand',
    'Category',
    'Language',
    'Short Description',
    'Long Description',
    'Specifications',
    'Warranty Information',
    'Product Highlights',
    'Dropdown Content Sections',
  ] as const;

  const criteriaPassMap = new Map<string, number>(criteriaLabels.map((c) => [c, 0]));
  const qualityFlagged: ProductQualityAuditItem[] = [];
  const productExpansionQueue: ProductExpansionItem[] = [];

  const brandBuckets = new Map<string, Product[]>();
  const productsByCategory = new Map<string, Product[]>();
  const productsByLanguage = new Map<SupportedLanguage, Product[]>(
    ALL_LANGUAGE_CODES.map((code) => [code, []])
  );
  const langContaminationCount = new Map<SupportedLanguage, number>(
    ALL_LANGUAGE_CODES.map((code) => [code, 0])
  );

  const seoFindings: SeoManagementFinding[] = [];
  const seenTitles = new Map<string, string>();
  const merchantApproved: MerchantCenterOperationsReport['approvedProducts'] = [];
  const merchantCorrections: MerchantCenterOperationsReport['correctionReport'] = [];

  let activeProductsCount = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let fullyCompliant11Count = 0;

  for (const p of products) {
    if (p.status === 'active') activeProductsCount++;
    if (p.stockQuantity > 5 || p.stockStatus === 'in_stock') inStockCount++;
    else if (p.stockQuantity > 0 || p.stockStatus === 'low_stock') lowStockCount++;
    else outOfStockCount++;

    const langAudit = detectContentLanguage({
      declaredLanguage: p.language,
      name: p.productName,
      category: p.categoryName || p.categoryId,
      description: `${p.shortDescription || ''} ${p.longDescription || ''}`,
    });
    const langCode: SupportedLanguage = langAudit.declared;
    productsByLanguage.get(langCode)?.push(p);
    if (langAudit.mismatch) {
      langContaminationCount.set(langCode, (langContaminationCount.get(langCode) || 0) + 1);
    }

    const catKey = p.categoryId || 'uncategorized';
    const catList = productsByCategory.get(catKey) || [];
    catList.push(p);
    productsByCategory.set(catKey, catList);

    const detectedBrand = inferBrandLabel(p, brandMap);
    if (detectedBrand) {
      const bKey = detectedBrand.toLowerCase();
      const bList = brandBuckets.get(bKey) || [];
      bList.push(p);
      brandBuckets.set(bKey, bList);
    }

    const managed = buildManagedProductDescription({ product: p });
    const hasImages = Boolean(p.mainImage && isApprovedFirebaseImageUrl(p.mainImage));
    const effectivePrice = getEffectivePrice(p);
    const hasPrice = effectivePrice > 0;
    const hasBrand = Boolean(detectedBrand);
    const hasCategory = Boolean(
      p.categoryId && p.categoryId !== 'uncategorized' && p.categoryId !== 'staging-import'
    );
    const hasLanguage = Boolean(p.language && !langAudit.mismatch);
    const hasShort = Boolean(p.shortDescription && p.shortDescription.trim().length >= 25);
    const hasLong = Boolean(p.longDescription && p.longDescription.trim().length >= 60);
    const hasSpecs =
      Object.keys(p.specifications || {}).length >= 2 ||
      managed.specificationTables.some((t) => t.rows.length >= 2);
    const hasWarranty = Boolean(p.warranty && p.warranty.trim().length >= 4);
    const hasHighlights = Boolean(
      (p.highlights && p.highlights.length >= 2) || managed.buyingSummary.keyFeatures.length >= 2
    );
    const hasDropdowns = managed.dropdownSections.length >= 3;

    const checksMap: Array<[string, boolean]> = [
      ['Images', hasImages],
      ['Price', hasPrice],
      ['Brand', hasBrand],
      ['Category', hasCategory],
      ['Language', hasLanguage],
      ['Short Description', hasShort],
      ['Long Description', hasLong],
      ['Specifications', hasSpecs],
      ['Warranty Information', hasWarranty],
      ['Product Highlights', hasHighlights],
      ['Dropdown Content Sections', hasDropdowns],
    ];

    const missingCriteria: string[] = [];
    for (const [label, ok] of checksMap) {
      if (ok) criteriaPassMap.set(label, (criteriaPassMap.get(label) || 0) + 1);
      else missingCriteria.push(label);
    }

    const passedCount = 11 - missingCriteria.length;
    if (missingCriteria.length === 0) {
      fullyCompliant11Count++;
    } else if (qualityFlagged.length < 120) {
      qualityFlagged.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        language: langCode,
        passedCriteriaCount: passedCount,
        totalCriteria: 11,
        scorePercent: Math.round((passedCount / 11) * 100),
        missingCriteria,
      });
    }

    // Autonomous Product Expansion Pipeline (newly imported / staging / incomplete)
    const suggestedCategory = hasCategory ? p.categoryId : suggestCategoryForProduct(p);
    const needsExpansionAction =
      !hasCategory || !hasImages || !hasPrice || !hasShort || !hasSpecs || langAudit.mismatch || p.status !== 'active';

    if (needsExpansionAction && productExpansionQueue.length < 80) {
      const coreChecks = [
        hasImages,
        hasPrice,
        hasShort || hasLong,
        hasSpecs,
        hasCategory,
        !langAudit.mismatch,
      ];
      const readinessPercent = Math.round(
        (coreChecks.filter(Boolean).length / coreChecks.length) * 100
      );
      const proposedPatch: Record<string, unknown> = {};
      if (!hasCategory && suggestedCategory) proposedPatch.categoryId = suggestedCategory;
      if (langAudit.mismatch) proposedPatch.language = langAudit.detected;
      if (!p.seoTitle) proposedPatch.seoTitle = `${p.productName.slice(0, 56)}`;
      if (!p.seoDescription)
        proposedPatch.seoDescription = (p.shortDescription || p.productName).slice(0, 155);
      if (readinessPercent >= 80 && p.status !== 'active') proposedPatch.status = 'active';

      productExpansionQueue.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        currentCategory: p.categoryId || 'uncategorized',
        suggestedCategory,
        detectedBrand: detectedBrand || 'Unassigned',
        declaredLanguage: langCode,
        detectedLanguage: langAudit.detected,
        checks: {
          imageValid: hasImages,
          pricingValid: hasPrice,
          descriptionValid: hasShort && hasLong,
          specsValid: hasSpecs,
          categoryValid: hasCategory,
          languageAligned: !langAudit.mismatch,
        },
        readinessPercent,
        publishRecommendation: readinessPercent >= 80 ? 'ready_to_publish' : 'review_queue',
        proposedPatch,
      });
    }

    // Autonomous SEO Checks
    const normTitle = p.productName.trim().toLowerCase();
    if (seenTitles.has(normTitle) && seoFindings.length < 120) {
      seoFindings.push({
        id: `seo_dup_${p.productId}`,
        surface: 'product',
        entityId: p.productId,
        entityLabel: p.productName,
        issueKind: 'duplicate_content',
        severity: 'medium',
        detail: `Duplicate product title matches SKU record "${seenTitles.get(normTitle)}".`,
        recommendedFix: 'Differentiate SEO Title with SKU or key attribute without altering existing slug.',
        proposedAfterState: {
          seoTitle: `${p.productName.slice(0, 44)} (${p.sku})`,
        },
      });
    } else {
      seenTitles.set(normTitle, p.sku || p.productId);
    }

    if ((!p.seoTitle || !p.seoDescription) && seoFindings.length < 120) {
      seoFindings.push({
        id: `seo_meta_${p.productId}`,
        surface: 'product',
        entityId: p.productId,
        entityLabel: p.productName,
        issueKind: 'missing_metadata',
        severity: 'medium',
        detail: 'Missing SEO Title or Meta Description in Firestore.',
        recommendedFix: 'Stage factual SEO Title & Meta Description derived from live product copy.',
        proposedAfterState: {
          seoTitle: `${p.productName.slice(0, 56)}`,
          seoDescription: (p.shortDescription || p.productName).slice(0, 155),
        },
      });
    }

    if (langAudit.mismatch && seoFindings.length < 120) {
      seoFindings.push({
        id: `seo_lang_${p.productId}`,
        surface: 'product',
        entityId: p.productId,
        entityLabel: p.productName,
        issueKind: 'language_issue',
        severity: 'high',
        detail: `Hreflang/Locale risk: declared "${langAudit.declared}" vs detected "${langAudit.detected}".`,
        recommendedFix: `Align product language to "${langAudit.detected}" to protect search indexing.`,
        proposedAfterState: { language: langAudit.detected },
      });
    }

    // Merchant Center Continuous Validation
    const mcFailures: string[] = [];
    if (!p.productName || p.productName.trim().length < 3) mcFailures.push('Product Title');
    if (!hasImages) mcFailures.push('Valid Image URL');
    if (!hasPrice) mcFailures.push('Valid Price');
    if (!p.stockStatus) mcFailures.push('Availability Status');
    if (!hasBrand) mcFailures.push('Brand');
    if (!hasShort && !hasLong) mcFailures.push('Description');
    if (!hasCategory) mcFailures.push('Category');
    if (!p.language) mcFailures.push('Language Feed Tag');

    if (mcFailures.length === 0) {
      if (merchantApproved.length < 60) {
        merchantApproved.push({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          language: langCode,
          price: effectivePrice,
        });
      }
    } else if (merchantCorrections.length < 100) {
      merchantCorrections.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        language: langCode,
        failedChecks: mcFailures,
      });
    }
  }

  // --------------------------------------------------------------------------
  // B. AUTONOMOUS CATEGORY EXPANSION (DEMAND, NAVIGATION & FILTER GAPS)
  // --------------------------------------------------------------------------
  const categoryExpansionProposals: CategoryExpansionProposal[] = [];
  const suggestedCategoryDemand = new Map<string, number>();
  for (const p of products) {
    const suggested = suggestCategoryForProduct(p);
    if (!categoryMap.has(suggested)) {
      suggestedCategoryDemand.set(suggested, (suggestedCategoryDemand.get(suggested) || 0) + 1);
    }
  }

  for (const [slugKey, count] of Array.from(suggestedCategoryDemand.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)) {
    const cleanName = slugKey
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    categoryExpansionProposals.push({
      id: `cat_exp_${slugKey}`,
      proposalKind: categories.length === 0 ? 'new_category' : 'new_subcategory',
      suggestedName: cleanName,
      suggestedSlug: slugify(cleanName),
      parentSuggestion: categories.length === 0 ? 'Root Department (Level 1)' : 'Primary Department',
      demandProductCount: count,
      searchDemandHits: 0,
      recommendedFilters: ['Price Range', 'Brand', 'Availability', 'Language'],
      rationale: `${count} live Firestore product(s) map to "${cleanName}", which does not yet have a dedicated governed category document.`,
    });
  }

  // Also mine zero-result searches for Navigation / Collection gaps
  const searchEntries = Object.values(telemetry.searches);
  const zeroSearches = searchEntries
    .filter((s) => s.zeroResultCount > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  for (const zs of zeroSearches) {
    categoryExpansionProposals.push({
      id: `cat_search_gap_${slugify(zs.query)}`,
      proposalKind: 'navigation_filter_gap',
      suggestedName: zs.query.replace(/\b\w/g, (c) => c.toUpperCase()),
      suggestedSlug: slugify(zs.query),
      parentSuggestion: 'Search-Driven Collection / Filter Facet',
      demandProductCount: 0,
      searchDemandHits: zs.count,
      recommendedFilters: ['Keyword Synonym Mapping', 'Collection Landing Page'],
      rationale: `Customers searched "${zs.query}" ${zs.count} time(s) with 0 results — create a curated collection or synonym filter.`,
    });
  }

  // --------------------------------------------------------------------------
  // C. AUTONOMOUS BRAND MANAGEMENT (PAGES, DIRECTORIES, SEO, FAQS, FILTERS)
  // --------------------------------------------------------------------------
  const publishedBrandKeys = new Set(brands.map((b) => b.brandName.trim().toLowerCase()));
  const brandBlueprints: BrandManagementBlueprint[] = [];

  for (const [bKey, bProducts] of Array.from(brandBuckets.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 24)) {
    const sampleBrandName =
      brands.find((b) => b.brandName.trim().toLowerCase() === bKey)?.brandName ||
      inferBrandLabel(bProducts[0], brandMap) ||
      bKey;
    const prices = bProducts.map((p) => getEffectivePrice(p)).filter((n) => n > 0);
    const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
    const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
    const bInStock = bProducts.filter((p) => p.stockQuantity > 0 || p.stockStatus === 'in_stock').length;
    const langs = Array.from(
      new Set(
        bProducts.map((p) =>
          ALL_LANGUAGE_CODES.includes((p.language || 'en') as SupportedLanguage)
            ? ((p.language || 'en') as SupportedLanguage)
            : 'en'
        )
      )
    );
    const cats = Array.from(
      new Set(
        bProducts
          .map((p) => categoryMap.get(p.categoryId)?.categoryName || p.categoryName || p.categoryId)
          .filter((c) => Boolean(c) && c !== 'uncategorized')
      )
    ).slice(0, 6);

    const specKeys = Array.from(
      new Set(
        bProducts.flatMap((p) => [
          ...Object.keys(p.specifications || {}),
          ...Object.keys(p.attributes || {}),
        ])
      )
    )
      .filter((k) => k.length > 1 && k.length < 28)
      .slice(0, 6);

    brandBlueprints.push({
      brandKey: bKey,
      brandName: sampleBrandName,
      slug: slugify(sampleBrandName),
      isPublishedInFirestore: publishedBrandKeys.has(bKey),
      liveProductCount: bProducts.length,
      languagesPresent: langs,
      categoriesCovered: cats,
      minPriceEur: minPrice,
      maxPriceEur: maxPrice,
      inStockCount: bInStock,
      seoTitle: `${sampleBrandName} Products & Catalogue`,
      seoDescription: `Explore ${bProducts.length} live ${sampleBrandName} products${
        minPrice > 0 ? ` starting from €${minPrice.toFixed(2)}` : ''
      }.`,
      generatedFilters: ['Price Range', 'In Stock Only', ...specKeys],
      generatedFaqs: [
        {
          question: `How many ${sampleBrandName} products are currently available?`,
          answer: `There are currently ${bProducts.length} live ${sampleBrandName} listings in our Firestore catalogue, with ${bInStock} item(s) marked in stock.`,
        },
        ...(minPrice > 0
          ? [
              {
                question: `What is the price range for ${sampleBrandName} items?`,
                answer: `Live verified prices for ${sampleBrandName} currently range from €${minPrice.toFixed(
                  2
                )} to €${maxPrice.toFixed(2)}.`,
              },
            ]
          : []),
        ...(cats.length > 0
          ? [
              {
                question: `Which product categories include ${sampleBrandName}?`,
                answer: `${sampleBrandName} products are currently listed across: ${cats.join(', ')}.`,
              },
            ]
          : []),
      ],
      relatedBrands: Array.from(brandBuckets.keys())
        .filter((k) => k !== bKey)
        .slice(0, 4)
        .map((k) => k.replace(/\b\w/g, (c) => c.toUpperCase())),
    });
  }

  // --------------------------------------------------------------------------
  // D. AUTONOMOUS CONTENT PLATFORM (100% FACTUAL FROM FIRESTORE DATA ONLY)
  // --------------------------------------------------------------------------
  const contentLibrary: AutonomousContentPiece[] = [];

  // 1. Buying Guides & Category Guides per top live category
  const topCatGroups = Array.from(productsByCategory.entries())
    .filter(([cid]) => cid && cid !== 'uncategorized')
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4);

  for (const [cid, list] of topCatGroups) {
    const catName =
      categoryMap.get(cid)?.categoryName ||
      list[0]?.categoryName ||
      cid.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const prices = list.map((p) => getEffectivePrice(p)).filter((n) => n > 0);
    const minP = prices.length > 0 ? Math.min(...prices) : 0;
    const maxP = prices.length > 0 ? Math.max(...prices) : 0;
    const stockAvail = list.filter((p) => p.stockQuantity > 0 || p.stockStatus === 'in_stock').length;

    contentLibrary.push({
      id: `guide_buy_${slugify(cid)}`,
      contentType: 'buying_guide',
      title: `${catName} Buying Guide`,
      slug: `buying-guide-${slugify(cid)}`,
      language: 'en',
      sourceSkuCount: list.length,
      summary: `Factual selection guide compiled from ${list.length} live ${catName} listings (${stockAvail} currently in stock${
        minP > 0 ? `, €${minP.toFixed(2)}–€${maxP.toFixed(2)}` : ''
      }).`,
      sections: [
        {
          heading: 'Live Catalogue Overview',
          body: `The marketplace currently lists ${list.length} verified products in ${catName}. Always confirm SKU compatibility and listed technical specifications on the product page before ordering.`,
          bullets: list.slice(0, 4).map(
            (p) => `${p.productName} (SKU: ${p.sku}${getEffectivePrice(p) > 0 ? ` · €${getEffectivePrice(p).toFixed(2)}` : ''})`
          ),
        },
        {
          heading: 'Key Selection Factors From Live Listings',
          body: 'Compare verified price tiers, stock availability, and documented warranty terms directly from Firestore records.',
        },
      ],
      factualBasisNote: `Compiled strictly from ${list.length} live Firestore product records in "${cid}". Zero specifications invented.`,
    });

    // Auto-generated factual Product Comparison if >= 2 products in category
    if (list.length >= 2) {
      const [a, b] = list;
      contentLibrary.push({
        id: `compare_${a.productId}_${b.productId}`,
        contentType: 'product_comparison',
        title: `Product Comparison: ${a.productName.slice(0, 42)} vs ${b.productName.slice(0, 42)}`,
        slug: `compare-${slugify(a.sku || a.productId)}-vs-${slugify(b.sku || b.productId)}`,
        language: (a.language as SupportedLanguage) || 'en',
        sourceSkuCount: 2,
        summary: `Side-by-side factual comparison of verified Firestore pricing, availability, and documented attributes in ${catName}.`,
        sections: [
          {
            heading: 'Verified Price & Stock Comparison',
            body: 'Values pulled directly from live Firestore documents.',
            bullets: [
              `${a.productName} (SKU ${a.sku}): ${
                getEffectivePrice(a) > 0 ? `€${getEffectivePrice(a).toFixed(2)}` : 'Price on request'
              } · Stock: ${a.stockQuantity > 0 ? `${a.stockQuantity} units` : a.stockStatus}`,
              `${b.productName} (SKU ${b.sku}): ${
                getEffectivePrice(b) > 0 ? `€${getEffectivePrice(b).toFixed(2)}` : 'Price on request'
              } · Stock: ${b.stockQuantity > 0 ? `${b.stockQuantity} units` : b.stockStatus}`,
            ],
          },
        ],
        factualBasisNote: 'Strictly derived from live Firestore SKU fields without external assumptions.',
      });
    }
  }

  // Brand Education Guides
  for (const bp of brandBlueprints.slice(0, 3)) {
    contentLibrary.push({
      id: `brand_edu_${bp.slug}`,
      contentType: 'brand_education',
      title: `${bp.brandName} Brand Overview & Product Directory`,
      slug: `brand-guide-${bp.slug}`,
      language: bp.languagesPresent[0] || 'en',
      sourceSkuCount: bp.liveProductCount,
      summary: `Official marketplace directory covering ${bp.liveProductCount} live ${bp.brandName} products across ${
        bp.categoriesCovered.length || 1
      } department(s).`,
      sections: [
        {
          heading: 'Catalogue Coverage',
          body: `${bp.brandName} currently includes ${bp.liveProductCount} active listings (${bp.inStockCount} in stock) across ${bp.languagesPresent
            .map((l) => l.toUpperCase())
            .join(', ')}.`,
        },
      ],
      factualBasisNote: `Backed by ${bp.liveProductCount} live Firestore product records.`,
    });
  }

  // FAQ Library & Support Content
  contentLibrary.push({
    id: 'faq_library_marketplace',
    contentType: 'faq_library',
    title: 'Live Marketplace FAQ Library',
    slug: 'marketplace-faq-library',
    language: 'en',
    sourceSkuCount: totalProducts,
    summary: `Factual customer FAQ library covering live catalogue availability (${inStockCount}/${totalProducts} in stock), multilingual ordering across 11 European languages, and verified warranty documentation.`,
    sections: [
      {
        heading: 'Ordering, Availability & Multilingual Support',
        body: 'All product prices, stock indicators, and localized storefronts synchronize directly with live Firestore data.',
        bullets: [
          `Supported storefronts: ${SUPPORTED_LANGUAGES.map((l) => l.nativeLabel).join(', ')}.`,
          `Live catalogue coverage: ${totalProducts.toLocaleString()} total products currently tracked.`,
        ],
      },
    ],
    factualBasisNote: 'Derived exclusively from live Firestore catalogue statistics and store configuration.',
  });

  // --------------------------------------------------------------------------
  // E. CUSTOMER INTELLIGENCE PLATFORM
  // --------------------------------------------------------------------------
  const productMap = new Map(products.map((p) => [p.productId, p]));
  const totalViews = Object.values(telemetry.products).reduce((s, p) => s + p.views, 0);
  const totalAddToCarts = Object.values(telemetry.products).reduce((s, p) => s + p.addToCarts, 0);
  const totalSearches = searchEntries.reduce((s, x) => s + x.count, 0);
  const totalSearchClicks = searchEntries.reduce((s, x) => s + x.clickCount, 0);

  const ordersByCustomer = new Map<string, number>();
  let totalRevenueEur = 0;
  let returnedOrders = 0;
  for (const o of orders) {
    totalRevenueEur += Number(o.grandTotal || 0);
    if (o.paymentStatus === 'refunded' || o.orderStatus === 'cancelled') returnedOrders++;
    const cid = o.customerId || 'guest';
    ordersByCustomer.set(cid, (ordersByCustomer.get(cid) || 0) + 1);
  }
  const repeatCustomersCount = Array.from(ordersByCustomer.values()).filter((c) => c >= 2).length;

  const combinedCatInterests = new Map<string, number>();
  for (const [cid, rec] of Object.entries(telemetry.categories)) {
    combinedCatInterests.set(cid, (combinedCatInterests.get(cid) || 0) + rec.views + rec.productClicks * 2);
  }
  for (const [cid, score] of Object.entries(customerSignals.categoryInterests)) {
    combinedCatInterests.set(cid, (combinedCatInterests.get(cid) || 0) + score * 2);
  }

  const topViewedProducts = Object.values(telemetry.products)
    .sort((a, b) => b.views - a.views)
    .slice(0, 10)
    .map((rec) => {
      const prod = productMap.get(rec.productId);
      return {
        productId: rec.productId,
        sku: rec.sku || prod?.sku || rec.productId,
        productName: prod?.productName || rec.sku || rec.productId,
        views: rec.views,
        addToCarts: rec.addToCarts,
        wishlists: customerSignals.wishlistByProduct[rec.productId] || 0,
      };
    });

  const customerIntelligence: CustomerIntelligenceSummary = {
    totalViews,
    totalSearches,
    totalWishlistAdds: customerSignals.wishlistEvents,
    totalCompareActions: customerSignals.compareEvents,
    totalAddToCarts,
    totalOrders: orders.length,
    totalReturns: returnedOrders,
    repeatCustomersCount,
    topSearches: searchEntries
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
      .map((s) => ({
        query: s.query,
        count: s.count,
        resultCount: s.lastResultCount,
        language: s.language,
      })),
    zeroResultSearches: zeroSearches.map((s) => ({
      query: s.query,
      count: s.count,
      language: s.language,
    })),
    topCategoryInterests: Array.from(combinedCatInterests.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([cid, score]) => ({
        categoryId: cid,
        label: categoryMap.get(cid)?.categoryName || cid,
        score,
      })),
    topBrandInterests: Object.entries(customerSignals.brandInterests)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([brandName, score]) => ({ brandName, score })),
    topViewedProducts,
  };

  // --------------------------------------------------------------------------
  // F. 8-TYPE PRODUCT RELATIONSHIP ENGINE
  // --------------------------------------------------------------------------
  let relRelated = 0;
  let relAlt = 0;
  let relRepl = 0;
  let relAcc = 0;
  let relFbt = 0;
  let relCross = 0;
  let relUp = 0;
  let relBundles = 0;

  for (const p of products) {
    if ((p.relatedProductIds?.length || 0) > 0) relRelated++;
    if ((p.alternativeIds?.length || 0) > 0) relAlt++;
    if ((p.replacementPartIds?.length || 0) > 0) relRepl++;
    if ((p.accessoryIds?.length || 0) > 0) relAcc++;
    if ((p.crossSellIds?.length || 0) > 0 && (p.accessoryIds?.length || 0) > 0) relFbt++;
    if ((p.crossSellIds?.length || 0) > 0) relCross++;
    if ((p.upsellIds?.length || 0) > 0) relUp++;
    if (p.isBundle || (p.bundleItems?.length || 0) > 0) relBundles++;
  }

  const pct = (n: number) => (totalProducts > 0 ? Math.round((n / totalProducts) * 100) : 0);

  const relationshipEngine: ProductRelationshipCoverage = {
    totalScanned: totalProducts,
    typeCoverage: [
      { type: 'Related Products', populatedCount: relRelated, missingCount: totalProducts - relRelated, coveragePercent: pct(relRelated) },
      { type: 'Alternative Products', populatedCount: relAlt, missingCount: totalProducts - relAlt, coveragePercent: pct(relAlt) },
      { type: 'Replacement Products', populatedCount: relRepl, missingCount: totalProducts - relRepl, coveragePercent: pct(relRepl) },
      { type: 'Accessories', populatedCount: relAcc, missingCount: totalProducts - relAcc, coveragePercent: pct(relAcc) },
      { type: 'Frequently Bought Together', populatedCount: relFbt, missingCount: totalProducts - relFbt, coveragePercent: pct(relFbt) },
      { type: 'Cross Sells', populatedCount: relCross, missingCount: totalProducts - relCross, coveragePercent: pct(relCross) },
      { type: 'Upsells', populatedCount: relUp, missingCount: totalProducts - relUp, coveragePercent: pct(relUp) },
      { type: 'Bundles', populatedCount: relBundles, missingCount: totalProducts - relBundles, coveragePercent: pct(relBundles) },
    ],
    actionableSuggestions: governance.relationshipFindings.slice(0, 25).map((rf) => {
      const prod = productMap.get(rf.productId);
      const lang = (prod?.language as SupportedLanguage) || 'en';
      return {
        productId: rf.productId,
        sku: rf.sku,
        productName: rf.productName,
        language: lang,
        relatedProductIds: rf.suggestedRelatedIds,
        alternativeIds: rf.suggestedAlternativeIds,
        replacementPartIds: rf.suggestedAccessoryIds.slice(0, 2),
        accessoryIds: rf.suggestedAccessoryIds,
        crossSellIds: rf.suggestedCrossSellIds,
        upsellIds: rf.suggestedUpsellIds,
        bundleSuggestionLabel: `${rf.productName.slice(0, 32)} + Starter Accessory Pack`,
      };
    }),
  };

  // --------------------------------------------------------------------------
  // G. MULTILINGUAL OPERATIONS (ALL 11 LANGUAGES INDEPENDENTLY)
  // --------------------------------------------------------------------------
  const multilingualOperations: MultilingualOperationsRow[] = SUPPORTED_LANGUAGES.map((langOpt) => {
    const list = productsByLanguage.get(langOpt.code) || [];
    const withImg = list.filter((p) => p.mainImage && isApprovedFirebaseImageUrl(p.mainImage)).length;
    const inStock = list.filter((p) => p.stockQuantity > 0 || p.stockStatus === 'in_stock').length;
    const mcReady = list.filter(
      (p) =>
        p.mainImage &&
        isApprovedFirebaseImageUrl(p.mainImage) &&
        getEffectivePrice(p) > 0 &&
        Boolean(p.productName)
    ).length;
    const contam = langContaminationCount.get(langOpt.code) || 0;

    return {
      code: langOpt.code,
      nativeLabel: langOpt.nativeLabel,
      locale: langOpt.locale,
      urlPrefix: `/${langOpt.code}/${langOpt.productPrefix}-*`,
      productCount: list.length,
      inStockCount: inStock,
      imageCoveragePercent: list.length > 0 ? Math.round((withImg / list.length) * 100) : 0,
      merchantReadyCount: mcReady,
      contaminationFlags: contam,
      isolationStatus:
        list.length === 0 ? 'awaiting_products' : contam > 0 ? 'attention' : 'isolated',
    };
  });

  const merchantCenter: MerchantCenterOperationsReport = {
    overallReadinessPercent: governance.healthScores.merchantCenter,
    approvedProducts: merchantApproved,
    correctionReport: merchantCorrections,
    languageFeeds: multilingualOperations.map((row) => ({
      language: row.code,
      label: row.nativeLabel,
      totalProducts: row.productCount,
      approvedCount: row.merchantReadyCount,
      rejectedCount: Math.max(0, row.productCount - row.merchantReadyCount),
      readinessPercent:
        row.productCount > 0 ? Math.round((row.merchantReadyCount / row.productCount) * 100) : 0,
    })),
  };

  // --------------------------------------------------------------------------
  // H. ADMIN REVIEW CENTRE (ALL 10 QUEUES)
  // --------------------------------------------------------------------------
  const reviewCentre: Record<AdminReviewQueueKey, AdminReviewQueueItem[]> = {
    products_requiring_review: productExpansionQueue.slice(0, 40).map((item) => ({
      id: `rev_prod_${item.productId}`,
      queue: 'products_requiring_review',
      entityType: 'product',
      entityId: item.productId,
      label: item.productName,
      sku: item.sku,
      language: item.declaredLanguage,
      severity: item.readinessPercent < 50 ? 'critical' : 'high',
      detail: `Expansion readiness ${item.readinessPercent}% · Category: ${item.currentCategory} -> ${item.suggestedCategory}`,
      recommendedAction:
        item.publishRecommendation === 'ready_to_publish'
          ? 'Stage governed publish approval'
          : 'Complete missing fields before publishing',
      approvalCategory: 'category_reclassification',
      proposedBeforeState: { categoryId: item.currentCategory },
      proposedAfterState: item.proposedPatch,
    })),
    missing_images: governance.storageFindings
      .filter((sf) => sf.issue === 'missing_image' || sf.issue === 'broken_reference')
      .slice(0, 40)
      .map((sf, idx) => ({
        id: `rev_img_${sf.entityId}_${idx}`,
        queue: 'missing_images',
        entityType: sf.entityType === 'category' ? 'category' : sf.entityType === 'brand' ? 'brand' : 'product',
        entityId: sf.entityId,
        label: sf.label,
        sku: sf.sku,
        severity: 'critical',
        detail: sf.detail,
        recommendedAction: 'Attach verified Firebase Storage asset in Image Recovery or Product Manager.',
      })),
    missing_descriptions: governance.descriptionFindings
      .filter((d) => !d.hasShortDescription || !d.hasLongDescription)
      .slice(0, 40)
      .map((d) => ({
        id: `rev_desc_${d.productId}`,
        queue: 'missing_descriptions',
        entityType: 'product',
        entityId: d.productId,
        label: d.productName,
        sku: d.sku,
        language: d.language,
        severity: 'high',
        detail: `Missing: ${d.missingComponents.join(', ')} (${d.completenessPercent}% complete)`,
        recommendedAction: 'Restructure existing copy in Description Centre without inventing facts.',
        approvalCategory: 'description_enhancement',
      })),
    missing_specifications: governance.descriptionFindings
      .filter((d) => !d.hasSpecificationTable)
      .slice(0, 40)
      .map((d) => ({
        id: `rev_spec_${d.productId}`,
        queue: 'missing_specifications',
        entityType: 'product',
        entityId: d.productId,
        label: d.productName,
        sku: d.sku,
        language: d.language,
        severity: 'medium',
        detail: 'Structured specification table has fewer than 2 verified key-value rows.',
        recommendedAction: 'Extract factual key-value attributes from existing product copy.',
      })),
    category_issues: [
      ...governance.categoryFindings.map((cf, i) => ({
        id: `rev_cat_${cf.categoryId}_${i}`,
        queue: 'category_issues' as const,
        entityType: 'category' as const,
        entityId: cf.categoryId,
        label: cf.categoryName,
        severity: 'high' as const,
        detail: cf.detail,
        recommendedAction: `${cf.recommendation} (${cf.safeNonDestructiveNote})`,
      })),
      ...categoryExpansionProposals.slice(0, 10).map((cp) => ({
        id: `rev_cat_gap_${cp.id}`,
        queue: 'category_issues' as const,
        entityType: 'category' as const,
        entityId: cp.suggestedSlug,
        label: cp.suggestedName,
        severity: 'medium' as const,
        detail: cp.rationale,
        recommendedAction: 'Stage additive category node creation via Approval Queue.',
        approvalCategory: 'category_reclassification' as const,
        proposedBeforeState: {},
        proposedAfterState: { categoryName: cp.suggestedName, slug: cp.suggestedSlug, status: 'active' },
      })),
    ],
    brand_issues: [
      ...governance.brandFindings.map((bf) => ({
        id: `rev_brand_${bf.brandId}`,
        queue: 'brand_issues' as const,
        entityType: 'brand' as const,
        entityId: bf.brandId,
        label: bf.brandName,
        severity: 'medium' as const,
        detail: `Issues: ${bf.issues.join(', ')}`,
        recommendedAction: bf.recommendation,
      })),
      ...brandBlueprints
        .filter((bp) => !bp.isPublishedInFirestore)
        .slice(0, 15)
        .map((bp) => ({
          id: `rev_brand_new_${bp.slug}`,
          queue: 'brand_issues' as const,
          entityType: 'brand' as const,
          entityId: bp.slug,
          label: bp.brandName,
          severity: 'high' as const,
          detail: `${bp.liveProductCount} live products reference "${bp.brandName}" without a dedicated Brand page doc.`,
          recommendedAction: 'Stage additive Brand document with SEO & FAQs.',
          approvalCategory: 'bulk_product_update' as const,
          proposedBeforeState: {},
          proposedAfterState: {
            brandName: bp.brandName,
            slug: bp.slug,
            seoTitle: bp.seoTitle,
            seoDescription: bp.seoDescription,
            status: 'active',
          },
        })),
    ],
    translation_issues: governance.translationFindings.slice(0, 40).map((tf) => ({
      id: `rev_trans_${tf.productId}`,
      queue: 'translation_issues',
      entityType: 'product',
      entityId: tf.productId,
      label: tf.productName,
      sku: tf.sku,
      language: tf.declaredLanguage,
      severity: 'high',
      detail: `Declared "${tf.declaredLanguage.toUpperCase()}" vs Detected "${tf.detectedLanguage.toUpperCase()}" (${tf.issues.join(', ')})`,
      recommendedAction: tf.recommendation,
      approvalCategory: 'language_translation',
      proposedBeforeState: { language: tf.declaredLanguage },
      proposedAfterState: { language: tf.detectedLanguage },
    })),
    seo_issues: seoFindings.slice(0, 40).map((sf) => ({
      id: sf.id,
      queue: 'seo_issues',
      entityType: sf.surface === 'category' ? 'category' : sf.surface === 'brand' ? 'brand' : 'product',
      entityId: sf.entityId,
      label: sf.entityLabel,
      severity: sf.severity,
      detail: sf.detail,
      recommendedAction: sf.recommendedFix,
      approvalCategory: 'seo_metadata',
      proposedAfterState: sf.proposedAfterState,
    })),
    merchant_center_issues: merchantCorrections.slice(0, 40).map((mc) => ({
      id: `rev_mc_${mc.productId}`,
      queue: 'merchant_center_issues',
      entityType: 'product',
      entityId: mc.productId,
      label: mc.productName,
      sku: mc.sku,
      language: mc.language,
      severity: mc.failedChecks.includes('Valid Image URL') || mc.failedChecks.includes('Valid Price') ? 'critical' : 'high',
      detail: `Failed Merchant Center checks: ${mc.failedChecks.join(', ')}`,
      recommendedAction: 'Resolve required feed fields and re-export Merchant Center XML.',
    })),
    sync_issues: governance.liveSyncSurfaces
      .filter((s) => s.status !== 'synchronized')
      .map((s) => ({
        id: `rev_sync_${slugify(s.surface)}`,
        queue: 'sync_issues',
        entityType: 'sync',
        entityId: slugify(s.surface),
        label: s.surface,
        severity: s.status === 'attention' ? 'high' : 'low',
        detail: s.detail,
        recommendedAction: 'Trigger Force Live Synchronisation or publish missing Firestore collection records.',
      })),
  };

  // --------------------------------------------------------------------------
  // I. AI OPERATIONS TEAM (ALL 9 SPECIALIZED ROLES)
  // --------------------------------------------------------------------------
  const pendingApprovals = loadGovernedProposals().filter(
    (p) => p.status === 'pending_approval'
  ).length;
  const firstExpansion = productExpansionQueue[0];
  const firstBrandBp = brandBlueprints.find((b) => !b.isPublishedInFirestore) || brandBlueprints[0];
  const firstCatGap = categoryExpansionProposals[0];
  const firstSeo = seoFindings[0];
  const firstQuality = qualityFlagged[0];
  const firstTrans = governance.translationFindings[0];
  const firstMc = merchantCorrections[0];

  const aiOperationsTeam: AiOperationsRoleProfile[] = [
    {
      roleId: 'ai_catalogue_manager',
      roleTitle: 'AI Catalogue Manager',
      mandate: 'Continuously classifies new Firestore arrivals, completes attributes, and protects schema integrity.',
      status: productExpansionQueue.length > 20 ? 'escalation_required' : productExpansionQueue.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Live SKUs', value: totalProducts.toLocaleString() },
        { label: 'Expansion Queue', value: String(productExpansionQueue.length) },
        { label: 'Catalogue Score', value: `${governance.healthScores.catalogue}%` },
      ],
      tasks: [
        { title: 'Classify & assign newly arrived Firestore products', priority: 'high', count: productExpansionQueue.length },
        { title: 'Link missing 8-type product relationship graphs', priority: 'medium', count: governance.relationshipFindings.length },
      ],
      executiveReport: `${totalProducts.toLocaleString()} live SKUs monitored. ${productExpansionQueue.filter((x) => x.publishRecommendation === 'ready_to_publish').length} SKU(s) meet readiness thresholds for approval-gated publication.`,
      escalationRules: [
        'Escalate immediately to Admin if >10% of new arrivals lack valid pricing or image URLs.',
        'Never overwrite existing custom Firestore fields or delete SKUs without explicit approval.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Next Product Expansion Patch',
        changeCategory: 'category_reclassification',
        targetType: 'product',
        targetCollection: activeProductsCollection,
        targetId: firstExpansion?.productId || 'catalogue_batch',
        targetName: firstExpansion?.productName || 'Catalogue Expansion Batch',
        summary: firstExpansion
          ? `Classify "${firstExpansion.productName}" into "${firstExpansion.suggestedCategory}" and populate factual SEO metadata.`
          : 'Verify live catalogue readiness across active Firestore products.',
        beforeState: firstExpansion ? { categoryId: firstExpansion.currentCategory } : {},
        afterState: firstExpansion ? firstExpansion.proposedPatch : { verified: true },
      },
    },
    {
      roleId: 'ai_brand_manager',
      roleTitle: 'AI Brand Manager',
      mandate: 'Discovers live brands, provisions Brand Pages, directories, SEO metadata, FAQs, and filters.',
      status: brandBlueprints.some((b) => !b.isPublishedInFirestore) ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Published Brands', value: String(brands.length) },
        { label: 'Detected Brands', value: String(brandBuckets.size) },
        { label: 'Brand Score', value: `${governance.healthScores.brand}%` },
      ],
      tasks: [
        { title: 'Provision official Brand Store pages for detected brands', priority: 'high', count: brandBlueprints.filter((b) => !b.isPublishedInFirestore).length },
        { title: 'Resolve brand logos & SEO metadata gaps', priority: 'medium', count: governance.brandFindings.length },
      ],
      executiveReport: `Detected ${brandBuckets.size} distinct brands across live SKUs. ${brandBlueprints.filter((b) => !b.isPublishedInFirestore).length} brand page blueprint(s) with FAQs & filters are ready for approval.`,
      escalationRules: [
        'Escalate duplicate brand naming collisions to Admin before merging brand slugs.',
        'Require verified brand authorization documents during partner onboarding.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Brand Store Page Creation',
        changeCategory: 'bulk_product_update',
        targetType: 'brand',
        targetCollection: 'brands',
        targetId: firstBrandBp?.slug || 'brand_directory',
        targetName: firstBrandBp?.brandName || 'Brand Directory',
        summary: firstBrandBp
          ? `Create additive Brand document for "${firstBrandBp.brandName}" covering ${firstBrandBp.liveProductCount} live products.`
          : 'Maintain active brand store directory metadata.',
        beforeState: {},
        afterState: firstBrandBp
          ? {
              brandName: firstBrandBp.brandName,
              slug: firstBrandBp.slug,
              seoTitle: firstBrandBp.seoTitle,
              seoDescription: firstBrandBp.seoDescription,
              status: 'active',
            }
          : { verified: true },
      },
    },
    {
      roleId: 'ai_category_manager',
      roleTitle: 'AI Category Manager',
      mandate: 'Detects category, navigation, and filter gaps while enforcing strict zero-deletion category protection.',
      status: categories.length === 0 ? 'escalation_required' : categoryExpansionProposals.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Active Categories', value: String(categories.length) },
        { label: 'Gap Proposals', value: String(categoryExpansionProposals.length) },
        { label: 'Category Score', value: `${governance.healthScores.category}%` },
      ],
      tasks: [
        { title: 'Approve demand-driven categories & subcategories', priority: 'high', count: categoryExpansionProposals.length },
        { title: 'Resolve overloaded or unbalanced category nodes', priority: 'medium', count: governance.categoryFindings.length },
      ],
      executiveReport: `${categoryExpansionProposals.length} demand-backed category/navigation expansion recommendation(s) generated from live product titles and customer search queries.`,
      escalationRules: [
        'Strictly prohibited from auto-deleting any category node.',
        'All structural tree changes require Admin approval + 301 redirect verification.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Demand Category Proposal',
        changeCategory: 'category_reclassification',
        targetType: 'category',
        targetCollection: 'categories',
        targetId: firstCatGap?.suggestedSlug || 'category_tree',
        targetName: firstCatGap?.suggestedName || 'Master Category Tree',
        summary: firstCatGap
          ? firstCatGap.rationale
          : 'Maintain balanced 4-level category taxonomy.',
        beforeState: {},
        afterState: firstCatGap
          ? { categoryName: firstCatGap.suggestedName, slug: firstCatGap.suggestedSlug, status: 'active' }
          : { verified: true },
      },
    },
    {
      roleId: 'ai_seo_manager',
      roleTitle: 'AI SEO Manager',
      mandate: 'Protects rankings across Products, Categories, Brands, Guides & FAQs with redirect-backed slug hygiene.',
      status: seoFindings.length > 30 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'SEO Score', value: `${governance.healthScores.seo}%` },
        { label: 'SEO Flags', value: String(seoFindings.length) },
        { label: 'Active Redirects', value: String(governance.scaleContext.activeRedirects) },
      ],
      tasks: [
        { title: 'Fill missing canonical SEO titles & descriptions', priority: 'high', count: seoFindings.filter((f) => f.issueKind === 'missing_metadata').length },
        { title: 'Deduplicate competing product SEO titles', priority: 'medium', count: seoFindings.filter((f) => f.issueKind === 'duplicate_content').length },
      ],
      executiveReport: `${seoFindings.length} SEO improvement item(s) queued across live products and pages without disrupting any existing indexed URLs.`,
      escalationRules: [
        'Block any slug mutation unless an automatic 301 redirect rule is staged simultaneously.',
        'Escalate hreflang / language mismatches before Googlebot re-crawl.',
      ],
      approvalWorkflowAction: {
        label: 'Stage SEO Metadata Patch',
        changeCategory: 'seo_metadata',
        targetType: firstSeo?.surface === 'category' ? 'category' : firstSeo?.surface === 'brand' ? 'brand' : 'product',
        targetCollection: firstSeo?.surface === 'category' ? 'categories' : firstSeo?.surface === 'brand' ? 'brands' : activeProductsCollection,
        targetId: firstSeo?.entityId || 'seo_batch',
        targetName: firstSeo?.entityLabel || 'SEO Metadata Audit',
        summary: firstSeo ? `${firstSeo.detail} ${firstSeo.recommendedFix}` : 'All SEO metadata verified.',
        beforeState: { seoTitle: '' },
        afterState: firstSeo?.proposedAfterState || { verified: true },
      },
    },
    {
      roleId: 'ai_quality_auditor',
      roleTitle: 'AI Quality Auditor',
      mandate: 'Enforces all 11 mandatory product quality standards (images, specs, warranty, highlights, dropdowns).',
      status: qualityFlagged.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: '11-Point Pass Rate', value: `${pct(fullyCompliant11Count)}%` },
        { label: 'Flagged SKUs', value: String(qualityFlagged.length) },
        { label: 'Image Health', value: `${governance.healthScores.image}%` },
      ],
      tasks: [
        { title: 'Resolve products failing 11-point quality gate', priority: 'high', count: qualityFlagged.length },
        { title: 'Recover missing or broken product images', priority: 'critical', count: governance.storageSummary.productsMissingImages },
      ],
      executiveReport: `${fullyCompliant11Count} of ${totalProducts} products pass all 11 mandatory quality standards. ${qualityFlagged.length} SKU(s) are routed to the Admin Review Centre.`,
      escalationRules: [
        'Never invent technical specifications, dimensions, certifications, or warranty periods.',
        'Escalate any SKU missing primary Firebase image to Critical Storage Recovery queue.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Quality Description Restructuring',
        changeCategory: 'description_enhancement',
        targetType: 'product',
        targetCollection: activeProductsCollection,
        targetId: firstQuality?.productId || 'quality_batch',
        targetName: firstQuality?.productName || 'Product Quality Gate',
        summary: firstQuality
          ? `Address missing quality blocks (${firstQuality.missingCriteria.slice(0, 3).join(', ')}) factually.`
          : 'All audited products meet 11-point standards.',
        beforeState: { missingCriteria: firstQuality?.missingCriteria || [] },
        afterState: { qualityReviewStaged: true },
      },
    },
    {
      roleId: 'ai_customer_analyst',
      roleTitle: 'AI Customer Analyst',
      mandate: 'Tracks views, searches, wishlists, compares, carts, orders, returns & repeat purchase signals.',
      status: zeroSearches.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Tracked Views', value: String(totalViews) },
        { label: 'Searches', value: String(totalSearches) },
        { label: 'Wishlist / Compare', value: `${customerSignals.wishlistEvents} / ${customerSignals.compareEvents}` },
      ],
      tasks: [
        { title: 'Convert zero-result searches into collections/synonyms', priority: 'high', count: zeroSearches.length },
        { title: 'Review abandoned cart recovery & repeat buyer funnels', priority: 'medium', count: telemetry.abandonedCarts.length },
      ],
      executiveReport: `Monitoring ${orders.length} live orders (${repeatCustomersCount} repeat buyers), ${totalSearches} searches, and ${customerSignals.wishlistEvents + customerSignals.compareEvents} wishlist/compare intent actions.`,
      escalationRules: [
        'Escalate checkout failure spikes or return rates exceeding 8% directly to Marketplace Director.',
        'Protect all customer PII; aggregate analytics never expose private customer records.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Search-Gap Collection',
        changeCategory: 'seo_metadata',
        targetType: 'category',
        targetCollection: 'categories',
        targetId: zeroSearches[0] ? slugify(zeroSearches[0].query) : 'customer_discovery',
        targetName: zeroSearches[0]?.query || 'Customer Discovery Collection',
        summary: zeroSearches[0]
          ? `Create discovery landing collection for zero-result search "${zeroSearches[0].query}".`
          : 'Sync customer intent signals to homepage merchandising sections.',
        beforeState: {},
        afterState: { discoveryCollection: zeroSearches[0]?.query || 'trending-picks' },
      },
    },
    {
      roleId: 'ai_translation_auditor',
      roleTitle: 'AI Translation Auditor',
      mandate: 'Enforces strict 11-language isolation (EN, DE, ES, FR, IT, NL, PT, PL, SV, NO, RO) with zero contamination.',
      status: governance.translationFindings.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Languages Supported', value: '11' },
        { label: 'Isolation Score', value: `${governance.healthScores.translation}%` },
        { label: 'Contamination Flags', value: String(governance.translationFindings.length) },
      ],
      tasks: [
        { title: 'Reassign mismatched language records safely', priority: 'high', count: governance.translationFindings.length },
        { title: 'Expand product coverage across inactive EU locales', priority: 'low', count: multilingualOperations.filter((m) => m.productCount === 0).length },
      ],
      executiveReport: `${multilingualOperations.filter((m) => m.productCount > 0).length} of 11 European storefronts currently hold live products with ${governance.translationFindings.length} language mismatch flag(s).`,
      escalationRules: [
        'Never merge separate language records or overwrite human translations automatically.',
        'Escalate cross-language contamination affecting >25 products to Admin immediately.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Language Isolation Alignment',
        changeCategory: 'language_translation',
        targetType: 'product',
        targetCollection: activeProductsCollection,
        targetId: firstTrans?.productId || 'lang_isolation',
        targetName: firstTrans?.productName || 'Multilingual Isolation',
        summary: firstTrans
          ? `Align declared language "${firstTrans.declaredLanguage}" to detected "${firstTrans.detectedLanguage}".`
          : 'All 11 language storefronts verified isolated.',
        beforeState: firstTrans ? { language: firstTrans.declaredLanguage } : {},
        afterState: firstTrans ? { language: firstTrans.detectedLanguage } : { isolated: true },
      },
    },
    {
      roleId: 'ai_merchant_center_auditor',
      roleTitle: 'AI Merchant Center Auditor',
      mandate: 'Continuously validates Products, Images, Prices, Availability, Brands, Descriptions & 11 Language Feeds.',
      status: merchantCorrections.length > 0 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Feed Readiness', value: `${merchantCenter.overallReadinessPercent}%` },
        { label: 'Approved SKUs', value: String(totalProducts - merchantCorrections.length) },
        { label: 'Correction Queue', value: String(merchantCorrections.length) },
      ],
      tasks: [
        { title: 'Correct rejected Merchant Center SKU feed attributes', priority: 'high', count: merchantCorrections.length },
        { title: 'Validate localized XML feeds across active languages', priority: 'medium', count: merchantCenter.languageFeeds.filter((f) => f.totalProducts > 0).length },
      ],
      executiveReport: `Merchant Center readiness stands at ${merchantCenter.overallReadinessPercent}%. ${merchantCorrections.length} SKU(s) require feed corrections before Google Shopping submission.`,
      escalationRules: [
        'Block products with missing price, missing image, or invalid availability from XML feed export.',
        'Escalate feed disapproval risk exceeding 15% of active SKUs.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Feed Readiness Fix',
        changeCategory: 'seo_metadata',
        targetType: 'product',
        targetCollection: activeProductsCollection,
        targetId: firstMc?.productId || 'merchant_feed',
        targetName: firstMc?.productName || 'Merchant Center Feed',
        summary: firstMc
          ? `Resolve feed blockers (${firstMc.failedChecks.join(', ')}) for "${firstMc.productName}".`
          : 'Merchant Center XML feed is healthy across active languages.',
        beforeState: { failedChecks: firstMc?.failedChecks || [] },
        afterState: { merchantFeedAuditPrepared: true },
      },
    },
    {
      roleId: 'ai_marketplace_director',
      roleTitle: 'AI Marketplace Director',
      mandate: 'Orchestrates all 8 AI specialist managers, executive growth KPIs, live Firestore sync, and rollback safety.',
      status: pendingApprovals > 0 || governance.healthScores.overall < 75 ? 'active_queue' : 'optimal',
      metrics: [
        { label: 'Composite Health', value: `${governance.healthScores.overall}%` },
        { label: 'Pending Approvals', value: String(pendingApprovals) },
        { label: 'Sync Cycles', value: String(syncEventCount) },
      ],
      tasks: [
        { title: 'Review & approve pending governed database proposals', priority: 'high', count: pendingApprovals },
        { title: 'Coordinate live Firestore synchronisation across all 9 surfaces', priority: 'medium', count: reviewCentre.sync_issues.length },
      ],
      executiveReport: `The marketplace operating system composite health is ${governance.healthScores.overall}%. Zero destructive mutations executed; all high-impact changes remain approval-gated and reversible.`,
      escalationRules: [
        'Halt any batch mutation if rollback snapshot verification fails.',
        'Require Super Admin sign-off for any deletion, pricing change, or structural taxonomy migration.',
      ],
      approvalWorkflowAction: {
        label: 'Stage Executive Ecosystem Sync Checkpoint',
        changeCategory: 'bulk_product_update',
        targetType: 'product',
        targetCollection: activeProductsCollection,
        targetId: 'ecosystem_checkpoint',
        targetName: 'Marketplace Ecosystem Governance Checkpoint',
        summary: `Record governed executive health checkpoint (${governance.healthScores.overall}% composite score, ${totalProducts} live products).`,
        beforeState: { compositeHealth: governance.healthScores.overall },
        afterState: { checkpointVerifiedAt: new Date().toISOString(), nonDestructive: true },
      },
    },
  ];

  // --------------------------------------------------------------------------
  // J. ASSEMBLE 13-KPI EXECUTIVE GROWTH COMMAND CENTRE SNAPSHOT
  // --------------------------------------------------------------------------
  const totalTrafficSessions = Object.values(telemetry.trafficSources).reduce(
    (sum, s) => sum + s.sessions,
    0
  );
  const topTrafficSource =
    Object.values(telemetry.trafficSources).sort((a, b) => b.sessions - a.sessions)[0]?.source ||
    'Direct / Organic';
  const activeLangSessions = Object.values(telemetry.languageSessions).reduce((s, n) => s + n, 0);
  const abandonedValueEur = telemetry.abandonedCarts.reduce((s, c) => s + c.valueEur, 0);

  const kpis: GrowthCommandKpis = {
    productGrowth: {
      totalProducts,
      activeProducts: activeProductsCount,
      readyToPublishCount: productExpansionQueue.filter(
        (p) => p.publishRecommendation === 'ready_to_publish'
      ).length,
      needsReviewCount: productExpansionQueue.length,
    },
    categoryGrowth: {
      totalCategories: categories.length,
      activeCategories: categories.filter((c) => c.status === 'active').length,
      gapRecommendationsCount: categoryExpansionProposals.length,
    },
    brandGrowth: {
      publishedBrands: brands.length,
      discoveredProductBrands: brandBuckets.size,
      brandsAwaitingPages: brandBlueprints.filter((b) => !b.isPublishedInFirestore).length,
    },
    languageCoverage: {
      supportedLanguagesCount: 11,
      activeLanguagesCount: multilingualOperations.filter((m) => m.productCount > 0).length,
      isolationScorePercent: governance.healthScores.translation,
    },
    revenue: {
      totalRevenueEur,
      orderCount: orders.length,
      averageOrderValueEur: orders.length > 0 ? totalRevenueEur / orders.length : 0,
    },
    traffic: {
      totalSessions: totalTrafficSessions || activeLangSessions,
      topSource: topTrafficSource,
      activeLanguageSessions: activeLangSessions,
    },
    searchBehaviour: {
      totalSearches,
      uniqueQueries: searchEntries.length,
      zeroResultQueries: zeroSearches.length,
      searchCtrPercent:
        totalSearches > 0 ? Math.min(100, Math.round((totalSearchClicks / totalSearches) * 100)) : 0,
    },
    cartActivity: {
      totalAddToCarts,
      abandonedCartCount: telemetry.abandonedCarts.length,
      abandonedValueEur,
    },
    customerBehaviour: {
      totalProductViews: totalViews,
      wishlistAdds: customerSignals.wishlistEvents,
      compareActions: customerSignals.compareEvents,
      repeatCustomersCount,
      returnRatePercent: orders.length > 0 ? Math.round((returnedOrders / orders.length) * 100) : 0,
    },
    inventoryHealth: {
      inStockPercent: pct(inStockCount),
      lowStockCount,
      outOfStockCount,
    },
    merchantCenterHealth: {
      overallScore: governance.healthScores.merchantCenter,
      approvedProductsCount: Math.max(0, totalProducts - merchantCorrections.length),
      correctionNeededCount: merchantCorrections.length,
    },
    seoHealth: {
      overallScore: governance.healthScores.seo,
      issuesDetected: seoFindings.length,
    },
    catalogueHealth: {
      overallScore: governance.healthScores.catalogue,
      elevenPointPassRatePercent: pct(fullyCompliant11Count),
    },
  };

  void suppliers;
  void reviews;

  return {
    generatedAt: new Date().toISOString(),
    governance,
    kpis,
    productExpansionQueue,
    categoryExpansionProposals,
    brandBlueprints,
    contentLibrary,
    customerIntelligence,
    relationshipEngine,
    multilingualOperations,
    seoFindings,
    merchantCenter,
    qualityEnforcement: {
      totalAudited: totalProducts,
      fullyCompliantCount: fullyCompliant11Count,
      reviewQueueCount: qualityFlagged.length,
      criteriaPassCounts: criteriaLabels.map((criterion) => {
        const passed = criteriaPassMap.get(criterion) || 0;
        return { criterion, passed, failed: Math.max(0, totalProducts - passed) };
      }),
      flaggedProducts: qualityFlagged,
    },
    aiOperationsTeam,
    reviewCentre,
  };
}
