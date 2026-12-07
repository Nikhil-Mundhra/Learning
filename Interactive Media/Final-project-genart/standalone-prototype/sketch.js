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
  ui.bindEvents();
  syncUI();
  tracker.init();
}

function draw() {
  const dt = Math.max(0.008, Math.min(0.05, deltaTime / 1000));
  if (!synthState.isPaused) synthState.time += dt;

  // Editing remains live while paused; renderers freeze only autonomous motion.
  stepPointerAndGestures(dt);
  ui.sound.modulate({ x: synthState.pointerX, y: synthState.pointerY,
    depth: synthState.currentDepth, speed: synthState.currentSpeed,
    active: synthState.isSculpting, dt });

  engine.renderComposite(artBuffer, composition, synthState, false);
  image(artBuffer, 0, 0, width, height);

  // Non-exported live guides & overlays
  if (!ui.isHudHidden()) {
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

function syncActivePalette() {
  const idx = synthState.toolPaletteIndices[synthState.activeTool];
  synthState.palette = window.WALLPAPER_PALETTES[idx];
}

function syncUI() {
  ui.syncAll(composition, synthState, ASPECT_MODES[synthState.aspectIndex].label, tracker);
}

// ---------------------------------------------------------------------------
// Gesture Composition Stack (Stamp & Sketch + Chronological Layer Order)
// ---------------------------------------------------------------------------
function stepPointerAndGestures(dt) {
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
function drawEmptyCanvasGuide() {
  const total =
    composition.flowCurrents.length +
    composition.crystalNuclei.length +
    composition.waveEmitters.length +
    (composition.liveFlowStroke ? 1 : 0) +
    (composition.liveWavePreview ? 1 : 0);
  if (total > 0) return;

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
  text("1 FLOW CURRENTS  ·  2 VORONOI SHARDS  ·  3 WAVE EMITTERS", width * 0.5, height * 0.54);
  pop();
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
  ui.hardware.logFeedbackPacket(composition, synthState, "CLICK");
}

function cycleTool() {
  const modes = ["flow", "voronoi", "waves"];
  selectTool(modes[(modes.indexOf(synthState.activeTool) + 1) % modes.length]);
}

function setScenePaused(paused) {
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
  const tool = synthState.activeTool;
  synthState.toolPaletteIndices[tool] =
    (synthState.toolPaletteIndices[tool] + 1) % window.WALLPAPER_PALETTES.length;
  syncActivePalette();
  ui.sound.tick(587.33, 0.05);
  ui.sound.updateChord(synthState.palette);
  syncUI();
  ui.showToast(`Next ${ui.TOOL_LABELS[tool]} Color: ${synthState.palette.name}`);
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
    } finally {
      isExporting = false;
    }
  }, 25);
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
