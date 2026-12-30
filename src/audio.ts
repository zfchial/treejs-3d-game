// Efek suara sederhana dari WebAudio. Tidak ada file suara.

export type SfxName =
  | 'step'
  | 'jump'
  | 'land'
  | 'glide'
  | 'swing'
  | 'hit'
  | 'hurt'
  | 'skill'
  | 'burst'
  | 'switch'
  | 'chest'
  | 'teleport'
  | 'kill'
  | 'reaction'
  | 'boss'
  | 'roar'
  | 'spike'
  | 'quest'
  | 'click';

export class SFX {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  /** Panggil setelah pengguna menekan tombol (aturan browser). */
  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      // Buffer derau putih untuk suara angin dan pukulan.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, delay = 0, endFreq?: number, q = 0.8): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuf || this.muted) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  play(name: SfxName): void {
    switch (name) {
      case 'step':
        this.noise(0.07, 0.12, 900 + Math.random() * 300);
        break;
      case 'jump':
        this.tone(260, 520, 0.16, 'triangle', 0.16);
        break;
      case 'land':
        this.noise(0.14, 0.3, 220);
        break;
      case 'glide':
        this.noise(0.5, 0.28, 700, 0, 1500);
        break;
      case 'swing':
        this.noise(0.14, 0.3, 1400, 0, 500);
        break;
      case 'hit':
        this.tone(190, 70, 0.13, 'square', 0.2);
        this.noise(0.08, 0.25, 1800);
        break;
      case 'hurt':
        this.tone(180, 90, 0.22, 'sawtooth', 0.22);
        break;
      case 'skill':
        this.tone(420, 880, 0.22, 'triangle', 0.22);
        this.noise(0.28, 0.25, 600, 0, 2400);
        break;
      case 'burst':
        this.tone(160, 640, 0.5, 'sawtooth', 0.18);
        this.noise(0.7, 0.4, 300, 0, 2600);
        break;
      case 'switch':
        this.tone(660, 990, 0.14, 'sine', 0.16);
        break;
      case 'chest':
        this.tone(523, 523, 0.14, 'triangle', 0.18);
        this.tone(784, 784, 0.18, 'triangle', 0.18, 0.1);
        this.tone(1046, 1046, 0.3, 'triangle', 0.16, 0.2);
        break;
      case 'teleport':
        this.tone(300, 1200, 0.4, 'sine', 0.2);
        this.noise(0.4, 0.18, 1800, 0, 4000);
        break;
      case 'kill':
        this.tone(320, 80, 0.25, 'triangle', 0.22);
        this.noise(0.2, 0.25, 700);
        break;
      case 'reaction':
        this.tone(700, 1400, 0.2, 'sine', 0.2);
        this.tone(1400, 700, 0.25, 'sine', 0.14, 0.08);
        break;
      case 'boss':
        this.tone(90, 45, 0.7, 'sawtooth', 0.32);
        this.noise(0.6, 0.35, 160);
        break;
      case 'roar':
        // Deep rumbling multi-layer roar + filtered noise for boss wake/enrage.
        this.tone(118, 36, 1.05, 'sawtooth', 0.32, 0);
        this.tone(174, 58, 0.88, 'sawtooth', 0.2, 0.04);
        this.tone(74, 32, 1.15, 'triangle', 0.36, 0.02);
        this.noise(0.95, 0.36, 440, 0, 125, 1.3);
        this.noise(0.72, 0.2, 1020, 0.1, 260, 1.8);
        break;
      case 'spike':
        // Sharp rocky crack + upward burst impact.
        this.noise(0.12, 0.34, 2400, 0, 620, 1.6);
        this.tone(185, 52, 0.22, 'triangle', 0.3, 0);
        this.tone(240, 680, 0.14, 'sawtooth', 0.15, 0.02);
        this.noise(0.24, 0.22, 740, 0.05, 190, 0.9);
        break;
      case 'quest':
        // Bright uplifting harp/chime arpeggio for quest accept/complete.
        this.tone(523.25, 526, 0.26, 'triangle', 0.16, 0);
        this.tone(659.25, 662, 0.28, 'triangle', 0.16, 0.065);
        this.tone(783.99, 788, 0.32, 'sine', 0.17, 0.13);
        this.tone(1046.5, 1051, 0.42, 'sine', 0.18, 0.195);
        this.tone(1318.5, 1323, 0.45, 'triangle', 0.12, 0.26);
        break;
      case 'click':
        this.tone(700, 700, 0.05, 'square', 0.08);
        break;
    }
  }

  playSkillElem(el: string): void {
    switch (el) {
      case 'anemo':
        // Airy sweeping wind chime + whoosh
        this.noise(0.38, 0.26, 520, 0, 2400, 1.6);
        this.tone(784, 1175, 0.22, 'sine', 0.16, 0);
        this.tone(1046, 1568, 0.26, 'triangle', 0.13, 0.06);
        this.tone(1318, 1760, 0.28, 'sine', 0.11, 0.12);
        break;
      case 'geo':
        // Deep resonant earth/crystal slam
        this.tone(145, 42, 0.36, 'triangle', 0.34, 0);
        this.tone(110, 48, 0.28, 'sawtooth', 0.16, 0);
        this.noise(0.26, 0.32, 260, 0, 90, 0.9);
        this.tone(587, 554, 0.24, 'sine', 0.12, 0.05);
        this.tone(880, 830, 0.22, 'triangle', 0.09, 0.08);
        break;
      case 'electro':
        // Sharp crackling high-voltage zap double-pulse
        this.tone(1680, 340, 0.09, 'sawtooth', 0.22, 0);
        this.tone(2400, 680, 0.07, 'square', 0.14, 0.01);
        this.noise(0.08, 0.22, 3800, 0, 1400, 2.2);
        this.tone(2200, 420, 0.11, 'sawtooth', 0.24, 0.1);
        this.tone(3100, 920, 0.09, 'square', 0.13, 0.11);
        this.noise(0.1, 0.24, 4400, 0.1, 1600, 2.5);
        break;
      case 'dendro':
        // Warm harp/chime rising arpeggio + soft rustle
        this.noise(0.34, 0.14, 1400, 0, 2600, 1.2);
        this.tone(392, 396, 0.26, 'triangle', 0.15, 0);
        this.tone(494, 498, 0.26, 'triangle', 0.15, 0.055);
        this.tone(587, 592, 0.28, 'triangle', 0.15, 0.11);
        this.tone(784, 790, 0.32, 'sine', 0.14, 0.165);
        this.tone(988, 992, 0.34, 'sine', 0.11, 0.22);
        break;
      case 'hydro':
        // Rushing filtered water wave + shimmering droplets
        this.noise(0.24, 0.28, 340, 0, 1650, 1.5);
        this.noise(0.26, 0.2, 1550, 0.14, 520, 1.2);
        this.tone(620, 1180, 0.11, 'sine', 0.15, 0.06);
        this.tone(840, 1480, 0.12, 'sine', 0.14, 0.13);
        this.tone(1080, 1760, 0.13, 'sine', 0.12, 0.2);
        break;
      case 'pyro':
        // Punchy fiery whoosh + crackling ignition boom
        this.tone(175, 48, 0.3, 'sawtooth', 0.26, 0);
        this.tone(125, 44, 0.32, 'triangle', 0.28, 0);
        this.noise(0.28, 0.34, 420, 0, 2100, 0.9);
        this.noise(0.14, 0.18, 3200, 0.08, 1100, 2.0);
        this.noise(0.16, 0.15, 2800, 0.18, 900, 1.8);
        break;
      case 'cryo':
        // Crisp crystalline ice chime + frosty shimmer
        this.noise(0.32, 0.16, 2600, 0, 5200, 2.4);
        this.tone(1319, 1319, 0.3, 'sine', 0.16, 0);
        this.tone(1760, 1760, 0.32, 'triangle', 0.12, 0.035);
        this.tone(2093, 2093, 0.34, 'sine', 0.14, 0.075);
        this.tone(2637, 2637, 0.36, 'sine', 0.1, 0.12);
        break;
      default:
        this.play('skill');
        break;
    }
  }
}
