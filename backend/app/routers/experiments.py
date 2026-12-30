from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import (
    DecisionHistoryEntrySchema,
    ExperimentCreateSchema,
    ExperimentFullSchema,
    ExperimentPatchSchema,
    UserOutSchema,
)
from ..services import audit_service, auth_service, storage_service

router = APIRouter(prefix="/experiments", tags=["Experiments"])


@router.get("", response_model=list[ExperimentFullSchema])
def list_experiments_endpoint(
    q: str | None = Query(default=None, max_length=120),
    scenario: str | None = Query(default=None, max_length=64),
    status: str | None = Query(default=None, max_length=32),
    favorite_only: bool = Query(default=False),
    date_from: str | None = Query(default=None, max_length=32),
    date_to: str | None = Query(default=None, max_length=32),
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return storage_service.list_experiments(
            db,
            q=q,
            scenario=scenario,
            status=status,
            favorite_only=favorite_only,
            date_from=date_from,
            date_to=date_to,
        )
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Database read failed") from exc


@router.post("", response_model=ExperimentFullSchema, status_code=201)
def create_experiment_endpoint(
    payload: ExperimentCreateSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        saved = storage_service.create_or_upsert_experiment(db, payload)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="EXPERIMENT_SAVE",
            target_type="experiment",
            target_id=saved.id,
            result="SUCCESS",
            detail=f"Saved synthetic experiment '{saved.name}' ({saved.profile.scenario})",
        )
        return saved
    except storage_service.ConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        audit_service.record_system_error(db, "experiments.create", f"Failed saving experiment: {exc}")
        raise HTTPException(status_code=500, detail="Database write failed") from exc


@router.get("/{experiment_id}", response_model=ExperimentFullSchema)
def get_experiment_endpoint(
    experiment_id: str,
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return storage_service.get_experiment(db, experiment_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Database read failed") from exc


@router.patch("/{experiment_id}", response_model=ExperimentFullSchema)
def update_experiment_endpoint(
    experiment_id: str,
    patch: ExperimentPatchSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        updated = storage_service.update_experiment(db, experiment_id, patch)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="EXPERIMENT_UPDATE",
            target_type="experiment",
            target_id=experiment_id,
            result="SUCCESS",
            detail=f"Updated metadata for '{updated.name}'",
        )
        return updated
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database update failed") from exc


@router.delete("/{experiment_id}", status_code=204)
def delete_experiment_endpoint(
    experiment_id: str,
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
        storage_service.delete_experiment(db, experiment_id)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="EXPERIMENT_DELETE",
            target_type="experiment",
            target_id=experiment_id,
            result="SUCCESS",
            detail="Deleted synthetic experiment from SQLite archive",
        )
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except storage_service.ConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Database delete failed") from exc
    return Response(status_code=204)


@router.get("/{experiment_id}/decisions", response_model=list[DecisionHistoryEntrySchema])
def get_decisions_endpoint(
    experiment_id: str,
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return storage_service.get_decision_history(db, experiment_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Database read failed") from exc


@router.get("/{experiment_id}/export")
def export_experiment_endpoint(
    experiment_id: str,
    format: str = Query(default="json", pattern="^(json|csv)$"),
    user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        exp = storage_service.get_experiment(db, experiment_id)
    except storage_service.NotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    audit_service.record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="EXPERIMENT_EXPORT",
        target_type="experiment",
        target_id=experiment_id,
        result="SUCCESS",
        detail=f"Exported synthetic observations ({format.upper()})",
    )

    if format == "csv":
        csv_text = storage_service.export_experiment_csv(exp)
        return Response(
            content=csv_text,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{exp.id.lower()}-observations.csv"'
            },
        )
    return {
        "schema": "optialign.synthetic.experiment.v5",
        "dataSource": "synthetic_only",
        "experiment": exp.model_dump(),
    }
