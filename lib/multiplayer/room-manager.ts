import { mockMicroeconomics } from "@/data/mock-microeconomics";
import { pointsForStreak } from "@/lib/game/scoring";
import { getSupabaseAdminOrServerClient } from "@/lib/supabase/server-helpers";
import {
  BOT_ARCHETYPES,
  generateBotDecision,
  type BotProfile,
} from "./bot-ai";
import type {
  ArenaClassAnalytics,
  ArenaPlayer,
  ArenaQuestionStat,
  ArenaRoomState,
  ArenaStartingLives,
  MultiplayerQuestion,
  RevealedFeedback,
  RoomStatus,
} from "@/lib/schemas/multiplayer";
import type { QuestionItem, StudyPack } from "@/lib/schemas/question";
import { getMaxArenaPlayersForTier, type UserTier } from "@/lib/pricing/tiers";

export const IDLE_ROOM_TIMEOUT_MS = 90_000; // Auto-close idle rooms after 90 seconds
export const MAX_ACTIVE_ROOMS = 200;
export const MAX_SSE_CONNECTIONS_PER_IP = 12;

const globalForArenaSse = globalThis as unknown as {
  __arenaSseByIp?: Map<string, number>;
};
const activeSseByIp = (globalForArenaSse.__arenaSseByIp ??= new Map<string, number>());

export function acquireSseIpSlot(ip: string): boolean {
  const current = activeSseByIp.get(ip) ?? 0;
  if (current >= MAX_SSE_CONNECTIONS_PER_IP) {
    return false;
  }
  activeSseByIp.set(ip, current + 1);
  return true;
}

export function releaseSseIpSlot(ip: string): void {
  const prev = activeSseByIp.get(ip) ?? 0;
  if (prev <= 1) {
    activeSseByIp.delete(ip);
  } else {
    activeSseByIp.set(ip, prev - 1);
  }
}

export function resetArenaSseIpCountsForTests(): void {
  activeSseByIp.clear();
}

export type ServerRoom = {
  code: string;
  title: string;
  hostId: string;
  hostTier: UserTier;
  status: RoomStatus;
  mode: "exact" | "variants";
  startingLives: ArenaStartingLives;
  pack: StudyPack;
  currentQuestionIndex: number;
  totalQuestions: number;
  roundDeadline: number;
  feedbackDeadline: number;
  countdownEndsAt: number;
  players: Record<string, ArenaPlayer>;
  playerTokens: Record<string, string>;
  botTimeouts: NodeJS.Timeout[];
  roundTimeout: NodeJS.Timeout | null;
  feedbackTimeout: NodeJS.Timeout | null;
  countdownTimeout: NodeJS.Timeout | null;
  idleTimeout: NodeJS.Timeout | null;
  subscribers: Set<(state: ArenaRoomState) => void>;
  idleListeners: Set<() => void>;
  roundHistory: Record<number, Record<string, { selected: number | null; correct: boolean }>>;
  earlyEliminatedIds: Set<string>;
  createdAt: string;
  maxPlayers: number;
  lastActiveAt: number;
  podium: ArenaRoomState["podium"];
};

declare global {
  // eslint-disable-next-line no-var
  var __arenaRooms: Map<string, ServerRoom> | undefined;
}

const rooms = global.__arenaRooms ?? new Map<string, ServerRoom>();
global.__arenaRooms = rooms;

export function deleteRoom(code: string): boolean {
  const room = rooms.get(code.toUpperCase());
  if (!room) return false;
  clearTimers(room);
  if (room.idleTimeout) clearTimeout(room.idleTimeout);

  room.idleListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore callback error
    }
  });

  room.subscribers.clear();
  room.idleListeners.clear();
  rooms.delete(code.toUpperCase());
  return true;
}

