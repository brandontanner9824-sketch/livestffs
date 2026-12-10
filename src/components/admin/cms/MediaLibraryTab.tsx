import React, { useMemo, useState } from 'react';
import { Copy, FileText, Film, FolderOpen, Trash2, Upload } from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import { uploadToStorage, type StorageFolder } from '../../../firebase';
import type { SupportedLanguage } from '../../../lib/i18n';
import type { MediaAssetEntity, MediaAssetType } from '../../../types/cms';

interface MediaLibraryTabProps {
  activeLang: SupportedLanguage;
  onNotice: (msg: string) => void;
}

const FOLDER_BY_TYPE: Record<MediaAssetType, MediaAssetEntity['folder']> = {
  image: 'media',
  video: 'videos',
  pdf: 'pdfs',
  brochure: 'brochures',
  guide: 'guides',
  banner: 'banners',
  document: 'documents',
};

export function MediaLibraryTab({ activeLang, onNotice }: MediaLibraryTabProps) {
  const { cmsState, saveMediaAsset, deleteMediaAsset, user } = useStore();
  const [assetType, setAssetType] = useState<MediaAssetType>('image');
  const [title, setTitle] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [uploading, setUploading] = useState(false);

  const visibleAssets = useMemo(() => {
    return cmsState.mediaAssets.filter((m) => {
      const typeOk = filterType === 'all' || m.assetType === filterType;
      return typeOk && (!m.language || m.language === activeLang);
    });
  }, [cmsState.mediaAssets, filterType, activeLang]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    const targetFolder = FOLDER_BY_TYPE[assetType];
    try {
      const url = await uploadToStorage(targetFolder as StorageFolder, file, activeLang);
      const asset: MediaAssetEntity = {
        assetId: `ast_${activeLang}_${Date.now()}`,
        title: title.trim() || file.name,
        assetType,
        folder: targetFolder,
        fileUrl: url,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        language: activeLang,
        uploadedBy: user?.email || 'admin',
        createdAt: new Date().toISOString(),
      };
      const res = await saveMediaAsset(asset);
      setTitle('');
      onNotice(
        `Uploaded "${asset.title}" to Firebase Storage/${targetFolder} (${
          res.persistedToFirestore ? 'indexed in Firestore' : 'saved locally'
        }).`
      );
    } catch (err) {
      onNotice(`Firebase Storage upload failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <FolderOpen className="w-4 h-4 text-blue-600" />
          <span>Firebase Storage Media Library ({activeLang.toUpperCase()})</span>
        </div>
        <p className="text-slate-600">
          Upload product media, hero banners, promo videos, PDF datasheets, brochures, and buying guide illustrations directly to Firebase Storage.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            placeholder="Asset Title (optional, defaults to filename)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
          />
          <select
            value={assetType}
            onChange={(e) => setAssetType(e.target.value as MediaAssetType)}
            className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
          >
            <option value="image">Image (/media)</option>
            <option value="banner">Campaign Banner (/banners)</option>
            <option value="video">Video (/videos)</option>
            <option value="pdf">Technical PDF (/pdfs)</option>
            <option value="brochure">Sales Brochure (/brochures)</option>
            <option value="guide">Buying Guide Media (/guides)</option>
            <option value="document">Document (/documents)</option>
          </select>
          <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading to Firebase...' : 'Select & Upload File'}</span>
            <input
              type="file"
              accept="image/*,video/*,application/pdf,.doc,.docx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
              }}
            />
          </label>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Indexed Media Assets ({visibleAssets.length})
          </h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'image', 'banner', 'video', 'pdf', 'brochure', 'guide', 'document'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterType(f)}
                className={`px-2.5 py-1 rounded-lg uppercase font-semibold ${
                  filterType === f
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {visibleAssets.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No custom CMS media uploaded for {activeLang.toUpperCase()} yet. Uploaded files appear here with instant copy-URL links for Page Builder, Banners, and Buying Guides.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleAssets.map((m) => (
              <div
                key={m.assetId}
                className="border border-slate-200 rounded-xl p-3 flex flex-col justify-between gap-3 text-xs"
              >
                <div className="space-y-2">
                  <div className="h-32 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center border border-slate-200">
                    {m.assetType === 'image' || m.assetType === 'banner' || m.mimeType.startsWith('image/') ? (
                      <img src={m.fileUrl} alt={m.title} className="w-full h-full object-cover" />
                    ) : m.assetType === 'video' || m.mimeType.startsWith('video/') ? (
                      <Film className="w-8 h-8 text-blue-600" />
                    ) : (
                      <FileText className="w-8 h-8 text-slate-600" />
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 truncate">{m.title}</div>
                    <div className="text-[11px] font-mono-tabular text-slate-500">
                      {m.assetType} · {(m.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(m.fileUrl);
                      onNotice(`Copied Firebase Storage URL for "${m.title}".`);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold text-slate-800"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy URL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteMediaAsset(m.assetId)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
