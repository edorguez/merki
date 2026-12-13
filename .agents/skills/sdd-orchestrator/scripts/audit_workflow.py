"""Merki SDD Read-Only Stack Audit Workflow.

Runs a deep, read-only, multi-lens audit of ONE Merki stack at a time
(backend, auth-server, web, or mobile) and produces a severity-ranked report
plus an explicit list of healthy modules that need no changes.

Executed via Antigravity's `run_workflow` tool:
    run_workflow(
        ScriptPath="/Users/pc/Projects/merki/.agents/skills/sdd-orchestrator/scripts/audit_workflow.py",
        Description="Audit Go backend stack",
        Args={"stack": "backend"},
    )
"""

import json
import os

stack = args.get("stack", "").strip().lower()

STACK_CONFIG = {
    "backend": {
        "label": "Go Backend (cmd/, internal/, pkg/, configs/)",
        "roots": ["cmd", "internal", "pkg", "configs"],
        "extensions": (".go",),
        "extra_files": ["go.mod", ".golangci.yml", ".github/workflows/backend-ci.yml", "Makefile"],
        "lenses": [
            (
                "Correctness, Money & Business Rules",
                "Inspect handlers, services, DTOs, models, and cron jobs for functional bugs, "
                "float currency usage (must be BIGINT cents), Spanish validation gaps, sync_service "
                "idempotency/conflict bugs, and BCV goquery scraper resilience.",
            ),
            (
                "Security & Auth Boundaries",
                "Inspect auth middleware, internal_auth middleware, routes.go, rate limiting, "
                "ownership/IDOR checks, client-supplied isPremium/isAnonymous trust, SQL injection, "
                "and secret/PII logging.",
            ),
            (
                "Architecture, Concurrency & Data Layer",
                "Inspect repository GORM queries (N+1, missing tx, race conditions, error handling), "
                "handler->service->repository layering violations, Redis session cache, context cancellation, "
                "and dead code or stray build artifacts.",
            ),
            (
                "Testability & CI Readiness",
                "Identify seams needing interfaces/mocks for unit tests, highest-risk business logic "
                "needing Postgres/Redis integration tests, and gaps in backend-ci.yml / Makefile.",
            ),
        ],
    },
    "auth-server": {
        "label": "Auth Server (auth-server/)",
        "roots": ["auth-server/src", "auth-server/public", "auth-server/scripts"],
        "extensions": (".ts", ".js", ".html"),
        "extra_files": ["auth-server/package.json", "auth-server/tsconfig.json"],
        "lenses": [
            (
                "Security, Internal Auth & CORS",
                "Audit every custom Hono route (/validate-session, /update-premium, /delete-account, "
                "/expo-authorization-proxy, /reset-password), INTERNAL_API_KEY verification, CORS config, "
                "trustedOrigins, rate limits, and HTML/open-redirect safety.",
            ),
            (
                "Better Auth Config, DB Queries & Error Handling",
                "Audit auth-config.ts, pg pool usage, onLinkAccount migration auth header & error handling, "
                "session validation fallback, and graceful error handling on malformed JSON or DB failures.",
            ),
            (
                "Testability & CI Readiness",
                "Identify how to export the Hono app cleanly for Vitest app.request() tests, "
                "what mocks are needed, and what auth-server-ci.yml should run.",
            ),
        ],
    },
    "web": {
        "label": "Web App (web/ — React 19 + Vite + MUI 9 + GSAP 3.15)",
        "roots": ["web/src"],
        "extensions": (".ts", ".tsx", ".scss", ".css"),
        "extra_files": ["web/package.json", "web/vite.config.ts", "web/index.html"],
        "lenses": [
            (
                "Admin Flows, Auth & API Handling",
                "Audit LoginPage, AuthProvider/AuthContext, api.ts, auth-client.ts, paymentService.ts, "
                "usePayments.ts, PaymentsPage, and Approve/Reject modals for state bugs, race conditions, "
                "error handling, and authorization edge cases.",
            ),
            (
                "GSAP Animations, Performance & UI Polish",
                "Audit landing page components (HeroSection, FeaturesSection, ProductShowcase, Counter, "
                "ScrollIndicator, ProgressBar, CtaSection) for GSAP gsap.context()/ScrollTrigger cleanup, "
                "useReducedMotion, React 19 StrictMode issues, design tokens, accessibility, and unused assets.",
            ),
            (
                "Testability & CI Readiness",
                "Identify priority Vitest + React Testing Library test targets (utils, hooks, services, "
                "admin payment modals, auth guards) and gaps since web currently has no CI workflow.",
            ),
        ],
    },
    "mobile": {
        "label": "Mobile App (mobile/ — Expo 55 + RN 0.83 + SQLite + Zustand)",
        "roots": [
            "mobile/app",
            "mobile/components",
            "mobile/hooks",
            "mobile/lib",
            "mobile/services",
            "mobile/store",
            "mobile/styles",
            "mobile/utils",
        ],
        "extensions": (".ts", ".tsx"),
        "extra_files": ["mobile/package.json", "mobile/app.json", ".github/workflows/mobile-ci.yml"],
        "lenses": [
            (
                "Offline-First SQLite & Sync Queue",
                "Audit mobile/lib/local/*, syncQueue.ts, syncService.ts, cartStore.ts, and cleanup.ts "
                "for offline-first violations, queue ordering/retry bugs, race conditions, and data loss risks.",
            ),
            (
                "Money Math, OCR Parser & Business Logic",
                "Audit currency.ts, priceUtils.ts, priceText.ts, validation.ts, ocr.ts, ocrParser.ts, "
                "bcvStore.ts, and historyService.ts for float/cents bugs, parsing edge cases, and rounding issues.",
            ),
            (
                "Auth, Guest Migration & Ads Entitlement",
                "Audit authStore.ts, auth-client.ts, useGuestDataMigration.ts, migrationService.ts, "
                "accountService.ts, paymentService.ts, and ads/LevelPlay modules for security, "
                "entitlement gating (premium = ad-free), and internet-required sign-in compliance.",
            ),
            (
                "UI Performance, Design Tokens & Testability",
                "Audit screens and components for Reanimated 4 / StyleSheet issues, light-only token "
                "compliance, list performance, memory leaks, plus Jest + jest-expo + RNTL mock strategy.",
            ),
        ],
    },
}

