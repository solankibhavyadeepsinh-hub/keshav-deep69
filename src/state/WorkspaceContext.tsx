import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AuthStatusResponse,
  checkBackendHealth,
  deleteExperimentApi,
  fetchSettingsFromApi,
  getAuthStatusApi,
  getAuthToken,
  getMeApi,
  listBenchmarksFromApi,
  listExperimentsFromApi,
  loginApi,
  logoutApi,
  patchExperimentApi,
  saveBenchmarkToApi,
  SavedBenchmarkRecord,
  saveSettingsToApi,
  setAuthToken,
  setUnauthorizedHandler,
  setupFirstOperatorApi,
  upsertExperimentToApi,
  UserAccount,
} from '../api/optialignApi';
import {
  APP_VERSION,
  createPresetExperiments,
  EDUCATIONAL_SCENARIOS,
  generateSyntheticTelemetry,
  normalizeProfile,
  STEP_SEC,
  SYNTHETIC_PROJECTS,
} from '../data/syntheticExperiments';
import {
  BackendStatus,
  ExperimentRecord,
  NavSection,
  OpticalProject,
  PerturbationProfile,
  ScenarioType,
  SimulationPlaybackState,
  TelemetryFrame,
  WhatIfSnapshot,
  WorkspacePreferences,
} from '../types/optialign';
import { BenchmarkRunResult } from '../utils/benchmarkEngine';
import { applyWhatIfModification } from '../utils/decisionEngine';
import {
  buildDecisionHistoryForRule,
  DEFAULT_SIMULATION_ALGORITHM_MODE,
  DEFAULT_SIMULATION_RULE_VERSION,
  getRuleVersionForMode,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
  resolveSimulationAlgorithmMode,
  resolveSimulationRuleVersion,
  type SimulationAlgorithmMode,
  type SimulationRuleVersion,
} from '../utils/simulationEngineSelector';
import {
  buildSanitizedResetState,
  mergeAuthenticatedWorkspaceExperiments,
  OFFLINE_DRAFTS_STORAGE_KEY,
  performLogoutFlow,
  PREFS_STORAGE_KEY,
  scrubLegacyProtectedStorage,
  SessionEpochGuard,
  writeOfflineDraftRecords,
} from '../utils/storageIsolation';

const STORAGE_KEY_EXPERIMENTS = OFFLINE_DRAFTS_STORAGE_KEY;
const STORAGE_KEY_PREFS = PREFS_STORAGE_KEY;

const DEFAULT_PREFS: WorkspacePreferences = {
  showGrid: true,
  showAnnotations: true,
  showVectorOverlay: true,
  reducedMotion: false,
  navExpanded: false,
  bottomPanelHeight: 256,
  bottomPanelCollapsed: false,
};

export type StorageStatus = 'synced' | 'unsaved' | 'unavailable';
export type PlaybackSpeed = 0.5 | 1 | 2 | 4;
export type SurfaceMode = 'landing' | 'workspace' | 'presentation';
export type AuthMode =
  | 'checking'
  | 'setup-required'
  | 'login-required'
  | 'authenticated'
  | 'offline-local';

