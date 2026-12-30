import * as THREE from 'three';
import { terrainHeight, PLACES, RUINS_Y } from './terrain';
import { CONFIG, ELEMENT_BY_ID, type ElementId } from './config';
import type { FX } from './fx';
import type { World } from './world';
import type { SFX } from './audio';
import { pbrTex } from './textures';

export type EnemyType = 'slime' | 'goblin' | 'wolf' | 'mage' | 'boss';
export type DamageSource = 'attack' | 'skill' | 'burst' | 'reaction' | 'burn';

export interface CombatHooks {
  number(pos: THREE.Vector3, text: string, css: string, big?: boolean): void;
  toast(text: string): void;
  damagePlayer(amount: number, fromX: number, fromZ: number): void;
  healPlayer(amount: number): void;
  addEnergy(amount: number): void;
  shake(amount: number): void;
  hitStop?: (sec: number) => void;
  onBossDefeated(): void;
  onEnemyKilled?: (type: EnemyType, name: string) => void;
  onBossPhase?: (title: string, subtitle: string, enraged: boolean) => void;
  addRupie(amount: number, pos?: THREE.Vector3): void;
  playerPos(): THREE.Vector3;
  onUltiStart?: (elemName: string, burstName: string, css: string) => void;
  onSkillStart?: (elemName: string, skillName: string, css: string, hex: number) => void;
  onDashFx?: () => void;
  onSkillFeedback?: (id: 'skillE' | 'skillQ', msg: string) => void;
  onCombatEvent?: () => void;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  name: string;
  group: THREE.Group;
  visual: THREE.Group;
  torso: THREE.Group | null;
  armR: THREE.Group | null;
  armL: THREE.Group | null;
  legL: THREE.Group | null;
  legR: THREE.Group | null;
  tail?: THREE.Group | null;
  legFL?: THREE.Group | null;
  legFR?: THREE.Group | null;
  legBL?: THREE.Group | null;
  legBR?: THREE.Group | null;
  staff?: THREE.Group | null;
  orb?: THREE.Mesh | null;
  elemColor?: number;
  emissiveMats?: THREE.MeshStandardMaterial[];
  pos: THREE.Vector3;
  home: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  enraged: boolean;
  radius: number;
  respawnT: number;
  statusEl: ElementId | null;
  statusT: number;
  freezeT: number;
  rootT: number;
  slowT: number;
  burnT: number;
  burnDps: number;
  state: string;
  timer: number;
  cd: number;
  vy: number;
  vx: number;
  vz: number;
  hitFlashT: number;
  staggerT: number;
  staggerMeter: number;
  aggro: boolean;
  phase: number;
  baseY: number;
  facing: number;
  landSquash: number;
  stepPhase: number;
  lastStepSign: number;
  bossAwakened?: boolean;
  bossSpikeDirX?: number;
  bossSpikeDirZ?: number;
  bossSpikeCount?: number;
  bossSpikeNextT?: number;
  bossSpikeOrigin?: THREE.Vector3;
  bossSpinHitCd?: number;
  bossSpinAuraT?: number;
  bossSpinSfxT?: number;
  bossEmberT?: number;
  bossMoveIdx?: number;
  wolfPounceX?: number;
  wolfPounceZ?: number;
  wolfHitDone?: boolean;
  mageStrafeDir?: number;
  mageStrafeT?: number;
  mageChargeFxT?: number;
}

export interface Zone {
  pos: THREE.Vector3;
  r: number;
  el: ElementId;
  dmg: number;
  interval: number;
  t: number;
  dur: number;
  tick: number;
  pull?: number;
  heal?: number;
  onTick?: () => void;
  source?: DamageSource;
  /** Musuh yang sudah kena di zona ini (opsional, dicatat per tick). */
  hitSet?: Set<number>;
}

interface Projectile {
  kind: 'rock' | 'mageOrb';
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  life: number;
  spin: THREE.Vector3;
  color: number;
  homing?: number;
  trailT?: number;
}

const SLIME_SPAWNS: [number, number][] = [
  [-90, 5],
  [-70, -30],
  [0, 40],
  [70, 30],
  [-20, 70],
  [100, 10],
  [-120, -50],
  [20, -10],
  [55, 85],
  [-45, 100],
  [-8, -72],
  [-58, 52],
  [126, -15],
  [-108, 92],
];

const SLIME_COLORS = [0x3fb6f5, 0x86d14a, 0xff6a3d, 0xb07cff, 0x5fe0c0, 0xf2c14e, 0xa8ecff];

const GOBLIN_SPAWNS: [number, number][] = [
  [-70, 75],
  [85, 60],
  [-25, -25],
  [110, -85],
  [-100, 20],
  [75, 95],
  [-68, -62],
  [32, -88],
  [-128, -28],
];

const WOLF_SPAWNS: [number, number][] = [
  [-52, 12],
  [44, 48],
  [-98, -66],
  [112, 36],
];

const MAGE_SPAWNS: [number, number][] = [
  [-56, 42],
  [16, -64],
  [-14, 92],
];

const MAGE_COLORS = [0xb07cff, 0x5ce1ff, 0xff8a4a];

// Reaksi: kunci = dua elemen diurutkan alfabetis.
const REACTIONS: Record<string, { name: string; bonus: number }> = {
  'cryo+hydro': { name: 'Beku', bonus: 80 },
  'dendro+pyro': { name: 'Bakar', bonus: 60 },
  'electro+hydro': { name: 'Sengatan', bonus: 80 },
  'anemo+pyro': { name: 'Kobar', bonus: 70 },
  'cryo+pyro': { name: 'Leleh', bonus: 150 },
};

function reactionKey(a: ElementId, b: ElementId): string {
  return [a, b].sort().join('+');
}

function pbr(
  color: number,
  roughness = 0.78,
  metalness = 0.04,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function pbrT(
  color: number,
  name: 'terrain' | 'stone' | 'bark' | 'roof' | 'plaster',
  rx = 1,
  ry = 1,
  roughness = 0.86,
  metalness = 0.04,
  normalScale = 0.85,
): THREE.MeshStandardMaterial {
  const t = pbrTex(name, rx, ry);
  return new THREE.MeshStandardMaterial({
    color,
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.roughnessMap,
    roughness,
    metalness,
    normalScale: new THREE.Vector2(normalScale, normalScale),
  });
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, t);
}

