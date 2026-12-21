/*!
 * WebWidgetsX 1.1 — classic FL Studio style UI widgets. One file, no dependencies.
 * =======================================================================
 * MANUAL
 * -----------------------------------------------------------------------
 * NEW IN 1.1: classic slate skin. Same API as 1.0, plus:
 *   channelRack on('select', index)     mixer on('select', index)
 *   fxRack {slots:['Flanger',null,..]} → [{name,on,mix}]; on('select', index)
 *   transport.time(seconds)             browser items may set {color:'#e8a0a0'}
 *
 * LOAD
 *   <script src="WebWidgetsX-1.1.js"></script>          // global: WebWidgetsX
 *   import './WebWidgetsX-1.1.js'; const W = window.WebWidgetsX;   // bundlers / ES modules
 *   const W = require('./WebWidgetsX-1.1.js');          // CommonJS (needs a DOM to create widgets)
 *
 * CREATE   W.<widget>(target, options)  — target: CSS selector or element
 *   const k = W.knob('#box', { label:'Volume', min:0, max:100, value:80,
 *                              onInput: v => audio.volume = v/100 });
 *
 * EVERY WIDGET RETURNS
 *   w.el            root DOM element
 *   w.value         read / write (writing does NOT fire events)
 *   w.set(v,true)   write and fire events
 *   w.on('input', fn)   fires continuously while the user changes it
 *   w.on('change', fn)  fires when the change is finished
 *   w.off(name, fn), w.destroy()
 *   Options onInput / onChange are shortcuts for on().
 *
 * CONNECTING TO YOUR APP
 *   UI -> app:  w.on('input', v => myApp.setCutoff(v));
 *   app -> UI:  myApp.onCutoff(v => w.value = v);
 *
 * DRAG CONTROLS: drag up/down, Shift = fine, wheel, arrow keys,
 *   double-click = reset to default.
 *
 * WIDGETS (options → value)
 *  knob        {label,min,max,step,value,size,bipolar,format(v)} → number
 *  slider      {label,min,max,step,value,vertical,length,format} → number
 *  fader       slider, vertical by default → number
 *  wheel       pitch/mod wheel {spring:true returns to default on release} → number
 *  numberBox   LCD drag value {label,min,max,step,value,unit}  (tempo etc.) → number
 *  button      {label}  events: change on click; value = click count
 *  toggle      {label,value} → boolean
 *  led         {label,value,color} channel mute light → boolean
 *  checkbox    {label,value} → boolean
 *  radio       {options:['A','B'],value} → string     (also: tabs, toolbar, snap selector)
 *  select      {options,value} → string
 *  textInput   {placeholder,value} → string
 *  xyPad       {size,value:{x,y}} → {x,y} in 0..1
 *  meter       {stereo,height}  set w.value = level 0..1 or [L,R] → peak meter
 *  progress    {label,value} → 0..1        (CPU / memory / export bar)
 *  stepSequencer {steps,value:[bool]} → bool[]; w.highlight(i) shows playhead
 *  channelRack {channels:['Kick',..],steps} → [{name,on,pan,vol,steps}]; w.highlight(i)
 *  keyboard    {from:48,octaves:2}  on('noteon'|'noteoff', midi); value = held notes
 *              w.press(midi), w.release(midi)
 *  pads        drum pads {names:[..],cols} on('noteon'|'noteoff', index)
 *  pianoRoll   {low:48,rows:24,beats:16,snap:.25,value:[{note,start,length}]}
 *              drag empty = draw, drag note = move, drag right edge = resize,
 *              right-click / double-click = delete. w.playhead = beat
 *  playlist    {tracks:6,bars:16,pattern:'Pattern 1',value:[{track,start,length,name}]}
 *              same gestures as pianoRoll. Set w.pattern for new clips. w.playhead = bar
 *  envelope    ADSR {value:{a,d,s,r}} each 0..1
 *  automation  {value:[{x,y}]} click = add point, drag = move, right-click = delete
 *              w.at(x) returns the interpolated y
 *  eq          parametric EQ {value:[{freq,gain,q}]} drag points, wheel = Q.
 *              W.eqNodes(audioCtx, value) builds matching BiquadFilters
 *  graph       velocity/bar editor {bars,value:[0..1]} → number[]
 *  scope       oscilloscope; spectrum: analyzer. w.connect(analyserNode), w.stop()
 *  waveform    w.load(audioBuffer or Float32Array); click to seek → 0..1
 *  mixer       {tracks:['Master','Kick']} → [{name,vol,pan,mute}]; w.levels([0..1,..])
 *  fxRack      effect slots (see NEW IN 1.1)
 *  transport   {bpm} → {playing,recording,mode:'pat'|'song',bpm}
 *              on('play'), on('stop'), on('record', bool)
 *  browser     tree {items:[{name,children:[..]}]} on('select', item)
 *  window      plugin window {title,x,y,width} put widgets in w.body; on('close')
 *  menu        context menu {items:[{label,action}]} right-click target to open
 *  hint        hint bar; shows the data-hint="..." text of whatever is hovered
 *
 * THEME: override CSS variables, e.g. :root{--wwx-accent:#ff9a3c}
 * AUDIO: the library draws controls and reports values. It makes no sound
 *        by itself; you connect it to Web Audio or your own engine.
 */
