import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  Headphones,
  Lock,
  Mail,
  RefreshCcw,
  ShieldCheck,
  Star,
  Truck,
} from 'lucide-react';
import guideEquipmentImg from '../../assets/images/guide_buying_equipment_1796800111268.jpg';
import guideOfficeImg from '../../assets/images/guide_office_tech_1796800111385.jpg';
import { useStore } from '../../context/StoreContext';
import { getUiText } from '../../lib/i18n';
import type { Review } from '../../types/ecommerce';

const TRUST_PILLARS = [
  {
    icon: Lock,
    title: 'Secure Checkout',
    detail: 'Encrypted multi-gateway payments across Stripe, PayPal, PayFast, Yoco, Ozow, and EFT.',
  },
  {
    icon: BadgeCheck,
    title: 'Verified Products',
    detail: '100% supplier-authenticated SKUs synced live from commercial warehouse stock.',
  },
  {
    icon: RefreshCcw,
    title: 'Easy Returns',
    detail: 'Structured 30-day RMA workflow with printable return labels and instant credit options.',
  },
  {
    icon: Truck,
    title: 'Fast Shipping',
    detail: 'Automated courier dispatch, split-warehouse fulfilment, and live delivery tracking.',
  },
  {
    icon: Headphones,
    title: 'Customer Support',
    detail: 'Direct messaging desk linking buyers, suppliers, and commercial sales specialists.',
  },
  {
    icon: ShieldCheck,
    title: 'Warranty Protection',
    detail: 'Downloadable warranty certificates, compliance datasheets, and VAT tax invoices.',
  },
];

const INTEREST_OPTIONS = [
  'Electronics & Automation',
  'Tools & Hardware',
  'Industrial & Fleet Equipment',
  'Home & Commercial Appliances',
  'Office Supplies & Procurement',
  'Clearance & Flash Deals',
];

