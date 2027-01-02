"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Printer,
  Copy,
  Check,
  ArrowLeft,
  Sparkles,
  AlertOctagon,
  AlertTriangle,
  Zap,
  RefreshCw,
  Target,
  ArrowRight,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/ui/math-text";
import { exportClutchNotePdf } from "@/lib/notes/export-pdf";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  translations,
  type TranslationDict,
  type Language,
} from "@/lib/i18n/translations";
import type {
  ClutchNote,
  PublishedHandout,
  TeachingBlock,
  NoteFormula,
  NoteSection,
  NoteSubSection,
  KeyTakeaways,
  GroundedBullet,
  TextbookDivergenceNotice,
} from "@/lib/schemas/notes";
import type { SourceBlock } from "@/lib/schemas/ingestion";

let realUseLanguage:
  | (() => { language: Language; setLanguage: (lang: Language) => void; t: TranslationDict })
  | null = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ctx = require("@/lib/i18n/context");
  if (ctx && typeof ctx.useLanguage === "function") {
    realUseLanguage = ctx.useLanguage;
  }
} catch {
  // Graceful fallback in environments (such as custom test transpilers)
  // where relative imports inside @/lib/i18n/context cannot be resolved.
}

export function useLanguage() {
  if (realUseLanguage) {
    try {
      return realUseLanguage();
    } catch {
      // Fallback if called outside provider
    }
  }
  return {
    language: "en" as Language,
    setLanguage: () => {},
    t: translations.en,
  };
}

let realUseUserTier:
  | (() => { limits?: { canExportCheatSheet?: boolean } })
  | null = null;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const tierHook = require("@/hooks/use-user-tier");
  if (tierHook && typeof tierHook.useUserTier === "function") {
    realUseUserTier = tierHook.useUserTier;
  }
} catch {
  // Graceful fallback in environments where hooks/use-user-tier cannot be resolved.
}

function useSafeUserTier() {
  if (realUseUserTier) {
    try {
      return realUseUserTier();
    } catch {
      // Fallback if called outside provider
    }
  }
  return {
    limits: { canExportCheatSheet: false },
  };
}

export interface NoteRendererProps {
  note: ClutchNote | PublishedHandout;
  sources?: SourceBlock[];
  onNoteUpdated?: (updatedNote: ClutchNote | PublishedHandout) => void;
  onReset: () => void;
  onCreateQuiz?: (questionCount?: number) => void;
  isCreatingQuiz?: boolean;
  canExportPdf?: boolean;
  onUpgradeClick?: () => void;
}

/**
 * Normalizes any ClutchNote or PublishedHandout into a strict PublishedHandout object:
 * - Merges top-level divergenceNotices and legacy verification.divergenceNotices (deduplicated).
 * - Strips internal compiler/QA debug fields (formulaLedger, omitted, verification).
 * - Strips noisy needs_review / unsupported statuses and reviewReason strings while preserving
 *   verified, derived/derivedFrom, and divergenceNotices.
 */
export function toPublishedHandout(note: ClutchNote | PublishedHandout): PublishedHandout {
  const rawTopNotices = (note as PublishedHandout).divergenceNotices || [];
  const rawVerifNotices = (note as ClutchNote).verification?.divergenceNotices || [];
  const mergedNotices: TextbookDivergenceNotice[] = [];
  const seenNoticeKeys = new Set<string>();

  for (const notice of [...rawTopNotices, ...rawVerifNotices]) {
    const key = `${notice.ruleId}-${notice.slide || ""}-${notice.title}`;
    if (!seenNoticeKeys.has(key)) {
      seenNoticeKeys.add(key);
      mergedNotices.push(notice);
    }
  }

  function cleanFormula(formula: NoteFormula): NoteFormula {
    const isNoisy = formula.status === "needs_review" || formula.status === "unsupported";
    return {
      ...formula,
      status: isNoisy ? undefined : formula.status,
      reviewReason: isNoisy ? undefined : formula.reviewReason,
      ...(formula.pastExamHitCount !== undefined
        ? { pastExamHitCount: formula.pastExamHitCount }
        : {}),
      ...(formula.examYieldTier !== undefined
        ? { examYieldTier: formula.examYieldTier }
        : {}),
      ...(formula.examTrapNote !== undefined
        ? { examTrapNote: formula.examTrapNote }
        : {}),
    };
  }

  function cleanGroundedBullet(bullet: GroundedBullet): GroundedBullet {
    const isNoisy = bullet.status === "needs_review" || bullet.status === "unsupported";
    return {
      ...bullet,
      status: isNoisy ? undefined : bullet.status,
      reviewReason: isNoisy ? undefined : bullet.reviewReason,
      ...(bullet.pastExamHitCount !== undefined
        ? { pastExamHitCount: bullet.pastExamHitCount }
        : {}),
      ...(bullet.examYieldTier !== undefined
        ? { examYieldTier: bullet.examYieldTier }
        : {}),
      ...(bullet.examTrapNote !== undefined
        ? { examTrapNote: bullet.examTrapNote }
        : {}),
    };
  }

  function cleanTakeaways(kt: KeyTakeaways | null | undefined): KeyTakeaways | null | undefined {
    if (!kt) return kt;
    return {
      ...kt,
      items: kt.items?.map((item) => {
        const isNoisy = item.status === "needs_review" || item.status === "unsupported";
        return {
          ...item,
          status: isNoisy ? undefined : item.status,
          reviewReason: isNoisy ? undefined : item.reviewReason,
          ...(item.pastExamHitCount !== undefined
            ? { pastExamHitCount: item.pastExamHitCount }
            : {}),
          ...(item.examYieldTier !== undefined
            ? { examYieldTier: item.examYieldTier }
            : {}),
          ...(item.examTrapNote !== undefined
            ? { examTrapNote: item.examTrapNote }
            : {}),
        };
      }),
    };
  }

  function cleanSubSection(sub: NoteSubSection): NoteSubSection {
    return {
      ...sub,
      formulas: sub.formulas?.map(cleanFormula) ?? [],
      groundedBullets: sub.groundedBullets?.map(cleanGroundedBullet),
    };
  }

  function cleanSection(section: NoteSection): NoteSection {
    const cleaned: NoteSection = {
      ...section,
      formulas: section.formulas?.map(cleanFormula) ?? [],
      subSections: section.subSections?.map(cleanSubSection) ?? [],
      groundedBullets: section.groundedBullets?.map(cleanGroundedBullet),
      keyTakeaways: cleanTakeaways(section.keyTakeaways),
    };
    return cleaned;
  }

  return {
    id: note.id,
    title: note.title,
    subject: note.subject,
    createdAt: note.createdAt || new Date().toISOString(),
    originalFileName: note.originalFileName,
    originalSlideCount: note.originalSlideCount,
    estimatedDistilledPages: note.estimatedDistilledPages ?? 3,
    noiseReductionRate: note.noiseReductionRate ?? 85,
    executiveSummary: note.executiveSummary || "",
    sections: note.sections.map(cleanSection),
    rawMarkdown: note.rawMarkdown,
    divergenceNotices: mergedNotices,
  };
}

export function formatSlideList(
  slides: number[],
  slideWord: string = "Slide",
  slidesWord: string = "Slides"
): string {
  if (!slides || slides.length === 0) return "";
  const sorted = Array.from(new Set(slides)).sort((a, b) => a - b);
  if (sorted.length === 1) return `${slideWord} ${sorted[0]}`;

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);

  return `${slidesWord} ${ranges.join(", ")}`;
}

