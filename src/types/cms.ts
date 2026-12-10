import type { SupportedLanguage } from '../lib/i18n';

export type CmsApprovalStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'archived'
  | 'rejected';

export type CmsPageKind =
  | 'homepage'
  | 'category'
  | 'landing'
  | 'brand'
  | 'promotional'
  | 'seasonal'
  | 'buying_guide'
  | 'faq'
  | 'policy'
  | 'contact'
  | 'support'
  | 'custom';

export type VisualCmsBlockType =
  | 'hero_banner'
  | 'product_carousel'
  | 'category_blocks'
  | 'brand_blocks'
  | 'featured_products'
  | 'rich_text'
  | 'image_gallery'
  | 'video_block'
  | 'comparison_table'
  | 'faq_accordion'
  | 'newsletter_block'
  | 'promotion_strip'
  | 'countdown_timer'
  | 'lead_form'
  | 'testimonials';

export interface ComparisonRowItem {
  label: string;
  values: string[];
}

export interface FaqBlockItem {
  question: string;
  answer: string;
}

export interface VisualCmsBlock {
  blockId: string;
  sectionTitle: string;
  columns: 1 | 2 | 3;
  blockType: VisualCmsBlockType;
  headline: string;
  body: string;
  ctaLabel?: string;
  ctaLink?: string;
  mediaUrl?: string;
  galleryUrls?: string[];
  filterTag?: string;
  targetCategoryId?: string;
  targetBrandId?: string;
  productIds?: string[];
  countdownEndAt?: string;
  comparisonHeaders?: string[];
  comparisonRows?: ComparisonRowItem[];
  faqItems?: FaqBlockItem[];
  backgroundStyle: 'white' | 'slate' | 'dark' | 'blue';
}

export type CmsSchemaType =
  | 'WebPage'
  | 'Article'
  | 'FAQPage'
  | 'CollectionPage'
  | 'BreadcrumbList'
  | 'Organization';

export interface CmsPageEntity {
  pageId: string;
  collectionKind: 'pages' | 'brandPages' | 'landingPages';
  language: SupportedLanguage;
  title: string;
  slug: string;
  pageType: CmsPageKind;
  brandId?: string;
  categoryId?: string;
  seasonalTag?: 'black_friday' | 'christmas' | 'summer' | 'winter' | 'clearance' | 'general';
  status: CmsApprovalStatus;
  version: number;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  schemaType: CmsSchemaType;
  blocks: VisualCmsBlock[];
  author: string;
  reviewerNote?: string;
  scheduledAt?: string;
  updatedAt: string;
}

export type EditorialKind = 'article' | 'blog' | 'guide';

export type EditorialFormat =
  | 'buying_guide'
  | 'industry_news'
  | 'product_review'
  | 'comparison'
  | 'how_to'
  | 'product_update'
  | 'seasonal_guide'
  | 'business_content';

export interface BuyingGuideSubsection {
  subType:
    | 'how_to_choose'
    | 'comparison'
    | 'features_explained'
    | 'buying_advice'
    | 'maintenance_advice'
    | 'accessories_selection';
  heading: string;
  body: string;
}

export interface EditorialContentEntity {
  contentId: string;
  kind: EditorialKind;
  format: EditorialFormat;
  language: SupportedLanguage;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  featuredImage?: string;
  categoryId?: string;
  brandId?: string;
  linkedProductIds: string[];
  guideSections: BuyingGuideSubsection[];
  readTimeMinutes: number;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  schemaType: 'Article' | 'CollectionPage';
  status: CmsApprovalStatus;
  author: string;
  reviewerNote?: string;
  scheduledAt?: string;
  publishedDate: string;
  updatedAt: string;
}

export type FaqScope =
  | 'product'
  | 'category'
  | 'brand'
  | 'shipping'
  | 'warranty'
  | 'returns'
  | 'general';

export interface FaqEntryEntity {
  faqId: string;
  language: SupportedLanguage;
  scope: FaqScope;
  targetId?: string;
  question: string;
  answer: string;
  sortOrder: number;
  status: CmsApprovalStatus;
  updatedAt: string;
}

export type BannerPlacement =
  | 'homepage_hero'
  | 'homepage_mid'
  | 'category_top'
  | 'product_sidebar'
  | 'global_promo_bar';

export type CustomerTargetType = 'all' | 'guest' | 'retail' | 'wholesale' | 'vip';

export interface TargetedBannerEntity {
  bannerId: string;
  language: SupportedLanguage;
  title: string;
  subtitle: string;
  badgeText?: string;
  image: string;
  mobileImage?: string;
  buttonText: string;
  buttonLink: string;
  placement: BannerPlacement;
  targetCategoryId?: string;
  targetCustomerType: CustomerTargetType;
  targetCountry?: string;
  promotionId?: string;
  targetBehavior?: 'all' | 'new_visitor' | 'returning' | 'cart_abandoner' | 'high_value';
  startDate?: string;
  endDate?: string;
  sortOrder: number;
  status: 'active' | 'inactive';
  updatedAt: string;
}

export type PromotionKind =
  | 'percentage'
  | 'fixed'
  | 'free_shipping'
  | 'category'
  | 'brand'
  | 'customer'
  | 'wholesale'
  | 'bundle'
  | 'limited_time'
  | 'flash_sale';