interface WorkspaceContextValue {
  appVersion: string;
  surfaceMode: SurfaceMode;
  openLandingSurface: () => void;
  openWorkspaceSurface: () => void;
  openPresentationSurface: (returnTo?: 'landing' | 'workspace') => void;
  exitPresentationSurface: () => void;
  currentUser: UserAccount | null;
  authStatus: AuthStatusResponse | null;
  authMode: AuthMode;
  authError: string | null;
  isReviewer: boolean;
  lastSyncedAtIso: string | null;
  completeFirstRunSetup: (payload: {
    username: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  signIn: (payload: { username: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  enterOfflineMode: () => void;
  openSignInPrompt: () => Promise<void>;

  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  activeAlgorithmMode: SimulationAlgorithmMode;
  activeRuleVersion: SimulationRuleVersion;
  activeHistoricalRuleVersion: string;
  isLegacyHistoricalRun: boolean;
  setActiveAlgorithmMode: (mode: SimulationAlgorithmMode) => void;
  projects: OpticalProject[];
  activeProject: OpticalProject;
  selectProject: (projectId: string) => void;
  experiments: ExperimentRecord[];
  activeExperiment: ExperimentRecord;
  selectExperiment: (experimentId: string, mode?: 'inspect' | 'replay') => void;
  selectScenario: (scenario: ScenarioType) => void;
  updateActiveExperimentName: (name: string) => void;
  updateActiveExperimentNotes: (notes: string) => void;
  updateActiveProfile: (patch: Partial<PerturbationProfile>) => void;
  saveExperimentSnapshot: (asNew?: boolean) => ExperimentRecord | null;
  renameExperiment: (id: string, name: string) => void;
  toggleFavorite: (id: string) => void;
  deleteExperiment: (id: string) => void;
  resetLocalStorage: () => void;
  storageStatus: StorageStatus;
  storageMessage: string | null;

  backendStatus: BackendStatus;
  backendError: string | null;
  isLoadingBackend: boolean;
  retryBackendConnection: () => Promise<void>;
  refreshFromBackend: () => Promise<void>;
  pendingMigrationRecords: ExperimentRecord[];
  migrateLocalToBackend: () => Promise<number>;
  benchmarkHistory: SavedBenchmarkRecord[];
  saveBenchmarkResult: (result: BenchmarkRunResult) => Promise<void>;

  playbackState: SimulationPlaybackState;
  frameIndex: number;
  currentFrame: TelemetryFrame;
  inputHistoryWindow: TelemetryFrame[];
  playbackSpeed: PlaybackSpeed;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  playSimulation: () => void;
  pauseSimulation: () => void;
  resumeSimulation: () => void;
  replaySimulation: () => void;
  togglePlayPause: () => void;
  freezeAtFrame: (idx: number) => void;
  freezeAtTime: (tSec: number) => void;
  stepFrame: (delta: number) => void;
  resetPlayback: () => void;
  replayFromTime: (tSec: number) => void;

  whatIfSnapshot: WhatIfSnapshot | null;
  captureWhatIfSnapshot: () => void;
  updateWhatIfCopy: (
    field: WhatIfSnapshot['modifiedField'],
    patch: {
      relativeBrightnessPct?: number;
      markerObservationUrad?: number;
      observationAvailable?: boolean;
      obstructionActive?: boolean;
    },
  ) => void;
  restoreWhatIfOriginal: () => void;

  focusMode: boolean;
  setFocusMode: (v: boolean) => void;
  presentationMode: boolean;
  setPresentationMode: (v: boolean) => void;

  preferences: WorkspacePreferences;
  updatePreferences: (patch: Partial<WorkspacePreferences>) => void;

  compareLeftId: string;
  compareRightId: string;
  setCompareLeftId: (id: string) => void;
  setCompareRightId: (id: string) => void;

  whyModalOpen: boolean;
  setWhyModalOpen: (open: boolean) => void;
  mobileInspectorOpen: boolean;
  setMobileInspectorOpen: (open: boolean) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
}

const IS_DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === 'true';

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function migrateSavedRecord(raw: ExperimentRecord): ExperimentRecord {
  const rawAlgo = raw.algorithmVersion ?? raw.profile?.algorithmVersion;
  const fallback = raw.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION;
  const historicalRule = resolveHistoricalAlgorithmVersion(rawAlgo, fallback);
  const profile = normalizeProfile({
    ...(raw.profile ?? {}),
    algorithmVersion: historicalRule,
  });
  const proj =
    SYNTHETIC_PROJECTS.find((p) => p.id === raw.projectId) ?? SYNTHETIC_PROJECTS[0];
  const needsRegen =
    !Array.isArray(raw.frames) ||
    raw.frames.length === 0 ||
    raw.frames[0].relativeBrightnessPct === undefined;

  const baseFields = {
    ...raw,
    projectId: proj.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : `Synthetic Run ${raw.id}`,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    sourceLabel: typeof raw.sourceLabel === 'string' && raw.sourceLabel ? raw.sourceLabel : 'SYNTHETIC LOCAL · SAVED',
    algorithmVersion: historicalRule,
    isLegacyAlgorithm: isLegacyRuleVersion(historicalRule),
    profile,
  };

  if (needsRegen) {
    const generated = generateSyntheticTelemetry(profile, proj);
    return {
      ...baseFields,
      frames: generated.frames,
      events: generated.events,
    };
  }

  return baseFields;
}

function readLocalUserRecords(presets: readonly ExperimentRecord[]): ExperimentRecord[] {
  try {
    return scrubLegacyProtectedStorage(window.localStorage, presets, migrateSavedRecord).drafts;
  } catch {
    return [];
  }
}

function safeLoadExperiments(presets: ExperimentRecord[]): {
  records: ExperimentRecord[];
  status: StorageStatus;
  message: string | null;
} {
  try {
    const filteredUser = readLocalUserRecords(presets);
    return {
      records: [...presets, ...filteredUser],
      status: 'synced',
      message: null,
    };
  } catch {
    return {
      records: presets,
      status: 'unavailable',
      message: 'Browser localStorage could not be read; using in-memory synthetic presets.',
    };
  }
}

function getDefaultPrefs(): WorkspacePreferences {
  const compactHeight = typeof window !== 'undefined' && window.innerHeight <= 810;
  return {
    ...DEFAULT_PREFS,
    bottomPanelHeight: compactHeight ? 210 : 256,
  };
}

function safeLoadPreferences(): WorkspacePreferences {
  const base = getDefaultPrefs();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PREFS);
    if (!raw) return base;
    return { ...base, ...(JSON.parse(raw) as Partial<WorkspacePreferences>) };
  } catch {
    return base;
  }
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const presets = useMemo(() => createPresetExperiments(), []);
  const initialLoad = useMemo(() => safeLoadExperiments(presets), [presets]);
  const initialRun = initialLoad.records[2] ?? initialLoad.records[0];

  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>('landing');
  const [presentationReturnSurface, setPresentationReturnSurface] = useState<'landing' | 'workspace'>('landing');
  const [activeNav, setActiveNav] = useState<NavSection>('workspace');
  const [experiments, setExperiments] = useState<ExperimentRecord[]>(initialLoad.records);
  const [activeExperimentId, setActiveExperimentId] = useState<string>(initialRun.id);
  const [workingExperiment, setWorkingExperiment] = useState<ExperimentRecord>(initialRun);
  const [sessionAlgorithmMode, setSessionAlgorithmMode] = useState<SimulationAlgorithmMode>(() =>
    resolveSimulationAlgorithmMode(
      initialRun.algorithmVersion ?? initialRun.profile.algorithmVersion,
    ),
  );

  const [storageStatus, setStorageStatus] = useState<StorageStatus>(initialLoad.status);
  const [storageMessage, setStorageMessage] = useState<string | null>(initialLoad.message);

  const [backendStatus, setBackendStatus] = useState<BackendStatus>('connecting');
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isLoadingBackend, setIsLoadingBackend] = useState<boolean>(false);
  const [pendingMigrationRecords, setPendingMigrationRecords] = useState<ExperimentRecord[]>([]);
  const [benchmarkHistory, setBenchmarkHistory] = useState<SavedBenchmarkRecord[]>([]);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastSyncedAtIso, setLastSyncedAtIso] = useState<string | null>(null);
  const isReviewer = currentUser?.role === 'reviewer';

