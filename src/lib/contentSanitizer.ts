import type { Product, ProductTranslation } from '../types/ecommerce';

export interface ContentCleanReport {
  productId: string;
  sku: string;
  productName: string;
  hadExternalUrl: boolean;
  hadEmail: boolean;
  hadPhone: boolean;
  hadSupplierRef: boolean;
  descriptionRebuilt: boolean;
  cleanedSuccessfully: boolean;
  needsManualReview: boolean;
  flaggedFields: string[];
  removedItems: string[];
  removedExternalImageUrls: string[];
  removedExternalDocumentUrls: string[];
}

export interface TextCleanResult {
  cleaned: string;
  hadExternalUrl: boolean;
  hadEmail: boolean;
  hadPhone: boolean;
  hadSupplierRef: boolean;
  removedItems: string[];
}

const FIREBASE_HOST_PATTERNS = [
  /firebasestorage\.googleapis\.com/i,
  /\.firebasestorage\.app/i,
  /\.appspot\.com/i,
  /storage\.googleapis\.com\/(?:petsnow-aa844|opportune-proposal-08spf|ai-studio-)/i,
  /storage\.cloud\.google\.com\/(?:petsnow-aa844|opportune-proposal-08spf|ai-studio-)/i,
];

const RELATIVE_STORAGE_PREFIX_RE =
  /^\/?(?:products|product-images|images|catalog|media|categories|brands|banners|uploads|gallery|assets-storage)\/.+/i;
const RELATIVE_IMAGE_FILENAME_RE =
  /^\/?[a-z0-9][a-z0-9._/\-\s]*\.(?:jpg|jpeg|png|webp|gif|avif|svg)(?:[?#].*)?$/i;

const EXTERNAL_BLOCKED_MEDIA_HOSTS = [
  'amazon.',
  'media-amazon.',
  'ssl-images-amazon.',
  'alicdn.',
  'aliexpress.',
  'alibaba.',
  '1688.',
  'dhgate.',
  'temu.',
  'shein.',
  'wish.',
  'ebay.',
  'ebayimg.',
  'walmart.',
  'walmartimages.',
  'takealot.',
  'makro.',
  'shopify.',
  'unsplash.',
  'pexels.',
  'picsum.',
  'via.placeholder.',
  'placeholder.',
  'shutterstock.',
  'istockphoto.',
  'gettyimages.',
];

/**
 * Checks whether a value looks like a relative Firebase Storage object path
 * (e.g. "products/SKU123/main.jpg", "/images/item.webp", "catalog/a.png").
 */
export function isRelativeFirebaseStoragePath(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('gs://') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return false;
  }
  if (/^[a-z0-9.-]+\.(?:com|net|org|io|co|uk|za|de|fr|es|it|cn)\//i.test(trimmed)) {
    return false;
  }
  return RELATIVE_STORAGE_PREFIX_RE.test(trimmed) || RELATIVE_IMAGE_FILENAME_RE.test(trimmed);
}

/**
 * Approves live catalog image URLs stored in Firestore and Firebase Storage:
 *   1. Firebase Storage / GCS URLs, gs:// URIs, and relative Firebase Storage paths
 *   2. Local bundled /assets/ and blob: URLs
 *   3. Valid HTTPS/HTTP catalog & first-party media URLs stored directly in Firestore
 *      (e.g. shop.en-ventas.com, supplies-for-sales.com, manufacturer CDNs)
 * Strictly blocks fake placeholders, stock-photo sites, and third-party competitor marketplaces.
 */
export function isApprovedFirebaseImageUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/')) return true;
  if (trimmed.startsWith('blob:')) return true;
  if (trimmed.startsWith('gs://')) {
    return (
      trimmed.includes('petsnow-aa844') ||
      trimmed.includes('opportune-proposal-08spf') ||
      trimmed.includes('firebasestorage') ||
      trimmed.includes('appspot.com')
    );
  }
  if (isRelativeFirebaseStoragePath(trimmed)) {
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.replace(/\s+/g, '%20'));
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (!parsed.hostname || !parsed.hostname.includes('.')) return false;

  const full = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
  if (EXTERNAL_BLOCKED_MEDIA_HOSTS.some((h) => full.includes(h))) return false;

  // Always approve Firebase Storage & GCS project URLs
  if (FIREBASE_HOST_PATTERNS.some((re) => re.test(parsed.hostname + parsed.pathname))) {
    return true;
  }

  // Approve valid catalog media URLs stored in Firestore (first-party origin servers like
  // shop.en-ventas.com/wp-content/uploads/... and genuine manufacturer/catalog image files)
  const pathnameLower = parsed.pathname.toLowerCase();
  const isFirstPartyCatalogHost =
    /(?:^|\.)(?:en-ventas\.com|supplies-for-sales\.com|go-carts\.pro|animalinvendita\.com)$/i.test(
      parsed.hostname
    );
  const looksLikeImagePath =
    /\.(?:jpg|jpeg|png|webp|gif|avif|svg|bmp|tiff?)(?:$|\?)/i.test(pathnameLower) ||
    /\/(?:wp-content\/uploads|uploads|media|images|img|photos|product-images|catalog)\//i.test(
      pathnameLower
    );

  return isFirstPartyCatalogHost || looksLikeImagePath;
}

