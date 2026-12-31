"""HTTP integration tests for Phase 6 Stage 8: Audit Logs REST API Endpoint.

Verifies:
- ``GET /api/v1/audit/logs`` accessible with ``AuditLogsResponseSchema``
- Valid empty response when no activities exist yet
- End-to-end presence of ENCODE, DECODE, and FORENSICS activities (plus PSNR null)
- Default and custom pagination, offset beyond total, and accurate filtered ``total``
- Filtering by ``operation_type``, ``status``, and combined filters
- Deterministic newest-first ordering with ``id DESC`` tie-breaker on equal timestamps
- Invalid limit, offset, operation_type, and status -> RFC 7807 422
- SQL injection attempts safely rejected without impacting the table
- ``Cache-Control: no-store``, ``Pragma: no-cache``, ``X-Content-Type-Options: nosniff``
- Sanitized RFC 7807 500 on simulated SQLite database failure (no path/SQL/traceback leak)
- Reading audit logs creates zero new rows (no self-auditing / no duplication)
- Zero leakage of synthetic EHR, passphrases, or original client filenames
- Swagger UI and OpenAPI schema compatibility
"""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from backend.api.config import APISettings
from backend.api.schemas import (
    AuditLogsResponseSchema,
    PROBLEM_JSON_MEDIA_TYPE,
)
from backend.api.services.database import AuditDatabaseError
from backend.main import create_app


def _make_synthetic_png_bytes(width: int = 128, height: int = 128, *, seed: int = 41) -> bytes:
    rng = np.random.default_rng(seed)
    arr = rng.integers(30, 220, size=(height, width), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="L").save(buf, format="PNG")
    return buf.getvalue()


def _build_isolated_app(tmp_path: Path):
    settings = APISettings(
        db_path=tmp_path / "stage8_audit.db",
        artifacts_dir=tmp_path / "stage8_artifacts",
    )
    return create_app(settings)


# ---------------------------------------------------------------------------
# 1. Empty Database, OpenAPI/Swagger & Full Multi-Operation Audit Retrieval
# ---------------------------------------------------------------------------


def test_audit_logs_empty_state_and_openapi_swagger(tmp_path: Path):
    """Empty DB returns valid paginated response; OpenAPI & Swagger document query params."""
    app = _build_isolated_app(tmp_path)

    with TestClient(app) as client:
        openapi = client.get("/openapi.json").json()
        assert "/api/v1/audit/logs" in openapi["paths"]
        get_op = openapi["paths"]["/api/v1/audit/logs"]["get"]
        param_names = {p["name"] for p in get_op["parameters"]}
        assert {"limit", "offset", "operation_type", "status"}.issubset(param_names)
        assert client.get("/docs").status_code == 200

        resp = client.get("/api/v1/audit/logs")
        assert resp.status_code == 200
        assert resp.headers["cache-control"] == "no-store"
        assert resp.headers["pragma"] == "no-cache"
        assert resp.headers["x-content-type-options"] == "nosniff"

        parsed = AuditLogsResponseSchema(**resp.json())
        assert parsed.status == "success"
        assert parsed.total == 0
        assert parsed.limit == 50
        assert parsed.offset == 0
        assert parsed.items == []


