import * as THREE from 'three';
import { ELEMENTS, ELEMENT_BY_ID, CONFIG, type ElementId } from './config';
import { terrainHeight, slopeAt } from './terrain';
import type { Waypoint, Chest, WorldNpc } from './world';
import type { Enemy } from './enemies';
import type { QuestTrackerItem } from './quests';

export interface HudFrame {
  hp: number;
  maxHp: number;
  shield: number;
  energy: number;
  element: ElementId;
  skillCd: number;
  skillCdMax: number;
  switchCd: number;
  stamina: number;
  maxStamina: number;
  rupie: number;
  dead: boolean;
}

export interface MinimapState {
  px: number;
  pz: number;
  facing: number;
  waypoints: Waypoint[];
  chests: Chest[];
  boss: Enemy;
  npcs?: WorldNpc[];
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error('Elemen UI tidak ada: ' + id);
  return el;
}

export class UI {
  private elIcons = new Map<ElementId, HTMLDivElement>();
  private elCds = new Map<ElementId, HTMLDivElement>();
  private toastTimer = 0;
  private ultiBannerTimer = 0;
  private bossBannerTimer = 0;
  private skillFxTimer = 0;
  private skillPopTimer = 0;
  private nudgeTimers = new Map<'skillE' | 'skillQ', number>();
  private promptEl = $('prompt');
  private numbersEl = $('numbers');
  private minimap = $('minimap') as HTMLCanvasElement;
  private mapCtx: CanvasRenderingContext2D;
  private mapBg: HTMLCanvasElement;
  private mapScale = 176 / 400;
  private dialogLines: string[] = [];
  private dialogIdx = 0;
  private proj = new THREE.Vector3();
  private lastRupie = -1;
  private floats: { el: HTMLDivElement; pos: THREE.Vector3; t: number; dur: number; dx: number; big: boolean }[] = [];
  private lastPromptText: string | null = null;
  private lastJumpInAir: boolean | null = null;

  touchMode = false;
  onPromptTap: () => void = () => {};
  onTeleportPick: (id: string) => void = () => {};
  private teleportOpen = false;

