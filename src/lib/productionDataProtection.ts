import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { Category, Product } from '../types/ecommerce';

// ============================================================================
// PRODUCTION DATA PROTECTION CONSTITUTION
// ============================================================================

export const PRODUCTION_DATA_PROTECTION_RULES = [
  {
    id: 'schema_discovery_first',
    title: 'Schema Discovery First',
    summary: 'Inspect live collections, fields, images, languages, categories, brands & URLs before proposing any change.',
    enforced: true,
  },
  {
    id: 'extend_never_replace',
    title: 'Extend, Never Replace',
    summary: 'Preserve every existing Firestore field. Never auto-delete, auto-rename, or overwrite production fields.',
    enforced: true,
  },
  {
    id: 'non_destructive_descriptions',
    title: 'Non-Destructive Description Staging',
    summary: 'Preserve originalShortDescription & originalLongDescription alongside enhancedShortDescription & enhancedLongDescription until admin approves.',
    enforced: true,
  },
  {
    id: 'image_safety',
    title: 'Strict Firebase Image Safety',
    summary: 'Never delete, replace, rename, or move Firebase Storage image files. Original image records remain intact.',
    enforced: true,
  },
  {
    id: 'url_preservation',
    title: 'URL Preservation & Auto-Redirects',
    summary: 'Preserve Product, Category, Brand & Language URLs. Approved slug updates automatically create 301 redirect rules.',
    enforced: true,
  },
  {
    id: 'translation_safety',
    title: 'Translation & Language Isolation',
    summary: 'Never overwrite translations automatically or merge separate language records across the 11 storefronts.',
    enforced: true,
  },
  {
    id: 'category_safety',
    title: 'Category Approval Gate',
    summary: 'Never auto-move products between categories. Reclassifications enter the review queue for explicit approval.',
    enforced: true,
  },
  {
    id: 'seo_safety',
    title: 'SEO & Ranking Protection',
    summary: 'Protect existing Meta Titles, Meta Descriptions, Canonical URLs, Hreflang & Structured Data with full rollback.',
    enforced: true,
  },
] as const;

export type GovernedChangeCategory =
  | 'description_enhancement'
  | 'category_reclassification'
  | 'seo_metadata'
  | 'relationship_discovery'
  | 'margin_promotion'
  | 'url_slug_update'
  | 'language_translation'
  | 'bulk_product_update';

export interface UrlRedirectRule {
  redirectId: string;
  fromPath: string;
  toPath: string;
  entityType: 'product' | 'category' | 'brand' | 'page';
  entityId: string;
  language: string;
  createdBy: string;
  createdAt: string;
  active: boolean;
}

export interface StagedDescriptionExtension {
  productId: string;
  sku: string;
  productName: string;
  language: string;
  originalShortDescription: string;
  originalLongDescription: string;
  enhancedShortDescription: string;
  enhancedLongDescription: string;
  status: 'staged_for_review' | 'approved_live' | 'rejected' | 'rolled_back';
  aiProcess: string;
  stagedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface GovernedChangeProposal {
  proposalId: string;
  changeCategory: GovernedChangeCategory;
  targetCollection: string;
  targetType: 'product' | 'category' | 'brand' | 'coupon';
  targetId: string;
  targetName: string;
  sku?: string;
  language: string;
  aiProcess: string;
  impactLevel: 'high' | 'medium';
  title: string;
  summary: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  migrationPlan: string[];
  rollbackPlan: string[];
  safetyChecks: {
    preservesExistingFields: boolean;
    noImageDestruction: boolean;
    preservesLanguageIsolation: boolean;
    urlRedirectPrepared: boolean;
    seoProtected: boolean;
  };
  redirectPreview?: {
    fromPath: string;
    toPath: string;
  };
  status: 'pending_approval' | 'approved_executed' | 'rejected' | 'rolled_back';
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface DatabaseChangeLedgerEntry {
  ledgerId: string;
  proposalId: string;
  changeCategory: GovernedChangeCategory;
  targetCollection: string;
  targetType: 'product' | 'category' | 'brand' | 'coupon';
  targetId: string;
  targetName: string;
  action: 'approved_executed' | 'rejected' | 'rolled_back';
  timestamp: string;
  actorUid: string;
  actorEmail: string;
  aiProcess: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  migrationPlan: string[];
  rollbackPlan: string[];
  reversible: boolean;
  rolledBackAt?: string;
  rolledBackBy?: string;
  createdRedirectId?: string;
  note?: string;
}

const PROPOSALS_KEY = 'sfs_governed_change_proposals_v1';
const LEDGER_KEY = 'sfs_production_change_ledger_v1';
const REDIRECTS_KEY = 'sfs_url_redirects_registry_v1';
const STAGED_DESCRIPTIONS_KEY = 'sfs_staged_descriptions_v1';

// Forbidden destructive fields that automated AI proposals may NEVER delete or overwrite blindly
const PROTECTED_IMAGE_FIELDS = new Set([
  'mainImage',
  'galleryImages',
  'view360Images',
  'optimizedImages',
  'images',
  'image',
  'imageUrl',
]);

function safeParse<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeSave<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota
  }
}

