"""Parameterized SQLite repository for ``audit_logs`` (Phase 6)."""

from __future__ import annotations

from dataclasses import dataclass
import sqlite3
from typing import Any, Dict, FrozenSet, List, Optional, Tuple

from backend.api.services.database import SQLiteDatabase

VALID_OPERATION_TYPES: FrozenSet[str] = frozenset({"ENCODE", "DECODE", "FORENSICS"})
VALID_AUDIT_STATUSES: FrozenSet[str] = frozenset(
    {"SUCCESS", "CAPACITY_EXCEEDED", "AUTH_FAILED", "CORRUPT_DATA"}
)


@dataclass(frozen=True)
class AuditLogCreate:
    """Strictly allowlisted metadata payload for inserting into ``audit_logs``."""

    operation_type: str
    image_filename: str
    image_width: int
    image_height: int
    payload_sha256: str
    status: str
    execution_time_ms: float
    raw_payload_bytes: Optional[int] = None
    compressed_payload_bytes: Optional[int] = None
    compression_ratio: Optional[float] = None
    psnr_db: Optional[float] = None
    ssim_score: Optional[float] = None
    mse_score: Optional[float] = None
    chi_square_p_val: Optional[float] = None


@dataclass(frozen=True)
class AuditLogRecord:
    """Typed representation of a persisted ``audit_logs`` row."""

    id: int
    timestamp: str
    operation_type: str
    image_filename: str
    image_width: int
    image_height: int
    raw_payload_bytes: Optional[int]
    compressed_payload_bytes: Optional[int]
    compression_ratio: Optional[float]
    psnr_db: Optional[float]
    ssim_score: Optional[float]
    mse_score: Optional[float]
    chi_square_p_val: Optional[float]
    payload_sha256: str
    status: str
    execution_time_ms: float

    @classmethod
    def from_row(cls, row: sqlite3.Row) -> AuditLogRecord:
        """Maps a ``sqlite3.Row`` to an immutable ``AuditLogRecord``."""
        return cls(
            id=int(row["id"]),
            timestamp=str(row["timestamp"]),
            operation_type=str(row["operation_type"]),
            image_filename=str(row["image_filename"]),
            image_width=int(row["image_width"]),
            image_height=int(row["image_height"]),
            raw_payload_bytes=(
                int(row["raw_payload_bytes"])
                if row["raw_payload_bytes"] is not None
                else None
            ),
            compressed_payload_bytes=(
                int(row["compressed_payload_bytes"])
                if row["compressed_payload_bytes"] is not None
                else None
            ),
            compression_ratio=(
                float(row["compression_ratio"])
                if row["compression_ratio"] is not None
                else None
            ),
            psnr_db=float(row["psnr_db"]) if row["psnr_db"] is not None else None,
            ssim_score=(
                float(row["ssim_score"]) if row["ssim_score"] is not None else None
            ),
            mse_score=(
                float(row["mse_score"]) if row["mse_score"] is not None else None
            ),
            chi_square_p_val=(
                float(row["chi_square_p_val"])
                if row["chi_square_p_val"] is not None
                else None
            ),
            payload_sha256=str(row["payload_sha256"]),
            status=str(row["status"]),
            execution_time_ms=float(row["execution_time_ms"]),
        )

    def to_dict(self) -> Dict[str, Any]:
        """Serializes the audit record into a JSON-compatible dictionary."""
        return {
            "id": self.id,
            "timestamp": self.timestamp,
            "operation_type": self.operation_type,
            "image_filename": self.image_filename,
            "image_width": self.image_width,
            "image_height": self.image_height,
            "raw_payload_bytes": self.raw_payload_bytes,
            "compressed_payload_bytes": self.compressed_payload_bytes,
            "compression_ratio": self.compression_ratio,
            "psnr_db": self.psnr_db,
            "ssim_score": self.ssim_score,
            "mse_score": self.mse_score,
            "chi_square_p_val": self.chi_square_p_val,
            "payload_sha256": self.payload_sha256,
            "status": self.status,
            "execution_time_ms": self.execution_time_ms,
        }


@dataclass(frozen=True)
class AuditLogPage:
    """Paginated result container for ``audit_logs`` queries."""

    items: Tuple[AuditLogRecord, ...]
    total: int
    limit: int
    offset: int


