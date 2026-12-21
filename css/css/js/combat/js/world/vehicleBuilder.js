import * as THREE from 'three';
import { ModuleState, ModuleHex } from '../combat/ballistics.js';

export const VEHICLE_SPECS = [
  {
    id: 'mbt_a',
    kind: 'tank',
    name: 'MBT-Type A',
    specsText: 'Blindagem: 80/60/40 mm | Vel: 65 km/h | Recarga: 6.5s | 120mm | BR 8.3',
    armorMm: 80,
    maxSpeed: 22,
    reverseSpeed: 7,
    turretSpeed: 1.6
  },
  {
    id: 'interceptor_mk1',
    kind: 'plane',
    name: 'Interceptor Mk.I',
    specsText: 'Blindagem: 12 mm | Vel: 680 km/h | 20mm | BR 6.7',
    armorMm: 12,
    maxSpeed: 85,
    stallSpeed: 26
  }
];

export function buildVehicle(specIndex, ammoCount = 20) {
  const spec = VEHICLE_SPECS[specIndex];
  const root = new THREE.Group();
  root.userData = { spec, ammoCount, destroyed: false, killReason: '' };

  const modules = [];
  const addModule = (name, type, pos, size, isCrew = false) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({ color: ModuleHex[ModuleState.OK], roughness: 0.4 })
    );
    mesh.position.set(...pos);
    mesh.userData.isInternalModule = true;
    root.add(mesh);
    modules.push({ name, type, hp: 100, maxHp: 100, state: ModuleState.OK, isCrew, mesh });
  };

  if (spec.kind === 'tank') {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x3f4d3b, roughness: 0.7 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 6.2), hullMat);
    hull.position.set(0, 0.95, 0);
    hull.userData.armorMm = spec.armorMm;
    root.add(hull);

    const turret = new THREE.Group();
    turret.position.set(0, 1.8, -0.2);
    const turretMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 3.2), hullMat);
    turretMesh.userData.armorMm = spec.armorMm * 1.15;
    turret.add(turretMesh);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 4.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7, roughness: 0.3 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, 2.6);
    turret.add(barrel);
    root.add(turret);
    root.userData.turret = turret;

    addModule('Motor', 'ENGINE', [0, 1.0, -2.0], [1.8, 0.8, 1.5]);
    addModule('Ammo Rack', 'AMMO_RACK', [0, 1.4, 0.4], [1.5, 0.5, 1.1]);
    addModule('Motorista', 'CREW', [-0.6, 1.1, 1.8], [0.6, 0.7, 0.6], true);
    addModule('Artilheiro', 'CREW', [0.6, 1.6, 0.0], [0.6, 0.7, 0.6], true);
    addModule('Comandante', 'CREW', [-0.6, 1.7, -0.5], [0.6, 0.7, 0.6], true);
  } else {
    const planeMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.4, roughness: 0.4 });
    const fuselage = new THREE.Mesh(new THREE.ConeGeometry(1.1, 8.5, 8), planeMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.userData.armorMm = spec.armorMm;
    root.add(fuselage);

    const wings = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.22, 2.2), planeMat);
    wings.position.set(0, 0, 0.5);
    wings.userData.armorMm = spec.armorMm;
    root.add(wings);

    addModule('Motor a Jato', 'ENGINE', [0, 0, -2.2], [1.2, 1.2, 2.0]);
    addModule('Piloto', 'CREW', [0, 0.3, 1.2], [0.8, 0.8, 1.0], true);
  }

  root.userData.modules = modules;
  return root;
}
