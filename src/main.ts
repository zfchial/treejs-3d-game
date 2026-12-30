import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
import { CONFIG, ELEMENT_BY_ID, ELEMENT_ORDER, type ElementId } from './config';
import { terrainHeight, WORLD_HALF } from './terrain';
import { World } from './world';
import { FX } from './fx';
import { SFX } from './audio';
import { ClassicalMusic, type MusicMood } from './music';
import { EnemyManager, type CombatHooks } from './enemies';
import { Player, SPAWN_POINT, type PlayerInput } from './player';
import { UI } from './ui';
import { QuestManager, type QuestProgressEvent } from './quests';
import { loadSave, writeSave, clearSave, type SaveData } from './save';
import { Net, resolveNetUrl, resolvePlayerName, type NetAnim } from './net';
import { RemotePlayers } from './remote';
import { TouchControls } from './touch';

// ---------- Renderer dan scene ----------

const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const EXPOSURE_KEY = 'pulau-angin-exposure';
const DEFAULT_EXPOSURE = 0.72;
const MUSIC_VOL_KEY = 'pulau-angin-music-vol';
const MUSIC_MUTE_KEY = 'pulau-angin-music-mute';
const DEFAULT_MUSIC_VOL = 0.55;

function clampExposure(v: number): number {
  return Math.max(0.5, Math.min(1.0, v));
}