export function SlideChip({
  slide,
  slides,
  label,
}: {
  slide?: number;
  slides?: number[];
  label?: string;
}) {
  const { t } = useLanguage();
  const text =
    label ||
    (slides
      ? formatSlideList(slides, t.notes.slideWord, t.notes.slidesWord)
      : slide
        ? `${t.notes.slideWord} ${slide}`
        : null);
  if (!text) return null;
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-sans font-medium bg-[#f3f4f6] text-[#4b5563] border border-[#e5e7eb] select-none tracking-tight">
      {text}
    </span>
  );
}

export function ItemStatusChip({
  status,
  reviewReason,
}: {
  status?: string;
  reviewReason?: string;
}) {
  const { t } = useLanguage();
  if (status === "contradicted") {
    return (
      <span
        title={reviewReason}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-sans font-medium bg-rose-50 text-rose-700 border border-rose-200 select-none"
      >
        <AlertOctagon size={11} className="stroke-[2.5]" />
        <span>{t.notes.contradictedBadge}</span>
      </span>
    );
  }
  // needs_review and unsupported badges are suppressed from published handouts
  return null;
}

export function PastExamHitBadge({
  hitCount,
  yieldTier,
}: {
  hitCount?: number;
  yieldTier?: string;
}) {
  const { t } = useLanguage();
  const hasHitCount = typeof hitCount === "number" && hitCount > 0;
  if (!hasHitCount && yieldTier !== "high") return null;

  const label = hasHitCount
    ? t.notes.pastExamHitBadge.replace("{n}", String(hitCount))
    : t.notes.highYieldBadge;

  return (
    <span
      data-testid="past-exam-hit-badge"
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans font-semibold bg-amber-50 text-amber-900 border border-amber-300 select-none"
    >
      <Target size={11} className="text-amber-700 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function ExamTrapCallout({
  note,
  compact = false,
}: {
  note?: string;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  if (!note) return null;

  return (
    <div
      data-testid="exam-trap-note"
      className={`note-exam-trap-callout text-xs rounded-md font-sans flex items-start gap-1.5 text-amber-950 bg-amber-50/80 border border-amber-200/90 ${
        compact ? "px-2 py-1 mt-1" : "px-2.5 py-1.5 my-2"
      }`}
    >
      <AlertTriangle
        size={compact ? 12 : 13}
        className="mt-0.5 shrink-0 text-amber-700"
        aria-hidden="true"
      />
      <div className="min-w-0 leading-relaxed">
        <span className="font-semibold mr-1">{t.notes.examTrapPrefix}</span>
        <MathText content={note} inline />
      </div>
    </div>
  );
}

export function FormulaStatusBadge({ formula }: { formula: NoteFormula }) {
  const { t } = useLanguage();
  if (formula.status === "contradicted") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans font-medium bg-rose-50 text-rose-700 border border-rose-200 select-none">
        <AlertOctagon size={12} className="stroke-[2.5]" />
        <span>{t.notes.contradictedBadge}</span>
      </span>
    );
  }

  // Yellow "needs_review" and "unsupported" badges are suppressed from student handouts
  if (formula.status === "needs_review" || formula.status === "unsupported") {
    return null;
  }

  const isDerived =
    formula.status === "derived" ||
    formula.origin === "derived" ||
    Boolean(formula.derivedFrom && formula.derivedFrom.length > 0);

  if (isDerived) {
    const derivedLabel =
      formula.derivedFrom && formula.derivedFrom.length > 0
        ? `${t.notes.derivedFromPrefix} ${formula.derivedFrom.join(", ")}`
        : t.notes.derivedBadge;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 select-none">
        <Sparkles size={12} className="stroke-[2]" />
        <span>{derivedLabel}</span>
      </span>
    );
  }

  if (formula.status === "verified") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 select-none">
        <Check size={12} className="stroke-[2.5]" />
        <span>{t.notes.verifiedBadge}</span>
      </span>
    );
  }

  return null;
}

