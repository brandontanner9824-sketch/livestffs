import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  HelpCircle,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import { slugify } from '../../../lib/catalogUtils';
import type { SupportedLanguage } from '../../../lib/i18n';
import type {
  BuyingGuideSubsection,
  CmsApprovalStatus,
  EditorialContentEntity,
  EditorialFormat,
  EditorialKind,
  FaqEntryEntity,
  FaqScope,
} from '../../../types/cms';
import type { Brand, Category, Product } from '../../../types/ecommerce';

interface EditorialGuidesFaqTabProps {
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

const GUIDE_SUBSECTION_TYPES: Array<{
  value: BuyingGuideSubsection['subType'];
  label: string;
}> = [
  { value: 'how_to_choose', label: 'How To Choose' },
  { value: 'comparison', label: 'Product Comparisons' },
  { value: 'features_explained', label: 'Features Explained' },
  { value: 'buying_advice', label: 'Buying Advice' },
  { value: 'maintenance_advice', label: 'Maintenance Advice' },
  { value: 'accessories_selection', label: 'Accessories Selection' },
];

export function EditorialGuidesFaqTab({
  activeLang,
  allProducts,
  allCategories,
  allBrands,
  onNotice,
}: EditorialGuidesFaqTabProps) {
  const {
    user,
    cmsState,
    saveEditorialItem,
    deleteEditorialItem,
    saveFaqEntry,
    deleteFaqEntry,
    navigate,
  } = useStore();

  const [mode, setMode] = useState<'editorial' | 'faq'>('editorial');

  // Editorial list strictly isolated to activeLang
  const langEditorial = useMemo(() => {
    return [...cmsState.guides, ...cmsState.articles, ...cmsState.blogs]
      .filter((item) => item.language === activeLang)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [cmsState.guides, cmsState.articles, cmsState.blogs, activeLang]);

  const [selectedContentId, setSelectedContentId] = useState<string>('');
  const selectedEditorial = useMemo(
    () =>
      langEditorial.find((e) => e.contentId === selectedContentId) ||
      langEditorial[0] ||
      null,
    [langEditorial, selectedContentId]
  );

  // Create Editorial Form
  const [edKind, setEdKind] = useState<EditorialKind>('guide');
  const [edFormat, setEdFormat] = useState<EditorialFormat>('buying_guide');
  const [edTitle, setEdTitle] = useState('');
  const [edExcerpt, setEdExcerpt] = useState('');
  const [edBody, setEdBody] = useState('');
  const [edCategoryId, setEdCategoryId] = useState('');
  const [edBrandId, setEdBrandId] = useState('');
  const [edImage, setEdImage] = useState('');

  // Add Guide Subsection Form
  const [subType, setSubType] = useState<BuyingGuideSubsection['subType']>('how_to_choose');
  const [subHeading, setSubHeading] = useState('');
  const [subBody, setSubBody] = useState('');

  // FAQ Form & List isolated to activeLang
  const [faqScope, setFaqScope] = useState<FaqScope>('shipping');
  const [faqTargetId, setFaqTargetId] = useState('');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');

  const langFaqs = useMemo(
    () =>
      cmsState.faqs
        .filter((f) => f.language === activeLang)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [cmsState.faqs, activeLang]
  );

  const langImages = useMemo(
    () =>
      cmsState.mediaAssets.filter(
        (m) =>
          (m.assetType === 'image' || m.assetType === 'banner' || m.assetType === 'guide') &&
          (!m.language || m.language === activeLang)
      ),
    [cmsState.mediaAssets, activeLang]
  );

  const handleCreateEditorial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edTitle.trim() || !edBody.trim()) return;
    const slug = slugify(edTitle) || `${edKind}-${Date.now()}`;
    const now = new Date().toISOString();
    const item: EditorialContentEntity = {
      contentId: `${edKind}_${activeLang}_${Date.now()}`,
      kind: edKind,
      format: edFormat,
      language: activeLang,
      title: edTitle.trim(),
      slug,
      excerpt: edExcerpt.trim() || edBody.trim().slice(0, 180),
      content: edBody.trim(),
      featuredImage: edImage.trim() || undefined,
      categoryId: edCategoryId || undefined,
      brandId: edBrandId || undefined,
      linkedProductIds: [],
      guideSections:
        edKind === 'guide'
          ? [
              {
                subType: 'how_to_choose',
                heading: 'How to Choose',
                body: edBody.trim().slice(0, 400),
              },
            ]
          : [],
      readTimeMinutes: Math.max(2, Math.ceil(edBody.trim().split(/\s+/).length / 180)),
      seoTitle: `${edTitle.trim()}`,
      seoDescription: (edExcerpt.trim() || edBody.trim()).slice(0, 155),
      canonicalUrl: `https://supplies-for-sales.com/${activeLang}/${edKind}/${slug}`,
      schemaType: 'Article',
      status: 'draft',
      author: user?.displayName || user?.email || 'Editorial Team',
      publishedDate: now,
      updatedAt: now,
    };
    const res = await saveEditorialItem(item);
    setSelectedContentId(item.contentId);
    setEdTitle('');
    setEdExcerpt('');
    setEdBody('');
    onNotice(
      `Created ${edKind} "${item.title}" in ${activeLang.toUpperCase()} (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  const handleAddGuideSubsection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEditorial || !subHeading.trim() || !subBody.trim()) return;
    const next: EditorialContentEntity = {
      ...selectedEditorial,
      guideSections: [
        ...selectedEditorial.guideSections,
        { subType, heading: subHeading.trim(), body: subBody.trim() },
      ],
      updatedAt: new Date().toISOString(),
    };
    await saveEditorialItem(next);
    setSubHeading('');
    setSubBody('');
    onNotice(`Added "${subHeading.trim()}" subsection.`);
  };

  const handleCreateFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!faqQuestion.trim() || !faqAnswer.trim()) return;
    const entry: FaqEntryEntity = {
      faqId: `faq_${activeLang}_${Date.now()}`,
      language: activeLang,
      scope: faqScope,
      targetId: faqTargetId || undefined,
      question: faqQuestion.trim(),
      answer: faqAnswer.trim(),
      sortOrder: langFaqs.length + 1,
      status: 'published',
      updatedAt: new Date().toISOString(),
    };
    const res = await saveFaqEntry(entry);
    setFaqQuestion('');
    setFaqAnswer('');
    onNotice(
      `Published FAQ (${faqScope}) in ${activeLang.toUpperCase()} (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode('editorial')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ${
            mode === 'editorial'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Articles, Blogs & Buying Guides ({langEditorial.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('faq')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ${
            mode === 'faq'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Dynamic Contextual FAQs ({langFaqs.length})</span>
        </button>
      </div>

      {mode === 'editorial' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Create & List */}
          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleCreateEditorial}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs"
            >
              <div className="font-bold text-slate-900">
                Publish Content ({activeLang.toUpperCase()} Isolated)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={edKind}
                  onChange={(e) => setEdKind(e.target.value as EditorialKind)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="guide">Buying Guide</option>
                  <option value="article">Technical Article</option>
                  <option value="blog">Blog Post</option>
                </select>
                <select
                  value={edFormat}
                  onChange={(e) => setEdFormat(e.target.value as EditorialFormat)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="buying_guide">Buying Guide</option>
                  <option value="industry_news">Industry News</option>
                  <option value="product_review">Product Review</option>
                  <option value="comparison">Comparison</option>
                  <option value="how_to">How-To Guide</option>
                  <option value="product_update">Product Update</option>
                  <option value="seasonal_guide">Seasonal Guide</option>
                  <option value="business_content">Business Content</option>
                </select>
              </div>
              <input
                required
                placeholder="Headline *"
                value={edTitle}
                onChange={(e) => setEdTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="Summary / Excerpt"
                value={edExcerpt}
                onChange={(e) => setEdExcerpt(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <textarea
                required
                rows={4}
                placeholder="Main editorial copy *"
                value={edBody}
                onChange={(e) => setEdBody(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={edCategoryId}
                  onChange={(e) => setEdCategoryId(e.target.value)}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Category (Optional)</option>
                  {allCategories.slice(0, 50).map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      {c.categoryName}
                    </option>
                  ))}
                </select>
                <select
                  value={edBrandId}
                  onChange={(e) => setEdBrandId(e.target.value)}
                  className="px-2 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Brand (Optional)</option>
                  {allBrands.slice(0, 50).map((b) => (
                    <option key={b.brandId} value={b.brandId}>
                      {b.brandName}
                    </option>
                  ))}
                </select>
              </div>
              <input
                placeholder="Featured Image URL (Firebase Storage)"
                value={edImage}
                onChange={(e) => setEdImage(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              {langImages.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setEdImage(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Pick image from Media Library...</option>
                  {langImages.map((m) => (
                    <option key={m.assetId} value={m.fileUrl}>
                      {m.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="submit"
                className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create {activeLang.toUpperCase()} Draft</span>
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {langEditorial.map((item) => (
                <div
                  key={item.contentId}
                  onClick={() => setSelectedContentId(item.contentId)}
                  className={`p-3 cursor-pointer space-y-1 ${
                    selectedEditorial?.contentId === item.contentId
                      ? 'bg-blue-50'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 truncate">{item.title}</span>
                    <span className="text-[10px] font-mono-tabular uppercase font-semibold text-blue-700 shrink-0">
                      {item.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    {item.kind} · {item.format} · {item.guideSections.length} subsections
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Editorial Workflow, Guide Subsections & Linked Products */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {selectedEditorial ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{selectedEditorial.title}</h3>
                    <div className="text-xs font-mono-tabular text-slate-500">
                      /{selectedEditorial.language}/{selectedEditorial.kind}/{selectedEditorial.slug} · {selectedEditorial.readTimeMinutes} min read
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {APPROVAL_STATES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={async () => {
                          await saveEditorialItem({
                            ...selectedEditorial,
                            status: st,
                            updatedAt: new Date().toISOString(),
                          });
                          onNotice(`Updated "${selectedEditorial.title}" to ${st.toUpperCase()}.`);
                        }}
                        className={`px-2 py-1 text-[10px] font-semibold rounded border uppercase ${
                          selectedEditorial.status === st
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/${selectedEditorial.language}/${selectedEditorial.kind}/${selectedEditorial.slug}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Read</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteEditorialItem(selectedEditorial);
                        setSelectedContentId('');
                        onNotice(`Deleted "${selectedEditorial.title}".`);
                      }}
                      className="p-1.5 border border-red-200 text-red-600 rounded"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Buying Guide Subsections */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-900">
                    Structured Guide Subsections ({selectedEditorial.guideSections.length})
                  </div>
                  <form
                    onSubmit={handleAddGuideSubsection}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={subType}
                        onChange={(e) =>
                          setSubType(e.target.value as BuyingGuideSubsection['subType'])
                        }
                        className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {GUIDE_SUBSECTION_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        placeholder="Subsection Heading *"
                        value={subHeading}
                        onChange={(e) => setSubHeading(e.target.value)}
                        className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <textarea
                      required
                      rows={2}
                      placeholder="Technical advice / comparison details *"
                      value={subBody}
                      onChange={(e) => setSubBody(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-slate-900 text-white font-semibold rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Subsection</span>
                    </button>
                  </form>

                  <div className="space-y-2">
                    {selectedEditorial.guideSections.map((gs, idx) => (
                      <div
                        key={`${gs.subType}_${idx}`}
                        className="p-3 border border-slate-200 rounded-xl bg-slate-50 flex items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="text-[10px] font-mono-tabular uppercase text-blue-700 font-semibold">
                            {gs.subType.replace(/_/g, ' ')}
                          </div>
                          <div className="font-bold text-slate-900">{gs.heading}</div>
                          <p className="text-slate-600 mt-0.5">{gs.body}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void saveEditorialItem({
                              ...selectedEditorial,
                              guideSections: selectedEditorial.guideSections.filter(
                                (_, i) => i !== idx
                              ),
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="p-1 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Linked Live Firestore Catalog Products */}
                <div className="space-y-2 text-xs">
                  <div className="font-bold text-slate-900">
                    Link Live Catalog Products ({selectedEditorial.linkedProductIds.length} linked)
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50">
                    {allProducts.slice(0, 40).map((prod) => {
                      const linked = selectedEditorial.linkedProductIds.includes(prod.productId);
                      return (
                        <label key={prod.productId} className="flex items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            checked={linked}
                            onChange={() => {
                              const nextIds = linked
                                ? selectedEditorial.linkedProductIds.filter(
                                    (id) => id !== prod.productId
                                  )
                                : [...selectedEditorial.linkedProductIds, prod.productId].slice(
                                    0,
                                    20
                                  );
                              void saveEditorialItem({
                                ...selectedEditorial,
                                linkedProductIds: nextIds,
                                updatedAt: new Date().toISOString(),
                              });
                            }}
                          />
                          <span className="truncate">{prod.productName}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveEditorialItem({
                        ...selectedEditorial,
                        updatedAt: new Date().toISOString(),
                      });
                      onNotice(`Saved "${selectedEditorial.title}".`);
                    }}
                    className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Editorial Record</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 py-8 text-center">
                No editorial entries in {activeLang.toUpperCase()} yet.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* DYNAMIC CONTEXTUAL FAQ MANAGER */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateFaq}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Add Contextual FAQ ({activeLang.toUpperCase()})
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={faqScope}
                onChange={(e) => {
                  setFaqScope(e.target.value as FaqScope);
                  setFaqTargetId('');
                }}
                className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="shipping">Shipping FAQ</option>
                <option value="warranty">Warranty FAQ</option>
                <option value="returns">Returns FAQ</option>
                <option value="category">Category FAQ</option>
                <option value="brand">Brand FAQ</option>
                <option value="product">Product-Specific FAQ</option>
                <option value="general">General / Account FAQ</option>
              </select>

              {faqScope === 'category' ? (
                <select
                  value={faqTargetId}
                  onChange={(e) => setFaqTargetId(e.target.value)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">All Categories</option>
                  {allCategories.slice(0, 60).map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      {c.categoryName}
                    </option>
                  ))}
                </select>
              ) : faqScope === 'brand' ? (
                <select
                  value={faqTargetId}
                  onChange={(e) => setFaqTargetId(e.target.value)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">All Brands</option>
                  {allBrands.slice(0, 60).map((b) => (
                    <option key={b.brandId} value={b.brandId}>
                      {b.brandName}
                    </option>
                  ))}
                </select>
              ) : faqScope === 'product' ? (
                <select
                  value={faqTargetId}
                  onChange={(e) => setFaqTargetId(e.target.value)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Product...</option>
                  {allProducts.slice(0, 60).map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.productName}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-400">
                  Global {faqScope} scope
                </div>
              )}
            </div>

            <input
              required
              placeholder="Customer Question *"
              value={faqQuestion}
              onChange={(e) => setFaqQuestion(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <textarea
              required
              rows={4}
              placeholder="Detailed Verified Answer *"
              value={faqAnswer}
              onChange={(e) => setFaqAnswer(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Publish {activeLang.toUpperCase()} FAQ</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {activeLang.toUpperCase()} Published FAQs ({langFaqs.length})
              </h3>
              <button
                type="button"
                onClick={() => navigate(`/${activeLang}/faq`)}
                className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
              >
                <span>Open Public FAQ Hub</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {langFaqs.map((faq) => (
                <div key={faq.faqId} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono-tabular uppercase font-semibold text-blue-700">
                      {faq.scope} {faq.targetId ? `· ${faq.targetId}` : ''} · {faq.status}
                    </div>
                    <div className="font-bold text-slate-900">{faq.question}</div>
                    <p className="text-slate-600 leading-relaxed">{faq.answer}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteFaqEntry(faq.faqId);
                      onNotice('Deleted FAQ item.');
                    }}
                    className="p-1.5 border border-slate-200 rounded text-red-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
