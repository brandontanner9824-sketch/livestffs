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
import {
  Copy,
  Download,
  Edit3,
  FileText,
  Layers,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { handleFirestoreError, OperationType, uploadToStorage } from '../../firebase';
import { useStore } from '../../context/StoreContext';
import { AVAILABLE_WEBSITES } from '../../lib/catalogNormalizer';
import { buildSearchTokens, formatCurrency, slugify } from '../../lib/catalogUtils';
import {
  auditAndCleanProductContent,
  isApprovedFirebaseImageUrl,
  sanitizeProductText,
} from '../../lib/contentSanitizer';
import { compressImageToWebP, uploadOptimizedProductImageSet } from '../../lib/imageOptimizer';
import {
  evaluatePublishingReadiness,
  structureExistingDescriptionFactually,
} from '../../lib/aiIntelligenceEngine';
import { validateProductForPublishing } from '../../lib/launchReadinessEngine';
import type {
  Brand,
  BundleItem,
  Category,
  Product,
  ProductDocument,
  ProductQuestion,
  ProductStatus,
  ProductVariant,
  ProductVideo,
  StockStatus,
  Supplier,
} from '../../types/ecommerce';

interface ProductManagerTabProps {
  isAdmin: boolean;
  userDisplayName: string;
  initialEditProduct?: Product | null;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  allSuppliers: Supplier[];
  categoryMap: Map<string, Category>;
  brandMap: Map<string, Brand>;
  onNotice: (msg: string) => void;
}

const ALL_STATUSES: ProductStatus[] = [
  'draft',
  'pending_review',
  'active',
  'out_of_stock',
  'discontinued',
  'archived',
  'scheduled',
];

function parseKeyValueLines(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k && v) out[k] = v;
      }
    });
  return out;
}

function formatKeyValueLines(obj?: Record<string, string>): string {
  if (!obj) return '';
  return Object.entries(obj)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

function parseCsvRows(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line: string) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = vals[i] ?? '';
    });
    return row;
  });
}

