import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { DEFAULT_CURRENCY_RATES, type SupportedCurrency } from '../lib/currency';
import { getCategoryRouteUrl } from '../lib/catalogUtils';
import { getUiText, SUPPORTED_LANGUAGES, translateCategoryName } from '../lib/i18n';
import { normalizeStoreBrandName, normalizeSupportEmail } from '../lib/siteIdentity';

export function Footer() {
  const {
    language,
    setLanguage,
    currencyCode,
    setCurrencyCode,
    categories,
    categoryMap,
    settings,
    submitNewsletterSubscription,
    newsletterSubscribed,
    navigate,
  } = useStore();
  const t = getUiText(language);
  const topCategories = categories.filter((c) => c.level === 1).slice(0, 10);
  const companyName = normalizeStoreBrandName(settings?.companyName);
  const socialLinks = settings?.socialLinks || {};

  const [footerEmail, setFooterEmail] = useState('');

  const handleFooterNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!footerEmail.trim()) return;
    await submitNewsletterSubscription({
      name: 'Subscriber',
      email: footerEmail.trim(),
      interests: [],
      marketingOptIn: true,
    });
    setFooterEmail('');
  };

  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800 mt-16 pb-20 lg:pb-0">
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
        {/* Brand & Regional Switchers */}
        <div className="lg:col-span-4 space-y-4">
          <div className="font-display text-xl font-bold text-white">{companyName}</div>
          <p className="text-sm text-slate-400 leading-relaxed">{t.footerTagline}</p>
          <div className="text-xs text-slate-400 space-y-1">
            <div>Support: {normalizeSupportEmail(settings?.supportEmail)}</div>
            {settings?.supportPhone && <div>Phone: {settings.supportPhone}</div>}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUPPORTED_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                className={`px-2 py-1 text-[11px] font-semibold rounded border transition-colors ${
                  language === l.code
                    ? 'border-blue-500 text-white bg-blue-600'
                    : 'border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {l.nativeLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(DEFAULT_CURRENCY_RATES) as SupportedCurrency[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setCurrencyCode(code)}
                className={`px-2 py-1 text-[11px] font-mono-tabular font-semibold rounded border transition-colors ${
                  currencyCode === code
                    ? 'border-blue-500 text-white bg-slate-800'
                    : 'border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {code} ({DEFAULT_CURRENCY_RATES[code].symbol})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-4 pt-2 text-xs">
            <a
              href={socialLinks.linkedin || 'https://linkedin.com'}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-white transition-colors"
            >
              LinkedIn
            </a>
            <a
              href={socialLinks.x || 'https://x.com'}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-white transition-colors"
            >
              X / Twitter
            </a>
            <a
              href={socialLinks.facebook || 'https://facebook.com'}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-white transition-colors"
            >
              Facebook
            </a>
            <a
              href={socialLinks.instagram || 'https://instagram.com'}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-white transition-colors"
            >
              Instagram
            </a>
          </div>
        </div>

        {/* Storefront Marketplace Links */}
        <div className="lg:col-span-2">
          <h3 className="text-sm font-semibold text-white mb-4">Marketplace</h3>
          <ul className="space-y-2.5 text-sm">
            <li>
              <button type="button" onClick={() => navigate('/search')} className="hover:text-white text-left">
                {t.browseCatalog}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/categories')} className="hover:text-white text-left">
                {t.categories}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/brands')} className="hover:text-white text-left">
                {t.brands}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/compare')} className="hover:text-white text-left">
                {t.compare}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/wishlist')} className="hover:text-white text-left">
                {t.wishlist}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/new-arrivals')} className="hover:text-white text-left">
                {t.newArrivals}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/best-sellers')} className="hover:text-white text-left">
                {t.bestSellers}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/trending')} className="hover:text-white text-left">
                {t.trendingProducts}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/deals')} className="hover:text-white text-left">
                {t.dealsPromotions}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/guides')} className="hover:text-white text-left">
                {t.newsBuyingGuides}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/articles')} className="hover:text-white text-left">
                Technical Articles
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/content')} className="hover:text-white text-left">
                Learning & Help Hub
              </button>
            </li>
          </ul>
        </div>

        {/* Support & Policies */}
        <div className="lg:col-span-3">
          <h3 className="text-sm font-semibold text-white mb-4">{t.policiesTitle}</h3>
          <ul className="space-y-2.5 text-sm">
            <li>
              <button type="button" onClick={() => navigate('/about')} className="hover:text-white text-left">
                {t.aboutUs}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/contact')} className="hover:text-white text-left">
                {t.contactUs}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/help')} className="hover:text-white text-left">
                {t.helpCentre}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/returns')} className="hover:text-white text-left">
                {t.returnsPolicy}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/shipping')} className="hover:text-white text-left">
                {t.shippingPolicy}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/privacy')} className="hover:text-white text-left">
                {t.privacyPolicy}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => navigate('/terms')} className="hover:text-white text-left">
                {t.termsConditions}
              </button>
            </li>
          </ul>
        </div>

        {/* Categories + Newsletter Box */}
        <div className="lg:col-span-3 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-white mb-3">{t.categories}</h3>
            {topCategories.length === 0 ? (
              <p className="text-xs text-slate-400">{t.featuredCategoriesSub}</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {topCategories.slice(0, 6).map((cat) => (
                  <li key={cat.categoryId}>
                    <button
                      type="button"
                      onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                      className="hover:text-white transition-colors text-left"
                    >
                      {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-white">Newsletter</div>
            {newsletterSubscribed ? (
              <div className="flex items-center gap-2 text-xs text-teal-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t.subscribedSuccess}</span>
              </div>
            ) : (
              <form onSubmit={handleFooterNewsletter} className="flex gap-2">
                <input
                  type="email"
                  required
                  value={footerEmail}
                  onChange={(e) => setFooterEmail(e.target.value)}
                  placeholder="Email address"
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-slate-900 border border-slate-700 text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  {t.go}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800/80 py-5 px-4 lg:px-8 max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <span>&copy; {new Date().getFullYear()} {companyName}</span>
        <span>
          Supplies For Sales · {currencyCode} ({DEFAULT_CURRENCY_RATES[currencyCode].symbol})
        </span>
      </div>
    </footer>
  );
}
