import { CONFIG, type ElementId } from './config';

export interface SavedQuestEntry {
  status: 'active' | 'completed';
  progress: number;
}

export interface SaveData {
  version: 1;
  pos: [number, number, number];
  camYaw: number;
  camPitch: number;
  element: ElementId;
  hp: number;
  energy: number;
  rupie: number;
  openedChests: string[];
  activeWaypoints: string[];
  litTorches: string[];
  bossDefeatedAt: number | null;
  dayTime: number;
  quests?: Record<string, SavedQuestEntry>;
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(CONFIG.saveKey);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveData;
    if (!data || data.version !== 1) return null;
    // Simpanan lama belum punya rupie.
    if (!Number.isFinite(data.rupie)) data.rupie = 0;
    data.rupie = Math.max(0, Math.floor(data.rupie));
    return data;
  } catch {
    return null;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(CONFIG.saveKey, JSON.stringify(data));
  } catch {
    // Penyimpanan penuh atau diblokir: abaikan.
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(CONFIG.saveKey);
  } catch {
    // abaikan
  }
}