(function (root) {
'use strict';

const CSS = `
.wwx{--a:var(--wwx-accent,#8be04e);--bg:var(--wwx-bg,#4a545c);--s:var(--wwx-surface,#5f6a72);--l:var(--wwx-line,#2a3035);--t:var(--wwx-text,#e3e9ec);
 font:12px system-ui,sans-serif;color:var(--t);display:inline-flex;flex-direction:column;align-items:center;gap:4px;user-select:none;-webkit-user-select:none;box-sizing:border-box;max-width:100%}
.wwx *{box-sizing:border-box}
.wwx :focus-visible,.wwx:focus-visible{outline:2px solid var(--a);outline-offset:2px}
.wwx button,.wwx select,.wwx input[type=text]{font:inherit;color:var(--t);background:var(--s);border:1px solid var(--l);border-radius:5px;padding:5px 10px;cursor:pointer}
.wwx button.on{background:var(--a);color:#111}
.wwx canvas{background:var(--bg);border:1px solid var(--l);border-radius:6px;touch-action:none;max-width:100%;display:block}
.wwx-drag{touch-action:none;cursor:ns-resize;position:relative}
.wwx-knob{border-radius:50%;background:linear-gradient(160deg,#2d2d33,#202025);border:2px solid var(--l);box-shadow:0 6px 12px #0008}
.wwx-knob:before{content:"";position:absolute;inset:11%;border:2px solid var(--l);border-radius:50%}
.wwx-ptr{position:absolute;inset:0}
.wwx-ptr:after{content:"";position:absolute;left:calc(50% - 2.5px);top:14%;width:5px;height:27%;border-radius:3px;background:var(--a);box-shadow:0 0 6px var(--a)}
.wwx-track{background:#111114;border:1px solid var(--l);border-radius:5px}
.wwx-cap{position:absolute;background:linear-gradient(#55555f,#2c2c33);border:1px solid #666;border-radius:3px}
.wwx-cap:after{content:"";position:absolute;background:var(--a)}
.wwx-v .wwx-cap{left:-6px;right:-6px;height:14px}.wwx-v .wwx-cap:after{left:3px;right:3px;top:5px;height:2px}
.wwx-h .wwx-cap{top:-6px;bottom:-6px;width:14px}.wwx-h .wwx-cap:after{top:3px;bottom:3px;left:5px;width:2px}
.wwx-wheel{width:28px;height:100px;overflow:hidden;border-radius:6px;border:1px solid var(--l);background:repeating-linear-gradient(#333 0 6px,#18181b 6px 9px)}
.wwx-wheel i{position:absolute;left:0;right:0;height:5px;background:var(--a)}
.wwx-lcd{background:#0e130c;color:var(--a);font:bold 18px ui-monospace,monospace;padding:4px 10px;border:1px solid var(--l);border-radius:5px;min-width:74px;text-align:center}
.wwx-led{width:14px;height:14px;border-radius:50%;border:1px solid #000;background:#3a3a40;cursor:pointer;padding:0}
.wwx .wwx-led{padding:0;border-radius:50%}.wwx .wwx-led.on{box-shadow:0 0 8px var(--c);background:var(--c)}
.wwx-row{display:flex;flex-direction:row;align-items:center;gap:6px}
.wwx .wwx-step{width:18px;height:28px;padding:0;background:#3a3a42}
.wwx .wwx-step.alt{background:#4a353a}.wwx .wwx-step.on{background:var(--a)}.wwx .wwx-step.now{outline:2px solid #fff}
.wwx-scroll{overflow-x:auto;max-width:100%;padding:8px;background:var(--bg);border-radius:6px}
.wwx-keys{display:flex;position:relative;height:100px;touch-action:none}
.wwx-key{width:24px;background:#e8e8ec;border:1px solid #222;border-radius:0 0 4px 4px}
.wwx-key.black{width:16px;height:60px;margin:0 -8px;background:#18181b;z-index:1}
.wwx-key.on{background:var(--a)}
.wwx-grid{display:grid;gap:6px}
.wwx .wwx-pad{width:58px;height:58px;touch-action:none;padding:2px;overflow:hidden}
.wwx-mixer{flex-direction:row;align-items:stretch}
.wwx-strip{display:flex;flex-direction:column;align-items:center;gap:8px;background:var(--s);padding:8px;border-radius:5px;min-width:56px}
.wwx-tree{align-items:flex-start;background:var(--bg);padding:8px;border-radius:6px;min-width:160px}
.wwx-tree details>*:not(summary){margin-left:14px}.wwx-tree summary,.wwx-tree div{cursor:pointer;padding:2px}
.wwx-win{position:fixed;z-index:1000;background:var(--bg);border:1px solid var(--l);border-radius:8px;box-shadow:0 12px 40px #000a;gap:0;align-items:stretch}
.wwx-title{display:flex;justify-content:space-between;align-items:center;padding:4px 6px 4px 10px;background:var(--s);cursor:move;touch-action:none;border-radius:8px 8px 0 0}
.wwx-body{padding:12px;display:flex;flex-wrap:wrap;gap:14px}
.wwx-menu{position:fixed;z-index:1100;background:var(--s);border:1px solid var(--l);border-radius:6px;padding:4px;align-items:stretch}
.wwx-hint{background:var(--s);padding:5px 10px;border-radius:4px;min-height:26px;min-width:220px;align-items:flex-start}

.wwx{font:11px Tahoma,Verdana,sans-serif;--hi:#8a959d;--lo:#22282c;--teal:#1f7880}
.wwx button,.wwx select,.wwx input[type=text]{background:linear-gradient(#76828a,#56616a);border:1px solid var(--lo);border-radius:2px;box-shadow:inset 1px 1px 0 #ffffff40,inset -1px -1px 0 #0004;padding:3px 8px}
.wwx input[type=text],.wwx select{background:#333c42;box-shadow:inset 1px 1px 3px #0008}
.wwx button.on{background:linear-gradient(#ffc078,#e8842a);color:#1b1f22}
.wwx canvas{border-radius:1px;background:#59646d}
.wwx-knob{border:1px solid #1d2226;background:radial-gradient(circle at 35% 30%,#c3ccd2,#77828a 55%,#4a535a);box-shadow:0 0 0 2px #3c454c,1px 3px 4px #0008}
.wwx-knob:before{inset:18%;border:1px solid #ffffff30}
.wwx-ptr:after{left:calc(50% - 1px);top:6%;width:2px;height:34%;background:#f4f8fa;box-shadow:0 0 1px #000}
.wwx-track{background:#2b3237;border-radius:1px;box-shadow:inset 1px 1px 2px #000a}
.wwx-cap{background:linear-gradient(#c5ced4,#7b868e 45%,#59636b);border:1px solid #1d2226;border-radius:2px}
.wwx-cap:after{background:#c8454a}
.wwx-wheel{border-radius:2px;background:repeating-linear-gradient(#7b868e 0 5px,#2b3237 5px 8px)}
.wwx-wheel i{background:#ff9a3c}
.wwx-lcd{background:#35443f;color:#d5f5e8;border-radius:2px;box-shadow:inset 1px 1px 4px #000b;text-shadow:0 0 4px #9fe8d0;letter-spacing:2px}
.wwx .wwx-led{width:9px;height:9px;background:#34423a;box-shadow:0 0 0 2px #3a434a;border-radius:50%;padding:0}
.wwx .wwx-led.on{background:var(--c);box-shadow:0 0 0 2px #3a434a,0 0 5px var(--c)}
.wwx-scroll{border-radius:2px;background:var(--s);border:1px solid var(--lo);box-shadow:inset 1px 1px 0 var(--hi);padding:6px}
.wwx .wwx-step{width:12px;height:22px;background:linear-gradient(#aab3b9,#7f8a92);border-radius:2px}
.wwx .wwx-step.alt{background:linear-gradient(#c0a2a4,#94777b)}
.wwx .wwx-step.on{background:linear-gradient(#fff,#dcd6dc);box-shadow:0 0 4px #fff}
.wwx .wwx-step.now{outline:2px solid #ff9a3c}
.wwx-row{gap:4px}
.wwx .wwx-name{width:72px;overflow:hidden;white-space:nowrap;padding:3px 4px;background:linear-gradient(#2c949c,#17666e)}
.wwx .wwx-name.on{background:linear-gradient(#56c0c6,#238a93);color:#fff}
.wwx .wwx-sel{width:5px;height:18px;padding:0;background:#34423a}
.wwx .wwx-sel.on{background:#8be04e}
.wwx .wwx-pad{border-radius:3px}
.wwx-key.black{background:linear-gradient(#111,#3a4147)}
.wwx-mixer{gap:1px}
.wwx-strip{min-width:32px;gap:6px;padding:4px 2px;border-radius:0;border:1px solid var(--lo);box-shadow:inset 1px 1px 0 #ffffff30;cursor:pointer}
.wwx-strip.sel{background:#8d989f}
.wwx-strip>b{font-size:10px;background:#35443f;color:#d5f5e8;width:100%;text-align:center}
.wwx-strip>span{writing-mode:vertical-rl;transform:rotate(180deg);height:58px;overflow:hidden;white-space:nowrap}
.wwx-fx{align-items:stretch;background:var(--s);border:1px solid var(--lo);padding:4px;gap:2px;min-width:230px}
.wwx-fx .wwx-name{flex:1;text-align:left;width:auto;background:#414b52}
.wwx-fx .wwx-name.on{background:#2b3438}
.wwx-tree{background:#262b2f;border-radius:0;border:1px solid #111;font-size:12px;gap:0}
.wwx-tree summary{font-weight:bold}
.wwx-win{border-radius:3px;background:var(--bg);box-shadow:inset 1px 1px 0 var(--hi),3px 6px 18px #000a}
.wwx-title{background:linear-gradient(#78848d,#535e66);border-bottom:1px solid var(--lo);border-radius:3px 3px 0 0;font-weight:bold;padding:2px 3px 2px 8px}
.wwx .wwx-title button{padding:0 5px}
.wwx-menu{border-radius:1px}
.wwx-menu button{text-align:left}
.wwx-hint{background:#35404a;border:1px solid var(--lo);border-radius:1px}

/* Enhanced dimensional FL Studio-inspired hardware skin */
.wwx{
  --wwx-bg:#343b42;--wwx-surface:#59636c;--wwx-line:#171c20;--wwx-text:#e8edf0;
  filter:drop-shadow(0 2px 2px #0005);
  gap:5px;text-shadow:0 1px 1px #0007
}
.wwx button,.wwx select,.wwx input[type=text]{
  position:relative;background:linear-gradient(180deg,#89949c 0%,#69757e 22%,#4c5861 75%,#3b454d 100%);
  border:1px solid #20262b;border-radius:3px;
  box-shadow:inset 0 1px 0 #ffffff65,inset 0 -2px 0 #0005,0 1px 2px #0008;
  text-shadow:0 1px 1px #0009;transition:filter .08s,transform .08s
}
.wwx button:hover,.wwx select:hover{filter:brightness(1.12)}
.wwx button:active{transform:translateY(1px);box-shadow:inset 0 2px 4px #0008}
.wwx button.on{background:linear-gradient(#ffc46f,#f19a3a 48%,#b96520);color:#171b1e;box-shadow:inset 0 1px 0 #fff8,inset 0 -2px 0 #7b3b13,0 1px 2px #0008}
.wwx canvas{
 background:linear-gradient(145deg,#222a30,#414b53);border:1px solid #161b1f;
 box-shadow:inset 0 2px 7px #000b,0 1px 0 #ffffff20,0 2px 3px #0007
}
.wwx-knob{
 position:relative;border:2px solid #222a30;
 background:radial-gradient(circle at 30% 23%,#dce2e6 0%,#aeb8bf 13%,#78858e 40%,#4e5961 69%,#30383e 100%);
 box-shadow:inset 0 2px 3px #fff8,inset 0 -5px 8px #0008,0 0 0 3px #343d44,0 3px 6px #000b;
}
.wwx-knob:before{
 inset:15%;border:2px solid #384149;
 background:radial-gradient(circle at 30% 25%,#606b74,#30383f 70%);
 box-shadow:inset 0 2px 4px #000b,0 1px 0 #ffffff35
}
.wwx-ptr:after{top:7%;height:28%;width:3px;left:calc(50% - 1.5px);background:linear-gradient(90deg,#d7e0e5,#fff,#aab4bb);box-shadow:0 0 2px #000,0 0 4px #ffffff55}
.wwx-track{background:linear-gradient(180deg,#15191c,#303940);border:1px solid #171c20;box-shadow:inset 0 2px 5px #000c,0 1px 0 #ffffff20}
.wwx-cap{background:linear-gradient(180deg,#dbe1e5 0%,#a5b0b8 18%,#69757e 48%,#4b565e 85%,#30383e 100%);border:1px solid #20262b;box-shadow:inset 0 1px 0 #fff8,inset 0 -2px 0 #0006,0 2px 3px #0009}
.wwx-cap:after{background:linear-gradient(90deg,#a63237,#e66a6f,#a63237);box-shadow:0 1px 1px #0008}
.wwx-wheel{border:2px solid #20262b;background:repeating-linear-gradient(#68747d 0 5px,#242c32 5px 8px);box-shadow:inset 0 2px 5px #000b,0 1px 2px #0008}
.wwx-lcd{background:linear-gradient(145deg,#18251f,#3d5548);border:2px solid #20272a;box-shadow:inset 0 3px 7px #000b,0 1px 0 #ffffff25;color:#b8f5d8;text-shadow:0 0 7px #7cebb8}
.wwx .wwx-led{border:1px solid #1b2226;background:radial-gradient(circle at 30% 25%,#58635e,#202722);box-shadow:0 0 0 2px #414b53,inset 0 1px 2px #0008}
.wwx .wwx-led.on{background:radial-gradient(circle at 30% 25%,#d7ff9a,#8be04e 50%,#39851c);box-shadow:0 0 0 2px #414b53,0 0 7px var(--c),inset 0 1px 0 #fff8}
.wwx .wwx-step{background:linear-gradient(#aeb9c1,#7b8790 45%,#4f5b64);border:1px solid #343d44;box-shadow:inset 0 1px 0 #ffffff50,inset 0 -2px 0 #0004,0 1px 1px #0007}
.wwx .wwx-step.alt{background:linear-gradient(#bda9ad,#8b747b 45%,#51434a)}
.wwx .wwx-step.on{background:linear-gradient(#fff8d8,#f4c66b 45%,#b8792b);border-color:#6e4a20;box-shadow:inset 0 1px 0 #fff,0 0 5px #ffc66a}
.wwx .wwx-step.now{outline:2px solid #ff9a3c;outline-offset:1px}
.wwx-scroll{background:linear-gradient(145deg,#3a434a,#59636b);border:1px solid #22292e;box-shadow:inset 0 2px 5px #0008,inset 0 1px 0 #ffffff25}
.wwx .wwx-name{background:linear-gradient(#318f98,#1a5d65);border:1px solid #1c3439;box-shadow:inset 0 1px 0 #ffffff35,inset 0 -2px 0 #0005}
.wwx .wwx-name.on{background:linear-gradient(#60d1d6,#258e98);box-shadow:inset 0 1px 0 #fff8,0 0 5px #45c7d0}
.wwx-strip{background:linear-gradient(180deg,#69757e,#4b565e 60%,#333c43);box-shadow:inset 0 1px 0 #ffffff35,inset 0 -3px 0 #0005,0 1px 2px #0007}
.wwx-strip.sel{background:linear-gradient(#aeb8bf,#7d8991 60%,#535e66);box-shadow:inset 0 1px 0 #fff8,0 0 4px #ff9a3c}
.wwx-strip>b{background:linear-gradient(#40544d,#26332e);border:1px solid #202a26;box-shadow:inset 0 2px 3px #0008;color:#bff4da}
.wwx-fx{background:linear-gradient(145deg,#6a7680,#46515a);box-shadow:inset 0 1px 0 #ffffff35,inset 0 -2px 0 #0005,0 2px 4px #0008}
.wwx-fx .wwx-name{background:linear-gradient(#4d5962,#303940);box-shadow:inset 0 1px 0 #ffffff25,inset 0 -2px 0 #0005}
.wwx-fx .wwx-name.on{background:linear-gradient(#323b42,#20272c);border-color:#11171b}
.wwx-tree{background:linear-gradient(145deg,#30383e,#20262b);box-shadow:inset 0 2px 5px #0009}
.wwx-win{background:linear-gradient(145deg,#5d6871,#3d474f);border:1px solid #1b2125;box-shadow:inset 0 1px 0 #ffffff35,0 12px 30px #000c}
.wwx-title{background:linear-gradient(180deg,#929da5,#69757e 48%,#4b565e);box-shadow:inset 0 1px 0 #fff6;border-bottom:1px solid #20262b}
.wwx-hint{background:linear-gradient(#4e5b65,#303940);box-shadow:inset 0 1px 0 #ffffff25,0 2px 3px #0008}
`;

let styled = false;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const copy = v => (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
function h(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
function btn(parent, text, cls, fn) {
  const b = h('button', cls, parent, text); b.type = 'button';
  if (fn) b.onclick = fn;
  return b;
}

/* Common widget object: value, events, mounting, cleanup */
function base(target, o, initial, render) {
  if (!styled) { h('style', '', document.head, CSS); styled = true; }
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host) throw new Error('WebWidgetsX: target not found: ' + target);
  const el = h('div', 'wwx', host), events = {}, clean = [];
  let val = copy(initial);
  const w = {
    el, clean,
    render: render || (() => {}),
    on(n, f) { (events[n] = events[n] || []).push(f); return w; },
    off(n, f) { events[n] = (events[n] || []).filter(x => x !== f); return w; },
    emit(n, d) { (events[n] || []).forEach(f => f(d, w)); },
    get value() { return val; },
    set value(v) { w.set(v); },
    set(v, fire) { val = w.fix ? w.fix(v) : v; w.render(val); if (fire) { w.emit('input', val); w.emit('change', val); } return w; },
    live(v) { val = w.fix ? w.fix(v) : v; w.render(val); w.emit('input', val); },
    done() { w.emit('change', val); },
    destroy() { clean.forEach(f => f()); el.remove(); }
  };
  if (o.onInput) w.on('input', o.onInput);
  if (o.onChange) w.on('change', o.onChange);
  if (o.hint || o.label) el.dataset.hint = o.hint || o.label;
  return w;
}

/* Pointer drag with capture (mouse, touch, pen) */
function drag(el, start, move, end) {
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    e.preventDefault();
    const ctx = start(e);
    if (ctx === false) return;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    const mv = ev => move && move(ev, ctx);
    const up = ev => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      end && end(ev, ctx);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}
const rel = (el, e) => {
  const r = el.getBoundingClientRect();
  return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
};

/* Shared numeric behaviour for knob, slider, wheel, number box */
function numeric(target, o, build) {
  const min = o.min ?? 0, max = o.max ?? 100, step = o.step ?? (max - min <= 2 ? 0.01 : 1);
  const def = o.value ?? (o.bipolar ? (min + max) / 2 : min);
  const fix = v => clamp(+(min + Math.round((v - min) / step) * step).toFixed(6), min, max);
  const w = base(target, o, fix(def));
  w.fix = fix;
  const fmt = o.format || (v => v + (o.unit ? ' ' + o.unit : ''));
  const { ctl, draw, out, horizontal } = build(w);
  if (o.label) h('span', '', w.el, o.label);
  ctl.classList.add('wwx-drag');
  ctl.tabIndex = 0;
  ctl.setAttribute('role', 'slider');
  ctl.setAttribute('aria-label', o.label || 'value');
  ctl.setAttribute('aria-valuemin', min);
  ctl.setAttribute('aria-valuemax', max);
  w.render = v => {
    draw((v - min) / (max - min || 1));
    ctl.setAttribute('aria-valuenow', v);
    ctl.title = fmt(v);
    if (out) out.textContent = fmt(v);
  };
  const commit = v => { w.live(v); w.done(); };
  drag(ctl, e => ({ x: e.clientX, y: e.clientY, raw: w.value }),
    (e, c) => {
      const d = horizontal ? e.clientX - c.x : c.y - e.clientY;
      c.raw = clamp(c.raw + d / (e.shiftKey ? 1500 : 150) * (max - min), min, max);
      c.x = e.clientX; c.y = e.clientY;
      w.live(c.raw);
    },
    () => { if (o.spring) w.live(def); w.done(); });
  ctl.addEventListener('wheel', e => { e.preventDefault(); commit(w.value - Math.sign(e.deltaY) * Math.max(step, (max - min) / 100)); }, { passive: false });
  ctl.addEventListener('dblclick', () => commit(def));
  ctl.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); commit(w.value + d * step); }
  });
  w.render(w.value);
  return w;
}

