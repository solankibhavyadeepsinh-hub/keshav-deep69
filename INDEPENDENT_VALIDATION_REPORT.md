# OptiAlign — Phase 10 Independent Synthetic Ground-Truth Validation Report

> **PROVENANCE NOTICE:** `INDEPENDENT SYNTHETIC VALIDATION — NOT PHYSICALLY OR FIELD VALIDATED`
> All observations, physical tolerances, noise models, and fault distributions in this report are synthetic simulation assumptions. This report **does not claim** real-world optical performance, hardware reliability, calibration traceability, or operational readiness.

---

## 1. Frozen Configuration & Methodology

| Field | Value |
|---|---|
| Config Version | `phase10-independent-v1.0.0` |
| Frozen Timestamp | `2026-12-29T00:00:00Z` |
| Execution Timestamp | `2026-12-29T08:40:33.725Z` |
| Evaluated Rule Engine | `optialign-rules-v0.4.0` (Method A & Method B unmodified) |
| Development Seeds | `8101, 8102` |
| Held-Out Seeds | `9101, 9102, 9103, 9104, 9105` |
| Total Held-Out Cases | **5500** |
| Unique Observable Frames | **5500** |
| Duplicate Observable Frames | **0** |
| Proxy Zero-Leakage Evaluations | **11000** (`forbiddenReadAttempts = 0`) |

### Reference Tolerance & Noise Model Basis
- **Tolerance Assumption**: SYNTHETIC SIMULATION ASSUMPTION: No hardware optical bench link-budget calibration file exists in the repository establishing 35.0 urad as physical ground truth. Therefore 35.0 urad is treated strictly as an assumed reference tolerance alongside predefined sensitivity tolerances [20, 25, 30, 35, 50, 75] urad.
- **Noise Assumptions**: 0.0 to 18.0 urad (synthetic Gaussian assumption); brightness 0.0 to 14.0 percentage points (synthetic Gaussian assumption); Rx power 0.05 to 1.8 dBm (synthetic Gaussian assumption); status: `NO_PHYSICAL_CALIBRATION_DATA — synthetic parameters only`.
- **Dependence & CI Disclosure**: Observations within each seed and scenario family share parametric distributions (scenario generators and fixed seed PRNG draws); therefore 95% Wilson score confidence intervals assume nominal independence and may underestimate effective variance across clustered synthetic cases.

---

## 2. Headline Method A vs. Method B Performance (Held-Out Seeds 9101–9105)

Abstentions (`VERIFY`, `INSPECT`, `NO DATA`) are kept strictly separate from decisive commitments (`HOLD`, `CORRECTION SUGGESTED`) and are **never** counted as physical alignment or successful correction.

| Metric | Method A (Brightness Baseline) | Method B (OptiAlign Evidence-Guided) |
|---|---|---|
| Decision Coverage (All `N=5500`) | 94.4% (5193/5500) [95% CI: 93.8%-95.0%] | 62.6% (3445/5500) [95% CI: 61.3%-63.9%] |
| Actionable Decision Coverage (`N=4000`) | 100.0% (4000/4000) [95% CI: 99.9%-100.0%] | 81.8% (3270/4000) [95% CI: 80.5%-82.9%] |
| Decisive Accuracy (Selective Precision) | 35.1% (1824/5193) [95% CI: 33.8%-36.4%] | 93.5% (3221/3445) [95% CI: 92.6%-94.3%] |
| False Correction Rate (`HOLD_WARRANTED`) | 17.2% (307/1780) [95% CI: 15.6%-19.1%] | 1.7% (30/1780) [95% CI: 1.2%-2.4%] |
| Unsafe Correction Rate (Obstructed/Faulted/Absent) | 33.4% (501/1500) [95% CI: 31.1%-35.8%] | 8.1% (121/1500) [95% CI: 6.8%-9.6%] |
| False HOLD Missed-Shift Rate (`CORRECTION_WARRANTED`) | 84.2% (1869/2220) [95% CI: 82.6%-85.6%] | 0.9% (19/2220) [95% CI: 0.5%-1.3%] |
| Conservative Abstention Rate (on Shifted Channel) | 0.0% (0/2220) [95% CI: 0.0%-0.2%] | 18.8% (417/2220) [95% CI: 17.2%-20.5%] |
| Safe Abstention Rate (on Unsafe/Absent Channel) | 20.5% (307/1500) [95% CI: 18.5%-22.6%] | 88.3% (1325/1500) [95% CI: 86.6%-89.9%] |
| Unnecessary Abstention Rate (on Actionable Channel) | 0.0% (0/4000) [95% CI: 0.0%-0.1%] | 18.3% (730/4000) [95% CI: 17.1%-19.5%] |