export function isApprovedFirebaseDocumentUrl(url?: string | null): boolean {
  return isApprovedFirebaseImageUrl(url);
}

/**
 * Strict image display priority ordering:
 * 0 Primary -> 1 Additional Views -> 2 Detail -> 3 Feature -> 4 Lifestyle
 * -> 5 Specification -> 6 Packaging -> 7 Accessories -> 8 Documentation/Manual/Warranty
 */
export function classifyImagePriority(url: string, fieldHint?: string): number {
  const hint = `${fieldHint || ''} ${url}`.toLowerCase();
  if (/(^|[_\-/\s])(main|primary|featured|hero|cover|thumb|front_main)([_\-/\s.]|$)/.test(hint) || fieldHint === 'mainImage') {
    return 0;
  }
  if (/(additional|view|angle|back|rear|side|left|right|top|bottom|360|gallery)/.test(hint)) {
    return 1;
  }
  if (/(detail|closeup|close-up|macro|zoom|texture|weld|joint)/.test(hint)) {
    return 2;
  }
  if (/(feature|highlight|cutaway|diagram_feature|component)/.test(hint)) {
    return 3;
  }
  if (/(lifestyle|action|in-use|inuse|outdoor|field|farm|workshop|scene)/.test(hint)) {
    return 4;
  }
  if (/(spec|specification|dimension|size_chart|chart|schematic|drawing|technical)/.test(hint)) {
    return 5;
  }
  if (/(pack|packaging|box|crate|carton|pallet)/.test(hint)) {
    return 6;
  }
  if (/(accessor|kit|parts|attachment|spare)/.test(hint)) {
    return 7;
  }
  if (/(doc|document|manual|instruction|warranty|certificate|guide)/.test(hint)) {
    return 8;
  }
  return 1;
}

const KNOWN_MANUFACTURER_BRANDS = [
  'honda',
  'cosmo',
  'lely',
  'vicon',
  'lesco',
  'kärcher',
  'karcher',
  'bosch',
  'makita',
  'dewalt',
  'stihl',
  'husqvarna',
  'briggs & stratton',
  'briggs and stratton',
  'kohler',
  'yanmar',
  'kubota',
  'john deere',
  'massey ferguson',
  'fendt',
  'case ih',
  'new holland',
  'pellenc',
  'echo',
  'shindaiwa',
  'ryobi',
  'milwaukee',
  'metabo',
  'stanley',
  'festool',
  'wacker neuson',
  'toro',
  'solo',
  'maruyama',
  'oleo-mac',
  'efco',
  'bertolini',
  'comet',
  'annovi reverberi',
  'graco',
  'wagner',
  'caterpillar',
  'komatsu',
  'yamaha',
  'kawasaki',
  'suzuki',
  'loncin',
  'lifan',
  'zongshen',
  'kuhn',
  'amazone',
  'agco',
  'claas',
  'mahindra',
  'jcb',
  'bobcat',
  'hitachi',
  'hikoki',
  'ingco',
  'total tools',
  'gedore',
  'knipex',
  'wera',
  'wiha',
  'fluke',
  'lincoln electric',
  'esab',
  'miller',
  'tactix',
  'toptul',
  'king tony',
  'snap-on',
  'craftsman',
  'black+decker',
  'black & decker',
  'einhell',
  'worx',
  'gardena',
  'fiskars',
  'rain bird',
  'hunter',
  'netafim',
  'pedrollo',
  'grundfos',
  'dab',
  'lowara',
  'ebara',
  'suppliesforsales',
];

