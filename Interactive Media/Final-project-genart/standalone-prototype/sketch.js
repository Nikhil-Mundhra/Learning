/**
 * Tactile Wallpaper Synth — 3-Layer Mixer Standalone Prototype
 *
 * Right-hand 3 Tactile Buttons (mapped to keys [1], [2], [3] for testing):
 *   Button [1] Flow Field   -> Tap: Add/Focus/Remove Flow layer   | Hold (0.5s) or [R]: Mutate seed
 *   Button [2] Voronoi      -> Tap: Add/Focus/Remove Voronoi      | Hold (0.5s) or [P]: Cycle Palette
 *   Button [3] Wave Ripples -> Tap: Add/Focus/Remove Wave layer   | Hold (0.5s) or [E]: Export HD PNG
 *
 * Left-hand ml5.js HandPose:
 *   Pinch thumb + index     -> Place the active layer's SOURCE at your hand pointer
 *   Move hand closer/far    -> Control CONCENTRATION (hand depth via palm size)
 *   Release pinch           -> Lock layer in place so you can layer another art type!
 *
 * Mouse testing fallback (no camera needed):
 *   Click + Drag canvas     -> Place active layer source (X, Y)
 *   Scroll Wheel / ↑ ↓      -> Adjust depth / concentration (0..100%)
 */

const ASPECT_MODES = [
  { id: "desktop", label: "16:9 Desktop", liveW: 1280, liveH: 720, exportW: 1920, exportH: 1080 },
  { id: "phone", label: "9:16 Phone", liveW: 630, liveH: 1120, exportW: 1080, exportH: 1920 },
];

const LAYER_ORDER = ["flow", "voronoi", "waves"];
const BUTTON_TO_LAYER = { 1: "flow", 2: "voronoi", 3: "waves" };
const LAYER_LABELS = { flow: "FLOW", voronoi: "VORONOI", waves: "WAVES" };

// Unified multi-layer synth state (every layer keeps its own sculpted source + depth!)
const synthState = {
  paletteIndex: 0,
  aspectIndex: 0,
  activeLayerId: "flow",
  isSculpting: false,
  time: 0,
  palette: null,
  layers: {
    flow: { enabled: true, x: 0.38, y: 0.48, depth: 0.56, tilt: 0.12, seed: 24811 },
    voronoi: { enabled: false, x: 0.56, y: 0.52, depth: 0.52, tilt: -0.08, seed: 51923 },
    waves: { enabled: false, x: 0.64, y: 0.44, depth: 0.48, tilt: 0.18, seed: 78204 },
  },
};

let mixer = null;
let artBuffer = null;
let mainCanvas = null;

// ml5.js HandPose state
let video = null;
let handPose = null;
let hands = [];
let cameraReady = false;
let modelReady = false;
let cameraFailed = false;
let showCamPip = true;

// Pinch + Depth tracking (palm-size normalized for both pinch ratio and screen closeness)
const handTracker = {
  detected: false,
  isPinched: false,
  normX: 0.5,
  normY: 0.5,
  depth: 0.5, // 0 = far from screen, 1 = close to screen
  tilt: 0,
  pinchRatio: 1,
  activeHand: null,
};

// Mouse fallback for testing without camera
let mouseSculpting = false;
let lastMouseX = 0;

// UI polish state
let shutterFlash = 0;
let toastTimer = null;

// Subtle p5.sound ambient synth
const soundSynth = {
  enabled: false,
  initialized: false,
  oscs: [],
  filter: null,
  masterGain: null,
  clickOsc: null,
  clickEnv: null,
};

