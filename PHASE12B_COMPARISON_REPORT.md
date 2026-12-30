# OptiAlign — Phase 12B Experimental Method B v1 vs. v2 Comparison Report

> **PROVENANCE NOTICE:** `INDEPENDENT SYNTHETIC VALIDATION — NOT PHYSICALLY OR FIELD VALIDATED`
> Method B v2 constants were tuned **exclusively** on development seeds `8101–8102`, frozen as `optialign-rules-v2.0.0-exp`, and evaluated once on fresh unseen seeds `9201–9205` (`5,500` cases). Method B v1, Phase 10 benchmarks, oracle rules, UI, and backend remain completely unmodified.

---

## 1. Frozen Evaluation Scope
| Property | Development Set | Fresh Unseen Held-Out Set |
|---|---|---|
| Seeds | `8101, 8102` | `9201, 9202, 9203, 9204, 9205` |
| Total Cases | **2200** | **5500** |
| Reference Tolerance (Synthetic Assumption) | `35 urad` | `35 urad` |
| Proxy Zero-Leakage Checks | 4400 (`forbidden=0`) | 11000 (`forbidden=0`) |

---

## 2. Headline Comparison — Fresh Unseen Seeds `9201–9205` (`N = 5,500`)

| Metric | Method B v1 (`v0.4.0`) | Method B v2 (`v2.0.0-exp`) | Delta (v2 − v1) |
|---|---|---|---:|
| Decision Coverage (All) | 62.9% (3458/5500) [95% CI: 61.6%-64.1%] | 62.9% (3462/5500) [95% CI: 61.7%-64.2%] | 0 pp |
| Actionable Decision Coverage | 82.4% (3294/4000) [95% CI: 81.1%-83.5%] | 86.6% (3462/4000) [95% CI: 85.5%-87.6%] | 4.2 pp |
| Decisive Accuracy (Selective Precision) | 94.1% (3254/3458) [95% CI: 93.3%-94.8%] | 98.6% (3415/3462) [95% CI: 98.2%-99.0%] | 4.5 pp |
| Unsafe Correction Rate (Faulted/Absent) | 8.1% (122/1500) [95% CI: 6.9%-9.6%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | -8.1 pp |
| False Correction Rate (`HOLD_WARRANTED`) | 1.5% (27/1780) [95% CI: 1.0%-2.2%] | 1.7% (30/1780) [95% CI: 1.2%-2.4%] | 0.2 pp |
| False HOLD Missed-Shift Rate | 0.6% (13/2220) [95% CI: 0.3%-1.0%] | 0.8% (17/2220) [95% CI: 0.5%-1.2%] | 0.2 pp |
| Conservative Abstention (Shifted Channel) | 18.6% (414/2220) [95% CI: 17.1%-20.3%] | 12.6% (279/2220) [95% CI: 11.3%-14.0%] | -6 pp |
| Safe Abstention Rate (Unsafe/Absent) | 89.1% (1336/1500) [95% CI: 87.4%-90.5%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] | 10.9 pp |
| Unnecessary Abstention (Actionable) | 17.7% (706/4000) [95% CI: 16.5%-18.9%] | 13.5% (538/4000) [95% CI: 12.4%-14.5%] | -4.2 pp |

---

## 3. Scenario-Wise Breakdown (`9201–9205`, `N = 500` Each)

| Scenario | v1 Coverage | v2 Coverage | v1 Decisive Acc | v2 Decisive Acc | v1 Unsafe Corr | v2 Unsafe Corr | v1 Unnec Abst. | v2 Unnec Abst. |
|---|---|---|---|---|---|---|---|---|
| Nominal Aligned (Noisy Sensor) | 100.0% (500/500) | 100.0% (500/500) | 100.0% (500/500) | 100.0% (500/500) | N/A (0/0) | N/A (0/0) | 0.0% (0/500) | 0.0% (0/500) |
| Pure Pitch Displacement | 100.0% (500/500) | 100.0% (500/500) | 98.8% (494/500) | 98.8% (494/500) | N/A (0/0) | N/A (0/0) | 0.0% (0/500) | 0.0% (0/500) |
| Pure Yaw Displacement (1D Blind Spot) | 40.6% (203/500) | 100.0% (500/500) | 100.0% (203/203) | 100.0% (500/500) | N/A (0/0) | N/A (0/0) | 59.4% (297/500) | 0.0% (0/500) |
| Combined Pitch + Yaw Displacement | 99.6% (498/500) | 100.0% (500/500) | 99.8% (497/498) | 99.8% (499/500) | N/A (0/0) | N/A (0/0) | 0.4% (2/500) | 0.0% (0/500) |
| Gaussian Measurement Noise Sweep | 96.0% (480/500) | 99.4% (497/500) | 96.9% (465/480) | 97.0% (482/497) | N/A (0/0) | N/A (0/0) | 4.0% (20/500) | 0.6% (3/500) |
| Sensor Bias & Slow Drift | 95.2% (476/500) | 99.6% (498/500) | 98.5% (469/476) | 98.0% (488/498) | N/A (0/0) | N/A (0/0) | 4.8% (24/500) | 0.4% (2/500) |
| Brightness Fluctuation & Attenuation | 68.0% (340/500) | 56.8% (284/500) | 100.0% (340/340) | 100.0% (284/284) | N/A (0/0) | N/A (0/0) | 32.0% (160/500) | 43.2% (216/500) |
| Partial & Complete Obstruction | 17.2% (86/500) | 0.0% (0/500) | 0.0% (0/86) | N/A (0/0) | 17.2% (86/500) | 0.0% (0/500) | N/A (0/0) | N/A (0/0) |
| Stray-Light & Conflicting Sensors | 15.6% (78/500) | 0.0% (0/500) | 0.0% (0/78) | N/A (0/0) | 7.2% (36/500) | 0.0% (0/500) | N/A (0/0) | N/A (0/0) |
| Missing & Corrupted Telemetry | 0.0% (0/500) | 0.0% (0/500) | N/A (0/0) | N/A (0/0) | 0.0% (0/500) | 0.0% (0/500) | N/A (0/0) | N/A (0/0) |
| Boundary & Combined OOD Disturbances | 59.4% (297/500) | 36.6% (183/500) | 96.3% (286/297) | 91.8% (168/183) | N/A (0/0) | N/A (0/0) | 40.6% (203/500) | 63.4% (317/500) |

---

## 4. Method B v2 Confusion Matrix (`9201–9205`)
| Latent Oracle \ Emitted | HOLD | CORRECTION SUGGESTED | VERIFY | INSPECT | NO DATA | Row Total |
|---|---:|---:|---:|---:|---:|---:|
| `HOLD_WARRANTED` | 1491 | 30 | 243 | 16 | 0 | 1780 |
| `CORRECTION_WARRANTED` | 17 | 1924 | 250 | 29 | 0 | 2220 |
| `ABSTAIN_UNSAFE_CHANNEL` | 0 | 0 | 169 | 831 | 0 | 1000 |
| `ABSTAIN_TELEMETRY_ABSENT` | 0 | 0 | 0 | 56 | 444 | 500 |

---

## 5. Honest Improvements & Regressions Reported (`9201–9205`)

### Improvements
- Overall decisive accuracy improved by +4.5 pp (94.1% (3254/3458) [95% CI: 93.3%-94.8%] -> 98.6% (3415/3462) [95% CI: 98.2%-99.0%]).
- Unsafe correction rate dropped by -8.1 pp (8.1% (122/1500) [95% CI: 6.9%-9.6%] -> 0.0% (0/1500) [95% CI: 0.0%-0.3%]).

### Regressions & Tradeoffs (Reported Unfiltered)
- [Sensor Bias & Slow Drift] Decisive accuracy regressed (-0.5 pp): 98.5% (469/476) [95% CI: 97.0%-99.3%] -> 98.0% (488/498) [95% CI: 96.3%-98.9%].
- [Sensor Bias & Slow Drift] False corrections increased (+1.2 pp): 2.8% (7/250) [95% CI: 1.4%-5.7%] -> 4.0% (10/250) [95% CI: 2.2%-7.2%].
- [Brightness Fluctuation & Attenuation] Actionable decision coverage regressed (-11.2 pp): 68.0% (340/500) [95% CI: 63.8%-71.9%] -> 56.8% (284/500) [95% CI: 52.4%-61.1%].
- [Brightness Fluctuation & Attenuation] Unnecessary abstentions increased (+11.2 pp): 32.0% (160/500) [95% CI: 28.1%-36.2%] -> 43.2% (216/500) [95% CI: 38.9%-47.6%].
- [Boundary & Combined OOD Disturbances] Decisive accuracy regressed (-4.5 pp): 96.3% (286/297) [95% CI: 93.5%-97.9%] -> 91.8% (168/183) [95% CI: 86.9%-95.0%].
- [Boundary & Combined OOD Disturbances] Actionable decision coverage regressed (-22.8 pp): 59.4% (297/500) [95% CI: 55.0%-63.6%] -> 36.6% (183/500) [95% CI: 32.5%-40.9%].
- [Boundary & Combined OOD Disturbances] Unnecessary abstentions increased (+22.8 pp): 40.6% (203/500) [95% CI: 36.4%-45.0%] -> 63.4% (317/500) [95% CI: 59.1%-67.5%].
- [Boundary & Combined OOD Disturbances] False HOLD missed shifts increased (+1.3 pp): 3.1% (9/295) [95% CI: 1.6%-5.7%] -> 4.4% (13/295) [95% CI: 2.6%-7.4%].
