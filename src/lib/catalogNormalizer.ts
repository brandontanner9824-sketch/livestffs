import type {
  Brand,
  Category,
  FirestoreCatalogAuditReport,
  Product,
  ProductAuditRecord,
  ProductQualityScore,
  ProductStatus,
  ProductValidationIssue,
  ProductValidationSummary,
  StockStatus,
  StoreDefinition,
} from '../types/ecommerce';
import { buildSearchTokens, slugify } from './catalogUtils';
import {
  auditAndCleanProductContent,
  classifyImagePriority,
  isApprovedFirebaseDocumentUrl,
  isApprovedFirebaseImageUrl,
  neutralizeBrandName,
  sanitizeProductText,
  type ContentCleanReport,
} from './contentSanitizer';
import { detectAndRepairFirebaseImageUrl, extractStorageObjectPath } from './storageAuditEngine';
import { detectContentLanguage } from './i18n';

export const AVAILABLE_WEBSITES: StoreDefinition[] = [
  {
    websiteId: 'suppliesforsales',
    name: 'Supplies For Sales',
    domain: 'supplies-for-sales.com',
    currency: 'EUR',
  },
  {
    websiteId: 'go-carts',
    name: 'Go-Carts.pro',
    domain: 'go-carts.pro',
    currency: 'EUR',
  },
  {
    websiteId: 'animalinvendita',
    name: 'AnimalInVendita.com',
    domain: 'animalinvendita.com',
    currency: 'EUR',
  },
];

export function detectActiveWebsiteId(): string {
  if (typeof window === 'undefined') return 'suppliesforsales';
  const param = new URLSearchParams(window.location.search).get('store')?.toLowerCase().trim();
  if (param && AVAILABLE_WEBSITES.some((s) => s.websiteId === param)) {
    return param;
  }
  const host = window.location.hostname.toLowerCase();
  if (host.includes('go-carts')) return 'go-carts';
  if (host.includes('animalinvendita')) return 'animalinvendita';
  return 'suppliesforsales';
}

export interface NormalizedProductRecord {
  product: Product;
  rawHasName: boolean;
  rawHasPrice: boolean;
  rawHasImage: boolean;
  rawHasCategory: boolean;
  rawHasDescription: boolean;
  rawShortDescriptionOnly: boolean;
  rawHasSpecs: boolean;
  rawHasBrand: boolean;
  rawHasWebsiteAssignment: boolean;
  isPublishedInFirestore: boolean;
  isStagingOrUncategorized: boolean;
  rawCategoryString: string;
  declaredLanguage: string;
  detectedLanguage: string;
  languageMismatch: boolean;
  rawProductIdField: string;
  detectedImageFields: string[];
  externalImagesRemoved: string[];
  contentReport: ContentCleanReport;
}

