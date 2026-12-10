import { Timestamp } from 'firebase/firestore';

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'backorder';
export type ProductStatus =
  | 'draft'
  | 'pending_review'
  | 'active'
  | 'out_of_stock'
  | 'discontinued'
  | 'archived'
  | 'scheduled';

export interface ProductVideo {
  title: string;
  type: 'youtube' | 'hosted';
  category: 'demo' | 'install' | 'usage' | 'review';
  url: string;
}

export interface BundleItem {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
}

export interface ProductVariant {
  variantId: string;
  productId: string;
  sku: string;
  barcode?: string;
  price: number;
  salePrice?: number | null;
  stockQuantity: number;
  image?: string;
  attributes: Record<string, string>;
  status: 'active' | 'inactive';
}

export interface ProductDocument {
  docId: string;
  productId: string;
  title: string;
  docType: 'manual' | 'datasheet' | 'certificate' | 'catalogue' | 'safety' | 'warranty';
  fileUrl: string;
  createdAt?: Timestamp;
}

export interface ProductQuestion {
  questionId: string;
  productId: string;
  customerId: string;
  customerName?: string;
  category: 'product' | 'compatibility' | 'delivery' | 'installation';
  question: string;
  answer?: string;
  answeredBy?: string;
  status: 'open' | 'answered';
  createdAt?: Timestamp;
}

