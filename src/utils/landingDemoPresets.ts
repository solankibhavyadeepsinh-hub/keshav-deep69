import type { TelemetryFrame } from '../types/optialign.ts';

export type SignatureDemoPresetId =
  | 'nominal-hold'
  | 'reduced-brightness'
  | 'marker-shift'
  | 'missing-info'
  | 'conflicting';

export interface SignatureDemoPreset {
  id: SignatureDemoPresetId;
  label: string;
  brightnessPct: number;
  markerUrad: number;
  available: boolean;
  obstruction: boolean;
  summary: string;
}

/**
 * Public synthetic educational presets selected to demonstrate all five genuine
 * Safety-First V2.2-65 decision states (HOLD, VERIFY, CORRECTION SUGGESTED,
 * NO DATA, INSPECT) without forcing predetermined outputs.
 */
export const SIGNATURE_DEMO_PRESETS: readonly SignatureDemoPreset[] = [
  {
    id: 'nominal-hold',
    label: 'Nominal Link (Hold)',
    brightnessPct: 82,
    markerUrad: 6,
    available: true,
    obstruction: false,
    summary: '82% brightness above the 65% floor with near-zero +6 µrad marker error.',
  },
  {
    id: 'reduced-brightness',
    label: 'Reduced Brightness (60%)',
    brightnessPct: 60,
    markerUrad: 6,
    available: true,
    obstruction: false,
    summary: '60% brightness falls below the V2.2-65 65% floor; requires VERIFY.',
  },
  {
    id: 'marker-shift',
    label: 'Clear Marker Shift',
    brightnessPct: 82,
    markerUrad: 148,
    available: true,
    obstruction: false,
    summary: '82% brightness with +148 µrad displaced marker corroborates axis drift.',
  },
  {
    id: 'missing-info',
    label: 'Missing Information',
    brightnessPct: 0,
    markerUrad: 0,
    available: false,
    obstruction: false,
    summary: 'Receiver telemetry marked unavailable; engine refuses actuation.',
  },
  {
    id: 'conflicting',
    label: 'Conflicting Observations',
    brightnessPct: 88,
    markerUrad: 8,
    available: true,
    obstruction: false,
    summary: 'High brightness conflicts with orthogonal yaw shift and -33.2 dBm power.',
  },
] as const;

export interface LandingDemoFrameInput {
  brightnessPct: number;
  markerUrad: number;
  available: boolean;
  obstruction: boolean;
  conflictingMode: boolean;
}

export function buildLandingDemoFrame(input: LandingDemoFrameInput): TelemetryFrame {
  const { brightnessPct, markerUrad, available, obstruction, conflictingMode } = input;
  const isConflicting = conflictingMode && available && !obstruction;
  const orthogonalYaw = isConflicting ? 112 : Math.round(-markerUrad * 0.25);
  const totalAngular = Math.round(Math.hypot(markerUrad, orthogonalYaw) * 10) / 10;
  const rxPower = !available || obstruction
    ? -55
    : isConflicting
      ? -33.2
      : Number((-18 - (100 - brightnessPct) * 0.14).toFixed(2));
  const scint = isConflicting ? 0.42 : 0.08;

  const trackingState: TelemetryFrame['trackingState'] = !available || obstruction
    ? 'DEGRADED'
    : totalAngular >= 100
      ? 'THRESHOLD_EXCEEDED'
      : brightnessPct < 55
        ? 'DEGRADED'
        : 'ALIGNED';

  return {
    tSec: 6.0,
    pitchErrUrad: available && !obstruction ? markerUrad : 0,
    yawErrUrad: available && !obstruction ? orthogonalYaw : 0,
    totalAngularErrUrad: available && !obstruction ? totalAngular : 0,
    fsmPitchCmdUrad: 0,
    fsmYawCmdUrad: 0,
    qpdOffsetXUm: available && !obstruction ? Number((markerUrad * 0.24).toFixed(1)) : 0,
    qpdOffsetYUm: 0,
    rxPowerDbm: rxPower,
    scintillationIndex: scint,
    trackingState,
    dataValid: available && !obstruction,
    relativeBrightnessPct: available ? (obstruction ? 0 : brightnessPct) : null,
    markerObservationUrad: available && !obstruction ? markerUrad : null,
    expectedBrightnessPct: 92,
    expectedMarkerUrad: 150,
    obstructionActive: obstruction,
    observationAvailable: available,
  };
}
