/**
 * Tactile Wallpaper Synth — Coupled Physics & Gesture-Memory Engine
 *
 * Progression & Authorship (Directions 1 + 3 + 4):
 *   1. Gesture Memory (Stamp & Sketch):
 *      - Starts from a quiet, atmospheric canvas so every user builds a unique composition.
 *      - Flow Currents: Pinch & sweep paints persistent vector-field currents (speed = energy, depth = tightness).
 *      - Voronoi Crystals: Pinch plants persistent crystal nuclei (depth = tight cluster vs big shard, speed = scatter).
 *      - Wave Emitters: Pinch & release drops persistent harmonic oscillators (multiple emitters = unique interference).
 *      - Every gesture pushes onto an undoable history stack.
 *
 *   3. True Cross-Layer Physics (Emergent Synthesis):
 *      - Voronoi refracts Flow: Particles crossing a Voronoi facet edge bend optically and emit a prism glint!
 *      - Waves warp Voronoi: Planted crystal nuclei physically breathe and displace along live wave interference fronts!
 *      - Waves ripple Flow: Interference gradients add subtle harmonic undulation to nearby particle trails!
 *
 *   4. Expressive Hand Speed:
 *      - Slow pinch movement = smooth laminar silk currents, calm stained glass, meditative wave pulses.
 *      - Fast pinch sweep = electric high-velocity filaments, shattered crystal clusters, kinetic waves.
 */