  constructor(private camera: THREE.PerspectiveCamera) {
    this.mapCtx = this.minimap.getContext('2d')!;
    this.mapBg = document.createElement('canvas');
    this.mapBg.width = 180;
    this.mapBg.height = 180;
    this.buildMinimapBg();
    this.buildElements();
    this.promptEl.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      this.onPromptTap();
    });
    $('teleport').addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
    });
  }

  private buildElements(): void {
    const wrap = $('elements');
    ELEMENTS.forEach((def, i) => {
      const b = document.createElement('div');
      b.className = 'el';
      b.style.setProperty('--c', def.css);
      b.title = `${def.name} (${i + 1})`;
      b.innerHTML = `<span class="keynum">${i + 1}</span><span class="g">${def.glyph}</span><div class="cd"></div><div class="nm">${def.name} — ${def.skillName}</div>`;
      let lastDown = 0;
      b.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        lastDown = performance.now();
        this.onPickElement(def.id);
      });
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (performance.now() - lastDown < 500) return;
        this.onPickElement(def.id);
      });
      wrap.appendChild(b);
      this.elIcons.set(def.id, b);
      this.elCds.set(def.id, b.querySelector('.cd') as HTMLDivElement);
    });
  }

  setTouchMode(on: boolean): void {
    this.touchMode = on;
    document.body.classList.toggle('touch-on', on);
    if (this.lastPromptText) {
      this.renderPrompt(this.lastPromptText);
    }
  }

  setJumpLabel(inAir: boolean): void {
    if (this.lastJumpInAir === inAir) return;
    this.lastJumpInAir = inAir;
    const lbl = document.getElementById('btnJumpLbl');
    if (lbl) lbl.textContent = inAir ? 'Meluncur' : 'Lompat';
    const btn = document.getElementById('btnJump');
    if (btn) btn.setAttribute('aria-label', inAir ? 'Meluncur' : 'Lompat');
  }

  showUltiBanner(elemName: string, burstName: string, cssColor: string): void {
    const banner = $('ultibanner');
    banner.style.setProperty('--ulti-c', cssColor);
    $('ultielem').textContent = elemName.toUpperCase();
    $('ultititle').textContent = burstName.toUpperCase();
    banner.classList.remove('hidden', 'play');
    void banner.offsetWidth;
    banner.classList.add('play');
    window.clearTimeout(this.ultiBannerTimer);
    this.ultiBannerTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
      banner.classList.remove('play');
    }, 950);
  }

  showSkillFx(elemName: string, skillName: string, cssColor: string): void {
    const fx = $('skillfx');
    fx.style.setProperty('--skill-c', cssColor);
    $('skillfxname').textContent = `${elemName} · ${skillName}`;
    fx.classList.remove('hidden', 'play');
    void fx.offsetWidth;
    fx.classList.add('play');
    window.clearTimeout(this.skillFxTimer);
    this.skillFxTimer = window.setTimeout(() => {
      fx.classList.add('hidden');
      fx.classList.remove('play');
    }, 600);

    const btnE = $('skillE');
    btnE.classList.remove('cast-pop');
    void btnE.offsetWidth;
    btnE.classList.add('cast-pop');
    window.clearTimeout(this.skillPopTimer);
    this.skillPopTimer = window.setTimeout(() => {
      btnE.classList.remove('cast-pop');
    }, 400);
  }

  nudgeSkill(id: 'skillE' | 'skillQ'): void {
    const el = $(id);
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    const prev = this.nudgeTimers.get(id);
    if (prev !== undefined) window.clearTimeout(prev);
    const tid = window.setTimeout(() => {
      el.classList.remove('shake');
      this.nudgeTimers.delete(id);
    }, 380);
    this.nudgeTimers.set(id, tid);
  }

  setSprintActive(on: boolean): void {
    const btn = document.getElementById('btnSprint');
    if (!btn) return;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  setMusicMuted(muted: boolean): void {
    const btn = document.getElementById('btnMusicHud');
    if (!btn) return;
    btn.classList.toggle('muted', muted);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? 'Musik Mati' : 'Musik');
    btn.textContent = '♪';
  }

  onPickElement: (el: ElementId) => void = () => {};

  private buildMinimapBg(): void {
    const ctx = this.mapBg.getContext('2d')!;
    const W = this.mapBg.width;
    const img = ctx.createImageData(W, W);
    for (let py = 0; py < W; py++) {
      for (let px = 0; px < W; px++) {
        const x = ((px - W / 2) / W) * 400;
        const z = ((py - W / 2) / W) * 400;
        const r = Math.hypot(x, z);
        let R = 20,
          G = 50,
          B = 80,
          A = 255;
        if (r > 198) {
          R = 24;
          G = 70;
          B = 112;
          A = 255;
        } else {
          const h = terrainHeight(x, z);
          const s = slopeAt(x, z).mag;
          if (h < -0.2) {
            const t = Math.min(1, -h / 8);
            R = 70 - t * 35;
            G = 150 - t * 55;
            B = 200 - t * 45;
          } else if (h < 1.35) {
            R = 228;
            G = 210;
            B = 156;
          } else if (h > 56) {
            R = 242;
            G = 244;
            B = 250;
          } else if (s > 1.1 || h > 42) {
            R = 143;
            G = 139;
            B = 146;
          } else {
            const t = Math.min(1, (h - 1.35) / 32);
            R = 134 - t * 52;
            G = 200 - t * 60;
            B = 106 - t * 26;
          }
        }
        const i = (py * W + px) * 4;
        img.data[i] = R;
        img.data[i + 1] = G;
        img.data[i + 2] = B;
        img.data[i + 3] = A;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- Angka damage & pemberitahuan ----------

  private project(pos: THREE.Vector3): { x: number; y: number } | null {
    this.proj.copy(pos).project(this.camera);
    if (this.proj.z > 1) return null;
    return { x: (this.proj.x * 0.5 + 0.5) * 100, y: (-this.proj.y * 0.5 + 0.5) * 100 };
  }

  number(pos: THREE.Vector3, text: string, css: string, big = false): void {
    const d = document.createElement('div');
    d.className = 'num' + (big ? ' big' : '');
    d.textContent = text;
    d.style.color = css;
    d.style.opacity = '0';
    this.numbersEl.appendChild(d);
    this.floats.push({ el: d, pos: pos.clone(), t: 0, dur: big ? 1.2 : 1.0, dx: Math.random() * 44 - 22, big });
    // Batasi jumlah elemen.
    while (this.floats.length > 40) {
      const old = this.floats.shift();
      old?.el.remove();
    }
  }

  toast(text: string): void {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('show'), 3200);
  }

  private renderPrompt(text: string): void {
    const badge = this.touchMode ? 'TAP' : 'F';
    this.promptEl.dataset.text = text;
    this.promptEl.dataset.mode = badge;
    this.promptEl.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = badge;
    this.promptEl.appendChild(b);
    this.promptEl.appendChild(document.createTextNode(text));
  }

  setPrompt(text: string | null): void {
    this.lastPromptText = text;
    if (!text) {
      this.promptEl.classList.add('hidden');
      return;
    }
    this.promptEl.classList.remove('hidden');
    const badge = this.touchMode ? 'TAP' : 'F';
    if (this.promptEl.dataset.text !== text || this.promptEl.dataset.mode !== badge) {
      this.renderPrompt(text);
    }
  }

  // ---------- Dialog ----------

  get dialogOpen(): boolean {
    return !$('dialog').classList.contains('hidden');
  }

  showDialog(name: string, lines: string[]): void {
    this.dialogLines = lines;
    this.dialogIdx = 0;
    $('dialogname').textContent = name;
    $('dialogtext').textContent = lines[0] ?? '';
    $('dialog').classList.remove('hidden');
  }

  /** Lanjut ke baris berikutnya. Mengembalikan true jika dialog masih terbuka. */
  advanceDialog(): boolean {
    if (!this.dialogOpen) return false;
    this.dialogIdx++;
    if (this.dialogIdx >= this.dialogLines.length) {
      this.hideDialog();
      return false;
    }
    $('dialogtext').textContent = this.dialogLines[this.dialogIdx];
    return true;
  }

  hideDialog(): void {
    $('dialog').classList.add('hidden');
  }

  // ---------- Teleport ----------

  openTeleport(list: { id: string; name: string; current: boolean }[]): void {
    const wrap = $('teleportlist');
    wrap.innerHTML = '';
    for (const w of list) {
      const b = document.createElement('button');
      b.textContent = w.name + (w.current ? ' (di sini)' : '');
      if (w.current) b.classList.add('current');
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.closeTeleport();
        this.onTeleportPick(w.id);
      });
      wrap.appendChild(b);
    }
    $('teleport').classList.remove('hidden');
    this.teleportOpen = true;
  }

  closeTeleport(): void {
    $('teleport').classList.add('hidden');
    this.teleportOpen = false;
  }

  get teleportPanelOpen(): boolean {
    return this.teleportOpen;
  }

  // ---------- Overlay ----------

  showStart(hasSave: boolean): void {
    $('ui').classList.add('hud-off');
    $('start').classList.remove('hidden');
    $('btnContinue').classList.toggle('hidden', !hasSave);
    $('loadhint').textContent = hasSave ? 'Simpanan ditemukan di browser ini.' : 'Belum ada simpanan.';
  }

  hideStart(): void {
    $('ui').classList.remove('hud-off');
    $('start').classList.add('hidden');
  }

  showPause(show: boolean): void {
    $('pause').classList.toggle('hidden', !show);
  }

  setDead(dead: boolean): void {
    $('dead').classList.toggle('hidden', !dead);
  }

  // ---------- HUD ----------

  update(f: HudFrame, dt = 0): void {
    // Angka damage melayang: muncul dengan pantulan kecil, naik, lalu memudar.
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const n = this.floats[i];
      n.t += dt;
      const k = n.t / n.dur;
      if (k >= 1) {
        n.el.remove();
        this.floats.splice(i, 1);
        continue;
      }
      const p = this.project(n.pos);
      if (!p || p.x < -15 || p.x > 115 || p.y < -15 || p.y > 115) {
        n.el.style.opacity = '0';
        continue;
      }
      // Pantulan skala: kecil -> besar -> normal.
      const pop = k < 0.15 ? 0.5 + (k / 0.15) * 0.78 : 1.28 - Math.min(0.28, ((k - 0.15) / 0.17) * 0.28);
      const rise = 1 - Math.pow(1 - Math.min(1, k * 1.3), 2.1);
      const xPct = p.x + (n.dx / window.innerWidth) * 100 * k;
      const yPct = p.y - rise * (n.big ? 10 : 8);
      const rot = (1 - Math.min(1, k * 4)) * (n.dx > 0 ? 6 : -6);
      n.el.style.left = `${xPct.toFixed(2)}%`;
      n.el.style.top = `${yPct.toFixed(2)}%`;
      n.el.style.transform = `translate(-50%, -50%) scale(${pop.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
      const op = k < 0.06 ? k / 0.06 : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      n.el.style.opacity = Math.max(0, Math.min(1, op)).toFixed(3);
    }

    // HP.
    const ratio = Math.max(0, Math.min(1, f.hp / f.maxHp));
    $('hpfill').style.width = `${ratio * 100}%`;
    $('hpfill').style.background = ratio < 0.3 ? 'linear-gradient(90deg,#e85a5a,#ff9a6a)' : 'linear-gradient(90deg,#5ed17a,#9be86a)';
    $('hptext').textContent = `${Math.ceil(f.hp)} / ${f.maxHp}`;
    const stag = $('shieldtag');
    if (f.shield > 0) {
      stag.classList.remove('hidden');
      $('shieldval').textContent = String(Math.ceil(f.shield));
    } else {
      stag.classList.add('hidden');
    }

    // Rupie.
    if (this.lastRupie !== f.rupie) {
      const rEl = $('rupie');
      if (f.rupie > this.lastRupie && this.lastRupie >= 0) {
        rEl.classList.remove('bump');
        void rEl.offsetWidth;
        rEl.classList.add('bump');
      }
      this.lastRupie = f.rupie;
      $('rupieval').textContent = String(f.rupie);
    }

    // Elemen.
    for (const def of ELEMENTS) {
      const icon = this.elIcons.get(def.id)!;
      icon.classList.toggle('active', def.id === f.element);
      const cd = this.elCds.get(def.id)!;
      const pct = f.switchCd > 0 ? (f.switchCd / CONFIG.switchCooldown) * 100 : 0;
      cd.style.height = `${pct}%`;
    }

    // Skill E & Q.
    const active = ELEMENT_BY_ID[f.element];
    const sE = $('skillE');
    const sQ = $('skillQ');
    sE.style.setProperty('--c', active.css);
    sQ.style.setProperty('--c', active.css);
    $('skillEglyph').textContent = active.glyph;
    $('skillQglyph').textContent = active.glyph;
    $('skillElabel').textContent = active.skillName;
    $('skillQlabel').textContent = active.burstName;
    const cdE = $('skillEcd');
    const eRatio = f.skillCd > 0 ? f.skillCd / f.skillCdMax : 0;
    cdE.style.display = eRatio > 0 ? 'block' : 'none';
    cdE.style.background = `conic-gradient(rgba(8,10,18,0.78) ${eRatio * 360}deg, transparent 0deg)`;
    $('skillQfill').style.height = `${Math.max(0, Math.min(100, f.energy))}%`;
    $('skillQpct').textContent = f.energy >= 100 ? 'SIAP' : `${Math.floor(Math.max(0, f.energy))}%`;
    sQ.classList.toggle('ready', f.energy >= 100);
    sQ.style.opacity = f.energy >= 100 ? '1' : '0.72';

    $('dead').classList.toggle('hidden', !f.dead);
  }

  /** Lingkaran stamina diletakkan dekat karakter di layar. */
  updateStamina(screenX: number, screenY: number, ratio: number, visible: boolean): void {
    const el = $('stamina');
    if (!visible) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    const deg = Math.max(0, Math.min(1, ratio)) * 360;
    el.style.background = `conic-gradient(${ratio < 0.2 ? '#ff8a6a' : '#ffe08a'} ${deg}deg, rgba(255,255,255,0.18) ${deg}deg)`;
  }

  updateBoss(visible: boolean, ratio: number, enraged = false): void {
    const bar = $('bossbar');
    bar.classList.toggle('hidden', !visible);
    bar.classList.toggle('enraged', visible && enraged);
    $('bossphase').classList.toggle('hidden', !(visible && enraged));
    if (visible) $('bossfill').style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  }

  showBossBanner(title: string, subtitle: string, enraged = false): void {
    const banner = $('bossbanner');
    $('bossbtitle').textContent = title.toUpperCase();
    $('bossbsub').textContent = subtitle;
    banner.classList.toggle('enraged', enraged);
    banner.classList.remove('hidden', 'play');
    void banner.offsetWidth;
    banner.classList.add('play');
    window.clearTimeout(this.bossBannerTimer);
    this.bossBannerTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
      banner.classList.remove('play');
    }, 2400);
  }

  updateQuests(items: QuestTrackerItem[]): void {
    const box = $('questbox');
    const list = $('questlist');
    if (!items.length) {
      box.classList.add('hidden');
      list.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    list.innerHTML = '';
    for (const q of items) {
      const row = document.createElement('div');
      row.className = 'qitem' + (q.ready ? ' ready' : '');

      const top = document.createElement('div');
      top.className = 'qrow';

      const title = document.createElement('span');
      title.className = 'qtitle';
      title.textContent = q.title;

      const prog = document.createElement('span');
      prog.className = 'qprog';
      prog.textContent = q.ready ? '✓ Lapor' : `${q.progress}/${q.target}`;

      top.appendChild(title);
      top.appendChild(prog);
      row.appendChild(top);

      const obj = document.createElement('div');
      obj.className = 'qobj';
      obj.textContent = q.ready ? `Temui ${q.npcName}` : q.objective;
      row.appendChild(obj);

      list.appendChild(row);
    }
  }

  // ---------- Minimap ----------

  drawMinimap(s: MinimapState): void {
    const ctx = this.mapCtx;
    const W = 180;
    const c = W / 2;
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(this.mapBg, 0, 0);

    const toX = (x: number) => c + x * this.mapScale;
    const toY = (z: number) => c + z * this.mapScale;

    // Peti yang belum dibuka.
    for (const ch of s.chests) {
      if (ch.opened) continue;
      ctx.fillStyle = ch.locked ? 'rgba(200,200,210,0.85)' : '#ffd45c';
      ctx.beginPath();
      ctx.arc(toX(ch.pos.x), toY(ch.pos.z), ch.big ? 3.2 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,20,30,0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Titik teleport.
    for (const w of s.waypoints) {
      ctx.save();
      ctx.translate(toX(w.pos.x), toY(w.pos.z));
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = w.active ? '#7fe8ff' : 'rgba(190,200,215,0.75)';
      ctx.strokeStyle = 'rgba(10,20,35,0.9)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
      ctx.strokeRect(-3.4, -3.4, 6.8, 6.8);
      ctx.restore();
    }

    // NPC.
    if (s.npcs) {
      for (const npc of s.npcs) {
        const nx = toX(npc.pos.x);
        const ny = toY(npc.pos.z);
        const highlight = npc.markerState === 'new' || npc.markerState === 'ready';
        if (highlight) {
          ctx.strokeStyle = '#ffe066';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(nx, ny, 5.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = highlight ? '#ffd54a' : '#6be89a';
        ctx.beginPath();
        ctx.arc(nx, ny, 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(12,24,20,0.9)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    // Bos.
    if (s.boss.alive) {
      const bx = toX(s.boss.pos.x);
      const by = toY(s.boss.pos.z);
      ctx.fillStyle = '#ff5a4a';
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,220,0.9)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Pemain.
    const px = toX(s.px);
    const py = toY(s.pz);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(Math.cos(s.facing), Math.sin(s.facing)));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1a2238';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4.5, 4.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4.5, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Huruf N.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', c, 13);
  }
}
