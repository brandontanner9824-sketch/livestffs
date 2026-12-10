import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  deleteStorageFile,
  uploadOptimizedProductImageSet,
} from '../../lib/imageOptimizer';
import {
  formatStorageBytes,
  probeImageQuality,
  runCompleteStorageAudit,
  scanAllStorageBuckets,
  type ImageQualityProbeResult,
  type ProductStorageMatchCandidate,
  type StorageScanSnapshot,
  type UrlRepairCandidate,
} from '../../lib/storageAuditEngine';
import type { Banner, Brand, Category, Product } from '../../types/ecommerce';

interface AdminImageDashboardTabProps {
  isAdmin: boolean;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  onEditProduct: (product: Product) => void;
  onNotice: (msg: string) => void;
}

type ImageSubView = 'overview' | 'matcher' | 'quality_repair' | 'cleanup_duplicates';

export function AdminImageDashboardTab({
  isAdmin,
  allProducts,
  allCategories,
  allBrands,
  allBanners,
  onEditProduct,
  onNotice,
}: AdminImageDashboardTabProps) {
  const { activeDb, activeProductsCollection, normalizedProductRecords } = useStore();

  const [subView, setSubView] = useState<ImageSubView>('overview');
  const [storageSnapshot, setStorageSnapshot] = useState<StorageScanSnapshot | null>(null);
  const [qualityProbes, setQualityProbes] = useState<Map<string, ImageQualityProbeResult>>(
    () => new Map()
  );
  const [scanningStorage, setScanningStorage] = useState(false);
  const [probingImages, setProbingImages] = useState(false);
  const [probeProgress, setProbeProgress] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Filters
  const [missingReportKind, setMissingReportKind] = useState<
    'main' | 'gallery' | 'categories' | 'brands' | 'banners'
  >('main');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedUnusedPaths, setSelectedUnusedPaths] = useState<string[]>([]);
  const [confirmDeleteUnused, setConfirmDeleteUnused] = useState(false);

  // Quick 7-Size WebP Optimizer target SKU
  const [webpTargetProductId, setWebpTargetProductId] = useState('');

  const audit = useMemo(
    () =>
      runCompleteStorageAudit({
        products: allProducts,
        categories: allCategories,
        brands: allBrands,
        banners: allBanners,
        storageSnapshot,
        qualityProbes,
      }),
    [allProducts, allCategories, allBrands, allBanners, storageSnapshot, qualityProbes]
  );

  const detectedFirestoreFieldSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rec of normalizedProductRecords) {
      for (const field of rec.detectedImageFields || []) {
        counts.set(field, (counts.get(field) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([field, count]) => ({ field, count }))
      .sort((a, b) => b.count - a.count);
  }, [normalizedProductRecords]);

  const handleScanAllStorage = async () => {
    setScanningStorage(true);
    try {
      const snap = await scanAllStorageBuckets(4000);
      setStorageSnapshot(snap);
      setSelectedUnusedPaths([]);
      setConfirmDeleteUnused(false);
      onNotice(
        `Scanned ${snap.scannedBuckets.join(', ')} (/products, /product-images, /images, /catalog, /media, /categories, /brands, /banners): ${snap.totalFiles} object(s) totaling ${formatStorageBytes(snap.totalBytes)}.`
      );
    } catch (err) {
      onNotice(
        err instanceof Error ? `Storage scan failed: ${err.message}` : 'Failed scanning Firebase Storage.'
      );
    } finally {
      setScanningStorage(false);
    }
  };

  const handleRunQualityProbe = async () => {
    const urlsToProbe = Array.from(
      new Set(
        allProducts
          .map((p) => (p.mainImage || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 600);

    if (urlsToProbe.length === 0) {
      onNotice('No product mainImage URLs found to probe.');
      return;
    }

    setProbingImages(true);
    const nextMap = new Map(qualityProbes);
    const chunkSize = 10;
    try {
      for (let i = 0; i < urlsToProbe.length; i += chunkSize) {
        const chunk = urlsToProbe.slice(i, i + chunkSize);
        setProbeProgress(
          `Probing image loadability & dimensions ${Math.min(i + chunkSize, urlsToProbe.length)} / ${urlsToProbe.length}...`
        );
        const results = await Promise.all(chunk.map((u) => probeImageQuality(u, 4500)));
        results.forEach((r) => nextMap.set(r.url, r));
      }
      setQualityProbes(nextMap);
      onNotice(`Runtime image quality check completed across ${urlsToProbe.length} product hero image(s).`);
    } finally {
      setProbeProgress('');
      setProbingImages(false);
    }
  };

  const handleAssignMatch = async (match: ProductStorageMatchCandidate) => {
    if (!isAdmin) {
      onNotice('Administrator role required to assign Storage images to Firestore products.');
      return;
    }
    setBusyAction(true);
    try {
      await updateDoc(doc(activeDb, activeProductsCollection, match.productId), {
        mainImage: match.suggestedMainImage,
        mainImageAlt: match.productName,
        galleryImages: match.suggestedGalleryImages,
        updatedAt: serverTimestamp(),
      });
      onNotice(
        `Assigned ${match.suggestedGalleryImages.length} Firebase Storage image(s) to ${match.sku} (${match.productName}).`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed assigning matched images.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBatchAssignHighConfidence = async () => {
    if (!isAdmin) {
      onNotice('Administrator role required for batch image assignment.');
      return;
    }
    const candidates = audit.productMatches.filter((m) => m.confidence >= 80);
    if (candidates.length === 0) {
      onNotice('No high-confidence (>= 80%) Storage-to-Product matches pending.');
      return;
    }
    setBusyAction(true);
    try {
      const chunkSize = 350;
      let count = 0;
      for (let i = 0; i < candidates.length; i += chunkSize) {
        const batch = writeBatch(activeDb);
        for (const m of candidates.slice(i, i + chunkSize)) {
          batch.update(doc(activeDb, activeProductsCollection, m.productId), {
            mainImage: m.suggestedMainImage,
            mainImageAlt: m.productName,
            galleryImages: m.suggestedGalleryImages,
            updatedAt: serverTimestamp(),
          });
          count++;
        }
        await batch.commit();
      }
      onNotice(`Batch assigned matched Storage galleries to ${count} Firestore product(s).`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Batch image assignment failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRepairUrls = async (candidates: UrlRepairCandidate[]) => {
    if (!isAdmin) {
      onNotice('Administrator role required to repair Firestore URLs.');
      return;
    }
    if (candidates.length === 0) {
      onNotice('No broken/malformed Firebase URLs require repair.');
      return;
    }
    setBusyAction(true);
    try {
      const prodIds = new Set(
        candidates.filter((c) => c.entityType === 'product').map((c) => c.entityId)
      );
      const batch = writeBatch(activeDb);
      let updatedCount = 0;

      for (const pid of Array.from(prodIds).slice(0, 300)) {
        const prod = allProducts.find((p) => p.productId === pid);
        if (!prod) continue;
        const nextMain = prod.mainImage
          ? candidates.find(
              (c) => c.entityType === 'product' && c.entityId === pid && c.field === 'mainImage'
            )?.repairedUrl || prod.mainImage
          : '';
        const nextGallery = (prod.galleryImages || []).map((gUrl, idx) => {
          const hit = candidates.find(
            (c) =>
              c.entityType === 'product' &&
              c.entityId === pid &&
              c.field === `galleryImages[${idx}]`
          );
          return hit ? hit.repairedUrl : gUrl;
        });
        batch.update(doc(activeDb, activeProductsCollection, pid), {
          mainImage: nextMain,
          galleryImages: nextGallery,
          updatedAt: serverTimestamp(),
        });
        updatedCount++;
      }

      for (const c of candidates) {
        if (c.entityType === 'category') {
          batch.update(doc(activeDb, 'categories', c.entityId), { image: c.repairedUrl });
          updatedCount++;
        } else if (c.entityType === 'brand') {
          batch.update(doc(activeDb, 'brands', c.entityId), { [c.field]: c.repairedUrl });
          updatedCount++;
        } else if (c.entityType === 'banner') {
          batch.update(doc(activeDb, 'banners', c.entityId), { image: c.repairedUrl });
          updatedCount++;
        }
      }

      await batch.commit();
      onNotice(`Repaired ${updatedCount} Firestore record(s) to canonical HTTPS Firebase media URLs.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed repairing URLs.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteSelectedUnused = async () => {
    if (!isAdmin) {
      onNotice('Administrator role required to delete Firebase Storage objects.');
      return;
    }
    if (!confirmDeleteUnused || selectedUnusedPaths.length === 0) {
      onNotice('Select unused files and tick the safety confirmation checkbox before deleting.');
      return;
    }
    setBusyAction(true);
    let deleted = 0;
    try {
      for (const path of selectedUnusedPaths) {
        await deleteStorageFile(path);
        deleted++;
      }
      if (storageSnapshot) {
        const deletedSet = new Set(selectedUnusedPaths);
        const remainingObjects = storageSnapshot.objects.filter((o) => !deletedSet.has(o.fullPath));
        setStorageSnapshot({
          ...storageSnapshot,
          objects: remainingObjects,
          totalFiles: remainingObjects.length,
          totalBytes: remainingObjects.reduce((s, o) => s + (o.sizeBytes || 0), 0),
          folderStats: storageSnapshot.folderStats.map((fs) => {
            const folderItems = remainingObjects.filter((o) => o.fullPath.startsWith(`${fs.folder}/`));
            return {
              ...fs,
              fileCount: folderItems.length,
              totalBytes: folderItems.reduce((s, o) => s + (o.sizeBytes || 0), 0),
            };
          }),
        });
      }
      setSelectedUnusedPaths([]);
      setConfirmDeleteUnused(false);
      onNotice(`Safely deleted ${deleted} unlinked Storage file(s) and updated usage totals.`);
    } catch (err) {
      onNotice(
        err instanceof Error
          ? `Deleted ${deleted} file(s); error on next item: ${err.message}`
          : 'Error deleting unused Storage files.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleUploadWebpSetForProduct = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !webpTargetProductId) return;
    if (!isAdmin) {
      onNotice('Administrator role required to upload optimized WebP variants.');
      return;
    }
    const target = allProducts.find((p) => p.productId === webpTargetProductId);
    if (!target) return;

    setBusyAction(true);
    try {
      const optSet = await uploadOptimizedProductImageSet(file, target.sku || target.productId);
      const nextGallery = Array.from(
        new Set([optSet.detail, ...(target.galleryImages || [])].filter(Boolean))
      ).slice(0, 24);
      await updateDoc(doc(activeDb, activeProductsCollection, target.productId), {
        mainImage: optSet.detail,
        mainImageAlt: target.mainImageAlt || target.productName,
        galleryImages: nextGallery,
        optimizedImages: {
          thumbnail: optSet.thumbnail,
          category: optSet.category,
          card: optSet.card,
          mobile: optSet.mobile,
          homepage: optSet.homepage,
          detail: optSet.detail,
          retina: optSet.retina,
        },
        updatedAt: serverTimestamp(),
      });
      onNotice(
        `Generated & linked 7 responsive WebP sizes (Thumbnail, Category, Card, Mobile, Homepage, Detail, Retina) for ${target.sku}.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed WebP optimization upload.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportAuditCsv = () => {
    const headers = [
      'productId',
      'sku',
      'productName',
      'mainImage',
      'galleryCount',
      'width',
      'height',
      'sizeBytes',
      'issues',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = audit.productFindings.map((f) =>
      [
        f.productId,
        f.sku,
        f.productName,
        f.mainImage,
        f.galleryCount,
        f.width ?? '',
        f.height ?? '',
        f.sizeBytes ?? '',
        f.issues.join(' | '),
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firebase-storage-image-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredMissingProducts = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list =
      missingReportKind === 'main'
        ? allProducts.filter((p) => !p.mainImage || !p.mainImage.trim())
        : allProducts.filter((p) => (p.galleryImages || []).length < 2);
    if (!q) return list;
    return list.filter(
      (p) =>
        p.productName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q)
    );
  }, [allProducts, missingReportKind, searchFilter]);

  return (
    <div className="space-y-6">
      {/* Header Control Bar */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-blue-600" />
            <span>Firebase Storage Audit & Image Command Dashboard</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
            Bucket: gs://{audit.bucket} · Scanned Folders: /products/, /product-images/, /images/, /catalog/, /media/, /categories/, /brands/, /banners/
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={scanningStorage}
            onClick={() => void handleScanAllStorage()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanningStorage ? 'animate-spin' : ''}`} />
            <span>{scanningStorage ? 'Scanning 8 Storage Folders...' : 'Scan All Storage Folders'}</span>
          </button>
          <button
            type="button"
            disabled={probingImages}
            onClick={() => void handleRunQualityProbe()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{probingImages ? 'Probing Images...' : 'Probe Broken & Resolution'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportAuditCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Audit CSV</span>
          </button>
        </div>
      </div>

      {probeProgress && (
        <div className="px-4 py-2.5 bg-blue-50 border border-blue-200 text-blue-900 text-xs font-medium rounded-lg font-mono-tabular">
          {probeProgress}
        </div>
      )}

      {/* Top KPI Matrix: Image Recovery & Storage Health */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Products With Images',
            value: `${audit.productsWithImages}/${allProducts.length}`,
            sub: `Recovery Success Rate: ${audit.imageRecoverySuccessRate}%`,
            tone: audit.imageRecoverySuccessRate >= 85 ? 'text-emerald-700' : audit.imageRecoverySuccessRate >= 60 ? 'text-amber-700' : 'text-red-700',
          },
          {
            label: 'Products Missing Images',
            value: String(audit.productsMissingMainImage),
            sub: `${audit.productsMissingGalleryImages} missing gallery (<2)`,
            tone: audit.productsMissingMainImage > 0 ? 'text-amber-700' : 'text-emerald-700',
          },
          {
            label: 'Broken Image Links',
            value: String(audit.brokenOrCorruptCount),
            sub: `${audit.malformedUrlCount} malformed/repairable URLs`,
            tone: audit.brokenOrCorruptCount + audit.malformedUrlCount > 0 ? 'text-red-700' : 'text-emerald-700',
          },
          {
            label: 'Storage Errors & Rules',
            value: String(audit.storageErrorsCount),
            sub: `${audit.permissionDeniedCount} denied · ${audit.unauthenticatedCount} unauth`,
            tone: audit.storageErrorsCount > 0 ? 'text-red-700' : 'text-emerald-700',
          },
          {
            label: 'Firestore Mapping Errors',
            value: String(audit.firestoreMappingErrorsCount),
            sub: `${audit.productMatches.length} Storage match candidates`,
            tone: audit.firestoreMappingErrorsCount > 0 ? 'text-amber-700' : 'text-emerald-700',
          },
          {
            label: 'Storage Usage (8 Folders)',
            value: storageSnapshot ? formatStorageBytes(audit.totalStorageBytes) : 'Not scanned',
            sub: storageSnapshot ? `${audit.totalStorageFiles} files · ${audit.unusedStorageFilesCount} unused` : 'Click Scan All Storage',
            tone: 'text-slate-900',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500">{kpi.label}</div>
            <div className={`text-xl font-bold font-mono-tabular ${kpi.tone}`}>{kpi.value}</div>
            <div className="text-[11px] text-slate-500 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Workspace Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ['overview', 'Storage Breakdown & Missing Reports', Database],
            ['matcher', `Auto-Match Storage → Products (${audit.productMatches.length})`, Link2],
            ['quality_repair', `URL Repair, Quality & WebP (${audit.malformedUrlCount + audit.brokenOrCorruptCount})`, Wrench],
            ['cleanup_duplicates', `Unused Files & Duplicates (${audit.unusedStorageFilesCount} / ${audit.duplicateImagesCount})`, Trash2],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubView(key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ${
              subView === key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* VIEW 1: OVERVIEW & MISSING MEDIA REPORTS */}
      {subView === 'overview' && (
        <div className="space-y-6">
          {/* Folder Storage Breakdown */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Firebase Storage Folder Discovery (/products/, /product-images/, /images/, /catalog/, /media/, /categories/, /brands/, /banners/)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {audit.folderBreakdown.map((f) => (
                <div key={f.folder} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50 space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span className="font-mono-tabular">/{f.folder}/</span>
                    <span className="font-mono-tabular text-blue-700">{f.fileCount} files</span>
                  </div>
                  <div className="text-sm font-bold font-mono-tabular text-slate-900">
                    {formatStorageBytes(f.totalBytes)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-tabular">
                    {f.unusedCount} unused · {f.nonWebpCount} non-WebP · {f.oversizedBytesCount} &gt;2MB
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Automatic Firestore Image Field Detection + Storage Rules & Permission Validation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Auto-Detected Firestore Image Fields ({detectedFirestoreFieldSummary.length})
              </h3>
              <p className="text-xs text-slate-500">
                Automatically inspected across live Firestore documents (image, imageUrl, mainImage, thumbnail, gallery, images, productImages, media, photos, variants, plus Storage folder recovery).
              </p>
              {detectedFirestoreFieldSummary.length === 0 ? (
                <p className="text-xs text-amber-700">No Firestore image fields detected yet in current collection.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {detectedFirestoreFieldSummary.map((item) => (
                    <span
                      key={item.field}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono-tabular text-xs text-slate-800"
                    >
                      {item.field}: <strong>{item.count}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Firebase Storage Rules &amp; Permission Validation</span>
              </h3>
              {audit.storageDiagnostics.length === 0 ? (
                <p className="text-xs text-emerald-700 font-medium">
                  No Firebase Storage Permission Denied, Unauthorised Access, or Broken Rules errors detected.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
                  {audit.storageDiagnostics.slice(0, 15).map((d, idx) => (
                    <div
                      key={`${d.bucket}_${d.path}_${idx}`}
                      className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-900"
                    >
                      <div className="font-bold font-mono-tabular">
                        {d.status.toUpperCase()} ({d.code}) · gs://{d.bucket}/{d.path}
                      </div>
                      <div className="text-[11px] text-red-700">{d.message}</div>
                    </div>
                  ))}
                  <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono-tabular overflow-x-auto">
{`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{folder}/{allPaths=**} {
      allow read: if folder in ['products','product-images','images','catalog','media','categories','brands','banners'];
      allow write: if request.auth != null;
    }
  }
}`}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Missing Media Selector */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { id: 'main', label: `Products Missing Main Image (${audit.productsMissingMainImage})` },
                  { id: 'gallery', label: `Missing Gallery Images (${audit.productsMissingGalleryImages})` },
                  { id: 'categories', label: `Categories Missing Image (${audit.categoriesMissingImages.length})` },
                  { id: 'brands', label: `Brands Missing Logo (${audit.brandsMissingLogos.length})` },
                  { id: 'banners', label: `Banners Missing Image (${audit.bannersMissingImages.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMissingReportKind(tab.id as typeof missingReportKind)}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      missingReportKind === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {(missingReportKind === 'main' || missingReportKind === 'gallery') && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Filter SKU or name..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              )}
            </div>

            {(missingReportKind === 'main' || missingReportKind === 'gallery') && (
              <div className="overflow-x-auto max-h-[420px] border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3 text-right">Gallery</th>
                      <th className="py-2 px-3">Storefront State</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMissingProducts.slice(0, 100).map((p) => (
                      <tr key={p.productId} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-medium text-slate-900 max-w-[280px] truncate">
                          {p.productName}
                        </td>
                        <td className="py-2 px-3 font-mono-tabular text-slate-600">{p.sku}</td>
                        <td className="py-2 px-3 text-right font-mono-tabular">
                          {(p.galleryImages || []).length}
                        </td>
                        <td className="py-2 px-3 text-amber-700">
                          {!p.mainImage ? 'Clean placeholder shown (100% visible)' : 'Single image only'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-800"
                          >
                            Upload / Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredMissingProducts.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          Zero products in this missing image bucket.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {missingReportKind === 'categories' && (
              <div className="divide-y divide-slate-100 text-xs max-h-[380px] overflow-y-auto">
                {audit.categoriesMissingImages.map((c) => (
                  <div key={c.categoryId} className="py-2.5 flex justify-between items-center">
                    <div>
                      <span className="font-semibold text-slate-900">{c.categoryName}</span>
                      <span className="ml-2 font-mono-tabular text-slate-500">
                        L{c.level} · {c.categoryId}
                      </span>
                    </div>
                    <span className="text-amber-700 font-semibold">Missing /categories/ image</span>
                  </div>
                ))}
                {audit.categoriesMissingImages.length === 0 && (
                  <p className="py-6 text-center text-slate-500">All categories have Storage images.</p>
                )}
              </div>
            )}

            {missingReportKind === 'brands' && (
              <div className="divide-y divide-slate-100 text-xs max-h-[380px] overflow-y-auto">
                {audit.brandsMissingLogos.map((b) => (
                  <div key={b.brandId} className="py-2.5 flex justify-between items-center">
                    <span className="font-semibold text-slate-900">{b.brandName}</span>
                    <span className="text-amber-700 font-semibold">Missing /brands/ logo</span>
                  </div>
                ))}
                {audit.brandsMissingLogos.length === 0 && (
                  <p className="py-6 text-center text-slate-500">All brands have Storage logos.</p>
                )}
              </div>
            )}

            {missingReportKind === 'banners' && (
              <div className="divide-y divide-slate-100 text-xs max-h-[380px] overflow-y-auto">
                {audit.bannersMissingImages.map((b) => (
                  <div key={b.bannerId} className="py-2.5 flex justify-between items-center">
                    <span className="font-semibold text-slate-900">{b.title}</span>
                    <span className="text-amber-700 font-semibold">Missing /banners/ image</span>
                  </div>
                ))}
                {audit.bannersMissingImages.length === 0 && (
                  <p className="py-6 text-center text-slate-500">All homepage banners have Storage images.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: AUTO-MATCH STORAGE -> PRODUCTS */}
      {subView === 'matcher' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Automatic Firebase Storage → Firestore Product Matcher
              </h3>
              <p className="text-xs text-slate-500">
                Matches unlinked files inside /products/ to image-less Firestore products by SKU, Product ID, slug, and name tokens.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction || audit.productMatches.filter((m) => m.confidence >= 80).length === 0}
              onClick={() => void handleBatchAssignHighConfidence()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                Batch Assign High-Confidence ({audit.productMatches.filter((m) => m.confidence >= 80).length})
              </span>
            </button>
          </div>

          {!storageSnapshot ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Click &ldquo;Scan All Storage Folders&rdquo; above to discover /products/ assets for automatic SKU matching.
            </div>
          ) : audit.productMatches.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No unmatched Storage files matched current image-less products.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto text-xs">
              {audit.productMatches.slice(0, 80).map((m) => (
                <div key={m.productId} className="py-3 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={m.suggestedMainImage}
                      alt={m.productName}
                      className="w-12 h-12 rounded-lg border border-slate-200 object-contain bg-slate-50 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{m.productName}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-500">
                        SKU {m.sku} · Matched by {m.matchedBy.toUpperCase()} ({m.confidence}%) ·{' '}
                        {m.suggestedGalleryImages.length} file(s)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleAssignMatch(m)}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg"
                  >
                    Assign Gallery
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: URL REPAIR, QUALITY CHECK & WEBP MULTI-SIZE OPTIMIZER */}
      {subView === 'quality_repair' && (
        <div className="space-y-6">
          {/* Broken / Malformed URL Repairer */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Malformed / Broken Firebase URL Repair Engine ({audit.urlRepairCandidates.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Detects gs:// URIs, unencrypted http:// links, double-encoded paths (%252F), expiring tokens, or missing ?alt=media.
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction || audit.urlRepairCandidates.length === 0}
                onClick={() => void handleRepairUrls(audit.urlRepairCandidates)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Repair All Detected URLs in Firestore</span>
              </button>
            </div>
            {audit.urlRepairCandidates.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs max-h-[260px] overflow-y-auto">
                {audit.urlRepairCandidates.slice(0, 50).map((c, idx) => (
                  <div key={`${c.entityId}_${c.field}_${idx}`} className="py-2 space-y-0.5">
                    <div className="font-semibold text-slate-900">
                      {c.entityType.toUpperCase()} · {c.label} ({c.field}) —{' '}
                      <span className="text-amber-700">{c.issueReason}</span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-500 truncate">
                      From: {c.originalUrl}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-emerald-700 truncate">
                      To: {c.repairedUrl}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-emerald-700 font-medium">
                All existing Firebase URLs across products, categories, brands, and banners use canonical HTTPS media paths.
              </p>
            )}
          </div>

          {/* 7-Size WebP Multi-Resolution Uploader */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Multi-Size WebP Optimization Pipeline (7 Responsive Sizes)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Uploads Thumbnail (240px), Category (400px), Card (600px), Mobile (768px), Homepage (800px), Detail (1440px), Retina (2048px) + original to Firebase Storage /products/.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={webpTargetProductId}
                onChange={(e) => setWebpTargetProductId(e.target.value)}
                className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Product to Optimize & Upload WebP Set...</option>
                {allProducts.slice(0, 300).map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.sku} — {p.productName}
                  </option>
                ))}
              </select>
              <label
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                  webpTargetProductId && !busyAction
                    ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload & Generate 7 WebP Sizes</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!webpTargetProductId || busyAction}
                  onChange={handleUploadWebpSetForProduct}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Quality Findings Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Image Quality & Alt-Text Inspector ({audit.productFindings.length} SKU findings)
            </h3>
            <div className="overflow-x-auto max-h-[420px] border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2 px-3">SKU & Product</th>
                    <th className="py-2 px-3">Dimensions</th>
                    <th className="py-2 px-3 text-right">Size</th>
                    <th className="py-2 px-3">Quality Flags</th>
                    <th className="py-2 px-3 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.productFindings.slice(0, 120).map((f) => (
                    <tr key={f.productId} className="hover:bg-slate-50">
                      <td className="py-2 px-3 max-w-[260px]">
                        <div className="font-semibold text-slate-900 truncate">{f.productName}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">{f.sku}</div>
                      </td>
                      <td className="py-2 px-3 font-mono-tabular text-slate-600">
                        {f.width && f.height ? `${f.width}×${f.height}` : 'Probe pending'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-600">
                        {f.sizeBytes ? formatStorageBytes(f.sizeBytes) : '-'}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-amber-800">
                        {f.issues.map((i) => i.replace(/_/g, ' ')).join(', ')}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const prod = allProducts.find((p) => p.productId === f.productId);
                            if (prod) onEditProduct(prod);
                          }}
                          className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded font-semibold"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: UNUSED STORAGE CLEANUP & DUPLICATE CLUSTERS */}
      {subView === 'cleanup_duplicates' && (
        <div className="space-y-6">
          {/* Unused Storage Files Cleanup */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Unlinked / Orphan Storage Files ({audit.unusedStorageFiles.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Files stored in /products/, /categories/, /brands/, /banners/ not referenced by any Firestore record.
                </p>
              </div>
              {audit.unusedStorageFiles.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedUnusedPaths(
                        selectedUnusedPaths.length === audit.unusedStorageFiles.slice(0, 50).length
                          ? []
                          : audit.unusedStorageFiles.slice(0, 50).map((f) => f.fullPath)
                      )
                    }
                    className="px-3 py-1.5 border border-slate-200 rounded-lg font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {selectedUnusedPaths.length > 0 ? 'Clear Selection' : 'Select First 50'}
                  </button>
                  <label className="inline-flex items-center gap-1.5 text-red-700 font-semibold px-2.5 py-1.5 bg-red-50 border border-red-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmDeleteUnused}
                      onChange={(e) => setConfirmDeleteUnused(e.target.checked)}
                    />
                    <span>Confirm Permanent Storage Delete</span>
                  </label>
                  <button
                    type="button"
                    disabled={busyAction || !confirmDeleteUnused || selectedUnusedPaths.length === 0}
                    onClick={() => void handleDeleteSelectedUnused()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-semibold rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Selected ({selectedUnusedPaths.length})</span>
                  </button>
                </div>
              )}
            </div>

            {!storageSnapshot ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Run &ldquo;Scan All Storage Folders&rdquo; first to identify unlinked orphan objects.
              </p>
            ) : audit.unusedStorageFiles.length === 0 ? (
              <p className="text-xs text-emerald-700 font-medium py-4">
                Zero orphan Storage objects found—every scanned asset is linked in Firestore.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto text-xs">
                {audit.unusedStorageFiles.slice(0, 120).map((file) => {
                  const checked = selectedUnusedPaths.includes(file.fullPath);
                  return (
                    <div key={file.fullPath} className="py-2.5 flex items-center justify-between gap-3">
                      <label className="flex items-center gap-3 min-w-0 cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedUnusedPaths((prev) =>
                              e.target.checked
                                ? [...prev, file.fullPath]
                                : prev.filter((p) => p !== file.fullPath)
                            )
                          }
                        />
                        <img
                          src={file.url}
                          alt={file.name}
                          className="w-10 h-10 rounded border border-slate-200 object-contain bg-slate-50 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-mono-tabular text-slate-900 truncate">{file.fullPath}</div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular">
                            {formatStorageBytes(file.sizeBytes)} · {file.contentType}
                          </div>
                        </div>
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Duplicate Image Clusters */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Duplicate Images & MD5 Clusters ({audit.duplicateGroups.length})</span>
            </h3>
            {audit.duplicateGroups.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No duplicate image hashes or cross-SKU image URLs detected.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto text-xs">
                {audit.duplicateGroups.slice(0, 80).map((g) => (
                  <div key={g.groupId} className="py-3 flex items-start gap-3">
                    <img
                      src={g.url}
                      alt={g.key}
                      className="w-11 h-11 rounded border border-slate-200 object-contain bg-slate-50 shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold text-slate-900">
                        {g.matchType === 'identical_md5' ? 'Identical File Hash (MD5)' : 'Reused Image Reference'} ·{' '}
                        <span className="font-mono-tabular text-amber-700">{g.references.length} items</span>
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                        {g.references.map((r) => r.label).join(' | ')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
