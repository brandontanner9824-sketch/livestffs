import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  GripVertical,
  Layers,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import { slugify } from '../../../lib/catalogUtils';
import type { SupportedLanguage } from '../../../lib/i18n';
import type {
  CmsApprovalStatus,
  CmsPageEntity,
  CmsPageKind,
  CmsSchemaType,
  VisualCmsBlock,
  VisualCmsBlockType,
} from '../../../types/cms';
import type { Brand, Category, Product } from '../../../types/ecommerce';

interface VisualPageBuilderTabProps {
  activeLang: SupportedLanguage;
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];
  onNotice: (msg: string) => void;
}

const APPROVAL_STATES: CmsApprovalStatus[] = [
  'draft',
  'pending_review',
  'approved',
  'scheduled',
  'published',
  'archived',
  'rejected',
];

const BLOCK_TYPE_OPTIONS: Array<{ value: VisualCmsBlockType; label: string }> = [
  { value: 'hero_banner', label: 'Hero Banner' },
  { value: 'product_carousel', label: 'Product Carousel' },
  { value: 'category_blocks', label: 'Category Blocks' },
  { value: 'brand_blocks', label: 'Brand Blocks' },
  { value: 'featured_products', label: 'Featured Products Grid' },
  { value: 'rich_text', label: 'Rich Text Section' },
  { value: 'image_gallery', label: 'Image Gallery' },
  { value: 'video_block', label: 'Video Block' },
  { value: 'comparison_table', label: 'Comparison Table' },
  { value: 'faq_accordion', label: 'FAQ Accordion' },
  { value: 'newsletter_block', label: 'Newsletter Signup Block' },
  { value: 'promotion_strip', label: 'Promotion Banner Strip' },
  { value: 'countdown_timer', label: 'Countdown Timer' },
  { value: 'lead_form', label: 'B2B Quote / Lead Form' },
  { value: 'testimonials', label: 'Testimonials & Trust' },
];

