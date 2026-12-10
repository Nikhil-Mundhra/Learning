/**
 * Tactile Wallpaper Synth — Main p5.js Coordinator
 *
 * Modules (loaded in strict one-way dependency order via index.html):
 *   1. palettes.js      — Curated palettes + memoized HSL background harmony
 *   2. engines.js       — Coupled Flow/Voronoi/Wave physics + dual-buffer trail GC
 *   3. hand-tracker.js  — ml5.handPose pinch/depth/speed + smooth 60fps glide + mouse fallback
 *   4. hardware-ui.js   — 3-button HardwareBridge (WebSerial-ready), HUD, p5.sound synth
 *   5. sketch.js        — p5 lifecycle, gesture composition stack, live overlays, HD PNG export
 */

const ASPECT_MODES = [
  { id: "desktop", label: "16:9 Desktop", liveW: 960, liveH: 540, exportW: 3840, exportH: 2160 },
  { id: "phone", label: "9:16 Phone", liveW: 540, liveH: 960, exportW: 2160, exportH: 3840 },
];

const MAX_FLOW_CURRENTS = 16;
const MAX_CRYSTAL_NUCLEI = 120;
const MAX_WAVE_EMITTERS = 12;

// Persistent, undoable user-authored composition (every element bakes its own palette at creation)
const composition = {
  seed: Math.floor(Math.random() * 90000) + 10000,
  flowCurrents: [],      // [{ palette, points: [{x, y, vx, vy, depth, speed}] }]
  crystalNuclei: [],     // [{ x, y, depth, speed, palette, toneBias, phase }]
  waveEmitters: [],      // [{ x, y, depth, speed, palette, phase }]
  layerOrder: [],        // Chronological bottom->top draw order (most recently sculpted sits on top)
  history: [],           // [{ type: 'flow'|'voronoi'|'wave', count }]
  liveFlowStroke: null,
  liveWavePreview: null,
  liveCrystalCount: 0,
};

const synthState = {
  aspectIndex: 0,
  activeTool: "flow",
  isSculpting: false,
  isPaused: false,
  currentDepth: 0.55,
  currentSpeed: 0,
  pointerX: 0.5,
  pointerY: 0.5,
  time: 0,
  toolPaletteIndices: { flow: 0, voronoi: 0, waves: 0 },
  palette: null, // Active tool's brush palette (only affects newly added elements)
};

let engine = null;
let tracker = null;
let ui = null;
let controllerSerial = null;
let artBuffer = null;
let mainCanvas = null;
let controllerBgImg = null;
let controllerBgReady = false;

const INITIAL_SCREEN_BUTTONS = [
  { key: "1", title: "Switch Art Mode", sub: "Flow · Voronoi · Waves", ny: 0.370, edgeNx: 0.742 },
  { key: "2", title: "Change Color", sub: "Cycle color palettes", ny: 0.561, edgeNx: 0.752 },
  { key: "3", title: "Hold to Pause", sub: "Freeze motion & sound", ny: 0.720, edgeNx: 0.742 },
];

// Onboarding tutorial: "grip" (Page 1) -> "pinch" (Page 2) -> "buttons" (Page 3) -> "synth"
const PINCH_HOLD_CONFIRM_MS = 2000;
const tutorialState = {
  stage: "synth",
  confirmed: new Set(),
  pinchHoldMs: 0,
  pinchProgress: 0,
  pinchConfirmed: false,
  pinchReady: false,
  handDetected: false,
  isPinching: false,
  cameraFailed: false,
  advanceTimer: null,
};

const postExportState = {
  open: false,
  summary: "",
};

let lastStampX = -1;
let lastStampY = -1;
let shutterFlash = 0;

// ---------------------------------------------------------------------------
// p5.js Lifecycle
// ---------------------------------------------------------------------------
function setup() {
  engine = window.createCoupledArtEngine();
  syncActivePalette();

  ui = window.createHardwareUI({
    onCycleTool: cycleTool,
    onSetPaused: setScenePaused,
    onUndo: undoLastGesture,
    onClear: clearCanvasComposition,
    onCyclePalette: cyclePalette,
    onExport: handleExportTrigger,
    onToggleAspect: toggleAspectRatio,
    onToggleController: () => controllerSerial.toggle(),
    onToggleSound: toggleSound,
    onToggleCam: () => { tracker.toggleCamPip(); syncUI(); },
    onToggleDevMode: () => { ui.toggleDevMode(); syncUI(); },
    onConfirmGripButton: (btnNum) => confirmGripButton(btnNum),
    onTutorialNext: () => setTutorialStage("pinch"),
    onTutorialBackFromPinch: () => setTutorialStage("grip"),
    onTutorialNextFromPinch: () => {
      if (tutorialState.pinchConfirmed || tutorialState.cameraFailed) {
        setTutorialStage("buttons");
      }
    },
    onTutorialBack: () => setTutorialStage("pinch"),
    onTutorialOpenSynth: () => setTutorialStage("synth"),
    onPostExportExit: exitPostExportScreen,
    onPostExportReset: resetToTutorial,
  });

  controllerSerial = window.createSerialController({
    onLine: (line) => ui.hardware.receiveSerialLine(line),
    onState: (state) => ui.setSerialState(state),
    onData: (line) => ui.setControllerData(line),
    onDisconnect: () => ui.hardware.releaseAll("serial"),
    onError: (message) => ui.showToast(message),
  });

  tracker = window.createHandTracker({
    onStatus: (stateName, text) => {
      if (!synthState.isPaused) ui.setTrackingStatus(stateName, text);
    },
  });

  const dims = computeCanvasDisplaySize();
  mainCanvas = createCanvas(dims.w, dims.h);
  mainCanvas.parent("stage-root");
  pixelDensity(1); // Keep live canvas light for ml5.handPose; HD export renders full 1920x1080

  rebuildArtBuffer();
  if (typeof Image === "function") {
    controllerBgImg = new Image();
    controllerBgImg.onload = () => { controllerBgReady = true; };
    controllerBgImg.src = "controller-bg.jpg";
  }
  ui.bindEvents();
  syncUI();
  startTutorial();
  tracker.init();
}

