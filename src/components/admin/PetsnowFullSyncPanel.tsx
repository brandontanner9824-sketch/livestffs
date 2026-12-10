import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  FileText,
  FolderTree,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  DEFAULT_SYNC_SCOPES,
  type PetsnowSyncDiffItem,
  type PetsnowSyncScopes,
} from '../../lib/petsnowCatalogSyncEngine';
import type { Product } from '../../types/ecommerce';

interface PetsnowFullSyncPanelProps {
  allProducts?: Product[];
  onEditProduct?: (product: Product) => void;
  onNotice: (msg: string) => void;
}

type DiffFilter = 'all' | 'photos' | 'descriptions' | 'catalogs' | 'siblings';

export function PetsnowFullSyncPanel({
  allProducts = [],
  onEditProduct,
  onNotice,
}: PetsnowFullSyncPanelProps) {
  const {
    activeProductsCollection,
    petsnowSyncRunning,
    petsnowSyncProgress,
    petsnowSyncReport,
    runPetsnowFullSync,
  } = useStore();

  const [scopes, setScopes] = useState<PetsnowSyncScopes>(DEFAULT_SYNC_SCOPES);
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleRows, setVisibleRows] = useState(40);

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    allProducts.forEach((p) => m.set(p.productId, p));
    return m;
  }, [allProducts]);

  const handleRun = async (dryRun: boolean) => {
    const report = await runPetsnowFullSync({
      dryRun,
      forceFullRefresh: true,
      scopes,
    });
    if (report.errorMessage) {
      onNotice(report.errorMessage);
    } else if (dryRun) {
      onNotice(
        `Dry-run preview complete: ${report.productsPlannedForUpdate} products and ${
          report.diffs.filter((d) => d.entityType !== 'product').length
        } catalog records queued for safe merge.`
      );
    } else {
      onNotice(
        `Petsnow Firestore updated in place: ${report.productsUpdated} products, ${report.categoriesUpdated} categories, ${report.brandsUpdated} brands (${report.photosMatchedFromStorage} Storage photo matches, ${report.descriptionsUpgraded} descriptions upgraded).`
      );
    }
  };

  const toggleScope = (key: keyof PetsnowSyncScopes) => {
    setScopes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filteredDiffs = useMemo<PetsnowSyncDiffItem[]>(() => {
    if (!petsnowSyncReport?.diffs?.length) return [];
    const q = searchTerm.trim().toLowerCase();
    return petsnowSyncReport.diffs.filter((d) => {
      if (diffFilter === 'photos') {
        if (
          !d.actions.some((a) =>
            [
              'photo_verified',
              'photo_repaired',
              'photo_matched_storage',
              'photo_broken_replaced',
              'cover_backfilled',
            ].includes(a)
          )
        ) {
          return false;
        }
      } else if (diffFilter === 'descriptions') {
        if (
          !d.actions.some((a) =>
            ['short_desc_upgraded', 'long_desc_upgraded', 'specs_enriched', 'seo_enriched'].includes(a)
          )
        ) {
          return false;
        }
      } else if (diffFilter === 'catalogs') {
        if (d.entityType === 'product') return false;
      } else if (diffFilter === 'siblings') {
        if (!d.actions.includes('sibling_merged')) return false;
      }

      if (!q) return true;
      return (
        d.label.toLowerCase().includes(q) ||
        (d.sku || '').toLowerCase().includes(q) ||
        d.docId.toLowerCase().includes(q) ||
        d.changedFields.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [petsnowSyncReport, diffFilter, searchTerm]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      {/* Header & Action Controls */}
      <div className="p-4 sm:p-6 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
            <Database className="w-4 h-4 shrink-0" />
            <span className="truncate">
              petsnow-aa844 · Safe In-Place Merge ({activeProductsCollection})
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
            Full Catalog, Photo &amp; Description Synchronization
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            Runs automatically on staff load for pending deltas and on demand here. Verifies live photos, matches Firebase Storage folders, backfills category &amp; brand covers, and safely upgrades thin descriptions while preserving originals.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={petsnowSyncRunning}
            onClick={() => void handleRun(true)}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Eye className="w-4 h-4" />
            <span>Preview Pending Diffs</span>
          </button>
          <button
            type="button"
            disabled={petsnowSyncRunning}
            onClick={() => void handleRun(false)}
            className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${petsnowSyncRunning ? 'animate-spin' : ''}`} />
            <span>{petsnowSyncRunning ? 'Syncing Petsnow...' : 'Run Full Refresh Now'}</span>
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {/* Scope Controls (Mobile-first 2-col grid -> 3-col on desktop) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {(
            [
              { key: 'products', label: 'Products & Specs' },
              { key: 'catalogs', label: 'Catalogs & Brands' },
              { key: 'photos', label: 'Photos & Covers' },
              { key: 'descriptions', label: 'Descriptions & SEO' },
              { key: 'includeSiblingCollections', label: 'Sibling Collections' },
              { key: 'probeLiveImages', label: 'Live URL Probe' },
            ] as Array<{ key: keyof PetsnowSyncScopes; label: string }>
          ).map((opt) => (
            <label
              key={opt.key}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer select-none transition-colors ${
                scopes[opt.key]
                  ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                checked={scopes[opt.key]}
                disabled={petsnowSyncRunning}
                onChange={() => toggleScope(opt.key)}
                className="w-4 h-4 accent-blue-600 rounded shrink-0"
              />
              <span className="truncate">{opt.label}</span>
            </label>
          ))}
        </div>

        {/* Live Progress Indicator */}
        {(petsnowSyncRunning || petsnowSyncProgress.phase !== 'idle') && (
          <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 flex items-center gap-2">
                {petsnowSyncRunning ? (
                  <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                ) : petsnowSyncProgress.phase === 'error' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                )}
                <span>{petsnowSyncProgress.message}</span>
              </span>
              <span className="font-mono-tabular font-bold text-slate-700">
                {petsnowSyncProgress.percent}%
              </span>
            </div>
            <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  petsnowSyncProgress.phase === 'error'
                    ? 'bg-amber-500'
                    : petsnowSyncProgress.phase === 'completed'
                    ? 'bg-teal-600'
                    : 'bg-blue-600'
                }`}
                style={{ width: `${Math.max(4, petsnowSyncProgress.percent)}%` }}
              />
            </div>
          </div>
        )}

        {/* Quota / Permission / Error Recovery Banner */}
        {petsnowSyncReport?.errorMessage && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold">
                  {petsnowSyncReport.quotaExceeded
                    ? 'Firestore Daily Write Quota Reached'
                    : petsnowSyncReport.permissionDenied
                    ? 'Admin Write Permission Required'
                    : 'Sync Completed with Warnings'}
                </div>
                <p className="text-amber-900">{petsnowSyncReport.errorMessage}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={petsnowSyncRunning}
              onClick={() => void handleRun(false)}
              className="min-h-[40px] px-3.5 py-1.5 bg-amber-900 text-white font-semibold rounded-lg shrink-0"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* Sync Report KPI Cards (Mobile 2-col -> Desktop 4-col) */}
        {petsnowSyncReport && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                <span>Products</span>
              </div>
              <div className="text-xl font-bold font-mono-tabular text-slate-900">
                {petsnowSyncReport.mode === 'dry_run'
                  ? petsnowSyncReport.productsPlannedForUpdate
                  : petsnowSyncReport.productsUpdated}
                <span className="text-xs font-normal text-slate-500">
                  {' '}
                  / {petsnowSyncReport.productsScanned}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {petsnowSyncReport.productsSkippedHealthy} already up to date
                {petsnowSyncReport.siblingProductsMerged > 0
                  ? ` · ${petsnowSyncReport.siblingProductsMerged} sibling merged`
                  : ''}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <FolderTree className="w-3.5 h-3.5 text-blue-600" />
                <span>Catalogs &amp; Brands</span>
              </div>
              <div className="text-xl font-bold font-mono-tabular text-slate-900">
                {petsnowSyncReport.categoriesUpdated + petsnowSyncReport.brandsUpdated}
              </div>
              <div className="text-[11px] text-slate-500">
                {petsnowSyncReport.categoryCoversBackfilled} cat covers ·{' '}
                {petsnowSyncReport.brandCoversBackfilled} brand covers
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <ImageIcon className="w-3.5 h-3.5 text-teal-600" />
                <span>Photos Verified</span>
              </div>
              <div className="text-xl font-bold font-mono-tabular text-slate-900">
                {petsnowSyncReport.photosVerified}
              </div>
              <div className="text-[11px] text-slate-500">
                {petsnowSyncReport.photosMatchedFromStorage} Storage matched ·{' '}
                {petsnowSyncReport.photoUrlsRepaired + petsnowSyncReport.brokenPhotosReplaced} repaired
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>Descriptions &amp; SEO</span>
              </div>
              <div className="text-xl font-bold font-mono-tabular text-slate-900">
                {petsnowSyncReport.descriptionsUpgraded}
              </div>
              <div className="text-[11px] text-slate-500">
                {petsnowSyncReport.specsAndSeoEnriched} specs/SEO enriched · originals backed up
              </div>
            </div>
          </div>
        )}

        {/* Sync Metadata Strip */}
        {petsnowSyncReport && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 border-t border-slate-100 pt-3 font-mono-tabular">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              Mode: {petsnowSyncReport.mode.toUpperCase()} · Collections:{' '}
              {petsnowSyncReport.collectionsScanned.join(', ')}
            </span>
            <span>
              Last Run: {new Date(petsnowSyncReport.completedAt).toLocaleString()} ·{' '}
              {petsnowSyncReport.batchesCommitted} batch(es) committed
            </span>
          </div>
        )}

        {/* Filterable Change Log / Diff Audit */}
        {petsnowSyncReport && petsnowSyncReport.diffs.length > 0 && (
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-scroll-x">
                {(
                  [
                    { id: 'all', label: `All (${petsnowSyncReport.diffs.length})` },
                    { id: 'photos', label: 'Photos & Covers' },
                    { id: 'descriptions', label: 'Descriptions & SEO' },
                    { id: 'catalogs', label: 'Categories & Brands' },
                    { id: 'siblings', label: 'Sibling Merged' },
                  ] as Array<{ id: DiffFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setDiffFilter(tab.id);
                      setVisibleRows(40);
                    }}
                    className={`touch-snap-start shrink-0 min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                      diffFilter === tab.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filter SKU, name, field..."
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[380px] overflow-y-auto">
              {filteredDiffs.slice(0, visibleRows).map((item) => {
                const liveProd =
                  item.entityType === 'product' ? productById.get(item.docId) : undefined;
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-white hover:bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular uppercase text-[10px] font-bold text-blue-700">
                          {item.entityType}
                        </span>
                        <span className="font-semibold text-slate-900 truncate max-w-[260px] sm:max-w-md">
                          {item.label}
                        </span>
                        {item.sku && (
                          <span className="font-mono-tabular text-[11px] text-slate-500">
                            SKU {item.sku}
                          </span>
                        )}
                        {item.language && (
                          <span className="font-mono-tabular uppercase text-[10px] text-slate-500">
                            [{item.language}]
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Updated fields:{' '}
                        <span className="font-mono-tabular text-slate-800">
                          {item.changedFields.join(', ')}
                        </span>
                      </div>
                    </div>

                    {liveProd && onEditProduct && (
                      <button
                        type="button"
                        onClick={() => onEditProduct(liveProd)}
                        className="min-h-[36px] px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 border border-blue-200 rounded-lg shrink-0 self-start sm:self-center"
                      >
                        Edit Product
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredDiffs.length > visibleRows && (
              <button
                type="button"
                onClick={() => setVisibleRows((v) => v + 50)}
                className="w-full min-h-[42px] py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
              >
                Show More ({filteredDiffs.length - visibleRows} remaining)
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