// ---------------------------------------------------------------------------
// 3-Button Hardware Bridge (Short Tap vs. 480ms Hold — ready for p5.webserial)
// ---------------------------------------------------------------------------
const HOLD_MS = 480;
const HardwareBridge = {
  _downAt: {},
  _holdTimers: {},
  _holdFired: {},
  _lastTapMs: {},

  pressDown(btnNum) {
    if (this._downAt[btnNum]) return;
    this._downAt[btnNum] = performance.now();
    this._holdFired[btnNum] = false;
    setHardwareButtonPressedUI(btnNum, true);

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
    setHardwareButtonPressedUI(btnNum, false);

    if (!wasHold) {
      const now = performance.now();
      if (now - (this._lastTapMs[btnNum] || 0) < 120) return;
      this._lastTapMs[btnNum] = now;
      this.onTap(btnNum);
    }
  },

  onTap(btnNum) {
    const layerId = BUTTON_TO_LAYER[btnNum];
    if (!layerId) return;
    handleLayerButtonTap(layerId);
  },

  onHold(btnNum) {
    pulseNeoPixel();
    if (btnNum === 1) {
      reseedActiveLayer();
    } else if (btnNum === 2) {
      cyclePalette();
    } else if (btnNum === 3) {
      exportHighResWallpaper();
    }
  },

  /**
   * Builds the compact command packet p5.webserial will send to Arduino Uno
   * (NeoPixel RGB, 2-line OLED readout, and haptic pulse trigger).
   */
  getArduinoFeedbackPacket(hapticCode = "NONE") {
    const pal = synthState.palette;
    const [r, g, b] = pal.accentRgb;
    const activeNames = LAYER_ORDER.filter((id) => synthState.layers[id].enabled)
      .map((id) => LAYER_LABELS[id])
      .join("+");
    const focused = synthState.layers[synthState.activeLayerId];
    const depthPct = Math.round(focused.depth * 100);
    return {
      led: `C:${r},${g},${b}`,
      oled1: `T1:MIX ${activeNames}`,
      oled2: `T2:${LAYER_LABELS[synthState.activeLayerId]} D${depthPct}% ${synthState.isSculpting ? "LIVE" : "LOCK"}`,
      haptic: `H:${hapticCode}`,
    };
  },
};

// ---------------------------------------------------------------------------
// p5.js Lifecycle
// ---------------------------------------------------------------------------
function setup() {
  mixer = window.createArtMixer();
  synthState.palette = window.WALLPAPER_PALETTES[synthState.paletteIndex];

  const dims = computeCanvasDisplaySize();
  mainCanvas = createCanvas(dims.w, dims.h);
  mainCanvas.parent("stage-root");
  pixelDensity(Math.min(window.devicePixelRatio || 1, 2));

  rebuildArtBuffer();
  bindUIEvents();
  syncUI();
  initHandTracking();
}

