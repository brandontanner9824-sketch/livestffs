import {
  BadgeCheck,
  Headphones,
  Lock,
  RotateCcw,
  ShieldCheck,
  Truck,
} from 'lucide-react';

interface TrustBarProps {
  variant?: 'full' | 'compact';
  className?: string;
}

const TRUST_ITEMS = [
  {
    icon: Lock,
    title: 'Secure Payments',
    desc: 'Encrypted checkout & B2B invoicing',
  },
  {
    icon: BadgeCheck,
    title: 'Verified Products',
    desc: 'Factual specifications & catalog QA',
  },
  {
    icon: ShieldCheck,
    title: 'Warranty Protection',
    desc: 'Manufacturer & supplier coverage',
  },
  {
    icon: RotateCcw,
    title: 'Easy Returns',
    desc: 'Transparent RMA & return support',
  },
  {
    icon: Truck,
    title: 'Order Tracking',
    desc: 'Live courier updates to your door',
  },
  {
    icon: Headphones,
    title: 'Professional Support',
    desc: 'Dedicated trade & retail specialists',
  },
];

export function TrustBar({ variant = 'full', className = '' }: TrustBarProps) {
  if (variant === 'compact') {
    return (
      <div
        className={`grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 pt-4 border-t border-slate-200 ${className}`}
      >
        {TRUST_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex items-center gap-2 text-xs text-slate-700">
              <Icon className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-medium truncate">{item.title}</span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section
      aria-label="Marketplace trust assurances"
      className={`bg-slate-50 border-y border-slate-200 ${className}`}
    >
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-5">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {TRUST_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-start gap-2.5">
                <Icon className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 leading-tight">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
