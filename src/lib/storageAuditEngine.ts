import {
  buildStorageMediaUrl,
  listStorageFolderObjects,
  STORAGE_BUCKET,
  type StorageFolderName,
  type StorageObjectMetadata,
} from './imageOptimizer';
import {
  classifyImagePriority,
  isRelativeFirebaseStoragePath,
} from './contentSanitizer';
import {
  getRecordedStorageDiagnostics,
  parseBucketAndPathFromInput,
  STORAGE_BUCKETS,
  type StorageAccessDiagnostic,
} from '../firebase';
import type { Banner, Brand, Category, Product } from '../types/ecommerce';

export const AUDIT_STORAGE_FOLDERS: StorageFolderName[] = [
  'products',
  'product-images',
  'images',
  'catalog',
  'media',
  'categories',
  'brands',
  'banners',
];

export interface StorageFolderStat {
  folder: StorageFolderName;
  fileCount: number;
  totalBytes: number;
  unusedCount: number;
  nonWebpCount: number;
  oversizedBytesCount: number;
}

export interface StorageScanSnapshot {
  scannedAt: string;
  bucket: string;
  scannedBuckets: string[];
  objects: StorageObjectMetadata[];
  folderStats: StorageFolderStat[];
  diagnostics: StorageAccessDiagnostic[];
  totalFiles: number;
  totalBytes: number;
}

export interface ImageQualityProbeResult {
  url: string;
  loadable: boolean;
  width: number;
  height: number;
  isLowResolution: boolean;
  isOversizedDimensions: boolean;
  isNonWebp: boolean;
  probedAt: string;
}

export interface UrlRepairCandidate {
  entityType: 'product' | 'category' | 'brand' | 'banner';
  entityId: string;
  sku?: string;
  label: string;
  field: string;
  originalUrl: string;
  repairedUrl: string;
  issueReason: string;
}

export interface ProductStorageMatchCandidate {
  productId: string;
  sku: string;
  productName: string;
  matchedBy: 'sku' | 'product_id' | 'slug' | 'name_tokens';
  confidence: number;
  suggestedMainImage: string;
  suggestedGalleryImages: string[];
  matchedPaths: string[];
}

export interface DuplicateImageGroup {
  groupId: string;
  matchType: 'identical_url' | 'identical_md5' | 'cross_product_reuse';
  key: string;
  url: string;
  sizeBytes?: number;
  references: Array<{ kind: 'product' | 'category' | 'brand' | 'banner' | 'storage'; id: string; label: string }>;
}

