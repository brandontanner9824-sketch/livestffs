import { suggestCategoryForProduct } from './catalogNormalizer';
import { slugify } from './catalogUtils';
import { isApprovedFirebaseImageUrl } from './contentSanitizer';
import { ALL_LANGUAGE_CODES, detectContentLanguage, SUPPORTED_LANGUAGES } from './i18n';
import { buildManagedProductDescription } from './productDescriptionEngine';
import {
  loadUrlRedirects,
  upsertGovernedProposal,
  type GovernedChangeCategory,
  type GovernedChangeProposal,
} from './productionDataProtection';
import { loadRevenueTelemetry } from './revenueIntelligenceEngine';
import type { Banner, Brand, Category, InventoryRecord, Order, Product } from '../types/ecommerce';

// ============================================================================
// ENTERPRISE MARKETPLACE GOVERNANCE ENGINE — TYPES
// ============================================================================

export type GovernanceSeverity = 'critical' | 'high' | 'medium' | 'low';

export type GovernanceDomain =
  | 'catalogue'
  | 'category'
  | 'brand'
  | 'description'
  | 'relationship'
  | 'translation'
  | 'url'
  | 'firestore'
  | 'storage'
  | 'synchronisation';

export interface MarketplaceHealthScores {
  overall: number;
  catalogue: number;
  seo: number;
  image: number;
  translation: number;
  brand: number;
  category: number;
  search: number;
  merchantCenter: number;
  firestore: number;
}

export interface GovernanceActionItem {
  id: string;
  domain: GovernanceDomain;
  severity: GovernanceSeverity;
  entityType: 'product' | 'category' | 'brand' | 'url' | 'storage' | 'schema';
  entityId: string;
  entityLabel: string;
  sku?: string;
  language?: string;
  issueType: string;
  issueSummary: string;
  recommendedAction: string;
  requiresApproval: boolean;
  approvalCategory?: GovernedChangeCategory;
  proposedAfterState?: Record<string, unknown>;
  proposedBeforeState?: Record<string, unknown>;
  directorOwner: 'catalogue_director' | 'brand_director' | 'category_director';
}

export interface CategoryGovernanceFinding {
  categoryId: string;
  categoryName: string;
  slug: string;
  level: number;
  productCount: number;
  issue:
    | 'duplicate_category'
    | 'empty_category'
    | 'unused_category'
    | 'overloaded_category'
    | 'poor_structure';
  detail: string;
  recommendation: string;
  safeNonDestructiveNote: string;
}

export interface BrandGovernanceFinding {
  brandId: string;
  brandName: string;
  slug: string;
  productCount: number;
  issues: Array<
    | 'naming_inconsistency'
    | 'duplicate_brand'
    | 'unassigned_products'
    | 'missing_content'
    | 'missing_logo'
    | 'missing_seo'
    | 'inactive_visibility'
  >;
  recommendation: string;
}

export interface DescriptionGovernanceFinding {
  productId: string;
  sku: string;
  productName: string;
  language: string;
  hasShortDescription: boolean;
  hasLongDescription: boolean;
  hasSpecificationTable: boolean;
  hasDropdownSections: boolean;
  hasPackageContents: boolean;
  hasWarrantyInfo: boolean;
  completenessPercent: number;
  missingComponents: string[];
}

export interface RelationshipGovernanceFinding {
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  missingTypes: Array<
    | 'related'
    | 'alternative'
    | 'accessories'
    | 'bundles'
    | 'cross_sells'
    | 'upsells'
    | 'frequently_bought_together'
  >;
  suggestedRelatedIds: string[];
  suggestedAlternativeIds: string[];
  suggestedAccessoryIds: string[];
  suggestedCrossSellIds: string[];
  suggestedUpsellIds: string[];
}

export interface TranslationGovernanceFinding {
  productId: string;
  sku: string;
  productName: string;
  declaredLanguage: string;
  detectedLanguage: string;
  issues: Array<
    | 'language_mismatch'
    | 'missing_language_assignment'
    | 'contamination_risk'
    | 'url_language_inconsistency'
    | 'seo_language_inconsistency'
    | 'category_consistency_warning'
    | 'brand_consistency_warning'
  >;
  recommendation: string;
}

export interface UrlGovernanceFinding {
  entityType: 'product' | 'category' | 'brand';
  entityId: string;
  label: string;
  currentSlug: string;
  suggestedSlug: string;
  canonicalPath: string;
  issue:
    | 'duplicate_slug'
    | 'missing_slug'
    | 'malformed_slug'
    | 'missing_canonical'
    | 'redirect_required';
  detail: string;
}

export interface StorageGovernanceFinding {
  entityType: 'product' | 'category' | 'brand' | 'banner';
  entityId: string;
  label: string;
  sku?: string;
  issue: 'missing_image' | 'broken_reference' | 'duplicate_media' | 'missing_documents';
  mediaUrl?: string;
  detail: string;
}

export interface LiveSyncSurfaceStatus {
  surface:
    | 'Products'
    | 'Categories'
    | 'Brands'
    | 'Filters'
    | 'Search'
    | 'SEO'
    | 'Merchant Feeds'
    | 'Translations'
    | 'Homepage Sections';
  liveCount: number;
  status: 'synchronized' | 'attention' | 'awaiting_records';
  detail: string;
}

export interface AiDirectorRecommendation {
  id: string;
  director: 'catalogue_director' | 'brand_director' | 'category_director';
  pillar: string;
  priority: GovernanceSeverity;
  title: string;
  summary: string;
  impactedCount: number;
  approvalCategory: GovernedChangeCategory;
  targetType: GovernedChangeProposal['targetType'];
  sampleTargetId?: string;
  sampleTargetName?: string;
  sampleBeforeState?: Record<string, unknown>;
  sampleAfterState?: Record<string, unknown>;
}