def test_audit_logs_captures_encode_decode_forensics_pagination_filters_and_privacy(
    tmp_path: Path,
):
    """Captures real ENCODE/DECODE/FORENSICS HTTP runs, pagination, filters, & zero PHI leaks."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)
    tiny_cover = _make_synthetic_png_bytes(64, 64, seed=42)

    secret_name = "SYNTHETIC_AUDIT_PATIENT_ZERO"
    secret_nik = "9999333322221111"
    secret_diag = "SYNTHETIC_AUDIT_DIAGNOSIS"
    secret_pass = "SyntheticAuditPass!2026"
    ehr_text = json.dumps(
        {
            "patient_name": secret_name,
            "nik": secret_nik,
            "clinical_diagnosis": secret_diag,
        }
    )
    ehr_sha256 = hashlib.sha256(ehr_text.encode("utf-8")).hexdigest()

    with TestClient(app) as client:
        # 1. ENCODE SUCCESS
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": (f"{secret_name}_xray.png", cover_bytes, "image/png")},
            data={"ehr_payload": ehr_text, "passphrase": secret_pass},
        )
        assert enc_resp.status_code == 200
        stego_bytes = client.get(enc_resp.json()["data"]["stego_image_url"]).content

        # 2. DECODE SUCCESS
        ext_resp = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": (f"{secret_name}_stego.png", stego_bytes, "image/png")},
            data={"passphrase": secret_pass},
        )
        assert ext_resp.status_code == 200

        # 3. FORENSICS SUCCESS (identical images -> PSNR null)
        forn_resp = client.post(
            "/api/v1/forensics/compare",
            files={
                "cover_image": (f"{secret_name}_c.png", cover_bytes, "image/png"),
                "stego_image": (f"{secret_name}_s.png", cover_bytes, "image/png"),
            },
        )
        assert forn_resp.status_code == 200

        # 4. ENCODE CAPACITY_EXCEEDED
        rng = np.random.default_rng(55)
        blob = "".join(chr(65 + int(x)) for x in rng.integers(0, 26, size=1200))
        cap_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("tiny.png", tiny_cover, "image/png")},
            data={
                "ehr_payload": json.dumps({"id": "SYN-CAP", "blob": blob}),
                "passphrase": secret_pass,
            },
        )
        assert cap_resp.status_code == 413

        # Fetch full audit logs twice — reading must NOT add new rows (no self-auditing)
        first_fetch = client.get("/api/v1/audit/logs")
        second_fetch = client.get("/api/v1/audit/logs")
        assert first_fetch.status_code == 200
        assert second_fetch.status_code == 200

        parsed_all = AuditLogsResponseSchema(**second_fetch.json())
        assert parsed_all.total == 4
        assert len(parsed_all.items) == 4
        # Deterministic newest-first ordering (id DESC tie-breaker on same timestamp)
        ids = [item.id for item in parsed_all.items]
        assert ids == sorted(ids, reverse=True)
        assert [item.operation_type for item in parsed_all.items] == [
            "ENCODE",
            "FORENSICS",
            "DECODE",
            "ENCODE",
        ]
        # Verify PSNR infinity normalized to None on identical-image FORENSICS row
        forensics_item = parsed_all.items[1]
        assert forensics_item.psnr_db is None
        assert forensics_item.payload_sha256 == hashlib.sha256(cover_bytes).hexdigest()
        # Verify ENCODE & DECODE SUCCESS share verified EHR payload SHA-256
        assert parsed_all.items[2].payload_sha256 == ehr_sha256
        assert parsed_all.items[3].payload_sha256 == ehr_sha256

        # Pagination: limit=2, offset=0 and offset=2
        page_1 = AuditLogsResponseSchema(**client.get("/api/v1/audit/logs?limit=2&offset=0").json())
        page_2 = AuditLogsResponseSchema(**client.get("/api/v1/audit/logs?limit=2&offset=2").json())
        assert page_1.total == 4 and len(page_1.items) == 2
        assert page_2.total == 4 and len(page_2.items) == 2
        assert [i.id for i in page_1.items] + [i.id for i in page_2.items] == ids

        # Offset beyond total -> accurate total, empty items
        beyond = AuditLogsResponseSchema(**client.get("/api/v1/audit/logs?limit=10&offset=50").json())
        assert beyond.total == 4
        assert beyond.items == []

        # Filter by operation_type
        only_encode = AuditLogsResponseSchema(
            **client.get("/api/v1/audit/logs?operation_type=ENCODE&limit=1").json()
        )
        assert only_encode.total == 2  # total reflects filter BEFORE limit=1 pagination
        assert len(only_encode.items) == 1
        assert only_encode.items[0].operation_type == "ENCODE"

        # Filter by status
        only_cap = AuditLogsResponseSchema(
            **client.get("/api/v1/audit/logs?status=CAPACITY_EXCEEDED").json()
        )
        assert only_cap.total == 1
        assert only_cap.items[0].status == "CAPACITY_EXCEEDED"

        # Combined filters (operation_type + status)
        combo = AuditLogsResponseSchema(
            **client.get("/api/v1/audit/logs?operation_type=ENCODE&status=SUCCESS").json()
        )
        assert combo.total == 1
        assert combo.items[0].operation_type == "ENCODE"
        assert combo.items[0].status == "SUCCESS"

        # Zero sensitive leakage in audit response
        for secret in (secret_name, secret_nik, secret_diag, secret_pass):
            assert secret not in second_fetch.text


# ---------------------------------------------------------------------------
# 2. Deterministic Ordering with Equal Timestamps
# ---------------------------------------------------------------------------


def test_audit_logs_deterministic_tie_breaker_on_identical_timestamps(tmp_path: Path):
    """Rows sharing an identical timestamp are deterministically ordered by id DESC."""
    app = _build_isolated_app(tmp_path)

    with TestClient(app) as client:
        fixed_ts = "2026-12-31 12:00:00"
        with app.state.db.transaction() as conn:
            for idx in range(1, 5):
                conn.execute(
                    """
                    INSERT INTO audit_logs (
                        timestamp, operation_type, image_filename, image_width,
                        image_height, payload_sha256, status, execution_time_ms
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        fixed_ts,
                        "ENCODE",
                        f"cover_20261231T120000Z_00000000000{idx}.png",
                        512,
                        512,
                        hashlib.sha256(f"tie-{idx}".encode()).hexdigest(),
                        "SUCCESS",
                        float(idx),
                    ),
                )

        resp = client.get("/api/v1/audit/logs?limit=10")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert [item["id"] for item in items] == [4, 3, 2, 1]
        assert all(item["timestamp"] == fixed_ts for item in items)


