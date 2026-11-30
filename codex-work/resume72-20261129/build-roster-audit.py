"""Reconcile the latest exact 72 names with retained, dated source evidence.

This is an inventory: a path, catalogue card or historical release is never a
new live-verification or game-completion claim. No network or wallet calls.
"""
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
NAMES = """PopX
Mine Island2
New Era of JetX
BalloonX
Plinko X Classic
Propel X
World Champion X
Power of Tiger
Multi Fruits Charging Wilds
Gems Crown Charging Wilds
Gates of Merlyn
Chicken Ways
Dice Jungle
Multi Hot 5 Wild
Cheesy Road
Fortune Catch
Multi Hot 20
Cheesy Road Classic
Multi Hot 10
Multi Hot 40
Coins Of Atlantis
Multi Hot 100
Multi Hot Wild Ways
Bottle Mania
Multi Hot 5 Burn Wilds
Chicken Highway
Multi Hot 5 Deluxe
CarX
Cai Balao Cappadocia
Multi Hot Wheel
Jingle Bell Bonanza
Multi Hot 5 Super Wilds
Balloon
Plinko X
Helicopter X
Safari Simba
Mine Island
Multi Hot Ways
Football X
Burning Ice 40
Mariachi Coins
Habesha Fortune 5
4 Bonuses Bonanza
Cricket X
Burning Ice
CricketerX
Wheel Of Destiny
Wild Multi Stars
Crash Duel
Genie’s Bonanza
Bonus Time
Farm’s Fortune
Mad Slot
AviaStar
Smash X
Tower X
Hot Samba
Wilds and Gods
Bao Slot 5X
Jungle Sisters
Boka Jamba 10
Jungle Sisters Deluxe
Dragon’s Code
Dracula’s Fortune
Book of Futuria
Book of Bonanza
Sugar Fiesta
Vampires
Burning Ice 10
Roll X
Double X
Samurai""".splitlines()

def norm(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())

def read(path):
    return json.loads((ROOT / path).read_text())

BASE = "codex-work/native72-20261119"
LEGACY_PATH = BASE + "/qa/game-progress.json"
REGISTRY_PATH = "codex-work/new-games72-20261121/registry.json"
READINESS_PATH = BASE + "/changes/batch01/release-readiness.json"
legacy = read(LEGACY_PATH)
registry = read(REGISTRY_PATH)
readiness = read(READINESS_PATH)
old_by_name = {norm(r["title"]): r for r in legacy["games"]}
new_by_name = {norm(r["officialName"]): r for r in registry["games"]}
batch_by_name = {norm(r["title"]): r for r in readiness["entries"]}

# Explicit alternate implementations, maintained independently of reserved IDs.
alternates = {
    "habeshafortune5": [BASE + "/changes/dedicated-resume/games/habesha"],
    "multihot5deluxe": [BASE + "/changes/dedicated-resume/games/deluxe"],
    "multihot10": [BASE + "/changes/multihot10-r2", BASE + "/changes/next-pair-20261119/mh10"],
    "safarisimba": [BASE + "/changes/safari-r3", BASE + "/changes/safari-live-r5", BASE + "/changes/next-pair-20261119/safari"],
    "multihot40": [BASE + "/changes/multihot40-live-r2"],
    "multihot20": [BASE + "/changes/batch01/multihot20", "codex-work/new-games90-20261123/m20", "codex-work/requested20-20261126/multi-hot-20"],
    "multihot100": ["codex-work/requested82-20261124/multi-hot-100"],
    "multihot5burnwilds": [BASE + "/changes/batch01/multihot5burnwilds", "codex-work/new-games90-20261123/burn-wilds"],
    "multihot5wild": [BASE + "/changes/batch01/audio-r3/multihot5wild"],
    "multihot5superwilds": [BASE + "/changes/batch01/audio-r3/multihot5superwilds", "codex-work/new-games90-20261123/superwilds"],
    "multihotwildways": [BASE + "/changes/batch01/audio-r3/multihotwildways"],
    "balloon": ["codex-work/live-balloon-state-fix-20261121"],
}

def inspect_package(path, kind):
    p = ROOT / path
    files = sorted(q for q in p.rglob("*") if q.is_file()) if p.is_dir() else []
    def code(q):
        s = q.relative_to(p).as_posix()
        return q.suffix in {".js", ".mjs", ".ts", ".tsx"} and not any(t in s for t in ("test", "evidence", "fixture", "browser-qa", "rules/verify"))
    modules = [q for q in files if code(q)]
    entries = [q.relative_to(ROOT).as_posix() for q in modules if q.name in {"main.mjs", "app.mjs", "game.mjs", "controller.mjs", "page.mjs", "browser-entry.mjs", "mh5deluxe-renderer.mjs", "habesha-renderer.mjs", "multihot40-app.mjs"}]
    tests = [q.relative_to(ROOT).as_posix() for q in files if ".test." in q.name]
    manifests = [q.relative_to(ROOT).as_posix() for q in files if q.name in {"assets-manifest.json", "release-manifest.json", "evidence-index.json", "publication-status.json", "specification.json", "frontend-route.json", "asset-pins.json", "source-verification.json"}]
    return {"path": path, "kind": kind, "exists": p.is_dir(), "files": len(files), "sourceModuleCount": len(modules), "entryCandidates": entries, "testFiles": tests, "manifestOrEvidenceFiles": manifests, "interpretation": "Source presence only; source module names do not prove complete gameplay, valid production wiring or publication."}

