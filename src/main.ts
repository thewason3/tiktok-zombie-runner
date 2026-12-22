import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { StreetEnvironment } from './scene/environment';
import { Player } from './entities/player';
import { ObstacleManager } from './entities/obstacles';
import { initLiveEvents } from './live/events';
import { Hud } from './ui/hud';

const BASE_GOAL = 1000;
const BASE_SPEED = 15.5;
const MAX_LIVES = 3;

class SoundFx {
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (!this.ctx && typeof AudioContext !== 'undefined') this.ctx = new AudioContext();
    if (this.ctx?.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  public play(type: 'jump' | 'slide' | 'hit' | 'zombie' | 'blackout' | 'boss'): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'jump') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now); osc.stop(now + 0.15);
    } else if (type === 'slide') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.14);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now); osc.stop(now + 0.15);
    } else if (type === 'hit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now); osc.stop(now + 0.3);
    } else if (type === 'zombie') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.linearRampToValueAtTime(140, now + 0.12);
      osc.frequency.linearRampToValueAtTime(72, now + 0.28);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now); osc.stop(now + 0.3);
    } else if (type === 'blackout') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.2);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now); osc.stop(now + 0.22);
    } else if (type === 'boss') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(65, now);
      osc.frequency.linearRampToValueAtTime(48, now + 0.45);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.start(now); osc.stop(now + 0.48);
    }
  }
}

async function bootstrap(): Promise<void> {
  await RAPIER.init();

  const stage = document.getElementById('stage')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 9 / 16, 0.1, 130);
  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  const sfx = new SoundFx();

  const resize = (): void => {
    const w = stage.clientWidth || 360;
    const h = stage.clientHeight || 640;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  const env = new StreetEnvironment(scene);
  const player = new Player(scene, world);
  player.onActionSfx = (k) => sfx.play(k);
  const obstacles = new ObstacleManager(scene, world);

  let distance = 0;
  let goal = BASE_GOAL;
  let lives = MAX_LIVES;
  let running = true;
  let shake = 0;
  let fovBoost = 0;
  let elapsed = 0;

  const resetGame = (): void => {
    distance = 0;
    goal = BASE_GOAL;
    lives = MAX_LIVES;
    running = true;
    shake = 0;
    fovBoost = 0;
    env.reset();
    player.reset();
    obstacles.reset();
    hud.hideEnd();
    hud.update(distance, goal, lives, MAX_LIVES);
    hud.showAlert('¡Fuga iniciada! Evacuación a 1,000m', 1800);
  };

  const hud = new Hud(stage, resetGame);

  initLiveEvents(stage, {
    onLike: () => {
      if (!running) return;
      obstacles.boostHorde(5);
      env.boostFog(5);
      fovBoost = 5;
      shake = Math.max(shake, 0.14);
      hud.showAlert('¡Likes! Horda frenética y niebla espesa (5s)');
    },
    onComment: (username) => {
      if (!running) return;
      obstacles.spawnZombie(username, Math.random() > 0.35, player.getCurrentLane());
      shake = Math.max(shake, 0.16);
      sfx.play('zombie');
      hud.showAlert(`¡@${username} invocó un Zombi Runner!`);
    },
    onGiftSmall: () => {
      if (!running) return;
      obstacles.spawnBarricade(player.getCurrentLane(), -30, true);
      shake = Math.max(shake, 0.22);
      sfx.play('hit');
      hud.showAlert('¡Barricada lanzada frente a ti! ¡Salta!');
    },
    onGiftMedium: () => {
      if (!running) return;
      env.disableFlashlight(5);
      shake = Math.max(shake, 0.22);
      sfx.play('blackout');
      hud.showAlert('¡Linterna apagada durante 5 segundos!');
    },
    onGiftBig: () => {
      if (!running) return;
      goal += 100;
      obstacles.spawnBossZombie('JEFE HORDA', player.getCurrentLane());
      shake = Math.max(shake, 0.38);
      sfx.play('boss');
      hud.showAlert('¡Meta +100m y Jefe Zombi Mutante en camino!');
    },
    onReset: resetGame,
  });

  let lastTime = performance.now();

  const animate = (now: number): void => {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += dt;

    const speed = running ? BASE_SPEED + Math.min(7, distance * 0.005) : 0;

    player.update(dt, running);
    env.update(dt, speed, player.group.position, Math.max(0, goal - distance));

    if (running) {
      obstacles.update(dt, speed, player.group.position.x);
      world.step();

      if (player.canTakeHit()) {
        const playerElev = player.getElevation();
        for (const item of obstacles.getActiveColliders()) {
          if (playerElev >= item.clearanceY) continue;
          if (world.intersectionPair(player.collider, item.collider)) {
            item.consume();
            lives -= 1;
            const fatal = lives <= 0;
            player.triggerHit(fatal);
            hud.flashDamage();
            sfx.play('hit');
            shake = 0.42;
            hud.showAlert(fatal ? '¡La horda te alcanzó!' : `¡Impacto! Te quedan ${lives} vidas`);
            if (fatal) {
              running = false;
              hud.showEnd(false, distance);
            }
            break;
          }
        }
      }

      distance += speed * dt;
      if (distance >= goal) {
        distance = goal;
        running = false;
        player.celebrate();
        hud.showEnd(true, distance);
      }
      hud.update(distance, goal, lives, MAX_LIVES);
    }

    if (fovBoost > 0) fovBoost = Math.max(0, fovBoost - dt);
    const targetFov = fovBoost > 0 ? 68 : 62;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }

    shake = Math.max(0, shake - dt * 0.95);
    const breathY = Math.sin(elapsed * 3.1) * 0.035;
    const strideY = running ? Math.abs(Math.sin(elapsed * 12.5)) * 0.055 : 0;
    const slideOffset = player.isSliding() ? -0.45 : 0;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;

    camera.position.set(
      player.group.position.x * 0.72 + sx,
      2.45 + player.group.position.y * 0.45 + slideOffset + breathY + strideY + sy,
      4.25
    );
    camera.lookAt(player.group.position.x * 0.55, 1.3 + player.group.position.y * 0.3, -13);

    renderer.render(scene, camera);
  };

  requestAnimationFrame(animate);
}

bootstrap();
