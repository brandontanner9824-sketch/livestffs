import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { getDefaultAiSettings } from './aiIntelligenceEngine';
import type {
  AiApprovalHistoryEntity,
  AiEngineSettingsEntity,
  AiIntelligenceReportEntity,
  AiLearningRuleEntity,
  AiRecommendationEntity,
} from '../types/aiIntelligence';

export async function fetchAiIntelligenceFromFirestore(db: Firestore): Promise<{
  recommendations: AiRecommendationEntity[];
  history: AiApprovalHistoryEntity[];
  learningRules: AiLearningRuleEntity[];
  reports: AiIntelligenceReportEntity[];
  settings: AiEngineSettingsEntity;
}> {
  const [recsSnap, histSnap, rulesSnap, repSnap, setSnap] = await Promise.all([
    getDocs(query(collection(db, 'aiRecommendations'), limit(400))).catch(() => null),
    getDocs(query(collection(db, 'aiApprovalHistory'), limit(250))).catch(() => null),
    getDocs(query(collection(db, 'aiLearningRules'), limit(300))).catch(() => null),
    getDocs(query(collection(db, 'aiReports'), limit(60))).catch(() => null),
    getDocs(query(collection(db, 'aiSettings'), limit(5))).catch(() => null),
  ]);

  const recommendations = recsSnap
    ? recsSnap.docs.map((d) => d.data() as AiRecommendationEntity)
    : [];
  const history = histSnap
    ? histSnap.docs
        .map((d) => d.data() as AiApprovalHistoryEntity)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];
  const learningRules = rulesSnap
    ? rulesSnap.docs.map((d) => d.data() as AiLearningRuleEntity)
    : [];
  const reports = repSnap
    ? repSnap.docs
        .map((d) => d.data() as AiIntelligenceReportEntity)
        .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
    : [];
  const settingsDoc = setSnap?.docs.find((d) => d.id === 'global')?.data() as
    | AiEngineSettingsEntity
    | undefined;

  return {
    recommendations,
    history,
    learningRules,
    reports,
    settings: settingsDoc || getDefaultAiSettings(),
  };
}

export async function saveAiEngineSettingsToFirestore(
  db: Firestore,
  settings: AiEngineSettingsEntity
): Promise<void> {
  await setDoc(doc(db, 'aiSettings', 'global'), {
    ...settings,
    settingId: 'global',
    updatedAt: new Date().toISOString(),
  });
}

export async function saveAiReportToFirestore(
  db: Firestore,
  report: AiIntelligenceReportEntity
): Promise<void> {
  await setDoc(doc(db, 'aiReports', report.reportId), report);
}

export async function persistRecommendationsQueueToFirestore(
  db: Firestore,
  recs: AiRecommendationEntity[]
): Promise<number> {
  let saved = 0;
  const chunkSize = 250;
  for (let i = 0; i < recs.length; i += chunkSize) {
    const chunk = recs.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const r of chunk) {
      batch.set(doc(db, 'aiRecommendations', r.recommendationId), r, { merge: true });
    }
    await batch.commit();
    saved += chunk.length;
  }
  return saved;
}

function getTargetCollectionName(
  targetType: AiRecommendationEntity['targetType'],
  productsCollection: string
): string {
  if (targetType === 'category') return 'categories';
  if (targetType === 'brand') return 'brands';
  return productsCollection || 'products';
}

