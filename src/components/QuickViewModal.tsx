import { useEffect, useState } from 'react';
import { ShoppingCart, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import { formatCurrency, getEffectivePrice } from '../lib/catalogUtils';
import { getUiText } from '../lib/i18n';
import { buildManagedProductDescription } from '../lib/productDescriptionEngine';
import { ShortDescriptionBuyingSummary } from './ProductDescriptionViews';
import { ProductImage } from './ProductImage';

export function QuickViewModal() {
  const {
    language,
    quickViewProduct,
    setQuickViewProduct,
    brandMap,
    categoryMap,
    addToCart,
    navigate,
  } = useStore();
  const [qty, setQty] = useState(1);
  const t = getUiText(language);

  useEffect(() => {
    setQty(1);
  }, [quickViewProduct?.productId, quickViewProduct?.mainImage]);

  if (!quickViewProduct) return null;

  const p = quickViewProduct;
  const brandName = p.brandId ? brandMap.get(p.brandId)?.brandName : undefined;
  const rawCatName = categoryMap.get(p.categoryId)?.categoryName;
  const rawSubName = p.subcategoryId
    ? categoryMap.get(p.subcategoryId)?.categoryName
    : undefined;
  const loc = getLocalizedProductCopy(p, language, rawCatName, rawSubName);
  const catName = loc.localizedCategoryName || rawCatName;
  const price = getEffectivePrice(p);
  const outOfStock = p.stockStatus === 'out_of_stock' || p.stockQuantity <= 0;
  const managed = buildManagedProductDescription({
    product: p,
    localizedCopy: loc,
    brandName,
    categoryName: catName,
    subcategoryName: rawSubName,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60">
      <div className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-12 relative max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            setQty(1);
            setQuickViewProduct(null);
          }}
          aria-label="Close quick view"
          className="absolute top-3 right-3 z-10 p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="md:col-span-5 bg-slate-50 p-6 flex items-center justify-center min-h-[280px] border-b md:border-b-0 md:border-r border-slate-100">
          <ProductImage
            product={p}
            preferredSize="detail"
            alt={p.mainImageAlt || loc.productName}
            iconSize="lg"
            className="max-h-72 w-auto object-contain"
          />
        </div>

        <div className="md:col-span-7 p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              {brandName && <span className="font-semibold text-slate-700">{brandName}</span>}
              {brandName && catName && <span>·</span>}
              {catName && <span>{catName}</span>}
              <span>·</span>
              <span className="font-mono-tabular">SKU {p.sku}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-900">{managed.productTitle || loc.productName}</h2>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-2xl font-bold text-slate-900 font-mono-tabular">
                {price > 0 ? formatCurrency(price, p.currency || 'EUR') : t.quoteAvailable}
              </span>
              {p.salePrice && p.salePrice < p.price && (
                <span className="text-sm text-slate-400 line-through font-mono-tabular">
                  {formatCurrency(p.price, p.currency || 'EUR')}
                </span>
              )}
            </div>
            <div className="mt-4">
              <ShortDescriptionBuyingSummary managed={managed} compact />
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <div className="flex items-center border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  -
                </button>
                <span className="px-3 text-sm font-mono-tabular">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => q + 1)}
                  className="px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  addToCart(p, qty);
                  setQty(1);
                  setQuickViewProduct(null);
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white text-sm font-semibold rounded-lg transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{outOfStock ? t.outOfStock : t.addToCart}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const slug = p.slug;
                setQuickViewProduct(null);
                navigate(`/product/${slug}`);
              }}
              className="w-full py-2 text-xs font-semibold text-blue-600 hover:underline text-center"
            >
              {t.detailedSpecs}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
