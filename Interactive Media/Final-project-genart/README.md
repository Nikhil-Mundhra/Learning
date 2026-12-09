# Tactile Generative Wallpaper Synth

A handheld, tactile generative art wallpaper synthesizer built with **p5.js**, **ml5.js HandPose**, **p5.sound**, and a **3-button Arduino Uno controller over native Web Serial at 9600 baud**.

Instead of typing prompts or fiddling with complex sliders, visual art is played like a physical musical synthesizer:
- **Left hand (`ml5.js` HandPose):** Pinch **thumb + index** to turn your hand pointer into the **live source** of the artwork, and move your hand **closer to or farther from the screen** to control how **concentrated** the art forms. Release the pinch to **lock** the layer right where you sculpted it.
- **Right hand (3 tactile buttons — emulated via keys `1`, `2`, `3`):** Button 1 cycles the active Flow / Voronoi / Waves brush, button 2 cycles colors, and holding button 3 freezes motion and audio while gestures can still edit the composition. Existing artwork stays in the composition when brushes change.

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

## Three-button controller mapping

The physical buttons, simulated controller buttons in Dev Mode, and keyboard keys `1`, `2`, `3` all use the same mapping:

| Button / Key | Action |
| :---: | :--- |
| **1 / D3** | Cycle **Flow → Voronoi → Waves → Flow**, once per press. Starts in Flow. |
| **2 / D2** | Cycle the active brush’s **color palette and harmony**, matching keyboard **P**. |
| **3 / D4** | **Pause while held; release to resume.** Freezes animation, trails and audio; gesture edits remain live. |

Holding 1 or 2 does not repeat their action. Long presses do not trigger extra actions; use **Z** for undo and **E** for export, or the toolbar. Finishing a stroke before a mode change prevents one gesture from mixing brush types. Use **A** or the toolbar for orientation. While paused, pinch or drag to edit all three modes; new Flow strokes appear as static glowing paths until release starts their particles. Depth, colors, and mode switching stay available. Keyboard focus loss releases local holds; USB disconnect releases physical holds.

### Left-Hand Gestures (`ml5.js` HandPose)
- **Pinch (Thumb + Index):** Engages sculpting for whichever layer is marked `SCULPT`. Pinch distance is normalized against palm size (`wrist → middle_finger_mcp`) with hysteresis (`< 0.38` engage / `> 0.50` release) so pinching works reliably at any distance from the camera.
- **Pointer `(X, Y)` → Art Source:** Positions the emission origin (Flow), crystal cluster center & light source (Voronoi), or primary wave emitter (Wave Ripples).
- **Hand Closeness (Depth) → Concentration:** Estimated continuously from normalized palm size (`palmSize / videoHeight`):
  - **Flow Field:** Closer hand narrows the emission radius right around your fingers, raises active particle density, and tightens Perlin curl.
  - **Voronoi Crystals:** Closer hand increases shard count (`14 → 42`) and pulls crystal facets tighter around the pointer.
  - **Wave Ripples:** Closer hand tightens twin-emitter spacing, increases spatial wave frequency, and concentrates ripple intensity around the pointer.
- **Release Pinch → Lock:** Locks the active layer's sculpted `(X, Y, depth, tilt)` so you can lower your hand or tap another button to layer the next art type without disturbing the first.

### Gesture-responsive synthesized audio

Click **Sound** or press **M** once to enable browser audio. Flow uses warm, slowly breathing pads and airy texture; Voronoi adds soft glass bells over a velvet drone; Waves combines rounded resonant plucks with gently pulsing tones. All sound is synthesized locally through Web Audio, with stereo reverb, dark echoes, and smooth transitions; no audio samples are downloaded.

Horizontal hand position moves the sound across stereo, vertical position selects harmonious notes, closeness shapes warmth and intensity, and speed adds texture and note activity. Button 2 changes the active brush’s colors and musical harmony. Holding button 3 fades all sound, including effect tails and cues, to silence while visual gesture editing stays available. Release resumes motion and enabled audio without replaying missed notes. Sound stays off if you muted it.

### Extra Testing Controls (Standalone Prototype)
| Input | Action |
| :--- | :--- |
| **Mouse Drag (on canvas)** | Mouse fallback for left-hand pinch `(X, Y)` when testing without a webcam |
| **Scroll Wheel** or **`↑` / `↓`** | Adjust active layer **Depth / Concentration (`0–100%`)** without a webcam |
| **`A`** | Toggle `16:9 Desktop` (`1920×1080`) / `9:16 Phone` (`1080×1920`) framing |
| **`M`** | Toggle optional gesture-responsive synthesized audio |
| **`C`** | Toggle mirrored webcam + hand-skeleton PiP preview |
| **`H`** | Hide / show HUD overlays |

