import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  FolderOpen,
  Mic,
  MicOff,
  Search,
  Tag,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getRecentSearches, pushRecentSearch, trackEcommerceEvent } from '../lib/analytics';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import {
  getCategoryRouteUrl,
  getEffectivePrice,
  matchesSearchQuery,
} from '../lib/catalogUtils';
import { isApprovedFirebaseImageUrl } from '../lib/contentSanitizer';
import { getUiText, translateCategoryName, type SupportedLanguage } from '../lib/i18n';
import { recordSearchTelemetry } from '../lib/revenueIntelligenceEngine';
import { ProductImage } from './ProductImage';

const OPEN_SEARCH_EVENT = 'sfs:open-mobile-search';

export function openMobileSearch(initialVoice = false) {
  window.dispatchEvent(
    new CustomEvent(OPEN_SEARCH_EVENT, { detail: { initialVoice } })
  );
}

const SPEECH_LOCALE_MAP: Record<SupportedLanguage, string> = {
  en: 'en-US',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  nl: 'nl-NL',
  pt: 'pt-PT',
  pl: 'pl-PL',
  sv: 'sv-SE',
  no: 'nb-NO',
  ro: 'ro-RO',
};

export function MobileSearchOverlay() {
  const {
    language,
    products,
    categories,
    categoryMap,
    brands,
    brandMap,
    formatPrice,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [open, setOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ initialVoice?: boolean }>).detail;
      setRecentSearches(getRecentSearches());
      setVoiceMessage('');
      setOpen(true);
      window.setTimeout(() => {
        inputRef.current?.focus();
        if (detail?.initialVoice) {
          startVoiceRecognition();
        }
      }, 60);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, handler);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const popularSearches = useMemo(() => {
    const terms = new Set<string>();
    categories
      .filter((c) => c.status === 'active' && (c.popular || c.featured) && c.level === 1)
      .slice(0, 6)
      .forEach((c) => terms.add(translateCategoryName(c.categoryId, c.categoryName, language)));
    products
      .filter((p) => p.trending || p.bestSeller)
      .slice(0, 4)
      .forEach((p) => {
        const loc = getLocalizedProductCopy(p, language, categoryMap.get(p.categoryId)?.categoryName);
        if (loc.productName) terms.add(loc.productName.split(' ').slice(0, 3).join(' '));
      });
    return Array.from(terms).slice(0, 8);
  }, [categories, products, language, categoryMap]);

  const matches = useMemo(() => {
    const q = queryText.trim();
    if (!q) return { products: [], categories: [], brands: [] };
    const lower = q.toLowerCase();
    const matchedProducts = products
      .filter((p) => matchesSearchQuery(p, q, brandMap, categoryMap))
      .slice(0, 8);
    const matchedCategories = categories
      .filter(
        (c) =>
          c.status === 'active' &&
          (c.categoryName.toLowerCase().includes(lower) ||
            translateCategoryName(c.categoryId, c.categoryName, language)
              .toLowerCase()
              .includes(lower))
      )
      .slice(0, 5);
    const matchedBrands = brands
      .filter((b) => b.brandName.toLowerCase().includes(lower))
      .slice(0, 5);
    return {
      products: matchedProducts,
      categories: matchedCategories,
      brands: matchedBrands,
    };
  }, [queryText, products, categories, brands, brandMap, categoryMap, language]);

  const quickDepartments = useMemo(
    () =>
      categories
        .filter((c) => c.status === 'active' && c.level === 1)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, 8),
    [categories]
  );

  const submitSearch = (overrideTerm?: string) => {
    const term = (overrideTerm ?? queryText).trim();
    if (!term) {
      setOpen(false);
      navigate('/search');
      return;
    }
    pushRecentSearch(term);
    setRecentSearches(getRecentSearches());
    trackEcommerceEvent('search', { search_term: term });
    const totalMatches = products.filter((p) =>
      matchesSearchQuery(p, term, brandMap, categoryMap)
    ).length;
    recordSearchTelemetry({
      query: term,
      resultCount: totalMatches,
      language,
      clicked: false,
    });
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(term)}`);
  };

  const clearRecent = () => {
    try {
      localStorage.removeItem('sfs_recent_searches');
    } catch {
      // ignore storage errors
    }
    setRecentSearches([]);
  };

  const startVoiceRecognition = () => {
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
      setVoiceMessage('Voice input is not supported in this browser. Type your search above.');
      return;
    }

    const recognition = new SpeechRecognition() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
    };
    recognition.lang = SPEECH_LOCALE_MAP[language] || 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    setVoiceMessage('Listening... speak a product name, brand, or SKU');
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      setListening(false);
      setVoiceMessage('');
      if (transcript) {
        setQueryText(transcript);
        submitSearch(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setVoiceMessage('Could not capture voice input. Try again or type your query.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceMessage('Microphone permission required for voice search.');
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Instant mobile product search"
      className="fixed inset-0 z-50 bg-white flex flex-col"
    >
      {/* Top Sticky Search Input Bar */}
      <div className="shrink-0 px-3 py-2.5 border-b border-slate-200 bg-white flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close search"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch();
          }}
          className="flex-1 relative flex items-center"
        >
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label="Search products, categories, brands, or SKU"
            className="w-full h-12 pl-10 pr-20 text-base bg-slate-100 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:bg-white focus:border-blue-600 focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="absolute right-11 p-2 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={startVoiceRecognition}
            aria-label="Voice search"
            className={`absolute right-1.5 min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors ${
              listening
                ? 'bg-red-600 text-white'
                : 'text-slate-600 hover:bg-slate-200'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </form>
      </div>

      {voiceMessage && (
        <div
          className={`px-4 py-2 text-xs font-medium border-b ${
            listening
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-slate-50 text-slate-600 border-slate-200'
          }`}
        >
          {voiceMessage}
        </div>
      )}

      {/* Scrollable Instant Results / Suggestions Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 pb-safe space-y-6">
        {queryText.trim() ? (
          <>
            <button
              type="button"
              onClick={() => submitSearch()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 text-white text-sm font-semibold flex items-center justify-between"
            >
              <span className="truncate">Search all results for "{queryText.trim()}"</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            </button>

            {matches.categories.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{t.categories}</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {matches.categories.map((cat) => (
                    <button
                      key={cat.categoryId}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(getCategoryRouteUrl(cat, categoryMap));
                      }}
                      className="min-h-[44px] px-3.5 py-2 text-sm font-medium bg-slate-100 active:bg-slate-200 text-slate-900 rounded-xl"
                    >
                      {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {matches.brands.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>{t.brands}</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {matches.brands.map((brand) => (
                    <button
                      key={brand.brandId}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/brand/${brand.slug}`);
                      }}
                      className="min-h-[44px] px-3.5 py-2 text-sm font-medium bg-slate-100 active:bg-slate-200 text-slate-900 rounded-xl"
                    >
                      {brand.brandName}
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500">
                Matching Products ({matches.products.length})
              </h2>
              {matches.products.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600 text-center">
                  No instant product matches for "{queryText}". Tap Search above to query the full Firestore catalog.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {matches.products.map((prod) => {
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
                          pushRecentSearch(queryText.trim());
                          recordSearchTelemetry({
                            query: queryText.trim(),
                            resultCount: matches.products.length,
                            language,
                            clicked: true,
                          });
                          setOpen(false);
                          navigate(`/product/${prod.slug}`);
                        }}
                        className="w-full min-h-[68px] p-3 flex items-center gap-3 text-left active:bg-slate-50"
                      >
                        <div className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-100 shrink-0 overflow-hidden flex items-center justify-center">
                          <ProductImage
                            product={prod}
                            preferredSize="thumbnail"
                            alt={loc.productName}
                            iconSize="sm"
                            showUnavailableLabel={false}
                            className="w-full h-full object-contain p-1"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
                            {loc.productName}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 font-mono-tabular">
                            SKU {prod.sku}
                          </div>
                        </div>
                        <div className="text-sm font-bold text-slate-900 font-mono-tabular shrink-0">
                          {eff > 0 ? formatPrice(eff) : t.quoteAvailable}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Recent Searches */}
            {recentSearches.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Recent Searches</span>
                  </h2>
                  <button
                    type="button"
                    onClick={clearRecent}
                    className="text-xs font-medium text-slate-500 hover:text-red-600 inline-flex items-center gap-1 py-1 px-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.slice(0, 8).map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => submitSearch(term)}
                      className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-slate-100 active:bg-slate-200 text-slate-800 rounded-xl"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Popular Searches */}
            {popularSearches.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Popular Searches</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {popularSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => submitSearch(term)}
                      className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 active:bg-slate-50 text-slate-800 rounded-xl"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Quick Department Browse */}
            {quickDepartments.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-xs font-semibold text-slate-500">Quick Browse Categories</h2>
                <div className="grid grid-cols-2 gap-2.5">
                  {quickDepartments.map((cat) => {
                    const safeImg =
                      cat.image && isApprovedFirebaseImageUrl(cat.image) ? cat.image : '';
                    return (
                      <button
                        key={cat.categoryId}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate(getCategoryRouteUrl(cat, categoryMap));
                        }}
                        className="min-h-[56px] p-2.5 rounded-xl border border-slate-200 bg-slate-50 active:bg-slate-100 flex items-center gap-2.5 text-left"
                      >
                        <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {safeImg ? (
                            <img
                              src={safeImg}
                              alt={translateCategoryName(cat.categoryId, cat.categoryName, language)}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <FolderOpen className="w-4 h-4 text-blue-600" />
                          )}
                        </div>
                        <span className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
