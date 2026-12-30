export type SpatialMode = 'off' | 'crossfeed' | 'surround';
export type StageRoom = 'studio' | 'club' | 'theater' | 'arena';

export interface AudioFxSettings {
  enabled: boolean;
  presetId: string;
  /** 5-band EQ gains in dB: [60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz] */
  eqGains: [number, number, number, number, number];
  /** Sound Mixer */
  subBassDb: number;
  balance: number; // -1 (L) to 1 (R)
  stereoWidth: number; // 0 (mono) to 2 (extra wide), 1 = normal
  /** Loudness & Normalization */
  normalizeEnabled: boolean;
  loudnessDb: number; // 0 to 12 dB makeup boost
  /** Spatial / Virtual Surround (headphone DSP) */
  spatialMode: SpatialMode;
  spatialAmount: number; // 0 to 1
  /** Reverb */
  reverbEnabled: boolean;
  reverbMix: number; // 0 to 1
  reverbDecay: number; // 0.5 to 4.0 seconds
  /** 8D Rotating Audio */
  eightDEnabled: boolean;
  eightDSpeedHz: number; // 0.05 to 0.5 Hz
  eightDDepth: number; // 0 to 1
  /** 3D Stage / Room Sim (HRTF headphone positioning) */
  stageEnabled: boolean;
  stageRoom: StageRoom;
  stageDistance: number; // 0 (front row) to 1 (back row)
  stageAngle: number; // -90 (left) to +90 (right) degrees
}

export interface AudioFxPreset {
  id: string;
  name: string;
  description: string;
  settings: Omit<AudioFxSettings, 'enabled' | 'presetId'>;
}

export const EQ_BANDS = [
  { label: '60 Hz', freq: 60 },
  { label: '230 Hz', freq: 230 },
  { label: '910 Hz', freq: 910 },
  { label: '3.6 kHz', freq: 3600 },
  { label: '14 kHz', freq: 14000 },
] as const;

export const DEFAULT_AUDIO_FX: AudioFxSettings = {
  enabled: false,
  presetId: 'flat',
  eqGains: [0, 0, 0, 0, 0],
  subBassDb: 0,
  balance: 0,
  stereoWidth: 1,
  normalizeEnabled: false,
  loudnessDb: 0,
  spatialMode: 'off',
  spatialAmount: 0.65,
  reverbEnabled: false,
  reverbMix: 0.25,
  reverbDecay: 1.8,
  eightDEnabled: false,
  eightDSpeedHz: 0.14,
  eightDDepth: 0.85,
  stageEnabled: false,
  stageRoom: 'theater',
  stageDistance: 0.35,
  stageAngle: 0,
};

export const STAGE_ROOMS: { id: StageRoom; label: string; decay: number; dampingHz: number; reverbBoost: number }[] = [
  { id: 'studio', label: 'Studio', decay: 0.8, dampingHz: 18000, reverbBoost: 0.12 },
  { id: 'club', label: 'Club', decay: 1.5, dampingHz: 12000, reverbBoost: 0.25 },
  { id: 'theater', label: 'Theater', decay: 2.3, dampingHz: 9500, reverbBoost: 0.34 },
  { id: 'arena', label: 'Arena', decay: 3.4, dampingHz: 7500, reverbBoost: 0.48 },
];

