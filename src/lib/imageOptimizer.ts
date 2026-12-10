import { deleteObject, getDownloadURL, getMetadata, listAll } from 'firebase/storage';
import {
  classifyFirebaseStorageError,
  recordStorageDiagnostic,
  storage,
  STORAGE_BUCKETS,
  storageRef,
  uploadToStorage,
  type ConfiguredStorageBucket,
} from '../firebase';
import { classifyImagePriority } from './contentSanitizer';

/**
 * Client-side WebP image compression utility before uploading to Firebase Storage.
 * Falls back cleanly to the original File if the browser cannot encode WebP.
 */
export async function compressImageToWebP(
  file: File,
  maxWidth = 1600,
  quality = 0.84
): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality)
    );
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export interface OptimizedProductImageSet {
  original?: string;
  thumbnail: string;
  category: string;
  card: string;
  mobile: string;
  homepage: string;
  detail: string;
  retina: string;
}

/**
 * Generates and uploads all 7 responsive WebP sizes (thumbnail 240px, category 400px,
 * card 600px, mobile 768px, homepage 800px, detail 1440px, retina 2048px)
 * to Firebase Storage /products/ while preserving the original untouched.
 */
export async function uploadOptimizedProductImageSet(
  file: File,
  subPath = 'optimized'
): Promise<OptimizedProductImageSet> {
  const [thumbFile, catFile, cardFile, mobileFile, homeFile, detailFile, retinaFile] =
    await Promise.all([
      compressImageToWebP(file, 240, 0.78),
      compressImageToWebP(file, 400, 0.8),
      compressImageToWebP(file, 600, 0.82),
      compressImageToWebP(file, 768, 0.82),
      compressImageToWebP(file, 800, 0.84),
      compressImageToWebP(file, 1440, 0.86),
      compressImageToWebP(file, 2048, 0.88),
    ]);

  const [original, thumbnail, category, card, mobile, homepage, detail, retina] =
    await Promise.all([
      uploadToStorage('products', file, `${subPath}/original`),
      uploadToStorage('products', thumbFile, `${subPath}/thumb`),
      uploadToStorage('products', catFile, `${subPath}/category`),
      uploadToStorage('products', cardFile, `${subPath}/card`),
      uploadToStorage('products', mobileFile, `${subPath}/mobile`),
      uploadToStorage('products', homeFile, `${subPath}/homepage`),
      uploadToStorage('products', detailFile, `${subPath}/detail`),
      uploadToStorage('products', retinaFile, `${subPath}/retina`),
    ]);

  return { original, thumbnail, category, card, mobile, homepage, detail, retina };
}

export interface StorageAssetItem {
  fullPath: string;
  name: string;
  url: string;
}

export interface StorageProductFolderGroup {
  sku: string;
  sourceFolder: string;
  suggestedName: string;
  mainImage: string;
  galleryImages: string[];
  allFiles: string[];
}

export type StorageFolderName =
  | 'products'
  | 'product-images'
  | 'images'
  | 'catalog'
  | 'media'
  | 'categories'
  | 'brands'
  | 'banners';

export const PRODUCT_STORAGE_FOLDERS: StorageFolderName[] = [
  'products',
  'product-images',
  'images',
  'catalog',
  'media',
];

export interface StorageObjectMetadata {
  fullPath: string;
  name: string;
  folder: StorageFolderName | string;
  bucket?: string;
  url: string;
  downloadToken?: string;
  sizeBytes: number;
  contentType: string;
  md5Hash?: string;
  timeCreated?: string;
  updated?: string;
}

const BUCKET = 'petsnow-aa844.firebasestorage.app';
export const STORAGE_BUCKET = BUCKET;

