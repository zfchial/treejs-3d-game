import type { NpcMarkerState } from './world';
import type { EnemyType } from './enemies';
import type { SavedQuestEntry } from './save';

export type NpcId = 'elder' | 'hunter' | 'scholar';

export interface QuestReward {
  rupie: number;
  fullHeal?: boolean;
  fullEnergy?: boolean;
}

export interface QuestDef {
  id: string;
  npcId: NpcId;
  npcName: string;
  title: string;
  objective: string;
  target: number;
  prereq?: string;
  reward: QuestReward;
  offerLines: string[];
  reminderLines: (progress: number, target: number) => string[];
  completeLines: string[];
}

export interface QuestTrackerItem {
  id: string;
  title: string;
  objective: string;
  progress: number;
  target: number;
  ready: boolean;
  npcName: string;
}

export interface NpcInteractResult {
  npcName: string;
  lines: string[];
  event: 'accepted' | 'completed' | 'reminder' | 'done';
  questId?: string;
  questTitle?: string;
  reward?: QuestReward;
  toast?: string;
}

export interface QuestProgressEvent {
  changed: boolean;
  readyQuests: { id: string; title: string; npcName: string }[];
}

const NPC_NAMES: Record<NpcId, string> = {
  elder: 'Tetua Bima',
  hunter: 'Pemburu Raka',
  scholar: 'Cendekiawan Mira',
};

const POST_DONE_LINES: Record<NpcId, string[]> = {
  elder: [
    'Berkat keberanianmu, Pulau Angin kembali damai dan angin laut berhembus tenang.',
    'Jelajahilah setiap sudut pulau sesukamu, Pahlawan Pulau Angin!',
  ],
  hunter: [
    'Jejak monster liar sudah jauh berkurang berkat ketangguhanmu.',
    'Tetap waspada saat melintasi perbukitan dan rimba, kawan!',
  ],
  scholar: [
    'Terima kasih sudah membantu melengkapi peta Pulau Angin!',
    'Gunakan Titik Teleport kapan saja untuk berpindah cepat ke penjuru pulau.',
  ],
};