export interface ProductImageHealthFinding {
  productId: string;
  sku: string;
  productName: string;
  mainImage: string;
  galleryCount: number;
  issues: Array<
    | 'missing_main_image'
    | 'missing_gallery_images'
    | 'using_placeholder'
    | 'broken_image'
    | 'malformed_url'
    | 'low_resolution'
    | 'oversized_dimensions'
    | 'oversized_file'
    | 'non_webp'
    | 'missing_alt_text'
    | 'duplicate_image'
  >;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export interface CompleteStorageAuditReport {
  auditedAt: string;
  bucket: string;
  imageHealthScore: number;
  imageRecoverySuccessRate: number;
  totalStorageFiles: number;
  totalStorageBytes: number;
  totalProductImageRefs: number;
  productsWithImages: number;
  productsWithoutImages: number;
  productsMissingMainImage: number;
  productsMissingGalleryImages: number;
  productsUsingPlaceholder: number;
  brokenOrCorruptCount: number;
  malformedUrlCount: number;
  storageErrorsCount: number;
  permissionDeniedCount: number;
  unauthenticatedCount: number;
  firestoreMappingErrorsCount: number;
  lowResolutionCount: number;
  oversizedCount: number;
  nonWebpCount: number;
  missingAltCount: number;
  duplicateImagesCount: number;
  unusedStorageFilesCount: number;
  storageDiagnostics: StorageAccessDiagnostic[];
  folderBreakdown: StorageFolderStat[];
  unusedStorageFiles: StorageObjectMetadata[];
  duplicateGroups: DuplicateImageGroup[];
  urlRepairCandidates: UrlRepairCandidate[];
  productMatches: ProductStorageMatchCandidate[];
  productFindings: ProductImageHealthFinding[];
  categoriesMissingImages: Category[];
  brandsMissingLogos: Brand[];
  bannersMissingImages: Banner[];
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function scanAllStorageBuckets(
  maxPerFolder = 4000
): Promise<StorageScanSnapshot> {
  const folderTasks: Array<
    Promise<{ folder: StorageFolderName; bucket: string; items: StorageObjectMetadata[] }>
  > = [];

  for (const bucketInfo of STORAGE_BUCKETS) {
    for (const folder of AUDIT_STORAGE_FOLDERS) {
      folderTasks.push(
        listStorageFolderObjects(folder, maxPerFolder, bucketInfo)
          .then((items) => ({ folder, bucket: bucketInfo.bucket, items }))
          .catch(() => ({ folder, bucket: bucketInfo.bucket, items: [] }))
      );
    }
  }

  const folderResults = await Promise.all(folderTasks);

  const seenKeys = new Set<string>();
  const objects: StorageObjectMetadata[] = [];
  const byFolder = new Map<StorageFolderName, StorageObjectMetadata[]>();
  AUDIT_STORAGE_FOLDERS.forEach((f) => byFolder.set(f, []));

  for (const entry of folderResults) {
    for (const it of entry.items) {
      const key = `${it.bucket || entry.bucket}::${it.fullPath}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      objects.push(it);
      byFolder.get(entry.folder)?.push(it);
    }
  }

  const folderStats: StorageFolderStat[] = AUDIT_STORAGE_FOLDERS.map((folder) => {
    const items = byFolder.get(folder) || [];
    const totalBytes = items.reduce((sum, it) => sum + (it.sizeBytes || 0), 0);
    const nonWebpCount = items.filter(
      (it) => !/\.webp$/i.test(it.name) && it.contentType !== 'image/webp'
    ).length;
    const oversizedBytesCount = items.filter(
      (it) => (it.sizeBytes || 0) > 2 * 1024 * 1024
    ).length;
    return {
      folder,
      fileCount: items.length,
      totalBytes,
      unusedCount: 0,
      nonWebpCount,
      oversizedBytesCount,
    };
  });

  return {
    scannedAt: new Date().toISOString(),
    bucket: STORAGE_BUCKET,
    scannedBuckets: STORAGE_BUCKETS.map((b) => b.bucket),
    objects,
    folderStats,
    diagnostics: getRecordedStorageDiagnostics(),
    totalFiles: objects.length,
    totalBytes: objects.reduce((s, o) => s + (o.sizeBytes || 0), 0),
  };
}

/**
 * Extracts normalized storage object path from any Firebase/GCS URL or relative Storage path.
 */
export function extractStorageObjectPath(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const parsed = parseBucketAndPathFromInput(trimmed);
  return parsed.objectPath;
}

/**
 * Detects and repairs gs://, relative Storage paths, http://, double-encoded %252F,
 * unencoded slashes in /o/<path>, GCS path URLs, or missing ?alt=media into canonical
 * Firebase Storage HTTPS media URLs — STRICTLY PRESERVING valid Firebase download tokens (&token=...).
 */
export function detectAndRepairFirebaseImageUrl(rawUrl?: string | null): {
  needsRepair: boolean;
  repairedUrl: string;
  reason?: string;
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { needsRepair: false, repairedUrl: '' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('/assets/') || trimmed.startsWith('blob:')) {
    return { needsRepair: false, repairedUrl: trimmed };
  }

  const isRelPath = isRelativeFirebaseStoragePath(trimmed);
  const isFirebaseLike =
    isRelPath ||
    trimmed.startsWith('gs://') ||
    /firebasestorage\.googleapis\.com/i.test(trimmed) ||
    /\.firebasestorage\.app/i.test(trimmed) ||
    /\.appspot\.com/i.test(trimmed) ||
    /storage\.googleapis\.com\/(?:petsnow-aa844|opportune-proposal-08spf|ai-studio-)/i.test(trimmed) ||
    /storage\.cloud\.google\.com\/(?:petsnow-aa844|opportune-proposal-08spf|ai-studio-)/i.test(trimmed);

  if (!isFirebaseLike) {
    let repaired = trimmed;
    const reasons: string[] = [];
    if (repaired.startsWith('http://')) {
      repaired = `https://${repaired.slice('http://'.length)}`;
      reasons.push('upgraded http:// to https://');
    }
    if (/\s/.test(repaired)) {
      repaired = repaired.replace(/\s+/g, '%20');
      reasons.push('encoded whitespace in URL');
    }
    return {
      needsRepair: reasons.length > 0 && repaired !== trimmed,
      repairedUrl: repaired,
      reason: reasons.join(', ') || undefined,
    };
  }

  const { bucket, objectPath } = parseBucketAndPathFromInput(trimmed);
  if (!objectPath) {
    return { needsRepair: false, repairedUrl: trimmed };
  }

  // CRITICAL: Preserve existing Firebase Storage download token (&token=...) so private/tokenized rules keep working!
  let preservedToken: string | undefined;
  let hasUnencodedSlashInO = false;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      const tok = u.searchParams.get('token');
      if (tok && tok.trim()) preservedToken = tok.trim();
      const rawO = u.pathname.match(/\/o\/(.+)$/);
      if (rawO?.[1] && rawO[1].includes('/')) {
        hasUnencodedSlashInO = true;
      }
    } catch {
      // ignore
    }
  }

