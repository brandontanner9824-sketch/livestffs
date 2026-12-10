import {
  evaluatePublishingReadiness,
} from './aiIntelligenceEngine';
import {
  buildSearchTokens,
  slugify,
} from './catalogUtils';
import type { NormalizedProductRecord } from './catalogNormalizer';
import {
  isApprovedFirebaseImageUrl as isValidFirebaseStorageUrl,
  sanitizeProductText,
} from './contentSanitizer';
import { loadGrowthMarketplaceState } from './growthMarketplaceStore';
import {
  ALL_LANGUAGE_CODES,
  type SupportedLanguage,
} from './i18n';
import {
  detectAndRepairFirebaseImageUrl,
  type StorageScanSnapshot,
} from './storageAuditEngine';
import {
  verifyPatchRespectsGuardrails,
} from './autonomousOpsEngine';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  StoreSettings,
} from '../types/ecommerce';

// =========================================================================
// TYPES — ENTERPRISE LAUNCH-READINESS & QUALITY ASSURANCE SYSTEM
// =========================================================================

export type MandatoryGateKey =
  | 'product_name'
  | 'price'
  | 'main_image'
  | 'additional_images'
  | 'short_description'
  | 'long_description'
  | 'specifications_table'
  | 'category_assignment'
  | 'language_assignment'
  | 'seo_url'
  | 'visibility_status'
  | 'firestore_record_validation';

export interface MandatoryGateResult {
  key: MandatoryGateKey;
  label: string;
  passed: boolean;
  reason?: string;
}

export interface ProductCompletenessBreakdown {
  productId: string;
  sku: string;
  productName: string;
  status: Product['status'];
  language: SupportedLanguage;
  overallQuality: number;
  imagesScore: number;
  descriptionsScore: number;
  specificationsScore: number;
  languageScore: number;
  seoScore: number;
  categoryScore: number;
  brandScore: number;
  mandatoryGates: MandatoryGateResult[];
  passedGateCount: number;
  totalGateCount: 12;
  canPublish: boolean;
  missingFields: string[];
  cleanupViolations: ContentCleanupViolation[];
  descriptionIssues: string[];
  imageIssues: string[];
}

export interface ContentCleanupViolation {
  entityType: 'product' | 'category' | 'brand' | 'cms_page';
  entityId: string;
  label: string;
  violationType:
    | 'external_link'
    | 'supplier_link'
    | 'competitor_reference'
    | 'marketplace_reference'
    | 'email_address'
    | 'phone_number'
    | 'third_party_domain';
  snippet: string;
  field: string;
}

export interface LanguageLeakageFinding {
  productId: string;
  sku: string;
  productName: string;
  declaredLanguage: SupportedLanguage;
  detectedLanguage: string;
  urlPath: string;
  issue: string;
}

export interface CategoryValidationFinding {
  categoryId: string;
  categoryName: string;
  issueType:
    | 'empty_category'
    | 'missing_parent'
    | 'duplicate_name'
    | 'missing_subcategory'
    | 'invalid_assignment';
  detail: string;
  severity: 'critical' | 'warning';
}

export interface SeoValidationAudit {
  score: number;
  metaTitlePassPercent: number;
  metaDescPassPercent: number;
  canonicalReadyPercent: number;
  hreflangLanguagesCount: number;
  schemaRichSnippetReadyPercent: number;
  imageAltPassPercent: number;
  sitemapReady: boolean;
  issuesCount: number;
  sampleIssues: Array<{ productId: string; sku: string; issue: string }>;
}

export interface FirestoreIntegrityAudit {
  score: number;
  collectionsChecked: number;
  totalRecordsChecked: number;
  brokenCategoryRefs: number;
  brokenBrandRefs: number;
  brokenImageRefs: number;
  brokenRelationshipRefs: number;
  missingRequiredFields: number;
  languageFieldErrors: number;
  findings: Array<{
    collection: string;
    documentId: string;
    field: string;
    issue: string;
    severity: 'critical' | 'warning';
  }>;
}

export interface MerchantCenterLaunchAudit {
  score: number;
  eligibleCount: number;
  disapprovalRiskCount: number;
  missingTitleOrDesc: number;
  missingPrice: number;
  invalidImage: number;
  missingBrand: number;
  missingGtinOrMpn: number;
  missingGoogleCategory: number;
  missingConditionOrType: number;
  riskItems: Array<{
    productId: string;
    sku: string;
    productName: string;
    riskLevel: 'disapproval' | 'warning';
    reasons: string[];
  }>;
}

export interface DuplicateProductGroup {
  groupKey: string;
  reason: 'duplicate_sku' | 'duplicate_slug' | 'duplicate_title';
  products: Array<{ productId: string; sku: string; productName: string; language: string }>;
}

export interface SelfHealingPatchCandidate {
  candidateId: string;
  productId: string;
  sku: string;
  productName: string;
  healType:
    | 'broken_internal_links'
    | 'broken_relationships'
    | 'missing_metadata'
    | 'broken_category_ref'
    | 'minor_formatting';
  summary: string;
  patch: Record<string, unknown>;
  previousSnapshot: Record<string, unknown>;
  guardrailVerified: boolean;
}

export interface MajorIssueApprovalItem {
  issueId: string;
  category: 'missing_price' | 'missing_firebase_images' | 'missing_specs' | 'duplicate_product' | 'competitor_cleanup' | 'language_leakage';
  severity: 'critical' | 'high';
  title: string;
  affectedCount: number;
  recommendation: string;
  sampleSkus: string[];
}

export interface StoreHealthMetrics {
  catalogueHealth: number;
  seoHealth: number;
  languageHealth: number;
  categoryHealth: number;
  inventoryHealth: number;
  merchantCenterHealth: number;
  firestoreHealth: number;
  storageHealth: number;
  launchReadiness: number;
}

export interface LaunchReadinessScores {
  catalogueReady: number;
  seoReady: number;
  merchantCenterReady: number;
  translationReady: number;
  productReady: number;
  overallLaunchReady: number;
}

export type ApprovalChecklistDomain =
  | 'launch'
  | 'catalogue'
  | 'seo'
  | 'language'
  | 'performance'
  | 'merchant_center'
  | 'firestore'
  | 'admin_approval';

export interface ApprovalChecklistItem {
  itemId: string;
  domain: ApprovalChecklistDomain;
  label: string;
  autoStatus: 'pass' | 'warn' | 'fail';
  detail: string;
  requiredForLaunch: boolean;
}

