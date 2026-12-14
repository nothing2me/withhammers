import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { PhysicsWorld } from './physics.js';
import { SoftBodyMeshDeformer } from './deform.js';

const WORLD_HALF_H = 5.0;

const sfx = new SoundEngine();
const world = new PhysicsWorld(sfx);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0xffffff, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);

const camera = new THREE.OrthographicCamera(-5, 5, WORLD_HALF_H, -WORLD_HALF_H, 0.1, 20);
camera.position.set(0, 0, 10);

function updateCameraBounds() {
  const aspect = window.innerWidth / window.innerHeight;
  const halfW = WORLD_HALF_H * aspect;
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = WORLD_HALF_H;
  camera.bottom = -WORLD_HALF_H;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  world.setBounds(halfW, WORLD_HALF_H);
}
updateCameraBounds();
window.addEventListener('resize', updateCameraBounds);

function createShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const loader = new THREE.TextureLoader();

function loadSpriteTexture(path, onLoad) {
  const tex = loader.load(path, onLoad);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const shadowTex = createShadowTexture();
const shadowGeo = new THREE.PlaneGeometry(1, 1);

function createShadow(zIndex) {
  const material = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(shadowGeo, material);
  mesh.position.z = zIndex;
  scene.add(mesh);
  return { mesh, material };
}

function updateShadow(shadow, x, floorY, height, baseW, baseH, baseOpacity) {
  const scale = Math.max(0.4, 1.0 - height * 0.09);
  shadow.mesh.position.set(x, floorY + 0.06, shadow.mesh.position.z);
  shadow.mesh.scale.set(baseW * scale, baseH * scale, 1);
  shadow.material.opacity = Math.max(0.05, baseOpacity - height * 0.13);
}

const momongaShadow = createShadow(-0.2);
const anvilShadow = createShadow(-0.25);
const blenderShadow = createShadow(-0.26);

const momongaTex = loadSpriteTexture('./assets/momonga.png', (tex) => {
  world.liquid.initFromTexture(tex, world.momonga.renderW, world.momonga.renderH);
});
const anvilTex = loadSpriteTexture('./assets/anvil.png');
const hammerTex = loadSpriteTexture('./assets/hammer.png');
const blenderBodyTex = loadSpriteTexture('./assets/blender_body.png');
const blenderLidTex = loadSpriteTexture('./assets/blender_lid.png');

// Character mesh hierarchy for directional soft-body deformation
const momongaRoot = new THREE.Group();
momongaRoot.position.z = 0.02;
scene.add(momongaRoot);

const momongaSquishOuter = new THREE.Group();
const momongaSquishScale = new THREE.Group();
const momongaSquishInner = new THREE.Group();
momongaRoot.add(momongaSquishOuter);
momongaSquishOuter.add(momongaSquishScale);
momongaSquishScale.add(momongaSquishInner);

const momongaGeo = new THREE.PlaneGeometry(world.momonga.renderW, world.momonga.renderH, 28, 28);
const momongaDeformer = new SoftBodyMeshDeformer(momongaGeo, 28, 28);
const momongaMesh = new THREE.Mesh(
  momongaGeo,
  new THREE.MeshBasicMaterial({ map: momongaTex, transparent: true, alphaTest: 0.01 })
);
momongaSquishInner.add(momongaMesh);

const anvilMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(world.anvil.renderW, world.anvil.renderH),
  new THREE.MeshBasicMaterial({ map: anvilTex, transparent: true, alphaTest: 0.01 })
);
anvilMesh.position.z = 0.0;
scene.add(anvilMesh);

const hammerEntries = world.hammers.map((body, idx) => {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(body.renderW, body.renderH),
    new THREE.MeshBasicMaterial({
      map: hammerTex,
      transparent: true,
      alphaTest: 0.01,
      side: THREE.DoubleSide,
    })
  );
  mesh.position.z = 0.04 + idx * 0.01;
  scene.add(mesh);

  const shadow = createShadow(-0.22 - idx * 0.01);
  return { body, mesh, shadow };
});

const blenderMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(world.blender.renderW, world.blender.renderH),
  new THREE.MeshBasicMaterial({ map: blenderBodyTex, transparent: true, alphaTest: 0.01 })
);
blenderMesh.position.z = 0.06;
scene.add(blenderMesh);

const blenderLidMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(world.lid.renderW, world.lid.renderH),
  new THREE.MeshBasicMaterial({ map: blenderLidTex, transparent: true, alphaTest: 0.01 })
);
blenderLidMesh.position.z = 0.07;
scene.add(blenderLidMesh);

scene.add(world.liquid.mesh);

function clientToWorld(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
  return {
    x: nx * (camera.right - camera.left) * 0.5,
    y: ny * WORLD_HALF_H,
  };
}

let activePointerId = null;
let dragMode = null;