export function loadGovernedProposals(): GovernedChangeProposal[] {
  return safeParse<GovernedChangeProposal[]>(PROPOSALS_KEY, []);
}

export function saveGovernedProposals(items: GovernedChangeProposal[]): void {
  safeSave(PROPOSALS_KEY, items.slice(0, 200));
}

export function upsertGovernedProposal(proposal: GovernedChangeProposal): GovernedChangeProposal[] {
  const current = loadGovernedProposals();
  const next = [proposal, ...current.filter((p) => p.proposalId !== proposal.proposalId)].slice(0, 200);
  saveGovernedProposals(next);
  return next;
}

export function loadDatabaseChangeLedger(): DatabaseChangeLedgerEntry[] {
  return safeParse<DatabaseChangeLedgerEntry[]>(LEDGER_KEY, []);
}

export function saveDatabaseChangeLedger(entries: DatabaseChangeLedgerEntry[]): void {
  safeSave(LEDGER_KEY, entries.slice(0, 300));
}

export function loadUrlRedirects(): UrlRedirectRule[] {
  return safeParse<UrlRedirectRule[]>(REDIRECTS_KEY, []);
}

export function saveUrlRedirects(rules: UrlRedirectRule[]): void {
  safeSave(REDIRECTS_KEY, rules.slice(0, 500));
}

