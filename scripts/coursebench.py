"""courseBench: the win-chance bench per course type, finish and route (TASK-40).

  races        the current epoch's held races: dated ≥ 2025-12-01 and md5(race id) mod 5 == 0
               (1,081 on 9 Nov 2026), the larger held split, not the bench's 307.
  types        per route, the majority over the epoch's races of
                 mountain  a climb of 150 m+ or 18 m+ per km
                 crit      laps of 4.5 km or less, 3+ laps, no climb of 60 m+
                 hilly     a climb of 60 m+ or 11 m+ per km
                 rolling   a climb of 20 m+
                 flat      the rest
  finish       uphill when a climb of 25 m+ ends within 300 m of the line (route majority).
  score        mean Brier over the six checkpoints of the bench (winchance-bench.py), the truth its
               outcome-races.csv (the race's points where missing); paired race bootstrap of the last
               run against the one before it (2,000 reps, 95 %); * when the CI leaves out 0.

  node coursebench-meta.mjs (SHARES, OUT)                      the course table, meta.jsonl
  python3 scripts/coursebench.py prep  META.jsonl OUTDIR       OUTDIR/races.txt
  RACES=OUTDIR/races.txt … RUNS=300 LIVE_RUNS=200 ZP_DIRS=… node yard.mjs (sim-yardstick.ts) → OUTDIR/<name>.jsonl
  python3 scripts/coursebench.py score META.jsonl OUTDIR name0 name1 …

Run score with the Ladder HUD's venv (numpy). Outputs hold race ids and chances only; keep them out of git.

The gate for sim changes (TASK-46, revised by TASK-62, doc-6): the deciding bench is the same harness on
all 2,785 held races (md5(race id) mod 5 == 0, every epoch; six checkpoints with equal weights, RUNS=300
LIVE_RUNS=200, riders shuffled, ZwiftPower bests). A change lands when its mean Brier there is not worse
than the current sim's, paired (Δ ≤ 0 as shown, not significantly worse as counted), and no course type is
significantly worse after Holm over the five types (one-sided, family 5 %). Finishes and type × finish
cells are reported, not vetoes. Every gate also reports, from the same runs, the last-kilometre split
(the last listed climb topping out inside the last km or not) and the riders' order. Block membership
1 km out is a realism yardstick, not a veto. courseBench and the 307-race bench are checks; the 307 only
against the HUD's numbers. score runs on any of these race sets: the types come from META.
"""

import collections
import hashlib
import json
import runpy
import sys
from pathlib import Path

import numpy as np

EPOCH = "2025-12-01"


def ctype(m):
    big = max([c["gain"] for c in m["climbs"]] or [0])
    upk = m["upPerKm"]
    if big >= 150 or upk >= 18:
        return "mountain"
    if m["lapKm"] and m["lapKm"] <= 4.5 and (m["laps"] or 0) >= 3 and big < 60:
        return "crit"
    if big >= 60 or upk >= 11:
        return "hilly"
    if big >= 20:
        return "rolling"
    return "flat"


def finish(m):
    end = [c["gain"] for c in m["climbs"] if c["to"] >= m["km"] - 0.3]
    return "uphill" if max(end or [0]) >= 25 else "flat"


def load_meta(path):
    meta = {}
    for line in open(path):
        m = json.loads(line)
        m["type"], m["finish"] = ctype(m), finish(m)
        meta[str(m["race"])] = m
    votes = collections.defaultdict(lambda: (collections.Counter(), collections.Counter()))
    for m in meta.values():
        if m["date"] >= EPOCH:
            votes[m["route"]][0][m["type"]] += 1
            votes[m["route"]][1][m["finish"]] += 1
    for m in meta.values():
        if m["route"] in votes:
            m["type"] = votes[m["route"]][0].most_common(1)[0][0]
            m["finish"] = votes[m["route"]][1].most_common(1)[0][0]
    return meta


def held(race):
    return int(hashlib.md5(str(race).encode()).hexdigest(), 16) % 5 == 0


