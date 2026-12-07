/**
 * Curated wallpaper palettes + Arduino NeoPixel RGB targets + ambient synth chords.
 * Every palette is art-directed so any hand gesture produces a cohesive wallpaper.
 */
window.WALLPAPER_PALETTES = [
  {
    id: "obsidian-ember",
    name: "Obsidian Ember",
    shortName: "OBSIDIAN EMBER",
    bg: "#09080d",
    colors: ["#191324", "#4d1f3a", "#a83344", "#ef6c47", "#ffd29d"],
    accentRgb: [239, 108, 71],
    chordHz: [146.83, 220.0, 293.66, 369.99], // D major9 warm drone
  },
  {
    id: "nordic-dawn",
    name: "Nordic Dawn",
    shortName: "NORDIC DAWN",
    bg: "#0a111a",
    colors: ["#132437", "#234763", "#4f839c", "#d8a48f", "#f6e4d2"],
    accentRgb: [216, 164, 143],
    chordHz: [130.81, 196.0, 246.94, 329.63], // C maj7
  },
  {
    id: "kyoto-dusk",
    name: "Kyoto Dusk",
    shortName: "KYOTO DUSK",
    bg: "#0d0a17",
    colors: ["#1c1533", "#40265e", "#874378", "#d9778b", "#ffd8c4"],
    accentRgb: [217, 119, 139],
    chordHz: [164.81, 246.94, 329.63, 392.0], // E min7
  },
  {
    id: "biolume-abyss",
    name: "Biolume Abyss",
    shortName: "BIOLUME ABYSS",
    bg: "#030b10",
    colors: ["#071d29", "#0c3c4c", "#117a80", "#38d3b8", "#c8fff4"],
    accentRgb: [56, 211, 184],
    chordHz: [110.0, 164.81, 220.0, 261.63], // A min7
  },
  {
    id: "sahara-mirage",
    name: "Sahara Mirage",
    shortName: "SAHARA MIRAGE",
    bg: "#120c08",
    colors: ["#2b1a12", "#69341d", "#b55d2c", "#e59d52", "#fce6be"],
    accentRgb: [229, 157, 82],
    chordHz: [146.83, 220.0, 261.63, 329.63], // D min9
  },
  {
    id: "glacier-mist",
    name: "Glacier Mist",
    shortName: "GLACIER MIST",
    bg: "#080f18",
    colors: ["#102338", "#1f476e", "#4482b5", "#8cc5e8", "#e8f7ff"],
    accentRgb: [140, 197, 232],
    chordHz: [174.61, 261.63, 329.63, 392.0], // F maj9
  },
  {
    id: "velvet-acid",
    name: "Velvet Acid",
    shortName: "VELVET ACID",
    bg: "#090b08",
    colors: ["#151f18", "#25402b", "#467537", "#99c944", "#e8ff9c"],
    accentRgb: [153, 201, 68],
    chordHz: [123.47, 185.0, 246.94, 293.66], // B min7
  },
  {
    id: "solar-eclipse",
    name: "Solar Eclipse",
    shortName: "SOLAR ECLIPSE",
    bg: "#060609",
    colors: ["#14141f", "#2c2b42", "#5d5a7a", "#b8a898", "#fff5e4"],
    accentRgb: [240, 222, 198],
    chordHz: [138.59, 207.65, 277.18, 329.63], // C# min7
  },
];

/**
 * Sample a smooth RGB triple [r, g, b] along a palette's 5-stop ramp (t in 0..1).
 */
window.samplePaletteRGB = function samplePaletteRGB(palette, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const stops = palette._rgbStops || (palette._rgbStops = palette.colors.map(hexToRgb));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
};

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) * 0.5;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(h + 1 / 3) * 255),
    Math.round(hue2rgb(h) * 255),
    Math.round(hue2rgb(h - 1 / 3) * 255),
  ];
}

// Memoized O(1) HSL color harmonizer for Flow streams over colored Voronoi shards
const _harmonyCache = new Map();
window.harmonizeFlowRgb = function harmonizeFlowRgb(flowPal, bgPal, frac) {
  const fKey = Math.round(frac * 100);
  const key = `${flowPal.id}|${bgPal ? bgPal.id : ""}|${fKey}`;
  const cached = _harmonyCache.get(key);
  if (cached) return cached;

  const [fr, fg, fb] = window.samplePaletteRGB(flowPal, 0.36 + frac * 0.44);
  if (!bgPal) {
    const res = [fr, fg, fb];
    _harmonyCache.set(key, res);
    return res;
  }

  const [fh, fs, fl] = rgbToHsl(fr, fg, fb);
  const [br, bg, bb] = window.samplePaletteRGB(bgPal, 0.58);
  const [bh, bs, bl] = rgbToHsl(br, bg, bb);

  let dh = bh - fh;
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;
  const h = (fh + dh * 0.28 + 1) % 1;

  const s = Math.min(0.95, Math.max(0.68, fs * 0.72 + bs * 0.28 + 0.1));
  const lTarget = bl > 0.52 ? Math.max(0.38, fl * 0.85) : Math.min(0.66, Math.max(0.46, fl * 1.05));
  const res = hslToRgb(h, s, lTarget);
  _harmonyCache.set(key, res);
  return res;
};
