import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  FlaskConical,
  FolderOpen,
  Globe,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Mail,
  Megaphone,
  SearchCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatCurrency, slugify } from '../../lib/catalogUtils';
import { buildMultilingualXmlSitemap } from '../../lib/cmsFirestoreService';
import { type AdminCommandState } from '../../lib/adminCommandStore';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../../lib/i18n';
import {
  loadGrowthMarketplaceState,
  saveGrowthMarketplaceState,
  type AbTestExperiment,
  type AffiliatePartnerRecord,
  type GrowthMarketplaceState,
} from '../../lib/growthMarketplaceStore';
import type { CmsPageEntity } from '../../types/cms';
import type { Brand, Category, Order, Product } from '../../types/ecommerce';
import { BannersPromotionsTab } from './cms/BannersPromotionsTab';
import { EditorialGuidesFaqTab } from './cms/EditorialGuidesFaqTab';
import { EmailSegmentsNotifyTab } from './cms/EmailSegmentsNotifyTab';
import { HomepageManagerTab } from './cms/HomepageManagerTab';
import { MediaLibraryTab } from './cms/MediaLibraryTab';
import { VisualPageBuilderTab } from './cms/VisualPageBuilderTab';

interface AdminMarketingCommandProps {
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allOrders: Order[];
  cmdState: AdminCommandState;
  updateCmdState: (updater: (prev: AdminCommandState) => AdminCommandState) => void;
  onNotice: (msg: string) => void;
}

type MarketingSubTab =
  | 'command_centre'
  | 'cms_builder'
  | 'homepage_manager'
  | 'editorial_faq'
  | 'banners_promotions'
  | 'email_segments'
  | 'media_library'
  | 'seo_sitemap'
  | 'affiliates_loyalty'
  | 'ab_ai_studio';

