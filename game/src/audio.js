// All sound is synthesized live with WebAudio: no audio files, nothing fetched.
// An engine hum that follows the throttle, a soft ambient pad, and short blips
// for scanning, discovery, damage and docking. Nothing here plays until the
// player first presses a key or clicks, so browsers allow the AudioContext.

function makeNoiseBuffer(context, seconds) {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let noiseBuffer = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = 0.55;
      master.connect(context.destination);
      noiseBuffer = makeNoiseBuffer(context, 1.5);

      // Engine: two detuned saws through a lowpass, gain follows the throttle.
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 52;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 55;
      engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineFilter.Q.value = 2;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();

      // Ambient pad: two slow sines a fifth apart, breathing on a long LFO.
      const padOscA = context.createOscillator();
      padOscA.type = 'sine';
      padOscA.frequency.value = 110;
      const padOscB = context.createOscillator();
      padOscB.type = 'sine';
      padOscB.frequency.value = 164.81;
      const padOscC = context.createOscillator();
      padOscC.type = 'triangle';
      padOscC.frequency.value = 220.5;
      const padGain = context.createGain();
      padGain.gain.value = 0.045;
      const lfo = context.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoGain = context.createGain();
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(padGain.gain);
      padOscA.connect(padGain);
      padOscB.connect(padGain);
      padOscC.connect(padGain);
      padGain.connect(master);
      padOscA.start();
      padOscB.start();
      padOscC.start();
      lfo.start();
      started = true;
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  /** Call from any user gesture: unlocks the context. Returns whether sound is on. */
  function unlock() {
    if (!ensure()) return false;
    if (context.state === 'suspended') context.resume();
    return !muted;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!started || muted || !context) return;
    const t0 = context.currentTime;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, type = 'bandpass') {
    if (!started || muted || !context) return;
    const t0 = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t0);
    source.stop(t0 + dur + 0.05);
  }

  function arpeggio(notes, gap, dur, type, vol) {
    notes.forEach((n, i) => setTimeout(() => tone(n, dur, type, vol), i * gap));
  }

  return {
    unlock,
    /** 0..1 throttle: sets the engine hum's loudness and pitch. */
    setThrust(level) {
      if (!started || !context) return;
      const target = muted ? 0 : level * 0.085;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      const freq = 52 + level * 46;
      engineOsc.frequency.setTargetAtTime(freq, context.currentTime, 0.1);
      engineOsc2.frequency.setTargetAtTime(freq * 1.06, context.currentTime, 0.1);
      engineFilter.frequency.setTargetAtTime(300 + level * 900, context.currentTime, 0.1);
    },
    click() {
      tone(660, 0.07, 'square', 0.08);
    },
    scanTick() {
      tone(880, 0.12, 'sine', 0.10, 1320);
    },
    discovered() {
      // A rising arpeggio: the discovery landing.
      arpeggio([523.25, 659.25, 783.99, 1046.5], 90, 0.3, 'sine', 0.15);
    },
    alarm() {
      tone(440, 0.18, 'square', 0.07, 330);
      setTimeout(() => tone(440, 0.18, 'square', 0.07, 330), 220);
    },
    thud() {
      noise(0.25, 0.30, 220, 'lowpass');
      tone(90, 0.22, 'sine', 0.22, 45);
    },
    dock() {
      tone(392, 0.15, 'sine', 0.12);
      setTimeout(() => tone(523.25, 0.25, 'sine', 0.12), 120);
    },
    fanfare() {
      arpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], 130, 0.5, 'triangle', 0.15);
    },
    toggleMute() {
      muted = !muted;
      if (master && context) master.gain.setTargetAtTime(muted ? 0 : 0.55, context.currentTime, 0.05);
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
