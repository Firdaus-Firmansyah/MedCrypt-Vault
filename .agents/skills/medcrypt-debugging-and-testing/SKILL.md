---
name: medcrypt-debugging-and-testing
description: >-
  Use when diagnosing bugs (e.g., BER > 0%, InvalidTag, missing MCVT header, IDWT clipping issues)
  or writing unit, integration, and end-to-end tests for MedCrypt-Vault (Phases 3-8).
---

# MedCrypt-Vault Debugging & Testing

Debug systematically from root cause and protect every pipeline stage with tests:

1. Read the detailed guides as needed:
   - Root-cause debugging: [systematic-debugging.md](../../../skills/code-quality-and-testing/systematic-debugging.md)
   - Testing pyramid & QA thresholds: [webapp-testing.md](../../../skills/code-quality-and-testing/webapp-testing.md)
2. Isolate pipeline boundaries (LZ77 → Huffman → AES-GCM → Frame 90B → DWT QIM → IDWT → Extract) before patching code.
3. Add a regression test whenever fixing a bug.
4. Run `cd medcrypt-vault/backend && python -m pytest tests -v` and `cd medcrypt-vault/frontend && npm run build` to verify fixes.
