import type { Product } from '../types/ecommerce';

// =========================================================================
// MARKETING, CONTENT, SEO & REVENUE GROWTH PLATFORM TYPES
// =========================================================================

export type ContentApprovalStatus =
  | 'draft'
  | 'review'
  | 'pending_review'
  | 'approved'
  | 'scheduled'
  | 'published'
  | 'archived'
  | 'rejected';

export type CmsPageType =
  | 'homepage_section'
  | 'landing_page'
  | 'category_campaign'
  | 'brand_campaign'
  | 'seasonal_sale'
  | 'google_ads_page'
  | 'social_campaign'
  | 'supplier_campaign'
  | 'flash_sale'
  | 'buying_guide'
  | 'faq_page'
  | 'help_centre'
  | 'policy_page'
  | 'custom_page';

export type VisualBlockType =
  | 'hero_banner'
  | 'product_carousel'
  | 'category_blocks'
  | 'brand_blocks'
  | 'featured_products'
  | 'video_block'
  | 'image_gallery'
  | 'comparison_table'
  | 'countdown_timer'
  | 'newsletter_block'
  | 'lead_form'
  | 'testimonials'
  | 'faq_accordion'
  | 'promotion_strip'
  | 'rich_text'
  | 'custom_component';

export interface VisualPageBlock {
  blockId: string;
  sectionTitle: string;
  columns: 1 | 2 | 3;
  blockType: VisualBlockType;
  headline: string;
  body: string;
  ctaLabel?: string;
  ctaLink?: string;
  mediaUrl?: string;
  galleryUrls?: string[];
  filterTag?: string;
  countdownEndAt?: string;
  backgroundStyle: 'white' | 'slate' | 'dark' | 'blue';
}

export interface CmsPageRecord {
  pageId: string;
  title: string;
  slug: string;
  pageType: CmsPageType;
  status: ContentApprovalStatus;
  version: number;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  ogTitle?: string;
  ogDescription?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  scheduledAt?: string;
  blocks: VisualPageBlock[];
  author: string;
  updatedAt: string;
}

export interface ContentWorkflowAuditLog {
  id: string;
  targetType: 'cms_page' | 'blog_post' | 'seo_rule' | 'flash_sale' | 'vendor_product';
  targetTitle: string;
  fromStatus: string;
  toStatus: string;
  actor: string;
  note: string;
  timestamp: string;
}

export interface FlashSaleCampaign {
  flashId: string;
  title: string;
  saleType: 'hourly' | 'daily' | 'weekend' | 'seasonal' | 'supplier' | 'clearance';
  discountPercent: number;
  stockLimit: number;
  claimedCount: number;
  startAt: string;
  endAt: string;
  targetCategoryId?: string;
  targetBrandId?: string;
  bannerHeadline: string;
  status: 'active' | 'scheduled' | 'ended';
}

export interface EnterpriseCouponRule {
  couponId: string;
  code: string;
  discountType: 'fixed' | 'percentage' | 'free_shipping' | 'bogo';
  discountValue: number;
  minimumSpend: number;
  scope: 'all' | 'category' | 'brand' | 'customer' | 'wholesale' | 'vip';
  targetId?: string;
  usageCount: number;
  usageLimit: number;
  expiryDate: string;
  status: 'active' | 'inactive';
}

export interface AutomatedMarketingCampaign {
  campaignId: string;
  name: string;
  channel: 'email' | 'sms' | 'web_push' | 'mobile_push';
  triggerType:
    | 'newsletter'
    | 'abandoned_cart'
    | 'order_followup'
    | 'review_request'
    | 'flash_sale_alert'
    | 'back_in_stock'
    | 'price_drop'
    | 'vip_promotion'
    | 'wholesale_b2b';
  subjectOrHeadline: string;
  messageBody: string;
  audienceSegment: string;
  sentCount: number;
  openRatePercent: number;
  clickRatePercent: number;
  attributedRevenueEur: number;
  status: 'active' | 'scheduled' | 'paused';
  updatedAt: string;
}