const MARKETPLACE_AND_SELLER_PATTERNS: RegExp[] = [
  /\b(?:sold|fulfilled|shipped|supplied|distributed|imported)\s+by\s+[^.,;\n]{2,60}/gi,
  /\b(?:visit|shop|buy\s+at|available\s+on|check\s+out|order\s+from)\s+(?:our\s+)?(?:store|website|site|shop|amazon|takealot|makro|walmart|ebay|aliexpress|alibaba|temu|shopify|noon)\b[^.,;\n]*/gi,
  /\b(?:amazon(?:\.co(?:m|\.za|\.uk)?)?|takealot(?:\.com)?|makro(?:\.co\.za)?|walmart(?:\.com)?|ebay(?:\.com)?|aliexpress(?:\.com)?|alibaba(?:\.com)?|1688(?:\.com)?|dhgate(?:\.com)?|temu(?:\.com)?|shein(?:\.com)?|wish(?:\.com)?|shopify(?:\.com)?|noon(?:\.com)?|(?:shop\.)?en-ventas\.com)\b/gi,
  /\b(?:dropship(?:ping|per)?\s+direct|official\s+(?:flagship\s+)?store|authorized\s+reseller|alibaba\s+supplier|verified\s+supplier|gold\s+supplier)\b/gi,
  /\b[\w\s&'-]{2,40}\s+(?:co\.,?\s*ltd\.?|pty\s*\(?ltd\)?|trading\s+co\.?|import\s*(?:&|and)\s*export|wholesaler(?:s)?|distributors?\s+inc\.?)\b/gi,
  /(?:precio\s+actual|current\s+price|aktueller\s+preis)\s*[:\-]?\s*[^\n<]{0,40}/gi,
];

const BOILERPLATE_DESCRIPTION_PATTERNS: RegExp[] = [
  /^no\s+description\s+available\.?$/i,
  /^description\s+coming\s+soon\.?$/i,
  /^n\/a$/i,
  /^none$/i,
  /^tbd$/i,
  /^placeholder$/i,
  /^sample\s+description/i,
  /lorem\s+ipsum/i,
];

export function extractSpecsFromDescription(rawHtmlOrText?: string | null): Record<string, string> {
  if (!rawHtmlOrText || typeof rawHtmlOrText !== 'string') return {};
  const specs: Record<string, string> = {};
  const addPair = (rawK: string, rawV: string) => {
    const k = rawK.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/[:\-]+$/, '').trim();
    const v = rawV.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!k || !v || k.length < 2 || k.length > 60 || v.length > 220) return;
    if (/https?:\/\/|www\.|@/i.test(v)) return;
    if (!specs[k]) specs[k] = v;
  };

  // HTML table rows <tr><th>Key</th><td>Value</td></tr> or <td>Key</td><td>Value</td>
  const rowRegex = /<tr\b[^>]*>\s*<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>\s*<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>[\s\S]*?<\/tr>/gi;
  let m: RegExpExecArray | null;
  while ((m = rowRegex.exec(rawHtmlOrText)) !== null) {
    addPair(m[1], m[2]);
  }

  // List items or lines with "Key: Value"
  const plain = rawHtmlOrText
    .replace(/<\/?(?:br|p|div|li|tr|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  for (const line of plain.split('\n')) {
    const cleanLine = line.replace(/^[\s•*\-–]+/, '').trim();
    if (!cleanLine || cleanLine.length > 240) continue;
    const colonIdx = cleanLine.indexOf(':');
    if (colonIdx > 1 && colonIdx < 50) {
      const k = cleanLine.slice(0, colonIdx);
      const v = cleanLine.slice(colonIdx + 1);
      if (!/precio actual|current price|http|www/i.test(k)) {
        addPair(k, v);
      }
    }
  }
  return specs;
}

export function detectManufacturerBrandFromText(text: string): string {
  if (!text) return '';
  const lower = text.toLowerCase();
  for (const b of KNOWN_MANUFACTURER_BRANDS) {
    if (b === 'suppliesforsales') continue;
    const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(lower)) {
      return b
        .split(' ')
        .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
        .join(' ');
    }
  }
  return '';
}