_SELECT_COLUMNS: str = (
    "id, timestamp, operation_type, image_filename, image_width, image_height, "
    "raw_payload_bytes, compressed_payload_bytes, compression_ratio, "
    "psnr_db, ssim_score, mse_score, chi_square_p_val, "
    "payload_sha256, status, execution_time_ms"
)


class AuditRepository:
    """Data-access layer for ``audit_logs`` using strictly parameterized SQL."""

    def __init__(self, database: SQLiteDatabase) -> None:
        self._db = database

    def insert_log(self, entry: AuditLogCreate) -> AuditLogRecord:
        """Inserts one audit metadata record atomically and returns the persisted row."""
        insert_sql = """
            INSERT INTO audit_logs (
                operation_type,
                image_filename,
                image_width,
                image_height,
                raw_payload_bytes,
                compressed_payload_bytes,
                compression_ratio,
                psnr_db,
                ssim_score,
                mse_score,
                chi_square_p_val,
                payload_sha256,
                status,
                execution_time_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """
        params = (
            entry.operation_type,
            entry.image_filename,
            entry.image_width,
            entry.image_height,
            entry.raw_payload_bytes,
            entry.compressed_payload_bytes,
            entry.compression_ratio,
            entry.psnr_db,
            entry.ssim_score,
            entry.mse_score,
            entry.chi_square_p_val,
            entry.payload_sha256,
            entry.status,
            entry.execution_time_ms,
        )

        with self._db.transaction() as conn:
            cursor = conn.execute(insert_sql, params)
            inserted_id = int(cursor.lastrowid)
            row = conn.execute(
                f"SELECT {_SELECT_COLUMNS} FROM audit_logs WHERE id = ?",
                (inserted_id,),
            ).fetchone()

        return AuditLogRecord.from_row(row)

    def get_by_id(self, log_id: int) -> Optional[AuditLogRecord]:
        """Fetches a single audit log row by primary key."""
        with self._db.connection() as conn:
            row = conn.execute(
                f"SELECT {_SELECT_COLUMNS} FROM audit_logs WHERE id = ?",
                (log_id,),
            ).fetchone()
        return AuditLogRecord.from_row(row) if row is not None else None

    @staticmethod
    def _build_where_clause(
        *,
        operation_type: Optional[str],
        status: Optional[str],
    ) -> Tuple[str, List[Any]]:
        """Builds a parameterized WHERE clause for optional audit filters."""
        clauses: List[str] = []
        params: List[Any] = []

        if operation_type is not None:
            clauses.append("operation_type = ?")
            params.append(operation_type)
        if status is not None:
            clauses.append("status = ?")
            params.append(status)

        if not clauses:
            return "", params
        return " WHERE " + " AND ".join(clauses), params

    def count_logs(
        self,
        *,
        operation_type: Optional[str] = None,
        status: Optional[str] = None,
    ) -> int:
        """Counts matching audit rows using parameterized filters."""
        where_sql, params = self._build_where_clause(
            operation_type=operation_type,
            status=status,
        )
        with self._db.connection() as conn:
            row = conn.execute(
                f"SELECT COUNT(*) AS total FROM audit_logs{where_sql}",
                tuple(params),
            ).fetchone()
        return int(row["total"]) if row is not None else 0

    def list_logs(
        self,
        *,
        limit: int = 50,
        offset: int = 0,
        operation_type: Optional[str] = None,
        status: Optional[str] = None,
    ) -> AuditLogPage:
        """Retrieves paginated audit logs ordered newest-first."""
        where_sql, filter_params = self._build_where_clause(
            operation_type=operation_type,
            status=status,
        )
        count_sql = f"SELECT COUNT(*) AS total FROM audit_logs{where_sql}"
        list_sql = (
            f"SELECT {_SELECT_COLUMNS} FROM audit_logs{where_sql} "
            "ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?"
        )

        with self._db.connection() as conn:
            total_row = conn.execute(count_sql, tuple(filter_params)).fetchone()
            total = int(total_row["total"]) if total_row is not None else 0

            rows = conn.execute(
                list_sql,
                tuple(filter_params) + (limit, offset),
            ).fetchall()

        items = tuple(AuditLogRecord.from_row(row) for row in rows)
        return AuditLogPage(items=items, total=total, limit=limit, offset=offset)