export function buildStorageMediaUrl(
  objectPath: string,
  bucket = BUCKET,
  downloadToken?: string
): string {
  const clean = objectPath.replace(/^\/+/, '');
  const cleanBucket = (bucket || BUCKET).trim() || BUCKET;
  const base = `https://firebasestorage.googleapis.com/v0/b/${cleanBucket}/o/${encodeURIComponent(
    clean
  )}?alt=media`;
  if (downloadToken && downloadToken.trim()) {
    const firstToken = downloadToken.split(',')[0].trim();
    if (firstToken) {
      return `${base}&token=${encodeURIComponent(firstToken)}`;
    }
  }
  return base;
}

const OPTIMIZER_SUBFOLDERS = new Set([
  'original',
  'thumb',
  'category',
  'card',
  'mobile',
  'homepage',
  'detail',
  'retina',
  '360',
  'variants',
]);

function inferContentTypeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'avif') return 'image/avif';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'pdf') return 'application/pdf';
  return 'application/octet-stream';
}

async function listAllRefsParallel(
  rootPrefix: string,
  maxItems: number,
  maxDepth = 5,
  targetBucket?: ConfiguredStorageBucket
): Promise<Array<ReturnType<typeof storageRef>>> {
  const bucketInstance = targetBucket?.instance || storage;
  const bucketName = targetBucket?.bucket || BUCKET;
  const collected: Array<ReturnType<typeof storageRef>> = [];
  let currentLevel: Array<ReturnType<typeof storageRef>> = [storageRef(bucketInstance, rootPrefix)];

  for (let depth = 0; depth <= maxDepth && currentLevel.length > 0 && collected.length < maxItems; depth++) {
    const nextLevel: Array<ReturnType<typeof storageRef>> = [];
    for (let i = 0; i < currentLevel.length && collected.length < maxItems; i += 25) {
      const batch = currentLevel.slice(i, i + 25);
      const settled = await Promise.allSettled(batch.map((refNode) => listAll(refNode)));
      settled.forEach((r, idx) => {
        if (r.status !== 'fulfilled') {
          const diag = classifyFirebaseStorageError(r.reason);
          if (diag.status === 'permission_denied' || diag.status === 'unauthenticated' || diag.status === 'bucket_error') {
            recordStorageDiagnostic({
              bucket: bucketName,
              path: batch[idx]?.fullPath || rootPrefix || '/',
              operation: 'list',
              status: diag.status,
              code: diag.code,
              message: diag.message,
            });
          }
          return;
        }
        for (const itemRef of r.value.items) {
          if (collected.length >= maxItems) break;
          collected.push(itemRef);
        }
        for (const prefixRef of r.value.prefixes) {
          nextLevel.push(prefixRef);
        }
      });
    }
    currentLevel = nextLevel;
  }

  return collected;
}

/**
 * Lists all objects inside a specific Firebase Storage folder (e.g. products, product-images,
 * images, catalog, media, categories, brands, banners) with byte size, MIME type, MD5 hash,
 * and download token preservation via REST listing + parallel SDK fallback.
 */
