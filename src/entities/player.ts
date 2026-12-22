import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';

export const PLAYER_MODEL_PATH = './models/runner.glb';
export const LANES = [-2.4, 0, 2.4] as const;

const GRAVITY = -34;
const JUMP_VELOCITY = 13.2;

export class Player {
  public readonly group = new THREE.Group();
  public readonly collider: RAPIER.Collider;
  private readonly body: RAPIER.RigidBody;
  private readonly fallback: THREE.Mesh;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private currentAnim = '';
  private laneIndex = 1;
  private verticalVel = 0;
  private isGrounded = true;
  private slideTimer = 0;
  private jumpBuffer = 0;
  private invulnTimer = 0;
  public onActionSfx: ((kind: 'jump' | 'slide') => void) | null = null;

  constructor(scene: THREE.Scene, world: RAPIER.World) {
    this.fallback = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.85, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
    );
    this.fallback.position.y = 0.85;
    this.fallback.castShadow = true;
    const rimLight = new THREE.PointLight(0x7dd3fc, 9, 4.2, 1.5);
    rimLight.position.set(0, 1.75, 1.15);
    this.group.add(this.fallback, rimLight);
    scene.add(this.group);

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.85, 0)
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(0.42, 0.32)
        .setSensor(true)
        .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL),
      this.body
    );

    this.loadCharacter();
    this.bindInput();
  }

  private loadCharacter(): void {
    new GLTFLoader().load(
      PLAYER_MODEL_PATH,
      (gltf) => {
        const model = gltf.scene;
        model.rotation.y = Math.PI;
        model.scale.setScalar(1.05);
        const box = new THREE.Box3().setFromObject(model);
        model.position.y = -box.min.y;
        model.traverse((n) => {
          if ((n as THREE.Mesh).isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
          }
        });
        this.group.remove(this.fallback);
        this.group.add(model);

        this.mixer = new THREE.AnimationMixer(model);
        for (const clip of gltf.animations) {
          this.actions.set(clip.name, this.mixer.clipAction(clip));
        }
        this.playAnim('Run', true, 1.22);
      },
      undefined,
      () => {
        // Fallback stays if runner.glb is missing.
      }
    );
  }

  private playAnim(name: string, loop = true, timeScale = 1): void {
    if (this.currentAnim === name) return;
    const next = this.actions.get(name) ?? this.actions.get('Run');
    if (!next) return;
    const prev = this.actions.get(this.currentAnim);
    this.currentAnim = name;
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.timeScale = timeScale;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.14, false);
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.moveLane(-1);
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') this.moveLane(1);
      else if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') this.jump();
      else if (e.code === 'KeyS' || e.code === 'ArrowDown') this.slide();
    });

    let sx = 0;
    let sy = 0;
    window.addEventListener('touchstart', (e) => {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) this.moveLane(dx > 0 ? 1 : -1);
      else if (dy < -32) this.jump();
      else if (dy > 32) this.slide();
    }, { passive: true });
  }

  public moveLane(delta: -1 | 1): void {
    this.laneIndex = Math.max(0, Math.min(LANES.length - 1, this.laneIndex + delta));
  }

  public jump(): void {
    this.jumpBuffer = 0.16;
  }

  public slide(): void {
    if (!this.isGrounded) {
      this.verticalVel = Math.min(this.verticalVel, -22);
    }
    this.slideTimer = 0.62;
    this.playAnim('Duck', true, 1.4);
    this.onActionSfx?.('slide');
  }

  public getCurrentLane(): number { return this.laneIndex; }
  public getElevation(): number { return this.group.position.y; }
  public isSliding(): boolean { return this.slideTimer > 0; }
  public canTakeHit(): boolean { return this.invulnTimer <= 0; }

  public triggerHit(fatal: boolean): void {
    this.invulnTimer = 1.35;
    if (fatal) {
      this.playAnim('Death', false, 1.0);
    } else {
      this.playAnim('HitReact', false, 1.35);
      window.setTimeout(() => {
        if (this.currentAnim === 'HitReact') this.playAnim('Run', true, 1.22);
      }, 340);
    }
  }

  public celebrate(): void {
    this.playAnim('Yes', true, 1.0);
  }

  public reset(): void {
    this.laneIndex = 1;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.slideTimer = 0;
    this.jumpBuffer = 0;
    this.invulnTimer = 0;
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.group.visible = true;
    this.playAnim('Run', true, 1.22);
    this.body.setNextKinematicTranslation({ x: 0, y: 0.85, z: 0 });
  }

  public update(dt: number, active: boolean): void {
    if (active) {
      const targetX = LANES[this.laneIndex];
      const dx = targetX - this.group.position.x;
      this.group.position.x += dx * Math.min(1, dt * 15);
      this.group.rotation.z = -dx * 0.09;
      this.group.rotation.y = dx * 0.12;

      if (this.jumpBuffer > 0) {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
        if (this.isGrounded) {
          this.isGrounded = false;
          this.slideTimer = 0;
          this.jumpBuffer = 0;
          this.verticalVel = JUMP_VELOCITY;
          this.playAnim('Jump_Idle', true, 1.1);
          this.onActionSfx?.('jump');
        }
      }

      if (!this.isGrounded) {
        this.verticalVel += GRAVITY * dt;
        this.group.position.y += this.verticalVel * dt;
        if (this.group.position.y <= 0) {
          this.group.position.y = 0;
          this.verticalVel = 0;
          this.isGrounded = true;
          this.playAnim(this.slideTimer > 0 ? 'Duck' : 'Run', true, 1.24);
        }
      }

      if (this.slideTimer > 0) {
        this.slideTimer = Math.max(0, this.slideTimer - dt);
        if (this.slideTimer === 0 && this.isGrounded && this.currentAnim === 'Duck') {
          this.playAnim('Run', true, 1.24);
        }
      }
    }

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.group.visible = this.invulnTimer === 0 || Math.floor(this.invulnTimer * 18) % 2 === 0;
    }

    this.mixer?.update(dt);
    const colY = this.group.position.y + (this.slideTimer > 0 ? 0.45 : 0.85);
    this.body.setNextKinematicTranslation({
      x: this.group.position.x,
      y: colY,
      z: this.group.position.z,
    });
  }
}
