// The Signal Box v0.5.0 — 3D railway signalling puzzle (Three.js
// 0.160.0, pinned CDN import map, no build step). Dusk country
// station: set the points, clear the semaphore, advance each train
// one block at a time to its own destination before the timetable
// runs out. Sim rules live in physics.js (pure, deterministic);
// this file is scene, UI, audio and feedback only. No oracle: the
// register and frame show where trains and points ARE, never the
// route to take.
import * as THREE from 'three';
import {
  VERSION, LEVELS, createGame, applyAction, berthedCount, scoreFor, rankFor,
} from './physics.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Deterministic visual scatter (never gameplay).
function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// ---------------- save / settings ----------------
const SAVE_KEY = 'signal-box-save-v1';
let save = { unlocked: 1, best: {}, muted: false,
  settings: { shake: true, flash: true, music: true, text: false, contrast: false } };
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) save = { ...save, ...JSON.parse(raw) };
} catch { /* fresh register */ }
const params = new URLSearchParams(location.search);
if (params.get('unlock') === '1') save.unlocked = LEVELS.length;
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }

// ---------------- audio (Web Audio synth, no assets) ----------------
let audioCtx = null; let masterGain = null; let musicTimer = null;
function ensureAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = save.muted ? 0 : 0.9;
    masterGain.connect(audioCtx.destination);
  } catch { audioCtx = null; }
}
function tone(freq, dur, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
  if (!audioCtx || save.muted) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator(); const g = audioCtx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(masterGain); osc.start(t0); osc.stop(t0 + dur + 0.05);
}
function noiseBurst(dur, { gain = 0.14, freq = 900, delay = 0 } = {}) {
  if (!audioCtx || save.muted) return;
  const t0 = audioCtx.currentTime + delay;
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource(); src.buffer = buf;
  const filt = audioCtx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = freq;
  const g = audioCtx.createGain(); g.gain.value = gain;
  src.connect(filt); filt.connect(g); g.connect(masterGain); src.start(t0);
}
const sfx = {
  tick: () => tone(1250, 0.05, { type: 'triangle', gain: 0.05 }),
  lever: () => { noiseBurst(0.09, { gain: 0.2, freq: 420 }); tone(150, 0.14, { type: 'square', gain: 0.08, slide: -60, delay: 0.03 }); noiseBurst(0.06, { gain: 0.16, freq: 700, delay: 0.1 }); },
  signal: () => { tone(1568, 0.34, { type: 'sine', gain: 0.13 }); tone(2093, 0.26, { type: 'sine', gain: 0.07, delay: 0.02 }); noiseBurst(0.07, { gain: 0.12, freq: 500 }); },
  chuff: () => { noiseBurst(0.16, { gain: 0.16, freq: 620 }); noiseBurst(0.13, { gain: 0.11, freq: 520, delay: 0.14 }); tone(96, 0.2, { type: 'triangle', gain: 0.07, slide: -24 }); },
  berth: () => { tone(1319, 0.4, { gain: 0.14 }); tone(1760, 0.5, { gain: 0.12, delay: 0.13 }); tone(2637, 0.4, { gain: 0.06, delay: 0.26 }); },
  denied: (kind = 'info') => {
    // Pitch tells the reason before the toast is read: buffer stops
    // thud lowest, danger sits mid, occupied knocks twice.
    const base = { buffer: 131, danger: 196, occupied: 165, points: 175,
      berthed: 220, sealed: 247, coal: 110, info: 196 }[kind] || 196;
    tone(base, 0.2, { type: 'square', gain: 0.07 });
    tone(base * 0.94, 0.26, { type: 'square', gain: 0.07, delay: 0.13 });
    if (kind === 'occupied') noiseBurst(0.06, { gain: 0.12, freq: 380, delay: 0.05 });
    if (kind === 'buffer') noiseBurst(0.14, { gain: 0.16, freq: 240 });
  },
  danger: () => { noiseBurst(0.07, { gain: 0.13, freq: 460, delay: 0.28 }); tone(392, 0.16, { type: 'triangle', gain: 0.06, delay: 0.3 }); },
  clank: () => { noiseBurst(0.08, { gain: 0.1, freq: 980, delay: 0.38 }); tone(587, 0.12, { type: 'triangle', gain: 0.045, delay: 0.38 }); },
  clockWarn: () => { tone(1175, 0.09, { type: 'sine', gain: 0.06 }); tone(1175, 0.09, { type: 'sine', gain: 0.045, delay: 0.16 }); },
  restart: () => { noiseBurst(0.08, { gain: 0.14, freq: 520 }); tone(659, 0.2, { type: 'triangle', gain: 0.08, delay: 0.08 }); tone(880, 0.26, { type: 'triangle', gain: 0.07, delay: 0.2 }); },
  stamp: () => { noiseBurst(0.06, { gain: 0.15, freq: 700, delay: 0.05 }); },
  turned: () => { tone(880, 0.22, { type: 'triangle', gain: 0.11 }); tone(1175, 0.3, { type: 'triangle', gain: 0.1, delay: 0.12 }); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.55, { type: 'triangle', gain: 0.14, delay: i * 0.14 })); tone(1568, 0.9, { gain: 0.08, delay: 0.6 }); },
  lose: () => { tone(330, 0.5, { type: 'triangle', gain: 0.13, slide: -70 }); tone(247, 0.8, { type: 'triangle', gain: 0.12, slide: -50, delay: 0.3 }); },
  whistle: () => { tone(740, 0.5, { type: 'sine', gain: 0.07 }); tone(932, 0.5, { type: 'sine', gain: 0.05, delay: 0.03 }); },
};
let musicLift = 0; // berthed trains add a layer each (M3)
function startMusic() {
  if (musicTimer || !save.settings.music) return;
  const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 220, 261.6]];
  let step = 0;
  const playChord = () => {
    if (!audioCtx || save.muted || !save.settings.music) return;
    const chord = chords[step % chords.length]; step++;
    chord.forEach((f) => tone(f, 3.6, { type: 'triangle', gain: 0.028 }));
    tone(chord[0] / 2, 3.6, { type: 'sine', gain: 0.04 });
    // The station band lifts as trains berth: arpeggio, then a
    // melody line, then a platform bell over the top.
    if (musicLift >= 1) chord.forEach((f, i) =>
      tone(f * 2, 0.9, { type: 'sine', gain: 0.032, delay: 0.55 + i * 0.55 }));
    if (musicLift >= 2) tone([523.3, 587.3, 659.3, 784][step % 4], 1.4,
      { type: 'triangle', gain: 0.05, delay: 1.7 });
    if (musicLift >= 3) tone(1568, 1.1, { type: 'sine', gain: 0.03, delay: 2.55 });
  };
  playChord();
  musicTimer = setInterval(playChord, 3400);
}

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('canvas-wrap').appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x4a4d68, 70, 165);
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 300);
const camTarget = new THREE.Vector3(0, 0, 0);
let camDist = 30; let camHeight = 17;
let camSpanX = 24; let camSpanZ = 11; // yard extent, for aspect-aware framing (M5)

// Dusk sky dome: indigo overhead, amber at the horizon where the sun
// set. Uniforms so the dusk can deepen as the timetable burns (M3).
const skyUniforms = {
  top: { value: new THREE.Color(0.20, 0.24, 0.42) },
  mid: { value: new THREE.Color(0.55, 0.40, 0.48) },
  hor: { value: new THREE.Color(1.0, 0.66, 0.36) },
};
let skySun; let skyGlow;
{
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: skyUniforms,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 hor;
      void main(){
        float h = normalize(vP).y;
        vec3 c = h > 0.22 ? mix(mid, top, smoothstep(0.22,0.75,h))
                          : mix(hor, mid, smoothstep(-0.04,0.22,h));
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(160, 24, 16), skyMat));
  skySun = new THREE.Mesh(new THREE.CircleGeometry(7.5, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc98a, fog: false, transparent: true, opacity: 0.9 }));
  skySun.position.set(-72, 19, -92); skySun.lookAt(0, 4, 0); scene.add(skySun);
  skyGlow = new THREE.Mesh(new THREE.CircleGeometry(19, 32),
    new THREE.MeshBasicMaterial({ color: 0xff9a52, fog: false, transparent: true, opacity: 0.28 }));
  skyGlow.position.copy(skySun.position).multiplyScalar(1.01); skyGlow.lookAt(0, 4, 0); scene.add(skyGlow);
}

const hemi = new THREE.HemisphereLight(0xaebde0, 0x6b5a40, 1.35);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffc184, 2.7);
sunLight.position.set(-26, 17, -14);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -24; sunLight.shadow.camera.right = 24;
sunLight.shadow.camera.top = 20; sunLight.shadow.camera.bottom = -20;
sunLight.shadow.camera.far = 90; sunLight.shadow.bias = -0.0006;
scene.add(sunLight);
const fill = new THREE.DirectionalLight(0x93a8d8, 0.85);
fill.position.set(20, 24, 22); scene.add(fill);
const lampLight = new THREE.PointLight(0xffb45e, 30, 26, 1.8);
lampLight.position.set(0, 4.2, 0); scene.add(lampLight);
let lampBase = 28; // flickers around this; rises as dusk deepens

// Dusk deepening (M3): the timetable is the clock. turn/budget maps
// to a dusk fraction; sun sinks and cools, fog and sky darken, and
// the lamps take over. Pure presentation — never gameplay.
let duskTarget = 0.1; let duskNow = 0.1;
const DUSK_A = { top: new THREE.Color(0.20, 0.24, 0.42), mid: new THREE.Color(0.55, 0.40, 0.48),
  hor: new THREE.Color(1.0, 0.66, 0.36), fog: new THREE.Color(0x4a4d68),
  sun: new THREE.Color(0xffc184), hemi: new THREE.Color(0xaebde0) };
const DUSK_B = { top: new THREE.Color(0.04, 0.06, 0.16), mid: new THREE.Color(0.16, 0.15, 0.30),
  hor: new THREE.Color(0.55, 0.28, 0.24), fog: new THREE.Color(0x1c2036),
  sun: new THREE.Color(0xe07a4a), hemi: new THREE.Color(0x5d6ea8) };
function applyDusk(t) {
  skyUniforms.top.value.copy(DUSK_A.top).lerp(DUSK_B.top, t);
  skyUniforms.mid.value.copy(DUSK_A.mid).lerp(DUSK_B.mid, t);
  skyUniforms.hor.value.copy(DUSK_A.hor).lerp(DUSK_B.hor, t);
  scene.fog.color.copy(DUSK_A.fog).lerp(DUSK_B.fog, t);
  sunLight.color.copy(DUSK_A.sun).lerp(DUSK_B.sun, t);
  sunLight.intensity = lerp(2.7, 1.0, t);
  hemi.color.copy(DUSK_A.hemi).lerp(DUSK_B.hemi, t);
  hemi.intensity = lerp(1.35, 0.85, t);
  fill.intensity = lerp(0.85, 0.5, t);
  lampBase = lerp(27, 52, t);
  renderer.toneMappingExposure = lerp(1.38, 1.22, t);
  skySun.position.y = lerp(19, 4, t);
  skySun.material.opacity = lerp(0.9, 0.35, t);
  skyGlow.position.y = skySun.position.y * 1.01;
  skyGlow.material.opacity = lerp(0.28, 0.12, t);
  if (typeof MAT !== 'undefined') {
    MAT.lampGlass.emissiveIntensity = lerp(2.0, 3.2, t);
    MAT.windowWarm.emissiveIntensity = lerp(1.3, 2.4, t);
  }
}

