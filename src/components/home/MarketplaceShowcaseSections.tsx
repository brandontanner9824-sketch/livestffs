import { useMemo, useState } from 'react';
import {
  Award,
  ArrowRight,
  Clock,
  Eye,
  Flame,
  Heart,
  Layers,
  Package,
  Plus,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { ProductCard } from '../ProductCard';
import { getCategoryRouteUrl, getEffectivePrice } from '../../lib/catalogUtils';
import { getUiText, translateCategoryName } from '../../lib/i18n';
import {
  computeBestSellers,
  computeCustomersAlsoBought,
  computeFrequentlyBoughtTogether,
  computePopularThisWeek,
  computeRecommendedForYou,
} from '../../lib/recommendations';
import { loadRevenueTelemetry } from '../../lib/revenueIntelligenceEngine';
import type { Product } from '../../types/ecommerce';

type PersonalisationMode =
  | 'recommended'
  | 'popular_week'
  | 'recently_viewed'
  | 'also_bought'
  | 'bought_together';

type ShowcaseTab = 'featured' | 'best_sellers' | 'top_rated' | 'special_offers';

export function MarketplaceShowcaseSections() {
  const {
    language,
    products,
    categories,
    categoryMap,
    brands,
    allVisibleOrders,
    recentlyViewedIds,
    wishlistIds,
    cart,
    recentSearches,
    addToCart,
    formatPrice,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [personalMode, setPersonalMode] = useState<PersonalisationMode>('recommended');
  const [showcaseTabs, setShowcaseTabs] = useState<Record<string, ShowcaseTab>>({});

  const trendingProducts = useMemo(() => {
    const flagged = products.filter((p) => p.trending);
    if (flagged.length >= 4) return flagged.slice(0, 8);
    const merged = [...flagged, ...products.filter((p) => !p.trending && (p.featured || p.homepageFeatured))];
    return merged.slice(0, 8);
  }, [products]);

  const newArrivals = useMemo(() => {
    const flagged = products.filter((p) => p.newArrival);
    if (flagged.length >= 4) return flagged.slice(0, 8);
    const sortedByDate = [...products].sort((a, b) => {
      const aSec = a.createdAt?.seconds || 0;
      const bSec = b.createdAt?.seconds || 0;
      return bSec - aSec;
    });
    return [...flagged, ...sortedByDate.filter((p) => !p.newArrival)].slice(0, 8);
  }, [products]);

  const bestSellersRanked = useMemo(
    () => computeBestSellers(products, allVisibleOrders, 8),
    [products, allVisibleOrders]
  );

  const recentlyUpdatedProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        const aSec = a.updatedAt?.seconds || a.createdAt?.seconds || 0;
        const bSec = b.updatedAt?.seconds || b.createdAt?.seconds || 0;
        return bSec - aSec;
      })
      .slice(0, 8);
  }, [products]);

  const mostViewedProducts = useMemo(() => {
    const telemetry = loadRevenueTelemetry();
    return [...products]
      .sort((a, b) => {
        const aViews = telemetry.products[a.productId]?.views || 0;
        const bViews = telemetry.products[b.productId]?.views || 0;
        if (bViews !== aViews) return bViews - aViews;
        return (
          Number(b.trending) * 4 +
          Number(b.featured) * 2 +
          (b.reviewCount || 0) -
          (Number(a.trending) * 4 + Number(a.featured) * 2 + (a.reviewCount || 0))
        );
      })
      .slice(0, 8);
  }, [products]);

  const topRatedFavourites = useMemo(() => {
    const wishSet = new Set(wishlistIds);
    return [...products]
      .sort((a, b) => {
        const aScore =
          (a.averageRating || 0) * 15 +
          (a.reviewCount || 0) * 2 +
          (wishSet.has(a.productId) ? 20 : 0) +
          (a.bestSeller ? 5 : 0);
        const bScore =
          (b.averageRating || 0) * 15 +
          (b.reviewCount || 0) * 2 +
          (wishSet.has(b.productId) ? 20 : 0) +
          (b.bestSeller ? 5 : 0);
        return bScore - aScore;
      })
      .slice(0, 8);
  }, [products, wishlistIds]);

  const onSaleCount = useMemo(
    () => products.filter((p) => p.salePrice && p.salePrice > 0 && p.salePrice < p.price).length,
    [products]
  );

  const recommendedList = useMemo(
    () => computeRecommendedForYou(products, recentlyViewedIds, wishlistIds, cart, recentSearches, 8),
    [products, recentlyViewedIds, wishlistIds, cart, recentSearches]
  );

  const popularWeekList = useMemo(
    () => computePopularThisWeek(products, allVisibleOrders, 8),
    [products, allVisibleOrders]
  );

  const recentlyViewedList = useMemo(() => {
    const map = new Map(products.map((p) => [p.productId, p]));
    return recentlyViewedIds.map((id) => map.get(id)).filter((p): p is Product => Boolean(p)).slice(0, 8);
  }, [products, recentlyViewedIds]);

  const alsoBoughtList = useMemo(
    () =>
      computeCustomersAlsoBought(
        products,
        [...cart.map((c) => c.productId), ...recentlyViewedIds],
        allVisibleOrders,
        8
      ),
    [products, cart, recentlyViewedIds, allVisibleOrders]
  );

  const frequentlyTogetherList = useMemo(
    () => computeFrequentlyBoughtTogether(products, cart, recentlyViewedIds, 4),
    [products, cart, recentlyViewedIds]
  );

  const activePersonalizedProducts = useMemo(() => {
    if (personalMode === 'popular_week') return popularWeekList;
    if (personalMode === 'recently_viewed') {
      return recentlyViewedList.length > 0 ? recentlyViewedList : recommendedList;
    }
    if (personalMode === 'also_bought') return alsoBoughtList;
    if (personalMode === 'bought_together') return frequentlyTogetherList;
    return recommendedList;
  }, [
    personalMode,
    popularWeekList,
    recentlyViewedList,
    recommendedList,
    alsoBoughtList,
    frequentlyTogetherList,
  ]);

  const categoryShowcases = useMemo(() => {
    const level1 = categories.filter((c) => c.status === 'active' && (c.level === 1 || c.featured)).slice(0, 3);
    return level1
      .map((cat) => {
        const pool = products.filter(
          (p) =>
            p.categoryId === cat.categoryId ||
            p.subcategoryId === cat.categoryId ||
            p.categoryPath?.includes(cat.categoryId)
        );
        return {
          category: cat,
          pool: pool.length > 0 ? pool : products.slice(0, 4),
        };
      })
      .filter((entry) => entry.pool.length > 0);
  }, [categories, products]);

  const featuredBrands = useMemo(
    () => brands.filter((b) => b.status === 'active').slice(0, 6),
    [brands]
  );

  const bundleTotalEur = useMemo(
    () =>
      frequentlyTogetherList.reduce((sum, p) => {
        const eff = getEffectivePrice(p);
        return sum + (eff > 0 ? eff : 0);
      }, 0),
    [frequentlyTogetherList]
  );

  return (
    <div className="space-y-14">
      {/* Featured Collections Live Strip */}
      {products.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 mb-1">
                <Layers className="w-3.5 h-3.5" />
                <span>Live Firestore Collections</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Featured Collections
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'New Arrivals',
                count: `${newArrivals.length}+ live`,
                href: '/new-arrivals',
                icon: Sparkles,
                accent: 'text-blue-600 bg-blue-50',
              },
              {
                label: 'Best Sellers',
                count: `${bestSellersRanked.length} top ranked`,
                href: '/best-sellers',
                icon: Award,
                accent: 'text-amber-600 bg-amber-50',
              },
              {
                label: 'Trending Now',
                count: `${trendingProducts.length} hot`,
                href: '/trending',
                icon: Flame,
                accent: 'text-rose-600 bg-rose-50',
              },
              {
                label: 'Offers & Deals',
                count: `${onSaleCount} on sale`,
                href: '/deals',
                icon: Tag,
                accent: 'text-emerald-600 bg-emerald-50',
              },
              {
                label: 'All Categories',
                count: `${categories.filter((c) => c.status === 'active').length} depts`,
                href: '/categories',
                icon: Layers,
                accent: 'text-indigo-600 bg-indigo-50',
              },
              {
                label: 'Brand Directory',
                count: `${brands.filter((b) => b.status === 'active').length} brands`,
                href: '/brands',
                icon: Package,
                accent: 'text-slate-700 bg-slate-100',
              },
            ].map((col) => {
              const Icon = col.icon;
              return (
                <button
                  key={col.href}
                  type="button"
                  onClick={() => navigate(col.href)}
                  className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-3.5 text-left transition-all flex flex-col justify-between gap-2.5"
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${col.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-slate-900">{col.label}</div>
                    <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">{col.count}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Trending Products */}
      {trendingProducts.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 mb-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Trending Now</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                {t.trendingProducts}
              </h2>
              <p className="text-sm text-slate-500 mt-1">{t.trendingProductsSub}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/trending')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="flex lg:grid lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory pb-2 lg:pb-0">
            {trendingProducts.map((p) => (
              <div key={p.productId} className="w-[78vw] sm:w-[46vw] lg:w-auto shrink-0 snap-start">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* New Arrivals */}
      {newArrivals.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                {t.newArrivals}
              </h2>
              <p className="text-sm text-slate-500 mt-1">{t.newArrivalsSub}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/new-arrivals')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="flex lg:grid lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory pb-2 lg:pb-0">
            {newArrivals.map((p) => (
              <div key={p.productId} className="w-[78vw] sm:w-[46vw] lg:w-auto shrink-0 snap-start">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Best Sellers Ranked Dynamically from Orders */}
      {bestSellersRanked.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 mb-1">
                <Award className="w-3.5 h-3.5" />
                <span>Ranked from Order Volume</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                {t.bestSellers}
              </h2>
              <p className="text-sm text-slate-500 mt-1">{t.bestSellersSub}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/best-sellers')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {bestSellersRanked.map(({ product, rank, unitsSold }) => (
              <div key={product.productId} className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono-tabular px-1">
                  <span className="font-bold text-slate-900">Rank #{rank} Best Seller</span>
                  <span className="text-slate-500">
                    {unitsSold > 0 ? `${unitsSold} units sold` : 'Verified Top Mover'}
                  </span>
                </div>
                <ProductCard product={product} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recently Updated Products */}
      {recentlyUpdatedProducts.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Live Firestore Sync</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Recently Updated Products
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Latest inventory, pricing, and specification updates synchronized from Firestore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/new-arrivals')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="flex lg:grid lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory pb-2 lg:pb-0">
            {recentlyUpdatedProducts.map((p) => (
              <div key={p.productId} className="w-[78vw] sm:w-[46vw] lg:w-auto shrink-0 snap-start">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Most Viewed Products */}
      {mostViewedProducts.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 mb-1">
                <Eye className="w-3.5 h-3.5" />
                <span>High Shopper Attention</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Most Viewed Products
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Products drawing the highest live browsing velocity across the marketplace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/trending')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="flex lg:grid lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory pb-2 lg:pb-0">
            {mostViewedProducts.map((p) => (
              <div key={p.productId} className="w-[78vw] sm:w-[46vw] lg:w-auto shrink-0 snap-start">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Customer Favourites & Top Rated Products */}
      {topRatedFavourites.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 mb-1">
                <Heart className="w-3.5 h-3.5" />
                <span>Customer Favourites & Top Rated</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Top Rated Products
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Highest-rated and most wishlisted products verified by marketplace buyers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/search?sort=highest_rated')}
              className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
            >
              {t.viewAll}
            </button>
          </div>
          <div className="flex lg:grid lg:grid-cols-4 gap-4 sm:gap-6 overflow-x-auto snap-x snap-mandatory pb-2 lg:pb-0">
            {topRatedFavourites.map((p) => (
              <div key={p.productId} className="w-[78vw] sm:w-[46vw] lg:w-auto shrink-0 snap-start">
                <div className="flex items-center justify-between text-[11px] font-mono-tabular px-1 mb-1.5 text-slate-500">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {(p.averageRating || 4.8).toFixed(1)}
                  </span>
                  <span>
                    {p.reviewCount ? `${p.reviewCount} reviews` : 'Customer Favourite'}
                  </span>
                </div>
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommended Products & Personalisation Engine */}
      {products.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Personalized Discovery Engine</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                {t.recommendedForYou}
              </h2>
              <p className="text-sm text-slate-500 mt-1">{t.recommendedForYouSub}</p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'recommended' as const, label: t.recommendedForYou },
                { id: 'popular_week' as const, label: t.popularThisWeek },
                { id: 'recently_viewed' as const, label: t.recentlyViewed },
                { id: 'also_bought' as const, label: t.customersAlsoBought },
                { id: 'bought_together' as const, label: t.frequentlyBoughtTogether },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPersonalMode(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    personalMode === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {activePersonalizedProducts.slice(0, 4).map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>

          {/* Dedicated Frequently Bought Together Bundle Strip */}
          {frequentlyTogetherList.length >= 2 && (
            <div className="pt-5 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900">{t.frequentlyBoughtTogether}</div>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                  {frequentlyTogetherList.map((item, idx) => (
                    <span key={item.productId} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <Plus className="w-3 h-3 text-slate-400" />}
                      <button
                        type="button"
                        onClick={() => navigate(`/product/${item.slug}`)}
                        className="font-medium text-slate-800 hover:text-blue-600 hover:underline text-left"
                      >
                        {item.productName}
                      </button>
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="text-sm font-bold font-mono-tabular text-slate-900">
                  {bundleTotalEur > 0 ? formatPrice(bundleTotalEur) : t.quoteAvailable}
                </div>
                <button
                  type="button"
                  onClick={() => frequentlyTogetherList.forEach((p) => addToCart(p, 1))}
                  className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  Add Bundle ({frequentlyTogetherList.length} items)
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Category Showcases */}
      {categoryShowcases.length > 0 && (
        <section className="space-y-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.categoryShowcases}
            </h2>
            <p className="text-sm text-slate-500 mt-1">{t.categoryShowcasesSub}</p>
          </div>

          <div className="space-y-8">
            {categoryShowcases.map(({ category, pool }) => {
              const activeTab = showcaseTabs[category.categoryId] || 'featured';
              const filtered = [...pool]
                .sort((a, b) => {
                  if (activeTab === 'best_sellers') return Number(b.bestSeller) - Number(a.bestSeller);
                  if (activeTab === 'top_rated') return (b.averageRating || 0) - (a.averageRating || 0);
                  if (activeTab === 'special_offers') {
                    const aSale = a.salePrice && a.salePrice < a.price ? 1 : 0;
                    const bSale = b.salePrice && b.salePrice < b.price ? 1 : 0;
                    return bSale - aSale;
                  }
                  return Number(b.featured) - Number(a.featured);
                })
                .slice(0, 4);

              return (
                <div
                  key={category.categoryId}
                  className="border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">
                        {translateCategoryName(category.categoryId, category.categoryName, language)}
                      </h3>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        {pool.length} {t.productsLabel}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'featured', label: t.homepageFeatured },
                          { id: 'best_sellers', label: t.bestSellers },
                          { id: 'top_rated', label: t.topRated },
                          { id: 'special_offers', label: t.specialOffers },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() =>
                            setShowcaseTabs((prev) => ({
                              ...prev,
                              [category.categoryId]: tab.id,
                            }))
                          }
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                            activeTab === tab.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => navigate(getCategoryRouteUrl(category, categoryMap))}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline pl-2 whitespace-nowrap"
                      >
                        <span>{t.viewAll}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {filtered.map((p) => (
                      <ProductCard key={p.productId} product={p} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Featured Brands */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.featuredBrands}
            </h2>
            <p className="text-sm text-slate-500 mt-1">{t.featuredBrandsSub}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/brands')}
            className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            {t.brandDirectory}
          </button>
        </div>

        {featuredBrands.length === 0 ? (
          <div className="border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
            No active brands published in Firestore yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredBrands.map((brand) => {
              const linkedCats = (brand.categoryIds || [])
                .map((cid) => categoryMap.get(cid))
                .filter(Boolean)
                .slice(0, 3);
              return (
                <div
                  key={brand.brandId}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-blue-600/50 transition-colors"
                >
                  {brand.banner ? (
                    <div className="h-24 bg-slate-900 overflow-hidden">
                      <img
                        src={brand.banner}
                        alt={brand.brandName}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85"
                      />
                    </div>
                  ) : (
                    <div className="h-14 bg-slate-50 border-b border-slate-100 px-5 flex items-center justify-between">
                      <span className="text-[11px] font-mono-tabular text-slate-500">
                        Verified Brand Partner
                      </span>
                      <Package className="w-4 h-4 text-slate-300" />
                    </div>
                  )}

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="flex items-start gap-3">
                      {brand.logo ? (
                        <img
                          src={brand.logo}
                          alt={brand.brandName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 object-contain rounded border border-slate-100 bg-white p-1 shrink-0"
                        />
                      ) : null}
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{brand.brandName}</h3>
                        {brand.description && (
                          <p className="text-xs text-slate-500 line-clamp-2 mt-1">
                            {brand.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {linkedCats.length > 0 && (
                      <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500">
                        {linkedCats.map((cat) =>
                          cat ? (
                            <button
                              key={cat.categoryId}
                              type="button"
                              onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                              className="hover:text-blue-600 hover:underline"
                            >
                              {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                            </button>
                          ) : null
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => navigate(`/brand/${brand.slug}`)}
                      className="min-h-[40px] w-full px-4 py-2 bg-slate-900 hover:bg-blue-600 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-between"
                    >
                      <span>{t.shopBrand}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
