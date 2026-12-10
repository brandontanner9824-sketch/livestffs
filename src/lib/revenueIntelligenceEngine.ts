import { getEffectivePrice } from './catalogUtils';
import { ALL_LANGUAGE_CODES, SUPPORTED_LANGUAGES, type SupportedLanguage } from './i18n';
import type {
  Banner,
  Brand,
  Category,
  InventoryRecord,
  Order,
  Product,
  Review,
  SavedCartItem,
  Supplier,
} from '../types/ecommerce';

/**
 * Hard-enforced enterprise commercial governance rules.
 * Every autonomous intelligence recommendation respects these immutable boundaries.
 */
export const AI_MANAGEMENT_RESTRICTIONS = [
  'Never create fake or synthetic products',
  'Never invent product specifications, dimensions, or certifications',
  'Never invent or fabricate pricing',
  'Never invent supplier information or lead times',
  'Never invent stock quantities or inventory records',
  'Never delete products from Firestore',
  'Never delete customer accounts or records',
  'Never modify product pricing without explicit Administrator approval',
] as const;

// ============================================================================
// 1. LIVE COMMERCIAL TELEMETRY SIGNAL STORE (STOREFRONT -> REVENUE ENGINE)
// ============================================================================

const REVENUE_TELEMETRY_KEY = 'sfs_revenue_telemetry_v1';

export interface SearchTelemetryRecord {
  query: string;
  normalizedQuery: string;
  language: string;
  count: number;
  lastResultCount: number;
  zeroResultCount: number;
  lowResultCount: number;
  clickCount: number;
  exitCount: number;
  lastSearchedAt: string;
}

export interface ProductTelemetryRecord {
  productId: string;
  sku: string;
  views: number;
  addToCarts: number;
  exitsWithoutCart: number;
  lastViewedAt: string;
}

export interface CategoryTelemetryRecord {
  categoryId: string;
  views: number;
  productClicks: number;
  dropOffs: number;
  lastViewedAt: string;
}

export interface AbandonedCartSignal {
  id: string;
  itemCount: number;
  valueEur: number;
  language: string;
  skus: string[];
  updatedAt: string;
}

export interface CheckoutFailureSignal {
  id: string;
  reason: string;
  valueEur: number;
  language: string;
  occurredAt: string;
}

export interface TrafficSourceStat {
  source: string;
  sessions: number;
  conversions: number;
  revenueEur: number;
}

export interface RevenueTelemetrySnapshot {
  searches: Record<string, SearchTelemetryRecord>;
  products: Record<string, ProductTelemetryRecord>;
  categories: Record<string, CategoryTelemetryRecord>;
  abandonedCarts: AbandonedCartSignal[];
  checkoutFailures: CheckoutFailureSignal[];
  trafficSources: Record<string, TrafficSourceStat>;
  languageSessions: Record<string, number>;
  updatedAt: string;
}

