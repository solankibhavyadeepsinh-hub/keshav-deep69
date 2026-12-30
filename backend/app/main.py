from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import settings, validate_hosted_configuration
from .database import SessionLocal, init_db
from .routers import auth, benchmarks, experiments, reports, system
from .services import auth_service


@asynccontextmanager
async def lifespan(_app: FastAPI):
    validate_hosted_configuration(settings)
    init_db()
    with SessionLocal() as db:
        auth_service.provision_bootstrap_operator_if_configured(db)
    yield


def create_app() -> FastAPI:
    hosted = settings.is_hosted
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "FastAPI persistence API supporting local SQLite and managed PostgreSQL "
            "for OptiAlign synthetic optical alignment research."
        ),
        docs_url=None if hosted else "/docs",
        redoc_url=None if hosted else "/redoc",
        openapi_url=None if hosted else "/openapi.json",
        lifespan=lifespan,
    )

    @application.middleware("http")
    async def add_security_and_cache_headers(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith(settings.api_prefix):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    application.include_router(system.router, prefix=settings.api_prefix)
    application.include_router(auth.router, prefix=settings.api_prefix)
    application.include_router(experiments.router, prefix=settings.api_prefix)
    application.include_router(benchmarks.router, prefix=settings.api_prefix)
    application.include_router(reports.router, prefix=settings.api_prefix)

    return application


app = create_app()
