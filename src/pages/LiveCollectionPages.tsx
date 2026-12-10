import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CreditCard,
  Flame,
  HelpCircle,
  Package,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Truck,
  User,
  Wrench,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { CatalogLoadingExperience } from '../components/CatalogWaitingViews';
import { ProductCard } from '../components/ProductCard';
import { TrustBar } from '../components/TrustBar';
import { updateSeoMeta } from '../lib/analytics';
import { getEffectivePrice } from '../lib/catalogUtils';
import { buildLocalizedPath } from '../lib/i18n';
import { loadRevenueTelemetry } from '../lib/revenueIntelligenceEngine';
import type { Product } from '../types/ecommerce';

function getTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof val === 'object') {
    const obj = val as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

// ============================================================================
// 1. NEW ARRIVALS PAGE (100% LIVE FIRESTORE)
// ============================================================================

type NewArrivalSort = 'created' | 'recently_added' | 'recently_published' | 'recently_updated';

export function NewArrivalsPage() {
  const { language, catalogLoading, products, navigate } = useStore();
  const [sortMode, setSortMode] = useState<NewArrivalSort>('created');
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => {
    updateSeoMeta({
      title: 'New Arrivals',
      description:
        'Explore the newest arrivals, recently added, recently published, and recently updated products synced live from Firestore.',
      canonicalPath: buildLocalizedPath(language, '/new-arrivals'),
      language,
    });
  }, [language]);

  const sortedProducts = useMemo(() => {
    const list = [...products];
    if (sortMode === 'recently_updated') {
      return list.sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
    }
    if (sortMode === 'recently_published') {
      return list.sort((a, b) => {
        const aPub = getTimestampMs(a.publishAt) || getTimestampMs(a.createdAt);
        const bPub = getTimestampMs(b.publishAt) || getTimestampMs(b.createdAt);
        return bPub - aPub;
      });
    }
    if (sortMode === 'recently_added') {
      return list.sort((a, b) => {
        const aScore = (a.newArrival ? 10_000_000_000_000 : 0) + getTimestampMs(a.createdAt);
        const bScore = (b.newArrival ? 10_000_000_000_000 : 0) + getTimestampMs(b.createdAt);
        return bScore - aScore;
      });
    }
    return list.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
  }, [products, sortMode]);

  if (catalogLoading && products.length === 0) {
    return <CatalogLoadingExperience />;
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-8">
      <Breadcrumbs items={[{ label: 'New Arrivals' }]} />

      <section className="rounded-2xl border border-slate-200 bg-slate-900 text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
            <Sparkles className="w-4 h-4" />
            <span>Live Firestore Synchronisation</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold">New Arrivals</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Automatically updated whenever new products are added, published, or updated in Firestore ({sortedProducts.length} live SKUs).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['created', 'Created Date'],
              ['recently_added', 'Recently Added'],
              ['recently_published', 'Recently Published'],
              ['recently_updated', 'Recently Updated'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSortMode(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
                sortMode === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {sortedProducts.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">No active products synced in this language yet.</p>
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Browse All Categories
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {sortedProducts.slice(0, visibleCount).map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>
          {sortedProducts.length > visibleCount && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 24)}
                className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl"
              >
                Load More New Arrivals ({sortedProducts.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}

      <TrustBar variant="compact" />
    </div>
  );
}

// ============================================================================
// 2. BEST SELLERS PAGE (RANKED BY SALES, REVENUE, POPULARITY, CONVERSION RATE)
// ============================================================================

type BestSellerMetric = 'sales' | 'revenue' | 'popularity' | 'conversion';

export function BestSellersPage() {
  const { language, catalogLoading, products, allVisibleOrders, formatPrice } = useStore();
  const [metric, setMetric] = useState<BestSellerMetric>('sales');
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => {
    updateSeoMeta({
      title: 'Best Sellers',
      description:
        'Dynamically ranked top-selling products based on live Firestore sales volume, revenue, popularity, and conversion rate.',
      canonicalPath: buildLocalizedPath(language, '/best-sellers'),
      language,
    });
  }, [language]);

  const ranked = useMemo(() => {
    const telemetry = loadRevenueTelemetry();
    const unitsMap = new Map<string, number>();
    const revMap = new Map<string, number>();
    for (const ord of allVisibleOrders) {
      if (ord.orderStatus === 'cancelled') continue;
      for (const item of ord.items || []) {
        const qty = Math.max(1, Number(item.quantity || 1));
        const rev = Number(item.lineTotal || Number(item.price || 0) * qty);
        unitsMap.set(item.productId, (unitsMap.get(item.productId) || 0) + qty);
        revMap.set(item.productId, (revMap.get(item.productId) || 0) + rev);
      }
    }

    return products
      .map((product) => {
        const units = unitsMap.get(product.productId) || 0;
        const revenue = revMap.get(product.productId) || 0;
        const eng = telemetry.products[product.productId];
        const views = eng?.views || 0;
        const carts = eng?.addToCarts || 0;
        const conversionRate =
          views > 0
            ? Number((((units + carts * 0.45) / views) * 100).toFixed(1))
            : product.bestSeller
            ? 4.8
            : product.averageRating
            ? Number((product.averageRating * 0.7).toFixed(1))
            : 1.5;
        const popularityScore =
          units * 25 +
          carts * 10 +
          views * 2 +
          (product.bestSeller ? 80 : 0) +
          (product.featured ? 40 : 0) +
          (product.reviewCount || 0) * 6 +
          Math.round((product.averageRating || 0) * 10);
        return { product, units, revenue, popularityScore, conversionRate };
      })
      .sort((a, b) => {
        if (metric === 'revenue') {
          return (
            b.revenue - a.revenue ||
            getEffectivePrice(b.product) - getEffectivePrice(a.product)
          );
        }
        if (metric === 'popularity') return b.popularityScore - a.popularityScore;
        if (metric === 'conversion') return b.conversionRate - a.conversionRate;
        return b.units - a.units || b.popularityScore - a.popularityScore;
      });
  }, [products, allVisibleOrders, metric]);

  if (catalogLoading && products.length === 0) {
    return <CatalogLoadingExperience />;
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-8">
      <Breadcrumbs items={[{ label: 'Best Sellers' }]} />

      <section className="rounded-2xl border border-slate-200 bg-slate-900 text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Award className="w-4 h-4" />
            <span>Dynamic Commercial Ranking</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold">Best Sellers</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Continuously ranked from live Firestore order volume, gross revenue, marketplace popularity, and product conversion rate.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['sales', 'Top Sales'],
              ['revenue', 'Top Revenue'],
              ['popularity', 'Most Popular'],
              ['conversion', 'Highest Conversion'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMetric(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
                metric === id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
        {ranked.slice(0, visibleCount).map((entry, idx) => (
          <div key={entry.product.productId} className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular px-1 text-slate-600">
              <span className="font-bold text-slate-900">#{idx + 1} Best Seller</span>
              <span>
                {metric === 'revenue' && entry.revenue > 0
                  ? formatPrice(entry.revenue)
                  : metric === 'conversion'
                  ? `${entry.conversionRate}% conv.`
                  : entry.units > 0
                  ? `${entry.units} sold`
                  : `Pop ${entry.popularityScore}`}
              </span>
            </div>
            <ProductCard product={entry.product} />
          </div>
        ))}
      </div>

      {ranked.length > visibleCount && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 24)}
            className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl"
          >
            Load More Best Sellers ({ranked.length - visibleCount} remaining)
          </button>
        </div>
      )}

      <TrustBar variant="compact" />
    </div>
  );
}

// ============================================================================
// 3. TRENDING PRODUCTS PAGE (VIEWS, SEARCHES, SALES, WISHLIST, CART ACTIVITY)
// ============================================================================

type TrendingSignalFilter = 'all' | 'views' | 'searches' | 'wishlist_cart';

export function TrendingProductsPage() {
  const { language, catalogLoading, products, allVisibleOrders, wishlistIds, cart, recentSearches } =
    useStore();
  const [signalFilter, setSignalFilter] = useState<TrendingSignalFilter>('all');
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => {
    updateSeoMeta({
      title: 'Trending Products',
      description:
        'Live trending products ranked dynamically from shopper views, search demand, sales velocity, wishlist saves, and cart activity.',
      canonicalPath: buildLocalizedPath(language, '/trending'),
      language,
    });
  }, [language]);

  const trendingList = useMemo(() => {
    const telemetry = loadRevenueTelemetry();
    const wishSet = new Set(wishlistIds);
    const cartSet = new Set(cart.map((c) => c.productId));
    const searchTerms = [
      ...recentSearches,
      ...Object.values(telemetry.searches)
        .sort((a, b) => b.count - a.count)
        .slice(0, 15)
        .map((s) => s.normalizedQuery),
    ].map((s) => s.toLowerCase());

    const salesMap = new Map<string, number>();
    for (const o of allVisibleOrders) {
      if (o.orderStatus === 'cancelled') continue;
      for (const it of o.items || []) {
        salesMap.set(it.productId, (salesMap.get(it.productId) || 0) + Math.max(1, it.quantity || 1));
      }
    }

    return products
      .map((product: Product) => {
        const eng = telemetry.products[product.productId];
        const views = eng?.views || 0;
        const addToCarts = (eng?.addToCarts || 0) + (cartSet.has(product.productId) ? 2 : 0);
        const wishBoost = wishSet.has(product.productId) ? 15 : 0;
        const sales = salesMap.get(product.productId) || 0;
        const hay = `${product.productName} ${product.sku}`.toLowerCase();
        const searchHits = searchTerms.filter((q) => q.length >= 3 && hay.includes(q)).length;
        const compositeScore =
          (product.trending ? 60 : 0) +
          views * 5 +
          searchHits * 18 +
          sales * 20 +
          addToCarts * 14 +
          wishBoost +
          (product.featured ? 15 : 0);

        return { product, views, searchHits, sales, addToCarts, wishBoost, compositeScore };
      })
      .sort((a, b) => {
        if (signalFilter === 'views') return b.views - a.views || b.compositeScore - a.compositeScore;
        if (signalFilter === 'searches') return b.searchHits - a.searchHits || b.compositeScore - a.compositeScore;
        if (signalFilter === 'wishlist_cart') {
          return (
            b.addToCarts + b.wishBoost - (a.addToCarts + a.wishBoost) ||
            b.compositeScore - a.compositeScore
          );
        }
        return b.compositeScore - a.compositeScore;
      });
  }, [products, allVisibleOrders, wishlistIds, cart, recentSearches, signalFilter]);

  if (catalogLoading && products.length === 0) {
    return <CatalogLoadingExperience />;
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-8">
      <Breadcrumbs items={[{ label: 'Trending Products' }]} />

      <section className="rounded-2xl border border-slate-200 bg-slate-900 text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
            <Flame className="w-4 h-4" />
            <span>Live Demand Momentum</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold">Trending Products</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Dynamically ranked using real-time product views, search frequency, sales velocity, wishlist saves, and shopping cart activity.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All Trending Signals'],
              ['views', 'Most Viewed'],
              ['searches', 'Most Searched'],
              ['wishlist_cart', 'Wishlist & Cart Hot'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSignalFilter(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
                signalFilter === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
        {trendingList.slice(0, visibleCount).map((entry) => (
          <ProductCard key={entry.product.productId} product={entry.product} />
        ))}
      </div>

      {trendingList.length > visibleCount && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 24)}
            className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl"
          >
            Load More Trending Products
          </button>
        </div>
      )}

      <TrustBar variant="compact" />
    </div>
  );
}

