"""Offline planning audit. No product execution, credentials or network."""
import csv
import hashlib
import json
import re
import subprocess
import sys
from graphlib import TopologicalSorter
from pathlib import Path

base = Path(__file__).resolve().parent
root = base.parents[2]
prior = base.parent / "implementation-v1"
discovery = base.parent / "master-plan-v1"


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def object_pairs(pairs):
    doc = dict(pairs)
    check(len(pairs) == len(doc), "duplicate JSON key")
    return doc


def load(name):
    return json.loads((base / (name + ".json")).read_text(encoding="utf8"), object_pairs_hook=object_pairs)


def rows(name, directory=base):
    with (directory / (name + ".csv")).open(encoding="utf8", newline="") as handle:
        reader = csv.DictReader(handle, strict=True)
        check(len(reader.fieldnames) == len(set(reader.fieldnames)), name)
        result = list(reader)
        check(result and all(None not in r and None not in r.values() for r in result), name)
        return result


def index(records, key="id"):
    result = {row[key]: row for row in records}
    check(len(result) == len(records) and all(result), "duplicate or empty " + key)
    return result


def unique_path(path):
    return bool(path) and not re.search(r"(^/|:|\\|\.\.)", path)


def verify():
    subprocess.run([sys.executable, "-I", str(prior / "check.py")], check=True)
    sources = index(rows("SOURCE-MANIFEST"))
    units = index(rows("COPY-FIRST-MATRIX"), "unit")
    for item in rows("sources", discovery):
        check(all(item[x] == sources[item["id"]][x] for x in ("repo", "tree", "revision")), item["id"])
    for key, src in sources.items():
        if src["repo"] != "withheld":
            for col in ("revision", "tree"):
                check(re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", src[col]), key)
            check(src["tree"] != src["revision"], key)
    orders = index(load("WORK-ORDERS"))
    cases = index(load("ACCEPTANCE-TESTS"))
    features = index(rows("FEATURE-MATRIX"))
    graph = load("DEPENDENCIES")
    edges = {k: w["requires"] for k, w in orders.items()}
    check(edges == graph["edges"] and set(orders) == {f"W{i:02d}" for i in range(1, 47)}, "graph")
    check(set(TopologicalSorter(edges).static_order()) == set(orders), "unknown dependency")
    gates = index(load("RELEASE-GATES"))
    requirements = {k: g["depends"] + g.get("conditional", []) for k, g in gates.items()}
    check(set(TopologicalSorter(requirements).static_order()) == set(gates), "gate dependency")
    check(set(gates) == {x["gate"] for x in rows("gates", discovery)}, "lost gate")
    check(all(g["status"] == "unqualified" and g["require"] for g in gates.values()), "unsupported claim")
    seen, paths, packages, longest, weight, waves = set(), set(), set(), {}, {}, []
    for k, w in orders.items():
        deps = w["requires"]
        check(set(deps) <= seen and len(deps) == len(set(deps)), k + " sequence")
        check(bool(deps) == (k != "W01"), k + " root")
        seen.add(k)
        predecessor = max(deps, key=weight.get) if deps else None
        weight[k] = w["points"] + weight.get(predecessor, 0)
        longest[k] = longest.get(predecessor, []) + [k]
        wave = 1 + max((orders[d]["wave"] for d in deps), default=0)
        check(wave == w["wave"], k + " wave")
        if wave > len(waves):
            waves.append([])
        waves[wave-1].append(k)
        for col in "title objective value units inputs target test change contracts tests negative verify accept evidence performance privacy failure rollback done points blockers reuse".split():
            check(w[col], k + " " + col)
        check(w["gate"] in gates and all((base / f).is_file() for f in w["contracts"]), k)
        check(w["target"] in w["create"] and w["test"] in w["create"], k + " boundaries")
        for f in w["create"] + w["modify"] + w["remove"]:
            check(unique_path(f), f)
        for f in w["create"]:
            check(f not in paths, f)
            paths.add(f)
            if f.endswith("/package.json"):
                name = Path(f).parent.name
                check(name not in packages, "package collision " + name)
                packages.add(name)
        check(set(w["modify"]) <= paths, k + " unknown modification")
        check("node --test " + w["test"] in w["verify"], k + " command")
        check(w["tests"] and set(w["tests"]) == {i for i, t in cases.items() if t["work"] == k}, k + " tests")
        check(set(w["units"]) == {p["unit"] for p in w["inputs"]}, k + " unit mismatch")
        for p in w["inputs"]:
            u = units[p["unit"]]
            check(k in u["orders"].split("|") and w["target"] in u["targets"].split("|"), k + " join")
            check([p[j] for j in ("sha", "repo", "sourcePath", "symbols")] ==
                  [u[j] for j in ("commit", "repo", "path", "symbol")], k + " pin drift")
        check(set(w["requirements"]) == {i for i, f in features.items() if f["order"] == k}, k + " feature")
    check(waves == graph["waves"], "waves")
    for wave in waves:
        for k in wave:
            check(set(orders[k]["parallel"]) == set(wave) - {k}, k + " parallel")
    check(graph["critical"] == longest["W29"] and graph["weightedLength"] == weight["W29"], "critical")
    check(set(orders) - {d for ds in edges.values() for d in ds} == {"W29"}, "stranded order")
    for key, u in units.items():
        src = sources[u["key"]]
        check(all(u.values()) and u["commit"] == src["revision"] and u["repo"] == src["repo"], key)
        check(re.fullmatch("[0-9a-f]{40}", u["blob"]) and unique_path(u["path"]), key)
        check(all(key in orders[k]["units"] for k in u["orders"].split("|")), key)
    for key, row in cases.items():
        check(row["work"] in orders and all(row[x] for x in ("given", "when", "then", "forbid")), key)
        check(not row["forbid"].lower().startswith("no "), key + " inverted negative")
    for x in rows("fixtures", discovery):
        t = cases[x["id"]]
        check(t["journey"] == x["journey"] and t["then"] == x["expected"] and t["forbid"] == x["forbidden"], x)
    for key, f in features.items():
        check(f["test"] in orders[f["order"]]["tests"] and f["success"] == cases[f["test"]]["then"], key)
        check(set(f["units"].split("|")) <= set(orders[f["order"]]["units"]), key)
    check(len(features) == 302 and all(any(k.startswith(c) for k in features) for c in "ABCDEFGHIJKLMNX"), "scope")
    traces = rows("REQUIREMENTS-TRACEABILITY")
    check(len(set((x["scope"], x["id"]) for x in traces)) == len(traces), "duplicate trace")
    check({x["id"] for x in traces if x["scope"] == "feature"} == set(features), "missing feature")
    check({(x["id"], x["order"]) for x in traces if x["scope"] == "lineage"} ==
          {(x["group"] + "/" + x["legacy"], x["intake_order"]) for x in rows("lineage-map", prior)}, "lineage")
    check({x["id"].split("/")[0] for x in traces if x["scope"] == "prior"} ==
          set(index(rows("requirements", discovery))), "prior groups")
    for x in traces:
        check(x["test"] in orders[x["order"]]["tests"] and x["gate"] == orders[x["order"]]["gate"], x["id"])
        check((base / x["definition"]).is_file(), x["definition"])
    for file, count in (("UX", 22), ("PLATFORM-CAPABILITIES", 9), ("COMPETITOR-MATRIX", 27)):
        data = rows(file)
        check(len(data) == count and all(all(r.values()) for r in data), file)
        check(all(r.get("order", "W28") in orders for r in data), file)
    check({x["journey"] for x in rows("COMPETITOR-MATRIX")} == set(index(rows("journeys", discovery))), "comparison panel")
    def ancestors(k):
        return set(edges[k]).union(*(ancestors(d) for d in edges[k]))
    check({x["order"] for x in rows("UX")} <= ancestors("W44"), "missing UX owners")
    profile = graph["offlineCore"]
    for key in graph["profileVariants"]["physical"]:
        check(cases[key]["work"] == "W21" and {"W35","W42"} <= ancestors("W21"), "phone evidence")
    for key in graph["profileVariants"]["offlineCore"]:
        check(cases[key]["work"] in profile and "phone" not in cases[key]["given"], "offline fixture")
    check(set(TopologicalSorter(profile).static_order()) == set(profile) and
          not ({"W21","W35","W45"} & set(profile)) and "W35" in edges["W44"], "offline dependency")
    check(all(set(graph["offlineCore"][k]) <= set(profile) for k in profile), "profile missing dependency")
    rules = rows("FILE-PLAN")
    check({(r["order"], r["action"], r["path"]) for r in rules} ==
          {(k, a, p) for k, w in orders.items() for a in ("create", "modify", "remove", "staging") for p in w[a]}, "file plan")
    check({r["path"] for r in rules if r["action"]=="staging"} ==
          {u["destination"] for u in units.values() if u["destination"].startswith("vendor/")}, "staging")
    catalog = index(rows("CONNECTOR-MATRIX"))
    inventory = index(rows("inventory", discovery))
    check(catalog.keys() == inventory.keys() and len(catalog) == 22446, "lost connector")
    for k, item in catalog.items():
        check(all(item[x] == inventory[k][x] for x in ("source", "kind")), k)
        check(item["evidenceKey"].startswith(k+"/") and "Q18" in item["test"], k+" binding")
        check(item["owner"] in orders and set(item["test"].split("|")) <= set(cases), k)
        check(all(item[x] == "0" for x in "mapped implemented fixture sandbox live".split()), k + " unsupported")
    findings = index(load("REVIEW-FINDINGS"))
    check(len(cases) == 410 and len(units) == 76 and len(findings) == 43, "unexpected scope")
    for item in rows("review/intake") + rows("review/reaudit"):
        check(item["kind"] == "text" and (base.parent / item["input"]).is_file() and
              int(item["bytes"]) > 0 and re.fullmatch("[0-9a-f]{64}", item["digest"]), "review input")
    for k, finding in findings.items():
        check(finding["severity"] in ("Blocker", "Major", "Nit") and finding["resolution"], k)
        check(finding["status"] in ("applied", "contested", "declined") and finding["order"] in orders, k)
        check((base / finding["file"]).is_file() and (base / finding["raw"]).is_file(), k)
    for path in [root / "README.md", *base.rglob("*.md")]:
        txt = path.read_text(encoding="utf8")
        check(txt.strip() and not re.search(r"\b(TODO|FIXME|TBD)\b", txt), path)
        for ref in re.findall(r"\]\(([^)]+)\)", txt):
            if not ref.startswith("https://"):
                link = (path.parent / ref.split("#")[0]).resolve()
                check(link.is_relative_to(root) and link.is_file(), ref)
    lock = index(rows("audit"), "path")
    check(set(lock) == {f.relative_to(base).as_posix() for f in base.rglob("*")
                        if f.is_file() and f.name != "audit.csv"}, "audit inventory")
    for name, record in lock.items():
        digest = hashlib.sha256((base / name).read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        check(digest == record["sha256"], name + " drift")
    print(f"PASS · {len(features)} features, {len(orders)} orders, {len(cases)} scenarios, "
          f"{len(units)} units, {len(catalog)} inventory rows, {len(findings)} review findings. Planning only.")


if __name__ == "__main__":
    verify()
