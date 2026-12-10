import { useState } from 'react';
import {
  Box,
  Check,
  ChevronDown,
  Gauge,
  Layers,
  Package,
  Ruler,
  Scale,
  ShieldCheck,
  Truck,
  Zap,
} from 'lucide-react';
import {
  getDescriptionLabels,
  type ManagedProductDescription,
  type ProductHighlightCardItem,
} from '../lib/productDescriptionEngine';

function highlightIcon(cat: ProductHighlightCardItem['category']) {
  switch (cat) {
    case 'weight':
      return Scale;
    case 'dimensions':
      return Ruler;
    case 'capacity':
      return Box;
    case 'power':
      return Zap;
    case 'speed':
    case 'performance':
    case 'range':
    case 'operating_limits':
      return Gauge;
    case 'material':
      return Layers;
    case 'warranty':
      return ShieldCheck;
    default:
      return Package;
  }
}

/**
 * 1. SHORT DESCRIPTION BUYING SUMMARY (Displayed near Add To Cart)
 * Never raw text — always a structured buying summary with overview, features,
 * quick specs, package summary, warranty, and purchase info.
 */
export function ShortDescriptionBuyingSummary({
  managed,
  compact = false,
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
}) {
  const labels = getDescriptionLabels(managed.language);
  const bs = managed.buyingSummary;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5 text-xs">
      {/* Product Summary */}
      <div className="space-y-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {labels.shortHeadings.summary}
        </div>
        <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
          {bs.productSummary}
        </p>
      </div>

      {/* Key Features */}
      {bs.keyFeatures.length > 0 && (
        <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {labels.shortHeadings.features}
          </div>
          <ul
            className={`grid gap-1.5 text-slate-700 ${
              compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {bs.keyFeatures.map((feat, idx) => (
              <li key={idx} className="flex items-start gap-1.5 leading-snug">
                <Check className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Quick Specification Highlights Table */}
      {bs.quickSpecs.length > 0 && (
        <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {labels.shortHeadings.quickSpecs}
          </div>
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto touch-scroll-x">
            <table className="w-full min-w-[260px] text-left border-collapse text-xs sm:text-sm">
              <tbody className="divide-y divide-slate-100">
                {bs.quickSpecs.map((spec) => (
                  <tr key={spec.label}>
                    <th className="py-2 px-3 font-medium text-slate-600 bg-slate-50/70 w-2/5">
                      {spec.label}
                    </th>
                    <td className="py-2 px-3 text-slate-900 font-mono-tabular">
                      {spec.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Package Includes & Warranty & Purchase Info */}
      <div
        className={`pt-2.5 border-t border-slate-200/80 grid gap-3 ${
          compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {bs.packageIncludesSummary.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {labels.shortHeadings.packageIncludes}
            </div>
            <ul className="space-y-0.5 text-slate-700">
              {bs.packageIncludesSummary.map((item, idx) => (
                <li key={idx} className="leading-snug">
                  • {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {labels.shortHeadings.warranty}
            </div>
            <p className="text-slate-700 mt-0.5 leading-snug">{bs.warrantySummary}</p>
          </div>
          {bs.purchaseInformation.length > 0 && (
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {labels.shortHeadings.purchaseInfo}
              </div>
              <p className="text-slate-600 mt-0.5 leading-snug">
                {bs.purchaseInformation.join(' · ')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Compatibility & Important Notes */}
      {(bs.compatibilitySummary || bs.importantNotes.length > 0) && (
        <div className="pt-2 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-600">
          {bs.compatibilitySummary && (
            <p>
              <strong className="text-slate-800">{labels.shortHeadings.compatibility}:</strong>{' '}
              {bs.compatibilitySummary}
            </p>
          )}
          {bs.importantNotes.map((note, idx) => (
            <p key={idx}>• {note}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 2. PRODUCT HIGHLIGHT CARDS (Visual factual spec cards built from Firestore)
 */
export function ProductHighlightCardsGrid({
  managed,
  compact = false,
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
}) {
  if (managed.highlightCards.length === 0) return null;

  return (
    <div
      className={`grid gap-3 ${
        compact
          ? 'grid-cols-2'
          : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
      }`}
    >
      {managed.highlightCards.map((card) => {
        const Icon = highlightIcon(card.category);
        return (
          <div
            key={card.id}
            className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-start gap-2.5"
          >
            <Icon className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                {card.label}
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 font-mono-tabular mt-0.5 break-words">
                {card.value}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * 3. MANDATORY 10-SECTION LONG DESCRIPTION (Mobile-first expandable structured blocks)
 */
export function LongDescriptionTenSections({
  managed,
  compact = false,
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
}) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    managed.longSections.slice(0, 3).forEach((s) => {
      initial[s.id] = true;
    });
    return initial;
  });

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    managed.longSections.forEach((s) => {
      all[s.id] = true;
    });
    setOpenSections(all);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          {managed.longSections.length} structured sections · Tap to expand on mobile
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() => setOpenSections({})}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Collapse
          </button>
        </div>
      </div>

      <div
        className={`grid gap-3 sm:gap-4 ${
          compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {managed.longSections.map((sec) => {
          const isOpen = Boolean(openSections[sec.id]);
          return (
            <article
              key={sec.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpenSections((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                }
                className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 text-left bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-blue-600 shrink-0">
                    {String(sec.sectionNumber).padStart(2, '0')}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    {sec.title}
                  </h3>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="p-4 sm:p-5 space-y-3 border-t border-slate-100">
                  {sec.paragraphs.map((p, i) => (
                    <p key={i} className="text-sm text-slate-700 leading-relaxed">
                      {p}
                    </p>
                  ))}

                  {sec.bullets.length > 0 && (
                    <ul className="space-y-2 text-sm text-slate-700">
                      {sec.bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-2 leading-snug">
                          <Check className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {sec.keyValues && sec.keyValues.length > 0 && (
                    <div className="overflow-x-auto touch-scroll-x border border-slate-200 rounded-lg">
                      <table className="w-full min-w-[280px] text-left border-collapse text-sm">
                        <tbody className="divide-y divide-slate-100">
                          {sec.keyValues.map((kv, idx) => (
                            <tr key={`${kv.label}-${idx}`}>
                              <th className="py-2 px-3 font-medium text-slate-600 bg-slate-50/70 w-2/5">
                                {kv.label}
                              </th>
                              <td className="py-2 px-3 font-mono-tabular text-slate-900">
                                {kv.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 4. 10-CATEGORY TECHNICAL SPECIFICATION TABLES (Mobile-first expandable + horizontal scroll)
 */
export function CategorizedSpecificationTables({
  managed,
  compact = false,
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    managed.specificationTables.slice(0, 3).forEach((g) => {
      initial[g.id] = true;
    });
    return initial;
  });

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    managed.specificationTables.forEach((g) => {
      next[g.id] = true;
    });
    setOpenGroups(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          {managed.specificationTables.length} categorized specification tables · Swipe horizontally for wide values
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Expand All Tables
          </button>
          <button
            type="button"
            onClick={() => setOpenGroups({})}
            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Collapse
          </button>
        </div>
      </div>

      <div
        className={`grid gap-3 sm:gap-4 ${
          compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {managed.specificationTables.map((group) => {
          const isOpen = Boolean(openGroups[group.id]);
          return (
            <div
              key={group.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                }
                className="w-full min-h-[48px] px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {group.title}
                  </h3>
                  <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
                    ({group.rows.length})
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="overflow-x-auto touch-scroll-x border-t border-slate-200">
                  <table className="w-full min-w-[290px] text-left border-collapse text-sm">
                    <tbody className="divide-y divide-slate-100">
                      {group.rows.map((row, idx) => (
                        <tr key={`${row.label}-${idx}`}>
                          <th className="py-2.5 px-4 font-medium text-slate-600 bg-slate-50/40 w-5/12 align-top">
                            {row.label}
                          </th>
                          <td className="py-2.5 px-4 font-mono-tabular text-slate-900 break-words">
                            {row.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 5. DEDICATED PACKAGE CONTENTS, WARRANTY AREA & DELIVERY AREA
 */
export function DedicatedFulfillmentPanels({
  managed,
  compact = false,
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
}) {
  const pkg = managed.packageContents;
  const war = managed.warrantyArea;
  const del = managed.deliveryArea;

  return (
    <div
      className={`grid gap-4 ${
        compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'
      }`}
    >
      {/* Package Contents */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Package className="w-4 h-4 text-blue-600" />
          <span>Package Contents</span>
        </div>
        <div className="space-y-2 text-xs text-slate-700">
          <div>
            <div className="font-semibold text-slate-900 mb-1">Included Components</div>
            <ul className="space-y-1">
              {pkg.includedComponents.map((c, i) => (
                <li key={i}>• {c}</li>
              ))}
            </ul>
          </div>
          {pkg.accessories.length > 0 && (
            <div>
              <div className="font-semibold text-slate-900 mb-1">Accessories</div>
              <ul className="space-y-1">
                {pkg.accessories.map((a, i) => (
                  <li key={i}>• {a}</li>
                ))}
              </ul>
            </div>
          )}
          {pkg.additionalParts.length > 0 && (
            <div>
              <div className="font-semibold text-slate-900 mb-1">Additional Parts</div>
              <ul className="space-y-1">
                {pkg.additionalParts.map((a, i) => (
                  <li key={i}>• {a}</li>
                ))}
              </ul>
            </div>
          )}
          {pkg.toolsIncluded.length > 0 && (
            <div>
              <div className="font-semibold text-slate-900 mb-1">Tools Included</div>
              <ul className="space-y-1">
                {pkg.toolsIncluded.map((a, i) => (
                  <li key={i}>• {a}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <div className="font-semibold text-slate-900 mb-1">Manuals & Documentation</div>
            <ul className="space-y-1">
              {[...pkg.manuals, ...pkg.documentation].map((d, i) => (
                <li key={i}>• {d}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Warranty Area */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          <span>Warranty Information</span>
        </div>
        <dl className="space-y-2 text-xs">
          <div>
            <dt className="font-semibold text-slate-900">Duration</dt>
            <dd className="text-slate-700 mt-0.5">{war.duration}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Coverage</dt>
            <dd className="text-slate-700 mt-0.5">{war.coverage}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Conditions</dt>
            <dd className="text-slate-700 mt-0.5">{war.conditions}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Support Process</dt>
            <dd className="text-slate-700 mt-0.5">{war.supportProcess}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Manufacturer / Reference</dt>
            <dd className="text-slate-700 mt-0.5">{war.manufacturerInfo}</dd>
          </div>
        </dl>
      </div>

      {/* Delivery Area */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Truck className="w-4 h-4 text-blue-600" />
          <span>Delivery Information</span>
        </div>
        <dl className="space-y-2 text-xs">
          <div>
            <dt className="font-semibold text-slate-900">Shipping</dt>
            <dd className="text-slate-700 mt-0.5">{del.shipping}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Delivery Estimates</dt>
            <dd className="text-slate-700 mt-0.5">{del.deliveryEstimates}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Tracking Availability</dt>
            <dd className="text-slate-700 mt-0.5">{del.trackingAvailability}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Collection Options</dt>
            <dd className="text-slate-700 mt-0.5">{del.collectionOptions}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-900">Delivery Notes</dt>
            <dd className="text-slate-700 mt-0.5">{del.deliveryNotes}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/**
 * 6. 11 INTERACTIVE DROPDOWN ACCORDION SECTIONS
 */
export function ProductDropdownAccordions({
  managed,
  compact = false,
  defaultOpenIds = ['overview', 'specifications'],
}: {
  managed: ManagedProductDescription;
  compact?: boolean;
  defaultOpenIds?: string[];
}) {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    defaultOpenIds.forEach((id) => {
      initial[id] = true;
    });
    return initial;
  });

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    managed.dropdownSections.forEach((s) => {
      all[s.id] = true;
    });
    setOpenMap(all);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          {managed.dropdownSections.length} structured information sections
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() => setOpenMap({})}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-700 whitespace-nowrap"
          >
            Collapse All
          </button>
        </div>
      </div>

      <div
        className={`grid gap-2.5 ${
          compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'
        }`}
      >
        {managed.dropdownSections.map((sec) => {
          const isOpen = Boolean(openMap[sec.id]);
          return (
            <div
              key={sec.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setOpenMap((prev) => ({ ...prev, [sec.id]: !prev[sec.id] }))
                }
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-bold text-slate-900 hover:bg-slate-50 min-h-[48px]"
              >
                <span>{sec.title}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 pt-2.5 border-t border-slate-100 text-sm text-slate-700 leading-relaxed space-y-2">
                  <p>{sec.summary}</p>
                  {sec.bullets.length > 0 && (
                    <ul className="space-y-1.5 pt-1">
                      {sec.bullets.map((b, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-blue-600 font-bold">·</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
