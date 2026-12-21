import assert from 'node:assert/strict';

const storage = new Map();
let oscillatorsStarted = 0;

class FakeAudioNode {
  gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  frequency = { setValueAtTime() {} };
  onended = null;
  connect() {}
  disconnect() {}
  start() { oscillatorsStarted += 1; }
  stop() {}
}

class FakeAudioContext {
  currentTime = 3;
  state = 'suspended';
  destination = {};
  createGain() { return new FakeAudioNode(); }
  createOscillator() { return new FakeAudioNode(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}

globalThis.window = {
  AudioContext: FakeAudioContext,
  localStorage: {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { storage.set(key, value); },
  },
};

const { getGameSoundEnabled, playGameSfx, setGameSoundEnabled } = await import('../src/audio/game-sfx.ts');
assert.equal(getGameSoundEnabled(), true, 'sound should be enabled by default');
playGameSfx('incoming');
assert.equal(oscillatorsStarted, 2, 'incoming cue should schedule two short notes');
setGameSoundEnabled(false);
assert.equal(getGameSoundEnabled(), false, 'mute preference should persist');
playGameSfx('victory');
assert.equal(oscillatorsStarted, 2, 'muted cues should not create or schedule audio');
setGameSoundEnabled(true);
playGameSfx('victory');
assert.equal(oscillatorsStarted, 5, 'victory cue should schedule three short notes after unmuting');
playGameSfx('scan');
assert.equal(oscillatorsStarted, 7, 'scan cue should schedule two quiet pulses');
playGameSfx('correct');
assert.equal(oscillatorsStarted, 9, 'correct diagnosis cue should schedule two notes');
playGameSfx('repair');
assert.equal(oscillatorsStarted, 12, 'successful repair cue should schedule three rising notes');

delete globalThis.window;
assert.doesNotThrow(() => playGameSfx('impact'), 'audio should degrade safely when Web Audio is unavailable');
console.log('PASS: synthesized cues, mute persistence, unlock and unsupported-browser fallback');