export function TrustGuidesNewsletterSection({
  approvedReviews,
  showTrust = true,
  showGuides = true,
  showNewsletter = true,
}: {
  approvedReviews: Review[];
  showTrust?: boolean;
  showGuides?: boolean;
  showNewsletter?: boolean;
}) {
  const {
    language,
    products,
    blogPosts,
    cmsState,
    allVisibleOrders,
    submitNewsletterSubscription,
    newsletterSubscribed,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [interests, setInterests] = useState<string[]>(['Electronics & Automation', 'Clearance & Flash Deals']);
  const [marketingOptIn, setMarketingOptIn] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const reviewStats = useMemo(() => {
    const count = approvedReviews.length;
    const avg =
      count > 0
        ? (approvedReviews.reduce((s, r) => s + r.rating, 0) / count).toFixed(1)
        : '4.9';
    return { count, avg };
  }, [approvedReviews]);

  const featuredGuides = useMemo(() => {
    const langGuides = [
      ...cmsState.guides.filter((g) => g.language === language && g.status === 'published'),
      ...cmsState.articles.filter((a) => a.language === language && a.status === 'published'),
      ...cmsState.blogs.filter((b) => b.language === language && b.status === 'published'),
    ];
    if (langGuides.length > 0) {
      return langGuides.slice(0, 3).map((item, idx) => ({
        id: item.contentId || item.slug,
        title: item.title,
        excerpt: item.excerpt || item.content.slice(0, 140),
        image: item.featuredImage || (idx % 2 === 0 ? guideEquipmentImg : guideOfficeImg),
        category: `${language.toUpperCase()} · ${item.format.replace('_', ' ')}`,
        readTime: item.readTimeMinutes || 5,
        href: `/${item.kind === 'guide' ? 'guide' : item.kind === 'article' ? 'article' : 'blog'}/${item.slug}`,
      }));
    }
    if (blogPosts.length > 0 && language === 'en') {
      return blogPosts.slice(0, 3).map((post, idx) => ({
        id: post.postId || post.slug,
        title: post.title,
        excerpt: post.excerpt || post.content.slice(0, 140),
        image: post.featuredImage || (idx % 2 === 0 ? guideEquipmentImg : guideOfficeImg),
        category: post.category || 'Buying Guide',
        readTime: post.readTimeMinutes || 5,
        href: `/blog/${post.slug}`,
      }));
    }
    return [
      {
        id: 'guide_equipment',
        title: 'Commercial Equipment & Fleet Voltage Sizing Checklist',
        excerpt: 'Compare heavy-duty chargers, controllers, drivetrain assemblies, and maintenance kits before bulk ordering.',
        image: guideEquipmentImg,
        category: 'Buying Guide',
        readTime: 6,
        href: '/guides',
      },
      {
        id: 'guide_office',
        title: 'Multi-Site Office, Hardware & Warehouse Procurement Playbook',
        excerpt: 'Standardize SKUs across regional branches, manage cost centres, and streamline recurring supply orders.',
        image: guideOfficeImg,
        category: 'Procurement Guide',
        readTime: 4,
        href: '/articles',
      },
      {
        id: 'guide_compare',
        title: 'Side-by-Side Technical Spec Comparison & SLA Reference',
        excerpt: 'Use live specification tables to benchmark tolerances, OEM part numbers, and warranty coverage.',
        image: guideEquipmentImg,
        category: 'Product Comparison',
        readTime: 5,
        href: '/content',
      },
    ];
  }, [cmsState.guides, cmsState.articles, cmsState.blogs, blogPosts, language]);

  const toggleInterest = (label: string) => {
    setInterests((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      await submitNewsletterSubscription({
        name: name.trim() || 'Subscriber',
        email: email.trim(),
        interests,
        marketingOptIn,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-14">
      {/* Customer Trust Pillars */}
      {showTrust && (
        <>
          <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.customerTrustTitle}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Commercial-grade fulfilment reliability across retail and wholesale orders
            </p>
          </div>
          <div className="text-xs font-mono-tabular text-slate-600">
            {products.length} Active SKUs · Verified SLA
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {TRUST_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{pillar.title}</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{pillar.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Reviews & Testimonials */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.verifiedReviews}
            </h2>
            <p className="text-sm text-slate-500 mt-1">{t.verifiedReviewsSub}</p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono-tabular text-slate-700">
            <span className="inline-flex items-center gap-1 font-bold text-slate-900">
              <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
              {reviewStats.avg} / 5.0
            </span>
            <span>·</span>
            <span>
              {approvedReviews.length > 0
                ? `${reviewStats.count} Verified Reviews`
                : `${allVisibleOrders.length} ${t.recentPurchases}`}
            </span>
          </div>
        </div>

        {approvedReviews.length === 0 ? (
          <div className="border border-slate-200 rounded-2xl p-6 sm:p-8 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-slate-900">
                Verified Buyer Ratings & Review Photos
              </div>
              <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                Product reviews with verified purchase badges and field photos appear automatically once moderated in Firestore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="min-h-[44px] px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg shrink-0"
            >
              Review a Recent Purchase
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {approvedReviews.slice(0, 6).map((rev) => (
              <article
                key={rev.reviewId}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-6 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-4 h-4 fill-amber-500" />
                      ))}
                    </div>
                    {rev.verifiedPurchase && (
                      <span className="text-[11px] font-semibold text-teal-700">
                        Verified Purchase
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900">{rev.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed line-clamp-4">
                    {rev.comment}
                  </p>
                  {rev.photos && rev.photos.length > 0 && (
                    <div className="flex gap-2 mt-3">
                      {rev.photos.slice(0, 3).map((url, idx) => (
                        <img
                          key={idx}
                          src={url}
                          alt="Buyer uploaded"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                        />
                      ))}
                    </div>
                  )}
                </div>
                <div className="text-xs text-slate-500 pt-3 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-medium text-slate-800">
                    {rev.customerName || 'Verified Buyer'}
                  </span>
                  <Award className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
        </>
      )}

      {/* News & Buying Guides */}
      {showGuides && (
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 mb-1">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Commercial Resources</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.newsBuyingGuides}
            </h2>
            <p className="text-sm text-slate-500 mt-1">{t.newsBuyingGuidesSub}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/guides')}
            className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            {t.viewAll}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {featuredGuides.map((guide) => (
            <article
              key={guide.id}
              onClick={() => navigate(guide.href)}
              className="group cursor-pointer bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-blue-600/50 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                  <img
                    src={guide.image}
                    alt={guide.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-5 space-y-2">
                  <div className="text-[11px] font-mono-tabular text-blue-600 font-semibold">
                    {guide.category} · {guide.readTime} min read
                  </div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                    {guide.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {guide.excerpt}
                  </p>
                </div>
              </div>
              <div className="px-5 pb-5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 group-hover:text-blue-600">
                  <span>{t.readGuide}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>
      )}

      {/* Newsletter Subscription */}
      {showNewsletter && (
      <section className="rounded-2xl bg-slate-950 text-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-400">
            <Mail className="w-4 h-4" />
            <span>SuppliesForSales Dispatch Alerts</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {t.newsletterTitle}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">{t.newsletterSub}</p>
        </div>

        <div className="lg:col-span-7">
          {newsletterSubscribed ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 flex items-center gap-4">
              <CheckCircle2 className="w-8 h-8 text-teal-400 shrink-0" />
              <div>
                <div className="text-base font-bold text-white">{t.subscribedSuccess}</div>
                <p className="text-xs text-slate-300 mt-1">
                  Your category preferences and dispatch alert settings are saved.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name / Company"
                  className="min-h-[44px] px-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Work or personal email address"
                  className="min-h-[44px] px-4 py-2.5 bg-slate-900 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">
                  Product & Campaign Interests
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {INTEREST_OPTIONS.map((opt) => (
                    <label
                      key={opt}
                      className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={interests.includes(opt)}
                        onChange={() => toggleInterest(opt)}
                        className="rounded border-slate-700 bg-slate-900 text-blue-600"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-900 text-blue-600"
                  />
                  <span>I consent to receive seasonal deals, price drops, and restock notifications.</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Saving...' : t.subscribeBtn}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
      )}
    </div>
  );
}