export async function listStorageFolderObjects(
  folderPrefix: StorageFolderName | string,
  maxObjects = 4000,
  targetBucket?: ConfiguredStorageBucket
): Promise<StorageObjectMetadata[]> {
  const bucketName = targetBucket?.bucket || BUCKET;
  const cleanFolder = folderPrefix.replace(/^\/+|\/+$/g, '');
  const apiPrefix = cleanFolder ? `${cleanFolder}/` : '';
  const results: StorageObjectMetadata[] = [];
  let pageToken = '';

  try {
    do {
      const url = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o?prefix=${encodeURIComponent(
        apiPrefix
      )}&maxResults=500${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await fetch(url);
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          recordStorageDiagnostic({
            bucket: bucketName,
            path: apiPrefix || '/',
            operation: 'list',
            status: res.status === 401 ? 'unauthenticated' : 'permission_denied',
            code: res.status === 401 ? 'storage/unauthenticated' : 'storage/unauthorized',
            message: `HTTP ${res.status} when listing gs://${bucketName}/${apiPrefix}`,
          });
        }
        break;
      }
      const data = (await res.json()) as {
        items?: Array<{
          name: string;
          size?: string | number;
          contentType?: string;
          md5Hash?: string;
          timeCreated?: string;
          updated?: string;
          downloadTokens?: string;
          metadata?: { firebaseStorageDownloadTokens?: string };
        }>;
        nextPageToken?: string;
      };
      if (Array.isArray(data.items)) {
        for (const it of data.items) {
          if (!it.name || it.name.endsWith('/')) continue;
          const token =
            it.downloadTokens || it.metadata?.firebaseStorageDownloadTokens || undefined;
          results.push({
            fullPath: it.name,
            name: it.name.split('/').pop() || it.name,
            folder: cleanFolder || it.name.split('/')[0] || 'root',
            bucket: bucketName,
            url: buildStorageMediaUrl(it.name, bucketName, token),
            downloadToken: token,
            sizeBytes: Number(it.size || 0) || 0,
            contentType: it.contentType || inferContentTypeFromName(it.name),
            md5Hash: it.md5Hash,
            timeCreated: it.timeCreated,
            updated: it.updated,
          });
        }
      }
      pageToken = data.nextPageToken || '';
    } while (pageToken && results.length < maxObjects);

    if (results.length > 0) {
      return results.slice(0, maxObjects);
    }
  } catch {
    // Fallback to parallel Firebase SDK listAll below
  }

  try {
    const itemRefs = await listAllRefsParallel(cleanFolder, maxObjects, 5, targetBucket);
    for (let i = 0; i < itemRefs.length; i += 30) {
      const chunk = itemRefs.slice(i, i + 30);
      const [metas, urls] = await Promise.all([
        Promise.allSettled(chunk.map((refNode) => getMetadata(refNode))),
        Promise.allSettled(chunk.map((refNode) => getDownloadURL(refNode))),
      ]);
      chunk.forEach((itemRef, idx) => {
        const metaRes = metas[idx];
        const meta = metaRes?.status === 'fulfilled' ? metaRes.value : null;
        const urlRes = urls[idx];
        const resolvedUrl =
          urlRes?.status === 'fulfilled' && urlRes.value
            ? urlRes.value
            : buildStorageMediaUrl(itemRef.fullPath, bucketName);
        if (urlRes?.status === 'rejected') {
          const diag = classifyFirebaseStorageError(urlRes.reason);
          if (diag.status === 'permission_denied' || diag.status === 'unauthenticated') {
            recordStorageDiagnostic({
              bucket: bucketName,
              path: itemRef.fullPath,
              operation: 'getDownloadURL',
              status: diag.status,
              code: diag.code,
              message: diag.message,
            });
          }
        }
        results.push({
          fullPath: itemRef.fullPath,
          name: itemRef.name,
          folder: cleanFolder || itemRef.fullPath.split('/')[0] || 'root',
          bucket: bucketName,
          url: resolvedUrl,
          sizeBytes: meta?.size || 0,
          contentType: meta?.contentType || inferContentTypeFromName(itemRef.name),
          md5Hash: meta?.md5Hash,
          timeCreated: meta?.timeCreated,
          updated: meta?.updated,
        });
      });
    }
  } catch (err) {
    const diag = classifyFirebaseStorageError(err);
    if (diag.status !== 'not_found') {
      recordStorageDiagnostic({
        bucket: bucketName,
        path: cleanFolder || '/',
        operation: 'list',
        status: diag.status,
        code: diag.code,
        message: diag.message,
      });
    }
  }
  return results;
}

/**
 * Safely deletes a confirmed unused/orphan object from Firebase Storage.
 */
export async function deleteStorageFile(objectPath: string): Promise<void> {
  const cleanPath = objectPath.replace(/^\/+/, '');
  await deleteObject(storageRef(storage, cleanPath));
}

