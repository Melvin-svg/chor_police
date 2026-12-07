import crypto from "node:crypto";
import {
  ALL_ROLES,
  type EmoteType,
  type MatchResultPayload,
  type PublicRevealEntry,
  type PublicRoomState,
  type RoundResultPayload,
  type SecretCluePayload,
  type YourRolePayload,
} from "@rrcs/shared";
import { generateId, secureShuffle } from "../utils/crypto.js";
import { logger } from "../utils/logger.js";
import { toPublicRoomState, type InternalRoomState } from "./game.state.js";
import { findPlayerByRole } from "./role-assignment.js";
import { getGameRules } from "./rules.js";
import { buildLeaderboard, calculateRoundScores, computeMatchAwards } from "./scoring.js";
import { assertTransition } from "./transitions.js";
import { RoomError, type RoomService } from "../rooms/room.service.js";

export interface GameBroadcaster {
  emitRoomState(room: InternalRoomState, state: PublicRoomState): void;
  emitPrivateRole(socketId: string, payload: YourRolePayload): void;
  emitPublicReveal(roomId: string, payload: PublicRevealEntry): void;
  emitGuessResult(
    roomId: string,
    payload: { correct: boolean; guessedPlayerId: string | null; sipahiPlayerId: string }
  ): void;
  emitSecretClue(socketId: string, payload: SecretCluePayload): void;
  emitRoundResult(roomId: string, payload: RoundResultPayload): void;
  emitMatchResult(roomId: string, payload: MatchResultPayload): void;
}

export class GameService {
  constructor(
    private readonly roomService: RoomService,
    private readonly broadcaster: GameBroadcaster
  ) {}

