"""Self-contained zero-dependency A4 PDF 1.4 generator for OptiAlign reports.
Produces clean multi-page A4 engineering documents with vector branding,
safe ASCII/Latin-1 typography, repeated table headers across page breaks,
bar chart visualization, and consistent Report/Run ID footers.
"""

import textwrap
from typing import Any
from ..schemas import BenchmarkPdfRequestSchema, ReportSnapshotSchema

PAGE_W = 595.28
PAGE_H = 841.89
MARGIN_L = 42.0
MARGIN_R = 42.0
MARGIN_TOP = 48.0
MARGIN_BOT = 46.0
CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R

_UNICODE_REPLACEMENTS = {
    "\u2014": " - ",  # em-dash
    "\u2013": "-",    # en-dash
    "\u2011": "-",    # non-breaking hyphen
    "\u2212": "-",    # minus sign
    "\u2022": "|",    # bullet
    "\u00b7": "|",    # middle dot
    "\u00b5": "u",    # micro sign
    "\u03bc": "u",    # Greek mu
    "\u0394": "d",    # Delta
    "\u03b8": "theta",
    "\u00b1": "+/-",
    "\u2265": ">=",
    "\u2264": "<=",
    "\u2260": "!=",
    "\u03c3": "sigma",
    "\u00b2": "^2",
    "\u00d8": "Dia.",
    "\u2018": "'",
    "\u2019": "'",
    "\u201c": '"',
    "\u201d": '"',
    "\u2026": "...",
    "\u00a0": " ",
}


def _clean_pdf_text(text: Any) -> str:
    s = "" if text is None else str(text)
    for src, dst in _UNICODE_REPLACEMENTS.items():
        s = s.replace(src, dst)
    # Strip any remaining unsupported codepoints cleanly rather than emitting '?'
    return s.encode("ascii", "ignore").decode("ascii")


def _pdf_escape(text: Any) -> str:
    safe = _clean_pdf_text(text)
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


