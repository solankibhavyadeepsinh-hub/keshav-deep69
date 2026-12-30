# OPTIALIGN — Phase 8.5 UI/UX Quality Audit

**Application Version**: `v0.8.0-phase8`  
**Audit Scope**: Independent design and usability inspection across Landing Page, First-Run Auth/Login, Simulation Workspace, Decision Inspector, Simulation Lab, Comparative Analysis (Before/After, What-If, Judge Mode, Benchmark Lab), Experiment Library, Reports & Analytics, Settings / System Health, and Presentation Mode.  
**Inspected Viewports**: `1920x1080`, `1440x900`, `1366x768`, `768x1024`, and `390x844`.

## 1. Issues Found During Inspection

1. **Tablet (`768x1024`) Workspace Sidebar Cramping & Table Overflow**:
   - The persistent desktop `NavRail` remained visible at `md` (`768px`), squeezing Experiment Library, Reports, and Comparison views into `~573px` and clipping right-hand table columns (`Peak |Δθ|`, `Actions`, `Comparison` timestamps).
   - Landing navigation link `"Interactive Demo"` wrapped onto two lines at `768px`, and the 3-column Research grid rendered an asymmetrical `2 + 1` row leaving a blank bottom-right quadrant.
2. **Residual Nested Card Boxes vs. Hairline Surfaces**:
   - `SettingsView` rendered 8 separate rounded sub-cards inside System Health; `ON`/`OFF` preference switches looked like static labels.
   - `SignatureDemoPanel`, `LandingView` mobile drawer, footer summary, and Research validation blocks used nested rounded card grids instead of continuous hairline dividers.
3. **Mobile (`390x844`) Overlap & Clipping**:
   - `ComparisonView` Split-Wipe overlapped `BEFORE · EXP-SCEN-01` and `AFTER · EXP-SCEN-03` floating badges at `390px`.
   - `PresentationDeckView` footer slide strip (`01`–`06`) clipped behind a horizontal scrollbar on mobile.
   - Embedded Showcase `OpticalBenchCanvas` container had excessive empty vertical padding on mobile.
4. **Diagram Annotations, Chart Axis Ticks & Unit Consistency**:
   - Hero Tab C (`Path Occluded`) placed `NOMINAL AXIS REFERENCE` close to/behind the mid-span occlusion bar.
   - `OpticalBenchCanvas` placed `Δθ 154.2 µrad` and `M-01 (+165 µrad)` inside/touching the orange beam cone envelope.
   - `BottomAnalysisPanel` and `ComparisonView` X-axes rendered irregular tick intervals (`8s, 8s, 14s` or dense overlapping strings).
   - `ReportsView` Scenario Distribution BarChart dropped 2 of 5 X-axis labels (`Reduced Brightness`, `Temporary Obstruction`) on constrained viewports, Y-axis trend showed `µ` instead of `µrad`, and `Reviewer Notes` defaulted to outdated `"Phase 6"` text.
   - `InspectorPanel` abbreviated history rows as `+197µ` rather than `+197 µrad`, and `SimulationLabView` lacked a `<main>` landmark.
5. **Control & Affordance Consistency**:
   - `Experiment Library` mixed bordered buttons (`Open`, `CSV`) with borderless text actions (`JSON`, `A`, `B`).
   - `TopBar` wrapped `"FSO-BENCH-01 — 1.2 km (1550 nm)"` onto two lines in narrower `<select>` widths and truncated mobile experiment IDs prematurely.

## 2. Improvements Made

- **Responsive Breakpoints & Mobile Layout Fixes**:
  - Updated `NavRail.tsx` and `TopBar.tsx` drawer breakpoint to `lg:` (`1024px+`), freeing full `768px` tablet width for workspace views and keeping TopBar Project `<select>` single-line (`whitespace-nowrap`).
  - Moved Split-Wipe `BEFORE` / `AFTER` badges into a dedicated responsive header bar above the overlay canvas in `ComparisonView.tsx` (eliminating mobile badge collision).
  - Made `PresentationDeckView.tsx` bottom footer compact on mobile (`SLIDE 01 / 06` summary beside `Previous` / `Next`) while keeping full `01`–`06` pills cleanly wrapped at `sm+`.
- **Precision Industrial Surfaces & Continuous Hairlines**:
  - Refactored `SettingsView.tsx` System Health into a seamless `1px`-hairline readout matrix (`gap-px`), upgraded `ON`/`OFF` controls into true track-and-thumb switches, and widened layout container (`max-w-6xl`).
  - Converted nested rounded cards in `SignatureDemoPanel.tsx`, `LandingView.tsx` (mobile menu, Research scope/evidence split, footer notes), and `Research` tablet columns into hairline-divided structural grids with improved contrast (`--text-secondary`/`--text-primary`) and `whitespace-nowrap` navbar items.
- **Technical Diagrams, Charts & Copy Precision**:
  - Repositioned Hero SVG `NOMINAL AXIS (0.0 µrad)` in `HeroOpticalDiagram.tsx` clear of the `0.6 km` occlusion bar.
  - Offset `M-01` and `Δθ` annotations outside the beam envelope in `OpticalBenchCanvas.tsx`.
  - Standardized `BottomAnalysisPanel.tsx` X-axis with explicit uniform 5s numeric ticks (`0s, 5s, 10s, 15s, 20s, 25s, 30s`), and added `minTickGap={36}` on `ComparisonView.tsx`.
  - Updated `ReportsView.tsx` Scenario Distribution BarChart (`interval={0}`, tilted `-15°` labels) so all 5 scenario labels render visibly, restored `unit=" µrad"`, and updated default Reviewer Notes copy cleanly.
  - Standardized `+197 µrad` history formatting in `InspectorPanel.tsx`, consistent `default` button borders for `JSON`/`A`/`B` in `LibraryView.tsx`, and `<main>` landmark in `SimulationLabView.tsx`.

## 3. Verified Visual Evidence (`docs/screenshots/`)

- [landing-full.png](docs/screenshots/landing-full.png) — Tall-viewport (`1440x3200`) overview of the Landing Page.
- [hero-section.png](docs/screenshots/hero-section.png) — Desktop (`1440x900`) Hero section & Optical Channel Schematic (`C · Path Occluded`).
- [simulation-workspace.png](docs/screenshots/simulation-workspace.png) — Desktop (`1440x900`) Simulation Workspace (`EXP-SCEN-03`, `T = 7.6 s`, uniform `0s`–`30s` timeline).
- [comparative-analysis.png](docs/screenshots/comparative-analysis.png) — Desktop (`1440x900`) Before & After Split-Wipe & delta trajectory.
- [reports-dashboard.png](docs/screenshots/reports-dashboard.png) — Desktop (`1440x900`) Reports & Research Analytics workspace.
- [presentation-mode.png](docs/screenshots/presentation-mode.png) — Desktop (`1440x900`) Presentation Mode Slide `03` (`One Observation. Multiple Explanations.`).
- [mobile-landing.png](docs/screenshots/mobile-landing.png) — Mobile (`390x844`) Landing Page with zero horizontal overflow.

## 4. Remaining Limitations

- First-run setup screen and connected SQLite `Operator` / `Reviewer` sessions work as tested via backend `pytest`, while live browser inspection in this pass operated in Offline Local Mode so the repository database remains uninitialized for true first-run user setup.
- All simulations, analytics, and reports remain strictly synthetic educational data without physical hardware connectivity or TLS/HTTPS transport.
