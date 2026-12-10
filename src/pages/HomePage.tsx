import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Database,
  LayoutGrid,
  List,
  RefreshCw,
  Table2,
} from 'lucide-react';
import { db } from '../firebase';
import { useStore } from '../context/StoreContext';
import { CatalogLoadingExperience } from '../components/CatalogWaitingViews';
import { ProductCard } from '../components/ProductCard';
import { ProductCatalogTable } from '../components/ProductCatalogTable';
import { DepartmentDiscoverySection } from '../components/home/DepartmentDiscoverySection';
import { FlashDealsSection } from '../components/home/FlashDealsSection';
import { MarketplaceShowcaseSections } from '../components/home/MarketplaceShowcaseSections';
import { MobileHomeDiscoveryStrip } from '../components/home/MobileHomeDiscoveryStrip';
import { TrustGuidesNewsletterSection } from '../components/home/TrustGuidesNewsletterSection';
import { updateSeoMeta } from '../lib/analytics';
import { getHomepageSectionsForLanguage } from '../lib/cmsFirestoreService';
import { getCategoryRouteUrl } from '../lib/catalogUtils';
import { buildLocalizedPath, buildLocalizedProductPath, getUiText } from '../lib/i18n';
import {
  buildCanonicalUrl,
  buildLanguageHomeUrl,
  CANONICAL_SITE_ORIGIN,
  normalizeStoreBrandName,
  normalizeSupportEmail,
} from '../lib/siteIdentity';
import type { HomepageSectionEntity } from '../types/cms';
import type { Review } from '../types/ecommerce';

