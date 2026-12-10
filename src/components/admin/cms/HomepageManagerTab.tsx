import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  LayoutTemplate,
  Save,
  Video,
} from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import { getHomepageSectionsForLanguage } from '../../../lib/cmsFirestoreService';
import type { SupportedLanguage } from '../../../lib/i18n';
import type { HomepageSectionEntity } from '../../../types/cms';
import type { Brand, Category } from '../../../types/ecommerce';

interface HomepageManagerTabProps {
  activeLang: SupportedLanguage;
  allCategories: Category[];
  allBrands: Brand[];
  onNotice: (msg: string) => void;
}

export function HomepageManagerTab({
  activeLang,
  allCategories,
  allBrands,
  onNotice,
}: HomepageManagerTabProps) {
  const { cmsState, saveHomepageSection, reorderHomepageSections, navigate } = useStore();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<string>('');

  const sections = useMemo(
    () => getHomepageSectionsForLanguage(cmsState, activeLang),
    [cmsState, activeLang]
  );

  const selectedSection = useMemo(
    () => sections.find((s) => s.sectionId === editingId) || sections[0] || null,
    [sections, editingId]
  );

  const langVideos = useMemo(
    () =>
      cmsState.mediaAssets.filter(
        (m) => m.assetType === 'video' && (!m.language || m.language === activeLang)
      ),
    [cmsState.mediaAssets, activeLang]
  );

  const moveSection = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    await reorderHomepageSections(activeLang, copy);
    onNotice(`Updated ${activeLang.toUpperCase()} homepage section order.`);
  };

  const toggleEnabled = async (sec: HomepageSectionEntity) => {
    const res = await saveHomepageSection({
      ...sec,
      enabled: !sec.enabled,
      updatedAt: new Date().toISOString(),
    });
    onNotice(
      `${sec.title} ${!sec.enabled ? 'enabled' : 'hidden'} for /${activeLang}/ (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSection) return;
    const res = await saveHomepageSection({
      ...selectedSection,
      updatedAt: new Date().toISOString(),
    });
    onNotice(
      `Saved "${selectedSection.title}" (${res.persistedToFirestore ? 'Firestore synced' : 'local cache'}).`
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              No-Code Homepage Layout ({activeLang.toUpperCase()} · {sections.length} Sections)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/${activeLang}`)}
            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
          >
            Preview /{activeLang} Storefront
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Drag and drop sections or use arrows to control exact section ordering and visibility for the{' '}
          <strong className="text-slate-800">{activeLang.toUpperCase()}</strong> homepage only.
        </p>

        <div className="space-y-2">
          {sections.map((sec, idx) => (
            <div
              key={sec.sectionId}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null) void moveSection(dragIdx, idx);
                setDragIdx(null);
              }}
              onClick={() => setEditingId(sec.sectionId)}
              className={`border rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                selectedSection?.sectionId === sec.sectionId
                  ? 'border-blue-500 bg-blue-50/70'
                  : sec.enabled
                  ? 'border-slate-200 bg-white hover:bg-slate-50'
                  : 'border-slate-200 bg-slate-50 opacity-65'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-400 shrink-0 cursor-move" />
                <span className="text-xs font-mono-tabular font-bold text-slate-500 w-6">
                  #{idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{sec.title}</div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                    {sec.sectionKey} · {sec.enabled ? 'Visible' : 'Hidden'}
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => void toggleEnabled(sec)}
                  className={`p-1.5 rounded border text-xs ${
                    sec.enabled
                      ? 'bg-teal-50 border-teal-200 text-teal-700'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                  title={sec.enabled ? 'Hide section' : 'Show section'}
                >
                  {sec.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void moveSection(idx, idx - 1)}
                  className="p-1.5 bg-white border border-slate-200 rounded text-slate-600"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void moveSection(idx, idx + 1)}
                  className="p-1.5 bg-white border border-slate-200 rounded text-slate-600"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Editor for Selected Homepage Section */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {selectedSection ? (
          <form onSubmit={saveEdit} className="space-y-3 text-xs">
            <div className="border-b border-slate-100 pb-3">
              <div className="text-[11px] font-mono-tabular uppercase text-blue-700 font-semibold">
                Editing {activeLang.toUpperCase()} Section · {selectedSection.sectionKey}
              </div>
              <h4 className="text-sm font-bold text-slate-900 mt-0.5">{selectedSection.title}</h4>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Section Headline</label>
              <input
                value={selectedSection.title}
                onChange={(e) =>
                  void saveHomepageSection({ ...selectedSection, title: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Subtitle / Copy</label>
              <textarea
                rows={2}
                value={selectedSection.subtitle || ''}
                onChange={(e) =>
                  void saveHomepageSection({ ...selectedSection, subtitle: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CTA Label</label>
                <input
                  value={selectedSection.ctaLabel || ''}
                  onChange={(e) =>
                    void saveHomepageSection({ ...selectedSection, ctaLabel: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CTA Route</label>
                <input
                  value={selectedSection.ctaLink || ''}
                  onChange={(e) =>
                    void saveHomepageSection({ ...selectedSection, ctaLink: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Video className="w-3.5 h-3.5 text-slate-500" />
                <span>Promotional Video URL (Firebase Storage)</span>
              </label>
              <input
                placeholder="https://firebasestorage.googleapis.com/..."
                value={selectedSection.promoVideoUrl || ''}
                onChange={(e) =>
                  void saveHomepageSection({ ...selectedSection, promoVideoUrl: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              {langVideos.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      void saveHomepageSection({
                        ...selectedSection,
                        promoVideoUrl: e.target.value,
                      });
                    }
                  }}
                  className="w-full mt-1.5 px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="">Attach uploaded video from Media Library...</option>
                  {langVideos.map((v) => (
                    <option key={v.assetId} value={v.fileUrl}>
                      {v.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {(selectedSection.sectionKey === 'featured_categories' ||
              selectedSection.sectionKey === 'category_showcases') && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Featured Categories ({selectedSection.featuredCategoryIds?.length || 0} selected)
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1 bg-slate-50">
                  {allCategories.slice(0, 30).map((c) => {
                    const checked = (selectedSection.featuredCategoryIds || []).includes(c.categoryId);
                    return (
                      <label key={c.categoryId} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const cur = selectedSection.featuredCategoryIds || [];
                            const next = checked
                              ? cur.filter((id) => id !== c.categoryId)
                              : [...cur, c.categoryId].slice(0, 20);
                            void saveHomepageSection({
                              ...selectedSection,
                              featuredCategoryIds: next,
                            });
                          }}
                        />
                        <span className="truncate">{c.categoryName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedSection.sectionKey === 'featured_brands' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Featured Brands ({selectedSection.featuredBrandIds?.length || 0} selected)
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1 bg-slate-50">
                  {allBrands.slice(0, 30).map((b) => {
                    const checked = (selectedSection.featuredBrandIds || []).includes(b.brandId);
                    return (
                      <label key={b.brandId} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const cur = selectedSection.featuredBrandIds || [];
                            const next = checked
                              ? cur.filter((id) => id !== b.brandId)
                              : [...cur, b.brandId].slice(0, 20);
                            void saveHomepageSection({
                              ...selectedSection,
                              featuredBrandIds: next,
                            });
                          }}
                        />
                        <span className="truncate">{b.brandName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save {activeLang.toUpperCase()} Homepage Section</span>
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
