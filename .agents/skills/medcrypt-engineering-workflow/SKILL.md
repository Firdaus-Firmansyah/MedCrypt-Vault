---
name: medcrypt-engineering-workflow
description: >-
  Use when starting work on any MedCrypt-Vault phase, onboarding to the monorepo structure,
  checking folder boundaries, or planning clean-architecture changes across backend and frontend.
---

# MedCrypt-Vault Engineering Workflow

Follow the project's clean-architecture and educational pure-algorithm standards before editing code:

1. Read the relevant reference guides as needed:
   - Workflow & TDD rules: [engineering-workflow.md](../../../skills/engineering-workflow.md)
   - Architecture & inspectable algorithms: [codebase-understanding.md](../../../skills/codebase-understanding.md)
   - Monorepo layout: [directories.md](../../../skills/directories.md)
2. Keep `medcrypt-vault/backend/core/` strictly pure (zero FastAPI, SQLite, or UI imports).
3. Raise explicit domain exceptions from `backend/core/exceptions.py` instead of returning `None` or `False`.
4. Verify backend changes with `python -m pytest tests -v` inside `medcrypt-vault/backend`.