function draw() {
  const dt = Math.min(0.05, deltaTime / 1000);
  synthState.time += dt;

  updateHandSculpting();
  updateSoundModulation();

  // Render composite of all enabled layers onto clean offscreen artBuffer
  mixer.renderComposite(artBuffer, synthState, false);

  // Present artwork on screen
  image(artBuffer, 0, 0, width, height);

  // Live interaction overlays (never exported)
  drawSourceOverlays();
  if (showCamPip && cameraReady) {
    drawWebcamPip();
  }

  // Export shutter pulse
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
// Canvas Sizing & Offscreen Art Buffer
// ---------------------------------------------------------------------------
function computeCanvasDisplaySize() {
  const mode = ASPECT_MODES[synthState.aspectIndex];
  const targetRatio = mode.liveW / mode.liveH;
  const padW = windowWidth - 36;
  const padH = windowHeight - 36;
  let w = padW;
  let h = w / targetRatio;
  if (h > padH) {
    h = padH;
    w = h * targetRatio;
  }
  return { w: Math.max(300, Math.floor(w)), h: Math.max(300, Math.floor(h)) };
}

function rebuildArtBuffer() {
  const mode = ASPECT_MODES[synthState.aspectIndex];
  if (artBuffer) artBuffer.remove();
  artBuffer = createGraphics(mode.liveW, mode.liveH);
  artBuffer.pixelDensity(1);
  mixer.resetAll();
}

// ---------------------------------------------------------------------------
// ml5.js HandPose Setup, Pinch Sculpting & Depth (Closeness) Sensing
// ---------------------------------------------------------------------------
function initHandTracking() {
  if (typeof ml5 === "undefined" || !ml5.handPose) {
    cameraFailed = true;
    setTrackingStatus("fallback", "ml5 unavailable · Drag + Scroll");
    return;
  }

  try {
    video = createCapture(
      {
        video: { width: 320, height: 240, facingMode: "user" },
        audio: false,
      },
      () => {
        cameraReady = true;
        tryStartDetection();
      }
    );
    video.size(320, 240);
    video.hide();

    if (video.elt && video.elt.addEventListener) {
      video.elt.addEventListener("error", handleCameraError);
    }

    setTimeout(() => {
      if (!cameraReady && !cameraFailed) {
        setTrackingStatus("fallback", "Allow camera or drag + scroll");
      }
    }, 4500);

    handPose = ml5.handPose({ flipped: true, maxHands: 2 }, () => {
      modelReady = true;
      tryStartDetection();
    });
  } catch (err) {
    console.warn("HandPose init failed, using mouse fallback:", err);
    handleCameraError();
  }
}

function handleCameraError() {
  cameraFailed = true;
  setTrackingStatus("fallback", "No camera · Drag + Scroll to sculpt");
}

function tryStartDetection() {
  if (cameraReady && modelReady && handPose && video) {
    handPose.detectStart(video, gotHands);
    setTrackingStatus("ready", "Locked · Pinch left hand to sculpt");
  }
}

function gotHands(results) {
  hands = results || [];
}

function getKeypoint(hand, name, fallbackIdx) {
  if (hand[name]) return hand[name];
  if (hand.keypoints && hand.keypoints[fallbackIdx]) return hand.keypoints[fallbackIdx];
  return null;
}

function pickSculptHand(detectedHands) {
  if (!detectedHands || detectedHands.length === 0) return null;
  if (detectedHands.length === 1) return detectedHands[0];
  const left = detectedHands.find((h) => (h.handedness || "").toLowerCase() === "left");
  if (left) return left;
  return detectedHands.reduce((best, cur) => {
    const bw = getKeypoint(best, "wrist", 0);
    const cw = getKeypoint(cur, "wrist", 0);
    return cw && bw && cw.x < bw.x ? cur : best;
  }, detectedHands[0]);
}

function updateHandSculpting() {
  const prevSculpting = synthState.isSculpting;
  const hand = pickSculptHand(hands);
  const targetLayer = synthState.layers[synthState.activeLayerId];

  if (hand && video && video.width > 0 && video.height > 0) {
    const thumb = getKeypoint(hand, "thumb_tip", 4);
    const index = getKeypoint(hand, "index_finger_tip", 8);
    const wrist = getKeypoint(hand, "wrist", 0);
    const midMcp = getKeypoint(hand, "middle_finger_mcp", 9);

    if (thumb && index && wrist && midMcp) {
      handTracker.detected = true;
      handTracker.activeHand = hand;

      // Palm size measures hand closeness (depth) to the webcam!
      const palmSize = Math.max(16, dist(wrist.x, wrist.y, midMcp.x, midMcp.y));
      const palmNorm = palmSize / video.height; // ~0.13 (far) .. ~0.44 (close)
      const rawDepth = constrain(map(palmNorm, 0.13, 0.43, 0, 1), 0, 1);
      handTracker.depth = lerp(handTracker.depth, rawDepth, 0.2);

      // Pinch distance normalized by palm size so pinching works reliably at ANY depth
      const pinchDist = dist(thumb.x, thumb.y, index.x, index.y);
      const ratio = pinchDist / palmSize;
      handTracker.pinchRatio = ratio;

      // Hysteresis band prevents flickering at the pinch boundary
      if (!handTracker.isPinched && ratio < 0.38) {
        handTracker.isPinched = true;
      } else if (handTracker.isPinched && ratio > 0.50) {
        handTracker.isPinched = false;
      }

      const midX = (thumb.x + index.x) * 0.5;
      const midY = (thumb.y + index.y) * 0.5;
      handTracker.normX = constrain(map(midX / video.width, 0.08, 0.92, 0, 1), 0, 1);
      handTracker.normY = constrain(map(midY / video.height, 0.1, 0.9, 0, 1), 0, 1);

      const handAngle = Math.atan2(midMcp.y - wrist.y, midMcp.x - wrist.x);
      let relAngle = handAngle + Math.PI * 0.5;
      if (relAngle > Math.PI) relAngle -= Math.PI * 2;
      if (relAngle < -Math.PI) relAngle += Math.PI * 2;
      handTracker.tilt = constrain(relAngle / 0.9, -1, 1);
    }
  } else {
    handTracker.detected = false;
    handTracker.isPinched = false;
    handTracker.activeHand = null;
  }

  // Sculpt ONLY while pinched (or mouse-dragging on canvas)
  if (handTracker.isPinched && targetLayer) {
    synthState.isSculpting = true;
    targetLayer.x = lerp(targetLayer.x, handTracker.normX, 0.2);
    targetLayer.y = lerp(targetLayer.y, handTracker.normY, 0.2);
    targetLayer.depth = lerp(targetLayer.depth, handTracker.depth, 0.18);
    targetLayer.tilt = lerp(targetLayer.tilt, handTracker.tilt, 0.14);
    syncDepthMeterUI();
  } else if (mouseSculpting && targetLayer) {
    synthState.isSculpting = true;
    const mx = constrain(mouseX / width, 0, 1);
    const my = constrain(mouseY / height, 0, 1);
    const vx = constrain((mouseX - lastMouseX) / 28, -1, 1);
    targetLayer.x = lerp(targetLayer.x, mx, 0.24);
    targetLayer.y = lerp(targetLayer.y, my, 0.24);
    targetLayer.tilt = lerp(targetLayer.tilt, constrain(targetLayer.tilt + vx * 0.08, -1, 1), 0.2);
    lastMouseX = mouseX;
  } else {
    synthState.isSculpting = false;
  }

  if (prevSculpting !== synthState.isSculpting) {
    syncHardwareStatusText();
    playTactileTick(synthState.isSculpting ? 520 : 340, 0.025);
  }
}

// ---------------------------------------------------------------------------
// Live Source Reticles & Optional Mirrored Cam PiP (never exported)
// ---------------------------------------------------------------------------
function drawSourceOverlays() {
  const [r, g, b] = synthState.palette.accentRgb;
  const activeId = synthState.activeLayerId;
  const activeLayer = synthState.layers[activeId];

  // Show faint source anchors for enabled layers while sculpting so mixing feels spatial
  if (synthState.isSculpting || handTracker.detected) {
    push();
    textFont("monospace");
    textSize(10);
    textAlign(CENTER, TOP);
    for (const id of LAYER_ORDER) {
      const layer = synthState.layers[id];
      if (!layer.enabled || id === activeId) continue;
      const lx = layer.x * width;
      const ly = layer.y * height;
      noFill();
      stroke(255, 255, 255, 75);
      strokeWeight(1);
      circle(lx, ly, 16);
      noStroke();
      fill(255, 255, 255, 110);
      text(LAYER_LABELS[id], lx, ly + 12);
    }
    pop();
  }

  // Active hand or mouse sculpting reticle with concentration ring
  if (handTracker.detected) {
    const rx = handTracker.normX * width;
    const ry = handTracker.normY * height;
    const conc = handTracker.isPinched ? activeLayer.depth : handTracker.depth;
    // Ring tightens as your hand moves closer (higher concentration)
    const concRadius = lerp(56, 18, conc);

    push();
    noFill();
    if (handTracker.isPinched) {
      // Glowing concentrated source reticle
      stroke(r, g, b, 235);
      strokeWeight(2.4);
      circle(rx, ry, concRadius * 2);
      stroke(255, 255, 255, 220);
      strokeWeight(1.2);
      circle(rx, ry, 10);
      line(rx - concRadius - 8, ry, rx - concRadius + 5, ry);
      line(rx + concRadius - 5, ry, rx + concRadius + 8, ry);
      line(rx, ry - concRadius - 8, rx, ry - concRadius + 5);
      line(rx, ry + concRadius - 5, rx, ry + concRadius + 8);

      noStroke();
      fill(255, 255, 255, 220);
      textFont("monospace");
      textSize(10);
      textAlign(CENTER, TOP);
      text(`${LAYER_LABELS[activeId]} · ${Math.round(conc * 100)}%`, rx, ry + concRadius + 10);
    } else {
      // Unlocked hover ring (shows pointer position + live depth preview without editing)
      stroke(255, 255, 255, 115);
      strokeWeight(1.3);
      circle(rx, ry, concRadius * 2);
      noStroke();
      fill(255, 255, 255, 145);
      circle(rx, ry, 4);
    }
    pop();
  } else if (mouseSculpting) {
    const rx = activeLayer.x * width;
    const ry = activeLayer.y * height;
    const concRadius = lerp(52, 18, activeLayer.depth);
    push();
    noFill();
    stroke(r, g, b, 230);
    strokeWeight(2.2);
    circle(rx, ry, concRadius * 2);
    stroke(255, 255, 255, 210);
    strokeWeight(1.2);
    circle(rx, ry, 8);
    noStroke();
    fill(255, 255, 255, 220);
    textFont("monospace");
    textSize(10);
    textAlign(CENTER, TOP);
    text(`${LAYER_LABELS[activeId]} · ${Math.round(activeLayer.depth * 100)}%`, rx, ry + concRadius + 8);
    pop();
  }
}

function drawWebcamPip() {
  const pipW = Math.min(148, width * 0.2);
  const pipH = pipW * 0.75;
  const x = 14;
  const y = 14;

  push();
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.roundRect(x, y, pipW, pipH, 10);
  drawingContext.clip();

  push();
  translate(x + pipW, y);
  scale(-1, 1);
  tint(255, 215);
  image(video, 0, 0, pipW, pipH);
  pop();

  noStroke();
  fill(8, 10, 16, 72);
  rect(x, y, pipW, pipH);

  if (handTracker.activeHand && video.width > 0) {
    const h = handTracker.activeHand;
    const sx = pipW / video.width;
    const sy = pipH / video.height;
    const thumb = getKeypoint(h, "thumb_tip", 4);
    const index = getKeypoint(h, "index_finger_tip", 8);
    const [r, g, b] = synthState.palette.accentRgb;

    if (h.keypoints) {
      noStroke();
      fill(255, 255, 255, 145);
      for (const kp of h.keypoints) {
        circle(x + kp.x * sx, y + kp.y * sy, 3);
      }
    }
    if (thumb && index) {
      stroke(handTracker.isPinched ? color(r, g, b) : color(255, 255, 255, 190));
      strokeWeight(handTracker.isPinched ? 2.5 : 1.3);
      line(x + thumb.x * sx, y + thumb.y * sy, x + index.x * sx, y + index.y * sy);
      noStroke();
      fill(handTracker.isPinched ? color(r, g, b) : color(255));
      circle(x + thumb.x * sx, y + thumb.y * sy, 5.5);
      circle(x + index.x * sx, y + index.y * sy, 5.5);
    }
  }
  drawingContext.restore();

  noFill();
  const [r, g, b] = synthState.palette.accentRgb;
  stroke(handTracker.isPinched ? color(r, g, b, 225) : color(255, 255, 255, 45));
  strokeWeight(handTracker.isPinched ? 2 : 1);
  rect(x, y, pipW, pipH, 10);
  pop();
}

// ---------------------------------------------------------------------------
// 3-Button Layer Mixing & Hold Actions
// ---------------------------------------------------------------------------
function handleLayerButtonTap(layerId) {
  const layer = synthState.layers[layerId];
  const enabledList = LAYER_ORDER.filter((id) => synthState.layers[id].enabled);

  if (!layer.enabled) {
    // Turn layer ON and focus it for left-hand sculpting
    layer.enabled = true;
    synthState.activeLayerId = layerId;
    if (layerId === "flow") mixer.resetLayer("flow");
    playTactileTick(493.88, 0.05);
  } else if (synthState.activeLayerId !== layerId) {
    // Layer is already in the mix -> focus it so the user can sculpt its source & depth
    synthState.activeLayerId = layerId;
    playTactileTick(440, 0.04);
  } else {
    // Already enabled & focused -> remove from mix (unless it is the only active layer)
    if (enabledList.length <= 1) {
      showToast("At least 1 art layer stays active — tap another button to mix!");
      playTactileTick(261.63, 0.04);
      return;
    }
    layer.enabled = false;
    const remaining = LAYER_ORDER.find((id) => synthState.layers[id].enabled);
    synthState.activeLayerId = remaining || "flow";
    playTactileTick(329.63, 0.045);
  }

  pulseNeoPixel();
  syncUI();
  logArduinoPacket("CLICK");
}

function reseedActiveLayer() {
  const id = synthState.activeLayerId;
  synthState.layers[id].seed = Math.floor(Math.random() * 900000) + 10000;
  mixer.resetLayer(id);
  playTactileTick(659.25, 0.05);
  showToast(`Mutated ${LAYER_LABELS[id]} seed`);
  syncUI();
  logArduinoPacket("PULSE");
}

function cyclePalette() {
  synthState.paletteIndex = (synthState.paletteIndex + 1) % window.WALLPAPER_PALETTES.length;
  synthState.palette = window.WALLPAPER_PALETTES[synthState.paletteIndex];
  playTactileTick(587.33, 0.05);
  updateSynthChord();
  syncUI();
  showToast(`Palette: ${synthState.palette.name}`);
  logArduinoPacket("PULSE");
}

function exportHighResWallpaper() {
  const mode = ASPECT_MODES[synthState.aspectIndex];
  const pal = synthState.palette;
  const activeNames = LAYER_ORDER.filter((id) => synthState.layers[id].enabled).join("-");

  const exportG = createGraphics(mode.exportW, mode.exportH);
  exportG.pixelDensity(1);
  mixer.renderComposite(exportG, synthState, true);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `wallpaper-${activeNames}-${pal.id}-${mode.exportW}x${mode.exportH}-${stamp}.png`;
  saveCanvas(exportG, filename);
  exportG.remove();

  shutterFlash = 1;
  playExportChime();
  pulseNeoPixel();
  showToast(`Saved ${mode.exportW}×${mode.exportH} PNG (${activeNames.toUpperCase()} · ${pal.name})`);
  logArduinoPacket("EXPORT_BUZZ");
}

function toggleAspectRatio() {
  synthState.aspectIndex = (synthState.aspectIndex + 1) % ASPECT_MODES.length;
  const dims = computeCanvasDisplaySize();
  resizeCanvas(dims.w, dims.h);
  rebuildArtBuffer();
  playTactileTick(392, 0.04);
  syncUI();
}

function adjustActiveDepth(delta) {
  const layer = synthState.layers[synthState.activeLayerId];
  layer.depth = constrain(layer.depth + delta, 0, 1);
  syncDepthMeterUI();
  syncHardwareStatusText();
}

function toggleHud() {
  const hidden = document.body.classList.toggle("hud-hidden");
  const restoreBtn = document.getElementById("hud-restore");
  if (restoreBtn) restoreBtn.hidden = !hidden;
}

// ---------------------------------------------------------------------------
// Subtle Ambient Synth (p5.sound — unlocked on user gesture)
// ---------------------------------------------------------------------------
function toggleSound() {
  if (typeof p5 === "undefined" || typeof p5.Oscillator === "undefined") {
    showToast("p5.sound library not loaded.");
    return;
  }

  if (!soundSynth.initialized) {
    userStartAudio();
    soundSynth.filter = new p5.LowPass();
    soundSynth.filter.freq(420);
    soundSynth.filter.res(2.2);

    soundSynth.masterGain = new p5.Gain();
    soundSynth.masterGain.amp(0);
    soundSynth.filter.disconnect();
    soundSynth.filter.connect(soundSynth.masterGain);
    soundSynth.masterGain.connect();

    const chord = synthState.palette.chordHz;
    for (let i = 0; i < 3; i++) {
      const osc = new p5.Oscillator(i === 0 ? "sine" : "triangle");
      osc.freq(chord[i]);
      osc.amp(i === 0 ? 0.16 : 0.08);
      osc.disconnect();
      osc.connect(soundSynth.filter);
      osc.start();
      soundSynth.oscs.push(osc);
    }

    soundSynth.clickOsc = new p5.Oscillator("sine");
    soundSynth.clickEnv = new p5.Envelope();
    soundSynth.clickEnv.setADSR(0.004, 0.06, 0.0, 0.05);
    soundSynth.clickEnv.setRange(0.14, 0);
    soundSynth.clickOsc.amp(soundSynth.clickEnv);
    soundSynth.clickOsc.start();

    soundSynth.initialized = true;
  }

  soundSynth.enabled = !soundSynth.enabled;
  if (soundSynth.enabled) {
    userStartAudio();
    soundSynth.masterGain.amp(0.3, 0.45);
    updateSynthChord();
  } else {
    soundSynth.masterGain.amp(0, 0.25);
  }
  syncUI();
}

function updateSynthChord() {
  if (!soundSynth.initialized) return;
  const chord = synthState.palette.chordHz;
  soundSynth.oscs.forEach((osc, i) => osc.freq(chord[i % chord.length], 0.35));
}

function updateSoundModulation() {
  if (!soundSynth.initialized || !soundSynth.enabled) return;
  const layer = synthState.layers[synthState.activeLayerId];
  // Closer hand (higher concentration) opens the low-pass filter brighter!
  const cutoff = map(layer.depth, 0, 1, 220, 1750);
  const sculptBoost = synthState.isSculpting ? 300 : 0;
  soundSynth.filter.freq(cutoff + sculptBoost, 0.08);
}

function playTactileTick(freqHz, duration = 0.04) {
  if (!soundSynth.initialized || !soundSynth.enabled) return;
  soundSynth.clickOsc.freq(freqHz);
  soundSynth.clickEnv.setADSR(0.003, duration, 0, 0.04);
  soundSynth.clickEnv.play(soundSynth.clickOsc);
}

function playExportChime() {
  if (!soundSynth.initialized || !soundSynth.enabled) return;
  playTactileTick(synthState.palette.chordHz[3] * 2, 0.12);
}

// ---------------------------------------------------------------------------
// Input Handlers (3-Button Keyboard Tap/Hold + Utility Shortcuts + Mouse/Wheel)
// ---------------------------------------------------------------------------
function keyPressed(event) {
  if (event && event.repeat) return;
  const k = (key || "").toLowerCase();

  if (key === "1" || key === "2" || key === "3") {
    HardwareBridge.pressDown(Number(key));
    return false;
  }
  if (k === "p") {
    cyclePalette();
    return false;
  }
  if (k === "e") {
    exportHighResWallpaper();
    return false;
  }
  if (k === "r") {
    reseedActiveLayer();
    return false;
  }
  if (k === "a") {
    toggleAspectRatio();
    return false;
  }
  if (k === "m") {
    toggleSound();
    return false;
  }
  if (k === "c") {
    showCamPip = !showCamPip;
    syncUI();
    return false;
  }
  if (k === "h") {
    toggleHud();
    return false;
  }
  if (keyCode === UP_ARROW || key === "=" || key === "+") {
    adjustActiveDepth(0.08);
    return false;
  }
  if (keyCode === DOWN_ARROW || key === "-") {
    adjustActiveDepth(-0.08);
    return false;
  }
}

function keyReleased() {
  if (key === "1" || key === "2" || key === "3") {
    HardwareBridge.pressUp(Number(key));
    return false;
  }
}

function mousePressed(event) {
  if (event && event.target && mainCanvas && event.target === mainCanvas.elt) {
    mouseSculpting = true;
    lastMouseX = mouseX;
  }
}

function mouseReleased() {
  mouseSculpting = false;
}

function mouseWheel(event) {
  // Scroll wheel adjusts active layer Depth (concentration) for mouse testing!
  if (event && event.target && mainCanvas && event.target === mainCanvas.elt) {
    const delta = -Math.sign(event.delta) * 0.045;
    adjustActiveDepth(delta);
    return false;
  }
}

function bindUIEvents() {
  // Support real press-and-hold on the 3 simulated tactile buttons too
  [1, 2, 3].forEach((n) => {
    const btn = document.getElementById(`hw-btn-${n}`);
    if (!btn) return;
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      HardwareBridge.pressDown(n);
    });
    btn.addEventListener("pointerup", () => HardwareBridge.pressUp(n));
    btn.addEventListener("pointerleave", () => {
      if (HardwareBridge._downAt[n]) HardwareBridge.pressUp(n);
    });
    btn.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
        e.preventDefault();
        HardwareBridge.pressDown(n);
      }
    });
    btn.addEventListener("keyup", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        HardwareBridge.pressUp(n);
      }
    });
  });

  document.getElementById("btn-palette")?.addEventListener("click", cyclePalette);
  document.getElementById("btn-export")?.addEventListener("click", exportHighResWallpaper);
  document.getElementById("btn-aspect")?.addEventListener("click", toggleAspectRatio);
  document.getElementById("btn-audio")?.addEventListener("click", toggleSound);
  document.getElementById("btn-cam")?.addEventListener("click", () => {
    showCamPip = !showCamPip;
    syncUI();
  });
  document.getElementById("btn-hud")?.addEventListener("click", toggleHud);
  document.getElementById("hud-restore")?.addEventListener("click", toggleHud);
}

