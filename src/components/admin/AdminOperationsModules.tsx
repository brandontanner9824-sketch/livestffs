import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Image as ImageIcon,
  Layers,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { FIRESTORE_TARGETS, uploadToStorage } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  loadImmutableAuditLogs,
  type AdminCommandState,
} from '../../lib/adminCommandStore';
import { buildSearchTokens, slugify } from '../../lib/catalogUtils';
import {
  ALL_LANGUAGE_CODES,
  buildLocalizedProductPath,
  isSupportedLanguage,
  type SupportedLanguage,
} from '../../lib/i18n';
import { buildCanonicalUrl, buildLanguageHomeUrl } from '../../lib/siteIdentity';
import {
  auditAndCleanProductContent,
  isApprovedFirebaseImageUrl,
} from '../../lib/contentSanitizer';
import { compressImageToWebP } from '../../lib/imageOptimizer';
import {
  loadContentEnhancementConfig,
  saveContentEnhancementConfig,
  type ContentEnhancementConfig,
} from '../../lib/productPresentation';
import type { Banner, Brand, Category, Product } from '../../types/ecommerce';

interface AdminOperationsModulesProps {
  mode: 'enhancements' | 'media_imports' | 'marketing_seo' | 'audit_firestore';
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  cmdState: AdminCommandState;
  updateCmdState: (updater: (prev: AdminCommandState) => AdminCommandState) => void;
  onNotice: (msg: string) => void;
}

