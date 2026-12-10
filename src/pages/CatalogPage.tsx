import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ChevronDown,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Table2,
  TrendingUp,
} from 'lucide-react';
import { db } from '../firebase';
import { isApprovedFirebaseImageUrl } from '../lib/contentSanitizer';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs, type BreadcrumbItem } from '../components/Breadcrumbs';
import { CatalogLoadingExperience } from '../components/CatalogWaitingViews';
import { FilterSidebar } from '../components/FilterSidebar';
import { ProductCard } from '../components/ProductCard';
import { ProductCatalogTable } from '../components/ProductCatalogTable';
import { TrustBar } from '../components/TrustBar';
import { recordSearchTelemetry, updateSeoMeta } from '../lib/analytics';
import { loadRevenueTelemetry } from '../lib/revenueIntelligenceEngine';
import {
  isProductVisibleOnWebsite,
  normalizeFirestoreProduct,
} from '../lib/catalogNormalizer';
import {
  filterProducts,
  getCategoryBreadcrumbs,
  getCategoryRouteUrl,
  matchesSearchQuery,
  sortProducts,
} from '../lib/catalogUtils';
import { buildLocalizedPath, getUiText, translateCategoryName } from '../lib/i18n';
import type { ActiveFilters, Category, Product, SortOption } from '../types/ecommerce';

interface CatalogPageProps {
  mode: 'search' | 'category' | 'directory';
  category?: Category;
  initialQuery?: string;
  initialSort?: SortOption;
}

