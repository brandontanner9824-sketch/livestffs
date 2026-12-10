import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  ExternalLink,
  PackagePlus,
  ShieldCheck,
  Star,
  Store,
  Truck,
  Upload,
} from 'lucide-react';
import { uploadToStorage } from '../firebase';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { updateSeoMeta } from '../lib/analytics';
import { formatCurrency, slugify } from '../lib/catalogUtils';
import { isApprovedFirebaseImageUrl, sanitizeProductText } from '../lib/contentSanitizer';
import { buildLocalizedPath } from '../lib/i18n';
import { formatCountdownParts } from '../lib/recommendations';
import type { CmsPageEntity, VisualCmsBlock } from '../types/cms';
import {
  loadGrowthMarketplaceState,
  saveGrowthMarketplaceState,
  VENDOR_ONBOARDING_STEPS,
  VENDOR_SUBSCRIPTION_PLANS,
  type CmsPageRecord,
  type GrowthMarketplaceState,
  type MarketplaceVendor,
  type VendorOffer,
  type VendorOnboardingStepKey,
  type VendorSubscriptionTier,
} from '../lib/growthMarketplaceStore';
import { compressImageToWebP } from '../lib/imageOptimizer';

function useGrowthStateSync() {
  const [state, setState] = useState<GrowthMarketplaceState>(() => loadGrowthMarketplaceState());
  const updateState = (updater: (prev: GrowthMarketplaceState) => GrowthMarketplaceState) => {
    setState((prev) => {
      const next = updater(prev);
      saveGrowthMarketplaceState(next);
      return next;
    });
  };
  return { state, updateState };
}