function draw() {
  const dt = Math.max(0.008, Math.min(0.05, deltaTime / 1000));
  if (!synthState.isPaused) synthState.time += dt;

  // Editing remains live while paused; renderers freeze only autonomous motion.
  stepPointerAndGestures(dt);
  updatePiezo();
  ui.sound.modulate({ x: synthState.pointerX, y: synthState.pointerY,
    depth: synthState.currentDepth, speed: synthState.currentSpeed,
    active: synthState.isSculpting, dt });

  engine.renderComposite(artBuffer, composition, synthState, false);
  image(artBuffer, 0, 0, width, height);

  // Non-exported live guides & overlays
  if (tutorialState.stage === "buttons" || !ui.isHudHidden()) {
    drawEmptyCanvasGuide();
  }
  drawSculptOverlays();
  if (!ui.isHudHidden()) {
    tracker.drawWebcamPip(synthState.palette.accentRgb);
  }

  if (shutterFlash > 0.01) {
    noStroke();
    fill(255, shutterFlash * 175);
    rect(0, 0, width, height);
    shutterFlash *= 0.84;
  }
}

function windowResized() {
  const dims = computeCanvasDisplaySize();
  resizeCanvas(dims.w, dims.h);
}

// ---------------------------------------------------------------------------
// Canvas Sizing & Buffer Helpers
// ---------------------------------------------------------------------------
function computeCanvasDisplaySize() {
  const mode = ASPECT_MODES[synthState.aspectIndex];
  const ratio = mode.liveW / mode.liveH;
  let w = windowWidth - 36;
  let h = w / ratio;
  if (h > windowHeight - 36) {
    h = windowHeight - 36;
    w = h * ratio;
  }
  return { w: Math.max(300, Math.floor(w)), h: Math.max(300, Math.floor(h)) };
}

function rebuildArtBuffer() {
  const mode = ASPECT_MODES[synthState.aspectIndex];
  const previous = artBuffer;
  artBuffer = createGraphics(mode.liveW, mode.liveH);
  artBuffer.pixelDensity(1);
  if (previous) {
    if (synthState.isPaused) artBuffer.image(previous, 0, 0, mode.liveW, mode.liveH);
    previous.remove();
  }
  if (engine && !synthState.isPaused) engine.clearFlowTrails();
}

// ---------------------------------------------------------------------------
// Piezo buzzer (Arduino D12): pitch follows hand closeness while pinching
// ---------------------------------------------------------------------------
const PIEZO_LOW_HZ = 220;     // hand far from the screen
const PIEZO_OCTAVES = 3;      // hand close to the screen = 220 * 2^3 = 1760 Hz
const PIEZO_STEP_HZ = 10;     // quantize to cut serial traffic
const PIEZO_MIN_GAP_MS = 50;  // at most ~20 messages per second
const PIEZO_HEARTBEAT_MS = 150; // Arduino silences itself after 400 ms of silence
let piezoLastHz = 0;
let piezoLastSentAt = 0;

function piezoTargetHz() {
  const active = synthState.isSculpting && tracker.hand.isPinched && !synthState.isPaused;
  if (!active) return 0;
  const hz = PIEZO_LOW_HZ * Math.pow(2, PIEZO_OCTAVES * Math.min(1, Math.max(0, synthState.currentDepth)));
  return Math.round(hz / PIEZO_STEP_HZ) * PIEZO_STEP_HZ;
}

function updatePiezo() {
  if (!controllerSerial || !controllerSerial.isConnected()) {
    piezoLastHz = 0;
    return;
  }
  const hz = piezoTargetHz();
  const now = performance.now();
  const changed = hz !== piezoLastHz;
  const heartbeat = hz > 0 && now - piezoLastSentAt >= PIEZO_HEARTBEAT_MS;
  if ((changed && now - piezoLastSentAt >= PIEZO_MIN_GAP_MS) || heartbeat || (changed && hz === 0)) {
    controllerSerial.send(`P:${hz}`);
    piezoLastHz = hz;
    piezoLastSentAt = now;
  }
}

function syncActivePalette() {
  const idx = synthState.toolPaletteIndices[synthState.activeTool];
  synthState.palette = window.WALLPAPER_PALETTES[idx];
}

function syncUI() {
  ui.syncAll(composition, synthState, ASPECT_MODES[synthState.aspectIndex].label, tracker);
}

// ---------------------------------------------------------------------------
// Three-Page Onboarding Tutorial (Grip -> Left-Hand Pinch -> Buttons -> Synth)
// ---------------------------------------------------------------------------
function startTutorial() {
  setTutorialStage("grip");
}