function clampMusicVol(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function loadMusicVol(): number {
  try {
    const raw = localStorage.getItem(MUSIC_VOL_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return clampMusicVol(n);
    }
  } catch {
    // abaikan
  }
  return DEFAULT_MUSIC_VOL;
}

function saveMusicVol(v: number): void {
  try {
    localStorage.setItem(MUSIC_VOL_KEY, clampMusicVol(v).toFixed(2));
  } catch {
    // abaikan
  }
}

function loadMusicMuted(): boolean {
  try {
    const raw = localStorage.getItem(MUSIC_MUTE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

function saveMusicMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUSIC_MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // abaikan
  }
}

function loadExposure(): number {
  try {
    const raw = localStorage.getItem(EXPOSURE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return clampExposure(n);
    }
  } catch {
    // abaikan
  }
  return DEFAULT_EXPOSURE;
}

function saveExposure(v: number): void {
  try {
    localStorage.setItem(EXPOSURE_KEY, v.toFixed(2));
  } catch {
    // abaikan
  }
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = loadExposure();
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.environmentIntensity = 0.45;

// Image-Based Lighting (HDRI 1K dengan fallback RoomEnvironment).
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const applyFallbackEnv = (): void => {
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  scene.environment = envRT.texture;
  room.dispose();
  pmrem.dispose();
};
new RGBELoader().load(
  '/assets/hdri/sky_1k.hdr',
  (hdrTex) => {
    hdrTex.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(hdrTex);
    scene.environment = envRT.texture;
    hdrTex.dispose();
    pmrem.dispose();
  },
  undefined,
  () => {
    applyFallbackEnv();
  },
);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1500);

function handleResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= 0 || h <= 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => {
  handleResize();
  window.setTimeout(handleResize, 120);
});

// ---------- Objek permainan ----------

const ui = new UI(camera);
const fx = new FX(scene);
const sfx = new SFX();
const music = new ClassicalMusic();
music.setVolume(loadMusicVol());
music.setMuted(loadMusicMuted());
const world = new World(scene);
const quests = new QuestManager();
const knownLitTorches = new Set<string>();

function resetKnownLitTorches(): void {
  knownLitTorches.clear();
  for (const t of world.torches) {
    if (t.lit) knownLitTorches.add(t.id);
  }
}

function syncQuestsUI(): void {
  for (const npc of world.npcs) {
    world.setNpcMarker(npc.id, quests.getNpcMarker(npc.id));
  }
  ui.updateQuests(quests.getTrackerList());
}

function handleQuestProgress(ev: QuestProgressEvent): void {
  if (!ev.changed) return;
  syncQuestsUI();
  if (ev.readyQuests.length > 0) {
    sfx.play('quest');
    const q = ev.readyQuests[0];
    ui.toast(`Misi siap lapor: ${q.title} — temui ${q.npcName}!`);
  }
  doSave();
}

let player: Player;
let hitStopTimer = 0;
let combatTimer = 0;
let ultiCamT = 0;
let ultiCamMax = 0.68;
let dashFovT = 0;
const DASH_FOV_DUR = 0.28;
let skillFovT = 0;
const SKILL_FOV_DUR = 0.22;
const BASE_FOV = 60;
let currentFov = BASE_FOV;

const hooks: CombatHooks = {
  number: (pos, text, css, big) => ui.number(pos, text, css, big),
  toast: (t) => ui.toast(t),
  damagePlayer: (amount, x, z) => {
    combatTimer = 7;
    player.takeDamage(amount, x, z);
  },
  healPlayer: (n) => player.heal(n),
  addEnergy: (n) => player.addEnergy(n),
  shake: (a) => addShake(a),
  hitStop: (sec) => {
    hitStopTimer = Math.max(hitStopTimer, Math.min(0.08, sec));
  },
  onBossDefeated: () => {
    saveState.bossDefeatedAt = Date.now();
  },
  onEnemyKilled: (type) => {
    handleQuestProgress(quests.onEnemyKill(type));
  },
  onBossPhase: (title, subtitle, enraged) => {
    ui.showBossBanner(title, subtitle, enraged);
  },
  addRupie: (amount, pos) => addRupie(amount, pos),
  playerPos: () => player.pos,
  onUltiStart: (elemName, burstName, css) => {
    ultiCamT = 0.68;
    ultiCamMax = 0.68;
    ui.showUltiBanner(elemName, burstName, css);
  },
  onSkillStart: (elemName, skillName, css) => {
    ui.showSkillFx(elemName, skillName, css);
    skillFovT = SKILL_FOV_DUR;
    sfx.playSkillElem(player.element);
  },
  onDashFx: () => {
    dashFovT = DASH_FOV_DUR;
  },
  onSkillFeedback: (id, msg) => {
    ui.nudgeSkill(id);
    ui.toast(msg);
  },
  onCombatEvent: () => {
    combatTimer = 7;
  },
};

/** Tambah rupie pemain dan tampilkan angka melayang di lokasi sumbernya. */
function addRupie(amount: number, pos?: THREE.Vector3): void {
  if (!(amount > 0)) return;
  player.rupie += amount;
  if (pos) ui.number(new THREE.Vector3(pos.x, pos.y, pos.z), `+${amount} Rupie`, '#ffd86b', amount >= 100);
}

const enemies = new EnemyManager(scene, world, fx, sfx, hooks);
player = new Player(scene, world, enemies, fx, sfx, hooks);

// ---------- Multiplayer LAN ----------

const remotes = new RemotePlayers(scene);
let netOnline = false;

function updateNetBadge(): void {
  const el = document.getElementById('netstat');
  if (!el) return;
  if (!netOnline) {
    el.textContent = 'Multiplayer: offline';
    el.classList.remove('on');
    return;
  }
  const others = remotes.count;
  el.textContent = others > 0 ? `Multiplayer: ${others} pemain lain` : 'Multiplayer: menunggu pemain lain';
  el.classList.add('on');
}

const net = new Net(resolveNetUrl(), resolvePlayerName(), {
  onAdd: (p) => {
    remotes.add(p);
    updateNetBadge();
  },
  onState: (p) => remotes.state(p),
  onAct: (id, kind, idx, cast, el) => remotes.act(id, kind, idx, cast, el),
  onLeave: (id) => {
    remotes.remove(id);
    updateNetBadge();
  },
  onStatus: (ok) => {
    netOnline = ok;
    if (!ok) remotes.clear();
    updateNetBadge();
  },
});

const nameInput = document.getElementById('playername') as HTMLInputElement | null;
if (nameInput) {
  try {
    const saved = localStorage.getItem('pulau-angin-name');
    if (saved) nameInput.value = saved;
  } catch {
    // abaikan
  }
}

// ---------- Simpanan ----------

function freshSave(): SaveData {
  return {
    version: 1,
    pos: [SPAWN_POINT.x, terrainHeight(SPAWN_POINT.x, SPAWN_POINT.z), SPAWN_POINT.z],
    camYaw: 0,
    camPitch: 0.28,
    element: CONFIG.startElement,
    hp: CONFIG.maxHp,
    energy: 0,
    rupie: 0,
    openedChests: [],
    activeWaypoints: [],
    litTorches: [],
    bossDefeatedAt: null,
    dayTime: 0.3,
    quests: {},
  };
}

let saveState: SaveData = freshSave();
const existingSave = loadSave();

function applySave(save: SaveData): void {
  saveState = {
    ...save,
    openedChests: [...save.openedChests],
    activeWaypoints: [...save.activeWaypoints],
    litTorches: [...save.litTorches],
    quests: save.quests ? { ...save.quests } : undefined,
  };
  world.applySave(saveState);
  resetKnownLitTorches();
  quests.hydrate(save.quests);
  quests.onWaypointActive(world.waypoints.filter((w) => w.active).length);
  syncQuestsUI();
  camYaw = saveState.camYaw;
  camPitch = saveState.camPitch;

  // Posisi pemain: pastikan tidak di dalam tanah atau di luar pulau.
  let [x, y, z] = saveState.pos;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) > WORLD_HALF - 2) {
    x = SPAWN_POINT.x;
    z = SPAWN_POINT.z;
  }
  const h = terrainHeight(x, z);
  if (!Number.isFinite(y) || y < h - 3 || y > h + 4) y = Math.max(h, -0.55);
  player.pos.set(x, y, z);
  player.char.root.position.copy(player.pos);

  player.element = ELEMENT_ORDER.includes(saveState.element) ? saveState.element : CONFIG.startElement;
  player.char.setAccent(ELEMENT_BY_ID[player.element].hex);
  player.hp = Math.min(CONFIG.maxHp, Math.max(1, saveState.hp || CONFIG.maxHp));
  player.energy = Math.min(100, Math.max(0, saveState.energy || 0));
  player.rupie = Math.max(0, Math.floor(saveState.rupie || 0));
  player.setLastWaypoint(SPAWN_POINT.x, SPAWN_POINT.z, 'Titik Awal');
  player.alive = true;
  player.mode = 'ground';

  // Bos: sisa waktu muncul lagi.
  if (saveState.bossDefeatedAt) {
    const elapsed = (Date.now() - saveState.bossDefeatedAt) / 1000;
    const remaining = CONFIG.boss.respawn - elapsed;
    enemies.setBossRespawn(Math.max(0, remaining));
  }
}