export function parseFlexiblePrice(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  if (typeof val !== 'string') return null;
  let cleaned = val.trim().replace(/[€$£\s]|EUR|USD|GBP/gi, '');
  if (!cleaned) return null;
  cleaned = cleaned.replace(/,-$/, '');
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const decimals = cleaned.length - lastComma - 1;
    if (decimals === 1 || decimals === 2) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function extractFirstValidPrice(candidates: unknown[]): number | null {
  for (const c of candidates) {
    const parsed = parseFlexiblePrice(c);
    if (parsed !== null && parsed > 0) return parsed;
  }
  for (const c of candidates) {
    const parsed = parseFlexiblePrice(c);
    if (parsed !== null) return parsed;
  }
  return null;
}

function normalizeStatus(rawStatus: unknown, raw?: Record<string, unknown>): ProductStatus {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (!s) {
    if (raw?.isActive === false || raw?.active === false || raw?.published === false) {
      return 'draft';
    }
    return 'active';
  }
  if (
    s === 'published' ||
    s === 'active' ||
    s === 'enabled' ||
    s === 'live' ||
    s === 'available' ||
    s === 'online' ||
    s === 'true'
  ) {
    return 'active';
  }
  if (s === 'draft') return 'draft';
  if (s === 'pending' || s === 'pending_review') return 'pending_review';
  if (s === 'out_of_stock' || s === 'outofstock') return 'out_of_stock';
  if (s === 'discontinued') return 'discontinued';
  if (s === 'archived') return 'archived';
  if (s === 'scheduled') return 'scheduled';
  return 'active';
}

export function normalizeFirestoreProduct(
  docId: string,
  raw: Record<string, unknown>
): NormalizedProductRecord {
  const rawNameStr = String(
    raw.productName ?? raw.name ?? raw.title ?? raw.ProductName ?? raw.Name ?? ''
  ).trim();
  const rawHasName = rawNameStr.length > 0;

  const rawSku = String(raw.sku ?? raw.SKU ?? raw.code ?? raw.itemCode ?? docId).trim();

  // Automatic Firestore Image Field Detection across all standard, alias, nested, and custom image fields
  const mediaFieldCandidates: Array<{ field: string; sourceKey: string; values: unknown }> = [
    { field: 'mainImage', sourceKey: 'mainImageUrl', values: raw.mainImageUrl },
    { field: 'mainImage', sourceKey: 'mainImage', values: raw.mainImage },
    { field: 'mainImage', sourceKey: 'image', values: raw.image },
    { field: 'mainImage', sourceKey: 'imageUrl', values: raw.imageUrl },
    { field: 'mainImage', sourceKey: 'primaryImage', values: raw.primaryImage },
    { field: 'mainImage', sourceKey: 'featuredImage', values: raw.featuredImage },
    { field: 'mainImage', sourceKey: 'heroImage', values: raw.heroImage },
    { field: 'mainImage', sourceKey: 'coverImage', values: raw.coverImage },
    { field: 'mainImage', sourceKey: 'thumbnail', values: raw.thumbnail },
    { field: 'mainImage', sourceKey: 'thumbnailUrl', values: raw.thumbnailUrl },
    { field: 'mainImage', sourceKey: 'thumb', values: raw.thumb },
    { field: 'mainImage', sourceKey: 'photo', values: raw.photo },
    { field: 'mainImage', sourceKey: 'photoUrl', values: raw.photoUrl },
    { field: 'mainImage', sourceKey: 'img', values: raw.img },
    { field: 'mainImage', sourceKey: 'imgUrl', values: raw.imgUrl },
    { field: 'mainImage', sourceKey: 'picture', values: raw.picture },
    { field: 'mainImage', sourceKey: 'storagePath', values: raw.storagePath },
    { field: 'mainImage', sourceKey: 'imagePath', values: raw.imagePath },
    { field: 'gallery', sourceKey: 'gallery', values: raw.gallery },
    { field: 'gallery', sourceKey: 'galleryImages', values: raw.galleryImages },
    { field: 'gallery', sourceKey: 'images', values: raw.images },
    { field: 'gallery', sourceKey: 'imageUrls', values: raw.imageUrls },
    { field: 'gallery', sourceKey: 'productImages', values: raw.productImages },
    { field: 'gallery', sourceKey: 'photos', values: raw.photos },
    { field: 'gallery', sourceKey: 'pictures', values: raw.pictures },
    { field: 'gallery', sourceKey: 'imagePaths', values: raw.imagePaths },
    { field: 'gallery', sourceKey: 'mediaUrls', values: raw.mediaUrls },
    { field: 'gallery', sourceKey: 'backupImages', values: raw.backupImages },
    { field: 'additional', sourceKey: 'additionalImages', values: raw.additionalImages },
    { field: 'detail', sourceKey: 'detailImages', values: raw.detailImages },
    { field: 'specification', sourceKey: 'specificationImages', values: raw.specificationImages },
    { field: 'specification', sourceKey: 'technicalImages', values: raw.technicalImages },
    { field: 'lifestyle', sourceKey: 'lifestyleImages', values: raw.lifestyleImages },
    { field: 'packaging', sourceKey: 'packagingImages', values: raw.packagingImages },
    { field: 'instruction', sourceKey: 'instructionImages', values: raw.instructionImages },
    { field: 'variant', sourceKey: 'variantImages', values: raw.variantImages },
    { field: 'variant', sourceKey: 'colorVariantImages', values: raw.colorVariantImages },
    { field: 'variant', sourceKey: 'sizeVariantImages', values: raw.sizeVariantImages },
    { field: 'manual', sourceKey: 'manualImages', values: raw.manualImages },
    { field: 'warranty', sourceKey: 'warrantyImages', values: raw.warrantyImages },
    { field: 'media', sourceKey: 'media', values: raw.media },
    { field: 'videoThumb', sourceKey: 'videoThumbnails', values: raw.videoThumbnails },
  ];

  // Auto-detect any additional custom image/media fields present on the Firestore document
  const knownKeys = new Set(mediaFieldCandidates.map((c) => c.sourceKey));
  for (const [k, v] of Object.entries(raw)) {
    if (knownKeys.has(k) || !v) continue;
    if (/(?:alt|count|status|audit|error|caption|title|description)$/i.test(k)) continue;
    if (/(?:image|img|photo|thumb|picture|gallery|media)/i.test(k)) {
      mediaFieldCandidates.push({
        field: /main|primary|hero|cover|featured|thumb/i.test(k) ? 'mainImage' : 'gallery',
        sourceKey: k,
        values: v,
      });
    }
  }

  const candidateImages: Array<{ url: string; priority: number }> = [];
  const detectedImageFieldsSet = new Set<string>();
  const externalImagesRemovedSet = new Set<string>();

  const pushCandidateUrl = (urlVal: string, fieldHint: string, sourceKey: string) => {
    const clean = urlVal.trim();
    if (!clean) return;
    if (isApprovedFirebaseImageUrl(clean)) {
      const repaired = detectAndRepairFirebaseImageUrl(clean);
      const finalUrl = repaired.needsRepair ? repaired.repairedUrl : clean;
      detectedImageFieldsSet.add(sourceKey);
      candidateImages.push({
        url: finalUrl,
        priority: classifyImagePriority(finalUrl, fieldHint),
      });
    } else if (/^https?:\/\//i.test(clean) || clean.startsWith('www.')) {
      externalImagesRemovedSet.add(clean);
    }
  };

  const extractImagesRecursively = (val: unknown, fieldHint: string, sourceKey: string, depth = 0) => {
    if (!val || depth > 3) return;
    if (typeof val === 'string') {
      // Support comma/newline-delimited URL lists if stored as a single string
      if (val.includes('\n')) {
        val.split('\n').forEach((part) => pushCandidateUrl(part, fieldHint, sourceKey));
      } else {
        pushCandidateUrl(val, fieldHint, sourceKey);
      }
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        extractImagesRecursively(item, fieldHint, sourceKey, depth + 1);
      }
      return;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      const directUrl =
        obj.url ??
        obj.src ??
        obj.imageUrl ??
        obj.downloadUrl ??
        obj.downloadURL ??
        obj.mediaUrl ??
        obj.path ??
        obj.fullPath ??
        obj.storagePath;
      if (typeof directUrl === 'string' && directUrl.trim()) {
        pushCandidateUrl(directUrl, fieldHint, sourceKey);
      }
      for (const [subKey, subVal] of Object.entries(obj)) {
        if (
          subKey === 'url' ||
          subKey === 'src' ||
          subKey === 'imageUrl' ||
          subKey === 'downloadUrl' ||
          subKey === 'downloadURL' ||
          subKey === 'mediaUrl' ||
          subKey === 'path' ||
          subKey === 'fullPath' ||
          subKey === 'storagePath'
        ) {
          continue;
        }
        if (typeof subVal === 'string' || Array.isArray(subVal) || (subVal && typeof subVal === 'object')) {
          const nextHint = /main|primary|hero|thumb/i.test(subKey) ? 'mainImage' : fieldHint;
          extractImagesRecursively(subVal, nextHint, `${sourceKey}.${subKey}`, depth + 1);
        }
      }
    }
  };

  for (const entry of mediaFieldCandidates) {
    if (!entry.values) continue;
    extractImagesRecursively(entry.values, entry.field, entry.sourceKey, 0);
  }

  // Also include variant images if present inside raw.variants array
  const variantsArr = Array.isArray(raw.variants)
    ? (raw.variants as Array<Record<string, unknown>>)
    : [];
  for (const v of variantsArr) {
    if (v?.image) {
      extractImagesRecursively(v.image, 'variant', 'variants[].image', 0);
    }
    if (v?.images) {
      extractImagesRecursively(v.images, 'variant', 'variants[].images', 0);
    }
  }

  // Sort strictly by display priority, keeping original relative order for ties,
  // and deduplicate by Storage object path — ALWAYS preferring URLs with a Firebase download token (&token=...)
  candidateImages.sort((a, b) => a.priority - b.priority);
  const imageIndexByKey = new Map<string, number>();
  const galleryImages: string[] = [];
  for (const cand of candidateImages) {
    const key = extractStorageObjectPath(cand.url) || cand.url;
    const existingIdx = imageIndexByKey.get(key);
    if (existingIdx !== undefined) {
      // Upgrade tokenless URL to tokenized URL if both point to the same Storage object
      if (!/token=/i.test(galleryImages[existingIdx]) && /token=/i.test(cand.url)) {
        galleryImages[existingIdx] = cand.url;
      }
      continue;
    }
    imageIndexByKey.set(key, galleryImages.length);
    galleryImages.push(cand.url);
  }
  const rawMain = galleryImages[0] || '';
  const rawHasImage = galleryImages.length > 0;
  const detectedImageFields = Array.from(detectedImageFieldsSet);
  const externalImagesRemoved = Array.from(externalImagesRemovedSet);

  // Inspect inline document attachments for external URLs
  const removedExternalDocumentUrls: string[] = [];
  if (Array.isArray(raw.documents)) {
    for (const d of raw.documents as Array<Record<string, unknown>>) {
      const fUrl = String(d?.fileUrl ?? d?.url ?? '').trim();
      if (fUrl && !isApprovedFirebaseDocumentUrl(fUrl)) {
        removedExternalDocumentUrls.push(fUrl);
      }
    }
  }

  const rawCategoryIds = [
    ...(Array.isArray(raw.categoryIds) ? (raw.categoryIds as unknown[]) : []),
    ...(Array.isArray(raw.categories) ? (raw.categories as unknown[]) : []),
  ]
    .map((c) => String(c || '').trim())
    .filter(Boolean);

  const rawPrimaryCat = String(
    raw.categoryId ?? raw.category ?? raw.primaryCategory ?? rawCategoryIds[0] ?? ''
  ).trim();
  const rawHasCategory = rawPrimaryCat.length > 0;
  const categoryId = rawPrimaryCat || 'uncategorized';

  const categoryIds = Array.from(new Set([categoryId, ...rawCategoryIds].filter(Boolean)));
  const subcategoryId = String(raw.subcategoryId ?? raw.subCategory ?? raw.subcategory ?? '').trim();
  const departmentId = String(raw.departmentId ?? '').trim();
  const productTypeId = String(raw.productTypeId ?? '').trim();

  const categoryPath = Array.from(
    new Set(
      [
        ...(Array.isArray(raw.categoryPath) ? (raw.categoryPath as string[]) : []),
        ...categoryIds,
        subcategoryId,
        departmentId,
        productTypeId,
      ].filter(Boolean)
    )
  );

  // Full content clean-up, external link/contact/seller scrubbing & factual description rebuild
  const audited = auditAndCleanProductContent(raw, docId, {
    sku: rawSku,
    brandName: String(raw.brandName ?? raw.brand ?? raw.brandId ?? '').trim(),
    categoryName: categoryId !== 'uncategorized' ? categoryId.replace(/^cat_/, '').replace(/_/g, ' ') : undefined,
    removedExternalImageUrls: externalImagesRemoved,
    removedExternalDocumentUrls,
  });

  const productName = rawHasName ? audited.productName : `Untitled Product (${docId})`;
  const rawSlug = String(raw.slug ?? '').trim();
  const slug = rawSlug || slugify(productName) || docId;

  const pricingObj =
    raw.pricing && typeof raw.pricing === 'object'
      ? (raw.pricing as Record<string, unknown>)
      : undefined;
  const pricesObj =
    raw.prices && typeof raw.prices === 'object'
      ? (raw.prices as Record<string, unknown>)
      : undefined;
  const variantPrices = variantsArr
    .map((v) => parseFlexiblePrice(v?.price ?? v?.regularPrice ?? v?.amount))
    .filter((n): n is number => n !== null && n > 0);
  const minVariantPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : null;

  const parsedPrice = extractFirstValidPrice([
    raw.price,
    raw.regularPrice,
    raw.regular_price,
    raw.sellingPrice,
    raw.selling_price,
    raw.retailPrice,
    raw.retail_price,
    raw.unitPrice,
    raw.unit_price,
    raw.listPrice,
    raw.list_price,
    raw.basePrice,
    raw.base_price,
    raw.priceEur,
    raw.price_eur,
    raw.priceEUR,
    raw.eurPrice,
    raw.eur_price,
    raw.euroPrice,
    raw.eur,
    raw.EUR,
    raw.amount,
    raw.value,
    raw.Price,
    raw.RegularPrice,
    raw.SellingPrice,
    raw.UnitPrice,
    pricingObj?.price,
    pricingObj?.regularPrice,
    pricingObj?.amount,
    pricingObj?.eur,
    pricingObj?.EUR,
    pricesObj?.eur,
    pricesObj?.EUR,
    pricesObj?.default,
    pricesObj?.retail,
    pricesObj?.regular,
    minVariantPrice,
    raw.salePrice,
    raw.sale_price,
  ]);
  const rawHasPrice = parsedPrice !== null && parsedPrice > 0;
  const price = parsedPrice !== null ? parsedPrice : 0;

  const parsedSale = extractFirstValidPrice([
    raw.salePrice,
    raw.sale_price,
    raw.discountPrice,
    raw.discount_price,
    raw.specialPrice,
    raw.special_price,
    raw.promoPrice,
    raw.promo_price,
    raw.offerPrice,
    raw.SalePrice,
    pricingObj?.salePrice,
    pricesObj?.sale,
  ]);
  const salePrice =
    parsedSale !== null && parsedSale > 0 && (price === 0 || parsedSale < price)
      ? parsedSale
      : null;

  const rawStock = raw.stockQuantity ?? raw.stock ?? raw.quantity ?? raw.qty;
  const stockQuantity =
    typeof rawStock === 'number' && Number.isFinite(rawStock)
      ? Math.max(0, Math.floor(rawStock))
      : rawStatusSaysOut(raw.stockStatus)
      ? 0
      : 10;

  const stockStatus: StockStatus =
    raw.stockStatus === 'backorder'
      ? 'backorder'
      : stockQuantity <= 0
      ? 'out_of_stock'
      : stockQuantity <= 5
      ? 'low_stock'
      : 'in_stock';

  const brandId = String(raw.brandId ?? raw.brand ?? '').trim() || audited.brandName;
  const tags = audited.tags;

  const flattenedAttrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(audited.attributes)) {
    flattenedAttrs[k] = Array.isArray(v) ? v.join(', ') : v;
  }

  const searchTokens =
    Array.isArray(raw.searchTokens) && raw.searchTokens.length > 0
      ? (raw.searchTokens as string[])
      : buildSearchTokens({
          productName,
          sku: rawSku,
          barcode: String(raw.barcode || ''),
          brandName: audited.brandName || brandId,
          tags,
        });

  const websiteVisibility = Array.isArray(raw.websiteVisibility)
    ? (raw.websiteVisibility as unknown[]).map((w) => String(w).trim()).filter(Boolean)
    : undefined;

  const cleanedTranslations =
    Object.keys(audited.translations).length > 0
      ? (audited.translations as Product['translations'])
      : undefined;

  const cleanedOptimized =
    raw.optimizedImages && typeof raw.optimizedImages === 'object'
      ? Object.fromEntries(
          Object.entries(raw.optimizedImages as Record<string, unknown>).filter(
            ([, v]) => typeof v === 'string' && isApprovedFirebaseImageUrl(v)
          )
        )
      : undefined;

  const rawDescStr = sanitizeProductText(
    String(raw.longDescription ?? raw.description ?? '')
  ).cleaned;
  const rawShortStr = sanitizeProductText(
    String(raw.shortDescription ?? raw.summary ?? '')
  ).cleaned;
  const rawHasDescription =
    (rawDescStr.length >= 20 && !/lorem\s+ipsum/i.test(rawDescStr)) ||
    (rawShortStr.length >= 20 && !/lorem\s+ipsum/i.test(rawShortStr));
  const rawShortDescriptionOnly = !rawDescStr && rawShortStr.length > 0;
  const rawHasSpecs = Boolean(
    (raw.specifications &&
      typeof raw.specifications === 'object' &&
      Object.keys(raw.specifications).length > 0) ||
      Object.keys(audited.specifications).length > 0
  );
  const rawHasBrand = Boolean(String(raw.brandName ?? raw.brand ?? raw.brandId ?? audited.brandName ?? '').trim());
  const rawHasWebsiteAssignment = Boolean(
    (typeof raw.websiteId === 'string' && raw.websiteId.trim()) ||
      (Array.isArray(raw.websiteVisibility) && raw.websiteVisibility.length > 0) ||
      (raw.websiteStatus && typeof raw.websiteStatus === 'object' && Object.keys(raw.websiteStatus).length > 0)
  );
  const isPublishedInFirestore = Boolean(
    raw.published === true ||
      String(raw.status || '').toLowerCase() === 'active' ||
      String(raw.status || '').toLowerCase() === 'published'
  );
  const isStagingOrUncategorized =
    !rawPrimaryCat ||
    /^(?:import_staging|import_staging_simple|uncategorized|general|default|none)$/i.test(rawPrimaryCat);

  const langAudit = detectContentLanguage({
    declaredLanguage: String(raw.language ?? raw.languageCode ?? ''),
    name: rawNameStr,
    category: rawPrimaryCat,
    description: rawDescStr || rawShortStr,
  });

  const product: Product = {
    ...(raw as Partial<Product>),
    productId: docId,
    productName,
    slug,
    sku: rawSku,
    barcode: String(raw.barcode ?? raw.gtin ?? '').trim(),
    brandId,
    categoryId,
    categoryIds,
    subcategoryId,
    departmentId,
    productTypeId,
    categoryPath,
    price,
    salePrice,
    costPrice: extractFirstValidPrice([raw.costPrice, raw.cost_price, raw.cost]) ?? undefined,
    currency: String(raw.currency || 'EUR').slice(0, 3).toUpperCase(),
    shortDescription: audited.shortDescription,
    longDescription: audited.longDescription,
    highlights: audited.highlights.length > 0 ? audited.highlights : undefined,
    warranty: audited.warranty || undefined,
    shippingInfo: audited.shippingInfo || undefined,
    returnInfo: audited.returnInfo || undefined,
    mainImage: rawMain,
    mainImageAlt: audited.mainImageAlt || productName,
    galleryImages,
    galleryAlts: audited.galleryAlts.length > 0 ? audited.galleryAlts : undefined,
    optimizedImages:
      cleanedOptimized && Object.keys(cleanedOptimized).length > 0
        ? (cleanedOptimized as Product['optimizedImages'])
        : undefined,
    stockQuantity,
    stockStatus,
    attributes: flattenedAttrs,
    specifications: audited.specifications,
    tags,
    searchTokens,
    seoTitle: audited.seoTitle,
    seoDescription: audited.seoDescription,
    seoKeywords:
      audited.seoKeywords.length > 0
        ? audited.seoKeywords.join(', ')
        : typeof raw.seoKeywords === 'string'
        ? sanitizeProductText(raw.seoKeywords).cleaned
        : undefined,
    status: normalizeStatus(raw.status, raw),
    published: isPublishedInFirestore,
    language: langAudit.effective,
    languageCode: langAudit.effective,
    declaredLanguage: langAudit.declared,
    detectedLanguage: langAudit.detected,
    languageMismatch: langAudit.mismatch,
    translationGroupId: String(raw.translationGroupId || rawSku || docId).trim(),
    featured: Boolean(raw.featured),
    bestSeller: Boolean(raw.bestSeller),
    trending: Boolean(raw.trending),
    newArrival: Boolean(raw.newArrival),
    homepageFeatured: Boolean(raw.homepageFeatured ?? raw.featured),
    clearance: Boolean(raw.clearance),
    seasonal: Boolean(raw.seasonal),
    websiteId: typeof raw.websiteId === 'string' ? raw.websiteId.trim() : undefined,
    websiteVisibility,
    websiteCategory:
      raw.websiteCategory && typeof raw.websiteCategory === 'object'
        ? (raw.websiteCategory as Record<string, string>)
        : undefined,
    websiteStatus:
      raw.websiteStatus && typeof raw.websiteStatus === 'object'
        ? (raw.websiteStatus as Record<string, ProductStatus>)
        : undefined,
    translations: cleanedTranslations,
  };

  return {
    product,
    rawHasName,
    rawHasPrice,
    rawHasImage,
    rawHasCategory,
    rawHasDescription,
    rawShortDescriptionOnly,
    rawHasSpecs,
    rawHasBrand,
    rawHasWebsiteAssignment,
    isPublishedInFirestore,
    isStagingOrUncategorized,
    rawCategoryString: rawPrimaryCat,
    declaredLanguage: langAudit.declared,
    detectedLanguage: langAudit.detected,
    languageMismatch: langAudit.mismatch,
    rawProductIdField: String(raw.productId || docId),
    detectedImageFields,
    externalImagesRemoved,
    contentReport: audited.report,
  };
}

