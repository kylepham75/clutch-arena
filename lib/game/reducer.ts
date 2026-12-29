import type { QuestionItem } from "../schemas/question";
import {
  QUESTION_DURATION_MS,
  STARTING_LIVES,
  WRONG_ANSWER_PAUSE_MS,
} from "./constants";
import { pointsForStreak } from "./scoring";

export type QueueEntry = { id: string; variant: boolean; review: boolean };
export type Attempt = {
  id: string;
  variant: boolean;
  selected: number | null;
  correct: boolean;
  points: number;
};
export type GameState = {
  phase: "ready" | "answering" | "feedback" | "paused" | "finished";
  questions: QuestionItem[];
  queue: QueueEntry[];
  index: number;
  lives: number;
  score: number;
  streak: number;
  bestStreak: number;
  deadline: number;
  unlockAt: number;
  pausedRemaining: number;
  attempts: Attempt[];
  missed: string[];
  mastery: Record<string, number>;
  mode: "exact" | "variants";
  untimed: boolean;
  noLives: boolean;
};
export type GameAction =
  | {
      type: "START";
      now: number;
      mode: "exact" | "variants";
      untimed?: boolean;
      noLives?: boolean;
    }
  | { type: "ANSWER"; choice: number | null; now: number; index: number }
  | { type: "NEXT"; now: number }
  | { type: "PAUSE"; now: number }
  | { type: "RESUME"; now: number }
  | { type: "RESET" }
  | { type: "LOAD_PACK"; questions: QuestionItem[] }
  | { type: "TOGGLE_UNTIMED"; now?: number; untimed?: boolean; noLives?: boolean }
  | { type: "UPDATE_QUESTION"; question: QuestionItem; now?: number };

export function createGame(questions: QuestionItem[]): GameState {
  return {
    phase: "ready",
    questions,
    queue: [],
    index: 0,
    lives: STARTING_LIVES,
    score: 0,
    streak: 0,
    bestStreak: 0,
    deadline: 0,
    unlockAt: 0,
    pausedRemaining: 0,
    attempts: [],
    missed: [],
    mastery: {},
    mode: "exact",
    untimed: true,
    noLives: true,
  };
}

