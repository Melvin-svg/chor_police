import express, { type Request, type Response, type Router } from "express";
import {
  guestSessionRequestSchema,
  roomCreateSchema,
  roomJoinSchema,
} from "@rrcs/shared";
import type { SessionService } from "../auth/session.service.js";
import { toPublicRoomState } from "../game/game.state.js";
import {
  createHttpRateLimitMiddleware,
  type SlidingWindowRateLimiter,
} from "../middleware/rate-limit.js";
import { RoomError, type RoomService } from "../rooms/room.service.js";
import { env } from "../config/env.js";
import { getLanNetworkInfo } from "../utils/network.js";

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return auth.slice("Bearer ".length).trim();
}

export function createApiRouter(deps: {
  sessionService: SessionService;
  roomService: RoomService;
  rateLimiter: SlidingWindowRateLimiter;
}): Router {
  const router = express.Router();
  const { sessionService, roomService, rateLimiter } = deps;

  const sessionLimit = createHttpRateLimitMiddleware(rateLimiter, "http:session", 30, 60_000);
  const roomCreateLimit = createHttpRateLimitMiddleware(rateLimiter, "http:room_create", 20, 60_000);
  const roomJoinLimit = createHttpRateLimitMiddleware(rateLimiter, "http:room_join", 30, 60_000);

  router.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: "raja-rani-chor-sipahi",
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/ready", (_req: Request, res: Response) => {
    res.json({
      ready: true,
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/network-info", (_req: Request, res: Response) => {
    res.json(getLanNetworkInfo(env.API_PORT));
  });

  router.post("/guest/session", sessionLimit, (req: Request, res: Response) => {
    const parsed = guestSessionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: "INVALID_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid nickname",
      });
      return;
    }

    const session = sessionService.createGuestSession(parsed.data.nickname);
    res.status(201).json(session);
  });

  router.post("/rooms", roomCreateLimit, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const session = token ? sessionService.verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ code: "UNAUTHORIZED", message: "Valid guest session required" });
      return;
    }

    const parsed = roomCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        code: "INVALID_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid room parameters",
      });
      return;
    }

    try {
      const room = roomService.createRoom({
        visibility: "PRIVATE",
        host: { playerId: session.playerId, nickname: session.nickname },
        maxRounds: parsed.data.maxRounds,
      });

      res.status(201).json({
        roomId: room.roomId,
        roomCode: room.roomCode,
        inviteUrl: `${env.WEB_ORIGIN}/join/${room.roomCode}`,
      });
    } catch (err) {
      if (err instanceof RoomError) {
        res.status(409).json({ code: err.code, message: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/rooms/join", roomJoinLimit, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const session = token ? sessionService.verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ code: "UNAUTHORIZED", message: "Valid guest session required" });
      return;
    }

    const parsed = roomJoinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: "INVALID_INPUT",
        message: parsed.error.issues[0]?.message ?? "Invalid room code",
      });
      return;
    }

    try {
      const room = roomService.joinRoomByCode(parsed.data.roomCode, {
        playerId: session.playerId,
        nickname: session.nickname,
      });
      res.json(toPublicRoomState(room));
    } catch (err) {
      if (err instanceof RoomError) {
        const status =
          err.code === "ROOM_NOT_FOUND" ? 404 : err.code === "ROOM_FULL" ? 409 : 400;
        res.status(status).json({ code: err.code, message: err.message });
        return;
      }
      throw err;
    }
  });

  router.get("/rooms/:roomId", (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const session = token ? sessionService.verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ code: "UNAUTHORIZED", message: "Valid guest session required" });
      return;
    }

    const room = roomService.getRoomById(String(req.params.roomId));
    if (!room) {
      res.status(404).json({ code: "ROOM_NOT_FOUND", message: "Room not found" });
      return;
    }

    const isMember = room.players.some((p) => p.playerId === session.playerId);
    if (!isMember) {
      res.status(403).json({ code: "FORBIDDEN", message: "Not authorized to inspect this room" });
      return;
    }

    res.json(toPublicRoomState(room));
  });

  return router;
}
