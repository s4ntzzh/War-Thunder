import * as THREE from 'three';
import { BallisticsEngine } from './combat/ballistics.js';
import { buildVehicle, VEHICLE_SPECS } from './world/vehicleBuilder.js';
import { HangarController } from './hangar/hangarController.js';

const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.FogExp2(0x0b1220, 0.0014);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 3000);
scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(120, 220, 100);
scene.add(sun);

// Terreno amplo (4km visual escalado para protótipo) + Zonas A, B, C
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000, 64, 64),
  new THREE.MeshStandardMaterial({ color: 0x263226, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const zones = [
  { name: 'A', x: -160, z: -120, owner: 'NEUTRO' },
  { name: 'B', x: 0, z: 0, owner: 'NEUTRO' },
  { name: 'C', x: 160, z: 120, owner: 'NEUTRO' }
];
for (const z of zones) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(24, 28, 32),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(z.x, 0.2, z.z);
  scene.add(ring);
}

const hangarCam = new HangarController(camera, scene, canvas);
let state = 'HANGAR';
let selectedSlot = 0;
let playerVehicle = buildVehicle(0, 20);
let enemyVehicle = null;
let projectiles = [];
let cameraMode = 0; // 0 = 3ª pessoa, 1 = Mira/Binóculos
let tankSpeed = 0, turretYaw = 0, planeSpeed = 48;
let ticketsAlly = 1000, ticketsEnemy = 1000;
const keys = {};
const mouseAim = { x: 0, y: 0 };

hangarCam.setVehicle(playerVehicle);

// UI Hangar
const hangarHud = document.getElementById('hangar-hud');
const inspector = document.getElementById('inspector');
const lineup = document.getElementById('lineup');
const spawnScreen = document.getElementById('spawn-screen');
const battleHud = document.getElementById('battle-hud');
const xrayLog = document.getElementById('xray-log');
const hitCamEl = document.getElementById('hit-cam');
const hitCamBody = document.getElementById('hit-cam-body');
const killFeed = document.getElementById('kill-feed');

lineup.querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    lineup.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedSlot = Number(btn.dataset.slot);
    playerVehicle = buildVehicle(selectedSlot, 20);
    hangarCam.setVehicle(playerVehicle);
    const spec = VEHICLE_SPECS[selectedSlot];
    document.getElementById('veh-name').textContent = spec.name;
    document.getElementById('veh-specs').textContent = spec.specsText;
  });
});

document.getElementById('btn-xray').addEventListener('click', () => {
  hangarCam.setXRay(!hangarCam.xrayEnabled);
});

document.getElementById('btn-test-shot').addEventListener('click', () => {
  hangarCam.setXRay(true);
  const res = BallisticsEngine.resolveHit(
    { type: 'APFSDS', basePenMm: 320, distance: 400, ricochetAngleDeg: 75, velocity: new THREE.Vector3(0, 0, -1), hitNormal: new THREE.Vector3(0, 0, 1) },
    { thicknessMm: playerVehicle.userData.spec.armorMm },
    playerVehicle.userData
  );
  xrayLog.textContent = `${res.outcome} | Efetiva: ${res.effectiveMm.toFixed(1)}mm\n` + res.hits.map((h) => `- ${h.name}: ${h.state}`).join('\n');
});

document.getElementById('btn-battle').addEventListener('click', () => {
  state = 'SPAWN';
  spawnScreen.classList.remove('hidden');
});
document.getElementById('btn-back-hangar').addEventListener('click', () => {
  state = 'HANGAR';
  spawnScreen.classList.add('hidden');
});

document.getElementById('btn-spawn').addEventListener('click', () => {
  const slot = Number(document.getElementById('spawn-vehicle').value);
  const ammoCount = Number(document.getElementById('ammo-count').value);
  const point = document.getElementById('spawn-point').value;

  if (playerVehicle) scene.remove(playerVehicle);
  playerVehicle = buildVehicle(slot, ammoCount);
  playerVehicle.position.set(point === 'sul' ? 0 : 120, slot === 1 ? 140 : 0, 220);
  scene.add(playerVehicle);

  if (enemyVehicle) scene.remove(enemyVehicle);
  enemyVehicle = buildVehicle(0, 20);
  enemyVehicle.position.set(0, 0, -40);
  scene.add(enemyVehicle);

  spawnScreen.classList.add('hidden');
  hangarHud.classList.add('hidden');
  inspector.classList.add('hidden');
  lineup.classList.add('hidden');
  battleHud.classList.remove('hidden');
  state = 'BATTLE';
});

function pushKillFeed(text) {
  const row = document.createElement('div');
  row.textContent = text;
  killFeed.prepend(row);
  if (killFeed.children.length > 5) killFeed.lastChild.remove();
}

