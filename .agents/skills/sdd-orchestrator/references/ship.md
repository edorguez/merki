# Phase 6: SHIP — Branch Sync, PR, CI Self-Heal & Human Handoff

Goal: Finalize approved work on a clean PR branch, pass all GitHub Actions CI checks without merge conflicts, and hand the PR to a human for review and merge.

**Prerequisite:** Explicit user approval at **Human Gate 2**. Never run Phase 6 without it.

---

## Pre-Ship & PR Workflow

1. **Diff & Branch Hygiene:**
   - Confirm you are **not** on `main` (`git branch --show-current`). Never push feature/fix work directly to `main`.
   - Check `git status` & `git diff --stat`: no untracked build artifacts, compiled binaries (e.g. `server`), coverage files (`coverage.out`, `coverage.html`), `.DS_Store`, or `.env` changes.
   - No stray `console.log` / `fmt.Println` debug statements or commented-out dead code.
2. **Documentation & CI Sync:**
   - If endpoints, schema, business rules, or test commands changed, check whether `AGENTS.md`, `PROJECT_SPEC.md`, `README.md`, or `Makefile` need matching updates.
   - If a spec file was created in `docs/specs/`, mark its status as `Implemented`.
   - Confirm touched files are covered by `.github/workflows/*.yml`.
3. **Commit & Conflict-Free Sync with `origin/main`:**
   - Stage and commit your changes with a clear, concise imperative commit message.
   - Run `git fetch origin main`. If `origin/main` has new commits not in your branch:
     - Merge `origin/main` into your PR branch (`git merge origin/main`) rather than force-rebasing an open PR.
     - Resolve any conflicts cleanly, then re-run local `VERIFY` (`lint`, `test`, `build`) to confirm everything still passes.
4. **Push Branch & Open Pull Request:**
   - Push the branch: `git push -u origin <branch>`.
   - Create a PR against `main` using `gh pr create --base main --title "<title>" --body-file <file>` following `.github/pull_request_template.md` strictly:
     - **Keep it scannable and short** — no walls of text:
       - `## ✨ Summary`: 1–2 sentences max.
       - `## 🧩 Changes`: 3–5 concise emoji bullets (e.g., 🛡️ Security, 🐛 Fix, ✨ Feature, 🧪 Tests, ⚙️ CI).
       - `## 💻 Key Example`: Optional short code/API snippet (only when it clarifies a non-obvious fix or contract; omit if N/A).
       - `## 📁 Files Changed`: Compact markdown table (`File | Change`).
       - `## ✅ Checks`: Checklist of lint/test/QA/mergeable status.
       - `<details><summary>📋 QA Gate & Verification Details</summary>`: Put full command outputs, test counts, and `P2` notes inside this collapsed block so the main PR view stays clean.
5. **Watch GitHub Actions CI & Self-Heal (Max 3 Attempts):**
   - Run `gh pr checks <pr-number> --watch` (or `gh run list --branch <branch>` if checks take a moment to register).
   - **If all checks pass:** Proceed to Step 6.
   - **If any check fails:**
     1. Inspect the failed run logs: `gh run view <run-id> --log-failed`.
     2. Route the failure through `BUILD → VERIFY → REVIEW` (fix + regression test if needed).
     3. Sync with `origin/main` again if needed, commit, and push the fix to the **same PR branch**.
     4. Re-watch `gh pr checks <pr-number> --watch`.
     - If CI still fails after **3** fix cycles, stop and escalate to the human with the failing run URL and log summary.
6. **Final Conflict Check & Human Handoff:**
   - Verify the PR is clean and conflict-free:
     `gh pr view <pr-number> --json url,mergeable,mergeStateStatus,statusCheckRollup`
     Confirm `mergeable` is `MERGEABLE`. (If `CONFLICTING`, sync `origin/main`, re-verify locally, and push before handing off.)
   - **STOP here.** Report the PR URL, CI check summary, and mergeable status to the user.
   - **Never run `gh pr merge`** — a human always reviews and merges the PR.