class _A4PdfBuilder:
    def __init__(self, report_id: str, synthetic_label: str, doc_title: str) -> None:
        self.report_id = _clean_pdf_text(report_id)
        self.synthetic_label = _clean_pdf_text(synthetic_label)
        self.doc_title = _clean_pdf_text(doc_title)
        self.pages: list[list[str]] = []
        self.y = PAGE_H - MARGIN_TOP
        self._new_page()

    def _new_page(self) -> None:
        cmds: list[str] = []
        if len(self.pages) == 0:
            # Geometric OptiAlign mark
            cmds.append("0.08 0.10 0.12 rg 42 778 22 22 re f")
            cmds.append("0.38 0.78 0.84 RG 1.2 w 45 789 m 61 789 l S")
            cmds.append("0.63 0.68 0.72 RG 0.8 w 53 781 m 53 797 l S")
            cmds.append("0.90 0.92 0.94 RG 1.0 w 49.5 785.5 7 7 re S")
            cmds.append(
                f"BT /F2 12.5 Tf 0.08 0.10 0.12 rg 72 791 Td ({_pdf_escape(self.doc_title)}) Tj ET"
            )
            cmds.append(
                f"BT /F3 8.5 Tf 0.45 0.28 0.05 rg 72 779 Td ({_pdf_escape(self.synthetic_label)}) Tj ET"
            )
            cmds.append("0.20 0.24 0.28 RG 0.8 w 42 770 m 553.28 770 l S")
            self.y = 754.0
        else:
            cmds.append(
                f"BT /F3 8 Tf 0.35 0.40 0.45 rg 42 812 Td ({_pdf_escape(self.report_id)} | {_pdf_escape(self.synthetic_label)}) Tj ET"
            )
            cmds.append("0.75 0.78 0.82 RG 0.6 w 42 806 m 553.28 806 l S")
            self.y = 788.0

        self.pages.append(cmds)

    @property
    def cur(self) -> list[str]:
        return self.pages[-1]

    def ensure_space(self, needed_pt: float) -> bool:
        if self.y - needed_pt < MARGIN_BOT + 12:
            self._new_page()
            return True
        return False

    def add_section_heading(self, title: str) -> None:
        self.ensure_space(44)
        self.y -= 6
        self.cur.append(f"0.93 0.95 0.96 rg {MARGIN_L} {self.y - 4} {CONTENT_W} 16 re f")
        self.cur.append(f"0.38 0.78 0.84 rg {MARGIN_L} {self.y - 4} 3 16 re f")
        self.cur.append(
            f"BT /F2 9.5 Tf 0.08 0.10 0.12 rg {MARGIN_L + 8} {self.y + 1} Td ({_pdf_escape(title.upper())}) Tj ET"
        )
        self.y -= 18

    def add_paragraph(
        self, text: str, font: str = "F1", size: float = 9.0, indent: float = 0.0
    ) -> None:
        clean = _clean_pdf_text(text) or "-"
        max_chars = max(36, int((CONTENT_W - indent) / (size * 0.56)))
        lines = textwrap.wrap(
            clean, width=max_chars, break_long_words=True, break_on_hyphens=True
        ) or ["-"]
        for line in lines:
            self.ensure_space(14)
            self.cur.append(
                f"BT /{font} {size} Tf 0.15 0.18 0.22 rg {MARGIN_L + indent:.1f} {self.y:.1f} Td ({_pdf_escape(line)}) Tj ET"
            )
            self.y -= size + 3.5
        self.y -= 2

    def add_kv_grid(self, pairs: list[tuple[str, str]]) -> None:
        col_w = CONTENT_W / 2.0
        for idx in range(0, len(pairs), 2):
            self.ensure_space(16)
            for c_idx in range(2):
                if idx + c_idx >= len(pairs):
                    break
                k, v = pairs[idx + c_idx]
                x = MARGIN_L + c_idx * col_w
                k_clean = _clean_pdf_text(k)[:20]
                v_clean = _clean_pdf_text(v)
                v_short = v_clean[:30] + ("..." if len(v_clean) > 30 else "")
                self.cur.append(
                    f"BT /F2 8 Tf 0.35 0.40 0.45 rg {x:.1f} {self.y:.1f} Td ({_pdf_escape(k_clean)}:) Tj ET"
                )
                self.cur.append(
                    f"BT /F3 8 Tf 0.08 0.10 0.12 rg {x + 106:.1f} {self.y:.1f} Td ({_pdf_escape(v_short)}) Tj ET"
                )
            self.y -= 14
        self.y -= 4

    def _draw_table_header(self, headers: list[str], col_widths: list[float]) -> None:
        self.cur.append(f"0.12 0.16 0.20 rg {MARGIN_L} {self.y - 4} {CONTENT_W} 15 re f")
        x = MARGIN_L + 4
        for h, w in zip(headers, col_widths):
            max_c = max(4, int((w - 6) / 4.8))
            h_clean = _clean_pdf_text(h)[:max_c]
            self.cur.append(
                f"BT /F2 7.5 Tf 0.92 0.94 0.96 rg {x:.1f} {self.y + 1} Td ({_pdf_escape(h_clean)}) Tj ET"
            )
            x += w
        self.y -= 16

    def _wrap_row(self, row: list[Any], col_widths: list[float]) -> tuple[list[list[str]], float]:
        wrapped_cols: list[list[str]] = []
        for cell, w in zip(row, col_widths):
            clean_cell = _clean_pdf_text(cell) or "-"
            # Use conservative 5.15pt average char width for 7.5pt Helvetica so uppercase/codes never collide
            wrap_w = max(4, int((w - 8) / 5.15))
            lines = textwrap.wrap(
                clean_cell,
                width=wrap_w,
                break_long_words=True,
                break_on_hyphens=True,
            ) or ["-"]
            wrapped_cols.append(lines)
        line_count = max(len(wc) for wc in wrapped_cols)
        row_h = line_count * 10.2 + 5.0
        return wrapped_cols, row_h

    def add_table(self, headers: list[str], rows: list[list[Any]], col_widths: list[float]) -> None:
        if not rows:
            self.ensure_space(32)
            self._draw_table_header(headers, col_widths)
            self.add_paragraph("No records available.", font="F1", size=8.5, indent=4)
            return

        # Keep table header with at least its first data row so headers never orphan at page bottom
        first_wrapped, first_h = self._wrap_row(rows[0], col_widths)
        self.ensure_space(18.0 + first_h + 6.0)
        self._draw_table_header(headers, col_widths)

        for r_idx, row in enumerate(rows):
            wrapped_cols, row_h = (first_wrapped, first_h) if r_idx == 0 else self._wrap_row(row, col_widths)
            if self.y - row_h < MARGIN_BOT + 12:
                self._new_page()
                self._draw_table_header(headers, col_widths)

            line_count = len(wrapped_cols) and max(len(wc) for wc in wrapped_cols) or 1
            if r_idx % 2 == 1:
                self.cur.append(
                    f"0.96 0.97 0.98 rg {MARGIN_L} {self.y - row_h + 11} {CONTENT_W} {row_h} re f"
                )

            for l_idx in range(line_count):
                x = MARGIN_L + 4
                for wc, w in zip(wrapped_cols, col_widths):
                    txt = wc[l_idx] if l_idx < len(wc) else ""
                    self.cur.append(
                        f"BT /F1 7.5 Tf 0.12 0.15 0.18 rg {x:.1f} {self.y:.1f} Td ({_pdf_escape(txt)}) Tj ET"
                    )
                    x += w
                self.y -= 10.2

            self.cur.append(
                f"0.85 0.87 0.90 RG 0.4 w {MARGIN_L} {self.y + 6} m {MARGIN_L + CONTENT_W} {self.y + 6} l S"
            )
            self.y -= 4.5
        self.y -= 4

    def add_bar_chart(self, title: str, bars: list[tuple[str, float, float]]) -> None:
        if not bars:
            return
        self.ensure_space(118)
        self.cur.append(
            f"BT /F2 8.5 Tf 0.10 0.12 0.15 rg {MARGIN_L} {self.y:.1f} Td ({_pdf_escape(title)}) Tj ET"
        )
        self.y -= 14

        chart_x = MARGIN_L + 10
        chart_w = CONTENT_W - 20
        chart_h = 68.0
        base_y = self.y - chart_h

        self.cur.append(
            f"0.98 0.98 0.99 rg {MARGIN_L} {base_y - 16} {CONTENT_W} {chart_h + 24} re f"
        )
        self.cur.append(
            f"0.78 0.81 0.84 RG 0.5 w {chart_x} {base_y} m {chart_x + chart_w} {base_y} l S"
        )

        group_w = chart_w / max(1, len(bars))
        bar_w = min(22.0, group_w * 0.28)
        for idx, (label, val_a, val_b) in enumerate(bars):
            gx = chart_x + idx * group_w + group_w * 0.22
            ha = max(1.0, min(chart_h - 8, (val_a / 100.0) * (chart_h - 10)))
            hb = max(1.0, min(chart_h - 8, (val_b / 100.0) * (chart_h - 10)))
            self.cur.append(f"0.89 0.69 0.39 rg {gx:.1f} {base_y:.1f} {bar_w:.1f} {ha:.1f} re f")
            self.cur.append(
                f"0.38 0.78 0.84 rg {gx + bar_w + 4:.1f} {base_y:.1f} {bar_w:.1f} {hb:.1f} re f"
            )
            self.cur.append(
                f"BT /F3 7 Tf 0.18 0.20 0.24 rg {gx:.1f} {base_y + ha + 3:.1f} Td ({val_a:.0f}%) Tj ET"
            )
            self.cur.append(
                f"BT /F3 7 Tf 0.18 0.20 0.24 rg {gx + bar_w + 4:.1f} {base_y + hb + 3:.1f} Td ({val_b:.0f}%) Tj ET"
            )
            self.cur.append(
                f"BT /F1 7 Tf 0.25 0.28 0.32 rg {gx:.1f} {base_y - 10:.1f} Td ({_pdf_escape(label[:20])}) Tj ET"
            )

        self.y = base_y - 24

    def build_bytes(self) -> bytes:
        total_pages = len(self.pages)
        for p_idx, cmds in enumerate(self.pages, start=1):
            cmds.append(
                f"0.75 0.78 0.82 RG 0.5 w {MARGIN_L} 34 m {MARGIN_L + CONTENT_W} 34 l S"
            )
            cmds.append(
                f"BT /F3 7.5 Tf 0.35 0.40 0.45 rg {MARGIN_L} 22 Td (OptiAlign Synthetic Research Record | {_pdf_escape(self.report_id)}) Tj ET"
            )
            cmds.append(
                f"BT /F3 7.5 Tf 0.35 0.40 0.45 rg {PAGE_W - MARGIN_R - 64:.1f} 22 Td (Page {p_idx} of {total_pages}) Tj ET"
            )

        objects: list[bytes] = []
        objects.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
        kids_placeholder_idx = len(objects)
        objects.append(b"")
        objects.append(
            b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj\n"
        )
        objects.append(
            b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj\n"
        )
        objects.append(
            b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >> endobj\n"
        )

        page_obj_nums: list[int] = []
        for cmds in self.pages:
            stream_data = "\n".join(cmds).encode("latin-1", "replace")
            content_num = len(objects) + 1
            objects.append(
                f"{content_num} 0 obj << /Length {len(stream_data)} >> stream\n".encode("ascii")
                + stream_data
                + b"\nendstream endobj\n"
            )
            page_num = len(objects) + 1
            page_obj_nums.append(page_num)
            objects.append(
                f"{page_num} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] "
                f"/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents {content_num} 0 R >> endobj\n".encode(
                    "ascii"
                )
            )

        kids_str = " ".join(f"{n} 0 R" for n in page_obj_nums)
        objects[kids_placeholder_idx] = (
            f"2 0 obj << /Type /Pages /Kids [{kids_str}] /Count {len(page_obj_nums)} >> endobj\n".encode(
                "ascii"
            )
        )

        out = bytearray(b"%PDF-1.4\n")
        offsets: list[int] = [0]
        for obj in objects:
            offsets.append(len(out))
            out.extend(obj)

        xref_pos = len(out)
        out.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
        for off in offsets[1:]:
            out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
        out.extend(
            f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
                "ascii"
            )
        )
        return bytes(out)


