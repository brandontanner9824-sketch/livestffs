import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  handleFirestoreError,
  OperationType,
  resolveFirebaseDownloadUrl,
} from '../firebase';
import {
  buildDynamicBrandsFromProducts,
  buildDynamicCategoriesFromProducts,
  getLocalizedProductCopy,
} from './catalogEnrichment';
import { normalizeFirestoreBrand, normalizeFirestoreCategory, normalizeFirestoreProduct } from './catalogNormalizer';
import { buildSearchTokens, slugify } from './catalogUtils';
import {
  classifyImagePriority,
  isApprovedFirebaseImageUrl,
  sanitizeProductText,
} from './contentSanitizer';
import {
  ALL_LANGUAGE_CODES,
  detectContentLanguage,
  type SupportedLanguage,
} from './i18n';
import {
  buildManagedProductDescription,
  formatManagedDescriptionsForFirestore,
} from './productDescriptionEngine';
import {
  detectAndRepairFirebaseImageUrl,
  extractStorageObjectPath,
  matchStorageImagesToProducts,
  probeImageQuality,
  scanAllStorageBuckets,
  type StorageScanSnapshot,
} from './storageAuditEngine';
import type { Brand, Category, Product } from '../types/ecommerce';

export const PETSNOW_SYNC_ENGINE_VERSION = 3;
const LOCAL_SYNC_CACHE_KEY = 'sfs_petsnow_sync_report_v3';

export type PetsnowSyncPhase =
  | 'idle'
  | 'discovering_collections'
  | 'scanning_storage_and_photos'
  | 'enriching_descriptions'
  | 'reconciling_catalogs'
  | 'committing_batches'
  | 'completed'
  | 'error';

export interface PetsnowSyncScopes {
  products: boolean;
  catalogs: boolean;
  photos: boolean;
  descriptions: boolean;
  includeSiblingCollections: boolean;
  probeLiveImages: boolean;
}

export const DEFAULT_SYNC_SCOPES: PetsnowSyncScopes = {
  products: true,
  catalogs: true,
  photos: true,
  descriptions: true,
  includeSiblingCollections: true,
  probeLiveImages: true,
};

export interface PetsnowSyncOptions {
  db: Firestore;
  primaryProductsCollection?: string;
  scopes?: Partial<PetsnowSyncScopes>;
  dryRun?: boolean;
  forceFullRefresh?: boolean;
  actorEmail?: string;
  existingStorageSnapshot?: StorageScanSnapshot | null;
  onProgress?: (progress: PetsnowSyncProgress) => void;
}

export interface PetsnowSyncProgress {
  phase: PetsnowSyncPhase;
  percent: number;
  message: string;
  processedCount: number;
  totalCount: number;
}

export interface PetsnowSyncDiffItem {
  id: string;
  entityType: 'product' | 'category' | 'brand';
  collectionName: string;
  docId: string;
  sku?: string;
  label: string;
  language?: string;
  changedFields: string[];
  actions: Array<
    | 'photo_verified'
    | 'photo_repaired'
    | 'photo_matched_storage'
    | 'photo_broken_replaced'
    | 'cover_backfilled'
    | 'short_desc_upgraded'
    | 'long_desc_upgraded'
    | 'specs_enriched'
    | 'seo_enriched'
    | 'catalog_created'
    | 'catalog_updated'
    | 'sibling_merged'
  >;
  beforePreview: Record<string, string>;
  afterPreview: Record<string, string>;
  payload: Record<string, unknown>;
}

export interface PetsnowSyncReport {
  syncVersion: number;
  mode: 'dry_run' | 'auto_delta' | 'manual_full';
  startedAt: string;
  completedAt: string;
  actorEmail: string;
  primaryCollection: string;
  collectionsScanned: string[];
  siblingProductsMerged: number;
  productsScanned: number;
  productsPlannedForUpdate: number;
  productsUpdated: number;
  productsSkippedHealthy: number;
  categoriesScanned: number;
  categoriesUpdated: number;
  brandsScanned: number;
  brandsUpdated: number;
  storageFilesScanned: number;
  photosVerified: number;
  photoUrlsRepaired: number;
  photosMatchedFromStorage: number;
  brokenPhotosReplaced: number;
  categoryCoversBackfilled: number;
  brandCoversBackfilled: number;
  descriptionsUpgraded: number;
  specsAndSeoEnriched: number;
  batchesCommitted: number;
  failedBatches: number;
  quotaExceeded: boolean;
  permissionDenied: boolean;
  errorMessage?: string;
  diffs: PetsnowSyncDiffItem[];
}

export interface PetsnowSyncCheckpoint {
  syncVersion: number;
  lastRunAt: string;
  lastRunBy: string;
  productsScanned: number;
  productsUpdated: number;
  categoriesUpdated: number;
  brandsUpdated: number;
  photosVerified: number;
  photosMatchedFromStorage: number;
  descriptionsUpgraded: number;
}

const SIBLING_PRODUCT_COLLECTIONS = [
  'import_staging',
  'import_staging_simple',
  'catalog',
  'items',
  'store_products',
];

