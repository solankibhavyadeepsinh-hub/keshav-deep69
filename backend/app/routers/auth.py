from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..schemas import (
    AuthStatusSchema,
    CreateUserRequestSchema,
    FirstRunSetupSchema,
    LoginRequestSchema,
    SessionAuthResponseSchema,
    UserOutSchema,
)
from ..services import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication & Roles"])


@router.get("/status", response_model=AuthStatusSchema)
def auth_status_endpoint(db: Session = Depends(get_db)):
    return auth_service.get_auth_status(db)


@router.post("/setup", response_model=SessionAuthResponseSchema, status_code=201)
def first_run_setup_endpoint(
    payload: FirstRunSetupSchema,
    db: Session = Depends(get_db),
):
    try:
        return auth_service.setup_first_operator(
            db,
            username=payload.username,
            display_name=payload.displayName,
            password=payload.password,
        )
    except auth_service.AuthConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _extract_client_key(request: Request) -> str:
    if settings.trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            first_ip = forwarded.split(",", 1)[0].strip()
            if first_ip:
                return first_ip[:64]
    return request.client.host if request.client and request.client.host else "local"


@router.post("/login", response_model=SessionAuthResponseSchema)
def login_endpoint(
    payload: LoginRequestSchema,
    request: Request,
    db: Session = Depends(get_db),
):
    client_key = _extract_client_key(request)
    try:
        return auth_service.login_with_credentials(
            db,
            username=payload.username,
            password=payload.password,
            client_key=client_key,
        )
    except auth_service.AuthThrottledError as exc:
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except auth_service.AuthError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@router.post("/logout", status_code=204)
def logout_endpoint(
    authorization: str | None = Header(default=None),
    current_user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    if authorization and " " in authorization:
        raw_token = authorization.split(" ", 1)[1].strip()
        auth_service.revoke_token(db, raw_token, actor=current_user)
    return Response(status_code=204)


@router.get("/me", response_model=UserOutSchema)
def current_user_endpoint(
    current_user: UserOutSchema = Depends(auth_service.require_authenticated),
):
    return current_user


@router.get("/users", response_model=list[UserOutSchema])
def list_users_endpoint(
    _operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    return auth_service.list_users(db)


@router.post("/users", response_model=UserOutSchema, status_code=201)
def create_user_endpoint(
    payload: CreateUserRequestSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        return auth_service.create_user_account(
            db,
            actor=operator,
            username=payload.username,
            display_name=payload.displayName,
            role=payload.role,
            password=payload.password,
        )
    except auth_service.AuthConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