def _metric_display(block: dict[str, Any], key: str, default: str = "N/A") -> str:
    val = block.get(key)
    if isinstance(val, dict):
        return str(val.get("display", default))
    if val is not None:
        return str(val)
    return default


def render_report_pdf(report: ReportSnapshotSchema) -> bytes:
    """Renders an experiment/comparative archive ReportSnapshotSchema as A4 PDF."""
    pdf = _A4PdfBuilder(
        report.id,
        report.syntheticLabel,
        "OPTIALIGN - ENGINEERING RESEARCH REPORT",
    )

    exp_rules_display = report.experimentRuleSummary or report.ruleVersion
    bm_rule_display = report.benchmarkRuleVersion or "None (Separate)"
    pdf.add_kv_grid(
        [
            ("Report ID", report.id),
            ("Report Type", f"{report.reportType.upper()} (EXPERIMENT)"),
            ("Experiment IDs", ", ".join(report.sourceExperimentIds) or "None"),
            ("Generated At", report.createdAt),
            ("App Version", report.appVersion),
            ("Experiment Rule(s)", exp_rules_display),
            ("Benchmark Rule", bm_rule_display),
        ]
    )

    sections = set(report.selectedSections)

    if "executive-summary" in sections:
        pdf.add_section_heading("1. Executive Summary (Single/Selected Experiment Scope)")
        pdf.add_paragraph(report.executiveSummary)

    if "configuration" in sections:
        pdf.add_section_heading("2. Experiment Configuration & Per-Run Rule Attribution")
        cfg_rows = [
            [
                e.get("id", ""),
                e.get("name", ""),
                e.get("algorithmVersion", report.experimentRuleVersions.get(e.get("id", ""), report.ruleVersion)),
                e.get("scenario", ""),
                f"{e.get('durationSec', 30)}s",
                f"{e.get('relativeBrightnessPct', 0)}%",
            ]
            for e in report.experimentSnapshots
        ]
        pdf.add_table(
            ["Experiment ID", "Name", "Rule Version", "Scenario", "Duration", "Bright"],
            cfg_rows,
            [66, 148, 126, 86, 40, 45],
        )

    if "observations" in sections:
        pdf.add_section_heading("3. Synthetic Input Observations Summary")
        obs_rows = [
            [
                e.get("id", ""),
                f"{e.get('peakAngularErrorUrad', 0)} urad",
                f"{e.get('minBrightnessPct', 'N/A')}",
                f"{e.get('unavailableFrames', 0)} / {e.get('frameCount', 0)}",
                e.get("sourceLabel", ""),
            ]
            for e in report.experimentSnapshots
        ]
        pdf.add_table(
            ["Experiment ID", "Peak |dTheta|", "Min Brightness", "Unavailable Frames", "Data Source"],
            obs_rows,
            [92, 86, 86, 102, 145],
        )

    if "decisions" in sections:
        pdf.add_section_heading("4. Single-Experiment Decision Explanations")
        dec_rows = []
        for d in report.decisionSummary[:30]:
            d_state = d.get("decisionState", "")
            p_t = d.get("pitchTrimUrad")
            y_t = d.get("yawTrimUrad")
            trim_txt = (
                "Suppressed"
                if d_state in ("VERIFY", "INSPECT", "NO DATA")
                else ("0 / 0" if d_state == "HOLD" else f"{p_t} / {y_t}" if p_t is not None and y_t is not None else "N/A")
            )
            dec_rows.append(
                [
                    d.get("experimentId", ""),
                    f"{d.get('tSec', 0):.1f}s",
                    d.get("ruleVersion", report.experimentRuleVersions.get(d.get("experimentId", ""), "")),
                    d_state,
                    trim_txt,
                    d.get("reason", ""),
                ]
            )
        pdf.add_table(
            ["Experiment ID", "Time", "Rule Version", "Decision", "Trims", "Reason"],
            dec_rows,
            [68, 30, 98, 76, 58, 181],
        )

    if "comparison" in sections and report.comparisonSummary:
        cs = report.comparisonSummary
        bm_id = cs.get("benchmarkId", "N/A")
        bm_rule = cs.get("ruleVersion", report.benchmarkRuleVersion or "N/A")
        seeds = cs.get("seedsExecuted") or [cs.get("seed", "N/A")]
        pdf.add_section_heading(
            f"5. Linked Multi-Seed / Batch Benchmark Comparison ({bm_id})"
        )
        pdf.add_paragraph(
            f"Benchmark Scope & Separate Attribution: Table 5 reflects benchmark run {bm_id} "
            f"(benchmark rule={bm_rule}, mode={cs.get('mode', 'batch')}, seeds={', '.join(str(s) for s in seeds)}) "
            f"and is kept strictly separate from experiment rule(s) [{exp_rules_display}] in Sections 1-4 and 7.",
            size=8.2,
        )
        ma = cs.get("methodA", {})
        mb = cs.get("methodB", {})
        dedup = cs.get("deduplication")
        u_view = cs.get("uniqueOnlyView")
        avail_str = _metric_display(cs, "observationAvailabilityRate")
        if avail_str == "N/A":
            avail_str = _metric_display(cs, "testCompletionRate")
        rows_cmp = [
            [
                "False Correction (All / Valid Only)",
                _metric_display(ma, "falseCorrectionRate"),
                _metric_display(mb, "falseCorrectionRate"),
            ],
            [
                "Missed Shift Rate (All / Valid Only)",
                _metric_display(ma, "missedShiftRate"),
                _metric_display(mb, "missedShiftRate"),
            ],
            [
                "Expected-Label Agreement (All)",
                _metric_display(ma, "exactMatchRate"),
                _metric_display(mb, "exactMatchRate"),
            ],
            [
                "Expected-Label Agreement (Valid Only)",
                _metric_display(ma, "validExactMatchRate"),
                _metric_display(mb, "validExactMatchRate"),
            ],
            [
                "Correct Uncertainty Responses",
                str(ma.get("correctUncertaintyCount", "N/A")),
                str(mb.get("correctUncertaintyCount", "N/A")),
            ],
            ["Observation Availability Rate", avail_str, avail_str],
        ]
        if isinstance(u_view, dict):
            uma = u_view.get("methodA", {})
            umb = u_view.get("methodB", {})
            rows_cmp.extend(
                [
                    [
                        "False Correction (Unique Only / Valid)",
                        _metric_display(uma, "falseCorrectionRate"),
                        _metric_display(umb, "falseCorrectionRate"),
                    ],
                    [
                        "Missed Shift (Unique Only / Valid)",
                        _metric_display(uma, "missedShiftRate"),
                        _metric_display(umb, "missedShiftRate"),
                    ],
                    [
                        "Expected-Label Agreement (Unique Valid)",
                        _metric_display(uma, "validExactMatchRate"),
                        _metric_display(umb, "validExactMatchRate"),
                    ],
                ]
            )
        pdf.add_table(
            ["Metric", "Method A (Baseline)", "Method B (OptiAlign)"],
            rows_cmp,
            [185, 163, 163],
        )
        if isinstance(dedup, dict):
            pdf.add_table(
                [
                    "Benchmark Seeds",
                    "Executed",
                    "Unique",
                    "Repeated",
                    "Valid / Excluded",
                    "Physical Validation",
                ],
                [
                    [
                        f"{cs.get('seedCount', len(seeds))} ({', '.join(str(s) for s in seeds)})",
                        str(dedup.get("totalExecutedCases", 0)),
                        str(dedup.get("uniqueObservationFrames", 0)),
                        str(dedup.get("repeatedObservations", 0)),
                        f"{dedup.get('validUniqueObservations', 'N/A')} u. / {dedup.get('excludedUniqueObservations', 'N/A')} excl.",
                        "NOT VALIDATED (Synthetic)",
                    ]
                ],
                [125, 56, 52, 54, 96, 128],
            )
        bars = [
            (
                "False Corr (%)",
                float(ma.get("falseCorrectionRate", {}).get("percent") or 0),
                float(mb.get("falseCorrectionRate", {}).get("percent") or 0),
            ),
            (
                "Missed Shift (%)",
                float(ma.get("missedShiftRate", {}).get("percent") or 0),
                float(mb.get("missedShiftRate", {}).get("percent") or 0),
            ),
            (
                "Agreement (%)",
                float(ma.get("exactMatchRate", {}).get("percent") or 0),
                float(mb.get("exactMatchRate", {}).get("percent") or 0),
            ),
        ]
        pdf.add_bar_chart("Method A (Amber) vs Method B (Cyan) Synthetic Comparison", bars)

    if "failures" in sections:
        pdf.add_section_heading(
            f"6. Disagreements & Uncertainty Appendix ({len(report.failureCases)} cases)"
        )
        fail_rows = [
            [
                fc.get("caseId", ""),
                fc.get("experimentId", ""),
                fc.get("expectedInterpretation", ""),
                f"A:{fc.get('methodADecision', '')} / B:{fc.get('methodBDecision', '')}",
                fc.get("disagreementReason", ""),
            ]
            for fc in report.failureCases
        ]
        pdf.add_table(
            ["Case ID", "Source Exp", "Expected", "Actual (A / B)", "Disagreement / Uncertainty Reason"],
            fail_rows,
            [68, 84, 72, 108, 179],
        )

    if "traceability" in sections:
        pdf.add_section_heading("7. Single-Experiment Evidence Traceability")
        tr_rows = [
            [
                t.metricLabel,
                t.valueDisplay,
                t.sourceExperimentId,
                f"{t.ruleVersion} (Seed {t.benchmarkSeed if t.benchmarkSeed is not None else 'N/A'})",
                f"{t.calculationMethod} [{t.numerator if t.numerator is not None else '-'}/{t.denominator if t.denominator is not None else '-'}]",
            ]
            for t in report.traceability
        ]
        pdf.add_table(
            ["Reported Result", "Value", "Source Exp ID", "Rule / Seed", "Calculation & Num/Den"],
            tr_rows,
            [98, 72, 84, 102, 155],
        )

    if "limitations" in sections:
        pdf.add_section_heading("8. Limitations & Reviewer Notes")
        for lim in report.limitations:
            pdf.add_paragraph(f"- {lim}", size=8.5)
        if report.reviewerNotes.strip():
            pdf.add_paragraph(f"Reviewer Notes: {report.reviewerNotes.strip()}", font="F2", size=8.5)

    return pdf.build_bytes()


