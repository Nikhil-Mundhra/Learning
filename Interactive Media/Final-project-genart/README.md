# Tactile Generative Wallpaper Synth

A handheld, tactile generative art wallpaper synthesizer built with **p5.js**, **ml5.js HandPose**, **p5.sound**, and an upcoming **3-button Arduino Uno (`p5.webserial`)** physical controller.

Instead of typing prompts or fiddling with complex sliders, visual art is played like a physical musical synthesizer:
- **Left hand (`ml5.js` HandPose):** Pinch **thumb + index** to turn your hand pointer into the **live source** of the artwork, and move your hand **closer to or farther from the screen** to control how **concentrated** the art forms. Release the pinch to **lock** the layer right where you sculpted it.
- **Right hand (3 tactile buttons — emulated via keys `1`, `2`, `3` in the standalone prototype):** Mix and match three distinct generative art layers simultaneously—**Flow Field**, **Voronoi Crystals**, and **Wave Ripples**—harmonized under curated palettes, then export a clean high-resolution wallpaper PNG (`1920×1080` Desktop or `1080×1920` Phone).

---

## Live Links & Demo

- **Live Prototype (p5.js Web Editor):** https://editor.p5js.org/Nikhil-Mundhra/full/XGSRg4G-Z
- **Demo Video (Google Drive):** https://drive.google.com/file/d/1bHMDqyuY5n7d23NwS512VCe2GkWTTj3W/view?usp=sharing
- **Week 12 Final Project Proposal (WordPress Block HTML):** [`docs/week12-final-project-proposal-wordpress.html`](./docs/week12-final-project-proposal-wordpress.html)

---

## Live Prototype Screenshots

### 1. Flow Field Solo — Pinch-to-Sculpt Source (`Obsidian Ember`, 16:9 Desktop)
Pinching the left hand activates the sculpting reticle (`FLOW`), emitting Perlin noise particle trails directly from the hand pointer while releasing immediately freezes the sculpted state.

![Flow Field solo sculpting with live pinch reticle](./standalone-prototype/screenshots/01-flow-field-solo.png)

### 2. Full 3-Layer Mix — Flow + Voronoi + Wave Ripples (`Biolume Abyss`, 16:9 Desktop)
All three generative layers blended simultaneously (`Voronoi` stained-glass substrate + `Wave Ripples` luminous screen interference + `Flow Field` transparent particle trails) with independent sculpted sources.

![Three-layer generative mix in Biolume Abyss palette](./standalone-prototype/screenshots/02-three-layer-mix.png)

### 3. Phone Wallpaper Framing — Flow + Voronoi (`Sahara Mirage`, 9:16 Phone)
Instant switching to `9:16` phone lock-screen framing (`1080×1920` export) with golden Perlin silk weaving across Voronoi crystal facets.

![9:16 Phone wallpaper mode with Flow Field and Voronoi Crystals](./standalone-prototype/screenshots/03-phone-flow-voronoi.png)

---

## How the 3-Button Mixer Works

Each tactile button (`1`, `2`, `3`) maps 1-to-1 to one generative art layer, using **Short Tap** for layer mixing/focusing and **Hold (`0.5s`)** for global synth actions—so zero physical sliders or menus are needed:

| Button / Key | Layer | Short Tap (Mix & Sculpt) | Hold `0.5s` (or Shortcut) |
| :---: | :--- | :--- | :--- |
| **`1`** | **Flow Field** (Perlin Particle Trails) | **OFF → ON + SCULPT**<br>**IN MIX → SCULPT** (re-focus)<br>**SCULPT → OFF** (remove from mix) | **Mutate / Reseed** active layer (`R`) |
| **`2`** | **Voronoi Crystals** (Stained-Glass Tessellation) | Same 3-step layer toggle/focus | **Cycle Color Palette** (`P`) |
| **`3`** | **Wave Ripples** (Dual-Source Interference) | Same 3-step layer toggle/focus | **Export HD PNG Wallpaper** (`E`) |

### Left-Hand Gestures (`ml5.js` HandPose)
- **Pinch (Thumb + Index):** Engages sculpting for whichever layer is marked `SCULPT`. Pinch distance is normalized against palm size (`wrist → middle_finger_mcp`) with hysteresis (`< 0.38` engage / `> 0.50` release) so pinching works reliably at any distance from the camera.
- **Pointer `(X, Y)` → Art Source:** Positions the emission origin (Flow), crystal cluster center & light source (Voronoi), or primary wave emitter (Wave Ripples).
- **Hand Closeness (Depth) → Concentration:** Estimated continuously from normalized palm size (`palmSize / videoHeight`):
  - **Flow Field:** Closer hand narrows the emission radius right around your fingers, raises active particle density, and tightens Perlin curl.
  - **Voronoi Crystals:** Closer hand increases shard count (`14 → 42`) and pulls crystal facets tighter around the pointer.
  - **Wave Ripples:** Closer hand tightens twin-emitter spacing, increases spatial wave frequency, and concentrates ripple intensity around the pointer.
- **Release Pinch → Lock:** Locks the active layer's sculpted `(X, Y, depth, tilt)` so you can lower your hand or tap another button to layer the next art type without disturbing the first.

