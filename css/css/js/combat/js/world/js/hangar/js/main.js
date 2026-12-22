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

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4000, 4000, 64, 64),
  new THREE.MeshStandardMaterial({ color: 0x263226, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Zonas de captura A, B e C com progresso de -100 (Inimigo) a +100 (Aliado)
const zones = [
  { name: 'A', x: -160, z: -120, radius: 34, capture: 0, owner: 'NEUTRO', ring: null },
  { name: 'B', x: 0, z: 0, radius: 34, capture: 0, owner: 'NEUTRO', ring: null },
  { name: 'C', x: 160, z: 120, radius: 34, capture: 0, owner: 'NEUTRO', ring: null }
];

for (const z of zones) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(z.radius - 4, z.radius, 36),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(z.x, 0.25, z.z);
  scene.add(ring);
  z.ring = ring;
}

const hangarCam = new HangarController(camera, scene, canvas);
let state = 'HANGAR';
let selectedSlot = 0;
let playerVehicle = buildVehicle(0, 20);
let enemies = []; // Múltiplos bots inimigos (tanques patrulhando/capturando)
let projectiles = [];
let cameraMode = 0;
let tankSpeed = 0, turretYaw = 0, planeSpeed = 48;
let playerReloadTimer = 0;
let ticketsAlly = 1000, ticketsEnemy = 1000;
let ticketDrainTimer = 0;
const keys = {};
const mouseAim = { x: 0, y: 0 };

hangarCam.setVehicle(playerVehicle);

const hangarHud = document.getElementById('hangar-hud');
const inspector = document.getElementById('inspector');
const lineup = document.getElementById('lineup');
const spawnScreen = document.getElementById('spawn-screen');
const battleHud = document.getElementById('battle-hud');
const xrayLog = document.getElementById('xray-log');
const hitCamEl = document.getElementById('hit-cam');
const hitCamBody = document.getElementById('hit-cam-body');
const killFeed = document.getElementById('kill-feed');
const captureStatusEl = document.getElementById('capture-status');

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

function createEnemyAI(name, startZoneIndex, spawnPos) {
  const mesh = buildVehicle(0, 18);
  mesh.position.copy(spawnPos);
  // Destaque visual sutil para identificar o inimigo no protótipo
  mesh.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isInternalModule && obj.material?.color) {
      obj.material = obj.material.clone();
      obj.material.color.multiplyScalar(0.75);
      obj.material.color.r = Math.min(1, obj.material.color.r + 0.25);
    }
  });
  scene.add(mesh);

  return {
    name,
    mesh,
    targetZoneIndex: startZoneIndex,
    aiState: 'PATROL_CAPTURE',
    fireCooldown: 2.5 + Math.random() * 2.0,
    respawnTimer: 0,
    turretYaw: 0,
    spawnPos: spawnPos.clone()
  };
}

function spawnEnemySquad() {
  for (const e of enemies) scene.remove(e.mesh);
  enemies = [
    createEnemyAI('Bot-Alpha (MBT)', 0, new THREE.Vector3(-220, 0, -240)),
    createEnemyAI('Bot-Bravo (MBT)', 1, new THREE.Vector3(0, 0, -260)),
    createEnemyAI('Bot-Charlie (MBT)', 2, new THREE.Vector3(240, 0, -220))
  ];
}

