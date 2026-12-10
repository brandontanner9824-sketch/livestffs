import { ChevronRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  const { navigate } = useStore();

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-1.5 text-xs text-slate-500 py-2 overflow-x-auto no-scrollbar whitespace-nowrap touch-scroll-x"
    >
      <button
        type="button"
        onClick={() => navigate('/')}
        className="hover:text-slate-900 transition-colors font-medium shrink-0 py-1"
      >
        Home
      </button>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5 shrink-0">
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {item.href && !isLast ? (
              <button
                type="button"
                onClick={() => navigate(item.href!)}
                className="hover:text-slate-900 transition-colors py-1"
              >
                {item.label}
              </button>
            ) : (
              <span className={isLast ? 'text-slate-900 font-medium max-w-[220px] sm:max-w-none truncate' : ''}>
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