const QUESTS: QuestDef[] = [
  {
    id: 'q_village_clear',
    npcId: 'elder',
    npcName: 'Tetua Bima',
    title: 'Bersihkan Sekitar Desa',
    objective: 'Kalahkan 3 Slime/Goblin',
    target: 3,
    reward: { rupie: 100, fullHeal: true },
    offerLines: [
      'Selamat datang di Pulau Angin, pengembara! Aku Tetua Bima, penjaga desa kecil ini.',
      'Sejak Golem Batu bangun di selatan, para Slime dan Goblin sering mengganggu sekitar desa. Maukah kau mengalahkan 3 Slime atau Goblin?',
      'Ganti tujuh elemen lewat ikon di kanan atas — dua elemen berbeda pada musuh memicu reaksi besar!',
    ],
    reminderLines: (progress, target) => [
      `Slime dan Goblin masih berkeliaran di sekitar padang desa (${progress}/${target}).`,
      'Ingat: coba gabungkan dua elemen berbeda seperti Air lalu Es untuk membekukan musuh!',
    ],
    completeLines: [
      'Luar biasa! Desa kini terasa jauh lebih aman berkat bantuanmu.',
      'Terimalah 100 Rupie dan ramuan pemulihan penuh ini. Bicaralah padaku lagi bila kau siap untuk tugas berikutnya!',
    ],
  },
  {
    id: 'q_torches',
    npcId: 'elder',
    npcName: 'Tetua Bima',
    title: 'Api Kuno Pulau',
    objective: 'Nyalakan 3 Obor (Api) atau buka 3 Peti',
    target: 3,
    prereq: 'q_village_clear',
    reward: { rupie: 150, fullEnergy: true },
    offerLines: [
      'Senang melihatmu kembali dengan selamat, pengembara. Ada pusaka kuno yang menunggu di pulau ini.',
      'Nyalakan 3 Obor dengan elemen Api di utara desa, atau buka 3 Peti harta yang tersebar di pulau.',
      'Jika berhasil, aku akan memberimu 150 Rupie dan mengisi penuh energimu!',
    ],
    reminderLines: (progress, target) => [
      `Progres pencarian api kuno baru ${progress}/${target}.`,
      'Gunakan elemen Api pada obor-obor kuno, atau buka peti harta di penjuru Pulau Angin.',
    ],
    completeLines: [
      'Cahaya kuno pulau ini kembali menyala! Semangat petualanganmu sungguh mengagumkan.',
      'Ini 150 Rupie dan aliran tenaga untuk mengisi penuh energimu. Temui aku lagi saat kau siap menghadapi ancaman terbesar pulau ini.',
    ],
  },
  {
    id: 'q_boss',
    npcId: 'elder',
    npcName: 'Tetua Bima',
    title: 'Tumbangkan Golem Batu',
    objective: 'Kalahkan Golem Batu di Reruntuhan Selatan',
    target: 1,
    prereq: 'q_torches',
    reward: { rupie: 400, fullHeal: true },
    offerLines: [
      'Saatnya telah tiba, pahlawan. Golem Batu di Reruntuhan Selatan kian beringas dan mengancam seluruh pulau.',
      'Tumbangkan Golem Batu itu! Pukul terus hingga ia terhuyung, dan waspadai saat ia memasuki fase murka.',
      'Kalahkan penjaga batu itu untuk hadiah 400 Rupie dan pemulihan penuh!',
    ],
    reminderLines: () => [
      'Golem Batu masih berdiri kokoh di Reruntuhan Selatan.',
      'Jaga jarak saat ia menghantam tanah, lalu serang balik dengan reaksi elemen saat ia terhuyung!',
    ],
    completeLines: [
      'Kau benar-benar menumbangkan Golem Batu! Seluruh warga desa bersorak menyambut kemenanganmu.',
      'Terimalah 400 Rupie dan pemulihan penuh ini. Pulau Angin akan selalu mengenang jasamu!',
    ],
  },
  {
    id: 'q_hunt',
    npcId: 'hunter',
    npcName: 'Pemburu Raka',
    title: 'Perburuan Liar',
    objective: 'Kalahkan 2 Serigala Bayangan atau Penyihir Roh',
    target: 2,
    reward: { rupie: 180 },
    offerLines: [
      'Hei, pengembara! Aku Pemburu Raka. Belakangan ini Serigala Bayangan dan Penyihir Roh makin sering berkeliaran di luar desa.',
      'Bantu aku menumbangkan 2 Serigala Bayangan atau Penyihir Roh. Aku siapkan 180 Rupie sebagai upah berburumu!',
    ],
    reminderLines: (progress, target) => [
      `Hasil buruanmu baru ${progress}/${target}.`,
      'Serigala Bayangan dan Penyihir Roh sering berjaga di perbukitan dan jalur menuju reruntuhan.',
    ],
    completeLines: [
      'Kerja bersih! Gerakanmu cekatan dan seranganmu tepat sasaran — cocok jadi pemburu sejati.',
      'Ini 180 Rupie sesuai janjiku. Semoga angin selalu memihak langkahmu!',
    ],
  },
  {
    id: 'q_waypoints',
    npcId: 'scholar',
    npcName: 'Cendekiawan Mira',
    title: 'Peta Pulau Angin',
    objective: 'Aktifkan 3 Titik Teleport',
    target: 3,
    reward: { rupie: 200 },
    offerLines: [
      'Salam, petualang! Aku Cendekiawan Mira. Aku sedang memetakan jaringan Titik Teleport kuno di Pulau Angin.',
      'Dekati dan aktifkan 3 Titik Teleport yang tersebar di pulau agar petaku lengkap. Hadiahnya 200 Rupie!',
    ],
    reminderLines: (progress, target) => [
      `Catatan petaku baru merekam ${progress}/${target} Titik Teleport aktif.`,
      'Dekati pilar kristal di berbagai penjuru pulau hingga memancarkan cahaya biru terang.',
    ],
    completeLines: [
      'Menakjubkan! Dengan 3 Titik Teleport aktif, peta Pulau Angin kini jauh lebih akurat dan perjalananmu pun semakin cepat.',
      'Terimalah 200 Rupie ini atas bantuan besarmu bagi riset pulau!',
    ],
  },
];