// ============================================================================
// 4. ENTERPRISE HELP CENTRE (8 DEPARTMENTS POWERED BY FIRESTORE FAQS & SETTINGS)
// ============================================================================

const HELP_DEPARTMENTS = [
  {
    id: 'shipping',
    label: 'Shipping',
    icon: Truck,
    summary: 'Warehouse dispatch schedules, freight delivery, international shipping & parcel tracking.',
    route: '/shipping',
  },
  {
    id: 'returns',
    label: 'Returns',
    icon: RotateCcw,
    summary: '30-day return authorizations, warranty replacements, and credit note processing.',
    route: '/returns',
  },
  {
    id: 'payments',
    label: 'Payments',
    icon: CreditCard,
    summary: 'Card payments, VAT invoicing, commercial net terms, and quotation settlement.',
    route: '/orders',
  },
  {
    id: 'warranty',
    label: 'Warranty',
    icon: ShieldCheck,
    summary: 'Manufacturer warranty coverage, serial verification, and service claims.',
    route: '/faq',
  },
  {
    id: 'orders',
    label: 'Orders',
    icon: Package,
    summary: 'Live order tracking, invoice downloads, bulk reorders, and shipment updates.',
    route: '/orders',
  },
  {
    id: 'account',
    label: 'Account',
    icon: User,
    summary: 'Profile management, saved addresses, trade accounts, wishlists, and notifications.',
    route: '/account',
  },
  {
    id: 'technical_support',
    label: 'Technical Support',
    icon: Wrench,
    summary: 'Specification queries, compatibility verification, datasheets, and installation manuals.',
    route: '/contact',
  },
  {
    id: 'faqs',
    label: 'FAQs',
    icon: HelpCircle,
    summary: 'Instant answers synced from Firestore across all 11 marketplace languages.',
    route: '/faq',
  },
] as const;

