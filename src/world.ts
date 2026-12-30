import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { PLACES, RUINS_Y, VILLAGE_Y, WORLD_HALF, slopeAt, terrainHeight, WATER_LEVEL } from './terrain';
import { CONFIG } from './config';
import type { SaveData } from './save';
import { pbrTex, tex, waterNormalTex } from './textures';

export interface Waypoint {
  id: string;
  name: string;
  pos: THREE.Vector3;
  active: boolean;
  group: THREE.Group;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
}

export interface Chest {
  id: string;
  pos: THREE.Vector3;
  opened: boolean;
  locked: boolean;
  big: boolean;
  group: THREE.Group;
  lid: THREE.Group;
  openT: number;
  glow: THREE.Mesh;
}

export type NpcMarkerState = 'new' | 'active' | 'ready' | 'none';

export interface WorldNpc {
  id: 'elder' | 'hunter' | 'scholar';
  name: string;
  role: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  markerSprite: THREE.Sprite;
  markerState: NpcMarkerState;
}

export interface Torch {
  id: string;
  puzzle: number;
  pos: THREE.Vector3;
  lit: boolean;
  group: THREE.Group;
  flames: THREE.Mesh[];
  light: THREE.PointLight;
}

const CHEST_DEFS: { id: string; x: number; z: number }[] = [
  { id: 'c1', x: -30, z: -66 },
  { id: 'c2', x: 150, z: -60 },
  { id: 'c3', x: 60, z: 150 },
  { id: 'c4', x: -62, z: 32 },
  { id: 'c5', x: -100, z: 58 },
  { id: 'c6', x: 40, z: -30 },
  { id: 'c7', x: 67, z: -39 },
  { id: 'c8', x: 38, z: 136 },
  { id: 'c9', x: -110, z: -60 },
  { id: 'c10', x: 10, z: -20 },
  { id: 'c11', x: 155, z: -40 },
  { id: 'c12', x: -20, z: 60 },
  { id: 'c13', x: -40, z: -158 },
  { id: 'c14', x: 120, z: 120 },
];

const WAYPOINT_DEFS: { id: string; name: string; x: number; z: number }[] = [
  { id: 'village', name: 'Desa Angin', x: -38, z: -70 },
  { id: 'lake', name: 'Tepi Danau', x: -56, z: 40 },
  { id: 'peak', name: 'Puncak Gunung', x: 66, z: -42 },
  { id: 'ruins', name: 'Reruntuhan', x: 24, z: 102 },
  { id: 'beach', name: 'Pantai Selatan', x: 120, z: 120 },
];

const PUZZLE_DEFS: { x: number; z: number }[] = [
  { x: -14, z: -44 },
  { x: 98, z: 92 },
];

const HOUSE_DEFS: { x: number; z: number; roof: number }[] = [
  { x: -46, z: -78, roof: 0xb5563f },
  { x: -30, z: -80, roof: 0x4a7a9e },
  { x: -34, z: -64, roof: 0xb5563f },
  { x: -48, z: -66, roof: 0x6a8f4f },
];

const NPC_POS = { x: -42, z: -69 };
const NPC_DEFS: {
  id: 'elder' | 'hunter' | 'scholar';
  name: string;
  role: string;
  x: number;
  z: number;
  faceX: number;
  faceZ: number;
}[] = [
  { id: 'elder', name: 'Tetua Bima', role: 'Tetua Desa', x: NPC_POS.x, z: NPC_POS.z, faceX: -38, faceZ: -72 },
  { id: 'hunter', name: 'Pemburu Raka', role: 'Pemburu', x: -52, z: -61, faceX: -46, faceZ: -64 },
  { id: 'scholar', name: 'Cendekiawan Mira', role: 'Cendekiawan', x: -23, z: -68, faceX: -32, faceZ: -70 },
];
const WINDMILL_POS = { x: -40, z: -86 };
const BOSS_POS = { x: PLACES.ruins.x, z: PLACES.ruins.z };
const STATUE_POS = { x: PLACES.mountain.x, z: PLACES.mountain.z };

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type PbrName = 'terrain' | 'stone' | 'bark' | 'roof' | 'plaster';

interface PbrOpts {
  roughness?: number;
  metalness?: number;
  normalScale?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
}

function pbr(color: number, opts: PbrOpts = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

/** Material PBR bertekstur dengan diffuse, normal map, dan roughness map. */
function pbrT(color: number, name: PbrName, rx = 1, ry = 1, opts: PbrOpts = {}): THREE.MeshStandardMaterial {
  const t = pbrTex(name, rx, ry);
  const ns = opts.normalScale ?? 0.85;
  return new THREE.MeshStandardMaterial({
    color,
    map: t.map,
    normalMap: t.normalMap,
    normalScale: new THREE.Vector2(ns, ns),
    roughnessMap: t.roughnessMap,
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0.02,
  });
}

function mixColor(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  return out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));
}

const COL = {
  skyDay: new THREE.Color(0x7fc0f0),
  skySunset: new THREE.Color(0xf2926a),
  skyNight: new THREE.Color(0x0d1730),
  fogDay: new THREE.Color(0xcde8fb),
  fogSunset: new THREE.Color(0xffc08a),
  fogNight: new THREE.Color(0x1b2848),
  sunDay: new THREE.Color(0xfff4dc),
  sunSunset: new THREE.Color(0xffa25a),
  moon: new THREE.Color(0x9fb6ff),
  waterDay: new THREE.Color(0x1f8ac7),
  waterNight: new THREE.Color(0x0c2c4a),
  white: new THREE.Color(0xffffff),
};

export class World {
  colliders: { x: number; z: number; r: number }[] = [];
  waypoints: Waypoint[] = [];
  chests: Chest[] = [];
  torches: Torch[] = [];
  puzzlesSolved = [false, false];
  npcs: WorldNpc[] = [];
  npcPos = new THREE.Vector3(NPC_POS.x, terrainHeight(NPC_POS.x, NPC_POS.z), NPC_POS.z);
  bossSpawn = new THREE.Vector3(BOSS_POS.x, RUINS_Y, BOSS_POS.z);
  dayTime = 0.3;