// =========================================================================
// 1. BECOME A SELLER / 8-STEP GUIDED ONBOARDING (/sell)
// =========================================================================
export function BecomeSellerPage() {
  const { user, signIn, navigate } = useStore();
  const { state, updateState } = useGrowthStateSync();

  const [stepIdx, setStepIdx] = useState(0);
  const [submittedVendor, setSubmittedVendor] = useState<MarketplaceVendor | null>(null);

  const [businessName, setBusinessName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [contactName, setContactName] = useState(user?.displayName || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('South Africa / EU Export');
  const [bankName, setBankName] = useState('');
  const [iban, setIban] = useState('');
  const [storeBio, setStoreBio] = useState('');
  const [storePolicies, setStorePolicies] = useState('30-day warranty return & tracked commercial delivery');
  const [couriers, setCouriers] = useState('DHL Express, DPD, Courier Guy');
  const [tier, setTier] = useState<VendorSubscriptionTier>('professional');
  const [acceptedPolicy, setAcceptedPolicy] = useState(true);

  useEffect(() => {
    updateSeoMeta({
      title: 'Seller Registration & Onboarding',
      description:
        'Apply to become a verified marketplace seller with automated payouts and real-time order fulfilment.',
      canonicalPath: '/sell',
    });
  }, []);

  const handleSubmitApplication = (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || !contactEmail.trim()) return;
    const slug = slugify(businessName) || `seller-${Date.now()}`;
    const completed: VendorOnboardingStepKey[] = [
      'business_verification',
      'identity_verification',
      'bank_verification',
      'store_setup',
      'shipping_setup',
      ...(acceptedPolicy ? (['policy_acceptance'] as const) : []),
    ];

    const newVendor: MarketplaceVendor = {
      vendorId: `vendor_${Date.now()}`,
      businessName: sanitizeProductText(businessName).cleaned || businessName.trim(),
      storeSlug: slug,
      registrationNumber: regNo.trim() || 'PENDING-REG',
      taxNumber: taxNo.trim() || 'PENDING-TAX',
      contactName: contactName.trim() || 'Authorized Representative',
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim(),
      address: address.trim(),
      country: country.trim(),
      bankName: bankName.trim() || 'Pending Bank Verification',
      bankAccountLast4: iban.trim().slice(-4) || '0000',
      ibanOrRouting: iban.trim() || 'PENDING',
      businessProfile: sanitizeProductText(storeBio).cleaned || `${businessName.trim()} Verified Commercial Store`,
      storePolicies: sanitizeProductText(storePolicies).cleaned,
      shippingPolicies: 'Standard tracked SLA dispatch within 24–48 business hours.',
      courierPartners: couriers
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      fulfillmentModes: ['vendor', 'marketplace'],
      websiteAssignments: ['suppliesforsales'],
      subscriptionTier: tier,
      commissionPercent: 12 - VENDOR_SUBSCRIPTION_PLANS[tier].commissionDiscountPercent,
      fixedFeeEur: 0.5,
      payoutSchedule: 'weekly',
      onboardingCompletedSteps: completed,
      status: 'pending_approval',
      storeRating: 5.0,
      reviewCount: 0,
      orderAccuracyPercent: 100,
      avgDispatchHours: 24,
      returnRatePercent: 0,
      cancellationRatePercent: 0,
      responseTimeHours: 4,
      complianceScore: 100,
      healthScore: 98,
      totalRevenueEur: 0,
      pendingPayoutEur: 0,
      paidOutEur: 0,
      createdAt: new Date().toISOString(),
    };

    updateState((prev) => ({
      ...prev,
      vendors: [newVendor, ...prev.vendors],
    }));
    setSubmittedVendor(newVendor);
    setStepIdx(7);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-24 space-y-8">
      <Breadcrumbs items={[{ label: 'Become a Marketplace Seller' }]} />

      <section className="bg-slate-950 text-white rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Store className="w-4 h-4" />
            <span>Multi-Vendor Marketplace Seller Program</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
            Reach High-Volume Commercial & B2B Buyers Across Multiple Storefronts
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
            Complete the 8-step guided merchant verification, list offers against our live Firestore product catalog or submit new SKUs, and receive automated scheduled payouts.
          </p>
        </div>

        <div className="lg:col-span-5 grid grid-cols-2 gap-3 text-xs">
          {(Object.entries(VENDOR_SUBSCRIPTION_PLANS) as Array<
            [VendorSubscriptionTier, (typeof VENDOR_SUBSCRIPTION_PLANS)['basic']]
          >).map(([k, p]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTier(k)}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                tier === k
                  ? 'bg-blue-600 border-blue-400 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="font-bold">{p.label}</div>
              <div className="font-mono-tabular text-sm mt-1">EUR {p.monthlyFeeEur}/mo</div>
              <div className="text-[11px] opacity-80 mt-0.5">{p.productLimit} SKUs</div>
            </button>
          ))}
        </div>
      </section>

      {/* 8-Step Onboarding Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {VENDOR_ONBOARDING_STEPS.map((st, idx) => (
          <button
            key={st.key}
            type="button"
            onClick={() => setStepIdx(idx)}
            className={`p-3 rounded-xl border text-left text-xs transition-colors ${
              stepIdx === idx
                ? 'border-blue-600 bg-blue-50 text-blue-900 font-bold'
                : idx < stepIdx
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <div className="font-mono-tabular text-[10px]">Step {idx + 1}/8</div>
            <div className="mt-0.5 leading-tight">{st.label}</div>
          </button>
        ))}
      </div>

      {submittedVendor ? (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-7 h-7 text-teal-600" />
            <div>
              <h2 className="text-lg font-bold text-teal-950">
                Seller Application Submitted: {submittedVendor.businessName}
              </h2>
              <p className="text-xs text-teal-800">
                Status: PENDING MARKETPLACE APPROVAL · Storefront Slug: /seller/{submittedVendor.storeSlug}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/seller')}
              className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Open Seller Central Portal
            </button>
            <button
              type="button"
              onClick={() => navigate(`/seller/${submittedVendor.storeSlug}`)}
              className="px-5 py-2.5 border border-teal-700 text-teal-900 text-xs font-semibold rounded-lg"
            >
              Preview Storefront
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmitApplication}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
          {!user && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <span>Sign in with your corporate Google account to link merchant credentials.</span>
              <button
                type="button"
                onClick={() => void signIn()}
                className="px-4 py-2 bg-slate-900 text-white font-semibold rounded-lg"
              >
                Sign In with Google
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Business Name *</label>
              <input
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Registered Company Name"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Company Registration # *</label>
              <input
                required
                value={regNo}
                onChange={(e) => setRegNo(e.target.value)}
                placeholder="e.g. 2021/123456/07"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">VAT / Tax Identification #</label>
              <input
                value={taxNo}
                onChange={(e) => setTaxNo(e.target.value)}
                placeholder="VAT Number"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Authorized Director Name *</label>
              <input
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Business Email *</label>
              <input
                required
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Phone *</label>
              <input
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Physical Dispatch Address *</label>
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Country / Region</label>
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Courier Partners</label>
              <input
                value={couriers}
                onChange={(e) => setCouriers(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Settlement Bank Name *</label>
              <input
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">IBAN / Account Number *</label>
              <input
                required
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Return & Warranty Policy</label>
              <input
                value={storePolicies}
                onChange={(e) => setStorePolicies(e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <label className="block font-semibold text-slate-700 mb-1">Storefront Profile & Specialization</label>
              <textarea
                rows={2}
                value={storeBio}
                onChange={(e) => setStoreBio(e.target.value)}
                placeholder="Describe the commercial, industrial, or consumer categories your business supplies..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={acceptedPolicy}
              onChange={(e) => setAcceptedPolicy(e.target.checked)}
              required
            />
            <span>
              I accept the Marketplace Seller Agreement, 48-hour dispatch SLA, and Firebase-only product media policy.
            </span>
          </label>

          <button
            type="submit"
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
          >
            Submit Merchant Application for Verification
          </button>
        </form>
      )}
    </div>
  );
}

// =========================================================================
// 2. VENDOR SELF-SERVICE PORTAL (/seller)
// =========================================================================
export function SellerPortalPage() {
  const { products, allVisibleOrders, navigate } = useStore();
  const { state, updateState } = useGrowthStateSync();

  const [selectedVendorId, setSelectedVendorId] = useState(
    () => state.vendors[0]?.vendorId || 'vendor_sfs_direct'
  );
  const [tab, setTab] = useState<'overview' | 'offers' | 'orders' | 'finance' | 'settings'>('overview');
  const [notice, setNotice] = useState('');

  // Submit New Offer Form
  const [targetProductId, setTargetProductId] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [offerStock, setOfferStock] = useState('15');
  const [offerLeadDays, setOfferLeadDays] = useState('2');
  const [offerFulfilment, setOfferFulfilment] = useState<VendorOffer['fulfillmentType']>('vendor');
  const [offerWarranty, setOfferWarranty] = useState('12 Months Commercial Warranty');
  const [offerAdBoost, setOfferAdBoost] = useState<VendorOffer['sponsoredPlacement']>('none');
  const [customImageUrl, setCustomImageUrl] = useState('');

  const activeVendor = useMemo(
    () => state.vendors.find((v) => v.vendorId === selectedVendorId) || state.vendors[0],
    [state.vendors, selectedVendorId]
  );

  const vendorOffers = useMemo(
    () => state.vendorOffers.filter((o) => o.vendorId === activeVendor?.vendorId),
    [state.vendorOffers, activeVendor]
  );

  const vendorPayouts = useMemo(
    () => state.payouts.filter((p) => p.vendorId === activeVendor?.vendorId),
    [state.payouts, activeVendor]
  );

  useEffect(() => {
    updateSeoMeta({
      title: 'Seller Central Portal',
      description: 'Manage marketplace offers, vendor fulfilment orders, commission ledgers, and sponsored placements.',
      canonicalPath: '/seller',
    });
  }, []);

  const handleSubmitOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVendor || !targetProductId || !offerPrice) return;
    const prod = products.find((p) => p.productId === targetProductId);
    if (!prod) return;

    const cleanImage = isApprovedFirebaseImageUrl(customImageUrl.trim())
      ? customImageUrl.trim()
      : prod.mainImage;

    const newOffer: VendorOffer = {
      offerId: `off_${Date.now()}`,
      productId: prod.productId,
      sku: prod.sku,
      productName: prod.productName,
      vendorId: activeVendor.vendorId,
      vendorName: activeVendor.businessName,
      storeSlug: activeVendor.storeSlug,
      vendorRating: activeVendor.storeRating,
      price: Math.max(0.01, Number(offerPrice) || prod.price),
      currency: prod.currency || 'EUR',
      stockQuantity: Math.max(0, Math.floor(Number(offerStock) || 0)),
      estimatedDeliveryDays: Math.max(1, Math.floor(Number(offerLeadDays) || 2)),
      fulfillmentType: offerFulfilment,
      warrantySummary: sanitizeProductText(offerWarranty).cleaned || 'Standard Warranty',
      moderationStatus: activeVendor.status === 'active' ? 'submitted' : 'pending_review',
      websiteVisibility: activeVendor.websiteAssignments,
      sponsoredPlacement: offerAdBoost,
      createdAt: new Date().toISOString(),
    };

    void cleanImage;
    updateState((prev) => ({
      ...prev,
      vendorOffers: [newOffer, ...prev.vendorOffers],
    }));
    setOfferPrice('');
    setNotice(
      `Offer for "${prod.productName}" submitted for Marketplace Moderation (${newOffer.moderationStatus}).`
    );
  };

  if (!activeVendor) return null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-24 space-y-6">
      <Breadcrumbs items={[{ label: 'Seller Central Portal' }]} />

      <section className="bg-slate-950 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-blue-400">Vendor Central Portal</div>
          <h1 className="font-display text-2xl font-bold">{activeVendor.businessName}</h1>
          <p className="text-xs text-slate-300 font-mono-tabular">
            Plan: {VENDOR_SUBSCRIPTION_PLANS[activeVendor.subscriptionTier].label} · Status:{' '}
            {activeVendor.status.toUpperCase()} · Health Score: {activeVendor.healthScore}/100
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select merchant account"
            value={activeVendor.vendorId}
            onChange={(e) => setSelectedVendorId(e.target.value)}
            className="px-3 py-2 bg-slate-900 border border-slate-700 text-xs font-semibold rounded-lg text-white"
          >
            {state.vendors.map((v) => (
              <option key={v.vendorId} value={v.vendorId}>
                {v.businessName} ({v.status})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => navigate(`/seller/${activeVendor.storeSlug}`)}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View Storefront</span>
          </button>
        </div>
      </section>

      {notice && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium rounded-xl">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-xs font-semibold">
        {(
          [
            ['overview', 'Seller Dashboard'],
            ['offers', `Catalog Offers (${vendorOffers.length})`],
            ['orders', `Fulfilment Orders (${allVisibleOrders.length})`],
            ['finance', 'Payouts & Commissions'],
            ['settings', 'Store Profile & Couriers'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-lg ${
              tab === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-2xl font-bold font-mono-tabular text-slate-900">
              {formatCurrency(activeVendor.totalRevenueEur)}
            </div>
            <div className="text-xs text-slate-500 mt-1">Gross Storefront Sales</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-2xl font-bold font-mono-tabular text-teal-700">
              {activeVendor.orderAccuracyPercent}%
            </div>
            <div className="text-xs text-slate-500 mt-1">Order Dispatch Accuracy</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-2xl font-bold font-mono-tabular text-slate-900">
              {activeVendor.avgDispatchHours}h
            </div>
            <div className="text-xs text-slate-500 mt-1">Average Dispatch SLA</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-2xl font-bold font-mono-tabular text-blue-600">
              {activeVendor.storeRating.toFixed(1)} / 5.0
            </div>
            <div className="text-xs text-slate-500 mt-1">Customer Rating ({activeVendor.reviewCount} reviews)</div>
          </div>
        </div>
      )}

      {tab === 'offers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmitOffer}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <PackagePlus className="w-4 h-4 text-blue-600" />
              <span>Attach Competitive Offer to Live Catalog SKU</span>
            </div>
            <select
              required
              value={targetProductId}
              onChange={(e) => setTargetProductId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Select Existing Marketplace Product *</option>
              {products.slice(0, 200).map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.sku} — {p.productName} ({formatCurrency(p.price, p.currency)})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                type="number"
                step="0.01"
                placeholder="Offer Price *"
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                required
                type="number"
                placeholder="Stock Qty"
                value={offerStock}
                onChange={(e) => setOfferStock(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                required
                type="number"
                placeholder="Lead Days"
                value={offerLeadDays}
                onChange={(e) => setOfferLeadDays(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={offerFulfilment}
                onChange={(e) => setOfferFulfilment(e.target.value as VendorOffer['fulfillmentType'])}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="vendor">Fulfilled by Seller</option>
                <option value="marketplace">Fulfilled by SuppliesForSales</option>
                <option value="dropship">Direct Dropship</option>
                <option value="hybrid">Hybrid Fulfilment</option>
              </select>
              <select
                value={offerAdBoost}
                onChange={(e) => setOfferAdBoost(e.target.value as VendorOffer['sponsoredPlacement'])}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="none">Standard Organic Listing</option>
                <option value="sponsored">Request Sponsored Placement</option>
                <option value="featured">Request Featured Boost</option>
              </select>
            </div>
            <input
              placeholder="Warranty Summary"
              value={offerWarranty}
              onChange={(e) => setOfferWarranty(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <div className="flex items-center gap-2">
              <input
                placeholder="Optional Firebase Image URL"
                value={customImageUrl}
                onChange={(e) => setCustomImageUrl(e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <label className="px-3 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer inline-flex items-center gap-1 font-semibold">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const webp = await compressImageToWebP(f, 1440, 0.84);
                    const url = await uploadToStorage('products', webp, 'vendor');
                    setCustomImageUrl(url);
                  }}
                />
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
            >
              Submit Offer to Moderation Queue
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Your Marketplace Offers ({vendorOffers.length})</h3>
            {vendorOffers.length === 0 ? (
              <p className="text-xs text-slate-500">Submit your first multi-seller competitive offer on the left.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {vendorOffers.map((o) => (
                  <div key={o.offerId} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900">{o.productName}</div>
                      <div className="text-slate-500 font-mono-tabular">
                        SKU {o.sku} · {formatCurrency(o.price, o.currency)} · Stock {o.stockQuantity} · Dispatch {o.estimatedDeliveryDays}d
                      </div>
                    </div>
                    <span className="font-mono-tabular font-semibold uppercase text-blue-700">
                      {o.moderationStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Marketplace Order Dispatch Queue</h3>
          {allVisibleOrders.length === 0 ? (
            <p className="text-xs text-slate-500">Confirmed marketplace orders assigned to this merchant appear here.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {allVisibleOrders.slice(0, 30).map((o) => (
                <div key={o.orderId} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold font-mono-tabular text-slate-900">
                      #{o.orderNumber} · {formatCurrency(o.grandTotal, o.currency)}
                    </div>
                    <div className="text-slate-500">
                      Status: {o.orderStatus} · Tracking: {o.trackingNumber || 'Awaiting courier dispatch'}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-slate-600">{o.items.length} line item(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'finance' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Commission Rate & Payout Statements</h3>
            <span className="font-mono-tabular font-semibold text-slate-700">
              Schedule: {activeVendor.payoutSchedule.toUpperCase()} · Bank ending ••••{activeVendor.bankAccountLast4}
            </span>
          </div>
          {vendorPayouts.length === 0 ? (
            <p className="text-slate-500">No settlement statements issued for this cycle yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {vendorPayouts.map((p) => (
                <div key={p.payoutId} className="py-2.5 flex items-center justify-between">
                  <span className="font-mono-tabular">{p.periodLabel} · Gross {formatCurrency(p.grossSalesEur)}</span>
                  <span className="font-bold text-teal-700">
                    Net {formatCurrency(p.netPayoutEur)} ({p.status.toUpperCase()})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-2xl text-xs">
          <h3 className="text-sm font-bold text-slate-900">Store Bio, Policies & Dispatch Couriers</h3>
          <textarea
            rows={3}
            value={activeVendor.businessProfile}
            onChange={(e) =>
              updateState((prev) => ({
                ...prev,
                vendors: prev.vendors.map((v) =>
                  v.vendorId === activeVendor.vendorId ? { ...v, businessProfile: e.target.value } : v
                ),
              }))
            }
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          <input
            value={activeVendor.shippingPolicies}
            onChange={(e) =>
              updateState((prev) => ({
                ...prev,
                vendors: prev.vendors.map((v) =>
                  v.vendorId === activeVendor.vendorId ? { ...v, shippingPolicies: e.target.value } : v
                ),
              }))
            }
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          <div className="text-slate-500">Changes save automatically to your Storefront profile.</div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. PUBLIC VERIFIED SELLER DIRECTORY (/sellers)
// =========================================================================
export function VendorDirectoryPage() {
  const { navigate } = useStore();
  const { state } = useGrowthStateSync();
  const activeVendors = state.vendors.filter((v) => v.status === 'active');

  useEffect(() => {
    updateSeoMeta({
      title: 'Verified Marketplace Sellers',
      description: 'Browse verified third-party merchants and commercial suppliers.',
      canonicalPath: '/sellers',
    });
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-24 space-y-8">
      <Breadcrumbs items={[{ label: 'Verified Marketplace Sellers' }]} />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Verified Marketplace Sellers
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Independent commercial merchants vetted for dispatch accuracy, authentic stock, and SLA performance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/sell')}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
        >
          Apply to Sell on SuppliesForSales
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {activeVendors.map((v) => (
          <div key={v.vendorId} className="border border-slate-200 rounded-2xl p-6 bg-white space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{v.businessName}</h2>
                  <div className="text-xs text-slate-500">{v.country}</div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold font-mono-tabular text-teal-700">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{v.healthScore}/100</span>
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{v.businessProfile}</p>
              <div className="flex flex-wrap gap-3 text-xs font-mono-tabular text-slate-700 pt-1">
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  {v.storeRating.toFixed(1)} ({v.reviewCount})
                </span>
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-slate-500" />
                  {v.avgDispatchHours}h Dispatch
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/seller/${v.storeSlug}`)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              Visit Seller Storefront
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================================================================
// 4. PUBLIC VENDOR STOREFRONT (/seller/:slug)
// =========================================================================
export function VendorStorefrontPage({ slug }: { slug: string }) {
  const { products, navigate } = useStore();
  const { state } = useGrowthStateSync();

  const vendor = state.vendors.find((v) => v.storeSlug === slug) || state.vendors[0];

  const sellerProducts = useMemo(() => {
    if (!vendor) return [];
    const offerProductIds = new Set(
      state.vendorOffers
        .filter((o) => o.vendorId === vendor.vendorId && o.moderationStatus === 'published')
        .map((o) => o.productId)
    );
    if (vendor.vendorId === 'vendor_sfs_direct') {
      return products.filter((p) => !p.vendorId || p.vendorId === vendor.vendorId || offerProductIds.has(p.productId));
    }
    return products.filter((p) => p.vendorId === vendor.vendorId || offerProductIds.has(p.productId));
  }, [vendor, products, state.vendorOffers]);

  useEffect(() => {
    if (vendor) {
      updateSeoMeta({
        title: `${vendor.businessName} Storefront`,
        description: vendor.businessProfile,
        canonicalPath: `/seller/${vendor.storeSlug}`,
      });
    }
  }, [vendor]);

  if (!vendor) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Seller Storefront Not Found</h1>
        <button
          type="button"
          onClick={() => navigate('/sellers')}
          className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
        >
          Browse Verified Sellers
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-24 space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Verified Sellers', href: '/sellers' },
          { label: vendor.businessName },
        ]}
      />

      <section className="bg-slate-950 text-white rounded-2xl p-6 sm:p-10 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400">
              <Award className="w-4 h-4" />
              <span>Verified Commercial Storefront · {VENDOR_SUBSCRIPTION_PLANS[vendor.subscriptionTier].label}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold">{vendor.businessName}</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{vendor.businessProfile}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs shrink-0">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
              <div className="text-lg font-bold font-mono-tabular">{vendor.storeRating.toFixed(1)}/5</div>
              <div className="text-slate-400">Store Rating</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
              <div className="text-lg font-bold font-mono-tabular">{vendor.orderAccuracyPercent}%</div>
              <div className="text-slate-400">Order Accuracy</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-800 text-xs text-slate-300">
          <div>
            <span className="font-semibold text-white">Shipping Policy:</span> {vendor.shippingPolicies}
          </div>
          <div>
            <span className="font-semibold text-white">Returns Policy:</span> {vendor.storePolicies}
          </div>
          <div>
            <span className="font-semibold text-white">Couriers:</span> {vendor.courierPartners.join(', ')}
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Active Storefront Inventory ({sellerProducts.length})
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {sellerProducts.slice(0, 40).map((p) => (
            <ProductCard key={p.productId} product={p} />
          ))}
        </div>
      </section>
    </div>
  );
}

// =========================================================================
// 5. LIVE DYNAMIC CMS PAGE RENDERER (/p/:slug, /campaign/:slug, /brand-hub/:slug)
// =========================================================================
export function DynamicCmsPage({
  slug,
  routePrefix = 'p',
}: {
  slug: string;
  routePrefix?: 'p' | 'campaign' | 'brand-hub';
}) {
  const {
    language,
    cmsState,
    products,
    categories,
    brands,
    submitNewsletterSubscription,
    newsletterSubscribed,
    updateEnterpriseState,
    trackContentEngagement,
    navigate,
  } = useStore();
  const { state } = useGrowthStateSync();
  const [leadEmail, setLeadEmail] = useState('');
  const [leadSent, setLeadSent] = useState(false);
  const [newsEmail, setNewsEmail] = useState('');
  const [openFaqKey, setOpenFaqKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Strictly language-isolated lookup across CMS pages, landingPages, and brandPages
  const page: CmsPageEntity | undefined = useMemo(() => {
    const allCms = [...cmsState.pages, ...cmsState.landingPages, ...cmsState.brandPages];
    const matched = allCms.find(
      (p) =>
        p.language === language &&
        (p.status === 'published' || p.status === 'scheduled') &&
        (p.slug === slug || p.pageId === slug)
    );
    if (matched) return matched;

    const legacy = state.cmsPages.find((p) => p.slug === slug);
    if (!legacy || language !== 'en') return undefined;
    return {
      pageId: legacy.pageId,
      collectionKind: 'pages',
      language: 'en',
      title: legacy.title,
      slug: legacy.slug,
      pageType: 'landing',
      status: legacy.status === 'published' ? 'published' : 'draft',
      version: 1,
      seoTitle: legacy.seoTitle,
      seoDescription: legacy.seoDescription,
      canonicalUrl: `/en/p/${legacy.slug}`,
      schemaType: 'WebPage',
      blocks: legacy.blocks.map((b) => ({
        blockId: b.blockId,
        sectionTitle: b.headline,
        columns: 1,
        blockType: b.blockType as VisualCmsBlock['blockType'],
        headline: b.headline,
        body: b.body,
        ctaLabel: b.ctaLabel,
        ctaLink: b.ctaLink,
        backgroundStyle: b.backgroundStyle,
      })),
      author: 'SuppliesForSales Editorial',
      updatedAt: legacy.updatedAt,
    };
  }, [cmsState.pages, cmsState.landingPages, cmsState.brandPages, state.cmsPages, slug, language]);

  useEffect(() => {
    if (!page) return;
    const mountedAt = Date.now();
    trackContentEngagement({
      language,
      contentType: page.collectionKind,
      contentId: page.pageId,
      title: page.title,
      event: 'view',
    });
    return () => {
      const elapsedSec = Math.max(1, Math.round((Date.now() - mountedAt) / 1000));
      trackContentEngagement({
        language,
        contentType: page.collectionKind,
        contentId: page.pageId,
        title: page.title,
        event: 'view',
        timeSeconds: Math.min(elapsedSec, 1800),
      });
    };
  }, [page?.pageId, language]);

  useEffect(() => {
    if (!page) return;
    const origin = 'https://supplies-for-sales.com';
    const canonical = buildLocalizedPath(language, `/${routePrefix}/${page.slug}`);
    updateSeoMeta({
      title: page.seoTitle || page.title,
      description: page.seoDescription || page.title,
      canonicalPath: canonical,
      language,
      image: page.ogImage,
      jsonLd: [
        {
          '@type': page.schemaType || 'WebPage',
          name: page.seoTitle || page.title,
          description: page.seoDescription,
          inLanguage: language,
          url: `${origin}${canonical}`,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', url: `${origin}/${language}/` },
            { '@type': 'ListItem', position: 2, name: page.title, url: `${origin}${canonical}` },
          ],
        },
      ],
    });
  }, [page, language, routePrefix]);

  if (!page) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">
          Page Not Published in {language.toUpperCase()}
        </h1>
        <p className="text-xs text-slate-500">
          Language isolation guarantees pages never mix across storefronts. Browse {language.toUpperCase()} guides or products below.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/content')}
            className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
          >
            Open Content Hub
          </button>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Browse Catalog
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-24 space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Content Hub', href: '/content' },
          { label: page.title },
        ]}
      />

      {page.blocks.map((blk) => {
        const bgClass =
          blk.backgroundStyle === 'dark'
            ? 'bg-slate-950 text-white'
            : blk.backgroundStyle === 'blue'
            ? 'bg-blue-600 text-white'
            : blk.backgroundStyle === 'slate'
            ? 'bg-slate-50 border border-slate-200 text-slate-900'
            : 'bg-white border border-slate-200 text-slate-900';

        const blockProducts = (() => {
          if (blk.productIds && blk.productIds.length > 0) {
            const byId = new Map(products.map((p) => [p.productId, p]));
            const chosen = blk.productIds.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
            if (chosen.length > 0) return chosen;
          }
          if (blk.targetCategoryId) {
            return products.filter((p) => p.categoryId === blk.targetCategoryId).slice(0, 8);
          }
          if (blk.targetBrandId) {
            return products.filter((p) => p.brandId === blk.targetBrandId).slice(0, 8);
          }
          return products.slice(0, 8);
        })();

        if (blk.blockType === 'hero_banner') {
          return (
            <section key={blk.blockId} className={`rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center ${bgClass}`}>
              <div className="lg:col-span-7 p-6 sm:p-10 space-y-4">
                <div className="text-xs font-mono-tabular font-semibold text-blue-400 uppercase">
                  {language.toUpperCase()} · {page.pageType}
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold">{blk.headline}</h1>
                <p className="text-sm sm:text-base opacity-90 max-w-2xl whitespace-pre-line">{blk.body}</p>
                {blk.ctaLabel && (
                  <button
                    type="button"
                    onClick={() => navigate(blk.ctaLink || '/search')}
                    className="inline-flex items-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                  >
                    {blk.ctaLabel}
                  </button>
                )}
              </div>
              {blk.mediaUrl && (
                <div className="lg:col-span-5 h-64 lg:h-full min-h-[240px] bg-slate-900">
                  <img
                    src={blk.mediaUrl}
                    alt={blk.headline}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </section>
          );
        }

        if (blk.blockType === 'product_carousel' || blk.blockType === 'featured_products') {
          return (
            <section key={blk.blockId} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">{blk.headline}</h2>
                  {blk.body && <p className="text-sm text-slate-600">{blk.body}</p>}
                </div>
                {blk.ctaLabel && (
                  <button
                    type="button"
                    onClick={() => navigate(blk.ctaLink || '/search')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    {blk.ctaLabel}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {blockProducts.map((p) => (
                  <ProductCard key={p.productId} product={p} />
                ))}
              </div>
            </section>
          );
        }

        if (blk.blockType === 'category_blocks') {
          return (
            <section key={blk.blockId} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">{blk.headline}</h2>
                {blk.body && <p className="text-sm text-slate-600">{blk.body}</p>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {categories.filter((c) => c.status === 'active').slice(0, 6).map((cat) => (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => navigate(`/category/${cat.slug}`)}
                    className="p-4 rounded-xl border border-slate-200 hover:border-blue-600 bg-white text-left space-y-1 transition-colors"
                  >
                    <div className="text-sm font-bold text-slate-900 truncate">{cat.categoryName}</div>
                    <div className="text-[11px] font-mono-tabular text-slate-500">Explore →</div>
                  </button>
                ))}
              </div>
            </section>
          );
        }

        if (blk.blockType === 'brand_blocks') {
          return (
            <section key={blk.blockId} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">{blk.headline}</h2>
                {blk.body && <p className="text-sm text-slate-600">{blk.body}</p>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {brands.filter((b) => b.status === 'active').slice(0, 6).map((brand) => (
                  <button
                    key={brand.brandId}
                    type="button"
                    onClick={() => navigate(`/brand/${brand.slug}`)}
                    className="p-4 rounded-xl border border-slate-200 hover:border-blue-600 bg-slate-50 text-left space-y-1 transition-colors"
                  >
                    <div className="text-sm font-bold text-slate-900 truncate">{brand.brandName}</div>
                    <div className="text-[11px] font-mono-tabular text-blue-600">View Line →</div>
                  </button>
                ))}
              </div>
            </section>
          );
        }

        if (blk.blockType === 'image_gallery') {
          const urls = blk.galleryUrls && blk.galleryUrls.length > 0 ? blk.galleryUrls : blk.mediaUrl ? [blk.mediaUrl] : [];
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              {urls.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {urls.map((u, idx) => (
                    <img
                      key={`${u}-${idx}`}
                      src={u}
                      alt={`${blk.headline} ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-56 object-cover rounded-xl border border-slate-200"
                    />
                  ))}
                </div>
              )}
            </section>
          );
        }

        if (blk.blockType === 'video_block') {
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              {blk.mediaUrl && (
                <div className="aspect-video max-w-4xl rounded-xl overflow-hidden bg-slate-950 border border-slate-800">
                  <video
                    src={blk.mediaUrl}
                    controls
                    preload="metadata"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
            </section>
          );
        }

        if (blk.blockType === 'comparison_table') {
          const headers = blk.comparisonHeaders || ['Metric', 'Standard Model', 'Commercial Pro'];
          const rows = blk.comparisonRows || [];
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              {rows.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white text-slate-900">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                      <tr>
                        {headers.map((h, i) => (
                          <th key={i} className="px-4 py-3">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-4 py-3 font-semibold text-slate-900">{r.label}</td>
                          {r.values.map((val, vIdx) => (
                            <td key={vIdx} className="px-4 py-3 font-mono-tabular text-slate-700">{val}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        }

        if (blk.blockType === 'faq_accordion') {
          const items = blk.faqItems || [];
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white text-slate-900">
                {items.map((item, idx) => {
                  const key = `${blk.blockId}-${idx}`;
                  const open = openFaqKey === key;
                  return (
                    <div key={key} className="p-4">
                      <button
                        type="button"
                        onClick={() => setOpenFaqKey(open ? null : key)}
                        className="w-full text-left text-sm font-bold text-slate-900 flex items-center justify-between"
                      >
                        <span>{item.question}</span>
                        <span className="font-mono-tabular text-xs text-slate-500">{open ? '−' : '+'}</span>
                      </button>
                      {open && <p className="mt-2 text-xs text-slate-600 leading-relaxed">{item.answer}</p>}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        }

        if (blk.blockType === 'countdown_timer') {
          const endMs = blk.countdownEndAt ? new Date(blk.countdownEndAt).getTime() : nowMs + 86400000;
          const parts = formatCountdownParts(Number.isFinite(endMs) ? endMs : nowMs + 86400000, nowMs);
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
                {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              </div>
              <div className="flex items-center gap-2 text-center font-mono-tabular">
                <div className="px-3 py-2 rounded-lg bg-slate-900 text-white border border-slate-700 min-w-[56px]">
                  <div className="text-lg font-bold">{parts.days}d</div>
                  <div className="text-[10px] opacity-75">Days</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-900 text-white border border-slate-700 min-w-[56px]">
                  <div className="text-lg font-bold">{parts.hours}</div>
                  <div className="text-[10px] opacity-75">Hours</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-900 text-white border border-slate-700 min-w-[56px]">
                  <div className="text-lg font-bold">{parts.minutes}</div>
                  <div className="text-[10px] opacity-75">Mins</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-900 text-amber-400 border border-slate-700 min-w-[56px]">
                  <div className="text-lg font-bold">{parts.seconds}</div>
                  <div className="text-[10px] opacity-75">Secs</div>
                </div>
              </div>
            </section>
          );
        }

        if (blk.blockType === 'newsletter_block') {
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              {blk.body && <p className="text-sm opacity-90">{blk.body}</p>}
              {newsletterSubscribed ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-600">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Subscribed to {language.toUpperCase()} dispatch updates.</span>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newsEmail.trim()) return;
                    await submitNewsletterSubscription({
                      name: 'CMS Page Subscriber',
                      email: newsEmail.trim(),
                      interests: [page.title],
                      marketingOptIn: true,
                    });
                    setNewsEmail('');
                  }}
                  className="flex flex-wrap gap-2 max-w-md"
                >
                  <input
                    required
                    type="email"
                    placeholder="Work or personal email"
                    value={newsEmail}
                    onChange={(e) => setNewsEmail(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                  >
                    {blk.ctaLabel || 'Subscribe'}
                  </button>
                </form>
              )}
            </section>
          );
        }

        if (blk.blockType === 'lead_form') {
          return (
            <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-8 ${bgClass} space-y-4`}>
              <h2 className="font-display text-xl font-bold">{blk.headline}</h2>
              <p className="text-sm opacity-90">{blk.body}</p>
              {leadSent ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-600">
                  <ClipboardCheck className="w-4 h-4" />
                  <span>Request logged cleanly. Our team will respond shortly.</span>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!leadEmail.trim()) return;
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      notifications: [
                        {
                          id: `notif_cms_${Date.now()}`,
                          category: 'orders' as const,
                          title: `CMS Quote Inquiry: ${page.title}`,
                          body: `Contact ${leadEmail.trim()} requested follow-up.`,
                          read: false,
                          href: '/quotes',
                          createdAt: new Date().toISOString(),
                        },
                        ...prev.notifications,
                      ].slice(0, 80),
                    }));
                    setLeadSent(true);
                  }}
                  className="flex flex-wrap gap-2 max-w-md"
                >
                  <input
                    required
                    type="email"
                    placeholder="Corporate Email Address"
                    value={leadEmail}
                    onChange={(e) => setLeadEmail(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                  >
                    {blk.ctaLabel || 'Request Commercial Quote'}
                  </button>
                </form>
              )}
            </section>
          );
        }

        return (
          <section key={blk.blockId} className={`rounded-2xl p-6 sm:p-10 ${bgClass} space-y-3`}>
            <h2 className="font-display text-xl sm:text-2xl font-bold">{blk.headline}</h2>
            <p className="text-sm leading-relaxed opacity-90 max-w-3xl whitespace-pre-line">{blk.body}</p>
            {blk.ctaLabel && (
              <button
                type="button"
                onClick={() => navigate(blk.ctaLink || '/search')}
                className="inline-flex items-center px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg mt-2"
              >
                {blk.ctaLabel}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
