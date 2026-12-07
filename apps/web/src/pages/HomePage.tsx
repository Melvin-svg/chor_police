import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  ALL_ROLES,
  GAME_RULES,
  ROLE_METADATA,
  type HouseRulesConfig,
  type Role,
  type WinConditionMode,
  type WrongGuessRule,
} from "@rrcs/shared";
import { ArrowRight, KeyRound, Shuffle, Users } from "lucide-react";
import { RolePortrait } from "../components/RolePortrait";
import { ROLE_TONES, formatPoints } from "../lib/theme";
import { soundFX } from "../lib/sound";

interface HomePageProps {
  connected: boolean;
  currentNickname?: string;
  initialJoinCode?: string;
  onSaveNickname: (nickname: string) => void;
  onCreateRoom: (options: Partial<HouseRulesConfig>) => void;
  onJoinRoom: (code: string) => void;
}

const NAME_IDEAS = ["Vikram", "Padmini", "Birbal", "Arjun", "Ananya", "Kabir", "Meera", "Rohan"];

function ChitFan({ selected, onSelect }: { selected: Role; onSelect: (role: Role) => void }) {
  return (
    <div
      className="relative mx-auto aspect-[100/66] w-full max-w-[600px] overflow-x-clip px-2"
      style={{ containerType: "inline-size" }}
    >
      {ALL_ROLES.map((role, i) => {
        const meta = ROLE_METADATA[role];
        const tone = ROLE_TONES[role];
        const offset = i - 2;
        const active = selected === role;
        return (
          <motion.button
            key={role}
            type="button"
            onClick={() => onSelect(role)}
            aria-pressed={active}
            aria-label={`${meta.name}, ${meta.englishTitle}, ${meta.defaultPoints} points`}
            initial={{ opacity: 0, y: 40, rotate: 0 }}
            animate={{
              opacity: 1,
              y: active ? -22 : Math.abs(offset) * 9,
              rotate: offset * 7,
              scale: active ? 1.06 : 1,
            }}
            whileHover={{ y: active ? -22 : Math.abs(offset) * 9 - 10 }}
            transition={{ type: "spring", stiffness: 260, damping: 22, delay: i * 0.04 }}
            className="chit-paper absolute top-[13%] flex aspect-[3/4] w-[26%] flex-col rounded-md text-left"
            style={{
              left: `${50 + offset * 15.5 - 13}%`,
              zIndex: active ? 10 : 5 - Math.abs(offset),
              transformOrigin: "50% 120%",
            }}
          >
            <span className="flex flex-1 flex-col justify-between py-[9%] pl-[30%] pr-[8%]">
              <span className="font-hand font-bold leading-none" style={{ color: tone.ink, fontSize: "clamp(15px, 4.6cqw, 30px)" }}>
                {meta.name}
              </span>
              <RolePortrait role={role} className="mx-auto h-auto w-[78%] -translate-x-[12%]" />
              <span className="font-hand leading-none text-ink num" style={{ fontSize: "clamp(13px, 3.4cqw, 22px)" }}>
                {formatPoints(meta.defaultPoints)}
              </span>
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

export function HomePage({
  connected,
  currentNickname,
  initialJoinCode = "",
  onSaveNickname,
  onCreateRoom,
  onJoinRoom,
}: HomePageProps) {
  const [nicknameInput, setNicknameInput] = useState(currentNickname ?? "");
  const [roomCodeInput, setRoomCodeInput] = useState(initialJoinCode);
  const [wrongGuessRule, setWrongGuessRule] = useState<WrongGuessRule>("CLASSIC_FIXED");
  const [winCondition, setWinCondition] = useState<WinConditionMode>("ROUNDS");
  const [maxRounds, setMaxRounds] = useState(5);
  const [targetScore, setTargetScore] = useState(5000);
  const [selectedRole, setSelectedRole] = useState<Role>("CHOR");

  useEffect(() => {
    if (currentNickname && !nicknameInput) setNicknameInput(currentNickname);
  }, [currentNickname, nicknameInput]);

  const hasSession = Boolean(currentNickname);
  const nameChanged = nicknameInput.trim() !== (currentNickname ?? "");

  const handleNicknameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!nicknameInput.trim()) return;
    soundFX.playClick();
    onSaveNickname(nicknameInput.trim());
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    soundFX.playClick();
    onJoinRoom(roomCodeInput.trim().toUpperCase());
  };

  const suggestName = () => {
    soundFX.playClick();
    const pool = NAME_IDEAS.filter((n) => n !== nicknameInput);
    setNicknameInput(pool[Math.floor(Math.random() * pool.length)]);
  };

  const meta = ROLE_METADATA[selectedRole];
  const tone = ROLE_TONES[selectedRole];
  const bonus = GAME_RULES.policeGuess.correctBonus;
  const guessSeconds = GAME_RULES.round.guessDurationSeconds;

  const roleNote: Record<Role, string> = {
    RAJA: "Top score every round, and nothing to do but look innocent.",
    RANI: "Second-highest chit. Keep a straight face.",
    MANTRI: "Solid points. A calm Minister is the Chor's best cover.",
    SIPAHI: `Reveals themselves and gets ${guessSeconds} seconds to point at the Chor (+${bonus} if right), plus one Royal Spyglass clue per match.`,
    CHOR: "Zero points unless the Police points at someone else.",
  };

  return (
    <div className="mx-auto max-w-6xl">
      {/* First screen: title + name on the left, the chits on the right */}
      <section className="grid items-center gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10">
        <div className="order-1">
          <h1 className="text-[clamp(40px,7vw,64px)] text-ink">
            King Queen
            <br />
            <span className="text-madder">Chor</span> Police
          </h1>
          <p className="mt-3 max-w-[34em] text-[17px] text-ink-soft">
            The folded-chit game from every summer holiday, for five phones on one Wi-Fi. Draw a chit, keep a
            straight face, and see if the Police can find the Chor.
          </p>

          <form onSubmit={handleNicknameSubmit} className="mt-6 max-w-md">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="guest-nickname" className="label">
                Your name at the table
              </label>
              <button
                type="button"
                onClick={suggestName}
                className="inline-flex items-center gap-1 text-sm font-semibold text-indigo hover:underline"
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                Suggest one
              </button>
            </div>
            <div className="mt-1.5 flex gap-2">
              <input
                id="guest-nickname"
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="Kabir"
                minLength={2}
                maxLength={20}
                required
                autoComplete="nickname"
                className="field"
              />
              <button
                type="submit"
                disabled={!connected || nicknameInput.trim().length < 2 || (hasSession && !nameChanged)}
                className="btn btn-primary shrink-0"
              >
                {hasSession ? "Rename" : "Sit down"}
                {!hasSession && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <p className="mt-2 min-h-6 text-sm text-ink-soft">
              {hasSession ? (
                <>
                  Seated as <strong className="text-leaf">{currentNickname}</strong>. Host a room or join one below.
                </>
              ) : !connected ? (
                "Reaching the game server…"
              ) : (
                "No sign-up. Your name only lasts for this browser tab."
              )}
            </p>
          </form>
        </div>

        <div className="order-2">
          <ChitFan selected={selectedRole} onSelect={(r) => { soundFX.playClick(); setSelectedRole(r); }} />
          <div className="mx-auto mt-1 flex max-w-[560px] items-start gap-3 rounded-2xl border border-line bg-paper/80 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">
                <span className={tone.text}>{meta.name}</span>
                <span className="text-ink-soft"> · {meta.englishTitle}</span>
              </p>
              <p className="text-ink-soft">{roleNote[selectedRole]}</p>
            </div>
            <span className="font-hand text-2xl leading-tight text-ink num whitespace-nowrap">
              {formatPoints(meta.defaultPoints)}
            </span>
          </div>
        </div>
      </section>

      {/* Host / Join */}
      <section className="mt-8 grid gap-5 md:grid-cols-12">
        <div className="panel flex flex-col p-5 sm:p-6 md:col-span-7">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-madder-tint text-madder">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[28px] text-ink">Host a room</h2>
              <p className="text-ink-soft">Friends on your Wi-Fi or hotspot scan a QR code. Short of people? Add bots.</p>
            </div>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <fieldset>
              <legend className="label">If the Police points at the wrong person</legend>
              <div className="mt-2 grid gap-2">
                <button
                  type="button"
                  aria-pressed={wrongGuessRule === "CLASSIC_FIXED"}
                  onClick={() => setWrongGuessRule("CLASSIC_FIXED")}
                  className="seg"
                >
                  <span className="font-bold">Classic</span>
                  <span className="text-sm opacity-80">Police keeps 500, Chor gets 0</span>
                </button>
                <button
                  type="button"
                  aria-pressed={wrongGuessRule === "CHOR_STEALS_SIPAHI"}
                  onClick={() => setWrongGuessRule("CHOR_STEALS_SIPAHI")}
                  className="seg"
                >
                  <span className="font-bold">Chor steals</span>
                  <span className="text-sm opacity-80">Chor takes the Police&apos;s 500</span>
                </button>
              </div>
            </fieldset>

            <fieldset>
              <legend className="label">Match length</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={winCondition === "ROUNDS"}
                  onClick={() => setWinCondition("ROUNDS")}
                  className="seg items-center font-bold"
                >
                  Rounds
                </button>
                <button
                  type="button"
                  aria-pressed={winCondition === "TARGET_SCORE"}
                  onClick={() => setWinCondition("TARGET_SCORE")}
                  className="seg items-center font-bold"
                >
                  Score
                </button>
              </div>
              {winCondition === "ROUNDS" ? (
                <select
                  id="max-rounds"
                  aria-label="Number of rounds"
                  value={maxRounds}
                  onChange={(e) => setMaxRounds(Number(e.target.value))}
                  className="field mt-2"
                >
                  {[3, 5, 7, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} rounds
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  id="target-score"
                  aria-label="Target score"
                  value={targetScore}
                  onChange={(e) => setTargetScore(Number(e.target.value))}
                  className="field mt-2"
                >
                  {[3000, 5000, 7500, 10000].map((pts) => (
                    <option key={pts} value={pts}>
                      First to {formatPoints(pts)}
                    </option>
                  ))}
                </select>
              )}
            </fieldset>
          </div>

          <button
            type="button"
            disabled={!hasSession || !connected}
            onClick={() => {
              soundFX.playClick();
              onCreateRoom({ wrongGuessRule, winCondition, maxRounds, targetScore });
            }}
            className="btn btn-primary mt-6 w-full"
          >
            Create room
          </button>
          {!hasSession && <p className="mt-2 text-center text-sm text-ink-soft">Sit down with a name first.</p>}
        </div>

        <div className="panel flex flex-col p-5 sm:p-6 md:col-span-5">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-tint text-indigo">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[28px] text-ink">Join a room</h2>
              <p className="text-ink-soft">Type the code on the host's screen, or scan their QR.</p>
            </div>
          </div>
          <form onSubmit={handleJoinSubmit} className="mt-auto pt-5">
            <label htmlFor="room-code-input" className="label">
              Room code
            </label>
            <input
              id="room-code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())}
              placeholder="K7P4QX"
              maxLength={6}
              className="field mt-1.5 text-center font-display !text-[30px] tracking-[0.3em] uppercase"
            />
            <button
              type="submit"
              disabled={!hasSession || !connected || roomCodeInput.trim().length !== 6}
              className="btn btn-indigo mt-3 w-full"
            >
              Join room
            </button>
            <p className="mt-2 text-center text-sm text-ink-soft">
              {roomCodeInput.length > 0 && roomCodeInput.length < 6
                ? `${6 - roomCodeInput.length} more character${6 - roomCodeInput.length === 1 ? "" : "s"}`
                : "Codes are 6 letters and numbers."}
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}
