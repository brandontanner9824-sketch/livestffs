import { useMemo } from 'react';
import {
  Armchair,
  ArrowRight,
  Briefcase,
  Car,
  Compass,
  Cpu,
  Factory,
  Gamepad2,
  Package,
  PawPrint,
  Shirt,
  Sparkles,
  Sprout,
  Tractor,
  Trophy,
  Utensils,
  Wrench,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { getCategoryRouteUrl } from '../../lib/catalogUtils';
import { getUiText, translateCategoryName } from '../../lib/i18n';
import { resolveDepartments, type DepartmentDefinition } from '../../lib/recommendations';

const DEPT_ICON_MAP: Record<DepartmentDefinition['iconName'], typeof Cpu> = {
  cpu: Cpu,
  utensils: Utensils,
  armchair: Armchair,
  briefcase: Briefcase,
  car: Car,
  wrench: Wrench,
  sprout: Sprout,
  paw: PawPrint,
  trophy: Trophy,
  compass: Compass,
  sparkles: Sparkles,
  shirt: Shirt,
  gamepad: Gamepad2,
  factory: Factory,
  tractor: Tractor,
};

export function DepartmentDiscoverySection() {
  const { language, categories, categoryMap, products, navigate } = useStore();
  const t = getUiText(language);

  const featuredCategories = useMemo(
    () => categories.filter((c) => c.featured || c.level === 1).slice(0, 8),
    [categories]
  );

  const categoryInsights = useMemo(() => {
    const map = new Map<string, { count: number; popular: typeof products }>();
    for (const cat of featuredCategories) {
      const matched = products.filter(
        (p) =>
          p.categoryId === cat.categoryId ||
          p.subcategoryId === cat.categoryId ||
          p.categoryPath?.includes(cat.categoryId)
      );
      const popular = [...matched]
        .sort(
          (a, b) =>
            Number(Boolean(b.bestSeller || b.trending)) -
              Number(Boolean(a.bestSeller || a.trending)) ||
            (b.reviewCount || 0) - (a.reviewCount || 0)
        )
        .slice(0, 2);
      map.set(cat.categoryId, { count: matched.length, popular });
    }
    return map;
  }, [featuredCategories, products]);

  const departments = useMemo(
    () => resolveDepartments(categories, products, categoryMap),
    [categories, products, categoryMap]
  );

  return (
    <div className="space-y-14">
      {/* Featured Categories with Live Product Counts & Popular Product Links */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{t.featuredCategories}</h2>
            <p className="text-sm text-slate-500 mt-1">{t.featuredCategoriesSub}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            {t.viewAllCategories}
          </button>
        </div>

        {featuredCategories.length === 0 ? (
          <div className="border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
            No active categories published in Firestore yet.
          </div>
        ) : (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-6 sm:overflow-visible">
            {featuredCategories.map((cat) => {
              const info = categoryInsights.get(cat.categoryId) || { count: 0, popular: [] };
              return (
                <div
                  key={cat.categoryId}
                  className="min-w-[260px] sm:min-w-0 snap-start bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-blue-600/50 transition-all"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                      className="w-full text-left group"
                    >
                      <div className="aspect-[16/10] bg-slate-50 flex items-center justify-center overflow-hidden border-b border-slate-100">
                        {cat.image ? (
                          <img
                            src={cat.image}
                            alt={translateCategoryName(cat.categoryId, cat.categoryName, language)}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          <Package className="w-8 h-8 text-slate-300" />
                        )}
                      </div>
                      <div className="p-4 pb-2">
                        <div className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                          {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                          {info.count} {t.productsLabel} · Level {cat.level}
                        </div>
                      </div>
                    </button>

                    {info.popular.length > 0 && (
                      <div className="px-4 pb-3 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-400">
                          {t.popularProducts}
                        </div>
                        {info.popular.map((p) => (
                          <button
                            key={p.productId}
                            type="button"
                            onClick={() => navigate(`/product/${p.slug}`)}
                            className="block w-full text-left text-xs text-slate-600 hover:text-blue-600 truncate"
                          >
                            · {p.productName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="px-4 pb-4 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline min-h-[36px]"
                    >
                      <span>{t.shopNow}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Shop By Department (15 Core Shopping Departments) */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{t.shopByDepartment}</h2>
            <p className="text-sm text-slate-500 mt-1">{t.shopByDepartmentSub}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap"
          >
            {t.allDepartments}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-4">
          {departments.map((dept) => {
            const Icon = DEPT_ICON_MAP[dept.iconName];
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => navigate(dept.href)}
                className="group p-4 bg-slate-50 hover:bg-white border border-slate-200 hover:border-blue-600/50 rounded-xl text-left flex items-start gap-3 transition-all min-h-[72px]"
              >
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-slate-700 group-hover:text-blue-600 group-hover:border-blue-200 transition-colors">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-slate-900 group-hover:text-blue-600 truncate">
                    {dept.matchedCategory
                      ? translateCategoryName(
                          dept.matchedCategory.categoryId,
                          dept.matchedCategory.categoryName,
                          language
                        )
                      : dept.defaultLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                    {dept.productCount > 0 ? `${dept.productCount} ${t.productsLabel}` : 'Explore department'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
