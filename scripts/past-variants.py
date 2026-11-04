"""The HUD mix's per-rider history inputs (past_*) built from less history: does the win chance
need every earlier ladder race, or would the scouting's last few races (plus ZwiftPower) do?

past_* (scripts/ml-features.mjs history() in ../zwiftLadderBuddy): from a rider's earlier races,
  past_climbs / past_drop_rate   climbs ridden, and the share they were dropped on (prior 5 at the base rate)
  past_sprints / past_sprint_pct finale sprints, and their mean place percentile (prior 3 at 0.5)
  past_hr_rec                    HR recovery, weighted mean.
The HUD bakes them in for 2,797 riders from all their crawled ladder races; Wattson can't ship that.

Variants (all strictly before the race day):
  all        every earlier ladder race (the HUD as deployed; must reproduce outcome-velo.csv)
  none       no history: every rider as the default (unknown) rider
  L5         the rider's last 5 ladder races (Wattson's scouting default)
  L5+ZP5     + their last 5 ZwiftPower races: one drop event per race, dropped = finished more
             than 10 s behind their category's winner (ZP results have no field size, so no sprint
             place; no streams for HR recovery); ladder races and TTTs left out
  L5+D       L5, the missing races (of 5) counted as the default rider's: their climbs at the base
             drop rate, a sprint at 0.5 (rates only; the counts stay the real ones)
  L5+ZP5+D   L5+ZP5, padded the same way to 10 races
Each variant is fitted as the HUD's live.py --compare does it (out of fold on the training races,
the training-race fit on the held ones; the same code, imported read-only), with past_* rebuilt in
every training and checkpoint row, and scored as the HUD mixes it (the deployed vELO weights).

  ../zwiftLadderBuddy/ml/.venv/bin/python scripts/past-variants.py run OUTDIR VARIANT
  ../zwiftLadderBuddy/ml/.venv/bin/python scripts/past-variants.py score OUTDIR
"""

import gzip
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

LB = Path(__file__).resolve().parents[2] / "zwiftLadderBuddy"
sys.path.insert(0, str(LB / "ml"))

VARIANTS = ["all", "none", "L5", "L5+ZP5", "L5+D", "L5+ZP5+D"]
PRIOR_N = {"drop": 5, "sprint": 3}
ZP_GAP_S = 10
CPS = ["0 %", "25 %", "50 %", "75 %", "90 %", "1.5 km"]
CP_FRAC = [0, 0.25, 0.5, 0.75, 0.9, 1.0]


def ladder_history():
    p = json.loads((LB / "data/ladder/ml/drop30-pass1.json").read_text())
    return {int(k): v for k, v in p["past"]}


def zp_history():
    out = defaultdict(list)
    for f in (LB / "data/ladder/zp/history").glob("*.json.gz"):
        try:
            h = json.load(gzip.open(f))
        except Exception:
            continue
        for x in h.get("data") or []:
            ft, title = x.get("f_t") or "", x.get("event_title") or ""
            if "TYPE_RACE" not in ft or "TEAM_TIME_TRIAL" in ft or "ladder" in title.lower():
                continue
            try:
                gap, day = float(x["gap"]), datetime.fromtimestamp(int(x["event_date"]), timezone.utc).strftime("%Y-%m-%d")
            except (KeyError, TypeError, ValueError):
                continue
            out[int(h["rider"])].append({"date": day, "dropped": int(gap > ZP_GAP_S), "zp": 1})
    return out