export interface AbTestExperiment {
  testId: string;
  name: string;
  targetElement:
    | 'banner'
    | 'landing_page'
    | 'cta_button'
    | 'pricing_display'
    | 'promotion'
    | 'checkout_variation'
    | 'homepage_layout';
  variantALabel: string;
  variantBLabel: string;
  trafficSplitPercent: number;
  variantAConversions: number;
  variantBConversions: number;
  variantAViews: number;
  variantBViews: number;
  winner?: 'A' | 'B' | 'pending';
  status: 'running' | 'completed' | 'paused';
}

export interface AffiliatePartnerRecord {
  affiliateId: string;
  partnerName: string;
  email: string;
  referralCode: string;
  commissionPercent: number;
  clicks: number;
  conversions: number;
  salesAttributedEur: number;
  commissionOwedEur: number;
  status: 'active' | 'pending' | 'paused';
}

export interface LoyaltyCampaignRule {
  campaignId: string;
  title: string;
  campaignType: 'multiplier' | 'vip_exclusive' | 'anniversary' | 'review_bonus' | 'referral_bonus';
  pointsMultiplier: number;
  bonusPoints: number;
  status: 'active' | 'scheduled' | 'ended';
}

export interface SeoCommandConfig {
  robotsTxt: string;
  defaultCanonicalBase: string;
  autoProductSchema: boolean;
  autoBreadcrumbSchema: boolean;
  autoFaqSchema: boolean;
  autoReviewSchema: boolean;
  autoOrganizationSchema: boolean;
  internalLinkingEnabled: boolean;
  googleAdsConversionId: string;
  googleAdsLabel: string;
  pmaxCampaignName: string;
  shoppingFeedEnabled: boolean;
  searchConsoleSiteUrl: string;
}

// =========================================================================
// MULTI-VENDOR MARKETPLACE PLATFORM TYPES
// =========================================================================

export type VendorOnboardingStepKey =
  | 'business_verification'
  | 'identity_verification'
  | 'bank_verification'
  | 'store_setup'
  | 'product_upload'
  | 'shipping_setup'
  | 'policy_acceptance'
  | 'marketplace_approval';

export type VendorSubscriptionTier = 'basic' | 'professional' | 'premium' | 'enterprise';

export type VendorProductModerationStatus =
  | 'draft'
  | 'submitted'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'published'
  | 'archived';

export interface MarketplaceVendor {
  vendorId: string;
  businessName: string;
  storeSlug: string;
  registrationNumber: string;
  taxNumber: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  country: string;
  bankName: string;
  bankAccountLast4: string;
  ibanOrRouting: string;
  storeBanner?: string;
  storeLogo?: string;
  businessProfile: string;
  storePolicies: string;
  shippingPolicies: string;
  courierPartners: string[];
  fulfillmentModes: Array<'marketplace' | 'vendor' | 'dropship' | 'hybrid'>;
  websiteAssignments: string[]; // e.g., ['suppliesforsales', 'go-carts']
  subscriptionTier: VendorSubscriptionTier;
  commissionPercent: number;
  fixedFeeEur: number;
  payoutSchedule: 'weekly' | 'monthly' | 'manual' | 'scheduled';
  onboardingCompletedSteps: VendorOnboardingStepKey[];
  status: 'pending_approval' | 'active' | 'suspended' | 'rejected';
  storeRating: number;
  reviewCount: number;
  orderAccuracyPercent: number;
  avgDispatchHours: number;
  returnRatePercent: number;
  cancellationRatePercent: number;
  responseTimeHours: number;
  complianceScore: number;
  healthScore: number;
  totalRevenueEur: number;
  pendingPayoutEur: number;
  paidOutEur: number;
  createdAt: string;
}

export interface VendorOffer {
  offerId: string;
  productId: string;
  sku: string;
  productName: string;
  vendorId: string;
  vendorName: string;
  storeSlug: string;
  vendorRating: number;
  price: number;
  salePrice?: number | null;
  currency: string;
  stockQuantity: number;
  estimatedDeliveryDays: number;
  fulfillmentType: 'marketplace' | 'vendor' | 'dropship' | 'hybrid';
  warrantySummary: string;
  moderationStatus: VendorProductModerationStatus;
  rejectionReason?: string;
  websiteVisibility: string[];
  sponsoredPlacement?: 'none' | 'sponsored' | 'featured' | 'homepage' | 'category';
  adSpendBudgetEur?: number;
  createdAt: string;
}