const knob = (t, o = {}) => numeric(t, o, w => {
  const ctl = h('div', 'wwx-knob', w.el), p = h('div', 'wwx-ptr', ctl);
  ctl.style.width = ctl.style.height = (o.size || 64) + 'px';
  return { ctl, draw: n => p.style.transform = `rotate(${n * 270 - 135}deg)` };
});

const slider = (t, o = {}) => numeric(t, o, w => {
  const v = !!o.vertical, len = o.length || 130;
  const ctl = h('div', 'wwx-track ' + (v ? 'wwx-v' : 'wwx-h'), w.el), cap = h('div', 'wwx-cap', ctl);
  ctl.style.cssText = v ? `width:10px;height:${len}px` : `width:${len}px;height:10px`;
  return { ctl, horizontal: !v, draw: n => v
    ? cap.style.top = `calc(${(1 - n) * 100}% - ${(1 - n) * 14}px)`
    : cap.style.left = `calc(${n * 100}% - ${n * 14}px)` };
});
const fader = (t, o = {}) => slider(t, { vertical: true, ...o });

const wheel = (t, o = {}) => numeric(t, o, w => {
  const ctl = h('div', 'wwx-wheel', w.el), mark = h('i', '', ctl);
  return { ctl, draw: n => mark.style.top = (1 - n) * 93 + '%' };
});

