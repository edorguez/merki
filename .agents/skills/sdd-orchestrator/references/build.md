# Phase 3: BUILD — Incremental Vertical Slices

Goal: Implement the approved plan **one atomic slice at a time** using focused subagents, strictly respecting Merki conventions and stack skills.

## Branch Setup (Before First Slice)

1. Never build features or fixes directly on `main`.
2. Before modifying any files, check the current branch (`git branch --show-current`):
   - If on `main` (or another unrelated branch), fetch `origin/main` and create a dedicated branch: `git checkout -b <type>/<slug> origin/main` (e.g., `feat/...`, `fix/...`, `audit/...`).
   - If already on the task's dedicated branch, ensure it is clean and up to date with `origin/main`.

## Subagent Setup

Define and invoke a write-enabled subagent (`slice-builder`, `EnableWriteTools: true`):
- **Role:** `Slice Builder (<stack>)`
- **Inputs per invocation:**
  - The single slice specification from the approved plan (files, acceptance criteria, reuse list).
  - Relevant non-negotiable Merki rules.
  - Instruction to read the matching stack skill(s) before writing code:
    - Go backend: `.agents/skills/golang-pro/SKILL.md`
    - Auth server: `.agents/skills/better-auth-best-practices/SKILL.md`
    - Web: `.agents/skills/vercel-react-best-practices/SKILL.md` (React/Vite rules only) + `.agents/skills/merki-ui-design/SKILL.md`
    - Mobile: `.agents/skills/vercel-react-native-skills/SKILL.md` + `.agents/skills/merki-ui-design/SKILL.md`

## Implementation Guardrails

1. **Stay strictly inside the approved slice.** Do not edit unrelated files or opportunistically reformat untouched code.
2. **Preserve Merki invariants:**
   - Money is `int64` / `BIGINT` in cents — never `float64` / `number` decimals for stored currency.
   - Backend: `handler → service → repository`; GORM only in `repository/`; thin handlers; `GetUserIDFromContext(c)`; Spanish validation errors in `dto/validator.go`.
   - Mobile: offline-first (write SQLite + optimistic Zustand + enqueue `SyncOperation`); light theme only via `mobile/styles/`.
   - Web: GSAP animations inside `gsap.context()` with `ctx.revert()` cleanup and `useReducedMotion` support; light theme only via `mui-theme.ts` and CSS variables.
   - Auth: never trust client-supplied `isPremium` or `isAnonymous`; guard internal endpoints with `INTERNAL_API_KEY`.
3. **Compile check before handing off:** Run the fast local compile/type-check for the touched stack before reporting the slice done.
4. **Fix-loop mode:** When invoked after a failed `VERIFY` or `REVIEW` finding, address every `P0` / `P1` item directly with minimal collateral diff, and report the exact fix for each item.
