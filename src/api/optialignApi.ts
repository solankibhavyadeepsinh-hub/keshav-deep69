import type { ExperimentRecord, WorkspacePreferences } from '../types/optialign.ts';
import type { BenchmarkRunResult } from '../utils/benchmarkEngine.ts';
import {
  buildDecisionHistoryForRule,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
} from '../utils/simulationEngineSelector.ts';
import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';

const RAW_API_BASE_URL =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ??
  'http://127.0.0.1:8000/api/v1';

export const API_BASE_URL = RAW_API_BASE_URL.replace(/\/+$/, '');

export const IS_REMOTE_BACKEND = !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(
  API_BASE_URL,
);

export const API_HOST_LABEL = (() => {
  try {
    return new URL(API_BASE_URL).host;
  } catch {
    return '127.0.0.1:8000';
  }
})();

const API_REQUEST_TIMEOUT_MS = IS_REMOTE_BACKEND ? 45000 : 5000;

const SESSION_TOKEN_KEY = 'optialign.phase7.session_token';

export interface TokenStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let inMemoryToken: string | null = null;
let authGeneration = 0;
let tokenStorageOverride: TokenStorageLike | null | undefined;
let unauthorizedHandler: (() => void) | null = null;

function resolveTokenStorage(): TokenStorageLike | null {
  if (tokenStorageOverride !== undefined) {
    return tokenStorageOverride;
  }
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function writeTokenValue(token: string | null): void {
  inMemoryToken = token;
  try {
    const storage = resolveTokenStorage();
    if (!storage) return;
    if (token) {
      storage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      storage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // Fallback gracefully to in-memory session token only
  }
}

export function setTokenStorageForTesting(storage: TokenStorageLike | null | undefined): void {
  tokenStorageOverride = storage;
}

export function resetAuthClientStateForTesting(): void {
  authGeneration = 0;
  inMemoryToken = null;
  unauthorizedHandler = null;
  tokenStorageOverride = undefined;
}

export function getAuthGeneration(): number {
  return authGeneration;
}

export function beginAuthTransition(): number {
  authGeneration += 1;
  writeTokenValue(null);
  return authGeneration;
}

function commitAuthTokenIfCurrent(token: string, expectedGeneration: number): boolean {
  if (expectedGeneration !== authGeneration) {
    return false;
  }
  writeTokenValue(token);
  return true;
}

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  try {
    const storage = resolveTokenStorage();
    const stored = storage ? storage.getItem(SESSION_TOKEN_KEY) : null;
    inMemoryToken = stored;
    return stored;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  authGeneration += 1;
  writeTokenValue(token);
}

export type UserRole = 'operator' | 'reviewer';

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AuthStatusResponse {
  initialized: boolean;
  operatorCount: number;
  reviewerCount: number;
  sessionTtlHours: number;
  publicSetupEnabled?: boolean;
  hostedMode?: boolean;
}

export interface SessionAuthResponse {
  user: UserAccount;
  accessToken: string;
  expiresAtIso: string;
  tokenType: 'bearer';
}

export interface AuditLogEntry {
  id: number;
  timestampIso: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  result: string;
  detail: string;
}

export interface SystemErrorEntry {
  id: number;
  timestampIso: string;
  source: string;
  severity: string;
  message: string;
}

export interface SystemHealthDetails {
  backendAvailable: boolean;
  dbOk: boolean;
  dbIntegrityOk: boolean;
  appVersion: string;
  dataSource: string;
  dbPath: string;
  dbSizeBytes: number;
  experimentCount: number;
  reportCount: number;
  benchmarkCount: number;
  userCount: number;
  lastSuccessfulBackupIso: string | null;
  lastBackupType: string | null;
  lastBackupVerified: boolean;
  offlineReadyArchitecture: boolean;
  dbEngine?: string;
  recentErrors: SystemErrorEntry[];
}

export interface HealthResponse {
  status: string;
  dbOk: boolean;
  version: string;
  dataSource: string;
  dbEngine?: string;
  dbPath: string;
}

export interface BackupBundle {
  schemaVersion: string;
  exportedAtIso: string;
  dataSource: 'synthetic_only';
  experiments: ExperimentRecord[];
  benchmarks: SavedBenchmarkRecord[];
  preferences?: WorkspacePreferences | null;
}

export interface SavedBenchmarkRecord {
  id: string;
  executedAtIso: string;
  mode: string;
  seed: number;
  batchSize: number;
  ruleVersion: string;
  datasetDescription: string;
  totalExperiments: number;
  config: Record<string, unknown>;
  summary: Record<string, unknown>;
  scenarioBreakdown: Array<Record<string, unknown>>;
  failureCases: Array<Record<string, unknown>>;
}

export interface RestoreResult {
  importedExperiments: number;
  importedBenchmarks: number;
  skippedDuplicates: string[];
  overwrittenIds: string[];
}

function buildAuthHeaders(token: string | null, extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
    Object.assign(headers, extra as Record<string, string>);
  }
  return headers;
}

interface ApiRequestOptions {
  explicitToken?: string | null;
  skipUnauthorizedHandler?: boolean;
}

async function executeGuardedFetch(
  path: string,
  init?: RequestInit,
  options?: ApiRequestOptions,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
  const capturedGen = authGeneration;
  const capturedToken =
    options?.explicitToken !== undefined ? options.explicitToken : getAuthToken();
  const hadToken = Boolean(capturedToken);
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: buildAuthHeaders(capturedToken, init?.headers),
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body.detail) detail = body.detail;
      } catch {
        // fallback to status code
      }
      if (res.status === 429 && detail === 'HTTP 429') {
        const retryAfter = res.headers.get('Retry-After');
        detail = retryAfter
          ? `Too many failed login attempts. Try again in ${retryAfter} seconds.`
          : 'Too many failed login attempts. Please wait before retrying.';
      }
      const isAuthLifecycleRoute =
        path.startsWith('/auth/login') ||
        path.startsWith('/auth/setup') ||
        path.startsWith('/auth/logout');
      const tokenStillActiveForThisRequest =
        capturedGen === authGeneration && getAuthToken() === capturedToken;
      if (
        res.status === 401 &&
        hadToken &&
        !options?.skipUnauthorizedHandler &&
        !isAuthLifecycleRoute &&
        tokenStillActiveForThisRequest
      ) {
        setAuthToken(null);
        unauthorizedHandler?.();
      }
      throw new Error(detail);
    }
    return res;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  options?: ApiRequestOptions,
): Promise<T> {
  const res = await executeGuardedFetch(path, init, options);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function apiFetchBlob(
  path: string,
  init?: RequestInit,
): Promise<Blob> {
  const res = await executeGuardedFetch(path, init);
  return res.blob();
}

export async function checkBackendHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health');
}

