import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FileText,
  GitBranch,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  XCircle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { ALL_LANGUAGE_CODES, type SupportedLanguage } from '../../lib/i18n';
import {
  buildExecutiveReportSnapshot,
  getDefaultAiSettings,
  requestServerAiIntelligence,
  runAiProductIntelligenceScan,
  structureExistingDescriptionFactually,
} from '../../lib/aiIntelligenceEngine';
import {
  approveAndApplyRecommendation,
  fetchAiIntelligenceFromFirestore,
  persistRecommendationsQueueToFirestore,
  rejectAndLearnRecommendation,
  revertHistoryAction,
  saveAiEngineSettingsToFirestore,
  saveAiReportToFirestore,
  saveManualLearningRule,
} from '../../lib/aiIntelligenceFirestore';
import type { Brand, Category, Product } from '../../types/ecommerce';
import type {
  AiApprovalHistoryEntity,
  AiEngineSettingsEntity,
  AiIntelligenceReportEntity,
  AiLearningRuleEntity,
  AiModuleType,
  AiRecommendationEntity,
  StructuredDescriptionOutput,
} from '../../types/aiIntelligence';

interface AiIntelligenceCommandTabProps {
  allCategories: Category[];
  allBrands: Brand[];
  onEditProduct: (product: Product) => void;
  onNotice: (msg: string) => void;
}

type SubWorkspace =
  | 'overview'
  | 'approvals'
  | 'scoring_rewriter'
  | 'auditors'
  | 'reports_learning';

const MODULE_LABELS: Record<AiModuleType, string> = {
  classification: 'Classification',
  category_fix: 'Category Fix',
  attribute_extraction: 'Factual Attributes',
  description_rewrite: 'Description Structuring',
  relationship: 'Relationships',
  image_issue: 'Firebase Images',
  duplicate_merge: 'Duplicates',
  seo_fix: 'Factual SEO',
  language_fix: 'Language Isolation',
};

