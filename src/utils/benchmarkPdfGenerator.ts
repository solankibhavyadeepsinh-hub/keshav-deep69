/**
 * Lightweight zero-dependency A4 PDF 1.4 generator used in Offline Local Mode
 * when the local FastAPI PDF backend is unavailable, ensuring "Export PDF"
 * always renders a real multi-page PDF directly from the currently displayed
 * BenchmarkRunResult without substituting any other run.
 */

import type { BenchmarkRunResult, ObservationReportingView } from './benchmarkEngine.ts';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_L = 42.0;
const MARGIN_R = 42.0;
const MARGIN_TOP = 48.0;
const MARGIN_BOT = 46.0;
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R;

const UNICODE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\u2014/g, ' - '],
  [/\u2013/g, '-'],
  [/\u2011/g, '-'],
  [/\u2212/g, '-'],
  [/\u2022/g, '|'],
  [/\u00b7/g, '|'],
  [/[\u00b5\u03bc]/g, 'u'],
  [/\u0394/g, 'd'],
  [/\u03b8/g, 'theta'],
  [/\u00b1/g, '+/-'],
  [/\u2265/g, '>='],
  [/\u2264/g, '<='],
  [/\u2260/g, '!='],
  [/\u03c3/g, 'sigma'],
  [/\u00b2/g, '^2'],
  [/\u00d8/g, 'Dia.'],
  [/[\u2018\u2019]/g, "'"],
  [/[\u201c\u201d]/g, '"'],
  [/\u2026/g, '...'],
  [/\u00a0/g, ' '],
];

function cleanPdfText(input: unknown): string {
  let s = input === null || input === undefined ? '' : String(input);
  for (const [re, rep] of UNICODE_REPLACEMENTS) {
    s = s.replace(re, rep);
  }
  // Strip any non-printable/non-ASCII glyphs so '?' is never emitted
  return s.replace(/[^\x20-\x7E]/g, '');
}

