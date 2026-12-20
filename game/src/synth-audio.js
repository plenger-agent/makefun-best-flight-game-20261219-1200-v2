// synth-audio.js — every sound in Golden Hour Post is synthesised with WebAudio.
// Engine putter that tracks throttle, wind that tracks airspeed, ring chimes,
// the stall buzzer, radio blips, thunder, parcel thumps and the debrief stamp.
// Nothing loads, nothing streams; audio starts on the first user gesture, as
// browsers require, and a mute toggle lives on the M key.

import { clamp, lerp } from './math-and-rng.js';

export class SynthAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.windSource = null;
    this.windGain = null;
    this.windFilter = null;
    this.stallOsc = null;
    this.stallGain = null;
  }
  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return false;
      this.ctx = new AudioCtor();
    } catch (err) {
      return false;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.55 : 0;
    this.master.connect(ctx.destination);
    this.buildEngineVoice();
    this.buildWindVoice();
    this.buildStallBuzzer();
    return true;
  }
  buildEngineVoice() {
    const ctx = this.ctx;
    // Two detuned saws through a lowpass: a small radial engine, roughly.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 31;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.6;
    this.engineOsc.connect(this.engineFilter);
    sub.connect(subGain);
    subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
  }
  buildWindVoice() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04; // pinkish
      data[i] = last * 3.2;
    }
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.windSource.start();
  }
  buildStallBuzzer() {
    const ctx = this.ctx;
    this.stallOsc = ctx.createOscillator();
    this.stallOsc.type = 'square';
    this.stallOsc.frequency.value = 880;
    this.stallGain = ctx.createGain();
    this.stallGain.gain.value = 0;
    this.stallOsc.connect(this.stallGain);
    this.stallGain.connect(this.master);
    this.stallOsc.start();
  }
  // Called every frame while flying; all parameters are smoothed by the audio
  // graph itself, so this stays cheap.
  updateFlightVoices(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const throttle = flying ? plane.throttle : 0;
    const rpm = 52 + throttle * 118 + plane.speed * 0.22;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.11 : 0, t, 0.12);
    const windLevel = flying ? clamp((plane.speed - 18) / 240, 0, 0.34) : 0;
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.18);
    this.windFilter.frequency.setTargetAtTime(480 + plane.speed * 11, t, 0.2);
    const buzzer = flying && (plane.stallWarning || plane.stalled) ? 0.028 : 0;
    this.stallGain.gain.setTargetAtTime(buzzer, t, 0.03);
  }
  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) {
      this.master.gain.setTargetAtTime(enabled ? 0.55 : 0, this.ctx.currentTime, 0.05);
    }
  }
  tone(frequency, seconds, options = {}) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = options.type || 'sine';
    const start = ctx.currentTime + (options.delay || 0);
    osc.frequency.setValueAtTime(frequency, start);
    if (options.glideTo) osc.frequency.exponentialRampToValueAtTime(options.glideTo, start + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(options.volume ?? 0.16, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }
  noiseBurst(seconds, options = {}) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType || 'lowpass';
    filter.frequency.value = options.frequency || 900;
    const gain = ctx.createGain();
    gain.gain.value = options.volume ?? 0.2;
    source.connect(filter); filter.connect(gain); gain.connect(this.master);
    source.start(ctx.currentTime + (options.delay || 0));
  }
  // Named one-shots the game calls.
  ringChime(combo = 0) {
    const base = 880 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.5, { type: 'sine', volume: 0.2 });
    this.tone(base * 1.5, 0.65, { type: 'sine', volume: 0.13, delay: 0.05 });
    this.tone(base * 2, 0.8, { type: 'triangle', volume: 0.08, delay: 0.1 });
  }
  radioBlip() {
    this.tone(1240, 0.09, { type: 'square', volume: 0.045 });
    this.tone(1660, 0.12, { type: 'square', volume: 0.04, delay: 0.11 });
  }
  objectiveComplete() {
    this.radioBlip();
    this.tone(659, 0.22, { type: 'triangle', volume: 0.14, delay: 0.16 });
    this.tone(988, 0.34, { type: 'triangle', volume: 0.14, delay: 0.3 });
  }
  parcelRelease() {
    this.noiseBurst(0.28, { frequency: 1600, volume: 0.12, filterType: 'bandpass' });
    this.tone(392, 0.3, { type: 'sine', glideTo: 196, volume: 0.08 });
  }
  parcelLanded(accuracy) {
    this.noiseBurst(0.16, { frequency: 420, volume: 0.22 });
    if (accuracy > 0.7) {
      this.tone(784, 0.3, { type: 'triangle', volume: 0.15, delay: 0.06 });
      this.tone(1175, 0.45, { type: 'triangle', volume: 0.13, delay: 0.18 });
    }
  }
  touchdownThump(sink) {
    this.noiseBurst(0.22, { frequency: 300, volume: clamp(0.1 + sink * 0.05, 0.1, 0.4) });
    this.tone(72, 0.3, { type: 'sine', glideTo: 44, volume: 0.22 });
  }
  scrapeCrash() {
    this.noiseBurst(0.5, { frequency: 2400, volume: 0.3, filterType: 'highpass' });
    this.tone(98, 0.55, { type: 'sawtooth', glideTo: 40, volume: 0.16 });
  }
  thunder() {
    this.noiseBurst(1.7, { frequency: 160, volume: 0.42 });
    this.noiseBurst(0.9, { frequency: 700, volume: 0.14, delay: 0.08 });
  }
  cameraShutter() {
    this.noiseBurst(0.05, { frequency: 3800, volume: 0.16, filterType: 'highpass' });
    this.noiseBurst(0.05, { frequency: 3000, volume: 0.12, filterType: 'highpass', delay: 0.09 });
  }
  stampThud() {
    this.noiseBurst(0.14, { frequency: 520, volume: 0.3 });
    this.tone(140, 0.24, { type: 'sine', glideTo: 70, volume: 0.2 });
  }
  refitClank() {
    this.tone(523, 0.16, { type: 'square', volume: 0.06 });
    this.tone(784, 0.2, { type: 'square', volume: 0.06, delay: 0.1 });
    this.noiseBurst(0.1, { frequency: 2200, volume: 0.1, filterType: 'bandpass', delay: 0.05 });
  }
  uiClick() { this.tone(740, 0.07, { type: 'triangle', volume: 0.07 }); }
  fanfare(grade) {
    const notes = grade === 'S' ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((note, i) => {
      this.tone(note, 0.5, { type: 'triangle', volume: 0.15, delay: i * 0.13 });
    });
  }
  // A gentle generative music-box loop for menus: pentatonic plucks over a slow
  // pad, scheduled by the main loop calling maybePlayMenuNote.
  maybePlayMenuNote(time, lastNoteRef) {
    if (!this.ctx || !this.enabled) return;
    if (time - lastNoteRef.value < 1.35) return;
    lastNoteRef.value = time;
    const scale = [262, 294, 330, 392, 440, 523, 587];
    const step = Math.floor(time / 1.35);
    const note = scale[(step * 3 + Math.floor(step / 4)) % scale.length];
    this.tone(note, 1.6, { type: 'sine', volume: 0.05 });
    this.tone(note * 2, 1.1, { type: 'sine', volume: 0.018, delay: 0.02 });
    if (step % 4 === 0) this.tone(131, 3.4, { type: 'triangle', volume: 0.035 });
  }
}
export { lerp };