function fireShell() {
  const spec = playerVehicle.userData.spec;
  const ammoType = document.getElementById('ammo-type')?.value || 'APFSDS';
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(playerVehicle.quaternion);
  if (playerVehicle.userData.turret) {
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), turretYaw);
  }
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
  mesh.position.copy(playerVehicle.position).add(new THREE.Vector3(0, 2.2, 0));
  scene.add(mesh);
  projectiles.push({
    mesh,
    type: ammoType,
    basePenMm: ammoType === 'APFSDS' ? 350 : ammoType === 'APHE' ? 210 : 75,
    ricochetAngleDeg: ammoType === 'APFSDS' ? 78 : 68,
    velocity: dir.multiplyScalar(spec.kind === 'plane' ? 240 : 165),
    distance: 0,
    drag: 0.00018
  });
}

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (state === 'BATTLE' && e.code === 'Space') fireShell();
  if (state === 'BATTLE' && e.code === 'KeyC') cameraMode = (cameraMode + 1) % 2;
  if (e.code === 'KeyH') location.reload();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('mousemove', (e) => {
  mouseAim.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseAim.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

const miniCtx = document.getElementById('minimap').getContext('2d');
function drawMinimap() {
  miniCtx.clearRect(0, 0, 160, 160);
  miniCtx.strokeStyle = '#334155';
  miniCtx.strokeRect(4, 4, 152, 152);
  const toMap = (v) => 80 + (v / 350) * 65;
  for (const z of zones) {
    miniCtx.fillStyle = '#f59e0b';
    miniCtx.beginPath(); miniCtx.arc(toMap(z.x), toMap(z.z), 6, 0, Math.PI * 2); miniCtx.fill();
  }
  if (enemyVehicle && !enemyVehicle.userData.destroyed) {
    miniCtx.fillStyle = '#ef4444';
    miniCtx.fillRect(toMap(enemyVehicle.position.x) - 3, toMap(enemyVehicle.position.z) - 3, 6, 6);
  }
  miniCtx.fillStyle = '#22c55e';
  miniCtx.fillRect(toMap(playerVehicle.position.x) - 4, toMap(playerVehicle.position.z) - 4, 8, 8);
}

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state === 'HANGAR' || state === 'SPAWN') {
    hangarCam.update(dt);
  } else if (state === 'BATTLE') {
    const spec = playerVehicle.userData.spec;
    if (spec.kind === 'tank') {
      const accel = keys['KeyW'] ? 14 : keys['KeyS'] ? -7 : 0;
      tankSpeed = THREE.MathUtils.lerp(tankSpeed, accel, dt * 2.5);
      if (keys['KeyA']) playerVehicle.rotation.y += 0.9 * dt;
      if (keys['KeyD']) playerVehicle.rotation.y -= 0.9 * dt;
      playerVehicle.translateZ(-tankSpeed * dt);
      turretYaw = -mouseAim.x * 1.4;
      if (playerVehicle.userData.turret) playerVehicle.userData.turret.rotation.y = turretYaw;
      const camOffset = new THREE.Vector3(0, cameraMode ? 2.4 : 6.5, cameraMode ? -1 : 14).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerVehicle.rotation.y + turretYaw);
      camera.position.lerp(playerVehicle.position.clone().add(camOffset), dt * 8);
      camera.lookAt(playerVehicle.position.clone().add(new THREE.Vector3(0, 2, 0)));
    } else {
      planeSpeed += (keys['KeyW'] ? 24 : keys['KeyS'] ? -20 : 0) * dt;
      planeSpeed = Math.max(12, Math.min(spec.maxSpeed, planeSpeed));
      const stall = planeSpeed < spec.stallSpeed;
      playerVehicle.rotation.z = THREE.MathUtils.lerp(playerVehicle.rotation.z, -mouseAim.x * 0.9, dt * 4);
      playerVehicle.rotation.x = THREE.MathUtils.lerp(playerVehicle.rotation.x, mouseAim.y * 0.65 - (stall ? 0.35 : 0), dt * 4);
      playerVehicle.translateZ(-planeSpeed * dt);
      playerVehicle.position.y = Math.max(4, playerVehicle.position.y - (stall ? 12 * dt : 0));
      camera.position.lerp(playerVehicle.position.clone().add(new THREE.Vector3(0, 5, 18)), dt * 6);
      camera.lookAt(playerVehicle.position);
    }

    // Balística e impacto no alvo
    projectiles = projectiles.filter((p) => {
      p.distance += p.velocity.length() * dt;
      p.velocity.y -= BallisticsEngine.gravity * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);

      if (enemyVehicle && p.mesh.position.distanceTo(enemyVehicle.position.clone().add(new THREE.Vector3(0, 1.4, 0))) < 4.2) {
        p.hitNormal = new THREE.Vector3(0, 0, 1);
        const res = BallisticsEngine.resolveHit(p, { thicknessMm: enemyVehicle.userData.spec.armorMm }, enemyVehicle.userData);
        hitCamEl.classList.remove('hidden');
        hitCamBody.textContent = `${res.outcome}\nPen: ${res.penAtRange.toFixed(0)}mm vs ${res.effectiveMm.toFixed(0)}mm\n` + res.hits.map((h) => `${h.name}: ${h.state}`).join('\n');
        if (enemyVehicle.userData.destroyed) {
          ticketsEnemy = Math.max(0, ticketsEnemy - 250);
          pushKillFeed(`Você destruiu MBT-Type A (${enemyVehicle.userData.killReason})`);
          enemyVehicle.userData = buildVehicle(0, 20).userData;
        }
        scene.remove(p.mesh);
        return false;
      }
      if (p.mesh.position.y <= 0 || p.distance > 1800) { scene.remove(p.mesh); return false; }
      return true;
    });

    document.getElementById('tickets-ally').textContent = ticketsAlly;
    document.getElementById('tickets-enemy').textContent = ticketsEnemy;
    drawMinimap();
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