export function ProductManagerTab({
  isAdmin,
  userDisplayName,
  initialEditProduct,
  allProducts,
  allCategories,
  allBrands,
  allSuppliers,
  categoryMap,
  brandMap,
  onNotice,
}: ProductManagerTabProps) {
  const { activeDb, activeProductsCollection } = useStore();
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [subPanel, setSubPanel] = useState<'none' | 'variants' | 'documents' | 'qa'>('none');
  const [busy, setBusy] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  // List filtering & bulk selection
  const [listSearch, setListSearch] = useState('');
  const [listStatus, setListStatus] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ProductStatus>('active');
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkPricePct, setBulkPricePct] = useState('');

  // Core Master Product Fields
  const [pName, setPName] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pSku, setPSku] = useState('');
  const [pBarcode, setPBarcode] = useState('');
  const [pMpn, setPMpn] = useState('');
  const [pBrandId, setPBrandId] = useState('');
  const [pCatId, setPCatId] = useState('');
  const [pSubCatId, setPSubCatId] = useState('');
  const [pDeptId, setPDeptId] = useState('');
  const [pTypeId, setPTypeId] = useState('');
  const [pCondition, setPCondition] = useState('New');
  const [pTaxClass, setPTaxClass] = useState('Standard');
  const [pOrigin, setPOrigin] = useState('');
  const [pWarranty, setPWarranty] = useState('12 Months Limited Warranty');
  const [pShippingInfo, setPShippingInfo] = useState('');
  const [pReturnInfo, setPReturnInfo] = useState('');

  // Pricing & Stock
  const [pPrice, setPPrice] = useState('0');
  const [pSalePrice, setPSalePrice] = useState('');
  const [pCostPrice, setPCostPrice] = useState('');
  const [pStock, setPStock] = useState('10');
  const [pStockStatus, setPStockStatus] = useState<StockStatus>('in_stock');
  const [pStatus, setPStatus] = useState<ProductStatus>('active');
  const [pPublishAt, setPPublishAt] = useState('');

  // Physical
  const [pWeight, setPWeight] = useState('');
  const [pLength, setPLength] = useState('');
  const [pWidth, setPWidth] = useState('');
  const [pHeight, setPHeight] = useState('');

  // Supplier Connection (Admin-Only)
  const [pSupplierId, setPSupplierId] = useState('');
  const [pSupplierSku, setPSupplierSku] = useState('');
  const [pSupplierCost, setPSupplierCost] = useState('');
  const [pSupplierLeadTime, setPSupplierLeadTime] = useState('');

  // Descriptions & Specs
  const [pShortDesc, setPShortDesc] = useState('');
  const [pLongDesc, setPLongDesc] = useState('');
  const [pHighlightsText, setPHighlightsText] = useState('');
  const [pAttributesText, setPAttributesText] = useState('');
  const [pSpecsText, setPSpecsText] = useState('');
  const [pTagsText, setPTagsText] = useState('');

  // Images, 360 & Videos
  const [pMainImage, setPMainImage] = useState('');
  const [pMainImageAlt, setPMainImageAlt] = useState('');
  const [pGalleryText, setPGalleryText] = useState('');
  const [p360Text, setP360Text] = useState('');
  const [pVideos, setPVideos] = useState<ProductVideo[]>([]);
  const [vTitle, setVTitle] = useState('');
  const [vType, setVType] = useState<'youtube' | 'hosted'>('youtube');
  const [vCat, setVCat] = useState<ProductVideo['category']>('demo');
  const [vUrl, setVUrl] = useState('');

  // Bundles & Cross-Sells
  const [pIsBundle, setPIsBundle] = useState(false);
  const [pBundleDiscount, setPBundleDiscount] = useState('');
  const [pBundleItems, setPBundleItems] = useState<BundleItem[]>([]);
  const [bundlePickId, setBundlePickId] = useState('');
  const [bundlePickQty, setBundlePickQty] = useState('1');
  const [pRelatedIds, setPRelatedIds] = useState('');
  const [pAccessoryIds, setPAccessoryIds] = useState('');
  const [pUpsellIds, setPUpsellIds] = useState('');
  const [pReplacementIds, setPReplacementIds] = useState('');

  // Merchandising, Multi-Store, Multi-Category & SEO
  const [pExtraCategoryIds, setPExtraCategoryIds] = useState<string[]>([]);
  const [pOptimizedImages, setPOptimizedImages] = useState<Product['optimizedImages']>(undefined);
  const [pWebsiteVisibility, setPWebsiteVisibility] = useState<string[]>(['suppliesforsales']);
  const [pWebsiteCategory, setPWebsiteCategory] = useState<Record<string, string>>({});
  const [pFeatured, setPFeatured] = useState(false);
  const [pHomepageFeatured, setPHomepageFeatured] = useState(false);
  const [pBestSeller, setPBestSeller] = useState(false);
  const [pTrending, setPTrending] = useState(false);
  const [pNewArrival, setPNewArrival] = useState(true);
  const [pClearance, setPClearance] = useState(false);
  const [pSeasonal, setPSeasonal] = useState(false);
  const [pSeoTitle, setPSeoTitle] = useState('');
  const [pSeoDesc, setPSeoDesc] = useState('');
  const [pSeoKeywords, setPSeoKeywords] = useState('');
  const [pGoogleCat, setPGoogleCat] = useState('');

  // Subcollection States (when editing an existing product)
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [varSku, setVarSku] = useState('');
  const [varBarcode, setVarBarcode] = useState('');
  const [varPrice, setVarPrice] = useState('');
  const [varSalePrice, setVarSalePrice] = useState('');
  const [varStock, setVarStock] = useState('10');
  const [varAttrs, setVarAttrs] = useState('Colour: Black');
  const [varImage, setVarImage] = useState('');

  const [documents, setDocuments] = useState<ProductDocument[]>([]);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<ProductDocument['docType']>('manual');
  const [docUrl, setDocUrl] = useState('');

  const [questions, setQuestions] = useState<ProductQuestion[]>([]);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!editingProduct) {
      setVariants([]);
      setDocuments([]);
      setQuestions([]);
      return;
    }

    const u1 = onSnapshot(
      query(
        collection(activeDb, activeProductsCollection, editingProduct.productId, 'variants'),
        limit(50)
      ),
      (snap) => setVariants(snap.docs.map((d) => ({ ...(d.data() as ProductVariant), variantId: d.id }))),
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `${activeProductsCollection}/${editingProduct.productId}/variants`
        )
    );
    const u2 = onSnapshot(
      query(
        collection(activeDb, activeProductsCollection, editingProduct.productId, 'documents'),
        limit(30)
      ),
      (snap) => setDocuments(snap.docs.map((d) => ({ ...(d.data() as ProductDocument), docId: d.id }))),
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `${activeProductsCollection}/${editingProduct.productId}/documents`
        )
    );
    const u3 = onSnapshot(
      query(
        collection(activeDb, activeProductsCollection, editingProduct.productId, 'questions'),
        limit(50)
      ),
      (snap) => setQuestions(snap.docs.map((d) => ({ ...(d.data() as ProductQuestion), questionId: d.id }))),
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `${activeProductsCollection}/${editingProduct.productId}/questions`
        )
    );

    return () => {
      u1();
      u2();
      u3();
    };
  }, [editingProduct, activeDb, activeProductsCollection]);

  const level1Cats = useMemo(() => allCategories.filter((c) => c.level === 1), [allCategories]);
  const level2Cats = useMemo(
    () => allCategories.filter((c) => c.level === 2 && (!pCatId || c.parentCategory === pCatId)),
    [allCategories, pCatId]
  );
  const level3Cats = useMemo(
    () => allCategories.filter((c) => c.level === 3 && (!pSubCatId || c.parentCategory === pSubCatId)),
    [allCategories, pSubCatId]
  );
  const level4Cats = useMemo(
    () => allCategories.filter((c) => c.level === 4 && (!pDeptId || c.parentCategory === pDeptId)),
    [allCategories, pDeptId]
  );

  const selectedSupplier = useMemo(
    () => allSuppliers.find((s) => s.supplierId === pSupplierId),
    [allSuppliers, pSupplierId]
  );

  const filteredProducts = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (listStatus !== 'all' && p.status !== listStatus) return false;
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [allProducts, listSearch, listStatus]);

  const resetForm = () => {
    setEditingProduct(null);
    setSubPanel('none');
    setPName('');
    setPSlug('');
    setPSku('');
    setPBarcode('');
    setPMpn('');
    setPBrandId('');
    setPCatId('');
    setPSubCatId('');
    setPDeptId('');
    setPTypeId('');
    setPCondition('New');
    setPTaxClass('Standard');
    setPOrigin('');
    setPWarranty('12 Months Limited Warranty');
    setPShippingInfo('');
    setPReturnInfo('');
    setPPrice('0');
    setPSalePrice('');
    setPCostPrice('');
    setPStock('10');
    setPStockStatus('in_stock');
    setPStatus('active');
    setPPublishAt('');
    setPWeight('');
    setPLength('');
    setPWidth('');
    setPHeight('');
    setPSupplierId('');
    setPSupplierSku('');
    setPSupplierCost('');
    setPSupplierLeadTime('');
    setPShortDesc('');
    setPLongDesc('');
    setPHighlightsText('');
    setPAttributesText('');
    setPSpecsText('');
    setPTagsText('');
    setPMainImage('');
    setPMainImageAlt('');
    setPGalleryText('');
    setP360Text('');
    setPVideos([]);
    setPIsBundle(false);
    setPBundleDiscount('');
    setPBundleItems([]);
    setPRelatedIds('');
    setPAccessoryIds('');
    setPUpsellIds('');
    setPReplacementIds('');
    setPExtraCategoryIds([]);
    setPOptimizedImages(undefined);
    setPWebsiteVisibility(['suppliesforsales']);
    setPWebsiteCategory({});
    setPFeatured(false);
    setPHomepageFeatured(false);
    setPBestSeller(false);
    setPTrending(false);
    setPNewArrival(true);
    setPClearance(false);
    setPSeasonal(false);
    setPSeoTitle('');
    setPSeoDesc('');
    setPSeoKeywords('');
    setPGoogleCat('');
  };

  const loadProductIntoForm = (p: Product, asDuplicate = false) => {
    setEditingProduct(asDuplicate ? null : p);
    setSubPanel('none');
    setPName(asDuplicate ? `${p.productName} (Copy)` : p.productName);
    setPSlug(asDuplicate ? `${p.slug}-copy-${Date.now().toString().slice(-4)}` : p.slug);
    setPSku(asDuplicate ? `${p.sku}-COPY` : p.sku);
    setPBarcode(p.barcode || '');
    setPMpn(p.mpn || '');
    setPBrandId(p.brandId || '');
    setPCatId(p.categoryId || '');
    setPSubCatId(p.subcategoryId || '');
    setPDeptId(p.departmentId || '');
    setPTypeId(p.productTypeId || '');
    setPCondition(p.condition || p.attributes?.Condition || 'New');
    setPTaxClass(p.taxClass || 'Standard');
    setPOrigin(p.countryOfOrigin || '');
    setPWarranty(p.warranty || '');
    setPShippingInfo(p.shippingInfo || '');
    setPReturnInfo(p.returnInfo || '');
    setPPrice(String(p.price ?? 0));
    setPSalePrice(p.salePrice ? String(p.salePrice) : '');
    setPCostPrice(p.costPrice ? String(p.costPrice) : '');
    setPStock(String(p.stockQuantity ?? 0));
    setPStockStatus(p.stockStatus || 'in_stock');
    setPStatus(asDuplicate ? 'draft' : p.status || 'active');
    setPPublishAt(p.publishAt || '');
    setPWeight(p.weight ? String(p.weight) : '');
    setPLength(p.length ? String(p.length) : '');
    setPWidth(p.width ? String(p.width) : '');
    setPHeight(p.height ? String(p.height) : '');
    setPSupplierId(p.supplierId || '');
    setPSupplierSku(p.supplierSku || '');
    setPSupplierCost(p.supplierCost ? String(p.supplierCost) : '');
    setPSupplierLeadTime(p.supplierLeadTime || '');
    setPShortDesc(p.shortDescription || '');
    setPLongDesc(p.longDescription || '');
    setPHighlightsText((p.highlights || []).join('\n'));
    setPAttributesText(formatKeyValueLines(p.attributes));
    setPSpecsText(formatKeyValueLines(p.specifications));
    setPTagsText((p.tags || []).join(', '));
    setPMainImage(p.mainImage || '');
    setPMainImageAlt(p.mainImageAlt || '');
    setPGalleryText((p.galleryImages || []).join('\n'));
    setP360Text((p.view360Images || []).join('\n'));
    setPVideos(p.videos || []);
    setPIsBundle(Boolean(p.isBundle));
    setPBundleDiscount(p.bundleDiscount ? String(p.bundleDiscount) : '');
    setPBundleItems(p.bundleItems || []);
    setPRelatedIds((p.relatedProductIds || []).join(', '));
    setPAccessoryIds((p.accessoryIds || []).join(', '));
    setPUpsellIds((p.upsellIds || []).join(', '));
    setPReplacementIds((p.replacementPartIds || []).join(', '));
    setPExtraCategoryIds(p.categoryIds || [p.categoryId].filter(Boolean));
    setPOptimizedImages(p.optimizedImages);
    setPWebsiteVisibility(
      p.websiteVisibility && p.websiteVisibility.length > 0
        ? p.websiteVisibility
        : p.websiteId
        ? [p.websiteId]
        : ['suppliesforsales']
    );
    setPWebsiteCategory(p.websiteCategory || {});
    setPFeatured(Boolean(p.featured));
    setPHomepageFeatured(Boolean(p.homepageFeatured));
    setPBestSeller(Boolean(p.bestSeller));
    setPTrending(Boolean(p.trending));
    setPNewArrival(Boolean(p.newArrival));
    setPClearance(Boolean(p.clearance));
    setPSeasonal(Boolean(p.seasonal));
    setPSeoTitle(p.seoTitle || '');
    setPSeoDesc(p.seoDescription || '');
    setPSeoKeywords(p.seoKeywords || '');
    setPGoogleCat(p.googleProductCategory || '');
  };

  useEffect(() => {
    if (initialEditProduct) {
      loadProductIntoForm(initialEditProduct, false);
    }
  }, [initialEditProduct]);

  const handleGenerateAiContent = async () => {
    if (!pName.trim()) {
      onNotice('Enter a Product Name first so Gemini can generate product content.');
      return;
    }
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/product-content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: pName.trim(),
          brandName: pBrandId ? brandMap.get(pBrandId)?.brandName : '',
          categoryName: pCatId ? categoryMap.get(pCatId)?.categoryName : '',
          sku: pSku.trim(),
          condition: pCondition,
          existingNotes: pShortDesc.trim() || pSpecsText.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        onNotice(data.error || 'AI content generation failed.');
        return;
      }
      if (data.shortDescription) setPShortDesc(data.shortDescription);
      if (data.longDescription) setPLongDesc(data.longDescription);
      if (Array.isArray(data.highlights)) setPHighlightsText(data.highlights.join('\n'));
      if (Array.isArray(data.specifications)) {
        const lines = data.specifications
          .filter((s: { key?: string; value?: string }) => s.key && s.value)
          .map((s: { key: string; value: string }) => `${s.key}: ${s.value}`)
          .join('\n');
        if (lines) setPSpecsText(lines);
      }
      if (data.seoTitle) setPSeoTitle(data.seoTitle.slice(0, 160));
      if (data.seoDescription) setPSeoDesc(data.seoDescription.slice(0, 320));
      if (data.seoKeywords) setPSeoKeywords(data.seoKeywords.slice(0, 400));
      if (Array.isArray(data.relatedKeywords) && data.relatedKeywords.length > 0) {
        setPTagsText(data.relatedKeywords.slice(0, 12).join(', '));
      }
      onNotice(
        `AI content populated.${
          data.suggestedCategory ? ` Suggested category: ${data.suggestedCategory}.` : ''
        }`
      );
    } catch {
      onNotice('Could not reach /api/ai/product-content.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleStructureFactualDescriptions = () => {
    if (!pName.trim()) {
      onNotice('Enter a Product Name first to structure rich Short & 10-Section Long Descriptions.');
      return;
    }
    const draftProduct: Product = {
      productId: editingProduct?.productId || `draft_${Date.now()}`,
      productName: pName.trim(),
      slug: pSlug.trim() || slugify(pName),
      sku: pSku.trim() || 'SKU-PENDING',
      barcode: pBarcode.trim(),
      brandId: pBrandId,
      categoryId: pCatId || 'uncategorized',
      categoryName: pCatId ? categoryMap.get(pCatId)?.categoryName : undefined,
      condition: pCondition,
      countryOfOrigin: pOrigin.trim(),
      warranty: pWarranty.trim(),
      shippingInfo: pShippingInfo.trim(),
      returnInfo: pReturnInfo.trim(),
      price: Math.max(0, Number(pPrice) || 0),
      currency: editingProduct?.currency || 'EUR',
      shortDescription: pShortDesc.trim(),
      longDescription: pLongDesc.trim(),
      highlights: pHighlightsText.split('\n').map((s) => s.trim()).filter(Boolean),
      weight: pWeight ? Number(pWeight) : undefined,
      length: pLength ? Number(pLength) : undefined,
      width: pWidth ? Number(pWidth) : undefined,
      height: pHeight ? Number(pHeight) : undefined,
      bundleItems: pBundleItems,
      attributes: parseKeyValueLines(pAttributesText),
      specifications: parseKeyValueLines(pSpecsText),
      stockQuantity: Math.max(0, Math.floor(Number(pStock) || 0)),
      stockStatus: pStockStatus,
      status: pStatus,
      language: editingProduct?.language || 'en',
    };
    const structured = structureExistingDescriptionFactually(draftProduct);
    setPShortDesc(structured.shortDescription);
    setPLongDesc(structured.longDescription);
    if (structured.highlights.length > 0 && !pHighlightsText.trim()) {
      setPHighlightsText(structured.highlights.join('\n'));
    }
    if (structured.specificationRows.length > 0 && !pSpecsText.trim()) {
      setPSpecsText(structured.specificationRows.map((r) => `${r.key}: ${r.value}`).join('\n'));
    }
    onNotice(
      'Generated strictly factual multi-part Short Description & 10-Section Long Description from product fields.'
    );
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim() || !pSku.trim() || !pCatId) return;

    const shortTrim = sanitizeProductText(pShortDesc.trim()).cleaned;
    const longTrim = sanitizeProductText(pLongDesc.trim()).cleaned;
    if (pStatus === 'active') {
      const preCheckProduct: Product = {
        ...(editingProduct || ({} as Product)),
        productId: editingProduct?.productId || 'draft_preview',
        sku: pSku.trim(),
        productName: pName.trim(),
        slug: (pSlug.trim() ? slugify(pSlug) : slugify(pName.trim())) || 'draft',
        price: Number(pPrice) || 0,
        currency: 'EUR',
        stockQuantity: Math.max(0, Math.floor(Number(pStock) || 0)),
        stockStatus: 'in_stock',
        status: 'active',
        categoryId: pCatId,
        brandId: pBrandId || undefined,
        language: editingProduct?.language || 'en',
        mainImage: pMainImage.trim(),
        galleryImages: pGalleryText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        shortDescription: shortTrim,
        longDescription: longTrim,
        specifications: parseKeyValueLines(pSpecsText),
        attributes: parseKeyValueLines(pAttributesText),
        seoTitle: pSeoTitle.trim(),
        seoDescription: pSeoDesc.trim(),
        mainImageAlt: pMainImageAlt.trim(),
      };
      const qaCheck = validateProductForPublishing({
        product: preCheckProduct,
        categoryIds: new Set(allCategories.map((c) => c.categoryId)),
        brandIds: new Set(allBrands.map((b) => b.brandId)),
        allProductIds: new Set(allProducts.map((p) => p.productId)),
      });
      if (!qaCheck.canPublish) {
        onNotice(
          `Publishing blocked (${qaCheck.passedGateCount}/12 mandatory launch gates passed): Missing ${qaCheck.missingFields.join(', ')}. Complete required fields or save as Draft.`
        );
        return;
      }
    }

    setBusy(true);

    const productId =
      editingProduct?.productId ||
      `prod_${slugify(pSku).replace(/-/g, '_')}_${Date.now().toString().slice(-4)}`;
    const cleanName = sanitizeProductText(pName.trim()).cleaned || pName.trim();
    const slug = (pSlug.trim() ? slugify(pSlug) : slugify(cleanName)) || productId;
    const brandName = pBrandId ? brandMap.get(pBrandId)?.brandName : '';
    const stockQuantity = Math.max(0, Math.floor(Number(pStock) || 0));

    const cleanMainImage = isApprovedFirebaseImageUrl(pMainImage.trim()) ? pMainImage.trim() : '';
    const rawGallery = pGalleryText
      .split('\n')
      .map((s) => s.trim())
      .filter((u) => Boolean(u) && isApprovedFirebaseImageUrl(u));
    const galleryImages = Array.from(
      new Set([cleanMainImage, ...rawGallery].filter(Boolean))
    ).slice(0, 24);

    const view360Images = p360Text
      .split('\n')
      .map((s) => s.trim())
      .filter((u) => Boolean(u) && isApprovedFirebaseImageUrl(u))
      .slice(0, 36);

    const highlights = pHighlightsText
      .split('\n')
      .map((s) => sanitizeProductText(s.trim()).cleaned)
      .filter(Boolean)
      .slice(0, 20);

    const rawAttrs = parseKeyValueLines(pAttributesText);
    const attributes: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawAttrs)) {
      const ck = sanitizeProductText(k).cleaned;
      const cv = sanitizeProductText(v).cleaned;
      if (ck && cv) attributes[ck] = cv;
    }
    if (pCondition.trim()) attributes['Condition'] = sanitizeProductText(pCondition.trim()).cleaned;

    const rawSpecs = parseKeyValueLines(pSpecsText);
    const specifications: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawSpecs)) {
      const ck = sanitizeProductText(k).cleaned;
      const cv = sanitizeProductText(v).cleaned;
      if (ck && cv) specifications[ck] = cv;
    }
    if (!specifications['SKU']) specifications['SKU'] = pSku.trim();

    const tags = pTagsText
      .split(',')
      .map((s) => sanitizeProductText(s.trim()).cleaned.toLowerCase())
      .filter(Boolean)
      .slice(0, 25);

    const parseIdCsv = (raw: string) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);

    const mergedCategoryIds = Array.from(
      new Set([pCatId, ...pExtraCategoryIds].filter(Boolean))
    );
    const categoryPath = Array.from(
      new Set([pCatId, pSubCatId, pDeptId, pTypeId, ...mergedCategoryIds].filter(Boolean))
    );
    const catSearchLabels = mergedCategoryIds
      .map((cid) => categoryMap.get(cid)?.categoryName || '')
      .filter(Boolean);

    const cleanShort = sanitizeProductText(pShortDesc.trim()).cleaned;
    const cleanLong = sanitizeProductText(pLongDesc.trim()).cleaned;
    const cleanWarranty = sanitizeProductText(pWarranty.trim()).cleaned;
    const cleanShipping = sanitizeProductText(pShippingInfo.trim()).cleaned;
    const cleanReturn = sanitizeProductText(pReturnInfo.trim()).cleaned;
    const cleanMainAlt = sanitizeProductText(pMainImageAlt.trim()).cleaned || cleanName;
    const cleanSeoTitle = sanitizeProductText(pSeoTitle.trim()).cleaned;
    const cleanSeoDesc = sanitizeProductText(pSeoDesc.trim()).cleaned;
    const cleanSeoKeywords = sanitizeProductText(pSeoKeywords.trim()).cleaned;

    const payload: Record<string, unknown> = {
      productId,
      productName: cleanName,
      slug,
      sku: pSku.trim(),
      barcode: pBarcode.trim(),
      mpn: pMpn.trim() || pSku.trim(),
      brandId: pBrandId || '',
      categoryId: pCatId,
      categoryIds: mergedCategoryIds,
      subcategoryId: pSubCatId || '',
      departmentId: pDeptId || '',
      productTypeId: pTypeId || '',
      categoryPath,
      supplierId: pSupplierId || '',
      supplierSku: pSupplierSku.trim(),
      supplierCost: pSupplierCost ? Math.max(0, Number(pSupplierCost)) : null,
      supplierLeadTime: pSupplierLeadTime.trim(),
      condition: pCondition.trim() || 'New',
      taxClass: pTaxClass.trim() || 'Standard',
      countryOfOrigin: pOrigin.trim(),
      warranty: cleanWarranty,
      shippingInfo: cleanShipping,
      returnInfo: cleanReturn,
      price: Math.max(0, Number(pPrice) || 0),
      salePrice: pSalePrice ? Math.max(0, Number(pSalePrice)) : null,
      costPrice: pCostPrice ? Math.max(0, Number(pCostPrice)) : null,
      currency: editingProduct?.currency || 'EUR',
      shortDescription: cleanShort,
      longDescription: cleanLong,
      highlights,
      mainImage: cleanMainImage || galleryImages[0] || '',
      mainImageAlt: cleanMainAlt,
      galleryImages,
      view360Images,
      ...(pOptimizedImages ? { optimizedImages: pOptimizedImages } : {}),
      videos: pVideos,
      isBundle: pIsBundle,
      bundleDiscount: pBundleDiscount ? Math.min(100, Math.max(0, Number(pBundleDiscount))) : null,
      bundleItems: pBundleItems,
      relatedProductIds: parseIdCsv(pRelatedIds),
      accessoryIds: parseIdCsv(pAccessoryIds),
      upsellIds: parseIdCsv(pUpsellIds),
      replacementPartIds: parseIdCsv(pReplacementIds),
      stockQuantity,
      stockStatus:
        stockQuantity === 0 && pStockStatus !== 'backorder'
          ? 'out_of_stock'
          : pStockStatus,
      weight: pWeight ? Math.max(0, Number(pWeight)) : null,
      length: pLength ? Math.max(0, Number(pLength)) : null,
      width: pWidth ? Math.max(0, Number(pWidth)) : null,
      height: pHeight ? Math.max(0, Number(pHeight)) : null,
      attributes,
      specifications,
      tags,
      searchTokens: buildSearchTokens({
        productName: cleanName,
        sku: pSku.trim(),
        barcode: pBarcode.trim(),
        brandName,
        tags: [...tags, ...catSearchLabels],
      }),
      status: pStatus,
      ...(pStatus === 'scheduled' && pPublishAt ? { publishAt: pPublishAt } : {}),
      featured: pFeatured,
      homepageFeatured: pHomepageFeatured,
      bestSeller: pBestSeller,
      trending: pTrending,
      newArrival: pNewArrival,
      clearance: pClearance,
      seasonal: pSeasonal,
      websiteId: pWebsiteVisibility[0] || 'suppliesforsales',
      websiteVisibility: pWebsiteVisibility,
      websiteCategory: pWebsiteCategory,
      averageRating: editingProduct?.averageRating ?? 5,
      reviewCount: editingProduct?.reviewCount ?? 0,
      seoTitle: (cleanSeoTitle || `${cleanName}`).slice(0, 160),
      seoDescription: (
        cleanSeoDesc ||
        cleanShort ||
        `Buy ${cleanName}`
      ).slice(0, 320),
      seoKeywords: cleanSeoKeywords.slice(0, 400),
      googleProductCategory: pGoogleCat.trim(),
      ...(!editingProduct ? { createdAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingProduct) {
        await updateDoc(doc(activeDb, activeProductsCollection, productId), payload);
      } else {
        await setDoc(doc(activeDb, activeProductsCollection, productId), payload);
      }
      onNotice(
        editingProduct
          ? `Product "${pName.trim()}" updated in Firestore.`
          : `Product "${pName.trim()}" saved (${pStatus}) in Firestore.`
      );
      if (!editingProduct) resetForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${activeProductsCollection}/${productId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkExportCsv = () => {
    const headers = [
      'productId',
      'productName',
      'sku',
      'barcode',
      'price',
      'salePrice',
      'stockQuantity',
      'status',
      'categoryId',
      'brandId',
      'supplierId',
      'condition',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = allProducts.map((p) =>
      [
        p.productId,
        p.productName,
        p.sku,
        p.barcode || '',
        p.price,
        p.salePrice ?? '',
        p.stockQuantity,
        p.status,
        p.categoryId,
        p.brandId || '',
        p.supplierId || '',
        p.condition || 'New',
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplies-for-sales-products.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      let records: Array<Record<string, unknown>> = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) records = parsed;
      } else {
        records = parseCsvRows(text);
      }
      if (records.length === 0) {
        onNotice('No valid product rows found in import file.');
        return;
      }

      const defaultCat = level1Cats[0]?.categoryId || allCategories[0]?.categoryId || 'uncategorized';
      const batch = writeBatch(activeDb);
      let count = 0;

      for (const rec of records.slice(0, 100)) {
        const rawName = String(rec.productName || rec.name || '').trim();
        const sku = String(rec.sku || '').trim();
        if (!rawName || !sku) continue;
        const productId =
          String(rec.productId || '').trim() ||
          `prod_${slugify(sku).replace(/-/g, '_')}_${Date.now().toString().slice(-4)}_${count}`;
        const audited = auditAndCleanProductContent(rec as Record<string, any>, productId, { sku });
        const candidateMain = String(rec.mainImage || '').trim();
        const approvedMain = isApprovedFirebaseImageUrl(candidateMain) ? candidateMain : '';
        const price = Math.max(0, Number(rec.price) || 0);
        const stockQuantity = Math.max(0, Math.floor(Number(rec.stockQuantity) || 0));
        const status = ALL_STATUSES.includes(rec.status as ProductStatus)
          ? (rec.status as ProductStatus)
          : 'draft';

        batch.set(doc(activeDb, activeProductsCollection, productId), {
          productId,
          productName: audited.productName,
          slug: slugify(String(rec.slug || audited.productName)) || productId,
          sku,
          barcode: String(rec.barcode || ''),
          brandId: String(rec.brandId || ''),
          categoryId: String(rec.categoryId || defaultCat),
          price,
          salePrice: rec.salePrice ? Number(rec.salePrice) : null,
          currency: 'EUR',
          shortDescription: audited.shortDescription,
          longDescription: audited.longDescription,
          mainImage: approvedMain,
          stockQuantity,
          stockStatus: stockQuantity === 0 ? 'out_of_stock' : 'in_stock',
          condition: String(rec.condition || 'New'),
          status,
          searchTokens: buildSearchTokens({ productName: audited.productName, sku }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }

      if (count > 0) {
        await batch.commit();
        onNotice(`Imported ${count} products into Firestore.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${activeProductsCollection}/bulkImport`);
    } finally {
      setBusy(false);
    }
  };

  const applyBulkEdit = async (mode: 'status' | 'category' | 'price') => {
    if (selectedIds.length === 0) return;
    setBusy(true);
    try {
      const batch = writeBatch(activeDb);
      for (const id of selectedIds) {
        const ref = doc(activeDb, activeProductsCollection, id);
        if (mode === 'status') {
          batch.update(ref, { status: bulkStatus, updatedAt: serverTimestamp() });
        } else if (mode === 'category' && bulkCategoryId) {
          batch.update(ref, {
            categoryId: bulkCategoryId,
            categoryPath: [bulkCategoryId],
            updatedAt: serverTimestamp(),
          });
        } else if (mode === 'price' && bulkPricePct) {
          const prod = allProducts.find((p) => p.productId === id);
          const pct = Number(bulkPricePct);
          if (prod && Number.isFinite(pct)) {
            const nextPrice = Math.max(0, Number((prod.price * (1 + pct / 100)).toFixed(2)));
            batch.update(ref, { price: nextPrice, updatedAt: serverTimestamp() });
          }
        }
      }
      await batch.commit();
      setSelectedIds([]);
      onNotice(`Bulk updated ${selectedIds.length} products.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeProductsCollection}/bulkEdit`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !varSku.trim()) return;
    const variantId = `var_${slugify(varSku).replace(/-/g, '_')}_${Date.now().toString().slice(-3)}`;
    try {
      await setDoc(
        doc(activeDb, activeProductsCollection, editingProduct.productId, 'variants', variantId),
        {
          variantId,
          productId: editingProduct.productId,
          sku: varSku.trim(),
          barcode: varBarcode.trim(),
          price: Math.max(0, Number(varPrice) || editingProduct.price),
          salePrice: varSalePrice ? Math.max(0, Number(varSalePrice)) : null,
          stockQuantity: Math.max(0, Math.floor(Number(varStock) || 0)),
          image: varImage.trim(),
          attributes: parseKeyValueLines(varAttrs.replace(/,/g, '\n')),
          status: 'active',
        }
      );
      setVarSku('');
      setVarBarcode('');
      setVarPrice('');
      setVarSalePrice('');
      setVarImage('');
      onNotice('Product variant added.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `${activeProductsCollection}/${editingProduct.productId}/variants/${variantId}`
      );
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !docTitle.trim() || !docUrl.trim()) return;
    const docId = `doc_${Date.now()}`;
    try {
      await setDoc(
        doc(activeDb, activeProductsCollection, editingProduct.productId, 'documents', docId),
        {
          docId,
          productId: editingProduct.productId,
          title: docTitle.trim(),
          docType,
          fileUrl: docUrl.trim(),
          createdAt: serverTimestamp(),
        }
      );
      setDocTitle('');
      setDocUrl('');
      onNotice('Downloadable document attached.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `${activeProductsCollection}/${editingProduct.productId}/documents/${docId}`
      );
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Toolbar: Import, Export, New Product */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-slate-900">
            {editingProduct ? `Editing: ${editingProduct.productName}` : 'Create Master Product'}
          </span>{' '}
          · Dynamic Firestore + WebP Firebase Storage
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editingProduct && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              + New Product
            </button>
          )}
          <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Bulk Import CSV/JSON</span>
            <input
              type="file"
              accept=".csv,.json"
              className="hidden"
              onChange={handleBulkImport}
            />
          </label>
          <button
            type="button"
            onClick={handleBulkExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Bulk Export CSV</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT: FULL ENTERPRISE PRODUCT EDITOR */}
        <form
          onSubmit={handleSaveProduct}
          className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {editingProduct ? 'Edit Product Details' : 'Create Product'}
            </h2>
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleGenerateAiContent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoading ? 'Generating...' : 'AI Generate Content & SEO'}</span>
            </button>
          </div>

          {/* Core Identification */}
          <div className="space-y-3">
            <input
              required
              placeholder="Product Name *"
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="SEO URL Slug (auto if blank)"
                value={pSlug}
                onChange={(e) => setPSlug(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                required
                placeholder="SKU *"
                value={pSku}
                onChange={(e) => setPSku(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                placeholder="Barcode / GTIN"
                value={pBarcode}
                onChange={(e) => setPBarcode(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                placeholder="MPN (Manufacturer Part #)"
                value={pMpn}
                onChange={(e) => setPMpn(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
          </div>

          {/* 4-Level Category & Brand */}
          <div className="grid grid-cols-2 gap-3">
            <select
              required
              value={pCatId}
              onChange={(e) => {
                setPCatId(e.target.value);
                setPSubCatId('');
                setPDeptId('');
                setPTypeId('');
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Level 1: Main Category *</option>
              {level1Cats.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            <select
              value={pSubCatId}
              onChange={(e) => {
                setPSubCatId(e.target.value);
                setPDeptId('');
                setPTypeId('');
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Level 2: Sub Category</option>
              {level2Cats.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            <select
              value={pDeptId}
              onChange={(e) => {
                setPDeptId(e.target.value);
                setPTypeId('');
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Level 3: Department</option>
              {level3Cats.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            <select
              value={pTypeId}
              onChange={(e) => setPTypeId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Level 4: Product Type</option>
              {level4Cats.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <select
              value={pBrandId}
              onChange={(e) => setPBrandId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Brand (Optional)</option>
              {allBrands.map((b) => (
                <option key={b.brandId} value={b.brandId}>
                  {b.brandName}
                </option>
              ))}
            </select>
            <select
              value={pCondition}
              onChange={(e) => setPCondition(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="New">Condition: New</option>
              <option value="Refurbished">Refurbished</option>
              <option value="Used">Used</option>
              <option value="Open Box">Open Box</option>
            </select>
            <select
              value={pTaxClass}
              onChange={(e) => setPTaxClass(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="Standard">Tax: Standard</option>
              <option value="Reduced">Reduced</option>
              <option value="Zero-Rated">Zero-Rated</option>
              <option value="Exempt">Tax Exempt</option>
            </select>
          </div>

          {/* Pricing, Stock, Status */}
          <div className="grid grid-cols-3 gap-3">
            <input
              type="number"
              step="0.01"
              required
              placeholder="Price *"
              value={pPrice}
              onChange={(e) => setPPrice(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Sale Price"
              value={pSalePrice}
              onChange={(e) => setPSalePrice(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Cost Price"
              value={pCostPrice}
              onChange={(e) => setPCostPrice(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              required
              placeholder="Stock Qty"
              value={pStock}
              onChange={(e) => setPStock(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <select
              value={pStockStatus}
              onChange={(e) => setPStockStatus(e.target.value as StockStatus)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="backorder">Backorder</option>
            </select>
            <select
              value={pStatus}
              onChange={(e) => setPStatus(e.target.value as ProductStatus)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  Status: {st}
                </option>
              ))}
            </select>
          </div>

          {pStatus === 'scheduled' && (
            <input
              type="datetime-local"
              value={pPublishAt}
              onChange={(e) => setPPublishAt(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          )}

          {/* Physical Dimensions & Logistics */}
          <div className="grid grid-cols-4 gap-2">
            <input
              type="number"
              step="0.01"
              placeholder="Weight (kg)"
              value={pWeight}
              onChange={(e) => setPWeight(e.target.value)}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Length (cm)"
              value={pLength}
              onChange={(e) => setPLength(e.target.value)}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Width (cm)"
              value={pWidth}
              onChange={(e) => setPWidth(e.target.value)}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Height (cm)"
              value={pHeight}
              onChange={(e) => setPHeight(e.target.value)}
              className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Country of Origin"
              value={pOrigin}
              onChange={(e) => setPOrigin(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Warranty (e.g. 2-Year Commercial)"
              value={pWarranty}
              onChange={(e) => setPWarranty(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Shipping Info"
              value={pShippingInfo}
              onChange={(e) => setPShippingInfo(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Return Policy Info"
              value={pReturnInfo}
              onChange={(e) => setPReturnInfo(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          {/* Admin-Only Supplier Connection */}
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="text-xs font-bold text-slate-900">
              Supplier Connection (Admin Only — Hidden from Storefront)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={pSupplierId}
                onChange={(e) => setPSupplierId(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Assign Supplier</option>
                {allSuppliers.map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.supplierName}
                  </option>
                ))}
              </select>
              <input
                placeholder="Supplier SKU"
                value={pSupplierSku}
                onChange={(e) => setPSupplierSku(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Supplier Cost"
                value={pSupplierCost}
                onChange={(e) => setPSupplierCost(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                placeholder="Lead Time (e.g. 3-5 days)"
                value={pSupplierLeadTime}
                onChange={(e) => setPSupplierLeadTime(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
            {selectedSupplier && (
              <div className="text-[11px] text-slate-500 space-y-0.5">
                <div>
                  Contact: {selectedSupplier.contactPerson || selectedSupplier.supplierName} ·{' '}
                  {selectedSupplier.email || 'No email'} · {selectedSupplier.phone || 'No phone'} ·{' '}
                  Terms: {selectedSupplier.paymentTerms || 'Standard'}
                </div>
                {(selectedSupplier.website || selectedSupplier.address || selectedSupplier.notes) && (
                  <div>
                    {[selectedSupplier.website, selectedSupplier.address, selectedSupplier.notes]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Images, 7-Size WebP Upload, Visual Gallery Manager & 360 Frames */}
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="text-xs font-bold text-slate-900">
              Firebase Storage Images & Visual Gallery Manager (Auto-Compressed 7-Size WebP)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Main Image URL (Firebase Storage only)"
                value={pMainImage}
                onChange={(e) => setPMainImage(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                placeholder="Main Image Alt Text"
                value={pMainImageAlt}
                onChange={(e) => setPMainImageAlt(e.target.value)}
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Main Image (7 Responsive WebP)</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const optSet = await uploadOptimizedProductImageSet(
                      f,
                      editingProduct?.productId || 'optimized'
                    );
                    setPMainImage(optSet.detail);
                    setPOptimizedImages(optSet);
                    onNotice(
                      'Uploaded 7 responsive WebP variants (Thumbnail/Category/Card/Mobile/Homepage/Detail/Retina) + original to Firebase Storage /products/.'
                    );
                  }}
                />
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Gallery Images</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    if (!files.length) return;
                    const urls: string[] = [];
                    for (const f of files) {
                      const webp = await compressImageToWebP(f, 1600, 0.85);
                      urls.push(await uploadToStorage('products', webp));
                    }
                    setPGalleryText((prev) => [prev, ...urls].filter(Boolean).join('\n'));
                    onNotice(`Uploaded ${urls.length} WebP gallery images.`);
                  }}
                />
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload 360° Frames</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    if (!files.length) return;
                    const urls: string[] = [];
                    for (const f of files) {
                      const webp = await compressImageToWebP(f, 1200, 0.8);
                      urls.push(await uploadToStorage('products', webp, '360'));
                    }
                    setP360Text((prev) => [prev, ...urls].filter(Boolean).join('\n'));
                    onNotice(`Uploaded ${urls.length} 360° view frames.`);
                  }}
                />
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="Gallery Image URLs (one Firebase URL per line)"
              value={pGalleryText}
              onChange={(e) => setPGalleryText(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
            />
            {(() => {
              const allImgs = Array.from(
                new Set(
                  [
                    pMainImage.trim(),
                    ...pGalleryText
                      .split('\n')
                      .map((u) => u.trim())
                      .filter(Boolean),
                  ].filter((u) => isApprovedFirebaseImageUrl(u))
                )
              );
              if (allImgs.length === 0) return null;
              const updateOrder = (nextList: string[]) => {
                setPMainImage(nextList[0] || '');
                setPGalleryText(nextList.join('\n'));
              };
              return (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>Visual Gallery Order ({allImgs.length} Firebase Image{allImgs.length === 1 ? '' : 's'})</span>
                    <span>First image = Primary Storefront Photo</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto p-1">
                    {allImgs.map((imgUrl, idx) => (
                      <div
                        key={imgUrl}
                        className={`border rounded-lg p-1.5 bg-slate-50 space-y-1 ${
                          idx === 0 ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200'
                        }`}
                      >
                        <div className="aspect-square bg-white rounded overflow-hidden flex items-center justify-center">
                          <img
                            src={imgUrl}
                            alt={`Gallery ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-0.5 text-[10px] font-semibold">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const next = [imgUrl, ...allImgs.filter((u) => u !== imgUrl)];
                              updateOrder(next);
                            }}
                            className="text-blue-600 disabled:text-slate-400"
                          >
                            {idx === 0 ? 'Main' : 'Set Main'}
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const next = [...allImgs];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                updateOrder(next);
                              }}
                              className="px-1 bg-white border border-slate-200 rounded disabled:opacity-40"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={idx === allImgs.length - 1}
                              onClick={() => {
                                const next = [...allImgs];
                                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                updateOrder(next);
                              }}
                              className="px-1 bg-white border border-slate-200 rounded disabled:opacity-40"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = allImgs.filter((u) => u !== imgUrl);
                                updateOrder(next);
                              }}
                              className="text-red-600 px-1"
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            <textarea
              rows={2}
              placeholder="360° View Frame URLs (ordered sequence, one per line)"
              value={p360Text}
              onChange={(e) => setP360Text(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>

          {/* Videos */}
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Video className="w-3.5 h-3.5" />
              <span>Product Videos ({pVideos.length})</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Video Title"
                value={vTitle}
                onChange={(e) => setVTitle(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <div className="flex gap-1.5">
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as 'youtube' | 'hosted')}
                  className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="youtube">YouTube</option>
                  <option value="hosted">Hosted Video</option>
                </select>
                <select
                  value={vCat}
                  onChange={(e) => setVCat(e.target.value as ProductVideo['category'])}
                  className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="demo">Demo</option>
                  <option value="install">Install</option>
                  <option value="usage">Usage</option>
                  <option value="review">Review</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                placeholder="YouTube URL or Hosted MP4 URL"
                value={vUrl}
                onChange={(e) => setVUrl(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <label className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs cursor-pointer hover:bg-slate-50">
                Upload MP4
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await uploadToStorage('products', f, 'videos');
                    setVType('hosted');
                    setVUrl(url);
                    onNotice('Video uploaded to Firebase Storage.');
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  if (!vTitle.trim() || !vUrl.trim()) return;
                  setPVideos((prev) => [
                    ...prev,
                    { title: vTitle.trim(), type: vType, category: vCat, url: vUrl.trim() },
                  ]);
                  setVTitle('');
                  setVUrl('');
                }}
                className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                Add
              </button>
            </div>
            {pVideos.map((v, i) => (
              <div key={i} className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <span className="truncate">
                  {v.title} ({v.type} · {v.category})
                </span>
                <button
                  type="button"
                  onClick={() => setPVideos((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-red-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          {/* Descriptions, Highlights, Specs, Attributes */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                Mandatory Short & 10-Section Long Descriptions
              </span>
              <button
                type="button"
                onClick={handleStructureFactualDescriptions}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md"
              >
                Structure Rich Descriptions (Factual)
              </button>
            </div>
            <textarea
              rows={5}
              placeholder="Mandatory Structured Short Description (Product Overview, Main Features, Key Benefits, Important Specs, Compatibility, Dimensions, Capacity, Material, Package Contents, Important Notes)"
              value={pShortDesc}
              onChange={(e) => setPShortDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <textarea
              rows={7}
              placeholder="Mandatory 10-Section Long Product Description (1. Product Introduction .. 10. Additional Information)"
              value={pLongDesc}
              onChange={(e) => setPLongDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <textarea
              rows={3}
              placeholder="Product Highlights (one bullet per line)"
              value={pHighlightsText}
              onChange={(e) => setPHighlightsText(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <textarea
                rows={3}
                placeholder={'Attributes (Key: Value per line)\nColour: Black\nMaterial: Steel'}
                value={pAttributesText}
                onChange={(e) => setPAttributesText(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <textarea
                rows={3}
                placeholder={'Specifications (Key: Value per line)\nVoltage: 240V\nPower: 1800W'}
                value={pSpecsText}
                onChange={(e) => setPSpecsText(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <input
              placeholder="Search Tags (comma separated)"
              value={pTagsText}
              onChange={(e) => setPTagsText(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
          </div>

          {/* Bundles & Cross-Sells */}
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <input
                  type="checkbox"
                  checked={pIsBundle}
                  onChange={(e) => setPIsBundle(e.target.checked)}
                />
                <span>Configure as Product Bundle</span>
              </label>
              {pIsBundle && (
                <input
                  type="number"
                  placeholder="Bundle Discount %"
                  value={pBundleDiscount}
                  onChange={(e) => setPBundleDiscount(e.target.value)}
                  className="w-36 px-2.5 py-1 text-xs border border-slate-200 rounded-lg font-mono-tabular"
                />
              )}
            </div>
            {pIsBundle && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={bundlePickId}
                    onChange={(e) => setBundlePickId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Add Component Product</option>
                    {allProducts.map((p) => (
                      <option key={p.productId} value={p.productId}>
                        {p.sku} — {p.productName}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={bundlePickQty}
                    onChange={(e) => setBundlePickQty(e.target.value)}
                    className="w-16 px-2 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const prod = allProducts.find((p) => p.productId === bundlePickId);
                      if (!prod) return;
                      setPBundleItems((prev) => [
                        ...prev,
                        {
                          productId: prod.productId,
                          sku: prod.sku,
                          productName: prod.productName,
                          quantity: Math.max(1, Number(bundlePickQty) || 1),
                        },
                      ]);
                      setBundlePickId('');
                    }}
                    className="px-3 py-1.5 bg-slate-900 text-white text-xs rounded-lg"
                  >
                    Add
                  </button>
                </div>
                {pBundleItems.map((bi, i) => (
                  <div key={i} className="flex justify-between text-xs text-slate-600">
                    <span>
                      {bi.quantity}x {bi.productName} ({bi.sku})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPBundleItems((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      className="text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Related Product IDs (csv)"
                value={pRelatedIds}
                onChange={(e) => setPRelatedIds(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Accessory Product IDs (csv)"
                value={pAccessoryIds}
                onChange={(e) => setPAccessoryIds(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Upsell Product IDs (csv)"
                value={pUpsellIds}
                onChange={(e) => setPUpsellIds(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                placeholder="Replacement Part IDs (csv)"
                value={pReplacementIds}
                onChange={(e) => setPReplacementIds(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
          </div>

          {/* Multi-Store & Multi-Category Publishing */}
          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
            <div className="text-xs font-bold text-slate-900">
              Multi-Store Publishing & Multiple Categories
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              {AVAILABLE_WEBSITES.map((w) => (
                <label key={w.websiteId} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pWebsiteVisibility.includes(w.websiteId)}
                    onChange={(e) =>
                      setPWebsiteVisibility((prev) =>
                        e.target.checked
                          ? [...prev, w.websiteId]
                          : prev.filter((id) => id !== w.websiteId)
                      )
                    }
                  />
                  <span>{w.name}</span>
                </label>
              ))}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Additional Categories (Ctrl/Cmd-click for multiple)
              </label>
              <select
                multiple
                value={pExtraCategoryIds}
                onChange={(e) =>
                  setPExtraCategoryIds(Array.from(e.target.selectedOptions, (o) => o.value))
                }
                className="w-full h-20 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
              >
                {allCategories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    L{c.level}: {c.categoryName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Merchandising & SEO */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pHomepageFeatured} onChange={(e) => setPHomepageFeatured(e.target.checked)} />
              <span>Homepage Featured</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pFeatured} onChange={(e) => setPFeatured(e.target.checked)} />
              <span>Featured</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pBestSeller} onChange={(e) => setPBestSeller(e.target.checked)} />
              <span>Best Seller</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pTrending} onChange={(e) => setPTrending(e.target.checked)} />
              <span>Trending</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pNewArrival} onChange={(e) => setPNewArrival(e.target.checked)} />
              <span>New Arrival</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pClearance} onChange={(e) => setPClearance(e.target.checked)} />
              <span>Clearance</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={pSeasonal} onChange={(e) => setPSeasonal(e.target.checked)} />
              <span>Seasonal</span>
            </label>
          </div>

          <div className="space-y-2">
            <input
              placeholder="SEO Meta Title"
              value={pSeoTitle}
              onChange={(e) => setPSeoTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="SEO Meta Description"
              value={pSeoDesc}
              onChange={(e) => setPSeoDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="SEO Keywords"
                value={pSeoKeywords}
                onChange={(e) => setPSeoKeywords(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Google Product Category"
                value={pGoogleCat}
                onChange={(e) => setPGoogleCat(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>
          </div>

          {(() => {
            const gate = evaluatePublishingReadiness(
              {
                productId: editingProduct?.productId || 'new',
                productName: pName.trim(),
                slug: pSlug.trim() || slugify(pName),
                sku: pSku.trim(),
                categoryId: pCatId,
                price: Number(pPrice) || 0,
                currency: 'EUR',
                shortDescription: pShortDesc,
                longDescription: pLongDesc,
                mainImage: pMainImage,
                galleryImages: pGalleryText.split('\n').filter(Boolean),
                specifications: parseKeyValueLines(pSpecsText),
                attributes: parseKeyValueLines(pAttributesText),
                weight: pWeight ? Number(pWeight) : undefined,
                length: pLength ? Number(pLength) : undefined,
                width: pWidth ? Number(pWidth) : undefined,
                height: pHeight ? Number(pHeight) : undefined,
                language: editingProduct?.language || 'en',
                seoTitle: pSeoTitle,
                seoDescription: pSeoDesc,
                stockQuantity: Number(pStock) || 0,
                stockStatus: pStockStatus,
                status: pStatus,
              },
              Boolean(pCatId)
            );
            return (
              <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">
                    9-Point Publishing Readiness Gate
                  </span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      gate.readyForPublishing ? 'text-teal-700' : 'text-amber-700'
                    }`}
                  >
                    {gate.passedCount}/{gate.totalChecks} Passed
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                  {gate.checks.map((chk) => (
                    <div
                      key={chk.key}
                      className={`px-2 py-1 rounded border ${
                        chk.passed
                          ? 'bg-teal-50 border-teal-200 text-teal-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                      title={chk.detail}
                    >
                      {chk.passed ? '✓' : '✕'} {chk.label}
                    </div>
                  ))}
                </div>
                {pStatus === 'active' && !gate.mandatoryDescriptionsPassed && (
                  <p className="text-[11px] text-red-700 font-medium">
                    Active status requires both Short Description (&ge; 60 chars) and Long Description (&ge; 160 chars). Save as Draft or click &ldquo;Structure Rich Descriptions (Factual)&rdquo;.
                  </p>
                )}
              </div>
            );
          })()}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-semibold rounded-lg"
          >
            {busy
              ? 'Saving...'
              : editingProduct
              ? 'Update Product in Firestore'
              : 'Save Product to Firestore'}
          </button>
        </form>

        {/* RIGHT: LIVE PRODUCT CATALOG, BULK EDIT & SUBCOLLECTION MANAGERS */}
        <div className="lg:col-span-6 space-y-6">
          {/* Subcollection Management Drawer when Editing */}
          {editingProduct && (
            <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="text-sm font-bold text-slate-900">
                  Sub-Resources · {editingProduct.sku}
                </div>
                <div className="flex gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSubPanel(subPanel === 'variants' ? 'none' : 'variants')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold ${
                      subPanel === 'variants'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Variants ({variants.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubPanel(subPanel === 'documents' ? 'none' : 'documents')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold ${
                      subPanel === 'documents'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF Docs ({documents.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubPanel(subPanel === 'qa' ? 'none' : 'qa')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold ${
                      subPanel === 'qa'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Q&A ({questions.length})</span>
                  </button>
                </div>
              </div>

              {subPanel === 'variants' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddVariant} className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-lg">
                    <input
                      required
                      placeholder="Variant SKU *"
                      value={varSku}
                      onChange={(e) => setVarSku(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono-tabular"
                    />
                    <input
                      placeholder="Barcode"
                      value={varBarcode}
                      onChange={(e) => setVarBarcode(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono-tabular"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Price"
                      value={varPrice}
                      onChange={(e) => setVarPrice(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono-tabular"
                    />
                    <input
                      type="number"
                      placeholder="Stock Qty"
                      value={varStock}
                      onChange={(e) => setVarStock(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono-tabular"
                    />
                    <input
                      placeholder="Attributes (e.g. Colour: Red, Size: L)"
                      value={varAttrs}
                      onChange={(e) => setVarAttrs(e.target.value)}
                      className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                    />
                    <div className="col-span-2 flex gap-2">
                      <input
                        placeholder="Variant Image URL"
                        value={varImage}
                        onChange={(e) => setVarImage(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                      />
                      <label className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-xs cursor-pointer">
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const webp = await compressImageToWebP(f);
                            setVarImage(await uploadToStorage('products', webp, 'variants'));
                          }}
                        />
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-slate-100 text-xs">
                    {variants.map((v) => (
                      <div key={v.variantId} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 font-mono-tabular">
                            {v.sku} · {formatCurrency(v.price)} · Stock {v.stockQuantity}
                          </div>
                          <div className="text-slate-500">
                            {Object.entries(v.attributes || {})
                              .map(([k, val]) => `${k}: ${val}`)
                              .join(' · ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            deleteDoc(
                              doc(
                                activeDb,
                                activeProductsCollection,
                                editingProduct.productId,
                                'variants',
                                v.variantId
                              )
                            )
                          }
                          className="text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {subPanel === 'documents' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddDocument} className="space-y-2 bg-slate-50 p-3 rounded-lg">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        placeholder="Document Title"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                      />
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as ProductDocument['docType'])}
                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="manual">User Manual</option>
                        <option value="datasheet">Technical Datasheet</option>
                        <option value="certificate">Compliance Certificate</option>
                        <option value="catalogue">Product Catalogue</option>
                        <option value="safety">Safety Guide</option>
                        <option value="warranty">Warranty Document</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input
                        required
                        placeholder="PDF URL"
                        value={docUrl}
                        onChange={(e) => setDocUrl(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                      />
                      <label className="px-2.5 py-1.5 bg-white border border-slate-200 rounded text-xs cursor-pointer">
                        Upload PDF
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const url = await uploadToStorage(
                              'products',
                              f,
                              `${editingProduct.productId}/documents`
                            );
                            setDocUrl(url);
                            if (!docTitle) setDocTitle(f.name.replace(/\.pdf$/i, ''));
                          }}
                        />
                      </label>
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded"
                      >
                        Attach
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-slate-100 text-xs">
                    {documents.map((d) => (
                      <div key={d.docId} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">{d.title}</div>
                          <div className="text-slate-500 uppercase">{d.docType}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            deleteDoc(
                              doc(
                                activeDb,
                                activeProductsCollection,
                                editingProduct.productId,
                                'documents',
                                d.docId
                              )
                            )
                          }
                          className="text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {subPanel === 'qa' && (
                <div className="divide-y divide-slate-100 space-y-3 text-xs">
                  {questions.length === 0 ? (
                    <p className="text-slate-500">No questions asked for this product yet.</p>
                  ) : (
                    questions.map((q) => (
                      <div key={q.questionId} className="pt-3 space-y-2">
                        <div className="font-semibold text-slate-900">
                          [{q.category}] {q.question}
                        </div>
                        <div className="flex gap-2">
                          <input
                            placeholder="Write specialist answer..."
                            value={answerDrafts[q.questionId] ?? q.answer ?? ''}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({
                                ...prev,
                                [q.questionId]: e.target.value,
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const ans = (answerDrafts[q.questionId] ?? q.answer ?? '').trim();
                              if (!ans) return;
                              await updateDoc(
                                doc(
                                  activeDb,
                                  activeProductsCollection,
                                  editingProduct.productId,
                                  'questions',
                                  q.questionId
                                ),
                                {
                                  answer: ans,
                                  answeredBy: userDisplayName,
                                  status: 'answered',
                                }
                              );
                              onNotice('Product question answered.');
                            }}
                            className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded"
                          >
                            Save Answer
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Product Catalog List + Search + Bulk Edit */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Catalog Inventory ({filteredProducts.length})
              </h2>
              <div className="flex gap-2">
                <input
                  placeholder="Search SKU / Name..."
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <select
                  value={listStatus}
                  onChange={(e) => setListStatus(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">All Statuses</option>
                  {ALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedIds.length > 0 && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-2 text-xs">
                <div className="font-semibold text-blue-900">
                  Bulk Edit ({selectedIds.length} selected)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as ProductStatus)}
                    className="px-2 py-1 border border-slate-200 rounded bg-white"
                  >
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => applyBulkEdit('status')}
                    className="px-2.5 py-1 bg-blue-600 text-white rounded font-semibold"
                  >
                    Set Status
                  </button>

                  <select
                    value={bulkCategoryId}
                    onChange={(e) => setBulkCategoryId(e.target.value)}
                    className="px-2 py-1 border border-slate-200 rounded bg-white"
                  >
                    <option value="">Move Category...</option>
                    {level1Cats.map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => applyBulkEdit('category')}
                    className="px-2.5 py-1 bg-slate-900 text-white rounded font-semibold"
                  >
                    Move
                  </button>

                  <input
                    type="number"
                    placeholder="Price % (+/-)"
                    value={bulkPricePct}
                    onChange={(e) => setBulkPricePct(e.target.value)}
                    className="w-24 px-2 py-1 border border-slate-200 rounded bg-white font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => applyBulkEdit('price')}
                    className="px-2.5 py-1 bg-slate-900 text-white rounded font-semibold"
                  >
                    Adjust %
                  </button>
                </div>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[820px] overflow-y-auto bg-white">
              {filteredProducts.map((p) => {
                const checked = selectedIds.includes(p.productId);
                return (
                  <div key={p.productId} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, p.productId]
                              : prev.filter((id) => id !== p.productId)
                          )
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {p.productName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-tabular truncate">
                          SKU {p.sku} · {formatCurrency(p.price, p.currency)} · Stock {p.stockQuantity} ·{' '}
                          {p.status}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Edit Product"
                        onClick={() => loadProductIntoForm(p, false)}
                        className="p-1.5 text-slate-600 hover:text-blue-600"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate Product"
                        onClick={() => loadProductIntoForm(p, true)}
                        className="p-1.5 text-slate-600 hover:text-slate-900"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          title="Delete Product"
                          onClick={() =>
                            deleteDoc(doc(activeDb, activeProductsCollection, p.productId))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