class Past:
    def __init__(self, variant):
        self.v, self.L = variant, ladder_history()
        self.Z = zp_history() if "ZP" in variant else {}
        ev = [x for xs in self.L.values() for x in xs]
        drops = [x["dropped"] for x in ev if "dropped" in x]
        self.rate = sum(drops) / len(drops)
        races = {(r, x["date"]) for r, xs in self.L.items() for x in xs}
        self.climbs_per_race = len(drops) / max(1, len(races))
        self.memo = {}

    def __call__(self, rider, date):
        k = (rider, date)
        if k not in self.memo:
            self.memo[k] = self.compute(rider, date)
        return self.memo[k]

    def compute(self, rider, date):
        v = self.v
        lad = [x for x in self.L.get(rider, []) if x["date"] < date]
        if v == "none":
            lad = []
        elif v != "all":
            days = sorted({x["date"] for x in lad}, reverse=True)[:5]
            lad = [x for x in lad if x["date"] in days]
        n_races = len({x["date"] for x in lad})
        zp = []
        if "ZP" in v:
            zp = sorted([x for x in self.Z.get(rider, []) if x["date"] < date], key=lambda x: x["date"], reverse=True)[:5]
            n_races += len(zp)
        h = lad + zp
        dr = [x["dropped"] for x in h if "dropped" in x]
        sp = [x["pct"] for x in h if "pct" in x]
        hr = [x for x in h if "hrRec" in x]
        pad_d = pad_s = 0.0
        if v.endswith("+D"):
            miss = max(0, (10 if "ZP" in v else 5) - n_races)
            pad_d, pad_s = miss * self.climbs_per_race, miss
        return {
            "past_climbs": float(len(dr)),
            "past_drop_rate": (sum(dr) + (PRIOR_N["drop"] + pad_d) * self.rate) / (len(dr) + PRIOR_N["drop"] + pad_d),
            "past_sprints": float(len(sp)),
            "past_sprint_pct": (sum(sp) + (PRIOR_N["sprint"] + pad_s) * 0.5) / (len(sp) + PRIOR_N["sprint"] + pad_s),
            "past_hr_rec": (sum(x["hrRec"] * x["hrRecN"] for x in hr) / sum(x["hrRecN"] for x in hr)) if hr else np.nan,
        }


def rebuild(frame, past):
    cols = ["past_climbs", "past_drop_rate", "past_sprints", "past_sprint_pct", "past_hr_rec"]
    keys = frame[["rider", "date"]].astype({"rider": int, "date": str}).itertuples(index=False)
    vals = [past(int(r), d[:10]) for r, d in keys]
    for c in cols:
        frame[c] = [x[c] for x in vals]
    return frame


def run(out, variant):
    """live.py compare(), past_* rebuilt, written to OUT/outcome-<variant>.csv."""
    import pandas as pd
    import live as LV
    import outcome
    import steps
    from train import Logistic, train_rows

    past = Past(variant)
    by_event, by_race = LV.velo_of()
    st, live, _ = steps.load()
    st = rebuild(st, past)
    st = LV.add_velo_rel(st.merge(by_event.rename(columns={"event": "climb_event"})[["climb_event", "rider"] + LV.VELO], on=["climb_event", "rider"], how="left"))
    df, feats = outcome.training()
    df = rebuild(df, past)
    df = df.reset_index().merge(by_event[["event", "rider"] + LV.VELO], on=["event", "rider"], how="left").set_index("index")
    races = pd.read_csv(LV.DATA / "outcome-races.csv", dtype={"race": str, "split": str})
    riders, climbs = outcome.checkpoint_rows(df, feats)
    riders = riders.merge(by_race, on=["race", "rider"], how="left")
    climbs = LV.add_velo_rel(climbs.merge(by_race, on=["race", "rider"], how="left"))
    for k, v in LV.FOOT.items():
        climbs[k] = v
    split_of = races.set_index("race").split.astype(str)
    s_rows = train_rows(df, "sprint")
    first = climbs.drop_duplicates(["race", "climb"])
    hard_base = first.hard_k.sum() / max(1, first.hard_n.sum())
    D, S = LV.drop_feats(live) + LV.VELO + [f + LV.REL for f in LV.VELO], LV.sprint_feats(feats) + LV.VELO
    c, r = climbs.copy(), riders.copy()
    c["p_drop"], r["score"] = np.nan, np.nan
    for f in sorted(set(split_of) - {"held"}) + ["held"]:
        test = set(split_of[split_of == f].index)
        dm = Logistic(D, 0.05).fit_drop(st[(st.split.astype(str) != "held") & (st.split.astype(str) != f)])
        sm = Logistic(S, 0.05).fit_sprint(s_rows[(s_rows.split.astype(str) != "held") & (s_rows.split.astype(str) != f)])
        cm, rm = c.race.isin(test), r.race.isin(test) & (r.scouted == 1)
        c.loc[cm, "p_drop"] = dm.m.predict_proba(dm._x(c[cm]))[:, 1]
        r.loc[rm, "score"] = sm.fresh(r[rm], "sprint")
        print(f"{variant}: fold {f} fitted", flush=True)
    Rg, Cg = dict(list(r.groupby("race"))), dict(list(c.groupby("race")))
    res = outcome.Parallel(n_jobs=12)(outcome.delayed(outcome.run_race)(k, Rg[k], Cg.get(k, c.iloc[:0]), hard_base, i) for i, k in enumerate(Rg))
    o = pd.DataFrame([x for xs in res for x in xs])[["race", "cp", "models"]].rename(columns={"models": "models + vELO"})
    o = races[["race", "split", "home_win"]].merge(o, on="race")
    o.to_csv(Path(out) / f"outcome-{variant}.csv", index=False)
    hist = [past(int(a), d[:10]) for a, d in r[["rider", "date"]].drop_duplicates().itertuples(index=False)] if "date" in r else []
    print(f"{variant}: {len(o)} rows; mean past_climbs {np.mean([h['past_climbs'] for h in hist]) if hist else float('nan'):.1f}")