  onToast: (text: string) => void = () => {};
  onChestOpened: (chest: Chest) => void = () => {};

  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: Sky;
  private stars: THREE.Points;
  private starsMat: THREE.PointsMaterial;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private water: THREE.Mesh;
  private waterMat: THREE.MeshStandardMaterial;
  private waterNormal: THREE.CanvasTexture;
  private waterDiffuse: THREE.CanvasTexture;
  private clouds!: THREE.Group;
  private treeFoliages: { group: THREE.Group; phase: number; amp: number }[] = [];
  private flowerWindUniforms: { value: number }[] = [];
  private keyPoints: { x: number; z: number }[] = [];
  private windmillBlades: THREE.Group | null = null;
  private lanternGlassMat: THREE.MeshStandardMaterial | null = null;
  private villageLights: THREE.PointLight[] = [];
  private boats: { group: THREE.Group; baseY: number; baseRotY: number; phase: number }[] = [];
  private mushroomCapMat: THREE.MeshStandardMaterial | null = null;
  private crystalMat: THREE.MeshStandardMaterial | null = null;
  private ruinsBrazierFlames: THREE.Mesh[] = [];
  private ruinsBrazierLights: THREE.PointLight[] = [];
  private ruinsRuneMat: THREE.MeshStandardMaterial | null = null;
  private npcMarkerMats!: Record<Exclude<NpcMarkerState, 'none'>, THREE.SpriteMaterial>;
  private npcAnims: {
    torso: THREE.Group;
    head: THREE.Group;
    marker: THREE.Sprite;
    markerBaseY: number;
    phase: number;
  }[] = [];
  private butterflyLeft: THREE.InstancedMesh | null = null;
  private butterflyRight: THREE.InstancedMesh | null = null;
  private butterflies: {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    flapSpeed: number;
    phase: number;
  }[] = [];
  private fireflyInst: THREE.InstancedMesh | null = null;
  private fireflies: {
    cx: number;
    cy: number;
    cz: number;
    ampX: number;
    ampY: number;
    ampZ: number;
    speed: number;
    blinkSpeed: number;
    phase: number;
  }[] = [];
  private birds: {
    group: THREE.Group;
    wingL: THREE.Group;
    wingR: THREE.Group;
    cx: number;
    cz: number;
    radius: number;
    y: number;
    speed: number;
    phase: number;
    dir: number;
  }[] = [];
  private _dummy = new THREE.Object3D();
  private _c1 = new THREE.Color();
  private _c2 = new THREE.Color();
  private _v = new THREE.Vector3();
  private _skySun = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.sun = new THREE.DirectionalLight(0xffffff, 1.45);
    this.sun.castShadow = true;
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    const shadowSize = isCoarsePointer ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 320;
    this.sun.shadow.camera.left = -55;
    this.sun.shadow.camera.right = 55;
    this.sun.shadow.camera.top = 55;
    this.sun.shadow.camera.bottom = -55;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfe0ff, 0x3b4f34, 0.42);
    scene.add(this.hemi);

    scene.fog = new THREE.Fog(0xcde8fb, 140, 520);

    // Langit atmosferik fisik (Preetham Sky shader) untuk siang & sore.
    this.sky = new Sky();
    this.sky.scale.setScalar(1200);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['turbidity'].value = 2.6;
    skyUniforms['rayleigh'].value = 1.35;
    skyUniforms['mieCoefficient'].value = 0.0022;
    skyUniforms['mieDirectionalG'].value = 0.76;
    scene.add(this.sky);

    // Bintang langit malam.
    const starRng = mulberry32(991);
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = starRng() * Math.PI * 2;
      const phi = Math.acos(0.12 + starRng() * 0.88);
      const r = 640;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      size: 2.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, this.starsMat);
    scene.add(this.stars);

    // Cincin matahari dan bulan.
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 28),
      new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false, depthWrite: false }),
    );
    this.sunDisc.visible = false;
    scene.add(this.sunDisc);
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(11, 24),
      new THREE.MeshBasicMaterial({ color: 0xdde6ff, fog: false, depthWrite: false }),
    );
    scene.add(this.moonDisc);

    // Air laut dan danau PBR reflektif dengan gelombang normal map bergeser.
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 1, 1).rotateX(-Math.PI / 2);
    this.waterNormal = waterNormalTex(76, 76);
    this.waterDiffuse = tex('water', 64, 64);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1d82bd,
      transparent: true,
      opacity: 0.84,
      map: this.waterDiffuse,
      normalMap: this.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.73,
    });
    this.water = new THREE.Mesh(waterGeo, this.waterMat);
    this.water.position.y = WATER_LEVEL;
    this.water.receiveShadow = true;
    scene.add(this.water);

    // Kumpulkan titik penting supaya pohon dan batu tidak menutupinya.
    for (const w of WAYPOINT_DEFS) this.keyPoints.push({ x: w.x, z: w.z });
    for (const c of CHEST_DEFS) this.keyPoints.push({ x: c.x, z: c.z });
    for (const p of PUZZLE_DEFS) this.keyPoints.push({ x: p.x, z: p.z });
    for (const n of NPC_DEFS) this.keyPoints.push({ x: n.x, z: n.z });
    this.keyPoints.push(
      { x: WINDMILL_POS.x, z: WINDMILL_POS.z },
      { x: STATUE_POS.x, z: STATUE_POS.z },
      { x: BOSS_POS.x, z: BOSS_POS.z },
      { x: -38, z: -62 }, // titik awal pemain
    );

    this.buildTerrain();
    this.buildClouds();
    this.buildTreesAndRocks();
    this.buildFlowers();
    this.buildVillage();
    this.buildVillageDecor();
    this.buildNpcs();
    this.buildPiersAndBoats();
    this.buildNatureDecor();
    this.buildAmbientLife();
    this.buildRuins();
    this.buildStatue();
    this.buildWaypoints();
    this.buildChests();
    this.buildTorches();
  }

  private isClearOfKeyPoints(x: number, z: number, dist: number): boolean {
    for (const k of this.keyPoints) if (Math.hypot(x - k.x, z - k.z) < dist) return false;
    return true;
  }

  // ---------- Terrain ----------

  private buildTerrain(): void {
    const seg = 200;
    const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, seg, seg).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const sand = new THREE.Color(0xd8c694);
    const sandWet = new THREE.Color(0xbfae82);
    const grassLow = new THREE.Color(0x8bd06e);
    const grassHigh = new THREE.Color(0x4c8f56);
    const rock = new THREE.Color(0x8c8a90);
    const rockDark = new THREE.Color(0x6f6d76);
    const snow = new THREE.Color(0xe3e8f0);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const s = slopeAt(x, z).mag;
      const noise = Math.sin(x * 0.37 + z * 0.21) * 0.5 + Math.sin(x * 0.13 - z * 0.31) * 0.5;

      if (h < -0.3) {
        c.copy(sandWet).lerp(rockDark, Math.min(1, -h / 8));
      } else if (h < 1.35) {
        c.copy(sand);
      } else if (h > 56) {
        c.copy(snow);
      } else if (s > 1.05 || h > 42) {
        c.copy(rock).lerp(rockDark, Math.min(1, Math.max(0, (s - 1.0) / 1.2)));
        if (h < 46) c.lerp(grassHigh, Math.max(0, 0.5 - (h - 38) / 16));
      } else {
        c.copy(grassLow).lerp(grassHigh, Math.min(1, (h - 1.35) / 34 + noise * 0.12));
      }
      c.offsetHSL(0, 0, noise * 0.03);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrainPbr = pbrTex('terrain', 70, 70);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: false,
      map: terrainPbr.map,
      normalMap: terrainPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: terrainPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.42,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildClouds(): void {
    this.clouds = new THREE.Group();
    const rng = mulberry32(77);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xeef3fa,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.32,
      transparent: true,
      opacity: 0.9,
    });
    const geo = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const n = 3 + Math.floor(rng() * 3);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set((j - n / 2) * 7 + rng() * 3, rng() * 2, rng() * 5 - 2.5);
        m.scale.set(6 + rng() * 5, 2.2 + rng() * 1.6, 4 + rng() * 3);
        g.add(m);
      }
      g.position.set((rng() - 0.5) * 620, 92 + rng() * 46, (rng() - 0.5) * 620);
      this.clouds.add(g);
    }
    this.scene.add(this.clouds);
  }

  private makeTree(
    rng: () => number,
    trunkMat: THREE.MeshStandardMaterial,
    foliageMats: THREE.MeshStandardMaterial[],
  ): THREE.Group {
    const g = new THREE.Group();
    const trunkH = 2.6 + rng() * 1.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, trunkH, 10), trunkMat);
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const foliage = new THREE.Group();
    foliage.position.y = trunkH;
    const layers = 3;
    for (let i = 0; i < layers; i++) {
      const r = 1.9 - i * 0.42;
      const hgt = 1.9 - i * 0.25;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 10), foliageMats[i % foliageMats.length]);
      cone.position.y = i * 0.95 + hgt * 0.2;
      cone.rotation.y = rng() * Math.PI;
      cone.castShadow = true;
      cone.receiveShadow = true;
      foliage.add(cone);
    }
    g.add(foliage);
    this.treeFoliages.push({
      group: foliage,
      phase: rng() * Math.PI * 2,
      amp: 0.028 + rng() * 0.022,
    });
    return g;
  }

  private buildTreesAndRocks(): void {
    const rng = mulberry32(2024);
    const trunkMat = pbrT(0x8c6d4e, 'bark', 1, 2, { roughness: 0.92, normalScale: 0.9 });
    const foliageMats = [
      pbr(0x3f8f52, { roughness: 0.86, metalness: 0.0 }),
      pbr(0x4aa35c, { roughness: 0.84, metalness: 0.0 }),
      pbr(0x59b368, { roughness: 0.84, metalness: 0.0 }),
    ];

    let trees = 0;
    let tries = 0;
    while (trees < 62 && tries < 1500) {
      tries++;
      const x = (rng() - 0.5) * 340;
      const z = (rng() - 0.5) * 340;
      const h = terrainHeight(x, z);
      if (h < 2.0 || h > 22) continue;
      if (slopeAt(x, z).mag > 0.7) continue;
      if (Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z) < 30) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 31) continue;
      if (Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z) < 33) continue;
      if (Math.hypot(x - PLACES.mountain.x, z - PLACES.mountain.z) < 24) continue;
      if (!this.isClearOfKeyPoints(x, z, 9)) continue;
      const tree = this.makeTree(rng, trunkMat, foliageMats);
      const sc = 0.85 + rng() * 0.6;
      tree.scale.setScalar(sc);
      tree.position.set(x, h, z);
      tree.rotation.y = rng() * Math.PI * 2;
      this.scene.add(tree);
      this.colliders.push({ x, z, r: 0.45 * sc });
      trees++;
    }

    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockMats = [
      pbrT(0x9a989f, 'stone', 1, 1, { roughness: 0.9, normalScale: 0.95 }),
      pbrT(0xa9a6a8, 'stone', 1, 1, { roughness: 0.88, normalScale: 0.95 }),
      pbrT(0x86848e, 'stone', 1, 1, { roughness: 0.92, normalScale: 1.0 }),
    ];
    let rocks = 0;
    tries = 0;
    while (rocks < 26 && tries < 800) {
      tries++;
      const x = (rng() - 0.5) * 320;
      const z = (rng() - 0.5) * 320;
      const h = terrainHeight(x, z);
      if (h < 1.0 || h > 34) continue;
      if (slopeAt(x, z).mag > 0.9) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 30) continue;
      if (Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z) < 30) continue;
      if (!this.isClearOfKeyPoints(x, z, 8)) continue;
      const sc = 0.7 + rng() * 1.3;
      const rock = new THREE.Mesh(rockGeo, rockMats[rocks % 3]);
      rock.scale.set(sc * (0.9 + rng() * 0.5), sc * (0.7 + rng() * 0.5), sc * (0.9 + rng() * 0.5));
      rock.position.set(x, h + sc * 0.35, z);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.scene.add(rock);
      this.colliders.push({ x, z, r: sc * 0.85 });
      rocks++;
    }
  }

  private buildFlowers(): void {
    const rng = mulberry32(555);
    const geo = new THREE.OctahedronGeometry(0.11, 1);
    const colors = [0xfff3a8, 0xff9fc4, 0xa8d8ff, 0xffffff];
    const list: THREE.Matrix4[][] = [[], [], [], []];
    let placed = 0;
    let tries = 0;
    while (placed < 420 && tries < 3000) {
      tries++;
      const x = (rng() - 0.5) * 320;
      const z = (rng() - 0.5) * 320;
      const h = terrainHeight(x, z);
      if (h < 1.6 || h > 26) continue;
      if (slopeAt(x, z).mag > 0.5) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 24) continue;
      const m = new THREE.Matrix4().makeTranslation(x, h + 0.16, z);
      list[placed % 4].push(m);
      placed++;
    }
    for (let i = 0; i < 4; i++) {
      if (!list[i].length) continue;
      const windTime = { value: 0 };
      this.flowerWindUniforms.push(windTime);
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i],
        emissive: colors[i],
        emissiveIntensity: 0.12,
        roughness: 0.72,
        metalness: 0.0,
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = windTime;
        shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wPhase = instanceMatrix[3].x * 0.25 + instanceMatrix[3].z * 0.21;
          float wSway = sin(uWindTime * 2.4 + wPhase) * 0.045;
          transformed.x += wSway;
          transformed.z += cos(uWindTime * 1.9 + wPhase) * 0.03;`,
        );
      };
      const inst = new THREE.InstancedMesh(geo, mat, list[i].length);
      list[i].forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }
  }

  // ---------- Desa ----------

  private buildVillage(): void {
    const wallMat = pbrT(0xf2e8d4, 'plaster', 2, 1, { roughness: 0.9, normalScale: 0.7 });
    const doorMat = pbrT(0x7c593a, 'bark', 1, 1, { roughness: 0.88, normalScale: 0.85 });
    const chimMat = pbrT(0xa69c8e, 'stone', 1, 2, { roughness: 0.92, normalScale: 0.9 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x9fd7f0,
      emissive: 0xffc46b,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.25,
    });

    for (const hd of HOUSE_DEFS) {
      const y = terrainHeight(hd.x, hd.z);
      const g = new THREE.Group();
      const walls = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3, 4), wallMat);
      walls.position.y = 1.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      g.add(walls);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(3.7, 2.5, 4),
        pbrT(hd.roof, 'roof', 3, 2, { roughness: 0.82, normalScale: 0.9 }),
      );
      roof.position.y = 4.2;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      roof.receiveShadow = true;
      g.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.8, 0.12), doorMat);
      door.position.set(0, 0.9, 2.01);
      g.add(door);
      for (const wx of [-1.35, 1.35]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.1), winMat);
        win.position.set(wx, 1.95, 2.01);
        g.add(win);
      }
      // Cerobong asap.
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), chimMat);
      chim.position.set(1.2, 4.4, -0.8);
      chim.castShadow = true;
      g.add(chim);
      const cx = PLACES.village.x;
      const cz = PLACES.village.z;
      g.position.set(hd.x, y, hd.z);
      g.rotation.y = Math.atan2(cx - hd.x, cz - hd.z);
      this.scene.add(g);
      this.colliders.push({ x: hd.x, z: hd.z, r: 3.1 });
    }

    // Api unggun di tengah desa.
    const fx = -33;
    const fz = -72;
    const fy = terrainHeight(fx, fz);
    const fire = new THREE.Group();
    const fireStoneMat = pbrT(0x78767d, 'stone', 1, 1, { roughness: 0.92 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 1), fireStoneMat);
      stone.position.set(Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6);
      fire.add(stone);
    }
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10), pbrT(0x7a5636, 'bark', 1, 1));
    log1.rotation.set(0.5, 0, 0.4);
    log1.position.y = 0.2;
    fire.add(log1);
    const fireLen = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 8), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.9 }));
    fireLen.position.y = 0.7;
    fireLen.name = 'flame';
    fire.add(fireLen);
    fire.position.set(fx, fy, fz);
    this.scene.add(fire);
    this.villageFire = fire;
    this.colliders.push({ x: fx, z: fz, r: 0.8 });
  }

  // ---------- Dekorasi Desa Angin ----------

  private buildVillageDecor(): void {
    const stoneMat = pbrT(0xb2aba0, 'stone', 2, 2, { roughness: 0.9, normalScale: 0.9 });
    const stoneDarkMat = pbrT(0x8a847b, 'stone', 1, 1, { roughness: 0.92, normalScale: 0.95 });
    const woodMat = pbrT(0x8b623b, 'bark', 1, 2, { roughness: 0.88, normalScale: 0.85 });
    const woodDarkMat = pbrT(0x694729, 'bark', 1, 1, { roughness: 0.9, normalScale: 0.9 });
    const plasterMat = pbrT(0xede3cf, 'plaster', 2, 2, { roughness: 0.88, normalScale: 0.65 });
    const roofMat = pbrT(0x9e503c, 'roof', 2, 2, { roughness: 0.84, normalScale: 0.85 });
    const ironMat = pbr(0x3f4348, { roughness: 0.45, metalness: 0.7 });

    // 1. Kincir angin (Windmill) di utara alun-alun Desa Angin.
    {
      const wx = WINDMILL_POS.x;
      const wz = WINDMILL_POS.z;
      const wy = terrainHeight(wx, wz);
      const wm = new THREE.Group();

      const stoneBase = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.55, 3.8, 12), stoneMat);
      stoneBase.position.y = 1.9;
      stoneBase.castShadow = true;
      stoneBase.receiveShadow = true;
      wm.add(stoneBase);

      const upperTower = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.02, 5.2, 12), plasterMat);
      upperTower.position.y = 6.35;
      upperTower.castShadow = true;
      upperTower.receiveShadow = true;
      wm.add(upperTower);

      // Balok kayu penguat di badan kincir.
      for (const yRing of [3.85, 6.4, 8.85]) {
        const r = yRing < 4 ? 2.1 : yRing < 7 ? 1.85 : 1.62;
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.22, 12), woodDarkMat);
        ring.position.y = yRing;
        wm.add(ring);
      }

      const wmRoof = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.6, 12), roofMat);
      wmRoof.position.y = 10.2;
      wmRoof.castShadow = true;
      wm.add(wmRoof);

      const wmDoor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.0, 0.18), woodDarkMat);
      wmDoor.position.set(0, 1.0, 2.38);
      wm.add(wmDoor);

      // Poros dan 4 baling-baling kain layar yang berputar halus.
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.5, 10), woodDarkMat);
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(0, 8.0, 1.65);
      wm.add(shaft);

      const blades = new THREE.Group();
      blades.position.set(0, 8.0, 2.3);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.42, 10), ironMat);
      hub.rotation.x = Math.PI / 2;
      blades.add(hub);

      const sailMat = new THREE.MeshStandardMaterial({
        color: 0xf6ebd4,
        roughness: 0.9,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      for (let i = 0; i < 4; i++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (i * Math.PI) / 2;
        const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 5.2, 0.14), woodMat);
        spar.position.y = 2.6;
        spar.castShadow = true;
        armGroup.add(spar);

        // Rangka bilah melintang.
        for (const ry of [1.4, 2.6, 3.8, 4.9]) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.07), woodDarkMat);
          rung.position.set(0.45, ry, 0.03);
          armGroup.add(rung);
        }
        // Layar kain sedikit miring menangkap angin.
        const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 3.75), sailMat);
        sail.position.set(0.56, 3.1, 0.06);
        sail.rotation.y = 0.22;
        sail.castShadow = true;
        armGroup.add(sail);
        blades.add(armGroup);
      }
      wm.add(blades);
      this.windmillBlades = blades;

      wm.position.set(wx, wy, wz);
      wm.rotation.y = Math.atan2(PLACES.village.x - wx, PLACES.village.z - wz) + 0.15;
      this.scene.add(wm);
      this.colliders.push({ x: wx, z: wz, r: 2.55 });
    }

    // 2. 7 Lentera Desa (tiang kayu + kaca emisif malam + 4 PointLight ringan).
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffa438,
      emissiveIntensity: 0.2,
      roughness: 0.25,
      metalness: 0.05,
    });
    this.lanternGlassMat = lanternGlassMat;

    const lanternDefs: { x: number; z: number; light: boolean; rot: number }[] = [
      { x: -40.5, z: -72.5, light: true, rot: 0.4 },
      { x: -34.5, z: -76.5, light: true, rot: -1.1 },
      { x: -44.5, z: -72.0, light: false, rot: 1.5 },
      { x: -35.5, z: -67.5, light: true, rot: -2.4 },
      { x: -44.5, z: -63.0, light: false, rot: 0.7 },
      { x: -27.5, z: -71.5, light: true, rot: -1.6 },
      { x: -38.0, z: -81.0, light: false, rot: 0.0 },
    ];
    for (const ld of lanternDefs) {
      const ly = terrainHeight(ld.x, ld.z);
      const lg = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.0, 8), woodDarkMat);
      post.position.y = 1.5;
      post.castShadow = true;
      lg.add(post);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.65), woodDarkMat);
      arm.position.set(0, 2.92, 0.28);
      lg.add(arm);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), woodDarkMat);
      brace.position.set(0, 2.72, 0.16);
      brace.rotation.x = 0.78;
      lg.add(brace);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 6), ironMat);
      cap.position.set(0, 2.72, 0.54);
      lg.add(cap);

      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.3, 6), lanternGlassMat);
      glass.position.set(0, 2.5, 0.54);
      lg.add(glass);

      const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.09, 0.08, 6), ironMat);
      baseCap.position.set(0, 2.32, 0.54);
      lg.add(baseCap);

      if (ld.light) {
        const pl = new THREE.PointLight(0xffad48, 0, 14, 2);
        pl.position.set(0, 2.48, 0.54);
        pl.visible = false;
        lg.add(pl);
        this.villageLights.push(pl);
      }

      lg.position.set(ld.x, ly, ld.z);
      lg.rotation.y = ld.rot;
      this.scene.add(lg);
      this.colliders.push({ x: ld.x, z: ld.z, r: 0.25 });
    }

    // 3. Sumur batu beratap (Roofed Stone Well).
    {
      const wx = -41;
      const wz = -76;
      const wy = terrainHeight(wx, wz);
      const well = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.85, 12), stoneMat);
      rim.position.y = 0.425;
      rim.castShadow = true;
      rim.receiveShadow = true;
      well.add(rim);

      const waterDisc = new THREE.Mesh(
        new THREE.CircleGeometry(0.75, 12).rotateX(-Math.PI / 2),
        pbr(0x1f6d9e, { roughness: 0.18, metalness: 0.15 }),
      );
      waterDisc.position.y = 0.68;
      well.add(waterDisc);

      for (const sx of [-0.78, 0.78]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), woodDarkMat);
        p.position.set(sx, 1.55, 0);
        p.castShadow = true;
        well.add(p);
      }
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.65, 8), woodMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.y = 1.68;
      well.add(roller);

      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 8), woodMat);
      bucket.position.set(0, 1.15, 0);
      well.add(bucket);

      const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.15), roofMat);
      roofL.position.set(0, 2.62, 0.42);
      roofL.rotation.x = 0.48;
      roofL.castShadow = true;
      well.add(roofL);

      const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.15), roofMat);
      roofR.position.set(0, 2.62, -0.42);
      roofR.rotation.x = -0.48;
      roofR.castShadow = true;
      well.add(roofR);

      well.position.set(wx, wy, wz);
      well.rotation.y = 0.35;
      this.scene.add(well);
      this.colliders.push({ x: wx, z: wz, r: 1.15 });
    }

    // 4. Kios pasar berkanopi warna-warni (Colorful-Canopy Market Stall).
    {
      const mx = -28;
      const mz = -74;
      const my = terrainHeight(mx, mz);
      const stall = new THREE.Group();

      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.92, 1.15), woodMat);
      counter.position.y = 0.46;
      counter.castShadow = true;
      counter.receiveShadow = true;
      stall.add(counter);

      const tableTop = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 1.32), woodDarkMat);
      tableTop.position.y = 0.95;
      tableTop.castShadow = true;
      stall.add(tableTop);

      for (const sx of [-1.32, 1.32]) {
        for (const sz of [-0.52, 0.52]) {
          const postH = sz < 0 ? 2.55 : 2.25;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, postH, 0.11), woodDarkMat);
          post.position.set(sx, postH / 2, sz);
          post.castShadow = true;
          stall.add(post);
        }
      }

      // Kanopi bergaris merah-krem-emas.
      const stripeColors = [0xd6483e, 0xf7ecd2, 0xe8a838, 0xf7ecd2, 0xd6483e];
      const stripeW = 3.2 / stripeColors.length;
      for (let i = 0; i < stripeColors.length; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(stripeW, 0.08, 1.75),
          pbr(stripeColors[i], { roughness: 0.85, metalness: 0.0 }),
        );
        stripe.position.set(-1.6 + stripeW * (i + 0.5), 2.48, 0.04);
        stripe.rotation.x = 0.22;
        stripe.castShadow = true;
        stall.add(stripe);
      }

      // Keranjang buah & botol ramuan di atas meja kios.
      const goodsColors = [0xe85a4a, 0xf2c94c, 0x6fcf57, 0x56c2f0];
      for (let i = 0; i < 4; i++) {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.48), woodDarkMat);
        tray.position.set(-0.98 + i * 0.65, 1.06, 0.05);
        stall.add(tray);
        const gMat = pbr(goodsColors[i], { roughness: 0.65 });
        for (let j = 0; j < 3; j++) {
          const item = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), gMat);
          item.position.set(-1.1 + i * 0.65 + j * 0.12, 1.19, (j % 2) * 0.12 - 0.04);
          stall.add(item);
        }
      }

      stall.position.set(mx, my, mz);
      stall.rotation.y = Math.atan2(PLACES.village.x - mx, PLACES.village.z - mz);
      this.scene.add(stall);
      this.colliders.push({ x: mx, z: mz, r: 1.55 });
    }

    // 5. Pagar kayu (Wooden Fences) mengelilingi sisi desa tanpa menutup jalur masuk.
    const fenceRuns: { x1: number; z1: number; x2: number; z2: number; posts: number }[] = [
      { x1: -51.5, z1: -75.5, x2: -51.5, z2: -69.0, posts: 4 },
      { x1: -44.0, z1: -83.5, x2: -33.5, z2: -84.0, posts: 5 },
      { x1: -25.5, z1: -79.5, x2: -25.5, z2: -74.5, posts: 3 },
      { x1: -32.0, z1: -61.5, x2: -26.5, z2: -63.0, posts: 3 },
    ];
    for (const fr of fenceRuns) {
      for (let i = 0; i < fr.posts; i++) {
        const t = i / (fr.posts - 1);
        const px = fr.x1 + (fr.x2 - fr.x1) * t;
        const pz = fr.z1 + (fr.z2 - fr.z1) * t;
        const py = terrainHeight(px, pz);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.05, 6), woodDarkMat);
        post.position.set(px, py + 0.52, pz);
        post.castShadow = true;
        this.scene.add(post);
      }
      const len = Math.hypot(fr.x2 - fr.x1, fr.z2 - fr.z1);
      const mx = (fr.x1 + fr.x2) / 2;
      const mz = (fr.z1 + fr.z2) / 2;
      const my = terrainHeight(mx, mz);
      const yaw = Math.atan2(fr.x2 - fr.x1, fr.z2 - fr.z1);
      for (const ry of [0.42, 0.82]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, len), woodMat);
        rail.position.set(mx, my + ry, mz);
        rail.rotation.y = yaw;
        rail.castShadow = true;
        this.scene.add(rail);
      }
    }

    // 6. Tong & peti kayu dekoratif (Decorative Barrels & Crates).
    const barrelClusters: { x: number; z: number; rot: number }[] = [
      { x: -43.2, z: -78.8, rot: 0.3 },
      { x: -27.2, z: -77.6, rot: 1.2 },
      { x: -36.8, z: -64.6, rot: 2.1 },
      { x: -45.6, z: -67.8, rot: 0.8 },
    ];
    for (const bc of barrelClusters) {
      const by = terrainHeight(bc.x, bc.z);
      const cg = new THREE.Group();
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.78, 10), woodMat);
      barrel.position.set(0, 0.39, 0);
      barrel.castShadow = true;
      cg.add(barrel);
      for (const ry of [0.18, 0.6]) {
        const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.06, 10), ironMat);
        hoop.position.y = ry;
        cg.add(hoop);
      }
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.64, 0.68), woodDarkMat);
      crate.position.set(0.66, 0.32, 0.18);
      crate.rotation.y = 0.28;
      crate.castShadow = true;
      cg.add(crate);
      cg.position.set(bc.x, by, bc.z);
      cg.rotation.y = bc.rot;
      this.scene.add(cg);
      this.colliders.push({ x: bc.x + 0.2, z: bc.z, r: 0.72 });
    }

    // 7. Papan penunjuk arah kayu (Wooden Signpost).
    {
      const sx = -39.6;
      const sz = -64.2;
      const sy = terrainHeight(sx, sz);
      const sign = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8), woodDarkMat);
      post.position.y = 1.175;
      post.castShadow = true;
      sign.add(post);

      const boards: { y: number; rot: number }[] = [
        { y: 2.02, rot: -0.65 }, // arah Danau Barat
        { y: 1.72, rot: 1.25 }, // arah Puncak Gunung Timur
        { y: 1.42, rot: 0.2 }, // arah Reruntuhan Selatan
      ];
      for (const b of boards) {
        const bg = new THREE.Group();
        bg.position.y = b.y;
        bg.rotation.y = b.rot;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.07), woodMat);
        plank.position.x = 0.35;
        plank.castShadow = true;
        bg.add(plank);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.24, 4), woodMat);
        tip.rotation.z = -Math.PI / 2;
        tip.position.x = 0.92;
        bg.add(tip);
        sign.add(bg);
      }
      sign.position.set(sx, sy, sz);
      this.scene.add(sign);
      this.colliders.push({ x: sx, z: sz, r: 0.28 });
    }

    // 8. Batu pijakan (Stepping Stones) menuju Danau Barat, jalur selatan, dan jalur timur — InstancedMesh.
    const stoneCoords: [number, number][] = [];
    // Jalur barat-selatan menuju Pemburu Raka & Danau Barat.
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const x = -44.5 - t * 14.5 + Math.sin(t * Math.PI * 1.4) * 1.6;
      const z = -64.5 + t * 26.0;
      stoneCoords.push([x, z]);
    }
    // Jalur selatan dari pintu desa menuju arah Reruntuhan.
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const x = -38.0 + t * 6.5 + Math.sin(t * Math.PI * 2) * 1.1;
      const z = -61.5 + t * 23.0;
      stoneCoords.push([x, z]);
    }
    // Jalur timur pendek menuju Cendekiawan Mira.
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      stoneCoords.push([-32.5 + t * 8.5, -70.0 + t * 2.0]);
    }

    const stepGeo = new THREE.CylinderGeometry(0.58, 0.66, 0.12, 7);
    const stepInst = new THREE.InstancedMesh(stepGeo, stoneDarkMat, stoneCoords.length);
    stepInst.receiveShadow = true;
    const rng = mulberry32(812);
    stoneCoords.forEach(([sx, sz], idx) => {
      const sy = terrainHeight(sx, sz);
      this._dummy.position.set(sx, sy + 0.03, sz);
      this._dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      const sc = 0.78 + rng() * 0.42;
      this._dummy.scale.set(sc * (0.9 + rng() * 0.3), 1, sc * (0.85 + rng() * 0.3));
      this._dummy.updateMatrix();
      stepInst.setMatrixAt(idx, this._dummy.matrix);
    });
    stepInst.instanceMatrix.needsUpdate = true;
    this.scene.add(stepInst);
  }

  // ---------- 3 NPC Quest Terstruktur ----------

  private makeMarkerMaterial(state: Exclude<NpcMarkerState, 'none'>): THREE.SpriteMaterial {
    if (typeof document === 'undefined') {
      return new THREE.SpriteMaterial({ color: state === 'active' ? 0xc0cad6 : 0xffd84a });
    }
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    const isGold = state === 'new' || state === 'ready';
    const symbol = state === 'new' ? '!' : '?';

    // Latar cahaya radial lembut.
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 56);
    if (state === 'ready') {
      grad.addColorStop(0, 'rgba(255, 232, 110, 0.92)');
      grad.addColorStop(0.55, 'rgba(255, 196, 45, 0.42)');
      grad.addColorStop(1, 'rgba(255, 196, 45, 0)');
    } else if (state === 'new') {
      grad.addColorStop(0, 'rgba(255, 224, 96, 0.78)');
      grad.addColorStop(0.55, 'rgba(255, 184, 36, 0.3)');
      grad.addColorStop(1, 'rgba(255, 184, 36, 0)');
    } else {
      grad.addColorStop(0, 'rgba(180, 198, 220, 0.42)');
      grad.addColorStop(0.6, 'rgba(140, 158, 180, 0.16)');
      grad.addColorStop(1, 'rgba(140, 158, 180, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fill();

    // Cincin bercahaya tambahan saat quest siap diserahkan ('ready').
    if (state === 'ready') {
      ctx.strokeStyle = 'rgba(255, 240, 148, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(64, 64, 42, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.font = '900 84px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = isGold ? '#5a3500' : '#2a3340';
    ctx.strokeText(symbol, 64, 67);

    ctx.fillStyle = state === 'ready' ? '#fff08a' : state === 'new' ? '#ffd84a' : '#c8d2de';
    ctx.fillText(symbol, 64, 67);

    const texMap = new THREE.CanvasTexture(canvas);
    texMap.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({
      map: texMap,
      transparent: true,
      depthWrite: false,
    });
  }

  private buildNpcs(): void {
    this.npcMarkerMats = {
      new: this.makeMarkerMaterial('new'),
      active: this.makeMarkerMaterial('active'),
      ready: this.makeMarkerMaterial('ready'),
    };

    const skinMat = pbr(0xf3c9a2, { roughness: 0.68, metalness: 0.0 });
    const leatherMat = pbr(0x6b472b, { roughness: 0.85 });
    const goldMat = pbr(0xdcb44c, { roughness: 0.35, metalness: 0.6 });

    for (let idx = 0; idx < NPC_DEFS.length; idx++) {
      const def = NPC_DEFS[idx];
      const ny = terrainHeight(def.x, def.z);
      const group = new THREE.Group();
      const torso = new THREE.Group();
      const headGroup = new THREE.Group();
      headGroup.position.y = 1.5;
      torso.add(headGroup);
      group.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), skinMat);
      head.castShadow = true;
      headGroup.add(head);

      if (def.id === 'elder') {
        // Tetua Bima — jubah biru, selendang merah, jenggot putih, topi jerami & tongkat kayu.
        const robeMat = pbr(0x3f6f9e, { roughness: 0.86, metalness: 0.02 });
        const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.5, 1.25, 12), robeMat);
        robe.position.y = 0.625;
        robe.castShadow = true;
        torso.add(robe);
        const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.33, 0.08, 12), goldMat);
        belt.position.y = 0.8;
        torso.add(belt);
        const shawl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.37, 0.3, 12), pbr(0xd85c4a, { roughness: 0.85 }));
        shawl.position.y = 1.16;
        shawl.castShadow = true;
        torso.add(shawl);
        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.56, 10), robeMat);
          arm.position.set(sx * 0.38, 0.95, 0.06);
          arm.rotation.z = sx * 0.28;
          arm.castShadow = true;
          torso.add(arm);
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
          hand.position.set(sx * 0.47, 0.68, 0.1);
          torso.add(hand);
        }
        // Tongkat kayu tetua.
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.75, 8), leatherMat);
        staff.position.set(0.52, 0.88, 0.14);
        staff.castShadow = true;
        torso.add(staff);

        const beard = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 8), pbr(0xe8e2d6, { roughness: 0.9 }));
        beard.position.set(0, -0.14, 0.13);
        beard.rotation.x = 0.25;
        headGroup.add(beard);
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 12, 10), pbr(0x8a6a4a, { roughness: 0.82 }));
        hair.position.set(0, 0.06, -0.05);
        hair.scale.set(1, 0.75, 0.9);
        headGroup.add(hair);
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.4, 12), pbr(0xe2c56b, { roughness: 0.88 }));
        hat.position.y = 0.35;
        hat.castShadow = true;
        headGroup.add(hat);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.05, 14), pbr(0xd4b65c, { roughness: 0.88 }));
        brim.position.y = 0.18;
        headGroup.add(brim);
      } else if (def.id === 'hunter') {
        // Pemburu Raka — tunik hijau hutan, celana kulit, tabung panah, busur di punggung, topi pemburu.
        const tunicMat = pbr(0x2f6b46, { roughness: 0.86 });
        const bootMat = pbr(0x4a3322, { roughness: 0.9 });
        for (const sx of [-0.14, 0.14]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.62, 8), bootMat);
          leg.position.set(sx, 0.31, 0);
          leg.castShadow = true;
          torso.add(leg);
        }
        const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.36, 0.78, 10), tunicMat);
        tunic.position.y = 0.94;
        tunic.castShadow = true;
        torso.add(tunic);
        const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.32, 0.1, 10), leatherMat);
        belt.position.y = 0.72;
        torso.add(belt);
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.65, 0.08), pbr(0x52412e, { roughness: 0.9 }));
        cape.position.set(0, 0.95, -0.26);
        cape.rotation.x = 0.14;
        torso.add(cape);
        // Tabung panah & busur di punggung.
        const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.56, 8), leatherMat);
        quiver.position.set(0.16, 1.06, -0.3);
        quiver.rotation.z = -0.32;
        torso.add(quiver);
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 6, 14, Math.PI * 1.15), leatherMat);
        bow.position.set(-0.08, 1.02, -0.32);
        bow.rotation.z = 0.45;
        torso.add(bow);
        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.55, 8), tunicMat);
          arm.position.set(sx * 0.34, 1.0, 0.04);
          arm.rotation.z = sx * 0.22;
          arm.castShadow = true;
          torso.add(arm);
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
          hand.position.set(sx * 0.4, 0.73, 0.06);
          torso.add(hand);
        }
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 12, 10), pbr(0x36271d, { roughness: 0.85 }));
        hair.position.set(0, 0.05, -0.04);
        hair.scale.set(1, 0.8, 0.95);
        headGroup.add(hair);
        // Topi pemburu berbulu kecil.
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 10), pbr(0x2d5e3f, { roughness: 0.85 }));
        cap.position.set(0, 0.24, -0.02);
        cap.rotation.x = -0.2;
        cap.castShadow = true;
        headGroup.add(cap);
        const feather = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.08), pbr(0xe85a3a, { roughness: 0.75 }));
        feather.position.set(0.16, 0.28, -0.04);
        feather.rotation.z = -0.35;
        headGroup.add(feather);
      } else {
        // Cendekiawan Mira — jubah ungu-krem berhias emas, topi cendekiawan, dan buku kuno bercahaya.
        const robeMat = pbr(0x5b4488, { roughness: 0.84 });
        const trimMat = pbr(0xf0e4c8, { roughness: 0.86 });
        const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.48, 1.26, 12), robeMat);
        robe.position.y = 0.63;
        robe.castShadow = true;
        torso.add(robe);
        const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.05, 0.08), trimMat);
        tabard.position.set(0, 0.68, 0.26);
        tabard.rotation.x = -0.14;
        torso.add(tabard);
        const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.09, 12), goldMat);
        sash.position.y = 0.82;
        torso.add(sash);
        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.065, 0.54, 10), robeMat);
          arm.position.set(sx * 0.34, 0.96, sx > 0 ? 0.14 : 0.04);
          arm.rotation.z = sx * 0.24;
          if (sx > 0) arm.rotation.x = -0.55;
          arm.castShadow = true;
          torso.add(arm);
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), skinMat);
          hand.position.set(sx * 0.38, sx > 0 ? 0.82 : 0.7, sx > 0 ? 0.34 : 0.06);
          torso.add(hand);
        }
        // Buku kuno terbuka di tangan kanan.
        const bookCover = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.24), pbr(0x3a2858, { roughness: 0.7 }));
        bookCover.position.set(0.26, 0.84, 0.42);
        bookCover.rotation.set(0.35, -0.3, 0.1);
        torso.add(bookCover);
        const pages = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.04, 0.2),
          new THREE.MeshStandardMaterial({ color: 0xfef8e6, emissive: 0x62d9ff, emissiveIntensity: 0.45, roughness: 0.6 }),
        );
        pages.position.set(0.26, 0.87, 0.42);
        pages.rotation.set(0.35, -0.3, 0.1);
        torso.add(pages);

        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), pbr(0x2d2438, { roughness: 0.78 }));
        hair.position.set(0, 0.02, -0.06);
        hair.scale.set(1.02, 1.05, 0.95);
        headGroup.add(hair);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.04, 14), robeMat);
        brim.position.y = 0.17;
        headGroup.add(brim);
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.46, 12), robeMat);
        hat.position.set(0, 0.4, -0.03);
        hat.rotation.x = -0.14;
        hat.castShadow = true;
        headGroup.add(hat);
        const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 12), goldMat);
        hatBand.position.y = 0.21;
        headGroup.add(hatBand);
      }

      // Marker 3D melayang di atas kepala NPC.
      const markerBaseY = 2.48;
      const markerSprite = new THREE.Sprite(this.npcMarkerMats.new);
      markerSprite.position.set(0, markerBaseY, 0);
      markerSprite.scale.set(0.74, 0.74, 1);
      group.add(markerSprite);

      group.position.set(def.x, ny, def.z);
      group.rotation.y = Math.atan2(def.faceX - def.x, def.faceZ - def.z);
      this.scene.add(group);
      this.colliders.push({ x: def.x, z: def.z, r: 0.6 });

      const npcEntry: WorldNpc = {
        id: def.id,
        name: def.name,
        role: def.role,
        pos: new THREE.Vector3(def.x, ny, def.z),
        group,
        markerSprite,
        markerState: 'new',
      };
      this.npcs.push(npcEntry);
      this.npcAnims.push({
        torso,
        head: headGroup,
        marker: markerSprite,
        markerBaseY,
        phase: idx * 2.1,
      });
      if (def.id === 'elder') {
        this.npcMesh = group;
        this.npcPos.copy(npcEntry.pos);
      }
    }
  }

  // ---------- Dermaga & Perahu (Danau Barat & Pantai Selatan) ----------

  private buildPiersAndBoats(): void {
    const plankMat = pbrT(0x8e6641, 'bark', 2, 1, { roughness: 0.88, normalScale: 0.85 });
    const pilingMat = pbrT(0x63452a, 'bark', 1, 2, { roughness: 0.92, normalScale: 0.9 });
    const hullMat = pbrT(0x9a6338, 'bark', 2, 1, { roughness: 0.82, normalScale: 0.8 });
    const trimMat = pbr(0xd4b678, { roughness: 0.8 });

    const makePier = (sx: number, sz: number, dirX: number, dirZ: number, length: number): void => {
      const lenNorm = Math.hypot(dirX, dirZ) || 1;
      const dx = dirX / lenNorm;
      const dz = dirZ / lenNorm;
      const yaw = Math.atan2(dx, dz);
      const deckY = WATER_LEVEL + 0.78;
      const pier = new THREE.Group();

      // Tiang pancang kayu menancap ke dasar air.
      const pairs = Math.max(3, Math.floor(length / 2.2) + 1);
      for (let i = 0; i < pairs; i++) {
        const dist = (i / (pairs - 1)) * length;
        for (const side of [-0.95, 0.95]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.4, 8), pilingMat);
          piling.position.set(side, deckY - 1.9, dist);
          piling.castShadow = true;
          pier.add(piling);
        }
      }
      // Balok memanjang & papan dek.
      for (const side of [-0.88, 0.88]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, length + 0.4), pilingMat);
        beam.position.set(side, deckY - 0.12, length / 2);
        pier.add(beam);
      }
      const plankCount = Math.floor(length / 0.46);
      for (let i = 0; i < plankCount; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.1, 0.38), plankMat);
        plank.position.set(0, deckY, i * 0.46 + 0.2);
        plank.castShadow = true;
        plank.receiveShadow = true;
        pier.add(plank);
      }
      // Tonggak tambat tali di ujung dermaga.
      for (const side of [-0.92, 0.92]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.65, 8), pilingMat);
        bollard.position.set(side, deckY + 0.32, length - 0.25);
        pier.add(bollard);
      }

      pier.position.set(sx, 0, sz);
      pier.rotation.y = yaw;
      this.scene.add(pier);
    };

    const makeBoat = (x: number, z: number, rotY: number, phase: number): void => {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 2.7), hullMat);
      hull.position.y = 0.08;
      hull.castShadow = true;
      boat.add(hull);
      // Haluan & buritan meruncing.
      for (const sz of [-1, 1]) {
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.85, 4), hullMat);
        nose.rotation.x = sz > 0 ? Math.PI / 2 : -Math.PI / 2;
        nose.rotation.y = Math.PI / 4;
        nose.scale.set(1.0, 1.0, 0.42);
        nose.position.set(0, 0.1, sz * 1.65);
        boat.add(nose);
      }
      // Bangku & dayung kayu.
      for (const bz of [-0.55, 0.55]) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 0.28), trimMat);
        bench.position.set(0, 0.28, bz);
        boat.add(bench);
      }
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), trimMat);
      oar.rotation.x = Math.PI / 2;
      oar.rotation.z = 0.16;
      oar.position.set(0.32, 0.36, 0.05);
      boat.add(oar);

      const baseY = WATER_LEVEL + 0.02;
      boat.position.set(x, baseY, z);
      boat.rotation.y = rotY;
      this.scene.add(boat);
      this.boats.push({ group: boat, baseY, baseRotY: rotY, phase });
    };

    // Dermaga & perahu di tepi timur Danau Barat (dekat titik teleport Tepi Danau).
    makePier(-59.2, 42.0, -1, 0, 7.8);
    makeBoat(-65.8, 45.2, 0.45, 0.6);

    // Dermaga & perahu di Pantai Selatan.
    makePier(114.2, 124.2, 1, 1, 8.6);
    makeBoat(118.2, 132.4, 2.35, 2.4);
  }

  // ---------- Semak, Jamur Bercahaya Malam, & Gugus Kristal (InstancedMesh) ----------

  private buildNatureDecor(): void {
    const rng = mulberry32(4099);

    // 1. Semak rimbun (Bushes) — 1 InstancedMesh (2 gumpalan per semak).
    const bushGeo = new THREE.IcosahedronGeometry(0.62, 1);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
    });
    const bushTransforms: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const bushPalette = [new THREE.Color(0x3a8448), new THREE.Color(0x499a56), new THREE.Color(0x55a85f)];
    let bushes = 0;
    let tries = 0;
    while (bushes < 110 && tries < 2200) {
      tries++;
      const x = (rng() - 0.5) * 330;
      const z = (rng() - 0.5) * 330;
      const h = terrainHeight(x, z);
      if (h < 1.6 || h > 24) continue;
      if (slopeAt(x, z).mag > 0.68) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 20) continue;
      if (Math.hypot(x - PLACES.ruins.x, z - PLACES.ruins.z) < 20) continue;
      if (Math.hypot(x - PLACES.lake.x, z - PLACES.lake.z) < 24) continue;
      if (!this.isClearOfKeyPoints(x, z, 5.5)) continue;

      const baseScale = 0.72 + rng() * 0.78;
      const col = bushPalette[bushes % bushPalette.length];
      for (let lobe = 0; lobe < 2; lobe++) {
        const ox = lobe === 0 ? 0 : (rng() - 0.5) * 0.65 * baseScale;
        const oz = lobe === 0 ? 0 : (rng() - 0.5) * 0.65 * baseScale;
        const sc = lobe === 0 ? baseScale : baseScale * (0.65 + rng() * 0.25);
        this._dummy.position.set(x + ox, h + sc * 0.36, z + oz);
        this._dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
        this._dummy.scale.set(sc * 1.15, sc * 0.78, sc * 1.05);
        this._dummy.updateMatrix();
        bushTransforms.push({ m: this._dummy.matrix.clone(), c: col });
      }
      bushes++;
    }
    if (bushTransforms.length > 0) {
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushTransforms.length);
      bushInst.receiveShadow = true;
      bushTransforms.forEach((b, i) => {
        bushInst.setMatrixAt(i, b.m);
        bushInst.setColorAt(i, b.c);
      });
      bushInst.instanceMatrix.needsUpdate = true;
      if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
      this.scene.add(bushInst);
    }

    // 2. Jamur bercahaya malam (Night-glowing Mushrooms) — 2 InstancedMesh (batang + tudung).
    const stemGeo = new THREE.CylinderGeometry(0.055, 0.085, 0.34, 6);
    const stemMat = pbr(0xe8e2d0, { roughness: 0.85 });
    const capGeo = new THREE.ConeGeometry(0.24, 0.19, 7);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x62f0d4,
      emissive: 0x2de8c8,
      emissiveIntensity: 0.2,
      roughness: 0.45,
      metalness: 0.05,
    });
    this.mushroomCapMat = capMat;

    const mushCoords: { x: number; y: number; z: number; sc: number; tiltX: number; tiltZ: number; col: THREE.Color }[] = [];
    const mushPalette = [new THREE.Color(0x5ef2d6), new THREE.Color(0x7cc8ff), new THREE.Color(0xb692ff)];
    tries = 0;
    while (mushCoords.length < 86 && tries < 2200) {
      tries++;
      // Sebagian tersebar di tepi danau & hutan, sebagian di seluruh padang.
      let x: number;
      let z: number;
      if (mushCoords.length < 30) {
        const ang = rng() * Math.PI * 2;
        const rad = 24 + rng() * 20;
        x = PLACES.lake.x + Math.cos(ang) * rad;
        z = PLACES.lake.z + Math.sin(ang) * rad;
      } else {
        x = (rng() - 0.5) * 310;
        z = (rng() - 0.5) * 310;
      }
      const h = terrainHeight(x, z);
      if (h < 1.1 || h > 22) continue;
      if (slopeAt(x, z).mag > 0.72) continue;
      if (Math.hypot(x - PLACES.village.x, z - PLACES.village.z) < 17) continue;
      if (!this.isClearOfKeyPoints(x, z, 4.5)) continue;
      mushCoords.push({
        x,
        y: h,
        z,
        sc: 0.75 + rng() * 0.95,
        tiltX: (rng() - 0.5) * 0.26,
        tiltZ: (rng() - 0.5) * 0.26,
        col: mushPalette[mushCoords.length % mushPalette.length],
      });
    }
    if (mushCoords.length > 0) {
      const stemInst = new THREE.InstancedMesh(stemGeo, stemMat, mushCoords.length);
      const capInst = new THREE.InstancedMesh(capGeo, capMat, mushCoords.length);
      mushCoords.forEach((m, i) => {
        this._dummy.position.set(m.x, m.y + 0.15 * m.sc, m.z);
        this._dummy.rotation.set(m.tiltX, i * 1.1, m.tiltZ);
        this._dummy.scale.setScalar(m.sc);
        this._dummy.updateMatrix();
        stemInst.setMatrixAt(i, this._dummy.matrix);

        this._dummy.position.set(m.x, m.y + 0.34 * m.sc, m.z);
        this._dummy.updateMatrix();
        capInst.setMatrixAt(i, this._dummy.matrix);
        capInst.setColorAt(i, m.col);
      });
      stemInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
      this.scene.add(stemInst);
      this.scene.add(capInst);
    }

    // 3. Gugus kristal di lereng gunung & sekitar Reruntuhan — 1 InstancedMesh.
    const crystalGeo = new THREE.CylinderGeometry(0.02, 0.24, 1.35, 5);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xa2e6ff,
      emissive: 0x45b8f0,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.25,
    });
    this.crystalMat = crystalMat;

    const shardTransforms: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const crystalPalette = [new THREE.Color(0x88e6ff), new THREE.Color(0x74c2ff), new THREE.Color(0xbfa0ff)];
    const addCluster = (cx: number, cy: number, cz: number, colorIdx: number) => {
      const shards = 3;
      const col = crystalPalette[colorIdx % crystalPalette.length];
      for (let s = 0; s < shards; s++) {
        const ang = (s / shards) * Math.PI * 2 + rng() * 0.7;
        const sc = (s === 0 ? 1.05 : 0.65) + rng() * 0.45;
        this._dummy.position.set(cx + Math.cos(ang) * 0.28, cy + sc * 0.48, cz + Math.sin(ang) * 0.28);
        this._dummy.rotation.set(Math.sin(ang) * (0.22 + rng() * 0.28), rng() * Math.PI, -Math.cos(ang) * (0.22 + rng() * 0.28));
        this._dummy.scale.set(sc * 0.85, sc * 1.15, sc * 0.85);
        this._dummy.updateMatrix();
        shardTransforms.push({ m: this._dummy.matrix.clone(), c: col });
      }
    };

    // Lereng gunung.
    let cClusters = 0;
    tries = 0;
    while (cClusters < 28 && tries < 900) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const rad = 16 + rng() * 44;
      const x = PLACES.mountain.x + Math.cos(ang) * rad;
      const z = PLACES.mountain.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h < 14 || h > 54) continue;
      if (!this.isClearOfKeyPoints(x, z, 6.0)) continue;
      addCluster(x, h, z, cClusters);
      cClusters++;
    }
    // Lereng & sekeliling Reruntuhan Boss.
    let rClusters = 0;
    tries = 0;
    while (rClusters < 16 && tries < 600) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const rad = 20 + rng() * 18;
      const x = PLACES.ruins.x + Math.cos(ang) * rad;
      const z = PLACES.ruins.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h < 2.2) continue;
      if (!this.isClearOfKeyPoints(x, z, 6.5)) continue;
      addCluster(x, h, z, rClusters + 1);
      rClusters++;
    }

    if (shardTransforms.length > 0) {
      const crystalInst = new THREE.InstancedMesh(crystalGeo, crystalMat, shardTransforms.length);
      shardTransforms.forEach((s, i) => {
        crystalInst.setMatrixAt(i, s.m);
        crystalInst.setColorAt(i, s.c);
      });
      crystalInst.instanceMatrix.needsUpdate = true;
      if (crystalInst.instanceColor) crystalInst.instanceColor.needsUpdate = true;
      this.scene.add(crystalInst);
    }
  }

  // ---------- Kehidupan Sekitar (Kupu-kupu, Kunang-kunang, 5 Burung) ----------

  private buildAmbientLife(): void {
    const rng = mulberry32(6123);

    // 1. Kupu-kupu siang (2 InstancedMesh: sayap kiri & sayap kanan).
    const butterflyCount = 22;
    const leftWingGeo = new THREE.PlaneGeometry(0.18, 0.14).rotateX(-Math.PI / 2).translate(-0.09, 0, 0);
    const rightWingGeo = new THREE.PlaneGeometry(0.18, 0.14).rotateX(-Math.PI / 2).translate(0.09, 0, 0);
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.butterflyLeft = new THREE.InstancedMesh(leftWingGeo, wingMat, butterflyCount);
    this.butterflyRight = new THREE.InstancedMesh(rightWingGeo, wingMat, butterflyCount);
    this.butterflyLeft.frustumCulled = false;
    this.butterflyRight.frustumCulled = false;

    const bfPalette = [
      new THREE.Color(0xffe04a),
      new THREE.Color(0x6ad8ff),
      new THREE.Color(0xff84ba),
      new THREE.Color(0xffa43c),
      new THREE.Color(0xd29aff),
    ];
    for (let i = 0; i < butterflyCount; i++) {
      // Fokus di sekitar Desa Angin & padang bunga sekitar.
      const aroundVillage = i < 12;
      const cx = aroundVillage ? PLACES.village.x + (rng() - 0.5) * 42 : (rng() - 0.5) * 140;
      const cz = aroundVillage ? PLACES.village.z + (rng() - 0.5) * 42 : (rng() - 0.5) * 140;
      const baseH = Math.max(1.8, terrainHeight(cx, cz));
      this.butterflies.push({
        cx,
        cy: baseH + 1.1 + rng() * 1.6,
        cz,
        rx: 2.2 + rng() * 3.8,
        rz: 2.2 + rng() * 3.8,
        speed: 0.55 + rng() * 0.55,
        flapSpeed: 13 + rng() * 6,
        phase: rng() * Math.PI * 2,
      });
      const col = bfPalette[i % bfPalette.length];
      this.butterflyLeft.setColorAt(i, col);
      this.butterflyRight.setColorAt(i, col);
    }
    if (this.butterflyLeft.instanceColor) this.butterflyLeft.instanceColor.needsUpdate = true;
    if (this.butterflyRight.instanceColor) this.butterflyRight.instanceColor.needsUpdate = true;
    this.scene.add(this.butterflyLeft);
    this.scene.add(this.butterflyRight);

    // 2. Kunang-kunang malam (1 InstancedMesh berkedip kuning-hijau hangat).
    const fireflyCount = 34;
    const ffGeo = new THREE.OctahedronGeometry(0.068, 0);
    const ffMat = new THREE.MeshBasicMaterial({
      color: 0xdfff68,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyInst = new THREE.InstancedMesh(ffGeo, ffMat, fireflyCount);
    this.fireflyInst.frustumCulled = false;
    for (let i = 0; i < fireflyCount; i++) {
      let cx: number;
      let cz: number;
      if (i < 16) {
        cx = PLACES.village.x + (rng() - 0.5) * 44;
        cz = PLACES.village.z + (rng() - 0.5) * 44;
      } else if (i < 25) {
        const ang = rng() * Math.PI * 2;
        const rad = 22 + rng() * 18;
        cx = PLACES.lake.x + Math.cos(ang) * rad;
        cz = PLACES.lake.z + Math.sin(ang) * rad;
      } else {
        cx = (rng() - 0.5) * 140;
        cz = (rng() - 0.5) * 140;
      }
      const baseH = Math.max(1.2, terrainHeight(cx, cz));
      this.fireflies.push({
        cx,
        cy: baseH + 0.8 + rng() * 2.2,
        cz,
        ampX: 1.4 + rng() * 2.2,
        ampY: 0.4 + rng() * 0.7,
        ampZ: 1.4 + rng() * 2.2,
        speed: 0.4 + rng() * 0.5,
        blinkSpeed: 2.2 + rng() * 2.8,
        phase: rng() * Math.PI * 2,
      });
    }
    this.scene.add(this.fireflyInst);

    // 3. 5 Burung pulau melingkar tinggi di langit dengan kepakan sayap sederhana.
    const birdBodyMat = pbr(0xf5f5f2, { roughness: 0.75 });
    const birdWingMat = pbr(0xd8e0ea, { roughness: 0.78 });
    const birdTipMat = pbr(0x3a4252, { roughness: 0.8 });
    const birdDefs = [
      { cx: -32, cz: -66, radius: 42, y: 40, speed: 0.24, dir: 1 },
      { cx: -70, cz: 32, radius: 48, y: 45, speed: 0.21, dir: -1 },
      { cx: 10, cz: 0, radius: 58, y: 50, speed: 0.19, dir: 1 },
      { cx: 56, cz: -38, radius: 46, y: 56, speed: 0.22, dir: -1 },
      { cx: 24, cz: 102, radius: 44, y: 43, speed: 0.23, dir: 1 },
    ];
    for (let i = 0; i < birdDefs.length; i++) {
      const bd = birdDefs[i];
      const bg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.05, 6), birdBodyMat);
      body.rotation.x = Math.PI / 2;
      bg.add(body);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.34), birdTipMat);
      tail.position.set(0, 0, -0.58);
      bg.add(tail);

      const wingL = new THREE.Group();
      wingL.position.set(-0.1, 0.02, 0.05);
      const wLMesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.34), birdWingMat);
      wLMesh.position.x = -0.52;
      wingL.add(wLMesh);
      const wLTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.22), birdTipMat);
      wLTip.position.set(-1.14, 0, -0.05);
      wingL.add(wLTip);
      bg.add(wingL);

      const wingR = new THREE.Group();
      wingR.position.set(0.1, 0.02, 0.05);
      const wRMesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.34), birdWingMat);
      wRMesh.position.x = 0.52;
      wingR.add(wRMesh);
      const wRTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.22), birdTipMat);
      wRTip.position.set(1.14, 0, -0.05);
      wingR.add(wRTip);
      bg.add(wingR);

      bg.scale.setScalar(1.25);
      this.scene.add(bg);
      this.birds.push({
        group: bg,
        wingL,
        wingR,
        cx: bd.cx,
        cz: bd.cz,
        radius: bd.radius,
        y: bd.y,
        speed: bd.speed,
        phase: i * 1.35,
        dir: bd.dir,
      });
    }
  }

  villageFire!: THREE.Group;
  npcMesh!: THREE.Group;

  // ---------- Reruntuhan ----------

  private buildRuins(): void {
    const cx = PLACES.ruins.x;
    const cz = PLACES.ruins.z;
    const cy = RUINS_Y;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(12, 32).rotateX(-Math.PI / 2),
      pbrT(0xa8a196, 'stone', 4, 4, { roughness: 0.92, normalScale: 0.9 }),
    );
    floor.position.set(cx, cy + 0.07, cz);
    floor.receiveShadow = true;
    this.scene.add(floor);
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(5.2, 5.9, 32).rotateX(-Math.PI / 2),
      pbrT(0x888176, 'stone', 3, 1, { roughness: 0.9, normalScale: 0.85 }),
    );
    inner.position.set(cx, cy + 0.09, cz);
    inner.receiveShadow = true;
    this.scene.add(inner);

    const heights = [5.6, 2.8, 6.2, 2.0, 5.2, 3.3, 6.0, 2.4];
    const mat = pbrT(0xc2bcb0, 'stone', 2, 2, { roughness: 0.9, normalScale: 0.95 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(a) * 14.5;
      const pz = cz + Math.sin(a) * 14.5;
      const h = heights[i];
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.86, h, 12), mat);
      pillar.position.set(px, cy + h / 2, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      pillar.rotation.y = i;
      this.scene.add(pillar);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 1.9), mat);
      cap.position.set(px, cy + h + 0.15, pz);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.scene.add(cap);
      this.colliders.push({ x: px, z: pz, r: 1.05 });
    }

    // Gerbang Batu Kuno & 2 anglo api menyala di pintu masuk Reruntuhan Boss.
    const gateDarkMat = pbrT(0x9b9488, 'stone', 2, 2, { roughness: 0.92, normalScale: 0.95 });
    for (const sx of [-3.4, 3.4]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 2.3), gateDarkMat);
      base.position.set(cx + sx, cy + 0.45, cz - 17.5);
      base.castShadow = true;
      base.receiveShadow = true;
      this.scene.add(base);

      const p = new THREE.Mesh(new THREE.BoxGeometry(1.65, 7.2, 1.65), mat);
      p.position.set(cx + sx, cy + 4.05, cz - 17.5);
      p.castShadow = true;
      p.receiveShadow = true;
      this.scene.add(p);

      const capital = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.6, 2.15), gateDarkMat);
      capital.position.set(cx + sx, cy + 7.6, cz - 17.5);
      capital.castShadow = true;
      this.scene.add(capital);

      this.colliders.push({ x: cx + sx, z: cz - 17.5, r: 1.25 });
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.25, 1.9), mat);
    lintel.position.set(cx, cy + 8.35, cz - 17.5);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    this.scene.add(lintel);

    const pediment = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.75, 1.5), gateDarkMat);
    pediment.position.set(cx, cy + 9.2, cz - 17.5);
    pediment.castShadow = true;
    this.scene.add(pediment);

    const runeMat = new THREE.MeshStandardMaterial({
      color: 0xffc66e,
      emissive: 0xff842b,
      emissiveIntensity: 0.7,
      roughness: 0.35,
      metalness: 0.15,
    });
    this.ruinsRuneMat = runeMat;
    const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), runeMat);
    keystone.position.set(cx, cy + 8.35, cz - 18.5);
    this.scene.add(keystone);

    // 2 anglo api menyala mengapit gerbang batu kuno.
    const brazierBowlMat = pbr(0x3f3c3a, { metalness: 0.7, roughness: 0.4 });
    for (const sx of [-5.4, 5.4]) {
      const bx = cx + sx;
      const bz = cz - 18.8;
      const by = terrainHeight(bx, bz);
      const bg = new THREE.Group();

      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.65, 1.35, 8), gateDarkMat);
      ped.position.y = 0.675;
      ped.castShadow = true;
      ped.receiveShadow = true;
      bg.add(ped);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.42, 0.48, 10), brazierBowlMat);
      bowl.position.y = 1.55;
      bowl.castShadow = true;
      bg.add(bowl);

      const fOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 1.15, 7),
        new THREE.MeshBasicMaterial({ color: 0xff7426, transparent: true, opacity: 0.9 }),
      );
      fOuter.position.y = 2.25;
      bg.add(fOuter);
      this.ruinsBrazierFlames.push(fOuter);

      const fInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.72, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe47c, transparent: true, opacity: 0.95 }),
      );
      fInner.position.y = 2.12;
      bg.add(fInner);
      this.ruinsBrazierFlames.push(fInner);

      const light = new THREE.PointLight(0xff8e36, 12, 16, 2);
      light.position.set(0, 2.45, 0);
      bg.add(light);
      this.ruinsBrazierLights.push(light);

      bg.position.set(bx, by, bz);
      this.scene.add(bg);
      this.colliders.push({ x: bx, z: bz, r: 0.75 });
    }

    // Balok batu tumbang.
    const blockMat = pbrT(0xb0aaa0, 'stone', 1, 1, { roughness: 0.92, normalScale: 0.95 });
    for (const [bx, bz, rot] of [
      [cx - 10, cz + 9, 0.6],
      [cx + 11, cz - 8, 1.9],
      [cx + 7, cz + 12, 2.7],
    ] as [number, number, number][]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.2), blockMat);
      blk.position.set(bx, cy + 0.5, bz);
      blk.rotation.y = rot;
      blk.castShadow = true;
      blk.receiveShadow = true;
      this.scene.add(blk);
      this.colliders.push({ x: bx, z: bz, r: 1.5 });
    }
  }

  // ---------- Patung puncak ----------

  private buildStatue(): void {
    const y = terrainHeight(STATUE_POS.x, STATUE_POS.z);
    const g = new THREE.Group();
    const stone = pbrT(0xdcd9d2, 'stone', 2, 2, { roughness: 0.85, normalScale: 0.75 });
    const stoneDark = pbrT(0xbab6ad, 'stone', 2, 2, { roughness: 0.88, normalScale: 0.8 });
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.6, 12), stoneDark);
    base1.position.y = 0.3;
    base1.receiveShadow = true;
    g.add(base1);
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 0.7, 12), stone);
    base2.position.y = 0.95;
    base2.receiveShadow = true;
    g.add(base2);
    // Badan patung.
    const robe = new THREE.Mesh(new THREE.ConeGeometry(1.25, 4.2, 12), stone);
    robe.position.y = 3.3;
    robe.castShadow = true;
    g.add(robe);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 0.8), stone);
    chest.position.y = 5.0;
    chest.castShadow = true;
    g.add(chest);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 12), stone);
    head.position.y = 6.1;
    head.castShadow = true;
    g.add(head);
    // Sayap.
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 1.5), stoneDark);
      wing.position.set(sx * 0.95, 5.0, -0.5);
      wing.rotation.z = sx * 0.42;
      wing.rotation.x = 0.25;
      wing.castShadow = true;
      g.add(wing);
    }
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0x9fefff,
        emissive: 0x35b6e0,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.2,
      }),
    );
    core.position.set(0, 4.6, 0.55);
    g.add(core);
    this.statueCore = core;
    g.position.set(STATUE_POS.x, y, STATUE_POS.z);
    this.scene.add(g);
    this.colliders.push({ x: STATUE_POS.x, z: STATUE_POS.z, r: 2.9 });
  }

  statueCore!: THREE.Mesh;

  // ---------- Titik teleport ----------

  private buildWaypoints(): void {
    const baseMat = pbrT(0x9a968f, 'stone', 1, 1, { roughness: 0.88, normalScale: 0.85 });
    const colMat = pbrT(0xb5b0a6, 'stone', 1, 1, { roughness: 0.86, normalScale: 0.85 });
    for (const wd of WAYPOINT_DEFS) {
      const y = terrainHeight(wd.x, wd.z);
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 0.45, 12), baseMat);
      base.position.y = 0.22;
      base.receiveShadow = true;
      g.add(base);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.55), colMat);
      col.position.y = 0.95;
      col.castShadow = true;
      g.add(col);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x8fa3b8,
        emissive: 0x000000,
        emissiveIntensity: 1.1,
        roughness: 0.15,
        metalness: 0.2,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
      crystal.scale.set(1, 1.9, 1);
      crystal.position.y = 2.6;
      crystal.castShadow = true;
      g.add(crystal);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x6fe4ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.3, 32).rotateX(-Math.PI / 2), ringMat);
      ring.position.y = 0.5;
      ring.visible = false;
      g.add(ring);
      g.position.set(wd.x, y, wd.z);
      this.scene.add(g);
      this.colliders.push({ x: wd.x, z: wd.z, r: 1.3 });
      this.waypoints.push({
        id: wd.id,
        name: wd.name,
        pos: new THREE.Vector3(wd.x, y, wd.z),
        active: false,
        group: g,
        crystal,
        crystalMat,
        ringMat,
        ring,
      });
    }
  }

  // ---------- Peti ----------

  private makeChest(id: string, x: number, z: number, big: boolean, locked: boolean): Chest {
    const y = terrainHeight(x, z);
    const g = new THREE.Group();
    const scale = big ? 1.5 : 1;
    const wood = pbrT(0x966638, 'bark', 1, 1, { roughness: 0.82, normalScale: 0.8 });
    const woodDark = pbrT(0x784e26, 'bark', 1, 1, { roughness: 0.84, normalScale: 0.8 });
    const gold = pbr(0xeec052, { metalness: 0.85, roughness: 0.28 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.65), wood);
    base.position.y = 0.275;
    base.castShadow = true;
    g.add(base);
    for (const bx of [-0.36, 0.36]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.57, 0.68), gold);
      band.position.set(bx, 0.28, 0);
      g.add(band);
    }
    const lid = new THREE.Group();
    lid.position.set(0, 0.55, -0.32);
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.24, 0.67), woodDark);
    lidMesh.position.set(0, 0.12, 0.33);
    lidMesh.castShadow = true;
    lid.add(lidMesh);
    for (const bx of [-0.36, 0.36]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.7), gold);
      band.position.set(bx, 0.12, 0.33);
      lid.add(band);
    }
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), gold);
    latch.position.set(0, 0.02, 0.68);
    lid.add(latch);
    g.add(lid);
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd86b, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.y = 0.04;
    g.add(glow);
    g.scale.setScalar(scale);
    g.position.set(x, y, z);
    g.rotation.y = (Math.sin(x * 3.1 + z * 1.7) * 0.5) + 0.3;
    this.scene.add(g);
    return { id, pos: new THREE.Vector3(x, y, z), opened: false, locked, big, group: g, lid, openT: 0, glow };
  }

  private buildChests(): void {
    for (const cd of CHEST_DEFS) this.chests.push(this.makeChest(cd.id, cd.x, cd.z, false, false));
    for (let i = 0; i < PUZZLE_DEFS.length; i++) {
      const p = PUZZLE_DEFS[i];
      this.chests.push(this.makeChest('p' + (i + 1), p.x, p.z, true, true));
    }
  }

  // ---------- Obor teka-teki ----------

  private buildTorches(): void {
    const postMat = pbrT(0x96938c, 'stone', 1, 2, { roughness: 0.9, normalScale: 0.9 });
    const bowlMat = pbr(0x4d4a47, { metalness: 0.65, roughness: 0.42 });
    for (let pi = 0; pi < PUZZLE_DEFS.length; pi++) {
      const p = PUZZLE_DEFS[pi];
      // Peti besar ada di tengah, obor mengelilingi dengan jari-jari 6.
      const r = 6;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + pi * 0.7;
        const x = p.x + Math.cos(a) * r;
        const z = p.z + Math.sin(a) * r;
        const y = terrainHeight(x, z);
        const g = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 1.7, 10), postMat);
        post.position.y = 0.85;
        post.castShadow = true;
        g.add(post);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.32, 0.4, 12), bowlMat);
        bowl.position.y = 1.85;
        g.add(bowl);
        const flames: THREE.Mesh[] = [];
        const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.92 }));
        f1.position.y = 2.4;
        const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.95 }));
        f2.position.y = 2.3;
        for (const f of [f1, f2]) {
          f.visible = false;
          g.add(f);
          flames.push(f);
        }
        const light = new THREE.PointLight(0xff9a4a, 22, 14, 2);
        light.position.set(0, 2.6, 0);
        light.visible = false;
        g.add(light);
        g.position.set(x, y, z);
        this.scene.add(g);
        this.colliders.push({ x, z, r: 0.55 });
        this.torches.push({ id: `p${pi + 1}t${i}`, puzzle: pi, pos: new THREE.Vector3(x, y, z), lit: false, group: g, flames, light });
      }
    }
  }

  // ---------- Interaksi ----------

  nearWaypoint(pos: THREE.Vector3, range = 3.6): Waypoint | null {
    let best: Waypoint | null = null;
    let bd = range;
    for (const w of this.waypoints) {
      const d = Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best;
  }

  nearNpc(pos: THREE.Vector3, radius = 3.2): WorldNpc | null {
    let best: WorldNpc | null = null;
    let bd = radius;
    for (const n of this.npcs) {
      const d = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  setNpcMarker(id: string, state: NpcMarkerState): void {
    const npc = this.npcs.find((n) => n.id === id);
    if (!npc) return;
    npc.markerState = state;
    if (state === 'none') {
      npc.markerSprite.visible = false;
    } else {
      npc.markerSprite.material = this.npcMarkerMats[state];
      npc.markerSprite.visible = true;
    }
  }

  /** Mengaktifkan titik teleport yang disentuh. */
  activateWaypoints(pos: THREE.Vector3): Waypoint | null {
    for (const w of this.waypoints) {
      if (w.active) continue;
      if (Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) < 2.6) {
        w.active = true;
        w.crystalMat.color.setHex(0x9fefff);
        w.crystalMat.emissive.setHex(0x2fa9d6);
        w.ring.visible = true;
        return w;
      }
    }
    return null;
  }

  /** Membuka peti yang didekati. Mengembalikan peti yang baru terbuka. */
  openChestsNear(pos: THREE.Vector3): Chest | null {
    for (const c of this.chests) {
      if (c.opened || c.locked) continue;
      if (Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < (c.big ? 2.3 : 1.8)) {
        c.opened = true;
        return c;
      }
    }
    return null;
  }

  /** Menyalakan obor dalam jari-jari dengan serangan api. */
  lightTorches(pos: THREE.Vector3, radius: number): void {
    for (const t of this.torches) {
      if (t.lit) continue;
      if (Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) <= radius) {
        t.lit = true;
        for (const f of t.flames) f.visible = true;
        t.light.visible = true;
      }
    }
    for (let pi = 0; pi < this.puzzlesSolved.length; pi++) {
      if (this.puzzlesSolved[pi]) continue;
      const list = this.torches.filter((t) => t.puzzle === pi);
      if (list.length && list.every((t) => t.lit)) {
        this.puzzlesSolved[pi] = true;
        const big = this.chests.find((c) => c.id === 'p' + (pi + 1));
        if (big) big.locked = false;
        this.onToast('Semua obor menyala! Peti besar terbuka.');
      }
    }
  }

  /** Menahan pemain keluar dari bangunan, pohon, batu, dan tiang. */
  collide(pos: THREE.Vector3, radius: number): void {
    for (const c of this.colliders) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const min = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }
  }

  // ---------- Hari-malam ----------

  get dayFactor(): number {
    return Math.max(0, Math.min(1, (-Math.cos(this.dayTime * Math.PI * 2) + 0.1) / 0.35));
  }

  applySave(save: SaveData): void {
    this.dayTime = save.dayTime;
    for (const w of this.waypoints) {
      w.active = save.activeWaypoints.includes(w.id);
      if (w.active) {
        w.crystalMat.color.setHex(0x9fefff);
        w.crystalMat.emissive.setHex(0x2fa9d6);
        w.ring.visible = true;
      }
    }
    for (const c of this.chests) {
      c.opened = save.openedChests.includes(c.id);
      c.openT = c.opened ? 1 : 0;
      c.locked = c.big && !save.openedChests.includes(c.id);
    }
    for (const t of this.torches) {
      t.lit = save.litTorches.includes(t.id);
      for (const f of t.flames) f.visible = t.lit;
      t.light.visible = t.lit;
    }
    for (let pi = 0; pi < this.puzzlesSolved.length; pi++) {
      const list = this.torches.filter((t) => t.puzzle === pi);
      this.puzzlesSolved[pi] = list.length > 0 && list.every((t) => t.lit);
    }
  }

  update(dt: number, time: number, focus: THREE.Vector3): void {
    // Waktu berjalan.
    this.dayTime = (this.dayTime + dt / CONFIG.dayLength) % 1;
    const a = this.dayTime * Math.PI * 2;
    const elev = -Math.cos(a);
    const dir = this._v.set(-Math.sin(a), -Math.cos(a), 0.38).normalize();

    // Warna langit, kabut, matahari.
    const sky = this._c1;
    const fog = this._c2;
    let sunI: number;
    let hemiI: number;
    if (elev >= 0.22) {
      sky.copy(COL.skyDay);
      fog.copy(COL.fogDay);
      sunI = 1.45;
      hemiI = 0.42;
      this.sun.color.copy(COL.sunDay);
    } else if (elev >= 0) {
      mixColor(COL.skySunset, COL.skyDay, elev / 0.22, sky);
      mixColor(COL.fogSunset, COL.fogDay, elev / 0.22, fog);
      this.sun.color.copy(COL.sunSunset).lerp(COL.sunDay, elev / 0.22);
      sunI = 0.75 + (elev / 0.22) * 0.70;
      hemiI = 0.30 + (elev / 0.22) * 0.12;
    } else if (elev > -0.2) {
      mixColor(COL.skyNight, COL.skySunset, (elev + 0.2) / 0.2, sky);
      mixColor(COL.fogNight, COL.fogSunset, (elev + 0.2) / 0.2, fog);
      this.sun.color.copy(COL.sunSunset);
      sunI = 0.12 + ((elev + 0.2) / 0.2) * 0.63;
      hemiI = 0.24 + ((elev + 0.2) / 0.2) * 0.06;
    } else {
      sky.copy(COL.skyNight);
      fog.copy(COL.fogNight);
      sunI = 0.12;
      hemiI = 0.24;
      this.sun.color.copy(COL.moon);
    }
    this.scene.background = sky;
    const fogObj = this.scene.fog as THREE.Fog;
    fogObj.color.copy(fog);
    fogObj.far = 520 - (1 - Math.max(0, elev)) * 120;

    // Modulasi intensitas IBL (environment) berdasarkan siang-malam.
    const df = this.dayFactor;
    this.scene.environmentIntensity = 0.18 + df * 0.32;

    // Langit atmosferik Three.js Sky untuk siang & sore, memudar ke langit malam berbintang.
    const skyUniforms = this.sky.material.uniforms;
    this._skySun.copy(dir).multiplyScalar(400);
    skyUniforms['sunPosition'].value.copy(this._skySun);
    const sunsetAmt = Math.max(0, 1 - Math.abs(elev - 0.04) / 0.24);
    skyUniforms['turbidity'].value = 2.6 + sunsetAmt * 3.8;
    skyUniforms['rayleigh'].value = 1.35 + sunsetAmt * 1.1;
    skyUniforms['mieCoefficient'].value = 0.0022 + sunsetAmt * 0.0038;
    skyUniforms['mieDirectionalG'].value = 0.76;
    this.sky.visible = elev > -0.14;
    this.starsMat.opacity = Math.max(0, Math.min(0.95, (-elev + 0.04) / 0.22));
    this.stars.visible = this.starsMat.opacity > 0.01;
    this.stars.rotation.y = time * 0.002;

    this.sun.intensity = sunI;
    this.hemi.intensity = hemiI;
    this.hemi.color.copy(sky).lerp(COL.white, 0.12);
    const lightSign = elev <= -0.2 ? -1 : 1;
    this.sun.position.set(
      focus.x + dir.x * 140 * lightSign,
      focus.y + dir.y * 140 * lightSign,
      focus.z + dir.z * 140 * lightSign,
    );
    this.sun.target.position.set(focus.x, focus.y, focus.z);
    this.sun.target.updateMatrixWorld();

    // Piringan matahari (ditangani shader Sky saat aktif) & bulan.
    this.sunDisc.position.set(dir.x * 620, dir.y * 620, dir.z * 620);
    this.sunDisc.lookAt(0, 0, 0);
    this.sunDisc.visible = !this.sky.visible && elev > -0.12;
    (this.sunDisc.material as THREE.MeshBasicMaterial).color.copy(COL.sunDay).lerp(new THREE.Color(0xff8a4a), Math.max(0, 1 - elev * 4));
    this.moonDisc.position.set(-dir.x * 620, -dir.y * 620, -dir.z * 620);
    this.moonDisc.lookAt(0, 0, 0);
    this.moonDisc.visible = elev < 0.05;

    // Air PBR: gelombang normal map dan diffuse bergeser berlawanan arah + tint siang-malam.
    this.water.position.y = WATER_LEVEL + Math.sin(time * 0.7) * 0.04;
    this.waterNormal.offset.set(time * 0.024, time * 0.016);
    this.waterDiffuse.offset.set(-time * 0.012, time * 0.018);
    this.waterMat.normalScale.set(
      0.5 + Math.sin(time * 0.6) * 0.08,
      0.5 + Math.cos(time * 0.5) * 0.08,
    );
    this.waterMat.color.copy(COL.waterNight).lerp(COL.waterDay, 0.25 + df * 0.75);
    this.waterMat.envMapIntensity = 0.35 + df * 0.38;

    // Goyangan angin halus pada dedaunan pohon dan bunga.
    for (let i = 0; i < this.treeFoliages.length; i++) {
      const tf = this.treeFoliages[i];
      tf.group.rotation.z = Math.sin(time * 1.45 + tf.phase) * tf.amp;
      tf.group.rotation.x = Math.cos(time * 1.1 + tf.phase * 1.3) * tf.amp * 0.65;
    }
    for (let i = 0; i < this.flowerWindUniforms.length; i++) {
      this.flowerWindUniforms[i].value = time;
    }

    // Awan bergerak.
    for (const c of this.clouds.children) {
      c.position.x += dt * 1.6;
      if (c.position.x > 330) c.position.x = -330;
    }

    // Kristal titik teleport dan api unggun.
    for (const w of this.waypoints) {
      w.crystal.rotation.y += dt * (w.active ? 1.2 : 0.3);
      w.crystal.position.y = 2.6 + Math.sin(time * 2 + w.pos.x) * 0.12;
      if (w.active) w.ringMat.opacity = 0.4 + Math.sin(time * 3) * 0.2;
    }
    const flame = this.villageFire.getObjectByName('flame');
    if (flame) {
      flame.scale.set(1 + Math.sin(time * 14) * 0.12, 1 + Math.sin(time * 9) * 0.2, 1 + Math.cos(time * 11) * 0.12);
    }
    for (const t of this.torches) {
      if (!t.lit) continue;
      for (let i = 0; i < t.flames.length; i++) {
        const f = t.flames[i];
        f.scale.set(1 + Math.sin(time * 12 + i) * 0.14, 1 + Math.sin(time * 8 + i * 2) * 0.22, 1 + Math.cos(time * 10 + i) * 0.14);
      }
    }
    if (this.statueCore) {
      this.statueCore.rotation.y += dt * 0.8;
      this.statueCore.position.y = 4.6 + Math.sin(time * 1.6) * 0.15;
    }

    // Peti: tutup terbuka dan cahaya redup.
    for (const c of this.chests) {
      c.openT += ((c.opened ? 1 : 0) - c.openT) * Math.min(1, dt * 6);
      c.lid.rotation.x = -1.85 * c.openT;
      const glowMat = c.glow.material as THREE.MeshBasicMaterial;
      glowMat.opacity = c.opened ? 0.0 : 0.28 + Math.sin(time * 3 + c.pos.x) * 0.12;
      c.group.position.y = c.pos.y + (c.locked ? 0 : Math.sin(time * 2 + c.pos.z) * 0.02);
    }

    // Kincir angin Desa Angin berputar halus.
    if (this.windmillBlades) {
      this.windmillBlades.rotation.z -= dt * 0.92;
    }

    // Lentera desa, jamur malam, kristal, dan anglo api Reruntuhan menyesuaikan siang-malam.
    const nf = 1 - df;
    if (this.lanternGlassMat) {
      this.lanternGlassMat.emissiveIntensity = 0.14 + nf * 2.45;
    }
    const villageLightActive = nf > 0.03;
    const villageLightIntensity = nf * 14;
    for (let i = 0; i < this.villageLights.length; i++) {
      const pl = this.villageLights[i];
      pl.visible = villageLightActive;
      if (villageLightActive) {
        pl.intensity = villageLightIntensity * (0.94 + Math.sin(time * 6 + i * 2.1) * 0.06);
      }
    }
    if (this.mushroomCapMat) {
      this.mushroomCapMat.emissiveIntensity = 0.14 + nf * 1.95;
    }
    if (this.crystalMat) {
      this.crystalMat.emissiveIntensity = 0.28 + nf * 0.95 + Math.sin(time * 1.8) * 0.06;
    }
    if (this.ruinsRuneMat) {
      this.ruinsRuneMat.emissiveIntensity = 0.55 + nf * 1.15 + Math.sin(time * 2.4) * 0.15;
    }
    for (let i = 0; i < this.ruinsBrazierFlames.length; i++) {
      const f = this.ruinsBrazierFlames[i];
      f.scale.set(
        1 + Math.sin(time * 13 + i * 1.7) * 0.14,
        1 + Math.sin(time * 9.5 + i * 2.3) * 0.22,
        1 + Math.cos(time * 11 + i * 1.3) * 0.14,
      );
    }
    for (let i = 0; i < this.ruinsBrazierLights.length; i++) {
      this.ruinsBrazierLights[i].intensity = (8 + nf * 14) * (0.92 + Math.sin(time * 11 + i * 2.7) * 0.08);
    }

    // Perahu bergoyang lembut di air Danau Barat & Pantai Selatan.
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      b.group.position.y = b.baseY + Math.sin(time * 1.5 + b.phase) * 0.06;
      b.group.rotation.x = Math.sin(time * 1.2 + b.phase) * 0.045;
      b.group.rotation.z = Math.cos(time * 1.45 + b.phase * 1.3) * 0.055;
      b.group.rotation.y = b.baseRotY + Math.sin(time * 0.55 + b.phase) * 0.04;
    }

    // Animasi idle NPC (napas halus, tolehan kepala, dan marker quest mengambang).
    for (let i = 0; i < this.npcAnims.length; i++) {
      const na = this.npcAnims[i];
      na.torso.scale.y = 1 + Math.sin(time * 2.1 + na.phase) * 0.014;
      na.head.rotation.y = Math.sin(time * 0.75 + na.phase) * 0.24;
      na.head.rotation.x = Math.sin(time * 0.45 + na.phase * 1.7) * 0.05;
      if (na.marker.visible) {
        na.marker.position.y = na.markerBaseY + Math.sin(time * 2.8 + na.phase) * 0.12;
      }
    }

    // Kupu-kupu siang hari.
    if (this.butterflyLeft && this.butterflyRight) {
      const bVis = df > 0.12;
      this.butterflyLeft.visible = bVis;
      this.butterflyRight.visible = bVis;
      if (bVis) {
        const sc = Math.min(1, (df - 0.12) / 0.25);
        this._dummy.rotation.order = 'YXZ';
        for (let i = 0; i < this.butterflies.length; i++) {
          const b = this.butterflies[i];
          const t = time * b.speed + b.phase;
          const x = b.cx + Math.sin(t) * b.rx;
          const z = b.cz + Math.sin(t * 2) * 0.5 * b.rz;
          const y = b.cy + Math.sin(t * 2.7 + b.phase) * 0.45;
          const vx = Math.cos(t) * b.rx * b.speed;
          const vz = Math.cos(t * 2) * b.rz * b.speed;
          const yaw = Math.atan2(vx, vz);
          const flap = Math.sin(time * b.flapSpeed + b.phase) * 0.92;

          this._dummy.position.set(x, y, z);
          this._dummy.scale.setScalar(sc);
          this._dummy.rotation.set(0, yaw, flap);
          this._dummy.updateMatrix();
          this.butterflyLeft.setMatrixAt(i, this._dummy.matrix);

          this._dummy.rotation.set(0, yaw, -flap);
          this._dummy.updateMatrix();
          this.butterflyRight.setMatrixAt(i, this._dummy.matrix);
        }
        this._dummy.rotation.order = 'XYZ';
        this.butterflyLeft.instanceMatrix.needsUpdate = true;
        this.butterflyRight.instanceMatrix.needsUpdate = true;
      }
    }

    // Kunang-kunang malam hari.
    if (this.fireflyInst) {
      const fVis = nf > 0.08;
      this.fireflyInst.visible = fVis;
      if (fVis) {
        for (let i = 0; i < this.fireflies.length; i++) {
          const f = this.fireflies[i];
          const t = time * f.speed + f.phase;
          this._dummy.position.set(
            f.cx + Math.sin(t) * f.ampX,
            f.cy + Math.sin(t * 1.6 + f.phase) * f.ampY,
            f.cz + Math.cos(t * 0.85) * f.ampZ,
          );
          const blink = 0.28 + 0.95 * Math.pow(0.5 + 0.5 * Math.sin(time * f.blinkSpeed + f.phase), 2);
          this._dummy.rotation.set(0, time + f.phase, 0);
          this._dummy.scale.setScalar(nf * blink);
          this._dummy.updateMatrix();
          this.fireflyInst.setMatrixAt(i, this._dummy.matrix);
        }
        this.fireflyInst.instanceMatrix.needsUpdate = true;
      }
    }

    // 5 burung melingkar di langit pulau dengan kepakan sayap.
    for (let i = 0; i < this.birds.length; i++) {
      const bird = this.birds[i];
      const ang = time * bird.speed * bird.dir + bird.phase;
      const x = bird.cx + Math.cos(ang) * bird.radius;
      const z = bird.cz + Math.sin(ang) * bird.radius;
      const y = bird.y + Math.sin(time * 0.65 + bird.phase) * 1.6;
      const dx = -Math.sin(ang) * bird.dir;
      const dz = Math.cos(ang) * bird.dir;
      bird.group.position.set(x, y, z);
      bird.group.rotation.y = Math.atan2(dx, dz);
      bird.group.rotation.z = -0.18 * bird.dir;

      const glide = Math.sin(time * 0.6 + bird.phase) < -0.35;
      const flap = glide ? 0.08 : Math.sin(time * 7.2 + bird.phase) * 0.58;
      bird.wingL.rotation.z = -flap;
      bird.wingR.rotation.z = flap;
    }
  }
}
