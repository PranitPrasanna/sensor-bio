// Sensor Bio — 3D digital twin (WebGL via Three.js, vendored, MIT).
// One renderer is kept for the page's lifetime and its canvas is moved into the
// newest mount after each app re-render, so animation and mood transitions persist.
import * as THREE from '../vendor/three.module.min.js';

const PALETTES = {
  balanced:   { body:'#a996ff', belly:'#f1ecff', leaf:'#2fd39a', foot:'#7f66f2', ring:'#6a4bff', glow:'#ece6ff', cheek:'#ff8fa3' },
  stressed:   { body:'#ffad6b', belly:'#fff0e2', leaf:'#8fd14f', foot:'#f07d2e', ring:'#ff8a3d', glow:'#ffe8d4', cheek:'#ff6f7d' },
  tired:      { body:'#9fb6ff', belly:'#eef3ff', leaf:'#7fc7a8', foot:'#7590f0', ring:'#4f7dff', glow:'#e4ecff', cheek:'#f4a3c0' },
  overloaded: { body:'#ff8d86', belly:'#ffe9e7', leaf:'#b5c95a', foot:'#f0605d', ring:'#ff4f6d', glow:'#ffe0e4', cheek:'#ff5c78' }
};
// Numeric pose targets; every frame the live pose eases toward the target.
const POSES = {
  balanced:   { breathe:1.0,  amp:1.0, hop:1.0, eye:1.0,  droop:0,   brow:0, smile:1, frown:0, o:0, sweat:0, zzz:0, sparkle:1,   jitter:0,  pulse:.8 },
  stressed:   { breathe:2.3,  amp:.75, hop:.15, eye:1.08, droop:.15, brow:1, smile:0, frown:1, o:0, sweat:1, zzz:0, sparkle:.2,  jitter:1,  pulse:2.6 },
  tired:      { breathe:.5,   amp:1.4, hop:0,   eye:.16,  droop:1,   brow:0, smile:0, frown:0, o:1, sweat:0, zzz:1, sparkle:.12, jitter:0,  pulse:.45 },
  overloaded: { breathe:1.7,  amp:1.1, hop:0,   eye:.42,  droop:.85, brow:1, smile:0, frown:1, o:0, sweat:1, zzz:1, sparkle:0,   jitter:.6, pulse:2 }
};

let ctx = null;
let failed = false;

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch { return false; }
}

/** Attach the twin to `mount` (or detach when null). Returns true when 3D is showing. */
export function attachTwin3D(mount, { mood = 'balanced', name = 'Avatar', stage = 1 } = {}) {
  if (!mount) { ctx?.detach(); return false; }
  if (failed || !webglAvailable()) return false;
  try { ctx ||= createTwin(); } catch (err) { failed = true; console.warn('3D twin unavailable; showing the 2D twin.', err); return false; }
  ctx.attach(mount, POSES[mood] ? mood : 'balanced', name, Math.max(0, Math.min(4, Number(stage) || 0)));
  return true;
}

