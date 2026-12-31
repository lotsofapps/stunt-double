#!/usr/bin/env python3
"""Deterministic checks for the Stunt Double docs and gated app checks.

Each check first verifies the locked spec and design docs themselves: lock
markers, claim block shape, unique claim ids, Points to section hashes against
the current section text, screen names and file paths named in the docs,
relative links, and the Hummingbird stand-in contract.

For the gated integration checks that have a real app behind them, the doc
checks must pass and then the matching integration test runs against the built
service (`bun test`, pinned to .bun-version). That step may install packages
and build the apps inside the worktree when they are missing or stale.

Usage:
  verify-docs.py claim <CLAIM_ID> <SCOPE>
  verify-docs.py contract <CLAIM_ID>

Exit 0 on pass, 1 on failure. Doc checks use no network and write nothing.
"""

import hashlib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC_PATH = ROOT / "docs/spec.md"
DESIGN_PATH = ROOT / "docs/design/buyer-experience.md"

SCOPES = {"unit": "unit", "integration": "integration", "e2e": "E2E", "ui": "UI"}
ORACLES = {
    "assertion", "property", "differential", "formal", "aria",
    "screenshot", "metric", "review", "manual",
}
REQUIRED_FIELDS = ["rule", "pass", "reject", "verify", "points to", "from"]
CLAIM_ID_RE = re.compile(r"^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+[A-Za-z0-9]*):\s+(.+)$")
FIELD_RE = re.compile(r"^\s*[-*]\s+\*\*([A-Za-z][A-Za-z ]*?)\*\*\s*:\s*(.*)$")
KNOWN_FIELDS = {
    "rule", "pass", "reject", "verify", "points to", "from",
    "status", "replaced by",
}
LOCK_RE = re.compile(
    r"^\s*<!--\s*([A-Za-z][A-Za-z0-9_-]*):locked:([0-9a-f]+)\s+([0-9-]+)(?:\s+type=([a-z0-9-]+))?\s*-->\s*$"
)
POINTER_RE = re.compile(r"^([^\s#]+)#(\S+?)\s*@\s*sha256:([0-9a-f]{64})$")
SCREEN_RE = re.compile(r"\b(?:0[1-9]b?|1[0-8])-[a-z][a-z0-9-]*\b")


class Errors:
    def __init__(self):
        self.items = []

    def add(self, message):
        self.items.append(message)

    def check(self, cond, message):
        if not cond:
            self.add(message)
        return cond


def line_spans(data):
    spans = []
    start = 0
    for i, b in enumerate(data):
        if b == 0x0A:
            spans.append((start, i))
            start = i + 1
    if start < len(data):
        spans.append((start, len(data)))
    return spans


def strip_inline(text):
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"`([^`]*)`", r"\1", text)
    text = re.sub(r"(\*\*|__)(.*?)\1", r"\2", text)
    text = re.sub(r"(?<!\w)([*_])(.*?)\1(?!\w)", r"\2", text)
    text = re.sub(r"<[^>]+>", "", text)
    return text


def slugify(text):
    s = strip_inline(text).strip().lower()
    s = re.sub(r"[^\w\- ]", "", s, flags=re.UNICODE)
    return s.replace(" ", "-")


def extract_sections(data):
    """Return headings with byte ranges and sha256, matching spec-gate."""
    spans = line_spans(data)
    raw = []
    fence = None
    for idx, (a, b) in enumerate(spans):
        line = data[a:b].decode("utf-8").rstrip("\r")
        t = line.strip()
        if fence is not None:
            m = re.match(r"^(`{3,}|~{3,})\s*$", t)
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence):
                fence = None
            continue
        m = re.match(r"^(`{3,}|~{3,})", t)
        if m:
            fence = m.group(1)
            continue
        hm = re.match(r"^(#{1,6})\s+(.*?)\s*#*\s*$", line)
        if hm:
            raw.append((len(hm.group(1)), hm.group(2), idx + 1, a))
    headings = []
    for i, (level, text_, line_no, start) in enumerate(raw):
        end = len(data)
        for j in range(i + 1, len(raw)):
            if raw[j][0] <= level:
                end = raw[j][3]
                break
        headings.append({
            "level": level,
            "text": strip_inline(text_).strip(),
            "slug": slugify(text_),
            "line": line_no,
            "start": start,
            "end": end,
            "sha256": hashlib.sha256(data[start:end]).hexdigest(),
        })
    return headings


