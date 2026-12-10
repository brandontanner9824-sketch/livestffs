import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock,
  GitCompare,
  Heart,
  HelpCircle,
  LayoutGrid,
  Menu,
  Mic,
  MicOff,
  MoreHorizontal,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getRecentSearches, pushRecentSearch, trackEcommerceEvent } from '../lib/analytics';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import { DEFAULT_CURRENCY_RATES, type SupportedCurrency } from '../lib/currency';
import {
  buildLocalizedPath,
  getUiText,
  SUPPORTED_LANGUAGES,
  translateCategoryName,
  type SupportedLanguage,
} from '../lib/i18n';
import {
  getCategoryRouteUrl,
  getEffectivePrice,
  matchesSearchQuery,
  type CategoryTreeNode,
} from '../lib/catalogUtils';
import { openMobileSearch } from './MobileSearchOverlay';
import { normalizeStoreBrandName } from '../lib/siteIdentity';

export function Header() {
  const {
    user,
    isStaff,
    signIn,
    language,
    setLanguage,
    currencyCode,
    setCurrencyCode,
    formatPrice,
    products,
    categories,
    categoryTree,
    categoryMap,
    brands,
    brandMap,
    banners,
    settings,
    cartCount,
    setCartOpen,
    wishlistIds,
    compareIds,
    recentlyViewedIds,
    enterpriseState,
    markNotificationRead,
    markAllNotificationsRead,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [listening, setListening] = useState(false);

  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [activeL1Id, setActiveL1Id] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedMobileIds, setExpandedMobileIds] = useState<Record<string, boolean>>({});
  const [activePopover, setActivePopover] = useState<'tools' | 'notifications' | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);
  const utilityRef = useRef<HTMLDivElement>(null);
  const megaMenuTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (utilityRef.current && !utilityRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (categoryTree.length > 0 && !activeL1Id) {
      setActiveL1Id(categoryTree[0].categoryId);
    }
  }, [categoryTree, activeL1Id]);

  const activeL1Node = useMemo(
    () => categoryTree.find((c) => c.categoryId === activeL1Id) || categoryTree[0] || null,
    [categoryTree, activeL1Id]
  );

  const featuredCategories = useMemo(
    () => categories.filter((c) => c.featured).slice(0, 8),
    [categories]
  );

  const popularCategories = useMemo(
    () => categories.filter((c) => c.popular).slice(0, 8),
    [categories]
  );

  const recentlyViewedProducts = useMemo(() => {
    const pMap = new Map(products.map((p) => [p.productId, p]));
    return recentlyViewedIds
      .map((id) => pMap.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .slice(0, 5);
  }, [products, recentlyViewedIds]);

  const unreadNotifications = useMemo(
    () => enterpriseState.notifications.filter((n) => !n.read).length,
    [enterpriseState.notifications]
  );

  const popularSearchTerms = useMemo(() => {
    const terms = new Set<string>();
    categories
      .filter((c) => c.popular && c.level === 1)
      .slice(0, 4)
      .forEach((c) => terms.add(c.categoryName));
    products
      .filter((p) => p.trending)
      .slice(0, 4)
      .forEach((p) => terms.add(p.productName));
    return Array.from(terms).slice(0, 6);
  }, [categories, products]);

  const autocompleteMatches = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return { products: [], categories: [], brands: [] };
    const matchedProducts = products
      .filter((p) => matchesSearchQuery(p, q, brandMap, categoryMap))
      .slice(0, 5);
    const matchedCats = categories
      .filter((c) => c.categoryName.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 4);
    const matchedBrands = brands
      .filter((b) => b.brandName.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 3);
    return { products: matchedProducts, categories: matchedCats, brands: matchedBrands };
  }, [searchQuery, products, categories, brands, brandMap, categoryMap]);

  const handleSearchSubmit = (e?: React.FormEvent, overrideTerm?: string) => {
    e?.preventDefault();
    const term = (overrideTerm ?? searchQuery).trim();
    if (!term) {
      navigate('/search');
      setSearchFocused(false);
      return;
    }
    pushRecentSearch(term);
    setRecentSearches(getRecentSearches());
    trackEcommerceEvent('search', { search_term: term });
    setSearchFocused(false);
    navigate(`/search?q=${encodeURIComponent(term)}`);
  };

  const handleVoiceSearch = () => {
    const SpeechRecognition =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSearchFocused(true);
      return;
    }

    const recognition = new SpeechRecognition() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      stop: () => void;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      setSearchQuery(transcript);
      setListening(false);
      if (transcript) {
        handleSearchSubmit(undefined, transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const openMegaMenu = () => {
    if (megaMenuTimerRef.current) window.clearTimeout(megaMenuTimerRef.current);
    setMegaMenuOpen(true);
  };

  const closeMegaMenu = () => {
    megaMenuTimerRef.current = window.setTimeout(() => {
      setMegaMenuOpen(false);
    }, 140);
  };

  const toggleMobileExpand = (id: string) => {
    setExpandedMobileIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderMobileCategoryTree = (nodes: CategoryTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = Boolean(expandedMobileIds[node.categoryId]);
      return (
        <div key={node.categoryId} className={depth > 0 ? 'pl-3.5 border-l border-slate-200 ml-2' : ''}>
          <div className="flex items-center justify-between min-h-[44px]">
            <button
              type="button"
              onClick={() => {
                navigate(getCategoryRouteUrl(node, categoryMap));
                setMobileMenuOpen(false);
              }}
              className="text-left text-sm font-medium text-slate-800 hover:text-blue-600 active:text-blue-600 flex-1 py-2.5 pr-2"
            >
              {translateCategoryName(node.categoryId, node.categoryName, language)}
            </button>
            {hasChildren && (
              <button
                type="button"
                aria-label={`Toggle ${node.categoryName} subcategories`}
                onClick={() => toggleMobileExpand(node.categoryId)}
                className="min-h-[44px] min-w-[44px] text-slate-500 hover:text-slate-900 active:bg-slate-100 rounded-xl flex items-center justify-center shrink-0"
              >
                <ChevronRight
                  className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-90 text-blue-600' : ''}`}
                />
              </button>
            )}
          </div>
          {hasChildren && isExpanded && (
            <div className="pb-1">{renderMobileCategoryTree(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  const companyName = normalizeStoreBrandName(settings?.companyName);
  const brandMonogram = companyName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SFS';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-4 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-1.5 sm:gap-3 lg:gap-4">
        {/* Left: Mobile Drawer Button + Brand Identity + Desktop Primary Links */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
          <button
            type="button"
            aria-label="Open menu and categories"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-1 text-slate-800 hover:bg-slate-100 active:scale-95 rounded-xl flex items-center justify-center transition-all shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <a
            href={buildLocalizedPath(language, '/')}
            aria-label={companyName}
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="flex items-center gap-2 shrink-0 rounded-xl focus-visible:outline-2"
          >
            {settings?.logo ? (
              <img
                src={settings.logo}
                alt={companyName}
                referrerPolicy="no-referrer"
                className="h-7 sm:h-8 w-auto max-w-[110px] sm:max-w-[160px] object-contain"
              />
            ) : (
              <>
                <span className="sm:hidden w-9 h-9 rounded-xl bg-slate-900 text-white font-display text-xs font-bold tracking-tight flex items-center justify-center shrink-0">
                  {brandMonogram}
                </span>
                <span className="hidden sm:inline font-display text-base lg:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                  {companyName}
                </span>
              </>
            )}
          </a>

          {/* Desktop Primary Navigation (progressive enhancement from mobile) */}
          <nav aria-label="Primary desktop navigation" className="hidden lg:flex items-center gap-1 ml-2">
            <div
              className="relative"
              onMouseEnter={openMegaMenu}
              onMouseLeave={closeMegaMenu}
            >
              <button
                type="button"
                onClick={() => setMegaMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-10 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-blue-600 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{t.categories}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            <a
              href={buildLocalizedPath(language, '/brands')}
              onClick={(e) => {
                e.preventDefault();
                navigate('/brands');
              }}
              className="hidden xl:inline-flex items-center h-10 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {t.brands}
            </a>

            <a
              href={buildLocalizedPath(language, '/deals')}
              onClick={(e) => {
                e.preventDefault();
                navigate('/deals');
              }}
              className="hidden xl:inline-flex items-center h-10 px-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Deals
            </a>

            <a
              href={buildLocalizedPath(language, '/guides')}
              onClick={(e) => {
                e.preventDefault();
                navigate('/guides');
              }}
              className="hidden 2xl:inline-flex items-center h-10 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Guides
            </a>
          </nav>
        </div>

        {/* Center: Mobile-First Instant Search Bar (always visible & prominent on phones, expands to live autocomplete on md+) */}
        <div ref={searchRef} className="relative flex-1 min-w-0 max-w-2xl">
          {/* Mobile Tap-to-Search + Voice Bar (< md) */}
          <div className="md:hidden h-10 w-full bg-slate-100 border border-slate-200/90 rounded-xl flex items-center overflow-hidden">
            <button
              type="button"
              onClick={() => openMobileSearch(false)}
              aria-label="Open instant product search"
              className="flex-1 min-w-0 h-full pl-3 pr-2 flex items-center gap-2 text-left text-[13px] text-slate-500 active:bg-slate-200/70 transition-colors"
            >
              <Search className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate">{t.searchPlaceholder}</span>
            </button>
            <button
              type="button"
              onClick={() => openMobileSearch(true)}
              aria-label="Voice search"
              className="w-10 h-10 border-l border-slate-200/80 text-slate-600 active:bg-blue-50 active:text-blue-600 flex items-center justify-center shrink-0 transition-colors"
            >
              <Mic className="w-4 h-4" />
            </button>
          </div>

          {/* Tablet & Desktop Live Autocomplete Search Bar (md+) */}
          <form onSubmit={handleSearchSubmit} className="hidden md:flex relative items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder={t.searchPlaceholder}
              aria-label="Search marketplace products"
              className="w-full h-10 pl-10 pr-20 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
            />
            <button
              type="button"
              onClick={handleVoiceSearch}
              title="Voice search"
              aria-label="Voice search"
              className={`absolute right-12 p-1.5 rounded-lg transition-colors ${
                listening ? 'text-red-600 bg-red-50' : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="submit"
              className="absolute right-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              {t.go}
            </button>
          </form>

          {searchFocused && (
            <div className="hidden md:block absolute left-0 right-0 top-12 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden z-50">
              {searchQuery.trim() ? (
                <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
                  {autocompleteMatches.categories.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-slate-400 mb-2">{t.categories}</div>
                      <div className="flex flex-wrap gap-2">
                        {autocompleteMatches.categories.map((cat) => (
                          <button
                            key={cat.categoryId}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              navigate(getCategoryRouteUrl(cat, categoryMap));
                            }}
                            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
                          >
                            {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {autocompleteMatches.brands.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-slate-400 mb-2">{t.brands}</div>
                      <div className="flex flex-wrap gap-2">
                        {autocompleteMatches.brands.map((brand) => (
                          <button
                            key={brand.brandId}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              navigate(`/brand/${brand.slug}`);
                            }}
                            className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
                          >
                            {brand.brandName}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">Matching Products</div>
                    {autocompleteMatches.products.length === 0 ? (
                      <p className="text-sm text-slate-500 py-2">
                        No live products match "{searchQuery}". Press Enter to view all results.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {autocompleteMatches.products.map((prod) => {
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
                              onClick={() => {
                                setSearchFocused(false);
                                navigate(`/product/${prod.slug}`);
                              }}
                              className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 bg-slate-100 rounded-lg overflow-hidden shrink-0 flex items-center justify-center">
                                  {prod.optimizedImages?.thumbnail || prod.mainImage ? (
                                    <img
                                      src={prod.optimizedImages?.thumbnail || prod.mainImage}
                                      alt={loc.productName}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Package className="w-4 h-4 text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-slate-900 truncate">
                                    {loc.productName}
                                  </div>
                                  <div className="text-xs text-slate-500 font-mono-tabular">
                                    SKU: {prod.sku}
                                  </div>
                                </div>
                              </div>
                              <span className="text-sm font-semibold text-slate-900 font-mono-tabular shrink-0">
                                {eff > 0 ? formatPrice(eff) : t.quoteAvailable}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">Recent Searches</div>
                    {recentSearches.length === 0 ? (
                      <p className="text-xs text-slate-500">Your recent searches will appear here.</p>
                    ) : (
                      <div className="space-y-1">
                        {recentSearches.slice(0, 5).map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => handleSearchSubmit(undefined, term)}
                            className="block w-full text-left text-sm text-slate-700 hover:text-blue-600 py-1 truncate"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">Popular Searches</div>
                    {popularSearchTerms.length === 0 ? (
                      <p className="text-xs text-slate-500">Browse categories or enter a SKU.</p>
                    ) : (
                      <div className="space-y-1">
                        {popularSearchTerms.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => handleSearchSubmit(undefined, term)}
                            className="block w-full text-left text-sm text-slate-700 hover:text-blue-600 py-1 truncate"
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
        </div>

        {/* Right: Minimal on Mobile (Lang + optional Admin), Progressive Utilities on Desktop */}
        <div ref={utilityRef} className="relative flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Desktop Consolidated Tools Popover (Recently Viewed, Compare, Orders, Support) */}
          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'tools' ? null : 'tools'))}
            title="Orders, Compare, Recently Viewed & Support"
            aria-label="Quick tools and support"
            className="hidden lg:inline-flex items-center gap-1 h-10 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-blue-600 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span className="hidden 2xl:inline">Tools</span>
            {compareIds.length > 0 && (
              <span className="font-mono-tabular text-[11px] font-semibold text-blue-600">
                ({compareIds.length})
              </span>
            )}
          </button>

          {/* Desktop Wishlist */}
          <button
            type="button"
            onClick={() => navigate('/wishlist')}
            title={t.wishlist}
            aria-label={t.wishlist}
            className="hidden lg:inline-flex items-center gap-1 h-10 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-blue-600 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Heart className="w-4 h-4" />
            <span className="hidden 2xl:inline">{t.wishlist}</span>
            {wishlistIds.length > 0 && (
              <span className="font-mono-tabular text-[11px] font-semibold text-blue-600">
                ({wishlistIds.length})
              </span>
            )}
          </button>

          {/* Notifications Bell (Tablet & Desktop; on mobile accessible via Drawer & Account) */}
          <button
            type="button"
            onClick={() => setActivePopover((p) => (p === 'notifications' ? null : 'notifications'))}
            title={t.notifications}
            aria-label={t.notifications}
            className="hidden sm:flex relative items-center justify-center min-h-[40px] min-w-[40px] text-slate-700 hover:bg-slate-100 hover:text-blue-600 rounded-xl transition-colors shrink-0"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[14px] h-3.5 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          {/* Currency Selector (sm+) */}
          <select
            aria-label="Currency"
            value={currencyCode}
            onChange={(e) => setCurrencyCode(e.target.value as SupportedCurrency)}
            className="hidden md:block h-10 px-2 text-xs font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 whitespace-nowrap shrink-0"
          >
            {(Object.keys(DEFAULT_CURRENCY_RATES) as SupportedCurrency[]).map((c) => (
              <option key={c} value={c}>
                {c} {DEFAULT_CURRENCY_RATES[c].symbol}
              </option>
            ))}
          </select>

          {/* Language Selector (Compact 1-tap switcher on all viewports) */}
          <select
            aria-label={t.selectLanguage}
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="h-10 px-2 text-xs font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 whitespace-nowrap shrink-0"
          >
            {SUPPORTED_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.shortCode}
              </option>
            ))}
          </select>

          {/* Staff Admin Quick Button */}
          {isStaff && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              aria-label="Open Admin Console"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2 lg:px-2.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span className="hidden xl:inline">{t.admin}</span>
            </button>
          )}

          {/* Desktop Account (Mobile/Tablet uses MobileBottomNav) */}
          <button
            type="button"
            onClick={() => navigate('/account')}
            title={user ? t.account : t.signIn}
            className="hidden lg:inline-flex items-center gap-1.5 h-10 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <UserIcon className="w-4 h-4" />
            <span className="hidden xl:inline max-w-[90px] truncate">
              {user ? user.displayName?.split(' ')[0] || t.account : t.account}
            </span>
          </button>

          {/* Desktop Cart CTA (Mobile/Tablet uses MobileBottomNav thumb tab) */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label="Open shopping cart"
            className="hidden lg:inline-flex items-center gap-1.5 h-10 px-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{t.cart}</span>
            <span className="font-mono-tabular">({cartCount})</span>
          </button>

          {/* Consolidated Desktop Tools & Support Popover */}
          {activePopover === 'tools' && (
            <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/orders');
                  }}
                  className="min-h-[40px] px-3 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl flex items-center gap-2"
                >
                  <Package className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{t.orders}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/compare');
                  }}
                  className="min-h-[40px] px-3 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl flex items-center gap-2"
                >
                  <GitCompare className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">
                    {t.compare} ({compareIds.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/help');
                  }}
                  className="min-h-[40px] px-3 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl flex items-center gap-2"
                >
                  <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{t.helpCentre}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/contact');
                  }}
                  className="min-h-[40px] px-3 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl flex items-center gap-2"
                >
                  <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{t.contactUs}</span>
                </button>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{t.recentlyViewed}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover(null);
                      navigate('/search');
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    {t.viewAll}
                  </button>
                </div>
                {recentlyViewedProducts.length === 0 ? (
                  <p className="text-xs text-slate-500 py-1">No products viewed yet in this session.</p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {recentlyViewedProducts.map((p) => (
                      <button
                        key={p.productId}
                        type="button"
                        onClick={() => {
                          setActivePopover(null);
                          navigate(`/product/${p.slug}`);
                        }}
                        className="w-full flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-slate-50 text-left"
                      >
                        <div className="w-9 h-9 bg-slate-100 rounded-lg border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {p.mainImage ? (
                            <img src={p.mainImage} alt={p.productName} className="w-full h-full object-contain" />
                          ) : (
                            <Package className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">{p.productName}</div>
                          <div className="text-[11px] font-mono-tabular text-slate-600">
                            {getEffectivePrice(p) > 0 ? formatPrice(getEffectivePrice(p)) : t.quoteAvailable}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/shipping');
                  }}
                  className="hover:text-blue-600"
                >
                  {t.shippingPolicy}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/returns');
                  }}
                  className="hover:text-blue-600"
                >
                  {t.returnsPolicy}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    navigate('/faq');
                  }}
                  className="hover:text-blue-600"
                >
                  FAQ
                </button>
              </div>
            </div>
          )}

          {/* Responsive Notifications Dropdown (never clips on narrow screens) */}
          {activePopover === 'notifications' && (
            <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-bold text-slate-900">
                  {t.notifications} ({unreadNotifications} unread)
                </span>
                <button
                  type="button"
                  onClick={() => markAllNotificationsRead()}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Mark all read
                </button>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {enterpriseState.notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">No notifications yet.</p>
                ) : (
                  enterpriseState.notifications.slice(0, 8).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setActivePopover(null);
                        navigate(n.href || '/account');
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                        n.read
                          ? 'border-slate-100 bg-white text-slate-600'
                          : 'border-blue-100 bg-blue-50/50 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span className="truncate">{n.title}</span>
                        <span className="text-[10px] font-mono-tabular uppercase text-slate-400 shrink-0">
                          {n.category.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{n.body}</p>
                    </button>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePopover(null);
                  navigate('/account');
                }}
                className="w-full min-h-[40px] py-2 text-xs font-semibold text-center bg-slate-900 text-white rounded-xl"
              >
                Open Notification Centre
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Mega Menu Dropdown */}
      {megaMenuOpen && (
        <div
          onMouseEnter={openMegaMenu}
          onMouseLeave={closeMegaMenu}
          className="hidden lg:block absolute left-0 right-0 top-16 bg-white border-b border-slate-200 shadow-xl z-40"
        >
          <div className="max-w-[1440px] mx-auto px-8 py-6 grid grid-cols-12 gap-6">
            <div className="col-span-3 border-r border-slate-100 pr-4 max-h-[440px] overflow-y-auto space-y-0.5">
              <div className="text-xs font-semibold text-slate-400 px-3 pb-2">
                {t.departments} ({categoryTree.length})
              </div>
              {categoryTree.length === 0 ? (
                <p className="px-3 text-xs text-slate-500">
                  No active categories in Firestore yet.
                </p>
              ) : (
                categoryTree.map((cat) => (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onMouseEnter={() => setActiveL1Id(cat.categoryId)}
                    onClick={() => {
                      setMegaMenuOpen(false);
                      navigate(getCategoryRouteUrl(cat, categoryMap));
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors text-left ${
                      activeL1Node?.categoryId === cat.categoryId
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">
                      {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  </button>
                ))
              )}
            </div>

            <div className="col-span-6 max-h-[440px] overflow-y-auto">
              {activeL1Node ? (
                <div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {translateCategoryName(
                          activeL1Node.categoryId,
                          activeL1Node.categoryName,
                          language
                        )}
                      </h3>
                      <p className="text-xs text-slate-500">{t.featuredCategoriesSub}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMegaMenuOpen(false);
                        navigate(getCategoryRouteUrl(activeL1Node, categoryMap));
                      }}
                      className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
                    >
                      {t.viewAll}
                    </button>
                  </div>

                  {activeL1Node.children.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {translateCategoryName(
                        activeL1Node.categoryId,
                        activeL1Node.categoryName,
                        language
                      )}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 xl:grid-cols-3 gap-6">
                      {activeL1Node.children.map((l2) => (
                        <div key={l2.categoryId} className="space-y-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMegaMenuOpen(false);
                              navigate(getCategoryRouteUrl(l2, categoryMap));
                            }}
                            className="text-sm font-semibold text-slate-900 hover:text-blue-600 text-left block"
                          >
                            {translateCategoryName(l2.categoryId, l2.categoryName, language)}
                          </button>
                          <div className="space-y-2">
                            {l2.children.map((l3) => (
                              <div key={l3.categoryId} className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMegaMenuOpen(false);
                                    navigate(getCategoryRouteUrl(l3, categoryMap));
                                  }}
                                  className="text-xs font-medium text-slate-700 hover:text-blue-600 text-left block"
                                >
                                  {translateCategoryName(l3.categoryId, l3.categoryName, language)}
                                </button>
                                {l3.children.length > 0 && (
                                  <div className="pl-2.5 border-l border-slate-200 space-y-1">
                                    {l3.children.map((l4) => (
                                      <button
                                        key={l4.categoryId}
                                        type="button"
                                        onClick={() => {
                                          setMegaMenuOpen(false);
                                          navigate(getCategoryRouteUrl(l4, categoryMap));
                                        }}
                                        className="text-xs text-slate-500 hover:text-blue-600 text-left block"
                                      >
                                        {translateCategoryName(l4.categoryId, l4.categoryName, language)}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="col-span-3 border-l border-slate-100 pl-6 space-y-5">
              {activeL1Node?.image && (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <img
                    src={activeL1Node.image}
                    alt={translateCategoryName(activeL1Node.categoryId, activeL1Node.categoryName, language)}
                    referrerPolicy="no-referrer"
                    className="w-full h-32 object-cover"
                  />
                </div>
              )}
              {featuredCategories.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">
                    {t.featuredCategories}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                    {featuredCategories.slice(0, 6).map((c) => (
                      <button
                        key={c.categoryId}
                        type="button"
                        onClick={() => {
                          setMegaMenuOpen(false);
                          navigate(getCategoryRouteUrl(c, categoryMap));
                        }}
                        className="text-slate-700 hover:text-blue-600 font-medium"
                      >
                        {translateCategoryName(c.categoryId, c.categoryName, language)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {popularCategories.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-400 mb-2">{t.categories}</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                    {popularCategories.slice(0, 6).map((c) => (
                      <button
                        key={c.categoryId}
                        type="button"
                        onClick={() => {
                          setMegaMenuOpen(false);
                          navigate(getCategoryRouteUrl(c, categoryMap));
                        }}
                        className="text-slate-600 hover:text-blue-600"
                      >
                        {translateCategoryName(c.categoryId, c.categoryName, language)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {banners[0] && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs font-semibold text-slate-900">{banners[0].title}</div>
                  {banners[0].subtitle && (
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">{banners[0].subtitle}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMegaMenuOpen(false);
                      navigate(banners[0].buttonLink || '/search');
                    }}
                    className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
                  >
                    {banners[0].buttonText}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile-First Slide-Out Navigation Sheet (< lg) */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-[88vw] max-w-[360px] bg-white h-full shadow-2xl flex flex-col">
            {/* Sticky Sheet Top Bar */}
            <div className="shrink-0 h-14 px-4 border-b border-slate-200 flex items-center justify-between bg-white">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate('/');
                }}
                className="flex items-center gap-2 min-w-0"
              >
                {settings?.logo ? (
                  <img
                    src={settings.logo}
                    alt={companyName}
                    referrerPolicy="no-referrer"
                    className="h-7 w-auto object-contain"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-lg bg-slate-900 text-white font-display text-[11px] font-bold flex items-center justify-center shrink-0">
                    {brandMonogram}
                  </span>
                )}
                <span className="font-display font-bold text-sm text-slate-900 truncate">
                  {companyName}
                </span>
              </button>
              <button
                type="button"
                aria-label="Close mobile menu"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 text-slate-500 hover:text-slate-900 active:bg-slate-100 rounded-xl flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Sheet Body */}
            <div className="flex-1 overflow-y-auto px-4 py-4 pb-safe space-y-5">
              {/* Account & Admin Quick Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                {user ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {user.displayName || t.account}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{user.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigate('/account');
                      }}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl shrink-0"
                    >
                      {t.account}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void signIn();
                      }}
                      className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl"
                    >
                      {t.signIn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigate('/account');
                      }}
                      className="min-h-[44px] px-3 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl"
                    >
                      {t.account}
                    </button>
                  </div>
                )}

                {isStaff && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/admin');
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 text-xs font-semibold bg-blue-600 text-white rounded-xl flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t.admin}</span>
                  </button>
                )}
              </div>

              {/* Language & Currency Selectors */}
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-500">Language</span>
                  <select
                    aria-label={t.selectLanguage}
                    value={language}
                    onChange={(e) => {
                      setLanguage(e.target.value as SupportedLanguage);
                      setMobileMenuOpen(false);
                    }}
                    className="w-full min-h-[44px] px-2.5 py-2 text-xs font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  >
                    {SUPPORTED_LANGUAGES.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.shortCode} · {opt.nativeLabel}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-500">Currency</span>
                  <select
                    aria-label="Currency"
                    value={currencyCode}
                    onChange={(e) => setCurrencyCode(e.target.value as SupportedCurrency)}
                    className="w-full min-h-[44px] px-2.5 py-2 text-xs font-mono-tabular font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  >
                    {(Object.keys(DEFAULT_CURRENCY_RATES) as SupportedCurrency[]).map((c) => (
                      <option key={c} value={c}>
                        {c} {DEFAULT_CURRENCY_RATES[c].symbol}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Quick Storefront Destinations */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: t.brandsDirectory, href: '/brands' },
                  { label: t.dealsPromotions, href: '/deals' },
                  { label: t.myOrders, href: '/orders' },
                  { label: `${t.compare} (${compareIds.length})`, href: '/compare' },
                  {
                    label: `${t.notifications}${unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}`,
                    href: '/account',
                  },
                  { label: t.newsBuyingGuides, href: '/guides' },
                  { label: t.helpCentre, href: '/help' },
                  { label: 'Checkout', href: '/checkout', accent: true },
                ].map((item) => (
                  <button
                    key={item.href + item.label}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate(item.href);
                    }}
                    className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-xl text-left truncate active:scale-[0.98] transition-transform ${
                      item.accent
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* 4-Level Category Tree */}
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    {t.categories}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/categories');
                    }}
                    className="text-xs font-semibold text-blue-600"
                  >
                    {t.viewAll}
                  </button>
                </div>
                {categoryTree.length === 0 ? (
                  <p className="text-sm text-slate-500 py-2">No categories loaded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {renderMobileCategoryTree(categoryTree)}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
