import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Flag,
  GitCompare,
  Heart,
  HelpCircle,
  Maximize2,
  MessageSquare,
  Package,
  PlayCircle,
  RotateCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, uploadToStorage } from '../firebase';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs, type BreadcrumbItem } from '../components/Breadcrumbs';
import { ProductDetailLoadingSkeleton } from '../components/CatalogWaitingViews';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import {
  CategorizedSpecificationTables,
  DedicatedFulfillmentPanels,
  LongDescriptionTenSections,
  ProductDropdownAccordions,
  ProductHighlightCardsGrid,
  ShortDescriptionBuyingSummary,
} from '../components/ProductDescriptionViews';
import { TrustBar } from '../components/TrustBar';
import { buildManagedProductDescription } from '../lib/productDescriptionEngine';
import {
  pushRecentlyViewedId,
  trackEcommerceEvent,
  updateSeoMeta,
} from '../lib/analytics';
import { getLocalizedProductCopy } from '../lib/catalogEnrichment';
import {
  buildStructuredProductPresentation,
  loadContentEnhancementConfig,
} from '../lib/productPresentation';
import {
  formatCurrency,
  getCategoryBreadcrumbs,
  getCategoryRouteUrl,
  getEffectivePrice,
} from '../lib/catalogUtils';
import {
  isProductVisibleOnWebsite,
  normalizeFirestoreProduct,
} from '../lib/catalogNormalizer';
import {
  isApprovedFirebaseDocumentUrl,
  isApprovedFirebaseImageUrl,
  sanitizeProductText,
} from '../lib/contentSanitizer';
import {
  getRankedProductOffers,
  loadGrowthMarketplaceState,
} from '../lib/growthMarketplaceStore';
import {
  ALL_LANGUAGE_CODES,
  buildLocalizedProductPath,
  getUiText,
  translateCategoryName,
} from '../lib/i18n';
import { compressImageToWebP } from '../lib/imageOptimizer';
import { recordProductEngagementTelemetry } from '../lib/revenueIntelligenceEngine';
import type {
  Product,
  ProductDocument,
  ProductQuestion,
  ProductVariant,
  Review,
} from '../types/ecommerce';

function toYouTubeEmbedUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) return rawUrl;
      if (u.pathname.startsWith('/shorts/')) {
        const id = u.pathname.split('/')[2];
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }
      const v = u.searchParams.get('v');
      return v ? `https://www.youtube.com/embed/${v}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function ProductDetailPage({ slug }: { slug: string }) {
  const {
    user,
    signIn,
    language,
    catalogLoading,
    activeWebsiteId,
    activeDb,
    activeProductsCollection,
    allProducts,
    products,
    categories,
    categoryMap,
    brandMap,
    cmsState,
    customerOrders,
    addToCart,
    wishlistIds,
    toggleWishlist,
    compareIds,
    toggleCompare,
    navigate,
  } = useStore();
  const t = getUiText(language);

  const cachedProduct = useMemo(() => {
    const matchFn = (p: Product) =>
      p.slug === slug ||
      p.productId === slug ||
      Object.values(p.translations || {}).some((tr) => tr?.slug === slug);
    return products.find(matchFn) || allProducts.find(matchFn);
  }, [products, allProducts, slug]);
  const [directProduct, setDirectProduct] = useState<Product | null>(null);
  const [directLookupDone, setDirectLookupDone] = useState(false);

  useEffect(() => {
    if (cachedProduct) {
      setDirectProduct(null);
      setDirectLookupDone(true);
      return;
    }
    let cancelled = false;
    setDirectLookupDone(false);
    (async () => {
      try {
        const slugQ = query(
          collection(activeDb, activeProductsCollection),
          where('slug', '==', slug),
          limit(3)
        );
        const snap = await getDocs(slugQ);
        if (!cancelled && !snap.empty) {
          const match = snap.docs
            .map((d) => normalizeFirestoreProduct(d.id, d.data()).product)
            .find((p) => isProductVisibleOnWebsite(p, activeWebsiteId));
          if (match) {
            setDirectProduct(match);
            setDirectLookupDone(true);
            return;
          }
        }
        const byId = await getDoc(doc(activeDb, activeProductsCollection, slug));
        if (!cancelled && byId.exists()) {
          const norm = normalizeFirestoreProduct(byId.id, byId.data()).product;
          if (isProductVisibleOnWebsite(norm, activeWebsiteId)) {
            setDirectProduct(norm);
          }
        }
      } catch {
        // fallback gracefully if offline or not found
      } finally {
        if (!cancelled) setDirectLookupDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, cachedProduct, activeWebsiteId, activeDb, activeProductsCollection]);

  const product = cachedProduct || directProduct || undefined;

  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [documents, setDocuments] = useState<ProductDocument[]>([]);
  const [questions, setQuestions] = useState<ProductQuestion[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [view360Active, setView360Active] = useState(false);
  const [frame360Idx, setFrame360Idx] = useState(0);
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [pinchScale, setPinchScale] = useState(1);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [lightboxScale, setLightboxScale] = useState(1);
  const touchStartX = useRef<number | null>(null);
  const pinchStartDist = useRef<number | null>(null);
  const drag360StartX = useRef<number | null>(null);

  const [quantity, setQuantity] = useState(1);
  const [quoteNotice, setQuoteNotice] = useState('');
  const [bundleAdded, setBundleAdded] = useState(false);

  const [similarTab, setSimilarTab] = useState<'all' | 'upsell' | 'accessories' | 'parts'>('all');

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewPhotos, setReviewPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [reviewNotice, setReviewNotice] = useState('');
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const [qaSearch, setQaSearch] = useState('');
  const [qaCategoryFilter, setQaCategoryFilter] = useState<string>('all');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionCat, setNewQuestionCat] = useState<ProductQuestion['category']>('product');
  const [qaNotice, setQaNotice] = useState('');
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({
    acc_overview: true,
    acc_specs: true,
    acc_package: true,
  });
  const enhancementConfig = useMemo(() => loadContentEnhancementConfig(), []);

  useEffect(() => {
    if (!product) return;
    setSelectedImageIdx(0);
    setBrokenUrls({});
    setView360Active(false);
    setFrame360Idx(0);
    setZoomActive(false);
    setQuantity(1);
    setSelectedVariant(null);
    setQuoteNotice('');
    setBundleAdded(false);

    pushRecentlyViewedId(product.productId);
    recordProductEngagementTelemetry({
      productId: product.productId,
      sku: product.sku,
      event: 'view',
    });
    trackEcommerceEvent('view_item', {
      currency: product.currency || 'EUR',
      value: getEffectivePrice(product),
      items: [{ item_id: product.sku, item_name: product.productName }],
    });

    const cat = categoryMap.get(product.categoryId);
    const brand = product.brandId ? brandMap.get(product.brandId) : undefined;
    const canonicalProductPath = buildLocalizedProductPath(
      language,
      product.translations?.[language]?.slug || product.slug
    );
    const alternatePaths: Record<string, string> = {};
    for (const code of ALL_LANGUAGE_CODES) {
      const sibling = allProducts.find(
        (p) =>
          (p.language || 'en').toLowerCase().slice(0, 2) === code &&
          ((product.translationGroupId && p.translationGroupId === product.translationGroupId) ||
            (product.sku && p.sku === product.sku))
      );
      const targetSlug =
        sibling?.translations?.[code]?.slug ||
        sibling?.slug ||
        product.translations?.[code]?.slug ||
        product.slug;
      alternatePaths[code] = buildLocalizedProductPath(code, targetSlug);
    }

    updateSeoMeta({
      title: product.seoTitle || `${product.productName}`,
      description:
        product.seoDescription ||
        product.shortDescription ||
        `Buy ${product.productName} (SKU ${product.sku}).`,
      canonicalPath: canonicalProductPath,
      language,
      alternatePaths,
      image: product.mainImage || product.galleryImages?.[0],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.productName,
        sku: product.sku,
        mpn: product.mpn || product.sku,
        gtin13: product.barcode || product.gtin || undefined,
        image: product.mainImage ? [product.mainImage] : undefined,
        description: product.shortDescription || product.longDescription || '',
        brand: brand ? { '@type': 'Brand', name: brand.brandName } : undefined,
        category: cat?.categoryName,
        offers: {
          '@type': 'Offer',
          priceCurrency: product.currency || 'EUR',
          price: getEffectivePrice(product).toFixed(2),
          itemCondition:
            (product.condition || 'New').toLowerCase() === 'refurbished'
              ? 'https://schema.org/RefurbishedCondition'
              : (product.condition || 'New').toLowerCase() === 'used'
              ? 'https://schema.org/UsedCondition'
              : 'https://schema.org/NewCondition',
          availability:
            product.stockQuantity > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
        },
        ...(product.reviewCount && product.reviewCount > 0
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: (product.averageRating || 5).toFixed(1),
                reviewCount: product.reviewCount,
              },
            }
          : {}),
      },
    });
  }, [product, categoryMap, brandMap, language, allProducts]);

  useEffect(() => {
    if (!product) return;

    const varQ = query(
      collection(activeDb, activeProductsCollection, product.productId, 'variants'),
      where('status', '==', 'active'),
      limit(50)
    );
    const unsubVars = onSnapshot(
      varQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as ProductVariant), variantId: d.id }));
        setVariants(list);
        if (list.length > 0) {
          setSelectedVariant((prev) =>
            prev ? list.find((v) => v.variantId === prev.variantId) || list[0] : list[0]
          );
        } else {
          setSelectedVariant(null);
        }
      },
      () => setVariants([])
    );

    const docQ = query(
      collection(activeDb, activeProductsCollection, product.productId, 'documents'),
      limit(20)
    );
    const unsubDocs = onSnapshot(
      docQ,
      (snap) => {
        setDocuments(snap.docs.map((d) => ({ ...(d.data() as ProductDocument), docId: d.id })));
      },
      () => setDocuments([])
    );

    const qQ = query(
      collection(activeDb, activeProductsCollection, product.productId, 'questions'),
      limit(50)
    );
    const unsubQs = onSnapshot(
      qQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as ProductQuestion), questionId: d.id }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setQuestions(list);
      },
      () => setQuestions([])
    );

    const revQ = query(
      collection(db, 'reviews'),
      where('productId', '==', product.productId),
      where('approved', '==', true),
      limit(50)
    );
    const unsubRevs = onSnapshot(
      revQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as Review), reviewId: d.id }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setReviews(list);
      },
      () => setReviews([])
    );

    return () => {
      unsubVars();
      unsubDocs();
      unsubQs();
      unsubRevs();
    };
  }, [product, activeDb, activeProductsCollection]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.productId, p])),
    [products]
  );

  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    if (!product) return [{ label: 'Product' }];
    const leafCatId =
      product.websiteCategory?.[activeWebsiteId] ||
      product.productTypeId ||
      product.departmentId ||
      product.subcategoryId ||
      product.categoryId;
    const cat = categoryMap.get(leafCatId) || categoryMap.get(product.categoryId);
    const trail = getCategoryBreadcrumbs(cat, categoryMap).map((c) => ({
      label: translateCategoryName(c.categoryId, c.categoryName, language),
      href: getCategoryRouteUrl(c, categoryMap),
    }));
    const locTitle = getLocalizedProductCopy(
      product,
      language,
      categoryMap.get(product.categoryId)?.categoryName
    ).productName;
    return [...trail, { label: locTitle }];
  }, [product, categoryMap, activeWebsiteId, language]);

  const frequentlyBoughtTogether = useMemo(() => {
    if (!product) return [];
    const explicitIds = [
      ...(product.bundleItems?.map((b) => b.productId) || []),
      ...(product.accessoryIds || []),
    ];
    const resolved = explicitIds
      .map((id) => productMap.get(id))
      .filter((p): p is Product => Boolean(p && p.productId !== product.productId));
    if (resolved.length >= 2) return resolved.slice(0, 3);
    const fallback = products.filter(
      (p) =>
        p.productId !== product.productId &&
        !resolved.some((r) => r.productId === p.productId) &&
        (p.brandId === product.brandId || p.bestSeller)
    );
    return [...resolved, ...fallback].slice(0, 3);
  }, [products, product, productMap]);

  const similarCollections = useMemo(() => {
    if (!product) {
      return { all: [] as Product[], upsell: [] as Product[], accessories: [] as Product[], parts: [] as Product[] };
    }
    const resolveList = (ids?: string[]) =>
      (ids || [])
        .map((id) => productMap.get(id))
        .filter((p): p is Product => Boolean(p && p.productId !== product.productId));

    const explicitRelated = resolveList(product.relatedProductIds);
    const upsell = resolveList(product.upsellIds);
    const accessories = resolveList(product.accessoryIds);
    const parts = resolveList(product.replacementPartIds);

    const catFallback = products.filter(
      (p) =>
        p.productId !== product.productId &&
        (p.categoryId === product.categoryId || p.subcategoryId === product.subcategoryId)
    );

    const mergedAll = Array.from(
      new Map(
        [...explicitRelated, ...upsell, ...accessories, ...parts, ...catFallback].map((p) => [
          p.productId,
          p,
        ])
      ).values()
    ).slice(0, 8);

    return { all: mergedAll, upsell, accessories, parts };
  }, [products, product, productMap]);

  const relatedCategories = useMemo(() => {
    if (!product) return [];
    const ids = new Set<string>(product.categoryPath || [product.categoryId]);
    const siblingAndChild = categories.filter(
      (c) =>
        c.status === 'active' &&
        (ids.has(c.categoryId) ||
          c.parentCategory === product.categoryId ||
          (product.subcategoryId && c.parentCategory === product.subcategoryId))
    );
    return siblingAndChild.slice(0, 12);
  }, [categories, product]);

  const filteredQuestions = useMemo(() => {
    const q = qaSearch.trim().toLowerCase();
    return questions.filter((item) => {
      if (qaCategoryFilter !== 'all' && item.category !== qaCategoryFilter) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        (item.answer || '').toLowerCase().includes(q)
      );
    });
  }, [questions, qaSearch, qaCategoryFilter]);

  const contextualCmsFaqs = useMemo(() => {
    if (!product) return [];
    return (cmsState.faqs || [])
      .filter(
        (f) =>
          f.language === language &&
          f.status === 'published' &&
          ((f.scope === 'product' && f.targetId === product.productId) ||
            (f.scope === 'category' && f.targetId === product.categoryId) ||
            (f.scope === 'brand' && product.brandId && f.targetId === product.brandId) ||
            f.scope === 'shipping' ||
            f.scope === 'warranty' ||
            f.scope === 'returns')
      )
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .slice(0, 6);
  }, [cmsState.faqs, language, product]);

  const isVerifiedBuyer = useMemo(() => {
    if (!product || !user) return false;
    return customerOrders.some((ord) =>
      ord.items.some((item) => item.productId === product.productId)
    );
  }, [customerOrders, product, user]);

  const bundleComputedStock = useMemo(() => {
    if (!product?.isBundle || !product.bundleItems?.length) return null;
    const counts = product.bundleItems.map((bi) => {
      const comp = productMap.get(bi.productId);
      if (!comp) return product.stockQuantity;
      return Math.floor(comp.stockQuantity / Math.max(1, bi.quantity));
    });
    return Math.min(product.stockQuantity, ...counts);
  }, [product, productMap]);

  if (!product) {
    if (!directLookupDone || catalogLoading) {
      return <ProductDetailLoadingSkeleton />;
    }
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-12 space-y-6">
        <Breadcrumbs items={[{ label: 'Product Not Found' }]} />
        <div className="border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h1 className="text-xl font-bold text-slate-900">Product not found</h1>
          <p className="text-sm text-slate-500">
            This product may be in draft, scheduled, archived, or not yet published in Firestore.
          </p>
          <button
            type="button"
            onClick={() => navigate('/search')}
            className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            {t.browseCatalog}
          </button>
        </div>
      </div>
    );
  }

  const brand = product.brandId ? brandMap.get(product.brandId) : undefined;
  const rawCatName = categoryMap.get(product.categoryId)?.categoryName;
  const rawSubCatName = product.subcategoryId
    ? categoryMap.get(product.subcategoryId)?.categoryName
    : undefined;
  const localizedCopy = getLocalizedProductCopy(product, language, rawCatName, rawSubCatName);
  const structuredPresentation = buildStructuredProductPresentation(
    product,
    localizedCopy,
    brand?.brandName || product.brandId || 'Verified Brand',
    localizedCopy.localizedCategoryName || rawCatName || product.categoryId,
    localizedCopy.localizedSubcategoryName || rawSubCatName || '',
    language,
    enhancementConfig
  );
  const managedDescription = buildManagedProductDescription({
    product,
    localizedCopy,
    brandName: brand?.brandName || '',
    categoryName: localizedCopy.localizedCategoryName || rawCatName || '',
    subcategoryName: localizedCopy.localizedSubcategoryName || rawSubCatName || '',
  });

  const activeSku = selectedVariant?.sku || product.sku;
  const activeBarcode = selectedVariant?.barcode || product.barcode || product.gtin;
  const basePrice = selectedVariant ? selectedVariant.price : product.price;
  const rawSalePrice = selectedVariant ? selectedVariant.salePrice : product.salePrice;
  const effectivePrice =
    typeof rawSalePrice === 'number' && rawSalePrice > 0 && rawSalePrice < basePrice
      ? rawSalePrice
      : basePrice;
  const activeStockQty = selectedVariant
    ? selectedVariant.stockQuantity
    : bundleComputedStock !== null
    ? bundleComputedStock
    : product.stockQuantity;
  const outOfStock =
    (!selectedVariant && product.stockStatus === 'out_of_stock') || activeStockQty <= 0;

  const images = Array.from(
    new Set(
      [
        selectedVariant?.image,
        product.optimizedImages?.retina ||
          product.optimizedImages?.detail ||
          product.mainImage,
        ...(product.galleryImages || []),
      ].filter((u): u is string => Boolean(u && isApprovedFirebaseImageUrl(u)))
    )
  );
  const imageAlts = images.map((url, i) => {
    if (url === product.mainImage && product.mainImageAlt) return product.mainImageAlt;
    const gIdx = (product.galleryImages || []).indexOf(url);
    if (gIdx >= 0 && product.galleryAlts?.[gIdx]) return product.galleryAlts[gIdx];
    return `${product.productName} view ${i + 1}`;
  });
  const activeImage = images[selectedImageIdx] || images[0] || '';
  const frames360 = (product.view360Images || []).filter((u) => isApprovedFirebaseImageUrl(u));
  const active360Image = frames360[frame360Idx] || frames360[0] || activeImage;

  const approvedDocuments = useMemo(
    () =>
      documents
        .filter((d) => isApprovedFirebaseDocumentUrl(d.fileUrl))
        .map((d) => ({
          ...d,
          title: sanitizeProductText(d.title).cleaned || `${product.productName} ${d.docType}`,
        })),
    [documents, product.productName]
  );

  const marketplaceOffers = useMemo(
    () => getRankedProductOffers(product, loadGrowthMarketplaceState()),
    [product]
  );

  const fbtTotal =
    effectivePrice +
    frequentlyBoughtTogether.reduce((sum, item) => sum + getEffectivePrice(item), 0);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4 - reviewPhotos.length);
    if (files.length === 0) return;
    if (!user?.emailVerified) {
      await signIn();
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const compressed = await compressImageToWebP(file, 1280, 0.82);
        const url = await uploadToStorage('reviews', compressed, user.uid);
        uploadedUrls.push(url);
      }
      setReviewPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 4));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.emailVerified) {
      await signIn();
      return;
    }
    const reviewId = `rev_${Date.now()}_${user.uid.slice(0, 6)}`;
    try {
      await setDoc(doc(db, 'reviews', reviewId), {
        reviewId,
        productId: product.productId,
        customerId: user.uid,
        customerName: user.displayName || user.email?.split('@')[0] || 'Customer',
        rating: reviewRating,
        title: reviewTitle.trim(),
        comment: reviewComment.trim(),
        ...(reviewPhotos.length > 0 ? { photos: reviewPhotos } : {}),
        verifiedPurchase: isVerifiedBuyer,
        reported: false,
        approved: false,
        createdAt: serverTimestamp(),
      });
      setReviewTitle('');
      setReviewComment('');
      setReviewPhotos([]);
      setReviewNotice('Thank you! Your review was submitted and is awaiting moderation.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
    }
  };

  const handleReportReview = async (reviewId: string) => {
    if (!user?.emailVerified) {
      await signIn();
      return;
    }
    if (!reportReason.trim()) return;
    try {
      await updateDoc(doc(db, 'reviews', reviewId), {
        reported: true,
        reportReason: reportReason.trim(),
      });
      setReportingReviewId(null);
      setReportReason('');
      setReviewNotice('Review flagged for moderator audit.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
    }
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.emailVerified) {
      await signIn();
      return;
    }
    if (newQuestionText.trim().length < 3) return;
    const questionId = `q_${Date.now()}_${user.uid.slice(0, 6)}`;
    try {
      await setDoc(doc(activeDb, activeProductsCollection, product.productId, 'questions', questionId), {
        questionId,
        productId: product.productId,
        customerId: user.uid,
        customerName: user.displayName || user.email?.split('@')[0] || 'Customer',
        category: newQuestionCat,
        question: newQuestionText.trim(),
        status: 'open',
        createdAt: serverTimestamp(),
      });
      setNewQuestionText('');
      setQaNotice('Your question has been posted for our product specialists.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `products/${product.productId}/questions/${questionId}`
      );
    }
  };

  const handleRequestQuote = async () => {
    if (!user?.emailVerified) {
      await signIn();
      return;
    }
    const quoteId = `qt_${Date.now()}`;
    const lineTotal = Number((effectivePrice * quantity).toFixed(2));
    const tax = Number((lineTotal * 0.08).toFixed(2));
    try {
      await setDoc(doc(db, 'quotations', quoteId), {
        quoteNumber: `QT-${Date.now().toString().slice(-6)}`,
        customerId: user.uid,
        items: [
          {
            productId: product.productId,
            ...(selectedVariant ? { variantId: selectedVariant.variantId } : {}),
            sku: activeSku,
            productName: product.productName,
            quantity,
            price: effectivePrice,
            lineTotal,
          },
        ],
        subtotal: lineTotal,
        tax,
        total: Number((lineTotal + tax).toFixed(2)),
        validUntil: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        status: 'draft',
        createdAt: serverTimestamp(),
      });
      setQuoteNotice('Quotation created! View it under Quotations & Invoices.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `quotations/${quoteId}`);
    }
  };

  const activeSimilarList =
    similarTab === 'upsell'
      ? similarCollections.upsell
      : similarTab === 'accessories'
      ? similarCollections.accessories
      : similarTab === 'parts'
      ? similarCollections.parts
      : similarCollections.all;

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-8 py-2.5 sm:py-4 pb-24 space-y-8 sm:space-y-12">
      {/* 1. BREADCRUMBS */}
      <Breadcrumbs items={breadcrumbs} />

      {/* TOP PRODUCT HERO: 2. IMAGES | 3. PRODUCT INFO | 4. PRICING | 5. ADD TO CART | 6. DELIVERY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
        {/* 2. PRODUCT IMAGES (Firebase Only · Swipe Gallery · Pinch Zoom · Fullscreen · All Firestore Images) */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-3">
          <div
            className="relative aspect-[4/3] bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden flex items-center justify-center p-4 sm:p-6 select-none touch-pan-y"
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchStartDist.current = Math.hypot(dx, dy);
                touchStartX.current = null;
              } else if (e.touches.length === 1) {
                touchStartX.current = e.touches[0].clientX;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchStartDist.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const nextScale = Math.min(3, Math.max(1, Number((dist / pinchStartDist.current).toFixed(2))));
                setPinchScale(nextScale);
              }
            }}
            onTouchEnd={(e) => {
              if (pinchStartDist.current && e.touches.length < 2) {
                pinchStartDist.current = null;
                if (pinchScale < 1.15) setPinchScale(1);
                return;
              }
              if (touchStartX.current === null || images.length <= 1 || view360Active || pinchScale > 1.05) return;
              const delta = e.changedTouches[0].clientX - touchStartX.current;
              if (delta < -40) setSelectedImageIdx((i) => (i + 1) % images.length);
              if (delta > 40) setSelectedImageIdx((i) => (i - 1 + images.length) % images.length);
              touchStartX.current = null;
            }}
            onMouseMove={(e) => {
              if (!zoomActive || view360Active) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * 100;
              const y = ((e.clientY - rect.top) / rect.height) * 100;
              setZoomOrigin({ x, y });
            }}
            onPointerDown={(e) => {
              if (view360Active && frames360.length > 1) {
                drag360StartX.current = e.clientX;
              }
            }}
            onPointerMove={(e) => {
              if (view360Active && drag360StartX.current !== null && frames360.length > 1) {
                const delta = e.clientX - drag360StartX.current;
                if (Math.abs(delta) >= 18) {
                  const step = delta > 0 ? 1 : -1;
                  setFrame360Idx((idx) => (idx + step + frames360.length) % frames360.length);
                  drag360StartX.current = e.clientX;
                }
              }
            }}
            onPointerUp={() => {
              drag360StartX.current = null;
            }}
          >
            {view360Active && frames360.length > 0 ? (
              <ProductImage
                sources={[active360Image, ...frames360]}
                alt={`${product.productName} 360 degree view`}
                iconSize="lg"
                draggable={false}
                className="max-h-full max-w-full object-contain cursor-grab active:cursor-grabbing"
              />
            ) : (
              <ProductImage
                product={product}
                sources={activeImage ? [activeImage, ...images] : images}
                preferredSize="retina"
                alt={imageAlts[selectedImageIdx] || product.productName}
                iconSize="lg"
                loading="eager"
                onClick={() => {
                  if (pinchScale > 1.05) {
                    setPinchScale(1);
                    return;
                  }
                  if (!zoomActive && activeImage) {
                    setLightboxScale(1);
                    setLightboxImage(activeImage);
                  }
                }}
                style={
                  pinchScale > 1.01
                    ? { transform: `scale(${pinchScale})` }
                    : zoomActive
                    ? {
                        transform: 'scale(1.9)',
                        transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                      }
                    : undefined
                }
                className={`max-h-full max-w-full object-contain transition-transform duration-150 ${
                  zoomActive || pinchScale > 1.01 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              />
            )}

            {/* Image Counter Indicator */}
            {images.length > 1 && !view360Active && (
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[11px] font-mono-tabular font-semibold">
                {selectedImageIdx + 1} / {images.length}
              </div>
            )}
            {pinchScale > 1.05 && (
              <button
                type="button"
                onClick={() => setPinchScale(1)}
                className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-semibold"
              >
                Reset Zoom ({pinchScale.toFixed(1)}x)
              </button>
            )}

            {/* Gallery Toolbar */}
            <div className="absolute top-3 right-3 flex items-center gap-1.5">
              {frames360.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setView360Active((v) => !v);
                    setZoomActive(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
                    view360Active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>360°</span>
                </button>
              )}
              {activeImage && !view360Active && (
                <>
                  <button
                    type="button"
                    aria-label="Toggle zoom"
                    onClick={() => setZoomActive((z) => !z)}
                    className={`p-2 rounded-lg border ${
                      zoomActive
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Open fullscreen viewer"
                    onClick={() => setLightboxImage(activeImage)}
                    className="p-2 bg-white/95 text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-lg"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {images.length > 1 && !view360Active && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() =>
                    setSelectedImageIdx((i) => (i - 1 + images.length) % images.length)
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-white/90 hover:bg-white border border-slate-200 rounded-full text-slate-700 shadow-sm"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => setSelectedImageIdx((i) => (i + 1) % images.length)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-white/90 hover:bg-white border border-slate-200 rounded-full text-slate-700 shadow-sm"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {view360Active && frames360.length > 1 && (
            <div className="flex items-center gap-3 px-2">
              <span className="text-xs font-medium text-slate-600">Drag image or scrub angle</span>
              <input
                type="range"
                min={0}
                max={frames360.length - 1}
                value={frame360Idx}
                onChange={(e) => setFrame360Idx(Number(e.target.value))}
                className="flex-1 accent-blue-600"
              />
              <span className="text-xs font-mono-tabular text-slate-500">
                {frame360Idx + 1}/{frames360.length}
              </span>
            </div>
          )}

          {images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {images.map((imgUrl, idx) =>
                brokenUrls[imgUrl] ? null : (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => {
                      setView360Active(false);
                      setSelectedImageIdx(idx);
                    }}
                    className={`w-20 h-20 rounded-xl border bg-slate-50 p-1.5 shrink-0 overflow-hidden ${
                      !view360Active && selectedImageIdx === idx
                        ? 'border-blue-600 ring-2 ring-blue-600/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={imageAlts[idx]}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenUrls((prev) => ({ ...prev, [imgUrl]: true }))
                      }
                      className="w-full h-full object-contain"
                    />
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* RIGHT BUY MODULE (Mobile-First Order: Title -> Price & Availability -> Short Description & Quick Specs -> Add To Cart + Buy Now) */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 lg:p-8 space-y-5">
          {/* 3. PRODUCT TITLE & META */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              {brand ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate(`/brand/${brand.slug}`)}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    {brand.brandName}
                  </button>
                  <span>·</span>
                </>
              ) : (
                <>
                  <span className="font-medium text-slate-600">
                    {product.brandId ? product.brandId : 'Unknown Brand'}
                  </span>
                  <span>·</span>
                </>
              )}
              <span className="font-mono-tabular">SKU {activeSku}</span>
              {activeBarcode && (
                <>
                  <span>·</span>
                  <span className="font-mono-tabular">UPC/EAN {activeBarcode}</span>
                </>
              )}
              {localizedCopy.condition && (
                <>
                  <span>·</span>
                  <span>{localizedCopy.condition}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 leading-tight">
              {localizedCopy.productName}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                <span className="font-semibold text-slate-900 tabular-nums">
                  {(product.averageRating || 5).toFixed(1)}
                </span>
                <span>({reviews.length || product.reviewCount || 0} reviews)</span>
              </div>
              {questions.length > 0 && (
                <>
                  <span>·</span>
                  <a href="#product-qa" className="text-blue-600 hover:underline">
                    {questions.length} Q&amp;A
                  </a>
                </>
              )}
            </div>
          </div>

          {/* 4. PRICE & AVAILABILITY (Immediately visible below Images & Title on mobile) */}
          <div className="py-3.5 border-y border-slate-100 space-y-1">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-bold text-slate-900 font-mono-tabular">
                  {effectivePrice > 0
                    ? formatCurrency(effectivePrice, product.currency || 'EUR')
                    : t.quoteAvailable}
                </span>
                {rawSalePrice && rawSalePrice < basePrice && (
                  <span className="text-sm sm:text-base text-slate-400 line-through font-mono-tabular">
                    {formatCurrency(basePrice, product.currency)}
                  </span>
                )}
              </div>
              <span
                className={`text-xs sm:text-sm font-semibold shrink-0 ${
                  outOfStock ? 'text-red-700' : 'text-teal-700'
                }`}
              >
                {outOfStock
                  ? t.outOfStock
                  : activeStockQty <= 5
                  ? `${t.lowStock} (${activeStockQty})`
                  : `${activeStockQty} ${t.unitsReady}`}
              </span>
            </div>
            <div className="text-xs text-slate-500">
              {rawSalePrice && rawSalePrice < basePrice
                ? `Save ${formatCurrency(basePrice - rawSalePrice, product.currency)} · `
                : ''}
              {localizedCopy.taxClass}
            </div>
          </div>

          {/* 5. DETAILED SHORT DESCRIPTION & QUICK SPECIFICATIONS (Priority near top) */}
          <ShortDescriptionBuyingSummary managed={managedDescription} />

          {/* Dynamic Variants Selector */}
          {variants.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-700">
                Select Configuration / Variant
              </div>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const label = Object.entries(v.attributes || {})
                    .map(([k, val]) => `${k}: ${val}`)
                    .join(' · ') || v.sku;
                  const active = selectedVariant?.variantId === v.variantId;
                  return (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => {
                        setSelectedVariant(v);
                        if (v.image) setSelectedImageIdx(0);
                      }}
                      className={`min-h-[44px] px-3 py-2 text-xs rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <div>{label}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        {formatCurrency(
                          v.salePrice && v.salePrice < v.price ? v.salePrice : v.price,
                          product.currency
                        )}
                        {' · '}
                        {v.stockQuantity > 0 ? `${v.stockQuantity} in stock` : 'Out of stock'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bundle Contents */}
          {product.isBundle && product.bundleItems && product.bundleItems.length > 0 && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">
                Bundle Includes
                {product.bundleDiscount ? ` · Save ${product.bundleDiscount}%` : ''}
              </div>
              <ul className="space-y-1 text-xs text-slate-600">
                {product.bundleItems.map((bi, idx) => (
                  <li key={`${bi.productId}-${idx}`} className="flex justify-between">
                    <span>
                      {bi.quantity}x {bi.productName}
                    </span>
                    <span className="font-mono-tabular text-slate-400">{bi.sku}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 6. ADD TO CART & BUY NOW (Large Mobile Touch CTAs) */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center border border-slate-200 rounded-xl shrink-0">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="min-w-[44px] min-h-[48px] text-base font-semibold text-slate-700 hover:bg-slate-50"
                >
                  -
                </button>
                <span className="px-3 text-sm font-semibold font-mono-tabular">{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="min-w-[44px] min-h-[48px] text-base font-semibold text-slate-700 hover:bg-slate-50"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={() => addToCart(product, quantity, selectedVariant || undefined)}
                className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold rounded-xl transition-all"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{outOfStock ? t.outOfStock : t.addToCart}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                addToCart(product, quantity, selectedVariant || undefined);
                navigate('/checkout');
              }}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 bg-slate-900 hover:bg-slate-800 active:scale-[0.99] disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold rounded-xl transition-all"
            >
              <span>{outOfStock ? t.unavailable : 'Buy Now · Express Checkout'}</span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => toggleWishlist(product.productId)}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border rounded-xl transition-colors ${
                  wishlistIds.includes(product.productId)
                    ? 'border-red-500 text-red-600 bg-red-50'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Heart className="w-3.5 h-3.5" />
                <span>{t.wishlist}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(product.productId)}
                className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border rounded-xl transition-colors ${
                  compareIds.includes(product.productId)
                    ? 'border-blue-600 text-blue-600 bg-blue-50'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>{t.compare}</span>
              </button>
              <button
                type="button"
                onClick={handleRequestQuote}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t.quote}</span>
              </button>
            </div>
            {quoteNotice && <p className="text-xs text-teal-700 font-medium">{quoteNotice}</p>}
          </div>

          {/* 6. DELIVERY INFORMATION */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-900">{t.shippingDispatch}</div>
                <div>
                  {localizedCopy.shippingInfo || product.shippingInfo}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-900">{t.warrantyReturns}</div>
                <div>
                  {localizedCopy.warranty ? `${localizedCopy.warranty} · ` : ''}
                  {localizedCopy.returnInfo}
                </div>
              </div>
            </div>
            <TrustBar variant="compact" />
          </div>

          {/* MULTI-SELLER MARKETPLACE OFFER COMPARISON */}
          {marketplaceOffers.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Marketplace Seller Offers ({marketplaceOffers.length})
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/sellers')}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Browse Verified Sellers
                </button>
              </div>
              <div className="space-y-2">
                {marketplaceOffers.slice(0, 4).map((offer) => (
                  <div
                    key={offer.offerId}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/seller/${offer.storeSlug}`)}
                          className="font-semibold text-slate-900 hover:text-blue-600 truncate"
                        >
                          {offer.vendorName}
                        </button>
                        <span className="text-[11px] text-amber-600 font-semibold font-mono-tabular">
                          ★ {offer.vendorRating.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Est. {offer.estimatedDeliveryDays}d dispatch ·{' '}
                        {offer.badges.slice(0, 2).join(' · ') || offer.fulfillmentType}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-slate-900 font-mono-tabular">
                        {offer.effectivePrice > 0
                          ? formatCurrency(offer.effectivePrice, offer.currency)
                          : t.quoteAvailable}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            {
                              ...product,
                              price: offer.price,
                              salePrice: offer.salePrice,
                              vendorId: offer.vendorId,
                              vendorName: offer.vendorName,
                            },
                            1,
                            selectedVariant || undefined
                          )
                        }
                        className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md"
                      >
                        Select
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 7. PRODUCT HIGHLIGHT CARDS */}
      <section className="pt-8 border-t border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t.productHighlights}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Factual technical highlights synchronized directly from Firestore
            </p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500">SKU {activeSku}</span>
        </div>
        <ProductHighlightCardsGrid managed={managedDescription} />
      </section>

      {/* 8. DEDICATED PACKAGE CONTENTS, WARRANTY AREA & DELIVERY AREA */}
      <section className="pt-8 border-t border-slate-200">
        <DedicatedFulfillmentPanels managed={managedDescription} />
      </section>

      {/* 9. CATEGORIZED TECHNICAL SPECIFICATION TABLES & DOCUMENT CENTRE */}
      <section className="pt-8 border-t border-slate-200 space-y-6">
        <h2 className="text-xl font-bold text-slate-900">{t.detailedSpecs}</h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7">
            <CategorizedSpecificationTables managed={managedDescription} />
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="border border-slate-200 rounded-xl p-5 space-y-2.5 text-sm bg-white">
              <h3 className="font-bold text-slate-900">{t.physicalCompliance}</h3>
              <div className="grid grid-cols-2 gap-y-2 text-xs">
                <span className="text-slate-500">SKU</span>
                <span className="font-mono-tabular text-slate-900">{activeSku}</span>
                {activeBarcode && (
                  <>
                    <span className="text-slate-500">Barcode / GTIN</span>
                    <span className="font-mono-tabular text-slate-900">{activeBarcode}</span>
                  </>
                )}
                {product.weight ? (
                  <>
                    <span className="text-slate-500">{t.weightLabel}</span>
                    <span className="font-mono-tabular text-slate-900">{product.weight} kg</span>
                  </>
                ) : null}
                {product.length || product.width || product.height ? (
                  <>
                    <span className="text-slate-500">{t.dimensionsLabel}</span>
                    <span className="font-mono-tabular text-slate-900">
                      {product.length || 0} × {product.width || 0} × {product.height || 0} cm
                    </span>
                  </>
                ) : null}
                {localizedCopy.countryOfOrigin && (
                  <>
                    <span className="text-slate-500">{t.originLabel}</span>
                    <span className="text-slate-900">{localizedCopy.countryOfOrigin}</span>
                  </>
                )}
                {localizedCopy.warranty && (
                  <>
                    <span className="text-slate-500">{t.warrantyLabel}</span>
                    <span className="text-slate-900">{localizedCopy.warranty}</span>
                  </>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-5 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Product Document Centre ({approvedDocuments.length})
                </h3>
                <span className="text-[11px] text-slate-500">Brochures · Manuals · Datasheets</span>
              </div>
              {approvedDocuments.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {approvedDocuments.map((d) => (
                    <a
                      key={d.docId}
                      href={d.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 flex items-center justify-between gap-3 text-xs hover:text-blue-600"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{d.title}</div>
                        <div className="text-[11px] text-slate-500 uppercase">{d.docType}</div>
                      </div>
                      <Download className="w-4 h-4 text-slate-500 shrink-0" />
                    </a>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500 space-y-2">
                  <p>
                    Generate or request an official printable Product Datasheet, Commercial Quote,
                    or Warranty Certificate directly from live Firestore data.
                  </p>
                  <button
                    type="button"
                    onClick={handleRequestQuote}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Request Official Spec Quote</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 10. 11 INTERACTIVE DROPDOWN INFORMATION SECTIONS */}
      <section className="pt-8 border-t border-slate-200 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Product Information & Technical Dropdowns
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Overview, Specifications, Package Contents, Compatibility, Warranty, Delivery, Returns, Installation, Operation, Support & FAQs
          </p>
        </div>
        <ProductDropdownAccordions managed={managedDescription} />
      </section>

      {/* 11. MANDATORY 10-SECTION STRUCTURED LONG DESCRIPTION & PROCUREMENT SUMMARY */}
      <section className="pt-8 border-t border-slate-200 space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.productOverview}</h2>
          <p className="text-xs text-slate-500 mt-1">{t.productOverviewSub}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8">
            <LongDescriptionTenSections managed={managedDescription} />
          </div>

          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900">{t.procurementSummary}</h3>
            <dl className="space-y-2.5 text-xs divide-y divide-slate-100">
              <div className="flex justify-between pt-1">
                <dt className="text-slate-500">{t.unitPrice}</dt>
                <dd className="font-bold font-mono-tabular text-slate-900">
                  {effectivePrice > 0
                    ? formatCurrency(effectivePrice, product.currency || 'EUR')
                    : t.quoteAvailable}
                </dd>
              </div>
              <div className="flex justify-between pt-2.5">
                <dt className="text-slate-500">{t.catalogSku}</dt>
                <dd className="font-mono-tabular text-slate-900">{activeSku}</dd>
              </div>
              <div className="flex justify-between pt-2.5">
                <dt className="text-slate-500">{t.taxClassLabel}</dt>
                <dd className="text-slate-900">{localizedCopy.taxClass}</dd>
              </div>
              <div className="flex justify-between pt-2.5">
                <dt className="text-slate-500">{t.availabilityLabel}</dt>
                <dd className="font-medium text-teal-700">
                  {outOfStock ? t.outOfStock : `${activeStockQty} ${t.unitsReady}`}
                </dd>
              </div>
              <div className="flex justify-between pt-2.5">
                <dt className="text-slate-500">{t.warrantyLabel}</dt>
                <dd className="text-slate-900 text-right max-w-[180px]">
                  {localizedCopy.warranty}
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>

      {/* 10. PRODUCT VIDEOS (Placed below specifications & description) */}
      {product.videos && product.videos.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-5">
          <div className="flex items-center gap-2">
            <PlayCircle className="w-5 h-5 text-blue-600" />
            <h2 className="text-xl font-bold text-slate-900">Product Videos</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {product.videos.map((vid, idx) => {
              const ytEmbed = vid.type === 'youtube' ? toYouTubeEmbedUrl(vid.url) : null;
              return (
                <div
                  key={`${vid.url}-${idx}`}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                >
                  <div className="aspect-video bg-slate-950">
                    {ytEmbed ? (
                      <iframe
                        src={ytEmbed}
                        title={vid.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full"
                      />
                    ) : (
                      <video
                        src={vid.url}
                        controls
                        preload="metadata"
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                  <div className="p-4 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{vid.title}</span>
                    <span className="text-xs text-slate-500 capitalize">{vid.category} video</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 11. FREQUENTLY BOUGHT TOGETHER */}
      {frequentlyBoughtTogether.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">{t.frequentlyBoughtTogether}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                <span className="font-semibold font-mono-tabular text-slate-900">
                  {fbtTotal > 0
                    ? formatCurrency(fbtTotal, product.currency || 'EUR')
                    : t.quoteAvailable}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                addToCart(product, 1, selectedVariant || undefined);
                frequentlyBoughtTogether.forEach((p) => addToCart(p, 1));
                setBundleAdded(true);
              }}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              {bundleAdded ? '✓' : t.addToCart}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {frequentlyBoughtTogether.map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 12. SIMILAR PRODUCTS (Related, Upsell, Accessories, Replacement Parts) */}
      {similarCollections.all.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-xl font-bold text-slate-900">{t.similarProducts}</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSimilarTab('all')}
                className={`px-3 py-1.5 rounded-lg font-medium ${
                  similarTab === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All Related ({similarCollections.all.length})
              </button>
              {similarCollections.upsell.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSimilarTab('upsell')}
                  className={`px-3 py-1.5 rounded-lg font-medium ${
                    similarTab === 'upsell'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Upgrades ({similarCollections.upsell.length})
                </button>
              )}
              {similarCollections.accessories.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSimilarTab('accessories')}
                  className={`px-3 py-1.5 rounded-lg font-medium ${
                    similarTab === 'accessories'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Accessories ({similarCollections.accessories.length})
                </button>
              )}
              {similarCollections.parts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSimilarTab('parts')}
                  className={`px-3 py-1.5 rounded-lg font-medium ${
                    similarTab === 'parts'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Replacement Parts ({similarCollections.parts.length})
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {activeSimilarList.slice(0, 4).map((p) => (
              <ProductCard key={p.productId} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 13. CUSTOMER REVIEWS (Verified Purchase, Photo Reviews, Reporting) */}
      <section className="pt-8 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-xl font-bold text-slate-900">{t.customerReviews} ({reviews.length})</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-slate-500">No approved reviews for this product yet.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev) => (
                <div key={rev.reviewId} className="p-5 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-amber-500" />
                      ))}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-2">
                      <span>{rev.customerName || 'Customer'}</span>
                      {rev.verifiedPurchase && (
                        <>
                          <span>·</span>
                          <span className="text-teal-700 font-semibold">Verified Purchase</span>
                        </>
                      )}
                    </div>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{rev.title}</h3>
                  <p className="text-sm text-slate-600">{rev.comment}</p>

                  {rev.photos && rev.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {rev.photos.map((photoUrl, pIdx) => (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => setLightboxImage(photoUrl)}
                          className="w-16 h-16 rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                        >
                          <img
                            src={photoUrl}
                            alt={`Customer photo ${pIdx + 1}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-between">
                    {reportingReviewId === rev.reviewId ? (
                      <div className="flex items-center gap-2 w-full">
                        <input
                          type="text"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          placeholder="Reason for reporting..."
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                        />
                        <button
                          type="button"
                          onClick={() => handleReportReview(rev.reviewId)}
                          className="px-3 py-1.5 bg-red-600 text-white text-xs font-semibold rounded-md"
                        >
                          Submit
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportingReviewId(null)}
                          className="px-2 py-1.5 text-xs text-slate-500"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReportingReviewId(rev.reviewId)}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-700"
                      >
                        <Flag className="w-3 h-3" />
                        <span>{rev.reported ? 'Reported' : 'Report'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={handleReviewSubmit}
          className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <h3 className="text-base font-bold text-slate-900">Write a Review</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Rating</label>
            <select
              value={reviewRating}
              onChange={(e) => setReviewRating(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>
                  {r} Stars
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Headline</label>
            <input
              type="text"
              required
              value={reviewTitle}
              onChange={(e) => setReviewTitle(e.target.value)}
              placeholder="Summarize your experience"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Review</label>
            <textarea
              required
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share build quality, performance, or delivery details"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingPhoto ? 'Optimizing & uploading...' : 'Attach Photos (WebP)'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handlePhotoUpload}
              />
            </label>
            {reviewPhotos.length > 0 && (
              <div className="flex gap-2">
                {reviewPhotos.map((u, i) => (
                  <img
                    key={i}
                    src={u}
                    alt={`Uploaded preview ${i + 1}`}
                    className="w-12 h-12 rounded-md object-cover border border-slate-200"
                  />
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
          >
            {user ? 'Submit Review for Moderation' : 'Sign In to Review'}
          </button>
          {reviewNotice && <p className="text-xs text-teal-700 font-medium">{reviewNotice}</p>}
        </form>
      </section>

      {/* 14. QUESTIONS & ANSWERS */}
      <section id="product-qa" className="pt-8 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-blue-600" />
              <h2 className="text-xl font-bold text-slate-900">
                {t.qaSectionTitle} ({questions.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={qaSearch}
                  onChange={(e) => setQaSearch(e.target.value)}
                  placeholder="Search Q&A..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <select
                value={qaCategoryFilter}
                onChange={(e) => setQaCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Topics</option>
                <option value="product">Product</option>
                <option value="compatibility">Compatibility</option>
                <option value="delivery">Delivery</option>
                <option value="installation">Installation</option>
              </select>
            </div>
          </div>

          {filteredQuestions.length === 0 ? (
            <p className="text-sm text-slate-500">
              No matching questions yet. Ask a product specialist below.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
              {filteredQuestions.map((item) => (
                <div key={item.questionId} className="p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="capitalize font-medium text-slate-700">{item.category}</span>
                    <span>{item.customerName || 'Customer'}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    Q: {sanitizeProductText(item.question).cleaned}
                  </div>
                  {item.answer ? (
                    <div className="text-sm text-slate-700 bg-slate-50 p-3 rounded-lg">
                      <span className="font-semibold text-slate-900">A: </span>
                      {sanitizeProductText(item.answer).cleaned}
                      {item.answeredBy && (
                        <span className="block text-[11px] text-slate-500 mt-1">
                          Answered by {item.answeredBy}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">Awaiting specialist response</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={handleQuestionSubmit}
          className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-slate-700" />
            <h3 className="text-base font-bold text-slate-900">Ask a Question</h3>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
            <select
              value={newQuestionCat}
              onChange={(e) => setNewQuestionCat(e.target.value as ProductQuestion['category'])}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="product">Product Specification</option>
              <option value="compatibility">Compatibility</option>
              <option value="delivery">Delivery & Logistics</option>
              <option value="installation">Installation & Setup</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Your Question</label>
            <textarea
              required
              rows={3}
              value={newQuestionText}
              onChange={(e) => setNewQuestionText(e.target.value)}
              placeholder="Ask about compatibility, bulk availability, dimensions, or installation"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
          >
            {user ? 'Post Question' : 'Sign In to Ask'}
          </button>
          {qaNotice && <p className="text-xs text-teal-700 font-medium">{qaNotice}</p>}
        </form>

        {contextualCmsFaqs.length > 0 && (
          <div className="lg:col-span-12 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Shipping, Warranty & Category FAQs ({language.toUpperCase()})
              </h3>
              <button
                type="button"
                onClick={() => navigate('/faq')}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Open Help & FAQ Center →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {contextualCmsFaqs.map((faq) => (
                <div key={faq.faqId} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                  <div className="text-[10px] font-mono-tabular font-semibold text-blue-600 uppercase">
                    {faq.scope}
                  </div>
                  <div className="text-sm font-bold text-slate-900">{faq.question}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 15. RELATED CATEGORIES */}
      {relatedCategories.length > 0 && (
        <section className="pt-8 border-t border-slate-200 space-y-4">
          <h2 className="text-xl font-bold text-slate-900">{t.relatedCategories}</h2>
          <div className="flex flex-wrap gap-2.5">
            {relatedCategories.map((cat) => (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => navigate(getCategoryRouteUrl(cat, categoryMap))}
                className="px-4 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
              >
                {translateCategoryName(cat.categoryId, cat.categoryName, language)}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* FULLSCREEN PINCH-ZOOM & SWIPE IMAGE LIGHTBOX */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen product gallery"
          className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col justify-between p-4"
          onClick={() => {
            setLightboxImage(null);
            setLightboxScale(1);
          }}
        >
          <div className="flex items-center justify-between text-white" onClick={(e) => e.stopPropagation()}>
            <span className="text-xs font-mono-tabular">
              {selectedImageIdx + 1} / {Math.max(1, images.length)} · {Math.round(lightboxScale * 100)}%
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxScale((s) => (s >= 2.5 ? 1 : Number((s + 0.75).toFixed(2))))}
                className="min-h-[44px] px-3 py-2 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold rounded-xl"
              >
                {lightboxScale > 1 ? 'Reset Zoom' : 'Zoom 2x'}
              </button>
              <button
                type="button"
                aria-label="Close fullscreen viewer"
                onClick={() => {
                  setLightboxImage(null);
                  setLightboxScale(1);
                }}
                className="min-w-[44px] min-h-[44px] bg-white/15 hover:bg-white/25 text-white rounded-xl flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="relative flex-1 flex items-center justify-center overflow-auto my-3"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                pinchStartDist.current = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
              } else if (e.touches.length === 1) {
                touchStartX.current = e.touches[0].clientX;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchStartDist.current) {
                const dist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
                setLightboxScale(Math.min(3, Math.max(1, Number((dist / pinchStartDist.current).toFixed(2)))));
              }
            }}
            onTouchEnd={(e) => {
              if (pinchStartDist.current && e.touches.length < 2) {
                pinchStartDist.current = null;
                return;
              }
              if (touchStartX.current !== null && images.length > 1 && lightboxScale <= 1.05) {
                const delta = e.changedTouches[0].clientX - touchStartX.current;
                if (delta < -40) {
                  const nextIdx = (selectedImageIdx + 1) % images.length;
                  setSelectedImageIdx(nextIdx);
                  setLightboxImage(images[nextIdx]);
                } else if (delta > 40) {
                  const prevIdx = (selectedImageIdx - 1 + images.length) % images.length;
                  setSelectedImageIdx(prevIdx);
                  setLightboxImage(images[prevIdx]);
                }
              }
              touchStartX.current = null;
            }}
          >
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() => {
                    const prevIdx = (selectedImageIdx - 1 + images.length) % images.length;
                    setSelectedImageIdx(prevIdx);
                    setLightboxImage(images[prevIdx]);
                    setLightboxScale(1);
                  }}
                  className="absolute left-2 top-1/2 -translate-y-1/2 z-10 min-w-[44px] min-h-[44px] bg-white/15 hover:bg-white/25 text-white rounded-full flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => {
                    const nextIdx = (selectedImageIdx + 1) % images.length;
                    setSelectedImageIdx(nextIdx);
                    setLightboxImage(images[nextIdx]);
                    setLightboxScale(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 z-10 min-w-[44px] min-h-[44px] bg-white/15 hover:bg-white/25 text-white rounded-full flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <img
              src={lightboxImage}
              alt={localizedCopy.productName}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${lightboxScale})` }}
              className="max-h-[75vh] max-w-[92vw] object-contain transition-transform duration-150"
            />
          </div>

          {images.length > 1 && (
            <div
              className="flex gap-2 overflow-x-auto no-scrollbar justify-center pb-safe"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((url, idx) => (
                <button
                  key={`lb_${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedImageIdx(idx);
                    setLightboxImage(url);
                    setLightboxScale(1);
                  }}
                  className={`w-14 h-14 rounded-lg border-2 bg-white/10 p-1 shrink-0 overflow-hidden ${
                    selectedImageIdx === idx ? 'border-blue-500' : 'border-white/20'
                  }`}
                >
                  <img
                    src={url}
                    alt={imageAlts[idx]}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STICKY MOBILE BUY BAR (Always visible while scrolling: Price, Availability, Add To Cart, Buy Now) */}
      <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_14px_rgba(15,23,42,0.08)] px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold text-slate-900 font-mono-tabular leading-tight">
            {effectivePrice > 0
              ? formatCurrency(effectivePrice, product.currency || 'EUR')
              : t.quoteAvailable}
          </div>
          <div
            className={`text-[11px] font-semibold truncate ${
              outOfStock ? 'text-red-700' : 'text-teal-700'
            }`}
          >
            {outOfStock
              ? t.outOfStock
              : activeStockQty <= 5
              ? `${t.lowStock} (${activeStockQty})`
              : t.inStock}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={outOfStock}
            onClick={() => addToCart(product, quantity, selectedVariant || undefined)}
            className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl whitespace-nowrap min-h-[44px]"
          >
            {outOfStock ? t.unavailable : t.addToCart}
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={() => {
              addToCart(product, quantity, selectedVariant || undefined);
              navigate('/checkout');
            }}
            className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl whitespace-nowrap min-h-[44px]"
          >
            Buy Now
          </button>
        </div>
      </div>
    </div>
  );
}
