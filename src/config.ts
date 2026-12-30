export type ElementId = 'anemo' | 'geo' | 'electro' | 'dendro' | 'hydro' | 'pyro' | 'cryo';

export interface ElementDef {
  id: ElementId;
  name: string;
  glyph: string;
  hex: number;
  css: string;
  skillName: string;
  burstName: string;
  skillCd: number;
  skillDesc: string;
  burstDesc: string;
}

export const ELEMENTS: ElementDef[] = [
  {
    id: 'anemo',
    name: 'Angin',
    glyph: 'An',
    hex: 0x5fe0c0,
    css: '#5fe0c0',
    skillName: 'Pusaran Angin',
    burstName: 'Topan Besar',
    skillCd: 6,
    skillDesc: 'Menarik musuh di sekitar titik serang lalu melukai.',
    burstDesc: 'Topan berputar di depan, menarik dan melukai musuh berkali-kali.',
  },
  {
    id: 'geo',
    name: 'Tanah',
    glyph: 'Ge',
    hex: 0xf2c14e,
    css: '#f2c14e',
    skillName: 'Tameng Bumi',
    burstName: 'Jurus Bumi',
    skillCd: 7,
    skillDesc: 'Memberi tameng dan menghantam tanah di sekitar.',
    burstDesc: 'Tiang batu menembak ke atas di area luas.',
  },
  {
    id: 'electro',
    name: 'Petir',
    glyph: 'El',
    hex: 0xb07cff,
    css: '#b07cff',
    skillName: 'Sambaran Berantai',
    burstName: 'Badai Petir',
    skillCd: 6,
    skillDesc: 'Petir melompat ke musuh terdekat, maksimal 3 musuh.',
    burstDesc: 'Petir menyambar semua musuh di sekitar.',
  },
  {
    id: 'dendro',
    name: 'Tumbuhan',
    glyph: 'De',
    hex: 0x86d14a,
    css: '#86d14a',
    skillName: 'Sulur Penyembuh',
    burstName: 'Ladang Mekar',
    skillCd: 7,
    skillDesc: 'Sulur mengikat musuh dan menyembuhkan diri.',
    burstDesc: 'Ladang bunga melukai musuh dan menyembuhkan seiring waktu.',
  },
  {
    id: 'hydro',
    name: 'Air',
    glyph: 'Hy',
    hex: 0x3fb6f5,
    css: '#3fb6f5',
    skillName: 'Gelombang Air',
    burstName: 'Hujan Deras',
    skillCd: 6,
    skillDesc: 'Gelombang ke depan yang mendorong musuh.',
    burstDesc: 'Hujan turun di satu area dan melukai musuh berkali-kali.',
  },
  {
    id: 'pyro',
    name: 'Api',
    glyph: 'Py',
    hex: 0xff6a3d,
    css: '#ff6a3d',
    skillName: 'Ledakan Api',
    burstName: 'Meteor',
    skillCd: 6,
    skillDesc: 'Ledakan di depan dan membakar musuh.',
    burstDesc: 'Meteor jatuh di depan dan membakar area luas.',
  },
  {
    id: 'cryo',
    name: 'Es',
    glyph: 'Cr',
    hex: 0xa8ecff,
    css: '#a8ecff',
    skillName: 'Embusan Es',
    burstName: 'Badai Es',
    skillCd: 6,
    skillDesc: 'Embusan es ke depan yang memperlambat musuh.',
    burstDesc: 'Badai es di sekitar yang membekukan musuh.',
  },
];

export const ELEMENT_ORDER: ElementId[] = ELEMENTS.map((e) => e.id);
export const ELEMENT_BY_ID = Object.fromEntries(ELEMENTS.map((e) => [e.id, e])) as Record<ElementId, ElementDef>;

const ENEMY_CONFIG = {
  slime: { hp: 120, dmg: 55, respawn: 60 },
  goblin: { hp: 250, dmg: 85, respawn: 60 },
  wolf: { hp: 190, dmg: 75, respawn: 65 },
  mage: { hp: 165, dmg: 85, respawn: 70 },
  boss: {
    hp: 3000,
    respawn: 300,
    slamDmg: 180,
    throwDmg: 140,
    spikeDmg: 150,
    spinDmg: 95,
    enrageAt: 0.5,
    staggerAt: 700,
    staggerDur: 3.2,
  },
};

export const CONFIG = {
  // Pemain
  maxHp: 1000,
  maxStamina: 100,
  walkSpeed: 5,
  runSpeed: 8.8,
  jumpSpeed: 8.6,
  gravity: 25,
  glideFall: 2.3,
  glideSpeed: 9,
  climbSpeed: 2.5,
  climbMinSlope: 1.22,
  climbReleaseSlope: 0.95,
  staminaRegen: 22,
  staminaSprint: 9,
  staminaGlide: 4.5,
  staminaClimb: 11,
  staminaDash: 15,
  switchCooldown: 3.5,
  attackDamage: [42, 46, 62],
  attackRange: 3.1,
  attackArc: 2.15,
  attackDur: 0.48,
  attackLockRange: 6,
  attackEnergy: 14,
  dashSpeed: 23,
  dashDur: 0.22,
  dashCooldown: 0.95,
  // Musuh
  slime: ENEMY_CONFIG.slime,
  goblin: ENEMY_CONFIG.goblin,
  wolf: ENEMY_CONFIG.wolf,
  mage: ENEMY_CONFIG.mage,
  boss: ENEMY_CONFIG.boss,
  enemies: ENEMY_CONFIG,
  enemyStatusDur: 4,
  startElement: 'anemo' as ElementId,
  dayLength: 600,
  saveKey: 'pulau-angin-save-v1',
};