// ---------------- materials / textures ----------------
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
const grassTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#718257'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = ['#61734c', '#7d905f', '#8a9c6a', '#6a7f52'][i % 4];
    g.fillRect(seeded(i) * w, seeded(i + 9000) * h, 2, 3);
  }
});
grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping; grassTex.repeat.set(9, 9);
const gravelTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#7e6f5e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = ['#8d7c68', '#6f6050', '#9a8872', '#7d6c5a'][i % 4];
    g.beginPath(); g.arc(seeded(i + 400) * w, seeded(i + 8400) * h, 1 + seeded(i + 77) * 2.4, 0, 7); g.fill();
  }
});
gravelTex.wrapS = gravelTex.wrapT = THREE.RepeatWrapping; gravelTex.repeat.set(10, 5);
const brickTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#cbb693'; g.fillRect(0, 0, w, h);
  const bh = 16; const bw = 52;
  for (let y = 0; y < h / bh; y++) for (let x = -1; x < w / bw + 1; x++) {
    g.fillStyle = ['#96543f', '#8a4a38', '#a25f45'][((x + y * 3) % 3 + 3) % 3];
    g.fillRect(x * bw + (y % 2) * bw / 2 + 2, y * bh + 2, bw - 4, bh - 4);
  }
});
brickTex.wrapS = brickTex.wrapT = THREE.RepeatWrapping;
// M5 procedural surfaces: timber planks, slate courses, platform paving.
const plankTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#6e4f34'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 6; y++) {
    g.fillStyle = ['#77563a', '#65462c', '#7f5e3f'][y % 3];
    g.fillRect(0, y * 43 + 2, w, 39);
    g.fillStyle = 'rgba(40,26,16,0.55)'; g.fillRect(0, y * 43, w, 3);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = 'rgba(46,30,18,0.28)';
      g.fillRect(seeded(i + y * 40) * w, y * 43 + 6 + seeded(i + y) * 32, 22 + seeded(i) * 40, 1.6);
    }
  }
});
plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
const slateTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#39424f'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 8; y++) for (let x = -1; x < 6; x++) {
    g.fillStyle = ['#46505f', '#3d4756', '#505b6b'][((x + y * 2) % 3 + 3) % 3];
    g.fillRect(x * 52 + (y % 2) * 26 + 2, y * 32 + 2, 48, 28);
  }
});
slateTex.wrapS = slateTex.wrapT = THREE.RepeatWrapping;
const pavingTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#8d7f6a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < 4; y++) for (let x = -1; x < 4; x++) {
    g.fillStyle = ['#a2937b', '#97876f', '#ab9c83'][((x + y) % 3 + 3) % 3];
    g.fillRect(x * 86 + (y % 2) * 43 + 3, y * 64 + 3, 80, 58);
  }
});
pavingTex.wrapS = pavingTex.wrapT = THREE.RepeatWrapping;

const MAT = {
  grass: new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }),
  gravel: new THREE.MeshStandardMaterial({ map: gravelTex, roughness: 1 }),
  sleeper: new THREE.MeshStandardMaterial({ color: 0x4c3826, roughness: 0.95 }),
  rail: new THREE.MeshStandardMaterial({ color: 0xb9c0c9, roughness: 0.32, metalness: 0.85 }),
  timber: new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.9 }),
  timberDark: new THREE.MeshStandardMaterial({ color: 0x3d2c1e, roughness: 0.92 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xf0e2c4, roughness: 0.85 }),
  brick: new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.92 }),
  slate: new THREE.MeshStandardMaterial({ map: slateTex, roughness: 0.8 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc9973f, roughness: 0.3, metalness: 0.85 }),
  ironDark: new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.55, metalness: 0.6 }),
  signalRed: new THREE.MeshStandardMaterial({ color: 0xb23a2e, roughness: 0.6 }),
  signalWhite: new THREE.MeshStandardMaterial({ color: 0xf7efdb, roughness: 0.6 }),
  lampGlass: new THREE.MeshStandardMaterial({ color: 0xffc06a, emissive: 0xffa63e, emissiveIntensity: 2.4 }),
  windowWarm: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb45e, emissiveIntensity: 1.5 }),
  hill: new THREE.MeshStandardMaterial({ color: 0x6d815e, roughness: 1, flatShading: true }),
  hillFar: new THREE.MeshStandardMaterial({ color: 0x7d8aa8, roughness: 1, flatShading: true }),
  tree: new THREE.MeshStandardMaterial({ color: 0x4c6a42, roughness: 1, flatShading: true }),
  treeWarm: new THREE.MeshStandardMaterial({ color: 0x6a7a3e, roughness: 1, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x4c3826, roughness: 1 }),
  coalHeap: new THREE.MeshStandardMaterial({ color: 0x1d1d20, roughness: 0.65, flatShading: true }),
  platform: new THREE.MeshStandardMaterial({ map: pavingTex, roughness: 0.95 }),
  cloud: new THREE.MeshStandardMaterial({ color: 0xf7ddc8, emissive: 0xb98a7e, emissiveIntensity: 0.95, roughness: 1, flatShading: true, transparent: true, opacity: 0.92 }),
};
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function signTexture(text, sub = '') {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#26303c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f3e8cf'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#f7efdb'; g.textAlign = 'center';
    g.font = 'bold 52px Georgia, serif';
    g.fillText(text.toUpperCase(), w / 2, sub ? 62 : 82);
    if (sub) { g.font = 'italic 30px Georgia, serif'; g.fillStyle = '#e8bc62'; g.fillText(sub, w / 2, 104); }
  });
}

// ---------------- static world: hills, trees, clouds ----------------
const clouds = [];
{
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 40), MAT.grass);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true;
  scene.add(ground);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + seeded(i + 31) * 0.3;
    const r = 64 + seeded(i + 7) * 36;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(18 + seeded(i + 3) * 15, 10 + seeded(i + 5) * 8, 7),
      i % 2 ? MAT.hill : MAT.hillFar);
    const hz = Math.sin(a) * r - 20;
    if (hz > -6) continue; // hills ring the north horizon only, never the camera side
    hill.position.set(Math.cos(a) * r, 0, hz);
    hill.rotation.y = seeded(i + 11) * 3;
    scene.add(hill);
  }
  for (let i = 0; i < 46; i++) {
    const a = seeded(i + 101) * Math.PI * 2;
    const r = 30 + seeded(i + 202) * 30;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r * 0.72 - 4;
    if (Math.abs(x) < 22 && z > -13) continue;
    const tree = new THREE.Group();
    const s = 0.55 + seeded(i + 303) * 0.6;
    tree.add(cyl(0.12 * s, 0.18 * s, 1.1 * s, MAT.trunk, 0, 0.55 * s, 0, 7));
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.15 * s, 2.9 * s, 8), i % 3 ? MAT.tree : MAT.treeWarm);
    crown.position.y = 2.4 * s; crown.castShadow = true; tree.add(crown);
    const crown2 = new THREE.Mesh(new THREE.ConeGeometry(0.8 * s, 2 * s, 8), MAT.tree);
    crown2.position.y = 3.6 * s; crown2.castShadow = true; tree.add(crown2);
    tree.position.set(x, 0, z);
    scene.add(tree);
  }
  // Village silhouettes on the north horizon: church spire + cottages
  // with lit windows, so the yard sits in a place, not on a board (M5).
  const village = new THREE.Group();
  const church = new THREE.Group();
  church.add(box(3.2, 3.4, 2.6, MAT.brick, 0, 1.7, 0));
  church.add(box(1.5, 6.4, 1.5, MAT.brick, -2.2, 3.2, 0));
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.25, 3.6, 4), MAT.slate);
  spire.position.set(-2.2, 8.2, 0); spire.rotation.y = Math.PI / 4; church.add(spire);
  const churchWin = box(0.7, 1.8, 0.1, MAT.windowWarm, -2.2, 4.6, 0.78);
  churchWin.castShadow = false; church.add(churchWin);
  church.position.set(26, 0, -34); village.add(church);
  [[14, -30, 1], [19.5, -32, 0.85], [-24, -31, 1.05], [-30, -28, 0.8], [34, -29, 0.9]].forEach(([x, z, sc]) => {
    const cot = new THREE.Group();
    cot.add(box(3.4, 2.1, 2.4, MAT.cream, 0, 1.05, 0));
    [-1, 1].forEach((side) => {
      const slab = box(3.8, 0.14, 1.7, MAT.slate, 0, 2.72, side * 0.68);
      slab.rotation.x = side * 0.66; cot.add(slab);
    });
    cot.add(box(0.45, 1.1, 0.45, MAT.brick, 1.1, 3.2, 0));
    [-0.85, 0.75].forEach((wx) => {
      const win = box(0.55, 0.75, 0.08, MAT.windowWarm, wx, 1.15, 1.23);
      win.castShadow = false; cot.add(win);
    });
    cot.position.set(x, 0, z); cot.scale.setScalar(sc);
    cot.rotation.y = (seeded(x) - 0.5) * 0.5;
    village.add(cot);
  });
  scene.add(village);
  // Telegraph poles marching west along the line, wires implied.
  for (let i = 0; i < 6; i++) {
    const pole = new THREE.Group();
    pole.add(cyl(0.09, 0.13, 5.6, MAT.timberDark, 0, 2.8, 0, 7));
    pole.add(box(1.7, 0.1, 0.1, MAT.timberDark, 0, 5.25, 0));
    pole.add(box(1.3, 0.1, 0.1, MAT.timberDark, 0, 4.75, 0));
    [-0.7, -0.25, 0.25, 0.7].forEach((x) => pole.add(cyl(0.07, 0.07, 0.16, MAT.cream, x, 5.42, 0, 6)));
    pole.position.set(-34 + i * 11, 0, -13.5 - (i % 2));
    scene.add(pole);
  }
  // South foreground: corner trees + haystacks frame the yard and
  // fill the portrait meadow without touching a road (M5).
  [[-19, 17, 1.5], [20, 16, 1.35], [-25, 11, 1.1], [26, 10, 1.2]].forEach(([x, z, sc], i) => {
    const tree = new THREE.Group();
    tree.add(cyl(0.16, 0.24, 1.6, MAT.trunk, 0, 0.8, 0, 7));
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.7, 4.2, 8), i % 2 ? MAT.tree : MAT.treeWarm);
    crown.position.y = 3.5; crown.castShadow = true; tree.add(crown);
    const crown2 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.9, 8), MAT.tree);
    crown2.position.y = 5.2; crown2.castShadow = true; tree.add(crown2);
    tree.position.set(x, 0, z); tree.scale.setScalar(sc);
    scene.add(tree);
  });
  [[13, 19], [-14, 21], [24, 22]].forEach(([x, z]) => {
    const hay = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xc2a35e, roughness: 1, flatShading: true }));
    hay.position.set(x, 1.05, z); hay.castShadow = true; scene.add(hay);
  });
  for (let i = 0; i < 7; i++) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(2.4 + seeded(i * 9 + j) * 2.4, 10, 8), MAT.cloud);
      puff.position.set(j * 3.1 - 4.5, seeded(j + i) * 0.8, seeded(j * 3 + i) * 1.6);
      puff.scale.y = 0.42; cloud.add(puff);
    }
    cloud.position.set(-55 + i * 17 + seeded(i) * 6, 21 + seeded(i + 50) * 7, -48 - seeded(i + 60) * 22);
    scene.add(cloud); clouds.push(cloud);
  }
}

