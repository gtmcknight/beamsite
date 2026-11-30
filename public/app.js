// Beamsite: every page view on your site, as a beam out of your home to the visitor, on a globe drawn onto real
// photos of the Sphere in Las Vegas so it looks like it's playing there (it isn't really there). From taylor.fyi/live. The light follows the sun in Las Vegas:
// day photos by day, night photos by night, dusk in between.
//
// How the globe sits on a photo: each photo has the dome's outline fitted to a circle (plates.json: centre and
// radius in the photo's pixels), and a camera is placed so a sphere of radius 1 lands exactly on that circle, from
// about as far and as high as the photographer stood. Everything is drawn into that sphere (an LED screen can't
// show anything off its surface), then laid over the photo, under whatever stands in front of the dome (the
// photo's -front.png mask), with the glow and grain a camera would add.
import * as THREE from './vendor/three-0.170.0.module.min.js';

const P = new URLSearchParams(location.search);
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// your site: its name, its address and where the beams start (the Worker's variables, at api/config)
const CFG = await fetch('api/config').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const SITE = CFG.site || location.hostname, SITE_URL = CFG.url || '/';
document.getElementById('site').textContent = SITE;
{ const a = document.querySelector('#cta a'); a.href = SITE_URL; a.textContent = `Open ${SITE}`; }
// (not set up yet: its site is still example.com, so no page can report a visit. The foot of the column says what to do)
if (CFG.setup) document.getElementById('cta').textContent = 'Not set up yet: put your site’s address in wrangler.jsonc (see the README’s step 2).';
performance.mark('live:start');
// Images are decoded off the page's thread (createImageBitmap), so a big one never stalls the page or a frame: flipped
// and left unconverted here the way three.js would have uploaded them. Chromium only, where it's been checked; the
// others load them as before.
const BITMAP = typeof createImageBitmap === 'function' && !!navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
// (flip: false for a sheet whose rows read top down, as its shader takes them)
function texture(u, set, flip = true) {
  const t = new THREE.Texture(); t.colorSpace = THREE.NoColorSpace; t.flipY = flip; set?.(t);
  if (!BITMAP) return new Promise((ok, no) => new THREE.ImageLoader().load(u, (img) => { t.image = img; t.needsUpdate = true; ok(t); }, undefined, no));
  return fetch(u).then((r) => { if (!r.ok) throw new Error(`${r.status} ${u}`); return r.blob(); })
    .then((b) => createImageBitmap(b, { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((img) => { t.image = img; t.flipY = false; t.onUpdate = letGo; t.needsUpdate = true; return t; });
}
// (once on the graphics chip, a decoded copy isn't needed: let it go, rather than hold every photo twice)
function letGo(t) { t.onUpdate = null; t.image?.close?.(); }
const STREAM = P.has('stream'), DEMO = LOCAL && P.has('demo'), RAW = LOCAL && P.has('raw'); // (made-up views only ever on this machine)
if (STREAM) document.documentElement.classList.add('stream');
const HOME = CFG.home || [40.68, -73.94]; // every beam starts here (HOME_LAT and HOME_LON; Brooklyn, if they're unset)
const VEGAS = [36.1147, -115.1728];
const R = 1.006; // the drawn dome, a hair over the fitted outline so none of the photo's own picture shows at the rim
const CUT = -0.24; // the screen stops this far below the dome's centre (radius 1); the building's base is under it

// the shots: which photo, where the camera stood (tilt: degrees above the dome's centre, dist: in dome radii) and
// how long the shot holds. By day the day ones, by night the night ones.
const SHOTS = {
// traffic: the shot has roads with cars driving them (see Traffic below).
// credit: the photo's (it goes on the share card, which leaves the site). orig: the colour the dome was showing in the photo (the roofs round it are lit by it). cut: where the screen ends in that photo; grow: a touch over the fitted outline where the photo's own picture peeks out
  'night-close': { tilt: 3.5, dist: 9.6, hold: 42, night: true, cut: CUT, orig: [0.62, 0.66, 0.76], credit: 'Cory Doctorow, CC BY-SA 2.0' },
  'night-wide': { tilt: 13, dist: 22, hold: 24, night: true, cut: -0.34, orig: [0.95, 0.82, 0.3], credit: 'Nigel Hoult, CC BY 2.0' },
  'day-aerial': { tilt: 14, dist: 8, hold: 36, night: false, cut: -0.45, grow: 1.004, orig: [1, 1, 1], traffic: true, credit: 'zenm, CC BY 2.0' },
  'day-street': { tilt: -2, dist: 2.6, hold: 26, night: false, cut: -0.5, orig: [1, 1, 1], credit: 'Y2kcrazyjoker4, CC BY 4.0' },
};

// ---------------------------------------------------------------- stage, clock, ticker
const stage = document.getElementById('stage');
// (the stage itself is fitted by index.html's fitStage, which runs before the first paint)
function fit() { fitStage(); resize(); }
addEventListener('resize', fit);

const clock = document.getElementById('clock');
const fmt = (() => { try { return new Intl.DateTimeFormat('en-US', { timeZone: CFG.zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); } catch { return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); } })();
function tick() { clock.textContent = fmt.format(new Date()); } // (the time where "today" is counted: TIME_ZONE)
tick(); setInterval(tick, 5000);

const dialog = document.getElementById('dialog');
document.getElementById('about').onclick = (e) => { e.preventDefault(); dialog.classList.add('open'); };
document.getElementById('close').onclick = () => dialog.classList.remove('open');
dialog.onclick = (e) => { if (e.target === dialog) dialog.classList.remove('open'); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') dialog.classList.remove('open'); });

// ---------------------------------------------------------------- the sun
// Sun position (a short form of the NOAA/Astronomical Almanac formulas, good to a fraction of a degree)
function sun(ms) {
  const rad = Math.PI / 180, d = ms / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const lonSub = ((ra / rad - gmst * 15 + 540) % 360) - 180; // where it's overhead
  const ha = (gmst * 15 + VEGAS[1]) * rad - ra;
  const elev = Math.asin(Math.sin(VEGAS[0] * rad) * Math.sin(dec) + Math.cos(VEGAS[0] * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  return { elev, lat: dec / rad, lon: lonSub };
}

// (?elev=N pins the sun's height, ?shot=name one shot: for looking at the light and the fit locally)
const CARS_NOW = LOCAL && P.has('cars'); // (?cars: don't wait for a car; see the traffic notes)
const sunNow = () => { const s = sun(Date.now()); if (P.has('elev')) s.elev = Number(P.get('elev')); return s; };
// a shot's photo and mask, fetched the first time they're wanted: the first shot's straight away, the other of its
// time of day after the first frame, the other two only when the sun says so
const plateTex = (t) => { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; };
for (const [k, s] of Object.entries(SHOTS)) s.load = () => (s.ready ??= Promise.all([texture(`plates/${k}.jpg`, plateTex), texture(`plates/${k}-front.png`, plateTex)]));
const night0 = sunNow().elev < -4;
SHOTS[SHOTS[P.get('shot')] ? P.get('shot') : Object.keys(SHOTS).find((k) => SHOTS[k].night === night0)].load();

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // (everything here is in display values, no conversions)
renderer.autoClear = false;
renderer.debug.checkShaderErrors = LOCAL; // (asking a shader how it went waits for it to finish: only here, where it's worth it)
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 2000); });

const quadGeo = new THREE.PlaneGeometry(2, 2);
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const PASSES = []; // (every full-frame pass, for compiling them all before the first frame)
function pass(fragmentShader, uniforms) {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader, depthTest: false, depthWrite: false });
  const s = new THREE.Scene(); s.add(new THREE.Mesh(quadGeo, m)); const p = { m, s, u: m.uniforms }; PASSES.push(p); return p;
}
const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
function rt(w, h, opts = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace, ...opts }); }

let W = 1320, H = 932, sphereRT, b = [];
function resize() {
  const s = Number(stage.dataset.s || 1), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const box = document.getElementById('shot');
  W = Math.round(box.offsetWidth * Math.max(s * dpr, 1)); H = Math.round(box.offsetHeight * Math.max(s * dpr, 1));
  W = Math.min(W, 2640); H = Math.min(H, 1864);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  sphereRT?.dispose(); b.forEach((x) => x.dispose());
  sphereRT = rt(Math.round(W * 0.85), Math.round(H * 0.85), { samples: 4 }); // a touch soft, like the photo
  b = [rt(W >> 1, H >> 1), rt(W >> 1, H >> 1), rt(W >> 2, H >> 2), rt(W >> 2, H >> 2), rt(W >> 3, H >> 3), rt(W >> 3, H >> 3)];
}