export const AUDIO_FX_PRESETS: AudioFxPreset[] = [
  {
    id: 'flat',
    name: 'Flat',
    description: 'Studio clean, no coloration',
    settings: {
      eqGains: [0, 0, 0, 0, 0],
      subBassDb: 0,
      balance: 0,
      stereoWidth: 1,
      normalizeEnabled: false,
      loudnessDb: 0,
      spatialMode: 'off',
      spatialAmount: 0,
      reverbEnabled: false,
      reverbMix: 0,
      reverbDecay: 1.5,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: false,
      stageRoom: 'theater',
      stageDistance: 0.35,
      stageAngle: 0,
    },
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost',
    description: 'Punchy low end & warm sub',
    settings: {
      eqGains: [6, 3.5, 0, 0.5, 1],
      subBassDb: 5,
      balance: 0,
      stereoWidth: 1.05,
      normalizeEnabled: true,
      loudnessDb: 1.5,
      spatialMode: 'off',
      spatialAmount: 0,
      reverbEnabled: false,
      reverbMix: 0,
      reverbDecay: 1.4,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: false,
      stageRoom: 'club',
      stageDistance: 0.25,
      stageAngle: 0,
    },
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Clarity',
    description: 'Crisp mids & present vocals',
    settings: {
      eqGains: [-1.5, 0.5, 3.5, 3, 1.5],
      subBassDb: 0,
      balance: 0,
      stereoWidth: 1.1,
      normalizeEnabled: true,
      loudnessDb: 1,
      spatialMode: 'crossfeed',
      spatialAmount: 0.35,
      reverbEnabled: true,
      reverbMix: 0.12,
      reverbDecay: 1.1,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: false,
      stageRoom: 'studio',
      stageDistance: 0.2,
      stageAngle: 0,
    },
  },
  {
    id: 'spatial-3d',
    name: 'Spatial 3D',
    description: 'Wide soundstage & gentle room',
    settings: {
      eqGains: [2.5, 0, 1, 2.5, 3.5],
      subBassDb: 2,
      balance: 0,
      stereoWidth: 1.45,
      normalizeEnabled: true,
      loudnessDb: 1.5,
      spatialMode: 'crossfeed',
      spatialAmount: 0.65,
      reverbEnabled: true,
      reverbMix: 0.24,
      reverbDecay: 1.8,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: true,
      stageRoom: 'theater',
      stageDistance: 0.35,
      stageAngle: 0,
    },
  },
  {
    id: 'virtual-surround',
    name: 'Virtual Surround',
    description: 'Headphone surround sim (non-Atmos)',
    settings: {
      eqGains: [3, 0.5, -0.5, 2, 3],
      subBassDb: 3,
      balance: 0,
      stereoWidth: 1.65,
      normalizeEnabled: true,
      loudnessDb: 2,
      spatialMode: 'surround',
      spatialAmount: 0.8,
      reverbEnabled: true,
      reverbMix: 0.3,
      reverbDecay: 2.2,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: true,
      stageRoom: 'theater',
      stageDistance: 0.45,
      stageAngle: 0,
    },
  },
  {
    id: '8d-orbit',
    name: '8D Orbit',
    description: 'Slow rotating headphone pan',
    settings: {
      eqGains: [2, 0, 0.5, 1.5, 2.5],
      subBassDb: 2,
      balance: 0,
      stereoWidth: 1.3,
      normalizeEnabled: true,
      loudnessDb: 1,
      spatialMode: 'off',
      spatialAmount: 0,
      reverbEnabled: true,
      reverbMix: 0.38,
      reverbDecay: 2.6,
      eightDEnabled: true,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.88,
      stageEnabled: false,
      stageRoom: 'arena',
      stageDistance: 0.3,
      stageAngle: 0,
    },
  },
  {
    id: 'concert-hall',
    name: 'Concert Hall',
    description: 'Lush hall reverb & open highs',
    settings: {
      eqGains: [2.5, 1, -0.5, 1.5, 3],
      subBassDb: 1.5,
      balance: 0,
      stereoWidth: 1.35,
      normalizeEnabled: false,
      loudnessDb: 1,
      spatialMode: 'surround',
      spatialAmount: 0.5,
      reverbEnabled: true,
      reverbMix: 0.45,
      reverbDecay: 3.1,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: true,
      stageRoom: 'arena',
      stageDistance: 0.55,
      stageAngle: 0,
    },
  },
  {
    id: 'night-mode',
    name: 'Night Mode',
    description: 'Balanced volume for quiet listening',
    settings: {
      eqGains: [-1, 1, 2.5, 1.5, -1.5],
      subBassDb: 0,
      balance: 0,
      stereoWidth: 0.9,
      normalizeEnabled: true,
      loudnessDb: 3.5,
      spatialMode: 'crossfeed',
      spatialAmount: 0.55,
      reverbEnabled: false,
      reverbMix: 0,
      reverbDecay: 1.2,
      eightDEnabled: false,
      eightDSpeedHz: 0.14,
      eightDDepth: 0.85,
      stageEnabled: false,
      stageRoom: 'studio',
      stageDistance: 0.25,
      stageAngle: 0,
    },
  },
];