export async function getAuthStatusApi(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/auth/status');
}

export async function setupFirstOperatorApi(payload: {
  username: string;
  displayName: string;
  password: string;
}): Promise<SessionAuthResponse> {
  const attemptGen = beginAuthTransition();
  const resp = await apiRequest<SessionAuthResponse>(
    '/auth/setup',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { explicitToken: null, skipUnauthorizedHandler: true },
  );
  commitAuthTokenIfCurrent(resp.accessToken, attemptGen);
  return resp;
}

export async function loginApi(payload: {
  username: string;
  password: string;
}): Promise<SessionAuthResponse> {
  const attemptGen = beginAuthTransition();
  const resp = await apiRequest<SessionAuthResponse>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { explicitToken: null, skipUnauthorizedHandler: true },
  );
  commitAuthTokenIfCurrent(resp.accessToken, attemptGen);
  return resp;
}

export async function logoutApi(): Promise<void> {
  const tokenToRevoke = getAuthToken();
  const logoutGen = beginAuthTransition();
  try {
    if (tokenToRevoke) {
      await apiRequest<void>(
        '/auth/logout',
        { method: 'POST' },
        { explicitToken: tokenToRevoke, skipUnauthorizedHandler: true },
      );
    }
  } finally {
    if (logoutGen === authGeneration) {
      writeTokenValue(null);
    }
  }
}

export async function getMeApi(): Promise<UserAccount> {
  return apiRequest<UserAccount>('/auth/me');
}