export interface VendorPayoutRecord {
  payoutId: string;
  vendorId: string;
  vendorName: string;
  periodLabel: string;
  grossSalesEur: number;
  commissionDeductedEur: number;
  refundAdjustmentEur: number;
  chargebackEur: number;
  netPayoutEur: number;
  scheduleType: 'weekly' | 'monthly' | 'manual' | 'scheduled';
  status: 'pending' | 'processing' | 'paid' | 'on_hold';
  paidAt?: string;
}

export interface MarketplaceDisputeRecord {
  disputeId: string;
  orderNumber: string;
  vendorId: string;
  vendorName: string;
  customerEmail: string;
  disputeType:
    | 'customer_complaint'
    | 'seller_complaint'
    | 'refund_dispute'
    | 'order_issue'
    | 'chargeback';
  summary: string;
  amountEur: number;
  status: 'open' | 'escalated' | 'under_review' | 'resolved';
  resolutionNote?: string;
  createdAt: string;
}

export interface MarketplaceCommissionRule {
  ruleId: string;
  name: string;
  ruleType: 'percentage' | 'fixed' | 'category' | 'tier_plan' | 'custom_vendor';
  targetId?: string;
  percentageRate: number;
  fixedFeeEur: number;
  active: boolean;
}

export interface GrowthMarketplaceState {
  cmsPages: CmsPageRecord[];
  workflowLogs: ContentWorkflowAuditLog[];
  flashSales: FlashSaleCampaign[];
  coupons: EnterpriseCouponRule[];
  campaigns: AutomatedMarketingCampaign[];
  abTests: AbTestExperiment[];
  affiliates: AffiliatePartnerRecord[];
  loyaltyCampaigns: LoyaltyCampaignRule[];
  seoConfig: SeoCommandConfig;
  vendors: MarketplaceVendor[];
  vendorOffers: VendorOffer[];
  payouts: VendorPayoutRecord[];
  disputes: MarketplaceDisputeRecord[];
  commissionRules: MarketplaceCommissionRule[];
}

export const VENDOR_SUBSCRIPTION_PLANS: Record<
  VendorSubscriptionTier,
  {
    label: string;
    monthlyFeeEur: number;
    productLimit: number | 'Unlimited';
    adCreditsEur: number;
    commissionDiscountPercent: number;
    prioritySupport: boolean;
  }
> = {
  basic: {
    label: 'Basic Seller',
    monthlyFeeEur: 0,
    productLimit: 50,
    adCreditsEur: 0,
    commissionDiscountPercent: 0,
    prioritySupport: false,
  },
  professional: {
    label: 'Professional Seller',
    monthlyFeeEur: 39,
    productLimit: 1000,
    adCreditsEur: 25,
    commissionDiscountPercent: 1.5,
    prioritySupport: false,
  },
  premium: {
    label: 'Premium Seller',
    monthlyFeeEur: 129,
    productLimit: 25000,
    adCreditsEur: 100,
    commissionDiscountPercent: 3.0,
    prioritySupport: true,
  },
  enterprise: {
    label: 'Enterprise Seller',
    monthlyFeeEur: 349,
    productLimit: 'Unlimited',
    adCreditsEur: 400,
    commissionDiscountPercent: 5.0,
    prioritySupport: true,
  },
};

export const VENDOR_ONBOARDING_STEPS: Array<{
  key: VendorOnboardingStepKey;
  label: string;
  description: string;
}> = [
  { key: 'business_verification', label: 'Business Verification', description: 'Legal company name, registration number & tax ID' },
  { key: 'identity_verification', label: 'Identity Verification', description: 'Authorized director / beneficial owner ID' },
  { key: 'bank_verification', label: 'Bank Verification', description: 'Settlement IBAN / bank account & payout cadence' },
  { key: 'store_setup', label: 'Store Setup', description: 'Storefront slug, bio, policies & visual identity' },
  { key: 'product_upload', label: 'Product Upload', description: 'Submit products or competitive offers for review' },
  { key: 'shipping_setup', label: 'Shipping Setup', description: 'Select courier partners & SLA dispatch times' },
  { key: 'policy_acceptance', label: 'Policy Acceptance', description: 'Marketplace quality & SLA agreement sign-off' },
  { key: 'marketplace_approval', label: 'Marketplace Approval', description: 'Admin verification & live activation' },
];

