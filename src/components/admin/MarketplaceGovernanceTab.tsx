import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  FileText,
  FolderTree,
  Globe2,
  HardDrive,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  Wrench,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  runFirestoreSchemaDiscovery,
  type FirestoreSchemaDiscoveryReport,
} from '../../lib/firestoreSchemaDiscovery';
import {
  runMarketplaceGovernanceEngine,
  stageGovernanceProposalForApproval,
  type AiDirectorRecommendation,
  type GovernanceActionItem,
  type GovernanceSeverity,
  type RelationshipGovernanceFinding,
  type TranslationGovernanceFinding,
  type UrlGovernanceFinding,
} from '../../lib/marketplaceGovernanceEngine';
import { loadGovernedProposals } from '../../lib/productionDataProtection';
import { DataProtectionGovernanceView } from './DataProtectionGovernanceView';
import type { Banner, Brand, Category, InventoryRecord, Order, Product } from '../../types/ecommerce';

type GovernanceSubView =
  | 'health_sync'
  | 'ai_directors'
  | 'catalogue_desc_rel'
  | 'category_brand'
  | 'translation_url'
  | 'firestore_storage'
  | 'approvals_rollback';

interface MarketplaceGovernanceTabProps {
  isAdmin: boolean;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  allOrders: Order[];
  allInventory: InventoryRecord[];
  onEditProduct: (product: Product) => void;
  onSwitchTab: (tab: string) => void;
  onNotice: (msg: string) => void;
}