function createEmptyTelemetry(): RevenueTelemetrySnapshot {
  return {
    searches: {},
    products: {},
    categories: {},
    abandonedCarts: [],
    checkoutFailures: [],
    trafficSources: {},
    languageSessions: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadRevenueTelemetry(): RevenueTelemetrySnapshot {
  if (typeof window === 'undefined') return createEmptyTelemetry();
  try {
    const raw = localStorage.getItem(REVENUE_TELEMETRY_KEY);
    if (!raw) return createEmptyTelemetry();
    const parsed = JSON.parse(raw) as Partial<RevenueTelemetrySnapshot>;
    return {
      searches: parsed.searches && typeof parsed.searches === 'object' ? parsed.searches : {},
      products: parsed.products && typeof parsed.products === 'object' ? parsed.products : {},
      categories: parsed.categories && typeof parsed.categories === 'object' ? parsed.categories : {},
      abandonedCarts: Array.isArray(parsed.abandonedCarts) ? parsed.abandonedCarts : [],
      checkoutFailures: Array.isArray(parsed.checkoutFailures) ? parsed.checkoutFailures : [],
      trafficSources:
        parsed.trafficSources && typeof parsed.trafficSources === 'object' ? parsed.trafficSources : {},
      languageSessions:
        parsed.languageSessions && typeof parsed.languageSessions === 'object'
          ? parsed.languageSessions
          : {},
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return createEmptyTelemetry();
  }
}

function saveRevenueTelemetry(next: RevenueTelemetrySnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    next.updatedAt = new Date().toISOString();
    localStorage.setItem(REVENUE_TELEMETRY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function recordSearchTelemetry(params: {
  query: string;
  resultCount: number;
  language: string;
  clicked?: boolean;
}): void {
  const clean = params.query.trim();
  if (clean.length < 2) return;
  const norm = clean.toLowerCase().replace(/\s+/g, ' ');
  const snap = loadRevenueTelemetry();
  const prev = snap.searches[norm] || {
    query: clean,
    normalizedQuery: norm,
    language: params.language,
    count: 0,
    lastResultCount: params.resultCount,
    zeroResultCount: 0,
    lowResultCount: 0,
    clickCount: 0,
    exitCount: 0,
    lastSearchedAt: new Date().toISOString(),
  };
  prev.query = clean;
  prev.language = params.language;
  prev.lastResultCount = params.resultCount;
  prev.lastSearchedAt = new Date().toISOString();
  if (params.clicked) {
    prev.clickCount += 1;
  } else {
    prev.count += 1;
    if (params.resultCount === 0) prev.zeroResultCount += 1;
    else if (params.resultCount <= 3) prev.lowResultCount += 1;
    if (prev.count > prev.clickCount) {
      prev.exitCount = Math.max(0, prev.count - prev.clickCount);
    }
  }
  snap.searches[norm] = prev;
  // Bound stored search terms for lightweight localStorage usage
  const keys = Object.keys(snap.searches);
  if (keys.length > 250) {
    keys
      .sort((a, b) => snap.searches[b].count - snap.searches[a].count)
      .slice(250)
      .forEach((k) => delete snap.searches[k]);
  }
  saveRevenueTelemetry(snap);
}

export function recordProductEngagementTelemetry(params: {
  productId: string;
  sku: string;
  event: 'view' | 'add_to_cart' | 'exit';
}): void {
  if (!params.productId) return;
  const snap = loadRevenueTelemetry();
  const prev = snap.products[params.productId] || {
    productId: params.productId,
    sku: params.sku,
    views: 0,
    addToCarts: 0,
    exitsWithoutCart: 0,
    lastViewedAt: new Date().toISOString(),
  };
  if (params.event === 'view') prev.views += 1;
  if (params.event === 'add_to_cart') prev.addToCarts += 1;
  if (params.event === 'exit') prev.exitsWithoutCart += 1;
  prev.lastViewedAt = new Date().toISOString();
  snap.products[params.productId] = prev;
  saveRevenueTelemetry(snap);
}

export function recordCategoryTelemetry(params: {
  categoryId: string;
  event: 'view' | 'click' | 'drop_off';
}): void {
  if (!params.categoryId) return;
  const snap = loadRevenueTelemetry();
  const prev = snap.categories[params.categoryId] || {
    categoryId: params.categoryId,
    views: 0,
    productClicks: 0,
    dropOffs: 0,
    lastViewedAt: new Date().toISOString(),
  };
  if (params.event === 'view') prev.views += 1;
  if (params.event === 'click') prev.productClicks += 1;
  if (params.event === 'drop_off') prev.dropOffs += 1;
  prev.lastViewedAt = new Date().toISOString();
  snap.categories[params.categoryId] = prev;
  saveRevenueTelemetry(snap);
}

export function recordCartActivityTelemetry(cart: SavedCartItem[], language: string): void {
  const snap = loadRevenueTelemetry();
  const valueEur = cart.reduce((sum, i) => sum + Number(i.price || 0) * Math.max(1, i.quantity || 1), 0);
  if (cart.length === 0) {
    snap.abandonedCarts = snap.abandonedCarts.filter((c) => c.id !== 'current_session');
  } else {
    const entry: AbandonedCartSignal = {
      id: 'current_session',
      itemCount: cart.reduce((s, i) => s + Math.max(1, i.quantity || 1), 0),
      valueEur: Number(valueEur.toFixed(2)),
      language,
      skus: cart.map((c) => c.sku).filter(Boolean).slice(0, 12),
      updatedAt: new Date().toISOString(),
    };
    snap.abandonedCarts = [entry, ...snap.abandonedCarts.filter((c) => c.id !== 'current_session')].slice(0, 40);
  }
  saveRevenueTelemetry(snap);
}

export function recordCheckoutFailureTelemetry(params: {
  reason: string;
  valueEur: number;
  language: string;
}): void {
  const snap = loadRevenueTelemetry();
  snap.checkoutFailures = [
    {
      id: `cf_${Date.now()}`,
      reason: params.reason.slice(0, 140),
      valueEur: Number(params.valueEur.toFixed(2)),
      language: params.language,
      occurredAt: new Date().toISOString(),
    },
    ...snap.checkoutFailures,
  ].slice(0, 50);
  saveRevenueTelemetry(snap);
}

export function recordSessionAttribution(language: string): void {
  if (typeof window === 'undefined') return;
  const snap = loadRevenueTelemetry();
  const params = new URLSearchParams(window.location.search);
  const utm = params.get('utm_source')?.trim().toLowerCase();
  const ref = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
  const source = utm
    ? `campaign:${utm}`
    : ref && !ref.includes(window.location.hostname)
    ? ref.includes('google') || ref.includes('bing') || ref.includes('duckduckgo')
      ? 'organic_search'
      : `referral:${ref}`
    : 'direct';

  const prev = snap.trafficSources[source] || {
    source,
    sessions: 0,
    conversions: 0,
    revenueEur: 0,
  };
  prev.sessions += 1;
  snap.trafficSources[source] = prev;
  snap.languageSessions[language] = (snap.languageSessions[language] || 0) + 1;
  saveRevenueTelemetry(snap);
}

// ============================================================================
// 2. DATA STRUCTURES FOR AUTONOMOUS REVENUE INTELLIGENCE PLATFORM
// ============================================================================

export interface CommandMonitorMetric {
  id:
    | 'products'
    | 'categories'
    | 'brands'
    | 'searches'
    | 'visitors'
    | 'carts'
    | 'orders'
    | 'returns'
    | 'languages'
    | 'traffic_sources'
    | 'customer_segments'
    | 'inventory'
    | 'promotions'
    | 'margins';
  label: string;
  primaryValue: string;
  secondaryValue: string;
  health: 'healthy' | 'attention' | 'critical';
  directive: string;
}

export interface ProductRevenueScoreCard {
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  brandId?: string;
  price: number;
  effectivePrice: number;
  costPrice: number | null;
  marginPercent: number | null;
  stockQuantity: number;
  unitsSold: number;
  realizedRevenue: number;
  views: number;
  revenueScore: number;
  conversionScore: number;
  profitScore: number;
  trafficScore: number;
  engagementScore: number;
  qualityScore: number;
  marketplaceImportanceScore: number;
  priorityTier: 'Tier 1 · Revenue Driver' | 'Tier 2 · Growth Lever' | 'Tier 3 · Optimization Target' | 'Tier 4 · Commercial Audit';
  recommendedAction: string;
}

export interface RevenueRecoveryOpportunity {
  id: string;
  leakageType:
    | 'abandoned_carts'
    | 'failed_checkouts'
    | 'product_page_exits'
    | 'search_exits'
    | 'category_drop_offs'
    | 'stock_losses'
    | 'traffic_losses';
  title: string;
  severity: 'critical' | 'high' | 'medium';
  affectedCount: number;
  estimatedRevenueAtRiskEur: number;
  rootCause: string;
  actionPlan: string[];
  affectedProductIds: string[];
  canAutoFixMetadata: boolean;
}

export interface SearchRevenueInsight {
  query: string;
  language: string;
  bucket: 'high_demand' | 'unserved' | 'failed' | 'trending' | 'low_result';
  searches: number;
  resultCount: number;
  clicks: number;
  conversionPotentialScore: number;
  recommendation: string;
  suggestedCategoryName?: string;
  matchingProductIds: string[];
}

export interface CategoryProfitRanking {
  rank: number;
  categoryId: string;
  categoryName: string;
  productCount: number;
  activeInStockCount: number;
  stockoutRatio: number;
  realizedRevenueEur: number;
  unitsSold: number;
  avgMarginPercent: number | null;
  demandScore: number;
  conversionRateEstimate: number;
  growthScore: number;
  inventoryRiskScore: number;
  seasonalitySignal: 'Peak / Active' | 'Steady Year-Round' | 'Seasonal Window';
  profitPriorityScore: number;
  strategicDirective: 'Scale Traffic' | 'Replenish Stock' | 'Optimize Margin' | 'Expand Assortment' | 'Clear Excess';
}

export interface AutonomousDiscoveryPlan {
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  relatedProductIds: string[];
  bundleIds: string[];
  crossSellIds: string[];
  upsellIds: string[];
  alternativeIds: string[];
  accessoryIds: string[];
  frequentlyBoughtTogetherIds: string[];
  expectedAovLiftPercent: number;
  alreadyLinkedCount: number;
  newLinksCount: number;
}

export interface CustomerValueModel {
  customerId: string;
  customerLabel: string;
  email: string;
  orderCount: number;
  lifetimeValueEur: number;
  averageOrderValueEur: number;
  purchaseFrequencyPerYear: number;
  expectedFutureValue12mEur: number;
  engagementScore: number;
  loyaltyScore: number;
  retentionProbability: number;
  daysSinceLastOrder: number;
  segment:
    | 'VIP Champions'
    | 'Loyal Repeat'
    | 'High-Potential B2B'
    | 'At-Risk High Value'
    | 'New Customer'
    | 'Dormant Win-Back';
  recommendedCommercialPlay: string;
}

export interface PromotionalRecommendation {
  id: string;
  campaignType:
    | 'recommended_promotion'
    | 'category_campaign'
    | 'brand_campaign'
    | 'seasonal_sale'
    | 'clearance_event'
    | 'inventory_reduction'
    | 'high_demand_opportunity';
  title: string;
  targetLabel: string;
  affectedSkuCount: number;
  sampleProductIds: string[];
  suggestedDiscountPercent: number;
  estimatedIncrementalRevenueEur: number;
  marginSafetyNote: string;
  requiresAdminApproval: true;
  suggestedCouponCode: string;
  rationale: string;
}

export interface MarketplaceExpansionOpportunity {
  id: string;
  pillar:
    | 'new_category'
    | 'emerging_product_type'
    | 'growth_opportunity'
    | 'supplier_opportunity'
    | 'brand_opportunity'
    | 'marketplace_expansion';
  title: string;
  opportunityScore: number;
  evidence: string;
  recommendedAction: string;
  impactArea: string;
}

export interface LanguageCommercialStat {
  language: SupportedLanguage;
  label: string;
  productCount: number;
  ordersCount: number;
  revenueEur: number;
  sessions: number;
  coveragePercent: number;
}

export interface MarginOptimizationProposal {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  language: string;
  currentPrice: number;
  currentSalePrice: number | null;
  effectivePrice: number;
  costPrice: number | null;
  grossMarginPercent: number | null;
  grossProfitPerUnitEur: number | null;
  marginStatus: 'healthy' | 'thin_margin' | 'negative_margin' | 'uncosted';
  maxSafeVoucherDiscountPercent: number;
  estimatedProfitProtectionEur: number;
  optimizationType:
    | 'margin_floor_guard'
    | 'bundle_margin_lift'
    | 'cost_audit_required'
    | 'promo_headroom_ready';
  recommendation: string;
  requiresAdminApproval: true;
}

export interface AbandonedCartRecoveryAction {
  id: string;
  source: 'live_abandoned_cart' | 'failed_checkout' | 'unpaid_order';
  language: string;
  itemCount: number;
  cartValueEur: number;
  skus: string[];
  updatedAt: string;
  suggestedVoucherCode: string;
  suggestedIncentivePercent: number;
  estimatedRecoveryValueEur: number;
  recommendedAction: string;
  requiresAdminApproval: true;
}

export interface AutonomousRevenueIntelligenceReport {
  generatedAt: string;
  commercialHealthIndex: number;
  totalGmvEur: number;
  averageOrderValueEur: number;
  repeatPurchaseRatePercent: number;
  estimatedConversionRatePercent: number;
  averageGrossMarginPercent: number | null;
  totalRevenueAtRiskEur: number;
  estimatedRecoverableRevenueEur: number;
  monitors: CommandMonitorMetric[];
  productScores: ProductRevenueScoreCard[];
  recoveryOpportunities: RevenueRecoveryOpportunity[];
  abandonedCartActions: AbandonedCartRecoveryAction[];
  marginOptimizations: MarginOptimizationProposal[];
  searchInsights: SearchRevenueInsight[];
  categoryRankings: CategoryProfitRanking[];
  discoveryPlans: AutonomousDiscoveryPlan[];
  customerModels: CustomerValueModel[];
  segmentSummary: Array<{
    segment: CustomerValueModel['segment'];
    count: number;
    totalClvEur: number;
    expectedFutureValueEur: number;
  }>;
  promotionalRecommendations: PromotionalRecommendation[];
  expansionOpportunities: MarketplaceExpansionOpportunity[];
  languageCommercialStats: LanguageCommercialStat[];
  trafficSources: TrafficSourceStat[];
}

// ============================================================================
// 3. CORE COMMERCIAL INTELLIGENCE ENGINE
// ============================================================================

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

/**
 * Computes real-time autonomous product discovery links for a single product
 * (Related, Bundles, Cross-Sells, Upsells, Alternatives, Accessories, Frequently Bought Together)
 * strictly from real existing Firestore catalog records and order co-occurrence.
 */
export function buildAutonomousDiscoveryForProduct(
  target: Product,
  catalog: Product[],
  orderCoOccurrence?: Map<string, Map<string, number>>
): AutonomousDiscoveryPlan {
  const targetPrice = getEffectivePrice(target);
  const targetTokens = new Set(
    tokenize(`${target.productName} ${(target.tags || []).join(' ')} ${target.categoryName || ''}`)
  );

  const others = catalog.filter(
    (p) => p.productId !== target.productId && p.status === 'active'
  );

  const coMap = orderCoOccurrence?.get(target.productId);

  const scored = others.map((candidate) => {
    const candPrice = getEffectivePrice(candidate);
    const sameCategory = Boolean(target.categoryId && candidate.categoryId === target.categoryId);
    const sameSubcategory = Boolean(
      target.subcategoryId && candidate.subcategoryId === target.subcategoryId
    );
    const sameBrand = Boolean(target.brandId && candidate.brandId === target.brandId);
    const candTokens = tokenize(`${candidate.productName} ${(candidate.tags || []).join(' ')}`);
    let overlap = 0;
    for (const tk of candTokens) {
      if (targetTokens.has(tk)) overlap++;
    }
    const coOrders = coMap?.get(candidate.productId) || 0;
    const inStock = candidate.stockQuantity > 0 && candidate.stockStatus !== 'out_of_stock';
    const hasImage = Boolean(candidate.mainImage);

    return {
      product: candidate,
      candPrice,
      sameCategory,
      sameSubcategory,
      sameBrand,
      overlap,
      coOrders,
      inStock,
      hasImage,
      baseAffinity:
        (sameSubcategory ? 42 : sameCategory ? 28 : 0) +
        (sameBrand ? 14 : 0) +
        Math.min(25, overlap * 7) +
        coOrders * 35 +
        (inStock ? 10 : -15) +
        (hasImage ? 8 : 0),
    };
  });

  // 1. Related Products
  const related = scored
    .filter((s) => s.sameCategory || s.overlap >= 2)
    .sort((a, b) => b.baseAffinity - a.baseAffinity)
    .slice(0, 6)
    .map((s) => s.product.productId);

  // 2. Upsells (same category/department, 15%-120% higher price, in stock)
  const upsells = scored
    .filter(
      (s) =>
        s.inStock &&
        (s.sameCategory || s.overlap >= 2) &&
        targetPrice > 0 &&
        s.candPrice >= targetPrice * 1.12 &&
        s.candPrice <= targetPrice * 2.4
    )
    .sort((a, b) => b.baseAffinity + (b.product.averageRating || 0) * 5 - (a.baseAffinity + (a.product.averageRating || 0) * 5))
    .slice(0, 4)
    .map((s) => s.product.productId);

  // 3. Accessories (complementary lower-priced items or matching accessory/part/kit keywords)
  const accessories = scored
    .filter((s) => {
      const nameLower = `${s.product.productName} ${(s.product.tags || []).join(' ')}`.toLowerCase();
      const isAccWord = /(kit|spare|part|filter|blade|charger|battery|cable|adapter|cover|mount|hose|nozzle|belt|oil|accessor)/i.test(
        nameLower
      );
      const lowerPrice = targetPrice > 0 && s.candPrice > 0 && s.candPrice <= targetPrice * 0.65;
      return s.inStock && (isAccWord || (lowerPrice && (s.sameCategory || s.sameBrand || s.overlap >= 1)));
    })
    .sort((a, b) => b.baseAffinity - a.baseAffinity)
    .slice(0, 5)
    .map((s) => s.product.productId);

  // 4. Cross-Sells (different category OR co-ordered OR complementary brand/department)
  const crossSells = scored
    .filter((s) => s.inStock && (s.coOrders > 0 || (!s.sameCategory && (s.sameBrand || s.overlap >= 1))))
    .sort((a, b) => b.coOrders * 50 + b.baseAffinity - (a.coOrders * 50 + a.baseAffinity))
    .slice(0, 5)
    .map((s) => s.product.productId);

  // 5. Alternatives (same category, comparable price within +/-35%, strictly in stock)
  const alternatives = scored
    .filter(
      (s) =>
        s.inStock &&
        s.sameCategory &&
        (targetPrice <= 0 || (s.candPrice >= targetPrice * 0.65 && s.candPrice <= targetPrice * 1.35))
    )
    .sort((a, b) => b.baseAffinity - a.baseAffinity)
    .slice(0, 4)
    .map((s) => s.product.productId);

  // 6. Frequently Bought Together (co-orders first, then accessories + cross-sells)
  const fbtSet = new Set<string>([
    ...scored
      .filter((s) => s.coOrders > 0 && s.inStock)
      .sort((a, b) => b.coOrders - a.coOrders)
      .slice(0, 3)
      .map((s) => s.product.productId),
    ...accessories.slice(0, 2),
    ...crossSells.slice(0, 2),
  ]);
  const frequentlyBoughtTogetherIds = Array.from(fbtSet).slice(0, 4);

  // 7. Bundles (anchor + top accessories/FBT)
  const bundleIds = Array.from(new Set([...accessories.slice(0, 2), ...frequentlyBoughtTogetherIds.slice(0, 2)])).slice(
    0,
    3
  );

  const alreadyLinkedCount =
    (target.relatedProductIds?.length || 0) +
    (target.upsellIds?.length || 0) +
    (target.crossSellIds?.length || 0) +
    (target.accessoryIds?.length || 0) +
    (target.alternativeIds?.length || 0);

  const totalProposed =
    related.length + upsells.length + crossSells.length + accessories.length + alternatives.length;
  const newLinksCount = Math.max(0, totalProposed - alreadyLinkedCount);
  const expectedAovLiftPercent =
    totalProposed === 0 ? 0 : Math.min(28, Math.round(6 + upsells.length * 3 + accessories.length * 2 + crossSells.length * 1.5));

  return {
    productId: target.productId,
    sku: target.sku,
    productName: target.productName,
    categoryId: target.categoryId,
    relatedProductIds: related,
    bundleIds,
    crossSellIds: crossSells,
    upsellIds: upsells,
    alternativeIds: alternatives,
    accessoryIds: accessories,
    frequentlyBoughtTogetherIds,
    expectedAovLiftPercent,
    alreadyLinkedCount,
    newLinksCount,
  };
}

/**
 * Autonomous Revenue Intelligence computation engine.
 * Operates strictly on real Firestore entities and recorded storefront signals.
 */
export function runAutonomousRevenueIntelligence(params: {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  orders: Order[];
  inventory: InventoryRecord[];
  reviews: Review[];
  suppliers: Supplier[];
  telemetry?: RevenueTelemetrySnapshot;
}): AutonomousRevenueIntelligenceReport {
  const {
    products,
    categories,
    brands,
    banners,
    orders,
    inventory,
    reviews,
    suppliers,
  } = params;
  const telemetry = params.telemetry || loadRevenueTelemetry();

  const categoryMap = new Map(categories.map((c) => [c.categoryId, c]));
  const brandMap = new Map(brands.map((b) => [b.brandId, b]));
  const productMap = new Map(products.map((p) => [p.productId, p]));

  // Aggregate real order metrics per product, customer, language, and co-occurrence
  const productUnitsMap = new Map<string, number>();
  const productRevenueMap = new Map<string, number>();
  const orderCoOccurrence = new Map<string, Map<string, number>>();
  const customerOrdersMap = new Map<string, Order[]>();
  const languageRevenueMap = new Map<string, { orders: number; revenue: number }>();

  let totalGmvEur = 0;
  let validOrderCount = 0;
  let returnedOrCancelledCount = 0;
  let returnedOrCancelledValueEur = 0;
  let pendingUnpaidOrders = 0;
  let pendingUnpaidValueEur = 0;

  for (const order of orders) {
    const rawOrder = order as unknown as Record<string, unknown>;
    const orderTotal = Number(order.grandTotal ?? rawOrder.total ?? 0);
    const isReturnOrCancel =
      order.orderStatus === 'cancelled' ||
      order.paymentStatus === 'refunded';

    if (isReturnOrCancel) {
      returnedOrCancelledCount++;
      returnedOrCancelledValueEur += orderTotal;
      continue;
    }

    if (order.paymentStatus === 'failed' || order.paymentStatus === 'pending') {
      pendingUnpaidOrders++;
      pendingUnpaidValueEur += orderTotal;
    }

    validOrderCount++;
    totalGmvEur += orderTotal;

    const legacyEmail = typeof rawOrder.customerEmail === 'string' ? rawOrder.customerEmail : '';
    const custKey = (order.customerId || legacyEmail || order.orderNumber || order.orderId || 'guest').toLowerCase();
    customerOrdersMap.set(custKey, [...(customerOrdersMap.get(custKey) || []), order]);

    const itemIds: string[] = [];
    for (const item of order.items || []) {
      const qty = Math.max(1, Number(item.quantity || 1));
      const lineRev = Number(item.lineTotal || Number(item.price || 0) * qty);
      if (item.productId) {
        productUnitsMap.set(item.productId, (productUnitsMap.get(item.productId) || 0) + qty);
        productRevenueMap.set(item.productId, (productRevenueMap.get(item.productId) || 0) + lineRev);
        itemIds.push(item.productId);
        const prod = productMap.get(item.productId);
        const lang = (prod?.language || prod?.languageCode || 'en').slice(0, 2).toLowerCase();
        const prevLang = languageRevenueMap.get(lang) || { orders: 0, revenue: 0 };
        prevLang.revenue += lineRev;
        languageRevenueMap.set(lang, prevLang);
      }
    }

    const firstLang =
      (itemIds[0] ? productMap.get(itemIds[0])?.language : undefined)?.slice(0, 2).toLowerCase() || 'en';
    const langEntry = languageRevenueMap.get(firstLang) || { orders: 0, revenue: 0 };
    langEntry.orders += 1;
    languageRevenueMap.set(firstLang, langEntry);

    for (let i = 0; i < itemIds.length; i++) {
      for (let j = i + 1; j < itemIds.length; j++) {
        const a = itemIds[i];
        const b = itemIds[j];
        if (!orderCoOccurrence.has(a)) orderCoOccurrence.set(a, new Map());
        if (!orderCoOccurrence.has(b)) orderCoOccurrence.set(b, new Map());
        orderCoOccurrence.get(a)!.set(b, (orderCoOccurrence.get(a)!.get(b) || 0) + 1);
        orderCoOccurrence.get(b)!.set(a, (orderCoOccurrence.get(b)!.get(a) || 0) + 1);
      }
    }
  }

  const maxProductRev = Math.max(1, ...Array.from(productRevenueMap.values(), (v) => v));
  const reviewCountByProduct = new Map<string, number>();
  for (const rev of reviews) {
    reviewCountByProduct.set(rev.productId, (reviewCountByProduct.get(rev.productId) || 0) + 1);
  }

  // --------------------------------------------------------------------------
  // PRODUCT REVENUE SCORING (7 SCORES PER PRODUCT)
  // --------------------------------------------------------------------------
  let sumKnownMargins = 0;
  let knownMarginCount = 0;
  let pricedProductsCount = 0;
  let outOfStockProductsCount = 0;
  let overstockProductsCount = 0;
  let discountedProductsCount = 0;

  const productScores: ProductRevenueScoreCard[] = products.map((p) => {
    const effPrice = getEffectivePrice(p);
    if (effPrice > 0) pricedProductsCount++;
    if (p.stockStatus === 'out_of_stock' || p.stockQuantity <= 0) outOfStockProductsCount++;
    if (p.stockQuantity >= 50) overstockProductsCount++;
    if (typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.price) {
      discountedProductsCount++;
    }

    const rawCost =
      typeof p.costPrice === 'number' && p.costPrice > 0
        ? p.costPrice
        : typeof p.supplierCost === 'number' && p.supplierCost > 0
        ? p.supplierCost
        : null;

    const marginPercent =
      rawCost !== null && effPrice > 0
        ? Number((((effPrice - rawCost) / effPrice) * 100).toFixed(1))
        : null;
    if (marginPercent !== null) {
      sumKnownMargins += marginPercent;
      knownMarginCount++;
    }

    const unitsSold = productUnitsMap.get(p.productId) || 0;
    const realizedRevenue = Number((productRevenueMap.get(p.productId) || 0).toFixed(2));
    const pTel = telemetry.products[p.productId];
    const views = pTel?.views || 0;
    const addToCarts = pTel?.addToCarts || 0;
    const revCount = (p.reviewCount || 0) + (reviewCountByProduct.get(p.productId) || 0);

    // 1. Quality Score (images, descriptions, specs, category, SEO)
    const hasMainImg = Boolean(p.mainImage);
    const galleryLen = (p.galleryImages || []).length;
    const hasShort = (p.shortDescription || '').trim().length >= 60;
    const hasLong = (p.longDescription || '').trim().length >= 180;
    const specCount = Object.keys(p.specifications || {}).length;
    const hasCat = Boolean(p.categoryId && p.categoryId !== 'uncategorized');
    const hasSeo = Boolean(p.seoTitle && p.seoDescription);
    const qualityScore = clampScore(
      (hasMainImg ? 25 : 0) +
        Math.min(15, galleryLen * 4) +
        (hasShort ? 15 : 0) +
        (hasLong ? 18 : 0) +
        Math.min(12, specCount * 3) +
        (hasCat ? 8 : 0) +
        (hasSeo ? 7 : 0)
    );

    // 2. Revenue Score
    const revenueScore = clampScore(
      (realizedRevenue > 0 ? 45 + Math.min(40, (realizedRevenue / maxProductRev) * 40) : 0) +
        (effPrice > 0 ? 18 : 0) +
        (p.bestSeller ? 16 : 0) +
        (p.stockQuantity > 0 ? 12 : 0) +
        (effPrice >= 100 ? 9 : effPrice >= 25 ? 5 : 0)
    );

    // 3. Conversion Score
    const viewToCartRatio = views > 0 ? Math.min(1, (addToCarts + unitsSold) / views) : 0;
    const conversionScore = clampScore(
      (effPrice > 0 ? 22 : 0) +
        (p.stockQuantity > 0 && p.stockStatus !== 'out_of_stock' ? 20 : 0) +
        (hasMainImg ? 18 : 0) +
        (hasLong ? 12 : 0) +
        Math.round(viewToCartRatio * 20) +
        (unitsSold > 0 ? Math.min(15, unitsSold * 5) : 0) +
        (p.salePrice && p.salePrice < p.price ? 5 : 0)
    );

    // 4. Profit Score (uses real recorded cost/margin when present; neutral 50 baseline if cost not yet entered)
    const profitScore = clampScore(
      marginPercent !== null
        ? marginPercent <= 0
          ? 8
          : Math.min(100, 20 + marginPercent * 1.45)
        : effPrice > 0
        ? 48
        : 10
    );

    // 5. Traffic Score
    const trafficScore = clampScore(
      Math.min(45, views * 6) +
        (p.featured || p.homepageFeatured ? 22 : 0) +
        (p.trending ? 18 : 0) +
        (hasSeo ? 15 : 0)
    );

    // 6. Engagement Score
    const engagementScore = clampScore(
      Math.min(30, addToCarts * 10) +
        Math.min(25, revCount * 6) +
        Math.round((p.averageRating || 0) * 6) +
        Math.min(15, galleryLen * 3)
    );

    // 7. Marketplace Importance Score (composite commercial director priority)
    const marketplaceImportanceScore = clampScore(
      revenueScore * 0.24 +
        conversionScore * 0.18 +
        profitScore * 0.18 +
        trafficScore * 0.12 +
        engagementScore * 0.1 +
        qualityScore * 0.18
    );

    const priorityTier: ProductRevenueScoreCard['priorityTier'] =
      marketplaceImportanceScore >= 75
        ? 'Tier 1 · Revenue Driver'
        : marketplaceImportanceScore >= 55
        ? 'Tier 2 · Growth Lever'
        : marketplaceImportanceScore >= 35
        ? 'Tier 3 · Optimization Target'
        : 'Tier 4 · Commercial Audit';

    let recommendedAction = 'Maintain active placement & monitor velocity';
    if (effPrice <= 0) {
      recommendedAction = 'Assign verified commercial price in Firestore (Admin approval required)';
    } else if (!hasMainImg) {
      recommendedAction = 'Recover Firebase Storage product imagery immediately';
    } else if (p.stockQuantity <= 0) {
      recommendedAction = 'Replenish stock or route shoppers to in-stock alternative SKUs';
    } else if (marginPercent !== null && marginPercent < 15) {
      recommendedAction = 'Review supplier cost or propose margin-safe price revision for approval';
    } else if (!hasLong || specCount < 2) {
      recommendedAction = 'Enrich structured long description & technical specifications';
    } else if (marketplaceImportanceScore >= 75) {
      recommendedAction = 'Promote on homepage featured slots, search boost & cross-sell bundles';
    } else if (p.stockQuantity >= 50 && unitsSold === 0) {
      recommendedAction = 'Include in Admin-approved inventory reduction campaign';
    }

    return {
      productId: p.productId,
      sku: p.sku,
      productName: p.productName,
      categoryId: p.categoryId,
      brandId: p.brandId,
      price: p.price,
      effectivePrice: effPrice,
      costPrice: rawCost,
      marginPercent,
      stockQuantity: p.stockQuantity,
      unitsSold,
      realizedRevenue,
      views,
      revenueScore,
      conversionScore,
      profitScore,
      trafficScore,
      engagementScore,
      qualityScore,
      marketplaceImportanceScore,
      priorityTier,
      recommendedAction,
    };
  });

  productScores.sort((a, b) => b.marketplaceImportanceScore - a.marketplaceImportanceScore);

  // --------------------------------------------------------------------------
  // AI SEARCH REVENUE ENGINE
  // --------------------------------------------------------------------------
  const searchInsights: SearchRevenueInsight[] = [];
  const rawSearches = Object.values(telemetry.searches);

  for (const s of rawSearches) {
    const matched = products.filter((p) => {
      const hay = `${p.productName} ${p.sku} ${p.shortDescription || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(s.normalizedQuery);
    });
    const currentResults = matched.length;
    const bucket: SearchRevenueInsight['bucket'] =
      currentResults === 0 || s.zeroResultCount > 0
        ? 'unserved'
        : s.count >= 2 && s.clickCount === 0
        ? 'failed'
        : currentResults <= 3
        ? 'low_result'
        : s.count >= 5
        ? 'high_demand'
        : 'trending';

    const recommendation =
      bucket === 'unserved'
        ? `Zero-result demand detected for "${s.query}". Map search synonyms to matching existing SKUs or evaluate supplier sourcing.`
        : bucket === 'failed'
        ? `Shoppers searched "${s.query}" without clicking. Verify hero image clarity, pricing competitiveness, and top-result relevance.`
        : bucket === 'low_result'
        ? `Only ${currentResults} SKU(s) match "${s.query}". Expand compatible product tags & add category assortment.`
        : `High commercial intent for "${s.query}". Pin top Revenue-Scored SKUs to result positions #1–#3.`;

    searchInsights.push({
      query: s.query,
      language: s.language,
      bucket,
      searches: s.count,
      resultCount: currentResults,
      clicks: s.clickCount,
      conversionPotentialScore: clampScore(
        Math.min(50, s.count * 12) +
          (bucket === 'unserved' ? 35 : bucket === 'failed' ? 28 : 20) +
          Math.min(15, currentResults * 3)
      ),
      recommendation,
      suggestedCategoryName: matched[0]
        ? categoryMap.get(matched[0].categoryId)?.categoryName
        : undefined,
      matchingProductIds: matched.slice(0, 6).map((m) => m.productId),
    });
  }

  // Also infer catalog-grounded search demand intelligence from top categories & brands when live search history is sparse
  if (searchInsights.length < 6) {
    const topCats = categories.slice(0, 6);
    for (const cat of topCats) {
      const catProds = products.filter(
        (p) => p.categoryId === cat.categoryId || p.categoryPath?.includes(cat.categoryId)
      );
      if (searchInsights.some((x) => x.query.toLowerCase() === cat.categoryName.toLowerCase())) {
        continue;
      }
      const bucket: SearchRevenueInsight['bucket'] =
        catProds.length === 0 ? 'unserved' : catProds.length <= 3 ? 'low_result' : 'high_demand';
      searchInsights.push({
        query: cat.categoryName,
        language: 'en',
        bucket,
        searches: Math.max(1, catProds.reduce((s, p) => s + (productUnitsMap.get(p.productId) || 0), 0)),
        resultCount: catProds.length,
        clicks: catProds.reduce((s, p) => s + (telemetry.products[p.productId]?.views || 0), 0),
        conversionPotentialScore: clampScore(
          bucket === 'unserved' ? 78 : bucket === 'low_result' ? 70 : 64
        ),
        recommendation:
          bucket === 'unserved'
            ? `Category "${cat.categoryName}" has 0 linked active products. Map existing Firestore SKUs or source supplier inventory.`
            : bucket === 'low_result'
            ? `Category "${cat.categoryName}" has thin assortment (${catProds.length} SKU). Add related tags and accessories.`
            : `Ensure highest Marketplace Importance SKUs rank first for "${cat.categoryName}".`,
        suggestedCategoryName: cat.categoryName,
        matchingProductIds: catProds.slice(0, 5).map((p) => p.productId),
      });
    }
  }

  searchInsights.sort((a, b) => b.conversionPotentialScore - a.conversionPotentialScore);

  // --------------------------------------------------------------------------
  // AI REVENUE RECOVERY ENGINE (7 LEAKAGE MONITORS)
  // --------------------------------------------------------------------------
  const avgAov = validOrderCount > 0 ? totalGmvEur / validOrderCount : 120;
  const recoveryOpportunities: RevenueRecoveryOpportunity[] = [];

  // 1. Abandoned Carts
  const abandonedValue = telemetry.abandonedCarts.reduce((s, c) => s + c.valueEur, 0);
  recoveryOpportunities.push({
    id: 'rec_abandoned_carts',
    leakageType: 'abandoned_carts',
    title: 'Abandoned Carts Recovery',
    severity: abandonedValue > 500 ? 'critical' : abandonedValue > 0 ? 'high' : 'medium',
    affectedCount: telemetry.abandonedCarts.length,
    estimatedRevenueAtRiskEur: Number(abandonedValue.toFixed(2)),
    rootCause:
      telemetry.abandonedCarts.length > 0
        ? `${telemetry.abandonedCarts.length} active/unconverted cart session(s) totaling €${abandonedValue.toFixed(2)}.`
        : 'Monitoring active shopper carts continuously for checkout drop-off triggers.',
    actionPlan: [
      'Surface transparent shipping & delivery timeline inside Cart Drawer before checkout',
      'Trigger cart-value free-shipping threshold nudge & B2B quote save option',
      'Prepare Admin-approved cart recovery voucher for high-value carts > €250',
    ],
    affectedProductIds: [],
    canAutoFixMetadata: false,
  });

  // 2. Failed Checkouts
  const failedCheckoutCount = telemetry.checkoutFailures.length + pendingUnpaidOrders;
  const failedCheckoutValue =
    telemetry.checkoutFailures.reduce((s, c) => s + c.valueEur, 0) + pendingUnpaidValueEur;
  recoveryOpportunities.push({
    id: 'rec_failed_checkouts',
    leakageType: 'failed_checkouts',
    title: 'Failed & Unpaid Checkout Recovery',
    severity: failedCheckoutCount > 0 ? 'critical' : 'medium',
    affectedCount: failedCheckoutCount,
    estimatedRevenueAtRiskEur: Number(failedCheckoutValue.toFixed(2)),
    rootCause:
      failedCheckoutCount > 0
        ? `${telemetry.checkoutFailures.length} checkout failure event(s) and ${pendingUnpaidOrders} pending/failed payment order(s).`
        : 'Zero failed checkouts detected in current window.',
    actionPlan: [
      'Offer instant Proforma Invoice / B2B Bank Transfer fallback on payment friction',
      'Preserve customer cart & shipping details across retries without form reset',
      'Alert Operations Admin to follow up on pending high-value orders',
    ],
    affectedProductIds: [],
    canAutoFixMetadata: false,
  });

  // 3. Product Page Exits (unpriced, missing images, or high view-to-exit products)
  const exitLeakProducts = products.filter((p) => {
    const pt = telemetry.products[p.productId];
    const highExit = pt && pt.views >= 2 && pt.addToCarts === 0;
    const blocker = getEffectivePrice(p) <= 0 || !p.mainImage || (p.longDescription || '').trim().length < 120;
    return highExit || blocker;
  });
  const exitRiskEur = Number(
    exitLeakProducts
      .slice(0, 120)
      .reduce((s, p) => s + Math.max(getEffectivePrice(p), avgAov * 0.4) * 0.35, 0)
      .toFixed(2)
  );
  recoveryOpportunities.push({
    id: 'rec_product_exits',
    leakageType: 'product_page_exits',
    title: 'Product Page Exits & Conversion Blockers',
    severity: exitLeakProducts.length > 20 ? 'critical' : exitLeakProducts.length > 0 ? 'high' : 'medium',
    affectedCount: exitLeakProducts.length,
    estimatedRevenueAtRiskEur: exitRiskEur,
    rootCause: `${exitLeakProducts.length} product(s) have missing imagery, missing price, sparse long descriptions, or view exits without add-to-cart.`,
    actionPlan: [
      'Run Firebase Storage Image Recovery to attach missing product hero & gallery images',
      'Enrich mandatory structured short/long descriptions & specification tables',
      'Attach in-stock Alternative & Accessory products to retain exiting buyers',
    ],
    affectedProductIds: exitLeakProducts.slice(0, 50).map((p) => p.productId),
    canAutoFixMetadata: true,
  });

  // 4. Search Exits & Unserved Searches
  const unservedOrFailedSearches = searchInsights.filter(
    (s) => s.bucket === 'unserved' || s.bucket === 'failed'
  );
  const searchRiskEur = Number(
    unservedOrFailedSearches
      .reduce((s, item) => s + Math.max(1, item.searches) * avgAov * 0.18, 0)
      .toFixed(2)
  );
  recoveryOpportunities.push({
    id: 'rec_search_exits',
    leakageType: 'search_exits',
    title: 'Search Exits & Zero-Result Queries',
    severity: unservedOrFailedSearches.length > 3 ? 'high' : 'medium',
    affectedCount: unservedOrFailedSearches.length,
    estimatedRevenueAtRiskEur: searchRiskEur,
    rootCause: `${unservedOrFailedSearches.length} search term(s) returned zero results or generated shopper exits without clicks.`,
    actionPlan: [
      'Add multilingual search keywords & synonyms to matching Firestore products',
      'Route zero-result queries to closest commercial department & top-converting alternatives',
      'Queue unserved demand terms into Marketplace Expansion sourcing radar',
    ],
    affectedProductIds: [],
    canAutoFixMetadata: false,
  });

  // 5. Category Drop-Offs
  const weakCategories = categories.filter((c) => {
    const catProds = products.filter(
      (p) => p.categoryId === c.categoryId || p.categoryPath?.includes(c.categoryId)
    );
    const catTel = telemetry.categories[c.categoryId];
    return (
      catProds.length === 0 ||
      (catTel && catTel.views >= 3 && catTel.productClicks === 0) ||
      (catProds.length > 0 && catProds.filter((p) => !p.mainImage).length / catProds.length > 0.35)
    );
  });
  recoveryOpportunities.push({
    id: 'rec_category_dropoffs',
    leakageType: 'category_drop_offs',
    title: 'Category Drop-Offs & Merchandising Gaps',
    severity: weakCategories.length > 5 ? 'high' : 'medium',
    affectedCount: weakCategories.length,
    estimatedRevenueAtRiskEur: Number((weakCategories.length * avgAov * 0.8).toFixed(2)),
    rootCause: `${weakCategories.length} category page(s) have empty assortment, high missing-image ratios, or visitor drop-offs.`,
    actionPlan: [
      'Sort category grids automatically by Marketplace Importance Score so best SKUs appear above the fold',
      'Assign category banner imagery and recover missing product thumbnails',
      'Re-classify uncategorized Firestore products into their matching L1–L4 categories',
    ],
    affectedProductIds: [],
    canAutoFixMetadata: false,
  });

  // 6. Stock Losses (Out of stock products)
  const outOfStockList = products.filter(
    (p) => p.stockStatus === 'out_of_stock' || p.stockQuantity <= 0
  );
  const stockLossEur = Number(
    outOfStockList
      .reduce((s, p) => {
        const eff = getEffectivePrice(p) || avgAov * 0.5;
        const demandMult = (productUnitsMap.get(p.productId) || 0) + (p.featured || p.bestSeller ? 2 : 0.5);
        return s + eff * demandMult;
      }, 0)
      .toFixed(2)
  );
  recoveryOpportunities.push({
    id: 'rec_stock_losses',
    leakageType: 'stock_losses',
    title: 'Stockout Revenue Losses',
    severity: outOfStockList.length > 10 ? 'critical' : outOfStockList.length > 0 ? 'high' : 'medium',
    affectedCount: outOfStockList.length,
    estimatedRevenueAtRiskEur: stockLossEur,
    rootCause: `${outOfStockList.length} active SKU(s) are currently out of stock, blocking immediate conversion.`,
    actionPlan: [
      'Display autonomous In-Stock Alternative Products prominently on out-of-stock PDPs',
      'Enable Back-in-Stock alerts and B2B restock quotation requests',
      'Generate Supplier Purchase Order replenishment drafts for high-importance SKUs',
    ],
    affectedProductIds: outOfStockList.slice(0, 50).map((p) => p.productId),
    canAutoFixMetadata: true,
  });

  // 7. Traffic Losses (SEO & translation gaps)
  const seoGapProducts = products.filter(
    (p) => !p.seoTitle || !p.seoDescription || p.categoryId === 'uncategorized'
  );
  recoveryOpportunities.push({
    id: 'rec_traffic_losses',
    leakageType: 'traffic_losses',
    title: 'Organic Traffic & SEO Leakage',
    severity: seoGapProducts.length > 30 ? 'high' : 'medium',
    affectedCount: seoGapProducts.length,
    estimatedRevenueAtRiskEur: Number((Math.min(200, seoGapProducts.length) * 18).toFixed(2)),
    rootCause: `${seoGapProducts.length} product(s) lack optimized SEO titles, meta descriptions, or clean category hierarchy.`,
    actionPlan: [
      'Auto-populate factual SEO titles & descriptions from verified Firestore attributes',
      'Sync clean Merchant Center XML feeds across all 11 regional storefronts',
      'Eliminate uncategorized listings to strengthen internal category link equity',
    ],
    affectedProductIds: seoGapProducts.slice(0, 50).map((p) => p.productId),
    canAutoFixMetadata: true,
  });

  recoveryOpportunities.sort((a, b) => b.estimatedRevenueAtRiskEur - a.estimatedRevenueAtRiskEur);

  // --------------------------------------------------------------------------
  // AI CATEGORY PROFIT ENGINE
  // --------------------------------------------------------------------------
  const categoryRankingsRaw: Omit<CategoryProfitRanking, 'rank'>[] = categories.map((cat) => {
    const catProds = products.filter(
      (p) =>
        p.categoryId === cat.categoryId ||
        p.subcategoryId === cat.categoryId ||
        p.categoryPath?.includes(cat.categoryId)
    );
    const activeInStockCount = catProds.filter(
      (p) => p.status === 'active' && p.stockQuantity > 0 && p.stockStatus !== 'out_of_stock'
    ).length;
    const stockoutRatio =
      catProds.length > 0 ? Number(((catProds.length - activeInStockCount) / catProds.length).toFixed(2)) : 0;

    let catRev = 0;
    let catUnits = 0;
    let marginSum = 0;
    let marginCount = 0;
    let viewsSum = 0;
    let newArrivalsCount = 0;
    let seasonalCount = 0;
    let overstockCount = 0;

    for (const p of catProds) {
      catRev += productRevenueMap.get(p.productId) || 0;
      catUnits += productUnitsMap.get(p.productId) || 0;
      viewsSum += telemetry.products[p.productId]?.views || 0;
      if (p.newArrival || p.trending) newArrivalsCount++;
      if (p.seasonal) seasonalCount++;
      if (p.stockQuantity >= 50) overstockCount++;
      const eff = getEffectivePrice(p);
      const cost =
        typeof p.costPrice === 'number' && p.costPrice > 0
          ? p.costPrice
          : typeof p.supplierCost === 'number' && p.supplierCost > 0
          ? p.supplierCost
          : null;
      if (cost !== null && eff > 0) {
        marginSum += ((eff - cost) / eff) * 100;
        marginCount++;
      }
    }

    const avgMarginPercent = marginCount > 0 ? Number((marginSum / marginCount).toFixed(1)) : null;
    const catViews = viewsSum + (telemetry.categories[cat.categoryId]?.views || 0);
    const conversionRateEstimate =
      catViews > 0 ? Number(Math.min(25, (catUnits / catViews) * 100).toFixed(1)) : catUnits > 0 ? 3.2 : 0;

    const demandScore = clampScore(
      Math.min(45, catUnits * 8) +
        Math.min(30, catViews * 3) +
        Math.min(25, catProds.length * 2)
    );
    const growthScore = clampScore(
      Math.min(40, newArrivalsCount * 10) +
        (catRev > 0 ? 30 : 0) +
        (catProds.length >= 5 ? 20 : catProds.length * 4)
    );
    const inventoryRiskScore = clampScore(
      Math.round(stockoutRatio * 65) +
        (catProds.length > 0 ? Math.round((overstockCount / catProds.length) * 35) : 0)
    );
    const seasonalitySignal: CategoryProfitRanking['seasonalitySignal'] =
      seasonalCount >= 2 ? 'Seasonal Window' : catUnits > 0 || newArrivalsCount >= 2 ? 'Peak / Active' : 'Steady Year-Round';

    const marginScore = avgMarginPercent !== null ? clampScore(avgMarginPercent * 1.8) : 50;
    const profitPriorityScore = clampScore(
      demandScore * 0.3 +
        marginScore * 0.28 +
        growthScore * 0.22 +
        (100 - inventoryRiskScore) * 0.2
    );

    const strategicDirective: CategoryProfitRanking['strategicDirective'] =
      stockoutRatio >= 0.35 && catProds.length > 0
        ? 'Replenish Stock'
        : catProds.length < 3
        ? 'Expand Assortment'
        : avgMarginPercent !== null && avgMarginPercent < 18
        ? 'Optimize Margin'
        : overstockCount >= Math.max(3, catProds.length * 0.4) && catUnits === 0
        ? 'Clear Excess'
        : 'Scale Traffic';

    return {
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      productCount: catProds.length,
      activeInStockCount,
      stockoutRatio,
      realizedRevenueEur: Number(catRev.toFixed(2)),
      unitsSold: catUnits,
      avgMarginPercent,
      demandScore,
      conversionRateEstimate,
      growthScore,
      inventoryRiskScore,
      seasonalitySignal,
      profitPriorityScore,
      strategicDirective,
    };
  });

  const categoryRankings: CategoryProfitRanking[] = categoryRankingsRaw
    .sort((a, b) => b.profitPriorityScore - a.profitPriorityScore)
    .map((row, idx) => ({ ...row, rank: idx + 1 }));

  // --------------------------------------------------------------------------
  // AI PRODUCT DISCOVERY ENGINE (TOP PRIORITY COMMERCIAL GRAPH PLANS)
  // --------------------------------------------------------------------------
  const topProductsForDiscovery = productScores
    .slice(0, 60)
    .map((sc) => productMap.get(sc.productId))
    .filter((p): p is Product => Boolean(p));
  const discoveryPlans = topProductsForDiscovery.map((p) =>
    buildAutonomousDiscoveryForProduct(p, products, orderCoOccurrence)
  );

  // --------------------------------------------------------------------------
  // AI CUSTOMER VALUE MODELLING (CLV & SEGMENTATION)
  // --------------------------------------------------------------------------
  const nowMs = Date.now();
  const customerModels: CustomerValueModel[] = [];

  for (const [custKey, custOrders] of customerOrdersMap.entries()) {
    const sortedOrders = [...custOrders].sort((a, b) => {
      const aMs = a.createdAt?.toMillis?.() || 0;
      const bMs = b.createdAt?.toMillis?.() || 0;
      return bMs - aMs;
    });
    const latest = sortedOrders[0];
    const earliest = sortedOrders[sortedOrders.length - 1];
    const ltv = Number(
      custOrders
        .reduce((s, o) => s + Number(o.grandTotal ?? (o as unknown as Record<string, unknown>).total ?? 0), 0)
        .toFixed(2)
    );
    const aov = Number((ltv / Math.max(1, custOrders.length)).toFixed(2));

    const latestMs = latest?.createdAt?.toMillis?.() || nowMs;
    const earliestMs = earliest?.createdAt?.toMillis?.() || latestMs;
    const daysSinceLastOrder = Math.max(0, Math.round((nowMs - latestMs) / 86_400_000));
    const tenureDays = Math.max(30, Math.round((nowMs - earliestMs) / 86_400_000));
    const purchaseFrequencyPerYear = Number(
      Math.min(36, (custOrders.length / tenureDays) * 365).toFixed(2)
    );

    const recencyFactor = Math.max(0.15, Math.exp(-daysSinceLastOrder / 120));
    const freqBoost = Math.min(0.35, (custOrders.length - 1) * 0.12);
    const retentionProbability = clampScore((recencyFactor * 0.65 + freqBoost + 0.15) * 100);
    const expectedFutureValue12mEur = Number(
      (aov * Math.max(1, purchaseFrequencyPerYear) * (retentionProbability / 100)).toFixed(2)
    );

    const engagementScore = clampScore(
      Math.min(50, custOrders.length * 16) + Math.round(recencyFactor * 50)
    );
    const loyaltyScore = clampScore(
      Math.min(45, custOrders.length * 15) +
        Math.min(30, (ltv / Math.max(250, avgAov * 2)) * 20) +
        Math.round(retentionProbability * 0.25)
    );

    const segment: CustomerValueModel['segment'] =
      ltv >= Math.max(1000, avgAov * 4) && daysSinceLastOrder <= 90
        ? 'VIP Champions'
        : ltv >= Math.max(600, avgAov * 2.5) && daysSinceLastOrder > 90
        ? 'At-Risk High Value'
        : aov >= Math.max(350, avgAov * 1.8)
        ? 'High-Potential B2B'
        : custOrders.length >= 2 && daysSinceLastOrder <= 120
        ? 'Loyal Repeat'
        : daysSinceLastOrder > 150
        ? 'Dormant Win-Back'
        : 'New Customer';

    const recommendedCommercialPlay =
      segment === 'VIP Champions'
        ? 'Offer priority fulfillment, B2B volume quotations & early access to new arrivals'
        : segment === 'At-Risk High Value'
        ? 'Trigger personalized replenishment reminder & Admin-approved retention incentive'
        : segment === 'High-Potential B2B'
        ? 'Invite to Trade/Wholesale Account tier with multi-unit bundle pricing'
        : segment === 'Loyal Repeat'
        ? 'Recommend complementary accessories & consumables from prior orders'
        : segment === 'Dormant Win-Back'
        ? 'Send localized catalog update highlighting new products in previous category'
        : 'Drive second purchase within 30 days via cross-sell & accessory discovery';

    const latestRaw = (latest || {}) as unknown as Record<string, unknown>;
    const latestName =
      (typeof latestRaw.customerName === 'string' && latestRaw.customerName) ||
      (latest?.shippingAddress?.city ? `${custKey} (${latest.shippingAddress.city})` : '');
    const latestEmail =
      typeof latestRaw.customerEmail === 'string' ? latestRaw.customerEmail : '';

    customerModels.push({
      customerId: latest?.customerId || custKey,
      customerLabel: latestName || latestEmail || custKey,
      email: latestEmail,
      orderCount: custOrders.length,
      lifetimeValueEur: ltv,
      averageOrderValueEur: aov,
      purchaseFrequencyPerYear,
      expectedFutureValue12mEur,
      engagementScore,
      loyaltyScore,
      retentionProbability,
      daysSinceLastOrder,
      segment,
      recommendedCommercialPlay,
    });
  }

  customerModels.sort((a, b) => b.lifetimeValueEur - a.lifetimeValueEur);

  const segmentOrder: CustomerValueModel['segment'][] = [
    'VIP Champions',
    'High-Potential B2B',
    'Loyal Repeat',
    'At-Risk High Value',
    'New Customer',
    'Dormant Win-Back',
  ];
  const segmentSummary = segmentOrder.map((segment) => {
    const members = customerModels.filter((c) => c.segment === segment);
    return {
      segment,
      count: members.length,
      totalClvEur: Number(members.reduce((s, m) => s + m.lifetimeValueEur, 0).toFixed(2)),
      expectedFutureValueEur: Number(
        members.reduce((s, m) => s + m.expectedFutureValue12mEur, 0).toFixed(2)
      ),
    };
  });

  // --------------------------------------------------------------------------
  // AI PROMOTIONAL INTELLIGENCE (APPROVAL-GATED ONLY — NEVER AUTO-CHANGES PRICE)
  // --------------------------------------------------------------------------
  const promotionalRecommendations: PromotionalRecommendation[] = [];

  // 1. Inventory Reduction Campaign (overstocked slow movers)
  const overstockSlow = products.filter(
    (p) => p.stockQuantity >= 40 && getEffectivePrice(p) > 0 && (productUnitsMap.get(p.productId) || 0) === 0
  );
  if (overstockSlow.length > 0) {
    promotionalRecommendations.push({
      id: 'promo_inv_reduction',
      campaignType: 'inventory_reduction',
      title: 'Overstock Capital Release Campaign',
      targetLabel: `${overstockSlow.length} high-stock slow-moving SKU(s)`,
      affectedSkuCount: overstockSlow.length,
      sampleProductIds: overstockSlow.slice(0, 10).map((p) => p.productId),
      suggestedDiscountPercent: 12,
      estimatedIncrementalRevenueEur: Number(
        overstockSlow.slice(0, 40).reduce((s, p) => s + getEffectivePrice(p) * 3 * 0.88, 0).toFixed(2)
      ),
      marginSafetyNote: 'Margin floor enforced — Administrator approval required before creating coupon or salePrice.',
      requiresAdminApproval: true,
      suggestedCouponCode: 'STOCK12',
      rationale: 'Frees warehouse holding capital on SKUs with >= 40 units in stock and zero recent order velocity.',
    });
  }

  // 2. Top Category Campaign
  const topCat = categoryRankings.find((c) => c.productCount >= 3);
  if (topCat) {
    const catSkus = products.filter(
      (p) => p.categoryId === topCat.categoryId && p.stockQuantity > 0 && getEffectivePrice(p) > 0
    );
    promotionalRecommendations.push({
      id: `promo_cat_${topCat.categoryId}`,
      campaignType: 'category_campaign',
      title: `Category Growth Spotlight: ${topCat.categoryName}`,
      targetLabel: topCat.categoryName,
      affectedSkuCount: catSkus.length,
      sampleProductIds: catSkus.slice(0, 10).map((p) => p.productId),
      suggestedDiscountPercent: 8,
      estimatedIncrementalRevenueEur: Number(
        Math.max(450, catSkus.slice(0, 20).reduce((s, p) => s + getEffectivePrice(p) * 1.5, 0)).toFixed(2)
      ),
      marginSafetyNote:
        topCat.avgMarginPercent !== null
          ? `Category avg margin ${topCat.avgMarginPercent}% safely absorbs 8% bundle/tier promotion.`
          : 'Verify SKU costPrice before approving category markdown.',
      requiresAdminApproval: true,
      suggestedCouponCode: `${topCat.categoryName.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'CAT'}8`,
      rationale: `Ranked #${topCat.rank} in Category Profit Engine (Priority Score ${topCat.profitPriorityScore}/100).`,
    });
  }

  // 3. Brand Campaign
  const brandCounts = new Map<string, Product[]>();
  for (const p of products) {
    if (p.brandId && p.stockQuantity > 0 && getEffectivePrice(p) > 0) {
      brandCounts.set(p.brandId, [...(brandCounts.get(p.brandId) || []), p]);
    }
  }
  const topBrandEntry = Array.from(brandCounts.entries()).sort((a, b) => b[1].length - a[1].length)[0];
  if (topBrandEntry) {
    const bName = brandMap.get(topBrandEntry[0])?.brandName || topBrandEntry[0];
    promotionalRecommendations.push({
      id: `promo_brand_${topBrandEntry[0]}`,
      campaignType: 'brand_campaign',
      title: `Official Brand Showcase: ${bName}`,
      targetLabel: bName,
      affectedSkuCount: topBrandEntry[1].length,
      sampleProductIds: topBrandEntry[1].slice(0, 10).map((p) => p.productId),
      suggestedDiscountPercent: 7,
      estimatedIncrementalRevenueEur: Number(
        topBrandEntry[1].slice(0, 15).reduce((s, p) => s + getEffectivePrice(p) * 1.4, 0).toFixed(2)
      ),
      marginSafetyNote: 'Recommended as a minimum-spend tiered voucher (no direct catalog price drop).',
      requiresAdminApproval: true,
      suggestedCouponCode: `${bName.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'BRAND'}7`,
      rationale: `Strongest in-stock brand catalog depth (${topBrandEntry[1].length} SKUs) ready for brand landing campaign.`,
    });
  }

  // 4. High Demand Opportunity
  const highMarginWinners = productScores
    .filter((s) => s.marketplaceImportanceScore >= 65 && s.stockQuantity > 0 && s.effectivePrice > 0)
    .slice(0, 12);
  if (highMarginWinners.length > 0) {
    promotionalRecommendations.push({
      id: 'promo_high_demand',
      campaignType: 'high_demand_opportunity',
      title: 'High-Demand Bundle & Multi-Buy Accelerator',
      targetLabel: `Top ${highMarginWinners.length} Revenue Driver SKUs`,
      affectedSkuCount: highMarginWinners.length,
      sampleProductIds: highMarginWinners.map((w) => w.productId),
      suggestedDiscountPercent: 5,
      estimatedIncrementalRevenueEur: Number(
        highMarginWinners.reduce((s, w) => s + w.effectivePrice * 2.5, 0).toFixed(2)
      ),
      marginSafetyNote: '5% volume bundle incentive lifts AOV without eroding hero unit margins.',
      requiresAdminApproval: true,
      suggestedCouponCode: 'BUNDLE5',
      rationale: 'Top-scored products with healthy stock and high conversion readiness are ideal for 2+ unit bundle offers.',
    });
  }

  // 5. Seasonal / Clearance Event
  const clearanceCandidates = products.filter((p) => p.clearance || p.seasonal);
  promotionalRecommendations.push({
    id: 'promo_seasonal_clearance',
    campaignType: clearanceCandidates.some((p) => p.clearance) ? 'clearance_event' : 'seasonal_sale',
    title: clearanceCandidates.some((p) => p.clearance)
      ? 'Scheduled Clearance Event'
      : 'Seasonal Commercial Equipment Campaign',
    targetLabel:
      clearanceCandidates.length > 0
        ? `${clearanceCandidates.length} flagged seasonal/clearance SKU(s)`
        : 'In-stock seasonal & outdoor catalog',
    affectedSkuCount: clearanceCandidates.length || Math.min(25, pricedProductsCount),
    sampleProductIds: (clearanceCandidates.length > 0 ? clearanceCandidates : products)
      .slice(0, 10)
      .map((p) => p.productId),
    suggestedDiscountPercent: 10,
    estimatedIncrementalRevenueEur: Number(
      Math.max(600, (clearanceCandidates.length || 12) * avgAov * 0.45).toFixed(2)
    ),
    marginSafetyNote: 'Admin approval required before activating promotional banner or voucher.',
    requiresAdminApproval: true,
    suggestedCouponCode: 'SEASON10',
    rationale: 'Captures peak seasonal commercial demand with time-boxed promotional urgency.',
  });

  // --------------------------------------------------------------------------
  // AI MARKETPLACE EXPANSION ENGINE
  // --------------------------------------------------------------------------
  const expansionOpportunities: MarketplaceExpansionOpportunity[] = [];

  // 1. Emerging Product Types from Unserved Searches
  const unservedQueries = searchInsights.filter((s) => s.bucket === 'unserved').slice(0, 4);
  if (unservedQueries.length > 0) {
    expansionOpportunities.push({
      id: 'exp_emerging_search',
      pillar: 'emerging_product_type',
      title: `Unserved Demand: ${unservedQueries.map((u) => `"${u.query}"`).join(', ')}`,
      opportunityScore: 92,
      evidence: `${unservedQueries.length} searched term(s) have 0 matching active products in Firestore.`,
      recommendedAction: 'Source real supplier catalogs for these terms or enrich synonyms on existing compatible SKUs.',
      impactArea: 'Search Conversion & Assortment Growth',
    });
  }

  // 2. Empty / Thin Categories -> New Category Activation
  const sparseCategories = categoryRankings.filter((c) => c.productCount < 3).slice(0, 6);
  if (sparseCategories.length > 0) {
    expansionOpportunities.push({
      id: 'exp_new_categories',
      pillar: 'new_category',
      title: `Under-Populated Category Expansion (${sparseCategories.length} Categories)`,
      opportunityScore: 86,
      evidence: `Categories with < 3 active SKUs: ${sparseCategories.slice(0, 4).map((c) => c.categoryName).join(', ')}.`,
      recommendedAction: 'Onboard verified supplier SKUs or re-map miscategorized products into these high-intent categories.',
      impactArea: 'Category Depth & Organic SEO',
    });
  }

  // 3. Supplier Diversification Opportunity
  const unmappedSupplierProducts = products.filter((p) => !p.supplierId).length;
  expansionOpportunities.push({
    id: 'exp_supplier_ops',
    pillar: 'supplier_opportunity',
    title:
      suppliers.length < 3
        ? 'Expand Verified Supplier Network'
        : `Map Supplier Attribution on ${unmappedSupplierProducts} SKU(s)`,
    opportunityScore: suppliers.length < 3 ? 84 : unmappedSupplierProducts > 0 ? 78 : 65,
    evidence: `${suppliers.length} active supplier(s) registered in Firestore; ${unmappedSupplierProducts} product(s) lack a linked supplierId.`,
    recommendedAction:
      'Link verified suppliers and costPrice records to enable accurate profit scoring and automated replenishment drafts.',
    impactArea: 'Supply Chain Resilience & Gross Margin',
  });

  // 4. Brand Expansion Opportunity
  const unbrandedCount = products.filter((p) => !p.brandId).length;
  expansionOpportunities.push({
    id: 'exp_brand_ops',
    pillar: 'brand_opportunity',
    title:
      unbrandedCount > 0
        ? `Brand Authority Mapping (${unbrandedCount} Unassigned SKUs)`
        : 'Expand High-Margin Official Brand Storefronts',
    opportunityScore: unbrandedCount > 10 ? 82 : 72,
    evidence: `${brands.length} active brand(s); ${unbrandedCount} product(s) without structured brandId linkage.`,
    recommendedAction: 'Map manufacturer brands already mentioned in product titles/descriptions to boost brand filter & SEO traffic.',
    impactArea: 'Brand Discovery & Customer Trust',
  });

  // 5. Multilingual 11-Market Expansion Opportunity
  const languageCommercialStats: LanguageCommercialStat[] = ALL_LANGUAGE_CODES.map((code) => {
    const langProds = products.filter(
      (p) =>
        (p.language || p.languageCode || 'en').toLowerCase().slice(0, 2) === code ||
        Boolean(p.translations?.[code]?.productName)
    ).length;
    const revEntry = languageRevenueMap.get(code) || { orders: 0, revenue: 0 };
    const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === code);
    return {
      language: code,
      label: langMeta?.nativeLabel || code.toUpperCase(),
      productCount: langProds,
      ordersCount: revEntry.orders,
      revenueEur: Number(revEntry.revenue.toFixed(2)),
      sessions: telemetry.languageSessions[code] || 0,
      coveragePercent: products.length > 0 ? Math.round((langProds / products.length) * 100) : 0,
    };
  });

  const lowCoverageLangs = languageCommercialStats
    .filter((l) => l.coveragePercent < 50)
    .sort((a, b) => a.coveragePercent - b.coveragePercent);

  if (lowCoverageLangs.length > 0) {
    expansionOpportunities.push({
      id: 'exp_multilingual_markets',
      pillar: 'marketplace_expansion',
      title: `Cross-Border Storefront Expansion (${lowCoverageLangs.length} European Markets)`,
      opportunityScore: 89,
      evidence: `Storefronts with < 50% catalog coverage: ${lowCoverageLangs
        .slice(0, 5)
        .map((l) => `${l.language.toUpperCase()} (${l.coveragePercent}%)`)
        .join(', ')}.`,
      recommendedAction:
        'Localize top Tier-1 Revenue Driver SKUs first across DE, ES, FR, IT, NL, PT, PL, SV, NO, RO storefronts.',
      impactArea: 'International Marketplace GMV',
    });
  }

  // 6. Growth Opportunity: B2B Bundle & Cross-Sell Activation
  const unlinkedDiscoveryCount = discoveryPlans.filter((d) => d.newLinksCount > 0).length;
  if (unlinkedDiscoveryCount > 0) {
    expansionOpportunities.push({
      id: 'exp_discovery_growth',
      pillar: 'growth_opportunity',
      title: `Autonomous Cross-Sell & Upsell Graph Activation (${unlinkedDiscoveryCount} SKUs)`,
      opportunityScore: 88,
      evidence: `${unlinkedDiscoveryCount} high-priority product(s) have newly discovered Related, Upsell, Accessory, and FBT links ready to commit.`,
      recommendedAction:
        'Apply computed discovery graphs in one click to Firestore to lift Average Order Value immediately.',
      impactArea: 'Average Order Value (AOV)',
    });
  }

  expansionOpportunities.sort((a, b) => b.opportunityScore - a.opportunityScore);

  // --------------------------------------------------------------------------
  // 14 CONTINUOUS AI REVENUE COMMAND CENTRE MONITORS
  // --------------------------------------------------------------------------
  const totalSessions = Object.values(telemetry.trafficSources).reduce((s, t) => s + t.sessions, 0);
  const totalProductViews = Object.values(telemetry.products).reduce((s, p) => s + p.views, 0);
  const repeatCustomersCount = customerModels.filter((c) => c.orderCount >= 2).length;
  const repeatPurchaseRatePercent =
    customerModels.length > 0
      ? Number(((repeatCustomersCount / customerModels.length) * 100).toFixed(1))
      : 0;
  const averageGrossMarginPercent =
    knownMarginCount > 0 ? Number((sumKnownMargins / knownMarginCount).toFixed(1)) : null;
  const estimatedConversionRatePercent =
    totalSessions > 0
      ? Number(Math.min(18, (validOrderCount / totalSessions) * 100).toFixed(2))
      : validOrderCount > 0
      ? 2.4
      : 0;
  const totalRevenueAtRiskEur = Number(
    recoveryOpportunities.reduce((s, r) => s + r.estimatedRevenueAtRiskEur, 0).toFixed(2)
  );
  const estimatedRecoverableRevenueEur = Number((totalRevenueAtRiskEur * 0.42).toFixed(2));

  const monitors: CommandMonitorMetric[] = [
    {
      id: 'products',
      label: 'Products',
      primaryValue: `${products.length}`,
      secondaryValue: `${pricedProductsCount} priced · ${productScores.filter((s) => s.marketplaceImportanceScore >= 75).length} Tier-1`,
      health: pricedProductsCount >= products.length * 0.85 ? 'healthy' : 'attention',
      directive: 'Auto-prioritizing highest Marketplace Importance SKUs',
    },
    {
      id: 'categories',
      label: 'Categories',
      primaryValue: `${categories.length}`,
      secondaryValue: `${categoryRankings.filter((c) => c.productCount > 0).length} populated`,
      health: sparseCategories.length <= 3 ? 'healthy' : 'attention',
      directive: 'Ranked continuously by Category Profit Engine',
    },
    {
      id: 'brands',
      label: 'Brands',
      primaryValue: `${brands.length}`,
      secondaryValue: `${unbrandedCount} SKUs unmapped`,
      health: unbrandedCount === 0 ? 'healthy' : 'attention',
      directive: 'Tracking brand share & storefront readiness',
    },
    {
      id: 'searches',
      label: 'Searches',
      primaryValue: `${searchInsights.length} terms`,
      secondaryValue: `${unservedQueries.length} unserved queries`,
      health: unservedQueries.length === 0 ? 'healthy' : 'critical',
      directive: 'Routing high-demand queries to top-converting SKUs',
    },
    {
      id: 'visitors',
      label: 'Visitors & Intent',
      primaryValue: `${Math.max(totalSessions, totalProductViews)} signals`,
      secondaryValue: `${totalProductViews} PDP views tracked`,
      health: 'healthy',
      directive: 'Capturing real-time browse & exit signals',
    },
    {
      id: 'carts',
      label: 'Carts',
      primaryValue: `€${abandonedValue.toFixed(0)}`,
      secondaryValue: `${telemetry.abandonedCarts.length} active/abandoned`,
      health: abandonedValue > 500 ? 'critical' : abandonedValue > 0 ? 'attention' : 'healthy',
      directive: 'Monitoring cart abandonment recovery value',
    },
    {
      id: 'orders',
      label: 'Orders & GMV',
      primaryValue: `€${totalGmvEur.toFixed(0)}`,
      secondaryValue: `${validOrderCount} orders · €${avgAov.toFixed(0)} AOV`,
      health: validOrderCount > 0 ? 'healthy' : 'attention',
      directive: 'Driving AOV via autonomous bundles & upsells',
    },
    {
      id: 'returns',
      label: 'Returns & Cancels',
      primaryValue: `${returnedOrCancelledCount}`,
      secondaryValue: `€${returnedOrCancelledValueEur.toFixed(0)} leakage`,
      health: returnedOrCancelledCount === 0 ? 'healthy' : returnedOrCancelledCount > 3 ? 'critical' : 'attention',
      directive: 'Auditing refund drivers & product spec accuracy',
    },
    {
      id: 'languages',
      label: 'Languages (11)',
      primaryValue: `${languageCommercialStats.filter((l) => l.productCount > 0).length} / 11`,
      secondaryValue: `${lowCoverageLangs.length} expansion markets`,
      health: lowCoverageLangs.length <= 3 ? 'healthy' : 'attention',
      directive: 'Prioritizing localization on Tier-1 revenue SKUs',
    },
    {
      id: 'traffic_sources',
      label: 'Traffic Sources',
      primaryValue: `${Object.keys(telemetry.trafficSources).length || 1} channels`,
      secondaryValue: `${totalSessions} attributed sessions`,
      health: 'healthy',
      directive: 'Tracking Direct, Organic, Referral & Campaigns',
    },
    {
      id: 'customer_segments',
      label: 'Customer Segments',
      primaryValue: `${customerModels.length} buyers`,
      secondaryValue: `${repeatPurchaseRatePercent}% repeat rate`,
      health: repeatPurchaseRatePercent >= 20 ? 'healthy' : 'attention',
      directive: 'CLV & retention modeling active across 6 tiers',
    },
    {
      id: 'inventory',
      label: 'Inventory',
      primaryValue: `${outOfStockProductsCount} OOS`,
      secondaryValue: `${overstockProductsCount} overstock · ${inventory.length} records`,
      health: outOfStockProductsCount > 10 ? 'critical' : outOfStockProductsCount > 0 ? 'attention' : 'healthy',
      directive: 'Balancing replenishment & excess clearance',
    },
    {
      id: 'promotions',
      label: 'Promotions',
      primaryValue: `${promotionalRecommendations.length} queued`,
      secondaryValue: `${discountedProductsCount} active markdowns · ${banners.length} banners`,
      health: 'healthy',
      directive: 'Approval-gated campaign recommendations ready',
    },
    {
      id: 'margins',
      label: 'Margins',
      primaryValue: averageGrossMarginPercent !== null ? `${averageGrossMarginPercent}%` : 'Cost Audit',
      secondaryValue: `${knownMarginCount}/${products.length} SKUs costed`,
      health:
        averageGrossMarginPercent === null
          ? 'attention'
          : averageGrossMarginPercent >= 25
          ? 'healthy'
          : 'critical',
      directive: 'Protecting gross profit floor on every proposal',
    },
  ];

  const avgImportance =
    productScores.length > 0
      ? productScores.reduce((s, p) => s + p.marketplaceImportanceScore, 0) / productScores.length
      : 50;
  const healthyMonitorRatio =
    monitors.filter((m) => m.health === 'healthy').length / Math.max(1, monitors.length);
  const commercialHealthIndex = clampScore(avgImportance * 0.6 + healthyMonitorRatio * 40);

  // --------------------------------------------------------------------------
  // AUTONOMOUS MARGIN OPTIMIZATIONS (NON-DESTRUCTIVE, APPROVAL-GATED)
  // --------------------------------------------------------------------------
  const marginOptimizations: MarginOptimizationProposal[] = products
    .map((p) => {
      const eff = getEffectivePrice(p);
      const rawCost = p.costPrice ?? p.supplierCost ?? null;
      const cost = typeof rawCost === 'number' && rawCost > 0 ? rawCost : null;
      const lang = (p.language || p.languageCode || 'en').slice(0, 2).toLowerCase();
      const hasSale =
        typeof p.salePrice === 'number' && p.salePrice > 0 && p.salePrice < p.price;

      let grossMarginPercent: number | null = null;
      let grossProfitPerUnitEur: number | null = null;
      let marginStatus: MarginOptimizationProposal['marginStatus'] = 'uncosted';
      let maxSafeVoucherDiscountPercent = 5;
      let optimizationType: MarginOptimizationProposal['optimizationType'] = 'cost_audit_required';
      let recommendation =
        'Add verified supplier costPrice in Admin to unlock exact gross margin protection floors (no price altered automatically).';
      let estimatedProfitProtectionEur = 0;

      if (cost !== null && eff > 0) {
        grossProfitPerUnitEur = Number((eff - cost).toFixed(2));
        grossMarginPercent = Number((((eff - cost) / eff) * 100).toFixed(1));
        if (grossMarginPercent < 8) {
          marginStatus = 'negative_margin';
          maxSafeVoucherDiscountPercent = 0;
          optimizationType = 'margin_floor_guard';
          estimatedProfitProtectionEur = Number(
            Math.max(15, Math.abs(eff * 0.18 - grossProfitPerUnitEur) * Math.max(2, Math.min(25, p.stockQuantity || 5))).toFixed(2)
          );
          recommendation = hasSale
            ? `Margin critically compressed (${grossMarginPercent}%). Exclude from vouchers and queue Admin review of active markdown (${p.salePrice} vs cost ${cost}).`
            : `Margin below 8% safety floor (${grossMarginPercent}%). Block discount stacking and bundle with higher-margin accessories to protect unit profit.`;
        } else if (grossMarginPercent < 22) {
          marginStatus = 'thin_margin';
          maxSafeVoucherDiscountPercent = Math.max(0, Math.floor(grossMarginPercent - 12));
          optimizationType = 'bundle_margin_lift';
          estimatedProfitProtectionEur = Number(
            (eff * 0.08 * Math.max(2, Math.min(30, p.stockQuantity || 6))).toFixed(2)
          );
          recommendation = `Thin gross margin (${grossMarginPercent}%). Cap promotional vouchers at ${maxSafeVoucherDiscountPercent}% and attach complementary accessories to lift order margin.`;
        } else {
          marginStatus = 'healthy';
          maxSafeVoucherDiscountPercent = Math.min(18, Math.max(5, Math.floor((grossMarginPercent - 20) * 0.6)));
          optimizationType = 'promo_headroom_ready';
          estimatedProfitProtectionEur = Number(
            (grossProfitPerUnitEur * Math.max(1, Math.min(10, p.stockQuantity || 3)) * 0.2).toFixed(2)
          );
          recommendation = `Healthy ${grossMarginPercent}% gross margin. Safe for up to ${maxSafeVoucherDiscountPercent}% Admin-approved voucher or bundle promotion while maintaining >=20% net floor.`;
        }
      } else if (eff > 0) {
        estimatedProfitProtectionEur = Number((eff * 0.06 * Math.max(1, Math.min(15, p.stockQuantity || 2))).toFixed(2));
      }

      return {
        id: `mopt_${p.productId}`,
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        language: lang,
        currentPrice: Number(p.price || 0),
        currentSalePrice: hasSale ? Number(p.salePrice) : null,
        effectivePrice: Number(eff || 0),
        costPrice: cost,
        grossMarginPercent,
        grossProfitPerUnitEur,
        marginStatus,
        maxSafeVoucherDiscountPercent,
        estimatedProfitProtectionEur,
        optimizationType,
        recommendation,
        requiresAdminApproval: true as const,
      };
    })
    .sort((a, b) => {
      const rank = { negative_margin: 0, thin_margin: 1, uncosted: 2, healthy: 3 };
      if (rank[a.marginStatus] !== rank[b.marginStatus]) {
        return rank[a.marginStatus] - rank[b.marginStatus];
      }
      return b.estimatedProfitProtectionEur - a.estimatedProfitProtectionEur;
    })
    .slice(0, 150);

  // --------------------------------------------------------------------------
  // ABANDONED CART & CHECKOUT RECOVERY ACTIONS (APPROVAL-GATED)
  // --------------------------------------------------------------------------
  const abandonedCartActions: AbandonedCartRecoveryAction[] = [];

  telemetry.abandonedCarts.forEach((cartSig, idx) => {
    const incentive = cartSig.valueEur >= 250 ? 7 : 5;
    abandonedCartActions.push({
      id: `cart_rec_${cartSig.id}_${idx}`,
      source: 'live_abandoned_cart',
      language: cartSig.language || 'en',
      itemCount: cartSig.itemCount,
      cartValueEur: cartSig.valueEur,
      skus: cartSig.skus,
      updatedAt: cartSig.updatedAt,
      suggestedVoucherCode: `CART${incentive}${cartSig.language.toUpperCase()}`,
      suggestedIncentivePercent: incentive,
      estimatedRecoveryValueEur: Number((cartSig.valueEur * 0.28).toFixed(2)),
      recommendedAction: `Stage Admin-approved ${incentive}% single-use recovery voucher & localized /${cartSig.language}/ cart reminder for ${cartSig.itemCount} item(s).`,
      requiresAdminApproval: true,
    });
  });

  telemetry.checkoutFailures.slice(0, 10).forEach((fail) => {
    abandonedCartActions.push({
      id: `chk_rec_${fail.id}`,
      source: 'failed_checkout',
      language: fail.language || 'en',
      itemCount: 1,
      cartValueEur: fail.valueEur,
      skus: [],
      updatedAt: fail.occurredAt,
      suggestedVoucherCode: `SAVE5${fail.language.toUpperCase()}`,
      suggestedIncentivePercent: 5,
      estimatedRecoveryValueEur: Number((fail.valueEur * 0.4).toFixed(2)),
      recommendedAction: `Checkout interrupted (${fail.reason}). Provide instant payment retry link and Admin-approved 5% goodwill voucher.`,
      requiresAdminApproval: true,
    });
  });

  orders
    .filter((o) => o.paymentStatus === 'pending' || o.paymentStatus === 'failed')
    .slice(0, 15)
    .forEach((o) => {
      const val = Number(o.grandTotal ?? (o as unknown as Record<string, unknown>).total ?? 0);
      abandonedCartActions.push({
        id: `ord_rec_${o.orderId || o.orderNumber}`,
        source: 'unpaid_order',
        language: 'en',
        itemCount: (o.items || []).reduce((s, it) => s + Math.max(1, it.quantity || 1), 0),
        cartValueEur: Number(val.toFixed(2)),
        skus: (o.items || []).map((i) => i.sku).filter(Boolean).slice(0, 6),
        updatedAt: o.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        suggestedVoucherCode: `FINISH5`,
        suggestedIncentivePercent: 5,
        estimatedRecoveryValueEur: Number((val * 0.45).toFixed(2)),
        recommendedAction: `Order ${o.orderNumber} has payment status "${o.paymentStatus}". Queue payment follow-up & optional Admin-approved recovery voucher.`,
        requiresAdminApproval: true,
      });
    });

  return {
    generatedAt: new Date().toISOString(),
    commercialHealthIndex,
    totalGmvEur: Number(totalGmvEur.toFixed(2)),
    averageOrderValueEur: Number(avgAov.toFixed(2)),
    repeatPurchaseRatePercent,
    estimatedConversionRatePercent,
    averageGrossMarginPercent,
    totalRevenueAtRiskEur,
    estimatedRecoverableRevenueEur,
    monitors,
    productScores,
    recoveryOpportunities,
    abandonedCartActions,
    marginOptimizations,
    searchInsights,
    categoryRankings,
    discoveryPlans,
    customerModels,
    segmentSummary,
    promotionalRecommendations,
    expansionOpportunities,
    languageCommercialStats,
    trafficSources: Object.values(telemetry.trafficSources).sort((a, b) => b.sessions - a.sessions),
  };
}

/**
 * Lightweight storefront prioritization helper for catalog & search ranking.
 * Autonomously elevates high-quality, in-stock, priced, commercial-ready Firestore products.
 */
export function computeStorefrontCommercialBoost(product: Product): number {
  const effPrice = getEffectivePrice(product);
  const inStock = product.stockQuantity > 0 && product.stockStatus !== 'out_of_stock';
  const hasImg = Boolean(product.mainImage);
  const galleryBonus = Math.min(8, (product.galleryImages || []).length * 2);
  const ratingBonus = Math.round((product.averageRating || 0) * 3);
  return (
    (inStock ? 30 : -40) +
    (hasImg ? 20 : -20) +
    (effPrice > 0 ? 15 : -10) +
    (product.bestSeller ? 16 : 0) +
    (product.featured || product.homepageFeatured ? 12 : 0) +
    (product.trending ? 10 : 0) +
    galleryBonus +
    ratingBonus
  );
}