const STORAGE_KEY = 'sfs_growth_marketplace_v1';

export function createInitialGrowthMarketplaceState(): GrowthMarketplaceState {
  const now = new Date().toISOString();
  return {
    cmsPages: [
      {
        pageId: 'cms_buying_guide_industrial',
        title: 'Commercial Equipment Buying Guide',
        slug: 'commercial-equipment-buying-guide',
        pageType: 'buying_guide',
        status: 'published',
        version: 1,
        seoTitle: 'Commercial Equipment Buying Guide',
        seoDescription:
          'Compare technical specifications, maintenance schedules, and wholesale pricing for commercial equipment.',
        canonicalUrl: 'https://supplies-for-sales.com/p/commercial-equipment-buying-guide',
        twitterCard: 'summary_large_image',
        blocks: [
          {
            blockId: 'blk_1',
            sectionTitle: 'Header Introduction',
            columns: 1,
            blockType: 'hero_banner',
            headline: 'Procurement Guide for Commercial & Agricultural Machinery',
            body: 'Select the right equipment capacity, power rating, and manufacturer support before placing bulk or fleet orders.',
            ctaLabel: 'Browse Catalog',
            ctaLink: '/search',
            backgroundStyle: 'dark',
          },
          {
            blockId: 'blk_2',
            sectionTitle: 'Featured Catalog Picks',
            columns: 3,
            blockType: 'product_carousel',
            headline: 'Recommended Equipment',
            body: 'Live verified catalog stock ready for dispatch across Supplies For Sales and Go-Carts.pro.',
            ctaLabel: 'Shop All Products',
            ctaLink: '/categories',
            backgroundStyle: 'white',
          },
          {
            blockId: 'blk_3',
            sectionTitle: 'Procurement FAQ',
            columns: 1,
            blockType: 'faq_accordion',
            headline: 'Frequently Asked Commercial Questions',
            body: 'How does bulk VAT invoicing work? Sign into your Business or Wholesale account to generate formal Proforma Quotations and downloadable VAT invoices.',
            backgroundStyle: 'slate',
          },
        ],
        author: 'Editorial Team',
        updatedAt: now,
      },
    ],
    workflowLogs: [],
    flashSales: [
      {
        flashId: 'flash_weekend_pro',
        title: 'Commercial Trade Deals',
        saleType: 'weekend',
        discountPercent: 15,
        stockLimit: 50,
        claimedCount: 12,
        startAt: now,
        endAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
        bannerHeadline: 'Time-limited trade pricing across featured catalog equipment',
        status: 'active',
      },
    ],
    coupons: [
      {
        couponId: 'coup_trade10',
        code: 'TRADE10',
        discountType: 'percentage',
        discountValue: 10,
        minimumSpend: 100,
        scope: 'all',
        usageCount: 0,
        usageLimit: 500,
        expiryDate: '2027-12-31',
        status: 'active',
      },
      {
        couponId: 'coup_freeship',
        code: 'FREESHIP150',
        discountType: 'free_shipping',
        discountValue: 0,
        minimumSpend: 150,
        scope: 'all',
        usageCount: 0,
        usageLimit: 1000,
        expiryDate: '2027-12-31',
        status: 'active',
      },
    ],
    campaigns: [
      {
        campaignId: 'cmp_cart_recovery',
        name: 'Automated Abandoned Cart Recovery',
        channel: 'email',
        triggerType: 'abandoned_cart',
        subjectOrHeadline: 'Your saved items are reserved',
        messageBody: 'Complete your checkout to lock in live inventory allocation and trade dispatch.',
        audienceSegment: 'Cart Abandoners (1h + 24h)',
        sentCount: 0,
        openRatePercent: 48.5,
        clickRatePercent: 14.2,
        attributedRevenueEur: 0,
        status: 'active',
        updatedAt: now,
      },
      {
        campaignId: 'cmp_sms_flash',
        name: 'VIP Flash Sale & Back-in-Stock SMS Alerts',
        channel: 'sms',
        triggerType: 'flash_sale_alert',
        subjectOrHeadline: 'SuppliesForSales VIP Alert',
        messageBody: 'Priority restock & trade pricing now live. Visit Supplies For Sales/search.',
        audienceSegment: 'VIP & Wholesale Accounts',
        sentCount: 0,
        openRatePercent: 94.0,
        clickRatePercent: 22.8,
        attributedRevenueEur: 0,
        status: 'active',
        updatedAt: now,
      },
    ],
    abTests: [
      {
        testId: 'ab_checkout_cta',
        name: 'Checkout Conversion Button & Trust Strip',
        targetElement: 'cta_button',
        variantALabel: 'Add to Cart (Blue Solid)',
        variantBLabel: 'Instant Order + Quote Option',
        trafficSplitPercent: 50,
        variantAConversions: 42,
        variantBConversions: 54,
        variantAViews: 610,
        variantBViews: 608,
        winner: 'B',
        status: 'running',
      },
    ],
    affiliates: [
      {
        affiliateId: 'aff_trade_network',
        partnerName: 'Trade Equipment Partners',
        email: 'partners@supplies-for-sales.com',
        referralCode: 'PARTNER5',
        commissionPercent: 5,
        clicks: 120,
        conversions: 6,
        salesAttributedEur: 1850,
        commissionOwedEur: 92.5,
        status: 'active',
      },
    ],
    loyaltyCampaigns: [
      {
        campaignId: 'loy_double_points',
        title: 'VIP & Wholesale 2× Points Multiplier',
        campaignType: 'multiplier',
        pointsMultiplier: 2,
        bonusPoints: 100,
        status: 'active',
      },
    ],
    seoConfig: {
      robotsTxt: `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /checkout\nDisallow: /account\nSitemap: https://supplies-for-sales.com/sitemap.xml`,
      defaultCanonicalBase: 'https://supplies-for-sales.com',
      autoProductSchema: true,
      autoBreadcrumbSchema: true,
      autoFaqSchema: true,
      autoReviewSchema: true,
      autoOrganizationSchema: true,
      internalLinkingEnabled: true,
      googleAdsConversionId: '',
      googleAdsLabel: '',
      pmaxCampaignName: 'SuppliesForSales P-Max Catalog',
      shoppingFeedEnabled: true,
      searchConsoleSiteUrl: 'https://supplies-for-sales.com',
    },
    vendors: [
      {
        vendorId: 'vendor_sfs_direct',
        businessName: 'SuppliesForSales Official Fulfilment',
        storeSlug: 'suppliesforsales-direct',
        registrationNumber: 'REG-SFS-001',
        taxNumber: 'VAT-EU-SFS-001',
        contactName: 'Marketplace Operations',
        contactEmail: 'fulfilment@supplies-for-sales.com',
        contactPhone: 'Marketplace Support Portal',
        address: 'Central Distribution Hub',
        country: 'EU / International',
        bankName: 'Commercial Clearing Account',
        bankAccountLast4: '4401',
        ibanOrRouting: 'VERIFIED-INTERNAL',
        businessProfile:
          'Official first-party Supplies For Sales fulfilment channel providing direct warranty support, consolidated B2B invoicing, and priority dispatch.',
        storePolicies: '30-day commercial return guarantee & factory warranty compliance.',
        shippingPolicies: 'Same-day dispatch on orders confirmed before 14:00 CET.',
        courierPartners: ['DHL Express', 'DPD Commercial', 'UPS Freight'],
        fulfillmentModes: ['marketplace', 'hybrid'],
        websiteAssignments: ['suppliesforsales', 'go-carts'],
        subscriptionTier: 'enterprise',
        commissionPercent: 0,
        fixedFeeEur: 0,
        payoutSchedule: 'weekly',
        onboardingCompletedSteps: [
          'business_verification',
          'identity_verification',
          'bank_verification',
          'store_setup',
          'product_upload',
          'shipping_setup',
          'policy_acceptance',
          'marketplace_approval',
        ],
        status: 'active',
        storeRating: 4.9,
        reviewCount: 148,
        orderAccuracyPercent: 99.4,
        avgDispatchHours: 8,
        returnRatePercent: 1.1,
        cancellationRatePercent: 0.4,
        responseTimeHours: 2,
        complianceScore: 100,
        healthScore: 99,
        totalRevenueEur: 0,
        pendingPayoutEur: 0,
        paidOutEur: 0,
        createdAt: now,
      },
    ],
    vendorOffers: [],
    payouts: [],
    disputes: [],
    commissionRules: [
      {
        ruleId: 'comm_standard',
        name: 'Standard Marketplace Commission',
        ruleType: 'percentage',
        percentageRate: 12,
        fixedFeeEur: 0.5,
        active: true,
      },
      {
        ruleId: 'comm_enterprise_tier',
        name: 'Enterprise Seller Reduced Commission',
        ruleType: 'tier_plan',
        targetId: 'enterprise',
        percentageRate: 7,
        fixedFeeEur: 0,
        active: true,
      },
    ],
  };
}

