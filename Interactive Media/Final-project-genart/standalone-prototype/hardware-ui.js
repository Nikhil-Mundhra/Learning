/**
 * Hardware Bridge, DOM HUD Controller & Optional p5.sound Ambient Synth
 *
 * Isolates:
 *   - 3-button Tap vs. Hold (480ms) HardwareBridge (plug p5.webserial here in Phase 2)
 *   - User Mode / Dev Mode HUD synchronization & accessible Popover toast notifications
 *   - Optional p5.sound low-pass ambient synth
 */

(function () {
  const HOLD_MS = 480;
  const BUTTON_TO_TOOL = { 1: "flow", 2: "voronoi", 3: "waves" };
  const TOOL_LABELS = { flow: "FLOW", voronoi: "VORONOI", waves: "WAVES" };

  window.createHardwareUI = function createHardwareUI(actions) {
    let devMode = false;
    let hudHidden = false;
    let toastTimer = null;

    // -------------------------------------------------------------------------
    // 1. Optional p5.sound Ambient Synth (unlocked only on user gesture)
    // -------------------------------------------------------------------------
    const sound = {
      enabled: false,
      initialized: false,
      oscs: [],
      filter: null,
      masterGain: null,
      clickOsc: null,
      clickEnv: null,

      toggle(palette) {
        if (typeof p5 === "undefined" || typeof p5.Oscillator === "undefined") {
          showToast("p5.sound library not loaded.");
          return;
        }
        if (!this.initialized) {
          userStartAudio();
          this.filter = new p5.LowPass();
          this.filter.freq(420);
          this.filter.res(2.2);

          this.masterGain = new p5.Gain();
          this.masterGain.amp(0);
          this.filter.disconnect();
          this.filter.connect(this.masterGain);
          this.masterGain.connect();

          const chord = palette.chordHz;
          for (let i = 0; i < 3; i++) {
            const osc = new p5.Oscillator(i === 0 ? "sine" : "triangle");
            osc.freq(chord[i]);
            osc.amp(i === 0 ? 0.16 : 0.08);
            osc.disconnect();
            osc.connect(this.filter);
            osc.start();
            this.oscs.push(osc);
          }

          this.clickOsc = new p5.Oscillator("sine");
          this.clickEnv = new p5.Envelope();
          this.clickEnv.setADSR(0.004, 0.06, 0.0, 0.05);
          this.clickEnv.setRange(0.14, 0);
          this.clickOsc.amp(this.clickEnv);
          this.clickOsc.start();
          this.initialized = true;
        }

        this.enabled = !this.enabled;
        if (this.enabled) {
          userStartAudio();
          this.masterGain.amp(0.3, 0.45);
          this.updateChord(palette);
        } else {
          this.masterGain.amp(0, 0.25);
        }
      },

      updateChord(palette) {
        if (!this.initialized) return;
        const chord = palette.chordHz;
        this.oscs.forEach((osc, i) => osc.freq(chord[i % chord.length], 0.35));
      },

      modulate(depth, speed) {
        if (!this.initialized || !this.enabled) return;
        const cutoff = map(depth, 0, 1, 220, 1650);
        this.filter.freq(cutoff + speed * 650, 0.08);
      },

      tick(freqHz, duration = 0.04) {
        if (!this.initialized || !this.enabled) return;
        this.clickOsc.freq(freqHz);
        this.clickEnv.setADSR(0.003, duration, 0, 0.04);
        this.clickEnv.play(this.clickOsc);
      },

      exportChime(palette) {
        this.tick(palette.chordHz[3] * 2, 0.12);
      },
    };

    // -------------------------------------------------------------------------
    // 2. 3-Button Hardware Bridge (Keyboard / DOM / Future Arduino WebSerial)
    // -------------------------------------------------------------------------
    const hardware = {
      _downAt: {},
      _holdTimers: {},
      _holdFired: {},
      _lastTapMs: {},

      pressDown(btnNum) {
        if (this._downAt[btnNum]) return;
        this._downAt[btnNum] = performance.now();
        this._holdFired[btnNum] = false;
        setButtonPressed(btnNum, true);

        this._holdTimers[btnNum] = setTimeout(() => {
          this._holdFired[btnNum] = true;
          this.onHold(btnNum);
        }, HOLD_MS);
      },

      pressUp(btnNum) {
        if (!this._downAt[btnNum]) return;
        clearTimeout(this._holdTimers[btnNum]);
        const wasHold = this._holdFired[btnNum];
        delete this._downAt[btnNum];
        delete this._holdTimers[btnNum];
        delete this._holdFired[btnNum];
        setButtonPressed(btnNum, false);

        if (!wasHold) {
          const now = performance.now();
          if (now - (this._lastTapMs[btnNum] || 0) < 120) return;
          this._lastTapMs[btnNum] = now;
          const toolId = BUTTON_TO_TOOL[btnNum];
          if (toolId) actions.onSelectTool(toolId);
        }
      },

      onHold(btnNum) {
        pulseNeoPixel();
        if (btnNum === 1) actions.onUndo();
        else if (btnNum === 2) actions.onCyclePalette();
        else if (btnNum === 3) actions.onExport();
      },

      logFeedbackPacket(comp, state, hapticCode = "NONE") {
        const [r, g, b] = state.palette.accentRgb;
        const f = comp.flowCurrents.length;
        const v = comp.crystalNuclei.length;
        const w = comp.waveEmitters.length;
        console.info("[Arduino TX Preview]", {
          led: `C:${r},${g},${b}`,
          oled1: `T1:${TOOL_LABELS[state.activeTool]} ${f}F ${v}V ${w}W`,
          oled2: `T2:${state.palette.shortName} D${Math.round(state.currentDepth * 100)} S${Math.round(state.currentSpeed * 100)}`,
          haptic: `H:${hapticCode}`,
        });
      },
    };

    // -------------------------------------------------------------------------
    // 3. DOM HUD Helpers & Accessible Popover Toast
    // -------------------------------------------------------------------------
    function setButtonPressed(btnNum, isDown) {
      const el = document.getElementById(`hw-btn-${btnNum}`);
      if (el) el.classList.toggle("is-pressed", isDown);
    }

    function pulseNeoPixel() {
      const np = document.getElementById("neopixel-preview");
      if (!np) return;
      np.classList.add("pulse");
      setTimeout(() => np.classList.remove("pulse"), 180);
    }

    function setRecordingState(isRecording, remainingSec) {
      const btn = document.getElementById("btn-export");
      const lbl = document.getElementById("export-label");
      if (btn) btn.dataset.recording = String(isRecording);
      if (lbl) lbl.textContent = isRecording ? `Rec ${remainingSec}s` : "Export 4K / 2× Clip";
    }

    function setTrackingStatus(statusState, text) {
      const pill = document.getElementById("tracking-status");
      const lbl = document.getElementById("tracking-label");
      if (pill) pill.dataset.state = statusState;
      if (lbl) lbl.textContent = text;
    }

    function syncDepthMeter(depth) {
      const pct = Math.round(depth * 100);
      document.documentElement.style.setProperty("--depth-pct", `${pct}%`);
      const valEl = document.getElementById("depth-val");
      if (valEl) valEl.textContent = `${pct}%`;
    }

    function syncStatusText(comp, state, tracker) {
      const pal = state.palette;
      const f = comp.flowCurrents.length;
      const v = comp.crystalNuclei.length;
      const w = comp.waveEmitters.length;
      const total = f + v + w;
      const toolLabel = TOOL_LABELS[state.activeTool];
      const depthPct = Math.round(state.currentDepth * 100);
      const spdPct = Math.round(state.currentSpeed * 100);

      const selLbl = document.getElementById("selection-label");
      if (selLbl) {
        selLbl.textContent = total === 0 ? `${toolLabel} · Empty` : `${toolLabel} · ${f}F ${v}V ${w}W`;
      }

      const oled1 = document.getElementById("oled-line-1");
      const oled2 = document.getElementById("oled-line-2");
      if (oled1) oled1.textContent = `TOOL: ${toolLabel} · ${f}F ${v}V ${w}W`;
      if (oled2) oled2.textContent = `${pal.shortName} · D${depthPct}% · SPD ${spdPct}%`;

      if (state.isSculpting) {
        setTrackingStatus(
          "sculpting",
          `${tracker.hand.isPinched ? "Pinched" : "Mouse"} · ${toolLabel} (D${depthPct}% · S${spdPct}%)`
        );
      } else if (tracker.isReady()) {
        setTrackingStatus("ready", `Ready · Pinch left hand (${toolLabel})`);
      }
    }

    function syncAll(comp, state, aspectLabel, tracker) {
      const pal = state.palette;
      const [r, g, b] = pal.accentRgb;

      document.documentElement.style.setProperty("--accent", `rgb(${r}, ${g}, ${b})`);
      document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);

      const palPill = document.getElementById("palette-pill-label");
      const aspectLbl = document.getElementById("aspect-label");
      const audioBtn = document.getElementById("btn-audio");
      const audioLbl = document.getElementById("audio-label");
      const camBtn = document.getElementById("btn-cam");
      const modeBtn = document.getElementById("btn-mode");
      const modeLbl = document.getElementById("mode-label");

      if (palPill) palPill.textContent = `${TOOL_LABELS[state.activeTool]}: ${pal.name}`;
      if (aspectLbl) aspectLbl.textContent = aspectLabel;
      if (audioBtn) audioBtn.setAttribute("aria-pressed", String(sound.enabled));
      if (audioLbl) audioLbl.textContent = sound.enabled ? "Sound On" : "Sound Off";
      if (camBtn) camBtn.setAttribute("aria-pressed", String(tracker.isCamPipShown()));
      if (modeBtn) modeBtn.setAttribute("aria-pressed", String(devMode));
      if (modeLbl) modeLbl.textContent = devMode ? "Dev Mode" : "User Mode";

      const counts = {
        flow: comp.flowCurrents.length,
        voronoi: comp.crystalNuclei.length,
        waves: comp.waveEmitters.length,
      };

      [1, 2, 3].forEach((n) => {
        const toolId = BUTTON_TO_TOOL[n];
        const btn = document.getElementById(`hw-btn-${n}`);
        const badge = document.getElementById(`badge-${toolId}`);
        if (btn) {
          btn.dataset.enabled = String(counts[toolId] > 0);
          btn.dataset.focused = String(state.activeTool === toolId);
        }
        if (badge) badge.textContent = String(counts[toolId]);
      });

      syncDepthMeter(state.currentDepth);
      syncStatusText(comp, state, tracker);
    }

    function toggleDevMode() {
      devMode = !devMode;
      document.body.classList.toggle("user-mode", !devMode);
      const dock = document.getElementById("controller-dock");
      if (dock) dock.inert = !devMode;
      sound.tick(devMode ? 523.25 : 392.0, 0.035);
      return devMode;
    }

    function toggleHud() {
      hudHidden = document.body.classList.toggle("hud-hidden");
      const restoreBtn = document.getElementById("hud-restore");
      if (restoreBtn) restoreBtn.hidden = !hudHidden;
      return hudHidden;
    }

    function showToast(message) {
      const toast = document.getElementById("export-toast");
      const msgEl = document.getElementById("toast-message");
      const liveEl = document.getElementById("live-announcer");
      if (msgEl) msgEl.textContent = message;

      if (typeof document.ariaNotify === "function") {
        document.ariaNotify(message);
      } else if (liveEl) {
        liveEl.textContent = message;
      }

      if (toast && typeof toast.showPopover === "function") {
        try { toast.showPopover(); } catch (_) { toast.classList.add(":popover-open"); }
      } else if (toast) {
        toast.classList.add(":popover-open");
      }

      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (!toast || toast.contains(document.activeElement)) return;
        if (typeof toast.hidePopover === "function") {
          try { toast.hidePopover(); } catch (_) { toast.classList.remove(":popover-open"); }
        } else {
          toast.classList.remove(":popover-open");
        }
      }, 3600);
    }

    function bindEvents() {
      [1, 2, 3].forEach((n) => {
        const btn = document.getElementById(`hw-btn-${n}`);
        if (!btn) return;
        btn.addEventListener("pointerdown", (e) => { e.preventDefault(); hardware.pressDown(n); });
        btn.addEventListener("pointerup", () => hardware.pressUp(n));
        btn.addEventListener("pointerleave", () => { if (hardware._downAt[n]) hardware.pressUp(n); });
        btn.addEventListener("keydown", (e) => {
          if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
            e.preventDefault();
            hardware.pressDown(n);
          }
        });
        btn.addEventListener("keyup", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            hardware.pressUp(n);
          }
        });
      });

      document.getElementById("btn-undo")?.addEventListener("click", actions.onUndo);
      document.getElementById("btn-clear")?.addEventListener("click", actions.onClear);
      document.getElementById("btn-palette")?.addEventListener("click", actions.onCyclePalette);
      document.getElementById("btn-export")?.addEventListener("click", actions.onExport);
      document.getElementById("btn-aspect")?.addEventListener("click", actions.onToggleAspect);
      document.getElementById("btn-audio")?.addEventListener("click", actions.onToggleSound);
      document.getElementById("btn-cam")?.addEventListener("click", actions.onToggleCam);
      document.getElementById("btn-mode")?.addEventListener("click", actions.onToggleDevMode);
      document.getElementById("btn-hud")?.addEventListener("click", toggleHud);
      document.getElementById("hud-restore")?.addEventListener("click", toggleHud);
    }

    return {
      TOOL_LABELS,
      hardware,
      sound,
      bindEvents,
      syncAll,
      syncDepthMeter,
      syncStatusText,
      setRecordingState,
      setTrackingStatus,
      pulseNeoPixel,
      toggleDevMode,
      toggleHud,
      isHudHidden: () => hudHidden,
      showToast,
    };
  };
})();