export interface PromotionEntity {
  promotionId: string;
  language: SupportedLanguage;
  title: string;
  promotionType: PromotionKind;
  discountValue: number;
  minimumSpendEur: number;
  couponCode?: string;
  targetCategoryId?: string;
  targetBrandId?: string;
  targetCustomerType: CustomerTargetType;
  bundleProductIds?: string[];
  startAt: string;
  endAt: string;
  stockLimit: number;
  claimedCount: number;
  bannerHeadline?: string;
  status: 'active' | 'scheduled' | 'paused' | 'ended';
  updatedAt: string;
}

export type EmailTemplateType =
  | 'newsletter'
  | 'product_launch'
  | 'special_offer'
  | 'abandoned_cart'
  | 'back_in_stock'
  | 'price_drop'
  | 'category_update'
  | 'order_followup';

export interface EmailTemplateEntity {
  templateId: string;
  language: SupportedLanguage;
  name: string;
  templateType: EmailTemplateType;
  subject: string;
  previewText: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  status: 'draft' | 'approved' | 'active' | 'archived';
  updatedAt: string;
}

export type SegmentCohortType =
  | 'new_customers'
  | 'active_customers'
  | 'vip_customers'
  | 'wholesale_customers'
  | 'high_value_buyers'
  | 'inactive_customers'
  | 'category_interest';

export interface MarketingSegmentEntity {
  segmentId: string;
  language: SupportedLanguage;
  name: string;
  segmentType: SegmentCohortType;
  minSpendEur?: number;
  targetCategoryId?: string;
  estimatedSize: number;
  status: 'active' | 'paused';
  updatedAt: string;
}

export interface MarketingCampaignEntity {
  campaignId: string;
  language: SupportedLanguage;
  name: string;
  channel: 'email' | 'sms' | 'web_push' | 'mobile_push';
  triggerType: string;
  subject: string;
  body: string;
  segmentId?: string;
  templateId?: string;
  sentCount: number;
  clicks: number;
  conversions: number;
  revenueEur: number;
  status: 'draft' | 'scheduled' | 'active' | 'paused' | 'completed';
  updatedAt: string;
}

export interface NewsletterSubscriberEntity {
  newsletterId: string;
  language: SupportedLanguage;
  name: string;
  email: string;
  interests: string[];
  marketingOptIn: boolean;
  status: 'subscribed' | 'unsubscribed';
  subscribedAt: string;
}

export type HomepageSectionKey =
  | 'hero_banners'
  | 'value_pillars'
  | 'featured_categories'
  | 'flash_deals'
  | 'trending_products'
  | 'new_arrivals'
  | 'best_sellers'
  | 'personalized_discovery'
  | 'category_showcases'
  | 'featured_brands'
  | 'catalog_matrix'
  | 'trust_and_reviews'
  | 'buying_guides'
  | 'newsletter';

export interface HomepageSectionEntity {
  sectionId: string;
  language: SupportedLanguage;
  sectionKey: HomepageSectionKey;
  title: string;
  subtitle?: string;
  sortOrder: number;
  enabled: boolean;
  ctaLabel?: string;
  ctaLink?: string;
  featuredCategoryIds?: string[];
  featuredBrandIds?: string[];
  promoVideoUrl?: string;
  status: 'published' | 'draft';
  updatedAt: string;
}

export interface ContentAnalyticEntity {
  metricId: string;
  language: SupportedLanguage;
  contentType: string;
  contentId: string;
  title: string;
  views: number;
  clicks: number;
  conversions: number;
  totalTimeSeconds: number;
  revenueEur: number;
  trafficSource: string;
  campaignId?: string;
  updatedAt: string;
}

export type MediaAssetType =
  | 'image'
  | 'video'
  | 'pdf'
  | 'brochure'
  | 'guide'
  | 'banner'
  | 'document';

export interface MediaAssetEntity {
  assetId: string;
  title: string;
  assetType: MediaAssetType;
  folder: 'media' | 'videos' | 'pdfs' | 'brochures' | 'guides' | 'banners' | 'documents';
  fileUrl: string;
  mimeType: string;
  sizeBytes: number;
  language: SupportedLanguage;
  uploadedBy: string;
  createdAt: string;
}

export interface NotificationBroadcastEntity {
  notifId: string;
  language: SupportedLanguage;
  channel: 'email' | 'push' | 'sms' | 'account' | 'promotional' | 'system';
  title: string;
  message: string;
  segmentId?: string;
  status: 'draft' | 'scheduled' | 'sent';
  recipientCount: number;
  createdAt: string;
}

export interface CmsPlatformState {
  pages: CmsPageEntity[];
  brandPages: CmsPageEntity[];
  landingPages: CmsPageEntity[];
  articles: EditorialContentEntity[];
  blogs: EditorialContentEntity[];
  guides: EditorialContentEntity[];
  faqs: FaqEntryEntity[];
  banners: TargetedBannerEntity[];
  promotions: PromotionEntity[];
  campaigns: MarketingCampaignEntity[];
  newsletters: NewsletterSubscriberEntity[];
  emailTemplates: EmailTemplateEntity[];
  marketingSegments: MarketingSegmentEntity[];
  homepageSections: HomepageSectionEntity[];
  contentAnalytics: ContentAnalyticEntity[];
  mediaAssets: MediaAssetEntity[];
  notificationsLog: NotificationBroadcastEntity[];
}
