import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const SEGMENT_LENGTH = 16;
const SEGMENT_COUNT = 7;
const BASE_FOG_DENSITY = 0.028;
const THICK_FOG_DENSITY = 0.062;
const RAIN_DROPS = 360;

const BUILDING_PATHS = [
  './models/building-a.glb',
  './models/building-b.glb',
  './models/skyscraper-a.glb',
  './models/skyscraper-b.glb',
];

export class StreetEnvironment {
  private readonly fog: THREE.FogExp2;
  private readonly segments: THREE.Group[] = [];
  private readonly buildingSlots: THREE.Group[] = [];
  private readonly lampSlots: { mount: THREE.Group; side: number }[] = [];
  private readonly streetSlots: THREE.Group[] = [];
  private readonly propSlots: THREE.Group[] = [];
  private readonly emergencyLights: THREE.PointLight[] = [];
  private readonly skyLight: THREE.HemisphereLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget = new THREE.Object3D();
  private readonly rainLines: THREE.LineSegments;
  private readonly finishGate = new THREE.Group();
  private fogBoostTimer = 0;
  private blackoutTimer = 0;
  private lightningTimer = 6;
  private lightningFlash = 0;
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(0x03060e);
    this.fog = new THREE.FogExp2(0x040814, BASE_FOG_DENSITY);
    scene.fog = this.fog;

    this.skyLight = new THREE.HemisphereLight(0x28406e, 0x06080f, 0.7);
    this.moonLight = new THREE.DirectionalLight(0x6e96d8, 0.85);
    this.moonLight.position.set(-10, 22, 12);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(1024, 1024);
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.camera.far = 65;
    const sc = this.moonLight.shadow.camera;
    sc.left = -12; sc.right = 12; sc.top = 24; sc.bottom = -12;
    scene.add(this.skyLight, this.moonLight);

    this.flashlight = new THREE.SpotLight(0xf4f9ff, 115, 58, Math.PI * 0.25, 0.5, 1.3);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.target = this.flashlightTarget;
    scene.add(this.flashlight, this.flashlightTarget);

