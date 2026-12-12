// Procedural sound for Lanterndeep: no audio files, just small oscillator
// voices shaped per event. The context starts on the first user gesture, as
// browsers require; M mutes. A low drone under everything sells the deep.

let context = null;
let master = null;
let muted = false;
let droneStarted = false;

/** Create/resume the audio context; call from any click or key press. */
export function wakeAudio() {
  if (!context) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    context = new AudioCtor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume();
  if (!droneStarted) {
    droneStarted = true;
    startDrone();
  }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() { return muted; }

/** Two detuned sines through a slow filter: cave air, barely there. */
function startDrone() {
  const gain = context.createGain();
  gain.gain.value = 0.035;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220;
  for (const frequency of [55, 82.4]) {
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.connect(filter);
    osc.start();
  }
  const lfo = context.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = context.createGain();
  lfoGain.gain.value = 70;
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);
  lfo.start();
  filter.connect(gain);
  gain.connect(master);
}

/** One shaped tone: frequency glide, attack, decay. */
function tone({ from, to = from, type = 'sine', seconds = 0.18, gain = 0.16, delay = 0 }) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const osc = context.createOscillator();
  const envelope = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(gain, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(envelope);
  envelope.connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

/** Short filtered noise burst, for footsteps and warden touches. */
function noise({ seconds = 0.12, gain = 0.1, delay = 0, frequency = 900 }) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const frames = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  const envelope = context.createGain();
  envelope.gain.value = gain;
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(master);
  source.start(start);
}

/** Play the sound for a world EVENT bitmask (see world.js). */
export function playEvents(events, EVENT) {
  if (!context || muted || events === 0) return;
  if (events & EVENT.step) noise({ seconds: 0.05, gain: 0.025, frequency: 620 });
  if (events & EVENT.gem) {
    tone({ from: 1320, to: 1980, type: 'sine', seconds: 0.16, gain: 0.12 });
    tone({ from: 2640, seconds: 0.1, gain: 0.05, delay: 0.04 });
  }
  if (events & EVENT.flask) {
    tone({ from: 520, to: 880, type: 'triangle', seconds: 0.22, gain: 0.14 });
    noise({ seconds: 0.14, gain: 0.05, frequency: 1800 });
  }
  if (events & EVENT.key) {
    [880, 1174, 1568].forEach((frequency, i) => {
      tone({ from: frequency, type: 'triangle', seconds: 0.24, gain: 0.15, delay: i * 0.09 });
    });
  }
  if (events & EVENT.unlock) tone({ from: 196, to: 147, type: 'square', seconds: 0.16, gain: 0.06 });
  if (events & EVENT.combo) {
    tone({ from: 1568, to: 2093, type: 'sine', seconds: 0.14, gain: 0.09 });
    tone({ from: 3136, seconds: 0.1, gain: 0.04, delay: 0.05 });
  }
  if (events & EVENT.trap) {
    // A metallic clank and a hiss of burned oil.
    tone({ from: 2400, to: 900, type: 'square', seconds: 0.09, gain: 0.05 });
    noise({ seconds: 0.22, gain: 0.12, frequency: 2600 });
    tone({ from: 330, to: 165, type: 'sawtooth', seconds: 0.2, gain: 0.1, delay: 0.03 });
  }
  if (events & EVENT.portal) {
    // A rising shimmer that folds back down: through the ring.
    tone({ from: 440, to: 1760, type: 'sine', seconds: 0.34, gain: 0.12 });
    tone({ from: 1760, to: 660, type: 'sine', seconds: 0.3, gain: 0.1, delay: 0.2 });
    noise({ seconds: 0.4, gain: 0.04, frequency: 3200 });
  }
  if (events & EVENT.hurt) {
    tone({ from: 220, to: 82, type: 'sawtooth', seconds: 0.32, gain: 0.16 });
    noise({ seconds: 0.2, gain: 0.14, frequency: 420 });
  }
  if (events & EVENT.clear) {
    [523, 659, 784, 1046].forEach((frequency, i) => {
      tone({ from: frequency, type: 'triangle', seconds: 0.42, gain: 0.16, delay: i * 0.13 });
    });
    tone({ from: 1318, seconds: 0.7, gain: 0.1, delay: 0.55 });
  }
  if (events & EVENT.dark) {
    tone({ from: 392, to: 65, type: 'sine', seconds: 1.3, gain: 0.18 });
    noise({ seconds: 0.5, gain: 0.06, frequency: 300 });
  }
}

/** UI click / confirm blip. */
export function playConfirm() {
  tone({ from: 740, to: 990, type: 'triangle', seconds: 0.12, gain: 0.1 });
}