export function AdminOperationsModules({
  mode,
  allProducts,
  allCategories,
  allBrands,
  allBanners,
  cmdState,
  updateCmdState,
  onNotice,
}: AdminOperationsModulesProps) {
  const {
    user,
    activeDb,
    activeDatabaseId,
    activeProductsCollection,
    switchFirestoreDatabase,
    switchProductsCollection,
    currencyRates,
    updateCurrencyRate,
    products: storeProducts,
  } = useStore();

  const productPool = allProducts.length > 0 ? allProducts : storeProducts;

  // Content Enhancement Controls
  const [enhConfig, setEnhConfig] = useState<ContentEnhancementConfig>(() =>
    loadContentEnhancementConfig()
  );
  const [selectedEnhProdId, setSelectedEnhProdId] = useState('');
  const [enhSummaryOverview, setEnhSummaryOverview] = useState('');
  const [enhPkgContents, setEnhPkgContents] = useState('');
  const [enhWarranty, setEnhWarranty] = useState('');

  // Extended Import Parser State
  const [importFormat, setImportFormat] = useState<'csv' | 'tsv' | 'json' | 'xml_feed'>('csv');
  const [importRaw, setImportRaw] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  // Media Upload & Inspect Filter
  const [mediaFilter, setMediaFilter] = useState<'all' | 'products' | 'categories' | 'brands' | 'banners'>('all');
  const [targetCollectionInput, setTargetCollectionInput] = useState(activeProductsCollection);

  const persistEnhConfig = (next: ContentEnhancementConfig) => {
    setEnhConfig(next);
    saveContentEnhancementConfig(next);
  };

  // Duplicate image detection across live catalog
  const mediaInventory = useMemo(() => {
    const urls: Array<{ kind: 'product' | 'category' | 'brand' | 'banner'; label: string; url: string }> = [];
    productPool.forEach((p) => {
      if (p.mainImage) urls.push({ kind: 'product', label: `${p.sku} · ${p.productName}`, url: p.mainImage });
    });
    allCategories.forEach((c) => {
      if (c.image) urls.push({ kind: 'category', label: `CAT: ${c.categoryName}`, url: c.image });
    });
    allBrands.forEach((b) => {
      if (b.logo) urls.push({ kind: 'brand', label: `BRAND: ${b.brandName}`, url: b.logo });
    });
    allBanners.forEach((b) => {
      if (b.image) urls.push({ kind: 'banner', label: `BANNER: ${b.title}`, url: b.image });
    });
    const dupMap = new Map<string, string[]>();
    urls.forEach((u) => dupMap.set(u.url, [...(dupMap.get(u.url) || []), u.label]));
    const duplicateGroups = Array.from(dupMap.entries())
      .filter(([, labels]) => labels.length > 1)
      .map(([url, labels]) => ({ url, labels }));
    return { urls, duplicateCount: duplicateGroups.length, duplicateGroups };
  }, [productPool, allCategories, allBrands, allBanners]);

  // 1. ADMIN CONTENT ENHANCEMENT CONTROLS
  if (mode === 'enhancements') {
    const selectedProduct = productPool.find((p) => p.productId === selectedEnhProdId) || productPool[0];
    const currentOverride = selectedProduct ? enhConfig.overrides[selectedProduct.productId] : undefined;

    return (
      <div className="space-y-6">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Product Content Enrichment & Presentation Controls</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Original Firestore fields remain untouched. Control how structured presentation layers (highlights, summaries, spec groups, 12 accordions) render when source data is brief.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold bg-white border border-slate-200 px-3 py-2 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={enhConfig.globalEnabled}
                  onChange={(e) => {
                    persistEnhConfig({ ...enhConfig, globalEnabled: e.target.checked });
                    onNotice(`Global Content Enhancements ${e.target.checked ? 'Enabled' : 'Disabled'}.`);
                  }}
                />
                <span>Enable Structured Enhancements</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold bg-white border border-slate-200 px-3 py-2 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={enhConfig.autoApproveAi}
                  onChange={(e) => {
                    persistEnhConfig({ ...enhConfig, autoApproveAi: e.target.checked });
                    onNotice(`Auto-Approve Presentation Layers ${e.target.checked ? 'Active' : 'Paused'}.`);
                  }}
                />
                <span>Auto-Approve Presentation Layers</span>
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 border border-slate-200 rounded-xl bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Select Firestore Product to Customize ({productPool.length})</h3>
            <select
              value={selectedProduct?.productId || ''}
              onChange={(e) => {
                const pid = e.target.value;
                setSelectedEnhProdId(pid);
                const ov = enhConfig.overrides[pid];
                setEnhSummaryOverview(ov?.customSummaryBlocks?.overview || '');
                setEnhPkgContents((ov?.customPackageContents || []).join('\n'));
                setEnhWarranty(ov?.customWarrantyNote || '');
              }}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {productPool.slice(0, 200).map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.sku} — {p.productName}
                </option>
              ))}
            </select>

            {selectedProduct && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                <div className="font-bold text-slate-900">{selectedProduct.productName}</div>
                <div className="text-slate-500">Original Firestore Price: EUR {selectedProduct.price}</div>
                <div className="text-slate-500 line-clamp-2">Raw Summary: {selectedProduct.shortDescription}</div>
                <div className="font-semibold text-teal-700">
                  Status: {currentOverride ? (currentOverride.enabled ? 'Custom Layer Active' : 'Enhancement Disabled for SKU') : 'Using Global Structuring'}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Structured Layer Overrides (Non-Destructive Presentation Only)
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Custom Structured Overview Summary (Optional)
              </label>
              <textarea
                rows={2}
                value={enhSummaryOverview}
                onChange={(e) => setEnhSummaryOverview(e.target.value)}
                placeholder="Leave blank to preserve auto-structured Firestore description..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Package Contents Breakdown (One item per line)
              </label>
              <textarea
                rows={3}
                value={enhPkgContents}
                onChange={(e) => setEnhPkgContents(e.target.value)}
                placeholder="1× Main Equipment Unit&#10;1× Mounting Kit&#10;1× Commercial Warranty Certificate"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Warranty Panel Override Note
              </label>
              <input
                value={enhWarranty}
                onChange={(e) => setEnhWarranty(e.target.value)}
                placeholder={selectedProduct?.warranty || '24-Month Commercial Warranty'}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            {selectedProduct && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedProduct.productId;
                    const next: ContentEnhancementConfig = {
                      ...enhConfig,
                      overrides: {
                        ...enhConfig.overrides,
                        [pid]: {
                          productId: pid,
                          enabled: true,
                          approved: true,
                          approvedAt: new Date().toISOString(),
                          customSummaryBlocks: enhSummaryOverview.trim() ? { overview: enhSummaryOverview.trim() } : undefined,
                          customPackageContents: enhPkgContents
                            .split('\n')
                            .map((s) => s.trim())
                            .filter(Boolean),
                          customWarrantyNote: enhWarranty.trim() || undefined,
                        },
                      },
                    };
                    persistEnhConfig(next);
                    onNotice(`Approved structured presentation enhancement for ${selectedProduct.sku}.`);
                  }}
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approve & Save Product Layer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedProduct.productId;
                    const next: ContentEnhancementConfig = {
                      ...enhConfig,
                      overrides: {
                        ...enhConfig.overrides,
                        [pid]: {
                          productId: pid,
                          enabled: false,
                          approved: false,
                        },
                      },
                    };
                    persistEnhConfig(next);
                    onNotice(`Disabled enhancement layer for ${selectedProduct.sku} (showing raw data only).`);
                  }}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  Disable Enhancement for This SKU
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. EXTENDED IMPORT ENGINE + MEDIA MANAGEMENT CENTRE
  if (mode === 'media_imports') {
    const handleBulkImport = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!importRaw.trim()) return;
      setImporting(true);
      const errs: string[] = [];
      let parsedRows: Array<Record<string, unknown>> = [];

      try {
        if (importFormat === 'json') {
          const parsed = JSON.parse(importRaw);
          parsedRows = Array.isArray(parsed) ? parsed : [parsed];
        } else if (importFormat === 'csv' || importFormat === 'tsv') {
          const delim = importFormat === 'tsv' ? '\t' : ',';
          const lines = importRaw.trim().split(/\r?\n/);
          const headers = lines[0].split(delim).map((h) => h.trim().replace(/^"|"$/g, ''));
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
            const obj: Record<string, unknown> = {};
            headers.forEach((h, idx) => {
              obj[h] = cols[idx] ?? '';
            });
            parsedRows.push(obj);
          }
        } else {
          const docXml = new DOMParser().parseFromString(importRaw, 'text/xml');
          const items = Array.from(docXml.querySelectorAll('item'));
          items.forEach((el) => {
            const title = el.querySelector('title')?.textContent?.trim() || '';
            const priceStr = el.querySelector('price, g\\:price')?.textContent?.replace(/[^0-9.]/g, '') || '0';
            const sku = el.querySelector('id, g\\:id, mpn')?.textContent?.trim() || `IMP-${Date.now()}`;
            parsedRows.push({
              productName: title,
              sku,
              price: Number(priceStr) || 0,
              shortDescription: el.querySelector('description')?.textContent?.trim() || '',
              mainImage: el.querySelector('image_link, g\\:image_link')?.textContent?.trim() || '',
            });
          });
        }

        const batch = writeBatch(activeDb);
        let importedCount = 0;
        for (let idx = 0; idx < parsedRows.length && idx < 400; idx++) {
          const r = parsedRows[idx];
          const name = String(r.productName ?? r.name ?? r.title ?? '').trim();
          const sku = String(r.sku ?? r.SKU ?? r.id ?? '').trim();
          const price = Number(r.price ?? 0);
          if (!name || !sku) {
            errs.push(`Row ${idx + 1}: Missing required name or SKU.`);
            continue;
          }
          if (!Number.isFinite(price) || price < 0) {
            errs.push(`Row ${idx + 1} (${sku}): Invalid numeric price.`);
            continue;
          }
          const pid = slugify(sku) || `imp_${Date.now()}_${idx}`;
          const audited = auditAndCleanProductContent(r as Record<string, any>, pid, { sku });
          const rawImg = String(r.mainImage || '').trim();
          const approvedImg = isApprovedFirebaseImageUrl(rawImg) ? rawImg : '';
          if (rawImg && !approvedImg) {
            errs.push(`Row ${idx + 1} (${sku}): External non-Firebase image URL stripped.`);
          }
          batch.set(
            doc(activeDb, activeProductsCollection, pid),
            {
              productId: pid,
              productName: audited.productName.slice(0, 240),
              slug: slugify(audited.productName) || pid,
              sku: sku.slice(0, 64),
              categoryId: String(r.categoryId || allCategories[0]?.categoryId || 'uncategorized'),
              price,
              currency: 'EUR',
              shortDescription: audited.shortDescription.slice(0, 600),
              longDescription: audited.longDescription.slice(0, 10000),
              mainImage: approvedImg,
              stockQuantity: Math.max(0, Math.trunc(Number(r.stockQuantity ?? 10))),
              stockStatus: 'in_stock',
              status: 'active',
              searchTokens: buildSearchTokens({ productName: audited.productName, sku }),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          importedCount++;
        }
        if (importedCount > 0) await batch.commit();
        setImportErrors(errs);
        onNotice(`Imported ${importedCount} products into ${activeProductsCollection}${errs.length ? ` (${errs.length} validation warnings)` : ''}.`);
      } catch (err) {
        setImportErrors([String(err)]);
      } finally {
        setImporting(false);
      }
    };

    return (
      <div className="space-y-8">
        <form onSubmit={handleBulkImport} className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                <span>Multi-Format Catalog Import & Validation Engine</span>
              </h2>
              <p className="text-xs text-slate-500">
                Supports CSV, Excel TSV, JSON, XML, Google Merchant Center Feeds & Facebook Catalog Feeds.
              </p>
            </div>
            <select
              value={importFormat}
              onChange={(e) => setImportFormat(e.target.value as typeof importFormat)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="csv">CSV (Comma Separated)</option>
              <option value="tsv">Excel Paste (TSV)</option>
              <option value="json">JSON Product Array</option>
              <option value="xml_feed">Google Merchant / Facebook XML Feed</option>
            </select>
          </div>

          <textarea
            rows={5}
            value={importRaw}
            onChange={(e) => setImportRaw(e.target.value)}
            placeholder="Paste CSV/TSV rows (productName,sku,price,categoryId,shortDescription,mainImage), JSON array, or XML feed items..."
            className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={importing}
              className="px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
            >
              {importing ? 'Validating & Importing...' : 'Validate & Commit Import to Firestore'}
            </button>
          </div>

          {importErrors.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
              <div className="font-bold">Automated Import Error Report:</div>
              {importErrors.map((err, i) => <div key={i}>· {err}</div>)}
            </div>
          )}
        </form>

        {/* Image & Media Management Centre */}
        <section className="border border-slate-200 rounded-xl bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-blue-600" />
                <span>Media Library & WebP Storage Manager ({mediaInventory.urls.length} Assets · {mediaInventory.duplicateCount} Duplicates)</span>
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={mediaFilter}
                onChange={(e) => setMediaFilter(e.target.value as typeof mediaFilter)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                <option value="all">All Asset Types</option>
                <option value="products">Products ({productPool.filter((p) => p.mainImage).length})</option>
                <option value="categories">Categories ({allCategories.filter((c) => c.image).length})</option>
                <option value="brands">Brands ({allBrands.filter((b) => b.logo).length})</option>
                <option value="banners">Banners ({allBanners.length})</option>
              </select>
              <label className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>WebP Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const comp = await compressImageToWebP(f, 1600, 0.85);
                    const url = await uploadToStorage('products', comp, user?.uid);
                    onNotice(`Uploaded optimized WebP asset: ${url}`);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {mediaInventory.urls
              .filter((u) => mediaFilter === 'all' || u.kind === mediaFilter.slice(0, -1))
              .slice(0, 24)
              .map((item, idx) => (
                <div key={`${item.url}-${idx}`} className="border border-slate-200 rounded-xl p-2 bg-slate-50 space-y-1.5">
                  <img
                    src={item.url}
                    alt={item.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-24 object-contain bg-white rounded-lg"
                  />
                  <div className="text-[11px] font-medium text-slate-800 truncate">{item.label}</div>
                </div>
              ))}
          </div>

          {mediaInventory.duplicateGroups.length > 0 && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="text-xs font-bold text-slate-900">
                Duplicate Media Assets Detected ({mediaInventory.duplicateGroups.length})
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 text-xs">
                {mediaInventory.duplicateGroups.slice(0, 20).map((grp) => (
                  <div key={grp.url} className="py-1.5 flex flex-wrap justify-between gap-2">
                    <span className="font-mono-tabular text-slate-600 truncate max-w-md">{grp.url}</span>
                    <span className="text-amber-700 font-semibold">
                      Used by {grp.labels.length}: {grp.labels.slice(0, 3).join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // 3. MARKETING, GOOGLE INTEGRATIONS, MULTI-SITE & CURRENCY
  if (mode === 'marketing_seo') {
    const generateXmlSitemap = () => {
      const urls = [
        ...ALL_LANGUAGE_CODES.map((lang) => buildLanguageHomeUrl(lang)),
        ...allCategories.map((c) => buildCanonicalUrl(`/en/category/${c.slug}`)),
        ...allBrands.map((b) => buildCanonicalUrl(`/en/brands/${b.slug}`)),
        ...productPool.slice(0, 5000).map((p) => {
          const lang: SupportedLanguage = isSupportedLanguage(p.language) ? p.language : 'en';
          return buildCanonicalUrl(buildLocalizedProductPath(lang, p.slug));
        }),
      ];
      const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
        .map((u) => `<url><loc>${u}</loc></url>`)
        .join('')}</urlset>`;
      const blob = new Blob([xml], { type: 'application/xml' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sitemap.xml';
      a.click();
      onNotice(`Generated canonical XML Sitemap covering ${urls.length} URLs for supplies-for-sales.com.`);
    };

    return (
      <div className="space-y-8">
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              <span>Multi-Website Verticals ({cmdState.websites.length})</span>
            </h3>
            <div className="divide-y divide-slate-100">
              {cmdState.websites.map((w) => (
                <div key={w.websiteId} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{w.name}</div>
                    <div className="text-slate-500 font-mono-tabular">{w.domain} · {w.defaultCurrency}</div>
                  </div>
                  <span className={`font-semibold uppercase ${w.status === 'active' ? 'text-teal-700' : 'text-amber-700'}`}>
                    {w.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Live Multi-Currency Exchange Rates (Base EUR)</h3>
            <div className="grid grid-cols-2 gap-3">
              {(['ZAR', 'USD', 'GBP', 'NAD'] as const).map((code) => (
                <div key={code} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="text-xs font-bold text-slate-700">{code} (per 1 EUR)</div>
                  <input
                    type="number"
                    step="0.01"
                    value={currencyRates[code].rateFromEur}
                    onChange={(e) => updateCurrencyRate(code, Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-200 rounded bg-white"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Google Integrations (GA4, GTM, Merchant Center, Search Console, Performance Max)
            </h3>
            <button
              type="button"
              onClick={generateXmlSitemap}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Dynamic sitemap.xml</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              placeholder="Google Analytics GA4 ID"
              value={cmdState.googleIntegrations.gaMeasurementId}
              onChange={(e) =>
                updateCmdState((p) => ({
                  ...p,
                  googleIntegrations: { ...p.googleIntegrations, gaMeasurementId: e.target.value },
                }))
              }
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
            <input
              placeholder="Google Ads / PMax ID"
              value={cmdState.googleIntegrations.googleAdsId}
              onChange={(e) =>
                updateCmdState((p) => ({
                  ...p,
                  googleIntegrations: { ...p.googleIntegrations, googleAdsId: e.target.value },
                }))
              }
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
            <input
              placeholder="Google Merchant Center ID"
              value={cmdState.googleIntegrations.merchantCenterId}
              onChange={(e) =>
                updateCmdState((p) => ({
                  ...p,
                  googleIntegrations: { ...p.googleIntegrations, merchantCenterId: e.target.value },
                }))
              }
              className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
        </section>
      </div>
    );
  }

  // 4. AUDIT LEDGER & FIRESTORE CONTROL CENTRE
  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600" />
            <span>Firestore Control Centre ({activeDatabaseId})</span>
          </h3>
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-slate-700">Switch Firestore Database Instance:</div>
            <div className="flex flex-wrap gap-2">
              {FIRESTORE_TARGETS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => switchFirestoreDatabase(t.databaseId)}
                  className={`px-3 py-2 rounded-lg font-mono-tabular text-xs border ${
                    activeDatabaseId === t.databaseId
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {t.databaseId}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2 items-center pt-2">
            <input
              value={targetCollectionInput}
              onChange={(e) => setTargetCollectionInput(e.target.value)}
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              placeholder="products collection name"
            />
            <button
              type="button"
              onClick={() => switchProductsCollection(targetCollectionInput)}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Switch Products Collection
            </button>
          </div>
        </div>

        {(() => {
          const auditLogs = loadImmutableAuditLogs();
          return (
            <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <span>Immutable Activity Audit Ledger ({auditLogs.length})</span>
              </h3>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Administrative actions automatically append tamper-evident audit entries here.
                  </div>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="py-2 text-xs flex justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900">{log.action} · {log.target}</div>
                        <div className="text-slate-500">{log.afterValue} ({log.actorName})</div>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {log.timestamp.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </section>
    </div>
  );
}