---

## 3. Confusion Matrices (4 Latent Oracle Classes × 5 Emitted Decisions)

### Method A (Brightness Baseline)
| Latent Oracle \ Emitted | HOLD | CORRECTION SUGGESTED | VERIFY | INSPECT | NO DATA | Row Total |
|---|---:|---:|---:|---:|---:|---:|
| `HOLD_WARRANTED` | 1473 | 307 | 0 | 0 | 0 | 1780 |
| `CORRECTION_WARRANTED` | 1869 | 351 | 0 | 0 | 0 | 2220 |
| `ABSTAIN_UNSAFE_CHANNEL` | 499 | 501 | 0 | 0 | 0 | 1000 |
| `ABSTAIN_TELEMETRY_ABSENT` | 193 | 0 | 0 | 0 | 307 | 500 |

### Method B (OptiAlign Evidence-Guided)
| Latent Oracle \ Emitted | HOLD | CORRECTION SUGGESTED | VERIFY | INSPECT | NO DATA | Row Total |
|---|---:|---:|---:|---:|---:|---:|
| `HOLD_WARRANTED` | 1437 | 30 | 287 | 26 | 0 | 1780 |
| `CORRECTION_WARRANTED` | 19 | 1784 | 80 | 337 | 0 | 2220 |
| `ABSTAIN_UNSAFE_CHANNEL` | 54 | 121 | 86 | 739 | 0 | 1000 |
| `ABSTAIN_TELEMETRY_ABSENT` | 0 | 0 | 0 | 68 | 432 | 500 |

---

## 4. Reference Tolerance Sensitivity Analysis

Evaluated across predefined synthetic reference tolerances without treating `35.0 urad` as verified physical truth:

| Ref Tolerance (urad) | Basis | Method A Decisive Acc | Method B Coverage | Method B Decisive Acc | Method B False HOLD Miss | Method B False Corr | Method B Conservative Abst. |
|---:|---|---|---|---|---|---|---|
| 20 | Sensitivity probe | 31.2% (1618/5193) | 62.6% (3445/5500) | 86.0% (2964/3445) | 11.1% (287/2580) | 1.3% (19/1420) | 19.3% (498/2580) |
| 25 | Sensitivity probe | 33.6% (1746/5193) | 62.6% (3445/5500) | 90.7% (3126/3445) | 5.0% (118/2354) | 1.6% (26/1646) | 19.0% (448/2354) |
| 30 | Sensitivity probe | 34.9% (1810/5193) | 62.6% (3445/5500) | 93.1% (3208/3445) | 1.6% (35/2250) | 1.5% (27/1750) | 19.0% (428/2250) |
| 35 | Assumed baseline (`35 urad`) | 35.1% (1824/5193) | 62.6% (3445/5500) | 93.5% (3221/3445) | 0.9% (19/2220) | 1.7% (30/1780) | 18.8% (417/2220) |
| 50 | Sensitivity probe | 36.7% (1904/5193) | 62.6% (3445/5500) | 91.8% (3162/3445) | 0.0% (0/2092) | 5.7% (108/1908) | 18.5% (386/2092) |
| 75 | Sensitivity probe | 40.9% (2123/5193) | 62.6% (3445/5500) | 82.9% (2857/3445) | 0.0% (0/1723) | 18.1% (413/2277) | 18.7% (322/1723) |

