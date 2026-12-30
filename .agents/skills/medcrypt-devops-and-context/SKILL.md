---
name: medcrypt-devops-and-context
description: >-
  Use when coordinating team Git branches/PRs, running local services with run_system.py, configuring
  CI or Vercel preview, or optimizing AI context/token usage on MedCrypt-Vault.
---

# MedCrypt-Vault DevOps & Context Efficiency

Keep team collaboration smooth and AI context focused:

1. Read the detailed guides as needed:
   - Git workflow, CI & deployment: [deployment-and-ci.md](../../../skills/devops-and-automation/deployment-and-ci.md)
   - Memory, context & token discipline: [context-and-cost.md](../../../skills/memory-context-and-tokens/context-and-cost.md)
2. Work on feature branches (`feat/security`, `feat/stego`, `feat/forensics`, `feat/api-ui`) and use Conventional Commits.
3. Pass `pytest tests -v` and `npm run build` before merging to `main`.
4. Never commit `node_modules/`, `dist/`, `.env`, SQLite WAL files, or real patient data.
5. Attach only files relevant to the active phase and persist decisions in `README.md` or `docs/`.
