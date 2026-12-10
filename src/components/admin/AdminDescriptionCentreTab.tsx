import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileText,
  Globe,
  Layers,
  Lock,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Table2,
  Wand2,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  CategorizedSpecificationTables,
  DedicatedFulfillmentPanels,
  LongDescriptionTenSections,
  ProductDropdownAccordions,
  ProductHighlightCardsGrid,
  ShortDescriptionBuyingSummary,
} from '../ProductDescriptionViews';
import {
  buildManagedProductDescription,
  formatManagedDescriptionsForFirestore,
  type ManagedProductDescription,
} from '../../lib/productDescriptionEngine';
import { verifyPatchRespectsGuardrails } from '../../lib/autonomousOpsEngine';
import { ALL_LANGUAGE_CODES, type SupportedLanguage } from '../../lib/i18n';
import type { Brand, Category, Product } from '../../types/ecommerce';

interface AdminDescriptionCentreTabProps {
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  onNotice: (msg: string) => void;
}

type PreviewMode = 'editor' | 'desktop' | 'mobile' | 'dropdowns' | 'tables';
type QueueFilter = 'flagged' | 'links_cleaned' | 'ready' | 'all';

export function AdminDescriptionCentreTab({
  allProducts,
  allCategories,
  allBrands,
  onNotice,
}: AdminDescriptionCentreTabProps) {
  const { user, isAdmin, activeDb, activeProductsCollection } = useStore();

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('flagged');
  const [langFilter, setLangFilter] = useState<'all' | SupportedLanguage>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('editor');

  // Editable draft buffers for the selected product
  const [draftShort, setDraftShort] = useState('');
  const [draftLong, setDraftLong] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Gemini AI Description Assistant state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatusNote, setAiStatusNote] = useState('');
  const [aiEvidence, setAiEvidence] = useState<string[]>([]);
  const [aiFactVerified, setAiFactVerified] = useState<boolean | null>(null);

  const categoryMap = useMemo(
    () => new Map(allCategories.map((c) => [c.categoryId, c])),
    [allCategories]
  );
  const brandMap = useMemo(
    () => new Map(allBrands.map((b) => [b.brandId, b])),
    [allBrands]
  );

  // Audit all Firestore products through the mandatory description engine
  const managedList = useMemo(() => {
    return allProducts.map((p) => {
      const cat = categoryMap.get(p.categoryId)?.categoryName || '';
      const sub = p.subcategoryId ? categoryMap.get(p.subcategoryId)?.categoryName || '' : '';
      const brand = p.brandId ? brandMap.get(p.brandId)?.brandName || '' : '';
      return {
        product: p,
        managed: buildManagedProductDescription({
          product: p,
          brandName: brand,
          categoryName: cat,
          subcategoryName: sub,
        }),
      };
    });
  }, [allProducts, categoryMap, brandMap]);

  const stats = useMemo(() => {
    const total = managedList.length;
    const flagged = managedList.filter((m) => m.managed.compliance.flagged).length;
    const linksCleaned = managedList.filter(
      (m) => m.managed.compliance.cleanedViolationsCount > 0
    ).length;
    const ready = total - flagged;
    return { total, flagged, linksCleaned, ready };
  }, [managedList]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return managedList.filter(({ product, managed }) => {
      if (langFilter !== 'all' && managed.language !== langFilter) return false;
      if (queueFilter === 'flagged' && !managed.compliance.flagged) return false;
      if (queueFilter === 'links_cleaned' && managed.compliance.cleanedViolationsCount === 0)
        return false;
      if (queueFilter === 'ready' && managed.compliance.flagged) return false;
      if (!q) return true;
      return (
        product.productName.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        managed.compliance.flagReasons.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [managedList, langFilter, queueFilter, searchQuery]);

  // Keep a valid selected product
  const activeEntry = useMemo(() => {
    if (selectedProductId) {
      const found = managedList.find((m) => m.product.productId === selectedProductId);
      if (found) return found;
    }
    return filteredQueue[0] || managedList[0] || null;
  }, [selectedProductId, managedList, filteredQueue]);

  useEffect(() => {
    if (!activeEntry) return;
    setDraftShort(activeEntry.product.shortDescription || '');
    setDraftLong(activeEntry.product.longDescription || '');
    setAiStatusNote('');
    setAiEvidence([]);
    setAiFactVerified(null);
  }, [activeEntry?.product.productId]);

  // Live preview computed from current editor drafts (never raw text!)
  const livePreviewManaged: ManagedProductDescription | null = useMemo(() => {
    if (!activeEntry) return null;
    const p = activeEntry.product;
    return buildManagedProductDescription({
      product: p,
      brandName: p.brandId ? brandMap.get(p.brandId)?.brandName || '' : '',
      categoryName: categoryMap.get(p.categoryId)?.categoryName || '',
      subcategoryName: p.subcategoryId
        ? categoryMap.get(p.subcategoryId)?.categoryName || ''
        : '',
      overrideShortDescription: draftShort,
      overrideLongDescription: draftLong,
    });
  }, [activeEntry, draftShort, draftLong, brandMap, categoryMap]);

  const handleInstantRestructure = () => {
    if (!livePreviewManaged) return;
    const formatted = formatManagedDescriptionsForFirestore(livePreviewManaged);
    setDraftShort(formatted.shortDescription);
    setDraftLong(formatted.longDescription);
    setAiFactVerified(true);
    setAiEvidence([]);
    setAiStatusNote(
      'Restructured strictly from existing Firestore content into Buying Summary Short Description and 10-Section Long Description (0 facts invented, external links stripped).'
    );
  };

  const handleGeminiAssist = async () => {
    if (!activeEntry) return;
    setAiLoading(true);
    setAiStatusNote('');
    setAiEvidence([]);
    setAiFactVerified(null);
    try {
      const p = activeEntry.product;
      const res = await fetch('/api/ai/product-intelligence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rewrite_description',
          product: {
            productId: p.productId,
            sku: p.sku,
            productName: p.productName,
            language: p.language || 'en',
            brand: p.brandId ? brandMap.get(p.brandId)?.brandName : '',
            category: categoryMap.get(p.categoryId)?.categoryName || '',
            shortDescription: draftShort || p.shortDescription || '',
            longDescription: draftLong || p.longDescription || '',
            highlights: p.highlights || [],
            specifications: p.specifications || {},
            attributes: p.attributes || {},
            weight: p.weight,
            length: p.length,
            width: p.width,
            height: p.height,
            warranty: p.warranty,
            shippingInfo: p.shippingInfo,
            returnInfo: p.returnInfo,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI Description Assistant request failed.');
      }
      if (data.shortDescription) setDraftShort(String(data.shortDescription));
      if (data.longDescription) setDraftLong(String(data.longDescription));
      setAiFactVerified(Boolean(data.factVerified));
      setAiEvidence(Array.isArray(data.evidenceSnippets) ? data.evidenceSnippets : []);
      setAiStatusNote(
        data.factVerified
          ? 'AI restructured strictly from Firestore facts — all numeric measurement tokens verified against source.'
          : `Review required before approval: flagged unverified tokens (${(data.flaggedUnverifiedTokens || []).join(', ')}).`
      );
    } catch (err) {
      setAiStatusNote(
        err instanceof Error ? err.message : 'Unable to reach AI Description Assistant.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleApproveAndSaveSingle = async () => {
    if (!activeEntry || !livePreviewManaged) return;
    if (!isAdmin) {
      onNotice('Only Administrators can approve and save product descriptions to Firestore.');
      return;
    }
    const patch: Record<string, unknown> = {
      shortDescription: draftShort.trim(),
      longDescription: draftLong.trim(),
      highlights: livePreviewManaged.buyingSummary.keyFeatures.slice(0, 12),
    };
    if (!verifyPatchRespectsGuardrails(patch)) {
      onNotice('Guardrail blocked: disallowed field in description patch.');
      return;
    }
    setSavingSingle(true);
    try {
      await updateDoc(doc(activeDb, activeProductsCollection, activeEntry.product.productId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });

      const histId = `desc_appr_${Date.now()}`;
      await setDoc(doc(db, 'aiApprovalHistory', histId), {
        historyId: histId,
        recommendationId: `desc_${activeEntry.product.productId}`,
        module: 'description_rewrite',
        productId: activeEntry.product.productId,
        sku: activeEntry.product.sku,
        productName: activeEntry.product.productName,
        action: 'approved',
        actorEmail: user?.email || 'admin',
        actorUid: user?.uid || 'admin',
        reason: `Admin approved structured Short & 10-Section Long Description (/${livePreviewManaged.language}/).`,
        previousSnapshot: {
          shortDescription: activeEntry.product.shortDescription || '',
          longDescription: activeEntry.product.longDescription || '',
        },
        appliedPatch: patch,
        createdAt: new Date().toISOString(),
      });

      onNotice(
        `Approved and saved structured descriptions for ${activeEntry.product.sku} (/${livePreviewManaged.language}/) in Firestore.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save description changes.');
    } finally {
      setSavingSingle(false);
    }
  };

  const handleBulkUpdateDescriptions = async () => {
    if (!isAdmin) {
      onNotice('Only Administrators can run bulk description updates.');
      return;
    }
    const candidates = filteredQueue
      .filter(
        ({ managed }) =>
          managed.compliance.flagged || managed.compliance.cleanedViolationsCount > 0
      )
      .slice(0, 50);

    if (candidates.length === 0) {
      onNotice('No flagged products found in the current filter for bulk structuring.');
      return;
    }

    setBulkBusy(true);
    try {
      const batch = writeBatch(activeDb);
      for (const { product, managed } of candidates) {
        const formatted = formatManagedDescriptionsForFirestore(managed);
        const patch = {
          shortDescription: formatted.shortDescription,
          longDescription: formatted.longDescription,
          highlights: formatted.highlights,
        };
        if (verifyPatchRespectsGuardrails(patch)) {
          batch.update(doc(activeDb, activeProductsCollection, product.productId), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();

      const histId = `desc_bulk_${Date.now()}`;
      await setDoc(doc(db, 'aiApprovalHistory', histId), {
        historyId: histId,
        recommendationId: `bulk_desc_${langFilter}`,
        module: 'description_rewrite',
        productId: candidates[0].product.productId,
        sku: candidates[0].product.sku,
        productName: `Bulk Description Structuring (${candidates.length} SKUs · ${langFilter.toUpperCase()})`,
        action: 'approved',
        actorEmail: user?.email || 'admin',
        actorUid: user?.uid || 'admin',
        reason: `Admin approved deterministic bulk structuring across ${candidates.length} product(s). Strict language isolation maintained; zero specs or prices altered.`,
        previousSnapshot: {},
        appliedPatch: { count: candidates.length, scopeLanguage: langFilter },
        createdAt: new Date().toISOString(),
      });

      onNotice(
        `Bulk updated ${candidates.length} product description(s) in Firestore with strict language isolation and zero fabricated specs.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Bulk description update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
            <FileText className="w-4 h-4" />
            <span>Mandatory Product Description Management System</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            Admin Description Centre & Live Multi-Layout Previewer
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            No product is ever rendered from raw Firestore text. Edit, restructure, verify language isolation, preview Desktop / Mobile / Dropdowns / Tables, and approve single or bulk Firestore updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50">
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <select
              aria-label="Filter by isolated language"
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value as 'all' | SupportedLanguage)}
              className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
            >
              <option value="all">All 11 Languages</option>
              {ALL_LANGUAGE_CODES.map((code) => (
                <option key={code} value={code}>
                  /{code}/ Isolated
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!isAdmin || bulkBusy}
            onClick={handleBulkUpdateDescriptions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {bulkBusy
                ? 'Bulk Structuring...'
                : `Bulk Restructure (${Math.min(
                    50,
                    filteredQueue.filter((i) => i.managed.compliance.flagged).length
                  )} Flagged)`}
            </span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-semibold uppercase text-[11px]">Products Managed</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
            {stats.total.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">100% structured on storefront</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-semibold uppercase text-[11px]">Flagged Missing Fields</div>
          <div className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            {stats.flagged.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Need short/long/spec/image review</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-semibold uppercase text-[11px]">External Links Sanitized</div>
          <div className="text-2xl font-bold font-mono-tabular text-red-700 mt-1">
            {stats.linksCleaned.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">URLs, emails, phones stripped</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-semibold uppercase text-[11px]">Fully Compliant</div>
          <div className="text-2xl font-bold font-mono-tabular text-emerald-700 mt-1">
            {stats.ready.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Pass all 5 rules + media + locale</div>
        </div>
      </div>

      {/* Main Split Workspace: Product Queue + Editor / Live Multi-Mode Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Queue */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 max-h-[820px]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, title, or flag..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'flagged', label: 'Flagged' },
                { id: 'links_cleaned', label: 'Cleaned' },
                { id: 'ready', label: 'Ready' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id)}
                className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                  queueFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="text-[11px] text-slate-500 font-mono-tabular">
            Showing {Math.min(80, filteredQueue.length)} of {filteredQueue.length} products
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {filteredQueue.slice(0, 80).map(({ product, managed }) => {
              const selected = activeEntry?.product.productId === product.productId;
              return (
                <button
                  key={product.productId}
                  type="button"
                  onClick={() => setSelectedProductId(product.productId)}
                  className={`w-full text-left p-3 transition-colors ${
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                    <span className="font-semibold text-slate-700 truncate">{product.sku}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className="uppercase text-slate-400">/{managed.language}/</span>
                      <span
                        className={`font-bold ${
                          managed.compliance.flagged ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {managed.compliance.passedCoreRules}/5
                      </span>
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                    {product.productName}
                  </div>
                  {managed.compliance.flagReasons.length > 0 && (
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {managed.compliance.flagReasons[0]}
                    </div>
                  )}
                </button>
              );
            })}
            {filteredQueue.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                No products match this filter.
              </div>
            )}
          </div>
        </div>

        {/* Right Workspace: Editor & 4 Live Previews */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!activeEntry || !livePreviewManaged ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Select a product from the queue to inspect, edit, and preview structured descriptions.
            </div>
          ) : (
            <>
              {/* Product Header + Mode Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono-tabular text-slate-500">
                    <span>{activeEntry.product.sku}</span>
                    <span>·</span>
                    <span className="uppercase font-bold text-blue-700">
                      /{livePreviewManaged.language}/ (Isolated)
                    </span>
                    <span>·</span>
                    <span>Readiness {livePreviewManaged.compliance.readinessPercent}%</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 truncate mt-0.5">
                    {activeEntry.product.productName}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'editor', label: 'Edit Descriptions', icon: FileText },
                      { id: 'desktop', label: 'Preview Product', icon: Monitor },
                      { id: 'mobile', label: 'Preview Mobile', icon: Smartphone },
                      { id: 'dropdowns', label: 'Preview Dropdowns', icon: ChevronDown },
                      { id: 'tables', label: 'Preview Tables', icon: Table2 },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPreviewMode(m.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                          previewMode === m.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5 Mandatory Rules + Compliance Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                {[
                  { label: 'Product Title', ok: livePreviewManaged.compliance.hasProductTitle },
                  {
                    label: 'Short Description',
                    ok: livePreviewManaged.compliance.hasDetailedShortDescription,
                  },
                  {
                    label: 'Long Description',
                    ok: livePreviewManaged.compliance.hasDetailedLongDescription,
                  },
                  {
                    label: 'Spec Tables',
                    ok: livePreviewManaged.compliance.hasSpecificationTables,
                  },
                  {
                    label: '11 Dropdowns',
                    ok: livePreviewManaged.compliance.hasDropdownSections,
                  },
                ].map((chk) => (
                  <div
                    key={chk.label}
                    className="flex items-center gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {chk.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-800 truncate">{chk.label}</span>
                  </div>
                ))}
              </div>

              {/* AI Description Assistant Bar */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-slate-700 max-w-lg">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    <strong>AI Guardrail Active:</strong> Restructures existing Firestore text, builds tables & dropdowns, and strips external links. Never invents features, measurements, specs, warranty, or certifications.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInstantRestructure}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Auto-Restructure</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleGeminiAssist}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiLoading ? 'Structuring...' : 'AI Assistant Rewrite'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isAdmin || savingSingle}
                    onClick={handleApproveAndSaveSingle}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{savingSingle ? 'Saving...' : 'Approve & Save'}</span>
                  </button>
                </div>
              </div>

              {aiStatusNote && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                    aiFactVerified === false
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-teal-50 border-teal-200 text-teal-900'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {aiFactVerified === false ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{aiStatusNote}</span>
                  </div>
                  {aiEvidence.length > 0 && (
                    <div className="text-[11px] opacity-80">
                      Source evidence: {aiEvidence.slice(0, 3).join(' | ')}
                    </div>
                  )}
                </div>
              )}

              {/* MODE 1: EDITOR */}
              {previewMode === 'editor' && (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-800">
                        Short Description (Structured Buying Summary — Displayed Near Add To Cart)
                      </label>
                      <span className="text-[11px] font-mono-tabular text-slate-500">
                        {draftShort.length} chars
                      </span>
                    </div>
                    <textarea
                      rows={6}
                      value={draftShort}
                      onChange={(e) => setDraftShort(e.target.value)}
                      placeholder="Product Summary, Key Features, Quick Specifications, Package Includes, Warranty..."
                      className="w-full p-3 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white leading-relaxed"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-800">
                        Long Description (Mandatory 10-Section Structured Overview)
                      </label>
                      <span className="text-[11px] font-mono-tabular text-slate-500">
                        {draftLong.length} chars
                      </span>
                    </div>
                    <textarea
                      rows={12}
                      value={draftLong}
                      onChange={(e) => setDraftLong(e.target.value)}
                      placeholder="1. Product Overview ... 10. Additional Product Details"
                      className="w-full p-3 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white leading-relaxed"
                    />
                  </div>

                  {livePreviewManaged.compliance.cleanedViolationsCount > 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                      <strong>Cleaned on display:</strong>{' '}
                      {livePreviewManaged.compliance.cleanedViolations.join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* MODE 2: PREVIEW PRODUCT (DESKTOP) */}
              {previewMode === 'desktop' && (
                <div className="space-y-6 border border-slate-200 rounded-xl p-5 bg-slate-50/40 max-h-[680px] overflow-y-auto">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Live Desktop Storefront Preview (/{livePreviewManaged.language}/)</span>
                  </div>
                  <ShortDescriptionBuyingSummary managed={livePreviewManaged} />
                  <ProductHighlightCardsGrid managed={livePreviewManaged} />
                  <DedicatedFulfillmentPanels managed={livePreviewManaged} />
                  <LongDescriptionTenSections managed={livePreviewManaged} />
                </div>
              )}

              {/* MODE 3: PREVIEW MOBILE LAYOUT (390px FRAME) */}
              {previewMode === 'mobile' && (
                <div className="flex justify-center bg-slate-100 border border-slate-200 rounded-xl p-4">
                  <div className="w-full max-w-[390px] bg-white border border-slate-300 rounded-2xl p-4 space-y-5 max-h-[680px] overflow-y-auto shadow-sm">
                    <div className="text-center text-[11px] font-mono-tabular text-slate-400 border-b border-slate-100 pb-2">
                      Mobile Viewport Preview (390px · /{livePreviewManaged.language}/)
                    </div>
                    <h4 className="font-display text-lg font-bold text-slate-900 leading-snug">
                      {livePreviewManaged.productTitle}
                    </h4>
                    <ShortDescriptionBuyingSummary managed={livePreviewManaged} compact />
                    <ProductHighlightCardsGrid managed={livePreviewManaged} compact />
                    <ProductDropdownAccordions
                      managed={livePreviewManaged}
                      compact
                      defaultOpenIds={['overview']}
                    />
                    <DedicatedFulfillmentPanels managed={livePreviewManaged} compact />
                    <LongDescriptionTenSections managed={livePreviewManaged} compact />
                  </div>
                </div>
              )}

              {/* MODE 4: PREVIEW DROPDOWNS */}
              {previewMode === 'dropdowns' && (
                <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/40 max-h-[680px] overflow-y-auto">
                  <ProductDropdownAccordions
                    managed={livePreviewManaged}
                    defaultOpenIds={['overview', 'specifications', 'package_contents']}
                  />
                </div>
              )}

              {/* MODE 5: PREVIEW SPECIFICATION TABLES */}
              {previewMode === 'tables' && (
                <div className="space-y-5 border border-slate-200 rounded-xl p-5 bg-slate-50/40 max-h-[680px] overflow-y-auto">
                  <ProductHighlightCardsGrid managed={livePreviewManaged} />
                  <CategorizedSpecificationTables managed={livePreviewManaged} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
