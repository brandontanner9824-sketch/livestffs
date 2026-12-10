import { getCategoryRouteUrl, getEffectivePrice } from './catalogUtils';
import type { Banner, Category, Order, Product, SavedCartItem } from '../types/ecommerce';

export interface RankedProduct {
  product: Product;
  rank: number;
  unitsSold: number;
}

export interface DepartmentDefinition {
  id: string;
  labelKey: string;
  defaultLabel: string;
  keywords: string[];
  iconName:
    | 'cpu'
    | 'utensils'
    | 'armchair'
    | 'briefcase'
    | 'car'
    | 'wrench'
    | 'sprout'
    | 'paw'
    | 'trophy'
    | 'compass'
    | 'sparkles'
    | 'shirt'
    | 'gamepad'
    | 'factory'
    | 'tractor';
  matchedCategory?: Category;
  productCount: number;
  href: string;
}

export const MAJOR_DEPARTMENTS: Array<Omit<DepartmentDefinition, 'matchedCategory' | 'productCount' | 'href'>> = [
  { id: 'electronics', labelKey: 'deptElectronics', defaultLabel: 'Electronics', keywords: ['electronic', 'electric', 'battery', 'charger', 'sensor', 'controller', 'motor'], iconName: 'cpu' },
  { id: 'home_kitchen', labelKey: 'deptHomeKitchen', defaultLabel: 'Home & Kitchen', keywords: ['home', 'kitchen', 'appliance', 'domestic'], iconName: 'utensils' },
  { id: 'furniture', labelKey: 'deptFurniture', defaultLabel: 'Furniture', keywords: ['furniture', 'seat', 'bench', 'table', 'rack', 'storage'], iconName: 'armchair' },
  { id: 'office_supplies', labelKey: 'deptOffice', defaultLabel: 'Office Supplies', keywords: ['office', 'stationery', 'desk', 'scanner', 'label'], iconName: 'briefcase' },
  { id: 'automotive', labelKey: 'deptAutomotive', defaultLabel: 'Automotive', keywords: ['auto', 'vehicle', 'cart', 'tire', 'wheel', 'brake', 'chassis', 'ev'], iconName: 'car' },
  { id: 'tools_hardware', labelKey: 'deptTools', defaultLabel: 'Tools & Hardware', keywords: ['tool', 'hardware', 'fastener', 'bolt', 'wrench', 'workshop', 'drill'], iconName: 'wrench' },
  { id: 'garden', labelKey: 'deptGarden', defaultLabel: 'Garden', keywords: ['garden', 'turf', 'lawn', 'spreader', 'mower', 'grass'], iconName: 'sprout' },
  { id: 'pets', labelKey: 'deptPets', defaultLabel: 'Pets', keywords: ['pet', 'animal', 'dog', 'cat', 'care', 'feeder'], iconName: 'paw' },
  { id: 'sports', labelKey: 'deptSports', defaultLabel: 'Sports', keywords: ['sport', 'golf', 'field', 'pitch', 'athletic'], iconName: 'trophy' },
  { id: 'outdoor', labelKey: 'deptOutdoor', defaultLabel: 'Outdoor', keywords: ['outdoor', 'patio', 'campus', 'resort', 'all-terrain'], iconName: 'compass' },
  { id: 'beauty', labelKey: 'deptBeauty', defaultLabel: 'Beauty', keywords: ['beauty', 'personal', 'hygiene', 'clean'], iconName: 'sparkles' },
  { id: 'fashion', labelKey: 'deptFashion', defaultLabel: 'Fashion', keywords: ['fashion', 'apparel', 'glove', 'wear', 'safety'], iconName: 'shirt' },
  { id: 'toys', labelKey: 'deptToys', defaultLabel: 'Toys', keywords: ['toy', 'recreation', 'leisure', 'kids'], iconName: 'gamepad' },
  { id: 'industrial', labelKey: 'deptIndustrial', defaultLabel: 'Industrial', keywords: ['industrial', 'warehouse', 'fleet', 'drivetrain', 'hauler', 'heavy'], iconName: 'factory' },
  { id: 'agricultural', labelKey: 'deptAgricultural', defaultLabel: 'Agricultural', keywords: ['agri', 'tractor', 'pto', 'farm', 'row', 'seed', 'fertilizer'], iconName: 'tractor' },
];