function doSave(): void {
  saveState.pos = [player.pos.x, player.pos.y, player.pos.z];
  saveState.camYaw = camYaw;
  saveState.camPitch = camPitch;
  saveState.element = player.element;
  saveState.hp = player.alive ? player.hp : CONFIG.maxHp;
  saveState.energy = player.energy;
  saveState.rupie = player.rupie;
  saveState.openedChests = world.chests.filter((c) => c.opened).map((c) => c.id);
  saveState.activeWaypoints = world.waypoints.filter((w) => w.active).map((w) => w.id);
  saveState.litTorches = world.torches.filter((t) => t.lit).map((t) => t.id);
  if (!enemies.boss.alive && !saveState.bossDefeatedAt) saveState.bossDefeatedAt = Date.now();
  if (enemies.boss.alive) saveState.bossDefeatedAt = null;
  saveState.dayTime = world.dayTime;
  saveState.quests = quests.serialize();
  writeSave(saveState);
}

// ---------- Status permainan ----------

type Mode = 'start' | 'play' | 'pause' | 'dialog' | 'teleport';
let mode: Mode = 'start';
let camYaw = 0;
let camPitch = 0.28;
let shake = 0;
let time = 0;
let saveTimer = 0;

function addShake(a: number): void {
  shake = Math.min(1.4, shake + a);
}

