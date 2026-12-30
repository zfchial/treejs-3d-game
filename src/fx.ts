import * as THREE from 'three';

interface FxItem {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  tick: (k: number, dt: number) => void;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

interface TrailSample {
  base: THREE.Vector3;
  tip: THREE.Vector3;
  age: number;
}

/** Ribbon dinamis yang mengikuti lintasan bilah pedang 3D. */
export class SwordTrail {
  private samples: TrailSample[] = [];
  private maxSamples: number;
  private maxAge: number;
  private positions: Float32Array;
  private colors: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshBasicMaterial;
  private mesh: THREE.Mesh;
  private color = new THREE.Color(0xffffff);
  private hotColor = new THREE.Color(0xffffff);

  constructor(private scene: THREE.Scene, maxSamples = 14, maxAge = 0.16) {
    this.maxSamples = maxSamples;
    this.maxAge = maxAge;
    this.positions = new Float32Array(maxSamples * 2 * 3);
    this.colors = new Float32Array(maxSamples * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < maxSamples - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setIndex(indices);
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.scene.add(this.mesh);
  }

  push(base: THREE.Vector3, tip: THREE.Vector3, colorHex: number): void {
    this.color.setHex(colorHex);
    this.hotColor.copy(this.color).lerp(new THREE.Color(0xffffff), 0.55);
    if (this.samples.length > 0) {
      const last = this.samples[0];
      if (last.tip.distanceToSquared(tip) < 0.0004 && last.base.distanceToSquared(base) < 0.0004) {
        last.age = 0;
        return;
      }
    }
    this.samples.unshift({ base: base.clone(), tip: tip.clone(), age: 0 });
    if (this.samples.length > this.maxSamples) {
      this.samples.length = this.maxSamples;
    }
  }

  update(dt: number): void {
    for (let i = this.samples.length - 1; i >= 0; i--) {
      this.samples[i].age += dt;
      if (this.samples[i].age >= this.maxAge) {
        this.samples.splice(i, 1);
      }
    }
    const n = this.samples.length;
    if (n < 2) {
      this.mesh.visible = false;
      this.geo.setDrawRange(0, 0);
      return;
    }
    this.mesh.visible = true;
    const pos = this.positions;
    const col = this.colors;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i];
      const u = 1 - i / (n - 1);
      const ageFade = Math.max(0, 1 - s.age / this.maxAge);
      const alpha = u * u * ageFade;
      const vi = i * 6;
      // Base vertex (slightly softer)
      pos[vi] = s.base.x;
      pos[vi + 1] = s.base.y;
      pos[vi + 2] = s.base.z;
      const baseMul = alpha * 0.45;
      col[vi] = this.color.r * baseMul;
      col[vi + 1] = this.color.g * baseMul;
      col[vi + 2] = this.color.b * baseMul;
      // Tip vertex (brighter core)
      pos[vi + 3] = s.tip.x;
      pos[vi + 4] = s.tip.y;
      pos[vi + 5] = s.tip.z;
      col[vi + 3] = this.hotColor.r * alpha;
      col[vi + 4] = this.hotColor.g * alpha;
      col[vi + 5] = this.hotColor.b * alpha;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }

  clear(): void {
    this.samples.length = 0;
    this.mesh.visible = false;
    this.geo.setDrawRange(0, 0);
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

let dustTexCache: THREE.CanvasTexture | null = null;
function getDustTexture(): THREE.CanvasTexture {
  if (dustTexCache) return dustTexCache;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  dustTexCache = new THREE.CanvasTexture(c);
  dustTexCache.colorSpace = THREE.SRGBColorSpace;
  return dustTexCache;
}

/** Efek visual sementara. Semua bentuk dari kode. */
export class FX {
  private items: FxItem[] = [];

  constructor(private scene: THREE.Scene) {}

  private add(obj: THREE.Object3D, dur: number, tick: (k: number, dt: number) => void): void {
    this.scene.add(obj);
    this.items.push({ obj, t: 0, dur, tick });
  }

  private dispose(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.scene.remove(obj);
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.tick(k, dt);
      if (it.t >= it.dur) {
        this.dispose(it.obj);
        this.items.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const it of this.items) this.dispose(it.obj);
    this.items.length = 0;
  }

  private addMat(color: number, opacity = 0.9): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }

  /** Gelang cahaya di tanah yang membesar lalu hilang. */
  ring(pos: Vec3Like, color: number, rMax: number, dur = 0.5, thickness = 0.22, startScale = 0.15): void {
    const geo = new THREE.RingGeometry(1 - thickness, 1, 48).rotateX(-Math.PI / 2);
    const mat = this.addMat(color);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.15, pos.z);
    mesh.scale.setScalar(0.4);
    this.add(mesh, dur, (k) => {
      const e = 1 - Math.pow(1 - k, 2);
      mesh.scale.setScalar(rMax * (startScale + (1 - startScale) * e));
      mat.opacity = 0.72 * (1 - k);
    });
  }

  /** Kilatan bola singkat. */
  flash(pos: Vec3Like, color: number, rMax: number, dur = 0.3): void {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = this.addMat(color, 0.45);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.add(mesh, dur, (k) => {
      mesh.scale.setScalar(Math.max(0.01, rMax * (0.3 + 0.7 * k)));
      mat.opacity = 0.45 * (1 - k);
    });
  }

  /** Percikan partikel ke segala arah. */
  burst(pos: Vec3Like, color: number, count = 14, speed = 6, dur = 0.6, size = 0.28, gravity = 7, upBias = 0.35): void {
    const positions = new Float32Array(count * 3);
    const vel: number[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      vel.push(Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s * 0.8 + speed * upBias, Math.sin(b) * Math.sin(a) * s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.add(pts, dur, (k, dt) => {
      for (let i = 0; i < count; i++) {
        positions[i * 3] += vel[i * 3] * dt;
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= gravity * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 1 - k * k;
    });
  }

  /** Garis petir zig-zag dari a ke b. */
  bolt(a: Vec3Like, b: Vec3Like, color: number, dur = 0.28): void {
    const segs = 9;
    const pts: THREE.Vector3[] = [];
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = dir.length();
    dir.normalize();
    const perp1 = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp1.lengthSq() < 0.01) perp1.set(1, 0, 0);
    perp1.normalize();
    const perp2 = new THREE.Vector3().crossVectors(dir, perp1).normalize();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const off = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * len * 0.16;
      const off2 = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * len * 0.16;
      pts.push(
        new THREE.Vector3(
          a.x + dir.x * len * t + perp1.x * off + perp2.x * off2,
          a.y + dir.y * len * t + perp1.y * off + perp2.y * off2,
          a.z + dir.z * len * t + perp1.z * off + perp2.z * off2,
        ),
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.add(line, dur, (k) => {
      mat.opacity = (1 - k) * (k < 0.3 ? 1 : 0.8);
    });
  }

  /** Tiang cahaya naik dari tanah. */
  pillar(pos: Vec3Like, color: number, radius: number, height: number, dur = 0.6): void {
    const geo = new THREE.CylinderGeometry(radius * 0.7, radius, height, 10, 1, true);
    const mat = this.addMat(color, 0.42);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + height / 2, pos.z);
    mesh.scale.set(0.2, 0.05, 0.2);
    this.add(mesh, dur, (k) => {
      const e = 1 - Math.pow(1 - k, 3);
      mesh.scale.set(0.6 + 0.4 * e, Math.max(0.05, e), 0.6 + 0.4 * e);
      mat.opacity = 0.42 * (1 - k * k);
    });
  }

  /** Pusaran angin berputar. */
  tornado(pos: Vec3Like, color: number, radius: number, height: number, dur: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    const rings: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];
    const n = 5;
    for (let i = 0; i < n; i++) {
      const r = radius * (1 - (i / n) * 0.72);
      const mat = this.addMat(color, 0.75);
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 6, 28).rotateX(Math.PI / 2), mat);
      mesh.position.y = 0.4 + (height * i) / n;
      mesh.rotation.z = i * 0.4;
      group.add(mesh);
      rings.push(mesh);
      mats.push(mat);
    }
    this.add(group, dur, (k) => {
      for (let i = 0; i < rings.length; i++) {
        rings[i].rotation.y += 0.28 * (1 + i * 0.15);
        rings[i].position.x = Math.sin(k * 20 + i) * 0.35;
        rings[i].position.z = Math.cos(k * 20 + i) * 0.35;
      }
      const fade = k < 0.12 ? k / 0.12 : k > 0.75 ? (1 - k) / 0.25 : 1;
      for (const m of mats) m.opacity = 0.75 * fade;
    });
  }

