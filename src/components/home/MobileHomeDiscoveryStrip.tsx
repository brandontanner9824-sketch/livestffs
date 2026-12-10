import { useMemo } from 'react';
import {
  BookOpen,
  Clock,
  Flame,
  FolderOpen,
  Grid,
  Sparkles,
  Tag,
  TrendingUp,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { getLocalizedProductCopy } from '../../lib/catalogEnrichment';
import { getCategoryRouteUrl, getEffectivePrice } from '../../lib/catalogUtils';
import { isApprovedFirebaseImageUrl } from '../../lib/contentSanitizer';
import { getUiText, translateCategoryName } from '../../lib/i18n';
import { ProductImage } from '../ProductImage';

export function MobileHomeDiscoveryStrip() {
  const {
    language,
    categories,
    categoryMap,
    products,
    recentlyViewedIds,
    formatPrice,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const topCategories = useMemo(
    () =>
      categories
        .filter((c) => c.status === 'active' && c.level === 1)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, 12),
    [categories]
  );

  const recentlyViewed = useMemo(() => {
    const pMap = new Map(products.map((p) => [p.productId, p]));
    return recentlyViewedIds
      .map((id) => pMap.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .slice(0, 8);
  }, [products, recentlyViewedIds]);

  const trendingQuick = useMemo(() => {
    const trending = products.filter((p) => p.trending || p.featured || p.bestSeller);
    return (trending.length > 0 ? trending : products).slice(0, 8);
  }, [products]);

  return (
    <section
      aria-label="Mobile quick discovery"
      className="lg:hidden bg-white border-b border-slate-200 px-3 sm:px-4 pt-3 pb-4 space-y-3.5"
    >

      {/* Fast Access Discovery Shortcuts (One-Hand Horizontal Rail) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:-mx-4 sm:px-4">
        <button
          type="button"
          onClick={() => navigate('/deals')}
          className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Promotions</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/search?sort=bestseller')}
          className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
          <span>Trending</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/categories')}
          className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Grid className="w-3.5 h-3.5 text-slate-700" />
          <span>{t.categories}</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/brands')}
          className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Tag className="w-3.5 h-3.5 text-slate-700" />
          <span>{t.brands}</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/guides')}
          className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <BookOpen className="w-3.5 h-3.5 text-slate-700" />
          <span>Buying Guides</span>
        </button>
      </div>

      {/* Fast Category Icon Rail */}
      {topCategories.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900">{t.categories}</h2>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-xs font-semibold text-blue-600"
            >
              View All
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:-mx-4 sm:px-4 pb-1">
            {topCategories.map((cat) => {
              const safeImg =
                cat.image && isApprovedFirebaseImageUrl(cat.image) ? cat.image : '';
              const label = translateCategoryName(cat.categoryId, cat.categoryName, language);
              return (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                  className="touch-snap-start shrink-0 w-[76px] flex flex-col items-center gap-1.5 text-center active:scale-95 transition-transform"
                >
                  <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center">
                    {safeImg ? (
                      <img
                        src={safeImg}
                        alt={label}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <FolderOpen className="w-6 h-6 text-blue-600" />
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-800 line-clamp-2 leading-tight">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Horizontal Swipeable Recently Viewed OR Trending Strip */}
      {(recentlyViewed.length > 0 || trendingQuick.length > 0) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
              {recentlyViewed.length > 0 ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  <span>{t.recentlyViewed}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Recommended &amp; Trending</span>
                </>
              )}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="text-xs font-semibold text-blue-600"
            >
              Explore
            </button>
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:-mx-4 sm:px-4 pb-1">
            {(recentlyViewed.length > 0 ? recentlyViewed : trendingQuick).map((prod) => {
              const loc = getLocalizedProductCopy(
                prod,
                language,
                categoryMap.get(prod.categoryId)?.categoryName
              );
              const eff = getEffectivePrice(prod);
              return (
                <button
                  key={prod.productId}
                  type="button"
                  onClick={() => navigate(`/product/${prod.slug}`)}
                  className="touch-snap-start shrink-0 w-36 rounded-xl border border-slate-200 bg-white overflow-hidden text-left active:scale-[0.98] transition-transform"
                >
                  <div className="aspect-[4/3] bg-slate-50 flex items-center justify-center p-2 border-b border-slate-100">
                    <ProductImage
                      product={prod}
                      preferredSize="card"
                      alt={loc.productName}
                      iconSize="sm"
                      showUnavailableLabel={false}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="p-2 space-y-1">
                    <div className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug min-h-[2rem]">
                      {loc.productName}
                    </div>
                    <div className="text-xs font-bold text-blue-600 font-mono-tabular">
                      {eff > 0 ? formatPrice(eff) : t.quoteAvailable}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
