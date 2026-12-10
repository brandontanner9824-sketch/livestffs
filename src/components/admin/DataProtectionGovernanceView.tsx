import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  History,
  Link2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { buildManagedProductDescription } from '../../lib/productDescriptionEngine';
import {
  buildCategorySafetyProposal,
  executeApprovedDatabaseChange,
  loadDatabaseChangeLedger,
  loadGovernedProposals,
  loadStagedDescriptions,
  loadUrlRedirects,
  PRODUCTION_DATA_PROTECTION_RULES,
  registerUrlRedirect,
  rejectGovernedProposal,
  rollbackDatabaseChange,
  stageNonDestructiveDescription,
  upsertGovernedProposal,
  type DatabaseChangeLedgerEntry,
  type GovernedChangeProposal,
} from '../../lib/productionDataProtection';
import type { Category, Product } from '../../types/ecommerce';

interface DataProtectionGovernanceViewProps {
  isAdmin: boolean;
  allProducts: Product[];
  allCategories: Category[];
  onNotice: (msg: string) => void;
  onRefreshTrigger: () => void;
}

export function DataProtectionGovernanceView({
  isAdmin,
  allProducts,
  allCategories,
  onNotice,
  onRefreshTrigger,
}: DataProtectionGovernanceViewProps) {
  const { user, activeDb, activeProductsCollection } = useStore();
  const [rev, setRev] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [redirectFrom, setRedirectFrom] = useState('');
  const [redirectTo, setRedirectTo] = useState('');
  const [activePanel, setActivePanel] = useState<
    'approval_queue' | 'change_ledger' | 'description_stager' | 'url_redirects'
  >('approval_queue');

  const proposals = useMemo(() => {
    void rev;
    return loadGovernedProposals();
  }, [rev]);

  const ledger = useMemo(() => {
    void rev;
    return loadDatabaseChangeLedger();
  }, [rev]);

  const stagedDescriptions = useMemo(() => {
    void rev;
    return loadStagedDescriptions();
  }, [rev]);

  const urlRedirects = useMemo(() => {
    void rev;
    return loadUrlRedirects();
  }, [rev]);

  const pendingProposals = useMemo(
    () => proposals.filter((p) => p.status === 'pending_approval'),
    [proposals]
  );

  const reversibleEntries = useMemo(
    () => ledger.filter((l) => l.reversible && l.action === 'approved_executed'),
    [ledger]
  );

  const bump = () => {
    setRev((n) => n + 1);
    onRefreshTrigger();
  };

  const handleStageDescriptionForProduct = (productId: string) => {
    const product = allProducts.find((p) => p.productId === productId);
    if (!product) return;
    const managed = buildManagedProductDescription({ product });
    const enhancedShort =
      managed.buyingSummary.productSummary || product.shortDescription || product.productName;
    const enhancedLong = managed.longSections
      .map((s) => `${s.title}\n${s.paragraphs.join('\n')}${s.bullets.length ? `\n- ${s.bullets.join('\n- ')}` : ''}`)
      .join('\n\n')
      .slice(0, 18000);

    stageNonDestructiveDescription({
      product,
      enhancedShortDescription: enhancedShort,
      enhancedLongDescription: enhancedLong,
      aiProcess: 'Non-Destructive Description Restructuring Engine',
    });
    bump();
    onNotice(
      `Staged non-destructive description upgrade for ${product.sku}. Original descriptions preserved untouched until Admin approves.`
    );
  };

  const handleQueueCategorySafetyAudit = () => {
    const fallbackCategory = allCategories.find((c) => c.status === 'active');
    if (!fallbackCategory) {
      onNotice('No active categories available in Firestore for category safety recommendations.');
      return;
    }
    const candidates = allProducts
      .filter((p) => !p.categoryId || p.categoryId === 'uncategorized' || !allCategories.some((c) => c.categoryId === p.categoryId))
      .slice(0, 10);

    if (candidates.length === 0) {
      onNotice('All live products have valid category references. Zero uncategorized reclassifications needed.');
      return;
    }

    for (const prod of candidates) {
      const text = `${prod.productName} ${prod.shortDescription || ''}`.toLowerCase();
      const matched =
        allCategories.find(
          (c) =>
            c.status === 'active' &&
            c.categoryName
              .toLowerCase()
              .split(/\s+/)
              .some((w) => w.length >= 4 && text.includes(w))
        ) || fallbackCategory;
      upsertGovernedProposal(
        buildCategorySafetyProposal({
          product: prod,
          suggestedCategory: matched,
          rationale: `Detected missing/unmapped categoryId ("${prod.categoryId || 'empty'}"). Queued non-destructive reclassification to "${matched.categoryName}" for Admin approval.`,
        })
      );
    }
    bump();
    onNotice(
      `Queued ${candidates.length} Category Safety review proposal(s) with full Migration & Rollback Plans. Zero products were moved automatically.`
    );
  };

  const handleApproveProposal = async (proposal: GovernedChangeProposal) => {
    if (!isAdmin || !user) {
      onNotice('Verified Administrator sign-in is required to approve and execute database changes.');
      return;
    }
    setBusyId(proposal.proposalId);
    try {
      const entry = await executeApprovedDatabaseChange({
        activeDb,
        productsCollection: activeProductsCollection,
        proposal,
        actorUid: user.uid,
        actorEmail: user.email || 'admin@supplies-for-sales.com',
      });
      bump();
      onNotice(
        `Approved & executed "${proposal.title}" safely (Change ID ${entry.ledgerId}). Full Before/After snapshot stored for 1-click Rollback.`
      );
    } catch (err) {
      onNotice(
        err instanceof Error ? `Blocked / Failed: ${err.message}` : 'Failed executing governed database change.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectProposal = (proposal: GovernedChangeProposal) => {
    if (!isAdmin || !user) {
      onNotice('Administrator sign-in required.');
      return;
    }
    rejectGovernedProposal({
      proposal,
      actorUid: user.uid,
      actorEmail: user.email || 'admin@supplies-for-sales.com',
      reason: 'Rejected in AI Revenue Command Centre Governance Queue',
    });
    bump();
    onNotice(`Rejected "${proposal.title}". Existing production data was not modified.`);
  };

  const handleRollbackEntry = async (entry: DatabaseChangeLedgerEntry) => {
    if (!isAdmin || !user) {
      onNotice('Verified Administrator sign-in is required to execute Rollback.');
      return;
    }
    setBusyId(entry.ledgerId);
    try {
      await rollbackDatabaseChange({
        activeDb,
        productsCollection: activeProductsCollection,
        entry,
        actorUid: user.uid,
        actorEmail: user.email || 'admin@supplies-for-sales.com',
      });
      bump();
      onNotice(
        `Rolled back change ${entry.ledgerId} on ${entry.targetCollection}/${entry.targetId}. Exact Before State restored to Firestore.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? `Rollback failed: ${err.message}` : 'Rollback failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddManualRedirect = () => {
    if (!redirectFrom.trim() || !redirectTo.trim()) return;
    registerUrlRedirect({
      fromPath: redirectFrom.trim().startsWith('/') ? redirectFrom.trim() : `/${redirectFrom.trim()}`,
      toPath: redirectTo.trim().startsWith('/') ? redirectTo.trim() : `/${redirectTo.trim()}`,
      entityType: 'product',
      entityId: 'manual_url_rule',
      language: 'en',
      createdBy: user?.email || 'admin',
    });
    setRedirectFrom('');
    setRedirectTo('');
    bump();
    onNotice('Registered permanent URL preservation redirect rule. Existing visitors & SEO equity preserved.');
  };

  return (
    <div className="space-y-6">
      {/* Production Safety Constitution Banner */}
      <div className="bg-emerald-950 text-white rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Production Data Protection · Non-Destructive Governance Active</span>
            </div>
            <h3 className="text-base font-bold">
              Extend, Never Replace · Zero Silent Overwrites · 100% Reversible Rollback Ledger
            </h3>
            <p className="text-xs text-emerald-100/85 max-w-3xl">
              Existing Firestore products, descriptions, images, categories, brands, languages, SEO metadata, customers, and orders are treated as authoritative production assets. Every high-impact AI proposal generates a Migration Plan, Rollback Plan, and Before/After State snapshot prior to Admin approval.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleQueueCategorySafetyAudit}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/15"
            >
              Scan Category Safety Queue
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PRODUCTION_DATA_PROTECTION_RULES.map((rule) => (
            <div
              key={rule.id}
              className="bg-white/10 border border-white/15 rounded-xl p-3 space-y-1"
            >
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>{rule.title}</span>
              </div>
              <p className="text-[11px] text-emerald-100/80 leading-relaxed">{rule.summary}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['approval_queue', `Admin Approval Queue (${pendingProposals.length} Pending)`, ShieldCheck],
            ['change_ledger', `Change Ledger & Rollback (${reversibleEntries.length} Reversible)`, History],
            ['description_stager', `Non-Destructive Descriptions (${stagedDescriptions.length})`, FileText],
            ['url_redirects', `URL Preservation Redirects (${urlRedirects.length})`, Link2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActivePanel(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activePanel === id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* PANEL 1: HIGH-IMPACT ADMIN APPROVAL WORKFLOW */}
      {activePanel === 'approval_queue' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              High-Impact Database Approval Queue (Category · SEO · Descriptions · Margin · Relationships · URLs)
            </h4>
            <p className="text-xs text-slate-500">
              Review the exact Before State, After State, Migration Plan, and Rollback Plan before approving any production write.
            </p>
          </div>

          {proposals.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500 space-y-2">
              <div>No pending high-impact change proposals queued yet.</div>
              <div>
                Stage a non-destructive description upgrade, queue a margin or abandoned-cart voucher, or run the Category Safety Scan to generate governed proposals.
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {proposals.slice(0, 40).map((prop) => {
                const isPending = prop.status === 'pending_approval';
                return (
                  <div
                    key={prop.proposalId}
                    className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                          <span className="text-blue-700">{prop.changeCategory.replace(/_/g, ' ')}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{prop.aiProcess}</span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={
                              prop.status === 'approved_executed'
                                ? 'text-emerald-700'
                                : prop.status === 'rejected'
                                ? 'text-red-700'
                                : prop.status === 'rolled_back'
                                ? 'text-amber-700'
                                : 'text-blue-700'
                            }
                          >
                            {prop.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-slate-900">{prop.title}</h5>
                        <p className="text-xs text-slate-600">{prop.summary}</p>
                      </div>

                      {isPending && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === prop.proposalId}
                            onClick={() => handleRejectProposal(prop)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 text-xs font-semibold rounded-lg"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === prop.proposalId}
                            onClick={() => void handleApproveProposal(prop)}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {busyId === prop.proposalId ? 'Executing...' : 'Approve & Execute Safely'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Before vs After Diff */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                        <div className="font-bold text-slate-700">Before State (Preserved Snapshot)</div>
                        <pre className="text-[10px] text-slate-600 whitespace-pre-wrap break-words font-mono-tabular max-h-32 overflow-y-auto">
                          {JSON.stringify(prop.beforeState, null, 2)}
                        </pre>
                      </div>
                      <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-1">
                        <div className="font-bold text-emerald-800">After State (Additive Merge Only)</div>
                        <pre className="text-[10px] text-emerald-900 whitespace-pre-wrap break-words font-mono-tabular max-h-32 overflow-y-auto">
                          {JSON.stringify(prop.afterState, null, 2)}
                        </pre>
                      </div>
                    </div>

                    {/* Migration Plan & Rollback Plan */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                        <div className="font-bold text-slate-800">Migration Plan</div>
                        <ul className="space-y-1 text-slate-600">
                          {prop.migrationPlan.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                        <div className="font-bold text-slate-800">Rollback Plan</div>
                        <ul className="space-y-1 text-slate-600">
                          {prop.rollbackPlan.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PANEL 2: DATABASE CHANGE LEDGER & 1-CLICK ROLLBACK */}
      {activePanel === 'change_ledger' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Immutable Database Change Ledger &amp; 1-Click Rollback Engine
            </h4>
            <p className="text-xs text-slate-500">
              Every executed modification tracks Before State, After State, Timestamp, Admin User, and AI Process — and can be rolled back immediately to restore descriptions, classifications, SEO fields, categories, or relationships.
            </p>
          </div>

          {ledger.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
              No database modifications recorded yet. All production collections remain completely untouched.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Timestamp &amp; User</th>
                    <th className="py-2.5 px-3">Target &amp; AI Process</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Before / After Keys</th>
                    <th className="py-2.5 px-3 text-right">Rollback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.slice(0, 100).map((entry) => (
                    <tr key={entry.ledgerId} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono-tabular text-[11px] text-slate-900">
                          {new Date(entry.timestamp).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500">{entry.actorEmail}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {entry.targetName}{' '}
                          <span className="font-mono-tabular text-[10px] text-slate-500">
                            ({entry.targetCollection}/{entry.targetId})
                          </span>
                        </div>
                        <div className="text-[11px] text-blue-700">{entry.aiProcess}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-[10px] font-bold uppercase ${
                            entry.action === 'approved_executed'
                              ? 'text-emerald-700'
                              : entry.action === 'rolled_back'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {entry.action.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-mono-tabular text-slate-600">
                        {Object.keys(entry.afterState).length > 0
                          ? Object.keys(entry.afterState).join(', ')
                          : 'No fields modified'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {entry.reversible && entry.action === 'approved_executed' ? (
                          <button
                            type="button"
                            disabled={busyId === entry.ledgerId}
                            onClick={() => void handleRollbackEntry(entry)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{busyId === entry.ledgerId ? 'Restoring...' : 'Undo / Rollback'}</span>
                          </button>
                        ) : entry.rolledBackAt ? (
                          <span className="text-[11px] text-amber-700 font-semibold">Rolled Back</span>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PANEL 3: NON-DESTRUCTIVE DESCRIPTION STAGER */}
      {activePanel === 'description_stager' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Non-Destructive Description Stager (originalShortDescription / enhancedShortDescription)
              </h4>
              <p className="text-xs text-slate-500">
                Generates structured enhanced descriptions separately while preserving existing Firestore original descriptions intact until Admin approves.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white max-w-[260px]"
              >
                <option value="">Select live Firestore product...</option>
                {allProducts.slice(0, 120).map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.sku} · {p.productName.slice(0, 48)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedProductId}
                onClick={() => handleStageDescriptionForProduct(selectedProductId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Stage Enhanced Description</span>
              </button>
            </div>
          </div>

          {stagedDescriptions.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
              Select any product above to stage an enhanced description side-by-side with its preserved original Firestore text.
            </div>
          ) : (
            <div className="space-y-4">
              {stagedDescriptions.map((item) => (
                <div key={item.productId} className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {item.productName}{' '}
                        <span className="font-mono-tabular text-xs text-slate-500">({item.sku})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Language /{item.language}/ · Status: {item.status.replace(/_/g, ' ')}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="font-bold text-slate-700">
                        Preserved Original (originalShortDescription / originalLongDescription)
                      </div>
                      <p className="text-slate-700 whitespace-pre-wrap">
                        {item.originalShortDescription || '(No original short description in Firestore)'}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-5 whitespace-pre-wrap">
                        {item.originalLongDescription || '(No original long description in Firestore)'}
                      </p>
                    </div>
                    <div className="bg-blue-50/50 border border-blue-200 rounded-lg p-3 space-y-2">
                      <div className="font-bold text-blue-900">
                        Staged Enhanced (enhancedShortDescription / enhancedLongDescription)
                      </div>
                      <p className="text-slate-900 whitespace-pre-wrap">{item.enhancedShortDescription}</p>
                      <p className="text-[11px] text-slate-700 line-clamp-5 whitespace-pre-wrap">
                        {item.enhancedLongDescription}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PANEL 4: URL PRESERVATION & AUTOMATIC REDIRECT REGISTRY */}
      {activePanel === 'url_redirects' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              URL Preservation &amp; Automatic 301 Redirect Registry
            </h4>
            <p className="text-xs text-slate-500">
              Existing Product, Category, Brand, and Language URLs are preserved automatically. Any approved slug change registers a redirect rule here so visitors and search crawlers never hit a 404.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <input
              value={redirectFrom}
              onChange={(e) => setRedirectFrom(e.target.value)}
              placeholder="Old path (e.g. /product/old-slug)"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              value={redirectTo}
              onChange={(e) => setRedirectTo(e.target.value)}
              placeholder="New path (e.g. /product/new-slug)"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            />
            <button
              type="button"
              onClick={handleAddManualRedirect}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              Save Redirect Rule
            </button>
          </div>

          {urlRedirects.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-emerald-600" />
              <span>All original Product, Category, Brand, and Language URLs are intact (0 redirects needed so far).</span>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">From URL</th>
                    <th className="py-2.5 px-3">To URL</th>
                    <th className="py-2.5 px-3">Scope</th>
                    <th className="py-2.5 px-3">Created By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {urlRedirects.map((r) => (
                    <tr key={r.redirectId}>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-900">{r.fromPath}</td>
                      <td className="py-2.5 px-3 font-mono-tabular text-blue-700 font-semibold">{r.toPath}</td>
                      <td className="py-2.5 px-3 uppercase text-[10px] font-semibold text-slate-600">
                        {r.entityType} · /{r.language}/
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{r.createdBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
