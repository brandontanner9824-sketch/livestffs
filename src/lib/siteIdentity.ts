export const CANONICAL_SITE_ORIGIN = 'https://supplies-for-sales.com';
export const CANONICAL_SITE_HOST = 'supplies-for-sales.com';
export const CANONICAL_BRAND_NAME = 'Supplies For Sales';
export const CANONICAL_SUPPORT_EMAIL = 'support@supplies-for-sales.com';

const LANGUAGE_ROOT_RE = /^\/(en|de|es|fr|it|nl|pt|pl|sv|no|ro)\/?$/i;

/**
 * Builds an absolute canonical URL pinned strictly to https://supplies-for-sales.com.
 * Ensures language root URLs follow https://supplies-for-sales.com/{lang}/.
 */
export function buildCanonicalUrl(path: string): string {
  const trimmed = (path || '/').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return buildCanonicalUrl(`${parsed.pathname}${parsed.search}`);
    } catch {
      return `${CANONICAL_SITE_ORIGIN}/en/`;
    }
  }

  const [rawPathname, rawQuery] = trimmed.split('?');
  const normalizedPath = rawPathname.startsWith('/') ? rawPathname : `/${rawPathname}`;

  if (normalizedPath === '/' || normalizedPath === '') {
    return `${CANONICAL_SITE_ORIGIN}/en/${rawQuery ? `?${rawQuery}` : ''}`;
  }

  const langRootMatch = normalizedPath.match(LANGUAGE_ROOT_RE);
  if (langRootMatch) {
    const langCode = langRootMatch[1].toLowerCase();
    return `${CANONICAL_SITE_ORIGIN}/${langCode}/${rawQuery ? `?${rawQuery}` : ''}`;
  }

  const cleanedPath = normalizedPath.replace(/\/+$/, '');
  return `${CANONICAL_SITE_ORIGIN}${cleanedPath}${rawQuery ? `?${rawQuery}` : ''}`;
}

/**
 * Returns the canonical home URL for a given language code (e.g. https://supplies-for-sales.com/de/).
 */
export function buildLanguageHomeUrl(lang: string): string {
  const code = (lang || 'en').toLowerCase().trim();
  return `${CANONICAL_SITE_ORIGIN}/${code}/`;
}

/**
 * Sanitizes company/store display names coming from settings so legacy domain forms
 * never appear in customer-facing UI or structured data.
 */
export function normalizeStoreBrandName(rawName?: string | null): string {
  const val = (rawName || '').trim();
  if (!val || /supplies-?for-?sales\.com/i.test(val)) {
    return CANONICAL_BRAND_NAME;
  }
  return val;
}

/**
 * Sanitizes support emails so legacy domain variants normalize to
 * support@supplies-for-sales.com.
 */
export function normalizeSupportEmail(rawEmail?: string | null): string {
  const val = (rawEmail || '').trim();
  if (!val) return CANONICAL_SUPPORT_EMAIL;
  return val.replace(/@supplies-?for-?sales\.com$/i, `@${CANONICAL_SITE_HOST}`);
}