export function sanitizeProductText(
  input: string | undefined | null,
  options: { preserveDomain?: boolean; fieldName?: string } = {}
): TextCleanResult {
  if (!input || typeof input !== 'string') {
    return {
      cleaned: '',
      hadExternalUrl: false,
      hadEmail: false,
      hadPhone: false,
      hadSupplierRef: false,
      removedItems: [],
    };
  }

  let text = input;
  let hadExternalUrl = false;
  let hadEmail = false;
  let hadPhone = false;
  let hadSupplierRef = false;
  const removedItems: string[] = [];

  const recordRemoved = (item: string) => {
    const clean = item.trim().slice(0, 80);
    if (clean && !removedItems.includes(clean)) {
      removedItems.push(clean);
    }
  };

  // 1. Convert HTML anchors <a href="url">Label</a> -> strip URL, keep non-URL label
  text = text.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => {
    const cleanLabel = String(label || '').replace(/<[^>]+>/g, '').trim();
    if (!/supplies-for-sales\.com/i.test(String(href))) {
      hadExternalUrl = true;
      recordRemoved(String(href));
    }
    if (!cleanLabel || /^https?:\/\//i.test(cleanLabel) || /^www\./i.test(cleanLabel)) {
      return '';
    }
    return cleanLabel;
  });

  // Remove Lorem Ipsum placeholder paragraphs completely
  if (/\blorem\s+ipsum\b/i.test(text)) {
    hadSupplierRef = true;
    recordRemoved('lorem_ipsum');
    text = text.replace(/[^\n]*\blorem\s+ipsum\b[^\n]*/gi, '').trim();
  }

  // Strip remaining HTML tags (including DeepSeek ds-scroll-area/ds-markdown scraper wrappers) cleanly
  text = text.replace(/<\/?(?:br|p|div|li|tr|h[1-6]|section|article)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');

  // 2. Markdown links [label](url)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+|www\.[^)]+)\)/gi, (_m, label, url) => {
    if (!/supplies-for-sales\.com/i.test(String(url))) {
      hadExternalUrl = true;
      recordRemoved(String(url));
    }
    if (!label || /^https?:\/\//i.test(label) || /^www\./i.test(label)) return '';
    return label;
  });

  // 3. Explicit HTTP/HTTPS and www URLs (preserve supplies-for-sales.com if requested)
  text = text.replace(/(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi, (match) => {
    if (/supplies-for-sales\.com/i.test(match) && options.preserveDomain) return match;
    // Allow Firebase Storage URLs ONLY when not inside descriptive customer prose, or strip from prose too
    hadExternalUrl = true;
    recordRemoved(match);
    return '';
  });

  // 4. Bare domains & tracking/QR links (avoid matching numeric decimals like 3.5kg or v1.2)
  text = text.replace(
    /\b(?!(?:[a-z]+\.)?supplies-for-sales\.com\b)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|co\.za|co\.uk|com\.au|com\.cn|io|shop|store|online|biz|info|za|cn|it|de|fr|eu|us|uk)(?:\/[^\s<>"')\]]*)?/gi,
    (match) => {
      hadExternalUrl = true;
      recordRemoved(match);
      return '';
    }
  );

  // 5. Email addresses (except @supplies-for-sales.com)
  text = text.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, (match) => {
    if (/@supplies-for-sales\.com$/i.test(match)) return match;
    hadEmail = true;
    recordRemoved(match);
    return '';
  });

  // 6. Phone, Fax, WhatsApp, WeChat, Telegram labels & international phone patterns
  text = text.replace(
    /(?:whatsapp|wechat|telegram|tel|telephone|phone|mobile|cell|fax|call\s+us|contact\s+us)\s*[:#\-]?\s*(?:\+?\d[\d\s\-().]{6,20}\d|@[a-z0-9_.-]{3,})/gi,
    (match) => {
      hadPhone = true;
      recordRemoved(match);
      return '';
    }
  );
  // International phone numbers like +27 11 123 4567, +86-571-88889999, +39 0376 ...
  text = text.replace(/(?:^|\s)(\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d[\d\s.-]{6,14}\d)(?=\s|$|[.,;])/g, (_m, phone) => {
    hadPhone = true;
    recordRemoved(phone);
    return ' ';
  });

  // 7. Social links / handles explicitly mentioning platforms
  text = text.replace(
    /(?:facebook|instagram|tiktok|youtube|linkedin|twitter|wa\.me|t\.me|whatsapp)\s*[:\/\-]?\s*[@a-z0-9_./-]+/gi,
    (match) => {
      hadExternalUrl = true;
      recordRemoved(match);
      return '';
    }
  );

  // 8. Marketplace, competitor, dropshipper & external seller references
  for (const pattern of MARKETPLACE_AND_SELLER_PATTERNS) {
    text = text.replace(pattern, (match) => {
      hadSupplierRef = true;
      recordRemoved(match);
      return '';
    });
  }

  // 9. Clean orphaned contact labels / empty punctuation / broken brackets / whitespace
  text = text
    .replace(/\b(?:email|e-mail|website|web|url|qr\s*code|link|follow\s+us|contact|whatsapp|wechat|telegram)\s*[:\-]\s*(?=$|[\n.,;|])/gim, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:])\s*([,.;:])+/g, '$1')
    .replace(/\n[ \t]*[-•*][ \t]*\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Trim dangling trailing connectors created by stripped clauses
  text = text.replace(/(?:,|;|\b(?:at|on|via|by|from|to|visit)\s*)$/i, '').trim();

  return {
    cleaned: text,
    hadExternalUrl,
    hadEmail,
    hadPhone,
    hadSupplierRef,
    removedItems,
  };
}