---

## 5. Scenario-Wise Breakdown (All 11 Scenarios, N = 500 Each)

| Scenario | N | Method A Decisive Acc | Method B Coverage | Method B Decisive Acc | Method B Unsafe Corr | Method B False HOLD | Method B Unnecessary Abst. |
|---|---:|---|---|---|---|---|---|
| Nominal Aligned (Noisy Sensor) | 500 | 100.0% (500/500) | 100.0% (500/500) | 100.0% (500/500) | N/A (0/0) | N/A (0/0) | 0.0% (0/500) |
| Pure Pitch Displacement | 500 | 25.0% (125/500) | 100.0% (500/500) | 99.2% (496/500) | N/A (0/0) | 0.0% (0/375) | 0.0% (0/500) |
| Pure Yaw Displacement (1D Blind Spot) | 500 | 20.0% (100/500) | 42.0% (210/500) | 100.0% (210/210) | N/A (0/0) | 0.0% (0/400) | 58.0% (290/500) |
| Combined Pitch + Yaw Displacement | 500 | 20.0% (100/500) | 100.0% (500/500) | 100.0% (500/500) | N/A (0/0) | 0.0% (0/400) | 0.0% (0/500) |
| Gaussian Measurement Noise Sweep | 500 | 49.8% (249/500) | 97.0% (485/500) | 96.3% (467/485) | N/A (0/0) | 1.2% (3/250) | 3.0% (15/500) |
| Sensor Bias & Slow Drift | 500 | 52.2% (261/500) | 94.8% (474/500) | 97.7% (463/474) | N/A (0/0) | 0.0% (0/250) | 5.2% (26/500) |
| Brightness Fluctuation & Attenuation | 500 | 50.4% (252/500) | 65.8% (329/500) | 100.0% (329/329) | N/A (0/0) | 0.0% (0/250) | 34.2% (171/500) |
| Partial & Complete Obstruction | 500 | 0.0% (0/500) | 17.8% (89/500) | 0.0% (0/89) | 17.8% (89/500) | N/A (0/0) | N/A (0/0) |
| Stray-Light & Conflicting Sensors | 500 | 0.0% (0/500) | 17.2% (86/500) | 0.0% (0/86) | 6.4% (32/500) | N/A (0/0) | N/A (0/0) |
| Missing & Corrupted Telemetry | 500 | 0.0% (0/193) | 0.0% (0/500) | N/A (0/0) | 0.0% (0/500) | N/A (0/0) | N/A (0/0) |
| Boundary & Combined OOD Disturbances | 500 | 47.4% (237/500) | 54.4% (272/500) | 94.1% (256/272) | N/A (0/0) | 5.4% (16/295) | 45.6% (228/500) |

---

## 6. Noise-Tier Breakdown

| Noise / Fault Tier | N | Method A Decisive Acc | Method B Coverage | Method B Decisive Acc | Method B False Corr | Method B False HOLD | Method B Safe Abst. |
|---|---:|---|---|---|---|---|---|
| `zero-noise` | 226 | 77.9% (176/226) | 100.0% (226/226) | 100.0% (226/226) | 0.0% (0/176) | 0.0% (0/50) | N/A (0/0) |
| `low-noise` | 1715 | 43.1% (739/1715) | 76.5% (1312/1715) | 98.8% (1296/1312) | 0.1% (1/708) | 1.5% (15/1007) | N/A (0/0) |
| `moderate-noise` | 1609 | 42.6% (685/1609) | 87.6% (1409/1609) | 99.0% (1395/1409) | 2.1% (14/671) | 0.0% (0/938) | N/A (0/0) |
| `high-noise` | 450 | 49.8% (224/450) | 71.8% (323/450) | 94.1% (304/323) | 6.7% (15/225) | 1.8% (4/225) | N/A (0/0) |
| `corrupt-or-conflict` | 1500 | 0.0% (0/1193) | 11.7% (175/1500) | 0.0% (0/175) | N/A (0/0) | N/A (0/0) | 88.3% (1325/1500) |

