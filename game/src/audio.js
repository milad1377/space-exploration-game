// Kestrel Reach — sound.
// Everything is synthesized live with WebAudio: no audio files, no network.
// An engine hum follows the throttle, and short blips mark scans,
// discoveries, warnings and the mission's end.

export function createAudio() {
  let ctx = null;
  let master = null;
  let humOsc = null;
  let humGain = null;
  let padOscA = null;
  let padOscB = null;
  let padGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);

      // Engine hum: a low sawtooth through a low-pass, gain follows thrust.
      humOsc = ctx.createOscillator();
      humOsc.type = 'sawtooth';
      humOsc.frequency.value = 52;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 220;
      humGain = ctx.createGain();
      humGain.gain.value = 0.0;
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);
      humOsc.start();

      // Ambient pad: two slow detuned sines, very quiet, always on.
      padOscA = ctx.createOscillator();
      padOscA.type = 'sine';
      padOscA.frequency.value = 110;
      padOscB = ctx.createOscillator();
      padOscB.type = 'sine';
      padOscB.frequency.value = 164.8;
      padGain = ctx.createGain();
      padGain.gain.value = 0.035;
      padOscA.connect(padGain);
      padOscB.connect(padGain);
      padGain.connect(master);
      padOscA.start();
      padOscB.start();
    } catch (err) {
      ctx = null;
    }
  }

  // A short tone with an exponential falloff. freq in Hz, dur in seconds.
  function blip(freq, dur, vol, type, when = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    // Call on the first user gesture; browsers block audio before one.
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() {
      return muted;
    },
    // Thrust 0..1 drives the engine hum's loudness and pitch.
    setThrust(t) {
      if (!ctx || muted) return;
      const v = Math.max(0, Math.min(1, t));
      humGain.gain.setTargetAtTime(0.02 + v * 0.09, ctx.currentTime, 0.08);
      humOsc.frequency.setTargetAtTime(52 + v * 38, ctx.currentTime, 0.08);
    },
    scanStart() {
      blip(660, 0.12, 0.12, 'sine');
      blip(880, 0.12, 0.1, 'sine', 0.1);
    },
    scanDone() {
      blip(523, 0.16, 0.16, 'sine');
      blip(784, 0.22, 0.16, 'sine', 0.12);
      blip(1046, 0.3, 0.14, 'sine', 0.24);
    },
    survey() {
      blip(392, 0.18, 0.14, 'triangle');
      blip(587, 0.24, 0.12, 'triangle', 0.1);
    },
    dock() {
      blip(330, 0.14, 0.12, 'sine');
      blip(440, 0.2, 0.12, 'sine', 0.1);
    },
    bump() {
      blip(140, 0.18, 0.2, 'square');
    },
    flareWarn() {
      blip(220, 0.25, 0.16, 'square');
      blip(220, 0.25, 0.16, 'square', 0.3);
    },
    signal() {
      blip(880, 0.4, 0.14, 'sine');
      blip(1174, 0.5, 0.12, 'sine', 0.25);
      blip(1568, 0.7, 0.12, 'sine', 0.5);
    },
    win() {
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((f, i) => blip(f, 0.5, 0.15, 'sine', i * 0.16));
    },
    lose() {
      blip(330, 0.5, 0.16, 'sawtooth');
      blip(220, 0.7, 0.16, 'sawtooth', 0.3);
      blip(147, 1.0, 0.16, 'sawtooth', 0.6);
    },
    click() {
      blip(1200, 0.05, 0.06, 'sine');
    },
  };
}
