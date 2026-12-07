/**
 * Gesture instrument: warm Flow, glass Voronoi, and resonant Waves.
 * Uses p5.sound's AudioContext (or native Web Audio), with no sample downloads.
 * Every source and effect return passes through the final pause/mute gain.
 */
(function () {
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : lo));
  const FALLBACK_CHORD = [146.83, 220, 293.66, 369.99];
  const PATTERN = [0, 2, 1, 3, 2, 4, 1, 2];

  window.createGestureSound = function ({ onError = () => {}, onChange = () => {}, contextFactory } = {}) {
    let ctx, output, mix, filter, wind, windFilter, windGain;
    let banks = {}, bellVoices = [], waterVoices = [], cueVoices = [];
    let nodes = [], sources = [];
    let clock = 0, nextNote = 0, phrase = 0, lastCue = -10, lastUpdate = -10;
    let generation = 0, rootChord = FALLBACK_CHORD.slice(), masterTarget = 0;
    let noteCount = 0;
    const gesture = { x: 0.5, y: 0.5, depth: 0.55, speed: 0, active: 0 };

    function remember(node) { nodes.push(node); return node; }
    function gain(value = 0) {
      const node = remember(ctx.createGain()); node.gain.value = value; return node;
    }
    function hold(param, time) {
      if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(time);
      else { const v = param.value; param.cancelScheduledValues(time); param.setValueAtTime(v, time); }
    }
    function glide(param, value, seconds = 0.25) {
      hold(param, ctx.currentTime);
      param.linearRampToValueAtTime(value, ctx.currentTime + seconds);
    }
    function follow(param, value, seconds = 0.18) {
      param.setTargetAtTime(value, ctx.currentTime, seconds);
    }
    function lowpass(hz) {
      const node = remember(ctx.createBiquadFilter()); node.type = "lowpass";
      node.frequency.value = hz; node.Q.value = 0.45; return node;
    }
    function oscillator(type, frequency, level, pan, destination) {
      const osc = remember(ctx.createOscillator()); osc.type = type;
      osc.frequency.value = frequency;
      const amp = gain(level);
      const stereo = remember(ctx.createStereoPanner()); stereo.pan.value = pan;
      osc.connect(amp); amp.connect(stereo); stereo.connect(destination);
      osc.start(); sources.push(osc);
      return { osc, amp, stereo, level, basePan: pan };
    }
    function bank() {
      const level = gain(0); level.connect(filter); return { level, voices: [], tuned: false };
    }
    function strikeVoice(destination, partials) {
      return { partials: partials.map((ratio) => ({
        ...oscillator("sine", 220 * ratio, 0, 0, destination), ratio,
      })), usedAt: -100 };
    }
    function chooseVoice(pool) {
      return pool.reduce((a, b) => a.usedAt <= b.usedAt ? a : b);
    }
    function strike(pool, hz, strength, decay, pan, start = ctx.currentTime) {
      const voice = chooseVoice(pool);
      voice.usedAt = start;
      voice.partials.forEach((p, i) => {
        // Briefly ramp a reused voice to zero before retuning, preventing clicks.
        const at = start + 0.025;
        hold(p.amp.gain, ctx.currentTime);
        p.amp.gain.linearRampToValueAtTime(0, at);
        hold(p.osc.frequency, ctx.currentTime);
        p.osc.frequency.setValueAtTime(clamp(hz * p.ratio, 35, 3000), at);
        glide(p.stereo.pan, pan, 0.15);
        const overtone = i === 0 ? 1 : i === 1 ? 0.17 : 0.035;
        p.amp.gain.linearRampToValueAtTime(strength * overtone, at + 0.04);
        p.amp.gain.exponentialRampToValueAtTime(0.00001, at + decay / (1 + i * 0.8));
        p.amp.gain.linearRampToValueAtTime(0, at + decay / (1 + i * 0.8) + 0.08);
      });
      noteCount++;
    }
    function notes() {
      return [...rootChord, rootChord[0] * 2, rootChord[1] * 2].sort((a, b) => a - b);
    }
    function nearest(hz) {
      return notes().reduce((a, b) => Math.abs(Math.log(hz / a)) < Math.abs(Math.log(hz / b)) ? a : b);
    }
    function applyMaster(seconds = 0.35) {
      masterTarget = sound.enabled && !sound.paused && !sound.hidden ? 0.72 : 0;
      if (output) glide(output.gain, masterTarget, seconds);
    }
    function initialize() {
      if (sound.initialized) return;
      if (contextFactory) ctx = contextFactory();
      else if (typeof getAudioContext === "function") ctx = getAudioContext();
      else {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) throw new Error("This browser does not support Web Audio.");
        ctx = new Context();
      }
      const highpass = remember(ctx.createBiquadFilter()); highpass.type = "highpass";
      highpass.frequency.value = 48; highpass.Q.value = 0.5;
      filter = lowpass(4200); filter.connect(highpass);
      mix = gain(1);
      const dry = gain(0.88); highpass.connect(dry); dry.connect(mix);

      // A deterministic, softly damped stereo room impulse: no external files.
      let seed = 0x5eed123;
      const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
      const reverb = remember(ctx.createConvolver());
      const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.4), ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const data = impulse.getChannelData(c); let smoothed = 0;
        for (let i = 0; i < data.length; i++) {
          smoothed = smoothed * 0.62 + (random() * 2 - 1) * 0.38;
          const t = i / ctx.sampleRate;
          data[i] = smoothed * Math.min(1, t / 0.025) * Math.exp(-t * 2.0);
        }
      }
      reverb.buffer = impulse;
      const reverbSend = gain(0.38), wet = gain(0.42);
      highpass.connect(reverbSend); reverbSend.connect(reverb); reverb.connect(wet); wet.connect(mix);

      // Dark, alternating stereo echoes with low feedback, kept behind the notes.
      const delayA = remember(ctx.createDelay(1)), delayB = remember(ctx.createDelay(1));
      delayA.delayTime.value = 0.43; delayB.delayTime.value = 0.61;
      const echoSend = gain(0.12), feedbackA = gain(0.23), feedbackB = gain(0.20);
      const darkA = lowpass(1900), darkB = lowpass(1700);
      const left = remember(ctx.createStereoPanner()), right = remember(ctx.createStereoPanner());
      left.pan.value = -0.6; right.pan.value = 0.6;
      highpass.connect(echoSend); echoSend.connect(delayA);
      delayA.connect(left); left.connect(mix); delayA.connect(darkA); darkA.connect(feedbackA); feedbackA.connect(delayB);
      delayB.connect(right); right.connect(mix); delayB.connect(darkB); darkB.connect(feedbackB); feedbackB.connect(delayA);

      const compressor = remember(ctx.createDynamicsCompressor());
      compressor.threshold.value = -20; compressor.knee.value = 18;
      compressor.ratio.value = 2.5; compressor.attack.value = 0.02; compressor.release.value = 0.4;
      const limiter = remember(ctx.createDynamicsCompressor());
      limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20;
      limiter.attack.value = 0.003; limiter.release.value = 0.12;
      output = gain(0); mix.connect(compressor); compressor.connect(limiter); limiter.connect(output);
      output.connect(ctx.destination); // All dry sound, cues, echoes and reverb are muted here.

      banks = { flow: bank(), voronoi: bank(), waves: bank() };
      const flowLevels = [0.115, 0.072, 0.064, 0.046, 0.034, 0.025];
      flowLevels.forEach((level, i) => {
        const p = oscillator(i === 1 || i === 4 ? "triangle" : "sine", 110, level,
          [-0.35, 0.28, -0.16, 0.38, -0.30, 0.12][i], banks.flow.level);
        p.osc.detune.value = [-3, 3, -2, 2, 4, -4][i];
        banks.flow.voices.push(p);
      });
      wind = remember(ctx.createBufferSource());
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = noise.getChannelData(0); let pink = 0;
      for (let i = 0; i < samples.length; i++) {
        pink = pink * 0.985 + (random() * 2 - 1) * 0.015;
        samples[i] = pink * 4;
      }
      wind.buffer = noise; wind.loop = true;
      windFilter = lowpass(900); windGain = gain(0.035);
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(banks.flow.level);
      wind.start(); sources.push(wind);
      [0.035, 0.025].forEach((a, i) => banks.voronoi.voices.push(oscillator("sine", 110, a, i ? 0.25 : -0.25, banks.voronoi.level)));
      [0.10, 0.075, 0.045, 0.028].forEach((a, i) => banks.waves.voices.push(oscillator("sine", 110, a, i % 2 ? 0.28 : -0.28, banks.waves.level)));
      bellVoices = Array.from({ length: 4 }, () => strikeVoice(banks.voronoi.level, [1, 2.003, 4.001]));
      waterVoices = Array.from({ length: 3 }, () => strikeVoice(banks.waves.level, [1, 1.997]));
      cueVoices = Array.from({ length: 3 }, () => strikeVoice(filter, [1, 2]));
      sound.initialized = true;
      sound.updateChord({ chordHz: rootChord });
      sound.setMode(sound.mode);
    }

    const sound = {
      enabled: false, initialized: false, paused: false, hidden: false, mode: "flow",
      async toggle(palette, mode = this.mode) {
        const token = ++generation;
        if (this.enabled) {
          this.enabled = false; applyMaster(0.3); onChange(); return false;
        }
        try {
          if (!this.initialized) {
            if (['flow', 'voronoi', 'waves'].includes(mode)) this.mode = mode;
            this.updateChord(palette);
          }
          initialize();
          this.setMode(mode, palette);
          this.enabled = true;
          // OfflineAudioContext is used by the deterministic audio preview/check.
          if (typeof ctx.startRendering !== "function" && ctx.state !== "running") await ctx.resume();
          if (token !== generation) return this.enabled;
          applyMaster(0.7); onChange(); return true;
        } catch (error) {
          this.enabled = false; applyMaster(0.08); onChange();
          onError(`Could not start sound: ${error.message}`); return false;
        }
      },
      setMode(mode, palette) {
        if (!['flow', 'voronoi', 'waves'].includes(mode)) return;
        const changed = this.mode !== mode;
        this.mode = mode;
        if (palette) this.updateChord(palette);
        if (!this.initialized) return;
        Object.entries(banks).forEach(([id, b]) => glide(b.level.gain, id === mode ? 1 : 0, 1.1));
        if (changed) { nextNote = clock + 0.15; phrase = 0; }
      },
      updateChord(palette) {
        const chord = palette?.chordHz;
        rootChord = Array.isArray(chord) && chord.length >= 4 && chord.every((n) => Number.isFinite(n) && n > 0)
          ? chord.slice(0, 4).map((hz) => clamp(hz, 55, 900)) : FALLBACK_CHORD.slice();
        if (!this.initialized) return;
        const targets = this.mode === 'flow'
          ? [rootChord[0] / 2, ...rootChord, rootChord[0] * 2]
          : this.mode === 'voronoi' ? [rootChord[0] / 2, rootChord[1] / 2]
            : [rootChord[0] / 2, rootChord[0], rootChord[1], rootChord[3] / 2];
        const b = banks[this.mode];
        b.voices.forEach((p, i) => {
          if (b.tuned) glide(p.osc.frequency, targets[i], 1.5);
          else p.osc.frequency.setValueAtTime(targets[i], ctx.currentTime);
        });
        b.tuned = true;
      },
      modulate(input = {}) {
        if (!this.initialized || !this.enabled || this.paused || this.hidden) return;
        const dt = clamp(input.dt ?? 1 / 60, 0.001, 0.1);
        clock += dt;
        const alpha = 1 - Math.exp(-dt / 0.28);
        for (const key of ['x', 'y', 'depth', 'speed', 'active']) {
          const target = key === 'active' ? Number(Boolean(input.active)) : clamp(input[key] ?? gesture[key], 0, 1);
          gesture[key] += (target - gesture[key]) * alpha;
        }
        if (clock - lastUpdate < 1 / 30) return;
        lastUpdate = clock;
        const { x, y, depth, speed, active } = gesture;
        const pan = (x - 0.5) * 1.15 * active;
        follow(filter.frequency, 2400 + depth * 1900 + speed * 400, 0.3);
        for (const b of Object.values(banks)) for (const p of b.voices) {
          follow(p.stereo.pan, clamp(p.basePan + pan, -0.85, 0.85), 0.22);
        }
        if (this.mode === 'flow') {
          const energy = 0.55 + active * (0.22 + depth * 0.17 + speed * 0.06);
          banks.flow.voices.forEach((p, i) => follow(p.amp.gain,
            p.level * energy * (1 + 0.045 * Math.sin(clock * 0.35 + i)), 0.32));
          const scale = notes();
          const pitch = scale[Math.round((1 - y) * (scale.length - 1))];
          follow(banks.flow.voices[5].osc.frequency, pitch, 0.45);
          follow(windFilter.frequency, 450 + depth * 950 + speed * 600, 0.35);
          follow(windGain.gain, 0.018 + active * (0.018 + speed * 0.028), 0.35);
        } else if (this.mode === 'waves') {
          const breath = 0.48 + 0.22 * Math.sin(clock * (0.75 + depth * 0.7));
          banks.waves.voices.forEach((p) => follow(p.amp.gain, p.level * breath * (0.75 + active * 0.4), 0.25));
        }
        if (this.mode !== 'flow' && clock >= nextNote) {
          const scale = notes();
          const position = Math.round((1 - y) * 3);
          const index = (position + PATTERN[phrase++ % PATTERN.length]) % scale.length;
          const glass = this.mode === 'voronoi';
          const hz = scale[index] * (glass ? 1 : 0.5);
          const strength = glass ? 0.045 + active * (0.055 + depth * 0.025) : 0.065 + active * 0.045;
          strike(glass ? bellVoices : waterVoices, hz, strength, glass ? 2.8 : 2.1, pan);
          nextNote = clock + (glass ? 2.4 - active * (1.05 + speed * 0.65) : 3.0 - active * (1.2 + speed * 0.6));
        }
      },
      setPaused(paused) {
        this.paused = Boolean(paused);
        applyMaster(this.paused ? 0.08 : 0.35);
        onChange();
      },
      setHidden(hidden) {
        this.hidden = Boolean(hidden);
        applyMaster(this.hidden ? 0.12 : 0.4);
        onChange();
      },
      tick(hz, duration = 0.04) {
        if (!this.initialized || !this.enabled || this.paused || this.hidden || clock - lastCue < 0.22) return;
        lastCue = clock;
        strike(cueVoices, nearest(hz), 0.027, Math.max(0.25, duration * 3), 0);
      },
      exportChime(palette) {
        if (!this.initialized || !this.enabled || this.paused || this.hidden) return;
        const chord = palette?.chordHz || rootChord;
        [chord[0] * 2, chord[1] * 2, chord[3] * 2].forEach((hz, i) => {
          strike(cueVoices, hz, 0.035, 1.3, [-0.2, 0, 0.2][i], ctx.currentTime + i * 0.14);
        });
      },
      getDiagnostics() {
        return { enabled: this.enabled, initialized: this.initialized, paused: this.paused,
          hidden: this.hidden, mode: this.mode, masterTarget, clock, noteCount,
          sourceCount: sources.length, gesture: { ...gesture }, chord: rootChord.slice() };
      },
      getOutput: () => output || null,
      dispose() {
        generation++;
        for (const source of sources) { try { source.stop(); } catch (_) {} }
        for (const node of nodes) { try { node.disconnect(); } catch (_) {} }
        nodes = []; sources = []; banks = {}; output = null;
        this.enabled = false; this.initialized = false; masterTarget = 0;
        clock = 0; nextNote = 0; lastUpdate = -10; lastCue = -10;
      },
    };
    return sound;
  };
})();
