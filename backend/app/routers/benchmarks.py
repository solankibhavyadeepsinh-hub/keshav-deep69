from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import (
    BenchmarkCreateSchema,
    BenchmarkOutSchema,
    BenchmarkPdfRequestSchema,
    UserOutSchema,
)
from ..services import audit_service, auth_service, pdf_generator, storage_service

router = APIRouter(prefix="/benchmarks", tags=["Benchmarks"])


@router.post("", response_model=BenchmarkOutSchema, status_code=201)
def save_benchmark_endpoint(
    payload: BenchmarkCreateSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        saved = storage_service.save_benchmark_run(db, payload)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="BENCHMARK_SAVE",
            target_type="benchmark_run",
            target_id=saved.id,
            result="SUCCESS",
            detail=f"Persisted synthetic benchmark ({saved.mode}, seed={saved.seed})",
        )
        return saved
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to persist benchmark run") from exc


@router.get("", response_model=list[BenchmarkOutSchema])
def list_benchmarks_endpoint(
    limit: int = Query(default=25, ge=1, le=100),
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return storage_service.list_benchmark_runs(db, limit=limit)
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Failed to read benchmark history") from exc


@router.post("/pdf")
def export_benchmark_pdf_endpoint(
    payload: BenchmarkPdfRequestSchema,
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    pdf_bytes = pdf_generator.render_benchmark_pdf(payload)
    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="BENCHMARK_EXPORT",
        target_type="benchmark_pdf",
        target_id=payload.runId,
        result="SUCCESS",
        detail=f"Exported benchmark PDF ({payload.mode}, seeds={payload.seedCount}, cases={payload.sampleSize})",
    )
    safe_name = "".join(ch if ch.isalnum() or ch in ("-", "_") else "-" for ch in payload.runId.lower())
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.pdf"'
        },
    )