function pdfEscape(input: unknown): string {
  return cleanPdfText(input).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = cleanPdfText(text) || '-';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['-'];

  const lines: string[] = [];
  let current = '';

  const pushHard = (token: string) => {
    for (let i = 0; i < token.length; i += maxChars) {
      lines.push(token.slice(i, i + maxChars));
    }
  };

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      pushHard(word);
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

class ClientA4PdfBuilder {
  private pages: string[][] = [];
  private y = PAGE_H - MARGIN_TOP;
  private readonly reportId: string;
  private readonly syntheticLabel: string;
  private readonly docTitle: string;

  constructor(reportId: string, syntheticLabel: string, docTitle: string) {
    this.reportId = cleanPdfText(reportId);
    this.syntheticLabel = cleanPdfText(syntheticLabel);
    this.docTitle = cleanPdfText(docTitle);
    this.newPage();
  }

  private get cur(): string[] {
    return this.pages[this.pages.length - 1];
  }

  private newPage(): void {
    const cmds: string[] = [];
    if (this.pages.length === 0) {
      cmds.push('0.08 0.10 0.12 rg 42 778 22 22 re f');
      cmds.push('0.38 0.78 0.84 RG 1.2 w 45 789 m 61 789 l S');
      cmds.push('0.63 0.68 0.72 RG 0.8 w 53 781 m 53 797 l S');
      cmds.push('0.90 0.92 0.94 RG 1.0 w 49.5 785.5 7 7 re S');
      cmds.push(`BT /F2 12.5 Tf 0.08 0.10 0.12 rg 72 791 Td (${pdfEscape(this.docTitle)}) Tj ET`);
      cmds.push(`BT /F3 8.5 Tf 0.45 0.28 0.05 rg 72 779 Td (${pdfEscape(this.syntheticLabel)}) Tj ET`);
      cmds.push('0.20 0.24 0.28 RG 0.8 w 42 770 m 553.28 770 l S');
      this.y = 754.0;
    } else {
      cmds.push(
        `BT /F3 8 Tf 0.35 0.40 0.45 rg 42 812 Td (${pdfEscape(this.reportId)} | ${pdfEscape(this.syntheticLabel)}) Tj ET`,
      );
      cmds.push('0.75 0.78 0.82 RG 0.6 w 42 806 m 553.28 806 l S');
      this.y = 788.0;
    }
    this.pages.push(cmds);
  }

  private ensureSpace(neededPt: number): void {
    if (this.y - neededPt < MARGIN_BOT + 12) {
      this.newPage();
    }
  }

  addSectionHeading(title: string): void {
    this.ensureSpace(44);
    this.y -= 6;
    this.cur.push(`0.93 0.95 0.96 rg ${MARGIN_L} ${this.y - 4} ${CONTENT_W} 16 re f`);
    this.cur.push(`0.38 0.78 0.84 rg ${MARGIN_L} ${this.y - 4} 3 16 re f`);
    this.cur.push(
      `BT /F2 9.5 Tf 0.08 0.10 0.12 rg ${MARGIN_L + 8} ${this.y + 1} Td (${pdfEscape(title.toUpperCase())}) Tj ET`,
    );
    this.y -= 18;
  }

  addParagraph(text: string, font: 'F1' | 'F2' | 'F3' = 'F1', size = 9.0, indent = 0): void {
    const maxChars = Math.max(36, Math.floor((CONTENT_W - indent) / (size * 0.56)));
    const lines = wrapText(text, maxChars);
    for (const line of lines) {
      this.ensureSpace(14);
      this.cur.push(
        `BT /${font} ${size} Tf 0.15 0.18 0.22 rg ${(MARGIN_L + indent).toFixed(1)} ${this.y.toFixed(1)} Td (${pdfEscape(line)}) Tj ET`,
      );
      this.y -= size + 3.5;
    }
    this.y -= 2;
  }

  addKvGrid(pairs: Array<[string, string]>): void {
    const colW = CONTENT_W / 2.0;
    for (let idx = 0; idx < pairs.length; idx += 2) {
      this.ensureSpace(16);
      for (let cIdx = 0; cIdx < 2; cIdx++) {
        if (idx + cIdx >= pairs.length) break;
        const [k, v] = pairs[idx + cIdx];
        const x = MARGIN_L + cIdx * colW;
        const kClean = cleanPdfText(k).slice(0, 20);
        const vClean = cleanPdfText(v);
        const vShort = vClean.length > 30 ? `${vClean.slice(0, 30)}...` : vClean;
        this.cur.push(
          `BT /F2 8 Tf 0.35 0.40 0.45 rg ${x.toFixed(1)} ${this.y.toFixed(1)} Td (${pdfEscape(kClean)}:) Tj ET`,
        );
        this.cur.push(
          `BT /F3 8 Tf 0.08 0.10 0.12 rg ${(x + 106).toFixed(1)} ${this.y.toFixed(1)} Td (${pdfEscape(vShort)}) Tj ET`,
        );
      }
      this.y -= 14;
    }
    this.y -= 4;
  }

  private drawTableHeader(headers: string[], colWidths: number[]): void {
    this.cur.push(`0.12 0.16 0.20 rg ${MARGIN_L} ${this.y - 4} ${CONTENT_W} 15 re f`);
    let x = MARGIN_L + 4;
    headers.forEach((h, i) => {
      const w = colWidths[i];
      const maxC = Math.max(4, Math.floor((w - 6) / 4.8));
      const hClean = cleanPdfText(h).slice(0, maxC);
      this.cur.push(
        `BT /F2 7.5 Tf 0.92 0.94 0.96 rg ${x.toFixed(1)} ${(this.y + 1).toFixed(1)} Td (${pdfEscape(hClean)}) Tj ET`,
      );
      x += w;
    });
    this.y -= 16;
  }

  private wrapRow(row: Array<string | number>, colWidths: number[]): { cols: string[][]; height: number } {
    const cols = row.map((cell, i) => {
      const wrapW = Math.max(4, Math.floor((colWidths[i] - 8) / 5.15));
      return wrapText(String(cell), wrapW);
    });
    const lineCount = Math.max(...cols.map((c) => c.length));
    return { cols, height: lineCount * 10.2 + 5.0 };
  }

  addTable(headers: string[], rows: Array<Array<string | number>>, colWidths: number[]): void {
    if (rows.length === 0) {
      this.ensureSpace(32);
      this.drawTableHeader(headers, colWidths);
      this.addParagraph('No records available.', 'F1', 8.5, 4);
      return;
    }

    const first = this.wrapRow(rows[0], colWidths);
    this.ensureSpace(18 + first.height + 6);
    this.drawTableHeader(headers, colWidths);

    rows.forEach((row, rIdx) => {
      const wrapped = rIdx === 0 ? first : this.wrapRow(row, colWidths);
      if (this.y - wrapped.height < MARGIN_BOT + 12) {
        this.newPage();
        this.drawTableHeader(headers, colWidths);
      }

      const lineCount = Math.max(...wrapped.cols.map((c) => c.length));
      if (rIdx % 2 === 1) {
        this.cur.push(
          `0.96 0.97 0.98 rg ${MARGIN_L} ${(this.y - wrapped.height + 11).toFixed(1)} ${CONTENT_W} ${wrapped.height.toFixed(1)} re f`,
        );
      }

      for (let lIdx = 0; lIdx < lineCount; lIdx++) {
        let x = MARGIN_L + 4;
        wrapped.cols.forEach((wc, cIdx) => {
          const txt = wc[lIdx] ?? '';
          this.cur.push(
            `BT /F1 7.5 Tf 0.12 0.15 0.18 rg ${x.toFixed(1)} ${this.y.toFixed(1)} Td (${pdfEscape(txt)}) Tj ET`,
          );
          x += colWidths[cIdx];
        });
        this.y -= 10.2;
      }

      this.cur.push(
        `0.85 0.87 0.90 RG 0.4 w ${MARGIN_L} ${(this.y + 6).toFixed(1)} m ${(MARGIN_L + CONTENT_W).toFixed(1)} ${(this.y + 6).toFixed(1)} l S`,
      );
      this.y -= 4.5;
    });
    this.y -= 4;
  }

  buildBytes(): Uint8Array {
    const totalPages = this.pages.length;
    this.pages.forEach((cmds, idx) => {
      const pNum = idx + 1;
      cmds.push(`0.75 0.78 0.82 RG 0.5 w ${MARGIN_L} 34 m ${MARGIN_L + CONTENT_W} 34 l S`);
      cmds.push(
        `BT /F3 7.5 Tf 0.35 0.40 0.45 rg ${MARGIN_L} 22 Td (OptiAlign Synthetic Research Record | ${pdfEscape(this.reportId)}) Tj ET`,
      );
      cmds.push(
        `BT /F3 7.5 Tf 0.35 0.40 0.45 rg ${(PAGE_W - MARGIN_R - 64).toFixed(1)} 22 Td (Page ${pNum} of ${totalPages}) Tj ET`,
      );
    });

    const enc = new TextEncoder();
    const objects: Uint8Array[] = [];
    objects.push(enc.encode('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n'));
    const kidsIdx = objects.length;
    objects.push(new Uint8Array(0));
    objects.push(
      enc.encode('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj\n'),
    );
    objects.push(
      enc.encode('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj\n'),
    );
    objects.push(
      enc.encode('5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >> endobj\n'),
    );

    const pageNums: number[] = [];
    for (const cmds of this.pages) {
      const streamBytes = enc.encode(cmds.join('\n'));
      const contentNum = objects.length + 1;
      const head = enc.encode(`${contentNum} 0 obj << /Length ${streamBytes.length} >> stream\n`);
      const tail = enc.encode('\nendstream endobj\n');
      const combined = new Uint8Array(head.length + streamBytes.length + tail.length);
      combined.set(head, 0);
      combined.set(streamBytes, head.length);
      combined.set(tail, head.length + streamBytes.length);
      objects.push(combined);

      const pageNum = objects.length + 1;
      pageNums.push(pageNum);
      objects.push(
        enc.encode(
          `${pageNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentNum} 0 R >> endobj\n`,
        ),
      );
    }

    objects[kidsIdx] = enc.encode(
      `2 0 obj << /Type /Pages /Kids [${pageNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageNums.length} >> endobj\n`,
    );

    const chunks: Uint8Array[] = [enc.encode('%PDF-1.4\n')];
    let byteLen = chunks[0].length;
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(byteLen);
      chunks.push(obj);
      byteLen += obj.length;
    }

    const xrefPos = byteLen;
    const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
    for (const off of offsets.slice(1)) {
      xrefLines.push(`${String(off).padStart(10, '0')} 00000 n \n`);
    }
    xrefLines.push(`trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
    const trailer = enc.encode(xrefLines.join(''));
    chunks.push(trailer);
    byteLen += trailer.length;

    const out = new Uint8Array(byteLen);
    let cursor = 0;
    for (const ch of chunks) {
      out.set(ch, cursor);
      cursor += ch.length;
    }
    return out;
  }
}

function buildViewRows(view: ObservationReportingView): Array<Array<string | number>> {
  const ma = view.methodA;
  const mb = view.methodB;
  return [
    [
      'Sample / Valid / Excluded',
      `${view.sampleSize} total (${view.validCount} valid / ${view.excludedCount} excl.)`,
      `${view.sampleSize} total (${view.validCount} valid / ${view.excludedCount} excl.)`,
    ],
    ['False Correction Rate (Valid Only)', ma.falseCorrectionRate.display, mb.falseCorrectionRate.display],
    ['Missed Simulated Shift Rate (Valid Only)', ma.missedShiftRate.display, mb.missedShiftRate.display],
    ['Expected-Label Agreement (All Strata)', ma.exactMatchRate.display, mb.exactMatchRate.display],
    ['Expected-Label Agreement (Valid Only)', ma.validExactMatchRate.display, mb.validExactMatchRate.display],
    ['Incorrect Recommendations', String(ma.incorrectRecommendationsCount), String(mb.incorrectRecommendationsCount)],
    ['Correct Uncertainty Responses', String(ma.correctUncertaintyCount), String(mb.correctUncertaintyCount)],
    ['Unresolved Responses', ma.unresolvedCases.display, mb.unresolvedCases.display],
    ['Observation Availability Rate', view.observationAvailabilityRate.display, view.observationAvailabilityRate.display],
    ['Physical Optical Validation', 'NOT VALIDATED', 'NOT VALIDATED'],
  ];
}

export function renderClientBenchmarkPdf(result: BenchmarkRunResult): Uint8Array {
  const title =
    result.seedCount > 1
      ? 'OPTIALIGN - MULTI-SEED BENCHMARK REPORT'
      : 'OPTIALIGN - SYNTHETIC BENCHMARK REPORT';
  const pdf = new ClientA4PdfBuilder(
    result.runId,
    'SYNTHETIC BENCHMARK - NOT PHYSICALLY VALIDATED',
    title,
  );
  const seedsStr = result.seedsExecuted.join(', ');

  pdf.addKvGrid([
    ['Benchmark ID', result.runId],
    ['Execution Time', result.executedAtIso],
    ['Evaluation Mode', result.config.mode.toUpperCase()],
    ['Rule Version', result.ruleVersion],
    [`Seeds Executed (${result.seedCount})`, seedsStr],
    ['Validation Status', 'NOT VALIDATED (Synthetic)'],
  ]);

  pdf.addSectionHeading('1. Benchmark Scope & Executive Summary');
  pdf.addParagraph(
    `Scope Distinction: This report evaluates ${result.deduplication.totalExecutedCases} executed synthetic benchmark cases across ${result.seedCount} seed(s) (${seedsStr}), comprising ${result.deduplication.uniqueObservationFrames} canonical unique observation frames and ${result.deduplication.repeatedObservations} repeated observation(s) (${result.deduplication.duplicateGroupsCount} duplicate groups). This reflects batch benchmark inputs rather than single-experiment timeline telemetry.`,
  );
  pdf.addParagraph(
    `All Executed Strata: ${result.validObservationsCount} valid unobstructed and ${result.excludedObservationsCount} excluded (${result.unavailableObservationsCount} unavailable, ${result.obstructedObservationsCount} obstructed). Observation availability rate: ${result.observationAvailabilityRate.display}. Method disagreements: ${result.methodDisagreementCount}; Unresolved Method B responses: ${result.unresolvedTotalCount}; Flagged Appendix cases: ${result.failureCases.length}.`,
  );

  pdf.addSectionHeading('2. Executed Inventory, Deduplication & Stratum Totals');
  pdf.addTable(
    ['Audit Dimension', 'Calculated Value'],
    [
      ['Seeds Executed', `${result.seedCount} (${seedsStr})`],
      ['Total Executed Cases', String(result.deduplication.totalExecutedCases)],
      ['Unique Observation Frames', String(result.deduplication.uniqueObservationFrames)],
      [
        'Repeated Observations / Duplicate Groups',
        `${result.deduplication.repeatedObservations} repeated (${result.deduplication.duplicateGroupsCount} groups)`,
      ],
      ['Valid Observations (All / Unique Only)', `${result.validObservationsCount} / ${result.uniqueOnlyView.validCount}`],
      [
        'Unavailable Observations (All / Unique Only)',
        `${result.unavailableObservationsCount} / ${result.uniqueOnlyView.unavailableCount}`,
      ],
      [
        'Obstructed Observations (All / Unique Only)',
        `${result.obstructedObservationsCount} / ${result.uniqueOnlyView.obstructedCount}`,
      ],
      ['Excluded Observations Total (All / Unique Only)', `${result.excludedObservationsCount} / ${result.uniqueOnlyView.excludedCount}`],
      [
        'Observation Availability Rate (All / Unique Only)',
        `${result.allExecutedView.observationAvailabilityRate.display} | ${result.uniqueOnlyView.observationAvailabilityRate.display}`,
      ],
      ['Method Disagreements (All / Unique Only)', `${result.methodDisagreementCount} / ${result.uniqueOnlyView.methodDisagreementCount}`],
      ['Unresolved Method B Responses (All / Unique Only)', `${result.unresolvedTotalCount} / ${result.uniqueOnlyView.unresolvedTotalCount}`],
      ['Flagged Appendix Cases', String(result.failureCases.length)],
    ],
    [235, 276],
  );

  pdf.addSectionHeading(`3. All Executed Observations Comparison (N = ${result.allExecutedView.sampleSize})`);
  pdf.addTable(['Metric', 'Method A (Baseline)', 'Method B (OptiAlign)'], buildViewRows(result.allExecutedView), [185, 163, 163]);

  pdf.addSectionHeading(`4. Unique Observations Only Comparison (N = ${result.uniqueOnlyView.sampleSize})`);
  pdf.addTable(
    ['Metric (Canonical Deduplicated)', 'Method A (Baseline)', 'Method B (OptiAlign)'],
    buildViewRows(result.uniqueOnlyView),
    [185, 163, 163],
  );

  pdf.addSectionHeading(`5. Seed-Wise Results (${result.seedBreakdown.length} seeds)`);
  pdf.addTable(
    ['Seed', 'Tot', 'Uniq', 'Rep', 'Val', 'Unav/Ob', 'Avail Rate', 'A Agree', 'B Agree', 'Dis', 'Unr'],
    result.seedBreakdown.map((sr) => [
      sr.seed,
      sr.totalCases,
      sr.uniqueFrames,
      sr.repeatedObservations,
      sr.validObservations,
      `${sr.unavailableObservations}/${sr.obstructedObservations}`,
      sr.observationAvailabilityRate.display,
      sr.methodAAgreement.display,
      sr.methodBAgreement.display,
      sr.methodDisagreements,
      sr.unresolvedResponses,
    ]),
    [38, 34, 34, 30, 34, 54, 70, 68, 68, 38, 43],
  );

  pdf.addSectionHeading(`6. Scenario-Wise Results (${result.scenarioBreakdown.length} scenarios)`);
  pdf.addTable(
    ['Scenario', 'Cases', 'A Agree', 'B Agree', 'A FalseCorr', 'B FalseCorr', 'A Missed', 'B Missed'],
    result.scenarioBreakdown.map((sc) => [
      sc.label,
      sc.totalCases,
      `${sc.methodACorrect}/${sc.totalCases}`,
      `${sc.methodBCorrect}/${sc.totalCases}`,
      sc.methodAFalseCorrections,
      sc.methodBFalseCorrections,
      sc.methodAMissedShifts,
      sc.methodBMissedShifts,
    ]),
    [135, 44, 58, 58, 62, 62, 46, 46],
  );

  pdf.addSectionHeading(`7. Cross-Seed Duplicate Observation References (${result.deduplication.repeatedPairs.length})`);
  if (result.deduplication.repeatedPairs.length > 0) {
    pdf.addTable(
      ['Duplicate Case', 'Dup Seed', 'First Case', 'First Seed', 'Scenario', 'Stratum', 'Frame Hash'],
      result.deduplication.repeatedPairs.map((dp) => [
        dp.duplicateCaseId,
        dp.duplicateSeed,
        dp.firstCaseId,
        dp.firstSeed,
        dp.scenarioLabel,
        dp.stratum,
        dp.canonicalFrameHash,
      ]),
      [78, 52, 78, 54, 115, 62, 72],
    );
  } else {
    pdf.addParagraph('No canonical repeated observations detected across the executed seeds.');
  }

  pdf.addSectionHeading('8. Label Independence Audit, Limitations & Validation Status');
  pdf.addParagraph(`Audit Finding: ${result.labelIndependenceAudit.auditSummary}`, 'F1', 8.5);
  for (const lim of result.evaluationLimitations) {
    pdf.addParagraph(`- ${lim}`, 'F1', 8.5);
  }
  pdf.addParagraph(`Physical Validation Status: ${result.labelIndependenceAudit.physicalValidationStatus}`, 'F2', 8.5);

  pdf.addSectionHeading(`9. Appendix: All Flagged Disagreements & Uncertainty Cases (${result.failureCases.length} cases)`);
  pdf.addTable(
    ['Case ID', 'Seed', 'Scenario', 'Expected', 'Actual (A / B)', 'Disagreement / Uncertainty Reason'],
    result.failureCases.map((fc) => [
      fc.caseId,
      fc.seed,
      fc.scenarioLabel,
      fc.expectedInterpretation,
      `A:${fc.methodA.decisionState} / B:${fc.methodB.decisionState}`,
      fc.disagreementReason,
    ]),
    [76, 34, 74, 66, 96, 165],
  );

  return pdf.buildBytes();
}
