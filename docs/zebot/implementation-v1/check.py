"""Offline plan audit. --render refreshes derived planning views only."""
import argparse
import csv
import io
import json
import re
import subprocess
import sys
from graphlib import TopologicalSorter
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = HERE.parent / "master-plan-v1"


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def read(name):
    with (BASE / (name + ".csv")).open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f))


def index(rows, field):
    result = {row[field]: row for row in rows}
    require(len(rows) == len(result), "duplicate " + field)
    return result


def csv_text(rows):
    f = io.StringIO()
    writer = csv.writer(f, lineterminator="\n")
    writer.writerows(rows)
    return f.getvalue()


def audit(orders):
    work = index(orders, "id")
    require(set(work) == {f"W{i:02}" for i in range(1, 30)}, "order gap")
    gates = index(read("gates"), "gate")
    req = index(read("requirements"), "id")
    journey = index(read("journeys"), "id")
    fixtures = index(read("fixtures"), "journey")
    sources = set(index(read("sources"), "id")) | set(index(read("prior-files"), "id")) | {"ZB","AD","OC"}
    index(orders, "target")
    index(orders, "test")
    graph = {}
    for key, row in work.items():
        deps = set(row["requires"])
        require(deps <= work.keys() and len(deps) == len(row["requires"]), key + " dependencies")
        graph[key] = deps
        for field in ("title","change","accept","rollback"):
            require(isinstance(row[field], str) and row[field].strip(), key + " " + field)
        require(row["gate"] in gates, key + " gate")
        for k, allowed in (("requirements",req),("journeys",journey),("sources",sources)):
            require(row[k] and set(row[k]) <= set(allowed), key + " " + k)
        require(re.fullmatch(r"(apps|tools|packages|labs|tests)/[a-z-]+/index\.ts",row["target"]), key + " path")
        require(row["test"] == "acceptance/" + key + ".test.mjs", key + " test")
    ordered = list(TopologicalSorter(graph).static_order())
    ancestors = {}
    for key in ordered:
        ancestors[key] = set(graph[key])
        for dep in graph[key]:
            ancestors[key].update(ancestors[dep])
    require(ancestors["W29"] == set(work)-{"W29"}, "orphaned work")
    require(ancestors["W10"] == set(list(sorted(work))[:9]), "first slice changed")
    require(set(gates) == {r["gate"] for r in orders}, "gate omission")
    require(set(req) == {q for r in orders for q in r["requirements"]}, "requirement omission")
    for name, r in req.items():
        coverage = {j for item in orders if name in item["requirements"] for j in item["journeys"]}
        require(set(r["journeys"].split("|")) <= coverage, "requirement journey omission " + name)
    views = {}
    lines = ["# Engineering work orders", "", "Generated from [orders.json](orders.json). Paths and commands are targets for the implementing engineer. The plan checker cannot pass a product gate.", ""]
    tests = [["journey","fixture","work","gate","test","expected","forbidden"]]
    for key in sorted(work):
        row = work[key]
        lines.extend([f"## {key} · {row['title']}", "",
                      "**Requires** " + (", ".join(row["requires"]) or "clean checkout") +
                      " · **Gate** " + row["gate"] + " · **Donor keys** " + ", ".join(row["sources"]),
                      "", "Target `" + row["target"] + "`", "",row["change"],"",
                      "**Acceptance** " + row["accept"],"", "**Rollback** " + row["rollback"],"",
                      "`node --test " + row["test"] + "` · " + ", ".join(row["journeys"]), ""])
        for j in row["journeys"]:
            t = fixtures[j]
            tests.append([j,t["id"],key,row["gate"],row["test"],t["expected"],t["forbidden"]])
    views["work-orders.md"] = "\n".join(lines)
    views["acceptance.csv"] = csv_text(tests)
    anchors = {"rights":"W01","native":"W19","enrolment":"W19","Build context":"W18"}
    primary = "06 16 20 07 08 23 18 14 13 25 17 05 12 11 24 23 21 17 26".split()
    for j, num in zip(sorted(journey), primary, strict=True):
        anchors[j] = "W"+num
        require(j in work["W"+num]["journeys"], "primary mismatch "+j)
    trace = [["group","legacy","anchor","intake_order","test","gate","prior_evidence"]]
    for row in read("lineage"):
        owner = anchors[row["anchor"]]
        trace.append([row["group"],row["legacy"],row["anchor"],owner,work[owner]["test"],work[owner]["gate"],row["evidence"]])
    require(len(set(tuple(r[:2]) for r in trace[1:])) == 1495, "lineage")
    views["lineage-map.csv"] = csv_text(trace)
    targets = {"R001":"W15","R072":"W15","OC":"W13","R022":"W14","WEB":"W14","R003":"W17","R023":"W15","R026":"W17","R018":"W14","R034":"W14","ZB":"W18"}
    inventory = index(read("inventory"),"id")
    groups = {}
    for key,r in inventory.items():
        owner = targets[r["source"]]
        require(owner in work, "unknown adapter")
        group = (r["source"],r["kind"],owner)
        groups.setdefault(group,[]).append(key)
    totals = [["source","kind","integration_owner","conformance","rows","live_qualified"]]
    for g,ids in sorted(groups.items()):
        totals.append([*g,"W15",len(ids),sum(inventory[k]["qualified"]=="yes" for k in ids)])
    require(sum(r[-2] for r in totals[1:])==22446, "inventory")
    views["connector-owners.csv"] = csv_text(totals)
    return views


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--render",action="store_true")
    args=parser.parse_args()
    subprocess.run([sys.executable,"-I",str(BASE/"validate.py")],check=True)
    data=json.loads((HERE/"orders.json").read_text(encoding="utf8"))
    outputs=audit(data)
    vector=json.loads((HERE/"trial-vectors.json").read_text(encoding="utf8"))
    net=[gross-discount for _,gross,discount in vector["rows"]]
    require(net==vector["expected"]["net"]==[6500,3000], "row totals")
    require(sum(net)==vector["expected"]["total"]==9500, "invoice total")
    require(vector["currency"]=="SAR" and vector["scale"]==2, "money units")
    require(len(vector["cases"])==10 and set(vector["commands"])=={"ar","en"}, "trial coverage")
    require(any("\u0600"<=ch<="\u06ff" for ch in vector["commands"]["ar"]), "Arabic encoding")
    for file,content in outputs.items():
        path=HERE/file
        if args.render:
            path.write_text(content,encoding="utf8",newline="\n")
        require(path.read_text(encoding="utf8")==content,"derived drift "+file)
    for doc in HERE.glob("*.md"):
        for link in re.findall(r"\]\(([^)]+)\)",doc.read_text(encoding="utf8")):
            if not link.startswith("https://"):
                require((HERE/link.split("#")[0]).is_file(),f"{doc.name}: {link}")
    print("Plan structure verified: 29 work orders, 19 journey fixtures, 12 requirement groups, 13 gates, 1495 intake mappings, 22446 inventory rows. No product tests run.")