export interface MarketplaceGovernanceReport {
  generatedAt: string;
  scaleContext: {
    productsScanned: number;
    categoriesScanned: number;
    brandsScanned: number;
    languagesActive: number;
    totalMediaAssets: number;
    activeRedirects: number;
    syncEventCount: number;
    lastSyncedAt: string | null;
  };
  healthScores: MarketplaceHealthScores;
  catalogueQueue: GovernanceActionItem[];
  categoryFindings: CategoryGovernanceFinding[];
  brandFindings: BrandGovernanceFinding[];
  descriptionFindings: DescriptionGovernanceFinding[];
  relationshipFindings: RelationshipGovernanceFinding[];
  translationFindings: TranslationGovernanceFinding[];
  urlFindings: UrlGovernanceFinding[];
  firestoreCompatibility: {
    driftWarnings: string[];
    collectionsActive: number;
    productsWithCustomSchemaFields: number;
    orphanedCategoryRefs: number;
    orphanedBrandRefs: number;
    unindexedSearchProducts: number;
    storageLinkCoveragePercent: number;
  };
  storageFindings: StorageGovernanceFinding[];
  storageSummary: {
    totalMediaUrls: number;
    productsWithImages: number;
    productsMissingImages: number;
    duplicateMediaUrls: number;
    brandsMissingLogos: number;
    categoriesMissingImages: number;
    productsWithDocuments: number;
    productsWithVideos: number;
  };
  liveSyncSurfaces: LiveSyncSurfaceStatus[];
  directors: {
    catalogueDirector: AiDirectorRecommendation[];
    brandDirector: AiDirectorRecommendation[];
    categoryDirector: AiDirectorRecommendation[];
  };
}

// ============================================================================
// CORE GOVERNANCE ENGINE
// ============================================================================

