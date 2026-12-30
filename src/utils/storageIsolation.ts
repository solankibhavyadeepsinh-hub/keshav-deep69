import type { ExperimentRecord } from '../types/optialign.ts';

export const OFFLINE_DRAFTS_STORAGE_KEY = 'optialign.phase1.experiments.v1';
export const PREFS_STORAGE_KEY = 'optialign.phase1.prefs.v1';

export interface MinimalStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Returns true only for browser-created offline drafts, strictly rejecting presets
 * and authenticated SQLite-synced records so protected server data never enters localStorage.
 */
export function isOfflineDraftRecord(record: ExperimentRecord | null | undefined): boolean {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string') return false;
  if (record.isPreset) return false;
  const src = typeof record.sourceLabel === 'string' ? record.sourceLabel.trim().toUpperCase() : '';
  if (src.startsWith('SYNTHETIC SQLITE') || src.includes('SQLITE')) return false;
  return true;
}

export interface LegacyScrubResult {
  removedCount: number;
  drafts: ExperimentRecord[];
}

/**
 * Actively removes legacy protected SQLite (or preset) records from persistent
 * browser storage while preserving all genuine offline drafts untouched.
 */
export function scrubLegacyProtectedStorage(
  storage: Pick<MinimalStorageLike, 'getItem' | 'setItem' | 'removeItem'> | null | undefined,
  presets: readonly ExperimentRecord[],
  normalizeRecord: (raw: ExperimentRecord) => ExperimentRecord,
): LegacyScrubResult {
  if (!storage) return { removedCount: 0, drafts: [] };
  try {
    const raw = storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY);
    if (!raw) return { removedCount: 0, drafts: [] };
    const parsed = JSON.parse(raw) as ExperimentRecord[];
    if (!Array.isArray(parsed)) return { removedCount: 0, drafts: [] };

    const presetIds = new Set(presets.map((p) => p.id));
    const seen = new Set<string>();
    const drafts: ExperimentRecord[] = [];
    let removedCount = 0;

    for (const item of parsed) {
      if (!isOfflineDraftRecord(item) || presetIds.has(item.id)) {
        removedCount += 1;
        continue;
      }
      if (seen.has(item.id)) {
        removedCount += 1;
        continue;
      }
      seen.add(item.id);
      drafts.push(normalizeRecord(item));
    }

    if (removedCount > 0) {
      if (drafts.length > 0) {
        storage.setItem(OFFLINE_DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
      } else {
        storage.removeItem(OFFLINE_DRAFTS_STORAGE_KEY);
      }
    }

    return { removedCount, drafts };
  } catch {
    return { removedCount: 0, drafts: [] };
  }
}

/**
 * Monotonic session-epoch coordinator preventing late/stale async API responses
 * from restoring protected state after logout, 401 expiry, offline fallback, or account switching.
 */
export class SessionEpochGuard {
  private epoch = 0;
  private activeUserId: string | null = null;

  beginTransition(nextUserId: string | null = null): number {
    this.epoch += 1;
    this.activeUserId = nextUserId;
    return this.epoch;
  }

  bindUserOnCurrentEpoch(capturedEpoch: number, userId: string): boolean {
    if (capturedEpoch !== this.epoch) return false;
    this.activeUserId = userId;
    return true;
  }

  currentEpoch(): number {
    return this.epoch;
  }

  currentUserId(): string | null {
    return this.activeUserId;
  }

  isCurrent(capturedEpoch: number, expectedUserId?: string | null): boolean {
    if (capturedEpoch !== this.epoch) return false;
    if (expectedUserId !== undefined && this.activeUserId !== expectedUserId) return false;
    return true;
  }
}

/**
 * Runs API logout while guaranteeing local token & protected-state cleanup in finally
 * even when the backend logout request fails or times out.
 */
export async function performLogoutFlow(
  guard: SessionEpochGuard,
  callLogoutApi: () => Promise<void>,
  applyLocalCleanup: (stillOnLogoutEpoch: boolean) => void,
): Promise<void> {
  const logoutEpoch = guard.beginTransition(null);
  try {
    await callLogoutApi();
  } catch {
    // Intentionally swallow API logout failure so local cleanup in finally always runs
  } finally {
    applyLocalCleanup(guard.isCurrent(logoutEpoch, null));
  }
}

export function readOfflineDraftRecords(
  storage: Pick<MinimalStorageLike, 'getItem'> | null | undefined,
  presets: readonly ExperimentRecord[],
  normalizeRecord: (raw: ExperimentRecord) => ExperimentRecord,
): ExperimentRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ExperimentRecord[];
    if (!Array.isArray(parsed)) return [];
    const presetIds = new Set(presets.map((p) => p.id));
    const seen = new Set<string>();
    const out: ExperimentRecord[] = [];
    for (const item of parsed) {
      if (!isOfflineDraftRecord(item)) continue;
      if (presetIds.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(normalizeRecord(item));
    }
    return out;
  } catch {
    return [];
  }
}

export function writeOfflineDraftRecords(
  storage: Pick<MinimalStorageLike, 'setItem'> | null | undefined,
  records: readonly ExperimentRecord[],
): ExperimentRecord[] {
  const safeDrafts = records.filter(isOfflineDraftRecord);
  if (storage) {
    storage.setItem(OFFLINE_DRAFTS_STORAGE_KEY, JSON.stringify(safeDrafts));
  }
  return safeDrafts;
}

export function mergeAuthenticatedWorkspaceExperiments(
  remoteExps: readonly ExperimentRecord[],
  offlineDrafts: readonly ExperimentRecord[],
  userRole: 'operator' | 'reviewer',
): {
  experiments: ExperimentRecord[];
  pendingMigrationRecords: ExperimentRecord[];
} {
  const remoteIds = new Set(remoteExps.map((e) => e.id));
  const pendingMigrationRecords =
    userRole === 'operator'
      ? offlineDrafts.filter((d) => isOfflineDraftRecord(d) && !remoteIds.has(d.id))
      : [];

  return {
    experiments:
      userRole === 'operator'
        ? [...remoteExps, ...pendingMigrationRecords]
        : [...remoteExps],
    pendingMigrationRecords,
  };
}

export interface ProtectedResetResult {
  experiments: ExperimentRecord[];
  activeExperiment: ExperimentRecord;
  activeExperimentId: string;
  compareLeftId: string;
  compareRightId: string;
  pendingMigrationRecords: ExperimentRecord[];
}

/**
 * Computes sanitized non-authenticated experiment state on logout, token expiry,
 * account switching, or offline fallback without deleting browser offline drafts.
 */
export function buildSanitizedResetState(
  presets: readonly ExperimentRecord[],
  offlineDrafts: readonly ExperimentRecord[],
  target: 'logged-out' | 'offline-local',
): ProtectedResetResult {
  const safePresets = [...presets];
  const nextExperiments =
    target === 'offline-local'
      ? [...safePresets, ...offlineDrafts.filter(isOfflineDraftRecord)]
      : safePresets;

  const fallbackDefault = nextExperiments[2] ?? nextExperiments[0];
  const fallbackLeft = nextExperiments[0] ?? fallbackDefault;

  return {
    experiments: nextExperiments,
    activeExperiment: fallbackDefault,
    activeExperimentId: fallbackDefault.id,
    compareLeftId: fallbackLeft.id,
    compareRightId: fallbackDefault.id,
    pendingMigrationRecords: [],
  };
}