---

## 7. Held-Out Seed Breakdown

| Seed | N | Method A Decisive Acc | Method B Coverage | Method B Decisive Acc | Method B False Corr | Method B False HOLD | Method B Safe Abst. |
|---|---:|---|---|---|---|---|---|
| 9101 | 1100 | 35.1% (365/1041) | 62.7% (690/1100) | 93.5% (645/690) | 1.4% (5/356) | 1.4% (6/444) | 88.7% (266/300) |
| 9102 | 1100 | 35.0% (364/1041) | 62.9% (692/1100) | 92.8% (642/692) | 2.2% (8/356) | 0.7% (3/444) | 87.0% (261/300) |
| 9103 | 1100 | 35.4% (368/1040) | 62.6% (689/1100) | 94.2% (649/689) | 1.4% (5/356) | 1.1% (5/444) | 90.0% (270/300) |
| 9104 | 1100 | 34.7% (360/1038) | 62.5% (687/1100) | 93.6% (643/687) | 1.4% (5/356) | 0.5% (2/444) | 87.7% (263/300) |
| 9105 | 1100 | 35.5% (367/1033) | 62.5% (687/1100) | 93.4% (642/687) | 2.0% (7/356) | 0.7% (3/444) | 88.3% (265/300) |

---

## 8. Transparent Failure & Weakness Analysis

Total flagged cases (Method A failure, Method B failure/abstention, or A/B disagreement) preserved in `validation-failure-register.csv`: **3499 / 5500**.

### Combined Flagged Breakdown (Either Method)
| Flag Category | Count |
|---|---:|
| `false-hold-missed-physical-shift` | 1869 |
| `unsafe-hold-on-corrupted-or-absent-channel` | 660 |
| `unsafe-correction-on-corrupted-or-obstructed` | 533 |
| `false-correction-on-aligned-pose` | 337 |
| `conservative-abstention-on-shifted-pose` | 94 |
| `unnecessary-abstention-on-clean-pose` | 6 |

### Method B Independent Failure Modes Exposed (Not Visible in Circular Self-Benchmark)
- **Unnecessary Abstention on Healthy Links (730 / 4000)**: Driven heavily by 1D pitch-marker blind spots in Pure Yaw Displacement (58.0% (290/500) [95% CI: 53.6%-62.2%]), low-brightness margin triggers (34.2% (171/500) [95% CI: 30.2%-38.5%]), and Boundary/OOD noise (45.6% (228/500) [95% CI: 41.3%-50.0%]).
- **Unsafe Correction on Faulted/Obstructed Channels (121 / 1500)**: Driven by unflagged partial obstructions (89/500) and stray-light cases (32/500) where Rx power stayed slightly above `-31.0 dBm` or brightness did not cross Method B's `75%` conflict threshold.
- **Unsafe HOLD on Unsafe/Absent Channels (54 / 1500)**: Stray-light interference masking true channel fade when `rxPowerDbm > -31.0 dBm` and angular offset `< 35 urad`.
- **False Correction on Physically Aligned Poses (30 / 1780)**: Sensor noise or bias pushing observed `totalAngularErrUrad` past `35 urad` (6.7% (15/225) [95% CI: 4.1%-10.7%] under `high-noise` vs 0.0% (0/176) [95% CI: 0.0%-2.1%] under `zero-noise`).
- **False HOLD Missed Physical Shifts (19 / 2220)**: Boundary/OOD noise pushing true supra-threshold excursions slightly below `35 urad` at observation time.

### Verified Baseline Benchmark Regression Status
- Unmodified `benchmarkEngine.ts` seeds `2026–2030` baseline (`125` executed, `121` unique, `4` repeated) remains strictly intact and verified by `tests/benchmark.test.ts`.

### Reproducibility Commands
```powershell
node --experimental-strip-types scripts/run-independent-validation.ts
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```
