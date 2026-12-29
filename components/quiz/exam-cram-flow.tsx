"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  FileSpreadsheet,
  FileText,
  Flame,
  Lock,
  ShieldCheck,
  Target,
  Timer,
  Upload,
} from "lucide-react";
import {
  computeDaysUntilExam,
  type CramPlanSummary,
  type CramStageId,
  type ExamGoal,
} from "@/lib/game/cram-plan";
import { useLanguage } from "@/lib/i18n/context";
import { isPaidTier, type UserTier } from "@/lib/pricing/tiers";
import { Button } from "@/components/ui/button";

export interface NightCompletionStatus {
  sheetViewed?: boolean;
  quickCheckPassed?: boolean;
  bestScore?: number | null;
}

export function ExamCramFlow({
  plan,
  goal,
  hasPack,
  tier = "contender",
  onUpgradeClick,
  nightCompletions,
  onSaveGoal,
  onUploadSlides,
  onStartNight1Diagnostic,
  onStartNight2WeakSpots,
  onStartNight3MockFinal,
  onOpenNotes,
  onExportCheatSheet,
}: {
  plan: CramPlanSummary;
  goal: ExamGoal | null;
  hasPack: boolean;
  tier?: UserTier;
  onUpgradeClick?: (reason?: string) => void;
  nightCompletions?: Partial<Record<1 | 2 | 3, NightCompletionStatus>>;
  onSaveGoal: (goal: ExamGoal) => void;
  onUploadSlides: () => void;
  onStartNight1Diagnostic: () => void;
  onStartNight2WeakSpots: () => void;
  onStartNight3MockFinal: () => void;
  onOpenNotes: () => void;
  onExportCheatSheet: () => void;
}) {
  const { t } = useLanguage();
  const [editingGoal, setEditingGoal] = useState(false);
  const [showGuarantee, setShowGuarantee] = useState(false);
  const [courseName, setCourseName] = useState(goal?.courseName ?? "");
  const [examDateIso, setExamDateIso] = useState(goal?.examDateIso ?? "");

  useEffect(() => {
    if (!editingGoal) {
      setCourseName(goal?.courseName ?? "");
      setExamDateIso(goal?.examDateIso ?? "");
    }
  }, [goal, editingGoal]);

  const daysLeft = computeDaysUntilExam(goal?.examDateIso);
  const { readiness } = plan;
  const coveredCount = Math.max(0, readiness.totalTopics - readiness.untestedCount);
  const hasPaidAccess = isPaidTier(tier ?? "contender");

  const hasNightCompletions = nightCompletions !== undefined;
  const allSheetsViewed =
    nightCompletions?.[1]?.sheetViewed === true &&
    nightCompletions?.[2]?.sheetViewed === true &&
    nightCompletions?.[3]?.sheetViewed === true;
  const allQuickChecksPassed = hasNightCompletions
    ? nightCompletions?.[1]?.quickCheckPassed === true &&
      nightCompletions?.[2]?.quickCheckPassed === true &&
      nightCompletions?.[3]?.quickCheckPassed === true
    : readiness.mockFinalPassed;
  const guaranteeComplete = hasNightCompletions
    ? allSheetsViewed && allQuickChecksPassed
    : readiness.guaranteeEligible;

  const statusLabel =
    readiness.status === "exam_ready"
      ? t.cramFlow.statusExamReady
      : readiness.status === "on_track"
        ? t.cramFlow.statusOnTrack
        : readiness.status === "at_risk"
          ? t.cramFlow.statusAtRisk
          : t.cramFlow.statusNotStarted;

  const statusDotClass =
    readiness.status === "exam_ready"
      ? "bg-emerald-600"
      : readiness.status === "on_track"
        ? "bg-amber-500"
        : readiness.status === "at_risk"
          ? "bg-[#e85d2a]"
          : "bg-[#9ba493]";

  const countdownLabel =
    daysLeft === null
      ? t.cramFlow.noDateSet
      : daysLeft === 0
        ? t.cramFlow.examToday
        : t.cramFlow.daysLeft.replace("{n}", String(daysLeft));

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveGoal({
      courseName: courseName.trim(),
      examDateIso: examDateIso.trim(),
      targetPassScore: goal?.targetPassScore ?? 75,
      ...(typeof goal?.mockFinalBestScore === "number"
        ? { mockFinalBestScore: goal.mockFinalBestScore }
        : {}),
      ...(goal?.mockFinalPassedAt
        ? { mockFinalPassedAt: goal.mockFinalPassedAt }
        : {}),
    });
    setEditingGoal(false);
  };

  const handleStageClick = (stageId: CramStageId) => {
    if (!hasPaidAccess && stageId !== "night1_triage") {
      onUpgradeClick?.(t.cramFlow.nightLockedReason);
      return;
    }
    if (!hasPack) {
      onUploadSlides();
      return;
    }
    if (stageId === "night1_triage") onStartNight1Diagnostic();
    else if (stageId === "night2_weak_spots") onStartNight2WeakSpots();
    else onStartNight3MockFinal();
  };

  const primaryAction = (() => {
    switch (plan.nextAction) {
      case "upload":
        return {
          label: t.cramFlow.ctaUpload,
          desc: t.cramFlow.ctaUploadDesc,
          onClick: onUploadSlides,
          icon: <Upload size={16} />,
          secondaryLabel: t.cramFlow.secondaryCheatSheet,
          secondaryOnClick: onOpenNotes,
          secondaryIcon: <FileSpreadsheet size={15} />,
        };
      case "diagnostic_drill":
        return {
          label: t.cramFlow.ctaNight1,
          desc: t.cramFlow.ctaNight1Desc,
          onClick: onStartNight1Diagnostic,
          icon: <Target size={16} />,
          secondaryLabel: t.cramFlow.secondaryCheatSheet,
          secondaryOnClick: onOpenNotes,
          secondaryIcon: <FileSpreadsheet size={15} />,
        };
      case "weak_spot_sprint":
        return {
          label: t.cramFlow.ctaNight2,
          desc: t.cramFlow.ctaNight2Desc,
          onClick: onStartNight2WeakSpots,
          icon: <Flame size={16} />,
          secondaryLabel: t.cramFlow.secondaryCheatSheet,
          secondaryOnClick: onOpenNotes,
          secondaryIcon: <FileSpreadsheet size={15} />,
        };
      case "mock_final":
        return {
          label: t.cramFlow.ctaNight3,
          desc: t.cramFlow.ctaNight3Desc.replace(
            "{target}",
            String(readiness.targetPassScore),
          ),
          onClick: onStartNight3MockFinal,
          icon: <Timer size={16} />,
          secondaryLabel: t.cramFlow.secondaryExportPdf,
          secondaryOnClick: onExportCheatSheet,
          secondaryIcon: <FileText size={15} />,
        };
      case "review_cheat_sheet":
      default:
        return {
          label: t.cramFlow.ctaReady,
          desc: t.cramFlow.ctaReadyDesc,
          onClick: onExportCheatSheet,
          icon: <FileText size={16} />,
          secondaryLabel: t.cramFlow.ctaNight3,
          secondaryOnClick: onStartNight3MockFinal,
          secondaryIcon: <Timer size={15} />,
        };
    }
  })();

  const stageMeta: Record<CramStageId, { title: string }> = {
    night1_triage: { title: t.cramFlow.night1Title },
    night2_weak_spots: { title: t.cramFlow.night2Title },
    night3_mock_final: { title: t.cramFlow.night3Title },
  };

  return (
    <section
      className="mb-4 rounded-2xl border border-[#e2e5dc] bg-white p-4 space-y-3"
      aria-label={t.cramFlow.title}
      data-testid="exam-cram-flow"
    >
      {/* Compact Single-Row Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <button
            type="button"
            onClick={() => setEditingGoal((prev) => !prev)}
            aria-expanded={editingGoal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#fafbf9] border border-[#e2e5dc] text-[#1c211a] hover:border-[#e85d2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors cursor-pointer"
            data-testid="exam-goal-toggle"
          >
            <CalendarClock
              size={13}
              aria-hidden="true"
              className="text-[#b83d10] shrink-0"
            />
            <span className="truncate max-w-[200px]">
              {goal?.courseName ? `${goal.courseName} · ` : ""}
              {countdownLabel}
            </span>
          </button>

          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-[#fafbf9] border border-[#e2e5dc] text-[#1c211a]"
            title={`${statusLabel} · ${t.cramFlow.conceptsCovered
              .replace("{covered}", String(coveredCount))
              .replace("{total}", String(readiness.totalTopics))}`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`}
              aria-hidden="true"
            />
            <strong
              className="font-bold font-mono tabular-nums"
              data-testid="exam-readiness-pct"
            >
              {readiness.readinessPct}%
            </strong>
            <span className="text-[#5d6754] tabular-nums">
              {coveredCount}/{readiness.totalTopics}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowGuarantee((prev) => !prev)}
            aria-expanded={showGuarantee}
            aria-controls="cram-guarantee-panel"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#fafbf9] border border-[#e2e5dc] text-[#454d40] hover:text-[#1c211a] hover:border-[#c8cfc0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors cursor-pointer"
          >
            <ShieldCheck
              size={13}
              aria-hidden="true"
              className={
                guaranteeComplete
                  ? "text-emerald-600 shrink-0"
                  : "text-[#b83d10] shrink-0"
              }
            />
            <span>
              {guaranteeComplete
                ? t.cramFlow.guaranteeUnlocked
                : t.cramFlow.guaranteeTitle}
            </span>
          </button>
        </div>

        <div
          className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap"
          data-testid="exam-cram-next-cta"
        >
          <Button
            type="button"
            onClick={primaryAction.onClick}
            className="bg-[#e85d2a] hover:bg-[#d14f20] text-[#18181b] font-bold text-xs h-9 px-3.5 rounded-lg cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors"
          >
            <span aria-hidden="true">{primaryAction.icon}</span>
            <span>{primaryAction.label}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Button>
          {hasPack && (
            <Button
              type="button"
              variant="outline"
              onClick={primaryAction.secondaryOnClick}
              className="border-[#d8ded0] bg-white hover:bg-[#f6f8f2] text-[#1c211a] font-medium text-xs h-9 px-3 rounded-lg cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors"
            >
              <span aria-hidden="true">{primaryAction.secondaryIcon}</span>
              <span>{primaryAction.secondaryLabel}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Inline Exam Goal Editor (Progressive Disclosure) */}
      {editingGoal && (
        <form
          onSubmit={handleGoalSubmit}
          className="border-t border-[#e2e5dc] pt-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          data-testid="exam-goal-form"
        >
          <div className="sm:col-span-5">
            <label
              htmlFor="cram-goal-course"
              className="block text-[11px] font-medium text-[#454d40] mb-1"
            >
              {t.cramFlow.courseTitleLabel}
            </label>
            <input
              id="cram-goal-course"
              name="courseName"
              type="text"
              autoComplete="off"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder={t.cramFlow.coursePlaceholder}
              maxLength={120}
              className="w-full h-9 px-3 rounded-lg border border-[#d8ded0] bg-[#fafbf9] text-xs text-[#1c211a] placeholder:text-[#76806e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 focus-visible:border-[#e85d2a]"
            />
          </div>
          <div className="sm:col-span-4">
            <label
              htmlFor="cram-goal-date"
              className="block text-[11px] font-medium text-[#454d40] mb-1"
            >
              {t.cramFlow.examDateLabel}
            </label>
            <input
              id="cram-goal-date"
              name="examDateIso"
              type="date"
              autoComplete="off"
              value={examDateIso}
              onChange={(e) => setExamDateIso(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#d8ded0] bg-[#fafbf9] text-xs text-[#1c211a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 focus-visible:border-[#e85d2a]"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-2">
            <Button
              type="submit"
              size="sm"
              className="flex-1 h-9 bg-[#e85d2a] hover:bg-[#d14f20] text-[#18181b] font-bold text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60"
            >
              {t.cramFlow.saveGoal}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingGoal(false)}
              className="h-9 text-xs border-[#e2e5dc] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60"
            >
              {t.cramFlow.cancel}
            </Button>
          </div>
        </form>
      )}

      {/* Sleek Single-Row 3-Night Stepper */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2" role="list">
        {plan.stages.map((stage) => {
          const meta = stageMeta[stage.id];
          const isCurrent = stage.status === "current";
          const isDone = stage.status === "done";
          const isNight1 = stage.id === "night1_triage";
          const isLocked = !hasPaidAccess && !isNight1;
          return (
            <button
              key={stage.id}
              type="button"
              role="listitem"
              onClick={() => handleStageClick(stage.id)}
              className={`text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 ${
                isCurrent
                  ? "border-[#e85d2a] bg-[#fffaf7]"
                  : isDone
                    ? "border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50"
                    : "border-[#e2e5dc] bg-[#fafbf9] hover:bg-[#f4f6f0]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1c211a] flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0 ${
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-[#e85d2a] text-[#18181b]"
                          : "bg-[#e7ebe2] text-[#4d5645]"
                    }`}
                  >
                    {isDone ? (
                      <Check size={11} strokeWidth={3} aria-hidden="true" />
                    ) : isNight1 ? (
                      "1"
                    ) : stage.id === "night2_weak_spots" ? (
                      "2"
                    ) : (
                      "3"
                    )}
                  </span>
                  <span className="truncate">{meta.title}</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!hasPaidAccess && isNight1 && (
                    <span
                      className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                      data-testid="cram-night-free-badge"
                    >
                      {t.cramFlow.nightFreeBadge}
                    </span>
                  )}
                  {isLocked && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-[#f3f5ee] text-[#5d6754] border border-[#e2e5dc]"
                      data-testid={`cram-night-locked-badge-${stage.id}`}
                    >
                      <Lock size={10} aria-hidden="true" />
                      <span>{t.cramFlow.nightLockedBadge}</span>
                    </span>
                  )}
                  <span className="text-[11px] font-mono tabular-nums font-medium text-[#5d6754]">
                    {stage.progressPct}%
                  </span>
                </div>
              </div>
              <div className="h-1 w-full rounded-full bg-[#e9ede3] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    isDone
                      ? "bg-emerald-600"
                      : isCurrent
                        ? "bg-[#e85d2a]"
                        : "bg-[#cbd2c4]"
                  }`}
                  style={{ width: `${stage.progressPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Collapsible Guarantee Checklist */}
      {showGuarantee && (
        <div
          id="cram-guarantee-panel"
          className="border-t border-[#e2e5dc] pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#454d40]"
        >
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <li className="flex items-center gap-1.5">
              <span
                className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                  allSheetsViewed
                    ? "bg-emerald-600 text-white"
                    : "bg-[#eef0e9] text-[#5d6754]"
                }`}
              >
                {allSheetsViewed && (
                  <Check size={10} strokeWidth={3} aria-hidden="true" />
                )}
              </span>
              <span
                className={
                  allSheetsViewed ? "font-semibold text-emerald-900" : ""
                }
              >
                {t.cramFlow.guaranteeSheetsCheck}
              </span>
            </li>
            <li className="flex items-center gap-1.5">
              <span
                className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                  allQuickChecksPassed
                    ? "bg-emerald-600 text-white"
                    : "bg-[#eef0e9] text-[#5d6754]"
                }`}
              >
                {allQuickChecksPassed && (
                  <Check size={10} strokeWidth={3} aria-hidden="true" />
                )}
              </span>
              <span
                className={
                  allQuickChecksPassed ? "font-semibold text-emerald-900" : ""
                }
              >
                {t.cramFlow.guaranteeQuickChecksCheck}
                {readiness.mockFinalBestScore !== null
                  ? ` (${readiness.mockFinalBestScore}%)`
                  : ""}
              </span>
            </li>
          </ul>
          <p className="text-[11px] text-[#5d6754] sm:text-right max-w-sm">
            {t.cramFlow.guaranteeRetakeNote}
          </p>
        </div>
      )}
    </section>
  );
}