// ---------------------------------------------------------------------------
// DOM / Simulated Arduino Feedback UI Sync
// ---------------------------------------------------------------------------
function syncUI() {
  const pal = synthState.palette;
  const mode = ASPECT_MODES[synthState.aspectIndex];
  const [r, g, b] = pal.accentRgb;

  document.documentElement.style.setProperty("--accent", `rgb(${r}, ${g}, ${b})`);
  document.documentElement.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);

  const palPill = document.getElementById("palette-pill-label");
  const aspectLbl = document.getElementById("aspect-label");
  const audioBtn = document.getElementById("btn-audio");
  const audioLbl = document.getElementById("audio-label");
  const camBtn = document.getElementById("btn-cam");

  if (palPill) palPill.textContent = pal.name;
  if (aspectLbl) aspectLbl.textContent = mode.label;
  if (audioBtn) audioBtn.setAttribute("aria-pressed", String(soundSynth.enabled));
  if (audioLbl) audioLbl.textContent = soundSynth.enabled ? "Sound On" : "Sound Off";
  if (camBtn) camBtn.setAttribute("aria-pressed", String(showCamPip));

  // Sync the 3 layer button states & badges
  [1, 2, 3].forEach((n) => {
    const id = BUTTON_TO_LAYER[n];
    const layer = synthState.layers[id];
    const isFocused = synthState.activeLayerId === id && layer.enabled;
    const btn = document.getElementById(`hw-btn-${n}`);
    const badge = document.getElementById(`badge-${id}`);

    if (btn) {
      btn.dataset.enabled = String(layer.enabled);
      btn.dataset.focused = String(isFocused);
    }
    if (badge) {
      badge.textContent = isFocused ? "SCULPT" : layer.enabled ? "IN MIX" : "OFF";
    }
  });

  syncDepthMeterUI();
  syncHardwareStatusText();
}