export function resetRoomIdleTimeout(room: ServerRoom) {
  room.lastActiveAt = Date.now();
  if (room.idleTimeout) clearTimeout(room.idleTimeout);
  room.idleTimeout = setTimeout(() => {
    deleteRoom(room.code);
  }, IDLE_ROOM_TIMEOUT_MS);
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const len = 6;
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    let code = "";
    for (let i = 0; i < len; i++) {
      code += chars.charAt(bytes[i] % chars.length);
    }
    return code;
  }

  let code = "";
  for (let i = 0; i < len; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export function getRoom(code: string): ServerRoom | null {
  return rooms.get(code.toUpperCase()) ?? null;
}

export function getPlayerToken(code: string, playerId: string): string | null {
  const room = getRoom(code);
  if (!room) return null;
  return room.playerTokens?.[playerId] ?? null;
}

export function verifyPlayerToken(
  code: string,
  playerId: string,
  token?: string | null,
): boolean {
  const room = getRoom(code);
  if (!room || !room.players[playerId]) return false;
  const expected = room.playerTokens?.[playerId];
  if (!expected || !token) return false;
  return expected === token;
}

export function getAllRooms(): ArenaRoomState[] {
  return Array.from(rooms.values()).map((r) => getClientState(r));
}

function broadcastRoom(room: ServerRoom) {
  const state = getClientState(room);
  room.subscribers.forEach((notify) => {
    try {
      notify(state);
    } catch {
      // ignore client subscriber errors
    }
  });

  const supabase = getSupabaseAdminOrServerClient();
  if (supabase) {
    void supabase
      .channel(`arena:${room.code}`)
      .send({
        type: "broadcast",
        event: "room_state",
        payload: state,
      })
      .catch(() => {});
  }
}

function getActiveQuestionItem(room: ServerRoom): QuestionItem | null {
  if (room.currentQuestionIndex < 0 || room.currentQuestionIndex >= room.pack.questions.length) {
    return null;
  }
  return room.pack.questions[room.currentQuestionIndex];
}

export function getClientState(
  room: ServerRoom,
  _forPlayerId?: string,
): ArenaRoomState {
  const qItem = getActiveQuestionItem(room);
  let currentQuestion: MultiplayerQuestion | null = null;
  let revealedFeedback: RevealedFeedback | null = null;

  if (qItem && (room.status === "answering" || room.status === "feedback")) {
    const isVariant = room.mode === "variants" && qItem.conceptVariant;
    const textQuestion = isVariant ? qItem.conceptVariant.question : qItem.question;
    const textOptions = isVariant ? qItem.conceptVariant.options : qItem.options;
    const meta = room.pack.metadata[qItem.id];

    currentQuestion = {
      id: qItem.id,
      question: textQuestion,
      options: textOptions,
      number: room.currentQuestionIndex + 1,
      total: room.pack.questions.length,
      citation: meta?.citation,
      topic: meta?.topic,
    };

    if (room.status === "feedback") {
      const correctIdx = isVariant
        ? qItem.conceptVariant.correctIndex
        : qItem.correctIndex;
      const explanationText = isVariant
        ? qItem.conceptVariant.explanation
        : qItem.explanation;

      revealedFeedback = {
        correctIndex: correctIdx,
        explanation: explanationText,
        rule: meta?.rule,
        citation: meta?.citation,
      };
    }
  }

  const clientPlayers: Record<string, ArenaPlayer> =
    room.status === "answering"
      ? Object.fromEntries(
          Object.entries(room.players).map(([id, p]) => {
            const isSelf = Boolean(_forPlayerId && _forPlayerId === p.id);
            if (!p.lastAnswer) {
              return [
                id,
                {
                  ...p,
                  lastAnswer: null,
                },
              ];
            }

            const maskedScore = p.score - (p.lastAnswer.points || 0);
            const maskedLives =
              room.startingLives !== null && !p.lastAnswer.correct
                ? p.lives + 1
                : p.lives;

            let preStreak = 0;
            for (let q = room.currentQuestionIndex - 1; q >= 0; q--) {
              if (room.roundHistory?.[q]?.[p.id]?.correct) {
                preStreak++;
              } else {
                break;
              }
            }
            let preBestStreak = 0;
            let runningBest = 0;
            for (let q = 0; q < room.currentQuestionIndex; q++) {
              if (room.roundHistory?.[q]?.[p.id]?.correct) {
                runningBest++;
                if (runningBest > preBestStreak) {
                  preBestStreak = runningBest;
                }
              } else {
                runningBest = 0;
              }
            }
            const maskedStreak = preStreak;
            const maskedBestStreak = preBestStreak;
            const maskedStatus = p.status === "eliminated" ? "submitted" : p.status;

            return [
              id,
              {
                ...p,
                score: isSelf ? p.score : maskedScore,
                lives: isSelf ? p.lives : maskedLives,
                streak: isSelf ? p.streak : maskedStreak,
                bestStreak: isSelf ? p.bestStreak : maskedBestStreak,
                status: isSelf ? p.status : maskedStatus,
                lastAnswer: {
                  selected: isSelf ? p.lastAnswer.selected : null,
                  correct: null,
                  points: 0,
                  answeredAtMs: p.lastAnswer.answeredAtMs,
                },
              },
            ];
          }),
        )
      : room.players;

  return {
    code: room.code,
    title: room.title,
    hostId: room.hostId,
    status: room.status,
    currentQuestionIndex: room.currentQuestionIndex,
    totalQuestions: room.pack.questions.length,
    roundDeadline: room.roundDeadline,
    feedbackDeadline: room.feedbackDeadline,
    countdownEndsAt: room.countdownEndsAt,
    players: clientPlayers,
    currentQuestion,
    revealedFeedback,
    createdAt: room.createdAt,
    maxPlayers: room.maxPlayers,
    mode: room.mode,
    startingLives: room.startingLives,
    packId: room.pack.id,
    hostTier: room.hostTier,
    classAnalytics: computeClassAnalytics(room),
    podium: room.podium,
  };
}

export function createRoom(params: {
  hostNickname: string;
  hostAvatar?: string;
  title?: string;
  mode?: "exact" | "variants";
  startingLives?: ArenaStartingLives;
  pack?: StudyPack;
  maxPlayers?: number;
  hostTier?: UserTier;
}): { room: ServerRoom; hostPlayer: ArenaPlayer } {
  if (rooms.size >= MAX_ACTIVE_ROOMS) {
    const now = Date.now();
    for (const [existingCode, existingRoom] of rooms.entries()) {
      if (
        existingRoom.status === "podium" ||
        now - existingRoom.lastActiveAt >= IDLE_ROOM_TIMEOUT_MS
      ) {
        deleteRoom(existingCode);
      }
    }
    while (rooms.size >= MAX_ACTIVE_ROOMS) {
      let oldestNonActiveCode: string | null = null;
      let oldestNonActiveTime = Infinity;

      for (const [existingCode, existingRoom] of rooms.entries()) {
        const isNonActive =
          existingRoom.status === "podium" || existingRoom.status === "lobby";
        if (isNonActive && existingRoom.lastActiveAt < oldestNonActiveTime) {
          oldestNonActiveTime = existingRoom.lastActiveAt;
          oldestNonActiveCode = existingCode;
        }
      }

      if (oldestNonActiveCode) {
        deleteRoom(oldestNonActiveCode);
        continue;
      }

      // Evict only stale in-flight rooms (idle >= 45s) rather than disrupting active matches
      let oldestStaleCode: string | null = null;
      let oldestStaleTime = Infinity;
      const staleInFlightThresholdMs = 45_000;
      for (const [existingCode, existingRoom] of rooms.entries()) {
        if (
          now - existingRoom.lastActiveAt >= staleInFlightThresholdMs &&
          existingRoom.lastActiveAt < oldestStaleTime
        ) {
          oldestStaleTime = existingRoom.lastActiveAt;
          oldestStaleCode = existingCode;
        }
      }
      if (!oldestStaleCode) {
        const capError = new Error(
          "Arena server capacity reached. Please retry in a moment.",
        );
        (capError as Error & { code?: string }).code = "ARENA_CAPACITY_EXCEEDED";
        throw capError;
      }
      deleteRoom(oldestStaleCode);
    }
  }

  let code = generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }

  const startingLives: ArenaStartingLives =
    params.startingLives === undefined ? 3 : params.startingLives;
  const initialLives = startingLives ?? 1;

  const hostPlayer: ArenaPlayer = {
    id: `player_${crypto.randomUUID().slice(0, 8)}`,
    nickname: params.hostNickname.trim(),
    avatar: params.hostAvatar || "⚡",
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: initialLives,
    isReady: true,
    isHost: true,
    isBot: false,
    status: "waiting",
    lastAnswer: null,
  };
  const hostToken = `tok_${crypto.randomUUID().replace(/-/g, "")}`;

  const pack = params.pack || mockMicroeconomics;
  const hostTier: UserTier = params.hostTier || "contender";

  let maxPlayers: number;
  if (params.hostTier !== undefined) {
    const tierCap = getMaxArenaPlayersForTier(params.hostTier);
    maxPlayers =
      params.maxPlayers !== undefined
        ? Math.min(params.maxPlayers, tierCap)
        : tierCap;
  } else {
    maxPlayers = params.maxPlayers ?? getMaxArenaPlayersForTier("contender");
  }

  let mode = params.mode || "exact";
  if (params.hostTier === "contender") {
    mode = "exact";
  }

  const room: ServerRoom = {
    code,
    title: params.title?.trim() || `${pack.title} Arena`,
    hostId: hostPlayer.id,
    hostTier,
    status: "lobby",
    mode,
    startingLives,
    pack,
    currentQuestionIndex: -1,
    totalQuestions: pack.questions.length,
    roundDeadline: 0,
    feedbackDeadline: 0,
    countdownEndsAt: 0,
    players: {
      [hostPlayer.id]: hostPlayer,
    },
    playerTokens: {
      [hostPlayer.id]: hostToken,
    },
    botTimeouts: [],
    roundTimeout: null,
    feedbackTimeout: null,
    countdownTimeout: null,
    idleTimeout: null,
    subscribers: new Set(),
    idleListeners: new Set(),
    roundHistory: {},
    earlyEliminatedIds: new Set(),
    createdAt: new Date().toISOString(),
    maxPlayers,
    lastActiveAt: Date.now(),
    podium: null,
  };

  resetRoomIdleTimeout(room);
  rooms.set(code, room);
  return { room, hostPlayer };
}

