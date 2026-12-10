import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Megaphone,
  PackageCheck,
  ShieldAlert,
  Sparkles,
  Store,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { AVAILABLE_WEBSITES } from '../../lib/catalogNormalizer';
import { formatCurrency } from '../../lib/catalogUtils';
import {
  loadGrowthMarketplaceState,
  saveGrowthMarketplaceState,
  VENDOR_SUBSCRIPTION_PLANS,
  type GrowthMarketplaceState,
  type MarketplaceCommissionRule,
  type MarketplaceVendor,
  type VendorPayoutRecord,
  type VendorProductModerationStatus,
} from '../../lib/growthMarketplaceStore';
import type { Order, Product } from '../../types/ecommerce';

interface AdminMarketplaceCommandProps {
  allProducts: Product[];
  allOrders: Order[];
  onNotice: (msg: string) => void;
}

type MarketplaceSubTab =
  | 'control_tower'
  | 'seller_approvals'
  | 'product_moderation'
  | 'commissions_payouts'
  | 'tiers_ads'
  | 'disputes_intel';

export function AdminMarketplaceCommand({
  allProducts,
  allOrders,
  onNotice,
}: AdminMarketplaceCommandProps) {
  const { navigate } = useStore();
  const [subTab, setSubTab] = useState<MarketplaceSubTab>('control_tower');
  const [state, setState] = useState<GrowthMarketplaceState>(() => loadGrowthMarketplaceState());

  const updateState = (updater: (prev: GrowthMarketplaceState) => GrowthMarketplaceState) => {
    setState((prev) => {
      const next = updater(prev);
      saveGrowthMarketplaceState(next);
      return next;
    });
  };

  useEffect(() => {
    const sync = () => setState(loadGrowthMarketplaceState());
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, []);

  // Filters & forms
  const [modFilter, setModFilter] = useState<'all' | VendorProductModerationStatus>('all');
  const [rejectNote, setRejectNote] = useState<Record<string, string>>({});
  const [commName, setCommName] = useState('');
  const [commType, setCommType] = useState<MarketplaceCommissionRule['ruleType']>('percentage');
  const [commPct, setCommPct] = useState('12');
  const [commFixed, setCommFixed] = useState('0.50');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiIntel, setAiIntel] = useState<{
    executiveSummary?: string;
    commissionRecommendations?: string[];
    moderationAndRiskAlerts?: string[];
    growthOpportunities?: string[];
  } | null>(null);

  const metrics = useMemo(() => {
    const totalSellers = state.vendors.length;
    const activeSellers = state.vendors.filter((v) => v.status === 'active').length;
    const pendingApps = state.vendors.filter((v) => v.status === 'pending_approval').length;
    const totalRev =
      allOrders
        .filter((o) => o.orderStatus !== 'cancelled')
        .reduce((s, o) => s + (o.grandTotal || 0), 0) +
      state.vendors.reduce((s, v) => s + v.totalRevenueEur, 0);
    const commissionRevenue = state.payouts.reduce((s, p) => s + p.commissionDeductedEur, 0);
    const pendingPayoutTotal = state.vendors.reduce((s, v) => s + v.pendingPayoutEur, 0);
    const openDisputes = state.disputes.filter((d) => d.status !== 'resolved').length;
    const pendingOffers = state.vendorOffers.filter(
      (o) => o.moderationStatus === 'submitted' || o.moderationStatus === 'pending_review'
    ).length;

    return {
      totalSellers,
      activeSellers,
      pendingApps,
      totalRev,
      commissionRevenue,
      vendorOrders: allOrders.length,
      pendingPayoutTotal,
      openDisputes,
      pendingOffers,
    };
  }, [state, allOrders]);

  const handleVendorStatus = (vendor: MarketplaceVendor, status: MarketplaceVendor['status']) => {
    updateState((prev) => ({
      ...prev,
      vendors: prev.vendors.map((v) =>
        v.vendorId === vendor.vendorId
          ? {
              ...v,
              status,
              onboardingCompletedSteps:
                status === 'active'
                  ? Array.from(new Set([...v.onboardingCompletedSteps, 'marketplace_approval']))
                  : v.onboardingCompletedSteps,
            }
          : v
      ),
    }));
    onNotice(`Updated seller "${vendor.businessName}" status to ${status}.`);
  };

  const handleGeneratePayoutBatch = () => {
    const eligible = state.vendors.filter((v) => v.status === 'active');
    if (eligible.length === 0) return;

    const nextPayouts: VendorPayoutRecord[] = eligible.map((v) => {
      const gross = Math.max(v.pendingPayoutEur, 0);
      const commRate = Math.max(
        0,
        v.commissionPercent - VENDOR_SUBSCRIPTION_PLANS[v.subscriptionTier].commissionDiscountPercent
      );
      const commAmt = Number(((gross * commRate) / 100).toFixed(2));
      const net = Math.max(0, Number((gross - commAmt).toFixed(2)));
      return {
        payoutId: `pay_${Date.now()}_${v.vendorId.slice(-4)}`,
        vendorId: v.vendorId,
        vendorName: v.businessName,
        periodLabel: new Date().toISOString().slice(0, 7),
        grossSalesEur: gross,
        commissionDeductedEur: commAmt,
        refundAdjustmentEur: 0,
        chargebackEur: 0,
        netPayoutEur: net,
        scheduleType: v.payoutSchedule,
        status: 'pending',
      };
    });

    updateState((prev) => ({
      ...prev,
      payouts: [...nextPayouts, ...prev.payouts],
    }));
    onNotice(`Generated scheduled payout ledger statements for ${nextPayouts.length} active seller(s).`);
  };

  const handleRunAiMarketplaceIntel = async () => {
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/marketplace-intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metricsSummary: {
            ...metrics,
            catalogSize: allProducts.length,
            vendors: state.vendors.map((v) => ({
              name: v.businessName,
              tier: v.subscriptionTier,
              healthScore: v.healthScore,
              rating: v.storeRating,
              returnRate: v.returnRatePercent,
            })),
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onNotice(data.error || 'AI Marketplace analysis failed.');
        return;
      }
      setAiIntel(data);
      onNotice('AI Marketplace Intelligence & Compliance briefing updated.');
    } catch {
      onNotice('Unable to reach /api/ai/marketplace-intel.');
    } finally {
      setAiLoading(false);
    }
  };

  const subNav: Array<{ id: MarketplaceSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'control_tower', label: 'Marketplace Control Centre', icon: Store },
    { id: 'seller_approvals', label: 'Sellers & 8-Step Onboarding', icon: Users },
    { id: 'product_moderation', label: `Moderation Queue (${metrics.pendingOffers})`, icon: PackageCheck },
    { id: 'commissions_payouts', label: 'Commissions & Payouts', icon: DollarSign },
    { id: 'tiers_ads', label: 'Subscriptions & Vendor Ads', icon: Megaphone },
    { id: 'disputes_intel', label: 'Disputes, Compliance & AI', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-slate-950 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Store className="w-4 h-4" />
            <span>Multi-Vendor Marketplace Ecosystem · Supplies For Sales & Go-Carts.pro</span>
          </div>
          <h2 className="font-display text-xl font-bold">
            Marketplace Operations, Seller Governance & Commission Centre
          </h2>
          <p className="text-xs text-slate-300">
            Onboard verified third-party merchants, moderate multi-seller product offers, settle automated payouts, and enforce SLA compliance.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/sellers')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Public Seller Directory</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/seller')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
          >
            <span>Open Vendor Portal View</span>
          </button>
        </div>
      </section>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {subNav.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                subTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. CONTROL TOWER */}
      {subTab === 'control_tower' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            <Kpi label="Total Sellers" value={String(metrics.totalSellers)} />
            <Kpi label="Active Sellers" value={String(metrics.activeSellers)} tone="teal" />
            <Kpi label="Pending Apps" value={String(metrics.pendingApps)} tone="amber" />
            <Kpi label="Marketplace GMV" value={formatCurrency(metrics.totalRev)} />
            <Kpi label="Commission Rev" value={formatCurrency(metrics.commissionRevenue)} tone="teal" />
            <Kpi label="Vendor Orders" value={String(metrics.vendorOrders)} />
            <Kpi label="Pending Payouts" value={formatCurrency(metrics.pendingPayoutTotal)} />
            <Kpi label="Open Disputes" value={String(metrics.openDisputes)} tone="amber" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Top Verified Sellers & Health Scorecards</h3>
            <div className="divide-y divide-slate-100">
              {state.vendors.map((v) => (
                <div key={v.vendorId} className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span>{v.businessName}</span>
                      <span className="font-mono-tabular text-[10px] uppercase text-blue-700">
                        {v.subscriptionTier} · {v.status}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      Rating: {v.storeRating.toFixed(1)}/5 · Order Accuracy: {v.orderAccuracyPercent}% · Dispatch: {v.avgDispatchHours}h · Compliance: {v.complianceScore}%
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular font-bold text-teal-700">
                      Health {v.healthScore}/100
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/seller/${v.storeSlug}`)}
                      className="px-3 py-1.5 border border-slate-200 rounded-lg font-semibold text-slate-700 hover:text-blue-600"
                    >
                      Storefront
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. SELLERS & 8-STEP ONBOARDING */}
      {subTab === 'seller_approvals' && (
        <div className="space-y-4">
          {state.vendors.map((v) => (
            <div key={v.vendorId} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{v.businessName}</h3>
                    <span
                      className={`text-[11px] font-bold uppercase ${
                        v.status === 'active'
                          ? 'text-teal-700'
                          : v.status === 'pending_approval'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {v.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 font-mono-tabular">
                    Reg: {v.registrationNumber} · Tax: {v.taxNumber} · Contact: {v.contactName} ({v.contactEmail})
                  </div>
                  <div className="text-xs text-slate-500">
                    Onboarding Progress: {v.onboardingCompletedSteps.length}/8 steps verified · Couriers: {v.courierPartners.join(', ') || 'Pending'}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleVendorStatus(v, 'active')}
                    className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-lg"
                  >
                    Approve & Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVendorStatus(v, 'suspended')}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVendorStatus(v, 'rejected')}
                    className="px-3 py-1.5 border border-red-200 text-red-700 font-semibold rounded-lg"
                  >
                    Reject
                  </button>
                </div>
              </div>

              {/* Multi-Website Seller Visibility Controls */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-slate-700">Assigned Marketplace Sites:</span>
                  {AVAILABLE_WEBSITES.map((site) => (
                    <label key={site.websiteId} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={v.websiteAssignments.includes(site.websiteId)}
                        onChange={(e) => {
                          const nextSites = e.target.checked
                            ? Array.from(new Set([...v.websiteAssignments, site.websiteId]))
                            : v.websiteAssignments.filter((id) => id !== site.websiteId);
                          updateState((prev) => ({
                            ...prev,
                            vendors: prev.vendors.map((x) =>
                              x.vendorId === v.vendorId ? { ...x, websiteAssignments: nextSites } : x
                            ),
                          }));
                        }}
                      />
                      <span>{site.name}</span>
                    </label>
                  ))}
                </div>
                <div className="font-mono-tabular text-slate-600">
                  Commission: {v.commissionPercent}% + EUR {v.fixedFeeEur}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. VENDOR PRODUCT & OFFER MODERATION QUEUE */}
      {subTab === 'product_moderation' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Vendor Product & Offer Moderation Queue ({state.vendorOffers.length})
              </h3>
              <p className="text-xs text-slate-500">
                Inspect submitted seller prices, stock levels, and descriptions before live marketplace publishing.
              </p>
            </div>
            <select
              value={modFilter}
              onChange={(e) => setModFilter(e.target.value as typeof modFilter)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            >
              <option value="all">All Moderation States</option>
              <option value="submitted">Submitted</option>
              <option value="pending_review">Pending Review</option>
              <option value="approved">Approved</option>
              <option value="published">Published</option>
              <option value="rejected">Rejected</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {state.vendorOffers.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              No third-party seller offers have been submitted yet. Sellers can submit offers via the Vendor Portal (/seller).
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.vendorOffers
                .filter((o) => modFilter === 'all' || o.moderationStatus === modFilter)
                .map((offer) => (
                  <div key={offer.offerId} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900">
                        {offer.productName} <span className="font-mono-tabular text-slate-500">· SKU {offer.sku}</span>
                      </div>
                      <div className="text-slate-600 font-mono-tabular">
                        Seller: {offer.vendorName} · Price: {formatCurrency(offer.price, offer.currency)} · Stock: {offer.stockQuantity} · Fulfilment: {offer.fulfillmentType}
                      </div>
                      <div className="text-[11px] font-semibold uppercase text-blue-700">
                        Status: {offer.moderationStatus}
                        {offer.rejectionReason ? ` · Note: ${offer.rejectionReason}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        placeholder="Rejection / QA note..."
                        value={rejectNote[offer.offerId] || ''}
                        onChange={(e) =>
                          setRejectNote((prev) => ({ ...prev, [offer.offerId]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateState((prev) => ({
                            ...prev,
                            vendorOffers: prev.vendorOffers.map((x) =>
                              x.offerId === offer.offerId ? { ...x, moderationStatus: 'published' } : x
                            ),
                          }));
                          onNotice(`Published seller offer for ${offer.productName}.`);
                        }}
                        className="px-3 py-1.5 bg-teal-600 text-white font-semibold rounded-lg"
                      >
                        Approve & Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateState((prev) => ({
                            ...prev,
                            vendorOffers: prev.vendorOffers.map((x) =>
                              x.offerId === offer.offerId
                                ? {
                                    ...x,
                                    moderationStatus: 'rejected',
                                    rejectionReason: rejectNote[offer.offerId] || 'Pricing or listing verification failed',
                                  }
                                : x
                            ),
                          }));
                          onNotice(`Rejected offer for ${offer.productName}.`);
                        }}
                        className="px-3 py-1.5 border border-red-200 text-red-700 font-semibold rounded-lg"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* 4. COMMISSIONS & PAYOUTS LEDGER */}
      {subTab === 'commissions_payouts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!commName.trim()) return;
              const rule: MarketplaceCommissionRule = {
                ruleId: `comm_${Date.now()}`,
                name: commName.trim(),
                ruleType: commType,
                percentageRate: Math.max(0, Number(commPct) || 0),
                fixedFeeEur: Math.max(0, Number(commFixed) || 0),
                active: true,
              };
              updateState((prev) => ({ ...prev, commissionRules: [rule, ...prev.commissionRules] }));
              setCommName('');
              onNotice(`Added commission rule "${rule.name}".`);
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">Marketplace Commission Rules ({state.commissionRules.length})</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                required
                placeholder="Rule Name"
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={commType}
                onChange={(e) => setCommType(e.target.value as MarketplaceCommissionRule['ruleType'])}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="percentage">Percentage Fee</option>
                <option value="fixed">Fixed Per-Order Fee</option>
                <option value="category">Category Rate</option>
                <option value="tier_plan">Subscription Plan Rate</option>
                <option value="custom_vendor">Custom Seller Override</option>
              </select>
              <input
                type="number"
                step="0.1"
                placeholder="Commission %"
                value={commPct}
                onChange={(e) => setCommPct(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Fixed Fee EUR"
                value={commFixed}
                onChange={(e) => setCommFixed(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
              Save Commission Rule
            </button>
            <div className="divide-y divide-slate-100">
              {state.commissionRules.map((r) => (
                <div key={r.ruleId} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">{r.name} ({r.ruleType})</span>
                  <span className="font-mono-tabular text-blue-700 font-bold">
                    {r.percentageRate}% + EUR {r.fixedFeeEur.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Seller Payouts & Settlements ({state.payouts.length})</h3>
              <button
                type="button"
                onClick={handleGeneratePayoutBatch}
                className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
              >
                Run Settlement Batch
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {state.payouts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">Run a settlement batch to generate vendor payout statements.</p>
              ) : (
                state.payouts.map((p) => (
                  <div key={p.payoutId} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-900">{p.vendorName}</div>
                      <div className="font-mono-tabular text-slate-500">
                        {p.periodLabel} · Gross {formatCurrency(p.grossSalesEur)} · Comm {formatCurrency(p.commissionDeductedEur)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {formatCurrency(p.netPayoutEur)}
                      </span>
                      {p.status !== 'paid' ? (
                        <button
                          type="button"
                          onClick={() => {
                            updateState((prev) => ({
                              ...prev,
                              payouts: prev.payouts.map((x) =>
                                x.payoutId === p.payoutId
                                  ? { ...x, status: 'paid', paidAt: new Date().toISOString() }
                                  : x
                              ),
                            }));
                            onNotice(`Marked payout ${p.payoutId} as PAID.`);
                          }}
                          className="px-2.5 py-1 bg-teal-600 text-white rounded font-semibold"
                        >
                          Release Payout
                        </button>
                      ) : (
                        <span className="text-teal-700 font-bold uppercase">PAID</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. SELLER SUBSCRIPTION TIERS & SPONSORED ADS */}
      {subTab === 'tiers_ads' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(Object.entries(VENDOR_SUBSCRIPTION_PLANS) as Array<
              [keyof typeof VENDOR_SUBSCRIPTION_PLANS, (typeof VENDOR_SUBSCRIPTION_PLANS)['basic']]
            >).map(([key, plan]) => (
              <div key={key} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{plan.label}</span>
                  <Award className="w-4 h-4 text-blue-600" />
                </div>
                <div className="text-2xl font-bold font-mono-tabular text-slate-900">
                  EUR {plan.monthlyFeeEur}/mo
                </div>
                <ul className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                  <li>· Product Limit: {plan.productLimit}</li>
                  <li>· Monthly Ad Credits: EUR {plan.adCreditsEur}</li>
                  <li>· Commission Rebate: -{plan.commissionDiscountPercent}%</li>
                  <li>· Priority Support: {plan.prioritySupport ? 'Included' : 'Standard'}</li>
                </ul>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Sponsored Vendor Placements ({state.vendorOffers.filter((o) => o.sponsoredPlacement && o.sponsoredPlacement !== 'none').length})
            </h3>
            <p className="text-xs text-slate-500">
              Approve or toggle sponsored search/homepage visibility boosts funded by seller ad budgets.
            </p>
            <div className="divide-y divide-slate-100 text-xs">
              {state.vendorOffers.length === 0 ? (
                <p className="text-slate-500 py-3">Vendor sponsored offers will appear here once submitted by sellers.</p>
              ) : (
                state.vendorOffers.map((o) => (
                  <div key={o.offerId} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900">{o.productName}</span> · {o.vendorName}
                    </div>
                    <select
                      value={o.sponsoredPlacement || 'none'}
                      onChange={(e) => {
                        const val = e.target.value as NonNullable<typeof o.sponsoredPlacement>;
                        updateState((prev) => ({
                          ...prev,
                          vendorOffers: prev.vendorOffers.map((x) =>
                            x.offerId === o.offerId ? { ...x, sponsoredPlacement: val } : x
                          ),
                        }));
                      }}
                      className="px-2.5 py-1 border border-slate-200 rounded bg-white"
                    >
                      <option value="none">Organic Placement</option>
                      <option value="sponsored">Sponsored Search Boost</option>
                      <option value="featured">Featured Product</option>
                      <option value="homepage">Homepage Promotion</option>
                      <option value="category">Category Spotlight</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. DISPUTES, COMPLIANCE & AI INTELLIGENCE */}
      {subTab === 'disputes_intel' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Dispute Resolution & SLA Compliance ({state.disputes.length})</span>
            </h3>
            {state.disputes.length === 0 ? (
              <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl flex items-center gap-2 text-xs text-teal-900">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Zero active seller disputes or chargebacks open.</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {state.disputes.map((d) => (
                  <div key={d.disputeId} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900">
                        Order #{d.orderNumber} · {d.vendorName}
                      </div>
                      <div className="text-slate-600">{d.summary}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          disputes: prev.disputes.map((x) =>
                            x.disputeId === d.disputeId ? { ...x, status: 'resolved' } : x
                          ),
                        }))
                      }
                      className="px-3 py-1 bg-slate-900 text-white rounded font-semibold"
                    >
                      {d.status === 'resolved' ? 'Resolved' : 'Resolve'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>AI Marketplace Risk & Yield Advisor</span>
              </h3>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleRunAiMarketplaceIntel}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                {aiLoading ? 'Analyzing...' : 'Run Live Marketplace Audit'}
              </button>
            </div>

            {aiIntel ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                <p className="font-medium text-slate-800">{aiIntel.executiveSummary}</p>
                {aiIntel.commissionRecommendations && aiIntel.commissionRecommendations.length > 0 && (
                  <div>
                    <div className="font-bold text-slate-900 mb-1">Commission Optimizations</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                      {aiIntel.commissionRecommendations.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiIntel.moderationAndRiskAlerts && aiIntel.moderationAndRiskAlerts.length > 0 && (
                  <div>
                    <div className="font-bold text-amber-800 mb-1">Compliance & Moderation Signals</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                      {aiIntel.moderationAndRiskAlerts.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click <strong>Run Live Marketplace Audit</strong> to analyze live seller SLA metrics, catalog density, and commission structure.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'teal' | 'amber' }) {
  const cls =
    tone === 'teal' ? 'text-teal-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900';
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className={`text-lg font-bold font-mono-tabular truncate ${cls}`}>{value}</div>
      <div className="text-[11px] text-slate-500 mt-1">{label}</div>
    </div>
  );
}
