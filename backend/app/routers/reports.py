import base64
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..config import settings

from ..database import get_db
from ..schemas import (
    ReportGenerateRequestSchema,
    ReportPatchSchema,
    ReportSnapshotSchema,
    ResearchAnalyticsSchema,
    UserOutSchema,
)
from ..services import (
    analytics_service,
    audit_service,
    auth_service,
    pdf_generator,
    report_service,
    storage_service,
)

router = APIRouter(tags=["Reports & Analytics"])


@router.get("/analytics", response_model=ResearchAnalyticsSchema)
def get_research_analytics(
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        exps = storage_service.list_experiments(db)
        bms = storage_service.list_benchmark_runs(db, limit=100)
        return analytics_service.compute_research_analytics(exps, bms)
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Failed to compute analytics") from exc


@router.get("/reports", response_model=list[ReportSnapshotSchema])
def list_reports_endpoint(
    q: str | None = Query(default=None, max_length=120),
    report_type: str | None = Query(default=None, max_length=32),
    date_from: str | None = Query(default=None, max_length=32),
    date_to: str | None = Query(default=None, max_length=32),
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return report_service.list_reports(
            db,
            q=q,
            report_type=report_type,
            date_from=date_from,
            date_to=date_to,
        )
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Failed to query report archive") from exc


@router.post("/reports/generate", response_model=ReportSnapshotSchema)
def generate_report_endpoint(
    req: ReportGenerateRequestSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        snapshot = report_service.generate_report_snapshot(db, req)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="REPORT_GENERATE",
            target_type="report_snapshot",
            target_id=snapshot.id,
            result="SUCCESS",
            detail=f"Generated {snapshot.reportType} report '{snapshot.title}' (save={req.save})",
        )
        return snapshot
    except SQLAlchemyError as exc:
        db.rollback()
        audit_service.record_system_error(db, "reports.generate", f"Report generation failed: {exc}")
        raise HTTPException(status_code=500, detail="Report generation failed") from exc


@router.post("/reports/preview-pdf")
def preview_report_pdf_endpoint(
    req: ReportGenerateRequestSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        snapshot = report_service.generate_report_snapshot(
            db, req.model_copy(update={"save": False})
        )
        pdf_bytes = pdf_generator.render_report_pdf(snapshot)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="REPORT_EXPORT",
            target_type="report_pdf_preview",
            target_id=snapshot.id,
            result="SUCCESS",
            detail=f"Generated A4 PDF preview for '{snapshot.title}'",
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{snapshot.id.lower()}-preview.pdf"'
            },
        )
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="PDF preview generation failed") from exc