const SORT_LABELS: Array<{ value: SortOption; label: string }> = [
  { value: 'default', label: 'Default Sorting' },
  { value: 'relevance', label: 'Relevance' },
  { value: 'best_selling', label: 'Best Selling' },
  { value: 'most_popular', label: 'Most Popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'highest_rated', label: 'Highest Rated' },
  { value: 'most_reviewed', label: 'Most Reviewed' },
  { value: 'alphabetical', label: 'Alphabetical (A-Z)' },
  { value: 'featured', label: 'Featured' },
  { value: 'on_sale', label: 'On Sale' },
];

export function CatalogPage({
  mode,
  category,
  initialQuery = '',
  initialSort = 'default',
}: CatalogPageProps) {
  const {
    language,
    catalogLoading,
    activeWebsiteId,
    activeProductsCollection,
    products,
    categories,
    categoryMap,
    brands,
    brandMap,
    cmsState,
    recentSearches,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [queryText, setQueryText] = useState(initialQuery);
  const [sortBy, setSortBy] = useState<SortOption>(initialSort);
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'table'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [expandedDirIds, setExpandedDirIds] = useState<Record<string, boolean>>({});
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [categoryQuickTab, setCategoryQuickTab] = useState<
    'all' | 'featured' | 'new' | 'best_sellers' | 'recently_updated'
  >('all');
  const [searchPlatformTab, setSearchPlatformTab] = useState<
    'products' | 'categories' | 'brands' | 'analytics'
  >('products');
  const [filters, setFilters] = useState<ActiveFilters>({
    brandIds: [],
    stockOnly: false,
    attributes: {},
  });

  const activeFilterCount =
    filters.brandIds.length +
    (filters.stockOnly ? 1 : 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0) +
    Object.values(filters.attributes).reduce((s, arr) => s + arr.length, 0);

  useEffect(() => {
    setQueryText(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setSortBy(initialSort);
  }, [initialSort]);

  // Reset filters when category changes
  useEffect(() => {
    setFilters({ brandIds: [], stockOnly: false, attributes: {} });
    setVisibleLimit(24);
    setCategoryQuickTab('all');
  }, [category?.categoryId]);

  const childCategories = useMemo(() => {
    if (mode === 'directory') {
      return categories.filter((c) => c.level === 1).sort((a, b) => a.sortOrder - b.sortOrder);
    }
    if (!category) return [];
    return categories
      .filter((c) => c.parentCategory === category.categoryId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories, category, mode]);

  const categoryTrail = useMemo(
    () => (category ? getCategoryBreadcrumbs(category, categoryMap) : []),
    [category, categoryMap]
  );

  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    if (mode === 'directory') return [{ label: t.categories }];
    if (mode === 'search') {
      return [{ label: queryText ? `"${queryText}"` : t.liveCatalogTitle }];
    }
    return categoryTrail.map((c) => ({
      label: translateCategoryName(c.categoryId, c.categoryName, language),
      href: getCategoryRouteUrl(c, categoryMap),
    }));
  }, [mode, queryText, categoryTrail, categoryMap, language, t.categories, t.liveCatalogTitle]);

  useEffect(() => {
    if (mode === 'category' && category) {
      updateSeoMeta({
        title: category.seoTitle || category.categoryName,
        description:
          category.seoDescription ||
          category.description ||
          `Browse ${category.categoryName} products, specifications, and live inventory.`,
        canonicalPath: buildLocalizedPath(language, getCategoryRouteUrl(category, categoryMap)),
        language,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: category.categoryName,
          description: category.description || '',
          url: `https://supplies-for-sales.com${buildLocalizedPath(language, getCategoryRouteUrl(category, categoryMap))}`,
        },
      });
    } else if (mode === 'directory') {
      updateSeoMeta({
        title: 'All Categories Directory',
        description:
          'Browse the 4-level category directory across electronics, tools, industrial equipment, appliances, office supplies, and commercial hardware.',
        canonicalPath: buildLocalizedPath(language, '/categories'),
        language,
      });
    } else {
      updateSeoMeta({
        title: queryText ? `Search "${queryText}"` : 'Shop All Products',
        description: 'Filter and compare live products across all departments.',
        canonicalPath: buildLocalizedPath(language, '/search'),
        language,
      });
    }
  }, [mode, category, categoryMap, queryText, language]);

  const [indexedProducts, setIndexedProducts] = useState<Product[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (mode === 'category' && category) {
          const catQ = query(
            collection(db, activeProductsCollection),
            where('categoryPath', 'array-contains', category.categoryId),
            limit(120)
          );
          const snap = await getDocs(catQ);
          if (!cancelled) {
            setIndexedProducts(
              snap.docs
                .map((d) => normalizeFirestoreProduct(d.id, d.data()).product)
                .filter(
                  (p) =>
                    isProductVisibleOnWebsite(p, activeWebsiteId) &&
                    (p.language || 'en').toLowerCase().slice(0, 2) === language
                )
            );
          }
        } else if (mode === 'search' && queryText.trim()) {
          const firstToken = queryText
            .trim()
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .find((t) => t.length >= 2);
          if (!firstToken) return;
          const searchQ = query(
            collection(db, activeProductsCollection),
            where('searchTokens', 'array-contains', firstToken),
            limit(120)
          );
          const snap = await getDocs(searchQ);
          if (!cancelled) {
            setIndexedProducts(
              snap.docs
                .map((d) => normalizeFirestoreProduct(d.id, d.data()).product)
                .filter(
                  (p) =>
                    isProductVisibleOnWebsite(p, activeWebsiteId) &&
                    (p.language || 'en').toLowerCase().slice(0, 2) === language
                )
            );
          }
        } else if (!cancelled) {
          setIndexedProducts([]);
        }
      } catch {
        // keep cached products on transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, category, queryText, activeWebsiteId, activeProductsCollection, language]);

  // Base products scoped by category or search (merged with indexed Firestore results for 100k+ scale)
  const scopedProducts = useMemo(() => {
    const mergedMap = new Map<string, Product>();
    products.forEach((p) => mergedMap.set(p.productId, p));
    indexedProducts.forEach((p) => mergedMap.set(p.productId, p));

    let list = Array.from(mergedMap.values());
    if (mode === 'category' && category) {
      list = list.filter(
        (p) =>
          p.categoryId === category.categoryId ||
          (p.categoryIds || []).includes(category.categoryId) ||
          p.websiteCategory?.[activeWebsiteId] === category.categoryId ||
          p.subcategoryId === category.categoryId ||
          p.departmentId === category.categoryId ||
          p.productTypeId === category.categoryId ||
          (p.categoryPath || []).includes(category.categoryId)
      );
    }
    if (queryText.trim()) {
      list = list.filter((p) => matchesSearchQuery(p, queryText, brandMap, categoryMap));
    }
    return list;
  }, [products, indexedProducts, mode, category, queryText, brandMap, categoryMap, activeWebsiteId]);

  const filteredAndSorted = useMemo(() => {
    let filtered = filterProducts(scopedProducts, filters);
    if (mode === 'category' && categoryQuickTab !== 'all') {
      if (categoryQuickTab === 'featured') {
        const subset = filtered.filter((p) => p.featured || p.homepageFeatured);
        if (subset.length > 0) filtered = subset;
      } else if (categoryQuickTab === 'new') {
        filtered = [...filtered].sort(
          (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
        );
        return filtered;
      } else if (categoryQuickTab === 'best_sellers') {
        filtered = [...filtered].sort(
          (a, b) =>
            Number(b.bestSeller) - Number(a.bestSeller) ||
            (b.reviewCount || 0) - (a.reviewCount || 0)
        );
        return filtered;
      } else if (categoryQuickTab === 'recently_updated') {
        filtered = [...filtered].sort(
          (a, b) =>
            (b.updatedAt?.seconds || b.createdAt?.seconds || 0) -
            (a.updatedAt?.seconds || a.createdAt?.seconds || 0)
        );
        return filtered;
      }
    }
    return sortProducts(filtered, sortBy, queryText);
  }, [scopedProducts, filters, sortBy, queryText, mode, categoryQuickTab]);

  const relatedCategories = useMemo(() => {
    if (mode !== 'category' || !category) return [];
    return categories
      .filter(
        (c) =>
          c.status === 'active' &&
          c.categoryId !== category.categoryId &&
          (c.parentCategory === category.parentCategory || c.level === category.level)
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .slice(0, 6);
  }, [mode, category, categories]);

  const matchingCategories = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return categories
      .filter((c) => c.status === 'active')
      .filter((c) => !q || c.categoryName.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q))
      .slice(0, 24);
  }, [categories, queryText]);

  const matchingBrands = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return brands
      .filter((b) => b.status === 'active')
      .filter((b) => !q || b.brandName.toLowerCase().includes(q) || (b.description || '').toLowerCase().includes(q))
      .slice(0, 24);
  }, [brands, queryText]);

  const searchAnalyticsList = useMemo(() => {
    const telemetry = loadRevenueTelemetry();
    return Object.values(telemetry.searches)
      .sort((a, b) => b.count - a.count)
      .slice(0, 16);
  }, [queryText]);

  useEffect(() => {
    const clean = queryText.trim();
    if (clean.length < 2 || catalogLoading) return;
    const timer = window.setTimeout(() => {
      recordSearchTelemetry(clean, filteredAndSorted.length, language);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [queryText, filteredAndSorted.length, language, catalogLoading]);

  const topBrandsInCategory = useMemo(() => {
    const ids = new Set(scopedProducts.map((p) => p.brandId).filter(Boolean) as string[]);
    return brands.filter((b) => ids.has(b.brandId)).slice(0, 6);
  }, [scopedProducts, brands]);

  const featuredInCategory = useMemo(
    () => scopedProducts.filter((p) => p.featured).slice(0, 4),
    [scopedProducts]
  );

  const contextualFaqs = useMemo(() => {
    if (!category) return [];
    return (cmsState.faqs || [])
      .filter(
        (f) =>
          f.language === language &&
          f.status === 'published' &&
          ((f.scope === 'category' && f.targetId === category.categoryId) ||
            f.scope === 'shipping' ||
            f.scope === 'warranty' ||
            f.scope === 'returns' ||
            f.scope === 'general')
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .slice(0, 4);
  }, [cmsState.faqs, language, category]);

  const categoryGuide = useMemo(() => {
    if (!category) return null;
    return (cmsState.guides || []).find(
      (g) => g.language === language && g.status === 'published' && g.categoryId === category.categoryId
    );
  }, [cmsState.guides, language, category]);

  if (catalogLoading && products.length === 0) {
    return <CatalogLoadingExperience />;
  }

  if (mode === 'directory') {
    return (
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8">
        <Breadcrumbs items={breadcrumbs} />
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {t.categories}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 max-w-2xl">
            {t.featuredCategoriesSub}
          </p>
        </div>

        {childCategories.length === 0 ? (
          <div className="p-8 border border-slate-200 rounded-2xl text-sm text-slate-500">
            No categories have been created in Firestore yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {childCategories.map((l1) => {
              const l2List = categories
                .filter((c) => c.parentCategory === l1.categoryId)
                .sort((a, b) => a.sortOrder - b.sortOrder);
              const l2Ids = new Set(l2List.map((c) => c.categoryId));
              const catProducts = products.filter(
                (p) =>
                  p.categoryId === l1.categoryId ||
                  p.subcategoryId === l1.categoryId ||
                  p.departmentId === l1.categoryId ||
                  (p.categoryPath || []).includes(l1.categoryId) ||
                  l2Ids.has(p.categoryId)
              );
              const featuredPreview = catProducts.slice(0, 2);
              const safeImg =
                l1.image && isApprovedFirebaseImageUrl(l1.image) ? l1.image : '';
              const isExpanded = Boolean(expandedDirIds[l1.categoryId]);
              const l1Title = translateCategoryName(l1.categoryId, l1.categoryName, language);

              return (
                <div
                  key={l1.categoryId}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="p-3.5 sm:p-4 flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => navigate(getCategoryRouteUrl(l1, categoryMap))}
                        className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center"
                      >
                        {safeImg ? (
                          <img
                            src={safeImg}
                            alt={l1Title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FolderOpen className="w-6 h-6 text-blue-600" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate(getCategoryRouteUrl(l1, categoryMap))}
                          className="text-sm sm:text-base font-bold text-slate-900 hover:text-blue-600 text-left block truncate w-full"
                        >
                          {l1Title}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                          {catProducts.length} {t.productsLabel}
                          {l2List.length > 0 ? ` · ${l2List.length} subcategories` : ''}
                        </div>
                        {l1.description && (
                          <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
                            {l1.description}
                          </p>
                        )}
                      </div>

                      {l2List.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-label={`Toggle ${l1Title} subcategories`}
                          onClick={() =>
                            setExpandedDirIds((prev) => ({
                              ...prev,
                              [l1.categoryId]: !prev[l1.categoryId],
                            }))
                          }
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </button>
                      )}
                    </div>

                    {l2List.length > 0 && (
                      <div
                        className={`border-t border-slate-100 bg-slate-50/70 px-3.5 py-2.5 ${
                          isExpanded ? 'block' : 'hidden md:block'
                        }`}
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {l2List.map((l2) => (
                            <button
                              key={l2.categoryId}
                              type="button"
                              onClick={() => navigate(getCategoryRouteUrl(l2, categoryMap))}
                              className="min-h-[36px] px-3 py-1 text-xs font-medium bg-white border border-slate-200 hover:border-blue-600 text-slate-700 hover:text-blue-600 rounded-lg text-left transition-colors"
                            >
                              {translateCategoryName(l2.categoryId, l2.categoryName, language)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {featuredPreview.length > 0 && (
                    <div className="border-t border-slate-100 px-3.5 py-2.5 bg-white space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Featured in {l1Title}
                      </div>
                      <div className="space-y-1">
                        {featuredPreview.map((fp) => (
                          <button
                            key={fp.productId}
                            type="button"
                            onClick={() => navigate(`/product/${fp.slug}`)}
                            className="block w-full text-left text-xs text-slate-700 hover:text-blue-600 truncate"
                          >
                            • {fp.productName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-8 py-2 sm:py-4 pb-16">
      <Breadcrumbs items={breadcrumbs} />

      {/* Category Landing Hero Header */}
      {mode === 'category' && category && (
        <section className="mb-4 sm:mb-6 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-4 sm:p-6 lg:p-8 flex flex-col justify-center space-y-2.5 sm:space-y-3">
            <div className="text-[11px] sm:text-xs font-semibold text-blue-600">
              Level {category.level} · {scopedProducts.length} live {t.productsLabel}
              {category.googleCategoryId ? ` · GMC #${category.googleCategoryId}` : ''}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-slate-900">
              {translateCategoryName(category.categoryId, category.categoryName, language)}
            </h1>
            {category.description && (
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                {category.description}
              </p>
            )}
            {childCategories.length > 0 && (
              <div className="pt-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
                {childCategories.map((sub) => (
                  <button
                    key={sub.categoryId}
                    type="button"
                    onClick={() => navigate(getCategoryRouteUrl(sub, categoryMap))}
                    className="touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 hover:border-blue-600 text-slate-800 rounded-xl transition-colors whitespace-nowrap"
                  >
                    {translateCategoryName(sub.categoryId, sub.categoryName, language)}
                  </button>
                ))}
              </div>
            )}
          </div>
          {category.image && (
            <div className="lg:col-span-4 min-h-[160px] sm:min-h-[200px] bg-slate-100">
              <img
                src={category.image}
                alt={translateCategoryName(category.categoryId, category.categoryName, language)}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </section>
      )}

      {/* Category Collection Tabs: All / Featured / New / Best Sellers / Recently Updated */}
      {mode === 'category' && category && (
        <div className="mb-4 sm:mb-6 flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
          {(
            [
              { id: 'all', label: `All (${scopedProducts.length})` },
              { id: 'featured', label: 'Featured' },
              { id: 'new', label: 'New Products' },
              { id: 'best_sellers', label: 'Best Sellers' },
              { id: 'recently_updated', label: 'Recently Updated' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryQuickTab(tab.id)}
              className={`touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                categoryQuickTab === tab.id
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {mode === 'search' && (
        <div className="mb-4 sm:mb-6 space-y-3 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
            <div>
              <h1 className="font-display text-xl sm:text-3xl font-bold text-slate-900">
                {queryText ? `"${queryText}"` : t.liveCatalogTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {filteredAndSorted.length} {t.productsLabel} · {matchingCategories.length} categories ·{' '}
                {matchingBrands.length} brands · EUR (€)
              </p>
            </div>
            <div className="relative w-full sm:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Search Platform Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap border-b border-slate-200 pb-3">
            {(
              [
                { id: 'products', label: `Products (${filteredAndSorted.length})` },
                { id: 'categories', label: `Categories (${matchingCategories.length})` },
                { id: 'brands', label: `Brands (${matchingBrands.length})` },
                { id: 'analytics', label: `Search Insights` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSearchPlatformTab(tab.id)}
                className={`touch-snap-start shrink-0 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                  searchPlatformTab === tab.id
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {searchPlatformTab === 'categories' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 py-2">
              {matchingCategories.map((c) => {
                const count = products.filter(
                  (p) => p.categoryId === c.categoryId || (p.categoryPath || []).includes(c.categoryId)
                ).length;
                return (
                  <button
                    key={c.categoryId}
                    type="button"
                    onClick={() => navigate(getCategoryRouteUrl(c, categoryMap))}
                    className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-4 text-left transition-colors"
                  >
                    <div className="text-sm font-bold text-slate-900">
                      {translateCategoryName(c.categoryId, c.categoryName, language)}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
                      Level {c.level} · {count} {t.productsLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {searchPlatformTab === 'brands' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 py-2">
              {matchingBrands.map((b) => {
                const count = products.filter((p) => p.brandId === b.brandId).length;
                return (
                  <button
                    key={b.brandId}
                    type="button"
                    onClick={() => navigate(`/brand/${b.slug}`)}
                    className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-4 text-left transition-colors"
                  >
                    <div className="text-sm font-bold text-slate-900">{b.brandName}</div>
                    <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
                      {count} {t.productsLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {searchPlatformTab === 'analytics' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 py-2">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  <span>Popular & Trending Searches</span>
                </div>
                {searchAnalyticsList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Search queries will appear here automatically as customers search the live catalog.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {searchAnalyticsList.map((entry) => (
                      <div
                        key={entry.normalizedQuery || entry.query}
                        className="flex items-center justify-between text-xs border-b border-slate-100 pb-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQueryText(entry.query);
                            setSearchPlatformTab('products');
                          }}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          "{entry.query}"
                        </button>
                        <span className="font-mono-tabular text-slate-500">
                          {entry.count} searches · {entry.lastResultCount} results
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="text-sm font-bold text-slate-900">Your Recent Searches</div>
                {recentSearches.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent searches in this session yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => {
                          setQueryText(term);
                          setSearchPlatformTab('products');
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded-lg"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Brands Strip for Category */}
      {mode === 'category' && topBrandsInCategory.length > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-3 pb-6 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-500">Top Brands:</span>
          {topBrandsInCategory.map((b) => (
            <button
              key={b.brandId}
              type="button"
              onClick={() => navigate(`/brand/${b.slug}`)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
            >
              {b.brandName}
            </button>
          ))}
        </div>
      )}

      {/* Mobile Sticky Filter & Sort Bar (compact single-row to respect mobile viewport budget) */}
      <div className="lg:hidden sticky top-14 z-30 bg-white/95 backdrop-blur-md border-y border-slate-200 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2 mb-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl min-h-[40px] shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>

          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="flex-1 min-w-0 px-2.5 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white min-h-[40px]"
          >
            {SORT_LABELS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
            className="min-w-[40px] min-h-[40px] border border-slate-200 rounded-xl bg-slate-50 text-slate-700 flex items-center justify-center shrink-0"
          >
            {viewMode === 'grid' ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* One-Hand Quick Filter Rail (scrolls cleanly with content) */}
      <div className="lg:hidden mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x -mx-3 px-3 sm:-mx-4 sm:px-4">
          <button
            type="button"
            onClick={() => setFilters((prev) => ({ ...prev, stockOnly: !prev.stockOnly }))}
            className={`shrink-0 min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border transition-colors ${
              filters.stockOnly
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            In Stock Only
          </button>
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'on_sale' ? 'default' : 'on_sale'))}
            className={`shrink-0 min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border transition-colors ${
              sortBy === 'on_sale'
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            On Sale
          </button>
          <span className="shrink-0 text-xs text-slate-500 font-mono-tabular pl-1">
            {filteredAndSorted.length} items
          </span>
      </div>

      {/* Main Catalog Split */}
      <div className="flex gap-8 items-start">
        <FilterSidebar
          products={scopedProducts}
          filters={filters}
          onChange={setFilters}
          mobileOpen={mobileFiltersOpen}
          onMobileClose={() => setMobileFiltersOpen(false)}
        />

        <div className="flex-1 min-w-0 space-y-6">
          {/* Desktop Toolbar */}
          <div className="hidden lg:flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="text-sm text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">{filteredAndSorted.length}</span>{' '}
              {t.productsLabel}
            </div>

            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-500">{t.sortBy}</label>
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
              >
                {SORT_LABELS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md ${
                    viewMode === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-md ${
                    viewMode === 'list' ? 'bg-slate-900 text-white' : 'text-slate-500'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Table view"
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-md ${
                    viewMode === 'table' ? 'bg-slate-900 text-white' : 'text-slate-500'
                  }`}
                >
                  <Table2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {filteredAndSorted.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">No matching products</h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Adjust your search keywords or active filters to see available Firestore products.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQueryText('');
                  setFilters({ brandIds: [], stockOnly: false, attributes: {} });
                }}
                className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
              >
                Clear Filters
              </button>
            </div>
          ) : viewMode === 'table' ? (
            <ProductCatalogTable
              products={filteredAndSorted}
              showControls={false}
              defaultPageSize={50}
            />
          ) : (
            <>
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-5'
                    : 'space-y-3 sm:space-y-4'
                }
              >
                {filteredAndSorted.slice(0, visibleLimit).map((product) => (
                  <ProductCard key={product.productId} product={product} viewMode={viewMode} />
                ))}
              </div>

              {filteredAndSorted.length > visibleLimit && (
                <div className="pt-6 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 24)}
                    className="px-6 py-2.5 border border-slate-200 hover:border-slate-300 text-sm font-semibold text-slate-800 rounded-lg"
                  >
                    Load More Products ({filteredAndSorted.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )}

          {/* Category Landing Page Featured, FAQ & SEO Content Area */}
          {mode === 'category' && category && (
            <div className="pt-12 border-t border-slate-200 space-y-10">
              {featuredInCategory.length > 0 && (
                <section className="space-y-4">
                  <h2 className="text-xl font-bold text-slate-900">
                    {t.homepageFeatured} — {translateCategoryName(category.categoryId, category.categoryName, language)}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {featuredInCategory.map((p) => (
                      <ProductCard key={p.productId} product={p} />
                    ))}
                  </div>
                </section>
              )}

              <section className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-slate-50 border border-slate-200 rounded-xl p-6 sm:p-8">
                <div className="space-y-3">
                  <h2 className="text-lg font-bold text-slate-900">
                    {categoryGuide ? categoryGuide.title : `Buying Guide: ${category.categoryName}`}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {categoryGuide?.excerpt ||
                      category.description ||
                      `All ${category.categoryName.toLowerCase()} products synchronize stock levels, pricing, and technical attributes directly from live catalog records. Filter by brand, availability, and specifications above or request a commercial bulk quotation from any product page.`}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(categoryGuide ? `/guide/${categoryGuide.slug}` : '/guides')
                    }
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    {categoryGuide ? 'Read Full Buying Guide →' : 'Explore Buying Guides →'}
                  </button>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">Frequently Asked Questions</h3>
                    <button
                      type="button"
                      onClick={() => navigate('/faq')}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      All FAQs
                    </button>
                  </div>
                  <div className="space-y-3 text-xs text-slate-600">
                    {contextualFaqs.length > 0 ? (
                      contextualFaqs.map((faq) => (
                        <div key={faq.faqId}>
                          <div className="font-semibold text-slate-900">{faq.question}</div>
                          <p className="mt-0.5">{faq.answer}</p>
                        </div>
                      ))
                    ) : (
                      <>
                        <div>
                          <div className="font-semibold text-slate-900">
                            Are {category.categoryName} stock counts updated in real time?
                          </div>
                          <p>Yes. Inventory balances reflect live Firestore warehouse records.</p>
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">
                            Can businesses request bulk quotes?
                          </div>
                          <p>Yes. Any item can be added to a formal quotation from your cart or PDP.</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>

              {relatedCategories.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-lg font-bold text-slate-900">Related Categories</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {relatedCategories.map((rc) => (
                      <button
                        key={rc.categoryId}
                        type="button"
                        onClick={() => navigate(getCategoryRouteUrl(rc, categoryMap))}
                        className="p-3 bg-white border border-slate-200 hover:border-blue-500 rounded-xl text-left transition-colors"
                      >
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {translateCategoryName(rc.categoryId, rc.categoryName, language)}
                        </div>
                        <div className="text-[11px] text-blue-600 mt-0.5">Browse →</div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      <TrustBar variant="full" className="rounded-xl border border-slate-200" />
    </div>
  );
}
