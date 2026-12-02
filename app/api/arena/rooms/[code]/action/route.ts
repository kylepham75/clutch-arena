import { NextResponse } from "next/server";
import {
  getRoom,
  getClientState,
  verifyPlayerToken,
  startMatch,
  submitAnswer,
  togglePlayerReady,
  addBotToRoom,
  removeBotFromRoom,
  rematch,
  setRoomLivesMode,
} from "@/lib/multiplayer/room-manager";
import { roomActionSchema } from "@/lib/schemas/multiplayer";
import { getPartyHost } from "@/lib/multiplayer/party-config";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isAllowedOrigin } from "@/lib/utils";
import PartySocket from "partysocket";
import { z } from "zod";

const requestPayloadSchema = z.preprocess(
  (val: any) => {
    if (val && typeof val === "object") {
      if (typeof val.action === "string") {
        return {
          ...val,
          action: { type: val.action, ...val },
        };
      }
      if (val.type && !val.action) {
        return {
          ...val,
          action: { ...val },
        };
      }
    }
    return val;
  },
  z.object({
    playerId: z.string().min(1),
    token: z.string().min(1).optional(),
    action: roomActionSchema,
  }),
);

export async function POST(
  req: Request,
  props: { params: Promise<{ code: string }> },
) {
  try {
    if (!isAllowedOrigin(req.headers.get("origin"), req)) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "ORIGIN_NOT_ALLOWED",
            message: "Requests must originate from this application.",
          },
        },
        { status: 403 },
      );
    }

    if (
      process.env.NODE_ENV !== "test" ||
      req.headers.get("x-enforce-rate-limit") === "true"
    ) {
      const rl = await checkRateLimit(`ip:${getClientIp(req)}`, "arena", "contender");
      if (!rl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "RATE_LIMIT_EXCEEDED",
              message: "Too many action requests. Please wait a moment.",
            },
          },
          { status: 429, headers: { "Retry-After": rl.retryAfter.toString() } },
        );
      }
    }

    const { code } = await props.params;
    if (!/^[A-Z0-9]{6}$/i.test(code)) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "INVALID_ROOM_CODE",
            message: "Invalid arena room code.",
          },
        },
        { status: 400 },
      );
    }

    const json = await req.json();
    const parsed = requestPayloadSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const providedToken =
      parsed.data.token || req.headers.get("x-player-token");

    if (!providedToken) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "UNAUTHORIZED_PLAYER",
            message: "Missing or invalid player token.",
          },
        },
        { status: 403 },
      );
    }

    const partyHost = getPartyHost();
    if (partyHost) {
      try {
        const partyRes = await PartySocket.fetch(
          {
            host: partyHost,
            party: "arena",
            room: code.toUpperCase(),
            path: "action",
          },
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playerId: parsed.data.playerId,
              action: parsed.data.action,
              token: providedToken,
            }),
          },
        );

        const partyData = await partyRes.json();
        return NextResponse.json(partyData, { status: partyRes.status });
      } catch (partyErr) {
        console.error("PartyKit action fallback to local:", partyErr);
      }
    }

    const room = getRoom(code);
    if (!room) {
      return NextResponse.json(
        { ok: false, error: { message: `Arena room "${code}" not found.` } },
        { status: 404 },
      );
    }

    const { playerId, action } = parsed.data;

    if (!room.players[playerId] || room.players[playerId].isBot) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "UNAUTHORIZED_PLAYER", message: "Invalid player." },
        },
        { status: 403 },
      );
    }

    if (!verifyPlayerToken(code, playerId, providedToken)) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "UNAUTHORIZED_PLAYER",
            message: "Invalid player token.",
          },
        },
        { status: 403 },
      );
    }

    switch (action.type) {
      case "START_MATCH": {
        const started = startMatch(code, playerId);
        if (!started) {
          return NextResponse.json(
            { ok: false, error: { message: "Only the host can start the match." } },
            { status: 403 },
          );
        }
        break;
      }
      case "SUBMIT_ANSWER": {
        const submitted = submitAnswer(code, playerId, action.selected);
        if (!submitted) {
          return NextResponse.json(
            { ok: false, error: { message: "Invalid submission or answer already recorded." } },
            { status: 400 },
          );
        }
        break;
      }
      case "TOGGLE_READY": {
        togglePlayerReady(code, playerId);
        break;
      }
      case "ADD_BOT": {
        if (room.hostId !== playerId) {
          return NextResponse.json(
            { ok: false, error: { message: "Only the host can add bots." } },
            { status: 403 },
          );
        }
        addBotToRoom(code, action.botType);
        break;
      }
      case "REMOVE_BOT": {
        if (room.hostId !== playerId) {
          return NextResponse.json(
            { ok: false, error: { message: "Only the host can remove bots." } },
            { status: 403 },
          );
        }
        removeBotFromRoom(code, action.botId);
        break;
      }
      case "REMATCH": {
        const rematched = rematch(code, playerId);
        if (!rematched) {
          return NextResponse.json(
            { ok: false, error: { message: "Only the host can start a rematch." } },
            { status: 403 },
          );
        }
        break;
      }
      case "SET_LIVES_MODE": {
        const updated = setRoomLivesMode(code, playerId, action.startingLives);
        if (!updated) {
          return NextResponse.json(
            { ok: false, error: { message: "Only the host can change lives mode in the lobby." } },
            { status: 403 },
          );
        }
        break;
      }
    }

    return NextResponse.json({ ok: true, room: getClientState(room) });
  } catch (err: unknown) {
    console.error(
      "[Arena Action] Action dispatch failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { ok: false, error: { code: "ACTION_FAILED", message: "Action dispatch failed." } },
      { status: 500 },
    );
  }
}
