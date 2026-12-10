import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import {
  getBrowserPerformanceMetrics,
  getPlatformErrors,
  getRecentlyViewedIds,
  getSearchTelemetry,
} from '../../lib/analytics';
import { getDefaultAiSettings } from '../../lib/aiIntelligenceEngine';
import {
  fetchAiIntelligenceFromFirestore,
  saveAiReportToFirestore,
} from '../../lib/aiIntelligenceFirestore';
import {
  ALLOWED_AUTONOMOUS_SAFE_RULES,
  buildExecutiveReport,
  computeAutonomousOpsSnapshot,
  loadManagedWebsites,
  saveCustomManagedWebsite,
  verifyPatchRespectsGuardrails,
} from '../../lib/autonomousOpsEngine';
import {
  formatStorageBytes,
  scanAllStorageBuckets,
  type StorageScanSnapshot,
} from '../../lib/storageAuditEngine';
import { ALL_LANGUAGE_CODES, type SupportedLanguage } from '../../lib/i18n';
import type {
  AiEngineSettingsEntity,
  AiLearningRuleEntity,
} from '../../types/aiIntelligence';
import type {
  AutonomousOpsWorkspace,
  ExecutiveReportKind,
  GeminiExecutiveOpsBriefing,
  GeneratedExecutiveReport,
  ManagedWebsiteProfile,
  OpsHealthStatus,
  ProductApprovalQueueType,
  SafeAutoCorrectionCandidate,
} from '../../types/autonomousOps';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  PurchaseOrder,
  Review,
  Supplier,
  Warehouse,
} from '../../types/ecommerce';

interface AutonomousOperationsTabProps {
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  allOrders: Order[];
  allInventory: InventoryRecord[];
  allWarehouses: Warehouse[];
  allSuppliers: Supplier[];
  allPOs: PurchaseOrder[];
  allReviews: Review[];
  onDownloadMerchantFeed: () => void;
  onEditProduct: (product: Product) => void;
  onSwitchTab: (tab: string) => void;
  onNotice: (msg: string) => void;
}

const WORKSPACE_TABS: Array<{ id: AutonomousOpsWorkspace; label: string }> = [
  { id: 'control_centre', label: 'Operations Tower' },
  { id: 'daily_tasks', label: 'Daily Tasks & Auto-Fix' },
  { id: 'approvals_governance', label: 'Approval & Governance' },
  { id: 'translations_content', label: 'Translations & Content' },
  { id: 'sales_inventory', label: 'Sales & Inventory' },
  { id: 'merchant_search', label: 'Merchant & Search' },
  { id: 'firestore_site', label: 'Firestore & Site Health' },
  { id: 'executive_reports', label: 'Executive Reports' },
];

const QUEUE_META: Array<{ key: ProductApprovalQueueType; label: string }> = [
  { key: 'ready_to_publish', label: 'Ready To Publish' },
  { key: 'requires_review', label: 'Requires Review' },
  { key: 'missing_information', label: 'Missing Information' },
  { key: 'missing_media', label: 'Missing Media' },
  { key: 'incomplete_records', label: 'Incomplete Records' },
];

const REPORT_KINDS: Array<{ kind: ExecutiveReportKind; label: string }> = [
  { kind: 'daily', label: 'Daily Report' },
  { kind: 'weekly', label: 'Weekly Report' },
  { kind: 'monthly', label: 'Monthly Report' },
  { kind: 'catalogue_health', label: 'Catalogue Health' },
  { kind: 'seo', label: 'SEO Report' },
  { kind: 'sales', label: 'Sales Report' },
  { kind: 'supplier', label: 'Supplier Report' },
  { kind: 'inventory', label: 'Inventory Report' },
  { kind: 'translation', label: 'Translation Report' },
];

function statusToneText(status: OpsHealthStatus): string {
  if (status === 'healthy') return 'text-emerald-700';
  if (status === 'attention') return 'text-amber-700';
  return 'text-red-700';
}

function statusDotColor(status: OpsHealthStatus): string {
  if (status === 'healthy') return 'bg-emerald-500';
  if (status === 'attention') return 'bg-amber-500';
  return 'bg-red-500';
}

function barColor(score: number): string {
  if (score >= 80) return 'bg-emerald-600';
  if (score >= 55) return 'bg-amber-500';
  return 'bg-red-600';
}