export function HomePage() {
  const {
    language,
    activeDatabaseId,
    switchFirestoreDatabase,
    activeProductsCollection,
    switchProductsCollection,
    storageProductGroups,
    storageScanLoading,
    firestoreProductCount,
    isStorageCatalogActive,
    connectStorageProductsToFirestore,
    catalogLoading,
    allProducts,
    products,
    categories,
    categoryMap,
    settings,
    cmsState,
    isAdmin,
    isStaff,
    signIn,
    setLanguage,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const languageCounts = allProducts.reduce<Record<string, number>>((acc, p) => {
    const code = (p.language || p.languageCode || 'en').toLowerCase().slice(0, 2);
    acc[code] = (acc[code] || 0) + 1;
    return acc;
  }, {});

  const [approvedReviews, setApprovedReviews] = useState<Review[]>([]);
  const [dbIdInput, setDbIdInput] = useState(activeDatabaseId);
  const [collectionInput, setCollectionInput] = useState(activeProductsCollection);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [showConnectorForm, setShowConnectorForm] = useState(false);
  const [visibleCatalogCount, setVisibleCatalogCount] = useState(16);
  const [catalogViewMode, setCatalogViewMode] = useState<'grid' | 'list' | 'table'>('grid');

  const activeSections = getHomepageSectionsForLanguage(cmsState, language).filter(
    (s) => s.enabled && s.status === 'published'
  );
  const showcaseKeys = new Set([
    'trending_products',
    'new_arrivals',
    'best_sellers',
    'personalized_discovery',
    'category_showcases',
    'featured_brands',
  ]);
  const firstShowcaseKey = activeSections.find((s) => showcaseKeys.has(s.sectionKey))?.sectionKey;

  useEffect(() => {
    setCollectionInput(activeProductsCollection);
  }, [activeProductsCollection]);

  const handleAdminSignIn = async () => {
    setSyncError('');
    setSyncMessage('');
    try {
      await signIn();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleConnectSource = (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError('');
    setSyncMessage('');
    const cleanDb = dbIdInput.trim() || '(default)';
    const cleanCol = collectionInput.trim() || 'products';
    if (cleanCol !== activeProductsCollection) {
      switchProductsCollection(cleanCol);
    }
    if (cleanDb !== activeDatabaseId) {
      switchFirestoreDatabase(cleanDb);
      return;
    }
    setSyncMessage(`Listening to ${cleanDb} / ${cleanCol} in petsnow-aa844.`);
  };

  const handleSyncStorageCatalog = async (status: 'active' | 'pending_review') => {
    setSyncing(true);
    setSyncError('');
    setSyncMessage('');
    try {
      const res = await connectStorageProductsToFirestore(status);
      setSyncMessage(
        `Synced ${res.created} new product(s) and updated ${res.updated} image record(s) into Firestore (${activeProductsCollection}).`
      );
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Unable to write to Firestore. Ensure you are signed in as Administrator.'
      );
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    const origin = CANONICAL_SITE_ORIGIN;
    const homeUrl = buildLanguageHomeUrl(language);
    const categoryItems = categories
      .filter((c) => c.status === 'active')
      .slice(0, 8)
      .map((c, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: c.categoryName,
        url: buildCanonicalUrl(buildLocalizedPath(language, getCategoryRouteUrl(c, categoryMap))),
      }));

    const featuredProductSchemas = products.slice(0, 4).map((p) => ({
      '@type': 'Product',
      name: p.productName,
      sku: p.sku,
      ...(p.mainImage ? { image: p.mainImage } : {}),
      url: buildCanonicalUrl(buildLocalizedProductPath(language, p.slug)),
      ...(p.price > 0
        ? {
            offers: {
              '@type': 'Offer',
              priceCurrency: p.currency || 'EUR',
              price: (p.salePrice && p.salePrice > 0 && p.salePrice < p.price
                ? p.salePrice
                : p.price
              ).toFixed(2),
              availability:
                p.stockQuantity > 0
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
            },
          }
        : {}),
    }));

    updateSeoMeta({
      title:
        settings?.seoDefaults?.defaultTitle?.replace(/supplies-for-sales\.com/gi, 'Supplies For Sales') ||
        'Enterprise Marketplace & Online Store',
      description:
        settings?.seoDefaults?.defaultDescription?.replace(/supplies-for-sales\.com/gi, 'Supplies For Sales') ||
        'Shop electronics, tools, industrial equipment, office supplies, and commercial products with live inventory.',
      canonicalPath: `/${language}/`,
      language,
      image: products.find((p) => Boolean(p.mainImage))?.mainImage || undefined,
      ogType: 'website',
      jsonLd: [
        {
          '@type': 'Organization',
          name: normalizeStoreBrandName(settings?.companyName),
          url: origin,
          email: normalizeSupportEmail(settings?.supportEmail),
        },
        {
          '@type': 'WebSite',
          name: normalizeStoreBrandName(settings?.companyName),
          url: origin,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${origin}/${language}/search?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              url: homeUrl,
            },
          ],
        },
        ...(categoryItems.length > 0
          ? [
              {
                '@type': 'ItemList',
                name: 'Featured Marketplace Categories',
                itemListElement: categoryItems,
              },
            ]
          : []),
        ...featuredProductSchemas,
      ],
    });
  }, [settings, categories, categoryMap, products, language]);

  useEffect(() => {
    const revQ = query(
      collection(db, 'reviews'),
      where('approved', '==', true),
      limit(6)
    );
    const unsub = onSnapshot(
      revQ,
      (snap) => {
        setApprovedReviews(snap.docs.map((d) => ({ ...(d.data() as Review), reviewId: d.id })));
      },
      () => setApprovedReviews([])
    );
    return unsub;
  }, []);

  const renderSection = (section: HomepageSectionEntity) => {
    const videoCard = section.promoVideoUrl ? (
      <div className="mb-4 rounded-xl overflow-hidden border border-slate-200 bg-slate-950 max-w-2xl">
        <video
          src={section.promoVideoUrl}
          controls
          preload="metadata"
          className="w-full max-h-64 object-contain"
        />
      </div>
    ) : null;

    switch (section.sectionKey) {
      case 'featured_categories':
        return (
          <div key={section.sectionId}>
            {videoCard}
            <DepartmentDiscoverySection />
          </div>
        );
      case 'flash_deals':
        return (
          <div key={section.sectionId}>
            {videoCard}
            <FlashDealsSection />
          </div>
        );
      case 'trending_products':
      case 'new_arrivals':
      case 'best_sellers':
      case 'personalized_discovery':
      case 'category_showcases':
      case 'featured_brands':
        if (section.sectionKey !== firstShowcaseKey) return null;
        return (
          <div key={section.sectionId}>
            {videoCard}
            <MarketplaceShowcaseSections />
          </div>
        );
      case 'catalog_matrix':
        if (products.length === 0) return null;
        return (
          <section key={section.sectionId} className="space-y-6">
            {videoCard}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {section.title || t.liveCatalogTitle} ({products.length} {t.productsLabel})
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {section.subtitle || t.commercialTableSubtitle} ({activeProductsCollection})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center border border-slate-200 rounded-lg p-0.5 bg-white">
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('grid')}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      catalogViewMode === 'grid'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>{t.cards}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('table')}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      catalogViewMode === 'table'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>{t.table}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCatalogViewMode('list')}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      catalogViewMode === 'list'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>{t.list}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/search')}
                  className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
                >
                  {t.openFullCatalog}
                </button>
              </div>
            </div>

            {catalogViewMode === 'table' ? (
              <ProductCatalogTable products={products} defaultPageSize={25} />
            ) : (
              <>
                <div
                  className={
                    catalogViewMode === 'grid'
                      ? 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5'
                      : 'space-y-4'
                  }
                >
                  {products.slice(0, visibleCatalogCount).map((p) => (
                    <ProductCard key={p.productId} product={p} viewMode={catalogViewMode} />
                  ))}
                </div>

                {products.length > visibleCatalogCount && (
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCatalogCount((c) => c + 24)}
                      className="min-h-[44px] px-6 py-2.5 border border-slate-200 hover:border-slate-300 bg-white text-sm font-semibold text-slate-900 rounded-lg transition-colors"
                    >
                      {t.showMore} ({products.length - visibleCatalogCount} {t.remaining})
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleCatalogCount(products.length)}
                      className="min-h-[44px] px-6 py-2.5 border border-slate-200 hover:border-slate-300 bg-slate-50 text-sm font-semibold text-slate-800 rounded-lg transition-colors"
                    >
                      {t.loadAllProducts} ({products.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/search')}
                      className="min-h-[44px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors"
                    >
                      {t.browseWithFilters}
                    </button>
                  </div>
                )}
              </>
            )}

            {catalogViewMode !== 'table' && (
              <div className="pt-6">
                <ProductCatalogTable
                  products={products}
                  title={t.commercialTableTitle}
                  subtitle={t.commercialTableSubtitle}
                  defaultPageSize={25}
                />
              </div>
            )}
          </section>
        );
      case 'trust_and_reviews':
        return (
          <TrustGuidesNewsletterSection
            key={section.sectionId}
            approvedReviews={approvedReviews}
            showTrust
            showGuides={false}
            showNewsletter={false}
          />
        );
      case 'buying_guides':
        return (
          <TrustGuidesNewsletterSection
            key={section.sectionId}
            approvedReviews={approvedReviews}
            showTrust={false}
            showGuides
            showNewsletter={false}
          />
        );
      case 'newsletter':
        return (
          <TrustGuidesNewsletterSection
            key={section.sectionId}
            approvedReviews={approvedReviews}
            showTrust={false}
            showGuides={false}
            showNewsletter
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="bg-white">
      {/* Mobile-First Instant Discovery Strip (Search, Voice, Swipeable Categories, Recently Viewed / Trending) */}
      <MobileHomeDiscoveryStrip />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-8 py-5 sm:py-8 space-y-10 sm:space-y-14">
        {/* Language-isolated catalog notice when active language has 0 products yet */}
        {!catalogLoading && allProducts.length > 0 && products.length === 0 && (
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">
                No {language.toUpperCase()} Products Published in Firestore Yet
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                {allProducts.length} live Firestore products are isolated to their native languages so storefronts never mix languages. Switch to a populated language catalog below:
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(languageCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([langCode, count]) => (
                  <button
                    key={langCode}
                    type="button"
                    onClick={() => setLanguage(langCode as typeof language)}
                    className="px-4 py-2 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-600 text-slate-900 text-xs font-semibold rounded-lg transition-colors font-mono-tabular"
                  >
                    {langCode.toUpperCase()} ({count} {t.productsLabel})
                  </button>
                ))}
            </div>
          </section>
        )}

        {/* Source Status & Optional Firestore Persist Bar (only when Firestore collection has 0 docs yet) */}
        {!catalogLoading && (allProducts.length === 0 || firestoreProductCount === 0) && (
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 font-mono-tabular">
                  <Database className="w-4 h-4 shrink-0" />
                  <span>
                    petsnow-aa844 · Database: {activeDatabaseId} · Collection: {activeProductsCollection}
                    {isStorageCatalogActive
                      ? ` · Serving ${products.length} Live Products from Storage (/products/)`
                      : storageScanLoading
                      ? ' · Scanning Storage /products/...'
                      : ''}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600">
                  {isStorageCatalogActive
                    ? `All ${products.length} live product SKU folders and images from petsnow-aa844 Storage (/products/) are connected and browsable below. Sign in as Admin to save these records directly into Firestore or switch database/collection.`
                    : 'No active product documents or Storage assets were detected on the selected source yet. Switch Firestore Database ID or Collection below.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {storageProductGroups.length > 0 && (isAdmin || isStaff) ? (
                  <>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => handleSyncStorageCatalog('active')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      <span>
                        {syncing
                          ? 'Saving to Firestore...'
                          : `Save ${storageProductGroups.length} Products to Firestore`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/admin')}
                      className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Admin Console
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleAdminSignIn()}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    Sign In as Admin to Persist to Firestore
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowConnectorForm((v) => !v)}
                  className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
                >
                  {showConnectorForm ? 'Hide Source Options' : 'Switch DB / Collection'}
                </button>
              </div>
            </div>

            {showConnectorForm && (
              <form
                onSubmit={handleConnectSource}
                className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Firestore Database ID
                  </label>
                  <input
                    type="text"
                    value={dbIdInput}
                    onChange={(e) => setDbIdInput(e.target.value)}
                    placeholder="(default)"
                    className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Products Collection Path
                  </label>
                  <input
                    type="text"
                    value={collectionInput}
                    onChange={(e) => setCollectionInput(e.target.value)}
                    placeholder="products"
                    className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-white text-slate-900"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    Connect Source
                  </button>
                </div>
              </form>
            )}

            {syncMessage && (
              <div className="p-3 bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium rounded-lg">
                {syncMessage}
              </div>
            )}
            {syncError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs font-medium rounded-lg">
                {syncError}
              </div>
            )}
          </section>
        )}

        {/* Waiting State while catalog hydrates from Storage & Firestore */}
        {catalogLoading && <CatalogLoadingExperience />}

        {/* Dynamically Ordered & Toggled Homepage CMS Sections */}
        {activeSections.map((section) => renderSection(section))}
      </div>
    </div>
  );
}