function requestLock(): void {
  if (touch.active || typeof canvas.requestPointerLock !== 'function') return;
  try {
    const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch {
    // abaikan: pemain bisa klik layar untuk mengunci mouse
  }
}

function releaseLock(): void {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function startGame(useSave: boolean): void {
  sfx.init();
  sfx.play('click');
  music.start();
  music.setPaused(false);
  combatTimer = 0;
  ultiCamT = 0;
  dashFovT = 0;
  skillFovT = 0;
  touch.setSprint(false);
  if (useSave && existingSave) applySave(existingSave);
  else {
    saveState = freshSave();
    world.applySave(saveState);
    resetKnownLitTorches();
    quests.hydrate(undefined);
    quests.onWaypointActive(0);
    syncQuestsUI();
    player.pos.set(SPAWN_POINT.x, terrainHeight(SPAWN_POINT.x, SPAWN_POINT.z), SPAWN_POINT.z);
    player.char.root.position.copy(player.pos);
    player.hp = CONFIG.maxHp;
    player.energy = 0;
    player.rupie = 0;
    camYaw = 0;
    camPitch = 0.28;
  }
  // Nama pemain untuk multiplayer.
  net.name = resolvePlayerName(nameInput?.value ?? '');
  if (nameInput) nameInput.value = net.name;
  net.start();
  ui.hideStart();
  ui.showPause(false);
  mode = 'play';
  saveTimer = 0;
  requestLock();
  ui.toast('Selamat datang di Pulau Angin!');
}

function pauseGame(): void {
  if (mode !== 'play') return;
  mode = 'pause';
  music.setPaused(true);
  touch.reset();
  releaseLock();
  ui.showPause(true);
  ui.setPrompt(null);
  doSave();
}

function resumeGame(): void {
  if (mode !== 'pause') return;
  sfx.init();
  music.setPaused(false);
  ui.showPause(false);
  mode = 'play';
  requestLock();
}

function openTeleportPanel(): void {
  const near = world.nearWaypoint(player.pos, 4.0);
  const list = world.waypoints
    .filter((w) => w.active)
    .map((w) => ({ id: w.id, name: w.name, current: !!near && near.id === w.id }));
  if (!list.length) {
    ui.toast('Belum ada titik teleport yang aktif.');
    return;
  }
  mode = 'teleport';
  touch.reset();
  releaseLock();
  ui.setPrompt(null);
  ui.openTeleport(list);
}

ui.onTeleportPick = (id: string) => {
  const w = world.waypoints.find((x) => x.id === id);
  if (w) {
    player.teleportTo(w.pos.x, w.pos.z);
    player.setLastWaypoint(w.pos.x, w.pos.z, w.name);
    ui.toast(`Teleport ke ${w.name}`);
  }
  mode = 'play';
  requestLock();
};

ui.onPickElement = (el: ElementId) => {
  if (mode === 'play') player.switchElement(el);
};

ui.onPromptTap = () => {
  interact();
};

function interact(): void {
  if (mode === 'dialog') {
    ui.advanceDialog();
    if (!ui.dialogOpen) {
      mode = 'play';
      requestLock();
    }
    return;
  }
  if (mode !== 'play') return;
  const npc = world.nearNpc(player.pos);
  if (npc) {
    mode = 'dialog';
    touch.reset();
    releaseLock();
    ui.setPrompt(null);
    const res = quests.interactNpc(npc.id);
    const heading = npc.role ? `${npc.name} · ${npc.role}` : npc.name;
    ui.showDialog(heading, res.lines);
    if (res.reward) {
      if (res.reward.rupie > 0) {
        addRupie(res.reward.rupie, new THREE.Vector3(player.pos.x, player.pos.y + 1.8, player.pos.z));
      }
      if (res.reward.fullHeal) {
        player.heal(CONFIG.maxHp);
      }
      if (res.reward.fullEnergy) {
        player.addEnergy(100);
      }
    }
    if (res.event === 'accepted' || res.event === 'completed') {
      sfx.play('quest');
      if (res.toast) ui.toast(res.toast);
      syncQuestsUI();
      doSave();
    }
    return;
  }
  const w = world.nearWaypoint(player.pos, 3.9);
  if (w && w.active) {
    openTeleportPanel();
    return;
  }
  if (w && !w.active) {
    ui.toast('Dekati titik teleport untuk mengaktifkannya.');
  }
}

// ---------- Input ----------

function toggleMusicMute(): void {
  const next = !music.muted;
  music.setMuted(next);
  saveMusicMuted(next);
  if (!next && mode !== 'start') {
    music.start();
  }
  ui.setMusicMuted(music.muted);
}

const touch = new TouchControls(canvas, {
  onLook: (dx, dy) => {
    camYaw -= dx * 0.0052;
    camPitch = Math.max(-0.42, Math.min(1.1, camPitch + dy * 0.0044));
  },
  onAttack: () => player.tryAttack(),
  onJump: () => player.onJump(),
  onDash: () => player.tryDash(),
  onSprintToggle: (on) => ui.setSprintActive(on),
  onSkill: () => player.trySkill(),
  onBurst: () => player.tryBurst(),
  onPause: () => pauseGame(),
  onToggleMusic: () => toggleMusicMute(),
  onTouchMode: (on) => ui.setTouchMode(on),
  isPlaying: () => mode === 'play',
});
ui.setTouchMode(touch.active);
ui.setSprintActive(touch.sprint);

const exposureSlider = document.getElementById('exposureSlider') as HTMLInputElement | null;
const exposureVal = document.getElementById('exposureVal');
const syncExposureUI = (v: number): void => {
  const clamped = clampExposure(v);
  renderer.toneMappingExposure = clamped;
  if (exposureSlider) exposureSlider.value = clamped.toFixed(2);
  if (exposureVal) exposureVal.textContent = `${Math.round(clamped * 100)}%`;
};
syncExposureUI(renderer.toneMappingExposure);
exposureSlider?.addEventListener('input', () => {
  const raw = Number(exposureSlider.value);
  if (!Number.isFinite(raw)) return;
  const clamped = clampExposure(raw);
  syncExposureUI(clamped);
  saveExposure(clamped);
});

const musicSlider = document.getElementById('musicSlider') as HTMLInputElement | null;
const musicVal = document.getElementById('musicVal');
const syncMusicUI = (): void => {
  const pct = Math.round(music.volume * 100);
  if (musicSlider) musicSlider.value = String(pct);
  if (musicVal) musicVal.textContent = `${pct}%`;
  ui.setMusicMuted(music.muted);
};
syncMusicUI();
musicSlider?.addEventListener('input', () => {
  const raw = Number(musicSlider.value);
  if (!Number.isFinite(raw)) return;
  const vol = clampMusicVol(raw / 100);
  music.setVolume(vol);
  saveMusicVol(vol);
  syncMusicUI();
});

document.getElementById('dialog')?.addEventListener('pointerdown', (e) => {
  if (mode !== 'dialog') return;
  e.preventDefault();
  e.stopPropagation();
  interact();
});

const keys = new Set<string>();

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (mode === 'teleport') {
      ui.closeTeleport();
      mode = 'play';
      requestLock();
      return;
    }
    if (mode === 'dialog') {
      ui.hideDialog();
      mode = 'play';
      requestLock();
      return;
    }
    if (mode === 'play') {
      pauseGame();
      return;
    }
    return;
  }
  if (mode === 'dialog') {
    if (e.code === 'KeyF' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      interact();
    }
    return;
  }
  if (mode !== 'play') return;

  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  switch (e.code) {
    case 'Space':
      player.onJump();
      break;
    case 'KeyE':
      player.trySkill();
      break;
    case 'KeyQ':
      player.tryBurst();
      break;
    case 'KeyF':
      interact();
      break;
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
    case 'Digit4':
    case 'Digit5':
    case 'Digit6':
    case 'Digit7': {
      const idx = Number(e.code.slice(5)) - 1;
      const el = ELEMENT_ORDER[idx];
      if (el) player.switchElement(el);
      break;
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (touch.active) return;
  if (mode === 'dialog') {
    interact();
    return;
  }
  if (mode !== 'play') return;
  if (document.pointerLockElement !== canvas) {
    requestLock();
    return;
  }
  if (e.button === 0) player.tryAttack();
  else if (e.button === 2) player.tryDash();
});

document.addEventListener('mousemove', (e) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  camYaw -= e.movementX * 0.0024;
  camPitch = Math.max(-0.42, Math.min(1.1, camPitch + e.movementY * 0.002));
});

