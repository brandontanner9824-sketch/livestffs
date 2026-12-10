import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Copy,
  FileText,
  Flame,
  HelpCircle,
  Package,
  Search,
  Tag,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { ProductCard } from '../components/ProductCard';
import { updateSeoMeta } from '../lib/analytics';
import { buildLocalizedPath, getUiText } from '../lib/i18n';
import { formatCountdownParts } from '../lib/recommendations';
import type { CmsPageEntity, EditorialContentEntity, FaqScope } from '../types/cms';

type HubTab = 'all' | 'guides' | 'articles' | 'blogs' | 'faqs' | 'pages';

function isAllowedPublished(status: string): boolean {
  return status === 'published';
}

export function ContentHubPage({
  initialTab = 'all',
  pageHeading,
}: {
  initialTab?: HubTab;
  pageHeading?: string;
}) {
  const {
    language,
    cmsState,
    categories,
    brands,
    navigate,
    trackContentEngagement,
  } = useStore();
  const t = getUiText(language);

  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Strictly language-isolated published entities
  const guides = useMemo(
    () => cmsState.guides.filter((g) => g.language === language && isAllowedPublished(g.status)),
    [cmsState.guides, language]
  );
  const articles = useMemo(
    () => cmsState.articles.filter((a) => a.language === language && isAllowedPublished(a.status)),
    [cmsState.articles, language]
  );
  const blogs = useMemo(
    () => cmsState.blogs.filter((b) => b.language === language && isAllowedPublished(b.status)),
    [cmsState.blogs, language]
  );
  const faqs = useMemo(
    () =>
      cmsState.faqs
        .filter((f) => f.language === language && isAllowedPublished(f.status))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [cmsState.faqs, language]
  );
  const pages = useMemo(
    () =>
      [...cmsState.pages, ...cmsState.landingPages, ...cmsState.brandPages].filter(
        (p) => p.language === language && isAllowedPublished(p.status)
      ),
    [cmsState.pages, cmsState.landingPages, cmsState.brandPages, language]
  );

  const q = searchQuery.trim().toLowerCase();

  const filteredEditorial = useMemo(() => {
    const items: Array<{ item: EditorialContentEntity; routePrefix: 'guide' | 'article' | 'blog' }> =
      [];
    if (activeTab === 'all' || activeTab === 'guides') {
      guides.forEach((item) => items.push({ item, routePrefix: 'guide' }));
    }
    if (activeTab === 'all' || activeTab === 'articles') {
      articles.forEach((item) => items.push({ item, routePrefix: 'article' }));
    }
    if (activeTab === 'all' || activeTab === 'blogs') {
      blogs.forEach((item) => items.push({ item, routePrefix: 'blog' }));
    }
    if (!q) return items;
    return items.filter(
      ({ item }) =>
        item.title.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.format.toLowerCase().includes(q)
    );
  }, [activeTab, guides, articles, blogs, q]);

  const filteredFaqs = useMemo(() => {
    if (activeTab !== 'all' && activeTab !== 'faqs') return [];
    if (!q) return faqs;
    return faqs.filter(
      (f) => f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)
    );
  }, [activeTab, faqs, q]);

  const filteredPages = useMemo(() => {
    if (activeTab !== 'all' && activeTab !== 'pages') return [];
    if (!q) return pages;
    return pages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.seoDescription.toLowerCase().includes(q)
    );
  }, [activeTab, pages, q]);

  const routePath =
    initialTab === 'guides'
      ? '/guides'
      : initialTab === 'articles'
      ? '/articles'
      : initialTab === 'blogs'
      ? '/blog'
      : '/content';

  const title =
    pageHeading ||
    (initialTab === 'guides'
      ? t.newsBuyingGuides
      : initialTab === 'articles'
      ? 'Technical Articles & Industry Briefs'
      : initialTab === 'blogs'
      ? 'Commercial News & Marketplace Blog'
      : 'Learning Centre, Buying Guides & Help Hub');

  useEffect(() => {
    const origin = 'https://supplies-for-sales.com';
    updateSeoMeta({
      title: `${title} (${language.toUpperCase()})`,
      description: `Searchable ${language.toUpperCase()} buying guides, product comparisons, technical articles, FAQs, and procurement pages.`,
      canonicalPath: buildLocalizedPath(language, routePath),
      language,
      jsonLd: [
        {
          '@type': 'CollectionPage',
          name: title,
          inLanguage: language,
          url: `${origin}${buildLocalizedPath(language, routePath)}`,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', url: `${origin}/${language}/` },
            { '@type': 'ListItem', position: 2, name: title, url: `${origin}${buildLocalizedPath(language, routePath)}` },
          ],
        },
      ],
    });
  }, [title, language, routePath]);

  const openEditorial = (prefix: 'guide' | 'article' | 'blog', item: EditorialContentEntity) => {
    trackContentEngagement({
      language,
      contentType: item.kind,
      contentId: item.contentId,
      title: item.title,
      event: 'click',
    });
    navigate(`/${prefix}/${item.slug}`);
  };

  const openCmsPage = (p: CmsPageEntity) => {
    const prefix =
      p.collectionKind === 'landingPages'
        ? 'campaign'
        : p.collectionKind === 'brandPages'
        ? 'brand-hub'
        : 'p';
    trackContentEngagement({
      language,
      contentType: p.collectionKind,
      contentId: p.pageId,
      title: p.title,
      event: 'click',
    });
    navigate(`/${prefix}/${p.slug}`);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-8">
      <Breadcrumbs items={[{ label: title }]} />

      <div className="rounded-2xl bg-slate-950 text-white p-6 sm:p-10 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-mono-tabular font-semibold text-blue-400">
              {language.toUpperCase()} CONTENT HUB · FIRESTORE LIVE
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-white">{title}</h1>
            <p className="text-sm text-slate-300">
              Explore {guides.length} buying guides, {articles.length + blogs.length} articles, {faqs.length} FAQs, and {pages.length} dedicated landing pages in {language.toUpperCase()}.
            </p>
          </div>

          <div className="relative w-full lg:w-96 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${language.toUpperCase()} guides, articles, FAQs...`}
              className="w-full h-11 pl-10 pr-4 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar touch-scroll-x pt-2 border-t border-slate-800">
          {(
            [
              { id: 'all', label: `All (${guides.length + articles.length + blogs.length + faqs.length + pages.length})` },
              { id: 'guides', label: `Buying Guides (${guides.length})` },
              { id: 'articles', label: `Articles (${articles.length})` },
              { id: 'blogs', label: `Blog (${blogs.length})` },
              { id: 'faqs', label: `FAQs (${faqs.length})` },
              { id: 'pages', label: `Landing Pages (${pages.length})` },
            ] as Array<{ id: HubTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`touch-snap-start min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Cards */}
      {filteredEditorial.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>Published Guides & Articles</span>
            </h2>
            <span className="text-xs font-mono-tabular text-slate-500">
              {filteredEditorial.length} items
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredEditorial.map(({ item, routePrefix }) => (
              <article
                key={`${item.kind}-${item.contentId}`}
                onClick={() => openEditorial(routePrefix, item)}
                className="group cursor-pointer bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-blue-600/50 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/9] bg-slate-100 border-b border-slate-100 flex items-center justify-center overflow-hidden">
                    {item.featuredImage ? (
                      <img
                        src={item.featuredImage}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <FileText className="w-8 h-8 text-slate-300" />
                    )}
                  </div>
                  <div className="p-5 space-y-2">
                    <div className="text-[11px] font-mono-tabular text-blue-600 font-semibold uppercase">
                      {item.format.replace('_', ' ')} · {item.readTimeMinutes || 5} min
                    </div>
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-600">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                      {item.excerpt || item.content}
                    </p>
                  </div>
                </div>
                <div className="px-5 pb-5 flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1 group-hover:text-blue-600">
                    <span>{t.readGuide}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-400">
                    {item.publishedDate}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Published Landing & Brand Hub Pages */}
      {filteredPages.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">
            Campaigns, Brand Hubs & Info Pages ({filteredPages.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredPages.map((pg) => (
              <button
                key={pg.pageId}
                type="button"
                onClick={() => openCmsPage(pg)}
                className="text-left p-5 rounded-xl border border-slate-200 hover:border-blue-600 bg-white space-y-2 transition-colors"
              >
                <div className="text-[11px] font-mono-tabular text-blue-600 font-semibold uppercase">
                  {pg.collectionKind} · {pg.pageType}
                </div>
                <div className="text-base font-bold text-slate-900">{pg.title}</div>
                <p className="text-xs text-slate-600 line-clamp-2">{pg.seoDescription}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Language-isolated FAQs preview */}
      {filteredFaqs.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-blue-600" />
              <span>Frequently Asked Questions ({filteredFaqs.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/faq')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Open Full FAQ Center
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredFaqs.slice(0, 6).map((faq) => (
              <div key={faq.faqId} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                <div className="text-[11px] font-mono-tabular text-slate-500 uppercase">{faq.scope}</div>
                <div className="text-sm font-bold text-slate-900">{faq.question}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredEditorial.length === 0 && filteredPages.length === 0 && filteredFaqs.length === 0 && (
        <div className="p-8 rounded-2xl border border-slate-200 bg-slate-50 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900">
            No {language.toUpperCase()} content entries matched your query yet.
          </p>
          <p className="text-xs text-slate-500">
            Publish language-isolated guides, articles, or FAQs in the Admin Content & Marketing Studio.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveTab('all');
            }}
            className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Quick Category & Brand Links */}
      {(categories.length > 0 || brands.length > 0) && (
        <section className="pt-6 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">Popular Departments</h3>
            <div className="flex flex-wrap gap-2">
              {categories.slice(0, 8).map((c) => (
                <button
                  key={c.categoryId}
                  type="button"
                  onClick={() => navigate(`/category/${c.slug}`)}
                  className="px-3 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                >
                  {c.categoryName}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">Featured Partner Brands</h3>
            <div className="flex flex-wrap gap-2">
              {brands.slice(0, 8).map((b) => (
                <button
                  key={b.brandId}
                  type="button"
                  onClick={() => navigate(`/brand/${b.slug}`)}
                  className="px-3 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                >
                  {b.brandName}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export function EditorialDetailPage({
  slug,
  kind,
}: {
  slug: string;
  kind: 'guide' | 'article' | 'blog';
}) {
  const {
    language,
    cmsState,
    blogPosts,
    products,
    categoryMap,
    brandMap,
    navigate,
    trackContentEngagement,
  } = useStore();

  // Strictly match current language first; never bleed other languages
  const entry = useMemo(() => {
    const pools =
      kind === 'guide'
        ? [cmsState.guides, cmsState.articles, cmsState.blogs]
        : kind === 'article'
        ? [cmsState.articles, cmsState.guides, cmsState.blogs]
        : [cmsState.blogs, cmsState.articles, cmsState.guides];

    for (const pool of pools) {
      const found = pool.find(
        (item) =>
          item.language === language &&
          item.status === 'published' &&
          (item.slug === slug || item.contentId === slug)
      );
      if (found) return found;
    }

    // Legacy Firestore blogPosts collection compatibility (only when language matches or isn't specified)
    const legacy = blogPosts.find((b) => b.slug === slug);
    if (legacy && (!('language' in legacy) || (legacy as { language?: string }).language === language)) {
      const normalized: EditorialContentEntity = {
        contentId: legacy.postId || legacy.slug,
        kind: 'blog',
        format: 'buying_guide',
        language,
        title: legacy.title,
        slug: legacy.slug,
        excerpt: legacy.excerpt || legacy.content.slice(0, 140),
        content: legacy.content,
        featuredImage: legacy.featuredImage,
        linkedProductIds: [],
        guideSections: [],
        readTimeMinutes: legacy.readTimeMinutes || 5,
        seoTitle: legacy.seoTitle || legacy.title,
        seoDescription: legacy.seoDescription || legacy.excerpt || legacy.title,
        canonicalUrl: `/${language}/${kind}/${legacy.slug}`,
        schemaType: 'Article',
        status: 'published',
        author: 'SuppliesForSales Editorial',
        publishedDate: new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString(),
      };
      return normalized;
    }
    return null;
  }, [cmsState, blogPosts, kind, slug, language]);

  const linkedProducts = useMemo(() => {
    if (!entry) return [];
    const byId = new Map(products.map((p) => [p.productId, p]));
    const explicit = entry.linkedProductIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (explicit.length > 0) return explicit;
    if (entry.categoryId) {
      return products.filter((p) => p.categoryId === entry.categoryId).slice(0, 4);
    }
    if (entry.brandId) {
      return products.filter((p) => p.brandId === entry.brandId).slice(0, 4);
    }
    return [];
  }, [entry, products]);

  // Track view + time spent on mount/unmount
  useEffect(() => {
    if (!entry) return;
    const mountedAt = Date.now();
    trackContentEngagement({
      language,
      contentType: entry.kind,
      contentId: entry.contentId,
      title: entry.title,
      event: 'view',
    });
    return () => {
      const elapsedSec = Math.max(1, Math.round((Date.now() - mountedAt) / 1000));
      trackContentEngagement({
        language,
        contentType: entry.kind,
        contentId: entry.contentId,
        title: entry.title,
        event: 'view',
        timeSeconds: Math.min(elapsedSec, 1800),
      });
    };
  }, [entry?.contentId, language]);

  useEffect(() => {
    if (!entry) return;
    const origin = 'https://supplies-for-sales.com';
    const path = buildLocalizedPath(language, `/${kind}/${entry.slug}`);
    updateSeoMeta({
      title: entry.seoTitle || entry.title,
      description: entry.seoDescription || entry.excerpt || entry.title,
      canonicalPath: path,
      language,
      ogType: 'article',
      image: entry.featuredImage,
      jsonLd: [
        {
          '@type': 'Article',
          headline: entry.title,
          description: entry.seoDescription || entry.excerpt,
          inLanguage: language,
          author: { '@type': 'Organization', name: entry.author || 'Editorial Team' },
          datePublished: entry.publishedDate,
          dateModified: entry.updatedAt.slice(0, 10),
          ...(entry.featuredImage ? { image: [entry.featuredImage] } : {}),
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', url: `${origin}/${language}/` },
            { '@type': 'ListItem', position: 2, name: 'Guides', url: `${origin}${buildLocalizedPath(language, '/guides')}` },
            { '@type': 'ListItem', position: 3, name: entry.title, url: `${origin}${path}` },
          ],
        },
      ],
    });
  }, [entry, kind, language]);

  if (!entry) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-14 space-y-4">
        <Breadcrumbs
          items={[
            { label: 'Content Hub', href: '/content' },
            { label: `Not Found (${language.toUpperCase()})` },
          ]}
        />
        <div className="border border-slate-200 rounded-2xl p-8 bg-slate-50 space-y-3">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Requested {kind} is not published in {language.toUpperCase()}
          </h1>
          <p className="text-sm text-slate-600">
            Language isolation prevents mixing content across storefronts. Browse available guides in your selected language below.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/guides')}
              className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
            >
              Browse {language.toUpperCase()} Buying Guides
            </button>
            <button
              type="button"
              onClick={() => navigate('/content')}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg"
            >
              Open Content Hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  const linkedCategory = entry.categoryId ? categoryMap.get(entry.categoryId) : undefined;
  const linkedBrand = entry.brandId ? brandMap.get(entry.brandId) : undefined;

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-10">
      <Breadcrumbs
        items={[
          { label: 'Content Hub', href: '/content' },
          { label: kind === 'guide' ? 'Buying Guides' : 'Articles', href: kind === 'guide' ? '/guides' : '/articles' },
          { label: entry.title },
        ]}
      />

      <article className="max-w-4xl space-y-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-slate-500">
            <span className="font-semibold text-blue-600 uppercase">
              {entry.language.toUpperCase()} · {entry.format.replace('_', ' ')}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {entry.readTimeMinutes || 5} min read
            </span>
            <span>·</span>
            <span>{entry.publishedDate}</span>
            {entry.author && (
              <>
                <span>·</span>
                <span>{entry.author}</span>
              </>
            )}
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
            {entry.title}
          </h1>

          {entry.excerpt && (
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed">{entry.excerpt}</p>
          )}

          {(linkedCategory || linkedBrand) && (
            <div className="flex flex-wrap gap-2 pt-1">
              {linkedCategory && (
                <button
                  type="button"
                  onClick={() => navigate(`/category/${linkedCategory.slug}`)}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                >
                  Category: {linkedCategory.categoryName}
                </button>
              )}
              {linkedBrand && (
                <button
                  type="button"
                  onClick={() => navigate(`/brand/${linkedBrand.slug}`)}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                >
                  Brand: {linkedBrand.brandName}
                </button>
              )}
            </div>
          )}
        </div>

        {entry.featuredImage && (
          <img
            src={entry.featuredImage}
            alt={entry.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-[440px] object-cover rounded-2xl border border-slate-200"
          />
        )}

        <div className="prose max-w-none text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
          {entry.content}
        </div>

        {/* Structured Buying Guide Subsections */}
        {entry.guideSections && entry.guideSections.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            {entry.guideSections.map((sec, idx) => (
              <section
                key={`${sec.subType}-${idx}`}
                className="p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
              >
                <div className="text-[11px] font-mono-tabular font-semibold text-blue-600 uppercase">
                  {sec.subType.replace(/_/g, ' ')}
                </div>
                <h2 className="text-base font-bold text-slate-900">{sec.heading}</h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {sec.body}
                </p>
              </section>
            ))}
          </div>
        )}
      </article>

      {/* Live Firestore Products Referenced in Guide */}
      {linkedProducts.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Package className="w-5 h-5 text-blue-600" />
              <span>Recommended Equipment & Supplies</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Browse Full Catalog
            </button>
          </div>
          <div
            onClick={() =>
              trackContentEngagement({
                language,
                contentType: entry.kind,
                contentId: entry.contentId,
                title: entry.title,
                event: 'click',
              })
            }
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6"
          >
            {linkedProducts.map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const FAQ_SCOPE_OPTIONS: Array<{ id: 'all' | FaqScope; label: string }> = [
  { id: 'all', label: 'All Topics' },
  { id: 'shipping', label: 'Shipping' },
  { id: 'warranty', label: 'Warranty' },
  { id: 'returns', label: 'Returns' },
  { id: 'category', label: 'Categories' },
  { id: 'brand', label: 'Brands' },
  { id: 'product', label: 'Products' },
  { id: 'general', label: 'General & Quotes' },
];

export function DynamicFaqPage() {
  const { language, cmsState, navigate } = useStore();
  const t = getUiText(language);

  const [scope, setScope] = useState<'all' | FaqScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({});

  const visibleFaqs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cmsState.faqs
      .filter((f) => {
        if (f.language !== language || f.status !== 'published') return false;
        if (scope !== 'all' && f.scope !== scope) return false;
        if (!q) return true;
        return (
          f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [cmsState.faqs, language, scope, searchQuery]);

  useEffect(() => {
    const origin = 'https://supplies-for-sales.com';
    updateSeoMeta({
      title: `${t.helpCentre} & FAQs (${language.toUpperCase()})`,
      description: `Frequently asked questions on EU shipping, commercial warranties, RMA returns, and wholesale invoicing (${language.toUpperCase()}).`,
      canonicalPath: buildLocalizedPath(language, '/faq'),
      language,
      jsonLd: [
        {
          '@type': 'FAQPage',
          mainEntity: visibleFaqs.slice(0, 20).map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer,
            },
          })),
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', url: `${origin}${buildLocalizedPath(language, '/')}` },
            { '@type': 'ListItem', position: 2, name: t.helpCentre, url: `${origin}${buildLocalizedPath(language, '/faq')}` },
          ],
        },
      ],
    });
  }, [visibleFaqs, language, t.helpCentre]);

  return (
    <div className="max-w-4xl mx-auto px-4 lg:px-8 py-6 pb-20 space-y-6">
      <Breadcrumbs items={[{ label: t.helpCentre }]} />

      <div className="space-y-2">
        <div className="text-xs font-mono-tabular font-semibold text-blue-600">
          {language.toUpperCase()} DYNAMIC KNOWLEDGE BASE
        </div>
        <h1 className="font-display text-3xl font-bold text-slate-900">
          {t.helpCentre} & Frequently Asked Questions
        </h1>
        <p className="text-sm text-slate-500">
          Live procurement, shipping, warranty, and product FAQs synchronized from Firestore.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search questions or policy answers..."
            className="w-full h-11 pl-10 pr-4 text-sm border border-slate-200 rounded-lg bg-white"
          />
        </div>
        <button
          type="button"
          onClick={() => navigate('/contact')}
          className="h-11 px-4 bg-slate-900 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
        >
          Contact Support Desk
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FAQ_SCOPE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setScope(opt.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              scope === opt.id
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {visibleFaqs.length === 0 ? (
        <div className="p-8 rounded-2xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
          No {language.toUpperCase()} FAQs match your filter yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-white overflow-hidden">
          {visibleFaqs.map((faq, idx) => {
            const isOpen = openFaqIds[faq.faqId] ?? idx < 3;
            return (
              <div key={faq.faqId} className="p-5">
                <button
                  type="button"
                  onClick={() =>
                    setOpenFaqIds((prev) => ({ ...prev, [faq.faqId]: !isOpen }))
                  }
                  className="w-full flex items-center justify-between gap-4 text-left"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono-tabular font-semibold text-blue-600 uppercase">
                      {faq.scope}
                    </span>
                    <div className="text-sm sm:text-base font-bold text-slate-900">
                      {faq.question}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {faq.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DealsPromotionsPage() {
  const {
    language,
    cmsState,
    products,
    categoryMap,
    brandMap,
    navigate,
    trackContentEngagement,
  } = useStore();
  const t = getUiText(language);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activePromos = useMemo(
    () =>
      cmsState.promotions.filter(
        (p) =>
          p.language === language &&
          (p.status === 'active' || p.status === 'scheduled')
      ),
    [cmsState.promotions, language]
  );

  const discountedProducts = useMemo(
    () =>
      products.filter(
        (p) => typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.price
      ),
    [products]
  );

  useEffect(() => {
    updateSeoMeta({
      title: `${t.dealsPromotions} (${language.toUpperCase()})`,
      description: `Active flash sales, coupon codes, wholesale volume discounts, and markdowns in ${language.toUpperCase()}.`,
      canonicalPath: buildLocalizedPath(language, '/deals'),
      language,
    });
  }, [language, t.dealsPromotions]);

  const handleCopyCode = (code: string, promoId: string, title: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    trackContentEngagement({
      language,
      contentType: 'promotion',
      contentId: promoId,
      title,
      event: 'click',
    });
    window.setTimeout(() => setCopiedCode(''), 2500);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-10">
      <Breadcrumbs items={[{ label: t.dealsPromotions }]} />

      <div className="rounded-2xl bg-slate-950 text-white p-6 sm:p-10 space-y-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400">
          <Flame className="w-4 h-4" />
          <span>{language.toUpperCase()} COMMERCIAL CAMPAIGNS</span>
        </div>
        <h1 className="font-display text-3xl font-bold text-white">
          {t.dealsPromotions}
        </h1>
        <p className="text-sm text-slate-300 max-w-2xl">
          Live coupon promotions, flash sale windows, and discounted catalog stock isolated for {language.toUpperCase()}.
        </p>
      </div>

      {/* Active CMS Promotions */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">
          Active Campaigns & Voucher Codes ({activePromos.length})
        </h2>
        {activePromos.length === 0 ? (
          <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
            No scheduled promotions active for {language.toUpperCase()} right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {activePromos.map((promo) => {
              const targetEnd = new Date(promo.endAt).getTime();
              const parts = Number.isFinite(targetEnd)
                ? formatCountdownParts(targetEnd, nowMs)
                : null;
              const targetCat = promo.targetCategoryId
                ? categoryMap.get(promo.targetCategoryId)
                : undefined;
              const targetBrand = promo.targetBrandId
                ? brandMap.get(promo.targetBrandId)
                : undefined;

              return (
                <article
                  key={promo.promotionId}
                  className="border border-slate-200 rounded-2xl p-5 bg-white flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className="font-semibold text-blue-600 uppercase">
                        {promo.promotionType.replace('_', ' ')}
                      </span>
                      <span className="text-slate-500 uppercase">{promo.status}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{promo.title}</h3>
                    {promo.bannerHeadline && (
                      <p className="text-xs text-slate-600">{promo.bannerHeadline}</p>
                    )}
                    <div className="text-xs font-mono-tabular text-slate-700 pt-1">
                      {promo.promotionType === 'free_shipping'
                        ? 'Free Commercial Freight'
                        : promo.promotionType === 'fixed'
                        ? `Save €${promo.discountValue.toFixed(2)}`
                        : `Save ${promo.discountValue}%`}
                      {promo.minimumSpendEur > 0 ? ` · Min €${promo.minimumSpendEur}` : ''}
                    </div>
                    {parts && (
                      <div className="text-xs font-mono-tabular text-amber-700 font-semibold">
                        Ends in {parts.days}d {parts.hours}:{parts.minutes}:{parts.seconds}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    {promo.couponCode ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCode(promo.couponCode!, promo.promotionId, promo.title)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-mono-tabular font-semibold rounded-lg"
                      >
                        {copiedCode === promo.couponCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-teal-400" />
                            <span>Copied {promo.couponCode}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Code: {promo.couponCode}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Tag className="w-3.5 h-3.5" />
                        Automatic discount
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          targetCat
                            ? `/category/${targetCat.slug}`
                            : targetBrand
                            ? `/brand/${targetBrand.slug}`
                            : '/search?sort=on_sale'
                        )
                      }
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Shop Offer →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Discounted Live Inventory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">
            Discounted Catalog Inventory ({discountedProducts.length})
          </h2>
          <button
            type="button"
            onClick={() => navigate('/search?sort=on_sale')}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            View All Sale Items
          </button>
        </div>

        {discountedProducts.length === 0 ? (
          <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
            Explore full live inventory in the searchable catalog.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {discountedProducts.slice(0, 16).map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