function rawStatusSaysOut(val: unknown): boolean {
  return String(val || '').toLowerCase() === 'out_of_stock';
}

export function normalizeFirestoreCategory(
  docId: string,
  raw: Record<string, unknown>
): Category {
  const categoryName = sanitizeProductText(
    String(raw.categoryName ?? raw.name ?? raw.title ?? docId)
  ).cleaned || docId;
  const slug = String(raw.slug ?? '').trim() || slugify(categoryName) || docId;
  const parentCategory =
    typeof raw.parentCategory === 'string' && raw.parentCategory.trim()
      ? raw.parentCategory.trim()
      : typeof raw.parentId === 'string' && raw.parentId.trim()
      ? raw.parentId.trim()
      : null;
  const rawLevel = Number(raw.level);
  const level = (
    rawLevel >= 1 && rawLevel <= 4 ? rawLevel : parentCategory ? 2 : 1
  ) as 1 | 2 | 3 | 4;

  const status = String(raw.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
  const rawImg = String(raw.image ?? raw.imageUrl ?? raw.thumbnail ?? '').trim();
  const repairedCatImg = isApprovedFirebaseImageUrl(rawImg)
    ? detectAndRepairFirebaseImageUrl(rawImg).repairedUrl || rawImg
    : '';

  return {
    ...(raw as Partial<Category>),
    categoryId: docId,
    categoryName,
    slug,
    parentCategory,
    level,
    image: repairedCatImg,
    description: sanitizeProductText(String(raw.description ?? '')).cleaned,
    seoTitle: sanitizeProductText(String(raw.seoTitle ?? '')).cleaned || undefined,
    seoDescription: sanitizeProductText(String(raw.seoDescription ?? '')).cleaned || undefined,
    sortOrder: Number.isFinite(Number(raw.sortOrder)) ? Number(raw.sortOrder) : 999,
    status,
  };
}

export function normalizeFirestoreBrand(
  docId: string,
  raw: Record<string, unknown>
): Brand {
  const rawBrandName = String(raw.brandName ?? raw.name ?? raw.title ?? docId).trim();
  const brandName = neutralizeBrandName(rawBrandName).brand || rawBrandName;
  const slug = String(raw.slug ?? '').trim() || slugify(brandName) || docId;
  const status = String(raw.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
  const rawLogo = String(raw.logo ?? raw.logoUrl ?? raw.image ?? '').trim();
  const rawBanner = String(raw.banner ?? raw.bannerUrl ?? '').trim();
  const repairedLogo = isApprovedFirebaseImageUrl(rawLogo)
    ? detectAndRepairFirebaseImageUrl(rawLogo).repairedUrl || rawLogo
    : '';
  const repairedBanner = isApprovedFirebaseImageUrl(rawBanner)
    ? detectAndRepairFirebaseImageUrl(rawBanner).repairedUrl || rawBanner
    : '';

  return {
    ...(raw as Partial<Brand>),
    brandId: docId,
    brandName,
    slug,
    logo: repairedLogo,
    banner: repairedBanner,
    description: sanitizeProductText(String(raw.description ?? '')).cleaned,
    website: undefined, // Never expose external supplier/brand URLs on customer storefronts
    seoTitle: sanitizeProductText(String(raw.seoTitle ?? '')).cleaned || undefined,
    seoDescription: sanitizeProductText(String(raw.seoDescription ?? '')).cleaned || undefined,
    status,
  };
}

export function isProductVisibleOnWebsite(product: Product, websiteId: string): boolean {
  const storeSpecificStatus = product.websiteStatus?.[websiteId];
  if (storeSpecificStatus) {
    if (storeSpecificStatus !== 'active') return false;
  } else if (product.status !== 'active') {
    return false;
  }

  if (websiteId === 'suppliesforsales') {
    return true;
  }

  if (Array.isArray(product.websiteVisibility) && product.websiteVisibility.length > 0) {
    return product.websiteVisibility.includes(websiteId);
  }
  if (product.websiteId && product.websiteId.length > 0) {
    return product.websiteId === websiteId;
  }
  return true;
}

export function validateCatalogProducts(
  records: NormalizedProductRecord[],
  brokenImageUrls: Set<string> = new Set()
): ProductValidationSummary {
  const issues: ProductValidationIssue[] = [];
  const skuMap = new Map<string, string[]>();
  const idMap = new Map<string, number>();

  let withImages = 0;
  let missingImages = 0;
  let missingPrices = 0;
  let missingCategories = 0;
  let missingNames = 0;
  let pendingReview = 0;
  let published = 0;

  for (const rec of records) {
    const p = rec.product;
    if (p.status === 'active') published++;
    if (p.status === 'pending_review') pendingReview++;

    if (!rec.rawHasName) {
      missingNames++;
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'missing_name',
        detail: 'Product Name is empty in Firestore document.',
      });
    }

    if (!rec.rawHasPrice) {
      missingPrices++;
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'missing_price',
        detail: 'Price is missing or 0.',
      });
    }

    if (rec.externalImagesRemoved.length > 0) {
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'external_image_removed',
        detail: `Stripped ${rec.externalImagesRemoved.length} non-Firebase external image URL(s).`,
      });
    }

    if (rec.contentReport.cleanedSuccessfully) {
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'external_content_cleaned',
        detail: `Cleaned ${rec.contentReport.flaggedFields.join(', ')} (${rec.contentReport.removedItems.length} item(s) stripped).`,
      });
    }

    if (rec.contentReport.needsManualReview) {
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'manual_review_required',
        detail: `Manual review flagged (${rec.contentReport.flaggedFields.join(', ') || 'sparse product data'}).`,
      });
    }

    if (rec.rawHasImage) {
      withImages++;
      if (p.mainImage && brokenImageUrls.has(p.mainImage)) {
        issues.push({
          productId: p.productId,
          productName: p.productName,
          sku: p.sku,
          issueType: 'broken_image',
          detail: `Broken image URL: ${p.mainImage}`,
        });
      }
    } else {
      missingImages++;
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'missing_image',
        detail: 'No approved Firebase Storage / Firestore image attached.',
      });
    }

    if (!rec.rawHasCategory) {
      missingCategories++;
      issues.push({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        issueType: 'missing_category',
        detail: 'Category assignment missing (assigned fallback: uncategorized).',
      });
    }

    const normSku = p.sku.toLowerCase();
    skuMap.set(normSku, [...(skuMap.get(normSku) || []), p.productId]);
    idMap.set(rec.rawProductIdField, (idMap.get(rec.rawProductIdField) || 0) + 1);
  }

  const duplicateSkus: string[] = [];
  for (const [sku, ids] of skuMap.entries()) {
    if (ids.length > 1) {
      duplicateSkus.push(sku);
      ids.forEach((pid) => {
        const prod = records.find((r) => r.product.productId === pid)?.product;
        issues.push({
          productId: pid,
          productName: prod?.productName || pid,
          sku,
          issueType: 'duplicate_sku',
          detail: `SKU "${sku}" appears on ${ids.length} products (${ids.join(', ')}).`,
        });
      });
    }
  }

  const duplicateProductIds: string[] = [];
  for (const [idVal, count] of idMap.entries()) {
    if (count > 1) {
      duplicateProductIds.push(idVal);
      issues.push({
        productId: idVal,
        productName: idVal,
        sku: '-',
        issueType: 'duplicate_product_id',
        detail: `Internal productId "${idVal}" is duplicated ${count} times.`,
      });
    }
  }

  return {
    totalProducts: records.length,
    withImages,
    missingImages,
    missingPrices,
    missingCategories,
    missingNames,
    pendingReview,
    published,
    duplicateSkus,
    duplicateProductIds,
    issues,
  };
}

