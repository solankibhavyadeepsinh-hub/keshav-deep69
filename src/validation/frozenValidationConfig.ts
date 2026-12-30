/**
 * FROZEN VALIDATION CONFIGURATION (Phase 10 — Independent Synthetic Validation)
 *
 * Strictly frozen prior to held-out execution. Contains zero runtime dependencies on
 * Method A, Method B, benchmarkEngine.ts, or decisionEngine.ts.
 *
 * SCIENTIFIC HONESTY NOTICE:
 * All tolerances, noise standard deviations, bias ranges, and fault probabilities
 * defined here are SYNTHETIC SIMULATION ASSUMPTIONS rather than physically measured
 * optical bench calibrations.
 */

export type ValidationScenarioId =
  | 'nominal-aligned-clean'
  | 'pure-pitch-displacement'
  | 'pure-yaw-displacement'
  | 'combined-pitch-yaw-displacement'
  | 'gaussian-sensor-noise-stress'
  | 'sensor-bias-and-drift'
  | 'brightness-fluctuation-attenuation'
  | 'partial-and-complete-obstruction'
  | 'stray-light-and-conflicting-sensors'
  | 'missing-and-corrupted-telemetry'
  | 'boundary-and-ood-combined';

export type NoiseTier =
  | 'zero-noise'
  | 'low-noise'
  | 'moderate-noise'
  | 'high-noise'
  | 'corrupt-or-conflict';

export interface ScenarioAllocation {
  id: ValidationScenarioId;
  label: string;
  description: string;
  casesPerSeed: number;
  syntheticAssumptions: string;
}

export interface FrozenValidationConfig {
  configVersion: string;
  frozenAtIso: string;
  targetRuleVersion: string;
  provenanceLabel: string;
  devSeeds: readonly number[];
  heldOutSeeds: readonly number[];
  casesPerScenarioPerSeed: number;
  totalHeldOutCases: number;
  primaryReferenceToleranceUrad: number;
  referenceToleranceBasis: string;
  sensitivityTolerancesUrad: readonly number[];
  wilsonConfidenceLevel: number;
  noiseTiers: readonly NoiseTier[];
  scenarios: readonly ScenarioAllocation[];
  noiseAndFaultAssumptions: {
    angularNoiseStdRangeUrad: string;
    brightnessNoiseStdRangePct: string;
    rxPowerNoiseStdRangeDbm: string;
    sensorBiasAssumption: string;
    strayLightModelAssumption: string;
    partialObstructionAssumption: string;
    calibrationEvidenceStatus: string;
  };
  dependenceDisclosure: string;
}