export async function listUsersApi(): Promise<UserAccount[]> {
  return apiRequest<UserAccount[]>('/auth/users');
}

export async function createUserApi(payload: {
  username: string;
  displayName: string;
  role: UserRole;
  password: string;
}): Promise<UserAccount> {
  return apiRequest<UserAccount>('/auth/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchSystemHealthDetailsApi(): Promise<SystemHealthDetails> {
  return apiRequest<SystemHealthDetails>('/system/health');
}

export async function listAuditLogsApi(params?: {
  limit?: number;
  action?: string;
  result?: string;
}): Promise<AuditLogEntry[]> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.action && params.action !== 'all') qs.set('action', params.action);
  if (params?.result && params.result !== 'all') qs.set('result', params.result);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<AuditLogEntry[]>(`/audit${suffix}`);
}

export async function listExperimentsFromApi(): Promise<ExperimentRecord[]> {
  return apiRequest<ExperimentRecord[]>('/experiments');
}

export async function upsertExperimentToApi(
  exp: ExperimentRecord,
  overwrite = true,
): Promise<ExperimentRecord> {
  const project =
    SYNTHETIC_PROJECTS.find((p) => p.id === exp.projectId) ?? SYNTHETIC_PROJECTS[0];
  const explicitAlgo = exp.algorithmVersion ?? exp.profile.algorithmVersion;
  const fallbackPreset = exp.isPreset ? undefined : LEGACY_V1_RULE_VERSION;
  const ruleVersion = resolveHistoricalAlgorithmVersion(explicitAlgo, fallbackPreset);
  const decisions = buildDecisionHistoryForRule(exp.frames, project, ruleVersion);

  return apiRequest<ExperimentRecord>('/experiments', {
    method: 'POST',
    body: JSON.stringify({
      id: exp.id,
      projectId: exp.projectId,
      name: exp.name,
      createdAt: exp.createdAt,
      isPreset: exp.isPreset,
      isFavorite: Boolean(exp.isFavorite),
      status: exp.isPreset ? 'preset' : exp.status ?? 'saved',
      sourceLabel: exp.sourceLabel,
      algorithmVersion: ruleVersion,
      notes: exp.notes,
      profile: { ...exp.profile, algorithmVersion: ruleVersion },
      frames: exp.frames,
      events: exp.events,
      decisions,
      overwrite,
    }),
  });
}

