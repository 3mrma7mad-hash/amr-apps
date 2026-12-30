import * as THREE from 'three';
import { GLTFLoader } from './monster-gltf-loader.js';

/* ---------- helpers ---------- */

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, col] of stops) grd.addColorStop(p, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,235,190,1)');
  grd.addColorStop(0.35, 'rgba(255,150,60,0.75)');
  grd.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* measure a model's real on-screen bounds, skinning included */
function measure(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const pos = o.geometry.attributes.position;
    if (!pos) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const step = Math.max(1, Math.floor(pos.count / 5000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i);
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      box.expandByPoint(v);
    }
  });
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return { min: box.min.clone(), max: box.max.clone(), size, center };
}

/* ---------- scene ---------- */

export function start(CONFIG) {
  const D = document;
  D.documentElement.style.cssText = 'margin:0;padding:0;height:100%;background:#04050a;overflow:hidden';
  D.body.style.cssText =
    'margin:0;padding:0;height:100%;background:#04050a;overflow:hidden;touch-action:none;' +
    '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent';

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure ?? 1.15;
  renderer.domElement.style.cssText =
    'display:block;position:fixed;inset:0;width:100%;height:100%;opacity:0;transition:opacity 900ms ease';
  D.body.appendChild(renderer.domElement);

  const vignette = D.createElement('div');
  vignette.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:2;' +
    'background:radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 32%, rgba(0,0,0,0.35) 66%, rgba(0,0,0,0.88) 100%)';
  D.body.appendChild(vignette);

  const scene = new THREE.Scene();
  scene.background = radialTexture(
    [
      [0, CONFIG.bgCenter || '#151a2c'],
      [0.45, CONFIG.bgMid || '#0a0c16'],
      [1, '#04050a'],
    ],
    512
  );
  scene.fog = new THREE.FogExp2(0x05060c, CONFIG.fogDensity ?? 0.085);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 200);

  /* floor */
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(16, 64),
    new THREE.MeshStandardMaterial({ color: 0x0b0b12, roughness: 0.85, metalness: 0.15 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  scene.add(floor);

  /* glowing ring under the creature */
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(CONFIG.ring || 0x3f6dff),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.52, 96), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  scene.add(ring);

  const ringInner = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.115, 96),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(CONFIG.ring || 0x3f6dff),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  ringInner.rotation.x = -Math.PI / 2;
  ringInner.position.y = 0.004;
  scene.add(ringInner);

  /* soft light pool on the floor */
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({
      map: radialTexture([
        [0, CONFIG.pool || 'rgba(90,120,255,0.30)'],
        [0.5, 'rgba(40,50,120,0.10)'],
        [1, 'rgba(0,0,0,0)'],
      ]),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.003;
  scene.add(pool);

  /* contact shadow */
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({
      map: radialTexture([
        [0, 'rgba(0,0,0,0.85)'],
        [0.45, 'rgba(0,0,0,0.45)'],
        [1, 'rgba(0,0,0,0)'],
      ]),
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  scene.add(shadow);

  /* lights */
  scene.add(new THREE.HemisphereLight(CONFIG.skyColor || 0x9fb8ff, CONFIG.groundColor || 0x120a16, CONFIG.ambient ?? 0.45));

  const key = new THREE.DirectionalLight(CONFIG.keyColor || 0xfff0dd, CONFIG.keyIntensity ?? 2.4);
  key.position.set(4.0, 7.0, 5.0);
  scene.add(key);

  const fill = new THREE.DirectionalLight(new THREE.Color(CONFIG.fillColor || 0xbfd0ff), CONFIG.fillIntensity ?? 1.35);
  fill.position.set(-1.5, 2.4, 6.5);
  scene.add(fill);

  const rimA = new THREE.DirectionalLight(new THREE.Color(CONFIG.rimAColor || 0x6f8cff), CONFIG.rimAIntensity ?? 2.2);
  rimA.position.set(-5.0, 3.6, -4.2);
  scene.add(rimA);

  const rimB = new THREE.DirectionalLight(new THREE.Color(CONFIG.rimBColor || 0xff5a2a), CONFIG.rimBIntensity ?? 1.6);
  rimB.position.set(4.6, 2.0, -3.0);
  scene.add(rimB);

  const under = new THREE.PointLight(new THREE.Color(CONFIG.ring || 0x3f6dff), 6, 8, 2);
  under.position.set(0, 0.25, 0.6);
  scene.add(under);

  /* embers */
  const EMBERS = 90;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(EMBERS * 3);
  const seed = new Float32Array(EMBERS);
  for (let i = 0; i < EMBERS; i++) {
    const r = 0.6 + Math.random() * 3.4;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * 4.2;
    pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = Math.random() * Math.PI * 2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const embers = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: dotTexture(),
      size: 0.07,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    })
  );
  scene.add(embers);

  /* ---------- model ---------- */

  const pivot = new THREE.Group();
  scene.add(pivot);

  let mixer = null;
  let idleAction = null;
  let attackActions = [];
  let modelHeight = 2;
  let ready = false;

  const clock = new THREE.Clock();
  let t = 0;
  let nextAttack = 4 + Math.random() * 4;

  const loader = new GLTFLoader();
  loader.load(
    CONFIG.model,
    (gltf) => {
      const root = gltf.scene;
      pivot.add(root);

      if (gltf.animations.length) {
        mixer = new THREE.AnimationMixer(root);
        const idleClip =
          gltf.animations.find((a) => CONFIG.idleClip.test(a.name)) ||
          gltf.animations.find((a) => /idle/i.test(a.name)) ||
          gltf.animations[0];
        idleAction = mixer.clipAction(idleClip);
        idleAction.play();

        const want = CONFIG.attackClip || /attack|punch|headbutt|bite|weapon|hit/i;
        attackActions = gltf.animations
          .filter((a) => a !== idleClip && want.test(a.name) && !/death|no$|yes$/i.test(a.name))
          .map((a) => {
            const act = mixer.clipAction(a);
            act.setLoop(THREE.LoopOnce, 1);
            act.clampWhenFinished = true;
            return act;
          });

        mixer.update(0.6);
        root.updateMatrixWorld(true);
      }

      /* scale + place using the real posed bounds */
      const m = measure(root);
      const scale = (CONFIG.height || 2) / Math.max(m.size.y, 0.0001);
      root.scale.multiplyScalar(scale);
      root.position.set(-m.center.x * scale, -m.min.y * scale, -m.center.z * scale);
      modelHeight = m.size.y * scale;

      /* glowing eyes */
      if (CONFIG.eyes) {
        const e = CONFIG.eyes;
        const w = m.size.x * scale;
        const hgt = m.size.y * scale;
        const eyeTex = radialTexture([
          [0, 'rgba(255,255,255,1)'],
          [0.25, e.color || 'rgba(255,60,20,0.95)'],
          [0.6, 'rgba(255,20,0,0.35)'],
          [1, 'rgba(255,0,0,0)'],
        ]);
        const eyeMat = new THREE.SpriteMaterial({
          map: eyeTex, color: 0xffffff, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
        });
        const eyeSize = (e.size ?? 0.16) * Math.max(1, hgt / 2);
        for (const sx of [-1, 1]) {
          const sp = new THREE.Sprite(eyeMat.clone());
          sp.material.opacity = e.opacity ?? 1;
          sp.scale.setScalar(eyeSize);
          sp.position.set(
            sx * (e.x ?? 0.075) * w,
            (e.y ?? 0.72) * hgt,
            (e.z ?? 0.14) * w
          );
          pivot.add(sp);
        }
        const eyeLight = new THREE.PointLight(new THREE.Color(e.light || 0xff2a10), e.lightIntensity ?? 2.2, 2.6, 2);
        eyeLight.position.set(0, (e.y ?? 0.72) * hgt, (e.z ?? 0.14) * w + 0.15);
        pivot.add(eyeLight);
      }

      pivot.position.y = CONFIG.hover ?? 0;
      pivot.rotation.y = CONFIG.facing ?? 0;

      if (mixer) {
        mixer.addEventListener('finished', (e) => {
          if (attackActions.includes(e.action)) {
            e.action.fadeOut(0.35);
            idleAction.reset().fadeIn(0.35).play();
          }
        });
      }

      /* frame the camera */
      const vfov = (camera.fov * Math.PI) / 180;
      const fitH = (modelHeight * 1.42) / 2 / Math.tan(vfov / 2);
      const fitW = (m.size.x * scale * 1.35) / 2 / Math.tan(vfov / 2) / (window.innerWidth / window.innerHeight);
      baseDist = Math.max(fitH, fitW) * (CONFIG.zoom ?? 1);
      dist = baseDist;
      targetY = pivot.position.y + modelHeight * 0.56;
      camera.position.set(0, targetY + 0.18, dist);
      camera.lookAt(0, targetY, 0);

      /* shadow + pool sized to the creature */
      const sw = Math.max(m.size.x, m.size.z) * scale * 1.5;
      shadow.scale.setScalar(Math.max(0.6, sw / 3.2));
      pool.scale.setScalar(Math.max(0.7, (m.size.x * scale) / 3));

      ready = true;
      renderer.domElement.style.opacity = '1';
    },
    undefined,
    (err) => {
      console.error('model load failed', err);
      renderer.domElement.style.opacity = '1';
    }
  );

  /* ---------- interaction ---------- */

  let yaw = 0;
  let pitch = 0;
  let yawVel = 0;
  let pitchVel = 0;
  let baseDist = 6;
  let dist = 6;
  let targetY = 1.1;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastMove = 0;
  let pinchStart = 0;
  let pinchDist0 = 0;
  const pointers = new Map();

  const el = renderer.domElement;

  function down(e) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture?.(e.pointerId);
    if (pointers.size === 1) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastMove = performance.now();
      yawVel = 0;
      pitchVel = 0;
    } else if (pointers.size === 2) {
      dragging = false;
      const [a, b] = [...pointers.values()];
      pinchDist0 = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchStart = dist;
    }
  }

  function move(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const ratio = pinchDist0 / d;
      dist = THREE.MathUtils.clamp(pinchStart * ratio, baseDist * 0.55, baseDist * 1.75);
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw += dx * 0.008;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, -0.5, 0.42);
    yawVel = dx * 0.008;
    pitchVel = dy * 0.004;
    lastMove = performance.now();
  }

  function up(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dragging = false;
    if (pointers.size < 2) pinchDist0 = 0;
  }

  el.addEventListener('pointerdown', down, { passive: true });
  el.addEventListener('pointermove', move, { passive: true });
  el.addEventListener('pointerup', up, { passive: true });
  el.addEventListener('pointercancel', up, { passive: true });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.004, baseDist * 0.55, baseDist * 1.75);
  }, { passive: false });
  el.addEventListener('dblclick', () => {
    dist = baseDist;
    pitch = 0;
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  /* ---------- loop ---------- */

  const camPos = new THREE.Vector3();
  const lookAt = new THREE.Vector3();

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += dt;

    if (!dragging && performance.now() - lastMove > 2200) {
      yaw += (CONFIG.autoRotate ?? 0.22) * dt;
    }
    yaw += yawVel;
    pitch = THREE.MathUtils.clamp(pitch + pitchVel, -0.5, 0.42);
    yawVel *= 0.94;
    pitchVel *= 0.9;

    pivot.rotation.y = yaw + (CONFIG.facing ?? 0);
    pivot.rotation.x = pitch * 0.35;
    if (ready) {
      const bob = CONFIG.hover ? Math.sin(t * 0.9) * 0.05 : 0;
      pivot.position.y = (CONFIG.hover ?? 0) + bob;
    }

    ring.rotation.z = t * 0.12;
    ringInner.rotation.z = -t * 0.2;
    ringMat.opacity = 0.42 + Math.sin(t * 1.6) * 0.12;

    /* embers drift up */
    const p = geo.attributes.position;
    for (let i = 0; i < EMBERS; i++) {
      let y = p.getY(i) + dt * (0.22 + (seed[i] % 0.3));
      if (y > 4.4) {
        y = 0;
        const r = 0.6 + Math.random() * 3.2;
        const a = Math.random() * Math.PI * 2;
        p.setX(i, Math.cos(a) * r);
        p.setZ(i, Math.sin(a) * r);
      }
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.7 + seed[i]) * dt * 0.06);
    }
    p.needsUpdate = true;

    if (mixer) {
      mixer.update(dt);
      nextAttack -= dt;
      if (nextAttack <= 0 && attackActions.length) {
        const act = attackActions[(Math.random() * attackActions.length) | 0];
        idleAction.fadeOut(0.25);
        act.reset().fadeIn(0.2).play();
        nextAttack = (CONFIG.attackEvery ?? 7) + Math.random() * 4;
      }
    }

    camPos.set(Math.sin(0) * 0, targetY + 0.18, dist);
    camera.position.lerp(camPos, 0.12);
    lookAt.set(0, targetY, 0);
    camera.lookAt(lookAt);

    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(frame);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (ready) {
      const vfov = (camera.fov * Math.PI) / 180;
      const fitH = (modelHeight * 1.42) / 2 / Math.tan(vfov / 2);
      const fitW = (modelHeight * 1.35) / 2 / Math.tan(vfov / 2) / (w / h);
      const nd = Math.max(fitH, fitW) * (CONFIG.zoom ?? 1);
      dist = (dist / baseDist) * nd;
      baseDist = nd;
    }
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 220));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) renderer.setAnimationLoop(null);
    else {
      clock.getDelta();
      renderer.setAnimationLoop(frame);
    }
  });

  camera.position.set(0, targetY + 0.18, dist);
  camera.lookAt(0, targetY, 0);
}
