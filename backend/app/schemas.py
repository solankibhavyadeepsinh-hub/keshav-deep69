import math
from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


ScenarioType = Literal[
    "stable-observation",
    "reduced-brightness",
    "marker-displacement",
    "temporary-obstruction",
    "missing-observation",
]


class PerturbationProfileSchema(BaseModel):
    scenario: ScenarioType = "marker-displacement"
    type: str = "step-disturbance"
    peakTiltUrad: float = Field(ge=0, le=1000)
    frequencyHz: float = Field(ge=0, le=20)
    turbulenceIndex: float = Field(ge=0, le=5)
    onsetSec: float = Field(ge=0, le=60)
    controlLoopEnabled: bool = True
    relativeBrightnessPct: float = Field(ge=0, le=100)
    markerPositionUrad: float = Field(ge=-500, le=500)
    observationAvailable: bool = True
    simulatedObstruction: bool = False
    durationSec: float = Field(ge=10, le=60)
    algorithmVersion: str | None = None


class TelemetryFrameSchema(BaseModel):
    tSec: float = Field(ge=0, le=120)
    pitchErrUrad: float
    yawErrUrad: float
    totalAngularErrUrad: float = Field(ge=0)
    fsmPitchCmdUrad: float
    fsmYawCmdUrad: float
    qpdOffsetXUm: float
    qpdOffsetYUm: float
    rxPowerDbm: float
    scintillationIndex: float = Field(ge=0)
    trackingState: str
    dataValid: bool
    relativeBrightnessPct: float | None = Field(default=None, ge=0, le=100)
    markerObservationUrad: float | None = None
    expectedBrightnessPct: float = Field(ge=0, le=100)
    expectedMarkerUrad: float
    obstructionActive: bool
    observationAvailable: bool

    @field_validator(
        "tSec",
        "pitchErrUrad",
        "yawErrUrad",
        "totalAngularErrUrad",
        "rxPowerDbm",
        "scintillationIndex",
    )
    @classmethod
    def _ensure_finite(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("Synthetic observation value must be finite")
        return v


class SyntheticEventSchema(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    tSec: float = Field(ge=0, le=120)
    severity: Literal["info", "nominal", "warning", "error"]
    category: str
    title: str = Field(min_length=1, max_length=200)
    detail: str = Field(max_length=1000)


class DecisionHistoryEntrySchema(BaseModel):
    tSec: float = Field(ge=0)
    decisionState: str
    evidenceState: str
    recommendationTitle: str
    reason: str
    brightnessPct: float | None = None
    markerObsUrad: float | None = None
    ruleVersion: str = "optialign-rules-v0.4.0"
    pitchTrimUrad: float | None = None
    yawTrimUrad: float | None = None
    proposedResidualUrad: float | None = None


class ExperimentCreateSchema(BaseModel):
    id: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    projectId: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    createdAt: str = Field(min_length=1, max_length=64)
    isPreset: bool = False
    isFavorite: bool = False
    status: Literal["preset", "saved", "archived"] = "saved"
    sourceLabel: str = Field(min_length=1, max_length=120)
    algorithmVersion: str | None = None
    notes: str = Field(default="", max_length=5000)
    profile: PerturbationProfileSchema
    frames: list[TelemetryFrameSchema] = Field(min_length=1)
    events: list[SyntheticEventSchema] = Field(default_factory=list)
    decisions: list[DecisionHistoryEntrySchema] = Field(default_factory=list)
    overwrite: bool = False


class ExperimentPatchSchema(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=5000)
    isFavorite: bool | None = None
    status: Literal["preset", "saved", "archived"] | None = None
    sourceLabel: str | None = Field(default=None, min_length=1, max_length=120)
    algorithmVersion: str | None = None
    profile: PerturbationProfileSchema | None = None
    frames: list[TelemetryFrameSchema] | None = None
    events: list[SyntheticEventSchema] | None = None


class ExperimentSummarySchema(BaseModel):
    id: str
    projectId: str
    name: str
    createdAt: str
    updatedAt: str
    isPreset: bool
    isFavorite: bool
    status: str
    sourceLabel: str
    algorithmVersion: str = "optialign-rules-v0.4.0"
    isLegacyAlgorithm: bool = False
    notes: str
    profile: PerturbationProfileSchema
    frameCount: int
    peakAngularErrorUrad: float


class ExperimentFullSchema(ExperimentSummarySchema):
    frames: list[TelemetryFrameSchema]
    events: list[SyntheticEventSchema]
    decisions: list[DecisionHistoryEntrySchema] = Field(default_factory=list)


class BenchmarkFailureCaseIn(BaseModel):
    caseId: str
    experimentId: str
    scenario: str
    timestampSec: float
    expectedInterpretation: str
    methodADecision: str
    methodBDecision: str
    methodBEvidence: str
    disagreementReason: str
    frame: dict[str, Any]


class BenchmarkCreateSchema(BaseModel):
    id: str = Field(min_length=2, max_length=64)
    executedAtIso: str
    mode: str
    seed: int
    batchSize: int = Field(ge=1, le=200)
    ruleVersion: str
    datasetDescription: str
    totalExperiments: int = Field(ge=0)
    config: dict[str, Any]
    summary: dict[str, Any]
    scenarioBreakdown: list[dict[str, Any]]
    failureCases: list[BenchmarkFailureCaseIn] = Field(default_factory=list)


class BenchmarkOutSchema(BenchmarkCreateSchema):
    pass


class BenchmarkPdfCaseIn(BaseModel):
    caseId: str
    experimentId: str
    seed: int = 2026
    scenario: str = ""
    scenarioLabel: str = ""
    timestampSec: float = 0.0
    expectedInterpretation: str = ""
    methodADecision: str = ""
    methodBDecision: str = ""
    methodBEvidence: str = ""
    disagreementReason: str = ""


class BenchmarkPdfRequestSchema(BaseModel):
    runId: str = Field(min_length=2, max_length=80)
    executedAtIso: str
    mode: str = "multi-seed"
    ruleVersion: str = "optialign-rules-v0.4.0"
    datasetDescription: str = "Synthetic FSO educational benchmark"
    evaluationUnit: str = "Valid unobstructed synthetic frames"
    seedsExecuted: list[int] = Field(default_factory=list)
    seedCount: int = Field(default=1, ge=1)
    sampleSize: int = Field(default=0, ge=0)
    availableStreamsCount: int = Field(default=0, ge=0)
    validObservationsCount: int = Field(default=0, ge=0)
    unavailableObservationsCount: int = Field(default=0, ge=0)
    obstructedObservationsCount: int = Field(default=0, ge=0)
    excludedObservationsCount: int = Field(default=0, ge=0)
    insufficientEvidenceCount: int = Field(default=0, ge=0)
    conflictingObservationCount: int = Field(default=0, ge=0)
    unresolvedTotalCount: int = Field(default=0, ge=0)
    methodDisagreementCount: int = Field(default=0, ge=0)
    observationAvailabilityRate: dict[str, Any] = Field(default_factory=dict)
    deduplication: dict[str, Any] = Field(default_factory=dict)
    allExecutedView: dict[str, Any] = Field(default_factory=dict)
    uniqueOnlyView: dict[str, Any] = Field(default_factory=dict)
    scenarioBreakdown: list[dict[str, Any]] = Field(default_factory=list)
    seedBreakdown: list[dict[str, Any]] = Field(default_factory=list)
    labelIndependenceAudit: dict[str, Any] = Field(default_factory=dict)
    evaluationLimitations: list[str] = Field(default_factory=list)
    failureCases: list[BenchmarkPdfCaseIn] = Field(default_factory=list)


class WorkspacePreferencesSchema(BaseModel):
    showGrid: bool = True
    showAnnotations: bool = True
    showVectorOverlay: bool = True
    reducedMotion: bool = False
    navExpanded: bool = False
    bottomPanelHeight: int = Field(default=256, ge=140, le=560)
    bottomPanelCollapsed: bool = False


class BackupBundleSchema(BaseModel):
    schemaVersion: str = "optialign.backup.v1"
    exportedAtIso: str
    dataSource: Literal["synthetic_only"] = "synthetic_only"
    experiments: list[ExperimentCreateSchema] = Field(default_factory=list)
    benchmarks: list[BenchmarkCreateSchema] = Field(default_factory=list)
    preferences: WorkspacePreferencesSchema | None = None


class BackupRestoreRequestSchema(BaseModel):
    bundle: BackupBundleSchema
    conflictMode: Literal["skip", "overwrite"] = "skip"
    confirm: bool = False


ReportType = Literal["single", "comparative", "failure"]


class TraceabilityItemSchema(BaseModel):
    metricLabel: str
    valueDisplay: str
    sourceExperimentId: str
    datasetSource: str
    ruleVersion: str
    benchmarkSeed: int | None = None
    calculationMethod: str
    numerator: int | None = None
    denominator: int | None = None
    executionTimestamp: str


class ReportGenerateRequestSchema(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    reportType: ReportType = "single"
    experimentIds: list[str] = Field(default_factory=list)
    benchmarkRunId: str | None = None
    selectedSections: list[str] = Field(
        default_factory=lambda: [
            "executive-summary",
            "configuration",
            "observations",
            "decisions",
            "comparison",
            "failures",
            "traceability",
            "limitations",
        ]
    )
    reviewerNotes: str = Field(default="", max_length=4000)
    save: bool = False


class ReportPatchSchema(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ReportSnapshotSchema(BaseModel):
    id: str
    title: str
    reportType: ReportType
    createdAt: str
    updatedAt: str
    appVersion: str
    ruleVersion: str
    experimentRuleVersions: dict[str, str] = Field(default_factory=dict)
    experimentRuleSummary: str = ""
    benchmarkRuleVersion: str | None = None
    syntheticLabel: str = "SYNTHETIC SIMULATION — NOT FIELD VALIDATED"
    reviewerNotes: str
    selectedSections: list[str]
    sourceExperimentIds: list[str]
    benchmarkRunId: str | None = None
    executiveSummary: str
    experimentSnapshots: list[dict[str, Any]]
    decisionSummary: list[dict[str, Any]]
    comparisonSummary: dict[str, Any] | None = None
    failureCases: list[dict[str, Any]]
    traceability: list[TraceabilityItemSchema]
    limitations: list[str]


class RateSummarySchema(BaseModel):
    numerator: int
    denominator: int
    percent: float | None = None
    display: str


class ResearchAnalyticsSchema(BaseModel):
    generatedAtIso: str
    experimentCount: int
    presetCount: int
    savedCount: int
    benchmarkCount: int
    sampleSize: int = 0
    availableStreams: int = 0
    validObservations: int = 0
    unavailableObservations: int = 0
    obstructedObservations: int = 0
    excludedObservations: int = 0
    incorrectRecommendations: int = 0
    correctUncertaintyResponses: int = 0
    evaluationUnit: str = "Valid unobstructed sampled synthetic frames (10% stride)"
    ruleVersion: str = "optialign-rules-v0.4.0"
    datasetSource: str = "SYNTHETIC_ONLY"
    scenarioDistribution: list[dict[str, Any]]
    unresolvedCases: RateSummarySchema
    falseRecommendationRate: RateSummarySchema
    missedSimulatedShiftRate: RateSummarySchema
    comparisonSummaries: list[dict[str, Any]]
    experimentTrends: list[dict[str, Any]]


UserRoleType = Literal["operator", "reviewer"]


class UserOutSchema(BaseModel):
    id: str
    username: str
    displayName: str
    role: UserRoleType
    isActive: bool
    createdAt: str
    lastLoginAt: str | None = None


class AuthStatusSchema(BaseModel):
    initialized: bool
    operatorCount: int
    reviewerCount: int
    sessionTtlHours: int
    publicSetupEnabled: bool = True
    hostedMode: bool = False


class FirstRunSetupSchema(BaseModel):
    username: str = Field(min_length=3, max_length=48)
    displayName: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8, max_length=128)


class CreateUserRequestSchema(BaseModel):
    username: str = Field(min_length=3, max_length=48)
    displayName: str = Field(min_length=2, max_length=80)
    role: UserRoleType
    password: str = Field(min_length=8, max_length=128)


class LoginRequestSchema(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class SessionAuthResponseSchema(BaseModel):
    user: UserOutSchema
    accessToken: str
    expiresAtIso: str
    tokenType: Literal["bearer"] = "bearer"


class AuditLogEntrySchema(BaseModel):
    id: int
    timestampIso: str
    actorUsername: str
    actorRole: str
    action: str
    targetType: str
    targetId: str | None = None
    result: str
    detail: str


class SystemErrorEntrySchema(BaseModel):
    id: int
    timestampIso: str
    source: str
    severity: str
    message: str


class SystemHealthDetailsSchema(BaseModel):
    backendAvailable: bool
    dbOk: bool
    dbIntegrityOk: bool
    appVersion: str
    dataSource: str
    dbPath: str
    dbSizeBytes: int
    experimentCount: int
    reportCount: int
    benchmarkCount: int
    userCount: int
    lastSuccessfulBackupIso: str | None = None
    lastBackupType: str | None = None
    lastBackupVerified: bool
    offlineReadyArchitecture: bool
    dbEngine: str = "sqlite"
    recentErrors: list[SystemErrorEntrySchema]

