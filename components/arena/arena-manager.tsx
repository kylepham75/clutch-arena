"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ArenaEntrance } from "./arena-entrance";
import { ArenaLobby } from "./arena-lobby";
import { ArenaGame } from "./arena-game";
import { ArenaPodium } from "./arena-podium";
import { useArenaRoom } from "@/hooks/use-arena-room";
import type { ArenaPlayer, ArenaRoomState, ArenaStartingLives } from "@/lib/schemas/multiplayer";
import type { StudyPack } from "@/lib/schemas/question";
import { Button } from "@/components/ui/button";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";

export function ArenaManager({
  initialRoomCode,
  onDebriefCoach,
  onExitToSolo,
  presetPack = null,
}: {
  initialRoomCode?: string | null;
  onDebriefCoach?: (focus: any, runId?: string) => void;
  onExitToSolo?: () => void;
  presetPack?: StudyPack | null;
}) {
  const { t } = useLanguage();
  const [roomCode, setRoomCode] = useState<string | null>(
    initialRoomCode ? initialRoomCode.toUpperCase() : null,
  );
  const [player, setPlayer] = useState<ArenaPlayer | null>(null);
  const [playerToken, setPlayerToken] = useState<string | null>(null);
  const [openRooms, setOpenRooms] = useState<ArenaRoomState[]>([]);
  const matchRunIdRef = useRef<string>("");
  const prevRoomStatusRef = useRef<string | null>(null);

  // Fetch open rooms for lobby browser
  useEffect(() => {
    if (!roomCode) {
      fetch("/api/arena/rooms")
        .then((r) => r.json())
        .then((data) => {
          if (data.ok && data.rooms) setOpenRooms(data.rooms);
        })
        .catch(() => {});
    }
  }, [roomCode]);

  const {
    room,
    loading,
    error,
    isPartyKit,
    startMatch,
    submitAnswer,
    toggleReady,
    addBot,
    removeBot,
    rematch,
    setLivesMode,
  } = useArenaRoom(roomCode, player, playerToken);

  useEffect(() => {
    const status = room?.status ?? null;
    if (status === "lobby" || status === "countdown") {
      matchRunIdRef.current = "";
    } else if (status === "podium" && prevRoomStatusRef.current !== "podium") {
      matchRunIdRef.current = `arena-${room?.code || "room"}-${crypto.randomUUID()}`;
    }
    prevRoomStatusRef.current = status;
  }, [room?.status, room?.code]);

  const handleCreateRoom = useCallback(
    async (params: {
      nickname: string;
      avatar: string;
      mode: "exact" | "variants";
      startingLives?: ArenaStartingLives;
      title?: string;
      pack?: any;
      maxPlayers?: number;
    }) => {
      try {
        const res = await fetch("/api/arena/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            hostNickname: params.nickname,
            hostAvatar: params.avatar,
            mode: params.mode,
            startingLives: params.startingLives,
            title: params.title,
            pack: params.pack,
            maxPlayers: params.maxPlayers,
          }),
        });

        const data = await res.json();
        if (data.ok && data.code && data.hostPlayer) {
          setPlayer(data.hostPlayer);
          setPlayerToken(data.playerToken ?? null);
          setRoomCode(data.code);
          return data.code;
        }
        return null;
      } catch {
        return null;
      }
    },
    [],
  );

  const handleJoinRoom = useCallback(
    async (code: string, nickname: string, avatar: string) => {
      try {
        const res = await fetch(`/api/arena/rooms/${code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname, avatar }),
        });

        const data = await res.json();
        if (data.ok && data.player) {
          setPlayer(data.player);
          setPlayerToken(data.playerToken ?? null);
          setRoomCode(code);
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [],
  );

  const handleLeave = () => {
    setRoomCode(null);
    setPlayer(null);
    setPlayerToken(null);
  };

  const handleDebrief = () => {
    if (!room || !player || !onDebriefCoach) return;
    const myPlayer = room.players[player.id];
    if (!matchRunIdRef.current) {
      matchRunIdRef.current = `arena-${room.code}-${crypto.randomUUID()}`;
    }

    onDebriefCoach(
      {
        type: "debrief",
        packTitle: room.title,
        score: myPlayer?.score || 0,
        correct: 0,
        total: room.totalQuestions,
        bestStreak: myPlayer?.bestStreak || 0,
        livesLeft: myPlayer?.lives || 0,
        concepts: [],
      },
      matchRunIdRef.current,
    );
  };

  // If in no room, show entrance
  if (!roomCode || !player) {
    return (
      <div className="arena-wrapper">
        <ArenaEntrance
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          openRooms={openRooms}
          presetPack={presetPack}
        />
      </div>
    );
  }

  // Loading state
  if (loading && !room) {
    return (
      <div className="arena-loading-screen">
        <div className="spinner" />
        <p>{t.arena.connectingToArena} {roomCode}…</p>
      </div>
    );
  }

  // Error state
  if (error || !room) {
    return (
      <div className="arena-error-screen surface">
        <h3>{t.arena.couldNotConnectTitle}</h3>
        <p>{error || t.arena.roomClosedDesc}</p>
        <Button onClick={handleLeave}>{t.arena.backToEntrance}</Button>
      </div>
    );
  }

  // Render view depending on room status
  return (
    <div className="arena-wrapper">
      {process.env.NODE_ENV === "development" && !isPartyKit && (
        <div
          role="status"
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20 mb-3"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span>
            <strong>Dev Notice:</strong> PartyKit host is not configured (<code className="font-mono text-[11px]">NEXT_PUBLIC_PARTYKIT_HOST</code>). Local SSE fallback is active.
          </span>
        </div>
      )}

      <div className="arena-top-bar">
        <Button variant="ghost" size="sm" onClick={handleLeave} className="leave-arena-link">
          <ArrowLeft size={14} />
          <span>{t.arena.exitArena}</span>
        </Button>
        <div className="arena-active-badge">
          <span className="live-pulse" />
          <span>{t.arena.roomBadge} {room.code}</span>
        </div>
      </div>

      {room.status === "lobby" && (
        <ArenaLobby
          room={room}
          currentPlayer={player}
          onStartMatch={startMatch}
          onToggleReady={toggleReady}
          onAddBot={addBot}
          onRemoveBot={removeBot}
          onSetLivesMode={setLivesMode}
        />
      )}

      {(room.status === "countdown" ||
        room.status === "answering" ||
        room.status === "feedback") && (
        <ArenaGame
          room={room}
          currentPlayer={player}
          onSubmitAnswer={submitAnswer}
        />
      )}

      {room.status === "podium" && (
        <ArenaPodium
          room={room}
          currentPlayer={player}
          onRematch={rematch}
          onDebriefCoach={onDebriefCoach ? handleDebrief : undefined}
          onLeave={handleLeave}
        />
      )}
    </div>
  );
}
