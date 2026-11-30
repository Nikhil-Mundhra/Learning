/**
 * Three Mixable Generative Art Layers (inspired directly by the user's 3 reference sketches):
 *   1. FlowFieldLayer       — Perlin Noise Particle Trails emitting from the hand source
 *   2. VoronoiCrystalsLayer — Stained-Glass Voronoi Tessellation clustering around the hand source
 *   3. WaveFunctionLayer    — Dual-Source Physics Wave Interference radiating from the hand source
 *
 * Every layer has its own independent sculpted parameters:
 *   layerState = {
 *     enabled: boolean,
 *     x: 0..1,          // Hand pinch pointer X (the source of the art)
 *     y: 0..1,          // Hand pinch pointer Y (the source of the art)
 *     depth: 0..1,      // Hand closeness to screen (0 = far/wide, 1 = close/concentrated)
 *     tilt: -1..1,      // Hand roll angle while pinched
 *     seed: number
 *   }
 *
 * Multiple layers can be active simultaneously and composited cleanly into a single wallpaper.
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

  function applySubtleVignette(pg, opacity = 0.3) {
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

  function drawBaseBackdrop(pg, pal) {
    const ctx = pg.drawingContext;
    const [r0, g0, b0] = samplePaletteRGB(pal, 0.08);
    const grad = ctx.createRadialGradient(
      pg.width * 0.5,
      pg.height * 0.48,
      0,
      pg.width * 0.5,
      pg.height * 0.5,
      Math.max(pg.width, pg.height) * 0.72
    );
    grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
    grad.addColorStop(1, pal.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pg.width, pg.height);
  }

  // =========================================================================
  // LAYER 1 · FLOW FIELD (Perlin Noise Particle Trails from Hand Source)
  // =========================================================================
  class FlowFieldLayer {
    constructor() {
      this.id = "flow";
      this.buttonNum = 1;
      this.name = "Flow Field";
      this.shortName = "FLOW";
      this.buffer = null;
      this.particles = [];
      this.lastSeed = -1;
      this.lastDims = "";
      this.lastPaletteId = "";
    }

    reset() {
      this.lastSeed = -1;
    }

    ensureBuffer(w, h, layerState, pal) {
      const dims = `${w}x${h}`;
      if (!this.buffer || this.lastDims !== dims || this.lastSeed !== layerState.seed) {
        if (this.buffer) this.buffer.remove();
        this.buffer = createGraphics(w, h);
        this.buffer.pixelDensity(1);
        this.buffer.clear();
        this.lastDims = dims;
        this.lastSeed = layerState.seed;
        this.lastPaletteId = pal.id;
        this.initParticles(w, h, layerState);
      } else if (this.lastPaletteId !== pal.id) {
        this.lastPaletteId = pal.id;
        // Softly clear old palette trails so the new color harmony pops immediately
        this.buffer.clear();
      }
    }

    spawnParticleAtSource(p, w, h, layerState, rng) {
      const sx = layerState.x * w;
      const sy = layerState.y * h;
      const conc = layerState.depth; // 0 = wide across canvas, 1 = tightly concentrated at hand source
      const maxSpread = Math.max(w, h) * (0.58 - conc * 0.52); // 58% down to 6% radius
      const angle = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.7 + conc * 1.4) * maxSpread;

      p.x = sx + Math.cos(angle) * rad;
      p.y = sy + Math.sin(angle) * rad;
      p.px = p.x;
      p.py = p.y;
      p.life = 0;
      p.maxLife = Math.floor(70 + (1 - conc * 0.45) * 140 + rng() * 90);
      p.speed = 1.6 + conc * 2.1 + rng() * 1.6;
      p.colorBias = rng();
    }

    initParticles(w, h, layerState) {
      const rng = createRng(layerState.seed + 101);
      const count = 1100;
      this.particles = [];
      for (let i = 0; i < count; i++) {
        const p = { x: 0, y: 0, px: 0, py: 0, life: 0, maxLife: 120, speed: 2, colorBias: 0.5 };
        this.spawnParticleAtSource(p, w, h, layerState, rng);
        p.life = Math.floor(rng() * p.maxLife);
        this.particles.push(p);
      }
    }

    render(pg, layerState, globalState, isExport, mixCount) {
      if (isExport && this.buffer) {
        const ctx = pg.drawingContext;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.globalCompositeOperation = mixCount > 1 ? "screen" : "source-over";
        ctx.globalAlpha = mixCount > 1 ? 0.94 : 1.0;
        ctx.drawImage(this.buffer.elt, 0, 0, pg.width, pg.height);
        ctx.restore();
        return;
      }

      const w = pg.width;
      const h = pg.height;
      const pal = globalState.palette;
      this.ensureBuffer(w, h, layerState, pal);

      const bCtx = this.buffer.drawingContext;
      const conc = layerState.depth; // 0..1 closeness to screen
      const sx = layerState.x * w;
      const sy = layerState.y * h;

      // Transparent trail fade via destination-out so Flow mixes seamlessly over Voronoi & Waves!
      bCtx.save();
      bCtx.globalCompositeOperation = "destination-out";
      const fadeAlpha = globalState.isSculpting && globalState.activeLayerId === "flow" ? 0.04 : 0.022;
      bCtx.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
      bCtx.fillRect(0, 0, w, h);
      bCtx.restore();

      // Closer hand = tighter Perlin noise curl + denser active particle count
      const noiseScale = 0.002 + conc * 0.0085;
      const activeCount = Math.floor(380 + conc * (this.particles.length - 380));
      const tiltAngle = layerState.tilt * Math.PI * 0.85;
      const timeOff = globalState.time * 0.08;
      const pullRadius = Math.min(w, h) * (0.22 + (1 - conc) * 0.35);

      noiseSeed(layerState.seed);
      bCtx.save();
      bCtx.lineCap = "round";

      for (let i = 0; i < activeCount; i++) {
        const p = this.particles[i];
        p.px = p.x;
        p.py = p.y;

        const n = noise(p.x * noiseScale + timeOff, p.y * noiseScale - timeOff * 0.6);
        let angle = n * Math.PI * 4 + tiltAngle;

        // Hand pointer acts as the organic emission & curl source
        const dx = p.x - sx;
        const dy = p.y - sy;
        const d = Math.hypot(dx, dy);
        if (d < pullRadius && d > 1) {
          const proximity = 1 - d / pullRadius;
          const radialSpiral = Math.atan2(dy, dx) + (layerState.tilt >= 0 ? 0.85 : -0.85);
          const blend = proximity * (0.28 + conc * 0.42);
          angle = angle * (1 - blend) + radialSpiral * blend;
        }

        p.x += Math.cos(angle) * p.speed;
        p.y += Math.sin(angle) * p.speed;
        p.life++;

        const normD = Math.min(1, d / (Math.max(w, h) * (0.72 - conc * 0.32)));
        const tCol = Math.max(0.18, Math.min(0.99, 1 - normD * 0.72 + (p.colorBias - 0.5) * 0.24));
        const [r, g, b] = samplePaletteRGB(pal, tCol);

        const lifeFade = Math.sin((p.life / p.maxLife) * Math.PI);
        const alpha = (0.28 + conc * 0.44) * Math.max(0.15, lifeFade);
        bCtx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
        bCtx.lineWidth = (0.9 + conc * 1.15) * (1.25 - normD * 0.55);

        bCtx.beginPath();
        bCtx.moveTo(p.px, p.py);
        bCtx.lineTo(p.x, p.y);
        bCtx.stroke();

        if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10 || p.life >= p.maxLife) {
          this.spawnParticleAtSource(p, w, h, layerState, Math.random);
        }
      }
      bCtx.restore();

      // Composite transparent trail buffer cleanly onto stage
      const ctx = pg.drawingContext;
      ctx.save();
      ctx.globalCompositeOperation = mixCount > 1 ? "screen" : "source-over";
      ctx.globalAlpha = mixCount > 1 ? 0.94 : 1.0;
      ctx.drawImage(this.buffer.elt, 0, 0, w, h);
      ctx.restore();
    }
  }

  // =========================================================================
  // LAYER 2 · VORONOI CRYSTALS (Stained Glass Concentrating at Hand Source)
  // =========================================================================
  class VoronoiCrystalsLayer {
    constructor() {
      this.id = "voronoi";
      this.buttonNum = 2;
      this.name = "Voronoi Crystals";
      this.shortName = "VORONOI";
    }

    reset() {}

    computeCells(sites, w, h) {
      const cells = [];
      const pad = 2;
      for (let i = 0; i < sites.length; i++) {
        const sA = sites[i];
        let poly = [
          { x: -pad, y: -pad },
          { x: w + pad, y: -pad },
          { x: w + pad, y: h + pad },
          { x: -pad, y: h + pad },
        ];
        for (let j = 0; j < sites.length; j++) {
          if (i === j) continue;
          const sB = sites[j];
          const nx = sB.x - sA.x;
          const ny = sB.y - sA.y;
          const mx = (sA.x + sB.x) * 0.5;
          const my = (sA.y + sB.y) * 0.5;
          const c = nx * mx + ny * my;

          const out = [];
          const len = poly.length;
          if (len === 0) break;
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
              }
            } else if (d2 <= 0) {
              const t = d1 / (d1 - d2);
              out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
            }
          }
          poly = out;
        }
        if (poly.length >= 3) {
          cells.push({ site: sA, poly });
        }
      }
      return cells;
    }

    render(pg, layerState, globalState, isExport, mixCount) {
      const w = pg.width;
      const h = pg.height;
      const ctx = pg.drawingContext;
      const pal = globalState.palette;
      const rng = createRng(layerState.seed + 303);

      const sx = layerState.x * w;
      const sy = layerState.y * h;
      const conc = layerState.depth; // 0 = few wide shards, 1 = dense crystal cluster at hand source
      const rot = layerState.tilt * 0.9;

      // Depth drives crystal count (14..42) AND gravitational concentration around the hand pointer!
      const count = Math.floor(14 + conc * 28);
      const maxRadius = Math.hypot(w, h) * 0.62;
      const sites = [];

      for (let i = 0; i < count; i++) {
        // Golden-angle spiral distribution anchored at the hand source
        const frac = (i + 0.5) / count;
        const theta = i * 2.3999632 + rot + (rng() - 0.5) * 0.35;
        // Higher concentration pulls facets tightly toward the hand pointer (nonlinear power curve)
        const radialExponent = 0.55 + conc * 1.65;
        const distNorm = Math.pow(frac, radialExponent);
        const drift = Math.sin(globalState.time * 0.45 + i * 1.9) * (0.012 * (1.2 - conc * 0.5));
        const r = (distNorm + drift) * maxRadius * (1.08 - conc * 0.38);

        const x = sx + Math.cos(theta) * r;
        const y = sy + Math.sin(theta) * r;

        sites.push({
          x,
          y,
          toneBias: rng(),
          pulsePhase: rng() * Math.PI * 2,
        });
      }

      const cells = this.computeCells(sites, w, h);
      const maxDist = Math.hypot(w, h) * (0.85 - conc * 0.32);
      const [rHi, gHi, bHi] = samplePaletteRGB(pal, 0.97);

      ctx.save();
      // Slightly richer base when solo; balanced translucency when mixed
      const fillAlpha = mixCount > 1 ? 0.84 : 0.96;

      for (let i = 0; i < cells.length; i++) {
        const { site, poly } = cells[i];
        const dToSource = Math.hypot(site.x - sx, site.y - sy);
        const prox = Math.max(0, 1 - dToSource / maxDist);
        const pulse = Math.sin(globalState.time * 1.1 + site.pulsePhase) * 0.04;
        const tBase = Math.max(
          0.06,
          Math.min(0.95, Math.pow(prox, 1.15) * (0.72 + conc * 0.22) + site.toneBias * 0.24 + pulse)
        );
        const tDeep = Math.max(0.02, tBase - 0.26);

        const [rA, gA, bA] = samplePaletteRGB(pal, tBase);
        const [rB, gB, bB] = samplePaletteRGB(pal, tDeep);

        const facetGrad = ctx.createLinearGradient(
          sx,
          sy,
          site.x + (site.x - sx) * 0.55,
          site.y + (site.y - sy) * 0.55
        );
        facetGrad.addColorStop(0, `rgba(${rA},${gA},${bA},${fillAlpha})`);
        facetGrad.addColorStop(1, `rgba(${rB},${gB},${bB},${fillAlpha})`);

        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let k = 1; k < poly.length; k++) {
          ctx.lineTo(poly[k].x, poly[k].y);
        }
        ctx.closePath();
        ctx.fillStyle = facetGrad;
        ctx.fill();

        // Luminous stained-glass leading / facet edge
        ctx.strokeStyle = `rgba(${rHi},${gHi},${bHi},${0.16 + prox * (0.35 + conc * 0.25)})`;
        ctx.lineWidth = (isExport ? 2.2 : 1.3) * (0.85 + prox * 0.4);
        ctx.stroke();
      }

      // Crystalline light bloom directly at the hand pointer source
      const bloomR = Math.min(w, h) * (0.48 - conc * 0.22);
      const bloom = ctx.createRadialGradient(sx, sy, 0, sx, sy, bloomR);
      bloom.addColorStop(0, `rgba(${rHi},${gHi},${bHi},${0.22 + conc * 0.24})`);
      bloom.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  // =========================================================================
  // LAYER 3 · WAVE FUNCTION (Interference Ripples Radiating from Hand Source)
  // =========================================================================
  class WaveFunctionLayer {
    constructor() {
      this.id = "waves";
      this.buttonNum = 3;
      this.name = "Wave Ripples";
      this.shortName = "WAVES";
      this.fieldG = null;
      this.lastKey = "";
    }

    reset() {}

    render(pg, layerState, globalState, isExport, mixCount) {
      const w = pg.width;
      const h = pg.height;
      const scale = isExport ? 2 : 4;
      const gw = Math.max(2, Math.floor(w / scale));
      const gh = Math.max(2, Math.floor(h / scale));

      let targetG;
      if (isExport) {
        targetG = createGraphics(gw, gh);
        targetG.pixelDensity(1);
      } else {
        const key = `${gw}x${gh}`;
        if (!this.fieldG || this.lastKey !== key) {
          if (this.fieldG) this.fieldG.remove();
          this.fieldG = createGraphics(gw, gh);
          this.fieldG.pixelDensity(1);
          this.lastKey = key;
        }
        targetG = this.fieldG;
      }

      const pal = globalState.palette;
      const conc = layerState.depth; // 0 = thin/dull ambient ripples, 1 = dense concentrated waves

      // Cap palette highlight stop so white crests never wash out Flow or Voronoi layers
      const peakTone = mixCount > 1 ? 0.48 + conc * 0.36 : 0.62 + conc * 0.3;
      const lutR = new Uint8Array(256);
      const lutG = new Uint8Array(256);
      const lutB = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const t = Math.pow(i / 255, 1.35) * peakTone;
        const [r, g, b] = samplePaletteRGB(pal, t);
        lutR[i] = r;
        lutG[i] = g;
        lutB[i] = b;
      }

      // Primary emitter sits directly at the hand pointer; twin interference node orbits closer as depth increases
      const s1x = gw * layerState.x;
      const s1y = gh * layerState.y;
      const twinDist = Math.min(gw, gh) * (0.36 - conc * 0.24);
      const twinAngle = layerState.tilt * Math.PI * 0.9 + (layerState.seed % 360) * 0.01745;
      const s2x = s1x + Math.cos(twinAngle) * twinDist;
      const s2y = s1y + Math.sin(twinAngle) * twinDist;

      // Closer hand -> higher spatial wave frequency (more concentrated interference bands)
      const minDim = Math.min(gw, gh);
      const kWave = (0.09 + conc * 0.24) * (220 / Math.max(110, minDim));
      const phase = globalState.time * (1.35 + conc * 1.25);

      // Lower depth thins out the bright crests (higher power) and dulls opacity;
      // higher depth fills out denser, brighter interference bands near the hand source.
      const crestSharpness = 4.2 - conc * 2.0; // ~4.2 (razor-thin) at depth 0 -> ~2.2 at depth 1
      const falloffRadius = Math.hypot(gw, gh) * (0.62 - conc * 0.2);
      const depthGain = mixCount > 1 ? 0.26 + conc * 0.64 : 0.48 + conc * 0.52;
      const troughFloor = mixCount > 1 ? 0.0 : 0.08;

      targetG.loadPixels();
      const pix = targetG.pixels;
      let idx = 0;
      for (let y = 0; y < gh; y++) {
        const dy1 = y - s1y;
        const dy2 = y - s2y;
        const dy1Sq = dy1 * dy1;
        const dy2Sq = dy2 * dy2;

        for (let x = 0; x < gw; x++) {
          const dx1 = x - s1x;
          const dx2 = x - s2x;

          const d1 = Math.sqrt(dx1 * dx1 + dy1Sq);
          const d2 = Math.sqrt(dx2 * dx2 + dy2Sq);

          const w1 = Math.sin(d1 * kWave - phase);
          const w2 = Math.sin(d2 * kWave - phase * 1.04);

          // Constructive crest normalized to 0..1, sharpened so low depth thins white peaks cleanly
          const rawCrest = 0.5 + 0.5 * ((w1 + w2) * 0.5);
          const thinned = Math.pow(rawCrest, crestSharpness);
          const radialFade = Math.exp(-d1 / falloffRadius);
          const energy = thinned * (0.22 + 0.78 * radialFade);

          const lutIdx = Math.max(0, Math.min(255, Math.floor(energy * 255)));
          const alphaNorm = Math.min(1, troughFloor + energy * depthGain);

          pix[idx] = lutR[lutIdx];
          pix[idx + 1] = lutG[lutIdx];
          pix[idx + 2] = lutB[lutIdx];
          pix[idx + 3] = Math.floor(alphaNorm * 255);
          idx += 4;
        }
      }
      targetG.updatePixels();

      const ctx = pg.drawingContext;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // Screen blend with depth-scaled opacity keeps ripples subtle at low depth and vibrant up close
      ctx.globalCompositeOperation = mixCount > 1 ? "screen" : "source-over";
      ctx.globalAlpha = mixCount > 1 ? 0.42 + conc * 0.44 : 1.0;
      ctx.drawImage(targetG.elt, 0, 0, w, h);
      ctx.restore();

      if (isExport) {
        targetG.remove();
      }
    }
  }

  /**
   * Composite all enabled layers in optimal visual order:
   *   Backdrop -> Voronoi Crystals (glass substrate) -> Wave Function (caustic screen) -> Flow Field (luminous trails)
   */
  window.createArtMixer = function createArtMixer() {
    const layers = {
      flow: new FlowFieldLayer(),
      voronoi: new VoronoiCrystalsLayer(),
      waves: new WaveFunctionLayer(),
    };

    const drawOrder = ["voronoi", "waves", "flow"];

    return {
      layers,
      resetAll() {
        Object.values(layers).forEach((l) => l.reset());
      },
      resetLayer(id) {
        if (layers[id]) layers[id].reset();
      },
      renderComposite(pg, globalState, isExport = false) {
        drawBaseBackdrop(pg, globalState.palette);

        const enabledIds = drawOrder.filter((id) => globalState.layers[id].enabled);
        const mixCount = enabledIds.length;

        for (const id of enabledIds) {
          layers[id].render(pg, globalState.layers[id], globalState, isExport, mixCount);
        }

        applySubtleVignette(pg, 0.28);
        applyFilmGrain(pg, isExport ? 17 : 11);
      },
    };
  };
})();