// ---------------- buildings ----------------
function stationBuilding() {
  const g = new THREE.Group();
  g.add(box(9, 2.9, 3, MAT.brick, 0, 1.45, 0));
  g.add(box(9.3, 0.28, 3.3, MAT.cream, 0, 2.95, 0));
  [-1, 1].forEach((side) => {
    const slab = box(9.7, 0.16, 2.25, MAT.slate, 0, 3.72, side * 0.92);
    slab.rotation.x = side * 0.64; g.add(slab);
  });
  g.add(box(9.7, 0.18, 0.3, MAT.slate, 0, 4.32, 0));
  g.add(box(0.7, 1.7, 0.7, MAT.brick, -3.2, 4.6, 0));
  g.add(box(0.7, 1.4, 0.7, MAT.brick, 3.4, 4.45, 0));
  for (let i = 0; i < 5; i++) {
    const win = box(0.95, 1.35, 0.08, MAT.windowWarm, -3.4 + i * 1.7, 1.6, 1.53);
    win.castShadow = false; g.add(win);
    g.add(box(1.1, 0.14, 0.12, MAT.cream, -3.4 + i * 1.7, 2.34, 1.54));
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshStandardMaterial({ map: signTexture('Millbrook', 'change for the valley line'), roughness: 0.8 }));
  sign.position.set(0, 2.48, 3.62); g.add(sign);
  // Poster boards, bench and a luggage trolley: a worked station (M5).
  [[-3.9, 'SEASIDE', 'excursions sat'], [3.9, 'TEA ROOM', 'open till dark']].forEach(([x, t, sub]) => {
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.45),
      new THREE.MeshStandardMaterial({ map: signTexture(t, sub), roughness: 0.85 }));
    poster.position.set(x, 1.55, 1.56); g.add(poster);
    g.add(box(1.18, 1.58, 0.06, MAT.timberDark, x, 1.55, 1.52));
  });
  const bench = new THREE.Group();
  bench.add(box(2.2, 0.1, 0.5, MAT.timber, 0, 0.52, 0));
  bench.add(box(2.2, 0.42, 0.08, MAT.timber, 0, 0.92, -0.26));
  [-0.95, 0.95].forEach((x) => bench.add(box(0.1, 0.52, 0.46, MAT.ironDark, x, 0.26, 0)));
  bench.position.set(-2.6, 0.42, 3.1); g.add(bench);
  const trolley = new THREE.Group();
  trolley.add(box(1.7, 0.12, 0.9, MAT.timber, 0, 0.42, 0));
  trolley.add(box(0.85, 0.6, 0.7, MAT.timber, -0.3, 0.8, 0));
  trolley.add(box(0.6, 0.45, 0.55, MAT.signalRed, 0.45, 0.72, 0.05));
  [-0.65, 0.65].forEach((x) => [-0.36, 0.36].forEach((z) => {
    const wheel = cyl(0.2, 0.2, 0.08, MAT.ironDark, x, 0.2, z, 12);
    wheel.rotation.x = Math.PI / 2; trolley.add(wheel);
  }));
  trolley.position.set(3.1, 0.42, 3.15); trolley.rotation.y = -0.18; g.add(trolley);
  [-3.4, 0, 3.4].forEach((x) => {
    const hang = box(0.2, 0.26, 0.2, MAT.lampGlass, x, 2.42, 3.3);
    hang.castShadow = false; g.add(hang);
    g.add(cyl(0.025, 0.025, 0.35, MAT.ironDark, x, 2.68, 3.3, 6));
  });
  // canopy on posts over the platform face
  const canopy = box(9.4, 0.12, 2.2, MAT.slate, 0, 2.7, 2.5);
  canopy.rotation.x = 0.16; g.add(canopy);
  [-4.3, -1.5, 1.5, 4.3].forEach((x) => g.add(cyl(0.07, 0.07, 2.45, MAT.ironDark, x, 1.22, 3.35, 8)));
  return g;
}
function signalBoxBuilding() {
  const g = new THREE.Group();
  g.add(box(3.4, 1.7, 2.4, MAT.brick, 0, 0.85, 0));
  g.add(box(3.6, 1.5, 2.6, MAT.timber, 0, 2.45, 0));
  for (let i = 0; i < 4; i++) {
    const win = box(0.68, 1.05, 0.08, MAT.windowWarm, -1.28 + i * 0.85, 2.55, 1.32);
    win.castShadow = false; g.add(win);
  }
  [-1, 1].forEach((side) => {
    const slab = box(4.1, 0.14, 1.85, MAT.slate, 0, 3.62, side * 0.74);
    slab.rotation.x = side * 0.62; g.add(slab);
  });
  g.add(box(4.1, 0.16, 0.26, MAT.slate, 0, 4.12, 0));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.62),
    new THREE.MeshStandardMaterial({ map: signTexture('Signal Box'), roughness: 0.8 }));
  sign.position.set(0, 1.15, 1.24); g.add(sign);
  // outside stair
  for (let i = 0; i < 5; i++) g.add(box(0.8, 0.09, 0.34, MAT.timberDark, 2.15, 0.35 + i * 0.36, 0.9 - i * 0.3));
  return g;
}
const glowTex = canvasTexture(64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,196,110,0.9)');
  grad.addColorStop(0.4, 'rgba(255,170,80,0.35)');
  grad.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
});
function lampGlow(scale = 1.7, opacity = 0.5) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity, depthWrite: false,
  }));
  sp.scale.setScalar(scale);
  return sp;
}
function lampPost() {
  const g = new THREE.Group();
  g.add(cyl(0.06, 0.09, 2.7, MAT.ironDark, 0, 1.35, 0, 8));
  g.add(box(0.34, 0.44, 0.34, MAT.ironDark, 0, 2.85, 0));
  const glassMat = MAT.lampGlass.clone();
  const glass = box(0.24, 0.32, 0.24, glassMat, 0, 2.85, 0);
  glass.castShadow = false; g.add(glass);
  const glow = lampGlow(1.9, 0.5); glow.position.y = 2.85; g.add(glow);
  g.userData.glassMat = glassMat;
  g.add(cyl(0.02, 0.3, 0.24, MAT.ironDark, 0, 3.18, 0, 4));
  return g;
}
function semaphore() {
  const g = new THREE.Group();
  g.add(cyl(0.08, 0.11, 3.7, MAT.signalWhite, 0, 1.85, 0, 8));
  [0.7, 1.7, 2.7].forEach((y) => g.add(cyl(0.105, 0.105, 0.22, MAT.ironDark, 0, y, 0, 8)));
  g.add(box(0.5, 0.18, 0.5, MAT.timberDark, 0, 0.09, 0));
  for (let i = 0; i < 5; i++) g.add(box(0.34, 0.05, 0.05, MAT.ironDark, 0, 0.5 + i * 0.5, 0.16));
  const armPivot = new THREE.Group(); armPivot.position.set(0, 3.5, 0.1);
  const arm = box(1.55, 0.34, 0.06, MAT.signalRed, -0.78, 0, 0);
  const stripe = box(0.38, 0.35, 0.065, MAT.signalWhite, -1.18, 0, 0);
  const counter = cyl(0.16, 0.16, 0.07, MAT.ironDark, 0.3, 0, 0, 12);
  counter.rotation.x = Math.PI / 2;
  armPivot.add(arm, stripe, counter);
  g.add(armPivot);
  const spectacle = box(0.24, 0.36, 0.14, MAT.ironDark, 0, 3.05, 0.12);
  g.add(spectacle);
  const lampDot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xff5040, emissive: 0xd92c1c, emissiveIntensity: 2.2 }));
  lampDot.position.set(0, 3.05, 0.22); g.add(lampDot);
  g.userData.armPivot = armPivot; g.userData.lampDot = lampDot;
  return g;
}
function bufferStop() {
  const g = new THREE.Group();
  const beam = box(0.22, 0.42, 1.5, MAT.signalRed, 0, 0.78, 0);
  g.add(beam);
  [-0.5, 0.5].forEach((z) => {
    const leg = box(1.15, 0.16, 0.16, MAT.timberDark, -0.42, 0.42, z);
    leg.rotation.z = 0.72; g.add(leg);
    const buf = cyl(0.17, 0.17, 0.22, MAT.ironDark, 0.2, 0.78, z, 12);
    buf.rotation.z = Math.PI / 2; g.add(buf);
  });
  return g;
}
function destinationSign(label, isDest) {
  const g = new THREE.Group();
  g.add(cyl(0.06, 0.08, 1.9, MAT.timberDark, -1.05, 0.95, 0, 8));
  g.add(cyl(0.06, 0.08, 1.9, MAT.timberDark, 1.05, 0.95, 0, 8));
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.62, 0.09),
    new THREE.MeshStandardMaterial({
      map: signTexture(label, isDest ? 'berth here' : 'buffer stops'), roughness: 0.8,
    }));
  board.position.y = 1.85; board.castShadow = true; g.add(board);
  return g;
}

