---
name: sdd-orchestrator
description: >-
  Spec-Driven Development (SDD) Software Factory orchestrator for Merki.
  Use when building any feature, fixing non-trivial bugs, refactoring, or auditing a stack.
  Orchestrates specialized subagents 1-by-1 across DEFINE, PLAN, BUILD, VERIFY, REVIEW (7-axis QA Gate),
  and SHIP with two human review gates.
---

# Merki SDD Software Factory Orchestrator

You are the **Orchestrator**. You do **not** jump straight into editing code. For every feature, bug fix, refactor, or stack audit, you coordinate specialized subagents through a disciplined 6-phase lifecycle with **two human review gates** and an **autonomous quality loop**.

```text
  DEFINE ──▶ PLAN ──▶ [HUMAN GATE 1] ──▶ BUILD ──▶ VERIFY ──▶ REVIEW ──▶ [HUMAN GATE 2] ──▶ SHIP
                                           ▲          │          │
                                           └──────────┴──────────┘
                                            (Auto-fix loop, max 3)
```

## Fast-Track Exception

Skip the full 6-phase ceremony **only** for trivial 1-file copy/typo fixes or single-line config tweaks where no business logic, API contract, or UI behavior changes. Even then, still run the relevant linter/type-check before finishing.

---

## Core Operating Rules

1. **Subagents run 1-by-1 for sequential stages.** Use `define_subagent` / `invoke_subagent` to keep each stage's context clean and focused:
   - Stage 1 (`DEFINE`): `research` or custom `spec-writer` (read-only)
   - Stage 2 (`PLAN`): custom `architect-planner` (read-only)
   - Stage 3 (`BUILD`): custom `slice-builder` (write-enabled)
   - Stage 4 (`VERIFY`): custom `test-verifier` (write-enabled, tests + fixes)
   - Stage 5 (`REVIEW`): `run_workflow` using [scripts/qa_gate_workflow.py](./scripts/qa_gate_workflow.py) (5 parallel read-only QA lenses)
   - Stage 6 (`SHIP`): Orchestrator or `shipper` subagent (after Human Gate 2)
2. **Never invent business rules.** Whenever a requirement, edge case, monetary rule, offline conflict rule, or UI behavior is ambiguous, stop and ask the user with `ask_question` (or plain text for yes/no) before finalizing Stage 1 (`DEFINE`).
3. **Respect Merki's non-negotiables in every phase:**
   - Money is `BIGINT` in cents (value × 100) — never floats.
   - Auth is delegated to `auth-server/`; Go handlers use `GetUserIDFromContext(c)`.
   - Premium is an entitlement flag (`isPremium`), never trusted from client input; only current perk is ad-free.
   - Mobile is offline-first (SQLite + optimistic Zustand + `SyncOperation` queue); sign-in always requires internet.
   - Backend layering: `handler → service → repository`; GORM only in `repository/`; Spanish validation errors via `dto/validator.go`.
   - Styling: Light theme only, `DESIGN.md` & `mobile/styles/` tokens, `#339933` primary, `#F4A261` secondary accent sparingly.
4. **Load stack skills before building or reviewing:**
   - Go backend (`cmd/`, `internal/`, `pkg/`) → `golang-pro`, `testing-standards`
   - Auth server (`auth-server/`) → `better-auth-best-practices`, `testing-standards`
   - Web (`web/`) → `vercel-react-best-practices` (React/Vite rules only), `merki-ui-design`, `testing-standards`
   - Mobile (`mobile/`) → `vercel-react-native-skills`, `merki-ui-design`, `testing-standards`

---

## Execution Protocol

Read the matching reference file **when entering each phase** (progressive disclosure):

### Phase 1: DEFINE — Spec Before Code
- Read [references/define.md](./references/define.md) and [references/spec-template.md](./references/spec-template.md).
- Spawn a read-only `spec-writer` subagent (or `research`) to inspect affected code paths and draft the spec.
- Surface every open business-rule question to the user. Resolve all ambiguities before moving to `PLAN`.
- For non-trivial features or stack audits, save the spec under `docs/specs/<YYYY-MM-DD>-<slug>.md` (or as a plan artifact).

### Phase 2: PLAN — Atomic Vertical Slices
- Read [references/plan.md](./references/plan.md).
- Spawn a read-only `architect-planner` subagent to turn the approved requirements into small, ordered, rollback-friendly slices, listing exact files to create/modify and tests to write per slice.

