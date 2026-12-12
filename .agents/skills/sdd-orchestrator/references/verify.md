# Phase 4: VERIFY — Tests Are Proof

Goal: Prove every acceptance criterion and edge case works with automated tests, linters, and builds — no "should work" hand-waving.

## Subagent Setup

Define and invoke a write-enabled subagent (`test-verifier`, `EnableWriteTools: true`):
- **Role:** `Test & Verification Engineer`
- **Inputs:** Approved slice spec + list of changed files + instruction to read `.agents/skills/testing-standards/SKILL.md`.

## Responsibilities

1. **Write or update tests** covering:
   - Every acceptance criterion from `DEFINE`.
   - Edge cases (zero/negative/max cents, empty inputs, malformed payloads, unauthorized/forbidden access, offline queue ordering, network failures).
   - Regression test for every bug fixed (proves the bug fails without the fix and passes with it).
2. **Run the full verification matrix** for every touched stack:

| Stack | Commands |
| --- | --- |
| **Go Backend** | `make lint` · `go test -v -race ./...` · `make build` (plus `go test -tags=integration -v -race ./...` when DB/Redis are running) |
| **Auth Server** | `cd auth-server && npm run build` · `npm test` (once configured in Phase 3) |
| **Web** | `cd web && npm run lint` · `npm test` (once configured in Phase 4) · `npm run build` |
| **Mobile** | `cd mobile && npm run type-check` · `npm run lint` · `npm test` (once configured in Phase 5) |

3. **Debug root causes cleanly:** If a test or linter fails, inspect the exact error and fix either the test (if test setup was wrong) or send a concise failure diagnosis back to `slice-builder` (if production code has a bug).

## Retry Budget

- Allow up to **3 autonomous `BUILD ↔ VERIFY` cycles** per slice.
- If still failing after 3 cycles, stop and escalate to the user with the exact failing command output and root-cause hypothesis.