def lock_marker(data, path, errors):
    spans = line_spans(data)
    fence = None
    found = None
    for i, (a, b) in enumerate(spans):
        line = data[a:b].decode("utf-8").rstrip("\r")
        t = line.strip()
        if fence is not None:
            m = re.match(r"^(`{3,}|~{3,})\s*$", t)
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence):
                fence = None
            continue
        m = re.match(r"^(`{3,}|~{3,})", t)
        if m:
            fence = m.group(1)
            continue
        m = LOCK_RE.match(line)
        if m:
            found = {"namespace": m.group(1), "sha": m.group(2), "date": m.group(3), "type": m.group(4), "line": i + 1}
            break
    errors.check(found is not None, f"{path}: no lock marker found")
    if found:
        errors.check(found["type"] == "spec" if path == "docs/spec.md" else found["type"] == "visual-design",
                     f"{path}:{found['line']}: lock marker type={found['type']}")
        errors.check(len(found["sha"]) >= 7, f"{path}:{found['line']}: lock marker sha too short")
        errors.check(re.match(r"^\d{4}-\d{2}-\d{2}$", found["date"]) is not None,
                     f"{path}:{found['line']}: lock marker date {found['date']}")
    return found


def parse_verify(value):
    parts = [p.strip() for p in value.split("|")]
    if len(parts) < 2:
        return None, "expected `<scope> | oracle: <oracle> | double allowed: <...>`"
    scopes = []
    oracle = None
    double = None
    if parts[0] == "":
        return None, "missing scope"
    for s in parts[0].split(","):
        c = SCOPES.get(s.strip().lower())
        if not c:
            return None, f"unknown scope: {s.strip()}"
        if c in scopes:
            return None, f"duplicate scope: {c}"
        scopes.append(c)
    for p in parts[1:]:
        if p == "":
            return None, "empty Verify segment"
        m = re.match(r"^oracle\s*:\s*(.+)$", p, re.I)
        if m:
            if oracle is not None:
                return None, "duplicate oracle"
            oracle = m.group(1).strip().lower()
            if oracle not in ORACLES:
                return None, f"unknown oracle: {oracle}"
            continue
        m = re.match(r"^double allowed\s*:\s*(.+)$", p, re.I)
        if m:
            if double is not None:
                return None, "duplicate double allowed"
            double = m.group(1).strip().lower()
            continue
        return None, f"unknown Verify segment: {p}"
    if oracle is None:
        return None, "missing oracle"
    has_integration = "integration" in scopes
    if double is not None and double not in ("yes", "no", "n/a"):
        return None, f"invalid double allowed: {double}"
    if has_integration:
        if double is None:
            double = "no"
        elif double == "n/a":
            return None, "integration claim must say double allowed yes or no"
    else:
        if double is not None and double != "n/a":
            return None, "double allowed is only yes/no for integration, n/a otherwise"
        double = "n/a"
    return {"scopes": scopes, "oracle": oracle, "double": double}, None


def parse_pointers(value):
    v = value.strip()
    if v == "none":
        return [], True, None
    if v == "":
        return None, False, "empty Points to"
    out = []
    for raw in v.split(";"):
        part = raw.strip()
        if part == "":
            return None, False, "empty pointer in list"
        if part == "none":
            return None, False, '"none" beside other pointers'
        m = POINTER_RE.match(part)
        if not m:
            return None, False, f"malformed pointer: {part}"
        out.append({"document": m.group(1), "section": m.group(2), "sha256": m.group(3), "raw": part})
    return out, False, None


