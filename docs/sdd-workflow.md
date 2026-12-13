# Merki Spec-Driven Development (SDD) Workflow Guide

This guide explains how to use Merki's **Spec-Driven Development (SDD) Software Factory** in **Antigravity**.

## How the Software Factory Works

When you describe a feature, bug fix, refactor, or stack audit, Antigravity acts as the **Orchestrator** (guided by `AGENTS.md` and `.agents/skills/sdd-orchestrator/SKILL.md`) and delegates stages to specialized subagents **1-by-1**:

```text
  DEFINE ──▶ PLAN ──▶ [HUMAN GATE 1] ──▶ BUILD ──▶ VERIFY ──▶ REVIEW ──▶ [HUMAN GATE 2] ──▶ SHIP
                                           ▲          │          │
                                           └──────────┴──────────┘
                                            (Auto-fix loop, max 3)
```

| Phase | Owner | What Happens |
| --- | --- | --- |
| **1. DEFINE** | `Spec Writer` (read-only subagent) | Reads affected code, clarifies ambiguous business rules with you, writes acceptance criteria & out-of-scope boundaries. |
| **2. PLAN** | `Architect Planner` (read-only subagent) | Splits work into small, rollback-friendly vertical slices with exact files, existing code to reuse, and test cases. |
| **Human Gate 1** | **You** | Review and approve the Spec + Slice Plan before any source file is modified. |
| **3. BUILD** | `Slice Builder` (write subagent) | Branches off `origin/main` (`feat/...`, `fix/...`, `audit/...`) and implements **1 slice at a time**, loading matching stack skills. |
| **4. VERIFY** | `Test & Verification Engineer` (write subagent) | Writes/updates tests per `testing-standards` and runs build, type-check, lint, tests, and `-race` (Go). |
| **5. REVIEW** | **7-Axis QA Gate** (`run_workflow` → 5 parallel read-only reviewers) | Independently audits the diff across Functionality & Business Rules, Tests & Edge Cases, Code Quality & Patterns, Future Bug Prevention, Security, Performance, and Code Reuse. Auto-loops back to BUILD on any `P0`/`P1` finding (up to 3 times). |
| **Human Gate 2** | **You** | Review the final diff, test results, and QA Gate report before opening/updating the PR. |
| **6. SHIP** | Orchestrator / `Shipper` | Syncs with `origin/main` (preventing merge conflicts), pushes branch, opens PR via `gh pr create --base main`, watches GitHub Actions CI (`gh pr checks --watch`), auto-fixes CI failures (up to 3x), confirms `MERGEABLE`, and hands the PR URL to a human for review & merge (never auto-merges). |

---

## Everyday Usage in Antigravity

Because `AGENTS.md` wires `sdd-orchestrator` as the default workflow, you do **not** need special custom slash commands — just describe what you want naturally:

### 1. Build a New Feature
> *"Use SDD to add `<feature description>` to `<stack>`."*

If requirements are still fuzzy and you want a deep back-and-forth interview before drafting the spec, start with Antigravity's built-in `/grill-me` or `/plan`:
> *"`/grill-me` I want to add `<idea>`. After we align, run the SDD workflow."*

### 2. Fix a Bug
> *"Use SDD to fix `<bug description / reproduction steps>`."*

The Orchestrator will reproduce/inspect the bug, confirm expected behavior at Gate 1, require a **regression test** in Phase 4 (`VERIFY`), and pass the 7-axis QA Gate before Gate 2.

### 3. Audit, Fix & Add Tests to a Full Stack
Use one stack per fresh session so context stays clean:

- **Phase 2 — Go Backend:**
  > *"Run an SDD audit on the `backend` stack using `audit_workflow.py`. Report P0/P1/P2 findings, healthy modules that need no changes, and open business-rule questions before we plan fixes, Go unit + Postgres/Redis integration tests, and `backend-ci.yml` updates."*
- **Phase 3 — Auth Server:**
  > *"Run an SDD audit on the `auth-server` stack using `audit_workflow.py`. Report findings, healthy code, and open questions before we plan fixes, Vitest tests, and `auth-server-ci.yml`."*
- **Phase 4 — Web App:**
  > *"Run an SDD audit on the `web` stack using `audit_workflow.py`. Report findings (including GSAP/React/admin flows), healthy code, and open questions before we plan fixes, Vitest + Testing Library tests, and `web-ci.yml`."*
- **Phase 5 — Mobile App:**
  > *"Run an SDD audit on the `mobile` stack using `audit_workflow.py`. Report findings (offline SQLite/syncQueue, cents math, OCR, auth/ads), healthy code, and open questions before we plan fixes, Jest + `jest-expo` tests, and `mobile-ci.yml` updates."*

### 4. Helpful Built-In Antigravity Slash Commands
- `/plan` — Enforces planning-first mode with a reviewable plan artifact.
- `/grill-me` — Interactive Q&A to resolve tricky product/business-rule decisions before coding.
- `/compact` — Summarizes long conversations between slices if you stay in one session.
- `/goal` — Use for long multi-slice execution after Gate 1 approval when you want the agent to grind through every slice and test loop thoroughly.

---

## When to Open a Fresh Session

- **Always open a fresh session** after modifying `.agents/skills/`, `AGENTS.md`, or `.agents/hooks.json` so Antigravity loads the updated environment cleanly.
- **Open a fresh session per stack** (`backend` → `auth-server` → `web` → `mobile`) and per major feature so the Orchestrator and subagents start with a clean context window.
- Within a single feature or stack phase, stay in the same session (or run `/compact` between slices) until Human Gate 2 / `SHIP` completes.

---

## Installed Workspace Skills (`.agents/skills/`)

| Skill | Purpose | When Loaded |
| --- | --- | --- |
| `sdd-orchestrator` | 6-phase SDD Factory, phase runbooks, `qa_gate_workflow.py`, `audit_workflow.py` | Features, bug fixes, refactors, stack audits |
| `golang-pro` | Idiomatic Go 1.25, concurrency, interfaces, table-driven tests | Go backend (`cmd/`, `internal/`, `pkg/`) |
| `better-auth-best-practices` | Better Auth 1.6, Hono, `@better-auth/expo`, `INTERNAL_API_KEY`, CORS/session security | `auth-server/` & auth integration |
| `vercel-react-best-practices` | React 19 performance, hooks, bundle optimization (skip Next.js-only rules) | `web/` |
| `vercel-react-native-skills` | Expo 55, RN 0.83, Reanimated 4, list performance, native modules | `mobile/` |
| `merki-ui-design` | `DESIGN.md` tokens, light-only palette, GSAP 3.15 cleanup, MUI 9, mobile `StyleSheet` + `theme.ts` | UI & animations in `web/` and `mobile/` |
| `testing-standards` | Test tooling, mocks, invariants, and commands across all 4 stacks | Writing or reviewing tests anywhere |
| `caveman` | Ultra-terse communication mode (opt-in only) | When you ask for brief/caveman mode |

---

## Safety Hooks (`.agents/hooks.json`)

`.agents/hooks.json` runs `.agents/scripts/guard-sensitive-ops.sh` on `PreToolUse` (`write_file`, `edit_file`, `run_command`):
- **Blocks** accidental writes/edits to real `.env` / `.env.docker` secret files (`.env.example` templates remain editable).
- **Prompts for confirmation** (`force_ask`) before direct pushes to `main`, `gh pr merge`, or destructive commands (`git push --force`, `git reset --hard`, `git clean -f`, `rm -rf /`).