export async function patchExperimentApi(
  id: string,
  patch: Partial<{
    name: string;
    notes: string;
    isFavorite: boolean;
    status: 'preset' | 'saved' | 'archived';
    algorithmVersion: string;
  }>,
): Promise<ExperimentRecord> {
  return apiRequest<ExperimentRecord>(`/experiments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteExperimentApi(id: string): Promise<void> {
  await apiRequest<void>(`/experiments/${encodeURIComponent(id)}?confirm=true`, {
    method: 'DELETE',
  });
}

export async function saveBenchmarkToApi(
  result: BenchmarkRunResult,
  runId: string,
): Promise<SavedBenchmarkRecord> {
  const effectiveId = runId || result.runId;
  const payload: SavedBenchmarkRecord = {
    id: effectiveId,
    executedAtIso: result.executedAtIso,
    mode: result.config.mode,
    seed: result.config.seed,
    batchSize: result.config.batchSize,
    ruleVersion: result.ruleVersion,
    datasetDescription: result.datasetDescription,
    totalExperiments: result.totalExperiments,
    config: result.config as unknown as Record<string, unknown>,
    summary: {
      runId: effectiveId,
      sampleSize: result.sampleSize,
      seedCount: result.seedCount,
      seedsExecuted: result.seedsExecuted,
      totalExperiments: result.totalExperiments,
      availableStreamsCount: result.availableStreamsCount,
      validObservationsCount: result.validObservationsCount,
      unavailableObservationsCount: result.unavailableObservationsCount,
      obstructedObservationsCount: result.obstructedObservationsCount,
      excludedObservationsCount: result.excludedObservationsCount,
      insufficientEvidenceCount: result.insufficientEvidenceCount,
      conflictingObservationCount: result.conflictingObservationCount,
      unresolvedTotalCount: result.unresolvedTotalCount,
      methodDisagreementCount: result.methodDisagreementCount,
      strata: result.strata,
      stratumBreakdown: result.stratumBreakdown,
      seedBreakdown: result.seedBreakdown,
      deduplication: result.deduplication,
      allExecutedView: result.allExecutedView,
      uniqueOnlyView: result.uniqueOnlyView,
      labelIndependenceAudit: result.labelIndependenceAudit,
      evaluationLimitations: result.evaluationLimitations,
      observationAvailabilityRate: result.observationAvailabilityRate,
      testCompletionRate: result.testCompletionRate,
      methodA: result.methodA,
      methodB: result.methodB,
    },
    scenarioBreakdown: result.scenarioBreakdown as unknown as Array<Record<string, unknown>>,
    failureCases: result.failureCases.map((fc) => ({
      caseId: fc.caseId,
      experimentId: fc.experimentId,
      scenario: fc.scenario,
      timestampSec: fc.timestampSec,
      expectedInterpretation: fc.expectedInterpretation,
      methodADecision: fc.methodA.decisionState,
      methodBDecision: fc.methodB.decisionState,
      methodBEvidence: fc.methodB.evidenceState,
      disagreementReason: fc.disagreementReason,
      frame: fc.frame as unknown as Record<string, unknown>,
    })),
  };

  return apiRequest<SavedBenchmarkRecord>('/benchmarks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listBenchmarksFromApi(): Promise<SavedBenchmarkRecord[]> {
  return apiRequest<SavedBenchmarkRecord[]>('/benchmarks');
}

export async function fetchSettingsFromApi(): Promise<WorkspacePreferences> {
  return apiRequest<WorkspacePreferences>('/settings');
}

export async function saveSettingsToApi(
  prefs: WorkspacePreferences,
): Promise<WorkspacePreferences> {
  return apiRequest<WorkspacePreferences>('/settings', {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
}

export async function exportBackupFromApi(): Promise<BackupBundle> {
  return apiRequest<BackupBundle>('/backup/export');
}

export async function restoreBackupToApi(
  bundle: BackupBundle,
  conflictMode: 'skip' | 'overwrite',
  confirm: boolean,
): Promise<RestoreResult> {
  return apiRequest<RestoreResult>('/backup/restore', {
    method: 'POST',
    body: JSON.stringify({ bundle, conflictMode, confirm }),
  });
}

export async function downloadSqliteBackupBlobApi(): Promise<Blob> {
  return apiFetchBlob('/backup/sqlite', { method: 'GET' });
}

export type ReportType = 'single' | 'comparative' | 'failure';

export interface TraceabilityItem {
  metricLabel: string;
  valueDisplay: string;
  sourceExperimentId: string;
  datasetSource: string;
  ruleVersion: string;
  benchmarkSeed: number | null;
  calculationMethod: string;
  numerator: number | null;
  denominator: number | null;
  executionTimestamp: string;
}

export interface ReportSnapshot {
  id: string;
  title: string;
  reportType: ReportType;
  createdAt: string;
  updatedAt: string;
  appVersion: string;
  ruleVersion: string;
  experimentRuleVersions?: Record<string, string>;
  experimentRuleSummary?: string;
  benchmarkRuleVersion?: string | null;
  syntheticLabel: string;
  reviewerNotes: string;
  selectedSections: string[];
  sourceExperimentIds: string[];
  benchmarkRunId: string | null;
  executiveSummary: string;
  experimentSnapshots: Array<{
    id: string;
    name: string;
    projectId: string;
    scenario: string;
    durationSec: number;
    relativeBrightnessPct: number;
    markerPositionUrad: number;
    sourceLabel: string;
    algorithmVersion?: string;
    isLegacyAlgorithm?: boolean;
    frameCount: number;
    unavailableFrames: number;
    peakAngularErrorUrad: number;
    minBrightnessPct: string;
    createdAt: string;
  }>;
  decisionSummary: Array<{
    experimentId: string;
    tSec: number;
    decisionState: string;
    evidenceState: string;
    recommendationTitle: string;
    reason: string;
    ruleVersion?: string;
    pitchTrimUrad?: number | null;
    yawTrimUrad?: number | null;
    proposedResidualUrad?: number | null;
  }>;
  comparisonSummary: {
    benchmarkId: string;
    mode: string;
    seed: number;
    seedCount?: number;
    seedsExecuted?: number[];
    ruleVersion: string;
    totalExperiments: number;
    deduplication?: {
      totalExecutedCases: number;
      uniqueObservationFrames: number;
      repeatedObservations: number;
      validUniqueObservations: number;
      excludedUniqueObservations: number;
    } | null;
    allExecutedView?: {
      sampleSize: number;
      validCount: number;
      excludedCount: number;
      methodA: Record<string, { display?: string; percent?: number | null }>;
      methodB: Record<string, { display?: string; percent?: number | null }>;
    } | null;
    uniqueOnlyView?: {
      sampleSize: number;
      validCount: number;
      excludedCount: number;
      methodA: Record<string, { display?: string; percent?: number | null }>;
      methodB: Record<string, { display?: string; percent?: number | null }>;
    } | null;
    labelIndependenceAudit?: {
      outputsIsolatedFromOracle?: boolean;
      scenarioLabelsIsolatedFromMethods?: boolean;
      oracleSharesThresholdsWithMethodB?: boolean;
      auditSummary?: string;
      physicalValidationStatus?: string;
    } | null;
    methodA: Record<string, { display?: string; percent?: number | null }>;
    methodB: Record<string, { display?: string; percent?: number | null }>;
  } | null;
  failureCases: Array<{
    caseId: string;
    experimentId: string;
    scenario: string;
    timestampSec: number;
    expectedInterpretation: string;
    methodADecision: string;
    methodBDecision: string;
    methodBEvidence: string;
    disagreementReason: string;
  }>;
  traceability: TraceabilityItem[];
  limitations: string[];
}

export interface ReportGenerateRequest {
  title: string;
  reportType: ReportType;
  experimentIds: string[];
  benchmarkRunId?: string | null;
  selectedSections: string[];
  reviewerNotes: string;
  save: boolean;
}

export interface ResearchAnalytics {
  generatedAtIso: string;
  experimentCount: number;
  presetCount: number;
  savedCount: number;
  benchmarkCount: number;
  sampleSize?: number;
  availableStreams?: number;
  validObservations?: number;
  unavailableObservations?: number;
  obstructedObservations?: number;
  excludedObservations?: number;
  incorrectRecommendations?: number;
  correctUncertaintyResponses?: number;
  evaluationUnit?: string;
  ruleVersion?: string;
  datasetSource?: string;
  scenarioDistribution: Array<{ scenario: string; label: string; count: number }>;
  unresolvedCases: { numerator: number; denominator: number; percent: number | null; display: string };
  falseRecommendationRate: { numerator: number; denominator: number; percent: number | null; display: string };
  missedSimulatedShiftRate: { numerator: number; denominator: number; percent: number | null; display: string };
  comparisonSummaries: Array<{
    id: string;
    executedAtIso: string;
    mode: string;
    seed: number;
    totalExperiments: number;
    failureCount: number;
    methodAFalseCorrection: string;
    methodBFalseCorrection: string;
    methodAMissedShift: string;
    methodBMissedShift: string;
  }>;
  experimentTrends: Array<{
    experimentId: string;
    name: string;
    createdDate: string;
    scenario: string;
    peakOffsetUrad: number;
    avgBrightnessPct: number | null;
    frameCount: number;
  }>;
}

export async function fetchAnalyticsFromApi(): Promise<ResearchAnalytics> {
  return apiRequest<ResearchAnalytics>('/analytics');
}

export async function listReportsFromApi(params?: {
  q?: string;
  reportType?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<ReportSnapshot[]> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.reportType && params.reportType !== 'all') qs.set('report_type', params.reportType);
  if (params?.dateFrom) qs.set('date_from', params.dateFrom);
  if (params?.dateTo) qs.set('date_to', params.dateTo);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<ReportSnapshot[]>(`/reports${suffix}`);
}

export async function generateReportApi(
  req: ReportGenerateRequest,
): Promise<ReportSnapshot> {
  return apiRequest<ReportSnapshot>('/reports/generate', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export async function renameReportApi(id: string, title: string): Promise<ReportSnapshot> {
  return apiRequest<ReportSnapshot>(`/reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function deleteReportApi(id: string): Promise<void> {
  await apiRequest<void>(`/reports/${encodeURIComponent(id)}?confirm=true`, {
    method: 'DELETE',
  });
}

export async function downloadSavedReportPdfBlobApi(id: string): Promise<Blob> {
  return apiFetchBlob(`/reports/${encodeURIComponent(id)}/pdf`, { method: 'GET' });
}

export async function downloadBenchmarkPdfBlobApi(result: BenchmarkRunResult): Promise<Blob> {
  return apiFetchBlob('/benchmarks/pdf', {
    method: 'POST',
    body: JSON.stringify({
      runId: result.runId,
      executedAtIso: result.executedAtIso,
      mode: result.config.mode,
      ruleVersion: result.ruleVersion,
      datasetDescription: result.datasetDescription,
      evaluationUnit: result.evaluationUnit,
      seedsExecuted: result.seedsExecuted,
      seedCount: result.seedCount,
      sampleSize: result.sampleSize,
      availableStreamsCount: result.availableStreamsCount,
      validObservationsCount: result.validObservationsCount,
      unavailableObservationsCount: result.unavailableObservationsCount,
      obstructedObservationsCount: result.obstructedObservationsCount,
      excludedObservationsCount: result.excludedObservationsCount,
      insufficientEvidenceCount: result.insufficientEvidenceCount,
      conflictingObservationCount: result.conflictingObservationCount,
      unresolvedTotalCount: result.unresolvedTotalCount,
      methodDisagreementCount: result.methodDisagreementCount,
      observationAvailabilityRate: result.observationAvailabilityRate,
      deduplication: result.deduplication,
      allExecutedView: result.allExecutedView,
      uniqueOnlyView: result.uniqueOnlyView,
      scenarioBreakdown: result.scenarioBreakdown,
      seedBreakdown: result.seedBreakdown,
      labelIndependenceAudit: result.labelIndependenceAudit,
      evaluationLimitations: result.evaluationLimitations,
      failureCases: result.failureCases.map((fc) => ({
        caseId: fc.caseId,
        experimentId: fc.experimentId,
        seed: fc.seed,
        scenario: fc.scenario,
        scenarioLabel: fc.scenarioLabel,
        timestampSec: fc.timestampSec,
        expectedInterpretation: fc.expectedInterpretation,
        methodADecision: fc.methodA.decisionState,
        methodBDecision: fc.methodB.decisionState,
        methodBEvidence: fc.methodB.evidenceState,
        disagreementReason: fc.disagreementReason,
      })),
    }),
  });
}

export interface EvidencePackageBundle {
  packageSchema: string;
  exportedAtIso: string;
  applicationVersion: string;
  dataSource: 'synthetic_only';
  disclaimer: string;
  evaluationDefinitions: Record<string, string>;
  benchmarkConfiguration: Record<string, unknown> | null;
  comparisonResults: Record<string, unknown> | null;
  failureCases: Array<Record<string, unknown>>;
  syntheticExperiments: ExperimentRecord[];
  reportSnapshot: ReportSnapshot;
  generatedReportPdfFilename: string;
  generatedReportPdfBase64: string | null;
}

export async function fetchSavedEvidencePackageApi(
  reportId: string,
): Promise<EvidencePackageBundle> {
  return apiRequest<EvidencePackageBundle>(
    `/reports/${encodeURIComponent(reportId)}/evidence-package`,
  );
}

export async function fetchPreviewEvidencePackageApi(
  req: ReportGenerateRequest,
): Promise<EvidencePackageBundle> {
  return apiRequest<EvidencePackageBundle>('/reports/evidence-package', {
    method: 'POST',
    body: JSON.stringify({ ...req, save: false }),
  });
}

export async function downloadPreviewPdfApi(req: ReportGenerateRequest): Promise<Blob> {
  return apiFetchBlob('/reports/preview-pdf', {
    method: 'POST',
    body: JSON.stringify({ ...req, save: false }),
  });
}