export function loadGrowthMarketplaceState(): GrowthMarketplaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialGrowthMarketplaceState();
    const parsed = JSON.parse(raw) as Partial<GrowthMarketplaceState>;
    const base = createInitialGrowthMarketplaceState();
    return {
      ...base,
      ...parsed,
      seoConfig: { ...base.seoConfig, ...(parsed.seoConfig || {}) },
    };
  } catch {
    return createInitialGrowthMarketplaceState();
  }
}

export function saveGrowthMarketplaceState(state: GrowthMarketplaceState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota overflow
  }
}

/**
 * Generates an XML sitemap string dynamically using live Firestore categories, brands,
 * CMS pages, vendor storefronts, and all live catalog product URLs.
 */
export function buildXmlSitemap(
  origin: string,
  products: Product[],
  categories: Array<{ slug: string }>,
  brands: Array<{ slug: string }>,
  cmsPages: CmsPageRecord[],
  vendors: MarketplaceVendor[]
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const langs = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pt', 'pl', 'sv', 'no', 'ro'] as const;
  const prefixByLang: Record<string, string> = {
    en: 'product',
    de: 'produkt',
    es: 'producto',
    fr: 'produit',
    it: 'prodotto',
    nl: 'product',
    pt: 'produto',
    pl: 'produkt',
    sv: 'produkt',
    no: 'produkt',
    ro: 'produs',
  };
  const urls: string[] = [];
  for (const lang of langs) {
    urls.push(
      `${origin}/${lang}`,
      `${origin}/${lang}/search`,
      `${origin}/${lang}/categories`,
      `${origin}/${lang}/brands`,
      `${origin}/${lang}/guides`,
      `${origin}/${lang}/articles`,
      `${origin}/${lang}/faq`,
      `${origin}/${lang}/content`,
      `${origin}/${lang}/deals`,
      `${origin}/${lang}/sellers`,
      `${origin}/${lang}/sell`
    );
    categories.slice(0, 200).forEach((c) => urls.push(`${origin}/${lang}/category/${esc(c.slug)}`));
    brands.slice(0, 200).forEach((b) => urls.push(`${origin}/${lang}/brand/${esc(b.slug)}`));
  }
  cmsPages
    .filter((p) => p.status === 'published')
    .forEach((p) => urls.push(`${origin}/en/p/${esc(p.slug)}`));
  vendors
    .filter((v) => v.status === 'active')
    .forEach((v) => urls.push(`${origin}/en/seller/${esc(v.storeSlug)}`));
  products
    .filter((p) => p.status === 'active')
    .slice(0, 5000)
    .forEach((p) => {
      const lang = p.language && prefixByLang[p.language] ? p.language : 'en';
      const cleanSlug = (p.slug || '').replace(/^(product|produkt|producto|produit|prodotto|produto|produs)-/i, '');
      urls.push(`${origin}/${lang}/${prefixByLang[lang]}-${esc(cleanSlug)}`);
    });

  const today = new Date().toISOString().slice(0, 10);
  const body = Array.from(new Set(urls))
    .map(
      (loc) =>
        `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>daily</changefreq>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>`;
}

/**
 * Builds ranked marketplace offers for a given live Firestore product:
 * includes the primary SuppliesForSales / product vendor offer plus any approved multi-seller offers.
 */
export function getRankedProductOffers(
  product: Product,
  state: GrowthMarketplaceState
): Array<
  VendorOffer & {
    badges: Array<'Best Offer' | 'Lowest Price' | 'Fastest Delivery' | 'Highest Rated Seller'>;
    effectivePrice: number;
  }
> {
  const vendorMap = new Map(state.vendors.map((v) => [v.vendorId, v]));
  const primaryVendor =
    (product.vendorId && vendorMap.get(product.vendorId)) || state.vendors[0];

  const primaryOffer: VendorOffer = {
    offerId: `off_primary_${product.productId}`,
    productId: product.productId,
    sku: product.sku,
    productName: product.productName,
    vendorId: primaryVendor?.vendorId || 'vendor_sfs_direct',
    vendorName: product.vendorName || primaryVendor?.businessName || 'SuppliesForSales Direct',
    storeSlug: product.storeSlug || primaryVendor?.storeSlug || 'suppliesforsales-direct',
    vendorRating: primaryVendor?.storeRating || 4.9,
    price: product.price,
    salePrice: product.salePrice,
    currency: product.currency || 'EUR',
    stockQuantity: product.stockQuantity,
    estimatedDeliveryDays: primaryVendor?.avgDispatchHours
      ? Math.max(1, Math.ceil(primaryVendor.avgDispatchHours / 24) + 1)
      : 2,
    fulfillmentType: product.fulfillmentType || 'marketplace',
    warrantySummary: product.warranty || 'Standard Manufacturer Coverage',
    moderationStatus: 'published',
    websiteVisibility: product.websiteVisibility || ['suppliesforsales'],
    createdAt: new Date().toISOString(),
  };

  const extraOffers = state.vendorOffers.filter(
    (o) =>
      (o.productId === product.productId || o.sku.toLowerCase() === product.sku.toLowerCase()) &&
      (o.moderationStatus === 'published' || o.moderationStatus === 'approved') &&
      o.stockQuantity > 0
  );

  const combined = [primaryOffer, ...extraOffers].map((o) => {
    const eff =
      typeof o.salePrice === 'number' && o.salePrice > 0 && o.salePrice < o.price
        ? o.salePrice
        : o.price;
    return { ...o, effectivePrice: eff, badges: [] as Array<'Best Offer' | 'Lowest Price' | 'Fastest Delivery' | 'Highest Rated Seller'> };
  });

  if (combined.length === 0) return [];

  const priced = combined.filter((o) => o.effectivePrice > 0);
  const lowestPrice = priced.length > 0 ? Math.min(...priced.map((o) => o.effectivePrice)) : 0;
  const fastestDays = Math.min(...combined.map((o) => o.estimatedDeliveryDays));
  const highestRating = Math.max(...combined.map((o) => o.vendorRating));

  // Best Offer combines lowest price + high seller rating + fastest dispatch
  let bestOfferId = combined[0].offerId;
  let bestScore = -Infinity;
  combined.forEach((o) => {
    const priceScore = lowestPrice > 0 && o.effectivePrice > 0 ? (lowestPrice / o.effectivePrice) * 50 : 25;
    const ratingScore = o.vendorRating * 8;
    const speedScore = Math.max(0, 15 - o.estimatedDeliveryDays * 2);
    const total = priceScore + ratingScore + speedScore;
    if (total > bestScore) {
      bestScore = total;
      bestOfferId = o.offerId;
    }
  });

  return combined
    .map((o) => {
      const badges: Array<'Best Offer' | 'Lowest Price' | 'Fastest Delivery' | 'Highest Rated Seller'> = [];
      if (o.offerId === bestOfferId) badges.push('Best Offer');
      if (lowestPrice > 0 && o.effectivePrice === lowestPrice) badges.push('Lowest Price');
      if (o.estimatedDeliveryDays === fastestDays) badges.push('Fastest Delivery');
      if (o.vendorRating === highestRating) badges.push('Highest Rated Seller');
      return { ...o, badges };
    })
    .sort((a, b) => (a.offerId === bestOfferId ? -1 : b.offerId === bestOfferId ? 1 : a.effectivePrice - b.effectivePrice));
}
