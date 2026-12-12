#!/usr/bin/env sh
# Merki PreToolUse safety hook for Antigravity.
# Reads protojson hook input from stdin and emits strict PreToolUse decision JSON on stdout.

exec python3 -c '
import json, os, re, sys

try:
    payload = json.load(sys.stdin)
except Exception:
    print(json.dumps({"decision": "allow"}))
    sys.exit(0)

tool_call = payload.get("toolCall") or {}
tool_name = (tool_call.get("name") or "").lower()
args = tool_call.get("args") or {}

if tool_name in ("write_file", "edit_file"):
    path = str(args.get("Path") or args.get("path") or "")
    base = os.path.basename(path)
    # Protect real local/production env files while still allowing *.example templates.
    if base == ".env" or (base.startswith(".env.") and not base.endswith(".example")):
        print(json.dumps({
            "decision": "deny",
            "reason": f"Blocked by Merki safety hook: editing secret env file ({base}) is disallowed. Edit .env.example or .env.production.example instead."
        }))
        sys.exit(0)

elif tool_name == "run_command":
    cmd = str(args.get("CommandLine") or args.get("commandLine") or "")
    destructive_patterns = [
        (r"\bgit\s+push\b.*(--force\b|-f\b)", "destructive force-push requires explicit confirmation."),
        (r"\bgit\s+push\b.*\bmain\b", "direct push to main requires explicit confirmation (SDD uses feature branches + PRs)."),
        (r"\bgh\s+pr\s+merge\b", "merging PRs is human-only in SDD and requires explicit confirmation."),
        (r"\bgit\s+reset\s+--hard\b", "destructive git reset --hard requires explicit confirmation."),
        (r"\bgit\s+clean\s+-[a-zA-Z]*f", "destructive git clean requires explicit confirmation."),
        (r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\s+(/|\.|~)(\s|$)", "destructive recursive delete requires explicit confirmation."),
    ]
    for pat, msg in destructive_patterns:
        if re.search(pat, cmd):
            print(json.dumps({
                "decision": "force_ask",
                "reason": f"Merki safety hook: {msg}"
            }))
            sys.exit(0)

print(json.dumps({"decision": "allow"}))
'