function setTutorialStage(stage) {
  clearTimeout(tutorialState.advanceTimer);
  tutorialState.advanceTimer = null;
  if (stage === "grip") {
    tutorialState.confirmed.clear();
  }
  if (stage === "pinch") {
    tutorialState.pinchHoldMs = 0;
    tutorialState.pinchProgress = 0;
    tutorialState.pinchConfirmed = false;
    tutorialState.isPinching = false;
  }
  tutorialState.stage = stage;
  ui?.syncTutorial?.(tutorialState);
}

function confirmGripButton(btnNum) {
  if (tutorialState.stage !== "grip") return false;
  const isNew = !tutorialState.confirmed.has(btnNum);
  tutorialState.confirmed.add(btnNum);
  if (isNew) {
    const freqs = { 1: 440, 2: 554.37, 3: 659.25 };
    ui?.sound?.tick?.(freqs[btnNum] || 523.25, 0.055);
  }
  ui?.pulseNeoPixel?.();
  ui?.syncTutorial?.(tutorialState);

  if (tutorialState.confirmed.size >= 3 && !tutorialState.advanceTimer) {
    tutorialState.advanceTimer = setTimeout(() => {
      tutorialState.advanceTimer = null;
      if (tutorialState.stage === "grip") {
        setTutorialStage("pinch");
      }
    }, 550);
  }
  return true;
}

function stepPinchTutorial(dt) {
  if (tutorialState.stage !== "pinch" || !tracker) return;

  const handDetected = Boolean(tracker.hand?.detected);
  const isPinching = Boolean(handDetected && tracker.hand?.isPinched);
  tutorialState.handDetected = handDetected;
  tutorialState.isPinching = isPinching;
  tutorialState.pinchReady = typeof tracker.isReady === "function" ? tracker.isReady() : false;
  tutorialState.cameraFailed = typeof tracker.isCameraFailed === "function" ? tracker.isCameraFailed() : false;

  if (!tutorialState.pinchConfirmed) {
    if (isPinching) {
      tutorialState.pinchHoldMs = Math.min(PINCH_HOLD_CONFIRM_MS, tutorialState.pinchHoldMs + dt * 1000);
      if (tutorialState.pinchHoldMs >= PINCH_HOLD_CONFIRM_MS) {
        tutorialState.pinchConfirmed = true;
        ui?.sound?.tick?.(659.25, 0.08);
        ui?.pulseNeoPixel?.();
        if (!tutorialState.advanceTimer) {
          tutorialState.advanceTimer = setTimeout(() => {
            tutorialState.advanceTimer = null;
            if (tutorialState.stage === "pinch") {
              setTutorialStage("buttons");
            }
          }, 550);
        }
      }
    } else {
      tutorialState.pinchHoldMs = Math.max(0, tutorialState.pinchHoldMs - dt * 1200);
    }
    tutorialState.pinchProgress = tutorialState.pinchConfirmed
      ? 1
      : Math.min(1, tutorialState.pinchHoldMs / PINCH_HOLD_CONFIRM_MS);
  }

  ui?.syncTutorial?.(tutorialState);
}

// ---------------------------------------------------------------------------
// Gesture Composition Stack (Stamp & Sketch + Chronological Layer Order)
// ---------------------------------------------------------------------------
function stepPointerAndGestures(dt) {
  if (postExportState.open) return;
  if (tutorialState.stage === "grip") return;
  if (tutorialState.stage === "pinch") {
    tracker.update(dt, synthState.currentDepth);
    stepPinchTutorial(dt);
    return;
  }
  const prevSculpting = synthState.isSculpting;
  const ptr = tracker.update(dt, synthState.currentDepth);
  synthState.pointerX = ptr.x;
  synthState.pointerY = ptr.y;

  if (ptr.active) {
    if (ptr.source === "hand") synthState.currentDepth = ptr.depth;
    synthState.currentSpeed = ptr.speed;
  } else {
    synthState.currentSpeed *= 0.86;
  }

  synthState.isSculpting = ptr.active;

  if (ptr.active && !prevSculpting) {
    onSculptStart(ptr.x, ptr.y, synthState.currentDepth, ptr.speed);
  } else if (ptr.active && prevSculpting) {
    onSculptMove(ptr.x, ptr.y, synthState.currentDepth, ptr.speed);
  } else if (!ptr.active && prevSculpting) {
    onSculptEnd();
  }

  if (ptr.active) {
    ui.syncDepthMeter(synthState.currentDepth);
    ui.syncStatusText(composition, synthState, tracker);
  } else if (prevSculpting !== ptr.active) {
    syncUI();
  }
}

function promoteLayerToTop(layerId) {
  const idx = composition.layerOrder.indexOf(layerId);
  if (idx !== -1) composition.layerOrder.splice(idx, 1);
  composition.layerOrder.push(layerId);
}

function pruneEmptyLayers() {
  composition.layerOrder = composition.layerOrder.filter((id) => {
    if (id === "flow") return composition.flowCurrents.length > 0;
    if (id === "voronoi") return composition.crystalNuclei.length > 0;
    if (id === "waves") return composition.waveEmitters.length > 0;
    return false;
  });
}