function syncDepthMeterUI() {
  const layer = synthState.layers[synthState.activeLayerId];
  const pct = Math.round(layer.depth * 100);
  document.documentElement.style.setProperty("--depth-pct", `${pct}%`);
  const valEl = document.getElementById("depth-val");
  if (valEl) valEl.textContent = `${pct}%`;
}

function syncHardwareStatusText() {
  const pal = synthState.palette;
  const activeNames = LAYER_ORDER.filter((id) => synthState.layers[id].enabled)
    .map((id) => LAYER_LABELS[id])
    .join(" + ");
  const focusedId = synthState.activeLayerId;
  const depthPct = Math.round(synthState.layers[focusedId].depth * 100);
  const stateLabel = synthState.isSculpting ? "SCULPTING" : "LOCKED";

  const oled1 = document.getElementById("oled-line-1");
  const oled2 = document.getElementById("oled-line-2");
  if (oled1) oled1.textContent = `MIX: ${activeNames} · ACTIVE: ${LAYER_LABELS[focusedId]}`;
  if (oled2) oled2.textContent = `${pal.shortName} · DEPTH ${depthPct}% · ${stateLabel}`;

  if (synthState.isSculpting) {
    setTrackingStatus(
      "sculpting",
      `${handTracker.isPinched ? "Pinched" : "Mouse"} · Sculpting ${LAYER_LABELS[focusedId]} (${depthPct}%)`
    );
  } else if (cameraReady && modelReady) {
    setTrackingStatus("ready", `Locked · Pinch left hand to sculpt ${LAYER_LABELS[focusedId]}`);
  }
}

