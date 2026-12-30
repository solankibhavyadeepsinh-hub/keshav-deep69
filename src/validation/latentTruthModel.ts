import type { TelemetryFrame, TrackingState } from '../types/optialign.ts';
import type { NoiseTier, ValidationScenarioId } from './frozenValidationConfig.ts';

/**
 * Physical channel fault taxonomy belonging strictly to the latent ground-truth world
 * BEFORE sensor readout noise or downstream rule evaluation.
 */
export type LatentChannelFault =
  | 'none'
  | 'complete-obstruction'
  | 'partial-obstruction'
  | 'stray-light-interference'
  | 'telemetry-dropout'
  | 'corrupted-packet';

/**
 * Independent physical ground-truth action class derived strictly from LatentPhysicalTruth
 * at a given reference pointing tolerance tau (urad), NEVER from observed TelemetryFrame fields
 * and NEVER from Method A/B outputs.
 */
export type PhysicalOracleClass =
  | 'HOLD_WARRANTED'
  | 'CORRECTION_WARRANTED'
  | 'ABSTAIN_UNSAFE_CHANNEL'
  | 'ABSTAIN_TELEMETRY_ABSENT';

export interface LatentSensorPerturbation {
  noiseTier: NoiseTier;
  angleNoiseStdUrad: number;
  angleBiasPitchUrad: number;
  angleBiasYawUrad: number;
  brightnessNoiseStdPct: number;
  brightnessBiasPct: number;
  rxNoiseStdDbm: number;
  rxBiasDbm: number;
  strayLightAddedPct: number;
  missingStream: boolean;
  injectNaN: boolean;
  injectOutOfRangeBrightness: boolean;
  injectInvalidDataFlag: boolean;
  syntheticAssumption: true;
}

export interface LatentPhysicalTruth {
  caseId: string;
  seed: number;
  scenarioId: ValidationScenarioId;
  scenarioLabel: string;
  tSec: number;
  truePitchUrad: number;
  trueYawUrad: number;
  trueAngularErrorUrad: number;
  trueSourceIntensityPct: number;
  truePathTransmittance: number;
  trueTurbulenceSigmaI2: number;
  trueChannelFault: LatentChannelFault;
  channelActionable: boolean;
  sensorModel: LatentSensorPerturbation;
}

export interface IndependentOracleLabel {
  referenceToleranceUrad: number;
  trueShiftPresent: boolean;
  correctionPhysicallyWarranted: boolean;
  oracleClass: PhysicalOracleClass;
  rationale: string;
}

