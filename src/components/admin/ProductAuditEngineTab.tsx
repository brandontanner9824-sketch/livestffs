import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Globe,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  runEnterpriseCatalogAudit,
  type NormalizedProductRecord,
} from '../../lib/catalogNormalizer';
import { buildSearchTokens, formatCurrency, slugify } from '../../lib/catalogUtils';
import { auditAndCleanProductContent } from '../../lib/contentSanitizer';
import { ALL_LANGUAGE_CODES } from '../../lib/i18n';
import type { Product, ProductAuditRecord } from '../../types/ecommerce';

interface ProductAuditEngineTabProps {
  records: NormalizedProductRecord[];
  brokenImageUrls?: Set<string>;
  onEditProduct: (product: Product) => void;
  onNotice: (msg: string) => void;
}

type AuditFilterKey =
  | 'all'
  | 'missing_description'
  | 'short_only'
  | 'missing_image'
  | 'external_image'
  | 'staging_category'
  | 'missing_price'
  | 'missing_specs'
  | 'missing_brand'
  | 'duplicate'
  | 'language_mismatch'
  | 'hidden'
  | 'external_links';

export function ProductAuditEngineTab({
  records,
  brokenImageUrls,
  onEditProduct,
  onNotice,
}: ProductAuditEngineTabProps) {
  const {
    isAdmin,
    activeDb,
    activeDatabaseId,
    activeProductsCollection,
    activeWebsiteId,
  } = useStore();

  const [filterKey, setFilterKey] = useState<AuditFilterKey>('all');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [pageLimit, setPageLimit] = useState(50);
  const [repairBusy, setRepairBusy] = useState(false);

  const report = useMemo(
    () =>
      runEnterpriseCatalogAudit(records, brokenImageUrls, {
        databaseTarget: activeDatabaseId,
        collectionName: activeProductsCollection,
        activeWebsiteId,
        includeRecordList: true,
      }),
    [records, brokenImageUrls, activeDatabaseId, activeProductsCollection, activeWebsiteId]
  );

  const recordMap = useMemo(
    () => new Map(records.map((r) => [r.product.productId, r])),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return report.records.filter((r) => {
      if (langFilter !== 'all' && r.effectiveLanguage !== langFilter) return false;
      if (filterKey === 'missing_description' && r.hasDescription) return false;
      if (filterKey === 'short_only' && !r.shortDescriptionOnly) return false;
      if (filterKey === 'missing_image' && r.hasFirebaseImage) return false;
      if (filterKey === 'external_image' && !r.hasExternalOnlyImage) return false;
      if (filterKey === 'staging_category' && r.hasValidCategory) return false;
      if (filterKey === 'missing_price' && r.hasPrice) return false;
      if (filterKey === 'missing_specs' && r.hasSpecifications) return false;
      if (filterKey === 'missing_brand' && r.hasBrand) return false;
      if (filterKey === 'duplicate' && !r.isDuplicate) return false;
      if (filterKey === 'language_mismatch' && !r.languageMismatch) return false;
      if (filterKey === 'hidden' && r.isVisibleOnWebsite && r.isPublishedInFirestore) return false;
      if (filterKey === 'external_links' && !r.hasExternalLinks) return false;
      if (q) {
        const hay = `${r.productId} ${r.sku} ${r.productName} ${r.categoryRaw} ${r.suggestedCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.records, filterKey, langFilter, searchTerm]);

  const commitBatchedUpdates = async (
    items: Array<{ productId: string; data: Record<string, unknown> }>,
    label: string
  ) => {
    if (!isAdmin) {
      onNotice('Administrator role required to write catalog repairs to Firestore.');
      return;
    }
    if (items.length === 0) {
      onNotice(`No records require "${label}".`);
      return;
    }
    setRepairBusy(true);
    try {
      let committed = 0;
      const chunkSize = 400;
      for (let i = 0; i < items.length; i += chunkSize) {
        const chunk = items.slice(i, i + chunkSize);
        const batch = writeBatch(activeDb);
        for (const item of chunk) {
          batch.set(
            doc(activeDb, activeProductsCollection, item.productId),
            { ...item.data, updatedAt: serverTimestamp() },
            { merge: true }
          );
        }
        await batch.commit();
        committed += chunk.length;
      }
      onNotice(`${label}: updated ${committed} Firestore record(s) in ${activeProductsCollection}.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : `Failed executing ${label}.`);
    } finally {
      setRepairBusy(false);
    }
  };

  const handleFixLanguageMismatches = () => {
    const updates = report.records
      .filter((r) => r.languageMismatch)
      .map((r) => ({
        productId: r.productId,
        data: {
          language: r.detectedLanguage,
          languageCode: r.detectedLanguage,
        },
      }));
    void commitBatchedUpdates(updates, 'Fix Language Tag Mismatches');
  };

  const handleNormalizeWebsiteAndSearch = () => {
    const updates = report.records
      .filter((r) => !r.hasWebsiteAssignment || !r.isSearchable || !r.isPublishedInFirestore)
      .map((r) => {
        const prod = recordMap.get(r.productId)?.product;
        return {
          productId: r.productId,
          data: {
            status:
              prod?.status === 'archived' || prod?.status === 'discontinued'
                ? prod.status
                : 'active',
            published: prod?.status !== 'archived' && prod?.status !== 'discontinued',
            websiteId: prod?.websiteId || activeWebsiteId,
            websiteVisibility:
              prod?.websiteVisibility && prod.websiteVisibility.length > 0
                ? prod.websiteVisibility
                : [activeWebsiteId],
            searchTokens: prod
              ? buildSearchTokens({
                  productName: prod.productName,
                  sku: prod.sku,
                  barcode: prod.barcode,
                  brandName: prod.brandId,
                  tags: prod.tags,
                })
              : [],
          },
        };
      });
    void commitBatchedUpdates(updates, 'Normalize Visibility & Search Index');
  };

  const handleNormalizeStagingCategories = () => {
    const updates = report.records
      .filter((r) => !r.hasValidCategory && r.suggestedCategory)
      .map((r) => ({
        productId: r.productId,
        data: {
          categoryId: slugify(r.suggestedCategory),
          categoryName: r.suggestedCategory,
        },
      }));
    void commitBatchedUpdates(updates, 'Categorize Staging Products');
  };

  const handleCleanExternalLinksInFirestore = () => {
    const updates: Array<{ productId: string; data: Record<string, unknown> }> = [];
    for (const r of report.records) {
      if (!r.hasExternalLinks) continue;
      const prod = recordMap.get(r.productId)?.product;
      if (!prod) continue;
      const cleaned = auditAndCleanProductContent(
        prod as unknown as Record<string, unknown>,
        prod.productId,
        { sku: prod.sku }
      );
      updates.push({
        productId: prod.productId,
        data: {
          productName: cleaned.productName,
          shortDescription: cleaned.shortDescription,
          longDescription: cleaned.longDescription,
          ...(Object.keys(cleaned.specifications).length > 0
            ? { specifications: cleaned.specifications }
            : {}),
        },
      });
    }
    void commitBatchedUpdates(updates, 'Clean External URLs & Scraper Markup');
  };

  const handleExportReport = (format: 'json' | 'csv') => {
    const timestamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `firestore-catalog-audit-${timestamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotice(`Exported JSON audit report covering ${report.totalInFirestore} products.`);
      return;
    }

    const headers = [
      'productId',
      'sku',
      'productName',
      'declaredLanguage',
      'detectedLanguage',
      'categoryRaw',
      'suggestedCategory',
      'price',
      'overallQuality',
      'hasDescription',
      'hasFirebaseImage',
      'hasExternalOnlyImage',
      'hasSpecifications',
      'hasBrand',
      'isVisibleOnWebsite',
      'readyForPublishing',
      'errorFlags',
    ];
    const escapeCsv = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r: ProductAuditRecord) =>
      [
        r.productId,
        r.sku,
        r.productName,
        r.declaredLanguage,
        r.detectedLanguage,
        r.categoryRaw,
        r.suggestedCategory,
        r.price,
        r.quality.overallScore,
        r.hasDescription,
        r.hasFirebaseImage,
        r.hasExternalOnlyImage,
        r.hasSpecifications,
        r.hasBrand,
        r.isVisibleOnWebsite,
        r.readyForPublishing,
        r.errorFlags.join('|'),
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firestore-catalog-audit-${timestamp}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice(`Exported CSV audit report (${filteredRecords.length} rows).`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600" />
              <span>Live Firestore Catalog Audit & Recovery Engine</span>
            </h2>
            <p className="text-xs text-slate-500">
              Source: <span className="font-mono-tabular">{report.databaseTarget}</span> /{' '}
              <span className="font-mono-tabular">{report.collectionName}</span> · Zero fabricated
              content; tracks completeness, language isolation, Firebase image coverage, and visibility.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleExportReport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV ({filteredRecords.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportReport('json')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Full JSON Audit</span>
            </button>
          </div>
        </div>

        {/* 10-Point Completeness & Visibility Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <AuditMetricTile label="Total in Firestore" value={report.totalInFirestore} tone="neutral" />
          <AuditMetricTile
            label="Visible on Storefront"
            value={report.totalVisibleOnWebsite}
            sub={`${report.totalPublishedInFirestore} flagged published`}
            tone="ok"
          />
          <AuditMetricTile
            label="Ready for Publishing"
            value={report.totalReadyForPublishing}
            sub={`Avg quality: ${report.averageQualityScore}%`}
            tone="ok"
          />
          <AuditMetricTile
            label="Missing Descriptions"
            value={report.missingDescriptions}
            sub={`${report.shortDescriptionsOnly} short-only`}
            tone={report.missingDescriptions > 0 ? 'warn' : 'ok'}
          />
          <AuditMetricTile
            label="Missing Images"
            value={report.missingImages}
            sub={`${report.externalOnlyImages} external-only`}
            tone={report.missingImages > 0 ? 'warn' : 'ok'}
          />
          <AuditMetricTile
            label="Staging / Uncategorized"
            value={report.stagingOrUncategorized}
            sub={`${report.missingCategories} missing category`}
            tone={report.stagingOrUncategorized > 0 ? 'warn' : 'ok'}
          />
          <AuditMetricTile
            label="Missing Prices"
            value={report.missingPrices}
            tone={report.missingPrices > 0 ? 'alert' : 'ok'}
          />
          <AuditMetricTile
            label="Missing Specifications"
            value={report.missingSpecifications}
            sub={`${report.missingBrands} missing brand`}
            tone={report.missingSpecifications > 0 ? 'warn' : 'ok'}
          />
          <AuditMetricTile
            label="Language Mismatches"
            value={report.languageMismatches}
            sub={`${report.notAssignedToWebsite} unassigned site`}
            tone={report.languageMismatches > 0 ? 'warn' : 'ok'}
          />
          <AuditMetricTile
            label="Duplicates & Ext Links"
            value={report.duplicateProducts}
            sub={`${report.externalLinksDetected} external links/markup`}
            tone={report.duplicateProducts > 0 || report.externalLinksDetected > 0 ? 'alert' : 'ok'}
          />
        </div>
      </div>

      {/* Language Breakdown & Non-Destructive Firestore Recovery Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              <span>Detected Language Isolation (All {report.totalInFirestore} Records)</span>
            </h3>
            <span className="text-xs text-slate-500 font-mono-tabular">Detected / Declared</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {ALL_LANGUAGE_CODES.map((code) => {
              const detectedCount = report.byLanguage[code] || 0;
              const declaredCount = report.byDeclaredLanguage[code] || 0;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLangFilter((prev) => (prev === code ? 'all' : code))}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    langFilter === code
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <div className="text-xs font-bold uppercase">{code}</div>
                  <div className="text-xs font-mono-tabular mt-0.5">
                    {detectedCount} <span className="text-slate-400">/ {declaredCount}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-600" />
            <span>Guarded Firestore Recovery Actions</span>
          </h3>
          <p className="text-xs text-slate-500">
            Repairs structural metadata in batched writes without fabricating descriptions, specs, or prices.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={repairBusy || report.languageMismatches === 0}
              onClick={handleFixLanguageMismatches}
              className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg text-left"
            >
              Fix Language Tags ({report.languageMismatches})
            </button>
            <button
              type="button"
              disabled={repairBusy || (report.notAssignedToWebsite === 0 && report.excludedFromSearch === 0)}
              onClick={handleNormalizeWebsiteAndSearch}
              className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg text-left"
            >
              Sync Website & Search Tokens
            </button>
            <button
              type="button"
              disabled={repairBusy || report.stagingOrUncategorized === 0}
              onClick={handleNormalizeStagingCategories}
              className="px-3.5 py-2.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-800 text-xs font-semibold rounded-lg text-left"
            >
              Assign Suggested Categories ({report.stagingOrUncategorized})
            </button>
            <button
              type="button"
              disabled={repairBusy || report.externalLinksDetected === 0}
              onClick={handleCleanExternalLinksInFirestore}
              className="px-3.5 py-2.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-800 text-xs font-semibold rounded-lg text-left"
            >
              Clean External Links ({report.externalLinksDetected})
            </button>
          </div>
        </div>
      </div>

      {/* Per-Product Audit Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Records'],
                ['missing_description', 'Missing Description'],
                ['external_image', 'External-Only Img'],
                ['staging_category', 'Staging / Uncat'],
                ['language_mismatch', 'Lang Mismatch'],
                ['missing_price', 'Missing Price'],
                ['missing_specs', 'Missing Specs'],
                ['duplicate', 'Duplicates'],
                ['external_links', 'External Links'],
              ] as Array<[AuditFilterKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFilterKey(key);
                  setPageLimit(50);
                }}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  filterKey === key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter SKU, name, category..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-2.5 px-3">Product & SKU</th>
                <th className="py-2.5 px-3">Lang (Det / Decl)</th>
                <th className="py-2.5 px-3">Category (Raw → Suggested)</th>
                <th className="py-2.5 px-3 text-right">Price</th>
                <th className="py-2.5 px-3 text-right">Score</th>
                <th className="py-2.5 px-3">Issues & Visibility</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.slice(0, pageLimit).map((r) => {
                const rawProd = recordMap.get(r.productId)?.product;
                return (
                  <tr key={r.productId} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 max-w-xs">
                      <div className="font-semibold text-slate-900 truncate">{r.productName}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-500">
                        {r.sku} · {r.productId}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                      <span className="font-bold uppercase text-slate-900">{r.detectedLanguage}</span>
                      <span className="text-slate-400"> / {r.declaredLanguage.toUpperCase()}</span>
                      {r.languageMismatch && (
                        <span className="ml-1.5 text-amber-700 font-semibold">Mismatch</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 max-w-xs">
                      <div className="text-slate-700 truncate">{r.categoryRaw}</div>
                      {!r.hasValidCategory && (
                        <div className="text-[11px] text-blue-700 truncate">
                          → {r.suggestedCategory}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                      {r.hasPrice ? formatCurrency(r.price, 'EUR') : 'Missing'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap">
                      {r.quality.overallScore}%
                    </td>
                    <td className="py-2.5 px-3 max-w-sm">
                      {r.errorFlags.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-teal-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Complete</span>
                        </span>
                      ) : (
                        <div className="text-[11px] text-slate-600 flex items-start gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>{r.errorFlags.join(' · ').replace(/_/g, ' ')}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {rawProd && (
                        <button
                          type="button"
                          onClick={() => onEditProduct(rawProd)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded text-slate-700 font-semibold"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredRecords.length > pageLimit && (
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing {pageLimit} of {filteredRecords.length} audited products
            </span>
            <button
              type="button"
              onClick={() => setPageLimit((p) => p + 100)}
              className="px-4 py-1.5 bg-slate-900 text-white font-semibold rounded-lg"
            >
              Load 100 More
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function AuditMetricTile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub?: string;
  tone: 'neutral' | 'ok' | 'warn' | 'alert';
}) {
  const accent =
    tone === 'ok'
      ? 'text-teal-700'
      : tone === 'warn'
      ? 'text-amber-700'
      : tone === 'alert'
      ? 'text-red-700'
      : 'text-slate-900';

  return (
    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
      <div className={`text-xl font-bold font-mono-tabular ${accent}`}>{value}</div>
      <div className="text-xs font-semibold text-slate-800 mt-0.5">{label}</div>
      {sub && <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">{sub}</div>}
    </div>
  );
}
