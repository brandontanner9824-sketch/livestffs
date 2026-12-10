import type { StoreSettings } from '../types/ecommerce';
import { buildCanonicalUrl } from './siteIdentity';

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initializedGtmId = '';
let initializedGaId = '';

export function initAnalyticsAndTagManager(settings?: StoreSettings | null) {
  const gtmId = settings?.analyticsSettings?.gtmContainerId?.trim();
  const gaId = settings?.analyticsSettings?.gaMeasurementId?.trim();

  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];

  if (gtmId && gtmId !== initializedGtmId && /^GTM-[A-Z0-9]+$/i.test(gtmId)) {
    initializedGtmId = gtmId;
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`;
    document.head.appendChild(script);
  }

  if (gaId && gaId !== initializedGaId && /^G-[A-Z0-9]+$/i.test(gaId)) {
    initializedGaId = gaId;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    document.head.appendChild(script);
    window.gtag = function (...args: unknown[]) {
      window.dataLayer?.push(args as unknown as Record<string, unknown>);
    };
    window.gtag('js', new Date());
    window.gtag('config', gaId);
  }
}

export function trackEcommerceEvent(eventName: string, payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: eventName,
    ...payload,
  });
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, payload);
  }
}

export function updateSeoMeta(opts: {
  title: string;
  description: string;
  canonicalPath?: string;
  image?: string;
  ogType?: 'website' | 'product' | 'article';
  language?: string;
  alternatePaths?: Record<string, string>;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}) {
  if (typeof document === 'undefined') return;
  document.title = opts.title;

  const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
    let el = document.querySelector(selector) as HTMLMetaElement | null;
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  const canonicalUrl = buildCanonicalUrl(opts.canonicalPath ?? window.location.pathname);
  setMeta('meta[name="description"]', 'name', 'description', opts.description);
  setMeta('meta[property="og:type"]', 'property', 'og:type', opts.ogType || 'website');
  setMeta('meta[property="og:title"]', 'property', 'og:title', opts.title);
  setMeta('meta[property="og:description"]', 'property', 'og:description', opts.description);
  setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  if (opts.language) {
    setMeta('meta[property="og:locale"]', 'property', 'og:locale', opts.language);
  }
  setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', opts.title);
  setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', opts.description);
  if (opts.image) {
    setMeta('meta[property="og:image"]', 'property', 'og:image', opts.image);
    setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', opts.image);
  }

  let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = canonicalUrl;

  // Update <link rel="alternate" hreflang="..." /> tags pinned to https://supplies-for-sales.com
  document.querySelectorAll('link[data-sfs-hreflang="1"]').forEach((node) => node.remove());
  const defaultHreflangs = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pt', 'pl', 'sv', 'no', 'ro'];
  const rawPath = opts.canonicalPath ?? window.location.pathname;
  const pathWithoutLang = rawPath.replace(
    /^\/(en|de|es|fr|it|nl|pt|pl|sv|no|ro)(?=\/|$)/i,
    ''
  );
  const cleanSuffix = pathWithoutLang && pathWithoutLang !== '/'
    ? (pathWithoutLang.startsWith('/') ? pathWithoutLang : `/${pathWithoutLang}`)
    : '/';

  const entries: Array<[string, string]> = opts.alternatePaths
    ? Object.entries(opts.alternatePaths)
    : defaultHreflangs.map((code) => [
        code,
        cleanSuffix === '/' ? `/${code}/` : `/${code}${cleanSuffix}`,
      ]);

  for (const [hreflang, pathVal] of entries) {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = hreflang;
    link.href = buildCanonicalUrl(pathVal);
    link.setAttribute('data-sfs-hreflang', '1');
    document.head.appendChild(link);
  }
  const xDef = document.createElement('link');
  xDef.rel = 'alternate';
  xDef.hreflang = 'x-default';
  xDef.href = buildCanonicalUrl(
    entries.find(([k]) => k === 'en')?.[1] || (cleanSuffix === '/' ? '/en/' : `/en${cleanSuffix}`)
  );
  xDef.setAttribute('data-sfs-hreflang', '1');
  document.head.appendChild(xDef);

  if (opts.jsonLd) {
    let ld = document.getElementById('ld-json-route') as HTMLScriptElement | null;
    if (!ld) {
      ld = document.createElement('script');
      ld.id = 'ld-json-route';
      ld.type = 'application/ld+json';
      document.head.appendChild(ld);
    }
    const payload = Array.isArray(opts.jsonLd)
      ? {
          '@context': 'https://schema.org',
          '@graph': opts.jsonLd.map((entry) => {
            const rest = { ...entry };
            delete rest['@context'];
            return rest;
          }),
        }
      : opts.jsonLd;
    ld.textContent = JSON.stringify(payload);
  }
}

const RECENT_SEARCH_KEY = 'sfs_recent_searches';
const RECENT_VIEWED_KEY = 'sfs_recently_viewed';

export const BEHAVIOR_EVENT = 'sfs:behavior-updated';

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function pushRecentSearch(term: string) {
  const clean = term.trim();
  if (!clean) return;
  try {
    const existing = getRecentSearches().filter((t) => t.toLowerCase() !== clean.toLowerCase());
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify([clean, ...existing].slice(0, 10)));
    window.dispatchEvent(new CustomEvent(BEHAVIOR_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function getRecentlyViewedIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_VIEWED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function pushRecentlyViewedId(productId: string) {
  if (!productId) return;
  try {
    const existing = getRecentlyViewedIds().filter((id) => id !== productId);
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify([productId, ...existing].slice(0, 12)));
    window.dispatchEvent(new CustomEvent(BEHAVIOR_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

const SEARCH_TELEMETRY_KEY = 'sfs_search_telemetry_v1';
const PLATFORM_ERRORS_KEY = 'sfs_platform_errors_v1';

export interface StoredSearchTelemetry {
  term: string;
  count: number;
  zeroResultCount: number;
  lastResultCount: number;
  language: string;
  lastSearchedAt: string;
}

export function getSearchTelemetry(): StoredSearchTelemetry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEARCH_TELEMETRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredSearchTelemetry[]) : [];
  } catch {
    return [];
  }
}

export function recordSearchTelemetry(term: string, resultCount: number, language = 'en') {
  if (typeof window === 'undefined') return;
  const clean = term.trim();
  if (clean.length < 2) return;
  const normalizedKey = clean.toLowerCase();
  try {
    const existing = getSearchTelemetry();
    const idx = existing.findIndex(
      (e) => e.term.toLowerCase() === normalizedKey && e.language === language
    );
    const nowIso = new Date().toISOString();
    if (idx >= 0) {
      const prev = existing[idx];
      existing[idx] = {
        ...prev,
        count: prev.count + 1,
        zeroResultCount: prev.zeroResultCount + (resultCount === 0 ? 1 : 0),
        lastResultCount: resultCount,
        lastSearchedAt: nowIso,
      };
    } else {
      existing.unshift({
        term: clean,
        count: 1,
        zeroResultCount: resultCount === 0 ? 1 : 0,
        lastResultCount: resultCount,
        language,
        lastSearchedAt: nowIso,
      });
    }
    localStorage.setItem(SEARCH_TELEMETRY_KEY, JSON.stringify(existing.slice(0, 200)));
    trackEcommerceEvent('search', {
      search_term: clean,
      result_count: resultCount,
      language,
    });
  } catch {
    // ignore storage quota errors
  }
}

export interface PlatformErrorEntry {
  source: string;
  message: string;
  timestamp: string;
}

export function getPlatformErrors(): PlatformErrorEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PLATFORM_ERRORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlatformErrorEntry[]) : [];
  } catch {
    return [];
  }
}

export function recordPlatformError(source: string, message: string) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPlatformErrors();
    existing.unshift({
      source: source.slice(0, 60),
      message: message.slice(0, 300),
      timestamp: new Date().toISOString(),
    });
    localStorage.setItem(PLATFORM_ERRORS_KEY, JSON.stringify(existing.slice(0, 50)));
  } catch {
    // ignore
  }
}

export function getBrowserPerformanceMetrics(): {
  ttfbMs: number | null;
  domContentLoadedMs: number | null;
  pageLoadMs: number | null;
} {
  if (typeof window === 'undefined' || typeof performance === 'undefined') {
    return { ttfbMs: null, domContentLoadedMs: null, pageLoadMs: null };
  }
  try {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const nav = entries && entries[0];
    if (!nav) return { ttfbMs: null, domContentLoadedMs: null, pageLoadMs: null };
    const ttfbMs =
      nav.responseStart > 0 && nav.requestStart >= 0
        ? Math.max(0, Math.round(nav.responseStart - nav.requestStart))
        : null;
    const domContentLoadedMs =
      nav.domContentLoadedEventEnd > 0
        ? Math.max(0, Math.round(nav.domContentLoadedEventEnd - nav.startTime))
        : null;
    const pageLoadMs =
      nav.loadEventEnd > 0
        ? Math.max(0, Math.round(nav.loadEventEnd - nav.startTime))
        : null;
    return { ttfbMs, domContentLoadedMs, pageLoadMs };
  } catch {
    return { ttfbMs: null, domContentLoadedMs: null, pageLoadMs: null };
  }
}

