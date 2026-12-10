import { useEffect, useMemo, useState } from 'react';
import { Flame, Heart, Package, ShoppingCart, Timer } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { getEffectivePrice } from '../../lib/catalogUtils';
import { getUiText } from '../../lib/i18n';
import {
  formatCountdownParts,
  getDiscountPercent,
  getScheduledFlashSale,
} from '../../lib/recommendations';

export function FlashDealsSection() {
  const {
    language,
    products,
    banners,
    cmsState,
    formatPrice,
    addToCart,
    wishlistIds,
    toggleWishlist,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeCmsPromo = useMemo(
    () =>
      (cmsState.promotions || []).find(
        (p) =>
          p.language === language &&
          p.status === 'active' &&
          (p.promotionType === 'flash_sale' || p.promotionType === 'limited_time')
      ) ||
      (cmsState.promotions || []).find(
        (p) => p.language === language && p.status === 'active'
      ),
    [cmsState.promotions, language]
  );

  const flashSchedule = useMemo(() => getScheduledFlashSale(banners, nowMs), [banners, nowMs]);
  const promoEndMs = activeCmsPromo ? new Date(activeCmsPromo.endAt).getTime() : NaN;
  const targetClockMs =
    Number.isFinite(promoEndMs) && promoEndMs > nowMs
      ? promoEndMs
      : flashSchedule.status === 'scheduled'
      ? flashSchedule.startsAtMs
      : flashSchedule.endsAtMs;
  const countdown = useMemo(
    () => formatCountdownParts(targetClockMs, nowMs),
    [targetClockMs, nowMs]
  );

  // Discounted products first, falling back to promotional/clearance/featured active stock
  const flashDeals = useMemo(() => {
    const discounted = products.filter(
      (p) => typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.price
    );
    if (discounted.length >= 4) return discounted.slice(0, 8);
    const extras = products.filter(
      (p) => !discounted.some((d) => d.productId === p.productId) && (p.clearance || p.seasonal || p.featured)
    );
    return [...discounted, ...extras].slice(0, 8);
  }, [products]);

  if (flashDeals.length === 0 && !activeCmsPromo) return null;

  return (
    <section className="space-y-8">
      {/* Scheduled Flash Sales Banner + Live Ticking Countdown */}
      <div className="rounded-2xl bg-slate-950 text-white p-5 sm:p-6 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <Flame className="w-4 h-4" />
            <span>
              {t.flashSales} ·{' '}
              {flashSchedule.status === 'scheduled'
                ? 'Starts In'
                : flashSchedule.status === 'ended'
                ? 'Cycle Complete'
                : 'Live Window Active'}
              {activeCmsPromo?.couponCode ? ` · Code ${activeCmsPromo.couponCode}` : ''}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {activeCmsPromo?.bannerHeadline || activeCmsPromo?.title || flashSchedule.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            {activeCmsPromo
              ? `${activeCmsPromo.title} (${activeCmsPromo.discountValue}% · Min €${activeCmsPromo.minimumSpendEur})`
              : flashSchedule.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="flex items-center gap-2 text-center">
            {countdown.days > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 min-w-[54px]">
                <div className="text-lg font-bold font-mono-tabular">{countdown.days}d</div>
                <div className="text-[10px] text-slate-400">Days</div>
              </div>
            )}
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 min-w-[54px]">
              <div className="text-lg font-bold font-mono-tabular">{countdown.hours}</div>
              <div className="text-[10px] text-slate-400">Hours</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 min-w-[54px]">
              <div className="text-lg font-bold font-mono-tabular">{countdown.minutes}</div>
              <div className="text-[10px] text-slate-400">Mins</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 min-w-[54px]">
              <div className="text-lg font-bold font-mono-tabular text-amber-400">{countdown.seconds}</div>
              <div className="text-[10px] text-slate-400">Secs</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/deals')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap min-h-[44px]"
          >
            {t.viewAll}
          </button>
        </div>
      </div>

      {/* Limited Time Deals Carousel / Grid */}
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900">{t.limitedTimeDeals}</h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">{t.limitedTimeDealsSub}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/search?sort=on_sale')}
            className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            {t.viewAll}
          </button>
        </div>

        <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 -mx-4 px-4 lg:mx-0 lg:px-0 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible">
          {flashDeals.slice(0, 4).map((prod) => {
            const effective = getEffectivePrice(prod);
            const discountPct = getDiscountPercent(prod.price, prod.salePrice);
            const isWishlisted = wishlistIds.includes(prod.productId);
            const stockRemaining = Math.max(0, prod.stockQuantity);
            const stockBarPct = Math.min(100, Math.max(8, Math.round((stockRemaining / 25) * 100)));

            return (
              <article
                key={prod.productId}
                className="min-w-[270px] sm:min-w-[290px] lg:min-w-0 snap-start bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div className="relative aspect-[4/3] bg-slate-50 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => navigate(`/product/${prod.slug}`)}
                    className="w-full h-full flex items-center justify-center p-4"
                  >
                    {prod.mainImage ? (
                      <img
                        src={prod.mainImage}
                        alt={prod.productName}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Package className="w-9 h-9 text-slate-300" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(prod.productId)}
                    aria-label="Save deal to wishlist"
                    className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-lg bg-white border flex items-center justify-center ${
                      isWishlisted ? 'border-red-500 text-red-600' : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-600' : ''}`} />
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                        <Timer className="w-3.5 h-3.5" />
                        <span>
                          {countdown.hours}:{countdown.minutes}:{countdown.seconds}
                        </span>
                      </span>
                      {discountPct > 0 ? (
                        <span className="font-semibold text-red-700">Save {discountPct}%</span>
                      ) : (
                        <span>SKU {prod.sku}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/product/${prod.slug}`)}
                      className="text-left block w-full"
                    >
                      <h4 className="text-[15px] font-semibold text-slate-900 hover:text-blue-600 line-clamp-2">
                        {prod.productName}
                      </h4>
                    </button>

                    {/* Stock remaining bar */}
                    <div className="pt-1 space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-500 font-mono-tabular">
                        <span>Stock remaining</span>
                        <span className={stockRemaining <= 5 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                          {stockRemaining} units
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            stockRemaining <= 5 ? 'bg-red-600' : 'bg-blue-600'
                          }`}
                          style={{ width: `${stockBarPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-base font-bold font-mono-tabular text-slate-900">
                        {effective > 0 ? formatPrice(effective) : t.quoteAvailable}
                      </div>
                      {discountPct > 0 && (
                        <div className="text-xs text-slate-400 line-through font-mono-tabular">
                          {formatPrice(prod.price)}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={stockRemaining <= 0}
                      onClick={() => addToCart(prod, 1)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white text-xs font-semibold rounded-lg min-h-[40px] whitespace-nowrap"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>{stockRemaining <= 0 ? t.outOfStock : t.shopNow}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
