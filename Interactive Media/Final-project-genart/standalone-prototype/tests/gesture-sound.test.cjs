const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Param {
  constructor(value = 0) { this.value = value; this.events = []; }
  write(kind, value, time) {
    assert.ok(Number.isFinite(value) && Number.isFinite(time), `${kind}: non-finite audio automation`);
    this.value = value; this.events.push([kind, value, time]);
  }
  setValueAtTime(v, t) { this.write('set', v, t); }
  linearRampToValueAtTime(v, t) { this.write('linear', v, t); }
  exponentialRampToValueAtTime(v, t) { assert.ok(v > 0); this.write('exponential', v, t); }
  setTargetAtTime(v, t) { this.write('target', v, t); }
  cancelAndHoldAtTime(t) { this.events.push(['hold', this.value, t]); }
}
class AudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.nodes = []; this.destination = this.node('destination'); }
  node(type) {
    const n = {kind:type, connections:[], connect(other) { this.connections.push(other); },
      disconnect() { this.connections=[]; }, start() { this.started=true; }, stop() { this.stopped=true; }};
    for (const k of ['gain','frequency','detune','pan','Q','delayTime','threshold','knee','ratio','attack','release']) n[k]=new Param();
    this.nodes.push(n); return n;
  }
  createGain() { return this.node('gain'); }
  createBiquadFilter() { return this.node('filter'); }
  createOscillator() { return this.node('oscillator'); }
  createStereoPanner() { return this.node('panner'); }
  createConvolver() { return this.node('reverb'); }
  createDelay() { return this.node('delay'); }
  createDynamicsCompressor() { return this.node('compressor'); }
  createBufferSource() { return this.node('noise'); }
  createBuffer(channels, length) { const c=Array.from({length:channels},()=>new Float32Array(length)); return {getChannelData:(i)=>c[i]}; }
  async resume() { this.state='running'; }
}
const palette = {chordHz:[146.83,220,293.66,369.99]};
function make() {
  const c=vm.createContext({window:{}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../gesture-sound.js'),'utf8'),c);
  const context=new AudioContext(), errors=[];
  const sound=c.window.createGestureSound({contextFactory:()=>context,onError:(e)=>errors.push(e)});
  return {sound,context,errors};
}
function frames(sound, context, count, input={}) {
  for (let i=0;i<count;i++) { context.currentTime+=1/30; sound.modulate({dt:1/30,x:.5,y:.5,depth:.5,speed:0,active:true,...input}); }
}

test('initialization is lazy and switching all three modes does not leak audio sources', async () => {
  const {sound,context,errors}=make();
  assert.equal(sound.initialized,false); assert.equal(context.nodes.length,1);
  await sound.toggle(palette,'flow');
  const sources=sound.getDiagnostics().sourceCount;
  for (const mode of ['voronoi','waves','flow','voronoi']) { sound.setMode(mode,palette); frames(sound,context,90); }
  assert.equal(sound.getDiagnostics().sourceCount,sources);
  assert.ok(sound.getDiagnostics().noteCount>0);
  assert.deepEqual(errors,[]);
});

test('every source reaches the destination only through the final mute/pause gain', async () => {
  const {sound,context}=make(); await sound.toggle(palette);
  const gate=sound.getOutput();
  const reaches=(node,target,blocked,seen=new Set())=> {
    if (node===blocked || seen.has(node)) return false;
    if (node===target) return true;
    seen.add(node); return node.connections.some((next)=>reaches(next,target,blocked,seen));
  };
  for (const source of context.nodes.filter((n)=>n.started)) {
    assert.ok(reaches(source,context.destination,null));
    assert.equal(reaches(source,context.destination,gate),false,'an audio source bypasses mute');
  }
  assert.ok(context.nodes.some((n)=>n.kind==='reverb'));
  assert.equal(context.nodes.filter((n)=>n.kind==='delay').length,2);
});

test('hold-to-pause mutes all tails, freezes the music clock, and prevents cues or note bursts', async () => {
  const {sound,context}=make(); await sound.toggle(palette,'voronoi');frames(sound,context,90);
  sound.setPaused(true);
  const before=sound.getDiagnostics();frames(sound,context,300);
  sound.tick(440);sound.exportChime(palette);
  assert.equal(sound.getDiagnostics().masterTarget,0);
  assert.equal(sound.getDiagnostics().clock,before.clock);
  assert.equal(sound.getDiagnostics().noteCount,before.noteCount);
  sound.setPaused(false);frames(sound,context,1);
  assert.equal(sound.getDiagnostics().masterTarget,0.72);
  assert.ok(sound.getDiagnostics().noteCount<=before.noteCount+1);
  assert.ok(sound.getOutput().gain.events.some(([kind,value])=>kind==='linear'&&value===0));
});

test('enabling sound while pause is held stays silent; release respects Sound Off', async () => {
  const {sound}=make();sound.setPaused(true);await sound.toggle(palette,'waves');
  assert.equal(sound.enabled,true);assert.equal(sound.getDiagnostics().masterTarget,0);
  await sound.toggle(palette);sound.setPaused(false);
  assert.equal(sound.enabled,false);assert.equal(sound.getDiagnostics().masterTarget,0);
});

test('gestures change stereo, brightness and energy with bounded smoothed automation', async () => {
  const {sound,context}=make();await sound.toggle(palette,'flow');
  frames(sound,context,90,{x:0,depth:0,speed:0});
  const before=sound.getDiagnostics();
  frames(sound,context,90,{x:1,y:0,depth:1,speed:1});
  const after=sound.getDiagnostics();
  assert.ok(before.gesture.x<.01 && after.gesture.x>.99);
  assert.ok(after.gesture.depth>.99 && after.gesture.speed>.99);
  const pans=context.nodes.filter((n)=>n.kind==='panner').flatMap((n)=>n.pan.events);
  assert.ok(pans.some(([,v])=>v<-.3)&&pans.some(([,v])=>v>.3));
  assert.ok(pans.every(([,v])=>v>=-1&&v<=1));
});

test('failed autoplay unlock returns to Sound Off and has no audible target', async () => {
  const {sound,context,errors}=make();context.resume=async()=>{throw new Error('blocked')};
  assert.equal(await sound.toggle(palette),false);
  assert.equal(sound.getDiagnostics().masterTarget,0);assert.equal(sound.enabled,false);
  assert.equal(errors.length,1);
});

test('late audio unlock cannot override a newer mute or a held pause', async () => {
  const {sound,context}=make();let release;context.resume=()=>new Promise((r)=>{release=r});
  const pending=sound.toggle(palette);sound.setPaused(true);await sound.toggle(palette);release();await pending;
  assert.equal(sound.enabled,false);assert.equal(sound.getDiagnostics().masterTarget,0);
});

test('hidden-page audio is muted, resumes only when enabled, and dispose stops every source', async () => {
  const {sound,context}=make();await sound.toggle(palette);sound.setHidden(true);
  assert.equal(sound.getDiagnostics().masterTarget,0);
  sound.setHidden(false);assert.equal(sound.getDiagnostics().masterTarget,.72);
  const started=context.nodes.filter((n)=>n.started);sound.dispose();
  assert.ok(started.every((n)=>n.stopped));assert.equal(sound.enabled,false);
});