/** Balok meruncing: lebar/tebal atas dan bawah berbeda. */
function taperBox(wTop: number, wBot: number, h: number, dTop: number, dBot: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = new THREE.BoxGeometry(1, h, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wTop : wBot));
    p.setZ(i, p.getZ(i) * (top ? dTop : dBot));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function cyl(rt: number, rb: number, h: number, sides: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, sides), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function ico(r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export class EnemyManager {
  list: Enemy[] = [];
  boss!: Enemy;
  zones: Zone[] = [];
  private projectiles: Projectile[] = [];
  private nextId = 1;
  private time = 0;

  constructor(
    private scene: THREE.Scene,
    private world: World,
    private fx: FX,
    private audio: SFX,
    private hooks: CombatHooks,
  ) {
    this.spawnAll();
  }

  // ---------- Pembuatan musuh ----------

  private makeSlime(color: number): { group: THREE.Group; visual: THREE.Group } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);
    const bodyMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.14,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.02,
    });
    const dark = pbr(0x1f222e, 0.25, 0.1);
    const leafMat = pbr(0x4c8f56, 0.65, 0.02);

    // Inti lembut di dalam jeli.
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), coreMat);
    core.scale.set(1, 0.82, 1);
    core.position.y = 0.44;
    core.renderOrder = 1;
    visual.add(core);

    // Lapisan jeli luar halus & glossy (icosahedron detail 2).
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 2), bodyMat);
    body.scale.set(1, 0.78, 1);
    body.position.y = 0.46;
    body.castShadow = true;
    body.renderOrder = 2;
    visual.add(body);

    // Tetesan lendir di kedua sisi.
    for (const sx of [-1, 1]) {
      const drip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 2), bodyMat);
      drip.scale.set(0.9, 0.75, 0.9);
      drip.position.set(sx * 0.46, 0.2, 0.05);
      drip.castShadow = true;
      drip.renderOrder = 2;
      visual.add(drip);
    }

    // Kilau lembut di atas kepala.
    const shine = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    shine.scale.set(1.3, 0.45, 1);
    shine.position.set(-0.2, 0.88, 0.18);
    shine.rotation.y = 0.5;
    shine.renderOrder = 3;
    visual.add(shine);

    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), dark);
      eye.scale.set(0.85, 1.15, 0.5);
      eye.position.set(sx * 0.2, 0.55, 0.5);
      eye.renderOrder = 3;
      visual.add(eye);
    }
    // Mulut kecil.
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.03), dark);
    mouth.position.set(0, 0.38, 0.53);
    mouth.renderOrder = 3;
    visual.add(mouth);

    // Dua daun di kepala.
    for (const [sx, rot] of [
      [0.1, -0.5],
      [-0.08, 0.55],
    ] as [number, number][]) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 8), leafMat);
      leaf.position.set(sx, 1.0, -0.05);
      leaf.rotation.z = rot;
      leaf.castShadow = true;
      visual.add(leaf);
    }
    return { group, visual };
  }

  private makeGoblin(): {
    group: THREE.Group;
    visual: THREE.Group;
    torso: THREE.Group;
    armR: THREE.Group;
    armL: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
  } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);

    const skin = pbr(0x86a055, 0.72, 0.02);
    const skinShade = pbr(0x6f8a45, 0.74, 0.02);
    const cloth = pbr(0x8a6a4a, 0.88, 0.02);
    const dark = pbr(0x4a3d30, 0.86, 0.02);
    const leather = pbrT(0x6e5339, 'bark', 1, 1, 0.84, 0.04, 0.85);
    const clubStone = pbrT(0x8a8278, 'stone', 1, 1, 0.88, 0.05, 1.0);
    const maskMat = pbr(0xf0e6cf, 0.55, 0.04);
    const eyeMat = pbr(0x222226, 0.22, 0.1);

    // Kaki terartikulasi (pinggul di y = 0.62).
    const makeLeg = (sx: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.17, 0.62, 0);
      leg.add(cyl(0.1, 0.085, 0.54, 10, dark, 0, -0.27, 0));
      leg.add(taperBox(0.2, 0.22, 0.14, 0.24, 0.32, leather, 0, -0.55, 0.04));
      return leg;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    visual.add(legL, legR);

    // Torso terartikulasi (pinggang di y = 0.62) memuat dada, kepala, dan kedua lengan.
    const torso = new THREE.Group();
    torso.position.set(0, 0.62, 0);
    visual.add(torso);

    torso.add(taperBox(0.68, 0.5, 0.72, 0.46, 0.4, cloth, 0, 0.34, 0));
    torso.add(taperBox(0.56, 0.54, 0.09, 0.43, 0.42, leather, 0, 0.04, 0));

    // Kepala meruncing ke dagu.
    torso.add(taperBox(0.48, 0.4, 0.42, 0.44, 0.4, skin, 0, 0.92, 0));
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.06), maskMat);
    mask.position.set(0, 0.94, 0.21);
    mask.castShadow = true;
    torso.add(mask);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), skinShade);
    nose.position.set(0, 0.85, 0.25);
    nose.rotation.x = Math.PI / 2;
    torso.add(nose);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
      eye.position.set(sx * 0.13, 0.96, 0.235);
      torso.add(eye);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 8), skin);
      ear.position.set(sx * 0.34, 1.0, -0.02);
      ear.rotation.z = -sx * 1.25;
      ear.rotation.y = sx * 0.4;
      ear.castShadow = true;
      torso.add(ear);
    }

    // Lengan kiri terartikulasi.
    const armL = new THREE.Group();
    armL.position.set(-0.44, 0.66, 0);
    armL.add(cyl(0.09, 0.08, 0.6, 10, skin, 0, -0.3, 0));
    armL.add(ico(0.09, skin, 0, -0.62, 0));
    torso.add(armL);

    // Lengan kanan pemegang pentungan kayu + kepala batu PBR.
    const armR = new THREE.Group();
    armR.position.set(0.44, 0.66, 0);
    armR.add(cyl(0.095, 0.08, 0.6, 10, skin, 0, -0.3, 0));
    armR.add(ico(0.09, skin, 0, -0.62, 0));
    armR.add(taperBox(0.13, 0.2, 0.95, 0.13, 0.2, leather, 0, -1.03, 0));
    const clubHead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), clubStone);
    clubHead.position.y = -1.53;
    clubHead.castShadow = true;
    armR.add(clubHead);
    armR.rotation.x = -0.25;
    torso.add(armR);

    return { group, visual, torso, armR, armL, legL, legR };
  }

  private makeGolem(): {
    group: THREE.Group;
    visual: THREE.Group;
    torso: THREE.Group;
    armR: THREE.Group;
    armL: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
    emissiveMats: THREE.MeshStandardMaterial[];
  } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);

    const stone = pbrT(0x969086, 'stone', 1, 1, 0.88, 0.06, 1.0);
    const stoneDark = pbrT(0x706c64, 'stone', 1, 1, 0.92, 0.06, 1.05);
    const stoneLight = pbrT(0xb2aca1, 'stone', 1, 1, 0.84, 0.06, 0.9);
    const mossMat = pbr(0x568f4c, 0.92, 0.02);
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xffd07a,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.8,
      roughness: 0.25,
      metalness: 0.1,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xffb854,
      emissive: 0xe06010,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.18,
    });

    // Kaki terartikulasi (pinggul di y = 2.0).
    const makeLeg = (sx: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.9, 2.0, 0);
      const thigh = taperBox(1.4, 1.15, 2.0, 1.45, 1.25, stoneDark, 0, -1.0, 0);
      thigh.receiveShadow = true;
      leg.add(thigh);
      const foot = taperBox(1.5, 1.7, 0.72, 2.1, 2.25, stone, 0, -1.64, 0.2);
      foot.receiveShadow = true;
      leg.add(foot);
      return leg;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    visual.add(legL, legR);

    // Torso terartikulasi (pinggang di y = 2.0).
    const torso = new THREE.Group();
    torso.position.set(0, 2.0, 0);
    visual.add(torso);

    // Badan: bahu lebar, pinggang sempit.
    const chest = taperBox(3.4, 2.5, 2.6, 2.3, 1.9, stone, 0, 1.3, 0);
    chest.receiveShadow = true;
    torso.add(chest);
    // Pelat dada + kristal dada berpendar.
    torso.add(taperBox(2.3, 1.6, 1.4, 0.5, 0.4, stoneLight, 0, 1.55, 0.95));
    const chestCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), crystalMat);
    chestCrystal.position.set(0, 1.58, 1.2);
    chestCrystal.scale.set(0.85, 1.35, 0.65);
    chestCrystal.castShadow = true;
    torso.add(chestCrystal);
    // Lumut di bahu kiri & punggung.
    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), mossMat);
    moss.scale.set(1.5, 0.32, 1.2);
    moss.position.set(-0.85, 2.62, -0.15);
    moss.castShadow = true;
    torso.add(moss);
    const moss2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), mossMat);
    moss2.scale.set(1.3, 0.28, 1.1);
    moss2.position.set(0.95, 2.58, -0.35);
    torso.add(moss2);

    // Kepala meruncing dengan alis batu.
    torso.add(taperBox(1.5, 1.2, 1.15, 1.35, 1.1, stoneLight, 0, 3.25, 0.05));
    torso.add(taperBox(1.55, 1.35, 0.3, 0.4, 0.3, stoneDark, 0, 3.66, 0.6));
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.1), eyeMat);
    eye.position.set(0, 3.36, 0.64);
    torso.add(eye);
    // Celah mulut.
    torso.add(taperBox(0.6, 0.44, 0.08, 0.1, 0.08, stoneDark, 0, 2.95, 0.6));

    // Bahu dan lengan terartikulasi di dalam torso.
    const arms: THREE.Group[] = [];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 2.3, 2.1, 0);
      const shoulder = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 1), stoneDark);
      shoulder.scale.set(1.05, 0.85, 1.0);
      shoulder.position.y = 0.15;
      shoulder.castShadow = true;
      arm.add(shoulder);
      arm.add(taperBox(1.7, 1.35, 1.2, 1.7, 1.4, stoneDark, 0, -0.25, 0));
      arm.add(taperBox(1.15, 1.0, 1.6, 1.15, 1.0, stone, 0, -1.45, 0));
      arm.add(taperBox(1.55, 1.4, 1.45, 1.55, 1.4, stoneLight, 0, -2.95, 0));
      arm.rotation.x = -0.1;
      torso.add(arm);
      arms.push(arm);
    }

    // Kristal berdenyut di punggung.
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), crystalMat);
    crystal.position.set(0, 2.9, -1.25);
    crystal.scale.set(1, 1.7, 1);
    crystal.castShadow = true;
    torso.add(crystal);

    return { group, visual, torso, armR: arms[1], armL: arms[0], legL, legR, emissiveMats: [eyeMat, crystalMat] };
  }

  private makeWolf(): {
    group: THREE.Group;
    visual: THREE.Group;
    torso: THREE.Group;
    tail: THREE.Group;
    legFL: THREE.Group;
    legFR: THREE.Group;
    legBL: THREE.Group;
    legBR: THREE.Group;
    emissiveMats: THREE.MeshStandardMaterial[];
  } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);

    const fur = pbr(0x252836, 0.82, 0.08);
    const furDark = pbr(0x161822, 0.88, 0.06);
    const belly = pbr(0x474c60, 0.78, 0.05);
    const noseMat = pbr(0x101118, 0.35, 0.15);
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xe68aff,
      emissive: 0xc84bff,
      emissiveIntensity: 1.9,
      roughness: 0.2,
      metalness: 0.1,
    });
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0xa66bff,
      emissive: 0x7c3aed,
      emissiveIntensity: 1.15,
      roughness: 0.3,
      metalness: 0.15,
    });

    // 4 kaki terartikulasi (bahu & pinggul di y = 0.62).
    const makeQuadLeg = (x: number, z: number, front: boolean): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.62, z);
      leg.add(taperBox(front ? 0.18 : 0.22, 0.13, 0.34, front ? 0.2 : 0.26, 0.14, fur, 0, -0.17, 0));
      leg.add(cyl(0.068, 0.058, 0.3, 8, furDark, 0, -0.44, 0.02));
      leg.add(taperBox(0.13, 0.15, 0.09, 0.17, 0.22, furDark, 0, -0.58, 0.06));
      return leg;
    };
    const legFL = makeQuadLeg(-0.24, 0.44, true);
    const legFR = makeQuadLeg(0.24, 0.44, true);
    const legBL = makeQuadLeg(-0.22, -0.44, false);
    const legBR = makeQuadLeg(0.22, -0.44, false);
    visual.add(legFL, legFR, legBL, legBR);

    // Tubuh serigala memanjang (pivot di y = 0.68).
    const torso = new THREE.Group();
    torso.position.set(0, 0.68, 0);
    visual.add(torso);

    // Dada depan berotot & pinggang ramping.
    torso.add(taperBox(0.56, 0.46, 0.46, 0.72, 0.64, fur, 0, 0.06, 0.22));
    torso.add(taperBox(0.46, 0.38, 0.38, 0.66, 0.56, fur, 0, 0.04, -0.32));
    torso.add(taperBox(0.36, 0.32, 0.14, 0.96, 0.88, belly, 0, -0.14, -0.02));

    // Surai bayangan di leher & punggung.
    torso.add(taperBox(0.62, 0.52, 0.38, 0.44, 0.36, furDark, 0, 0.16, 0.42));
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 5), i === 1 ? runeMat : furDark);
      spike.position.set(0, 0.32 - i * 0.03, 0.3 - i * 0.28);
      spike.rotation.x = -0.45;
      spike.castShadow = true;
      torso.add(spike);
    }

    // Kepala & moncong serigala.
    const head = new THREE.Group();
    head.position.set(0, 0.24, 0.62);
    torso.add(head);
    head.add(taperBox(0.36, 0.32, 0.3, 0.38, 0.34, fur, 0, 0.02, 0.06));
    // Moncong memanjang.
    head.add(taperBox(0.2, 0.16, 0.17, 0.36, 0.3, furDark, 0, -0.04, 0.32));
    head.add(taperBox(0.14, 0.12, 0.07, 0.28, 0.24, belly, 0, -0.13, 0.28));
    // Hidung.
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), noseMat);
    nose.position.set(0, 0.01, 0.5);
    head.add(nose);
    // Mata menyala & telinga runcing.
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), eyeMat);
      eye.scale.set(1.15, 0.72, 0.7);
      eye.position.set(sx * 0.125, 0.06, 0.23);
      head.add(eye);

      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 6), furDark);
      ear.position.set(sx * 0.14, 0.25, -0.01);
      ear.rotation.z = -sx * 0.18;
      ear.rotation.x = 0.12;
      ear.castShadow = true;
      head.add(ear);
    }

    // Ekor terartikulasi berbulu lebat.
    const tail = new THREE.Group();
    tail.position.set(0, 0.12, -0.64);
    const tailBase = taperBox(0.14, 0.18, 0.44, 0.14, 0.18, furDark, 0, 0, -0.2);
    tailBase.rotation.x = Math.PI / 2 - 0.32;
    tail.add(tailBase);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 6), runeMat);
    tailTip.position.set(0, 0.12, -0.52);
    tailTip.rotation.x = -Math.PI / 2 - 0.25;
    tailTip.castShadow = true;
    tail.add(tailTip);
    torso.add(tail);

    return { group, visual, torso, tail, legFL, legFR, legBL, legBR, emissiveMats: [eyeMat, runeMat] };
  }

  private makeMage(accentColor: number): {
    group: THREE.Group;
    visual: THREE.Group;
    torso: THREE.Group;
    armL: THREE.Group;
    armR: THREE.Group;
    staff: THREE.Group;
    orb: THREE.Mesh;
    emissiveMats: THREE.MeshStandardMaterial[];
  } {
    const group = new THREE.Group();
    const visual = new THREE.Group();
    group.add(visual);

    const robe = pbr(0x23203d, 0.84, 0.08);
    const robeDark = pbr(0x161428, 0.88, 0.06);
    const trim = pbr(0xc8a45c, 0.42, 0.55);
    const faceShadow = pbr(0x0d0b18, 0.9, 0.05);
    const wood = pbrT(0x5b4230, 'bark', 1, 1, 0.84, 0.05, 0.8);
    const eyeMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      metalness: 0.1,
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: accentColor,
      emissiveIntensity: 1.7,
      roughness: 0.14,
      metalness: 0.2,
    });

    // Tubuh melayang (pivot di y = 0.7).
    const torso = new THREE.Group();
    torso.position.set(0, 0.7, 0);
    visual.add(torso);

    // Jubah meruncing bawah melayang + trim emas.
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.05, 10, 1, true), robe);
    skirt.position.y = -0.1;
    skirt.castShadow = true;
    torso.add(skirt);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 20).rotateX(Math.PI / 2), trim);
    hem.position.y = -0.61;
    torso.add(hem);

    // Dada & mantel bahu.
    torso.add(taperBox(0.52, 0.44, 0.58, 0.4, 0.36, robeDark, 0, 0.42, 0));
    torso.add(taperBox(0.66, 0.54, 0.2, 0.48, 0.4, trim, 0, 0.66, 0));

    // Kepala dalam bayangan tudung + 2 mata bercahaya.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), faceShadow);
    head.position.set(0, 0.94, 0);
    torso.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
      eye.scale.set(1.2, 0.75, 0.7);
      eye.position.set(sx * 0.09, 0.95, 0.21);
      torso.add(eye);
    }

    // Topi penyihir runcing berpinggiran lebar + pita rune bercahaya.
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.6, 0.06, 14), robeDark);
    brim.position.set(0, 1.12, 0);
    brim.rotation.x = -0.1;
    brim.castShadow = true;
    torso.add(brim);

    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.09, 12), eyeMat);
    hatBand.position.set(0, 1.18, 0);
    torso.add(hatBand);

    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.72, 10), robe);
    hatCone.position.set(0, 1.54, -0.06);
    hatCone.rotation.x = -0.22;
    hatCone.castShadow = true;
    torso.add(hatCone);

    // Lengan jubah terartikulasi.
    const makeSleeve = (sx: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.36, 0.62, 0);
      arm.add(taperBox(0.14, 0.22, 0.52, 0.14, 0.22, robe, 0, -0.24, 0));
      arm.add(ico(0.075, faceShadow, 0, -0.52, 0));
      return arm;
    };
    const armL = makeSleeve(-1);
    const armR = makeSleeve(1);
    torso.add(armL, armR);

    // Tongkat kristal mengorbit di sisi kanan.
    const staff = new THREE.Group();
    staff.position.set(0.68, 0.52, 0.18);
    staff.add(cyl(0.04, 0.032, 1.55, 8, wood, 0, 0, 0));
    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 6, 16), trim);
    cradle.position.y = 0.88;
    staff.add(cradle);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), orbMat);
    orb.position.y = 0.92;
    staff.add(orb);
    torso.add(staff);

    return { group, visual, torso, armL, armR, staff, orb, emissiveMats: [eyeMat, orbMat] };
  }

  private setBossEnragedVisual(e: Enemy, enraged: boolean): void {
    e.enraged = enraged;
    if (!e.emissiveMats || e.emissiveMats.length < 2) return;
    if (enraged) {
      e.emissiveMats[0].color.setHex(0xff8068);
      e.emissiveMats[0].emissive.setHex(0xff3b2f);
      e.emissiveMats[1].color.setHex(0xff6b4a);
      e.emissiveMats[1].emissive.setHex(0xff3b2f);
    } else {
      e.emissiveMats[0].color.setHex(0xffd07a);
      e.emissiveMats[0].emissive.setHex(0xff8c1a);
      e.emissiveMats[1].color.setHex(0xffb854);
      e.emissiveMats[1].emissive.setHex(0xe06010);
    }
  }

  private enemyConfig(type: EnemyType): { hp: number; respawn: number } {
    return CONFIG.enemies[type];
  }

  private addEnemy(
    type: EnemyType,
    name: string,
    x: number,
    z: number,
    make: () => {
      group: THREE.Group;
      visual: THREE.Group;
      torso?: THREE.Group | null;
      armR?: THREE.Group | null;
      armL?: THREE.Group | null;
      legL?: THREE.Group | null;
      legR?: THREE.Group | null;
      tail?: THREE.Group | null;
      legFL?: THREE.Group | null;
      legFR?: THREE.Group | null;
      legBL?: THREE.Group | null;
      legBR?: THREE.Group | null;
      staff?: THREE.Group | null;
      orb?: THREE.Mesh | null;
      emissiveMats?: THREE.MeshStandardMaterial[];
    },
    elemColor?: number,
  ): Enemy {
    const { group, visual, torso, armR, armL, legL, legR, tail, legFL, legFR, legBL, legBR, staff, orb, emissiveMats } = make();
    const y = terrainHeight(x, z);
    group.position.set(x, y, z);
    this.scene.add(group);
    const cfg = this.enemyConfig(type);
    const radius = type === 'slime' ? 0.65 : type === 'goblin' ? 0.55 : type === 'wolf' ? 0.72 : type === 'mage' ? 0.6 : 2.3;
    const e: Enemy = {
      id: this.nextId++,
      type,
      name,
      group,
      visual,
      torso: torso ?? null,
      armR: armR ?? null,
      armL: armL ?? null,
      legL: legL ?? null,
      legR: legR ?? null,
      tail: tail ?? null,
      legFL: legFL ?? null,
      legFR: legFR ?? null,
      legBL: legBL ?? null,
      legBR: legBR ?? null,
      staff: staff ?? null,
      orb: orb ?? null,
      elemColor,
      emissiveMats,
      pos: new THREE.Vector3(x, y, z),
      home: new THREE.Vector3(x, y, z),
      hp: cfg.hp,
      maxHp: cfg.hp,
      alive: true,
      enraged: false,
      radius,
      respawnT: 0,
      statusEl: null,
      statusT: 0,
      freezeT: 0,
      rootT: 0,
      slowT: 0,
      burnT: 0,
      burnDps: 0,
      state: 'idle',
      timer: Math.random() * 1.2,
      cd: 0,
      vy: 0,
      vx: 0,
      vz: 0,
      hitFlashT: 0,
      staggerT: 0,
      staggerMeter: 0,
      aggro: false,
      phase: Math.random() * 6.28,
      baseY: y,
      facing: 0,
      landSquash: 0,
      stepPhase: 0,
      lastStepSign: 0,
      bossAwakened: false,
      bossMoveIdx: 0,
      mageStrafeDir: Math.random() < 0.5 ? 1 : -1,
      mageStrafeT: 2.5 + Math.random() * 2,
    };
    this.list.push(e);
    return e;
  }

  private spawnAll(): void {
    for (let i = 0; i < SLIME_SPAWNS.length; i++) {
      const [x, z] = SLIME_SPAWNS[i];
      const color = SLIME_COLORS[i % SLIME_COLORS.length];
      this.addEnemy('slime', 'Slime', x, z, () => this.makeSlime(color), color);
    }
    for (const [x, z] of GOBLIN_SPAWNS) {
      this.addEnemy('goblin', 'Goblin', x, z, () => this.makeGoblin());
    }
    for (const [x, z] of WOLF_SPAWNS) {
      this.addEnemy('wolf', 'Serigala Bayangan', x, z, () => this.makeWolf());
    }
    for (let i = 0; i < MAGE_SPAWNS.length; i++) {
      const [x, z] = MAGE_SPAWNS[i];
      const color = MAGE_COLORS[i % MAGE_COLORS.length];
      this.addEnemy('mage', 'Penyihir Roh', x, z, () => this.makeMage(color), color);
    }
    this.boss = this.addEnemy('boss', 'Golem Batu', PLACES.ruins.x, PLACES.ruins.z, () => this.makeGolem());
  }

  /** Dipakai saat memuat simpanan: bos yang sudah kalah punya sisa waktu. */
  setBossRespawn(seconds: number): void {
    const b = this.boss;
    this.setBossEnragedVisual(b, false);
    b.bossAwakened = false;
    if (seconds <= 0) {
      b.alive = true;
      b.hp = b.maxHp;
      b.group.visible = true;
      b.respawnT = 0;
      return;
    }
    b.alive = false;
    b.hp = 0;
    b.group.visible = false;
    b.respawnT = seconds;
  }

  // ---------- Query ----------

  aliveEnemies(): Enemy[] {
    return this.list.filter((e) => e.alive);
  }

  inRadius(pos: THREE.Vector3, r: number, includeBoss = true): Enemy[] {
    const out: Enemy[] = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      if (!includeBoss && e.type === 'boss') continue;
      if (Math.abs(e.pos.y - pos.y) > 7) continue;
      if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) <= r + e.radius * 0.4) out.push(e);
    }
    return out;
  }

  /** Musuh terdekat di dalam kerucut arah (untuk kunci target lunak). */
  nearestInFront(pos: THREE.Vector3, dirX: number, dirZ: number, range: number, minDot = -0.15): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.list) {
      if (!e.alive) continue;
      if (Math.abs(e.pos.y - pos.y) > 5) continue;
      const dx = e.pos.x - pos.x;
      const dz = e.pos.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.radius) continue;
      const dot = d > 0.01 ? (dx * dirX + dz * dirZ) / d : 1;
      if (dot < minDot) continue;
      const score = d - dot * 2;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  // ---------- Damage ----------

  damage(e: Enemy, amount: number, element: ElementId | null, opts: { source?: DamageSource; from?: THREE.Vector3; knockback?: number; noReaction?: boolean } = {}): void {
    if (!e.alive) return;
    this.hooks.onCombatEvent?.();
    const source = opts.source ?? 'skill';
    let dmg = amount;
    let reactionName: string | null = null;
    let reactionBonus = 0;

    if (element && !opts.noReaction) {
      if (e.statusEl && e.statusEl !== element && e.statusT > 0) {
        const rx = REACTIONS[reactionKey(e.statusEl, element)];
        if (rx) {
          reactionName = rx.name;
          reactionBonus = rx.bonus;
          this.applyReactionEffect(e, rx.name, element);
          e.statusEl = null;
          e.statusT = 0;
        } else {
          e.statusEl = element;
          e.statusT = CONFIG.enemyStatusDur;
        }
      } else if (!e.statusEl || e.statusT <= 0 || e.statusEl === element) {
        e.statusEl = element;
        e.statusT = CONFIG.enemyStatusDur;
      }
    }

    if (e.staggerT > 0) dmg *= 1.5;
    e.hp -= dmg;
    e.hitFlashT = 0.14;
    e.aggro = true;
    if (e.type === 'goblin') e.state = e.state === 'windup' ? e.state : 'chase';
    else if (e.type === 'wolf' && e.state === 'idle') e.state = 'chase';
    else if (e.type === 'mage' && e.state === 'idle') e.state = 'kite';

    const css = element ? ELEMENT_BY_ID[element].css : '#ffffff';
    const top = new THREE.Vector3(e.pos.x, e.pos.y + (e.type === 'boss' ? 6.4 : 1.9), e.pos.z);
    this.hooks.number(top, String(Math.round(dmg)), css, source === 'burst');

    if (source === 'attack' || source === 'skill') this.hooks.addEnergy(source === 'attack' ? 0 : 3);

    if (reactionName) {
      const rgbonus = e.staggerT > 0 ? reactionBonus * 1.5 : reactionBonus;
      e.hp -= rgbonus;
      this.hooks.number(top.clone().add(new THREE.Vector3(0, 0.6, 0)), `${reactionName} ${Math.round(rgbonus)}`, '#ffe08a', true);
      this.audio.play('reaction');
      this.hooks.hitStop?.(0.05);
    }

    if (opts.knockback && e.type !== 'boss' && !e.freezeT && !e.rootT) {
      const from = opts.from ?? this.hooks.playerPos();
      const dx = e.pos.x - from.x;
      const dz = e.pos.z - from.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = e.pos.x + (dx / d) * opts.knockback;
      const nz = e.pos.z + (dz / d) * opts.knockback;
      if (terrainHeight(nx, nz) > 0.2) {
        e.pos.x = nx;
        e.pos.z = nz;
        e.group.position.x = nx;
        e.group.position.z = nz;
      }
    }

    // Bos terhuyung setelah cukup banyak kerusakan (tidak memutus auman fase).
    if (e.type === 'boss' && e.staggerT <= 0 && e.state !== 'introRoar' && e.state !== 'enrageRoar') {
      e.staggerMeter += dmg;
      if (e.staggerMeter >= CONFIG.enemies.boss.staggerAt) {
        e.staggerMeter = 0;
        e.staggerT = CONFIG.enemies.boss.staggerDur;
        if (e.torso) {
          let ry = e.torso.rotation.y % (Math.PI * 2);
          if (ry > Math.PI) ry -= Math.PI * 2;
          if (ry < -Math.PI) ry += Math.PI * 2;
          e.torso.rotation.y = ry;
        }
        e.state = 'stagger';
        this.hooks.toast('Golem terhuyung! Serang sekarang!');
        this.audio.play('boss');
      }
    }

    if (e.hp <= 0) this.kill(e);
  }

  private applyReactionEffect(e: Enemy, name: string, el: ElementId): void {
    const p = new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z);
    switch (name) {
      case 'Beku':
        e.freezeT = Math.max(e.freezeT, e.type === 'boss' ? 1.2 : 2.5);
        this.fx.burst(p, 0xbfefff, 16, 5, 0.6, 0.3);
        this.fx.ring(e.pos, 0xa8ecff, 2.6, 0.5);
        break;
      case 'Bakar':
        e.burnT = Math.max(e.burnT, 5);
        e.burnDps = Math.max(e.burnDps, 30);
        this.fx.burst(p, 0xff7a3c, 16, 5, 0.6, 0.32);
        break;
      case 'Sengatan': {
        const others = this.inRadius(e.pos, 6, false).filter((o) => o.id !== e.id).slice(0, 2);
        for (const o of others) {
          this.fx.bolt(new THREE.Vector3(e.pos.x, e.pos.y + 1.2, e.pos.z), new THREE.Vector3(o.pos.x, o.pos.y + 1.0, o.pos.z), 0x9f7bff);
          this.damage(o, 90 + 10, 'electro', { source: 'reaction', noReaction: true });
        }
        this.fx.burst(p, 0x9f7bff, 14, 5, 0.5, 0.28);
        break;
      }
      case 'Kobar': {
        this.fx.burst(p, 0xffa04a, 22, 8, 0.7, 0.36);
        this.fx.ring(e.pos, 0xff8a4a, 4.2, 0.45);
        for (const o of this.inRadius(e.pos, 4.2)) {
          if (o.id === e.id) continue;
          this.damage(o, 100, null, { source: 'reaction' });
        }
        break;
      }
      case 'Leleh':
        this.fx.burst(p, 0xffd28a, 20, 7, 0.6, 0.34);
        this.fx.flash(p, 0xffe0b0, 2.4, 0.35);
        break;
    }
    void el;
  }

  private kill(e: Enemy): void {
    const wasEnraged = e.enraged;
    e.alive = false;
    e.hp = 0;
    e.statusEl = null;
    e.statusT = 0;
    e.freezeT = 0;
    e.rootT = 0;
    e.slowT = 0;
    e.burnT = 0;
    e.staggerT = 0;
    e.staggerMeter = 0;
    e.aggro = false;
    e.group.visible = false;
    const cfg = this.enemyConfig(e.type);
    e.respawnT = cfg.respawn;
    const p = new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z);
    // Rupie dari mengalahkan monster.
    const reward =
      e.type === 'slime' ? 6 : e.type === 'goblin' ? 14 : e.type === 'wolf' ? 22 : e.type === 'mage' ? 28 : 180;
    this.hooks.addRupie(reward, new THREE.Vector3(e.pos.x, e.pos.y + (e.type === 'boss' ? 6.6 : 2.3), e.pos.z));
    this.hooks.onEnemyKilled?.(e.type, e.name);
    if (e.type === 'boss') {
      const deathCol = wasEnraged ? 0xff4530 : 0xffc46b;
      this.fx.bossRoarWave(new THREE.Vector3(e.pos.x, e.pos.y + 2.2, e.pos.z), deathCol);
      this.fx.ring(e.pos, 0xffd27a, 13.5, 1.05, 0.3, 0.08);
      this.fx.ring(e.pos, 0xff6a3d, 9.5, 0.8, 0.24, 0.12);
      this.fx.flash(new THREE.Vector3(e.pos.x, e.pos.y + 2.6, e.pos.z), 0xffe0a0, 5.5, 0.55);
      this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 2.2, e.pos.z), deathCol, 52, 13, 1.25, 0.52, 8, 0.55);
      this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.6, e.pos.z), 0xb8aa96, 36, 10, 1.15, 0.48, 14, 0.65);
      this.hooks.hitStop?.(0.12);
      this.hooks.toast('Golem Batu kalah! Ia akan muncul lagi dalam 5 menit.');
      this.audio.play('roar');
      this.audio.play('burst');
      this.hooks.shake(1.1);
      this.setBossEnragedVisual(e, false);
      e.bossAwakened = false;
      this.hooks.onBossDefeated();
    } else {
      const burstCol =
        e.type === 'slime'
          ? (e.elemColor ?? 0x8fd8f5)
          : e.type === 'goblin'
            ? 0xc9e08a
            : e.type === 'wolf'
              ? 0xa855f7
              : (e.elemColor ?? 0xb07cff);
      this.fx.burst(p, burstCol, 20, 6.2, 0.6, 0.32);
      if (e.type === 'wolf' || e.type === 'mage') {
        this.fx.ring(e.pos, burstCol, 2.4, 0.4);
      }
      this.audio.play('kill');
    }
  }

  private revive(e: Enemy): void {
    e.alive = true;
    e.hp = e.maxHp;
    e.pos.copy(e.home);
    e.group.position.copy(e.home);
    e.group.visible = true;
    e.state = 'idle';
    e.timer = 0.8 + Math.random();
    e.cd = 0.6;
    e.vy = 0;
    e.vx = 0;
    e.vz = 0;
    e.aggro = false;
    e.freezeT = 0;
    e.rootT = 0;
    e.slowT = 0;
    e.burnT = 0;
    e.staggerT = 0;
    e.staggerMeter = 0;
    e.landSquash = 0;
    e.stepPhase = 0;
    e.lastStepSign = 0;
    e.wolfHitDone = false;
    e.visual.rotation.set(0, 0, 0);
    e.visual.position.set(0, 0, 0);
    e.visual.scale.set(1, 1, 1);
    e.torso?.rotation.set(0, 0, 0);
    e.legL?.rotation.set(0, 0, 0);
    e.legR?.rotation.set(0, 0, 0);
    e.armL?.rotation.set(0, 0, 0);
    e.armR?.rotation.set(0, 0, 0);
    e.legFL?.rotation.set(0, 0, 0);
    e.legFR?.rotation.set(0, 0, 0);
    e.legBL?.rotation.set(0, 0, 0);
    e.legBR?.rotation.set(0, 0, 0);
    e.tail?.rotation.set(0, 0, 0);
    if (e.type === 'boss') {
      this.setBossEnragedVisual(e, false);
      e.bossAwakened = false;
      e.bossMoveIdx = 0;
      this.hooks.toast('Golem Batu muncul lagi di reruntuhan!');
    }
  }

  addZone(z: Omit<Zone, 't' | 'tick'> & { t?: number; tick?: number }): void {
    this.zones.push({ ...z, t: z.t ?? 0, tick: z.tick ?? 0 });
  }

  // ---------- Update ----------

  update(dt: number, time: number): void {
    this.time = time;
    const playerPos = this.hooks.playerPos();

    // Zona efek.
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      z.tick -= dt;
      if (z.pull) {
        for (const e of this.inRadius(z.pos, z.r + 1)) {
          if (e.freezeT > 0 || e.rootT > 0 || e.type === 'boss') continue;
          const dx = z.pos.x - e.pos.x;
          const dz = z.pos.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.2) {
            const step = Math.min(d - 1.0, z.pull * dt);
            e.pos.x += (dx / d) * step;
            e.pos.z += (dz / d) * step;
            e.group.position.x = e.pos.x;
            e.group.position.z = e.pos.z;
          }
        }
      }
      let guard = 0;
      while (z.tick <= 0 && z.t < z.dur && guard++ < 4) {
        z.tick += z.interval;
        const targets = this.inRadius(z.pos, z.r);
        for (const e of targets) this.damage(e, z.dmg, z.el, { source: z.source ?? 'skill', from: z.pos });
        if (z.heal) this.hooks.healPlayer(z.heal);
        z.onTick?.();
      }
      if (z.t >= z.dur) this.zones.splice(i, 1);
    }

    // Proyektil bos & penyihir roh.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind === 'mageOrb' && p.homing && p.life > 0.6) {
        const speed = p.vel.length() || 11.5;
        const desired = new THREE.Vector3(
          playerPos.x - p.pos.x,
          playerPos.y + 1.05 - p.pos.y,
          playerPos.z - p.pos.z,
        );
        if (desired.lengthSq() > 0.04) {
          desired.normalize().multiplyScalar(speed);
          p.vel.lerp(desired, Math.min(1, dt * p.homing));
          p.vel.normalize().multiplyScalar(speed);
        }
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;

      if (p.kind === 'mageOrb') {
        p.trailT = (p.trailT ?? 0) - dt;
        if (p.trailT <= 0) {
          this.fx.mageOrbTrail(p.pos, p.color);
          p.trailT = 0.07;
        }
      }

      const dx = p.pos.x - playerPos.x;
      const dz = p.pos.z - playerPos.z;
      const dy = p.pos.y - (playerPos.y + 1.0);
      const hitR = p.kind === 'mageOrb' ? 1.3 : 1.5;
      let done = false;
      if (Math.hypot(dx, dz) < hitR && Math.abs(dy) < 1.8) {
        this.hooks.damagePlayer(p.dmg, p.pos.x, p.pos.z);
        done = true;
      } else if (terrainHeight(p.pos.x, p.pos.z) > p.pos.y - 0.35 || p.life <= 0) {
        done = true;
      }
      if (done) {
        if (p.kind === 'mageOrb') {
          this.fx.burst(p.pos, p.color, 14, 5.5, 0.45, 0.28);
          this.fx.flash(p.pos, p.color, 1.4, 0.24);
          if (p.life > 0) this.audio.play('hit');
        } else {
          this.fx.burst(p.pos, 0xc9b08a, 16, 6, 0.55, 0.32);
          this.fx.ring(new THREE.Vector3(p.pos.x, Math.max(terrainHeight(p.pos.x, p.pos.z), 0), p.pos.z), 0xd9c09a, 2.6, 0.4);
          if (p.life > 0) this.audio.play('land');
        }
        this.scene.remove(p.mesh);
        p.mesh.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const mat = m.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
          else if (mat) mat.dispose();
        });
        this.projectiles.splice(i, 1);
      }
    }

    for (const e of this.list) {
      if (!e.alive) {
        e.respawnT -= dt;
        if (e.respawnT <= 0) this.revive(e);
        continue;
      }
      this.updateTimers(e, dt);
      if (e.type === 'slime') this.updateSlime(e, dt, time, playerPos);
      else if (e.type === 'goblin') this.updateGoblin(e, dt, time, playerPos);
      else if (e.type === 'wolf') this.updateWolf(e, dt, time, playerPos);
      else if (e.type === 'mage') this.updateMage(e, dt, time, playerPos);
      else this.updateBoss(e, dt, time, playerPos);
    }
  }

  private updateTimers(e: Enemy, dt: number): void {
    if (e.statusT > 0) {
      e.statusT -= dt;
      if (e.statusT <= 0) e.statusT = 0;
    }
    if (e.freezeT > 0) e.freezeT -= dt;
    if (e.rootT > 0) e.rootT -= dt;
    if (e.slowT > 0) e.slowT -= dt;
    if (e.burnT > 0) {
      e.burnT -= dt;
      e.hp -= e.burnDps * dt;
      if (Math.random() < dt * 5) {
        this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 1.0, e.pos.z), 0xff7a3c, 4, 2, 0.4, 0.22, 2);
      }
      if (e.hp <= 0) {
        this.kill(e);
        return;
      }
    }
    if (e.staggerT > 0) {
      e.staggerT -= dt;
      if (e.staggerT <= 0 && e.type === 'boss') e.state = 'idle';
    }
    if (e.hitFlashT > 0) e.hitFlashT -= dt;
    if (e.cd > 0) e.cd -= dt;
  }

  private facingTo(e: Enemy, tx: number, tz: number, dt: number, speed = 8): void {
    const target = Math.atan2(tx - e.pos.x, tz - e.pos.z);
    let diff = target - e.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    e.facing += diff * Math.min(1, dt * speed);
    e.group.rotation.y = e.facing;
  }

  private moveEnemy(e: Enemy, dx: number, dz: number, speed: number, dt: number): void {
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return;
    const step = Math.min(d, speed * dt);
    const nx = e.pos.x + (dx / d) * step;
    const nz = e.pos.z + (dz / d) * step;
    const h = terrainHeight(nx, nz);
    if (h < 0.3) return;
    e.pos.x = nx;
    e.pos.z = nz;
    if (e.type !== 'slime') e.pos.y = h;
    e.group.position.set(e.pos.x, e.pos.y, e.pos.z);
    this.world.collide(e.pos, e.radius * 0.8);
    if (e.type !== 'slime') {
      e.pos.y = Math.max(terrainHeight(e.pos.x, e.pos.z), 0.3);
      e.group.position.set(e.pos.x, e.pos.y, e.pos.z);
    }
  }

  private updateSlime(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 22) e.aggro = true;
    if (e.aggro && (dist > 34 || homeDist > 40)) e.aggro = false;

    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;

    if (e.vy === 0 && e.pos.y <= terrainHeight(e.pos.x, e.pos.z) + 0.05) {
      // Di tanah: siap lompat.
      e.pos.y = terrainHeight(e.pos.x, e.pos.z);
      e.timer -= dt * slow;
      if (!frozen && e.timer <= 0 && e.aggro && dist < 26) {
        const sx = e.aggro && homeDist < 40 ? dx : e.home.x - e.pos.x;
        const sz = e.aggro && homeDist < 40 ? dz : e.home.z - e.pos.z;
        const d = Math.hypot(sx, sz) || 1;
        e.vx = (sx / d) * 4.8 * slow;
        e.vz = (sz / d) * 4.8 * slow;
        e.vy = 6.4;
        e.timer = 1.35 + Math.random() * 0.5;
      }
    } else {
      // Di udara.
      e.vy -= 21 * dt * slow;
      let nx = e.pos.x + e.vx * dt * slow;
      let nz = e.pos.z + e.vz * dt * slow;
      const gh = terrainHeight(nx, nz);
      if (gh < 0.2) {
        nx = e.pos.x;
        nz = e.pos.z;
      }
      e.pos.x = nx;
      e.pos.z = nz;
      e.pos.y += e.vy * dt * slow;
      const ground = terrainHeight(e.pos.x, e.pos.z);
      if (e.pos.y <= ground) {
        if (e.vy < -1.5) e.landSquash = 1.0;
        e.pos.y = ground;
        e.vy = 0;
        e.vx = 0;
        e.vz = 0;
      }
    }
    e.group.position.copy(e.pos);
    this.facingTo(e, e.pos.x + (e.aggro ? dx : 0), e.pos.z + (e.aggro ? dz : 1), dt, 5);

    // Elastisitas squash-and-stretch berbasis kecepatan vertikal, pendaratan, & getar saat kena pukul.
    if (e.landSquash > 0) e.landSquash = Math.max(0, e.landSquash - dt * 3.6);
    if (frozen) {
      e.visual.scale.set(1.04, 0.94, 1.04);
      e.visual.rotation.z = lerp(e.visual.rotation.z, 0, dt * 12);
    } else {
      let scaleY = 1 + Math.sin(time * 4 + e.phase) * 0.05;
      if (Math.abs(e.vy) > 0.2) {
        // Memanjang saat naik/turun sesuai kecepatan vertikal.
        const stretch = e.vy > 0 ? Math.min(0.36, e.vy * 0.055) : Math.min(0.22, -e.vy * 0.032);
        scaleY = 1 + stretch;
      } else if (e.landSquash > 0) {
        // Gepeng elastis saat mendarat lalu memantul kembali.
        const p = 1 - e.landSquash;
        scaleY += -Math.cos(p * Math.PI * 2.5) * Math.exp(-p * 3.0) * 0.34;
      }
      scaleY = Math.max(0.62, Math.min(1.42, scaleY));
      const invXZ = 1 / Math.sqrt(scaleY);
      let sx = invXZ;
      let sz = invXZ;
      let rotZ = 0;

      if (e.hitFlashT > 0) {
        const j = e.hitFlashT / 0.14;
        const wob = Math.sin(time * 65 + e.phase) * 0.16 * j;
        sx += wob;
        sz -= wob;
        scaleY = Math.max(0.6, scaleY - wob * 0.45);
        rotZ = Math.sin(time * 55 + e.phase) * 0.16 * j;
      }
      e.visual.scale.set(
        lerp(e.visual.scale.x, sx, dt * 22),
        lerp(e.visual.scale.y, scaleY, dt * 22),
        lerp(e.visual.scale.z, sz, dt * 22),
      );
      e.visual.rotation.z = lerp(e.visual.rotation.z, rotZ, dt * 22);
    }

    if (!frozen && e.cd <= 0 && dist < 1.25 && Math.abs(e.pos.y - playerPos.y) < 1.6) {
      this.hooks.damagePlayer(CONFIG.slime.dmg, e.pos.x, e.pos.z);
      e.cd = 1.1;
    }
  }

  private updateGoblin(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 21) e.aggro = true;
    if (e.aggro && (dist > 34 || homeDist > 42)) {
      e.aggro = false;
      e.state = 'idle';
    }
    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    let moving = false;
    let moveSpeed = 1;

    let armRTargetX = -0.25 + Math.sin(time * 3.5 + e.phase) * 0.08;
    let armRTargetZ = 0;
    let armLTargetX = Math.sin(time * 3.5 + e.phase + Math.PI) * 0.08;
    let legLTargetX = 0;
    let legRTargetX = 0;
    let torsoTargetX = 0;
    let torsoTargetY = 0;
    let torsoTargetZ = 0;
    let bobY = 0;

    if (frozen) {
      armRTargetX = -0.25;
    } else if (e.state === 'windup') {
      e.timer -= dt * slow;
      const k = Math.min(1, 1 - Math.max(0, e.timer) / 0.45);
      const ease = 1 - (1 - k) * (1 - k);
      // Telegraph overhead jelas sebelum mengayun pentungan.
      armRTargetX = -0.25 - 2.65 * ease;
      armRTargetZ = -0.26 * ease;
      armLTargetX = -0.65 * ease;
      torsoTargetX = -0.24 * ease;
      torsoTargetY = -0.36 * ease;
      this.facingTo(e, playerPos.x, playerPos.z, dt, 10);
      if (e.timer <= 0) {
        armRTargetX = 0.95;
        torsoTargetX = 0.32;
        torsoTargetY = 0.34;
        if (dist < 3.1 && Math.abs(e.pos.y - playerPos.y) < 2.2) {
          this.hooks.damagePlayer(CONFIG.goblin.dmg, e.pos.x, e.pos.z);
        }
        this.fx.ring(new THREE.Vector3(e.pos.x + Math.sin(e.facing) * 1.6, e.pos.y, e.pos.z + Math.cos(e.facing) * 1.6), 0xffd28a, 1.8, 0.25);
        this.audio.play('swing');
        e.state = 'recover';
        e.timer = 0.5;
        e.cd = 1.4;
      }
    } else if (e.state === 'recover') {
      e.timer -= dt * slow;
      const rec = Math.max(0, e.timer) / 0.5;
      armRTargetX = 0.85 * rec - 0.25 * (1 - rec);
      torsoTargetX = 0.26 * rec;
      torsoTargetY = 0.25 * rec;
      if (e.timer <= 0) e.state = 'chase';
    } else if (e.aggro) {
      this.facingTo(e, playerPos.x, playerPos.z, dt, 8);
      if (e.cd <= 0 && dist < 2.7 && Math.abs(e.pos.y - playerPos.y) < 2.0) {
        e.state = 'windup';
        e.timer = 0.45;
      } else if (dist > 2.0) {
        this.moveEnemy(e, dx, dz, 3.4 * slow, dt);
        moving = true;
        moveSpeed = 1.0;
      }
    } else if (homeDist > 1.5) {
      this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 2.2, dt);
      this.facingTo(e, e.home.x, e.home.z, dt, 6);
      moving = true;
      moveSpeed = 0.7;
    }

    // Siklus lari penuh bergantian (kaki & tangan berlawanan).
    if (moving && !frozen) {
      e.stepPhase += dt * (11.5 * moveSpeed) * slow;
      const s = Math.sin(e.stepPhase);
      legLTargetX = s * 0.72 * moveSpeed;
      legRTargetX = -s * 0.72 * moveSpeed;
      armLTargetX = -s * 0.62 * moveSpeed;
      armRTargetX = -0.25 + s * 0.44 * moveSpeed;
      torsoTargetX = 0.18 * moveSpeed;
      torsoTargetY = s * 0.12 * moveSpeed;
      bobY = Math.abs(s) * 0.09 * moveSpeed;
    }

    // Reaksi sentakan (hit-flinch recoil) saat terkena serangan.
    if (e.hitFlashT > 0 && !frozen) {
      const flinch = e.hitFlashT / 0.14;
      torsoTargetX -= flinch * 0.44;
      torsoTargetZ += Math.sin(e.id * 3.1 + time * 32) * 0.18 * flinch;
      armLTargetX -= flinch * 0.45;
      if (e.state !== 'windup') armRTargetX -= flinch * 0.25;
    }

    const rate = dt * 16;
    if (e.armR) {
      e.armR.rotation.x = lerp(e.armR.rotation.x, armRTargetX, rate);
      e.armR.rotation.z = lerp(e.armR.rotation.z, armRTargetZ, rate);
    }
    if (e.armL) e.armL.rotation.x = lerp(e.armL.rotation.x, armLTargetX, rate);
    if (e.legL) e.legL.rotation.x = lerp(e.legL.rotation.x, legLTargetX, rate);
    if (e.legR) e.legR.rotation.x = lerp(e.legR.rotation.x, legRTargetX, rate);
    if (e.torso) {
      e.torso.rotation.x = lerp(e.torso.rotation.x, torsoTargetX, rate);
      e.torso.rotation.y = lerp(e.torso.rotation.y, torsoTargetY, rate);
      e.torso.rotation.z = lerp(e.torso.rotation.z, torsoTargetZ, rate);
    }
    e.visual.position.y = lerp(e.visual.position.y, bobY, rate);
  }

  private updateWolf(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 24) e.aggro = true;
    if (e.aggro && (dist > 38 || homeDist > 46)) {
      e.aggro = false;
      e.state = 'idle';
    }

    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    let moving = false;
    let moveSpeed = 1;

    let legFLX = 0;
    let legFRX = 0;
    let legBLX = 0;
    let legBRX = 0;
    let torsoX = 0;
    let torsoZ = 0;
    let visY = 0;
    let tailY = Math.sin(time * 5.2 + e.phase) * 0.25;
    let tailX = 0.08;

    if (e.emissiveMats && e.emissiveMats[0]) {
      const flare = e.state === 'crouch' || e.state === 'pounce';
      e.emissiveMats[0].emissiveIntensity = flare ? 3.2 : 1.7 + Math.sin(time * 3.4 + e.phase) * 0.35;
    }

    if (frozen) {
      tailY = 0;
    } else if (e.state === 'crouch') {
      e.timer -= dt * slow;
      this.facingTo(e, playerPos.x, playerPos.z, dt, 12);
      const d = Math.hypot(dx, dz) || 1;
      e.wolfPounceX = dx / d;
      e.wolfPounceZ = dz / d;
      // Merunduk tegang sebagai telegraph sebelum menerkam.
      visY = -0.22;
      torsoX = 0.16;
      legFLX = -0.42;
      legFRX = -0.42;
      legBLX = 0.52;
      legBRX = 0.52;
      tailX = -0.24;
      tailY = Math.sin(time * 24) * 0.16;
      if (e.timer <= 0) {
        e.state = 'pounce';
        e.timer = 0.36;
        e.wolfHitDone = false;
        this.audio.play('swing');
        this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 0.55, e.pos.z), 0xa855f7, 10, 4.5, 0.36, 0.22);
      }
    } else if (e.state === 'pounce') {
      e.timer -= dt * slow;
      const p = 1 - Math.max(0, e.timer) / 0.36;
      const px = e.wolfPounceX ?? Math.sin(e.facing);
      const pz = e.wolfPounceZ ?? Math.cos(e.facing);
      this.moveEnemy(e, px, pz, 15.2 * slow, dt);
      visY = Math.sin(p * Math.PI) * 0.72;
      torsoX = -0.26 + p * 0.44;
      legFLX = -0.85;
      legFRX = -0.78;
      legBLX = 0.88;
      legBRX = 0.82;
      tailX = -0.35;
      tailY = 0;

      if (!e.wolfHitDone && dist < 1.9 && Math.abs(e.pos.y - playerPos.y) < 2.2) {
        this.hooks.damagePlayer(CONFIG.enemies.wolf.dmg, e.pos.x, e.pos.z);
        this.fx.ring(new THREE.Vector3(playerPos.x, playerPos.y, playerPos.z), 0xc084fc, 1.8, 0.26);
        e.wolfHitDone = true;
      }
      if (e.timer <= 0) {
        e.state = 'recover';
        e.timer = 0.52;
        e.cd = 1.65;
      }
    } else if (e.state === 'recover') {
      e.timer -= dt * slow;
      const rec = Math.max(0, e.timer) / 0.52;
      visY = -0.1 * rec;
      torsoX = 0.14 * rec;
      if (e.timer <= 0) e.state = 'chase';
    } else if (e.aggro) {
      this.facingTo(e, playerPos.x, playerPos.z, dt, 10);
      if (e.cd <= 0 && dist < 7.4 && Math.abs(e.pos.y - playerPos.y) < 3.0) {
        e.state = 'crouch';
        e.timer = dist < 2.6 ? 0.34 : 0.48;
        this.fx.ring(e.pos, 0xa855f7, 1.6, 0.42, 0.24, 0.2);
      } else if (dist > 2.2) {
        this.moveEnemy(e, dx, dz, 5.6 * slow, dt);
        moving = true;
        moveSpeed = 1.15;
      }
    } else if (homeDist > 1.8) {
      this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 2.8, dt);
      this.facingTo(e, e.home.x, e.home.z, dt, 6);
      moving = true;
      moveSpeed = 0.65;
    }

    // Lari kuadruped lincah (kaki depan & belakang berayun berlawanan).
    if (moving && !frozen) {
      e.stepPhase += dt * (14.5 * moveSpeed) * slow;
      const s = Math.sin(e.stepPhase);
      const c = Math.sin(e.stepPhase + 0.45);
      legFLX = s * 0.82;
      legFRX = c * 0.82;
      legBLX = -s * 0.85;
      legBRX = -c * 0.85;
      torsoX = Math.cos(e.stepPhase) * 0.12;
      visY = Math.abs(s) * 0.16;
      tailY = Math.sin(e.stepPhase * 0.5) * 0.38;
      tailX = -0.18;
    }

    if (e.hitFlashT > 0 && !frozen) {
      const flinch = e.hitFlashT / 0.14;
      torsoX -= flinch * 0.32;
      torsoZ += Math.sin(e.id * 2.7 + time * 34) * 0.2 * flinch;
    }

    const rate = dt * 18;
    if (e.legFL) e.legFL.rotation.x = lerp(e.legFL.rotation.x, legFLX, rate);
    if (e.legFR) e.legFR.rotation.x = lerp(e.legFR.rotation.x, legFRX, rate);
    if (e.legBL) e.legBL.rotation.x = lerp(e.legBL.rotation.x, legBLX, rate);
    if (e.legBR) e.legBR.rotation.x = lerp(e.legBR.rotation.x, legBRX, rate);
    if (e.torso) {
      e.torso.rotation.x = lerp(e.torso.rotation.x, torsoX, rate);
      e.torso.rotation.z = lerp(e.torso.rotation.z, torsoZ, rate);
    }
    if (e.tail) {
      e.tail.rotation.y = lerp(e.tail.rotation.y, tailY, rate);
      e.tail.rotation.x = lerp(e.tail.rotation.x, tailX, rate);
    }
    e.visual.position.y = lerp(e.visual.position.y, visY, rate);
  }

  private spawnMageOrb(e: Enemy, target: THREE.Vector3): void {
    const color = e.elemColor ?? 0xb07cff;
    const orbGroup = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const halo = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42, 1),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    orbGroup.add(core, halo);

    const from = new THREE.Vector3(
      e.pos.x + Math.sin(e.facing) * 0.95,
      e.pos.y + 1.85,
      e.pos.z + Math.cos(e.facing) * 0.95,
    );
    const dir = new THREE.Vector3(
      target.x - from.x,
      target.y + 1.0 - from.y,
      target.z - from.z,
    );
    if (dir.lengthSq() < 0.01) dir.set(Math.sin(e.facing), 0, Math.cos(e.facing));
    dir.normalize();
    const speed = 11.8;

    orbGroup.position.copy(from);
    this.scene.add(orbGroup);
    this.projectiles.push({
      kind: 'mageOrb',
      mesh: orbGroup,
      pos: from.clone(),
      vel: dir.multiplyScalar(speed),
      dmg: CONFIG.enemies.mage.dmg,
      life: 3.6,
      spin: new THREE.Vector3(4.5, 6.2, 0),
      color,
      homing: 2.3,
      trailT: 0,
    });
  }

  private updateMage(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 25) e.aggro = true;
    if (e.aggro && (dist > 40 || homeDist > 46)) {
      e.aggro = false;
      e.state = 'idle';
    }

    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    const color = e.elemColor ?? 0xb07cff;

    let armLX = -0.25;
    let armRX = -0.35;
    let torsoX = 0;
    let torsoZ = 0;
    let orbScale = 1.0;

    if (e.mageStrafeT !== undefined) {
      e.mageStrafeT -= dt;
      if (e.mageStrafeT <= 0) {
        e.mageStrafeDir = -(e.mageStrafeDir ?? 1);
        e.mageStrafeT = 2.2 + Math.random() * 2.4;
      }
    }

    if (!frozen) {
      if (e.state === 'charge') {
        e.timer -= dt * slow;
        this.facingTo(e, playerPos.x, playerPos.z, dt, 10);
        const k = Math.min(1, 1 - Math.max(0, e.timer) / 0.85);
        armLX = -0.5 - 1.35 * k;
        armRX = -0.6 - 1.55 * k;
        torsoX = -0.14 * k;
        orbScale = 1.0 + k * 0.95;
        if (e.emissiveMats && e.emissiveMats[1]) {
          e.emissiveMats[1].emissiveIntensity = 1.8 + k * 2.2;
        }
        e.mageChargeFxT = (e.mageChargeFxT ?? 0) - dt;
        if (e.mageChargeFxT <= 0) {
          const tipPos = new THREE.Vector3(
            e.pos.x + Math.sin(e.facing) * 0.65 + Math.cos(e.facing) * 0.45,
            e.pos.y + 1.95,
            e.pos.z + Math.cos(e.facing) * 0.65 - Math.sin(e.facing) * 0.45,
          );
          this.fx.mageOrbTrail(tipPos, color);
          e.mageChargeFxT = 0.16;
        }
        if (e.timer <= 0) {
          this.spawnMageOrb(e, playerPos.clone());
          this.fx.flash(
            new THREE.Vector3(e.pos.x + Math.sin(e.facing) * 0.9, e.pos.y + 1.85, e.pos.z + Math.cos(e.facing) * 0.9),
            color,
            1.1,
            0.22,
          );
          this.audio.play('skill');
          e.state = 'recover';
          e.timer = 0.45;
          e.cd = 2.55;
        }
      } else if (e.state === 'recover') {
        e.timer -= dt * slow;
        const rec = Math.max(0, e.timer) / 0.45;
        armLX = -0.4 - 0.6 * rec;
        armRX = -0.4 - 0.7 * rec;
        torsoX = 0.14 * rec;
        if (e.emissiveMats && e.emissiveMats[1]) e.emissiveMats[1].emissiveIntensity = 1.6;
        if (e.timer <= 0) e.state = 'kite';
      } else if (e.aggro) {
        this.facingTo(e, playerPos.x, playerPos.z, dt, 8);
        if (e.emissiveMats && e.emissiveMats[1]) {
          e.emissiveMats[1].emissiveIntensity = 1.65 + Math.sin(time * 3.8 + e.phase) * 0.35;
        }
        if (e.cd <= 0 && dist < 21 && Math.abs(e.pos.y - playerPos.y) < 7) {
          e.state = 'charge';
          e.timer = 0.85;
          e.mageChargeFxT = 0;
        } else {
          // Jaga jarak menengah: mundur jika terlalu dekat, mendekat jika jauh, strafe menyamping.
          const d = Math.max(0.01, dist);
          const nx = dx / d;
          const nz = dz / d;
          const strafe = e.mageStrafeDir ?? 1;
          let mx = -nz * strafe * 0.78;
          let mz = nx * strafe * 0.78;
          let spd = 2.8;
          if (dist < 7.8) {
            mx -= nx * 1.15;
            mz -= nz * 1.15;
            spd = 3.9;
            torsoX = -0.14;
          } else if (dist > 15.5) {
            mx += nx * 1.0;
            mz += nz * 1.0;
            spd = 3.4;
            torsoX = 0.14;
          }
          this.moveEnemy(e, mx, mz, spd * slow, dt);
          torsoZ = -strafe * 0.12;
        }
      } else if (homeDist > 1.8) {
        this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 2.4, dt);
        this.facingTo(e, e.home.x, e.home.z, dt, 5);
      }
    }

    if (e.hitFlashT > 0 && !frozen) {
      const flinch = e.hitFlashT / 0.14;
      torsoX -= flinch * 0.35;
      torsoZ += Math.sin(e.id * 4.1 + time * 30) * 0.22 * flinch;
    }

    // Melayang lembut + tongkat kristal mengorbit.
    const hoverY = frozen ? 0.2 : 0.34 + Math.sin(time * 2.8 + e.phase) * 0.14;
    const rate = dt * 12;
    e.visual.position.y = lerp(e.visual.position.y, hoverY, rate);
    if (e.armL) e.armL.rotation.x = lerp(e.armL.rotation.x, armLX, rate);
    if (e.armR) e.armR.rotation.x = lerp(e.armR.rotation.x, armRX, rate);
    if (e.torso) {
      e.torso.rotation.x = lerp(e.torso.rotation.x, torsoX, rate);
      e.torso.rotation.z = lerp(e.torso.rotation.z, torsoZ, rate);
    }
    if (e.staff) {
      const orbitA = time * 2.1 + e.phase;
      e.staff.position.x = 0.64 + Math.cos(orbitA) * 0.12;
      e.staff.position.y = 0.54 + Math.sin(time * 3.4 + e.phase) * 0.1;
      e.staff.position.z = 0.18 + Math.sin(orbitA) * 0.14;
      e.staff.rotation.z = Math.sin(orbitA) * 0.12;
    }
    if (e.orb) {
      e.orb.rotation.y += dt * (e.state === 'charge' ? 8.5 : 2.8);
      e.orb.rotation.x += dt * 1.9;
      e.orb.scale.setScalar(lerp(e.orb.scale.x, orbScale, rate));
    }
  }

  private spawnRock(e: Enemy, target: THREE.Vector3): void {
    const mat = pbrT(0x9a8f80, 'stone', 1, 1, 0.88, 0.05, 0.95);
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), mat);
    mesh.castShadow = true;
    const from = new THREE.Vector3(e.pos.x, e.pos.y + 5.2, e.pos.z);
    from.x += Math.sin(e.facing) * 1.6;
    from.z += Math.cos(e.facing) * 1.6;
    const vel = new THREE.Vector3(target.x - from.x, target.y + 0.8 - from.y + 3.2, target.z - from.z);
    const flight = Math.max(0.8, vel.length() / 17);
    vel.multiplyScalar(1 / flight);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.projectiles.push({
      kind: 'rock',
      mesh,
      pos: from.clone(),
      vel,
      dmg: CONFIG.enemies.boss.throwDmg,
      life: 5,
      spin: new THREE.Vector3(3 + Math.random() * 3, 2 + Math.random() * 2, 1),
      color: 0xc9b08a,
    });
  }

  private updateBoss(e: Enemy, dt: number, time: number, playerPos: THREE.Vector3): void {
    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const dist = Math.hypot(dx, dz);
    const homeDist = Math.hypot(e.home.x - e.pos.x, e.home.z - e.pos.z);
    if (!e.aggro && dist < 28) e.aggro = true;
    if (e.aggro && dist > 48) {
      e.aggro = false;
      e.state = 'return';
    }
    const frozen = e.freezeT > 0 || e.rootT > 0;
    const slow = e.slowT > 0 ? 0.45 : 1;
    const cdMul = e.enraged ? 0.8 : 1.0;

    // Denyut emissive mata & kristal dada/punggung.
    if (e.emissiveMats) {
      const windup =
        e.state === 'slamWind' ||
        e.state === 'throwWind' ||
        e.state === 'spikeWind' ||
        e.state === 'spinWind' ||
        e.state === 'spinAct' ||
        e.state === 'introRoar' ||
        e.state === 'enrageRoar';
      const baseInt = e.enraged ? 2.15 : 1.45;
      const intensity =
        e.staggerT > 0
          ? 0.35 + Math.sin(time * 8) * 0.14
          : windup
            ? (e.enraged ? 3.2 : 2.5) + Math.sin(time * 14) * 0.6
            : baseInt + Math.sin(time * (e.enraged ? 4.2 : 2.6)) * 0.45;
      e.emissiveMats[0].emissiveIntensity = intensity;
      if (e.emissiveMats[1]) e.emissiveMats[1].emissiveIntensity = intensity * 0.9;
    }

    // Aura bara api halus saat Fase 2 Murka.
    if (e.enraged && e.alive && e.staggerT <= 0) {
      e.bossEmberT = (e.bossEmberT ?? 0) - dt;
      if (e.bossEmberT <= 0) {
        const a = Math.random() * Math.PI * 2;
        const r = 1.6 + Math.random() * 1.4;
        this.fx.burst(
          new THREE.Vector3(e.pos.x + Math.cos(a) * r, e.pos.y + 1.4 + Math.random() * 2.6, e.pos.z + Math.sin(a) * r),
          0xff4530,
          5,
          2.6,
          0.55,
          0.3,
          -2.2,
          0.6,
        );
        e.bossEmberT = 0.48;
      }
    }

    if (e.staggerT > 0) {
      // Pose berlutut/membungkuk saat stagger.
      const rate = dt * 7;
      e.visual.position.y = lerp(e.visual.position.y, -0.68, rate);
      e.visual.rotation.x = lerp(e.visual.rotation.x, 0, rate);
      if (e.torso) {
        e.torso.rotation.x = lerp(e.torso.rotation.x, 0.48, rate);
        e.torso.rotation.y = lerp(e.torso.rotation.y, 0, rate);
        e.torso.rotation.z = lerp(e.torso.rotation.z, Math.sin(time * 5.5) * 0.045, rate);
      }
      if (e.legL) e.legL.rotation.x = lerp(e.legL.rotation.x, -0.55, rate);
      if (e.legR) e.legR.rotation.x = lerp(e.legR.rotation.x, 0.48, rate);
      if (e.armL) {
        e.armL.rotation.x = lerp(e.armL.rotation.x, 0.32, rate);
        e.armL.rotation.z = lerp(e.armL.rotation.z, 0.16, rate);
      }
      if (e.armR) {
        e.armR.rotation.x = lerp(e.armR.rotation.x, 0.32, rate);
        e.armR.rotation.z = lerp(e.armR.rotation.z, -0.16, rate);
      }
      return;
    }

    if (frozen) {
      e.visual.rotation.x = 0;
      return;
    }
    e.visual.rotation.x = 0;

    // Transisi satu kali ke Fase 2 Murka saat HP < enrageAt.
    if (
      e.aggro &&
      !e.enraged &&
      e.state !== 'return' &&
      e.state !== 'introRoar' &&
      e.hp / e.maxHp < CONFIG.enemies.boss.enrageAt
    ) {
      this.setBossEnragedVisual(e, true);
      e.bossAwakened = true;
      if (e.torso) {
        let ry = e.torso.rotation.y % (Math.PI * 2);
        if (ry > Math.PI) ry -= Math.PI * 2;
        if (ry < -Math.PI) ry += Math.PI * 2;
        e.torso.rotation.y = ry;
      }
      e.state = 'enrageRoar';
      e.timer = 1.25;
      this.fx.bossRoarWave(new THREE.Vector3(e.pos.x, e.pos.y + 2.4, e.pos.z), 0xff3b2f);
      this.audio.play('roar');
      this.hooks.shake(0.95);
      this.hooks.onBossPhase?.('GOLEM BATU — MURKA', 'Kekuatan Kuno Memuncak!', true);
    }

    let moving = false;
    let slam = -0.1;
    let slamL = -0.1;
    let armRZ = 0;
    let armLZ = 0;
    let torsoX = 0;
    let torsoY = 0;
    let torsoZ = 0;
    let legLX = 0;
    let legRX = 0;
    let visY = 0;
    let spinningTorso = false;

    switch (e.state) {
      case 'idle':
        if (e.aggro) {
          if (!e.bossAwakened) {
            e.bossAwakened = true;
            e.state = 'introRoar';
            e.timer = 1.15;
            this.fx.bossRoarWave(new THREE.Vector3(e.pos.x, e.pos.y + 2.4, e.pos.z), 0xffb04a);
            this.audio.play('roar');
            this.hooks.shake(0.65);
            this.hooks.onBossPhase?.('GOLEM BATU', 'Penjaga Reruntuhan Terbangun', false);
          } else {
            e.state = 'walk';
          }
          break;
        }
        this.facingTo(e, e.home.x + Math.sin(time * 0.3) * 6, e.home.z + Math.cos(time * 0.3) * 6, dt, 1.5);
        torsoX = Math.sin(time * 1.4) * 0.03;
        break;

      case 'introRoar':
      case 'enrageRoar': {
        e.timer -= dt;
        this.facingTo(e, playerPos.x, playerPos.z, dt, 6);
        const total = e.state === 'enrageRoar' ? 1.25 : 1.15;
        const k = Math.min(1, 1 - Math.max(0, e.timer) / total);
        const surge = Math.sin(Math.min(1, k * 1.15) * Math.PI);
        slam = -0.1 - 2.35 * surge;
        slamL = -0.1 - 2.35 * surge;
        armRZ = -0.58 * surge;
        armLZ = 0.58 * surge;
        torsoX = -0.34 * surge;
        visY = 0.24 * surge;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 0.55 * cdMul;
        }
        break;
      }

      case 'return': {
        this.moveEnemy(e, e.home.x - e.pos.x, e.home.z - e.pos.z, 3.0, dt);
        this.facingTo(e, e.home.x, e.home.z, dt, 5);
        moving = true;
        if (homeDist < 1.5) {
          e.hp = e.maxHp;
          e.state = 'idle';
          e.staggerMeter = 0;
          e.statusEl = null;
          e.bossAwakened = false;
          e.bossMoveIdx = 0;
          this.setBossEnragedVisual(e, false);
        }
        break;
      }

      case 'walk': {
        this.facingTo(e, playerPos.x, playerPos.z, dt, e.enraged ? 5.2 : 4);
        if (dist > 5.5) {
          this.moveEnemy(e, dx, dz, (e.enraged ? 2.55 : 2.1) * slow, dt);
          moving = true;
        }
        if (e.cd <= 0) {
          const moveIdx = (e.bossMoveIdx ?? 0) % 4;
          e.bossMoveIdx = (e.bossMoveIdx ?? 0) + 1;
          const warnColor = e.enraged ? 0xff3b2f : 0xffb04a;

          if (dist < 8.5) {
            if (moveIdx === 1 || (e.enraged && moveIdx === 3)) {
              // Putaran Badai Batu (360° spin attack)
              e.state = 'spinWind';
              e.timer = e.enraged ? 0.65 : 0.78;
              this.fx.ring(e.pos, warnColor, 6.8, e.timer, 0.28, 0.1);
              this.audio.play('boss');
              this.hooks.toast('Golem bersiap berputar! Menjauh!');
            } else {
              // Hantaman Tanah (Slam)
              e.state = 'slamWind';
              e.timer = e.enraged ? 0.98 : 1.15;
              this.fx.ring(e.pos, warnColor, 7.6, e.timer, 0.35, 0.05);
              this.fx.ring(e.pos, 0xffc46b, 7.6, e.timer, 0.12, 0.05);
              this.audio.play('boss');
              this.hooks.toast('Golem mengangkat tinjunya! Menjauh atau lompat!');
            }
          } else if (dist < 22) {
            if (moveIdx === 0 || moveIdx === 2) {
              // Gelombang Duri Batu (Spike Line)
              const d = Math.max(0.01, dist);
              const dirX = dx / d;
              const dirZ = dz / d;
              const windDur = e.enraged ? 0.8 : 0.95;
              const origin = new THREE.Vector3(
                e.pos.x + dirX * 2.8,
                terrainHeight(e.pos.x + dirX * 2.8, e.pos.z + dirZ * 2.8),
                e.pos.z + dirZ * 2.8,
              );
              e.bossSpikeDirX = dirX;
              e.bossSpikeDirZ = dirZ;
              e.bossSpikeOrigin = origin;
              e.bossSpikeCount = 0;
              e.bossSpikeNextT = 0;
              e.state = 'spikeWind';
              e.timer = windDur;
              this.fx.bossTelegraphLine(origin, dirX, dirZ, 17.5, windDur, warnColor);
              this.audio.play('boss');
              this.hooks.toast('Gelombang duri batu! Menghindar ke samping!');
            } else if (dist < 11.5 && moveIdx === 1) {
              // Putaran Badai Batu
              e.state = 'spinWind';
              e.timer = e.enraged ? 0.65 : 0.78;
              this.fx.ring(e.pos, warnColor, 6.8, e.timer, 0.28, 0.1);
              this.audio.play('boss');
              this.hooks.toast('Golem bersiap berputar! Menjauh!');
            } else {
              // Lemparan Batu
              e.state = 'throwWind';
              e.timer = e.enraged ? 0.72 : 0.85;
              this.audio.play('swing');
            }
          } else if (dist < 34) {
            e.state = 'throwWind';
            e.timer = e.enraged ? 0.72 : 0.85;
            this.audio.play('swing');
          } else {
            e.cd = 0.5 * cdMul;
          }
        }
        break;
      }

      case 'slamWind': {
        e.timer -= dt;
        const dur = e.enraged ? 0.98 : 1.15;
        const k = Math.min(1, 1 - Math.max(0, e.timer) / dur);
        const lift = Math.pow(k, 0.82);
        slam = -0.1 - 2.85 * lift;
        slamL = -0.1 - 2.85 * lift;
        armRZ = -0.22 * lift;
        armLZ = 0.22 * lift;
        torsoX = -0.28 * lift;
        visY = 0.22 * lift;
        if (e.timer <= 0) {
          slam = 0.72;
          slamL = 0.72;
          torsoX = 0.42;
          visY = -0.24;
          const hit = new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z);
          this.fx.ring(hit, e.enraged ? 0xff4530 : 0xffb04a, 8.2, 0.5, 0.35, 0.1);
          this.fx.burst(new THREE.Vector3(e.pos.x, e.pos.y + 0.6, e.pos.z), 0xd9c09a, 30, 9, 0.8, 0.42, 10, 0.6);
          this.audio.play('land');
          this.hooks.shake(0.9);
          if (dist < 7.8 && Math.abs(playerPos.y - e.pos.y) < 4.0) {
            this.hooks.damagePlayer(CONFIG.enemies.boss.slamDmg, e.pos.x, e.pos.z);
            this.hooks.hitStop?.(0.05);
          }
          e.state = 'slamRec';
          e.timer = 0.95 * cdMul;
        }
        break;
      }

      case 'slamRec': {
        e.timer -= dt;
        const hold = Math.max(0, e.timer) / (0.95 * cdMul);
        const k = Math.min(1, hold * 1.4);
        slam = lerp(-0.1, 0.72, k);
        slamL = lerp(-0.1, 0.72, k);
        torsoX = 0.38 * k;
        visY = -0.2 * k;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 0.6 * cdMul;
        }
        break;
      }

      case 'spikeWind': {
        e.timer -= dt;
        const dur = e.enraged ? 0.8 : 0.95;
        const k = Math.min(1, 1 - Math.max(0, e.timer) / dur);
        const dirX = e.bossSpikeDirX ?? Math.sin(e.facing);
        const dirZ = e.bossSpikeDirZ ?? Math.cos(e.facing);
        this.facingTo(e, e.pos.x + dirX * 10, e.pos.z + dirZ * 10, dt, 10);
        slam = -0.1 - 2.6 * k;
        slamL = -0.1 - 1.2 * k;
        torsoX = -0.26 * k;
        torsoY = -0.22 * k;
        visY = 0.16 * k;
        if (e.timer <= 0) {
          this.audio.play('land');
          this.hooks.shake(0.55);
          e.state = 'spikeFire';
          e.bossSpikeCount = 0;
          e.bossSpikeNextT = 0;
          e.timer = 1.15;
        }
        break;
      }

      case 'spikeFire': {
        e.timer -= dt;
        slam = 0.78;
        slamL = 0.42;
        torsoX = 0.36;
        visY = -0.18;

        const spawned = e.bossSpikeCount ?? 0;
        if (spawned < 5) {
          e.bossSpikeNextT = (e.bossSpikeNextT ?? 0) - dt;
          if (e.bossSpikeNextT <= 0) {
            const origin = e.bossSpikeOrigin ?? e.pos;
            const dirX = e.bossSpikeDirX ?? Math.sin(e.facing);
            const dirZ = e.bossSpikeDirZ ?? Math.cos(e.facing);
            const stepDist = 1.8 + spawned * 3.35;
            const sx = origin.x + dirX * stepDist;
            const sz = origin.z + dirZ * stepDist;
            const sy = terrainHeight(sx, sz);
            this.fx.bossSpikeErupt({ x: sx, y: sy, z: sz }, e.enraged ? 0xff4530 : 0xf2b84b);
            this.audio.play('spike');
            if (Math.hypot(playerPos.x - sx, playerPos.z - sz) < 2.35 && Math.abs(playerPos.y - sy) < 3.6) {
              this.hooks.damagePlayer(CONFIG.enemies.boss.spikeDmg, sx, sz);
              this.hooks.shake(0.45);
            }
            e.bossSpikeCount = spawned + 1;
            e.bossSpikeNextT = e.enraged ? 0.12 : 0.15;
          }
        }
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 1.15 * cdMul;
        }
        break;
      }

      case 'spinWind': {
        e.timer -= dt;
        this.facingTo(e, playerPos.x, playerPos.z, dt, 6);
        const dur = e.enraged ? 0.65 : 0.78;
        const k = Math.min(1, 1 - Math.max(0, e.timer) / dur);
        slam = 0;
        slamL = 0;
        armRZ = -1.48 * k;
        armLZ = 1.48 * k;
        torsoY = -0.78 * k;
        torsoX = 0.08 * k;
        if (e.timer <= 0) {
          e.state = 'spinAct';
          e.timer = 2.2;
          e.bossSpinHitCd = 0;
          e.bossSpinAuraT = 0;
          e.bossSpinSfxT = 0;
          this.hooks.shake(0.4);
        }
        break;
      }

      case 'spinAct': {
        e.timer -= dt;
        spinningTorso = true;
        slam = 0;
        slamL = 0;
        armRZ = -1.52;
        armLZ = 1.52;
        torsoX = 0.06;
        visY = 0.12 + Math.sin(time * 18) * 0.06;

        // Putar torso 360° cepat sambil perlahan mengejar pemain.
        if (e.torso) {
          e.torso.rotation.y += dt * (e.enraged ? 13.5 : 11.0);
        }
        if (dist > 2.2) {
          this.moveEnemy(e, dx, dz, (e.enraged ? 3.1 : 2.55) * slow, dt);
        }

        e.bossSpinAuraT = (e.bossSpinAuraT ?? 0) - dt;
        if (e.bossSpinAuraT <= 0) {
          this.fx.bossSpinAura(e.pos, e.enraged ? 0xff4530 : 0xe8b45a, 6.2);
          e.bossSpinAuraT = 0.28;
        }
        e.bossSpinSfxT = (e.bossSpinSfxT ?? 0) - dt;
        if (e.bossSpinSfxT <= 0) {
          this.audio.play('swing');
          e.bossSpinSfxT = 0.34;
        }

        e.bossSpinHitCd = (e.bossSpinHitCd ?? 0) - dt;
        if (e.bossSpinHitCd <= 0 && dist < 6.4 && Math.abs(playerPos.y - e.pos.y) < 3.8) {
          this.hooks.damagePlayer(CONFIG.enemies.boss.spinDmg, e.pos.x, e.pos.z);
          this.hooks.shake(0.42);
          e.bossSpinHitCd = 0.48;
        }

        if (e.timer <= 0) {
          if (e.torso) {
            let ry = e.torso.rotation.y % (Math.PI * 2);
            if (ry > Math.PI) ry -= Math.PI * 2;
            if (ry < -Math.PI) ry += Math.PI * 2;
            e.torso.rotation.y = ry;
          }
          e.state = 'spinRec';
          e.timer = 1.15;
        }
        break;
      }

      case 'spinRec': {
        // Jeda kelelahan singkat setelah putaran — peluang bagus untuk membalas!
        e.timer -= dt;
        const k = Math.max(0, e.timer) / 1.15;
        torsoX = 0.3 * k;
        torsoZ = Math.sin(time * 7) * 0.05 * k;
        slam = 0.22 * k;
        slamL = 0.22 * k;
        visY = -0.22 * k;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 1.0 * cdMul;
        }
        break;
      }

      case 'throwWind': {
        e.timer -= dt;
        this.facingTo(e, playerPos.x, playerPos.z, dt, 5);
        const dur = e.enraged ? 0.72 : 0.85;
        const k = Math.min(1, 1 - Math.max(0, e.timer) / dur);
        slam = -0.1 - 2.65 * k;
        slamL = -0.1 + 0.35 * k;
        torsoX = -0.18 * k;
        torsoY = -0.32 * k;
        if (e.timer <= 0) {
          slam = 0.9;
          torsoX = 0.22;
          torsoY = 0.3;
          this.spawnRock(e, playerPos.clone());
          this.audio.play('swing');
          e.state = 'throwRec';
          e.timer = 0.45 * cdMul;
        }
        break;
      }

      case 'throwRec': {
        e.timer -= dt;
        const k = Math.max(0, e.timer) / (0.45 * cdMul);
        slam = lerp(-0.1, 0.65, k);
        torsoX = 0.18 * k;
        torsoY = 0.24 * k;
        if (e.timer <= 0) {
          e.state = 'walk';
          e.cd = 1.1 * cdMul;
        }
        break;
      }

      case 'stagger':
        e.state = 'idle';
        break;
    }

    // Langkah berat bergantian dengan guncangan kamera halus saat dekat pemain.
    if (moving) {
      e.stepPhase += dt * (e.enraged ? 3.8 : 3.2) * slow;
      const s = Math.sin(e.stepPhase);
      legLX = s * 0.42;
      legRX = -s * 0.42;
      slam = -0.1 + s * 0.28;
      slamL = -0.1 - s * 0.28;
      torsoZ = -s * 0.06;
      torsoY = s * 0.08;
      visY = Math.abs(s) * 0.16;

      const stepSign = s >= 0 ? 1 : -1;
      if (e.lastStepSign !== 0 && stepSign !== e.lastStepSign) {
        this.audio.play('step');
        if (dist < 32) {
          const atten = Math.max(0.03, (1 - dist / 32) * 0.15);
          this.hooks.shake(atten);
        }
      }
      e.lastStepSign = stepSign;
    } else {
      e.lastStepSign = 0;
    }

    const rate = dt * 10;
    if (e.armR) {
      e.armR.rotation.x = lerp(e.armR.rotation.x, slam, rate);
      e.armR.rotation.z = lerp(e.armR.rotation.z, armRZ, rate);
    }
    if (e.armL) {
      e.armL.rotation.x = lerp(e.armL.rotation.x, slamL, rate);
      e.armL.rotation.z = lerp(e.armL.rotation.z, armLZ, rate);
    }
    if (e.legL) e.legL.rotation.x = lerp(e.legL.rotation.x, legLX, rate);
    if (e.legR) e.legR.rotation.x = lerp(e.legR.rotation.x, legRX, rate);
    if (e.torso) {
      e.torso.rotation.x = lerp(e.torso.rotation.x, torsoX, rate);
      if (!spinningTorso) e.torso.rotation.y = lerp(e.torso.rotation.y, torsoY, rate);
      e.torso.rotation.z = lerp(e.torso.rotation.z, torsoZ, rate);
    }
    e.visual.position.y = lerp(e.visual.position.y, visY, rate);
  }
}