export function AiIntelligenceCommandTab({
  allCategories,
  allBrands,
  onEditProduct,
  onNotice,
}: AiIntelligenceCommandTabProps) {
  const {
    user,
    isAdmin,
    activeDb,
    activeProductsCollection,
    normalizedProductRecords,
  } = useStore();

  const [subTab, setSubTab] = useState<SubWorkspace>('overview');
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [settings, setSettings] = useState<AiEngineSettingsEntity>(() => getDefaultAiSettings());
  const [storedRecommendations, setStoredRecommendations] = useState<AiRecommendationEntity[]>([]);
  const [history, setHistory] = useState<AiApprovalHistoryEntity[]>([]);
  const [learningRules, setLearningRules] = useState<AiLearningRuleEntity[]>([]);
  const [reports, setReports] = useState<AiIntelligenceReportEntity[]>([]);

  // Approval Queue Filters
  const [moduleFilter, setModuleFilter] = useState<'all' | AiModuleType>('all');
  const [langFilter, setLangFilter] = useState<'all' | SupportedLanguage>('all');
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedRecId, setExpandedRecId] = useState<string | null>(null);
  const [overrideCategoryName, setOverrideCategoryName] = useState<string>('');
  const [rejectReasonInput, setRejectReasonInput] = useState<string>('');

  // Scoring & Factual Rewriter Inspector
  const [scoreSearch, setScoreSearch] = useState('');
  const [scoreLimit, setScoreLimit] = useState(40);
  const [inspectedProduct, setInspectedProduct] = useState<Product | null>(null);
  const [structuredPreview, setStructuredPreview] = useState<StructuredDescriptionOutput | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiResultNote, setGeminiResultNote] = useState('');

  // Auditors sub-section selector
  const [auditorView, setAuditorView] = useState<'categories' | 'descriptions' | 'duplicates' | 'images' | 'relationships'>('descriptions');
  const [descIssueFilter, setDescIssueFilter] = useState<string>('all');

  // Manual learning rule quick form
  const [newRuleKey, setNewRuleKey] = useState('');
  const [newRuleTarget, setNewRuleTarget] = useState('');
  const [newRuleType, setNewRuleType] = useState<AiLearningRuleEntity['ruleType']>('category_mapping');

  // Initial Firestore Load
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingCloud(true);
      try {
        const res = await fetchAiIntelligenceFromFirestore(activeDb);
        if (!active) return;
        setStoredRecommendations(res.recommendations);
        setHistory(res.history);
        setLearningRules(res.learningRules);
        setReports(res.reports);
        setSettings(res.settings);
      } catch (err) {
        console.warn('AI Intelligence load warning:', err);
      } finally {
        if (active) setLoadingCloud(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeDb]);

  // Continuous live scan across active Firestore catalog + learned rules
  const liveScan = useMemo(
    () =>
      runAiProductIntelligenceScan({
        records: normalizedProductRecords,
        categories: allCategories,
        brands: allBrands,
        learningRules,
        settings,
      }),
    [normalizedProductRecords, allCategories, allBrands, learningRules, settings]
  );

  // Merge stored recommendation statuses with live scan recommendations
  const mergedRecommendations = useMemo(() => {
    const storedMap = new Map(storedRecommendations.map((r) => [r.recommendationId, r]));
    const combined: AiRecommendationEntity[] = [];
    for (const r of liveScan.recommendations) {
      const existing = storedMap.get(r.recommendationId);
      combined.push(existing || r);
    }
    for (const s of storedRecommendations) {
      if (!liveScan.recommendations.some((r) => r.recommendationId === s.recommendationId)) {
        combined.push(s);
      }
    }
    return combined;
  }, [liveScan.recommendations, storedRecommendations]);

  // Continuous monitoring scheduler when explicitly enabled by admin
  useEffect(() => {
    if (!settings.continuousMonitoringEnabled) return;
    const intervalMs = Math.max(1, settings.scanIntervalMinutes || 30) * 60 * 1000;
    const timer = window.setInterval(() => {
      void handleRunAndSyncScan(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.continuousMonitoringEnabled, settings.scanIntervalMinutes, activeDb]);

  const productMap = useMemo(
    () => new Map(normalizedProductRecords.map((r) => [r.product.productId, r.product])),
    [normalizedProductRecords]
  );

  const filteredRecommendations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return mergedRecommendations.filter((r) => {
      if (statusFilter === 'pending' && r.status !== 'pending') return false;
      if (statusFilter === 'approved' && r.status !== 'approved' && r.status !== 'auto_applied') return false;
      if (statusFilter === 'rejected' && r.status !== 'rejected') return false;
      if (moduleFilter !== 'all' && r.module !== moduleFilter) return false;
      if (langFilter !== 'all' && r.language !== langFilter) return false;
      if (q) {
        const hay = `${r.targetName} ${r.sku || ''} ${r.targetId} ${r.title} ${r.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedRecommendations, statusFilter, moduleFilter, langFilter, searchTerm]);

  const pendingCount = useMemo(
    () => mergedRecommendations.filter((r) => r.status === 'pending').length,
    [mergedRecommendations]
  );

  const handleToggleSetting = async (patch: Partial<AiEngineSettingsEntity>) => {
    const next: AiEngineSettingsEntity = {
      ...settings,
      ...patch,
      strictNoSpecInvention: true,
      strictLanguageIsolation: true,
      updatedAt: new Date().toISOString(),
    };
    setSettings(next);
    if (!isAdmin) {
      onNotice('Updated local preview settings (Administrator role required to save global AI governance).');
      return;
    }
    try {
      await saveAiEngineSettingsToFirestore(activeDb, next);
      onNotice('AI Intelligence governance settings saved to Firestore.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save AI settings.');
    }
  };

  const handleRunAndSyncScan = async (silent = false) => {
    if (!user) {
      onNotice('Sign in with staff/admin permissions to sync AI scan results to Firestore.');
      return;
    }
    setBusyAction(true);
    try {
      const pendingToPersist = liveScan.recommendations.slice(0, 200);
      const count = await persistRecommendationsQueueToFirestore(activeDb, pendingToPersist);

      // Safe low-risk auto-apply ONLY if admin explicitly enabled autoApproveFormattingOnly
      let autoAppliedCount = 0;
      if (settings.autoApproveFormattingOnly && isAdmin) {
        const safeItems = pendingToPersist.filter(
          (r) =>
            r.status === 'pending' &&
            r.autoSafeEligible &&
            !r.adminLockProtected &&
            r.confidence >= settings.autoApproveConfidenceThreshold
        );
        for (const item of safeItems.slice(0, 40)) {
          await approveAndApplyRecommendation({
            db: activeDb,
            productsCollection: activeProductsCollection,
            recommendation: item,
            actorUid: user.uid,
            actorEmail: user.email || 'ai-auto-formatter',
            autoApplied: true,
          });
          autoAppliedCount += 1;
        }
      }

      const nextSettings: AiEngineSettingsEntity = {
        ...settings,
        lastScanAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setSettings(nextSettings);
      if (isAdmin) {
        await saveAiEngineSettingsToFirestore(activeDb, nextSettings);
      }

      const refreshed = await fetchAiIntelligenceFromFirestore(activeDb);
      setStoredRecommendations(refreshed.recommendations);
      setHistory(refreshed.history);
      setLearningRules(refreshed.learningRules);

      if (!silent) {
        onNotice(
          `AI Scan complete: audited ${liveScan.totalProducts} SKUs, synced ${count} recommendations${
            autoAppliedCount > 0 ? `, auto-applied ${autoAppliedCount} formatting items` : ''
          }.`
        );
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed syncing AI scan to Firestore.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleApproveRec = async (
    rec: AiRecommendationEntity,
    useOverride = false,
    lockFields = false
  ) => {
    if (!user) return;
    setBusyAction(true);
    try {
      let overridePatch: Record<string, unknown> | undefined;
      if (useOverride && overrideCategoryName.trim()) {
        overridePatch = {
          ...rec.proposedPatch,
          categoryName: overrideCategoryName.trim(),
          categoryId: overrideCategoryName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
        };
      }
      const res = await approveAndApplyRecommendation({
        db: activeDb,
        productsCollection: activeProductsCollection,
        recommendation: rec,
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        overridePatch,
        lockUpdatedFields: lockFields,
      });
      setStoredRecommendations((prev) => {
        const rest = prev.filter((p) => p.recommendationId !== rec.recommendationId);
        return [res.updatedRec, ...rest];
      });
      setHistory((prev) => [res.historyEntry, ...prev]);
      if (res.learnedRule) {
        setLearningRules((prev) => [res.learnedRule!, ...prev]);
      }
      setOverrideCategoryName('');
      setExpandedRecId(null);
      onNotice(`Applied ${MODULE_LABELS[rec.module]} recommendation for ${rec.targetName}.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to apply recommendation.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRejectRec = async (rec: AiRecommendationEntity) => {
    if (!user) return;
    setBusyAction(true);
    try {
      const res = await rejectAndLearnRecommendation({
        db: activeDb,
        recommendation: rec,
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        reason: rejectReasonInput.trim() || 'Rejected by Administrator',
      });
      setStoredRecommendations((prev) => {
        const rest = prev.filter((p) => p.recommendationId !== rec.recommendationId);
        return [res.updatedRec, ...rest];
      });
      setHistory((prev) => [res.historyEntry, ...prev]);
      setLearningRules((prev) => {
        const rest = prev.filter((r) => r.ruleId !== res.learnedRule.ruleId);
        return [res.learnedRule, ...rest];
      });
      setRejectReasonInput('');
      setExpandedRecId(null);
      onNotice(`Rejected & recorded learning suppression rule for ${rec.targetName}.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to reject recommendation.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkApproveHighConfidence = async () => {
    if (!user) return;
    const targets = filteredRecommendations
      .filter((r) => r.status === 'pending' && r.confidence >= 90 && !r.adminLockProtected)
      .slice(0, 50);
    if (targets.length === 0) {
      onNotice('No pending >= 90% confidence items match the current filter.');
      return;
    }
    setBusyAction(true);
    try {
      let applied = 0;
      for (const r of targets) {
        await approveAndApplyRecommendation({
          db: activeDb,
          productsCollection: activeProductsCollection,
          recommendation: r,
          actorUid: user.uid,
          actorEmail: user.email || 'admin',
        });
        applied += 1;
      }
      const refreshed = await fetchAiIntelligenceFromFirestore(activeDb);
      setStoredRecommendations(refreshed.recommendations);
      setHistory(refreshed.history);
      setLearningRules(refreshed.learningRules);
      onNotice(`Bulk approved and applied ${applied} high-confidence recommendation(s) to Firestore.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Bulk approve failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkRejectFiltered = async () => {
    if (!user) return;
    const targets = filteredRecommendations.filter((r) => r.status === 'pending').slice(0, 40);
    if (targets.length === 0) {
      onNotice('No pending items to reject in current filter.');
      return;
    }
    setBusyAction(true);
    try {
      for (const r of targets) {
        await rejectAndLearnRecommendation({
          db: activeDb,
          recommendation: r,
          actorUid: user.uid,
          actorEmail: user.email || 'admin',
          reason: 'Bulk rejected by Administrator',
        });
      }
      const refreshed = await fetchAiIntelligenceFromFirestore(activeDb);
      setStoredRecommendations(refreshed.recommendations);
      setHistory(refreshed.history);
      setLearningRules(refreshed.learningRules);
      onNotice(`Bulk rejected ${targets.length} item(s) and updated AI suppression rules.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Bulk reject failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevertHistory = async (entry: AiApprovalHistoryEntity) => {
    if (!user) return;
    setBusyAction(true);
    try {
      const reverted = await revertHistoryAction({
        db: activeDb,
        productsCollection: activeProductsCollection,
        historyEntry: entry,
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
      });
      setHistory((prev) => [reverted, ...prev]);
      onNotice(`Reverted ${entry.targetId} back to previous snapshot.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleInspectProduct = (productId: string) => {
    const prod = productMap.get(productId);
    if (!prod) return;
    setInspectedProduct(prod);
    setStructuredPreview(structureExistingDescriptionFactually(prod));
    setGeminiResultNote('');
  };

  const handleRunLiveGeminiRewrite = async () => {
    if (!inspectedProduct) return;
    setGeminiLoading(true);
    setGeminiResultNote('');
    try {
      const payload = await requestServerAiIntelligence({
        action: 'rewrite_description',
        product: inspectedProduct,
        availableCategories: allCategories.map((c) => c.categoryName),
      });
      const out: StructuredDescriptionOutput = {
        productId: inspectedProduct.productId,
        language: ((inspectedProduct.language || 'en').slice(0, 2) || 'en') as SupportedLanguage,
        shortDescription: String(payload.shortDescription || inspectedProduct.shortDescription || ''),
        longDescription: String(payload.longDescription || inspectedProduct.longDescription || ''),
        highlights: Array.isArray(payload.highlights) ? (payload.highlights as string[]) : [],
        specificationRows: Array.isArray(payload.specificationRows)
          ? (payload.specificationRows as Array<{ key: string; value: string }>)
          : [],
        faqItems: Array.isArray(payload.faqItems)
          ? (payload.faqItems as Array<{ question: string; answer: string }>)
          : [],
        evidenceSnippets: Array.isArray(payload.evidenceSnippets)
          ? (payload.evidenceSnippets as string[])
          : [],
        factVerified: Boolean(payload.factVerified),
        flaggedUnverifiedTokens: Array.isArray(payload.flaggedUnverifiedTokens)
          ? (payload.flaggedUnverifiedTokens as string[])
          : [],
      };
      setStructuredPreview(out);
      setGeminiResultNote(
        out.factVerified
          ? 'Gemini AI factual restructure verified against Firestore source tokens.'
          : `Warning: unverified numeric tokens detected (${out.flaggedUnverifiedTokens.join(', ')}) — review before approving.`
      );
    } catch (err) {
      setGeminiResultNote(err instanceof Error ? err.message : 'Live Gemini rewrite failed.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const handleApplyStructuredPreview = async () => {
    if (!inspectedProduct || !structuredPreview || !user) return;
    setBusyAction(true);
    try {
      const rec: AiRecommendationEntity = {
        recommendationId: `ai_rewrite_${inspectedProduct.productId}_${Date.now()}`,
        module: 'description_rewrite',
        targetType: 'product',
        targetId: inspectedProduct.productId,
        sku: inspectedProduct.sku,
        targetName: inspectedProduct.productName,
        language: structuredPreview.language,
        title: 'Apply factual structured description & FAQs',
        summary: 'Applies verified highlights, structured paragraphs, specification rows, and FAQs.',
        confidence: structuredPreview.factVerified ? 98 : 75,
        priority: 'medium',
        evidenceSnippets: structuredPreview.evidenceSnippets,
        proposedPatch: {
          shortDescription: structuredPreview.shortDescription,
          longDescription: structuredPreview.longDescription,
          highlights: structuredPreview.highlights,
          faqItems: structuredPreview.faqItems,
        },
        previousSnapshot: {
          shortDescription: inspectedProduct.shortDescription || '',
          longDescription: inspectedProduct.longDescription || '',
          highlights: inspectedProduct.highlights || [],
        },
        status: 'pending',
        autoSafeEligible: false,
        adminLockProtected: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const res = await approveAndApplyRecommendation({
        db: activeDb,
        productsCollection: activeProductsCollection,
        recommendation: rec,
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
      });
      setHistory((prev) => [res.historyEntry, ...prev]);
      onNotice(`Updated structured description & FAQs for ${inspectedProduct.productName}.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to save structured description.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateReport = async (cadence: AiIntelligenceReportEntity['cadence']) => {
    const rep = buildExecutiveReportSnapshot(liveScan, cadence);
    setReports((prev) => [rep, ...prev]);
    try {
      await saveAiReportToFirestore(activeDb, rep);
      onNotice(`Generated & saved ${cadence} AI Executive Intelligence Report.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Report generated locally (Firestore save failed).');
    }
  };

  const handleExportReport = (report: AiIntelligenceReportEntity) => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-intelligence-${report.cadence}-${report.generatedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddManualRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleKey.trim() || !newRuleTarget.trim() || !user) return;
    const now = new Date().toISOString();
    const rule: AiLearningRuleEntity = {
      ruleId: `rule_manual_${Date.now()}`,
      ruleType: newRuleType,
      matchKey: newRuleKey.trim().toLowerCase(),
      targetValue: newRuleTarget.trim(),
      confidenceBoost: 15,
      rejected: newRuleType === 'rejected_suggestion',
      createdBy: user.email || 'admin',
      hitCount: 1,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveManualLearningRule(activeDb, rule);
      setLearningRules((prev) => [rule, ...prev]);
      setNewRuleKey('');
      setNewRuleTarget('');
      onNotice('Added AI Learning Rule to Firestore.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed saving learning rule.');
    }
  };

  const filteredScores = useMemo(() => {
    const q = scoreSearch.trim().toLowerCase();
    return liveScan.scores.filter((s) => {
      if (!q) return true;
      return `${s.productName} ${s.sku} ${s.productId} ${s.language}`.toLowerCase().includes(q);
    });
  }, [liveScan.scores, scoreSearch]);

  return (
    <div className="space-y-6">
      {/* Top Command Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 uppercase tracking-wider">
              <Cpu className="w-3.5 h-3.5" />
              <span>AI Product Intelligence Engine</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Continuous Catalog Governance, Factual Structuring & Approval Command
            </h2>
            <p className="text-xs text-slate-500 max-w-3xl">
              Firestore remains the single source of truth. AI never fabricates specifications, preserves strict 11-language isolation, uses Firebase images exclusively, and never overwrites admin-locked decisions without explicit approval.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction || loadingCloud}
              onClick={() => void handleRunAndSyncScan(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
              <span>{busyAction ? 'Scanning...' : 'Scan & Sync Queue to Firestore'}</span>
            </button>
          </div>
        </div>

        {/* 6 Tabular KPI Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiBlock
            label="Catalogue Health"
            value={`${liveScan.catalogueHealthScore}%`}
            sub={`${liveScan.totalProducts} SKUs scanned`}
            tone={liveScan.catalogueHealthScore >= 80 ? 'green' : 'amber'}
          />
          <KpiBlock
            label="Average Product Score"
            value={`${liveScan.averageProductScore}%`}
            sub="7-dimension mean"
            tone={liveScan.averageProductScore >= 75 ? 'green' : 'amber'}
          />
          <KpiBlock
            label="SEO Readiness"
            value={`${liveScan.seoHealthScore}%`}
            sub={`${liveScan.seoIssuesCount} SKU SEO gaps`}
            tone={liveScan.seoHealthScore >= 80 ? 'green' : 'amber'}
          />
          <KpiBlock
            label="Translation Coverage"
            value={`${liveScan.translationCoverageScore}%`}
            sub="11 isolated locales"
            tone={liveScan.translationCoverageScore >= 50 ? 'green' : 'amber'}
          />
          <KpiBlock
            label="Pending AI Queue"
            value={String(pendingCount)}
            sub="Awaiting admin review"
            tone={pendingCount > 0 ? 'amber' : 'green'}
          />
          <KpiBlock
            label="Learned Admin Rules"
            value={String(learningRules.filter((r) => r.active).length)}
            sub={`${history.length} audit events`}
            tone="neutral"
          />
        </div>

        {/* Sub-Workspace Switcher */}
        <div className="flex flex-wrap gap-1.5 border-t border-slate-200 pt-4">
          {(
            [
              ['overview', 'Monitoring & Language Matrix'],
              ['approvals', `Approval Queue (${pendingCount})`],
              ['scoring_rewriter', 'Product Scoring & Factual Rewriter'],
              ['auditors', 'Categories, Duplicates, Images & Links'],
              ['reports_learning', 'Executive Reports & AI Learning'],
            ] as Array<[SubWorkspace, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SUB-TAB 1: MONITORING, GOVERNANCE & 11-LANGUAGE ISOLATION */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span>Continuous Monitoring & Zero-Hallucination Governance</span>
            </h3>

            <div className="divide-y divide-slate-100 text-xs">
              <label className="py-3 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-slate-900">Continuous Catalog Watch</div>
                  <div className="text-slate-500">
                    Automatically re-scans Firestore catalog every {settings.scanIntervalMinutes} min
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.continuousMonitoringEnabled}
                  onChange={(e) =>
                    void handleToggleSetting({ continuousMonitoringEnabled: e.target.checked })
                  }
                />
              </label>

              <label className="py-3 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-slate-900">
                    Auto-Apply Safe Formatting Only (Non-Factual)
                  </div>
                  <div className="text-slate-500">
                    Permits auto-applying structural formatting, image ordering, and SEO token cleanup at &gt;= {settings.autoApproveConfidenceThreshold}% confidence
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoApproveFormattingOnly}
                  onChange={(e) =>
                    void handleToggleSetting({ autoApproveFormattingOnly: e.target.checked })
                  }
                />
              </label>

              <div className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Zero Specification Invention Guard</span>
                  </div>
                  <div className="text-slate-500">
                    Enforces verbatim evidence quotes and rejects unverified numeric units
                  </div>
                </div>
                <span className="text-emerald-700 font-bold font-mono-tabular">ENFORCED</span>
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900">Last Cloud Queue Sync</div>
                  <div className="text-slate-500 font-mono-tabular">
                    {settings.lastScanAt ? new Date(settings.lastScanAt).toLocaleString() : 'Not synced yet'}
                  </div>
                </div>
                <select
                  value={settings.scanIntervalMinutes}
                  onChange={(e) =>
                    void handleToggleSetting({ scanIntervalMinutes: Number(e.target.value) })
                  }
                  className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 font-mono-tabular"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={60}>60 min</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-blue-600" />
                <span>AI Priority Action Queue</span>
              </div>
              {liveScan.priorityTasks.length === 0 ? (
                <p className="text-xs text-slate-500">No outstanding catalog anomalies detected.</p>
              ) : (
                <div className="space-y-1.5">
                  {liveScan.priorityTasks.slice(0, 6).map((task) => (
                    <button
                      key={task.module}
                      type="button"
                      onClick={() => {
                        setModuleFilter(task.module);
                        setSubTab('approvals');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-left text-xs"
                    >
                      <span className="font-medium text-slate-800">{task.summary}</span>
                      <span className="font-mono-tabular font-bold text-blue-700 ml-2">
                        {task.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 11-Language Isolation Matrix */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <span>11-Language Isolation & Contamination Audit</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono-tabular">
                /en/ through /ro/ strict separation
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2 px-3">Locale</th>
                    <th className="py-2 px-3 text-right">Products</th>
                    <th className="py-2 px-3 text-right">Language Bleed</th>
                    <th className="py-2 px-3 text-right">Low Translation Link</th>
                    <th className="py-2 px-3 text-right">SEO Gaps</th>
                    <th className="py-2 px-3 text-right">Queue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveScan.languageSummaries.map((row) => (
                    <tr key={row.language} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-tabular font-bold uppercase text-slate-900">
                        /{row.language}/
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-900">
                        {row.productCount}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono-tabular font-semibold ${
                          row.contaminationCount > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {row.contaminationCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-amber-700">
                        {row.missingTranslationCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                        {row.seoGapCount}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setLangFilter(row.language);
                            setSubTab('approvals');
                          }}
                          className="text-blue-700 hover:underline font-semibold"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: APPROVAL QUEUE & HISTORY ROLLBACK */}
      {subTab === 'approvals' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="pending">Pending Review ({pendingCount})</option>
                  <option value="approved">Approved / Applied</option>
                  <option value="rejected">Rejected / Learned</option>
                  <option value="all">All Statuses</option>
                </select>

                <select
                  value={moduleFilter}
                  onChange={(e) => setModuleFilter(e.target.value as typeof moduleFilter)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="all">All AI Modules</option>
                  {Object.entries(MODULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>

                <select
                  value={langFilter}
                  onChange={(e) => setLangFilter(e.target.value as typeof langFilter)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 uppercase"
                >
                  <option value="all">All Languages</option>
                  {ALL_LANGUAGE_CODES.map((code) => (
                    <option key={code} value={code}>
                      /{code}/
                    </option>
                  ))}
                </select>

                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter SKU, product..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBulkApproveHighConfidence()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Bulk Approve &gt;=90%</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleBulkRejectFiltered()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-40 text-xs font-semibold rounded-lg whitespace-nowrap"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Bulk Reject</span>
                </button>
              </div>
            </div>

            {filteredRecommendations.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No AI recommendations match the selected filters. Run a catalog scan or broaden filters.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {filteredRecommendations.slice(0, 60).map((rec) => {
                  const isExpanded = expandedRecId === rec.recommendationId;
                  return (
                    <div key={rec.recommendationId} className="p-4 bg-white space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-bold uppercase text-blue-700">
                              {MODULE_LABELS[rec.module]}
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="font-mono-tabular uppercase text-slate-600">
                              /{rec.language}/
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="font-mono-tabular text-slate-700">
                              Confidence {rec.confidence}%
                            </span>
                            <span className="text-slate-300">|</span>
                            <span
                              className={`font-semibold uppercase ${
                                rec.priority === 'critical'
                                  ? 'text-red-700'
                                  : rec.priority === 'high'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {rec.priority}
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="font-mono-tabular uppercase text-slate-800">
                              {rec.status}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {rec.title} — <span className="font-normal text-slate-700">{rec.targetName}</span>
                          </div>
                          <p className="text-xs text-slate-600">{rec.summary}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRecId(isExpanded ? null : rec.recommendationId)
                            }
                            className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-md"
                          >
                            {isExpanded ? 'Hide Evidence & Diff' : 'Review Evidence'}
                          </button>
                          {rec.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleApproveRec(rec)}
                                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleRejectRec(rec)}
                                className="px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-md"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-slate-200 pt-3 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                          <div className="space-y-2">
                            <div className="font-semibold text-slate-900">
                              Verbatim Source Evidence (Firestore Truth)
                            </div>
                            <ul className="list-disc pl-4 space-y-1 text-slate-600 font-mono-tabular">
                              {rec.evidenceSnippets.map((ev, idx) => (
                                <li key={idx}>{ev}</li>
                              ))}
                            </ul>
                            <div className="font-semibold text-slate-900 pt-2">
                              Previous Snapshot
                            </div>
                            <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] overflow-x-auto font-mono-tabular">
                              {JSON.stringify(rec.previousSnapshot, null, 2)}
                            </pre>
                          </div>

                          <div className="space-y-2">
                            <div className="font-semibold text-slate-900">
                              Proposed Firestore Patch
                            </div>
                            <pre className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] overflow-x-auto font-mono-tabular">
                              {JSON.stringify(rec.proposedPatch, null, 2)}
                            </pre>

                            {rec.status === 'pending' && (
                              <div className="space-y-2 pt-1">
                                {(rec.module === 'classification' || rec.module === 'category_fix') && (
                                  <div className="flex gap-2">
                                    <input
                                      placeholder="Override category & teach AI..."
                                      value={overrideCategoryName}
                                      onChange={(e) => setOverrideCategoryName(e.target.value)}
                                      className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={!overrideCategoryName.trim() || busyAction}
                                      onClick={() => void handleApproveRec(rec, true, true)}
                                      className="px-3 py-1.5 bg-blue-600 text-white font-semibold rounded text-xs disabled:opacity-40"
                                    >
                                      Override, Lock & Teach AI
                                    </button>
                                  </div>
                                )}

                                <div className="flex flex-wrap gap-2">
                                  <input
                                    placeholder="Optional rejection reason (stored to AI Learning Memory)..."
                                    value={rejectReasonInput}
                                    onChange={(e) => setRejectReasonInput(e.target.value)}
                                    className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => void handleApproveRec(rec, false, true)}
                                    className="px-3 py-1.5 border border-slate-300 text-slate-800 font-semibold rounded text-xs"
                                  >
                                    Approve & Lock Field
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Approval Audit Trail with One-Click Rollback */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>AI Approval History & Rollback Ledger ({history.length})</span>
            </h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">
                No approvals, rejections, or rollbacks recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Action</th>
                      <th className="py-2 px-3">Module</th>
                      <th className="py-2 px-3">Target</th>
                      <th className="py-2 px-3">Reviewed By</th>
                      <th className="py-2 px-3">Note</th>
                      <th className="py-2 px-3 text-right">Rollback</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.slice(0, 30).map((h) => (
                      <tr key={h.historyId}>
                        <td className="py-2 px-3 font-mono-tabular whitespace-nowrap text-slate-600">
                          {new Date(h.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-semibold uppercase text-slate-900">
                          {h.action}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{MODULE_LABELS[h.module]}</td>
                        <td className="py-2 px-3 font-mono-tabular text-slate-700">{h.targetId}</td>
                        <td className="py-2 px-3 text-slate-600">{h.actorEmail}</td>
                        <td className="py-2 px-3 text-slate-600 max-w-xs truncate">{h.note || '-'}</td>
                        <td className="py-2 px-3 text-right">
                          {(h.action === 'approved' || h.action === 'auto_applied' || h.action === 'manual_override') && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void handleRevertHistory(h)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 hover:bg-slate-50 rounded text-slate-700 font-semibold"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Revert</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: 7-DIMENSION PRODUCT SCORING & FACTUAL REWRITER */}
      {subTab === 'scoring_rewriter' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">
                7-Dimension Product Intelligence Scores ({filteredScores.length})
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={scoreSearch}
                  onChange={(e) => setScoreSearch(e.target.value)}
                  placeholder="Search SKU, product name..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2 px-3">Product & SKU</th>
                    <th className="py-2 px-3 text-right">Cat</th>
                    <th className="py-2 px-3 text-right">Img</th>
                    <th className="py-2 px-3 text-right">Spec</th>
                    <th className="py-2 px-3 text-right">Desc</th>
                    <th className="py-2 px-3 text-right">SEO</th>
                    <th className="py-2 px-3 text-right">Overall</th>
                    <th className="py-2 px-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredScores.slice(0, scoreLimit).map((s) => (
                    <tr
                      key={s.productId}
                      className={`hover:bg-slate-50 ${
                        inspectedProduct?.productId === s.productId ? 'bg-blue-50/50' : ''
                      }`}
                    >
                      <td className="py-2 px-3 max-w-[200px]">
                        <div className="font-semibold text-slate-900 truncate">{s.productName}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          {s.sku} · /{s.language}/
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{s.categoryAccuracy}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{s.imageQuality}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{s.specCompleteness}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{s.descriptionQuality}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{s.seoReadiness}</td>
                      <td
                        className={`py-2 px-3 text-right font-mono-tabular font-bold ${
                          s.overallScore >= 80
                            ? 'text-emerald-700'
                            : s.overallScore >= 55
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {s.overallScore}%
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectProduct(s.productId)}
                          className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-800"
                        >
                          Rewrite / Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredScores.length > scoreLimit && (
              <div className="p-3 border-t border-slate-100 flex justify-between items-center text-xs text-slate-600">
                <span>
                  Showing {scoreLimit} of {filteredScores.length}
                </span>
                <button
                  type="button"
                  onClick={() => setScoreLimit((n) => n + 50)}
                  className="px-3 py-1 bg-slate-900 text-white rounded font-semibold"
                >
                  Load 50 More
                </button>
              </div>
            )}
          </div>

          {/* Right Panel: Strictly Factual Description Rewriter */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Strictly Factual AI Description Structurer</span>
            </h3>

            {!inspectedProduct || !structuredPreview ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Select any product row on the left to inspect its factual description rewrite, specification table, highlights, and dropdown FAQs.
              </p>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {inspectedProduct.productName}
                    </div>
                    <div className="font-mono-tabular text-slate-500">
                      SKU: {inspectedProduct.sku} · Locale: /{structuredPreview.language}/
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditProduct(inspectedProduct)}
                    className="px-2.5 py-1 border border-slate-200 rounded font-semibold text-slate-700"
                  >
                    Open Editor
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={geminiLoading}
                    onClick={() => void handleRunLiveGeminiRewrite()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{geminiLoading ? 'Restructuring via Gemini...' : 'Run Gemini Factual Rewrite'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleApplyStructuredPreview()}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg"
                  >
                    Approve & Save to Firestore
                  </button>
                </div>

                {geminiResultNote && (
                  <div
                    className={`p-2.5 rounded border text-xs ${
                      structuredPreview.factVerified
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {geminiResultNote}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">Highlights</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {structuredPreview.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-slate-900">Structured Description</div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 whitespace-pre-line max-h-44 overflow-y-auto">
                    {structuredPreview.longDescription}
                  </div>
                </div>

                {structuredPreview.specificationRows.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900">Extracted Specification Table</div>
                    <div className="border border-slate-200 rounded divide-y divide-slate-100">
                      {structuredPreview.specificationRows.map((row, idx) => (
                        <div key={idx} className="px-3 py-1.5 flex justify-between gap-2">
                          <span className="font-semibold text-slate-700">{row.key}</span>
                          <span className="font-mono-tabular text-slate-900">{row.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {structuredPreview.faqItems.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900">Dropdown FAQs (Source-Verified)</div>
                    {structuredPreview.faqItems.map((faq, idx) => (
                      <div key={idx} className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                        <div className="font-semibold text-slate-900">{faq.question}</div>
                        <div className="text-slate-600 mt-0.5">{faq.answer}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: CATEGORIES, DUPLICATES, IMAGES & RELATIONSHIPS */}
      {subTab === 'auditors' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {(
              [
                ['descriptions', `Description Quality & Gate (${liveScan.descriptionQualitySummary.blockedFromPublishingCount} blocked)`, FileText],
                ['categories', `Category Health (${liveScan.categoryIssues.length})`, Layers],
                ['duplicates', `Duplicate Clusters (${liveScan.duplicateClusters.length})`, Tag],
                ['images', `Firebase Image Audit (${liveScan.imageFindings.length})`, ImageIcon],
                ['relationships', `Product Relationships (${liveScan.relationships.length})`, GitBranch],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAuditorView(key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  auditorView === key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {auditorView === 'descriptions' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 text-xs">
                {[
                  { key: 'missing_short_description', label: 'Missing Short Desc', count: liveScan.descriptionQualitySummary.missingShortCount },
                  { key: 'missing_long_description', label: 'Missing Long Desc', count: liveScan.descriptionQualitySummary.missingLongCount },
                  { key: 'low_quality_description', label: 'Low Quality Desc', count: liveScan.descriptionQualitySummary.lowQualityCount },
                  { key: 'duplicate_description', label: 'Duplicate Desc', count: liveScan.descriptionQualitySummary.duplicateDescriptionCount },
                  { key: 'missing_specifications', label: 'Missing Specs', count: liveScan.descriptionQualitySummary.missingSpecificationsCount },
                  { key: 'missing_tables', label: 'Missing Spec Tables', count: liveScan.descriptionQualitySummary.missingTablesCount },
                  { key: 'missing_package_info', label: 'Missing Package Info', count: liveScan.descriptionQualitySummary.missingPackageInfoCount },
                ].map((metric) => (
                  <button
                    key={metric.key}
                    type="button"
                    onClick={() => setDescIssueFilter(descIssueFilter === metric.key ? 'all' : metric.key)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      descIssueFilter === metric.key
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-500">{metric.label}</div>
                    <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {metric.count}
                    </div>
                  </button>
                ))}
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50">
                  <div className="text-[11px] font-semibold text-emerald-700">9-Point Complete</div>
                  <div className="text-lg font-bold font-mono-tabular text-emerald-900 mt-0.5">
                    {liveScan.descriptionQualitySummary.catalogueCompleteCount} / {liveScan.descriptionQualitySummary.totalAudited}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-red-200 bg-red-50">
                  <div className="text-[11px] font-semibold text-red-700">Publish Gate Blocked</div>
                  <div className="text-lg font-bold font-mono-tabular text-red-900 mt-0.5">
                    {liveScan.descriptionQualitySummary.blockedFromPublishingCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  Filter: <span className="font-semibold text-slate-900">{descIssueFilter === 'all' ? 'All Products' : descIssueFilter.replace(/_/g, ' ')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const headers = ['productId', 'sku', 'productName', 'language', 'status', 'shortLength', 'longLength', 'specCount', 'gatePassed', 'issues', 'blockers'];
                    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
                    const rows = liveScan.descriptionQualityRecords.map((r) =>
                      [
                        r.productId,
                        r.sku,
                        r.productName,
                        r.language,
                        r.status,
                        r.shortLength,
                        r.longLength,
                        r.specCount,
                        `${r.publishingReadiness.passedCount}/9`,
                        r.issues.join(' | '),
                        r.publishingReadiness.blockers.join(' | '),
                      ]
                        .map(esc)
                        .join(',')
                    );
                    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `description-quality-publishing-gate-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Description Audit CSV</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-[480px] border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Product & SKU</th>
                      <th className="py-2 px-3 text-right">Short</th>
                      <th className="py-2 px-3 text-right">Long</th>
                      <th className="py-2 px-3 text-right">Specs</th>
                      <th className="py-2 px-3">9-Point Gate</th>
                      <th className="py-2 px-3">Quality Flags</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveScan.descriptionQualityRecords
                      .filter((r) => descIssueFilter === 'all' || r.issues.includes(descIssueFilter as never))
                      .slice(0, 100)
                      .map((r) => (
                        <tr key={r.productId} className="hover:bg-slate-50">
                          <td className="py-2 px-3 max-w-[240px]">
                            <div className="font-semibold text-slate-900 truncate">{r.productName}</div>
                            <div className="font-mono-tabular text-[11px] text-slate-500">
                              {r.sku} · /{r.language}/ · {r.status}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tabular">{r.shortLength}</td>
                          <td className="py-2 px-3 text-right font-mono-tabular">{r.longLength}</td>
                          <td className="py-2 px-3 text-right font-mono-tabular">{r.specCount}</td>
                          <td className="py-2 px-3 font-mono-tabular">
                            <span className={r.publishingReadiness.readyForPublishing ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                              {r.publishingReadiness.passedCount}/9
                            </span>
                          </td>
                          <td className="py-2 px-3 text-[11px] text-slate-600">
                            {r.issues.length > 0 ? r.issues.map((i) => i.replace(/_/g, ' ')).join(', ') : 'Pass'}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSubTab('scoring_rewriter');
                                const prod = productMap.get(r.productId);
                                if (prod) {
                                  setInspectedProduct(prod);
                                  setStructuredPreview(structureExistingDescriptionFactually(prod));
                                  setGeminiResultNote('');
                                }
                              }}
                              className="px-2.5 py-1 border border-slate-200 hover:bg-slate-100 rounded font-semibold text-slate-800"
                            >
                              Structure
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {auditorView === 'categories' && (
            <div className="divide-y divide-slate-100 text-xs max-h-[540px] overflow-y-auto">
              {liveScan.categoryIssues.slice(0, 80).map((issue) => (
                <div key={issue.issueId} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-mono-tabular uppercase font-bold text-amber-700 mr-2">
                      {issue.issueType.replace(/_/g, ' ')}
                    </span>
                    <span className="font-semibold text-slate-900">{issue.categoryName}</span>
                    <div className="text-slate-600 mt-0.5">{issue.detail}</div>
                  </div>
                  {issue.suggestedCategoryName && (
                    <span className="font-mono-tabular text-blue-700 font-semibold whitespace-nowrap">
                      → {issue.suggestedCategoryName}
                    </span>
                  )}
                </div>
              ))}
              {liveScan.categoryIssues.length === 0 && (
                <p className="py-8 text-center text-slate-500">All categories clean and populated.</p>
              )}
            </div>
          )}

          {auditorView === 'duplicates' && (
            <div className="divide-y divide-slate-100 text-xs max-h-[540px] overflow-y-auto">
              {liveScan.duplicateClusters.slice(0, 80).map((cluster) => (
                <div key={cluster.clusterId} className="py-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular font-bold uppercase text-red-700">
                      {cluster.kind.replace(/_/g, ' ')} · {cluster.matchKey}
                    </span>
                    <span className="font-mono-tabular text-slate-500">
                      {cluster.itemIds.length} records
                    </span>
                  </div>
                  <div className="text-slate-600">{cluster.detail}</div>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    {cluster.labels.join(' | ')}
                  </div>
                </div>
              ))}
              {liveScan.duplicateClusters.length === 0 && (
                <p className="py-8 text-center text-slate-500">No duplicate SKUs, images, categories, or brands found.</p>
              )}
            </div>
          )}

          {auditorView === 'images' && (
            <div className="divide-y divide-slate-100 text-xs max-h-[540px] overflow-y-auto">
              {liveScan.imageFindings.slice(0, 100).map((finding, idx) => (
                <div key={`${finding.productId}_${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {finding.productName}{' '}
                      <span className="font-mono-tabular text-slate-500">({finding.sku})</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{finding.detail}</div>
                  </div>
                  <span className="font-mono-tabular uppercase font-semibold text-amber-700 shrink-0">
                    {finding.issueType.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
              {liveScan.imageFindings.length === 0 && (
                <p className="py-8 text-center text-slate-500">All products have complete Firebase Storage media galleries.</p>
              )}
            </div>
          )}

          {auditorView === 'relationships' && (
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2 px-3">Source Product</th>
                    <th className="py-2 px-3">Relationship Type</th>
                    <th className="py-2 px-3">Target SKU & Product</th>
                    <th className="py-2 px-3">Locale</th>
                    <th className="py-2 px-3">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveScan.relationships.slice(0, 80).map((rel, idx) => (
                    <tr key={`${rel.sourceProductId}_${rel.targetProductId}_${idx}`}>
                      <td className="py-2 px-3 font-mono-tabular text-slate-700">
                        {productMap.get(rel.sourceProductId)?.productName || rel.sourceProductId}
                      </td>
                      <td className="py-2 px-3 font-mono-tabular font-semibold uppercase text-blue-700">
                        {rel.relationshipType.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2 px-3 text-slate-900">
                        {rel.targetName} <span className="font-mono-tabular text-slate-500">({rel.targetSku})</span>
                      </td>
                      <td className="py-2 px-3 font-mono-tabular uppercase">/{rel.language}/</td>
                      <td className="py-2 px-3 text-slate-600">{rel.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: EXECUTIVE ASSISTANT REPORTS & LEARNING MEMORY */}
      {subTab === 'reports_learning' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                <span>AI Admin Assistant Executive Digests</span>
              </h3>
              <div className="flex gap-1.5">
                {(['daily', 'weekly', 'monthly'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => void handleGenerateReport(c)}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded capitalize"
                  >
                    + {c}
                  </button>
                ))}
              </div>
            </div>

            {reports.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 space-y-2">
                <p>Generate a Daily, Weekly, or Monthly Executive Catalog Intelligence Digest.</p>
                <button
                  type="button"
                  onClick={() => void handleGenerateReport('daily')}
                  className="px-3.5 py-2 bg-blue-600 text-white font-semibold rounded-lg"
                >
                  Generate First Daily Report
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[500px] overflow-y-auto">
                {reports.map((rep) => (
                  <div key={rep.reportId} className="py-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular font-bold uppercase text-blue-700">
                        {rep.cadence} digest · {new Date(rep.generatedAt).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleExportReport(rep)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>JSON</span>
                      </button>
                    </div>
                    <p className="text-slate-700">{rep.summary}</p>
                    <div className="flex flex-wrap gap-4 font-mono-tabular text-[11px] text-slate-600">
                      <span>Catalogue: {rep.catalogueHealthScore}%</span>
                      <span>SEO: {rep.seoHealthScore}%</span>
                      <span>Translations: {rep.translationCoverageScore}%</span>
                      <span>Duplicates: {rep.duplicateGroupsCount}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>AI Learning System & Admin Override Memory ({learningRules.length})</span>
            </h3>

            <form onSubmit={handleAddManualRule} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <select
                value={newRuleType}
                onChange={(e) => setNewRuleType(e.target.value as AiLearningRuleEntity['ruleType'])}
                className="px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              >
                <option value="category_mapping">Category Rule</option>
                <option value="brand_mapping">Brand Rule</option>
                <option value="field_lock">Field Lock</option>
                <option value="rejected_suggestion">Suppress Proposal</option>
              </select>
              <input
                required
                placeholder="Match keyword or SKU::field"
                value={newRuleKey}
                onChange={(e) => setNewRuleKey(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded"
              />
              <input
                required
                placeholder="Target value / reason"
                value={newRuleTarget}
                onChange={(e) => setNewRuleTarget(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-slate-900 text-white font-semibold rounded"
              >
                Teach AI
              </button>
            </form>

            <div className="divide-y divide-slate-100 text-xs max-h-[420px] overflow-y-auto">
              {learningRules.map((rule) => (
                <div key={rule.ruleId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular uppercase font-bold text-slate-800">
                        {rule.ruleType.replace(/_/g, ' ')}
                      </span>
                      {rule.rejected && (
                        <span className="text-red-700 font-semibold uppercase text-[11px]">
                          Suppressed
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular text-slate-600 truncate">
                      {rule.matchKey} → {rule.targetValue}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = {
                        ...rule,
                        active: !rule.active,
                        updatedAt: new Date().toISOString(),
                      };
                      await saveManualLearningRule(activeDb, updated);
                      setLearningRules((prev) =>
                        prev.map((r) => (r.ruleId === rule.ruleId ? updated : r))
                      );
                    }}
                    className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
                      rule.active
                        ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                        : 'border-slate-200 text-slate-500 bg-slate-50'
                    }`}
                  >
                    {rule.active ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))}
              {learningRules.length === 0 && (
                <p className="py-8 text-center text-slate-500">
                  Admin approvals, overrides, and rejections automatically populate learned AI rules here.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiBlock({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone: 'green' | 'amber' | 'neutral';
}) {
  const colorClass =
    tone === 'green'
      ? 'text-emerald-700'
      : tone === 'amber'
      ? 'text-amber-700'
      : 'text-slate-900';

  return (
    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70">
      <div className={`text-xl font-bold font-mono-tabular ${colorClass}`}>{value}</div>
      <div className="text-xs font-semibold text-slate-800 mt-0.5">{label}</div>
      <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">{sub}</div>
    </div>
  );
}