export function loadCachedPetsnowSyncReport(): PetsnowSyncReport | null {
  try {
    const raw = localStorage.getItem(LOCAL_SYNC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PetsnowSyncReport;
    if (!parsed || typeof parsed.productsScanned !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedPetsnowSyncReport(report: PetsnowSyncReport): void {
  try {
    // Store compact summary + first 180 diffs to keep localStorage lean
    const compact: PetsnowSyncReport = {
      ...report,
      diffs: report.diffs.slice(0, 180).map((d) => ({
        ...d,
        payload: {},
      })),
    };
    localStorage.setItem(LOCAL_SYNC_CACHE_KEY, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

export async function readPetsnowSyncCheckpoint(
  targetDb: Firestore
): Promise<PetsnowSyncCheckpoint | null> {
  try {
    const snap = await getDoc(doc(targetDb, 'settings', 'catalog_sync_state'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<PetsnowSyncCheckpoint>;
    return {
      syncVersion: Number(data.syncVersion || 0),
      lastRunAt: String(data.lastRunAt || ''),
      lastRunBy: String(data.lastRunBy || ''),
      productsScanned: Number(data.productsScanned || 0),
      productsUpdated: Number(data.productsUpdated || 0),
      categoriesUpdated: Number(data.categoriesUpdated || 0),
      brandsUpdated: Number(data.brandsUpdated || 0),
      photosVerified: Number(data.photosVerified || 0),
      photosMatchedFromStorage: Number(data.photosMatchedFromStorage || 0),
      descriptionsUpgraded: Number(data.descriptionsUpgraded || 0),
    };
  } catch {
    return null;
  }
}

async function fetchAllCollectionDocs(
  targetDb: Firestore,
  collectionName: string,
  pageSize = 1000,
  maxPages = 100
): Promise<QueryDocumentSnapshot[]> {
  const docs: QueryDocumentSnapshot[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < maxPages; page++) {
    const q: Query<DocumentData> = cursor
      ? query(collection(targetDb, collectionName), startAfter(cursor), limit(pageSize))
      : query(collection(targetDb, collectionName), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    if (snap.empty) break;
    docs.push(...snap.docs);
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return docs;
}

function dedupeAndSortImages(urls: string[]): string[] {
  const valid = urls
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => Boolean(u) && isApprovedFirebaseImageUrl(u))
    .sort((a, b) => classifyImagePriority(a) - classifyImagePriority(b));

  const idxByPath = new Map<string, number>();
  const out: string[] = [];
  for (const u of valid) {
    const key = extractStorageObjectPath(u) || u;
    const existingIdx = idxByPath.get(key);
    if (existingIdx !== undefined) {
      // Prefer tokenized download URLs over non-tokenized ones for the same Storage object
      if (!/token=/i.test(out[existingIdx]) && /token=/i.test(u)) {
        out[existingIdx] = u;
      }
      continue;
    }
    idxByPath.set(key, out.length);
    out.push(u);
  }
  return out;
}

function resolveProductLanguage(raw: Record<string, unknown>, p: Product): SupportedLanguage {
  const declared = String(p.language || p.languageCode || raw.lang || raw.locale || '')
    .toLowerCase()
    .slice(0, 2);
  if (ALL_LANGUAGE_CODES.includes(declared as SupportedLanguage)) {
    return declared as SupportedLanguage;
  }
  const langResult = detectContentLanguage({
    declaredLanguage: declared || undefined,
    name: p.productName,
    category: p.categoryId,
    description: `${p.shortDescription || ''} ${p.longDescription || ''}`,
  });
  return langResult.effective;
}

function needsDescriptionUpgrade(text: string, minLength: number): {
  upgrade: boolean;
  hasViolation: boolean;
} {
  const trimmed = (text || '').trim();
  if (!trimmed) return { upgrade: true, hasViolation: false };
  const cleaned = sanitizeProductText(trimmed);
  const hasViolation = cleaned.removedItems.length > 0;
  if (hasViolation) return { upgrade: true, hasViolation: true };
  if (cleaned.cleaned.length < minLength) return { upgrade: true, hasViolation: false };
  return { upgrade: false, hasViolation: false };
}

function isQuotaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('resource-exhausted')
  );
}

function isPermissionError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

/**
 * Full Petsnow Firestore Synchronization Engine:
 * 1. Discovers all existing products across petsnow collections (paginated completely)
 * 2. Scans Firebase Storage buckets, verifies/repairs URLs, matches missing product photos
 * 3. Safely enriches missing fields & upgrades thin descriptions (backing up raw originals)
 * 4. Reconciles 4-level categories & brands and backfills missing category/brand cover photos
 * 5. Commits chunked safe-merge batches (`merge: true`, <= 150 ops/batch) + checkpoint doc
 */
export async function runPetsnowCatalogSync(
  options: PetsnowSyncOptions
): Promise<PetsnowSyncReport> {
  const startedAt = new Date().toISOString();
  const targetDb = options.db;
  const primaryCollection = options.primaryProductsCollection || 'products';
  const scopes: PetsnowSyncScopes = { ...DEFAULT_SYNC_SCOPES, ...(options.scopes || {}) };
  const dryRun = Boolean(options.dryRun);
  const forceFullRefresh = Boolean(options.forceFullRefresh);
  const mode: PetsnowSyncReport['mode'] = dryRun
    ? 'dry_run'
    : forceFullRefresh
    ? 'manual_full'
    : 'auto_delta';

  const emit = (
    phase: PetsnowSyncPhase,
    percent: number,
    message: string,
    processedCount = 0,
    totalCount = 0
  ) => {
    options.onProgress?.({ phase, percent, message, processedCount, totalCount });
  };

  const report: PetsnowSyncReport = {
    syncVersion: PETSNOW_SYNC_ENGINE_VERSION,
    mode,
    startedAt,
    completedAt: startedAt,
    actorEmail: options.actorEmail || 'system',
    primaryCollection,
    collectionsScanned: [],
    siblingProductsMerged: 0,
    productsScanned: 0,
    productsPlannedForUpdate: 0,
    productsUpdated: 0,
    productsSkippedHealthy: 0,
    categoriesScanned: 0,
    categoriesUpdated: 0,
    brandsScanned: 0,
    brandsUpdated: 0,
    storageFilesScanned: 0,
    photosVerified: 0,
    photoUrlsRepaired: 0,
    photosMatchedFromStorage: 0,
    brokenPhotosReplaced: 0,
    categoryCoversBackfilled: 0,
    brandCoversBackfilled: 0,
    descriptionsUpgraded: 0,
    specsAndSeoEnriched: 0,
    batchesCommitted: 0,
    failedBatches: 0,
    quotaExceeded: false,
    permissionDenied: false,
    diffs: [],
  };

  try {
    // =========================================================================
    // STAGE 1: DISCOVER ALL EXISTING PETSNOW PRODUCTS, CATEGORIES & BRANDS
    // =========================================================================
    emit('discovering_collections', 8, `Reading all products from petsnow (${primaryCollection})...`);

    const primaryDocs = await fetchAllCollectionDocs(targetDb, primaryCollection);
    report.collectionsScanned.push(primaryCollection);

    const rawByDocId = new Map<
      string,
      { docId: string; raw: Record<string, unknown>; fromSibling: boolean; sourceCollection: string }
    >();
    const existingSkuLangKeys = new Set<string>();

    for (const d of primaryDocs) {
      const data = d.data() as Record<string, unknown>;
      rawByDocId.set(d.id, {
        docId: d.id,
        raw: data,
        fromSibling: false,
        sourceCollection: primaryCollection,
      });
      const sku = String(data.sku ?? data.SKU ?? data.code ?? d.id).trim().toLowerCase();
      const lang = String(data.language ?? data.languageCode ?? 'en').toLowerCase().slice(0, 2);
      if (sku) existingSkuLangKeys.add(`${sku}::${lang}`);
    }

    // Discover sibling petsnow collections (e.g. import_staging, catalog) for any unmerged records
    if (scopes.includeSiblingCollections) {
      for (const colName of SIBLING_PRODUCT_COLLECTIONS) {
        if (colName === primaryCollection) continue;
        try {
          const siblingDocs = await fetchAllCollectionDocs(targetDb, colName, 500, 10);
          if (siblingDocs.length === 0) continue;
          report.collectionsScanned.push(colName);
          for (const d of siblingDocs) {
            const data = d.data() as Record<string, unknown>;
            const sku = String(data.sku ?? data.SKU ?? data.code ?? d.id).trim().toLowerCase();
            const lang = String(data.language ?? data.languageCode ?? 'en').toLowerCase().slice(0, 2);
            const composite = `${sku}::${lang}`;
            if (!rawByDocId.has(d.id) && !existingSkuLangKeys.has(composite)) {
              rawByDocId.set(d.id, {
                docId: d.id,
                raw: data,
                fromSibling: true,
                sourceCollection: colName,
              });
              existingSkuLangKeys.add(composite);
              report.siblingProductsMerged++;
            }
          }
        } catch {
          // Sibling collection absent or restricted — skip cleanly
        }
      }
    }

    // Load live categories & brands from petsnow Firestore
    let rawCategoriesDocs: QueryDocumentSnapshot[] = [];
    let rawBrandsDocs: QueryDocumentSnapshot[] = [];
    try {
      rawCategoriesDocs = await fetchAllCollectionDocs(targetDb, 'categories', 1000, 10);
      report.collectionsScanned.push('categories');
    } catch {
      // categories collection may be empty or absent
    }
    try {
      rawBrandsDocs = await fetchAllCollectionDocs(targetDb, 'brands', 1000, 10);
      report.collectionsScanned.push('brands');
    } catch {
      // brands collection may be empty or absent
    }

    const existingCategoriesMap = new Map<string, { docId: string; raw: Record<string, unknown>; cat: Category }>();
    for (const d of rawCategoriesDocs) {
      const raw = d.data() as Record<string, unknown>;
      const cat = normalizeFirestoreCategory(d.id, raw);
      existingCategoriesMap.set(cat.categoryId, { docId: d.id, raw, cat });
    }
    report.categoriesScanned = existingCategoriesMap.size;

    const existingBrandsMap = new Map<string, { docId: string; raw: Record<string, unknown>; brand: Brand }>();
    for (const d of rawBrandsDocs) {
      const raw = d.data() as Record<string, unknown>;
      const brand = normalizeFirestoreBrand(d.id, raw);
      existingBrandsMap.set(brand.brandId, { docId: d.id, raw, brand });
    }
    report.brandsScanned = existingBrandsMap.size;

    const normalizedEntries = Array.from(rawByDocId.values()).map((entry) => ({
      ...entry,
      normalized: normalizeFirestoreProduct(entry.docId, entry.raw),
    }));
    report.productsScanned = normalizedEntries.length;

    const categoryLookup = new Map<string, Category>();
    existingCategoriesMap.forEach((v, k) => categoryLookup.set(k, v.cat));
    const brandLookup = new Map<string, Brand>();
    existingBrandsMap.forEach((v, k) => brandLookup.set(k, v.brand));

    // =========================================================================
    // STAGE 2: SCAN FIREBASE STORAGE & VERIFY / MATCH PRODUCT PHOTOS
    // =========================================================================
    let storageSnapshot: StorageScanSnapshot | null = options.existingStorageSnapshot || null;
    if (scopes.photos) {
      emit(
        'scanning_storage_and_photos',
        24,
        `Scanning petsnow Firebase Storage folders & matching photos for ${normalizedEntries.length} products...`,
        0,
        normalizedEntries.length
      );
      if (!storageSnapshot) {
        try {
          storageSnapshot = await scanAllStorageBuckets(4000);
        } catch {
          storageSnapshot = null;
        }
      }
      report.storageFilesScanned = storageSnapshot?.totalFiles || 0;
    }

    // Build SKU/slug/id storage matches for all products (including products with sparse galleries)
    const storageMatchesByProductId = new Map<
      string,
      { mainImage: string; galleryImages: string[]; matchedBy: string }
    >();

    if (scopes.photos && storageSnapshot && storageSnapshot.objects.length > 0) {
      // 1. Match products completely missing mainImage via existing matcher
      const missingMainProducts = normalizedEntries
        .map((e) => e.normalized.product)
        .filter((p) => !p.mainImage || !p.mainImage.trim());
      const missingMatches = matchStorageImagesToProducts(
        missingMainProducts,
        storageSnapshot.objects
      );
      for (const m of missingMatches) {
        storageMatchesByProductId.set(m.productId, {
          mainImage: m.suggestedMainImage,
          galleryImages: m.suggestedGalleryImages,
          matchedBy: m.matchedBy,
        });
      }

      // 2. Also index Storage product folders by normalized SKU / folder segment for gallery enrichment
      const imageObjects = storageSnapshot.objects.filter(
        (o) =>
          /^(?:products|product-images|images|catalog|media)\//i.test(o.fullPath) &&
          /\.(png|jpe?g|webp|gif|avif)$/i.test(o.name)
      );
      const objectsByToken = new Map<string, string[]>();
      for (const obj of imageObjects) {
        if (!obj.url) continue;
        const segs = obj.fullPath.split('/').filter(Boolean);
        // e.g. products/<SKU>/image.jpg -> segs[1] is SKU
        if (segs.length >= 3) {
          const folderKey = segs[1].trim().toLowerCase();
          if (folderKey.length >= 3) {
            const list = objectsByToken.get(folderKey) || [];
            list.push(obj.url);
            objectsByToken.set(folderKey, list);
            const alpha = folderKey.replace(/[^a-z0-9]/g, '');
            if (alpha.length >= 4 && alpha !== folderKey) {
              const aList = objectsByToken.get(alpha) || [];
              aList.push(obj.url);
              objectsByToken.set(alpha, aList);
            }
          }
        }
      }

      for (const entry of normalizedEntries) {
        const p = entry.normalized.product;
        if (storageMatchesByProductId.has(p.productId)) continue;
        const keys = [p.sku, p.productId, p.slug, p.barcode, p.gtin, p.supplierSku]
          .map((k) => String(k || '').trim().toLowerCase())
          .filter((k) => k.length >= 3);
        for (const k of keys) {
          const found = objectsByToken.get(k) || objectsByToken.get(k.replace(/[^a-z0-9]/g, ''));
          if (found && found.length > 0) {
            const sorted = dedupeAndSortImages(found);
            if (sorted.length > 0) {
              storageMatchesByProductId.set(p.productId, {
                mainImage: sorted[0],
                galleryImages: sorted,
                matchedBy: 'storage_folder',
              });
              break;
            }
          }
        }
      }
    }

    // Optional live browser image probe on unique mainImage URLs (bounded concurrency, fast timeout)
    const brokenUrlSet = new Set<string>();
    const verifiedUrlSet = new Set<string>();
    if (scopes.photos && scopes.probeLiveImages && typeof window !== 'undefined') {
      const uniqueMainUrls = Array.from(
        new Set(
          normalizedEntries
            .map((e) => e.normalized.product.mainImage)
            .filter((u): u is string => Boolean(u && u.trim()))
        )
      ).slice(0, forceFullRefresh ? 450 : 120);

      const chunkSize = 12;
      for (let i = 0; i < uniqueMainUrls.length; i += chunkSize) {
        const batch = uniqueMainUrls.slice(i, i + chunkSize);
        const results = await Promise.all(batch.map((u) => probeImageQuality(u, 3200)));
        for (const r of results) {
          if (r.loadable) {
            verifiedUrlSet.add(r.url);
          } else {
            brokenUrlSet.add(r.url);
          }
        }
        emit(
          'scanning_storage_and_photos',
          24 + Math.round(((i + batch.length) / Math.max(1, uniqueMainUrls.length)) * 18),
          `Verifying live product photos (${Math.min(i + batch.length, uniqueMainUrls.length)}/${uniqueMainUrls.length})...`,
          Math.min(i + batch.length, uniqueMainUrls.length),
          uniqueMainUrls.length
        );
      }
    }

    // =========================================================================
    // STAGE 3: SAFE NON-DESTRUCTIVE PRODUCT, PHOTO & DESCRIPTION PLANNING
    // =========================================================================
    emit(
      'enriching_descriptions',
      45,
      `Planning safe-merge updates for ${normalizedEntries.length} petsnow products...`,
      0,
      normalizedEntries.length
    );

    const effectiveUpdatedProducts: Product[] = [];
    const productDiffs: PetsnowSyncDiffItem[] = [];

    for (let idx = 0; idx < normalizedEntries.length; idx++) {
      const { docId, raw, fromSibling, normalized } = normalizedEntries[idx];
      const p = normalized.product;
      const lang = resolveProductLanguage(raw, p);
      const rawSyncVer = Number(raw.syncVersion || 0);

      const actions = new Set<PetsnowSyncDiffItem['actions'][number]>();
      const changedFields: string[] = [];
      const beforePreview: Record<string, string> = {};
      const afterPreview: Record<string, string> = {};
      const patch: Record<string, unknown> = {};

      if (fromSibling) {
        // Carry over all sanitized existing fields from sibling collection into primary products collection
        Object.assign(patch, raw);
        actions.add('sibling_merged');
        changedFields.push('mergedFromSibling');
      }

      // ---- 3A. PHOTO VERIFICATION, URL REPAIR & STORAGE MATCHING ----
      let finalMainImage = p.mainImage || '';
      let finalGallery = [...(p.galleryImages || [])];

      if (scopes.photos) {
        const rawMain = String(raw.mainImage ?? raw.image ?? raw.imageUrl ?? '').trim();
        const repairedRaw = rawMain ? detectAndRepairFirebaseImageUrl(rawMain) : null;
        if (repairedRaw?.needsRepair && repairedRaw.repairedUrl) {
          finalMainImage = repairedRaw.repairedUrl;
          actions.add('photo_repaired');
          report.photoUrlsRepaired++;
        }

        // Resolve SDK download URL if a Storage path/URL failed live probe
        if (finalMainImage && brokenUrlSet.has(finalMainImage)) {
          const resolved = await resolveFirebaseDownloadUrl(finalMainImage);
          if (resolved && resolved !== finalMainImage) {
            finalMainImage = resolved;
            actions.add('photo_repaired');
            report.photoUrlsRepaired++;
          }
        }

        // Merge Storage folder matches (backfills missing mainImage OR adds extra gallery photos)
        const storageMatch = storageMatchesByProductId.get(p.productId);
        if (storageMatch) {
          const mergedGallery = dedupeAndSortImages([
            ...(finalMainImage && !brokenUrlSet.has(finalMainImage) ? [finalMainImage] : []),
            ...finalGallery.filter((u) => !brokenUrlSet.has(u)),
            ...storageMatch.galleryImages,
          ]);
          if (mergedGallery.length > 0) {
            if (!finalMainImage || brokenUrlSet.has(finalMainImage)) {
              if (brokenUrlSet.has(finalMainImage)) {
                actions.add('photo_broken_replaced');
                report.brokenPhotosReplaced++;
              }
              finalMainImage = mergedGallery[0];
              actions.add('photo_matched_storage');
              report.photosMatchedFromStorage++;
            } else if (mergedGallery.length > finalGallery.length) {
              actions.add('photo_matched_storage');
              report.photosMatchedFromStorage++;
            }
            finalGallery = mergedGallery;
          }
        } else if (finalMainImage && brokenUrlSet.has(finalMainImage)) {
          // Try promoting first working gallery image if mainImage broke
          const fallbackWorking = finalGallery.find(
            (u) => u !== finalMainImage && !brokenUrlSet.has(u) && isApprovedFirebaseImageUrl(u)
          );
          if (fallbackWorking) {
            finalMainImage = fallbackWorking;
            actions.add('photo_broken_replaced');
            report.brokenPhotosReplaced++;
          }
        }

        if (finalMainImage) {
          finalGallery = dedupeAndSortImages([finalMainImage, ...finalGallery]);
          if (verifiedUrlSet.has(finalMainImage) || isApprovedFirebaseImageUrl(finalMainImage)) {
            report.photosVerified++;
          }
        }

        const existingMainInDoc = String(raw.mainImage || '').trim();
        const existingGalleryInDoc = Array.isArray(raw.galleryImages)
          ? (raw.galleryImages as unknown[]).filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))
          : [];

        if (finalMainImage && finalMainImage !== existingMainInDoc) {
          patch.mainImage = finalMainImage;
          beforePreview.mainImage = existingMainInDoc || '(missing)';
          afterPreview.mainImage = finalMainImage;
          changedFields.push('mainImage');
          if (!actions.size) actions.add('photo_verified');
        }
        if (
          finalGallery.length > 0 &&
          (finalGallery.length !== existingGalleryInDoc.length ||
            finalGallery.some((u, i) => existingGalleryInDoc[i] !== u))
        ) {
          patch.galleryImages = finalGallery;
          changedFields.push('galleryImages');
        }
        if (finalMainImage && !String(raw.mainImageAlt || '').trim()) {
          patch.mainImageAlt = p.productName;
          changedFields.push('mainImageAlt');
        }
      }

      // ---- 3B. SAFE DESCRIPTION, SPECIFICATIONS & SEO ENRICHMENT ----
      let finalShort = p.shortDescription || '';
      let finalLong = p.longDescription || '';
      let finalHighlights = p.highlights || [];
      let finalSpecs = p.specifications || {};

      if (scopes.descriptions || scopes.products) {
        const catName = categoryLookup.get(p.categoryId)?.categoryName;
        const subName = p.subcategoryId ? categoryLookup.get(p.subcategoryId)?.categoryName : undefined;
        const brandName = p.brandId ? brandLookup.get(p.brandId)?.brandName || '' : '';

        const productWithPhoto: Product = {
          ...p,
          language: lang,
          mainImage: finalMainImage,
          galleryImages: finalGallery,
        };

        const localizedCopy = getLocalizedProductCopy(productWithPhoto, lang, catName, subName);
        const managed = buildManagedProductDescription({
          product: productWithPhoto,
          localizedCopy,
          brandName,
          categoryName: localizedCopy.localizedCategoryName || catName || '',
          subcategoryName: localizedCopy.localizedSubcategoryName || subName || '',
        });
        const formatted = formatManagedDescriptionsForFirestore(managed);

        if (scopes.descriptions) {
          const rawShortDoc = String(raw.shortDescription ?? raw.short_description ?? '').trim();
          const rawLongDoc = String(
            raw.longDescription ?? raw.description ?? raw.long_description ?? ''
          ).trim();

          const shortCheck = needsDescriptionUpgrade(rawShortDoc, 120);
          if (shortCheck.upgrade && formatted.shortDescription.length > rawShortDoc.length) {
            if (rawShortDoc && !raw.originalShortDescription) {
              patch.originalShortDescription = rawShortDoc;
            }
            patch.shortDescription = formatted.shortDescription;
            finalShort = formatted.shortDescription;
            beforePreview.shortDescription = rawShortDoc ? `${rawShortDoc.slice(0, 90)}...` : '(missing)';
            afterPreview.shortDescription = `${formatted.shortDescription.slice(0, 110)}...`;
            changedFields.push('shortDescription');
            actions.add('short_desc_upgraded');
          }

          const longCheck = needsDescriptionUpgrade(rawLongDoc, 300);
          if (longCheck.upgrade && formatted.longDescription.length > rawLongDoc.length) {
            if (rawLongDoc && !raw.originalLongDescription) {
              patch.originalLongDescription = rawLongDoc;
            }
            patch.longDescription = formatted.longDescription;
            finalLong = formatted.longDescription;
            beforePreview.longDescription = rawLongDoc ? `${rawLongDoc.slice(0, 90)}...` : '(missing)';
            afterPreview.longDescription = `${formatted.longDescription.slice(0, 110)}...`;
            changedFields.push('longDescription');
            actions.add('long_desc_upgraded');
          }

          if (actions.has('short_desc_upgraded') || actions.has('long_desc_upgraded')) {
            report.descriptionsUpgraded++;
          }

          // Enrich highlights if missing or < 3
          const existingHighlights = Array.isArray(raw.highlights)
            ? (raw.highlights as unknown[]).filter((h): h is string => typeof h === 'string' && Boolean(h.trim()))
            : [];
          if (existingHighlights.length < 3 && formatted.highlights.length >= 3) {
            patch.highlights = formatted.highlights;
            finalHighlights = formatted.highlights;
            changedFields.push('highlights');
            actions.add('specs_enriched');
          }
        }

        if (scopes.products) {
          // Fill missing core structural metadata without overwriting existing production values
          if (!String(raw.slug || '').trim() && p.slug) {
            patch.slug = p.slug;
            changedFields.push('slug');
          }
          if (!String(raw.language || '').trim()) {
            patch.language = lang;
            changedFields.push('language');
          }
          if (!String(raw.categoryId || '').trim() && p.categoryId && p.categoryId !== 'uncategorized') {
            patch.categoryId = p.categoryId;
            changedFields.push('categoryId');
          }
          if (
            (!Array.isArray(raw.categoryPath) || raw.categoryPath.length === 0) &&
            p.categoryPath &&
            p.categoryPath.length > 0
          ) {
            patch.categoryPath = p.categoryPath;
            changedFields.push('categoryPath');
          }
          if (!String(raw.brandId || '').trim() && p.brandId) {
            patch.brandId = p.brandId;
            changedFields.push('brandId');
          }

          // Merge missing specification keys from managed specification tables
          const existingSpecsObj =
            raw.specifications && typeof raw.specifications === 'object' && !Array.isArray(raw.specifications)
              ? ({ ...(raw.specifications as Record<string, string>) })
              : {};
          let specsAdded = false;
          for (const table of managed.specificationTables) {
            for (const row of table.rows) {
              if (row.label && row.value && !existingSpecsObj[row.label]) {
                existingSpecsObj[row.label] = row.value;
                specsAdded = true;
              }
            }
          }
          if (specsAdded && Object.keys(existingSpecsObj).length > Object.keys(raw.specifications || {}).length) {
            patch.specifications = existingSpecsObj;
            finalSpecs = existingSpecsObj;
            changedFields.push('specifications');
            actions.add('specs_enriched');
          }

          // SEO Title & Meta Description (non-destructive: fill when missing or weak)
          const existingSeoTitle = String(raw.seoTitle || '').trim();
          const generatedSeoTitle = `${localizedCopy.productName}${brandName ? ` | ${brandName}` : ''}`.slice(0, 68);
          if (existingSeoTitle.length < 15 && generatedSeoTitle.length >= 15) {
            patch.seoTitle = generatedSeoTitle;
            changedFields.push('seoTitle');
            actions.add('seo_enriched');
          }

          const existingSeoDesc = String(raw.seoDescription || '').trim();
          const generatedSeoDesc = (localizedCopy.shortDescription || finalShort || localizedCopy.productName)
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 158);
          if (existingSeoDesc.length < 60 && generatedSeoDesc.length >= 60) {
            patch.seoDescription = generatedSeoDesc;
            changedFields.push('seoDescription');
            actions.add('seo_enriched');
          }

          // Search tokens refresh if missing
          if (!Array.isArray(raw.searchTokens) || raw.searchTokens.length < 3) {
            const tokens = buildSearchTokens({
              productName: p.productName,
              sku: p.sku || p.productId,
              barcode: p.barcode,
              brandName,
              tags: [catName, subName, ...(p.tags || [])].filter(Boolean) as string[],
            });
            if (tokens.length > 0) {
              patch.searchTokens = tokens;
              changedFields.push('searchTokens');
            }
          }

          if (actions.has('specs_enriched') || actions.has('seo_enriched')) {
            report.specsAndSeoEnriched++;
          }
        }
      }

      const mergedProduct: Product = {
        ...p,
        language: lang,
        mainImage: finalMainImage,
        galleryImages: finalGallery,
        shortDescription: finalShort,
        longDescription: finalLong,
        highlights: finalHighlights,
        specifications: finalSpecs,
      };
      effectiveUpdatedProducts.push(mergedProduct);

      // Only schedule a Firestore write if real changes exist (or forced refresh needs syncVersion stamp)
      const hasRealDelta = changedFields.length > 0;
      const needsVersionStamp = forceFullRefresh && rawSyncVer < PETSNOW_SYNC_ENGINE_VERSION;

      if (hasRealDelta || needsVersionStamp) {
        patch.syncVersion = PETSNOW_SYNC_ENGINE_VERSION;
        patch.lastEnrichedAt = serverTimestamp();
        patch.updatedAt = serverTimestamp();

        productDiffs.push({
          id: `product::${docId}`,
          entityType: 'product',
          collectionName: primaryCollection,
          docId,
          sku: p.sku,
          label: p.productName || p.sku || docId,
          language: lang,
          changedFields: changedFields.length > 0 ? changedFields : ['syncVersion'],
          actions: Array.from(actions),
          beforePreview,
          afterPreview,
          payload: patch,
        });
      } else {
        report.productsSkippedHealthy++;
      }

      if (idx % 120 === 0) {
        emit(
          'enriching_descriptions',
          45 + Math.round((idx / Math.max(1, normalizedEntries.length)) * 22),
          `Audited & enriched ${idx}/${normalizedEntries.length} products...`,
          idx,
          normalizedEntries.length
        );
      }
    }

    // =========================================================================
    // STAGE 4: RECONCILE CATALOGS / CATEGORIES & BRANDS + COVER PHOTO BACKFILL
    // =========================================================================
    const catalogDiffs: PetsnowSyncDiffItem[] = [];

    if (scopes.catalogs) {
      emit('reconciling_catalogs', 70, 'Reconciling categories, brands & backfilling missing cover photos...');

      // Map verified product images by categoryId / categoryPath / brandId
      const bestPhotoByCategory = new Map<string, string>();
      const productCountByCategory = new Map<string, number>();
      const bestPhotoByBrand = new Map<string, string>();
      const productCountByBrand = new Map<string, number>();

      for (const prod of effectiveUpdatedProducts) {
        const verifiedImg =
          prod.mainImage && isApprovedFirebaseImageUrl(prod.mainImage) && !brokenUrlSet.has(prod.mainImage)
            ? prod.mainImage
            : '';
        const catIds = new Set<string>(
          [prod.categoryId, prod.subcategoryId, prod.departmentId, ...(prod.categoryPath || [])]
            .filter((c): c is string => Boolean(c && c !== 'uncategorized'))
        );
        catIds.forEach((cid) => {
          productCountByCategory.set(cid, (productCountByCategory.get(cid) || 0) + 1);
          if (verifiedImg && !bestPhotoByCategory.has(cid)) {
            bestPhotoByCategory.set(cid, verifiedImg);
          }
        });

        if (prod.brandId) {
          productCountByBrand.set(prod.brandId, (productCountByBrand.get(prod.brandId) || 0) + 1);
          if (verifiedImg && !bestPhotoByBrand.has(prod.brandId)) {
            bestPhotoByBrand.set(prod.brandId, verifiedImg);
          }
        }
      }

      // Derived categories from all live products
      const derivedCategories = buildDynamicCategoriesFromProducts(effectiveUpdatedProducts);
      const allCategoryCandidates = new Map<string, Category>();
      derivedCategories.forEach((c) => allCategoryCandidates.set(c.categoryId, c));
      existingCategoriesMap.forEach((v, k) => allCategoryCandidates.set(k, v.cat));

      for (const [catId, cat] of allCategoryCandidates.entries()) {
        if (!catId || catId === 'uncategorized') continue;
        const existing = existingCategoriesMap.get(catId);
        const raw = existing?.raw || {};
        const docId = existing?.docId || catId;

        const patch: Record<string, unknown> = {};
        const changedFields: string[] = [];
        const actions: PetsnowSyncDiffItem['actions'] = [];
        const beforePreview: Record<string, string> = {};
        const afterPreview: Record<string, string> = {};

        const liveCount = productCountByCategory.get(catId) || 0;
        const currentImg = String(raw.image || cat.image || '').trim();
        const repairedImg = currentImg ? detectAndRepairFirebaseImageUrl(currentImg) : null;
        const coverCandidate = bestPhotoByCategory.get(catId) || '';

        if (!existing) {
          patch.categoryId = cat.categoryId;
          patch.categoryName = cat.categoryName;
          patch.slug = cat.slug || slugify(cat.categoryName);
          patch.parentCategory = cat.parentCategory || null;
          patch.level = cat.level || 1;
          patch.fullPath = cat.fullPath || cat.slug || slugify(cat.categoryName);
          patch.sortOrder = cat.sortOrder || 100;
          patch.status = 'active';
          patch.featured = Boolean(cat.featured || liveCount >= 5);
          patch.popular = Boolean(cat.popular || liveCount >= 8);
          patch.description =
            cat.description ||
            `Explore ${cat.categoryName} products with live specifications, verified photography, and direct availability.`;
          if (coverCandidate) {
            patch.image = coverCandidate;
            actions.push('cover_backfilled');
            report.categoryCoversBackfilled++;
          }
          patch.productCount = liveCount;
          patch.updatedAt = serverTimestamp();
          actions.push('catalog_created');
          changedFields.push('categoryCreated', ...(coverCandidate ? ['image'] : []));
        } else {
          if (repairedImg?.needsRepair && repairedImg.repairedUrl) {
            patch.image = repairedImg.repairedUrl;
            beforePreview.image = currentImg;
            afterPreview.image = repairedImg.repairedUrl;
            changedFields.push('image');
            actions.push('photo_repaired');
            report.photoUrlsRepaired++;
          } else if (scopes.photos && !currentImg && coverCandidate) {
            patch.image = coverCandidate;
            beforePreview.image = '(missing cover)';
            afterPreview.image = coverCandidate;
            changedFields.push('image');
            actions.push('cover_backfilled');
            report.categoryCoversBackfilled++;
          }

          if (!String(raw.slug || '').trim()) {
            patch.slug = cat.slug || slugify(cat.categoryName);
            changedFields.push('slug');
          }
          if (!String(raw.description || '').trim()) {
            patch.description = `Browse ${cat.categoryName} products with verified imagery, technical specifications, and real-time stock.`;
            changedFields.push('description');
          }
          if (Number(raw.productCount || -1) !== liveCount) {
            patch.productCount = liveCount;
            changedFields.push('productCount');
          }

          if (changedFields.length > 0) {
            patch.updatedAt = serverTimestamp();
            actions.push('catalog_updated');
          }
        }

        if (changedFields.length > 0) {
          catalogDiffs.push({
            id: `category::${docId}`,
            entityType: 'category',
            collectionName: 'categories',
            docId,
            label: cat.categoryName || catId,
            changedFields,
            actions,
            beforePreview,
            afterPreview,
            payload: patch,
          });
        }
      }

      // Derived brands from all live products
      const derivedBrands = buildDynamicBrandsFromProducts(effectiveUpdatedProducts);
      const allBrandCandidates = new Map<string, Brand>();
      derivedBrands.forEach((b) => allBrandCandidates.set(b.brandId, b));
      existingBrandsMap.forEach((v, k) => allBrandCandidates.set(k, v.brand));

      for (const [brandId, brand] of allBrandCandidates.entries()) {
        if (!brandId) continue;
        const existing = existingBrandsMap.get(brandId);
        const raw = existing?.raw || {};
        const docId = existing?.docId || brandId;

        const patch: Record<string, unknown> = {};
        const changedFields: string[] = [];
        const actions: PetsnowSyncDiffItem['actions'] = [];
        const beforePreview: Record<string, string> = {};
        const afterPreview: Record<string, string> = {};

        const liveCount = productCountByBrand.get(brandId) || 0;
        const currentLogo = String(raw.logo || brand.logo || '').trim();
        const repairedLogo = currentLogo ? detectAndRepairFirebaseImageUrl(currentLogo) : null;
        const brandCover = bestPhotoByBrand.get(brandId) || '';

        if (!existing) {
          patch.brandId = brand.brandId;
          patch.brandName = brand.brandName;
          patch.slug = brand.slug || slugify(brand.brandName);
          patch.status = 'active';
          patch.featured = Boolean(brand.featured || liveCount >= 3);
          patch.description =
            brand.description ||
            `Official ${brand.brandName} product catalog with verified specifications and live availability.`;
          if (brandCover) {
            patch.logo = brandCover;
            actions.push('cover_backfilled');
            report.brandCoversBackfilled++;
          }
          patch.productCount = liveCount;
          patch.updatedAt = serverTimestamp();
          actions.push('catalog_created');
          changedFields.push('brandCreated', ...(brandCover ? ['logo'] : []));
        } else {
          if (repairedLogo?.needsRepair && repairedLogo.repairedUrl) {
            patch.logo = repairedLogo.repairedUrl;
            beforePreview.logo = currentLogo;
            afterPreview.logo = repairedLogo.repairedUrl;
            changedFields.push('logo');
            actions.push('photo_repaired');
            report.photoUrlsRepaired++;
          } else if (scopes.photos && !currentLogo && brandCover) {
            patch.logo = brandCover;
            beforePreview.logo = '(missing brand image)';
            afterPreview.logo = brandCover;
            changedFields.push('logo');
            actions.push('cover_backfilled');
            report.brandCoversBackfilled++;
          }

          if (!String(raw.slug || '').trim()) {
            patch.slug = brand.slug || slugify(brand.brandName);
            changedFields.push('slug');
          }
          if (!String(raw.description || '').trim()) {
            patch.description = `Explore genuine ${brand.brandName} products, specifications, and live inventory.`;
            changedFields.push('description');
          }
          if (Number(raw.productCount || -1) !== liveCount) {
            patch.productCount = liveCount;
            changedFields.push('productCount');
          }

          if (changedFields.length > 0) {
            patch.updatedAt = serverTimestamp();
            actions.push('catalog_updated');
          }
        }

        if (changedFields.length > 0) {
          catalogDiffs.push({
            id: `brand::${docId}`,
            entityType: 'brand',
            collectionName: 'brands',
            docId,
            label: brand.brandName || brandId,
            changedFields,
            actions,
            beforePreview,
            afterPreview,
            payload: patch,
          });
        }
      }
    }

    const allDiffs = [...productDiffs, ...catalogDiffs];
    report.productsPlannedForUpdate = productDiffs.length;
    report.diffs = allDiffs;

    // =========================================================================
    // STAGE 5: COMMIT CHUNKED SAFE-MERGE BATCHES TO PETSNOW FIRESTORE
    // =========================================================================
    if (!dryRun && allDiffs.length > 0) {
      const BATCH_SIZE = 150;
      const totalBatches = Math.ceil(allDiffs.length / BATCH_SIZE);

      for (let i = 0; i < allDiffs.length; i += BATCH_SIZE) {
        const chunk = allDiffs.slice(i, i + BATCH_SIZE);
        const batchNum = Math.floor(i / BATCH_SIZE) + 1;
        emit(
          'committing_batches',
          76 + Math.round((batchNum / Math.max(1, totalBatches)) * 20),
          `Saving safe-merge batch ${batchNum}/${totalBatches} (${Math.min(i + chunk.length, allDiffs.length)}/${allDiffs.length} docs)...`,
          Math.min(i + chunk.length, allDiffs.length),
          allDiffs.length
        );

        try {
          const batch = writeBatch(targetDb);
          for (const diff of chunk) {
            batch.set(doc(targetDb, diff.collectionName, diff.docId), diff.payload, {
              merge: true,
            });
          }
          await batch.commit();
          report.batchesCommitted++;
          for (const diff of chunk) {
            if (diff.entityType === 'product') report.productsUpdated++;
            if (diff.entityType === 'category') report.categoriesUpdated++;
            if (diff.entityType === 'brand') report.brandsUpdated++;
          }
        } catch (err) {
          report.failedBatches++;
          if (isQuotaError(err)) {
            report.quotaExceeded = true;
            report.errorMessage =
              'Firestore daily write quota exceeded. Already committed batches are safely persisted; quota resets daily at midnight Pacific.';
            break;
          }
          if (isPermissionError(err)) {
            report.permissionDenied = true;
            report.errorMessage =
              'Firestore write permissions denied. Sign in with an authorized petsnow administrator account to persist updates in place.';
            try {
              handleFirestoreError(err, OperationType.WRITE, chunk[0]?.collectionName || primaryCollection);
            } catch {
              // logged cleanly by handleFirestoreError
            }
            break;
          }
          report.errorMessage =
            err instanceof Error ? err.message : 'Batch write failed during catalog synchronization.';
        }

        // Yield briefly to keep mobile UI responsive between batches
        await new Promise((r) => window.setTimeout(r, 35));
      }
    }

    // Write compact single sync checkpoint document if we committed successfully
    if (!dryRun && !report.permissionDenied && !report.quotaExceeded) {
      try {
        const checkpoint: PetsnowSyncCheckpoint = {
          syncVersion: PETSNOW_SYNC_ENGINE_VERSION,
          lastRunAt: new Date().toISOString(),
          lastRunBy: report.actorEmail,
          productsScanned: report.productsScanned,
          productsUpdated: report.productsUpdated,
          categoriesUpdated: report.categoriesUpdated,
          brandsUpdated: report.brandsUpdated,
          photosVerified: report.photosVerified,
          photosMatchedFromStorage: report.photosMatchedFromStorage,
          descriptionsUpgraded: report.descriptionsUpgraded,
        };
        await setDoc(doc(targetDb, 'settings', 'catalog_sync_state'), checkpoint, { merge: true });
      } catch {
        // Optional checkpoint write — non-fatal if settings path is restricted
      }
    }

    report.completedAt = new Date().toISOString();
    saveCachedPetsnowSyncReport(report);

    emit(
      report.errorMessage ? 'error' : 'completed',
      100,
      report.errorMessage
        ? report.errorMessage
        : dryRun
        ? `Dry-run complete: ${productDiffs.length} products and ${catalogDiffs.length} catalog records ready for safe merge.`
        : `Sync complete: ${report.productsUpdated} products, ${report.categoriesUpdated} categories, and ${report.brandsUpdated} brands updated safely in petsnow Firestore.`,
      allDiffs.length,
      allDiffs.length
    );

    return report;
  } catch (err) {
    report.completedAt = new Date().toISOString();
    report.quotaExceeded = isQuotaError(err);
    report.permissionDenied = isPermissionError(err);
    report.errorMessage =
      err instanceof Error ? err.message : 'Unexpected error while synchronizing petsnow Firestore.';
    emit('error', 100, report.errorMessage, 0, 0);
    return report;
  }
}