export function neutralizeBrandName(rawBrand?: string | null): {
  brand: string;
  hadSupplierRef: boolean;
  removedItems: string[];
} {
  if (!rawBrand || typeof rawBrand !== 'string') {
    return { brand: '', hadSupplierRef: false, removedItems: [] };
  }
  const trimmed = rawBrand.trim();
  if (!trimmed) return { brand: '', hadSupplierRef: false, removedItems: [] };

  const lower = trimmed.toLowerCase();
  if (KNOWN_MANUFACTURER_BRANDS.some((b) => lower === b || lower.includes(b))) {
    // Keep genuine manufacturer brand, just scrub URL/contact suffix if any
    const textRes = sanitizeProductText(trimmed);
    return {
      brand: textRes.cleaned || trimmed,
      hadSupplierRef: textRes.hadSupplierRef,
      removedItems: textRes.removedItems,
    };
  }

  // If brand itself is a marketplace / generic reseller placeholder
  if (
    /^(?:amazon|takealot|makro|walmart|ebay|aliexpress|alibaba|1688|dhgate|temu|shein|wish|shopify|noon|dropship|supplier|wholesaler|importer|no\s*brand|unknown|generic\s+seller)$/i.test(
      lower
    )
  ) {
    return { brand: '', hadSupplierRef: true, removedItems: [trimmed] };
  }

  const cleaned = sanitizeProductText(trimmed);
  const strippedCorp = cleaned.cleaned
    .replace(/\b(?:co\.,?\s*ltd\.?|pty\s*\(?ltd\)?|trading\s+co\.?|inc\.?|llc|wholesaler|importer)\b/gi, '')
    .replace(/[,.\s]+$/g, '')
    .trim();

  const hadRef = cleaned.hadSupplierRef || cleaned.hadExternalUrl || cleaned.hadEmail || cleaned.hadPhone || strippedCorp !== trimmed;
  return {
    brand: strippedCorp,
    hadSupplierRef: hadRef,
    removedItems: cleaned.removedItems.length ? cleaned.removedItems : strippedCorp !== trimmed ? [trimmed] : [],
  };
}

/**
 * Rebuilds a clean native Supplies For Sales description strictly using factual
 * attributes already present on the product record. Never invents specs or certifications.
 */