  const [playbackState, setPlaybackState] = useState<SimulationPlaybackState>('frozen');
  const [frameIndex, setFrameIndex] = useState<number>(38);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);

  const [focusMode, setFocusMode] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [preferences, setPreferences] = useState<WorkspacePreferences>(safeLoadPreferences);

  const [compareLeftId, setCompareLeftId] = useState<string>(
    initialLoad.records[0]?.id ?? initialRun.id,
  );
  const [compareRightId, setCompareRightId] = useState<string>(initialRun.id);
  const [whatIfSnapshot, setWhatIfSnapshot] = useState<WhatIfSnapshot | null>(null);

  const [whyModalOpen, setWhyModalOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const clockTimerRef = useRef<number | null>(null);
  const previousUserIdRef = useRef<string | null>(null);
  const sessionGuardRef = useRef<SessionEpochGuard>(new SessionEpochGuard());
  const authModeRef = useRef<AuthMode>(authMode);
  authModeRef.current = authMode;

  const persistOfflineDrafts = useCallback((nextList: ExperimentRecord[]) => {
    try {
      writeOfflineDraftRecords(window.localStorage, nextList);
      setStorageStatus('synced');
      setStorageMessage(null);
    } catch {
      setStorageStatus('unavailable');
      setStorageMessage('Unable to write to localStorage.');
    }
  }, []);

  const clearProtectedSessionState = useCallback(
    (target: 'logged-out' | 'offline-local') => {
      const drafts = target === 'offline-local' ? readLocalUserRecords(presets) : [];
      if (target === 'logged-out') {
        // Actively scrub any legacy SQLite contamination while preserving genuine drafts
        readLocalUserRecords(presets);
      }
      const sanitized = buildSanitizedResetState(presets, drafts, target);
      setExperiments(sanitized.experiments);
      setActiveExperimentId(sanitized.activeExperimentId);
      setWorkingExperiment(sanitized.activeExperiment);
      setCompareLeftId(sanitized.compareLeftId);
      setCompareRightId(sanitized.compareRightId);
      setPendingMigrationRecords(sanitized.pendingMigrationRecords);
      setBenchmarkHistory([]);
      setWhatIfSnapshot(null);
      setLastSyncedAtIso(null);
      setBackendError(null);
      setPlaybackState('frozen');
      setFrameIndex(Math.min(38, sanitized.activeExperiment.frames.length - 1));
      setPreferences(safeLoadPreferences());
    },
    [presets],
  );

  const syncAuthenticatedData = useCallback(
    async (user: UserAccount, capturedEpoch: number) => {
      if (!sessionGuardRef.current.isCurrent(capturedEpoch, user.id)) return;

      // Clear protected prior account state immediately if switching user accounts
      if (previousUserIdRef.current !== null && previousUserIdRef.current !== user.id) {
        clearProtectedSessionState('logged-out');
      }
      previousUserIdRef.current = user.id;

      // Ensure preset educational runs exist on first Operator sync
      let remoteExps = await listExperimentsFromApi();
      if (!sessionGuardRef.current.isCurrent(capturedEpoch, user.id)) return;

      const remoteIds = new Set(remoteExps.map((e) => e.id));
      const missingPresets = presets.filter((p) => !remoteIds.has(p.id));
      if (missingPresets.length > 0 && user.role === 'operator') {
        await Promise.all(
          missingPresets.map((preset) => upsertExperimentToApi(preset, false).catch(() => undefined)),
        );
        if (!sessionGuardRef.current.isCurrent(capturedEpoch, user.id)) return;
        remoteExps = await listExperimentsFromApi();
        if (!sessionGuardRef.current.isCurrent(capturedEpoch, user.id)) return;
      }

      // Inspect offline drafts read-only without ever writing SQLite records into localStorage
      const offlineDrafts = readLocalUserRecords(presets);
      const { experiments: isolatedMerged, pendingMigrationRecords: unmigrated } =
        mergeAuthenticatedWorkspaceExperiments(remoteExps, offlineDrafts, user.role);

      const [remoteBenchmarks, remotePrefs] = await Promise.all([
        listBenchmarksFromApi().catch(() => []),
        fetchSettingsFromApi().catch(() => null),
      ]);
      if (!sessionGuardRef.current.isCurrent(capturedEpoch, user.id)) return;

      setPendingMigrationRecords(unmigrated);
      setExperiments(isolatedMerged);

      // Ensure active/working/compare selection exists in the new account's view
      const allowedIds = new Set(isolatedMerged.map((e) => e.id));
      const fallbackActive = isolatedMerged[2] ?? isolatedMerged[0];
      const fallbackLeft = isolatedMerged[0] ?? fallbackActive;
      setWorkingExperiment((prev) => {
        if (allowedIds.has(prev.id)) {
          return isolatedMerged.find((e) => e.id === prev.id) ?? prev;
        }
        return fallbackActive;
      });
      setActiveExperimentId((prevId) => (allowedIds.has(prevId) ? prevId : fallbackActive.id));
      setCompareLeftId((prevId) => (allowedIds.has(prevId) ? prevId : fallbackLeft.id));
      setCompareRightId((prevId) => (allowedIds.has(prevId) ? prevId : fallbackActive.id));

      setBenchmarkHistory(remoteBenchmarks);
      if (remotePrefs) {
        setPreferences((prev) => ({ ...prev, ...remotePrefs }));
      }

      setBackendStatus('connected');
      setBackendError(null);
      setLastSyncedAtIso(new Date().toISOString());
    },
    [clearProtectedSessionState, presets],
  );

  const syncFromBackend = useCallback(async () => {
    if (IS_DEMO_ONLY) {
      setIsLoadingBackend(false);
      setBackendStatus('offline');
      setBackendError(null);
      setAuthMode('offline-local');
      setSurfaceMode('landing');
      return;
    }
    const reqEpoch = sessionGuardRef.current.beginTransition(null);
    setIsLoadingBackend(true);
    setBackendStatus('connecting');
    try {
      const health = await checkBackendHealth();
      if (!sessionGuardRef.current.isCurrent(reqEpoch)) return;
      if (!health.dbOk) {
        setBackendStatus('error');
        setBackendError('SQLite health check reported database unavailable.');
        return;
      }

      const status = await getAuthStatusApi();
      if (!sessionGuardRef.current.isCurrent(reqEpoch)) return;
      setAuthStatus(status);

      if (!status.initialized) {
        setAuthToken(null);
        previousUserIdRef.current = null;
        setCurrentUser(null);
        if (authModeRef.current !== 'offline-local') {
          clearProtectedSessionState('logged-out');
          const allowSetup = status.publicSetupEnabled !== false;
          if (!allowSetup) {
            setAuthError(
              'Hosted deployment requires server-provisioned bootstrap Operator credentials.',
            );
          }
          setAuthMode(allowSetup ? 'setup-required' : 'login-required');
        }
        setBackendStatus('offline');
        return;
      }

      const existingToken = getAuthToken();
      if (!existingToken) {
        previousUserIdRef.current = null;
        setCurrentUser(null);
        if (authModeRef.current !== 'offline-local') {
          clearProtectedSessionState('logged-out');
          setAuthMode('login-required');
        }
        setBackendStatus('offline');
        return;
      }

      const me = await getMeApi();
      if (!sessionGuardRef.current.bindUserOnCurrentEpoch(reqEpoch, me.id)) return;
      setCurrentUser(me);
      setAuthMode('authenticated');
      setAuthError(null);
      await syncAuthenticatedData(me, reqEpoch);
    } catch {
      if (!sessionGuardRef.current.isCurrent(reqEpoch)) return;
      setBackendStatus('offline');
      setBackendError(null);
      const prevMode = authModeRef.current;
      if (prevMode === 'authenticated' || prevMode === 'checking') {
        previousUserIdRef.current = null;
        setCurrentUser(null);
        clearProtectedSessionState('offline-local');
        setAuthMode('offline-local');
      }
    } finally {
      if (sessionGuardRef.current.isCurrent(reqEpoch)) {
        setIsLoadingBackend(false);
      }
    }
  }, [clearProtectedSessionState, syncAuthenticatedData]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      sessionGuardRef.current.beginTransition(null);
      setAuthToken(null);
      previousUserIdRef.current = null;
      setCurrentUser(null);
      clearProtectedSessionState('logged-out');
      setAuthError('Session expired or revoked. Please sign in again.');
      setAuthMode('login-required');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearProtectedSessionState]);

  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  const completeFirstRunSetup = useCallback(
    async (payload: { username: string; displayName: string; password: string }) => {
      const setupEpoch = sessionGuardRef.current.beginTransition(null);
      setAuthError(null);
      try {
        const resp = await setupFirstOperatorApi(payload);
        if (!sessionGuardRef.current.bindUserOnCurrentEpoch(setupEpoch, resp.user.id)) {
          return;
        }
        clearProtectedSessionState('logged-out');
        setCurrentUser(resp.user);
        setAuthMode('authenticated');
        const status = await getAuthStatusApi();
        if (!sessionGuardRef.current.isCurrent(setupEpoch, resp.user.id)) return;
        setAuthStatus(status);
        await syncAuthenticatedData(resp.user, setupEpoch);
      } catch (err) {
        if (sessionGuardRef.current.isCurrent(setupEpoch)) {
          setAuthError((err as Error).message);
        }
      }
    },
    [clearProtectedSessionState, syncAuthenticatedData],
  );

  const signIn = useCallback(
    async (payload: { username: string; password: string }) => {
      const loginEpoch = sessionGuardRef.current.beginTransition(null);
      setAuthError(null);
      try {
        const resp = await loginApi(payload);
        if (!sessionGuardRef.current.bindUserOnCurrentEpoch(loginEpoch, resp.user.id)) {
          return;
        }
        if (previousUserIdRef.current !== null && previousUserIdRef.current !== resp.user.id) {
          clearProtectedSessionState('logged-out');
        }
        setCurrentUser(resp.user);
        setAuthMode('authenticated');
        const status = await getAuthStatusApi();
        if (!sessionGuardRef.current.isCurrent(loginEpoch, resp.user.id)) return;
        setAuthStatus(status);
        await syncAuthenticatedData(resp.user, loginEpoch);
      } catch (err) {
        if (sessionGuardRef.current.isCurrent(loginEpoch)) {
          setAuthError((err as Error).message);
        }
      }
    },
    [clearProtectedSessionState, syncAuthenticatedData],
  );

  const signOut = useCallback(async () => {
    await performLogoutFlow(sessionGuardRef.current, logoutApi, (stillOnLogoutEpoch) => {
      if (!stillOnLogoutEpoch) return;
      setAuthToken(null);
      previousUserIdRef.current = null;
      setCurrentUser(null);
      setAuthError(null);
      clearProtectedSessionState('logged-out');
      setBackendStatus('offline');
      setAuthMode('login-required');
    });
  }, [clearProtectedSessionState]);

  const enterOfflineMode = useCallback(() => {
    sessionGuardRef.current.beginTransition(null);
    previousUserIdRef.current = null;
    setAuthToken(null);
    setCurrentUser(null);
    setAuthError(null);
    clearProtectedSessionState('offline-local');
    setBackendStatus('offline');
    setAuthMode('offline-local');
  }, [clearProtectedSessionState]);

  const openSignInPrompt = useCallback(async () => {
    if (IS_DEMO_ONLY) {
      setSurfaceMode('landing');
      return;
    }
    const promptEpoch = sessionGuardRef.current.beginTransition(null);
    setAuthError(null);
    setSurfaceMode('workspace');
    try {
      const health = await checkBackendHealth();
      if (!sessionGuardRef.current.isCurrent(promptEpoch)) return;
      if (!health.dbOk) {
        setBackendStatus('error');
        return;
      }
      const status = await getAuthStatusApi();
      if (!sessionGuardRef.current.isCurrent(promptEpoch)) return;
      setAuthStatus(status);
      const allowSetup = status.publicSetupEnabled !== false;
      if (!status.initialized && !allowSetup) {
        setAuthError(
          'Hosted deployment requires server-provisioned bootstrap Operator credentials.',
        );
      }
      setAuthMode(status.initialized || !allowSetup ? 'login-required' : 'setup-required');
    } catch {
      if (!sessionGuardRef.current.isCurrent(promptEpoch)) return;
      setBackendStatus('offline');
      setAuthMode('offline-local');
    }
  }, []);

  const openLandingSurface = useCallback(() => {
    setPresentationMode(false);
    setFocusMode(false);
    setSurfaceMode('landing');
  }, []);

  const openWorkspaceSurface = useCallback(() => {
    if (IS_DEMO_ONLY) {
      setPresentationMode(false);
      setSurfaceMode('landing');
      return;
    }
    setPresentationMode(false);
    setSurfaceMode('workspace');
  }, []);

  const openPresentationSurface = useCallback(
    (returnTo: 'landing' | 'workspace' = 'landing') => {
      setFocusMode(false);
      setPresentationReturnSurface(returnTo);
      setPresentationMode(true);
      setSurfaceMode('presentation');
    },
    [],
  );

  const exitPresentationSurface = useCallback(() => {
    setPresentationMode(false);
    setSurfaceMode(presentationReturnSurface);
  }, [presentationReturnSurface]);

  const setPresentationModeWrapped = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        openPresentationSurface('workspace');
      } else {
        exitPresentationSurface();
      }
    },
    [exitPresentationSurface, openPresentationSurface],
  );

  const migrateLocalToBackend = useCallback(async (): Promise<number> => {
    const reqEpoch = sessionGuardRef.current.currentEpoch();
    const reqUserId = sessionGuardRef.current.currentUserId();
    if (pendingMigrationRecords.length === 0) return 0;
    let migrated = 0;
    for (const rec of pendingMigrationRecords) {
      if (!sessionGuardRef.current.isCurrent(reqEpoch, reqUserId)) return migrated;
      try {
        await upsertExperimentToApi(rec, false);
        migrated += 1;
      } catch {
        // Skip conflicts safely without overwriting
      }
    }
    if (sessionGuardRef.current.isCurrent(reqEpoch, reqUserId)) {
      await syncFromBackend();
    }
    return migrated;
  }, [pendingMigrationRecords, syncFromBackend]);

  const activeProject = useMemo(() => {
    return (
      SYNTHETIC_PROJECTS.find((p) => p.id === workingExperiment.projectId) ??
      SYNTHETIC_PROJECTS[0]
    );
  }, [workingExperiment.projectId]);

  const clampedFrameIndex = useMemo(
    () => Math.max(0, Math.min(frameIndex, workingExperiment.frames.length - 1)),
    [frameIndex, workingExperiment.frames.length],
  );

  const currentFrame = useMemo(() => {
    return workingExperiment.frames[clampedFrameIndex];
  }, [clampedFrameIndex, workingExperiment.frames]);

  const inputHistoryWindow = useMemo(() => {
    const start = Math.max(0, clampedFrameIndex - 4);
    return workingExperiment.frames.slice(start, clampedFrameIndex + 1);
  }, [clampedFrameIndex, workingExperiment.frames]);

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-reduced-motion',
      preferences.reducedMotion ? 'true' : 'false',
    );
  }, [preferences.reducedMotion]);

  useEffect(() => {
    if (clockTimerRef.current !== null) {
      window.clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }

    if (playbackState !== 'running' && playbackState !== 'replay') {
      return undefined;
    }

    const totalFrames = workingExperiment.frames.length;
    const intervalMs = Math.max(40, Math.round((STEP_SEC * 1000) / playbackSpeed));

    clockTimerRef.current = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= totalFrames - 1) {
          setPlaybackState('paused');
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => {
      if (clockTimerRef.current !== null) {
        window.clearInterval(clockTimerRef.current);
        clockTimerRef.current = null;
      }
    };
  }, [playbackState, playbackSpeed, workingExperiment.frames.length]);

  const updatePreferences = useCallback(
    (patch: Partial<WorkspacePreferences>) => {
      setPreferences((prev) => {
        const next = { ...prev, ...patch };
        try {
          window.localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(next));
        } catch {
          // Non-blocking preference persistence fallback
        }
        if (backendStatus === 'connected' && currentUser?.role === 'operator') {
          void saveSettingsToApi(next).catch(() => undefined);
        }
        return next;
      });
    },
    [backendStatus, currentUser?.role],
  );

  const selectProject = useCallback(
    (projectId: string) => {
      const project = SYNTHETIC_PROJECTS.find((p) => p.id === projectId) ?? SYNTHETIC_PROJECTS[0];
      const matching = experiments.find((e) => e.projectId === project.id) ?? experiments[0];
      setActiveExperimentId(matching.id);
      setWorkingExperiment(matching);
      setFrameIndex(Math.min(38, matching.frames.length - 1));
      setPlaybackState('frozen');
      setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'synced'));
    },
    [experiments],
  );

  const selectExperiment = useCallback(
    (experimentId: string, mode: 'inspect' | 'replay' = 'inspect') => {
      const found = experiments.find((e) => e.id === experimentId);
      if (!found) return;
      setActiveExperimentId(found.id);
      setWorkingExperiment(found);
      const foundHist = resolveHistoricalAlgorithmVersion(
        found.algorithmVersion ?? found.profile.algorithmVersion,
        found.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
      );
      if (!isLegacyRuleVersion(foundHist)) {
        setSessionAlgorithmMode(resolveSimulationAlgorithmMode(foundHist));
      } else {
        setSessionAlgorithmMode(DEFAULT_SIMULATION_ALGORITHM_MODE);
      }
      setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'synced'));
      if (mode === 'replay') {
        setFrameIndex(0);
        setPlaybackState('replay');
        setActiveNav('workspace');
      } else {
        setFrameIndex(Math.min(38, found.frames.length - 1));
        setPlaybackState('frozen');
      }
    },
    [experiments],
  );

  const selectScenario = useCallback((scenario: ScenarioType) => {
    const def = EDUCATIONAL_SCENARIOS.find((s) => s.id === scenario);
    if (!def) return;
    setWorkingExperiment((prev) => {
      const algorithmVersion = getRuleVersionForMode(sessionAlgorithmMode);
      const nextProfile = { ...def.defaults, algorithmVersion };
      const proj =
        SYNTHETIC_PROJECTS.find((p) => p.id === prev.projectId) ?? SYNTHETIC_PROJECTS[0];
      const generated = generateSyntheticTelemetry(nextProfile, proj);
      return {
        ...prev,
        algorithmVersion,
        isLegacyAlgorithm: false,
        profile: nextProfile,
        notes: def.shortDescription,
        frames: generated.frames,
        events: generated.events,
        decisions: buildDecisionHistoryForRule(generated.frames, proj, algorithmVersion),
      };
    });
    setFrameIndex((prevIdx) => {
      const maxIdx = Math.round(def.defaults.durationSec / STEP_SEC);
      return Math.min(prevIdx, maxIdx);
    });
    setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'unsaved'));
  }, [sessionAlgorithmMode]);

  const activeAlgorithmMode = sessionAlgorithmMode;
  const activeRuleVersion = getRuleVersionForMode(activeAlgorithmMode);
  const activeHistoricalRuleVersion = resolveHistoricalAlgorithmVersion(
    workingExperiment.algorithmVersion ?? workingExperiment.profile.algorithmVersion,
    workingExperiment.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
  );
  const isLegacyHistoricalRun = isLegacyRuleVersion(activeHistoricalRuleVersion);

  const setActiveAlgorithmMode = useCallback(
    (mode: SimulationAlgorithmMode) => {
      const ruleVer = getRuleVersionForMode(mode);
      setSessionAlgorithmMode(mode);
      setWhatIfSnapshot((prev) => (prev ? { ...prev, algorithmVersion: ruleVer } : null));
      // Refresh active Phase 13 decisions atomically without replacing frames; never overwrite historical V1 attribution in-place
      setWorkingExperiment((prev) => {
        const hist = resolveHistoricalAlgorithmVersion(
          prev.algorithmVersion ?? prev.profile.algorithmVersion,
          prev.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
        );
        if (isLegacyRuleVersion(hist)) {
          return prev;
        }
        const proj =
          SYNTHETIC_PROJECTS.find((p) => p.id === prev.projectId) ?? SYNTHETIC_PROJECTS[0];
        return {
          ...prev,
          algorithmVersion: ruleVer,
          isLegacyAlgorithm: false,
          profile: { ...prev.profile, algorithmVersion: ruleVer },
          decisions: buildDecisionHistoryForRule(prev.frames, proj, ruleVer),
        };
      });
      if (!isLegacyRuleVersion(activeHistoricalRuleVersion)) {
        setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'unsaved'));
      }
    },
    [activeHistoricalRuleVersion],
  );

  const updateActiveExperimentName = useCallback((name: string) => {
    setWorkingExperiment((prev) => ({ ...prev, name }));
    setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'unsaved'));
  }, []);

  const updateActiveExperimentNotes = useCallback((notes: string) => {
    setWorkingExperiment((prev) => ({ ...prev, notes }));
    setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'unsaved'));
  }, []);

  const updateActiveProfile = useCallback((patch: Partial<PerturbationProfile>) => {
    let nextLen = 0;
    setWorkingExperiment((prev) => {
      const nextProfile = normalizeProfile({ ...prev.profile, ...patch });
      const proj =
        SYNTHETIC_PROJECTS.find((p) => p.id === prev.projectId) ?? SYNTHETIC_PROJECTS[0];
      const generated = generateSyntheticTelemetry(nextProfile, proj);
      nextLen = generated.frames.length;
      return {
        ...prev,
        profile: nextProfile,
        frames: generated.frames,
        events: generated.events,
      };
    });
    if (nextLen > 0) {
      setFrameIndex((idx) => Math.min(idx, nextLen - 1));
    }
    setStorageStatus((prev) => (prev === 'unavailable' ? 'unavailable' : 'unsaved'));
  }, []);

  const saveExperimentSnapshot = useCallback(
    (asNew = false): ExperimentRecord | null => {
      if (isReviewer) {
        setBackendError('Read-only Reviewer role cannot save or modify experiments.');
        return null;
      }
      const shouldCreateNew = asNew || workingExperiment.isPreset;
      const nowIso = new Date().toISOString();
      const suffix = String(Math.floor(100 + Math.random() * 899));
      const existingHist = resolveHistoricalAlgorithmVersion(
        workingExperiment.algorithmVersion ?? workingExperiment.profile.algorithmVersion,
        workingExperiment.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
      );
      // Preserve historical V1 attribution when updating a legacy record in-place; use active V2.2 rule for new runs/copies
      const persistedRule = shouldCreateNew
        ? activeRuleVersion
        : isLegacyRuleVersion(existingHist)
          ? LEGACY_V1_RULE_VERSION
          : resolveSimulationRuleVersion(existingHist);
      const nextProfile = {
        ...workingExperiment.profile,
        algorithmVersion: persistedRule,
      };
      const proj =
        SYNTHETIC_PROJECTS.find((p) => p.id === workingExperiment.projectId) ??
        SYNTHETIC_PROJECTS[0];
      const nextDecisions = buildDecisionHistoryForRule(
        workingExperiment.frames,
        proj,
        persistedRule,
      );
      const nextRecord: ExperimentRecord = shouldCreateNew
        ? {
            ...workingExperiment,
            id: `EXP-SIM-${suffix}`,
            name: workingExperiment.isPreset
              ? `${workingExperiment.name} (Copy)`
              : workingExperiment.name,
            createdAt: nowIso,
            updatedAt: nowIso,
            isPreset: false,
            isFavorite: Boolean(workingExperiment.isFavorite),
            status: 'saved',
            algorithmVersion: persistedRule,
            isLegacyAlgorithm: isLegacyRuleVersion(persistedRule),
            profile: nextProfile,
            decisions: nextDecisions,
            sourceLabel:
              backendStatus === 'connected'
                ? 'SYNTHETIC SQLITE · SAVED'
                : 'SYNTHETIC LOCAL · SAVED',
          }
        : {
            ...workingExperiment,
            updatedAt: nowIso,
            status: workingExperiment.status ?? 'saved',
            algorithmVersion: persistedRule,
            isLegacyAlgorithm: isLegacyRuleVersion(persistedRule),
            profile: nextProfile,
            decisions: nextDecisions,
            sourceLabel:
              backendStatus === 'connected'
                ? 'SYNTHETIC SQLITE · SAVED'
                : 'SYNTHETIC LOCAL · SAVED',
          };

      const nextList = shouldCreateNew
        ? [...experiments, nextRecord]
        : experiments.map((item) => (item.id === nextRecord.id ? nextRecord : item));

      setExperiments(nextList);
      setActiveExperimentId(nextRecord.id);
      setWorkingExperiment(nextRecord);
      if (authMode !== 'authenticated') {
        persistOfflineDrafts(nextList);
      } else {
        setStorageStatus('synced');
      }

      const opEpoch = sessionGuardRef.current.currentEpoch();
      const opUserId = sessionGuardRef.current.currentUserId();
      if (backendStatus === 'connected' && currentUser?.role === 'operator') {
        void upsertExperimentToApi(nextRecord, true).catch((err: Error) => {
          if (sessionGuardRef.current.isCurrent(opEpoch, opUserId)) {
            setBackendError(`SQLite sync failed: ${err.message}`);
          }
        });
      }
      return nextRecord;
    },
    [activeRuleVersion, authMode, backendStatus, currentUser?.role, experiments, isReviewer, persistOfflineDrafts, workingExperiment],
  );

  const renameExperiment = useCallback(
    (id: string, name: string) => {
      if (isReviewer) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      const nextList = experiments.map((e) => (e.id === id ? { ...e, name: trimmed } : e));
      setExperiments(nextList);
      if (workingExperiment.id === id) {
        setWorkingExperiment((prev) => ({ ...prev, name: trimmed }));
      }
      if (authMode !== 'authenticated') {
        persistOfflineDrafts(nextList);
      }
      const opEpoch = sessionGuardRef.current.currentEpoch();
      const opUserId = sessionGuardRef.current.currentUserId();
      if (backendStatus === 'connected') {
        void patchExperimentApi(id, { name: trimmed }).catch((err: Error) => {
          if (sessionGuardRef.current.isCurrent(opEpoch, opUserId)) {
            setBackendError(`Backend update failed: ${err.message}`);
          }
        });
      }
    },
    [authMode, backendStatus, experiments, isReviewer, persistOfflineDrafts, workingExperiment.id],
  );

  const toggleFavorite = useCallback(
    (id: string) => {
      if (isReviewer) return;
      const target = experiments.find((e) => e.id === id);
      if (!target) return;
      const nextFav = !target.isFavorite;
      const nextList = experiments.map((e) => (e.id === id ? { ...e, isFavorite: nextFav } : e));
      setExperiments(nextList);
      if (workingExperiment.id === id) {
        setWorkingExperiment((prev) => ({ ...prev, isFavorite: nextFav }));
      }
      if (authMode !== 'authenticated') {
        persistOfflineDrafts(nextList);
      }
      if (backendStatus === 'connected') {
        void patchExperimentApi(id, { isFavorite: nextFav }).catch(() => undefined);
      }
    },
    [authMode, backendStatus, experiments, isReviewer, persistOfflineDrafts, workingExperiment.id],
  );

  const deleteExperiment = useCallback(
    (id: string) => {
      if (isReviewer) return;
      const target = experiments.find((e) => e.id === id);
      if (!target || target.isPreset) return;
      const nextList = experiments.filter((e) => e.id !== id);
      setExperiments(nextList);
      if (authMode !== 'authenticated') {
        persistOfflineDrafts(nextList);
      }
      if (activeExperimentId === id && nextList.length > 0) {
        setActiveExperimentId(nextList[0].id);
        setWorkingExperiment(nextList[0]);
        setFrameIndex(Math.min(38, nextList[0].frames.length - 1));
        setPlaybackState('frozen');
      }
      if (compareLeftId === id) setCompareLeftId(nextList[0].id);
      if (compareRightId === id) setCompareRightId(nextList[0].id);
      const opEpoch = sessionGuardRef.current.currentEpoch();
      const opUserId = sessionGuardRef.current.currentUserId();
      if (backendStatus === 'connected') {
        void deleteExperimentApi(id).catch((err: Error) => {
          if (sessionGuardRef.current.isCurrent(opEpoch, opUserId)) {
            setBackendError(`Backend delete failed: ${err.message}`);
          }
        });
      }
    },
    [
      activeExperimentId,
      authMode,
      backendStatus,
      compareLeftId,
      compareRightId,
      experiments,
      isReviewer,
      persistOfflineDrafts,
    ],
  );

  const saveBenchmarkResult = useCallback(
    async (result: BenchmarkRunResult) => {
      if (backendStatus !== 'connected' || isReviewer) return;
      const opEpoch = sessionGuardRef.current.currentEpoch();
      const opUserId = sessionGuardRef.current.currentUserId();
      const runId =
        result.runId ||
        `BM-${result.config.seed}-${Date.now().toString(36).toUpperCase()}`;
      try {
        const saved = await saveBenchmarkToApi(result, runId);
        if (!sessionGuardRef.current.isCurrent(opEpoch, opUserId)) return;
        setBenchmarkHistory((prev) => [saved, ...prev].slice(0, 25));
      } catch (err) {
        if (!sessionGuardRef.current.isCurrent(opEpoch, opUserId)) return;
        setBackendError(
          `Benchmark ran locally, but SQLite persistence failed: ${(err as Error).message}`,
        );
      }
    },
    [backendStatus, isReviewer],
  );

  const resetLocalStorage = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY_EXPERIMENTS);
      window.localStorage.removeItem(STORAGE_KEY_PREFS);
    } catch {
      // Ignore storage error
    }
    const fresh = createPresetExperiments();
    const defaultRun = fresh[2] ?? fresh[0];
    setExperiments(fresh);
    setActiveExperimentId(defaultRun.id);
    setWorkingExperiment(defaultRun);
    setPreferences(getDefaultPrefs());
    setFrameIndex(38);
    setPlaybackState('frozen');
    setCompareLeftId(fresh[0].id);
    setCompareRightId(defaultRun.id);
    setPendingMigrationRecords([]);
    setStorageStatus('synced');
    setStorageMessage(null);
  }, []);

  const playSimulation = useCallback(() => {
    setFrameIndex((prev) => (prev >= workingExperiment.frames.length - 1 ? 0 : prev));
    setPlaybackState('running');
  }, [workingExperiment.frames.length]);

  const pauseSimulation = useCallback(() => {
    setPlaybackState('paused');
  }, []);

  const resumeSimulation = useCallback(() => {
    setFrameIndex((prev) => (prev >= workingExperiment.frames.length - 1 ? 0 : prev));
    setPlaybackState('running');
  }, [workingExperiment.frames.length]);

  const replaySimulation = useCallback(() => {
    setFrameIndex(0);
    setPlaybackState('replay');
  }, []);

  const togglePlayPause = useCallback(() => {
    setPlaybackState((prev) => {
      if (prev === 'running' || prev === 'replay') return 'paused';
      if (clampedFrameIndex >= workingExperiment.frames.length - 1) {
        setFrameIndex(0);
      }
      return 'running';
    });
  }, [clampedFrameIndex, workingExperiment.frames.length]);

  const freezeAtFrame = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, workingExperiment.frames.length - 1));
      setFrameIndex(clamped);
      setPlaybackState('frozen');
    },
    [workingExperiment.frames.length],
  );

  const freezeAtTime = useCallback(
    (tSec: number) => {
      const idx = Math.round(tSec / STEP_SEC);
      freezeAtFrame(idx);
    },
    [freezeAtFrame],
  );

  const stepFrame = useCallback(
    (delta: number) => {
      setPlaybackState('frozen');
      setFrameIndex((prev) =>
        Math.max(0, Math.min(prev + delta, workingExperiment.frames.length - 1)),
      );
    },
    [workingExperiment.frames.length],
  );

  const resetPlayback = useCallback(() => {
    setFrameIndex(0);
    setPlaybackState('paused');
  }, []);

  const replayFromTime = useCallback(
    (tSec: number) => {
      const idx = Math.max(
        0,
        Math.min(Math.round(tSec / STEP_SEC), workingExperiment.frames.length - 1),
      );
      setFrameIndex(idx);
      setPlaybackState('replay');
      setActiveNav('workspace');
    },
    [workingExperiment.frames.length],
  );

  const captureWhatIfSnapshot = useCallback(() => {
    setPlaybackState('frozen');
    const frozenCopy: TelemetryFrame = { ...currentFrame };
    setWhatIfSnapshot({
      sourceExperimentId: workingExperiment.id,
      sourceExperimentName: workingExperiment.name,
      algorithmVersion: activeRuleVersion,
      capturedAtIso: new Date().toISOString(),
      timestampSec: currentFrame.tSec,
      originalFrame: frozenCopy,
      modifiedFrame: { ...frozenCopy },
      modifiedField: 'none',
    });
    setActiveNav('comparison');
  }, [activeRuleVersion, currentFrame, workingExperiment.id, workingExperiment.name]);

  const updateWhatIfCopy = useCallback(
    (
      field: WhatIfSnapshot['modifiedField'],
      patch: {
        relativeBrightnessPct?: number;
        markerObservationUrad?: number;
        observationAvailable?: boolean;
        obstructionActive?: boolean;
      },
    ) => {
      setWhatIfSnapshot((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          modifiedField: field,
          modifiedFrame: applyWhatIfModification(prev.originalFrame, activeProject, patch),
        };
      });
    },
    [activeProject],
  );

  const restoreWhatIfOriginal = useCallback(() => {
    setWhatIfSnapshot((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        modifiedField: 'none',
        modifiedFrame: { ...prev.originalFrame },
      };
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (whyModalOpen) {
          setWhyModalOpen(false);
          return;
        }
        if (focusMode) setFocusMode(false);
        if (presentationMode) setPresentationMode(false);
      } else if (e.key === ' ' && (activeNav === 'workspace' || activeNav === 'simulation-lab')) {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowRight' && (activeNav === 'workspace' || activeNav === 'simulation-lab')) {
        e.preventDefault();
        stepFrame(1);
      } else if (e.key === 'ArrowLeft' && (activeNav === 'workspace' || activeNav === 'simulation-lab')) {
        e.preventDefault();
        stepFrame(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNav, focusMode, presentationMode, stepFrame, togglePlayPause, whyModalOpen]);

  const value: WorkspaceContextValue = {
    appVersion: APP_VERSION,
    surfaceMode,
    openLandingSurface,
    openWorkspaceSurface,
    openPresentationSurface,
    exitPresentationSurface,
    currentUser,
    authStatus,
    authMode,
    authError,
    isReviewer,
    lastSyncedAtIso,
    completeFirstRunSetup,
    signIn,
    signOut,
    enterOfflineMode,
    openSignInPrompt,
    activeNav,
    setActiveNav,
    activeAlgorithmMode,
    activeRuleVersion,
    activeHistoricalRuleVersion,
    isLegacyHistoricalRun,
    setActiveAlgorithmMode,
    projects: SYNTHETIC_PROJECTS,
    activeProject,
    selectProject,
    experiments,
    activeExperiment: workingExperiment,
    selectExperiment,
    selectScenario,
    updateActiveExperimentName,
    updateActiveExperimentNotes,
    updateActiveProfile,
    saveExperimentSnapshot,
    renameExperiment,
    toggleFavorite,
    deleteExperiment,
    resetLocalStorage,
    storageStatus,
    storageMessage,
    backendStatus,
    backendError,
    isLoadingBackend,
    retryBackendConnection: syncFromBackend,
    refreshFromBackend: syncFromBackend,
    pendingMigrationRecords,
    migrateLocalToBackend,
    benchmarkHistory,
    saveBenchmarkResult,
    playbackState,
    frameIndex: clampedFrameIndex,
    currentFrame,
    inputHistoryWindow,
    playbackSpeed,
    setPlaybackSpeed,
    playSimulation,
    pauseSimulation,
    resumeSimulation,
    replaySimulation,
    togglePlayPause,
    freezeAtFrame,
    freezeAtTime,
    stepFrame,
    resetPlayback,
    replayFromTime,
    whatIfSnapshot,
    captureWhatIfSnapshot,
    updateWhatIfCopy,
    restoreWhatIfOriginal,
    focusMode,
    setFocusMode,
    presentationMode,
    setPresentationMode: setPresentationModeWrapped,
    preferences,
    updatePreferences,
    compareLeftId,
    compareRightId,
    setCompareLeftId,
    setCompareRightId,
    whyModalOpen,
    setWhyModalOpen,
    mobileInspectorOpen,
    setMobileInspectorOpen,
    mobileNavOpen,
    setMobileNavOpen,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