def parse_claims(data, path, errors):
    text = data.decode("utf-8")
    headings = extract_sections(data)
    claims = {}
    order = []
    claim_headings = 0
    for h in headings:
        if h["level"] != 3:
            continue
        m = CLAIM_ID_RE.match(h["text"])
        if not m:
            continue
        cid, title = m.group(1), m.group(2).strip()
        claim_headings += 1
        if cid in claims:
            errors.add(f"{path}:{h['line']}: duplicate claim id {cid}")
            continue
        slice_text = data[h["start"]:h["end"]].decode("utf-8")
        lines = slice_text.split("\n")
        fields = {}
        current = None
        for i, raw_line in enumerate(lines[1:], start=1):
            line_no = h["line"] + i
            fm = FIELD_RE.match(raw_line)
            if fm:
                name = re.sub(r"\s+", " ", fm.group(1).strip().lower())
                if name not in KNOWN_FIELDS:
                    current = None
                    continue
                if name in fields:
                    errors.add(f"{path}:{line_no}: duplicate field {name} in {cid}")
                    current = None
                    continue
                fields[name] = {"value": fm.group(2).strip(), "line": line_no}
                current = name
                continue
            if raw_line.strip() == "" or raw_line.strip().startswith("#"):
                current = None
                continue
            if current is not None and re.match(r"^\s+\S", raw_line):
                fields[current]["value"] = (fields[current]["value"] + " " + raw_line.strip()).strip()
        status = fields.get("status", {}).get("value", "").strip().lower()
        errors.check(status == "current", f"{path}:{h['line']}: {cid} Status is {status or 'missing'}, expected current")
        for req in REQUIRED_FIELDS:
            f = fields.get(req)
            errors.check(f is not None and f["value"] != "",
                         f"{path}:{h['line']}: {cid} missing or empty field: {req}")
        verify = None
        if "verify" in fields:
            verify, verr = parse_verify(fields["verify"]["value"])
            errors.check(verify is not None, f"{path}:{fields['verify']['line']}: {cid} Verify: {verr}")
        pointers = []
        points_none = False
        if "points to" in fields:
            pointers, points_none, perr = parse_pointers(fields["points to"]["value"])
            errors.check(pointers is not None, f"{path}:{fields['points to']['line']}: {cid} Points to: {perr}")
            pointers = pointers or []
        if verify is None:
            continue
        rule = fields.get("rule", {}).get("value", "")
        pass_ = fields.get("pass", {}).get("value", "")
        reject = fields.get("reject", {}).get("value", "")
        from_ = fields.get("from", {}).get("value", "")
        claims[cid] = {
            "id": cid, "title": title, "line": h["line"], "rule": rule, "pass": pass_,
            "reject": reject, "from": from_, "scopes": verify["scopes"],
            "oracle": verify["oracle"], "double": verify["double"],
            "pointers": pointers, "points_none": points_none,
            "text": rule + " " + pass_ + " " + reject + " " + from_,
            "block_text": slice_text,
        }
        order.append(cid)
    errors.check(len(claims) > 0, f"{path}: no claim blocks found")
    errors.check(len(claims) == claim_headings,
                 f"{path}: {claim_headings} claim headings but {len(claims)} unique claim blocks")
    return claims, order


def check_pointers(claims, spec_sections, design_sections, errors):
    for cid in claims:
        for p in claims[cid]["pointers"]:
            doc = p["document"]
            if doc == "docs/spec.md":
                secs = spec_sections
            elif doc == "docs/design/buyer-experience.md":
                secs = design_sections
            else:
                errors.add(f"{cid}: Points to unknown document {doc}")
                continue
            matches = [h for h in secs if h["slug"] == p["section"]]
            if len(matches) == 0:
                errors.add(f"{cid}: Points to section not found: {doc}#{p['section']}")
                continue
            if len(matches) > 1:
                errors.add(f"{cid}: Points to section is ambiguous: {doc}#{p['section']}")
                continue
            h = matches[0]
            if h["sha256"] != p["sha256"]:
                errors.add(
                    f"{cid}: stale Points to {doc}#{p['section']} recorded={p['sha256'][:12]} current={h['sha256'][:12]}"
                )


def check_design_files(design_text, errors):
    phone_pngs = sorted(p.name for p in (ROOT / "docs/design/phone").glob("*.png"))
    desktop_pngs = sorted(p.name for p in (ROOT / "docs/design/desktop").glob("*.png"))
    m = re.search(r"Phone has (\d+) screens\b", design_text)
    errors.check(m is not None, "design: 'Phone has N screens' sentence missing")
    if m:
        errors.check(int(m.group(1)) == len(phone_pngs),
                     f"design: says phone has {m.group(1)} screens, found {len(phone_pngs)} PNGs")
    m = re.search(r"Desktop has (\d+) screens\b", design_text)
    errors.check(m is not None, "design: 'Desktop has N screens' sentence missing")
    if m:
        errors.check(int(m.group(1)) == len(desktop_pngs),
                     f"design: says desktop has {m.group(1)} screens, found {len(desktop_pngs)} PNGs")
    return phone_pngs + desktop_pngs


