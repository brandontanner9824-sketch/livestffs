/**
 * Cloud Functions reference architecture
 * Handles server-side search indexing, order inventory reservation, review rating aggregation,
 * and Google Merchant Center product feed generation.
 *
 * Deploy with Firebase CLI: `firebase deploy --only functions`
 */

export interface ProductFeedEntry {
  id: string;
  title: string;
  description: string;
  link: string;
  image_link: string;
  availability: 'in stock' | 'out of stock' | 'preorder';
  price: string;
  sale_price?: string;
  brand?: string;
  gtin?: string;
  mpn?: string;
  google_product_category?: string;
  condition: string;
}

export function buildSearchTokensForCloudFunction(fields: {
  productName: string;
  sku: string;
  barcode?: string;
  tags?: string[];
  brandName?: string;
  categoryName?: string;
}): string[] {
  const raw = [
    fields.productName,
    fields.sku,
    fields.barcode || '',
    fields.brandName || '',
    fields.categoryName || '',
    ...(fields.tags || []),
  ]
    .join(' ')
    .toLowerCase();

  const words = raw.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const prefixes = new Set<string>();
  for (const word of words) {
    prefixes.add(word);
    for (let i = 2; i <= Math.min(word.length, 10); i++) {
      prefixes.add(word.slice(0, i));
    }
  }
  return Array.from(prefixes).slice(0, 60);
}

export function buildMerchantCenterXmlFeed(
  baseUrl: string,
  entries: ProductFeedEntry[]
): string {
  const escapeXml = (val: string) =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const itemsXml = entries
    .map(
      (item) => `    <item>
      <g:id>${escapeXml(item.id)}</g:id>
      <g:title>${escapeXml(item.title)}</g:title>
      <g:description>${escapeXml(item.description)}</g:description>
      <g:link>${escapeXml(item.link)}</g:link>
      <g:image_link>${escapeXml(item.image_link)}</g:image_link>
      <g:availability>${item.availability}</g:availability>
      <g:price>${escapeXml(item.price)}</g:price>
      ${item.sale_price ? `<g:sale_price>${escapeXml(item.sale_price)}</g:sale_price>` : ''}
      ${item.brand ? `<g:brand>${escapeXml(item.brand)}</g:brand>` : ''}
      ${item.gtin ? `<g:gtin>${escapeXml(item.gtin)}</g:gtin>` : ''}
      ${item.mpn ? `<g:mpn>${escapeXml(item.mpn)}</g:mpn>` : ''}
      ${item.google_product_category ? `<g:google_product_category>${escapeXml(item.google_product_category)}</g:google_product_category>` : ''}
      <g:condition>${escapeXml(item.condition)}</g:condition>
    </item>`
    )
    .join('\n');

  const canonicalBase =
    baseUrl && /^https:\/\/supplies-for-sales\.com/i.test(baseUrl)
      ? baseUrl.replace(/\/+$/, '')
      : 'https://supplies-for-sales.com';

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>Marketplace Product Feed</title>
    <link>${escapeXml(canonicalBase)}</link>
    <description>Marketplace catalog feed for Google Merchant Center</description>
${itemsXml}
  </channel>
</rss>`;
}