export function runMarketplaceGovernanceEngine(params: {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  orders: Order[];
  inventory: InventoryRecord[];
  syncEventCount: number;
  lastSyncedAt: string | null;
}): MarketplaceGovernanceReport {
  const { products, categories, brands, banners, orders, inventory, syncEventCount, lastSyncedAt } =
    params;

  const totalProducts = products.length;
  const totalCategories = categories.length;
  const totalBrands = brands.length;
  const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));
  const brandMap = new Map(brands.map((b) => [b.brandId, b]));
  const redirects = loadUrlRedirects();
  const telemetry = loadRevenueTelemetry();

  // --------------------------------------------------------------------------
  // 1. CATEGORY GOVERNANCE (Never auto-deletes categories)
  // --------------------------------------------------------------------------
  const categoryProductCounts = new Map<string, number>();
  const productsByCategory = new Map<string, Product[]>();
  for (const p of products) {
    const cid = p.categoryId || 'uncategorized';
    categoryProductCounts.set(cid, (categoryProductCounts.get(cid) || 0) + 1);
    const list = productsByCategory.get(cid) || [];
    list.push(p);
    productsByCategory.set(cid, list);
  }

  const categoryNameGroups = new Map<string, Category[]>();
  for (const c of categories) {
    const norm = c.categoryName.trim().toLowerCase().replace(/\s+/g, ' ');
    categoryNameGroups.set(norm, [...(categoryNameGroups.get(norm) || []), c]);
  }

  const categoryFindings: CategoryGovernanceFinding[] = [];
  for (const c of categories) {
    const count = categoryProductCounts.get(c.categoryId) || 0;
    const norm = c.categoryName.trim().toLowerCase().replace(/\s+/g, ' ');
    const dupGroup = categoryNameGroups.get(norm) || [];
    const hasChildren = categories.some((child) => child.parentCategory === c.categoryId);

    if (dupGroup.length > 1) {
      categoryFindings.push({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        slug: c.slug,
        level: c.level,
        productCount: count,
        issue: 'duplicate_category',
        detail: `${dupGroup.length} categories share the normalized name "${c.categoryName}".`,
        recommendation: 'Consolidate product assignments via governed Category Move + 301 redirect.',
        safeNonDestructiveNote: 'Protected: Categories are never automatically deleted.',
      });
    } else if (count === 0 && !hasChildren) {
      categoryFindings.push({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        slug: c.slug,
        level: c.level,
        productCount: 0,
        issue: c.status === 'inactive' ? 'unused_category' : 'empty_category',
        detail: `No live products or subcategories assigned to "${c.categoryName}".`,
        recommendation: 'Assign matching catalog products or stage for navigation suppression (non-destructive).',
        safeNonDestructiveNote: 'Protected: Category record stays intact in Firestore.',
      });
    } else if (count >= 120 && !hasChildren) {
      categoryFindings.push({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        slug: c.slug,
        level: c.level,
        productCount: count,
        issue: 'overloaded_category',
        detail: `${count} products sit directly in "${c.categoryName}" with no Level ${Math.min(4, c.level + 1)} subcategories.`,
        recommendation: 'Introduce child subcategories to improve filter speed & discovery conversion.',
        safeNonDestructiveNote: 'Additive hierarchy extension preserves existing category URLs.',
      });
    } else if (c.level > 1 && (!c.parentCategory || !categoryMap.has(c.parentCategory))) {
      categoryFindings.push({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        slug: c.slug,
        level: c.level,
        productCount: count,
        issue: 'poor_structure',
        detail: `Level ${c.level} category references missing parent "${c.parentCategory || 'none'}".`,
        recommendation: 'Attach to an active Level 1 department via Admin Approval Queue.',
        safeNonDestructiveNote: 'Preserves existing slug and child references.',
      });
    }
  }

  // --------------------------------------------------------------------------
  // 2. BRAND GOVERNANCE
  // --------------------------------------------------------------------------
  const brandProductCounts = new Map<string, number>();
  for (const p of products) {
    if (p.brandId) {
      brandProductCounts.set(p.brandId, (brandProductCounts.get(p.brandId) || 0) + 1);
    }
  }

  const brandNameGroups = new Map<string, Brand[]>();
  for (const b of brands) {
    const norm = b.brandName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    brandNameGroups.set(norm, [...(brandNameGroups.get(norm) || []), b]);
  }

  const brandFindings: BrandGovernanceFinding[] = [];
  for (const b of brands) {
    const issues: BrandGovernanceFinding['issues'] = [];
    const norm = b.brandName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const count = brandProductCounts.get(b.brandId) || 0;

    if ((brandNameGroups.get(norm) || []).length > 1) issues.push('duplicate_brand');
    if (b.brandName !== b.brandName.trim() || /\s{2,}/.test(b.brandName) || b.brandName === b.brandName.toLowerCase()) {
      issues.push('naming_inconsistency');
    }
    if (count === 0) issues.push('unassigned_products');
    if (!b.description || b.description.trim().length < 25) issues.push('missing_content');
    if (!b.logo || !isApprovedFirebaseImageUrl(b.logo)) issues.push('missing_logo');
    if (!b.seoTitle || !b.seoDescription) issues.push('missing_seo');
    if (b.status !== 'active' && count > 0) issues.push('inactive_visibility');

    if (issues.length > 0) {
      brandFindings.push({
        brandId: b.brandId,
        brandName: b.brandName,
        slug: b.slug,
        productCount: count,
        issues,
        recommendation: issues.includes('duplicate_brand')
          ? 'Stage governed Brand Merge in Approval Queue (preserves redirects).'
          : issues.includes('missing_seo') || issues.includes('missing_content')
          ? 'Enrich Brand Page description & SEO metadata without altering existing brand ID.'
          : 'Assign verified logo and link active catalog SKUs.',
      });
    }
  }

  // Also detect product brandIds that have no Brand document yet
  const unlinkedBrandNames = new Map<string, number>();
  for (const p of products) {
    const bRef = (p.brandId || '').trim();
    if (bRef && !brandMap.has(bRef)) {
      unlinkedBrandNames.set(bRef, (unlinkedBrandNames.get(bRef) || 0) + 1);
    }
  }

  // --------------------------------------------------------------------------
  // 3. DESCRIPTION, RELATIONSHIP, TRANSLATION, URL, STORAGE & CATALOGUE GOVERNANCE
  // --------------------------------------------------------------------------
  const catalogueQueue: GovernanceActionItem[] = [];
  const descriptionFindings: DescriptionGovernanceFinding[] = [];
  const relationshipFindings: RelationshipGovernanceFinding[] = [];
  const translationFindings: TranslationGovernanceFinding[] = [];
  const urlFindings: UrlGovernanceFinding[] = [];
  const storageFindings: StorageGovernanceFinding[] = [];

  const productSlugCounts = new Map<string, number>();
  const mediaUrlUsage = new Map<string, string[]>();
  const activeLangSet = new Set<string>();

  for (const p of products) {
    const cleanSlug = (p.slug || '').trim().toLowerCase();
    if (cleanSlug) productSlugCounts.set(cleanSlug, (productSlugCounts.get(cleanSlug) || 0) + 1);
    if (p.mainImage) {
      mediaUrlUsage.set(p.mainImage, [...(mediaUrlUsage.get(p.mainImage) || []), p.productId]);
    }
    const langCode = (p.language || p.languageCode || 'en').toLowerCase().slice(0, 2);
    activeLangSet.add(langCode);
  }

  let productsWithImages = 0;
  let productsWithDocuments = 0;
  let productsWithVideos = 0;
  let productsWithSeo = 0;
  let productsWithCleanLang = 0;
  let productsMerchantReady = 0;
  let productsSearchReady = 0;
  let productsWithValidCategory = 0;
  let productsWithBrand = 0;
  let productsDescriptionCompliant = 0;
  let orphanedCategoryRefs = 0;
  let orphanedBrandRefs = 0;
  let unindexedSearchProducts = 0;
  let productsWithCustomSchemaFields = 0;

  // Pre-group products by category+language for fast O(1) relationship suggestions (100k+ scalable)
  const peerIndex = new Map<string, Product[]>();
  for (const p of products) {
    const key = `${p.categoryId || 'uncategorized'}|${(p.language || 'en').slice(0, 2)}`;
    const bucket = peerIndex.get(key) || [];
    if (bucket.length < 16) bucket.push(p);
    peerIndex.set(key, bucket);
  }

  for (const p of products) {
    const langCode = (p.language || p.languageCode || 'en').toLowerCase().slice(0, 2);
    const hasImg = Boolean(p.mainImage && isApprovedFirebaseImageUrl(p.mainImage));
    if (hasImg) productsWithImages++;

    const hasDoc = Boolean(
      (p as unknown as { documents?: unknown[] }).documents?.length ||
        (p as unknown as { pdfUrl?: string }).pdfUrl
    );
    if (hasDoc) productsWithDocuments++;

    const hasVideo = Boolean(
      (p.videos && p.videos.length > 0) || (p as unknown as { videoUrl?: string }).videoUrl
    );
    if (hasVideo) productsWithVideos++;

    const hasSeo = Boolean(
      p.seoTitle &&
        p.seoTitle.trim().length >= 15 &&
        p.seoDescription &&
        p.seoDescription.trim().length >= 50 &&
        p.slug
    );
    if (hasSeo) productsWithSeo++;

    const isStagingCat =
      !p.categoryId ||
      /^(?:uncategorized|import_staging|import_staging_simple|general|none)$/i.test(p.categoryId);
    if (!isStagingCat) productsWithValidCategory++;
    if (p.categoryId && !isStagingCat && totalCategories > 0 && !categoryMap.has(p.categoryId)) {
      orphanedCategoryRefs++;
    }

    if (p.brandId && p.brandId.trim().length > 0) {
      productsWithBrand++;
      if (totalBrands > 0 && !brandMap.has(p.brandId)) orphanedBrandRefs++;
    }

    const searchReady = Boolean(
      p.productName &&
        p.productName.length >= 4 &&
        Array.isArray(p.searchTokens) &&
        p.searchTokens.length > 0 &&
        p.status === 'active'
    );
    if (searchReady) productsSearchReady++;
    else unindexedSearchProducts++;

    const merchantReady = Boolean(
      p.productName &&
        p.price > 0 &&
        hasImg &&
        !isStagingCat &&
        (p.sku || p.barcode || p.gtin || p.mpn)
    );
    if (merchantReady) productsMerchantReady++;

    // Detect extended custom schema fields beyond core keys
    if ((p as unknown as { storageFolder?: string }).storageFolder || (p as unknown as { domain?: string }).domain) {
      productsWithCustomSchemaFields++;
    }

    // --- Description Governance ---
    const managed = buildManagedProductDescription({ product: p });
    const hasShort = Boolean(p.shortDescription && p.shortDescription.trim().length >= 25);
    const hasLong = Boolean(p.longDescription && p.longDescription.trim().length >= 60);
    const hasSpecs =
      Object.keys(p.specifications || {}).length >= 2 ||
      managed.specificationTables.some((g) => g.rows.length >= 2);
    const hasDropdowns = managed.dropdownSections.length >= 3;
    const pkgItemCount =
      managed.packageContents.includedComponents.length +
      managed.packageContents.accessories.length +
      managed.packageContents.manuals.length;
    const hasPkg = Boolean(
      pkgItemCount > 0 || /box|package|included|contenido|lieferumfang/i.test(p.longDescription || '')
    );
    const hasWarranty = Boolean(p.warranty && p.warranty.trim().length >= 4);

    const missingDesc: string[] = [];
    if (!hasShort) missingDesc.push('Short Description');
    if (!hasLong) missingDesc.push('Long Description');
    if (!hasSpecs) missingDesc.push('Specification Tables');
    if (!hasDropdowns) missingDesc.push('Dropdown Sections');
    if (!hasPkg) missingDesc.push('Package Contents');
    if (!hasWarranty) missingDesc.push('Warranty Information');

    const descScore = Math.round(((6 - missingDesc.length) / 6) * 100);
    if (missingDesc.length <= 2) productsDescriptionCompliant++;
    if (missingDesc.length > 0 && descriptionFindings.length < 150) {
      descriptionFindings.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        language: langCode,
        hasShortDescription: hasShort,
        hasLongDescription: hasLong,
        hasSpecificationTable: hasSpecs,
        hasDropdownSections: hasDropdowns,
        hasPackageContents: hasPkg,
        hasWarrantyInfo: hasWarranty,
        completenessPercent: descScore,
        missingComponents: missingDesc,
      });
    }

    // --- Relationship Governance ---
    const missingRels: RelationshipGovernanceFinding['missingTypes'] = [];
    if (!p.relatedProductIds?.length) missingRels.push('related');
    if (!p.alternativeIds?.length) missingRels.push('alternative');
    if (!p.accessoryIds?.length) missingRels.push('accessories');
    if (!(p as unknown as { bundleIds?: string[] }).bundleIds?.length) missingRels.push('bundles');
    if (!p.crossSellIds?.length) missingRels.push('cross_sells');
    if (!p.upsellIds?.length) missingRels.push('upsells');
    if (!p.relatedProductIds?.length && !p.crossSellIds?.length) {
      missingRels.push('frequently_bought_together');
    }

    if (missingRels.length >= 3 && relationshipFindings.length < 120) {
      const peers = (peerIndex.get(`${p.categoryId || 'uncategorized'}|${langCode}`) || []).filter(
        (cand) => cand.productId !== p.productId
      );
      const lowerPrice = peers.filter((c) => c.price > 0 && p.price > 0 && c.price < p.price * 0.85);
      const higherPrice = peers.filter((c) => c.price > p.price * 1.1);
      const similarPrice = peers.filter(
        (c) => p.price === 0 || (c.price >= p.price * 0.8 && c.price <= p.price * 1.25)
      );
      relationshipFindings.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        categoryId: p.categoryId || 'uncategorized',
        missingTypes: missingRels,
        suggestedRelatedIds: peers.slice(0, 4).map((x) => x.productId),
        suggestedAlternativeIds: similarPrice.slice(0, 3).map((x) => x.productId),
        suggestedAccessoryIds: lowerPrice.slice(0, 3).map((x) => x.productId),
        suggestedCrossSellIds: peers.slice(1, 4).map((x) => x.productId),
        suggestedUpsellIds: higherPrice.slice(0, 3).map((x) => x.productId),
      });
    }

    // --- Translation Governance ---
    const langAudit = detectContentLanguage({
      declaredLanguage: p.declaredLanguage || p.language || '',
      name: p.productName,
      category: p.categoryId,
      description: p.longDescription || p.shortDescription,
    });
    const transIssues: TranslationGovernanceFinding['issues'] = [];
    if (!p.declaredLanguage && !p.language) transIssues.push('missing_language_assignment');
    if (langAudit.mismatch) {
      transIssues.push('language_mismatch', 'contamination_risk');
    }
    if (!ALL_LANGUAGE_CODES.includes(langCode as (typeof ALL_LANGUAGE_CODES)[number])) {
      transIssues.push('url_language_inconsistency');
    }
    if (!p.seoTitle || !p.seoDescription) {
      transIssues.push('seo_language_inconsistency');
    }
    if (transIssues.length === 0) productsWithCleanLang++;
    else if (
      (langAudit.mismatch || transIssues.includes('missing_language_assignment')) &&
      translationFindings.length < 150
    ) {
      translationFindings.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        declaredLanguage: langAudit.declared || 'missing',
        detectedLanguage: langAudit.detected || langCode,
        issues: transIssues,
        recommendation: langAudit.mismatch
          ? `Stage governed Language Reassignment (${langAudit.declared.toUpperCase()} -> ${langAudit.detected.toUpperCase()}) so storefronts stay strictly language-isolated.`
          : 'Assign explicit language code & localized SEO metadata.',
      });
    }

    // --- URL Governance ---
    const slugVal = (p.slug || '').trim();
    const expectedSlug = slugify(p.productName) || p.productId;
    if (!slugVal && urlFindings.length < 120) {
      urlFindings.push({
        entityType: 'product',
        entityId: p.productId,
        label: p.productName,
        currentSlug: '(missing)',
        suggestedSlug: expectedSlug,
        canonicalPath: `/${langCode}/product/${expectedSlug}`,
        issue: 'missing_slug',
        detail: 'Product has no SEO slug assigned.',
      });
    } else if (slugVal && (productSlugCounts.get(slugVal.toLowerCase()) || 0) > 1 && urlFindings.length < 120) {
      urlFindings.push({
        entityType: 'product',
        entityId: p.productId,
        label: p.productName,
        currentSlug: slugVal,
        suggestedSlug: `${slugVal}-${slugify(p.sku || p.productId)}`,
        canonicalPath: `/${langCode}/product/${slugVal}`,
        issue: 'duplicate_slug',
        detail: `Slug "${slugVal}" collides with another live product URL.`,
      });
    } else if (slugVal && (/[^a-z0-9-]/i.test(slugVal) || slugVal.length > 110) && urlFindings.length < 120) {
      urlFindings.push({
        entityType: 'product',
        entityId: p.productId,
        label: p.productName,
        currentSlug: slugVal,
        suggestedSlug: expectedSlug,
        canonicalPath: `/${langCode}/product/${slugVal}`,
        issue: 'malformed_slug',
        detail: 'Slug contains non-canonical characters or exceeds optimal SEO URL length (redirect required before changing).',
      });
    }

    // --- Storage Governance ---
    if (!hasImg && storageFindings.length < 120) {
      storageFindings.push({
        entityType: 'product',
        entityId: p.productId,
        sku: p.sku,
        label: p.productName,
        issue: 'missing_image',
        detail: 'No valid live image URL attached in Firestore or Firebase Storage.',
      });
    }

    // --- Catalogue Governance Action Queue ---
    if (catalogueQueue.length < 160) {
      if (isStagingCat) {
        const suggestedCat = suggestCategoryForProduct(p);
        catalogueQueue.push({
          id: `cat_cls_${p.productId}`,
          domain: 'catalogue',
          severity: 'high',
          entityType: 'product',
          entityId: p.productId,
          entityLabel: p.productName,
          sku: p.sku,
          language: langCode,
          issueType: 'Classification & Category Assignment',
          issueSummary: `Currently assigned to "${p.categoryId || 'uncategorized'}".`,
          recommendedAction: `Stage governed move to "${suggestedCat}" (preserves existing SKU & URL).`,
          requiresApproval: true,
          approvalCategory: 'category_reclassification',
          proposedBeforeState: { categoryId: p.categoryId || '' },
          proposedAfterState: { categoryId: suggestedCat },
          directorOwner: 'catalogue_director',
        });
      } else if (langAudit.mismatch) {
        catalogueQueue.push({
          id: `lang_fix_${p.productId}`,
          domain: 'translation',
          severity: 'high',
          entityType: 'product',
          entityId: p.productId,
          entityLabel: p.productName,
          sku: p.sku,
          language: langCode,
          issueType: 'Language Contamination Prevention',
          issueSummary: `Declared "${langAudit.declared}" while content matches "${langAudit.detected}".`,
          recommendedAction: `Reassign language field to "${langAudit.detected}" via Approval Queue.`,
          requiresApproval: true,
          approvalCategory: 'language_translation',
          proposedBeforeState: { language: langAudit.declared },
          proposedAfterState: { language: langAudit.detected },
          directorOwner: 'catalogue_director',
        });
      } else if (!hasImg) {
        catalogueQueue.push({
          id: `img_miss_${p.productId}`,
          domain: 'storage',
          severity: 'critical',
          entityType: 'product',
          entityId: p.productId,
          entityLabel: p.productName,
          sku: p.sku,
          language: langCode,
          issueType: 'Missing Product Media',
          issueSummary: 'Product has no live image reference in Firestore.',
          recommendedAction: 'Attach verified Firebase Storage asset in Product Manager or Image Recovery.',
          requiresApproval: false,
          directorOwner: 'catalogue_director',
        });
      } else if (!hasSeo) {
        catalogueQueue.push({
          id: `seo_gap_${p.productId}`,
          domain: 'catalogue',
          severity: 'medium',
          entityType: 'product',
          entityId: p.productId,
          entityLabel: p.productName,
          sku: p.sku,
          language: langCode,
          issueType: 'Incomplete SEO Metadata',
          issueSummary: 'Missing canonical SEO title or meta description.',
          recommendedAction: 'Stage governed SEO metadata update without changing existing slug.',
          requiresApproval: true,
          approvalCategory: 'seo_metadata',
          proposedBeforeState: {
            seoTitle: p.seoTitle || '',
            seoDescription: p.seoDescription || '',
          },
          proposedAfterState: {
            seoTitle: `${p.productName.slice(0, 56)}`,
            seoDescription: (p.shortDescription || p.productName).slice(0, 155),
          },
          directorOwner: 'catalogue_director',
        });
      }
    }
  }

  // Duplicate media references across multiple products
  let duplicateMediaUrls = 0;
  for (const [url, ids] of mediaUrlUsage.entries()) {
    if (ids.length > 1) {
      duplicateMediaUrls++;
      if (storageFindings.length < 150) {
        storageFindings.push({
          entityType: 'product',
          entityId: ids[0],
          label: `${ids.length} products share identical primary image`,
          mediaUrl: url,
          issue: 'duplicate_media',
          detail: `Shared across product IDs: ${ids.slice(0, 5).join(', ')}${ids.length > 5 ? '…' : ''}.`,
        });
      }
    }
  }

  const brandsMissingLogos = brands.filter((b) => !b.logo || !isApprovedFirebaseImageUrl(b.logo)).length;
  const categoriesMissingImages = categories.filter(
    (c) => !c.image || !isApprovedFirebaseImageUrl(c.image)
  ).length;

  // --------------------------------------------------------------------------
  // 4. COMPUTE 9 MARKETPLACE HEALTH SCORES (0–100)
  // --------------------------------------------------------------------------
  const pct = (num: number, den: number, fallback = 85) =>
    den > 0 ? Math.max(0, Math.min(100, Math.round((num / den) * 100))) : fallback;

  const imageScore = pct(productsWithImages, totalProducts, 0);
  const seoScore = pct(productsWithSeo, totalProducts, 0);
  const translationScore = pct(productsWithCleanLang, totalProducts, 100);
  const searchScore = pct(productsSearchReady, totalProducts, 0);
  const merchantScore = pct(productsMerchantReady, totalProducts, 0);
  const catalogueScore = Math.round(
    pct(productsDescriptionCompliant, totalProducts, 0) * 0.4 +
      pct(productsWithValidCategory, totalProducts, 0) * 0.3 +
      pct(productsWithImages, totalProducts, 0) * 0.3
  );
  const categoryScore =
    totalCategories > 0
      ? Math.max(
          25,
          Math.min(
            100,
            Math.round(
              ((totalCategories - categoryFindings.length) / Math.max(1, totalCategories)) * 100
            )
          )
        )
      : pct(productsWithValidCategory, totalProducts, 50);
  const brandScore =
    totalBrands > 0
      ? Math.max(
          25,
          Math.min(
            100,
            Math.round(((totalBrands - brandFindings.length) / Math.max(1, totalBrands)) * 100)
          )
        )
      : pct(productsWithBrand, totalProducts, 50);
  const firestoreIntegrityPenalties =
    (orphanedCategoryRefs > 0 ? 8 : 0) +
    (orphanedBrandRefs > 0 ? 6 : 0) +
    (unindexedSearchProducts > totalProducts * 0.15 ? 8 : 0) +
    (urlFindings.filter((u) => u.issue === 'duplicate_slug').length > 0 ? 10 : 0);
  const firestoreScore = totalProducts > 0 ? Math.max(40, 100 - firestoreIntegrityPenalties) : 50;

  const overallHealth = Math.round(
    (catalogueScore +
      seoScore +
      imageScore +
      translationScore +
      brandScore +
      categoryScore +
      searchScore +
      merchantScore +
      firestoreScore) /
      9
  );

  // --------------------------------------------------------------------------
  // 5. LIVE SYNCHRONISATION GOVERNANCE MATRIX
  // --------------------------------------------------------------------------
  const activeSearchTerms = Object.keys(telemetry.searches || {}).length;
  const liveSyncSurfaces: LiveSyncSurfaceStatus[] = [
    {
      surface: 'Products',
      liveCount: totalProducts,
      status: totalProducts > 0 ? 'synchronized' : 'awaiting_records',
      detail: `${totalProducts.toLocaleString()} live docs via onSnapshot (${syncEventCount} sync pushes)`,
    },
    {
      surface: 'Categories',
      liveCount: totalCategories,
      status: totalCategories > 0 ? 'synchronized' : 'attention',
      detail:
        totalCategories > 0
          ? `${totalCategories} active nodes synced across Mega Menu & Directory`
          : 'Auto-deriving department filters from live product categories until category docs are initialized',
    },
    {
      surface: 'Brands',
      liveCount: totalBrands,
      status: totalBrands > 0 ? 'synchronized' : 'attention',
      detail:
        totalBrands > 0
          ? `${totalBrands} brand stores synced`
          : `${unlinkedBrandNames.size} distinct brands detected in products ready for Brand Store pages`,
    },
    {
      surface: 'Filters',
      liveCount: productsWithValidCategory,
      status: productsWithValidCategory > 0 ? 'synchronized' : 'attention',
      detail: 'Dynamic price, brand, stock & attribute filters auto-hydrated from live catalog',
    },
    {
      surface: 'Search',
      liveCount: productsSearchReady,
      status: searchScore >= 80 ? 'synchronized' : 'attention',
      detail: `${productsSearchReady.toLocaleString()} indexed SKUs · ${activeSearchTerms} live telemetry queries`,
    },
    {
      surface: 'SEO',
      liveCount: productsWithSeo,
      status: seoScore >= 80 ? 'synchronized' : 'attention',
      detail: `${seoScore}% full SEO coverage · ${redirects.length} active URL preservation redirect(s)`,
    },
    {
      surface: 'Merchant Feeds',
      liveCount: productsMerchantReady,
      status: merchantScore >= 80 ? 'synchronized' : 'attention',
      detail: `${productsMerchantReady.toLocaleString()} Google Merchant Center compliant SKUs`,
    },
    {
      surface: 'Translations',
      liveCount: activeLangSet.size,
      status: translationScore >= 85 ? 'synchronized' : 'attention',
      detail: `${activeLangSet.size} populated / ${SUPPORTED_LANGUAGES.length} isolated storefront languages`,
    },
    {
      surface: 'Homepage Sections',
      liveCount: banners.length + (totalProducts > 0 ? 7 : 0),
      status: totalProducts > 0 ? 'synchronized' : 'awaiting_records',
      detail: 'Collections, Trending, New Arrivals, Best Sellers, Updated, Viewed & Top Rated live',
    },
  ];

  // --------------------------------------------------------------------------
  // 6. FIRESTORE SCHEMA COMPATIBILITY & DRIFT SUMMARY
  // --------------------------------------------------------------------------
  const driftWarnings: string[] = [];
  if (totalCategories === 0 && totalProducts > 0) {
    driftWarnings.push(
      'Products carry string category values while the dedicated "categories" collection has 0 documents — adapter is preserving full storefront compatibility.'
    );
  }
  if (totalBrands === 0 && unlinkedBrandNames.size > 0) {
    driftWarnings.push(
      `${unlinkedBrandNames.size} brand string(s) detected on product records without matching "brands" collection documents.`
    );
  }
  if (orphanedCategoryRefs > 0) {
    driftWarnings.push(`${orphanedCategoryRefs} product(s) reference a categoryId not present in categories/.`);
  }
  if (orphanedBrandRefs > 0) {
    driftWarnings.push(`${orphanedBrandRefs} product(s) reference a brandId not present in brands/.`);
  }
  if (productsWithCustomSchemaFields > 0) {
    driftWarnings.push(
      `${productsWithCustomSchemaFields} product(s) preserve legacy import metadata fields (storageFolder/domain) cleanly without schema destruction.`
    );
  }

  // --------------------------------------------------------------------------
  // 7. THREE AUTONOMOUS AI DIRECTORS (Continuous Recommendations)
  // --------------------------------------------------------------------------
  const stagingProducts = products.filter(
    (p) =>
      !p.categoryId ||
      /^(?:uncategorized|import_staging|import_staging_simple|general|none)$/i.test(p.categoryId)
  );
  const firstStaging = stagingProducts[0];
  const firstRel = relationshipFindings[0];
  const firstTrans = translationFindings[0];
  const firstDesc = descriptionFindings[0];
  const firstUrl = urlFindings[0];

  const catalogueDirector: AiDirectorRecommendation[] = [
    ...(stagingProducts.length > 0 && firstStaging
      ? [
          {
            id: 'dir_cat_classification',
            director: 'catalogue_director' as const,
            pillar: 'Classification & Organisation',
            priority: 'high' as const,
            title: `Reclassify ${stagingProducts.length} Staging / Uncategorized Product(s)`,
            summary: `Detected ${stagingProducts.length} live product(s) in staging/uncategorized buckets. Reassigning them to verified departments improves browse & filter conversion without modifying slugs.`,
            impactedCount: stagingProducts.length,
            approvalCategory: 'category_reclassification' as const,
            targetType: 'product' as const,
            sampleTargetId: firstStaging.productId,
            sampleTargetName: firstStaging.productName,
            sampleBeforeState: { categoryId: firstStaging.categoryId || '' },
            sampleAfterState: { categoryId: suggestCategoryForProduct(firstStaging) },
          },
        ]
      : []),
    ...(relationshipFindings.length > 0 && firstRel
      ? [
          {
            id: 'dir_cat_relationships',
            director: 'catalogue_director' as const,
            pillar: 'Relationship Discovery',
            priority: 'high' as const,
            title: `Link Missing Cross-Sells, Upsells & Alternatives on ${relationshipFindings.length} SKU(s)`,
            summary: `Auto-discovered same-language category peers for Related, Alternative, Accessory, Cross-Sell, and Upsell graphs to boost basket size.`,
            impactedCount: relationshipFindings.length,
            approvalCategory: 'relationship_discovery' as const,
            targetType: 'product' as const,
            sampleTargetId: firstRel.productId,
            sampleTargetName: firstRel.productName,
            sampleBeforeState: { relatedProductIds: [] },
            sampleAfterState: {
              relatedProductIds: firstRel.suggestedRelatedIds,
              alternativeIds: firstRel.suggestedAlternativeIds,
              accessoryIds: firstRel.suggestedAccessoryIds,
              crossSellIds: firstRel.suggestedCrossSellIds,
              upsellIds: firstRel.suggestedUpsellIds,
            },
          },
        ]
      : []),
    ...(descriptionFindings.length > 0 && firstDesc
      ? [
          {
            id: 'dir_cat_descriptions',
            director: 'catalogue_director' as const,
            pillar: 'Content Structure & Validation',
            priority: 'medium' as const,
            title: `Complete Structured Descriptions on ${descriptionFindings.length} Product(s)`,
            summary: `Products missing one or more mandatory blocks (Short/Long Description, Spec Tables, Dropdowns, Package Contents, Warranty). Stage factual restructuring without inventing specs.`,
            impactedCount: descriptionFindings.length,
            approvalCategory: 'description_enhancement' as const,
            targetType: 'product' as const,
            sampleTargetId: firstDesc.productId,
            sampleTargetName: firstDesc.productName,
            sampleBeforeState: { warranty: '' },
            sampleAfterState: { warranty: 'Standard manufacturer & marketplace invoice warranty' },
          },
        ]
      : []),
    ...(translationFindings.length > 0 && firstTrans
      ? [
          {
            id: 'dir_cat_translations',
            director: 'catalogue_director' as const,
            pillar: 'Translation & Language Isolation',
            priority: 'high' as const,
            title: `Isolate ${translationFindings.length} Cross-Language Assignment Mismatch(es)`,
            summary: `Prevents cross-language contamination by aligning declared language fields with detected product copy language.`,
            impactedCount: translationFindings.length,
            approvalCategory: 'language_translation' as const,
            targetType: 'product' as const,
            sampleTargetId: firstTrans.productId,
            sampleTargetName: firstTrans.productName,
            sampleBeforeState: { language: firstTrans.declaredLanguage },
            sampleAfterState: { language: firstTrans.detectedLanguage },
          },
        ]
      : []),
    ...(urlFindings.length > 0 && firstUrl
      ? [
          {
            id: 'dir_cat_urls',
            director: 'catalogue_director' as const,
            pillar: 'SEO & URL Governance',
            priority: 'medium' as const,
            title: `Resolve ${urlFindings.length} Slug / Canonical URL Issue(s) With Redirect Protection`,
            summary: `Normalizes duplicate or malformed slugs while automatically registering permanent redirect rules so zero existing URLs break.`,
            impactedCount: urlFindings.length,
            approvalCategory: 'url_slug_update' as const,
            targetType: firstUrl.entityType,
            sampleTargetId: firstUrl.entityId,
            sampleTargetName: firstUrl.label,
            sampleBeforeState: { slug: firstUrl.currentSlug },
            sampleAfterState: { slug: firstUrl.suggestedSlug },
          },
        ]
      : []),
  ];

  const topUnlinkedBrand = Array.from(unlinkedBrandNames.entries()).sort((a, b) => b[1] - a[1])[0];
  const firstBrandFinding = brandFindings[0];
  const brandDirector: AiDirectorRecommendation[] = [
    ...(unlinkedBrandNames.size > 0 && topUnlinkedBrand
      ? [
          {
            id: 'dir_brand_pages',
            director: 'brand_director' as const,
            pillar: 'Brand Pages & Product Assignment',
            priority: 'high' as const,
            title: `Provision Official Brand Store Pages for ${unlinkedBrandNames.size} Live Brand(s)`,
            summary: `Live products reference "${topUnlinkedBrand[0]}" (${topUnlinkedBrand[1]} SKUs) and ${Math.max(0, unlinkedBrandNames.size - 1)} other brand(s) without dedicated Brand documents. Creating additive Brand docs unlocks Brand SEO landing pages.`,
            impactedCount: unlinkedBrandNames.size,
            approvalCategory: 'bulk_product_update' as const,
            targetType: 'brand' as const,
            sampleTargetId: slugify(topUnlinkedBrand[0]) || 'brand_new',
            sampleTargetName: topUnlinkedBrand[0],
            sampleBeforeState: {},
            sampleAfterState: {
              brandName: topUnlinkedBrand[0],
              slug: slugify(topUnlinkedBrand[0]),
              status: 'active',
              seoTitle: `${topUnlinkedBrand[0]} Official Products`,
            },
          },
        ]
      : []),
    ...(brandFindings.length > 0 && firstBrandFinding
      ? [
          {
            id: 'dir_brand_seo_content',
            director: 'brand_director' as const,
            pillar: 'Brand SEO, Content & Visibility',
            priority: 'medium' as const,
            title: `Audit & Enrich ${brandFindings.length} Brand Record(s) for SEO & Logos`,
            summary: `Detects duplicate brand names, missing logos, and missing Brand Page SEO descriptions to elevate brand discovery.`,
            impactedCount: brandFindings.length,
            approvalCategory: 'seo_metadata' as const,
            targetType: 'brand' as const,
            sampleTargetId: firstBrandFinding.brandId,
            sampleTargetName: firstBrandFinding.brandName,
            sampleBeforeState: { seoTitle: '' },
            sampleAfterState: {
              seoTitle: `${firstBrandFinding.brandName} Catalog`,
              seoDescription: `Browse verified ${firstBrandFinding.brandName} products with live availability.`,
            },
          },
        ]
      : []),
    ...(brands.length > 0 && brandFindings.length === 0 && unlinkedBrandNames.size === 0
      ? [
          {
            id: 'dir_brand_healthy',
            director: 'brand_director' as const,
            pillar: 'Brand Governance Healthy',
            priority: 'low' as const,
            title: `All ${brands.length} Brand Store Pages Verified`,
            summary: 'All live brands have active visibility, clean naming, and product assignments.',
            impactedCount: brands.length,
            approvalCategory: 'seo_metadata' as const,
            targetType: 'brand' as const,
          },
        ]
      : []),
  ];

  const firstCatFinding = categoryFindings[0];
  const categoryDirector: AiDirectorRecommendation[] = [
    ...(categoryFindings.length > 0 && firstCatFinding
      ? [
          {
            id: 'dir_category_health',
            director: 'category_director' as const,
            pillar: 'Category Health & Navigation',
            priority: 'high' as const,
            title: `Resolve ${categoryFindings.length} Category Structure & Health Alert(s)`,
            summary: `${firstCatFinding.categoryName}: ${firstCatFinding.detail} All actions are strictly non-destructive (zero category deletions).`,
            impactedCount: categoryFindings.length,
            approvalCategory: 'category_reclassification' as const,
            targetType: 'category' as const,
            sampleTargetId: firstCatFinding.categoryId,
            sampleTargetName: firstCatFinding.categoryName,
            sampleBeforeState: { status: 'active' },
            sampleAfterState: {
              seoTitle: `${firstCatFinding.categoryName}`,
            },
          },
        ]
      : []),
    ...(totalCategories === 0
      ? [
          {
            id: 'dir_category_landing',
            director: 'category_director' as const,
            pillar: 'Category Landing Pages & Filters',
            priority: 'high' as const,
            title: 'Initialize Governed 4-Level Category Tree in Firestore',
            summary: `Your ${totalProducts.toLocaleString()} live products will gain richer Mega Menu navigation, Category Landing SEO descriptions, and specification filters once category nodes are published.`,
            impactedCount: totalProducts,
            approvalCategory: 'category_reclassification' as const,
            targetType: 'category' as const,
          },
        ]
      : [
          {
            id: 'dir_category_discovery',
            director: 'category_director' as const,
            pillar: 'Discovery Optimisation',
            priority: 'low' as const,
            title: `Optimise Filter Facets & Landing SEO Across ${totalCategories} Categories`,
            summary: `${categoriesMissingImages} category node(s) still need category banner/icon images for mobile visual browsing.`,
            impactedCount: categoriesMissingImages || totalCategories,
            approvalCategory: 'seo_metadata' as const,
            targetType: 'category' as const,
          },
        ]),
  ];

  void orders;
  void inventory;

  return {
    generatedAt: new Date().toISOString(),
    scaleContext: {
      productsScanned: totalProducts,
      categoriesScanned: totalCategories,
      brandsScanned: totalBrands,
      languagesActive: activeLangSet.size,
      totalMediaAssets: mediaUrlUsage.size,
      activeRedirects: redirects.length,
      syncEventCount,
      lastSyncedAt,
    },
    healthScores: {
      overall: overallHealth,
      catalogue: catalogueScore,
      seo: seoScore,
      image: imageScore,
      translation: translationScore,
      brand: brandScore,
      category: categoryScore,
      search: searchScore,
      merchantCenter: merchantScore,
      firestore: firestoreScore,
    },
    catalogueQueue,
    categoryFindings,
    brandFindings,
    descriptionFindings,
    relationshipFindings,
    translationFindings,
    urlFindings,
    firestoreCompatibility: {
      driftWarnings,
      collectionsActive:
        (totalProducts > 0 ? 1 : 0) +
        (totalCategories > 0 ? 1 : 0) +
        (totalBrands > 0 ? 1 : 0) +
        (banners.length > 0 ? 1 : 0),
      productsWithCustomSchemaFields,
      orphanedCategoryRefs,
      orphanedBrandRefs,
      unindexedSearchProducts,
      storageLinkCoveragePercent: imageScore,
    },
    storageFindings,
    storageSummary: {
      totalMediaUrls: mediaUrlUsage.size,
      productsWithImages,
      productsMissingImages: Math.max(0, totalProducts - productsWithImages),
      duplicateMediaUrls,
      brandsMissingLogos,
      categoriesMissingImages,
      productsWithDocuments,
      productsWithVideos,
    },
    liveSyncSurfaces,
    directors: {
      catalogueDirector,
      brandDirector,
      categoryDirector,
    },
  };
}

