"""Offline cross-check for the execution inventory. Does not authorize tools."""
import argparse
import collections
import csv
import hashlib
import json
from pathlib import Path
import re

here = Path(__file__).resolve().parent
plan = here.parent / "master-plan-v2"

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))

def require(condition, message):
    if not condition:
        raise ValueError(message)

def diff(old, new):
    before = {x["id"]: x for x in old}
    after = {x["id"]: x for x in new}
    return {
        "added": sorted(after.keys() - before.keys()),
        "removed": sorted(before.keys() - after.keys()),
        "changed": sorted(k for k in before.keys() & after.keys() if before[k] != after[k]),
    }

def check_nod(root, apps, fallback):
    src = root / "src"
    definitions = {f.parent.parent.name: f for f in (src / "apps").glob("*/io.n8n.nod/app.json")}
    require(set(definitions) == {x["app"] for x in apps}, "Nod shipped app inventory changed")
    for app in apps:
        path = definitions[app["app"]]
        connection = load(path)["connection"]
        require(connection["type"] == "mcp", "transport changed")
        if "server" in connection:
            server = load(path.parent.parent / "mcp.json")["mcpServers"][connection["server"]]
            require(server["type"] == "streamable-http", "MCP transport changed")
            endpoint = server["url"]
        else:
            endpoint = "owner n8n instance" + connection["endpoint"]["path"]
        require(endpoint == app["endpoint"], "service origin changed")
        require(" or ".join(connection["authentication"]) == app["auth"], "authentication changed")
        contract = path.with_name("contract.json")
        digest = hashlib.sha256(contract.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        require(digest == app["contractDigest"] and load(contract)["tool"]["name"] == app["contract"],
                "example changed for " + app["app"])
    text = (src / "providers/composio/metadata.ts").read_text(encoding="utf-8")
    match = re.search(r"export const composioToolkits\s*=\s*\[(.*?)\]", text, re.S)
    require(match and re.findall(r"""['"]([a-z0-9_]+)['"]""", match[1]) == fallback,
            "Nod built-in service list changed")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--nod", type=Path, help="approved Nod source tree, read only")
    parser.add_argument("--previous", type=Path, help="previous feature-parity.csv to compare")
    args = parser.parse_args()
    data = rows(here / "feature-parity.csv")
    inv = load(here / "inventory.json")
    apps = load(here / "nod-apps.json")
    ops = rows(here / "nod-direct.csv")
    kits = rows(here / "composio-public.csv")
    feature = {f["id"]: f for f in rows(plan / "FEATURE-MATRIX.csv")}
    orders = {w["id"] for w in load(plan / "WORK-ORDERS.json")}
    supplement = load(here / "supplemental-orders.json")
    for w in supplement["orders"]:
        require(set(w["requires"]) <= orders and w["id"] not in orders, w["id"])
        orders.add(w["id"])
    require(len(data) == inv["rows"] == len({x["id"] for x in data}), "duplicate or missing ID")
    require(collections.Counter(x["product"] for x in data) == inv["product"], "product count drift")
    require(collections.Counter(x["status"] for x in data) == inv["status"], "status count drift")
    counts = collections.defaultdict(collections.Counter)
    seen = set()
    for x in data:
        key = (x["product"], x["platform"], x["dependency"], x["behavior"])
        require(key not in seen and x["source"].startswith("https://"), str(key))
        seen.add(key)
        require(all(x[k] for k in ("zeBehavior","revision","reuse","negative","evidence","status","gap")), x["id"])
        require(x["plan"] in feature and set(x["order"].split("|")) <= orders, x["id"])
        require(feature[x["plan"]]["test"] in x["acceptance"].split() and x["id"] in x["acceptance"], x["id"])
        if x["kind"] in {"tool","resource","definition","catalog","fallback"}:
            require(bool(x["dataPath"]), "missing data path")
        if x["status"] == "verified":
            require(x["evidence"] != "pending", "untested row promoted")
        group = counts[(x["product"], x["platform"])]
        group["total"] += 1
        group["verified"] += int(x["status"] == "verified")
    require(len(apps) == inv["direct"]["apps"], "app count")
    require(len(ops) == len({(x["app"], x["name"]) for x in ops}), "duplicate operation")
    require(sum(x["kind"] == "resource" for x in ops) == inv["direct"]["resources"], "resources")
    require(sum(x["kind"] == "tool" for x in ops) == inv["direct"]["tools"], "tools")
    require(sum(x["contract"] == "True" for x in ops) == inv["direct"]["samples"], "samples")
    direct = {(x["dependency"].split(" / ")[0].lower(), x["kind"], x["behavior"])
              for x in data if x["product"] == "Nod" and x["kind"] in {"tool","resource"}}
    require(sum(x["product"] == "Nod" and x["kind"] in {"tool","resource"} for x in data)
            == len(direct), "duplicated direct platform")
    require(direct == {(x["app"], x["kind"], x["name"]) for x in ops}, "operation drift")
    for app in apps:
        known = [x for x in ops if x["app"] == app["app"]]
        require([x["name"] for x in known if x["contract"] == "True"] == [app["contract"]], "sample drift")
        require(sum(x["kind"] == "tool" for x in known) == app["knownTools"], "per-app count")
    summary = inv["composio"]
    require(len(kits) == len({x["toolkit"] for x in kits}) == summary["candidates"], "toolkits")
    require(sum(int(x["publicTools"]) for x in kits) == summary["advertisedTools"], "public tools")
    require(sum(int(x["publicTriggers"]) for x in kits) == summary["advertisedTriggers"], "public triggers")
    hosted = collections.Counter(x["kind"] for x in data if x["product"] == "Composio")
    require(hosted == {"catalog": len(kits), "tool": summary["namedTools"], "trigger": summary["namedTriggers"]}, "public names")
    for target in supplement["providerGate"]["targets"]:
        for bot in ["Ze","Chief of Staff","Secretary","Researcher","Custom"]:
            checks = [x for x in data if x["platform"] == target and x["dependency"] == bot + " profile"]
            require(len(checks) == 19, "profile fields " + bot + " / " + target)
    if args.nod:
        check_nod(args.nod, apps, summary["fallback"])
    if args.previous:
        print(json.dumps(diff(rows(args.previous), data), indent=2))
    for (product, platform), count in sorted(counts.items()):
        print(f"{product} / {platform}  {count['verified']}/{count['total']}")
    print(f"Tracked {len(data)}. Coverage consistency only.")

if __name__ == "__main__":
    main()