def render_benchmark_pdf(bm: BenchmarkPdfRequestSchema) -> bytes:
    """Renders a dedicated benchmark evaluation A4 PDF directly from the executed BenchmarkRunResult."""
    title = (
        "OPTIALIGN - MULTI-SEED BENCHMARK REPORT"
        if bm.seedCount > 1
        else "OPTIALIGN - SYNTHETIC BENCHMARK REPORT"
    )
    pdf = _A4PdfBuilder(
        bm.runId,
        "SYNTHETIC BENCHMARK - NOT PHYSICALLY VALIDATED",
        title,
    )

    seeds_str = ", ".join(str(s) for s in bm.seedsExecuted) if bm.seedsExecuted else "N/A"
    dedup = bm.deduplication or {}
    all_v = bm.allExecutedView or {}
    uniq_v = bm.uniqueOnlyView or {}
    audit = bm.labelIndependenceAudit or {}

    total_cases = int(dedup.get("totalExecutedCases", bm.sampleSize))
    unique_frames = int(dedup.get("uniqueObservationFrames", bm.sampleSize))
    repeated_obs = int(dedup.get("repeatedObservations", 0))
    dup_groups = int(dedup.get("duplicateGroupsCount", 0))
    avail_display = _metric_display(all_v, "observationAvailabilityRate")
    if avail_display == "N/A":
        avail_display = _metric_display({"r": bm.observationAvailabilityRate}, "r")

    pdf.add_kv_grid(
        [
            ("Benchmark ID", bm.runId),
            ("Execution Time", bm.executedAtIso),
            ("Evaluation Mode", bm.mode.upper()),
            ("Rule Version", bm.ruleVersion),
            (f"Seeds Executed ({bm.seedCount})", seeds_str),
            ("Validation Status", "NOT VALIDATED (Synthetic)"),
        ]
    )

    # Section 1: Scope & Executive Summary
    pdf.add_section_heading("1. Benchmark Scope & Executive Summary")
    pdf.add_paragraph(
        f"Scope Distinction: This benchmark report evaluates {total_cases} executed synthetic benchmark cases "
        f"across {bm.seedCount} seed(s) ({seeds_str}), comprising {unique_frames} canonical unique observation frames "
        f"and {repeated_obs} repeated observation(s) across {dup_groups} duplicate group(s). Unlike single-experiment "
        f"timeline reports (Section 7 Traceability in Experiment Archive), all denominators below reflect multi-seed "
        f"label-blind benchmark batches evaluated under {bm.ruleVersion}."
    )
    pdf.add_paragraph(
        f"Observation strata (All Executed): {bm.validObservationsCount} valid unobstructed observations and "
        f"{bm.excludedObservationsCount} excluded observations ({bm.unavailableObservationsCount} unavailable, "
        f"{bm.obstructedObservationsCount} obstructed). Observation availability rate: {avail_display}. "
        f"Method disagreements: {bm.methodDisagreementCount}; Unresolved Method B responses: {bm.unresolvedTotalCount}; "
        f"Flagged Disagreements & Uncertainty appendix cases: {len(bm.failureCases)}. Dataset: {bm.datasetDescription}"
    )

    # Section 2: Inventory & Stratum Totals
    pdf.add_section_heading("2. Executed Inventory, Deduplication & Stratum Totals")
    inv_rows = [
        ["Seeds Executed", f"{bm.seedCount} ({seeds_str})"],
        ["Total Executed Cases", str(total_cases)],
        ["Unique Observation Frames", str(unique_frames)],
        ["Repeated Observations / Duplicate Groups", f"{repeated_obs} repeated ({dup_groups} groups)"],
        [
            "Valid Observations (All / Unique Only)",
            f"{bm.validObservationsCount} / {dedup.get('validUniqueObservations', uniq_v.get('validCount', 'N/A'))}",
        ],
        [
            "Unavailable Observations (All / Unique Only)",
            f"{bm.unavailableObservationsCount} / {dedup.get('unavailableUniqueObservations', uniq_v.get('unavailableCount', 'N/A'))}",
        ],
        [
            "Obstructed Observations (All / Unique Only)",
            f"{bm.obstructedObservationsCount} / {dedup.get('obstructedUniqueObservations', uniq_v.get('obstructedCount', 'N/A'))}",
        ],
        [
            "Excluded Observations Total (All / Unique Only)",
            f"{bm.excludedObservationsCount} / {dedup.get('excludedUniqueObservations', uniq_v.get('excludedCount', 'N/A'))}",
        ],
        [
            "Observation Availability Rate (All / Unique Only)",
            f"{avail_display} | {_metric_display(uniq_v, 'observationAvailabilityRate')}",
        ],
        [
            "Method Disagreements (All / Unique Only)",
            f"{bm.methodDisagreementCount} / {uniq_v.get('methodDisagreementCount', 'N/A')}",
        ],
        [
            "Unresolved Method B Responses (All / Unique Only)",
            f"{bm.unresolvedTotalCount} / {uniq_v.get('unresolvedTotalCount', 'N/A')}",
        ],
        ["Flagged Appendix Cases (Disagreements & Uncertainty)", str(len(bm.failureCases))],
    ]
    pdf.add_table(["Audit Dimension", "Calculated Value"], inv_rows, [235, 276])

    def _build_view_rows(view: dict[str, Any]) -> list[list[str]]:
        ma = view.get("methodA", {})
        mb = view.get("methodB", {})
        return [
            [
                "Sample / Valid / Excluded",
                f"{view.get('sampleSize', 0)} total ({view.get('validCount', 0)} valid / {view.get('excludedCount', 0)} excl.)",
                f"{view.get('sampleSize', 0)} total ({view.get('validCount', 0)} valid / {view.get('excludedCount', 0)} excl.)",
            ],
            [
                "False Correction Rate (Valid Only)",
                _metric_display(ma, "falseCorrectionRate"),
                _metric_display(mb, "falseCorrectionRate"),
            ],
            [
                "Missed Simulated Shift Rate (Valid Only)",
                _metric_display(ma, "missedShiftRate"),
                _metric_display(mb, "missedShiftRate"),
            ],
            [
                "Expected-Label Agreement (All Strata)",
                _metric_display(ma, "exactMatchRate"),
                _metric_display(mb, "exactMatchRate"),
            ],
            [
                "Expected-Label Agreement (Valid Only)",
                _metric_display(ma, "validExactMatchRate"),
                _metric_display(mb, "validExactMatchRate"),
            ],
            [
                "Incorrect Recommendations",
                str(ma.get("incorrectRecommendationsCount", "N/A")),
                str(mb.get("incorrectRecommendationsCount", "N/A")),
            ],
            [
                "Correct Uncertainty Responses",
                str(ma.get("correctUncertaintyCount", "N/A")),
                str(mb.get("correctUncertaintyCount", "N/A")),
            ],
            [
                "Unresolved Responses (INSPECT/VERIFY/NO DATA)",
                _metric_display(ma, "unresolvedCases"),
                _metric_display(mb, "unresolvedCases"),
            ],
            [
                "Observation Availability Rate",
                _metric_display(view, "observationAvailabilityRate"),
                _metric_display(view, "observationAvailabilityRate"),
            ],
            ["Physical Optical Validation", "NOT VALIDATED", "NOT VALIDATED"],
        ]

    # Section 3: All Executed Observations
    pdf.add_section_heading(f"3. All Executed Observations Comparison (N = {all_v.get('sampleSize', total_cases)})")
    pdf.add_table(
        ["Metric", "Method A (Baseline)", "Method B (OptiAlign)"],
        _build_view_rows(all_v),
        [185, 163, 163],
    )
    ma_all = all_v.get("methodA", {})
    mb_all = all_v.get("methodB", {})
    pdf.add_bar_chart(
        "All Executed Observations: Method A (Amber) vs Method B (Cyan)",
        [
            (
                "False Corr (%)",
                float(ma_all.get("falseCorrectionRate", {}).get("percent") or 0),
                float(mb_all.get("falseCorrectionRate", {}).get("percent") or 0),
            ),
            (
                "Missed Shift (%)",
                float(ma_all.get("missedShiftRate", {}).get("percent") or 0),
                float(mb_all.get("missedShiftRate", {}).get("percent") or 0),
            ),
            (
                "Oracle Agree (%)",
                float(ma_all.get("exactMatchRate", {}).get("percent") or 0),
                float(mb_all.get("exactMatchRate", {}).get("percent") or 0),
            ),
        ],
    )

    # Section 4: Unique Observations Only
    pdf.add_section_heading(f"4. Unique Observations Only Comparison (N = {uniq_v.get('sampleSize', unique_frames)})")
    pdf.add_table(
        ["Metric (Canonical Deduplicated)", "Method A (Baseline)", "Method B (OptiAlign)"],
        _build_view_rows(uniq_v),
        [185, 163, 163],
    )
    uniq_strata = uniq_v.get("stratumBreakdown") or []
    if uniq_strata:
        pdf.add_table(
            ["Unique Stratum", "Cases", "A Exact", "B Exact", "Incorr (A/B)", "Cert Unc (A/B)", "Disagree", "Unres"],
            [
                [
                    s.get("label", ""),
                    str(s.get("caseCount", 0)),
                    str(s.get("methodACorrect", 0)),
                    str(s.get("methodBCorrect", 0)),
                    f"{s.get('methodAIncorrect', 0)}/{s.get('methodBIncorrect', 0)}",
                    f"{s.get('methodACorrectUncertainty', 0)}/{s.get('methodBCorrectUncertainty', 0)}",
                    str(s.get("methodDisagreements", 0)),
                    str(s.get("methodBUnresolved", 0)),
                ]
                for s in uniq_strata
            ],
            [125, 44, 48, 48, 66, 76, 52, 52],
        )

    # Section 5: Seed-Wise Breakdown
    pdf.add_section_heading(f"5. Seed-Wise Results ({len(bm.seedBreakdown)} seeds)")
    seed_rows = [
        [
            str(sr.get("seed", "")),
            str(sr.get("totalCases", 0)),
            str(sr.get("uniqueFrames", 0)),
            str(sr.get("repeatedObservations", 0)),
            str(sr.get("validObservations", 0)),
            f"{sr.get('unavailableObservations', 0)}/{sr.get('obstructedObservations', 0)}",
            _metric_display(sr, "observationAvailabilityRate"),
            _metric_display(sr, "methodAAgreement"),
            _metric_display(sr, "methodBAgreement"),
            str(sr.get("methodDisagreements", 0)),
            str(sr.get("unresolvedResponses", 0)),
        ]
        for sr in bm.seedBreakdown
    ]
    pdf.add_table(
        ["Seed", "Tot", "Uniq", "Rep", "Val", "Unav/Ob", "Avail Rate", "A Agree", "B Agree", "Dis", "Unr"],
        seed_rows,
        [38, 34, 34, 30, 34, 54, 70, 68, 68, 38, 43],
    )

    # Section 6: Scenario-Wise Results
    pdf.add_section_heading(f"6. Scenario-Wise Results ({len(bm.scenarioBreakdown)} scenarios)")
    scen_rows = [
        [
            sc.get("label", sc.get("scenario", "")),
            str(sc.get("totalCases", 0)),
            f"{sc.get('methodACorrect', 0)}/{sc.get('totalCases', 0)}",
            f"{sc.get('methodBCorrect', 0)}/{sc.get('totalCases', 0)}",
            str(sc.get("methodAFalseCorrections", 0)),
            str(sc.get("methodBFalseCorrections", 0)),
            str(sc.get("methodAMissedShifts", 0)),
            str(sc.get("methodBMissedShifts", 0)),
        ]
        for sc in bm.scenarioBreakdown
    ]
    pdf.add_table(
        ["Scenario", "Cases", "A Agree", "B Agree", "A FalseCorr", "B FalseCorr", "A Missed", "B Missed"],
        scen_rows,
        [135, 44, 58, 58, 62, 62, 46, 46],
    )

    # Section 7: Canonical Duplicate References
    rep_pairs = dedup.get("repeatedPairs") or []
    pdf.add_section_heading(f"7. Cross-Seed Duplicate Observation References ({len(rep_pairs)})")
    if rep_pairs:
        dup_rows = [
            [
                dp.get("duplicateCaseId", ""),
                str(dp.get("duplicateSeed", "")),
                dp.get("firstCaseId", ""),
                str(dp.get("firstSeed", "")),
                dp.get("scenarioLabel", ""),
                dp.get("stratum", ""),
                dp.get("canonicalFrameHash", ""),
            ]
            for dp in rep_pairs
        ]
        pdf.add_table(
            ["Duplicate Case", "Dup Seed", "First Case", "First Seed", "Scenario", "Stratum", "Frame Hash"],
            dup_rows,
            [78, 52, 78, 54, 115, 62, 72],
        )
    else:
        pdf.add_paragraph("No canonical repeated observations detected across the executed seeds.")

    # Section 8: Label Independence Audit & Limitations
    pdf.add_section_heading("8. Label Independence Audit, Limitations & Validation Status")
    pdf.add_paragraph(
        f"Output Isolation Verified: {audit.get('outputsIsolatedFromOracle', True)} | "
        f"Scenario Labels Isolated From Methods: {audit.get('scenarioLabelsIsolatedFromMethods', True)} | "
        f"Oracle Shares Thresholds With Method B: {audit.get('oracleSharesThresholdsWithMethodB', True)}",
        font="F2",
        size=8.5,
    )
    if audit.get("auditSummary"):
        pdf.add_paragraph(f"Audit Finding: {audit['auditSummary']}", size=8.5)
    for lim in bm.evaluationLimitations:
        pdf.add_paragraph(f"- {lim}", size=8.5)
    pdf.add_paragraph(
        "Small-Sample Boundary: Bounded synthetic seed batches demonstrate rule behavior over synthetic scenarios only; "
        "zero errors (0/K) never prove universal accuracy or physical reliability.",
        size=8.5,
    )
    pdf.add_paragraph(
        f"Physical Validation Status: {audit.get('physicalValidationStatus', 'NOT PHYSICALLY VALIDATED')}",
        font="F2",
        size=8.5,
    )

    # Section 9: Paginated Appendix of ALL Flagged Cases (Zero truncation)
    pdf.add_section_heading(
        f"9. Appendix: All Flagged Disagreements & Uncertainty Cases ({len(bm.failureCases)} cases)"
    )
    appendix_rows = [
        [
            fc.caseId,
            str(fc.seed),
            fc.scenarioLabel or fc.scenario,
            fc.expectedInterpretation,
            f"A:{fc.methodADecision} / B:{fc.methodBDecision}",
            fc.disagreementReason,
        ]
        for fc in bm.failureCases
    ]
    pdf.add_table(
        ["Case ID", "Seed", "Scenario", "Expected", "Actual (A / B)", "Disagreement / Uncertainty Reason"],
        appendix_rows,
        [76, 34, 74, 66, 96, 165],
    )

    return pdf.build_bytes()
