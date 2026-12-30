# OptiAlign — Phase 12C V1 vs. V2 vs. V2.1 Validation & Robustness Report

> **PROVENANCE NOTICE:** `INDEPENDENT SYNTHETIC VALIDATION — NOT PHYSICALLY OR FIELD VALIDATED`
> Method B V2.1 constants were tuned strictly on dev seeds `8101–8102`, frozen prior to fresh unseen evaluation (`9501–9505`, strictly excluding `8101–8102`, `9101–9105`, `9201–9205`, and `9301–9400`), and stress-tested under alternative link-budget, miscalibration, and nonlinear attenuation models (`9601–9603`).

---

## 1. Fresh Unseen Standard Benchmark (`9501–9505`, `N = 5,500`)

Proxy zero-leakage checks: **28500** (`forbiddenReadAttempts = 0`).

| Metric | V1 (`v0.4.0`) | V2 (`v2.0.0-exp`) | V2.1 (`v2.1.0-exp`) |
|---|---|---|---|
| Decision Coverage (All) | 62.5% (3435/5500) [95% CI: 61.2%-63.7%] | 62.5% (3436/5500) [95% CI: 61.2%-63.7%] | 65.0% (3577/5500) [95% CI: 63.8%-66.3%] |
| Actionable Coverage | 81.5% (3260/4000) [95% CI: 80.3%-82.7%] | 85.9% (3436/4000) [95% CI: 84.8%-86.9%] | 89.4% (3577/4000) [95% CI: 88.4%-90.3%] |
| Decisive Accuracy | 93.4% (3207/3435) [95% CI: 92.5%-94.1%] | 98.4% (3380/3436) [95% CI: 97.9%-98.7%] | 98.4% (3520/3577) [95% CI: 97.9%-98.8%] |
| Unsafe Correction Rate | 7.9% (119/1500) [95% CI: 6.7%-9.4%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] |
| False Correction Rate | 1.9% (34/1780) [95% CI: 1.4%-2.7%] | 2.0% (35/1780) [95% CI: 1.4%-2.7%] | 2.0% (35/1780) [95% CI: 1.4%-2.7%] |
| False HOLD Missed Shifts | 0.9% (19/2220) [95% CI: 0.5%-1.3%] | 0.9% (21/2220) [95% CI: 0.6%-1.4%] | 1.0% (22/2220) [95% CI: 0.7%-1.5%] |
| Safe Abstention Rate | 88.3% (1325/1500) [95% CI: 86.6%-89.9%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] |
| Unnecessary Abstention | 18.5% (740/4000) [95% CI: 17.3%-19.7%] | 14.1% (564/4000) [95% CI: 13.1%-15.2%] | 10.6% (423/4000) [95% CI: 9.7%-11.6%] |
| Non-Action Non-Null Trim Violations | 22.8% (470/2065) | 33.5% (691/2064) | 0.0% (0/1923) |
| Non-Action Nonzero Trim Violations | 2.9% (103/3576) | 10.0% (355/3549) | 0.0% (0/3467) |

### Scenario-Wise Summary (`9501–9505`, `N = 500` Each)
| Scenario | V1 Cov / Acc | V2 Cov / Acc | V2.1 Cov / Acc | V2.1 Unsafe Corr | V2.1 Unnec Abst. |
|---|---|---|---|---|---|
| Nominal Aligned (Noisy Sensor) | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | N/A (0/0) | 0.0% (0/500) |
| Pure Pitch Displacement | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | N/A (0/0) | 0.0% (0/500) |
| Pure Yaw Displacement (1D Blind Spot) | 41.8% (209/500) / 100.0% (209/209) | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | N/A (0/0) | 0.0% (0/500) |
| Combined Pitch + Yaw Displacement | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | 100.0% (500/500) / 100.0% (500/500) | N/A (0/0) | 0.0% (0/500) |
| Gaussian Measurement Noise Sweep | 95.6% (478/500) / 96.0% (459/478) | 99.6% (498/500) / 96.2% (479/498) | 99.8% (499/500) / 96.2% (480/499) | N/A (0/0) | 0.2% (1/500) |
| Sensor Bias & Slow Drift | 94.2% (471/500) / 96.2% (453/471) | 99.6% (498/500) / 96.4% (480/498) | 99.8% (499/500) / 96.4% (481/499) | N/A (0/0) | 0.2% (1/500) |
| Brightness Fluctuation & Attenuation | 67.4% (337/500) / 100.0% (337/337) | 56.2% (281/500) / 100.0% (281/281) | 58.0% (290/500) / 100.0% (290/290) | N/A (0/0) | 42.0% (210/500) |
| Partial & Complete Obstruction | 17.2% (86/500) / 0.0% (0/86) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) | N/A (0/0) |
| Stray-Light & Conflicting Sensors | 17.8% (89/500) / 0.0% (0/89) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) | N/A (0/0) |
| Missing & Corrupted Telemetry | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) / N/A (0/0) | 0.0% (0/500) | N/A (0/0) |
| Boundary & Combined OOD Disturbances | 53.0% (265/500) / 94.0% (249/265) | 31.8% (159/500) / 88.1% (140/159) | 57.8% (289/500) / 93.1% (269/289) | N/A (0/0) | 42.2% (211/500) |