    this.buildPooledStreet(scene);
    this.buildFinishGate(scene);
    this.rainLines = this.buildRain(scene);
    this.loadEnvironmentModels();
  }

  private makeWetRoadMaterial(): THREE.MeshStandardMaterial {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#5a5a5a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 42; i++) {
      const g = ctx.createRadialGradient(
        Math.random() * 256, Math.random() * 256, 2,
        Math.random() * 256, Math.random() * 256, 18 + Math.random() * 34
      );
      g.addColorStop(0, '#121212');
      g.addColorStop(1, 'rgba(90,90,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const roughTex = new THREE.CanvasTexture(c);
    roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
    roughTex.repeat.set(2, 3);
    return new THREE.MeshStandardMaterial({
      color: 0x121722,
      roughness: 0.55,
      roughnessMap: roughTex,
      metalness: 0.42,
    });
  }

  private buildPooledStreet(scene: THREE.Scene): void {
    const wetRoadMat = this.makeWetRoadMaterial();
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x1e2533, roughness: 0.82, metalness: 0.1 });
    const laneMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff1e38 });

    const roadGeo = new THREE.PlaneGeometry(9.2, SEGMENT_LENGTH);
    const curbGeo = new THREE.BoxGeometry(3.4, 0.28, SEGMENT_LENGTH);
    const dashGeo = new THREE.PlaneGeometry(0.13, 2.6);
    const beaconGeo = new THREE.SphereGeometry(0.15, 8, 8);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = new THREE.Group();
      seg.position.z = -i * SEGMENT_LENGTH + 8;

      const road = new THREE.Mesh(roadGeo, wetRoadMat);
      road.rotation.x = -Math.PI / 2;
      road.receiveShadow = true;
      seg.add(road);

      const streetSlot = new THREE.Group();
      seg.add(streetSlot);
      this.streetSlots.push(streetSlot);

      for (const lx of [-1.2, 1.2]) {
        for (const dz of [-4, 4]) {
          const dash = new THREE.Mesh(dashGeo, laneMat);
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(lx, 0.03, dz);
          seg.add(dash);
        }
      }

      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, sidewalkMat);
        curb.position.set(side * 6.3, 0.14, 0);
        curb.receiveShadow = true;
        seg.add(curb);

        for (const bz of [-3.8, 3.8]) {
          const bSlot = new THREE.Group();
          bSlot.position.set(side * 12.2, 0, bz);
          bSlot.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          seg.add(bSlot);
          this.buildingSlots.push(bSlot);
        }
      }

      const lampSide = i % 2 === 0 ? -1 : 1;
      const lampMount = new THREE.Group();
      lampMount.position.set(lampSide * 4.85, 0.26, -2);
      seg.add(lampMount);
      this.lampSlots.push({ mount: lampMount, side: lampSide });

      if (i < 4) {
        const warmLight = new THREE.PointLight(0xffb35c, 26, 22, 1.5);
        warmLight.position.set(lampSide * 3.1, 5.8, -2);
        seg.add(warmLight);
      }

      const propMount = new THREE.Group();
      propMount.position.set(-lampSide * 5.25, 0.26, 4.2);
      seg.add(propMount);
      this.propSlots.push(propMount);

      if (i % 2 === 0) {
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(-lampSide * 4.7, 2.4, 3.5);
        const redLight = new THREE.PointLight(0xff1a35, 22, 16, 1.7);
        redLight.position.copy(beacon.position);
        seg.add(beacon, redLight);
        this.emergencyLights.push(redLight);
      }

      scene.add(seg);
      this.segments.push(seg);
    }
  }

  private buildFinishGate(scene: THREE.Scene): void {
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
    const bannerMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.5, 0.5), pillarMat);
      p.position.set(side * 4.4, 2.75, 0);
      this.finishGate.add(p);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(9.3, 0.7, 0.4), bannerMat);
    bar.position.set(0, 5.2, 0);
    const greenGlow = new THREE.PointLight(0x22c55e, 45, 28, 1.4);
    greenGlow.position.set(0, 4.4, 1.5);
    this.finishGate.add(bar, greenGlow);
    this.finishGate.visible = false;
    scene.add(this.finishGate);
  }

  private loadEnvironmentModels(): void {
    const loader = new GLTFLoader();
    const prep = (root: THREE.Object3D, darken = 1): THREE.Object3D => {
      root.traverse((n) => {
        if ((n as THREE.Mesh).isMesh) {
          const m = n as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          if (darken < 1 && m.material) {
            const mat = (m.material as THREE.MeshStandardMaterial).clone();
            mat.color.multiplyScalar(darken);
            m.material = mat;
          }
        }
      });
      return root;
    };

    loader.load('./models/street.glb', (g) => {
      const base = prep(g.scene, 0.55);
      for (const slot of this.streetSlots) {
        for (const zOff of [-4, 4]) {
          const tile = base.clone(true);
          tile.scale.set(1.15, 0.35, 1.0);
          tile.position.set(0, -0.06, zOff);
          slot.add(tile);
        }
      }
    });

    loader.load('./models/streetlight.glb', (g) => {
      const base = prep(g.scene);
      for (const { mount, side } of this.lampSlots) {
        const lamp = base.clone(true);
        lamp.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        mount.add(lamp);
      }
    });

    loader.load('./models/traffic-light.glb', (g) => {
      const base = prep(g.scene);
      this.propSlots.forEach((slot, idx) => {
        if (idx % 2 === 0) {
          const tl = base.clone(true);
          tl.rotation.y = idx % 4 === 0 ? 0.4 : -0.4;
          slot.add(tl);
        }
      });
    });

    loader.load('./models/container.glb', (g) => {
      const base = prep(g.scene, 0.7);
      this.propSlots.forEach((slot, idx) => {
        if (idx % 2 === 1) {
          const c = base.clone(true);
          c.scale.setScalar(0.55);
          c.rotation.y = Math.PI / 2;
          c.position.x = slot.position.x > 0 ? 1.5 : -1.5;
          slot.add(c);
        }
      });
    });

    const loadedBuildings: THREE.Object3D[] = [];
    let count = 0;
    BUILDING_PATHS.forEach((path) => {
      loader.load(path, (g) => {
        loadedBuildings.push(prep(g.scene, 0.42));
        count++;
        if (count === BUILDING_PATHS.length) {
          this.buildingSlots.forEach((slot, idx) => {
            const tmpl = loadedBuildings[idx % loadedBuildings.length].clone(true);
            tmpl.scale.set(8.2, 9.2 + (idx % 3) * 1.6, 7.6);
            slot.add(tmpl);
          });
        }
      });
    });
  }

  private buildRain(scene: THREE.Scene): THREE.LineSegments {
    const pos = new Float32Array(RAIN_DROPS * 6);
    for (let i = 0; i < RAIN_DROPS; i++) {
      const x = (Math.random() - 0.5) * 18;
      const y = Math.random() * 13;
      const z = -Math.random() * 38 + 6;
      const o = i * 6;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      pos[o + 3] = x - 0.08; pos[o + 4] = y - 0.65; pos[o + 5] = z + 0.18;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x9ec5ff, transparent: true, opacity: 0.36 });
    const lines = new THREE.LineSegments(geo, mat);
    scene.add(lines);
    return lines;
  }

  public boostFog(seconds = 5): void { this.fogBoostTimer = Math.max(this.fogBoostTimer, seconds); }
  public disableFlashlight(seconds = 5): void { this.blackoutTimer = Math.max(this.blackoutTimer, seconds); }

  public reset(): void {
    this.fogBoostTimer = 0;
    this.blackoutTimer = 0;
    this.fog.density = BASE_FOG_DENSITY;
    this.finishGate.visible = false;
  }

  public update(dt: number, speed: number, playerPos: THREE.Vector3, remainingDist: number): void {
    this.elapsed += dt;
    const totalLen = SEGMENT_LENGTH * SEGMENT_COUNT;

    for (const seg of this.segments) {
      seg.position.z += speed * dt;
      if (seg.position.z > SEGMENT_LENGTH + 4) seg.position.z -= totalLen;
    }

    if (remainingDist < 85) {
      this.finishGate.visible = true;
      this.finishGate.position.z = -remainingDist;
    } else {
      this.finishGate.visible = false;
    }

    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 10);
    this.emergencyLights.forEach((l, i) => { l.intensity = (i % 2 === 0 ? pulse : 1 - pulse) * 26; });

    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 7 + Math.random() * 9;
      this.lightningFlash = 1;
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
    this.skyLight.intensity = 0.7 + this.lightningFlash * 2.2;

    if (this.fogBoostTimer > 0) this.fogBoostTimer = Math.max(0, this.fogBoostTimer - dt);
    const targetFog = this.fogBoostTimer > 0 ? THICK_FOG_DENSITY : BASE_FOG_DENSITY;
    this.fog.density += (targetFog - this.fog.density) * Math.min(1, dt * 4);

    if (this.blackoutTimer > 0) this.blackoutTimer = Math.max(0, this.blackoutTimer - dt);
    const flicker = this.blackoutTimer > 0 && this.blackoutTimer < 0.5 ? (Math.random() > 0.5 ? 45 : 0) : 0;
    this.flashlight.intensity = this.blackoutTimer > 0 ? flicker : 115;
    this.flashlight.position.set(playerPos.x, playerPos.y + 1.45, playerPos.z - 0.25);
    this.flashlightTarget.position.set(playerPos.x * 0.9, 0.5, playerPos.z - 19);

    const attr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < RAIN_DROPS; i++) {
      const o = i * 6;
      const dy = 24 * dt;
      const dz = speed * 0.7 * dt;
      arr[o + 1] -= dy; arr[o + 4] -= dy;
      arr[o + 2] += dz; arr[o + 5] += dz;
      if (arr[o + 1] < 0) { arr[o + 1] += 13; arr[o + 4] += 13; }
      if (arr[o + 2] > 7) { arr[o + 2] -= 42; arr[o + 5] -= 42; }
    }
    attr.needsUpdate = true;
  }
}