function inferProductNameFromStorageFiles(sku: string, fileNames: string[]): string {
  const descriptive = fileNames
    .filter((f) => !/^main\./i.test(f))
    .map((f) =>
      f
        .replace(/^\d+_gallery_\d+_/i, '')
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim()
    )
    .find(
      (cleaned) =>
        cleaned.length >= 3 &&
        !/^(unnamed file|screenshot.*|\d+|42432|324324324)$/i.test(cleaned)
    );

  if (descriptive) {
    return `${descriptive} (${sku})`;
  }
  return `Product ${sku}`;
}

/**
 * Recursively scans a Firebase Storage folder across configured buckets and preserves download tokens.
 */
export async function listProductStorageAssets(
  folderPath = 'products',
  maxItems = 10000,
  targetBucket?: ConfiguredStorageBucket
): Promise<StorageAssetItem[]> {
  const bucketName = targetBucket?.bucket || BUCKET;
  const cleanPrefix = folderPath.replace(/^\/+|\/+$/g, '');
  const apiPrefix = cleanPrefix ? `${cleanPrefix}/` : '';
  const rawItems: StorageAssetItem[] = [];
  let pageToken = '';

  try {
    do {
      const res = await fetch(
        `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o?prefix=${encodeURIComponent(
          apiPrefix
        )}&maxResults=${Math.min(1000, maxItems)}${
          pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
        }`
      );
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          recordStorageDiagnostic({
            bucket: bucketName,
            path: apiPrefix || '/',
            operation: 'list',
            status: res.status === 401 ? 'unauthenticated' : 'permission_denied',
            code: res.status === 401 ? 'storage/unauthenticated' : 'storage/unauthorized',
            message: `HTTP ${res.status} when listing gs://${bucketName}/${apiPrefix}`,
          });
        }
        break;
      }
      const data = (await res.json()) as {
        items?: Array<{
          name: string;
          downloadTokens?: string;
          metadata?: { firebaseStorageDownloadTokens?: string };
        }>;
        nextPageToken?: string;
      };
      if (Array.isArray(data.items)) {
        for (const it of data.items) {
          if (!it.name || it.name.endsWith('/')) continue;
          const token =
            it.downloadTokens || it.metadata?.firebaseStorageDownloadTokens || undefined;
          rawItems.push({
            fullPath: it.name,
            name: it.name.split('/').pop() || it.name,
            url: buildStorageMediaUrl(it.name, bucketName, token),
          });
        }
      }
      pageToken = data.nextPageToken || '';
    } while (pageToken && rawItems.length < maxItems);

    if (rawItems.length > 0) {
      return rawItems.slice(0, maxItems);
    }
  } catch {
    // Fallback to parallel Firebase SDK listAll recursion below
  }

  const itemRefs = await listAllRefsParallel(cleanPrefix, maxItems, 5, targetBucket);
  const resolved: StorageAssetItem[] = [];
  for (let i = 0; i < itemRefs.length; i += 40) {
    const chunk = itemRefs.slice(i, i + 40);
    const urls = await Promise.allSettled(chunk.map((itemRef) => getDownloadURL(itemRef)));
    chunk.forEach((itemRef, idx) => {
      const r = urls[idx];
      const url =
        r?.status === 'fulfilled' && r.value
          ? r.value
          : buildStorageMediaUrl(itemRef.fullPath, bucketName);
      resolved.push({
        fullPath: itemRef.fullPath,
        name: itemRef.name,
        url,
      });
    });
  }
  return resolved;
}

function deriveSkuFromFlatFilename(fileName: string): string {
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/^\d+_(?:gallery|img|photo|main)_\d+_/i, '')
    .replace(/(?:[-_](?:main|primary|front|back|side|detail|thumb|thumbnail|zoom|gallery|\d{1,2}))+$/i, '')
    .trim();
  return base;
}

/**
 * Discovers ALL product image folders & files across Firebase Storage:
 * /products/, /product-images/, /images/, /catalog/, /media/
 * across configured buckets (petsnow-aa844.firebasestorage.app, legacy .appspot.com, and secondary applet bucket).
 */