function scoreColorClasses(score: number): {
  text: string;
  bar: string;
  badge: string;
} {
  if (score >= 80) {
    return {
      text: 'text-emerald-700',
      bar: 'bg-emerald-500',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (score >= 55) {
    return {
      text: 'text-amber-700',
      bar: 'bg-amber-500',
      badge: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    text: 'text-rose-700',
    bar: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  };
}

function severityClasses(severity: GovernanceSeverity): string {
  switch (severity) {
    case 'critical':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'high':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'medium':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function MarketplaceGovernanceTab({
  isAdmin,
  allProducts,
  allCategories,
  allBrands,
  allBanners,
  allOrders,
  allInventory,
  onEditProduct,
  onSwitchTab,
  onNotice,
}: MarketplaceGovernanceTabProps) {
  const {
    activeDatabaseId,
    activeProductsCollection,
    syncEventCount,
    lastSyncedAt,
    forceResyncFirestore,
  } = useStore();

  const [subView, setSubView] = useState<GovernanceSubView>('health_sync');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [schemaScanning, setSchemaScanning] = useState(false);
  const [schemaReport, setSchemaReport] = useState<FirestoreSchemaDiscoveryReport | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'all' | GovernanceSeverity>('all');
  const [searchFilter, setSearchFilter] = useState('');

  const productById = useMemo(
    () => new Map(allProducts.map((p) => [p.productId, p])),
    [allProducts]
  );

  const report = useMemo(() => {
    void refreshNonce;
    return runMarketplaceGovernanceEngine({
      products: allProducts,
      categories: allCategories,
      brands: allBrands,
      banners: allBanners,
      orders: allOrders,
      inventory: allInventory,
      syncEventCount,
      lastSyncedAt,
    });
  }, [
    allProducts,
    allCategories,
    allBrands,
    allBanners,
    allOrders,
    allInventory,
    syncEventCount,
    lastSyncedAt,
    refreshNonce,
  ]);

  const pendingApprovalsCount = useMemo(() => {
    void refreshNonce;
    return loadGovernedProposals().filter((p) => p.status === 'pending_approval').length;
  }, [refreshNonce]);

  const healthCards = useMemo(
    () => [
      { key: 'catalogue', label: 'Catalogue Health', score: report.healthScores.catalogue, target: 'catalogue_desc_rel' as GovernanceSubView },
      { key: 'seo', label: 'SEO Health', score: report.healthScores.seo, target: 'translation_url' as GovernanceSubView },
      { key: 'image', label: 'Image Health', score: report.healthScores.image, target: 'firestore_storage' as GovernanceSubView },
      { key: 'translation', label: 'Translation Health', score: report.healthScores.translation, target: 'translation_url' as GovernanceSubView },
      { key: 'brand', label: 'Brand Health', score: report.healthScores.brand, target: 'category_brand' as GovernanceSubView },
      { key: 'category', label: 'Category Health', score: report.healthScores.category, target: 'category_brand' as GovernanceSubView },
      { key: 'search', label: 'Search Health', score: report.healthScores.search, target: 'firestore_storage' as GovernanceSubView },
      { key: 'merchantCenter', label: 'Merchant Center', score: report.healthScores.merchantCenter, target: 'health_sync' as GovernanceSubView },
      { key: 'firestore', label: 'Firestore Health', score: report.healthScores.firestore, target: 'firestore_storage' as GovernanceSubView },
    ],
    [report.healthScores]
  );

  const filteredCatalogueQueue = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return report.catalogueQueue.filter((item) => {
      if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        item.entityLabel.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        item.issueSummary.toLowerCase().includes(q) ||
        item.issueType.toLowerCase().includes(q)
      );
    });
  }, [report.catalogueQueue, severityFilter, searchFilter]);

  const handleForceSync = async () => {
    setSyncing(true);
    try {
      forceResyncFirestore();
      setRefreshNonce((n) => n + 1);
      onNotice(
        `Live Firestore synchronisation re-verified across ${allProducts.length.toLocaleString()} products, ${allCategories.length} categories, and ${allBrands.length} brands.`
      );
    } finally {
      setTimeout(() => setSyncing(false), 350);
    }
  };

  const handleRunSchemaDiscovery = async () => {
    setSchemaScanning(true);
    try {
      const discovered = await runFirestoreSchemaDiscovery(
        activeDatabaseId,
        activeProductsCollection
      );
      setSchemaReport(discovered);
      onNotice(
        `Firestore read-only schema verification completed: ${discovered.collections.length} collections inspected on ${discovered.projectId}/${discovered.databaseId}.`
      );
    } catch (err) {
      onNotice(
        `Schema scan notice: ${err instanceof Error ? err.message : 'Unable to complete Firestore schema scan.'}`
      );
    } finally {
      setSchemaScanning(false);
    }
  };

  const handleStageDirectorRecommendation = (rec: AiDirectorRecommendation) => {
    const targetCollection =
      rec.targetType === 'category'
        ? 'categories'
        : rec.targetType === 'brand'
          ? 'brands'
          : activeProductsCollection;

    const directorName =
      rec.director === 'catalogue_director'
        ? 'AI Catalogue Director'
        : rec.director === 'brand_director'
          ? 'AI Brand Director'
          : 'AI Category Director';

    stageGovernanceProposalForApproval({
      id: rec.id,
      title: rec.title,
      summary: rec.summary,
      aiProcess: directorName,
      changeCategory: rec.approvalCategory,
      targetType: rec.targetType,
      targetCollection,
      targetId: rec.sampleTargetId || `${rec.director}_batch`,
      targetName: rec.sampleTargetName || `${rec.pillar} (${rec.impactedCount} records)`,
      beforeState: rec.sampleBeforeState || { impactedCount: rec.impactedCount, pillar: rec.pillar },
      afterState: rec.sampleAfterState || { governedAction: rec.title, nonDestructive: true },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged "${rec.title}" from ${directorName} into the Approval Queue with rollback protection.`);
  };

  const handleStageCatalogueAction = (item: GovernanceActionItem) => {
    const targetCollection =
      item.entityType === 'category'
        ? 'categories'
        : item.entityType === 'brand'
          ? 'brands'
          : activeProductsCollection;

    stageGovernanceProposalForApproval({
      id: item.id,
      title: `${item.issueType.replace(/_/g, ' ')}: ${item.entityLabel}`,
      summary: `${item.issueSummary} — ${item.recommendedAction}`,
      aiProcess:
        item.directorOwner === 'brand_director'
          ? 'AI Brand Director'
          : item.directorOwner === 'category_director'
            ? 'AI Category Director'
            : 'AI Catalogue Director',
      changeCategory: item.approvalCategory || 'bulk_product_update',
      targetType:
        item.entityType === 'category'
          ? 'category'
          : item.entityType === 'brand'
            ? 'brand'
            : 'product',
      targetCollection,
      targetId: item.entityId,
      targetName: item.entityLabel,
      language: item.language || 'en',
      beforeState: item.proposedBeforeState || { issue: item.issueType },
      afterState: item.proposedAfterState || { recommendedAction: item.recommendedAction },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged governed fix for "${item.entityLabel}" into the Approval Queue.`);
  };

  const handleStageRelationships = (finding: RelationshipGovernanceFinding) => {
    const prod = productById.get(finding.productId);
    stageGovernanceProposalForApproval({
      id: `rel_${finding.productId}`,
      title: `Link product relationships for ${finding.productName}`,
      summary: `Populate ${finding.missingTypes.join(', ')} links from live catalogue matches without overwriting existing fields.`,
      aiProcess: 'AI Catalogue Director (Relationship Governance)',
      changeCategory: 'relationship_discovery',
      targetType: 'product',
      targetCollection: activeProductsCollection,
      targetId: finding.productId,
      targetName: finding.productName,
      language: prod?.language || 'en',
      beforeState: {
        relatedProductIds: prod?.relatedProductIds || [],
        alternativeIds: prod?.alternativeIds || [],
        accessoryIds: prod?.accessoryIds || [],
        crossSellIds: prod?.crossSellIds || [],
        upsellIds: prod?.upsellIds || [],
      },
      afterState: {
        ...(finding.suggestedRelatedIds.length > 0
          ? { relatedProductIds: finding.suggestedRelatedIds }
          : {}),
        ...(finding.suggestedAlternativeIds.length > 0
          ? { alternativeIds: finding.suggestedAlternativeIds }
          : {}),
        ...(finding.suggestedAccessoryIds.length > 0
          ? { accessoryIds: finding.suggestedAccessoryIds }
          : {}),
        ...(finding.suggestedCrossSellIds.length > 0
          ? { crossSellIds: finding.suggestedCrossSellIds }
          : {}),
        ...(finding.suggestedUpsellIds.length > 0
          ? { upsellIds: finding.suggestedUpsellIds }
          : {}),
      },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged relationship links for "${finding.productName}" into the Approval Queue.`);
  };

  const handleStageLanguageFix = (finding: TranslationGovernanceFinding) => {
    stageGovernanceProposalForApproval({
      id: `lang_${finding.productId}`,
      title: `Align language assignment for ${finding.productName}`,
      summary: finding.recommendation,
      aiProcess: 'Translation Governance Engine',
      changeCategory: 'language_translation',
      targetType: 'product',
      targetCollection: activeProductsCollection,
      targetId: finding.productId,
      targetName: finding.productName,
      language: finding.detectedLanguage,
      beforeState: { language: finding.declaredLanguage },
      afterState: { language: finding.detectedLanguage },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(
      `Staged language alignment (${finding.declaredLanguage.toUpperCase()} -> ${finding.detectedLanguage.toUpperCase()}) for "${finding.productName}".`
    );
  };

  const handleStageUrlFix = (finding: UrlGovernanceFinding) => {
    const targetCollection =
      finding.entityType === 'category'
        ? 'categories'
        : finding.entityType === 'brand'
          ? 'brands'
          : activeProductsCollection;

    const prefix =
      finding.entityType === 'category'
        ? '/category/'
        : finding.entityType === 'brand'
          ? '/brands/'
          : '/product/';

    stageGovernanceProposalForApproval({
      id: `url_${finding.entityType}_${finding.entityId}`,
      title: `Standardise URL slug & redirect for ${finding.label}`,
      summary: `${finding.detail} Automatic redirect will preserve SEO authority and prevent 404s.`,
      aiProcess: 'URL Governance Engine',
      changeCategory: 'url_slug_update',
      targetType: finding.entityType,
      targetCollection,
      targetId: finding.entityId,
      targetName: finding.label,
      beforeState: { slug: finding.currentSlug || '' },
      afterState: { slug: finding.suggestedSlug },
      redirectFromPath: finding.currentSlug ? `${prefix}${finding.currentSlug}` : undefined,
      redirectToPath: `${prefix}${finding.suggestedSlug}`,
    });
    setRefreshNonce((n) => n + 1);
    onNotice(
      `Staged URL update + redirect (${finding.currentSlug || 'missing'} -> ${finding.suggestedSlug}) for "${finding.label}".`
    );
  };

  const subViews: Array<{ id: GovernanceSubView; label: string; count?: number }> = [
    { id: 'health_sync', label: 'Health & Live Sync' },
    {
      id: 'ai_directors',
      label: 'AI Directors (3)',
      count:
        report.directors.catalogueDirector.length +
        report.directors.brandDirector.length +
        report.directors.categoryDirector.length,
    },
    {
      id: 'catalogue_desc_rel',
      label: 'Catalogue, Descriptions & Links',
      count: report.catalogueQueue.length,
    },
    {
      id: 'category_brand',
      label: 'Categories & Brands',
      count: report.categoryFindings.length + report.brandFindings.length,
    },
    {
      id: 'translation_url',
      label: 'Translations & URLs',
      count: report.translationFindings.length + report.urlFindings.length,
    },
    {
      id: 'firestore_storage',
      label: 'Firestore & Storage',
      count: report.storageFindings.length + report.firestoreCompatibility.driftWarnings.length,
    },
    {
      id: 'approvals_rollback',
      label: 'Approvals, Audit & Rollback',
      count: pendingApprovalsCount,
    },
  ];

  const overallColors = scoreColorClasses(report.healthScores.overall);

  return (
    <div className="space-y-5">
      {/* Executive Operational Control Header */}
      <section className="rounded-2xl bg-slate-900 text-white p-4 sm:p-6 shadow-sm border border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="w-4 h-4" />
              Operational Marketplace Governance Control Layer
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Ecosystem Governance & Protection
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl">
              Continuously protects catalogue accuracy, multilingual isolation, SEO/URL stability,
              Firestore schema integrity, and Firebase Storage references across enterprise scale
              with zero destructive automation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleForceSync}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Synchronising...' : 'Force Live Sync'}
            </button>

            <button
              type="button"
              disabled={schemaScanning}
              onClick={handleRunSchemaDiscovery}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
            >
              <Database className="w-4 h-4 text-sky-400" />
              {schemaScanning ? 'Scanning Schema...' : 'Verify Firestore Schema'}
            </button>

            <button
              type="button"
              onClick={() => setSubView('approvals_rollback')}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-semibold transition-colors"
            >
              <Wrench className="w-4 h-4" />
              Approvals ({pendingApprovalsCount})
            </button>
          </div>
        </div>

        {/* Live Scale Context Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2 border-t border-slate-800">
          {[
            { label: 'Overall Score', value: `${report.healthScores.overall}/100` },
            { label: 'Products Live', value: report.scaleContext.productsScanned.toLocaleString() },
            { label: 'Categories', value: report.scaleContext.categoriesScanned.toLocaleString() },
            { label: 'Brands', value: report.scaleContext.brandsScanned.toLocaleString() },
            { label: 'Active Languages', value: String(report.scaleContext.languagesActive) },
            { label: 'Media Assets', value: report.scaleContext.totalMediaAssets.toLocaleString() },
            { label: 'URL Redirects', value: String(report.scaleContext.activeRedirects) },
            { label: 'Sync Cycles', value: String(report.scaleContext.syncEventCount) },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl bg-slate-800/70 border border-slate-700/70 px-3 py-2"
            >
              <div className="text-[10px] uppercase tracking-wide text-slate-400">{stat.label}</div>
              <div className="text-sm font-bold text-white mt-0.5">{stat.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Active Target: <strong className="text-slate-200">{activeDatabaseId}</strong> ·
            Collection: <strong className="text-slate-200">{activeProductsCollection}</strong>
          </span>
          <span>
            Last Synced:{' '}
            <strong className="text-slate-200">
              {report.scaleContext.lastSyncedAt
                ? new Date(report.scaleContext.lastSyncedAt).toLocaleTimeString()
                : 'Live Stream Active'}
            </strong>
          </span>
        </div>
      </section>

      {/* Mobile-First Sub-View Switcher */}
      <div className="space-y-2">
        <div className="sm:hidden">
          <label className="block">
            <span className="sr-only">Select Governance Domain</span>
            <select
              aria-label="Select Governance Domain"
              value={subView}
              onChange={(e) => setSubView(e.target.value as GovernanceSubView)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl"
            >
              {subViews.map((sv) => (
                <option key={sv.id} value={sv.id}>
                  {sv.label}
                  {typeof sv.count === 'number' ? ` (${sv.count})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="hidden sm:flex flex-wrap gap-1.5">
          {subViews.map((sv) => (
            <button
              key={sv.id}
              type="button"
              onClick={() => setSubView(sv.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2 ${
                subView === sv.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{sv.label}</span>
              {typeof sv.count === 'number' && sv.count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    subView === sv.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {sv.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* =====================================================================
          SUB-VIEW 1: MARKETPLACE HEALTH DASHBOARD (9 SCORES) & LIVE SYNC
      ===================================================================== */}
      {subView === 'health_sync' && (
        <div className="space-y-5">
          {/* 9-Score Marketplace Health Dashboard */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Marketplace Health Dashboard (9 Operational Pillars)
                </h3>
                <p className="text-xs text-slate-500">
                  Live composite health calculated directly from Firestore products, categories,
                  brands, storage references, SEO slugs, and multilingual integrity.
                </p>
              </div>
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${overallColors.badge}`}
              >
                Composite Score: {report.healthScores.overall}%
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {healthCards.map((card) => {
                const colors = scoreColorClasses(card.score);
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => setSubView(card.target)}
                    className="text-left rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/70 hover:bg-white p-3.5 transition-colors space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">{card.label}</span>
                      <span className={`text-sm font-bold ${colors.text}`}>{card.score}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${colors.bar}`}
                        style={{ width: `${Math.max(4, Math.min(100, card.score))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {card.score >= 80
                          ? 'Healthy & Governed'
                          : card.score >= 55
                            ? 'Action Queue Open'
                            : 'Priority Attention Needed'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Live Synchronisation Governance Matrix */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Activity className="w-4 h-4 text-teal-600" />
                  Live Synchronisation Governance Matrix
                </h3>
                <p className="text-xs text-slate-500">
                  Verifies that Firestore updates propagate immediately across all 9 storefront and
                  feed surfaces without manual rebuilds.
                </p>
              </div>
              <button
                type="button"
                onClick={handleForceSync}
                disabled={syncing}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Re-Sync All 9 Surfaces
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {report.liveSyncSurfaces.map((s) => (
                <div
                  key={s.surface}
                  className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{s.surface}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        s.status === 'synchronized'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : s.status === 'attention'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {s.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-lg font-bold text-slate-900">
                    {s.liveCount.toLocaleString()}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{s.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 2: AUTONOMOUS AI DIRECTORS (CATALOGUE / BRAND / CATEGORY)
      ===================================================================== */}
      {subView === 'ai_directors' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-xs text-sky-900 flex items-start gap-2.5">
            <Bot className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <strong>Governed Autonomous AI Directors:</strong> All recommendations from the AI
              Catalogue Director, AI Brand Director, and AI Category Director are staged through the
              Approval System with immutable Before/After snapshots and 1-click Rollback before
              touching live Firestore records.
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {(
              [
                {
                  title: 'AI Catalogue Director',
                  subtitle: 'Data completeness, descriptions, relationships, search & merchant feeds',
                  items: report.directors.catalogueDirector,
                  icon: Sparkles,
                },
                {
                  title: 'AI Brand Director',
                  subtitle: 'Brand deduplication, logos, brand SEO pages & product-brand alignment',
                  items: report.directors.brandDirector,
                  icon: Tag,
                },
                {
                  title: 'AI Category Director',
                  subtitle: '4-level taxonomy balance, empty/overloaded nodes & non-destructive structure',
                  items: report.directors.categoryDirector,
                  icon: FolderTree,
                },
              ] as const
            ).map((director) => {
              const Icon = director.icon;
              return (
                <section
                  key={director.title}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 flex flex-col"
                >
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
                      <Icon className="w-4 h-4 text-blue-600" />
                      {director.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">{director.subtitle}</p>
                  </div>

                  <div className="space-y-3 flex-1">
                    {director.items.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            {rec.pillar}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${severityClasses(
                              rec.priority
                            )}`}
                          >
                            {rec.priority}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900">{rec.title}</div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{rec.summary}</p>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Impacts {rec.impactedCount.toLocaleString()} record(s)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStageDirectorRecommendation(rec)}
                            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                          >
                            Stage for Approval
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 3: CATALOGUE, DESCRIPTION & PRODUCT RELATIONSHIP GOVERNANCE
      ===================================================================== */}
      {subView === 'catalogue_desc_rel' && (
        <div className="space-y-5">
          {/* Catalogue Action Queue */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Catalogue Governance Action Queue ({filteredCatalogueQueue.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Flags missing information, poor structure, broken relationships, category
                  mismatches, and classification issues.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter by name, SKU, issue..."
                  className="min-h-[38px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Filter by severity"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value as 'all' | GovernanceSeverity)}
                  className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            {filteredCatalogueQueue.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                No catalogue governance flags match the active filter.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {filteredCatalogueQueue.slice(0, 60).map((item) => {
                  const matchedProduct =
                    item.entityType === 'product' ? productById.get(item.entityId) : undefined;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/50"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${severityClasses(
                              item.severity
                            )}`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.entityLabel}
                          </span>
                          {item.sku && (
                            <span className="text-[11px] font-mono text-slate-500">
                              SKU: {item.sku}
                            </span>
                          )}
                          {item.language && (
                            <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                              {item.language}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-700">{item.issueSummary}</div>
                        <div className="text-[11px] text-slate-500">
                          Recommended: {item.recommendedAction}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {matchedProduct && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(matchedProduct)}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800"
                          >
                            Edit Product
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStageCatalogueAction(item)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                        >
                          Stage Fix
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Description Governance (6 Mandatory Components) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  Description Governance ({report.descriptionFindings.length} Products Audited)
                </h3>
                <p className="text-xs text-slate-500">
                  Verifies Short Description, Long Description, Specification Tables, Dropdown
                  Sections, Package Contents, and Warranty Information.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('description_centre')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Open Description Centre
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <th className="py-2 pr-3">Product</th>
                    <th className="py-2 px-2">Short</th>
                    <th className="py-2 px-2">Long</th>
                    <th className="py-2 px-2">Specs</th>
                    <th className="py-2 px-2">Dropdowns</th>
                    <th className="py-2 px-2">Box</th>
                    <th className="py-2 px-2">Warranty</th>
                    <th className="py-2 pl-2 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.descriptionFindings.slice(0, 25).map((d) => (
                    <tr key={d.productId} className="hover:bg-slate-50">
                      <td className="py-2 pr-3 max-w-[240px]">
                        <div className="font-semibold text-slate-900 truncate">{d.productName}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {d.sku} · {d.language.toUpperCase()}
                        </div>
                      </td>
                      {[
                        d.hasShortDescription,
                        d.hasLongDescription,
                        d.hasSpecificationTable,
                        d.hasDropdownSections,
                        d.hasPackageContents,
                        d.hasWarrantyInfo,
                      ].map((ok, idx) => (
                        <td key={idx} className="py-2 px-2">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              ok
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {ok ? 'OK' : 'GAP'}
                          </span>
                        </td>
                      ))}
                      <td className="py-2 pl-2 text-right font-bold text-slate-800">
                        {d.completenessPercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Product Relationship Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Link2 className="w-4 h-4 text-teal-600" />
                Product Relationship Governance ({report.relationshipFindings.length} Missing Link
                Sets)
              </h3>
              <p className="text-xs text-slate-500">
                Detects missing Related, Alternative, Accessories, Bundles, Cross-Sells, Upsells,
                and Frequently Bought Together links and prepares approval-gated patches.
              </p>
            </div>

            {report.relationshipFindings.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800">
                All scanned products have relationship recommendations configured.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {report.relationshipFindings.slice(0, 30).map((rel) => (
                  <div
                    key={rel.productId}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {rel.productName}{' '}
                        <span className="font-mono font-normal text-slate-500">({rel.sku})</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {rel.missingTypes.map((m) => (
                          <span
                            key={m}
                            className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold"
                          >
                            Missing: {m.replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStageRelationships(rel)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0"
                    >
                      Stage Relationships
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 4: CATEGORY & BRAND GOVERNANCE
      ===================================================================== */}
      {subView === 'category_brand' && (
        <div className="space-y-5">
          {/* Zero-Destruction Safeguard Banner */}
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong>Non-Destructive Category Protection Active:</strong> The marketplace NEVER automatically deletes categories or brands. Empty, duplicate, or overloaded
              category nodes generate safe review recommendations and require explicit human
              approval with URL redirects.
            </div>
          </div>

          {/* Category Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Category Governance ({report.categoryFindings.length} Findings)
                </h3>
                <p className="text-xs text-slate-500">
                  Monitors duplicate, empty, unused, overloaded, and poorly structured categories.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('categories')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Open 4-Level Categories
              </button>
            </div>

            {report.categoryFindings.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                {allCategories.length === 0
                  ? 'No category documents are published in Firestore yet. Use "Initialize 39 Master Categories" or the Categories tab to establish the governed 4-level taxonomy.'
                  : 'All active categories pass structure and balance checks.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.categoryFindings.map((cat, idx) => (
                  <div
                    key={`${cat.categoryId}_${cat.issue}_${idx}`}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900">
                        {cat.categoryName}{' '}
                        <span className="font-normal text-slate-500">
                          (Level {cat.level} · {cat.productCount} products)
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase">
                        {cat.issue.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{cat.detail}</p>
                    <p className="text-[11px] text-slate-500">
                      Recommendation: {cat.recommendation}
                    </p>
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Safeguard: {cat.safeNonDestructiveNote}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Brand Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Brand Governance ({report.brandFindings.length} Findings)
                </h3>
                <p className="text-xs text-slate-500">
                  Audits brand naming consistency, duplicate brand entities, product assignments,
                  logos, brand pages, SEO, and visibility.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('brands')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Open Brands Manager
              </button>
            </div>

            {report.brandFindings.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                {allBrands.length === 0
                  ? 'No brand documents are published in Firestore yet. Stage brand extraction via the AI Brand Director or add brands in the Brands tab.'
                  : 'All brand entities pass naming, SEO, and visibility governance checks.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.brandFindings.map((b) => (
                  <div
                    key={b.brandId}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900">
                        {b.brandName}{' '}
                        <span className="font-normal text-slate-500">
                          ({b.productCount} products)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {b.issues.map((iss) => (
                          <span
                            key={iss}
                            className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold uppercase"
                          >
                            {iss.replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600">{b.recommendation}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 5: TRANSLATION & URL GOVERNANCE
      ===================================================================== */}
      {subView === 'translation_url' && (
        <div className="space-y-5">
          {/* Translation Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-blue-600" />
                Translation & Multilingual Isolation Governance ({report.translationFindings.length}{' '}
                Flags)
              </h3>
              <p className="text-xs text-slate-500">
                Prevents language contamination across EN, ES, FR, DE, IT, PT, NL, PL, SV, and DA
                by inspecting declared vs. detected language, URL locale consistency, and SEO
                metadata.
              </p>
            </div>

            {report.translationFindings.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Zero language contamination or assignment mismatches detected.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {report.translationFindings.slice(0, 40).map((t) => (
                  <div
                    key={t.productId}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {t.productName}{' '}
                        <span className="font-mono font-normal text-slate-500">({t.sku})</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Declared:{' '}
                        <strong className="uppercase">{t.declaredLanguage || 'unset'}</strong> ·
                        Detected: <strong className="uppercase">{t.detectedLanguage}</strong>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {t.issues.map((iss) => (
                          <span
                            key={iss}
                            className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-semibold"
                          >
                            {iss.replace(/_/g, ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStageLanguageFix(t)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0"
                    >
                      Stage Language Fix
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* URL Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  URL & Redirect Governance ({report.urlFindings.length} Findings)
                </h3>
                <p className="text-xs text-slate-500">
                  Guarantees zero broken URLs across Product, Category, Brand, Language, and
                  Canonical routes with automatic redirect staging.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubView('approvals_rollback')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Manage Redirect Registry ({report.scaleContext.activeRedirects})
              </button>
            </div>

            {report.urlFindings.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                All product, category, and brand URL slugs are unique and clean.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {report.urlFindings.slice(0, 40).map((u, idx) => (
                  <div
                    key={`${u.entityType}_${u.entityId}_${idx}`}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                          {u.entityType}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">{u.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase">
                          {u.issue.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 truncate">
                        {u.currentSlug || '(missing)'} -&gt; {u.suggestedSlug}
                      </div>
                      <div className="text-[11px] text-slate-500">{u.detail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStageUrlFix(u)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0"
                    >
                      Stage Slug + Redirect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 6: FIRESTORE & FIREBASE STORAGE GOVERNANCE
      ===================================================================== */}
      {subView === 'firestore_storage' && (
        <div className="space-y-5">
          {/* Firestore Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Database className="w-4 h-4 text-sky-600" />
                  Firestore Schema & Compatibility Governance
                </h3>
                <p className="text-xs text-slate-500">
                  Protects live collections, custom fields, document relationships, search indexes,
                  and storage references without overwriting existing production schema.
                </p>
              </div>
              <button
                type="button"
                disabled={schemaScanning}
                onClick={handleRunSchemaDiscovery}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60"
              >
                {schemaScanning ? 'Scanning Live Collections...' : 'Run Live Schema Discovery'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                {
                  label: 'Active Collections',
                  value: report.firestoreCompatibility.collectionsActive,
                },
                {
                  label: 'Custom Fields Kept',
                  value: report.firestoreCompatibility.productsWithCustomSchemaFields,
                },
                {
                  label: 'Orphaned Category Refs',
                  value: report.firestoreCompatibility.orphanedCategoryRefs,
                },
                {
                  label: 'Orphaned Brand Refs',
                  value: report.firestoreCompatibility.orphanedBrandRefs,
                },
                {
                  label: 'Unindexed Search',
                  value: report.firestoreCompatibility.unindexedSearchProducts,
                },
                {
                  label: 'Storage Link Coverage',
                  value: `${report.firestoreCompatibility.storageLinkCoveragePercent}%`,
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="text-[10px] uppercase font-semibold text-slate-500">
                    {m.label}
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-1">{m.value}</div>
                </div>
              ))}
            </div>

            {report.firestoreCompatibility.driftWarnings.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-800">Schema Drift Warnings</div>
                {report.firestoreCompatibility.driftWarnings.map((warning, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            )}

            {schemaReport && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Live Schema Discovery Map ({schemaReport.projectId} / {schemaReport.databaseId})
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Scanned {new Date(schemaReport.discoveredAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {schemaReport.collections.map((col) => (
                    <div
                      key={`${col.projectId}_${col.databaseId}_${col.collectionName}`}
                      className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900">
                          {col.collectionName}
                        </span>
                        <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {col.accessStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Role: {col.role} · Sampled: {col.sampleDocCount} · Fields:{' '}
                        {col.discoveredKeys.length}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Firebase Storage Governance */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-teal-600" />
                  Firebase Storage & Media Integrity Governance
                </h3>
                <p className="text-xs text-slate-500">
                  Inspects product images, category/brand visuals, PDFs/documents, videos, duplicate
                  media URLs, and missing image references.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('image_audit')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                Open Image Recovery Engine
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Unique Media URLs', value: report.storageSummary.totalMediaUrls },
                { label: 'Products With Images', value: report.storageSummary.productsWithImages },
                {
                  label: 'Products Missing Images',
                  value: report.storageSummary.productsMissingImages,
                },
                { label: 'Duplicate Media URLs', value: report.storageSummary.duplicateMediaUrls },
                { label: 'Brands Missing Logos', value: report.storageSummary.brandsMissingLogos },
                {
                  label: 'Categories Missing Images',
                  value: report.storageSummary.categoriesMissingImages,
                },
                { label: 'Products With PDFs', value: report.storageSummary.productsWithDocuments },
                { label: 'Products With Videos', value: report.storageSummary.productsWithVideos },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] uppercase font-semibold text-slate-500">
                    {s.label}
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-1">
                    {s.value.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            {report.storageFindings.length > 0 && (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {report.storageFindings.slice(0, 40).map((sf, idx) => (
                  <div
                    key={`${sf.entityId}_${sf.issue}_${idx}`}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {sf.label}{' '}
                        {sf.sku && (
                          <span className="font-mono font-normal text-slate-500">({sf.sku})</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600">{sf.detail}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-bold uppercase shrink-0 self-start sm:self-center">
                      {sf.issue.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          SUB-VIEW 7: APPROVAL SYSTEM, AUDIT LOGGING & 1-CLICK ROLLBACK ENGINE
      ===================================================================== */}
      {subView === 'approvals_rollback' && (
        <DataProtectionGovernanceView
          isAdmin={isAdmin}
          allProducts={allProducts}
          allCategories={allCategories}
          onNotice={onNotice}
          onRefreshTrigger={() => setRefreshNonce((n) => n + 1)}
        />
      )}
    </div>
  );
}
