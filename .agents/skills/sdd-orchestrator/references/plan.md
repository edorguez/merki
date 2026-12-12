# Phase 2: PLAN — Atomic Vertical Slices

Goal: Break the approved requirements from `DEFINE` into small, dependency-ordered, rollback-friendly vertical slices with explicit file impact and test cases.

## Subagent Setup

Define and invoke a read-only subagent (`architect-planner`, `EnableWriteTools: false`):
- **Role:** `Architect Planner`
- **Inputs:** Finalized spec from Phase 1 + relevant source files + `testing-standards` skill summary.

## Planning Rules

1. **Dependency order first:**
   - Schema / migrations → Models / DTOs → Repository → Service → Handler / Route → Client API / Store / UI → CI / Docs.
   - Across stacks: `Go Backend` → `Auth Server` → `Web` / `Mobile`.
2. **Small, atomic slices:**
   - Each slice should touch a focused set of files (ideally 2–6 files) and leave the repo compilable and testable after that slice finishes.
   - Never combine unrelated refactors with feature/bug slices.
3. **Reuse check:**
   - Explicitly list existing helpers, components, repositories, validators, and tokens that MUST be reused (prevent duplication before code is written).
4. **Test plan per slice:**
   - Every slice lists the exact test files and test cases to add/update (unit + integration where applicable).
5. **Leave healthy code alone:**
   - In audit/cleanup tasks, explicitly call out modules inspected that are working well and need **no changes**.

## Output Format

Each slice must include:
- **Slice title & goal**
- **Files to create / modify / delete** (exact paths)
- **Existing code to reuse**
- **Test cases to add & verification command**

## Orchestrator Action — HUMAN GATE 1

Present the combined **Spec + Slice Plan** to the user and **STOP**. Do not modify any repository files until the user explicitly approves.