const numberBox = (t, o = {}) => numeric(t, o, w => {
  const ctl = h('div', 'wwx-lcd', w.el);
  return { ctl, out: ctl, draw() {} };
});

function button(t, o = {}) {
  const w = base(t, o, 0);
  btn(w.el, o.label || 'Button', '', () => { w.live(w.value + 1); w.done(); });
  return w;
}

function bool(t, o, make) {
  const w = base(t, o, !!o.value);
  w.fix = v => !!v;
  const b = make(w);
  b.addEventListener('click', () => { w.live(!w.value); w.done(); });
  w.render = v => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); if (b.type === 'checkbox') b.checked = v; };
  w.render(w.value);
  return w;
}
const toggle = (t, o = {}) => bool(t, o, w => btn(w.el, o.label || 'On'));
const led = (t, o = {}) => bool(t, { value: true, ...o }, w => {
  const b = btn(w.el, '', 'wwx-led');
  b.style.setProperty('--c', o.color || 'var(--a)');
  b.setAttribute('aria-label', o.label || 'light');
  if (o.label) h('span', '', w.el, o.label);
  return b;
});
const checkbox = (t, o = {}) => bool(t, o, w => {
  const l = h('label', 'wwx-row', w.el), i = h('input', '', l);
  i.type = 'checkbox'; h('span', '', l, o.label || '');
  return i;
});

function radio(t, o = {}) {
  const opts = o.options || [], w = base(t, o, o.value ?? opts[0]);
  const row = h('div', 'wwx-row', w.el);
  const bs = opts.map(v => btn(row, v, '', () => { w.live(v); w.done(); }));
  w.render = v => bs.forEach((b, i) => b.classList.toggle('on', opts[i] === v));
  w.render(w.value);
  return w;
}

function select(t, o = {}) {
  const opts = o.options || [], w = base(t, o, o.value ?? opts[0]);
  const s = h('select', '', w.el);
  opts.forEach(v => h('option', '', s, v));
  s.onchange = () => { w.live(s.value); w.done(); };
  w.render = v => s.value = v;
  w.render(w.value);
  return w;
}

function textInput(t, o = {}) {
  const w = base(t, o, o.value || '');
  const i = h('input', '', w.el);
  i.type = 'text'; i.placeholder = o.placeholder || '';
  i.oninput = () => w.live(i.value);
  i.onchange = () => w.done();
  w.render = v => { if (i.value !== v) i.value = v; };
  w.render(w.value);
  return w;
}

/* Canvas helper: crisp drawing in logical pixels */
function canvas(w, cw, ch) {
  const c = h('canvas', '', w.el), d = root.devicePixelRatio || 1;
  c.width = cw * d; c.height = ch * d;
  c.style.width = cw + 'px'; c.style.aspectRatio = cw + '/' + ch;
  const g = c.getContext('2d'); g.scale(d, d);
  const css = (n, f) => getComputedStyle(w.el).getPropertyValue(n).trim() || f;
  return {
    c, g, W: cw, H: ch,
    accent: () => css('--a', '#8be04e'),
    clear() { g.clearRect(0, 0, cw, ch); },
    line(x1, y1, x2, y2, col = '#475159') { g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); },
    path(pts, col, width = 2) { g.strokeStyle = col; g.lineWidth = width; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); },
    dot(x, y, col, r = 6) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); },
    pos(e) { const p = rel(c, e); return { x: p.x * cw, y: p.y * ch }; }
  };
}