export function joinRoom(
  code: string,
  params: { nickname: string; avatar?: string },
): ArenaPlayer | null {
  const room = getRoom(code);
  if (!room) return null;
  if (room.status !== "lobby") return null;

  // Realtime concurrency cap: max 8 for Contender, up to 32 for Tutor
  if (Object.keys(room.players).length >= (room.maxPlayers || 8)) {
    return null;
  }

  const initialLives = room.startingLives === null ? 1 : (room.startingLives ?? 3);
  const player: ArenaPlayer = {
    id: `player_${crypto.randomUUID().slice(0, 8)}`,
    nickname: params.nickname.trim(),
    avatar: params.avatar || "🧠",
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: initialLives,
    isReady: false,
    isHost: false,
    isBot: false,
    status: "waiting",
    lastAnswer: null,
  };

  room.players[player.id] = player;
  room.playerTokens[player.id] = `tok_${crypto.randomUUID().replace(/-/g, "")}`;
  resetRoomIdleTimeout(room);
  broadcastRoom(room);
  return player;
}

export function addBotToRoom(code: string, botType?: BotProfile["type"]): ArenaPlayer | null {
  const room = getRoom(code);
  if (!room || room.status !== "lobby") return null;

  if (Object.keys(room.players).length >= (room.maxPlayers || 8)) {
    return null;
  }

  const existingBotNames = new Set(
    Object.values(room.players)
      .filter((p) => p.isBot)
      .map((p) => p.nickname),
  );

  const template =
    BOT_ARCHETYPES.find(
      (b) => (!botType || b.type === botType) && !existingBotNames.has(b.nickname),
    ) || BOT_ARCHETYPES[0];

  const initialLives = room.startingLives === null ? 1 : (room.startingLives ?? 3);
  const botPlayer: ArenaPlayer = {
    id: `bot_${crypto.randomUUID().slice(0, 8)}`,
    nickname: existingBotNames.has(template.nickname)
      ? `${template.nickname} ${Math.floor(Math.random() * 90 + 10)}`
      : template.nickname,
    avatar: template.avatar,
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: initialLives,
    isReady: true,
    isHost: false,
    isBot: true,
    status: "waiting",
    lastAnswer: null,
  };

  room.players[botPlayer.id] = botPlayer;
  broadcastRoom(room);
  return botPlayer;
}