export function resolveDepartments(
  categories: Category[],
  products: Product[],
  categoryMap: Map<string, Category>
): DepartmentDefinition[] {
  return MAJOR_DEPARTMENTS.map((dept) => {
    const matchedCat = categories.find((c) => {
      const hay = `${c.categoryName} ${c.slug} ${c.description || ''}`.toLowerCase();
      return dept.keywords.some((kw) => hay.includes(kw));
    });

    const matchingProducts = products.filter((p) => {
      if (matchedCat && (p.categoryId === matchedCat.categoryId || p.categoryPath?.includes(matchedCat.categoryId))) {
        return true;
      }
      const hay = `${p.productName} ${p.shortDescription || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return dept.keywords.some((kw) => hay.includes(kw));
    });

    const href = matchedCat
      ? getCategoryRouteUrl(matchedCat, categoryMap)
      : `/search?q=${encodeURIComponent(dept.defaultLabel)}`;

    return {
      ...dept,
      matchedCategory: matchedCat,
      productCount: matchingProducts.length,
      href,
    };
  });
}

export function computeOrderSalesMap(orders: Order[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const order of orders) {
    if (order.orderStatus === 'cancelled') continue;
    for (const item of order.items || []) {
      const qty = Math.max(1, Number(item.quantity || 1));
      if (item.productId) {
        counts.set(item.productId, (counts.get(item.productId) || 0) + qty);
      }
      if (item.sku) {
        counts.set(`sku:${item.sku.toLowerCase()}`, (counts.get(`sku:${item.sku.toLowerCase()}`) || 0) + qty);
      }
    }
  }
  return counts;
}

export function computeBestSellers(
  products: Product[],
  orders: Order[],
  limitCount = 8
): RankedProduct[] {
  const orderCounts = computeOrderSalesMap(orders);
  const scored = products
    .filter((p) => p.status === 'active')
    .map((product) => {
      const unitsFromOrders =
        (orderCounts.get(product.productId) || 0) +
        (product.sku ? orderCounts.get(`sku:${product.sku.toLowerCase()}`) || 0 : 0);
      const rawMetric =
        unitsFromOrders * 100 +
        (product.bestSeller ? 60 : 0) +
        (product.reviewCount || 0) * 4 +
        Math.round((product.averageRating || 0) * 5) +
        (product.featured ? 10 : 0);
      return {
        product,
        unitsSold: unitsFromOrders,
        score: rawMetric,
      };
    })
    .filter((entry) => entry.score > 0 || entry.product.bestSeller)
    .sort((a, b) => b.score - a.score);

  const fallback = scored.length > 0 ? scored : products.slice(0, limitCount).map((p) => ({ product: p, unitsSold: 0, score: 1 }));

  return fallback.slice(0, limitCount).map((entry, idx) => ({
    product: entry.product,
    rank: idx + 1,
    unitsSold: entry.unitsSold,
  }));
}

export function computeRecommendedForYou(
  products: Product[],
  recentIds: string[],
  wishlistIds: string[],
  cart: SavedCartItem[],
  recentSearches: string[],
  limitCount = 8
): Product[] {
  if (products.length === 0) return [];
  const productMap = new Map(products.map((p) => [p.productId, p]));
  const affinityCategories = new Set<string>();
  const affinityBrands = new Set<string>();
  const interactedIds = new Set<string>([...recentIds, ...wishlistIds, ...cart.map((c) => c.productId)]);

  interactedIds.forEach((id) => {
    const p = productMap.get(id);
    if (!p) return;
    if (p.categoryId) affinityCategories.add(p.categoryId);
    if (p.subcategoryId) affinityCategories.add(p.subcategoryId);
    if (p.brandId) affinityBrands.add(p.brandId);
  });

  const searchTerms = recentSearches.map((s) => s.toLowerCase()).filter(Boolean);

  return [...products]
    .sort((a, b) => {
      const scoreProduct = (p: Product) => {
        let s = 0;
        if (affinityCategories.has(p.categoryId)) s += 40;
        if (p.subcategoryId && affinityCategories.has(p.subcategoryId)) s += 25;
        if (p.brandId && affinityBrands.has(p.brandId)) s += 25;
        if (p.homepageFeatured || p.featured) s += 18;
        if (p.trending) s += 14;
        if (p.bestSeller) s += 12;
        if ((p.averageRating || 0) >= 4) s += 10;
        if (getEffectivePrice(p) > 0) s += 5;
        const hay = `${p.productName} ${p.shortDescription || ''}`.toLowerCase();
        for (const term of searchTerms) {
          if (hay.includes(term)) s += 30;
        }
        return s;
      };
      return scoreProduct(b) - scoreProduct(a);
    })
    .slice(0, limitCount);
}

export function computePopularThisWeek(products: Product[], orders: Order[], limitCount = 8): Product[] {
  const orderCounts = computeOrderSalesMap(orders);
  return [...products]
    .sort((a, b) => {
      const aScore =
        (orderCounts.get(a.productId) || 0) * 50 +
        (a.trending ? 45 : 0) +
        (a.homepageFeatured ? 35 : 0) +
        (a.reviewCount || 0) * 6 +
        (a.averageRating || 0) * 8;
      const bScore =
        (orderCounts.get(b.productId) || 0) * 50 +
        (b.trending ? 45 : 0) +
        (b.homepageFeatured ? 35 : 0) +
        (b.reviewCount || 0) * 6 +
        (b.averageRating || 0) * 8;
      return bScore - aScore;
    })
    .slice(0, limitCount);
}

export function computeCustomersAlsoBought(
  products: Product[],
  anchorIds: string[],
  orders: Order[],
  limitCount = 8
): Product[] {
  if (products.length === 0) return [];
  const coCounts = new Map<string, number>();
  const anchorSet = new Set(anchorIds);

  for (const order of orders) {
    const idsInOrder = (order.items || []).map((i) => i.productId).filter(Boolean);
    const hasMatch = anchorSet.size === 0 || idsInOrder.some((id) => anchorSet.has(id));
    if (hasMatch) {
      idsInOrder.forEach((id) => {
        if (!anchorSet.has(id)) {
          coCounts.set(id, (coCounts.get(id) || 0) + 1);
        }
      });
    }
  }

  const productMap = new Map(products.map((p) => [p.productId, p]));
  const anchorCats = new Set<string>();
  anchorIds.forEach((id) => {
    const p = productMap.get(id);
    if (p?.categoryId) anchorCats.add(p.categoryId);
  });

  return [...products]
    .filter((p) => !anchorSet.has(p.productId) || coCounts.has(p.productId))
    .sort((a, b) => {
      const aCo = (coCounts.get(a.productId) || 0) * 100 + (anchorCats.has(a.categoryId) ? 25 : 0) + (a.bestSeller ? 15 : 0);
      const bCo = (coCounts.get(b.productId) || 0) * 100 + (anchorCats.has(b.categoryId) ? 25 : 0) + (b.bestSeller ? 15 : 0);
      return bCo - aCo;
    })
    .slice(0, limitCount);
}

export function computeFrequentlyBoughtTogether(
  products: Product[],
  cart: SavedCartItem[],
  recentIds: string[],
  limitCount = 4
): Product[] {
  if (products.length === 0) return [];
  const pMap = new Map(products.map((p) => [p.productId, p]));
  const preferredIds = new Set<string>();
  const activeSeeds = [...cart.map((c) => c.productId), ...recentIds];

  for (const seedId of activeSeeds) {
    const seed = pMap.get(seedId);
    if (!seed) continue;
    (seed.accessoryIds || []).forEach((id) => preferredIds.add(id));
    (seed.relatedProductIds || []).forEach((id) => preferredIds.add(id));
    (seed.bundleItems || []).forEach((b) => preferredIds.add(b.productId));
  }

  const explicit = Array.from(preferredIds)
    .map((id) => pMap.get(id))
    .filter((p): p is Product => Boolean(p));

  if (explicit.length >= limitCount) return explicit.slice(0, limitCount);

  const seedSet = new Set(activeSeeds);
  const supplementary = products.filter(
    (p) => !preferredIds.has(p.productId) && !seedSet.has(p.productId) && (p.isBundle || p.bestSeller || p.featured || p.categoryId === 'cat_industrial_supplies')
  );
  return [...explicit, ...supplementary].slice(0, limitCount);
}

export interface FlashSaleScheduleState {
  status: 'active' | 'scheduled' | 'ended';
  title: string;
  subtitle: string;
  endsAtMs: number;
  startsAtMs: number;
  banner?: Banner;
}

export function getScheduledFlashSale(banners: Banner[], nowMs: number): FlashSaleScheduleState {
  const scheduledBanner = banners.find((b) => b.startDate || b.endDate || b.campaignType === 'flash_sale');
  if (scheduledBanner) {
    const startsAtMs = scheduledBanner.startDate ? Date.parse(scheduledBanner.startDate) : nowMs - 3600_000;
    const endsAtMs = scheduledBanner.endDate ? Date.parse(scheduledBanner.endDate) : nowMs + 6 * 3600_000;
    const status =
      nowMs < startsAtMs ? 'scheduled' : nowMs > endsAtMs ? 'ended' : 'active';
    return {
      status,
      title: scheduledBanner.title,
      subtitle: scheduledBanner.subtitle || 'Scheduled promotional pricing active automatically during campaign window.',
      startsAtMs: Number.isFinite(startsAtMs) ? startsAtMs : nowMs,
      endsAtMs: Number.isFinite(endsAtMs) ? endsAtMs : nowMs + 6 * 3600_000,
      banner: scheduledBanner,
    };
  }

  // Rolling 24-hour daily marketplace cycle (auto-starts at 00:00 UTC and auto-ends at 23:59 UTC)
  const dayStart = new Date(nowMs);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000 - 1000);
  return {
    status: 'active',
    title: 'Daily Commercial Flash Window',
    subtitle: 'Automated daily markdown window on live Firestore inventory',
    startsAtMs: dayStart.getTime(),
    endsAtMs: dayEnd.getTime(),
  };
}

export function formatCountdownParts(targetMs: number, nowMs: number) {
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  const seconds = diff % 60;
  return {
    totalSeconds: diff,
    days,
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

export function getDiscountPercent(price: number, salePrice?: number | null): number {
  if (!price || price <= 0 || !salePrice || salePrice <= 0 || salePrice >= price) return 0;
  return Math.round(((price - salePrice) / price) * 100);
}