// ---------------------------------------------------------------- the globe's surface: coastlines and a graticule
const COLORS = { navyNight: [0.012, 0.013, 0.05], navyDay: [0.02, 0.024, 0.08] };
async function drawSurface() {
  const cw = 4096, ch = 2048, c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  const X = (lon) => ((lon + 180) / 360) * cw, Y = (lat) => ((90 - lat) / 180) * ch;
  g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
  const lines = await fetch('coast.json').then((r) => r.json());
  const stroke = (style, width, blur) => {
    g.strokeStyle = style; g.lineWidth = width; g.shadowColor = style; g.shadowBlur = blur; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const l of lines) {
      g.beginPath();
      for (let i = 0; i < l.length; i += 2) {
        const x = X(l[i]), y = Y(l[i + 1]);
        if (i && Math.abs(l[i] - l[i - 2]) > 180) g.moveTo(x, y); else if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
  };
  stroke('rgba(130,90,255,0.28)', 3.5, 6); // the glow
  g.shadowBlur = 0;
  stroke('rgba(214,200,255,0.9)', 1.5, 0); // the line
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

// shared by everything on the dome: where the screen is (in the world: the dome is radius 1 at the origin)
const DOME_GLSL = /* glsl */`
uniform float uCut;
// whether a point shows on the screen: 1 in front, 0 behind the globe or off the screen
float onScreen(vec3 world) {
  vec3 ro = cameraPosition, rd = normalize(world - ro);
  float tp = length(world - ro), bb = dot(ro, rd), cc = dot(ro, ro) - ${(R * R).toFixed(6)}, disc = bb * bb - cc;
  if (disc < 0.) return 0.;
  float tn = -bb - sqrt(disc);
  vec3 hit = ro + rd * tn;
  if (hit.y < uCut) return 0.;
  return tp > tn + 0.004 ? 0. : 1.; // (behind the globe: out of sight)
}`;

const earth = new THREE.Group(); // spun and tipped: the globe's own turning, separate from the dome
const scene = new THREE.Scene(); scene.add(earth);
const uni = { uTime: { value: 0 }, uCut: { value: CUT }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uRes: { value: new THREE.Vector2(1, 1) }, uRim: { value: 1 } };

function surface(tex) {
  const geo = new THREE.SphereGeometry(R, 192, 128);
  const vs = /* glsl */`varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
    void main(){ vObj = position; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vN = normalize(mat3(modelMatrix) * position); gl_Position = projectionMatrix * viewMatrix * w; }`;
  const common = /* glsl */`uniform sampler2D uTex; uniform vec3 uSun; varying vec3 vObj; varying vec3 vWorld; varying vec3 vN;
    vec3 surf(vec3 p){ p = normalize(p); float lat = asin(clamp(p.y, -1., 1.)), lon = atan(p.x, p.z);
      return texture2D(uTex, vec2(lon / 6.2831853 + .5, lat / 3.1415927 + .5)).rgb; }`;
  // the front: deep navy (a shade lighter where it's day on the globe), the coastlines over it, darker toward the rim
  const front = new THREE.ShaderMaterial({
    uniforms: { ...uni, uTex: { value: tex } }, vertexShader: vs,
    fragmentShader: common + /* glsl */`uniform float uCut; uniform float uRim;
      void main(){ if (vWorld.y < uCut) discard;
        vec3 n = normalize(vObj); float day = smoothstep(-.08, .3, dot(n, uSun));
        vec3 base = mix(vec3(${COLORS.navyNight}), vec3(${COLORS.navyDay}), day);
        vec3 c = base + surf(vObj) * (.8 + .2 * day);
        float facing = clamp(dot(normalize(vN), normalize(cameraPosition - vWorld)), 0., 1.);
        c *= mix(.7, 1., pow(facing, .45));
        c += vec3(.2, .12, .58) * pow(1. - facing, 4.) * .55 * uRim; // the air at the limb (fainter in daylight)
        gl_FragColor = vec4(c, 1.); }`,
  });
  const f = new THREE.Mesh(geo, front); f.renderOrder = 0;
  earth.add(f);
}

// ---------------------------------------------------------------- arcs: the page beamed out of Brooklyn to each visitor
const flyTime = (ang) => 1.3 + 1.9 * (ang / Math.PI); // seconds in the air, by how far (the shader's own sum below)
const MAX_ARCS = 1600, SEG = 64;
const BEAM = [0.93, 0.9, 1]; // every beam the one colour; what it delivers carries the colour
const toVec = (lat, lon) => { const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180; return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]; };
const HOMEV = toVec(...HOME);
const arcGeo = new THREE.InstancedBufferGeometry();
{
  // (the strip's own coordinates ride in position: x along the arc, 0 to 1, y which side of it)
  const tv = new Float32Array((SEG + 1) * 2 * 3), idx = [];
  for (let i = 0; i <= SEG; i++) { tv.set([i / SEG, -1, 0, i / SEG, 1, 0], i * 6); if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  arcGeo.setAttribute('position', new THREE.BufferAttribute(tv, 3));
  arcGeo.setIndex(idx);
}
const arcA = { aStart: 3, aEnd: 3, aColor: 3, aBorn: 1, aLift: 1 };
for (const [k, n] of Object.entries(arcA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ARCS * n), n); a.setUsage(THREE.DynamicDrawUsage); arcGeo.setAttribute(k, a); }
arcGeo.instanceCount = 0;
const arcMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uWidth: { value: 2.2 } }, ...ADD,
  vertexShader: /* glsl */`
    attribute vec3 aStart; attribute vec3 aEnd; attribute vec3 aColor; attribute float aBorn; attribute float aLift;
    uniform vec2 uRes; uniform float uWidth; uniform float uTime;
    varying vec3 vWorld; varying vec3 vColor; varying float vT; varying float vSide; varying float vAge; varying float vHead; varying float vFly;
    float ANG;
    vec3 arc(float t){
      vec3 p = ANG < 1e-4 ? aStart : (sin((1. - t) * ANG) * aStart + sin(t * ANG) * aEnd) / max(sin(ANG), 1e-4);
      return normalize(p) * ${R.toFixed(4)} * (1. + aLift * sin(3.14159265 * t)); }
    void main(){
      ANG = acos(clamp(dot(aStart, aEnd), -1., 1.));
      vec2 tv = position.xy; float t = tv.x; vT = t; vSide = tv.y; vColor = aColor; vAge = uTime - aBorn;
      vFly = 1.3 + 1.9 * ANG / 3.14159265;
      float k = clamp(vAge / vFly, 0., 1.); vHead = k * k * (3. - 2. * k); // where its head is: eased out of Brooklyn and in to their city
      // the strip is widened in the world, across the arc as seen from the camera, by so many pixels at its distance
      vec3 w = (modelMatrix * vec4(arc(t), 1.)).xyz, w2 = (modelMatrix * vec4(arc(t + .002), 1.)).xyz, w1 = (modelMatrix * vec4(arc(t - .002), 1.)).xyz;
      vec3 along = w2 - w1, view = cameraPosition - w, across = cross(along, view);
      across = across / max(length(across), 1e-9);
      float px = 2. / (projectionMatrix[1][1] * uRes.y) * length(view);
      float hx = (vHead - t) * 9., head = exp(-hx * hx) * (1. - smoothstep(0., .8, vAge - vFly));
      w += across * tv.y * uWidth * .5 * (1. + 2.4 * head) * px;
      vWorld = w;
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: DOME_GLSL + /* glsl */`
    varying vec3 vWorld; varying vec3 vColor; varying float vT; varying float vSide; varying float vAge; varying float vHead; varying float vFly;
    void main(){
      if (vAge < 0. || vT > vHead) discard;
      float s = onScreen(vWorld); if (s == 0.) discard;
      float d = vHead - vT; // how far behind the head
      float flying = 1. - smoothstep(0., .8, vAge - vFly);
      float comet = (exp(-d * d * 260.) * 2.8 + exp(-d * 6.) * .85) * flying;
      float trail = mix(.1, .42, vT) * (1. - smoothstep(vFly + .6, vFly + 4., vAge)); // (its line goes within a few seconds of landing)
      float core = pow(max(0., 1. - abs(vSide)), 1.6);
      vec3 c = (vColor * trail + mix(vColor, vec3(1.), .55) * comet) * core * s;
      gl_FragColor = vec4(c, 0.); }`,
});
const arcs = new THREE.Mesh(arcGeo, arcMat); arcs.frustumCulled = false; arcs.renderOrder = 3; earth.add(arcs);
let arcN = 0;
function addArc(lat, lon, born, seed, live, page, you) {
  const i = arcN % MAX_ARCS, e = toVec(lat, lon), at = arcGeo.attributes;
  const ang = Math.acos(Math.max(-1, Math.min(1, HOMEV[0] * e[0] + HOMEV[1] * e[1] + HOMEV[2] * e[2])));
  at.aStart.array.set(HOMEV, i * 3); at.aEnd.array.set(e, i * 3); at.aColor.array.set(BEAM, i * 3);
  at.aBorn.array[i] = born; at.aLift.array[i] = 0.02 + 0.22 * (ang / Math.PI);
  for (const k of Object.keys(arcA)) { at[k].addUpdateRange(i * at[k].itemSize, at[k].itemSize); at[k].needsUpdate = true; }
  arcN++; arcGeo.instanceCount = Math.min(arcN, MAX_ARCS);
  // a ring where they are as it lands, and their place's light brightens (a visitor's own: two, wider)
  if (live) {
    const land = born + flyTime(ang);
    if (you) { addDot(lat, lon, land, 1.6, seed); addDot(lat, lon, land + 0.45, 1.6, seed); } else addDot(lat, lon, land, 1, seed);
    lamp(lat, lon, 1, land);
  }
}

// ---------------------------------------------------------------- dots: the day's places, and a flash where an arc lands
const MAX_DOTS = 4000;
const dotGeo = new THREE.InstancedBufferGeometry();
dotGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
dotGeo.setIndex([0, 1, 2, 0, 2, 3]);
const dotA = { aAt: 3, aBorn: 1, aSize: 1, aHue: 1 };
for (const [k, n] of Object.entries(dotA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DOTS * n), n); a.setUsage(THREE.DynamicDrawUsage); dotGeo.setAttribute(k, a); }
dotGeo.attributes.aBorn.array.fill(1e9); // (an empty slot is never born)
for (let i = 0; i < MAX_DOTS; i++) dotGeo.attributes.aAt.array[i * 3 + 1] = 1;
const PLACE_SLOTS = 1500;
dotGeo.instanceCount = MAX_DOTS;
const dotMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uPx: { value: 1 } }, ...ADD,
  vertexShader: /* glsl */`
    attribute vec3 aAt; attribute float aBorn; attribute float aSize; attribute float aHue;
    uniform vec2 uRes; uniform float uTime; uniform float uPx;
    varying vec2 vQ; varying vec3 vWorld; varying float vAge; varying float vSize; varying float vHue;
    void main(){ vQ = position.xy; vAge = uTime - aBorn; vSize = aSize; vHue = aHue;
      vec4 w = modelMatrix * vec4(normalize(aAt) * ${(R * 1.001).toFixed(4)}, 1.); vWorld = w.xyz;
      vec4 c = projectionMatrix * viewMatrix * w;
      float ring = aSize > .5 ? (4. + 30. * aSize * clamp(vAge / 1.4, 0., 1.)) : (1.6 + 2.2 * aSize * 2.);
      c.xy += position.xy * ring * uPx / uRes * 2. * c.w;
      gl_Position = c; }`,
  fragmentShader: DOME_GLSL + /* glsl */`
    varying vec2 vQ; varying vec3 vWorld; varying float vAge; varying float vSize; varying float vHue;
    void main(){ if (vAge < 0.) discard; float s = onScreen(vWorld); if (s == 0.) discard;
      float r = length(vQ); if (r > 1.) discard;
      vec3 col = vec3(.85, .78, 1.);
      float a;
      if (vSize > .5) { float k = clamp(vAge / 1.4, 0., 1.); a = (smoothstep(.72, .9, r) - smoothstep(.9, 1., r)) * (1. - k) * 1.6 + exp(-r * r * 9.) * (1. - k) * 1.2; }
      else a = exp(-r * r * 4.) * (.35 + vSize);
      gl_FragColor = vec4(col * a * s, 0.); }`,
});
const dots = new THREE.Mesh(dotGeo, dotMat); dots.frustumCulled = false; dots.renderOrder = 4; earth.add(dots);
let placeN = 0, flashN = 0;
// size: under .5 a place's dot (bigger for busier places); 1 a landing's flash, which passes
function addDot(lat, lon, born, size, seed = Math.random()) {
  const i = size < 0.5 ? placeN++ % PLACE_SLOTS : PLACE_SLOTS + (flashN++ % (MAX_DOTS - PLACE_SLOTS)), at = dotGeo.attributes;
  at.aAt.array.set(toVec(lat, lon), i * 3); at.aBorn.array[i] = born; at.aSize.array[i] = size; at.aHue.array[i] = seed > 0.8 ? 1 : 0;
  for (const k of Object.keys(dotA)) { at[k].addUpdateRange(i * at[k].itemSize, at[k].itemSize); at[k].needsUpdate = true; }
}

// ---------------------------------------------------------------- the day's lights: every visit of the last 24 hours stays
// A warm light where each visit came from, bigger and brighter the more came from there, like a night map of the places
// people opened the site from. A whole day of them, so the dome is never dark. A new visit brightens its place as its
// beam lands (a new place lights up then).
const MAX_LIGHTS = 3000;
const lightGeo = new THREE.InstancedBufferGeometry();
lightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
lightGeo.setIndex([0, 1, 2, 0, 2, 3]);
const lightA = { aAt: 3, aN: 1, aBump: 1 };
for (const [k, n] of Object.entries(lightA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LIGHTS * n), n); a.setUsage(THREE.DynamicDrawUsage); lightGeo.setAttribute(k, a); }
lightGeo.instanceCount = 0;
const lightMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uPx: dotMat.uniforms.uPx }, ...ADD,
  vertexShader: /* glsl */`
    attribute vec3 aAt; attribute float aN; attribute float aBump;
    uniform vec2 uRes; uniform float uTime; uniform float uPx;
    varying vec2 vQ; varying vec3 vWorld; varying float vL; varying float vBump;
    void main(){ vQ = position.xy;
      float b = uTime - aBump, n = b < 0. ? aN - 1. : aN; // (the newest visit counts once its beam is there)
      vL = n < .5 ? -1. : log2(1. + n); vBump = b >= 0. ? exp(-b * 1.4) : 0.;
      vec4 w = modelMatrix * vec4(normalize(aAt) * ${(R * 1.0008).toFixed(4)}, 1.); vWorld = w.xyz;
      vec4 c = projectionMatrix * viewMatrix * w;
      float r = (2.8 + 1.45 * max(vL, 0.)) * (1. + .8 * vBump);
      c.xy += position.xy * r * uPx / uRes * 2. * c.w;
      gl_Position = c; }`,
  fragmentShader: DOME_GLSL + /* glsl */`
    varying vec2 vQ; varying vec3 vWorld; varying float vL; varying float vBump;
    void main(){ if (vL < 0.) discard; float s = onScreen(vWorld); if (s == 0.) discard;
      float r = length(vQ); if (r > 1.) discard;
      float core = exp(-r * r * 14.), halo = exp(-r * r * 3.2) - exp(-3.2);
      float k = .58 + .15 * vL + 1.4 * vBump;
      vec3 col = mix(vec3(1., .72, .4), vec3(1., .94, .84), clamp(core * (.25 + .06 * vL + vBump), 0., 1.));
      gl_FragColor = vec4(col * (core * 1.1 + halo * .3) * k * s, 0.); }`,
});
const lights = new THREE.Mesh(lightGeo, lightMat); lights.frustumCulled = false; lights.renderOrder = 2; earth.add(lights);
const lightIdx = new Map();
// n more visits at a place (to a tenth of a degree, as the room keeps them), counted from `at` (a time on the page's clock)
function lamp(lat, lon, n, at = -1e6) {
  const la = Math.round(lat * 10) / 10, lo = Math.round(lon * 10) / 10, key = `${la},${lo}`, A = lightGeo.attributes;
  let i = lightIdx.get(key);
  if (i == null) {
    if (lightIdx.size >= MAX_LIGHTS) return;
    i = lightIdx.size; lightIdx.set(key, i); A.aAt.array.set(toVec(la, lo), i * 3); A.aN.array[i] = 0;
    A.aAt.addUpdateRange(i * 3, 3); A.aAt.needsUpdate = true; lightGeo.instanceCount = lightIdx.size;
  }
  A.aN.array[i] += n; A.aBump.array[i] = at;
  for (const k of ['aN', 'aBump']) { A[k].addUpdateRange(i, 1); A[k].needsUpdate = true; }
}
function lampsOut() { lightIdx.clear(); lightGeo.instanceCount = 0; }

// ---------------------------------------------------------------- city names, written on the globe beside each visit
const LABELS = 14, LROW = 64, LWIDE = 1024, LABEL_S = 6.5;
const labelCanvas = document.createElement('canvas'); labelCanvas.width = LWIDE; labelCanvas.height = LROW * LABELS;
const labelTex = new THREE.CanvasTexture(labelCanvas); labelTex.colorSpace = THREE.NoColorSpace; labelTex.generateMipmaps = false; labelTex.minFilter = THREE.LinearFilter;
const labelGeo = new THREE.InstancedBufferGeometry();
{ const pg = new THREE.PlaneGeometry(1, 1, 32, 1); labelGeo.setAttribute('position', pg.attributes.position); labelGeo.setIndex(pg.index); }
const labelA = { aAt: 3, aBorn: 1, aRow: 1, aW: 1, aS: 1, aLife: 1 };
for (const [k, n] of Object.entries(labelA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(LABELS * n), n); a.setUsage(THREE.DynamicDrawUsage); labelGeo.setAttribute(k, a); }
labelGeo.attributes.aBorn.array.fill(1e9);
for (let i = 0; i < LABELS; i++) labelGeo.attributes.aAt.array[i * 3 + 2] = 1;
labelGeo.instanceCount = LABELS;
const labelMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uTex: { value: labelTex }, uH: { value: 0.06 } },
  // (over what's under it, with a soft dark edge, so a name reads even on a bright city's light; the layer's alpha left alone)
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: /* glsl */`
    attribute vec3 aAt; attribute float aBorn; attribute float aRow; attribute float aW; attribute float aS; attribute float aLife;
    uniform float uTime; uniform float uH;
    varying vec2 vUv; varying vec3 vWorld; varying float vAge; varying float vX; varying float vLife;
    void main(){
      // laid on the dome's surface beside the place, level with the ground however the globe is turned (so it reads)
      vec3 n = normalize(mat3(modelMatrix) * aAt), e = normalize(cross(vec3(0., 1., 0.), n)), no = cross(n, e);
      float x = position.x + .5, y = position.y, h = uH * aS;
      vec3 p = normalize(n + e * (h * .3 + x * h * aW * ${(LWIDE / LROW).toFixed(1)}) + no * (y * h)) * ${(R * 1.004).toFixed(4)};
      vUv = vec2(x * aW, 1. - (aRow + .5 - y) / ${LABELS.toFixed(1)}); vX = x; vAge = uTime - aBorn; vLife = aLife;
      vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
  fragmentShader: DOME_GLSL + /* glsl */`
    uniform sampler2D uTex; varying vec2 vUv; varying vec3 vWorld; varying float vAge; varying float vX; varying float vLife;
    void main(){
      if (vAge < 0. || vAge > vLife) discard;
      if (onScreen(vWorld) < 1.) discard; // (never read backwards through the globe)
      vec4 t = texture2D(uTex, vUv); float k = step(vX, vAge / .4) * (1. - smoothstep(vLife - 1., vLife, vAge));
      gl_FragColor = vec4(t.rgb * t.a * k, t.a * k * .8); }`,
});
const labels = new THREE.Mesh(labelGeo, labelMat); labels.frustumCulled = false; labels.renderOrder = 6; earth.add(labels);
let labelN = 0;
const labelLive = []; // [born, vec] of the ones up, so two never sit on each other
// (big: a visitor's own, "You": twice the size, up longer, and it goes up whatever else is there)
function addLabel(lat, lon, born, text, big) {
  const v = toVec(lat, lon), life = big ? 11 : LABEL_S;
  for (let k = labelLive.length - 1; k >= 0; k--) if (born - labelLive[k][0] > labelLive[k][2]) labelLive.splice(k, 1);
  if (!big && labelLive.some(([, u]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0.985)) return; // (within about 10 degrees of one already up)
  if (!big && labelLive.length >= LABELS) return;
  const i = labelN++ % LABELS, g = labelCanvas.getContext('2d'), at = labelGeo.attributes;
  g.clearRect(0, i * LROW, LWIDE, LROW);
  g.save(); g.beginPath(); g.rect(0, i * LROW, LWIDE, LROW); g.clip();
  g.font = '600 40px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 12;
  g.fillText(text, 16, i * LROW + LROW / 2 + 2, LWIDE - 32);
  const tw = g.measureText(text).width;
  g.restore();
  labelTex.needsUpdate = true;
  at.aAt.array.set(v, i * 3); at.aBorn.array[i] = born; at.aRow.array[i] = i; at.aW.array[i] = Math.min(1, (tw + 34) / LWIDE);
  at.aS.array[i] = big ? 2 : 1; at.aLife.array[i] = life;
  for (const k of Object.keys(labelA)) { at[k].addUpdateRange(i * at[k].itemSize, at[k].itemSize); at[k].needsUpdate = true; }
  labelLive.push([born, v, life]);
}

// ---------------------------------------------------------------- what a beam delivers: a parade balloon, a shelf of spines
// props.webp is one sheet of real pictures: every balloon cut-out from /parade, then covers from /top's examples
// (albums, films, shows, books). props.json says how it's laid out, which balloon is where, and which flew which year:
// a visit to a year's page brings a balloon from that year, a visit to a balloon's page that balloon, any other
// parade page any balloon; a visit to Top 10 brings a cover.
const SHEET = { cols: 1, rows: 1, balloons: [], years: {}, covers: { cols: 1, rows: 1, n: 1 } }; // (taylor.fyi's globe lands a parade balloon or a record; this one has none, so nothing lands)
const PROPS = 24, PROP_S = 7, PCOLS = SHEET.cols, PROWS = SHEET.rows;
// covers.webp is what a Top 10 visit lands, each as the thing it is and big enough to read: an album as its cover on a
// record sleeve with the record half out (the site's own sleeve photos), a film or show as its poster, a book as its
// cover. It stands for the site: nobody is said to have opened that one.
const CV = SHEET.covers;
// (both fetched after the first frame: see the foot; until each is in, nothing of its kind lands)
const coverTex = new THREE.Texture(), propTex = new THREE.Texture();
for (const t of [coverTex, propTex]) { t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
coverTex.anisotropy = 8;
const sheets = () => Promise.all([['covers.webp', coverTex], ['props.webp', propTex]].map(([u, into]) => texture(u).then((t) => { into.image = t.image; into.flipY = t.flipY; into.onUpdate = t.onUpdate; into.needsUpdate = true; renderer.initTexture(into); }).catch(() => {})));
const propGeo = new THREE.InstancedBufferGeometry();
{ const pg = new THREE.PlaneGeometry(1, 1, 6, 8); propGeo.setAttribute('position', pg.attributes.position); propGeo.setIndex(pg.index); }
const propA = { aAt: 3, aBorn: 1, aTile: 1, aKind: 1 };
for (const [k, n] of Object.entries(propA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(PROPS * n), n); a.setUsage(THREE.DynamicDrawUsage); propGeo.setAttribute(k, a); }
propGeo.attributes.aBorn.array.fill(1e9);
for (let i = 0; i < PROPS; i++) propGeo.attributes.aAt.array[i * 3 + 2] = 1;
propGeo.instanceCount = PROPS;
const propMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uTex: { value: propTex }, uCovers: { value: coverTex }, uH: labelMat.uniforms.uH },
  // (a picture on the screen: it covers what's under it, and leaves the layer's own alpha alone)
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: /* glsl */`
    attribute vec3 aAt; attribute float aBorn; attribute float aTile; attribute float aKind;
    uniform float uTime; uniform float uH;
    varying vec2 vUv; varying vec3 vWorld; varying float vAge; varying float vKind;
    void main(){
      vAge = uTime - aBorn; float age = max(vAge, 0.), balloon = aKind; vKind = aKind;
      // it pops up over the place (a little past its size and back); a balloon then drifts up and sways, a cover stays
      float k = min(1., age / .4) - 1., pop = 1. + 2.70158 * k * k * k + 1.70158 * k * k;
      float rise = balloon * uH * 2.4 * (1. - exp(-age * .32)), sway = balloon * sin(age * 1.6 + aTile) * uH * .14;
      // (a cover's tile is square, a balloon's upright. A record in its sleeve fills two thirds of its tile's height, a
      // poster or a book all of it: sized so each stands about as tall as a balloon)
      float album = step(aTile, 15.5), cover = mix(3.3, 4.4, album);
      float h = uH * mix(cover, 3.2, balloon) * pop, w = h * mix(1., ${(128 / 170).toFixed(4)}, balloon);
      vec3 n = normalize(mat3(modelMatrix) * aAt), e = normalize(cross(vec3(0., 1., 0.), n)), no = cross(n, e);
      vec3 p = normalize(n + e * (position.x * w + sway) + no * (uH * .9 + rise + (position.y + .5) * h)) * ${(R * 1.005).toFixed(4)};
      vec2 grid = mix(vec2(${CV.cols.toFixed(1)}, ${CV.rows.toFixed(1)}), vec2(${PCOLS.toFixed(1)}, ${PROWS.toFixed(1)}), balloon);
      float col = mod(aTile, grid.x), row = floor(aTile / grid.x);
      vUv = vec2((col + .5 + position.x * .96) / grid.x, 1. - (row + .5 - position.y * .96) / grid.y);
      vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
  fragmentShader: DOME_GLSL + /* glsl */`
    uniform sampler2D uTex, uCovers; varying vec2 vUv; varying vec3 vWorld; varying float vAge; varying float vKind;
    void main(){
      if (vAge < 0. || vAge > ${PROP_S.toFixed(1)}) discard;
      if (onScreen(vWorld) < 1.) discard;
      vec4 t = vKind > .5 ? texture2D(uTex, vUv) : texture2D(uCovers, vUv);
      gl_FragColor = vec4(t.rgb * .78, t.a * (1. - smoothstep(${(PROP_S - 1.2).toFixed(1)}, ${PROP_S.toFixed(1)}, vAge))); }`,
});
const props = new THREE.Mesh(propGeo, propMat); props.frustumCulled = false; props.renderOrder = 5.5; earth.add(props);
let propN = 0, propAt = -10;
const propLive = []; // [landed, where] of the ones up
function addProp(lat, lon, born, page, sub, sd) {
  if (page !== 'parade' && page !== 'top') return;
  if (!(page === 'top' ? coverTex : propTex).image) return; // (its sheet isn't in yet)
  if (born - propAt < 0.9) return; // (not a crowd of them)
  // (nor one on top of another: none within about 17 degrees of one still up)
  const here = toVec(lat, lon);
  for (let k = propLive.length - 1; k >= 0; k--) if (born - propLive[k][0] > PROP_S) propLive.splice(k, 1);
  if (propLive.some(([, u]) => u[0] * here[0] + u[1] * here[1] + u[2] * here[2] > 0.955)) return;
  propLive.push([born, here]);
  propAt = born;
  const i = propN++ % PROPS, at = propGeo.attributes;
  let tile;
  if (page === 'parade') {
    const named = SHEET.balloons.indexOf(sub), flew = SHEET.years[sub];
    tile = named >= 0 ? named : flew?.length ? flew[Math.floor(sd * flew.length) % flew.length] : Math.floor(sd * SHEET.balloons.length) % SHEET.balloons.length;
  } else tile = Math.floor(sd * CV.n) % CV.n;
  at.aAt.array.set(toVec(lat, lon), i * 3); at.aBorn.array[i] = born; at.aTile.array[i] = tile; at.aKind.array[i] = page === 'parade' ? 1 : 0;
  for (const k of Object.keys(propA)) { at[k].addUpdateRange(i * at[k].itemSize, at[k].itemSize); at[k].needsUpdate = true; }
}

// ---------------------------------------------------------------- the takeover: every hundredth visit has the whole dome
// The globe dims, the number comes up across the front of the dome counting its last few dozen, holds, and goes.
const TAKE_S = 7;
const tkCanvas = document.createElement('canvas'); tkCanvas.width = 2048; tkCanvas.height = 1024;
const tkTex = new THREE.CanvasTexture(tkCanvas); tkTex.colorSpace = THREE.NoColorSpace; tkTex.generateMipmaps = false; tkTex.minFilter = THREE.LinearFilter;
const tk = { at: -100, n: 0, drawn: -1 };
const dimMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uK: { value: 0 } }, side: THREE.FrontSide,
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: 'varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */`uniform float uK; uniform float uCut; varying vec3 vWorld; void main(){ if (vWorld.y < uCut) discard; gl_FragColor = vec4(.004, .004, .016, uK); }`,
});
const dim = new THREE.Mesh(new THREE.SphereGeometry(R * 1.0055, 96, 64), dimMat); dim.renderOrder = 7; dim.visible = false; scene.add(dim);
const tkMat = new THREE.ShaderMaterial({
  uniforms: { ...uni, uTex: { value: tkTex }, uAge: { value: 0 } }, ...ADD,
  vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: DOME_GLSL + /* glsl */`
    uniform sampler2D uTex; uniform float uAge; varying vec2 vUv; varying vec3 vWorld;
    void main(){
      if (onScreen(vWorld) < 1.) discard;
      // it opens from the middle out, a bright edge leading; then holds; then fades
      float open = smoothstep(.3, 1.1, uAge) * .56, d = abs(vUv.x - .5);
      if (d > open) discard;
      float edge = exp(-(open - d) * 60.) * (1. - smoothstep(1., 1.5, uAge));
      float out_ = 1. - smoothstep(${(TAKE_S - 1.3).toFixed(1)}, ${(TAKE_S - 0.5).toFixed(1)}, uAge);
      vec4 t = texture2D(uTex, vUv);
      gl_FragColor = vec4((t.rgb * t.a * .8 + vec3(.8, .7, 1.) * edge * .7) * out_, 0.); }`,
});
// (a piece of the dome facing the camera: 60 degrees either side, from above the words to two thirds of the way up)
const tkMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 96, 48, Math.PI / 2 - 1.05, 2.1, 0.5, 1.0), tkMat); tkMesh.renderOrder = 8; tkMesh.visible = false; scene.add(tkMesh);
function paintTake(n) {
  if (n === tk.drawn) return; tk.drawn = n;
  const g = tkCanvas.getContext('2d'), w = tkCanvas.width, h = tkCanvas.height, F = (wt, px) => `${wt} ${px}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`;
  g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  const text = n.toLocaleString('en-US');
  g.font = F(800, 470); const px = Math.min(470, (470 * w * 0.84) / g.measureText(text).width);
  g.font = F(800, px); g.fillText(text, w / 2, h * 0.62);
  g.font = F(400, 120); g.fillText('visits today', w / 2, h * 0.86);
  tkTex.needsUpdate = true;
}
function takeover(n) { if (nowS() - tk.at < TAKE_S + 5) return; tk.at = nowS(); tk.n = n; tk.drawn = -1; }
function showTake(t) {
  const age = t - tk.at, on = age >= 0 && age < TAKE_S;
  dim.visible = tkMesh.visible = on;
  if (!on) return;
  dimMat.uniforms.uK.value = 0.82 * Math.min(1, age / 0.5) * (1 - Math.min(1, Math.max(0, (age - (TAKE_S - 1.1)) / 0.9)));
  tkMat.uniforms.uAge.value = age;
  // (the last 40 counted up over a second and a half, slowing as it gets there)
  const k = Math.min(1, Math.max(0, (age - 0.3) / 1.5)), e = 1 - (1 - k) ** 3;
  paintTake(tk.n - Math.round(40 * (1 - e)));
}

// ---------------------------------------------------------------- the photo, the glow, the grain
const plates = await fetch('plates/plates.json').then((r) => r.json());
for (const [k, s] of Object.entries(SHOTS)) Object.assign(s, plates[k], { key: k });
const BLUR = /* glsl */`uniform sampler2D uIn; uniform vec2 uDir; varying vec2 vUv;
  void main(){ vec3 c = texture2D(uIn, vUv).rgb * .2270270;
    c += (texture2D(uIn, vUv + uDir * 1.3846154).rgb + texture2D(uIn, vUv - uDir * 1.3846154).rgb) * .3162162;
    c += (texture2D(uIn, vUv + uDir * 3.2307692).rgb + texture2D(uIn, vUv - uDir * 3.2307692).rgb) * .0702703;
    gl_FragColor = vec4(c, 1.); }`;
// what glows: the bright parts of the screen that the camera can see. (The dome goes on behind the garage and the
// buildings in front of it; what's lit back there mustn't glow through them.)
const bright = pass(/* glsl */`uniform sampler2D uIn, uFront; uniform vec4 uWin; varying vec2 vUv; uniform float uThr, uHide;
  void main(){ vec3 c = texture2D(uIn, vUv).rgb; float l = max(c.r, max(c.g, c.b)); float fg = texture2D(uFront, uWin.xy + vUv * uWin.zw).r;
    gl_FragColor = vec4(c * smoothstep(uThr, uThr + .5, l) * (1. - fg * uHide), 1.); }`, { uIn: { value: null }, uFront: { value: null }, uWin: { value: new THREE.Vector4(0, 0, 1, 1) }, uThr: { value: 0.55 }, uHide: { value: 1 } });
const blur = pass(BLUR, { uIn: { value: null }, uDir: { value: new THREE.Vector2() } });
// (the glow at each of its three sizes is blurred across and down once, its taps spread by root 2: the same width as
// blurring twice, in half the passes)
const BLOOM = { rounds: 1, spread: Math.SQRT2 };
// ---------------------------------------------------------------- traffic: the photo's roads, driven
// A shot with traffic has, beside its photo: its lanes (plates/<name>-traffic.json: each a line of points in the photo's
// pixels, with how big a car is at each: the road runs away from the camera), a few cars lifted from the photo itself (plates/<name>-cars.png, so they're the right size,
// seen from the right place, in the right light) and a map of what stands in front of the road (plates/<name>-over.png).
// Every car is its own: it comes in when its lane has room, at its own speed, slows for the one ahead, and is gone at
// the far end. Nothing loops. There are more of them at Las Vegas's rush hours and few in its small hours.
// The cars are drawn onto a copy of the photo each frame, and the rest of the picture is made from that copy.
const CARS_MAX = 40;
const carGeo = new THREE.InstancedBufferGeometry();
carGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
carGeo.setIndex([0, 1, 2, 0, 2, 3]);
const carA = { aAt: 3, aLook: 4 }; // where (x, y in the photo, and its turn in radians); which car, how solid, its size, its shade
for (const [k, n] of Object.entries(carA)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(CARS_MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); carGeo.setAttribute(k, a); }
carGeo.instanceCount = 0;
const carMat = new THREE.ShaderMaterial({
  uniforms: { uCars: { value: null }, uOver: { value: null }, uPlate: { value: new THREE.Vector2(1980, 1398) }, uSheet: { value: new THREE.Vector3(48, 24, 4) } },
  transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, // (the photo's y runs down, which turns the quads over)
  vertexShader: /* glsl */`
    attribute vec3 aAt; attribute vec4 aLook; uniform vec2 uPlate; uniform vec3 uSheet;
    varying vec2 vUv; varying vec2 vPlate; varying float vShade; varying float vSolid;
    void main(){
      vSolid = aLook.y;
      float c = cos(aAt.z), s = sin(aAt.z); vec2 q = position.xy * uSheet.xy * aLook.z; q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
      vec2 p = aAt.xy + q; vPlate = p / uPlate; vShade = aLook.w;
      float u = position.x + .5;
      vUv = vec2((aLook.x + u) / uSheet.z, position.y + .5);
      gl_Position = vec4(vPlate.x * 2. - 1., 1. - vPlate.y * 2., 0., 1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uCars, uOver; varying vec2 vUv; varying vec2 vPlate; varying float vShade; varying float vSolid;
    void main(){ vec4 t = texture2D(uCars, vUv); float front = texture2D(uOver, vec2(vPlate.x, 1. - vPlate.y)).r;
      gl_FragColor = vec4(t.rgb * vShade, t.a * (1. - front) * vSolid); }`,
});
const carMesh = new THREE.Mesh(carGeo, carMat); carMesh.frustumCulled = false;
const carScene = new THREE.Scene(); carScene.add(carMesh);
const copy = pass('uniform sampler2D uIn; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uIn, vUv); }', { uIn: { value: null } });
let plateRT = null;
async function roads(shot) {
  if (!shot.traffic || shot.roads) return;
  try {
    const [cfg, cars, over] = await Promise.all([fetch(`plates/${shot.key}-traffic.json`).then((r) => r.json()), texture(`plates/${shot.key}-cars.png`, plateTex, false), texture(`plates/${shot.key}-over.png`, plateTex)]); // (the cars' rows read top down, as the car shader takes them)
    // each lane: its points, how far along each is, its whole length
    const lanes = cfg.lanes.map((l) => { const d = [0]; for (let i = 1; i < l.pts.length; i++) d.push(d[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1])); return { ...l, d, len: d[d.length - 1], cars: [], next: Math.random() * 6 }; });
    // (the roof's deck is where cars come to park: one or two may be there already)
    shot.roads = { cfg, cars, over, lanes };
    if (cfg.deck) { const K = shot.roads.deck = { D: cfg.deck, parked: [], coming: null }; for (const k of cfg.deck.stalls.slice(1)) if (Math.random() < 0.3) K.parked.push(deckCar(cfg.deck, k, true)); }
  } catch { shot.traffic = false; }
}
// ---------------------------------------------------------------- the garage roof: cars that are really there
// A car that turns can't be a picture: a picture has one angle, and its shadow is stuck to it. So the cars that park
// on the roof are small models, stood on the deck itself. The deck is measured off the photo (plates/<name>-traffic.json,
// "deck": pixels per metre, how high the camera looks from, which way the stalls run, all checked by laying a box over
// the real SUV parked there), so a model at a place on the deck lands where a car there would, seen from where the
// photographer was. The sun is where the real cars' shadows say it is, and each model's shadow is cast on the deck from
// that, on its own: it stays put as the car turns over it.
// A car comes along the aisle, slows, swings left into a space (its back wheels follow a line, a quarter circle and a
// line; it points the way it's going, as a car does) and stops. It's the same model all the way.
const DECK_MAX = 5;
const KINDS = {
  sedan: { ro: 1.0, wb: 2.7, fo: 0.95, w: 0.91, z0: 0.22, belt: 0.9, deck: 1.0, hood: 0.98, nose: 0.74, H: 1.43, cab: [-0.4, 0.45, 1.6, 2.4], wheel: 0.33 },
  suv: { ro: 1.0, wb: 2.85, fo: 0.95, w: 0.96, z0: 0.3, belt: 1.08, deck: 1.1, hood: 1.1, nose: 0.9, H: 1.74, cab: [-0.98, -0.72, 1.5, 2.3], wheel: 0.38 },
  hatch: { ro: 0.8, wb: 2.6, fo: 0.9, w: 0.89, z0: 0.22, belt: 0.92, deck: 0.96, hood: 0.96, nose: 0.74, H: 1.48, cab: [-0.78, -0.3, 1.45, 2.2], wheel: 0.32 },
};
const PAINTS = [[0.93, 0.94, 0.95], [0.93, 0.94, 0.95], [0.72, 0.74, 0.76], [0.72, 0.74, 0.76], [0.3, 0.32, 0.35], [0.11, 0.115, 0.125], [0.11, 0.115, 0.125], [0.5, 0.09, 0.08], [0.14, 0.22, 0.4]];
function carModel(k) {
  const pos = [], nor = [], col = [], uv = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  // a flat face, its normal turned to face out from `mid` (the middle of the solid it belongs to)
  const tri = (a, b, c, mid, color, flag) => {
    const u = sub(b, a), v = sub(c, a); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n); if (l < 1e-9) return; n = n.map((x) => x / l);
    const out = sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], mid);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((x) => -x);
    for (const p of [a, b, c]) { pos.push(...p); nor.push(...n); col.push(...color); uv.push(...flag); }
  };
  const quad = (a, b, c, d, mid, color, flag) => { tri(a, b, c, mid, color, flag); tri(a, c, d, mid, color, flag); };
  // a solid from rings of points (each ring at one place along the car), its faces coloured by which side they are
  const loft = (rings, face) => {
    const all = rings.flat(), mid = [0, 1, 2].map((i) => all.reduce((s, p) => s + p[i], 0) / all.length), n = rings[0].length;
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const f = face(i, j); quad(rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j], mid, f[0], f[1]); }
    for (const r of [rings[0], rings[rings.length - 1]]) for (let j = 1; j < n - 1; j++) { const f = face(-1, 0); tri(r[0], r[j], r[j + 1], mid, f[0], f[1]); }
  };
  const PAINT = [[1, 1, 1], [1, 0]], DARK = [[0.05, 0.05, 0.055], [0, 0]], GLASS = [[0.1, 0.11, 0.13], [0, 1]];
  // the body: bumper, tail, the long middle, bonnet, nose
  const ring = (x, w, z0, zb, zt, wt) => [[x, -w, z0], [x, -w, zb], [x, -wt, zt], [x, wt, zt], [x, w, zb], [x, w, z0]];
  const { w, z0, belt, ro, wb, fo } = k, x1 = wb + fo;
  loft([
    ring(-ro, w * 0.86, z0 + 0.16, belt * 0.8, k.deck * 0.9, w * 0.7),
    ring(-ro + 0.16, w, z0, belt * 0.9, k.deck, w * 0.82),
    ring(k.cab[0], w, z0, belt * 0.96, k.deck, w * 0.84),
    ring(k.cab[3] - 0.1, w, z0, belt * 0.96, k.hood, w * 0.84),
    ring(x1 - 0.22, w * 0.97, z0, k.nose * 0.96, k.nose * 1.08, w * 0.78),
    ring(x1, w * 0.84, z0 + 0.14, k.nose * 0.82, k.nose * 0.94, w * 0.62),
  ], (i, j) => (j === 5 ? DARK : PAINT));
  // the cabin: glass all round, a painted roof
  const top = (x, wBase, wTop, z) => [[x, -wBase, belt * 0.96], [x, -wTop, z], [x, wTop, z], [x, wBase, belt * 0.96]];
  const [ca, cb, cc, cd] = k.cab;
  loft([top(ca, w * 0.9, w * 0.86, k.deck + 0.03), top(cb, w * 0.92, w * 0.74, k.H), top(cc, w * 0.92, w * 0.74, k.H), top(cd, w * 0.9, w * 0.84, k.hood + 0.03)],
    (i, j) => (i === 1 && j === 1 ? PAINT : j === 3 ? DARK : GLASS));
  // wheels (and the lighter middle of each), lamps
  for (const x of [0, wb]) for (const side of [-1, 1]) {
    const r = k.wheel, y0 = side * (w - 0.24), y1 = side * (w + 0.005), N = 10, mid = [x, (y0 + y1) / 2, r];
    const at = (a, y, rr) => [x + Math.cos(a) * rr, y, r + Math.sin(a) * rr];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, b = ((i + 1) / N) * 2 * Math.PI;
      quad(at(a, y0, r), at(b, y0, r), at(b, y1, r), at(a, y1, r), mid, ...DARK);
      tri([x, y1, r], at(a, y1, r), at(b, y1, r), mid, ...DARK);
      tri([x, y1 + side * 0.01, r], at(a, y1 + side * 0.01, r * 0.55), at(b, y1 + side * 0.01, r * 0.55), mid, [0.5, 0.51, 0.53], [0, 0]);
    }
  }
  const body = [wb / 2, 0, 0.6];
  for (const side of [-1, 1]) {
    quad([-ro - 0.012, side * w * 0.42, belt * 0.72], [-ro - 0.012, side * w * 0.84, belt * 0.72], [-ro - 0.012, side * w * 0.84, belt * 0.86], [-ro - 0.012, side * w * 0.42, belt * 0.86], body, [0.42, 0.05, 0.04], [2, 0]);
    quad([x1 + 0.012, side * w * 0.42, k.nose * 0.74], [x1 + 0.012, side * w * 0.82, k.nose * 0.74], [x1 + 0.012, side * w * 0.82, k.nose * 0.9], [x1 + 0.012, side * w * 0.42, k.nose * 0.9], body, [0.8, 0.82, 0.84], [0, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.userData.mid = (wb + fo - ro) / 2; // its middle, ahead of the back wheels
  return g;
}
const DECK_VERT = /* glsl */`
  uniform vec3 uCal; uniform vec2 uO, uPlate; uniform vec3 uPose, uSun; uniform float uCast;
  varying vec3 vN; varying vec3 vCol; varying vec2 vFlag; varying vec2 vAt; varying float vUp;
  void main(){
    vUp = position.z;
    float c = cos(uPose.z), s = sin(uPose.z);
    vec3 w = vec3(uPose.x + position.x * c - position.y * s, uPose.y + position.x * s + position.y * c, position.z); // (right, away, up: metres on the deck)
    vN = vec3(normal.x * c - normal.y * s, normal.x * s + normal.y * c, normal.z); vCol = color; vFlag = uv;
    if (uCast > .5) { w.xy -= uSun.xy * (w.z / uSun.z); w.z = 0.; } // (its shadow: each point slid down the sunlight to the deck)
    vec2 px = uO + vec2(uCal.x * w.x, -uCal.x * (uCal.y * w.y + uCal.z * w.z)); vAt = px / uPlate;
    gl_Position = vec4(vAt.x * 2. - 1., 1. - vAt.y * 2., clamp((w.y * uCal.z - w.z * uCal.y) / 400., -.99, .99), 1.); }`;
const deckMat = (cast) => new THREE.ShaderMaterial({
  uniforms: { uCal: { value: new THREE.Vector3() }, uO: { value: new THREE.Vector2() }, uPlate: { value: new THREE.Vector2(1980, 1398) }, uPose: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 0, 1) }, uCast: { value: cast ? 1 : 0 }, uBody: { value: new THREE.Vector3(1, 1, 1) }, uBrake: { value: 0 }, uPhoto: { value: null }, uShade: { value: new THREE.Vector3(0.56, 0.57, 0.57) } },
  vertexColors: true, side: THREE.DoubleSide, depthTest: !cast, depthWrite: !cast, // (the photo's y runs down, which turns faces over: the depth buffer sorts them, not their winding)
  vertexShader: DECK_VERT,
  fragmentShader: cast ? /* glsl */`
    uniform sampler2D uPhoto; uniform vec3 uShade; varying vec2 vAt;
    void main(){ gl_FragColor = vec4(texture2D(uPhoto, vec2(vAt.x, 1. - vAt.y)).rgb * uShade, 1.); }` : /* glsl */`
    uniform vec3 uBody, uSun; uniform float uBrake; varying vec3 vN; varying vec3 vCol; varying vec2 vFlag; varying float vUp;
    void main(){
      vec3 N = normalize(vN); float sun = max(dot(N, uSun), 0.), up = N.z;
      // lit by the sun, the sky, and the bright concrete all round it
      vec3 amb = up > 0. ? mix(vec3(.63, .64, .65), vec3(.54, .57, .62), up) : mix(vec3(.63, .64, .65), vec3(.36, .36, .35), -up);
      vec3 alb = vFlag.x > .5 && vFlag.x < 1.5 ? uBody : vCol;
      vec3 c = alb * (amb + vec3(.66, .64, .6) * sun) * mix(.7, 1., smoothstep(.18, .62, vUp)); // (darker low down, where the deck's own shade is)
      if (vFlag.y > .5) c = vec3(.07, .08, .1) + vec3(.2, .25, .32) * max(up, 0.) * max(up, 0.) + .05 * sun; // (glass: dark, with some sky in it where it leans back)
      if (vFlag.x > 1.5) c += vec3(.8, .06, .03) * uBrake;
      gl_FragColor = vec4(min(c, vec3(.97)), 1.); }`,
});
const deckScene = new THREE.Scene(), deckSlots = [];
for (let i = 0; i < DECK_MAX; i++) {
  const cast = new THREE.Mesh(undefined, deckMat(true)), car = new THREE.Mesh(undefined, deckMat(false));
  cast.frustumCulled = car.frustumCulled = false; cast.renderOrder = 0; car.renderOrder = 1; cast.visible = car.visible = false;
  deckScene.add(cast, car); deckSlots.push({ cast, car });
}
let deckRT = null, deckGeo = null;
// the models laid over the photo, a little soft, as the photo is, and behind what stands in front of them
const deckOver = pass(/* glsl */`
  uniform sampler2D uIn, uOver; uniform vec2 uPx; varying vec2 vUv;
  void main(){
    vec4 s = texture2D(uIn, vUv) * .25;
    s += (texture2D(uIn, vUv + vec2(uPx.x, 0.)) + texture2D(uIn, vUv - vec2(uPx.x, 0.)) + texture2D(uIn, vUv + vec2(0., uPx.y)) + texture2D(uIn, vUv - vec2(0., uPx.y))) * .125;
    s += (texture2D(uIn, vUv + uPx) + texture2D(uIn, vUv - uPx) + texture2D(uIn, vUv + vec2(uPx.x, -uPx.y)) + texture2D(uIn, vUv + vec2(-uPx.x, uPx.y))) * .0625;
    gl_FragColor = s * (1. - texture2D(uOver, vUv).r); }`, { uIn: { value: null }, uOver: { value: null }, uPx: { value: new THREE.Vector2() } });
deckOver.m.transparent = true; deckOver.m.blending = THREE.CustomBlending; deckOver.m.blendSrc = THREE.OneFactor; deckOver.m.blendDst = THREE.OneMinusSrcAlphaFactor; deckOver.m.blendSrcAlpha = THREE.OneFactor; deckOver.m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
// A car and its way to stall k (the kth space along the row from the real SUV): everything in metres on the deck.
function deckCar(D, k, parked) {
  deckGeo ||= Object.fromEntries(Object.entries(KINDS).map(([name, v]) => [name, carModel(v)]));
  const kind = ['sedan', 'sedan', 'suv', 'suv', 'hatch'][Math.floor(Math.random() * 5)], mid = deckGeo[kind].userData.mid;
  const head = ((D.psi + 180) * Math.PI) / 180, n = [Math.cos(head), Math.sin(head)], d = [n[1], -n[0]]; // n: the way a parked car points; d: the way along the aisle
  const C = [-d[0] * D.wide * k, -d[1] * D.wide * k], X = [C[0] - n[0] * D.aisle, C[1] - n[1] * D.aisle], R = D.R * (0.96 + Math.random() * 0.1);
  // the way in, as people drive it: along the aisle, a little swing away from the spaces, then left all the way round
  // and straight in. al: how far it swings out first; in: how deep it is when it's straight.
  const al = (((D.swing ?? 0) * Math.PI) / 180) * (0.6 + Math.random() * 0.7), R1 = R * 1.4, inn = R * Math.cos(al) - R1 * (1 - Math.cos(al)), xs = R + (R + R1) * Math.sin(al);
  const L1 = D.run, La = R1 * al, Lb = R * (Math.PI / 2 + al), L2 = La + Lb, L3 = Math.max(0.05, D.aisle - mid - inn + (Math.random() - 0.5) * 0.3), len = L1 + L2 + L3;
  return { k, kind, head, n, d, X, R, R1, al, inn, xs, L1, La, Lb, L2, L3, len, s: parked ? len : 0, v: 0, want: D.speed[0] + Math.random() * (D.speed[1] - D.speed[0]), slow: 1.5 + Math.random() * 0.5, body: PAINTS[Math.floor(Math.random() * PAINTS.length)], skew: (Math.random() - 0.5) * 0.05, brake: 0 };
}
// where its back wheels are when it has gone s metres, and the way it points (which is the way they're going: a car's
// back wheels don't slide sideways)
function deckPose(c, s) {
  const { X, n, d, R, R1 } = c, h0 = c.head - Math.PI / 2;
  const at = (x, y, h) => [X[0] - d[0] * x + n[0] * y, X[1] - d[1] * x + n[1] * y, h]; // (x: back along the aisle from the space; y: toward the space)
  if (s <= c.L1) return at(c.xs + c.L1 - s, 0, h0);
  if (s <= c.L1 + c.La) { const b = (s - c.L1) / R1; return at(c.xs - R1 * Math.sin(b), -R1 + R1 * Math.cos(b), h0 - b); }
  if (s <= c.L1 + c.L2) { const t = -c.al + (s - c.L1 - c.La) / R; return at(R - R * Math.sin(t), c.inn - R * Math.cos(t), h0 + t); }
  const u = s - c.L1 - c.L2; // (nobody parks dead straight: it settles a degree or so off)
  return at(0, c.inn + u, c.head + c.skew * Math.min(1, u / c.L3));
}
// When the camera comes to the shot, a car may be on its way to park: already in the aisle (nobody sees it come up
// onto the roof; one photo can't say where the ramp lets out).
function arrive(shot) {
  const K = shot.roads?.deck; if (!K || K.coming) return;
  const free = K.D.stalls.filter((k) => !K.parked.some((c) => c.k === k));
  if (!free.length || !(CARS_NOW || Math.random() < 0.75)) return;
  const c = deckCar(K.D, free[Math.random() < 0.7 ? 0 : Math.floor(Math.random() * free.length)]); // (mostly the nearest free space to the cars already there)
  c.s = c.L1 * (CARS_NOW ? 0.35 : Math.random() * 0.4); c.v = c.want; K.coming = c;
}
// While the camera was on another shot, some of the parked cars have gone.
function awayAWhile(shot) {
  const K = shot.roads?.deck; if (!K) return;
  if (K.coming) { K.coming.s = K.coming.len; K.parked.push(K.coming); K.coming = null; }
  K.parked = K.parked.filter(() => Math.random() < 0.6);
}
function deckDrive(shot, dt) {
  const R = shot.roads, K = R.deck, D = K.D, c = K.coming;
  if (c) {
    // it holds its speed along the aisle, comes down to a crawl for the turn, and eases to a stop in the space
    const toTurn = c.L1 - c.s, left = c.len - c.s;
    const goal = toTurn > 0 ? Math.min(c.want, Math.sqrt(c.slow * c.slow + 2 * 1.1 * toTurn)) : Math.min(c.slow, Math.sqrt(2 * 0.5 * left) + 0.12);
    c.brake += ((goal < c.v - 0.02 ? 1 : 0) - c.brake) * Math.min(1, dt * 6);
    c.v += Math.max(-1.6 * dt, Math.min(1.2 * dt, goal - c.v)); c.s += c.v * dt;
    if (c.s >= c.len) { c.s = c.len; c.v = 0; c.brake = 0; K.parked.push(c); K.coming = null; }
  }
  const cars = K.fixed || [...K.parked, ...(K.coming ? [K.coming] : [])];
  const phi = (D.phi * Math.PI) / 180, az = (D.sun[0] * Math.PI) / 180, el = (D.sun[1] * Math.PI) / 180;
  deckSlots.forEach((slot, i) => {
    const q = cars[i]; slot.cast.visible = slot.car.visible = !!q; if (!q) return;
    const p = q.pose || deckPose(q, q.s);
    slot.cast.geometry = slot.car.geometry = deckGeo[q.kind];
    for (const m of [slot.cast.material, slot.car.material]) {
      const u = m.uniforms; u.uCal.value.set(D.s, Math.sin(phi), Math.cos(phi)); u.uO.value.set(D.O[0], D.O[1]); u.uPlate.value.set(shot.W, shot.H);
      u.uPose.value.set(p[0], p[1], p[2]); u.uSun.value.set(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el));
      u.uBody.value.set(...q.body); u.uBrake.value = q.brake || 0; u.uPhoto.value = shot.tex;
    }
  });
  if (!cars.length) return;
  deckRT ||= new THREE.WebGLRenderTarget(shot.W, shot.H, { samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace });
  renderer.setRenderTarget(deckRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(deckScene, quadCam);
  deckOver.u.uIn.value = deckRT.texture; deckOver.u.uOver.value = R.over; deckOver.u.uPx.value.set((D.soft ?? 1) / shot.W, (D.soft ?? 1) / shot.H);
  renderer.setRenderTarget(plateRT); renderer.render(deckOver.s, quadCam);
}
// how busy the roads are by the hour in Las Vegas: quiet before dawn, busiest late afternoon and evening
function busyNow() {
  if (CARS_NOW) return 1;
  const h = (((Date.now() / 3600000 - 8) % 24) + 24) % 24; // (Pacific standard time, near enough)
  const bump = (at, wide) => { const d = ((h - at + 36) % 24) - 12; return Math.exp(-(d * d) / (2 * wide * wide)); };
  return Math.min(1, 0.12 + 0.55 * bump(8.5, 2) + 0.9 * bump(18, 3.5) + 0.35 * bump(13, 3));
}
function drive(shot, dt) {
  const R = shot.roads, { cfg } = R, m = cfg.pxPerM, busy = busyNow(), at = carGeo.attributes;
  let n = 0;
  for (const lane of R.lanes) {
    // a new car when the lane's turn comes and its mouth is clear: often close behind the last (they come in bunches
    // off a light), sometimes after a long gap
    lane.next -= dt;
    const last = lane.cars[lane.cars.length - 1];
    if (lane.next <= 0 && (!last || last.s > 9 * m)) {
      const [v0, v1] = cfg.speed || [6, 10], v = (v0 + Math.random() * (v1 - v0)) * m;
      lane.cars.push({ s: 0, v, want: v, car: lane.kinds ? lane.kinds[Math.floor(Math.random() * lane.kinds.length)] : Math.floor(Math.random() * cfg.sheet.n), size: 0.95 + Math.random() * 0.1, shade: 0.86 + Math.random() * 0.2 });
      const gap = Math.random() < 0.55 ? 1.4 + Math.random() * 2.2 : 5 + Math.random() * 16;
      lane.next = gap / (Math.max(0.08, busy) * (lane.busy ?? 1) * (cfg.flow ?? 1)); // (flow: how much this road carries; a back road, little)
    }
    for (let i = 0; i < lane.cars.length; i++) {
      const c = lane.cars[i], ahead = lane.cars[i - 1];
      // it holds its own speed, easing down to the one ahead's when it closes within two car lengths and a bit
      const room = ahead ? ahead.s - c.s : 1e9, goal = room < 11 * m ? Math.min(c.want, ahead.v * (room < 7 * m ? 0.85 : 1)) : c.want;
      c.v += (goal - c.v) * Math.min(1, dt * 1.5); c.s += c.v * (c.far || 1) * dt; // (the same speed covers fewer pixels further off)
    }
    while (lane.cars.length && lane.cars[0].s > lane.len) lane.cars.shift();
    for (const c of lane.cars) {
      if (n >= CARS_MAX) break;
      let i = 1; while (i < lane.d.length - 1 && lane.d[i] < c.s) i++;
      const a = lane.pts[i - 1], b = lane.pts[i], k = (c.s - lane.d[i - 1]) / (lane.d[i] - lane.d[i - 1] || 1);
      // (the cars were photographed on this road, so they already lie along it: turned only by how much the road's
      // slope here differs from where they stood; smaller where the road is further off)
      const turn = Math.atan((b[1] - a[1]) / (b[0] - a[0] || 1)) - Math.atan(cfg.native || 0), far = a[2] + (b[2] - a[2]) * k;
      at.aAt.array.set([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, turn], n * 3);
      at.aLook.array.set([c.car, 1, c.size * far, c.shade], n * 4); n++;
      c.far = far;
    }
  }
  carGeo.instanceCount = n; at.aAt.needsUpdate = true; at.aLook.needsUpdate = true;
  if (!plateRT) plateRT = new THREE.WebGLRenderTarget(shot.W, shot.H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace });
  carMat.uniforms.uCars.value = R.cars; carMat.uniforms.uOver.value = R.over; carMat.uniforms.uPlate.value.set(shot.W, shot.H); carMat.uniforms.uSheet.value.set(cfg.sheet.w, cfg.sheet.h, cfg.sheet.n);
  copy.u.uIn.value = shot.tex; renderer.setRenderTarget(plateRT); renderer.render(copy.s, quadCam); renderer.render(carScene, quadCam);
  if (R.deck) deckDrive(shot, dt);
  return plateRT.texture;
}

// the screen's light, averaged over the dome and eased over half a second: what it throws on the roofs round it
const avgRT = rt(1, 1);
const avg = pass(/* glsl */`uniform sampler2D uSphere, uB3; uniform vec4 uDome; varying vec2 vUv;
  void main(){ vec3 a = vec3(0.);
    for (int i = 0; i < 24; i++) { float fi = float(i), an = fi * 2.399963, rr = sqrt((fi + .5) / 24.) * .8;
      vec2 uv = uDome.xy + vec2(cos(an) * rr, sin(an) * rr * .55 + .35) * uDome.zw;
      a += texture2D(uSphere, uv).rgb + texture2D(uB3, uv).rgb * 2.; }
    gl_FragColor = vec4(a / 24., .07); }`, { uSphere: { value: null }, uB3: { value: null }, uDome: { value: new THREE.Vector4() } });
avg.m.transparent = true; avg.m.blending = THREE.NormalBlending;

const comp = pass(/* glsl */`
  uniform sampler2D uPlate, uFront, uSphere, uB1, uB2, uB3, uAvg; uniform vec4 uWin, uDome; uniform float uExp, uDay, uGlow, uGrain, uTime, uSpill; uniform vec3 uTint, uOrig; uniform vec2 uRes, uPlatePx;
  varying vec2 vUv;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main(){
    vec2 puv = uWin.xy + vUv * uWin.zw;
    vec3 p = texture2D(uPlate, puv).rgb;
    float night = 1. - uDay;
    // far lights flicker, as they do through a mile of warm air
    float lum = dot(p, vec3(.299, .587, .114));
    vec2 cell = floor(puv * uPlatePx / 2.); float tt = uTime * 2.4 + hash(cell) * 17.;
    float tw = mix(hash(cell + floor(tt)), hash(cell + floor(tt) + 1.), smoothstep(0., 1., fract(tt)));
    p *= 1. + (tw - .5) * .55 * smoothstep(.28, .7, lum) * night;
    // what stands round the dome was lit by whatever the dome showed in the photo: light it by this picture instead
    vec2 dv = (vUv - uDome.xy) / uDome.zw; float dd = length(dv);
    vec3 scr = texture2D(uAvg, vec2(.5)).rgb;
    float near = exp(-max(dd - 1., 0.) * 1.7) * (.35 + .65 * smoothstep(.45, -.5, dv.y)) * uSpill;
    vec3 ratio = clamp(scr * 3.4 / uOrig, 0., 1.5);
    p *= mix(vec3(1.), .4 + .6 * ratio, near);
    p *= uExp * uTint;
    float fg = texture2D(uFront, puv).r;
    vec4 s = texture2D(uSphere, vUv);
    // the screen: its rows of lights (finer than a pixel from here, so a faint weave), and a camera's soft highlights
    vec3 dn = vec3(dv, sqrt(max(0., 1. - dd * dd)));
    float dlat = asin(clamp(dn.y, -1., 1.)), dlon = atan(dn.x, dn.z);
    float weave = 1. + (hash(floor(vec2(dlon * cos(dlat), dlat) * 240.)) - .5) * .16 - .06 * smoothstep(.9, 1., abs(sin(dlat * 46.)));
    vec3 led = (1. - exp(-s.rgb * 1.35)) * weave;
    vec3 bare = mix(p, vec3(dot(p, vec3(.299, .587, .114))), .85); // (the photo's dome without whatever colour it was showing)
    vec3 dome = mix(led, bare * .72 + led * 1.05, uDay); // by day the real dome shows through, the screen adds on it
    vec3 c = mix(p, dome, clamp(s.a, 0., 1.) * (1. - fg));
    vec3 glow = texture2D(uB1, vUv).rgb * .3 + texture2D(uB2, vUv).rgb * .38 + texture2D(uB3, vUv).rgb * .5;
    c += glow * uGlow * (1. - fg * mix(.5, 1., uDay)); // (at night a lens's glow spills a little over what's in front; in daylight nothing of the screen lands on what's in front of it)
    vec2 q = vUv - .5; c *= 1. - .22 * dot(q, q);
    c += (hash(vUv * uRes + fract(uTime * 7.31) * 91.7) - .5) * uGrain;
    gl_FragColor = vec4(c, 1.); }`, {
  uPlate: { value: null }, uFront: { value: null }, uSphere: { value: null }, uB1: { value: null }, uB2: { value: null }, uB3: { value: null }, uAvg: { value: avgRT.texture },
  uWin: { value: new THREE.Vector4(0, 0, 1, 1) }, uDome: { value: new THREE.Vector4(.5, .5, .3, .3) }, uExp: { value: 1 }, uDay: { value: 0 }, uGlow: { value: 1 }, uGrain: { value: 0.04 }, uTime: { value: 0 }, uSpill: { value: 1 },
  uTint: { value: new THREE.Vector3(1, 1, 1) }, uOrig: { value: new THREE.Vector3(.65, .68, .76) }, uRes: { value: new THREE.Vector2() }, uPlatePx: { value: new THREE.Vector2(1980, 1398) },
});

// ---------------------------------------------------------------- the camera for a shot, framed through a window on its photo
const camera = new THREE.PerspectiveCamera(10, 1, 0.1, 200);
function frame(shot, win) {
  const tilt = (shot.tilt * Math.PI) / 180, d = shot.dist;
  camera.position.set(0, d * Math.sin(tilt), d * Math.cos(tilt)); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0);
  const f = (shot.r * (shot.grow || 1)) / Math.tan(Math.asin(1 / d)); // the photo's focal length in its pixels, from the dome's size and distance
  uni.uCut.value = shot.cut;
  const Wf = 2 * Math.max(shot.cx, shot.W - shot.cx), Hf = 2 * Math.max(shot.cy, shot.H - shot.cy);
  camera.fov = (2 * Math.atan(Hf / 2 / f) * 180) / Math.PI; camera.aspect = Wf / Hf;
  camera.setViewOffset(Wf, Hf, Wf / 2 - shot.cx + win.x, Hf / 2 - shot.cy + win.y, win.w, win.h);
  camera.updateProjectionMatrix();
  comp.u.uWin.value.set(win.x / shot.W, 1 - (win.y + win.h) / shot.H, win.w / shot.W, win.h / shot.H);
  // where the dome is in the frame (centre, and its radius across and up, in frame units)
  comp.u.uDome.value.set((shot.cx - win.x) / win.w, 1 - (shot.cy - win.y) / win.h, shot.r / win.w, shot.r / win.h);
  comp.u.uOrig.value.set(...shot.orig); comp.u.uPlatePx.value.set(shot.W, shot.H);
}

// ---------------------------------------------------------------- what's on: the shot, the light, the cut
let shot = null, shotAt = 0, lastKey = '', cutting = false;
async function nextShot(now) {
  if (cutting) return; cutting = true;
  const s = sunNow();
  const night = s.elev < -4;
  const keys = Object.keys(SHOTS).filter((k) => SHOTS[k].night === night);
  const key = SHOTS[P.get('shot')] ? P.get('shot') : keys.length > 1 ? keys[(keys.indexOf(lastKey) + 1) % keys.length] : keys[0];
  const next = SHOTS[key];
  const [img, front] = await next.load();
  comp.u.uPlate.value = img; comp.u.uFront.value = front;
  next.tex = img;
  if (!next.roads) await roads(next);
  else if (next !== shot) awayAWhile(next); // (cars leave only while the camera was really elsewhere)
  else if (next.roads.deck && next.roads.deck.parked.length >= next.roads.deck.D.stalls.length) next.roads.deck.parked.shift(); // (the same shot again, and full: one has gone)
  arrive(next);
  shot = next; shotAt = nowS(); lastKey = key; cutting = false;
}
// the light by the sun in Las Vegas: day photos brighten and darken through the day and go gold, then dusky, near
// sunset; night photos lift a little toward blue in the hour around it
function light(elev) {
  const u = comp.u, ss = (a, b2, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b2 - a))); return t * t * (3 - 2 * t); };
  if (shot.night) {
    const blue = ss(-12, -4, elev);
    u.uExp.value = 1 + 0.3 * blue; u.uTint.value.set(1 - 0.1 * blue, 1, 1 + 0.18 * blue); u.uDay.value = 0; u.uGlow.value = 1; u.uSpill.value = 1; uni.uRim.value = 1;
  } else {
    const up = ss(-4, 10, elev), gold = 1 - ss(0, 14, elev);
    u.uExp.value = 0.42 + 0.58 * up; u.uTint.value.set(1 + 0.04 * gold, 1 - 0.1 * gold, 1 - 0.22 * gold + 0.12 * (1 - up));
    u.uDay.value = 0.35 + 0.65 * up; u.uGlow.value = 0.55 + 0.45 * (1 - up); u.uSpill.value = 0; uni.uRim.value = 1 - 0.7 * up;
  }
}

// ---------------------------------------------------------------- views: from the room, or made up (?demo, local only)
const today = document.getElementById('today'), countries = document.getElementById('countries'), list = document.getElementById('list');
const region = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region', style: 'short' }); } catch { return null; } })(); // (US, UK; the rest in full)
const PAGE = { home: 'home' };
let clockOff = 0, t0 = performance.now(), recent = [], helloLast = 0;
const nowS = () => (performance.now() - t0) / 1000;
const serverToS = (t) => nowS() - (Date.now() + clockOff - t) / 1000;

// the count rolls up to its new number
let shown = 0, toShow = 0, rollAt = 0;
// (the count goes up as each beam lands, so the room's number less the visits still in the air)
function counts(m) {
  if (m.flags) { flagDay = m.flags; drawFlags(); }
  if (m.today == null) return;
  const n = Math.max(0, m.today - owed());
  if (!shown) { shown = toShow = n; today.textContent = shown.toLocaleString('en-US'); } else show(n);
  nCountries = m.countries;
}
function show(n) { if (shown && Math.floor(n / 100) > Math.floor(toShow / 100)) takeover(Math.floor(n / 100) * 100); toShow = n; } // (a hundred more)
let nCountries = 0;
function roll(now) {
  if (shown !== toShow && now - rollAt > 0.05) { rollAt = now; shown += Math.sign(toShow - shown) * Math.max(1, Math.round(Math.abs(toShow - shown) / 6)); today.textContent = shown.toLocaleString('en-US'); }
}
// how many in the last minute, said beside the countries (once there's a minute to count)
setInterval(() => {
  const at = Date.now() + clockOff, n = recent.filter((t) => at - t < 60000).length;
  countries.textContent = `from ${nCountries} ${nCountries === 1 ? 'country' : 'countries'}${n > 1 ? ` · ${n} a minute` : ''}`;
}, 1000);
const placeName = (city, cc, both) => { const land = cc && (region?.of(cc) || cc); return (both && city !== land ? [city, land].filter(Boolean).join(', ') : city || land) || 'Somewhere'; };
function line(v) {
  const [, , , city, cc, where] = v, [page, sub] = String(where).split('/');
  const li = document.createElement('li');
  li.innerHTML = '<span></span><em></em>';
  li.firstChild.textContent = placeName(city, cc, true); li.lastChild.textContent = PAGE[page] ? PAGE[page] : `/${page}${/^\d{4}$/.test(sub || '') ? `/${sub}` : ''}`; // (the year, when it's a parade year's page)
  if (v.you) { li.className = 'you'; li.lastChild.textContent = 'You'; }
  list.prepend(li);
  trim();
}
// as many lines as the column holds, down to the line at its foot
const side = document.getElementById('side'), cta = document.getElementById('cta'), own = document.getElementById('own');
function rows() { const one = list.firstElementChild?.offsetHeight || (document.documentElement.classList.contains('tall') ? 88 : 64); return Math.max(1, Math.floor((side.clientHeight - list.offsetTop - cta.offsetHeight - (own?.offsetHeight ? own.offsetHeight + 16 : 0) - 24) / one)); }
function trim() { const n = rows(); while (list.children.length > n) list.lastChild.remove(); }
addEventListener('resize', trim);
// the day's countries along the foot of the shot, the most visits first. Each goes up as its beam lands, like the
// count: the room's number less its visits still in the air; when one passes another, they slide past
const flagsEl = document.getElementById('flags'), chip = new Map(), noFlag = new Set(), STILL = matchMedia('(prefers-reduced-motion: reduce)');
let flagDay = []; // the room's [cc, n], the most first
function drawFlags(bump) {
  const fly = {}, owe = (v) => { if (!v.here && v[4]) fly[v[4]] = (fly[v[4]] || 0) + 1; };
  for (const [, v] of due) owe(v);
  for (const v of youWait) owe(v);
  const was = new Map([...flagsEl.children].map((li, i) => [li.dataset.cc, [i, li.offsetLeft]])), rank = (cc) => was.get(cc)?.[0] ?? 1e9;
  const rows = flagDay.filter(([cc]) => /^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1' && !noFlag.has(cc)) // (XX: nowhere known; T1: Tor)
    .map(([cc, n]) => [cc, n - (fly[cc] || 0)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]));
  const keep = new Set(rows.map(([cc]) => cc));
  for (const [cc, li] of chip) if (!keep.has(cc)) { li.remove(); chip.delete(cc); }
  rows.forEach(([cc, n], i) => {
    let li = chip.get(cc);
    if (!li) {
      li = document.createElement('li'); li.dataset.cc = cc; li.innerHTML = '<img alt=""><span></span>';
      li.firstChild.alt = region?.of(cc) || cc; li.firstChild.onerror = () => { noFlag.add(cc); li.remove(); chip.delete(cc); };
      chip.set(cc, li);
    }
    const say = n.toLocaleString('en-US');
    if (li.lastChild.textContent !== say) li.lastChild.textContent = say;
    if (flagsEl.children[i] !== li) flagsEl.insertBefore(li, flagsEl.children[i] || null);
  });
  // (only whole ones: any past the right edge wait out of sight)
  const edge = flagsEl.clientWidth - parseFloat(getComputedStyle(flagsEl).paddingRight);
  for (const li of flagsEl.children) {
    li.style.visibility = li.offsetLeft + li.offsetWidth > edge ? 'hidden' : '';
    if (!li.style.visibility && !li.firstChild.getAttribute('src')) li.firstChild.src = `flags/${li.dataset.cc.toLowerCase()}.svg`; // (fetched once in sight)
  }
  if (STILL.matches) return;
  for (const li of flagsEl.children) { const w = was.get(li.dataset.cc); if (w && w[1] !== li.offsetLeft) li.animate([{ transform: `translateX(${w[1] - li.offsetLeft}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' }); }
  const li = bump && chip.get(bump);
  if (li && li.style.visibility !== 'hidden') li.firstChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', offset: 0.2 }, { transform: 'scale(1)' }], { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)' });
}
addEventListener('resize', () => drawFlags());
function seed(t, lat, lon) { const x = Math.sin(t * 0.001 + lat * 12.9898 + lon * 78.233) * 43758.5453; return x - Math.floor(x); }
// Where the globe faces. It rests on where the visits are coming from (each one counts for a minute, Brooklyn always
// counts), swaying a little so it never stops; when one comes from far out of view it turns to show it leave, then
// comes back. A far one at most every 22 seconds, so it isn't thrown about. (The beam to a far one waits a moment,
// so the globe is already turning when it leaves Brooklyn and has them in view when it lands.)
const face = { lon: HOME[1], lat: HOME[0], vlon: 0, vlat: 0, set: false };
const heat = new THREE.Vector3(), heatV = new THREE.Vector3();
let heatAt = -1e9, far = null, farAt = -100;
const FAR_HOLD = 8, FAR_GAP = 22, FAR_LEAD = 1.5;
function warm(lat, lon, t) { heat.multiplyScalar(Math.exp(-Math.max(0, t - heatAt) / 60)); heatAt = Math.max(heatAt, t); heat.add(heatV.set(...toVec(lat, lon))); }
const lonLat = (v) => [(Math.atan2(v.x, v.z) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, v.y / (v.length() || 1)))) * 180) / Math.PI];
function turn(t, dt) {
  let lon, lat;
  if (far && t < farAt + FAR_HOLD) [lon, lat] = far;
  else { far = null; [lon, lat] = lonLat(heatV.set(...HOMEV).multiplyScalar(6).add(heat)); lat = Math.max(26, Math.min(44, lat)); lon += 11 * Math.sin(t * 0.19) + 5 * Math.sin(t * 0.071); lat += 3 * Math.sin(t * 0.13); }
  lat = Math.max(-38, Math.min(56, lat)); // (never looking down on a pole: visits from all round the north would average out there)
  if (!face.set) { face.set = true; face.lon = lon; face.lat = lat; }
  const dlon = ((lon - face.lon + 540) % 360) - 180, dlat = lat - face.lat, K = 1.4, C = 2.4;
  face.vlon += (K * dlon - C * face.vlon) * dt; face.vlat += (K * dlat - C * face.vlat) * dt;
  face.vlon = Math.max(-48, Math.min(48, face.vlon));
  face.lon += face.vlon * dt; face.lat += face.vlat * dt;
  // (the place sits a little above the dome's middle, since the dome's foot is out of sight)
  const tip = Math.max(-14, Math.min(34, face.lat - 20));
  earth.rotation.set((tip * Math.PI) / 180, (-face.lon * Math.PI) / 180, 0);
}
let labelAt = 0;
// mine: which of these views are the viewer's own (the room tells only their globe), so theirs can say "You"
const youWait = []; // the viewer's own, come while this tab wasn't showing: they land when it's back
// the side keeps time with the dome: a visit's line goes in, and the count goes up, as its beam lands
// (here: this machine's own, from the room here under ?prod, which the real room's count doesn't have)
const due = [];
const owed = () => due.filter(([, v]) => !v.here).length + youWait.filter((v) => !v.here).length;
function onLand(at, v) { due.push([at, v]); due.sort((a, b) => a[0] - b[0]); }
function landed(t) {
  while (due.length && due[0][0] <= t) { const [, v] = due.shift(); line(v); if (!v.here) { show(toShow + 1); drawFlags(v[4]); } if (v.you) youLanded(v); }
}
// Yours, as it lands: which of the day's visits it was, said at the foot of the column with a way to share it, and a
// card made of the frame a moment later (the ring out, You up): the photo as it is, the number on it, the photo's credit.
// The card is made here and goes only where its owner sends it; nothing is uploaded.
let myVisit = null, snap = false;
function youLanded(v) {
  if (!v.n) return;
  myVisit = { n: v.n.toLocaleString('en-US'), city: placeName(v[3], v[4], true), blob: null };
  cta.innerHTML = '<span></span>'; // (Share comes in once its picture is made, a moment after)
  cta.firstChild.textContent = `You're visit ${myVisit.n} today.`;
  setTimeout(() => { snap = true; }, 900);
}
function card() {
  const w = 1600, h = Math.round((w * canvas.height) / canvas.width), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), pad = Math.round(w * 0.04), sans = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
  g.drawImage(canvas, 0, 0, w, h); // (the frame just drawn: read in the same turn, before the browser clears it)
  const shade = (y0, y1, a) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, Math.min(y0, y1), w, Math.abs(y1 - y0)); };
  shade(0, h * 0.32, 0.6); shade(h, h - pad * 3, 0.55);
  g.fillStyle = '#fff'; g.textBaseline = 'top'; g.font = `700 ${Math.round(w * 0.06)}px ${sans}`;
  g.fillText(`Visit ${myVisit.n} today`, pad, pad);
  g.textBaseline = 'bottom'; g.font = `500 ${Math.round(w * 0.024)}px ${sans}`; // (about 12px where 𝕏 shows it, 516 wide) g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillText(`${location.host}${location.pathname.replace(/\/$/, '')} · Photo: ${shot.credit}, changed`, pad, h - pad * 0.8);
  const it = myVisit;
  c.toBlob((b) => {
    it.blob = b;
    if (!b || it !== myVisit || cta.querySelector('#share')) return;
    const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'share'; btn.textContent = 'Share'; btn.onclick = share;
    cta.append(' ', btn);
  }, 'image/png');
}
async function share() {
  if (!myVisit?.blob) return;
  const text = `I was visit ${myVisit.n} to ${SITE} today, from ${myVisit.city}.`, url = location.origin + location.pathname;
  const file = new File([myVisit.blob], `visit-${myVisit.n.replace(/,/g, '')}.png`, { type: 'image/png' });
  // (a phone: its own share sheet, picture and words together)
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: `${text} ${url}` }); } catch { /* closed */ } return; }
  // (a computer: the picture on the clipboard, or saved if that isn't allowed, then a link to a post on 𝕏 with the words,
  // to paste it into: a link the visitor clicks, which no browser blocks)
  let copied = false;
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': myVisit.blob })]); copied = true; } catch { /* not allowed here */ }
  if (!copied) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  cta.innerHTML = '<span></span> <a target="_blank" rel="noopener"></a>';
  cta.firstChild.textContent = copied ? 'Picture copied.' : 'Picture saved.';
  cta.lastChild.href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  cta.lastChild.textContent = 'Post it on 𝕏';
}
function take(views, live, mine, mineN) {
  let first = null;
  if (!STREAM) (mine || []).forEach((i, k) => { if (views[i]) { views[i].you = true; if (mineN?.[k] > 0) views[i].n = mineN[k]; } });
  if (live) views = views.filter((v) => v[0] > helloLast); // (a view can come both in the hello and just after it)
  for (const v of views) {
    const [t, lat, lon] = v;
    recent.push(t); if (recent.length > 400) recent.splice(0, recent.length - 400);
    if (lat == null) { if (live) onLand(nowS(), v); continue; } // (nowhere to land: its line now)
    // live views land in the order and spacing they came, over the half second they were gathered in
    first ??= t;
    const born = live ? nowS() + Math.min(0.6, (t - first) / 1000) : serverToS(t);
    if (live && v.you && document.hidden) { youWait.push(v); continue; }
    beam(v, born, live);
  }
}
addEventListener('visibilitychange', () => { if (!document.hidden && youWait.length) setTimeout(() => { for (const v of youWait.splice(0)) beam(v, nowS(), true); }, 400); });
function beam(v, born, live) {
  const [t, lat, lon] = v;
  warm(lat, lon, born);
  if (live) {
    // out of sight (more than 60 degrees from where the globe faces)? turn to it, and hold its beam a moment. The
    // viewer's own always: the globe turns to them
    const f = toVec(face.lat, face.lon), e = toVec(lat, lon), out = f[0] * e[0] + f[1] * e[1] + f[2] * e[2] < 0.5;
    const isFar = v.you || (out && nowS() - farAt > FAR_GAP);
    if (isFar) {
      farAt = nowS(); born += FAR_LEAD;
      // (face halfway between them and Brooklyn when both fit on the dome at once; when they're too far apart for
      // that, face nearer them, so the beam comes in over the edge and lands in view)
      const both = e[0] * HOMEV[0] + e[1] * HOMEV[1] + e[2] * HOMEV[2] > -0.17, mix = both ? 0.5 : 0.68;
      far = lonLat(heatV.set(...e).multiplyScalar(mix).add(new THREE.Vector3(...HOMEV).multiplyScalar(1 - mix)));
    }
    // (their city's name as the beam lands there; the viewer's own says You)
    const land = born + flyTime(Math.acos(Math.max(-1, Math.min(1, e[0] * HOMEV[0] + e[1] * HOMEV[1] + e[2] * HOMEV[2]))));
    if (v.you) { labelAt = land; addLabel(lat, lon, land, 'You', true); }
    else if (isFar || (!out && land - labelAt > 0.7)) { labelAt = land; addLabel(lat, lon, land, placeName(v[3], v[4], isFar)); }
    // (what it delivers shows only well inside the dome's face, within about 45 degrees of its middle: near the rim a
    // picture is squeezed past reading)
    const mid = f[0] * e[0] + f[1] * e[1] + f[2] * e[2] > 0.7;
    if (isFar || mid) addProp(lat, lon, land, String(v[5]).split('/')[0], String(v[5]).split('/')[1] || '', seed(t + 7, lat, lon));
    onLand(land, v);
  }
  if (live) addArc(lat, lon, born, seed(t, lat, lon), live, v[5], v.you);
}
function hello(m) {
  clockOff = m.now - Date.now();
  arcN = 0; placeN = 0; flashN = 0; arcGeo.instanceCount = 0; recent = []; list.textContent = ''; due.length = 0; youWait.length = 0;
  heat.set(0, 0, 0); heatAt = -1e9; face.set = false; far = null; shown = 0;
  dotGeo.attributes.aBorn.array.fill(1e9); dotGeo.attributes.aBorn.clearUpdateRanges(); dotGeo.attributes.aBorn.needsUpdate = true;
  lampsOut();
  for (const [lat, lon, n] of m.places) lamp(lat, lon, n);
  addDot(HOME[0], HOME[1], -1e6, 0.45, 0); // Brooklyn
  take(m.views, false, m.mine, m.mineN);
  // the viewer's own visit, just now (opening this page, most likely): its beam goes out to them as they arrive, and
  // its line and count go in as it lands
  const yours = m.views.filter((v) => v.you && v[1] != null).pop();
  for (const v of m.views.slice(-rows())) if (v !== yours) line(v);
  helloLast = m.views.length ? m.views[m.views.length - 1][0] : 0;
  if (yours) { if (document.hidden) youWait.push(yours); else beam(yours, nowS() + 1.2, true); }
  counts(m);
}

