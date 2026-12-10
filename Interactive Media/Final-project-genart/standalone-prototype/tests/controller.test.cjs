const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function environment() {
  const elements = new Map();
  const listeners = new Map();
  const counts = { steps: 0, renders: 0, simulations: 0, images: 0, preserved: 0 };
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      dataset: {}, attributes: {}, textContent: '', hidden: false, src: '', alt: '',
      listeners: {},
      style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener(name, cb) { this.listeners[name] = cb; },
    });
    return elements.get(id);
  };
  const c = vm.createContext({
    console: { info() {}, warn() {} },
    performance: { now: () => 0 }, // Guard against falsey timestamps on first input.
    setTimeout, clearTimeout, TextDecoder, TextEncoder, navigator: {},
    window: { addEventListener: (name, cb) => listeners.set(name, cb) },
    document: { getElementById: element,
      documentElement: { style: { setProperty() {} } },
      body: { classList: { toggle() {} } }, addEventListener() {} },
    width: 960, height: 540, windowWidth: 1000, windowHeight: 800, deltaTime: 16,
    image() { counts.images++; },
    resizeCanvas() {},
    createGraphics(w, h) { return { width: w, height: h, pixelDensity() {},
      remove() {}, image() { counts.preserved++; } }; },
    counts,
  });
  for (const name of ['gesture-sound.js', 'hardware-ui.js', 'serial-controller.js', 'sketch.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, name), 'utf8'), c, { filename: name });
  }
  const run = (code) => vm.runInContext(code, c);
  run(`
    window.WALLPAPER_PALETTES = [
      {accentRgb:[1,2,3],shortName:'TEST',name:'Test'},
      {accentRgb:[3,2,1],shortName:'NEXT',name:'Next'}];
    engine = { clearFlowTrails() {}, renderComposite(pg,comp,state) {
      counts.renders++; if (!state.isPaused) counts.simulations++;
    } };
    tracker = { hand:{isPinched:false}, isReady:()=>false, isCamPipShown:()=>false };
    ui = window.createHardwareUI({onCycleTool:cycleTool, onCyclePalette:cyclePalette, onToggleAspect:toggleAspectRatio,
      onSetPaused:setScenePaused});
    ui.showToast = () => {};
    syncActivePalette();
    rebuildArtBuffer();
    stepPointerAndGestures = () => { counts.steps++; };
    drawSculptOverlays = () => {};
    ui.isHudHidden = () => true;
  `);
  return { c, run, element, counts, hardware: run('ui.hardware'), listeners };
}

test('button 1 cycles all three modes once per press, without clearing art', () => {
  const { run, hardware } = environment();
  run('composition.waveEmitters.push({x:0.5,y:0.5})');
  const modes = [];
  for (let i = 0; i < 3; i++) {
    hardware.pressDown(1);
    hardware.pressDown(1); // Holding/repeated DOWN must not repeat the action.
    modes.push(run('synthState.activeTool'));
    hardware.pressUp(1);
  }
  assert.deepEqual(modes, ['voronoi', 'waves', 'flow']);
  assert.equal(run('composition.waveEmitters.length'), 1);
});

test('button 2 cycles active-mode colors once per press; A still changes orientation', () => {
  const { run, hardware } = environment();
  hardware.pressDown(2);
  hardware.pressDown(2);
  assert.equal(run('synthState.toolPaletteIndices.flow'), 1);
  assert.equal(run('synthState.aspectIndex'), 0);
  hardware.pressUp(2);
  hardware.pressDown(2);
  hardware.pressUp(2);
  assert.equal(run('synthState.toolPaletteIndices.flow'), 0);
  assert.equal(run('synthState.toolPaletteIndices.voronoi'), 0);
  run('toggleAspectRatio()');
  assert.equal(run('synthState.aspectIndex'), 1);
});

test('hold 3 freezes time, motion and audio while gesture editing and redraw remain live', () => {
  const { run, hardware, counts, element } = environment();
  hardware.pressDown(3);
  const before = run('synthState.time');
  run('draw(); draw();');
  assert.equal(run('synthState.time'), before);
  assert.equal(counts.steps, 2);
  assert.equal(counts.renders, 2);
  assert.equal(counts.simulations, 0);
  assert.equal(run('ui.sound.paused'), true);
  assert.equal(counts.images, 2);
  assert.match(element('tracking-label').textContent, /paused/i);
  hardware.pressUp(3);
  run('draw()');
  assert.equal(run('synthState.isPaused'), false);
  assert.ok(run('synthState.time') > before);
  assert.equal(counts.renders, 3);
  assert.equal(counts.simulations, 1);
  assert.equal(run('ui.sound.paused'), false);
  assert.doesNotMatch(element('tracking-label').textContent, /paused/i);
});

