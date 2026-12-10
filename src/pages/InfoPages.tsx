import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Globe,
  Headphones,
  Mail,
  Package,
  Phone,
  Send,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { TrustBar } from '../components/TrustBar';
import { updateSeoMeta } from '../lib/analytics';
import { getCategoryRouteUrl } from '../lib/catalogUtils';
import { buildLocalizedPath, SUPPORTED_LANGUAGES, translateCategoryName } from '../lib/i18n';

type EnquiryType = 'support' | 'business' | 'supplier' | 'partnership';

export function InfoPage({ page }: { page: string }) {
  const {
    language,
    settings,
    blogPosts,
    products,
    categories,
    categoryMap,
    brands,
    navigate,
  } = useStore();
  const company = settings?.companyName || 'Supplies For Sales';
  const supportEmail = settings?.supportEmail || 'support@supplies-for-sales.com';
  const supportPhone = settings?.supportPhone || '+1 (800) 555-0199';

  const [enquiryType, setEnquiryType] = useState<EnquiryType>('support');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactCompany, setContactCompany] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const activeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.status === 'active' && c.level === 1)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const activeBrands = useMemo(
    () => brands.filter((b) => b.status === 'active'),
    [brands]
  );

  const pages: Record<string, { title: string; subtitle: string; body: string[] }> = {
    about: {
      title: `About ${company}`,
      subtitle: 'Scalable enterprise & consumer marketplace infrastructure synchronized in real time with Cloud Firestore.',
      body: [
        `${company} connects verified industrial, commercial, electronics, home, and office brands directly with businesses and consumers across ${SUPPORTED_LANGUAGES.length} languages.`,
        'Our live product catalog, multi-warehouse inventory levels, and pricing synchronize continuously through Cloud Firestore so procurement teams and shoppers always see accurate availability.',
      ],
    },
    contact: {
      title: 'Contact Us',
      subtitle: 'Customer support, commercial B2B quotations, supplier onboarding, and strategic partnerships.',
      body: [
        `Email: ${supportEmail}`,
        `Phone: ${supportPhone}`,
      ],
    },
    shipping: {
      title: 'Shipping Information',
      subtitle: 'Multi-warehouse fulfillment and freight dispatch.',
      body: [
        'Orders are routed automatically to the closest stocked warehouse for fast dispatch.',
        'Standard commercial freight and parcel delivery tracking numbers appear in your Orders dashboard as soon as your shipment leaves the dock.',
      ],
    },
    returns: {
      title: 'Returns Policy',
      subtitle: '30-day straightforward commercial and retail returns.',
      body: [
        'Unused items in original manufacturer packaging may be returned within 30 days of delivery.',
        'Defective hardware or transit-damaged shipments qualify for immediate replacement or full credit.',
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      subtitle: 'Zero-trust customer data isolation.',
      body: [
        'Customer profiles, addresses, and order records are isolated by authenticated user identity and protected by strict Firestore security rules.',
        'We never sell customer contact or procurement data to third parties.',
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      subtitle: 'Marketplace terms of sale and commercial procurement.',
      body: [
        'All orders are subject to live warehouse stock confirmation and standard carrier transit schedules.',
        'Commercial quotations remain valid through the expiration date printed on each quote document.',
      ],
    },
    faq: {
      title: 'Frequently Asked Questions',
      subtitle: 'Answers on live inventory, quotations, and shipping.',
      body: [
        'How accurate is product availability? Every product and warehouse stock figure syncs directly from Firestore.',
        'How do I request a business quote? Sign in and click Quote on any product page.',
        'Do you support Google Merchant Center & bulk procurement? Yes, our catalog schema includes GTIN, MPN, and Google Product Category taxonomies.',
      ],
    },
  };

  const entry = pages[page] || pages.about;

  useEffect(() => {
    updateSeoMeta({
      title: `${entry.title} | ${company}`,
      description: entry.subtitle,
      canonicalPath: buildLocalizedPath(language, `/${page}`),
      language,
    });
  }, [entry.title, entry.subtitle, company, page, language]);

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim() || !contactMessage.trim()) {
      setContactError('Please complete your name, email address, and enquiry message.');
      return;
    }
    setContactError('');
    const refId = `SFS-${enquiryType.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    try {
      const key = 'sfs_contact_enquiries_v1';
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      const next = [
        {
          refId,
          enquiryType,
          name: contactName.trim(),
          email: contactEmail.trim(),
          company: contactCompany.trim(),
          subject: contactSubject.trim(),
          message: contactMessage.trim(),
          language,
          createdAt: new Date().toISOString(),
        },
        ...(Array.isArray(existing) ? existing : []),
      ].slice(0, 20);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    setSubmittedRef(refId);
    setContactSubject('');
    setContactMessage('');
  };

  if (page === 'about') {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-10">
        <Breadcrumbs items={[{ label: `About ${company}` }]} />

        {/* Hero & Live Marketplace Telemetry */}
        <section className="rounded-2xl border border-slate-200 bg-slate-900 text-white p-6 sm:p-10 space-y-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-300">
              <Building2 className="w-3.5 h-3.5" />
              <span>Multi-Brand Enterprise Marketplace</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold">About {company}</h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {entry.body[0]} {entry.body[1]}
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            {[
              { label: 'Live Firestore Products', value: products.length.toLocaleString() },
              { label: 'Active Categories', value: categories.filter((c) => c.status === 'active').length.toLocaleString() },
              { label: 'Verified Brands', value: activeBrands.length.toLocaleString() },
              { label: 'Storefront Languages', value: `${SUPPORTED_LANGUAGES.length} Regions` },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl bg-white/10 border border-white/15 p-4"
              >
                <div className="text-2xl font-bold font-mono-tabular">{stat.value}</div>
                <div className="text-xs text-slate-300 mt-1">{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Company Mission & Service Commitment */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              icon: Globe,
              title: 'Company Mission',
              body: `Deliver transparent product information, verified technical specifications, and real-time availability across ${SUPPORTED_LANGUAGES.length} European and international storefront languages.`,
            },
            {
              icon: Truck,
              title: 'Marketplace Overview',
              body: 'Unifying multi-brand commercial supplies, equipment, and consumer products under a single real-time Firestore catalog with automated multi-warehouse fulfillment.',
            },
            {
              icon: ShieldCheck,
              title: 'Customer Service & Trust',
              body: 'Every product listing undergoes automated data validation, transparent pricing, secure account isolation, and dedicated B2B and consumer support.',
            },
          ].map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">{pillar.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{pillar.body}</p>
              </div>
            );
          })}
        </section>

        {/* Live Product Categories Overview */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">Product Categories</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Live departments synchronized directly from Firestore
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              View All Categories →
            </button>
          </div>
          {activeCategories.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
              Categories are synchronizing from Firestore.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {activeCategories.slice(0, 12).map((cat) => (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                  className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-4 text-left transition-colors"
                >
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                  </div>
                  <div className="text-xs text-blue-600 mt-1">Explore Department →</div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Live Brand Network */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">Brand Network</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Authorized manufacturers and verified supplier brands in our live catalog
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/brands')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Full Brand Directory →
            </button>
          </div>
          {activeBrands.length === 0 ? (
            <div className="border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
              Brand records are synchronizing from Firestore.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {activeBrands.slice(0, 12).map((brand) => (
                <button
                  key={brand.brandId}
                  type="button"
                  onClick={() => navigate(`/brand/${brand.slug}`)}
                  className="bg-white border border-slate-200 hover:border-blue-500 rounded-xl p-4 text-left transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="text-sm font-bold text-slate-900 truncate">{brand.brandName}</div>
                  <div className="text-[11px] text-slate-500">Brand Store →</div>
                </button>
              ))}
            </div>
          )}
        </section>

        <TrustBar variant="full" className="rounded-xl border border-slate-200" />
      </div>
    );
  }

  if (page === 'contact') {
    const departments = [
      {
        id: 'support' as const,
        title: 'Customer Support',
        desc: 'Order status, delivery tracking, returns, and warranty assistance.',
        contact: supportEmail,
        icon: Headphones,
      },
      {
        id: 'business' as const,
        title: 'Business & Commercial Quotes',
        desc: 'Volume procurement, B2B credit accounts, and multi-site rollouts.',
        contact: supportEmail,
        icon: Building2,
      },
      {
        id: 'supplier' as const,
        title: 'Supplier & Brand Onboarding',
        desc: 'Distributors and manufacturers listing products.',
        contact: supportEmail,
        icon: Package,
      },
      {
        id: 'partnership' as const,
        title: 'Strategic Partnerships',
        desc: 'Logistics carriers, enterprise ERP integrations, and affiliate networks.',
        contact: supportEmail,
        icon: Globe,
      },
    ];

    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-10">
        <Breadcrumbs items={[{ label: 'Contact Us' }]} />

        <div className="space-y-2 max-w-3xl">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
            Contact {company}
          </h1>
          <p className="text-sm sm:text-base text-slate-600">{entry.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Contact Form */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Send an Enquiry</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a department below so your request routes directly to the right team.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {departments.map((dept) => (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setEnquiryType(dept.id)}
                  className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                    enquiryType === dept.id
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {dept.title.split(' ')[0]}
                </button>
              ))}
            </div>

            {submittedRef && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold text-sm">Enquiry Logged — Ref #{submittedRef}</div>
                  <p className="mt-0.5">
                    Our {departments.find((d) => d.id === enquiryType)?.title} desk will reply to{' '}
                    <span className="font-semibold">{contactEmail}</span> within 1 business day.
                  </p>
                </div>
              </div>
            )}

            {contactError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {contactError}
              </div>
            )}

            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Company or Order Reference
                  </label>
                  <input
                    type="text"
                    value={contactCompany}
                    onChange={(e) => setContactCompany(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Subject</label>
                  <input
                    type="text"
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="How can we help?"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Message *</label>
                <textarea
                  required
                  rows={5}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Include SKU numbers, quantities, delivery region, or question details..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                className="min-h-[44px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>Submit Enquiry</span>
              </button>
            </form>
          </div>

          {/* Department Directory & Direct Channels */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900">Direct Contact Details</h2>
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-xs text-slate-500">Official Support Desk</div>
                    <div className="font-semibold text-slate-900">{supportEmail}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-xs text-slate-500">Telephone</div>
                    <div className="font-semibold text-slate-900">{supportPhone}</div>
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/help')}
                  className="px-3.5 py-2 bg-white border border-slate-200 hover:border-blue-500 text-xs font-semibold text-slate-800 rounded-lg"
                >
                  Open Help Centre →
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/sell')}
                  className="px-3.5 py-2 bg-white border border-slate-200 hover:border-blue-500 text-xs font-semibold text-slate-800 rounded-lg"
                >
                  Become a Supplier →
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">Department Directory</h2>
              {departments.map((dept) => {
                const Icon = dept.icon;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setEnquiryType(dept.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                      enquiryType === dept.id
                        ? 'bg-blue-50/70 border-blue-400'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900">{dept.title}</div>
                      <p className="text-xs text-slate-600 mt-0.5">{dept.desc}</p>
                      <div className="text-[11px] font-mono-tabular text-blue-600 mt-1">
                        {dept.contact}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <TrustBar variant="compact" />
      </div>
    );
  }

  if (page === 'blog') {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-8">
        <Breadcrumbs items={[{ label: 'Buying Guides & Blog' }]} />
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900">
            Buying Guides & Technical Articles
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Published editorial guides loaded dynamically from Firestore
          </p>
        </div>

        {blogPosts.length === 0 ? (
          <div className="border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            No blog posts published in Firestore yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {blogPosts.map((post) => (
              <article
                key={post.slug}
                className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between"
              >
                {post.featuredImage && (
                  <img
                    src={post.featuredImage}
                    alt={post.title}
                    referrerPolicy="no-referrer"
                    className="h-44 w-full object-cover border-b border-slate-100"
                  />
                )}
                <div className="p-5 space-y-2 flex-1">
                  <h2 className="text-base font-bold text-slate-900">{post.title}</h2>
                  {post.excerpt && (
                    <p className="text-xs text-slate-600 line-clamp-3">{post.excerpt}</p>
                  )}
                </div>
                <div className="px-5 pb-5">
                  <button
                    type="button"
                    onClick={() => navigate(`/blog/${post.slug}`)}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Read Article
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-6">
      <Breadcrumbs items={[{ label: entry.title }]} />
      <div className="max-w-3xl space-y-5">
        <h1 className="font-display text-3xl font-bold text-slate-900">{entry.title}</h1>
        <p className="text-base text-slate-500">{entry.subtitle}</p>
        <div className="space-y-4 pt-4 border-t border-slate-200 text-sm text-slate-700 leading-relaxed">
          {entry.body.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BlogDetailPage({ slug }: { slug: string }) {
  const { blogPosts, navigate } = useStore();
  const post = blogPosts.find((b) => b.slug === slug);

  useEffect(() => {
    if (post) {
      updateSeoMeta({
        title: post.seoTitle || `${post.title}`,
        description: post.seoDescription || post.excerpt || post.title,
        canonicalPath: `/blog/${post.slug}`,
      });
    }
  }, [post]);

  if (!post) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10 space-y-4">
        <Breadcrumbs items={[{ label: 'Blog', href: '/blog' }, { label: 'Not Found' }]} />
        <p className="text-sm text-slate-500">Article not found.</p>
        <button
          type="button"
          onClick={() => navigate('/blog')}
          className="text-xs font-semibold text-blue-600 hover:underline"
        >
          Back to Blog
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-16 space-y-6">
      <Breadcrumbs items={[{ label: 'Blog', href: '/blog' }, { label: post.title }]} />
      <article className="max-w-3xl space-y-6">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
          {post.title}
        </h1>
        {post.featuredImage && (
          <img
            src={post.featuredImage}
            alt={post.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-96 object-cover rounded-2xl border border-slate-200"
          />
        )}
        <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
          {post.content}
        </div>
      </article>
    </div>
  );
}