export function VisualPageBuilderTab({
  activeLang,
  allProducts,
  allCategories,
  allBrands,
  onNotice,
}: VisualPageBuilderTabProps) {
  const { user, cmsState, saveCmsPage, deleteCmsPage, navigate } = useStore();

  const [collectionKind, setCollectionKind] = useState<'pages' | 'landingPages' | 'brandPages'>('pages');
  const langPages = useMemo(() => {
    const combined = [
      ...cmsState.pages,
      ...cmsState.landingPages,
      ...cmsState.brandPages,
    ];
    return combined
      .filter((p) => p.language === activeLang)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [cmsState.pages, cmsState.landingPages, cmsState.brandPages, activeLang]);

  const [selectedId, setSelectedId] = useState<string>('');
  const selectedPage = useMemo(
    () => langPages.find((p) => p.pageId === selectedId) || langPages[0] || null,
    [langPages, selectedId]
  );

  // Create Page Form
  const [newTitle, setNewTitle] = useState('');
  const [newPageType, setNewPageType] = useState<CmsPageKind>('landing');
  const [newSeasonalTag, setNewSeasonalTag] = useState<NonNullable<CmsPageEntity['seasonalTag']>>('general');
  const [newBrandId, setNewBrandId] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');

  // Add Block Form
  const [blockType, setBlockType] = useState<VisualCmsBlockType>('hero_banner');
  const [blockHeadline, setBlockHeadline] = useState('');
  const [blockBody, setBlockBody] = useState('');
  const [blockCtaLabel, setBlockCtaLabel] = useState('');
  const [blockCtaLink, setBlockCtaLink] = useState(`/${activeLang}/search`);
  const [blockMediaUrl, setBlockMediaUrl] = useState('');
  const [blockGalleryUrls, setBlockGalleryUrls] = useState('');
  const [blockCountdownEnd, setBlockCountdownEnd] = useState('');
  const [blockCols, setBlockCols] = useState<1 | 2 | 3>(1);
  const [blockBg, setBlockBg] = useState<'white' | 'slate' | 'dark' | 'blue'>('white');
  const [blockTargetCat, setBlockTargetCat] = useState('');
  const [blockTargetBrand, setBlockTargetBrand] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const langMedia = useMemo(
    () => cmsState.mediaAssets.filter((m) => !m.language || m.language === activeLang),
    [cmsState.mediaAssets, activeLang]
  );

  const persistPage = async (nextPage: CmsPageEntity, msg?: string) => {
    setSaving(true);
    const res = await saveCmsPage({ ...nextPage, updatedAt: new Date().toISOString() });
    setSaving(false);
    if (msg) {
      onNotice(
        res.persistedToFirestore
          ? `${msg} (Synced to Firestore)`
          : `${msg} (Saved locally; check Firestore auth/rules for remote sync)`
      );
    }
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const slug = slugify(newTitle) || `page-${Date.now()}`;
    const page: CmsPageEntity = {
      pageId: `cms_${activeLang}_${Date.now()}`,
      collectionKind,
      language: activeLang,
      title: newTitle.trim(),
      slug,
      pageType: collectionKind === 'brandPages' ? 'brand' : newPageType,
      brandId: newBrandId || undefined,
      categoryId: newCategoryId || undefined,
      seasonalTag: newSeasonalTag,
      status: 'draft',
      version: 1,
      seoTitle: `${newTitle.trim()}`,
      seoDescription: `${newTitle.trim()} — Official commercial equipment & procurement portal (${activeLang.toUpperCase()}).`,
      canonicalUrl: `https://supplies-for-sales.com/${activeLang}/p/${slug}`,
      ogTitle: newTitle.trim(),
      ogDescription: `${newTitle.trim()}`,
      schemaType: collectionKind === 'brandPages' ? 'CollectionPage' : 'WebPage',
      blocks: [
        {
          blockId: `blk_${Date.now()}`,
          sectionTitle: 'Hero Section',
          columns: 1,
          blockType: 'hero_banner',
          headline: newTitle.trim(),
          body: 'Structured landing experience connected directly to live Firestore inventory.',
          ctaLabel: 'Explore Catalog',
          ctaLink: `/${activeLang}/search`,
          backgroundStyle: 'dark',
        },
      ],
      author: user?.displayName || user?.email || 'Admin',
      updatedAt: new Date().toISOString(),
    };
    await persistPage(page, `Created "${page.title}" in ${activeLang.toUpperCase()} (${collectionKind})`);
    setSelectedId(page.pageId);
    setNewTitle('');
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPage || !blockHeadline.trim()) return;
    const newBlock: VisualCmsBlock = {
      blockId: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      sectionTitle: blockType.replace(/_/g, ' '),
      columns: blockCols,
      blockType,
      headline: blockHeadline.trim(),
      body: blockBody.trim(),
      ctaLabel: blockCtaLabel.trim() || undefined,
      ctaLink: blockCtaLink.trim() || undefined,
      mediaUrl: blockMediaUrl.trim() || undefined,
      galleryUrls: blockGalleryUrls
        ? blockGalleryUrls.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
        : undefined,
      targetCategoryId: blockTargetCat || undefined,
      targetBrandId: blockTargetBrand || undefined,
      countdownEndAt: blockCountdownEnd || undefined,
      comparisonHeaders:
        blockType === 'comparison_table' ? ['Feature', 'Standard Duty', 'Commercial Pro'] : undefined,
      comparisonRows:
        blockType === 'comparison_table'
          ? [
              { label: 'Frame Rating', values: ['Galvanized Steel', 'Heavy Reinforced ISO'] },
              { label: 'Warranty Coverage', values: ['12 Months', '24 Months B2B'] },
            ]
          : undefined,
      faqItems:
        blockType === 'faq_accordion'
          ? [
              {
                question: blockHeadline.trim(),
                answer: blockBody.trim() || 'Includes official manufacturer warranty and VAT invoice.',
              },
            ]
          : undefined,
      backgroundStyle: blockBg,
    };

    const nextPage: CmsPageEntity = {
      ...selectedPage,
      blocks: [...selectedPage.blocks, newBlock],
    };
    await persistPage(nextPage, `Inserted "${blockType.replace(/_/g, ' ')}" block`);
    setBlockHeadline('');
    setBlockBody('');
    setBlockMediaUrl('');
    setBlockGalleryUrls('');
  };

  const reorderBlocks = async (fromIdx: number, toIdx: number) => {
    if (!selectedPage || fromIdx === toIdx) return;
    if (toIdx < 0 || toIdx >= selectedPage.blocks.length) return;
    const nextBlocks = [...selectedPage.blocks];
    const [moved] = nextBlocks.splice(fromIdx, 1);
    nextBlocks.splice(toIdx, 0, moved);
    await persistPage({ ...selectedPage, blocks: nextBlocks }, 'Updated section order');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: Create & List Pages strictly isolated to activeLang */}
      <div className="lg:col-span-4 space-y-4">
        <form onSubmit={handleCreatePage} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">
              New Page ({activeLang.toUpperCase()} Isolated)
            </span>
            <span className="text-[11px] font-mono-tabular text-blue-700 font-semibold">
              /{activeLang}/p/...
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            {(
              [
                ['pages', 'CMS Page'],
                ['landingPages', 'Landing'],
                ['brandPages', 'Brand Hub'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCollectionKind(k)}
                className={`py-1.5 rounded font-semibold border ${
                  collectionKind === k
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <input
            required
            placeholder="Page Title *"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          />

          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={newPageType}
              onChange={(e) => setNewPageType(e.target.value as CmsPageKind)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="landing">Landing Page</option>
              <option value="category">Category Hub</option>
              <option value="brand">Brand Page</option>
              <option value="promotional">Promotional</option>
              <option value="seasonal">Seasonal Sale</option>
              <option value="buying_guide">Buying Guide</option>
              <option value="faq">FAQ Page</option>
              <option value="policy">Policy / Legal</option>
              <option value="support">Support Centre</option>
              <option value="custom">Custom Page</option>
            </select>

            <select
              value={newSeasonalTag}
              onChange={(e) =>
                setNewSeasonalTag(e.target.value as NonNullable<CmsPageEntity['seasonalTag']>)
              }
              className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="general">General Campaign</option>
              <option value="black_friday">Black Friday</option>
              <option value="christmas">Christmas</option>
              <option value="summer">Summer Event</option>
              <option value="winter">Winter Readiness</option>
              <option value="clearance">Clearance Sale</option>
            </select>
          </div>

          {collectionKind === 'brandPages' && (
            <select
              value={newBrandId}
              onChange={(e) => setNewBrandId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Link Partner Brand (Optional)</option>
              {allBrands.slice(0, 60).map((b) => (
                <option key={b.brandId} value={b.brandId}>
                  {b.brandName}
                </option>
              ))}
            </select>
          )}

          <select
            value={newCategoryId}
            onChange={(e) => setNewCategoryId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="">Link Target Category (Optional)</option>
            {allCategories.slice(0, 60).map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.categoryName}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create {activeLang.toUpperCase()} Page</span>
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          <div className="p-3 flex items-center justify-between text-xs font-bold text-slate-900">
            <span>{activeLang.toUpperCase()} Pages ({langPages.length})</span>
            <Layers className="w-3.5 h-3.5 text-slate-500" />
          </div>
          {langPages.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              No custom pages in {activeLang.toUpperCase()} yet. Create one above.
            </div>
          ) : (
            langPages.map((p) => (
              <div
                key={p.pageId}
                onClick={() => setSelectedId(p.pageId)}
                className={`p-3 cursor-pointer space-y-1 transition-colors ${
                  selectedPage?.pageId === p.pageId ? 'bg-blue-50' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 truncate">{p.title}</span>
                  <span className="text-[10px] font-mono-tabular uppercase font-semibold text-blue-700">
                    {p.status} · v{p.version}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                  /{p.language}/p/{p.slug} · {p.collectionKind} · {p.blocks.length} blocks
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Workspace: Page Meta, 7-State Approval Workflow & Drag-and-Drop Block Stack */}
      <div className="lg:col-span-8 space-y-5">
        {selectedPage ? (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{selectedPage.title}</h3>
                <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                  /{selectedPage.language}/p/{selectedPage.slug} · {selectedPage.collectionKind} · v{selectedPage.version}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {APPROVAL_STATES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      persistPage(
                        {
                          ...selectedPage,
                          status: st,
                          version: st === 'published' ? selectedPage.version + 1 : selectedPage.version,
                        },
                        `Moved "${selectedPage.title}" to ${st.toUpperCase()}`
                      )
                    }
                    className={`px-2 py-1 text-[10px] font-semibold rounded border uppercase ${
                      selectedPage.status === st
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st.replace('_', ' ')}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => navigate(`/${selectedPage.language}/p/${selectedPage.slug}`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCmsPage(selectedPage);
                    setSelectedId('');
                    onNotice(`Deleted "${selectedPage.title}".`);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-red-200 text-red-600 text-[11px] font-semibold rounded hover:bg-red-50"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* SEO, OpenGraph, Schema & Scheduling Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                value={selectedPage.seoTitle}
                onChange={(e) =>
                  saveCmsPage({ ...selectedPage, seoTitle: e.target.value })
                }
                placeholder="SEO Meta Title"
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                value={selectedPage.canonicalUrl}
                onChange={(e) =>
                  saveCmsPage({ ...selectedPage, canonicalUrl: e.target.value })
                }
                placeholder="Canonical URL"
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
              <input
                value={selectedPage.seoDescription}
                onChange={(e) =>
                  saveCmsPage({ ...selectedPage, seoDescription: e.target.value })
                }
                placeholder="SEO Meta Description"
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={selectedPage.schemaType}
                onChange={(e) =>
                  saveCmsPage({ ...selectedPage, schemaType: e.target.value as CmsSchemaType })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="WebPage">Schema: WebPage</option>
                <option value="CollectionPage">Schema: CollectionPage</option>
                <option value="Article">Schema: Article</option>
                <option value="FAQPage">Schema: FAQPage</option>
                <option value="Organization">Schema: Organization</option>
              </select>
              <input
                type="datetime-local"
                value={(selectedPage.scheduledAt || '').slice(0, 16)}
                onChange={(e) =>
                  saveCmsPage({ ...selectedPage, scheduledAt: e.target.value })
                }
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>

            {/* Add Visual Block Form */}
            <form onSubmit={handleAddBlock} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-slate-900">
                Add Visual Component (15 Block Types)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <select
                  value={blockType}
                  onChange={(e) => setBlockType(e.target.value as VisualCmsBlockType)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {BLOCK_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  value={blockCols}
                  onChange={(e) => setBlockCols(Number(e.target.value) as 1 | 2 | 3)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value={1}>1 Column Full Width</option>
                  <option value={2}>2 Columns Split</option>
                  <option value={3}>3 Columns Grid</option>
                </select>
                <select
                  value={blockBg}
                  onChange={(e) => setBlockBg(e.target.value as typeof blockBg)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="white">Surface: White</option>
                  <option value="slate">Surface: Light Slate</option>
                  <option value="dark">Surface: Deep Charcoal</option>
                  <option value="blue">Surface: Enterprise Blue</option>
                </select>
              </div>

              <input
                required
                placeholder="Section Headline *"
                value={blockHeadline}
                onChange={(e) => setBlockHeadline(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <textarea
                rows={2}
                placeholder="Body copy, video embed instructions, or FAQ answer..."
                value={blockBody}
                onChange={(e) => setBlockBody(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <input
                  placeholder="CTA Label"
                  value={blockCtaLabel}
                  onChange={(e) => setBlockCtaLabel(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                <input
                  placeholder="CTA Route"
                  value={blockCtaLink}
                  onChange={(e) => setBlockCtaLink(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                <input
                  placeholder="Firebase Storage Media / Video URL"
                  value={blockMediaUrl}
                  onChange={(e) => setBlockMediaUrl(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
                {langMedia.length > 0 ? (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setBlockMediaUrl(e.target.value);
                    }}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Pick from Media Library...</option>
                    {langMedia.map((m) => (
                      <option key={m.assetId} value={m.fileUrl}>
                        [{m.assetType}] {m.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-[11px] text-slate-500 flex items-center px-2">
                    Upload assets in Media Library tab to pick directly
                  </div>
                )}
              </div>

              {(blockType === 'product_carousel' ||
                blockType === 'featured_products' ||
                blockType === 'category_blocks' ||
                blockType === 'brand_blocks') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <select
                    value={blockTargetCat}
                    onChange={(e) => setBlockTargetCat(e.target.value)}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">All Active Categories</option>
                    {allCategories.slice(0, 50).map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={blockTargetBrand}
                    onChange={(e) => setBlockTargetBrand(e.target.value)}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">All Active Brands</option>
                    {allBrands.slice(0, 50).map((b) => (
                      <option key={b.brandId} value={b.brandId}>
                        {b.brandName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {blockType === 'image_gallery' && (
                <textarea
                  rows={2}
                  placeholder="Comma or newline-separated Firebase Storage image URLs"
                  value={blockGalleryUrls}
                  onChange={(e) => setBlockGalleryUrls(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              )}

              {blockType === 'countdown_timer' && (
                <input
                  type="datetime-local"
                  value={blockCountdownEnd}
                  onChange={(e) => setBlockCountdownEnd(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono-tabular"
                />
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  Live products linked: {allProducts.length} · Drag blocks below to reorder
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert Block</span>
                </button>
              </div>
            </form>

            {/* Drag-and-Drop Section Stack */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-slate-900">
                  Visual Section Stack ({selectedPage.blocks.length} Sections · Drag to Reorder)
                </div>
                <button
                  type="button"
                  onClick={() => persistPage(selectedPage, `Saved "${selectedPage.title}"`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Page</span>
                </button>
              </div>
              {selectedPage.blocks.map((blk, idx) => (
                <div
                  key={blk.blockId}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) void reorderBlocks(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  className={`border rounded-xl p-3.5 flex items-start justify-between gap-3 cursor-move ${
                    dragIdx === idx
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <GripVertical className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-mono-tabular font-semibold text-blue-700 uppercase">
                        #{idx + 1} · {blk.blockType.replace(/_/g, ' ')} · {blk.columns} col · {blk.backgroundStyle}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{blk.headline}</div>
                      {blk.body && <p className="text-xs text-slate-600 line-clamp-2">{blk.body}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void reorderBlocks(idx, idx - 1)}
                      className="p-1.5 bg-white border border-slate-200 rounded text-slate-600 hover:text-slate-900"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void reorderBlocks(idx, idx + 1)}
                      className="p-1.5 bg-white border border-slate-200 rounded text-slate-600 hover:text-slate-900"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const copy: VisualCmsBlock = {
                          ...blk,
                          blockId: `blk_${Date.now()}`,
                          headline: `${blk.headline} (Copy)`,
                        };
                        void persistPage(
                          { ...selectedPage, blocks: [...selectedPage.blocks, copy] },
                          'Duplicated block'
                        );
                      }}
                      className="p-1.5 bg-white border border-slate-200 rounded text-slate-600 hover:text-slate-900"
                      title="Duplicate block"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void persistPage(
                          {
                            ...selectedPage,
                            blocks: selectedPage.blocks.filter((b) => b.blockId !== blk.blockId),
                          },
                          'Removed block'
                        )
                      }
                      className="p-1.5 bg-white border border-slate-200 rounded text-red-600"
                      title="Delete block"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            Create or select a {activeLang.toUpperCase()} CMS page on the left to start building with drag-and-drop components.
          </div>
        )}
      </div>
    </div>
  );
}