export function removeBotFromRoom(code: string, botId: string): boolean {
  const room = getRoom(code);
  if (!room || room.status !== "lobby") return false;
  if (room.players[botId]?.isBot) {
    delete room.players[botId];
    broadcastRoom(room);
    return true;
  }
  return false;
}

export function togglePlayerReady(code: string, playerId: string): boolean {
  const room = getRoom(code);
  if (!room || room.status !== "lobby") return false;
  const player = room.players[playerId];
  if (!player) return false;

  player.isReady = !player.isReady;
  resetRoomIdleTimeout(room);
  broadcastRoom(room);
  return true;
}

export function startMatch(code: string, hostId: string): boolean {
  const room = getRoom(code);
  if (!room || room.status !== "lobby") return false;
  if (room.hostId !== hostId) return false;

  room.status = "countdown";
  room.countdownEndsAt = Date.now() + 3_000;
  resetRoomIdleTimeout(room);
  broadcastRoom(room);

  if (room.countdownTimeout) clearTimeout(room.countdownTimeout);
  room.countdownTimeout = setTimeout(() => {
    startRound(room, 0);
  }, 3_000);

  return true;
}

export function startRound(room: ServerRoom, questionIndex: number) {
  clearTimers(room);
  resetRoomIdleTimeout(room);

  room.status = "answering";
  room.currentQuestionIndex = questionIndex;
  room.roundDeadline = Date.now() + 15_000;

  const qItem = getActiveQuestionItem(room);
  if (!qItem) {
    endMatch(room);
    return;
  }

  const isVariant = room.mode === "variants" && qItem.conceptVariant;
  const correctIdx = isVariant
    ? qItem.conceptVariant.correctIndex
    : qItem.correctIndex;

  Object.values(room.players).forEach((p) => {
    if (p.lives > 0) {
      p.status = "answering";
      p.lastAnswer = null;
    } else {
      p.status = "eliminated";
      p.lastAnswer = null;
    }
  });

  // Schedule bot answers
  Object.values(room.players)
    .filter((p) => p.isBot && p.lives > 0)
    .forEach((botPlayer) => {
      const template =
        BOT_ARCHETYPES.find((b) => b.avatar === botPlayer.avatar) ||
        BOT_ARCHETYPES[0];
      const decision = generateBotDecision(template, correctIdx);

      const timeout = setTimeout(() => {
        if (room.status === "answering" && botPlayer.status === "answering") {
          submitAnswer(room.code, botPlayer.id, decision.selectedIndex);
        }
      }, Math.min(decision.delayMs, 14_500));

      room.botTimeouts.push(timeout);
    });

  // Schedule deadline timeout
  room.roundTimeout = setTimeout(() => {
    if (room.status === "answering") {
      handleRoundTimeout(room);
    }
  }, 15_000);

  broadcastRoom(room);
}

