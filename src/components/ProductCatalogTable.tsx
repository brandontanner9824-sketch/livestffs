import { useMemo, useState } from 'react';
import { ArrowUpDown, Eye, Package, Search, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import { formatCurrency, getEffectivePrice } from '../lib/catalogUtils';
import { getUiText } from '../lib/i18n';
import type { Product } from '../types/ecommerce';

interface ProductCatalogTableProps {
  products: Product[];
  title?: string;
  subtitle?: string;
  showControls?: boolean;
  defaultPageSize?: number;
}

type TableSortField = 'sku' | 'name' | 'price' | 'stock';

export function ProductCatalogTable({
  products,
  title,
  subtitle,
  showControls = true,
  defaultPageSize = 25,
}: ProductCatalogTableProps) {
  const { language, categoryMap, brandMap, addToCart, setQuickViewProduct, navigate } = useStore();
  const t = getUiText(language);

  const [searchFilter, setSearchFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [sortField, setSortField] = useState<TableSortField>('sku');
  const [sortAsc, setSortAsc] = useState(true);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(1);

  const departments = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      const cat = categoryMap.get(p.categoryId);
      if (cat) {
        const { localizedCategoryName } = getLocalizedProductCopy(p, language, cat.categoryName);
        map.set(cat.categoryId, localizedCategoryName || cat.categoryName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [products, categoryMap, language]);

  const filteredAndSorted = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list = products.filter((p) => {
      if (departmentFilter !== 'all' && p.categoryId !== departmentFilter) return false;
      if (!q) return true;
      const catName = categoryMap.get(p.categoryId)?.categoryName || '';
      const loc = getLocalizedProductCopy(p, language, catName);
      const brandName = p.brandId ? brandMap.get(p.brandId)?.brandName || '' : '';
      return (
        p.productName.toLowerCase().includes(q) ||
        loc.productName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.shortDescription || '').toLowerCase().includes(q) ||
        loc.shortDescription.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q) ||
        loc.localizedCategoryName.toLowerCase().includes(q) ||
        brandName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'sku') cmp = a.sku.localeCompare(b.sku);
      else if (sortField === 'name') {
        const nameA = getLocalizedProductCopy(a, language).productName;
        const nameB = getLocalizedProductCopy(b, language).productName;
        cmp = nameA.localeCompare(nameB);
      } else if (sortField === 'price') cmp = getEffectivePrice(a) - getEffectivePrice(b);
      else if (sortField === 'stock') cmp = a.stockQuantity - b.stockQuantity;
      return sortAsc ? cmp : -cmp;
    });
  }, [products, searchFilter, departmentFilter, sortField, sortAsc, categoryMap, brandMap, language]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredAndSorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (field: TableSortField) => {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(true);
    }
    setPage(1);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {(title || showControls) && (
        <div className="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70 space-y-4">
          {title && (
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">{title}</h3>
                {subtitle && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
              </div>
              <div className="text-xs font-mono-tabular text-slate-600">
                {pageItems.length} / {filteredAndSorted.length} {t.productsLabel} (EUR)
              </div>
            </div>
          )}

          {showControls && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchFilter}
                  onChange={(e) => {
                    setSearchFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t.filterTablePlaceholder}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              {departments.length > 0 && (
                <select
                  aria-label="Filter table by department"
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="all">
                    {t.allDepartments} ({products.length})
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 font-mono-tabular"
              >
                <option value={25}>25 {t.rowsPerPage}</option>
                <option value={50}>50 {t.rowsPerPage}</option>
                <option value={100}>100 {t.rowsPerPage}</option>
                <option value={Math.max(100, products.length)}>
                  All ({products.length}) {t.rowsPerPage}
                </option>
              </select>
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-4 w-16">#</th>
              <th className="py-3 px-4">
                <button
                  type="button"
                  onClick={() => toggleSort('sku')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  <span>SKU</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 min-w-[320px]">
                <button
                  type="button"
                  onClick={() => toggleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  <span>{t.productTableCol}</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 hidden md:table-cell">{t.categoryTableCol}</th>
              <th className="py-3 px-4">
                <button
                  type="button"
                  onClick={() => toggleSort('stock')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  <span>{t.stockTableCol}</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('price')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                >
                  <span>{t.priceEurTableCol}</span>
                  <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 text-right">{t.actionsTableCol}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {pageItems.map((p) => {
              const effectivePrice = getEffectivePrice(p);
              const hasSale =
                typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.price;
              const rawCatName = categoryMap.get(p.categoryId)?.categoryName || '';
              const rawSubName = p.subcategoryId
                ? categoryMap.get(p.subcategoryId)?.categoryName
                : undefined;
              const loc = getLocalizedProductCopy(p, language, rawCatName, rawSubName);
              const outOfStock = p.stockStatus === 'out_of_stock' || p.stockQuantity <= 0;

              return (
                <tr key={p.productId} className="hover:bg-slate-50/90 transition-colors align-top">
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${p.slug}`)}
                      className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden p-1"
                    >
                      {p.mainImage ? (
                        <img
                          src={p.mainImage}
                          alt={loc.productName}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Package className="w-4 h-4 text-slate-300" />
                      )}
                    </button>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-800 whitespace-nowrap">
                    {p.sku}
                  </td>
                  <td className="py-3 px-4 max-w-lg">
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${p.slug}`)}
                      className="text-left font-semibold text-slate-900 hover:text-blue-600 transition-colors"
                    >
                      {loc.productName}
                    </button>
                    {loc.shortDescription && (
                      <p className="text-[11px] text-slate-600 mt-1 line-clamp-3 leading-relaxed">
                        {loc.shortDescription}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 hidden md:table-cell text-slate-600">
                    <div className="font-medium text-slate-800">{loc.localizedCategoryName}</div>
                    {loc.localizedSubcategoryName && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {loc.localizedSubcategoryName}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`font-medium font-mono-tabular ${
                        outOfStock ? 'text-red-700' : 'text-teal-700'
                      }`}
                    >
                      {outOfStock ? t.outOfStock : `${p.stockQuantity} ${t.inStock}`}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap font-mono-tabular">
                    <div className="font-bold text-slate-900">
                      {effectivePrice > 0
                        ? formatCurrency(effectivePrice, p.currency || 'EUR')
                        : t.quoteAvailable}
                    </div>
                    {hasSale && (
                      <div className="text-[11px] text-slate-400 line-through">
                        {formatCurrency(p.price, p.currency || 'EUR')}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQuickViewProduct(p)}
                        title={t.quickView}
                        aria-label={`${t.quickView} ${loc.productName}`}
                        className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(p, 1)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white text-[11px] font-semibold rounded-lg"
                      >
                        <ShoppingCart className="w-3 h-3" />
                        <span>{t.add}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="font-mono-tabular text-slate-600">
            {t.pageLabel} {safePage} {t.ofLabel} {totalPages}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white disabled:opacity-40 font-semibold text-slate-700"
            >
              {t.previous}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white disabled:opacity-40 font-semibold text-slate-700"
            >
              {t.next}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