function onSculptStart(x, y, depth, speed) {
  if (tutorialState.stage === "buttons") {
    setTutorialStage("synth");
  }
  lastStampX = x;
  lastStampY = y;
  ui.sound.tick(520, 0.03);
  promoteLayerToTop(synthState.activeTool);

  if (synthState.activeTool === "flow") {
    composition.liveFlowStroke = {
      palette: synthState.palette,
      points: [{ x, y, vx: 0.7, vy: -0.3, depth, speed }],
    };
  } else if (synthState.activeTool === "voronoi") {
    composition.liveCrystalCount = 0;
    plantCrystalCluster(x, y, depth, speed);
  } else if (synthState.activeTool === "waves") {
    composition.liveWavePreview = {
      x, y, depth, speed,
      palette: synthState.palette,
      phase: Math.random() * Math.PI * 2,
    };
  }
}

function onSculptMove(x, y, depth, speed) {
  const dx = x - lastStampX;
  const dy = y - lastStampY;
  const distMoved = Math.hypot(dx, dy);

  if (synthState.activeTool === "flow" && composition.liveFlowStroke) {
    if (distMoved > 0.016) {
      const vx = dx / distMoved;
      const vy = dy / distMoved;
      const pts = composition.liveFlowStroke.points;
      if (pts.length === 1) { pts[0].vx = vx; pts[0].vy = vy; }
      pts.push({ x, y, vx, vy, depth, speed });
      if (pts.length > 70) pts.shift();
      lastStampX = x;
      lastStampY = y;
    } else if (composition.liveFlowStroke.points.length === 1) {
      composition.liveFlowStroke.points[0].depth = depth;
    }
  } else if (synthState.activeTool === "voronoi") {
    const spacing = Math.max(0.065, 0.145 - speed * 0.065 - depth * 0.025);
    if (distMoved > spacing) {
      plantCrystalCluster(x, y, depth, speed);
      lastStampX = x;
      lastStampY = y;
    }
  } else if (synthState.activeTool === "waves" && composition.liveWavePreview) {
    composition.liveWavePreview.x = x;
    composition.liveWavePreview.y = y;
    composition.liveWavePreview.depth = depth;
    composition.liveWavePreview.speed = Math.max(composition.liveWavePreview.speed * 0.92, speed);
  }
}

function onSculptEnd() {
  ui.sound.tick(340, 0.025);

  if (synthState.activeTool === "flow" && composition.liveFlowStroke) {
    const stroke = composition.liveFlowStroke;
    composition.liveFlowStroke = null;
    if (stroke.points.length === 1) {
      const p0 = stroke.points[0];
      const r = 0.045 * (1.2 - p0.depth * 0.6);
      stroke.points = Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * Math.PI * 2;
        return {
          x: constrain(p0.x + Math.cos(a) * r, 0.02, 0.98),
          y: constrain(p0.y + Math.sin(a) * r, 0.02, 0.98),
          vx: -Math.sin(a),
          vy: Math.cos(a),
          depth: p0.depth,
          speed: p0.speed,
        };
      });
    }
    composition.flowCurrents.push(stroke);
    if (composition.flowCurrents.length > MAX_FLOW_CURRENTS) composition.flowCurrents.shift();
    composition.history.push({ type: "flow", count: 1 });
    ui.hardware.logFeedbackPacket(composition, synthState, "CLICK");
  } else if (synthState.activeTool === "voronoi" && composition.liveCrystalCount > 0) {
    composition.history.push({ type: "voronoi", count: composition.liveCrystalCount });
    composition.liveCrystalCount = 0;
    ui.hardware.logFeedbackPacket(composition, synthState, "CLICK");
  } else if (synthState.activeTool === "waves" && composition.liveWavePreview) {
    composition.waveEmitters.push(composition.liveWavePreview);
    if (composition.waveEmitters.length > MAX_WAVE_EMITTERS) composition.waveEmitters.shift();
    composition.liveWavePreview = null;
    composition.history.push({ type: "wave", count: 1 });
    ui.hardware.logFeedbackPacket(composition, synthState, "PULSE");
  }

  ui.pulseNeoPixel();
  syncUI();
}

function plantCrystalCluster(x, y, depth, speed) {
  const clusterSize = depth > 0.68 || speed > 0.62 ? 3 : depth > 0.38 ? 2 : 1;
  const scatter = 0.045 - depth * 0.02 + speed * 0.045;

  for (let i = 0; i < clusterSize; i++) {
    if (composition.crystalNuclei.length >= MAX_CRYSTAL_NUCLEI) {
      composition.crystalNuclei.shift();
    }
    const ang = Math.random() * Math.PI * 2;
    const rad = i === 0 ? 0 : (0.35 + Math.random() * 0.65) * scatter;
    composition.crystalNuclei.push({
      x: constrain(x + Math.cos(ang) * rad, 0.03, 0.97),
      y: constrain(y + Math.sin(ang) * rad, 0.03, 0.97),
      depth, speed,
      palette: synthState.palette,
      toneBias: Math.random(),
      phase: Math.random() * Math.PI * 2,
    });
    composition.liveCrystalCount++;
  }
}

