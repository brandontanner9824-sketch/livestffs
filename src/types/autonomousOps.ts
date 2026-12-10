import type { SupportedLanguage } from '../lib/i18n';
import type {
  AiCatalogScanResult,
  AiPriorityLevel,
  PublishingReadinessResult,
} from './aiIntelligence';
import type { Product } from './ecommerce';

export type OpsPillarKey =
  | 'products'
  | 'categories'
  | 'brands'
  | 'customers'
  | 'orders'
  | 'inventory'
  | 'suppliers'
  | 'content'
  | 'translations'
  | 'seo'
  | 'images'
  | 'performance'
  | 'merchant_center'
  | 'google_analytics'
  | 'website_health';

export type OpsHealthStatus = 'healthy' | 'attention' | 'critical';

export interface OpsPillarSummary {
  key: OpsPillarKey;
  label: string;
  score: number;
  status: OpsHealthStatus;
  primaryMetric: string;
  secondaryMetric: string;
  alertsCount: number;
  targetWorkspace: AutonomousOpsWorkspace;
}

export type AutonomousOpsWorkspace =
  | 'control_centre'
  | 'daily_tasks'
  | 'approvals_governance'
  | 'translations_content'
  | 'sales_inventory'
  | 'merchant_search'
  | 'firestore_site'
  | 'executive_reports';

export interface ManagedWebsiteProfile {
  websiteId: string;
  name: string;
  domain: string;
  currency: string;
  defaultLanguage: SupportedLanguage;
  active: boolean;
  custom?: boolean;
}

export type DailyTaskCategory =
  | 'missing_images'
  | 'missing_long_description'
  | 'missing_short_description'
  | 'missing_specifications'
  | 'missing_categories'
  | 'missing_translations'
  | 'broken_links'
  | 'broken_images'
  | 'seo_issues'
  | 'inventory_issues';

export interface AiDailyTask {
  taskId: string;
  category: DailyTaskCategory;
  title: string;
  description: string;
  priority: AiPriorityLevel;
  affectedCount: number;
  affectedProductIds: string[];
  sampleSkus: string[];
  autoFixEligible: boolean;
  autoFixActionType?:
    | 'fix_formatting_descriptions'
    | 'repair_urls_and_links'
    | 'repair_metadata_seo'
    | 'rebuild_tables_dropdowns'
    | 'assign_safe_categories';
  recommendedAction: string;
  targetWorkspace: AutonomousOpsWorkspace;
  createdDate: string;
}

export interface CatalogueHealthBreakdown {
  overallScore: number;
  descriptionCompleteness: number;
  specificationCompleteness: number;
  imageCompleteness: number;
  seoReadiness: number;
  languageCoverage: number;
  productRelationships: number;
  categoryAccuracy: number;
}

export interface CategoryGovernanceFinding {
  findingId: string;
  type:
    | 'duplicate_category'
    | 'overloaded_category'
    | 'underutilised_category'
    | 'shallow_depth'
    | 'excessive_depth'
    | 'misaligned_products';
  severity: AiPriorityLevel;
  categoryId: string;
  categoryName: string;
  level: number;
  productCount: number;
  sharePercent: number;
  recommendation: string;
}

export interface CategoryGovernanceReport {
  totalCategories: number;
  maxDepth: number;
  levelDistribution: Record<1 | 2 | 3 | 4, number>;
  duplicateCount: number;
  overloadedCount: number;
  underutilisedCount: number;
  accuracyScore: number;
  findings: CategoryGovernanceFinding[];
}

export type ProductApprovalQueueType =
  | 'ready_to_publish'
  | 'requires_review'
  | 'missing_information'
  | 'missing_media'
  | 'incomplete_records';

export interface ProductApprovalQueueItem {
  product: Product;
  queue: ProductApprovalQueueType;
  readiness: PublishingReadinessResult;
  reasons: string[];
  hasExternalLinkStripped: boolean;
  languageMismatch: boolean;
}

export interface TranslationQcLanguageRow {
  language: SupportedLanguage;
  productCount: number;
  assignedCorrectly: number;
  languageMixingCount: number;
  completenessPercent: number;
  seoConsistencyPercent: number;
  categoryConsistencyPercent: number;
  urlConsistencyPercent: number;
  missingVsPrimaryCount: number;
  status: OpsHealthStatus;
}

export interface TranslationQcReport {
  overallScore: number;
  primaryLanguage: SupportedLanguage;
  totalLanguageMixingIssues: number;
  totalUrlInconsistencies: number;
  totalSeoInconsistencies: number;
  languages: TranslationQcLanguageRow[];
}

