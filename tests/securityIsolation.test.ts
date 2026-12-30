import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPresetExperiments } from '../src/data/syntheticExperiments.ts';
import type { ExperimentRecord } from '../src/types/optialign.ts';
import {
  buildSanitizedResetState,
  isOfflineDraftRecord,
  mergeAuthenticatedWorkspaceExperiments,
  OFFLINE_DRAFTS_STORAGE_KEY,
  performLogoutFlow,
  readOfflineDraftRecords,
  scrubLegacyProtectedStorage,
  SessionEpochGuard,
  writeOfflineDraftRecords,
  type MinimalStorageLike,
} from '../src/utils/storageIsolation.ts';

function makeMemoryStorage(): MinimalStorageLike & { dump: () => Record<string, string> } {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('OptiAlign Phase 11B Storage Isolation & Session Clearing', () => {
  const presets = createPresetExperiments();

  const offlineDraft: ExperimentRecord = {
    ...presets[0],
    id: 'EXP-OFFLINE-101',
    name: 'Local Offline Draft',
    isPreset: false,
    sourceLabel: 'SYNTHETIC LOCAL · SAVED',
  };

  const sqliteOperatorRun: ExperimentRecord = {
    ...presets[1],
    id: 'EXP-SQLITE-202',
    name: 'Protected SQLite Operator Run',
    isPreset: false,
    sourceLabel: 'SYNTHETIC SQLITE · SAVED',
  };

  it('never writes presets or authenticated SQLite records into offline localStorage drafts', () => {
    const storage = makeMemoryStorage();

    assert.equal(isOfflineDraftRecord(presets[0]), false);
    assert.equal(isOfflineDraftRecord(sqliteOperatorRun), false);
    assert.equal(isOfflineDraftRecord(offlineDraft), true);

    const written = writeOfflineDraftRecords(storage, [
      presets[0],
      sqliteOperatorRun,
      offlineDraft,
    ]);
    assert.equal(written.length, 1);
    assert.equal(written[0].id, offlineDraft.id);

    const rawSaved = JSON.parse(storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY)!) as ExperimentRecord[];
    assert.equal(rawSaved.length, 1);
    assert.equal(rawSaved[0].id, 'EXP-OFFLINE-101');

    // Reading also strips any legacy contaminated SQLite entries safely while preserving drafts
    storage.setItem(
      OFFLINE_DRAFTS_STORAGE_KEY,
      JSON.stringify([presets[0], sqliteOperatorRun, offlineDraft]),
    );
    const loaded = readOfflineDraftRecords(storage, presets, (r) => r);
    assert.deepEqual(
      loaded.map((r) => r.id),
      ['EXP-OFFLINE-101'],
    );
  });

  it('isolates offline drafts across Operator/Reviewer roles and leaves browser drafts intact', () => {
    const storage = makeMemoryStorage();
    writeOfflineDraftRecords(storage, [offlineDraft]);
    const beforeSnapshot = storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY);

    // Operator sees pending unmigrated offline drafts alongside remote SQLite records
    const opMerged = mergeAuthenticatedWorkspaceExperiments(
      [...presets, sqliteOperatorRun],
      [offlineDraft],
      'operator',
    );
    assert.equal(opMerged.pendingMigrationRecords.length, 1);
    assert.ok(opMerged.experiments.some((e) => e.id === 'EXP-SQLITE-202'));
    assert.ok(opMerged.experiments.some((e) => e.id === 'EXP-OFFLINE-101'));

    // Read-only Reviewer never receives another user's local offline drafts
    const revMerged = mergeAuthenticatedWorkspaceExperiments(
      [...presets, sqliteOperatorRun],
      [offlineDraft],
      'reviewer',
    );
    assert.equal(revMerged.pendingMigrationRecords.length, 0);
    assert.equal(revMerged.experiments.some((e) => e.id === 'EXP-OFFLINE-101'), false);

    // Offline localStorage remains untouched during authenticated merges
    assert.equal(storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY), beforeSnapshot);
  });

  it('clears protected SQLite data on logout/expiry/account-switch while preserving offline drafts', () => {
    const storage = makeMemoryStorage();
    writeOfflineDraftRecords(storage, [offlineDraft]);

    // Logout or 401 expiry strips SQLite runs and resets selections back to presets
    const loggedOut = buildSanitizedResetState(presets, [offlineDraft], 'logged-out');
    assert.equal(loggedOut.experiments.length, presets.length);
    assert.equal(loggedOut.experiments.some((e) => e.id === 'EXP-SQLITE-202'), false);
    assert.equal(loggedOut.activeExperiment.isPreset, true);
    assert.equal(loggedOut.pendingMigrationRecords.length, 0);

    // Browser offline drafts remain completely intact in storage after logout/expiry
    const preservedDrafts = readOfflineDraftRecords(storage, presets, (r) => r);
    assert.equal(preservedDrafts.length, 1);
    assert.equal(preservedDrafts[0].id, 'EXP-OFFLINE-101');

    // Entering offline mode restores presets + offline drafts without any SQLite records
    const offlineState = buildSanitizedResetState(presets, preservedDrafts, 'offline-local');
    assert.equal(offlineState.experiments.some((e) => e.id === 'EXP-OFFLINE-101'), true);
    assert.equal(offlineState.experiments.some((e) => e.id === 'EXP-SQLITE-202'), false);
  });

  it('actively scrubs legacy protected SQLite records from persistent storage while preserving offline drafts', () => {
    const storage = makeMemoryStorage();

    // Case 1: Mixed legacy SQLite run + preset + genuine offline draft in localStorage
    storage.setItem(
      OFFLINE_DRAFTS_STORAGE_KEY,
      JSON.stringify([presets[0], sqliteOperatorRun, offlineDraft]),
    );

    const scrubbed = scrubLegacyProtectedStorage(storage, presets, (r) => r);
    assert.equal(scrubbed.removedCount, 2);
    assert.deepEqual(
      scrubbed.drafts.map((d) => d.id),
      ['EXP-OFFLINE-101'],
    );

    // Persistent storage itself must now hold ONLY the genuine offline draft
    const persistedAfterScrub = JSON.parse(
      storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY)!,
    ) as ExperimentRecord[];
    assert.equal(persistedAfterScrub.length, 1);
    assert.equal(persistedAfterScrub[0].id, 'EXP-OFFLINE-101');

    // Case 2: Storage containing ONLY legacy protected SQLite runs is removed completely
    storage.setItem(OFFLINE_DRAFTS_STORAGE_KEY, JSON.stringify([sqliteOperatorRun]));
    const scrubbedEmpty = scrubLegacyProtectedStorage(storage, presets, (r) => r);
    assert.equal(scrubbedEmpty.removedCount, 1);
    assert.equal(scrubbedEmpty.drafts.length, 0);
    assert.equal(storage.getItem(OFFLINE_DRAFTS_STORAGE_KEY), null);
  });

  it('executes local logout cleanup in finally even if API logout rejects', async () => {
    const guard = new SessionEpochGuard();
    guard.beginTransition('user-A');

    let tokenCleared = false;
    let protectedCleared = false;
    let finalMode = 'authenticated';

    await performLogoutFlow(
      guard,
      async () => {
        throw new Error('503 Backend Logout Failed');
      },
      (stillOnLogoutEpoch) => {
        tokenCleared = true;
        if (stillOnLogoutEpoch) {
          protectedCleared = true;
          finalMode = 'login-required';
        }
      },
    );

    assert.equal(tokenCleared, true);
    assert.equal(protectedCleared, true);
    assert.equal(finalMode, 'login-required');
    assert.equal(guard.currentUserId(), null);

    // Concurrent login overtaking an in-flight logout prevents logout cleanup from clobbering new user
    guard.beginTransition('user-A');
    let clobberedNewUser = false;
    await performLogoutFlow(
      guard,
      async () => {
        guard.beginTransition('user-B');
      },
      (stillOnLogoutEpoch) => {
        if (stillOnLogoutEpoch) {
          clobberedNewUser = true;
        }
      },
    );
    assert.equal(clobberedNewUser, false);
    assert.equal(guard.currentUserId(), 'user-B');
  });

  it('prevents stale async responses from restoring cleared state after logout, expiry, or account switch', async () => {
    const guard = new SessionEpochGuard();

    // User A starts async fetch at epochA
    const epochA = guard.beginTransition('user-A');
    assert.equal(guard.isCurrent(epochA, 'user-A'), true);

    // 1. User logs out -> stale fetch A resolves afterward and must be ignored
    guard.beginTransition(null);
    assert.equal(guard.isCurrent(epochA, 'user-A'), false);

    // 2. Account switch from User A to User B -> stale User A fetch rejected, User B accepted
    const epochA2 = guard.beginTransition('user-A');
    const epochB = guard.beginTransition('user-B');
    assert.equal(guard.isCurrent(epochA2, 'user-A'), false);
    assert.equal(guard.isCurrent(epochA2, 'user-B'), false);
    assert.equal(guard.isCurrent(epochB, 'user-B'), true);

    // 3. Token expiry (401) -> advances epoch, rejecting in-flight User B fetch
    guard.beginTransition(null);
    assert.equal(guard.isCurrent(epochB, 'user-B'), false);
  });
});
