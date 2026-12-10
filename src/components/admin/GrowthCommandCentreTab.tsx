import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FolderTree,
  Globe2,
  Layers,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatCurrency } from '../../lib/catalogUtils';
import {
  computeOnboardingVerificationScore,
  loadPartnerOnboardingRecords,
  runGrowthOperatingSystemEngine,
  savePartnerOnboardingRecord,
  stageOnboardingApprovalProposal,
  type AdminReviewQueueKey,
  type AiOperationsRoleProfile,
  type AutonomousContentPiece,
  type BrandManagementBlueprint,
  type CategoryExpansionProposal,
  type PartnerDocumentChecklist,
  type PartnerOnboardingRecord,
  type PartnerOnboardingType,
  type ProductExpansionItem,
} from '../../lib/growthOperatingSystemEngine';
import { stageGovernanceProposalForApproval } from '../../lib/marketplaceGovernanceEngine';
import { loadGovernedProposals } from '../../lib/productionDataProtection';
import { DataProtectionGovernanceView } from './DataProtectionGovernanceView';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  Review,
  Supplier,
} from '../../types/ecommerce';

type GrowthOsView =
  | 'command_centre'
  | 'ai_ops_team'
  | 'review_centre'
  | 'autonomous_expansion'
  | 'content_platform'
  | 'customer_seo_merchant'
  | 'partner_onboarding'
  | 'data_protection';

interface GrowthCommandCentreTabProps {
  isAdmin: boolean;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  allOrders: Order[];
  allInventory: InventoryRecord[];
  allSuppliers: Supplier[];
  allReviews: Review[];
  onDownloadMerchantFeed: () => void;
  onEditProduct: (product: Product) => void;
  onSwitchTab: (tab: string) => void;
  onNotice: (msg: string) => void;
}

const REVIEW_QUEUE_META: Array<{ key: AdminReviewQueueKey; label: string }> = [
  { key: 'products_requiring_review', label: 'Products Requiring Review' },
  { key: 'missing_images', label: 'Missing Images' },
  { key: 'missing_descriptions', label: 'Missing Descriptions' },
  { key: 'missing_specifications', label: 'Missing Specifications' },
  { key: 'category_issues', label: 'Category Issues' },
  { key: 'brand_issues', label: 'Brand Issues' },
  { key: 'translation_issues', label: 'Translation Issues' },
  { key: 'seo_issues', label: 'SEO Issues' },
  { key: 'merchant_center_issues', label: 'Merchant Center Issues' },
  { key: 'sync_issues', label: 'Sync Issues' },
];