---

## 2. Independent Alternative-Model Robustness Stress (`9601, 9602, 9603`, `N = 1800`)

| Metric | V1 | V2 | V2.1 |
|---|---|---|---|
| Decision Coverage | 72.5% (1305/1800) | 62.3% (1121/1800) | 65.6% (1180/1800) |
| Decisive Accuracy | 85.1% (1111/1305) | 97.3% (1091/1121) | 96.0% (1133/1180) |
| Unsafe Correction Rate | 17.1% (102/595) | 2.5% (15/595) | 3.7% (22/595) |
| Unnecessary Abstention | 7.8% (94/1205) | 9.5% (114/1205) | 6.0% (72/1205) |
| Non-Action Trim Violations | 39.4% (195/495) | 36.5% (248/679) | 0.0% (0/620) |

| Stress Regime (`N = 300` Each) | V1 Cov / Acc / Unsafe | V2 Cov / Acc / Unsafe | V2.1 Cov / Acc / Unsafe |
|---|---|---|---|
| Varied Link Budget (-22.5 dBm Baseline, 110 urad Scale) | 96.7% (290/300) / 100.0% (290/290) / N/A (0/0) | 85.3% (256/300) / 100.0% (256/256) / N/A (0/0) | 85.3% (256/300) / 100.0% (256/256) / N/A (0/0) |
| Varied Link Budget (-15.5 dBm Baseline, 170 urad Scale) | 97.3% (292/300) / 100.0% (292/292) / N/A (0/0) | 100.0% (300/300) / 100.0% (300/300) / N/A (0/0) | 100.0% (300/300) / 100.0% (300/300) / N/A (0/0) |
| Sensor Gain & Bias Miscalibration (+-15% Bright, +-2.5 dB Rx) | 91.0% (273/300) / 100.0% (273/273) / N/A (0/0) | 100.0% (300/300) / 100.0% (300/300) / N/A (0/0) | 100.0% (300/300) / 100.0% (300/300) / N/A (0/0) |
| Quadratic Fog Attenuation Model (Non-Linear Extinction) | 39.0% (117/300) / 29.1% (34/117) / 30.9% (81/262) | 22.3% (67/300) / 55.2% (37/67) / 5.7% (15/262) | 26.7% (80/300) / 47.5% (38/80) / 8.0% (21/262) |
| Piecewise Scintillation & Path Fading Model | 80.3% (241/300) / 92.1% (222/241) / 42.4% (14/33) | 66.0% (198/300) / 100.0% (198/198) / 0.0% (0/33) | 81.3% (244/300) / 98.0% (239/244) / 3.0% (1/33) |
| Stray-Light Interference on Varied Link Budgets | 30.7% (92/300) / 0.0% (0/92) / 2.3% (7/300) | 0.0% (0/300) / N/A (0/0) / 0.0% (0/300) | 0.0% (0/300) / N/A (0/0) / 0.0% (0/300) |

---

## 3. Honest Regressions Reported (Unfiltered)
### V2.1 vs V1 Regressions
- [Brightness Fluctuation & Attenuation] Actionable coverage vs V1 (-9.4 pp)
- [Brightness Fluctuation & Attenuation] Unnecessary abstentions vs V1 (+9.4 pp)
- [Boundary & Combined OOD Disturbances] Decisive accuracy vs V1 (-0.9 pp)
- [Boundary & Combined OOD Disturbances] False corrections vs V1 (+0.5 pp)
- [Boundary & Combined OOD Disturbances] False HOLD misses vs V1 (+1 pp)
- Overall coverage vs V1 (Robustness): -6.9 pp.
- [Varied Link Budget (-22.5 dBm Baseline, 110 urad Scale)] Actionable coverage vs V1 (Robustness) (-11.4 pp)
- [Varied Link Budget (-22.5 dBm Baseline, 110 urad Scale)] Unnecessary abstentions vs V1 (Robustness) (+11.4 pp)
- [Quadratic Fog Attenuation Model (Non-Linear Extinction)] Actionable coverage vs V1 (Robustness) (-12.3 pp)

### V2.1 vs V2 Regressions
- [Boundary & Combined OOD Disturbances] False HOLD misses vs V2 (+0.3 pp)
- Overall decisive accuracy vs V2 (Robustness): -1.3 pp.
- Unsafe correction rate vs V2 (Robustness): +1.2 pp.
- [Quadratic Fog Attenuation Model (Non-Linear Extinction)] Decisive accuracy vs V2 (Robustness) (-7.7 pp)
- [Quadratic Fog Attenuation Model (Non-Linear Extinction)] Unsafe corrections vs V2 (Robustness) (+2.3 pp)
- [Quadratic Fog Attenuation Model (Non-Linear Extinction)] Safe abstention vs V2 (Robustness) (-4.5 pp)
- [Piecewise Scintillation & Path Fading Model] Decisive accuracy vs V2 (Robustness) (-2 pp)
- [Piecewise Scintillation & Path Fading Model] Unsafe corrections vs V2 (Robustness) (+3 pp)
- [Piecewise Scintillation & Path Fading Model] Safe abstention vs V2 (Robustness) (-15.2 pp)
