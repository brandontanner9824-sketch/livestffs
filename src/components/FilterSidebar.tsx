import { useMemo } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { extractDynamicAttributeFacets } from '../lib/catalogUtils';
import type { ActiveFilters, Product } from '../types/ecommerce';

interface FilterSidebarProps {
  products: Product[];
  filters: ActiveFilters;
  onChange: (next: ActiveFilters) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function FilterSidebar({
  products,
  filters,
  onChange,
  mobileOpen = false,
  onMobileClose,
}: FilterSidebarProps) {
  const { brandMap } = useStore();

  const brandCounts = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      if (p.brandId) map.set(p.brandId, (map.get(p.brandId) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([brandId, count]) => ({
        brandId,
        name: brandMap.get(brandId)?.brandName || brandId,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [products, brandMap]);

  const dynamicAttributes = useMemo(
    () => extractDynamicAttributeFacets(products),
    [products]
  );

  const toggleBrand = (brandId: string) => {
    const next = filters.brandIds.includes(brandId)
      ? filters.brandIds.filter((id) => id !== brandId)
      : [...filters.brandIds, brandId];
    onChange({ ...filters, brandIds: next });
  };

  const toggleAttr = (key: string, val: string) => {
    const current = filters.attributes[key] || [];
    const nextVals = current.includes(val)
      ? current.filter((v) => v !== val)
      : [...current, val];
    onChange({
      ...filters,
      attributes: {
        ...filters.attributes,
        [key]: nextVals,
      },
    });
  };

  const resetAll = () => {
    onChange({
      brandIds: [],
      minPrice: undefined,
      maxPrice: undefined,
      stockOnly: false,
      minRating: undefined,
      attributes: {},
    });
  };

  const content = (
    <div className="space-y-6">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <h2 className="text-sm font-semibold text-slate-900">Filters</h2>
        <button
          type="button"
          onClick={resetAll}
          className="text-xs font-medium text-blue-600 hover:underline"
        >
          Reset all
        </button>
      </div>

      {/* Availability */}
      <div className="space-y-2.5">
        <div className="text-xs font-semibold text-slate-700">Availability</div>
        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.stockOnly}
            onChange={(e) => onChange({ ...filters, stockOnly: e.target.checked })}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>In stock only</span>
        </label>
      </div>

      {/* Price Range */}
      <div className="space-y-2.5 pt-4 border-t border-slate-100">
        <div className="text-xs font-semibold text-slate-700">Price Range</div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            placeholder="Min"
            value={filters.minPrice ?? ''}
            onChange={(e) =>
              onChange({
                ...filters,
                minPrice: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
          />
          <input
            type="number"
            min={0}
            placeholder="Max"
            value={filters.maxPrice ?? ''}
            onChange={(e) =>
              onChange({
                ...filters,
                maxPrice: e.target.value ? Number(e.target.value) : undefined,
              })
            }
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
          />
        </div>
      </div>

      {/* Minimum Rating */}
      <div className="space-y-2 pt-4 border-t border-slate-100">
        <div className="text-xs font-semibold text-slate-700">Customer Rating</div>
        <div className="space-y-1.5">
          {[4, 3, 2].map((stars) => (
            <button
              key={stars}
              type="button"
              onClick={() =>
                onChange({
                  ...filters,
                  minRating: filters.minRating === stars ? undefined : stars,
                })
              }
              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                filters.minRating === stars
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {stars}+ Stars & Up
            </button>
          ))}
        </div>
      </div>

      {/* Brand Facets */}
      {brandCounts.length > 0 && (
        <div className="space-y-2.5 pt-4 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-700">Brand</div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {brandCounts.map((b) => (
              <label
                key={b.brandId}
                className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={filters.brandIds.includes(b.brandId)}
                    onChange={() => toggleBrand(b.brandId)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span className="truncate">{b.name}</span>
                </span>
                <span className="text-slate-400 font-mono-tabular">{b.count}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic Firestore Attribute Facets (Colour, Size, Material, Power Source, Condition, Country of Origin, Shipping Time, etc.) */}
      {Object.entries(dynamicAttributes).map(([attrKey, options]) => (
        <div key={attrKey} className="space-y-2.5 pt-4 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-700 capitalize">{attrKey}</div>
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {options.map((opt) => (
              <label
                key={opt.value}
                className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={(filters.attributes[attrKey] || []).includes(opt.value)}
                    onChange={() => toggleAttr(attrKey, opt.value)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span className="truncate">{opt.value}</span>
                </span>
                <span className="text-slate-400 font-mono-tabular">{opt.count}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onMobileClose} />
          <div className="relative w-80 max-w-[85vw] bg-white h-full overflow-y-auto p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <span className="font-semibold text-slate-900">Filter Products</span>
              <button
                type="button"
                onClick={onMobileClose}
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {content}
            <button
              type="button"
              onClick={onMobileClose}
              className="mt-6 w-full py-3 bg-blue-600 text-white text-sm font-semibold rounded-lg"
            >
              Show Results
            </button>
          </div>
        </div>
      )}
    </>
  );
}
