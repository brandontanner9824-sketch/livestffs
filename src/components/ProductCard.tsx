import { useState } from 'react';
import { Eye, GitCompare, Heart, ShoppingCart, Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import { getEffectivePrice } from '../lib/catalogUtils';
import { isApprovedFirebaseImageUrl, sanitizeProductText } from '../lib/contentSanitizer';
import { getUiText } from '../lib/i18n';
import { ProductImage } from './ProductImage';
import type { Product } from '../types/ecommerce';

interface ProductCardProps {
  product: Product;
  viewMode?: 'grid' | 'list';
}

export function ProductCard({ product, viewMode = 'grid' }: ProductCardProps) {
  const {
    language,
    brandMap,
    categoryMap,
    formatPrice,
    addToCart,
    wishlistIds,
    toggleWishlist,
    compareIds,
    toggleCompare,
    setQuickViewProduct,
    navigate,
  } = useStore();
  const [hoverBroken, setHoverBroken] = useState(false);
  const t = getUiText(language);

  const rawCandidateImage =
    product.optimizedImages?.card ||
    product.optimizedImages?.homepage ||
    product.optimizedImages?.mobile ||
    product.mainImage ||
    '';
  const cardImage = isApprovedFirebaseImageUrl(rawCandidateImage) ? rawCandidateImage : '';
  const secondaryImage =
    (product.galleryImages || []).find(
      (u) => Boolean(u) && u !== cardImage && isApprovedFirebaseImageUrl(u)
    ) || '';
  const brandName = product.brandId ? brandMap.get(product.brandId)?.brandName : undefined;
  const rawCategoryName = categoryMap.get(product.categoryId)?.categoryName;
  const rawSubcategoryName = product.subcategoryId
    ? categoryMap.get(product.subcategoryId)?.categoryName
    : undefined;
  const loc = getLocalizedProductCopy(
    product,
    language,
    rawCategoryName,
    rawSubcategoryName
  );
  const categoryName = loc.localizedCategoryName || rawCategoryName;
  const cleanCardSummary = sanitizeProductText(loc.shortDescription || '')
    .cleaned.replace(/\s+/g, ' ')
    .trim();
  const effectivePrice = getEffectivePrice(product);
  const hasSale =
    typeof product.salePrice === 'number' &&
    product.salePrice > 0 &&
    product.salePrice < product.price;
  const discountPercent = hasSale
    ? Math.round(((product.price - (product.salePrice || 0)) / product.price) * 100)
    : 0;
  const isWishlisted = wishlistIds.includes(product.productId);
  const isCompared = compareIds.includes(product.productId);
  const outOfStock = product.stockStatus === 'out_of_stock' || product.stockQuantity <= 0;

  const stockLabel =
    product.stockStatus === 'out_of_stock'
      ? t.outOfStock
      : product.stockStatus === 'low_stock'
      ? t.lowStock
      : product.stockStatus === 'backorder'
      ? t.backorder
      : t.inStock;

  if (viewMode === 'list') {
    return (
      <article className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-5 hover:border-slate-300 transition-all">
        <button
          type="button"
          onClick={() => navigate(`/product/${product.slug}`)}
          className="w-full sm:w-52 h-44 bg-slate-50 rounded-lg overflow-hidden shrink-0 flex items-center justify-center border border-slate-100"
        >
          <ProductImage
            product={product}
            preferredSize="card"
            alt={product.mainImageAlt || product.productName}
            className="w-full h-full object-contain p-3"
          />
        </button>

        <div className="flex-1 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              {brandName && <span className="font-medium text-slate-700">{brandName}</span>}
              {brandName && categoryName && <span aria-hidden="true">·</span>}
              {categoryName && <span>{categoryName}</span>}
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">SKU {product.sku}</span>
            </div>

            <button
              type="button"
              onClick={() => navigate(`/product/${product.slug}`)}
              className="mt-1.5 text-left block"
            >
              <h3 className="text-base font-semibold text-slate-900 hover:text-blue-600 transition-colors line-clamp-2">
                {loc.productName}
              </h3>
            </button>

            {cleanCardSummary && (
              <p className="mt-2 text-sm text-slate-600 line-clamp-3 leading-relaxed">
                {cleanCardSummary}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              {typeof product.averageRating === 'number' && (
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {product.averageRating.toFixed(1)}
                  </span>
                  <span className="text-slate-400">({product.reviewCount || 0})</span>
                </span>
              )}
              <span className={outOfStock ? 'text-red-700 font-medium' : 'text-teal-700 font-medium'}>
                {stockLabel}
              </span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-baseline gap-2.5">
              <span className="text-lg font-bold text-slate-900 font-mono-tabular">
                {effectivePrice > 0 ? formatPrice(effectivePrice) : t.quoteAvailable}
              </span>
              {hasSale && (
                <span className="text-sm text-slate-400 line-through font-mono-tabular">
                  {formatPrice(product.price)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuickViewProduct(product)}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                {t.quickView}
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(product.productId)}
                aria-label="Compare product"
                className={`p-2 rounded-lg border transition-colors ${
                  isCompared
                    ? 'border-blue-600 text-blue-600 bg-blue-50'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <GitCompare className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => toggleWishlist(product.productId)}
                aria-label="Save to wishlist"
                className={`p-2 rounded-lg border transition-colors ${
                  isWishlisted
                    ? 'border-red-600 text-red-600 bg-red-50'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Heart className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => addToCart(product, 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{outOfStock ? t.outOfStock : t.addToCart}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
      <div className="relative aspect-[4/3] bg-slate-50 border-b border-slate-100 overflow-hidden">
        <button
          type="button"
          onClick={() => navigate(`/product/${product.slug}`)}
          className="relative w-full h-full flex items-center justify-center p-4"
        >
          <ProductImage
            product={product}
            preferredSize="card"
            alt={product.mainImageAlt || product.productName}
            className={`w-full h-full object-contain transition-all duration-200 ${
              secondaryImage && !hoverBroken
                ? 'group-hover:opacity-0'
                : 'group-hover:scale-[1.03]'
            }`}
          />
          {secondaryImage && !hoverBroken && (
            <img
              src={secondaryImage}
              alt={`${product.productName} alternate view`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setHoverBroken(true)}
              className="absolute inset-0 w-full h-full object-contain p-4 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
            />
          )}
        </button>

        {/* Quick action icon stack on card corner */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product.productId)}
            title="Save to wishlist"
            aria-label="Save to wishlist"
            className={`w-9 h-9 rounded-lg bg-white/95 border flex items-center justify-center transition-colors ${
              isWishlisted
                ? 'border-red-500 text-red-600'
                : 'border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => toggleCompare(product.productId)}
            title="Compare product"
            aria-label="Compare product"
            className={`w-9 h-9 rounded-lg bg-white/95 border flex items-center justify-center transition-colors ${
              isCompared
                ? 'border-blue-600 text-blue-600'
                : 'border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCompare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            title="Quick view"
            aria-label="Quick view"
            className="w-9 h-9 rounded-lg bg-white/95 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors"
          >
            <Eye className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate font-medium">
              {brandName || categoryName || 'Unknown Brand'}
            </span>
            <span className={outOfStock ? 'text-red-700 font-medium shrink-0' : hasSale ? 'text-red-700 font-semibold shrink-0 font-mono-tabular' : 'text-teal-700 font-medium shrink-0'}>
              {hasSale && discountPercent > 0 ? `-${discountPercent}%` : stockLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/product/${product.slug}`)}
            className="mt-1 sm:mt-1.5 text-left block w-full"
          >
            <h3 className="text-xs sm:text-[15px] font-semibold text-slate-900 hover:text-blue-600 transition-colors line-clamp-2 leading-snug">
              {loc.productName}
            </h3>
          </button>

          {cleanCardSummary && (
            <p className="hidden sm:block mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
              {cleanCardSummary}
            </p>
          )}

          {typeof product.averageRating === 'number' && product.averageRating > 0 && (
            <div className="mt-1.5 sm:mt-2 flex items-center gap-1 text-[11px] sm:text-xs text-slate-500">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span className="font-semibold text-slate-800 tabular-nums">
                {product.averageRating.toFixed(1)}
              </span>
              <span>({product.reviewCount || 0})</span>
            </div>
          )}
        </div>

        <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="text-sm sm:text-[15px] font-bold text-slate-900 font-mono-tabular">
              {effectivePrice > 0 ? formatPrice(effectivePrice) : t.quoteAvailable}
            </div>
            {hasSale && (
              <div className="text-[11px] sm:text-xs text-slate-400 line-through font-mono-tabular">
                {formatPrice(product.price)}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => addToCart(product, 1)}
            className="w-full sm:w-auto px-3 sm:px-3.5 py-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-lg transition-all whitespace-nowrap min-h-[40px]"
          >
            {outOfStock ? t.unavailable : t.add}
          </button>
        </div>
      </div>
    </article>
  );
}