def check_screen_tokens(text, doc_name, design_slugs, screen_pngs, errors):
    for tok in sorted(set(SCREEN_RE.findall(text))):
        if tok in design_slugs or re.match(r"^\d+-(?:minute|pins)$", tok):
            continue
        errors.check(
            any(tok in name for name in screen_pngs),
            f"{doc_name}: screen {tok} names no PNG under docs/design/phone or desktop",
        )


def check_paths_and_links(doc_path, text, errors):
    # Relative markdown links outside code spans and fences.
    stripped = re.sub(r"```.*?```", "", text, flags=re.S)
    stripped = re.sub(r"`[^`]*`", "", stripped)
    for m in re.finditer(r"!?\[[^\]]*\]\(([^)]+)\)", stripped):
        target = m.group(1).strip().split()[0]
        if target.startswith(("http://", "https://", "mailto:", "#", "/")):
            continue
        target = target.split("#", 1)[0]
        if not target:
            continue
        if not (doc_path.parent / target).exists():
            errors.add(f"{doc_path.relative_to(ROOT)}: broken relative link {target}")
    # Backticked repo paths and asset names.
    for span in sorted(set(re.findall(r"`([^`]+)`", text))):
        if span.startswith("/") or span.startswith("http"):
            continue
        if span.startswith("docs/"):
            errors.check((ROOT / span).exists(), f"{doc_path.relative_to(ROOT)}: path does not exist: {span}")
            continue
        if span.endswith((".png", ".html", ".css", ".py")):
            base = span.rsplit("/", 1)[-1]
            # Prune generated/install trees: they hold no doc asset, and a
            # concurrent app check may be installing or building in them.
            hits = []
            for dirpath, dirnames, filenames in os.walk(ROOT):
                dirnames[:] = [d for d in dirnames if d not in (".git", "node_modules", "dist")]
                if base in filenames:
                    hits.append(Path(dirpath) / base)
            errors.check(bool(hits), f"{doc_path.relative_to(ROOT)}: file does not exist: {span}")


def common_checks(errors):
    errors.check(SPEC_PATH.is_file(), "docs/spec.md missing")
    errors.check(DESIGN_PATH.is_file(), "docs/design/buyer-experience.md missing")
    if not (SPEC_PATH.is_file() and DESIGN_PATH.is_file()):
        return None, None, None, None, None

    spec_bytes = SPEC_PATH.read_bytes()
    design_bytes = DESIGN_PATH.read_bytes()
    spec_text = spec_bytes.decode("utf-8")
    design_text = design_bytes.decode("utf-8")

    lock_marker(spec_bytes, "docs/spec.md", errors)
    lock_marker(design_bytes, "docs/design/buyer-experience.md", errors)

    spec_sections = extract_sections(spec_bytes)
    design_sections = extract_sections(design_bytes)
    errors.check(len(spec_sections) > 0, "docs/spec.md: no headings parsed")
    errors.check(len(design_sections) > 0, "docs/design/buyer-experience.md: no headings parsed")

    claims, order = parse_claims(spec_bytes, "docs/spec.md", errors)
    check_pointers(claims, spec_sections, design_sections, errors)

    screen_pngs = check_design_files(design_text, errors)
    design_slugs = {h["slug"] for h in design_sections}
    check_screen_tokens(spec_text, "docs/spec.md", design_slugs, screen_pngs, errors)
    check_screen_tokens(design_text, "docs/design/buyer-experience.md", design_slugs, screen_pngs, errors)
    check_paths_and_links(SPEC_PATH, spec_text, errors)
    check_paths_and_links(DESIGN_PATH, design_text, errors)

    # Every claim referenced in the non-negotiable/KPI text must exist.
    for m in re.finditer(r"\bSD-[A-Z]+-\d+\b", spec_text):
        errors.check(m.group(0) in claims, f"docs/spec.md: reference to unknown claim {m.group(0)}")

    return spec_text, design_text, claims, order, design_sections