export interface StockMovement {
  movementId: string;
  productId: string;
  warehouseId: string;
  movementType: 'purchase_order' | 'sales_order' | 'adjustment' | 'transfer' | 'return';
  quantityDelta: number;
  referenceNumber?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface ProductTranslation {
  productName?: string;
  slug?: string;
  shortDescription?: string;
  longDescription?: string;
  highlights?: string[];
  categoryName?: string;
  warranty?: string;
  shippingInfo?: string;
  returnInfo?: string;
  seoTitle?: string;
  seoDescription?: string;
}

export interface Product {
  productId: string;
  productName: string;
  slug: string;
  sku: string;
  barcode?: string;
  brandId?: string;
  categoryId: string;
  categoryIds?: string[];
  subcategoryId?: string;
  departmentId?: string;
  productTypeId?: string;
  categoryPath?: string[];
  supplierId?: string;
  supplierSku?: string;
  supplierCost?: number | null;
  supplierLeadTime?: string;
  condition?: string;
  taxClass?: string;
  countryOfOrigin?: string;
  warranty?: string;
  shippingInfo?: string;
  returnInfo?: string;
  price: number;
  salePrice?: number | null;
  costPrice?: number | null;
  currency: string;
  shortDescription?: string;
  longDescription?: string;
  highlights?: string[];
  mainImage?: string;
  mainImageAlt?: string;
  galleryImages?: string[];
  galleryAlts?: string[];
  view360Images?: string[];
  optimizedImages?: {
    thumbnail?: string;
    category?: string;
    card?: string;
    homepage?: string;
    detail?: string;
    mobile?: string;
    retina?: string;
  };
  videos?: ProductVideo[];
  isBundle?: boolean;
  bundleDiscount?: number | null;
  bundleItems?: BundleItem[];
  relatedProductIds?: string[];
  accessoryIds?: string[];
  upsellIds?: string[];
  replacementPartIds?: string[];
  alternativeIds?: string[];
  crossSellIds?: string[];
  faqItems?: Array<{ question: string; answer: string }>;
  aiLockedFields?: string[];
  categoryName?: string;
  stockQuantity: number;
  stockStatus: StockStatus;
  weight?: number | null;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  attributes?: Record<string, string>;
  specifications?: Record<string, string>;
  tags?: string[];
  searchTokens?: string[];
  status: ProductStatus;
  publishAt?: string;
  featured?: boolean;
  bestSeller?: boolean;
  trending?: boolean;
  newArrival?: boolean;
  homepageFeatured?: boolean;
  clearance?: boolean;
  seasonal?: boolean;
  websiteId?: string;
  websiteVisibility?: string[];
  websiteCategory?: Record<string, string>;
  websiteStatus?: Record<string, ProductStatus>;
  vendorId?: string;
  vendorName?: string;
  storeSlug?: string;
  fulfillmentType?: 'marketplace' | 'vendor' | 'dropship' | 'hybrid';
  approvalStatus?: 'draft' | 'submitted' | 'pending_review' | 'approved' | 'rejected' | 'published' | 'archived';
  sponsoredPlacement?: boolean;
  averageRating?: number;
  reviewCount?: number;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  googleProductCategory?: string;
  gtin?: string;
  mpn?: string;
  published?: boolean;
  language?: string;
  languageCode?: string;
  declaredLanguage?: string;
  detectedLanguage?: string;
  languageMismatch?: boolean;
  translationGroupId?: string;
  translations?: Record<
    string,
    {
      productName?: string;
      slug?: string;
      shortDescription?: string;
      longDescription?: string;
      highlights?: string[];
      categoryName?: string;
      warranty?: string;
      shippingInfo?: string;
      returnInfo?: string;
    }
  >;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  categoryId: string;
  categoryName: string;
  slug: string;
  parentCategory?: string | null;
  level: 1 | 2 | 3 | 4;
  ancestorIds?: string[];
  fullPath?: string;
  icon?: string;
  image?: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  googleCategoryId?: string;
  featured?: boolean;
  popular?: boolean;
  sortOrder: number;
  status: 'active' | 'inactive';
  createdAt?: Timestamp;
}

export interface Brand {
  brandId: string;
  brandName: string;
  slug: string;
  logo?: string;
  banner?: string;
  description?: string;
  website?: string;
  categoryIds?: string[];
  seoTitle?: string;
  seoDescription?: string;
  featured?: boolean;
  status: 'active' | 'inactive';
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface SavedCartItem {
  productId: string;
  variantId?: string;
  variantLabel?: string;
  sku: string;
  productName: string;
  slug: string;
  mainImage?: string;
  price: number;
  salePrice?: number | null;
  currency: string;
  quantity: number;
}

export interface SavedCart {
  cartId: string;
  name: string;
  items: SavedCartItem[];
  updatedAt?: Timestamp;
}

export interface Customer {
  customerId: string;
  fullName: string;
  email: string;
  phone?: string;
  billingAddress?: Address;
  shippingAddress?: Address;
  wishlist?: string[];
  comparisonList?: string[];
  savedCarts?: string[];
  loyaltyPoints: number;
  status: 'active' | 'suspended';
  createdAt?: Timestamp;
  lastLogin?: Timestamp;
}

export interface OrderItemSnapshot {
  productId: string;
  variantId?: string;
  sku: string;
  productName: string;
  quantity: number;
  price: number;
  lineTotal: number;
  mainImage?: string;
}

export interface Order {
  orderId?: string;
  orderNumber: string;
  customerId: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  grandTotal: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  orderStatus: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  trackingNumber?: string;
  notes?: string;
  shippingAddress?: Address;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryRecord {
  inventoryId: string;
  productId: string;
  warehouseId: string;
  quantityAvailable: number;
  quantityReserved: number;
  reorderLevel: number;
  lastUpdated?: Timestamp;
}

export interface Warehouse {
  warehouseId: string;
  warehouseName: string;
  location: string;
  manager?: string;
  phone?: string;
  email?: string;
}

export interface Supplier {
  supplierId: string;
  supplierName: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  paymentTerms?: string;
  notes?: string;
  status: 'active' | 'inactive';
}

export interface PurchaseOrder {
  purchaseOrderId?: string;
  purchaseOrderNumber: string;
  supplierId: string;
  items: Array<{ sku: string; productName: string; quantity: number; unitCost: number }>;
  subtotal: number;
  tax: number;
  total: number;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  createdAt?: Timestamp;
}

export interface Quotation {
  quotationId?: string;
  quoteNumber: string;
  customerId: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  tax: number;
  total: number;
  validUntil: string;
  status: 'draft' | 'sent' | 'accepted' | 'expired' | 'converted';
  createdAt?: Timestamp;
}

export interface Invoice {
  invoiceId?: string;
  invoiceNumber: string;
  orderId: string;
  customerId: string;
  subtotal: number;
  tax: number;
  total: number;
  status: 'unpaid' | 'paid' | 'overdue' | 'void';
  dueDate: string;
  createdAt?: Timestamp;
}

export interface Review {
  reviewId: string;
  productId: string;
  customerId: string;
  customerName?: string;
  rating: number;
  title: string;
  comment: string;
  photos?: string[];
  verifiedPurchase?: boolean;
  reported?: boolean;
  reportReason?: string;
  approved: boolean;
  createdAt?: Timestamp;
}

export interface Coupon {
  couponId?: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minimumSpend: number;
  startDate?: string;
  expiryDate?: string;
  usageLimit?: number;
  status: 'active' | 'inactive';
}

export type BannerCampaignType =
  | 'category'
  | 'seasonal'
  | 'featured'
  | 'brand'
  | 'new_arrivals'
  | 'clearance'
  | 'flash_sale';

export interface Banner {
  bannerId?: string;
  title: string;
  subtitle?: string;
  image: string;
  mobileImage?: string;
  buttonText: string;
  buttonLink: string;
  campaignType?: BannerCampaignType;
  badgeText?: string;
  discountPercent?: number;
  startDate?: string;
  endDate?: string;
  sortOrder?: number;
  status: 'active' | 'inactive';
}

export interface StoreNotification {
  id: string;
  title: string;
  message: string;
  type: 'deal' | 'order' | 'stock' | 'guide';
  href: string;
  createdAt: string;
}

export interface NewsletterSubscription {
  name: string;
  email: string;
  interests: string[];
  marketingOptIn: boolean;
  subscribedAt: string;
}

export interface BlogPost {
  postId?: string;
  title: string;
  slug: string;
  featuredImage?: string;
  category?: string;
  readTimeMinutes?: number;
  content: string;
  excerpt?: string;
  seoTitle?: string;
  seoDescription?: string;
  status: 'published' | 'draft';
  publishedDate?: Timestamp;
}

export interface StoreSettings {
  companyName: string;
  supportEmail?: string;
  supportPhone?: string;
  logo?: string;
  favicon?: string;
  socialLinks?: Record<string, string>;
  seoDefaults?: {
    defaultTitle?: string;
    defaultDescription?: string;
    freeShippingThreshold?: number;
    currency?: string;
  };
  merchantCenterSettings?: {
    merchantId?: string;
    feedEnabled?: boolean;
    targetCountry?: string;
  };
  analyticsSettings?: {
    gaMeasurementId?: string;
    gtmContainerId?: string;
  };
}

export interface StaffRole {
  userId: string;
  email?: string;
  role: 'admin' | 'manager' | 'catalog' | 'warehouse' | 'support';
  permissions: string[];
  status: 'active' | 'suspended';
}

export type SortOption =
  | 'default'
  | 'relevance'
  | 'best_selling'
  | 'most_popular'
  | 'newest'
  | 'price_asc'
  | 'price_desc'
  | 'highest_rated'
  | 'most_reviewed'
  | 'alphabetical'
  | 'featured'
  | 'on_sale';

export interface ActiveFilters {
  brandIds: string[];
  minPrice?: number;
  maxPrice?: number;
  stockOnly: boolean;
  minRating?: number;
  attributes: Record<string, string[]>;
}

export interface StoreDefinition {
  websiteId: string;
  name: string;
  domain: string;
  currency: string;
}

export type ValidationIssueType =
  | 'missing_name'
  | 'missing_price'
  | 'missing_image'
  | 'missing_category'
  | 'duplicate_sku'
  | 'duplicate_product_id'
  | 'broken_image'
  | 'external_image_removed'
  | 'external_content_cleaned'
  | 'manual_review_required';

export interface ProductValidationIssue {
  productId: string;
  productName: string;
  sku: string;
  issueType: ValidationIssueType;
  detail: string;
}

export interface ProductValidationSummary {
  totalProducts: number;
  withImages: number;
  missingImages: number;
  missingPrices: number;
  missingCategories: number;
  missingNames: number;
  pendingReview: number;
  published: number;
  duplicateSkus: string[];
  duplicateProductIds: string[];
  issues: ProductValidationIssue[];
}

export interface ProductQualityScore {
  imageQuality: number;
  descriptionQuality: number;
  seoQuality: number;
  categoryQuality: number;
  specificationQuality: number;
  visibilityQuality: number;
  overallScore: number;
}

export interface ProductAuditRecord {
  productId: string;
  sku: string;
  productName: string;
  declaredLanguage: string;
  detectedLanguage: string;
  effectiveLanguage: string;
  languageMismatch: boolean;
  categoryRaw: string;
  categoryNormalized: string;
  suggestedCategory: string;
  brandName: string;
  price: number;
  hasDescription: boolean;
  shortDescriptionOnly: boolean;
  hasFirebaseImage: boolean;
  hasExternalOnlyImage: boolean;
  hasAnyImage: boolean;
  hasSpecifications: boolean;
  hasBrand: boolean;
  hasPrice: boolean;
  hasValidCategory: boolean;
  hasWebsiteAssignment: boolean;
  isPublishedInFirestore: boolean;
  isVisibleOnWebsite: boolean;
  isSearchable: boolean;
  isDuplicate: boolean;
  hasExternalLinks: boolean;
  readyForPublishing: boolean;
  needsReview: boolean;
  hiddenReasons: string[];
  errorFlags: string[];
  quality: ProductQualityScore;
}

export interface FirestoreCatalogAuditReport {
  generatedAt: string;
  databaseTarget: string;
  collectionName: string;
  totalInFirestore: number;
  totalPublishedInFirestore: number;
  totalVisibleOnWebsite: number;
  totalReadyForPublishing: number;
  missingDescriptions: number;
  shortDescriptionsOnly: number;
  missingImages: number;
  externalOnlyImages: number;
  brokenImages: number;
  missingCategories: number;
  stagingOrUncategorized: number;
  missingPrices: number;
  missingSpecifications: number;
  missingBrands: number;
  duplicateProducts: number;
  inactiveProducts: number;
  failingVisibilityRules: number;
  excludedFromSearch: number;
  notAssignedToWebsite: number;
  languageMismatches: number;
  externalLinksDetected: number;
  averageQualityScore: number;
  byLanguage: Record<string, number>;
  byDeclaredLanguage: Record<string, number>;
  byWebsite: Record<string, number>;
  records: ProductAuditRecord[];
}
