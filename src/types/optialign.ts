export type BackendStatus = 'connecting' | 'connected' | 'offline' | 'error';

export type NavSection =
  | 'workspace'
  | 'simulation-lab'
  | 'comparison'
  | 'judge-mode'
  | 'benchmark'
  | 'library'
  | 'reports'
  | 'settings';

export type DecisionState =
  | 'HOLD'
  | 'CORRECTION SUGGESTED'
  | 'INSPECT'
  | 'NO DATA'
  | 'VERIFY';

export type EvidenceState =
  | 'Sufficient evidence'
  | 'Limited evidence'
  | 'Conflicting observations'
  | 'Insufficient data';

export interface DecisionEvaluation {
  timestampSec: number;
  decisionState: DecisionState;
  evidenceState: EvidenceState;
  evidenceExplanation: string;
  recommendationTitle: string;
  reason: string;
  supportingObservations: string[];
  missingInformation: string[];
  dataValidity: 'VALID (SYNTHETIC)' | 'DEGRADED (LOW MARGIN)' | 'OBSTRUCTED' | 'UNAVAILABLE' | 'INVALID INPUT';
  pitchTrimUrad: number | null;
  yawTrimUrad: number | null;
  proposedResidualUrad: number | null;
  rulesTrace: ReasoningStep[];
  disclaimer: string;
}

export interface WhatIfSnapshot {
  sourceExperimentId: string;
  sourceExperimentName: string;
  algorithmVersion?: string;
  capturedAtIso: string;
  timestampSec: number;
  originalFrame: TelemetryFrame;
  modifiedFrame: TelemetryFrame;
  modifiedField:
    | 'none'
    | 'relativeBrightnessPct'
    | 'markerObservationUrad'
    | 'observationAvailable'
    | 'obstructionActive';
}

export type DataProvenance =
  | 'simulated-input'
  | 'proposed-performance'
  | 'measured-unavailable'
  | 'unavailable';

export type SimulationPlaybackState = 'running' | 'paused' | 'frozen' | 'replay';

export type TrackingState =
  | 'ALIGNED'
  | 'TRANSIENT'
  | 'DEGRADED'
  | 'THRESHOLD_EXCEEDED';

export type ScenarioType =
  | 'stable-observation'
  | 'reduced-brightness'
  | 'marker-displacement'
  | 'temporary-obstruction'
  | 'missing-observation';

export interface ScenarioDefinition {
  id: ScenarioType;
  label: string;
  shortDescription: string;
  defaults: PerturbationProfile;
}

export interface OpticalProject {
  id: string;
  code: string;
  name: string;
  linkSpanKm: number;
  wavelengthNm: number;
  apertureMm: number;
  qpdRadiusUm: number;
  focalLengthMm: number;
  description: string;
}

export type PerturbationType =
  | 'step-disturbance'
  | 'thermal-drift'
  | 'turbulence-burst'
  | 'nominal-hold';

export interface PerturbationProfile {
  scenario: ScenarioType;
  type: PerturbationType;
  peakTiltUrad: number;
  frequencyHz: number;
  turbulenceIndex: number;
  onsetSec: number;
  controlLoopEnabled: boolean;
  relativeBrightnessPct: number;
  markerPositionUrad: number;
  observationAvailable: boolean;
  simulatedObstruction: boolean;
  durationSec: number;
  algorithmVersion?: string;
}

export interface TelemetryFrame {
  tSec: number;
  pitchErrUrad: number;
  yawErrUrad: number;
  totalAngularErrUrad: number;
  fsmPitchCmdUrad: number;
  fsmYawCmdUrad: number;
  qpdOffsetXUm: number;
  qpdOffsetYUm: number;
  rxPowerDbm: number;
  scintillationIndex: number;
  trackingState: TrackingState;
  dataValid: boolean;
  relativeBrightnessPct: number | null;
  markerObservationUrad: number | null;
  expectedBrightnessPct: number;
  expectedMarkerUrad: number;
  obstructionActive: boolean;
  observationAvailable: boolean;
}

export interface SyntheticEvent {
  id: string;
  tSec: number;
  severity: 'info' | 'nominal' | 'warning' | 'error';
  category: 'DISTURBANCE' | 'ADVISORY' | 'THRESHOLD' | 'VALIDATION' | 'USER' | 'OBSTRUCTION';
  title: string;
  detail: string;
}

export interface ReasoningStep {
  label: string;
  observation: string;
  threshold: string;
  provenance: DataProvenance;
}

export interface AlignmentRecommendation {
  id: string;
  actionTitle: string;
  pitchTrimUrad: number | null;
  yawTrimUrad: number | null;
  proposedResidualUrad: number | null;
  proposedPowerGainDb: number | null;
  state: 'NOMINAL_ADVISORY' | 'CAUTION_ADVISORY' | 'UNAVAILABLE';
  summary: string;
  reasoningSteps: ReasoningStep[];
  phase2Requirement: string;
}

export interface ValidationCheck {
  id: string;
  label: string;
  status: 'valid' | 'warning' | 'unavailable';
  provenance: DataProvenance;
  detail: string;
}

export interface ExperimentRecord {
  id: string;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
  isPreset: boolean;
  isFavorite?: boolean;
  status?: 'preset' | 'saved' | 'archived';
  sourceLabel: string;
  algorithmVersion?: string;
  isLegacyAlgorithm?: boolean;
  notes: string;
  profile: PerturbationProfile;
  frames: TelemetryFrame[];
  events: SyntheticEvent[];
  decisions?: Array<{
    tSec: number;
    decisionState: DecisionState;
    evidenceState: EvidenceState;
    recommendationTitle: string;
    reason: string;
    brightnessPct: number | null;
    markerObsUrad: number | null;
    ruleVersion: string;
    pitchTrimUrad?: number | null;
    yawTrimUrad?: number | null;
    proposedResidualUrad?: number | null;
  }>;
}

export interface WorkspacePreferences {
  showGrid: boolean;
  showAnnotations: boolean;
  showVectorOverlay: boolean;
  reducedMotion: boolean;
  navExpanded: boolean;
  bottomPanelHeight: number;
  bottomPanelCollapsed: boolean;
}
