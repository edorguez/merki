# Phase 6: SHIP — Clean Commit, Docs & CI Hygiene

Goal: Finalize approved work cleanly so the repository, documentation, and CI pipelines stay in sync.

**Prerequisite:** Explicit user approval at **Human Gate 2**. Never run Phase 6 without it.

## Pre-Ship Checklist

1. **Diff hygiene (`git status` & `git diff --stat`):**
   - No untracked build artifacts, compiled binaries (e.g. `server`), coverage files (`coverage.out`, `coverage.html`), `.DS_Store`, or `.env` changes.
   - No stray `console.log` / `fmt.Println` debug statements or commented-out dead code.
2. **Documentation sync:**
   - If endpoints, schema, business rules, or test commands changed, check whether `AGENTS.md`, `PROJECT_SPEC.md`, `README.md`, or `Makefile` need matching updates.
   - If a spec file was created in `docs/specs/`, mark its status as `Implemented`.
3. **CI alignment:**
   - Confirm touched files are covered by the relevant `.github/workflows/*.yml` path filters and jobs.
4. **Commit & Push rules:**
   - Only create a git commit if the user asks (or approves committing at Gate 2). Use a clear, concise imperative commit message matching repo style.
   - **Never `git push`** to a remote unless the user explicitly asks you to push.
5. **Wrap-up:**
   - Report the final verification summary and ask if the user wants to start a fresh session for the next feature or stack phase.