renderer.domElement.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (activePointerId !== null) return;
  const pt = clientToWorld(e.clientX, e.clientY);
  const res = world.startDrag(pt.x, pt.y);
  if (!res) return;

  activePointerId = e.pointerId;
  dragMode = res.mode;
  if (dragMode === 'pinch') {
    momongaDeformer.startPinch(res.localX, res.localY, pt.x, pt.y);
  }
  if (dragMode !== 'button') {
    renderer.domElement.setPointerCapture(e.pointerId);
    renderer.domElement.classList.add('grabbing');
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointerId) return;
  const pt = clientToWorld(e.clientX, e.clientY);
  if (dragMode === 'pinch') {
    momongaDeformer.movePinch(pt.x, pt.y);
  } else if (dragMode === 'liquid') {
    world.liquid.movePointer(pt.x, pt.y);
  } else if (dragMode === 'body') {
    world.moveDrag(pt.x, pt.y);
  }
});

function releasePointer(e) {
  if (e.pointerId !== activePointerId) return;
  if (dragMode === 'pinch') {
    momongaDeformer.endPinch();
    sfx.playSnap();
  } else if (dragMode === 'liquid') {
    world.liquid.endPointer();
  } else if (dragMode === 'body') {
    world.endDrag();
  }
  dragMode = null;
  if (renderer.domElement.hasPointerCapture(e.pointerId)) {
    renderer.domElement.releasePointerCapture(e.pointerId);
  }
  activePointerId = null;
  renderer.domElement.classList.remove('grabbing');
}

renderer.domElement.addEventListener('pointerup', releasePointer);
renderer.domElement.addEventListener('pointercancel', releasePointer);

let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (momongaDeformer.pinch.active) {
    const p = momongaDeformer.pinch;
    world.applyPinchTug(p.localX, p.localY, p.targetWX, p.targetWY, dt);
  }
  world.step(dt);

  const m = world.momonga;
  const showSolidMomonga = world.momongaState !== 'liquid';
  momongaRoot.visible = showSolidMomonga;
  momongaShadow.mesh.visible = showSolidMomonga;
  let stretch = 1.0;

  if (showSolidMomonga) {
    momongaRoot.position.x = m.x;
    momongaRoot.position.y = m.y;
    momongaRoot.rotation.z = m.angle;

    if (world.momongaState === 'solid') {
      const meshObstacles = [...world.rigidBoxBodies, world.blender];
      if (!world.lid.attached) meshObstacles.push(world.lid);
      momongaDeformer.update(dt, m, meshObstacles, world.bounds, world.lid.attached);
    }

    const wobble = 1.0 + (m.squish - 1.0) * 0.25;
    stretch = Math.min(1.16, 1.0 / Math.pow(wobble, 0.35));
    momongaSquishOuter.rotation.z = -m.squishAngle;
    momongaSquishScale.scale.set(stretch, wobble, 1);
    momongaSquishInner.rotation.z = m.squishAngle;
  }

  if (world.momongaState === 'liquid') {
    world.liquid.render();
  }

  const a = world.anvil;
  anvilMesh.position.x = a.x;
  anvilMesh.position.y = a.y;
  anvilMesh.rotation.z = a.angle;

  const floorY = world.bounds.bottom;
  updateShadow(momongaShadow, m.x, floorY, Math.max(0, m.y - m.radius - floorY), 2.2 * stretch, 0.28, 0.85);
  updateShadow(anvilShadow, a.x, floorY, Math.max(0, a.y - 0.78 - floorY), 3.1, 0.34, 0.90);

  for (const entry of hammerEntries) {
    const h = entry.body;
    entry.mesh.position.x = h.x;
    entry.mesh.position.y = h.y;
    entry.mesh.rotation.z = h.angle;
    entry.mesh.rotation.y = h.flipAngle;
    updateShadow(entry.shadow, h.x, floorY, Math.max(0, h.y - 1.2 - floorY), 1.5, 0.24, 0.78);
  }

  const bl = world.blender;
  const shakeX = world.momongaState === 'blending' ? (Math.random() - 0.5) * 0.08 : 0;
  const shakeY = world.momongaState === 'blending' ? (Math.random() - 0.5) * 0.06 : 0;
  blenderMesh.position.x = bl.x + shakeX;
  blenderMesh.position.y = bl.y + shakeY;
  blenderMesh.rotation.z = bl.angle;

  const lid = world.lid;
  blenderLidMesh.position.x = lid.x + (lid.attached ? shakeX : 0);
  blenderLidMesh.position.y = lid.y + (lid.attached ? shakeY : 0);
  blenderLidMesh.rotation.z = lid.angle;

  updateShadow(blenderShadow, bl.x, floorY, Math.max(0, bl.y - 2.7 - floorY), 2.8, 0.34, 0.88);

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