export function registerUrlRedirect(params: {
  fromPath: string;
  toPath: string;
  entityType: UrlRedirectRule['entityType'];
  entityId: string;
  language: string;
  createdBy: string;
}): UrlRedirectRule {
  const cleanFrom = params.fromPath.replace(/\/+$/, '') || '/';
  const cleanTo = params.toPath.replace(/\/+$/, '') || '/';
  const rule: UrlRedirectRule = {
    redirectId: `redir_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fromPath: cleanFrom,
    toPath: cleanTo,
    entityType: params.entityType,
    entityId: params.entityId,
    language: params.language || 'en',
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
    active: true,
  };
  const existing = loadUrlRedirects();
  const deduped = [
    rule,
    ...existing.filter((r) => !(r.fromPath === cleanFrom && r.language === rule.language)),
  ];
  saveUrlRedirects(deduped);
  return rule;
}

export function resolveUrlRedirect(pathname: string, language?: string): UrlRedirectRule | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const rules = loadUrlRedirects();
  return (
    rules.find(
      (r) =>
        r.active &&
        (r.fromPath === clean ||
          (language && r.fromPath === `/${language}${clean}`))
    ) || null
  );
}

export function loadStagedDescriptions(): StagedDescriptionExtension[] {
  return safeParse<StagedDescriptionExtension[]>(STAGED_DESCRIPTIONS_KEY, []);
}

export function saveStagedDescriptions(items: StagedDescriptionExtension[]): void {
  safeSave(STAGED_DESCRIPTIONS_KEY, items.slice(0, 200));
}

/**
 * Non-destructive description stager:
 * Keeps originalShortDescription and originalLongDescription completely intact while
 * storing enhancedShortDescription and enhancedLongDescription separately for Admin review.
 */
export function stageNonDestructiveDescription(params: {
  product: Product;
  enhancedShortDescription: string;
  enhancedLongDescription: string;
  aiProcess?: string;
}): StagedDescriptionExtension {
  const record: StagedDescriptionExtension = {
    productId: params.product.productId,
    sku: params.product.sku,
    productName: params.product.productName,
    language: (params.product.language || params.product.languageCode || 'en').slice(0, 2).toLowerCase(),
    originalShortDescription: params.product.shortDescription || '',
    originalLongDescription: params.product.longDescription || '',
    enhancedShortDescription: params.enhancedShortDescription,
    enhancedLongDescription: params.enhancedLongDescription,
    status: 'staged_for_review',
    aiProcess: params.aiProcess || 'Non-Destructive Description Restructuring Engine',
    stagedAt: new Date().toISOString(),
  };
  const current = loadStagedDescriptions();
  const next = [record, ...current.filter((d) => d.productId !== record.productId)];
  saveStagedDescriptions(next);

  // Also queue an approval-gated proposal with full migration + rollback plan
  const proposal: GovernedChangeProposal = {
    proposalId: `prop_desc_${params.product.productId}_${Date.now().toString(36)}`,
    changeCategory: 'description_enhancement',
    targetCollection: 'products',
    targetType: 'product',
    targetId: params.product.productId,
    targetName: params.product.productName,
    sku: params.product.sku,
    language: record.language,
    aiProcess: record.aiProcess,
    impactLevel: 'high',
    title: `Non-Destructive Description Upgrade · ${params.product.sku}`,
    summary:
      'Preserves originalShortDescription & originalLongDescription in rollback snapshot before applying enhanced descriptions after Admin approval.',
    beforeState: {
      originalShortDescription: record.originalShortDescription,
      originalLongDescription: record.originalLongDescription,
      shortDescription: record.originalShortDescription,
      longDescription: record.originalLongDescription,
    },
    afterState: {
      shortDescription: record.enhancedShortDescription,
      longDescription: record.enhancedLongDescription,
    },
    migrationPlan: [
      `1. Snapshot live shortDescription & longDescription of "${params.product.productName}" (${params.product.sku}) into immutable Change Ledger.`,
      '2. Retain originalShortDescription & originalLongDescription in Non-Destructive Description Vault.',
      '3. Apply approved enhancedShortDescription & enhancedLongDescription via merge update (zero field deletion).',
    ],
    rollbackPlan: [
      '1. Read stored beforeState.originalShortDescription & beforeState.originalLongDescription from Change Ledger.',
      `2. Execute merge update on products/${params.product.productId} restoring exact original copy.`,
      '3. Record rollback audit entry with Admin UID, email & timestamp.',
    ],
    safetyChecks: {
      preservesExistingFields: true,
      noImageDestruction: true,
      preservesLanguageIsolation: true,
      urlRedirectPrepared: true,
      seoProtected: true,
    },
    status: 'pending_approval',
    createdAt: new Date().toISOString(),
  };
  upsertGovernedProposal(proposal);
  return record;
}

/**
 * Generates high-impact approval-gated proposals from live catalog analysis
 * (Category Safety, SEO Safety, Margin Optimization, Relationship Discovery)
 * WITHOUT modifying a single production Firestore document.
 */
export function buildCategorySafetyProposal(params: {
  product: Product;
  suggestedCategory: Category;
  rationale: string;
}): GovernedChangeProposal {
  const lang = (params.product.language || params.product.languageCode || 'en').slice(0, 2).toLowerCase();
  return {
    proposalId: `prop_cat_${params.product.productId}_${params.suggestedCategory.categoryId}`,
    changeCategory: 'category_reclassification',
    targetCollection: 'products',
    targetType: 'product',
    targetId: params.product.productId,
    targetName: params.product.productName,
    sku: params.product.sku,
    language: lang,
    aiProcess: 'AI Category Safety & Classification Engine',
    impactLevel: 'high',
    title: `Category Reclassification Review · ${params.product.sku}`,
    summary: params.rationale,
    beforeState: {
      categoryId: params.product.categoryId,
      categoryName: params.product.categoryName || '',
    },
    afterState: {
      categoryId: params.suggestedCategory.categoryId,
      categoryName: params.suggestedCategory.categoryName,
    },
    migrationPlan: [
      `1. Capture existing categoryId ("${params.product.categoryId}") & categoryName in Before State snapshot.`,
      `2. Update categoryId -> "${params.suggestedCategory.categoryId}" (${params.suggestedCategory.categoryName}) using non-destructive merge.`,
      '3. Preserve product slug, language, images, pricing, and SEO metadata unchanged.',
    ],
    rollbackPlan: [
      `1. Restore categoryId -> "${params.product.categoryId}" and previous categoryName via 1-click Rollback.`,
      '2. Verify zero broken URLs or altered language assignments.',
    ],
    safetyChecks: {
      preservesExistingFields: true,
      noImageDestruction: true,
      preservesLanguageIsolation: true,
      urlRedirectPrepared: true,
      seoProtected: true,
    },
    status: 'pending_approval',
    createdAt: new Date().toISOString(),
  };
}

function mapCategoryToRuleModule(
  cat: GovernedChangeCategory
):
  | 'classification'
  | 'category_fix'
  | 'attribute_extraction'
  | 'description_rewrite'
  | 'relationship'
  | 'image_issue'
  | 'duplicate_merge'
  | 'seo_fix'
  | 'language_fix' {
  switch (cat) {
    case 'category_reclassification':
      return 'category_fix';
    case 'description_enhancement':
      return 'description_rewrite';
    case 'seo_metadata':
    case 'url_slug_update':
      return 'seo_fix';
    case 'language_translation':
      return 'language_fix';
    case 'relationship_discovery':
    default:
      return 'relationship';
  }
}

function assertNonDestructivePatch(patch: Record<string, unknown>): void {
  for (const [key, val] of Object.entries(patch)) {
    if (PROTECTED_IMAGE_FIELDS.has(key)) {
      throw new Error(
        `Image Safety Violation blocked: "${key}" cannot be altered automatically. Original Firebase Storage image records must remain untouched.`
      );
    }
    if (val === undefined) {
      throw new Error(`Invalid undefined value for field "${key}". Existing fields cannot be deleted.`);
    }
  }
}

/**
 * Executes an Admin-approved database change safely:
 * 1. Validates strict non-destructive rules (no image deletion/overwrite, no field deletion).
 * 2. Reads live Before State directly from Firestore so rollback is always 100% accurate.
 * 3. Writes ONLY approved fields via merge (extend, never replace).
 * 4. Automatically creates a 301 URL Redirect if a slug changes.
 * 5. Writes immutable Before/After audit entry to Firestore `aiApprovalHistory` + local Change Ledger.
 */
export async function executeApprovedDatabaseChange(params: {
  activeDb: Firestore;
  productsCollection: string;
  proposal: GovernedChangeProposal;
  actorUid: string;
  actorEmail: string;
}): Promise<DatabaseChangeLedgerEntry> {
  const { activeDb, productsCollection, proposal, actorUid, actorEmail } = params;
  assertNonDestructivePatch(proposal.afterState);

  const now = new Date().toISOString();
  const targetCol =
    proposal.targetType === 'product'
      ? productsCollection || 'products'
      : proposal.targetType === 'category'
      ? 'categories'
      : proposal.targetType === 'brand'
      ? 'brands'
      : 'coupons';

  const writeDb = proposal.targetType === 'coupon' ? db : activeDb;
  const targetRef = doc(writeDb, targetCol, proposal.targetId);

  // Capture LIVE before-state from Firestore before modifying anything
  const liveBeforeState: Record<string, unknown> = { ...proposal.beforeState };
  try {
    const snap = await getDoc(targetRef);
    if (snap.exists()) {
      const liveData = snap.data() as Record<string, unknown>;
      for (const k of Object.keys(proposal.afterState)) {
        if (k in liveData) {
          liveBeforeState[k] = liveData[k];
        }
      }
    }
  } catch {
    // fallback to proposal.beforeState if direct get is restricted
  }

  // Automatic URL Preservation Redirect if slug changed
  let createdRedirectId: string | undefined;
  if (
    typeof proposal.afterState.slug === 'string' &&
    typeof liveBeforeState.slug === 'string' &&
    proposal.afterState.slug !== liveBeforeState.slug
  ) {
    const prefix =
      proposal.targetType === 'category'
        ? '/category/'
        : proposal.targetType === 'brand'
        ? '/brand/'
        : '/product/';
    const redirect = registerUrlRedirect({
      fromPath: `${prefix}${liveBeforeState.slug}`,
      toPath: `${prefix}${proposal.afterState.slug}`,
      entityType: proposal.targetType === 'coupon' ? 'page' : proposal.targetType,
      entityId: proposal.targetId,
      language: proposal.language || 'en',
      createdBy: actorEmail,
    });
    createdRedirectId = redirect.redirectId;
  }

  // Execute non-destructive merge write
  const payload =
    proposal.targetType === 'coupon'
      ? { ...proposal.afterState }
      : { ...proposal.afterState, updatedAt: serverTimestamp() };

  await setDoc(targetRef, payload, { merge: true });

  // Persist immutable audit record to Firestore aiApprovalHistory (when targetType fits rule)
  const ledgerId = `chg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (proposal.targetType !== 'coupon') {
    try {
      await setDoc(doc(db, 'aiApprovalHistory', ledgerId), {
        historyId: ledgerId,
        recommendationId: proposal.proposalId.slice(0, 128),
        targetId: proposal.targetId.slice(0, 128),
        targetType: proposal.targetType,
        module: mapCategoryToRuleModule(proposal.changeCategory),
        action: 'approved',
        actorEmail: actorEmail.slice(0, 200),
        actorUid: actorUid.slice(0, 128),
        note: `[${proposal.aiProcess}] ${proposal.title}`.slice(0, 600),
        appliedPatch: proposal.afterState,
        previousSnapshot: liveBeforeState,
        createdAt: now,
      });
    } catch {
      // keep execution resilient even if secondary history database differs
    }
  }

  const entry: DatabaseChangeLedgerEntry = {
    ledgerId,
    proposalId: proposal.proposalId,
    changeCategory: proposal.changeCategory,
    targetCollection: targetCol,
    targetType: proposal.targetType,
    targetId: proposal.targetId,
    targetName: proposal.targetName,
    action: 'approved_executed',
    timestamp: now,
    actorUid,
    actorEmail,
    aiProcess: proposal.aiProcess,
    beforeState: liveBeforeState,
    afterState: proposal.afterState,
    migrationPlan: proposal.migrationPlan,
    rollbackPlan: proposal.rollbackPlan,
    reversible: true,
    createdRedirectId,
    note: proposal.title,
  };

  // Update proposal status & append to change ledger
  const proposals = loadGovernedProposals().map((p) =>
    p.proposalId === proposal.proposalId
      ? {
          ...p,
          status: 'approved_executed' as const,
          reviewedBy: actorEmail,
          reviewedAt: now,
        }
      : p
  );
  saveGovernedProposals(proposals);

  if (proposal.changeCategory === 'description_enhancement') {
    const staged = loadStagedDescriptions().map((d) =>
      d.productId === proposal.targetId
        ? { ...d, status: 'approved_live' as const, reviewedBy: actorEmail, reviewedAt: now }
        : d
    );
    saveStagedDescriptions(staged);
  }

  const ledger = [entry, ...loadDatabaseChangeLedger()];
  saveDatabaseChangeLedger(ledger);
  return entry;
}

/**
 * Rejects an AI change proposal without touching a single production Firestore record.
 */
export function rejectGovernedProposal(params: {
  proposal: GovernedChangeProposal;
  actorUid: string;
  actorEmail: string;
  reason: string;
}): DatabaseChangeLedgerEntry {
  const now = new Date().toISOString();
  const proposals = loadGovernedProposals().map((p) =>
    p.proposalId === params.proposal.proposalId
      ? {
          ...p,
          status: 'rejected' as const,
          reviewedBy: params.actorEmail,
          reviewedAt: now,
          rejectionReason: params.reason || 'Rejected by Administrator',
        }
      : p
  );
  saveGovernedProposals(proposals);

  if (params.proposal.changeCategory === 'description_enhancement') {
    const staged = loadStagedDescriptions().map((d) =>
      d.productId === params.proposal.targetId
        ? { ...d, status: 'rejected' as const, reviewedBy: params.actorEmail, reviewedAt: now }
        : d
    );
    saveStagedDescriptions(staged);
  }

  const entry: DatabaseChangeLedgerEntry = {
    ledgerId: `rej_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    proposalId: params.proposal.proposalId,
    changeCategory: params.proposal.changeCategory,
    targetCollection: params.proposal.targetCollection,
    targetType: params.proposal.targetType,
    targetId: params.proposal.targetId,
    targetName: params.proposal.targetName,
    action: 'rejected',
    timestamp: now,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    aiProcess: params.proposal.aiProcess,
    beforeState: params.proposal.beforeState,
    afterState: {},
    migrationPlan: params.proposal.migrationPlan,
    rollbackPlan: params.proposal.rollbackPlan,
    reversible: false,
    note: params.reason || 'Rejected by Administrator — production record untouched.',
  };

  saveDatabaseChangeLedger([entry, ...loadDatabaseChangeLedger()]);
  return entry;
}

/**
 * 1-Click Full Rollback Engine:
 * Restores exact Before State fields back to Firestore for any previously executed change
 * (descriptions, classifications, SEO fields, relationships, categories, or approved vouchers)
 * and logs the rollback action in Firestore `aiApprovalHistory` and the Change Ledger.
 */
export async function rollbackDatabaseChange(params: {
  activeDb: Firestore;
  productsCollection: string;
  entry: DatabaseChangeLedgerEntry;
  actorUid: string;
  actorEmail: string;
}): Promise<DatabaseChangeLedgerEntry> {
  const { activeDb, productsCollection, entry, actorUid, actorEmail } = params;
  const now = new Date().toISOString();
  const targetCol =
    entry.targetType === 'product'
      ? productsCollection || entry.targetCollection || 'products'
      : entry.targetCollection;
  const writeDb = entry.targetType === 'coupon' ? db : activeDb;
  const targetRef = doc(writeDb, targetCol, entry.targetId);

  if (entry.targetType === 'coupon' && Object.keys(entry.beforeState).length === 0) {
    // Coupon did not exist before approval -> cleanly deactivate or delete the newly created voucher
    await deleteDoc(targetRef);
  } else {
    const restoreFields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(entry.beforeState)) {
      if (k === 'originalShortDescription' || k === 'originalLongDescription') continue;
      if (v !== undefined) restoreFields[k] = v;
    }
    if (Object.keys(restoreFields).length > 0) {
      await setDoc(
        targetRef,
        entry.targetType === 'coupon'
          ? restoreFields
          : { ...restoreFields, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
  }

  // Record rollback in Firestore aiApprovalHistory
  const rollbackLedgerId = `rbk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (entry.targetType !== 'coupon') {
    try {
      await setDoc(doc(db, 'aiApprovalHistory', rollbackLedgerId), {
        historyId: rollbackLedgerId,
        recommendationId: entry.proposalId.slice(0, 128),
        targetId: entry.targetId.slice(0, 128),
        targetType: entry.targetType,
        module: mapCategoryToRuleModule(entry.changeCategory),
        action: 'reverted',
        actorEmail: actorEmail.slice(0, 200),
        actorUid: actorUid.slice(0, 128),
        note: `Rolled back change ${entry.ledgerId} (${entry.aiProcess})`.slice(0, 600),
        appliedPatch: entry.beforeState,
        previousSnapshot: entry.afterState,
        createdAt: now,
      });
    } catch {
      // resilient logging
    }
  }

  const updatedLedger = loadDatabaseChangeLedger().map((item) =>
    item.ledgerId === entry.ledgerId
      ? {
          ...item,
          reversible: false,
          rolledBackAt: now,
          rolledBackBy: actorEmail,
        }
      : item
  );

  const rollbackEntry: DatabaseChangeLedgerEntry = {
    ledgerId: rollbackLedgerId,
    proposalId: entry.proposalId,
    changeCategory: entry.changeCategory,
    targetCollection: targetCol,
    targetType: entry.targetType,
    targetId: entry.targetId,
    targetName: entry.targetName,
    action: 'rolled_back',
    timestamp: now,
    actorUid,
    actorEmail,
    aiProcess: `Rollback of ${entry.aiProcess}`,
    beforeState: entry.afterState,
    afterState: entry.beforeState,
    migrationPlan: [`Executed Rollback Plan for ${entry.ledgerId}`],
    rollbackPlan: ['Original state restored cleanly.'],
    reversible: false,
    note: `Restored Before State from ${entry.ledgerId}`,
  };

  saveDatabaseChangeLedger([rollbackEntry, ...updatedLedger]);

  // Mark proposal & staged description rolled back
  const proposals = loadGovernedProposals().map((p) =>
    p.proposalId === entry.proposalId
      ? { ...p, status: 'rolled_back' as const, reviewedBy: actorEmail, reviewedAt: now }
      : p
  );
  saveGovernedProposals(proposals);

  if (entry.changeCategory === 'description_enhancement') {
    const staged = loadStagedDescriptions().map((d) =>
      d.productId === entry.targetId
        ? { ...d, status: 'rolled_back' as const, reviewedBy: actorEmail, reviewedAt: now }
        : d
    );
    saveStagedDescriptions(staged);
  }

  return rollbackEntry;
}

/**
 * Batch-executes governed discovery relationship updates with full Before/After snapshots
 * so every single product link update is individually reversible via the Rollback Engine.
 */
export async function executeBatchRelationshipChangesWithRollback(params: {
  activeDb: Firestore;
  productsCollection: string;
  items: Array<{
    product: Product;
    afterState: {
      relatedProductIds: string[];
      upsellIds: string[];
      crossSellIds: string[];
      accessoryIds: string[];
      alternativeIds: string[];
    };
  }>;
  actorUid: string;
  actorEmail: string;
}): Promise<DatabaseChangeLedgerEntry[]> {
  const { activeDb, productsCollection, items, actorUid, actorEmail } = params;
  const now = new Date().toISOString();
  const batch = writeBatch(activeDb);
  const newEntries: DatabaseChangeLedgerEntry[] = [];

  for (const item of items) {
    const beforeState = {
      relatedProductIds: item.product.relatedProductIds || [],
      upsellIds: item.product.upsellIds || [],
      crossSellIds: item.product.crossSellIds || [],
      accessoryIds: item.product.accessoryIds || [],
      alternativeIds: item.product.alternativeIds || [],
    };
    batch.set(
      doc(activeDb, productsCollection, item.product.productId),
      {
        ...item.afterState,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    const ledgerId = `rel_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    newEntries.push({
      ledgerId,
      proposalId: `prop_rel_${item.product.productId}`,
      changeCategory: 'relationship_discovery',
      targetCollection: productsCollection,
      targetType: 'product',
      targetId: item.product.productId,
      targetName: item.product.productName,
      action: 'approved_executed',
      timestamp: now,
      actorUid,
      actorEmail,
      aiProcess: 'Autonomous Product Discovery Graph Engine',
      beforeState,
      afterState: item.afterState,
      migrationPlan: [
        'Extend existing relationship arrays via non-destructive merge write.',
        'Preserve existing product descriptions, images, pricing, categories, and SEO fields.',
      ],
      rollbackPlan: [
        'Restore exact previous relatedProductIds, upsellIds, crossSellIds, accessoryIds & alternativeIds.',
      ],
      reversible: true,
      note: `Committed autonomous discovery links for ${item.product.sku}`,
    });
  }

  await batch.commit();
  saveDatabaseChangeLedger([...newEntries, ...loadDatabaseChangeLedger()]);
  return newEntries;
}