const QUEST_BY_ID = new Map<string, QuestDef>(QUESTS.map((q) => [q.id, q]));

function formatRewardText(r: QuestReward): string {
  const parts: string[] = [];
  if (r.rupie > 0) parts.push(`+${r.rupie} Rupie`);
  if (r.fullHeal) parts.push('Heal Penuh');
  if (r.fullEnergy) parts.push('Energi Penuh');
  return parts.join(' & ');
}

export class QuestManager {
  private state = new Map<string, SavedQuestEntry>();
  private activeWaypointCount = 0;

  private isUnlocked(def: QuestDef): boolean {
    if (!def.prereq) return true;
    return this.state.get(def.prereq)?.status === 'completed';
  }

  private advanceQuest(id: string, delta: number, absolute?: number): QuestProgressEvent {
    const def = QUEST_BY_ID.get(id);
    const entry = this.state.get(id);
    if (!def || !entry || entry.status !== 'active') {
      return { changed: false, readyQuests: [] };
    }
    const prev = entry.progress;
    const next = Math.min(
      def.target,
      absolute !== undefined ? Math.max(prev, Math.floor(absolute)) : prev + delta,
    );
    if (next === prev) {
      return { changed: false, readyQuests: [] };
    }
    entry.progress = next;
    const justReady = prev < def.target && next >= def.target;
    return {
      changed: true,
      readyQuests: justReady ? [{ id: def.id, title: def.title, npcName: def.npcName }] : [],
    };
  }

  interactNpc(npcId: NpcId): NpcInteractResult {
    const npcName = NPC_NAMES[npcId];
    const npcQuests = QUESTS.filter((q) => q.npcId === npcId);

    // 1. Cek misi aktif yang sudah siap diserahkan.
    for (const def of npcQuests) {
      const entry = this.state.get(def.id);
      if (entry && entry.status === 'active' && entry.progress >= def.target) {
        entry.status = 'completed';
        entry.progress = def.target;
        const rewardText = formatRewardText(def.reward);
        return {
          npcName,
          lines: def.completeLines,
          event: 'completed',
          questId: def.id,
          questTitle: def.title,
          reward: def.reward,
          toast: `Misi selesai: ${def.title} (${rewardText})`,
        };
      }
    }

    // 2. Cek misi aktif yang masih berjalan (pengingat).
    for (const def of npcQuests) {
      const entry = this.state.get(def.id);
      if (entry && entry.status === 'active') {
        return {
          npcName,
          lines: def.reminderLines(entry.progress, def.target),
          event: 'reminder',
          questId: def.id,
          questTitle: def.title,
        };
      }
    }

    // 3. Tawarkan misi berikutnya yang terbuka.
    for (const def of npcQuests) {
      if (!this.state.has(def.id) && this.isUnlocked(def)) {
        let initialProgress = 0;
        if (def.id === 'q_waypoints' && this.activeWaypointCount > 0) {
          initialProgress = Math.min(def.target, this.activeWaypointCount);
        }
        this.state.set(def.id, { status: 'active', progress: initialProgress });

        const lines = [...def.offerLines];
        let toast = `Misi baru: ${def.title}`;
        if (def.id === 'q_waypoints' && initialProgress >= def.target) {
          lines.push(
            `Wah, rupanya kau sudah mengaktifkan ${initialProgress} Titik Teleport! Bicaralah lagi denganku untuk mengambil hadiahmu.`,
          );
          toast = `Misi baru siap lapor: ${def.title}!`;
        } else if (def.id === 'q_waypoints' && initialProgress >= 1) {
          lines.push(`Catatan otomatis: ${initialProgress}/${def.target} Titik Teleport sudah aktif!`);
        }

        return {
          npcName,
          lines,
          event: 'accepted',
          questId: def.id,
          questTitle: def.title,
          toast,
        };
      }
    }

    // 4. Semua misi NPC ini telah selesai.
    return {
      npcName,
      lines: POST_DONE_LINES[npcId],
      event: 'done',
    };
  }