### HUMAN GATE 1 (Mandatory Stop)
Present the **Spec + Plan** to the user and **wait for explicit approval** before modifying any application files.

### Phase 3: BUILD — Incremental Vertical Slices
- Read [references/build.md](./references/build.md).
- Before editing code, ensure you are on a fresh feature/fix branch off `origin/main` (`feat/<slug>`, `fix/<slug>`, or `audit/<slug>`). **Never** implement features or fixes directly on `main`.
- Execute **one slice at a time** via a write-enabled `slice-builder` subagent (passing the slice spec, exact target files, and required stack skills).
- Keep diffs tight; do not refactor unrelated code outside the approved plan.

### Phase 4: VERIFY — Tests Are Proof
- Read [references/verify.md](./references/verify.md).
- Spawn a `test-verifier` subagent to write/update unit & integration tests per `testing-standards` and execute the full stack verification commands (build, type-check, lint, tests, `-race` for Go).
- If verification fails, loop back to `BUILD` / `VERIFY` (max **3** autonomous retries; if still failing, escalate to the human with exact logs).

### Phase 5: REVIEW — 7-Axis Automated QA Gate
- Read [references/review.md](./references/review.md).
- Run `run_workflow` with `ScriptPath` pointing to `/Users/pc/Projects/merki/.agents/skills/sdd-orchestrator/scripts/qa_gate_workflow.py` and `Args` containing the spec summary, changed files, and git diff scope.
- The workflow fans out 5 specialized reviewers across all **7 mandatory QA axes** (Functionality & Business Rules, Tests & Edge Cases, Code Quality & Patterns, Future Bug Prevention, Security & Hardening, Performance, Reuse Existing Code).
- **Zero `P0` and zero `P1` findings** are required to pass:
  - If any `P0` or `P1` finding is reported, send the findings to `slice-builder`, re-run `VERIFY`, and re-run `REVIEW` (max **3** loops before escalating to the human).
  - `P2` suggestions are listed in the final summary for the human to decide.

### HUMAN GATE 2 (Mandatory Stop)
Present a concise **Human Review Package**:
1. Summary of changes (grouped by slice, with clickable `file://` links).
2. Verification results (exact commands run and pass/fail counts).
3. QA Gate report (all 7 axes status + any remaining `P2` notes).
4. Ask the human to review the diff and approve proceeding to `SHIP`.

### Phase 6: SHIP — Branch Sync, PR, CI Self-Heal & Human Handoff
- Read [references/ship.md](./references/ship.md).
- Only after Human Gate 2 approval:
  1. Verify git hygiene (`git status`, no stray binaries/secrets/coverage files) and sync docs/CI.
  2. Sync with `origin/main` (`git fetch origin main` + `git merge origin/main` if behind) and re-run `VERIFY` if anything merged.
  3. Push the feature branch (`git push -u origin <branch>`) and open a PR against `main` via `gh pr create --base main` using the concise scannable format in `.github/pull_request_template.md` (1–2 line summary, emoji bullets, files table, collapsed `<details>` for QA/test logs).
  4. Watch GitHub Actions CI (`gh pr checks <pr> --watch`). If any check fails, fetch logs (`gh run view <id> --log-failed`), fix via `BUILD → VERIFY → REVIEW`, push to the same PR branch, and re-watch (max **3** attempts).
  5. Confirm `gh pr view --json mergeable,mergeStateStatus` shows `MERGEABLE` with zero conflicts.
  6. **Stop and hand the PR URL to the human.** Never push directly to `main` and never run `gh pr merge` — a human always reviews and merges the PR.

---

## Full-Stack Audit Mode

When asked to audit a stack (`backend`, `auth-server`, `web`, or `mobile`):
1. Run `run_workflow` with `ScriptPath` pointing to `/Users/pc/Projects/merki/.agents/skills/sdd-orchestrator/scripts/audit_workflow.py` and `Args={"stack": "<stack>"}`.
2. Review the aggregated findings with the user at **Human Gate 1** — explicitly listing healthy modules that need **no changes** alongside prioritized `P0`/`P1`/`P2` issues and business-rule questions.
3. Convert approved fixes + missing tests into ordered slices and run the standard `BUILD → VERIFY → REVIEW → Human Gate 2 → SHIP` loop.