export async function discoverStorageProductFolders(
  maxObjects = 10000
): Promise<StorageProductFolderGroup[]> {
  const bucketsToScan = STORAGE_BUCKETS;
  const folderTasks: Array<Promise<Array<StorageAssetItem & { rootFolder: string; bucket: string }>>> = [];

  for (const bucketInfo of bucketsToScan) {
    for (const folder of PRODUCT_STORAGE_FOLDERS) {
      folderTasks.push(
        listProductStorageAssets(folder, Math.ceil(maxObjects / 2), bucketInfo)
          .then((items) =>
            items.map((it) => ({ ...it, rootFolder: folder, bucket: bucketInfo.bucket }))
          )
          .catch(() => [])
      );
    }
  }

  const nestedResults = await Promise.all(folderTasks);
  const seenFullKeys = new Set<string>();
  const allAssets: Array<StorageAssetItem & { rootFolder: string; bucket: string }> = [];

  for (const list of nestedResults) {
    for (const item of list) {
      const dedupeKey = `${item.bucket}::${item.fullPath}`;
      if (seenFullKeys.has(dedupeKey)) continue;
      seenFullKeys.add(dedupeKey);
      allAssets.push(item);
    }
  }

  const grouped = new Map<
    string,
    {
      sku: string;
      sourceFolder: string;
      files: Array<{ fileName: string; fullPath: string; url: string }>;
    }
  >();

  for (const obj of allAssets) {
    if (!/\.(png|jpg|jpeg|webp|gif|avif)$/i.test(obj.name)) continue;
    const parts = obj.fullPath.split('/').filter(Boolean);
    if (parts.length < 2) continue;

    let sourceFolder = obj.rootFolder;
    let sku = '';
    let fileName = '';

    if (parts.length === 2) {
      // Flat file inside /products/<sku>.jpg, /images/<sku>_1.jpg, /media/<sku>.webp, etc.
      sourceFolder = parts[0];
      fileName = parts[1];
      sku = deriveSkuFromFlatFilename(parts[1]);
    } else if (parts.length === 3) {
      sourceFolder = parts[0];
      sku = parts[1];
      fileName = parts[2];
    } else if (parts.length >= 4 && OPTIMIZER_SUBFOLDERS.has(parts[2].toLowerCase())) {
      sourceFolder = parts[0];
      sku = parts[1];
      fileName = parts.slice(2).join('/');
    } else {
      sourceFolder = `${parts[0]}/${parts[1]}`;
      sku = parts[2];
      fileName = parts.slice(3).join('/');
    }

    const mapKey = sku.trim();
    if (!mapKey || mapKey.length < 2) continue;
    const normKey = mapKey.toLowerCase();
    if (!grouped.has(normKey)) {
      grouped.set(normKey, { sku: mapKey, sourceFolder, files: [] });
    }
    grouped.get(normKey)!.files.push({
      fileName,
      fullPath: obj.fullPath,
      url: obj.url,
    });
  }

  const results: StorageProductFolderGroup[] = [];
  for (const entry of grouped.values()) {
    const sorted = [...entry.files].sort((a, b) => {
      const pDiff =
        classifyImagePriority(a.fileName) - classifyImagePriority(b.fileName);
      if (pDiff !== 0) return pDiff;
      return a.fileName.localeCompare(b.fileName);
    });
    const urls = Array.from(new Set(sorted.map((f) => f.url)));
    const fileNames = sorted.map((f) => f.fileName);

    results.push({
      sku: entry.sku,
      sourceFolder: entry.sourceFolder,
      suggestedName: inferProductNameFromStorageFiles(entry.sku, fileNames),
      mainImage: urls[0] || '',
      galleryImages: urls,
      allFiles: fileNames,
    });
  }

  return results.sort((a, b) => a.sku.localeCompare(b.sku));
}
