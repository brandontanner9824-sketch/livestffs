/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { lazy, Suspense, useEffect, useMemo } from 'react';
import { ShieldCheck, QrCode, CheckCircle2, AlertTriangle } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileSearchOverlay } from './components/MobileSearchOverlay';
import { CartDrawer } from './components/CartDrawer';
import { QuickViewModal } from './components/QuickViewModal';
import { StoreProvider, useStore } from './context/StoreContext';
import { HomePage } from './pages/HomePage';
import { CatalogLoadingExperience } from './components/CatalogWaitingViews';
import {
  extractProductSlugFromLocalizedSegment,
  stripLanguagePrefix,
} from './lib/i18n';
import {
  DOCUMENT_TYPE_LABELS,
  loadEnterpriseDocuments,
  openEnterpriseDocumentPrint,
} from './lib/documentPlatform';
import { resolveUrlRedirect } from './lib/productionDataProtection';
import type { SortOption } from './types/ecommerce';

// Route-level code splitting for fast mobile initial load & lower JS parse overhead
const CatalogPage = lazy(() =>
  import('./pages/CatalogPage').then((m) => ({ default: m.CatalogPage }))
);
const BrandsPage = lazy(() =>
  import('./pages/BrandsPage').then((m) => ({ default: m.BrandsPage }))
);
const ProductDetailPage = lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const CheckoutPage = lazy(() =>
  import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const WishlistPage = lazy(() =>
  import('./pages/CustomerPortalPages').then((m) => ({ default: m.WishlistPage }))
);
const ComparePage = lazy(() =>
  import('./pages/CustomerPortalPages').then((m) => ({ default: m.ComparePage }))
);
const OrdersPage = lazy(() =>
  import('./pages/CustomerPortalPages').then((m) => ({ default: m.OrdersPage }))
);
const AccountPage = lazy(() =>
  import('./pages/CustomerPortalPages').then((m) => ({ default: m.AccountPage }))
);
const InfoPage = lazy(() =>
  import('./pages/InfoPages').then((m) => ({ default: m.InfoPage }))
);
const ContentHubPage = lazy(() =>
  import('./pages/ContentHubPages').then((m) => ({ default: m.ContentHubPage }))
);
const DealsPromotionsPage = lazy(() =>
  import('./pages/ContentHubPages').then((m) => ({ default: m.DealsPromotionsPage }))
);
const DynamicFaqPage = lazy(() =>
  import('./pages/ContentHubPages').then((m) => ({ default: m.DynamicFaqPage }))
);
const EditorialDetailPage = lazy(() =>
  import('./pages/ContentHubPages').then((m) => ({ default: m.EditorialDetailPage }))
);
const AdminDashboard = lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const BecomeSellerPage = lazy(() =>
  import('./pages/SellerPortalPages').then((m) => ({ default: m.BecomeSellerPage }))
);
const DynamicCmsPage = lazy(() =>
  import('./pages/SellerPortalPages').then((m) => ({ default: m.DynamicCmsPage }))
);
const SellerPortalPage = lazy(() =>
  import('./pages/SellerPortalPages').then((m) => ({ default: m.SellerPortalPage }))
);
const VendorDirectoryPage = lazy(() =>
  import('./pages/SellerPortalPages').then((m) => ({ default: m.VendorDirectoryPage }))
);
const VendorStorefrontPage = lazy(() =>
  import('./pages/SellerPortalPages').then((m) => ({ default: m.VendorStorefrontPage }))
);
const NewArrivalsPage = lazy(() =>
  import('./pages/LiveCollectionPages').then((m) => ({ default: m.NewArrivalsPage }))
);
const BestSellersPage = lazy(() =>
  import('./pages/LiveCollectionPages').then((m) => ({ default: m.BestSellersPage }))
);
const TrendingProductsPage = lazy(() =>
  import('./pages/LiveCollectionPages').then((m) => ({ default: m.TrendingProductsPage }))
);
const HelpCentrePage = lazy(() =>
  import('./pages/LiveCollectionPages').then((m) => ({ default: m.HelpCentrePage }))
);

function RouteLoadingFallback() {
  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-8 space-y-4">
      <div className="h-7 w-48 bg-slate-100 rounded-lg animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-56 bg-slate-100 rounded-2xl animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function DocumentVerificationView({ docNumber, sigParam }: { docNumber: string; sigParam: string }) {
  const { navigate } = useStore();
  const docs = useMemo(() => loadEnterpriseDocuments(), []);
  const matched = docs.find((d) => d.docNumber === decodeURIComponent(docNumber));

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-6">
      <div className="border border-slate-200 rounded-2xl bg-white p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <QrCode className="w-7 h-7 text-blue-600 shrink-0" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Document Authenticity Verification
            </h1>
            <p className="text-xs text-slate-500">
              Official Supplies For Sales Anti-Fraud & Cryptographic Record Check
            </p>
          </div>
        </div>

        {matched ? (
          <div className="space-y-4">
            <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl flex items-start gap-3 text-teal-900 text-xs">
              <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0" />
              <div>
                <div className="font-bold text-sm">AUTHENTIC DOCUMENT VERIFIED</div>
                <div className="mt-0.5">
                  Document <span className="font-mono-tabular font-bold">{matched.docNumber}</span> matches stored verification hash{' '}
                  <span className="font-mono-tabular">{matched.verificationId}</span>
                  {sigParam && matched.verificationId === sigParam ? ' (Exact QR Token Match)' : ''}.
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs border border-slate-200 rounded-xl p-4 bg-slate-50">
              <div>
                <dt className="text-slate-500">Document Type</dt>
                <dd className="font-bold text-slate-900">{DOCUMENT_TYPE_LABELS[matched.docType]}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Recipient</dt>
                <dd className="font-bold text-slate-900">{matched.counterpartyName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Issue Date & Version</dt>
                <dd className="font-mono-tabular text-slate-900">{matched.issueDate} · v{matched.version}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Status & Total</dt>
                <dd className="font-mono-tabular font-bold text-slate-900">
                  {matched.status.toUpperCase()} · {matched.currency} {matched.total.toFixed(2)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openEnterpriseDocumentPrint(matched)}
                className="px-4 py-2.5 min-h-[44px] bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Open Verified Copy</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-4 py-2.5 min-h-[44px] border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Return to Marketplace
              </button>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-amber-900 text-xs">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <div className="font-bold text-sm">Document Record Not Found Locally</div>
              <p className="mt-1">
                Reference <span className="font-mono-tabular font-semibold">{decodeURIComponent(docNumber)}</span>{' '}
                could not be matched in this browser session&apos;s document registry. Sign in with the issuing account or contact support@supplies-for-sales.com for ledger validation.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StorefrontRouter() {
  const { currentPath, categories, language, navigate } = useStore();

  const { pathname, searchParams } = useMemo(() => {
    const [rawPath, rawSearch] = currentPath.split('?');
    const stripped = stripLanguagePrefix(rawPath === '/' ? '/' : rawPath.replace(/\/+$/, ''));
    return {
      pathname: stripped === '/' ? '/' : stripped.replace(/\/+$/, ''),
      searchParams: new URLSearchParams(rawSearch || ''),
    };
  }, [currentPath]);

  // Automatic URL Preservation: redirect legacy URLs whenever an approved slug update created a redirect rule
  useEffect(() => {
    const redirect = resolveUrlRedirect(pathname, language);
    if (redirect && redirect.toPath && redirect.toPath !== pathname) {
      navigate(redirect.toPath);
    }
  }, [pathname, language, navigate]);

  const segments = useMemo(
    () => pathname.split('/').filter(Boolean),
    [pathname]
  );

  const matchedCategory = useMemo(() => {
    if (segments.length === 0) return undefined;
    if (segments[0] === 'category' && segments[1]) {
      return categories.find((c) => c.slug === segments[1] || c.categoryId === segments[1]);
    }
    const cleanPath = segments.join('/');
    return (
      categories.find((c) => c.fullPath === cleanPath) ||
      categories.find((c) => c.slug === segments[segments.length - 1])
    );
  }, [segments, categories]);

  const localizedProductSlug = useMemo(() => {
    if (segments.length === 1) {
      return extractProductSlugFromLocalizedSegment(segments[0]);
    }
    return null;
  }, [segments]);

  const renderPage = () => {
    if (pathname === '/') return <HomePage />;

    if (pathname === '/search') {
      return (
        <CatalogPage
          mode="search"
          initialQuery={searchParams.get('q') || ''}
          initialSort={(searchParams.get('sort') as SortOption) || 'default'}
        />
      );
    }

    if (pathname === '/categories') {
      return <CatalogPage mode="directory" />;
    }

    if (pathname === '/waiting') {
      return <CatalogLoadingExperience />;
    }

    if (pathname === '/checkout') {
      return <CheckoutPage />;
    }

    if (segments[0] === 'verify-document' && segments[1]) {
      return (
        <DocumentVerificationView
          docNumber={segments[1]}
          sigParam={searchParams.get('sig') || ''}
        />
      );
    }

    if (pathname === '/brands') {
      return <BrandsPage />;
    }

    if (segments[0] === 'brand' && segments[1]) {
      return <BrandsPage slug={segments[1]} />;
    }

    if (segments[0] === 'product' && segments[1]) {
      return <ProductDetailPage slug={segments[1]} />;
    }

    if (localizedProductSlug) {
      return <ProductDetailPage slug={localizedProductSlug} />;
    }

    if (pathname === '/sell') return <BecomeSellerPage />;
    if (pathname === '/seller') return <SellerPortalPage />;
    if (pathname === '/sellers') return <VendorDirectoryPage />;
    if (segments[0] === 'seller' && segments[1]) {
      return <VendorStorefrontPage slug={segments[1]} />;
    }
    if (segments[0] === 'p' && segments[1]) {
      return <DynamicCmsPage slug={segments[1]} routePrefix="p" />;
    }
    if (segments[0] === 'campaign' && segments[1]) {
      return <DynamicCmsPage slug={segments[1]} routePrefix="campaign" />;
    }
    if (segments[0] === 'brand-hub' && segments[1]) {
      return <DynamicCmsPage slug={segments[1]} routePrefix="brand-hub" />;
    }

    if (pathname === '/guides') return <ContentHubPage initialTab="guides" />;
    if (segments[0] === 'guide' && segments[1]) {
      return <EditorialDetailPage slug={segments[1]} kind="guide" />;
    }
    if (pathname === '/articles') return <ContentHubPage initialTab="articles" />;
    if (segments[0] === 'article' && segments[1]) {
      return <EditorialDetailPage slug={segments[1]} kind="article" />;
    }
    if (pathname === '/blog') return <ContentHubPage initialTab="blogs" />;
    if (segments[0] === 'blog' && segments[1]) {
      return <EditorialDetailPage slug={segments[1]} kind="blog" />;
    }
    if (pathname === '/new-arrivals') return <NewArrivalsPage />;
    if (pathname === '/best-sellers') return <BestSellersPage />;
    if (pathname === '/trending') return <TrendingProductsPage />;
    if (pathname === '/help' || pathname === '/help-centre') return <HelpCentrePage />;
    if (pathname === '/content') {
      return <ContentHubPage initialTab="all" />;
    }
    if (pathname === '/faq') return <DynamicFaqPage />;
    if (pathname === '/deals') return <DealsPromotionsPage />;

    if (pathname === '/wishlist') return <WishlistPage />;
    if (pathname === '/compare') return <ComparePage />;
    if (pathname === '/orders' || pathname === '/quotes') return <OrdersPage />;
    if (pathname === '/account') return <AccountPage />;
    if (pathname === '/admin') return <AdminDashboard />;

    if (
      ['about', 'contact', 'shipping', 'returns', 'privacy', 'terms'].includes(
        segments[0] || ''
      )
    ) {
      return <InfoPage page={segments[0]} />;
    }

    if (matchedCategory || segments[0] === 'category') {
      return <CatalogPage mode="category" category={matchedCategory} />;
    }

    return <CatalogPage mode="search" initialQuery={segments.join(' ')} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      <Header />
      <main className="flex-1 pb-24 lg:pb-0">
        <Suspense fallback={<RouteLoadingFallback />}>{renderPage()}</Suspense>
      </main>
      <Footer />
      <MobileBottomNav />
      <MobileSearchOverlay />
      <CartDrawer />
      <QuickViewModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <StorefrontRouter />
      </StoreProvider>
    </ErrorBoundary>
  );
}