  const targetBucket = bucket || STORAGE_BUCKET;
  const canonical = buildStorageMediaUrl(objectPath, targetBucket, preservedToken);
  const reasons: string[] = [];
  if (isRelPath) reasons.push('relative Firebase Storage path');
  if (trimmed.startsWith('gs://')) reasons.push('gs:// URI');
  if (trimmed.startsWith('http://')) reasons.push('insecure http:// protocol');
  if (/%252f/i.test(trimmed)) reasons.push('double-encoded path');
  if (hasUnencodedSlashInO) reasons.push('unencoded object path slash');
  if (/storage\.(?:googleapis|cloud\.google)\.com/i.test(trimmed)) {
    reasons.push('non-CDN GCS host');
  }
  if (!trimmed.includes('alt=media') && !trimmed.startsWith('gs://') && !isRelPath) {
    reasons.push('missing alt=media query parameter');
  }

  const needsRepair = reasons.length > 0 && canonical !== trimmed;
  return {
    needsRepair,
    repairedUrl: needsRepair ? canonical : trimmed,
    reason: reasons.join(', ') || undefined,
  };
}

export function probeImageQuality(
  url: string,
  timeoutMs = 4500
): Promise<ImageQualityProbeResult> {
  const isNonWebp = !/\.webp(?:[?#]|$)/i.test(url) && !/format=webp/i.test(url);
  return new Promise((resolve) => {
    if (!url || typeof window === 'undefined') {
      resolve({
        url,
        loadable: false,
        width: 0,
        height: 0,
        isLowResolution: false,
        isOversizedDimensions: false,
        isNonWebp,
        probedAt: new Date().toISOString(),
      });
      return;
    }

    const img = new Image();
    const timer = window.setTimeout(() => {
      img.src = '';
      resolve({
        url,
        loadable: false,
        width: 0,
        height: 0,
        isLowResolution: false,
        isOversizedDimensions: false,
        isNonWebp,
        probedAt: new Date().toISOString(),
      });
    }, timeoutMs);

    img.onload = () => {
      window.clearTimeout(timer);
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      resolve({
        url,
        loadable: w > 0 && h > 0,
        width: w,
        height: h,
        isLowResolution: w > 0 && (w < 400 || h < 400),
        isOversizedDimensions: w > 4000 || h > 4000,
        isNonWebp,
        probedAt: new Date().toISOString(),
      });
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve({
        url,
        loadable: false,
        width: 0,
        height: 0,
        isLowResolution: false,
        isOversizedDimensions: false,
        isNonWebp,
        probedAt: new Date().toISOString(),
      });
    };

    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });
}

/**
 * Matches Storage files across /products/, /product-images/, /images/, /catalog/, /media/
 * to Firestore products missing images by SKU, normalized SKU, productId, barcode, slug, and name tokens.
 */
export function matchStorageImagesToProducts(
  products: Product[],
  storageObjects: StorageObjectMetadata[]
): ProductStorageMatchCandidate[] {
  const productImages = storageObjects.filter(
    (o) =>
      /^(?:products|product-images|images|catalog|media)\//i.test(o.fullPath) &&
      /\.(png|jpe?g|webp|gif|avif)$/i.test(o.name)
  );
  if (productImages.length === 0) return [];

  const matches: ProductStorageMatchCandidate[] = [];
  for (const p of products) {
    const hasMain = Boolean(p.mainImage && p.mainImage.trim());
    if (hasMain) continue;

    const skuClean = (p.sku || '').trim().toLowerCase();
    const skuAlpha = skuClean.replace(/[^a-z0-9]/g, '');
    const idClean = (p.productId || '').trim().toLowerCase();
    const barcodeClean = (p.barcode || p.gtin || '').trim().toLowerCase();
    const slugClean = (p.slug || '').trim().toLowerCase();
    const nameTokens = p.productName
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4);

    const matched: Array<{ obj: StorageObjectMetadata; score: number; by: ProductStorageMatchCandidate['matchedBy'] }> = [];

    for (const obj of productImages) {
      const pathLower = obj.fullPath.toLowerCase();
      const pathAlpha = pathLower.replace(/[^a-z0-9]/g, '');
      const segs = pathLower.split('/');
      if (
        skuClean &&
        skuClean.length >= 3 &&
        (segs.includes(skuClean) ||
          pathLower.includes(`/${skuClean}/`) ||
          obj.name.toLowerCase().startsWith(skuClean) ||
          (skuAlpha.length >= 4 && pathAlpha.includes(skuAlpha)))
      ) {
        matched.push({ obj, score: 98, by: 'sku' });
        continue;
      }
      if (barcodeClean && barcodeClean.length >= 6 && pathLower.includes(barcodeClean)) {
        matched.push({ obj, score: 96, by: 'sku' });
        continue;
      }
      if (idClean && idClean.length >= 4 && pathLower.includes(idClean)) {
        matched.push({ obj, score: 94, by: 'product_id' });
        continue;
      }
      if (slugClean && slugClean.length >= 5 && pathLower.includes(slugClean)) {
        matched.push({ obj, score: 88, by: 'slug' });
        continue;
      }
      if (nameTokens.length >= 2) {
        const hitCount = nameTokens.filter((t) => pathLower.includes(t)).length;
        if (hitCount >= Math.min(3, nameTokens.length)) {
          matched.push({ obj, score: 72 + Math.min(18, hitCount * 5), by: 'name_tokens' });
        }
      }
    }

    if (matched.length === 0) continue;

    matched.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return classifyImagePriority(a.obj.fullPath) - classifyImagePriority(b.obj.fullPath);
    });

    const sortedObjs = matched
      .filter((m) => m.score >= matched[0].score - 12)
      .map((m) => m.obj)
      .sort((a, b) => classifyImagePriority(a.fullPath) - classifyImagePriority(b.fullPath));

    const urls = Array.from(new Set(sortedObjs.map((o) => o.url))).slice(0, 24);
    matches.push({
      productId: p.productId,
      sku: p.sku,
      productName: p.productName,
      matchedBy: matched[0].by,
      confidence: matched[0].score,
      suggestedMainImage: urls[0],
      suggestedGalleryImages: urls,
      matchedPaths: sortedObjs.map((o) => o.fullPath),
    });
  }

  return matches.sort((a, b) => b.confidence - a.confidence);
}