export interface FirestoreCollectionHealth {
  collectionName: string;
  documentCount: number;
  missingFieldsCount: number;
  schemaConsistencyPercent: number;
  status: OpsHealthStatus;
  notes: string;
}

export interface FirestoreMonitoringAlert {
  alertId: string;
  severity: AiPriorityLevel;
  area: 'collection' | 'schema' | 'storage' | 'images' | 'security';
  title: string;
  detail: string;
  affectedCount: number;
}

export interface FirestoreMonitoringReport {
  overallScore: number;
  totalDocumentsScanned: number;
  storageFilesCount: number;
  storageUsageBytes: number;
  missingFieldInstances: number;
  schemaConsistencyScore: number;
  collections: FirestoreCollectionHealth[];
  alerts: FirestoreMonitoringAlert[];
}

export interface SalesPerformanceProduct {
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  unitsSold: number;
  revenueEur: number;
  stockQuantity: number;
  price: number;
}

export interface SalesIntelligenceReport {
  totalRevenueEur: number;
  totalOrders: number;
  averageOrderValueEur: number;
  estimatedConversionRatePercent: number;
  cartAbandonmentRatePercent: number;
  abandonedCartsCount: number;
  abandonedValueEur: number;
  bestSellers: SalesPerformanceProduct[];
  lowPerformers: SalesPerformanceProduct[];
  topCategories: Array<{ categoryId: string; categoryName: string; revenueEur: number; units: number; sharePercent: number }>;
  topBrands: Array<{ brandId: string; brandName: string; revenueEur: number; units: number; sharePercent: number }>;
  monthlyRevenueTrend: Array<{ month: string; revenueEur: number; orders: number }>;
  seasonalInsight: string;
  recommendations: string[];
}

export type InventoryRiskCategory =
  | 'out_of_stock'
  | 'low_stock'
  | 'dead_stock'
  | 'fast_mover'
  | 'slow_mover'
  | 'overstock'
  | 'imbalance';

export interface InventoryIntelligenceItem {
  productId: string;
  sku: string;
  productName: string;
  stockQuantity: number;
  reorderLevel: number;
  unitsSold: number;
  supplierId?: string;
  risk: InventoryRiskCategory;
  recommendedReorderQty: number;
  reason: string;
}

export interface SupplierRiskItem {
  supplierId: string;
  supplierName: string;
  linkedProductCount: number;
  lowStockProductCount: number;
  openPoCount: number;
  riskLevel: AiPriorityLevel;
  note: string;
}

export interface InventoryIntelligenceReport {
  inventoryHealthScore: number;
  totalUnitsOnHand: number;
  lowStockCount: number;
  outOfStockCount: number;
  deadStockCount: number;
  fastMoversCount: number;
  slowMoversCount: number;
  overstockCount: number;
  imbalanceCount: number;
  items: InventoryIntelligenceItem[];
  supplierRisks: SupplierRiskItem[];
  replenishmentRecommendations: Array<{
    productId: string;
    sku: string;
    productName: string;
    currentStock: number;
    recommendedOrderQty: number;
    estimatedCostEur: number;
    supplierName: string;
    priority: AiPriorityLevel;
  }>;
}

export type MerchantCenterIssueType =
  | 'missing_price'
  | 'missing_image'
  | 'external_image_policy'
  | 'missing_gtin_mpn'
  | 'missing_brand'
  | 'missing_google_category'
  | 'missing_description'
  | 'policy_external_contact';

export interface MerchantCenterIssueRecord {
  productId: string;
  sku: string;
  productName: string;
  severity: 'rejection' | 'warning';
  issues: MerchantCenterIssueType[];
  summary: string;
}

export interface MerchantCenterReport {
  feedReadinessScore: number;
  totalSubmittedEligible: number;
  projectedApprovals: number;
  projectedRejections: number;
  feedWarningsCount: number;
  priceIssuesCount: number;
  imageIssuesCount: number;
  missingGtinCount: number;
  missingAttributesCount: number;
  policyViolationsCount: number;
  correctionQueue: MerchantCenterIssueRecord[];
}

export interface ContentQualityReport {
  overallScore: number;
  richShortDescPercent: number;
  tenSectionLongDescPercent: number;
  structuredTablesPercent: number;
  specificationsPercent: number;
  imagePresentationPercent: number;
  formattingCleanPercent: number;
  dropdownReadyPercent: number;
  productsNeedingUpgradeCount: number;
  sampleUpgradeTargets: Array<{
    productId: string;
    sku: string;
    productName: string;
    missingElements: string[];
  }>;
}