@router.get("/reports/{report_id}", response_model=ReportSnapshotSchema)
def get_report_endpoint(
    report_id: str,
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return report_service.get_report(db, report_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/reports/{report_id}", response_model=ReportSnapshotSchema)
def rename_report_endpoint(
    report_id: str,
    patch: ReportPatchSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        updated = report_service.rename_report(db, report_id, patch.title)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="REPORT_UPDATE",
            target_type="report_snapshot",
            target_id=report_id,
            result="SUCCESS",
            detail=f"Renamed archived report to '{updated.title}'",
        )
        return updated
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/reports/{report_id}", status_code=204)
def delete_report_endpoint(
    report_id: str,
    confirm: bool = Query(default=False),
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    if not confirm:
        raise HTTPException(
            status_code=400,
            detail="Explicit delete confirmation (?confirm=true) is required",
        )
    try:
        report_service.delete_report(db, report_id)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="REPORT_DELETE",
            target_type="report_snapshot",
            target_id=report_id,
            result="SUCCESS",
            detail="Deleted saved report snapshot",
        )
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return Response(status_code=204)


@router.get("/reports/{report_id}/pdf")
def download_report_pdf_endpoint(
    report_id: str,
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        snapshot = report_service.get_report(db, report_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pdf_bytes = pdf_generator.render_report_pdf(snapshot)
    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="REPORT_EXPORT",
        target_type="report_pdf",
        target_id=report_id,
        result="SUCCESS",
        detail=f"Downloaded archived report PDF '{snapshot.title}'",
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{snapshot.id.lower()}.pdf"'
        },
    )


@router.get("/reports/{report_id}/export")
def export_report_endpoint(
    report_id: str,
    format: str = Query(default="json", pattern="^(json|csv)$"),
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        snapshot = report_service.get_report(db, report_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="REPORT_EXPORT",
        target_type="report_snapshot",
        target_id=report_id,
        result="SUCCESS",
        detail=f"Exported report data ({format.upper()})",
    )

    if format == "csv":
        csv_text = report_service.export_report_csv(snapshot)
        return Response(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{snapshot.id.lower()}-traceability.csv"'
            },
        )
    return snapshot.model_dump()


def _build_sanitized_evidence_package(
    db: Session, snapshot: ReportSnapshotSchema
) -> dict:
    all_exps = storage_service.list_experiments(db)
    selected_exps = [
        e.model_dump() for e in all_exps if e.id in snapshot.sourceExperimentIds
    ]
    all_bms = storage_service.list_benchmark_runs(db, limit=50)
    linked_bm = None
    if snapshot.benchmarkRunId:
        linked_bm = next((b for b in all_bms if b.id == snapshot.benchmarkRunId), None)
    elif all_bms:
        linked_bm = all_bms[0]

    pdf_bytes = pdf_generator.render_report_pdf(snapshot)
    pdf_b64 = base64.b64encode(pdf_bytes).decode("ascii")

    return {
        "packageSchema": "optialign.evidence-package.v1",
        "exportedAtIso": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "applicationVersion": settings.app_version,
        "dataSource": "synthetic_only",
        "disclaimer": (
            "SYNTHETIC SIMULATION — NOT FIELD VALIDATED. Export excludes user accounts, "
            "credentials, session tokens, and personal audit records."
        ),
        "evaluationDefinitions": {
            "baselineMethodA": "Triggers CORRECTION SUGGESTED when relativeBrightnessPct < 55%; NO DATA when stream unavailable.",
            "optialignMethodB": "Label-blind rules evaluating availability, obstruction, cross-channel consistency, brightness >= 15%, and 2D angular offset >= 35 urad.",
            "falseCorrectionRate": "CORRECTION SUGGESTED numerator / valid unobstructed non-shifted cases (excludes unavailable and obstructed observations).",
            "missedSimulatedShiftRate": "Non-correction/non-verify numerator / valid unobstructed shifted cases (>= 35 urad; excludes unavailable and obstructed observations).",
            "incorrectRecommendations": "Method outputs deviating from expected interpretation on available observations.",
            "correctUncertaintyResponses": "Proper INSPECT, VERIFY, or NO DATA responses matched to obstructed, conflicting, or unavailable observations.",
            "excludedObservations": "Frames with observationAvailable == false (unavailable) or obstructionActive == true (obstructed).",
            "unresolvedCases": "Evaluations resulting in INSPECT, VERIFY, or NO DATA across all cases.",
            "uniqueOnlyReporting": "Deduplicates canonical synthetic telemetry frames (independent of caseId/seed) across seeds alongside all-executed counts.",
            "oracleIndependenceAudit": "Method A & B never observe expected labels; however deriveExpectedGroundTruth shares Method B's decision thresholds so exact-label agreement measures rule self-consistency rather than physical ground truth.",
        },
        "benchmarkConfiguration": linked_bm.config if linked_bm else None,
        "comparisonResults": linked_bm.summary if linked_bm else snapshot.comparisonSummary,
        "failureCases": [fc.model_dump() for fc in linked_bm.failureCases]
        if linked_bm
        else snapshot.failureCases,
        "syntheticExperiments": selected_exps,
        "reportSnapshot": snapshot.model_dump(),
        "generatedReportPdfFilename": f"{snapshot.id.lower()}.pdf",
        "generatedReportPdfBase64": pdf_b64,
    }


@router.get("/reports/{report_id}/evidence-package")
def export_report_evidence_package_endpoint(
    report_id: str,
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        snapshot = report_service.get_report(db, report_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    pkg = _build_sanitized_evidence_package(db, snapshot)
    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="EVIDENCE_PACKAGE_EXPORT",
        target_type="evidence_package",
        target_id=report_id,
        result="SUCCESS",
        detail=f"Exported sanitized evidence package for report '{snapshot.title}'",
    )
    return pkg


@router.post("/reports/evidence-package")
def export_preview_evidence_package_endpoint(
    req: ReportGenerateRequestSchema,
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    snapshot = report_service.generate_report_snapshot(
        db, req.model_copy(update={"save": False})
    )
    pkg = _build_sanitized_evidence_package(db, snapshot)
    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="EVIDENCE_PACKAGE_EXPORT",
        target_type="evidence_package",
        target_id=snapshot.id,
        result="SUCCESS",
        detail="Exported sanitized preview evidence package",
    )
    return pkg
