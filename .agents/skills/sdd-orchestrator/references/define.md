# Phase 1: DEFINE — Spec Before Code

Goal: Turn a user request (feature, bug fix, refactor, or stack audit) into an unambiguous, testable specification before writing a single line of code.

## Subagent Setup

Invoke a read-only subagent (`research` or custom `spec-writer`):
- **Role:** `Spec Writer`
- **Tools:** Read-only codebase exploration.
- **Inputs:** User's request, relevant areas of `PROJECT_SPEC.md` / `DESIGN.md`, and affected source files.

## Subagent Checklist

1. **Inspect existing code first.** Never assume API shapes, DB columns, store states, or component props — read the real files (`internal/server/routes.go`, `pkg/database/migrations/`, `mobile/lib/local/`, `web/src/`, `auth-server/src/`).
2. **Identify impacted boundaries:**
   - Which apps are touched (`backend`, `auth-server`, `web`, `mobile`)?
   - Does any API contract, DB schema, SQLite schema, or sync payload change?
   - Does any non-negotiable rule apply (cents as `BIGINT`, server-side `isPremium`/`isAnonymous`, offline-first `SyncOperation`, Spanish validation copy, light-only design tokens)?
3. **List every ambiguity & open business-rule question.** Do not guess edge cases (e.g., rounding, conflict resolution, empty states, permissions, error copy).
4. **Draft Acceptance Criteria** using concrete, verifiable Given/When/Then or bulleted assertions covering:
   - Happy paths
   - Error / failure / offline paths
   - Boundary values & security constraints
   - Explicit **Out of Scope** items (so `BUILD` doesn't creep)

## Orchestrator Action

1. If the subagent surfaced any open questions, ask the user right away (use `ask_question` for design choices, plain text for yes/no).
2. Once answers are received, finalize the spec using [spec-template.md](./spec-template.md).
   - For features and stack audits: write to `docs/specs/<YYYY-MM-DD>-<slug>.md` (or plan artifact before approval).
   - For small bug fixes: keep concise inline in the plan artifact.
3. Proceed directly to **Phase 2 (`PLAN`)** before stopping at **Human Gate 1**.