def check_claim(claim_id, scope, errors):
    spec_text, design_text, claims, order, _ = common_checks(errors)
    if claims is None:
        return
    if not errors.check(claim_id in claims, f"claim not found: {claim_id}"):
        return
    claim = claims[claim_id]
    errors.check(scope in claim["scopes"],
                 f"{claim_id}: Verify line does not declare scope {scope} (has {', '.join(claim['scopes'])})")
    errors.check(claim["rule"] != "" and claim["pass"] != "" and claim["reject"] != "",
                 f"{claim_id}: Rule, Pass and Reject must all be non-empty")
    errors.check(claim["points_none"] or len(claim["pointers"]) > 0,
                 f"{claim_id}: Points to must be a pointer list or none")
    # A claim that points at the design must name concrete screens or sections.
    if scope == "UI":
        tokens = [t for t in SCREEN_RE.findall(claim["text"])
                  if not re.match(r"^\d+-(?:minute|pins)$", t)]
        screen_pngs = [p.name for p in (ROOT / "docs/design").rglob("*.png")]
        for tok in tokens:
            errors.check(any(tok in n for n in screen_pngs),
                         f"{claim_id}/UI: screen {tok} names no PNG under docs/design")
    if scope == "E2E":
        outside = spec_text.replace(claim["block_text"], "")
        errors.check(
            re.search(r"\b" + re.escape(claim_id) + r"\b", outside) is not None,
            f"{claim_id}/E2E: claim is not referenced by the flow, outcome, or KPI sections",
        )
    if scope == "integration" and claim["double"] == "yes":
        errors.check("Hummingbird stand-in" in spec_text,
                     "spec: Hummingbird stand-in paragraph missing")
        errors.check("SD-HB-12" in claims, "spec: SD-HB-12 missing")


def check_contract(claim_id, errors):
    spec_text, design_text, claims, order, _ = common_checks(errors)
    if claims is None:
        return
    if not errors.check(claim_id in claims, f"claim not found: {claim_id}"):
        return
    claim = claims[claim_id]
    errors.check("integration" in claim["scopes"], f"{claim_id}: contract check needs integration scope")
    errors.check(claim["double"] == "yes", f"{claim_id}: contract check needs double allowed: yes")
    clause = (
        "Hummingbird stand-in: an integration claim whose Verify line says `double allowed: yes` "
        "may use a stand-in for the Hummingbird Usage API only while SD-HB-12 passes for that stand-in."
    )
    errors.check(clause in spec_text, "spec: the Hummingbird stand-in clause is missing or changed")
    hb12 = claims.get("SD-HB-12")
    if errors.check(hb12 is not None, "spec: SD-HB-12 (stand-in contract) missing"):
        errors.check(hb12["oracle"] == "differential",
                     f"SD-HB-12: oracle is {hb12['oracle']}, expected differential")
        errors.check(hb12["double"] == "no", f"SD-HB-12: double allowed is {hb12['double']}, expected no")
        for term in ("hold", "settle", "release"):
            errors.check(term in hb12["rule"], f"SD-HB-12: Rule does not name {term}")