(function () {
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Fast 5-tap Laplacian Unsharp Mask for razor-sharp 4K PNG exports (applied before film grain)
  function applyUnsharpMask(pg, amount = 0.42) {
    const ctx = pg.drawingContext;
    if (!ctx || typeof ctx.getImageData !== "function") return;
    const w = pg.width;
    const h = pg.height;
    if (w < 4 || h < 4) return;

    const img = ctx.getImageData(0, 0, w, h);
    const src = new Uint8ClampedArray(img.data);
    const dst = img.data;
    const row = w * 4;
    const centerW = 1 + 4 * amount;

    for (let y = 1; y < h - 1; y++) {
      let idx = y * row + 4;
      for (let x = 1; x < w - 1; x++) {
        // Sharpen RGB channels while leaving alpha untouched
        for (let c = 0; c < 3; c++) {
          const i = idx + c;
          const val =
            src[i] * centerW -
            amount * (src[i - 4] + src[i + 4] + src[i - row] + src[i + row]);
          dst[i] = val < 0 ? 0 : val > 255 ? 255 : val;
        }
        idx += 4;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  let grainTile = null;
  function applyFilmGrain(pg, strength = 15) {
    if (!grainTile) {
      grainTile = createGraphics(180, 180);
      grainTile.pixelDensity(1);
      grainTile.loadPixels();
      const rng = createRng(424242);
      for (let i = 0; i < grainTile.pixels.length; i += 4) {
        const v = Math.floor(rng() * 255);
        grainTile.pixels[i] = v;
        grainTile.pixels[i + 1] = v;
        grainTile.pixels[i + 2] = v;
        grainTile.pixels[i + 3] = 255;
      }
      grainTile.updatePixels();
    }

    const ctx = pg.drawingContext;
    ctx.save();
    ctx.globalAlpha = strength / 255;
    ctx.globalCompositeOperation = "overlay";
    const pattern = ctx.createPattern(grainTile.elt, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, pg.width, pg.height);
    }
    ctx.restore();
  }

  function applySubtleVignette(pg, opacity = 0.28) {
    const ctx = pg.drawingContext;
    const cx = pg.width * 0.5;
    const cy = pg.height * 0.5;
    const rOuter = Math.hypot(pg.width, pg.height) * 0.58;
    const grad = ctx.createRadialGradient(cx, cy, rOuter * 0.45, cx, cy, rOuter);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(0,0,0,${opacity})`);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pg.width, pg.height);
    ctx.restore();
  }

  function drawBaseBackdrop(pg, palettesList, hasContent) {
    const ctx = pg.drawingContext;
    let r0 = 0, g0 = 0, b0 = 0;
    let r1 = 0, g1 = 0, b1 = 0;
    const n = palettesList.length || 1;
    for (let i = 0; i < palettesList.length; i++) {
      const [ar, ag, ab] = samplePaletteRGB(palettesList[i], hasContent ? 0.09 : 0.13);
      const [br, bg, bb] = samplePaletteRGB(palettesList[i], 0.035);
      r0 += ar; g0 += ag; b0 += ab;
      r1 += br; g1 += bg; b1 += bb;
    }
    r0 = Math.round(r0 / n); g0 = Math.round(g0 / n); b0 = Math.round(b0 / n);
    r1 = Math.round(r1 / n); g1 = Math.round(g1 / n); b1 = Math.round(b1 / n);

    const grad = ctx.createRadialGradient(
      pg.width * 0.5,
      pg.height * 0.48,
      0,
      pg.width * 0.5,
      pg.height * 0.5,
      Math.max(pg.width, pg.height) * 0.72
    );
    grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    grad.addColorStop(0.55, `rgb(${r1},${g1},${b1})`);
    grad.addColorStop(1, "#07080c");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pg.width, pg.height);
  }

  // ---------------------------------------------------------------------------
  // Shared Wave Physics Parameters (keeps visual rings & cross-layer physics in sync)
  // ---------------------------------------------------------------------------
  function getWaveParams(e, time) {
    return {
      kNorm: 18 + e.depth * 44,                           // Normalized spatial frequency
      phaseOffset: time * (1.25 + e.speed * 2.1 + e.depth * 0.9) - e.phase,
      falloffNorm: 0.68 + e.depth * 0.48,                 // Closer hand projects farther & bolder
      weight: 0.38 + e.depth * 1.12,
    };
  }

  function evaluateWaveField(emitters, nx, ny, time) {
    if (!emitters || emitters.length === 0) {
      return { val: 0, dx: 0, dy: 0, domPal: null };
    }
    let sum = 0;
    let gx = 0;
    let gy = 0;
    let maxW = 0;
    let domPal = null;

    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      const wp = getWaveParams(e, time);
      const rx = nx - e.x;
      const ry = ny - e.y;
      const d = Math.hypot(rx, ry) + 1e-4;
      const falloff = Math.exp(-d / wp.falloffNorm);
      const weight = wp.weight * falloff;
      const arg = d * wp.kNorm - wp.phaseOffset;
      const s = Math.sin(arg);
      const c = Math.cos(arg);

      sum += s * weight;
      gx += (c * rx / d) * weight;
      gy += (c * ry / d) * weight;

      if (weight > maxW && e.palette) {
        maxW = weight;
        domPal = e.palette;
      }
    }

    const norm = Math.max(1, Math.sqrt(emitters.length));
    return {
      val: sum / norm,
      dx: gx / norm,
      dy: gy / norm,
      domPal,
    };
  }

  // ---------------------------------------------------------------------------
  // Voronoi Helper: Zero-GC half-plane clipping with bounding-radius culling
  // ---------------------------------------------------------------------------
  let voronoiCap = 0;
  let scratchIdx = null;
  let scratchD2 = null;

  function ensureVoronoiScratch(n) {
    if (n > voronoiCap) {
      voronoiCap = Math.max(128, n * 2);
      scratchIdx = new Int16Array(voronoiCap);
      scratchD2 = new Float32Array(voronoiCap);
    }
  }

  function computeVoronoiCells(sites, w, h) {
    const cells = [];
    const pad = 2;
    const n = sites.length;
    ensureVoronoiScratch(n);

    for (let i = 0; i < n; i++) {
      const sA = sites[i];
      let poly = [
        { x: -pad, y: -pad },
        { x: w + pad, y: -pad },
        { x: w + pad, y: h + pad },
        { x: -pad, y: h + pad },
      ];
      let maxR2 = Infinity;

      // Populate distances into preallocated typed arrays (zero per-frame heap object churn)
      for (let j = 0; j < n; j++) {
        const dx = sites[j].x - sA.x;
        const dy = sites[j].y - sA.y;
        scratchIdx[j] = j;
        scratchD2[j] = dx * dx + dy * dy;
      }
      // In-place insertion sort on typed arrays (very fast for N <= 128, zero allocations)
      for (let a = 1; a < n; a++) {
        const keyD = scratchD2[a];
        const keyI = scratchIdx[a];
        let b = a - 1;
        while (b >= 0 && scratchD2[b] > keyD) {
          scratchD2[b + 1] = scratchD2[b];
          scratchIdx[b + 1] = scratchIdx[b];
          b--;
        }
        scratchD2[b + 1] = keyD;
        scratchIdx[b + 1] = keyI;
      }

      for (let m = 0; m < n; m++) {
        const jIdx = scratchIdx[m];
        if (jIdx === i) continue;
        // Exact early-out: bisector sits at dist/2; if (dist/2)^2 > maxR2, cell cannot intersect it
        if (scratchD2[m] > 4 * maxR2 + 1) break;

        const sB = sites[jIdx];
        const nx = sB.x - sA.x;
        const ny = sB.y - sA.y;
        const mx = (sA.x + sB.x) * 0.5;
        const my = (sA.y + sB.y) * 0.5;
        const c = nx * mx + ny * my;

        const out = [];
        const len = poly.length;
        if (len === 0) break;
        let clipped = false;
        for (let k = 0; k < len; k++) {
          const p1 = poly[k];
          const p2 = poly[(k + 1) % len];
          const d1 = nx * p1.x + ny * p1.y - c;
          const d2 = nx * p2.x + ny * p2.y - c;
          if (d1 <= 0) {
            out.push(p1);
            if (d2 > 0) {
              const t = d1 / (d1 - d2);
              out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
              clipped = true;
            }
          } else {
            clipped = true;
            if (d2 <= 0) {
              const t = d1 / (d1 - d2);
              out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
            }
          }
        }
        poly = out;

        if (clipped && poly.length >= 3) {
          let r2 = 0;
          for (let k = 0; k < poly.length; k++) {
            const vx = poly[k].x - sA.x;
            const vy = poly[k].y - sA.y;
            const vr2 = vx * vx + vy * vy;
            if (vr2 > r2) r2 = vr2;
          }
          maxR2 = r2;
        }
      }

      if (poly.length >= 3) {
        cells.push({ site: sA, poly });
      }
    }
    return cells;
  }

  // ---------------------------------------------------------------------------
  // Main Coupled Generative Art Engine
  // ---------------------------------------------------------------------------
  window.createCoupledArtEngine = function createCoupledArtEngine() {
    // Dual rotating trail buffers guarantee 100% alpha=0 garbage collection of old Flow shadows in O(1)
    const FLOW_GC_FRAMES = 220; // ~3.6s per full dissolve & clear cycle
    let flowFront = null;
    let flowBack = null;
    let flowDims = "";
    let flowTick = 0;
    let particles = [];
    let pausedFlowIds = new Set();

    let waveFieldG = null;
    let waveKey = "";
    let lastWaveSignature = "";
    let waveFrameTick = 0;

    // Cached dynamic Voronoi sites for cross-layer Flow refraction each frame
    let activeCrystalSites = [];

    function ensureFlowBuffer(w, h) {
      const dims = `${w}x${h}`;
      if (!flowFront || !flowBack || flowDims !== dims) {
        if (flowFront) flowFront.remove();
        if (flowBack) flowBack.remove();
        flowFront = createGraphics(w, h);
        flowFront.pixelDensity(1);
        flowFront.clear();
        flowBack = createGraphics(w, h);
        flowBack.pixelDensity(1);
        flowBack.clear();
        flowDims = dims;
        flowTick = 0;
        particles = [];
      }
    }

    function clearFlowTrails() {
      if (flowFront) flowFront.clear();
      if (flowBack) flowBack.clear();
      flowTick = 0;
      particles = [];
    }

    // Build dynamic Voronoi site positions warped by Wave Emitters & pushed by Carve Zones
    function buildCrystalSites(comp, w, h, time) {
      const nuclei = comp.crystalNuclei;
      if (nuclei.length === 0) return [];

      const sites = [];
      // User-planted crystal nuclei (physically warped by Wave Emitters + Carve Zones!)
      for (let i = 0; i < nuclei.length; i++) {
        const n = nuclei[i];
        let nx = n.x;
        let ny = n.y;

        // Subtle organic breathing
        nx += Math.sin(time * 0.55 + n.phase) * 0.004;
        ny += Math.cos(time * 0.48 + n.phase * 1.3) * 0.004;

        // Cross-layer physics #2: Wave Emitters physically ripple/displace crystal vertices!
        if (comp.waveEmitters.length > 0) {
          const wf = evaluateWaveField(comp.waveEmitters, nx, ny, time);
          const warpAmt = 0.022 * (0.65 + n.depth * 0.55);
          nx += wf.dx * warpAmt;
          ny += wf.dy * warpAmt;
        }

        sites.push({
          x: nx * w,
          y: ny * h,
          nx,
          ny,
          depth: n.depth,
          speed: n.speed,
          palette: n.palette,
          toneBias: n.toneBias,
          isAnchor: false,
          refractAngle: (n.toneBias - 0.5) * 1.35 + (n.speed * 0.45),
        });
      }

      // Keep 4 neutral dark outer framing anchors so each planted shard keeps its own territory & color cleanly
      if (nuclei.length < 14) {
        const anchors = [
          { nx: -0.08, ny: -0.08 },
          { nx: 1.08, ny: -0.08 },
          { nx: 1.08, ny: 1.08 },
          { nx: -0.08, ny: 1.08 },
        ];
        for (let i = 0; i < anchors.length; i++) {
          sites.push({
            x: anchors[i].nx * w,
            y: anchors[i].ny * h,
            nx: anchors[i].nx,
            ny: anchors[i].ny,
            depth: 0.1,
            speed: 0,
            palette: null, // Neutral dark framing facet (never steals color from user shards)
            toneBias: 0.08 + i * 0.04,
            isAnchor: true,
            refractAngle: 0.25,
          });
        }
      }

      return sites;
    }

    function renderVoronoiLayer(pg, comp, state, isExport, activeCount, isOverlay) {
      const sites = activeCrystalSites;
      if (sites.length < 2) return;

      const w = pg.width;
      const h = pg.height;
      const ctx = pg.drawingContext;
      const cells = computeVoronoiCells(sites, w, h);

      ctx.save();
      // Scale bevel stroke width proportionately so 4K exports match live visual weight
      const strokeScale = Math.max(1, Math.min(w, h) / 540);
      // When Voronoi sits ON TOP of Waves or Flow (isOverlay), render as translucent backlit stained glass
      // so lower layers shine cleanly through the colored crystal facets!
      const fillAlpha = isOverlay ? 0.56 : activeCount > 1 ? 0.86 : 0.95;
      const anchorAlpha = isOverlay ? 0.16 : fillAlpha * 0.82;

      for (let i = 0; i < cells.length; i++) {
        const { site, poly } = cells[i];

        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let k = 1; k < poly.length; k++) {
          ctx.lineTo(poly[k].x, poly[k].y);
        }
        ctx.closePath();

        if (site.isAnchor || !site.palette) {
          // Neutral dark glass framing around outer edges (nearly transparent when Voronoi is on top)
          ctx.fillStyle = `rgba(11, 13, 19, ${anchorAlpha})`;
          ctx.fill();
          ctx.strokeStyle = isOverlay ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.08)";
          ctx.lineWidth = 0.9 * strokeScale;
          ctx.stroke();
          continue;
        }

        // Each planted shard permanently renders with its own baked palette!
        const pal = site.palette;
        const [rHi, gHi, bHi] = samplePaletteRGB(pal, 0.96);

        let waveBoost = 0;
        if (comp.waveEmitters.length > 0) {
          const wf = evaluateWaveField(comp.waveEmitters, site.nx, site.ny, state.time);
          waveBoost = wf.val * 0.16;
        }

        const baseT = Math.max(0.32, Math.min(0.94, 0.36 + site.depth * 0.4 + site.toneBias * 0.22 + waveBoost));
        const edgeT = Math.max(0.08, baseT - 0.28);

        const [rA, gA, bA] = samplePaletteRGB(pal, baseT);
        const [rB, gB, bB] = samplePaletteRGB(pal, edgeT);

        const gx2 = site.x + Math.cos(site.refractAngle) * Math.min(w, h) * 0.32;
        const gy2 = site.y + Math.sin(site.refractAngle) * Math.min(w, h) * 0.32;
        const facetGrad = ctx.createLinearGradient(site.x, site.y, gx2, gy2);
        facetGrad.addColorStop(0, `rgba(${rA},${gA},${bA},${fillAlpha})`);
        facetGrad.addColorStop(1, `rgba(${rB},${gB},${bB},${fillAlpha})`);

        ctx.fillStyle = facetGrad;
        ctx.fill();

        const edgeAlpha = 0.24 + site.depth * 0.36 + site.speed * 0.18;
        ctx.strokeStyle = `rgba(${rHi},${gHi},${bHi},${Math.min(0.78, edgeAlpha)})`;
        ctx.lineWidth = 1.25 * strokeScale * (0.9 + site.depth * 0.45);
        ctx.stroke();
      }

      ctx.restore();
    }

    function renderWavesLayer(pg, comp, state, isExport, activeCount, isOverlay) {
      // Include live wave preview emitter while user is holding pinch in Waves mode
      const emitters = comp.liveWavePreview
        ? comp.waveEmitters.concat([comp.liveWavePreview])
        : comp.waveEmitters;

      if (emitters.length === 0) return;

      const w = pg.width;
      const h = pg.height;
      // Live preview uses scale=6 (fast for ml5); 4K export uses crisp 1280x720 simulation grid (scale=3)
      const scale = isExport ? (Math.max(w, h) >= 3000 ? 3 : 2) : 6;
      const gw = Math.max(2, Math.floor(w / scale));
      const gh = Math.max(2, Math.floor(h / scale));

      let targetG;
      let needsRecompute = true;
      const emitterSig = emitters.map((e) => (e.palette ? e.palette.id : "")).join(",");
      const sig = `${gw}x${gh}:${emitterSig}:${activeCount}`;

      if (isExport) {
        targetG = createGraphics(gw, gh);
        targetG.pixelDensity(1);
      } else {
        const key = `${gw}x${gh}`;
        if (!waveFieldG || waveKey !== key) {
          if (waveFieldG) waveFieldG.remove();
          waveFieldG = createGraphics(gw, gh);
          waveFieldG.pixelDensity(1);
          waveKey = key;
          lastWaveSignature = "";
        }
        targetG = waveFieldG;
        waveFrameTick++;
        // Update wave pixels every other frame when idle, always immediately while placing or changing state
        if (!state.isPaused && !comp.liveWavePreview && lastWaveSignature === sig && waveFrameTick % 2 === 1) {
          needsRecompute = false;
        }
        lastWaveSignature = sig;
      }

      // Track both average and peak depth so close emitters stay bold even alongside subtle far ones
      let avgDepth = 0;
      let maxDepth = 0;
      for (let i = 0; i < emitters.length; i++) {
        avgDepth += emitters[i].depth;
        if (emitters[i].depth > maxDepth) maxDepth = emitters[i].depth;
      }
      avgDepth /= emitters.length;

      if (needsRecompute) {
        const minDim = Math.min(gw, gh);
        const diag = Math.hypot(gw, gh);

        // Each wave emitter uses shared wave physics parameters + its own baked palette
        const preEmitters = emitters.map((e) => {
          const wp = getWaveParams(e, state.time);
          const ePal = e.palette || state.palette;
          const ePeak = activeCount > 1 ? 0.54 + e.depth * 0.4 : 0.68 + e.depth * 0.3;
          const [rLo, gLo, bLo] = samplePaletteRGB(ePal, ePeak * 0.3);
          const [rHi, gHi, bHi] = samplePaletteRGB(ePal, ePeak);
          return {
            x: e.x * gw,
            y: e.y * gh,
            depth: e.depth,
            k: wp.kNorm / Math.max(110, minDim),
            phase: wp.phaseOffset,
            falloff: diag * wp.falloffNorm,
            weight: wp.weight,
            rLo, gLo, bLo,
            rHi, gHi, bHi,
          };
        });

        // Sub-linear normalization lets constructive superpositions between 2+ origins shine brighter than single waves
        const countNorm = Math.max(0.88, Math.pow(preEmitters.length, 0.62));
        const troughFloor = activeCount > 1 ? 0.0 : 0.06;

        targetG.loadPixels();
        const pix = targetG.pixels;
        let idx = 0;

        for (let y = 0; y < gh; y++) {
          for (let x = 0; x < gw; x++) {
            let sum = 0;
            let maxEnv = 0;
            let depthAcc = 0;
            let weightAcc = 0;
            let rAcc = 0, gAcc = 0, bAcc = 0, cW = 0;

            for (let i = 0; i < preEmitters.length; i++) {
              const e = preEmitters[i];
              const dx = x - e.x;
              const dy = y - e.y;
              const d = Math.sqrt(dx * dx + dy * dy);
              const env = Math.exp(-d / e.falloff);
              const sVal = Math.sin(d * e.k - e.phase);
              const wContrib = env * e.weight;
              sum += sVal * wContrib;
              depthAcc += e.depth * wContrib;
              weightAcc += wContrib;
              if (env > maxEnv) maxEnv = env;

              // Blend each emitter's baked color proportionally to its local wave contribution
              const cBias = (0.25 + 0.75 * (0.5 + 0.5 * sVal)) * wContrib;
              const toneMix = Math.max(0, sVal);
              rAcc += (e.rLo + (e.rHi - e.rLo) * toneMix) * cBias;
              gAcc += (e.gLo + (e.gHi - e.gLo) * toneMix) * cBias;
              bAcc += (e.bLo + (e.bHi - e.bLo) * toneMix) * cBias;
              cW += cBias;
            }

            const localDepth = weightAcc > 1e-5 ? depthAcc / weightAcc : avgDepth;
            // Closer hand -> lower crestPower (1.35 = thicker, bolder bands); far hand -> thin delicate lines (4.2)
            const crestPower = 4.2 - localDepth * 2.85;
            const localGain = activeCount > 1 ? 0.3 + localDepth * 0.68 : 0.5 + localDepth * 0.5;

            const raw = Math.max(-1, Math.min(1, sum / countNorm));
            const crest = Math.pow(0.5 + 0.5 * raw, crestPower);
            const energy = Math.min(1, crest * (0.24 + 0.76 * maxEnv));
            const alphaNorm = Math.min(1, troughFloor + energy * localGain);

            const invC = cW > 1e-5 ? 1 / cW : 0;
            const bright = 0.28 + 0.72 * Math.pow(energy, 0.65);
            pix[idx] = Math.min(255, Math.floor(rAcc * invC * bright));
            pix[idx + 1] = Math.min(255, Math.floor(gAcc * invC * bright));
            pix[idx + 2] = Math.min(255, Math.floor(bAcc * invC * bright));
            pix[idx + 3] = Math.floor(alphaNorm * 255);
            idx += 4;
          }
        }
        targetG.updatePixels();
      }

      const ctx = pg.drawingContext;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.globalCompositeOperation = isOverlay ? "screen" : "source-over";
      ctx.globalAlpha = isOverlay ? 0.5 + maxDepth * 0.46 : 1.0;
      ctx.drawImage(targetG.elt, 0, 0, w, h);
      ctx.restore();

      if (isExport) {
        targetG.remove();
      }
    }

    // Spawn a particle directly along one of the user's painted Flow Currents!
    function spawnFlowParticle(p, currents, w, h) {
      if (currents.length === 0) return;
      const stroke = currents[Math.floor(Math.random() * currents.length)];
      if (!stroke.points || stroke.points.length === 0) return;
      const pt = stroke.points[Math.floor(Math.random() * stroke.points.length)];

      // Closer hand (higher depth) = tighter concentration right along the painted current
      const spread = Math.min(w, h) * (0.14 - pt.depth * 0.115 + 0.012);
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.pow(Math.random(), 0.7 + pt.depth * 1.2) * spread;

      p.x = pt.x * w + Math.cos(ang) * rad;
      p.y = pt.y * h + Math.sin(ang) * rad;
      p.px = p.x;
      p.py = p.y;
      p.vx = pt.vx * 0.65;
      p.vy = pt.vy * 0.65;
      // Calm, meditative pace matching Voronoi & Waves while still rewarding fast hand flicks
      p.speed = 0.62 + pt.speed * 1.25 + pt.depth * 0.5 + Math.random() * 0.42;
      p.depth = pt.depth;
      p.strokeEnergy = pt.speed;
      p.palette = stroke.palette || null;
      p.colorBias = Math.random();
      p.life = 0;
      // Long unbroken lifetimes so each particle weaves an extended silk ribbon
      p.maxLife = Math.floor(210 + (1 - pt.depth * 0.25) * 200 + Math.random() * 140);
      p.cellId = -1;
      p.refractFlash = 0;
    }

    // Nearest Voronoi crystal cell lookup for optical refraction physics
    function findNearestCrystalCell(px, py) {
      if (activeCrystalSites.length < 2) return -1;
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < activeCrystalSites.length; i++) {
        const s = activeCrystalSites[i];
        const dx = px - s.x;
        const dy = py - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    function renderFlowLayer(pg, comp, state, isExport, activeCount, isOverlay) {
      const currents = comp.liveFlowStroke
        ? comp.flowCurrents.concat([comp.liveFlowStroke])
        : comp.flowCurrents;

      if (currents.length === 0) {
        if ((flowFront || flowBack) && !isExport) {
          clearFlowTrails();
        }
        return;
      }

      const backAlpha = Math.pow(Math.max(0, 1 - flowTick / FLOW_GC_FRAMES), 1.35);

      if (state.isPaused) {
        // Composite frozen trails without advancing/fading/reseeding particles.
        const ctx = pg.drawingContext;
        ctx.save();
        if (flowBack && backAlpha > 0.01) {
          ctx.globalAlpha = 0.96 * backAlpha;
          ctx.drawImage(flowBack.elt, 0, 0, pg.width, pg.height);
        }
        if (flowFront) {
          ctx.globalAlpha = 0.96;
          ctx.drawImage(flowFront.elt, 0, 0, pg.width, pg.height);
        }
        // Newly painted fields get a static, glowing path so pause remains an
        // editable composition mode, including when there were no trails yet.
        ctx.globalAlpha = 0.8;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const current of currents) {
          if (pausedFlowIds.has(current) && current !== comp.liveFlowStroke) continue;
          const pts = current.points;
          if (!pts.length) continue;
          const pal = current.palette || state.palette;
          const [r, g, b] = samplePaletteRGB(pal, 0.75);
          ctx.strokeStyle = `rgb(${r},${g},${b})`;
          ctx.shadowColor = `rgba(${r},${g},${b},0.55)`;
          ctx.shadowBlur = 5;
          ctx.lineWidth = 0.8 + pts[0].depth * 2.2;
          ctx.beginPath();
          if (pts.length === 1) {
            ctx.arc(pts[0].x * pg.width, pts[0].y * pg.height, 2 + pts[0].depth * 4, 0, Math.PI * 2);
          } else {
            ctx.moveTo(pts[0].x * pg.width, pts[0].y * pg.height);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * pg.width, pts[i].y * pg.height);
          }
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      if (isExport && flowFront) {
        const ctx = pg.drawingContext;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.globalCompositeOperation = "source-over";
        if (flowBack && backAlpha > 0.01) {
          ctx.globalAlpha = 0.96 * backAlpha;
          ctx.drawImage(flowBack.elt, 0, 0, pg.width, pg.height);
        }
        ctx.globalAlpha = 0.96;
        ctx.drawImage(flowFront.elt, 0, 0, pg.width, pg.height);
        ctx.restore();
        return;
      }

      const w = pg.width;
      const h = pg.height;
      ensureFlowBuffer(w, h);

      // Rotate & garbage-collect the fully dissolved back buffer every FLOW_GC_FRAMES -> exact alpha = 0!
      flowTick++;
      if (flowTick >= FLOW_GC_FRAMES) {
        flowBack.clear();
        const tmp = flowFront;
        flowFront = flowBack;
        flowBack = tmp;
        flowTick = 0;
      }

      // Lean particle count + batched Canvas 2D stroke buckets keeps main thread free for ml5.handPose
      const totalControlPts = currents.reduce((acc, s) => acc + s.points.length, 0);
      const desiredCount = Math.min(580, 180 + totalControlPts * 11);
      while (particles.length < desiredCount) {
        const p = {};
        spawnFlowParticle(p, currents, w, h);
        p.life = Math.floor(Math.random() * p.maxLife);
        particles.push(p);
      }
      if (particles.length > desiredCount) {
        particles.length = desiredCount;
      }

      const bCtx = flowFront.drawingContext;
      // Integer-safe stepped fade (every 3 frames at 0.03) avoids 8-bit alpha stalling while keeping long trails
      if (flowTick % 3 === 0) {
        bCtx.save();
        bCtx.globalCompositeOperation = "destination-out";
        bCtx.fillStyle = "rgba(0, 0, 0, 0.03)";
        bCtx.fillRect(0, 0, w, h);
        bCtx.restore();
      }

      const minDim = Math.min(w, h);
      // Slower Perlin curl evolution matching the calm breathing tempo of Voronoi & Waves
      const timeOff = state.time * 0.032;

      // Flatten sampled current attractors for fast per-particle field lookup
      const fieldNodes = [];
      for (let s = 0; s < currents.length; s++) {
        const pts = currents[s].points;
        const step = Math.max(1, Math.floor(pts.length / 10));
        for (let k = 0; k < pts.length; k += step) {
          const pt = pts[k];
          fieldNodes.push({
            x: pt.x * w,
            y: pt.y * h,
            vx: pt.vx,
            vy: pt.vy,
            depth: pt.depth,
            speed: pt.speed,
            radius: minDim * (0.28 - pt.depth * 0.14),
          });
        }
      }

      const hasWaves = comp.waveEmitters.length > 0;
      const hasCrystals = activeCrystalSites.length >= 2;

      // Order-aware coupling: if Voronoi shards sit ABOVE Waves, glass dampens wave influence on Flow;
      // if Waves sit ABOVE Shards (or solo), Flow visibly surfs the wave fronts & harmonizes on crests!
      const order = comp.layerOrder && comp.layerOrder.length > 0 ? comp.layerOrder : ["voronoi", "waves", "flow"];
      const wavePos = order.indexOf("waves");
      const voronoiPos = order.indexOf("voronoi");
      const shardsAboveWaves = hasCrystals && hasWaves && voronoiPos > wavePos;
      const waveForceGain = shardsAboveWaves ? 0.35 : 1.45;
      const waveSpeedGain = shardsAboveWaves ? 0.1 : 0.42;

      // O(1) per-particle bucketing by (flowPalette, underlyingShardPalette) -> ~10-20 draw calls total!
      const BUCKETS = 3;
      const paletteBuckets = new Map();

      function getPaletteBucket(flowPal, bgPal) {
        const key = bgPal ? `${flowPal.id}|${bgPal.id}` : flowPal.id;
        let entry = paletteBuckets.get(key);
        if (!entry) {
          entry = { pal: flowPal, bgPal, segs: [[], [], []], prism: [] };
          paletteBuckets.set(key, entry);
        }
        return entry;
      }

      noiseSeed(comp.seed);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.px = p.x;
        p.py = p.y;

        let fx = 0;
        let fy = 0;
        let wSum = 0;

        for (let n = 0; n < fieldNodes.length; n++) {
          const node = fieldNodes[n];
          const dx = p.x - node.x;
          const dy = p.y - node.y;
          const d2 = dx * dx + dy * dy;
          const r2 = node.radius * node.radius;
          if (d2 < r2) {
            const d = Math.sqrt(d2);
            const infl = 1 - d / node.radius;
            const wt = infl * infl;
            fx += (node.vx * 1.45 - (dx / (d + 8)) * 0.25) * wt;
            fy += (node.vy * 1.45 - (dy / (d + 8)) * 0.25) * wt;
            wSum += wt;
          }
        }

        const nVal = noise(p.x * 0.0032 + timeOff, p.y * 0.0032 - timeOff * 0.5);
        const nAng = nVal * Math.PI * 4;
        const nxDir = Math.cos(nAng);
        const nyDir = Math.sin(nAng);

        if (wSum > 0.001) {
          const inv = 1 / wSum;
          const blend = Math.min(0.86, 0.45 + wSum * 0.35);
          fx = fx * inv * blend + nxDir * (1 - blend);
          fy = fy * inv * blend + nyDir * (1 - blend);
        } else {
          fx = nxDir;
          fy = nyDir;
        }

        let waveCrest = 0;
        let waveDomPal = null;
        if (hasWaves) {
          const wf = evaluateWaveField(comp.waveEmitters, p.x / w, p.y / h, state.time);
          fx += wf.dx * waveForceGain;
          fy += wf.dy * waveForceGain;
          waveCrest = Math.max(0, wf.val);
          waveDomPal = wf.domPal;
        }

        const fLen = Math.hypot(fx, fy) || 1;
        // Higher velocity inertia produces long sweeping arcs; riding unshielded wave crests surges Flow gently
        const targetSpd = p.speed * (1 + waveCrest * waveSpeedGain);
        p.vx = p.vx * 0.8 + (fx / fLen) * targetSpd * 0.2;
        p.vy = p.vy * 0.8 + (fy / fLen) * targetSpd * 0.2;

        if (hasCrystals) {
          const newCell = findNearestCrystalCell(p.x + p.vx, p.y + p.vy);
          if (p.cellId !== -1 && newCell !== -1 && newCell !== p.cellId) {
            const site = activeCrystalSites[newCell];
            // Shards on top refract Flow more strongly than shards buried beneath Waves
            const refractScale = shardsAboveWaves ? 0.65 : 0.45;
            const ang = site ? site.refractAngle * refractScale : 0.45;
            const cs = Math.cos(ang);
            const sn = Math.sin(ang);
            const rvx = p.vx * cs - p.vy * sn;
            const rvy = p.vx * sn + p.vy * cs;
            p.vx = rvx * 1.12;
            p.vy = rvy * 1.12;
            p.refractFlash = 1.0;
          }
          p.cellId = newCell;
        }

        p.x += p.vx;
        p.y += p.vy;
        p.life++;

        // Order-aware O(1) color harmony: top-most substrate layer (Waves vs Shards) colors nearby Flow
        const bgSite = hasCrystals && p.cellId >= 0 ? activeCrystalSites[p.cellId] : null;
        const shardPal = bgSite && !bgSite.isAnchor ? bgSite.palette : null;
        let bgPal = shardPal;
        if (!shardsAboveWaves && waveDomPal && waveCrest > 0.22) {
          bgPal = waveDomPal;
        } else if (!bgPal && waveDomPal && waveCrest > 0.18) {
          bgPal = waveDomPal;
        }
        const pPal = p.palette || state.palette;
        const bucket = getPaletteBucket(pPal, bgPal);

        if (p.refractFlash > 0.35) {
          bucket.prism.push(p.px, p.py, p.x, p.y);
        } else {
          const speedGlow = Math.min(0.28, p.strokeEnergy * 0.3);
          const crestGlow = shardsAboveWaves ? waveCrest * 0.06 : waveCrest * 0.26;
          const tCol = Math.max(
            0.22,
            Math.min(0.99, 0.38 + p.depth * 0.38 + (p.colorBias - 0.5) * 0.24 + speedGlow + crestGlow)
          );
          const bIdx = Math.min(BUCKETS - 1, Math.floor(((tCol - 0.22) / 0.78) * BUCKETS));
          bucket.segs[bIdx].push(p.px, p.py, p.x, p.y);
        }

        p.refractFlash *= 0.82;

        if (p.x < -12 || p.x > w + 12 || p.y < -12 || p.y > h + 12 || p.life >= p.maxLife) {
          spawnFlowParticle(p, currents, w, h);
        }
      }

      // Draw all background-harmonized Flow trails in minimal batched Canvas calls (HSL harmony runs once per bucket!)
      bCtx.save();
      bCtx.lineCap = "round";
      for (const entry of paletteBuckets.values()) {
        const ep = entry.pal;
        const bgp = entry.bgPal;
        for (let b = 0; b < BUCKETS; b++) {
          const segs = entry.segs[b];
          if (segs.length === 0) continue;
          const frac = (b + 0.5) / BUCKETS;
          const [r, g, bCol] = harmonizeFlowRgb(ep, bgp, frac);
          bCtx.strokeStyle = `rgba(${r},${g},${bCol},${0.28 + frac * 0.32})`;
          bCtx.lineWidth = 1.1 + frac * 0.95;
          bCtx.beginPath();
          for (let k = 0; k < segs.length; k += 4) {
            bCtx.moveTo(segs[k], segs[k + 1]);
            bCtx.lineTo(segs[k + 2], segs[k + 3]);
          }
          bCtx.stroke();
        }

        if (entry.prism.length > 0) {
          const [rHi, gHi, bHi] = harmonizeFlowRgb(ep, bgp, 1.0);
          bCtx.strokeStyle = `rgba(${rHi},${gHi},${bHi},0.82)`;
          bCtx.lineWidth = 2.1;
          bCtx.beginPath();
          for (let k = 0; k < entry.prism.length; k += 4) {
            bCtx.moveTo(entry.prism[k], entry.prism[k + 1]);
            bCtx.lineTo(entry.prism[k + 2], entry.prism[k + 3]);
          }
          bCtx.stroke();
        }
      }
      bCtx.restore();

      const ctx = pg.drawingContext;
      ctx.save();
      // Composite dissolving back buffer (fading cleanly to true 0) underneath active front trails
      ctx.globalCompositeOperation = "source-over";
      const curBackAlpha = Math.pow(Math.max(0, 1 - flowTick / FLOW_GC_FRAMES), 1.35);
      if (flowBack && curBackAlpha > 0.01) {
        ctx.globalAlpha = 0.96 * curBackAlpha;
        ctx.drawImage(flowBack.elt, 0, 0, w, h);
      }
      ctx.globalAlpha = 0.96;
      ctx.drawImage(flowFront.elt, 0, 0, w, h);
      ctx.restore();
    }

    return {
      clearFlowTrails,
      setPaused(paused, comp) {
        pausedFlowIds = paused ? new Set(comp.flowCurrents) : new Set();
      },
      getSimulationSnapshot() {
        return { flowTick, particleCount: particles.length,
          positions: particles.map((p) => [p.x, p.y, p.life]) };
      },
      renderComposite(pg, comp, state, isExport = false) {
        const hasFlow = comp.flowCurrents.length > 0 || !!comp.liveFlowStroke;
        const hasVoronoi = comp.crystalNuclei.length > 0;
        const hasWaves = comp.waveEmitters.length > 0 || !!comp.liveWavePreview;
        const activeCount = (hasFlow ? 1 : 0) + (hasVoronoi ? 1 : 0) + (hasWaves ? 1 : 0);

        // Derive subtle backdrop tint from already-placed elements so changing P never shifts old art!
        const placedPalettes = [];
        for (let i = 0; i < comp.crystalNuclei.length; i++) {
          if (comp.crystalNuclei[i].palette) placedPalettes.push(comp.crystalNuclei[i].palette);
        }
        for (let i = 0; i < comp.waveEmitters.length; i++) {
          if (comp.waveEmitters[i].palette) placedPalettes.push(comp.waveEmitters[i].palette);
        }
        for (let i = 0; i < comp.flowCurrents.length; i++) {
          if (comp.flowCurrents[i].palette) placedPalettes.push(comp.flowCurrents[i].palette);
        }
        if (placedPalettes.length === 0) placedPalettes.push(state.palette);

        drawBaseBackdrop(pg, placedPalettes, activeCount > 0);

        // Precompute dynamic Voronoi sites before drawing so Flow refraction works in ANY layer order
        activeCrystalSites = hasVoronoi
          ? buildCrystalSites(comp, pg.width, pg.height, state.time)
          : [];

        // Respect user's chronological layer order (most recently sculpted layer sits on top!)
        const order =
          comp.layerOrder && comp.layerOrder.length > 0
            ? comp.layerOrder
            : ["voronoi", "waves", "flow"];

        let drawnIdx = 0;
        for (let i = 0; i < order.length; i++) {
          const layerId = order[i];
          const isOverlay = drawnIdx > 0;
          if (layerId === "voronoi" && hasVoronoi) {
            renderVoronoiLayer(pg, comp, state, isExport, activeCount, isOverlay);
            drawnIdx++;
          } else if (layerId === "waves" && hasWaves) {
            renderWavesLayer(pg, comp, state, isExport, activeCount, isOverlay);
            drawnIdx++;
          } else if (layerId === "flow" && (hasFlow || flowFront)) {
            renderFlowLayer(pg, comp, state, isExport, activeCount, isOverlay);
            if (hasFlow) drawnIdx++;
          }
        }

        applySubtleVignette(pg, 0.28);
        // On 4K export: sharpen upscaled Flow trails & edges first, then apply fine editorial film grain
        if (isExport) {
          applyUnsharpMask(pg, 0.42);
          applyFilmGrain(pg, 14);
        }
      },
    };
  };
})();
