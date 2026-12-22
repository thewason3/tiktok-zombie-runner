import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { LANES } from './player';

export const ZOMBIE_MODEL_PATH = './models/zombie.glb';
const BOSS_MODEL_PATH = './models/zombie-boss.glb';
const BARRIER_PATHS = ['./models/barrier.glb', './models/plastic-barrier.glb', './models/barrel.glb'];
const VEHICLE_PATHS = ['./models/car-pickup.glb', './models/car-sports.glb'];

export type ObstacleKind = 'barricade' | 'vehicle' | 'zombie';

interface LoadedCharAsset {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

interface PooledObstacle {
  kind: ObstacleKind;
  active: boolean;
  isBoss: boolean;
  clearanceY: number;
  group: THREE.Group;
  visualSlot: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mixer: THREE.AnimationMixer | null;
  attackAction: THREE.AnimationAction | null;
  attacking: boolean;
  targetX: number;
  extraSpeed: number;
  dropVelY: number;
  label?: THREE.Sprite;
  labelCanvas?: HTMLCanvasElement;
  labelTexture?: THREE.CanvasTexture;
  bossLight?: THREE.PointLight;
}

export class ObstacleManager {
  private readonly pool: PooledObstacle[] = [];
  private zombieAsset: LoadedCharAsset | null = null;
  private bossAsset: LoadedCharAsset | null = null;
  private readonly barrierAssets: THREE.Object3D[] = [];
  private readonly vehicleAssets: THREE.Object3D[] = [];
  private spawnTimer = 1.0;
  private hordeBoostTimer = 0;

  constructor(scene: THREE.Scene, world: RAPIER.World) {
    this.initStaticPool(scene, world, 'barricade', 9, 0.72, 0.48, 0.48, 0.95);
    this.initStaticPool(scene, world, 'vehicle', 6, 0.95, 0.95, 2.25, 1.95);
    this.initZombiePool(scene, world, 14);
    this.loadAllModels();
  }

