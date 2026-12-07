import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createApiRouter } from "./api/routes.js";
import { SessionService } from "./auth/session.service.js";
import { env } from "./config/env.js";
import { GameService, type GameBroadcaster } from "./game/game.service.js";
import { MatchmakingService, type MatchmakingNotifier } from "./matchmaking/matchmaking.service.js";
import { SlidingWindowRateLimiter } from "./middleware/rate-limit.js";
import {
  attachSocketHandlers,
  createSocketBroadcaster,
  type TypedIO,
} from "./realtime/socket.js";
import { RoomService } from "./rooms/room.service.js";
import { logger } from "./utils/logger.js";
import { getLanNetworkInfo, isAllowedLanOrigin } from "./utils/network.js";

export interface AppInstance {
  app: express.Express;
  httpServer: http.Server;
  io: TypedIO;
  sessionService: SessionService;
  roomService: RoomService;
  gameService: GameService;
  matchmakingService: MatchmakingService;
}

export function createServerApp(corsOrigin?: string | string[]): AppInstance {
  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  const corsValidator =
    corsOrigin !== undefined
      ? corsOrigin
      : (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
        cb(null, isAllowedLanOrigin(origin, env.WEB_ORIGIN));
      };

  app.use(
    cors({
      origin: corsValidator,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "32kb" }));

  const httpServer = http.createServer(app);
  const sessionService = new SessionService();
  const roomService = new RoomService();
  const rateLimiter = new SlidingWindowRateLimiter();

  let socketBroadcaster: (GameBroadcaster & MatchmakingNotifier) | null = null;
  const delegate: GameBroadcaster & MatchmakingNotifier = {
    emitRoomState: (room, state) => socketBroadcaster?.emitRoomState(room, state),
    emitPrivateRole: (socketId, payload) => socketBroadcaster?.emitPrivateRole(socketId, payload),
    emitPublicReveal: (roomId, payload) => socketBroadcaster?.emitPublicReveal(roomId, payload),
    emitGuessResult: (roomId, payload) => socketBroadcaster?.emitGuessResult(roomId, payload),
    emitSecretClue: (socketId, payload) => socketBroadcaster?.emitSecretClue(socketId, payload),
    emitRoundResult: (roomId, payload) => socketBroadcaster?.emitRoundResult(roomId, payload),
    emitMatchResult: (roomId, payload) => socketBroadcaster?.emitMatchResult(roomId, payload),
    emitQueueStatus: (socketId, payload) => socketBroadcaster?.emitQueueStatus(socketId, payload),
    emitMatchFound: (socketId, roomId) => socketBroadcaster?.emitMatchFound(socketId, roomId),
    joinSocketToRoom: (socketId, roomId) => socketBroadcaster?.joinSocketToRoom(socketId, roomId),
  };

  const gameService = new GameService(roomService, delegate);
  const matchmakingService = new MatchmakingService(roomService, gameService, delegate);

  const io = attachSocketHandlers({
    httpServer,
    corsOrigin: corsValidator as unknown as string | string[],
    sessionService,
    roomService,
    gameService,
    matchmakingService,
    rateLimiter,
  });
  socketBroadcaster = createSocketBroadcaster(io);

  app.use(
    "/api/v1",
    createApiRouter({
      sessionService,
      roomService,
      rateLimiter,
    })
  );

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      logger.error("http.unhandled_error", {
        error: err instanceof Error ? err.message : String(err),
      });
      const isJsonSyntax =
        err instanceof SyntaxError && "status" in err && (err as { status?: number }).status === 400;
      res.status(isJsonSyntax ? 400 : 500).json({
        code: isJsonSyntax ? "INVALID_JSON" : "INTERNAL_ERROR",
        message: isJsonSyntax ? "Malformed JSON request body" : "Internal server error",
      });
    }
  );

  // Also serve built frontend static assets if present (handy when opening API_PORT directly)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const webDistDir = path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/socket.io")) {
        next();
        return;
      }
      res.sendFile(path.join(webDistDir, "index.html"));
    });
  }

  return {
    app,
    httpServer,
    io,
    sessionService,
    roomService,
    gameService,
    matchmakingService,
  };
}

const isMainModule = Boolean(
  process.argv[1] &&
  pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href ===
  pathToFileURL(fs.realpathSync(fileURLToPath(import.meta.url))).href
);

if (isMainModule) {
  const { httpServer } = createServerApp();
  httpServer.listen(env.API_PORT, env.API_HOST, () => {
    const net = getLanNetworkInfo(env.API_PORT);
    logger.info("server.listening", {
      host: env.API_HOST,
      port: env.API_PORT,
      webOrigin: env.WEB_ORIGIN,
      primaryLanUrl: net.primaryLanUrl,
    });
  });
}