const STORAGE_KEY = 'purewave_audio_fx_v1';

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeAudioFx(raw: unknown): AudioFxSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_AUDIO_FX, eqGains: [...DEFAULT_AUDIO_FX.eqGains] as AudioFxSettings['eqGains'] };
  }
  const r = raw as Record<string, unknown>;
  const rawGains = Array.isArray(r.eqGains) ? r.eqGains : DEFAULT_AUDIO_FX.eqGains;
  const eqGains: AudioFxSettings['eqGains'] = [
    clamp(rawGains[0] as number, -12, 12, 0),
    clamp(rawGains[1] as number, -12, 12, 0),
    clamp(rawGains[2] as number, -12, 12, 0),
    clamp(rawGains[3] as number, -12, 12, 0),
    clamp(rawGains[4] as number, -12, 12, 0),
  ];
  const spatialMode: SpatialMode =
    r.spatialMode === 'crossfeed' || r.spatialMode === 'surround' ? r.spatialMode : 'off';
  const stageRoom: StageRoom =
    r.stageRoom === 'studio' || r.stageRoom === 'club' || r.stageRoom === 'theater' || r.stageRoom === 'arena'
      ? r.stageRoom
      : 'theater';

  return {
    enabled: Boolean(r.enabled),
    presetId: typeof r.presetId === 'string' && r.presetId.trim() ? r.presetId : 'custom',
    eqGains,
    subBassDb: clamp(r.subBassDb as number, 0, 12, 0),
    balance: clamp(r.balance as number, -1, 1, 0),
    stereoWidth: clamp(r.stereoWidth as number, 0, 2, 1),
    normalizeEnabled: Boolean(r.normalizeEnabled),
    loudnessDb: clamp(r.loudnessDb as number, 0, 12, 0),
    spatialMode,
    spatialAmount: clamp(r.spatialAmount as number, 0, 1, 0.65),
    reverbEnabled: Boolean(r.reverbEnabled),
    reverbMix: clamp(r.reverbMix as number, 0, 1, 0.25),
    reverbDecay: clamp(r.reverbDecay as number, 0.5, 4.0, 1.8),
    eightDEnabled: Boolean(r.eightDEnabled),
    eightDSpeedHz: clamp(r.eightDSpeedHz as number, 0.05, 0.5, 0.14),
    eightDDepth: clamp(r.eightDDepth as number, 0, 1, 0.85),
    stageEnabled: Boolean(r.stageEnabled),
    stageRoom,
    stageDistance: clamp(r.stageDistance as number, 0, 1, 0.35),
    stageAngle: clamp(r.stageAngle as number, -90, 90, 0),
  };
}

export function loadAudioFx(): AudioFxSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeAudioFx(JSON.parse(raw)) : { ...DEFAULT_AUDIO_FX, eqGains: [0, 0, 0, 0, 0] };
  } catch {
    return { ...DEFAULT_AUDIO_FX, eqGains: [0, 0, 0, 0, 0] };
  }
}

export function saveAudioFx(settings: AudioFxSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** Procedurally creates a smooth stereo reverb impulse response (no external audio files). */
function createImpulseResponse(ctx: AudioContext, decaySec: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * decaySec));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.4);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

/**
 * Web Audio DSP graph attached to the player's <audio> element.
 * Keeps playback completely clean when disabled and supports EQ, Sub Bass,
 * Normalization/Loudness, Spatial/Virtual Surround, Reverb, 8D Auto-Pan, and Balance/Width.
 */