document.addEventListener('pointerlockchange', () => {
  if (!touch.active && document.pointerLockElement !== canvas && mode === 'play') {
    pauseGame();
  }
});

// Tombol overlay.
document.getElementById('btnNew')!.addEventListener('click', () => startGame(false));
document.getElementById('btnContinue')!.addEventListener('click', () => startGame(true));
document.getElementById('btnResume')!.addEventListener('click', () => resumeGame());
document.getElementById('btnReset')!.addEventListener('click', () => {
  clearSave();
  window.location.reload();
});
for (const id of ['start', 'pause']) {
  document.getElementById(id)!.addEventListener('mousedown', (e) => e.stopPropagation());
}

window.addEventListener('beforeunload', () => {
  if (mode !== 'start') doSave();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play') pauseGame();
});

// ---------- Kamera ----------

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function updateCamera(dt: number): void {
  if (mode === 'start') {
    if (Math.abs(currentFov - BASE_FOV) > 0.01) {
      currentFov = BASE_FOV;
      camera.fov = BASE_FOV;
      camera.updateProjectionMatrix();
    }
    // Pemandangan berputar pelan di belakang layar judul.
    const a = time * 0.05;
    camera.position.set(Math.sin(a) * 250, 105, Math.cos(a) * 250);
    camera.lookAt(0, 22, 0);
    return;
  }

  let ultiBlend = 0;
  if (ultiCamT > 0 && ultiCamMax > 0) {
    const p = 1 - ultiCamT / ultiCamMax;
    if (p < 0.22) ultiBlend = smoothstep(p / 0.22);
    else if (p < 0.68) ultiBlend = 1;
    else ultiBlend = 1 - smoothstep((p - 0.68) / 0.32);
  }

  const target = new THREE.Vector3(player.pos.x, player.pos.y + 1.15, player.pos.z);
  const heroYaw = player.facing + 0.45;
  const yawDelta = Math.atan2(Math.sin(heroYaw - camYaw), Math.cos(heroYaw - camYaw));
  const useYaw = camYaw + yawDelta * ultiBlend;
  const heroPitch = 0.07;
  const usePitch = camPitch + (heroPitch - camPitch) * ultiBlend;
  const dist = 5.6 + (3.05 - 5.6) * ultiBlend;

  const cp = Math.cos(usePitch);
  const sp = Math.sin(usePitch);
  const cx = target.x + Math.sin(useYaw) * dist * cp;
  const cz = target.z + Math.cos(useYaw) * dist * cp;
  let cy = target.y + dist * sp + (0.45 - 0.22 * ultiBlend);
  const minY = Math.max(terrainHeight(cx, cz), -0.3) + 0.6;
  if (cy < minY) cy = minY;
  camera.position.set(cx, cy, cz);
  camera.lookAt(target.x, target.y + 0.3 + 0.22 * ultiBlend, target.z);

  let targetFov = BASE_FOV - 10 * ultiBlend;
  if (dashFovT > 0) {
    const dp = 1 - dashFovT / DASH_FOV_DUR;
    const kick = dp < 0.28 ? dp / 0.28 : Math.pow(1 - (dp - 0.28) / 0.72, 1.5);
    targetFov += 6 * kick;
  }
  if (skillFovT > 0) {
    const skp = 1 - skillFovT / SKILL_FOV_DUR;
    const kick = skp < 0.3 ? skp / 0.3 : Math.pow(1 - (skp - 0.3) / 0.7, 1.4);
    targetFov += 3 * kick;
  }
  const nextFov =
    Math.abs(targetFov - currentFov) < 0.02
      ? targetFov
      : currentFov + (targetFov - currentFov) * Math.min(1, dt * 18);
  if (Math.abs(nextFov - currentFov) > 0.001) {
    currentFov = nextFov;
    camera.fov = currentFov;
    camera.updateProjectionMatrix();
  }

  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.55;
    camera.position.y += (Math.random() - 0.5) * shake * 0.55;
    camera.position.z += (Math.random() - 0.5) * shake * 0.55;
    shake *= Math.exp(-5.5 * dt);
  }
}