  /** Bekas ayunan pedang di depan karakter. */
  slash(pos: Vec3Like, yaw: number, color: number, reach: number, dur = 0.22): void {
    const geo = new THREE.RingGeometry(0.5, 1, 20, 1, -Math.PI / 2 - 1.05, 2.1).rotateX(-Math.PI / 2);
    const mat = this.addMat(color, 0.9);
    const mesh = new THREE.Mesh(geo, mat);
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 1.0, pos.z);
    group.rotation.y = yaw;
    group.add(mesh);
    this.add(group, dur, (k) => {
      mesh.scale.setScalar(reach * (0.72 + 0.28 * k));
      group.rotation.z = -0.28 + 0.5 * k;
      mat.opacity = 0.85 * (1 - k);
    });
  }

  /** Garis vertikal jatuh untuk meteor. */
  fallingStreak(x: number, y: number, z: number, color: number, dur = 0.35): void {
    const geo = new THREE.CylinderGeometry(0.5, 0.15, 16, 8, 1, true);
    const mat = this.addMat(color, 0.8);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 8, z);
    this.add(mesh, dur, (k) => {
      mesh.position.y = y + 8 - k * 8;
      mat.opacity = 0.8 * (1 - k * 0.6);
    });
  }

  /** Kepulan debu lembut untuk langkah lari, mendarat, dan dash. */
  dust(pos: Vec3Like, count = 5, spread = 0.45): void {
    const positions = new Float32Array(count * 3);
    const vel: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      positions[i * 3] = pos.x + Math.cos(a) * r;
      positions[i * 3 + 1] = pos.y + 0.08 + Math.random() * 0.1;
      positions[i * 3 + 2] = pos.z + Math.sin(a) * r;
      const spd = 0.8 + Math.random() * 1.4;
      vel.push(Math.cos(a) * spd, 0.65 + Math.random() * 0.9, Math.sin(a) * spd);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe4dac4,
      map: getDustTexture(),
      size: 0.46,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.add(pts, 0.42, (k, dt) => {
      const drag = Math.exp(-3.5 * dt);
      for (let i = 0; i < count; i++) {
        positions[i * 3] += vel[i * 3] * dt;
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3] *= drag;
        vel[i * 3 + 2] *= drag;
        vel[i * 3 + 1] -= 1.2 * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.size = 0.46 + k * 0.42;
      mat.opacity = 0.58 * (1 - k) * (1 - k);
    });
  }

  /** Lingkaran sihir elemen berputar di tanah + pilar cahaya naik saat Ulti. */
  ultiCircle(pos: Vec3Like, color: number, dur = 0.85): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.12, pos.z);

    const outerMat = this.addMat(color, 0.85);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.48, 48).rotateX(-Math.PI / 2), outerMat);
    group.add(outerRing);

    const midMat = this.addMat(0xffffff, 0.65);
    const midRing = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.66, 36).rotateX(-Math.PI / 2), midMat);
    midRing.position.y = 0.02;
    group.add(midRing);

    const hexGroup = new THREE.Group();
    hexGroup.position.y = 0.03;
    const hexMat1 = this.addMat(color, 0.78);
    const hex1 = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.32, 6).rotateX(-Math.PI / 2), hexMat1);
    hexGroup.add(hex1);
    const hexMat2 = this.addMat(color, 0.72);
    const hex2 = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.32, 6).rotateX(-Math.PI / 2), hexMat2);
    hex2.rotation.y = Math.PI / 6;
    hexGroup.add(hex2);
    // 6 sinar rune radial.
    const spokeMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const smat = this.addMat(color, 0.75);
      spokeMats.push(smat);
      const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.05).rotateX(-Math.PI / 2), smat);
      spoke.position.set(Math.sin(a) * 1.72, 0.01, Math.cos(a) * 1.72);
      spoke.rotation.y = a;
      hexGroup.add(spoke);
    }
    group.add(hexGroup);

    // Pilar cahaya utama & inti terang yang meluncur ke langit.
    const pillarMat = this.addMat(color, 0.52);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.55, 10.5, 18, 1, true), pillarMat);
    pillar.position.y = 5.25;
    group.add(pillar);

    const coreMat = this.addMat(0xffffff, 0.45);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.62, 11.5, 14, 1, true), coreMat);
    core.position.y = 5.75;
    group.add(core);

    this.add(group, dur, (k, dt) => {
      const open = 1 - Math.pow(1 - Math.min(1, k * 3.2), 3);
      const fade = k < 0.14 ? k / 0.14 : k > 0.7 ? (1 - k) / 0.3 : 1;
      const ringScale = 0.35 + 0.75 * open + k * 0.18;
      outerRing.scale.setScalar(ringScale);
      midRing.scale.setScalar(ringScale * 0.96);
      hexGroup.scale.setScalar(ringScale);

      outerRing.rotation.y += dt * 2.6;
      midRing.rotation.y -= dt * 3.8;
      hexGroup.rotation.y -= dt * 3.2;

      const pillarH = 0.15 + 0.95 * Math.min(1, k * 2.4);
      const pillarW = 0.45 + 0.65 * open + (k > 0.5 ? (k - 0.5) * 0.9 : 0);
      pillar.scale.set(pillarW, pillarH, pillarW);
      pillar.position.y = 5.25 * pillarH;
      pillar.rotation.y += dt * 2.0;

      core.scale.set(pillarW * 0.85, pillarH * 1.05, pillarW * 0.85);
      core.position.y = 5.75 * pillarH * 1.05;

      outerMat.opacity = 0.88 * fade;
      midMat.opacity = 0.62 * fade;
      hexMat1.opacity = 0.78 * fade;
      hexMat2.opacity = 0.72 * fade;
      for (const sm of spokeMats) sm.opacity = 0.75 * fade;
      pillarMat.opacity = 0.48 * fade * (k > 0.45 ? 1.15 : 0.85);
      coreMat.opacity = 0.42 * fade;
    });
  }

  /** Cincin udara tegak lurus + garis streak kecepatan sepanjang arah Dash. */
  dashBurst(pos: Vec3Like, dirX: number, dirZ: number, color: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const yaw = Math.atan2(nx, nz);

    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.88, pos.z);
    group.rotation.y = yaw;

    // Cincin udara tegak lurus arah gerak (bidang XY lokal).
    const ringMat = this.addMat(color, 0.88);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.82, 28), ringMat);
    group.add(ring);

    const innerMat = this.addMat(0xffffff, 0.72);
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), innerMat);
    innerRing.position.z = 0.35;
    group.add(innerRing);

    // Garis streak kecepatan di sepanjang sumbu Z lokal.
    const streakMats: THREE.MeshBasicMaterial[] = [];
    const streaks: THREE.Mesh[] = [];
    const offsets: [number, number, number][] = [
      [-0.55, 0.25, -0.3],
      [0.55, 0.2, -0.35],
      [-0.42, -0.22, -0.15],
      [0.45, -0.18, -0.2],
      [0, 0.48, -0.25],
      [0.12, -0.36, -0.4],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy, oz] = offsets[i];
      const smat = this.addMat(i % 2 === 0 ? color : 0xffffff, 0.82);
      streakMats.push(smat);
      const streak = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 1.85, 6, 1, true).rotateX(Math.PI / 2), smat);
      streak.position.set(ox, oy, oz);
      group.add(streak);
      streaks.push(streak);
    }

    this.add(group, 0.34, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      ring.scale.setScalar(0.42 + e * 1.45);
      ring.position.z = -0.35 * e;
      innerRing.scale.setScalar(0.35 + e * 1.15);
      innerRing.position.z = 0.45 - 0.3 * e;
      ringMat.opacity = 0.88 * (1 - k);
      innerMat.opacity = 0.72 * (1 - k);
      for (let i = 0; i < streaks.length; i++) {
        streaks[i].position.z += 5.5 * dt;
        streaks[i].scale.set(1 - k * 0.4, 1 - k * 0.4, 0.7 + e * 1.15);
        streakMats[i].opacity = 0.82 * (1 - k) * (1 - k * 0.4);
      }
    });
  }

  /** Cincin tebasan 360° menyala untuk Basic Attack tipe 2 (Putaran 360°). */
  spinSlash(pos: Vec3Like, color: number, radius = 2.95): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.96, pos.z);
    group.rotation.z = 0.07;

    const outerMat = this.addMat(color, 0.9);
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.56, 1.0, 48).rotateX(-Math.PI / 2), outerMat);
    group.add(outer);

    const coreMat = this.addMat(0xffffff, 0.75);
    const core = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.97, 48).rotateX(-Math.PI / 2), coreMat);
    core.position.y = 0.02;
    group.add(core);

    // Busur kilatan tambahan agar arah putaran terlihat jelas.
    const arcMat = this.addMat(color, 0.92);
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.68, 1.04, 32, 1, 0, Math.PI * 1.35).rotateX(-Math.PI / 2), arcMat);
    arc.position.y = 0.04;
    group.add(arc);

    this.add(group, 0.34, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      const s = radius * (0.55 + 0.52 * e);
      outer.scale.setScalar(s);
      core.scale.setScalar(s * 0.98);
      arc.scale.setScalar(s * 1.02);
      group.rotation.y += dt * 18;
      const fade = 1 - k * k;
      outerMat.opacity = 0.85 * fade;
      coreMat.opacity = 0.72 * (1 - k);
      arcMat.opacity = 0.92 * fade;
    });
  }

  /** Cincin lambang sihir elemen di sekitar karakter + kilatan busur energi ke depan saat Skill E. */
  skillCastBurst(pos: Vec3Like, facing: number, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 0.14, pos.z);
    group.rotation.y = facing;

    const outerMat = this.addMat(color, 0.88);
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.44, 36).rotateX(-Math.PI / 2), outerMat);
    group.add(outerRing);

    const innerMat = this.addMat(0xffffff, 0.72);
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.02, 32).rotateX(-Math.PI / 2), innerMat);
    innerRing.position.y = 0.02;
    group.add(innerRing);

    const crestMat = this.addMat(color, 0.82);
    const crest = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 6).rotateX(-Math.PI / 2), crestMat);
    crest.position.y = 0.03;
    group.add(crest);

    const tickMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tmat = this.addMat(i % 2 === 0 ? color : 0xffffff, 0.78);
      tickMats.push(tmat);
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.48).rotateX(-Math.PI / 2), tmat);
      tick.position.set(Math.sin(a) * 1.15, 0.04, Math.cos(a) * 1.15);
      tick.rotation.y = a;
      crest.add(tick);
    }

    // Busur energi meluncur ke depan (+Z lokal).
    const arcGroup = new THREE.Group();
    arcGroup.position.set(0, 0.88, 0.35);
    arcGroup.rotation.z = 0.08;
    const arcMat = this.addMat(color, 0.92);
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1.48, 24, 1, -Math.PI / 2 - 0.88, 1.76).rotateX(-Math.PI / 2),
      arcMat,
    );
    arcGroup.add(arc);
    const arcCoreMat = this.addMat(0xffffff, 0.85);
    const arcCore = new THREE.Mesh(
      new THREE.RingGeometry(1.08, 1.28, 24, 1, -Math.PI / 2 - 0.72, 1.44).rotateX(-Math.PI / 2),
      arcCoreMat,
    );
    arcCore.position.y = 0.02;
    arcGroup.add(arcCore);
    group.add(arcGroup);

    this.add(group, 0.44, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      const s = 0.45 + 0.95 * e;
      outerRing.scale.setScalar(s);
      innerRing.scale.setScalar(s * 0.96);
      crest.scale.setScalar(0.5 + 0.82 * e);
      outerRing.rotation.y += dt * 4.2;
      crest.rotation.y -= dt * 5.6;

      arcGroup.position.z = 0.35 + e * 2.15;
      arcGroup.scale.setScalar(0.62 + e * 0.95);

      const fade = 1 - k * k;
      outerMat.opacity = 0.88 * fade;
      innerMat.opacity = 0.72 * (1 - k);
      crestMat.opacity = 0.82 * fade;
      for (const tm of tickMats) tm.opacity = 0.78 * fade;
      arcMat.opacity = 0.92 * (1 - k);
      arcCoreMat.opacity = 0.85 * Math.max(0, 1 - k * 1.25);
    });
  }

  /** Pusaran angin Anemo: cincin pusaran & garis angin spiral menarik ke dalam. */
  anemoVortex(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Cincin hisap tanah yang mengecil ke pusat.
    const suctionMat = this.addMat(color, 0.78);
    const suctionRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 40).rotateX(-Math.PI / 2), suctionMat);
    suctionRing.position.y = 0.14;
    group.add(suctionRing);

    const suctionMat2 = this.addMat(0xffffff, 0.55);
    const suctionRing2 = new THREE.Mesh(new THREE.RingGeometry(0.88, 0.98, 36).rotateX(-Math.PI / 2), suctionMat2);
    suctionRing2.position.y = 0.18;
    group.add(suctionRing2);

    // Cincin pusaran bertingkat.
    const rings: THREE.Mesh[] = [];
    const ringMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const r = 1.2 + i * 0.62;
      const mat = this.addMat(i % 2 === 0 ? color : 0xc8fff2, 0.76);
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08 + i * 0.015, 6, 30).rotateX(Math.PI / 2), mat);
      mesh.position.y = 0.45 + i * 0.95;
      mesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.18;
      group.add(mesh);
      rings.push(mesh);
      ringMats.push(mat);
    }

    // Garis streak angin spiral tertarik ke pusat.
    const streakCount = 8;
    const streaks: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; a0: number; r0: number; h0: number; spd: number }[] = [];
    for (let i = 0; i < streakCount; i++) {
      const a0 = (i / streakCount) * Math.PI * 2;
      const r0 = 3.8 + (i % 3) * 1.1;
      const h0 = 0.35 + (i % 4) * 0.55;
      const mat = this.addMat(i % 2 === 0 ? color : 0xffffff, 0.82);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.075, 1.8, 6, 1, true).rotateZ(Math.PI / 2), mat);
      group.add(mesh);
      streaks.push({ mesh, mat, a0, r0, h0, spd: 5.5 + (i % 3) * 1.3 });
    }

    // Partikel angin yang ikut tersedot memutar ke pusat.
    const pCount = 28;
    const pPos = new Float32Array(pCount * 3);
    const pMeta: { a: number; r: number; y: number; spd: number }[] = [];
    for (let i = 0; i < pCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.6 + Math.random() * 4.4;
      const y = 0.25 + Math.random() * 2.4;
      pMeta.push({ a, r, y, spd: 4.5 + Math.random() * 3.5 });
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xd8fff6,
      size: 0.28,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(pGeo, pMat);
    pts.frustumCulled = false;
    group.add(pts);

    this.add(group, 1.0, (k, dt) => {
      const fade = k < 0.1 ? k / 0.1 : k > 0.72 ? (1 - k) / 0.28 : 1;
      const pull1 = 1 - ((k * 1.7) % 1);
      const pull2 = 1 - ((k * 1.7 + 0.5) % 1);
      suctionRing.scale.setScalar(0.8 + pull1 * 6.8);
      suctionRing2.scale.setScalar(0.6 + pull2 * 5.8);
      suctionMat.opacity = 0.72 * fade * Math.sin(pull1 * Math.PI);
      suctionMat2.opacity = 0.52 * fade * Math.sin(pull2 * Math.PI);

      for (let i = 0; i < rings.length; i++) {
        rings[i].rotation.y += dt * (7.5 + i * 1.8);
        const s = 1.15 - k * 0.42;
        rings[i].scale.setScalar(s);
        rings[i].position.y = 0.4 + i * 0.92 + k * 0.85;
        ringMats[i].opacity = 0.76 * fade;
      }

      for (let i = 0; i < streaks.length; i++) {
        const st = streaks[i];
        const a = st.a0 + k * st.spd;
        const r = st.r0 * (1 - k * 0.78);
        const y = st.h0 + k * 2.6;
        st.mesh.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        st.mesh.rotation.set(0.18, -a + Math.PI / 2, 0.22);
        st.mat.opacity = 0.82 * fade;
      }

      for (let i = 0; i < pCount; i++) {
        const m = pMeta[i];
        m.a += m.spd * dt;
        const r = m.r * (1 - k * 0.82);
        const y = m.y + k * 2.3;
        pPos[i * 3] = Math.cos(m.a) * r;
        pPos[i * 3 + 1] = y;
        pPos[i * 3 + 2] = Math.sin(m.a) * r;
      }
      pGeo.attributes.position.needsUpdate = true;
      pMat.opacity = 0.9 * fade;
    });
  }

  /** Gelombang kejut Geo: duri batu/kristal emas bermunculan melingkar + cincin heksagonal menyala. */
  geoShockwave(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Cincin heksagonal menyala di tanah.
    const hexOuterMat = this.addMat(color, 0.9);
    const hexOuter = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 6).rotateX(-Math.PI / 2), hexOuterMat);
    hexOuter.position.y = 0.14;
    group.add(hexOuter);

    const hexInnerMat = this.addMat(0xfff0b8, 0.78);
    const hexInner = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 6).rotateX(-Math.PI / 2), hexInnerMat);
    hexInner.position.y = 0.17;
    hexInner.rotation.y = Math.PI / 6;
    group.add(hexInner);

    // Duri kristal/batu emas bermunculan secara radial.
    const spikes: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; h: number; delay: number }[] = [];
    const spikeCount = 10;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2 + (i % 2) * 0.14;
      const dist = i % 2 === 0 ? 2.4 : 4.1;
      const h = i % 2 === 0 ? 2.15 : 1.75;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? color : 0xffe082,
        emissive: color,
        emissiveIntensity: 0.95,
        roughness: 0.25,
        metalness: 0.35,
        transparent: true,
        opacity: 0.94,
        flatShading: true,
      });
      const geo = new THREE.ConeGeometry(i % 2 === 0 ? 0.34 : 0.28, h, 5);
      geo.translate(0, h * 0.5, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(Math.cos(a) * dist, -0.1, Math.sin(a) * dist);
      mesh.rotation.y = -a;
      mesh.rotation.z = -0.26 - (i % 2) * 0.1;
      mesh.scale.set(1, 0.01, 1);
      group.add(mesh);
      spikes.push({ mesh, mat, h, delay: i % 2 === 0 ? 0 : 0.08 });
    }

    this.add(group, 0.78, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      hexOuter.scale.setScalar(0.8 + e * 4.8);
      hexInner.scale.setScalar(0.6 + e * 4.2);
      hexOuter.rotation.y += dt * 0.85;
      hexInner.rotation.y -= dt * 1.1;
      const ringFade = 1 - k * k;
      hexOuterMat.opacity = 0.9 * ringFade;
      hexInnerMat.opacity = 0.78 * (1 - k);

      for (const sp of spikes) {
        const lk = Math.max(0, Math.min(1, (k - sp.delay) / (1 - sp.delay)));
        const erupt = lk < 0.2 ? 1 - Math.pow(1 - lk / 0.2, 3) : 1;
        const sink = lk > 0.65 ? 1 - (lk - 0.65) / 0.35 : 1;
        sp.mesh.scale.set(0.85 + 0.2 * erupt, Math.max(0.01, erupt * sink), 0.85 + 0.2 * erupt);
        sp.mat.opacity = 0.94 * sink;
      }
    });
  }

  /** Sambaran petir bercabang Electro + bola percikan menyala di titik target. */
  electroChainFx(from: Vec3Like, to: Vec3Like, color: number): void {
    const group = new THREE.Group();
    const dir = new THREE.Vector3(to.x - from.x, to.y - from.y, to.z - from.z);
    const len = Math.max(0.1, dir.length());
    dir.normalize();
    const perp1 = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp1.lengthSq() < 0.01) perp1.set(1, 0, 0);
    perp1.normalize();
    const perp2 = new THREE.Vector3().crossVectors(dir, perp1).normalize();

    const makeJagged = (segs: number, amp: number, col: number, op: number): { line: THREE.Line; mat: THREE.LineBasicMaterial; pts: THREE.Vector3[] } => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const endMask = i === 0 || i === segs ? 0 : Math.sin(t * Math.PI);
        const o1 = (Math.random() - 0.5) * len * amp * endMask;
        const o2 = (Math.random() - 0.5) * len * amp * endMask;
        pts.push(
          new THREE.Vector3(
            from.x + dir.x * len * t + perp1.x * o1 + perp2.x * o2,
            from.y + dir.y * len * t + perp1.y * o1 + perp2.y * o2,
            from.z + dir.z * len * t + perp1.z * o1 + perp2.z * o2,
          ),
        );
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: col,
        transparent: true,
        opacity: op,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      group.add(line);
      return { line, mat, pts };
    };

    const lineMats: THREE.LineBasicMaterial[] = [];
    const mainBolt = makeJagged(10, 0.16, 0xffffff, 1.0);
    const arcA = makeJagged(10, 0.28, color, 0.92);
    const arcB = makeJagged(9, 0.24, 0xd9b8ff, 0.85);
    lineMats.push(mainBolt.mat, arcA.mat, arcB.mat);

    // 3 cabang petir liar dari titik tengah lintasan.
    for (let f = 0; f < 3; f++) {
      const idx = 2 + f * 3;
      const origin = mainBolt.pts[Math.min(mainBolt.pts.length - 2, idx)];
      const fPts = [origin.clone()];
      const branchDir = dir
        .clone()
        .multiplyScalar(0.5)
        .addScaledVector(perp1, (f % 2 === 0 ? 1 : -1) * (0.65 + Math.random() * 0.45))
        .addScaledVector(perp2, (Math.random() - 0.5) * 0.8)
        .normalize();
      let cur = origin.clone();
      for (let s = 1; s <= 3; s++) {
        cur = cur
          .clone()
          .addScaledVector(branchDir, 0.45 + Math.random() * 0.3)
          .addScaledVector(perp1, (Math.random() - 0.5) * 0.35)
          .addScaledVector(perp2, (Math.random() - 0.5) * 0.35);
        fPts.push(cur);
      }
      const fMat = new THREE.LineBasicMaterial({
        color: f === 1 ? 0xffffff : color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const fLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(fPts), fMat);
      fLine.frustumCulled = false;
      group.add(fLine);
      lineMats.push(fMat);
    }

    // Bola percikan listrik di titik target.
    const orbGroup = new THREE.Group();
    orbGroup.position.set(to.x, to.y, to.z);
    const orbCoreMat = this.addMat(0xffffff, 0.92);
    const orbCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), orbCoreMat);
    orbGroup.add(orbCore);
    const orbHaloMat = this.addMat(color, 0.65);
    const orbHalo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), orbHaloMat);
    orbGroup.add(orbHalo);
    const sparkRingMat1 = this.addMat(color, 0.88);
    const sparkRing1 = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 20), sparkRingMat1);
    orbGroup.add(sparkRing1);
    const sparkRingMat2 = this.addMat(0xffffff, 0.75);
    const sparkRing2 = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 20), sparkRingMat2);
    sparkRing2.rotation.y = Math.PI / 2;
    orbGroup.add(sparkRing2);
    group.add(orbGroup);

    // Percikan radial cepat di target.
    const sCount = 16;
    const sPos = new Float32Array(sCount * 3);
    const sVel: number[] = [];
    for (let i = 0; i < sCount; i++) {
      sPos[i * 3] = to.x;
      sPos[i * 3 + 1] = to.y;
      sPos[i * 3 + 2] = to.z;
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.5) * Math.PI;
      const spd = 4.5 + Math.random() * 5.5;
      sVel.push(Math.cos(el) * Math.cos(a) * spd, Math.sin(el) * spd + 1.2, Math.cos(el) * Math.sin(a) * spd);
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const sMat = new THREE.PointsMaterial({
      color: 0xe6d4ff,
      size: 0.26,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const sparks = new THREE.Points(sGeo, sMat);
    sparks.frustumCulled = false;
    group.add(sparks);

    this.add(group, 0.38, (k, dt) => {
      const flicker = 0.72 + 0.28 * Math.abs(Math.sin(k * 42));
      const fade = 1 - k;
      for (const lm of lineMats) lm.opacity = fade * flicker;

      const orbS = 0.6 + Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.95;
      orbCore.scale.setScalar(orbS * (1 - k * 0.4));
      orbHalo.scale.setScalar(0.55 + k * 1.35);
      sparkRing1.rotation.z += dt * 14;
      sparkRing1.rotation.x += dt * 9;
      sparkRing2.rotation.y += dt * 16;
      sparkRing2.rotation.z -= dt * 10;
      sparkRing1.scale.setScalar(0.6 + k * 1.25);
      sparkRing2.scale.setScalar(0.5 + k * 1.15);
      orbCoreMat.opacity = 0.92 * fade;
      orbHaloMat.opacity = 0.65 * fade * fade;
      sparkRingMat1.opacity = 0.88 * fade * flicker;
      sparkRingMat2.opacity = 0.75 * fade * flicker;

      for (let i = 0; i < sCount; i++) {
        sPos[i * 3] += sVel[i * 3] * dt;
        sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt;
        sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
      }
      sGeo.attributes.position.needsUpdate = true;
      sMat.opacity = 1 - k * k;
    });
  }

  /** Sulur penyembuh Dendro: spiral sulur zamrud naik + kelopak/kilau penyembuh melayang. */
  dendroVines(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Kelopak bunga menyala di tanah.
    const flowerGroup = new THREE.Group();
    flowerGroup.position.y = 0.14;
    const petalGroundMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pmat = this.addMat(i % 2 === 0 ? color : 0xc6ff8a, 0.74);
      petalGroundMats.push(pmat);
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.95, 5).rotateX(-Math.PI / 2), pmat);
      leaf.scale.set(0.42, 1, 1.45);
      leaf.position.set(Math.sin(a) * 1.8, 0, Math.cos(a) * 1.8);
      leaf.rotation.y = a;
      flowerGroup.add(leaf);
    }
    group.add(flowerGroup);

    // 5 sulur spiral zamrud tumbuh ke atas.
    const vines: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
    for (let i = 0; i < 5; i++) {
      const baseA = (i / 5) * Math.PI * 2;
      const baseR = 1.45 + (i % 2) * 1.55;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const a = baseA + u * Math.PI * 1.45;
        const r = baseR * (1 - u * 0.25) + Math.sin(u * Math.PI) * 0.35;
        pts.push(new THREE.Vector3(Math.cos(a) * r, u * 3.1, Math.sin(a) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 18, 0.085, 6, false);
      const mat = this.addMat(i % 2 === 0 ? color : 0xb5ff6e, 0.85);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(1, 0.01, 1);
      group.add(mesh);
      vines.push({ mesh, mat });
    }

    // Kelopak melayang penyembuh.
    const floatPetals: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; a0: number; r: number; y0: number; spd: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const mat = this.addMat(i % 2 === 0 ? 0xd8ff9c : color, 0.9);
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat);
      mesh.scale.set(1.2, 0.35, 0.75);
      group.add(mesh);
      floatPetals.push({
        mesh,
        mat,
        a0: (i / 10) * Math.PI * 2,
        r: 0.9 + (i % 4) * 0.95,
        y0: 0.3 + (i % 3) * 0.45,
        spd: 2.2 + (i % 3) * 0.8,
      });
    }

    // Kilau penyembuh naik perlahan.
    const spCount = 24;
    const spPos = new Float32Array(spCount * 3);
    const spSpd: number[] = [];
    for (let i = 0; i < spCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() * 4.2;
      spPos[i * 3] = Math.cos(a) * r;
      spPos[i * 3 + 1] = 0.2 + Math.random() * 1.4;
      spPos[i * 3 + 2] = Math.sin(a) * r;
      spSpd.push(1.4 + Math.random() * 2.1);
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const spMat = new THREE.PointsMaterial({
      color: 0xe6ffb8,
      size: 0.28,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const sparkles = new THREE.Points(spGeo, spMat);
    sparkles.frustumCulled = false;
    group.add(sparkles);

    this.add(group, 0.95, (k, dt) => {
      const grow = 1 - Math.pow(1 - Math.min(1, k * 2.6), 3);
      const fade = k > 0.68 ? (1 - k) / 0.32 : 1;

      flowerGroup.scale.setScalar(0.55 + grow * 1.55);
      flowerGroup.rotation.y += dt * 1.4;
      for (const pm of petalGroundMats) pm.opacity = 0.72 * fade;

      for (const v of vines) {
        v.mesh.scale.set(0.75 + grow * 0.35, Math.max(0.02, grow), 0.75 + grow * 0.35);
        v.mesh.rotation.y += dt * 1.8;
        v.mat.opacity = 0.85 * fade;
      }

      for (const fp of floatPetals) {
        const a = fp.a0 + k * fp.spd;
        fp.mesh.position.set(Math.cos(a) * fp.r, fp.y0 + k * 2.8, Math.sin(a) * fp.r);
        fp.mesh.rotation.x += dt * 4.5;
        fp.mesh.rotation.y += dt * 5.2;
        fp.mat.opacity = 0.9 * fade;
      }

      for (let i = 0; i < spCount; i++) {
        spPos[i * 3 + 1] += spSpd[i] * dt;
      }
      spGeo.attributes.position.needsUpdate = true;
      spMat.opacity = 0.92 * fade;
    });
  }

  /** Gelombang air Hydro: puncak gelombang sabit transparan + cipratan buih melaju ke depan. */
  hydroWave(pos: Vec3Like, dirX: number, dirZ: number, color: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const yaw = Math.atan2(dirX / len, dirZ / len);

    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    group.rotation.y = yaw;

    const wavePivot = new THREE.Group();
    wavePivot.position.set(0, 0.1, 0.9);
    group.add(wavePivot);

    // Tubuh gelombang sabit melengkung menghadap +Z.
    const bodyMat = this.addMat(color, 0.76);
    const waveBody = new THREE.Mesh(
      new THREE.CylinderGeometry(2.05, 2.55, 1.75, 20, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
      bodyMat,
    );
    waveBody.position.y = 0.95;
    waveBody.rotation.x = 0.18;
    wavePivot.add(waveBody);

    // Lapisan buih puncak gelombang terang.
    const foamMat = this.addMat(0xe6faff, 0.88);
    const foamCrest = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.19, 6, 20, Math.PI * 0.76)
        .rotateX(Math.PI / 2)
        .rotateY(-(Math.PI / 2 - Math.PI * 0.38)),
      foamMat,
    );
    foamCrest.position.set(0, 1.78, 0.16);
    wavePivot.add(foamCrest);

    // Jejak busur air menyala di permukaan tanah.
    const wakeMat = this.addMat(color, 0.75);
    const wake = new THREE.Mesh(
      new THREE.RingGeometry(1.65, 2.65, 24, 1, -Math.PI / 2 - 0.78, 1.56).rotateX(-Math.PI / 2),
      wakeMat,
    );
    wake.position.y = 0.08;
    wavePivot.add(wake);

    // Cipratan buih & tetesan berkilau melaju ke depan.
    const sCount = 34;
    const sPos = new Float32Array(sCount * 3);
    const sVel: number[] = [];
    for (let i = 0; i < sCount; i++) {
      const spread = (Math.random() - 0.5) * 3.2;
      sPos[i * 3] = spread;
      sPos[i * 3 + 1] = 0.4 + Math.random() * 1.4;
      sPos[i * 3 + 2] = 0.6 + Math.random() * 1.2;
      sVel.push(spread * 1.15, 2.5 + Math.random() * 3.5, 11.5 + Math.random() * 6.5);
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const sMat = new THREE.PointsMaterial({
      color: 0xd9f7ff,
      size: 0.32,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const spray = new THREE.Points(sGeo, sMat);
    spray.frustumCulled = false;
    group.add(spray);

    this.add(group, 0.62, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 2.2);
      const crestH = Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.85) + 0.25;
      wavePivot.position.z = 0.9 + e * 9.2;
      wavePivot.scale.set(0.7 + e * 1.35, Math.max(0.25, crestH * 1.05), 0.75 + e * 0.55);

      const fade = k > 0.6 ? (1 - k) / 0.4 : 1;
      bodyMat.opacity = 0.76 * fade;
      foamMat.opacity = 0.88 * fade;
      wakeMat.opacity = 0.72 * (1 - k);

      for (let i = 0; i < sCount; i++) {
        sPos[i * 3] += sVel[i * 3] * dt;
        sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt;
        sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
        sVel[i * 3 + 1] -= 9.5 * dt;
      }
      sGeo.attributes.position.needsUpdate = true;
      sMat.opacity = 0.94 * (1 - k * k);
    });
  }

  /** Ledakan api Pyro: kubah bara membesar + pilar kobaran api & percikan bara naik. */
  pyroNova(pos: Vec3Like, dirX: number, dirZ: number, color: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const yaw = Math.atan2(dirX / len, dirZ / len);

    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    group.rotation.y = yaw;

    // Kubah bara api yang mengembang cepat.
    const domeMat = this.addMat(color, 0.58);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      domeMat,
    );
    dome.position.y = 0.05;
    group.add(dome);

    const coreMat = this.addMat(0xffdf88, 0.76);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      coreMat,
    );
    core.position.y = 0.05;
    group.add(core);

    // Cincin hangus menyala di tanah.
    const scorchMat = this.addMat(color, 0.88);
    const scorch = new THREE.Mesh(new THREE.RingGeometry(0.68, 1.0, 36).rotateX(-Math.PI / 2), scorchMat);
    scorch.position.y = 0.14;
    group.add(scorch);

    // 6 pilar lidah api di sekeliling ledakan.
    const flames: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; h: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dist = i === 0 ? 0.5 : 2.35 + (i % 2) * 1.15;
      const h = i === 0 ? 3.8 : 2.6 + (i % 3) * 0.65;
      const fMat = this.addMat(i % 2 === 0 ? color : 0xffb347, 0.82);
      const geo = new THREE.ConeGeometry(i === 0 ? 0.95 : 0.62, h, 8, 1, true);
      geo.translate(0, h * 0.5, 0);
      const mesh = new THREE.Mesh(geo, fMat);
      mesh.position.set(Math.sin(a) * dist, 0.05, Math.cos(a) * dist + (i === 0 ? 0.5 : 0));
      group.add(mesh);
      flames.push({ mesh, mat: fMat, h });
    }

    // Percikan bara panas naik.
    const eCount = 32;
    const ePos = new Float32Array(eCount * 3);
    const eVel: number[] = [];
    for (let i = 0; i < eCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.4;
      ePos[i * 3] = Math.cos(a) * r;
      ePos[i * 3 + 1] = 0.2 + Math.random() * 0.8;
      ePos[i * 3 + 2] = Math.sin(a) * r;
      const out = 2.5 + Math.random() * 5.0;
      eVel.push(Math.cos(a) * out, 3.8 + Math.random() * 5.5, Math.sin(a) * out + 1.4);
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    const eMat = new THREE.PointsMaterial({
      color: 0xffd27a,
      size: 0.34,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const embers = new THREE.Points(eGeo, eMat);
    embers.frustumCulled = false;
    group.add(embers);

    this.add(group, 0.72, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      dome.scale.set(0.6 + e * 4.5, 0.5 + e * 3.1, 0.6 + e * 4.5);
      core.scale.set(0.4 + e * 2.8, 0.4 + e * 2.2, 0.4 + e * 2.8);
      scorch.scale.setScalar(0.8 + e * 4.6);

      domeMat.opacity = 0.58 * (1 - k);
      coreMat.opacity = 0.76 * Math.max(0, 1 - k * 1.65);
      scorchMat.opacity = 0.88 * (1 - k * k);

      const flameFade = k > 0.5 ? (1 - k) / 0.5 : 1;
      for (let i = 0; i < flames.length; i++) {
        const fl = flames[i];
        const flicker = 0.88 + 0.16 * Math.sin(k * 36 + i * 1.7);
        const rise = Math.min(1, k * 4.2);
        fl.mesh.scale.set(0.75 + e * 0.45, Math.max(0.05, rise * flicker), 0.75 + e * 0.45);
        fl.mesh.rotation.y += dt * (i % 2 === 0 ? 4.5 : -4.5);
        fl.mat.opacity = 0.82 * flameFade;
      }

      const drag = Math.exp(-2.2 * dt);
      for (let i = 0; i < eCount; i++) {
        ePos[i * 3] += eVel[i * 3] * dt;
        ePos[i * 3 + 1] += eVel[i * 3 + 1] * dt;
        ePos[i * 3 + 2] += eVel[i * 3 + 2] * dt;
        eVel[i * 3] *= drag;
        eVel[i * 3 + 2] *= drag;
        eVel[i * 3 + 1] -= 2.4 * dt;
      }
      eGeo.attributes.position.needsUpdate = true;
      eMat.opacity = 0.96 * (1 - k * k);
    });
  }

  /** Embusan es Cryo: kipas serpihan es tajam bermunculan + kabut kristal embun beku ke depan. */
  cryoCone(pos: Vec3Like, dirX: number, dirZ: number, color: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const yaw = Math.atan2(dirX / len, dirZ / len);

    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    group.rotation.y = yaw;

    // Sektor embun beku di tanah mengarah +Z.
    const frostMat = this.addMat(color, 0.78);
    const frostSector = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 1.0, 24, 1, -Math.PI / 2 - 0.58, 1.16).rotateX(-Math.PI / 2),
      frostMat,
    );
    frostSector.position.y = 0.14;
    group.add(frostSector);

    // 3 baris kipas serpihan es bergerigi bermunculan beruntun.
    const shards: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; delay: number }[] = [];
    const rows: { dist: number; angles: number[]; h: number; r: number; delay: number }[] = [
      { dist: 2.1, angles: [-0.34, 0, 0.34], h: 1.45, r: 0.22, delay: 0.0 },
      { dist: 4.3, angles: [-0.46, -0.16, 0.16, 0.46], h: 1.95, r: 0.27, delay: 0.07 },
      { dist: 6.7, angles: [-0.5, -0.25, 0, 0.25, 0.5], h: 2.35, r: 0.31, delay: 0.14 },
    ];
    for (const row of rows) {
      for (let i = 0; i < row.angles.length; i++) {
        const ang = row.angles[i];
        const mat = new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? color : 0xe4faff,
          emissive: color,
          emissiveIntensity: 0.85,
          roughness: 0.16,
          metalness: 0.25,
          transparent: true,
          opacity: 0.88,
          flatShading: true,
        });
        const geo = new THREE.ConeGeometry(row.r, row.h, 5);
        geo.translate(0, row.h * 0.5, 0);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(Math.sin(ang) * row.dist, -0.05, Math.cos(ang) * row.dist);
        mesh.rotation.y = ang;
        mesh.rotation.x = 0.28 + (i % 2) * 0.08;
        mesh.scale.set(1, 0.01, 1);
        group.add(mesh);
        shards.push({ mesh, mat, delay: row.delay });
      }
    }

    // Kabut kristal salju meluncur ke depan dalam kerucut.
    const mCount = 30;
    const mPos = new Float32Array(mCount * 3);
    const mVel: number[] = [];
    for (let i = 0; i < mCount; i++) {
      const ang = (Math.random() - 0.5) * 1.05;
      const spd = 6.5 + Math.random() * 8.5;
      mPos[i * 3] = Math.sin(ang) * 0.8;
      mPos[i * 3 + 1] = 0.5 + Math.random() * 1.2;
      mPos[i * 3 + 2] = Math.cos(ang) * 0.8;
      mVel.push(Math.sin(ang) * spd, (Math.random() - 0.35) * 2.0, Math.cos(ang) * spd);
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    const mMat = new THREE.PointsMaterial({
      color: 0xe6fbff,
      size: 0.3,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const mist = new THREE.Points(mGeo, mMat);
    mist.frustumCulled = false;
    group.add(mist);

    this.add(group, 0.75, (k, dt) => {
      const e = 1 - Math.pow(1 - k, 3);
      frostSector.scale.setScalar(1.2 + e * 7.2);
      frostMat.opacity = 0.78 * (1 - k * k);

      for (const sh of shards) {
        const lk = Math.max(0, Math.min(1, (k - sh.delay) / (1 - sh.delay)));
        const erupt = lk < 0.18 ? 1 - Math.pow(1 - lk / 0.18, 3) : 1;
        const melt = lk > 0.65 ? 1 - (lk - 0.65) / 0.35 : 1;
        sh.mesh.scale.set(0.85 + 0.2 * erupt, Math.max(0.01, erupt * melt), 0.85 + 0.2 * erupt);
        sh.mat.opacity = 0.88 * melt;
      }

      const drag = Math.exp(-2.8 * dt);
      for (let i = 0; i < mCount; i++) {
        mPos[i * 3] += mVel[i * 3] * dt;
        mPos[i * 3 + 1] += mVel[i * 3 + 1] * dt;
        mPos[i * 3 + 2] += mVel[i * 3 + 2] * dt;
        mVel[i * 3] *= drag;
        mVel[i * 3 + 2] *= drag;
        mVel[i * 3 + 1] -= 1.2 * dt;
      }
      mGeo.attributes.position.needsUpdate = true;
      mMat.opacity = 0.92 * (1 - k * k);
    });
  }

  /** Gelombang auman bos berlapis + partikel energi naik. */
  bossRoarWave(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // 3 gelombang kejut mengembang bertahap (tanah, cincin tengah, inti putih).
    const r1Mat = this.addMat(color, 0.88);
    const r1 = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 40).rotateX(-Math.PI / 2), r1Mat);
    r1.position.y = -2.1;
    group.add(r1);

    const r2Mat = this.addMat(color, 0.82);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.11, 8, 36).rotateX(Math.PI / 2), r2Mat);
    group.add(r2);

    const r3Mat = this.addMat(0xfff0d4, 0.75);
    const r3 = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.98, 36).rotateX(-Math.PI / 2), r3Mat);
    r3.position.y = -1.95;
    group.add(r3);

    // Denyut bola tekanan udara singkat.
    const domeMat = this.addMat(color, 0.34);
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 1), domeMat);
    group.add(dome);

    // Partikel energi naik berputar.
    const pCount = 28;
    const pPos = new Float32Array(pCount * 3);
    const pMeta: { a: number; r: number; spdY: number; spdA: number; rExp: number }[] = [];
    for (let i = 0; i < pCount; i++) {
      const a = (i / pCount) * Math.PI * 2 + Math.random() * 0.3;
      const r = 1.4 + Math.random() * 2.2;
      pMeta.push({
        a,
        r,
        spdY: 2.6 + Math.random() * 3.8,
        spdA: 2.4 + Math.random() * 2.2,
        rExp: 4.5 + Math.random() * 4.5,
      });
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = -2.0 + Math.random() * 2.2;
      pPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffdfaa,
      size: 0.42,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(pGeo, pMat);
    pts.frustumCulled = false;
    group.add(pts);

    this.add(group, 1.1, (k, dt) => {
      const e1 = 1 - Math.pow(1 - k, 2.6);
      const k2 = Math.max(0, Math.min(1, (k - 0.1) / 0.9));
      const e2 = 1 - Math.pow(1 - k2, 2.4);
      const k3 = Math.max(0, Math.min(1, (k - 0.2) / 0.8));
      const e3 = 1 - Math.pow(1 - k3, 2.2);

      r1.scale.setScalar(1.2 + e1 * 12.5);
      r1Mat.opacity = 0.88 * (1 - k);

      r2.scale.setScalar(0.9 + e2 * 9.5);
      r2.position.y = e2 * 1.4;
      r2Mat.opacity = 0.82 * (1 - k2);

      r3.scale.setScalar(1.0 + e3 * 11.2);
      r3Mat.opacity = 0.75 * (1 - k3);

      dome.scale.setScalar(1.1 + e1 * 6.5);
      domeMat.opacity = 0.34 * Math.max(0, 1 - k * 1.6);

      for (let i = 0; i < pCount; i++) {
        const m = pMeta[i];
        m.a += m.spdA * dt;
        const r = m.r + e1 * m.rExp;
        pPos[i * 3] = Math.cos(m.a) * r;
        pPos[i * 3 + 1] += m.spdY * dt;
        pPos[i * 3 + 2] = Math.sin(m.a) * r;
      }
      pGeo.attributes.position.needsUpdate = true;
      pMat.opacity = 0.95 * (1 - k * k);
    });
  }

  /** Duri batu/kristal tajam yang meletus dari tanah + serpihan batu & debu. */
  bossSpikeErupt(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Cincin retakan menyala di pangkal duri.
    const ringMat = this.addMat(color, 0.92);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.0, 24).rotateX(-Math.PI / 2), ringMat);
    ring.position.y = 0.14;
    group.add(ring);

    // Pilar batu utama + 2 duri sisi miring + inti kristal berpendar.
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x7a7368,
      emissive: color,
      emissiveIntensity: 0.45,
      roughness: 0.78,
      metalness: 0.12,
      transparent: true,
      opacity: 0.98,
      flatShading: true,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.25,
      transparent: true,
      opacity: 0.95,
      flatShading: true,
    });

    const spikeRoot = new THREE.Group();
    const mainH = 3.85;
    const mainGeo = new THREE.ConeGeometry(0.76, mainH, 6);
    mainGeo.translate(0, mainH * 0.5, 0);
    const mainSpike = new THREE.Mesh(mainGeo, stoneMat);
    mainSpike.rotation.y = Math.random() * Math.PI;
    spikeRoot.add(mainSpike);

    const coreH = 2.7;
    const coreGeo = new THREE.ConeGeometry(0.42, coreH, 5);
    coreGeo.translate(0, coreH * 0.5, 0);
    const coreSpike = new THREE.Mesh(coreGeo, crystalMat);
    coreSpike.position.set(0.18, 0.2, -0.14);
    coreSpike.rotation.z = -0.18;
    spikeRoot.add(coreSpike);

    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI + Math.random() * 0.9;
      const sh = 2.15 + i * 0.35;
      const sGeo = new THREE.ConeGeometry(0.46, sh, 5);
      sGeo.translate(0, sh * 0.5, 0);
      const sub = new THREE.Mesh(sGeo, i === 0 ? stoneMat : crystalMat);
      sub.position.set(Math.cos(a) * 0.58, -0.08, Math.sin(a) * 0.58);
      sub.rotation.set(Math.sin(a) * 0.32, a, -Math.cos(a) * 0.32);
      spikeRoot.add(sub);
    }
    spikeRoot.scale.set(0.85, 0.02, 0.85);
    group.add(spikeRoot);

    // Serpihan batu & debu terlontar ke atas.
    const dCount = 16;
    const dPos = new Float32Array(dCount * 3);
    const dVel: number[] = [];
    for (let i = 0; i < dCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.2 + Math.random() * 0.6;
      dPos[i * 3] = Math.cos(a) * r;
      dPos[i * 3 + 1] = 0.25 + Math.random() * 0.5;
      dPos[i * 3 + 2] = Math.sin(a) * r;
      const spd = 2.0 + Math.random() * 3.8;
      dVel.push(Math.cos(a) * spd, 4.8 + Math.random() * 4.5, Math.sin(a) * spd);
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dMat = new THREE.PointsMaterial({
      color: 0xd8c6a8,
      map: getDustTexture(),
      size: 0.55,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const debris = new THREE.Points(dGeo, dMat);
    debris.frustumCulled = false;
    group.add(debris);

    this.add(group, 0.95, (k, dt) => {
      const erupt = k < 0.16 ? 1 - Math.pow(1 - k / 0.16, 3) : 1;
      const sink = k > 0.68 ? 1 - (k - 0.68) / 0.32 : 1;
      spikeRoot.scale.set(0.88 + 0.14 * erupt, Math.max(0.02, erupt * sink), 0.88 + 0.14 * erupt);
      stoneMat.opacity = 0.98 * sink;
      crystalMat.opacity = 0.95 * sink;
      stoneMat.emissiveIntensity = 0.25 + 0.55 * (1 - k);

      const re = 1 - Math.pow(1 - k, 2.5);
      ring.scale.setScalar(0.8 + re * 2.4);
      ringMat.opacity = 0.92 * (1 - k);

      for (let i = 0; i < dCount; i++) {
        dPos[i * 3] += dVel[i * 3] * dt;
        dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt;
        dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt;
        dVel[i * 3 + 1] -= 13 * dt;
      }
      dGeo.attributes.position.needsUpdate = true;
      dMat.opacity = 0.85 * (1 - k * k);
    });
  }

  /** Jalur peringatan menyala di tanah sebelum gelombang duri batu meletus. */
  bossTelegraphLine(start: Vec3Like, dirX: number, dirZ: number, length: number, dur: number, color: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const yaw = Math.atan2(dirX / len, dirZ / len);

    const group = new THREE.Group();
    group.position.set(start.x, start.y + 0.2, start.z);
    group.rotation.y = yaw;

    // Pita bahaya utama di tengah jalur.
    const fillMat = this.addMat(color, 0.36);
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(2.8, length).rotateX(-Math.PI / 2), fillMat);
    fill.position.z = length * 0.5;
    group.add(fill);

    // Dua rel tepi menyala tajam.
    const railMats: THREE.MeshBasicMaterial[] = [];
    for (const sx of [-1, 1]) {
      const rMat = this.addMat(0xffe0b2, 0.82);
      railMats.push(rMat);
      const rail = new THREE.Mesh(new THREE.PlaneGeometry(0.18, length).rotateX(-Math.PI / 2), rMat);
      rail.position.set(sx * 1.42, 0.02, length * 0.5);
      group.add(rail);
    }

    // 5 penanda titik letusan sejajar jalur.
    const chevrons: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseZ: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const z = (length / 5) * (i + 0.5);
      const cMat = this.addMat(color, 0.78);
      const cMesh = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.95, 16).rotateX(-Math.PI / 2), cMat);
      cMesh.position.set(0, 0.04, z);
      group.add(cMesh);
      chevrons.push({ mesh: cMesh, mat: cMat, baseZ: z });
    }

    this.add(group, dur, (k) => {
      const pulse = 0.7 + 0.3 * Math.sin(k * Math.PI * 8);
      const fadeOut = k > 0.88 ? (1 - k) / 0.12 : 1;
      const intensity = (0.55 + 0.45 * k) * pulse * fadeOut;

      fillMat.opacity = 0.34 * intensity;
      for (const rm of railMats) rm.opacity = 0.85 * intensity;
      for (let i = 0; i < chevrons.length; i++) {
        const wave = 0.75 + 0.4 * Math.sin(k * 14 - i * 0.9);
        chevrons[i].mesh.scale.setScalar(0.85 + 0.32 * wave);
        chevrons[i].mat.opacity = 0.82 * intensity;
      }
    });
  }

  /** Cincin pusaran batu & debu saat bos melakukan Putaran Badai Batu 360°. */
  bossSpinAura(pos: Vec3Like, color: number, radius: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y + 1.4, pos.z);

    const slashMat = this.addMat(color, 0.78);
    const slashRing = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.62, radius, 36, 1, 0, Math.PI * 1.45).rotateX(-Math.PI / 2),
      slashMat,
    );
    group.add(slashRing);

    const groundMat = this.addMat(0xffe0aa, 0.56);
    const groundRing = new THREE.Mesh(new THREE.RingGeometry(radius * 0.78, radius * 0.96, 36).rotateX(-Math.PI / 2), groundMat);
    groundRing.position.y = -1.2;
    group.add(groundRing);

    // 6 bongkahan batu kecil mengorbit cepat.
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x857c70,
      emissive: color,
      emissiveIntensity: 0.35,
      roughness: 0.85,
      transparent: true,
      opacity: 0.92,
      flatShading: true,
    });
    const rocks: { mesh: THREE.Mesh; a: number; r: number; y: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = radius * (0.72 + (i % 2) * 0.2);
      const y = -0.6 + (i % 3) * 0.65;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + (i % 2) * 0.1, 0), rockMat);
      rock.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      group.add(rock);
      rocks.push({ mesh: rock, a, r, y });
    }

    // Debu berputar di sekitar lingkaran.
    const pCount = 16;
    const pPos = new Float32Array(pCount * 3);
    const pAng: number[] = [];
    const pRad: number[] = [];
    for (let i = 0; i < pCount; i++) {
      const a = (i / pCount) * Math.PI * 2;
      const r = radius * (0.65 + Math.random() * 0.35);
      pAng.push(a);
      pRad.push(r);
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = -0.9 + Math.random() * 1.8;
      pPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xe4d4b8,
      map: getDustTexture(),
      size: 0.62,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const dust = new THREE.Points(pGeo, pMat);
    dust.frustumCulled = false;
    group.add(dust);

    this.add(group, 0.42, (k, dt) => {
      const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      slashRing.rotation.y += dt * 15;
      groundRing.rotation.y -= dt * 9;
      slashRing.scale.setScalar(0.88 + k * 0.18);
      slashMat.opacity = 0.78 * fade;
      groundMat.opacity = 0.56 * fade;
      rockMat.opacity = 0.92 * fade;

      for (const rk of rocks) {
        rk.a += dt * 12;
        rk.mesh.position.set(Math.cos(rk.a) * rk.r, rk.y + k * 0.35, Math.sin(rk.a) * rk.r);
        rk.mesh.rotation.x += dt * 8;
        rk.mesh.rotation.y += dt * 10;
      }
      for (let i = 0; i < pCount; i++) {
        pAng[i] += dt * 9;
        pPos[i * 3] = Math.cos(pAng[i]) * pRad[i];
        pPos[i * 3 + 1] += dt * 1.1;
        pPos[i * 3 + 2] = Math.sin(pAng[i]) * pRad[i];
      }
      pGeo.attributes.position.needsUpdate = true;
      pMat.opacity = 0.68 * fade;
    });
  }

  /** Jejak percikan elemen halus untuk proyektil Penyihir Roh. */
  mageOrbTrail(pos: Vec3Like, color: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const wispMat = this.addMat(color, 0.65);
    const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), wispMat);
    group.add(wisp);

    const count = 5;
    const positions = new Float32Array(count * 3);
    const vel: number[] = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.22;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 0.22;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.22;
      vel.push((Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 1.1, (Math.random() - 0.5) * 1.6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color,
      size: 0.22,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, pMat);
    pts.frustumCulled = false;
    group.add(pts);

    this.add(group, 0.26, (k, dt) => {
      const fade = 1 - k;
      wisp.scale.setScalar(Math.max(0.05, 1 - k * 0.85));
      wisp.rotation.y += dt * 10;
      wispMat.opacity = 0.65 * fade;
      for (let i = 0; i < count; i++) {
        positions[i * 3] += vel[i * 3] * dt;
        positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
        positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      pMat.opacity = 0.9 * fade * fade;
    });
  }
}
