import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Package } from 'lucide-react';
import {
  parseBucketAndPathFromInput,
  resolveFirebaseDownloadUrl,
  STORAGE_BUCKETS,
} from '../firebase';
import { isApprovedFirebaseImageUrl } from '../lib/contentSanitizer';
import { buildStorageMediaUrl } from '../lib/imageOptimizer';
import { detectAndRepairFirebaseImageUrl } from '../lib/storageAuditEngine';
import type { Product } from '../types/ecommerce';

export interface ProductImageProps {
  product?: Product | null;
  sources?: Array<string | undefined | null>;
  preferredSize?: 'thumbnail' | 'card' | 'mobile' | 'homepage' | 'detail' | 'retina';
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconSize?: 'xs' | 'sm' | 'md' | 'lg';
  loading?: 'lazy' | 'eager';
  showUnavailableLabel?: boolean;
  onClick?: React.MouseEventHandler<HTMLImageElement>;
  style?: React.CSSProperties;
  draggable?: boolean;
  onResolvedUrl?: (url: string) => void;
}

/**
 * Builds an ordered, deduplicated cascade of approved Firebase Storage image URLs
 * for a product (primary, optimized variants, gallery, 360 views, and extra backup sources).
 */
export function collectProductImageCandidates(
  product?: Product | null,
  sources?: Array<string | undefined | null>,
  preferredSize: ProductImageProps['preferredSize'] = 'card'
): string[] {
  const rawList: Array<string | undefined | null> = [];

  if (sources && sources.length > 0) {
    rawList.push(...sources);
  }

  if (product) {
    const opt = product.optimizedImages;
    if (opt) {
      if (preferredSize === 'thumbnail') {
        rawList.push(opt.thumbnail, opt.card, opt.mobile, opt.homepage);
      } else if (preferredSize === 'detail' || preferredSize === 'retina') {
        rawList.push(opt.retina, opt.detail, opt.homepage, opt.card);
      } else if (preferredSize === 'mobile') {
        rawList.push(opt.mobile, opt.card, opt.homepage, opt.detail);
      } else if (preferredSize === 'homepage') {
        rawList.push(opt.homepage, opt.card, opt.detail);
      } else {
        rawList.push(opt.card, opt.homepage, opt.mobile, opt.thumbnail, opt.detail);
      }
    }
    rawList.push(product.mainImage);
    if (Array.isArray(product.galleryImages)) {
      rawList.push(...product.galleryImages);
    }
    if (Array.isArray(product.view360Images)) {
      rawList.push(...product.view360Images);
    }
  }

  const seen = new Set<string>();
  const approved: string[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || !isApprovedFirebaseImageUrl(trimmed)) continue;
    const repaired = detectAndRepairFirebaseImageUrl(trimmed);
    const finalUrl = repaired.needsRepair ? repaired.repairedUrl : trimmed;
    if (!finalUrl || seen.has(finalUrl)) continue;
    seen.add(finalUrl);
    approved.push(finalUrl);
  }
  return approved;
}

/**
 * Self-healing Firebase Storage product image renderer.
 * Cascades through:
 *   1. All approved Firestore primary / optimized / gallery / variant image URLs
 *   2. Live Firebase Storage SDK getDownloadURL() resolution (retrieves valid download token across configured buckets)
 *   3. Cross-bucket media URL fallback (.firebasestorage.app <-> .appspot.com <-> applet bucket)
 * Only renders "Image Temporarily Unavailable" if EVERY candidate and recovery attempt truly fails.
 */
export function ProductImage({
  product,
  sources,
  preferredSize = 'card',
  alt,
  className = 'w-full h-full object-contain',
  fallbackClassName = '',
  iconSize = 'md',
  loading = 'lazy',
  showUnavailableLabel = true,
  onClick,
  style,
  draggable,
  onResolvedUrl,
}: ProductImageProps) {
  const candidates = useMemo(
    () => collectProductImageCandidates(product, sources, preferredSize),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      product?.productId,
      product?.mainImage,
      product?.galleryImages?.join('|'),
      product?.optimizedImages?.card,
      product?.optimizedImages?.detail,
      product?.optimizedImages?.thumbnail,
      sources?.filter(Boolean).join('|'),
      preferredSize,
    ]
  );

  const candidatesKey = candidates.join('||');
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [overrideSrc, setOverrideSrc] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [exhausted, setExhausted] = useState(false);

  const triedUrlsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    triedUrlsRef.current = new Set();
    setCandidateIdx(0);
    setOverrideSrc(null);
    setResolving(false);
    setExhausted(candidates.length === 0);
  }, [candidatesKey, candidates.length]);

  const activeSrc = overrideSrc || candidates[candidateIdx] || '';

  const handleImageError = async () => {
    const failedUrl = activeSrc;
    if (failedUrl) {
      triedUrlsRef.current.add(failedUrl);
    }

    // 1. Try Firebase Storage SDK getDownloadURL() across configured buckets (only if this is a Firebase Storage URL/path)
    const currentRaw = candidates[candidateIdx];
    const parsed = currentRaw ? parseBucketAndPathFromInput(currentRaw) : { bucket: null, objectPath: null };
    if (currentRaw && parsed.objectPath && !triedUrlsRef.current.has(`sdk:${currentRaw}`)) {
      triedUrlsRef.current.add(`sdk:${currentRaw}`);
      setResolving(true);
      try {
        const sdkUrl = await resolveFirebaseDownloadUrl(currentRaw);
        if (!mountedRef.current) return;
        if (sdkUrl && !triedUrlsRef.current.has(sdkUrl)) {
          setOverrideSrc(sdkUrl);
          setResolving(false);
          onResolvedUrl?.(sdkUrl);
          return;
        }
      } catch {
        // continue to alternate bucket / next candidate
      }

      // 2. Try alternate configured Firebase bucket direct REST media URL
      for (const b of STORAGE_BUCKETS) {
        const altUrl = buildStorageMediaUrl(parsed.objectPath, b.bucket);
        if (!triedUrlsRef.current.has(altUrl)) {
          triedUrlsRef.current.add(altUrl);
          if (!mountedRef.current) return;
          setOverrideSrc(altUrl);
          setResolving(false);
          return;
        }
      }
      if (!mountedRef.current) return;
      setResolving(false);
    }

    // 3. Advance to the next candidate image in gallery / mainImage / backup images
    const nextIdx = candidateIdx + 1;
    if (nextIdx < candidates.length) {
      setOverrideSrc(null);
      setCandidateIdx(nextIdx);
      return;
    }

    // 4. All candidates and dynamic Storage recovery attempts exhausted
    setExhausted(true);
  };

  if (resolving) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center bg-slate-100/70 animate-pulse rounded ${fallbackClassName}`}
        aria-label={`Loading ${alt}`}
      />
    );
  }

  if (exhausted || !activeSrc) {
    const iconCls =
      iconSize === 'xs'
        ? 'w-4 h-4'
        : iconSize === 'sm'
        ? 'w-6 h-6'
        : iconSize === 'lg'
        ? 'w-14 h-14'
        : 'w-9 h-9';
    return (
      <div
        className={`flex flex-col items-center justify-center text-slate-400 text-center p-2 ${fallbackClassName}`}
      >
        <Package className={`${iconCls} opacity-50 ${showUnavailableLabel ? 'mb-1.5' : ''}`} />
        {showUnavailableLabel && (
          <span className="text-[11px] font-medium text-slate-500 px-2 leading-tight">
            Image Temporarily Unavailable
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => void handleImageError()}
      onClick={onClick}
      style={style}
      draggable={draggable}
      className={className}
    />
  );
}
