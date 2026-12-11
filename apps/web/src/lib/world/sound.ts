/** Recorded effects (static/proto/sfx, made with ElevenLabs; credit elevenlabs.io), and how loud each plays. */
const SAMPLES = {
  rise: 0.6,
  boom: 0.9,
  brake: 0.55,
  spiral: 0.55,
  chime: 0.15,
  press: 0.4,
  tick: 0.16,
  tick1: 0.2,
  tick2: 0.2,
  tick3: 0.2,
  tick4: 0.2,
  tick5: 0.2,
  rustle: 0.2,
  rustle1: 0.2,
  rustle2: 0.2,
  rustle3: 0.2,
  runes: 0.05,
  select: 0.4,
  whoosh: 0.3,
  crackle: 0.35,
  hall: 0.32,
} as const;
export type SoundName = Exclude<
  keyof typeof SAMPLES,
  "hall" | "tick1" | "tick2" | "tick3" | "tick4" | "tick5" | "rustle1" | "rustle2" | "rustle3"
>;
/** Sounds that come in several takes: one is picked each time, never the same twice running. */
const TAKES: Partial<Record<SoundName, string[]>> = {
  tick: ["tick1", "tick2", "tick3", "tick4", "tick5"],
  rustle: ["rustle1", "rustle2", "rustle3"],
};

/**
 * Sound: recorded effects where they have loaded, with the old synthesised ones as a fallback, and two recorded
 * ambience loops. The old synthesised hum is gone (the owner could still hear it under the recordings).
 */
