import { getGameRules } from "../game/rules.js";
import type { GameService } from "../game/game.service.js";
import { RoomError, type PlayerIdentityInput, type RoomService } from "../rooms/room.service.js";
import { logger } from "../utils/logger.js";

export interface QueueEntry extends PlayerIdentityInput {
  queuedAt: number;
}

export interface MatchmakingNotifier {
  emitQueueStatus(
    socketId: string,
    payload: {
      status: "IDLE" | "QUEUED" | "MATCHED" | "CANCELLED";
      position?: number;
      queueSize?: number;
      roomId?: string;
    }
  ): void;
  emitMatchFound(socketId: string, roomId: string): void;
  joinSocketToRoom(socketId: string, roomId: string): void;
}

export class MatchmakingService {
  private readonly queue: QueueEntry[] = [];
  private isProcessing = false;

  constructor(
    private readonly roomService: RoomService,
    private readonly gameService: GameService,
    private readonly notifier: MatchmakingNotifier
  ) {}

  joinQueue(player: PlayerIdentityInput): void {
    if (this.roomService.isPlayerInRoom(player.playerId)) {
      throw new RoomError("ALREADY_IN_ROOM", "Leave your current room before joining Quick Play");
    }

    if (this.queue.some((e) => e.playerId === player.playerId)) {
      this.broadcastQueuePositions();
      return;
    }

    this.queue.push({
      ...player,
      queuedAt: Date.now(),
    });

    logger.info("queue.joined", {
      playerId: player.playerId,
      queueSize: this.queue.length,
    });

    this.broadcastQueuePositions();
    this.tryMatchPlayers();
  }

  leaveQueue(playerId: string, socketId?: string): boolean {
    const idx = this.queue.findIndex((e) => e.playerId === playerId);
    if (idx === -1) return false;

    const [removed] = this.queue.splice(idx, 1);
    const targetSocket = socketId ?? removed.socketId;
    if (targetSocket) {
      this.notifier.emitQueueStatus(targetSocket, { status: "CANCELLED" });
    }
    logger.info("queue.left", { playerId, queueSize: this.queue.length });
    this.broadcastQueuePositions();
    return true;
  }

  handleDisconnect(playerId: string): void {
    const idx = this.queue.findIndex((e) => e.playerId === playerId);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
      logger.info("queue.disconnected_removed", { playerId });
      this.broadcastQueuePositions();
    }
  }

  getQueueSize(): number {
    return this.queue.length;
  }

  private tryMatchPlayers(): void {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const required = getGameRules().activePlayersPerRound;
      while (this.queue.length >= required) {
        const batch = this.queue.splice(0, required);

        // Verify none entered a room concurrently
        const eligible = batch.filter((p) => !this.roomService.isPlayerInRoom(p.playerId));
        if (eligible.length < required) {
          // Put remaining eligible players back at front of queue
          this.queue.unshift(...eligible);
          break;
        }

        try {
          const room = this.roomService.createMatchedPublicRoom(batch);
          for (const member of room.players) {
            if (member.socketId) {
              this.notifier.joinSocketToRoom(member.socketId, room.roomId);
              this.notifier.emitQueueStatus(member.socketId, {
                status: "MATCHED",
                roomId: room.roomId,
              });
              this.notifier.emitMatchFound(member.socketId, room.roomId);
            }
          }
          // Broadcast initial state and start countdown automatically for Quick Play
          this.gameService.startMatch(room.hostPlayerId, true);
        } catch (err) {
          // Release reservation back to queue on failure
          this.queue.unshift(...batch);
          logger.error("queue.match_creation_failed", {
            error: err instanceof Error ? err.message : String(err),
          });
          break;
        }
      }
      this.broadcastQueuePositions();
    } finally {
      this.isProcessing = false;
    }
  }

  private broadcastQueuePositions(): void {
    const queueSize = this.queue.length;
    this.queue.forEach((entry, index) => {
      if (entry.socketId) {
        this.notifier.emitQueueStatus(entry.socketId, {
          status: "QUEUED",
          position: index + 1,
          queueSize,
        });
      }
    });
  }
}