def prep(meta_path, out):
    meta = load_meta(meta_path)
    races = sorted(k for k, m in meta.items() if m["date"] >= EPOCH and held(k))
    Path(out).mkdir(parents=True, exist_ok=True)
    (Path(out) / "races.txt").write_text("\n".join(races) + "\n")
    c = collections.Counter((meta[k]["type"], meta[k]["finish"]) for k in races)
    print(len(races), "races;", ", ".join(f"{t} / {f} {n}" for (t, f), n in sorted(c.items())))


def score(meta_path, out, names):
    meta = load_meta(meta_path)
    bench = runpy.run_path(str(Path(__file__).with_name("winchance-bench.py")), run_name="bench")
    y0 = {str(k): v for k, v in bench["truth"]().items()}
    Y, L, V = {}, {}, {}
    for n in names:
        P = {}
        for line in open(Path(out) / f"{n}.jsonl"):
            r = json.loads(line)
            if "error" in r:
                continue
            k, pts = str(r["race"]), r["real"]["pts"]
            Y.setdefault(k, y0.get(k, 1.0 if pts["home"] > pts["away"] else 0.0 if pts["home"] < pts["away"] else 0.5))
            P[(k, 0)] = r["base"]["pWin"] + 0.5 * r["base"]["pDraw"]
            for c in r["live"]:
                if c.get("t") is not None:
                    P[(k, c["cp"])] = c["pWin"] + 0.5 * c["pDraw"]
            if r.get("velo"):
                V[k] = r["velo"]["pWin"] + 0.5 * r["velo"]["pDraw"]
        L[n] = P

    def brier(P, k):
        v = [(P[(k, c)] - Y[k]) ** 2 for c in range(6) if (k, c) in P]
        return np.mean(v) if len(v) == 6 else np.nan

    races = [k for k in Y if k in meta and all(not np.isnan(brier(L[n], k)) for n in names)]
    print(len(races), "races with every run at all six checkpoints; mean Brier over them (lower is better)")
    rng = np.random.default_rng(1)

    def show(key, title, minn=1):
        g = collections.defaultdict(list)
        for k in races:
            g[key(meta[k])].append(k)
        diff = f"   {names[-1]} − {names[-2]} [95 % CI]" if len(names) > 1 else ""
        print(f"\n{title}\n  {'':34s} {'n':>4s}  " + "  ".join(f"{n[:8]:>8s}" for n in names) + f"  {'vELO@0':>7s} {'n':>4s}{diff}")
        for grp in sorted([x for x in g if len(g[x]) >= minn], key=lambda x: -len(g[x])) + ["all"]:
            rs = races if grp == "all" else g[grp]
            b = {n: np.array([brier(L[n], k) for k in rs]) for n in names}
            v = np.array([(V[k] - Y[k]) ** 2 for k in rs if k in V])
            line = f"  {grp[:34]:34s} {len(rs):4d}  " + "  ".join(f"{b[n].mean():8.4f}" for n in names)
            line += f"  {v.mean() if len(v) else np.nan:7.4f} {len(v):4d}"
            if len(names) > 1:
                d = b[names[-1]] - b[names[-2]]
                lo, hi = np.percentile(d[rng.integers(0, len(d), (2000, len(d)))].mean(1), [2.5, 97.5])
                line += f"   {d.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]" + (" *" if lo > 0 or hi < 0 else "")
            print(line)

    show(lambda m: m["type"], "by course type")
    show(lambda m: m["finish"] + " finish", "by finish")
    show(lambda m: f"{m['type']} / {m['finish']}", "by type and finish")
    show(lambda m: f"{m['route']} ({m['type']}{', up' if m['finish'] == 'uphill' else ''})", "by route (15+ races)", 15)


if __name__ == "__main__":
    if sys.argv[1] == "prep":
        prep(sys.argv[2], sys.argv[3])
    else:
        score(sys.argv[2], sys.argv[3], sys.argv[4:])
