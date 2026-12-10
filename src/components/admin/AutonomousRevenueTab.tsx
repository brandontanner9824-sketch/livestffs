import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Compass,
  Crown,
  Database,
  Download,
  Layers,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatCurrency } from '../../lib/catalogUtils';
import {
  AI_MANAGEMENT_RESTRICTIONS,
  loadRevenueTelemetry,
  runAutonomousRevenueIntelligence,
  type AbandonedCartRecoveryAction,
  type AutonomousDiscoveryPlan,
  type PromotionalRecommendation,
} from '../../lib/revenueIntelligenceEngine';
import {
  runFirestoreSchemaDiscovery,
  type FirestoreSchemaDiscoveryReport,
} from '../../lib/firestoreSchemaDiscovery';
import {
  executeApprovedDatabaseChange,
  executeBatchRelationshipChangesWithRollback,
  loadDatabaseChangeLedger,
  loadGovernedProposals,
  upsertGovernedProposal,
  type GovernedChangeProposal,
} from '../../lib/productionDataProtection';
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

interface AutonomousRevenueTabProps {
  isAdmin: boolean;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allBanners: Banner[];
  allOrders: Order[];
  allInventory: InventoryRecord[];
  allReviews: Review[];
  allSuppliers: Supplier[];
  onEditProduct: (product: Product) => void;
  onSwitchTab: (tab: string) => void;
  onNotice: (msg: string) => void;
}

type RevenueSubView =
  | 'command_centre'
  | 'product_scoring'
  | 'revenue_recovery'
  | 'margin_optimization'
  | 'search_engine'
  | 'category_profit'
  | 'discovery_engine'
  | 'customer_clv'
  | 'promotions_expansion'
  | 'schema_discovery'
  | 'data_protection';

