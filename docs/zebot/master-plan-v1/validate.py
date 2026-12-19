"""Offline checks for the discovery snapshot. Does not run a product."""
from pathlib import Path
import csv
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def table(name):
    with (ROOT / (name + ".csv")).open(encoding="utf8", newline="") as f:
        result = list(csv.DictReader(f))
    require(result and all(None not in row and None not in row.values() for row in result), name)
    return result


def unique(rows, *keys):
    values = [tuple(row[key] for key in keys) for row in rows]
    require(len(values) == len(set(values)), f"repeated key {keys}")
    return {v[0] for v in values} if len(keys) == 1 else set(values)


def check_graph(graph):
    done = set()
    def visit(key, path):
        require(key in graph, f"missing dependency {key}")
        require(key not in path, f"cycle {path} -> {key}")
        if key not in done:
            for dep in graph[key]:
                visit(dep, path + [key])
            done.add(key)
    for key in graph:
        visit(key, [])


def validate():
    sources = table("sources")
    refs = unique(sources, "id")
    require(len(refs) == 190, "source census")
    for r in sources:
        require(r["decision"] == "HOLD", "unapproved source decision")
        for key in ("copy", "modify", "brand", "distribute", "host"):
            require(r[key] == "pending", "unsupported clearance")
        for key in ("revision", "tree"):
            if r["repo"] == "withheld":
                require(r[key] == "withheld", "redaction")
            else:
                require(re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", r[key]), r["id"])
    files = table("prior-files")
    old = unique(files, "id")
    require(old == {f"S{i:02}" for i in range(1, 33)}, "prior files")
    require(all(r["source"] in refs for r in files), "file source")
    for r in table("reuse"):
        require(r["evidence"] in refs | old | {"ZB", "OC", "AD"}, "reuse source")
        require(r["retained proof"] and r["remaining work"], "missing comparison")
    journey = unique(table("journeys"), "id")
    cases = table("fixtures")
    unique(cases, "id")
    require(journey == {f"J{i:02}" for i in range(1, 20)} == {x["journey"] for x in cases}, "test gaps")
    require(all(all(x.values()) for x in cases), "missing test oracle")
    gates = table("gates")
    names = unique(gates, "gate")
    check_graph({x["gate"]: x["requires"].split("|") if x["requires"] else [] for x in gates})
    for g in gates:
        require(g["status"] == "blocked" and g["missing_proof"] and not g["evidence"], "unsupported gate")
    requirements = table("requirements")
    require(unique(requirements, "id") == set("ABCDEFGHI") | {"MCP", "COPY", "TRIAL"}, "founder coverage")
    for r in requirements:
        require(set(r["journeys"].split("|")) <= journey and r["gate"] in names, "missing target")
    legacy = table("lineage")
    unique(legacy, "group", "legacy")
    require(len(legacy) == 1495, "lineage")
    orders = {r["legacy"] for r in legacy if r["group"] == "Orcel order"}
    require(len(orders) == 41, "orders")
    for group, prefix, size, width in [("assistant", "ZB", 12, 2), ("feature", "FS", 16, 2),
                                       ("mirror", "AM", 265, 3)]:
        require({x["legacy"] for x in legacy if x["group"] == group} ==
                {f"{prefix}{i:0{width}}" for i in range(1, size + 1)}, group)
    cases_oc = {r["legacy"] for r in legacy if r["group"] == "Orcel case"}
    old_oc = {f"F{i:03}" for i in range(1, 122)}
    require(len(cases_oc) == 162 and old_oc <= cases_oc, "original Orcel cases")
    require(all(k.startswith("V4.") for k in cases_oc - old_oc), "V4 cases")
    for r in legacy:
        require(r["anchor"] in journey | {"rights", "native", "enrolment", "Build context"}, r["legacy"])
        require(set(r["evidence"].split("|")) <= refs | old | orders | {"", "HOLD"}, r["legacy"])
    inv = table("inventory")
    ids = unique(inv, "id")
    unique(inv, "source", "kind", "app", "operation", "locator")
    require(len(ids) == 22446, "source rows")
    require(all(r["qualified"] == "no" and r["source"] in refs | {"OC", "ZB", "WEB"} for r in inv), "qualification")
    kind = lambda name: [r for r in inv if r["kind"] == name]
    endpoints = kind("endpoint")
    require(len(unique(endpoints, "operation")) == 768 and len({r["app"] for r in endpoints}) == 36, "endpoint lock")
    require({"V4." + s for s in unique(kind("proposal"), "operation")} == cases_oc - old_oc, "V4 projection")
    require(len(kind("proposal")) == 41 and len(kind("native")) == 86, "native")
    require(len(kind("node")) + len(kind("trigger-lead")) == 542 and len(kind("credential")) == 453, "n8n")
    grants = table("n8n-scopes")
    scope_edges = unique(grants, "tool", "scope")
    tools = unique(kind("instance-MCP"), "operation")
    require(len(tools) == 95 and len(scope_edges) == 119 and len({v["scope"] for v in grants}) == 23, "scopes")
    require(scope_edges == {(r["operation"], s) for r in kind("instance-MCP") for s in r["credential"].split("|")}, "scope drift")
    hosted = table("hosted")
    require(unique(hosted, "toolkit") == unique(kind("toolkit"), "app") and len(hosted) == 2573, "directory")
    ap = table("piece-names")
    unique(ap, "app", "kind", "literal")
    require(len(ap) == 11375 and unique(ap, "inventory") <= ids, "piece definitions")
    index = {r["id"]: r for r in inv}
    for row in ap:
        origin = index[row["inventory"]]
        require((origin["source"], origin["app"], origin["operation"]) == ("R001", row["app"], row["symbol"]), "piece join")
    links = table("translation")
    unique(links, "inventory", "target")
    require({x["inventory"] for x in links} == ids, "unaccounted inventory")
    require(all(x["trial"] in journey and x["proof"] == "unverified" for x in links), "translation proof")
    require(len({x["inventory"] for x in links if x["target"] != "unresolved"}) == 57, "mapping coverage")
    for file in ROOT.glob("*.md"):
        for target in re.findall(r"\]\(([^)]+)\)", file.read_text(encoding="utf8")):
            require(target.startswith("https://") or (ROOT / target).is_file(), target)
    expected = json.loads((ROOT / "snapshot.json").read_text(encoding="utf8"))
    actual = {f.name: hashlib.sha256(f.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
              for f in ROOT.iterdir() if f.suffix in (".md", ".csv", ".py")}
    require(actual == expected, "snapshot changed, reconcile against source before rebaselining")
    print(f"Discovery snapshot consistent: {len(ids)} rows, {len(legacy)} prior references, {len(journey)} journeys")
    print(f"All {len(gates)} gates blocked. No design approval or live parity established.")


if __name__ == "__main__":
    validate()
