import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Globe,
  HardDrive,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  runEnterpriseLaunchReadinessAudit,
  type ApprovalChecklistDomain,
  type ProductCompletenessBreakdown,
  type SelfHealingPatchCandidate,
} from '../../lib/launchReadinessEngine';
import { verifyPatchRespectsGuardrails } from '../../lib/autonomousOpsEngine';
import {
  formatStorageBytes,
  scanAllStorageBuckets,
  type StorageScanSnapshot,
} from '../../lib/storageAuditEngine';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
} from '../../types/ecommerce';

interface LaunchReadinessQATabProps {
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  allOrders: Order[];
  allInventory: InventoryRecord[];
  onDownloadMerchantFeed: () => void;
  onEditProduct: (product: Product) => void;
  onNotice: (msg: string) => void;
}

type QaWorkspace =
  | 'health_dashboard'
  | 'product_gates'
  | 'cleanup_language'
  | 'seo_firestore_mc'
  | 'self_healing'
  | 'approval_centre';

const SIGNOFF_KEY = 'sfs_launch_signoff_v1';

function loadSignoffs(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SIGNOFF_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function scoreColorText(score: number): string {
  if (score >= 80) return 'text-emerald-700';
  if (score >= 55) return 'text-amber-700';
  return 'text-red-700';
}

function scoreBarBg(score: number): string {
  if (score >= 80) return 'bg-emerald-600';
  if (score >= 55) return 'bg-amber-500';
  return 'bg-red-600';
}

const DOMAIN_LABELS: Record<ApprovalChecklistDomain, string> = {
  launch: 'Launch Checklist',
  catalogue: 'Catalogue Checklist',
  seo: 'SEO Checklist',
  language: 'Language Checklist',
  performance: 'Performance Checklist',
  merchant_center: 'Merchant Center Checklist',
  firestore: 'Firestore Checklist',
  admin_approval: 'Admin Approval Checklist',
};

export function LaunchReadinessQATab({
  allCategories,
  allBrands,
  allBanners,
  allOrders,
  allInventory,
  onDownloadMerchantFeed,
  onEditProduct,
  onNotice,
}: LaunchReadinessQATabProps) {
  const {
    user,
    isAdmin,
    settings,
    activeDb,
    activeProductsCollection,
    normalizedProductRecords,
  } = useStore();

  const [tab, setTab] = useState<QaWorkspace>('health_dashboard');
  const [storageSnapshot, setStorageSnapshot] = useState<StorageScanSnapshot | null>(null);
  const [scanningStorage, setScanningStorage] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Product 12-Gate filter state
  const [gateFilter, setGateFilter] = useState<'all' | 'blocked' | 'ready'>('blocked');
  const [gateSearch, setGateSearch] = useState('');
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Self-Healing state
  const [healTypeFilter, setHealTypeFilter] = useState<'all' | SelfHealingPatchCandidate['healType']>('all');
  const [healingBusy, setHealingBusy] = useState(false);

  // Final Approval Centre manual sign-offs
  const [signoffs, setSignoffs] = useState<Record<string, boolean>>(() => loadSignoffs());
  const [launchApprovedAt, setLaunchApprovedAt] = useState<string>('');

  const qa = useMemo(() => {
    void refreshTick;
    return runEnterpriseLaunchReadinessAudit({
      records: normalizedProductRecords,
      categories: allCategories,
      brands: allBrands,
      banners: allBanners,
      orders: allOrders,
      inventory: allInventory,
      settings,
      storageSnapshot,
    });
  }, [
    normalizedProductRecords,
    allCategories,
    allBrands,
    allBanners,
    allOrders,
    allInventory,
    settings,
    storageSnapshot,
    refreshTick,
  ]);

  const productById = useMemo(
    () => new Map(normalizedProductRecords.map((r) => [r.product.productId, r.product])),
    [normalizedProductRecords]
  );

  const filteredAudits = useMemo(() => {
    const q = gateSearch.trim().toLowerCase();
    return qa.productAudits.filter((a) => {
      if (gateFilter === 'ready' && !a.canPublish) return false;
      if (gateFilter === 'blocked' && a.canPublish) return false;
      if (!q) return true;
      return (
        a.productName.toLowerCase().includes(q) ||
        a.sku.toLowerCase().includes(q) ||
        a.missingFields.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [qa.productAudits, gateFilter, gateSearch]);

  const filteredHealPatches = useMemo(() => {
    return qa.selfHealingPatches.filter((p) =>
      healTypeFilter === 'all' ? true : p.healType === healTypeFilter
    );
  }, [qa.selfHealingPatches, healTypeFilter]);

  const handleScanStorage = async () => {
    setScanningStorage(true);
    try {
      const snap = await scanAllStorageBuckets();
      setStorageSnapshot(snap);
      onNotice(
        `Storage integrity scan complete: ${snap.totalFiles.toLocaleString()} files (${formatStorageBytes(snap.totalBytes)}).`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Storage scan failed.');
    } finally {
      setScanningStorage(false);
    }
  };

  const handlePublishValidatedProduct = async (audit: ProductCompletenessBreakdown) => {
    if (!isAdmin) {
      onNotice('Administrator approval is required to publish products.');
      return;
    }
    if (!audit.canPublish) {
      onNotice(`Blocked: ${audit.sku} fails ${12 - audit.passedGateCount} mandatory publishing gate(s).`);
      return;
    }
    setPublishingId(audit.productId);
    try {
      await updateDoc(doc(activeDb, activeProductsCollection, audit.productId), {
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      onNotice(`Published ${audit.sku} after passing all 12/12 mandatory launch QA gates.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleRunSelfHealing = async (patches: SelfHealingPatchCandidate[]) => {
    if (!isAdmin) {
      onNotice('Only Administrators can execute self-healing Firestore batch repairs.');
      return;
    }
    const safeBatch = patches
      .filter((p) => p.guardrailVerified && verifyPatchRespectsGuardrails(p.patch))
      .slice(0, 60);

    if (safeBatch.length === 0) {
      onNotice('No guardrail-verified self-healing patches available in this filter.');
      return;
    }

    setHealingBusy(true);
    try {
      const batch = writeBatch(activeDb);
      for (const item of safeBatch) {
        batch.update(doc(activeDb, activeProductsCollection, item.productId), {
          ...item.patch,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      const histId = `self_heal_${Date.now()}`;
      await setDoc(doc(db, 'aiApprovalHistory', histId), {
        historyId: histId,
        recommendationId: `self_heal_${safeBatch[0].healType}`,
        module: 'seo_fix',
        productId: safeBatch[0].productId,
        sku: safeBatch[0].sku,
        productName: `Self-Healing Batch (${safeBatch.length} records)`,
        action: 'approved',
        actorEmail: user?.email || 'admin',
        actorUid: user?.uid || 'admin',
        reason: `Executed Pre-Launch Self-Healing repair (${safeBatch[0].healType}) across ${safeBatch.length} product(s).`,
        previousSnapshot: safeBatch[0].previousSnapshot,
        appliedPatch: safeBatch[0].patch,
        createdAt: new Date().toISOString(),
      });

      onNotice(
        `Self-Healing repaired ${safeBatch.length} product record(s) in Firestore (links, dead relationships, metadata, or category refs).`
      );
      setRefreshTick((t) => t + 1);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Self-healing batch failed.');
    } finally {
      setHealingBusy(false);
    }
  };

  const toggleSignoff = (itemId: string) => {
    setSignoffs((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      try {
        localStorage.setItem(SIGNOFF_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleRecordLaunchSignoff = async () => {
    if (!isAdmin) return;
    const timestamp = new Date().toISOString();
    try {
      const reportId = `launch_qa_${Date.now()}`;
      const langBreakdown: Record<string, number> = {};
      qa.languageCoverageRows.forEach((r) => {
        if (r.count > 0) langBreakdown[r.language] = r.count;
      });
      await setDoc(doc(db, 'aiReports', reportId), {
        reportId,
        cadence: 'on_demand',
        generatedAt: timestamp,
        totalProducts: qa.totalProducts,
        catalogueHealthScore: qa.storeHealth.catalogueHealth,
        seoHealthScore: qa.storeHealth.seoHealth,
        translationCoverageScore: qa.storeHealth.languageHealth,
        averageProductScore: qa.readinessScores.overallLaunchReady,
        languageBreakdown: langBreakdown,
        categoryConflictsCount: qa.categoryFindings.length,
        duplicateGroupsCount: qa.duplicateGroups.length,
        imageAuditIssuesCount: qa.merchantAudit.invalidImage,
        pendingRecommendationsCount: qa.majorApprovalIssues.length,
        priorityTasks: [],
        summary: `Launch Readiness Sign-Off recorded by ${user?.email || 'admin'}. Overall Launch Ready: ${qa.readinessScores.overallLaunchReady}%. Publishable 12/12: ${qa.publishableProductsCount}/${qa.totalProducts}.`,
      });
      setLaunchApprovedAt(timestamp);
      onNotice('Final Launch Readiness QA Certificate saved to Firestore aiReports.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save sign-off certificate.');
    }
  };

  const handleExportQaJson = () => {
    const payload = {
      auditedAt: qa.auditedAt,
      storeHealth: qa.storeHealth,
      readinessScores: qa.readinessScores,
      publishableProductsCount: qa.publishableProductsCount,
      blockedProductsCount: qa.blockedProductsCount,
      seoAudit: qa.seoAudit,
      firestoreAudit: qa.firestoreAudit,
      merchantAudit: qa.merchantAudit,
      cleanupViolationsCount: qa.cleanupViolations.length,
      languageLeakagesCount: qa.languageLeakages.length,
      duplicateGroupsCount: qa.duplicateGroups.length,
      majorApprovalIssues: qa.majorApprovalIssues,
      checklists: qa.checklists.map((c) => ({ ...c, adminSignedOff: Boolean(signoffs[c.itemId]) })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplies-for-sales-launch-qa-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <ShieldCheck className="w-4 h-4" />
            <span>Enterprise Launch-Readiness & Quality Assurance System</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            Pre-Launch Validation, 12-Point Gate & Self-Healing QA
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Continuous validation across{' '}
            <span className="font-mono-tabular font-semibold text-slate-900">{qa.totalProducts}</span>{' '}
            products, {allCategories.length} categories, {allBrands.length} brands, {qa.cmsPagesScanned}{' '}
            CMS pages & guides, {qa.ordersCount} orders, 11 languages, and Firestore integrity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={scanningStorage}
            onClick={handleScanStorage}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{scanningStorage ? 'Scanning Storage...' : 'Verify Storage Bucket'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportQaJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export QA Report</span>
          </button>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-Run Full Audit</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-2">
        {[
          { id: 'health_dashboard', label: 'Store Health & Launch Score' },
          { id: 'product_gates', label: `12-Point Product Gate (${qa.blockedProductsCount} Flagged)` },
          { id: 'cleanup_language', label: `Cleanup, Languages & Categories` },
          { id: 'seo_firestore_mc', label: 'SEO, Firestore & Merchant Center' },
          { id: 'self_healing', label: `Self-Healing (${qa.selfHealingPatches.length})` },
          { id: 'approval_centre', label: 'Final Approval Centre' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as QaWorkspace)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* 1. STORE HEALTH DASHBOARD & LAUNCH READINESS SCORE                  */}
      {/* =================================================================== */}
      {tab === 'health_dashboard' && (
        <div className="space-y-6">
          {/* Launch Readiness Scorecards (6 Core Percentages) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Launch Readiness Score</h3>
                <p className="text-xs text-slate-500">
                  Weighted readiness across catalogue, SEO, Google Merchant Center, 11-language isolation, and mandatory 12-point gates.
                </p>
              </div>
              <div className={`text-2xl font-bold font-mono-tabular ${scoreColorText(qa.readinessScores.overallLaunchReady)}`}>
                {qa.readinessScores.overallLaunchReady}% Overall Launch Ready
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Catalogue Ready', val: qa.readinessScores.catalogueReady },
                { label: 'SEO Ready', val: qa.readinessScores.seoReady },
                { label: 'Merchant Center Ready', val: qa.readinessScores.merchantCenterReady },
                { label: 'Translation Ready', val: qa.readinessScores.translationReady },
                { label: 'Product 12/12 Ready', val: qa.readinessScores.productReady },
                { label: 'Overall Launch Ready', val: qa.readinessScores.overallLaunchReady },
              ].map((card) => (
                <div key={card.label} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50">
                  <div className={`text-2xl font-bold font-mono-tabular ${scoreColorText(card.val)}`}>
                    {card.val}%
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 mt-1">{card.label}</div>
                  <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
                    <div
                      className={`h-full rounded-full ${scoreBarBg(card.val)}`}
                      style={{ width: `${Math.max(3, card.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 9-Pillar Store Health Dashboard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-slate-900">Store Health Dashboard</h3>
              {[
                { label: 'Catalogue Health', val: qa.storeHealth.catalogueHealth },
                { label: 'SEO Health', val: qa.storeHealth.seoHealth },
                { label: 'Language Health (11 Locales)', val: qa.storeHealth.languageHealth },
                { label: 'Category Health', val: qa.storeHealth.categoryHealth },
                { label: 'Inventory Health', val: qa.storeHealth.inventoryHealth },
                { label: 'Merchant Center Health', val: qa.storeHealth.merchantCenterHealth },
                { label: 'Firestore Integrity Health', val: qa.storeHealth.firestoreHealth },
                { label: 'Firebase Storage Media Health', val: qa.storeHealth.storageHealth },
                { label: 'Launch Readiness Composite', val: qa.storeHealth.launchReadiness },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span className={`font-mono-tabular font-bold ${scoreColorText(row.val)}`}>
                      {row.val}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${scoreBarBg(row.val)}`}
                      style={{ width: `${Math.max(2, row.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* AI Catalogue Audits Summary & Major Issues Requiring Admin Approval */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Major Issues Requiring Admin Approval ({qa.majorApprovalIssues.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('self_healing')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Open Self-Healing →
                </button>
              </div>
              {qa.majorApprovalIssues.length === 0 ? (
                <div className="p-6 text-center text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg">
                  Zero critical launch blockers detected across the catalog.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {qa.majorApprovalIssues.map((issue) => (
                    <div key={issue.issueId} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{issue.title}</span>
                        <span className="font-mono-tabular font-bold text-red-700 whitespace-nowrap">
                          {issue.affectedCount} items
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">{issue.recommendation}</p>
                      {issue.sampleSkus.length > 0 && (
                        <div className="text-[11px] font-mono-tabular text-slate-400">
                          Samples: {issue.sampleSkus.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. PRODUCT COMPLETION & 12-POINT MANDATORY PUBLISHING GATE          */}
      {/* =================================================================== */}
      {tab === 'product_gates' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                12-Point Mandatory Publishing Requirements & Completeness Scores
              </h3>
              <p className="text-xs text-slate-500">
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {qa.publishableProductsCount}
                </span>{' '}
                products pass 12/12 gates ·{' '}
                <span className="font-mono-tabular font-semibold text-red-700">
                  {qa.blockedProductsCount}
                </span>{' '}
                flagged for missing required data or media.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={gateSearch}
                  onChange={(e) => setGateSearch(e.target.value)}
                  placeholder="Search SKU, product, missing field..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              {(['blocked', 'ready', 'all'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setGateFilter(f)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize ${
                    gateFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 sticky top-0">
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3 font-semibold">SKU / Locale</th>
                  <th className="py-2.5 px-3 font-semibold">Product</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Quality</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Gates</th>
                  <th className="py-2.5 px-3 font-semibold">Missing / Flagged</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAudits.slice(0, 75).map((a) => {
                  const isExpanded = expandedProductId === a.productId;
                  const fullProd = productById.get(a.productId);
                  return (
                    <React.Fragment key={a.productId}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                          <div className="text-slate-800">{a.sku}</div>
                          <div className="text-[10px] text-slate-400 uppercase">/{a.language}/</div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 max-w-xs truncate">
                          {a.productName}
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono-tabular font-bold ${scoreColorText(a.overallQuality)}`}>
                          {a.overallQuality}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap">
                          <span className={a.canPublish ? 'text-emerald-700' : 'text-red-700'}>
                            {a.passedGateCount}/12
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-sm truncate">
                          {a.canPublish
                            ? 'All 12 mandatory gates verified'
                            : a.missingFields.slice(0, 3).join(', ') +
                              (a.missingFields.length > 3 ? ` +${a.missingFields.length - 3}` : '')}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => setExpandedProductId(isExpanded ? null : a.productId)}
                            className="text-slate-700 hover:underline font-semibold"
                          >
                            {isExpanded ? 'Hide' : 'Inspect'}
                          </button>
                          {fullProd && (
                            <button
                              type="button"
                              onClick={() => onEditProduct(fullProd)}
                              className="text-blue-700 hover:underline font-semibold"
                            >
                              Edit
                            </button>
                          )}
                          {a.canPublish && a.status !== 'active' && (
                            <button
                              type="button"
                              disabled={!isAdmin || publishingId === a.productId}
                              onClick={() => handlePublishValidatedProduct(a)}
                              className="text-emerald-700 hover:underline font-semibold disabled:opacity-40"
                            >
                              Publish
                            </button>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="p-4 space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px] font-mono-tabular">
                              <div>Images: <strong>{a.imagesScore}%</strong></div>
                              <div>Descriptions: <strong>{a.descriptionsScore}%</strong></div>
                              <div>Specs: <strong>{a.specificationsScore}%</strong></div>
                              <div>Language: <strong>{a.languageScore}%</strong></div>
                              <div>SEO: <strong>{a.seoScore}%</strong></div>
                              <div>Category: <strong>{a.categoryScore}%</strong></div>
                              <div>Brand: <strong>{a.brandScore}%</strong></div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {a.mandatoryGates.map((g) => (
                                <div
                                  key={g.key}
                                  className="flex items-start gap-2 p-2 bg-white border border-slate-200 rounded-md text-[11px]"
                                >
                                  {g.passed ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                  ) : (
                                    <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                                  )}
                                  <div>
                                    <div className="font-semibold text-slate-900">{g.label}</div>
                                    {g.reason && <div className="text-red-700">{g.reason}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. CONTENT CLEANUP, LANGUAGE ISOLATION & CATEGORY VALIDATION        */}
      {/* =================================================================== */}
      {tab === 'cleanup_language' && (
        <div className="space-y-6">
          {/* Content Cleanup Scanner */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  <span>Content Cleanup Validation ({qa.cleanupViolations.length} Violations)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Scans all Products, Categories, Brands, and CMS Pages/Guides for external links, supplier URLs, competitor/marketplace references, emails, and phone numbers.
                </p>
              </div>
            </div>
            {qa.cleanupViolations.length === 0 ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg">
                Zero external links, supplier references, competitor domains, or raw contact violations found.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2 px-3 font-semibold">Entity</th>
                      <th className="py-2 px-3 font-semibold">Violation</th>
                      <th className="py-2 px-3 font-semibold">Field</th>
                      <th className="py-2 px-3 font-semibold">Flagged Snippet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {qa.cleanupViolations.slice(0, 40).map((v, i) => (
                      <tr key={`${v.entityId}-${i}`}>
                        <td className="py-2 px-3 font-medium text-slate-900 max-w-xs truncate">
                          [{v.entityType}] {v.label}
                        </td>
                        <td className="py-2 px-3 uppercase font-bold text-[11px] text-red-700">
                          {v.violationType.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2 px-3 font-mono-tabular text-slate-600">{v.field}</td>
                        <td className="py-2 px-3 font-mono-tabular text-slate-700 max-w-sm truncate">
                          {v.snippet}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 11-Language Isolation Matrix */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <span>Multilingual & URL Isolation Validation (11 Languages)</span>
              </h3>
              <span className="text-xs font-mono-tabular font-semibold text-slate-700">
                {qa.languageLeakages.length} Leakage Alert(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono-tabular">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px] font-sans">
                    <th className="py-2 pr-3 font-semibold">Locale Prefix</th>
                    <th className="py-2 pr-3 font-semibold text-right">Products</th>
                    <th className="py-2 pr-3 font-semibold text-right">Leakage</th>
                    <th className="py-2 pr-3 font-semibold text-right">URL Valid</th>
                    <th className="py-2 pr-3 font-semibold text-right">Category Valid</th>
                    <th className="py-2 font-semibold text-right">SEO Valid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {qa.languageCoverageRows.map((row) => (
                    <tr key={row.language}>
                      <td className="py-2 pr-3 font-bold text-slate-900">/{row.language}/</td>
                      <td className="py-2 pr-3 text-right">{row.count}</td>
                      <td className={`py-2 pr-3 text-right font-bold ${row.leakageCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                        {row.leakageCount}
                      </td>
                      <td className="py-2 pr-3 text-right">{row.urlValidPercent}%</td>
                      <td className="py-2 pr-3 text-right">{row.categoryValidPercent}%</td>
                      <td className="py-2 text-right">{row.seoValidPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Category & Duplicate Audits */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Category Validation ({qa.categoryFindings.length} Findings)
              </h3>
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                {qa.categoryFindings.slice(0, 20).map((f, i) => (
                  <div key={`${f.categoryId}-${i}`} className="py-2 flex justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{f.categoryName}</div>
                      <div className="text-[11px] text-slate-500">{f.detail}</div>
                    </div>
                    <span className={`uppercase font-bold text-[10px] whitespace-nowrap ${f.severity === 'critical' ? 'text-red-700' : 'text-amber-700'}`}>
                      {f.issueType.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
                {qa.categoryFindings.length === 0 && (
                  <p className="text-emerald-700 py-3">All categories and subcategories validated.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Duplicate Product Detection ({qa.duplicateGroups.length} Groups)
              </h3>
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                {qa.duplicateGroups.slice(0, 20).map((g, i) => (
                  <div key={`${g.groupKey}-${i}`} className="py-2">
                    <div className="font-semibold text-slate-900">{g.groupKey}</div>
                    <div className="text-[11px] text-slate-500">
                      {g.products.length} matching records:{' '}
                      {g.products.map((p) => p.sku).join(', ')}
                    </div>
                  </div>
                ))}
                {qa.duplicateGroups.length === 0 && (
                  <p className="text-emerald-700 py-3">No duplicate SKUs, slugs, or titles detected.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. SEO, FIRESTORE & MERCHANT CENTER VALIDATION                      */}
      {/* =================================================================== */}
      {tab === 'seo_firestore_mc' && (
        <div className="space-y-6">
          {/* SEO Validation */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Enterprise SEO Validation</h3>
              <span className={`font-mono-tabular text-base font-bold ${scoreColorText(qa.seoAudit.score)}`}>
                {qa.seoAudit.score}%
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono-tabular">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.metaTitlePassPercent}%</div>
                <div className="font-sans text-[11px] text-slate-600">Meta Titles</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.metaDescPassPercent}%</div>
                <div className="font-sans text-[11px] text-slate-600">Meta Descriptions</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.canonicalReadyPercent}%</div>
                <div className="font-sans text-[11px] text-slate-600">Canonical URLs</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.hreflangLanguagesCount}/11</div>
                <div className="font-sans text-[11px] text-slate-600">Hreflang Locales</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.schemaRichSnippetReadyPercent}%</div>
                <div className="font-sans text-[11px] text-slate-600">Rich Snippets</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.seoAudit.imageAltPassPercent}%</div>
                <div className="font-sans text-[11px] text-slate-600">Image Alt Text</div>
              </div>
            </div>
          </div>

          {/* Firestore Integrity */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600" />
                <span>Firestore Reference & Schema Integrity</span>
              </h3>
              <span className={`font-mono-tabular text-base font-bold ${scoreColorText(qa.firestoreAudit.score)}`}>
                {qa.firestoreAudit.score}%
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono-tabular">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.totalRecordsChecked.toLocaleString()}</div>
                <div className="font-sans text-[11px] text-slate-600">Docs Checked</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.brokenCategoryRefs}</div>
                <div className="font-sans text-[11px] text-slate-600">Broken Cat Refs</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.brokenBrandRefs}</div>
                <div className="font-sans text-[11px] text-slate-600">Broken Brand Refs</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.brokenImageRefs}</div>
                <div className="font-sans text-[11px] text-slate-600">Invalid Img Refs</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.brokenRelationshipRefs}</div>
                <div className="font-sans text-[11px] text-slate-600">Dead Rel Links</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold">{qa.firestoreAudit.languageFieldErrors}</div>
                <div className="font-sans text-[11px] text-slate-600">Language Errors</div>
              </div>
            </div>
          </div>

          {/* Merchant Center Validation */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Google Merchant Center Launch Validation
                </h3>
                <p className="text-xs text-slate-500">
                  {qa.merchantAudit.eligibleCount} eligible · {qa.merchantAudit.disapprovalRiskCount} disapproval risks
                </p>
              </div>
              <button
                type="button"
                onClick={onDownloadMerchantFeed}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download XML Feed</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs font-mono-tabular">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingTitleOrDesc}</div>
                <div className="font-sans text-[11px] text-slate-600">Title/Desc</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingPrice}</div>
                <div className="font-sans text-[11px] text-slate-600">Missing Price</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.invalidImage}</div>
                <div className="font-sans text-[11px] text-slate-600">Invalid Image</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingBrand}</div>
                <div className="font-sans text-[11px] text-slate-600">Missing Brand</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingGtinOrMpn}</div>
                <div className="font-sans text-[11px] text-slate-600">GTIN/MPN</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingGoogleCategory}</div>
                <div className="font-sans text-[11px] text-slate-600">Google Cat</div>
              </div>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold">{qa.merchantAudit.missingConditionOrType}</div>
                <div className="font-sans text-[11px] text-slate-600">Product Type</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. SELF-HEALING SYSTEM                                              */}
      {/* =================================================================== */}
      {tab === 'self_healing' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-emerald-700" />
                <span>Self-Healing Auto-Repair Engine ({filteredHealPatches.length} Queued)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Repairs broken internal/external links, dead product relationships, missing SEO metadata, and dangling category references. Major issues (prices, specs, images) remain gated for Admin approval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={healTypeFilter}
                onChange={(e) =>
                  setHealTypeFilter(
                    e.target.value as 'all' | SelfHealingPatchCandidate['healType']
                  )
                }
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Self-Healing Types ({qa.selfHealingPatches.length})</option>
                <option value="broken_internal_links">Broken / External Links</option>
                <option value="broken_relationships">Broken Product Relationships</option>
                <option value="missing_metadata">Missing SEO Metadata</option>
                <option value="broken_category_ref">Broken Category References</option>
              </select>
              <button
                type="button"
                disabled={!isAdmin || healingBusy || filteredHealPatches.length === 0}
                onClick={() => handleRunSelfHealing(filteredHealPatches)}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                {healingBusy
                  ? 'Executing Self-Heal...'
                  : `Execute Self-Heal (${Math.min(60, filteredHealPatches.length)} Records)`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 sticky top-0">
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2 px-3 font-semibold">SKU</th>
                  <th className="py-2 px-3 font-semibold">Product</th>
                  <th className="py-2 px-3 font-semibold">Repair Type</th>
                  <th className="py-2 px-3 font-semibold">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHealPatches.slice(0, 60).map((item) => (
                  <tr key={item.candidateId}>
                    <td className="py-2 px-3 font-mono-tabular text-slate-700">{item.sku}</td>
                    <td className="py-2 px-3 font-medium text-slate-900 max-w-xs truncate">
                      {item.productName}
                    </td>
                    <td className="py-2 px-3 uppercase font-bold text-[10px] text-emerald-700 whitespace-nowrap">
                      {item.healType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2 px-3 text-slate-600">{item.summary}</td>
                  </tr>
                ))}
                {filteredHealPatches.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      No self-healing repairs required in this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 6. FINAL APPROVAL CENTRE (8 STRUCTURED LAUNCH CHECKLISTS)           */}
      {/* =================================================================== */}
      {tab === 'approval_centre' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-600" />
                <span>Final Pre-Launch Approval Centre (8 Sign-Off Checklists)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automated verification paired with explicit Administrator launch sign-off.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Checklist</span>
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={handleRecordLaunchSignoff}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Record Launch QA Sign-Off</span>
              </button>
            </div>
          </div>

          {launchApprovedAt && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-lg font-medium">
              Executive Launch QA Sign-Off persisted to Firestore at{' '}
              {new Date(launchApprovedAt).toLocaleString()} by {user?.email}.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(Object.keys(DOMAIN_LABELS) as ApprovalChecklistDomain[]).map((domain) => {
              const items = qa.checklists.filter((c) => c.domain === domain);
              return (
                <div key={domain} className="border border-slate-200 rounded-lg p-4 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    {DOMAIN_LABELS[domain]}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {items.map((item) => {
                      const signed = Boolean(signoffs[item.itemId]);
                      return (
                        <label
                          key={item.itemId}
                          className="py-2.5 flex items-start gap-2.5 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={signed}
                            onChange={() => toggleSignoff(item.itemId)}
                            className="mt-0.5"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{item.label}</span>
                              {item.autoStatus === 'pass' ? (
                                <span className="text-emerald-700 font-bold uppercase text-[10px] whitespace-nowrap">
                                  Auto Pass
                                </span>
                              ) : item.autoStatus === 'warn' ? (
                                <span className="text-amber-700 font-bold uppercase text-[10px] whitespace-nowrap">
                                  Review
                                </span>
                              ) : (
                                <span className="text-red-700 font-bold uppercase text-[10px] whitespace-nowrap">
                                  Action Needed
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{item.detail}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