test('changing aspect while paused preserves the frozen canvas image', () => {
  const { hardware, counts, run } = environment();
  hardware.pressDown(3);
  run('toggleAspectRatio()');
  assert.equal(counts.preserved, 1);
  assert.equal(run('synthState.isPaused'), true);
  assert.equal(counts.renders, 0);
});

test('pausing does not commit or close a gesture that is still being edited', () => {
  const { run, hardware } = environment();
  run('var ended = 0; onSculptEnd = () => { ended++; }; synthState.isSculpting = true;');
  hardware.pressDown(3);
  assert.equal(run('ended'), 0);
  assert.equal(run('synthState.isSculpting'), true);
  hardware.pressUp(3);
  assert.equal(run('ended'), 0);
});

test('mode changes finish a live stroke before switching brushes', () => {
  const { run, hardware } = environment();
  run('var ended = 0; onSculptEnd = () => { ended++; }; synthState.isSculpting = true;');
  hardware.pressDown(1);
  assert.equal(run('ended'), 1);
  assert.equal(run('synthState.isSculpting'), false);
});

test('serial events ignore banners; status recovers missing edges without repeating actions', () => {
  const { hardware, run } = environment();
  assert.equal(hardware.receiveSerialLine('Three-button test ready.'), false);
  assert.equal(hardware.receiveSerialLine('B:4:DOWN'), false);
  hardware.receiveSerialLine('B:1:DOWN');
  hardware.receiveSerialLine('B:1:DOWN');
  assert.equal(run('synthState.activeTool'), 'voronoi');
  hardware.receiveSerialLine('STATUS D2=0 D3=0 D4=0');
  hardware.receiveSerialLine('STATUS D2=0 D3=0 D4=0');
  assert.equal(run('synthState.activeTool'), 'voronoi');
  assert.equal(run('synthState.toolPaletteIndices.flow'), 0);
  assert.equal(run('synthState.toolPaletteIndices.voronoi'), 1);
  assert.equal(run('synthState.aspectIndex'), 0);
  assert.equal(run('synthState.isPaused'), true);
  hardware.receiveSerialLine('STATUS D2=1 D3=1 D4=1');
  assert.equal(run('synthState.isPaused'), false);
  hardware.receiveSerialLine('B:1:DOWN');
  assert.equal(run('synthState.activeTool'), 'waves');
});

test('swapped D3/D2 inputs keep status recovery aligned with button events', () => {
  const { hardware, run } = environment();
  assert.equal(hardware.receiveSerialLine('STATUS D3=0 D2=1 D4=1'), true);
  hardware.receiveSerialLine('B:1:DOWN');
  hardware.receiveSerialLine('STATUS D3=0 D2=1 D4=1');
  assert.equal(run('synthState.activeTool'), 'voronoi');
  assert.equal(run('synthState.toolPaletteIndices.voronoi'), 0);

  hardware.receiveSerialLine('STATUS D3=1 D2=1 D4=1');
  hardware.receiveSerialLine('STATUS D3=1 D2=0 D4=1');
  hardware.receiveSerialLine('B:2:DOWN');
  hardware.receiveSerialLine('STATUS D3=1 D2=0 D4=1');
  assert.equal(run('synthState.activeTool'), 'voronoi');
  assert.equal(run('synthState.toolPaletteIndices.voronoi'), 1);

  hardware.receiveSerialLine('STATUS D3=1 D2=1 D4=1');
  hardware.receiveSerialLine('B:1:DOWN');
  assert.equal(run('synthState.activeTool'), 'waves');
  hardware.receiveSerialLine('B:1:UP');
  hardware.receiveSerialLine('STATUS D3=1 D2=1 D4=0');
  assert.equal(run('synthState.isPaused'), true);
  hardware.receiveSerialLine('STATUS D3=1 D2=1 D4=1');
  assert.equal(run('synthState.isPaused'), false);
});

test('disconnect releases serial pause without releasing a held keyboard input', () => {
  const { hardware, run } = environment();
  hardware.pressDown(3, 'keyboard');
  hardware.pressDown(3, 'serial');
  hardware.releaseAll('serial');
  assert.equal(run('synthState.isPaused'), true);
  hardware.releaseAll('keyboard');
  assert.equal(run('synthState.isPaused'), false);
  hardware.pressDown(3, 'serial');
  hardware.releaseAll('serial');
  assert.equal(run('synthState.isPaused'), false);
});

