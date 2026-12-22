export type GameSfxCue = 'incoming' | 'blocked' | 'impact' | 'victory' | 'defeat' | 'ui' | 'scan' | 'correct' | 'repair';

const STORAGE_KEY = 'pc-world.sound-enabled.v1';
const VOLUME_STORAGE_KEY = 'pc-world.sound-volume.v1';
const MASTER_VOLUME = 0.12;
const DEFAULT_VOLUME = 100;
let soundEnabledSession: boolean | null = null;
let soundVolumeSession: number | null = null;

type AudioContextWithMaster = AudioContext & { pcWorldMaster?: GainNode; pcWorldNoise?: AudioBuffer };

const cueTransient: Record<GameSfxCue, { filter: BiquadFilterType; frequency: number; duration: number; gain: number }> = {
  incoming: { filter: 'bandpass', frequency: 720, duration: 0.045, gain: 0.16 },
  blocked: { filter: 'bandpass', frequency: 1180, duration: 0.032, gain: 0.13 },
  impact: { filter: 'lowpass', frequency: 260, duration: 0.075, gain: 0.28 },
  victory: { filter: 'bandpass', frequency: 980, duration: 0.055, gain: 0.11 },
  defeat: { filter: 'lowpass', frequency: 340, duration: 0.085, gain: 0.18 },
  ui: { filter: 'bandpass', frequency: 840, duration: 0.025, gain: 0.08 },
  scan: { filter: 'bandpass', frequency: 1320, duration: 0.055, gain: 0.13 },
  correct: { filter: 'bandpass', frequency: 1050, duration: 0.038, gain: 0.11 },
  repair: { filter: 'bandpass', frequency: 620, duration: 0.07, gain: 0.18 },
};
const cueCooldown: Record<GameSfxCue, number> = {
  incoming: 140, blocked: 90, impact: 180, victory: 260, defeat: 260, ui: 65, scan: 100, correct: 110, repair: 130,
};
const lastCueAt = new Map<GameSfxCue, number>();

const cueNotes: Record<GameSfxCue, { frequency: number; duration: number; type?: OscillatorType; delay?: number }[]> = {
  incoming: [
    { frequency: 660, duration: 0.11, type: 'triangle' },
    { frequency: 440, duration: 0.16, type: 'triangle', delay: 0.12 },
  ],
  blocked: [
    { frequency: 740, duration: 0.08, type: 'sine' },
    { frequency: 990, duration: 0.12, type: 'sine', delay: 0.08 },
  ],
  impact: [{ frequency: 110, duration: 0.19, type: 'triangle' }],
  victory: [
    { frequency: 523, duration: 0.12, type: 'triangle' },
    { frequency: 659, duration: 0.12, type: 'triangle', delay: 0.11 },
    { frequency: 784, duration: 0.2, type: 'triangle', delay: 0.22 },
  ],
  defeat: [
    { frequency: 392, duration: 0.14, type: 'triangle' },
    { frequency: 294, duration: 0.14, type: 'triangle', delay: 0.13 },
    { frequency: 196, duration: 0.22, type: 'triangle', delay: 0.26 },
  ],
  ui: [{ frequency: 620, duration: 0.055, type: 'sine' }],
  scan: [
    { frequency: 620, duration: 0.045, type: 'sine' },
    { frequency: 930, duration: 0.065, type: 'sine', delay: 0.05 },
  ],
  correct: [
    { frequency: 523, duration: 0.08, type: 'triangle' },
    { frequency: 784, duration: 0.12, type: 'triangle', delay: 0.07 },
  ],
  repair: [
    { frequency: 392, duration: 0.1, type: 'triangle' },
    { frequency: 587, duration: 0.11, type: 'triangle', delay: 0.09 },
    { frequency: 784, duration: 0.15, type: 'triangle', delay: 0.18 },
  ],
};

export function getGameSoundEnabled(): boolean {
  if (soundEnabledSession !== null) return soundEnabledSession;
  try {
    soundEnabledSession = typeof window === 'undefined' || window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    soundEnabledSession = true;
  }
  return soundEnabledSession;
}

export function setGameSoundEnabled(enabled: boolean): void {
  soundEnabledSession = enabled;
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Sound remains usable for the current session when browser storage is blocked.
  }
}

export function getGameSoundVolume(): number {
  if (soundVolumeSession !== null) return soundVolumeSession;
  try {
    if (typeof window === 'undefined') soundVolumeSession = DEFAULT_VOLUME;
    else {
      const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
      const value = stored === null ? DEFAULT_VOLUME : Number(stored);
      soundVolumeSession = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : DEFAULT_VOLUME;
    }
  } catch {
    soundVolumeSession = DEFAULT_VOLUME;
  }
  return soundVolumeSession;
}

export function setGameSoundVolume(value: number): void {
  const volume = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : DEFAULT_VOLUME;
  soundVolumeSession = volume;
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
  } catch {
    // Keep the in-memory master gain responsive if storage is unavailable.
  }
  const context = typeof window === 'undefined'
    ? undefined
    : (window as Window & { __pcWorldAudioContext?: AudioContextWithMaster }).__pcWorldAudioContext;
  context?.pcWorldMaster?.gain.setTargetAtTime(MASTER_VOLUME * volume / 100, context.currentTime, 0.025);
}

function getAudioContext(): AudioContextWithMaster | null {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return null;
  const context = (window as Window & { __pcWorldAudioContext?: AudioContextWithMaster }).__pcWorldAudioContext;
  if (context) return context;
  try {
    const created = new window.AudioContext() as AudioContextWithMaster;
    const master = created.createGain();
    master.gain.value = MASTER_VOLUME * getGameSoundVolume() / 100;
    master.connect(created.destination);
    created.pcWorldMaster = master;
    (window as Window & { __pcWorldAudioContext?: AudioContextWithMaster }).__pcWorldAudioContext = created;
    return created;
  } catch {
    return null;
  }
}

export function playGameSfx(cue: GameSfxCue): void {
  if (!getGameSoundEnabled()) return;
  const context = getAudioContext();
  const master = context?.pcWorldMaster;
  if (!context || !master || context.state === 'closed') return;
  if (context.state === 'suspended') void context.resume().catch(() => undefined);

  const now = context.currentTime;
  const previous = lastCueAt.get(cue);
  if (previous !== undefined && (now - previous) * 1000 < cueCooldown[cue]) return;
  lastCueAt.set(cue, now);
  for (const note of cueNotes[cue]) {
    const start = now + (note.delay ?? 0);
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = note.type ?? 'triangle';
    oscillator.frequency.setValueAtTime(note.frequency, start);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(0.72, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + note.duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(start);
    oscillator.stop(start + note.duration + 0.01);
  }

  // A restrained filtered-noise transient adds a tactile click/air sound to
  // the existing notes. The short buffer is cached on the shared context.
  const transient = cueTransient[cue];
  if (!context.pcWorldNoise) {
    const frames = Math.ceil(context.sampleRate * 0.1);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    context.pcWorldNoise = buffer;
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = context.pcWorldNoise;
  filter.type = transient.filter;
  filter.frequency.setValueAtTime(transient.frequency, now);
  filter.Q.setValueAtTime(0.7, now);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(transient.gain, now + 0.006);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + transient.duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(master);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    envelope.disconnect();
  };
  source.start(now);
  source.stop(now + transient.duration + 0.01);
}