export class Sound {
  private files: Promise<Map<string, ArrayBuffer>> | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private ready: Promise<void> | null = null;
  /** Fetch the files early; they can only be decoded once a tap or key has allowed sound. */
  preload(base: string): void {
    this.files = Promise.all(
      // a sound that comes in takes has no file of its own
      Object.keys(SAMPLES)
        .filter((n) => !(n in TAKES))
        .map(async (n) => {
          try {
            const r = await fetch(`${base}/proto/sfx/${n}.mp3`);
            return r.ok ? ([n, await r.arrayBuffer()] as const) : null;
          } catch {
            return null;
          }
        }),
    ).then((list) => new Map(list.filter((x): x is readonly [string, ArrayBuffer] => !!x)));
  }
  private async decode(ctx: AudioContext): Promise<void> {
    const files = await (this.files ?? Promise.resolve(new Map<string, ArrayBuffer>()));
    await Promise.all(
      [...files].map(async ([n, data]) => {
        try {
          this.buffers.set(n, await ctx.decodeAudioData(data.slice(0)));
        } catch {
          // an unreadable file just leaves the synthesised sound in place
        }
      }),
    );
  }
  private lastTick = -1;
  private sample(name: string, loop = false, rate = 1): AudioBufferSourceNode | null {
    const buffer = this.buffers.get(name);
    if (!buffer || !this.ctx || !this.master) return null;
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    s.loop = loop;
    const g = this.ctx.createGain();
    g.gain.value = SAMPLES[name as keyof typeof SAMPLES];
    if (loop) {
      g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(SAMPLES[name as keyof typeof SAMPLES], this.ctx.currentTime + 3);
    }
    s.connect(g).connect(this.master);
    s.start();
    return s;
  }
  private ambience: AudioBufferSourceNode | null = null;
  /** The hall's elemental loop, once the gems are home; safe to call more than once. */
  hall(): void {
    void this.ready?.then(() => {
      if (!this.ambience) this.ambience = this.sample("hall", true);
    });
  }
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;
  private dead = false;
  /** Leaving the page: the hall's loop stops and the audio device is let go. */
  dispose(): void {
    this.dead = true;
    try {
      this.ambience?.stop();
    } catch {
      // never started
    }
    this.ambience = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.ready = null;
    this.files = null;
    this.buffers.clear();
    ctx?.close().catch(() => {});
  }
  start(): void {
    if (this.ctx || this.dead) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.ready = this.decode(ctx);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.1);
  }
  private env(g: GainNode, t: number, a: number, peak: number, r: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + r);
  }
  /** Play a recording and fade it out between two moments (seconds from now); for a long sound whose tail is unwanted. */
  playFaded(name: SoundName, from: number, to: number): void {
    void this.ready?.then(() => {
      const buffer = this.buffers.get(name);
      if (!buffer || !this.ctx || !this.master) return;
      const s = this.ctx.createBufferSource();
      s.buffer = buffer;
      const g = this.ctx.createGain();
      const now = this.ctx.currentTime;
      g.gain.setValueAtTime(SAMPLES[name], now);
      g.gain.setValueAtTime(SAMPLES[name], now + from);
      g.gain.linearRampToValueAtTime(0, now + to);
      s.connect(g).connect(this.master);
      s.start();
      s.stop(now + to + 0.05);
    });
  }
  play(name: SoundName): void {
    if (!this.ctx || !this.ready) return;
    // wait for decoding (a fraction of a second, once), then use the recording if there is one
    void this.ready.then(() => {
      const takes = TAKES[name];
      if (takes) {
        // a different take each time, at a slightly different pitch (glass for the gems, paper for the cards)
        const have = takes.filter((n) => this.buffers.has(n));
        if (have.length) {
          let i = Math.floor(Math.random() * have.length);
          if (have.length > 1 && i === this.lastTick) i = (i + 1) % have.length;
          this.lastTick = i;
          this.sample(have[i], false, 0.92 + Math.random() * 0.16);
        }
        if (have.length || name === "rustle") return;
      }
      if (!this.sample(name)) this.synth(name);
    });
  }
  private synth(name: SoundName): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const out = this.master;
    if (name === "tick") {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(2200, t);
      o.frequency.exponentialRampToValueAtTime(1400, t + 0.05);
      this.env(g, t, 0.004, 0.035, 0.06);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.1);
    } else if (name === "whoosh" || name === "rise") {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 1.2;
      const dur = name === "rise" ? 2.4 : 0.9;
      f.frequency.setValueAtTime(name === "rise" ? 200 : 400, t);
      f.frequency.exponentialRampToValueAtTime(name === "rise" ? 4000 : 2600, t + dur * 0.6);
      f.frequency.exponentialRampToValueAtTime(500, t + dur);
      const g = ctx.createGain();
      this.env(g, t, dur * 0.5, name === "rise" ? 0.25 : 0.18, dur * 0.5);
      s.connect(f).connect(g).connect(out);
      s.start(t);
      s.stop(t + dur + 0.1);
    } else if (name === "chime" || name === "select") {
      const base = name === "chime" ? 523.25 : 784;
      for (const [m, a] of [
        [1, 0.06],
        [2.01, 0.03],
        [3.02, 0.015],
        [4.2, 0.008],
      ] as const) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = base * m;
        this.env(g, t, 0.005, a, name === "chime" ? 2.2 : 0.8);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 2.5);
      }
    } else if (name === "crackle") {
      for (let i = 0; i < 14; i++) {
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 2500 + Math.random() * 3000;
        const g = ctx.createGain();
        const tt = t + Math.random() * 0.9;
        this.env(g, tt, 0.002, 0.05 * Math.random() + 0.01, 0.03);
        s.connect(f).connect(g).connect(out);
        s.start(tt, Math.random());
        s.stop(tt + 0.06);
      }
    } else if (name === "boom") {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(28, t + 1.6);
      this.env(g, t, 0.01, 0.5, 1.8);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 2);
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(3000, t);
      f.frequency.exponentialRampToValueAtTime(200, t + 1.2);
      const g2 = ctx.createGain();
      this.env(g2, t, 0.005, 0.35, 1.3);
      s.connect(f).connect(g2).connect(out);
      s.start(t);
      s.stop(t + 1.5);
    }
  }
}