export function HelpCentrePage() {
  const { language, settings, cmsState, navigate } = useStore();
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [helpQuery, setHelpQuery] = useState('');

  useEffect(() => {
    updateSeoMeta({
      title: 'Help Centre & Support Departments',
      description:
        'Get instant assistance across Shipping, Returns, Payments, Warranty, Orders, Account, Technical Support, and FAQs.',
      canonicalPath: buildLocalizedPath(language, '/help'),
      language,
    });
  }, [language]);

  const liveFaqs = useMemo(() => {
    const q = helpQuery.trim().toLowerCase();
    return cmsState.faqs.filter((f) => {
      if (f.status !== 'published') return false;
      if (f.language && f.language !== language && f.language !== 'en') return false;
      if (selectedDept !== 'all' && selectedDept !== 'faqs' && f.scope !== selectedDept && f.scope !== 'general') {
        return false;
      }
      if (!q) return true;
      return f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q);
    });
  }, [cmsState.faqs, language, selectedDept, helpQuery]);

  const liveGuides = useMemo(
    () =>
      cmsState.guides
        .filter((g) => g.status === 'published' && (g.language === language || g.language === 'en'))
        .slice(0, 6),
    [cmsState.guides, language]
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-10">
      <Breadcrumbs items={[{ label: 'Help Centre' }]} />

      <section className="rounded-2xl bg-slate-900 text-white p-6 sm:p-10 space-y-5">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Help Centre
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold">
            How can we help you today?
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Search live Firestore FAQs, browse all 8 customer service departments, or contact our team directly at{' '}
            <span className="font-semibold text-white">
              {settings?.supportEmail || 'support@supplies-for-sales.com'}
            </span>
            .
          </p>
        </div>

        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={helpQuery}
            onChange={(e) => setHelpQuery(e.target.value)}
            placeholder="Search shipping, returns, warranty, invoices, or technical support..."
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-white text-slate-900 text-sm focus:outline-none"
          />
        </div>
      </section>

      {/* 8 Support Departments Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Support Departments</h2>
          {selectedDept !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedDept('all')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Show All Departments
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HELP_DEPARTMENTS.map((dept) => {
            const Icon = dept.icon;
            const active = selectedDept === dept.id;
            return (
              <div
                key={dept.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  active ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{dept.label}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{dept.summary}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedDept(active ? 'all' : dept.id)}
                    className="text-xs font-semibold text-slate-700 hover:text-blue-600"
                  >
                    {active ? 'Filtered' : 'Filter FAQs'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(dept.route)}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Open Page →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Firestore FAQs */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Live Knowledge Base &amp; FAQs ({liveFaqs.length})
        </h2>
        {liveFaqs.length === 0 ? (
          <div className="border border-slate-200 rounded-xl p-6 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3">
            <span>No matching FAQ articles found in Firestore for this filter. Contact our team directly for immediate support.</span>
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg"
            >
              Contact Support
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveFaqs.slice(0, 12).map((faq) => (
              <div key={faq.faqId} className="border border-slate-200 rounded-xl p-5 bg-white space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                  {faq.scope}
                </div>
                <h3 className="text-sm font-bold text-slate-900">{faq.question}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Related Buying Guides from Firestore */}
      {liveGuides.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 inline-flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              <span>Buying Guides &amp; Technical Education</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/guides')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              View Buying Guides Centre →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveGuides.map((g) => (
              <button
                key={g.contentId}
                type="button"
                onClick={() => navigate(`/guide/${g.slug}`)}
                className="text-left border border-slate-200 rounded-xl p-4 bg-white hover:border-blue-600 transition-colors space-y-1.5"
              >
                <div className="text-sm font-bold text-slate-900 line-clamp-2">{g.title}</div>
                <p className="text-xs text-slate-600 line-clamp-2">{g.excerpt}</p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