export function rebuildCleanDescription(params: {
  productName: string;
  shortDescription: string;
  longDescription: string;
  brandName?: string;
  categoryName?: string;
  sku?: string;
  weight?: number;
  dimensions?: { length?: number; width?: number; height?: number };
  condition?: string;
  warranty?: string;
  specifications: Record<string, string>;
  attributes: Record<string, string | string[]>;
}): { shortDescription: string; longDescription: string; rebuilt: boolean } {
  const shortClean = params.shortDescription.trim();
  const longClean = params.longDescription.trim();

  const isBoilerplate = (v: string) =>
    !v || v.length < 35 || BOILERPLATE_DESCRIPTION_PATTERNS.some((re) => re.test(v));

  if (!isBoilerplate(longClean) && !isBoilerplate(shortClean)) {
    return { shortDescription: shortClean, longDescription: longClean, rebuilt: false };
  }

  // Construct strictly factual summary from real product fields only
  const subject = params.productName.trim() || 'This item';
  const brandClause = params.brandName ? ` by ${params.brandName}` : '';
  const categoryClause = params.categoryName ? ` in ${params.categoryName}` : '';
  const skuClause = params.sku ? ` (SKU: ${params.sku})` : '';
  const conditionClause = params.condition && params.condition !== 'new' ? ` Condition: ${params.condition}.` : '';

  const specPairs = Object.entries(params.specifications)
    .filter(([k, v]) => k && v && !/^https?:\/\//i.test(v))
    .slice(0, 6)
    .map(([k, v]) => `${k}: ${v}`);

  const attrPairs = Object.entries(params.attributes)
    .filter(([k, v]) => k && v && (Array.isArray(v) ? v.length > 0 : Boolean(v)))
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);

  const metricParts: string[] = [];
  if (typeof params.weight === 'number' && params.weight > 0) {
    metricParts.push(`Weight: ${params.weight} kg`);
  }
  if (
    params.dimensions &&
    (params.dimensions.length || params.dimensions.width || params.dimensions.height)
  ) {
    metricParts.push(
      `Dimensions: ${params.dimensions.length || 0} x ${params.dimensions.width || 0} x ${params.dimensions.height || 0} cm`
    );
  }
  if (params.warranty && params.warranty.trim()) {
    metricParts.push(`Warranty: ${params.warranty.trim()}`);
  }

  const factualShort = !isBoilerplate(shortClean)
    ? shortClean
    : `${subject}${brandClause}${categoryClause}${skuClause}.`;

  const paragraphs: string[] = [];
  if (!isBoilerplate(longClean)) {
    paragraphs.push(longClean);
  } else {
    paragraphs.push(`${subject}${brandClause}${categoryClause}${skuClause}.${conditionClause}`.replace(/\s{2,}/g, ' ').trim());
    if (specPairs.length > 0) {
      paragraphs.push(`Key recorded specifications: ${specPairs.join('; ')}.`);
    }
    if (attrPairs.length > 0) {
      paragraphs.push(`Product attributes: ${attrPairs.join('; ')}.`);
    }
    if (metricParts.length > 0) {
      paragraphs.push(metricParts.join(' | ') + '.');
    }
  }

  return {
    shortDescription: factualShort,
    longDescription: paragraphs.join('\n\n'),
    rebuilt: isBoilerplate(longClean) || isBoilerplate(shortClean),
  };
}

export interface AuditedProductPayload {
  productName: string;
  shortDescription: string;
  longDescription: string;
  highlights: string[];
  specifications: Record<string, string>;
  attributes: Record<string, string | string[]>;
  warranty: string;
  shippingInfo: string;
  returnInfo: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  mainImageAlt: string;
  galleryAlts: string[];
  tags: string[];
  brandName: string;
  translations: Record<string, ProductTranslation>;
  report: ContentCleanReport;
}