export function activeQuestion(state: GameState) {
  const entry = state.queue[state.index];
  const original = state.questions.find((q) => q.id === entry?.id);
  if (!original) return null;
  return {
    ...original,
    ...(entry.variant ? original.conceptVariant : {}),
    entry,
  };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "START": {
      if (state.phase !== "ready" || !state.questions.length) return state;
      const untimed = Boolean(action.untimed ?? state.untimed);
      const noLives = Boolean(
        action.noLives ??
          (action.untimed !== undefined ? action.untimed : state.noLives),
      );
      return {
        ...createGame(state.questions),
        untimed,
        noLives,
        mode: action.mode,
        phase: "answering",
        queue: state.questions.map((q) => ({
          id: q.id,
          variant: action.mode === "variants",
          review: false,
        })),
        deadline: action.now + QUESTION_DURATION_MS,
      };
    }
    case "ANSWER": {
      if (state.phase !== "answering" || action.index !== state.index)
        return state;
      if (
        action.choice !== null &&
        (!Number.isInteger(action.choice) ||
          action.choice < 0 ||
          action.choice > 3)
      )
        return state;
      const current = activeQuestion(state);
      if (!current) return state;
      // A late input is a timeout, even if the browser throttled its timer.
      const selected =
        !state.untimed && action.now >= state.deadline ? null : action.choice;
      if (selected === null && (state.untimed || action.now < state.deadline))
        return state;
      const correct = selected === current.correctIndex;
      const streak = correct ? state.streak + 1 : 0;
      const points = correct ? pointsForStreak(streak) : 0;
      const mastery = { ...state.mastery };
      const missed =
        correct || state.missed.includes(current.id)
          ? state.missed
          : [...state.missed, current.id];
      let queue = state.queue;
      if (!correct || current.entry.review) {
        mastery[current.id] = correct ? (mastery[current.id] || 0) + 1 : 0;
        if (mastery[current.id] < 2) {
          // Alternate exact and variant forms, with remaining questions as spacing.
          queue = [
            ...queue,
            { id: current.id, variant: !current.entry.variant, review: true },
          ];
        }
      }
      return {
        ...state,
        phase: "feedback",
        queue,
        mastery,
        missed,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        score: state.score + points,
        lives: correct || state.noLives ? state.lives : Math.max(0, state.lives - 1),
        pausedRemaining: Math.max(0, state.deadline - action.now),
        unlockAt:
          action.now + (correct || state.untimed ? 0 : WRONG_ANSWER_PAUSE_MS),
        attempts: [
          ...state.attempts,
          {
            id: current.id,
            variant: current.entry.variant,
            selected,
            correct,
            points,
          },
        ],
      };
    }
    case "NEXT": {
      if (state.phase !== "feedback" || action.now < state.unlockAt)
        return state;
      if (
        (!state.noLives && state.lives === 0) ||
        state.index + 1 >= state.queue.length
      )
        return { ...state, phase: "finished" };
      return {
        ...state,
        phase: "answering",
        index: state.index + 1,
        deadline: action.now + QUESTION_DURATION_MS,
      };
    }
    case "PAUSE": {
      if (state.phase !== "answering") return state;
      if (!state.untimed && action.now >= state.deadline)
        return gameReducer(state, {
          type: "ANSWER",
          choice: null,
          now: action.now,
          index: state.index,
        });
      return {
        ...state,
        phase: "paused",
        pausedRemaining: state.untimed
          ? QUESTION_DURATION_MS
          : state.deadline - action.now,
      };
    }
    case "RESUME":
      return state.phase === "paused"
        ? {
            ...state,
            phase: "answering",
            deadline: action.now + state.pausedRemaining,
          }
        : state;
    case "TOGGLE_UNTIMED": {
      const nextUntimed =
        action.untimed !== undefined ? action.untimed : !state.untimed;
      const nextNoLives =
        action.noLives !== undefined ? action.noLives : nextUntimed;
      const now = action.now ?? Date.now();
      let deadline = state.deadline;
      let unlockAt = state.unlockAt;
      if (state.untimed && !nextUntimed && state.phase === "answering") {
        deadline = now + QUESTION_DURATION_MS;
      }
      if (nextUntimed && state.phase === "feedback") {
        unlockAt = Math.min(state.unlockAt, now);
      }
      return {
        ...state,
        untimed: nextUntimed,
        noLives: nextNoLives,
        deadline,
        unlockAt,
      };
    }
    case "RESET":
      return {
        ...createGame(state.questions),
        untimed: state.untimed,
        noLives: state.noLives,
      };
    case "LOAD_PACK":
      return {
        ...createGame(action.questions),
        untimed: state.untimed,
        noLives: state.noLives,
      };
    case "UPDATE_QUESTION": {
      const qIndex = state.questions.findIndex(
        (q) => q.id === action.question.id,
      );
      if (qIndex === -1) return state;

      const questions = [...state.questions];
      questions[qIndex] = action.question;

      if (state.phase === "feedback") {
        const latest = state.attempts.at(-1);
        if (latest && latest.id === action.question.id) {
          const effectiveCorrect = latest.variant
            ? action.question.conceptVariant.correctIndex
            : action.question.correctIndex;

          if (
            !latest.correct &&
            latest.selected !== null &&
            latest.selected === effectiveCorrect
          ) {
            const streak = state.streak + 1;
            const points = pointsForStreak(streak);

            const updatedAttempts = [
              ...state.attempts.slice(0, -1),
              { ...latest, correct: true, points },
            ];

            const hasEarlierWrong = state.attempts
              .slice(0, -1)
              .some((att) => att.id === action.question.id && !att.correct);
            const missed = hasEarlierWrong
              ? state.missed
              : state.missed.filter((id) => id !== action.question.id);

            const queue = [...state.queue];
            let retryIndex = -1;
            for (let i = queue.length - 1; i > state.index; i--) {
              if (queue[i].id === action.question.id && queue[i].review) {
                retryIndex = i;
                break;
              }
            }
            if (retryIndex !== -1) {
              queue.splice(retryIndex, 1);
            }

            const now = action.now ?? Date.now();

            return {
              ...state,
              questions,
              attempts: updatedAttempts,
              score: state.score + points,
              streak,
              bestStreak: Math.max(state.bestStreak, streak),
              lives: Math.min(STARTING_LIVES, state.lives + 1),
              unlockAt: Math.min(state.unlockAt, now),
              missed,
              queue,
            };
          }
        }
      }

      return {
        ...state,
        questions,
      };
    }
    default:
      return state;
  }
}