if stack not in STACK_CONFIG:
    raise ValueError(f"Unsupported stack '{stack}'. Must be one of: {', '.join(STACK_CONFIG.keys())}")

cfg = STACK_CONFIG[stack]

phase(f"Inventory {cfg['label']}")

discovered_files = []
for root in cfg["roots"]:
    if not os.path.exists(root):
        continue
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in ("node_modules", ".git", "dist", "build"))
        for fname in sorted(filenames):
            if fname.endswith(cfg["extensions"]):
                discovered_files.append(os.path.join(dirpath, fname))

for extra in cfg["extra_files"]:
    if os.path.exists(extra):
        discovered_files.append(extra)

log(f"Discovered {len(discovered_files)} files for {stack} audit")

AUDIT_SCHEMA = {
    "type": "object",
    "properties": {
        "lens": {"type": "string"},
        "healthy_modules": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Files/modules inspected that are working well and need NO changes.",
        },
        "open_business_questions": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Ambiguous business rules to clarify with the human before fixing or writing tests.",
        },
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "severity": {"type": "string", "enum": ["P0", "P1", "P2"]},
                    "category": {"type": "string"},
                    "file": {"type": "string"},
                    "line": {"type": "string"},
                    "issue": {"type": "string"},
                    "proposed_fix": {"type": "string"},
                },
                "required": ["severity", "category", "file", "issue", "proposed_fix"],
            },
        },
    },
    "required": ["lens", "healthy_modules", "open_business_questions", "findings"],
}

FILE_LIST_TEXT = "\n".join(f"- {p}" for p in discovered_files)

phase(f"Run Parallel Audit Lenses ({stack})")

lens_results = await parallel(
    cfg["lenses"],
    lambda item: agent(
        prompt=f"""You are a senior read-only auditor inspecting the Merki `{stack}` stack ({cfg['label']}).

Audit Lens: {item[0]}
Focus:
{item[1]}

Files in scope:
{FILE_LIST_TEXT}

Rules:
1. Read the actual source files thoroughly before reporting any finding. Cite exact file paths and line numbers.
2. Only report real bugs, security risks, architectural/maintainability defects, performance issues, or critical missing tests.
3. Explicitly list modules/files you inspected that are solid and need NO changes under `healthy_modules`.
4. Do NOT make assumptions about unclear business rules — record them under `open_business_questions`.
5. Severity:
   - P0: Security vulnerability, data loss/corruption, broken core invariant, crash/blocker.
   - P1: Functional bug, race condition, memory leak, brittle error handling, missing critical test seam.
   - P2: Meaningful cleanup, dead code/asset removal, maintainability improvement.
""",
        schema=AUDIT_SCHEMA,
        role=f"Audit: {item[0]}",
        type_name="research",
    ),
)

phase("Synthesize Deduplicated Audit Report")

summary = {
    "stack": stack,
    "label": cfg["label"],
    "files_in_scope": len(discovered_files),
    "counts": {"P0": 0, "P1": 0, "P2": 0},
    "open_business_questions": [],
    "healthy_modules": [],
    "findings": [],
}

seen_questions = set()
seen_healthy = set()

for res in lens_results:
    for q in res.get("open_business_questions", []):
        if q not in seen_questions:
            seen_questions.add(q)
            summary["open_business_questions"].append(q)
    for h in res.get("healthy_modules", []):
        if h not in seen_healthy:
            seen_healthy.add(h)
            summary["healthy_modules"].append(h)
    for f in res.get("findings", []):
        sev = f.get("severity", "P2")
        if sev in summary["counts"]:
            summary["counts"][sev] += 1
        summary["findings"].append({"lens": res["lens"], **f})

# Sort findings P0 -> P1 -> P2
sev_order = {"P0": 0, "P1": 1, "P2": 2}
summary["findings"].sort(key=lambda x: (sev_order.get(x["severity"], 9), x["file"]))

log(
    f"Audit complete for {stack} — "
    f"P0: {summary['counts']['P0']}, P1: {summary['counts']['P1']}, P2: {summary['counts']['P2']}, "
    f"Questions: {len(summary['open_business_questions'])}"
)
print(json.dumps(summary, indent=2))
