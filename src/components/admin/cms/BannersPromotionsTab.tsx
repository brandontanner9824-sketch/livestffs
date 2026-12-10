import React, { useMemo, useState } from 'react';
import { ExternalLink, ImagePlus, Megaphone, Plus, Tag, Trash2, Upload } from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import { uploadToStorage } from '../../../firebase';
import type { SupportedLanguage } from '../../../lib/i18n';
import type {
  BannerPlacement,
  CustomerTargetType,
  PromotionEntity,
  PromotionKind,
  TargetedBannerEntity,
} from '../../../types/cms';
import type { Brand, Category, Product } from '../../../types/ecommerce';

interface BannersPromotionsTabProps {
  activeLang: SupportedLanguage;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  onNotice: (msg: string) => void;
}

export function BannersPromotionsTab({
  activeLang,
  allCategories,
  allBrands,
  onNotice,
}: BannersPromotionsTabProps) {
  const {
    cmsState,
    saveTargetedBanner,
    deleteTargetedBanner,
    savePromotion,
    deletePromotion,
    saveMediaAsset,
    user,
    navigate,
  } = useStore();

  const [mode, setMode] = useState<'banners' | 'promotions'>('banners');

  // Targeted Banner Form
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [image, setImage] = useState('');
  const [mobileImage, setMobileImage] = useState('');
  const [buttonText, setButtonText] = useState('Shop Now');
  const [buttonLink, setButtonLink] = useState(`/${activeLang}/search`);
  const [placement, setPlacement] = useState<BannerPlacement>('homepage_hero');
  const [targetCategoryId, setTargetCategoryId] = useState('');
  const [targetCustomerType, setTargetCustomerType] = useState<CustomerTargetType>('all');
  const [targetCountry, setTargetCountry] = useState('ALL');
  const [targetBehavior, setTargetBehavior] =
    useState<NonNullable<TargetedBannerEntity['targetBehavior']>>('all');
  const [promotionId, setPromotionId] = useState('');
  const [uploading, setUploading] = useState(false);

  // Promotion Form
  const [promoTitle, setPromoTitle] = useState('');
  const [promoType, setPromoType] = useState<PromotionKind>('percentage');
  const [promoDiscount, setPromoDiscount] = useState('15');
  const [promoMinSpend, setPromoMinSpend] = useState('150');
  const [promoCoupon, setPromoCoupon] = useState('');
  const [promoTargetCat, setPromoTargetCat] = useState('');
  const [promoTargetBrand, setPromoTargetBrand] = useState('');
  const [promoCustomerType, setPromoCustomerType] = useState<CustomerTargetType>('all');
  const [promoStockLimit, setPromoStockLimit] = useState('100');
  const [promoHours, setPromoHours] = useState('72');

  const langBanners = useMemo(
    () =>
      cmsState.banners
        .filter((b) => b.language === activeLang)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [cmsState.banners, activeLang]
  );

  const langPromos = useMemo(
    () => cmsState.promotions.filter((p) => p.language === activeLang),
    [cmsState.promotions, activeLang]
  );

  const langImages = useMemo(
    () =>
      cmsState.mediaAssets.filter(
        (m) =>
          (m.assetType === 'image' || m.assetType === 'banner') &&
          (!m.language || m.language === activeLang)
      ),
    [cmsState.mediaAssets, activeLang]
  );

  const handleBannerUpload = async (file: File, target: 'desktop' | 'mobile') => {
    setUploading(true);
    try {
      const url = await uploadToStorage('banners', file, activeLang);
      if (target === 'desktop') setImage(url);
      else setMobileImage(url);
      await saveMediaAsset({
        assetId: `ast_${Date.now()}`,
        title: `${file.name} (${activeLang.toUpperCase()} Banner)`,
        assetType: 'banner',
        folder: 'banners',
        fileUrl: url,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
        language: activeLang,
        uploadedBy: user?.email || 'admin',
        createdAt: new Date().toISOString(),
      });
      onNotice(`Uploaded ${target} banner image to Firebase Storage.`);
    } catch (err) {
      onNotice(`Banner upload requires authenticated Firebase Storage write permissions (${String(err)}).`);
    } finally {
      setUploading(false);
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !image.trim()) return;
    const banner: TargetedBannerEntity = {
      bannerId: `bnr_${activeLang}_${Date.now()}`,
      language: activeLang,
      title: title.trim(),
      subtitle: subtitle.trim(),
      badgeText: badgeText.trim() || undefined,
      image: image.trim(),
      mobileImage: mobileImage.trim() || undefined,
      buttonText: buttonText.trim() || 'Shop Now',
      buttonLink: buttonLink.trim() || `/${activeLang}/search`,
      placement,
      targetCategoryId: targetCategoryId || undefined,
      targetCustomerType,
      targetCountry: targetCountry || 'ALL',
      promotionId: promotionId || undefined,
      targetBehavior,
      sortOrder: langBanners.length + 1,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
    const res = await saveTargetedBanner(banner);
    setTitle('');
    setSubtitle('');
    setImage('');
    setMobileImage('');
    onNotice(
      `Published ${placement} banner for ${activeLang.toUpperCase()} (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  const handleCreatePromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoTitle.trim()) return;
    const hrs = Math.max(1, Number(promoHours) || 72);
    const now = new Date().toISOString();
    const promo: PromotionEntity = {
      promotionId: `promo_${activeLang}_${Date.now()}`,
      language: activeLang,
      title: promoTitle.trim(),
      promotionType: promoType,
      discountValue: promoType === 'free_shipping' ? 0 : Math.max(0, Number(promoDiscount) || 0),
      minimumSpendEur: Math.max(0, Number(promoMinSpend) || 0),
      couponCode: promoCoupon.trim().toUpperCase() || undefined,
      targetCategoryId: promoTargetCat || undefined,
      targetBrandId: promoTargetBrand || undefined,
      targetCustomerType: promoCustomerType,
      startAt: now,
      endAt: new Date(Date.now() + hrs * 3600000).toISOString(),
      stockLimit: Math.max(1, Number(promoStockLimit) || 100),
      claimedCount: 0,
      bannerHeadline: promoTitle.trim(),
      status: 'active',
      updatedAt: now,
    };
    const res = await savePromotion(promo);
    setPromoTitle('');
    setPromoCoupon('');
    onNotice(
      `Activated promotion "${promo.title}" for ${activeLang.toUpperCase()} (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('banners')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ${
              mode === 'banners'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Dynamic Targeted Banners ({langBanners.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('promotions')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ${
              mode === 'promotions'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Promotions & Deal Rules ({langPromos.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate(`/${activeLang}/deals`)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>View /{activeLang}/deals</span>
        </button>
      </div>

      {mode === 'banners' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateBanner}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-600" />
              <span>Targeted Banner ({activeLang.toUpperCase()} Isolated)</span>
            </h3>

            <input
              required
              placeholder="Banner Headline *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Subheadline / Offer Summary"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Overline Label (optional)"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <select
                value={placement}
                onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="homepage_hero">Homepage Hero Carousel</option>
                <option value="homepage_mid">Homepage Mid Banner</option>
                <option value="category_top">Category Header Banner</option>
                <option value="product_sidebar">Product Page Promo</option>
                <option value="global_promo_bar">Global Top Bar</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <input
                required
                placeholder="Desktop Banner Firebase Storage URL *"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <div className="flex flex-wrap gap-2 items-center">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-100 font-semibold">
                  <Upload className="w-3.5 h-3.5 text-blue-600" />
                  <span>{uploading ? 'Uploading...' : 'Upload Desktop Banner'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBannerUpload(f, 'desktop');
                    }}
                  />
                </label>
                {langImages.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setImage(e.target.value);
                    }}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Pick from Media Library...</option>
                    {langImages.map((m) => (
                      <option key={m.assetId} value={m.fileUrl}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <input
              placeholder="Mobile Banner URL (Optional)"
              value={mobileImage}
              onChange={(e) => setMobileImage(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="CTA Button Text *"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <input
                required
                placeholder="CTA Destination Route *"
                value={buttonLink}
                onChange={(e) => setButtonLink(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>

            {/* Granular Targeting Rules */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <select
                value={targetCategoryId}
                onChange={(e) => setTargetCategoryId(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Target: All Categories</option>
                {allCategories.slice(0, 50).map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {c.categoryName}
                  </option>
                ))}
              </select>
              <select
                value={targetCustomerType}
                onChange={(e) => setTargetCustomerType(e.target.value as CustomerTargetType)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">Audience: All Customers</option>
                <option value="guest">Guest Visitors</option>
                <option value="retail">Retail Buyers</option>
                <option value="wholesale">Wholesale B2B</option>
                <option value="vip">VIP Loyalty</option>
              </select>
              <select
                value={targetBehavior}
                onChange={(e) =>
                  setTargetBehavior(e.target.value as NonNullable<TargetedBannerEntity['targetBehavior']>)
                }
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">Behavior: All Sessions</option>
                <option value="new_visitor">New Visitor</option>
                <option value="returning">Returning Customer</option>
                <option value="cart_abandoner">Active Cart Abandoner</option>
                <option value="high_value">High-Value Buyer</option>
              </select>
              <select
                value={targetCountry}
                onChange={(e) => setTargetCountry(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Country: All EU Markets</option>
                <option value="DE">Germany (DE)</option>
                <option value="FR">France (FR)</option>
                <option value="ES">Spain (ES)</option>
                <option value="IT">Italy (IT)</option>
                <option value="NL">Netherlands (NL)</option>
                <option value="IE">Ireland (IE)</option>
                <option value="PL">Poland (PL)</option>
                <option value="SE">Sweden (SE)</option>
                <option value="NO">Norway (NO)</option>
                <option value="RO">Romania (RO)</option>
              </select>
            </div>

            {langPromos.length > 0 && (
              <select
                value={promotionId}
                onChange={(e) => setPromotionId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Link Active Promotion (Optional)</option>
                {langPromos.map((p) => (
                  <option key={p.promotionId} value={p.promotionId}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Publish Targeted Banner</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Active {activeLang.toUpperCase()} Banners ({langBanners.length})
            </h3>
            {langBanners.length === 0 ? (
              <div className="text-xs text-slate-500 py-6">
                No custom banners configured for {activeLang.toUpperCase()} yet. The storefront falls back cleanly to verified catalog hero media until custom banners are added.
              </div>
            ) : (
              <div className="space-y-3">
                {langBanners.map((b) => (
                  <div
                    key={b.bannerId}
                    className="border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={b.image}
                        alt={b.title}
                        className="w-20 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono-tabular uppercase font-semibold text-blue-700">
                          {b.placement} · {b.targetCustomerType} · {b.targetCountry || 'ALL'}
                        </div>
                        <div className="font-bold text-slate-900 truncate">{b.title}</div>
                        <div className="text-slate-500 truncate">{b.subtitle}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void saveTargetedBanner({
                            ...b,
                            status: b.status === 'active' ? 'inactive' : 'active',
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                          b.status === 'active'
                            ? 'bg-teal-50 text-teal-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {b.status}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTargetedBanner(b.bannerId)}
                        className="p-1.5 border border-slate-200 rounded text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* PROMOTIONS ENGINE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreatePromotion}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Create Promotion ({activeLang.toUpperCase()} Isolated)
            </h3>
            <input
              required
              placeholder="Promotion Title *"
              value={promoTitle}
              onChange={(e) => setPromoTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={promoType}
                onChange={(e) => setPromoType(e.target.value as PromotionKind)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="percentage">Percentage Discount</option>
                <option value="fixed">Fixed Cart Discount</option>
                <option value="free_shipping">Free Shipping</option>
                <option value="category">Category Promotion</option>
                <option value="brand">Brand Promotion</option>
                <option value="customer">Customer Segment Promo</option>
                <option value="wholesale">Wholesale Bulk Pricing</option>
                <option value="bundle">Bundle Deal</option>
                <option value="limited_time">Limited-Time Offer</option>
                <option value="flash_sale">Flash Sale Countdown</option>
              </select>
              <input
                type="number"
                placeholder="Discount Value"
                value={promoDiscount}
                onChange={(e) => setPromoDiscount(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                type="number"
                placeholder="Min Spend EUR"
                value={promoMinSpend}
                onChange={(e) => setPromoMinSpend(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                placeholder="Coupon Code (optional)"
                value={promoCoupon}
                onChange={(e) => setPromoCoupon(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular uppercase"
              />
              <select
                value={promoTargetCat}
                onChange={(e) => setPromoTargetCat(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">All Categories</option>
                {allCategories.slice(0, 40).map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {c.categoryName}
                  </option>
                ))}
              </select>
              <select
                value={promoTargetBrand}
                onChange={(e) => setPromoTargetBrand(e.target.value)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">All Brands</option>
                {allBrands.slice(0, 40).map((b) => (
                  <option key={b.brandId} value={b.brandId}>
                    {b.brandName}
                  </option>
                ))}
              </select>
              <select
                value={promoCustomerType}
                onChange={(e) => setPromoCustomerType(e.target.value as CustomerTargetType)}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Customers</option>
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale B2B</option>
                <option value="vip">VIP Loyalty</option>
              </select>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  placeholder="Limit"
                  value={promoStockLimit}
                  onChange={(e) => setPromoStockLimit(e.target.value)}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                <input
                  type="number"
                  placeholder="Hours"
                  value={promoHours}
                  onChange={(e) => setPromoHours(e.target.value)}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Launch {activeLang.toUpperCase()} Promotion</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {activeLang.toUpperCase()} Promotions & Campaigns ({langPromos.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {langPromos.map((p) => (
                <div key={p.promotionId} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {p.title}{' '}
                      <span className="font-mono-tabular text-blue-700">
                        {p.promotionType === 'free_shipping'
                          ? 'FREE SHIPPING'
                          : p.promotionType === 'fixed'
                          ? `-€${p.discountValue}`
                          : `-${p.discountValue}%`}
                      </span>
                    </div>
                    <div className="text-slate-500 font-mono-tabular text-[11px]">
                      {p.promotionType} · {p.targetCustomerType} · Min €{p.minimumSpendEur}
                      {p.couponCode ? ` · Code: ${p.couponCode}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void savePromotion({
                          ...p,
                          status: p.status === 'active' ? 'paused' : 'active',
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className={`px-2.5 py-1 rounded font-semibold ${
                        p.status === 'active'
                          ? 'bg-teal-50 text-teal-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {p.status}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePromotion(p.promotionId)}
                      className="p-1.5 border border-slate-200 rounded text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