// ---------------- trains (authored silhouettes per role) ----------------
function trainSideTexture(def) {
  return canvasTexture(512, 160, (g, w, h) => {
    g.fillStyle = '#' + def.livery.toString(16).padStart(6, '0');
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8bc62'; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f7efdb'; g.textAlign = 'center';
    g.font = '64px Georgia, serif';
    g.fillText(def.icon, w / 2, 78);
    g.font = 'bold 40px Georgia, serif';
    g.fillText(def.name.toUpperCase(), w / 2, 132);
  });
}
function buildTrain(def) {
  const g = new THREE.Group();
  const livery = new THREE.MeshStandardMaterial({ color: def.livery, roughness: 0.38, metalness: 0.3 });
  const loco = new THREE.Group();
  loco.add(box(2.5, 0.22, 1.05, MAT.ironDark, 0, 0.42, 0)); // frames
  const boiler = cyl(0.42, 0.42, 1.55, livery, 0.42, 0.98, 0, 18);
  boiler.rotation.z = Math.PI / 2; loco.add(boiler);
  const smokebox = cyl(0.44, 0.44, 0.34, MAT.ironDark, 1.28, 0.98, 0, 18);
  smokebox.rotation.z = Math.PI / 2; loco.add(smokebox);
  loco.add(cyl(0.11, 0.17, 0.55, MAT.ironDark, 1.22, 1.62, 0, 12)); // chimney
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), MAT.brass);
  dome.position.set(0.55, 1.42, 0); dome.castShadow = true; loco.add(dome);
  loco.add(cyl(0.09, 0.09, 0.3, MAT.brass, 0.05, 1.48, 0, 10)); // safety valve
  loco.add(box(1.15, 0.5, 1.08, livery, 0.45, 0.72, 0)); // side tanks
  // Cream lining + brass boiler bands: the livery reads at distance (M5).
  [-0.55, 0.55].forEach((z) => {
    loco.add(box(2.45, 0.07, 0.03, MAT.cream, 0, 0.52, z));
    loco.add(box(1.1, 0.06, 0.03, MAT.brass, 0.45, 0.95, z));
  });
  [0.05, 0.45, 0.85].forEach((x) => {
    const band = cyl(0.435, 0.435, 0.07, MAT.brass, x, 0.98, 0, 18);
    band.rotation.z = Math.PI / 2; loco.add(band);
  });
  const cab = box(0.85, 1.25, 1.1, livery, -0.82, 1.12, 0); loco.add(cab);
  loco.add(box(1.05, 0.12, 1.3, MAT.ironDark, -0.82, 1.82, 0)); // cab roof
  [-0.56, 0.56].forEach((z) => {
    const win = box(0.5, 0.55, 0.05, MAT.windowWarm, -0.82, 1.38, z);
    win.castShadow = false; loco.add(win);
  });
  loco.add(box(0.14, 0.34, 1.12, MAT.signalRed, 1.52, 0.55, 0)); // buffer beam
  [-0.38, 0.38].forEach((z) => {
    const buf = cyl(0.13, 0.13, 0.24, MAT.ironDark, 1.66, 0.55, z, 10);
    buf.rotation.z = Math.PI / 2; loco.add(buf);
  });
  const headlamp = box(0.2, 0.26, 0.26, MAT.ironDark, 1.5, 1.18, 0); loco.add(headlamp);
  const lampMat = MAT.lampGlass.clone();
  const lampFace = box(0.05, 0.18, 0.18, lampMat, 1.62, 1.18, 0);
  lampFace.castShadow = false; loco.add(lampFace);
  const headGlow = lampGlow(1.15, 0.55); headGlow.position.set(1.68, 1.18, 0); loco.add(headGlow);
  const wheels = [];
  [[0.95, 0.34], [0.25, 0.34], [-0.55, 0.42]].forEach(([x, r]) => {
    [-0.52, 0.52].forEach((z) => {
      const wheel = cyl(r, r, 0.1, MAT.ironDark, x, r, z, 18);
      wheel.rotation.x = Math.PI / 2; loco.add(wheel); wheels.push(wheel);
      const hub = cyl(0.1, 0.1, 0.12, MAT.brass, x, r, z, 10);
      hub.rotation.x = Math.PI / 2; loco.add(hub);
    });
  });
  loco.position.x = 0.55;
  g.add(loco);

  // Trailing vehicle: mail van / coal wagon / passenger coach.
  const wagon = new THREE.Group();
  const sideTex = trainSideTexture(def);
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6 });
  if (def.id === 'coal') {
    wagon.add(box(1.9, 0.18, 1.05, MAT.ironDark, 0, 0.42, 0));
    const bodyMats = [livery, livery, livery, livery, sideMat, sideMat];
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.78, 1.05), bodyMats);
    body.position.y = 0.9; body.castShadow = true; wagon.add(body);
    for (let i = 0; i < 9; i++) {
      const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + seeded(i + 5) * 0.14, 0), MAT.coalHeap);
      lump.position.set(-0.7 + (i % 3) * 0.65, 1.34, -0.28 + Math.floor(i / 3) * 0.28);
      lump.castShadow = true; wagon.add(lump);
    }
  } else {
    const bodyMats = [livery, livery,
      new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.7 }),
      livery, sideMat, sideMat];
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, 1.08), bodyMats);
    body.position.y = 1.0; body.castShadow = true; wagon.add(body);
    wagon.add(box(2.3, 0.14, 1.26, MAT.slate, 0, 1.6, 0));
    wagon.add(box(2.1, 0.2, 1.05, MAT.ironDark, 0, 0.42, 0));
    if (def.id === 'pass') {
      [-0.56, 0.56].forEach((z) => {
        for (let i = 0; i < 4; i++) {
          const win = box(0.34, 0.42, 0.04, MAT.windowWarm, -0.75 + i * 0.5, 1.18, z);
          win.castShadow = false; wagon.add(win);
        }
      });
    }
  }
  [[-0.7], [0.7]].forEach(([x]) => [-0.52, 0.52].forEach((z) => {
    const wheel = cyl(0.3, 0.3, 0.1, MAT.ironDark, x, 0.3, z, 16);
    wheel.rotation.x = Math.PI / 2; wagon.add(wheel); wheels.push(wheel);
  }));
  wagon.position.x = -2.05;
  g.add(wagon);
  g.userData = { trainId: def.id, wheels, lampMat, chimney: new THREE.Vector3(1.77, 1.95, 0) };
  g.traverse((o) => { o.userData.trainId = def.id; });
  return g;
}

// A wagon standing in a siding (M4 coupling): dressed and labelled
// with its name, waiting for its train to shunt in and couple.
function buildStandingWagon(name) {
  const g = new THREE.Group();
  const timberSide = new THREE.MeshStandardMaterial({ color: 0x6b4d33, roughness: 0.8 });
  const sideMat = new THREE.MeshStandardMaterial({
    map: trainSideTexture({ livery: 0x6b4d33, icon: '✦', name }), roughness: 0.75,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.0, 1.08),
    [timberSide, timberSide, MAT.slate, timberSide, sideMat, sideMat]);
  body.position.y = 1.0; body.castShadow = true; g.add(body);
  g.add(box(2.3, 0.14, 1.26, MAT.slate, 0, 1.58, 0));
  g.add(box(2.1, 0.2, 1.05, MAT.ironDark, 0, 0.42, 0));
  [-0.7, 0.7].forEach((x) => [-0.52, 0.52].forEach((z) => {
    const wheel = cyl(0.3, 0.3, 0.1, MAT.ironDark, x, 0.3, z, 16);
    wheel.rotation.x = Math.PI / 2; g.add(wheel);
  }));
  return g;
}

// ---------------- steam particles (pooled) ----------------
const steamPool = [];
{
  const steamTex = canvasTexture(64, 64, (g, w, h) => {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(250,246,238,0.85)');
    grad.addColorStop(1, 'rgba(250,246,238,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  for (let i = 0; i < 70; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: steamTex, transparent: true, opacity: 0, depthWrite: false,
    }));
    sp.visible = false; scene.add(sp);
    steamPool.push({ sp, life: 0, maxLife: 1, vel: new THREE.Vector3() });
  }
}
function puff(pos, n = 7, spread = 0.35) {
  let made = 0;
  for (const p of steamPool) {
    if (p.life > 0) continue;
    p.life = p.maxLife = 0.9 + Math.random() * 0.9;
    p.sp.visible = true;
    p.sp.position.set(pos.x + (Math.random() - 0.5) * spread, pos.y, pos.z + (Math.random() - 0.5) * spread);
    p.vel.set((Math.random() - 0.5) * 0.7 - 0.5, 1.5 + Math.random() * 0.9, (Math.random() - 0.5) * 0.7);
    p.sp.scale.setScalar(0.38);
    if (++made >= n) break;
  }
}
function updateSteam(dt) {
  for (const p of steamPool) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { p.sp.visible = false; p.sp.material.opacity = 0; continue; }
    const t = 1 - p.life / p.maxLife;
    p.sp.position.addScaledVector(p.vel, dt);
    p.vel.y += dt * 0.5; p.vel.x -= dt * 0.35;
    p.sp.scale.setScalar(0.38 + t * 0.95);
    p.sp.material.opacity = 0.27 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
  }
}

// ---------------- yard building ----------------
let yardGroup = null;
let trainMeshes = new Map(); // id -> {group, from, to, t, heading}
let semaphoreMeshes = []; // per lever
let leverStandMeshes = [];
let discMeshes = []; // points discs, pointer aims down the standing route
let destLampMats = new Map(); // node id -> platform lamp material
let wagonMeshes = new Map(); // wagon id -> standing/attached mesh (M4)
let ringMesh = null;
let markerMesh = null; // brass chevron over the selected train