document.getElementById('btn-spawn').addEventListener('click', () => {
  const slot = Number(document.getElementById('spawn-vehicle').value);
  const ammoCount = Number(document.getElementById('ammo-count').value);
  const point = document.getElementById('spawn-point').value;

  if (playerVehicle) scene.remove(playerVehicle);
  playerVehicle = buildVehicle(slot, ammoCount);
  playerVehicle.position.set(point === 'sul' ? 0 : 120, slot === 1 ? 140 : 0, 240);
  scene.add(playerVehicle);

  ticketsAlly = 1000;
  ticketsEnemy = 1000;
  playerReloadTimer = 0;
  projectiles.forEach((p) => scene.remove(p.mesh));
  projectiles = [];

  spawnEnemySquad();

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
  if (killFeed.children.length > 6) killFeed.lastChild.remove();
}

function spawnProjectile({ owner, isPlayer, origin, dir, speed, type, basePenMm, ricochetAngleDeg, ammoCount }) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 8, 8),
    new THREE.MeshBasicMaterial({ color: isPlayer ? 0xfacc15 : 0xf87171 })
  );
  mesh.position.copy(origin);
  scene.add(mesh);

  projectiles.push({
    owner,
    isPlayer,
    mesh,
    type,
    basePenMm,
    ricochetAngleDeg,
    ammoCount,
    velocity: dir.clone().normalize().multiplyScalar(speed),
    distance: 0,
    drag: 0.00018
  });
}

function firePlayerShell() {
  if (playerReloadTimer > 0 || playerVehicle.userData.destroyed) return;
  const spec = playerVehicle.userData.spec;
  const ammoType = document.getElementById('ammo-type')?.value || 'APFSDS';
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(playerVehicle.quaternion);
  if (playerVehicle.userData.turret) {
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), turretYaw);
  }
  const origin = playerVehicle.position.clone().add(new THREE.Vector3(0, 2.2, 0));

  spawnProjectile({
    owner: playerVehicle,
    isPlayer: true,
    origin,
    dir,
    speed: spec.kind === 'plane' ? 240 : 165,
    type: ammoType,
    basePenMm: ammoType === 'APFSDS' ? 350 : ammoType === 'APHE' ? 210 : 75,
    ricochetAngleDeg: ammoType === 'APFSDS' ? 78 : 68,
    ammoCount: playerVehicle.userData.ammoCount
  });
  playerReloadTimer = spec.kind === 'plane' ? 0.25 : 2.2;
}

function updateZones(dt) {
  const pPos = playerVehicle.position;

  for (const z of zones) {
    let deltaCapture = 0;

    if (!playerVehicle.userData.destroyed && Math.hypot(pPos.x - z.x, pPos.z - z.z) <= z.radius) {
      deltaCapture += 14 * dt;
    }

    for (const bot of enemies) {
      if (bot.mesh.userData.destroyed) continue;
      if (Math.hypot(bot.mesh.position.x - z.x, bot.mesh.position.z - z.z) <= z.radius) {
        deltaCapture -= 10 * dt;
      }
    }

    z.capture = THREE.MathUtils.clamp(z.capture + deltaCapture, -100, 100);
    const prevOwner = z.owner;
    if (z.capture >= 60) z.owner = 'ALIADO';
    else if (z.capture <= -60) z.owner = 'INIMIGO';
    else z.owner = 'NEUTRO';

    const colorMap = { ALIADO: 0x22c55e, INIMIGO: 0xef4444, NEUTRO: 0xf59e0b };
    z.ring.material.color.setHex(colorMap[z.owner]);

    if (prevOwner !== z.owner && z.owner !== 'NEUTRO') {
      pushKillFeed(`Zona ${z.name} capturada por ${z.owner}`);
    }
  }

  // Dreno de tickets por controle de zonas
  ticketDrainTimer += dt;
  if (ticketDrainTimer >= 2.0) {
    ticketDrainTimer = 0;
    const allyZones = zones.filter((z) => z.owner === 'ALIADO').length;
    const enemyZones = zones.filter((z) => z.owner === 'INIMIGO').length;
    if (allyZones > enemyZones) ticketsEnemy = Math.max(0, ticketsEnemy - (allyZones - enemyZones) * 12);
    if (enemyZones > allyZones) ticketsAlly = Math.max(0, ticketsAlly - (enemyZones - allyZones) * 12);
  }

  if (captureStatusEl) {
    captureStatusEl.textContent = zones.map((z) => `${z.name}: ${z.owner}`).join(' · ');
  }
}

