/**
 * Hardware Bridge, DOM HUD Controller & Gesture Instrument
 *
 * Isolates:
 *   - 3-button mode cycle / palette switch / hold-to-pause HardwareBridge
 *   - User Mode / Dev Mode HUD synchronization & accessible Popover toast notifications
 *   - Optional three-voice-family gesture sound engine
 */

(function () {
  const TOOL_LABELS = { flow: "FLOW", voronoi: "VORONOI", waves: "WAVES" };

  window.createHardwareUI = function createHardwareUI(actions) {
    let devMode = false;
    let hudHidden = false;
    let toastTimer = null;

    // -------------------------------------------------------------------------
    // 1. Gesture instrument (audio is unlocked only by clicking Sound / M)
    // -------------------------------------------------------------------------
    const sound = window.createGestureSound({ onError: showToast, onChange: syncAudioControls });

    function syncAudioControls() {
      const button = document.getElementById("btn-audio");
      const label = document.getElementById("audio-label");
      if (button) button.setAttribute("aria-pressed", String(sound.enabled));
      if (label) label.textContent = !sound.enabled ? "Sound Off"
        : sound.paused || sound.hidden ? "Sound Paused" : "Sound On";
    }

    // -------------------------------------------------------------------------
    // 2. 3-Button Hardware Bridge (Keyboard / DOM / Arduino Web Serial)
    // -------------------------------------------------------------------------
    const hardware = {
      _downAt: {},
      _sources: { 1: new Set(), 2: new Set(), 3: new Set() },

      pressDown(btnNum, source = "manual") {
        const sources = this._sources[btnNum];
        if (!sources || sources.has(source)) return;
        const wasDown = sources.size > 0;
        sources.add(source);
        if (wasDown) return;
        this._downAt[btnNum] = performance.now();
        setButtonPressed(btnNum, true);
        if (btnNum === 1) actions.onCycleTool();
        else if (btnNum === 2) actions.onCyclePalette();
        else actions.onSetPaused(true);
      },

      pressUp(btnNum, source = "manual") {
        const sources = this._sources[btnNum];
        if (!sources || !sources.delete(source) || sources.size > 0) return;
        delete this._downAt[btnNum];
        setButtonPressed(btnNum, false);
        if (btnNum === 3) actions.onSetPaused(false);
      },

      releaseAll(source) {
        [1, 2, 3].forEach((n) => {
          const sources = source ? [source] : [...this._sources[n]];
          sources.forEach((s) => this.pressUp(n, s));
        });
      },

      receiveSerialLine(line) {
        const text = line.trim();
        const event = /^B:([123]):(DOWN|UP)$/.exec(text);
        if (event) {
          const n = Number(event[1]);
          if (event[2] === "DOWN") this.pressDown(n, "serial");
          else this.pressUp(n, "serial");
          return true;
        }
        // Firmware lists pins in logical button order. Keep the previous
        // wiring format working until the updated sketch is uploaded.
        const status = /^STATUS D3=([01]) D2=([01]) D4=([01])$/.exec(text)
          || /^STATUS D2=([01]) D3=([01]) D4=([01])$/.exec(text);
        if (!status) return false; // Ignore firmware banners and malformed lines.
        // Reconcile all three inputs if an edge packet was missed. Source
        // tracking prevents repeated status lines from repeating an action.
        [1, 2, 3].forEach((n) => {
          if (status[n] === "0") this.pressDown(n, "serial");
          else this.pressUp(n, "serial");
        });
        return true;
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
      if (oled1) oled1.textContent = `${state.isPaused ? "PAUSED" : "TOOL: " + toolLabel} · ${f}F ${v}V ${w}W`;
      if (oled2) oled2.textContent = `${pal.shortName} · D${depthPct}% · SPD ${spdPct}%`;

      if (state.isPaused) {
        setTrackingStatus("paused", "Motion paused · gestures edit · release 3 to animate");
      } else if (state.isSculpting) {
        setTrackingStatus(
          "sculpting",
          `${tracker.hand.isPinched ? "Pinched" : "Mouse"} · ${toolLabel} (D${depthPct}% · S${spdPct}%)`
        );
      } else if (tracker.isReady()) {
        setTrackingStatus("ready", `Ready · Pinch left hand (${toolLabel})`);
      } else if (document.getElementById("tracking-status")?.dataset.state === "paused") {
        setTrackingStatus("fallback", `Ready · Drag + scroll (${toolLabel})`);
      }
    }

    function syncAll(comp, state, aspectLabel, tracker) {
      const pal = state.palette;
      const [r, g, b] = pal.accentRgb;

      document.documentElement.style.setProperty("--accent", `rgb(${r}, ${g}, ${b})`);
      document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);

      const palPill = document.getElementById("palette-pill-label");
      const aspectLbl = document.getElementById("aspect-label");
      const camBtn = document.getElementById("btn-cam");
      const modeBtn = document.getElementById("btn-mode");
      const modeLbl = document.getElementById("mode-label");

      if (palPill) palPill.textContent = `${TOOL_LABELS[state.activeTool]}: ${pal.name}`;
      if (aspectLbl) aspectLbl.textContent = aspectLabel;
      syncAudioControls();
      if (camBtn) camBtn.setAttribute("aria-pressed", String(tracker.isCamPipShown()));
      if (modeBtn) modeBtn.setAttribute("aria-pressed", String(devMode));
      if (modeLbl) modeLbl.textContent = devMode ? "Dev Mode" : "User Mode";

      const counts = {
        flow: comp.flowCurrents.length,
        voronoi: comp.crystalNuclei.length,
        waves: comp.waveEmitters.length,
      };

      const modeName = document.getElementById("hw-mode-label");
      const modeBadge = document.getElementById("badge-mode");
      const paletteBadge = document.getElementById("badge-palette");
      const pauseBadge = document.getElementById("badge-pause");
      if (modeName) modeName.textContent = `Mode: ${TOOL_LABELS[state.activeTool]}`;
      if (modeBadge) modeBadge.textContent = String(counts[state.activeTool]);
      if (paletteBadge) paletteBadge.textContent = pal.shortName;
      if (pauseBadge) pauseBadge.textContent = state.isPaused ? "PAUSED" : "LIVE";
      const pauseBtn = document.getElementById("hw-btn-3");
      if (pauseBtn) {
        pauseBtn.dataset.focused = String(state.isPaused);
        pauseBtn.setAttribute("aria-pressed", String(state.isPaused));
      }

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
        btn.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          hardware.pressDown(n, "pointer");
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach((eventName) => {
          btn.addEventListener(eventName, () => hardware.pressUp(n, "pointer"));
        });
        btn.addEventListener("keydown", (e) => {
          if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
            e.preventDefault();
            hardware.pressDown(n, "dom-keyboard");
          }
        });
        btn.addEventListener("keyup", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            hardware.pressUp(n, "dom-keyboard");
          }
        });
      });

      document.getElementById("btn-undo")?.addEventListener("click", actions.onUndo);
      document.getElementById("btn-clear")?.addEventListener("click", actions.onClear);
      document.getElementById("btn-palette")?.addEventListener("click", actions.onCyclePalette);
      document.getElementById("btn-export")?.addEventListener("click", actions.onExport);
      document.getElementById("btn-aspect")?.addEventListener("click", actions.onToggleAspect);
      document.getElementById("btn-controller")?.addEventListener("click", actions.onToggleController);
      document.getElementById("btn-audio")?.addEventListener("click", actions.onToggleSound);
      document.getElementById("btn-cam")?.addEventListener("click", actions.onToggleCam);
      document.getElementById("btn-mode")?.addEventListener("click", actions.onToggleDevMode);
      document.getElementById("btn-hud")?.addEventListener("click", toggleHud);
      document.getElementById("hud-restore")?.addEventListener("click", toggleHud);
      const releaseLocalInputs = () => {
        ["keyboard", "dom-keyboard", "pointer"].forEach((source) => hardware.releaseAll(source));
      };
      window.addEventListener("blur", releaseLocalInputs);
      document.addEventListener("visibilitychange", () => {
        sound.setHidden(document.hidden);
        if (document.hidden) releaseLocalInputs();
      });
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
      setSerialState(state) {
        const button = document.getElementById("btn-controller");
        const label = document.getElementById("controller-label");
        const status = document.getElementById("controller-status");
        const statusLabel = document.getElementById("controller-status-label");
        const connected = ["connected", "receiving", "silent"].includes(state);
        if (button) {
          button.disabled = state === "connecting";
          button.setAttribute("aria-pressed", String(connected));
        }
        if (label) label.textContent = state === "connecting" ? "Connecting…"
          : connected ? "Disconnect controller" : "Connect controller";
        if (status) status.dataset.state = state;
        if (statusLabel) statusLabel.textContent = {
          disconnected: "USB: disconnected", connecting: "USB: connecting…",
          connected: "USB: waiting for Uno…", receiving: "USB: receiving",
          silent: "USB: no button data — check sketch / 9600 baud",
        }[state];
      },
      setControllerData(line) {
        const lastLine = document.getElementById("controller-last-line");
        if (lastLine) lastLine.textContent = `Last USB message: ${line.slice(0, 100)}`;
      },
      pulseNeoPixel,
      toggleDevMode,
      toggleHud,
      isHudHidden: () => hudHidden,
      showToast,
    };
  };
})();