function xyPad(t, o = {}) {
  const w = base(t, o, o.value || { x: .5, y: .5 }), s = o.size || 160, v = canvas(w, s, s);
  w.fix = p => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) });
  w.render = p => {
    v.clear(); const x = p.x * s, y = (1 - p.y) * s;
    v.line(x, 0, x, s, '#2f373d'); v.line(0, y, s, y, '#2f373d'); v.dot(x, y, v.accent(), 7);
  };
  const mv = e => { const p = rel(v.c, e); w.live({ x: p.x, y: 1 - p.y }); };
  drag(v.c, mv, mv, () => w.done());
  w.render(w.value);
  return w;
}

function meter(t, o = {}) {
  const n = o.stereo === false ? 1 : 2, ht = o.height || 130;
  const w = base(t, o, [0, 0]), v = canvas(w, n * 12, ht);
  w.fix = x => Array.isArray(x) ? x : [x, x];
  w.render = x => {
    v.clear();
    for (let i = 0; i < n; i++)
      for (let y = 0; y < ht; y += 4) {
        const l = 1 - y / ht;
        v.g.fillStyle = l > x[i] ? '#2b3237' : l > .9 ? '#ff5b5b' : l > .7 ? '#ffc14d' : v.accent();
        v.g.fillRect(i * 12 + 1, y, 10, 3);
      }
  };
  w.render(w.value);
  return w;
}

function progress(t, o = {}) {
  const w = base(t, o, o.value || 0), tr = h('div', 'wwx-track', w.el), f = h('div', '', tr);
  if (o.label) h('span', '', w.el, o.label);
  tr.style.cssText = 'width:140px;height:10px;overflow:hidden';
  w.fix = v => clamp(v, 0, 1);
  w.render = v => f.style.cssText = `height:100%;width:${v * 100}%;background:var(--a)`;
  w.render(w.value);
  return w;
}

function stepSequencer(t, o = {}) {
  const n = o.steps || 16;
  const w = base(t, o, Array.from({ length: n }, (_, i) => !!(o.value || [])[i]));
  const row = h('div', 'wwx-row wwx-scroll', w.el);
  const bs = w.value.map((_, i) => btn(row, '', 'wwx-step' + (Math.floor(i / 4) % 2 ? ' alt' : ''), () => {
    const a = w.value.slice(); a[i] = !a[i]; w.live(a); w.done();
  }));
  bs.forEach((b, i) => b.setAttribute('aria-label', 'step ' + (i + 1)));
  w.render = a => bs.forEach((b, i) => { b.classList.toggle('on', !!a[i]); b.setAttribute('aria-pressed', !!a[i]); });
  w.highlight = i => bs.forEach((b, k) => b.classList.toggle('now', k === i));
  w.render(w.value);
  return w;
}

/* Composite widgets keep one array of objects and sync child widgets to it */
function composite(w, make) {
  let kids = [];
  const kill = () => { kids.forEach(k => k.destroy()); kids = []; };
  const add = k => (kids.push(k), k);
  const patch = (i, key, val, fin) => {
    const a = copy(w.value); a[i][key] = val; w.live(a); if (fin) w.done();
  };
  const bind = (child, i, key) => add(child)
    .on('input', v => patch(i, key, v))
    .on('change', () => w.done());
  w.clean.push(kill);
  return make({ add, bind, kill });
}

function channelRack(t, o = {}) {
  const n = o.steps || 16;
  const init = o.value || (o.channels || ['Kick', 'Clap', 'Hat', 'Snare']).map(name => ({ name, on: true, pan: 0, vol: 80, steps: Array(n).fill(false) }));
  const w = base(t, o, init), box = h('div', 'wwx-scroll', w.el);
  let seqs = [];
  return composite(w, ({ add, bind, kill }) => {
    w.render = a => {
      if (seqs.length !== a.length) {
        kill(); box.textContent = '';
        seqs = a.map((c, i) => {
          const r = h('div', 'wwx-row', box);
          const m = bind(led(r, { value: c.on }), i, 'on');
          const p = bind(knob(r, { min: -100, max: 100, bipolar: true, value: c.pan, size: 18, hint: c.name + ' pan' }), i, 'pan');
          const vol = bind(knob(r, { value: c.vol, size: 18, hint: c.name + ' volume' }), i, 'vol');
          const name = btn(r, c.name, 'wwx-name', () => w.select(i));
          const sel = btn(r, '', 'wwx-sel', () => w.select(i));
          sel.setAttribute('aria-label', 'select ' + c.name);
          const s = bind(stepSequencer(r, { steps: c.steps.length, value: c.steps }), i, 'steps');
          s.el.firstChild.className = 'wwx-row';
          s.el.style.maxWidth = 'none';
          return { m, p, vol, s, name, sel };
        });
      } else a.forEach((c, i) => { seqs[i].m.value = c.on; seqs[i].p.value = c.pan; seqs[i].vol.value = c.vol; seqs[i].s.value = c.steps; });
    };
    w.highlight = i => seqs.forEach(x => x.s.highlight(i));
    w.select = i => { seqs.forEach((x, k) => { x.name.classList.toggle('on', k === i); x.sel.classList.toggle('on', k === i); }); w.emit('select', i); };
    w.render(w.value);
    return w;
  });
}

function mixer(t, o = {}) {
  const init = o.value || (o.tracks || ['Master', '1', '2', '3']).map(name => ({ name, vol: 80, pan: 0, mute: false }));
  const w = base(t, o, init), box = h('div', 'wwx-row wwx-scroll wwx-mixer', w.el);
  let ui = [];
  return composite(w, ({ add, bind, kill }) => {
    w.render = a => {
      if (ui.length !== a.length) {
        kill(); box.textContent = '';
        ui = a.map((c, i) => {
          const s = h('div', 'wwx-strip', box);
          h('b', '', s, i || 'M');
          h('span', '', s, c.name);
          s.addEventListener('pointerdown', () => w.select(i));
          const m = add(led(s, { value: !c.mute, hint: c.name + ' mute' }));
          m.on('change', on => { const b = copy(w.value); b[i].mute = !on; w.live(b); w.done(); });
          const p = bind(knob(s, { min: -100, max: 100, bipolar: true, value: c.pan, size: 20, hint: c.name + ' pan' }), i, 'pan');
          const r = s;
          const meterW = add(meter(r, { height: 56 }));
          const f = bind(fader(r, { value: c.vol, length: 90, hint: c.name + ' volume' }), i, 'vol');
          return { m, p, f, meterW, s };
        });
      } else a.forEach((c, i) => { ui[i].m.value = !c.mute; ui[i].p.value = c.pan; ui[i].f.value = c.vol; });
    };
    w.select = i => { ui.forEach((x, k) => x.s.classList.toggle('sel', k === i)); w.emit('select', i); };
    w.levels = l => l.forEach((x, i) => ui[i] && (ui[i].meterW.value = x));
    w.render(w.value);
    return w;
  });
}