// ---------- Interaksi otomatis di dunia ----------

function handleWorldInteractions(dt: number): void {
  const wp = world.activateWaypoints(player.pos);
  if (wp) {
    player.setLastWaypoint(wp.pos.x, wp.pos.z, wp.name);
    ui.toast(`Titik teleport aktif: ${wp.name}`);
    sfx.play('teleport');
    fx.ring(wp.pos, 0x7fe8ff, 3.4, 0.7);
    fx.pillar(wp.pos, 0x7fe8ff, 1.2, 5, 0.7);
    const activeCount = world.waypoints.filter((w) => w.active).length;
    handleQuestProgress(quests.onWaypointActive(activeCount));
  }
  const chest = world.openChestsNear(player.pos);
  if (chest) {
    sfx.play('chest');
    // Rupie dari membuka peti.
    addRupie(chest.big ? 160 : 25 + Math.floor(Math.random() * 16), new THREE.Vector3(chest.pos.x, chest.pos.y + 1.5, chest.pos.z));
    fx.ring(chest.pos, 0xffd86b, chest.big ? 3.2 : 2.2, 0.6);
    fx.burst(chest.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xffe08a, chest.big ? 30 : 16, 5, 0.8, 0.3, 3, 0.6);
    ui.toast(chest.big ? 'Peti besar terbuka! Kau menemukan harta langka.' : 'Peti terbuka!');
    handleQuestProgress(quests.onChestOpen());
  }

  for (const t of world.torches) {
    if (t.lit && !knownLitTorches.has(t.id)) {
      knownLitTorches.add(t.id);
      handleQuestProgress(quests.onTorchLit());
    }
  }

  // Prompt interaksi.
  const nearW = world.nearWaypoint(player.pos, 3.9);
  const nearNpc = world.nearNpc(player.pos);
  let prompt: string | null = null;
  if (nearW && nearW.active) prompt = 'Teleport';
  else if (nearNpc) prompt = `Bicara dengan ${nearNpc.name}`;
  else {
    for (const c of world.chests) {
      if (c.locked && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 4.5) {
        prompt = 'Terkunci — nyalakan 3 obor dengan elemen Api';
        break;
      }
    }
  }
  ui.setPrompt(prompt);

  saveTimer += dt;
  if (saveTimer > 5) {
    saveTimer = 0;
    doSave();
  }
}

