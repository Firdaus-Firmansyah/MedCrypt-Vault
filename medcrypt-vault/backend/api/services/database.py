"""SQLite WAL database infrastructure for MedCrypt-Vault audit logging (Phase 6).

Implements the local forensic audit ledger schema defined in ``docs/DATABASE.md``
using Python's standard library ``sqlite3`` module:
- Per-operation short-lived connections (no unsafe shared global connection)
- Explicit WAL mode (``PRAGMA journal_mode=WAL``) verified at initialization
- Configurable ``busy_timeout`` and ``BEGIN IMMEDIATE`` write transactions
- Idempotent DDL initialization for ``audit_logs`` and ``doctor_sessions``
- Safe passive WAL checkpointing on application shutdown

Note: SQLite WAL is a concurrency and durability journaling mechanism, not
database encryption. Privacy is enforced by storing metadata/hashes only
(Zero-Plaintext Storage).
"""

from __future__ import annotations

from contextlib import contextmanager
import logging
from pathlib import Path
import sqlite3
from typing import Iterator

logger = logging.getLogger("medcrypt.api.database")

SCHEMA_DDL_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        operation_type TEXT NOT NULL CHECK(operation_type IN ('ENCODE', 'DECODE', 'FORENSICS')),
        image_filename TEXT NOT NULL,
        image_width INTEGER NOT NULL,
        image_height INTEGER NOT NULL,
        raw_payload_bytes INTEGER,
        compressed_payload_bytes INTEGER,
        compression_ratio REAL,
        psnr_db REAL,
        ssim_score REAL,
        mse_score REAL,
        chi_square_p_val REAL,
        payload_sha256 TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('SUCCESS', 'CAPACITY_EXCEEDED', 'AUTH_FAILED', 'CORRUPT_DATA')),
        execution_time_ms REAL NOT NULL
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_audit_status ON audit_logs(status)
    """,
    """
    CREATE TABLE IF NOT EXISTS doctor_sessions (
        session_id TEXT PRIMARY KEY,
        doctor_name TEXT NOT NULL,
        department TEXT NOT NULL DEFAULT 'Radiology',
        login_time DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_active DATETIME DEFAULT CURRENT_TIMESTAMP
    )
    """,
)


class AuditDatabaseError(Exception):
    """Sanitized exception raised when SQLite audit persistence fails.

    Never exposes raw SQL text, database file paths, or sensitive input values.
    """

    def __init__(self, message: str = "Audit database operation failed.") -> None:
        super().__init__(message)
        self.message = message


class SQLiteDatabase:
    """Thread-safe SQLite WAL manager using per-operation connections."""

    def __init__(
        self,
        db_path: Path | str,
        *,
        busy_timeout_ms: int = 5000,
    ) -> None:
        if isinstance(busy_timeout_ms, bool) or busy_timeout_ms <= 0:
            raise ValueError("busy_timeout_ms must be a positive integer.")

        resolved = Path(db_path).expanduser()
        if str(resolved) == ":memory:":
            raise ValueError(
                "Persistent file path is required for SQLite WAL mode."
            )

        self._db_path: Path = resolved
        self._busy_timeout_ms: int = int(busy_timeout_ms)
        self._initialized: bool = False

    @property
    def db_path(self) -> Path:
        """Returns the configured SQLite database file path."""
        return self._db_path

    @property
    def busy_timeout_ms(self) -> int:
        """Returns the configured SQLite busy timeout in milliseconds."""
        return self._busy_timeout_ms

    @property
    def is_initialized(self) -> bool:
        """Indicates whether ``initialize()`` has completed successfully."""
        return self._initialized

    def _connect(self, *, isolation_level: str | None = "") -> sqlite3.Connection:
        """Opens a new per-operation SQLite connection with required PRAGMAs."""
        try:
            conn = sqlite3.connect(
                str(self._db_path),
                timeout=self._busy_timeout_ms / 1000.0,
                isolation_level=isolation_level,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON;")
            conn.execute(f"PRAGMA busy_timeout = {self._busy_timeout_ms};")
            conn.execute("PRAGMA synchronous = NORMAL;")
            return conn
        except sqlite3.Error as exc:
            logger.error(
                "SQLite connection error: type=%s",
                type(exc).__name__,
            )
            raise AuditDatabaseError("Unable to connect to the audit database.") from exc

    def initialize(self) -> str:
        """Idempotently initializes the database directory, WAL mode, and schema.

        Returns:
            str: Active SQLite journal mode verified after configuration (``"wal"``).

        Raises:
            AuditDatabaseError: If directory creation, WAL verification, or DDL fails.
        """
        try:
            self._db_path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            logger.error(
                "Audit database directory initialization failed: type=%s",
                type(exc).__name__,
            )
            raise AuditDatabaseError(
                "Unable to prepare storage directory for the audit database."
            ) from exc

        conn: sqlite3.Connection | None = None
        try:
            conn = self._connect(isolation_level=None)
            row = conn.execute("PRAGMA journal_mode = WAL;").fetchone()
            active_mode = str(row[0]).strip().lower() if row else ""
            if active_mode != "wal":
                raise AuditDatabaseError(
                    "SQLite WAL journal mode could not be verified."
                )

            conn.execute("BEGIN IMMEDIATE;")
            try:
                for statement in SCHEMA_DDL_STATEMENTS:
                    conn.execute(statement)
                conn.execute("COMMIT;")
            except Exception:
                if conn.in_transaction:
                    conn.execute("ROLLBACK;")
                raise

            self._initialized = True
            return active_mode
        except AuditDatabaseError:
            raise
        except sqlite3.Error as exc:
            logger.error(
                "SQLite schema initialization error: type=%s",
                type(exc).__name__,
            )
            raise AuditDatabaseError("Audit database initialization failed.") from exc
        finally:
            if conn is not None:
                conn.close()

    def get_journal_mode(self) -> str:
        """Returns the currently active SQLite ``journal_mode``."""
        with self.connection() as conn:
            row = conn.execute("PRAGMA journal_mode;").fetchone()
            return str(row[0]).strip().lower() if row else ""

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        """Provides a short-lived SQLite connection for read operations."""
        conn = self._connect(isolation_level="")
        try:
            yield conn
        except sqlite3.Error as exc:
            logger.error(
                "SQLite read operation error: type=%s",
                type(exc).__name__,
            )
            raise AuditDatabaseError("Audit database read operation failed.") from exc
        finally:
            conn.close()

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """Provides an atomic ``BEGIN IMMEDIATE`` write transaction.

        Commits automatically on clean exit, rolls back on any error, and always
        closes the connection.
        """
        conn = self._connect(isolation_level=None)
        try:
            conn.execute("BEGIN IMMEDIATE;")
            yield conn
            if conn.in_transaction:
                conn.execute("COMMIT;")
        except AuditDatabaseError:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        except sqlite3.Error as exc:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            logger.error(
                "SQLite write transaction error: type=%s",
                type(exc).__name__,
            )
            raise AuditDatabaseError("Audit database write transaction failed.") from exc
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def checkpoint(self) -> None:
        """Runs a non-blocking passive WAL checkpoint if the database exists."""
        if not self._db_path.exists():
            return
        conn: sqlite3.Connection | None = None
        try:
            conn = self._connect(isolation_level=None)
            conn.execute("PRAGMA wal_checkpoint(PASSIVE);")
        except sqlite3.Error as exc:
            logger.warning(
                "SQLite WAL checkpoint skipped due to error: type=%s",
                type(exc).__name__,
            )
        finally:
            if conn is not None:
                conn.close()

    def close(self) -> None:
        """Performs graceful shutdown cleanup (passive WAL checkpoint)."""
        if self._initialized:
            self.checkpoint()
            self._initialized = False