function updateEnemyAI(dt) {
  const playerPos = playerVehicle.position;

  for (const bot of enemies) {
    const data = bot.mesh.userData;

    if (data.destroyed) {
      bot.respawnTimer -= dt;
      if (bot.respawnTimer <= 0) {
        const fresh = buildVehicle(0, 18);
        data.modules = fresh.userData.modules;
        data.destroyed = false;
        data.killReason = '';
        bot.mesh.position.copy(bot.spawnPos);
        bot.fireCooldown = 3.0;
        pushKillFeed(`${bot.name} retornou ao campo`);
      }
      continue;
    }

    const distToPlayer = bot.mesh.position.distanceTo(playerPos);
    const zone = zones[bot.targetZoneIndex];

    // Troca de zona quando a atual já é inimiga
    if (zone.owner === 'INIMIGO') {
      bot.targetZoneIndex = (bot.targetZoneIndex + 1) % zones.length;
    }

    const dest = distToPlayer < 260 && !playerVehicle.userData.destroyed
      ? new THREE.Vector3(playerPos.x, 0, playerPos.z)
      : new THREE.Vector3(zones[bot.targetZoneIndex].x, 0, zones[bot.targetZoneIndex].z);

    const toDest = dest.clone().sub(bot.mesh.position);
    toDest.y = 0;
    const distToDest = toDest.length();

    if (distToDest > 18) {
      const desiredYaw = Math.atan2(-toDest.x, -toDest.z);
      const diff = Math.atan2(Math.sin(desiredYaw - bot.mesh.rotation.y), Math.cos(desiredYaw - bot.mesh.rotation.y));
      bot.mesh.rotation.y += THREE.MathUtils.clamp(diff, -1.1 * dt, 1.1 * dt);
      const speed = Math.abs(diff) < 0.6 ? 11 : 4;
      bot.mesh.translateZ(-speed * dt);
    }

    // Mira balística com leve compensação de queda (gravidade)
    bot.fireCooldown -= dt;
    if (distToPlayer < 320 && !playerVehicle.userData.destroyed) {
      const aimPos = playerPos.clone().add(new THREE.Vector3(0, 1.6, 0));
      const flightTime = distToPlayer / 135;
      aimPos.y += 0.5 * BallisticsEngine.gravity * flightTime * flightTime * 0.75;

      const dir = aimPos.sub(bot.mesh.position.clone().add(new THREE.Vector3(0, 2.0, 0))).normalize();
      if (bot.mesh.userData.turret) {
        const worldYaw = Math.atan2(-dir.x, -dir.z);
        bot.mesh.userData.turret.rotation.y = worldYaw - bot.mesh.rotation.y;
      }

      if (bot.fireCooldown <= 0) {
        // Dispersão leve para não ser "aimbot" perfeito
        dir.x += (Math.random() - 0.5) * 0.045;
        dir.z += (Math.random() - 0.5) * 0.045;
        spawnProjectile({
          owner: bot.mesh,
          isPlayer: false,
          origin: bot.mesh.position.clone().add(new THREE.Vector3(0, 2.1, 0)),
          dir,
          speed: 135,
          type: 'APHE',
          basePenMm: 160,
          ricochetAngleDeg: 70,
          ammoCount: data.ammoCount
        });
        bot.fireCooldown = 3.8 + Math.random() * 1.8;
      }
    }
  }
}

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (state === 'BATTLE' && e.code === 'Space') firePlayerShell();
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
  const toMap = (v) => 80 + (v / 360) * 65;

  for (const z of zones) {
    miniCtx.strokeStyle = z.owner === 'ALIADO' ? '#22c55e' : z.owner === 'INIMIGO' ? '#ef4444' : '#f59e0b';
    miniCtx.beginPath();
    miniCtx.arc(toMap(z.x), toMap(z.z), 8, 0, Math.PI * 2);
    miniCtx.stroke();
  }

  for (const bot of enemies) {
    if (bot.mesh.userData.destroyed) continue;
    miniCtx.fillStyle = '#ef4444';
    miniCtx.fillRect(toMap(bot.mesh.position.x) - 3, toMap(bot.mesh.position.z) - 3, 6, 6);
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
    playerReloadTimer = Math.max(0, playerReloadTimer - dt);
    const spec = playerVehicle.userData.spec;

    if (!playerVehicle.userData.destroyed) {
      if (spec.kind === 'tank') {
        const accel = keys['KeyW'] ? 14 : keys['KeyS'] ? -7 : 0;
        tankSpeed = THREE.MathUtils.lerp(tankSpeed, accel, dt * 2.5);
        if (keys['KeyA']) playerVehicle.rotation.y += 0.9 * dt;
        if (keys['KeyD']) playerVehicle.rotation.y -= 0.9 * dt;
        playerVehicle.translateZ(-tankSpeed * dt);
        turretYaw = -mouseAim.x * 1.4;
        if (playerVehicle.userData.turret) playerVehicle.userData.turret.rotation.y = turretYaw;
        const camOffset = new THREE.Vector3(0, cameraMode ? 2.4 : 6.5, cameraMode ? -1 : 14)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), playerVehicle.rotation.y + turretYaw);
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
    }

    updateZones(dt);
    updateEnemyAI(dt);

    // Balística unificada (jogador <-> IA)
    projectiles = projectiles.filter((p) => {
      const prev = p.mesh.position.clone();
      p.distance += p.velocity.length() * dt;
      p.velocity.y -= BallisticsEngine.gravity * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const stepDir = p.mesh.position.clone().sub(prev).normalize();

      if (p.isPlayer) {
        for (const bot of enemies) {
          if (bot.mesh.userData.destroyed) continue;
          const center = bot.mesh.position.clone().add(new THREE.Vector3(0, 1.4, 0));
          if (p.mesh.position.distanceTo(center) < 4.2) {
            p.hitNormal = stepDir.clone().negate();
            const res = BallisticsEngine.resolveHit(p, { thicknessMm: bot.mesh.userData.spec.armorMm }, bot.mesh.userData);
            hitCamEl.classList.remove('hidden');
            hitCamBody.textContent =
              `${res.outcome}\nPen: ${res.penAtRange.toFixed(0)}mm vs ${res.effectiveMm.toFixed(0)}mm\n` +
              res.hits.map((h) => `${h.name}: ${h.state}`).join('\n');

            if (bot.mesh.userData.destroyed) {
              bot.respawnTimer = 12.0;
              ticketsEnemy = Math.max(0, ticketsEnemy - 200);
              pushKillFeed(`Você destruiu ${bot.name} (${bot.mesh.userData.killReason})`);
            }
            scene.remove(p.mesh);
            return false;
          }
        }
      } else if (!playerVehicle.userData.destroyed) {
        const center = playerVehicle.position.clone().add(new THREE.Vector3(0, 1.4, 0));
        if (p.mesh.position.distanceTo(center) < 4.2) {
          p.hitNormal = stepDir.clone().negate();
          const res = BallisticsEngine.resolveHit(p, { thicknessMm: playerVehicle.userData.spec.armorMm }, playerVehicle.userData);
          if (res.outcome === 'PENETRACAO') {
            pushKillFeed(`Atingido por ${p.owner.userData.spec.name} (${res.hits.length} módulos)`);
          }
          if (playerVehicle.userData.destroyed) {
            ticketsAlly = Math.max(0, ticketsAlly - 200);
            pushKillFeed(`Seu veículo foi destruído (${playerVehicle.userData.killReason})`);
          }
          scene.remove(p.mesh);
          return false;
        }
      }

      if (p.mesh.position.y <= 0 || p.distance > 2200) {
        scene.remove(p.mesh);
        return false;
      }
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