export async function approveAndApplyRecommendation(params: {
  db: Firestore;
  productsCollection: string;
  recommendation: AiRecommendationEntity;
  actorUid: string;
  actorEmail: string;
  overridePatch?: Record<string, unknown>;
  autoApplied?: boolean;
  lockUpdatedFields?: boolean;
}): Promise<{
  updatedRec: AiRecommendationEntity;
  historyEntry: AiApprovalHistoryEntity;
  learnedRule?: AiLearningRuleEntity;
}> {
  const { db, productsCollection, recommendation, actorUid, actorEmail } = params;
  const now = new Date().toISOString();
  const finalPatch = params.overridePatch || recommendation.proposedPatch;
  const targetCol = getTargetCollectionName(recommendation.targetType, productsCollection);

  const batch = writeBatch(db);
  const productWritePayload: Record<string, unknown> = {
    ...finalPatch,
    updatedAt: serverTimestamp(),
  };

  if (params.lockUpdatedFields && recommendation.targetType === 'product') {
    productWritePayload.aiLockedFields = Object.keys(finalPatch);
  }

  batch.set(doc(db, targetCol, recommendation.targetId), productWritePayload, { merge: true });

  const nextStatus: AiRecommendationEntity['status'] = params.autoApplied ? 'auto_applied' : 'approved';
  const updatedRec: AiRecommendationEntity = {
    ...recommendation,
    proposedPatch: finalPatch,
    status: nextStatus,
    reviewedBy: actorEmail,
    updatedAt: now,
  };
  batch.set(doc(db, 'aiRecommendations', recommendation.recommendationId), updatedRec, {
    merge: true,
  });

  const historyEntry: AiApprovalHistoryEntity = {
    historyId: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    recommendationId: recommendation.recommendationId,
    targetId: recommendation.targetId,
    targetType: recommendation.targetType,
    module: recommendation.module,
    action: params.overridePatch
      ? 'manual_override'
      : params.autoApplied
      ? 'auto_applied'
      : 'approved',
    actorEmail,
    actorUid,
    note: params.overridePatch
      ? 'Admin edited AI proposal prior to commit (learned preference stored).'
      : params.autoApplied
      ? 'Auto-applied under low-risk formatting rule.'
      : 'Approved by Administrator.',
    appliedPatch: finalPatch,
    previousSnapshot: recommendation.previousSnapshot,
    createdAt: now,
  };
  batch.set(doc(db, 'aiApprovalHistory', historyEntry.historyId), historyEntry);

  let learnedRule: AiLearningRuleEntity | undefined;
  if (
    (recommendation.module === 'classification' || recommendation.module === 'category_fix') &&
    typeof finalPatch.categoryName === 'string' &&
    finalPatch.categoryName.trim()
  ) {
    learnedRule = {
      ruleId: `rule_cat_${recommendation.targetId.slice(0, 48)}_${Date.now()}`,
      ruleType: 'category_mapping',
      matchKey: recommendation.targetName.toLowerCase().slice(0, 200),
      targetValue: String(finalPatch.categoryName),
      language: recommendation.language,
      confidenceBoost: params.overridePatch ? 15 : 8,
      rejected: false,
      sourceRecommendationId: recommendation.recommendationId,
      createdBy: actorEmail,
      hitCount: 1,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(doc(db, 'aiLearningRules', learnedRule.ruleId), learnedRule);
  }

  await batch.commit();
  return { updatedRec, historyEntry, learnedRule };
}

export async function rejectAndLearnRecommendation(params: {
  db: Firestore;
  recommendation: AiRecommendationEntity;
  actorUid: string;
  actorEmail: string;
  reason: string;
}): Promise<{
  updatedRec: AiRecommendationEntity;
  historyEntry: AiApprovalHistoryEntity;
  learnedRule: AiLearningRuleEntity;
}> {
  const { db, recommendation, actorUid, actorEmail, reason } = params;
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  const updatedRec: AiRecommendationEntity = {
    ...recommendation,
    status: 'rejected',
    reviewedBy: actorEmail,
    rejectionReason: reason || 'Rejected by Administrator',
    updatedAt: now,
  };
  batch.set(doc(db, 'aiRecommendations', recommendation.recommendationId), updatedRec, {
    merge: true,
  });

  const historyEntry: AiApprovalHistoryEntity = {
    historyId: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    recommendationId: recommendation.recommendationId,
    targetId: recommendation.targetId,
    targetType: recommendation.targetType,
    module: recommendation.module,
    action: 'rejected',
    actorEmail,
    actorUid,
    note: reason || 'Rejected by Administrator',
    appliedPatch: {},
    previousSnapshot: recommendation.previousSnapshot,
    createdAt: now,
  };
  batch.set(doc(db, 'aiApprovalHistory', historyEntry.historyId), historyEntry);

  const learnedRule: AiLearningRuleEntity = {
    ruleId: `rule_rej_${recommendation.targetId.slice(0, 40)}_${recommendation.module}`,
    ruleType: 'rejected_suggestion',
    matchKey: `${recommendation.targetId}::${recommendation.module}`.toLowerCase(),
    targetValue: reason || 'Admin rejected proposal',
    language: recommendation.language,
    confidenceBoost: -100,
    rejected: true,
    sourceRecommendationId: recommendation.recommendationId,
    createdBy: actorEmail,
    hitCount: 1,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  batch.set(doc(db, 'aiLearningRules', learnedRule.ruleId), learnedRule, { merge: true });

  await batch.commit();
  return { updatedRec, historyEntry, learnedRule };
}

export async function revertHistoryAction(params: {
  db: Firestore;
  productsCollection: string;
  historyEntry: AiApprovalHistoryEntity;
  actorUid: string;
  actorEmail: string;
}): Promise<AiApprovalHistoryEntity> {
  const { db, productsCollection, historyEntry, actorUid, actorEmail } = params;
  const now = new Date().toISOString();
  const targetCol = getTargetCollectionName(historyEntry.targetType, productsCollection);
  const batch = writeBatch(db);

  if (Object.keys(historyEntry.previousSnapshot).length > 0) {
    batch.set(
      doc(db, targetCol, historyEntry.targetId),
      { ...historyEntry.previousSnapshot, updatedAt: serverTimestamp() },
      { merge: true }
    );
  }

  batch.set(
    doc(db, 'aiRecommendations', historyEntry.recommendationId),
    { status: 'reverted', reviewedBy: actorEmail, updatedAt: now },
    { merge: true }
  );

  const revertEntry: AiApprovalHistoryEntity = {
    historyId: `hist_rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    recommendationId: historyEntry.recommendationId,
    targetId: historyEntry.targetId,
    targetType: historyEntry.targetType,
    module: historyEntry.module,
    action: 'reverted',
    actorEmail,
    actorUid,
    note: `Reverted change from ${historyEntry.historyId}`,
    appliedPatch: historyEntry.previousSnapshot,
    previousSnapshot: historyEntry.appliedPatch,
    createdAt: now,
  };
  batch.set(doc(db, 'aiApprovalHistory', revertEntry.historyId), revertEntry);
  await batch.commit();
  return revertEntry;
}

export async function saveManualLearningRule(
  db: Firestore,
  rule: AiLearningRuleEntity
): Promise<void> {
  await setDoc(doc(db, 'aiLearningRules', rule.ruleId), rule, { merge: true });
}
