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

  const statusClass =
    readiness.status === "exam_ready"
      ? "bg-emerald-100 text-emerald-900 border-emerald-300"
      : readiness.status === "on_track"
        ? "bg-amber-100 text-amber-900 border-amber-300"
        : readiness.status === "at_risk"
          ? "bg-rose-100 text-rose-900 border-rose-300"
          : "bg-[#eef0e9] text-[#454d40] border-[#e2e5dc]";

  const readinessBarColor =
    readiness.status === "exam_ready"
      ? "bg-emerald-600"
      : readiness.status === "on_track"
        ? "bg-amber-500"
        : readiness.status === "at_risk"
          ? "bg-[#e85d2a]"
          : "bg-[#b8bfb0]";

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

  const stageMeta: Record<CramStageId, { title: string; desc: string }> = {
    night1_triage: {
      title: t.cramFlow.night1Title,
      desc: t.cramFlow.night1Desc,
    },
    night2_weak_spots: {
      title: t.cramFlow.night2Title,
      desc: t.cramFlow.night2Desc,
    },
    night3_mock_final: {
      title: t.cramFlow.night3Title,
      desc: t.cramFlow.night3Desc,
    },
  };

  return (
    <section
      className="mb-5 rounded-2xl border border-[#e2e5dc] bg-[#fafbf9] p-5 sm:p-6 shadow-xs space-y-5"
      aria-label={t.cramFlow.title}
      data-testid="exam-cram-flow"
    >
      {/* Top Bar: Title, Exam Countdown Pill & Pass Readiness Gauge */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#e85d2a]/12 text-[#b83d10] border border-[#e85d2a]/25">
              <Flame size={12} />
              {t.cramFlow.badge}
            </span>
            <button
              type="button"
              onClick={() => setEditingGoal((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-[#e2e5dc] text-[#1c211a] hover:border-[#e85d2a] transition-colors cursor-pointer"
              data-testid="exam-goal-toggle"
            >
              <CalendarClock size={12} className="text-[#b83d10]" />
              <span>
                {goal?.courseName ? `${goal.courseName} · ` : ""}
                {countdownLabel}
              </span>
              {daysLeft !== null && (
                <span className="text-[#5d6754] underline ml-0.5">
                  {t.cramFlow.editExamDate}
                </span>
              )}
            </button>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1c211a] tracking-tight">
            {t.cramFlow.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#5d6754] max-w-2xl">
            {t.cramFlow.subtitle}
          </p>
        </div>

        {/* Pass Readiness Gauge */}
        <div className="w-full lg:w-72 shrink-0 rounded-xl border border-[#e2e5dc] bg-white p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1c211a]">
              {t.cramFlow.passReadiness}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${statusClass}`}
            >
              {statusLabel}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <strong
              className="text-2xl font-extrabold text-[#1c211a] font-mono"
              data-testid="exam-readiness-pct"
            >
              {readiness.readinessPct}%
            </strong>
            <span className="text-[11px] font-medium text-[#5d6754]">
              {t.cramFlow.conceptsCovered
                .replace("{covered}", String(coveredCount))
                .replace("{total}", String(readiness.totalTopics))}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#eef0e9] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${readinessBarColor}`}
              style={{ width: `${readiness.readinessPct}%` }}
            />
          </div>
          {readiness.weakCount > 0 && (
            <p className="text-[11px] font-semibold text-[#b83d10]">
              {t.cramFlow.weakCountLabel.replace(
                "{n}",
                String(readiness.weakCount),
              )}
              {plan.weakTopics.length > 0
                ? ` · ${plan.weakTopics.join(", ")}`
                : ""}
            </p>
          )}
        </div>
      </div>

      {/* Inline Exam Goal Editor */}
      {editingGoal && (
        <form
          onSubmit={handleGoalSubmit}
          className="rounded-xl border border-[#e2e5dc] bg-white p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          data-testid="exam-goal-form"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-[#454d40] mb-1">
              {t.cramFlow.coursePlaceholder}
            </label>
            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder={t.cramFlow.coursePlaceholder}
              maxLength={120}
              className="w-full h-9 px-3 rounded-lg border border-[#d8ded0] bg-[#fafbf9] text-sm text-[#1c211a] focus:outline-none focus:border-[#e85d2a]"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-[#454d40] mb-1">
              {t.cramFlow.examDateLabel}
            </label>
            <input
              type="date"
              value={examDateIso}
              onChange={(e) => setExamDateIso(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#d8ded0] bg-[#fafbf9] text-sm text-[#1c211a] focus:outline-none focus:border-[#e85d2a]"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-2">
            <Button
              type="submit"
              size="sm"
              className="flex-1 h-9 bg-[#e85d2a] hover:bg-[#d14f20] text-[#18181b] font-bold text-xs"
            >
              {t.cramFlow.saveGoal}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingGoal(false)}
              className="h-9 text-xs border-[#e2e5dc]"
            >
              {t.cramFlow.cancel}
            </Button>
          </div>
        </form>
      )}

      {/* Interactive 3-Night Stepper */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="list">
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
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer space-y-2 ${
                isCurrent
                  ? "border-[#e85d2a] bg-white ring-1 ring-[#e85d2a]/40 shadow-2xs"
                  : isDone
                    ? "border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50"
                    : "border-[#e2e5dc] bg-white/70 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1c211a] flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-[#e85d2a] text-[#18181b]"
                          : "bg-[#eef0e9] text-[#5d6754]"
                    }`}
                  >
                    {isDone ? (
                      <Check size={12} strokeWidth={3} />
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
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"
                      data-testid="cram-night-free-badge"
                    >
                      {t.cramFlow.nightFreeBadge}
                    </span>
                  )}
                  {isLocked && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#fff1eb] text-[#b83d10] border border-[#f5d2c2]"
                      data-testid={`cram-night-locked-badge-${stage.id}`}
                    >
                      <Lock size={10} />
                      <span>{t.cramFlow.nightLockedBadge}</span>
                    </span>
                  )}
                  <span className="text-[11px] font-mono font-semibold text-[#5d6754]">
                    {stage.progressPct}%
                  </span>
                </div>
              </div>
              <p className="text-[11.5px] leading-snug text-[#5d6754]">
                {meta.desc}
              </p>
              <div className="h-1.5 w-full rounded-full bg-[#eef0e9] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isDone ? "bg-emerald-600" : isCurrent ? "bg-[#e85d2a]" : "bg-[#cbd2c4]"
                  }`}
                  style={{ width: `${stage.progressPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Single Primary Next-Step CTA + Pass Guarantee Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <div
          className="lg:col-span-8 rounded-xl border border-[#f5d2c2] bg-[#fff8f4] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          data-testid="exam-cram-next-cta"
        >
          <div className="space-y-1 min-w-0">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#b83d10]">
              {t.cramFlow.recommendedNext}
            </span>
            <p className="text-xs sm:text-sm font-medium text-[#1c211a]">
              {primaryAction.desc}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <Button
              type="button"
              onClick={primaryAction.onClick}
              className="bg-[#e85d2a] hover:bg-[#d14f20] text-[#18181b] font-bold text-xs sm:text-sm h-10 px-4 rounded-xl cursor-pointer inline-flex items-center gap-2"
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
              <ArrowRight size={15} />
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={primaryAction.secondaryOnClick}
              className="border-[#d8ded0] bg-white hover:bg-[#f6f8f2] text-[#1c211a] font-semibold text-xs h-10 px-3 rounded-xl cursor-pointer inline-flex items-center gap-1.5"
            >
              {primaryAction.secondaryIcon}
              <span>{primaryAction.secondaryLabel}</span>
            </Button>
          </div>
        </div>

        {/* Pass Guarantee Checklist */}
        <div className="lg:col-span-4 rounded-xl border border-[#e2e5dc] bg-white p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c211a]">
            <ShieldCheck
              size={15}
              className={
                guaranteeComplete ? "text-emerald-600" : "text-[#b83d10]"
              }
            />
            <span>
              {guaranteeComplete
                ? t.cramFlow.guaranteeUnlocked
                : t.cramFlow.guaranteeTitle}
            </span>
          </div>
          <ul className="space-y-1.5 text-[11.5px] text-[#454d40]">
            <li className="flex items-center gap-2">
              <span
                className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                  allSheetsViewed
                    ? "bg-emerald-600 text-white"
                    : "bg-[#eef0e9] text-[#5d6754]"
                }`}
              >
                {allSheetsViewed && <Check size={10} strokeWidth={3} />}
              </span>
              <span
                className={
                  allSheetsViewed ? "font-semibold text-emerald-900" : ""
                }
              >
                {t.cramFlow.guaranteeSheetsCheck}
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span
                className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                  allQuickChecksPassed
                    ? "bg-emerald-600 text-white"
                    : "bg-[#eef0e9] text-[#5d6754]"
                }`}
              >
                {allQuickChecksPassed && <Check size={10} strokeWidth={3} />}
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
          <p className="text-[10.5px] leading-snug text-[#5d6754]">
            {t.cramFlow.guaranteeRetakeNote}
          </p>
        </div>
      </div>
    </section>
  );
}