function edgeTransform(a, b) {
  const dx = b.x - a.x; const dz = b.z - a.z;
  return { len: Math.hypot(dx, dz), ang: Math.atan2(dz, dx), mx: (a.x + b.x) / 2, mz: (a.z + b.z) / 2 };
}
function buildYard(level) {
  if (yardGroup) { scene.remove(yardGroup); }
  yardGroup = new THREE.Group();
  trainMeshes = new Map(); semaphoreMeshes = []; leverStandMeshes = [];
  discMeshes = []; destLampMats = new Map(); wagonMeshes = new Map();
  const nodes = level.nodes;
  const xs = Object.values(nodes).map((n) => n.x);
  const zs = Object.values(nodes).map((n) => n.z);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const minZ = Math.min(...zs); const maxZ = Math.max(...zs);
  const cx = (minX + maxX) / 2; const cz = (minZ + maxZ) / 2;

  // Ballast apron under the whole yard.
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(maxX - minX + 7, 0.12, maxZ - minZ + 6.4), MAT.gravel);
  apron.position.set(cx, 0.0, cz); apron.receiveShadow = true;
  yardGroup.add(apron);

  // Track: ballast strip + sleepers (instanced) + twin rails per edge.
  const sleeperMats = [];
  const dummy = new THREE.Object3D();
  for (const [fromId, outs] of Object.entries(level.next)) {
    for (const toId of outs) {
      const a = nodes[fromId]; const b = nodes[toId];
      const { len, ang, mx, mz } = edgeTransform(a, b);
      const strip = box(len + 0.7, 0.14, 1.55, MAT.gravel, mx, 0.07, mz);
      strip.rotation.y = -ang; strip.castShadow = false;
      yardGroup.add(strip);
      const nSleep = Math.max(2, Math.floor(len / 0.58));
      for (let i = 0; i <= nSleep; i++) {
        const t = i / nSleep;
        dummy.position.set(lerp(a.x, b.x, t), 0.17, lerp(a.z, b.z, t));
        dummy.rotation.set(0, -ang, 0);
        dummy.updateMatrix();
        sleeperMats.push(dummy.matrix.clone());
      }
      [-0.36, 0.36].forEach((off) => {
        const rail = box(len + 0.5, 0.09, 0.09, MAT.rail,
          mx - Math.sin(ang) * off, 0.26, mz + Math.cos(ang) * off);
        rail.rotation.y = -ang; rail.castShadow = false;
        yardGroup.add(rail);
      });
    }
  }
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.09, 1.3), MAT.sleeper, sleeperMats.length);
  sleeperMats.forEach((m, i) => sleepers.setMatrixAt(i, m));
  sleepers.receiveShadow = true;
  yardGroup.add(sleepers);

  // Node dressing: destinations, buffers, junctions.
  for (const [id, node] of Object.entries(nodes)) {
    if (node.kind === 'dest' || node.kind === 'buffer') {
      // Platform slab beside the track + sign facing the camera (south).
      // Platform + sign stand BEHIND the road (north): a berthed
      // train is never hidden by its own name board (M4 note, M5 fix).
      const plat = box(3.6, 0.42, 1.5, MAT.platform, node.x, 0.21, node.z - 1.55);
      yardGroup.add(plat);
      yardGroup.add(box(3.6, 0.1, 0.24, MAT.cream, node.x, 0.44, node.z - 0.86));
      const sign = destinationSign(node.label || id, node.kind === 'dest');
      sign.position.set(node.x, 0.42, node.z - 1.95);
      yardGroup.add(sign);
      const lamp = lampPost(); lamp.position.set(node.x + 2.15, 0, node.z - 1.45);
      yardGroup.add(lamp);
      destLampMats.set(id, lamp.userData.glassMat);
      if (node.kind === 'buffer') {
        const buf = bufferStop();
        buf.position.set(node.x + 1.15, 0.1, node.z);
        yardGroup.add(buf);
      }
    }
    if (node.kind === 'junction') {
      const li = level.levers.findIndex((l) => l.node === id);
      const sem = semaphore();
      sem.position.set(node.x + 1.05, 0, node.z + 1.2);
      sem.traverse((o) => { o.userData.signalLever = li; });
      yardGroup.add(sem); semaphoreMeshes[li] = sem;
      // Ground lever stand beside the points.
      const stand = new THREE.Group();
      stand.add(box(0.85, 0.3, 0.5, MAT.timberDark, 0, 0.15, 0));
      const pivot = new THREE.Group(); pivot.position.set(0, 0.3, 0);
      pivot.add(box(0.09, 1.05, 0.09, MAT.ironDark, 0, 0.48, 0));
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), MAT.signalRed);
      knob.position.set(0, 1.02, 0); knob.castShadow = true; pivot.add(knob);
      pivot.rotation.z = -0.55; stand.add(pivot);
      stand.userData.pivot = pivot; stand.userData.targetTilt = -0.55;
      stand.position.set(node.x - 1.0, 0, node.z + 1.25);
      stand.traverse((o) => { o.userData.pointsLever = li; });
      yardGroup.add(stand); leverStandMeshes[li] = stand;
      // Points disc at the junction throat; its red pointer aims
      // down the route the points currently stand for (state, not
      // advice — the same fact the lever frame prints).
      const disc = cyl(0.34, 0.34, 0.1, MAT.brass, node.x, 0.16, node.z, 18);
      disc.add(box(0.55, 0.07, 0.13, MAT.signalRed, 0.2, 0.08, 0));
      disc.userData.targetRot = 0;
      yardGroup.add(disc); discMeshes[li] = disc;
    }
  }

  // Buildings placed clear of the track plan.
  const station = stationBuilding();
  station.position.set(cx + 1.5, 0, minZ - 5.4);
  yardGroup.add(station);
  const boxBuilding = signalBoxBuilding();
  boxBuilding.position.set(minX - 2.6, 0, minZ - 4.0);
  yardGroup.add(boxBuilding);
  lampLight.position.set(cx, 4.4, cz + 2);
  // Water tower at the east end: vertical landmark, clear of the roads.
  const tower = new THREE.Group();
  [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].forEach(([x, z]) =>
    tower.add(cyl(0.11, 0.14, 3.6, MAT.timberDark, x, 1.8, z, 7)));
  tower.add(cyl(1.35, 1.35, 1.7, MAT.timber, 0, 4.45, 0, 14));
  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.95, 14), MAT.slate);
  towerRoof.position.y = 5.78; towerRoof.castShadow = true; tower.add(towerRoof);
  tower.add(cyl(0.09, 0.09, 2.6, MAT.ironDark, -1.5, 2.6, 0.9, 8));
  tower.position.set(maxX + 2.7, 0, minZ - 2.6);
  yardGroup.add(tower);
  // Crates, barrels, coal pile: a worked yard, not an empty board.
  for (let i = 0; i < 7; i++) {
    const x = minX + seeded(i + 41) * (maxX - minX);
    const z = (i % 2 ? maxZ + 1.9 : minZ - 2.1) + seeded(i + 43) * 0.8;
    if (i % 3 === 2) yardGroup.add(cyl(0.34, 0.38, 0.85, MAT.timber, x, 0.43, z, 12));
    else {
      const crate = box(0.75, 0.75, 0.75, MAT.timber, x, 0.38, z);
      crate.rotation.y = seeded(i + 47) * 0.8; yardGroup.add(crate);
    }
  }
  const coalPile = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.1, 9), MAT.coalHeap);
  coalPile.position.set(maxX - 1, 0.55, minZ - 2.4); coalPile.castShadow = true;
  yardGroup.add(coalPile);
  // Fence along the south boundary.
  for (let x = minX - 3; x <= maxX + 3; x += 1.7) {
    yardGroup.add(box(0.1, 0.85, 0.1, MAT.timberDark, x, 0.43, minZ - 3.1));
  }
  yardGroup.add(box(maxX - minX + 6.5, 0.09, 0.06, MAT.timber, cx, 0.72, minZ - 3.1));
  yardGroup.add(box(maxX - minX + 6.5, 0.09, 0.06, MAT.timber, cx, 0.38, minZ - 3.1));
  // Foreground layer (M5): a low lineside fence + bushes along the
  // south boundary, below the sightline to every road.
  for (let x = minX - 3; x <= maxX + 3; x += 1.7) {
    yardGroup.add(box(0.1, 0.7, 0.1, MAT.timberDark, x, 0.35, maxZ + 3.6));
  }
  yardGroup.add(box(maxX - minX + 6.5, 0.08, 0.06, MAT.timber, cx, 0.6, maxZ + 3.6));
  yardGroup.add(box(maxX - minX + 6.5, 0.08, 0.06, MAT.timber, cx, 0.3, maxZ + 3.6));
  for (let i = 0; i < 9; i++) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + seeded(i + 71) * 0.35, 0),
      i % 2 ? MAT.tree : MAT.treeWarm);
    bush.position.set(minX - 2 + seeded(i + 73) * (maxX - minX + 4), 0.38, maxZ + 4.3 + seeded(i + 79) * 0.9);
    bush.castShadow = true; yardGroup.add(bush);
  }

  // Selection ring.
  ringMesh = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.76, 40),
    new THREE.MeshBasicMaterial({ color: 0xe8bc62, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  ringMesh.rotation.x = -Math.PI / 2; ringMesh.position.y = 0.3;
  yardGroup.add(ringMesh);
  // Brass chevron bobbing over the selected train — a ring alone
  // read as a junction disc (M2 playtest note).
  markerMesh = new THREE.Group();
  const chev = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 4),
    new THREE.MeshStandardMaterial({ color: 0xe8bc62, emissive: 0x9a6a1e, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.6 }));
  chev.rotation.x = Math.PI; chev.rotation.y = Math.PI / 4; chev.castShadow = true;
  markerMesh.add(chev);
  yardGroup.add(markerMesh);

  // Trains at their start blocks, facing their first road.
  for (const def of level.trains) {
    const group = buildTrain(def);
    const start = nodes[def.start];
    const outs = level.next[def.start] || [];
    let heading = 0;
    if (outs.length) heading = Math.atan2(nodes[outs[0]].z - start.z, nodes[outs[0]].x - start.x);
    group.position.set(start.x, 0.28, start.z);
    group.rotation.y = -heading;
    yardGroup.add(group);
    trainMeshes.set(def.id, {
      group, def, heading, fromPos: group.position.clone(),
      toPos: group.position.clone(), fromHeading: heading, toHeading: heading, t: 1,
    });
  }
  // Coupling wagons standing in their sidings, facing the way they
  // arrived, labelled with their name (M4). On coupling the mesh
  // attaches behind its train; delivered, it stays with the train
  // at the berth — the register carries the delivered stamp.
  for (const wdef of level.wagons || []) {
    const at = nodes[wdef.at];
    const fromId = Object.keys(level.next).find((id) => level.next[id].includes(wdef.at));
    const wagon = buildStandingWagon(wdef.name);
    let heading = 0;
    if (fromId) heading = Math.atan2(at.z - nodes[fromId].z, at.x - nodes[fromId].x);
    wagon.position.set(at.x, 0.28, at.z);
    wagon.rotation.y = -heading;
    yardGroup.add(wagon);
    wagonMeshes.set(wdef.id, wagon);
  }
  scene.add(yardGroup);
  camTarget.set(cx, 0, cz);
  camSpanX = maxX - minX; camSpanZ = maxZ - minZ;
  camDist = 24; camHeight = 14; // refined per-aspect in animate (M5)
}

// ---------------- game state / screens ----------------
let screen = 'menu'; // menu | playing | paused | complete | gameover
let level = LEVELS[0];
let state = createGame(level);
let selectedTrain = level.trains[0].id;
let trauma = 0;
let toastTimer = null; let introTimer = null;

function showScreen(name) {
  screen = name;
  const map = { menu: 'screen-menu', complete: 'screen-complete', gameover: 'screen-gameover', paused: 'screen-pause' };
  for (const [key, id] of Object.entries(map)) $(id).classList.toggle('open', key === name);
  const inGame = name === 'playing' || name === 'paused' || name === 'complete' || name === 'gameover';
  $('hud').classList.toggle('hidden', !inGame);
  $('register').classList.toggle('hidden', !inGame);
  $('frame').classList.toggle('hidden', !inGame);
  $('controls-line').classList.toggle('hidden', name !== 'playing');
  if (name === 'menu') buildYardCards();
}
function toast(text, ms = 2600, kind = 'info') {
  $('toast-text').textContent = text;
  $('toast').dataset.kind = kind;
  $('toast').classList.add('on');
  $('sr-status').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}
function intro(text) {
  $('intro-text').textContent = text;
  $('intro').classList.add('on');
  clearTimeout(introTimer);
  introTimer = setTimeout(() => $('intro').classList.remove('on'), 2100);
}
function pop(text, worldPos, color, cls = '') {
  const v = worldPos.clone().project(camera);
  const el = document.createElement('div');
  el.className = 'pop' + (cls ? ' ' + cls : ''); el.textContent = text;
  if (color) el.style.color = color;
  el.style.left = ((v.x * 0.5 + 0.5) * window.innerWidth) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * window.innerHeight) + 'px';
  $('pops').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
function flash(deny = false) {
  if (!save.settings.flash) return;
  const f = $('flash');
  f.classList.toggle('deny', deny);
  f.classList.add('on');
  setTimeout(() => f.classList.remove('on'), 70);
}
function shake(amount) { if (save.settings.shake) trauma = Math.min(1, trauma + amount); }

// Feedback tiers (M3): every event fires a bundle sized to its tier
// within ~100ms — sound + world motion + UI pulse, flash/shake only
// where the tier calls for it. Counts are exposed on the debug hook
// so the render check can assert no event is dead.
const FEEDBACK_TIERS = { flip: 'small', signal: 'small', advance: 'small',
  danger: 'small', select: 'small', denied: 'medium', turned: 'medium',
  couple: 'medium', drawnOut: 'medium', restart: 'medium', start: 'medium', berth: 'large',
  deliver: 'large', won: 'large', lost: 'large' };
const feedbackCounts = {};
let lastFeedback = null;
function noteFeedback(type) {
  feedbackCounts[type] = (feedbackCounts[type] || 0) + 1;
  lastFeedback = { type, tier: FEEDBACK_TIERS[type] || 'small', turn: state.turn };
}
function pulse(el, cls = 'pulse') {
  if (!el) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
}
function denialKind(text) {
  if (/Buffer stops/.test(text)) return 'buffer';
  if (/Signal at danger|already off/.test(text)) return 'danger';
  if (/occupied|Head-on|fouls|will not couple/.test(text)) return 'occupied';
  if (/out of coal/.test(text)) return 'coal';
  if (/Points cannot/.test(text)) return 'points';
  if (/already berthed/.test(text)) return 'berthed';
  if (/sealed/.test(text)) return 'sealed';
  return 'info';
}
let scoreShown = 0; let scoreTarget = 0;
let warnedExpress = false; const warnedCoal = new Set(); // M4 one-shot warnings

function buildYardCards() {
  const wrap = $('yard-cards');
  wrap.innerHTML = '';
  LEVELS.forEach((lv) => {
    const btn = document.createElement('button');
    btn.className = 'yard-card'; btn.type = 'button';
    const locked = lv.id > save.unlocked;
    btn.disabled = locked;
    const best = save.best[lv.id];
    const systems = [lv.wagons ? '✦ coupling' : '', lv.coal ? '◆ coal' : '',
      lv.express ? '◷ express' : ''].filter(Boolean).join(' · ');
    btn.innerHTML = `<span class="yard-best">${locked ? '🔒 sealed' : best ? `Rank ${best.rank} · ${best.score}` : ''}</span>
      <span class="yard-name">Yard ${lv.id} — ${lv.name}</span><br>
      <span class="yard-meta">${lv.creature} · par ${lv.par} · timetable ${lv.budget}${systems ? ' · ' + systems : ''}</span>`;
    btn.addEventListener('click', () => { ensureAudio(); sfx.tick(); startLevel(lv.id); });
    wrap.appendChild(btn);
  });
  $('btn-mute').textContent = save.muted ? 'Sound: off' : 'Sound: on';
}