function createTwin() {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'twin-3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.32;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const lookAt = new THREE.Vector3(0, 1.12, 0);

  scene.add(new THREE.HemisphereLight('#efe9ff', '#1a1240', 0.32));
  const key = new THREE.DirectionalLight('#fff1e0', 3.1);
  key.position.set(3, 6, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 2.5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left:-3, right:3, top:4, bottom:-1.5, near:1, far:16 });
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9b7dff', 3.2); rim.position.set(-4, 3.5, -3.5); scene.add(rim);
  const rim2 = new THREE.DirectionalLight('#ff9a52', 2.0); rim2.position.set(4.5, 2.2, -3); scene.add(rim2);
  const glowLight = new THREE.PointLight('#ffffff', 3.2, 5, 1.6); glowLight.position.set(0, 0.35, 1.6); scene.add(glowLight);

  // ---------- Stage ----------
  const stage = new THREE.Group(); scene.add(stage);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.86, 0.22, 96),
    new THREE.MeshPhysicalMaterial({ color:'#1b1340', roughness:.45, metalness:0, clearcoat:.55, clearcoatRoughness:.35 }));
  plinth.position.y = -0.11; plinth.receiveShadow = true; stage.add(plinth);
  const insetMat = new THREE.MeshPhysicalMaterial({ color:'#251a55', roughness:.4, clearcoat:.8, clearcoatRoughness:.25, sheen:.6, sheenColor:'#9b7dff' });
  const inset = new THREE.Mesh(new THREE.CircleGeometry(1.5, 96), insetMat);
  inset.rotation.x = -Math.PI / 2; inset.position.y = 0.002; inset.receiveShadow = true; stage.add(inset);
  const ringMat = new THREE.MeshBasicMaterial({ color:'#93bd76', transparent:true, opacity:.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.61, 0.022, 12, 160), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.006; stage.add(ring);
  const pulseMat = new THREE.MeshBasicMaterial({ color:'#93bd76', transparent:true, opacity:0, depthWrite:false });
  const pulse = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.06, 128), pulseMat);
  pulse.rotation.x = -Math.PI / 2; pulse.position.y = 0.01; stage.add(pulse);

  // Soft contact shadow: grounds the twin and reacts to hops.
  const contactMat = new THREE.MeshBasicMaterial({ map: radialTexture('rgba(4,2,16,0.85)'), transparent: true, depthWrite: false, opacity: .95 });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.7), contactMat);
  contact.rotation.x = -Math.PI / 2; contact.position.set(0, 0.006, 0.08); stage.add(contact);

  // Orbits with small glowing moons, echoing the 2D design language.
  const orbitMat = new THREE.MeshBasicMaterial({ color:'#93bd76', transparent:true, opacity:.45, depthWrite:false });
  const moonMat = new THREE.MeshPhysicalMaterial({ color:'#ffffff', emissive:'#93bd76', emissiveIntensity:.6, roughness:.2, clearcoat:1 });
  const orbits = [[2.15, 1.25, .35, .22], [2.45, 1.05, -.5, -.15]].map(([r, tiltX, tiltZ, speed], i) => {
    const g = new THREE.Group(); g.rotation.set(tiltX, 0, tiltZ); g.position.y = 1.25;
    const spin = new THREE.Group(); g.add(spin);
    spin.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.007, 6, 200), orbitMat));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(i ? 0.06 : 0.085, 24, 16), moonMat);
    moon.position.x = r; spin.add(moon); spin.userData.speed = speed; spin.rotation.z = i * 2.4;
    stage.add(g); return spin;
  });

  // ---------- Character ----------
  const twin = new THREE.Group(); stage.add(twin);
  const body = new THREE.Group(); twin.add(body);       // breathes/leans
  const mats = {
    body: new THREE.MeshPhysicalMaterial({ color:'#bcd6a2', roughness:.5, clearcoat:.35, clearcoatRoughness:.4, sheen:.35, sheenRoughness:.6, sheenColor:'#fff6e8' }),
    belly: new THREE.MeshPhysicalMaterial({ color:'#eaf3dc', roughness:.6, sheen:.25, sheenColor:'#ffffff' }),
    foot: new THREE.MeshPhysicalMaterial({ color:'#9cbf82', roughness:.45, clearcoat:.4 }),
    leaf: new THREE.MeshPhysicalMaterial({ color:'#78aa5c', roughness:.4, clearcoat:.5, sheen:.6, sheenColor:'#e8ffd8', side:THREE.DoubleSide }),
    eye: new THREE.MeshPhysicalMaterial({ color:'#26301f', roughness:.12, clearcoat:1 }),
    shine: new THREE.MeshBasicMaterial({ color:'#ffffff' }),
    cheek: new THREE.MeshStandardMaterial({ color:'#f3a9a1', roughness:.8, transparent:true, opacity:.6 }),
    mouth: new THREE.MeshStandardMaterial({ color:'#4f5c45', roughness:.6 })
  };
  const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

  // Egg-shaped body from a lathe profile: wider at the hips, softly domed head.
  const profile = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; const r = Math.pow(Math.sin(Math.PI * t), 0.72) * (1.0 - 0.2 * t); profile.push(new THREE.Vector2(Math.max(r, 1e-4), t * 2.1)); }
  const torso = shadowed(new THREE.Mesh(new THREE.LatheGeometry(profile, 96), mats.body));
  torso.position.y = 0.16; body.add(torso);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mats.belly);
  belly.scale.set(0.56, 0.6, 0.24); belly.position.set(0, 0.86, 0.66); body.add(belly);

  const face = new THREE.Group(); face.position.set(0, 1.56, 0); body.add(face);
  const eyes = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(s * 0.29, 0, 0.71); g.rotation.y = s * 0.38;
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 24), mats.eye); e.scale.z = 0.55; g.add(e);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mats.shine); sh.position.set(0.035, 0.04, 0.05); g.add(sh);
    const sh2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), mats.shine); sh2.position.set(-0.03, -0.035, 0.055); g.add(sh2);
    face.add(g); return g;
  });
  const brows = [-1, 1].map(s => {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.13, 4, 10), mats.mouth);
    b.position.set(s * 0.29, 0.18, 0.61); b.rotation.set(0, s * 0.38, Math.PI / 2); face.add(b); return b;
  });
  const cheeks = [-1, 1].map(s => {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), mats.cheek);
    c.scale.set(1, 0.6, 0.25); c.position.set(s * 0.5, -0.17, 0.67); c.rotation.y = s * 0.7; face.add(c); return c;
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.026, 10, 32, Math.PI), mats.mouth);
  smile.rotation.set(-0.35, 0, Math.PI); smile.position.set(0, -0.1, 0.875);
  const frown = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 10, 32, Math.PI), mats.mouth);
  frown.position.set(0, -0.27, 0.875);
  const oMouth = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), mats.mouth);
  oMouth.scale.set(1, 1.2, 0.4); oMouth.position.set(0, -0.22, 0.875);
  face.add(smile, frown, oMouth);

  // Sprout leaves: extruded bezier shapes on a small stem.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.bezierCurveTo(0.34, 0.14, 0.44, 0.56, 0, 0.98); leafShape.bezierCurveTo(-0.44, 0.56, -0.34, 0.14, 0, 0);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth:0.02, bevelEnabled:true, bevelThickness:0.025, bevelSize:0.025, bevelSegments:4, curveSegments:32 });
  leafGeo.translate(0, 0, -0.01);
  const sprout = new THREE.Group(); sprout.position.set(0, 2.22, 0); body.add(sprout);
  const stem = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 12), mats.leaf)); stem.position.y = 0.06; sprout.add(stem);
  const leaves = [[-1, 0.62, 0.5], [1, 0.48, -0.4]].map(([s, size, yaw]) => {
    const pivot = new THREE.Group(); pivot.position.y = 0.15; pivot.rotation.y = yaw;
    const leaf = shadowed(new THREE.Mesh(leafGeo, mats.leaf)); leaf.scale.setScalar(size); pivot.add(leaf);
    pivot.userData = { side: s, base: s * 0.75 }; sprout.add(pivot); return pivot;
  });

  // ---------- Evolution parts (shown by stage) ----------
  const bud = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), mats.leaf)); bud.scale.set(1, 1.35, 1); bud.position.y = 0.2; sprout.add(bud);
  const extraLeaves = [[-1, 0.42, 2.2], [1, 0.38, -2.4]].map(([s, size, yaw]) => {
    const pivot = new THREE.Group(); pivot.position.y = 0.12; pivot.rotation.y = yaw;
    const leaf = shadowed(new THREE.Mesh(leafGeo, mats.leaf)); leaf.scale.setScalar(size); pivot.add(leaf);
    pivot.userData = { side: s }; sprout.add(pivot); return pivot;
  });
  const petalMat = new THREE.MeshPhysicalMaterial({ color:'#ffb3c7', roughness:.35, clearcoat:.6, sheen:.5, sheenColor:'#fff0f5' });
  const heartMat = new THREE.MeshPhysicalMaterial({ color:'#ffc24b', emissive:'#ff9a1f', emissiveIntensity:.35, roughness:.3, clearcoat:1 });
  const flower = new THREE.Group(); flower.position.y = 0.36; sprout.add(flower);
  flower.add(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), heartMat)));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, pet = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12), petalMat)); pet.scale.set(1, 0.32, 0.62); pet.position.set(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13); pet.rotation.y = -a; flower.add(pet); }
  flower.rotation.x = 0.5;
  const crownMat = new THREE.MeshPhysicalMaterial({ color:'#ffd36b', emissive:'#ffb020', emissiveIntensity:.55, metalness:.3, roughness:.25, clearcoat:1 });
  const crown = new THREE.Group(); crown.position.set(0, 2.08, 0); body.add(crown);
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, gem = shadowed(new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), crownMat)); gem.position.set(Math.cos(a) * 0.42, 0.05 + (i % 2) * 0.05, Math.sin(a) * 0.42); crown.add(gem); }
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('#ffe7a8'), transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending }));
  aura.scale.set(4.4, 4.4, 1); aura.position.y = 1.25; stage.add(aura);
  let growth = 1;
  function applyStage(s) {
    growth = s;
    twin.scale.setScalar(0.8 + 0.06 * s);                    // grows a little with each stage
    bud.visible = s === 0; leaves.forEach(l => { l.visible = s >= 1; }); extraLeaves.forEach(l => { l.visible = s >= 2; });
    flower.visible = s >= 2; flower.scale.setScalar(s >= 4 ? 1.35 : 1);
    orbits.forEach((o, i) => { o.parent.visible = s >= 3 + i; });
    crown.visible = s >= 4; aura.material.opacity = s >= 4 ? 0.5 : s >= 3 ? 0.28 : 0;
  }

  const arms = [-1, 1].map(s => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.8, 1.12, 0.08);
    const arm = shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.3, 8, 16), mats.body)); arm.position.y = -0.24; pivot.add(arm);
    pivot.userData.side = s; body.add(pivot); return pivot;
  });
  const feet = [-1, 1].map(s => {
    const f = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mats.foot));
    f.scale.set(0.27, 0.15, 0.34); f.position.set(s * 0.4, 0.13, 0.16); twin.add(f); return f;
  });

  // Sweat drop (stress) and floating Z's (fatigue).
  const dropMat = new THREE.MeshPhysicalMaterial({ color:'#9fd0e6', roughness:.05, clearcoat:1, transparent:true, opacity:0 });
  const drop = new THREE.Group();
  drop.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), dropMat));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 24), dropMat); tip.position.y = 0.085; drop.add(tip);
  body.add(drop);
  const zTex = textTexture('z');
  const zs = [0, 1, 2].map(i => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:zTex, color:'#6a4bff', transparent:true, opacity:0, depthWrite:false })); sp.userData.phase = i / 3; scene.add(sp); return sp; });

  // Sparkles drifting around the twin.
  const N = 70, pos = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, r = 1.4 + Math.random() * 1.3, y = Math.random() * 3; seeds.push([a, r, y, 0.3 + Math.random() * 0.7]); }
  const sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = new THREE.PointsMaterial({ size:0.11, map:starTexture(), color:'#a8c98c', transparent:true, opacity:1, depthWrite:false, sizeAttenuation:true });
  const sparks = new THREE.Points(sparkGeo, sparkMat); scene.add(sparks);

  // ---------- State, input, loop ----------
  const live = { ...POSES.balanced }; let target = POSES.balanced;
  const col = { body:new THREE.Color(), belly:new THREE.Color(), leaf:new THREE.Color(), foot:new THREE.Color(), ring:new THREE.Color(), glow:new THREE.Color(), cheek:new THREE.Color() };
  let mount = null, resizeObs = null, visible = true, running = false, settleFrames = 0;
  let yaw = 0, yawTarget = 0, dragging = false, dragMoved = 0, lastX = 0, lastDrag = 0;
  const pointer = new THREE.Vector2(); let hopT = -10, blinkAt = 2;
  const clock = new THREE.Clock(); let t = 0;

  const setTargetColors = (mood, instant) => { const p = PALETTES[mood]; for (const k in col) col[k].set(p[k]); if (instant) applyColors(1); };
  function applyColors(k) {
    mats.body.color.lerp(col.body, k); mats.belly.color.lerp(col.belly, k); mats.leaf.color.lerp(col.leaf, k); mats.foot.color.lerp(col.foot, k);
    ringMat.color.lerp(col.ring, k); pulseMat.color.copy(ringMat.color); orbitMat.color.copy(ringMat.color); moonMat.emissive.copy(ringMat.color);
    sparkMat.color.copy(ringMat.color); glowLight.color.copy(ringMat.color); mats.cheek.color.lerp(col.cheek, k);
  }

  canvas.addEventListener('pointerdown', e => { dragging = true; dragMoved = 0; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect(); pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (dragging) { const dx = e.clientX - lastX; lastX = e.clientX; dragMoved += Math.abs(dx); yawTarget += dx * 0.012; lastDrag = t; }
    wake();
  });
  const endDrag = () => { if (dragging && dragMoved < 4) hopT = t; dragging = false; wake(); };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => pointer.set(0, 0));
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; loop(); });
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting && !document.hidden; loop(); });
  io.observe(canvas);
  reduceMotion.addEventListener?.('change', wake);

  function wake() { settleFrames = 120; loop(); }
  function loop() {
    const should = !!mount && visible && (!reduceMotion.matches || settleFrames > 0 || dragging);
    if (should === running) return; running = should;
    renderer.setAnimationLoop(should ? frame : null);
    if (should) clock.getDelta();
  }
  function resize() {
    if (!mount) return; const w = Math.max(1, mount.clientWidth), h = Math.max(1, mount.clientHeight);
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const dist = 7.9 * Math.max(1, 1.15 / camera.aspect);           // keep the twin framed on narrow cards
    camera.position.set(0, 2.2, dist); camera.lookAt(lookAt); camera.updateProjectionMatrix();
    if (!running) renderer.render(scene, camera);
  }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05); const still = reduceMotion.matches;
    if (!still) t += dt; if (settleFrames > 0) settleFrames--;
    if (still && settleFrames <= 0 && !dragging) loop();
    const k = still ? 1 : 1 - Math.exp(-dt * 3.2);
    for (const p in live) live[p] += (target[p] - live[p]) * k;
    applyColors(still ? 1 : 1 - Math.exp(-dt * 2.5));
    const L = live;

    // Drag to spin; eases back to a three-quarter view after a pause.
    if (!dragging && t - lastDrag > 1.8) yawTarget += (0 - yawTarget) * (1 - Math.exp(-dt * 1.4));
    yaw += (yawTarget - yaw) * (still ? 1 : 1 - Math.exp(-dt * 8));
    twin.rotation.y = yaw + pointer.x * 0.28;

    const breath = Math.sin(t * L.breathe * 2.1);
    body.scale.set(1 - 0.013 * L.amp * breath, 1 + 0.028 * L.amp * breath, 1 - 0.013 * L.amp * breath);
    const hopIdle = Math.pow(Math.max(0, Math.sin(t * 2.2)), 6) * 0.07 * L.hop;
    const poke = t - hopT < 0.7 ? Math.sin(((t - hopT) / 0.7) * Math.PI) * 0.45 : 0;
    twin.position.y = hopIdle + poke;
    const lift = Math.min(1, twin.position.y / 0.5); contact.scale.setScalar(1 - lift * 0.35); contactMat.opacity = 0.7 * (1 - lift * 0.6);
    twin.position.x = Math.sin(t * 41) * 0.012 * L.jitter;
    body.rotation.z = Math.sin(t * 0.55) * 0.05 * L.droop;
    body.rotation.x = 0.07 * L.droop - pointer.y * 0.08;
    face.position.y = 1.56 - 0.04 * L.droop;

    // Blink every few seconds; tired eyes stay heavy.
    if (t > blinkAt) blinkAt = t + 2.5 + Math.random() * 3;
    const blink = blinkAt - t < 0.12 ? 0.1 : 1;
    eyes.forEach(e => { e.scale.y = Math.max(0.08, L.eye * blink); e.position.y = -0.03 * (1 - L.eye); });
    brows.forEach((b, i) => { const s = i ? 1 : -1; b.scale.setScalar(Math.max(0.001, L.brow)); b.rotation.z = Math.PI / 2 + s * 0.38 * L.brow; });
    smile.scale.setScalar(Math.max(0.001, L.smile + (poke > 0 ? 0.25 : 0)));
    frown.scale.setScalar(Math.max(0.001, L.frown)); oMouth.scale.set(Math.max(0.001, L.o), Math.max(0.001, L.o * 1.2), 0.4);
    cheeks.forEach(c => { c.material.opacity = 0.45 + 0.25 * L.frown; });

    leaves.forEach((p, i) => { const s = p.userData.side; p.rotation.z = s * (0.62 + 0.75 * L.droop) + Math.sin(t * 1.4 + i) * 0.07 * (1 - L.droop * 0.6); p.rotation.x = 0.25 * L.droop; });
    extraLeaves.forEach((p, i) => { p.rotation.z = p.userData.side * (0.9 + 0.6 * L.droop) + Math.sin(t * 1.2 + i * 2) * 0.06; });
    flower.rotation.y = t * 0.35; crown.rotation.y = -t * 0.25; aura.material.rotation = t * 0.05;
    arms.forEach(p => {
      const s = p.userData.side; const env = poke > 0 && s > 0 ? Math.sin(((t - hopT) / 0.7) * Math.PI) : 0;
      const wave = env * (2.1 + Math.sin(t * 18) * 0.3);           // right arm waves hello when poked
      p.rotation.z = s * (0.42 - 0.26 * L.droop + wave) + s * Math.sin(t * L.breathe * 2.1) * 0.04 + Math.sin(t * 33) * 0.03 * L.jitter;
    });

    const dp = (t * 0.6) % 1; drop.position.set(0.66, 1.95 - dp * 0.55, 0.42); drop.scale.setScalar(0.7 + 0.3 * L.sweat);
    dropMat.opacity = L.sweat * Math.sin(dp * Math.PI) * 0.92;
    zs.forEach(z => {
      const ph = (t * 0.22 + z.userData.phase) % 1;
      const world = new THREE.Vector3(0.75 + ph * 0.7, 2.55 + ph * 1.0, 0.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), twin.rotation.y);
      z.position.copy(world).add(twin.position); z.scale.setScalar(0.22 + ph * 0.28); z.material.opacity = L.zzz * Math.sin(ph * Math.PI);
    });
    const p = sparkGeo.attributes.position.array;
    seeds.forEach(([a, r, y, sp], i) => { const ang = a + t * 0.12 * sp; p[i * 3] = Math.cos(ang) * r; p[i * 3 + 1] = (y + t * 0.18 * sp) % 3.1; p[i * 3 + 2] = Math.sin(ang) * r; });
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = Math.min(1, L.sparkle + (poke > 0 ? 1 : 0)) * (0.55 + 0.45 * Math.sin(t * 2));
    sparkMat.size = 0.11 + (poke > 0 ? 0.06 : 0);

    orbits.forEach(o => { o.rotation.z += dt * o.userData.speed * (still ? 0 : 1); });
    const pp = (t * L.pulse * 0.45) % 1; pulse.scale.setScalar(1 + pp * 0.62); pulseMat.opacity = (1 - pp) * 0.5 * (still ? 0 : 1);
    ringMat.opacity = 0.75 + 0.25 * Math.sin(t * L.pulse * 2);
    renderer.render(scene, camera);
  }

  setTargetColors('balanced', true);
  return {
    canvas,
    attach(el, mood, name, stage = 1) {
      const moodChanged = target !== POSES[mood] || stage !== growth; applyStage(stage);
      target = POSES[mood]; setTargetColors(mood, !mount);
      if (!mount) Object.assign(live, target);
      if (canvas.parentElement !== el) el.prepend(canvas);
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', `${name}, your 3D avatar (stage ${stage + 1} of 5), looks ${mood}. Drag to turn ${name} around.`);
      el.closest('.twin-scene')?.classList.add('is-3d');
      mount = el; resizeObs?.disconnect(); resizeObs = new ResizeObserver(resize); resizeObs.observe(el);
      resize(); if (moodChanged || reduceMotion.matches) wake(); else loop();
    },
    detach() { mount = null; resizeObs?.disconnect(); loop(); }
  };
}