export function AutonomousRevenueTab({
  isAdmin,
  allProducts,
  allCategories,
  allBrands,
  allBanners,
  allOrders,
  allInventory,
  allReviews,
  allSuppliers,
  onEditProduct,
  onSwitchTab,
  onNotice,
}: AutonomousRevenueTabProps) {
  const {
    user,
    activeDb,
    activeProductsCollection,
    activeDatabaseId,
    lastSyncedAt,
    syncEventCount,
    forceResyncFirestore,
  } = useStore();
  const [subView, setSubView] = useState<RevenueSubView>('command_centre');
  const [telemetryRev, setTelemetryRev] = useState(0);
  const [scoreFilter, setScoreFilter] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [marginFilter, setMarginFilter] = useState<string>('all');
  const [busyAction, setBusyAction] = useState(false);
  const [forcingSync, setForcingSync] = useState(false);
  const [approvedPromoIds, setApprovedPromoIds] = useState<string[]>([]);
  const [schemaReport, setSchemaReport] = useState<FirestoreSchemaDiscoveryReport | null>(null);
  const [scanningSchema, setScanningSchema] = useState(false);

  const report = useMemo(() => {
    void telemetryRev;
    return runAutonomousRevenueIntelligence({
      products: allProducts,
      categories: allCategories,
      brands: allBrands,
      banners: allBanners,
      orders: allOrders,
      inventory: allInventory,
      reviews: allReviews,
      suppliers: allSuppliers,
      telemetry: loadRevenueTelemetry(),
    });
  }, [
    allProducts,
    allCategories,
    allBrands,
    allBanners,
    allOrders,
    allInventory,
    allReviews,
    allSuppliers,
    telemetryRev,
  ]);

  const governanceCounts = useMemo(() => {
    void telemetryRev;
    const pending = loadGovernedProposals().filter((p) => p.status === 'pending_approval').length;
    const reversible = loadDatabaseChangeLedger().filter(
      (l) => l.reversible && l.action === 'approved_executed'
    ).length;
    return { pending, reversible };
  }, [telemetryRev]);

  const filteredProductScores = useMemo(() => {
    const q = scoreFilter.trim().toLowerCase();
    return report.productScores.filter((item) => {
      if (tierFilter !== 'all' && item.priorityTier !== tierFilter) return false;
      if (!q) return true;
      return (
        item.productName.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.productId.toLowerCase().includes(q)
      );
    });
  }, [report.productScores, scoreFilter, tierFilter]);

  const filteredMarginOptimizations = useMemo(() => {
    if (marginFilter === 'all') return report.marginOptimizations;
    return report.marginOptimizations.filter((m) => m.marginStatus === marginFilter);
  }, [report.marginOptimizations, marginFilter]);

  const marginSummary = useMemo(() => {
    const neg = report.marginOptimizations.filter((m) => m.marginStatus === 'negative_margin').length;
    const thin = report.marginOptimizations.filter((m) => m.marginStatus === 'thin_margin').length;
    const healthy = report.marginOptimizations.filter((m) => m.marginStatus === 'healthy').length;
    const uncosted = report.marginOptimizations.filter((m) => m.marginStatus === 'uncosted').length;
    const totalProtection = report.marginOptimizations.reduce(
      (s, m) => s + m.estimatedProfitProtectionEur,
      0
    );
    return { neg, thin, healthy, uncosted, totalProtection };
  }, [report.marginOptimizations]);

  const handleCommitDiscoveryGraph = async (plans: AutonomousDiscoveryPlan[]) => {
    if (!isAdmin || !user) {
      onNotice('Verified Administrator approval is required to commit discovery links to Firestore.');
      return;
    }
    const actionable = plans.filter((p) => p.newLinksCount > 0).slice(0, 120);
    if (actionable.length === 0) {
      onNotice('All top-priority products already have complete discovery links in Firestore.');
      return;
    }
    const productMap = new Map(allProducts.map((p) => [p.productId, p]));
    const batchItems = actionable
      .map((plan) => {
        const prod = productMap.get(plan.productId);
        if (!prod) return null;
        return {
          product: prod,
          afterState: {
            relatedProductIds: plan.relatedProductIds,
            upsellIds: plan.upsellIds,
            crossSellIds: plan.crossSellIds,
            accessoryIds: plan.accessoryIds,
            alternativeIds: plan.alternativeIds,
          },
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    setBusyAction(true);
    try {
      await executeBatchRelationshipChangesWithRollback({
        activeDb,
        productsCollection: activeProductsCollection,
        items: batchItems,
        actorUid: user.uid,
        actorEmail: user.email || 'admin@supplies-for-sales.com',
      });
      setTelemetryRev((n) => n + 1);
      onNotice(
        `Committed non-destructive discovery links to ${batchItems.length} live Firestore product(s). Every change is logged with Before/After snapshots for 1-click Rollback.`
      );
    } catch (err) {
      onNotice(
        err instanceof Error
          ? `Discovery graph sync error: ${err.message}`
          : 'Failed committing product discovery graph.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleApprovePromoCampaign = async (promo: PromotionalRecommendation) => {
    if (!isAdmin || !user) {
      onNotice('Verified Administrator approval is mandatory before creating any promotional voucher.');
      return;
    }
    setBusyAction(true);
    try {
      const couponId = `coupon_${promo.suggestedCouponCode.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
      const proposal: GovernedChangeProposal = {
        proposalId: `prop_promo_${couponId}_${Date.now().toString(36)}`,
        changeCategory: 'margin_promotion',
        targetCollection: 'coupons',
        targetType: 'coupon',
        targetId: couponId,
        targetName: `Coupon ${promo.suggestedCouponCode} (${promo.suggestedDiscountPercent}% off)`,
        language: 'en',
        aiProcess: 'AI Promotional & Margin Intelligence Engine',
        impactLevel: 'high',
        title: promo.title,
        summary: `${promo.rationale} · ${promo.marginSafetyNote}`,
        beforeState: {},
        afterState: {
          code: promo.suggestedCouponCode,
          discountType: 'percentage',
          discountValue: promo.suggestedDiscountPercent,
          minimumSpend: promo.campaignType === 'high_demand_opportunity' ? 150 : 75,
          usageLimit: 500,
          status: 'active',
        },
        migrationPlan: [
          `1. Create governed voucher "${promo.suggestedCouponCode}" (${promo.suggestedDiscountPercent}% off) in coupons/${couponId}.`,
          '2. Leave all existing product prices, descriptions, images & categories completely untouched.',
        ],
        rollbackPlan: [
          `1. Remove or deactivate coupons/${couponId} via 1-click Rollback in the Change Ledger.`,
        ],
        safetyChecks: {
          preservesExistingFields: true,
          noImageDestruction: true,
          preservesLanguageIsolation: true,
          urlRedirectPrepared: true,
          seoProtected: true,
        },
        status: 'pending_approval',
        createdAt: new Date().toISOString(),
      };
      upsertGovernedProposal(proposal);
      await executeApprovedDatabaseChange({
        activeDb,
        productsCollection: activeProductsCollection,
        proposal,
        actorUid: user.uid,
        actorEmail: user.email || 'admin@supplies-for-sales.com',
      });
      setApprovedPromoIds((prev) => Array.from(new Set([...prev, promo.id])));
      setTelemetryRev((n) => n + 1);
      onNotice(
        `Admin-approved voucher "${promo.suggestedCouponCode}" (${promo.suggestedDiscountPercent}% off) created safely in Firestore with 1-click Rollback. Base catalog prices untouched.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed saving approved promotion to Firestore.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleQueueCartRecoveryVoucher = (action: AbandonedCartRecoveryAction) => {
    const couponId = `coupon_${action.suggestedVoucherCode.toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
    const proposal: GovernedChangeProposal = {
      proposalId: `prop_cart_${action.id}`,
      changeCategory: 'margin_promotion',
      targetCollection: 'coupons',
      targetType: 'coupon',
      targetId: couponId,
      targetName: `Abandoned Cart Recovery Voucher ${action.suggestedVoucherCode}`,
      language: action.language || 'en',
      aiProcess: 'AI Abandoned Cart Revenue Recovery Engine',
      impactLevel: 'high',
      title: `Cart Recovery Voucher ${action.suggestedVoucherCode} (${action.suggestedIncentivePercent}% off)`,
      summary: `${action.recommendedAction} Recoverable estimate: ${formatCurrency(action.estimatedRecoveryValueEur, 'EUR')}.`,
      beforeState: {},
      afterState: {
        code: action.suggestedVoucherCode,
        discountType: 'percentage',
        discountValue: action.suggestedIncentivePercent,
        minimumSpend: Math.max(50, Math.round(action.cartValueEur * 0.6)),
        usageLimit: 100,
        status: 'active',
      },
      migrationPlan: [
        `1. Stage recovery voucher "${action.suggestedVoucherCode}" in Admin Approval Queue.`,
        '2. On Admin approval, create governed voucher in Firestore coupons collection without modifying product base prices.',
      ],
      rollbackPlan: [
        `1. Revoke coupons/${couponId} via 1-click Rollback in Change Ledger.`,
      ],
      safetyChecks: {
        preservesExistingFields: true,
        noImageDestruction: true,
        preservesLanguageIsolation: true,
        urlRedirectPrepared: true,
        seoProtected: true,
      },
      status: 'pending_approval',
      createdAt: new Date().toISOString(),
    };
    upsertGovernedProposal(proposal);
    setTelemetryRev((n) => n + 1);
    setSubView('data_protection');
    onNotice(
      `Queued Abandoned Cart Recovery voucher "${action.suggestedVoucherCode}" in the Admin Approval Queue with full Migration & Rollback Plan.`
    );
  };

  const handleRunSchemaDiscovery = async () => {
    setScanningSchema(true);
    try {
      const res = await runFirestoreSchemaDiscovery(activeDatabaseId, activeProductsCollection);
      setSchemaReport(res);
      onNotice(
        `Live Schema Map generated: scanned ${res.collections.length} collection(s), ${res.relationships.length} relationship edges, ${res.imageReferences.length} image field(s), and ${res.languageStructures.length} language structure(s) read-only.`
      );
    } catch (err) {
      onNotice(
        err instanceof Error ? `Schema discovery error: ${err.message}` : 'Schema discovery failed.'
      );
    } finally {
      setScanningSchema(false);
    }
  };

  const handleExportSchemaMap = () => {
    if (!schemaReport) return;
    const blob = new Blob([JSON.stringify(schemaReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplies-for-sales-firestore-schema-map-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Executive Commercial Director Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>AI Revenue Command Centre · Production Data Protection Active</span>
          </div>
          <h2 className="text-xl font-bold">
            Autonomous Commercial &amp; Data Protection Control Centre
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Monitors live product revenue scores, conversion rates, abandoned cart recovery actions, and margin optimizations on top of live Firestore data — strictly extending without overwriting existing business assets.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono-tabular text-emerald-300">
            <span>
              ● Real-Time Firestore Sync Active ({syncEventCount} live events)
            </span>
            {lastSyncedAt && (
              <span className="text-slate-400">
                Last Synced: {new Date(lastSyncedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={forcingSync}
            onClick={async () => {
              setForcingSync(true);
              try {
                await forceResyncFirestore();
                setTelemetryRev((n) => n + 1);
                onNotice(
                  'Forced full real-time Firestore & Firebase Storage synchronisation across products, categories, brands, banners, and CMS.'
                );
              } finally {
                setForcingSync(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${forcingSync ? 'animate-spin' : ''}`} />
            <span>{forcingSync ? 'Synchronising...' : 'Force Synchronisation'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubView('schema_discovery');
              void handleRunSchemaDiscovery();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/15"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Schema Discovery First</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('data_protection')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Approvals &amp; Rollback ({governanceCounts.pending})</span>
          </button>
        </div>
      </div>

      {/* Executive Commercial KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Commercial Health Index',
            value: `${report.commercialHealthIndex}/100`,
            sub: `${report.monitors.filter((m) => m.health === 'healthy').length}/14 pillars healthy`,
            tone: report.commercialHealthIndex >= 75 ? 'text-emerald-700' : 'text-amber-700',
          },
          {
            label: 'Live Realized GMV',
            value: formatCurrency(report.totalGmvEur, 'EUR'),
            sub: `AOV ${formatCurrency(report.averageOrderValueEur, 'EUR')} · ${allOrders.length} orders`,
            tone: 'text-slate-900',
          },
          {
            label: 'Storefront Conversion',
            value: `${report.estimatedConversionRatePercent}%`,
            sub: `${report.repeatPurchaseRatePercent}% repeat purchase rate`,
            tone: 'text-blue-700',
          },
          {
            label: 'Autonomous Margin Guard',
            value:
              report.averageGrossMarginPercent !== null
                ? `${report.averageGrossMarginPercent}%`
                : `${marginSummary.uncosted} Uncosted`,
            sub: `${marginSummary.neg + marginSummary.thin} margin alerts · zero auto-price edits`,
            tone: marginSummary.neg > 0 ? 'text-red-700' : 'text-emerald-700',
          },
          {
            label: 'Abandoned Cart Recovery',
            value: formatCurrency(
              report.abandonedCartActions.reduce((s, a) => s + a.estimatedRecoveryValueEur, 0),
              'EUR'
            ),
            sub: `${report.abandonedCartActions.length} live recovery actions`,
            tone: 'text-amber-700',
          },
          {
            label: 'Data Protection & Rollback',
            value: `${governanceCounts.pending} Queued`,
            sub: `${governanceCounts.reversible} reversible snapshot(s)`,
            tone: 'text-emerald-700',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500">{kpi.label}</div>
            <div className={`text-lg font-bold font-mono-tabular ${kpi.tone}`}>{kpi.value}</div>
            <div className="text-[11px] text-slate-500 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {(
          [
            ['command_centre', 'Command Centre (14)', Activity],
            ['product_scoring', `Revenue Scores (${report.productScores.length})`, BarChart3],
            ['revenue_recovery', `Cart & Leakage Recovery (${report.abandonedCartActions.length})`, ShoppingCart],
            ['margin_optimization', `Margin Optimizations (${report.marginOptimizations.length})`, Percent],
            ['search_engine', `Search Revenue (${report.searchInsights.length})`, Search],
            ['category_profit', `Category Profit (${report.categoryRankings.length})`, Layers],
            ['discovery_engine', `Product Discovery (${report.discoveryPlans.length})`, Sparkles],
            ['customer_clv', `Customer CLV (${report.customerModels.length})`, Users],
            ['promotions_expansion', 'Promotions & Expansion', Compass],
            ['schema_discovery', 'Schema Map (Read-Only)', Database],
            ['data_protection', `Protection & Rollback (${governanceCounts.pending})`, ShieldCheck],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubView(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
              subView === id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* VIEW 1: 14 CONTINUOUS MONITORS + AI GOVERNANCE GUARDRAILS */}
      {subView === 'command_centre' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {report.monitors.map((m) => (
              <div
                key={m.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{m.label}</span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      m.health === 'healthy'
                        ? 'bg-emerald-500'
                        : m.health === 'attention'
                        ? 'bg-amber-500'
                        : 'bg-red-600'
                    }`}
                    title={m.health}
                  />
                </div>
                <div>
                  <div className="text-lg font-bold font-mono-tabular text-slate-900">
                    {m.primaryValue}
                  </div>
                  <div className="text-[11px] text-slate-500">{m.secondaryValue}</div>
                </div>
                <div className="text-[11px] text-blue-700 font-medium pt-1.5 border-t border-slate-100">
                  {m.directive}
                </div>
              </div>
            ))}
          </div>

          {/* 11-Language Commercial Distribution */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              11-Language Multilingual Storefront Revenue &amp; Isolated Catalog Matrix
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {report.languageCommercialStats.map((lang) => (
                <div key={lang.language} className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>/{lang.language}/</span>
                    <span className="font-mono-tabular text-blue-700">{lang.coveragePercent}%</span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">{lang.label}</div>
                  <div className="text-[11px] font-mono-tabular text-slate-700">
                    {lang.productCount} SKUs · {formatCurrency(lang.revenueEur, 'EUR')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Strict AI Management Restrictions Governance Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Enforced AI Management Restrictions &amp; Non-Destructive Firestore Safeguards</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-slate-700">
              {AI_MANAGEMENT_RESTRICTIONS.map((rule) => (
                <div key={rule} className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{rule}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: 7-DIMENSION PRODUCT REVENUE & CONVERSION SCORING */}
      {subView === 'product_scoring' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Real-Time Product Revenue, Conversion &amp; Profit Scoring ({filteredProductScores.length} SKUs)
              </h3>
              <p className="text-xs text-slate-500">
                Scores every live Firestore product across Revenue, Conversion, Profit, Traffic, Engagement, Quality, and Marketplace Importance without modifying source data.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Priority Tiers</option>
                <option value="Tier 1 · Revenue Driver">Tier 1 · Revenue Driver</option>
                <option value="Tier 2 · Growth Lever">Tier 2 · Growth Lever</option>
                <option value="Tier 3 · Optimization Target">Tier 3 · Optimization Target</option>
                <option value="Tier 4 · Commercial Audit">Tier 4 · Commercial Audit</option>
              </select>
              <input
                value={scoreFilter}
                onChange={(e) => setScoreFilter(e.target.value)}
                placeholder="Search SKU or product..."
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Product &amp; SKU</th>
                  <th className="py-2.5 px-2 text-right">Importance</th>
                  <th className="py-2.5 px-2 text-right">Rev</th>
                  <th className="py-2.5 px-2 text-right">Conv</th>
                  <th className="py-2.5 px-2 text-right">Profit</th>
                  <th className="py-2.5 px-2 text-right">Traffic</th>
                  <th className="py-2.5 px-2 text-right">Eng</th>
                  <th className="py-2.5 px-2 text-right">Qual</th>
                  <th className="py-2.5 px-3">Commercial Directive</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProductScores.slice(0, 120).map((s) => (
                  <tr key={s.productId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 max-w-[240px]">
                      <div className="font-semibold text-slate-900 truncate">{s.productName}</div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {s.sku} · {s.effectivePrice > 0 ? formatCurrency(s.effectivePrice, 'EUR') : 'No price'} · Stock {s.stockQuantity}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular font-bold text-blue-700">
                      {s.marketplaceImportanceScore}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.revenueScore}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.conversionScore}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.profitScore}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.trafficScore}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.engagementScore}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{s.qualityScore}</td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-700 max-w-[260px]">
                      {s.recommendedAction}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          const target = allProducts.find((p) => p.productId === s.productId);
                          if (target) onEditProduct(target);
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
      )}

      {/* VIEW 3: ABANDONED CART RECOVERY ACTIONS & 7-CHANNEL REVENUE LEAKAGE */}
      {subView === 'revenue_recovery' && (
        <div className="space-y-6">
          {/* Actionable Abandoned Cart & Checkout Recovery Queue */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-blue-600" />
                  <span>Live Abandoned Cart, Checkout Failure &amp; Unpaid Order Recovery Actions</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Stages approval-gated recovery vouchers without altering base catalog prices. Every voucher can be rolled back in 1 click.
                </p>
              </div>
            </div>

            {report.abandonedCartActions.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                No active abandoned carts or unpaid orders detected right now. Live cart telemetry streams here automatically as shoppers add items.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {report.abandonedCartActions.map((act) => (
                  <div
                    key={act.id}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                          {act.source.replace(/_/g, ' ')} · /{act.language}/
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-emerald-700">
                          Est. Recovery +{formatCurrency(act.estimatedRecoveryValueEur, 'EUR')}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900">
                        Cart Value {formatCurrency(act.cartValueEur, 'EUR')} · {act.itemCount} item(s)
                      </div>
                      <p className="text-xs text-slate-600">{act.recommendedAction}</p>
                      {act.skus.length > 0 && (
                        <div className="text-[11px] font-mono-tabular text-slate-500">
                          SKUs: {act.skus.join(', ')}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <span className="text-[11px] font-mono-tabular font-semibold text-slate-700">
                        Voucher: {act.suggestedVoucherCode} ({act.suggestedIncentivePercent}% off)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQueueCartRecoveryVoucher(act)}
                        className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
                      >
                        Queue for Admin Approval
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 7 Leakage Channels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {report.recoveryOpportunities.map((opp) => (
              <div key={opp.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {opp.leakageType.replace(/_/g, ' ')}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{opp.title}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-bold font-mono-tabular text-red-700">
                      {formatCurrency(opp.estimatedRevenueAtRiskEur, 'EUR')}
                    </div>
                    <div className="text-[11px] text-slate-500">{opp.affectedCount} affected</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600">{opp.rootCause}</p>
                <ul className="space-y-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {opp.actionPlan.map((step) => (
                    <li key={step} className="flex items-start gap-2">
                      <ArrowUpRight className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                  {opp.leakageType === 'product_page_exits' && (
                    <button
                      type="button"
                      onClick={() => onSwitchTab('image_audit')}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                    >
                      Open Image Recovery
                    </button>
                  )}
                  {opp.leakageType === 'stock_losses' && (
                    <button
                      type="button"
                      onClick={() => onSwitchTab('inventory')}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
                    >
                      Open Inventory &amp; Replenishment
                    </button>
                  )}
                  {opp.leakageType === 'traffic_losses' && (
                    <button
                      type="button"
                      onClick={() => onSwitchTab('description_centre')}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
                    >
                      Open Description &amp; SEO Centre
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 4: AUTONOMOUS MARGIN OPTIMIZATIONS (STRICTLY APPROVAL-GATED) */}
      {subView === 'margin_optimization' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Critical / Negative Margin</div>
              <div className="text-lg font-bold font-mono-tabular text-red-700">{marginSummary.neg}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Thin Margin (&lt;22%)</div>
              <div className="text-lg font-bold font-mono-tabular text-amber-700">{marginSummary.thin}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Healthy Margin (&gt;=22%)</div>
              <div className="text-lg font-bold font-mono-tabular text-emerald-700">{marginSummary.healthy}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Awaiting Cost Audit</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900">{marginSummary.uncosted}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-[11px] font-semibold text-slate-500">Est. Profit Protection</div>
              <div className="text-lg font-bold font-mono-tabular text-blue-700">
                {formatCurrency(marginSummary.totalProtection, 'EUR')}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Autonomous Margin Optimization &amp; Gross Profit Floor Guard (Zero Automatic Price Overwrites)
                </h3>
                <p className="text-xs text-slate-500">
                  Evaluates live Firestore price, salePrice, and costPrice/supplierCost to compute safe voucher ceilings and flag compressed margins for Admin review.
                </p>
              </div>
              <select
                value={marginFilter}
                onChange={(e) => setMarginFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Margin States ({report.marginOptimizations.length})</option>
                <option value="negative_margin">Critical / Negative Margin ({marginSummary.neg})</option>
                <option value="thin_margin">Thin Margin ({marginSummary.thin})</option>
                <option value="uncosted">Uncosted SKUs ({marginSummary.uncosted})</option>
                <option value="healthy">Healthy Headroom ({marginSummary.healthy})</option>
              </select>
            </div>

            <div className="overflow-x-auto max-h-[520px] border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Product &amp; SKU</th>
                    <th className="py-2.5 px-2 text-right">Effective</th>
                    <th className="py-2.5 px-2 text-right">Cost</th>
                    <th className="py-2.5 px-2 text-right">Gross Margin</th>
                    <th className="py-2.5 px-2 text-right">Max Voucher</th>
                    <th className="py-2.5 px-3">Autonomous Margin Directive</th>
                    <th className="py-2.5 px-3 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMarginOptimizations.slice(0, 120).map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 max-w-[230px]">
                        <div className="font-semibold text-slate-900 truncate">{m.productName}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          {m.sku} · /{m.language}/
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular font-semibold">
                        {formatCurrency(m.effectivePrice, 'EUR')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-slate-600">
                        {m.costPrice !== null ? formatCurrency(m.costPrice, 'EUR') : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular font-bold">
                        <span
                          className={
                            m.marginStatus === 'negative_margin'
                              ? 'text-red-700'
                              : m.marginStatus === 'thin_margin'
                              ? 'text-amber-700'
                              : m.marginStatus === 'healthy'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }
                        >
                          {m.grossMarginPercent !== null ? `${m.grossMarginPercent}%` : 'Uncosted'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular font-semibold text-blue-700">
                        {m.maxSafeVoucherDiscountPercent}%
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-700 max-w-[300px]">
                        {m.recommendation}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const target = allProducts.find((p) => p.productId === m.productId);
                            if (target) onEditProduct(target);
                          }}
                          className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded font-semibold"
                        >
                          Inspect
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

      {/* VIEW 5: AI SEARCH REVENUE ENGINE */}
      {subView === 'search_engine' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              AI Search Revenue Engine (High Demand · Unserved · Failed · Trending · Low Result)
            </h3>
            <p className="text-xs text-slate-500">
              Continuously captures storefront search behavior across all 11 languages to eliminate zero-result searches and boost high-converting SKUs.
            </p>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Search Query</th>
                  <th className="py-2.5 px-3">Classification</th>
                  <th className="py-2.5 px-3 text-right">Searches</th>
                  <th className="py-2.5 px-3 text-right">Results</th>
                  <th className="py-2.5 px-3 text-right">Potential</th>
                  <th className="py-2.5 px-3">Real-Time Revenue Recommendation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.searchInsights.map((s) => (
                  <tr key={`${s.query}_${s.language}`} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      &ldquo;{s.query}&rdquo;{' '}
                      <span className="font-mono-tabular text-[11px] text-slate-500">/{s.language}/</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-semibold uppercase text-[10px] ${
                          s.bucket === 'unserved'
                            ? 'text-red-700'
                            : s.bucket === 'failed'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                        }`}
                      >
                        {s.bucket.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{s.searches}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{s.resultCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-blue-700">
                      {s.conversionPotentialScore}/100
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{s.recommendation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 6: AI CATEGORY PROFIT ENGINE */}
      {subView === 'category_profit' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              AI Category Profit Engine &amp; Priority Rankings ({report.categoryRankings.length} Categories)
            </h3>
            <p className="text-xs text-slate-500">
              Evaluates every category across Performance, Growth, Profitability, Demand, Conversion, Inventory Risk, and Seasonality. Category changes always require Admin approval.
            </p>
          </div>
          <div className="overflow-x-auto max-h-[540px] border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Rank</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">SKUs (In Stock)</th>
                  <th className="py-2.5 px-3 text-right">GMV</th>
                  <th className="py-2.5 px-3 text-right">Avg Margin</th>
                  <th className="py-2.5 px-3 text-right">Demand</th>
                  <th className="py-2.5 px-3 text-right">Inv Risk</th>
                  <th className="py-2.5 px-3">Seasonality</th>
                  <th className="py-2.5 px-3">Priority Directive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.categoryRankings.slice(0, 100).map((c) => (
                  <tr key={c.categoryId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono-tabular font-bold text-slate-900">#{c.rank}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{c.categoryName}</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      {c.productCount} ({c.activeInStockCount})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      {formatCurrency(c.realizedRevenueEur, 'EUR')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      {c.avgMarginPercent !== null ? `${c.avgMarginPercent}%` : 'Uncosted'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">{c.demandScore}/100</td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular">
                      <span className={c.inventoryRiskScore >= 50 ? 'text-red-700 font-bold' : ''}>
                        {c.inventoryRiskScore}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{c.seasonalitySignal}</td>
                    <td className="py-2.5 px-3 font-semibold text-blue-700">{c.strategicDirective}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 7: AI PRODUCT DISCOVERY ENGINE */}
      {subView === 'discovery_engine' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Autonomous Product Discovery Graph (Reversible Additive Links Only)
              </h3>
              <p className="text-xs text-slate-500">
                Computes real SKU-to-SKU commercial links exclusively from existing Firestore products. Committing logs Before/After snapshots so every link update can be rolled back in 1 click.
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction || report.discoveryPlans.every((p) => p.newLinksCount === 0)}
              onClick={() => void handleCommitDiscoveryGraph(report.discoveryPlans)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Commit Governed Links (With Rollback Snapshots)</span>
            </button>
          </div>
          <div className="overflow-x-auto max-h-[520px] border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">Anchor Product</th>
                  <th className="py-2.5 px-2 text-right">Related</th>
                  <th className="py-2.5 px-2 text-right">Upsells</th>
                  <th className="py-2.5 px-2 text-right">Cross-Sell</th>
                  <th className="py-2.5 px-2 text-right">Accessories</th>
                  <th className="py-2.5 px-2 text-right">Alternatives</th>
                  <th className="py-2.5 px-2 text-right">FBT / Bundles</th>
                  <th className="py-2.5 px-3 text-right">Est. AOV Lift</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.discoveryPlans.map((d) => (
                  <tr key={d.productId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 max-w-[260px]">
                      <div className="font-semibold text-slate-900 truncate">{d.productName}</div>
                      <div className="font-mono-tabular text-[11px] text-slate-500">{d.sku}</div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{d.relatedProductIds.length}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{d.upsellIds.length}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{d.crossSellIds.length}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{d.accessoryIds.length}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">{d.alternativeIds.length}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular">
                      {d.frequentlyBoughtTogetherIds.length} / {d.bundleIds.length}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-emerald-700">
                      +{d.expectedAovLiftPercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 8: AI CUSTOMER VALUE MODELLING (CLV) */}
      {subView === 'customer_clv' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {report.segmentSummary.map((seg) => (
              <div key={seg.segment} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{seg.segment}</span>
                </div>
                <div className="text-lg font-bold font-mono-tabular text-blue-700">{seg.count}</div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  CLV {formatCurrency(seg.totalClvEur, 'EUR')}
                </div>
                <div className="text-[11px] text-emerald-700 font-mono-tabular">
                  12m Est {formatCurrency(seg.expectedFutureValueEur, 'EUR')}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Customer Lifetime Value, Retention Probability &amp; Automatic Segmentation
            </h3>
            {report.customerModels.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No completed Firestore orders recorded yet. Customer CLV &amp; retention probabilities populate automatically as live orders arrive.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-[460px] border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Segment</th>
                      <th className="py-2.5 px-3 text-right">CLV</th>
                      <th className="py-2.5 px-3 text-right">12m Future Value</th>
                      <th className="py-2.5 px-3 text-right">Freq / Yr</th>
                      <th className="py-2.5 px-3 text-right">Loyalty</th>
                      <th className="py-2.5 px-3 text-right">Retention</th>
                      <th className="py-2.5 px-3">Commercial Play</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.customerModels.slice(0, 100).map((c) => (
                      <tr key={c.customerId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{c.customerLabel}</div>
                          <div className="text-[11px] text-slate-500">
                            {c.orderCount} order(s) · {c.daysSinceLastOrder}d ago
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-blue-700">{c.segment}</td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular font-bold">
                          {formatCurrency(c.lifetimeValueEur, 'EUR')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular text-emerald-700">
                          {formatCurrency(c.expectedFutureValue12mEur, 'EUR')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          {c.purchaseFrequencyPerYear}x
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">{c.loyaltyScore}/100</td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          {c.retentionProbability}%
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 max-w-[260px]">
                          {c.recommendedCommercialPlay}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 9: PROMOTIONAL INTELLIGENCE (APPROVAL-GATED) & MARKETPLACE EXPANSION */}
      {subView === 'promotions_expansion' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Percent className="w-4 h-4 text-blue-600" />
                <span>AI Promotional Intelligence (Strict Admin Approval Gate — Zero Auto Price Changes)</span>
              </h3>
              <p className="text-xs text-slate-500">
                Approving a recommendation creates a reversible voucher in Firestore without altering base catalog prices.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {report.promotionalRecommendations.map((promo) => {
                const approved = approvedPromoIds.includes(promo.id);
                return (
                  <div
                    key={promo.id}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                          {promo.campaignType.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-emerald-700">
                          +{formatCurrency(promo.estimatedIncrementalRevenueEur, 'EUR')} est.
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{promo.title}</h4>
                      <p className="text-xs text-slate-600">{promo.rationale}</p>
                      <div className="text-[11px] text-slate-700 font-mono-tabular">
                        Target: {promo.targetLabel} · Proposed Voucher: {promo.suggestedCouponCode} ({promo.suggestedDiscountPercent}% off)
                      </div>
                      <div className="text-[11px] text-amber-800">{promo.marginSafetyNote}</div>
                    </div>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={busyAction || approved}
                        onClick={() => void handleApprovePromoCampaign(promo)}
                        className={`px-3.5 py-2 text-xs font-semibold rounded-lg ${
                          approved
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50'
                        }`}
                      >
                        {approved ? 'Approved & Published (Rollback Ready)' : 'Approve & Create Coupon'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* AI Marketplace Expansion Radar */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-600" />
              <span>AI Marketplace Expansion Radar (Categories · Product Types · Suppliers · Brands · Markets)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.expansionOpportunities.map((exp) => (
                <div key={exp.id} className="border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {exp.pillar.replace(/_/g, ' ')} · {exp.impactArea}
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-blue-700">
                      Score {exp.opportunityScore}/100
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">{exp.title}</div>
                  <p className="text-xs text-slate-600">{exp.evidence}</p>
                  <p className="text-xs text-slate-800 font-medium pt-1">{exp.recommendedAction}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 10: PRODUCTION SCHEMA DISCOVERY FIRST (COMPLETE READ-ONLY SCHEMA MAP) */}
      {subView === 'schema_discovery' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Schema Discovery First · Production Firestore Schema Map (100% Read-Only)
              </h3>
              <p className="text-xs text-slate-500">
                Analyses live Firestore collections, documents, field structures, relationships, Firebase image references, language structures, categories, brands, and URLs BEFORE any modification is proposed.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {schemaReport && (
                <button
                  type="button"
                  onClick={handleExportSchemaMap}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Schema Map JSON</span>
                </button>
              )}
              <button
                type="button"
                disabled={scanningSchema}
                onClick={() => void handleRunSchemaDiscovery()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanningSchema ? 'animate-spin' : ''}`} />
                <span>{scanningSchema ? 'Scanning Live Production DB...' : 'Generate Live Schema Map'}</span>
              </button>
            </div>
          </div>

          {!schemaReport ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Click &ldquo;Generate Live Schema Map&rdquo; to inspect all live Firestore collections, relationships, image fields, language structures, categories, brands, and URL slugs read-only.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Top Topology Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">Active Project / DB</div>
                  <div className="font-mono-tabular font-bold text-slate-900 truncate">
                    {schemaReport.projectId} · {schemaReport.databaseId}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">Products Collection</div>
                  <div className="font-mono-tabular font-bold text-slate-900">
                    {schemaReport.recommendedProductsCollection} ({schemaReport.totalSampledProducts} sampled)
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">Categories / Depth</div>
                  <div className="font-mono-tabular font-bold text-slate-900">
                    {schemaReport.categoryHierarchySummary.sampledCount} sampled · Depth L{schemaReport.categoryHierarchySummary.maxDepth}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">Brands / URLs Preserved</div>
                  <div className="font-mono-tabular font-bold text-slate-900">
                    {schemaReport.brandStructureSummary.sampledCount} brands · {schemaReport.urlPreservationSummary.productSlugsDetected} slugs
                  </div>
                </div>
              </div>

              {/* Discovered Collections Matrix */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  1. Live Firestore Collections Inventory ({schemaReport.collections.length})
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-3">Collection</th>
                        <th className="py-2 px-3">Role</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Sampled</th>
                        <th className="py-2 px-3">Detected Keys</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schemaReport.collections.map((c) => (
                        <tr key={`${c.role}_${c.collectionName}`}>
                          <td className="py-2 px-3 font-mono-tabular font-bold text-slate-900">
                            {c.collectionName}
                          </td>
                          <td className="py-2 px-3 uppercase text-[10px] font-semibold text-slate-600">
                            {c.role}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                c.accessStatus === 'ok'
                                  ? 'text-emerald-700'
                                  : c.accessStatus === 'empty'
                                  ? 'text-slate-500'
                                  : 'text-amber-700'
                              }`}
                            >
                              {c.accessStatus}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tabular">{c.sampleDocCount}</td>
                          <td className="py-2 px-3 text-[11px] font-mono-tabular text-slate-600 max-w-[420px] truncate">
                            {c.discoveredKeys.slice(0, 12).join(', ') || '—'}
                            {c.discoveredKeys.length > 12 ? ` (+${c.discoveredKeys.length - 12} more)` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Relationships, Image References & Language Isolation */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">2. Existing Relationships Map</h4>
                  <div className="space-y-1.5 text-[11px]">
                    {schemaReport.relationships.map((rel) => (
                      <div key={rel.field} className="p-2 bg-slate-50 border border-slate-100 rounded-lg">
                        <div className="font-mono-tabular font-bold text-slate-900">
                          {rel.field} → {rel.toCollection} ({rel.populatedCount}/{rel.sampleTotal})
                        </div>
                        <div className="text-slate-600">{rel.protectionRule}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">3. Protected Image References</h4>
                  <div className="space-y-1.5 text-[11px]">
                    {schemaReport.imageReferences.length === 0 ? (
                      <div className="text-amber-700">No image fields detected in sampled docs.</div>
                    ) : (
                      schemaReport.imageReferences.map((img) => (
                        <div key={img.field} className="p-2 bg-slate-50 border border-slate-100 rounded-lg">
                          <div className="font-mono-tabular font-bold text-slate-900">
                            {img.field} ({img.sampleCount} docs)
                          </div>
                          <div className="text-slate-600">
                            Buckets: {img.storageBucketsDetected.join(', ') || 'Relative / Storage SDK'} ·{' '}
                            {img.hasDownloadTokens ? 'Download tokens preserved' : 'Direct path'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">4. Isolated Language Structures</h4>
                  <div className="space-y-1.5 text-[11px]">
                    {schemaReport.languageStructures.map((l) => (
                      <div key={l.code} className="p-2 bg-slate-50 border border-slate-100 rounded-lg flex items-center justify-between">
                        <div>
                          <span className="font-mono-tabular font-bold text-slate-900">/{l.code}/</span>
                          <span className="text-slate-600 ml-2">
                            {l.documentCount} docs · {l.translationMapCount} maps
                          </span>
                        </div>
                        <span className="text-emerald-700 font-semibold">Isolated</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Field Category Mappings */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  5. Auto-Detected Product Field Structures (Zero Assumed Names)
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {schemaReport.productFieldMappings.map((group) => (
                    <div key={group.category} className="border border-slate-200 rounded-xl p-4 space-y-2">
                      <div className="text-xs font-bold text-slate-900">{group.label}</div>
                      {group.detectedFields.length === 0 ? (
                        <div className="text-[11px] text-amber-700 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>No fields detected in sampled live documents</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {group.detectedFields.map((f) => (
                            <span
                              key={f.field}
                              className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono-tabular text-[11px] text-slate-800"
                            >
                              {f.field} ({f.sampleType} · {f.coverageCount}/{schemaReport.totalSampledProducts})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 11: PRODUCTION DATA PROTECTION, APPROVAL QUEUE & 1-CLICK ROLLBACK */}
      {subView === 'data_protection' && (
        <DataProtectionGovernanceView
          isAdmin={isAdmin}
          allProducts={allProducts}
          allCategories={allCategories}
          onNotice={onNotice}
          onRefreshTrigger={() => setTelemetryRev((n) => n + 1)}
        />
      )}
    </div>
  );
}
