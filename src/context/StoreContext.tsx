import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection as fsCollection, doc, getDoc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, startAfter, where, writeBatch, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  FIRESTORE_TARGETS,
  getConfiguredDatabaseId,
  getConfiguredProductsCollection,
  getFirestoreByTargetKey,
  handleFirestoreError,
  logoutUser,
  OperationType,
  setConfiguredDatabaseId,
  setConfiguredProductsCollection,
  signInWithGoogle,
  type FirestoreTargetKey,
} from '../firebase';
import {
  BEHAVIOR_EVENT,
  getRecentlyViewedIds,
  getRecentSearches,
  initAnalyticsAndTagManager,
  trackEcommerceEvent,
} from '../lib/analytics';
import {
  recordCartActivityTelemetry,
  recordProductEngagementTelemetry,
  recordSessionAttribution,
} from '../lib/revenueIntelligenceEngine';
import { recordCustomerBehaviourSignal } from '../lib/growthOperatingSystemEngine';
import {
  formatConvertedPrice,
  getStoredCurrency,
  getStoredCurrencyRates,
  saveCurrencyRates,
  setStoredCurrency,
  type CurrencyConfig,
  type SupportedCurrency,
} from '../lib/currency';
import {
  createInitialEnterpriseState,
  loadEnterpriseState,
  loadOrderExtensions,
  saveEnterpriseState,
  saveOrderExtension,
  upsertAdminCustomerSummary,
  type CartChannelType,
  type EnterpriseAccountState,
  type OrderExtensionRecord,
  type SavedCartBundle,
} from '../lib/enterpriseStore';
import {
  detectActiveWebsiteId,
  isProductVisibleOnWebsite,
  normalizeFirestoreBrand,
  normalizeFirestoreCategory,
  normalizeFirestoreProduct,
  type NormalizedProductRecord,
} from '../lib/catalogNormalizer';
import {
  buildCategoryTree,
  buildSearchTokens,
  type CategoryTreeNode,
  getEffectivePrice,
  slugify,
} from '../lib/catalogUtils';
import {
  discoverStorageProductFolders,
  type StorageProductFolderGroup,
} from '../lib/imageOptimizer';
import { extractStorageObjectPath } from '../lib/storageAuditEngine';
import {
  buildCatalogEnrichment,
  buildDynamicBrandsFromProducts,
  buildDynamicCategoriesFromProducts,
  buildEnrichedBrandsFromStorage,
  buildEnrichedCategoriesFromStorage,
} from '../lib/catalogEnrichment';
import {
  classifyImagePriority,
  isApprovedFirebaseImageUrl,
} from '../lib/contentSanitizer';
import {
  loadCachedPetsnowSyncReport,
  PETSNOW_SYNC_ENGINE_VERSION,
  readPetsnowSyncCheckpoint,
  runPetsnowCatalogSync,
  type PetsnowSyncProgress,
  type PetsnowSyncReport,
  type PetsnowSyncScopes,
} from '../lib/petsnowCatalogSyncEngine';
import {
  buildLocalizedPath,
  buildLocalizedProductPath,
  extractProductSlugFromLocalizedSegment,
  isSupportedLanguage,
  parseLanguageFromPath,
  stripLanguagePrefix,
  type SupportedLanguage,
} from '../lib/i18n';
import type {
  CmsPageEntity,
  CmsPlatformState,
  EditorialContentEntity,
  EmailTemplateEntity,
  FaqEntryEntity,
  HomepageSectionEntity,
  MarketingCampaignEntity,
  MarketingSegmentEntity,
  MediaAssetEntity,
  NewsletterSubscriberEntity,
  NotificationBroadcastEntity,
  PromotionEntity,
  TargetedBannerEntity,
} from '../types/cms';
import {
  deleteCmsDocument,
  fetchCmsPlatformFromFirestore,
  loadCmsPlatformState,
  saveCmsPlatformStateLocal,
  writeCmsDocument,
} from '../lib/cmsFirestoreService';
import type {
  Banner,
  BlogPost,
  Brand,
  Category,
  Customer,
  Invoice,
  Order,
  Product,
  ProductVariant,
  Quotation,
  SavedCartItem,
  StaffRole,
  StoreSettings,
} from '../types/ecommerce';

interface StoreContextValue {
  authReady: boolean;
  user: User | null;
  customerProfile: Customer | null;
  staffRole: StaffRole | null;
  isAdmin: boolean;
  isStaff: boolean;
  hasPermission: (perm: string) => boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;

  // Language & Live Firestore Catalog
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  activeWebsiteId: string;
  setActiveWebsiteId: (id: string) => void;
  activeDatabaseId: string;
  activeDb: Firestore;
  switchFirestoreDatabase: (dbId: string) => void;
  activeProductsCollection: string;
  switchProductsCollection: (collectionName: string) => void;
  storageProductGroups: StorageProductFolderGroup[];
  storageScanLoading: boolean;
  firestoreProductCount: number;
  isStorageCatalogActive: boolean;
  refreshStorageProducts: () => Promise<void>;
  connectStorageProductsToFirestore: (
    status?: 'active' | 'pending_review'
  ) => Promise<{ created: number; updated: number }>;
  catalogLoading: boolean;
  lastSyncedAt: string;
  syncEventCount: number;
  forceResyncFirestore: () => Promise<void>;
  petsnowSyncRunning: boolean;
  petsnowSyncProgress: PetsnowSyncProgress;
  petsnowSyncReport: PetsnowSyncReport | null;
  runPetsnowFullSync: (opts?: {
    dryRun?: boolean;
    forceFullRefresh?: boolean;
    scopes?: Partial<PetsnowSyncScopes>;
  }) => Promise<PetsnowSyncReport>;
  normalizedProductRecords: NormalizedProductRecord[];
  allProducts: Product[];
  products: Product[];
  getProductPath: (product: Product) => string;
  categories: Category[];
  categoryTree: CategoryTreeNode[];
  categoryMap: Map<string, Category>;
  brands: Brand[];
  brandMap: Map<string, Brand>;
  banners: Banner[];
  blogPosts: BlogPost[];
  settings: StoreSettings | null;

  // Multi-currency & personalization signals
  currencyCode: SupportedCurrency;
  setCurrencyCode: (code: SupportedCurrency) => void;
  currencyRates: Record<SupportedCurrency, CurrencyConfig>;
  updateCurrencyRate: (code: SupportedCurrency, rateFromEur: number) => void;
  formatPrice: (amountEur: number) => string;
  recentlyViewedIds: string[];
  recentSearches: string[];

  // Cart, Wishlist, Compare, Orders
  cart: SavedCartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void;
  updateCartQty: (productId: string, quantity: number, variantId?: string) => void;
  removeFromCart: (productId: string, variantId?: string) => void;
  clearCart: () => void;
  replaceCartItems: (items: SavedCartItem[]) => void;
  cartSubtotal: number;
  cartCount: number;

  wishlistIds: string[];
  toggleWishlist: (productId: string) => Promise<void>;
  compareIds: string[];
  toggleCompare: (productId: string) => Promise<void>;

  customerOrders: Order[];
  allVisibleOrders: Order[];
  customerQuotes: Quotation[];
  customerInvoices: Invoice[];