export interface SearchTelemetryEntry {
  term: string;
  count: number;
  zeroResultCount: number;
  lastResultCount: number;
  language: string;
  lastSearchedAt: string;
}

export interface CustomerSearchInsightsReport {
  totalTrackedSearches: number;
  zeroResultSearchesCount: number;
  searchSuccessRatePercent: number;
  popularSearches: SearchTelemetryEntry[];
  failedSearches: SearchTelemetryEntry[];
  recentlyViewedCount: number;
  wishlistItemsCount: number;
  activeCartItemsCount: number;
  abandonedCartCount: number;
  uniqueCustomersCount: number;
  repeatOrderRatePercent: number;
  searchRecommendations: string[];
  customerRecommendations: string[];
}

export interface RelationshipEngineSummary {
  totalSuggestions: number;
  byType: Record<
    'related' | 'alternative' | 'accessory' | 'bundle' | 'frequently_bought_together' | 'cross_sell' | 'upsell',
    number
  >;
  productsWithRelationshipsPercent: number;
  bundleOpportunities: Array<{
    primaryProductId: string;
    primarySku: string;
    primaryName: string;
    companionProductId: string;
    companionSku: string;
    companionName: string;
    combinedPriceEur: number;
    suggestedBundleDiscountPercent: number;
    language: SupportedLanguage;
    reason: string;
  }>;
}

export interface WebsiteHealthReport {
  overallScore: number;
  ttfbMs: number | null;
  domContentLoadedMs: number | null;
  pageLoadMs: number | null;
  brokenInternalLinksCount: number;
  missingImagesCount: number;
  missingContentCount: number;
  firebaseErrorsCount: number;
  storageErrorsCount: number;
  indexingReadyPercent: number;
  cachingEnabled: boolean;
  gaConfigured: boolean;
  gtmConfigured: boolean;
  recentErrors: Array<{ source: string; message: string; timestamp: string }>;
  checks: Array<{ label: string; status: OpsHealthStatus; detail: string }>;
}

export type ExecutiveReportKind =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'catalogue_health'
  | 'seo'
  | 'sales'
  | 'supplier'
  | 'inventory'
  | 'translation';

export interface GeneratedExecutiveReport {
  reportId: string;
  kind: ExecutiveReportKind;
  title: string;
  websiteScope: string;
  generatedAt: string;
  headlineScore: number;
  keyMetrics: Array<{ label: string; value: string }>;
  highlights: string[];
  actionItems: string[];
  rawSummaryText: string;
}

export interface SafeAutoCorrectionCandidate {
  productId: string;
  sku: string;
  productName: string;
  actionType:
    | 'fix_formatting_descriptions'
    | 'repair_urls_and_links'
    | 'repair_metadata_seo'
    | 'rebuild_tables_dropdowns'
    | 'assign_safe_categories';
  description: string;
  patch: Record<string, unknown>;
  previousSnapshot: Record<string, unknown>;
  guardrailVerified: boolean;
}

export interface AutonomousOpsSnapshot {
  computedAt: string;
  websiteId: string;
  websiteName: string;
  totalProductsInScope: number;
  globalCatalogTotal: number;
  pillars: OpsPillarSummary[];
  catalogueHealth: CatalogueHealthBreakdown;
  dailyTasks: AiDailyTask[];
  categoryGovernance: CategoryGovernanceReport;
  approvalQueues: Record<ProductApprovalQueueType, ProductApprovalQueueItem[]>;
  translationQc: TranslationQcReport;
  firestoreMonitoring: FirestoreMonitoringReport;
  salesIntelligence: SalesIntelligenceReport;
  inventoryIntelligence: InventoryIntelligenceReport;
  merchantCenter: MerchantCenterReport;
  contentQuality: ContentQualityReport;
  customerSearchInsights: CustomerSearchInsightsReport;
  relationshipSummary: RelationshipEngineSummary;
  websiteHealth: WebsiteHealthReport;
  safeAutoCorrectionCandidates: SafeAutoCorrectionCandidate[];
  aiScan: AiCatalogScanResult;
}

export interface GeminiExecutiveOpsBriefing {
  executiveSummary: string;
  topRisks: string[];
  immediateSafeActions: string[];
  adminApprovalPriorities: string[];
  revenueAndGrowthLevers: string[];
  multiWebsiteStrategy: string[];
}