# ---------------------------------------------------------------------------
# 3. Invalid Query Parameters, SQL Injection Protection & DB Failure Handling
# ---------------------------------------------------------------------------


def test_audit_logs_invalid_params_sqli_and_sanitized_db_failure(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """Rejects invalid pagination/filters & SQLi with RFC 7807 422; sanitizes DB 500."""
    app = _build_isolated_app(tmp_path)

    with TestClient(app) as client:
        # Insert 1 baseline record to verify SQLi cannot drop or modify it
        app.state.audit_service.record_encode_activity(
            image_filename="cover_20261231T120000Z_aaaaaaaaaaaa.png",
            image_width=512,
            image_height=512,
            payload_sha256=hashlib.sha256(b"sqli-guard").hexdigest(),
            status="SUCCESS",
            execution_time_ms=5.0,
        )

        # Invalid limit, offset, operation_type, status, and SQL injection payloads -> RFC 7807 422
        invalid_queries = (
            "limit=0",
            "limit=-5",
            "limit=201",
            "limit=abc",
            "offset=-1",
            "offset=xyz",
            "operation_type=DELETE",
            "status=UNKNOWN",
            "operation_type=ENCODE' OR '1'='1",
            "status=SUCCESS; DROP TABLE audit_logs; --",
            "limit=10; DROP TABLE audit_logs",
        )
        for qs in invalid_queries:
            resp = client.get(f"/api/v1/audit/logs?{qs}")
            assert resp.status_code == 422, f"Expected 422 for ?{qs}, got {resp.status_code}"
            assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
            assert resp.headers["cache-control"] == "no-store"
            assert resp.json()["type"] == "https://medcrypt-vault.local/errors/validation-error"

        # Table remains completely intact after SQLi attempts
        ok_resp = client.get("/api/v1/audit/logs")
        assert ok_resp.status_code == 200
        assert ok_resp.json()["total"] == 1

        # Simulated DB failure -> sanitized RFC 7807 500 (no DB path, SQL, or stack trace)
        def broken_audit(*args, **kwargs):
            raise AuditDatabaseError(
                f"SQLite failed at {tmp_path / 'stage8_audit.db'}: SELECT * FROM audit_logs"
            )

        monkeypatch.setattr(app.state.audit_service, "get_audit_logs", broken_audit)
        err_resp = client.get("/api/v1/audit/logs")
        assert err_resp.status_code == 500
        assert err_resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert err_resp.headers["cache-control"] == "no-store"
        body = err_resp.json()
        assert body["type"] == "https://medcrypt-vault.local/errors/database-error"
        assert body["status"] == 500
        assert body["instance"] == "/api/v1/audit/logs"
        assert "stage8_audit.db" not in err_resp.text
        assert "SELECT * FROM audit_logs" not in err_resp.text
        assert "Traceback" not in err_resp.text