function badgeTone(level: 'critical' | 'high' | 'medium' | 'low'): string {
  switch (level) {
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

export function GrowthCommandCentreTab({
  isAdmin,
  allProducts,
  allCategories,
  allBrands,
  allBanners,
  allOrders,
  allInventory,
  allSuppliers,
  allReviews,
  onDownloadMerchantFeed,
  onEditProduct,
  onSwitchTab,
  onNotice,
}: GrowthCommandCentreTabProps) {
  const {
    user,
    activeDatabaseId,
    activeProductsCollection,
    syncEventCount,
    lastSyncedAt,
    forceResyncFirestore,
  } = useStore();

  const [activeView, setActiveView] = useState<GrowthOsView>('command_centre');
  const [activeReviewQueue, setActiveReviewQueue] =
    useState<AdminReviewQueueKey>('products_requiring_review');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [expandedContentId, setExpandedContentId] = useState<string | null>(null);
  const [onboardingRecords, setOnboardingRecords] = useState<PartnerOnboardingRecord[]>(() =>
    loadPartnerOnboardingRecords()
  );

  // Partner Onboarding Form State
  const [partnerType, setPartnerType] = useState<PartnerOnboardingType>('brand');
  const [orgName, setOrgName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [country, setCountry] = useState('Ireland');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [estSkus, setEstSkus] = useState('25');
  const [leadTime, setLeadTime] = useState('5');
  const [partnerNotes, setPartnerNotes] = useState('');

  const productById = useMemo(
    () => new Map(allProducts.map((p) => [p.productId, p])),
    [allProducts]
  );

  const report = useMemo(() => {
    void refreshNonce;
    return runGrowthOperatingSystemEngine({
      products: allProducts,
      categories: allCategories,
      brands: allBrands,
      banners: allBanners,
      orders: allOrders,
      inventory: allInventory,
      suppliers: allSuppliers,
      reviews: allReviews,
      syncEventCount,
      lastSyncedAt,
      activeProductsCollection,
    });
  }, [
    allProducts,
    allCategories,
    allBrands,
    allBanners,
    allOrders,
    allInventory,
    allSuppliers,
    allReviews,
    syncEventCount,
    lastSyncedAt,
    activeProductsCollection,
    refreshNonce,
  ]);

  const pendingApprovalsCount = useMemo(() => {
    void refreshNonce;
    return loadGovernedProposals().filter((p) => p.status === 'pending_approval').length;
  }, [refreshNonce]);

  const totalReviewFlags = useMemo(
    () =>
      Object.values(report.reviewCentre).reduce((sum, items) => sum + items.length, 0),
    [report.reviewCentre]
  );

  const handleForceSync = () => {
    setSyncing(true);
    forceResyncFirestore();
    setRefreshNonce((n) => n + 1);
    onNotice(
      `Live Firestore synchronisation refreshed across Products, Categories, Brands, Search, Navigation, SEO, and 11 Language Feeds (${allProducts.length.toLocaleString()} live SKUs).`
    );
    setTimeout(() => setSyncing(false), 350);
  };

  const handleStageRoleProposal = (role: AiOperationsRoleProfile) => {
    const wf = role.approvalWorkflowAction;
    stageGovernanceProposalForApproval({
      id: `${role.roleId}_${wf.targetId}`,
      title: `${role.roleTitle}: ${wf.label}`,
      summary: wf.summary,
      aiProcess: role.roleTitle,
      changeCategory: wf.changeCategory,
      targetType: wf.targetType,
      targetCollection: wf.targetCollection,
      targetId: wf.targetId,
      targetName: wf.targetName,
      beforeState: wf.beforeState,
      afterState: wf.afterState,
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged governed workflow from ${role.roleTitle} into the Approval & Rollback Queue.`);
  };

  const handleStageProductExpansion = (item: ProductExpansionItem) => {
    stageGovernanceProposalForApproval({
      id: `expand_${item.productId}`,
      title: `Autonomous Product Expansion: ${item.productName}`,
      summary: `Classify to "${item.suggestedCategory}", align language (${item.detectedLanguage.toUpperCase()}), and prepare non-destructive metadata patch.`,
      aiProcess: 'AI Catalogue Manager (Autonomous Product Expansion)',
      changeCategory: 'category_reclassification',
      targetType: 'product',
      targetCollection: activeProductsCollection,
      targetId: item.productId,
      targetName: item.productName,
      language: item.detectedLanguage,
      beforeState: {
        categoryId: item.currentCategory,
        language: item.declaredLanguage,
      },
      afterState: item.proposedPatch,
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged Autonomous Product Expansion patch for "${item.productName}".`);
  };

  const handleStageCategoryExpansion = (cat: CategoryExpansionProposal) => {
    stageGovernanceProposalForApproval({
      id: cat.id,
      title: `Create Demand-Driven Category: ${cat.suggestedName}`,
      summary: cat.rationale,
      aiProcess: 'AI Category Manager (Autonomous Category Expansion)',
      changeCategory: 'category_reclassification',
      targetType: 'category',
      targetCollection: 'categories',
      targetId: cat.suggestedSlug,
      targetName: cat.suggestedName,
      beforeState: {},
      afterState: {
        categoryId: cat.suggestedSlug,
        categoryName: cat.suggestedName,
        slug: cat.suggestedSlug,
        status: 'active',
        recommendedFilters: cat.recommendedFilters,
      },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged new category proposal "${cat.suggestedName}" for Admin approval.`);
  };

  const handleStageBrandBlueprint = (bp: BrandManagementBlueprint) => {
    stageGovernanceProposalForApproval({
      id: `brand_bp_${bp.slug}`,
      title: `Provision Official Brand Page: ${bp.brandName}`,
      summary: `Publishes Brand Store Page, SEO metadata, ${bp.generatedFaqs.length} factual FAQs, and ${bp.generatedFilters.length} filters for ${bp.liveProductCount} live products.`,
      aiProcess: 'AI Brand Manager (Autonomous Brand Management)',
      changeCategory: 'bulk_product_update',
      targetType: 'brand',
      targetCollection: 'brands',
      targetId: bp.slug,
      targetName: bp.brandName,
      beforeState: {},
      afterState: {
        brandId: bp.slug,
        brandName: bp.brandName,
        slug: bp.slug,
        seoTitle: bp.seoTitle,
        seoDescription: bp.seoDescription,
        status: 'active',
      },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged official Brand Store blueprint for "${bp.brandName}" into Approval Queue.`);
  };

  const handleStageContentPiece = (piece: AutonomousContentPiece) => {
    stageGovernanceProposalForApproval({
      id: `content_${piece.id}`,
      title: `Publish Factual ${piece.contentType.replace(/_/g, ' ')}: ${piece.title}`,
      summary: `${piece.summary} (${piece.factualBasisNote})`,
      aiProcess: 'Autonomous Content Platform',
      changeCategory: 'seo_metadata',
      targetType: 'category',
      targetCollection: 'cmsPages',
      targetId: piece.slug,
      targetName: piece.title,
      language: piece.language,
      beforeState: {},
      afterState: {
        title: piece.title,
        slug: piece.slug,
        contentType: piece.contentType,
        language: piece.language,
        summary: piece.summary,
        status: 'published',
      },
    });
    setRefreshNonce((n) => n + 1);
    onNotice(`Staged factual content piece "${piece.title}" for governed publication.`);
  };

  const handleCreateOnboardingRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !contactEmail.trim()) {
      onNotice('Enter organization name and contact email to create a partner onboarding file.');
      return;
    }
    const now = new Date().toISOString();
    const record: PartnerOnboardingRecord = {
      onboardingId: `onb_${Date.now().toString(36)}`,
      partnerType,
      organizationName: orgName.trim(),
      contactName: contactName.trim() || 'Primary Representative',
      contactEmail: contactEmail.trim(),
      country: country.trim() || 'Ireland',
      websiteUrl: websiteUrl.trim() || undefined,
      primaryCategories: allCategories.slice(0, 2).map((c) => c.categoryName),
      estimatedSkuCount: Math.max(1, Number(estSkus) || 10),
      leadTimeDays: Math.max(1, Number(leadTime) || 5),
      verificationStatus: 'document_review',
      documents: {
        businessRegistration: false,
        vatOrTaxCertificate: false,
        brandAuthorizationLetter: partnerType === 'brand',
        productComplianceDatasheets: false,
        liabilityInsurance: false,
      },
      relationshipOwner: user?.email || 'Super Admin',
      notes: partnerNotes.trim(),
      createdAt: now,
      updatedAt: now,
    };
    const next = savePartnerOnboardingRecord(record);
    setOnboardingRecords(next);
    setOrgName('');
    setContactName('');
    setContactEmail('');
    setWebsiteUrl('');
    setPartnerNotes('');
    onNotice(`Created ${partnerType} onboarding verification dossier for "${record.organizationName}".`);
  };

  const handleToggleOnboardingDoc = (
    record: PartnerOnboardingRecord,
    docKey: keyof PartnerDocumentChecklist
  ) => {
    const nextDocs: PartnerDocumentChecklist = {
      ...record.documents,
      [docKey]: !record.documents[docKey],
    };
    const score = computeOnboardingVerificationScore(nextDocs);
    const updated: PartnerOnboardingRecord = {
      ...record,
      documents: nextDocs,
      verificationStatus: score >= 80 ? 'verified_ready' : 'document_review',
      updatedAt: new Date().toISOString(),
    };
    setOnboardingRecords(savePartnerOnboardingRecord(updated));
  };

  const handleStagePartnerApproval = (record: PartnerOnboardingRecord) => {
    stageOnboardingApprovalProposal(record);
    const updated: PartnerOnboardingRecord = {
      ...record,
      verificationStatus: 'staged_for_approval',
      updatedAt: new Date().toISOString(),
    };
    setOnboardingRecords(savePartnerOnboardingRecord(updated));
    setRefreshNonce((n) => n + 1);
    onNotice(
      `Staged verified ${record.partnerType} "${record.organizationName}" into the Approval & Rollback Queue.`
    );
  };

  const views: Array<{ id: GrowthOsView; label: string; badge?: number }> = [
    { id: 'command_centre', label: 'Growth Command Centre' },
    { id: 'ai_ops_team', label: 'AI Operations Team (9)', badge: 9 },
    { id: 'review_centre', label: 'Admin Review Centre (10)', badge: totalReviewFlags },
    {
      id: 'autonomous_expansion',
      label: 'Expansion & Relationships',
      badge: report.productExpansionQueue.length + report.categoryExpansionProposals.length,
    },
    { id: 'content_platform', label: 'Autonomous Content', badge: report.contentLibrary.length },
    { id: 'customer_seo_merchant', label: 'Customer, SEO & Merchant' },
    { id: 'partner_onboarding', label: 'Supplier & Brand Onboarding', badge: onboardingRecords.length },
    { id: 'data_protection', label: 'Approvals & Rollback', badge: pendingApprovalsCount },
  ];

  const activeQueueItems = report.reviewCentre[activeReviewQueue] || [];

  return (
    <div className="space-y-5">
      {/* Executive Operating System Header */}
      <section className="rounded-2xl bg-slate-900 text-white p-4 sm:p-6 border border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              <TrendingUp className="w-4 h-4" />
              Self-Improving Marketplace Operating System
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Growth Command Centre
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl">
              Autonomous product, category, brand, and content expansion powered exclusively by
              live Firestore data across 11 isolated European languages with approval-gated
              execution and full rollback safety.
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
              {syncing ? 'Syncing Firestore...' : 'Live Sync All Surfaces'}
            </button>

            <button
              type="button"
              onClick={onDownloadMerchantFeed}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4 text-sky-400" />
              Merchant XML Feed
            </button>

            <button
              type="button"
              onClick={() => setActiveView('data_protection')}
              className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-semibold"
            >
              <ShieldCheck className="w-4 h-4" />
              Approvals ({pendingApprovalsCount})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-800">
          <span>
            Live Firestore Source: <strong className="text-slate-200">{activeDatabaseId}</strong> ·
            Collection: <strong className="text-slate-200">{activeProductsCollection}</strong>
          </span>
          <span>
            Sync Cycles: <strong className="text-slate-200">{syncEventCount}</strong> · Last Sync:{' '}
            <strong className="text-slate-200">
              {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Real-Time Stream'}
            </strong>
          </span>
        </div>
      </section>

      {/* Mobile-First View Selector */}
      <div className="space-y-2">
        <div className="sm:hidden">
          <label className="block">
            <span className="sr-only">Select Operating System Module</span>
            <select
              aria-label="Select Operating System Module"
              value={activeView}
              onChange={(e) => setActiveView(e.target.value as GrowthOsView)}
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-xl"
            >
              {views.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                  {typeof v.badge === 'number' ? ` (${v.badge})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="hidden sm:flex flex-wrap gap-1.5">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setActiveView(v.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-2 ${
                activeView === v.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{v.label}</span>
              {typeof v.badge === 'number' && v.badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    activeView === v.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {v.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* =====================================================================
          VIEW 1: EXECUTIVE GROWTH COMMAND CENTRE (13 KPIs + 11 LANGUAGES)
      ===================================================================== */}
      {activeView === 'command_centre' && (
        <div className="space-y-5">
          {/* All 13 Executive Growth KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Product Growth',
                value: report.kpis.productGrowth.totalProducts.toLocaleString(),
                sub: `${report.kpis.productGrowth.activeProducts.toLocaleString()} active · ${report.kpis.productGrowth.readyToPublishCount} ready to publish`,
                target: 'autonomous_expansion' as GrowthOsView,
              },
              {
                label: 'Category Growth',
                value: String(report.kpis.categoryGrowth.totalCategories),
                sub: `${report.kpis.categoryGrowth.gapRecommendationsCount} expansion gap proposals`,
                target: 'autonomous_expansion' as GrowthOsView,
              },
              {
                label: 'Brand Growth',
                value: `${report.kpis.brandGrowth.publishedBrands} / ${report.kpis.brandGrowth.discoveredProductBrands}`,
                sub: `${report.kpis.brandGrowth.brandsAwaitingPages} brands awaiting store pages`,
                target: 'autonomous_expansion' as GrowthOsView,
              },
              {
                label: 'Language Coverage',
                value: `${report.kpis.languageCoverage.activeLanguagesCount} / 11`,
                sub: `${report.kpis.languageCoverage.isolationScorePercent}% multilingual isolation`,
                target: 'command_centre' as GrowthOsView,
              },
              {
                label: 'Live Revenue',
                value: formatCurrency(report.kpis.revenue.totalRevenueEur),
                sub: `${report.kpis.revenue.orderCount} orders · AOV ${formatCurrency(report.kpis.revenue.averageOrderValueEur)}`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Traffic & Attribution',
                value: report.kpis.traffic.totalSessions.toLocaleString(),
                sub: `Top source: ${report.kpis.traffic.topSource}`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Search Behaviour',
                value: report.kpis.searchBehaviour.totalSearches.toLocaleString(),
                sub: `${report.kpis.searchBehaviour.searchCtrPercent}% CTR · ${report.kpis.searchBehaviour.zeroResultQueries} zero-result queries`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Cart Activity',
                value: `${report.kpis.cartActivity.totalAddToCarts} ATC`,
                sub: `${report.kpis.cartActivity.abandonedCartCount} abandoned (${formatCurrency(report.kpis.cartActivity.abandonedValueEur)})`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Customer Behaviour',
                value: `${report.kpis.customerBehaviour.totalProductViews} views`,
                sub: `${report.kpis.customerBehaviour.wishlistAdds} wishlists · ${report.kpis.customerBehaviour.compareActions} compares · ${report.kpis.customerBehaviour.repeatCustomersCount} repeat`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Inventory Health',
                value: `${report.kpis.inventoryHealth.inStockPercent}%`,
                sub: `${report.kpis.inventoryHealth.lowStockCount} low stock · ${report.kpis.inventoryHealth.outOfStockCount} out of stock`,
                target: 'review_centre' as GrowthOsView,
              },
              {
                label: 'Merchant Center Health',
                value: `${report.kpis.merchantCenterHealth.overallScore}%`,
                sub: `${report.kpis.merchantCenterHealth.approvedProductsCount} approved · ${report.kpis.merchantCenterHealth.correctionNeededCount} corrections`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'SEO Health',
                value: `${report.kpis.seoHealth.overallScore}%`,
                sub: `${report.kpis.seoHealth.issuesDetected} metadata/content flags`,
                target: 'customer_seo_merchant' as GrowthOsView,
              },
              {
                label: 'Catalogue Health',
                value: `${report.kpis.catalogueHealth.overallScore}%`,
                sub: `${report.kpis.catalogueHealth.elevenPointPassRatePercent}% pass all 11 quality rules`,
                target: 'review_centre' as GrowthOsView,
              },
            ].map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={() => setActiveView(kpi.target)}
                className="text-left bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-4 space-y-1 transition-colors"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {kpi.label}
                </div>
                <div className="text-xl font-bold text-slate-900">{kpi.value}</div>
                <div className="text-[11px] text-slate-600 leading-snug">{kpi.sub}</div>
              </button>
            ))}
          </section>

          {/* 11-Language Independent Multilingual Operations Matrix */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Globe2 className="w-4 h-4 text-blue-600" />
                  Multilingual Operations Matrix (11 Isolated Storefronts)
                </h3>
                <p className="text-xs text-slate-500">
                  English, German, Spanish, French, Italian, Dutch, Portuguese, Polish, Swedish,
                  Norwegian, and Romanian operate independently with strict language isolation.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                11 / 11 Locales Active in Router
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                    <th className="py-2 pr-3">Language</th>
                    <th className="py-2 px-2">URL Pattern</th>
                    <th className="py-2 px-2 text-right">Products</th>
                    <th className="py-2 px-2 text-right">In Stock</th>
                    <th className="py-2 px-2 text-right">Images</th>
                    <th className="py-2 px-2 text-right">Merchant Ready</th>
                    <th className="py-2 pl-2 text-right">Isolation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.multilingualOperations.map((lang) => (
                    <tr key={lang.code} className="hover:bg-slate-50">
                      <td className="py-2 pr-3 font-semibold text-slate-900">
                        {lang.nativeLabel}{' '}
                        <span className="font-mono text-[10px] uppercase text-slate-500">
                          ({lang.code})
                        </span>
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-600">
                        {lang.urlPrefix}
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-slate-900">
                        {lang.productCount.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-700">{lang.inStockCount}</td>
                      <td className="py-2 px-2 text-right text-slate-700">
                        {lang.imageCoveragePercent}%
                      </td>
                      <td className="py-2 px-2 text-right text-slate-700">
                        {lang.merchantReadyCount}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            lang.isolationStatus === 'isolated'
                              ? 'bg-emerald-50 text-emerald-700'
                              : lang.isolationStatus === 'attention'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {lang.isolationStatus === 'attention'
                            ? `${lang.contaminationFlags} flags`
                            : lang.isolationStatus.replace(/_/g, ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 11-Criterion Product Quality Enforcement Strip */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-teal-600" />
                  11-Point Product Quality Enforcement
                </h3>
                <p className="text-xs text-slate-500">
                  Every product is audited against Images, Price, Brand, Category, Language, Short
                  &amp; Long Description, Specifications, Warranty, Highlights, and Dropdown
                  Sections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('review_centre')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Open Review Queue ({report.qualityEnforcement.reviewQueueCount})
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {report.qualityEnforcement.criteriaPassCounts.map((c) => {
                const pct =
                  report.qualityEnforcement.totalAudited > 0
                    ? Math.round((c.passed / report.qualityEnforcement.totalAudited) * 100)
                    : 0;
                return (
                  <div
                    key={c.criterion}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span className="truncate">{c.criterion}</span>
                      <span>{pct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          pct >= 80 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(3, pct)}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {c.passed} pass · {c.failed} flagged
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          VIEW 2: AI OPERATIONS TEAM (ALL 9 SPECIALIZED ROLES)
      ===================================================================== */}
      {activeView === 'ai_ops_team' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-xs text-sky-900 flex items-start gap-2.5">
            <Bot className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <strong>9-Role AI Operations Team:</strong> Each specialist continuously audits live
              Firestore data, maintains structured task queues, enforces escalation rules, and
              stages approval-gated changes with immutable Before/After rollback snapshots.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {report.aiOperationsTeam.map((role) => (
              <section
                key={role.roleId}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{role.roleTitle}</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {role.mandate}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                        role.status === 'optimal'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : role.status === 'escalation_required'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {role.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Role Metrics */}
                  <div className="grid grid-cols-3 gap-2">
                    {role.metrics.map((m) => (
                      <div
                        key={m.label}
                        className="rounded-lg bg-slate-50 border border-slate-200 px-2 py-1.5"
                      >
                        <div className="text-[9px] uppercase font-semibold text-slate-500 truncate">
                          {m.label}
                        </div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5">{m.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Role Tasks */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Active Tasks
                    </div>
                    {role.tasks.map((t) => (
                      <div
                        key={t.title}
                        className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="text-slate-700 truncate">{t.title}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badgeTone(
                            t.priority
                          )}`}
                        >
                          {t.count}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Report & Escalation Rules */}
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    <strong className="text-slate-800">Report:</strong> {role.executiveReport}
                  </p>
                  <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 p-2.5 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-amber-900">
                      Escalation Rules
                    </div>
                    {role.escalationRules.map((rule, idx) => (
                      <div key={idx} className="text-[11px] text-amber-900 leading-snug">
                        • {rule}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleStageRoleProposal(role)}
                  className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                >
                  {role.approvalWorkflowAction.label}
                </button>
              </section>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 3: ADMIN REVIEW CENTRE (ALL 10 QUEUES)
      ===================================================================== */}
      {activeView === 'review_centre' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {REVIEW_QUEUE_META.map((q) => {
              const count = (report.reviewCentre[q.key] || []).length;
              const isSelected = activeReviewQueue === q.key;
              return (
                <button
                  key={q.key}
                  type="button"
                  onClick={() => setActiveReviewQueue(q.key)}
                  className={`text-left rounded-xl p-3 border transition-colors ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-semibold leading-tight">{q.label}</div>
                  <div
                    className={`text-lg font-bold mt-1 ${
                      isSelected ? 'text-teal-300' : count > 0 ? 'text-slate-900' : 'text-emerald-600'
                    }`}
                  >
                    {count}
                  </div>
                </button>
              );
            })}
          </div>

          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {REVIEW_QUEUE_META.find((q) => q.key === activeReviewQueue)?.label} (
                {activeQueueItems.length})
              </h3>
              {activeReviewQueue === 'missing_images' && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('image_audit')}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Open Image Recovery Engine
                </button>
              )}
              {activeReviewQueue === 'missing_descriptions' && (
                <button
                  type="button"
                  onClick={() => onSwitchTab('description_centre')}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Open Description Centre
                </button>
              )}
            </div>

            {activeQueueItems.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Zero open issues in this review queue.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {activeQueueItems.map((item) => {
                  const matchedProd =
                    item.entityType === 'product' ? productById.get(item.entityId) : undefined;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/50"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${badgeTone(
                              item.severity
                            )}`}
                          >
                            {item.severity}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.label}
                          </span>
                          {item.sku && (
                            <span className="text-[11px] font-mono text-slate-500">
                              SKU: {item.sku}
                            </span>
                          )}
                          {item.language && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                              {item.language}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-700">{item.detail}</div>
                        <div className="text-[11px] text-slate-500">{item.recommendedAction}</div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {matchedProd && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(matchedProd)}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-800"
                          >
                            Edit Product
                          </button>
                        )}
                        {item.approvalCategory && (
                          <button
                            type="button"
                            onClick={() => {
                              stageGovernanceProposalForApproval({
                                id: item.id,
                                title: `Review Fix: ${item.label}`,
                                summary: `${item.detail} — ${item.recommendedAction}`,
                                aiProcess: 'Admin Review Centre',
                                changeCategory: item.approvalCategory!,
                                targetType:
                                  item.entityType === 'category'
                                    ? 'category'
                                    : item.entityType === 'brand'
                                      ? 'brand'
                                      : 'product',
                                targetCollection:
                                  item.entityType === 'category'
                                    ? 'categories'
                                    : item.entityType === 'brand'
                                      ? 'brands'
                                      : activeProductsCollection,
                                targetId: item.entityId,
                                targetName: item.label,
                                language: item.language || 'en',
                                beforeState: item.proposedBeforeState || {},
                                afterState: item.proposedAfterState || { reviewed: true },
                              });
                              setRefreshNonce((n) => n + 1);
                              onNotice(`Staged governed fix for "${item.label}".`);
                            }}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                          >
                            Stage Fix
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          VIEW 4: AUTONOMOUS EXPANSION (PRODUCTS, CATEGORIES, BRANDS, LINKS)
      ===================================================================== */}
      {activeView === 'autonomous_expansion' && (
        <div className="space-y-5">
          {/* Autonomous Product Expansion */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                Autonomous Product Expansion Pipeline ({report.productExpansionQueue.length} SKUs)
              </h3>
              <p className="text-xs text-slate-500">
                Continuously classifies incoming Firestore products, validates images, pricing,
                descriptions, specs, and languages, and stages ready items for publication.
              </p>
            </div>

            {report.productExpansionQueue.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800">
                All live products are classified and validated.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {report.productExpansionQueue.slice(0, 25).map((item) => {
                  const prod = productById.get(item.productId);
                  return (
                    <div
                      key={item.productId}
                      className="rounded-xl border border-slate-200 p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.productName}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">{item.sku}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              item.publishRecommendation === 'ready_to_publish'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {item.readinessPercent}% ·{' '}
                            {item.publishRecommendation.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Category: <strong>{item.currentCategory}</strong> -&gt;{' '}
                          <strong className="text-blue-700">{item.suggestedCategory}</strong> ·
                          Brand: <strong>{item.detectedBrand}</strong> · Lang:{' '}
                          <strong className="uppercase">{item.detectedLanguage}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {prod && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(prod)}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-800"
                          >
                            Inspect
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStageProductExpansion(item)}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                        >
                          Stage Approval
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Autonomous Category Expansion */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <FolderTree className="w-4 h-4 text-teal-600" />
                Autonomous Category, Navigation &amp; Filter Expansion (
                {report.categoryExpansionProposals.length})
              </h3>
              <p className="text-xs text-slate-500">
                Identifies demand-backed category, subcategory, collection, and filter gaps.
                Approval required before structural changes; existing categories are never deleted.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.categoryExpansionProposals.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{cat.suggestedName}</span>
                    <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold uppercase">
                      {cat.proposalKind.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{cat.rationale}</p>
                  <div className="flex flex-wrap gap-1">
                    {cat.recommendedFilters.map((f) => (
                      <span
                        key={f}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
                      >
                        Filter: {f}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStageCategoryExpansion(cat)}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                  >
                    Stage Category Approval
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Autonomous Brand Management */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Tag className="w-4 h-4 text-blue-600" />
                Autonomous Brand Pages, Directories, FAQs &amp; Filters (
                {report.brandBlueprints.length} Live Brands)
              </h3>
              <p className="text-xs text-slate-500">
                Automatically assembles Brand Pages, Brand SEO metadata, factual Brand FAQs, and
                Brand Filters directly from live Firestore product listings.
              </p>
            </div>

            {report.brandBlueprints.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                No explicit brand attributes detected on current products yet. Onboard verified
                brands via Supplier &amp; Brand Onboarding or assign brands in Product Manager.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.brandBlueprints.slice(0, 12).map((bp) => (
                  <div
                    key={bp.brandKey}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{bp.brandName}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            bp.isPublishedInFirestore
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {bp.isPublishedInFirestore ? 'Published' : 'Needs Page'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {bp.liveProductCount} SKUs ({bp.inStockCount} in stock) ·{' '}
                        {bp.languagesPresent.map((l) => l.toUpperCase()).join(', ')}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Filters: {bp.generatedFilters.slice(0, 4).join(', ')}
                      </div>
                      {bp.generatedFaqs[0] && (
                        <div className="rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700">
                          <strong>FAQ:</strong> {bp.generatedFaqs[0].question}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStageBrandBlueprint(bp)}
                      className="min-h-[34px] w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                    >
                      Stage Brand Page &amp; SEO
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 8-Type Product Relationship Engine */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Link2 className="w-4 h-4 text-teal-600" />
                8-Type Product Relationship Engine
              </h3>
              <p className="text-xs text-slate-500">
                Builds Related, Alternative, Replacement, Accessories, Frequently Bought Together,
                Cross-Sells, Upsells, and Bundles strictly from same-language live SKUs.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {report.relationshipEngine.typeCoverage.map((row) => (
                <div
                  key={row.type}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1"
                >
                  <div className="text-[11px] font-semibold text-slate-800">{row.type}</div>
                  <div className="text-base font-bold text-slate-900">{row.coveragePercent}%</div>
                  <div className="text-[10px] text-slate-500">
                    {row.populatedCount} linked · {row.missingCount} open
                  </div>
                </div>
              ))}
            </div>

            {report.relationshipEngine.actionableSuggestions.length > 0 && (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {report.relationshipEngine.actionableSuggestions.slice(0, 12).map((s) => (
                  <div
                    key={s.productId}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {s.productName}{' '}
                        <span className="font-mono font-normal text-slate-500">({s.sku})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Related: {s.relatedProductIds.length} · Alternatives:{' '}
                        {s.alternativeIds.length} · Replacements: {s.replacementPartIds.length} ·
                        Accessories: {s.accessoryIds.length} · Cross/Up: {s.crossSellIds.length}/
                        {s.upsellIds.length}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        stageGovernanceProposalForApproval({
                          id: `rel8_${s.productId}`,
                          title: `Populate 8-Type Product Relationships: ${s.productName}`,
                          summary: `Attaches same-language live SKU links (Related, Alternatives, Replacements, Accessories, Cross-Sells, Upsells) without overwriting existing fields.`,
                          aiProcess: 'Product Relationship Engine',
                          changeCategory: 'relationship_discovery',
                          targetType: 'product',
                          targetCollection: activeProductsCollection,
                          targetId: s.productId,
                          targetName: s.productName,
                          language: s.language,
                          beforeState: {},
                          afterState: {
                            relatedProductIds: s.relatedProductIds,
                            alternativeIds: s.alternativeIds,
                            replacementPartIds: s.replacementPartIds,
                            accessoryIds: s.accessoryIds,
                            crossSellIds: s.crossSellIds,
                            upsellIds: s.upsellIds,
                          },
                        });
                        setRefreshNonce((n) => n + 1);
                        onNotice(`Staged 8-type relationship links for "${s.productName}".`);
                      }}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0"
                    >
                      Stage Links
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          VIEW 5: AUTONOMOUS CONTENT PLATFORM (100% FACTUAL FIRESTORE DATA)
      ===================================================================== */}
      {activeView === 'content_platform' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
            <BookOpen className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <strong>Zero-Fabrication Content Rule:</strong> Every Buying Guide, Category Guide,
              Brand Education page, Product Comparison, and FAQ Library below is assembled strictly
              from live Firestore product records, verified pricing, and real stock counts.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.contentLibrary.map((piece) => {
              const isOpen = expandedContentId === piece.id;
              return (
                <article
                  key={piece.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-bold uppercase">
                        {piece.contentType.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {piece.sourceSkuCount} live SKU(s) · {piece.language.toUpperCase()}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{piece.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{piece.summary}</p>

                    {isOpen && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5 text-xs">
                        {piece.sections.map((sec, i) => (
                          <div key={i} className="space-y-1">
                            <div className="font-bold text-slate-900">{sec.heading}</div>
                            <p className="text-slate-600">{sec.body}</p>
                            {sec.bullets && sec.bullets.length > 0 && (
                              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                                {sec.bullets.map((b, j) => (
                                  <li key={j}>{b}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                        <div className="text-[10px] font-semibold text-emerald-700 pt-1 border-t border-slate-200">
                          {piece.factualBasisNote}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setExpandedContentId(isOpen ? null : piece.id)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
                    >
                      {isOpen ? 'Hide Preview' : 'Preview Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStageContentPiece(piece)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                    >
                      Stage to CMS Approval
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 6: CUSTOMER INTELLIGENCE, AUTONOMOUS SEO & MERCHANT CENTER
      ===================================================================== */}
      {activeView === 'customer_seo_merchant' && (
        <div className="space-y-5">
          {/* Customer Intelligence Platform */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                Customer Intelligence Platform
              </h3>
              <p className="text-xs text-slate-500">
                Real-time behavioural signals captured across storefront views, searches, wishlists,
                product comparisons, cart activity, orders, returns, and repeat purchases.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Product Views', value: report.customerIntelligence.totalViews },
                { label: 'Searches Logged', value: report.customerIntelligence.totalSearches },
                { label: 'Wishlist Saves', value: report.customerIntelligence.totalWishlistAdds },
                { label: 'Compare Actions', value: report.customerIntelligence.totalCompareActions },
                { label: 'Add-To-Carts', value: report.customerIntelligence.totalAddToCarts },
                { label: 'Live Orders', value: report.customerIntelligence.totalOrders },
                { label: 'Repeat Buyers', value: report.customerIntelligence.repeatCustomersCount },
                { label: 'Returns / Refunds', value: report.customerIntelligence.totalReturns },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="text-[10px] uppercase font-semibold text-slate-500">
                    {stat.label}
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">{stat.value}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-slate-600" />
                  Top Customer Searches
                </div>
                {report.customerIntelligence.topSearches.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Live search terms will populate automatically as shoppers search the storefront.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {report.customerIntelligence.topSearches.slice(0, 6).map((s) => (
                      <div
                        key={s.query}
                        className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg"
                      >
                        <span className="font-medium text-slate-800 truncate">{s.query}</span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {s.count}x ({s.resultCount} hits)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-slate-600" />
                  Category &amp; Brand Interests
                </div>
                {report.customerIntelligence.topCategoryInterests.length === 0 &&
                report.customerIntelligence.topBrandInterests.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Category and brand affinity scores update live on browse, wishlist, and compare
                    events.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {report.customerIntelligence.topCategoryInterests.slice(0, 4).map((c) => (
                      <div
                        key={c.categoryId}
                        className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg"
                      >
                        <span className="text-slate-800 truncate">Cat: {c.label}</span>
                        <span className="font-bold text-slate-700">{c.score}</span>
                      </div>
                    ))}
                    {report.customerIntelligence.topBrandInterests.slice(0, 4).map((b) => (
                      <div
                        key={b.brandName}
                        className="flex items-center justify-between text-xs bg-blue-50/70 px-2.5 py-1.5 rounded-lg"
                      >
                        <span className="text-blue-900 truncate">Brand: {b.brandName}</span>
                        <span className="font-bold text-blue-800">{b.score}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <ShoppingCart className="w-3.5 h-3.5 text-slate-600" />
                  Most Engaged Products
                </div>
                {report.customerIntelligence.topViewedProducts.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Product engagement metrics track views, wishlists, and add-to-cart actions live.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {report.customerIntelligence.topViewedProducts.slice(0, 6).map((p) => (
                      <div
                        key={p.productId}
                        className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg gap-2"
                      >
                        <span className="text-slate-800 truncate">{p.productName}</span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {p.views}v / {p.addToCarts}c / {p.wishlists}w
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Merchant Center Operations (Approval & Correction Reports + 11 Language Feeds) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <Activity className="w-4 h-4 text-teal-600" />
                  Merchant Center Operations ({report.merchantCenter.overallReadinessPercent}%
                  Ready)
                </h3>
                <p className="text-xs text-slate-500">
                  Continuous validation of Products, Images, Prices, Availability, Brands,
                  Descriptions, Categories, and all 11 Language Feeds.
                </p>
              </div>
              <button
                type="button"
                onClick={onDownloadMerchantFeed}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export XML Feed
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
              {report.merchantCenter.languageFeeds.map((lf) => (
                <div
                  key={lf.language}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
                >
                  <div className="font-bold text-slate-900">
                    {lf.label} ({lf.language.toUpperCase()})
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    {lf.approvedCount}/{lf.totalProducts} ready ({lf.readinessPercent}%)
                  </div>
                </div>
              ))}
            </div>

            {report.merchantCenter.correctionReport.length > 0 && (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                <div className="text-xs font-bold text-slate-800">
                  Correction Report ({report.merchantCenter.correctionReport.length} SKUs)
                </div>
                {report.merchantCenter.correctionReport.slice(0, 20).map((mc) => (
                  <div
                    key={mc.productId}
                    className="rounded-xl border border-slate-200 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900">{mc.productName}</span>{' '}
                      <span className="font-mono text-[11px] text-slate-500">({mc.sku})</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {mc.failedChecks.map((fc) => (
                        <span
                          key={fc}
                          className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-semibold"
                        >
                          {fc}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Autonomous SEO Management */}
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Autonomous SEO Correction Queue ({report.seoFindings.length} Issues)
              </h3>
              <p className="text-xs text-slate-500">
                Detects Missing Metadata, Broken Internal Links, SEO Risks, Duplicate Content, and
                Language Issues across Products, Categories, Brands, Guides, and FAQs.
              </p>
            </div>

            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {report.seoFindings.slice(0, 25).map((sf) => (
                <div
                  key={sf.id}
                  className="rounded-xl border border-slate-200 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${badgeTone(
                          sf.severity
                        )}`}
                      >
                        {sf.issueKind.replace(/_/g, ' ')}
                      </span>
                      <span className="font-bold text-slate-900 truncate">{sf.entityLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-600">{sf.detail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      stageGovernanceProposalForApproval({
                        id: sf.id,
                        title: `SEO Fix (${sf.issueKind.replace(/_/g, ' ')}): ${sf.entityLabel}`,
                        summary: `${sf.detail} ${sf.recommendedFix}`,
                        aiProcess: 'AI SEO Manager',
                        changeCategory: 'seo_metadata',
                        targetType:
                          sf.surface === 'category'
                            ? 'category'
                            : sf.surface === 'brand'
                              ? 'brand'
                              : 'product',
                        targetCollection:
                          sf.surface === 'category'
                            ? 'categories'
                            : sf.surface === 'brand'
                              ? 'brands'
                              : activeProductsCollection,
                        targetId: sf.entityId,
                        targetName: sf.entityLabel,
                        beforeState: {},
                        afterState: sf.proposedAfterState || { seoVerified: true },
                      });
                      setRefreshNonce((n) => n + 1);
                      onNotice(`Staged SEO fix for "${sf.entityLabel}" into Approval Queue.`);
                    }}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0"
                  >
                    Stage SEO Fix
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =====================================================================
          VIEW 7: SUPPLIER, BRAND & DISTRIBUTOR ONBOARDING SYSTEM
      ===================================================================== */}
      {activeView === 'partner_onboarding' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Intake Form */}
          <form
            onSubmit={handleCreateOnboardingRecord}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 h-fit"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                Onboard Brand, Supplier or Distributor
              </h3>
              <p className="text-xs text-slate-500">
                Register new marketplace partners with structured document validation and
                approval-gated Firestore creation.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['brand', 'supplier', 'distributor'] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPartnerType(pt)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold capitalize border ${
                    partnerType === pt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {pt}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Organization / Brand Name *</span>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Bosch Industrial Europe"
                  className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="font-semibold text-slate-700">Contact Person</span>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Account Manager"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Contact Email *</span>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="partner@company.com"
                    className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="font-semibold text-slate-700">Country</span>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Est. SKUs</span>
                  <input
                    type="number"
                    min={1}
                    value={estSkus}
                    onChange={(e) => setEstSkus(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Lead Days</span>
                  <input
                    type="number"
                    min={1}
                    value={leadTime}
                    onChange={(e) => setLeadTime(e.target.value)}
                    className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-slate-700">Website / Catalogue URL</span>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Relationship &amp; Compliance Notes</span>
                <textarea
                  rows={2}
                  value={partnerNotes}
                  onChange={(e) => setPartnerNotes(e.target.value)}
                  placeholder="Distribution territory, warranty terms, EDI/CSV feed availability..."
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
            >
              Create Partner Verification Dossier
            </button>
          </form>

          {/* Active Partner Verification & Document Validation Workbench */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Partner Verification &amp; Document Validation ({onboardingRecords.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Existing live Firestore suppliers: {allSuppliers.length} · Published brands:{' '}
                  {allBrands.length}. Verify compliance documents before staging Firestore
                  activation.
                </p>
              </div>
            </div>

            {onboardingRecords.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                No active onboarding dossiers yet. Submit a new Brand, Supplier, or Distributor on
                the left to start verification and document checks.
              </div>
            ) : (
              <div className="space-y-3">
                {onboardingRecords.map((rec) => {
                  const score = computeOnboardingVerificationScore(rec.documents);
                  return (
                    <div
                      key={rec.onboardingId}
                      className="rounded-xl border border-slate-200 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-bold uppercase mr-1.5">
                            {rec.partnerType}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {rec.organizationName}
                          </span>
                          <span className="text-[11px] text-slate-500 ml-1.5">
                            ({rec.country} · ~{rec.estimatedSkuCount} SKUs)
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-800">
                          Docs Verified: {score}%
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600">
                        Contact: {rec.contactName} ({rec.contactEmail}) · Status:{' '}
                        <strong className="uppercase">
                          {rec.verificationStatus.replace(/_/g, ' ')}
                        </strong>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                        {(
                          [
                            ['businessRegistration', 'Business Registration'],
                            ['vatOrTaxCertificate', 'VAT / Tax Certificate'],
                            ['brandAuthorizationLetter', 'Brand Authorization Letter'],
                            ['productComplianceDatasheets', 'Compliance / CE Datasheets'],
                            ['liabilityInsurance', 'Commercial Liability Insurance'],
                          ] as Array<[keyof PartnerDocumentChecklist, string]>
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex items-center gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={rec.documents[key]}
                              onChange={() => handleToggleOnboardingDoc(rec, key)}
                              className="rounded border-slate-300"
                            />
                            <span className="text-slate-700">{label}</span>
                          </label>
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleStagePartnerApproval(rec)}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                        >
                          Stage Approved Firestore Activation
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          VIEW 8: DATA PROTECTION, APPROVAL QUEUE & 1-CLICK ROLLBACK
      ===================================================================== */}
      {activeView === 'data_protection' && (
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