### Extra Testing Controls (Standalone Prototype)
| Input | Action |
| :--- | :--- |
| **Mouse Drag (on canvas)** | Mouse fallback for left-hand pinch `(X, Y)` when testing without a webcam |
| **Scroll Wheel** or **`↑` / `↓`** | Adjust active layer **Depth / Concentration (`0–100%`)** without a webcam |
| **`A`** | Toggle `16:9 Desktop` (`1920×1080`) / `9:16 Phone` (`1080×1920`) framing |
| **`M`** | Toggle optional subtle `p5.sound` ambient synth (filter tracks hand depth) |
| **`C`** | Toggle mirrored webcam + hand-skeleton PiP preview |
| **`H`** | Hide / show HUD overlays |

---

## Running Locally

Because webcam access (`ml5.js`) and Web Audio (`p5.sound`) require a local HTTP context rather than `file://`, serve the [`standalone-prototype/`](./standalone-prototype) directory locally:

```bash
cd "standalone-prototype"
python3 -m http.server 8765
```

Then open **`http://localhost:8765`** in Chrome or Safari and grant webcam permission (or drag + scroll directly on the canvas to test without a camera).

---

## Repository Structure

```text
Final-project-genart/
├── README.md                          # Project documentation & hardware roadmap
├── docs/
│   └── week12-final-project-proposal-wordpress.html  # Week 12 WordPress proposal post
├── standalone-prototype/              # Runnable modular p5.js + ml5.js prototype
│   ├── index.html                     # Semantic HUD + User/Dev mode toggle + Arduino dock
│   ├── style.css                      # Hardware-inspired rounded-rectangle dark styling
│   ├── palettes.js                    # 8 curated wallpaper palettes + memoized HSL harmony
│   ├── engines.js                     # Coupled Flow/Voronoi/Wave physics + 4K unsharp export + trail GC
│   ├── hand-tracker.js                # ml5.handPose pinch/depth/speed + 60fps glide + mouse fallback
│   ├── hardware-ui.js                 # 3-button HardwareBridge (WebSerial-ready), HUD, p5.sound synth
│   ├── sketch.js                      # Main coordinator, gesture stack, layer order, 4K PNG & 10s clip export
│   └── screenshots/                   # Prototype UI captures
├── media/                             # Latest exported wallpapers, screenshots & demo recordings
└── examples/                          # Reference sketches, JSON remixes & tutorial notes
```

---

## Phase 2: Arduino Uno Hardware & `p5.webserial` Plan

The standalone prototype already isolates button handling and feedback packets inside `HardwareBridge` ([`sketch.js`](./standalone-prototype/sketch.js)) so transitioning from keyboard testing to the physical right-hand 3-button controller requires minimal changes:

- **Controller Hardware (Arduino Uno / RedBoard):**
  - **3× Momentary Tactile Pushbuttons** (`D2`, `D3`, `D4` with `INPUT_PULLUP`) — short tap vs. hold handled identically in `HardwareBridge`.
  - **I2C 128×64 OLED Display** (`A4` SDA / `A5` SCL, using lightweight `SSD1306Ascii` to stay well inside the Uno's 2 KB SRAM).
  - **NeoPixel Ring / LED** (`D6`, updated on color change with capped brightness to prevent serial interrupt drops).
  - **Haptic Vibration Motor** (`D5` via transistor + flyback diode, or I2C `DRV2605L`) for tactile clicks and export confirmation.
- **Bidirectional Serial Protocol (`p5.webserial`):**
  - **Arduino → p5.js:** `B:1:DOWN\n`, `B:1:UP\n` (piped directly into `HardwareBridge.pressDown(n)` / `pressUp(n)`).
  - **p5.js → Arduino:** Compact packets already previewed via `HardwareBridge.getArduinoFeedbackPacket()`:
    - `C:r,g,b` (NeoPixel palette accent color)
    - `T1:MIX FLOW+VORONOI` / `T2:VORONOI D64% LIVE` (2-line OLED readout)
    - `H:CLICK` / `H:PULSE` / `H:EXPORT_BUZZ` (haptic feedback cue)

---

## References & Citations

- **Hand Tracking Reference:** The Coding Train — [ml5.js Hand Pose Painting](https://thecodingtrain.com/tracks/ml5js-beginners-guide/ml5/hand-pose) (basis for thumb + index pinch interaction).
- **Flow Field Reference:** p5js.ai Gallery — [Flow Field — Perlin Noise Particle Trails](https://p5js.ai/gallery/s/ai-flow-field-perlin-noise-particle-trails-mesmerizing-gener).
- **Voronoi Crystals Reference:** p5js.ai Gallery — [Voronoi Crystals — Stained Glass Tessellation](https://p5js.ai/gallery/s/ai-voronoi-crystals-stained-glass-tessellation-beautiful-cry).
- **Wave Ripples Reference:** p5js.ai Gallery — [Wave Function Simulator — Physics Interference Visualization](https://p5js.ai/gallery/s/ai-wave-function-simulator-physics-interference-visualizatio).
- **Color Palette & Early Generative Exploration:** Steve's Makerspace — [Wavy Line Art Maker](https://youtu.be/_9yK32iUHm0) & Federico Pepe — [nice-color-palettes](https://github.com/federico-pepe/nice-color-palettes).
- **Libraries & Hardware:** [p5.js & p5.sound](https://p5js.org/), [ml5.js](https://ml5js.org/), [p5.webserial](https://github.com/gohai/p5.webserial), and [SparkFun Inventor's Kit v4.1.2](https://learn.sparkfun.com/tutorials/sparkfun-inventors-kit-experiment-guide---v41).