export function testImageLoadable(url: string, timeoutMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    if (!url || typeof window === 'undefined') {
      resolve(false);
      return;
    }
    const img = new Image();
    const timer = window.setTimeout(() => {
      img.src = '';
      resolve(false);
    }, timeoutMs);

    img.onload = () => {
      window.clearTimeout(timer);
      resolve(true);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    img.src = url;
  });
}

export function suggestCategoryForProduct(product: Product): string {
  const hay = `${product.productName} ${product.shortDescription || ''} ${product.categoryId || ''} ${product.subcategoryId || ''}`.toLowerCase();
  if (/(go-?kart|buggy|elektromobil|golf cart|golfwagen|utility vehicle|atv|utv|quad)/i.test(hay)) {
    return 'Electric Vehicles & Utility Carts';
  }
  if (/(container|versandcontainer|lagercontainer|bürocontainer|contenedor)/i.test(hay)) {
    return 'Modular & Storage Containers';
  }
  if (/(rasenmäher|mäher|mower|cortacésped|tondeuse|grasmaaier|spreader|esparcidor|streuer|épandeur|mulcher|tractor|traktor)/i.test(hay)) {
    return 'Turf, Spreaders & Agricultural Machinery';
  }
  if (/(anhänger|trailer|remolque|remorque)/i.test(hay)) {
    return 'Trailers & Transport Equipment';
  }
  if (/(generator|kompressor|compressor|pumpe|pump|schweiß|welder|tool|werkzeug|bau|concrete)/i.test(hay)) {
    return 'Industrial Tools & Workshop Equipment';
  }
  if (/(stall|tier|animal|horse|pferd|cattle|stable|chicken|coop)/i.test(hay)) {
    return 'Animal Husbandry & Farm Equipment';
  }
  if (!product.categoryId || /^(import_staging|import_staging_simple|uncategorized|general)$/i.test(product.categoryId)) {
    return 'Commercial & Industrial Supplies';
  }
  return product.categoryId;
}