assert len(NAMES) == 72 and len(set(map(norm, NAMES))) == 72
assert not {"multihot5", "foxyhot20"}.intersection(map(norm, NAMES))
execution = ["Habesha Fortune 5"] + [n for n in NAMES if n != "Habesha Fortune 5"]
games = []
for ordinal, name in enumerate(NAMES, 1):
    key = norm(name)
    old, reg, batch = old_by_name.get(key), new_by_name.get(key), batch_by_name.get(key)
    packages = []
    if reg:
        packages.append(inspect_package(reg["modulePath"], "reserved_new_implementation"))
    packages.extend(inspect_package(p, "retained_distinct_implementation") for p in alternates.get(key, []))
    runtime = any(p["entryCandidates"] for p in packages)
    partial = any(p["files"] for p in packages)
    state = "IN_PROGRESS" if runtime else "MISSING_PARTS" if partial else "NOT_STARTED"
    games.append({
        "requestedOrdinal": ordinal, "executionOrdinal": execution.index(name) + 1,
        "name": name, "sourceKey": old["sourceKey"] if old else key,
        "priority": "verify_first" if key == "habeshafortune5" else "sequential_after_habesha",
        "status": state, "statusBasis": "Current source inventory, not an execution or acceptance claim.",
        "completionVerifiedByThisAudit": False, "liveChecksPerformedByThisAudit": False,
        "reference": {"officialPage": (reg or {}).get("reference", {}).get("officialPage") or (old or {}).get("reference", {}).get("officialPageUrl"), "officialDemo": (reg or {}).get("reference", {}).get("officialDemo") or (old or {}).get("reference", {}).get("officialDemoUrl"), "currentDemoReopened": False, "basis": "Retained dated source metadata; revalidate each exact current official demo before visual acceptance."},
        "routes": {"historicalAccount": (old or {}).get("routes", {}).get("account"), "reservedNew": (reg or {}).get("route"), "reservedRouteIsDeployedClaim": False},
        "gameIds": {"historicalBackend": (old or {}).get("progress", {}).get("backendGameId"), "reservedNew": (reg or {}).get("gameId")},
        "sourcePackages": packages,
        "historicalEvidence": {
            "inventory": {"path": LEGACY_PATH, "recordedAt": legacy["recordedAt"], "row": (old or {}).get("targetIndex"), "release": (old or {}).get("progress", {}).get("baselineReleaseId"), "script": (old or {}).get("progress", {}).get("baselineScript"), "recordedState": (old or {}).get("progress", {}).get("state")},
            "registry": {"path": REGISTRY_PATH, "recordedAt": registry["createdAt"], "recordedBuildStatus": (reg or {}).get("buildStatus"), "recordedTestStatus": (reg or {}).get("testStatus"), "recordedDeploymentStatus": (reg or {}).get("deploymentStatus")},
            "batchReadiness": {"path": READINESS_PATH, "asOf": readiness["asOf"], "recordedChecks": (batch or {}).get("verifiedChecks", []), "remainingGates": (batch or {}).get("remainingGates", [])},
        },
        "acceptanceStillRequired": ["current_official_reference_and_visual_flow", "isolated_control_audio_rejected_delayed_round_tests", "exact_published_manifest_asset_hashes", "nonfinancial_live_http_and_authenticated_ui_verification", "server_settlement_acceptance_from_authorized_operator_evidence"],
    })

report = {
    "schema": "zplay/resume72-source-audit/v1", "recordedAt": datetime.now(timezone.utc).isoformat(),
    "sourceCommit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
    "scope": {"requestedCount": 72, "authority": "Latest user directive: Habesha first, then remaining71; exact labels from retained explicit72 user list.", "protectedExcluded": ["Multi Hot 5", "Foxy Hot 20"], "executionOrder": execution, "historicalRosterDelta": {"native72InventoryOnly": [r["title"] for r in legacy["games"] if norm(r["title"]) not in set(map(norm, NAMES))], "requestedNotInNative72Inventory": [n for n in NAMES if norm(n) not in old_by_name], "noRouteOrSourceDeletion": True}},
    "summary": {"sourceInventoryStatuses": dict(Counter(g["status"] for g in games)), "statusScope": "Status covers the inspected dedicated source packages only. Absence here is not proof that no code exists in retained live Worker bundles or another historical checkout.", "completionAssessment": "No current completion conclusion is made by this source-only audit.", "realETBWagers": 0, "productionMutations": 0},
    "sources": [{"path": p, "sha256": hashlib.sha256((ROOT/p).read_bytes()).hexdigest()} for p in [LEGACY_PATH, REGISTRY_PATH, READINESS_PATH]],
    "games": games,
}
(OUT / "roster-source-audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"file": str(OUT / "roster-source-audit.json"), "games": len(games), "statuses": report["summary"]["sourceInventoryStatuses"], "historicalDelta": report["scope"]["historicalRosterDelta"]}, ensure_ascii=False))
