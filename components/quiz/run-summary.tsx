import {
  ArrowRight,
  Check,
  RotateCcw,
  Trophy,
  BookOpen,
  Target,
  Flame,
  Zap,
  Sparkles,
  Download,
  FolderSync,
  FileText,
} from "lucide-react";
import { motion } from "framer-motion";
import type { GameState } from "@/lib/game/reducer";
import type { StudyPack } from "@/lib/schemas/question";
import type { ExamReadinessSummary } from "@/lib/game/cram-plan";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/ui/math-text";
import { useLanguage } from "@/lib/i18n/context";

export function RunSummary({
  state,
  pack,
  onRestart,
  onChangeDeck,
  onDebriefCoach,
  onExport,
  onSprintMissed,
  onExportCheatSheet,
  readiness,
  nextActionLabel,
  onNextStep,
  isMockFinal,
  mockFinalPassed,
  kitPercentile,
}: {
  state: GameState;
  pack: StudyPack;
  onRestart: () => void;
  onChangeDeck?: () => void;
  onDebriefCoach?: () => void;
  onExport?: () => void;
  onSprintMissed?: () => void;
  onExportCheatSheet?: () => void;
  readiness?: ExamReadinessSummary;
  nextActionLabel?: string;
  onNextStep?: () => void;
  isMockFinal?: boolean;
  mockFinalPassed?: boolean;
  kitPercentile?: { attemptCount: number; topPercent: number };
}) {
  const { t } = useLanguage();
  const correct = state.attempts.filter((a) => a.correct).length;
  const accuracy = state.attempts.length
    ? Math.round((correct / state.attempts.length) * 100)
    : 0;
  const passed = state.noLives ? accuracy >= 70 : state.lives > 0;
  return (
    <motion.section
      className="summary"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="summary-trophy">
        <Trophy size={38} />
      </div>
      <span className="eyebrow">
        {passed ? t.run.summaryEyebrowWon : t.run.summaryEyebrowLost}
      </span>
      <h1>{passed ? t.run.summaryTitleWon : t.run.summaryTitleLost}</h1>
      <p>{passed ? t.run.summarySubtitleWon : t.run.summarySubtitleLost}</p>
      {kitPercentile && kitPercentile.attemptCount > 0 && (
        <div
          data-testid="run-summary-percentile"
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#fff3ee] border border-[#fbd5c5] text-[#b83d10] text-xs sm:text-sm font-bold mt-3"
        >
          <Trophy size={15} className="shrink-0 text-[#e85d2a]" aria-hidden="true" />
          <span>
            {t.kit.percentileBanner
              .replace("{topPercent}", String(kitPercentile.topPercent))
              .replace("{attemptCount}", String(kitPercentile.attemptCount))}
          </span>
        </div>
      )}
      <div className="summary-stats">
        <div>
          <Zap size={19} />
          <strong>{state.score}</strong>
          <span>{t.run.xpEarned}</span>
        </div>
        <div>
          <Target size={19} />
          <strong>{accuracy}%</strong>
          <span>
            {t.run.accuracy} · {correct}/{state.attempts.length}
          </span>
        </div>
        <div>
          <Flame size={19} />
          <strong>{state.bestStreak}</strong>
          <span>{t.run.maxStreak}</span>
        </div>
      </div>
      {readiness && (
        <div
          className="w-full max-w-xl mx-auto mt-4 rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-4 text-left space-y-2"
          data-testid="summary-exam-readiness"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#1c211a]">
              {t.cramFlow.readinessDeltaLabel}:{" "}
              <span className="font-mono text-[#b83d10]">
                {readiness.readinessPct}%
              </span>
            </span>
            {isMockFinal && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${
                  mockFinalPassed
                    ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                    : "bg-amber-100 text-amber-900 border-amber-300"
                }`}
              >
                {mockFinalPassed
                  ? t.cramFlow.mockFinalPassedTitle
                  : t.cramFlow.mockFinalKeepGoingTitle}
              </span>
            )}
          </div>
          <div className="h-2 w-full rounded-full bg-[#eef0e9] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                readiness.readinessPct >= 80
                  ? "bg-emerald-600"
                  : readiness.readinessPct >= 50
                    ? "bg-amber-500"
                    : "bg-[#e85d2a]"
              }`}
              style={{ width: `${readiness.readinessPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#5d6754] flex-wrap">
            <span>
              {t.cramFlow.conceptsCovered
                .replace(
                  "{covered}",
                  String(
                    Math.max(0, readiness.totalTopics - readiness.untestedCount),
                  ),
                )
                .replace("{total}", String(readiness.totalTopics))}
            </span>
            {readiness.mockFinalBestScore !== null && (
              <span className="font-semibold text-[#1c211a]">
                {t.cramFlow.mockFinalScoreLabel.replace(
                  "{score}",
                  String(readiness.mockFinalBestScore),
                )}
              </span>
            )}
          </div>
        </div>
      )}
      {state.missed.length > 0 ? (
        <div className="summary-review">
          <h3>
            <BookOpen size={18} />
            {t.run.takeaways}
          </h3>
          {state.missed.map((id) => (
            <div className="takeaway" key={id}>
              <span
                className={
                  state.mastery[id] >= 2 ? "mastered-icon" : "review-icon"
                }
              >
                {state.mastery[id] >= 2 ? (
                  <Check size={17} />
                ) : (
                  <RotateCcw size={17} />
                )}
              </span>
              <div>
                <strong>
                  {pack.metadata[id]?.topic || t.nav.workspace}
                  <small>
                    {state.mastery[id] >= 2
                      ? t.run.masteryMastered
                      : t.run.masteryNeedsReview}
                  </small>
                </strong>
                <p>
                  <MathText
                    content={
                      pack.metadata[id]?.rule ||
                      pack.questions.find((q) => q.id === id)?.explanation
                    }
                  />
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="perfect-note">
          <Check size={17} />
          {t.run.perfectRun}
        </div>
      )}
      <div className="summary-actions flex flex-wrap items-center justify-center gap-3">
        {onNextStep && nextActionLabel && (
          <Button
            onClick={onNextStep}
            type="button"
            className="bg-[#e85d2a] hover:bg-[#d14f20] text-[#18181b] font-bold"
            data-testid="summary-next-cram-step"
          >
            <span>{nextActionLabel}</span>
            <ArrowRight size={17} />
          </Button>
        )}
        {onSprintMissed && state.missed.length > 0 && (
          <Button variant="dark" onClick={onSprintMissed} type="button">
            <Zap size={17} />
            {t.run.weakSpotSprint} ({state.missed.length})
          </Button>
        )}
        {onExportCheatSheet && (
          <Button variant="outline" onClick={onExportCheatSheet} type="button" className="cheat-sheet-btn">
            <FileText size={17} className="text-amber-600" />
            <span>{t.run.cheatSheetBtn}</span>
          </Button>
        )}
        {onExport && (
          <Button variant="outline" onClick={onExport} type="button">
            <Download size={17} />
            {t.run.exportDeck}
          </Button>
        )}
        {onDebriefCoach && (
          <Button variant="outline" onClick={onDebriefCoach} type="button">
            <Sparkles size={17} />
            {t.run.debriefCoach}
          </Button>
        )}
        {onChangeDeck && (
          <Button variant="outline" onClick={onChangeDeck} type="button">
            <FolderSync size={17} />
            {t.run.changeDeck}
          </Button>
        )}
        <Button onClick={onRestart}>
          {t.run.playAgain} <ArrowRight size={17} />
        </Button>
      </div>
      <p className="summary-footnote">{t.run.summaryFootnote}</p>
    </motion.section>
  );
}
