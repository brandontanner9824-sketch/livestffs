import { useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { CatalogLoadingExperience } from '../components/CatalogWaitingViews';
import { ProductCard } from '../components/ProductCard';
import { TrustBar } from '../components/TrustBar';
import { updateSeoMeta } from '../lib/analytics';
import { getCategoryRouteUrl } from '../lib/catalogUtils';
import { buildLocalizedPath, getUiText, translateCategoryName } from '../lib/i18n';

export function BrandsPage({ slug }: { slug?: string }) {
  const { language, catalogLoading, brands, products, allVisibleOrders, categoryMap, navigate } =
    useStore();
  const t = getUiText(language);
  const [brandTab, setBrandTab] = useState<'all' | 'popular' | 'newest' | 'top_selling'>('all');

  const activeBrand = useMemo(
    () => (slug ? brands.find((b) => b.slug === slug) : undefined),
    [brands, slug]
  );

  const brandProducts = useMemo(() => {
    if (!activeBrand) return [];
    return products.filter((p) => p.brandId === activeBrand.brandId);
  }, [products, activeBrand]);

  const brandSalesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const order of allVisibleOrders) {
      for (const item of order.items || []) {
        map.set(item.productId, (map.get(item.productId) || 0) + (item.quantity || 1));
      }
    }
    return map;
  }, [allVisibleOrders]);

  const displayedBrandProducts = useMemo(() => {
    const list = [...brandProducts];
    if (brandTab === 'popular') {
      return list.sort((a, b) => {
        const aScore =
          (a.bestSeller ? 5 : 0) +
          (a.trending ? 4 : 0) +
          (a.featured ? 2 : 0) +
          (a.averageRating || 0) * 2 +
          (a.reviewCount || 0);
        const bScore =
          (b.bestSeller ? 5 : 0) +
          (b.trending ? 4 : 0) +
          (b.featured ? 2 : 0) +
          (b.averageRating || 0) * 2 +
          (b.reviewCount || 0);
        return bScore - aScore;
      });
    }
    if (brandTab === 'newest') {
      return list.sort(
        (a, b) =>
          (b.createdAt?.seconds || b.updatedAt?.seconds || 0) -
          (a.createdAt?.seconds || a.updatedAt?.seconds || 0)
      );
    }
    if (brandTab === 'top_selling') {
      return list.sort(
        (a, b) =>
          (brandSalesMap.get(b.productId) || 0) - (brandSalesMap.get(a.productId) || 0) ||
          Number(b.bestSeller) - Number(a.bestSeller)
      );
    }
    return list;
  }, [brandProducts, brandTab, brandSalesMap]);

  const brandCategories = useMemo(() => {
    if (!activeBrand) return [];
    const catIds = new Set<string>(activeBrand.categoryIds || []);
    brandProducts.forEach((p) => catIds.add(p.categoryId));
    return Array.from(catIds)
      .map((id) => categoryMap.get(id))
      .filter(Boolean) as NonNullable<ReturnType<typeof categoryMap.get>>[];
  }, [activeBrand, brandProducts, categoryMap]);

  const relatedBrands = useMemo(() => {
    if (!activeBrand) return [];
    const activeCats = new Set(brandCategories.map((c) => c.categoryId));
    return brands
      .filter((b) => b.brandId !== activeBrand.brandId)
      .sort((a, b) => {
        const aOverlap = (a.categoryIds || []).filter((id) => activeCats.has(id)).length;
        const bOverlap = (b.categoryIds || []).filter((id) => activeCats.has(id)).length;
        return bOverlap - aOverlap;
      })
      .slice(0, 6);
  }, [activeBrand, brands, brandCategories]);

  useEffect(() => {
    if (activeBrand) {
      updateSeoMeta({
        title: activeBrand.seoTitle || `${activeBrand.brandName} Official Store`,
        description:
          activeBrand.seoDescription ||
          activeBrand.description ||
          `Shop genuine ${activeBrand.brandName} products.`,
        canonicalPath: buildLocalizedPath(language, `/brand/${activeBrand.slug}`),
        language,
      });
    } else {
      updateSeoMeta({
        title: `${t.brands} Directory`,
        description: 'Explore authorized manufacturers and enterprise brands.',
        canonicalPath: buildLocalizedPath(language, '/brands'),
        language,
      });
    }
  }, [activeBrand, t.brands, language]);

  if (catalogLoading && brands.length === 0) {
    return <CatalogLoadingExperience />;
  }

  if (slug && !activeBrand) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10 space-y-6">
        <Breadcrumbs items={[{ label: 'Brands', href: '/brands' }, { label: 'Not Found' }]} />
        <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h1 className="text-xl font-bold text-slate-900">Brand not found</h1>
          <p className="text-sm text-slate-500">
            This brand may be inactive or not yet created in Firestore.
          </p>
          <button
            type="button"
            onClick={() => navigate('/brands')}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Back to Brand Directory
          </button>
        </div>
      </div>
    );
  }

  if (activeBrand) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-10">
        <Breadcrumbs
          items={[
            { label: 'Brands', href: '/brands' },
            { label: activeBrand.brandName },
          ]}
        />

        {/* Brand Banner & Info */}
        <section className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
          {activeBrand.banner && (
            <div className="h-48 sm:h-64 bg-slate-100 border-b border-slate-200 overflow-hidden">
              <img
                src={activeBrand.banner}
                alt={activeBrand.brandName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              {activeBrand.logo && (
                <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 p-2 flex items-center justify-center shrink-0">
                  <img
                    src={activeBrand.logo}
                    alt={activeBrand.brandName}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              )}
              <div className="space-y-2">
                <h1 className="font-display text-3xl font-bold text-slate-900">
                  {activeBrand.brandName}
                </h1>
                {activeBrand.description && (
                  <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
                    {activeBrand.description}
                  </p>
                )}
                {brandCategories.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {brandCategories.map((cat) => (
                      <button
                        key={cat.categoryId}
                        type="button"
                        onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                        className="px-3 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                      >
                        {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {activeBrand.website && (
              <a
                href={activeBrand.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <span>Official Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </section>

        {/* Brand Products with Live Collection Tabs */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900">
              {activeBrand.brandName} Catalog ({brandProducts.length})
            </h2>
            {brandProducts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Products' },
                    { id: 'popular', label: 'Most Popular' },
                    { id: 'newest', label: 'Newest' },
                    { id: 'top_selling', label: 'Top Selling' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBrandTab(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      brandTab === tab.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {brandProducts.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              No active products are currently assigned to {activeBrand.brandName}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {displayedBrandProducts.map((p) => (
                <ProductCard key={p.productId} product={p} />
              ))}
            </div>
          )}
        </section>

        {/* Brand FAQs & Related Brands */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-8 border-t border-slate-200">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              {activeBrand.brandName} — Frequently Asked Questions
            </h2>
            <div className="space-y-3 text-xs text-slate-600">
              <div>
                <div className="font-semibold text-slate-900">
                  Are all {activeBrand.brandName} products verified for warranty and authenticity?
                </div>
                <p className="mt-0.5">
                  Yes. Every {activeBrand.brandName} SKU listed is verified against live catalog records and supported with invoice documentation.
                </p>
              </div>
              <div>
                <div className="font-semibold text-slate-900">
                  Can trade buyers request commercial bulk pricing on {activeBrand.brandName}?
                </div>
                <p className="mt-0.5">
                  Yes. Add items to your quotation directly from any product page to receive a formal B2B quote.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Related Brands</h2>
              <button
                type="button"
                onClick={() => navigate('/brands')}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                All Brands →
              </button>
            </div>
            {relatedBrands.length === 0 ? (
              <p className="text-xs text-slate-500">Explore our full brand directory for more manufacturers.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {relatedBrands.map((rb) => (
                  <button
                    key={rb.brandId}
                    type="button"
                    onClick={() => navigate(`/brand/${rb.slug}`)}
                    className="p-3 border border-slate-200 rounded-lg text-left hover:border-blue-500 hover:bg-slate-50 transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-900 truncate">{rb.brandName}</div>
                    <div className="text-[11px] text-blue-600 mt-0.5">View Store</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <TrustBar variant="compact" />
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-8">
      <Breadcrumbs items={[{ label: t.brandsDirectory }]} />
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900">{t.brandsDirectory}</h1>
        <p className="text-sm text-slate-600 mt-1">{t.featuredBrandsSub}</p>
      </div>

      {brands.length === 0 ? (
        <div className="border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          No brands published in Firestore yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {brands.map((brand) => {
            const count = products.filter((p) => p.brandId === brand.brandId).length;
            return (
              <button
                key={brand.brandId}
                type="button"
                onClick={() => navigate(`/brand/${brand.slug}`)}
                className="text-left bg-white border border-slate-200 rounded-xl p-6 hover:border-blue-600/50 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {brand.logo && (
                    <img
                      src={brand.logo}
                      alt={brand.brandName}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-10 w-auto object-contain"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">{brand.brandName}</h2>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      {count} SKUs
                    </span>
                  </div>
                  {brand.description && (
                    <p className="text-xs text-slate-600 line-clamp-3">{brand.description}</p>
                  )}
                </div>
                <span className="text-xs font-semibold text-blue-600">View Brand Store →</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