export class AudioFxEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private subBassFilter: BiquadFilterNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private loudnessGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private spatialDry: GainNode | null = null;
  private spatialWet: GainNode | null = null;
  private spatialDelayL: DelayNode | null = null;
  private spatialDelayR: DelayNode | null = null;
  private spatialLowpassL: BiquadFilterNode | null = null;
  private spatialLowpassR: BiquadFilterNode | null = null;
  private widthSideGain: GainNode | null = null;
  private widthMidGain: GainNode | null = null;
  private balancePanner: StereoPannerNode | null = null;
  private eightDPanner: StereoPannerNode | null = null;
  private stageAirFilter: BiquadFilterNode | null = null;
  private stagePanner: PannerNode | null = null;
  private lastDecay = 0;
  private phase = 0;
  private rafId: number | null = null;
  private lastTick = 0;
  private currentSettings: AudioFxSettings = DEFAULT_AUDIO_FX;

  attach(audioEl: HTMLAudioElement): boolean {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(audioEl);

    // Sub bass lowshelf
    const subBassFilter = ctx.createBiquadFilter();
    subBassFilter.type = 'lowshelf';
    subBassFilter.frequency.value = 85;
    subBassFilter.gain.value = 0;

    // 5-band EQ
    const eqFilters = EQ_BANDS.map((band, i) => {
      const f = ctx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = band.freq;
      f.Q.value = 1.1;
      f.gain.value = 0;
      return f;
    });

    // Normalization / Loudness compressor + makeup gain
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 1;
    compressor.attack.value = 0.015;
    compressor.release.value = 0.22;

    const loudnessGain = ctx.createGain();
    loudnessGain.gain.value = 1;

    // Mid/Side stereo width matrix
    const msSplit = ctx.createChannelSplitter(2);
    const msMerge = ctx.createChannelMerger(2);
    const midSum = ctx.createGain();
    midSum.gain.value = 0.5;
    const midInvR = ctx.createGain();
    midInvR.gain.value = -0.5;
    const sidePosL = ctx.createGain();
    sidePosL.gain.value = 0.5;
    const sideSum = ctx.createGain();
    const widthMidGain = ctx.createGain();
    widthMidGain.gain.value = 1;
    const widthSideGain = ctx.createGain();
    widthSideGain.gain.value = 1;
    const sideNeg = ctx.createGain();
    sideNeg.gain.value = -1;

    // Spatial / Crossfeed / Virtual Surround stage
    const spatialOut = ctx.createGain();
    const spatialDry = ctx.createGain();
    spatialDry.gain.value = 1;
    const spatialWet = ctx.createGain();
    spatialWet.gain.value = 0;
    const spSplit = ctx.createChannelSplitter(2);
    const spMerge = ctx.createChannelMerger(2);
    const spatialDelayL = ctx.createDelay(0.05);
    const spatialDelayR = ctx.createDelay(0.05);
    spatialDelayL.delayTime.value = 0.0005;
    spatialDelayR.delayTime.value = 0.0005;
    const spatialLowpassL = ctx.createBiquadFilter();
    const spatialLowpassR = ctx.createBiquadFilter();
    spatialLowpassL.type = 'lowpass';
    spatialLowpassR.type = 'lowpass';
    spatialLowpassL.frequency.value = 750;
    spatialLowpassR.frequency.value = 750;

    // Reverb send (parallel)
    const dryGain = ctx.createGain();
    dryGain.gain.value = 1;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0;
    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseResponse(ctx, DEFAULT_AUDIO_FX.reverbDecay);
    this.lastDecay = DEFAULT_AUDIO_FX.reverbDecay;

    // Balance & 8D Panners + 3D Stage HRTF Panner
    const stageAirFilter = ctx.createBiquadFilter();
    stageAirFilter.type = 'lowpass';
    stageAirFilter.frequency.value = 20000;
    stageAirFilter.Q.value = 0.7;

    const stagePanner = ctx.createPanner();
    stagePanner.panningModel = 'HRTF';
    stagePanner.distanceModel = 'inverse';
    stagePanner.refDistance = 1;
    stagePanner.maxDistance = 12;
    stagePanner.rolloffFactor = 0.55;
    stagePanner.positionX.value = 0;
    stagePanner.positionY.value = 0;
    stagePanner.positionZ.value = -1;

    const balancePanner = ctx.createStereoPanner();
    const eightDPanner = ctx.createStereoPanner();

    // Chain: source -> subBass -> eq[0..4] -> compressor -> loudnessGain -> ms matrix
    let node: AudioNode = source;
    node.connect(subBassFilter);
    node = subBassFilter;
    for (const f of eqFilters) {
      node.connect(f);
      node = f;
    }
    node.connect(compressor);
    compressor.connect(loudnessGain);

    // M/S encode
    loudnessGain.connect(msSplit);
    msSplit.connect(midSum, 0);
    msSplit.connect(midSum, 1);
    msSplit.connect(sidePosL, 0);
    msSplit.connect(midInvR, 1);
    sidePosL.connect(sideSum);
    midInvR.connect(sideSum);

    midSum.connect(widthMidGain);
    sideSum.connect(widthSideGain);
    widthSideGain.connect(sideNeg);

    // M/S decode -> L = M + S, R = M - S
    widthMidGain.connect(msMerge, 0, 0);
    widthSideGain.connect(msMerge, 0, 0);
    widthMidGain.connect(msMerge, 0, 1);
    sideNeg.connect(msMerge, 0, 1);

    // Spatial stage
    msMerge.connect(spatialDry);
    spatialDry.connect(spatialOut);

    msMerge.connect(spSplit);
    spSplit.connect(spatialLowpassL, 0);
    spSplit.connect(spatialLowpassR, 1);
    spatialLowpassL.connect(spatialDelayL);
    spatialLowpassR.connect(spatialDelayR);
    // Cross-feed L->R and R->L for headphone spatial / virtual surround impression
    spatialDelayL.connect(spMerge, 0, 1);
    spatialDelayR.connect(spMerge, 0, 0);
    spMerge.connect(spatialWet);
    spatialWet.connect(spatialOut);

    // Reverb parallel bus
    spatialOut.connect(dryGain);
    spatialOut.connect(convolver);
    convolver.connect(wetGain);

    dryGain.connect(stageAirFilter);
    wetGain.connect(stageAirFilter);
    stageAirFilter.connect(stagePanner);
    stagePanner.connect(balancePanner);
    balancePanner.connect(eightDPanner);
    eightDPanner.connect(ctx.destination);

    this.ctx = ctx;
    this.source = source;
    this.subBassFilter = subBassFilter;
    this.eqFilters = eqFilters;
    this.compressor = compressor;
    this.loudnessGain = loudnessGain;
    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.convolver = convolver;
    this.spatialDry = spatialDry;
    this.spatialWet = spatialWet;
    this.spatialDelayL = spatialDelayL;
    this.spatialDelayR = spatialDelayR;
    this.spatialLowpassL = spatialLowpassL;
    this.spatialLowpassR = spatialLowpassR;
    this.widthMidGain = widthMidGain;
    this.widthSideGain = widthSideGain;
    this.stageAirFilter = stageAirFilter;
    this.stagePanner = stagePanner;
    this.balancePanner = balancePanner;
    this.eightDPanner = eightDPanner;

    this.apply(this.currentSettings);
    this.startLoop();
    return true;
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  apply(settings: AudioFxSettings): void {
    this.currentSettings = settings;
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const on = settings.enabled;

    this.subBassFilter?.gain.setTargetAtTime(on ? settings.subBassDb : 0, now, 0.04);

    this.eqFilters.forEach((filter, idx) => {
      const target = on ? settings.eqGains[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(target, now, 0.04);
    });

    if (this.compressor && this.loudnessGain) {
      if (on && settings.normalizeEnabled) {
        this.compressor.threshold.setTargetAtTime(-20, now, 0.04);
        this.compressor.ratio.setTargetAtTime(4.5, now, 0.04);
      } else {
        this.compressor.threshold.setTargetAtTime(0, now, 0.04);
        this.compressor.ratio.setTargetAtTime(1, now, 0.04);
      }
      const boost = on ? dbToGain(settings.loudnessDb) : 1;
      // Keep gain gentle to avoid clipping
      this.loudnessGain.gain.setTargetAtTime(Math.min(2.2, boost), now, 0.05);
    }

    if (this.widthMidGain && this.widthSideGain) {
      const width = on ? settings.stereoWidth : 1;
      this.widthMidGain.gain.setTargetAtTime(1, now, 0.04);
      this.widthSideGain.gain.setTargetAtTime(width, now, 0.04);
    }

    if (this.spatialDry && this.spatialWet && this.spatialDelayL && this.spatialDelayR && this.spatialLowpassL && this.spatialLowpassR) {
      if (!on || settings.spatialMode === 'off' || settings.spatialAmount <= 0) {
        this.spatialDry.gain.setTargetAtTime(1, now, 0.04);
        this.spatialWet.gain.setTargetAtTime(0, now, 0.04);
      } else {
        const amt = settings.spatialAmount;
        if (settings.spatialMode === 'crossfeed') {
          this.spatialDelayL.delayTime.setTargetAtTime(0.0004, now, 0.04);
          this.spatialDelayR.delayTime.setTargetAtTime(0.0004, now, 0.04);
          this.spatialLowpassL.frequency.setTargetAtTime(750, now, 0.04);
          this.spatialLowpassR.frequency.setTargetAtTime(750, now, 0.04);
          this.spatialDry.gain.setTargetAtTime(1 - amt * 0.22, now, 0.04);
          this.spatialWet.gain.setTargetAtTime(amt * 0.35, now, 0.04);
        } else {
          // Virtual surround simulation (subtle Haas delay + wider reflections)
          this.spatialDelayL.delayTime.setTargetAtTime(0.011, now, 0.04);
          this.spatialDelayR.delayTime.setTargetAtTime(0.016, now, 0.04);
          this.spatialLowpassL.frequency.setTargetAtTime(2800, now, 0.04);
          this.spatialLowpassR.frequency.setTargetAtTime(2800, now, 0.04);
          this.spatialDry.gain.setTargetAtTime(1 - amt * 0.28, now, 0.04);
          this.spatialWet.gain.setTargetAtTime(amt * 0.42, now, 0.04);
        }
      }
    }

    const stageRoomSpec = STAGE_ROOMS.find((rm) => rm.id === settings.stageRoom) ?? STAGE_ROOMS[2];
    const desiredDecay = on && settings.stageEnabled && !settings.reverbEnabled
      ? stageRoomSpec.decay
      : settings.reverbDecay;

    if (this.convolver && Math.abs(desiredDecay - this.lastDecay) > 0.15) {
      this.convolver.buffer = createImpulseResponse(this.ctx, desiredDecay);
      this.lastDecay = desiredDecay;
    }

    if (this.dryGain && this.wetGain) {
      const baseMix = on && settings.reverbEnabled ? settings.reverbMix : 0;
      const stageMix = on && settings.stageEnabled
        ? stageRoomSpec.reverbBoost * (0.45 + settings.stageDistance * 0.55)
        : 0;
      const mix = Math.min(0.85, Math.max(baseMix, stageMix));
      this.dryGain.gain.setTargetAtTime(1 - mix * 0.35, now, 0.05);
      this.wetGain.gain.setTargetAtTime(mix * 0.65, now, 0.05);
    }

    if (this.stageAirFilter && this.stagePanner) {
      if (on && settings.stageEnabled) {
        const rad = (settings.stageAngle * Math.PI) / 180;
        const radius = 0.8 + settings.stageDistance * 3.0;
        this.stagePanner.positionX.setTargetAtTime(Math.sin(rad) * radius, now, 0.05);
        this.stagePanner.positionY.setTargetAtTime(0, now, 0.05);
        this.stagePanner.positionZ.setTargetAtTime(-Math.cos(rad) * radius, now, 0.05);
        const cutoff = stageRoomSpec.dampingHz - settings.stageDistance * 4200;
        this.stageAirFilter.frequency.setTargetAtTime(Math.max(3800, cutoff), now, 0.05);
      } else {
        this.stagePanner.positionX.setTargetAtTime(0, now, 0.05);
        this.stagePanner.positionY.setTargetAtTime(0, now, 0.05);
        this.stagePanner.positionZ.setTargetAtTime(-1, now, 0.05);
        this.stageAirFilter.frequency.setTargetAtTime(20000, now, 0.05);
      }
    }

    this.balancePanner?.pan.setTargetAtTime(on ? settings.balance : 0, now, 0.03);

    if (!on || !settings.eightDEnabled) {
      this.eightDPanner?.pan.setTargetAtTime(0, now, 0.08);
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTick = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastTick) / 1000);
      this.lastTick = now;
      if (this.ctx && this.eightDPanner && this.currentSettings.enabled && this.currentSettings.eightDEnabled) {
        this.phase = (this.phase + Math.PI * 2 * this.currentSettings.eightDSpeedHz * dt) % (Math.PI * 2);
        const pan = Math.sin(this.phase) * this.currentSettings.eightDDepth;
        this.eightDPanner.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.02);
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
