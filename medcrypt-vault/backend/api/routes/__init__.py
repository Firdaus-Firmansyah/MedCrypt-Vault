"""API Routes Package — aggregates versioned routers under ``/api/v1``."""

from __future__ import annotations

from fastapi import APIRouter

from backend.api.routes.audit import audit_router
from backend.api.routes.forensics import forensics_router
from backend.api.routes.pipeline import pipeline_router
from backend.api.routes.system import root_system_router, v1_system_router


def build_api_v1_router(prefix: str = "/api/v1") -> APIRouter:
    """Creates the versioned ``/api/v1`` router aggregating sub-routers."""
    router = APIRouter(prefix=prefix)
    router.include_router(v1_system_router)
    router.include_router(pipeline_router)
    router.include_router(forensics_router)
    router.include_router(audit_router)
    return router


__all__ = [
    "audit_router",
    "build_api_v1_router",
    "forensics_router",
    "pipeline_router",
    "root_system_router",
    "v1_system_router",
]