export function TextbookDivergenceCard({
  notice,
}: {
  notice: TextbookDivergenceNotice;
}) {
  const { t } = useLanguage();
  return (
    <div className="pdf-divergence-card my-2.5 rounded-lg border border-amber-300 bg-amber-50/70 p-3.5 text-xs sm:text-[13px] text-[#1f2937] font-sans">
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 font-bold text-[10.5px] uppercase tracking-wider">
          <Zap size={12} className="text-amber-800" />
          <span>{t.notes.divergenceBadge}</span>
        </span>
        {notice.slide && <SlideChip slide={notice.slide} />}
      </div>
      <div className="font-semibold text-amber-950 mb-1">{notice.title}</div>
      <p className="text-amber-900/90 leading-relaxed mb-2">
        <MathText content={notice.message} inline />
      </p>

      {(notice.lecturerForm || notice.textbookForm) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 pt-2 border-t border-amber-200">
          {notice.lecturerForm && (
            <div className="bg-white/90 rounded border border-amber-200 p-2 text-center">
              <div className="text-[10.5px] font-bold text-amber-900 uppercase tracking-wide mb-1">
                {t.notes.lecturerForm}
              </div>
              <div className="note-formula-wrap max-w-full whitespace-normal break-words py-1 font-serif">
                <MathText content={`$$${notice.lecturerForm}$$`} />
              </div>
            </div>
          )}
          {notice.textbookForm && (
            <div className="bg-white/90 rounded border border-amber-200 p-2 text-center">
              <div className="text-[10.5px] font-bold text-emerald-900 uppercase tracking-wide mb-1">
                {t.notes.textbookForm}
              </div>
              <div className="note-formula-wrap max-w-full whitespace-normal break-words py-1 font-serif">
                <MathText content={`$$${notice.textbookForm}$$`} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FormulaBlock({
  formula,
  onVerifyAndFixFormula,
}: {
  formula: NoteFormula;
  onVerifyAndFixFormula?: () => Promise<{ hallucinationDetected?: boolean; summary?: string } | void>;
}) {
  const { t, language } = useLanguage();
  const isVi = language === "vi";
  const [verifying, setVerifying] = useState(false);
  const [repairStatus, setRepairStatus] = useState<{
    success: boolean;
    summary?: string;
  } | null>(null);

  const isDerived =
    formula.status === "derived" ||
    formula.origin === "derived" ||
    Boolean(formula.derivedFrom && formula.derivedFrom.length > 0);

  const showExamHitBadge = Boolean(
    (formula.pastExamHitCount && formula.pastExamHitCount > 0) ||
      formula.examYieldTier === "high",
  );

  const hasStatusOrChip = Boolean(
    formula.slide ||
    formula.status === "verified" ||
    formula.status === "contradicted" ||
    isDerived ||
    showExamHitBadge
  );

  const handleVerifyClick = async () => {
    if (!onVerifyAndFixFormula || verifying) return;
    setVerifying(true);
    setRepairStatus(null);
    try {
      const res = await onVerifyAndFixFormula();
      setRepairStatus({
        success: true,
        summary: res?.summary,
      });
    } catch (err) {
      setRepairStatus({
        success: false,
        summary: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="pdf-formula-block my-3">
      {/* Top row: leadText / name + Slide chip & Verification badge */}
      {(formula.leadText || formula.name || hasStatusOrChip || onVerifyAndFixFormula) && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <div className="flex-1 min-w-[200px]">
            {formula.leadText ? (
              <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed">
                <MathText content={formula.leadText} inline />
              </p>
            ) : formula.name ? (
              <div className="text-sm font-bold text-[#111827]">
                <MathText content={formula.name} inline />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start">
            {formula.slide && <SlideChip slide={formula.slide} />}
            <FormulaStatusBadge formula={formula} />
            <PastExamHitBadge
              hitCount={formula.pastExamHitCount}
              yieldTier={formula.examYieldTier}
            />
            {onVerifyAndFixFormula && (
              <button
                type="button"
                data-testid="verify-fix-formula-btn"
                disabled={verifying}
                onClick={handleVerifyClick}
                className="print:hidden inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-sans font-semibold bg-emerald-50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 disabled:opacity-60 transition-colors cursor-pointer select-none"
              >
                {verifying ? (
                  <RefreshCw size={11} className="animate-spin text-emerald-600 shrink-0" />
                ) : repairStatus?.success ? (
                  <Check size={11} className="text-emerald-600 shrink-0 stroke-[2.5]" />
                ) : (
                  <Sparkles size={11} className="text-emerald-600 shrink-0" />
                )}
                <span>
                  {verifying
                    ? isVi
                      ? "Đang kiểm tra..."
                      : "Checking..."
                    : repairStatus?.success
                      ? isVi
                        ? "Đã kiểm tra & sửa"
                        : "Verified & Fixed"
                      : isVi
                        ? "Kiểm tra & Sửa Toán"
                        : "Verify & Fix Math"}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inline status callout when completed or errored */}
      {repairStatus && (
        <div
          data-testid="formula-repair-status"
          className={`print:hidden text-xs rounded-lg p-2.5 mb-2 font-sans flex items-start gap-2 border ${
            repairStatus.success
              ? "bg-emerald-50 text-emerald-900 border-emerald-200"
              : "bg-red-50 text-red-900 border-red-200"
          }`}
        >
          {repairStatus.success ? (
            <Check size={14} className="mt-0.5 shrink-0 text-emerald-600 stroke-[2.5]" />
          ) : (
            <AlertOctagon size={14} className="mt-0.5 shrink-0 text-red-600" />
          )}
          <div className="flex-1 leading-relaxed">
            <span className="font-semibold">
              {repairStatus.success
                ? isVi
                  ? "Đã kiểm tra & sửa công thức"
                  : "Verified & Fixed Formula"
                : isVi
                  ? "Lỗi kiểm tra công thức"
                  : "Formula Verification Failed"}
            </span>
            {repairStatus.summary && (
              <p className="text-[11.5px] mt-0.5 opacity-90">{repairStatus.summary}</p>
            )}
          </div>
        </div>
      )}

      {/* Review reason callout rendered ONLY for contradicted formulas (yellow review callouts eliminated) */}
      {formula.reviewReason && formula.status === "contradicted" && (
        <div className="text-xs rounded px-2.5 py-1 mb-2 font-sans flex items-start gap-1.5 text-rose-800 bg-rose-50 border border-rose-200">
          <AlertOctagon size={13} className="mt-0.5 shrink-0 text-rose-600" />
          <span>{formula.reviewReason}</span>
        </div>
      )}

      {/* Centered crisp bordered equation box */}
      <div className="my-3 flex justify-center py-0.5 max-w-full">
        <div className="pdf-formula-card note-formula-wrap inline-block border border-[#1f2937] bg-white px-5 sm:px-7 py-2.5 sm:py-3 text-[#111827] max-w-full whitespace-normal break-words">
          <MathText content={`$$${formula.latex}$$`} />
        </div>
      </div>

      <ExamTrapCallout note={formula.examTrapNote} />

      {/* "Where:" vs. "Trong đó:" variable list */}
      {formula.variables && formula.variables.length > 0 && (
        <div className="mt-2.5 mb-3 text-sm sm:text-[15px] text-[#1f2937]">
          <div className="mb-1.5 font-medium">{t.notes.whereLabel}</div>
          <ul className="pl-7 space-y-1 list-disc marker:text-[#111827]">
            {formula.variables.map((v, vIdx) => (
              <li key={vIdx} className="leading-relaxed">
                <span className="font-medium text-[#111827]">
                  <MathText content={`$${v.symbol}$`} inline />
                </span>
                {": "}
                <MathText content={v.definition} inline />
              </li>
            ))}
          </ul>
        </div>
      )}

      {formula.description && (
        <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed mt-2.5 mb-1.5">
          <MathText content={formula.description} inline />
        </p>
      )}

      {/* Attached textbook divergence notices */}
      {formula.divergenceNotices && formula.divergenceNotices.length > 0 && (
        <div className="space-y-2 mt-2.5 mb-3">
          {formula.divergenceNotices.map((notice, nIdx) => (
            <TextbookDivergenceCard key={nIdx} notice={notice} />
          ))}
        </div>
      )}
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <ul className="pl-7 space-y-1.5 list-disc marker:text-[#111827] text-sm sm:text-[15px] text-[#1f2937] my-2">
      {items.map((bp, idx) => (
        <li key={idx} className="leading-relaxed">
          <MathText content={bp} inline />
        </li>
      ))}
    </ul>
  );
}

function GroundedBulletList({ items }: { items: GroundedBullet[] }) {
  const { t } = useLanguage();
  if (!items || items.length === 0) return null;
  return (
    <ul className="pl-7 space-y-2 list-disc marker:text-[#111827] text-sm sm:text-[15px] text-[#1f2937] my-2">
      {items.map((bullet, idx) => (
        <li key={idx} className="leading-relaxed">
          <div className="inline-flex flex-wrap items-center gap-1.5 align-middle mr-1.5">
            <SlideChip slide={bullet.slide} />
            <ItemStatusChip status={bullet.status} reviewReason={bullet.reviewReason} />
            <PastExamHitBadge
              hitCount={bullet.pastExamHitCount}
              yieldTier={bullet.examYieldTier}
            />
          </div>
          <span className="align-middle">
            <MathText content={bullet.text} inline />
          </span>
          {bullet.reviewReason && bullet.status === "contradicted" && (
            <div className="text-xs rounded px-2 py-0.5 mt-1 font-sans text-rose-800 bg-rose-50/80 border border-rose-200/80">
              <span className="font-semibold">{t.notes.reviewNotePrefix} </span>
              {bullet.reviewReason}
            </div>
          )}
          <ExamTrapCallout note={bullet.examTrapNote} compact />
        </li>
      ))}
    </ul>
  );
}

function BulletsBlock({
  groundedBullets,
  bulletPoints,
}: {
  groundedBullets?: GroundedBullet[];
  bulletPoints?: string[];
}) {
  if (groundedBullets && groundedBullets.length > 0) {
    return <GroundedBulletList items={groundedBullets} />;
  }
  if (bulletPoints && bulletPoints.length > 0) {
    return <BulletList items={bulletPoints} />;
  }
  return null;
}

export function TeachingBlockView({
  block,
  formulasById,
}: {
  block: TeachingBlock;
  formulasById?: Map<string, NoteFormula>;
}) {
  const kind = block.kind;

  if (kind === "recipe") {
    return (
      <div className="note-recipe-card pdf-recipe-card my-3.5 rounded-xl border border-emerald-300 bg-emerald-50/40 p-4 sm:p-5 font-sans shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900 text-xs font-bold uppercase tracking-wider">
              <Zap size={12} className="text-emerald-800" />
              <span>Recipe</span>
            </span>
            {block.heading && (
              <h4 className="note-recipe-heading font-bold text-emerald-950 text-sm sm:text-base font-serif">
                <MathText content={block.heading} inline />
              </h4>
            )}
          </div>
          {block.slideCitations && block.slideCitations.length > 0 && (
            <SlideChip slides={block.slideCitations} />
          )}
        </div>

        {block.text && (
          <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed mb-2 font-serif">
            <MathText content={block.text} inline />
          </p>
        )}

        {block.steps && block.steps.length > 0 && (
          <ol className="pl-6 space-y-1.5 list-decimal text-sm sm:text-[15px] text-[#111827] my-2.5 font-serif">
            {block.steps.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                <MathText content={step} inline />
              </li>
            ))}
          </ol>
        )}

        {block.formulaRefs && block.formulaRefs.length > 0 && formulasById && (
          <div className="space-y-2 mt-2">
            {block.formulaRefs.map((ref) => {
              const f = formulasById.get(ref);
              return f ? <FormulaBlock key={ref} formula={f} /> : null;
            })}
          </div>
        )}
      </div>
    );
  }

  if (kind === "caution") {
    return (
      <div className="note-caution-card pdf-caution-card my-3.5 rounded-xl border border-rose-300 bg-rose-50/40 p-4 font-sans shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-200/80 text-rose-900 text-xs font-bold uppercase tracking-wider">
              <AlertOctagon size={12} className="text-rose-800" />
              <span>Caution / Boundary</span>
            </span>
            {block.heading && (
              <h4 className="font-bold text-rose-950 text-sm sm:text-base font-serif">
                <MathText content={block.heading} inline />
              </h4>
            )}
          </div>
          {block.slideCitations && block.slideCitations.length > 0 && (
            <SlideChip slides={block.slideCitations} />
          )}
        </div>

        {block.text && (
          <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed font-serif">
            <MathText content={block.text} inline />
          </p>
        )}

        {block.steps && block.steps.length > 0 && (
          <ol className="pl-6 space-y-1 list-decimal text-sm sm:text-[15px] text-[#111827] my-2 font-serif">
            {block.steps.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                <MathText content={step} inline />
              </li>
            ))}
          </ol>
        )}

        {block.formulaRefs && block.formulaRefs.length > 0 && formulasById && (
          <div className="space-y-2 mt-2">
            {block.formulaRefs.map((ref) => {
              const f = formulasById.get(ref);
              return f ? <FormulaBlock key={ref} formula={f} /> : null;
            })}
          </div>
        )}
      </div>
    );
  }

  const kindBadgeColors: Record<string, { bg: string; text: string; label: string }> = {
    intuition: { bg: "bg-indigo-100 text-indigo-900 border-indigo-200", text: "text-indigo-950", label: "Intuition" },
    case: { bg: "bg-slate-100 text-slate-900 border-slate-200", text: "text-slate-950", label: "Case Study" },
    parameter_guide: { bg: "bg-sky-100 text-sky-900 border-sky-200", text: "text-sky-950", label: "Parameter Guide" },
    comparison: { bg: "bg-purple-100 text-purple-900 border-purple-200", text: "text-purple-950", label: "Comparison" },
    takeaway: { bg: "bg-amber-100 text-amber-900 border-amber-200", text: "text-amber-950", label: "Key Rule" },
    structured_table: { bg: "bg-teal-100 text-teal-900 border-teal-200", text: "text-teal-950", label: "Summary Table" },
  };

  const badge = kindBadgeColors[kind] || { bg: "bg-gray-100 text-gray-900 border-gray-200", text: "text-gray-950", label: kind };

  return (
    <div className="pdf-teaching-block note-teaching-block my-3 rounded-lg border border-[#e2e6db] bg-[#fafaf9] p-3.5 sm:p-4 font-sans shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${badge.bg}`}>
            {badge.label}
          </span>
          {block.heading && (
            <h4 className="font-bold text-[#111827] text-sm sm:text-[15px] font-serif">
              <MathText content={block.heading} inline />
            </h4>
          )}
        </div>
        {block.slideCitations && block.slideCitations.length > 0 && (
          <SlideChip slides={block.slideCitations} />
        )}
      </div>

      {block.text && (
        <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed my-1 font-serif">
          <MathText content={block.text} inline />
        </p>
      )}

      {block.steps && block.steps.length > 0 && (
        <ol className="pl-6 space-y-1 list-decimal text-sm sm:text-[15px] text-[#111827] my-2 font-serif">
          {block.steps.map((step, idx) => (
            <li key={idx} className="leading-relaxed">
              <MathText content={step} inline />
            </li>
          ))}
        </ol>
      )}

      {block.formulaRefs && block.formulaRefs.length > 0 && formulasById && (
        <div className="space-y-2 mt-2">
          {block.formulaRefs.map((ref) => {
            const f = formulasById.get(ref);
            return f ? <FormulaBlock key={ref} formula={f} /> : null;
          })}
        </div>
      )}
    </div>
  );
}

function getUnattachedDivergenceNotices(note: PublishedHandout): {
  perSection: Map<string, TextbookDivergenceNotice[]>;
  global: TextbookDivergenceNotice[];
} {
  const allNotices = note.divergenceNotices || [];
  const perSection = new Map<string, TextbookDivergenceNotice[]>();
  const global: TextbookDivergenceNotice[] = [];

  if (allNotices.length === 0) {
    return { perSection, global };
  }

  const renderedKeys = new Set<string>();
  for (const sec of note.sections) {
    for (const f of sec.formulas) {
      for (const d of f.divergenceNotices || []) {
        renderedKeys.add(`${d.ruleId}-${d.slide || ""}-${d.title}`);
      }
    }
    for (const sub of sec.subSections || []) {
      for (const f of sub.formulas) {
        for (const d of f.divergenceNotices || []) {
          renderedKeys.add(`${d.ruleId}-${d.slide || ""}-${d.title}`);
        }
      }
    }
  }

  const unattached = allNotices.filter(
    (n) => !renderedKeys.has(`${n.ruleId}-${n.slide || ""}-${n.title}`)
  );

  for (const notice of unattached) {
    let matchedSectionId: string | null = null;
    if (notice.slide) {
      for (const sec of note.sections) {
        if (sec.sourceSlides && sec.sourceSlides.includes(notice.slide)) {
          matchedSectionId = sec.id;
          break;
        }
      }
    }

    if (matchedSectionId) {
      const existing = perSection.get(matchedSectionId) || [];
      existing.push(notice);
      perSection.set(matchedSectionId, existing);
    } else {
      global.push(notice);
    }
  }

  return { perSection, global };
}

export function notesToMarkdown(
  noteInput: ClutchNote | PublishedHandout,
  notesT?: TranslationDict["notes"]
): string {
  const note = toPublishedHandout(noteInput);
  const whereLabel = notesT?.whereLabel || "Where:";
  const keyTakeawaysHeading = notesT?.keyTakeawaysHeading || "KEY TAKEAWAYS";
  const slidesWord = notesT?.slidesWord || "Slides";
  const pagesWord = notesT?.pagesWord || "Pages";

  const parts: string[] = [];

  parts.push(`# ${note.title}`);
  parts.push(
    `*${note.subject} · ${note.originalSlideCount} ${slidesWord} → ${note.estimatedDistilledPages} ${pagesWord}*`
  );
  parts.push("");

  for (const section of note.sections) {
    parts.push(`## ${section.titleVi}`);

    if (section.coreStatement) {
      parts.push(`**${section.coreStatement}**`);
      parts.push("");
    }

    if (section.overview) {
      parts.push(section.overview);
      parts.push("");
    }

    const renderFormulaMd = (f: NoteFormula) => {
      if (f.leadText) {
        parts.push(f.leadText);
        parts.push("");
      } else if (f.name) {
        parts.push(`**${f.name}**`);
        parts.push("");
      }
      parts.push(`$$${f.latex}$$`);
      parts.push("");
      if (f.variables && f.variables.length > 0) {
        parts.push(`**${whereLabel}**`);
        for (const v of f.variables) {
          parts.push(`- $${v.symbol}$: ${v.definition}`);
        }
        parts.push("");
      }
      if (f.description) {
        parts.push(f.description);
        parts.push("");
      }
    };

    const formulasIntroduceBullets =
      section.formulas.length > 0 &&
      !section.formulas[0].leadText &&
      Boolean(section.formulas[0].description?.trim().endsWith(":"));

    if (formulasIntroduceBullets) {
      for (const formula of section.formulas) {
        renderFormulaMd(formula);
      }
      if (section.bulletPoints && section.bulletPoints.length > 0) {
        for (const bp of section.bulletPoints) {
          parts.push(`- ${bp}`);
        }
        parts.push("");
      } else if (section.groundedBullets && section.groundedBullets.length > 0) {
        for (const gb of section.groundedBullets) {
          parts.push(`- ${gb.text}`);
        }
        parts.push("");
      }
    } else {
      if (section.bulletPoints && section.bulletPoints.length > 0) {
        for (const bp of section.bulletPoints) {
          parts.push(`- ${bp}`);
        }
        parts.push("");
      } else if (section.groundedBullets && section.groundedBullets.length > 0) {
        for (const gb of section.groundedBullets) {
          parts.push(`- ${gb.text}`);
        }
        parts.push("");
      }
      for (const formula of section.formulas) {
        renderFormulaMd(formula);
      }
    }

    if (section.subSections && section.subSections.length > 0) {
      for (const sub of section.subSections) {
        if (sub.heading) {
          parts.push(`### ${sub.heading}`);
        }
        if (sub.leadIn) {
          parts.push(sub.leadIn);
        }
        if (sub.bulletPoints && sub.bulletPoints.length > 0) {
          for (const bp of sub.bulletPoints) {
            parts.push(`- ${bp}`);
          }
          parts.push("");
        } else if (sub.groundedBullets && sub.groundedBullets.length > 0) {
          for (const gb of sub.groundedBullets) {
            parts.push(`- ${gb.text}`);
          }
          parts.push("");
        }
        for (const formula of sub.formulas) {
          renderFormulaMd(formula);
        }
      }
    }

    if (section.blocks && section.blocks.length > 0) {
      const formulasById = new Map<string, NoteFormula>();
      section.formulas.forEach((f) => {
        (f.formulaRefs || []).forEach((ref) => formulasById.set(ref, f));
      });
      (section.subSections || []).forEach((sub) => {
        sub.formulas.forEach((f) => {
          (f.formulaRefs || []).forEach((ref) => formulasById.set(ref, f));
        });
      });

      for (const b of section.blocks) {
        if (b.heading) parts.push(`### ${b.heading}`);
        if (b.text) parts.push(b.text);
        if (b.steps && b.steps.length > 0) {
          b.steps.forEach((st, idx) => parts.push(`${idx + 1}. ${st}`));
        }
        if (b.formulaRefs && b.formulaRefs.length > 0) {
          for (const ref of b.formulaRefs) {
            const f = formulasById.get(ref);
            if (f) renderFormulaMd(f);
          }
        }
        parts.push("");
      }
    }

    if (section.keyTakeaways) {
      const kt = section.keyTakeaways;
      const heading =
        !kt.title ||
        kt.title.trim().toUpperCase() === "KEY TAKEAWAYS" ||
        kt.title.trim().toUpperCase() === "ĐIỂM CỐT LÕI" ||
        kt.title.trim().toUpperCase() === "ĐIỂM CỐT LÕI (KEY TAKEAWAYS)"
          ? keyTakeawaysHeading
          : kt.title;
      parts.push(`> **${heading}**`);
      if (kt.items && kt.items.length > 0) {
        kt.items.forEach((item, idx) => {
          parts.push(`> ${idx + 1}. ${item.point}`);
          if (item.subBullets && item.subBullets.length > 0) {
            for (const sb of item.subBullets) {
              parts.push(`>    - ${sb}`);
            }
          }
        });
        if (kt.boundaryConditions) {
          parts.push(`> *Boundary Condition:* ${kt.boundaryConditions}`);
        }
        if (kt.modelSelectionRule) {
          parts.push(`> *Model Selection Rule:* ${kt.modelSelectionRule}`);
        }
        if (kt.realWorldConditions) {
          parts.push(`> *Real-World Conditions:* ${kt.realWorldConditions}`);
        }
      } else {
        let num = 1;
        if (kt.modelSelectionRule) {
          parts.push(`> ${num++}. ${kt.modelSelectionRule}`);
        }
        if (kt.realWorldConditions) {
          parts.push(`> ${num++}. ${kt.realWorldConditions}`);
        }
        if (kt.boundaryConditions) {
          parts.push(`> ${num++}. ${kt.boundaryConditions}`);
        }
        if (kt.summaryPoints) {
          for (const point of kt.summaryPoints) {
            parts.push(`> ${num++}. ${point}`);
          }
        }
      }
      parts.push("");
    }
  }

  return parts.join("\n").trim();
}

export function NoteRenderer({
  note: rawNote,
  sources,
  onNoteUpdated,
  onReset,
  onCreateQuiz,
  isCreatingQuiz = false,
  canExportPdf,
  onUpgradeClick,
}: NoteRendererProps) {
  const [localNote, setLocalNote] = useState<ClutchNote | PublishedHandout>(rawNote);
  useEffect(() => {
    setLocalNote(rawNote);
  }, [rawNote]);
  const note = useMemo(() => toPublishedHandout(localNote), [localNote]);
  const { language, t } = useLanguage();
  const userTier = useSafeUserTier();
  const canExportCheatSheet =
    typeof canExportPdf === "boolean"
      ? canExportPdf
      : Boolean(userTier?.limits?.canExportCheatSheet);
  const isVi = language === "vi";
  const [copied, setCopied] = useState(false);
  const [quizCount, setQuizCount] = useState<number>(15);
  const [showPdfUpgradePrompt, setShowPdfUpgradePrompt] = useState(false);

  const handleVerifyAndFixFormula = useCallback(
    async (
      sectionId: string,
      formulaIndex: number,
      formula: NoteFormula,
      sectionTitle?: string,
      sourceSlides?: number[],
      subSectionIndex?: number,
    ) => {
      let sourceText: string | undefined;
      if (sources && sources.length > 0) {
        const targetSlides = formula.slide ? [formula.slide] : sourceSlides || [];
        if (targetSlides.length > 0) {
          const matchedBlocks = sources.filter((src) => {
            return targetSlides.some((sl) => {
              const slNum = String(sl);
              const idMatches =
                src.id === slNum ||
                src.id === `slide-${slNum}` ||
                src.id === `page-${slNum}` ||
                src.id.endsWith(`-${slNum}`);
              const labelMatches =
                src.label.toLowerCase().includes(`slide ${slNum}`) ||
                src.label.toLowerCase().includes(`page ${slNum}`) ||
                src.label.trim() === slNum;
              return idMatches || labelMatches;
            });
          });
          if (matchedBlocks.length > 0) {
            sourceText = matchedBlocks
              .map((b) => `[${b.label || b.id}]\n${b.text}`)
              .join("\n\n")
              .slice(0, 8000);
          }
        }
        if (!sourceText) {
          const matchedByText = sources.filter((src) =>
            formula.name ? src.text.toLowerCase().includes(formula.name.toLowerCase()) : false,
          );
          if (matchedByText.length > 0) {
            sourceText = matchedByText.map((b) => b.text).join("\n\n").slice(0, 8000);
          }
        }
      }

      const payload: Record<string, unknown> = {
        kind: "note_formula",
        sectionId,
        formulaIndex,
        formula,
        ...(typeof subSectionIndex === "number" ? { subSectionIndex } : {}),
        ...(sectionTitle ? { sectionTitle } : {}),
        ...(sourceText ? { sourceText } : {}),
      };

      const supabase = getSupabaseBrowserClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const accessToken = sessionRes?.data?.session?.access_token;

      const res = await fetch("/api/repair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.formula) {
        throw new Error(data?.error || "Failed to verify and repair formula.");
      }

      const updatedSections = localNote.sections.map((sec) => {
        if (sec.id !== sectionId) return sec;

        if (typeof subSectionIndex === "number") {
          const updatedSubs = (sec.subSections || []).map((sub, sIdx) => {
            if (sIdx !== subSectionIndex) return sub;
            const updatedFormulas = [...(sub.formulas || [])];
            updatedFormulas[formulaIndex] = data.formula;
            return {
              ...sub,
              formulas: updatedFormulas,
            };
          });
          return {
            ...sec,
            subSections: updatedSubs,
          };
        } else {
          const updatedFormulas = [...(sec.formulas || [])];
          updatedFormulas[formulaIndex] = data.formula;
          return {
            ...sec,
            formulas: updatedFormulas,
          };
        }
      });

      const updatedNote: ClutchNote | PublishedHandout = {
        ...localNote,
        sections: updatedSections,
      };

      setLocalNote(updatedNote);
      onNoteUpdated?.(updatedNote);

      return {
        hallucinationDetected: Boolean(data.hallucinationDetected),
        summary: typeof data.summary === "string" ? data.summary : undefined,
      };
    },
    [sources, localNote, onNoteUpdated],
  );

  const displayNoiseRate =
    note.noiseReductionRate > 0 && note.noiseReductionRate <= 1
      ? Math.round(note.noiseReductionRate * 100)
      : Math.round(note.noiseReductionRate || 85);

  const unattachedDivergences = useMemo(
    () => getUnattachedDivergenceNotices(note),
    [note]
  );

  const handleCopyMarkdown = () => {
    const md = notesToMarkdown(note, t.notes) || note.rawMarkdown || "";
    navigator.clipboard.writeText(md).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleExportPdf = () => {
    if (!canExportCheatSheet) {
      if (onUpgradeClick) {
        onUpgradeClick();
      } else {
        setShowPdfUpgradePrompt(true);
      }
      return;
    }
    exportClutchNotePdf(note);
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(`note-sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4 animate-in fade-in duration-300 pb-16">
      {/* Compact Sticky Top Toolbar */}
      <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 bg-white/95 backdrop-blur-xs border border-[#e2e6db] rounded-xl px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5b6653] hover:text-[#1a2118] transition-colors cursor-pointer"
          >
            <ArrowLeft size={15} />
            <span>{t.notes.newDeckBtn}</span>
          </button>

          <span className="hidden sm:inline-block h-4 w-px bg-[#e2e6db]" />

          <span className="px-2.5 py-0.5 rounded-full bg-[#f7f8f4] border border-[#e2e6dc] text-[#4c5745] text-[11px] font-semibold">
            {note.originalSlideCount} {t.notes.slidesWord} → {note.estimatedDistilledPages} {t.notes.pagesWord}
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-[#edf5e8] border border-[#cde0c3] text-[#2e6320] text-[11px] font-bold">
            {displayNoiseRate}% {t.notes.noiseStripped}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick jump section anchors */}
          {note.sections.length > 1 && (
            <div className="hidden md:flex items-center gap-1 mr-1">
              {note.sections.map((sec) => (
                <button
                  key={sec.id}
                  onClick={() => scrollToSection(sec.id)}
                  title={sec.titleVi}
                  className="w-6 h-6 rounded text-[11px] font-bold text-[#5c6753] hover:text-[#991b1b] hover:bg-[#fdf2f2] transition-colors cursor-pointer"
                >
                  {sec.letter}
                </button>
              ))}
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyMarkdown}
            className="border-[#dce1d5] bg-white hover:bg-[#f7f8f4] text-[#3d4735] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            {copied ? <Check size={14} className="text-[#2e7d32]" /> : <Copy size={14} />}
            <span>{copied ? t.notes.copiedBtn : t.notes.copyMarkdownBtn}</span>
          </Button>

          {canExportCheatSheet ? (
            <Button
              size="sm"
              onClick={handleExportPdf}
              className="bg-[#b83d10] hover:bg-[#9e330d] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Printer size={14} />
              <span>{t.notes.exportPdfBtn}</span>
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportPdf}
              title={
                isVi
                  ? "Nâng cấp lên Vé Ôn Thi hoặc Pro để xuất PDF"
                  : "Upgrade to Cram Pass or Pro to export PDF"
              }
              aria-label={`${t.notes.exportPdfBtn} (${isVi ? "Cần nâng cấp Pro" : "Pro Upgrade Required"})`}
              className="border-[#fde68a] bg-[#fffbeb] hover:bg-[#fef3c7] text-[#92400e] text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Lock size={13} className="text-[#b45309]" />
              <span>{t.notes.exportPdfBtn}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#fde68a]/80 text-[#92400e] text-[10px] font-black uppercase tracking-wider">
                PRO
              </span>
            </Button>
          )}

          {onCreateQuiz && (
            <Button
              size="sm"
              onClick={() => onCreateQuiz(quizCount)}
              disabled={isCreatingQuiz}
              className="bg-[#b83811] hover:bg-[#9e2e0a] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-all"
            >
              {isCreatingQuiz ? (
                <RefreshCw size={13} className="animate-spin text-white" />
              ) : (
                <Zap size={13} className="fill-current text-white" />
              )}
              <span>
                {isCreatingQuiz
                  ? t.notes.generatingQuizBtn
                  : t.notes.createQuizBtn}
              </span>
            </Button>
          )}
        </div>
      </div>

      {showPdfUpgradePrompt && !canExportCheatSheet && (
        <div
          role="status"
          className="bg-[#fffbeb] border border-[#fde68a] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400e] shadow-2xs"
        >
          <div className="flex items-center gap-2 font-medium">
            <Lock size={14} className="text-[#b45309] shrink-0" />
            <span>
              {isVi
                ? "Xuất PDF chuẩn A4 dành cho gói Vé Ôn Thi 7 Ngày, Pro và Giảng Viên."
                : "PDF cheat sheet export is available on Cram Pass, Pro, and Tutor plans."}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowPdfUpgradePrompt(false)}
            className="text-xs font-bold text-[#b45309] hover:text-[#78350f] cursor-pointer"
          >
            {isVi ? "Đóng" : "Dismiss"}
          </button>
        </div>
      )}

      {/* Single Continuous Concise Study Handout Sheet */}
      <article className="bg-white border border-[#dcded6] rounded-xl px-6 py-8 sm:px-14 sm:py-12 shadow-sm relative overflow-hidden">
        {/* Subtle centered Clutch Arena watermark */}
        <div
          className="pointer-events-none select-none absolute inset-0 overflow-hidden opacity-[0.04] flex items-center justify-center z-0"
          aria-hidden="true"
        >
          <div className="flex flex-col items-center justify-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-icon.png" alt="" className="w-48 h-48 sm:w-64 sm:h-64 object-contain" />
            <span className="text-2xl sm:text-3xl font-black tracking-[0.25em] text-[#1a2118] uppercase">
              Clutch Arena
            </span>
          </div>
        </div>

        <div
          className="clutch-note-handout relative z-10 font-serif text-[#111827]"
          style={{ fontFamily: "var(--font-serif)" }}
        >
          {/* Top-left subtle course label */}
          <div className="text-xs sm:text-sm italic font-semibold text-[#374151] mb-4">
            {note.subject} — {t.notes.badge}
          </div>

          {/* Centered Chapter / Topic Title */}
          <h1 className="text-xl sm:text-[26px] font-bold text-[#991b1b] text-center uppercase tracking-wide mb-6 leading-snug">
            {note.title}
          </h1>

          {/* Global Unattached Textbook Divergence Notices */}
          {unattachedDivergences.global.length > 0 && (
            <div className="mb-6 space-y-2">
              {unattachedDivergences.global.map((notice, nIdx) => (
                <TextbookDivergenceCard key={nIdx} notice={notice} />
              ))}
            </div>
          )}

          {/* Continuous Flow of Alphabetical Sections */}
          <div className="space-y-6">
            {note.sections.map((section: NoteSection) => {
              const formulasIntroduceBullets =
                section.formulas.length > 0 &&
                !section.formulas[0].leadText &&
                Boolean(section.formulas[0].description?.trim().endsWith(":"));

              const hasStructuredTakeaways =
                section.keyTakeaways &&
                section.keyTakeaways.items &&
                section.keyTakeaways.items.length > 0;

              const fallbackTakeawayPoints: string[] = [];
              if (section.keyTakeaways && !hasStructuredTakeaways) {
                const kt = section.keyTakeaways;
                if (kt.summaryPoints && kt.summaryPoints.length > 0) {
                  fallbackTakeawayPoints.push(...kt.summaryPoints);
                }
              }

              const sectionUnattachedNotices =
                unattachedDivergences.perSection.get(section.id) || [];

              const formulasById = new Map<string, NoteFormula>();
              section.formulas.forEach((f) => {
                (f.formulaRefs || []).forEach((ref) => formulasById.set(ref, f));
              });
              (section.subSections || []).forEach((sub) => {
                sub.formulas.forEach((f) => {
                  (f.formulaRefs || []).forEach((ref) => formulasById.set(ref, f));
                });
              });

              return (
                <section
                  key={section.id}
                  id={`note-sec-${section.id}`}
                  className="pdf-section-block scroll-mt-20"
                >
                  {/* Section Heading & Slide Chips */}
                  <div className="pdf-section-header flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                    <h2 className="pdf-section-title-vi text-base sm:text-[17px] font-bold text-[#991b1b] tracking-wide">
                      {section.titleVi}
                    </h2>
                    {section.sourceSlides && section.sourceSlides.length > 0 && (
                      <SlideChip slides={section.sourceSlides} />
                    )}
                  </div>

                  {/* Section-level unattached divergence notices */}
                  {sectionUnattachedNotices.length > 0 && (
                    <div className="space-y-2 my-2.5">
                      {sectionUnattachedNotices.map((notice, nIdx) => (
                        <TextbookDivergenceCard key={nIdx} notice={notice} />
                      ))}
                    </div>
                  )}

                  {/* Bold 1-line Core Principle Statement */}
                  {section.coreStatement && (
                    <p className="pdf-core-statement text-sm sm:text-[15px] font-bold text-[#111827] text-center my-3 px-2 leading-relaxed">
                      <MathText content={section.coreStatement} inline />
                    </p>
                  )}

                  {/* Concise 1-line Overview / Lead-in */}
                  {section.overview && (
                    <p className="pdf-section-overview text-sm sm:text-[15px] text-[#1f2937] leading-relaxed mb-2">
                      <MathText content={section.overview} inline />
                    </p>
                  )}

                  {/* Section-level Bullets & Boxed Formulas in natural reading order */}
                  {formulasIntroduceBullets ? (
                    <>
                      {section.formulas.map((f, fIdx) => (
                        <FormulaBlock
                          key={fIdx}
                          formula={f}
                          onVerifyAndFixFormula={() =>
                            handleVerifyAndFixFormula(
                              section.id,
                              fIdx,
                              f,
                              section.titleVi,
                              section.sourceSlides,
                              undefined,
                            )
                          }
                        />
                      ))}
                      <BulletsBlock
                        groundedBullets={section.groundedBullets}
                        bulletPoints={section.bulletPoints}
                      />
                    </>
                  ) : (
                    <>
                      <BulletsBlock
                        groundedBullets={section.groundedBullets}
                        bulletPoints={section.bulletPoints}
                      />
                      {section.formulas.map((f, fIdx) => (
                        <FormulaBlock
                          key={fIdx}
                          formula={f}
                          onVerifyAndFixFormula={() =>
                            handleVerifyAndFixFormula(
                              section.id,
                              fIdx,
                              f,
                              section.titleVi,
                              section.sourceSlides,
                              undefined,
                            )
                          }
                        />
                      ))}
                    </>
                  )}

                  {/* Optional Teaching Blocks on Section */}
                  {section.blocks && section.blocks.length > 0 && (
                    <div className="space-y-3 my-3.5">
                      {section.blocks.map((block: TeachingBlock, bIdx: number) => (
                        <TeachingBlockView
                          key={block.id || bIdx}
                          block={block}
                          formulasById={formulasById}
                        />
                      ))}
                    </div>
                  )}

                  {/* Sub-Sections with Recipe Detection */}
                  {section.subSections && section.subSections.length > 0 && (
                    <div className="space-y-4 mt-3.5">
                      {section.subSections.map((sub, sIdx) => {
                        const isRecipe =
                          Boolean(sub.heading && /recipe|quy trình|các bước|step-by-step|calculation/i.test(sub.heading)) ||
                          (sub as { kind?: string }).kind === "recipe";

                        if (isRecipe) {
                          const stepItems =
                            sub.groundedBullets && sub.groundedBullets.length > 0
                              ? sub.groundedBullets.map((b) => b.text)
                              : sub.bulletPoints || [];
                          return (
                            <div
                              key={sIdx}
                              className="note-recipe-card pdf-recipe-card rounded-lg border border-emerald-300 bg-emerald-50/50 p-3.5 sm:p-4 my-3 font-sans"
                            >
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-200/80 text-emerald-900 text-[11px] font-bold uppercase tracking-wider">
                                  <Zap size={11} className="text-emerald-800" />
                                  <span>Recipe</span>
                                </span>
                                {sub.heading && (
                                  <h3 className="note-recipe-heading pdf-recipe-heading text-sm sm:text-[15px] font-bold text-emerald-950 font-serif">
                                    <MathText content={sub.heading} inline />
                                  </h3>
                                )}
                              </div>
                              {sub.leadIn && (
                                <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed mb-1.5 font-serif">
                                  <MathText content={sub.leadIn} inline />
                                </p>
                              )}
                              {stepItems.length > 0 && (
                                <ol className="pl-6 space-y-1 list-decimal text-sm sm:text-[15px] text-[#111827] my-2 font-serif">
                                  {stepItems.map((step, idx) => (
                                    <li key={idx} className="leading-relaxed">
                                      <MathText content={step} inline />
                                    </li>
                                  ))}
                                </ol>
                              )}
                              {sub.formulas.map((f, fIdx) => (
                                <FormulaBlock
                                  key={fIdx}
                                  formula={f}
                                  onVerifyAndFixFormula={() =>
                                    handleVerifyAndFixFormula(
                                      section.id,
                                      fIdx,
                                      f,
                                      section.titleVi,
                                      section.sourceSlides,
                                      sIdx,
                                    )
                                  }
                                />
                              ))}
                            </div>
                          );
                        }

                        return (
                          <div key={sIdx} className="pdf-subsection">
                            {sub.heading && (
                              <h3 className="pdf-sub-heading text-sm sm:text-[15px] font-bold text-[#111827] mb-1.5">
                                <MathText content={sub.heading} inline />
                              </h3>
                            )}
                            {sub.leadIn && (
                              <p className="text-sm sm:text-[15px] text-[#1f2937] leading-relaxed mb-1.5">
                                <MathText content={sub.leadIn} inline />
                              </p>
                            )}
                            <BulletsBlock
                              groundedBullets={sub.groundedBullets}
                              bulletPoints={sub.bulletPoints}
                            />
                            {sub.formulas.map((f, fIdx) => (
                              <FormulaBlock
                                key={fIdx}
                                formula={f}
                                onVerifyAndFixFormula={() =>
                                  handleVerifyAndFixFormula(
                                    section.id,
                                    fIdx,
                                    f,
                                    section.titleVi,
                                    section.sourceSlides,
                                    sIdx,
                                  )
                                }
                              />
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Crisp Boxed KEY TAKEAWAYS with Prominently Rendered Conditions */}
                  {section.keyTakeaways &&
                    (hasStructuredTakeaways || fallbackTakeawayPoints.length > 0 || section.keyTakeaways.boundaryConditions || section.keyTakeaways.modelSelectionRule || section.keyTakeaways.realWorldConditions) && (
                      <div className="pdf-takeaways-card my-5 border border-[#1f2937] bg-white px-5 py-4">
                        <div className="text-sm sm:text-[15px] font-bold text-[#991b1b] uppercase tracking-wide mb-2">
                          {!section.keyTakeaways.title ||
                          section.keyTakeaways.title.trim().toUpperCase() === "KEY TAKEAWAYS" ||
                          section.keyTakeaways.title.trim().toUpperCase() === "ĐIỂM CỐT LÕI" ||
                          section.keyTakeaways.title.trim().toUpperCase() === "ĐIỂM CỐT LÕI (KEY TAKEAWAYS)"
                            ? t.notes.keyTakeawaysHeading
                            : section.keyTakeaways.title}
                        </div>

                        {hasStructuredTakeaways ? (
                          <ol className="pl-6 space-y-2 list-decimal text-sm sm:text-[15px] text-[#111827]">
                            {section.keyTakeaways.items!.map((item, idx) => (
                              <li key={idx} className="leading-relaxed">
                                <div className="inline-flex flex-wrap items-center gap-1.5 align-middle mr-1.5">
                                  {item.slide && <SlideChip slide={item.slide} />}
                                  <ItemStatusChip
                                    status={item.status}
                                    reviewReason={item.reviewReason}
                                  />
                                </div>
                                <span className="align-middle">
                                  <MathText content={item.point} inline />
                                </span>
                                {item.reviewReason && item.status === "contradicted" && (
                                  <div className="text-xs rounded px-2 py-0.5 mt-1 font-sans text-rose-800 bg-rose-50/80 border border-rose-200/80">
                                    <span className="font-semibold">{t.notes.reviewNotePrefix} </span>
                                    {item.reviewReason}
                                  </div>
                                )}
                                {item.subBullets && item.subBullets.length > 0 && (
                                  <ul className="pl-6 mt-1 space-y-1 list-disc marker:text-[#111827]">
                                    {item.subBullets.map((sb, sbIdx) => (
                                      <li key={sbIdx} className="leading-relaxed">
                                        {sb.includes("→") && !sb.includes("$") && !sb.includes("\\") ? (
                                          <span>{sb}</span>
                                        ) : (
                                          <MathText content={sb} inline />
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </li>
                            ))}
                          </ol>
                        ) : fallbackTakeawayPoints.length > 0 ? (
                          <ol className="pl-6 space-y-1.5 list-decimal text-sm sm:text-[15px] text-[#111827]">
                            {fallbackTakeawayPoints.map((pt, idx) => (
                              <li key={idx} className="leading-relaxed">
                                {pt.includes("→") && !pt.includes("$") && !pt.includes("\\") ? (
                                  <span>{pt}</span>
                                ) : (
                                  <MathText content={pt} inline />
                                )}
                              </li>
                            ))}
                          </ol>
                        ) : null}

                        {/* Always prominently display boundary conditions, model rules, real world conditions */}
                        {(section.keyTakeaways.boundaryConditions ||
                          section.keyTakeaways.modelSelectionRule ||
                          section.keyTakeaways.realWorldConditions) && (
                          <div className="mt-3 pt-2.5 border-t border-red-200/60 space-y-1.5 text-xs sm:text-[13px] font-sans">
                            {section.keyTakeaways.boundaryConditions && (
                              <div className="flex items-start gap-1.5 text-[#991b1b] bg-red-50/70 border border-red-200/80 rounded px-2.5 py-1">
                                <span className="font-bold shrink-0">Boundary Condition:</span>
                                <span className="font-serif text-[#111827]">
                                  <MathText content={section.keyTakeaways.boundaryConditions} inline />
                                </span>
                              </div>
                            )}
                            {section.keyTakeaways.modelSelectionRule && (
                              <div className="flex items-start gap-1.5 text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded px-2.5 py-1">
                                <span className="font-bold shrink-0">Model Selection:</span>
                                <span className="font-serif text-[#111827]">
                                  <MathText content={section.keyTakeaways.modelSelectionRule} inline />
                                </span>
                              </div>
                            )}
                            {section.keyTakeaways.realWorldConditions && (
                              <div className="flex items-start gap-1.5 text-slate-800 bg-slate-50 border border-slate-200 rounded px-2.5 py-1">
                                <span className="font-bold shrink-0">Real-World Application:</span>
                                <span className="font-serif text-[#111827]">
                                  <MathText content={section.keyTakeaways.realWorldConditions} inline />
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                </section>
              );
            })}
          </div>
        </div>
      </article>

      {/* Quiz Deck Call-to-Action Banner */}
      {onCreateQuiz && (
        <div className="bg-gradient-to-br from-[#fff8f5] via-white to-[#fef6ee] border-2 border-[#fbd5c5] rounded-2xl p-6 sm:p-7 shadow-sm text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-5 font-sans">
          <div className="space-y-1.5 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#fbe0d5] text-[#b83811] text-xs font-bold uppercase tracking-wider">
              <Target size={13} />
              <span>{t.notes.quizCtaBadge}</span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#1f261b]">
              {t.notes.quizCtaTitle}
            </h3>
            <p className="text-xs sm:text-sm text-[#67705f] leading-relaxed">
              {t.notes.quizCtaDesc}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2.5 shrink-0">
            <select
              value={quizCount}
              onChange={(e) => setQuizCount(Number(e.target.value))}
              disabled={isCreatingQuiz}
              aria-label={t.upload.questionCount}
              className="px-3 py-2.5 bg-white border border-[#fbd5c5] rounded-xl text-xs sm:text-sm font-bold text-[#b83811] focus:outline-none focus:border-[#b83811] cursor-pointer shadow-2xs"
            >
              <option value={5}>5 {t.library.questionsCount}</option>
              <option value={10}>10 {t.library.questionsCount}</option>
              <option value={15}>15 {t.library.questionsCount}</option>
              <option value={20}>20 {t.library.questionsCount}</option>
            </select>

            <Button
              onClick={() => onCreateQuiz(quizCount)}
              disabled={isCreatingQuiz}
              className="px-6 py-3 bg-[#b83811] hover:bg-[#9e2e0a] text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all shrink-0"
            >
              {isCreatingQuiz ? (
                <>
                  <RefreshCw size={15} className="animate-spin text-white" />
                  <span>{t.notes.generatingQuizBtn}</span>
                </>
              ) : (
                <>
                  <Zap size={15} className="fill-current text-white" />
                  <span>{t.notes.createQuizBtn}</span>
                  <ArrowRight size={15} />
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
