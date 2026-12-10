import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FolderSearch,
  Globe,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { handleFirestoreError, OperationType } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  AVAILABLE_WEBSITES,
  isProductVisibleOnWebsite,
  testImageLoadable,
  validateCatalogProducts,
  type NormalizedProductRecord,
} from '../../lib/catalogNormalizer';
import { buildSearchTokens, formatCurrency } from '../../lib/catalogUtils';
import {
  listProductStorageAssets,
  uploadOptimizedProductImageSet,
  type StorageAssetItem,
} from '../../lib/imageOptimizer';
import { PetsnowFullSyncPanel } from './PetsnowFullSyncPanel';
import type {
  Brand,
  Category,
  Product,
  ProductStatus,
  ValidationIssueType,
} from '../../types/ecommerce';

interface ImportSyncDashboardProps {
  records: NormalizedProductRecord[];
  allCategories: Category[];
  allBrands: Brand[];
  categoryMap: Map<string, Category>;
  brandMap: Map<string, Brand>;
  onEditProduct: (product: Product) => void;
  onNotice: (msg: string) => void;
}

const ISSUE_LABELS: Record<ValidationIssueType, string> = {
  missing_name: 'Missing Name',
  missing_price: 'Missing Price',
  missing_image: 'Missing Image',
  missing_category: 'Missing Category',
  duplicate_sku: 'Duplicate SKU',
  duplicate_product_id: 'Duplicate Product ID',
  broken_image: 'Broken Image Link',
  external_image_removed: 'External Image Removed',
  external_content_cleaned: 'External Content Cleaned',
  manual_review_required: 'Manual Review Required',
};