  onEnemyKill(type: EnemyType): QuestProgressEvent {
    let changed = false;
    const readyQuests: { id: string; title: string; npcName: string }[] = [];

    const merge = (ev: QuestProgressEvent): void => {
      if (ev.changed) changed = true;
      if (ev.readyQuests.length) readyQuests.push(...ev.readyQuests);
    };

    if (type === 'slime' || type === 'goblin') {
      merge(this.advanceQuest('q_village_clear', 1));
    }
    if (type === 'wolf' || type === 'mage') {
      merge(this.advanceQuest('q_hunt', 1));
    }
    if (type === 'boss') {
      merge(this.advanceQuest('q_boss', 1));
    }

    return { changed, readyQuests };
  }

  onChestOpen(): QuestProgressEvent {
    return this.advanceQuest('q_torches', 1);
  }

  onTorchLit(): QuestProgressEvent {
    return this.advanceQuest('q_torches', 1);
  }

  onWaypointActive(activeCount: number): QuestProgressEvent {
    this.activeWaypointCount = Math.max(0, Math.floor(activeCount));
    return this.advanceQuest('q_waypoints', 0, this.activeWaypointCount);
  }

  getNpcMarker(npcId: NpcId): NpcMarkerState {
    const npcQuests = QUESTS.filter((q) => q.npcId === npcId);

    for (const def of npcQuests) {
      const entry = this.state.get(def.id);
      if (entry && entry.status === 'active' && entry.progress >= def.target) {
        return 'ready';
      }
    }
    for (const def of npcQuests) {
      const entry = this.state.get(def.id);
      if (entry && entry.status === 'active') {
        return 'active';
      }
    }
    for (const def of npcQuests) {
      if (!this.state.has(def.id) && this.isUnlocked(def)) {
        return 'new';
      }
    }
    return 'none';
  }

  getTrackerList(): QuestTrackerItem[] {
    const list: QuestTrackerItem[] = [];
    for (const def of QUESTS) {
      const entry = this.state.get(def.id);
      if (!entry || entry.status !== 'active') continue;
      list.push({
        id: def.id,
        title: def.title,
        objective: def.objective,
        progress: entry.progress,
        target: def.target,
        ready: entry.progress >= def.target,
        npcName: def.npcName,
      });
    }
    return list;
  }

  serialize(): Record<string, SavedQuestEntry> {
    const out: Record<string, SavedQuestEntry> = {};
    for (const [id, entry] of this.state.entries()) {
      out[id] = { status: entry.status, progress: entry.progress };
    }
    return out;
  }

  hydrate(saved?: Record<string, SavedQuestEntry>): void {
    this.state.clear();
    this.activeWaypointCount = 0;
    if (!saved || typeof saved !== 'object') return;
    for (const [id, raw] of Object.entries(saved)) {
      const def = QUEST_BY_ID.get(id);
      if (!def || !raw || typeof raw !== 'object') continue;
      if (raw.status !== 'active' && raw.status !== 'completed') continue;
      const prog = Number.isFinite(raw.progress)
        ? Math.max(0, Math.min(def.target, Math.floor(raw.progress)))
        : 0;
      this.state.set(id, {
        status: raw.status,
        progress: raw.status === 'completed' ? def.target : prog,
      });
    }
  }
}