function fxRack(t, o = {}) {
  const init = o.value || (o.slots || Array(8).fill(null)).map(name => ({ name: name || '', on: true, mix: 100 }));
  const w = base(t, o, init);
  w.el.classList.add('wwx-fx');
  let ui = [];
  return composite(w, ({ add, bind, kill }) => {
    w.render = a => {
      if (ui.length !== a.length) {
        kill(); w.el.textContent = '';
        ui = a.map((c, i) => {
          const r = h('div', 'wwx-row', w.el);
          const name = btn(r, '', 'wwx-name', () => { ui.forEach((x, k) => x.name.classList.toggle('on', k === i)); w.emit('select', i); });
          const mix = bind(knob(r, { value: c.mix, size: 16, hint: 'Slot ' + (i + 1) + ' mix' }), i, 'mix');
          const on = bind(led(r, { value: c.on, hint: 'Slot ' + (i + 1) + ' on/off' }), i, 'on');
          return { name, mix, on };
        });
      }
      a.forEach((c, i) => { ui[i].name.textContent = c.name || '(' + (i + 1) + ')'; ui[i].mix.value = c.mix; ui[i].on.value = c.on; });
    };
    w.render(w.value);
    return w;
  });
}

function keyboard(t, o = {}) {
  const from = o.from ?? 48, count = (o.octaves || 2) * 12;
  const w = base(t, o, []), keys = h('div', 'wwx-keys', h('div', 'wwx-scroll', w.el)), map = {};
  for (let m = from; m < from + count; m++) {
    map[m] = h('div', 'wwx-key' + ([1, 3, 6, 8, 10].includes(m % 12) ? ' black' : ''), keys);
    map[m].dataset.note = m;
  }
  w.render = a => Object.keys(map).forEach(m => map[m].classList.toggle('on', a.includes(+m)));
  w.press = m => { if (!w.value.includes(m)) { w.live([...w.value, m]); w.emit('noteon', m); } };
  w.release = m => { if (w.value.includes(m)) { w.live(w.value.filter(x => x !== m)); w.emit('noteoff', m); w.done(); } };
  const at = e => { const k = document.elementFromPoint(e.clientX, e.clientY); return k && keys.contains(k) && k.dataset.note ? +k.dataset.note : null; };
  drag(keys, e => { const c = { n: at(e) }; if (c.n != null) w.press(c.n); return c; },
    (e, c) => { const n = at(e); if (n !== c.n) { if (c.n != null) w.release(c.n); c.n = n; if (n != null) w.press(n); } },
    (e, c) => { if (c.n != null) w.release(c.n); });
  return w;
}

function pads(t, o = {}) {
  const names = o.names || Array.from({ length: 16 }, (_, i) => 'Pad ' + (i + 1));
  const w = base(t, o, []), g = h('div', 'wwx-grid', w.el);
  g.style.gridTemplateColumns = `repeat(${o.cols || 4},auto)`;
  names.forEach((name, i) => {
    const p = btn(g, name, 'wwx-pad');
    drag(p, () => { p.classList.add('on'); w.live([...w.value, i]); w.emit('noteon', i); }, null,
      () => { p.classList.remove('on'); w.live(w.value.filter(x => x !== i)); w.emit('noteoff', i); w.done(); });
  });
  return w;
}

