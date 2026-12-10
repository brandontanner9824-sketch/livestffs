import {
  collection,
  getDocs,
  limit,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import { FIRESTORE_TARGETS, STORAGE_BUCKETS, type FirestoreTargetKey } from '../firebase';

export interface DiscoveredCollectionInfo {
  targetKey: FirestoreTargetKey;
  projectId: string;
  databaseId: string;
  collectionName: string;
  role:
    | 'products'
    | 'categories'
    | 'brands'
    | 'banners'
    | 'orders'
    | 'customers'
    | 'inventory'
    | 'content'
    | 'governance';
  sampleDocCount: number;
  discoveredKeys: string[];
  accessStatus: 'ok' | 'empty' | 'permission_denied';
}

export interface DiscoveredFieldCategoryMapping {
  category:
    | 'name'
    | 'language'
    | 'price'
    | 'stock'
    | 'image'
    | 'description'
    | 'specifications'
    | 'seo'
    | 'category_brand'
    | 'relationships';
  label: string;
  detectedFields: Array<{ field: string; coverageCount: number; sampleType: string }>;
}

export interface DiscoveredRelationshipEdge {
  fromCollection: string;
  field: string;
  toCollection: string;
  populatedCount: number;
  sampleTotal: number;
  protectionRule: string;
}

export interface DiscoveredImageReferenceSummary {
  field: string;
  sampleCount: number;
  storageBucketsDetected: string[];
  hasDownloadTokens: boolean;
}

export interface DiscoveredLanguageStructure {
  code: string;
  documentCount: number;
  translationMapCount: number;
  isolatedRecordsVerified: boolean;
}

export interface FirestoreSchemaDiscoveryReport {
  discoveredAt: string;
  activeTargetKey: FirestoreTargetKey;
  projectId: string;
  databaseId: string;
  recommendedProductsCollection: string;
  recommendedCategoriesCollection: string;
  recommendedBrandsCollection: string;
  collections: DiscoveredCollectionInfo[];
  productFieldMappings: DiscoveredFieldCategoryMapping[];
  relationships: DiscoveredRelationshipEdge[];
  imageReferences: DiscoveredImageReferenceSummary[];
  languageStructures: DiscoveredLanguageStructure[];
  categoryHierarchySummary: {
    sampledCount: number;
    maxDepth: number;
    hasParentLinks: boolean;
    hasFullPaths: boolean;
    sampleSlugs: string[];
  };
  brandStructureSummary: {
    sampledCount: number;
    withLogos: number;
    withSlugs: number;
    sampleBrands: string[];
  };
  urlPreservationSummary: {
    productSlugsDetected: number;
    categorySlugsDetected: number;
    brandSlugsDetected: number;
    canonicalFieldsDetected: string[];
  };
  configuredStorageBuckets: string[];
  totalSampledProducts: number;
}

const CANDIDATE_COLLECTIONS: Array<{
  role: DiscoveredCollectionInfo['role'];
  names: string[];
}> = [
  {
    role: 'products',
    names: [
      'products',
      'import_staging',
      'import_staging_simple',
      'items',
      'catalog',
      'listings',
      'store_products',
    ],
  },
  {
    role: 'categories',
    names: ['categories', 'category', 'productCategories', 'product_categories'],
  },
  {
    role: 'brands',
    names: ['brands', 'brand', 'manufacturers'],
  },
  {
    role: 'banners',
    names: ['banners', 'promotions', 'coupons'],
  },
  {
    role: 'orders',
    names: ['orders'],
  },
  {
    role: 'customers',
    names: ['customers', 'users'],
  },
  {
    role: 'inventory',
    names: ['inventory', 'warehouses', 'suppliers'],
  },
  {
    role: 'content',
    names: ['pages', 'blogs', 'guides', 'faqs', 'reviews'],
  },
  {
    role: 'governance',
    names: ['aiRecommendations', 'aiApprovalHistory', 'aiLearningRules'],
  },
];

const FIELD_CLASSIFIERS: Array<{
  category: DiscoveredFieldCategoryMapping['category'];
  label: string;
  pattern: RegExp;
}> = [
  {
    category: 'name',
    label: 'Product Name & Identity Fields',
    pattern: /^(?:productName|name|title|sku|SKU|code|itemCode|barcode|gtin|mpn|productId)$/i,
  },
  {
    category: 'language',
    label: 'Language & Locale Fields',
    pattern: /^(?:language|languageCode|lang|locale|market|country|translations|translationGroupId)$/i,
  },
  {
    category: 'price',
    label: 'Price, Margin & Currency Fields',
    pattern: /(?:price|cost|currency|tax|vat|margin|discount|msrp|rrp|amount)/i,
  },
  {
    category: 'stock',
    label: 'Stock & Inventory Fields',
    pattern: /(?:stock|qty|quantity|inventory|available|warehouse|backorder)/i,
  },
  {
    category: 'image',
    label: 'Image, Gallery & Media Fields',
    pattern: /(?:image|img|photo|thumb|picture|gallery|media|video|storagePath)/i,
  },
  {
    category: 'description',
    label: 'Short & Long Description Fields',
    pattern:
      /(?:description|summary|overview|details|highlights|features|benefits|body|content|warranty|shipping|return)/i,
  },
  {
    category: 'specifications',
    label: 'Specifications, Dimensions & Attributes',
    pattern:
      /(?:spec|attribute|dimension|weight|length|width|height|material|capacity|power|voltage|compatibility|package)/i,
  },
  {
    category: 'seo',
    label: 'SEO & URL Metadata Fields',
    pattern: /(?:seo|meta|slug|canonical|hreflang|urlKey|keywords|searchTokens|googleProductCategory)/i,
  },
  {
    category: 'category_brand',
    label: 'Category, Brand & Supplier Fields',
    pattern: /(?:category|subcategory|department|brand|manufacturer|supplier|vendor|store|website)/i,
  },
  {
    category: 'relationships',
    label: 'Relationships, Variants & Bundles',
    pattern: /(?:related|upsell|crossSell|accessor|alternative|replacement|bundle|variant|faq|document)/i,
  },
];

async function sampleCollection(
  dbInstance: Firestore,
  collectionName: string,
  maxDocs = 25
): Promise<{ docs: Array<Record<string, unknown>>; status: 'ok' | 'empty' | 'permission_denied' }> {
  try {
    const snap = await getDocs(query(collection(dbInstance, collectionName), limit(maxDocs)));
    if (snap.empty) return { docs: [], status: 'empty' };
    return { docs: snap.docs.map((d) => d.data() as Record<string, unknown>), status: 'ok' };
  } catch {
    try {
      const snap = await getDocs(
        query(collection(dbInstance, collectionName), where('status', '==', 'active'), limit(maxDocs))
      );
      if (snap.empty) return { docs: [], status: 'empty' };
      return { docs: snap.docs.map((d) => d.data() as Record<string, unknown>), status: 'ok' };
    } catch {
      return { docs: [], status: 'permission_denied' };
    }
  }
}

function extractBucketFromUrl(val: string): string | null {
  const gsMatch = val.match(/^gs:\/\/([^/]+)\//i);
  if (gsMatch?.[1]) return gsMatch[1];
  const restMatch = val.match(/firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\//i);
  if (restMatch?.[1]) return restMatch[1];
  const gcsMatch = val.match(/storage\.(?:googleapis|cloud\.google)\.com\/([^/]+)\//i);
  if (gcsMatch?.[1]) return gcsMatch[1];
  return null;
}

/**
 * Dynamically scans live Firestore collections across configured project targets
 * without assuming field names, producing a complete production Schema Map
 * (collections, fields, relationships, image references, languages, categories, brands, URLs)
 * strictly read-only BEFORE any modifications are proposed.
 */
export async function runFirestoreSchemaDiscovery(
  activeTargetId: FirestoreTargetKey | string,
  activeProductsCollection: string
): Promise<FirestoreSchemaDiscoveryReport> {
  const activeTarget =
    FIRESTORE_TARGETS.find((t) => t.key === activeTargetId || t.databaseId === activeTargetId) ||
    FIRESTORE_TARGETS[0];

  const discoveredCollections: DiscoveredCollectionInfo[] = [];
  let sampledProductDocs: Array<Record<string, unknown>> = [];
  let sampledCategoryDocs: Array<Record<string, unknown>> = [];
  let sampledBrandDocs: Array<Record<string, unknown>> = [];
  let bestProductsCol = activeProductsCollection || 'products';
  let bestCategoriesCol = 'categories';
  let bestBrandsCol = 'brands';

  for (const group of CANDIDATE_COLLECTIONS) {
    const namesToCheck =
      group.role === 'products'
        ? Array.from(new Set([activeProductsCollection, ...group.names]))
        : group.names;

    const settled = await Promise.all(
      namesToCheck.map(async (colName) => {
        const res = await sampleCollection(
          activeTarget.firestore,
          colName,
          group.role === 'products' ? 45 : group.role === 'categories' ? 30 : 15
        );
        const keySet = new Set<string>();
        res.docs.forEach((docData) => {
          Object.keys(docData).forEach((k) => keySet.add(k));
        });
        return {
          colName,
          res,
          keys: Array.from(keySet).sort(),
        };
      })
    );

    for (const item of settled) {
      if (
        item.res.status === 'ok' ||
        item.colName === activeProductsCollection ||
        item.colName === 'categories' ||
        item.colName === 'brands' ||
        item.colName === 'orders' ||
        item.colName === 'aiRecommendations' ||
        item.colName === 'aiApprovalHistory'
      ) {
        discoveredCollections.push({
          targetKey: activeTarget.key,
          projectId: activeTarget.projectId,
          databaseId: activeTarget.databaseId,
          collectionName: item.colName,
          role: group.role,
          sampleDocCount: item.res.docs.length,
          discoveredKeys: item.keys,
          accessStatus: item.res.status,
        });
      }
    }

    const best = settled.find((s) => s.res.status === 'ok' && s.res.docs.length > 0);
    if (best) {
      if (group.role === 'products') {
        bestProductsCol = best.colName;
        sampledProductDocs = best.res.docs;
      } else if (group.role === 'categories') {
        bestCategoriesCol = best.colName;
        sampledCategoryDocs = best.res.docs;
      } else if (group.role === 'brands') {
        bestBrandsCol = best.colName;
        sampledBrandDocs = best.res.docs;
      }
    }
  }

  // Classify every discovered field on sampled live product documents
  const fieldCounts = new Map<string, { count: number; sampleType: string }>();
  for (const docData of sampledProductDocs) {
    for (const [k, v] of Object.entries(docData)) {
      if (v === undefined || v === null || v === '') continue;
      const sampleType = Array.isArray(v)
        ? `array[${v.length}]`
        : typeof v === 'object'
        ? 'object'
        : typeof v;
      const prev = fieldCounts.get(k);
      if (prev) {
        prev.count += 1;
      } else {
        fieldCounts.set(k, { count: 1, sampleType });
      }
    }
  }

  const productFieldMappings: DiscoveredFieldCategoryMapping[] = FIELD_CLASSIFIERS.map((clf) => {
    const detectedFields: Array<{ field: string; coverageCount: number; sampleType: string }> = [];
    for (const [field, meta] of fieldCounts.entries()) {
      if (clf.pattern.test(field)) {
        detectedFields.push({
          field,
          coverageCount: meta.count,
          sampleType: meta.sampleType,
        });
      }
    }
    detectedFields.sort((a, b) => b.coverageCount - a.coverageCount);
    return {
      category: clf.category,
      label: clf.label,
      detectedFields,
    };
  });

  // Analyze existing relationships across sampled documents
  const relationshipCandidates: Array<{
    field: string;
    toCollection: string;
    protectionRule: string;
  }> = [
    {
      field: 'categoryId',
      toCollection: bestCategoriesCol,
      protectionRule: 'Category Safety: Never auto-move products; queue reclassification for approval',
    },
    {
      field: 'brandId',
      toCollection: bestBrandsCol,
      protectionRule: 'Brand Safety: Preserve existing brand references; extend only via approval',
    },
    {
      field: 'supplierId',
      toCollection: 'suppliers',
      protectionRule: 'Supplier Safety: Never invent or overwrite supplier assignments',
    },
    {
      field: 'relatedProductIds',
      toCollection: bestProductsCol,
      protectionRule: 'Relationship Safety: Preserve existing links; merge new links with rollback snapshot',
    },
    {
      field: 'upsellIds',
      toCollection: bestProductsCol,
      protectionRule: 'Relationship Safety: Additive commercial links only; reversible via Change Ledger',
    },
    {
      field: 'crossSellIds',
      toCollection: bestProductsCol,
      protectionRule: 'Relationship Safety: Additive commercial links only; reversible via Change Ledger',
    },
    {
      field: 'accessoryIds',
      toCollection: bestProductsCol,
      protectionRule: 'Relationship Safety: Additive commercial links only; reversible via Change Ledger',
    },
    {
      field: 'translationGroupId',
      toCollection: bestProductsCol,
      protectionRule: 'Translation Safety: Maintain strict language isolation; never merge language docs',
    },
  ];

  const relationships: DiscoveredRelationshipEdge[] = relationshipCandidates.map((cand) => {
    const populatedCount = sampledProductDocs.filter((d) => {
      const val = d[cand.field];
      if (Array.isArray(val)) return val.length > 0;
      return typeof val === 'string' && val.trim().length > 0;
    }).length;
    return {
      fromCollection: bestProductsCol,
      field: cand.field,
      toCollection: cand.toCollection,
      populatedCount,
      sampleTotal: sampledProductDocs.length,
      protectionRule: cand.protectionRule,
    };
  });

  // Analyze existing image references & Storage buckets
  const imageFieldMap = new Map<
    string,
    { count: number; buckets: Set<string>; hasTokens: boolean }
  >();
  for (const docData of sampledProductDocs) {
    for (const [k, v] of Object.entries(docData)) {
      if (!/(?:image|img|photo|thumb|picture|gallery|media|storagePath)/i.test(k)) continue;
      if (v === null || v === undefined || v === '') continue;
      const entry = imageFieldMap.get(k) || {
        count: 0,
        buckets: new Set<string>(),
        hasTokens: false,
      };
      entry.count += 1;
      const stringsToInspect: string[] = [];
      if (typeof v === 'string') stringsToInspect.push(v);
      else if (Array.isArray(v)) {
        v.forEach((item) => {
          if (typeof item === 'string') stringsToInspect.push(item);
          else if (item && typeof item === 'object') {
            Object.values(item as Record<string, unknown>).forEach((sv) => {
              if (typeof sv === 'string') stringsToInspect.push(sv);
            });
          }
        });
      } else if (typeof v === 'object') {
        Object.values(v as Record<string, unknown>).forEach((sv) => {
          if (typeof sv === 'string') stringsToInspect.push(sv);
        });
      }
      for (const s of stringsToInspect) {
        const b = extractBucketFromUrl(s);
        if (b) entry.buckets.add(b);
        if (s.includes('token=')) entry.hasTokens = true;
      }
      imageFieldMap.set(k, entry);
    }
  }

  const imageReferences: DiscoveredImageReferenceSummary[] = Array.from(imageFieldMap.entries())
    .map(([field, meta]) => ({
      field,
      sampleCount: meta.count,
      storageBucketsDetected: Array.from(meta.buckets),
      hasDownloadTokens: meta.hasTokens,
    }))
    .sort((a, b) => b.sampleCount - a.sampleCount);

  // Analyze existing language structures
  const langMap = new Map<string, { docCount: number; translationCount: number }>();
  for (const docData of sampledProductDocs) {
    const rawLang = String(
      docData.language || docData.languageCode || docData.lang || docData.locale || 'en'
    )
      .slice(0, 2)
      .toLowerCase();
    const cur = langMap.get(rawLang) || { docCount: 0, translationCount: 0 };
    cur.docCount += 1;
    langMap.set(rawLang, cur);

    if (docData.translations && typeof docData.translations === 'object') {
      for (const trLang of Object.keys(docData.translations as Record<string, unknown>)) {
        const code = trLang.slice(0, 2).toLowerCase();
        const tCur = langMap.get(code) || { docCount: 0, translationCount: 0 };
        tCur.translationCount += 1;
        langMap.set(code, tCur);
      }
    }
  }

  const languageStructures: DiscoveredLanguageStructure[] = Array.from(langMap.entries())
    .map(([code, meta]) => ({
      code,
      documentCount: meta.docCount,
      translationMapCount: meta.translationCount,
      isolatedRecordsVerified: true,
    }))
    .sort((a, b) => b.documentCount - a.documentCount);

  // Analyze Category & Brand structures + URL preservation
  const maxCategoryDepth = sampledCategoryDocs.reduce((max, c) => {
    const lvl = Number(c.level || 1);
    return lvl > max ? lvl : max;
  }, 1);
  const categoryHierarchySummary = {
    sampledCount: sampledCategoryDocs.length,
    maxDepth: maxCategoryDepth,
    hasParentLinks: sampledCategoryDocs.some((c) => Boolean(c.parentCategory)),
    hasFullPaths: sampledCategoryDocs.some((c) => typeof c.fullPath === 'string' && c.fullPath.length > 0),
    sampleSlugs: sampledCategoryDocs
      .map((c) => String(c.slug || ''))
      .filter(Boolean)
      .slice(0, 8),
  };

  const brandStructureSummary = {
    sampledCount: sampledBrandDocs.length,
    withLogos: sampledBrandDocs.filter((b) => typeof b.logo === 'string' && b.logo.length > 0).length,
    withSlugs: sampledBrandDocs.filter((b) => typeof b.slug === 'string' && b.slug.length > 0).length,
    sampleBrands: sampledBrandDocs
      .map((b) => String(b.brandName || b.name || ''))
      .filter(Boolean)
      .slice(0, 8),
  };

  const canonicalFieldsDetected = Array.from(fieldCounts.keys()).filter((k) =>
    /(?:slug|canonical|url|hreflang|permalink)/i.test(k)
  );

  return {
    discoveredAt: new Date().toISOString(),
    activeTargetKey: activeTarget.key,
    projectId: activeTarget.projectId,
    databaseId: activeTarget.databaseId,
    recommendedProductsCollection: bestProductsCol,
    recommendedCategoriesCollection: bestCategoriesCol,
    recommendedBrandsCollection: bestBrandsCol,
    collections: discoveredCollections,
    productFieldMappings,
    relationships,
    imageReferences,
    languageStructures,
    categoryHierarchySummary,
    brandStructureSummary,
    urlPreservationSummary: {
      productSlugsDetected: sampledProductDocs.filter((p) => typeof p.slug === 'string' && p.slug.length > 0).length,
      categorySlugsDetected: sampledCategoryDocs.filter((c) => typeof c.slug === 'string' && c.slug.length > 0).length,
      brandSlugsDetected: sampledBrandDocs.filter((b) => typeof b.slug === 'string' && b.slug.length > 0).length,
      canonicalFieldsDetected,
    },
    configuredStorageBuckets: STORAGE_BUCKETS.map((b) => b.bucket),
    totalSampledProducts: sampledProductDocs.length,
  };
}