export function runCompleteStorageAudit(params: {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  storageSnapshot: StorageScanSnapshot | null;
  qualityProbes: Map<string, ImageQualityProbeResult>;
}): CompleteStorageAuditReport {
  const { products, categories, brands, banners, storageSnapshot, qualityProbes } = params;
  const storageObjects = storageSnapshot?.objects || [];
  const storageByPath = new Map(storageObjects.map((o) => [o.fullPath, o]));
  const storageByUrl = new Map(storageObjects.map((o) => [o.url, o]));

  const referencedPaths = new Set<string>();
  const referencedUrls = new Set<string>();
  const urlRefs = new Map<
    string,
    Array<{ kind: 'product' | 'category' | 'brand' | 'banner' | 'storage'; id: string; label: string }>
  >();

  const registerRef = (
    url: string | undefined,
    kind: 'product' | 'category' | 'brand' | 'banner',
    id: string,
    label: string
  ) => {
    if (!url || !url.trim()) return;
    const clean = url.trim();
    referencedUrls.add(clean);
    const path = extractStorageObjectPath(clean);
    if (path) referencedPaths.add(path);
    const key = path || clean;
    urlRefs.set(key, [...(urlRefs.get(key) || []), { kind, id, label }]);
  };

  const urlRepairCandidates: UrlRepairCandidate[] = [];
  const checkRepair = (
    entityType: UrlRepairCandidate['entityType'],
    entityId: string,
    label: string,
    field: string,
    url: string | undefined,
    sku?: string
  ) => {
    if (!url || !url.trim()) return;
    const res = detectAndRepairFirebaseImageUrl(url);
    if (res.needsRepair) {
      urlRepairCandidates.push({
        entityType,
        entityId,
        sku,
        label,
        field,
        originalUrl: url,
        repairedUrl: res.repairedUrl,
        issueReason: res.reason || 'Malformed Firebase Storage URL',
      });
    }
  };

  let totalProductImageRefs = 0;
  let productsWithImages = 0;
  let productsMissingMainImage = 0;
  let productsMissingGalleryImages = 0;
  let productsUsingPlaceholder = 0;
  let brokenOrCorruptCount = 0;
  let lowResolutionCount = 0;
  let oversizedCount = 0;
  let nonWebpCount = 0;
  let missingAltCount = 0;

  const productFindings: ProductImageHealthFinding[] = [];

  for (const p of products) {
    const main = (p.mainImage || '').trim();
    const gallery = (p.galleryImages || []).filter((u) => Boolean(u && u.trim()));
    const allUrls = Array.from(
      new Set([
        main,
        ...gallery,
        ...(p.view360Images || []),
        ...(p.optimizedImages ? Object.values(p.optimizedImages) : []),
      ].filter((u): u is string => Boolean(u && u.trim())))
    );

    totalProductImageRefs += allUrls.length;
    allUrls.forEach((u) => registerRef(u, 'product', p.productId, `${p.sku} · ${p.productName}`));

    checkRepair('product', p.productId, p.productName, 'mainImage', p.mainImage, p.sku);
    gallery.forEach((gUrl, idx) =>
      checkRepair('product', p.productId, p.productName, `galleryImages[${idx}]`, gUrl, p.sku)
    );

    const issues: ProductImageHealthFinding['issues'] = [];
    if (!main) {
      productsMissingMainImage++;
      productsUsingPlaceholder++;
      issues.push('missing_main_image', 'using_placeholder');
    } else {
      productsWithImages++;
    }
    if (gallery.length < 2) {
      productsMissingGalleryImages++;
      issues.push('missing_gallery_images');
    }
    if (main && (!p.mainImageAlt || !p.mainImageAlt.trim() || p.mainImageAlt.trim() === p.productName.trim())) {
      missingAltCount++;
      issues.push('missing_alt_text');
    }

    const mainRepair = main ? detectAndRepairFirebaseImageUrl(main) : null;
    if (mainRepair?.needsRepair) {
      issues.push('malformed_url');
    }

    const mainPath = extractStorageObjectPath(main);
    const meta =
      (mainPath ? storageByPath.get(mainPath) : undefined) ||
      (main ? storageByUrl.get(main) : undefined);
    const probe = main ? qualityProbes.get(main) : undefined;

    if (probe && !probe.loadable) {
      brokenOrCorruptCount++;
      if (!main) {
        // already counted
      } else {
        productsUsingPlaceholder++;
      }
      issues.push('broken_image');
    }
    if (probe?.isLowResolution) {
      lowResolutionCount++;
      issues.push('low_resolution');
    }
    if (probe?.isOversizedDimensions || (meta && meta.sizeBytes > 2 * 1024 * 1024)) {
      oversizedCount++;
      issues.push(probe?.isOversizedDimensions ? 'oversized_dimensions' : 'oversized_file');
    }
    if (main && !/\.webp(?:[?#]|$)/i.test(main) && meta?.contentType !== 'image/webp') {
      nonWebpCount++;
      issues.push('non_webp');
    }

    if (issues.length > 0) {
      productFindings.push({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        mainImage: main,
        galleryCount: gallery.length,
        issues,
        width: probe?.width,
        height: probe?.height,
        sizeBytes: meta?.sizeBytes,
      });
    }
  }

  const categoriesMissingImages: Category[] = [];
  for (const c of categories) {
    if (!c.image || !c.image.trim()) {
      categoriesMissingImages.push(c);
    } else {
      registerRef(c.image, 'category', c.categoryId, c.categoryName);
      checkRepair('category', c.categoryId, c.categoryName, 'image', c.image);
    }
  }

  const brandsMissingLogos: Brand[] = [];
  for (const b of brands) {
    if (!b.logo || !b.logo.trim()) {
      brandsMissingLogos.push(b);
    } else {
      registerRef(b.logo, 'brand', b.brandId, b.brandName);
      checkRepair('brand', b.brandId, b.brandName, 'logo', b.logo);
    }
    if (b.banner && b.banner.trim()) {
      registerRef(b.banner, 'brand', b.brandId, `${b.brandName} Banner`);
      checkRepair('brand', b.brandId, b.brandName, 'banner', b.banner);
    }
  }

  const bannersMissingImages: Banner[] = [];
  for (const ban of banners) {
    if (!ban.image || !ban.image.trim()) {
      bannersMissingImages.push(ban);
    } else {
      const bannerDocId = ban.bannerId || ban.title || 'banner';
      registerRef(ban.image, 'banner', bannerDocId, ban.title);
      checkRepair('banner', bannerDocId, ban.title, 'image', ban.image);
    }
  }

  // Unused / Orphan Storage files
  const unusedStorageFiles = storageObjects.filter(
    (o) => !referencedPaths.has(o.fullPath) && !referencedUrls.has(o.url)
  );

  // Duplicate image clusters: identical URL/path reused across entities OR identical MD5 across Storage objects
  const duplicateGroups: DuplicateImageGroup[] = [];
  for (const [key, refs] of urlRefs.entries()) {
    const distinctEntityIds = new Set(refs.map((r) => `${r.kind}:${r.id}`));
    if (distinctEntityIds.size > 1) {
      const obj = storageByPath.get(key) || storageByUrl.get(key);
      duplicateGroups.push({
        groupId: `dup_ref_${key.slice(-32)}`,
        matchType: 'cross_product_reuse',
        key,
        url: obj?.url || (key.startsWith('http') ? key : buildStorageMediaUrl(key)),
        sizeBytes: obj?.sizeBytes,
        references: refs,
      });
    }
  }

  const md5Map = new Map<string, StorageObjectMetadata[]>();
  for (const obj of storageObjects) {
    if (obj.md5Hash) {
      md5Map.set(obj.md5Hash, [...(md5Map.get(obj.md5Hash) || []), obj]);
    }
  }
  for (const [md5, objs] of md5Map.entries()) {
    if (objs.length > 1) {
      duplicateGroups.push({
        groupId: `dup_md5_${md5.slice(0, 12)}`,
        matchType: 'identical_md5',
        key: md5,
        url: objs[0].url,
        sizeBytes: objs[0].sizeBytes,
        references: objs.map((o) => ({ kind: 'storage', id: o.fullPath, label: o.fullPath })),
      });
    }
  }

  const folderBreakdown: StorageFolderStat[] = (
    storageSnapshot?.folderStats ||
    AUDIT_STORAGE_FOLDERS.map((folder) => ({
      folder,
      fileCount: 0,
      totalBytes: 0,
      unusedCount: 0,
      nonWebpCount: 0,
      oversizedBytesCount: 0,
    }))
  ).map((stat) => ({
    ...stat,
    unusedCount: unusedStorageFiles.filter((u) => u.fullPath.startsWith(`${stat.folder}/`)).length,
  }));

  const productMatches = matchStorageImagesToProducts(products, storageObjects);

  const storageDiagnostics =
    storageSnapshot?.diagnostics && storageSnapshot.diagnostics.length > 0
      ? storageSnapshot.diagnostics
      : getRecordedStorageDiagnostics();
  const permissionDeniedCount = storageDiagnostics.filter(
    (d) => d.status === 'permission_denied'
  ).length;
  const unauthenticatedCount = storageDiagnostics.filter(
    (d) => d.status === 'unauthenticated'
  ).length;
  const storageErrorsCount = storageDiagnostics.filter((d) => d.status !== 'ok').length;
  const firestoreMappingErrorsCount =
    productsMissingMainImage + urlRepairCandidates.filter((c) => c.entityType === 'product').length;

  const totalProd = Math.max(1, products.length);
  const mainRatio = productsWithImages / totalProd;
  const loadableWithImages = Math.max(0, productsWithImages - brokenOrCorruptCount);
  const imageRecoverySuccessRate = Math.round((loadableWithImages / totalProd) * 100);
  const brokenPenalty = Math.min(25, (brokenOrCorruptCount / totalProd) * 100);
  const malformedPenalty = Math.min(15, (urlRepairCandidates.length / totalProd) * 50);
  const dupPenalty = Math.min(10, duplicateGroups.length * 0.5);
  const imageHealthScore = Math.max(
    0,
    Math.min(100, Math.round(mainRatio * 100 - brokenPenalty - malformedPenalty - dupPenalty))
  );

  return {
    auditedAt: new Date().toISOString(),
    bucket: STORAGE_BUCKET,
    imageHealthScore,
    imageRecoverySuccessRate,
    totalStorageFiles: storageObjects.length,
    totalStorageBytes: storageObjects.reduce((s, o) => s + (o.sizeBytes || 0), 0),
    totalProductImageRefs,
    productsWithImages,
    productsWithoutImages: productsMissingMainImage,
    productsMissingMainImage,
    productsMissingGalleryImages,
    productsUsingPlaceholder,
    brokenOrCorruptCount,
    malformedUrlCount: urlRepairCandidates.length,
    storageErrorsCount,
    permissionDeniedCount,
    unauthenticatedCount,
    firestoreMappingErrorsCount,
    lowResolutionCount,
    oversizedCount,
    nonWebpCount,
    missingAltCount,
    duplicateImagesCount: duplicateGroups.length,
    unusedStorageFilesCount: unusedStorageFiles.length,
    storageDiagnostics,
    folderBreakdown,
    unusedStorageFiles,
    duplicateGroups,
    urlRepairCandidates,
    productMatches,
    productFindings,
    categoriesMissingImages,
    brandsMissingLogos,
    bannersMissingImages,
  };
}
