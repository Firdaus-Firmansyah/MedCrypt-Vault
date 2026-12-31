"""Automated tests for Phase 6 Stage 2: SQLite WAL & Audit Logging Infrastructure.

Verifies:
- SQLite database initialization and idempotency
- WAL journal mode, busy_timeout, and foreign_keys PRAGMAs
- Table schema & index conformance with docs/DATABASE.md
- Audit metadata persistence for ENCODE, DECODE, and FORENSICS (success & failure)
- Pagination and filtering via AuditService / AuditRepository
- Atomic transaction commit and rollback
- Concurrent multi-threaded read/write access under WAL mode
- Parameterized SQL queries & SQL injection protection
- Sanitized database error handling (direct & RFC 7807 FastAPI handler)
- FastAPI lifespan initialization & graceful shutdown with isolated tmp_path DB
- Zero-Plaintext Storage verification across SQLite .db, .db-wal, and logs
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
import logging
import math
from pathlib import Path
import sqlite3
import time

from fastapi.testclient import TestClient
import pytest

from backend.api.config import APISettings, get_settings
from backend.api.schemas.problem import PROBLEM_JSON_MEDIA_TYPE
from backend.api.services.audit_repository import AuditRepository
from backend.api.services.audit_service import (
    AuditService,
    sanitize_image_filename,
    validate_sha256_hex,
)
from backend.api.services.database import AuditDatabaseError, SQLiteDatabase
from backend.main import create_app


def _sha256_hex(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


# ---------------------------------------------------------------------------
# 1. Initialization, Idempotency, WAL Mode & Schema Conformance
# ---------------------------------------------------------------------------


def test_database_initialization_wal_mode_and_idempotency(tmp_path: Path):
    """Database initializes in WAL mode, sets PRAGMAs, and is idempotent."""
    db_path = tmp_path / "nested" / "medcrypt_audit.db"
    db = SQLiteDatabase(db_path, busy_timeout_ms=4000)

    mode = db.initialize()
    assert mode == "wal"
    assert db.is_initialized is True
    assert db_path.exists()
    assert db.get_journal_mode() == "wal"

    with db.connection() as conn:
        busy = conn.execute("PRAGMA busy_timeout;").fetchone()[0]
        fk = conn.execute("PRAGMA foreign_keys;").fetchone()[0]
        assert int(busy) == 4000
        assert int(fk) == 1

    # Insert one record and call initialize() again — data must survive intact
    service = AuditService(AuditRepository(db))
    inserted = service.record_encode_activity(
        image_filename="chest_xray_512.png",
        image_width=512,
        image_height=512,
        payload_sha256=_sha256_hex(b"synthetic-ehr-idempotent"),
        status="SUCCESS",
        execution_time_ms=12.5,
        raw_payload_bytes=1693,
        compressed_payload_bytes=1201,
        compression_ratio=1.41,
        psnr_db=62.20,
        ssim_score=0.9994,
        mse_score=0.0392,
        chi_square_p_val=0.998,
    )

    second_mode = db.initialize()
    assert second_mode == "wal"
    page = service.get_audit_logs()
    assert page.total == 1
    assert page.items[0].id == inserted.id


def test_schema_tables_columns_types_and_indexes_match_database_md(tmp_path: Path):
    """Tables, column types (including REAL execution_time_ms), and indexes match DATABASE.md."""
    db = SQLiteDatabase(tmp_path / "schema_check.db")
    db.initialize()

    with db.connection() as conn:
        tables = {
            row["name"]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert "audit_logs" in tables
        assert "doctor_sessions" in tables

        audit_cols = {
            row["name"]: row["type"].upper()
            for row in conn.execute("PRAGMA table_info(audit_logs);").fetchall()
        }
        expected_audit_cols = {
            "id": "INTEGER",
            "timestamp": "DATETIME",
            "operation_type": "TEXT",
            "image_filename": "TEXT",
            "image_width": "INTEGER",
            "image_height": "INTEGER",
            "raw_payload_bytes": "INTEGER",
            "compressed_payload_bytes": "INTEGER",
            "compression_ratio": "REAL",
            "psnr_db": "REAL",
            "ssim_score": "REAL",
            "mse_score": "REAL",
            "chi_square_p_val": "REAL",
            "payload_sha256": "TEXT",
            "status": "TEXT",
            "execution_time_ms": "REAL",
        }
        assert audit_cols == expected_audit_cols

        session_cols = {
            row["name"]: row["type"].upper()
            for row in conn.execute("PRAGMA table_info(doctor_sessions);").fetchall()
        }
        expected_session_cols = {
            "session_id": "TEXT",
            "doctor_name": "TEXT",
            "department": "TEXT",
            "login_time": "DATETIME",
            "last_active": "DATETIME",
        }
        assert session_cols == expected_session_cols

        indexes = {
            row["name"]
            for row in conn.execute("PRAGMA index_list(audit_logs);").fetchall()
        }
        assert "idx_audit_timestamp" in indexes
        assert "idx_audit_status" in indexes


def test_db_config_env_variables_and_memory_rejection(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """Database path and busy timeout load from env vars; ':memory:' is rejected."""
    custom_db = tmp_path / "env_audit.db"
    monkeypatch.setenv("MEDCRYPT_DB_PATH", str(custom_db))
    monkeypatch.setenv("MEDCRYPT_DB_BUSY_TIMEOUT_MS", "7500")

    settings = get_settings()
    assert settings.db_path == custom_db
    assert settings.db_busy_timeout_ms == 7500

    monkeypatch.setenv("MEDCRYPT_DB_PATH", ":memory:")
    with pytest.raises(ValueError, match="WAL"):
        get_settings()


# ---------------------------------------------------------------------------
# 2. Insert, Retrieve, Pagination & Filters
# ---------------------------------------------------------------------------


def test_record_encode_extract_forensics_and_retrieve_with_pagination_filters(
    tmp_path: Path,
):
    """Records ENCODE, DECODE, and FORENSICS activities with real timings & filters."""
    db = SQLiteDatabase(tmp_path / "audit_ops.db")
    db.initialize()
    service = AuditService(AuditRepository(db))

    t0 = time.perf_counter()
    digest_1 = _sha256_hex(b"synthetic-ehr-record-1")
    elapsed_1 = (time.perf_counter() - t0) * 1000.0

    rec_encode = service.record_encode_activity(
        image_filename="chest_xray_512.png",
        image_width=512,
        image_height=512,
        payload_sha256=digest_1,
        status="SUCCESS",
        execution_time_ms=elapsed_1,
        raw_payload_bytes=1693,
        compressed_payload_bytes=1201,
        compression_ratio=1.4097,
        psnr_db=62.18,
        ssim_score=0.9994,
        mse_score=0.0394,
        chi_square_p_val=0.9991,
    )
    assert rec_encode.operation_type == "ENCODE"
    assert rec_encode.status == "SUCCESS"
    assert isinstance(rec_encode.execution_time_ms, float)
    assert rec_encode.payload_sha256 == digest_1

    rec_extract_fail = service.record_extract_activity(
        image_filename="stego_chest_512.png",
        image_width=512,
        image_height=512,
        payload_sha256=_sha256_hex(b"synthetic-stego-bytes"),
        status="AUTH_FAILED",
        execution_time_ms=18.25,
    )
    assert rec_extract_fail.operation_type == "DECODE"
    assert rec_extract_fail.status == "AUTH_FAILED"
    assert rec_extract_fail.psnr_db is None

    rec_forensics = service.record_forensics_activity(
        image_filename="stego_chest_512.png",
        image_width=512,
        image_height=512,
        artifact_sha256=_sha256_hex(b"synthetic-forensics-stego"),
        status="SUCCESS",
        execution_time_ms=25.4,
        psnr_db=math.inf,  # identical images -> safely normalized to None
        ssim_score=1.0,
        mse_score=0.0,
        chi_square_p_val=0.884,
    )
    assert rec_forensics.operation_type == "FORENSICS"
    assert rec_forensics.psnr_db is None
    assert rec_forensics.to_dict()["ssim_score"] == 1.0

    rec_cap = service.record_encode_activity(
        image_filename="small_xray.png",
        image_width=128,
        image_height=128,
        payload_sha256=_sha256_hex(b"oversized-synthetic-payload"),
        status="CAPACITY_EXCEEDED",
        execution_time_ms=4.2,
        raw_payload_bytes=50000,
    )
    assert rec_cap.status == "CAPACITY_EXCEEDED"

    # Full page ordered newest-first (id DESC when timestamps are equal)
    all_page = service.get_audit_logs(limit=10, offset=0)
    assert all_page.total == 4
    assert [r.id for r in all_page.items] == [
        rec_cap.id,
        rec_forensics.id,
        rec_extract_fail.id,
        rec_encode.id,
    ]

    # Pagination slice
    page_2 = service.get_audit_logs(limit=2, offset=2)
    assert page_2.total == 4
    assert len(page_2.items) == 2
    assert [r.id for r in page_2.items] == [rec_extract_fail.id, rec_encode.id]

    # Filtering by operation_type and status
    encode_success = service.get_audit_logs(operation_type="ENCODE", status="SUCCESS")
    assert encode_success.total == 1
    assert encode_success.items[0].id == rec_encode.id

    forensics_only = service.get_audit_logs(operation_type="FORENSICS")
    assert forensics_only.total == 1
    assert forensics_only.items[0].id == rec_forensics.id

    # Invalid pagination bounds rejected
    with pytest.raises(ValueError):
        service.get_audit_logs(limit=0)
    with pytest.raises(ValueError):
        service.get_audit_logs(offset=-1)


# ---------------------------------------------------------------------------
# 3. Transactions (Commit & Rollback) and Concurrency
# ---------------------------------------------------------------------------


def test_transaction_commit_and_rollback(tmp_path: Path):
    """Committed transactions persist; failed transactions roll back atomically."""
    db = SQLiteDatabase(tmp_path / "tx_test.db")
    db.initialize()
    repo = AuditRepository(db)

    # Atomic rollback on mid-transaction failure
    with pytest.raises(RuntimeError, match="Simulated failure"):
        with db.transaction() as conn:
            conn.execute(
                """
                INSERT INTO audit_logs (
                    operation_type, image_filename, image_width, image_height,
                    payload_sha256, status, execution_time_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "ENCODE",
                    "rollback_test.png",
                    512,
                    512,
                    _sha256_hex(b"rollback-data"),
                    "SUCCESS",
                    5.0,
                ),
            )
            raise RuntimeError("Simulated failure")

    assert repo.count_logs() == 0

    # Clean commit persists
    with db.transaction() as conn:
        conn.execute(
            """
            INSERT INTO audit_logs (
                operation_type, image_filename, image_width, image_height,
                payload_sha256, status, execution_time_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "DECODE",
                "commit_test.png",
                512,
                512,
                _sha256_hex(b"commit-data"),
                "SUCCESS",
                6.5,
            ),
        )

    assert repo.count_logs() == 1


def test_concurrent_wal_writers_and_readers(tmp_path: Path):
    """Concurrent threads write and read safely under WAL without lock failures."""
    db = SQLiteDatabase(tmp_path / "concurrent_wal.db", busy_timeout_ms=5000)
    db.initialize()
    service = AuditService(AuditRepository(db))

    num_writers = 12
    writes_per_worker = 4

    def writer_task(worker_idx: int) -> int:
        for i in range(writes_per_worker):
            service.record_encode_activity(
                image_filename=f"xray_worker_{worker_idx}_{i}.png",
                image_width=512,
                image_height=512,
                payload_sha256=_sha256_hex(f"synthetic-{worker_idx}-{i}".encode()),
                status="SUCCESS",
                execution_time_ms=1.5 + i,
            )
        return writes_per_worker

    def reader_task() -> int:
        page = service.get_audit_logs(limit=20, offset=0)
        return page.total

    with ThreadPoolExecutor(max_workers=16) as pool:
        writer_futures = [pool.submit(writer_task, idx) for idx in range(num_writers)]
        reader_futures = [pool.submit(reader_task) for _ in range(12)]

        written_total = sum(f.result() for f in writer_futures)
        read_counts = [f.result() for f in reader_futures]

    assert written_total == num_writers * writes_per_worker
    assert all(count >= 0 for count in read_counts)
    assert service.get_audit_logs(limit=100).total == num_writers * writes_per_worker


# ---------------------------------------------------------------------------
# 4. SQL Injection Protection & Database Error Handling
# ---------------------------------------------------------------------------


def test_parameterized_queries_block_sql_injection(tmp_path: Path):
    """SQL injection payloads cannot drop tables or bypass parameterized filters."""
    db = SQLiteDatabase(tmp_path / "sqli_test.db")
    db.initialize()
    repo = AuditRepository(db)
    service = AuditService(repo)

    sqli_filename = "xray'; DROP TABLE audit_logs; --.png"
    record = service.record_encode_activity(
        image_filename=sqli_filename,
        image_width=512,
        image_height=512,
        payload_sha256=_sha256_hex(b"sqli-safe-payload"),
        status="SUCCESS",
        execution_time_ms=3.1,
    )

    # Table still exists and contains the literal string safely
    assert repo.count_logs() == 1
    assert record.image_filename == sqli_filename

    # Injection attempt in service filters is rejected by strict validation
    with pytest.raises(ValueError):
        service.get_audit_logs(status="SUCCESS' OR '1'='1")

    # Even directly at repository layer, parameterized filter returns 0 rows safely
    direct_page = repo.list_logs(status="SUCCESS' OR '1'='1")
    assert direct_page.total == 0
    assert direct_page.items == ()


def test_database_error_handling_direct_and_rfc7807(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """SQLite errors wrap in sanitized AuditDatabaseError and map to RFC 7807 500."""
    # Pointing db_path to an existing directory forces sqlite3 connection error
    bad_db = SQLiteDatabase(tmp_path)
    with pytest.raises(AuditDatabaseError) as exc_info:
        bad_db.initialize()
    assert str(tmp_path) not in str(exc_info.value)

    # Simulated sqlite3.OperationalError inside query
    good_db = SQLiteDatabase(tmp_path / "error_probe.db")
    good_db.initialize()
    repo = AuditRepository(good_db)

    def broken_connect(*args, **kwargs):
        raise sqlite3.OperationalError("SQLITE_SECRET_PATH=/private/ehr.db syntax")

    monkeypatch.setattr(sqlite3, "connect", broken_connect)
    with pytest.raises(AuditDatabaseError) as op_exc:
        repo.count_logs()
    assert "SQLITE_SECRET_PATH" not in str(op_exc.value)

    # FastAPI RFC 7807 mapping for AuditDatabaseError
    monkeypatch.undo()
    settings = APISettings(db_path=tmp_path / "lifespan_err.db")
    probe_app = create_app(settings)

    @probe_app.get("/_probe/db-error")
    async def probe_db_error():
        raise AuditDatabaseError("Internal path /secret/medcrypt_audit.db failed")

    with TestClient(probe_app) as client:
        resp = client.get("/_probe/db-error")

    assert resp.status_code == 500
    assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    body = resp.json()
    assert body["type"] == "https://medcrypt-vault.local/errors/database-error"
    assert body["status"] == 500
    assert body["instance"] == "/_probe/db-error"
    assert "/secret/medcrypt_audit.db" not in resp.text


# ---------------------------------------------------------------------------
# 5. FastAPI Lifespan Integration
# ---------------------------------------------------------------------------


def test_fastapi_lifespan_initializes_wal_db_and_shuts_down_cleanly(tmp_path: Path):
    """FastAPI lifespan initializes isolated SQLite WAL DB and closes cleanly."""
    db_file = tmp_path / "lifespan_audit.db"
    settings = APISettings(db_path=db_file, db_busy_timeout_ms=5000)
    isolated_app = create_app(settings)

    # Database file must not be eagerly created before lifespan startup
    assert not db_file.exists()

    with TestClient(isolated_app) as client:
        assert db_file.exists()
        assert isolated_app.state.db.is_initialized is True
        assert isolated_app.state.db.get_journal_mode() == "wal"
        assert isinstance(isolated_app.state.audit_service, AuditService)

        # Verify health, OpenAPI, Swagger, and RFC 7807 remain intact
        assert client.get("/health").status_code == 200
        assert client.get("/api/v1/system/health").status_code == 200
        assert client.get("/openapi.json").status_code == 200
        assert client.get("/docs").status_code == 200
        assert client.get("/api/v1/nonexistent").headers["content-type"].startswith(
            PROBLEM_JSON_MEDIA_TYPE
        )

        # Record via lifespan-managed AuditService
        isolated_app.state.audit_service.record_encode_activity(
            image_filename="lifespan_xray.png",
            image_width=512,
            image_height=512,
            payload_sha256=_sha256_hex(b"lifespan-synthetic-ehr"),
            status="SUCCESS",
            execution_time_ms=9.5,
        )
        assert isolated_app.state.audit_service.get_audit_logs().total == 1

    # Shutdown completed cleanly
    assert isolated_app.state.db.is_initialized is False


# ---------------------------------------------------------------------------
# 6. Zero-Plaintext Storage Verification (DB, WAL, and Logs)
# ---------------------------------------------------------------------------


def test_zero_plaintext_validation_rejects_raw_ehr_and_secrets():
    """Audit validators reject plaintext/secrets in hash fields and strip paths."""
    with pytest.raises(ValueError):
        validate_sha256_hex("NIK=9999000011112222 Diagnosis=Bronkopneumonia")

    with pytest.raises(ValueError):
        validate_sha256_hex("SyntheticDoctorPassphrase!2026")

    assert sanitize_image_filename("../../secret_dir/chest_xray_512.png") == "chest_xray_512.png"
    assert sanitize_image_filename(r"C:\Patients\Private\xray_01.png") == "xray_01.png"
    assert sanitize_image_filename("   ") == "unknown.png"


def test_no_sensitive_synthetic_data_in_db_wal_or_logs(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
):
    """Inspects raw .db, .db-wal, and logs to verify zero synthetic PHI/secrets."""
    db_file = tmp_path / "zero_plaintext_audit.db"
    db = SQLiteDatabase(db_file)
    db.initialize()
    service = AuditService(AuditRepository(db))

    # Synthetic sensitive data — MUST NEVER appear in DB, WAL, or logs
    synthetic_patient_name = "SYNTHETIC_PATIENT_OMEGA_TEST"
    synthetic_nik = "9999000011112222"
    synthetic_diagnosis = "SYNTHETIC_DIAGNOSIS_BRONCHOPNEUMONIA_X99"
    synthetic_passphrase = "SyntheticDoctorPassphrase!2026"
    synthetic_enc_key = "SYNTHETIC_AES256_KEY_DEADBEEF_0123456789"
    passphrase_hash = _sha256_hex(synthetic_passphrase.encode("utf-8"))

    synthetic_ehr_bytes = (
        f'{{"patient_name":"{synthetic_patient_name}",'
        f'"nik":"{synthetic_nik}",'
        f'"clinical_diagnosis":"{synthetic_diagnosis}"}}'
    ).encode("utf-8")
    ehr_payload_sha256 = _sha256_hex(synthetic_ehr_bytes)

    with caplog.at_level(logging.DEBUG, logger="medcrypt.api"):
        service.record_encode_activity(
            image_filename="synthetic_chest_xray_512.png",
            image_width=512,
            image_height=512,
            payload_sha256=ehr_payload_sha256,
            status="SUCCESS",
            execution_time_ms=14.8,
            raw_payload_bytes=len(synthetic_ehr_bytes),
            compressed_payload_bytes=96,
            compression_ratio=1.52,
            psnr_db=62.10,
            ssim_score=0.9994,
            mse_score=0.04,
            chi_square_p_val=0.995,
        )
        service.record_extract_activity(
            image_filename="synthetic_stego_512.png",
            image_width=512,
            image_height=512,
            payload_sha256=ehr_payload_sha256,
            status="AUTH_FAILED",
            execution_time_ms=11.2,
        )

    # Read raw bytes from main DB file and WAL file (if present before checkpoint)
    wal_file = Path(f"{db_file}-wal")
    raw_disk_bytes = db_file.read_bytes()
    if wal_file.exists():
        raw_disk_bytes += wal_file.read_bytes()

    log_text = "\n".join(record.getMessage() for record in caplog.records)

    forbidden_secrets = (
        synthetic_patient_name,
        synthetic_nik,
        synthetic_diagnosis,
        synthetic_passphrase,
        synthetic_enc_key,
        passphrase_hash,
    )
    for secret in forbidden_secrets:
        assert secret.encode("utf-8") not in raw_disk_bytes
        assert secret not in log_text

    # Confirm the legitimate EHR SHA-256 digest IS stored
    assert ehr_payload_sha256.encode("utf-8") in raw_disk_bytes
    db.close()
