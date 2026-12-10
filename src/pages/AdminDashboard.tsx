import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { ArrowDown, ArrowUp, Download, Trash2, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType, uploadToStorage } from '../firebase';
import { useStore } from '../context/StoreContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { updateSeoMeta } from '../lib/analytics';
import {
  normalizeFirestoreBrand,
  normalizeFirestoreCategory,
  normalizeFirestoreProduct,
} from '../lib/catalogNormalizer';
import { buildSearchTokens, formatCurrency, slugify } from '../lib/catalogUtils';
import { buildLocalizedProductPath, isSupportedLanguage, type SupportedLanguage } from '../lib/i18n';
import {
  buildCanonicalUrl,
  CANONICAL_BRAND_NAME,
  CANONICAL_SITE_ORIGIN,
  CANONICAL_SUPPORT_EMAIL,
  normalizeStoreBrandName,
  normalizeSupportEmail,
} from '../lib/siteIdentity';
import { bootstrapMasterCategoriesInFirestore } from '../lib/masterCategoriesSeed';
import { buildMerchantCenterXmlFeed } from '../../functions/src/index';
import { ImportSyncDashboard } from '../components/admin/ImportSyncDashboard';
import { ProductManagerTab } from '../components/admin/ProductManagerTab';
import { AdminExecutiveOverview } from '../components/admin/AdminExecutiveOverview';
import { AdminOrderCustomerCommand } from '../components/admin/AdminOrderCustomerCommand';
import { AdminSupplyChainModules } from '../components/admin/AdminSupplyChainModules';
import { AdminDocumentCentre } from '../components/admin/AdminDocumentCentre';
import { AdminOperationsModules } from '../components/admin/AdminOperationsModules';
import { AdminMarketingCommand } from '../components/admin/AdminMarketingCommand';
import { AdminMarketplaceCommand } from '../components/admin/AdminMarketplaceCommand';
import { ProductAuditEngineTab } from '../components/admin/ProductAuditEngineTab';
import { AiIntelligenceCommandTab } from '../components/admin/AiIntelligenceCommandTab';
import { AdminImageDashboardTab } from '../components/admin/AdminImageDashboardTab';
import { AutonomousOperationsTab } from '../components/admin/AutonomousOperationsTab';
import { LaunchReadinessQATab } from '../components/admin/LaunchReadinessQATab';
import { AdminDescriptionCentreTab } from '../components/admin/AdminDescriptionCentreTab';
import { AutonomousRevenueTab } from '../components/admin/AutonomousRevenueTab';
import { MarketplaceGovernanceTab } from '../components/admin/MarketplaceGovernanceTab';
import { GrowthCommandCentreTab } from '../components/admin/GrowthCommandCentreTab';
import {
  loadAdminCommandState,
  saveAdminCommandState,
  type AdminCommandState,
} from '../lib/adminCommandStore';
import { compressImageToWebP } from '../lib/imageOptimizer';
import type {
  Banner,
  Brand,
  Category,
  Coupon,
  InventoryRecord,
  Invoice,
  Order,
  Product,
  PurchaseOrder,
  Quotation,
  Review,
  StaffRole,
  StockMovement,
  Supplier,
  Warehouse,
} from '../types/ecommerce';

type AdminTab =
  | 'overview'
  | 'growth_os'
  | 'marketplace_governance'
  | 'revenue_intelligence'
  | 'autonomous_ops'
  | 'launch_qa'
  | 'description_centre'
  | 'documents'
  | 'import_sync'
  | 'media_imports'
  | 'products'
  | 'enhancements'
  | 'categories'
  | 'brands'
  | 'orders'
  | 'customers'
  | 'logistics'
  | 'inventory'
  | 'scanner'
  | 'suppliers'
  | 'reviews'
  | 'marketing'
  | 'marketplace'
  | 'ai_intelligence'
  | 'image_audit'
  | 'audit_firestore'
  | 'staff'
  | 'settings';