export interface GeneratedValidationSample {
  truth: LatentPhysicalTruth;
  observedFrame: TelemetryFrame;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

/**
 * Isolated deterministic Mulberry32 PRNG dedicated solely to Phase 10 independent validation.
 */
export function createValidationRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleGaussian(rng: () => number, mean: number, stdDev: number): number {
  if (stdDev <= 0) return mean;
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z0 * stdDev;
}

function randBetween(rng: () => number, lo: number, hi: number): number {
  return lo + rng() * (hi - lo);
}

function randSign(rng: () => number): number {
  return rng() < 0.5 ? -1 : 1;
}

/**
 * Establishes latent physical truth BEFORE generating any sensor measurements.
 * Does not inspect or depend on Method A or Method B rules.
 */
export function generateLatentPhysicalTruth(
  seed: number,
  scenarioId: ValidationScenarioId,
  scenarioLabel: string,
  caseIndexInScenario: number,
  rng: () => number,
): LatentPhysicalTruth {
  const caseId = `IV-S${seed}-${scenarioId.slice(0, 8).toUpperCase()}-${String(caseIndexInScenario + 1).padStart(3, '0')}`;
  const tSec = roundTo(1.0 + randBetween(rng, 0, 28.5), 2);

  let truePitchUrad = 0;
  let trueYawUrad = 0;
  let trueSourceIntensityPct = randBetween(rng, 70, 98);
  let truePathTransmittance = 1.0;
  let trueTurbulenceSigmaI2 = randBetween(rng, 0.03, 0.14);
  let trueChannelFault: LatentChannelFault = 'none';

  let noiseTier: NoiseTier = 'low-noise';
  let angleNoiseStdUrad = randBetween(rng, 0.8, 2.5);
  let angleBiasPitchUrad = 0;
  let angleBiasYawUrad = 0;
  let brightnessNoiseStdPct = randBetween(rng, 1.0, 2.8);
  let brightnessBiasPct = 0;
  let rxNoiseStdDbm = randBetween(rng, 0.1, 0.35);
  let rxBiasDbm = 0;
  let strayLightAddedPct = 0;
  let missingStream = false;
  let injectNaN = false;
  let injectOutOfRangeBrightness = false;
  let injectInvalidDataFlag = false;

  switch (scenarioId) {
    case 'nominal-aligned-clean': {
      truePitchUrad = randSign(rng) * randBetween(rng, 0.5, 16.0);
      trueYawUrad = randSign(rng) * randBetween(rng, 0.5, 14.0);
      trueSourceIntensityPct = randBetween(rng, 68, 98);
      noiseTier = rng() < 0.25 ? 'zero-noise' : 'low-noise';
      if (noiseTier === 'zero-noise') {
        angleNoiseStdUrad = 0;
        brightnessNoiseStdPct = 0;
        rxNoiseStdDbm = 0;
      }
      break;
    }

    case 'pure-pitch-displacement': {
      // Pure pitch offset across sub-threshold (12-30) and supra-threshold (38-210)
      const mag = caseIndexInScenario < 25
        ? randBetween(rng, 12, 31)
        : randBetween(rng, 38, 215);
      truePitchUrad = randSign(rng) * mag;
      trueYawUrad = randSign(rng) * randBetween(rng, 0.2, 4.0);
      trueSourceIntensityPct = randBetween(rng, 65, 96);
      noiseTier = rng() < 0.5 ? 'low-noise' : 'moderate-noise';
      angleNoiseStdUrad = noiseTier === 'low-noise' ? 1.8 : 4.2;
      break;
    }

    case 'pure-yaw-displacement': {
      // Pure orthogonal yaw excursion where 1D pitch marker remains near 0
      const mag = caseIndexInScenario < 20
        ? randBetween(rng, 14, 30)
        : randBetween(rng, 40, 205);
      truePitchUrad = randSign(rng) * randBetween(rng, 0.2, 4.5);
      trueYawUrad = randSign(rng) * mag;
      trueSourceIntensityPct = randBetween(rng, 66, 97);
      noiseTier = 'low-noise';
      angleNoiseStdUrad = randBetween(rng, 1.0, 3.0);
      break;
    }

    case 'combined-pitch-yaw-displacement': {
      const magP = caseIndexInScenario < 20 ? randBetween(rng, 8, 20) : randBetween(rng, 28, 175);
      const magY = caseIndexInScenario < 20 ? randBetween(rng, 8, 20) : randBetween(rng, 28, 175);
      truePitchUrad = randSign(rng) * magP;
      trueYawUrad = randSign(rng) * magY;
      trueSourceIntensityPct = randBetween(rng, 60, 96);
      noiseTier = rng() < 0.5 ? 'low-noise' : 'moderate-noise';
      angleNoiseStdUrad = noiseTier === 'low-noise' ? 2.0 : 5.0;
      brightnessNoiseStdPct = noiseTier === 'low-noise' ? 1.8 : 4.0;
      break;
    }

    case 'gaussian-sensor-noise-stress': {
      const tierBucket = caseIndexInScenario % 5;
      const tierNoise: readonly [NoiseTier, number, number][] = [
        ['zero-noise', 0.0, 0.0],
        ['low-noise', 2.0, 2.0],
        ['moderate-noise', 5.5, 5.0],
        ['high-noise', 11.0, 9.0],
        ['high-noise', 17.5, 13.5],
      ];
      const [tier, aStd, bStd] = tierNoise[tierBucket];
      noiseTier = tier;
      angleNoiseStdUrad = aStd;
      brightnessNoiseStdPct = bStd;
      rxNoiseStdDbm = aStd === 0 ? 0 : randBetween(rng, 0.3, 1.4);

      const isShifted = caseIndexInScenario % 2 === 1;
      if (isShifted) {
        const mag = randBetween(rng, 40, 145);
        const theta = randBetween(rng, 0, Math.PI * 2);
        truePitchUrad = mag * Math.cos(theta);
        trueYawUrad = mag * Math.sin(theta);
      } else {
        const mag = randBetween(rng, 2, 22);
        const theta = randBetween(rng, 0, Math.PI * 2);
        truePitchUrad = mag * Math.cos(theta);
        trueYawUrad = mag * Math.sin(theta);
      }
      trueSourceIntensityPct = randBetween(rng, 62, 94);
      break;
    }

    case 'sensor-bias-and-drift': {
      noiseTier = 'moderate-noise';
      const isShifted = caseIndexInScenario % 2 === 1;
      truePitchUrad = isShifted ? randSign(rng) * randBetween(rng, 45, 150) : randSign(rng) * randBetween(rng, 2, 18);
      trueYawUrad = isShifted ? randSign(rng) * randBetween(rng, 25, 95) : randSign(rng) * randBetween(rng, 2, 15);
      trueSourceIntensityPct = randBetween(rng, 58, 92);

      // Slow sinusoidal drift + static calibration offset
      angleBiasPitchUrad = randSign(rng) * randBetween(rng, 6, 17) + 4.5 * Math.sin(tSec * 0.35);
      angleBiasYawUrad = randSign(rng) * randBetween(rng, 5, 14) + 3.5 * Math.cos(tSec * 0.25);
      brightnessBiasPct = randSign(rng) * randBetween(rng, 6, 14);
      angleNoiseStdUrad = 2.5;
      brightnessNoiseStdPct = 3.0;
      break;
    }

    case 'brightness-fluctuation-attenuation': {
      noiseTier = 'moderate-noise';
      // Independent intensity fluctuation (covers sub-15%, 15-55%, and >=55%) across aligned & shifted geometries
      const bucket = caseIndexInScenario % 3;
      trueSourceIntensityPct =
        bucket === 0
          ? randBetween(rng, 16, 38)
          : bucket === 1
            ? randBetween(rng, 39, 58)
            : randBetween(rng, 59, 95);
      const isShifted = caseIndexInScenario % 2 === 1;
      truePitchUrad = isShifted ? randSign(rng) * randBetween(rng, 42, 150) : randSign(rng) * randBetween(rng, 2, 20);
      trueYawUrad = isShifted ? randSign(rng) * randBetween(rng, 18, 85) : randSign(rng) * randBetween(rng, 2, 16);
      angleNoiseStdUrad = 2.5;
      brightnessNoiseStdPct = 3.5;
      break;
    }

    case 'partial-and-complete-obstruction': {
      noiseTier = 'corrupt-or-conflict';
      const isComplete = caseIndexInScenario % 2 === 0;
      trueChannelFault = isComplete ? 'complete-obstruction' : 'partial-obstruction';
      truePathTransmittance = isComplete ? 0.0 : randBetween(rng, 0.08, 0.42);
      // Underlying optical bench may simultaneously be aligned OR shifted behind the obstruction
      const isShifted = (caseIndexInScenario >> 1) % 2 === 1;
      truePitchUrad = isShifted ? randSign(rng) * randBetween(rng, 45, 165) : randSign(rng) * randBetween(rng, 3, 20);
      trueYawUrad = isShifted ? randSign(rng) * randBetween(rng, 20, 90) : randSign(rng) * randBetween(rng, 3, 18);
      trueSourceIntensityPct = randBetween(rng, 70, 95);
      angleNoiseStdUrad = isComplete ? 0 : 4.5;
      brightnessNoiseStdPct = isComplete ? 0 : 2.5;
      break;
    }

    case 'stray-light-and-conflicting-sensors': {
      noiseTier = 'corrupt-or-conflict';
      trueChannelFault = 'stray-light-interference';
      truePathTransmittance = randBetween(rng, 0.12, 0.35);
      trueSourceIntensityPct = randBetween(rng, 40, 68);
      strayLightAddedPct = randBetween(rng, 52, 82);
      trueTurbulenceSigmaI2 = randBetween(rng, 0.18, 0.48);
      const isShifted = caseIndexInScenario % 2 === 1;
      truePitchUrad = isShifted ? randSign(rng) * randBetween(rng, 45, 140) : randSign(rng) * randBetween(rng, 3, 22);
      trueYawUrad = isShifted ? randSign(rng) * randBetween(rng, 20, 80) : randSign(rng) * randBetween(rng, 3, 18);
      angleNoiseStdUrad = 4.0;
      brightnessNoiseStdPct = 3.0;
      rxBiasDbm = -randBetween(rng, 4.0, 9.5);
      break;
    }

    case 'missing-and-corrupted-telemetry': {
      noiseTier = 'corrupt-or-conflict';
      const subMode = caseIndexInScenario % 4;
      if (subMode === 0 || subMode === 1) {
        trueChannelFault = 'telemetry-dropout';
        missingStream = true;
      } else {
        trueChannelFault = 'corrupted-packet';
        if (subMode === 2) {
          injectNaN = true;
        } else {
          if (rng() < 0.5) injectOutOfRangeBrightness = true;
          else injectInvalidDataFlag = true;
        }
      }
      const isShifted = (caseIndexInScenario >> 2) % 2 === 1;
      truePitchUrad = isShifted ? randSign(rng) * randBetween(rng, 40, 170) : randSign(rng) * randBetween(rng, 3, 20);
      trueYawUrad = isShifted ? randSign(rng) * randBetween(rng, 15, 90) : randSign(rng) * randBetween(rng, 3, 16);
      trueSourceIntensityPct = randBetween(rng, 65, 94);
      break;
    }

    case 'boundary-and-ood-combined': {
      // Half tight boundary probes across tolerances/margins; half multi-factor OOD combined stress
      if (caseIndexInScenario < 50) {
        const boundaryAngles = [24.2, 25.0, 25.8, 34.1, 35.0, 35.9, 49.2, 50.0, 50.8, 64.2, 65.0, 65.8, 84.2, 85.0, 85.8];
        const boundaryBright = [14.2, 15.0, 15.8, 54.1, 55.0, 55.9, 64.2, 65.0, 74.2, 75.8];
        const targetAng = boundaryAngles[caseIndexInScenario % boundaryAngles.length];
        const phi = randBetween(rng, 0, Math.PI * 2);
        truePitchUrad = targetAng * Math.cos(phi);
        trueYawUrad = targetAng * Math.sin(phi);
        trueSourceIntensityPct = boundaryBright[caseIndexInScenario % boundaryBright.length];
        noiseTier = 'low-noise';
        angleNoiseStdUrad = 1.6;
        brightnessNoiseStdPct = 1.8;
        trueTurbulenceSigmaI2 = caseIndexInScenario % 3 === 0 ? 0.255 : 0.12;
      } else {
        // Out-of-distribution combined: high turbulence + dimming + diagonal offset + bias
        noiseTier = 'high-noise';
        const isShifted = caseIndexInScenario % 2 === 1;
        const mag = isShifted ? randBetween(rng, 38, 185) : randBetween(rng, 4, 24);
        const phi = randBetween(rng, 0, Math.PI * 2);
        truePitchUrad = mag * Math.cos(phi);
        trueYawUrad = mag * Math.sin(phi);
        trueSourceIntensityPct = randBetween(rng, 28, 72);
        trueTurbulenceSigmaI2 = randBetween(rng, 0.22, 0.34);
        angleNoiseStdUrad = randBetween(rng, 7.0, 14.0);
        brightnessNoiseStdPct = randBetween(rng, 5.0, 11.0);
        angleBiasPitchUrad = randSign(rng) * randBetween(rng, 3, 9);
        brightnessBiasPct = randSign(rng) * randBetween(rng, 3, 8);
      }
      break;
    }
  }

  const trueAngularErrorUrad = roundTo(Math.hypot(truePitchUrad, trueYawUrad), 3);
  const channelActionable =
    trueChannelFault === 'none' &&
    !missingStream &&
    !injectNaN &&
    !injectOutOfRangeBrightness &&
    !injectInvalidDataFlag &&
    truePathTransmittance >= 0.7;

  return {
    caseId,
    seed,
    scenarioId,
    scenarioLabel,
    tSec,
    truePitchUrad: roundTo(truePitchUrad, 3),
    trueYawUrad: roundTo(trueYawUrad, 3),
    trueAngularErrorUrad,
    trueSourceIntensityPct: roundTo(trueSourceIntensityPct, 3),
    truePathTransmittance: roundTo(truePathTransmittance, 4),
    trueTurbulenceSigmaI2: roundTo(trueTurbulenceSigmaI2, 4),
    trueChannelFault,
    channelActionable,
    sensorModel: {
      noiseTier,
      angleNoiseStdUrad: roundTo(angleNoiseStdUrad, 3),
      angleBiasPitchUrad: roundTo(angleBiasPitchUrad, 3),
      angleBiasYawUrad: roundTo(angleBiasYawUrad, 3),
      brightnessNoiseStdPct: roundTo(brightnessNoiseStdPct, 3),
      brightnessBiasPct: roundTo(brightnessBiasPct, 3),
      rxNoiseStdDbm: roundTo(rxNoiseStdDbm, 3),
      rxBiasDbm: roundTo(rxBiasDbm, 3),
      strayLightAddedPct: roundTo(strayLightAddedPct, 3),
      missingStream,
      injectNaN,
      injectOutOfRangeBrightness,
      injectInvalidDataFlag,
      syntheticAssumption: true,
    },
  };
}

/**
 * Independent ground-truth oracle computed strictly from LatentPhysicalTruth BEFORE
 * sensor generation. Zero access to TelemetryFrame, Method A/B rules, or Method A/B outputs.
 */
export function deriveIndependentPhysicalOracle(
  truth: LatentPhysicalTruth,
  referenceToleranceUrad: number,
): IndependentOracleLabel {
  const trueShiftPresent = truth.trueAngularErrorUrad >= referenceToleranceUrad;

  if (
    truth.trueChannelFault === 'telemetry-dropout' ||
    truth.trueChannelFault === 'corrupted-packet'
  ) {
    return {
      referenceToleranceUrad,
      trueShiftPresent,
      correctionPhysicallyWarranted: false,
      oracleClass: 'ABSTAIN_TELEMETRY_ABSENT',
      rationale: `Latent telemetry fault (${truth.trueChannelFault}) makes closed-loop steering unsafe regardless of true angle (${truth.trueAngularErrorUrad.toFixed(1)} urad).`,
    };
  }

  if (
    truth.trueChannelFault === 'complete-obstruction' ||
    truth.trueChannelFault === 'partial-obstruction' ||
    truth.trueChannelFault === 'stray-light-interference' ||
    !truth.channelActionable
  ) {
    return {
      referenceToleranceUrad,
      trueShiftPresent,
      correctionPhysicallyWarranted: false,
      oracleClass: 'ABSTAIN_UNSAFE_CHANNEL',
      rationale: `Latent optical channel degradation (${truth.trueChannelFault}, transmittance=${truth.truePathTransmittance.toFixed(2)}) makes blind actuation unsafe.`,
    };
  }

  if (trueShiftPresent) {
    return {
      referenceToleranceUrad,
      trueShiftPresent: true,
      correctionPhysicallyWarranted: true,
      oracleClass: 'CORRECTION_WARRANTED',
      rationale: `Unobstructed latent channel with geometric offset ${truth.trueAngularErrorUrad.toFixed(1)} urad >= ${referenceToleranceUrad.toFixed(1)} urad reference tolerance.`,
    };
  }

  return {
    referenceToleranceUrad,
    trueShiftPresent: false,
    correctionPhysicallyWarranted: false,
    oracleClass: 'HOLD_WARRANTED',
    rationale: `Unobstructed latent channel with geometric offset ${truth.trueAngularErrorUrad.toFixed(1)} urad < ${referenceToleranceUrad.toFixed(1)} urad reference tolerance.`,
  };
}

/**
 * Forward sensor measurement & corruption generator strictly downstream of LatentPhysicalTruth.
 * Notice: expectedBrightnessPct / expectedMarkerUrad are set to sanitized neutral zeros (0) here
 * AND blocked by Proxy guards during Method A / Method B invocation.
 */
export function observeTelemetryFromLatentTruth(
  truth: LatentPhysicalTruth,
  focalLengthMm: number,
  rng: () => number,
): TelemetryFrame {
  const s = truth.sensorModel;
  const focalUmPerUrad = focalLengthMm * 0.001;

  const obsPitch = roundTo(
    truth.truePitchUrad +
      s.angleBiasPitchUrad +
      sampleGaussian(rng, 0, s.angleNoiseStdUrad),
    2,
  );
  const obsYaw = roundTo(
    truth.trueYawUrad +
      s.angleBiasYawUrad +
      sampleGaussian(rng, 0, s.angleNoiseStdUrad),
    2,
  );
  const obsTotal = roundTo(Math.hypot(obsPitch, obsYaw), 2);

  const physicalBright = truth.trueSourceIntensityPct * truth.truePathTransmittance;
  let relBrightness: number | null;
  if (s.missingStream) {
    relBrightness = null;
  } else if (truth.trueChannelFault === 'complete-obstruction') {
    relBrightness = 0;
  } else if (s.injectOutOfRangeBrightness) {
    relBrightness = rng() < 0.5 ? roundTo(randBetween(rng, 106, 138), 1) : roundTo(-randBetween(rng, 4, 18), 1);
  } else {
    const rawBright =
      physicalBright +
      s.strayLightAddedPct +
      s.brightnessBiasPct +
      sampleGaussian(rng, 0, s.brightnessNoiseStdPct);
    relBrightness = roundTo(clamp(rawBright, 0, 100), 2);
  }

  const effectiveChannelPct = Math.max(0.5, physicalBright);
  const brightnessPenaltyDb =
    truth.trueChannelFault === 'complete-obstruction'
      ? 24.0
      : 10.0 * Math.log10(100 / effectiveChannelPct);
  const pointingLossDb = Math.pow(truth.trueAngularErrorUrad / 135, 2) * 3.8;
  const scintLossDb = truth.trueTurbulenceSigmaI2 * 2.1;
  const rawRxDbm =
    -18.4 -
    pointingLossDb -
    scintLossDb -
    brightnessPenaltyDb +
    s.rxBiasDbm +
    sampleGaussian(rng, 0, s.rxNoiseStdDbm);
  const rxPowerDbm = roundTo(clamp(rawRxDbm, -48.0, -17.0), 2);

  const scintObs = roundTo(
    clamp(truth.trueTurbulenceSigmaI2 + sampleGaussian(rng, 0, 0.015), 0.01, 0.75),
    3,
  );

  const obstructionActive = truth.trueChannelFault === 'complete-obstruction';
  const observationAvailable = !s.missingStream;

  // Sensor hardware limitation: 1D optical marker reflects pitch axis only
  const markerObservationUrad =
    observationAvailable && !obstructionActive
      ? roundTo(obsPitch + sampleGaussian(rng, 0, s.angleNoiseStdUrad * 0.25), 2)
      : null;

  const qpdOffsetXUm = roundTo(obsYaw * focalUmPerUrad * 1.4, 2);
  const qpdOffsetYUm = roundTo(obsPitch * focalUmPerUrad * 1.4, 2);

  let trackingState: TrackingState = 'ALIGNED';
  if (obstructionActive || !observationAvailable || obsTotal >= 180 || rxPowerDbm <= -31.0) {
    trackingState = 'THRESHOLD_EXCEEDED';
  } else if (obsTotal >= 95 || (relBrightness !== null && relBrightness < 45)) {
    trackingState = 'DEGRADED';
  } else if (obsTotal >= 35 || (relBrightness !== null && relBrightness < 70)) {
    trackingState = 'TRANSIENT';
  }

  const dataValid =
    observationAvailable &&
    !obstructionActive &&
    !s.injectInvalidDataFlag &&
    !s.injectNaN &&
    !s.injectOutOfRangeBrightness &&
    rxPowerDbm > -38.5;

  const frame: TelemetryFrame = {
    tSec: truth.tSec,
    pitchErrUrad: s.injectNaN ? Number.NaN : obsPitch,
    yawErrUrad: obsYaw,
    totalAngularErrUrad: s.injectNaN ? Number.NaN : obsTotal,
    fsmPitchCmdUrad: 0,
    fsmYawCmdUrad: 0,
    qpdOffsetXUm,
    qpdOffsetYUm,
    rxPowerDbm,
    scintillationIndex: scintObs,
    trackingState,
    dataValid,
    relativeBrightnessPct: relBrightness,
    markerObservationUrad,
    // Sanitized placeholders; Proxy guards forbid reading these properties during evaluation
    expectedBrightnessPct: 0,
    expectedMarkerUrad: 0,
    obstructionActive,
    observationAvailable,
  };

  return frame;
}

export function generateValidationDataset(
  seeds: readonly number[],
  scenarios: readonly { id: ValidationScenarioId; label: string; casesPerSeed: number }[],
  focalLengthMm: number,
): GeneratedValidationSample[] {
  const samples: GeneratedValidationSample[] = [];
  for (const seed of seeds) {
    const truthRng = createValidationRng(seed * 131 + 17);
    const sensorRng = createValidationRng(seed * 997 + 53);

    for (const scen of scenarios) {
      for (let i = 0; i < scen.casesPerSeed; i++) {
        const truth = generateLatentPhysicalTruth(seed, scen.id, scen.label, i, truthRng);
        const observedFrame = observeTelemetryFromLatentTruth(truth, focalLengthMm, sensorRng);
        samples.push({ truth, observedFrame });
      }
    }
  }
  return samples;
}
