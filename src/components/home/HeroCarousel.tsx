import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import heroShowcaseImg from '../../assets/images/hero_marketplace_showcase_1796800110330.jpg';
import heroHardwareImg from '../../assets/images/hero_deals_hardware_1796800110650.jpg';
import { useStore } from '../../context/StoreContext';
import { getUiText } from '../../lib/i18n';
import type { BannerCampaignType } from '../../types/ecommerce';

interface HeroSlide {
  id: string;
  campaignType: BannerCampaignType;
  campaignLabel: string;
  title: string;
  subtitle: string;
  desktopImage: string;
  mobileImage?: string;
  buttonText: string;
  buttonLink: string;
}

const CAMPAIGN_LABELS: Record<BannerCampaignType, string> = {
  featured: 'Featured Showcase',
  category: 'Category Promotion',
  seasonal: 'Seasonal Event',
  brand: 'Brand Spotlight',
  new_arrivals: 'New Arrivals',
  clearance: 'Clearance Event',
  flash_sale: 'Flash Sale',
};

export function HeroCarousel() {
  const { language, banners, cmsState, products, categories, brands, navigate, trackContentEngagement } =
    useStore();
  const t = getUiText(language);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const slides: HeroSlide[] = useMemo(() => {
    const targetedBanners = (cmsState.banners || [])
      .filter(
        (b) =>
          b.language === language &&
          b.status === 'active' &&
          (b.placement === 'homepage_hero' || !b.placement)
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const activeSource =
      targetedBanners.length > 0
        ? targetedBanners
        : banners.filter((b) => !(b as { language?: string }).language || (b as { language?: string }).language === language);

    const list: HeroSlide[] = activeSource.map((b, idx) => {
      const targeted = b as unknown as {
        campaignType?: BannerCampaignType;
        badgeText?: string;
        mobileImage?: string;
      };
      const cType = targeted.campaignType || (idx === 0 ? 'featured' : 'category');
      return {
        id: b.bannerId || `banner_${idx}`,
        campaignType: cType,
        campaignLabel: targeted.badgeText || CAMPAIGN_LABELS[cType],
        title: b.title,
        subtitle: b.subtitle || t.heroSubtitle,
        desktopImage: b.image || (idx % 2 === 0 ? heroShowcaseImg : heroHardwareImg),
        mobileImage: targeted.mobileImage || b.image || (idx % 2 === 0 ? heroShowcaseImg : heroHardwareImg),
        buttonText: b.buttonText || t.browseCatalog,
        buttonLink: b.buttonLink || '/search',
      };
    });

    if (list.length === 0) {
      list.push(
        {
          id: 'slide_featured',
          campaignType: 'featured',
          campaignLabel: `${t.homepageFeatured} · ${products.length} SKU`,
          title: t.heroTitle,
          subtitle: t.heroSubtitle,
          desktopImage: heroShowcaseImg,
          mobileImage: heroShowcaseImg,
          buttonText: t.browseCatalog,
          buttonLink: '/search',
        },
        {
          id: 'slide_deals',
          campaignType: 'clearance',
          campaignLabel: `${t.dealsPromotions} · ${t.seasonal}`,
          title: 'Commercial Tools, Hardware & Fleet Parts Ready to Dispatch',
          subtitle: `Direct live procurement across ${categories.length} category nodes and ${brands.length} verified brands with transparent EUR pricing.`,
          desktopImage: heroHardwareImg,
          mobileImage: heroHardwareImg,
          buttonText: t.exploreCategories,
          buttonLink: '/categories',
        }
      );

      const newArrivalsCount = products.filter((p) => p.newArrival).length;
      if (newArrivalsCount > 0) {
        list.push({
          id: 'slide_new',
          campaignType: 'new_arrivals',
          campaignLabel: `${t.newArrivals} · ${newArrivalsCount} Added`,
          title: 'Latest Commercial Machinery & Verified Factory Drops',
          subtitle: 'Inspect newly onboarded equipment with full technical dossiers, multi-warehouse stock, and volume order options.',
          desktopImage: heroShowcaseImg,
          mobileImage: heroShowcaseImg,
          buttonText: t.newArrivals,
          buttonLink: '/search?sort=newest',
        });
      }
    }

    return list;
  }, [banners, cmsState.banners, language, products, categories.length, brands.length, t]);

  useEffect(() => {
    if (activeIndex >= slides.length) setActiveIndex(0);
  }, [slides.length, activeIndex]);

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const current = slides[activeIndex] || slides[0];

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative bg-slate-950 text-white border-b border-slate-800 overflow-hidden"
    >
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 space-y-5 z-10">
          <div className="text-xs font-semibold text-blue-400 tracking-wide">
            {current.campaignLabel} · Supplies For Sales
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-white [text-wrap:balance] leading-[1.1]">
            {current.title}
          </h1>
          <p className="text-sm sm:text-base lg:text-lg text-slate-300 max-w-2xl leading-relaxed">
            {current.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                trackContentEngagement({
                  language,
                  contentType: 'banner',
                  contentId: current.id,
                  title: current.title,
                  event: 'click',
                });
                navigate(current.buttonLink);
              }}
              className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors min-h-[44px]"
            >
              <span>{current.buttonText}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="inline-flex items-center gap-2 px-5 py-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 text-sm font-semibold rounded-lg transition-colors min-h-[44px]"
            >
              <span>{t.exploreCategories}</span>
            </button>
          </div>

          <div className="pt-2 grid grid-cols-3 gap-4 border-t border-slate-800/90 max-w-lg text-xs">
            <div>
              <div className="font-mono-tabular text-lg font-bold text-white">{products.length}</div>
              <div className="text-slate-400">{t.activeProductsStat}</div>
            </div>
            <div>
              <div className="font-mono-tabular text-lg font-bold text-white">{categories.length}</div>
              <div className="text-slate-400">{t.dynamicCategoriesStat}</div>
            </div>
            <div>
              <div className="font-mono-tabular text-lg font-bold text-white">{brands.length}</div>
              <div className="text-slate-400">{t.verifiedBrandsStat}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative">
          <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 aspect-[16/10] sm:aspect-[16/9]">
            <img
              src={current.desktopImage}
              alt={current.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover hidden sm:block transition-opacity duration-300"
            />
            <img
              src={current.mobileImage || current.desktopImage}
              alt={current.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover sm:hidden"
            />
          </div>

          {slides.length > 1 && (
            <div className="mt-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`View campaign slide ${idx + 1}: ${s.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === activeIndex ? 'w-8 bg-blue-500' : 'w-3 bg-slate-700 hover:bg-slate-600'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous hero slide"
                  onClick={() => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next hero slide"
                  onClick={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
                  className="p-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