export function submitAnswer(
  code: string,
  playerId: string,
  selectedIndex: number,
  answeredAtMs?: number,
): boolean {
  const room = getRoom(code);
  if (!room || room.status !== "answering") return false;

  const player = room.players[playerId];
  if (!player || player.lives <= 0 || player.status !== "answering") {
    return false;
  }

  const qItem = getActiveQuestionItem(room);
  if (!qItem) return false;

  const isVariant = room.mode === "variants" && qItem.conceptVariant;
  const correctIdx = isVariant
    ? qItem.conceptVariant.correctIndex
    : qItem.correctIndex;

  const isCorrect = selectedIndex === correctIdx;
  const answerTime = answeredAtMs ?? Date.now();

  let earnedPoints = 0;
  if (isCorrect) {
    player.streak += 1;
    if (player.streak > player.bestStreak) {
      player.bestStreak = player.streak;
    }
    earnedPoints = pointsForStreak(player.streak);
    player.score += earnedPoints;
  } else {
    player.streak = 0;
    if (room.startingLives !== null) {
      player.lives = Math.max(0, player.lives - 1);
    }
  }

  player.lastAnswer = {
    selected: selectedIndex,
    correct: isCorrect,
    points: earnedPoints,
    answeredAtMs: answerTime,
  };

  player.status =
    room.startingLives !== null && player.lives === 0 ? "eliminated" : "submitted";
  resetRoomIdleTimeout(room);

  // Check if all active players have submitted (or no human players remain alive)
  const activePlayers = Object.values(room.players).filter((p) => p.lives > 0);
  const aliveHumans = activePlayers.filter((p) => !p.isBot);
  const allSubmitted =
    aliveHumans.length === 0 ||
    activePlayers.every((p) => p.status === "submitted");

  if (allSubmitted) {
    if (room.roundTimeout) clearTimeout(room.roundTimeout);
    endRound(room);
  } else {
    broadcastRoom(room);
  }

  return true;
}