export function AdminDashboard() {
  const {
    user,
    isAdmin,
    isStaff,
    hasPermission,
    signIn,
    settings,
    brandMap,
    categoryMap,
    normalizedProductRecords,
    orderExtensions,
    activeDb,
    activeProductsCollection,
  } = useStore();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [pendingEditProduct, setPendingEditProduct] = useState<Product | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [cmdState, setCmdState] = useState<AdminCommandState>(() => loadAdminCommandState());

  const updateCmdState = (updater: (prev: AdminCommandState) => AdminCommandState) => {
    setCmdState((prev) => {
      const next = updater(prev);
      saveAdminCommandState(next);
      return next;
    });
  };

  // Admin live collections (includes drafts & inactive records)
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [allBrands, setAllBrands] = useState<Brand[]>([]);
  const [allBanners, setAllBanners] = useState<Banner[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [allWarehouses, setAllWarehouses] = useState<Warehouse[]>([]);
  const [allInventory, setAllInventory] = useState<InventoryRecord[]>([]);
  const [allStockMovements, setAllStockMovements] = useState<StockMovement[]>([]);
  const [allSuppliers, setAllSuppliers] = useState<Supplier[]>([]);
  const [allPOs, setAllPOs] = useState<PurchaseOrder[]>([]);
  const [allQuotes, setAllQuotes] = useState<Quotation[]>([]);
  const [allInvoices, setAllInvoices] = useState<Invoice[]>([]);
  const [allCoupons, setAllCoupons] = useState<Coupon[]>([]);
  const [allStaff, setAllStaff] = useState<StaffRole[]>([]);

  useEffect(() => {
    updateSeoMeta({
      title: 'Enterprise Admin Console',
      description: 'Manage products, 4-level categories, warehouses, orders, and SEO settings.',
      canonicalPath: '/admin',
    });
  }, []);

  useEffect(() => {
    if (!isStaff) return;
    const unsubs: Array<() => void> = [];

    if (hasPermission('products:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(activeDb, activeProductsCollection), limit(5000)),
          (snap) =>
            setAllProducts(
              snap.docs.map((d) => normalizeFirestoreProduct(d.id, d.data()).product)
            ),
          (err) => console.warn('Admin products listener error:', err)
        )
      );
    }

    if (hasPermission('categories:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'categories'), limit(500)),
          (snap) =>
            setAllCategories(
              snap.docs
                .map((d) => normalizeFirestoreCategory(d.id, d.data()))
                .sort((a, b) => a.sortOrder - b.sortOrder)
            ),
          (err) => console.warn('Admin categories listener error:', err)
        ),
        onSnapshot(
          query(collection(activeDb, 'brands'), limit(300)),
          (snap) =>
            setAllBrands(snap.docs.map((d) => normalizeFirestoreBrand(d.id, d.data()))),
          (err) => console.warn('Admin brands listener error:', err)
        )
      );
    }

    if (hasPermission('content:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(activeDb, 'banners'), limit(50)),
          (snap) => setAllBanners(snap.docs.map((d) => ({ ...(d.data() as Banner), bannerId: d.id }))),
          () => setAllBanners([])
        )
      );
    }

    if (hasPermission('orders:read')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'orders'), limit(200)),
          (snap) => setAllOrders(snap.docs.map((d) => ({ ...(d.data() as Order), orderId: d.id }))),
          () => setAllOrders([])
        )
      );
    }

    if (hasPermission('quotes:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'quotations'), limit(200)),
          (snap) => setAllQuotes(snap.docs.map((d) => ({ ...(d.data() as Quotation), quotationId: d.id }))),
          () => setAllQuotes([])
        )
      );
    }

    if (hasPermission('invoices:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'invoices'), limit(200)),
          (snap) => setAllInvoices(snap.docs.map((d) => ({ ...(d.data() as Invoice), invoiceId: d.id }))),
          () => setAllInvoices([])
        )
      );
    }

    if (hasPermission('reviews:moderate')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'reviews'), limit(200)),
          (snap) => setAllReviews(snap.docs.map((d) => ({ ...(d.data() as Review), reviewId: d.id }))),
          () => setAllReviews([])
        )
      );
    }

    if (hasPermission('inventory:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'warehouses'), limit(100)),
          (snap) => setAllWarehouses(snap.docs.map((d) => ({ ...(d.data() as Warehouse), warehouseId: d.id }))),
          () => setAllWarehouses([])
        ),
        onSnapshot(
          query(collection(db, 'inventory'), limit(250)),
          (snap) => setAllInventory(snap.docs.map((d) => ({ ...(d.data() as InventoryRecord), inventoryId: d.id }))),
          () => setAllInventory([])
        ),
        onSnapshot(
          query(collection(db, 'stockMovements'), limit(150)),
          (snap) =>
            setAllStockMovements(
              snap.docs.map((d) => ({ ...(d.data() as StockMovement), movementId: d.id }))
            ),
          () => setAllStockMovements([])
        )
      );
    }

    if (hasPermission('suppliers:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'suppliers'), limit(200)),
          (snap) => setAllSuppliers(snap.docs.map((d) => ({ ...(d.data() as Supplier), supplierId: d.id }))),
          () => setAllSuppliers([])
        ),
        onSnapshot(
          query(collection(db, 'purchaseOrders'), limit(200)),
          (snap) => setAllPOs(snap.docs.map((d) => ({ ...(d.data() as PurchaseOrder), purchaseOrderId: d.id }))),
          () => setAllPOs([])
        )
      );
    }

    if (hasPermission('orders:write')) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'coupons'), limit(100)),
          (snap) => setAllCoupons(snap.docs.map((d) => ({ ...(d.data() as Coupon), couponId: d.id }))),
          () => setAllCoupons([])
        )
      );
    }

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'staffRoles'), limit(100)),
          (snap) => setAllStaff(snap.docs.map((d) => d.data() as StaffRole)),
          () => setAllStaff([])
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [isStaff, isAdmin, hasPermission, activeDb, activeProductsCollection]);

  // Category Form State
  const [cName, setCName] = useState('');
  const [cParent, setCParent] = useState('');
  const [cLevel, setCLevel] = useState<1 | 2 | 3 | 4>(1);
  const [cImage, setCImage] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cGoogleId, setCGoogleId] = useState('');
  const [cFeatured, setCFeatured] = useState(true);

  // Brand Form State
  const [bName, setBName] = useState('');
  const [bLogo, setBLogo] = useState('');
  const [bBanner, setBBanner] = useState('');
  const [bDesc, setBDesc] = useState('');

  // Banner Form State
  const [banTitle, setBanTitle] = useState('');
  const [banSub, setBanSub] = useState('');
  const [banImage, setBanImage] = useState('');
  const [banBtnText, setBanBtnText] = useState('Shop Now');
  const [banBtnLink, setBanBtnLink] = useState('/search');

  // Warehouse, Inventory & Stock Movement Form State
  const [wName, setWName] = useState('');
  const [wLocation, setWLocation] = useState('');
  const [invProdId, setInvProdId] = useState('');
  const [invWhId, setInvWhId] = useState('');
  const [invAvail, setInvAvail] = useState('25');
  const [invReorder, setInvReorder] = useState('5');
  const [movProdId, setMovProdId] = useState('');
  const [movWhId, setMovWhId] = useState('');
  const [movType, setMovType] = useState<StockMovement['movementType']>('adjustment');
  const [movDelta, setMovDelta] = useState('0');
  const [movRef, setMovRef] = useState('');
  const [movNotes, setMovNotes] = useState('');

  // Supplier Form State
  const [supName, setSupName] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supTerms, setSupTerms] = useState('Net 30');

  // Coupon Form State
  const [coupCode, setCoupCode] = useState('');
  const [coupType, setCoupType] = useState<'percentage' | 'fixed'>('percentage');
  const [coupVal, setCoupVal] = useState('10');
  const [coupMin, setCoupMin] = useState('50');

  // Staff Role Form State
  const [staffUid, setStaffUid] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRoleType, setStaffRoleType] = useState<StaffRole['role']>('catalog');

  // Settings Form State
  const [setCompany, setSetCompany] = useState(normalizeStoreBrandName(settings?.companyName));
  const [setEmail, setSetEmail] = useState(normalizeSupportEmail(settings?.supportEmail));
  const [setPhone, setSetPhone] = useState(settings?.supportPhone || '');
  const [setGaId, setSetGaId] = useState(settings?.analyticsSettings?.gaMeasurementId || '');
  const [setGtmId, setSetGtmId] = useState(settings?.analyticsSettings?.gtmContainerId || '');
  const [setGmcId, setSetGmcId] = useState(settings?.merchantCenterSettings?.merchantId || '');

  useEffect(() => {
    if (settings) {
      setSetCompany(normalizeStoreBrandName(settings.companyName));
      setSetEmail(normalizeSupportEmail(settings.supportEmail));
      setSetPhone(settings.supportPhone || '');
      setSetGaId(settings.analyticsSettings?.gaMeasurementId || '');
      setSetGtmId(settings.analyticsSettings?.gtmContainerId || '');
      setSetGmcId(settings.merchantCenterSettings?.merchantId || '');
    }
  }, [settings]);

  if (!user) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-16">
        <div className="max-w-md mx-auto border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Admin Console Sign-In Required</h1>
          <p className="text-sm text-slate-600">
            Sign in with an authorized administrator or staff Google account.
          </p>
          <button
            type="button"
            onClick={() => signIn()}
            className="px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg"
          >
            Sign In with Google
          </button>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-16">
        <div className="max-w-lg mx-auto border border-red-200 bg-red-50 rounded-xl p-8 space-y-3">
          <h1 className="text-lg font-bold text-red-900">Access Restricted</h1>
          <p className="text-sm text-red-800">
            Account <span className="font-semibold">{user.email}</span> does not have staff or
            administrator permissions in <code className="font-mono">staffRoles</code>.
          </p>
          <p className="text-xs text-red-700">
            Your UID for role assignment: <code className="font-mono">{user.uid}</code>
          </p>
        </div>
      </div>
    );
  }

  const handleBootstrapCategories = async () => {
    setBusy(true);
    setNotice('');
    try {
      const count = await bootstrapMasterCategoriesInFirestore();
      setNotice(`Initialized ${count} 4-level Master Category nodes in Firestore.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    setBusy(true);
    const slug = slugify(cName);
    const categoryId = `cat_${slug.replace(/-/g, '_')}_${Date.now().toString().slice(-3)}`;
    const parent = cParent ? allCategories.find((c) => c.categoryId === cParent) : undefined;
    const ancestorIds = parent ? [...(parent.ancestorIds || []), parent.categoryId] : [];
    const fullPath = parent?.fullPath ? `${parent.fullPath}/${slug}` : slug;

    try {
      await setDoc(doc(activeDb, 'categories', categoryId), {
        categoryId,
        categoryName: cName.trim(),
        slug,
        parentCategory: cParent || null,
        level: cLevel,
        ancestorIds,
        fullPath,
        image: cImage.trim(),
        description: cDesc.trim(),
        seoTitle: cName.trim(),
        seoDescription: cDesc.trim() || `Browse ${cName.trim()} products and specifications`,
        googleCategoryId: cGoogleId.trim(),
        featured: cFeatured,
        popular: true,
        sortOrder: allCategories.length + 1,
        status: 'active',
        createdAt: serverTimestamp(),
      });
      setCName('');
      setCImage('');
      setCDesc('');
      setNotice(`Category "${cName}" created in Firestore.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${categoryId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReorderCategory = async (cat: Category, delta: number) => {
    try {
      await updateDoc(doc(activeDb, 'categories', cat.categoryId), {
        sortOrder: Math.max(1, cat.sortOrder + delta),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `categories/${cat.categoryId}`);
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim()) return;
    const slug = slugify(bName);
    const brandId = `brand_${slug.replace(/-/g, '_')}`;
    try {
      await setDoc(doc(activeDb, 'brands', brandId), {
        brandId,
        brandName: bName.trim(),
        slug,
        logo: bLogo.trim(),
        banner: bBanner.trim(),
        description: bDesc.trim(),
        featured: true,
        status: 'active',
      });
      setBName('');
      setBLogo('');
      setBBanner('');
      setBDesc('');
      setNotice(`Brand "${bName}" saved.`);

      // Rebuild search index on products linked to this brand
      const affected = allProducts.filter((p) => p.brandId === brandId);
      if (affected.length > 0) {
        const batch = writeBatch(activeDb);
        affected.slice(0, 300).forEach((p) => {
          batch.update(doc(activeDb, activeProductsCollection, p.productId), {
            searchTokens: buildSearchTokens({
              productName: p.productName,
              sku: p.sku,
              barcode: p.barcode,
              brandName: bName.trim(),
              tags: p.tags,
            }),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `brands/${brandId}`);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banTitle.trim() || !banImage.trim()) return;
    const bannerId = `ban_${Date.now()}`;
    try {
      await setDoc(doc(activeDb, 'banners', bannerId), {
        title: banTitle.trim(),
        subtitle: banSub.trim(),
        image: banImage.trim(),
        buttonText: banBtnText.trim() || 'Shop Now',
        buttonLink: banBtnLink.trim() || '/search',
        sortOrder: allBanners.length + 1,
        status: 'active',
      });
      setBanTitle('');
      setBanSub('');
      setBanImage('');
      setNotice('Banner published.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `banners/${bannerId}`);
    }
  };

  const handleDownloadMerchantFeed = () => {
    const entries = allProducts
      .filter((p) => p.status === 'active')
      .map((p) => {
        const lang: SupportedLanguage = isSupportedLanguage(p.language) ? p.language : 'en';
        return {
          id: p.sku,
          title: p.productName,
          description: p.shortDescription || p.productName,
          link: buildCanonicalUrl(buildLocalizedProductPath(lang, p.slug)),
          image_link: p.mainImage || '',
          availability: (p.stockQuantity > 0 ? 'in stock' : 'out of stock') as
            | 'in stock'
            | 'out of stock',
          price: `${p.price.toFixed(2)} ${p.currency}`,
          sale_price:
            p.salePrice && p.salePrice < p.price
              ? `${p.salePrice.toFixed(2)} ${p.currency}`
              : undefined,
          brand: p.brandId ? brandMap.get(p.brandId)?.brandName : undefined,
          gtin: p.barcode || p.gtin,
          mpn: p.sku,
          google_product_category:
            p.googleProductCategory || categoryMap.get(p.categoryId)?.googleCategoryId,
          condition: (p.attributes?.Condition || 'new').toLowerCase(),
        };
      });

    const xml = buildMerchantCenterXmlFeed(CANONICAL_SITE_ORIGIN, entries);
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplies-for-sales-merchant-feed.xml';
    a.click();
    URL.revokeObjectURL(url);
  };

  const effectiveAdminProducts = useMemo(
    () =>
      allProducts.length >= normalizedProductRecords.length
        ? allProducts
        : normalizedProductRecords.map((r) => r.product),
    [allProducts, normalizedProductRecords]
  );

  const tabs: Array<{ id: AdminTab; label: string; visible: boolean }> = [
    { id: 'overview', label: 'Command Tower', visible: true },
    { id: 'growth_os', label: 'Growth Command Centre', visible: isAdmin || hasPermission('products:write') || hasPermission('orders:read') },
    { id: 'marketplace_governance', label: 'Marketplace Governance', visible: isAdmin || hasPermission('products:write') },
    { id: 'revenue_intelligence', label: 'AI Revenue Command Centre', visible: isAdmin || hasPermission('products:write') || hasPermission('orders:read') },
    { id: 'autonomous_ops', label: 'Autonomous Ops Engine', visible: isAdmin || hasPermission('products:write') || hasPermission('orders:read') },
    { id: 'launch_qa', label: 'Launch Readiness & QA', visible: isAdmin || hasPermission('products:write') },
    { id: 'description_centre', label: 'Description Centre', visible: isAdmin || hasPermission('products:write') },
    { id: 'documents', label: 'Document Engine & QR', visible: isAdmin || hasPermission('orders:read') || hasPermission('invoices:write') },
    { id: 'orders', label: 'Orders, Quotes & Invoices', visible: hasPermission('orders:read') },
    { id: 'customers', label: 'Customers & Roles', visible: hasPermission('orders:read') || isAdmin },
    { id: 'logistics', label: 'Dropship & Couriers', visible: hasPermission('orders:write') },
    { id: 'products', label: 'Products', visible: hasPermission('products:write') },
    { id: 'enhancements', label: 'Content Enhancements', visible: hasPermission('products:write') || isAdmin },
    { id: 'import_sync', label: 'Import & Sync Engine', visible: isAdmin || hasPermission('products:write') },
    { id: 'media_imports', label: 'Media & Bulk Feeds', visible: hasPermission('products:write') || isAdmin },
    { id: 'inventory', label: 'Supply Chain & Warehouses', visible: hasPermission('inventory:write') },
    { id: 'scanner', label: 'Scanner & Barcode Ops', visible: hasPermission('inventory:write') },
    { id: 'suppliers', label: 'Suppliers, RFQ & GRN', visible: hasPermission('suppliers:write') },
    { id: 'categories', label: 'Categories (4-Level)', visible: hasPermission('categories:write') },
    { id: 'brands', label: 'Brands & Banners', visible: hasPermission('categories:write') || hasPermission('content:write') },
    { id: 'reviews', label: 'Reviews', visible: hasPermission('reviews:moderate') },
    { id: 'marketing', label: 'Marketing, CMS & SEO', visible: hasPermission('orders:write') || isAdmin },
    { id: 'marketplace', label: 'Multi-Vendor Marketplace', visible: hasPermission('orders:write') || isAdmin },
    { id: 'ai_intelligence', label: 'AI Product Intelligence', visible: hasPermission('products:write') || isAdmin },
    { id: 'image_audit', label: 'Storage & Image Audit', visible: hasPermission('products:write') || isAdmin },
    { id: 'audit_firestore', label: 'Firestore Audit Engine', visible: isAdmin },
    { id: 'staff', label: 'Staff RBAC', visible: isAdmin },
    { id: 'settings', label: 'SEO & Analytics', visible: isAdmin },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-8 py-2.5 sm:py-4 pb-24 space-y-4 sm:space-y-6">
      <Breadcrumbs items={[{ label: 'Enterprise Admin Console' }]} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3.5 sm:pb-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 leading-tight">
            Enterprise Operations Command Centre
          </h1>
          <p className="text-xs text-slate-500 mt-1 truncate">
            {user.email} · {isAdmin ? 'Super Administrator' : 'Role-Scoped Staff'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            disabled={busy}
            onClick={handleBootstrapCategories}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shrink-0"
          >
            {busy ? 'Working...' : 'Initialize 39 Master Categories'}
          </button>
        )}
      </div>

      {notice && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium rounded-lg">
          {notice}
        </div>
      )}

      {/* Mobile-First Admin Quick Bar + Module Selector (< lg) */}
      <div className="lg:hidden space-y-2.5 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-scroll-x">
          {(
            [
              { id: 'growth_os', label: 'Growth OS' },
              { id: 'marketplace_governance', label: 'Governance' },
              { id: 'revenue_intelligence', label: 'AI Revenue Centre' },
              { id: 'products', label: 'Products' },
              { id: 'orders', label: 'Orders' },
              { id: 'image_audit', label: 'Image Recovery' },
              { id: 'description_centre', label: 'Descriptions' },
              { id: 'inventory', label: 'Inventory' },
              { id: 'autonomous_ops', label: 'Ops Engine' },
              { id: 'launch_qa', label: 'Launch QA' },
            ] as Array<{ id: AdminTab; label: string }>
          )
            .filter((q) => tabs.some((t) => t.id === q.id && t.visible))
            .map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setActiveTab(q.id)}
                className={`touch-snap-start min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === q.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-800 active:bg-slate-200'
                }`}
              >
                {q.label}
              </button>
            ))}
        </div>

        <label className="block">
          <span className="sr-only">Switch Admin Module</span>
          <select
            aria-label="Switch Admin Module"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value as AdminTab)}
            className="w-full min-h-[46px] px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl"
          >
            {tabs
              .filter((t) => t.visible)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  Module: {t.label}
                </option>
              ))}
          </select>
        </label>
      </div>

      {/* Desktop Navigation Tabs (lg+) */}
      <div className="hidden lg:flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {tabs
          .filter((t) => t.visible)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <AdminExecutiveOverview
          allProducts={effectiveAdminProducts}
          allCategoriesCount={allCategories.length}
          allBrandsCount={allBrands.length}
          allOrders={allOrders}
          allWarehouses={allWarehouses}
          allInventory={allInventory}
          allSuppliers={allSuppliers}
          allPOs={allPOs}
          orderExtensions={orderExtensions}
          cmdState={cmdState}
          onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
          onNotice={setNotice}
        />
      )}

      {/* TAB: GROWTH COMMAND CENTRE & SELF-IMPROVING MARKETPLACE OS */}
      {activeTab === 'growth_os' && (
        <GrowthCommandCentreTab
          isAdmin={isAdmin}
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          allOrders={allOrders}
          allInventory={allInventory}
          allSuppliers={allSuppliers}
          allReviews={allReviews}
          onDownloadMerchantFeed={handleDownloadMerchantFeed}
          onEditProduct={(prod) => {
            setPendingEditProduct(prod);
            setActiveTab('products');
          }}
          onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
          onNotice={setNotice}
        />
      )}

      {/* TAB: ENTERPRISE MARKETPLACE GOVERNANCE SYSTEM */}
      {activeTab === 'marketplace_governance' && (
        <MarketplaceGovernanceTab
          isAdmin={isAdmin}
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          allOrders={allOrders}
          allInventory={allInventory}
          onEditProduct={(prod) => {
            setPendingEditProduct(prod);
            setActiveTab('products');
          }}
          onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
          onNotice={setNotice}
        />
      )}

      {/* TAB: AUTONOMOUS REVENUE INTELLIGENCE PLATFORM */}
      {activeTab === 'revenue_intelligence' && (
        <AutonomousRevenueTab
          isAdmin={isAdmin}
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          allOrders={allOrders}
          allInventory={allInventory}
          allReviews={allReviews}
          allSuppliers={allSuppliers}
          onEditProduct={(prod) => {
            setPendingEditProduct(prod);
            setActiveTab('products');
          }}
          onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
          onNotice={setNotice}
        />
      )}

      {/* TAB: AUTONOMOUS MARKETPLACE OPERATIONS ENGINE */}
      {activeTab === 'autonomous_ops' && (
        <AutonomousOperationsTab
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          allOrders={allOrders}
          allInventory={allInventory}
          allWarehouses={allWarehouses}
          allSuppliers={allSuppliers}
          allPOs={allPOs}
          allReviews={allReviews}
          onDownloadMerchantFeed={handleDownloadMerchantFeed}
          onEditProduct={(prod) => {
            setPendingEditProduct(prod);
            setActiveTab('products');
          }}
          onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
          onNotice={setNotice}
        />
      )}

      {/* TAB: ENTERPRISE LAUNCH READINESS & QUALITY ASSURANCE */}
      {activeTab === 'launch_qa' && (
        <LaunchReadinessQATab
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          allOrders={allOrders}
          allInventory={allInventory}
          onDownloadMerchantFeed={handleDownloadMerchantFeed}
          onEditProduct={(prod) => {
            setPendingEditProduct(prod);
            setActiveTab('products');
          }}
          onNotice={setNotice}
        />
      )}

      {/* TAB: MANDATORY PRODUCT DESCRIPTION MANAGEMENT CENTRE */}
      {activeTab === 'description_centre' && (
        <AdminDescriptionCentreTab
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          onNotice={setNotice}
        />
      )}

      {/* TAB: DOCUMENT CONTROL CENTRE & PRODUCTION ENGINE */}
      {activeTab === 'documents' && (
        <AdminDocumentCentre
          allOrders={allOrders}
          allQuotes={allQuotes}
          allInvoices={allInvoices}
          allPOs={allPOs}
          allSuppliers={allSuppliers}
          allProducts={effectiveAdminProducts}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: IMPORT, VALIDATION, STORAGE & MULTI-STORE SYNC */}
      {activeTab === 'import_sync' && (
        <ImportSyncDashboard
          records={normalizedProductRecords}
          allCategories={allCategories}
          allBrands={allBrands}
          categoryMap={categoryMap}
          brandMap={brandMap}
          onEditProduct={(product) => {
            setPendingEditProduct(product);
            setActiveTab('products');
          }}
          onNotice={setNotice}
        />
      )}

      {/* TAB: MEDIA LIBRARY & EXTENDED IMPORTS */}
      {activeTab === 'media_imports' && (
        <AdminOperationsModules
          mode="media_imports"
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          cmdState={cmdState}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: CONTENT ENHANCEMENT CONTROLS */}
      {activeTab === 'enhancements' && (
        <AdminOperationsModules
          mode="enhancements"
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          cmdState={cmdState}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: PRODUCTS */}
      {activeTab === 'products' && (
        <ProductManagerTab
          isAdmin={isAdmin}
          userDisplayName={user.displayName || user.email || 'Admin'}
          initialEditProduct={pendingEditProduct}
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allSuppliers={allSuppliers}
          categoryMap={categoryMap}
          brandMap={brandMap}
          onNotice={setNotice}
        />
      )}

      {/* TAB: CUSTOMERS & CONFIGURABLE ROLES */}
      {activeTab === 'customers' && (
        <AdminOrderCustomerCommand
          mode="customers"
          allOrders={allOrders}
          allQuotes={allQuotes}
          allInvoices={allInvoices}
          allProducts={effectiveAdminProducts}
          allWarehouses={allWarehouses}
          allSuppliers={allSuppliers}
          cmdState={cmdState}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: DROPSHIP & LOGISTICS */}
      {activeTab === 'logistics' && (
        <AdminOrderCustomerCommand
          mode="logistics"
          allOrders={allOrders}
          allQuotes={allQuotes}
          allInvoices={allInvoices}
          allProducts={effectiveAdminProducts}
          allWarehouses={allWarehouses}
          allSuppliers={allSuppliers}
          cmdState={cmdState}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: MOBILE WAREHOUSE SCANNER & BARCODE OPS */}
      {activeTab === 'scanner' && (
        <AdminSupplyChainModules
          mode="scanner"
          allProducts={effectiveAdminProducts}
          allWarehouses={allWarehouses}
          allInventory={allInventory}
          allStockMovements={allStockMovements}
          allSuppliers={allSuppliers}
          allPOs={allPOs}
          cmdState={cmdState}
          updateCmdState={updateCmdState}
          onNotice={setNotice}
        />
      )}

      {/* TAB: FIRESTORE CATALOG AUDIT ENGINE & LEDGER */}
      {activeTab === 'audit_firestore' && (
        <div className="space-y-8">
          <ProductAuditEngineTab
            records={normalizedProductRecords}
            onEditProduct={(product) => {
              setPendingEditProduct(product);
              setActiveTab('products');
            }}
            onNotice={setNotice}
          />
          <AdminOperationsModules
            mode="audit_firestore"
            allProducts={effectiveAdminProducts}
            allCategories={allCategories}
            allBrands={allBrands}
            allBanners={allBanners}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
        </div>
      )}

      {/* TAB: AI PRODUCT INTELLIGENCE ENGINE */}
      {activeTab === 'ai_intelligence' && (
        <AiIntelligenceCommandTab
          allCategories={allCategories}
          allBrands={allBrands}
          onEditProduct={(product) => {
            setPendingEditProduct(product);
            setActiveTab('products');
          }}
          onNotice={setNotice}
        />
      )}

      {/* TAB: STORAGE & IMAGE AUDIT DASHBOARD */}
      {activeTab === 'image_audit' && (
        <AdminImageDashboardTab
          isAdmin={isAdmin}
          allProducts={effectiveAdminProducts}
          allCategories={allCategories}
          allBrands={allBrands}
          allBanners={allBanners}
          onEditProduct={(product) => {
            setPendingEditProduct(product);
            setActiveTab('products');
          }}
          onNotice={setNotice}
        />
      )}

      {/* TAB: CATEGORIES (4-LEVEL) */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveCategory}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-slate-900">Add Category Node</h2>
            <input
              required
              placeholder="Category Name"
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={cLevel}
                onChange={(e) => setCLevel(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value={1}>Level 1 (Main)</option>
                <option value={2}>Level 2 (Sub Category)</option>
                <option value={3}>Level 3 (Department)</option>
                <option value={4}>Level 4 (Product Type)</option>
              </select>
              <select
                value={cParent}
                onChange={(e) => setCParent(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">No Parent (Root)</option>
                {allCategories
                  .filter((c) => c.level < cLevel)
                  .map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      L{c.level}: {c.categoryName}
                    </option>
                  ))}
              </select>
            </div>
            <input
              placeholder="Google Merchant Category ID (optional)"
              value={cGoogleId}
              onChange={(e) => setCGoogleId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              placeholder="Category Image URL"
              value={cImage}
              onChange={(e) => setCImage(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Category Image (/categories/)</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await uploadToStorage('categories', f);
                  setCImage(url);
                }}
              />
            </label>
            <textarea
              rows={2}
              placeholder="SEO Category Description"
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={cFeatured}
                onChange={(e) => setCFeatured(e.target.checked)}
              />
              <span>Featured in Homepage & Mega Menu</span>
            </label>
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
            >
              Create Category
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Category Hierarchy ({allCategories.length})
            </h2>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
              {allCategories.map((c) => (
                <div key={c.categoryId} className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      L{c.level} · {c.categoryName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-tabular truncate">
                      /{c.fullPath || c.slug}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleReorderCategory(c, -1)}
                      className="p-1.5 text-slate-500 hover:text-slate-900"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReorderCategory(c, 1)}
                      className="p-1.5 text-slate-500 hover:text-slate-900"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc(activeDb, 'categories', c.categoryId))}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: BRANDS & BANNERS */}
      {activeTab === 'brands' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <form
            onSubmit={handleSaveBrand}
            className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Add Brand</h2>
            <input
              required
              placeholder="Brand Name"
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="flex gap-2 items-center">
              <input
                placeholder="Logo URL"
                value={bLogo}
                onChange={(e) => setBLogo(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <label className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer">
                Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setBLogo(await uploadToStorage('brands', await compressImageToWebP(f)));
                  }}
                />
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="Brand description"
              value={bDesc}
              onChange={(e) => setBDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg">
              Save Brand
            </button>
          </form>

          <form
            onSubmit={handleSaveBanner}
            className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Publish Hero Banner</h2>
            <input
              required
              placeholder="Headline Title"
              value={banTitle}
              onChange={(e) => setBanTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Subtitle"
              value={banSub}
              onChange={(e) => setBanSub(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="flex gap-2 items-center">
              <input
                required
                placeholder="Banner Image URL"
                value={banImage}
                onChange={(e) => setBanImage(e.target.value)}
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <label className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setBanImage(await uploadToStorage('banners', await compressImageToWebP(f)));
                  }}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Button Text"
                value={banBtnText}
                onChange={(e) => setBanBtnText(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Button Link"
                value={banBtnLink}
                onChange={(e) => setBanBtnLink(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg">
              Publish Banner
            </button>
          </form>
        </div>
      )}

      {/* TAB: ORDERS, QUOTATIONS, INVOICES */}
      {activeTab === 'orders' && (
        <div className="space-y-8">
          <AdminOrderCustomerCommand
            mode="orders"
            allOrders={allOrders}
            allQuotes={allQuotes}
            allInvoices={allInvoices}
            allProducts={effectiveAdminProducts}
            allWarehouses={allWarehouses}
            allSuppliers={allSuppliers}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Firestore Orders Ledger ({allOrders.length})</h2>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {allOrders.map((ord) => (
                <div key={ord.orderId} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold font-mono-tabular">
                      #{ord.orderNumber} · {formatCurrency(ord.grandTotal, ord.currency)}
                    </div>
                    <div className="text-xs text-slate-500">
                      Customer: {ord.customerId} · Payment: {ord.paymentStatus}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={ord.orderStatus}
                      onChange={async (e) => {
                        if (!ord.orderId) return;
                        await updateDoc(doc(db, 'orders', ord.orderId), {
                          orderStatus: e.target.value,
                          updatedAt: serverTimestamp(),
                        });
                      }}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="pending">Pending</option>
                      <option value="processing">Processing</option>
                      <option value="shipped">Shipped</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                    {hasPermission('invoices:write') && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!ord.orderId) return;
                          const invId = `inv_${Date.now()}`;
                          await setDoc(doc(db, 'invoices', invId), {
                            invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
                            orderId: ord.orderId,
                            customerId: ord.customerId,
                            subtotal: ord.subtotal,
                            tax: ord.tax,
                            total: ord.grandTotal,
                            status: 'unpaid',
                            dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                            createdAt: serverTimestamp(),
                          });
                          setNotice(`Invoice created for Order #${ord.orderNumber}`);
                        }}
                        className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                      >
                        Generate Invoice
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-sm font-bold">Quotations ({allQuotes.length})</h3>
                {allQuotes.map((q) => (
                  <div key={q.quotationId} className="text-xs flex justify-between py-1 border-b border-slate-100">
                    <span className="font-mono-tabular">{q.quoteNumber}</span>
                    <span>{q.status} · {formatCurrency(q.total)}</span>
                  </div>
                ))}
              </div>
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-sm font-bold">Invoices ({allInvoices.length})</h3>
                {allInvoices.map((inv) => (
                  <div key={inv.invoiceId} className="text-xs flex justify-between py-1 border-b border-slate-100">
                    <span className="font-mono-tabular">{inv.invoiceNumber}</span>
                    <span>{inv.status} · {formatCurrency(inv.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: INVENTORY & WAREHOUSES */}
      {activeTab === 'inventory' && (
        <div className="space-y-8">
          <AdminSupplyChainModules
            mode="supply_chain"
            allProducts={effectiveAdminProducts}
            allWarehouses={allWarehouses}
            allInventory={allInventory}
            allStockMovements={allStockMovements}
            allSuppliers={allSuppliers}
            allPOs={allPOs}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const warehouseId = `wh_${slugify(wName).replace(/-/g, '_')}`;
                await setDoc(doc(db, 'warehouses', warehouseId), {
                  warehouseId,
                  warehouseName: wName.trim(),
                  location: wLocation.trim(),
                });
                setWName('');
                setWLocation('');
                setNotice('Warehouse added.');
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3 h-fit"
            >
              <h2 className="text-base font-bold">Add Fulfillment Warehouse</h2>
              <input
                required
                placeholder="Warehouse Name"
                value={wName}
                onChange={(e) => setWName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                required
                placeholder="Location (City, State/Country)"
                value={wLocation}
                onChange={(e) => setWLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
                Save Warehouse
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!invProdId || !invWhId) return;
                const inventoryId = `${invProdId}_${invWhId}`;
                await setDoc(doc(db, 'inventory', inventoryId), {
                  inventoryId,
                  productId: invProdId,
                  warehouseId: invWhId,
                  quantityAvailable: Number(invAvail) || 0,
                  quantityReserved: 0,
                  reorderLevel: Number(invReorder) || 5,
                  lastUpdated: serverTimestamp(),
                });
                setNotice('Warehouse inventory allocation saved.');
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3 h-fit"
            >
              <h2 className="text-base font-bold">Assign Warehouse Stock</h2>
              <select
                required
                value={invProdId}
                onChange={(e) => setInvProdId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Product</option>
                {effectiveAdminProducts.slice(0, 200).map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.sku} — {p.productName}
                  </option>
                ))}
              </select>
              <select
                required
                value={invWhId}
                onChange={(e) => setInvWhId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Warehouse</option>
                {allWarehouses.map((w) => (
                  <option key={w.warehouseId} value={w.warehouseId}>
                    {w.warehouseName} ({w.location})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  placeholder="Available"
                  value={invAvail}
                  onChange={(e) => setInvAvail(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                <input
                  type="number"
                  placeholder="Reorder Level"
                  value={invReorder}
                  onChange={(e) => setInvReorder(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg">
                Update Stock Allocation
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!movProdId || !movWhId) return;
                const movementId = `mov_${Date.now()}`;
                const delta = Math.trunc(Number(movDelta) || 0);
                await setDoc(doc(db, 'stockMovements', movementId), {
                  movementId,
                  productId: movProdId,
                  warehouseId: movWhId,
                  movementType: movType,
                  quantityDelta: delta,
                  referenceNumber: movRef.trim(),
                  notes: movNotes.trim(),
                  createdBy: user.uid,
                  createdAt: serverTimestamp(),
                });
                setMovDelta('0');
                setMovRef('');
                setMovNotes('');
                setNotice('Stock movement recorded in audit ledger.');
              }}
              className="lg:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3"
            >
              <h2 className="text-base font-bold">Record Stock Movement</h2>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <select
                  required
                  value={movProdId}
                  onChange={(e) => setMovProdId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Product</option>
                  {effectiveAdminProducts.slice(0, 200).map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.sku} — {p.productName}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={movWhId}
                  onChange={(e) => setMovWhId(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Warehouse</option>
                  {allWarehouses.map((w) => (
                    <option key={w.warehouseId} value={w.warehouseId}>
                      {w.warehouseName}
                    </option>
                  ))}
                </select>
                <select
                  value={movType}
                  onChange={(e) => setMovType(e.target.value as StockMovement['movementType'])}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="purchase_order">Purchase Order (+)</option>
                  <option value="sales_order">Sales Order (-)</option>
                  <option value="adjustment">Inventory Adjustment</option>
                  <option value="transfer">Warehouse Transfer</option>
                  <option value="return">Customer Return (+)</option>
                </select>
                <input
                  type="number"
                  required
                  placeholder="Delta (e.g. +20 or -5)"
                  value={movDelta}
                  onChange={(e) => setMovDelta(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                <input
                  placeholder="Reference # (PO/ORD)"
                  value={movRef}
                  onChange={(e) => setMovRef(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              </div>
              <div className="flex gap-3">
                <input
                  placeholder="Movement Notes (optional)"
                  value={movNotes}
                  onChange={(e) => setMovNotes(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                >
                  Log Stock Movement
                </button>
              </div>
            </form>

            <div className="lg:col-span-2 border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-bold">Warehouse Stock Ledger ({allInventory.length})</h3>
              {allInventory.map((rec) => (
                <div key={rec.inventoryId} className="text-xs flex justify-between py-1.5 border-b border-slate-100 font-mono-tabular">
                  <span>{rec.productId} @ {rec.warehouseId}</span>
                  <span>Avail: {rec.quantityAvailable} · Reserved: {rec.quantityReserved} · Reorder: {rec.reorderLevel}</span>
                </div>
              ))}
            </div>

            <div className="lg:col-span-2 border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-bold">Stock Movement History ({allStockMovements.length})</h3>
              {allStockMovements.map((m) => (
                <div key={m.movementId} className="text-xs flex flex-wrap justify-between py-1.5 border-b border-slate-100 font-mono-tabular gap-2">
                  <span>
                    {m.movementType} · {m.productId} @ {m.warehouseId}
                    {m.referenceNumber ? ` · Ref ${m.referenceNumber}` : ''}
                  </span>
                  <span className={m.quantityDelta >= 0 ? 'text-teal-700 font-semibold' : 'text-red-700 font-semibold'}>
                    {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: SUPPLIERS, RFQ & GRN */}
      {activeTab === 'suppliers' && (
        <div className="space-y-8">
          <AdminSupplyChainModules
            mode="suppliers"
            allProducts={effectiveAdminProducts}
            allWarehouses={allWarehouses}
            allInventory={allInventory}
            allStockMovements={allStockMovements}
            allSuppliers={allSuppliers}
            allPOs={allPOs}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const supplierId = `sup_${slugify(supName).replace(/-/g, '_')}`;
                await setDoc(doc(db, 'suppliers', supplierId), {
                  supplierId,
                  supplierName: supName.trim(),
                  email: supEmail.trim(),
                  phone: supPhone.trim(),
                  paymentTerms: supTerms.trim(),
                  status: 'active',
                });
                setSupName('');
                setSupEmail('');
                setSupPhone('');
                setNotice('Supplier saved.');
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3 h-fit"
            >
              <h2 className="text-base font-bold">Add Supplier</h2>
              <input
                required
                placeholder="Supplier Name"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Contact Email"
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Phone"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Payment Terms (e.g. Net 30)"
                value={supTerms}
                onChange={(e) => setSupTerms(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
                Save Supplier
              </button>
            </form>

            <div className="border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-bold">Suppliers ({allSuppliers.length}) & POs ({allPOs.length})</h2>
              {allSuppliers.map((s) => (
                <div key={s.supplierId} className="text-xs flex justify-between py-2 border-b border-slate-100">
                  <div>
                    <div className="font-semibold text-slate-900">{s.supplierName}</div>
                    <div className="text-slate-500">{s.email} · {s.paymentTerms}</div>
                  </div>
                  <span className="text-teal-700 font-medium">{s.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: REVIEWS */}
      {activeTab === 'reviews' && (
        <div className="space-y-4">
          <h2 className="text-base font-bold">Review & Abuse Moderation ({allReviews.length})</h2>
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
            {allReviews.map((rev) => (
              <div key={rev.reviewId} className="p-4 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="text-sm font-semibold text-slate-900">
                    {rev.title} ({rev.rating}/5)
                    {rev.verifiedPurchase && (
                      <span className="ml-2 text-xs text-teal-700">· Verified Purchase</span>
                    )}
                    {rev.reported && (
                      <span className="ml-2 text-xs text-red-700 font-bold">
                        · REPORTED: {rev.reportReason || 'Flagged by customer'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{rev.comment}</p>
                  {rev.photos && rev.photos.length > 0 && (
                    <div className="flex gap-2 pt-1">
                      {rev.photos.map((u, i) => (
                        <img
                          key={i}
                          src={u}
                          alt={`Review attachment ${i + 1}`}
                          className="w-12 h-12 rounded border border-slate-200 object-cover"
                        />
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {rev.reported && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc(doc(db, 'reviews', rev.reviewId), {
                          reported: false,
                          reportReason: '',
                        })
                      }
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                    >
                      Clear Flag
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateDoc(doc(db, 'reviews', rev.reviewId), { approved: !rev.approved })
                    }
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                      rev.approved ? 'bg-teal-100 text-teal-800' : 'bg-blue-600 text-white'
                    }`}
                  >
                    {rev.approved ? 'Approved (Click to Hide)' : 'Approve Review'}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc(db, 'reviews', rev.reviewId))}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: MULTI-VENDOR MARKETPLACE CONTROL CENTRE */}
      {activeTab === 'marketplace' && (
        <AdminMarketplaceCommand
          allProducts={effectiveAdminProducts}
          allOrders={allOrders}
          onNotice={setNotice}
        />
      )}

      {/* TAB: MARKETING, CMS, SEO, COUPONS & FEEDS */}
      {activeTab === 'marketing' && (
        <div className="space-y-8">
          <AdminMarketingCommand
            allProducts={effectiveAdminProducts}
            allCategories={allCategories}
            allBrands={allBrands}
            allOrders={allOrders}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
          <AdminOperationsModules
            mode="marketing_seo"
            allProducts={effectiveAdminProducts}
            allCategories={allCategories}
            allBrands={allBrands}
            allBanners={allBanners}
            cmdState={cmdState}
            updateCmdState={updateCmdState}
            onNotice={setNotice}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const code = coupCode.trim().toUpperCase();
                if (!code) return;
                await setDoc(doc(db, 'coupons', code), {
                  code,
                  discountType: coupType,
                  discountValue: Number(coupVal) || 10,
                  minimumSpend: Number(coupMin) || 0,
                  status: 'active',
                });
                setCoupCode('');
                setNotice(`Coupon ${code} activated.`);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3"
            >
              <h2 className="text-base font-bold">Create Promo Coupon</h2>
              <input
                required
                placeholder="CODE (e.g. SAVE10)"
                value={coupCode}
                onChange={(e) => setCoupCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white uppercase font-mono-tabular"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={coupType}
                  onChange={(e) => setCoupType(e.target.value as 'percentage' | 'fixed')}
                  className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="percentage">Percentage %</option>
                  <option value="fixed">Fixed EUR</option>
                </select>
                <input
                  type="number"
                  placeholder="Value"
                  value={coupVal}
                  onChange={(e) => setCoupVal(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                <input
                  type="number"
                  placeholder="Min Spend"
                  value={coupMin}
                  onChange={(e) => setCoupMin(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
                Create Coupon
              </button>

              <div className="pt-4 space-y-1.5">
                {allCoupons.map((c) => (
                  <div key={c.code} className="text-xs flex justify-between font-mono-tabular">
                    <span>{c.code}</span>
                    <span>{c.discountType === 'percentage' ? `${c.discountValue}%` : `EUR ${c.discountValue}`} · {c.status}</span>
                  </div>
                ))}
              </div>
            </form>

            <div className="border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-bold">Google Merchant Center XML Product Feed</h2>
              <p className="text-sm text-slate-600">
                Export your active Firestore products formatted to Google Shopping & Performance Max
                XML standards (including GTIN, MPN, stock availability, and Google Product Category).
              </p>
              <button
                type="button"
                onClick={handleDownloadMerchantFeed}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
              >
                <Download className="w-4 h-4" />
                <span>Download Merchant Center XML Feed</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: STAFF RBAC */}
      {activeTab === 'staff' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!staffUid.trim()) return;
              const permsByRole: Record<StaffRole['role'], string[]> = {
                admin: ['products:write', 'categories:write', 'orders:read', 'orders:write', 'inventory:write', 'suppliers:write', 'quotes:write', 'invoices:write', 'reviews:moderate', 'content:write'],
                manager: ['products:write', 'categories:write', 'orders:read', 'orders:write', 'inventory:write', 'quotes:write', 'invoices:write', 'reviews:moderate'],
                catalog: ['products:write', 'categories:write', 'content:write'],
                warehouse: ['inventory:write', 'orders:read', 'orders:write', 'suppliers:write'],
                support: ['orders:read', 'reviews:moderate', 'quotes:write'],
              };
              await setDoc(doc(db, 'staffRoles', staffUid.trim()), {
                userId: staffUid.trim(),
                email: staffEmail.trim(),
                role: staffRoleType,
                permissions: permsByRole[staffRoleType],
                status: 'active',
              });
              setStaffUid('');
              setStaffEmail('');
              setNotice('Staff RBAC role assigned.');
            }}
            className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-3"
          >
            <h2 className="text-base font-bold">Assign Staff Role</h2>
            <input
              required
              placeholder="Firebase User UID"
              value={staffUid}
              onChange={(e) => setStaffUid(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              placeholder="Staff Email"
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <select
              value={staffRoleType}
              onChange={(e) => setStaffRoleType(e.target.value as StaffRole['role'])}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="catalog">Catalog Editor</option>
              <option value="warehouse">Warehouse & Inventory</option>
              <option value="support">Customer Support</option>
              <option value="manager">Operations Manager</option>
              <option value="admin">Full Administrator</option>
            </select>
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg">
              Save Role Assignment
            </button>
          </form>

          <div className="border border-slate-200 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-bold">Active Staff Roles ({allStaff.length})</h3>
            {allStaff.map((s) => (
              <div key={s.userId} className="text-xs flex justify-between py-2 border-b border-slate-100">
                <div>
                  <div className="font-semibold">{s.email || s.userId}</div>
                  <div className="text-slate-500">{s.role} · {s.permissions.join(', ')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteDoc(doc(db, 'staffRoles', s.userId))}
                  className="text-red-600 hover:underline"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: SETTINGS, SEO, GA4, GTM, MERCHANT CENTER */}
      {activeTab === 'settings' && isAdmin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await setDoc(doc(db, 'settings', 'storefront'), {
              companyName: setCompany.trim() || CANONICAL_BRAND_NAME,
              supportEmail: setEmail.trim() || CANONICAL_SUPPORT_EMAIL,
              supportPhone: setPhone.trim(),
              analyticsSettings: {
                gaMeasurementId: setGaId.trim(),
                gtmContainerId: setGtmId.trim(),
              },
              merchantCenterSettings: {
                merchantId: setGmcId.trim(),
                feedEnabled: true,
              },
            });
            setNotice('Storefront SEO, Analytics, and Google Merchant Center settings saved.');
          }}
          className="max-w-xl bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-bold">Storefront, Analytics & Tag Manager Settings</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
            <input
              value={setCompany}
              onChange={(e) => setSetCompany(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Support Email</label>
              <input
                value={setEmail}
                onChange={(e) => setSetEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Support Phone</label>
              <input
                value={setPhone}
                onChange={(e) => setSetPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Google Analytics 4 ID (G-XXXX)
              </label>
              <input
                value={setGaId}
                onChange={(e) => setSetGaId(e.target.value)}
                placeholder="G-XXXXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Google Tag Manager ID (GTM-XXXX)
              </label>
              <input
                value={setGtmId}
                onChange={(e) => setSetGtmId(e.target.value)}
                placeholder="GTM-XXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Google Merchant Center Account ID
            </label>
            <input
              value={setGmcId}
              onChange={(e) => setSetGmcId(e.target.value)}
              placeholder="123456789"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
          >
            Save Storefront Settings
          </button>
        </form>
      )}
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="text-2xl font-bold font-mono-tabular text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