function setTrackingStatus(state, text) {
  const pill = document.getElementById("tracking-status");
  const lbl = document.getElementById("tracking-label");
  if (pill) pill.dataset.state = state;
  if (lbl) lbl.textContent = text;
}

function setHardwareButtonPressedUI(btnNum, isDown) {
  const el = document.getElementById(`hw-btn-${btnNum}`);
  if (el) el.classList.toggle("is-pressed", isDown);
}

function pulseNeoPixel() {
  const np = document.getElementById("neopixel-preview");
  if (!np) return;
  np.classList.add("pulse");
  setTimeout(() => np.classList.remove("pulse"), 180);
}

function logArduinoPacket(hapticCode) {
  console.info("[Arduino TX Preview]", HardwareBridge.getArduinoFeedbackPacket(hapticCode));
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
    try {
      toast.showPopover();
    } catch (_) {
      toast.classList.add(":popover-open");
    }
  } else if (toast) {
    toast.classList.add(":popover-open");
  }

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (!toast) return;
    if (toast.contains(document.activeElement)) return;
    if (typeof toast.hidePopover === "function") {
      try {
        toast.hidePopover();
      } catch (_) {
        toast.classList.remove(":popover-open");
      }
    } else {
      toast.classList.remove(":popover-open");
    }
  }, 3600);
}
