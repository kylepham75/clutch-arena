import { Clock3, Flame, Heart, Target, Zap } from "lucide-react";
import { motion } from "framer-motion";
import { streakLabel } from "@/lib/game/scoring";
import type { GameState } from "@/lib/game/reducer";
import { useLanguage } from "@/lib/i18n/context";

export function GameHud({
  state,
  onToggleUntimed,
}: {
  state: GameState;
  onToggleUntimed?: () => void;
}) {
  const { t } = useLanguage();
  const totalAttempts = state.attempts.length;
  const correctCount = state.attempts.filter((a) => a.correct).length;
  const accuracy = totalAttempts
    ? Math.round((correctCount / totalAttempts) * 100)
    : 0;

  return (
    <div
      className="game-hud"
      style={{
        gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
      }}
    >
      <div className="hud-cell">
        <span className="hud-label">
          <Zap size={15} />
          {t.run.score}
        </span>
        <strong data-testid="score">
          {state.score.toLocaleString()}
          <small> XP</small>
        </strong>
      </div>
      <div className={`hud-cell ${state.streak >= 3 ? "streak-hot" : ""}`}>
        <span className="hud-label">
          <Flame size={15} />
          {t.run.streak}
        </span>
        <strong>
          <span data-testid="streak">{state.streak}</span>
          <span className="multiplier">{streakLabel(state.streak)}</span>
        </strong>
      </div>
      {state.noLives ? (
        <div className="hud-cell" data-testid="quick-check-target">
          <span className="hud-label">
            <Target size={15} />
            {t.run.quickCheckTarget}
          </span>
          <strong>
            {accuracy}%
            <small>
              {correctCount}/{totalAttempts}
            </small>
          </strong>
        </div>
      ) : (
        <div className="hud-cell">
          <span className="hud-label">{t.run.livesHud}</span>
          <div
            className="hearts"
            aria-label={`${state.lives} ${t.run.livesRemainingAria}`}
            data-testid="lives"
          >
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                animate={{ scale: i < state.lives ? 1 : 0.85 }}
              >
                <Heart
                  size={25}
                  strokeWidth={1.7}
                  className={i < state.lives ? "heart-alive" : "heart-lost"}
                  fill={i < state.lives ? "currentColor" : "none"}
                />
              </motion.span>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        data-testid="hud-untimed-toggle"
        aria-pressed={Boolean(state.untimed)}
        onClick={() => onToggleUntimed?.()}
        className={`hud-cell cursor-pointer text-left transition-all rounded-lg p-1.5 flex flex-col justify-center border-0 ${
          state.untimed
            ? "bg-amber-500/10 hover:bg-amber-500/15 text-amber-900 dark:text-amber-200"
            : "hover:bg-stone-50 dark:hover:bg-stone-800/50 text-stone-700 dark:text-stone-300"
        }`}
        title={state.untimed ? t.run.switchToTimed : t.run.switchToUntimed}
      >
        <span className="hud-label flex items-center gap-1.5 text-[11px]">
          <Clock3
            size={14}
            className={state.untimed ? "text-amber-600" : "text-stone-400"}
          />
          {state.untimed ? t.run.switchToTimed : t.run.switchToUntimed}
        </span>
        <strong className="text-xs sm:text-[13px] font-bold mt-0.5 leading-snug">
          {state.untimed ? t.run.untimedNoLivesDefault : t.run.timedModeToggle}
        </strong>
      </button>
    </div>
  );
}