function serialFixture(byteStream = false) {
  const e = environment();
  let stream;
  let opened;
  let closed = 0;
  const signals = [];
  const states = [], errors = [];
  const port = { readable: new ReadableStream({ ...(byteStream ? {type:'bytes'} : {}), start(c) { stream = c; } }),
    async open(options) { opened = options.baudRate; },
    async setSignals(value) { signals.push({...value}); },
    async close() { assert.equal(this.readable.locked, false); closed++; } };
  e.c.navigator.serial = { async requestPort() { return port; }, addEventListener() {} };
  const serial = e.c.window.createSerialController({
    onLine: (line) => e.hardware.receiveSerialLine(line),
    onDisconnect: () => e.hardware.releaseAll('serial'),
    onState: (s) => states.push(s), onError: (s) => errors.push(s),
  });
  return { ...e, serial, states, errors, signals, stream, port, opened: () => opened, closed: () => closed };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('USB reader parses split/coalesced CRLF lines and closes an unplugged port', async () => {
  const e = serialFixture();
  await e.serial.connect();
  assert.equal(e.opened(), 9600);
  e.stream.enqueue(new TextEncoder().encode('banner\r\nB:1:DO'));
  e.stream.enqueue(new TextEncoder().encode('WN\r\nB:1:UP\nB:3:DOWN\n'));
  await settle();
  assert.equal(e.run('synthState.activeTool'), 'voronoi');
  assert.equal(e.run('synthState.isPaused'), true);
  e.stream.close();
  await settle();
  assert.equal(e.run('synthState.isPaused'), false);
  assert.equal(e.closed(), 1);
  assert.deepEqual(e.states, ['connecting', 'connected', 'receiving', 'disconnected']);
  assert.deepEqual(e.errors, []);
});

test('disconnect cancels a pending USB read and releases a held pause', async () => {
  const e = serialFixture();
  await e.serial.connect();
  e.stream.enqueue(new TextEncoder().encode('B:3:DOWN\n'));
  await settle();
  assert.equal(e.run('synthState.isPaused'), true);
  await e.serial.disconnect();
  assert.equal(e.run('synthState.isPaused'), false);
  assert.equal(e.serial.isConnected(), false);
  assert.equal(e.closed(), 1);
});

test('cancelled port picker returns to disconnected without an error toast', async () => {
  const e = serialFixture();
  e.c.navigator.serial.requestPort = async () => { throw Object.assign(new Error(), {name:'NotFoundError'}); };
  await e.serial.connect();
  assert.deepEqual(e.states, ['connecting', 'disconnected']);
  assert.deepEqual(e.errors, []);
});

test('Uno connection opens at 9600 baud without overriding DTR/RTS control lines', async () => {
  const e = serialFixture();
  await e.serial.connect();
  assert.equal(e.opened(), 9600);
  assert.deepEqual(e.signals, []);
  await e.serial.disconnect();
});

test('native byte streams keep processing later input with the default reader', async () => {
  const e = serialFixture(true);
  await e.serial.connect();
  e.stream.enqueue(new TextEncoder().encode('STATUS D2=1 D3=1 D4=1\n'));
  await settle();
  e.stream.enqueue(new TextEncoder().encode('B:1:DOWN\nB:1:UP\n'));
  await settle();
  assert.equal(e.run('synthState.activeTool'), 'voronoi');
  e.stream.enqueue(new TextEncoder().encode('B:2:DOWN\nB:2:UP\n'));
  await settle();
  assert.equal(e.run('synthState.toolPaletteIndices.voronoi'), 1);
  assert.equal(e.run('synthState.aspectIndex'), 0);
  await e.serial.disconnect();
  assert.equal(e.closed(), 1);
});

test('failed open returns cleanly to disconnected without locking state', async () => {
  const e = serialFixture();
  e.port.open = async () => { throw new Error('port busy'); };
  await e.serial.connect();
  assert.equal(e.serial.isConnected(), false);
  assert.deepEqual(e.states, ['connecting', 'disconnected']);
});

test('silent board is distinguished from receiving data, and stale pause releases', async () => {
  const e = serialFixture();
  const timers = new Map();
  let id = 0;
  e.c.setTimeout = (fn) => { timers.set(++id, fn); return id; };
  e.c.clearTimeout = (key) => timers.delete(key);
  await e.serial.connect();
  e.stream.enqueue(new TextEncoder().encode('B:3:DOWN\n'));
  await settle();
  assert.equal(e.states.at(-1), 'receiving');
  assert.equal(e.run('synthState.isPaused'), true);
  [...timers.values()].at(-1)();
  assert.equal(e.states.at(-1), 'silent');
  assert.equal(e.run('synthState.isPaused'), false);
  e.stream.enqueue(new TextEncoder().encode('STATUS D2=1 D3=1 D4=1\n'));
  await settle();
  assert.equal(e.states.at(-1), 'receiving');
  await e.serial.disconnect();
  assert.equal(timers.size, 0);
});

test('piezo pitch rises with hand closeness, only while pinching, and stops on release or pause', async () => {
  const e = serialFixture();
  let clock = 1000;
  e.c.performance.now = () => clock;
  const written = [];
  e.port.writable = { getWriter() { return {
    write(bytes) { written.push(new TextDecoder().decode(bytes)); return Promise.resolve(); },
    releaseLock() {},
  }; } };
  e.c.window.__serial = e.serial;
  await e.serial.connect();
  e.run('controllerSerial = window.__serial; synthState.isSculpting = true; tracker.hand.isPinched = true;');

  e.run('synthState.currentDepth = 0;');
  e.run('updatePiezo();');
  clock += 100;
  e.run('synthState.currentDepth = 1;');
  e.run('updatePiezo();');
  assert.deepEqual(written, ['P:220\n', 'P:1760\n']);

  clock += 100;
  e.run('tracker.hand.isPinched = false;');
  e.run('updatePiezo();');
  assert.equal(written.at(-1), 'P:0\n');

  clock += 100;
  e.run('tracker.hand.isPinched = true; synthState.currentDepth = 0.5; updatePiezo();');
  clock += 100;
  e.run('synthState.isPaused = true; updatePiezo();');
  assert.equal(written.at(-1), 'P:0\n');
  assert.equal(written.length, 5);
  await e.serial.disconnect();
});

test('color selection notifies with visual color swatch and no visible text', () => {
  const { c, run, element, hardware } = environment();
  c.setTimeout = () => 1;
  c.clearTimeout = () => {};
  run(`
    window.WALLPAPER_PALETTES = [
      { accentRgb: [239, 108, 71], shortName: 'EMBER', name: 'Obsidian Ember',
        colors: ['#191324', '#4d1f3a', '#a83344', '#ef6c47', '#ffd29d'] },
      { accentRgb: [56, 211, 184], shortName: 'ABYSS', name: 'Biolume Abyss',
        colors: ['#071d29', '#0c3c4c', '#117a80', '#38d3b8', '#c8fff4'] },
    ];
    ui = window.createHardwareUI({ onCycleTool: cycleTool, onCyclePalette: cyclePalette,
      onToggleAspect: toggleAspectRatio, onSetPaused: setScenePaused });
    syncActivePalette();
  `);

  hardware.pressDown(2);
  hardware.pressUp(2);

  assert.equal(element('export-toast').dataset.kind, 'color');
  assert.equal(element('toast-swatch').hidden, false);
  assert.equal(element('toast-mode-img').hidden, true);
  assert.equal(element('toast-message').hidden, true);
  assert.equal(element('toast-message').textContent, '');
  assert.deepEqual(element('toast-swatch').style.props, {
    '--swatch-0': '#071d29',
    '--swatch-1': '#0c3c4c',
    '--swatch-2': '#117a80',
    '--swatch-3': '#38d3b8',
    '--swatch-4': '#c8fff4',
  });
  assert.match(element('live-announcer').textContent, /Biolume Abyss/);
});

test('toggling genart notifies with the matching mode preview image and no visible text', () => {
  const { c, run, element, hardware } = environment();
  c.setTimeout = () => 1;
  c.clearTimeout = () => {};
  run(`
    ui = window.createHardwareUI({ onCycleTool: cycleTool, onCyclePalette: cyclePalette,
      onToggleAspect: toggleAspectRatio, onSetPaused: setScenePaused });
    syncActivePalette();
  `);

  const expectedImages = ['mode-voronoi.jpg', 'mode-waves.jpg', 'mode-flow.jpg'];
  for (const expectedSrc of expectedImages) {
    hardware.pressDown(1);
    hardware.pressUp(1);
    assert.equal(element('export-toast').dataset.kind, 'mode');
    assert.equal(element('toast-mode-img').hidden, false);
    assert.equal(element('toast-mode-img').src, expectedSrc);
    assert.equal(element('toast-swatch').hidden, true);
    assert.equal(element('toast-message').hidden, true);
    assert.equal(element('toast-message').textContent, '');
  }

  run('ui.showToast("Cleared canvas")');
  assert.equal(element('export-toast').dataset.kind, 'text');
  assert.equal(element('toast-swatch').hidden, true);
  assert.equal(element('toast-mode-img').hidden, true);
  assert.equal(element('toast-message').hidden, false);
  assert.equal(element('toast-message').textContent, 'Cleared canvas');
});

test('mode toast falls back to embedded image data URI if external file fails to load', () => {
  const { c, run, element, hardware } = environment();
  c.setTimeout = () => 1;
  c.clearTimeout = () => {};
  run(`
    ui = window.createHardwareUI({ onCycleTool: cycleTool, onCyclePalette: cyclePalette,
      onToggleAspect: toggleAspectRatio, onSetPaused: setScenePaused });
    ui.bindEvents();
    syncActivePalette();
  `);

  hardware.pressDown(1);
  hardware.pressUp(1);
  const img = element('toast-mode-img');
  assert.equal(img.src, 'mode-voronoi.jpg');
  img.listeners.error();
  assert.match(img.src, /^data:image\/jpeg;base64,/);
});

test('tutorial Page 1 loops grip video until all 3 buttons are pressed, then requires a proper pinch on Page 2 before Page 3 and synth', () => {
  const { c, run, element, hardware } = environment();
  const timers = new Map();
  let nextId = 0;
  c.setTimeout = (fn) => { timers.set(++nextId, fn); return nextId; };
  c.clearTimeout = (id) => timers.delete(id);

  let videoPlayed = 0;
  let videoPaused = 0;
  const video = element('tutorial-grip-video');
  video.play = () => { videoPlayed++; return Promise.resolve(); };
  video.pause = () => { videoPaused++; };

  run(`
    tracker = {
      hand: { detected: false, isPinched: false },
      isReady: () => true,
      isCameraFailed: () => false,
      isCamPipShown: () => false,
      update: () => ({ active: false, source: 'none', x: 0.5, y: 0.5, depth: 0.55, speed: 0 }),
    };
    ui = window.createHardwareUI({
      onCycleTool: cycleTool,
      onCyclePalette: cyclePalette,
      onToggleAspect: toggleAspectRatio,
      onSetPaused: setScenePaused,
      onConfirmGripButton: (n) => confirmGripButton(n),
      onTutorialNext: () => setTutorialStage('pinch'),
      onTutorialBackFromPinch: () => setTutorialStage('grip'),
      onTutorialNextFromPinch: () => {
        if (tutorialState.pinchConfirmed || tutorialState.cameraFailed) setTutorialStage('buttons');
      },
      onTutorialBack: () => setTutorialStage('pinch'),
      onTutorialOpenSynth: () => setTutorialStage('synth'),
    });
    ui.bindEvents();
    syncActivePalette();
    startTutorial();
  `);

  assert.equal(run('ui.isHudHidden()'), true);
  assert.equal(run('tutorialState.stage'), 'grip');
  assert.equal(element('tutorial-overlay').hidden, false);
  assert.equal(element('tutorial-grip-panel').hidden, false);
  assert.equal(element('tutorial-pinch-panel').hidden, true);
  assert.equal(element('tutorial-buttons-bar').hidden, true);
  assert.equal(video.loop, true);
  assert.ok(videoPlayed >= 1);

  // Pressing buttons 1, 2, 3 on Page 1 confirms them without mutating synth state
  hardware.pressDown(2);
  hardware.pressUp(2);
  assert.equal(run('synthState.toolPaletteIndices.flow'), 0);
  assert.equal(element('grip-check-2').dataset.confirmed, 'true');
  assert.equal(run('tutorialState.stage'), 'grip');

  hardware.pressDown(3);
  assert.equal(run('synthState.isPaused'), false);
  hardware.pressUp(3);
  assert.equal(element('grip-check-3').dataset.confirmed, 'true');
  assert.equal(run('tutorialState.stage'), 'grip');

  hardware.pressDown(1);
  hardware.pressUp(1);
  assert.equal(run('synthState.activeTool'), 'flow');
  assert.equal(element('grip-check-1').dataset.confirmed, 'true');
  assert.match(element('grip-confirm-status').textContent, /All 3/i);

  // Fire auto-advance timer -> Page 2 (left-hand pinch confirmation)
  [...timers.values()].at(-1)();
  assert.equal(run('tutorialState.stage'), 'pinch');
  assert.equal(element('tutorial-grip-panel').hidden, true);
  assert.equal(element('tutorial-pinch-panel').hidden, false);
  assert.equal(element('tutorial-buttons-bar').hidden, true);
  assert.equal(element('btn-pinch-next').disabled, true);
  assert.equal(video.loop, false);
  assert.ok(videoPaused >= 1);

  // Clicking Next before a pinch is registered does not advance
  element('btn-pinch-next').listeners.click();
  assert.equal(run('tutorialState.stage'), 'pinch');

  // Brief 500ms pinch is not enough to register a 2-second pinch
  run('tracker.hand.detected = true; tracker.hand.isPinched = true; stepPinchTutorial(0.5);');
  assert.equal(run('tutorialState.pinchConfirmed'), false);
  assert.equal(element('btn-pinch-next').disabled, true);
  assert.equal(element('pinch-visual-frame').dataset.pinching, 'true');

  // Release resets progress
  run('tracker.hand.isPinched = false; stepPinchTutorial(0.5);');
  assert.equal(run('tutorialState.pinchHoldMs'), 0);

  // Steady pinch >= 2000ms registers a proper pinch and enables advancing
  run('tracker.hand.isPinched = true; stepPinchTutorial(1.0); stepPinchTutorial(1.05);');
  assert.equal(run('tutorialState.pinchConfirmed'), true);
  assert.equal(element('pinch-confirm-box').dataset.confirmed, 'true');
  assert.equal(element('btn-pinch-next').disabled, false);
  assert.match(element('pinch-confirm-status').textContent, /registered/i);

  // Fire auto-advance timer -> Page 3 (button guide)
  [...timers.values()].at(-1)();
  assert.equal(run('tutorialState.stage'), 'buttons');
  assert.equal(element('tutorial-pinch-panel').hidden, true);
  assert.equal(element('tutorial-buttons-bar').hidden, false);

  // Clicking Open Synth -> closes tutorial and opens the synth
  element('btn-tutorial-open').listeners.click();
  assert.equal(run('tutorialState.stage'), 'synth');
  assert.equal(element('tutorial-overlay').hidden, true);

  // Once synth is open, button 1 cycles modes normally
  hardware.pressDown(1);
  hardware.pressUp(1);
  assert.equal(run('synthState.activeTool'), 'voronoi');
});

test('post-export screen: button 1 exits to synth without cycling mode, button 2 resets to tutorial', () => {
  const { run, element, hardware } = environment();
  run(`
    ui = window.createHardwareUI({
      onCycleTool: cycleTool,
      onCyclePalette: cyclePalette,
      onToggleAspect: toggleAspectRatio,
      onSetPaused: setScenePaused,
      onPostExportExit: exitPostExportScreen,
      onPostExportReset: resetToTutorial,
    });
    ui.bindEvents();
    syncActivePalette();
    setTutorialStage('synth');
    ui.syncPostExport(postExportState);
    composition.waveEmitters.push({ x: 0.5, y: 0.5 });
  `);

  assert.equal(element('post-export-overlay').hidden, true);
  run("openPostExportScreen('Saved 4K PNG (3840×2160)')");
  assert.equal(run('postExportState.open'), true);
  assert.equal(element('post-export-overlay').hidden, false);

  // Button 1 exits post-export screen without cycling art mode
  hardware.pressDown(1);
  hardware.pressUp(1);
  assert.equal(run('postExportState.open'), false);
  assert.equal(element('post-export-overlay').hidden, true);
  assert.equal(run('synthState.activeTool'), 'flow');
  assert.equal(run('composition.waveEmitters.length'), 1);

  // Re-open post-export screen; Button 2 resets canvas and returns to tutorial Page 1
  run("openPostExportScreen('Saved 10s clip (.mp4)')");
  hardware.pressDown(2);
  hardware.pressUp(2);
  assert.equal(run('postExportState.open'), false);
  assert.equal(element('post-export-overlay').hidden, true);
  assert.equal(run('composition.waveEmitters.length'), 0);
  assert.equal(run('synthState.toolPaletteIndices.flow'), 0);
  assert.equal(run('tutorialState.stage'), 'grip');
  assert.equal(element('tutorial-overlay').hidden, false);
});