---

## Running Locally

Because webcam access (`ml5.js`) and Web Audio (`p5.sound`) require a local HTTP context rather than `file://`, serve the [`standalone-prototype/`](./standalone-prototype) directory locally:

```bash
cd "standalone-prototype"
python3 -m http.server 8877 --bind 127.0.0.1
```

Then open **`http://127.0.0.1:8877`** and grant webcam permission (or drag + scroll directly on the canvas to test without a camera). Use **Chrome or Edge** for the physical USB controller; other browsers can use the keyboard/mouse controls. If that port is occupied, choose another free port in the command and URL.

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
│   ├── serial-controller.js           # Native Web Serial reader at 9600 baud
│   ├── sketch.js                      # Main coordinator, gesture stack, layer order, 4K PNG & 10s clip export
│   └── screenshots/                   # Prototype UI captures
├── media/                             # Latest exported wallpapers, screenshots & demo recordings
└── examples/                          # Reference sketches, JSON remixes & tutorial notes
```

---

## Arduino Uno connection — 9600 baud

1. Upload the current [`ThreeButtonTest.ino`](./hardware/arduino/ThreeButtonTest/ThreeButtonTest.ino) sketch once to apply the software correction for the swapped button 1/2 wires, and refresh the browser to load its matching status parser. Communication remains at 9600 baud.
2. Each normally-open momentary button connects its digital input to common GND: physical button 1 **D3**, button 2 **D2**, button 3 **D4**. `INPUT_PULLUP` needs no external resistors. LEDs on **D11**, **D10**, and **D9** follow buttons 1, 2, and 3 respectively.
3. Close Arduino Serial Monitor, open the local prototype in Chrome/Edge, click **Connect controller**, and select the Uno's USB port. Only one application can hold the port at a time.
4. Confirm **USB: receiving** appears next to the tracking status. An open port alone is shown as **USB: waiting for Uno…**; if valid input stops, the app shows **USB: no button data**. Press **D** for Dev Mode to see the last USB message. Only one browser tab/application can use the Uno's serial port at a time.
5. The browser's [`serial-controller.js`](./standalone-prototype/serial-controller.js) reads newline-delimited `B:1:DOWN` / `B:1:UP` events at **9600 baud**, including partial and bundled serial chunks. Startup banners are ignored. The once-per-second `STATUS D3=… D2=… D4=…` line lists inputs in logical button order and recovers missed press/release edges; repeated status lines do not repeatedly cycle modes or colors. The browser also accepts the earlier sketch's `D2, D3, D4` status order.

The reader uses native byte-stream reads where supported, with a default-reader fallback, and asserts the Uno adapter's DTR/RTS control lines like Serial Monitor. If valid button data stops for 3.5 seconds, stale held inputs are released and the visible USB status changes; receiving valid data restores the live status.

The transport follows the native [Web Serial API](https://developer.chrome.com/docs/capabilities/serial). If the port disconnects while 3 is held, the browser releases the physical pause. Simulated buttons are available with **D** (Dev Mode); keyboard **1/2/3** also work without USB.

### Planned feedback modules

- **Controller Hardware (Arduino Uno / RedBoard):**
  - **3× Momentary Tactile Pushbuttons** (`D2`, `D3`, `D4` with `INPUT_PULLUP`) — connected as described above.
  - **I2C 128×64 OLED Display** (`A4` SDA / `A5` SCL, using lightweight `SSD1306Ascii` to stay well inside the Uno's 2 KB SRAM).
  - **NeoPixel Ring / LED** (`D6`, updated on color change with capped brightness to prevent serial interrupt drops).
  - **Haptic Vibration Motor** (`D5` via transistor + flyback diode, or I2C `DRV2605L`) for tactile clicks and export confirmation.
- **Feedback protocol preview (console only; output hardware is not implemented yet):**
  - **Arduino → p5.js:** `B:1:DOWN\n`, `B:1:UP\n` (piped directly into `HardwareBridge.pressDown(n)` / `pressUp(n)`).
  - **p5.js feedback preview:** `HardwareBridge.logFeedbackPacket()` logs potential output packets; these are not sent over USB yet:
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