function startLevel(id, { restart = false } = {}) {
  level = LEVELS.find((l) => l.id === id) || LEVELS[0];
  state = createGame(level);
  selectedTrain = level.trains[0].id;
  scoreShown = 0; scoreTarget = 0;
  warnedExpress = false; warnedCoal.clear();
  buildYard(level);
  buildRegister(); buildFrame(); updateHud();
  duskNow = duskTarget; // a fresh timetable starts at the same dusk
  showScreen('playing');
  intro(`Yard ${level.id} — ${level.name}`);
  ensureAudio(); startMusic();
  if (restart) {
    noteFeedback('restart'); sfx.restart(); flash();
    toast('Yard reset — a fresh timetable.', 1600);
  } else { noteFeedback('start'); sfx.whistle(); }
  const first = trainMeshes.get(selectedTrain);
  if (first) puff(chimneyWorld(first), 9);
}
function chimneyWorld(tm) {
  return tm.group.localToWorld(tm.group.userData.chimney.clone());
}

function buildRegister() {
  const wrap = $('register-rows');
  wrap.innerHTML = '';
  level.trains.forEach((def, i) => {
    const row = document.createElement('div');
    row.className = 'register-row'; row.id = `register-${def.id}`;
    const hex = '#' + def.livery.toString(16).padStart(6, '0');
    row.innerHTML = `
      <span class="train-icon" style="background:${hex}">${def.icon}</span>
      <span class="train-meta">
        <span class="train-name">${def.name}</span><br>
        <span class="train-dest">for ${def.destName} · <span class="train-state">waiting</span></span><br>
        <span class="train-systems"></span>
      </span>
      <button class="advance-btn" type="button" aria-label="Advance the ${def.name}">Advance ${i + 1}</button>`;
    row.querySelector('.advance-btn').addEventListener('click', () => {
      selectedTrain = def.id; doAction({ type: 'advance', train: def.id });
    });
    wrap.appendChild(row);
  });
  $('hint').textContent = level.hint;
}
function buildFrame() {
  const wrap = $('frame-levers');
  wrap.innerHTML = '';
  level.levers.forEach((lever, i) => {
    const group = document.createElement('div');
    group.className = 'lever-group';
    group.innerHTML = `
      <span class="lever-group-name">${lever.name}</span>
      <span class="lever-pair">
        <button class="lever-btn points-btn" type="button" aria-label="Flip points lever ${i + 1}">
          <span class="lever-kind">Points</span>
          <span class="lever-state"></span><kbd>${lever.key}</kbd>
        </button>
        <button class="lever-btn signal-btn" type="button" aria-label="Clear signal lever ${i + 1}">
          <span class="lever-kind">Signal</span>
          <span class="lever-state"></span><kbd>${'ASD'[i] || ''}</kbd>
        </button>
      </span>`;
    group.querySelector('.points-btn').addEventListener('click', () => doAction({ type: 'flip', lever: i }));
    group.querySelector('.signal-btn').addEventListener('click', () => doAction({ type: 'signal', lever: i }));
    wrap.appendChild(group);
  });
}
// Register chips (M4): each depth page is live on the yards that
// carry it — the chip prints the current state and clicking it
// explains the rule. On other yards it says so plainly.
function chipState(kind) {
  if (kind === 'coal') {
    if (!level.coal) return { live: false, text: '◆ Coal · full stage',
      explain: 'Coal: no cap tonight — every stage is full. Later yards count the blocks.' };
    const parts = Object.entries(level.coal).map(([id, cap]) => {
      const def = level.trains.find((t) => t.id === id);
      return `${def.name} ${state.coalLeft[id]}/${cap}`;
    });
    return { live: true, text: `◆ Coal · ${parts.join(' · ')}`,
      explain: 'Coal: every advance burns one block. Wasteful shunting strands the engine — the register counts what is left.' };
  }
  if (kind === 'express') {
    if (!level.express) return { live: false, text: '◷ Express · none due',
      explain: 'Express: nothing is timed tonight beyond the timetable itself.' };
    const def = level.trains.find((t) => t.id === level.express.trainId);
    const t = state.trains.find((x) => x.id === def.id);
    return { live: true,
      text: t.berthed ? `◷ Express · ${def.name} in ✓`
        : `◷ Express · ${def.name} by ${level.express.byTurn} · ${Math.max(0, level.express.byTurn - state.turn)} left`,
      explain: `Express: the ${def.name} must berth by turn ${level.express.byTurn} or the yard fails. It jumps the dispatch queue.` };
  }
  if (!level.wagons || !level.wagons.length) return { live: false,
    text: '✦ Coupling · no van due',
    explain: 'Coupling: no wagon waits tonight. Later yards shunt vans out of sidings.' };
  const parts = level.wagons.map((wdef) => {
    const w = state.wagons.find((x) => x.id === wdef.id);
    const def = level.trains.find((t) => t.id === wdef.forTrain);
    return w.delivered ? `${wdef.name} delivered ✓`
      : w.attachedTo ? `${wdef.name} behind the ${def.name}`
      : `${wdef.name} for the ${def.name}`;
  });
  return { live: true, text: `✦ Coupling · ${parts.join(' · ')}`,
    explain: 'Coupling: shunt the train into the siding to couple, tap Advance to draw out backwards to the junction, then berth with the wagon behind you. +150 delivered.' };
}
function updateChips() {
  for (const kind of ['coal', 'express', 'coupling']) {
    const el = $(`chip-${kind}`);
    if (!el) continue;
    const cs = chipState(kind);
    el.textContent = cs.text;
    el.classList.toggle('chip-live', cs.live);
    el.classList.toggle('chip-locked', !cs.live);
    el.setAttribute('aria-label', cs.text);
  }
}
function updateHud() {
  $('hud-yard').textContent = `Yard ${level.id} — ${level.name}`;
  const left = Math.max(0, level.budget - state.turn);
  $('hud-clock').textContent = `◷ ${left}`;
  $('hud-clock').classList.toggle('low', left <= 3 && state.status === 'playing');
  $('hud-turns').textContent = `Turn ${state.turn} / ${level.budget} · par ${level.par}`;
  const pips = state.trains.map((t) => (t.berthed ? '●' : '○')).join('');
  $('hud-berthed').textContent = `Berthed ${pips} ${berthedCount(state)}/${level.trains.length}`;
  scoreTarget = scoreFor(level, state);
  $('hud-clock-bar').style.width = `${(left / level.budget) * 100}%`;
  // Par marker on the timetable bar: where the bar stands when par
  // turns have burned — state, not advice.
  $('hud-par-marker').style.left = `${((level.budget - level.par) / level.budget) * 100}%`;
  musicLift = berthedCount(state);
  duskTarget = state.status === 'lost' ? 1
    : 0.05 + 0.78 * clamp(state.turn / level.budget, 0, 1);
  $('vignette').classList.toggle('late', left <= 3 && state.status === 'playing');
  // Register rows.
  for (const def of level.trains) {
    const row = $(`register-${def.id}`);
    if (!row) continue;
    const t = state.trains.find((x) => x.id === def.id);
    row.classList.toggle('berthed', t.berthed);
    row.classList.toggle('selected', def.id === selectedTrain);
    // Lamp states: a berthed engine's headlamp and its platform
    // lamp burn bright; on the road they sit at working glow.
    const tm = trainMeshes.get(def.id);
    if (tm && tm.group.userData.lampMat) {
      tm.group.userData.lampMat.emissiveIntensity = t.berthed ? 3.8 : 1.7;
    }
    const destLamp = destLampMats.get(def.dest);
    if (destLamp) destLamp.emissiveIntensity = t.berthed ? 4.2 : 2.0;
    row.querySelector('.train-state').textContent = t.berthed ? 'berthed ✓'
      : t.drawingOut ? 'drawing out of the siding'
      : state.visited[def.id] ? 'turned ✓ · on the road' : 'on the road';
    row.querySelector('.advance-btn').disabled = t.berthed || state.status !== 'playing';
    const idx = level.trains.findIndex((x) => x.id === def.id);
    row.querySelector('.advance-btn').textContent =
      `${t.drawingOut ? 'Draw out' : 'Advance'} ${idx + 1}`;
    // Depth-system readouts on the register row (M4): coal left,
    // express deadline, wagon standing/coupled/delivered. State
    // only — where things ARE, never which route to take.
    const bits = [];
    if (state.coalLeft && def.id in state.coalLeft) {
      bits.push(`◆ coal ${state.coalLeft[def.id]}`);
      row.classList.toggle('coal-low', state.coalLeft[def.id] <= 3 && !t.berthed);
    } else row.classList.remove('coal-low');
    if (level.express && level.express.trainId === def.id && !t.berthed) {
      bits.push(`◷ express by ${level.express.byTurn} · ${Math.max(0, level.express.byTurn - state.turn)} left`);
      row.classList.toggle('express-soon',
        level.express.byTurn - state.turn <= 5 && state.status === 'playing');
    } else row.classList.remove('express-soon');
    for (const wdef of (level.wagons || []).filter((w) => w.forTrain === def.id)) {
      const w = state.wagons.find((x) => x.id === wdef.id);
      bits.push(w.delivered ? `✦ ${wdef.name} delivered ✓`
        : w.attachedTo ? `✦ ${wdef.name} coupled`
        : `✦ ${wdef.name} waiting`);
    }
    row.querySelector('.train-systems').textContent = bits.join(' · ');
  }
  updateChips();
  // Lever frame states.
  document.querySelectorAll('#frame-levers .lever-group').forEach((group, i) => {
    const lever = level.levers[i];
    group.querySelector('.points-btn .lever-state').textContent =
      `${level.routes[lever.node][state.points[i]]} · ${state.points[i] + 1} of ${level.routes[lever.node].length}`;
    const sigBtn = group.querySelector('.signal-btn');
    sigBtn.querySelector('.lever-state').textContent = state.signals[i] ? 'Clear ●' : 'Danger ●';
    sigBtn.classList.toggle('signal-clear', state.signals[i]);
    sigBtn.classList.toggle('signal-danger', !state.signals[i]);
  });
  // Semaphore arms: danger = horizontal, clear = raised 45°.
  semaphoreMeshes.forEach((sem, i) => {
    if (!sem) return;
    sem.userData.targetArm = state.signals[i] ? -0.78 : 0;
    sem.userData.lampDot.material.color.set(state.signals[i] ? 0x51e07a : 0xff5040);
    sem.userData.lampDot.material.emissive.set(state.signals[i] ? 0x1fae4e : 0xd92c1c);
  });
  // Ground lever stands tilt with the points; disc pointers aim
  // down the standing route.
  leverStandMeshes.forEach((stand, i) => {
    if (!stand) return;
    const n = level.routes[level.levers[i].node].length;
    stand.userData.targetTilt = n > 1 ? -0.55 + (state.points[i] / (n - 1)) * 1.1 : 0;
  });
  discMeshes.forEach((disc, i) => {
    if (!disc) return;
    const node = level.nodes[level.levers[i].node];
    const out = level.nodes[level.next[level.levers[i].node][state.points[i]]];
    disc.userData.targetRot = -Math.atan2(out.z - node.z, out.x - node.x);
  });
}