  // Enterprise Account Operating Centre & Checkout State
  enterpriseState: EnterpriseAccountState;
  updateEnterpriseState: (
    updater: (prev: EnterpriseAccountState) => EnterpriseAccountState
  ) => void;
  setCartChannelType: (cartType: CartChannelType) => void;
  moveCartItemToSavedForLater: (item: SavedCartItem) => void;
  restoreSavedForLaterItem: (item: SavedCartItem) => void;
  saveCurrentCartBundle: (name: string) => SavedCartBundle;
  restoreCartBundle: (bundleId: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  orderExtensions: Record<string, OrderExtensionRecord>;
  upsertOrderExtension: (record: OrderExtensionRecord) => void;
  submitNewsletterSubscription: (input: {
    name: string;
    email: string;
    interests: string[];
    marketingOptIn: boolean;
  }) => Promise<void>;
  newsletterSubscribed: boolean;

  // Enterprise Multilingual CMS, Marketing & Content Analytics
  cmsState: CmsPlatformState;
  affiliateRefCode: string;
  refreshCmsFromFirestore: () => Promise<void>;
  saveCmsPage: (page: CmsPageEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deleteCmsPage: (page: CmsPageEntity) => Promise<void>;
  saveEditorialItem: (item: EditorialContentEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deleteEditorialItem: (item: EditorialContentEntity) => Promise<void>;
  saveFaqEntry: (faq: FaqEntryEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deleteFaqEntry: (faqId: string) => Promise<void>;
  saveTargetedBanner: (banner: TargetedBannerEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deleteTargetedBanner: (bannerId: string) => Promise<void>;
  savePromotion: (promo: PromotionEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deletePromotion: (promotionId: string) => Promise<void>;
  saveEmailTemplate: (tpl: EmailTemplateEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  saveMarketingSegment: (seg: MarketingSegmentEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  saveMarketingCampaign: (cmp: MarketingCampaignEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  saveHomepageSection: (sec: HomepageSectionEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  reorderHomepageSections: (lang: SupportedLanguage, ordered: HomepageSectionEntity[]) => Promise<void>;
  saveMediaAsset: (asset: MediaAssetEntity) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  deleteMediaAsset: (assetId: string) => Promise<void>;
  dispatchNotificationBroadcast: (
    notif: NotificationBroadcastEntity
  ) => Promise<{ persistedToFirestore: boolean; error?: string }>;
  trackContentEngagement: (evt: {
    language: SupportedLanguage;
    contentType: string;
    contentId: string;
    title: string;
    event: 'view' | 'click' | 'conversion';
    timeSeconds?: number;
    revenueEur?: number;
    trafficSource?: string;
    campaignId?: string;
  }) => void;

  quickViewProduct: Product | null;
  setQuickViewProduct: (p: Product | null) => void;

  // Routing
  currentPath: string;
  navigate: (path: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const CART_STORAGE_KEY = 'sfs_cart_v1';
const WISHLIST_STORAGE_KEY = 'sfs_wishlist_v1';
const COMPARE_STORAGE_KEY = 'sfs_compare_v1';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [customerProfile, setCustomerProfile] = useState<Customer | null>(null);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);

  const [language, setLanguageState] = useState<SupportedLanguage>(() => {
    try {
      const fromUrl = parseLanguageFromPath(window.location.pathname);
      if (fromUrl) return fromUrl;
      const saved = localStorage.getItem('sfs_lang_v1');
      if (isSupportedLanguage(saved)) return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const [activeWebsiteId, setActiveWebsiteId] = useState<string>(() => detectActiveWebsiteId());

  const configuredDbId = useMemo(() => getConfiguredDatabaseId(), []);
  const [activeTargetKey, setActiveTargetKey] = useState<FirestoreTargetKey>(() => {
    const matched = FIRESTORE_TARGETS.find((t) => t.databaseId === configuredDbId);
    return matched ? matched.key : 'petsnow-default';
  });
  const activeDb = useMemo(
    () =>
      configuredDbId &&
      configuredDbId !== '(default)' &&
      configuredDbId !== FIRESTORE_TARGETS[1].databaseId
        ? db
        : getFirestoreByTargetKey(activeTargetKey),
    [configuredDbId, activeTargetKey]
  );
  const activeDatabaseId = useMemo(
    () => FIRESTORE_TARGETS.find((t) => t.key === activeTargetKey)?.databaseId || configuredDbId,
    [activeTargetKey, configuredDbId]
  );
  const [activeProductsCollection, setActiveProductsCollection] = useState<string>(() =>
    getConfiguredProductsCollection()
  );
  const [storageProductGroups, setStorageProductGroups] = useState<StorageProductFolderGroup[]>(
    []
  );
  const [storageScanLoading, setStorageScanLoading] = useState(true);
  const [firestoreLoaded, setFirestoreLoaded] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() => new Date().toISOString());
  const [firestoreProductRecords, setFirestoreProductRecords] = useState<
    NormalizedProductRecord[]
  >([]);
  const [firestoreCategories, setFirestoreCategories] = useState<Category[]>([]);
  const [firestoreBrands, setFirestoreBrands] = useState<Brand[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<SavedCartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedCartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(COMPARE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [staffOrders, setStaffOrders] = useState<Order[]>([]);
  const [customerQuotes, setCustomerQuotes] = useState<Quotation[]>([]);
  const [customerInvoices, setCustomerInvoices] = useState<Invoice[]>([]);

  const [currencyCode, setCurrencyCodeState] = useState<SupportedCurrency>(() => getStoredCurrency());
  const [currencyRates, setCurrencyRates] = useState<Record<SupportedCurrency, CurrencyConfig>>(() =>
    getStoredCurrencyRates()
  );
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => getRecentlyViewedIds());
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [enterpriseState, setEnterpriseState] = useState<EnterpriseAccountState>(() =>
    createInitialEnterpriseState(undefined)
  );
  const [orderExtensions, setOrderExtensions] = useState<Record<string, OrderExtensionRecord>>(() =>
    loadOrderExtensions()
  );
  const [newsletterSubscribed, setNewsletterSubscribed] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('sfs_newsletter_v1'));
    } catch {
      return false;
    }
  });
  const [cmsState, setCmsState] = useState<CmsPlatformState>(() => loadCmsPlatformState());
  const [affiliateRefCode, setAffiliateRefCode] = useState<string>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('ref')?.trim();
      if (fromUrl) {
        localStorage.setItem('sfs_affiliate_ref', fromUrl);
        return fromUrl;
      }
      return localStorage.getItem('sfs_affiliate_ref') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    saveCmsPlatformStateLocal(cmsState);
  }, [cmsState]);

  const setCurrencyCode = useCallback((code: SupportedCurrency) => {
    setCurrencyCodeState(code);
    setStoredCurrency(code);
  }, []);

  const updateCurrencyRate = useCallback((code: SupportedCurrency, rateFromEur: number) => {
    if (code === 'EUR' || rateFromEur <= 0) return;
    setCurrencyRates((prev) => {
      const next = {
        ...prev,
        [code]: { ...prev[code], rateFromEur },
      };
      const rawMap: Partial<Record<SupportedCurrency, number>> = {};
      (Object.keys(next) as SupportedCurrency[]).forEach((k) => {
        if (k !== 'EUR') rawMap[k] = next[k].rateFromEur;
      });
      saveCurrencyRates(rawMap);
      return next;
    });
  }, []);

  const formatPrice = useCallback(
    (amountEur: number) => formatConvertedPrice(amountEur, currencyCode, currencyRates),
    [currencyCode, currencyRates]
  );

  useEffect(() => {
    const onBehavior = () => {
      setRecentlyViewedIds(getRecentlyViewedIds());
      setRecentSearches(getRecentSearches());
    };
    window.addEventListener(BEHAVIOR_EVENT, onBehavior);
    return () => window.removeEventListener(BEHAVIOR_EVENT, onBehavior);
  }, []);

  const [currentPath, setCurrentPath] = useState<string>(
    () => window.location.pathname + window.location.search
  );

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const encoded = params.get('importCart');
      if (encoded) {
        const jsonStr = decodeURIComponent(escape(atob(encoded)));
        const items = JSON.parse(jsonStr) as SavedCartItem[];
        if (Array.isArray(items) && items.length > 0) {
          setCart(items);
          setCartOpen(true);
          params.delete('importCart');
          const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
          window.history.replaceState({}, '', cleanUrl);
          setCurrentPath(cleanUrl);
        }
      }
      const refCode = params.get('ref')?.trim();
      if (refCode) {
        localStorage.setItem('sfs_affiliate_ref', refCode);
        setAffiliateRefCode(refCode);
      }
    } catch {
      // ignore invalid shared cart token
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = window.location.pathname + window.location.search;
      setCurrentPath(next);
      const urlLang = parseLanguageFromPath(window.location.pathname);
      if (urlLang && urlLang !== language) {
        setLanguageState(urlLang);
        if (typeof document !== 'undefined') document.documentElement.lang = urlLang;
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [language]);

  const navigate = useCallback(
    (path: string) => {
      let target = path.startsWith('/') ? path : `/${path}`;
      const [rawPathOnly, rawSearch] = target.split('?');
      const urlLang = parseLanguageFromPath(rawPathOnly);
      const stripped = stripLanguagePrefix(rawPathOnly);

      if (stripped !== '/admin' && !stripped.startsWith('/verify-document')) {
        if (stripped.startsWith('/product/')) {
          const slugPart = stripped.slice('/product/'.length);
          const effectiveLang = urlLang || language;
          const locProduct = buildLocalizedProductPath(effectiveLang, slugPart);
          target = rawSearch ? `${locProduct}?${rawSearch}` : locProduct;
        } else if (!urlLang) {
          target = buildLocalizedPath(language, target);
        }
      }

      if (window.location.pathname + window.location.search !== target) {
        window.history.pushState({}, '', target);
        setCurrentPath(target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [language]
  );

  // Auth listener & customer/RBAC sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setCustomerProfile(null);
        setStaffRole(null);
        return;
      }

      try {
        const roleSnap = await getDoc(doc(db, 'staffRoles', nextUser.uid));
        if (roleSnap.exists()) {
          setStaffRole(roleSnap.data() as StaffRole);
        } else {
          setStaffRole(null);
        }
      } catch {
        setStaffRole(null);
      }

      if (nextUser.emailVerified) {
        const custRef = doc(db, 'customers', nextUser.uid);
        try {
          const custSnap = await getDoc(custRef);
          if (!custSnap.exists()) {
            await setDoc(custRef, {
              customerId: nextUser.uid,
              fullName: nextUser.displayName || nextUser.email?.split('@')[0] || 'Customer',
              email: nextUser.email || '',
              loyaltyPoints: 0,
              status: 'active',
              createdAt: serverTimestamp(),
              lastLogin: serverTimestamp(),
            });
          } else {
            await setDoc(
              custRef,
              { lastLogin: serverTimestamp() },
              { merge: true }
            );
          }
        } catch (err) {
          console.warn('Customer profile sync skipped:', err);
        }
      }
    });
    return unsub;
  }, []);

  const switchFirestoreDatabase = useCallback((dbId: string) => {
    setConfiguredDatabaseId(dbId);
    window.location.reload();
  }, []);

  const switchProductsCollection = useCallback((collectionName: string) => {
    const clean = collectionName.trim() || 'products';
    setConfiguredProductsCollection(clean);
    setFirestoreLoaded(false);
    setActiveProductsCollection(clean);
  }, []);

  const refreshStorageProducts = useCallback(async () => {
    setStorageScanLoading(true);
    try {
      const groups = await discoverStorageProductFolders();
      setStorageProductGroups(groups);
    } catch (err) {
      console.warn('Storage product folder scan warning:', err);
    } finally {
      setStorageScanLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStorageProducts();
    let lastAutoRefresh = Date.now();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAutoRefresh > 45000) {
        lastAutoRefresh = Date.now();
        void refreshStorageProducts();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [refreshStorageProducts]);

  const [syncGeneration, setSyncGeneration] = useState(0);
  const [syncEventCount, setSyncEventCount] = useState(0);

  // Real-time Firestore catalog listeners across petsnow-aa844 & configured AI Studio database
  useEffect(() => {
    let fallbackProductsUnsub: (() => void) | null = null;
    let fallbackCatsUnsub: (() => void) | null = null;
    let fallbackBrandsUnsub: (() => void) | null = null;
    let cancelled = false;
    let autoDiscoveryStarted = false;

    const probeAllDatabasesAndCollections = async () => {
      if (autoDiscoveryStarted || cancelled) return;
      autoDiscoveryStarted = true;

      const candidateCollections = Array.from(
        new Set([
          activeProductsCollection,
          'products',
          'import_staging',
          'import_staging_simple',
          'items',
          'listings',
          'catalog',
          'inventory',
          'store_products',
        ])
      );

      for (const target of FIRESTORE_TARGETS) {
        if (cancelled) return;
        for (const colName of candidateCollections) {
          if (cancelled) return;
          if (target.key === activeTargetKey && colName === activeProductsCollection) continue;
          try {
            const snap = await getDocs(query(fsCollection(target.firestore, colName), limit(3)));
            if (!snap.empty && !cancelled) {
              if (target.key !== activeTargetKey) setActiveTargetKey(target.key);
              if (colName !== activeProductsCollection) {
                setConfiguredProductsCollection(colName);
                setActiveProductsCollection(colName);
              }
              return;
            }
          } catch {
            try {
              const activeSnap = await getDocs(
                query(
                  fsCollection(target.firestore, colName),
                  where('status', '==', 'active'),
                  limit(3)
                )
              );
              if (!activeSnap.empty && !cancelled) {
                if (target.key !== activeTargetKey) setActiveTargetKey(target.key);
                if (colName !== activeProductsCollection) {
                  setConfiguredProductsCollection(colName);
                  setActiveProductsCollection(colName);
                }
                return;
              }
            } catch {
              // ignore inaccessible target/collection
            }
          }
        }
      }
    };

    const handleProductDocs = async (
      docs: QueryDocumentSnapshot[]
    ) => {
      let allDocs = docs;
      // If initial real-time listener hits the batch ceiling, automatically paginate remaining documents
      if (docs.length >= 2500 && !cancelled) {
        try {
          let cursor = docs[docs.length - 1];
          let safety = 0;
          while (cursor && safety < 200 && !cancelled) {
            safety++;
            const nextSnap = await getDocs(
              query(fsCollection(activeDb, activeProductsCollection), startAfter(cursor), limit(2500))
            );
            if (nextSnap.empty) break;
            allDocs = [...allDocs, ...nextSnap.docs];
            if (nextSnap.docs.length < 2500) break;
            cursor = nextSnap.docs[nextSnap.docs.length - 1];
          }
        } catch (err) {
          console.warn('Extended Firestore pagination skipped:', err);
        }
      }
      if (cancelled) return;
      const normalized = allDocs.map((d) => normalizeFirestoreProduct(d.id, d.data()));
      setFirestoreProductRecords(normalized);
      setLastSyncedAt(new Date().toISOString());
      setSyncEventCount((c) => c + 1);
      setFirestoreLoaded(true);

      if (allDocs.length === 0) {
        void probeAllDatabasesAndCollections();
      }
    };

    const unsubProducts = onSnapshot(
      query(fsCollection(activeDb, activeProductsCollection), limit(2500)),
      (snap) => {
        void handleProductDocs(snap.docs);
      },
      () => {
        fallbackProductsUnsub = onSnapshot(
          query(
            fsCollection(activeDb, activeProductsCollection),
            where('status', '==', 'active'),
            limit(2500)
          ),
          (snap) => {
            void handleProductDocs(snap.docs);
          },
          (err) => {
            setFirestoreLoaded(true);
            console.warn('Products listener error:', err);
            void probeAllDatabasesAndCollections();
          }
        );
      }
    );

    const handleCatDocs = (docs: Array<{ id: string; data: () => Record<string, unknown> }>) => {
      const list = docs
        .map((d) => normalizeFirestoreCategory(d.id, d.data()))
        .filter((c) => c.status === 'active')
        .sort((a, b) => a.sortOrder - b.sortOrder);
      setFirestoreCategories(list);
      setLastSyncedAt(new Date().toISOString());
    };

    const unsubCategories = onSnapshot(
      query(fsCollection(activeDb, 'categories'), limit(1000)),
      (snap) => handleCatDocs(snap.docs),
      () => {
        fallbackCatsUnsub = onSnapshot(
          query(fsCollection(activeDb, 'categories'), where('status', '==', 'active'), limit(1000)),
          (snap) => handleCatDocs(snap.docs),
          (err) => console.warn('Categories listener error:', err)
        );
      }
    );

    const handleBrandDocs = (docs: Array<{ id: string; data: () => Record<string, unknown> }>) => {
      const list = docs
        .map((d) => normalizeFirestoreBrand(d.id, d.data()))
        .filter((b) => b.status === 'active');
      setFirestoreBrands(list);
      setLastSyncedAt(new Date().toISOString());
    };

    const unsubBrands = onSnapshot(
      query(fsCollection(activeDb, 'brands'), limit(500)),
      (snap) => handleBrandDocs(snap.docs),
      () => {
        fallbackBrandsUnsub = onSnapshot(
          query(fsCollection(activeDb, 'brands'), where('status', '==', 'active'), limit(500)),
          (snap) => handleBrandDocs(snap.docs),
          (err) => console.warn('Brands listener error:', err)
        );
      }
    );

    const unsubBanners = onSnapshot(
      query(fsCollection(activeDb, 'banners'), where('status', '==', 'active'), limit(20)),
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as Banner), bannerId: d.id }));
        list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
        setBanners(list);
      },
      () => {
        // Optional collection may not exist in source project
      }
    );

    const unsubBlog = onSnapshot(
      query(fsCollection(activeDb, 'blogPosts'), where('status', '==', 'published'), limit(50)),
      (snap) => {
        setBlogPosts(snap.docs.map((d) => ({ ...(d.data() as BlogPost), postId: d.id })));
      },
      () => {
        // Optional collection may not exist in source project
      }
    );

    const unsubSettings = onSnapshot(
      doc(activeDb, 'settings', 'storefront'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as StoreSettings;
          setSettings(data);
          initAnalyticsAndTagManager(data);
        }
      },
      () => {
        // Optional document may not exist in source project
      }
    );

    return () => {
      cancelled = true;
      unsubProducts();
      unsubCategories();
      unsubBrands();
      unsubBanners();
      unsubBlog();
      unsubSettings();
      fallbackProductsUnsub?.();
      fallbackCatsUnsub?.();
      fallbackBrandsUnsub?.();
    };
  }, [activeDb, activeTargetKey, activeProductsCollection, user?.uid, syncGeneration]);

  const isStorageCatalogActive =
    firestoreProductRecords.length === 0 && storageProductGroups.length > 0;

  const catalogLoading = !firestoreLoaded || (firestoreProductRecords.length === 0 && storageScanLoading);

  const normalizedProductRecords = useMemo<NormalizedProductRecord[]>(() => {
    if (firestoreProductRecords.length > 0) {
      if (storageProductGroups.length === 0) return firestoreProductRecords;

      const storageBySku = new Map<string, StorageProductFolderGroup>();
      const storageByAlpha = new Map<string, StorageProductFolderGroup>();
      storageProductGroups.forEach((g) => {
        const key = g.sku.trim().toLowerCase();
        storageBySku.set(key, g);
        const alpha = key.replace(/[^a-z0-9]/g, '');
        if (alpha && alpha.length >= 3) storageByAlpha.set(alpha, g);
      });

      return firestoreProductRecords.map((rec) => {
        const p = rec.product;
        const lookupKeys = [
          p.sku,
          p.productId,
          p.slug,
          p.barcode,
          p.gtin,
          p.supplierSku,
          p.mpn,
        ]
          .map((k) => String(k || '').trim().toLowerCase())
          .filter(Boolean);

        let matched: StorageProductFolderGroup | undefined;
        for (const key of lookupKeys) {
          matched = storageBySku.get(key);
          if (matched) break;
          const alpha = key.replace(/[^a-z0-9]/g, '');
          if (alpha.length >= 4) {
            matched = storageByAlpha.get(alpha);
            if (matched) break;
          }
        }

        if (!matched || matched.galleryImages.length === 0) return rec;

        const mergedCandidates = [
          ...(p.mainImage && isApprovedFirebaseImageUrl(p.mainImage) ? [p.mainImage] : []),
          ...(p.galleryImages || []).filter((u) => isApprovedFirebaseImageUrl(u)),
          ...matched.galleryImages.filter((u) => isApprovedFirebaseImageUrl(u)),
        ].sort((a, b) => classifyImagePriority(a) - classifyImagePriority(b));

        const idxByPath = new Map<string, number>();
        const mergedApproved: string[] = [];
        for (const u of mergedCandidates) {
          const dedupeKey = extractStorageObjectPath(u) || u;
          const existingIdx = idxByPath.get(dedupeKey);
          if (existingIdx !== undefined) {
            if (!/token=/i.test(mergedApproved[existingIdx]) && /token=/i.test(u)) {
              mergedApproved[existingIdx] = u;
            }
            continue;
          }
          idxByPath.set(dedupeKey, mergedApproved.length);
          mergedApproved.push(u);
        }

        if (mergedApproved.length === 0) return rec;

        return {
          ...rec,
          rawHasImage: true,
          detectedImageFields: Array.from(
            new Set([...(rec.detectedImageFields || []), `storage:${matched.sourceFolder}`])
          ),
          product: {
            ...p,
            mainImage: mergedApproved[0],
            galleryImages: mergedApproved,
          },
        };
      });
    }
    if (storageProductGroups.length === 0) return [];

    const usedIds = new Set<string>();
    return storageProductGroups.map((folder) => {
      const rawSanitized = folder.sku.replace(/[^a-zA-Z0-9_-]/g, '_');
      let docId = slugify(folder.sku) || rawSanitized || 'sku';
      if (usedIds.has(docId.toLowerCase())) {
        docId = `${docId}_${folder.sourceFolder.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      }
      usedIds.add(docId.toLowerCase());

      const enriched = buildCatalogEnrichment(folder);

      return normalizeFirestoreProduct(docId, {
        productId: docId,
        productName: enriched.productName,
        slug: enriched.slug,
        sku: enriched.sku,
        barcode: enriched.barcode,
        brandId: enriched.brandId,
        supplierId: enriched.supplierId,
        supplierSku: enriched.supplierSku,
        categoryId: enriched.categoryId,
        categoryIds: [enriched.categoryId, enriched.subcategoryId],
        subcategoryId: enriched.subcategoryId,
        departmentId: enriched.departmentId,
        categoryPath: enriched.categoryPath,
        price: 0,
        salePrice: null,
        costPrice: 0,
        currency: 'EUR',
        condition: enriched.condition,
        taxClass: enriched.taxClass,
        countryOfOrigin: enriched.countryOfOrigin,
        warranty: enriched.warranty,
        shippingInfo: enriched.shippingInfo,
        returnInfo: enriched.returnInfo,
        weight: enriched.weight,
        length: enriched.length,
        width: enriched.width,
        height: enriched.height,
        shortDescription: enriched.shortDescription,
        longDescription: enriched.longDescription,
        highlights: enriched.highlights,
        specifications: enriched.specifications,
        attributes: enriched.attributes,
        seoTitle: enriched.seoTitle,
        seoDescription: enriched.seoDescription,
        mainImage: folder.mainImage,
        mainImageAlt: enriched.productName,
        galleryImages: folder.galleryImages,
        tags: [
          folder.sourceFolder,
          folder.sku,
          enriched.categoryName,
          enriched.subcategoryName,
        ],
        featured: enriched.featured,
        newArrival: enriched.newArrival,
        trending: enriched.trending,
        bestSeller: enriched.bestSeller,
        stockQuantity: 12,
        stockStatus: 'in_stock',
        status: 'active',
      });
    });
  }, [firestoreProductRecords, storageProductGroups]);

  const allProducts = useMemo(
    () =>
      normalizedProductRecords
        .map((r) => r.product)
        .filter((p) => isProductVisibleOnWebsite(p, activeWebsiteId)),
    [normalizedProductRecords, activeWebsiteId]
  );

  // Strict 11-language storefront catalog isolation:
  // Active language store (/de/, /es/, /en/, etc.) strictly displays only products in that language.
  const products = useMemo(
    () =>
      allProducts.filter((p) => {
        const pLang = (p.language || p.languageCode || 'en').toLowerCase().slice(0, 2);
        return pLang === language;
      }),
    [allProducts, language]
  );

  const categories = useMemo<Category[]>(() => {
    const sourceProducts = allProducts.length > 0 ? allProducts : products;
    const bestPhotoByCat = new Map<string, string>();
    const countByCat = new Map<string, number>();

    for (const prod of sourceProducts) {
      const img =
        prod.mainImage && isApprovedFirebaseImageUrl(prod.mainImage) ? prod.mainImage : '';
      const ids = new Set<string>(
        [prod.categoryId, prod.subcategoryId, prod.departmentId, ...(prod.categoryPath || [])]
          .filter((id): id is string => Boolean(id && id !== 'uncategorized'))
      );
      ids.forEach((cid) => {
        countByCat.set(cid, (countByCat.get(cid) || 0) + 1);
        if (img && !bestPhotoByCat.has(cid)) {
          bestPhotoByCat.set(cid, img);
        }
      });
    }

    if (firestoreCategories.length > 0) {
      const merged = new Map<string, Category>();
      // Include dynamically derived categories from live products if missing in Firestore
      if (sourceProducts.length > 0) {
        buildDynamicCategoriesFromProducts(sourceProducts).forEach((dyn) => {
          merged.set(dyn.categoryId, dyn);
        });
      }
      firestoreCategories.forEach((fc) => {
        merged.set(fc.categoryId, {
          ...fc,
          image: fc.image || bestPhotoByCat.get(fc.categoryId) || '',
        });
      });
      return Array.from(merged.values()).sort((a, b) => a.sortOrder - b.sortOrder);
    }
    if (sourceProducts.length > 0) return buildDynamicCategoriesFromProducts(sourceProducts);
    if (firestoreProductRecords.length > 0) return [];
    return buildEnrichedCategoriesFromStorage(storageProductGroups);
  }, [firestoreCategories, allProducts, products, firestoreProductRecords.length, storageProductGroups]);

  const brands = useMemo<Brand[]>(() => {
    const sourceProducts = allProducts.length > 0 ? allProducts : products;
    const bestPhotoByBrand = new Map<string, string>();

    for (const prod of sourceProducts) {
      const img =
        prod.mainImage && isApprovedFirebaseImageUrl(prod.mainImage) ? prod.mainImage : '';
      if (prod.brandId && img && !bestPhotoByBrand.has(prod.brandId)) {
        bestPhotoByBrand.set(prod.brandId, img);
      }
    }

    if (firestoreBrands.length > 0) {
      const merged = new Map<string, Brand>();
      if (sourceProducts.length > 0) {
        buildDynamicBrandsFromProducts(sourceProducts).forEach((dyn) => {
          merged.set(dyn.brandId, dyn);
        });
      }
      firestoreBrands.forEach((fb) => {
        merged.set(fb.brandId, {
          ...fb,
          logo: fb.logo || bestPhotoByBrand.get(fb.brandId) || '',
        });
      });
      return Array.from(merged.values());
    }
    if (sourceProducts.length > 0) return buildDynamicBrandsFromProducts(sourceProducts);
    if (firestoreProductRecords.length > 0) return [];
    return buildEnrichedBrandsFromStorage(storageProductGroups);
  }, [firestoreBrands, allProducts, products, firestoreProductRecords.length, storageProductGroups]);

  const getProductPath = useCallback(
    (product: Product) => {
      const slug = product.translations?.[language]?.slug || product.slug || product.productId;
      return buildLocalizedProductPath(language, slug);
    },
    [language]
  );

  const setLanguage = useCallback(
    (lang: SupportedLanguage) => {
      setLanguageState(lang);
      try {
        localStorage.setItem('sfs_lang_v1', lang);
      } catch {
        // ignore
      }
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
      }

      // Context-preserving URL update (stay on equivalent product/category/page)
      const [rawPathOnly, rawSearch] = (window.location.pathname + window.location.search).split('?');
      const stripped = stripLanguagePrefix(rawPathOnly);
      if (stripped === '/admin' || stripped.startsWith('/verify-document')) return;

      const segs = stripped.split('/').filter(Boolean);
      let nextUrl = buildLocalizedPath(lang, stripped + (rawSearch ? `?${rawSearch}` : ''));

      const currentProductSlug =
        segs[0] === 'product' && segs[1]
          ? segs[1]
          : segs.length === 1
          ? extractProductSlugFromLocalizedSegment(segs[0])
          : null;

      if (currentProductSlug) {
        const currProd = allProducts.find(
          (p) =>
            p.slug === currentProductSlug ||
            p.productId === currentProductSlug ||
            Object.values(p.translations || {}).some((tr) => tr?.slug === currentProductSlug)
        );
        if (currProd) {
          const sibling =
            allProducts.find(
              (p) =>
                (p.language || 'en').toLowerCase().slice(0, 2) === lang &&
                ((currProd.translationGroupId && p.translationGroupId === currProd.translationGroupId) ||
                  (currProd.sku && p.sku === currProd.sku))
            ) || currProd;
          const targetSlug = sibling.translations?.[lang]?.slug || sibling.slug || sibling.productId;
          nextUrl = buildLocalizedProductPath(lang, targetSlug);
        } else {
          nextUrl = buildLocalizedProductPath(lang, currentProductSlug);
        }
      }

      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
        setCurrentPath(nextUrl);
      }
    },
    [allProducts]
  );

  // Automatic real-time cart synchronization with live Firestore pricing & images
  useEffect(() => {
    if (products.length === 0) return;
    const prodMap = new Map(products.map((p) => [p.productId, p]));
    setCart((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.variantId) return item;
        const live = prodMap.get(item.productId);
        if (!live) return item;
        if (
          live.price !== item.price ||
          live.salePrice !== item.salePrice ||
          live.productName !== item.productName ||
          live.mainImage !== item.mainImage
        ) {
          changed = true;
          return {
            ...item,
            productName: live.productName,
            price: live.price,
            salePrice: live.salePrice,
            mainImage: live.mainImage,
          };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [products]);

  // Authenticated customer live sync
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setCustomerOrders([]);
      setCustomerQuotes([]);
      setCustomerInvoices([]);
      return;
    }

    const unsubCust = onSnapshot(
      doc(db, 'customers', uid),
      (snap) => {
        if (snap.exists()) setCustomerProfile(snap.data() as Customer);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `customers/${uid}`)
    );

    const unsubWishlist = onSnapshot(
      doc(db, 'wishlists', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { productIds?: string[] };
          if (Array.isArray(data.productIds)) setWishlistIds(data.productIds);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `wishlists/${uid}`)
    );

    const unsubCompare = onSnapshot(
      doc(db, 'compareProducts', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { productIds?: string[] };
          if (Array.isArray(data.productIds)) setCompareIds(data.productIds);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `compareProducts/${uid}`)
    );

    const ordersQ = query(
      fsCollection(db, 'orders'),
      where('customerId', '==', uid),
      limit(50)
    );
    const unsubOrders = onSnapshot(
      ordersQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as Order), orderId: d.id }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setCustomerOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const quotesQ = query(
      fsCollection(db, 'quotations'),
      where('customerId', '==', uid),
      limit(30)
    );
    const unsubQuotes = onSnapshot(
      quotesQ,
      (snap) => {
        setCustomerQuotes(snap.docs.map((d) => ({ ...(d.data() as Quotation), quotationId: d.id })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'quotations')
    );

    const invQ = query(
      fsCollection(db, 'invoices'),
      where('customerId', '==', uid),
      limit(30)
    );
    const unsubInvoices = onSnapshot(
      invQ,
      (snap) => {
        setCustomerInvoices(snap.docs.map((d) => ({ ...(d.data() as Invoice), invoiceId: d.id })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
    );

    return () => {
      unsubCust();
      unsubWishlist();
      unsubCompare();
      unsubOrders();
      unsubQuotes();
      unsubInvoices();
    };
  }, [authReady, uid]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
    recordCartActivityTelemetry(cart, language);
  }, [cart, language]);

  useEffect(() => {
    recordSessionAttribution(language);
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore
    }
  }, [wishlistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(compareIds));
    } catch {
      // ignore
    }
  }, [compareIds]);

  const isAdmin = useMemo(() => {
    if (!user?.emailVerified) return false;
    if (user.email === 'brandontanner9824@gmail.com') return true;
    return staffRole?.status === 'active' && staffRole.role === 'admin';
  }, [user, staffRole]);

  const isStaff = useMemo(() => {
    if (isAdmin) return true;
    return Boolean(user?.emailVerified && staffRole?.status === 'active');
  }, [isAdmin, user, staffRole]);

  const hasPermission = useCallback(
    (perm: string) => {
      if (isAdmin) return true;
      if (!isStaff || !staffRole) return false;
      return staffRole.permissions.includes(perm);
    },
    [isAdmin, isStaff, staffRole]
  );

  // Sync enterprise account operating centre state per authenticated uid (or guest)
  useEffect(() => {
    const loaded = loadEnterpriseState(uid);
    if (isAdmin) {
      loaded.accountType = 'super_admin';
    } else if (isStaff && loaded.accountType === 'guest') {
      loaded.accountType = 'support_agent';
    } else if (uid && loaded.accountType === 'guest') {
      loaded.accountType = 'registered';
    }
    if (customerProfile?.loyaltyPoints && customerProfile.loyaltyPoints > loaded.loyaltyPoints) {
      loaded.loyaltyPoints = customerProfile.loyaltyPoints;
    }
    setEnterpriseState(loaded);
  }, [uid, isAdmin, isStaff, customerProfile?.loyaltyPoints]);

  useEffect(() => {
    if (!authReady) return;
    saveEnterpriseState(uid, enterpriseState);
    if (uid && user?.email) {
      upsertAdminCustomerSummary({
        uid,
        fullName: customerProfile?.fullName || user.displayName || user.email.split('@')[0],
        email: user.email,
        accountType: enterpriseState.accountType,
        loyaltyPoints: enterpriseState.loyaltyPoints,
        storeCreditEur: enterpriseState.storeCreditEur,
        status: enterpriseState.suspendedByAdmin ? 'suspended' : 'active',
        ordersCount: customerOrders.length,
        totalSpendEur: customerOrders.reduce((s, o) => s + (o.grandTotal || 0), 0),
        updatedAt: new Date().toISOString(),
      });
    }
  }, [authReady, uid, user, enterpriseState, customerProfile?.fullName, customerOrders]);

  // Cross-device Firestore cart restore when user signs in with empty local cart
  useEffect(() => {
    if (!authReady || !uid || !user?.emailVerified) return;
    getDoc(doc(db, 'customers', uid, 'savedCarts', 'active_cart'))
      .then((snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as { items?: SavedCartItem[] };
        if (Array.isArray(data.items) && data.items.length > 0 && cart.length === 0) {
          setCart(data.items);
        }
      })
      .catch(() => {
        // Optional sync; localStorage cart still active
      });
  }, [authReady, uid, user?.emailVerified]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist active cart across devices to customers/{uid}/savedCarts/active_cart
  useEffect(() => {
    if (!authReady || !uid || !user?.emailVerified || !customerProfile) return;
    setDoc(doc(db, 'customers', uid, 'savedCarts', 'active_cart'), {
      cartId: 'active_cart',
      name: `Active ${enterpriseState.cartType} cart`,
      items: cart.slice(0, 100),
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // ignore if rules block
    });
  }, [authReady, uid, user?.emailVerified, customerProfile, cart, enterpriseState.cartType]);

  // Staff-wide orders for live Best Sellers computation & telemetry
  useEffect(() => {
    if (!isStaff || !hasPermission('orders:read')) {
      setStaffOrders([]);
      return;
    }
    const q = query(fsCollection(db, 'orders'), limit(150));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setStaffOrders(snap.docs.map((d) => ({ ...(d.data() as Order), orderId: d.id })));
      },
      () => setStaffOrders([])
    );
    return unsub;
  }, [isStaff, hasPermission]);

  const allVisibleOrders = useMemo(() => {
    const map = new Map<string, Order>();
    customerOrders.forEach((o) => map.set(o.orderNumber || o.orderId || Math.random().toString(), o));
    staffOrders.forEach((o) => map.set(o.orderNumber || o.orderId || Math.random().toString(), o));
    return Array.from(map.values());
  }, [customerOrders, staffOrders]);

  const updateEnterpriseState = useCallback(
    (updater: (prev: EnterpriseAccountState) => EnterpriseAccountState) => {
      setEnterpriseState((prev) => updater(prev));
    },
    []
  );

  const upsertOrderExtension = useCallback((record: OrderExtensionRecord) => {
    saveOrderExtension(record);
    setOrderExtensions(loadOrderExtensions());
  }, []);

  const refreshCmsFromFirestore = useCallback(async () => {
    const canManage = isAdmin || hasPermission('content:write');
    const remote = await fetchCmsPlatformFromFirestore(activeDb, canManage);
    if (Object.keys(remote).length === 0) return;
    setCmsState((prev) => {
      const merge = <T extends object>(
        localList: T[],
        remoteList: T[] | undefined,
        key: keyof T
      ): T[] => {
        if (!remoteList || remoteList.length === 0) return localList;
        const map = new Map<string, T>();
        localList.forEach((item) => map.set(String(item[key]), item));
        remoteList.forEach((item) => map.set(String(item[key]), item));
        return Array.from(map.values());
      };
      return {
        pages: merge(prev.pages, remote.pages, 'pageId'),
        brandPages: merge(prev.brandPages, remote.brandPages, 'pageId'),
        landingPages: merge(prev.landingPages, remote.landingPages, 'pageId'),
        articles: merge(prev.articles, remote.articles, 'contentId'),
        blogs: merge(prev.blogs, remote.blogs, 'contentId'),
        guides: merge(prev.guides, remote.guides, 'contentId'),
        faqs: merge(prev.faqs, remote.faqs, 'faqId'),
        banners: merge(prev.banners, remote.banners, 'bannerId'),
        promotions: merge(prev.promotions, remote.promotions, 'promotionId'),
        campaigns: merge(prev.campaigns, remote.campaigns, 'campaignId'),
        newsletters: merge(prev.newsletters, remote.newsletters, 'newsletterId'),
        emailTemplates: merge(prev.emailTemplates, remote.emailTemplates, 'templateId'),
        marketingSegments: merge(prev.marketingSegments, remote.marketingSegments, 'segmentId'),
        homepageSections: merge(prev.homepageSections, remote.homepageSections, 'sectionId'),
        contentAnalytics: merge(prev.contentAnalytics, remote.contentAnalytics, 'metricId'),
        mediaAssets: merge(prev.mediaAssets, remote.mediaAssets, 'assetId'),
        notificationsLog: merge(prev.notificationsLog, remote.notificationsLog, 'notifId'),
      };
    });
  }, [activeDb, isAdmin, hasPermission]);

  useEffect(() => {
    void refreshCmsFromFirestore();
  }, [refreshCmsFromFirestore]);

  const forceResyncFirestore = useCallback(async () => {
    setSyncGeneration((g) => g + 1);
    await Promise.allSettled([refreshStorageProducts(), refreshCmsFromFirestore()]);
    setLastSyncedAt(new Date().toISOString());
  }, [refreshStorageProducts, refreshCmsFromFirestore]);

  const saveCmsPage = useCallback(
    async (page: CmsPageEntity) => {
      const key = page.collectionKind || 'pages';
      setCmsState((prev) => ({
        ...prev,
        [key]: [page, ...prev[key].filter((p) => p.pageId !== page.pageId)],
      }));
      return writeCmsDocument(activeDb, key, page.pageId, { ...page });
    },
    [activeDb]
  );

  const deleteCmsPage = useCallback(
    async (page: CmsPageEntity) => {
      const key = page.collectionKind || 'pages';
      setCmsState((prev) => ({
        ...prev,
        [key]: prev[key].filter((p) => p.pageId !== page.pageId),
      }));
      await deleteCmsDocument(activeDb, key, page.pageId);
    },
    [activeDb]
  );

  const saveEditorialItem = useCallback(
    async (item: EditorialContentEntity) => {
      const col = item.kind === 'guide' ? 'guides' : item.kind === 'blog' ? 'blogs' : 'articles';
      setCmsState((prev) => ({
        ...prev,
        [col]: [item, ...prev[col].filter((e) => e.contentId !== item.contentId)],
      }));
      return writeCmsDocument(activeDb, col, item.contentId, { ...item });
    },
    [activeDb]
  );

  const deleteEditorialItem = useCallback(
    async (item: EditorialContentEntity) => {
      const col = item.kind === 'guide' ? 'guides' : item.kind === 'blog' ? 'blogs' : 'articles';
      setCmsState((prev) => ({
        ...prev,
        [col]: prev[col].filter((e) => e.contentId !== item.contentId),
      }));
      await deleteCmsDocument(activeDb, col, item.contentId);
    },
    [activeDb]
  );

  const saveFaqEntry = useCallback(
    async (faq: FaqEntryEntity) => {
      setCmsState((prev) => ({
        ...prev,
        faqs: [faq, ...prev.faqs.filter((f) => f.faqId !== faq.faqId)],
      }));
      return writeCmsDocument(activeDb, 'faqs', faq.faqId, { ...faq });
    },
    [activeDb]
  );

  const deleteFaqEntry = useCallback(
    async (faqId: string) => {
      setCmsState((prev) => ({
        ...prev,
        faqs: prev.faqs.filter((f) => f.faqId !== faqId),
      }));
      await deleteCmsDocument(activeDb, 'faqs', faqId);
    },
    [activeDb]
  );

  const saveTargetedBanner = useCallback(
    async (banner: TargetedBannerEntity) => {
      setCmsState((prev) => ({
        ...prev,
        banners: [banner, ...prev.banners.filter((b) => b.bannerId !== banner.bannerId)],
      }));
      return writeCmsDocument(activeDb, 'banners', banner.bannerId, { ...banner });
    },
    [activeDb]
  );

  const deleteTargetedBanner = useCallback(
    async (bannerId: string) => {
      setCmsState((prev) => ({
        ...prev,
        banners: prev.banners.filter((b) => b.bannerId !== bannerId),
      }));
      await deleteCmsDocument(activeDb, 'banners', bannerId);
    },
    [activeDb]
  );

  const savePromotion = useCallback(
    async (promo: PromotionEntity) => {
      setCmsState((prev) => ({
        ...prev,
        promotions: [promo, ...prev.promotions.filter((p) => p.promotionId !== promo.promotionId)],
      }));
      return writeCmsDocument(activeDb, 'promotions', promo.promotionId, { ...promo });
    },
    [activeDb]
  );

  const deletePromotion = useCallback(
    async (promotionId: string) => {
      setCmsState((prev) => ({
        ...prev,
        promotions: prev.promotions.filter((p) => p.promotionId !== promotionId),
      }));
      await deleteCmsDocument(activeDb, 'promotions', promotionId);
    },
    [activeDb]
  );

  const saveEmailTemplate = useCallback(
    async (tpl: EmailTemplateEntity) => {
      setCmsState((prev) => ({
        ...prev,
        emailTemplates: [tpl, ...prev.emailTemplates.filter((t) => t.templateId !== tpl.templateId)],
      }));
      return writeCmsDocument(activeDb, 'emailTemplates', tpl.templateId, { ...tpl });
    },
    [activeDb]
  );

  const saveMarketingSegment = useCallback(
    async (seg: MarketingSegmentEntity) => {
      setCmsState((prev) => ({
        ...prev,
        marketingSegments: [
          seg,
          ...prev.marketingSegments.filter((s) => s.segmentId !== seg.segmentId),
        ],
      }));
      return writeCmsDocument(activeDb, 'marketingSegments', seg.segmentId, { ...seg });
    },
    [activeDb]
  );

  const saveMarketingCampaign = useCallback(
    async (cmp: MarketingCampaignEntity) => {
      setCmsState((prev) => ({
        ...prev,
        campaigns: [cmp, ...prev.campaigns.filter((c) => c.campaignId !== cmp.campaignId)],
      }));
      return writeCmsDocument(activeDb, 'campaigns', cmp.campaignId, { ...cmp });
    },
    [activeDb]
  );

  const saveHomepageSection = useCallback(
    async (sec: HomepageSectionEntity) => {
      setCmsState((prev) => ({
        ...prev,
        homepageSections: [
          sec,
          ...prev.homepageSections.filter((s) => s.sectionId !== sec.sectionId),
        ],
      }));
      return writeCmsDocument(activeDb, 'homepageSections', sec.sectionId, { ...sec });
    },
    [activeDb]
  );

  const reorderHomepageSections = useCallback(
    async (lang: SupportedLanguage, ordered: HomepageSectionEntity[]) => {
      const now = new Date().toISOString();
      const updated = ordered.map((item, idx) => ({
        ...item,
        language: lang,
        sortOrder: idx + 1,
        updatedAt: now,
      }));
      setCmsState((prev) => ({
        ...prev,
        homepageSections: [
          ...prev.homepageSections.filter((s) => s.language !== lang),
          ...updated,
        ],
      }));
      await Promise.all(
        updated.map((s) => writeCmsDocument(activeDb, 'homepageSections', s.sectionId, { ...s }))
      );
    },
    [activeDb]
  );

  const saveMediaAsset = useCallback(
    async (asset: MediaAssetEntity) => {
      setCmsState((prev) => ({
        ...prev,
        mediaAssets: [asset, ...prev.mediaAssets.filter((m) => m.assetId !== asset.assetId)],
      }));
      return writeCmsDocument(activeDb, 'mediaAssets', asset.assetId, { ...asset });
    },
    [activeDb]
  );

  const deleteMediaAsset = useCallback(
    async (assetId: string) => {
      setCmsState((prev) => ({
        ...prev,
        mediaAssets: prev.mediaAssets.filter((m) => m.assetId !== assetId),
      }));
      await deleteCmsDocument(activeDb, 'mediaAssets', assetId);
    },
    [activeDb]
  );

  const dispatchNotificationBroadcast = useCallback(
    async (notif: NotificationBroadcastEntity) => {
      setCmsState((prev) => ({
        ...prev,
        notificationsLog: [
          notif,
          ...prev.notificationsLog.filter((n) => n.notifId !== notif.notifId),
        ],
      }));
      return writeCmsDocument(activeDb, 'notificationsLog', notif.notifId, { ...notif });
    },
    [activeDb]
  );

  const trackContentEngagement = useCallback(
    (evt: {
      language: SupportedLanguage;
      contentType: string;
      contentId: string;
      title: string;
      event: 'view' | 'click' | 'conversion';
      timeSeconds?: number;
      revenueEur?: number;
      trafficSource?: string;
      campaignId?: string;
    }) => {
      const safeId = `met_${evt.contentType}_${evt.contentId}_${evt.language}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 120);
      const now = new Date().toISOString();
      setCmsState((prev) => {
        const existing = prev.contentAnalytics.find((m) => m.metricId === safeId);
        const nextRow = existing
          ? {
              ...existing,
              views: existing.views + (evt.event === 'view' ? 1 : 0),
              clicks: existing.clicks + (evt.event === 'click' ? 1 : 0),
              conversions: existing.conversions + (evt.event === 'conversion' ? 1 : 0),
              totalTimeSeconds: existing.totalTimeSeconds + (evt.timeSeconds || 0),
              revenueEur: existing.revenueEur + (evt.revenueEur || 0),
              trafficSource: evt.trafficSource || existing.trafficSource || 'direct',
              campaignId: evt.campaignId || existing.campaignId,
              updatedAt: now,
            }
          : {
              metricId: safeId,
              language: evt.language,
              contentType: evt.contentType,
              contentId: evt.contentId,
              title: evt.title.slice(0, 200),
              views: evt.event === 'view' ? 1 : 0,
              clicks: evt.event === 'click' ? 1 : 0,
              conversions: evt.event === 'conversion' ? 1 : 0,
              totalTimeSeconds: evt.timeSeconds || 0,
              revenueEur: evt.revenueEur || 0,
              trafficSource: evt.trafficSource || (affiliateRefCode ? `affiliate:${affiliateRefCode}` : 'direct'),
              campaignId: evt.campaignId,
              updatedAt: now,
            };

        if (isAdmin || hasPermission('content:write')) {
          void writeCmsDocument(activeDb, 'contentAnalytics', safeId, { ...nextRow });
        }

        return {
          ...prev,
          contentAnalytics: [
            nextRow,
            ...prev.contentAnalytics.filter((m) => m.metricId !== safeId),
          ].slice(0, 300),
        };
      });
    },
    [activeDb, affiliateRefCode, isAdmin, hasPermission]
  );

  const categoryMap = useMemo(() => {
    const m = new Map<string, Category>();
    categories.forEach((c) => m.set(c.categoryId, c));
    return m;
  }, [categories]);

  const categoryTree = useMemo(() => buildCategoryTree(categories), [categories]);

  const brandMap = useMemo(() => {
    const m = new Map<string, Brand>();
    brands.forEach((b) => m.set(b.brandId, b));
    return m;
  }, [brands]);

  const addToCart = useCallback(
    (product: Product, quantity = 1, variant?: ProductVariant) => {
      const variantId = variant?.variantId;
      const variantLabel = variant
        ? Object.entries(variant.attributes || {})
            .map(([k, v]) => `${k}: ${v}`)
            .join(' · ')
        : undefined;
      const itemSku = variant?.sku || product.sku;
      const itemPrice = variant ? variant.price : product.price;
      const itemSalePrice = variant ? variant.salePrice : product.salePrice;
      const itemImage = variant?.image || product.mainImage;

      setCart((prev) => {
        const existing = prev.find(
          (i) => i.productId === product.productId && (i.variantId || '') === (variantId || '')
        );
        if (existing) {
          return prev.map((i) =>
            i.productId === product.productId && (i.variantId || '') === (variantId || '')
              ? { ...i, quantity: i.quantity + quantity }
              : i
          );
        }
        return [
          ...prev,
          {
            productId: product.productId,
            ...(variantId ? { variantId } : {}),
            ...(variantLabel ? { variantLabel } : {}),
            sku: itemSku,
            productName: product.productName,
            slug: product.slug,
            mainImage: itemImage,
            price: itemPrice,
            salePrice: itemSalePrice,
            currency: product.currency || 'EUR',
            quantity,
          },
        ];
      });

      const effective =
        typeof itemSalePrice === 'number' && itemSalePrice > 0 && itemSalePrice < itemPrice
          ? itemSalePrice
          : itemPrice;

      trackEcommerceEvent('add_to_cart', {
        currency: product.currency || 'EUR',
        value: effective * quantity,
        items: [{ item_id: itemSku, item_name: product.productName, variant: variantLabel, quantity }],
      });
      recordProductEngagementTelemetry({
        productId: product.productId,
        sku: itemSku,
        event: 'add_to_cart',
      });
      setCartOpen(true);
    },
    []
  );

  const updateCartQty = useCallback(
    (productId: string, quantity: number, variantId?: string) => {
      const targetV = variantId || '';
      if (quantity <= 0) {
        setCart((prev) =>
          prev.filter((i) => !(i.productId === productId && (i.variantId || '') === targetV))
        );
        return;
      }
      setCart((prev) =>
        prev.map((i) =>
          i.productId === productId && (i.variantId || '') === targetV
            ? { ...i, quantity }
            : i
        )
      );
    },
    []
  );

  const removeFromCart = useCallback((productId: string, variantId?: string) => {
    const targetV = variantId || '';
    setCart((prev) =>
      prev.filter((i) => !(i.productId === productId && (i.variantId || '') === targetV))
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const replaceCartItems = useCallback((items: SavedCartItem[]) => {
    setCart(items);
  }, []);

  const setCartChannelType = useCallback((cartType: CartChannelType) => {
    setEnterpriseState((prev) => ({ ...prev, cartType }));
  }, []);

  const moveCartItemToSavedForLater = useCallback((item: SavedCartItem) => {
    setCart((prev) =>
      prev.filter((i) => !(i.productId === item.productId && (i.variantId || '') === (item.variantId || '')))
    );
    setEnterpriseState((prev) => {
      const exists = prev.savedForLater.some(
        (s) => s.productId === item.productId && (s.variantId || '') === (item.variantId || '')
      );
      if (exists) return prev;
      return { ...prev, savedForLater: [item, ...prev.savedForLater].slice(0, 50) };
    });
  }, []);

  const restoreSavedForLaterItem = useCallback((item: SavedCartItem) => {
    setEnterpriseState((prev) => ({
      ...prev,
      savedForLater: prev.savedForLater.filter(
        (s) => !(s.productId === item.productId && (s.variantId || '') === (item.variantId || ''))
      ),
    }));
    setCart((prev) => {
      const existing = prev.find(
        (i) => i.productId === item.productId && (i.variantId || '') === (item.variantId || '')
      );
      if (existing) {
        return prev.map((i) =>
          i.productId === item.productId && (i.variantId || '') === (item.variantId || '')
            ? { ...i, quantity: i.quantity + item.quantity }
            : i
        );
      }
      return [...prev, item];
    });
  }, []);

  const saveCurrentCartBundle = useCallback(
    (name: string): SavedCartBundle => {
      const snapshot: Record<string, number> = {};
      cart.forEach((c) => {
        snapshot[c.productId] = getEffectivePrice({ price: c.price, salePrice: c.salePrice } as Product);
      });
      const bundle: SavedCartBundle = {
        id: `cart_bundle_${Date.now()}`,
        name: name.trim() || `Saved ${enterpriseState.cartType} Cart`,
        cartType: enterpriseState.cartType,
        items: cart,
        savedAt: new Date().toISOString(),
        priceSnapshot: snapshot,
      };
      setEnterpriseState((prev) => ({
        ...prev,
        savedCartBundles: [bundle, ...prev.savedCartBundles].slice(0, 20),
      }));
      return bundle;
    },
    [cart, enterpriseState.cartType]
  );

  const restoreCartBundle = useCallback(
    (bundleId: string) => {
      const found = enterpriseState.savedCartBundles.find((b) => b.id === bundleId);
      if (!found) return;
      setCart(found.items);
      setEnterpriseState((prev) => ({ ...prev, cartType: found.cartType }));
      setCartOpen(true);
    },
    [enterpriseState.savedCartBundles]
  );

  const markNotificationRead = useCallback((id: string) => {
    setEnterpriseState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setEnterpriseState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const submitNewsletterSubscription = useCallback(
    async (input: {
      name: string;
      email: string;
      interests: string[];
      marketingOptIn: boolean;
    }) => {
      const now = new Date().toISOString();
      const safeId = `sub_${Date.now()}_${input.email.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`;
      const subscriberDoc: NewsletterSubscriberEntity = {
        newsletterId: safeId,
        language,
        name: input.name.trim() || input.email.split('@')[0],
        email: input.email.trim(),
        interests: input.interests.slice(0, 20),
        marketingOptIn: Boolean(input.marketingOptIn),
        status: 'subscribed',
        subscribedAt: now,
      };
      try {
        localStorage.setItem('sfs_newsletter_v1', JSON.stringify(subscriberDoc));
      } catch {
        // ignore
      }
      setNewsletterSubscribed(true);
      setCmsState((prev) => ({
        ...prev,
        newsletters: [subscriberDoc, ...prev.newsletters.filter((n) => n.email !== subscriberDoc.email)],
      }));
      void writeCmsDocument(activeDb, 'newsletters', safeId, { ...subscriberDoc });
      setEnterpriseState((prev) => ({
        ...prev,
        notifications: [
          {
            id: `notif_news_${Date.now()}`,
            category: 'system' as const,
            title: 'Newsletter Preferences Updated',
            body: `Subscribed ${input.email} (${language.toUpperCase()}) for ${input.interests.length || 'all'} marketplace alerts.`,
            read: false,
            href: '/account',
            createdAt: now,
          },
          ...prev.notifications,
        ].slice(0, 80),
      }));
    },
    [activeDb, language]
  );

  const cartSubtotal = useMemo(
    () =>
      cart.reduce((sum, item) => {
        const unit =
          typeof item.salePrice === 'number' &&
          item.salePrice > 0 &&
          item.salePrice < item.price
            ? item.salePrice
            : item.price;
        return sum + unit * item.quantity;
      }, 0),
    [cart]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const adding = !wishlistIds.includes(productId);
      const next = adding
        ? [productId, ...wishlistIds].slice(0, 200)
        : wishlistIds.filter((id) => id !== productId);
      setWishlistIds(next);

      if (adding) {
        const prod = products.find((p) => p.productId === productId);
        recordCustomerBehaviourSignal({
          event: 'wishlist_add',
          productId,
          categoryId: prod?.categoryId,
          brandName: prod?.brandId ? brandMap.get(prod.brandId)?.brandName || prod.brandId : undefined,
        });
      }

      if (user?.uid && user.emailVerified) {
        try {
          await setDoc(doc(db, 'wishlists', user.uid), {
            customerId: user.uid,
            productIds: next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `wishlists/${user.uid}`);
        }
      }
    },
    [wishlistIds, user, products, brandMap]
  );

  const toggleCompare = useCallback(
    async (productId: string) => {
      const adding = !compareIds.includes(productId);
      const next = adding
        ? [productId, ...compareIds].slice(0, 4)
        : compareIds.filter((id) => id !== productId);
      setCompareIds(next);

      if (adding) {
        const prod = products.find((p) => p.productId === productId);
        recordCustomerBehaviourSignal({
          event: 'compare_add',
          productId,
          categoryId: prod?.categoryId,
          brandName: prod?.brandId ? brandMap.get(prod.brandId)?.brandName || prod.brandId : undefined,
        });
      }

      if (user?.uid && user.emailVerified) {
        try {
          await setDoc(doc(db, 'compareProducts', user.uid), {
            customerId: user.uid,
            productIds: next,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `compareProducts/${user.uid}`);
        }
      }
    },
    [compareIds, user, products, brandMap]
  );

  const connectStorageProductsToFirestore = useCallback(
    async (status: 'active' | 'pending_review' = 'active') => {
      const groups =
        storageProductGroups.length > 0
          ? storageProductGroups
          : await discoverStorageProductFolders();

      if (groups.length === 0) {
        return { created: 0, updated: 0 };
      }

      const existingBySku = new Map<string, Product>();
      const existingIds = new Set<string>();
      for (const rec of firestoreProductRecords) {
        const p = rec.product;
        existingIds.add(p.productId.toLowerCase());
        if (p.sku) existingBySku.set(p.sku.trim().toLowerCase(), p);
      }

      // Ensure source categories (L1 + L2) exist in Firestore when syncing for the first time
      if (firestoreCategories.length === 0) {
        const catBatch = writeBatch(activeDb);
        let order = 1;
        for (const cat of categories) {
          catBatch.set(
            doc(activeDb, 'categories', cat.categoryId),
            {
              categoryId: cat.categoryId,
              categoryName: cat.categoryName,
              slug: cat.slug,
              parentCategory: cat.parentCategory || null,
              level: cat.level,
              ancestorIds: cat.ancestorIds || [],
              fullPath: cat.fullPath || cat.slug,
              image: cat.image || '',
              description: cat.description || '',
              featured: Boolean(cat.featured),
              popular: Boolean(cat.popular),
              sortOrder: order++,
              status: 'active',
              createdAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
        await catBatch.commit();
      }

      const fallbackCategoryId =
        firestoreCategories[0]?.categoryId || categories[0]?.categoryId || 'cat_import_staging';
      const operations: Array<{
        mode: 'create' | 'update';
        docId: string;
        payload: Record<string, unknown>;
      }> = [];

      for (const folder of groups) {
        const skuKey = folder.sku.trim().toLowerCase();
        const existing = existingBySku.get(skuKey);
        if (existing) {
          if (!existing.mainImage && folder.mainImage) {
            operations.push({
              mode: 'update',
              docId: existing.productId,
              payload: {
                mainImage: folder.mainImage,
                galleryImages:
                  existing.galleryImages && existing.galleryImages.length > 0
                    ? existing.galleryImages.slice(0, 24)
                    : folder.galleryImages.slice(0, 24),
                updatedAt: serverTimestamp(),
              },
            });
          }
          continue;
        }

        const rawSanitized = folder.sku.replace(/[^a-zA-Z0-9_-]/g, '_');
        let docId = (slugify(folder.sku) || rawSanitized || `sku_${Date.now()}`).slice(0, 120);
        if (existingIds.has(docId.toLowerCase())) {
          docId =
            rawSanitized && !existingIds.has(rawSanitized.toLowerCase())
              ? rawSanitized.slice(0, 120)
              : `${docId}_${folder.sourceFolder.replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 120);
        }
        existingIds.add(docId.toLowerCase());

        const enriched = buildCatalogEnrichment(folder);
        const sourceCatId =
          firestoreCategories.find((c) => c.categoryId === enriched.categoryId)?.categoryId ||
          enriched.categoryId ||
          fallbackCategoryId;

        const searchTokens = buildSearchTokens({
          productName: enriched.productName,
          sku: enriched.sku,
          barcode: enriched.barcode,
          brandName: enriched.brandName,
          tags: [folder.sourceFolder, enriched.categoryName, enriched.subcategoryName],
        }).slice(0, 60);

        operations.push({
          mode: 'create',
          docId,
          payload: {
            productId: docId,
            productName: enriched.productName.slice(0, 240),
            slug: enriched.slug.slice(0, 240),
            sku: enriched.sku.slice(0, 64),
            barcode: enriched.barcode.slice(0, 64),
            brandId: enriched.brandId.slice(0, 128),
            categoryId: sourceCatId,
            subcategoryId: enriched.subcategoryId.slice(0, 128),
            departmentId: enriched.departmentId.slice(0, 128),
            categoryPath: enriched.categoryPath.slice(0, 8),
            supplierId: enriched.supplierId.slice(0, 128),
            supplierSku: enriched.supplierSku.slice(0, 64),
            condition: enriched.condition,
            taxClass: enriched.taxClass,
            countryOfOrigin: enriched.countryOfOrigin.slice(0, 120),
            warranty: enriched.warranty.slice(0, 240),
            shippingInfo: enriched.shippingInfo.slice(0, 400),
            returnInfo: enriched.returnInfo.slice(0, 400),
            price: 0,
            costPrice: 0,
            currency: 'EUR',
            shortDescription: enriched.shortDescription.slice(0, 600),
            longDescription: enriched.longDescription.slice(0, 10000),
            highlights: enriched.highlights.slice(0, 20),
            specifications: enriched.specifications,
            attributes: enriched.attributes,
            mainImage: folder.mainImage,
            mainImageAlt: enriched.productName.slice(0, 240),
            galleryImages: folder.galleryImages.slice(0, 24),
            stockQuantity: 12,
            stockStatus: 'in_stock',
            weight: enriched.weight,
            length: enriched.length,
            width: enriched.width,
            height: enriched.height,
            status,
            tags: [
              folder.sourceFolder,
              folder.sku,
              enriched.categoryName,
              enriched.subcategoryName,
            ].slice(0, 25),
            searchTokens,
            featured: enriched.featured,
            bestSeller: enriched.bestSeller,
            trending: enriched.trending,
            newArrival: enriched.newArrival,
            seoTitle: enriched.seoTitle.slice(0, 160),
            seoDescription: enriched.seoDescription.slice(0, 320),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      let created = 0;
      let updated = 0;
      const chunkSize = 350;

      for (let i = 0; i < operations.length; i += chunkSize) {
        const batch = writeBatch(activeDb);
        const slice = operations.slice(i, i + chunkSize);
        for (const op of slice) {
          const ref = doc(activeDb, activeProductsCollection, op.docId);
          if (op.mode === 'create') {
            batch.set(ref, op.payload, { merge: true });
            created++;
          } else {
            batch.update(ref, op.payload);
            updated++;
          }
        }
        await batch.commit();
      }

      return { created, updated };
    },
    [
      activeDb,
      storageProductGroups,
      firestoreProductRecords,
      firestoreCategories,
      categories,
      activeProductsCollection,
    ]
  );

  const [petsnowSyncRunning, setPetsnowSyncRunning] = useState(false);
  const [petsnowSyncProgress, setPetsnowSyncProgress] = useState<PetsnowSyncProgress>({
    phase: 'idle',
    percent: 0,
    message: 'Ready to synchronize petsnow Firestore catalog.',
    processedCount: 0,
    totalCount: 0,
  });
  const [petsnowSyncReport, setPetsnowSyncReport] = useState<PetsnowSyncReport | null>(() =>
    loadCachedPetsnowSyncReport()
  );
  const syncInFlightRef = useRef(false);
  const autoDeltaAttemptedRef = useRef(false);

  const runPetsnowFullSync = useCallback(
    async (opts?: {
      dryRun?: boolean;
      forceFullRefresh?: boolean;
      scopes?: Partial<PetsnowSyncScopes>;
    }): Promise<PetsnowSyncReport> => {
      if (syncInFlightRef.current && petsnowSyncReport) {
        return petsnowSyncReport;
      }
      syncInFlightRef.current = true;
      setPetsnowSyncRunning(true);
      try {
        const report = await runPetsnowCatalogSync({
          db: activeDb,
          primaryProductsCollection: activeProductsCollection,
          dryRun: opts?.dryRun ?? false,
          forceFullRefresh: opts?.forceFullRefresh ?? true,
          scopes: opts?.scopes,
          actorEmail: user?.email || 'system',
          onProgress: (p) => setPetsnowSyncProgress(p),
        });
        setPetsnowSyncReport(report);
        if (!opts?.dryRun && (report.productsUpdated > 0 || report.categoriesUpdated > 0 || report.brandsUpdated > 0)) {
          await forceResyncFirestore();
        }
        return report;
      } finally {
        syncInFlightRef.current = false;
        setPetsnowSyncRunning(false);
      }
    },
    [activeDb, activeProductsCollection, user?.email, forceResyncFirestore, petsnowSyncReport]
  );

  // Automatic quota-safe delta sync on load once authenticated staff/admin hydrates live petsnow catalog
  useEffect(() => {
    if (
      !authReady ||
      !isStaff ||
      !firestoreLoaded ||
      firestoreProductRecords.length === 0 ||
      autoDeltaAttemptedRef.current ||
      syncInFlightRef.current
    ) {
      return;
    }
    autoDeltaAttemptedRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const checkpoint = await readPetsnowSyncCheckpoint(activeDb);
        if (cancelled) return;
        const alreadyCurrent =
          checkpoint !== null &&
          checkpoint.syncVersion >= PETSNOW_SYNC_ENGINE_VERSION &&
          checkpoint.productsScanned === firestoreProductRecords.length;

        if (alreadyCurrent) {
          setPetsnowSyncProgress({
            phase: 'completed',
            percent: 100,
            message: `Up to date (${checkpoint.productsScanned} products verified at v${checkpoint.syncVersion}).`,
            processedCount: checkpoint.productsScanned,
            totalCount: checkpoint.productsScanned,
          });
          return;
        }

        await runPetsnowFullSync({
          dryRun: false,
          forceFullRefresh: false,
          scopes: {
            products: true,
            catalogs: true,
            photos: true,
            descriptions: true,
            includeSiblingCollections: true,
            probeLiveImages: false,
          },
        });
      } catch (err) {
        console.warn('Automatic petsnow delta sync skipped:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    isStaff,
    firestoreLoaded,
    firestoreProductRecords.length,
    activeDb,
    runPetsnowFullSync,
  ]);

  const value: StoreContextValue = {
    authReady,
    user,
    customerProfile,
    staffRole,
    isAdmin,
    isStaff,
    hasPermission,
    signIn: async () => {
      await signInWithGoogle();
    },
    signOut: async () => {
      await logoutUser();
    },
    language,
    setLanguage,
    activeWebsiteId,
    setActiveWebsiteId,
    activeDatabaseId,
    activeDb,
    switchFirestoreDatabase,
    activeProductsCollection,
    switchProductsCollection,
    storageProductGroups,
    storageScanLoading,
    firestoreProductCount: firestoreProductRecords.length,
    isStorageCatalogActive,
    refreshStorageProducts,
    connectStorageProductsToFirestore,
    catalogLoading,
    lastSyncedAt,
    syncEventCount,
    forceResyncFirestore,
    petsnowSyncRunning,
    petsnowSyncProgress,
    petsnowSyncReport,
    runPetsnowFullSync,
    normalizedProductRecords,
    allProducts,
    products,
    getProductPath,
    categories,
    categoryTree,
    categoryMap,
    brands,
    brandMap,
    banners,
    blogPosts,
    settings,
    currencyCode,
    setCurrencyCode,
    currencyRates,
    updateCurrencyRate,
    formatPrice,
    recentlyViewedIds,
    recentSearches,
    cart,
    cartOpen,
    setCartOpen,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    replaceCartItems,
    cartSubtotal,
    cartCount,
    wishlistIds,
    toggleWishlist,
    compareIds,
    toggleCompare,
    customerOrders,
    allVisibleOrders,
    customerQuotes,
    customerInvoices,
    enterpriseState,
    updateEnterpriseState,
    setCartChannelType,
    moveCartItemToSavedForLater,
    restoreSavedForLaterItem,
    saveCurrentCartBundle,
    restoreCartBundle,
    markNotificationRead,
    markAllNotificationsRead,
    orderExtensions,
    upsertOrderExtension,
    submitNewsletterSubscription,
    newsletterSubscribed,
    cmsState,
    affiliateRefCode,
    refreshCmsFromFirestore,
    saveCmsPage,
    deleteCmsPage,
    saveEditorialItem,
    deleteEditorialItem,
    saveFaqEntry,
    deleteFaqEntry,
    saveTargetedBanner,
    deleteTargetedBanner,
    savePromotion,
    deletePromotion,
    saveEmailTemplate,
    saveMarketingSegment,
    saveMarketingCampaign,
    saveHomepageSection,
    reorderHomepageSections,
    saveMediaAsset,
    deleteMediaAsset,
    dispatchNotificationBroadcast,
    trackContentEngagement,
    quickViewProduct,
    setQuickViewProduct,
    currentPath,
    navigate,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
