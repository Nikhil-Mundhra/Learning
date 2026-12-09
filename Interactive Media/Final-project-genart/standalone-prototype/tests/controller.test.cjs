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
      dataset: {}, attributes: {}, textContent: '',
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute(k, v) { this.attributes[k] = v; },
      addEventListener() {},
    });
    return elements.get(id);
  };
  const c = vm.createContext({
    console: { info() {}, warn() {} },
    performance: { now: () => 0 }, // Guard against falsey timestamps on first input.
    setTimeout, clearTimeout, TextDecoder, navigator: {},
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

test('Uno connection asserts DTR/RTS, matching the working serial monitor', async () => {
  const e = serialFixture();
  await e.serial.connect();
  assert.deepEqual(e.signals, [{dataTerminalReady:true, requestToSend:true}]);
  await e.serial.disconnect();
});

test('native byte streams use a BYOB reader and keep processing later input', async () => {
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

test('failed control-line initialization closes the port instead of keeping it busy', async () => {
  const e = serialFixture();
  e.port.setSignals = async () => { throw new Error('control-line failure'); };
  await e.serial.connect();
  assert.equal(e.closed(), 1);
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