// ---------------- actions + feedback ----------------
function frameBtn(lever, kind) {
  const group = document.querySelectorAll('#frame-levers .lever-group')[lever];
  return group ? group.querySelector(kind === 'flip' ? '.points-btn' : '.signal-btn') : null;
}
function doAction(action) {
  if (screen !== 'playing') return { ok: false };
  ensureAudio();
  const prevSignals = [...state.signals];
  const result = applyAction(level, state, action);
  if (!result.ok) {
    const kind = denialKind(result.denial);
    noteFeedback('denied');
    toast(result.denial, 4200, kind); // denials must stay readable — never silent
    sfx.denied(kind); shake(kind === 'buffer' ? 0.3 : 0.16); flash(true);
    // The refused control itself flinches, so the eye lands on it.
    if (action.type === 'flip' || action.type === 'signal') {
      pulse(frameBtn(action.lever, action.type), 'denied-shake');
    } else if (action.type === 'advance') {
      pulse($(`register-${action.train}`), 'denied-shake');
    }
    updateHud();
    return result;
  }
  state = result.state;
  for (const ev of result.events) {
    noteFeedback(ev.type);
    if (ev.type === 'flip') {
      sfx.lever(); shake(0.05);
      pulse(frameBtn(ev.lever, 'flip'));
      const node = level.nodes[level.levers[ev.lever].node];
      pop(`→ ${ev.route}`, new THREE.Vector3(node.x, 2.3, node.z), '#f7efdb', 'pop-small');
      const stand = leverStandMeshes[ev.lever];
      if (stand) puff(stand.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 3, 0.5);
      if (prevSignals[ev.lever]) {
        // Interlocking made audible: the clear signal drops.
        noteFeedback('danger'); sfx.danger();
        const sem = semaphoreMeshes[ev.lever];
        if (sem) pop('Danger ●', sem.position.clone().add(new THREE.Vector3(0, 3.5, 0)), '#ff9a7a', 'pop-small');
        toast(`Points set for ${ev.route} — signal back to danger.`, 1900, 'danger');
      } else {
        toast(`Points set for ${ev.route}.`, 1500);
      }
    } else if (ev.type === 'signal') {
      sfx.signal();
      pulse(frameBtn(ev.lever, 'signal'));
      const sem = semaphoreMeshes[ev.lever];
      if (sem) {
        sem.userData.lampPulse = 1;
        pop('Clear ●', sem.position.clone().add(new THREE.Vector3(0, 3.5, 0)), '#8fe3a8', 'pop-small');
      }
    } else if (ev.type === 'advance') {
      sfx.chuff(); sfx.clank();
      const tm = trainMeshes.get(ev.train);
      const from = level.nodes[ev.from]; const to = level.nodes[ev.to];
      tm.fromPos.copy(tm.group.position);
      tm.toPos.set(to.x, 0.28, to.z);
      tm.fromHeading = tm.heading;
      // Drawing out of a siding the engine runs backwards, still
      // facing into the siding — heading holds (M4 shunt).
      tm.toHeading = ev.drawingOut ? tm.heading
        : Math.atan2(to.z - from.z, to.x - from.x);
      // Shortest turn.
      while (tm.toHeading - tm.fromHeading > Math.PI) tm.toHeading -= Math.PI * 2;
      while (tm.toHeading - tm.fromHeading < -Math.PI) tm.toHeading += Math.PI * 2;
      tm.t = 0;
      puff(chimneyWorld(tm), 8);
      selectedTrain = ev.train;
      pulse($(`register-${ev.train}`));
      // The signal returns to danger behind the departing train.
      const leftLever = level.levers.findIndex((l) => l.node === ev.from);
      if (leftLever >= 0) {
        noteFeedback('danger'); sfx.danger();
        const sem = semaphoreMeshes[leftLever];
        if (sem) pop('Danger ●', sem.position.clone().add(new THREE.Vector3(0, 3.5, 0)), '#ff9a7a', 'pop-small');
      }
    } else if (ev.type === 'berth') {
      sfx.berth(); sfx.stamp(); flash(); shake(0.12);
      const tm = trainMeshes.get(ev.train);
      const def = level.trains.find((t) => t.id === ev.train);
      pop(`+300 · ${def.name} berthed!`, tm.group.position.clone().add(new THREE.Vector3(0, 2.6, 0)));
      puff(chimneyWorld(tm), 14, 0.6);
      pulse($('hud-berthed')); pulse($(`register-${ev.train}`), 'stamp');
    } else if (ev.type === 'turned') {
      sfx.turned();
      const def = level.trains.find((t) => t.id === ev.train);
      const tm = trainMeshes.get(ev.train);
      if (tm) pop('Turned ✓', tm.group.position.clone().add(new THREE.Vector3(0, 2.6, 0)), '#e8bc62');
      toast(`The ${def.name} is turned — now draw it into its berth.`, 2400);
    } else if (ev.type === 'couple' || ev.type === 'deliver') {
      sfx.berth(); sfx.clank(); shake(0.08);
      const tm = trainMeshes.get(ev.train);
      const wdef = (level.wagons || []).find((w) => w.id === ev.wagon);
      const def = level.trains.find((t) => t.id === ev.train);
      if (tm) pop(ev.type === 'couple' ? 'Coupled ✦' : '+150 · Delivered ✦',
        tm.group.position.clone().add(new THREE.Vector3(0, 2.6, 0)), '#e8bc62');
      if (ev.type === 'couple') {
        // The wagon mesh joins the train, trailing behind its van.
        const mesh = wagonMeshes.get(ev.wagon);
        if (mesh && tm) {
          tm.group.add(mesh);
          mesh.position.set(-4.45, 0, 0);
          mesh.rotation.set(0, 0, 0);
        }
        toast(`${wdef.name} coupled to the ${def.name} — set the points for the road ahead, then tap Advance to draw out.`, 3400);
        pulse($('chip-coupling'), 'stamp');
      } else {
        toast(`${wdef.name} delivered behind the ${def.name}. +150`, 2600);
        pulse($('chip-coupling'), 'stamp');
      }
    } else if (ev.type === 'drawnOut') {
      sfx.turned();
      const def = level.trains.find((t) => t.id === ev.train);
      toast(`The ${def.name} is drawn out — clear the signal when the road ahead stands set.`, 2800);
    }
  }
  updateHud();
  pulse($('hud-clock'));
  const left = level.budget - state.turn;
  if (state.status === 'playing' && left <= 3 && left > 0) sfx.clockWarn();
  // Depth warnings (M4): one shot each, named, never an oracle.
  if (state.status === 'playing' && level.express && !warnedExpress) {
    const ex = state.trains.find((t) => t.id === level.express.trainId);
    const exLeft = level.express.byTurn - state.turn;
    if (ex && !ex.berthed && exLeft <= 5 && exLeft > 0) {
      warnedExpress = true;
      const def = level.trains.find((t) => t.id === ex.id);
      sfx.clockWarn();
      toast(`Express: the ${def.name} must berth within ${exLeft} turns.`, 3000, 'danger');
      pulse($('chip-express'), 'denied-shake');
    }
  }
  if (state.status === 'playing' && state.coalLeft) {
    for (const [id, blocks] of Object.entries(state.coalLeft)) {
      const t = state.trains.find((x) => x.id === id);
      if (t && !t.berthed && blocks <= 3 && blocks > 0 && !warnedCoal.has(id)) {
        warnedCoal.add(id);
        const def = level.trains.find((x) => x.id === id);
        sfx.clockWarn();
        toast(`Coal low: the ${def.name} has ${blocks} blocks left.`, 3000, 'danger');
        pulse($('chip-coal'), 'denied-shake');
      }
    }
  }
  if (state.status === 'won') setTimeout(onWin, 650);
  else if (state.status === 'lost') setTimeout(onLose, 650);
  return result;
}
function onWin() {
  const score = scoreFor(level, state);
  const rank = rankFor(level, state);
  const prev = save.best[level.id];
  if (!prev || score > prev.score) save.best[level.id] = { score, rank, turns: state.turn };
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, level.id + 1));
  persist();
  $('complete-title').textContent = 'The yard is clear';
  $('complete-rank').textContent = rank;
  $('complete-line').textContent =
    `Every train berthed in ${state.turn} turns (par ${level.par}, timetable ${level.budget}). ` +
    (rank === 'S' ? 'The inspector himself could not have worked it cleaner.' :
     rank === 'A' ? 'A tidy piece of signalling.' : 'Berthed, if a little breathless.');
  $('complete-score').textContent = `${score} pts · best ${save.best[level.id].score} pts`;
  $('btn-next').textContent = 'Next yard';
  $('btn-next').classList.toggle('hidden', level.id >= LEVELS.length);
  sfx.win(); sfx.whistle(); flash();
  for (const tm of trainMeshes.values()) puff(chimneyWorld(tm), 12, 0.7);
  showScreen('complete');
  $(level.id < LEVELS.length ? 'btn-next' : 'btn-replay').focus();
}
function onLose() {
  $('gameover-title').textContent = state.loseReason === 'express'
    ? 'The express is missed' : 'The timetable is missed';
  const exDef = level.express &&
    level.trains.find((t) => t.id === level.express.trainId);
  $('gameover-line').textContent = state.loseReason === 'express' && exDef
    ? `The ${exDef.name} had to berth by turn ${level.express.byTurn}. ` +
      `${berthedCount(state)} of ${level.trains.length} trains berthed. Work it fresh — the express jumps the queue.`
    : `${berthedCount(state)} of ${level.trains.length} trains berthed in ${state.turn} turns. ` +
      'The yard resets with the next roster — work it fresh.';
  $('gameover-score').textContent = `${scoreFor(level, state)} pts`;
  sfx.lose(); shake(0.3);
  duskTarget = 1; // night falls on the missed timetable
  showScreen('gameover');
  $('btn-retry').focus();
}

// ---------------- input ----------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (ev) => {
  ensureAudio();
  if (screen !== 'playing') return;
  pointer.x = (ev.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(ev.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(yardGroup.children, true);
  for (const hit of hits) {
    const u = hit.object.userData;
    if (u.trainId) { selectedTrain = u.trainId; doAction({ type: 'advance', train: u.trainId }); return; }
    if (u.pointsLever !== undefined) { doAction({ type: 'flip', lever: u.pointsLever }); return; }
    if (u.signalLever !== undefined) { doAction({ type: 'signal', lever: u.signalLever }); return; }
  }
});
window.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();
  if (key === 'escape') {
    if (screen === 'playing') { showScreen('paused'); $('btn-resume').focus(); }
    else if (screen === 'paused') showScreen('playing');
    return;
  }
  if (screen !== 'playing') return;
  ensureAudio();
  if (key === 'q') doAction({ type: 'flip', lever: 0 });
  else if (key === 'w' && level.levers[1]) doAction({ type: 'flip', lever: 1 });
  else if (key === 'a') doAction({ type: 'signal', lever: 0 });
  else if (key === 'e' && level.levers[2]) doAction({ type: 'flip', lever: 2 });
  else if (key === 's' && level.levers[1]) doAction({ type: 'signal', lever: 1 });
  else if (key === 'd' && level.levers[2]) doAction({ type: 'signal', lever: 2 });
  else if (key === 'r') startLevel(level.id, { restart: true });
  else if (key >= '1' && key <= '3') {
    const def = level.trains[Number(key) - 1];
    if (def) { selectedTrain = def.id; doAction({ type: 'advance', train: def.id }); }
  } else if (key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
    ev.preventDefault();
    const ids = level.trains.map((t) => t.id);
    const dir = key === 'arrowleft' ? -1 : 1;
    selectedTrain = ids[(ids.indexOf(selectedTrain) + dir + ids.length) % ids.length];
    noteFeedback('select'); sfx.tick(); updateHud();
  } else if (key === 'enter' || key === ' ') {
    if (document.activeElement && document.activeElement.tagName === 'BUTTON' &&
        document.activeElement.closest('#frame, #register')) return; // let the button fire
    ev.preventDefault();
    doAction({ type: 'advance', train: selectedTrain });
  }
});