export function AutonomousOperationsTab({
  allCategories,
  allBrands,
  allBanners,
  allOrders,
  allInventory,
  allWarehouses,
  allSuppliers,
  allPOs,
  allReviews,
  onDownloadMerchantFeed,
  onEditProduct,
  onSwitchTab,
  onNotice,
}: AutonomousOperationsTabProps) {
  const {
    user,
    isAdmin,
    settings,
    activeDb,
    activeProductsCollection,
    normalizedProductRecords,
    wishlistIds,
    cart,
  } = useStore();

  const [workspace, setWorkspace] = useState<AutonomousOpsWorkspace>('control_centre');
  const [websites, setWebsites] = useState<ManagedWebsiteProfile[]>(() => loadManagedWebsites());
  const [websiteScope, setWebsiteScope] = useState<'all' | string>('all');
  const [showAddSite, setShowAddSite] = useState(false);
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteDomain, setNewSiteDomain] = useState('');
  const [newSiteLang, setNewSiteLang] = useState<SupportedLanguage>('en');

  const [aiSettings, setAiSettings] = useState<AiEngineSettingsEntity>(() => getDefaultAiSettings());
  const [learningRules, setLearningRules] = useState<AiLearningRuleEntity[]>([]);
  const [storageSnapshot, setStorageSnapshot] = useState<StorageScanSnapshot | null>(null);
  const [scanningStorage, setScanningStorage] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Daily tasks & Safe Auto-Fix state
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all');
  const [applyingAutoFix, setApplyingAutoFix] = useState(false);
  const [autoFixActionFilter, setAutoFixActionFilter] = useState<'all' | SafeAutoCorrectionCandidate['actionType']>('all');

  // Approval queue state
  const [selectedQueue, setSelectedQueue] = useState<ProductApprovalQueueType>('ready_to_publish');
  const [queueSearch, setQueueSearch] = useState('');
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  // Executive Reports state
  const [selectedReportKind, setSelectedReportKind] = useState<ExecutiveReportKind>('daily');
  const [savingReport, setSavingReport] = useState(false);

  // Gemini Executive Ops Briefing state
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState('');
  const [briefing, setBriefing] = useState<GeminiExecutiveOpsBriefing | null>(null);

  useEffect(() => {
    let active = true;
    fetchAiIntelligenceFromFirestore(db)
      .then((res) => {
        if (!active) return;
        if (res.settings) setAiSettings(res.settings);
        setLearningRules(res.learningRules);
      })
      .catch(() => {
        // fallback to default local settings
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const activeWebsiteName = useMemo(() => {
    if (websiteScope === 'all') return 'All Managed Websites';
    return websites.find((w) => w.websiteId === websiteScope)?.name || websiteScope;
  }, [websiteScope, websites]);

  const snapshot = useMemo(() => {
    const perfMetrics = getBrowserPerformanceMetrics();
    const searchTelemetry = getSearchTelemetry();
    const recentErrors = getPlatformErrors();
    const recentViewedIds = getRecentlyViewedIds();

    return computeAutonomousOpsSnapshot({
      websiteScope,
      websiteName: activeWebsiteName,
      records: normalizedProductRecords,
      categories: allCategories,
      brands: allBrands,
      banners: allBanners,
      orders: allOrders,
      inventory: allInventory,
      warehouses: allWarehouses,
      suppliers: allSuppliers,
      purchaseOrders: allPOs,
      reviews: allReviews,
      settings,
      aiSettings,
      learningRules,
      storageSnapshot,
      searchTelemetry,
      recentErrors,
      recentViewedIds,
      wishlistIds,
      activeCartCount: cart.reduce((acc, item) => acc + item.quantity, 0),
      perfMetrics,
    });
  }, [
    websiteScope,
    activeWebsiteName,
    normalizedProductRecords,
    allCategories,
    allBrands,
    allBanners,
    allOrders,
    allInventory,
    allWarehouses,
    allSuppliers,
    allPOs,
    allReviews,
    settings,
    aiSettings,
    learningRules,
    storageSnapshot,
    wishlistIds,
    cart,
    refreshTick,
  ]);

  const activeReport: GeneratedExecutiveReport = useMemo(
    () => buildExecutiveReport(snapshot, selectedReportKind),
    [snapshot, selectedReportKind]
  );

  const handleAddWebsite = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newSiteName.trim();
    const cleanDomain = newSiteDomain.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (!cleanName || !cleanDomain) return;
    const websiteId = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const updated = saveCustomManagedWebsite({
      websiteId,
      name: cleanName,
      domain: cleanDomain,
      currency: 'EUR',
      defaultLanguage: newSiteLang,
      active: true,
      custom: true,
    });
    setWebsites(updated);
    setWebsiteScope(websiteId);
    setNewSiteName('');
    setNewSiteDomain('');
    setShowAddSite(false);
    onNotice(`Added managed website "${cleanName}" (${cleanDomain}) to Autonomous Operations.`);
  };

  const handleScanStorage = async () => {
    setScanningStorage(true);
    try {
      const snap = await scanAllStorageBuckets();
      setStorageSnapshot(snap);
      onNotice(
        `Scanned Firebase Storage: ${snap.totalFiles.toLocaleString()} files (${formatStorageBytes(snap.totalBytes)}).`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Firebase Storage scan failed.');
    } finally {
      setScanningStorage(false);
    }
  };

  const handleGenerateGeminiBriefing = async () => {
    setBriefingLoading(true);
    setBriefingError('');
    try {
      const opsSummary = {
        websiteName: snapshot.websiteName,
        totalProductsInScope: snapshot.totalProductsInScope,
        catalogueHealth: snapshot.catalogueHealth,
        pillars: snapshot.pillars.map((p) => ({
          pillar: p.label,
          score: p.score,
          status: p.status,
          primary: p.primaryMetric,
          secondary: p.secondaryMetric,
          alerts: p.alertsCount,
        })),
        dailyTasks: snapshot.dailyTasks.map((t) => ({
          title: t.title,
          priority: t.priority,
          affectedCount: t.affectedCount,
          autoFixEligible: t.autoFixEligible,
        })),
        approvalQueueCounts: {
          ready_to_publish: snapshot.approvalQueues.ready_to_publish.length,
          requires_review: snapshot.approvalQueues.requires_review.length,
          missing_information: snapshot.approvalQueues.missing_information.length,
          missing_media: snapshot.approvalQueues.missing_media.length,
          incomplete_records: snapshot.approvalQueues.incomplete_records.length,
        },
        translationQc: {
          overallScore: snapshot.translationQc.overallScore,
          mixingIssues: snapshot.translationQc.totalLanguageMixingIssues,
          urlIssues: snapshot.translationQc.totalUrlInconsistencies,
        },
        sales: {
          revenueEur: snapshot.salesIntelligence.totalRevenueEur,
          orders: snapshot.salesIntelligence.totalOrders,
          aovEur: snapshot.salesIntelligence.averageOrderValueEur,
          abandonedCarts: snapshot.salesIntelligence.abandonedCartsCount,
        },
        inventory: {
          healthScore: snapshot.inventoryIntelligence.inventoryHealthScore,
          outOfStock: snapshot.inventoryIntelligence.outOfStockCount,
          lowStock: snapshot.inventoryIntelligence.lowStockCount,
          deadStock: snapshot.inventoryIntelligence.deadStockCount,
          replenishmentCount: snapshot.inventoryIntelligence.replenishmentRecommendations.length,
        },
        merchantCenter: {
          feedReadinessScore: snapshot.merchantCenter.feedReadinessScore,
          projectedApprovals: snapshot.merchantCenter.projectedApprovals,
          projectedRejections: snapshot.merchantCenter.projectedRejections,
        },
        safeAutoFixCount: snapshot.safeAutoCorrectionCandidates.length,
      };

      const res = await fetch('/api/ai/autonomous-ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteName: snapshot.websiteName,
          opsSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI operations briefing.');
      }
      setBriefing(data as GeminiExecutiveOpsBriefing);
    } catch (err) {
      setBriefingError(err instanceof Error ? err.message : 'Unable to generate AI briefing.');
    } finally {
      setBriefingLoading(false);
    }
  };

  const handleApplySafeAutoFixes = async (candidates: SafeAutoCorrectionCandidate[]) => {
    if (!isAdmin) {
      onNotice('Only Administrators can apply batch Firestore updates.');
      return;
    }
    const verified = candidates
      .filter((c) => c.guardrailVerified && verifyPatchRespectsGuardrails(c.patch))
      .slice(0, 60);
    if (verified.length === 0) {
      onNotice('No guardrail-verified safe auto-corrections available in this selection.');
      return;
    }

    setApplyingAutoFix(true);
    try {
      const batch = writeBatch(activeDb);
      for (const c of verified) {
        const ref = doc(activeDb, activeProductsCollection, c.productId);
        batch.update(ref, {
          ...c.patch,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      // Record immutable approval audit log entry in aiApprovalHistory
      const histId = `auto_safe_${Date.now()}`;
      await setDoc(doc(db, 'aiApprovalHistory', histId), {
        historyId: histId,
        recommendationId: `batch_${verified[0].actionType}`,
        module: 'seo_fix',
        productId: verified[0].productId,
        sku: verified[0].sku,
        productName: `${verified.length} products (${verified[0].actionType})`,
        action: 'approved',
        actorEmail: user?.email || 'admin',
        actorUid: user?.uid || 'admin',
        reason: `Guardrail-verified Safe Auto-Fix applied to ${verified.length} product(s). Specs & prices untouched.`,
        previousSnapshot: verified[0].previousSnapshot,
        appliedPatch: verified[0].patch,
        createdAt: new Date().toISOString(),
      });

      onNotice(
        `Applied ${verified.length} guardrail-verified safe auto-correction(s) to Firestore. Specifications, pricing, and images were strictly protected.`
      );
      setRefreshTick((t) => t + 1);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Safe auto-fix batch failed.');
    } finally {
      setApplyingAutoFix(false);
    }
  };

  const handleUpdateProductStatus = async (product: Product, nextStatus: 'active' | 'draft') => {
    if (!isAdmin) {
      onNotice('Administrator approval is required to publish or unpublish products.');
      return;
    }
    setBusyProductId(product.productId);
    try {
      await updateDoc(doc(activeDb, activeProductsCollection, product.productId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onNotice(
        `${product.sku} ("${product.productName}") set to ${nextStatus.toUpperCase()} in Firestore.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleSaveExecutiveReportToFirestore = async () => {
    setSavingReport(true);
    try {
      const cadence: 'daily' | 'weekly' | 'monthly' | 'on_demand' =
        selectedReportKind === 'daily' ||
        selectedReportKind === 'weekly' ||
        selectedReportKind === 'monthly'
          ? selectedReportKind
          : 'on_demand';
      const langBreakdown: Record<string, number> = {};
      snapshot.translationQc.languages.forEach((l) => {
        if (l.productCount > 0) langBreakdown[l.language] = l.productCount;
      });
      await saveAiReportToFirestore(db, {
        reportId: activeReport.reportId,
        cadence,
        generatedAt: activeReport.generatedAt,
        totalProducts: snapshot.totalProductsInScope,
        catalogueHealthScore: snapshot.catalogueHealth.overallScore,
        seoHealthScore: snapshot.catalogueHealth.seoReadiness,
        translationCoverageScore: snapshot.translationQc.overallScore,
        averageProductScore: activeReport.headlineScore,
        languageBreakdown: langBreakdown,
        categoryConflictsCount: snapshot.categoryGovernance.findings.length,
        duplicateGroupsCount: snapshot.categoryGovernance.duplicateCount,
        imageAuditIssuesCount: snapshot.approvalQueues.missing_media.length,
        pendingRecommendationsCount: snapshot.aiScan.recommendations.length,
        priorityTasks: [],
        summary: activeReport.rawSummaryText,
      });
      onNotice(`Saved "${activeReport.title}" to Firestore aiReports collection.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save report to Firestore.');
    } finally {
      setSavingReport(false);
    }
  };

  const handleExportReportJson = () => {
    const blob = new Blob([JSON.stringify(activeReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplies-for-sales-${activeReport.kind}-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportReportCsv = () => {
    const rows = [
      ['Section', 'Label', 'Value'],
      ...activeReport.keyMetrics.map((m) => ['Metric', m.label, m.value]),
      ...activeReport.highlights.map((h, i) => ['Highlight', `#${i + 1}`, h]),
      ...activeReport.actionItems.map((a, i) => ['Action Item', `#${i + 1}`, a]),
    ];
    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplies-for-sales-${activeReport.kind}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredTasks = useMemo(() => {
    return snapshot.dailyTasks.filter((t) =>
      priorityFilter === 'all' ? true : t.priority === priorityFilter
    );
  }, [snapshot.dailyTasks, priorityFilter]);

  const filteredAutoFix = useMemo(() => {
    return snapshot.safeAutoCorrectionCandidates.filter((c) =>
      autoFixActionFilter === 'all' ? true : c.actionType === autoFixActionFilter
    );
  }, [snapshot.safeAutoCorrectionCandidates, autoFixActionFilter]);

  const filteredQueueItems = useMemo(() => {
    const list = snapshot.approvalQueues[selectedQueue] || [];
    const q = queueSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.product.productName.toLowerCase().includes(q) ||
        item.product.sku.toLowerCase().includes(q) ||
        item.reasons.some((r) => r.toLowerCase().includes(q))
    );
  }, [snapshot.approvalQueues, selectedQueue, queueSearch]);

  return (
    <div className="space-y-6">
      {/* Top Command Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
            <Activity className="w-4 h-4" />
            <span>Autonomous Marketplace Operations Engine</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            Digital Operations Control Centre
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Firestore source of truth · Admin retains final authority · Monitoring{' '}
            <span className="font-mono-tabular font-semibold text-slate-900">
              {snapshot.totalProductsInScope.toLocaleString()}
            </span>{' '}
            products across 15 operational pillars & 11 languages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Multi-Website Switcher */}
          <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50">
            <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              aria-label="Managed website scope"
              value={websiteScope}
              onChange={(e) => setWebsiteScope(e.target.value)}
              className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
            >
              <option value="all">All Websites ({snapshot.globalCatalogTotal})</option>
              {websites.map((w) => (
                <option key={w.websiteId} value={w.websiteId}>
                  {w.name} ({w.domain})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowAddSite((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Website</span>
          </button>

          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-Scan Live</span>
          </button>
        </div>
      </div>

      {/* Add Future Managed Website Drawer */}
      {showAddSite && (
        <form
          onSubmit={handleAddWebsite}
          className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Storefront Name</label>
            <input
              required
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
              placeholder="e.g. IndustrialPro.eu"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Primary Domain</label>
            <input
              required
              value={newSiteDomain}
              onChange={(e) => setNewSiteDomain(e.target.value)}
              placeholder="industrialpro.eu"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Language</label>
            <select
              value={newSiteLang}
              onChange={(e) => setNewSiteLang(e.target.value as SupportedLanguage)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {ALL_LANGUAGE_CODES.map((code) => (
                <option key={code} value={code}>
                  /{code}/
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              Register Store
            </button>
            <button
              type="button"
              onClick={() => setShowAddSite(false)}
              className="px-3 py-2 border border-slate-200 bg-white text-xs font-semibold rounded-lg text-slate-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Sub-Workspace Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-2">
        {WORKSPACE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setWorkspace(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              workspace === tab.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* 1. OPERATIONS CONTROL CENTRE                                        */}
      {/* =================================================================== */}
      {workspace === 'control_centre' && (
        <div className="space-y-6">
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <MetricCard
              label="Catalogue Health"
              value={`${snapshot.catalogueHealth.overallScore}%`}
              sub={`${snapshot.totalProductsInScope} SKUs monitored`}
              score={snapshot.catalogueHealth.overallScore}
            />
            <MetricCard
              label="Daily Task Queues"
              value={String(snapshot.dailyTasks.length)}
              sub={`${snapshot.dailyTasks.filter((t) => t.priority === 'critical' || t.priority === 'high').length} high/critical`}
              score={snapshot.dailyTasks.length <= 2 ? 90 : 62}
            />
            <MetricCard
              label="Safe Auto-Fixes Ready"
              value={String(snapshot.safeAutoCorrectionCandidates.length)}
              sub="Zero spec/price mutations"
              score={88}
            />
            <MetricCard
              label="Merchant Feed Ready"
              value={`${snapshot.merchantCenter.feedReadinessScore}%`}
              sub={`${snapshot.merchantCenter.projectedApprovals} eligible`}
              score={snapshot.merchantCenter.feedReadinessScore}
            />
            <MetricCard
              label="Translation QC"
              value={`${snapshot.translationQc.overallScore}%`}
              sub={`${snapshot.translationQc.totalLanguageMixingIssues} mix alerts`}
              score={snapshot.translationQc.overallScore}
            />
          </div>

          {/* 15 Live Operational Pillars Grid */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  15 Monitored Marketplace Pillars
                </h3>
                <p className="text-xs text-slate-500">
                  Click any pillar to inspect live diagnostics and action queues.
                </p>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500">
                Updated {new Date(snapshot.computedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              {snapshot.pillars.map((pillar) => (
                <button
                  key={pillar.key}
                  type="button"
                  onClick={() => setWorkspace(pillar.targetWorkspace)}
                  className="text-left p-3.5 border border-slate-200 rounded-lg hover:border-blue-500 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {pillar.label}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular font-bold">
                      <span className={`w-2 h-2 rounded-full ${statusDotColor(pillar.status)}`} />
                      <span className={statusToneText(pillar.status)}>{pillar.score}%</span>
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 font-mono-tabular mt-2 truncate">
                    {pillar.primaryMetric}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {pillar.secondaryMetric}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 7-Dimension Catalogue Health + Auto-Correction Guardrails */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  AI Catalogue Health Score Breakdown
                </h3>
                <span className="text-lg font-bold font-mono-tabular text-slate-900">
                  {snapshot.catalogueHealth.overallScore} / 100
                </span>
              </div>
              <div className="space-y-3">
                {[
                  { label: 'Description Completeness (Short + Long)', score: snapshot.catalogueHealth.descriptionCompleteness },
                  { label: 'Specification Completeness', score: snapshot.catalogueHealth.specificationCompleteness },
                  { label: 'Firebase Image Completeness', score: snapshot.catalogueHealth.imageCompleteness },
                  { label: 'SEO Readiness (Title, Meta, Slug)', score: snapshot.catalogueHealth.seoReadiness },
                  { label: 'Multilingual Language Coverage', score: snapshot.catalogueHealth.languageCoverage },
                  { label: 'Product Relationships & Cross-Sells', score: snapshot.catalogueHealth.productRelationships },
                  { label: 'Category Taxonomy Accuracy', score: snapshot.catalogueHealth.categoryAccuracy },
                ].map((dim) => (
                  <div key={dim.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 font-medium">{dim.label}</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        {dim.score}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor(dim.score)}`}
                        style={{ width: `${Math.min(100, Math.max(2, dim.score))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Autonomous Guardrails & Authority Policy
                </h3>
                <Lock className="w-4 h-4 text-slate-500" />
              </div>
              <p className="text-xs text-slate-600">
                Enforced programmatically before every Firestore write via guardrail verification.
              </p>
              <div className="divide-y divide-slate-100">
                {ALLOWED_AUTONOMOUS_SAFE_RULES.map((rule) => (
                  <div key={rule.id} className="py-2.5 flex items-start gap-2.5">
                    {rule.allowed ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                        <span>{rule.label}</span>
                        <span
                          className={`text-[10px] font-bold uppercase ${
                            rule.allowed ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {rule.allowed ? 'Auto-Safe' : 'Blocked'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{rule.scope}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Gemini Executive Operations Briefing */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>AI Operations Director Briefing</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Synthesizes live Firestore metrics into prioritized safe actions, admin approvals, and growth levers without inventing data.
                </p>
              </div>
              <button
                type="button"
                disabled={briefingLoading}
                onClick={handleGenerateGeminiBriefing}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{briefingLoading ? 'Analyzing Operations...' : 'Generate Executive Briefing'}</span>
              </button>
            </div>

            {briefingError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg">
                {briefingError}
              </div>
            )}

            {briefing && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <p className="text-sm text-slate-800 leading-relaxed font-medium">
                  {briefing.executiveSummary}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <BriefingList title="Top Operational Risks" items={briefing.topRisks} tone="red" />
                  <BriefingList title="Immediate Safe Actions" items={briefing.immediateSafeActions} tone="emerald" />
                  <BriefingList title="Admin Approval Priorities" items={briefing.adminApprovalPriorities} tone="amber" />
                  <BriefingList title="Revenue & Growth Levers" items={briefing.revenueAndGrowthLevers} tone="blue" />
                  <BriefingList title="Multi-Website Strategy" items={briefing.multiWebsiteStrategy} tone="slate" />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. DAILY TASKS & SAFE AUTO-CORRECTION ENGINE                        */}
      {/* =================================================================== */}
      {workspace === 'daily_tasks' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  AI Daily Operational Task Engine ({filteredTasks.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-generated daily queue from live Firestore product, translation, media, SEO, and stock scans.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'critical', 'high', 'medium', 'low'] as const).map((prio) => (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => setPriorityFilter(prio)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize ${
                      priorityFilter === prio
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {prio}
                  </button>
                ))}
              </div>
            </div>

            {filteredTasks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No tasks match the selected priority filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2.5 pr-3 font-semibold">Done</th>
                      <th className="py-2.5 pr-3 font-semibold">Priority</th>
                      <th className="py-2.5 pr-3 font-semibold">Task</th>
                      <th className="py-2.5 pr-3 font-semibold text-right">Affected</th>
                      <th className="py-2.5 pr-3 font-semibold">Sample SKUs</th>
                      <th className="py-2.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTasks.map((task) => {
                      const done = completedTaskIds.includes(task.taskId);
                      return (
                        <tr key={task.taskId} className={done ? 'opacity-50' : ''}>
                          <td className="py-3 pr-3">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() =>
                                setCompletedTaskIds((prev) =>
                                  prev.includes(task.taskId)
                                    ? prev.filter((id) => id !== task.taskId)
                                    : [...prev, task.taskId]
                                )
                              }
                              aria-label={`Mark ${task.title} complete`}
                            />
                          </td>
                          <td className="py-3 pr-3">
                            <span
                              className={`font-bold uppercase text-[11px] ${
                                task.priority === 'critical'
                                  ? 'text-red-700'
                                  : task.priority === 'high'
                                  ? 'text-amber-700'
                                  : task.priority === 'medium'
                                  ? 'text-blue-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {task.priority}
                            </span>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-slate-900">{task.title}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{task.description}</div>
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-tabular font-bold text-slate-900">
                            {task.affectedCount.toLocaleString()}
                          </td>
                          <td className="py-3 pr-3 font-mono-tabular text-[11px] text-slate-600">
                            {task.sampleSkus.slice(0, 3).join(', ') || '—'}
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setWorkspace(task.targetWorkspace)}
                              className="text-blue-700 hover:underline font-semibold whitespace-nowrap"
                            >
                              Inspect →
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Safe Auto-Correction Batch Panel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-emerald-700" />
                  <span>Safe Auto-Correction Engine ({filteredAutoFix.length} Ready)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Strictly restricted to formatting, internal/Firebase URL repair, safe metadata/SEO, and verified category assignments. Never modifies prices, specs, or deletes records.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={autoFixActionFilter}
                  onChange={(e) =>
                    setAutoFixActionFilter(
                      e.target.value as 'all' | SafeAutoCorrectionCandidate['actionType']
                    )
                  }
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">All Safe Fixes ({snapshot.safeAutoCorrectionCandidates.length})</option>
                  <option value="repair_metadata_seo">SEO & Metadata Repair</option>
                  <option value="fix_formatting_descriptions">Description Formatting</option>
                  <option value="repair_urls_and_links">URL & Link Repair</option>
                  <option value="assign_safe_categories">Safe Category Assignment</option>
                  <option value="rebuild_tables_dropdowns">Tables & Dropdowns</option>
                </select>

                <button
                  type="button"
                  disabled={!isAdmin || applyingAutoFix || filteredAutoFix.length === 0}
                  onClick={() => handleApplySafeAutoFixes(filteredAutoFix)}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  {applyingAutoFix
                    ? 'Applying Safe Patch...'
                    : `Apply Up To ${Math.min(60, filteredAutoFix.length)} Safe Fixes`}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2.5 px-3 font-semibold">SKU</th>
                    <th className="py-2.5 px-3 font-semibold">Product</th>
                    <th className="py-2.5 px-3 font-semibold">Safe Action</th>
                    <th className="py-2.5 px-3 font-semibold">Fields Patched</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Guardrail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAutoFix.slice(0, 60).map((cand, idx) => (
                    <tr key={`${cand.productId}-${cand.actionType}-${idx}`}>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-700">{cand.sku}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 max-w-xs truncate">
                        {cand.productName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{cand.description}</td>
                      <td className="py-2.5 px-3 font-mono-tabular text-[11px] text-slate-500">
                        {Object.keys(cand.patch).join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <span className="text-emerald-700 font-semibold">Verified</span>
                      </td>
                    </tr>
                  ))}
                  {filteredAutoFix.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        All evaluated products pass safe formatting and metadata checks.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. PRODUCT APPROVAL WORKFLOW & CATEGORY GOVERNANCE                  */}
      {/* =================================================================== */}
      {workspace === 'approvals_governance' && (
        <div className="space-y-6">
          {/* 5 Product Approval Queues */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  AI Product Approval Workflow (5 Queues)
                </h3>
                <p className="text-xs text-slate-500">
                  Admin approval is required before drafts go live.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    placeholder="Filter SKU or title..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onSwitchTab('ai_intelligence')}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Open AI Learning & Rules →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {QUEUE_META.map((q) => {
                const count = snapshot.approvalQueues[q.key].length;
                const active = selectedQueue === q.key;
                return (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => setSelectedQueue(q.key)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-lg font-bold font-mono-tabular text-slate-900">
                      {count.toLocaleString()}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600 mt-0.5">{q.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2.5 px-3 font-semibold">SKU / Locale</th>
                    <th className="py-2.5 px-3 font-semibold">Product</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Gate Findings</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQueueItems.slice(0, 60).map((item) => (
                    <tr key={item.product.productId}>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-700 whitespace-nowrap">
                        <div>{item.product.sku}</div>
                        <div className="text-[10px] text-slate-400 uppercase">
                          /{item.product.language || 'en'}/
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 max-w-xs truncate">
                        {item.product.productName}
                      </td>
                      <td className="py-2.5 px-3 uppercase text-[11px] font-semibold text-slate-600">
                        {item.product.status}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600">
                        {item.reasons.slice(0, 2).join(' · ')}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onEditProduct(item.product)}
                          className="text-blue-700 hover:underline font-semibold"
                        >
                          Edit
                        </button>
                        {item.product.status !== 'active' ? (
                          <button
                            type="button"
                            disabled={!isAdmin || busyProductId === item.product.productId}
                            onClick={() => handleUpdateProductStatus(item.product, 'active')}
                            className="text-emerald-700 hover:underline font-semibold disabled:opacity-40"
                          >
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!isAdmin || busyProductId === item.product.productId}
                            onClick={() => handleUpdateProductStatus(item.product, 'draft')}
                            className="text-amber-700 hover:underline font-semibold disabled:opacity-40"
                          >
                            Move Draft
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredQueueItems.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No products in this queue.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Category Governance Audit */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>AI Category Governance (L1–L4 Taxonomy)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {snapshot.categoryGovernance.totalCategories} categories · Max Depth L
                  {snapshot.categoryGovernance.maxDepth} · Accuracy{' '}
                  {snapshot.categoryGovernance.accuracyScore}%
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono-tabular text-slate-700">
                <span>L1: {snapshot.categoryGovernance.levelDistribution[1]}</span>
                <span>L2: {snapshot.categoryGovernance.levelDistribution[2]}</span>
                <span>L3: {snapshot.categoryGovernance.levelDistribution[3]}</span>
                <span>L4: {snapshot.categoryGovernance.levelDistribution[4]}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-mono-tabular text-lg font-bold text-slate-900">
                  {snapshot.categoryGovernance.duplicateCount}
                </div>
                <div className="text-slate-600">Duplicate Categories</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-mono-tabular text-lg font-bold text-slate-900">
                  {snapshot.categoryGovernance.overloadedCount}
                </div>
                <div className="text-slate-600">Overloaded Categories</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-mono-tabular text-lg font-bold text-slate-900">
                  {snapshot.categoryGovernance.underutilisedCount}
                </div>
                <div className="text-slate-600">Underutilised / Empty</div>
              </div>
            </div>

            {snapshot.categoryGovernance.findings.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {snapshot.categoryGovernance.findings.slice(0, 12).map((f) => (
                  <div key={f.findingId} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{f.categoryName}</span>{' '}
                      <span className="text-slate-400 font-mono-tabular">L{f.level} · {f.productCount} SKUs</span>
                      <div className="text-[11px] text-slate-600 mt-0.5">{f.recommendation}</div>
                    </div>
                    <span className="text-[11px] font-bold uppercase text-amber-700">
                      {f.type.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. TRANSLATIONS QC & CONTENT QUALITY ENGINE                         */}
      {/* =================================================================== */}
      {workspace === 'translations_content' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  11-Language Translation Quality Control & Strict Isolation
                </h3>
                <p className="text-xs text-slate-500">
                  Primary catalog locale: /{snapshot.translationQc.primaryLanguage}/ · Language mixing alerts:{' '}
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {snapshot.translationQc.totalLanguageMixingIssues}
                  </span>{' '}
                  · URL inconsistencies:{' '}
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {snapshot.translationQc.totalUrlInconsistencies}
                  </span>
                </p>
              </div>
              <span className="text-base font-bold font-mono-tabular text-slate-900">
                QC Score: {snapshot.translationQc.overallScore}%
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2 pr-3 font-semibold">Locale</th>
                    <th className="py-2 pr-3 font-semibold text-right">Products</th>
                    <th className="py-2 pr-3 font-semibold text-right">Mix Alerts</th>
                    <th className="py-2 pr-3 font-semibold text-right">Completeness</th>
                    <th className="py-2 pr-3 font-semibold text-right">SEO</th>
                    <th className="py-2 pr-3 font-semibold text-right">Categories</th>
                    <th className="py-2 pr-3 font-semibold text-right">URLs</th>
                    <th className="py-2 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-tabular">
                  {snapshot.translationQc.languages.map((row) => (
                    <tr key={row.language}>
                      <td className="py-2.5 pr-3 font-bold text-slate-900">/{row.language}/</td>
                      <td className="py-2.5 pr-3 text-right">{row.productCount.toLocaleString()}</td>
                      <td
                        className={`py-2.5 pr-3 text-right font-semibold ${
                          row.languageMixingCount > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {row.languageMixingCount}
                      </td>
                      <td className="py-2.5 pr-3 text-right">{row.completenessPercent}%</td>
                      <td className="py-2.5 pr-3 text-right">{row.seoConsistencyPercent}%</td>
                      <td className="py-2.5 pr-3 text-right">{row.categoryConsistencyPercent}%</td>
                      <td className="py-2.5 pr-3 text-right">{row.urlConsistencyPercent}%</td>
                      <td className={`py-2.5 text-right font-sans font-semibold capitalize ${statusToneText(row.status)}`}>
                        {row.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  AI Content Quality Engine (Mandatory Short & 10-Section Long Descriptions)
                </h3>
                <p className="text-xs text-slate-500">
                  {snapshot.contentQuality.productsNeedingUpgradeCount.toLocaleString()} product(s) identified for formatting or dropdown enrichment.
                </p>
              </div>
              <span className="text-base font-bold font-mono-tabular text-slate-900">
                {snapshot.contentQuality.overallScore}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
              {[
                { label: 'Rich Short Desc', val: snapshot.contentQuality.richShortDescPercent },
                { label: '10-Section Long', val: snapshot.contentQuality.tenSectionLongDescPercent },
                { label: 'Spec Tables', val: snapshot.contentQuality.structuredTablesPercent },
                { label: 'Specifications', val: snapshot.contentQuality.specificationsPercent },
                { label: 'Firebase Media', val: snapshot.contentQuality.imagePresentationPercent },
                { label: 'Clean Format', val: snapshot.contentQuality.formattingCleanPercent },
                { label: 'Dropdown Ready', val: snapshot.contentQuality.dropdownReadyPercent },
              ].map((m) => (
                <div key={m.label} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-base font-bold font-mono-tabular text-slate-900">{m.val}%</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{m.label}</div>
                </div>
              ))}
            </div>

            {snapshot.contentQuality.sampleUpgradeTargets.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2 px-3 font-semibold">SKU</th>
                      <th className="py-2 px-3 font-semibold">Product</th>
                      <th className="py-2 px-3 font-semibold">Missing Elements</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshot.contentQuality.sampleUpgradeTargets.slice(0, 15).map((t) => (
                      <tr key={t.productId}>
                        <td className="py-2 px-3 font-mono-tabular text-slate-700">{t.sku}</td>
                        <td className="py-2 px-3 font-medium text-slate-900 max-w-xs truncate">
                          {t.productName}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{t.missingElements.join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. SALES, INVENTORY & SUPPLIER INTELLIGENCE                         */}
      {/* =================================================================== */}
      {workspace === 'sales_inventory' && (
        <div className="space-y-6">
          {/* Sales Intelligence */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <span>AI Sales Intelligence</span>
              </h3>
              <span className="text-xs text-slate-500">{snapshot.salesIntelligence.seasonalInsight}</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <MetricCard label="Total Revenue" value={`€${snapshot.salesIntelligence.totalRevenueEur.toLocaleString()}`} sub={`${snapshot.salesIntelligence.totalOrders} orders`} score={85} />
              <MetricCard label="Avg Order Value" value={`€${snapshot.salesIntelligence.averageOrderValueEur.toFixed(2)}`} sub="Across active orders" score={85} />
              <MetricCard label="Est. Conversion" value={`${snapshot.salesIntelligence.estimatedConversionRatePercent}%`} sub="Order-to-session" score={75} />
              <MetricCard label="Cart Abandonment" value={`${snapshot.salesIntelligence.cartAbandonmentRatePercent}%`} sub={`${snapshot.salesIntelligence.abandonedCartsCount} carts`} score={snapshot.salesIntelligence.cartAbandonmentRatePercent > 65 ? 50 : 80} />
              <MetricCard label="Recoverable Value" value={`€${snapshot.salesIntelligence.abandonedValueEur.toFixed(2)}`} sub="Open abandoned carts" score={70} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Best Performing Products
                </h4>
                {snapshot.salesIntelligence.bestSellers.length === 0 ? (
                  <p className="text-xs text-slate-500">Orders will populate best-seller rankings automatically.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {snapshot.salesIntelligence.bestSellers.slice(0, 6).map((p) => (
                      <div key={p.productId} className="py-2 flex items-center justify-between gap-2">
                        <div className="truncate">
                          <span className="font-semibold text-slate-900">{p.productName}</span>
                          <span className="text-slate-400 font-mono-tabular ml-2">{p.sku}</span>
                        </div>
                        <span className="font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {p.unitsSold} sold · €{p.revenueEur.toFixed(0)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  AI Commercial Recommendations
                </h4>
                <ul className="space-y-2 text-xs text-slate-700">
                  {snapshot.salesIntelligence.recommendations.map((rec, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Inventory & Supplier Intelligence */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-slate-700" />
                <span>AI Inventory & Supplier Risk Intelligence</span>
              </h3>
              <span className="font-mono-tabular text-sm font-bold text-slate-900">
                Health {snapshot.inventoryIntelligence.inventoryHealthScore}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
              {[
                { label: 'Units On Hand', val: snapshot.inventoryIntelligence.totalUnitsOnHand.toLocaleString() },
                { label: 'Out of Stock', val: String(snapshot.inventoryIntelligence.outOfStockCount) },
                { label: 'Low Stock', val: String(snapshot.inventoryIntelligence.lowStockCount) },
                { label: 'Dead Stock', val: String(snapshot.inventoryIntelligence.deadStockCount) },
                { label: 'Fast Movers', val: String(snapshot.inventoryIntelligence.fastMoversCount) },
                { label: 'Overstock', val: String(snapshot.inventoryIntelligence.overstockCount) },
                { label: 'WH Imbalance', val: String(snapshot.inventoryIntelligence.imbalanceCount) },
              ].map((s) => (
                <div key={s.label} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-mono-tabular text-base font-bold text-slate-900">{s.val}</div>
                  <div className="text-[11px] text-slate-600">{s.label}</div>
                </div>
              ))}
            </div>

            {snapshot.inventoryIntelligence.replenishmentRecommendations.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2 px-3 font-semibold">SKU</th>
                      <th className="py-2 px-3 font-semibold">Product</th>
                      <th className="py-2 px-3 font-semibold">Supplier</th>
                      <th className="py-2 px-3 font-semibold text-right">Current</th>
                      <th className="py-2 px-3 font-semibold text-right">Order Qty</th>
                      <th className="py-2 px-3 font-semibold text-right">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-tabular">
                    {snapshot.inventoryIntelligence.replenishmentRecommendations.slice(0, 12).map((r) => (
                      <tr key={r.productId}>
                        <td className="py-2 px-3 text-slate-700">{r.sku}</td>
                        <td className="py-2 px-3 font-sans font-medium text-slate-900 max-w-xs truncate">
                          {r.productName}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-600">{r.supplierName}</td>
                        <td className="py-2 px-3 text-right text-red-700 font-semibold">{r.currentStock}</td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900">{r.recommendedOrderQty}</td>
                        <td className="py-2 px-3 text-right text-slate-700">€{r.estimatedCostEur.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 6. MERCHANT CENTER, SEARCH OPTIMISATION & RELATIONSHIPS             */}
      {/* =================================================================== */}
      {workspace === 'merchant_search' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-blue-600" />
                  <span>Google Merchant Center Monitoring</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Projected Shopping approvals vs rejections, missing GTIN/brand/images, and policy compliance.
                </p>
              </div>
              <button
                type="button"
                onClick={onDownloadMerchantFeed}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Merchant XML Feed</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-slate-900">
                  {snapshot.merchantCenter.feedReadinessScore}%
                </div>
                <div className="text-slate-600">Feed Score</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-emerald-700">
                  {snapshot.merchantCenter.projectedApprovals}
                </div>
                <div className="text-slate-600">Projected Approved</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-red-700">
                  {snapshot.merchantCenter.projectedRejections}
                </div>
                <div className="text-slate-600">Projected Rejections</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-slate-900">
                  {snapshot.merchantCenter.imageIssuesCount}
                </div>
                <div className="text-slate-600">Image Issues</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-slate-900">
                  {snapshot.merchantCenter.missingGtinCount}
                </div>
                <div className="text-slate-600">Missing GTIN/MPN</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-lg font-bold font-mono-tabular text-slate-900">
                  {snapshot.merchantCenter.policyViolationsCount}
                </div>
                <div className="text-slate-600">Policy Flags</div>
              </div>
            </div>

            <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2 px-3 font-semibold">SKU</th>
                    <th className="py-2 px-3 font-semibold">Product</th>
                    <th className="py-2 px-3 font-semibold">Severity</th>
                    <th className="py-2 px-3 font-semibold">Correction Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.merchantCenter.correctionQueue.slice(0, 25).map((item) => (
                    <tr key={item.productId}>
                      <td className="py-2 px-3 font-mono-tabular text-slate-700">{item.sku}</td>
                      <td className="py-2 px-3 font-medium text-slate-900 max-w-xs truncate">
                        {item.productName}
                      </td>
                      <td
                        className={`py-2 px-3 uppercase font-bold text-[11px] ${
                          item.severity === 'rejection' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {item.severity}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{item.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Search Optimisation & Customer Insights + Bundles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Search Optimisation & Customer Behaviour
              </h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-mono-tabular text-base font-bold">
                    {snapshot.customerSearchInsights.totalTrackedSearches}
                  </div>
                  <div className="text-slate-600">Tracked Searches</div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-mono-tabular text-base font-bold text-red-700">
                    {snapshot.customerSearchInsights.zeroResultSearchesCount}
                  </div>
                  <div className="text-slate-600">Zero-Result</div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-mono-tabular text-base font-bold text-emerald-700">
                    {snapshot.customerSearchInsights.searchSuccessRatePercent}%
                  </div>
                  <div className="text-slate-600">Success Rate</div>
                </div>
              </div>

              {snapshot.customerSearchInsights.failedSearches.length > 0 ? (
                <div className="space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-700">Failed / Zero-Result Queries</div>
                  {snapshot.customerSearchInsights.failedSearches.slice(0, 6).map((s) => (
                    <div key={`${s.term}-${s.language}`} className="flex justify-between py-1 border-b border-slate-100">
                      <span className="font-medium text-slate-900">"{s.term}"</span>
                      <span className="font-mono-tabular text-slate-500">
                        /{s.language}/ · {s.zeroResultCount}x zero
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Live storefront searches populate here automatically as shoppers query the catalog.
                </p>
              )}

              <ul className="space-y-1.5 text-xs text-slate-600 pt-2">
                {snapshot.customerSearchInsights.searchRecommendations.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  AI Product Relationship & Bundle Engine
                </h3>
                <span className="text-xs font-mono-tabular font-semibold text-slate-700">
                  {snapshot.relationshipSummary.productsWithRelationshipsPercent}% Linked
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono-tabular">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-bold text-slate-900">{snapshot.relationshipSummary.byType.related}</div>
                  <div className="font-sans text-[11px] text-slate-600">Related</div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-bold text-slate-900">{snapshot.relationshipSummary.byType.accessory}</div>
                  <div className="font-sans text-[11px] text-slate-600">Accessories</div>
                </div>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-bold text-slate-900">{snapshot.relationshipSummary.bundleOpportunities.length}</div>
                  <div className="font-sans text-[11px] text-slate-600">Bundle Pairs</div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs max-h-60 overflow-y-auto">
                {snapshot.relationshipSummary.bundleOpportunities.slice(0, 6).map((b) => (
                  <div key={`${b.primaryProductId}-${b.companionProductId}`} className="py-2">
                    <div className="font-semibold text-slate-900 truncate">
                      {b.primaryName} + {b.companionName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular">
                      Combined €{b.combinedPriceEur.toFixed(2)} · Suggested -{b.suggestedBundleDiscountPercent}% bundle · /{b.language}/
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 7. FIRESTORE MONITORING & WEBSITE HEALTH                            */}
      {/* =================================================================== */}
      {workspace === 'firestore_site' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-600" />
                  <span>Firestore Database & Storage Monitoring</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {snapshot.firestoreMonitoring.totalDocumentsScanned.toLocaleString()} documents scanned · Schema consistency{' '}
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {snapshot.firestoreMonitoring.schemaConsistencyScore}%
                  </span>
                </p>
              </div>
              <button
                type="button"
                disabled={scanningStorage}
                onClick={handleScanStorage}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>{scanningStorage ? 'Scanning Bucket...' : 'Scan Firebase Storage Usage'}</span>
              </button>
            </div>

            {storageSnapshot && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs flex flex-wrap gap-6 font-mono-tabular">
                <span>Bucket: {storageSnapshot.bucket}</span>
                <span>Files: {storageSnapshot.totalFiles.toLocaleString()}</span>
                <span>Size: {formatStorageBytes(storageSnapshot.totalBytes)}</span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                    <th className="py-2 pr-3 font-semibold">Collection</th>
                    <th className="py-2 pr-3 font-semibold text-right">Documents</th>
                    <th className="py-2 pr-3 font-semibold text-right">Missing Fields</th>
                    <th className="py-2 pr-3 font-semibold text-right">Schema</th>
                    <th className="py-2 font-semibold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.firestoreMonitoring.collections.map((col) => (
                    <tr key={col.collectionName}>
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-slate-900">
                        {col.collectionName}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {col.documentCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {col.missingFieldsCount}
                      </td>
                      <td className={`py-2.5 pr-3 text-right font-mono-tabular font-semibold ${statusToneText(col.status)}`}>
                        {col.schemaConsistencyPercent}%
                      </td>
                      <td className="py-2.5 text-slate-600">{col.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Website Health & Live Browser Performance
              </h3>
              <span className="font-mono-tabular text-sm font-bold text-slate-900">
                {snapshot.websiteHealth.overallScore}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold text-slate-900">
                  {snapshot.websiteHealth.ttfbMs !== null ? `${snapshot.websiteHealth.ttfbMs} ms` : '—'}
                </div>
                <div className="font-sans text-slate-600">TTFB</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold text-slate-900">
                  {snapshot.websiteHealth.domContentLoadedMs !== null
                    ? `${snapshot.websiteHealth.domContentLoadedMs} ms`
                    : '—'}
                </div>
                <div className="font-sans text-slate-600">DOM Loaded</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold text-slate-900">
                  {snapshot.websiteHealth.indexingReadyPercent}%
                </div>
                <div className="font-sans text-slate-600">Indexing Ready</div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-base font-bold text-slate-900">
                  {snapshot.websiteHealth.firebaseErrorsCount + snapshot.websiteHealth.storageErrorsCount}
                </div>
                <div className="font-sans text-slate-600">Runtime Errors</div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {snapshot.websiteHealth.checks.map((chk) => (
                <div key={chk.label} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{chk.label}</div>
                    <div className="text-slate-500 text-[11px]">{chk.detail}</div>
                  </div>
                  <span className={`font-bold uppercase text-[11px] ${statusToneText(chk.status)}`}>
                    {chk.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 8. EXECUTIVE REPORTING ENGINE (9 REPORTS)                           */}
      {/* =================================================================== */}
      {workspace === 'executive_reports' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  <span>AI Executive Reporting Suite (9 Reports)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Generate, persist to Firestore, or export live executive reports for {snapshot.websiteName}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingReport}
                  onClick={handleSaveExecutiveReportToFirestore}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{savingReport ? 'Saving...' : 'Save to Firestore'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportReportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportReportJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* Report Selector */}
            <div className="flex flex-wrap gap-1.5">
              {REPORT_KINDS.map((r) => (
                <button
                  key={r.kind}
                  type="button"
                  onClick={() => setSelectedReportKind(r.kind)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    selectedReportKind === r.kind
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {/* Active Report Preview */}
            <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h4 className="font-display text-lg font-bold text-slate-900">
                    {activeReport.title}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Generated {new Date(activeReport.generatedAt).toLocaleString()} · Scope:{' '}
                    {activeReport.websiteScope}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold font-mono-tabular text-slate-900">
                    {activeReport.headlineScore}%
                  </div>
                  <div className="text-[11px] text-slate-500">Headline Score</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {activeReport.keyMetrics.map((m) => (
                  <div key={m.label} className="bg-white border border-slate-200 rounded-lg p-3">
                    <div className="font-mono-tabular text-sm font-bold text-slate-900">
                      {m.value}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.label}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Key Highlights
                  </h5>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {activeReport.highlights.map((h, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Recommended Action Items
                  </h5>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {activeReport.actionItems.map((a, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  score,
}: {
  label: string;
  value: string;
  sub: string;
  score: number;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">{value}</div>
      <div className="flex items-center justify-between gap-2 mt-1.5">
        <span className="text-[11px] text-slate-500 truncate">{sub}</span>
        <span className={`w-2 h-2 rounded-full shrink-0 ${barColor(score)}`} />
      </div>
    </div>
  );
}

function BriefingList({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: 'red' | 'emerald' | 'amber' | 'blue' | 'slate';
}) {
  const headingTone =
    tone === 'red'
      ? 'text-red-700'
      : tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'amber'
      ? 'text-amber-700'
      : tone === 'blue'
      ? 'text-blue-700'
      : 'text-slate-700';

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
      <h4 className={`text-xs font-bold uppercase tracking-wider ${headingTone}`}>{title}</h4>
      <ul className="space-y-1.5 text-xs text-slate-700">
        {(items || []).map((item, idx) => (
          <li key={idx} className="leading-snug">
            • {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
