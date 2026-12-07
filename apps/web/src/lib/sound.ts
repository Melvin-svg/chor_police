import type { Role } from "@rrcs/shared";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = window.localStorage.getItem("rrcs.muted") === "true";
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem("rrcs.muted", String(muted));
    } catch {
      // Ignore storage errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx || this.ctx.state === "closed") {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = "triangle",
    volume = 0.08,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const start = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.02);
    } catch {
      // Ignore browser audio-policy errors
    }
  }

  playClick(): void {
    this.playTone(540, 0.06, "sine", 0.05);
  }

  playShuffle(): void {
    const notes = [260, 330, 392, 440, 523];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.08, "triangle", 0.055, idx * 0.055);
    });
  }

  playReveal(role: Role): void {
    switch (role) {
      case "RAJA":
        this.playTone(523.25, 0.16, "triangle", 0.08, 0);
        this.playTone(659.25, 0.18, "triangle", 0.08, 0.09);
        this.playTone(783.99, 0.28, "triangle", 0.09, 0.18);
        break;
      case "RANI":
        this.playTone(587.33, 0.16, "sine", 0.075, 0);
        this.playTone(739.99, 0.25, "sine", 0.08, 0.1);
        break;
      case "MANTRI":
        this.playTone(440, 0.14, "triangle", 0.07, 0);
        this.playTone(554.37, 0.22, "triangle", 0.075, 0.09);
        break;
      case "SIPAHI":
        this.playTone(392, 0.12, "sawtooth", 0.05, 0);
        this.playTone(523.25, 0.22, "triangle", 0.08, 0.09);
        break;
      case "CHOR":
        this.playTone(293.66, 0.18, "sine", 0.07, 0);
        this.playTone(261.63, 0.26, "sine", 0.065, 0.12);
        break;
    }
  }

  playAccuse(): void {
    this.playTone(220, 0.12, "sawtooth", 0.06, 0);
    this.playTone(164.81, 0.22, "triangle", 0.08, 0.08);
  }

  playTick(): void {
    this.playTone(880, 0.045, "sine", 0.04);
  }

  playWin(): void {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((f, idx) => {
      this.playTone(f, 0.25, "triangle", 0.08, idx * 0.09);
    });
  }

  playLose(): void {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.2, "sine", 0.065, idx * 0.1);
    });
  }
}

export const soundFX = new SoundEngine();