function handleRoundTimeout(room: ServerRoom) {
  // Mark anyone who hasn't answered as timed out
  Object.values(room.players).forEach((p) => {
    if (p.lives > 0 && p.status === "answering") {
      p.streak = 0;
      if (room.startingLives !== null) {
        p.lives = Math.max(0, p.lives - 1);
      }
      p.status =
        room.startingLives !== null && p.lives === 0 ? "eliminated" : "submitted";
      p.lastAnswer = {
        selected: null,
        correct: false,
        points: 0,
        answeredAtMs: Date.now(),
      };
    }
  });

  endRound(room);
}

export function finishQuestionRound(room: ServerRoom) {
  const qIdx = room.currentQuestionIndex;
  if (qIdx < 0 || qIdx >= room.pack.questions.length) return;

  if (!room.roundHistory[qIdx]) {
    room.roundHistory[qIdx] = {};
  }

  Object.values(room.players).forEach((player) => {
    if (player.lastAnswer !== null || player.lives > 0) {
      room.roundHistory[qIdx][player.id] = {
        selected: player.lastAnswer?.selected ?? null,
        correct: Boolean(player.lastAnswer?.correct),
      };
    }

    if (room.startingLives !== null && player.lives === 0 && qIdx + 1 < 5) {
      room.earlyEliminatedIds.add(player.id);
    }
  });
}

export function computeClassAnalytics(room: ServerRoom): ArenaClassAnalytics {
  const questionStats: ArenaQuestionStat[] = [];
  let allTotalAttempts = 0;
  let allCorrectCount = 0;

  room.pack.questions.forEach((qItem, idx) => {
    const historyForQ = room.roundHistory[idx];
    const hasHistory = Boolean(
      historyForQ && Object.keys(historyForQ).length > 0,
    );
    const isPlayed =
      room.status === "podium"
        ? hasHistory
        : idx <= room.currentQuestionIndex && hasHistory;

    if (!isPlayed || !historyForQ) return;

    const isVariant = room.mode === "variants" && qItem.conceptVariant;
    const questionText = isVariant
      ? qItem.conceptVariant.question
      : qItem.question;
    const correctIndex = isVariant
      ? qItem.conceptVariant.correctIndex
      : qItem.correctIndex;
    const meta = room.pack.metadata[qItem.id];

    const attempts = Object.values(historyForQ);
    const totalAttempts = attempts.length;
    const correctCount = attempts.filter((a) => a.correct).length;
    const missedCount = totalAttempts - correctCount;
    const missedPercent =
      totalAttempts > 0 ? Math.round((missedCount / totalAttempts) * 100) : 0;

    const optionCounts: [number, number, number, number] = [0, 0, 0, 0];
    attempts.forEach((a) => {
      if (a.selected !== null && a.selected >= 0 && a.selected <= 3) {
        optionCounts[a.selected] += 1;
      }
    });

    let mostCommonWrongOption: number | null = null;
    let maxWrongCount = 0;
    for (let opt = 0; opt < 4; opt++) {
      if (opt !== correctIndex && optionCounts[opt] > maxWrongCount) {
        maxWrongCount = optionCounts[opt];
        mostCommonWrongOption = opt;
      }
    }

    allTotalAttempts += totalAttempts;
    allCorrectCount += correctCount;

    questionStats.push({
      questionId: qItem.id,
      questionNumber: idx + 1,
      questionText,
      topic: meta?.topic,
      citation: meta?.citation,
      correctIndex,
      totalAttempts,
      correctCount,
      missedCount,
      missedPercent,
      optionCounts,
      mostCommonWrongOption,
    });
  });

  const averageAccuracyPercent =
    allTotalAttempts > 0
      ? Math.round((allCorrectCount / allTotalAttempts) * 100)
      : 0;

  const earlyEliminatedNicknames: string[] = [];
  room.earlyEliminatedIds.forEach((id) => {
    const p = room.players[id];
    if (p) {
      earlyEliminatedNicknames.push(p.nickname);
    }
  });

  return {
    totalPlayers: Object.keys(room.players).length,
    totalQuestions: room.pack.questions.length,
    averageAccuracyPercent,
    earlyEliminatedCount: earlyEliminatedNicknames.length,
    earlyEliminatedNicknames,
    questionStats,
  };
}