APP_CHECKS = {
    ("claim", "SD-HB-01", "integration"): ["tests/integration/use-link.integration.test.ts"],
    ("claim", "SD-HB-01", "UI"): ["tests/ui/use-link.ui.test.ts"],
    ("claim", "SD-HB-02", "integration"): ["tests/integration/page-reload.integration.test.ts"],
    ("claim", "SD-HB-03", "integration"): [
        "tests/integration/hold.integration.test.ts",
        "tests/integration/job-links.integration.test.ts",
    ],
    ("claim", "SD-HB-04", "integration"): ["tests/integration/hold-outcomes.integration.test.ts"],
    ("claim", "SD-HB-04", "UI"): ["tests/ui/hold-screens.ui.test.ts"],
    ("claim", "SD-HB-07", "unit"): ["apps/service/test/hold-timing.test.ts"],
    ("claim", "SD-HB-07", "integration"): ["tests/integration/hold-timing.integration.test.ts"],
    ("claim", "SD-HB-08", "integration"): [
        "tests/integration/repeats.integration.test.ts",
        "tests/integration/hold-outcomes.integration.test.ts",
    ],
    ("claim", "SD-HB-08", "E2E"): ["tests/ui/repeats.ui.test.ts"],
    ("claim", "SD-HB-12", "integration"): ["tests/integration/hb12-differential.integration.test.ts"],
    ("claim", "SD-HB-10", "integration"): ["tests/integration/availability.integration.test.ts"],
    ("claim", "SD-IN-01", "unit"): ["apps/service/test/photo-validation.test.ts"],
    ("claim", "SD-IN-01", "integration"): ["tests/integration/input-photos.integration.test.ts"],
    ("claim", "SD-IN-02", "unit"): ["apps/service/test/photo-validation.test.ts"],
    ("claim", "SD-IN-02", "integration"): ["tests/integration/input-photos.integration.test.ts"],
    ("claim", "SD-IN-03", "unit"): ["apps/service/test/catalog-validation.test.ts"],
    ("claim", "SD-IN-03", "integration"): ["tests/integration/input-catalog.integration.test.ts"],
    ("claim", "SD-IN-04", "unit"): ["apps/service/test/text-validation.test.ts"],
    ("claim", "SD-IN-04", "integration"): ["tests/integration/input-text.integration.test.ts"],
    ("claim", "SD-NG-04", "integration"): ["tests/integration/config.integration.test.ts"],
    ("contract", "SD-NG-04"): ["tests/integration/config.integration.test.ts"],
}


def fail(errors):
    for e in errors.items:
        print(f"FAIL: {e}", file=sys.stderr)
    return 1


def find_bun(errors):
    override = os.environ.get("BUN", "").strip()
    bun = override or shutil.which("bun")
    if not bun:
        errors.add("bun not found on PATH; install the pinned Bun from .bun-version")
        return None
    if not os.path.isfile(bun) or not os.access(bun, os.X_OK):
        errors.add(f"bun is not executable: {bun}")
        return None
    version_file = ROOT / ".bun-version"
    if not version_file.is_file():
        errors.add(".bun-version is missing")
        return None
    pinned = version_file.read_text(encoding="utf-8").strip()
    try:
        result = subprocess.run(
            [bun, "--version"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, timeout=30,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        errors.add(f"could not run bun --version: {exc}")
        return None
    found = result.stdout.strip()
    if result.returncode != 0 or found != pinned:
        errors.add(f"Bun {pinned} is required (.bun-version); found {found or 'unknown'} at {bun}")
        return None
    return bun


def run_app_check(key, errors):
    test_files = APP_CHECKS[key]
    for rel in test_files:
        if not (ROOT / rel).is_file():
            errors.add(f"app check file missing: {rel}")
            return
    bun = find_bun(errors)
    if bun is None:
        return
    env = dict(os.environ)
    env["PATH"] = str(Path(bun).parent) + os.pathsep + env.get("PATH", "")
    display = "bun test " + " ".join(test_files)
    try:
        result = subprocess.run(
            [bun, "test"] + test_files,
            cwd=str(ROOT), env=env,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, timeout=300,
        )
    except subprocess.TimeoutExpired:
        errors.add(f"app check timed out after 300s: {display}")
        return
    except OSError as exc:
        errors.add(f"app check could not start: {exc}")
        return
    if result.returncode != 0:
        output = result.stdout.strip()
        if len(output) > 8000:
            output = output[-8000:]
        errors.add(f"app check failed (exit {result.returncode}): {display}\n{output}")
        return
    print(f"ok: app check passed: {display}")


def main(argv):
    key = None
    if len(argv) == 4 and argv[1] == "claim":
        claim_id, scope = argv[2], argv[3]
        if scope not in ("unit", "integration", "E2E", "UI"):
            print(f"verify-docs: unknown scope: {scope}", file=sys.stderr)
            return 2
        errors = Errors()
        check_claim(claim_id, scope, errors)
        key = ("claim", claim_id, scope)
    elif len(argv) == 3 and argv[1] == "contract":
        errors = Errors()
        check_contract(argv[2], errors)
        key = ("contract", argv[2])
    else:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if errors.items:
        return fail(errors)
    if key in APP_CHECKS:
        run_app_check(key, errors)
        if errors.items:
            return fail(errors)
    print(f"ok: {' '.join(argv[1:])}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
