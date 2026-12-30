---
name: medcrypt-fastapi-sqlite
description: >-
  Use when implementing MedCrypt-Vault FastAPI routes, Pydantic v2 schemas, multipart image
  upload/download endpoints, RFC 7807 error mapping, or SQLite WAL audit_logs storage (Phase 6).
---

# MedCrypt-Vault FastAPI & SQLite WAL

Follow these steps when building the backend service layer in `medcrypt-vault/backend/api/`:

1. Read the detailed contract guide: [fastapi-and-sqlite.md](../../../skills/backend-and-apis/fastapi-and-sqlite.md) plus `docs/API.md` and `docs/DATABASE.md`.
2. Keep routes thin under `api/routes/`, schemas in `api/schemas/`, and orchestration in `api/services/`.
3. Map domain exceptions (`CapacityExceededError`, `AuthenticationFailedError`, `CorruptFrameHeaderError`, `InvalidImageFormatError`) to RFC 7807 responses.
4. Enforce Zero-Plaintext storage in SQLite WAL (`audit_logs` stores metadata/hashes only — never patient PHI or passphrases).
5. Verify with `TestClient` integration tests and `python -m pytest tests -v`.