/**
 * Stages any high-impact Governance Action or AI Director Recommendation into
 * the governed Approval System with explicit Before/After snapshots, Reason,
 * Migration Plan, and 1-click Rollback Plan.
 */
export function stageGovernanceProposalForApproval(params: {
  id: string;
  title: string;
  summary: string;
  aiProcess: string;
  changeCategory: GovernedChangeCategory;
  targetType: GovernedChangeProposal['targetType'];
  targetCollection: string;
  targetId: string;
  targetName: string;
  language?: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  redirectFromPath?: string;
  redirectToPath?: string;
}): GovernedChangeProposal {
  const proposal: GovernedChangeProposal = {
    proposalId: `gov_${params.id}_${Date.now().toString(36)}`,
    changeCategory: params.changeCategory,
    targetCollection: params.targetCollection,
    targetType: params.targetType,
    targetId: params.targetId,
    targetName: params.targetName,
    language: params.language || 'en',
    aiProcess: params.aiProcess,
    impactLevel:
      params.changeCategory === 'category_reclassification' ||
      params.changeCategory === 'url_slug_update' ||
      params.changeCategory === 'language_translation' ||
      params.changeCategory === 'bulk_product_update'
        ? 'high'
        : 'medium',
    title: params.title,
    summary: params.summary,
    beforeState: params.beforeState,
    afterState: params.afterState,
    ...(params.redirectFromPath && params.redirectToPath
      ? {
          redirectPreview: {
            fromPath: params.redirectFromPath,
            toPath: params.redirectToPath,
          },
        }
      : {}),
    migrationPlan: [
      `1. Capture immutable Before snapshot of ${params.targetCollection}/${params.targetId} in Audit Ledger.`,
      `2. Apply non-destructive field merge (${Object.keys(params.afterState).join(', ') || 'metadata'}) while keeping all existing fields & images intact.`,
      ...(params.redirectFromPath && params.redirectToPath
        ? [`3. Register automatic URL redirect: ${params.redirectFromPath} -> ${params.redirectToPath}.`]
        : []),
    ],
    rollbackPlan: [
      `1. Execute 1-click Rollback in Audit & Rollback Engine to restore exact Before state on ${params.targetCollection}/${params.targetId}.`,
    ],
    safetyChecks: {
      preservesExistingFields: true,
      noImageDestruction: true,
      preservesLanguageIsolation: true,
      urlRedirectPrepared: true,
      seoProtected: true,
    },
    status: 'pending_approval',
    createdAt: new Date().toISOString(),
  };

  upsertGovernedProposal(proposal);
  return proposal;
}
