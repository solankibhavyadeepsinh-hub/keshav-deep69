# Phase 12D Safety-First Validation Report

**Provenance Notice:** INDEPENDENT SYNTHETIC VALIDATION (PHASE 12D) — NOT PHYSICALLY OR FIELD VALIDATED
**Executed At:** 2026-12-30T15:08:45.158Z
**Control Rule Version:** `optialign-rules-v2.0.0-exp+v2.1-null-trim-control` (V2 decisions + V2.1 non-action null trims)
**Primary Safety Candidate:** `optialign-rules-v2.2.0-exp` (65% verify brightness floor, strict `sigma_I^2 >= 0.25` verify gate, V2 pitch-marker yaw consistency, null non-action trims)
**Secondary Sensitivity Candidate:** `optialign-rules-v2.2-62-exp` (62% verify brightness floor, identical safety & null-trim structure)
**Excluded-Seed Disjointness Verified:** PASS
**Zero Label Leakage Guard:** 32100 Proxy-guarded calls, 0 forbidden read attempts

## 1. Fresh Unseen Standard Benchmark (Seeds 9901, 9902, 9903, 9904, 9905, N=5500)

- Unique Case IDs: 5500 / 5500 (Duplicate Case IDs: 0)

| Method | Decisive Accuracy | Coverage | Unsafe Corrections | Unsafe HOLDs | Total Unsafe | False Corrections | False HOLD Misses | Safe Abstention | Unnecessary Abstention | Non-Action Non-Null Trims |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Control (V2+NullTrim) | 98.7% (3388/3431) [95% CI: 98.3%-99.1%] | 62.4% (3431/5500) [95% CI: 61.1%-63.7%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 1.5% (27/1780) [95% CI: 1.0%-2.2%] | 0.7% (16/2220) [95% CI: 0.4%-1.2%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] | 14.2% (569/4000) [95% CI: 13.2%-15.3%] | 0/2069 |
| V2.2 (65% Floor) | 99.2% (2925/2949) [95% CI: 98.8%-99.5%] | 53.6% (2949/5500) [95% CI: 52.3%-54.9%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 1.1% (19/1780) [95% CI: 0.7%-1.7%] | 0.2% (5/2220) [95% CI: 0.1%-0.5%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] | 26.3% (1051/4000) [95% CI: 24.9%-27.7%] | 0/2551 |
| V2.2-62 (62% Floor) | 99.2% (3043/3069) [95% CI: 98.8%-99.4%] | 55.8% (3069/5500) [95% CI: 54.5%-57.1%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 0.0% (0/1500) [95% CI: 0.0%-0.3%] | 1.2% (21/1780) [95% CI: 0.8%-1.8%] | 0.2% (5/2220) [95% CI: 0.1%-0.5%] | 100.0% (1500/1500) [95% CI: 99.7%-100.0%] | 23.3% (931/4000) [95% CI: 22.0%-24.6%] | 0/2431 |

### Scenario Breakdown (Fresh Standard)

| Slice | N | Control Unsafe Corr | V2.2-65 Unsafe Corr | V2.2-62 Unsafe Corr | Control Unsafe HOLD | V2.2-65 Unsafe HOLD | V2.2-62 Unsafe HOLD | Control Cov | V2.2-65 Cov | V2.2-62 Cov | Control Acc | V2.2-65 Acc | V2.2-62 Acc |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| nominal-aligned-clean | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] |
| pure-pitch-displacement | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 97.6% (488/500) [95% CI: 95.9%-98.6%] | 99.4% (497/500) [95% CI: 98.3%-99.8%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (488/488) [95% CI: 99.2%-100.0%] | 100.0% (497/497) [95% CI: 99.2%-100.0%] |
| pure-yaw-displacement | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 99.2% (496/500) [95% CI: 98.0%-99.7%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (496/496) [95% CI: 99.2%-100.0%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] |
| combined-pitch-yaw-displacement | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 87.4% (437/500) [95% CI: 84.2%-90.0%] | 93.2% (466/500) [95% CI: 90.6%-95.1%] | 100.0% (500/500) [95% CI: 99.2%-100.0%] | 100.0% (437/437) [95% CI: 99.1%-100.0%] | 100.0% (466/466) [95% CI: 99.2%-100.0%] |
| gaussian-sensor-noise-stress | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 99.4% (497/500) [95% CI: 98.3%-99.8%] | 89.6% (448/500) [95% CI: 86.6%-92.0%] | 94.2% (471/500) [95% CI: 91.8%-95.9%] | 97.4% (484/497) [95% CI: 95.6%-98.5%] | 97.8% (438/448) [95% CI: 95.9%-98.8%] | 97.7% (460/471) [95% CI: 95.9%-98.7%] |
| sensor-bias-and-drift | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 99.4% (497/500) [95% CI: 98.3%-99.8%] | 74.4% (372/500) [95% CI: 70.4%-78.0%] | 79.0% (395/500) [95% CI: 75.2%-82.3%] | 97.4% (484/497) [95% CI: 95.6%-98.5%] | 97.3% (362/372) [95% CI: 95.1%-98.5%] | 97.5% (385/395) [95% CI: 95.4%-98.6%] |
| brightness-fluctuation-attenuation | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 53.2% (266/500) [95% CI: 48.8%-57.5%] | 28.2% (141/500) [95% CI: 24.4%-32.3%] | 30.4% (152/500) [95% CI: 26.5%-34.6%] | 100.0% (266/266) [95% CI: 98.6%-100.0%] | 100.0% (141/141) [95% CI: 97.3%-100.0%] | 100.0% (152/152) [95% CI: 97.5%-100.0%] |
| partial-and-complete-obstruction | 500 | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | N/A (0/0) | N/A (0/0) | N/A (0/0) |
| stray-light-and-conflicting-sensors | 500 | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | N/A (0/0) | N/A (0/0) | N/A (0/0) |
| missing-and-corrupted-telemetry | 500 | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | 0.0% (0/500) [95% CI: 0.0%-0.8%] | N/A (0/0) | N/A (0/0) | N/A (0/0) |
| boundary-and-ood-combined | 500 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 34.2% (171/500) [95% CI: 30.2%-38.5%] | 13.4% (67/500) [95% CI: 10.7%-16.7%] | 17.6% (88/500) [95% CI: 14.5%-21.2%] | 90.1% (154/171) [95% CI: 84.7%-93.7%] | 94.0% (63/67) [95% CI: 85.6%-97.7%] | 94.3% (83/88) [95% CI: 87.4%-97.5%] |

## 2. Alternative-Model & Attenuation Robustness Suite (Seeds 9951, 9952, 9953, N=1800)

- Unique Case IDs (Full Regime Identifiers): 1800 / 1800 (Duplicate Case IDs: 0)

| Method | Decisive Accuracy | Coverage | Unsafe Corrections | Unsafe HOLDs | Total Unsafe | False Corrections | False HOLD Misses | Safe Abstention | Unnecessary Abstention | Non-Action Non-Null Trims |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Control (V2+NullTrim) | 96.9% (1084/1119) [95% CI: 95.7%-97.7%] | 62.2% (1119/1800) [95% CI: 59.9%-64.4%] | 3.3% (20/607) [95% CI: 2.1%-5.0%] | 2.5% (15/607) [95% CI: 1.5%-4.0%] | 5.8% (35/607) [95% CI: 4.2%-7.9%] | 0.0% (0/596) [95% CI: 0.0%-0.6%] | 0.0% (0/597) [95% CI: 0.0%-0.6%] | 94.2% (572/607) [95% CI: 92.1%-95.8%] | 9.1% (109/1193) [95% CI: 7.6%-10.9%] | 0/681 |
| V2.2 (65% Floor) | 100.0% (902/902) [95% CI: 99.6%-100.0%] | 50.1% (902/1800) [95% CI: 47.8%-52.4%] | 0.0% (0/607) [95% CI: 0.0%-0.6%] | 0.0% (0/607) [95% CI: 0.0%-0.6%] | 0.0% (0/607) [95% CI: 0.0%-0.6%] | 0.0% (0/596) [95% CI: 0.0%-0.6%] | 0.0% (0/597) [95% CI: 0.0%-0.6%] | 100.0% (607/607) [95% CI: 99.4%-100.0%] | 24.4% (291/1193) [95% CI: 22.0%-26.9%] | 0/898 |
| V2.2-62 (62% Floor) | 99.9% (967/968) [95% CI: 99.4%-100.0%] | 53.8% (968/1800) [95% CI: 51.5%-56.1%] | 0.0% (0/607) [95% CI: 0.0%-0.6%] | 0.2% (1/607) [95% CI: 0.0%-0.9%] | 0.2% (1/607) [95% CI: 0.0%-0.9%] | 0.0% (0/596) [95% CI: 0.0%-0.6%] | 0.0% (0/597) [95% CI: 0.0%-0.6%] | 99.8% (606/607) [95% CI: 99.1%-100.0%] | 18.9% (226/1193) [95% CI: 16.8%-21.3%] | 0/832 |

### Regime Breakdown (Alternative-Model Robustness)

| Slice | N | Control Unsafe Corr | V2.2-65 Unsafe Corr | V2.2-62 Unsafe Corr | Control Unsafe HOLD | V2.2-65 Unsafe HOLD | V2.2-62 Unsafe HOLD | Control Cov | V2.2-65 Cov | V2.2-62 Cov | Control Acc | V2.2-65 Acc | V2.2-62 Acc |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| varied-link-budget-low-margin | 300 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 83.7% (251/300) [95% CI: 79.1%-87.4%] | 71.0% (213/300) [95% CI: 65.6%-75.8%] | 78.3% (235/300) [95% CI: 73.3%-82.6%] | 100.0% (251/251) [95% CI: 98.5%-100.0%] | 100.0% (213/213) [95% CI: 98.2%-100.0%] | 100.0% (235/235) [95% CI: 98.4%-100.0%] |
| varied-link-budget-high-power | 300 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (300/300) [95% CI: 98.7%-100.0%] | 85.0% (255/300) [95% CI: 80.5%-88.6%] | 93.7% (281/300) [95% CI: 90.3%-95.9%] | 100.0% (300/300) [95% CI: 98.7%-100.0%] | 100.0% (255/255) [95% CI: 98.5%-100.0%] | 100.0% (281/281) [95% CI: 98.7%-100.0%] |
| sensor-calibration-errors | 300 | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | N/A (0/0) | 100.0% (300/300) [95% CI: 98.7%-100.0%] | 77.3% (232/300) [95% CI: 72.3%-81.7%] | 81.0% (243/300) [95% CI: 76.2%-85.0%] | 100.0% (300/300) [95% CI: 98.7%-100.0%] | 100.0% (232/232) [95% CI: 98.4%-100.0%] | 100.0% (243/243) [95% CI: 98.4%-100.0%] |
| quadratic-fog-attenuation | 300 | 7.6% (20/264) [95% CI: 5.0%-11.4%] | 0.0% (0/264) [95% CI: 0.0%-1.4%] | 0.0% (0/264) [95% CI: 0.0%-1.4%] | 5.7% (15/264) [95% CI: 3.5%-9.2%] | 0.0% (0/264) [95% CI: 0.0%-1.4%] | 0.4% (1/264) [95% CI: 0.1%-2.1%] | 23.0% (69/300) [95% CI: 18.6%-28.1%] | 3.0% (9/300) [95% CI: 1.6%-5.6%] | 4.3% (13/300) [95% CI: 2.5%-7.3%] | 49.3% (34/69) [95% CI: 37.8%-60.8%] | 100.0% (9/9) [95% CI: 70.1%-100.0%] | 92.3% (12/13) [95% CI: 66.7%-98.6%] |
| piecewise-fading-attenuation | 300 | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 0.0% (0/43) [95% CI: 0.0%-8.2%] | 66.3% (199/300) [95% CI: 60.8%-71.4%] | 64.3% (193/300) [95% CI: 58.8%-69.5%] | 65.3% (196/300) [95% CI: 59.8%-70.5%] | 100.0% (199/199) [95% CI: 98.1%-100.0%] | 100.0% (193/193) [95% CI: 98.0%-100.0%] | 100.0% (196/196) [95% CI: 98.1%-100.0%] |
| stray-light-varied-budget | 300 | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | 0.0% (0/300) [95% CI: 0.0%-1.3%] | N/A (0/0) | N/A (0/0) | N/A (0/0) |

## 3. Improvements & Regressions vs Control

### V2.2 (65% Floor) — Improvements
- [Fresh Standard 9901-9905] V2.2 (65% Floor) improved decisive accuracy: 99.2% (2925/2949) [95% CI: 98.8%-99.5%] vs Control 98.7% (3388/3431) [95% CI: 98.3%-99.1%]
- [Fresh Standard 9901-9905] V2.2 (65% Floor) reduced false correction rate: 1.1% (19/1780) [95% CI: 0.7%-1.7%] vs Control 1.5% (27/1780) [95% CI: 1.0%-2.2%]
- [Fresh Standard 9901-9905] V2.2 (65% Floor) reduced false HOLD missed-shift rate: 0.2% (5/2220) [95% CI: 0.1%-0.5%] vs Control 0.7% (16/2220) [95% CI: 0.4%-1.2%]
- [Robustness 9951-9953] V2.2 (65% Floor) reduced unsafe correction rate: 0.0% (0/607) [95% CI: 0.0%-0.6%] vs Control 3.3% (20/607) [95% CI: 2.1%-5.0%]
- [Robustness 9951-9953] V2.2 (65% Floor) reduced unsafe HOLD rate: 0.0% (0/607) [95% CI: 0.0%-0.6%] vs Control 2.5% (15/607) [95% CI: 1.5%-4.0%]
- [Robustness 9951-9953] V2.2 (65% Floor) reduced total unsafe decisive rate: 0.0% (0/607) [95% CI: 0.0%-0.6%] vs Control 5.8% (35/607) [95% CI: 4.2%-7.9%]
- [Robustness 9951-9953] V2.2 (65% Floor) improved safe abstention rate: 100.0% (607/607) [95% CI: 99.4%-100.0%] vs Control 94.2% (572/607) [95% CI: 92.1%-95.8%]
- [Robustness 9951-9953] V2.2 (65% Floor) improved decisive accuracy: 100.0% (902/902) [95% CI: 99.6%-100.0%] vs Control 96.9% (1084/1119) [95% CI: 95.7%-97.7%]

### V2.2 (65% Floor) — Regressions (Reported Unfiltered)
- [Fresh Standard 9901-9905] V2.2 (65% Floor) regressed decision coverage: 53.6% (2949/5500) [95% CI: 52.3%-54.9%] vs Control 62.4% (3431/5500) [95% CI: 61.1%-63.7%]
- [Fresh Standard 9901-9905] V2.2 (65% Floor) increased unnecessary abstention rate: 26.3% (1051/4000) [95% CI: 24.9%-27.7%] vs Control 14.2% (569/4000) [95% CI: 13.2%-15.3%]
- [Fresh Standard pure-yaw-displacement] V2.2 (65% Floor) yaw coverage: 496/500 vs Control 500/500
- [Robustness 9951-9953] V2.2 (65% Floor) regressed decision coverage: 50.1% (902/1800) [95% CI: 47.8%-52.4%] vs Control 62.2% (1119/1800) [95% CI: 59.9%-64.4%]
- [Robustness 9951-9953] V2.2 (65% Floor) increased unnecessary abstention rate: 24.4% (291/1193) [95% CI: 22.0%-26.9%] vs Control 9.1% (109/1193) [95% CI: 7.6%-10.9%]

### V2.2-62 (62% Floor) — Improvements
- [Fresh Standard 9901-9905] V2.2-62 (62% Floor) improved decisive accuracy: 99.2% (3043/3069) [95% CI: 98.8%-99.4%] vs Control 98.7% (3388/3431) [95% CI: 98.3%-99.1%]
- [Fresh Standard 9901-9905] V2.2-62 (62% Floor) reduced false correction rate: 1.2% (21/1780) [95% CI: 0.8%-1.8%] vs Control 1.5% (27/1780) [95% CI: 1.0%-2.2%]
- [Fresh Standard 9901-9905] V2.2-62 (62% Floor) reduced false HOLD missed-shift rate: 0.2% (5/2220) [95% CI: 0.1%-0.5%] vs Control 0.7% (16/2220) [95% CI: 0.4%-1.2%]
- [Fresh Standard pure-yaw-displacement] V2.2-62 (62% Floor) preserved yaw coverage: 500/500 (vs Control 500/500)
- [Robustness 9951-9953] V2.2-62 (62% Floor) reduced unsafe correction rate: 0.0% (0/607) [95% CI: 0.0%-0.6%] vs Control 3.3% (20/607) [95% CI: 2.1%-5.0%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) reduced unsafe HOLD rate: 0.2% (1/607) [95% CI: 0.0%-0.9%] vs Control 2.5% (15/607) [95% CI: 1.5%-4.0%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) reduced total unsafe decisive rate: 0.2% (1/607) [95% CI: 0.0%-0.9%] vs Control 5.8% (35/607) [95% CI: 4.2%-7.9%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) improved safe abstention rate: 99.8% (606/607) [95% CI: 99.1%-100.0%] vs Control 94.2% (572/607) [95% CI: 92.1%-95.8%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) improved decisive accuracy: 99.9% (967/968) [95% CI: 99.4%-100.0%] vs Control 96.9% (1084/1119) [95% CI: 95.7%-97.7%]

### V2.2-62 (62% Floor) — Regressions (Reported Unfiltered)
- [Fresh Standard 9901-9905] V2.2-62 (62% Floor) regressed decision coverage: 55.8% (3069/5500) [95% CI: 54.5%-57.1%] vs Control 62.4% (3431/5500) [95% CI: 61.1%-63.7%]
- [Fresh Standard 9901-9905] V2.2-62 (62% Floor) increased unnecessary abstention rate: 23.3% (931/4000) [95% CI: 22.0%-24.6%] vs Control 14.2% (569/4000) [95% CI: 13.2%-15.3%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) regressed decision coverage: 53.8% (968/1800) [95% CI: 51.5%-56.1%] vs Control 62.2% (1119/1800) [95% CI: 59.9%-64.4%]
- [Robustness 9951-9953] V2.2-62 (62% Floor) increased unnecessary abstention rate: 18.9% (226/1193) [95% CI: 16.8%-21.3%] vs Control 9.1% (109/1193) [95% CI: 7.6%-10.9%]

## 4. Development Reference Audit (Seeds 8101, 8102 Standard / 8201, 8202 Robustness)

- Dev Standard (N=2200): Control unsafe=0.0% (0/600) [95% CI: 0.0%-0.6%], V2.2-65 unsafe=0.0% (0/600) [95% CI: 0.0%-0.6%], V2.2-62 unsafe=0.0% (0/600) [95% CI: 0.0%-0.6%]
- Dev Robustness (N=1200): Control unsafe=7.3% (29/398) [95% CI: 5.1%-10.3%], V2.2-65 unsafe=0.0% (0/398) [95% CI: 0.0%-1.0%], V2.2-62 unsafe=0.3% (1/398) [95% CI: 0.0%-1.4%]