export function endRound(room: ServerRoom) {
  clearTimers(room);
  finishQuestionRound(room);

  room.status = "feedback";
  room.feedbackDeadline = Date.now() + 4_000;
  broadcastRoom(room);

  room.feedbackTimeout = setTimeout(() => {
    const aliveHumanCount = Object.values(room.players).filter(
      (p) => !p.isBot && p.lives > 0,
    ).length;
    const nextIndex = room.currentQuestionIndex + 1;

    if (aliveHumanCount === 0 || nextIndex >= room.pack.questions.length) {
      endMatch(room);
    } else {
      startRound(room, nextIndex);
    }
  }, 4_000);
}

export function endMatch(room: ServerRoom) {
  clearTimers(room);
  if (room.currentQuestionIndex >= 0 && !room.roundHistory[room.currentQuestionIndex]) {
    finishQuestionRound(room);
  }
  room.status = "podium";

  const ranked = Object.values(room.players).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.lives !== a.lives) return b.lives - a.lives;
    return b.bestStreak - a.bestStreak;
  });

  room.podium = {
    first: ranked[0] || null,
    second: ranked[1] || null,
    third: ranked[2] || null,
    rankings: ranked,
  };

  broadcastRoom(room);
  resetRoomIdleTimeout(room);
}

export function rematch(code: string, hostId: string): boolean {
  const room = getRoom(code);
  if (!room) return false;
  if (room.hostId !== hostId) return false;

  clearTimers(room);
  room.status = "lobby";
  room.currentQuestionIndex = -1;
  room.podium = null;
  room.roundDeadline = 0;
  room.feedbackDeadline = 0;
  room.countdownEndsAt = 0;
  room.roundHistory = {};
  room.earlyEliminatedIds.clear();

  const resetLives = room.startingLives === null ? 1 : (room.startingLives ?? 3);
  Object.values(room.players).forEach((p) => {
    p.score = 0;
    p.streak = 0;
    p.bestStreak = 0;
    p.lives = resetLives;
    p.status = "waiting";
    p.lastAnswer = null;
    p.isReady = p.isHost || p.isBot;
  });

  resetRoomIdleTimeout(room);
  broadcastRoom(room);
  return true;
}

export function setRoomLivesMode(
  code: string,
  hostId: string,
  startingLives: ArenaStartingLives,
): boolean {
  const room = getRoom(code);
  if (!room || room.status !== "lobby") return false;
  if (room.hostId !== hostId) return false;

  room.startingLives = startingLives;
  const resetLives = startingLives === null ? 1 : startingLives;
  Object.values(room.players).forEach((p) => {
    p.lives = resetLives;
  });

  resetRoomIdleTimeout(room);
  broadcastRoom(room);
  return true;
}

function clearTimers(room: ServerRoom) {
  if (room.roundTimeout) clearTimeout(room.roundTimeout);
  if (room.feedbackTimeout) clearTimeout(room.feedbackTimeout);
  if (room.countdownTimeout) clearTimeout(room.countdownTimeout);
  room.botTimeouts.forEach((t) => clearTimeout(t));
  room.botTimeouts = [];
}

export function subscribeToRoom(
  code: string,
  callback: (state: ArenaRoomState) => void,
): () => void {
  const room = getRoom(code);
  if (!room) return () => {};

  room.subscribers.add(callback);
  return () => {
    room.subscribers.delete(callback);
  };
}

export function subscribeToRoomIdleDisconnect(
  code: string,
  callback: () => void,
): () => void {
  const room = getRoom(code);
  if (!room) return () => {};

  room.idleListeners.add(callback);
  return () => {
    room.idleListeners.delete(callback);
  };
}
