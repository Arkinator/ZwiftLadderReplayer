"""W2's models (src/kernel/plan/w2-models.json): the Ladder HUD's climb-drop logistic and sprint
conditional logit, refitted as its live.py export() fits them, with two changes:
  - every rider is the default rider: past_* rebuilt from no history (scripts/past-variants.py
    'none'; the win-chance bench found history adds nothing, doc-3);
  - the training races only (not the held ones), so the win-chance bench can score W2 on those.
Also the route table (how often each climb is raced hard), without the held races' entries and
keyed by route name (Wattson knows the route by name), and the HUD's vELO weight by race share.
Ladder Buddy's code and data are only read.
The sprint model is not refitted here: since TASK-50 (doc-6) it is fitted on this repo's own rows
(the training races' groups 1 km out, or at a finale climb's foot since TASK-69; ladder + ZwiftPower
bests), and the file's entry is kept.

  ../zwiftLadderBuddy/ml/.venv/bin/python scripts/w2-models.py
"""

import importlib.util
import json
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("past_variants", HERE / "past-variants.py")
PV = importlib.util.module_from_spec(spec)
spec.loader.exec_module(PV)

import live as LV  # noqa: E402  (Ladder Buddy's ml/, on the path through past-variants)
import steps  # noqa: E402
from train import REL, Logistic, load, train_rows  # noqa: E402

OUT = HERE.parent / "src/kernel/plan/w2-models.json"
PAST = ["past_climbs", "past_drop_rate", "past_sprints", "past_sprint_pct", "past_hr_rec"]


def main():
    past = PV.Past("none")
    by_event, _ = LV.velo_of()
    st, live, _ = steps.load()
    st = PV.rebuild(st, past)
    st = LV.add_velo_rel(st.merge(by_event.rename(columns={"event": "climb_event"})[["climb_event", "rider"] + LV.VELO], on=["climb_event", "rider"], how="left"))
    D = LV.drop_feats(live) + LV.VELO + [f + REL for f in LV.VELO]
    df, feats = load()
    df = PV.rebuild(df, past)
    df = df.reset_index().merge(by_event[["event", "rider"] + LV.VELO], on=["event", "rider"], how="left").set_index("index")
    st, df = st[st.split.astype(str) != "held"], df[df.split.astype(str) != "held"]
    dm = Logistic(D, 0.05).fit_drop(st)
    rel = sorted({f.removesuffix(REL) for f in D if f.endswith(REL)})
    default = past(0, "9999-12-31")

    races = pd.read_csv(LV.DATA / "outcome-races.csv", dtype={"race": str, "split": str})
    held = races[races.split == "held"]
    route = json.loads((LV.DATA / "route-table.json").read_text())
    routes, cut = {}, 0
    for v in route["routes"].values():
        if not v.get("name"):
            continue
        h = held[held.route == v["name"]]
        keep = [r for r in v["races"] if not ((h.date == r["date"]) & ((h.length_m - r["lengthM"]).abs() < 100)).any()]
        cut += len(v["races"]) - len(keep)
        name = v["name"].lower()
        routes[name] = routes.get(name, []) + [{"lengthM": r["lengthM"], "asc": r["asc"], "hard": r["hard"]} for r in keep]
    out = {
        "note": "Ladder Buddy's live models refitted for W2 (scripts/w2-models.py): default rider, training races only.",
        "veloT": LV.VELO_T, "veloWeight": LV.velo_weight(), "hardBase": route["hardBase"],
        "past": {k: (None if pd.isna(default[k]) else float(default[k])) for k in PAST},
        "relative": rel, "drop": dm.export(), "sprint": json.loads(OUT.read_text())["sprint"], "routes": routes,
    }
    OUT.write_text(json.dumps(out, separators=(",", ":"), default=float))
    print(f"drop {len(D)} inputs ({len(st)} rows), sprint kept, {len(rel)} relative; "
          f"routes {len(routes)}, {cut} held entries left out; default past {out['past']} → {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