export function ImportSyncDashboard({
  records,
  allCategories,
  allBrands,
  categoryMap,
  brandMap,
  onEditProduct,
  onNotice,
}: ImportSyncDashboardProps) {
  const {
    activeWebsiteId,
    setActiveWebsiteId,
    activeDatabaseId,
    activeDb,
    switchFirestoreDatabase,
    activeProductsCollection,
    switchProductsCollection,
    storageProductGroups,
    storageScanLoading,
    refreshStorageProducts,
    connectStorageProductsToFirestore,
    lastSyncedAt,
  } = useStore();

  const [dbIdInput, setDbIdInput] = useState(activeDatabaseId);
  const [collectionInput, setCollectionInput] = useState(activeProductsCollection);
  const [busy, setBusy] = useState(false);
  const [scanProgress, setScanProgress] = useState('');
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set());
  const [issueFilter, setIssueFilter] = useState<'all' | ValidationIssueType>('all');
  const [searchFilter, setSearchFilter] = useState('');

  // Storage browser & multi-size WebP optimizer state
  const [storageFolder, setStorageFolder] = useState('products');
  const [storageAssets, setStorageAssets] = useState<StorageAssetItem[]>([]);
  const [storageLoading, setStorageLoading] = useState(false);
  const [targetAssignProductId, setTargetAssignProductId] = useState('');

  // Multi-store & multi-category bulk assignment state
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [assignWebsiteIds, setAssignWebsiteIds] = useState<string[]>(['suppliesforsales']);
  const [assignStoreStatusSite, setAssignStoreStatusSite] = useState('suppliesforsales');
  const [assignStoreStatusVal, setAssignStoreStatusVal] = useState<ProductStatus>('active');
  const [assignStoreCatId, setAssignStoreCatId] = useState('');
  const [assignCategoryIds, setAssignCategoryIds] = useState<string[]>([]);
  const [flagHomepage, setFlagHomepage] = useState(false);
  const [flagFeatured, setFlagFeatured] = useState(false);
  const [flagTrending, setFlagTrending] = useState(false);
  const [flagBestSeller, setFlagBestSeller] = useState(false);
  const [flagClearance, setFlagClearance] = useState(false);
  const [flagSeasonal, setFlagSeasonal] = useState(false);

  const summary = useMemo(
    () => validateCatalogProducts(records, brokenUrls),
    [records, brokenUrls]
  );

  const qcMetrics = useMemo(() => {
    let withExternalUrls = 0;
    let withEmails = 0;
    let withPhones = 0;
    let withSupplierRefs = 0;
    let cleanedSuccessfully = 0;
    let needsManualReview = 0;

    const urlToSkus = new Map<string, string[]>();

    for (const rec of records) {
      const r = rec.contentReport;
      if (r.hadExternalUrl) withExternalUrls++;
      if (r.hadEmail) withEmails++;
      if (r.hadPhone) withPhones++;
      if (r.hadSupplierRef) withSupplierRefs++;
      if (r.cleanedSuccessfully) cleanedSuccessfully++;
      if (r.needsManualReview) needsManualReview++;

      const seenOnProduct = new Set<string>();
      const allImgs = [rec.product.mainImage, ...(rec.product.galleryImages || [])].filter(
        (u): u is string => typeof u === 'string' && u.length > 0
      );
      for (const u of allImgs) {
        if (seenOnProduct.has(u)) continue;
        seenOnProduct.add(u);
        urlToSkus.set(u, [...(urlToSkus.get(u) || []), rec.product.sku]);
      }
    }

    const duplicateImages = Array.from(urlToSkus.entries())
      .filter(([, skus]) => skus.length > 1)
      .map(([url, skus]) => ({ url, skus }));

    return {
      withExternalUrls,
      withEmails,
      withPhones,
      withSupplierRefs,
      cleanedSuccessfully,
      needsManualReview,
      duplicateImages,
    };
  }, [records]);

  const storeCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const store of AVAILABLE_WEBSITES) {
      map[store.websiteId] = records.filter((r) =>
        isProductVisibleOnWebsite(r.product, store.websiteId)
      ).length;
    }
    return map;
  }, [records]);

  const filteredIssues = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return summary.issues.filter((issue) => {
      if (issueFilter !== 'all' && issue.issueType !== issueFilter) return false;
      if (!q) return true;
      return (
        issue.productName.toLowerCase().includes(q) ||
        issue.sku.toLowerCase().includes(q) ||
        issue.productId.toLowerCase().includes(q)
      );
    });
  }, [summary.issues, issueFilter, searchFilter]);

  const productsMissingImages = useMemo(
    () => records.filter((r) => !r.rawHasImage).map((r) => r.product),
    [records]
  );

  const filteredCatalogForAssign = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return records
      .map((r) => r.product)
      .filter((p) => {
        if (!q) return true;
        return (
          p.productName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.productId.toLowerCase().includes(q)
        );
      })
      .slice(0, 100);
  }, [records, searchFilter]);

  const handleScanImageLinks = async () => {
    const urls = Array.from(
      new Set(
        records
          .map((r) => r.product.mainImage)
          .filter((u): u is string => Boolean(u && u.trim()))
      )
    );
    if (urls.length === 0) {
      onNotice('No product mainImage URLs found to scan.');
      return;
    }
    setBusy(true);
    const nextBroken = new Set<string>();
    const chunkSize = 8;
    for (let i = 0; i < urls.length; i += chunkSize) {
      const slice = urls.slice(i, i + chunkSize);
      setScanProgress(`Testing image links ${Math.min(i + chunkSize, urls.length)} / ${urls.length}...`);
      const results = await Promise.all(
        slice.map(async (url) => ({ url, ok: await testImageLoadable(url, 4500) }))
      );
      results.forEach((r) => {
        if (!r.ok) nextBroken.add(r.url);
      });
    }
    setBrokenUrls(nextBroken);
    setScanProgress('');
    setBusy(false);
    onNotice(
      `Image scan finished across ${urls.length} unique URLs: ${nextBroken.size} broken link(s) detected.`
    );
  };

  const handleExportValidationCsv = () => {
    const headers = ['productId', 'sku', 'productName', 'issueType', 'detail'];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = summary.issues.map((i) =>
      [i.productId, i.sku, i.productName, ISSUE_LABELS[i.issueType], i.detail].map(esc).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `petsnow-aa844-validation-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRebuildSearchIndex = async () => {
    if (records.length === 0) return;
    setBusy(true);
    setScanProgress('Rebuilding Firestore searchTokens...');
    try {
      let updated = 0;
      const chunkSize = 350;
      for (let i = 0; i < records.length; i += chunkSize) {
        const batch = writeBatch(activeDb);
        const slice = records.slice(i, i + chunkSize);
        for (const rec of slice) {
          const p = rec.product;
          const brandName = p.brandId ? brandMap.get(p.brandId)?.brandName || p.brandId : '';
          const catNames = (p.categoryIds || [p.categoryId])
            .map((cid) => categoryMap.get(cid)?.categoryName || '')
            .filter(Boolean);
          const tokens = buildSearchTokens({
            productName: p.productName,
            sku: p.sku,
            barcode: p.barcode,
            brandName,
            tags: [...(p.tags || []), ...catNames],
          });
          batch.update(doc(activeDb, activeProductsCollection, p.productId), {
            searchTokens: tokens,
            updatedAt: serverTimestamp(),
          });
          updated++;
        }
        await batch.commit();
      }
      onNotice(`Search index rebuilt for ${updated} live products in petsnow-aa844.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/searchIndex`);
    } finally {
      setScanProgress('');
      setBusy(false);
    }
  };

  const handleApplySafeEnrichment = async () => {
    const needsEnrichment = records.filter(
      (r) =>
        !r.product.slug ||
        !r.product.shortDescription ||
        !r.product.searchTokens ||
        r.product.searchTokens.length === 0 ||
        !r.product.categoryId
    );
    if (needsEnrichment.length === 0) {
      onNotice('All scanned products already have valid slugs, descriptions, and search tokens.');
      return;
    }
    setBusy(true);
    try {
      const chunkSize = 350;
      let count = 0;
      for (let i = 0; i < needsEnrichment.length; i += chunkSize) {
        const batch = writeBatch(activeDb);
        for (const rec of needsEnrichment.slice(i, i + chunkSize)) {
          const p = rec.product;
          const brandName = p.brandId ? brandMap.get(p.brandId)?.brandName || p.brandId : '';
          batch.update(doc(activeDb, activeProductsCollection, p.productId), {
            slug: p.slug,
            categoryId: p.categoryId,
            shortDescription: p.shortDescription || 'No Description Available',
            searchTokens:
              p.searchTokens && p.searchTokens.length > 0
                ? p.searchTokens
                : buildSearchTokens({
                    productName: p.productName,
                    sku: p.sku,
                    barcode: p.barcode,
                    brandName,
                    tags: p.tags,
                  }),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        await batch.commit();
      }
      onNotice(`Applied non-destructive enrichment to ${count} existing product record(s).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/enrichment`);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAllStorageSkus = async (status: 'active' | 'pending_review') => {
    setBusy(true);
    setScanProgress(
      `Connecting ${storageProductGroups.length} Storage /products/ SKU folders into Firestore (${activeProductsCollection})...`
    );
    try {
      const res = await connectStorageProductsToFirestore(status);
      onNotice(
        `Synced Storage /products/ into "${activeProductsCollection}": ${res.created} created (${status}), ${res.updated} image record(s) linked, zero duplicates.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${activeProductsCollection}/storageSync`);
    } finally {
      setScanProgress('');
      setBusy(false);
    }
  };

  const handleScanStorage = async () => {
    setStorageLoading(true);
    try {
      const assets = await listProductStorageAssets(storageFolder.trim() || 'products', 100);
      setStorageAssets(assets);
      onNotice(
        `Scanned gs://petsnow-aa844.firebasestorage.app/${storageFolder || 'products'}: ${assets.length} file(s) found.`
      );
    } catch (err) {
      onNotice(
        err instanceof Error
          ? `Storage scan failed: ${err.message}`
          : 'Unable to list Firebase Storage /products/ folder.'
      );
    } finally {
      setStorageLoading(false);
    }
  };

  const handleExportQcCsv = () => {
    const headers = [
      'productId',
      'sku',
      'productName',
      'hadExternalUrl',
      'hadEmail',
      'hadPhone',
      'hadSupplierRef',
      'descriptionRebuilt',
      'cleanedSuccessfully',
      'needsManualReview',
      'flaggedFields',
      'removedItems',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = records
      .filter(
        (r) =>
          r.contentReport.hadExternalUrl ||
          r.contentReport.hadEmail ||
          r.contentReport.hadPhone ||
          r.contentReport.hadSupplierRef ||
          r.contentReport.descriptionRebuilt ||
          r.contentReport.needsManualReview
      )
      .map((r) => {
        const c = r.contentReport;
        return [
          c.productId,
          c.sku,
          c.productName,
          c.hadExternalUrl,
          c.hadEmail,
          c.hadPhone,
          c.hadSupplierRef,
          c.descriptionRebuilt,
          c.cleanedSuccessfully,
          c.needsManualReview,
          c.flaggedFields.join('; '),
          c.removedItems.join(' | '),
        ]
          .map(esc)
          .join(',');
      });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplies-for-sales-content-cleanup-qc.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePersistCleanedContentToFirestore = async () => {
    const targets = records.filter(
      (r) =>
        r.contentReport.hadExternalUrl ||
        r.contentReport.hadEmail ||
        r.contentReport.hadPhone ||
        r.contentReport.hadSupplierRef ||
        r.contentReport.descriptionRebuilt ||
        r.externalImagesRemoved.length > 0
    );
    if (targets.length === 0) {
      onNotice('All live Firestore products already pass clean-up checks.');
      return;
    }
    setBusy(true);
    setScanProgress(`Persisting scrubbed native content across ${targets.length} Firestore product(s)...`);
    try {
      const chunkSize = 250;
      let count = 0;
      for (let i = 0; i < targets.length; i += chunkSize) {
        const batch = writeBatch(activeDb);
        for (const rec of targets.slice(i, i + chunkSize)) {
          const p = rec.product;
          batch.update(doc(activeDb, activeProductsCollection, p.productId), {
            productName: p.productName.slice(0, 240),
            shortDescription: (p.shortDescription || '').slice(0, 600),
            longDescription: (p.longDescription || '').slice(0, 10000),
            highlights: (p.highlights || []).slice(0, 20),
            warranty: (p.warranty || '').slice(0, 240),
            shippingInfo: (p.shippingInfo || '').slice(0, 400),
            returnInfo: (p.returnInfo || '').slice(0, 400),
            mainImage: p.mainImage || '',
            galleryImages: (p.galleryImages || []).slice(0, 24),
            specifications: p.specifications || {},
            attributes: p.attributes || {},
            tags: (p.tags || []).slice(0, 25),
            seoTitle: (p.seoTitle || '').slice(0, 160),
            seoDescription: (p.seoDescription || '').slice(0, 320),
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        await batch.commit();
      }
      onNotice(`Persisted cleaned native copy & approved Firebase media for ${count} product(s).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/cleanupPersist`);
    } finally {
      setScanProgress('');
      setBusy(false);
    }
  };

  const handleUploadOptimizedToProduct = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStorageLoading(true);
    try {
      const targetId = targetAssignProductId || productsMissingImages[0]?.productId;
      const set = await uploadOptimizedProductImageSet(file, targetId || 'optimized');
      setStorageAssets((prev) => [
        { fullPath: `products/${targetId || 'optimized'}/card`, name: file.name, url: set.card },
        ...prev,
      ]);
      if (targetId) {
        await updateDoc(doc(activeDb, activeProductsCollection, targetId), {
          mainImage: set.detail,
          galleryImages: [set.detail, set.retina, set.homepage, set.card].slice(0, 24),
          updatedAt: serverTimestamp(),
        });
        onNotice(
          `Generated 7 WebP variants (Thumbnail/Category/Card/Mobile/Homepage/Detail/Retina) + original and linked to product ${targetId}.`
        );
      } else {
        onNotice('Uploaded 7 WebP image variants + original to /products/ in Firebase Storage.');
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Optimized upload failed.');
    } finally {
      setStorageLoading(false);
    }
  };

  const handleAttachStorageAssetToProduct = async (assetUrl: string) => {
    const targetId = targetAssignProductId || productsMissingImages[0]?.productId;
    if (!targetId) {
      onNotice('Select a target product first to attach this Storage image.');
      return;
    }
    setBusy(true);
    try {
      await updateDoc(doc(activeDb, activeProductsCollection, targetId), {
        mainImage: assetUrl,
        updatedAt: serverTimestamp(),
      });
      onNotice(`Attached Storage image to product ${targetId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/${targetId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAssignStoresAndCollections = async () => {
    if (selectedProductIds.length === 0) {
      onNotice('Select one or more products in the assignment table first.');
      return;
    }
    setBusy(true);
    try {
      const batch = writeBatch(activeDb);
      for (const pid of selectedProductIds) {
        const existing = records.find((r) => r.product.productId === pid)?.product;
        if (!existing) continue;

        const nextWebsiteStatus = {
          ...(existing.websiteStatus || {}),
          [assignStoreStatusSite]: assignStoreStatusVal,
        };
        const nextWebsiteCategory = {
          ...(existing.websiteCategory || {}),
          ...(assignStoreCatId ? { [assignStoreStatusSite]: assignStoreCatId } : {}),
        };
        const mergedCategoryIds =
          assignCategoryIds.length > 0
            ? Array.from(new Set([existing.categoryId, ...assignCategoryIds].filter(Boolean)))
            : existing.categoryIds || [existing.categoryId];

        const updates: Record<string, unknown> = {
          websiteVisibility: assignWebsiteIds,
          websiteId: assignWebsiteIds[0] || 'suppliesforsales',
          websiteStatus: nextWebsiteStatus,
          ...(Object.keys(nextWebsiteCategory).length > 0
            ? { websiteCategory: nextWebsiteCategory }
            : {}),
          categoryIds: mergedCategoryIds,
          featured: flagFeatured || Boolean(existing.featured),
          homepageFeatured: flagHomepage || Boolean(existing.homepageFeatured),
          trending: flagTrending || Boolean(existing.trending),
          bestSeller: flagBestSeller || Boolean(existing.bestSeller),
          clearance: flagClearance || Boolean(existing.clearance),
          seasonal: flagSeasonal || Boolean(existing.seasonal),
          updatedAt: serverTimestamp(),
        };

        batch.update(doc(activeDb, activeProductsCollection, pid), updates);
      }
      await batch.commit();
      onNotice(
        `Updated multi-store visibility, category mapping, and homepage collections for ${selectedProductIds.length} product(s).`
      );
      setSelectedProductIds([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/multiStoreAssign`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Unified Petsnow Firestore Full Catalog, Photo & Description Sync Console */}
      <PetsnowFullSyncPanel
        allProducts={records.map((r) => r.product)}
        onEditProduct={onEditProduct}
        onNotice={onNotice}
      />

      {/* Connection & Multi-Store Live Switcher Header */}
      <section className="bg-slate-950 text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Database className="w-4 h-4" />
            <span>Live Cloud Sync · Firebase Project petsnow-aa844</span>
          </div>
          <h2 className="font-display text-xl font-bold">
            Product Import, Validation & Multi-Store Publishing Engine
          </h2>
          <p className="text-xs text-slate-300 font-mono-tabular">
            Bucket: petsnow-aa844.firebasestorage.app · Last Sync:{' '}
            {new Date(lastSyncedAt).toLocaleString()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
            <Globe className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-xs text-slate-400">Preview Store:</span>
            <select
              aria-label="Preview multi-store catalog"
              value={activeWebsiteId}
              onChange={(e) => {
                setActiveWebsiteId(e.target.value);
                onNotice(`Switched storefront view to ${e.target.value}.`);
              }}
              className="bg-transparent text-xs font-semibold text-white focus:outline-none"
            >
              {AVAILABLE_WEBSITES.map((w) => (
                <option key={w.websiteId} value={w.websiteId} className="text-slate-900">
                  {w.name} ({storeCounts[w.websiteId] || 0})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleRebuildSearchIndex}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Rebuild Search Index</span>
          </button>
        </div>
      </section>

      {scanProgress && (
        <div className="p-3 bg-blue-50 border border-blue-200 text-blue-900 text-xs font-medium rounded-lg font-mono-tabular">
          {scanProgress}
        </div>
      )}

      {/* Firestore Source Connector & Storage SKU Sync */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Firestore Source Connector & Storage SKU Sync
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              Active DB: {activeDatabaseId} · Active Collection: {activeProductsCollection} ·{' '}
              {storageScanLoading
                ? 'Scanning Storage...'
                : `${storageProductGroups.length} Storage /products/ SKU folder(s) ready`}
            </p>
          </div>
          <button
            type="button"
            disabled={storageScanLoading}
            onClick={() => void refreshStorageProducts()}
            className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg text-slate-800"
          >
            {storageScanLoading ? 'Scanning Storage...' : 'Rescan Storage /products/'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Firestore Database ID
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={dbIdInput}
                onChange={(e) => setDbIdInput(e.target.value)}
                placeholder="(default)"
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="button"
                onClick={() => switchFirestoreDatabase(dbIdInput)}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shrink-0"
              >
                Switch DB
              </button>
            </div>
          </div>

          <div className="lg:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Products Collection Path
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={collectionInput}
                onChange={(e) => setCollectionInput(e.target.value)}
                placeholder="products"
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-slate-50"
              />
              <button
                type="button"
                onClick={() => {
                  switchProductsCollection(collectionInput);
                  onNotice(`Switched live Firestore products listener to "${collectionInput || 'products'}".`);
                }}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shrink-0"
              >
                Connect Collection
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || storageProductGroups.length === 0}
              onClick={() => handleSyncAllStorageSkus('active')}
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg"
            >
              Sync All Storage /products/ ({storageProductGroups.length} SKUs) → Firestore Active
            </button>
            <button
              type="button"
              disabled={busy || storageProductGroups.length === 0}
              onClick={() => handleSyncAllStorageSkus('pending_review')}
              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold rounded-lg"
            >
              Pending Review
            </button>
          </div>
        </div>
      </section>

      {/* Required Import & Sync KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <KpiCard label="Total Products" value={summary.totalProducts} />
        <KpiCard label="With Images" value={summary.withImages} tone="teal" />
        <KpiCard label="Missing Images" value={summary.missingImages} tone="amber" />
        <KpiCard label="Missing Prices" value={summary.missingPrices} tone="amber" />
        <KpiCard label="Missing Categories" value={summary.missingCategories} tone="amber" />
        <KpiCard label="Pending Review" value={summary.pendingReview} />
        <KpiCard label="Published" value={summary.published} tone="teal" />
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="text-xs font-bold font-mono-tabular text-slate-900 truncate">
            {new Date(lastSyncedAt).toLocaleTimeString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Last Sync Time</div>
        </div>
      </section>

      {/* Content Clean-Up, Website Link Removal & Quality Control Engine */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Content Clean-Up & Quality Control Engine
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Strips external URLs, contact details, and reseller mentions while retaining verified manufacturer brands.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handlePersistCleanedContentToFirestore}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
            >
              Persist Cleaned Content to Firestore
            </button>
            <button
              type="button"
              onClick={handleExportQcCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export QC CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard label="Products With External URLs" value={qcMetrics.withExternalUrls} tone="amber" />
          <KpiCard label="Products With Emails" value={qcMetrics.withEmails} tone="amber" />
          <KpiCard label="Products With Phone Numbers" value={qcMetrics.withPhones} tone="amber" />
          <KpiCard label="Products With Supplier References" value={qcMetrics.withSupplierRefs} tone="amber" />
          <KpiCard label="Products Successfully Cleaned" value={qcMetrics.cleanedSuccessfully} tone="teal" />
          <KpiCard label="Products Requiring Manual Review" value={qcMetrics.needsManualReview} tone="amber" />
        </div>

        {qcMetrics.duplicateImages.length > 0 && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="text-xs font-bold text-slate-900">
              Duplicate Image Detection ({qcMetrics.duplicateImages.length} shared Storage URL(s) across SKUs)
            </div>
            <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 text-xs">
              {qcMetrics.duplicateImages.slice(0, 25).map((dup) => (
                <div key={dup.url} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tabular text-slate-700 truncate max-w-md">{dup.url}</span>
                  <span className="font-mono-tabular font-semibold text-amber-700">
                    Shared by {dup.skus.length} SKUs: {dup.skus.slice(0, 5).join(', ')}
                    {dup.skus.length > 5 ? ` +${dup.skus.length - 5}` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Validation Engine & Broken Image Link Scanner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>Catalog Validation & Integrity Report ({summary.issues.length} issue(s))</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero duplicates written · Safe placeholders keep incomplete records viewable while flagging fixes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleScanImageLinks}
              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg text-slate-800"
            >
              Scan Broken Image Links ({brokenUrls.size})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleApplySafeEnrichment}
              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-xs font-semibold rounded-lg text-slate-800"
            >
              Apply Safe Enrichment
            </button>
            <button
              type="button"
              onClick={handleExportValidationCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV Report</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Filter products or issues by name, SKU, or ID..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
            />
          </div>

          <select
            aria-label="Filter validation issue type"
            value={issueFilter}
            onChange={(e) => setIssueFilter(e.target.value as 'all' | ValidationIssueType)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">All Issue Types ({summary.issues.length})</option>
            {(Object.keys(ISSUE_LABELS) as ValidationIssueType[]).map((k) => (
              <option key={k} value={k}>
                {ISSUE_LABELS[k]} (
                {summary.issues.filter((i) => i.issueType === k).length})
              </option>
            ))}
          </select>
        </div>

        {filteredIssues.length === 0 ? (
          <div className="p-6 bg-teal-50 border border-teal-200 rounded-xl flex items-center gap-3 text-xs text-teal-900">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              No validation issues match this filter. Duplicate SKUs: {summary.duplicateSkus.length} ·
              Duplicate IDs: {summary.duplicateProductIds.length}.
            </span>
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[320px] overflow-y-auto">
            {filteredIssues.slice(0, 120).map((issue, idx) => {
              const target = records.find((r) => r.product.productId === issue.productId)?.product;
              return (
                <div
                  key={`${issue.productId}-${issue.issueType}-${idx}`}
                  className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 truncate">
                      {issue.productName}{' '}
                      <span className="font-mono-tabular text-slate-500">· SKU {issue.sku}</span>
                    </div>
                    <div className="text-slate-500">
                      <span className="font-semibold text-amber-700">
                        {ISSUE_LABELS[issue.issueType]}
                      </span>{' '}
                      · {issue.detail}
                    </div>
                  </div>
                  {target && (
                    <button
                      type="button"
                      onClick={() => onEditProduct(target)}
                      className="px-3 py-1.5 border border-slate-200 hover:border-blue-600 text-slate-700 hover:text-blue-600 font-semibold rounded-lg shrink-0"
                    >
                      Edit Product
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Firebase Storage /products/ Scanner & Multi-Size WebP Optimizer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ImageIcon className="w-4 h-4 text-blue-600" />
            <span>Responsive WebP Optimizer & Image Attachment</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Uploads preserve the original asset and generate 7 optimized WebP variants inside{' '}
            <code className="font-mono">/products/</code> (Thumbnail 240px, Category 400px, Card 600px, Mobile 768px,
            Homepage 800px, Detail 1440px, Retina 2048px) linked directly in Firestore without duplicating the product.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Product ({productsMissingImages.length} missing image)
            </label>
            <select
              value={targetAssignProductId}
              onChange={(e) => setTargetAssignProductId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">
                {productsMissingImages[0]
                  ? `Auto-next missing image: ${productsMissingImages[0].productName}`
                  : 'Select a product...'}
              </option>
              {records.map((r) => (
                <option key={r.product.productId} value={r.product.productId}>
                  {r.rawHasImage ? '' : '[NO IMAGE] '}
                  {r.product.sku} — {r.product.productName}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>
              {storageLoading
                ? 'Generating 7 WebP Sizes...'
                : 'Upload & Generate 7 Responsive WebP Variants'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadOptimizedToProduct}
            />
          </label>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FolderSearch className="w-4 h-4 text-slate-700" />
              <span>Firebase Storage Browser (petsnow-aa844.firebasestorage.app)</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={storageFolder}
                onChange={(e) => setStorageFolder(e.target.value)}
                placeholder="products"
                className="w-36 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
              <button
                type="button"
                disabled={storageLoading}
                onClick={handleScanStorage}
                className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                {storageLoading ? 'Scanning...' : 'List Files'}
              </button>
            </div>
          </div>

          {storageAssets.length === 0 ? (
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
              Click <strong>List Files</strong> to scan live images inside{' '}
              <code className="font-mono">/{storageFolder || 'products'}/</code> and its subfolders.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-[260px] overflow-y-auto">
              {storageAssets.map((item) => (
                <div
                  key={item.fullPath}
                  className="border border-slate-200 rounded-lg p-2 space-y-1.5 bg-slate-50"
                >
                  <div className="aspect-square bg-white rounded overflow-hidden flex items-center justify-center">
                    <img
                      src={item.url}
                      alt={item.name}
                      loading="lazy"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-600 truncate">
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => handleAttachStorageAssetToProduct(item.url)}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      Attach Image
                    </button>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${item.name}`}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Multi-Store & Collection Assignment Console */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>Multi-Store, Multi-Category & Merchandising Assignment</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign live products across Supplies For Sales, Go-Carts.pro, AnimalInVendita.com, and homepage rails.
            </p>
          </div>
          <div className="text-xs font-mono-tabular text-slate-600">
            {selectedProductIds.length} product(s) selected
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-900">1. Website Visibility</div>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                {AVAILABLE_WEBSITES.map((store) => (
                  <label key={store.websiteId} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={assignWebsiteIds.includes(store.websiteId)}
                        onChange={(e) =>
                          setAssignWebsiteIds((prev) =>
                            e.target.checked
                              ? [...prev, store.websiteId]
                              : prev.filter((id) => id !== store.websiteId)
                          )
                        }
                      />
                      <span className="font-medium text-slate-800">{store.name}</span>
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {storeCounts[store.websiteId] || 0} live
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-900">
                2. Per-Store Status & Category Override
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={assignStoreStatusSite}
                  onChange={(e) => setAssignStoreStatusSite(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                >
                  {AVAILABLE_WEBSITES.map((w) => (
                    <option key={w.websiteId} value={w.websiteId}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <select
                  value={assignStoreStatusVal}
                  onChange={(e) => setAssignStoreStatusVal(e.target.value as ProductStatus)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                >
                  <option value="active">Store Status: active</option>
                  <option value="pending_review">pending_review</option>
                  <option value="draft">draft</option>
                  <option value="archived">archived</option>
                </select>
              </div>
              <select
                value={assignStoreCatId}
                onChange={(e) => setAssignStoreCatId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
              >
                <option value="">Keep existing store category</option>
                {allCategories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    L{c.level}: {c.categoryName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-900">
                3. Multiple Categories (Optional Additive)
              </div>
              <select
                multiple
                value={assignCategoryIds}
                onChange={(e) =>
                  setAssignCategoryIds(
                    Array.from(e.target.selectedOptions, (opt) => opt.value)
                  )
                }
                className="w-full h-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
              >
                {allCategories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    L{c.level}: {c.categoryName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-900">4. Collection Assignments</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagHomepage}
                    onChange={(e) => setFlagHomepage(e.target.checked)}
                  />
                  <span>Homepage Products</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagFeatured}
                    onChange={(e) => setFlagFeatured(e.target.checked)}
                  />
                  <span>Featured</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagTrending}
                    onChange={(e) => setFlagTrending(e.target.checked)}
                  />
                  <span>Trending</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagBestSeller}
                    onChange={(e) => setFlagBestSeller(e.target.checked)}
                  />
                  <span>Best Seller</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagClearance}
                    onChange={(e) => setFlagClearance(e.target.checked)}
                  />
                  <span>Clearance</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={flagSeasonal}
                    onChange={(e) => setFlagSeasonal(e.target.checked)}
                  />
                  <span>Seasonal</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || selectedProductIds.length === 0}
              onClick={handleBulkAssignStoresAndCollections}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg"
            >
              Apply Multi-Store & Collection Changes ({selectedProductIds.length})
            </button>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-900">
                Select Live Products ({filteredCatalogForAssign.length} shown)
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedProductIds(filteredCatalogForAssign.map((p) => p.productId))
                  }
                  className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50"
                >
                  Select Shown
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProductIds([])}
                  className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[430px] overflow-y-auto">
              {filteredCatalogForAssign.map((p) => {
                const checked = selectedProductIds.includes(p.productId);
                const brandName = p.brandId
                  ? brandMap.get(p.brandId)?.brandName || p.brandId
                  : 'Unknown Brand';
                const catName =
                  categoryMap.get(p.categoryId)?.categoryName || p.categoryId || 'uncategorized';
                return (
                  <label
                    key={p.productId}
                    className="p-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedProductIds((prev) =>
                            e.target.checked
                              ? [...prev, p.productId]
                              : prev.filter((id) => id !== p.productId)
                          )
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {p.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
                          {brandName} · {catName} · {formatCurrency(p.price, p.currency)} ·{' '}
                          {p.websiteVisibility?.join(', ') || p.websiteId || 'All Stores'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onEditProduct(p);
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:underline shrink-0"
                    >
                      Edit
                    </button>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: number;
  tone?: 'default' | 'teal' | 'amber';
}) {
  const valueClass =
    tone === 'teal'
      ? 'text-teal-700'
      : tone === 'amber' && value > 0
      ? 'text-amber-700'
      : 'text-slate-900';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className={`text-xl font-bold font-mono-tabular ${valueClass}`}>{value}</div>
      <div className="text-[11px] text-slate-500 mt-1">{label}</div>
    </div>
  );
}