/* Grid editor used by piano roll and playlist */
function blocks(t, o, cfg) {
  const { rows, cols, snap, cw, rh, key, label } = cfg, left = label ? 90 : 54, top = 16;
  const w = base(t, o, o.value || []);
  const v = canvas(w, left + cols * cw, rows * rh + top);
  let head = null;
  w.render = a => {
    v.clear(); const g = v.g;
    g.font = '10px Tahoma, sans-serif'; g.textBaseline = 'middle';
    g.fillStyle = '#2b3237'; g.fillRect(0, 0, v.W, top);
    g.fillStyle = '#e3e9ec';
    for (let c = 0; c < cols; c += 4) g.fillText(c + 1, left + c * cw + 3, top / 2);
    g.save(); g.translate(0, top);
    for (let r = 0; r < rows; r++) {
      if (cfg.shade(r)) { g.fillStyle = '#4f5a62'; g.fillRect(left, r * rh, cols * cw, rh); }
      g.fillStyle = '#e3e9ec'; g.fillText(cfg.row(r), 4, r * rh + rh / 2);
      v.line(0, r * rh, v.W, r * rh);
    }
    for (let c = 0; c <= cols; c++) v.line(left + c * cw, 0, left + c * cw, rows * rh, c % 4 ? '#475159' : '#2f373d');
    a.forEach(n => {
      const x = left + n.start * cw, y = cfg.toRow(n[key]) * rh;
      g.fillStyle = label ? '#d3d9dd' : '#a9e0a0'; g.fillRect(x + 1, y + 1, n.length * cw - 2, rh - 2);
      g.fillStyle = '#ffffffaa'; g.fillRect(x + 1, y + 1, n.length * cw - 2, 2);
      if (label) { g.fillStyle = '#111'; g.fillText(n.name || '', x + 4, y + rh / 2, n.length * cw - 8); }
    });
    g.restore();
    if (head != null) {
      const x = left + head * cw;
      v.line(x, top, x, v.H, '#ff9a3c');
      g.fillStyle = '#ff9a3c'; g.beginPath(); g.moveTo(x - 6, 4); g.lineTo(x + 6, 4); g.lineTo(x, top); g.fill();
    }
  };
  Object.defineProperty(w, 'playhead', { get: () => head, set: x => { head = x; w.render(w.value); } });
  const find = e => {
    const p = v.pos(e), x = (p.x - left) / cw, row = clamp(Math.floor((p.y - top) / rh), 0, rows - 1);
    const i = w.value.findIndex(n => cfg.toRow(n[key]) === row && x >= n.start && x < n.start + n.length);
    return { x, row, i, px: p.x };
  };
  const remove = e => { e.preventDefault(); const { i } = find(e); if (i >= 0) { w.live(w.value.filter((_, k) => k !== i)); w.done(); } };
  v.c.addEventListener('contextmenu', remove);
  v.c.addEventListener('dblclick', remove);
  drag(v.c, e => {
    const f = find(e);
    if (f.px < left || v.pos(e).y < top) return false;
    if (f.i >= 0) {
      const n = w.value[f.i];
      return { i: f.i, off: f.x - n.start, resize: (n.start + n.length - f.x) * cw < 9 };
    }
    const start = clamp(Math.floor(f.x / snap) * snap, 0, cols - snap);
    const n = { [key]: cfg.fromRow(f.row), start, length: Math.max(snap, cfg.len) };
    n.length = Math.min(n.length, cols - start);
    if (label) n.name = w.pattern;
    w.live([...w.value, n]);
    cfg.audition && w.emit('noteon', n[key]);
    return { i: w.value.length - 1, off: 0, resize: true };
  }, (e, c) => {
    const f = find(e), a = copy(w.value), n = a[c.i];
    if (!n) return;
    if (c.resize) n.length = clamp(Math.ceil((f.x - n.start) / snap) * snap, snap, cols - n.start);
    else {
      n.start = clamp(Math.round((f.x - c.off) / snap) * snap, 0, cols - n.length);
      n[key] = cfg.fromRow(f.row);
    }
    w.live(a);
  }, () => w.done());
  w.render(w.value);
  return w;
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function pianoRoll(t, o = {}) {
  const low = o.low ?? 48, rows = o.rows || 24, top = low + rows - 1;
  return blocks(t, o, {
    rows, cols: o.beats || 16, snap: o.snap || .25, cw: 36, rh: 16, key: 'note', len: 1, audition: true,
    toRow: n => top - n, fromRow: r => top - r,
    row: r => NOTES[(top - r) % 12] + (Math.floor((top - r) / 12)),
    shade: r => NOTES[(top - r) % 12].includes('#')
  });
}
function playlist(t, o = {}) {
  const w = blocks(t, o, {
    rows: o.tracks || 6, cols: o.bars || 16, snap: 1, cw: 36, rh: 16, key: 'track', len: 2, label: true,
    toRow: n => n, fromRow: r => r, row: r => 'Track ' + (r + 1), shade: r => r % 2
  });
  w.pattern = o.pattern || 'Pattern 1';
  return w;
}

/* Draggable-point editors */
function envelope(t, o = {}) {
  const w = base(t, o, o.value || { a: .15, d: .3, s: .6, r: .4 }), v = canvas(w, 280, 130);
  const S = 80, H = 118;
  const pts = e => {
    const ax = 6 + e.a * S, dx = ax + e.d * S, sy = H - e.s * (H - 10);
    return [[6, H], [ax, 10], [dx, sy], [dx + 40, sy], [dx + 40 + e.r * S, H]];
  };
  w.render = e => { v.clear(); const p = pts(e); v.path(p, v.accent()); [1, 2, 4].forEach(i => v.dot(p[i][0], p[i][1], '#fff', 5)); };
  drag(v.c, ev => {
    const m = v.pos(ev), p = pts(w.value);
    return [1, 2, 4].sort((i, j) => Math.hypot(p[i][0] - m.x, p[i][1] - m.y) - Math.hypot(p[j][0] - m.x, p[j][1] - m.y))[0];
  }, (ev, i) => {
    const m = v.pos(ev), e = copy(w.value), p = pts(e);
    if (i === 1) e.a = clamp((m.x - 6) / S, 0, 1);
    if (i === 2) { e.d = clamp((m.x - p[1][0]) / S, 0, 1); e.s = clamp((H - m.y) / (H - 10), 0, 1); }
    if (i === 4) e.r = clamp((m.x - p[3][0]) / S, 0, 1);
    w.live(e);
  }, () => w.done());
  w.render(w.value);
  return w;
}

function automation(t, o = {}) {
  const w = base(t, o, o.value || [{ x: 0, y: .2 }, { x: .5, y: .8 }, { x: 1, y: .4 }]), v = canvas(w, 320, 130);
  w.fix = a => a.slice().sort((p, q) => p.x - q.x);
  const P = p => [6 + p.x * 308, 124 - p.y * 118];
  const U = e => { const m = v.pos(e); return { x: clamp((m.x - 6) / 308, 0, 1), y: clamp((124 - m.y) / 118, 0, 1) }; };
  const near = e => { const m = v.pos(e); return w.value.findIndex(p => Math.hypot(P(p)[0] - m.x, P(p)[1] - m.y) < 14); };
  w.render = a => { v.clear(); for (let i = 1; i < 4; i++) v.line(i * 80, 0, i * 80, 130); v.path(a.map(P), v.accent()); a.forEach(p => v.dot(...P(p), '#fff', 5)); };
  w.at = x => {
    const a = w.value;
    if (!a.length) return 0;
    if (x <= a[0].x) return a[0].y;
    for (let i = 1; i < a.length; i++)
      if (x <= a[i].x) { const p = a[i - 1], q = a[i]; return p.y + (q.y - p.y) * ((x - p.x) / (q.x - p.x || 1)); }
    return a[a.length - 1].y;
  };
  drag(v.c, e => {
    let i = near(e);
    if (i < 0) { const p = U(e); w.live([...w.value, p]); i = w.value.findIndex(q => q.x === p.x && q.y === p.y); }
    return i;
  }, (e, i) => {
    const a = copy(w.value), p = U(e);
    p.x = clamp(p.x, i ? a[i - 1].x : 0, i < a.length - 1 ? a[i + 1].x : 1);
    a[i] = p; w.live(a);
  }, () => w.done());
  v.c.addEventListener('contextmenu', e => { e.preventDefault(); const i = near(e); if (i >= 0) { w.live(w.value.filter((_, k) => k !== i)); w.done(); } });
  w.render(w.value);
  return w;
}

function eq(t, o = {}) {
  const w = base(t, o, o.value || [80, 300, 1500, 5000, 12000].map(freq => ({ freq, gain: 0, q: 1 }))), v = canvas(w, 340, 150);
  const fx = f => Math.log10(f / 20) / 3 * v.W, xf = x => 20 * Math.pow(10, x / v.W * 3);
  const gy = g => 75 - g / 18 * 68, yg = y => clamp((75 - y) / 68 * 18, -18, 18);
  const near = e => { const m = v.pos(e); let best = 0, d = 1e9; w.value.forEach((b, i) => { const k = Math.hypot(fx(b.freq) - m.x, gy(b.gain) - m.y); if (k < d) { d = k; best = i; } }); return best; };
  w.render = a => {
    v.clear(); v.line(0, 75, v.W, 75, '#2f373d');
    [100, 1000, 10000].forEach(f => v.line(fx(f), 0, fx(f), v.H));
    const pts = [];
    for (let x = 0; x <= v.W; x += 3) {
      const f = xf(x);
      /* bell-shaped visual approximation of each peaking band */
      const g = a.reduce((s, b) => s + b.gain / (1 + Math.pow(b.q * (f / b.freq - b.freq / f), 2)), 0);
      pts.push([x, gy(g)]);
    }
    v.path(pts, v.accent());
    a.forEach((b, i) => { v.dot(fx(b.freq), gy(b.gain), '#fff', 7); v.g.fillStyle = '#111'; v.g.font = '10px system-ui'; v.g.fillText(i + 1, fx(b.freq) - 3, gy(b.gain) + 3); });
  };
  drag(v.c, near, (e, i) => {
    const m = v.pos(e), a = copy(w.value);
    a[i].freq = Math.round(clamp(xf(m.x), 20, 20000)); a[i].gain = +yg(m.y).toFixed(1);
    w.live(a);
  }, () => w.done());
  v.c.addEventListener('wheel', e => {
    e.preventDefault();
    const i = near(e), a = copy(w.value);
    a[i].q = +clamp(a[i].q * (e.deltaY < 0 ? 1.15 : .87), .1, 18).toFixed(2);
    w.live(a); w.done();
  }, { passive: false });
  w.render(w.value);
  return w;
}
/* Returns chained peaking filters; connect source -> [0], then [last] -> output */
function eqNodes(ac, bands) {
  const nodes = bands.map(b => {
    const f = ac.createBiquadFilter();
    f.type = 'peaking'; f.frequency.value = b.freq; f.gain.value = b.gain; f.Q.value = b.q;
    return f;
  });
  nodes.reduce((a, b) => (a.connect(b), b));
  return nodes;
}

function graph(t, o = {}) {
  const n = o.bars || 16;
  const w = base(t, o, o.value || Array(n).fill(.7)), v = canvas(w, n * 18, 90);
  w.render = a => { v.clear(); v.g.fillStyle = v.accent(); a.forEach((x, i) => { const bw = v.W / a.length; v.g.fillRect(i * bw + 3, (1 - x) * v.H, bw - 6, x * v.H); }); };
  const mv = e => { const p = rel(v.c, e), a = w.value.slice(); a[Math.min(a.length - 1, Math.floor(p.x * a.length))] = +(1 - p.y).toFixed(3); w.live(a); };
  drag(v.c, mv, mv, () => w.done());
  w.render(w.value);
  return w;
}

function analyser(t, o, freq) {
  const w = base(t, o, null), v = canvas(w, o.width || 280, o.height || 90);
  let raf = 0;
  w.stop = () => cancelAnimationFrame(raf);
  w.connect = node => {
    w.stop();
    const d = new Uint8Array(freq ? node.frequencyBinCount : node.fftSize);
    (function frame() {
      raf = requestAnimationFrame(frame);
      v.clear();
      if (freq) {
        node.getByteFrequencyData(d); v.g.fillStyle = v.accent();
        for (let i = 0; i < 56; i++) { const x = d[Math.floor(Math.pow(i / 56, 2) * d.length)] / 255; v.g.fillRect(i * v.W / 56, v.H * (1 - x), v.W / 56 - 1, v.H * x); }
      } else {
        node.getByteTimeDomainData(d);
        v.path(Array.from(d, (x, i) => [i / d.length * v.W, v.H - x / 255 * v.H]), v.accent(), 1.5);
      }
    })();
    return w;
  };
  w.clean.push(w.stop);
  v.line(0, v.H / 2, v.W, v.H / 2, '#2f373d');
  return w;
}
const scope = (t, o = {}) => analyser(t, o, false);
const spectrum = (t, o = {}) => analyser(t, o, true);

function waveform(t, o = {}) {
  const w = base(t, o, 0), v = canvas(w, o.width || 320, o.height || 90);
  let peaks = [];
  w.fix = x => clamp(x, 0, 1);
  w.render = x => {
    v.clear(); v.g.fillStyle = v.accent();
    peaks.forEach((p, i) => v.g.fillRect(i, v.H / 2 - p * v.H / 2, 1, Math.max(1, p * v.H)));
    v.line(x * v.W, 0, x * v.W, v.H, '#fff');
  };
  w.load = buf => {
    const d = buf.getChannelData ? buf.getChannelData(0) : buf, n = d.length / v.W;
    peaks = Array.from({ length: v.W }, (_, i) => {
      let m = 0;
      for (let j = Math.floor(i * n); j < (i + 1) * n && j < d.length; j++) m = Math.max(m, Math.abs(d[j]));
      return m;
    });
    w.render(w.value);
    return w;
  };
  const mv = e => w.live(rel(v.c, e).x);
  drag(v.c, mv, mv, () => w.done());
  w.render(0);
  return w;
}

function transport(t, o = {}) {
  const w = base(t, o, { playing: false, recording: false, mode: 'pat', bpm: o.bpm || 130 });
  const row = h('div', 'wwx-row wwx-scroll', w.el);
  const clock = h('div', 'wwx-lcd', row, '0:00:000');
  w.time = sec => { const ms = Math.floor(sec * 1000); clock.textContent = Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + ':' + String(ms % 1000).padStart(3, '0'); return w; };
  const up = (k, val) => { w.live({ ...w.value, [k]: val }); w.done(); };
  const mode = btn(row, 'PAT', '', () => up('mode', w.value.mode === 'pat' ? 'song' : 'pat'));
  const play = btn(row, '▶', '', () => { up('playing', !w.value.playing); w.emit(w.value.playing ? 'play' : 'stop'); });
  btn(row, '■', '', () => { up('playing', false); w.emit('stop'); });
  const rec = btn(row, '●', '', () => { up('recording', !w.value.recording); w.emit('record', w.value.recording); });
  [[mode, 'Pattern / song mode'], [play, 'Play / pause'], [rec, 'Record']].forEach(([b, s]) => b.setAttribute('aria-label', s));
  const bpm = numberBox(row, { min: 10, max: 522, value: w.value.bpm, hint: 'Tempo (BPM)' });
  bpm.on('input', x => w.live({ ...w.value, bpm: x })).on('change', () => w.done());
  w.clean.push(bpm.destroy);
  w.render = s => {
    mode.textContent = s.mode.toUpperCase(); play.textContent = s.playing ? '❚❚' : '▶';
    play.classList.toggle('on', s.playing); rec.classList.toggle('on', s.recording);
    bpm.value = s.bpm;
  };
  w.render(w.value);
  return w;
}

function browser(t, o = {}) {
  const w = base(t, o, null);
  w.el.classList.add('wwx-tree');
  const tints = ['#9fb8c8', '#d8a58c', '#9cc7b0', '#c8a8c4'];
  const walk = (items, parent) => items.forEach((it, n) => {
    const tint = it.color || tints[n % 4];
    if (it.children) { const d = h('details', '', parent); h('summary', '', d, it.name).style.color = tint; walk(it.children, d); }
    else {
      const d = h('div', '', parent, it.name); d.tabIndex = 0; d.style.color = tint;
      const pick = () => { w.live(it); w.emit('select', it); w.done(); };
      d.onclick = pick; d.onkeydown = e => e.key === 'Enter' && pick();
    }
  });
  walk(o.items || [], w.el);
  return w;
}

function win(t, o = {}) {
  const w = base(t || document.body, o, true);
  w.el.classList.add('wwx-win');
  Object.assign(w.el.style, { left: (o.x ?? 20) + 'px', top: (o.y ?? 20) + 'px', width: o.width ? o.width + 'px' : '', maxWidth: '95vw' });
  const bar = h('div', 'wwx-title', w.el);
  h('span', '', bar, o.title || 'Plugin');
  const x = btn(bar, '×', '', () => { w.set(false, true); w.emit('close'); });
  x.setAttribute('aria-label', 'Close');
  x.addEventListener('pointerdown', e => e.stopPropagation());
  w.body = h('div', 'wwx-body', w.el);
  w.render = v => w.el.style.display = v ? '' : 'none';
  drag(bar, e => ({ dx: e.clientX - w.el.offsetLeft, dy: e.clientY - w.el.offsetTop }),
    (e, c) => {
      w.el.style.left = clamp(e.clientX - c.dx, 0, root.innerWidth - 60) + 'px';
      w.el.style.top = clamp(e.clientY - c.dy, 0, root.innerHeight - 30) + 'px';
    });
  return w;
}

function menu(t, o = {}) {
  const trigger = typeof t === 'string' ? document.querySelector(t) : t;
  if (!trigger) throw new Error('WebWidgetsX: target not found: ' + t);
  const w = base(document.body, o, null);
  w.el.classList.add('wwx-menu'); w.el.style.display = 'none';
  const hide = () => w.el.style.display = 'none';
  (o.items || []).forEach(it => btn(w.el, it.label, '', () => { hide(); it.action && it.action(); w.live(it.label); w.done(); }));
  w.open = (x, y) => {
    w.el.style.display = '';
    w.el.style.left = Math.max(0, Math.min(x, root.innerWidth - w.el.offsetWidth)) + 'px';
    w.el.style.top = Math.max(0, Math.min(y, root.innerHeight - w.el.offsetHeight)) + 'px';
  };
  const ctx = e => { e.preventDefault(); w.open(e.clientX, e.clientY); };
  const out = e => { if (!w.el.contains(e.target)) hide(); };
  trigger.addEventListener('contextmenu', ctx);
  document.addEventListener('pointerdown', out);
  w.clean.push(() => { trigger.removeEventListener('contextmenu', ctx); document.removeEventListener('pointerdown', out); });
  return w;
}

function hint(t, o = {}) {
  const w = base(t, o, '');
  w.el.classList.add('wwx-hint');
  w.render = s => w.el.textContent = s;
  const over = e => { const x = e.target.closest && e.target.closest('[data-hint]'); if (x !== w.el) w.value = x ? x.dataset.hint : ''; };
  document.addEventListener('pointerover', over);
  w.clean.push(() => document.removeEventListener('pointerover', over));
  return w;
}

const api = {
  version: '1.1.0',
  knob, slider, fader, wheel, numberBox, button, toggle, led, checkbox, radio, select, textInput,
  xyPad, meter, progress, stepSequencer, channelRack, keyboard, pads, pianoRoll, playlist,
  envelope, automation, eq, eqNodes, graph, scope, spectrum, waveform, mixer, fxRack, transport,
  browser, window: win, menu, hint
};
root.WebWidgetsX = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