export function AdminMarketingCommand({
  allProducts,
  allCategories,
  allBrands,
  allOrders,
  cmdState,
  updateCmdState,
  onNotice,
}: AdminMarketingCommandProps) {
  const { user, language, cmsState, saveCmsPage } = useStore();
  const [activeLang, setActiveLang] = useState<SupportedLanguage>(language || 'en');
  const [subTab, setSubTab] = useState<MarketingSubTab>('command_centre');
  const [state, setState] = useState<GrowthMarketplaceState>(() => loadGrowthMarketplaceState());

  const updateState = (updater: (prev: GrowthMarketplaceState) => GrowthMarketplaceState) => {
    setState((prev) => {
      const next = updater(prev);
      saveGrowthMarketplaceState(next);
      return next;
    });
  };

  useEffect(() => {
    const sync = () => setState(loadGrowthMarketplaceState());
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, []);

  // Affiliate & A/B states
  const [affName, setAffName] = useState('');
  const [affEmail, setAffEmail] = useState('');
  const [affPercent, setAffPercent] = useState('6');
  const [abName, setAbName] = useState('');
  const [abTarget, setAbTarget] = useState<AbTestExperiment['targetElement']>('banner');
  const [abVarA, setAbVarA] = useState('');
  const [abVarB, setAbVarB] = useState('');

  // AI Marketing Studio state
  const [aiType, setAiType] = useState('buying_guide');
  const [aiTopic, setAiTopic] = useState('');
  const [aiAudience, setAiAudience] = useState('Commercial Equipment & B2B Buyers');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    headline?: string;
    seoTitle?: string;
    seoDescription?: string;
    bodyCopy?: string;
    ctaText?: string;
    emailSubject?: string;
    adHeadlines?: string[];
    crossSellIdeas?: string[];
    faqItems?: Array<{ question?: string; answer?: string }>;
  } | null>(null);

  const metrics = useMemo(() => {
    const paidOrders = allOrders.filter((o) => o.orderStatus !== 'cancelled');
    const totalRevenue = paidOrders.reduce((s, o) => s + (o.grandTotal || 0), 0);
    const aov = paidOrders.length > 0 ? totalRevenue / paidOrders.length : 0;
    const activeProducts = allProducts.filter((p) => p.status === 'active');
    const catTotals = new Map<string, number>();
    activeProducts.forEach((p) => {
      catTotals.set(p.categoryId, (catTotals.get(p.categoryId) || 0) + 1);
    });
    const topCats = Array.from(catTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cid, count]) => ({
        name: allCategories.find((c) => c.categoryId === cid)?.categoryName || cid,
        count,
      }));

    const langPublishedPages = [
      ...cmsState.pages,
      ...cmsState.landingPages,
      ...cmsState.brandPages,
    ].filter((p) => p.language === activeLang && p.status === 'published').length;

    const langPublishedEditorial = [
      ...cmsState.guides,
      ...cmsState.articles,
      ...cmsState.blogs,
    ].filter((e) => e.language === activeLang && e.status === 'published').length;

    const langActivePromos = cmsState.promotions.filter(
      (p) => p.language === activeLang && p.status === 'active'
    ).length;

    const langViews = cmsState.contentAnalytics
      .filter((m) => m.language === activeLang)
      .reduce((s, m) => s + m.views, 0);

    return {
      totalRevenue,
      orderCount: paidOrders.length,
      aov,
      activeProductsCount: activeProducts.length,
      topCats,
      langPublishedPages,
      langPublishedEditorial,
      langActivePromos,
      langViews,
    };
  }, [allOrders, allProducts, allCategories, cmsState, activeLang]);

  const langAnalytics = useMemo(
    () =>
      cmsState.contentAnalytics
        .filter((m) => m.language === activeLang)
        .sort((a, b) => b.views - a.views),
    [cmsState.contentAnalytics, activeLang]
  );

  const handleDownloadXmlSitemap = (langFilter?: SupportedLanguage) => {
    const xml = buildMultilingualXmlSitemap({
      origin: 'https://supplies-for-sales.com',
      languageFilter: langFilter,
      products: allProducts,
      categories: allCategories,
      brands: allBrands,
      pages: [...cmsState.pages, ...cmsState.landingPages, ...cmsState.brandPages],
      guides: cmsState.guides,
      articles: cmsState.articles,
      blogs: cmsState.blogs,
    });
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = langFilter ? `sitemap-${langFilter}.xml` : 'sitemap-multilingual.xml';
    a.click();
    URL.revokeObjectURL(url);
    onNotice(
      langFilter
        ? `Downloaded isolated XML sitemap for /${langFilter}/.`
        : 'Downloaded complete 11-language hreflang XML sitemap.'
    );
  };

  const handleRunAiMarketing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/marketing-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType: aiType,
          topic: `${aiTopic.trim()} (Language: ${activeLang.toUpperCase()})`,
          targetAudience: aiAudience.trim(),
          catalogSummary: `${metrics.activeProductsCount} active SKUs across ${allCategories.length} categories (${metrics.topCats.map((c) => c.name).join(', ')})`,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onNotice(data.error || 'AI Marketing generation failed.');
        return;
      }
      setAiResult(data);
      onNotice(`Generated structured ${activeLang.toUpperCase()} marketing assets.`);
    } catch {
      onNotice('Unable to reach /api/ai/marketing-studio.');
    } finally {
      setAiLoading(false);
    }
  };

  const subNav: Array<{
    id: MarketingSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'command_centre', label: 'Analytics & Overview', icon: BarChart3 },
    { id: 'cms_builder', label: 'Visual Page Builder', icon: Layers },
    { id: 'homepage_manager', label: 'Homepage Manager', icon: LayoutTemplate },
    { id: 'editorial_faq', label: 'Guides, Articles & FAQs', icon: BookOpen },
    { id: 'banners_promotions', label: 'Banners & Promotions', icon: ImagePlus },
    { id: 'email_segments', label: 'Email, Segments & Alerts', icon: Mail },
    { id: 'media_library', label: 'Media Library', icon: FolderOpen },
    { id: 'seo_sitemap', label: 'SEO, Sitemaps & Google', icon: SearchCheck },
    { id: 'affiliates_loyalty', label: 'Affiliates & Loyalty', icon: Users },
    { id: 'ab_ai_studio', label: 'A/B & AI Studio', icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner + Strict 11-Language Workspace Switcher */}
      <section className="bg-slate-950 text-white rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
              <Megaphone className="w-4 h-4" />
              <span>11-Language Isolated Enterprise CMS, Marketing & SEO Platform</span>
            </div>
            <h2 className="font-display text-xl font-bold">
              Content Management & Marketing Command
            </h2>
            <p className="text-xs text-slate-300">
              Drag-and-drop visual page builder, homepage layout manager, buying guides, targeted banners, segmentation, and Firebase Storage media library.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadXmlSitemap(activeLang)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg border border-slate-700"
            >
              <Download className="w-3.5 h-3.5" />
              <span>/{activeLang}/ Sitemap</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadXmlSitemap()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>11-Language Sitemap XML</span>
            </button>
          </div>
        </div>

        {/* Language Isolation Bar */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            <span>Isolated Language Workspace:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SUPPORTED_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setActiveLang(l.code)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular font-bold transition-colors ${
                  activeLang === l.code
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700'
                }`}
                title={`${l.nativeLabel} (/${l.code}/)`}
              >
                {l.shortCode}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {subNav.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                subTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. ANALYTICS & OVERVIEW */}
      {subTab === 'command_centre' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <MetricTile label="Live Catalog Revenue" value={formatCurrency(metrics.totalRevenue)} />
            <MetricTile label="Orders Processed" value={String(metrics.orderCount)} />
            <MetricTile label="Avg Order Value" value={formatCurrency(metrics.aov)} />
            <MetricTile label={`${activeLang.toUpperCase()} Guides & Articles`} value={String(metrics.langPublishedEditorial)} />
            <MetricTile label={`${activeLang.toUpperCase()} Custom Pages`} value={String(metrics.langPublishedPages)} />
            <MetricTile label={`${activeLang.toUpperCase()} Content Views`} value={String(metrics.langViews)} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Content Performance & Conversion Attribution Table */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                {activeLang.toUpperCase()} Content Analytics & Conversion Attribution
              </h3>
              {langAnalytics.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Content views, clicks, dwell time, and attributed conversions populate automatically as shoppers browse /{activeLang}/guides, /articles, and /p/ pages.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Content Title</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3 text-right">Views</th>
                        <th className="py-2 pr-3 text-right">Clicks</th>
                        <th className="py-2 pr-3 text-right">Avg Time</th>
                        <th className="py-2 text-right">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-tabular">
                      {langAnalytics.slice(0, 15).map((row) => {
                        const avgTime =
                          row.views > 0 ? Math.round(row.totalTimeSeconds / row.views) : 0;
                        return (
                          <tr key={row.metricId}>
                            <td className="py-2.5 pr-3 font-sans font-semibold text-slate-900 max-w-xs truncate">
                              {row.title}
                            </td>
                            <td className="py-2.5 pr-3 uppercase text-[11px] text-blue-700">
                              {row.contentType}
                            </td>
                            <td className="py-2.5 pr-3 text-right">{row.views}</td>
                            <td className="py-2.5 pr-3 text-right">{row.clicks}</td>
                            <td className="py-2.5 pr-3 text-right">{avgTime}s</td>
                            <td className="py-2.5 text-right text-slate-500">{row.trafficSource}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 11-Language Content Isolation Coverage */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">11-Language Content Matrix</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {SUPPORTED_LANGUAGES.map((l) => {
                  const guidesCnt = cmsState.guides.filter((g) => g.language === l.code).length;
                  const faqsCnt = cmsState.faqs.filter((f) => f.language === l.code).length;
                  const promosCnt = cmsState.promotions.filter((p) => p.language === l.code).length;
                  return (
                    <div
                      key={l.code}
                      onClick={() => setActiveLang(l.code)}
                      className={`py-2 px-2 rounded flex items-center justify-between cursor-pointer ${
                        activeLang === l.code ? 'bg-blue-50 font-semibold' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span>
                        /{l.code}/ · {l.nativeLabel}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-600">
                        {guidesCnt}G · {faqsCnt}F · {promosCnt}P
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'cms_builder' && (
        <VisualPageBuilderTab
          activeLang={activeLang}
          allProducts={allProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          onNotice={onNotice}
        />
      )}

      {subTab === 'homepage_manager' && (
        <HomepageManagerTab
          activeLang={activeLang}
          allCategories={allCategories}
          allBrands={allBrands}
          onNotice={onNotice}
        />
      )}

      {subTab === 'editorial_faq' && (
        <EditorialGuidesFaqTab
          activeLang={activeLang}
          allProducts={allProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          onNotice={onNotice}
        />
      )}

      {subTab === 'banners_promotions' && (
        <BannersPromotionsTab
          activeLang={activeLang}
          allProducts={allProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          onNotice={onNotice}
        />
      )}

      {subTab === 'email_segments' && (
        <EmailSegmentsNotifyTab
          activeLang={activeLang}
          allCategories={allCategories}
          onNotice={onNotice}
        />
      )}

      {subTab === 'media_library' && (
        <MediaLibraryTab activeLang={activeLang} onNotice={onNotice} />
      )}

      {/* SEO & GOOGLE HUB */}
      {subTab === 'seo_sitemap' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Structured Schema Markup (JSON-LD) & Hreflang Sitemaps</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  ['autoProductSchema', 'Product Schema + Offers'],
                  ['autoBreadcrumbSchema', 'BreadcrumbList Schema'],
                  ['autoFaqSchema', 'FAQPage Schema'],
                  ['autoReviewSchema', 'AggregateRating Schema'],
                  ['autoOrganizationSchema', 'Organization Schema'],
                  ['internalLinkingEnabled', 'Auto Category Cross-Linking'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(state.seoConfig[key])}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        seoConfig: { ...prev.seoConfig, [key]: e.target.checked },
                      }))
                    }
                  />
                  <span className="font-medium text-slate-800">{label}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                robots.txt Configuration
              </label>
              <textarea
                rows={4}
                value={state.seoConfig.robotsTxt}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    seoConfig: { ...prev.seoConfig, robotsTxt: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg bg-slate-50"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDownloadXmlSitemap()}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download 11-Lang Hreflang Sitemap</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadXmlSitemap(activeLang)}
                className="px-4 py-2 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download /{activeLang}/ Sitemap</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              <span>Google Merchant Center, Google Ads & Search Console Hub</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                placeholder="GA4 Measurement ID"
                value={cmdState.googleIntegrations.gaMeasurementId}
                onChange={(e) =>
                  updateCmdState((p) => ({
                    ...p,
                    googleIntegrations: { ...p.googleIntegrations, gaMeasurementId: e.target.value },
                  }))
                }
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Google Merchant Center ID"
                value={cmdState.googleIntegrations.merchantCenterId}
                onChange={(e) =>
                  updateCmdState((p) => ({
                    ...p,
                    googleIntegrations: { ...p.googleIntegrations, merchantCenterId: e.target.value },
                  }))
                }
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Google Ads Conversion ID (AW-...)"
                value={state.seoConfig.googleAdsConversionId}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    seoConfig: { ...prev.seoConfig, googleAdsConversionId: e.target.value },
                  }))
                }
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Performance Max Campaign Name"
                value={state.seoConfig.pmaxCampaignName}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    seoConfig: { ...prev.seoConfig, pmaxCampaignName: e.target.value },
                  }))
                }
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
              <div className="font-bold text-slate-900">Google Shopping Feed Coverage</div>
              <div className="text-slate-600 font-mono-tabular">
                {allProducts.filter((p) => p.status === 'active' && p.mainImage && p.price > 0).length} /{' '}
                {allProducts.length} active SKUs verified with Firebase images & prices.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AFFILIATES & LOYALTY */}
      {subTab === 'affiliates_loyalty' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!affName.trim() || !affEmail.trim()) return;
              const code = `${slugify(affName).toUpperCase().replace(/-/g, '').slice(0, 6)}${Math.floor(10 + Math.random() * 89)}`;
              const rec: AffiliatePartnerRecord = {
                affiliateId: `aff_${Date.now()}`,
                partnerName: affName.trim(),
                email: affEmail.trim(),
                referralCode: code,
                commissionPercent: Math.max(1, Number(affPercent) || 5),
                clicks: 0,
                conversions: 0,
                salesAttributedEur: 0,
                commissionOwedEur: 0,
                status: 'active',
              };
              updateState((prev) => ({ ...prev, affiliates: [rec, ...prev.affiliates] }));
              setAffName('');
              setAffEmail('');
              onNotice(`Registered affiliate partner "${rec.partnerName}" (?ref=${code}).`);
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Affiliate & Referral Network (?ref= Attribution Active)
            </h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <input
                required
                placeholder="Partner Name"
                value={affName}
                onChange={(e) => setAffName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                type="email"
                placeholder="Partner Email"
                value={affEmail}
                onChange={(e) => setAffEmail(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                placeholder="Commission %"
                value={affPercent}
                onChange={(e) => setAffPercent(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Register Affiliate Partner
            </button>
            <div className="divide-y divide-slate-100">
              {state.affiliates.map((a) => (
                <div key={a.affiliateId} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {a.partnerName}{' '}
                      <span className="font-mono-tabular text-blue-600">?ref={a.referralCode}</span>
                    </div>
                    <div className="text-slate-500">
                      {a.commissionPercent}% commission · Attributed:{' '}
                      {formatCurrency(a.salesAttributedEur)}
                    </div>
                  </div>
                  <span className="font-mono-tabular font-semibold text-teal-700">
                    Owed {formatCurrency(a.commissionOwedEur)}
                  </span>
                </div>
              ))}
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Loyalty & Points Multiplier Campaigns</h3>
            <div className="space-y-2.5">
              {state.loyaltyCampaigns.map((lc) => (
                <div
                  key={lc.campaignId}
                  className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{lc.title}</div>
                    <div className="text-slate-600 font-mono-tabular">
                      {lc.pointsMultiplier}× Multiplier · +{lc.bonusPoints} Bonus Pts · {lc.campaignType}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        loyaltyCampaigns: prev.loyaltyCampaigns.map((x) =>
                          x.campaignId === lc.campaignId
                            ? { ...x, status: x.status === 'active' ? 'ended' : 'active' }
                            : x
                        ),
                      }))
                    }
                    className={`px-3 py-1 rounded font-semibold ${
                      lc.status === 'active'
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {lc.status}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* A/B TESTING & AI STUDIO */}
      {subTab === 'ab_ai_studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <span>AI Marketing, SEO & Content Studio ({activeLang.toUpperCase()})</span>
            </div>
            <form onSubmit={handleRunAiMarketing} className="space-y-3 text-xs">
              <select
                value={aiType}
                onChange={(e) => setAiType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="buying_guide">SEO Buying Guide</option>
                <option value="landing_page">High-Converting Landing Page</option>
                <option value="email_campaign">Promotional Email Sequence</option>
                <option value="google_ads_pmax">Google Ads / PMax Copy</option>
                <option value="faq_schema">Product & Category FAQ</option>
              </select>
              <input
                required
                placeholder="Campaign Topic / Category Focus *"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                placeholder="Target Customer Segment"
                value={aiAudience}
                onChange={(e) => setAiAudience(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {aiLoading
                    ? 'Generating Campaign Assets...'
                    : `Generate ${activeLang.toUpperCase()} Copy & SEO`}
                </span>
              </button>
            </form>

            {aiResult && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                <div className="font-bold text-slate-900 text-sm">{aiResult.headline}</div>
                <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                  {aiResult.bodyCopy}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const slug = slugify(aiResult.headline || aiTopic) || `campaign-${Date.now()}`;
                    const page: CmsPageEntity = {
                      pageId: `cms_${activeLang}_${Date.now()}`,
                      collectionKind: 'pages',
                      language: activeLang,
                      title: aiResult.headline || aiTopic,
                      slug,
                      pageType: 'buying_guide',
                      status: 'draft',
                      version: 1,
                      seoTitle: aiResult.seoTitle || aiResult.headline || aiTopic,
                      seoDescription: aiResult.seoDescription || '',
                      canonicalUrl: `https://supplies-for-sales.com/${activeLang}/p/${slug}`,
                      schemaType: 'WebPage',
                      blocks: [
                        {
                          blockId: `blk_${Date.now()}_1`,
                          sectionTitle: 'AI Generated Hero',
                          columns: 1,
                          blockType: 'hero_banner',
                          headline: aiResult.headline || aiTopic,
                          body: aiResult.bodyCopy || '',
                          ctaLabel: aiResult.ctaText || 'Browse Catalog',
                          ctaLink: `/${activeLang}/search`,
                          backgroundStyle: 'slate',
                        },
                        ...(aiResult.faqItems || []).map((f, idx) => ({
                          blockId: `blk_${Date.now()}_faq_${idx}`,
                          sectionTitle: 'FAQ',
                          columns: 1 as const,
                          blockType: 'faq_accordion' as const,
                          headline: f.question || 'FAQ',
                          body: f.answer || '',
                          backgroundStyle: 'white' as const,
                        })),
                      ],
                      author: user?.displayName || 'Admin',
                      updatedAt: new Date().toISOString(),
                    };
                    await saveCmsPage(page);
                    setSubTab('cms_builder');
                    onNotice(
                      `Saved AI campaign as draft in /${activeLang}/p/${page.slug} and opened Visual Page Builder.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 text-white font-semibold rounded-lg"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Push into {activeLang.toUpperCase()} Visual Page Builder</span>
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!abName.trim() || !abVarA.trim() || !abVarB.trim()) return;
              const exp: AbTestExperiment = {
                testId: `ab_${Date.now()}`,
                name: abName.trim(),
                targetElement: abTarget,
                variantALabel: abVarA.trim(),
                variantBLabel: abVarB.trim(),
                trafficSplitPercent: 50,
                variantAConversions: 0,
                variantBConversions: 0,
                variantAViews: 0,
                variantBViews: 0,
                winner: 'pending',
                status: 'running',
              };
              updateState((prev) => ({ ...prev, abTests: [exp, ...prev.abTests] }));
              setAbName('');
              setAbVarA('');
              setAbVarB('');
              onNotice(`Started A/B experiment "${exp.name}".`);
            }}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-blue-600" />
              <span>Conversion A/B Testing Studio ({state.abTests.length})</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                required
                placeholder="Experiment Name"
                value={abName}
                onChange={(e) => setAbName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={abTarget}
                onChange={(e) => setAbTarget(e.target.value as AbTestExperiment['targetElement'])}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="banner">Hero Banner</option>
                <option value="cta_button">CTA Button</option>
                <option value="pricing_display">Pricing Display</option>
                <option value="checkout_variation">Checkout Layout</option>
                <option value="landing_page">Landing Page</option>
              </select>
              <input
                required
                placeholder="Variant A (Control)"
                value={abVarA}
                onChange={(e) => setAbVarA(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                required
                placeholder="Variant B (Challenger)"
                value={abVarB}
                onChange={(e) => setAbVarB(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Launch 50/50 Experiment
            </button>

            <div className="space-y-2.5 pt-2">
              {state.abTests.map((t) => {
                const rateA =
                  t.variantAViews > 0 ? ((t.variantAConversions / t.variantAViews) * 100).toFixed(2) : '0.00';
                const rateB =
                  t.variantBViews > 0 ? ((t.variantBConversions / t.variantBViews) * 100).toFixed(2) : '0.00';
                return (
                  <div
                    key={t.testId}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{t.name}</span>
                      <span className="font-mono-tabular uppercase text-blue-700 font-semibold">
                        {t.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular text-slate-600">
                      <div>
                        A ({t.variantALabel}): {rateA}% CR ({t.variantAConversions}/{t.variantAViews})
                      </div>
                      <div>
                        B ({t.variantBLabel}): {rateB}% CR ({t.variantBConversions}/{t.variantBViews})
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-lg font-bold font-mono-tabular text-slate-900 truncate">{value}</div>
      <div className="text-[11px] text-slate-500 mt-1">{label}</div>
    </div>
  );
}
