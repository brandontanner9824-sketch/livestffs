import {
  Grid,
  Heart,
  Home,
  ShoppingCart,
  User as UserIcon,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getUiText, stripLanguagePrefix } from '../lib/i18n';

export function MobileBottomNav() {
  const {
    language,
    currentPath,
    wishlistIds,
    cartCount,
    enterpriseState,
    setCartOpen,
    navigate,
  } = useStore();
  const t = getUiText(language);
  const rawPathname = currentPath.split('?')[0];
  const pathname = stripLanguagePrefix(rawPathname) || '/';
  const unreadNotifications = enterpriseState.notifications.filter((n) => !n.read).length;

  const items = [
    {
      id: 'home',
      label: t.homeLabel,
      icon: Home,
      active: pathname === '/',
      onClick: () => navigate('/'),
    },
    {
      id: 'categories',
      label: t.categories,
      icon: Grid,
      active: pathname === '/categories' || pathname.startsWith('/category/'),
      onClick: () => navigate('/categories'),
    },
    {
      id: 'wishlist',
      label: t.wishlist,
      icon: Heart,
      badge: wishlistIds.length,
      active: pathname === '/wishlist',
      onClick: () => navigate('/wishlist'),
    },
    {
      id: 'account',
      label: t.account,
      icon: UserIcon,
      badge: unreadNotifications,
      active: pathname === '/account' || pathname === '/orders',
      onClick: () => navigate('/account'),
    },
    {
      id: 'cart',
      label: t.cart,
      icon: ShoppingCart,
      badge: cartCount,
      active: pathname === '/checkout',
      onClick: () => setCartOpen(true),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation bar"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] pb-safe"
    >
      <div className="grid grid-cols-5 h-14 max-w-2xl mx-auto">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-1 text-[10px] transition-colors active:scale-95 ${
                item.active
                  ? 'text-blue-600 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
              }`}
            >
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-4 right-4 h-0.5 bg-blue-600 rounded-b-full"
                />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={item.active ? 2.4 : 2} />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="truncate max-w-full whitespace-nowrap leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
