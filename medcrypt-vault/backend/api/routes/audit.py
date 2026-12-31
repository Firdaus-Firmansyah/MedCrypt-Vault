"""REST API route for Local Forensic Audit Logs (Phase 6 Stage 8).

Implements ``GET /api/v1/audit/logs`` backed by ``AuditService`` and
parameterized SQLite WAL queries via ``AuditRepository``.

Contract & Security Notes:
- Returns a paginated ``AuditLogsResponseSchema`` object
  (``{status, total, limit, offset, items}``) rather than a bare array from
  initial ``docs/API.md`` so frontend tables can render pagination cleanly.
- Semantic distinction of ``payload_sha256``:
  - ``ENCODE`` & ``DECODE`` (``SUCCESS``): 64-char hex SHA-256 of EHR payload bytes.
  - ``FORENSICS``: 64-char hex SHA-256 of the analyzed stego image artifact.
- Incomplete audit trail notice: failed ``DECODE`` events (``AUTH_FAILED`` and
  ``CORRUPT_DATA``) are NOT yet persisted in SQLite while the controlled
  nullable ``payload_sha256`` migration awaits team approval (no fake hashes
  are inserted).
- Sensitive metadata & local prototype notice: audit logs are sensitive
  operational metadata. This local prototype relies on ``127.0.0.1`` isolation
  and ``Cache-Control: no-store``; user authentication and RBAC are NOT yet
  implemented.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from backend.api.schemas import (
    AuditLogsQuerySchema,
    AuditLogsResponseSchema,
    AuditOperationType,
    AuditStatusType,
    ProblemDetailSchema,
)
from backend.api.services.audit_service import AuditService, DEFAULT_LIMIT, MAX_LIMIT

audit_router = APIRouter()

AUDIT_ERROR_RESPONSES: Dict[int | str, Dict[str, Any]] = {
    422: {
        "model": ProblemDetailSchema,
        "description": "Invalid pagination or filter query parameter (RFC 7807).",
    },
    500: {
        "model": ProblemDetailSchema,
        "description": "Sanitized audit database error (RFC 7807).",
    },
}


@audit_router.get(
    "/audit/logs",
    response_model=AuditLogsResponseSchema,
    responses=AUDIT_ERROR_RESPONSES,
    tags=["Audit"],
    summary="Retrieve Paginated Zero-Plaintext Forensic Audit Logs",
)
async def get_audit_logs_endpoint(
    request: Request,
    response: Response,
    limit: int = Query(
        default=DEFAULT_LIMIT,
        ge=1,
        le=MAX_LIMIT,
        description=f"Maximum number of audit records to return (1..{MAX_LIMIT}, default {DEFAULT_LIMIT}).",
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Number of records to skip before returning results (default 0).",
    ),
    operation_type: Optional[AuditOperationType] = Query(
        default=None,
        description="Optional filter by operation type: ENCODE, DECODE, or FORENSICS.",
    ),
    status: Optional[AuditStatusType] = Query(
        default=None,
        description="Optional filter by status: SUCCESS, CAPACITY_EXCEEDED, AUTH_FAILED, or CORRUPT_DATA.",
    ),
) -> AuditLogsResponseSchema:
    """Returns paginated and filtered Zero-Plaintext audit metadata newest-first."""
    query = AuditLogsQuerySchema(
        limit=limit,
        offset=offset,
        operation_type=operation_type,
        status=status,
    )
    audit_service: AuditService = request.app.state.audit_service

    # Offload SQLite WAL read to threadpool so asyncio event loop stays non-blocking
    page = await run_in_threadpool(
        audit_service.get_audit_logs,
        limit=query.limit,
        offset=query.offset,
        operation_type=query.operation_type,
        status=query.status,
    )

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return AuditLogsResponseSchema.from_page(page)