def score(out):
    import pandas as pd
    rng = np.random.default_rng(0)
    vo = pd.read_csv(LB / "data/ladder/ml/outcome-velo.csv", dtype={"race": str, "split": str})[["race", "cp", "vELO only", "models + vELO"]]
    dep = json.loads((LB / "data/ladder/ml/live-models.json").read_text())["veloWeight"]
    w = lambda cp: float(np.interp(CP_FRAC[int(cp)], [p[0] for p in dep], [p[1] for p in dep]))
    got = {}
    for v in VARIANTS:
        f = Path(out) / f"outcome-{v}.csv"
        if not f.exists():
            continue
        o = pd.read_csv(f, dtype={"race": str, "split": str}).merge(vo[["race", "cp", "vELO only"]], on=["race", "cp"])
        o = o[o.split == "held"]
        o["hud"] = [(1 - w(c)) * m + w(c) * x for c, m, x in zip(o.cp, o["models + vELO"], o["vELO only"])]
        got[v] = o.set_index(["race", "cp"])
    if "all" in got:
        ref = vo.merge(got["all"].reset_index()[["race", "cp", "models + vELO"]], on=["race", "cp"], suffixes=("_hud", "_mine"))
        print(f"check, 'all' against the HUD's outcome-velo.csv (models + vELO, held): max |Δ| {np.abs(ref['models + vELO_hud'] - ref['models + vELO_mine']).max():.4f}")
    base = got.get("all")
    print(f"\n{'variant':10s} " + " ".join(f"{c:>7s}" for c in CPS) + "    mean   v all (paired, race bootstrap, 95 %)")
    rep = {}
    for v, o in got.items():
        b = (o.hud - o.home_win) ** 2
        cells = [b.xs(c, level="cp").mean() for c in range(6)]
        per = b.groupby(level="race").mean()
        line = f"{v:10s} " + " ".join(f"{x:7.4f}" for x in cells) + f"  {per.mean():.4f}"
        rep[v] = {"brier": dict(zip(CPS, map(float, cells))), "mean": float(per.mean())}
        if base is not None and v != "all":
            d = (per - ((base.hud - base.home_win) ** 2).groupby(level="race").mean()).dropna().to_numpy()
            m = d[rng.integers(0, len(d), (2000, len(d)))].mean(1)
            lo, hi = np.percentile(m, [2.5, 97.5])
            line += f"   {d.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]"
            rep[v]["v_all"] = [float(d.mean()), float(lo), float(hi)]
        print(line)
    (Path(out) / "past-variants.json").write_text(json.dumps(rep, indent=1))


if __name__ == "__main__":
    if sys.argv[1] == "run":
        run(sys.argv[2], sys.argv[3])
    else:
        score(sys.argv[2])
