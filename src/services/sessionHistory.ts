import type { HistoryRecord, ResumeMetadata } from '../types/transfer';

const HISTORY_KEY = 'ultrasend-session-history';
const RESUME_KEY = 'ultrasend-resume-meta';
const MAX_HISTORY_ITEMS = 100;

export function loadSessionHistory(): HistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSessionHistory(records: HistoryRecord[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(records.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // ignore quota errors
  }
}

export function clearSessionHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

function readAllResume(): Record<string, ResumeMetadata> {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ResumeMetadata>) : {};
  } catch {
    return {};
  }
}

export function saveResumeMetadata(meta: ResumeMetadata): void {
  try {
    const all = readAllResume();
    all[meta.transferId] = meta;
    // Prune metadata older than 24h
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [k, v] of Object.entries(all)) {
      if (v.updatedAt < cutoff) delete all[k];
    }
    localStorage.setItem(RESUME_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function loadResumeMetadata(transferId: string): ResumeMetadata | null {
  const all = readAllResume();
  return all[transferId] ?? null;
}

export function removeResumeMetadata(transferId: string): void {
  try {
    const all = readAllResume();
    delete all[transferId];
    localStorage.setItem(RESUME_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}