// Buttons / screens wiring.
function wire(id, fn) { $(id).addEventListener('click', () => { ensureAudio(); fn(); }); }
wire('btn-play', () => {
  sfx.tick();
  const next = LEVELS.find((l) => l.id <= save.unlocked && !save.best[l.id]) || LEVELS[0];
  startLevel(next.id);
});
wire('btn-how', () => { sfx.tick(); $('screen-how').classList.add('open'); $('btn-how-back').focus(); });
wire('btn-how-back', () => { sfx.tick(); $('screen-how').classList.remove('open'); });
wire('btn-settings', () => { sfx.tick(); $('screen-settings').classList.add('open'); $('btn-settings-back').focus(); });
wire('btn-settings-back', () => { sfx.tick(); $('screen-settings').classList.remove('open'); });
function toggleMute() {
  save.muted = !save.muted; persist();
  if (masterGain) masterGain.gain.value = save.muted ? 0 : 0.9;
  $('btn-mute').textContent = save.muted ? 'Sound: off' : 'Sound: on';
  $('btn-mute-hud').textContent = save.muted ? '✕' : '♪';
  if (!save.muted) sfx.tick();
}
wire('btn-mute', toggleMute);
wire('btn-mute-hud', toggleMute);
wire('btn-pause', () => { if (screen === 'playing') { showScreen('paused'); $('btn-resume').focus(); } });
wire('btn-resume', () => showScreen('playing'));
wire('btn-restart-pause', () => startLevel(level.id, { restart: true }));
wire('btn-quit-pause', () => { buildYard(LEVELS[0]); level = LEVELS[0]; state = createGame(level); duskTarget = 0.1; updateHud(); showScreen('menu'); });
wire('btn-next', () => { if (level.id < LEVELS.length) startLevel(level.id + 1); else showScreen('menu'); });
wire('btn-replay', () => startLevel(level.id, { restart: true }));
wire('btn-menu-complete', () => { duskTarget = 0.1; showScreen('menu'); });
wire('btn-retry', () => startLevel(level.id, { restart: true }));
wire('btn-menu-gameover', () => { duskTarget = 0.1; showScreen('menu'); });
for (const kind of ['coal', 'express', 'coupling']) {
  wire(`chip-${kind}`, () => {
    noteFeedback('select');
    sfx.tick();
    toast(chipState(kind).explain, 3600, 'info');
  });
}
// Settings toggles.
function applySettings() {
  $('set-shake').checked = save.settings.shake;
  $('set-flash').checked = save.settings.flash;
  $('set-music').checked = save.settings.music;
  $('set-text').checked = save.settings.text;
  $('set-contrast').checked = save.settings.contrast;
  document.body.classList.toggle('large-text', save.settings.text);
  document.body.classList.toggle('contrast', save.settings.contrast);
  $('btn-mute').textContent = save.muted ? 'Sound: off' : 'Sound: on';
  $('btn-mute-hud').textContent = save.muted ? '✕' : '♪';
}
for (const [id, key] of [['set-shake', 'shake'], ['set-flash', 'flash'], ['set-music', 'music'],
                         ['set-text', 'text'], ['set-contrast', 'contrast']]) {
  $(id).addEventListener('change', (ev) => {
    save.settings[key] = ev.target.checked; persist(); applySettings();
    if (key === 'music' && ev.target.checked) { ensureAudio(); startMusic(); }
  });
}
// Hover tick on menu buttons (small-tier feedback).
document.querySelectorAll('.btn, .yard-card').forEach((el) => {
  el.addEventListener('mouseenter', () => { if (audioCtx && !save.muted) sfx.tick(); });
});

// ---------------- resize / camera ----------------
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);

// ---------------- main loop ----------------
const clock = new THREE.Clock();
let elapsed = 0; let idlePuffAt = 0;
function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  elapsed += dt;
  // Camera: aspect-aware fit so the yard fills the frame at every
  // size (M5) + trauma shake (visual only). Landscape offsets the
  // yard right/up clear of the register and lever frame.
  const portrait = window.innerWidth < window.innerHeight;
  const aspect = window.innerWidth / window.innerHeight;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distForWidth = (camSpanX / 2 + 2.6) / (tanHalf * aspect);
  const distForHeight = ((camSpanZ + 9) * 0.30 + 1.2) / tanHalf;
  let dist = Math.max(distForWidth, distForHeight, camSpanX * 0.92 + 2, 15);
  if (!portrait) dist *= 1.06;
  if (screen === 'menu') dist *= 1.3;
  const elev = screen === 'menu' ? 0.36 : portrait ? 0.46 : 0.54;
  trauma = Math.max(0, trauma - dt * 1.7);
  const shakeAmp = trauma * trauma * 0.55;
  const lookX = camTarget.x - (portrait || screen === 'menu' ? 0 : 2.6);
  const lookZ = camTarget.z + (screen === 'menu' ? -1.2 : portrait ? 2.6 : 0.5);
  camera.position.set(
    lookX + (Math.random() - 0.5) * shakeAmp,
    dist * elev + Math.sin(elapsed * 0.14) * 0.3 + (Math.random() - 0.5) * shakeAmp,
    lookZ + dist * 0.80);
  camera.lookAt(lookX, 0.3, lookZ - 1.0);
  // Clouds drift; lamps breathe.
  for (const cloud of clouds) {
    cloud.position.x += dt * 0.45;
    if (cloud.position.x > 85) cloud.position.x = -85;
  }
  duskNow += (duskTarget - duskNow) * Math.min(1, rawDt * 1.6);
  applyDusk(duskNow);
  lampLight.intensity = lampBase + Math.sin(elapsed * 7.3) * 2.4 + Math.sin(elapsed * 13.7) * 1.4;
  // Score counts up to its target instead of teleporting.
  if (scoreShown !== scoreTarget) {
    // Real elapsed time, not clamped dt: the count must land in
    // under a second even when rendering is slow.
    const step = Math.sign(scoreTarget - scoreShown) *
      Math.max(1, Math.ceil(Math.abs(scoreTarget - scoreShown) * rawDt * 5));
    scoreShown += Math.abs(step) > Math.abs(scoreTarget - scoreShown)
      ? scoreTarget - scoreShown : step;
    $('hud-score').textContent = `${scoreShown} pts`;
  }
  // Trains tween between blocks, wheels turning, gentle bob.
  for (const tm of trainMeshes.values()) {
    if (tm.t < 1) {
      tm.t = Math.min(1, tm.t + dt / 0.42);
      const e = 1 - Math.pow(1 - tm.t, 3);
      tm.group.position.lerpVectors(tm.fromPos, tm.toPos, e);
      tm.group.position.y = 0.28 + Math.sin(tm.t * Math.PI) * 0.035;
      tm.heading = lerp(tm.fromHeading, tm.toHeading, e);
      for (const w of tm.group.userData.wheels) w.rotation.y -= dt * 9;
      if (Math.random() < 0.5) puff(chimneyWorld(tm), 1, 0.15);
    }
    tm.group.rotation.y = -tm.heading;
  }
  // Idle steam wisps keep the menu yard alive; berthed engines
  // simmer gently, engines on the road breathe harder.
  if (elapsed > idlePuffAt) {
    idlePuffAt = elapsed + 0.85;
    const tms = [...trainMeshes.values()];
    if (tms.length) {
      const tm = tms[Math.floor(elapsed) % tms.length];
      const st = state.trains.find((t) => t.id === tm.def.id);
      puff(chimneyWorld(tm), st && st.berthed ? 1 : 2, 0.2);
    }
  }
  // Semaphore arms ease to their state; spectacle lamps pulse on clear.
  for (const sem of semaphoreMeshes) {
    if (!sem) continue;
    const pivot = sem.userData.armPivot;
    const target = sem.userData.targetArm ?? 0;
    pivot.rotation.z += (target - pivot.rotation.z) * Math.min(1, dt * 7);
    sem.userData.lampPulse = Math.max(0, (sem.userData.lampPulse || 0) - dt * 2.2);
    sem.userData.lampDot.scale.setScalar(1 + sem.userData.lampPulse * 1.6);
  }
  // Ground levers swing, points discs turn to the standing route.
  for (const stand of leverStandMeshes) {
    if (!stand) continue;
    const pivot = stand.userData.pivot;
    pivot.rotation.z += (stand.userData.targetTilt - pivot.rotation.z) * Math.min(1, dt * 8);
  }
  for (const disc of discMeshes) {
    if (!disc) continue;
    let diff = disc.userData.targetRot - disc.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    disc.rotation.y += diff * Math.min(1, dt * 8);
  }
  // Selection ring follows the selected train.
  const sel = trainMeshes.get(selectedTrain);
  if (ringMesh && sel && screen === 'playing') {
    ringMesh.visible = true;
    ringMesh.position.set(sel.group.position.x, 0.3, sel.group.position.z);
    const pulse = 1 + Math.sin(elapsed * 4.2) * 0.06;
    ringMesh.scale.set(pulse, pulse, 1);
    markerMesh.visible = true;
    markerMesh.position.set(sel.group.position.x,
      3.05 + Math.sin(elapsed * 3.1) * 0.16, sel.group.position.z);
    markerMesh.rotation.y = elapsed * 1.4;
  } else {
    if (ringMesh) ringMesh.visible = false;
    if (markerMesh) markerMesh.visible = false;
  }
  updateSteam(dt);
  renderer.render(scene, camera);
}

// ---------------- boot + debug hook (no oracle) ----------------
applySettings();
buildYard(LEVELS[0]);
buildRegister(); buildFrame(); updateHud();
showScreen('menu');
animate();
const deepLevel = Number(params.get('level') || params.get('yard') || 0);
if (deepLevel >= 1 && deepLevel <= LEVELS.length) startLevel(deepLevel);

window.__signalbox = {
  version: VERSION,
  info: () => ({
    version: VERSION,
    screen,
    levelId: level.id,
    turn: state.turn,
    budget: level.budget,
    par: level.par,
    status: state.status,
    score: scoreFor(level, state),
    points: [...state.points],
    signals: [...state.signals],
    routes: level.levers.map((l, i) => level.routes[l.node][state.points[i]]),
    trains: state.trains.map((t) => ({ id: t.id, at: t.at, berthed: t.berthed, drawingOut: !!t.drawingOut })),
    coalLeft: state.coalLeft ? { ...state.coalLeft } : null,
    express: level.express ? { ...level.express } : null,
    wagons: state.wagons.map((w) => ({ ...w })),
    berthed: berthedCount(state),
    selected: selectedTrain,
    dusk: Number(duskNow.toFixed(3)),
    duskTarget: Number(duskTarget.toFixed(3)),
    musicLift,
    feedback: { ...feedbackCounts },
    lastFeedback,
    unlocked: save.unlocked,
  }),
  startLevel: (id) => startLevel(id),
  flip: (lever) => doAction({ type: 'flip', lever }),
  signal: (lever) => doAction({ type: 'signal', lever }),
  advance: (train) => doAction({ type: 'advance', train }),
  act: (action) => doAction(action),
};