  private initStaticPool(
    scene: THREE.Scene, world: RAPIER.World, kind: 'barricade' | 'vehicle',
    count: number, hx: number, hy: number, hz: number, clearanceY: number
  ): void {
    const fallbackMat = new THREE.MeshStandardMaterial({
      color: kind === 'vehicle' ? 0x283244 : 0xb45309, roughness: 0.6, metalness: 0.35,
    });
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const visualSlot = new THREE.Group();
      const fb = new THREE.Mesh(new THREE.BoxGeometry(hx * 1.9, hy * 1.9, hz * 1.9), fallbackMat);
      fb.position.y = hy;
      fb.castShadow = true;
      visualSlot.add(fb);
      group.add(visualSlot);
      group.visible = false;
      scene.add(group);

      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz).setSensor(true).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL),
        body
      );
      this.pool.push({
        kind, active: false, isBoss: false, clearanceY, group, visualSlot, body, collider,
        mixer: null, attackAction: null, attacking: false, targetX: 0, extraSpeed: 0, dropVelY: 0,
      });
    }
  }

  private initZombiePool(scene: THREE.Scene, world: RAPIER.World, count: number): void {
    const fbMat = new THREE.MeshStandardMaterial({ color: 0x3f6244, roughness: 0.8 });
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const visualSlot = new THREE.Group();
      const fb = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.82, 5, 10), fbMat);
      fb.position.y = 0.85;
      visualSlot.add(fb);
      group.add(visualSlot);

      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 64;
      const texture = new THREE.CanvasTexture(canvas);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
      label.scale.set(2.25, 0.56, 1);
      label.position.y = 2.05;
      group.add(label);

      const bossLight = new THREE.PointLight(0xff2438, 0, 9, 1.6);
      bossLight.position.set(0, 1.4, 0.4);
      group.add(bossLight);

      group.visible = false;
      scene.add(group);

      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
      const collider = world.createCollider(
        RAPIER.ColliderDesc.capsule(0.45, 0.34).setSensor(true).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL),
        body
      );
      this.pool.push({
        kind: 'zombie', active: false, isBoss: false, clearanceY: 1.55, group, visualSlot, body, collider,
        mixer: null, attackAction: null, attacking: false, targetX: 0, extraSpeed: 5.5, dropVelY: 0,
        label, labelCanvas: canvas, labelTexture: texture, bossLight,
      });
    }
  }

  private prepStatic(sceneObj: THREE.Object3D): THREE.Object3D {
    const box = new THREE.Box3().setFromObject(sceneObj);
    sceneObj.position.y = -box.min.y;
    sceneObj.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.receiveShadow = true; }
    });
    return sceneObj;
  }

  private attachZombieMesh(item: PooledObstacle, asset: LoadedCharAsset): void {
    item.visualSlot.clear();
    const cloned = SkeletonUtils.clone(asset.scene);
    cloned.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.receiveShadow = true; }
    });
    item.visualSlot.add(cloned);
    item.mixer = new THREE.AnimationMixer(cloned);
    const runClip = asset.clips.find((c) => c.name === 'Run_Arms') ?? asset.clips.find((c) => c.name === 'Run') ?? asset.clips[0];
    const atkClip = asset.clips.find((c) => c.name === 'Run_Attack') ?? runClip;
    if (runClip) {
      const act = item.mixer.clipAction(runClip);
      act.timeScale = 1.15 + Math.random() * 0.25;
      act.time = Math.random() * runClip.duration;
      act.play();
    }
    item.attackAction = atkClip ? item.mixer.clipAction(atkClip) : null;
  }

  private loadAllModels(): void {
    const loader = new GLTFLoader();
    loader.load(ZOMBIE_MODEL_PATH, (g) => {
      this.zombieAsset = { scene: g.scene, clips: g.animations };
      for (const item of this.pool) {
        if (item.kind === 'zombie' && !item.isBoss) this.attachZombieMesh(item, this.zombieAsset);
      }
    });
    loader.load(BOSS_MODEL_PATH, (g) => {
      this.bossAsset = { scene: g.scene, clips: g.animations };
    });

    BARRIER_PATHS.forEach((p) => loader.load(p, (g) => {
      this.barrierAssets.push(this.prepStatic(g.scene));
      this.populateStaticVisuals('barricade');
    }));

    VEHICLE_PATHS.forEach((p) => loader.load(p, (g) => {
      this.vehicleAssets.push(this.prepStatic(g.scene));
      this.populateStaticVisuals('vehicle');
    }));
  }

  private populateStaticVisuals(kind: 'barricade' | 'vehicle'): void {
    const list = kind === 'barricade' ? this.barrierAssets : this.vehicleAssets;
    if (list.length === 0) return;
    let idx = 0;
    for (const item of this.pool) {
      if (item.kind !== kind) continue;
      item.visualSlot.clear();
      if (kind === 'barricade') {
        const main = this.barrierAssets[0].clone(true);
        main.scale.setScalar(1.22);
        item.visualSlot.add(main);
        if (this.barrierAssets.length > 1) {
          const prop = this.barrierAssets[(idx % (this.barrierAssets.length - 1)) + 1].clone(true);
          prop.position.set(idx % 2 === 0 ? 0.65 : -0.65, 0, -0.35);
          item.visualSlot.add(prop);
        }
      } else {
        const car = list[idx % list.length].clone(true);
        car.scale.setScalar(0.84);
        car.rotation.y = (idx % 2 === 0 ? 0.14 : -0.14);
        item.visualSlot.add(car);
      }
      idx++;
    }
  }

  private drawLabel(item: PooledObstacle, text: string, accent: string): void {
    if (!item.labelCanvas || !item.labelTexture || !item.label) return;
    if (!text) { item.label.visible = false; return; }
    item.label.visible = true;
    const ctx = item.labelCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(3, 6, 15, 0.86)';
    ctx.beginPath(); ctx.roundRect(10, 10, 236, 44, 10); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 16), 128, 33);
    item.labelTexture.needsUpdate = true;
  }

  private acquire(kind: ObstacleKind): PooledObstacle | undefined {
    return this.pool.find((o) => o.kind === kind && !o.active);
  }

  public spawnBarricade(laneIndex = Math.floor(Math.random() * 3), z = -44, airDrop = false): void {
    const obs = this.acquire('barricade');
    if (!obs) return;
    obs.active = true;
    obs.targetX = LANES[laneIndex];
    obs.dropVelY = airDrop ? -18 : 0;
    obs.group.position.set(obs.targetX, airDrop ? 5.5 : 0, z);
    obs.group.visible = true;
  }

  public spawnVehicle(laneIndex: number, z = -50): void {
    const obs = this.acquire('vehicle');
    if (!obs) return;
    obs.active = true;
    obs.targetX = LANES[laneIndex];
    obs.dropVelY = 0;
    obs.group.position.set(obs.targetX, 0, z);
    obs.group.visible = true;
  }

  public spawnZombie(username = '', fromSide = Math.random() > 0.45, laneIndex = Math.floor(Math.random() * 3)): void {
    const obs = this.acquire('zombie');
    if (!obs) return;
    if (obs.isBoss && this.zombieAsset) this.attachZombieMesh(obs, this.zombieAsset);
    const tx = LANES[laneIndex];
    const sx = fromSide ? (Math.random() > 0.5 ? 5.4 : -5.4) : tx;
    obs.active = true;
    obs.isBoss = false;
    obs.attacking = false;
    obs.clearanceY = 1.55;
    obs.targetX = tx;
    obs.extraSpeed = 5.4 + Math.random() * 2.4;
    obs.group.scale.setScalar(1.12);
    obs.group.position.set(sx, 0, fromSide ? -32 : -48);
    obs.group.visible = true;
    if (obs.bossLight) obs.bossLight.intensity = 0;
    const tag = username ? (username.startsWith('@') ? username : `@${username}`) : '';
    this.drawLabel(obs, tag, '#ef4444');
  }

  public spawnBossZombie(label = 'JEFE HORDA', laneIndex = 1): void {
    const obs = this.acquire('zombie');
    if (!obs) return;
    if (this.bossAsset) this.attachZombieMesh(obs, this.bossAsset);
    const x = LANES[laneIndex];
    obs.active = true;
    obs.isBoss = true;
    obs.attacking = false;
    obs.clearanceY = 2.4;
    obs.targetX = x;
    obs.extraSpeed = 7.2;
    obs.group.scale.setScalar(1.65);
    obs.group.position.set(x, 0, -52);
    obs.group.visible = true;
    if (obs.bossLight) obs.bossLight.intensity = 22;
    this.drawLabel(obs, `☠ ${label}`, '#f59e0b');
  }

  private spawnWave(): void {
    const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
    const roll = Math.random();
    if (roll < 0.36) {
      this.spawnVehicle(lanes[0], -52);
      this.spawnBarricade(lanes[1], -50);
    } else if (roll < 0.72) {
      this.spawnBarricade(lanes[0], -48);
      this.spawnZombie('', true, lanes[1]);
    } else {
      this.spawnVehicle(lanes[0], -52);
      this.spawnZombie('', false, lanes[1]);
    }
  }

  public boostHorde(seconds = 5): void { this.hordeBoostTimer = Math.max(this.hordeBoostTimer, seconds); }

  public getActiveColliders(): { collider: RAPIER.Collider; clearanceY: number; consume: () => void }[] {
    return this.pool
      .filter((o) => o.active)
      .map((o) => ({ collider: o.collider, clearanceY: o.clearanceY, consume: () => this.deactivate(o) }));
  }

  private deactivate(o: PooledObstacle): void {
    o.active = false;
    o.group.visible = false;
    if (o.bossLight) o.bossLight.intensity = 0;
    o.body.setNextKinematicTranslation({ x: 0, y: -50, z: 0 });
  }

  public reset(): void {
    this.spawnTimer = 0.9;
    this.hordeBoostTimer = 0;
    for (const o of this.pool) this.deactivate(o);
  }

  public update(dt: number, roadSpeed: number, playerX: number): void {
    if (this.hordeBoostTimer > 0) this.hordeBoostTimer = Math.max(0, this.hordeBoostTimer - dt);
    const hordeMult = this.hordeBoostTimer > 0 ? 1.48 : 1;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = Math.max(0.75, 1.35 - roadSpeed * 0.02) + Math.random() * 0.45;
      this.spawnWave();
    }

    for (const o of this.pool) {
      if (!o.active) continue;
      o.mixer?.update(dt * hordeMult);

      if (o.group.position.y > 0) {
        o.dropVelY -= 42 * dt;
        o.group.position.y = Math.max(0, o.group.position.y + o.dropVelY * dt);
      }

      o.group.position.z += (roadSpeed + o.extraSpeed * hordeMult) * dt;

      if (o.kind === 'zombie') {
        const steerTarget = o.isBoss ? playerX : o.targetX;
        const dx = steerTarget - o.group.position.x;
        o.group.position.x += dx * Math.min(1, dt * (o.isBoss ? 2.6 : 4.2));
        o.visualSlot.rotation.y = Math.atan2(dx * 0.35, 1);

        if (!o.attacking && o.group.position.z > -9 && o.attackAction) {
          o.attacking = true;
          o.attackAction.reset().play();
        }
      }

      if (o.group.position.z > 8) {
        this.deactivate(o);
        continue;
      }

      const halfY = o.kind === 'barricade' ? 0.48 : o.kind === 'vehicle' ? 0.95 : 0.85 * o.group.scale.y;
      o.body.setNextKinematicTranslation({
        x: o.group.position.x,
        y: o.group.position.y + halfY,
        z: o.group.position.z,
      });
    }
  }
}
