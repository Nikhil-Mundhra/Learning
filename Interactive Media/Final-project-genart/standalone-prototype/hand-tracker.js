/**
 * Hand & Pointer Tracker (ml5.js HandPose + Mouse Fallback)
 *
 * Decouples async ml5 inference (~15-25 Hz) from 60fps canvas rendering using:
 *   - Comfortable inner camera zone mapping (20%..80% -> 0..1 canvas)
 *   - Palm-normalized pinch hysteresis + hand closeness (depth) + true ML velocity (speed)
 *   - 180ms lost-hand grace period + single-frame teleport outlier rejection
 *   - Automatic background-tab pause/resume via visibilitychange
 */

(function () {
  const CAM_MAP_MIN_X = 0.2;
  const CAM_MAP_MAX_X = 0.8;
  const CAM_MAP_MIN_Y = 0.2;
  const CAM_MAP_MAX_Y = 0.8;
  const HAND_LOST_GRACE_MS = 180;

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

  window.createHandTracker = function createHandTracker({ onStatus }) {
    let video = null;
    let handPose = null;
    let cameraReady = false;
    let modelReady = false;
    let cameraFailed = false;
    let detectingHands = false;
    let showCamPip = false;

    const hand = {
      detected: false,
      isPinched: false,
      normX: 0.5,
      normY: 0.5,
      targetX: 0.5,
      targetY: 0.5,
      velX: 0,
      velY: 0,
      depth: 0.55,
      targetDepth: 0.55,
      speed: 0,
      pinchRatio: 1,
      activeHand: null,
      lastSeenMs: 0,
      lastMlMs: 0,
      outlierCount: 0,
    };

    const mouse = {
      active: false,
      normX: 0.5,
      normY: 0.5,
      speed: 0,
    };

    function getVideoDims() {
      const vw = (video && video.elt && video.elt.videoWidth) || (video ? video.width : 0);
      const vh = (video && video.elt && video.elt.videoHeight) || (video ? video.height : 0);
      return { vw, vh };
    }

    function tryStartDetection() {
      if (cameraReady && modelReady && handPose && video && !document.hidden && !detectingHands) {
        handPose.detectStart(video, gotHands);
        detectingHands = true;
        onStatus("ready", "Ready · Pinch left hand to compose");
      }
    }

    function handleCameraError() {
      cameraFailed = true;
      onStatus("fallback", "No camera · Drag + Scroll to compose");
    }

    function gotHands(results) {
      const picked = pickSculptHand(results || []);
      const { vw, vh } = getVideoDims();
      if (!picked || vw <= 0 || vh <= 0) return;

      const thumb = getKeypoint(picked, "thumb_tip", 4);
      const index = getKeypoint(picked, "index_finger_tip", 8);
      const wrist = getKeypoint(picked, "wrist", 0);
      const midMcp = getKeypoint(picked, "middle_finger_mcp", 9);
      if (!thumb || !index || !wrist || !midMcp) return;

      const now = performance.now();
      const mlDt = hand.lastMlMs > 0 ? Math.max(0.016, Math.min(0.25, (now - hand.lastMlMs) / 1000)) : 0.05;

      const midX = (thumb.x + index.x) * 0.5;
      const midY = (thumb.y + index.y) * 0.5;
      const rawX = constrain(map(midX / vw, CAM_MAP_MIN_X, CAM_MAP_MAX_X, 0, 1), 0, 1);
      const rawY = constrain(map(midY / vh, CAM_MAP_MIN_Y, CAM_MAP_MAX_Y, 0, 1), 0, 1);

      // Reject single-frame MediaPipe teleport glitches (>36% of screen in one reading)
      if (hand.detected) {
        const jump = Math.hypot(rawX - hand.targetX, rawY - hand.targetY);
        if (jump > 0.36 && hand.outlierCount < 1) {
          hand.outlierCount++;
          return;
        }
      }
      hand.outlierCount = 0;

      const palmSize = Math.max(16, dist(wrist.x, wrist.y, midMcp.x, midMcp.y));
      const rawDepth = constrain(map(palmSize / vh, 0.13, 0.43, 0, 1), 0, 1);
      const ratio = dist(thumb.x, thumb.y, index.x, index.y) / palmSize;

      const wasDetected = hand.detected;
      hand.detected = true;
      hand.activeHand = picked;
      hand.lastSeenMs = now;
      hand.lastMlMs = now;
      hand.pinchRatio = ratio;
      hand.targetDepth = rawDepth;

      if (!hand.isPinched && ratio < 0.38) hand.isPinched = true;
      else if (hand.isPinched && ratio > 0.50) hand.isPinched = false;

      if (!wasDetected) {
        hand.normX = rawX;
        hand.normY = rawY;
        hand.targetX = rawX;
        hand.targetY = rawY;
        hand.depth = rawDepth;
        hand.velX = 0;
        hand.velY = 0;
        hand.speed = 0;
      } else {
        const vx = constrain((rawX - hand.targetX) / mlDt, -2.5, 2.5);
        const vy = constrain((rawY - hand.targetY) / mlDt, -2.5, 2.5);
        hand.velX = lerp(hand.velX, vx, 0.45);
        hand.velY = lerp(hand.velY, vy, 0.45);
        hand.speed = lerp(hand.speed, constrain(Math.hypot(vx, vy) / 1.5, 0, 1), 0.35);
        hand.targetX = rawX;
        hand.targetY = rawY;
      }
    }

    // Auto-pause ML inference & p5 draw loop when tab is backgrounded
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (handPose && detectingHands && typeof handPose.detectStop === "function") {
          handPose.detectStop();
          detectingHands = false;
        }
        if (typeof noLoop === "function") noLoop();
      } else {
        if (typeof loop === "function") loop();
        tryStartDetection();
      }
    });

    function init() {
      if (typeof ml5 === "undefined" || !ml5.handPose) {
        cameraFailed = true;
        onStatus("fallback", "ml5 unavailable · Drag + Scroll");
        return;
      }

      try {
        video = createCapture(
          {
            video: {
              width: { ideal: 320, max: 480 },
              height: { ideal: 240, max: 360 },
              frameRate: { ideal: 30 },
              facingMode: "user",
            },
            audio: false,
          },
          () => {
            cameraReady = true;
            tryStartDetection();
          }
        );
        video.hide();

        if (video.elt && video.elt.addEventListener) {
          video.elt.addEventListener("error", handleCameraError);
        }

        setTimeout(() => {
          if (!cameraReady && !cameraFailed) {
            onStatus("fallback", "Allow camera or drag + scroll");
          }
        }, 4500);

        handPose = ml5.handPose({ flipped: true, maxHands: 1, modelType: "lite" }, () => {
          modelReady = true;
          tryStartDetection();
        });
      } catch (err) {
        console.warn("HandPose init failed, using mouse fallback:", err);
        handleCameraError();
      }
    }

    function update(dt, fallbackDepth) {
      const now = performance.now();

      if (hand.detected) {
        const msSinceSeen = now - hand.lastSeenMs;
        if (msSinceSeen > HAND_LOST_GRACE_MS) {
          hand.detected = false;
          hand.isPinched = false;
          hand.activeHand = null;
          hand.velX = 0;
          hand.velY = 0;
          hand.speed *= 0.85;
        } else {
          const leadSec = Math.min(0.025, msSinceSeen / 1000);
          const aimX = constrain(hand.targetX + hand.velX * leadSec, 0, 1);
          const aimY = constrain(hand.targetY + hand.velY * leadSec, 0, 1);

          const posAlpha = 1 - Math.exp(-15 * dt);
          let stepX = (aimX - hand.normX) * posAlpha;
          let stepY = (aimY - hand.normY) * posAlpha;

          const stepMag = Math.hypot(stepX, stepY);
          const maxStep = 0.085;
          if (stepMag > maxStep) {
            const s = maxStep / stepMag;
            stepX *= s;
            stepY *= s;
          }

          hand.normX = constrain(hand.normX + stepX, 0, 1);
          hand.normY = constrain(hand.normY + stepY, 0, 1);
          hand.depth += (hand.targetDepth - hand.depth) * (1 - Math.exp(-9 * dt));
          hand.speed *= Math.exp(-2.5 * dt);
        }
      } else {
        hand.speed *= 0.85;
      }

      if (mouse.active) {
        const nextMX = constrain(mouseX / width, 0, 1);
        const nextMY = constrain(mouseY / height, 0, 1);
        const moveDist = Math.hypot(nextMX - mouse.normX, nextMY - mouse.normY);
        mouse.speed = lerp(mouse.speed, constrain((moveDist / dt) / 1.5, 0, 1), 0.3);
        mouse.normX = nextMX;
        mouse.normY = nextMY;
      } else {
        mouse.speed *= 0.82;
      }

      if (hand.isPinched) {
        return { active: true, source: "hand", x: hand.normX, y: hand.normY, depth: hand.depth, speed: hand.speed };
      }
      if (mouse.active) {
        return { active: true, source: "mouse", x: mouse.normX, y: mouse.normY, depth: fallbackDepth, speed: mouse.speed };
      }
      return { active: false, source: "none", x: hand.normX, y: hand.normY, depth: fallbackDepth, speed: 0 };
    }

    function drawWebcamPip(accentRgb) {
      if (!showCamPip || !cameraReady || !video) return;
      const { vw, vh } = getVideoDims();
      const safeW = vw || 320;
      const safeH = vh || 240;
      const pipW = Math.min(156, width * 0.2);
      const pipH = pipW * (safeH / safeW);
      const x = 14;
      const y = 14;
      const [r, g, b] = accentRgb;

      push();
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.roundRect(x, y, pipW, pipH, 8);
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

      // Active mapped canvas zone inside camera view
      noFill();
      stroke(255, 255, 255, 55);
      strokeWeight(1);
      rect(
        x + pipW * CAM_MAP_MIN_X,
        y + pipH * CAM_MAP_MIN_Y,
        pipW * (CAM_MAP_MAX_X - CAM_MAP_MIN_X),
        pipH * (CAM_MAP_MAX_Y - CAM_MAP_MIN_Y),
        4
      );

      if (hand.activeHand && vw > 0 && vh > 0) {
        const h = hand.activeHand;
        const sx = pipW / vw;
        const sy = pipH / vh;
        const thumb = getKeypoint(h, "thumb_tip", 4);
        const index = getKeypoint(h, "index_finger_tip", 8);

        if (h.keypoints) {
          noStroke();
          fill(255, 255, 255, 145);
          for (const kp of h.keypoints) {
            circle(x + kp.x * sx, y + kp.y * sy, 3);
          }
        }
        if (thumb && index) {
          stroke(hand.isPinched ? color(r, g, b) : color(255, 255, 255, 190));
          strokeWeight(hand.isPinched ? 2.5 : 1.3);
          line(x + thumb.x * sx, y + thumb.y * sy, x + index.x * sx, y + index.y * sy);
          noStroke();
          fill(hand.isPinched ? color(r, g, b) : color(255));
          circle(x + thumb.x * sx, y + thumb.y * sy, 5.5);
          circle(x + index.x * sx, y + index.y * sy, 5.5);
        }
      }
      drawingContext.restore();

      noFill();
      stroke(hand.isPinched ? color(r, g, b, 225) : color(255, 255, 255, 45));
      strokeWeight(hand.isPinched ? 2 : 1);
      rect(x, y, pipW, pipH, 8);
      pop();
    }

    return {
      init,
      update,
      drawWebcamPip,
      hand,
      mouse,
      isReady: () => cameraReady && modelReady,
      isCameraFailed: () => cameraFailed,
      isCamPipShown: () => showCamPip,
      toggleCamPip: () => {
        showCamPip = !showCamPip;
        return showCamPip;
      },
      startMouseDrag(nx, ny) {
        mouse.active = true;
        mouse.normX = nx;
        mouse.normY = ny;
        mouse.speed = 0;
      },
      stopMouseDrag() {
        mouse.active = false;
      },
    };
  };
})();
