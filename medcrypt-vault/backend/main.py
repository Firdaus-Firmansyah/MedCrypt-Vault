"""MedCrypt-Vault FastAPI Backend Application Entrypoint.

Exposes RESTful endpoints under canonical ``backend.*`` imports with:
- Explicit, environment-configurable CORS policy
- Versioned ``/api/v1`` routing and backward-compatible ``/health`` endpoint
- Centralized RFC 7807 (``application/problem+json``) exception handling
- FastAPI lifespan-managed SQLite WAL audit ledger initialization & shutdown
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
import sys
from typing import AsyncIterator

# Minimal compatibility guard for legacy invocation from ``medcrypt-vault/backend``
# (e.g. ``cd medcrypt-vault/backend && uvicorn main:app`` or ``python main.py``)
# while preserving ``backend.*`` as the single canonical import namespace.
_VAULT_ROOT = str(Path(__file__).resolve().parent.parent)
if _VAULT_ROOT not in sys.path:
    sys.path.insert(0, _VAULT_ROOT)

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

from backend.api.config import APISettings, get_settings  # noqa: E402
from backend.api.errors import register_exception_handlers  # noqa: E402
from backend.api.middleware import RequestBodySizeLimitMiddleware  # noqa: E402
from backend.api.routes import build_api_v1_router, root_system_router  # noqa: E402
from backend.api.services.artifact_store import ArtifactStore  # noqa: E402
from backend.api.services.audit_repository import AuditRepository  # noqa: E402
from backend.api.services.audit_service import AuditService  # noqa: E402
from backend.api.services.database import SQLiteDatabase  # noqa: E402
from backend.api.services.forensics_service import ForensicsService  # noqa: E402
from backend.api.services.pipeline_service import PipelineService  # noqa: E402


def create_app(settings: APISettings | None = None) -> FastAPI:
    """Creates and configures the MedCrypt-Vault FastAPI application instance."""
    active_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(current_app: FastAPI) -> AsyncIterator[None]:
        database = SQLiteDatabase(
            active_settings.db_path,
            busy_timeout_ms=active_settings.db_busy_timeout_ms,
        )
        database.initialize()
        repository = AuditRepository(database)
        audit_service = AuditService(repository)
        artifact_store = ArtifactStore(
            active_settings.artifacts_dir,
            ttl_seconds=active_settings.artifact_ttl_seconds,
        )
        pipeline_service = PipelineService(
            audit_service=audit_service,
            artifact_store=artifact_store,
        )
        forensics_service = ForensicsService(
            audit_service=audit_service,
            artifact_store=artifact_store,
        )

        current_app.state.settings = active_settings
        current_app.state.db = database
        current_app.state.audit_repository = repository
        current_app.state.audit_service = audit_service
        current_app.state.artifact_store = artifact_store
        current_app.state.pipeline_service = pipeline_service
        current_app.state.forensics_service = forensics_service

        try:
            yield
        finally:
            artifact_store.cleanup_expired()
            database.close()

    application = FastAPI(
        title=active_settings.app_title,
        description=active_settings.app_description,
        version=active_settings.app_version,
        docs_url=active_settings.docs_url,
        redoc_url=active_settings.redoc_url,
        openapi_url=active_settings.openapi_url,
        lifespan=lifespan,
    )

    application.add_middleware(
        RequestBodySizeLimitMiddleware,
        max_body_bytes=active_settings.max_request_body_bytes,
        problem_type_base_uri=active_settings.problem_type_base_uri,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(active_settings.cors_allowed_origins),
        allow_origin_regex=active_settings.cors_allow_origin_regex,
        allow_credentials=active_settings.cors_allow_credentials,
        allow_methods=list(active_settings.cors_allowed_methods),
        allow_headers=list(active_settings.cors_allowed_headers),
        expose_headers=list(active_settings.cors_expose_headers),
    )

    register_exception_handlers(application, active_settings)

    application.include_router(root_system_router)
    application.include_router(build_api_v1_router(active_settings.api_v1_prefix))

    return application


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        app_dir=_VAULT_ROOT,
    )