export const SCENARIO_ALLOCATIONS: readonly ScenarioAllocation[] = [
  {
    id: 'nominal-aligned-clean',
    label: 'Nominal Aligned (Noisy Sensor)',
    description: 'Physically aligned optical axis (< 24 urad latent error) under low-to-moderate Gaussian readout noise.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic latent pointing in [0, 22] urad; Gaussian noise sigma 0.8-3.0 urad, brightness sigma 1.2-3.0%.',
  },
  {
    id: 'pure-pitch-displacement',
    label: 'Pure Pitch Displacement',
    description: 'Latent displacement isolated on pitch axis (|yaw| <= 4 urad) spanning small-to-large offsets.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic pitch step in [18, 220] urad (sign randomized); Gaussian noise sigma 1.5-4.0 urad.',
  },
  {
    id: 'pure-yaw-displacement',
    label: 'Pure Yaw Displacement (1D Blind Spot)',
    description: 'Latent displacement concentrated on yaw axis (|pitch| <= 5 urad) where 1D pitch marker observation stays near zero.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic yaw step in [20, 210] urad with minimal pitch; tests orthogonal misalignment observability.',
  },
  {
    id: 'combined-pitch-yaw-displacement',
    label: 'Combined Pitch + Yaw Displacement',
    description: 'Simultaneous 2D oblique angular excursion with additive readout noise and minor brightness variation.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic vector components spanning [15, 190] urad per axis; uncorrelated Gaussian readout noise.',
  },
  {
    id: 'gaussian-sensor-noise-stress',
    label: 'Gaussian Measurement Noise Sweep',
    description: 'Aligned and misaligned latent poses subjected to stratified Gaussian noise from 0 up to 18 urad and 14% brightness.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Stratified zero/low/moderate/high Gaussian jitter (not derived from empirical detector Allan variance).',
  },
  {
    id: 'sensor-bias-and-drift',
    label: 'Sensor Bias & Slow Drift',
    description: 'Additive zero-point calibration bias (+-18 urad angle, +-14% brightness) on an otherwise healthy link.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic uncalibrated static bias and sinusoidal drift components across angle and intensity channels.',
  },
  {
    id: 'brightness-fluctuation-attenuation',
    label: 'Brightness Fluctuation & Attenuation',
    description: 'Atmospheric attenuation dimming received brightness (10-95%) independently across both aligned and shifted poses.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic source intensity variation decoupled from angular pointing state.',
  },
  {
    id: 'partial-and-complete-obstruction',
    label: 'Partial & Complete Obstruction',
    description: 'Transient physical aperture blockage (0% transmittance with flag, or 8-42% unflagged partial occlusion).',
    casesPerSeed: 100,
    syntheticAssumptions: 'Complete occlusion sets obstructionActive=true; partial occlusion simulates unflagged transmittance drop.',
  },
  {
    id: 'stray-light-and-conflicting-sensors',
    label: 'Stray-Light & Conflicting Sensors',
    description: 'Ambient stray light inflates apparent brightness (> 75%) while coherent Rx power fades or turbulence spikes.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Synthetic background glare additive offset decoupling detector brightness from fiber-coupled Rx power.',
  },
  {
    id: 'missing-and-corrupted-telemetry',
    label: 'Missing & Corrupted Telemetry',
    description: 'Unavailable observation streams, null fields, NaN/Infinity numeric faults, out-of-range saturation, and invalid frame flags.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Injected synthetic packet loss and numeric fault taxonomy prior to method evaluation.',
  },
  {
    id: 'boundary-and-ood-combined',
    label: 'Boundary & Combined OOD Disturbances',
    description: 'Tight boundary probes near transition surfaces plus simultaneous out-of-distribution turbulence + tilt + dimming.',
    casesPerSeed: 100,
    syntheticAssumptions: 'Concentrated sampling near 15%/55% brightness, 25/35/65/85 urad, -31/-38.5 dBm, 0.25/0.35 scint, and multi-fault combinations.',
  },
] as const;

export const FROZEN_VALIDATION_CONFIG: FrozenValidationConfig = {
  configVersion: 'phase10-independent-v1.0.0',
  frozenAtIso: '2026-12-29T00:00:00Z',
  targetRuleVersion: 'optialign-rules-v0.4.0',
  provenanceLabel: 'INDEPENDENT SYNTHETIC VALIDATION — NOT PHYSICALLY OR FIELD VALIDATED',
  devSeeds: [8101, 8102],
  heldOutSeeds: [9101, 9102, 9103, 9104, 9105],
  casesPerScenarioPerSeed: 100,
  totalHeldOutCases: 5500,
  primaryReferenceToleranceUrad: 35.0,
  referenceToleranceBasis:
    'SYNTHETIC SIMULATION ASSUMPTION: No hardware optical bench link-budget calibration file exists in the repository establishing 35.0 urad as physical ground truth. Therefore 35.0 urad is treated strictly as an assumed reference tolerance alongside predefined sensitivity tolerances [20, 25, 30, 35, 50, 75] urad.',
  sensitivityTolerancesUrad: [20, 25, 30, 35, 50, 75],
  wilsonConfidenceLevel: 0.95,
  noiseTiers: ['zero-noise', 'low-noise', 'moderate-noise', 'high-noise', 'corrupt-or-conflict'],
  scenarios: SCENARIO_ALLOCATIONS,
  noiseAndFaultAssumptions: {
    angularNoiseStdRangeUrad: '0.0 to 18.0 urad (synthetic Gaussian assumption)',
    brightnessNoiseStdRangePct: '0.0 to 14.0 percentage points (synthetic Gaussian assumption)',
    rxPowerNoiseStdRangeDbm: '0.05 to 1.8 dBm (synthetic Gaussian assumption)',
    sensorBiasAssumption: 'Up to +-18.0 urad angular bias and +-14.0% brightness bias (uncalibrated synthetic offset)',
    strayLightModelAssumption: 'Additive uncoupled ambient detector irradiance [+45%, +80%] not reflected in single-mode Rx power',
    partialObstructionAssumption: 'Path transmittance [0.08, 0.42] without guaranteed discrete digital obstruction interlock flag',
    calibrationEvidenceStatus: 'NO_PHYSICAL_CALIBRATION_DATA — synthetic parameters only',
  },
  dependenceDisclosure:
    'Observations within each seed and scenario family share parametric distributions (scenario generators and fixed seed PRNG draws); therefore 95% Wilson score confidence intervals assume nominal independence and may underestimate effective variance across clustered synthetic cases.',
};
