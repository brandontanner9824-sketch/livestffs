import type { SupportedLanguage } from '../lib/i18n';

export type AiModuleType =
  | 'classification'
  | 'category_fix'
  | 'attribute_extraction'
  | 'description_rewrite'
  | 'relationship'
  | 'image_issue'
  | 'duplicate_merge'
  | 'seo_fix'
  | 'language_fix';

export type AiRecommendationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'auto_applied'
  | 'reverted';

export type AiPriorityLevel = 'critical' | 'high' | 'medium' | 'low';

export interface AiRecommendationEntity {
  recommendationId: string;
  module: AiModuleType;
  targetType: 'product' | 'category' | 'brand';
  targetId: string;
  sku?: string;
  targetName: string;
  language: SupportedLanguage;
  title: string;
  summary: string;
  confidence: number;
  priority: AiPriorityLevel;
  evidenceSnippets: string[];
  proposedPatch: Record<string, unknown>;
  previousSnapshot: Record<string, unknown>;
  status: AiRecommendationStatus;
  autoSafeEligible: boolean;
  adminLockProtected: boolean;
  reviewedBy?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiApprovalHistoryEntity {
  historyId: string;
  recommendationId: string;
  targetId: string;
  targetType: 'product' | 'category' | 'brand';
  module: AiModuleType;
  action: 'approved' | 'rejected' | 'auto_applied' | 'reverted' | 'manual_override';
  actorEmail: string;
  actorUid: string;
  note?: string;
  appliedPatch: Record<string, unknown>;
  previousSnapshot: Record<string, unknown>;
  createdAt: string;
}

export type AiLearningRuleType =
  | 'category_mapping'
  | 'brand_mapping'
  | 'attribute_mapping'
  | 'relationship_pair'
  | 'rejected_suggestion'
  | 'language_override'
  | 'field_lock';

export interface AiLearningRuleEntity {
  ruleId: string;
  ruleType: AiLearningRuleType;
  matchKey: string;
  targetValue: string;
  language?: SupportedLanguage;
  confidenceBoost: number;
  rejected: boolean;
  sourceRecommendationId?: string;
  createdBy: string;
  hitCount: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiPriorityTaskItem {
  priority: AiPriorityLevel;
  module: AiModuleType;
  count: number;
  summary: string;
}

export interface AiIntelligenceReportEntity {
  reportId: string;
  cadence: 'daily' | 'weekly' | 'monthly' | 'on_demand';
  generatedAt: string;
  totalProducts: number;
  catalogueHealthScore: number;
  seoHealthScore: number;
  translationCoverageScore: number;
  averageProductScore: number;
  languageBreakdown: Record<string, number>;
  categoryConflictsCount: number;
  duplicateGroupsCount: number;
  imageAuditIssuesCount: number;
  pendingRecommendationsCount: number;
  priorityTasks: AiPriorityTaskItem[];
  summary: string;
}

export interface AiEngineSettingsEntity {
  settingId: 'global';
  continuousMonitoringEnabled: boolean;
  scanIntervalMinutes: number;
  autoApproveFormattingOnly: boolean;
  autoApproveConfidenceThreshold: number;
  strictNoSpecInvention: boolean;
  strictLanguageIsolation: boolean;
  batchSize: number;
  lastScanAt?: string;
  updatedAt: string;
}

export interface ProductIntelligenceScore {
  productId: string;
  sku: string;
  productName: string;
  language: SupportedLanguage;
  categoryAccuracy: number;
  imageQuality: number;
  specCompleteness: number;
  descriptionQuality: number;
  seoReadiness: number;
  translationAvailability: number;
  visibility: number;
  overallScore: number;
  priorityRank: AiPriorityLevel;
  missingAreas: string[];
  adminLockedFields: string[];
}

export interface CategoryHealthIssue {
  issueId: string;
  issueType:
    | 'misclassified_product'
    | 'duplicate_category'
    | 'empty_category'
    | 'category_conflict'
    | 'category_gap';
  severity: AiPriorityLevel;
  categoryId: string;
  categoryName: string;
  affectedProductIds: string[];
  suggestedCategoryName?: string;
  detail: string;
}

export interface DuplicateCluster {
  clusterId: string;
  kind: 'product_sku' | 'product_name' | 'variant' | 'image_url' | 'category' | 'brand';
  matchKey: string;
  itemIds: string[];
  labels: string[];
  severity: AiPriorityLevel;
  detail: string;
}

export interface LanguageAuditSummary {
  language: SupportedLanguage;
  productCount: number;
  contaminationCount: number;
  missingTranslationCount: number;
  seoGapCount: number;
}

export interface ImageAuditFinding {
  productId: string;
  sku: string;
  productName: string;
  issueType: 'missing_image' | 'external_only' | 'duplicate_url' | 'single_image_only' | 'suboptimal_order';
  imageUrl?: string;
  galleryCount: number;
  detail: string;
}

export interface ProductRelationshipCandidate {
  sourceProductId: string;
  targetProductId: string;
  targetSku: string;
  targetName: string;
  relationshipType:
    | 'accessory'
    | 'replacement'
    | 'related'
    | 'alternative'
    | 'frequently_bought_together'
    | 'matching'
    | 'cross_sell'
    | 'upsell';
  confidence: number;
  reason: string;
  language: SupportedLanguage;
}

export type DescriptionQualityIssueType =
  | 'missing_short_description'
  | 'missing_long_description'
  | 'low_quality_description'
  | 'duplicate_description'
  | 'missing_specifications'
  | 'missing_tables'
  | 'missing_package_info';

export interface PublishingGateCheckItem {
  key:
    | 'images_present'
    | 'price_present'
    | 'category_assigned'
    | 'short_description_present'
    | 'long_description_present'
    | 'specifications_present'
    | 'language_assigned'
    | 'seo_fields_present'
    | 'status_approved';
  label: string;
  passed: boolean;
  detail: string;
}

export interface PublishingReadinessResult {
  passedCount: number;
  totalChecks: 9;
  readyForPublishing: boolean;
  mandatoryDescriptionsPassed: boolean;
  checks: PublishingGateCheckItem[];
  blockers: string[];
}

export interface DescriptionQualityRecord {
  productId: string;
  sku: string;
  productName: string;
  language: SupportedLanguage;
  status: string;
  shortLength: number;
  longLength: number;
  specCount: number;
  issues: DescriptionQualityIssueType[];
  publishingReadiness: PublishingReadinessResult;
}

export interface DescriptionQualitySummary {
  totalAudited: number;
  missingShortCount: number;
  missingLongCount: number;
  lowQualityCount: number;
  duplicateDescriptionCount: number;
  missingSpecificationsCount: number;
  missingTablesCount: number;
  missingPackageInfoCount: number;
  catalogueCompleteCount: number;
  blockedFromPublishingCount: number;
}

export interface StructuredDescriptionOutput {
  productId: string;
  language: SupportedLanguage;
  shortDescription: string;
  longDescription: string;
  highlights: string[];
  specificationRows: Array<{ key: string; value: string }>;
  faqItems: Array<{ question: string; answer: string }>;
  evidenceSnippets: string[];
  factVerified: boolean;
  flaggedUnverifiedTokens: string[];
}

export interface AiCatalogScanResult {
  scannedAt: string;
  totalProducts: number;
  totalCategories: number;
  totalBrands: number;
  catalogueHealthScore: number;
  seoHealthScore: number;
  translationCoverageScore: number;
  averageProductScore: number;
  scores: ProductIntelligenceScore[];
  recommendations: AiRecommendationEntity[];
  categoryIssues: CategoryHealthIssue[];
  duplicateClusters: DuplicateCluster[];
  languageSummaries: LanguageAuditSummary[];
  imageFindings: ImageAuditFinding[];
  relationships: ProductRelationshipCandidate[];
  seoIssuesCount: number;
  priorityTasks: AiPriorityTaskItem[];
  descriptionQualitySummary: DescriptionQualitySummary;
  descriptionQualityRecords: DescriptionQualityRecord[];
}