const liveEl = document.getElementById('live');
function connect() {
  let ws, last = Date.now(), wait = 1000, timer;
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`);
    ws.onopen = () => { wait = 1000; last = Date.now(); liveEl.textContent = 'Live'; liveEl.classList.remove('off'); };
    ws.onmessage = (e) => {
      last = Date.now();
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'hello') hello(m);
      else if (m.type === 'views') { take(m.views, true, m.mine, m.mineN); counts(m); }
    };
    ws.onclose = () => { clearTimeout(timer); timer = setTimeout(open, wait); wait = Math.min(wait * 2, 15000); liveEl.textContent = 'Reconnecting'; liveEl.classList.add('off'); };
    ws.onerror = () => ws.close();
  };
  open();
  // a deploy can cut the line without a close arriving: ask every 25s, start over after 70s of silence
  setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); if (Date.now() - last > 70000) { last = Date.now(); try { ws.close(); } catch { /* */ } } }, 25000);
}

// a made-up stream of visitors for looking at this locally (?demo): never on unless asked, and it says DEMO on screen
function demo() {
  // (made-up visits from cities people visit sites from, about as often as they do)
  const C = [
    [40.7, -74, 'New York', 'US', 10], [34.05, -118.24, 'Los Angeles', 'US', 7], [41.88, -87.63, 'Chicago', 'US', 5], [37.77, -122.42, 'San Francisco', 'US', 5],
    [29.76, -95.37, 'Houston', 'US', 3], [33.45, -112.07, 'Phoenix', 'US', 3], [39.95, -75.17, 'Philadelphia', 'US', 3], [32.72, -117.16, 'San Diego', 'US', 2],
    [32.78, -96.8, 'Dallas', 'US', 3], [30.27, -97.74, 'Austin', 'US', 3], [47.61, -122.33, 'Seattle', 'US', 4], [39.74, -104.99, 'Denver', 'US', 3],
    [42.36, -71.06, 'Boston', 'US', 4], [33.75, -84.39, 'Atlanta', 'US', 3], [25.76, -80.19, 'Miami', 'US', 3], [38.9, -77.04, 'Washington', 'US', 3],
    [44.98, -93.27, 'Minneapolis', 'US', 2], [45.52, -122.68, 'Portland', 'US', 2], [36.17, -115.14, 'Las Vegas', 'US', 1], [36.16, -86.78, 'Nashville', 'US', 2],
    [42.33, -83.05, 'Detroit', 'US', 1], [40.76, -111.89, 'Salt Lake City', 'US', 1], [39.1, -94.58, 'Kansas City', 'US', 1], [35.23, -80.84, 'Charlotte', 'US', 1],
    [39.96, -83, 'Columbus', 'US', 1], [39.77, -86.16, 'Indianapolis', 'US', 1], [38.63, -90.2, 'St. Louis', 'US', 1], [40.44, -80, 'Pittsburgh', 'US', 1],
    [35.78, -78.64, 'Raleigh', 'US', 1], [28.54, -81.38, 'Orlando', 'US', 1], [27.95, -82.46, 'Tampa', 'US', 1], [29.95, -90.07, 'New Orleans', 'US', 1],
    [38.58, -121.49, 'Sacramento', 'US', 1], [39.29, -76.61, 'Baltimore', 'US', 1], [41.5, -81.69, 'Cleveland', 'US', 1], [43.04, -87.91, 'Milwaukee', 'US', 1],
    [35.08, -106.65, 'Albuquerque', 'US', 1], [21.31, -157.86, 'Honolulu', 'US', 1], [43.07, -89.4, 'Madison', 'US', 1], [41.26, -95.93, 'Omaha', 'US', 1],
    [43.65, -79.38, 'Toronto', 'CA', 3], [45.5, -73.57, 'Montreal', 'CA', 1], [49.28, -123.12, 'Vancouver', 'CA', 2], [51.05, -114.07, 'Calgary', 'CA', 1],
    [19.43, -99.13, 'Mexico City', 'MX', 2], [20.67, -103.35, 'Guadalajara', 'MX', 1], [-23.55, -46.63, 'São Paulo', 'BR', 2], [-22.91, -43.17, 'Rio de Janeiro', 'BR', 1],
    [-34.6, -58.38, 'Buenos Aires', 'AR', 1], [4.71, -74.07, 'Bogotá', 'CO', 1], [-12.05, -77.04, 'Lima', 'PE', 1], [-33.45, -70.67, 'Santiago', 'CL', 1],
    [51.51, -0.13, 'London', 'GB', 5], [53.48, -2.24, 'Manchester', 'GB', 1], [53.35, -6.26, 'Dublin', 'IE', 1], [48.86, 2.35, 'Paris', 'FR', 3],
    [52.52, 13.4, 'Berlin', 'DE', 3], [48.14, 11.58, 'Munich', 'DE', 1], [53.55, 9.99, 'Hamburg', 'DE', 1], [52.37, 4.9, 'Amsterdam', 'NL', 2],
    [40.42, -3.7, 'Madrid', 'ES', 1], [41.39, 2.17, 'Barcelona', 'ES', 1], [38.72, -9.14, 'Lisbon', 'PT', 1], [41.9, 12.5, 'Rome', 'IT', 1],
    [45.46, 9.19, 'Milan', 'IT', 1], [47.37, 8.54, 'Zurich', 'CH', 1], [48.21, 16.37, 'Vienna', 'AT', 1], [59.33, 18.07, 'Stockholm', 'SE', 1],
    [55.68, 12.57, 'Copenhagen', 'DK', 1], [60.17, 24.94, 'Helsinki', 'FI', 1], [52.23, 21.01, 'Warsaw', 'PL', 1], [41.01, 28.98, 'Istanbul', 'TR', 1],
    [6.52, 3.38, 'Lagos', 'NG', 1], [-1.29, 36.82, 'Nairobi', 'KE', 1], [-26.2, 28.05, 'Johannesburg', 'ZA', 1], [25.2, 55.27, 'Dubai', 'AE', 1],
    [28.61, 77.21, 'Delhi', 'IN', 2], [19.08, 72.88, 'Mumbai', 'IN', 1], [12.97, 77.59, 'Bangalore', 'IN', 2], [1.35, 103.82, 'Singapore', 'SG', 2],
    [-6.21, 106.85, 'Jakarta', 'ID', 1], [14.6, 120.98, 'Manila', 'PH', 1], [13.76, 100.5, 'Bangkok', 'TH', 1], [22.32, 114.17, 'Hong Kong', 'HK', 1],
    [37.57, 126.98, 'Seoul', 'KR', 2], [35.68, 139.69, 'Tokyo', 'JP', 3], [25.03, 121.57, 'Taipei', 'TW', 1], [-33.87, 151.21, 'Sydney', 'AU', 2],
    [-37.81, 144.96, 'Melbourne', 'AU', 1], [-36.85, 174.76, 'Auckland', 'NZ', 1],
  ];
  const pages = ['home', 'home', 'home', 'blog', 'blog', 'about', 'pricing', 'docs', 'docs', 'changelog'];
  const tot = C.reduce((a, c) => a + c[4], 0), one = (t) => { let r = Math.random() * tot, c = C[0]; for (c of C) { r -= c[4]; if (r < 0) break; } return [t, c[0] + (Math.random() - 0.5) * 0.4, c[1] + (Math.random() - 0.5) * 0.5, c[2], c[3], pages[(Math.random() * pages.length) | 0]]; };
  const now = Date.now(), views = []; for (let i = 600; i > 0; i--) views.push(one(now - i * 1500));
  let n = 41962;
  const byCc = new Map(); for (const c of C) byCc.set(c[3], (byCc.get(c[3]) || 0) + c[4]);
  for (const [cc, w] of byCc) byCc.set(cc, Math.round((w / tot) * n));
  const flags = () => [...byCc].sort((a, b) => b[1] - a[1]);
  if (P.has('take')) setTimeout(() => takeover(42000), 4000);
  // (a day of places: most visits in a city's middle, the rest out round it, as far as its suburbs and the towns near it)
  const day = new Map(), near = () => (Math.random() + Math.random() + Math.random() - 1.5) * (Math.random() < 0.6 ? 0.25 : 1.6);
  for (let i = 0; i < 9000; i++) { const v = one(now), c = C.find((x) => x[2] === v[3]), la = Math.round((c[0] + near()) * 10) / 10, lo = Math.round((c[1] + near() * 1.3) * 10) / 10, k = `${la},${lo}`; day.set(k, [la, lo, (day.get(k)?.[2] || 0) + 1]); }
  // (and the viewer's own: they've just opened the page from somewhere far off)
  const me = C.filter((c) => c[3] !== 'US')[(Math.random() * 12) | 0];
  views.push([now - 300, me[0], me[1], me[2], me[3], 'live']);
  hello({ now, today: n, countries: 57, flags: flags(), views, places: [...day.values()].sort((a, b) => b[2] - a[2]), mine: [views.length - 1], mineN: [n] });
  setInterval(() => { const b = []; for (let i = 0, k = Math.random() < 0.55 ? 1 : 0; i < k; i++) b.push(one(Date.now())); if (b.length) { n += b.length; for (const v of b) byCc.set(v[4], byCc.get(v[4]) + 1); take(b, true); counts({ today: n, countries: 57, flags: flags() }); } }, 2500); // (about a real small site's pace)
}

// ---------------------------------------------------------------- draw
performance.mark('live:surface0');
const surfaceTex = await drawSurface();
performance.mark('live:surface1');
surface(surfaceTex);
fit();
await nextShot(0);
performance.mark('live:shot');
if (DEMO) { demo(); liveEl.textContent = 'Sample visits'; liveEl.classList.add('off'); } else connect(); // (made-up visits say so, where Live would be)
// The shaders, compiled before the first frame without holding up the page: the browser builds them on the side and
// says when they're done. (Hidden things too, like the takeover's, so its first time doesn't stall.)
function compile(sc, cam) {
  const hid = []; sc.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } });
  const done = renderer.compileAsync(sc, cam); for (const o of hid) o.visible = false; return done;
}
await Promise.all([compile(scene, camera), compile(carScene, quadCam), compile(deckScene, quadCam), ...PASSES.map((p) => compile(p.s, quadCam))]);
performance.mark('live:compiled');
// what isn't needed for the first frame comes after it: the balloon and cover sheets, the other shot of this time of day
function afterFirst() { for (const s of Object.values(SHOTS)) if (s.night === shot.night) s.load(); }

// ?perf: how the page is running on this device: frames a second, the slowest of the last five seconds, the graphics
// chip's time a frame (where the browser will say), and how long the first frame took
const perf = P.has('perf') ? (() => {
  const el = document.createElement('pre'); el.id = 'perf'; document.body.append(el);
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const chip = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'graphics chip not named';
  let q = null, pend = [], at = [], gpu = [];
  setInterval(() => {
    const now = performance.now(); at = at.filter((x) => now - x < 5000); gpu = gpu.slice(-300);
    const gaps = at.slice(1).map((x, i) => x - at[i]).sort((a, b) => a - b), fps = at.filter((x) => now - x < 1000).length;
    const g = [...gpu].sort((a, b) => a - b), first = performance.getEntriesByName('live:frame1')[0]?.startTime;
    el.textContent = [
      `${fps} fps · slowest ${gaps.length ? Math.round(gaps[gaps.length - 1]) : '-'} ms · 95% under ${gaps.length ? Math.round(gaps[Math.floor(gaps.length * 0.95)]) : '-'} ms`,
      ext ? `graphics ${g.length ? g[g.length >> 1].toFixed(1) : '-'} ms a frame (95%: ${g.length ? g[Math.floor(g.length * 0.95)].toFixed(1) : '-'})` : 'graphics time: not given by this browser',
      `${canvas.width}×${canvas.height} · first frame ${first ? Math.round(first) : '-'} ms`,
      chip,
    ].join('\n');
  }, 1000);
  return {
    begin() { if (ext && !q) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); } },
    end() {
      at.push(performance.now());
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); q = null; }
      pend = pend.filter((p) => { if (!gl.getQueryParameter(p, gl.QUERY_RESULT_AVAILABLE)) return true; if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(p, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(p); return false; });
    },
  };
})() : null;

let lastT = 0, drawnAt = -1e9;
let frame1 = true;
function render() {
  if (frame1) performance.mark('live:frame0');
  requestAnimationFrame(render);
  // (about sixty frames a second at most: a faster screen gets no more. A frame due sooner than 10ms after the last
  // drawn one is skipped, so 120 Hz draws every other frame and 60 or 90 Hz every one)
  const ms = performance.now(); if (ms - drawnAt < 10) return; drawnAt = ms;
  perf?.begin();
  const t = nowS(), dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
  roll(t); landed(t);
  const s = sunNow();
  if (t - shotAt > (CARS_NOW ? 22 : shot.hold) || (!SHOTS[P.get('shot')] && shot.night !== s.elev < -4 && t - shotAt > 4)) { nextShot(t); }
  light(s.elev);

  // the globe turns to where the visits are
  turn(t, dt);
  showTake(t);
  uni.uSun.value.set(...toVec(s.lat, s.lon));
  uni.uTime.value = t;

  // a slow push in over the shot, centred on the dome
  // (and the drift of a long lens on a head that's never quite still: a few of the photo's pixels, slowly)
  const k = Math.min(1, (t - shotAt) / shot.hold), z = 0.985 - 0.06 * (k * k * (3 - 2 * k));
  const w = shot.W * z, h = shot.H * z;
  const dx = 4 * Math.sin(t * 0.23) + 2.2 * Math.sin(t * 0.61 + 1.3) + 0.5 * Math.sin(t * 2.9), dy = 3 * Math.sin(t * 0.19 + 2) + 1.6 * Math.sin(t * 0.53) + 0.4 * Math.sin(t * 3.3 + 1);
  const win = { x: (shot.cx - w * (shot.cx / shot.W)) + dx, y: (shot.cy - h * (shot.cy / shot.H)) + dy, w, h };
  frame(shot, win);

  // the dome into its own layer
  const sw = sphereRT.width, sh = sphereRT.height;
  uni.uRes.value.set(sw, sh); dotMat.uniforms.uPx.value = sw / 1320;
  labelMat.uniforms.uH.value = 0.058 * Math.min(1.7, Math.max(1, 760 / shot.r));
  arcMat.uniforms.uWidth.value = 1.9 * (sw / 1320) * Math.min(1.2, Math.max(0.55, (shot.r / shot.W) * 2.6));
  renderer.setRenderTarget(sphereRT); renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, camera);
  if (RAW) { renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, camera); return; }

  // its glow, at three sizes
  bright.u.uIn.value = sphereRT.texture; bright.u.uFront.value = comp.u.uFront.value; bright.u.uWin.value.copy(comp.u.uWin.value); renderer.setRenderTarget(b[0]); renderer.render(bright.s, quadCam);
  for (let i = 0; i < 3; i++) {
    const src = i ? b[i * 2 - 2] : b[0], a = b[i * 2], c = b[i * 2 + 1];
    if (i) { blur.u.uIn.value = src.texture; blur.u.uDir.value.set(0, 0); renderer.setRenderTarget(a); renderer.render(blur.s, quadCam); }
    for (let r2 = 0; r2 < BLOOM.rounds; r2++) {
      blur.u.uIn.value = a.texture; blur.u.uDir.value.set(BLOOM.spread / a.width, 0); renderer.setRenderTarget(c); renderer.render(blur.s, quadCam);
      blur.u.uIn.value = c.texture; blur.u.uDir.value.set(0, BLOOM.spread / a.height); renderer.setRenderTarget(a); renderer.render(blur.s, quadCam);
    }
  }

  // the screen's light, eased
  avg.u.uSphere.value = sphereRT.texture; avg.u.uB3.value = b[4].texture; avg.u.uDome.value.copy(comp.u.uDome.value);
  renderer.setRenderTarget(avgRT); renderer.render(avg.s, quadCam);

  // over the photo (with its traffic on it, if it has roads)
  comp.u.uPlate.value = shot.roads ? drive(shot, dt) : shot.tex;
  comp.u.uSphere.value = sphereRT.texture; comp.u.uB1.value = b[0].texture; comp.u.uB2.value = b[2].texture; comp.u.uB3.value = b[4].texture;
  comp.u.uTime.value = t; comp.u.uRes.value.set(W, H);
  renderer.setRenderTarget(null); renderer.render(comp.s, quadCam);
  if (snap && myVisit) { snap = false; card(); }
  perf?.end();
  if (frame1) { frame1 = false; performance.mark('live:frame1'); setTimeout(afterFirst, 0); }
}
if (P.has('debug')) window.__live = { hello, bright, BLOOM, roads: () => shot.roads, deckCar, deckPose, THREE, arcMat, arcGeo, dotMat, dotGeo, uni, camera, earth, scene, SHOTS, comp, face, addLabel, take, due, nowS, dimMat, visit: () => myVisit };
render();
