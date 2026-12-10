import { Layers, RefreshCw } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getUiText, SUPPORTED_LANGUAGES, translateCategoryName } from '../lib/i18n';

export function CatalogLoadingExperience({ contextLabel }: { contextLabel?: string }) {
  const { language, setLanguage, storageScanLoading, categories, navigate } = useStore();
  const t = getUiText(language);

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-10 space-y-10">
      {/* Interactive Standby Header + Language Selector */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>{contextLabel || t.waitingTitle}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {t.waitingBrowseWhileWait}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{t.waitingSubtitle}</p>
          </div>

          {/* Language Selector Bar */}
          <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5 self-start">
            {SUPPORTED_LANGUAGES.map((langOpt) => (
              <button
                key={langOpt.code}
                type="button"
                onClick={() => setLanguage(langOpt.code)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  language === langOpt.code
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {langOpt.nativeLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Progressive Hydration Stepper */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 text-xs">
          <div className="p-3.5 rounded-xl bg-white border border-slate-200">
            <div className="font-semibold text-slate-900">01. {t.waitingStepFirestore}</div>
            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full w-3/4 bg-blue-600 rounded-full animate-pulse" />
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200">
            <div className="font-semibold text-slate-900">02. {t.waitingStepStorage}</div>
            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full bg-blue-600 rounded-full ${
                  storageScanLoading ? 'w-1/2 animate-pulse' : 'w-full'
                }`}
              />
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200">
            <div className="font-semibold text-slate-900">03. {t.waitingStepEnrich}</div>
            <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full w-2/3 bg-slate-400 rounded-full animate-pulse" />
            </div>
          </div>
        </div>
      </section>

      {/* Live Categories Already Derived or Ready */}
      {categories.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-blue-600" />
            <h3 className="text-lg font-bold text-slate-900">{t.categories}</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {categories.slice(0, 8).map((cat) => (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => navigate(`/category/${cat.slug}`)}
                className="p-3.5 text-left border border-slate-200 rounded-xl bg-white hover:border-blue-600/50 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900">
                  {translateCategoryName(cat.categoryId, cat.categoryName, language)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Level {cat.level}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Clean Product Grid Skeleton Cards */}
      <section className="space-y-4">
        <div className="h-5 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="border border-slate-200 rounded-xl overflow-hidden bg-white p-4 space-y-4 animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-100 rounded-lg" />
              <div className="space-y-2">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-4 w-full bg-slate-200 rounded" />
                <div className="h-3 w-5/6 bg-slate-100 rounded" />
                <div className="h-3 w-2/3 bg-slate-100 rounded" />
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="h-5 w-20 bg-slate-200 rounded" />
                <div className="h-8 w-20 bg-slate-200 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ProductDetailLoadingSkeleton() {
  const { language, navigate } = useStore();
  const t = getUiText(language);

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-8 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>{t.waitingStepStorage}</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => navigate('/categories')}
            className="font-semibold text-slate-700 hover:text-blue-600"
          >
            {t.categories}
          </button>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="font-semibold text-slate-700 hover:text-blue-600"
          >
            {t.browseCatalog}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 animate-pulse">
        <div className="lg:col-span-7 space-y-4">
          <div className="aspect-[4/3] bg-slate-100 border border-slate-200 rounded-2xl" />
          <div className="grid grid-cols-5 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-square bg-slate-100 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 space-y-5">
          <div className="h-4 w-40 bg-slate-200 rounded" />
          <div className="h-8 w-full bg-slate-200 rounded" />
          <div className="h-24 w-full bg-slate-100 rounded-xl" />
          <div className="h-12 w-48 bg-slate-200 rounded" />
          <div className="h-12 w-full bg-blue-100 rounded-xl" />
          <div className="h-40 w-full bg-slate-100 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