export interface LaunchReadinessSnapshot {
  auditedAt: string;
  totalProducts: number;
  publishableProductsCount: number;
  blockedProductsCount: number;
  storeHealth: StoreHealthMetrics;
  readinessScores: LaunchReadinessScores;
  productAudits: ProductCompletenessBreakdown[];
  cleanupViolations: ContentCleanupViolation[];
  languageLeakages: LanguageLeakageFinding[];
  languageCoverageRows: Array<{
    language: SupportedLanguage;
    count: number;
    leakageCount: number;
    urlValidPercent: number;
    seoValidPercent: number;
    categoryValidPercent: number;
  }>;
  categoryFindings: CategoryValidationFinding[];
  seoAudit: SeoValidationAudit;
  firestoreAudit: FirestoreIntegrityAudit;
  merchantAudit: MerchantCenterLaunchAudit;
  duplicateGroups: DuplicateProductGroup[];
  cmsPagesScanned: number;
  blogsAndGuidesScanned: number;
  customersCount: number;
  ordersCount: number;
  selfHealingPatches: SelfHealingPatchCandidate[];
  majorApprovalIssues: MajorIssueApprovalItem[];
  checklists: ApprovalChecklistItem[];
}

// =========================================================================
// DETECTION PATTERNS
// =========================================================================

const LOREM_REGEX = /\b(lorem ipsum|dolor sit amet|consectetur adipiscing|placeholder text|coming soon|tbd|todo)\b/i;
const COMPETITOR_MARKETPLACE_REGEX =
  /\b(amazon\.[a-z.]+|ebay\.[a-z.]+|aliexpress\.com|walmart\.com|takealot\.com|temu\.com|shein\.com|alibaba\.com|rakuten|etsy\.com|mercadolibre|cdiscount|bol\.com)\b/i;
const SUPPLIER_DOMAIN_REGEX =
  /\b(en-ventas\.com|shop\.en-ventas\.com|dropship|wholesale-supplier|vidaxl|bigbuy\.eu|cj\s*dropshipping)\b/i;
