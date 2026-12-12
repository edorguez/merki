# Phase 5: REVIEW — 7-Axis Automated QA Gate

Goal: Evaluate every line changed across 7 independent quality axes using fresh, unbiased read-only reviewer agents before presenting the code to the human.

## Execution

Invoke `run_workflow` with:
- `ScriptPath`: `/Users/pc/Projects/merki/.agents/skills/sdd-orchestrator/scripts/qa_gate_workflow.py`
- `Description`: `"7-Axis QA Gate review"`
- `Args`:
  ```json
  {
    "spec_summary": "Short summary of the approved spec & acceptance criteria",
    "changed_files": ["path/to/file1", "path/to/file2"],
    "diff_ref": "HEAD"
  }
  ```

## The 7 Evaluation Axes (Covered by 5 Parallel Reviewer Lenses)

1. **Lens 1 — Functionality & Business Rules:** Verifies every acceptance criterion + Merki non-negotiables (`BIGINT` cents, server-side `isPremium`/`isAnonymous`, offline-first sync, Spanish validation errors, light-only UI).
2. **Lens 2 — Tests & Edge Cases:** Checks that tests actually assert behavior (not tautological mocks), cover failure/boundary cases, and include regression tests for bug fixes.
3. **Lens 3 — Security & Hardening:** Checks OWASP Top 10, `GetUserIDFromContext(c)`, IDOR/ownership checks, `INTERNAL_API_KEY` / `AdminRoleMiddleware`, input validation, SQL injection, XSS/HTML injection, secret/PII logging.
4. **Lens 4 — Code Quality, Patterns, Reuse & Future Bug Prevention:** Checks `handler → service → repository` layering, GORM isolation, nil/null safety, race conditions, tx boundaries, error handling, GSAP/effect cleanup, and reuse of existing helpers/tokens instead of duplication.
5. **Lens 5 — Performance & UX:** Checks N+1 queries, pagination bounds, React/RN re-render discipline, list virtualization, Reanimated/GSAP GPU transforms, `useReducedMotion`, accessibility.

## Severity & Gate Policy

- **`P0` (Blocker):** Security vulnerability, data loss/corruption, broken core rule (e.g., float currency, trusting client `isPremium`), or failing acceptance criterion. **Must fix.**
- **`P1` (Required Fix):** Real bug risk, missing critical test coverage, layering violation, memory/listener leak, or significant code duplication. **Must fix.**
- **`P2` (Suggestion):** Optional polish, minor naming/clarity improvement. **Does not block**; surface to human in Gate 2 report.

## Auto-Fix Loop

- **Pass condition:** `0` P0 findings AND `0` P1 findings.
- **Fail condition:** Send all P0/P1 findings (with `file:line` and fix guidance) back to `slice-builder` → re-run `VERIFY` → re-run `qa_gate_workflow.py`.
- **Max loops:** `3`. If P0/P1 findings remain after 3 loops, stop and present the unresolved findings to the human.

## Orchestrator Action — HUMAN GATE 2

Once the QA Gate passes, present the **Human Review Package** (diff summary, test results, QA Gate verdict, and any `P2` notes) and **STOP** for human approval before `SHIP`.
