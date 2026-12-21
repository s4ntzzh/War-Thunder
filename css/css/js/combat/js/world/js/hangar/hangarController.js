import * as THREE from 'three';

export class HangarController {
  constructor(camera, scene, domElement) {
    this.camera = camera;
    this.scene = scene;
    this.dom = domElement;
    this.yaw = -0.65;
    this.pitch = 0.28;
    this.distance = 10;
    this.targetDistance = 10;
    this.isRightDragging = false;
    this.lastMouse = { x: 0, y: 0 };
    this.xrayEnabled = false;
    this.activeVehicle = null;
    this._bind();
  }

  _bind() {
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());
    this.dom.addEventListener('mousedown', (e) => {
      if (e.button === 2) {
        this.isRightDragging = true;
        this.lastMouse = { x: e.clientX, y: e.clientY };
      }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.isRightDragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.isRightDragging) return;
      this.yaw -= (e.clientX - this.lastMouse.x) * 0.006;
      this.pitch = Math.max(0.08, Math.min(1.15, this.pitch + (e.clientY - this.lastMouse.y) * 0.006));
      this.lastMouse = { x: e.clientX, y: e.clientY };
    });
    this.dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.targetDistance = Math.max(4.5, Math.min(22, this.targetDistance + e.deltaY * 0.01));
    }, { passive: false });
  }

  setVehicle(group) {
    if (this.activeVehicle) this.scene.remove(this.activeVehicle);
    this.activeVehicle = group;
    this.scene.add(group);
    this.setXRay(this.xrayEnabled);
  }

  setXRay(enabled) {
    this.xrayEnabled = enabled;
    if (!this.activeVehicle) return;
    this.activeVehicle.traverse((obj) => {
      if (!obj.isMesh || obj.userData.isInternalModule) return;
      if (!obj.userData.origMat) obj.userData.origMat = obj.material;
      obj.material = enabled
        ? new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, depthWrite: false })
        : obj.userData.origMat;
    });
  }

  update(delta) {
    this.distance += (this.targetDistance - this.distance) * Math.min(1, delta * 10);
    this.camera.position.set(
      this.distance * Math.cos(this.pitch) * Math.sin(this.yaw),
      this.distance * Math.sin(this.pitch) + 1.2,
      this.distance * Math.cos(this.pitch) * Math.cos(this.yaw)
    );
    this.camera.lookAt(0, 1.2, 0);
  }
}