function studioEnvironment(renderer) {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16); const colors = []; const top = new THREE.Color('#ffffff'), bot = new THREE.Color('#dfe6d8'), c = new THREE.Color();
  for (let i = 0; i < geo.attributes.position.count; i++) { const y = geo.attributes.position.getY(i) / 10; c.copy(bot).lerp(top, (y + 1) / 2); colors.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side:THREE.BackSide, vertexColors:true })));
  const box = (x, y, z, w, h, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color:new THREE.Color(i, i, i), side:THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  box(0, 8, 3, 8, 5, 3.2); box(-7, 3, 4, 3, 5, 1.6); box(7, 2, -4, 3, 5, 1.2);
  const pm = new THREE.PMREMGenerator(renderer); const tex = pm.fromScene(env, 0.04).texture; pm.dispose(); return tex;
}
function radialTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, color); grd.addColorStop(.45, color.replace(/[\d.]+\)$/, '0.22)')); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(.25, 'rgba(255,255,255,.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.beginPath(); g.moveTo(32, 0); g.quadraticCurveTo(36, 28, 64, 32); g.quadraticCurveTo(36, 36, 32, 64); g.quadraticCurveTo(28, 36, 0, 32); g.quadraticCurveTo(28, 28, 32, 0); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function textTexture(ch) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.font = '800 104px Manrope, "DM Sans", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