export function auditAndCleanProductContent(
  raw: Record<string, any>,
  docId: string,
  meta: {
    sku: string;
    brandName?: string;
    categoryName?: string;
    removedExternalImageUrls?: string[];
    removedExternalDocumentUrls?: string[];
  }
): AuditedProductPayload {
  const flaggedFields = new Set<string>();
  const removedItems = new Set<string>();
  let hadExternalUrl = false;
  let hadEmail = false;
  let hadPhone = false;
  let hadSupplierRef = false;

  const track = (field: string, res: TextCleanResult): string => {
    if (res.hadExternalUrl) hadExternalUrl = true;
    if (res.hadEmail) hadEmail = true;
    if (res.hadPhone) hadPhone = true;
    if (res.hadSupplierRef) hadSupplierRef = true;
    if (res.hadExternalUrl || res.hadEmail || res.hadPhone || res.hadSupplierRef) {
      flaggedFields.add(field);
    }
    res.removedItems.forEach((item) => removedItems.add(item));
    return res.cleaned;
  };

  const productName = track('productName', sanitizeProductText(String(raw.productName || raw.name || raw.title || 'Untitled Product')));
  const cleanedShort = track('shortDescription', sanitizeProductText(String(raw.shortDescription || raw.summary || '')));
  const cleanedLong = track('longDescription', sanitizeProductText(String(raw.longDescription || raw.description || '')));
  const warranty = track('warranty', sanitizeProductText(String(raw.warranty || '')));
  const shippingInfo = track('shippingInfo', sanitizeProductText(String(raw.shippingInfo || '')));
  const returnInfo = track('returnInfo', sanitizeProductText(String(raw.returnInfo || '')));
  const seoTitle = track('seoTitle', sanitizeProductText(String(raw.seoTitle || '')));
  const seoDescription = track('seoDescription', sanitizeProductText(String(raw.seoDescription || '')));
  const mainImageAlt = track('mainImageAlt', sanitizeProductText(String(raw.mainImageAlt || '')));

  const highlights: string[] = Array.isArray(raw.highlights)
    ? raw.highlights
        .map((h: any, idx: number) => track(`highlights[${idx}]`, sanitizeProductText(String(h || ''))))
        .filter(Boolean)
    : [];

  const rawDescSource = String(raw.longDescription || raw.description || '');
  const extractedFromDesc = extractSpecsFromDescription(rawDescSource);
  const specifications: Record<string, string> = { ...extractedFromDesc };
  if (raw.specifications && typeof raw.specifications === 'object' && !Array.isArray(raw.specifications)) {
    for (const [k, v] of Object.entries(raw.specifications)) {
      const cleanK = track(`specifications.${k}`, sanitizeProductText(String(k)));
      const cleanV = track(`specifications.${k}`, sanitizeProductText(String(v ?? '')));
      if (cleanK && cleanV) specifications[cleanK] = cleanV;
    }
  }

  const attributes: Record<string, string | string[]> = {};
  if (raw.attributes && typeof raw.attributes === 'object' && !Array.isArray(raw.attributes)) {
    for (const [k, v] of Object.entries(raw.attributes)) {
      const cleanK = track(`attributes.${k}`, sanitizeProductText(String(k)));
      if (!cleanK) continue;
      if (Array.isArray(v)) {
        const cleanedArr = v
          .map((item) => track(`attributes.${k}`, sanitizeProductText(String(item ?? ''))))
          .filter(Boolean);
        if (cleanedArr.length > 0) attributes[cleanK] = cleanedArr;
      } else {
        const cleanV = track(`attributes.${k}`, sanitizeProductText(String(v ?? '')));
        if (cleanV) attributes[cleanK] = cleanV;
      }
    }
  }

  const galleryAlts: string[] = Array.isArray(raw.galleryAlts)
    ? raw.galleryAlts.map((a: any, i: number) => track(`galleryAlts[${i}]`, sanitizeProductText(String(a || ''))))
    : [];

  const seoKeywords: string[] = Array.isArray(raw.seoKeywords)
    ? raw.seoKeywords
        .map((k: any) => track('seoKeywords', sanitizeProductText(String(k || ''))))
        .filter(Boolean)
    : [];

  const tags: string[] = Array.isArray(raw.tags)
    ? raw.tags
        .map((t: any) => track('tags', sanitizeProductText(String(t || ''))))
        .filter((t: string) => Boolean(t) && !/^supplier:/i.test(t))
    : [];

  const rawBrandCandidate = meta.brandName || raw.brandName || raw.brand || raw.brandId || '';
  const detectedBrand = rawBrandCandidate ? '' : detectManufacturerBrandFromText(`${productName} ${cleanedShort} ${cleanedLong}`);
  const brandCheck = neutralizeBrandName(rawBrandCandidate || detectedBrand);
  if (brandCheck.hadSupplierRef) {
    hadSupplierRef = true;
    flaggedFields.add('brand');
    brandCheck.removedItems.forEach((i) => removedItems.add(i));
  }

  const translations: Record<string, ProductTranslation> = {};
  if (raw.translations && typeof raw.translations === 'object') {
    for (const [lang, tVal] of Object.entries(raw.translations as Record<string, any>)) {
      if (!tVal || typeof tVal !== 'object') continue;
      translations[lang] = {
        productName: track(`translations.${lang}.productName`, sanitizeProductText(tVal.productName)),
        shortDescription: track(`translations.${lang}.shortDescription`, sanitizeProductText(tVal.shortDescription)),
        longDescription: track(`translations.${lang}.longDescription`, sanitizeProductText(tVal.longDescription)),
        seoTitle: tVal.seoTitle ? track(`translations.${lang}.seoTitle`, sanitizeProductText(tVal.seoTitle)) : undefined,
        seoDescription: tVal.seoDescription
          ? track(`translations.${lang}.seoDescription`, sanitizeProductText(tVal.seoDescription))
          : undefined,
      };
    }
  }

  // Also scan embedded documents/downloads/FAQs on raw product object if stored inline
  if (Array.isArray(raw.documents)) {
    raw.documents.forEach((d: any, idx: number) => {
      if (d?.title) track(`documents[${idx}].title`, sanitizeProductText(String(d.title)));
      if (d?.fileUrl && !isApprovedFirebaseDocumentUrl(String(d.fileUrl))) {
        hadExternalUrl = true;
        flaggedFields.add(`documents[${idx}].fileUrl`);
        removedItems.add(String(d.fileUrl));
      }
    });
  }
  if (Array.isArray(raw.faqs) || Array.isArray(raw.questions)) {
    const qList = Array.isArray(raw.faqs) ? raw.faqs : raw.questions;
    qList.forEach((q: any, idx: number) => {
      if (q?.question) track(`faqs[${idx}].question`, sanitizeProductText(String(q.question)));
      if (q?.answer) track(`faqs[${idx}].answer`, sanitizeProductText(String(q.answer)));
    });
  }

  const rebuilt = rebuildCleanDescription({
    productName: productName || 'SuppliesForSales Product',
    shortDescription: cleanedShort,
    longDescription: cleanedLong,
    brandName: brandCheck.brand,
    categoryName: meta.categoryName,
    sku: meta.sku,
    weight: typeof raw.weight === 'number' ? raw.weight : undefined,
    dimensions: raw.dimensions && typeof raw.dimensions === 'object' ? raw.dimensions : undefined,
    condition: raw.condition ? String(raw.condition) : undefined,
    warranty,
    specifications,
    attributes,
  });

  const removedExtImages = meta.removedExternalImageUrls || [];
  const removedExtDocs = meta.removedExternalDocumentUrls || [];
  if (removedExtImages.length > 0) {
    hadExternalUrl = true;
    flaggedFields.add('externalImageUrls');
    removedExtImages.forEach((u) => removedItems.add(u));
  }
  if (removedExtDocs.length > 0) {
    hadExternalUrl = true;
    flaggedFields.add('externalDocumentUrls');
    removedExtDocs.forEach((u) => removedItems.add(u));
  }

  const finalProductName = productName || 'Untitled Product';
  // Needs manual review if product name became empty/garbled, external docs/images left product empty, or too sparse
  const needsManualReview =
    !productName ||
    productName.length < 4 ||
    rebuilt.longDescription.length < 25 ||
    removedExtImages.length > 0 ||
    removedExtDocs.length > 0;

  const hadAnyDirtySignal = hadExternalUrl || hadEmail || hadPhone || hadSupplierRef || rebuilt.rebuilt;

  return {
    productName: finalProductName,
    shortDescription: rebuilt.shortDescription,
    longDescription: rebuilt.longDescription,
    highlights,
    specifications,
    attributes,
    warranty,
    shippingInfo,
    returnInfo,
    seoTitle: seoTitle || `${finalProductName}`,
    seoDescription: seoDescription || rebuilt.shortDescription.slice(0, 160),
    seoKeywords,
    mainImageAlt: mainImageAlt || `${finalProductName}`,
    galleryAlts,
    tags,
    brandName: brandCheck.brand,
    translations,
    report: {
      productId: docId,
      sku: meta.sku,
      productName: finalProductName,
      hadExternalUrl,
      hadEmail,
      hadPhone,
      hadSupplierRef,
      descriptionRebuilt: rebuilt.rebuilt,
      cleanedSuccessfully: hadAnyDirtySignal && !needsManualReview,
      needsManualReview,
      flaggedFields: Array.from(flaggedFields),
      removedItems: Array.from(removedItems),
      removedExternalImageUrls: removedExtImages,
      removedExternalDocumentUrls: removedExtDocs,
    },
  };
}
