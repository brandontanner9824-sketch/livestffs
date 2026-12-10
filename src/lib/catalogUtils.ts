import type { ActiveFilters, Brand, Category, Product, SortOption } from '../types/ecommerce';

export interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[];
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildCategoryTree(categories: Category[]): CategoryTreeNode[] {
  const map = new Map<string, CategoryTreeNode>();
  const sorted = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);

  for (const cat of sorted) {
    map.set(cat.categoryId, { ...cat, children: [] });
  }

  const roots: CategoryTreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentCategory && map.has(node.parentCategory)) {
      map.get(node.parentCategory)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export function getCategoryBreadcrumbs(
  category: Category | undefined,
  categoryMap: Map<string, Category>
): Category[] {
  const trail: Category[] = [];
  let curr = category;
  const seen = new Set<string>();
  while (curr && !seen.has(curr.categoryId)) {
    seen.add(curr.categoryId);
    trail.unshift(curr);
    curr = curr.parentCategory ? categoryMap.get(curr.parentCategory) : undefined;
  }
  return trail;
}

export function getCategoryRouteUrl(cat: Category, categoryMap: Map<string, Category>): string {
  if (cat.fullPath) {
    return `/${cat.fullPath.replace(/^\/+/, '')}`;
  }
  const trail = getCategoryBreadcrumbs(cat, categoryMap);
  return `/${trail.map((c) => c.slug).join('/')}`;
}

export function getEffectivePrice(product: Product): number {
  if (
    typeof product.salePrice === 'number' &&
    product.salePrice > 0 &&
    product.salePrice < product.price
  ) {
    return product.salePrice;
  }
  return product.price;
}

export function formatCurrency(amount: number, currency = 'EUR'): string {
  try {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency',
      currency: currency || 'EUR',
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `€${amount.toFixed(2)}`;
  }
}

export function extractDynamicAttributeFacets(products: Product[]): Record<string, { value: string; count: number }[]> {
  const facetMap: Record<string, Map<string, number>> = {};

  for (const p of products) {
    if (p.attributes) {
      for (const [key, rawVal] of Object.entries(p.attributes)) {
        const val = String(rawVal || '').trim();
        if (!val) continue;
        if (!facetMap[key]) facetMap[key] = new Map();
        facetMap[key].set(val, (facetMap[key].get(val) || 0) + 1);
      }
    }
  }

  const result: Record<string, { value: string; count: number }[]> = {};
  for (const [key, valueMap] of Object.entries(facetMap)) {
    result[key] = Array.from(valueMap.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count);
  }
  return result;
}

export function matchesSearchQuery(
  product: Product,
  queryText: string,
  brandMap: Map<string, Brand>,
  categoryMap: Map<string, Category>
): boolean {
  const q = queryText.trim().toLowerCase();
  if (!q) return true;

  const brandName = product.brandId ? brandMap.get(product.brandId)?.brandName || '' : '';
  const catNames = (product.categoryPath || [product.categoryId])
    .map((id) => categoryMap.get(id)?.categoryName || '')
    .join(' ');
  const specsText = product.specifications
    ? Object.entries(product.specifications)
        .map(([k, v]) => `${k} ${v}`)
        .join(' ')
    : '';
  const attrText = product.attributes
    ? Object.entries(product.attributes)
        .map(([k, v]) => `${k} ${v}`)
        .join(' ')
    : '';

  const haystack = [
    product.productName,
    product.sku,
    product.barcode || '',
    brandName,
    catNames,
    product.shortDescription || '',
    product.longDescription || '',
    ...(product.tags || []),
    specsText,
    attrText,
  ]
    .join(' ')
    .toLowerCase();

  const terms = q.split(/\s+/).filter(Boolean);
  return terms.every((term) => haystack.includes(term));
}

export function filterProducts(
  products: Product[],
  filters: ActiveFilters
): Product[] {
  return products.filter((p) => {
    if (filters.brandIds.length > 0 && (!p.brandId || !filters.brandIds.includes(p.brandId))) {
      return false;
    }
    const price = getEffectivePrice(p);
    if (typeof filters.minPrice === 'number' && price < filters.minPrice) return false;
    if (typeof filters.maxPrice === 'number' && price > filters.maxPrice) return false;
    if (filters.stockOnly && (p.stockStatus === 'out_of_stock' || p.stockQuantity <= 0)) return false;
    if (typeof filters.minRating === 'number' && (p.averageRating || 0) < filters.minRating) return false;

    for (const [attrKey, selectedVals] of Object.entries(filters.attributes)) {
      if (selectedVals.length === 0) continue;
      const pVal = p.attributes?.[attrKey];
      if (!pVal || !selectedVals.includes(pVal)) return false;
    }
    return true;
  });
}

export function sortProducts(
  products: Product[],
  sortBy: SortOption,
  queryText = ''
): Product[] {
  const list = [...products];
  const q = queryText.trim().toLowerCase();

  switch (sortBy) {
    case 'price_asc':
      return list.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    case 'price_desc':
      return list.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    case 'highest_rated':
      return list.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
    case 'most_reviewed':
      return list.sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0));
    case 'alphabetical':
      return list.sort((a, b) => a.productName.localeCompare(b.productName));
    case 'newest':
      return list.sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
    case 'best_selling':
      return list.sort((a, b) => Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller)));
    case 'most_popular':
      return list.sort(
        (a, b) =>
          Number(Boolean(b.trending)) * 100 +
          (b.reviewCount || 0) -
          (Number(Boolean(a.trending)) * 100 + (a.reviewCount || 0))
      );
    case 'featured':
      return list.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    case 'on_sale':
      return list.sort((a, b) => {
        const aDiscount =
          a.salePrice && a.salePrice < a.price ? (a.price - a.salePrice) / a.price : 0;
        const bDiscount =
          b.salePrice && b.salePrice < b.price ? (b.price - b.salePrice) / b.price : 0;
        return bDiscount - aDiscount;
      });
    case 'relevance':
      if (q) {
        return list.sort((a, b) => {
          const aScore =
            (a.productName.toLowerCase().startsWith(q) ? 5 : 0) +
            (a.sku.toLowerCase() === q ? 10 : 0) +
            (a.barcode?.toLowerCase() === q ? 10 : 0);
          const bScore =
            (b.productName.toLowerCase().startsWith(q) ? 5 : 0) +
            (b.sku.toLowerCase() === q ? 10 : 0) +
            (b.barcode?.toLowerCase() === q ? 10 : 0);
          return bScore - aScore;
        });
      }
      return list;
    default:
      return list;
  }
}

export function buildSearchTokens(input: {
  productName: string;
  sku: string;
  barcode?: string;
  brandName?: string;
  tags?: string[];
}): string[] {
  const combined = [
    input.productName,
    input.sku,
    input.barcode || '',
    input.brandName || '',
    ...(input.tags || []),
  ]
    .join(' ')
    .toLowerCase();

  const words = combined.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const tokens = new Set<string>();
  for (const word of words) {
    tokens.add(word);
    for (let i = 2; i <= Math.min(word.length, 8); i++) {
      tokens.add(word.slice(0, i));
    }
  }
  return Array.from(tokens).slice(0, 60);
}
