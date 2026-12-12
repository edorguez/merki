"""Merki SDD Phase 5 (REVIEW) — 7-Axis Automated QA Gate Workflow.

Executed via Antigravity's `run_workflow` tool:
    run_workflow(
        ScriptPath="/Users/pc/Projects/merki/.agents/skills/sdd-orchestrator/scripts/qa_gate_workflow.py",
        Description="7-Axis QA Gate review",
        Args={
            "spec_summary": "Summary of approved spec and acceptance criteria",
            "changed_files": ["internal/server/services/cart_service.go"],
            "diff_ref": "HEAD",
        },
    )
"""

import json
import subprocess

spec_summary = args.get("spec_summary", "No spec summary provided.")
changed_files = args.get("changed_files", [])
diff_ref = args.get("diff_ref", "HEAD")

phase("Collect Diff Context")

if not changed_files:
    status_proc = subprocess.run(
        ["git", "status", "--porcelain"],
        capture_output=True,
        text=True,
        check=False,
    )
    changed_files = [
        line[3:].strip()
        for line in status_proc.stdout.splitlines()
        if line.strip()
    ]

diff_proc = subprocess.run(
    ["git", "diff", diff_ref, "--stat"],
    capture_output=True,
    text=True,
    check=False,
)
diff_stat = diff_proc.stdout.strip() or "(no committed diff stat; check working tree files)"

log(f"Reviewing {len(changed_files)} changed file(s) against diff_ref={diff_ref}")

FINDING_SCHEMA = {
    "type": "object",
    "properties": {
        "lens": {"type": "string"},
        "status": {"type": "string", "enum": ["PASS", "FAIL"]},
        "summary": {"type": "string"},
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "severity": {"type": "string", "enum": ["P0", "P1", "P2"]},
                    "axis": {"type": "string"},
                    "file": {"type": "string"},
                    "line": {"type": "string"},
                    "issue": {"type": "string"},
                    "recommendation": {"type": "string"},
                },
                "required": ["severity", "axis", "file", "issue", "recommendation"],
            },
        },
    },
    "required": ["lens", "status", "summary", "findings"],
}

SHARED_CONTEXT = f"""
You are an independent, read-only QA Gate reviewer for the Merki monorepo.
Inspect the actual changed files in the workspace (and `git diff {diff_ref}` where helpful).
Be rigorous, concrete, and evidence-based. Do NOT invent hypothetical issues without checking the code.

Merki non-negotiable rules:
1. Money is BIGINT in cents (value x 100) — never floats.
2. Auth is delegated to auth-server; Go handlers use GetUserIDFromContext(c).
3. Premium (`isPremium`) and `isAnonymous` are server-side only; never trust client values.
4. Mobile is offline-first (SQLite + optimistic Zustand + SyncOperation queue); sign-in requires internet.
5. Backend layering: handler -> service -> repository; GORM only in repository/; Spanish validation messages via dto/validator.go.
6. UI is light-theme only (`DESIGN.md`, `mobile/styles/`, `mui-theme.ts`), primary `#339933`, secondary `#F4A261` sparingly.

Approved Spec Summary:
{spec_summary}

Changed Files:
{json.dumps(changed_files, indent=2)}

Diff Stat:
{diff_stat}

Severity rubric:
- P0: Blocker (security bug, data loss/corruption, broken business rule, violated non-negotiable, broken AC).
- P1: Required fix (real bug risk, race condition, memory/GSAP leak, layering violation, missing key test, significant duplication).
- P2: Optional polish / non-blocking suggestion.
Set status to "FAIL" if you report ANY P0 or P1 finding; otherwise "PASS".
"""

LENSES = [
    {
        "name": "Functionality & Business Rules",
        "focus": (
            "Audit Axis 1 (Functionality & Business Rules). Verify every acceptance criterion "
            "in the spec is actually implemented end-to-end, all Merki non-negotiable rules hold "
            "(BIGINT cents, server-side isPremium/isAnonymous, offline-first SQLite+SyncOperation, "
            "Spanish error copy, light-only design tokens), and no regressions were introduced."
        ),
    },
    {
        "name": "Tests & Edge Cases",
        "focus": (
            "Audit Axis 2 (Tests & Edge Cases). Inspect every new/updated test file and verify: "
            "(a) tests verify real behavior rather than tautological mocks, "
            "(b) boundary & failure cases are covered (0/negative cents, empty/malformed payloads, "
            "unauthorized requests, offline queue retries, error branches), "
            "(c) bug fixes include a regression test that would fail without the fix."
        ),
    },
    {
        "name": "Security & Hardening",
        "focus": (
            "Audit Axis 5 (Security & Hardening). Check auth & authorization (GetUserIDFromContext, "
            "AdminRoleMiddleware, INTERNAL_API_KEY, ownership/IDOR checks), input validation, "
            "SQL injection / GORM raw queries, XSS/HTML injection, CORS/trusted origins, "
            "secret/PII leakage in logs or responses, and safe dependency usage."
        ),
    },
    {
        "name": "Code Quality, Patterns, Reuse & Future Bug Prevention",
        "focus": (
            "Audit Axes 3, 4 & 7 (Code Quality & Patterns, Future Bug Prevention, Reuse Existing Code). "
            "Check backend layering (handler -> service -> repository; GORM only in repository/), "
            "nil/null safety, race conditions, DB transaction boundaries, idempotency, error handling "
            "(no swallowed errors), effect/listener/GSAP cleanup, and whether existing helpers/tokens/components "
            "in the repo should be reused instead of duplicating code."
        ),
    },
    {
        "name": "Performance & UX",
        "focus": (
            "Audit Axis 6 (Performance & UX). Check for N+1 queries, unbounded queries/pagination, "
            "unnecessary React/RN re-renders, list virtualization, Reanimated worklet misuse, "
            "GSAP layout thrashing or missing gsap.context()/ScrollTrigger cleanup or useReducedMotion, "
            "and basic UI accessibility / design token compliance."
        ),
    },
]

phase("Run 5 Parallel QA Lenses")

results = await parallel(
    LENSES,
    lambda lens: agent(
        prompt=f"{SHARED_CONTEXT}\n\nYour Lens: {lens['name']}\nFocus:\n{lens['focus']}\n",
        schema=FINDING_SCHEMA,
        role=f"QA: {lens['name']}",
        type_name="research",
    ),
)

phase("Aggregate QA Gate Verdict")

all_findings = []
counts = {"P0": 0, "P1": 0, "P2": 0}
for res in results:
    for f in res.get("findings", []):
        sev = f.get("severity", "P2")
        if sev in counts:
            counts[sev] += 1
        all_findings.append({"lens": res["lens"], **f})

passed = counts["P0"] == 0 and counts["P1"] == 0
verdict = {
    "passed": passed,
    "counts": counts,
    "lenses": [
        {
            "lens": r["lens"],
            "status": r["status"],
            "summary": r["summary"],
            "finding_count": len(r.get("findings", [])),
        }
        for r in results
    ],
    "findings": all_findings,
}

log(
    f"QA Gate {'PASSED' if passed else 'FAILED'} — "
    f"P0: {counts['P0']}, P1: {counts['P1']}, P2: {counts['P2']}"
)
print(json.dumps(verdict, indent=2))