// ---------------------------------------------------------------------------
// Live Canvas Overlays (Excluded from HD Export)
// ---------------------------------------------------------------------------
function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawEmptyCanvasGuide() {
  if (tutorialState.stage === "grip" || tutorialState.stage === "pinch") return;

  const total =
    composition.flowCurrents.length +
    composition.crystalNuclei.length +
    composition.waveEmitters.length +
    (composition.liveFlowStroke ? 1 : 0) +
    (composition.liveWavePreview ? 1 : 0);
  if (total > 0) return;

  if (tutorialState.stage === "synth") {
    const [r, g, b] = synthState.palette.accentRgb;
    push();
    textAlign(CENTER, CENTER);
    noStroke();
    fill(255, 255, 255, 165);
    textFont("sans-serif");
    textSize(Math.max(14, Math.min(20, width * 0.022)));
    text("Pinch & move your left hand to compose", width * 0.5, height * 0.48);

    fill(r, g, b, 200);
    textFont("monospace");
    textSize(Math.max(11, Math.min(13, width * 0.015)));
    text("1 ART MODE  ·  2 COLOR PALETTE  ·  3 HOLD TO PAUSE", width * 0.5, height * 0.54);
    pop();
    return;
  }

  const ctx = typeof drawingContext !== "undefined" ? drawingContext : null;
  if (!ctx) return;

  ctx.save();

  // Cover-fit the physical controller photo, keeping all 3 buttons framed on both 16:9 and 9:16
  const imgW = controllerBgReady && controllerBgImg.naturalWidth ? controllerBgImg.naturalWidth : 1024;
  const imgH = controllerBgReady && controllerBgImg.naturalHeight ? controllerBgImg.naturalHeight : 829;
  const scale = Math.max(width / imgW, height / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const dx = (width - drawW) * 0.96;
  const dy = (height - drawH) * 0.53;

  if (controllerBgReady && controllerBgImg) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(controllerBgImg, dx, dy, drawW, drawH);
  } else {
    ctx.fillStyle = "#5c3b21";
    ctx.fillRect(0, 0, width, height);
  }

  // Soft warm-dark scrim across the brown tabletop so labels stay crisp while the controller shines
  const controllerLeftX = dx + 0.665 * drawW;
  const scrim = ctx.createLinearGradient(0, 0, width, 0);
  scrim.addColorStop(0, "rgba(15, 10, 7, 0.52)");
  scrim.addColorStop(Math.max(0.15, Math.min(0.75, controllerLeftX / width)), "rgba(15, 10, 7, 0.24)");
  scrim.addColorStop(1, "rgba(15, 10, 7, 0.05)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Compute callout card layout inside the brown tabletop area to the left of the controller
  const compact = controllerLeftX < 250;
  const marginX = compact ? 10 : Math.max(24, width * 0.045);
  const leaderGap = compact ? 14 : Math.max(28, width * 0.042);
  const maxCardW = Math.max(118, controllerLeftX - marginX - leaderGap);
  const cardW = Math.min(compact ? 170 : 300, maxCardW);
  const cardH = compact ? 42 : Math.max(54, Math.min(68, height * 0.11));
  const cardRightX = Math.max(marginX + cardW, controllerLeftX - leaderGap);
  const cardX = Math.max(marginX, cardRightX - cardW);

  const fontSans = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif';
  const fontMono = '"SF Mono", ui-monospace, Menlo, Monaco, Consolas, monospace';
  const titleSize = compact ? 12 : Math.max(14, Math.min(18, cardH * 0.28));
  const subSize = compact ? 10 : Math.max(11, Math.min(13, cardH * 0.2));
  const badgeSize = compact ? 22 : Math.max(28, Math.min(34, cardH * 0.52));

  for (let i = 0; i < INITIAL_SCREEN_BUTTONS.length; i++) {
    const btn = INITIAL_SCREEN_BUTTONS[i];
    const targetX = dx + btn.edgeNx * drawW;
    const btnY = dy + btn.ny * drawH;
    const cardY = btnY - cardH * 0.5;

    // Leader line from the brown-area label card straight to the red button bezel
    ctx.save();
    ctx.strokeStyle = "rgba(255, 242, 228, 0.85)";
    ctx.lineWidth = compact ? 1.5 : 2;
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(cardX + cardW, btnY);
    ctx.lineTo(targetX - 5, btnY);
    ctx.stroke();

    // Anchor dot right at the button bezel edge
    ctx.fillStyle = "#fff4e6";
    ctx.beginPath();
    ctx.arc(targetX - 4, btnY, compact ? 3.5 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(168, 28, 36, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Frosted dark-wood label card in the brown area
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 12);
    ctx.fillStyle = "rgba(20, 14, 11, 0.78)";
    ctx.fill();
    ctx.restore();

    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 12);
    ctx.strokeStyle = "rgba(255, 238, 220, 0.26)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Red-accented button number badge matching the physical red switches
    const padX = compact ? 8 : 13;
    const badgeX = cardX + padX;
    const badgeY = btnY - badgeSize * 0.5;
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 8);
    ctx.fillStyle = "rgba(176, 30, 38, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 210, 200, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#fff8f2";
    ctx.font = `700 ${compact ? 11 : 14}px ${fontMono}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(btn.key, badgeX + badgeSize * 0.5, btnY + 0.5);

    // Button title & subtitle
    const textX = badgeX + badgeSize + (compact ? 8 : 12);
    ctx.textAlign = "left";
    ctx.fillStyle = "#fff8f0";
    ctx.font = `650 ${titleSize}px ${fontSans}`;
    if (compact) {
      ctx.textBaseline = "middle";
      ctx.fillText(btn.title, textX, btnY);
    } else {
      ctx.textBaseline = "alphabetic";
      ctx.fillText(btn.title, textX, btnY - 2);
      ctx.fillStyle = "rgba(255, 234, 214, 0.78)";
      ctx.font = `500 ${subSize}px ${fontSans}`;
      ctx.fillText(btn.sub, textX, btnY + subSize + 4);
    }
  }

  ctx.restore();
}

function drawSculptOverlays() {
  const [r, g, b] = synthState.palette.accentRgb;
  const toolLabel = ui.TOOL_LABELS[synthState.activeTool];

  if (composition.liveFlowStroke && composition.liveFlowStroke.points.length > 1) {
    const pts = composition.liveFlowStroke.points;
    push();
    noFill();
    stroke(r, g, b, 150);
    strokeWeight(1.8);
    beginShape();
    for (let i = 0; i < pts.length; i++) vertex(pts[i].x * width, pts[i].y * height);
    endShape();
    pop();
  }

  if (synthState.activeTool === "waves" && !ui.isHudHidden() && composition.waveEmitters.length > 0) {
    push();
    for (let i = 0; i < composition.waveEmitters.length; i++) {
      const e = composition.waveEmitters[i];
      const [er, eg, eb] = (e.palette || synthState.palette).accentRgb;
      noFill();
      stroke(er, eg, eb, 145);
      strokeWeight(1.4);
      circle(e.x * width, e.y * height, 14 + e.depth * 10);
      noStroke();
      fill(255, 255, 255, 190);
      circle(e.x * width, e.y * height, 4);
    }
    pop();
  }

  const showHand = tracker.hand.detected;
  const showMouse = !showHand && tracker.mouse.active;
  if (!showHand && !showMouse) return;

  const rx = (showHand ? tracker.hand.normX : tracker.mouse.normX) * width;
  const ry = (showHand ? tracker.hand.normY : tracker.mouse.normY) * height;
  const isActive = showHand ? tracker.hand.isPinched : tracker.mouse.active;
  const depth = showHand ? tracker.hand.depth : synthState.currentDepth;
  const speed = showHand ? tracker.hand.speed : tracker.mouse.speed;
  const concRadius = lerp(52, 16, depth);

  push();
  noFill();
  if (isActive) {
    stroke(r, g, b, 235);
    strokeWeight(2.2 + speed * 1.4);
    circle(rx, ry, concRadius * 2);

    if (speed > 0.12) {
      stroke(255, 255, 255, 190);
      strokeWeight(1.6);
      arc(rx, ry, concRadius * 2 + 12, concRadius * 2 + 12, -HALF_PI, -HALF_PI + speed * TWO_PI);
    }

    stroke(255, 255, 255, 220);
    strokeWeight(1.2);
    circle(rx, ry, 8);

    noStroke();
    fill(255, 255, 255, 220);
    textFont("monospace");
    textSize(10);
    textAlign(CENTER, TOP);
    text(`${toolLabel} · D${Math.round(depth * 100)}% · S${Math.round(speed * 100)}%`, rx, ry + concRadius + 10);
  } else {
    stroke(255, 255, 255, 110);
    strokeWeight(1.2);
    circle(rx, ry, concRadius * 2);
    noStroke();
    fill(255, 255, 255, 145);
    circle(rx, ry, 4);
  }
  pop();
}

// ---------------------------------------------------------------------------
// Actions: Tools, Undo, Clear, Palette, Framing & HD Export
// ---------------------------------------------------------------------------
function selectTool(toolId) {
  if (synthState.isSculpting) {
    onSculptEnd();
    synthState.isSculpting = false;
  }
  synthState.activeTool = toolId;
  syncActivePalette();
  ui.sound.setMode(toolId, synthState.palette);
  ui.sound.tick(toolId === "flow" ? 440 : toolId === "voronoi" ? 523.25 : 587.33, 0.045);
  ui.pulseNeoPixel();
  syncUI();
  ui.showToast({
    type: "mode",
    tool: toolId,
    announcement: `Mode: ${ui.TOOL_LABELS[toolId]}`,
  });
  ui.hardware.logFeedbackPacket(composition, synthState, "CLICK");
}

function cycleTool() {
  if (postExportState.open) {
    exitPostExportScreen();
    return;
  }
  if (confirmGripButton(1)) return;
  const modes = ["flow", "voronoi", "waves"];
  selectTool(modes[(modes.indexOf(synthState.activeTool) + 1) % modes.length]);
}

function setScenePaused(paused) {
  if (tutorialState.stage === "grip") {
    if (paused) confirmGripButton(3);
    return;
  }
  if (synthState.isPaused === paused) return;
  synthState.isPaused = paused;
  engine?.setPaused?.(paused, composition);
  ui.sound.setPaused(paused);
  syncUI();
}

async function toggleSound() {
  await ui.sound.toggle(synthState.palette, synthState.activeTool);
  syncUI();
}

function undoLastGesture() {
  const last = composition.history.pop();
  if (!last) {
    ui.showToast("Canvas is already empty.");
    ui.sound.tick(240, 0.04);
    return;
  }

  if (last.type === "flow") {
    composition.flowCurrents.pop();
    if (composition.flowCurrents.length === 0) engine.clearFlowTrails();
    ui.showToast("Undid last Flow current");
  } else if (last.type === "voronoi") {
    for (let i = 0; i < last.count; i++) composition.crystalNuclei.pop();
    ui.showToast("Undid last Voronoi shard cluster");
  } else if (last.type === "wave") {
    composition.waveEmitters.pop();
    ui.showToast("Undid last Wave emitter");
  }

  pruneEmptyLayers();
  ui.sound.tick(311.13, 0.045);
  syncUI();
  ui.hardware.logFeedbackPacket(composition, synthState, "CLICK");
}

function clearCanvasComposition() {
  composition.flowCurrents = [];
  composition.crystalNuclei = [];
  composition.waveEmitters = [];
  composition.layerOrder = [];
  composition.history = [];
  composition.liveFlowStroke = null;
  composition.liveWavePreview = null;
  composition.liveCrystalCount = 0;
  composition.seed = Math.floor(Math.random() * 900000) + 10000;
  engine.clearFlowTrails();

  ui.sound.tick(261.63, 0.06);
  ui.showToast("Cleared canvas — ready for a fresh composition");
  syncUI();
  ui.hardware.logFeedbackPacket(composition, synthState, "PULSE");
}

function cyclePalette() {
  if (postExportState.open) {
    resetToTutorial();
    return;
  }
  if (confirmGripButton(2)) return;
  const tool = synthState.activeTool;
  synthState.toolPaletteIndices[tool] =
    (synthState.toolPaletteIndices[tool] + 1) % window.WALLPAPER_PALETTES.length;
  syncActivePalette();
  ui.sound.tick(587.33, 0.05);
  ui.sound.updateChord(synthState.palette);
  syncUI();
  ui.showToast({
    type: "color",
    palette: synthState.palette,
    announcement: `Next ${ui.TOOL_LABELS[tool]} Color: ${synthState.palette.name}`,
  });
  ui.hardware.logFeedbackPacket(composition, synthState, "PULSE");
}

const EXPORT_DOUBLE_TAP_MS = 320;
const CLIP_DURATION_MS = 10000;

let isExporting = false;
let exportTapTimer = null;
let clipRecorder = null;
let clipCountdownTimer = null;
let clipStopTimer = null;

function handleExportTrigger() {
  // If already recording a 10s clip, pressing E stops and saves early
  if (clipRecorder && clipRecorder.state === "recording") {
    stopClipRecording();
    return;
  }
  if (isExporting) return;

  if (exportTapTimer) {
    clearTimeout(exportTapTimer);
    exportTapTimer = null;
    exportTenSecondClip();
  } else {
    exportTapTimer = setTimeout(() => {
      exportTapTimer = null;
      exportHighResWallpaper();
    }, EXPORT_DOUBLE_TAP_MS);
  }
}

function pickSupportedVideoMime() {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    { mime: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm;codecs=vp8", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) return c;
  }
  return { mime: "", ext: "webm" };
}

function exportTenSecondClip() {
  if (!artBuffer || !artBuffer.elt || typeof artBuffer.elt.captureStream !== "function") {
    ui.showToast("Video recording is not supported in this browser.");
    return;
  }
  const format = pickSupportedVideoMime();
  if (!format) {
    ui.showToast("MediaRecorder is not supported in this browser.");
    return;
  }

  // Record directly from artBuffer (100% pure generative artwork — zero HUD, reticle, or webcam PiP)
  const stream = artBuffer.elt.captureStream(30);
  const chunks = [];
  const opts = format.mime
    ? { mimeType: format.mime, videoBitsPerSecond: 12000000 }
    : { videoBitsPerSecond: 12000000 };

  try {
    clipRecorder = new MediaRecorder(stream, opts);
  } catch (err) {
    console.warn("MediaRecorder init failed:", err);
    ui.showToast("Could not start clip recording.");
    clipRecorder = null;
    return;
  }

  let remainingSec = Math.round(CLIP_DURATION_MS / 1000);
  ui.setRecordingState(true, remainingSec);
  ui.sound.tick(659.25, 0.05);
  ui.showToast(`Recording 10s artwork clip… (press E to stop early)`);
  ui.hardware.logFeedbackPacket(composition, synthState, "PULSE");

  clipRecorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  clipRecorder.onstop = () => {
    clearInterval(clipCountdownTimer);
    clearTimeout(clipStopTimer);
    clipCountdownTimer = null;
    clipStopTimer = null;
    stream.getTracks().forEach((t) => t.stop());

    const blobType = format.mime || "video/webm";
    const blob = new Blob(chunks, { type: blobType });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const tag = `${composition.flowCurrents.length}f-${composition.crystalNuclei.length}v-${composition.waveEmitters.length}w`;
    const a = document.createElement("a");
    a.href = url;
    a.download = `wallpaper-clip-10s-${tag}-${stamp}.${format.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    clipRecorder = null;
    ui.setRecordingState(false, 0);
    shutterFlash = 0.8;
    ui.sound.exportChime(synthState.palette);
    ui.pulseNeoPixel();
    ui.showToast(`Saved 10s clip (.${format.ext})`);
    ui.hardware.logFeedbackPacket(composition, synthState, "EXPORT_BUZZ");
    openPostExportScreen(`Saved 10s clip (.${format.ext})`);
  };

  clipRecorder.start(250);

  clipCountdownTimer = setInterval(() => {
    remainingSec = Math.max(1, remainingSec - 1);
    ui.setRecordingState(true, remainingSec);
  }, 1000);

  clipStopTimer = setTimeout(() => {
    stopClipRecording();
  }, CLIP_DURATION_MS);
}

function stopClipRecording() {
  if (clipRecorder && clipRecorder.state === "recording") {
    clipRecorder.stop();
  }
}

function exportHighResWallpaper() {
  if (isExporting) return;
  isExporting = true;

  const mode = ASPECT_MODES[synthState.aspectIndex];
  ui.showToast(`Rendering 4K PNG (${mode.exportW}×${mode.exportH})…`);

  // Defer one tick so the rendering toast paints immediately before 4K sharpen + PNG encode
  setTimeout(() => {
    try {
      const exportG = createGraphics(mode.exportW, mode.exportH);
      exportG.pixelDensity(1);
      engine.renderComposite(exportG, composition, synthState, true);

      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const tag = `${composition.flowCurrents.length}f-${composition.crystalNuclei.length}v-${composition.waveEmitters.length}w`;
      saveCanvas(exportG, `wallpaper-4K-${tag}-${synthState.palette.id}-${mode.exportW}x${mode.exportH}-${stamp}.png`);
      exportG.remove();

      shutterFlash = 1;
      ui.sound.exportChime(synthState.palette);
      ui.pulseNeoPixel();
      ui.showToast(`Saved 4K PNG (${mode.exportW}×${mode.exportH})`);
      ui.hardware.logFeedbackPacket(composition, synthState, "EXPORT_BUZZ");
      openPostExportScreen(`Saved 4K PNG (${mode.exportW}×${mode.exportH})`);
    } finally {
      isExporting = false;
    }
  }, 25);
}

function openPostExportScreen(summary) {
  postExportState.open = true;
  postExportState.summary = summary || "Wallpaper saved";
  ui?.syncPostExport?.(postExportState);
}

function exitPostExportScreen() {
  if (!postExportState.open) return;
  postExportState.open = false;
  ui?.sound?.tick?.(523.25, 0.05);
  ui?.syncPostExport?.(postExportState);
}

function resetToTutorial() {
  if (!postExportState.open) return;
  postExportState.open = false;
  ui?.syncPostExport?.(postExportState);
  clearCanvasComposition();
  if (synthState.isPaused) {
    setScenePaused(false);
  }
  startTutorial();
}

function toggleAspectRatio() {
  if (clipRecorder && clipRecorder.state === "recording") {
    stopClipRecording();
  }
  synthState.aspectIndex = (synthState.aspectIndex + 1) % ASPECT_MODES.length;
  const dims = computeCanvasDisplaySize();
  resizeCanvas(dims.w, dims.h);
  rebuildArtBuffer();
  ui.sound.tick(392, 0.04);
  syncUI();
}

function adjustDepth(delta) {
  synthState.currentDepth = constrain(synthState.currentDepth + delta, 0, 1);
  ui.syncDepthMeter(synthState.currentDepth);
  ui.syncStatusText(composition, synthState, tracker);
}

// ---------------------------------------------------------------------------
// Keyboard & Mouse Input Delegation
// ---------------------------------------------------------------------------
function keyPressed(event) {
  if (event && event.repeat) return;
  if (event?.target?.matches("input, textarea, select, [contenteditable='true']")) return;
  const k = (key || "").toLowerCase();

  if (key === "1" || key === "2" || key === "3") { ui.hardware.pressDown(Number(key), "keyboard"); return false; }
  if (tutorialState.stage === "buttons") {
    const onControl = event?.target?.closest?.("button, a");
    if (!onControl && (keyCode === RIGHT_ARROW || keyCode === ENTER || key === " ")) { setTutorialStage("synth"); return false; }
    if (!onControl && keyCode === LEFT_ARROW) { setTutorialStage("pinch"); return false; }
  }
  if (k === "z" || keyCode === BACKSPACE) { undoLastGesture(); return false; }
  if (k === "x") { clearCanvasComposition(); return false; }
  if (k === "p") { cyclePalette(); return false; }
  if (k === "e") { handleExportTrigger(); return false; }
  if (k === "a") { toggleAspectRatio(); return false; }
  if (k === "m") { void toggleSound(); return false; }
  if (k === "c") { tracker.toggleCamPip(); syncUI(); return false; }
  if (k === "d") { ui.toggleDevMode(); syncUI(); return false; }
  if (k === "h") { ui.toggleHud(); return false; }
  if (keyCode === UP_ARROW || key === "=" || key === "+") { adjustDepth(0.08); return false; }
  if (keyCode === DOWN_ARROW || key === "-") { adjustDepth(-0.08); return false; }
}

function keyReleased() {
  if (key === "1" || key === "2" || key === "3") {
    ui.hardware.pressUp(Number(key), "keyboard");
    return false;
  }
}

function mousePressed(event) {
  if (event && event.target && mainCanvas && event.target === mainCanvas.elt) {
    tracker.startMouseDrag(constrain(mouseX / width, 0, 1), constrain(mouseY / height, 0, 1));
  }
}

function mouseReleased() {
  tracker.stopMouseDrag();
}

function mouseWheel(event) {
  if (event && event.target && mainCanvas && event.target === mainCanvas.elt) {
    adjustDepth(-Math.sign(event.delta) * 0.045);
    return false;
  }
}