export function runEnterpriseCatalogAudit(
  records: NormalizedProductRecord[],
  brokenImageUrls: Set<string> = new Set(),
  opts: {
    databaseTarget?: string;
    collectionName?: string;
    activeWebsiteId?: string;
    includeRecordList?: boolean;
  } = {}
): FirestoreCatalogAuditReport {
  const targetWebsite = opts.activeWebsiteId || 'suppliesforsales';
  const nameCounts = new Map<string, number>();
  const skuCounts = new Map<string, number>();
  for (const r of records) {
    const nm = r.product.productName.trim().toLowerCase();
    const sk = (r.product.sku || '').trim().toLowerCase();
    if (nm && !/^product\s+\d+$/i.test(nm) && !/^untitled/i.test(nm)) {
      nameCounts.set(nm, (nameCounts.get(nm) || 0) + 1);
    }
    if (sk) skuCounts.set(sk, (skuCounts.get(sk) || 0) + 1);
  }

  let totalPublishedInFirestore = 0;
  let totalVisibleOnWebsite = 0;
  let totalReadyForPublishing = 0;
  let missingDescriptions = 0;
  let shortDescriptionsOnly = 0;
  let missingImages = 0;
  let externalOnlyImages = 0;
  let brokenImages = 0;
  let missingCategories = 0;
  let stagingOrUncategorized = 0;
  let missingPrices = 0;
  let missingSpecifications = 0;
  let missingBrands = 0;
  let duplicateProducts = 0;
  let inactiveProducts = 0;
  let failingVisibilityRules = 0;
  let excludedFromSearch = 0;
  let notAssignedToWebsite = 0;
  let languageMismatches = 0;
  let externalLinksDetected = 0;
  let qualitySum = 0;

  const byLanguage: Record<string, number> = {};
  const byDeclaredLanguage: Record<string, number> = {};
  const byWebsite: Record<string, number> = {};
  const auditRecords: ProductAuditRecord[] = [];
  const capRecords = opts.includeRecordList !== false;

  for (const rec of records) {
    const p = rec.product;
    const effLang = rec.detectedLanguage || p.language || 'en';
    const declLang = rec.declaredLanguage || 'en';
    byLanguage[effLang] = (byLanguage[effLang] || 0) + 1;
    byDeclaredLanguage[declLang] = (byDeclaredLanguage[declLang] || 0) + 1;

    const assignedSites = Array.isArray(p.websiteVisibility) && p.websiteVisibility.length > 0
      ? p.websiteVisibility
      : p.websiteId
      ? [p.websiteId]
      : ['unassigned'];
    for (const s of assignedSites) {
      byWebsite[s] = (byWebsite[s] || 0) + 1;
    }

    const visibleNow = isProductVisibleOnWebsite(p, targetWebsite);
    const hasBrokenImg = Boolean(p.mainImage && brokenImageUrls.has(p.mainImage));
    const hasExtOnly = !rec.rawHasImage && rec.externalImagesRemoved.length > 0;
    const isDup =
      (nameCounts.get(p.productName.trim().toLowerCase()) || 0) > 1 ||
      (skuCounts.get((p.sku || '').trim().toLowerCase()) || 0) > 1;
    const isSearchable = visibleNow && rec.rawHasName && (p.searchTokens?.length || 0) > 0;

    if (rec.isPublishedInFirestore) totalPublishedInFirestore++;
    if (visibleNow) totalVisibleOnWebsite++;
    else failingVisibilityRules++;
    if (p.status !== 'active') inactiveProducts++;
    if (!isSearchable) excludedFromSearch++;

    if (!rec.rawHasDescription) missingDescriptions++;
    if (rec.rawShortDescriptionOnly) shortDescriptionsOnly++;
    if (!rec.rawHasImage) missingImages++;
    if (hasExtOnly) externalOnlyImages++;
    if (hasBrokenImg) brokenImages++;
    if (!rec.rawHasCategory) missingCategories++;
    if (rec.isStagingOrUncategorized) stagingOrUncategorized++;
    if (!rec.rawHasPrice) missingPrices++;
    if (!rec.rawHasSpecs) missingSpecifications++;
    if (!rec.rawHasBrand) missingBrands++;
    if (isDup) duplicateProducts++;
    if (!rec.rawHasWebsiteAssignment) notAssignedToWebsite++;
    if (rec.languageMismatch) languageMismatches++;
    if (rec.contentReport.hadExternalUrl || rec.contentReport.hadEmail || rec.contentReport.hadPhone || rec.externalImagesRemoved.length > 0) {
      externalLinksDetected++;
    }

    const imageQuality = rec.rawHasImage ? (hasBrokenImg ? 40 : (p.galleryImages?.length || 0) > 1 ? 100 : 80) : 0;
    const descriptionQuality = rec.rawHasDescription ? (rec.rawShortDescriptionOnly ? 55 : 100) : 0;
    const seoQuality = (rec.rawHasName ? 40 : 0) + (p.seoTitle ? 30 : 0) + (p.seoDescription ? 30 : 0);
    const categoryQuality = rec.rawHasCategory ? (rec.isStagingOrUncategorized ? 40 : 100) : 0;
    const specificationQuality = rec.rawHasSpecs ? 100 : 0;
    const visibilityQuality = (visibleNow ? 60 : 0) + (rec.rawHasWebsiteAssignment ? 40 : 15);
    const overallScore = Math.round(
      imageQuality * 0.2 +
        descriptionQuality * 0.25 +
        seoQuality * 0.15 +
        categoryQuality * 0.15 +
        specificationQuality * 0.15 +
        visibilityQuality * 0.1
    );
    qualitySum += overallScore;

    const hiddenReasons: string[] = [];
    if (!visibleNow) hiddenReasons.push(`Status is ${p.status} or filtered by website rules`);
    if (!rec.isPublishedInFirestore) hiddenReasons.push('Missing published/status="active" in Firestore');
    if (!rec.rawHasWebsiteAssignment) hiddenReasons.push('No websiteVisibility / websiteId field in Firestore');
    if (rec.languageMismatch) hiddenReasons.push(`Declared "${declLang}" but content is "${effLang}"`);

    const errorFlags: string[] = [];
    if (!rec.rawHasName) errorFlags.push('missing_name');
    if (!rec.rawHasDescription) errorFlags.push('missing_description');
    if (!rec.rawHasImage) errorFlags.push(hasExtOnly ? 'external_only_image' : 'missing_image');
    if (!rec.rawHasPrice) errorFlags.push('missing_price');
    if (rec.isStagingOrUncategorized) errorFlags.push('staging_or_uncategorized');
    if (!rec.rawHasSpecs) errorFlags.push('missing_specs');
    if (!rec.rawHasBrand) errorFlags.push('missing_brand');
    if (isDup) errorFlags.push('duplicate');
    if (rec.languageMismatch) errorFlags.push('language_mismatch');

    const ready =
      rec.rawHasName &&
      rec.rawHasDescription &&
      rec.rawHasPrice &&
      !rec.isStagingOrUncategorized &&
      visibleNow;
    if (ready) totalReadyForPublishing++;

    if (capRecords && auditRecords.length < 2500) {
      const suggestedCategory = suggestCategoryForProduct(p);
      const quality: ProductQualityScore = {
        imageQuality,
        descriptionQuality,
        seoQuality,
        categoryQuality,
        specificationQuality,
        visibilityQuality,
        overallScore,
      };
      auditRecords.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        declaredLanguage: declLang,
        detectedLanguage: effLang,
        effectiveLanguage: effLang,
        languageMismatch: rec.languageMismatch,
        categoryRaw: rec.rawCategoryString || 'uncategorized',
        categoryNormalized: p.categoryId,
        suggestedCategory,
        brandName: p.brandId || '',
        price: p.price,
        hasDescription: rec.rawHasDescription,
        shortDescriptionOnly: rec.rawShortDescriptionOnly,
        hasFirebaseImage: rec.rawHasImage,
        hasExternalOnlyImage: hasExtOnly,
        hasAnyImage: rec.rawHasImage || hasExtOnly,
        hasSpecifications: rec.rawHasSpecs,
        hasBrand: rec.rawHasBrand,
        hasPrice: rec.rawHasPrice,
        hasValidCategory: !rec.isStagingOrUncategorized,
        hasWebsiteAssignment: rec.rawHasWebsiteAssignment,
        isPublishedInFirestore: rec.isPublishedInFirestore,
        isVisibleOnWebsite: visibleNow,
        isSearchable,
        isDuplicate: isDup,
        hasExternalLinks:
          rec.contentReport.hadExternalUrl ||
          rec.contentReport.hadEmail ||
          rec.contentReport.hadPhone ||
          rec.externalImagesRemoved.length > 0,
        readyForPublishing: ready,
        needsReview: !ready || errorFlags.length > 0,
        hiddenReasons,
        errorFlags,
        quality,
      });
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    databaseTarget: opts.databaseTarget || '(default)',
    collectionName: opts.collectionName || 'products',
    totalInFirestore: records.length,
    totalPublishedInFirestore,
    totalVisibleOnWebsite,
    totalReadyForPublishing,
    missingDescriptions,
    shortDescriptionsOnly,
    missingImages,
    externalOnlyImages,
    brokenImages,
    missingCategories,
    stagingOrUncategorized,
    missingPrices,
    missingSpecifications,
    missingBrands,
    duplicateProducts,
    inactiveProducts,
    failingVisibilityRules,
    excludedFromSearch,
    notAssignedToWebsite,
    languageMismatches,
    externalLinksDetected,
    averageQualityScore: records.length > 0 ? Math.round(qualitySum / records.length) : 0,
    byLanguage,
    byDeclaredLanguage,
    byWebsite,
    records: auditRecords,
  };
}