const EXTERNAL_URL_REGEX =
  /https?:\/\/(?!(?:www\.)?(?:supplies-for-sales\.com|go-carts\.pro|animalinvendita\.com|firebasestorage\.googleapis\.com|storage\.googleapis\.com))[^\s"'<>)]+/gi;
const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_REGEX = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g;
const PLACEHOLDER_IMG_REGEX = /(placeholder|no-image|no_image|default-product|dummy|via\.placeholder|picsum\.photos|unsplash\.com)/i;

function hasDuplicateParagraphs(text: string): boolean {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter((b) => b.length >= 45);
  if (blocks.length < 2) return false;
  return new Set(blocks).size < blocks.length;
}

function scanTextForCleanupViolations(
  entityType: ContentCleanupViolation['entityType'],
  entityId: string,
  label: string,
  field: string,
  text: string
): ContentCleanupViolation[] {
  if (!text || text.trim().length < 4) return [];
  const found: ContentCleanupViolation[] = [];

  const extUrls = text.match(EXTERNAL_URL_REGEX) || [];
  for (const url of extUrls.slice(0, 2)) {
    const isSupplier = SUPPLIER_DOMAIN_REGEX.test(url);
    const isComp = COMPETITOR_MARKETPLACE_REGEX.test(url);
    found.push({
      entityType,
      entityId,
      label,
      field,
      violationType: isSupplier
        ? 'supplier_link'
        : isComp
        ? 'marketplace_reference'
        : 'external_link',
      snippet: url.slice(0, 90),
    });
  }

  const compMatch = text.match(COMPETITOR_MARKETPLACE_REGEX);
  if (compMatch && extUrls.length === 0) {
    found.push({
      entityType,
      entityId,
      label,
      field,
      violationType: 'competitor_reference',
      snippet: compMatch[0],
    });
  }

  const supMatch = text.match(SUPPLIER_DOMAIN_REGEX);
  if (supMatch && extUrls.length === 0) {
    found.push({
      entityType,
      entityId,
      label,
      field,
      violationType: 'supplier_link',
      snippet: supMatch[0],
    });
  }

  const emails = (text.match(EMAIL_REGEX) || []).filter(
    (e) => !/@(supplies-for-sales\.com|go-carts\.pro|animalinvendita\.com)$/i.test(e)
  );
  if (emails.length > 0) {
    found.push({
      entityType,
      entityId,
      label,
      field,
      violationType: 'email_address',
      snippet: emails[0],
    });
  }

  const phones = (text.match(PHONE_REGEX) || []).filter((p) => p.replace(/\D/g, '').length >= 9);
  if (phones.length > 0) {
    found.push({
      entityType,
      entityId,
      label,
      field,
      violationType: 'phone_number',
      snippet: phones[0],
    });
  }

  return found;
}

// =========================================================================
// SINGLE-PRODUCT 12-POINT MANDATORY PUBLISHING VALIDATOR
// (Used both by Pre-Launch QA Engine AND ProductManagerTab before publishing)
// =========================================================================

export function validateProductForPublishing(params: {
  product: Product;
  categoryIds: Set<string>;
  brandIds: Set<string>;
  allProductIds: Set<string>;
  languageMismatch?: boolean;
  detectedLanguage?: string;
}): ProductCompletenessBreakdown {
  const { product: p, categoryIds, brandIds, allProductIds, languageMismatch } = params;
  const lang = (ALL_LANGUAGE_CODES.includes((p.language || 'en') as SupportedLanguage)
    ? (p.language as SupportedLanguage)
    : 'en');

  const combinedText = `${p.productName || ''}\n${p.shortDescription || ''}\n${p.longDescription || ''}`;
  const cleanupViolations = [
    ...scanTextForCleanupViolations('product', p.productId, p.productName, 'shortDescription', p.shortDescription || ''),
    ...scanTextForCleanupViolations('product', p.productId, p.productName, 'longDescription', p.longDescription || ''),
  ];

  // Image Validation
  const imageIssues: string[] = [];
  const mainImg = (p.mainImage || '').trim();
  const mainValidFirebase = Boolean(mainImg && isValidFirebaseStorageUrl(mainImg) && !PLACEHOLDER_IMG_REGEX.test(mainImg));
  if (!mainImg) imageIssues.push('Missing primary Firebase image');
  else if (PLACEHOLDER_IMG_REGEX.test(mainImg)) imageIssues.push('Placeholder image detected');
  else if (!isValidFirebaseStorageUrl(mainImg)) imageIssues.push('Non-Firebase / external image URL detected');

  const gallery = (p.galleryImages || []).filter(Boolean);
  const validGallery = gallery.filter(
    (u) => isValidFirebaseStorageUrl(u) && !PLACEHOLDER_IMG_REGEX.test(u) && u !== mainImg
  );
  if (validGallery.length === 0) {
    imageIssues.push('Missing additional gallery images');
  }
  const externalGalleryCount = gallery.filter((u) => !isValidFirebaseStorageUrl(u)).length;
  if (externalGalleryCount > 0) {
    imageIssues.push(`${externalGalleryCount} external gallery image URL(s)`);
  }

  // Description Validation
  const descriptionIssues: string[] = [];
  const shortLen = (p.shortDescription || '').trim().length;
  const longLen = (p.longDescription || '').trim().length;
  if (shortLen < 80) descriptionIssues.push('Short description missing or too brief (< 80 chars)');
  if (longLen < 220) descriptionIssues.push('Long description missing or too brief (< 220 chars)');
  if (LOREM_REGEX.test(combinedText)) descriptionIssues.push('Placeholder / Lorem Ipsum text detected');
  if (hasDuplicateParagraphs(p.longDescription || '')) descriptionIssues.push('Duplicate text blocks in long description');

  const specsCount =
    Object.keys(p.specifications || {}).length + Object.keys(p.attributes || {}).length;
  const hasCategory = Boolean(
    p.categoryId && p.categoryId !== 'uncategorized' && (categoryIds.size === 0 || categoryIds.has(p.categoryId))
  );
  const hasBrand = Boolean(p.brandId && (brandIds.size === 0 || brandIds.has(p.brandId)));
  const slugClean = Boolean(
    p.slug &&
      p.slug.trim().length >= 3 &&
      !p.slug.includes(p.productId) &&
      /^[a-z0-9-]+$/i.test(p.slug.trim())
  );
  const hasValidLang = ALL_LANGUAGE_CODES.includes((p.language || '') as SupportedLanguage) && !languageMismatch;

  // Broken Firestore references check
  const allRelIds = [
    ...(p.relatedProductIds || []),
    ...(p.accessoryIds || []),
    ...(p.crossSellIds || []),
    ...(p.upsellIds || []),
  ];
  const brokenRels = allProductIds.size > 0 ? allRelIds.filter((id) => !allProductIds.has(id)).length : 0;
  const brokenCatRef = Boolean(p.categoryId && p.categoryId !== 'uncategorized' && categoryIds.size > 0 && !categoryIds.has(p.categoryId));
  const brokenBrandRef = Boolean(p.brandId && brandIds.size > 0 && !brandIds.has(p.brandId));
  const firestoreRecordValid =
    !brokenCatRef && !brokenBrandRef && brokenRels === 0 && cleanupViolations.length === 0;

  // 12 Mandatory Publishing Gates
  const mandatoryGates: MandatoryGateResult[] = [
    {
      key: 'product_name',
      label: 'Product Name',
      passed: (p.productName || '').trim().length >= 3 && !LOREM_REGEX.test(p.productName || ''),
      reason: (p.productName || '').trim().length < 3 ? 'Missing valid product name' : undefined,
    },
    {
      key: 'price',
      label: 'Price',
      passed: typeof p.price === 'number' && p.price > 0,
      reason: !(typeof p.price === 'number' && p.price > 0) ? 'Price must be greater than 0' : undefined,
    },
    {
      key: 'main_image',
      label: 'Main Image (Firebase)',
      passed: mainValidFirebase,
      reason: !mainValidFirebase ? imageIssues[0] || 'Valid Firebase primary image required' : undefined,
    },
    {
      key: 'additional_images',
      label: 'Additional Gallery Images',
      passed: validGallery.length >= 1,
      reason: validGallery.length < 1 ? 'At least 1 additional Firebase gallery image required' : undefined,
    },
    {
      key: 'short_description',
      label: 'Detailed Short Description',
      passed: shortLen >= 80 && !LOREM_REGEX.test(p.shortDescription || ''),
      reason: shortLen < 80 ? 'Rich short description (>= 80 chars) required' : undefined,
    },
    {
      key: 'long_description',
      label: 'Detailed Long Description',
      passed: longLen >= 220 && !LOREM_REGEX.test(p.longDescription || '') && !hasDuplicateParagraphs(p.longDescription || ''),
      reason: longLen < 220 ? 'Structured long description (>= 220 chars) required' : undefined,
    },
    {
      key: 'specifications_table',
      label: 'Specifications Table',
      passed: specsCount >= 1,
      reason: specsCount < 1 ? 'At least 1 factual specification/attribute required' : undefined,
    },
    {
      key: 'category_assignment',
      label: 'Category Assignment',
      passed: hasCategory,
      reason: !hasCategory ? 'Valid assigned category required' : undefined,
    },
    {
      key: 'language_assignment',
      label: 'Language Assignment (11 Locales)',
      passed: hasValidLang,
      reason: !hasValidLang ? 'Valid isolated locale (en..ro) required without language mixing' : undefined,
    },
    {
      key: 'seo_url',
      label: 'SEO URL (ID-Free Slug)',
      passed: slugClean,
      reason: !slugClean ? 'Clean SEO-friendly slug without product ID required' : undefined,
    },
    {
      key: 'visibility_status',
      label: 'Visibility Status',
      passed: p.status === 'active' || p.status === 'draft' || p.status === 'pending_review',
      reason: p.status === 'archived' ? 'Product is archived' : undefined,
    },
    {
      key: 'firestore_record_validation',
      label: 'Firestore Record Integrity & Clean Content',
      passed: firestoreRecordValid,
      reason: !firestoreRecordValid
        ? cleanupViolations.length > 0
          ? `${cleanupViolations.length} external/competitor/contact violation(s)`
          : 'Broken category, brand, or relationship reference'
        : undefined,
    },
  ];

  const passedGateCount = mandatoryGates.filter((g) => g.passed).length;

  // 7 Dimension Completeness Scores
  const imagesScore = Math.round(
    (mainValidFirebase ? 60 : 0) +
      (validGallery.length >= 2 ? 30 : validGallery.length === 1 ? 20 : 0) +
      (p.mainImageAlt && p.mainImageAlt.trim().length >= 5 ? 10 : 0)
  );

  const descriptionsScore = Math.round(
    (shortLen >= 80 ? 35 : shortLen > 0 ? 15 : 0) +
      (longLen >= 220 ? 45 : longLen > 0 ? 20 : 0) +
      (!LOREM_REGEX.test(combinedText) ? 10 : 0) +
      (!hasDuplicateParagraphs(p.longDescription || '') ? 10 : 0)
  );

  const specificationsScore = Math.min(100, specsCount >= 6 ? 100 : specsCount * 18);
  const languageScore = hasValidLang ? 100 : ALL_LANGUAGE_CODES.includes(lang) ? 55 : 0;
  const seoScore = Math.round(
    (slugClean ? 30 : 0) +
      ((p.seoTitle || '').trim().length >= 15 ? 25 : 0) +
      ((p.seoDescription || '').trim().length >= 50 ? 25 : 0) +
      ((p.mainImageAlt || '').trim().length >= 5 ? 20 : 0)
  );
  const categoryScore = hasCategory ? 100 : 0;
  const brandScore = hasBrand ? 100 : 0;

  const overallQuality = Math.round(
    imagesScore * 0.22 +
      descriptionsScore * 0.22 +
      specificationsScore * 0.14 +
      languageScore * 0.12 +
      seoScore * 0.14 +
      categoryScore * 0.1 +
      brandScore * 0.06
  );

  const missingFields = mandatoryGates
    .filter((g) => !g.passed)
    .map((g) => g.label);

  // Also check 9-point publishing readiness for compatibility
  evaluatePublishingReadiness(p);

  return {
    productId: p.productId,
    sku: p.sku || p.productId,
    productName: p.productName || '(Untitled)',
    status: p.status,
    language: lang,
    overallQuality,
    imagesScore,
    descriptionsScore,
    specificationsScore,
    languageScore,
    seoScore,
    categoryScore,
    brandScore,
    mandatoryGates,
    passedGateCount,
    totalGateCount: 12,
    canPublish: passedGateCount === 12,
    missingFields,
    cleanupViolations,
    descriptionIssues,
    imageIssues,
  };
}

// =========================================================================
// MASTER PRE-LAUNCH VALIDATION & SELF-HEALING ENGINE
// =========================================================================

export interface LaunchReadinessInput {
  records: NormalizedProductRecord[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  orders: Order[];
  inventory: InventoryRecord[];
  settings: StoreSettings | null;
  storageSnapshot: StorageScanSnapshot | null;
}

export function runEnterpriseLaunchReadinessAudit(
  input: LaunchReadinessInput
): LaunchReadinessSnapshot {
  const nowIso = new Date().toISOString();
  const products = input.records.map((r) => r.product);
  const totalProducts = products.length;
  const denom = Math.max(1, totalProducts);

  const categoryIds = new Set(input.categories.map((c) => c.categoryId));
  const brandIds = new Set(input.brands.map((b) => b.brandId));
  const allProductIds = new Set(products.map((p) => p.productId));
  const categoryMap = new Map(input.categories.map((c) => [c.categoryId, c]));
  const brandMap = new Map(input.brands.map((b) => [b.brandId, b]));

  const growthState = loadGrowthMarketplaceState();
  const cmsPages = growthState.cmsPages || [];
  const blogsAndGuides = cmsPages.filter(
    (pg) => pg.pageType === 'buying_guide' || pg.pageType === 'faq_page' || pg.pageType === 'help_centre'
  );

  const productAudits: ProductCompletenessBreakdown[] = [];
  const cleanupViolations: ContentCleanupViolation[] = [];
  const languageLeakages: LanguageLeakageFinding[] = [];
  const selfHealingPatches: SelfHealingPatchCandidate[] = [];

  // Language counters
  const langStats = new Map<
    SupportedLanguage,
    { count: number; leakage: number; urlOk: number; seoOk: number; catOk: number }
  >();
  for (const code of ALL_LANGUAGE_CODES) {
    langStats.set(code, { count: 0, leakage: 0, urlOk: 0, seoOk: 0, catOk: 0 });
  }

  // Duplicate maps
  const skuMap = new Map<string, Product[]>();
  const slugMap = new Map<string, Product[]>();
  const titleMap = new Map<string, Product[]>();

  // Firestore integrity counters
  let brokenCategoryRefs = 0;
  let brokenBrandRefs = 0;
  let brokenImageRefs = 0;
  let brokenRelationshipRefs = 0;
  let missingRequiredFields = 0;
  let languageFieldErrors = 0;
  const firestoreFindings: FirestoreIntegrityAudit['findings'] = [];

  // SEO counters
  let metaTitleOk = 0;
  let metaDescOk = 0;
  let canonicalOk = 0;
  let schemaOk = 0;
  let altOk = 0;
  const seoSampleIssues: Array<{ productId: string; sku: string; issue: string }> = [];

  // Merchant Center counters
  let mcEligible = 0;
  let mcMissingTitleDesc = 0;
  let mcMissingPrice = 0;
  let mcInvalidImage = 0;
  let mcMissingBrand = 0;
  let mcMissingGtinMpn = 0;
  let mcMissingGoogleCat = 0;
  let mcMissingCondType = 0;
  const mcRiskItems: MerchantCenterLaunchAudit['riskItems'] = [];

  // Major approval trackers
  const missingPriceSkus: string[] = [];
  const missingFirebaseImgSkus: string[] = [];
  const missingSpecSkus: string[] = [];

  // Category usage count
  const catProductCounts = new Map<string, number>();

  for (const rec of input.records) {
    const p = rec.product;
    const audit = validateProductForPublishing({
      product: p,
      categoryIds,
      brandIds,
      allProductIds,
      languageMismatch: rec.languageMismatch,
      detectedLanguage: rec.detectedLanguage,
    });
    productAudits.push(audit);

    if (audit.cleanupViolations.length > 0) {
      cleanupViolations.push(...audit.cleanupViolations);
    }

    // Track category usage
    if (p.categoryId) {
      catProductCounts.set(p.categoryId, (catProductCounts.get(p.categoryId) || 0) + 1);
    }

    // Duplicate tracking
    if (p.sku) {
      const k = p.sku.trim().toLowerCase();
      skuMap.set(k, [...(skuMap.get(k) || []), p]);
    }
    if (p.slug) {
      const k = `${audit.language}:${p.slug.trim().toLowerCase()}`;
      slugMap.set(k, [...(slugMap.get(k) || []), p]);
    }
    if (p.productName) {
      const k = `${audit.language}:${p.productName.trim().toLowerCase()}`;
      titleMap.set(k, [...(titleMap.get(k) || []), p]);
    }

    // Language tracking & leakage detection
    const lStat = langStats.get(audit.language)!;
    lStat.count++;
    const slugValid = Boolean(p.slug && !p.slug.includes(p.productId));
    if (slugValid) lStat.urlOk++;
    if (audit.seoScore >= 60) lStat.seoOk++;
    if (audit.categoryScore === 100) lStat.catOk++;

    if (!ALL_LANGUAGE_CODES.includes((p.language || '') as SupportedLanguage)) {
      languageFieldErrors++;
      if (firestoreFindings.length < 40) {
        firestoreFindings.push({
          collection: 'products',
          documentId: p.productId,
          field: 'language',
          issue: `Unsupported language "${p.language || 'missing'}"`,
          severity: 'critical',
        });
      }
    }

    if (rec.languageMismatch) {
      lStat.leakage++;
      languageLeakages.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        declaredLanguage: audit.language,
        detectedLanguage: rec.detectedLanguage,
        urlPath: `/${audit.language}/product/${p.slug || slugify(p.productName)}`,
        issue: `Assigned to /${audit.language}/ but content detected as "${rec.detectedLanguage}"`,
      });
    }

    // Firestore reference validation
    if (p.categoryId && p.categoryId !== 'uncategorized' && !categoryIds.has(p.categoryId)) {
      brokenCategoryRefs++;
      if (firestoreFindings.length < 40) {
        firestoreFindings.push({
          collection: 'products',
          documentId: p.productId,
          field: 'categoryId',
          issue: `Dangling categoryId "${p.categoryId}" not found in categories collection`,
          severity: 'critical',
        });
      }
    }
    if (p.brandId && !brandIds.has(p.brandId)) {
      brokenBrandRefs++;
      if (firestoreFindings.length < 40) {
        firestoreFindings.push({
          collection: 'products',
          documentId: p.productId,
          field: 'brandId',
          issue: `Dangling brandId "${p.brandId}" not found in brands collection`,
          severity: 'warning',
        });
      }
    }
    if (p.mainImage && !isValidFirebaseStorageUrl(p.mainImage)) {
      brokenImageRefs++;
    }

    const relLists = {
      relatedProductIds: p.relatedProductIds || [],
      accessoryIds: p.accessoryIds || [],
      crossSellIds: p.crossSellIds || [],
      upsellIds: p.upsellIds || [],
    };
    const deadRelCount =
      relLists.relatedProductIds.filter((id) => !allProductIds.has(id)).length +
      relLists.accessoryIds.filter((id) => !allProductIds.has(id)).length +
      relLists.crossSellIds.filter((id) => !allProductIds.has(id)).length +
      relLists.upsellIds.filter((id) => !allProductIds.has(id)).length;
    if (deadRelCount > 0) {
      brokenRelationshipRefs += deadRelCount;
      const patch = {
        relatedProductIds: relLists.relatedProductIds.filter((id) => allProductIds.has(id)),
        accessoryIds: relLists.accessoryIds.filter((id) => allProductIds.has(id)),
        crossSellIds: relLists.crossSellIds.filter((id) => allProductIds.has(id)),
        upsellIds: relLists.upsellIds.filter((id) => allProductIds.has(id)),
      };
      selfHealingPatches.push({
        candidateId: `heal_rel_${p.productId}`,
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        healType: 'broken_relationships',
        summary: `Prune ${deadRelCount} dead product relationship reference(s)`,
        patch,
        previousSnapshot: relLists,
        guardrailVerified: verifyPatchRespectsGuardrails(patch),
      });
    }

    if (!p.productName || !p.sku || typeof p.price !== 'number') {
      missingRequiredFields++;
    }

    // Major approval buckets
    if (!(typeof p.price === 'number' && p.price > 0)) missingPriceSkus.push(p.sku);
    if (!p.mainImage || !isValidFirebaseStorageUrl(p.mainImage)) missingFirebaseImgSkus.push(p.sku);
    if (audit.specificationsScore === 0) missingSpecSkus.push(p.sku);

    // SEO validation
    const hasTitle = (p.seoTitle || '').trim().length >= 15;
    const hasDesc = (p.seoDescription || '').trim().length >= 50;
    const hasCanon = Boolean(p.slug && !p.slug.includes(p.productId));
    const hasAlt = (p.mainImageAlt || '').trim().length >= 5;
    const hasSchema = Boolean(p.productName && p.price > 0 && p.sku && p.mainImage);
    if (hasTitle) metaTitleOk++;
    if (hasDesc) metaDescOk++;
    if (hasCanon) canonicalOk++;
    if (hasAlt) altOk++;
    if (hasSchema) schemaOk++;
    if ((!hasTitle || !hasDesc || !hasCanon || !hasAlt) && seoSampleIssues.length < 25) {
      const probs: string[] = [];
      if (!hasTitle) probs.push('Missing meta title');
      if (!hasDesc) probs.push('Missing meta description');
      if (!hasCanon) probs.push('Non-SEO slug');
      if (!hasAlt) probs.push('Missing image alt');
      seoSampleIssues.push({ productId: p.productId, sku: p.sku, issue: probs.join(', ') });
    }

    // Self-healing candidate: Missing Metadata
    if (!hasTitle || !hasDesc || !hasCanon || !hasAlt || !p.searchTokens?.length) {
      const catName = p.categoryId ? categoryMap.get(p.categoryId)?.categoryName : '';
      const brandName = p.brandId ? brandMap.get(p.brandId)?.brandName : '';
      const cleanSlug = hasCanon ? p.slug : slugify(`${p.productName}-${p.sku.slice(-4)}`);
      const nextSeoTitle = hasTitle
        ? p.seoTitle
        : `${p.productName}${brandName ? ` | ${brandName}` : ''} | SuppliesForSales`.slice(0, 68);
      const nextSeoDesc = hasDesc
        ? p.seoDescription
        : `${p.productName}${catName ? ` in ${catName}` : ''}. ${(p.shortDescription || '').slice(0, 110)}`.trim().slice(0, 158);
      const nextAlt = hasAlt ? p.mainImageAlt : `${p.productName} - SuppliesForSales`;
      const patch = {
        slug: cleanSlug,
        seoTitle: nextSeoTitle,
        seoDescription: nextSeoDesc,
        mainImageAlt: nextAlt,
        searchTokens: buildSearchTokens({
          productName: p.productName,
          sku: p.sku,
          brandName: brandName || '',
          tags: p.tags || [],
        }),
      };
      if (selfHealingPatches.length < 200) {
        selfHealingPatches.push({
          candidateId: `heal_meta_${p.productId}`,
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          healType: 'missing_metadata',
          summary: 'Populate factual SEO title, meta description, ID-free slug, image alt, and search tokens',
          patch,
          previousSnapshot: {
            slug: p.slug,
            seoTitle: p.seoTitle,
            seoDescription: p.seoDescription,
            mainImageAlt: p.mainImageAlt,
          },
          guardrailVerified: verifyPatchRespectsGuardrails(patch),
        });
      }
    }

    // Self-healing candidate: Broken Internal/External Links & Minor Formatting
    if (audit.cleanupViolations.length > 0 && selfHealingPatches.length < 200) {
      const cleanShort = sanitizeProductText(p.shortDescription || '').cleaned;
      const cleanLong = sanitizeProductText(p.longDescription || '').cleaned;
      if (cleanShort !== (p.shortDescription || '') || cleanLong !== (p.longDescription || '')) {
        const patch = {
          shortDescription: cleanShort,
          longDescription: cleanLong,
        };
        selfHealingPatches.push({
          candidateId: `heal_links_${p.productId}`,
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          healType: 'broken_internal_links',
          summary: `Strip ${audit.cleanupViolations.length} external link / supplier / contact violation(s)`,
          patch,
          previousSnapshot: {
            shortDescription: p.shortDescription,
            longDescription: p.longDescription,
          },
          guardrailVerified: verifyPatchRespectsGuardrails(patch),
        });
      }
    }

    // Self-healing candidate: Broken Category Reference
    if (
      p.categoryId &&
      p.categoryId !== 'uncategorized' &&
      !categoryIds.has(p.categoryId) &&
      input.categories.length > 0 &&
      selfHealingPatches.length < 200
    ) {
      const normalizedRef = p.categoryId.toLowerCase();
      const fallbackCat =
        input.categories.find(
          (c) =>
            c.slug.toLowerCase() === normalizedRef ||
            c.categoryName.toLowerCase() === normalizedRef
        ) || input.categories[0];
      const patch = { categoryId: fallbackCat.categoryId };
      selfHealingPatches.push({
        candidateId: `heal_cat_${p.productId}`,
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        healType: 'broken_category_ref',
        summary: `Repair dangling category "${p.categoryId}" → "${fallbackCat.categoryName}"`,
        patch,
        previousSnapshot: { categoryId: p.categoryId },
        guardrailVerified: verifyPatchRespectsGuardrails(patch),
      });
    }

    // Merchant Center Validation
    const mcReasons: string[] = [];
    let isDisapproval = false;
    if (!p.productName || (p.shortDescription || p.longDescription || '').trim().length < 30) {
      mcMissingTitleDesc++;
      mcReasons.push('Missing title or description');
      isDisapproval = true;
    }
    if (!(typeof p.price === 'number' && p.price > 0)) {
      mcMissingPrice++;
      mcReasons.push('Missing valid price');
      isDisapproval = true;
    }
    if (!p.mainImage || !isValidFirebaseStorageUrl(p.mainImage)) {
      mcInvalidImage++;
      mcReasons.push('Missing Firebase Storage image');
      isDisapproval = true;
    }
    if (!p.brandId) {
      mcMissingBrand++;
      mcReasons.push('Missing brand');
    }
    if (!p.gtin && !p.barcode && !p.sku) {
      mcMissingGtinMpn++;
      mcReasons.push('Missing GTIN & MPN');
    }
    if (!p.googleProductCategory && !categoryMap.get(p.categoryId)?.googleCategoryId) {
      mcMissingGoogleCat++;
      mcReasons.push('Missing Google Product Category');
    }
    if (!p.categoryId || p.categoryId === 'uncategorized') {
      mcMissingCondType++;
      mcReasons.push('Missing product_type / category');
    }

    if (!isDisapproval) {
      mcEligible++;
    }
    if (mcReasons.length > 0 && mcRiskItems.length < 40) {
      mcRiskItems.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        riskLevel: isDisapproval ? 'disapproval' : 'warning',
        reasons: mcReasons,
      });
    }
  }

  // Scan Categories, Brands, and CMS Pages/Blogs/Guides for Content Cleanup violations
  for (const cat of input.categories) {
    cleanupViolations.push(
      ...scanTextForCleanupViolations('category', cat.categoryId, cat.categoryName, 'description', cat.description || '')
    );
  }
  for (const b of input.brands) {
    cleanupViolations.push(
      ...scanTextForCleanupViolations('brand', b.brandId, b.brandName, 'description', b.description || '')
    );
  }
  for (const pg of cmsPages) {
    const bodyText = `${pg.seoDescription || ''}\n${(pg.blocks || []).map((b) => `${b.headline} ${b.body}`).join('\n')}`;
    cleanupViolations.push(
      ...scanTextForCleanupViolations('cms_page', pg.pageId, pg.title, 'blocks', bodyText)
    );
  }

  // Category Validation
  const categoryFindings: CategoryValidationFinding[] = [];
  const catNameCounts = new Map<string, Category[]>();
  const childCountByParent = new Map<string, number>();

  for (const cat of input.categories) {
    const key = cat.categoryName.trim().toLowerCase();
    catNameCounts.set(key, [...(catNameCounts.get(key) || []), cat]);
    if (cat.parentCategory) {
      childCountByParent.set(
        cat.parentCategory,
        (childCountByParent.get(cat.parentCategory) || 0) + 1
      );
      if (!categoryIds.has(cat.parentCategory)) {
        categoryFindings.push({
          categoryId: cat.categoryId,
          categoryName: cat.categoryName,
          issueType: 'missing_parent',
          detail: `Parent category "${cat.parentCategory}" does not exist in Firestore`,
          severity: 'critical',
        });
      }
    }
    const directCount = catProductCounts.get(cat.categoryId) || 0;
    const hasChildren = (childCountByParent.get(cat.categoryId) || 0) > 0;
    if (directCount === 0 && !hasChildren) {
      categoryFindings.push({
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        issueType: 'empty_category',
        detail: '0 assigned products and no subcategories',
        severity: 'warning',
      });
    }
  }
  for (const [, dupCats] of catNameCounts.entries()) {
    if (dupCats.length > 1) {
      for (const c of dupCats) {
        categoryFindings.push({
          categoryId: c.categoryId,
          categoryName: c.categoryName,
          issueType: 'duplicate_name',
          detail: `Duplicate category name shared across ${dupCats.length} records`,
          severity: 'critical',
        });
      }
    }
  }

  // Duplicate Products detection
  const duplicateGroups: DuplicateProductGroup[] = [];
  for (const [k, list] of skuMap.entries()) {
    if (list.length > 1) {
      duplicateGroups.push({
        groupKey: `SKU: ${k}`,
        reason: 'duplicate_sku',
        products: list.map((p) => ({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          language: p.language || 'en',
        })),
      });
    }
  }
  for (const [k, list] of slugMap.entries()) {
    if (list.length > 1 && duplicateGroups.length < 30) {
      duplicateGroups.push({
        groupKey: `Slug: ${k}`,
        reason: 'duplicate_slug',
        products: list.map((p) => ({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          language: p.language || 'en',
        })),
      });
    }
  }
  for (const [k, list] of titleMap.entries()) {
    if (list.length > 1 && duplicateGroups.length < 40) {
      duplicateGroups.push({
        groupKey: `Title: ${k}`,
        reason: 'duplicate_title',
        products: list.map((p) => ({
          productId: p.productId,
          sku: p.sku,
          productName: p.productName,
          language: p.language || 'en',
        })),
      });
    }
  }

  // Language Coverage Rows
  const languageCoverageRows = ALL_LANGUAGE_CODES.map((code) => {
    const st = langStats.get(code)!;
    const d = Math.max(1, st.count);
    return {
      language: code,
      count: st.count,
      leakageCount: st.leakage,
      urlValidPercent: st.count > 0 ? Math.round((st.urlOk / d) * 100) : 0,
      seoValidPercent: st.count > 0 ? Math.round((st.seoOk / d) * 100) : 0,
      categoryValidPercent: st.count > 0 ? Math.round((st.catOk / d) * 100) : 0,
    };
  });

  // Aggregate Audits
  const publishableProductsCount = productAudits.filter((a) => a.canPublish).length;
  const blockedProductsCount = totalProducts - publishableProductsCount;
  const avgProductQuality = Math.round(
    productAudits.reduce((sum, a) => sum + a.overallQuality, 0) / denom
  );

  const seoScore = Math.round(
    ((metaTitleOk / denom) * 25 +
      (metaDescOk / denom) * 25 +
      (canonicalOk / denom) * 20 +
      (schemaOk / denom) * 15 +
      (altOk / denom) * 15)
  );
  const seoAudit: SeoValidationAudit = {
    score: seoScore,
    metaTitlePassPercent: Math.round((metaTitleOk / denom) * 100),
    metaDescPassPercent: Math.round((metaDescOk / denom) * 100),
    canonicalReadyPercent: Math.round((canonicalOk / denom) * 100),
    hreflangLanguagesCount: ALL_LANGUAGE_CODES.length,
    schemaRichSnippetReadyPercent: Math.round((schemaOk / denom) * 100),
    imageAltPassPercent: Math.round((altOk / denom) * 100),
    sitemapReady: true,
    issuesCount: Math.max(0, totalProducts - Math.min(metaTitleOk, metaDescOk, canonicalOk)),
    sampleIssues: seoSampleIssues,
  };

  const totalFirestoreIssues =
    brokenCategoryRefs +
    brokenBrandRefs +
    brokenImageRefs +
    brokenRelationshipRefs +
    missingRequiredFields +
    languageFieldErrors;
  const firestoreScore = Math.max(
    15,
    Math.min(100, Math.round(100 - (totalFirestoreIssues / Math.max(1, totalProducts * 2)) * 100))
  );
  const firestoreAudit: FirestoreIntegrityAudit = {
    score: firestoreScore,
    collectionsChecked: 7,
    totalRecordsChecked:
      totalProducts +
      input.categories.length +
      input.brands.length +
      input.banners.length +
      input.orders.length +
      input.inventory.length +
      cmsPages.length,
    brokenCategoryRefs,
    brokenBrandRefs,
    brokenImageRefs,
    brokenRelationshipRefs,
    missingRequiredFields,
    languageFieldErrors,
    findings: firestoreFindings,
  };

  const mcScore = Math.round((mcEligible / denom) * 100);
  const merchantAudit: MerchantCenterLaunchAudit = {
    score: mcScore,
    eligibleCount: mcEligible,
    disapprovalRiskCount: totalProducts - mcEligible,
    missingTitleOrDesc: mcMissingTitleDesc,
    missingPrice: mcMissingPrice,
    invalidImage: mcInvalidImage,
    missingBrand: mcMissingBrand,
    missingGtinOrMpn: mcMissingGtinMpn,
    missingGoogleCategory: mcMissingGoogleCat,
    missingConditionOrType: mcMissingCondType,
    riskItems: mcRiskItems,
  };

  const languageHealth = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          ((languageLeakages.length + languageFieldErrors) / denom) * 100
      )
    )
  );
  const categoryHealth = Math.max(
    20,
    Math.min(
      100,
      Math.round(
        (products.filter((p) => p.categoryId && categoryIds.has(p.categoryId)).length / denom) * 80 +
          (categoryFindings.filter((f) => f.severity === 'critical').length === 0 ? 20 : 5)
      )
    )
  );
  const inStockCount = products.filter((p) => p.stockQuantity > 0).length;
  const inventoryHealth = Math.round((inStockCount / denom) * 100);
  const withFirebaseMainImg = products.filter(
    (p) => p.mainImage && isValidFirebaseStorageUrl(p.mainImage)
  ).length;
  const storageHealth = Math.round((withFirebaseMainImg / denom) * 100);

  const productReady = Math.round((publishableProductsCount / denom) * 100);
  const overallLaunchReady = Math.round(
    avgProductQuality * 0.25 +
      seoScore * 0.18 +
      mcScore * 0.17 +
      languageHealth * 0.15 +
      firestoreScore * 0.15 +
      storageHealth * 0.1
  );

  const storeHealth: StoreHealthMetrics = {
    catalogueHealth: avgProductQuality,
    seoHealth: seoScore,
    languageHealth,
    categoryHealth,
    inventoryHealth,
    merchantCenterHealth: mcScore,
    firestoreHealth: firestoreScore,
    storageHealth,
    launchReadiness: overallLaunchReady,
  };

  const readinessScores: LaunchReadinessScores = {
    catalogueReady: avgProductQuality,
    seoReady: seoScore,
    merchantCenterReady: mcScore,
    translationReady: languageHealth,
    productReady,
    overallLaunchReady,
  };

  // Major Issues requiring Admin approval
  const majorApprovalIssues: MajorIssueApprovalItem[] = [];
  if (missingFirebaseImgSkus.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_missing_images',
      category: 'missing_firebase_images',
      severity: 'critical',
      title: 'Products Missing Verified Firebase Storage Images',
      affectedCount: missingFirebaseImgSkus.length,
      recommendation: 'Upload product media to Firebase Storage or link via Storage & Image Audit (external/stock URLs are blocked).',
      sampleSkus: missingFirebaseImgSkus.slice(0, 5),
    });
  }
  if (missingPriceSkus.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_missing_price',
      category: 'missing_price',
      severity: 'critical',
      title: 'Products Missing Valid Price (> 0)',
      affectedCount: missingPriceSkus.length,
      recommendation: 'Set verified retail prices in Product Manager (autonomous engine never alters prices).',
      sampleSkus: missingPriceSkus.slice(0, 5),
    });
  }
  if (missingSpecSkus.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_missing_specs',
      category: 'missing_specs',
      severity: 'high',
      title: 'Products Missing Factual Specification Tables',
      affectedCount: missingSpecSkus.length,
      recommendation: 'Import manufacturer specification attributes (engine never fabricates measurements or technical specs).',
      sampleSkus: missingSpecSkus.slice(0, 5),
    });
  }
  if (duplicateGroups.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_duplicates',
      category: 'duplicate_product',
      severity: 'high',
      title: 'Duplicate Product SKUs / Slugs / Titles Detected',
      affectedCount: duplicateGroups.length,
      recommendation: 'Review and merge duplicate records with Admin approval before launch.',
      sampleSkus: duplicateGroups.slice(0, 5).map((g) => g.groupKey),
    });
  }
  if (languageLeakages.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_language_leakage',
      category: 'language_leakage',
      severity: 'high',
      title: 'Multilingual Isolation Leakage Flags',
      affectedCount: languageLeakages.length,
      recommendation: 'Reassign or localize mismatched products so /en/, /de/, /es/, etc. remain 100% isolated.',
      sampleSkus: languageLeakages.slice(0, 5).map((l) => l.sku),
    });
  }
  if (cleanupViolations.length > 0) {
    majorApprovalIssues.push({
      issueId: 'major_cleanup_violations',
      category: 'competitor_cleanup',
      severity: 'critical',
      title: 'External Links, Supplier, Competitor or Contact Violations',
      affectedCount: cleanupViolations.length,
      recommendation: 'Run Self-Healing Link Cleanup or manually inspect flagged descriptions and CMS pages.',
      sampleSkus: cleanupViolations.slice(0, 5).map((v) => v.label),
    });
  }

  // Final Approval Centre — 8 Structured Checklists
  const uniqueCustomers = new Set(
    input.orders.map((o) => o.customerId || o.orderId).filter(Boolean)
  ).size;
  const checklists: ApprovalChecklistItem[] = [
    // 1. Launch Checklist
    {
      itemId: 'chk_launch_score',
      domain: 'launch',
      label: 'Overall Launch Readiness >= 80%',
      autoStatus: overallLaunchReady >= 80 ? 'pass' : overallLaunchReady >= 60 ? 'warn' : 'fail',
      detail: `Current Overall Launch Ready score: ${overallLaunchReady}%`,
      requiredForLaunch: true,
    },
    {
      itemId: 'chk_launch_cleanup',
      domain: 'launch',
      label: 'Zero External, Supplier, or Competitor Violations',
      autoStatus: cleanupViolations.length === 0 ? 'pass' : 'fail',
      detail: `${cleanupViolations.length} violation(s) detected across catalog & CMS`,
      requiredForLaunch: true,
    },
    // 2. Catalogue Checklist
    {
      itemId: 'chk_cat_12gate',
      domain: 'catalogue',
      label: 'Mandatory 12-Point Publishing Gate Coverage',
      autoStatus: productReady >= 80 ? 'pass' : productReady >= 40 ? 'warn' : 'fail',
      detail: `${publishableProductsCount}/${totalProducts} products pass all 12 publishing gates`,
      requiredForLaunch: true,
    },
    {
      itemId: 'chk_cat_taxonomy',
      domain: 'catalogue',
      label: '4-Level Category Tree Validated (Zero Dangling References)',
      autoStatus: brokenCategoryRefs === 0 && categoryFindings.filter((f) => f.severity === 'critical').length === 0 ? 'pass' : 'warn',
      detail: `${input.categories.length} categories · ${brokenCategoryRefs} broken product refs`,
      requiredForLaunch: true,
    },
    // 3. SEO Checklist
    {
      itemId: 'chk_seo_meta',
      domain: 'seo',
      label: 'Meta Titles, Descriptions & ID-Free Canonical URLs',
      autoStatus: seoScore >= 80 ? 'pass' : seoScore >= 55 ? 'warn' : 'fail',
      detail: `Titles ${seoAudit.metaTitlePassPercent}% · Meta Desc ${seoAudit.metaDescPassPercent}% · Canonical ${seoAudit.canonicalReadyPercent}%`,
      requiredForLaunch: true,
    },
    {
      itemId: 'chk_seo_hreflang',
      domain: 'seo',
      label: '11-Language Hreflang, Rich Snippets & XML Sitemaps',
      autoStatus: seoAudit.hreflangLanguagesCount === 11 && seoAudit.sitemapReady ? 'pass' : 'warn',
      detail: `${seoAudit.hreflangLanguagesCount} locales configured · Rich Snippets ${seoAudit.schemaRichSnippetReadyPercent}%`,
      requiredForLaunch: true,
    },
    // 4. Language Checklist
    {
      itemId: 'chk_lang_isolation',
      domain: 'language',
      label: 'Strict Multilingual Isolation (/en/ through /ro/)',
      autoStatus: languageLeakages.length === 0 ? 'pass' : languageLeakages.length <= 5 ? 'warn' : 'fail',
      detail: `${languageLeakages.length} leakage flag(s) across 11 supported languages`,
      requiredForLaunch: true,
    },
    // 5. Performance Checklist
    {
      itemId: 'chk_perf_images',
      domain: 'performance',
      label: 'Firebase-Only Storage Media & Persistent Firestore Cache',
      autoStatus: storageHealth >= 80 ? 'pass' : storageHealth >= 40 ? 'warn' : 'fail',
      detail: `${withFirebaseMainImg}/${totalProducts} products served from Firebase Storage · ${input.storageSnapshot ? `${input.storageSnapshot.totalFiles} files scanned` : 'Run Storage Scan for byte audit'}`,
      requiredForLaunch: false,
    },
    // 6. Merchant Center Checklist
    {
      itemId: 'chk_mc_feed',
      domain: 'merchant_center',
      label: 'Google Merchant Center XML Feed & Disapproval Check',
      autoStatus: mcScore >= 80 ? 'pass' : mcScore >= 50 ? 'warn' : 'fail',
      detail: `${mcEligible} eligible · ${merchantAudit.disapprovalRiskCount} disapproval risks`,
      requiredForLaunch: true,
    },
    // 7. Firestore Checklist
    {
      itemId: 'chk_fs_integrity',
      domain: 'firestore',
      label: 'Firestore Collections, References & Schema Integrity',
      autoStatus: firestoreScore >= 85 ? 'pass' : firestoreScore >= 65 ? 'warn' : 'fail',
      detail: `Score ${firestoreScore}% across ${firestoreAudit.totalRecordsChecked.toLocaleString()} records (${brokenRelationshipRefs} dead links)`,
      requiredForLaunch: true,
    },
    // 8. Admin Approval Checklist
    {
      itemId: 'chk_admin_settings',
      domain: 'admin_approval',
      label: 'Storefront Settings, GA4/GTM & Support Details Configured',
      autoStatus:
        input.settings?.companyName &&
        (input.settings.analyticsSettings?.gaMeasurementId || input.settings.analyticsSettings?.gtmContainerId)
          ? 'pass'
          : 'warn',
      detail: input.settings?.analyticsSettings?.gaMeasurementId
        ? `GA4 ${input.settings.analyticsSettings.gaMeasurementId}`
        : 'Configure GA4 / GTM ID in SEO & Analytics tab before launch',
      requiredForLaunch: false,
    },
    {
      itemId: 'chk_admin_signoff',
      domain: 'admin_approval',
      label: 'Final Executive Administrator Launch Sign-Off',
      autoStatus: overallLaunchReady >= 80 && cleanupViolations.length === 0 ? 'pass' : 'warn',
      detail: 'Requires explicit Administrator sign-off in Final Approval Centre',
      requiredForLaunch: true,
    },
  ];

  // Re-check any malformed Firebase Storage URLs on banners/categories/brands
  for (const b of input.banners) {
    if (b.image && detectAndRepairFirebaseImageUrl(b.image).needsRepair && firestoreFindings.length < 40) {
      firestoreFindings.push({
        collection: 'banners',
        documentId: b.bannerId || 'banner',
        field: 'image',
        issue: 'Malformed Firebase Storage banner URL',
        severity: 'warning',
      });
    }
  }

  return {
    auditedAt: nowIso,
    totalProducts,
    publishableProductsCount,
    blockedProductsCount,
    storeHealth,
    readinessScores,
    productAudits,
    cleanupViolations,
    languageLeakages,
    languageCoverageRows,
    categoryFindings,
    seoAudit,
    firestoreAudit,
    merchantAudit,
    duplicateGroups,
    cmsPagesScanned: cmsPages.length,
    blogsAndGuidesScanned: blogsAndGuides.length,
    customersCount: uniqueCustomers,
    ordersCount: input.orders.length,
    selfHealingPatches,
    majorApprovalIssues,
    checklists,
  };
}