// ---------- Frame utama ----------

let last = performance.now();
let prevAttackT = -1;
let prevCastT = -1;
let prevPX = player.pos.x;
let prevPZ = player.pos.z;
let moveSpeed = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.08, Math.max(0.0001, (now - last) / 1000));
  last = now;
  time += dt;

  if (hitStopTimer > 0) hitStopTimer = Math.max(0, hitStopTimer - dt);
  const playerDt = hitStopTimer > 0 ? dt * 0.12 : dt;

  if (mode === 'play') {
    if (!player.alive) ultiCamT = 0;
    else if (ultiCamT > 0) ultiCamT = Math.max(0, ultiCamT - dt);
    if (dashFovT > 0) dashFovT = Math.max(0, dashFovT - dt);
    if (skillFovT > 0) skillFovT = Math.max(0, skillFovT - dt);
    if (combatTimer > 0) combatTimer = Math.max(0, combatTimer - dt);

    const ultiSlowMo = ultiCamT > ultiCamMax * 0.45;
    const worldDt = ultiSlowMo ? Math.min(playerDt, dt * 0.26) : playerDt;

    const input: PlayerInput = {
      forward: keys.has('KeyW') || keys.has('ArrowUp'),
      back: keys.has('KeyS') || keys.has('ArrowDown'),
      left: keys.has('KeyA') || keys.has('ArrowLeft'),
      right: keys.has('KeyD') || keys.has('ArrowRight'),
      moveX: touch.moveX,
      moveY: touch.moveY,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.sprint,
      camYaw,
    };
    player.update(playerDt, input, time);
    // Siarkan serangan dan cast ke pemain lain.
    if (player.attackTimer > prevAttackT + 0.001) net.sendAct('attack', player.attackIdx);
    if (player.castT >= 0 && prevCastT < 0) net.sendAct('cast', 0, player.castKind);
    enemies.update(worldDt, time);
    world.update(worldDt, time, player.pos);
    fx.update(worldDt);

    if (!player.alive) {
      ui.setPrompt(null);
    } else {
      handleWorldInteractions(dt);
    }
  } else if (mode === 'start') {
    world.update(dt, time, player.pos);
    fx.update(dt);
  }

  prevAttackT = player.attackTimer;
  prevCastT = player.castT;
  const stepD = Math.hypot(player.pos.x - prevPX, player.pos.z - prevPZ) / dt;
  moveSpeed += (Math.min(stepD, 30) - moveSpeed) * Math.min(1, dt * 8);
  prevPX = player.pos.x;
  prevPZ = player.pos.z;

  updateCamera(dt);

  // Multiplayer: kirim posisi sendiri, gambar pemain lain.
  let anim: NetAnim = 'idle';
  if (player.mode === 'climb') anim = 'climb';
  else if (player.mode === 'glide') anim = 'glide';
  else if (player.mode === 'air') anim = 'air';
  else if (mode === 'play' && moveSpeed > 6.2) anim = 'run';
  else if (mode === 'play' && moveSpeed > 0.6) anim = 'walk';
  net.update(
    dt,
    mode === 'start'
      ? null
      : { x: player.pos.x, y: player.pos.y, z: player.pos.z, ry: player.facing, anim, el: player.element },
  );
  if (mode !== 'start') remotes.update(dt, time);

  // HUD.
  const behind = new THREE.Vector3(player.pos.x, player.pos.y + 2.0, player.pos.z).project(camera);
  const sx = (behind.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-behind.y * 0.5 + 0.5) * window.innerHeight;
  const showStamina = mode !== 'start' && (player.stamina < CONFIG.maxStamina - 0.5 || player.mode === 'glide' || player.mode === 'climb');
  ui.updateStamina(sx, sy, player.stamina / CONFIG.maxStamina, showStamina && behind.z < 1);

  ui.setJumpLabel(player.mode === 'air' || player.mode === 'glide');

  ui.update({
    hp: player.hp,
    maxHp: CONFIG.maxHp,
    shield: player.shield,
    energy: player.energy,
    element: player.element,
    skillCd: player.skillCd,
    skillCdMax: player.skillCdMax,
    switchCd: player.switchCd,
    stamina: player.stamina,
    maxStamina: CONFIG.maxStamina,
    rupie: player.rupie,
    dead: !player.alive && mode !== 'start',
  }, dt);

  const boss = enemies.boss;
  const bd = Math.hypot(boss.pos.x - player.pos.x, boss.pos.z - player.pos.z);
  if (mode === 'play' && boss.alive && bd < 42) {
    combatTimer = 7;
  }
  if (mode !== 'start') {
    const inCombat = combatTimer > 0 || (boss.alive && bd < 42);
    const mood: MusicMood = inCombat ? 'combat' : world.dayFactor > 0.35 ? 'day' : 'night';
    music.setMood(mood);
  }
  ui.updateBoss(mode !== 'start' && boss.alive && bd < 46, boss.hp / boss.maxHp, boss.enraged);

  ui.drawMinimap({
    px: player.pos.x,
    pz: player.pos.z,
    facing: player.facing,
    waypoints: world.waypoints,
    chests: world.chests,
    boss,
    npcs: world.npcs,
  });

  renderer.render(scene, camera);
}

// Pegangan debug untuk pengujian di konsol browser.
(window as unknown as { __pulau: unknown }).__pulau = {
  player,
  enemies,
  world,
  quests,
  fx,
  ui,
  music,
  camera,
  scene,
  net,
  remotes,
  debug: {
    setCamYaw: (v: number) => {
      camYaw = v;
    },
    getMode: () => mode,
  },
};

// Sinkronisasi awal penanda misi & mulai dari layar judul.
quests.hydrate(existingSave?.quests);
quests.onWaypointActive(existingSave?.activeWaypoints?.length ?? 0);
resetKnownLitTorches();
syncQuestsUI();
ui.showStart(!!existingSave);
requestAnimationFrame(frame);