  setLobbyReady(playerId: string, ready: boolean): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    if (room.status !== "WAITING") {
      throw new RoomError("INVALID_STATE", "Ready state can only be changed while waiting in the lobby");
    }

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) {
      throw new RoomError("NOT_IN_ROOM", "Player not found in room");
    }

    player.ready = ready;
    this.broadcastState(room);
    return room;
  }

  startMatch(requestingPlayerId: string, bypassHostCheck = false): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(requestingPlayerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    if (!bypassHostCheck && room.hostPlayerId !== requestingPlayerId) {
      throw new RoomError("FORBIDDEN", "Only the room host can start the match");
    }
    if (room.status !== "WAITING") {
      throw new RoomError("INVALID_STATE", "The match has already started");
    }

    const rules = getGameRules();
    if (room.players.length !== rules.activePlayersPerRound) {
      throw new RoomError(
        "NOT_ENOUGH_PLAYERS",
        `Exactly ${rules.activePlayersPerRound} players are required to start`
      );
    }
    if (room.players.some((p) => !p.connected)) {
      throw new RoomError("PLAYERS_DISCONNECTED", "All 5 players must be connected to start");
    }
    if (room.players.some((p) => !p.ready)) {
      throw new RoomError("PLAYERS_NOT_READY", "All 5 players must mark Ready before starting");
    }

    this.beginCountdown(room);
    return room;
  }

  beginCountdown(room: InternalRoomState): void {
    const rules = getGameRules();
    this.clearRoomTimer(room);
    assertTransition(room.status, "COUNTDOWN");
    room.status = "COUNTDOWN";
    const delayMs = rules.round.lobbyCountdownSeconds * 1000;
    room.phaseEndsAt = Date.now() + delayMs;
    this.broadcastState(room);

    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = undefined;
      if (room.status === "COUNTDOWN") {
        try {
          this.startRound(room);
        } catch (err) {
          logger.error("timer.start_round_failed", {
            roomId: room.roomId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }, delayMs);
  }

  startRound(room: InternalRoomState): void {
    const rules = getGameRules();
    this.clearRoomTimer(room);

    if (room.players.length !== rules.activePlayersPerRound) {
      throw new RoomError("INVALID_PLAYER_COUNT", "Cannot start round without 5 players");
    }

    assertTransition(room.status, "ROLE_REVEAL");
    room.status = "ROLE_REVEAL";
    room.roundNumber += 1;
    room.lastRoundResult = undefined;

    for (const p of room.players) {
      p.readyForNextRound = Boolean(p.isBot);
    }

    const chitDeck = secureShuffle([...ALL_ROLES]);
    const roundId = generateId();

    room.currentRound = {
      roundId,
      roundNumber: room.roundNumber,
      chitDeck,
      chitPickByIndex: [null, null, null, null, null],
      roleAssignment: {},
      sipahiPlayerId: "",
      chorPlayerId: "",
      guessedPlayerId: null,
      guessSubmitted: false,
      publicReveals: [],
      recentEmotes: [],
      startedAt: Date.now(),
    };

    const revealMs = rules.round.roleRevealSeconds * 1000;
    room.phaseEndsAt = Date.now() + revealMs;

    logger.info("round.started", {
      roomId: room.roomId,
      roundId,
      roundNumber: room.roundNumber,
    });

    this.broadcastState(room);

    // Bots pick an available folded chit naturally during ROLE_REVEAL
    const bots = room.players.filter((p) => p.isBot);
    if (bots.length > 0 && revealMs >= 100) {
      const botPickDelay = Math.min(450, Math.floor(revealMs / 3));
      room.botActionTimer = setTimeout(() => {
        room.botActionTimer = undefined;
        if (room.status !== "ROLE_REVEAL" || room.currentRound?.roundId !== roundId) return;
        try {
          for (const bot of bots) {
            if (bot.playerId in room.currentRound.roleAssignment) continue;
            const freeIndices = room.currentRound.chitPickByIndex
              .map((owner, idx) => (owner === null ? idx : -1))
              .filter((idx) => idx !== -1);
            if (freeIndices.length > 0) {
              const pickIdx = freeIndices[crypto.randomInt(0, freeIndices.length)];
              this.assignChitToPlayer(room, bot.playerId, pickIdx);
            }
          }
          this.broadcastState(room);
        } catch (err) {
          logger.error("timer.bot_pick_failed", {
            roomId: room.roomId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }, botPickDelay);
    }

    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = undefined;
      if (room.status === "ROLE_REVEAL") {
        try {
          this.enterGuessingPhase(room);
        } catch (err) {
          logger.error("timer.enter_guessing_failed", {
            roomId: room.roomId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }, revealMs);
  }

  pickChit(playerId: string, chitIndex: number, roundId?: string): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    if (room.status !== "ROLE_REVEAL" || !room.currentRound) {
      throw new RoomError("INVALID_STATE", "Chits can only be picked during the chit-reveal phase");
    }

    const round = room.currentRound;
    if (roundId && roundId !== round.roundId) {
      throw new RoomError("STALE_ROUND", "This chit belongs to an expired round");
    }
    if (playerId in round.roleAssignment) {
      throw new RoomError("ALREADY_PICKED", "You have already picked your royal chit");
    }
    if (chitIndex < 0 || chitIndex >= round.chitDeck.length) {
      throw new RoomError("INVALID_CHIT", "Invalid chit selection");
    }
    if (round.chitPickByIndex[chitIndex] !== null) {
      throw new RoomError("CHIT_TAKEN", "Another player already grabbed that chit");
    }

    this.assignChitToPlayer(room, playerId, chitIndex);
    this.broadcastState(room);
    return room;
  }

  private assignChitToPlayer(room: InternalRoomState, playerId: string, chitIndex: number): void {
    const round = room.currentRound;
    if (!round) return;
    round.chitPickByIndex[chitIndex] = playerId;
    const role = round.chitDeck[chitIndex];
    round.roleAssignment[playerId] = role;

    const player = room.players.find((p) => p.playerId === playerId);
    if (player?.socketId) {
      this.broadcaster.emitPrivateRole(player.socketId, {
        roomId: room.roomId,
        roundId: round.roundId,
        roundNumber: round.roundNumber,
        role,
      });
    }
  }

  enterGuessingPhase(room: InternalRoomState): void {
    const rules = getGameRules();
    const round = room.currentRound;
    if (!round) return;

    this.clearRoomTimer(room);

    // Auto-assign any remaining unpicked chits to players who didn't tap during ROLE_REVEAL
    for (const player of room.players) {
      if (!(player.playerId in round.roleAssignment)) {
        const freeIdx = round.chitPickByIndex.findIndex((owner) => owner === null);
        if (freeIdx !== -1) {
          this.assignChitToPlayer(room, player.playerId, freeIdx);
        }
      }
    }

    round.sipahiPlayerId = findPlayerByRole(round.roleAssignment, "SIPAHI");
    round.chorPlayerId = findPlayerByRole(round.roleAssignment, "CHOR");

    const publicReveals: PublicRevealEntry[] = [];
    for (const role of rules.reveal.publicRolesBeforeGuess) {
      const revealedPlayerId = findPlayerByRole(round.roleAssignment, role);
      publicReveals.push({
        playerId: revealedPlayerId,
        role,
        roundNumber: round.roundNumber,
      });
    }
    round.publicReveals = publicReveals;

    assertTransition(room.status, "GUESSING");
    room.status = "GUESSING";

    const guessMs = rules.round.guessDurationSeconds * 1000;
    room.phaseEndsAt = Date.now() + guessMs;

    for (const reveal of publicReveals) {
      this.broadcaster.emitPublicReveal(room.roomId, reveal);
    }
    this.broadcastState(room);

    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = undefined;
      if (room.status === "GUESSING") {
        try {
          this.finalizeRound(room, true);
        } catch (err) {
          logger.error("timer.finalize_round_failed", {
            roomId: room.roomId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }, guessMs);

    // Schedule natural bot bluffing / table tells during GUESSING
    room.botEmoteTimers = [];
    const nonSipahiBots = room.players.filter(
      (p) => p.isBot && p.playerId !== round.sipahiPlayerId
    );
    if (nonSipahiBots.length > 0 && guessMs >= 1000) {
      for (const bot of nonSipahiBots) {
        if (crypto.randomInt(0, 100) >= 65) continue;
        const emoteDelay = 450 + crypto.randomInt(0, Math.min(900, Math.max(200, Math.floor(guessMs / 3))));
        const timer = setTimeout(() => {
          if (room.status !== "GUESSING" || room.currentRound?.roundId !== round.roundId) return;
          try {
            const isBotChor = bot.playerId === round.chorPlayerId;
            const emote: EmoteType = isBotChor
              ? crypto.randomInt(0, 100) < 58
                ? "INNOCENT"
                : "SWEATING"
              : (["INNOCENT", "POINTING", "SMIRKING"] as const)[crypto.randomInt(0, 3)];
            this.sendEmoteInRoom(room, bot.playerId, emote, round.roundId);
          } catch (err) {
            logger.error("timer.bot_emote_failed", {
              roomId: room.roomId,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }, emoteDelay);
        room.botEmoteTimers.push(timer);
      }
    }

    // If Sipahi is an AI practice bot, schedule smart weighted deduction
    const sipahi = room.players.find((p) => p.playerId === round.sipahiPlayerId);
    if (sipahi?.isBot) {
      const thinkMs = Math.min(2400, Math.max(600, Math.floor(guessMs / 3)));
      this.scheduleBotSipahiGuess(room, round.roundId, sipahi.playerId, thinkMs);
    }
  }

  private scheduleBotSipahiGuess(
    room: InternalRoomState,
    roundId: string,
    sipahiPlayerId: string,
    delayMs: number
  ): void {
    if (room.botActionTimer) {
      clearTimeout(room.botActionTimer);
    }
    room.botActionTimer = setTimeout(() => {
      room.botActionTimer = undefined;
      if (
        room.status !== "GUESSING" ||
        room.currentRound?.roundId !== roundId ||
        room.currentRound.guessSubmitted
      ) {
        return;
      }

      try {
        // Bot Sipahi may use the match's 1x Royal Spyglass power-up
        if (!room.secretClueUsedInMatch && crypto.randomInt(0, 100) < 50) {
          try {
            this.requestSecretClueInRoom(room, sipahiPlayerId, roundId);
          } catch {
            // Ignore if unavailable
          }
        }

        const round = room.currentRound;
        const clearedId = round.spyglassClearedPlayerId;
        const candidates = room.players.filter(
          (p) => p.playerId !== sipahiPlayerId && p.playerId !== clearedId
        );
        if (candidates.length === 0) return;

        // Weight guesses toward nervous/suspicious tells ("SWEATING" = 3, "SMIRKING" = 2, others = 1)
        const weightedPool: string[] = [];
        for (const c of candidates) {
          const tell = round.recentEmotes.find((e) => e.playerId === c.playerId)?.emote;
          const weight = tell === "SWEATING" ? 3 : tell === "SMIRKING" ? 2 : 1;
          for (let w = 0; w < weight; w++) {
            weightedPool.push(c.playerId);
          }
        }
        const pick = weightedPool[crypto.randomInt(0, weightedPool.length)];
        this.submitGuessInRoom(room, sipahiPlayerId, pick, roundId);
      } catch (err) {
        logger.error("timer.bot_guess_failed", {
          roomId: room.roomId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, delayMs);
  }

  sendEmote(playerId: string, emote: EmoteType, roundId?: string): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    return this.sendEmoteInRoom(room, playerId, emote, roundId);
  }

  private sendEmoteInRoom(
    room: InternalRoomState,
    playerId: string,
    emote: EmoteType,
    roundId?: string
  ): InternalRoomState {
    if (room.status !== "GUESSING" || !room.currentRound) {
      throw new RoomError("INVALID_STATE", "Table tells can only be sent during investigation");
    }
    const round = room.currentRound;
    if (roundId && roundId !== round.roundId) {
      throw new RoomError("STALE_ROUND", "Expired round");
    }

    round.recentEmotes = [
      ...round.recentEmotes.filter((e) => e.playerId !== playerId),
      { playerId, emote, at: Date.now() },
    ];
    this.broadcastState(room);
    return room;
  }

  requestSecretClue(playerId: string, roundId?: string): SecretCluePayload {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    return this.requestSecretClueInRoom(room, playerId, roundId);
  }

  private requestSecretClueInRoom(
    room: InternalRoomState,
    playerId: string,
    roundId?: string
  ): SecretCluePayload {
    if (room.status !== "GUESSING" || !room.currentRound) {
      throw new RoomError("INVALID_STATE", "The Royal Spyglass only opens during investigation");
    }
    const round = room.currentRound;
    if (roundId && roundId !== round.roundId) {
      throw new RoomError("STALE_ROUND", "Expired round");
    }
    if (round.sipahiPlayerId !== playerId) {
      throw new RoomError("FORBIDDEN", "Only the Police can use the Royal Spyglass");
    }
    if (room.secretClueUsedInMatch) {
      throw new RoomError("CLUE_ALREADY_USED", "The Royal Spyglass can only be used once per match");
    }

    const innocentCandidates = room.players.filter(
      (p) => p.playerId !== round.sipahiPlayerId && p.playerId !== round.chorPlayerId
    );
    if (innocentCandidates.length === 0) {
      throw new RoomError("INVALID_STATE", "No clue available");
    }

    room.secretClueUsedInMatch = true;
    const cleared = innocentCandidates[crypto.randomInt(0, innocentCandidates.length)];
    round.spyglassClearedPlayerId = cleared.playerId;

    const payload: SecretCluePayload = {
      roundId: round.roundId,
      clearedPlayerId: cleared.playerId,
      clueText: `Royal Spyglass: ${cleared.nickname} was seen away from the vault — not the Chor.`,
    };

    const sipahi = room.players.find((p) => p.playerId === playerId);
    if (sipahi?.socketId) {
      this.broadcaster.emitSecretClue(sipahi.socketId, payload);
    }
    this.broadcastState(room);
    return payload;
  }

  submitGuess(playerId: string, targetPlayerId: string, roundId?: string): RoundResultPayload {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    return this.submitGuessInRoom(room, playerId, targetPlayerId, roundId);
  }

  private submitGuessInRoom(
    room: InternalRoomState,
    playerId: string,
    targetPlayerId: string,
    roundId?: string
  ): RoundResultPayload {
    if (room.status !== "GUESSING" || !room.currentRound) {
      throw new RoomError("INVALID_STATE", "Guesses can only be submitted during the guessing phase");
    }

    const round = room.currentRound;
    if (roundId && roundId !== round.roundId) {
      throw new RoomError("STALE_ROUND", "This guess is for an expired round");
    }
    if (round.sipahiPlayerId !== playerId) {
      throw new RoomError("FORBIDDEN", "Only the Police can submit a guess");
    }
    if (round.guessSubmitted) {
      throw new RoomError("DUPLICATE_GUESS", "A guess has already been submitted for this round");
    }
    if (targetPlayerId === playerId) {
      throw new RoomError("INVALID_TARGET", "Police cannot guess themselves");
    }

    const targetPlayer = room.players.find((p) => p.playerId === targetPlayerId);
    if (!targetPlayer || !(targetPlayerId in round.roleAssignment)) {
      throw new RoomError("INVALID_TARGET", "Selected player is not active in this round");
    }

    round.guessedPlayerId = targetPlayerId;
    round.guessSubmitted = true;

    return this.finalizeRound(room, false);
  }

  finalizeRound(room: InternalRoomState, timedOut: boolean): RoundResultPayload {
    const round = room.currentRound;
    if (!round) {
      throw new RoomError("INVALID_STATE", "No active round to finalize");
    }

    const rules = getGameRules();
    this.clearRoomTimer(room);

    const { isCorrect, entries } = calculateRoundScores({
      players: room.players,
      roleAssignment: round.roleAssignment,
      sipahiPlayerId: round.sipahiPlayerId,
      guessedPlayerId: round.guessedPlayerId,
      chorPlayerId: round.chorPlayerId,
      timedOut,
      rules,
      wrongGuessRule: room.houseRules.wrongGuessRule,
    });

    for (const entry of entries) {
      const player = room.players.find((p) => p.playerId === entry.playerId);
      if (player) {
        player.totalScore = entry.cumulativeTotal;
      }
    }

    const result: RoundResultPayload = {
      roomId: room.roomId,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      sipahiPlayerId: round.sipahiPlayerId,
      guessedPlayerId: round.guessedPlayerId,
      chorPlayerId: round.chorPlayerId,
      isCorrect,
      timedOut,
      scores: entries,
    };

    assertTransition(room.status, "ROUND_RESULT");
    room.status = "ROUND_RESULT";
    room.lastRoundResult = result;
    room.roundHistory.push(result);

    const resultMs = rules.round.resultDisplaySeconds * 1000;
    room.phaseEndsAt = Date.now() + resultMs;

    logger.info("round.finalized", {
      roomId: room.roomId,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      isCorrect,
      timedOut,
    });

    this.broadcaster.emitGuessResult(room.roomId, {
      correct: isCorrect,
      guessedPlayerId: round.guessedPlayerId,
      sipahiPlayerId: round.sipahiPlayerId,
    });
    this.broadcaster.emitRoundResult(room.roomId, result);
    this.broadcastState(room);

    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = undefined;
      if (room.status === "ROUND_RESULT") {
        try {
          this.advanceAfterRoundResult(room);
        } catch (err) {
          logger.error("timer.advance_round_failed", {
            roomId: room.roomId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }, resultMs);

    return result;
  }

  markReadyForNextRound(playerId: string): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    if (room.status !== "ROUND_RESULT") {
      throw new RoomError("INVALID_STATE", "Not currently awaiting next round readiness");
    }

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) {
      throw new RoomError("NOT_IN_ROOM", "Player not in room");
    }

    player.readyForNextRound = true;
    const connectedPlayers = room.players.filter((p) => p.connected);
    const allReady =
      connectedPlayers.length > 0 && connectedPlayers.every((p) => p.readyForNextRound);

    if (allReady) {
      this.advanceAfterRoundResult(room);
    } else {
      this.broadcastState(room);
    }
    return room;
  }

  advanceAfterRoundResult(room: InternalRoomState): void {
    this.clearRoomTimer(room);
    if (room.status !== "ROUND_RESULT") return;

    const reachedTarget =
      room.houseRules.winCondition === "TARGET_SCORE" &&
      (room.players.some((p) => p.totalScore >= room.houseRules.targetScore) ||
        room.roundNumber >= 20);
    const reachedRoundLimit =
      room.houseRules.winCondition === "ROUNDS" && room.roundNumber >= room.maxRounds;

    if (reachedTarget || reachedRoundLimit) {
      const { leaderboard, winnerIds, isTie } = buildLeaderboard(room.players);
      const awards = computeMatchAwards(room.players, room.roundHistory);
      const matchResult: MatchResultPayload = {
        roomId: room.roomId,
        maxRounds: room.maxRounds,
        roundsPlayed: room.roundNumber,
        houseRules: room.houseRules,
        isTie,
        winnerIds,
        leaderboard,
        awards,
        roundHistory: room.roundHistory,
      };
      assertTransition(room.status, "MATCH_RESULT");
      room.status = "MATCH_RESULT";
      room.matchResult = matchResult;
      room.currentRound = undefined;
      room.phaseEndsAt = null;

      logger.info("match.completed", {
        roomId: room.roomId,
        winnerIds,
        isTie,
        roundsPlayed: room.roundNumber,
      });

      this.broadcaster.emitMatchResult(room.roomId, matchResult);
      this.broadcastState(room);
      return;
    }

    this.startRound(room);
  }

  requestRematch(playerId: string): InternalRoomState {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) {
      throw new RoomError("NOT_IN_ROOM", "You are not currently in a room");
    }
    if (room.status !== "MATCH_RESULT") {
      throw new RoomError("INVALID_STATE", "Rematch is only available after a match ends");
    }
    if (room.hostPlayerId !== playerId) {
      throw new RoomError("FORBIDDEN", "Only the room host can initiate a rematch");
    }

    assertTransition(room.status, "WAITING");
    room.status = "WAITING";
    room.roundNumber = 0;
    room.secretClueUsedInMatch = false;
    room.currentRound = undefined;
    room.lastRoundResult = undefined;
    room.matchResult = undefined;
    room.roundHistory = [];
    room.phaseEndsAt = null;

    for (const p of room.players) {
      p.totalScore = 0;
      p.ready = Boolean(p.isBot);
      p.readyForNextRound = Boolean(p.isBot);
    }

    this.broadcastState(room);
    return room;
  }

  resyncPlayer(playerId: string, socketId: string): void {
    const room = this.roomService.getRoomForPlayer(playerId);
    if (!room) return;

    const publicState = toPublicRoomState(room);
    this.broadcaster.emitRoomState(room, publicState);

    if (
      (room.status === "ROLE_REVEAL" || room.status === "GUESSING") &&
      room.currentRound
    ) {
      const role = room.currentRound.roleAssignment[playerId];
      if (role) {
        this.broadcaster.emitPrivateRole(socketId, {
          roomId: room.roomId,
          roundId: room.currentRound.roundId,
          roundNumber: room.currentRound.roundNumber,
          role,
        });
      }
    }
  }

  handlePlayerLeftMidRound(room: InternalRoomState, playerId: string): void {
    if (room.status === "CLOSED") return;
    if (room.players.every((p) => !p.connected || p.isBot)) {
      this.roomService.closeRoom(room.roomId, "all_players_left");
      return;
    }

    const round = room.currentRound;
    if (room.status === "ROLE_REVEAL" && round && !(playerId in round.roleAssignment)) {
      const freeIdx = round.chitPickByIndex.findIndex((owner) => owner === null);
      if (freeIdx !== -1) {
        this.assignChitToPlayer(room, playerId, freeIdx);
      }
    } else if (
      room.status === "GUESSING" &&
      round &&
      round.sipahiPlayerId === playerId &&
      !round.guessSubmitted
    ) {
      this.scheduleBotSipahiGuess(room, round.roundId, playerId, 600);
    } else if (room.status === "ROUND_RESULT") {
      const connected = room.players.filter((p) => p.connected);
      if (connected.length > 0 && connected.every((p) => p.readyForNextRound)) {
        this.advanceAfterRoundResult(room);
        return;
      }
    }

    this.broadcastState(room);
  }

  handleDisconnectGraceExpired(room: InternalRoomState, playerId: string): void {
    if (room.status === "CLOSED") return;

    logger.warn("room.disconnect_grace_expired", {
      roomId: room.roomId,
      playerId,
      status: room.status,
    });

    if (room.status === "WAITING" || room.status === "MATCH_RESULT" || room.status === "COUNTDOWN") {
      const result = this.roomService.leaveRoom(playerId);
      if (result && result.removed && !result.closed && result.room.status !== "CLOSED") {
        this.broadcastState(result.room);
      }
      return;
    }

    // If no connected human players remain (even if AI bots remain), close the room cleanly first
    if (room.players.every((p) => !p.connected || p.isBot)) {
      this.roomService.closeRoom(room.roomId, "all_players_disconnected");
      return;
    }

    // If Sipahi disconnected during GUESSING and still hasn't returned, apply timeout rule
    if (room.status === "GUESSING" && room.currentRound?.sipahiPlayerId === playerId) {
      this.finalizeRound(room, true);
      return;
    }

    if (room.status === "ROUND_RESULT") {
      const connected = room.players.filter((p) => p.connected);
      if (connected.length > 0 && connected.every((p) => p.readyForNextRound)) {
        this.advanceAfterRoundResult(room);
      }
    }
  }

  broadcastState(room: InternalRoomState): void {
    this.broadcaster.emitRoomState(room, toPublicRoomState(room));
  }

  private clearRoomTimer(room: InternalRoomState): void {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = undefined;
    }
    if (room.botActionTimer) {
      clearTimeout(room.botActionTimer);
      room.botActionTimer = undefined;
    }
    if (room.botEmoteTimers) {
      for (const t of room.botEmoteTimers) clearTimeout(t);
      room.botEmoteTimers = undefined;
    }
  }
}
