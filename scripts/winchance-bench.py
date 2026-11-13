"""Win-chance bench: Wattson's models against the Ladder HUD's (../zwiftLadderBuddy) on the same
held races, checkpoints and truth. The rules are fixed before any result is read:

  races        the HUD's held races (held-races.txt, never trained on by anyone), the ones every
               candidate in the table has a prediction for; n is printed.
  checkpoints  the HUD's: the start (0 %), the first second any rider passes 25 / 50 / 75 / 90 % of
               the course, 1.5 km out (sim-yardstick.ts reads them as the HUD does).
  truth        outcome-races.csv home_win: 1, 0, ½ for a draw; a sim's chance is win + ½ draw.
  information  only what was known before the race day: profiles' dated values before it, power
               bests from races before it, digests of each rider's last 5 races in the 90 days before
               it (the scouting's default), vELO dated before it.
  fitting      anything fitted (recalibration, blends, stacks) is fitted on the training races only,
               per checkpoint, and applied to the held ones. The HUD's training-race chances are
               out-of-fold (t1/preds/winchance.npz splits 0–4).
  score        Brier per checkpoint and its mean over the six; log loss; paired differences against
               the HUD's deployed mix and against Wattson as shipped, race bootstrap (2,000 reps, 95 %
               percentile). A difference counts only when its CI leaves out 0.
  sim noise    a chance from N runs adds p(1 − p)/N to the Brier on average; the "mc" columns take
               p̂(1 − p̂)/(N − 1) off, so a sim with few runs (the rider model's 32) is not penalised
               for it. Both are shown; the raw one is what a user sees.

  python3 scripts/winchance-bench.py prep  OUTDIR DIGESTS.jsonl     race lists + per-race digests
  python3 scripts/winchance-bench.py score OUTDIR [--json report.json]

prep writes OUTDIR/held.txt, train.txt (races with a crawled share) and OUTDIR/digests/<race>.json.
score reads the yardstick's lines from OUTDIR/<name>-held.jsonl and -train.jsonl for each Wattson
run in WATTSON below. Run with the Ladder HUD's venv (numpy): ../zwiftLadderBuddy/ml/.venv/bin/python.
The outputs hold race ids and chances only; keep them out of git all the same.
"""

import csv
import glob
import json
import pickle
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

LB = Path(__file__).resolve().parents[2] / "zwiftLadderBuddy"
ML = LB / "data/ladder/ml"
SHARES = LB / "data/ladder/shares-crawled"
CPS = ["0 %", "25 %", "50 %", "75 %", "90 %", "1.5 km"]
REPS = 2000
EPS = 0.01

# Wattson runs of sim-yardstick.ts: name → (label, runs at the start, runs live)
WATTSON = {
    "w1-scouted": ("Wattson as shipped (W1, riders' own digests)", 300, 200),
    "w1-typical": ("Wattson W1, typical behaviour", 300, 200),
    "w0-typical": ("Wattson W0 (before 3 Nov), typical behaviour", 300, 200),
    "w2-typical": ("Wattson W2 first cut (models up the climbs only, no HR)", 300, 200),
    "w2-all": ("Wattson W2, the sim alone (no vELO runs)", 300, 200),
    "w2": ("Wattson W2 as built (with its vELO runs)", 300, 200),
    # w3* runs: the W3 era, renamed X1 to X5 on 13 Nov (doc-1 "Sim generations").
    "w3": ("Wattson W3: W2 with rivals answering moves as real ones (R1)", 300, 200),
    "w3-all": ("Wattson W3, the sim alone (no vELO runs)", 300, 200),
    "w3v": ("Wattson W3 with its own vELO weight (TASK-23)", 300, 200),
    "w3a-all": ("W3 + regroup 20 s / 60 s, the sim alone (TASK-24)", 300, 200),
    "w3b-all": ("W3 + regroup, letGo 0.5, the sim alone (TASK-24)", 300, 200),
    "w3e-all": ("W3 + regroup, letGo 0.3, no bridge, the sim alone (TASK-24)", 300, 200),
    "w3r2": ("Wattson W3 with R2 and regroup, its own vELO weight (TASK-25)", 300, 200),
    "w3f02-all": ("W3 with fatigue k 0.02, the sim alone (TASK-29)", 300, 200),
    "w3psf04-all": ("W3 with the pace on the scouted CP and fatigue k 0.04, the sim alone (TASK-29)", 300, 200),
    "w3ps-all": ("W3 with the pace and own attacks on the scouted CP, the sim alone (TASK-28)", 300, 200),
    "w3c065-all": ("W3 (R2) with CP and W′ × 1.065, the sim alone (TASK-26)", 300, 200),
    "w3c10-all": ("W3 (R2) with CP and W′ × 1.10, the sim alone (TASK-26)", 300, 200),
    "w3r2-all": ("W3 with R2 (regroup letting moves go, fading fight), the sim alone (TASK-25)", 300, 200),
    "w3n": ("Wattson W3 (TASK-34) as shipped, with its vELO runs", 300, 200),
    "w3q5-all": ("W3, no side chase, regroup within 5 s with sitters, the sim alone", 300, 200),
    "w3q5d-all": ("W3, no side chase, regroup within 5 s with sitters, pace on scouted CP, the sim alone", 300, 200),
    "w3z-all": ("W3, ZwiftPower bests too, the sim alone, files' rider order (TASK-36)", 300, 200),
    # From here on each race's riders are shuffled before the sim reads them (scripts/shuffle-riders.ts).
    "w3x": ("W3 as shipped (its vELO runs), riders shuffled", 300, 200),
    "w3x-all": ("W3, the sim alone, riders shuffled", 300, 200),
    "w3zx": ("W3 as shipped, ZwiftPower bests too, riders shuffled (TASK-36)", 300, 200),
    "w3zx-all": ("W3, ZwiftPower bests too, the sim alone, riders shuffled (TASK-36)", 300, 200),
    "w3zvx": ("W3, ZwiftPower bests too, its refitted vELO weight, riders shuffled (TASK-36)", 300, 200),
}
W2_RAW = "w2-all"
# The sim alone, per engine: its vELO weight is fitted from it (the engine's W*_VELO_WEIGHT).
RAW = {"w2": "w2-all", "w3": "w3-all", "w3a": "w3a-all", "w3b": "w3b-all", "w3e": "w3e-all", "w3r2": "w3r2-all", "w3c065": "w3c065-all", "w3ps": "w3ps-all", "w3f02": "w3f02-all", "w3psf04": "w3psf04-all", "w3c10": "w3c10-all", "w3q5": "w3q5-all", "w3q5d": "w3q5d-all", "w3z": "w3z-all", "w3zx": "w3zx-all"}

NPZ = {
    "hud_deployed_weights": "HUD mix as deployed (models + vELO)",
    "hud_fitted_weights": "HUD mix, fitted weights",
    "models": "HUD models, no vELO",
    "vELO_only": "HUD vELO only",
    "old_simulation": "HUD old simulation (15 s power)",
}
# The Ladder HUD's other non-neural win chances with saved per-race chances (held + out-of-fold
# training races): file, column → label.
LB_MORE = [
    ("t1-night/preds/win.npz", "final (T1 weights)", "HUD mix, T1 retrain (2 Nov)"),
    ("t1-night/preds/win.npz", "blend", "HUD blend, T1 retrain"),
    ("t1-night/preds/win.npz", "models + vELO", "HUD models + vELO, T1 retrain"),
    ("t1/preds/rescore-win-t1.npz", "hud", "HUD mix, race-day weight (T1.4)"),
    ("anywhere-outcome.csv", "anywhere", "HUD mix + drops anywhere (T-65)"),
    ("anywhere-outcome.csv", "anywhere, final", "HUD mix + drops anywhere, final (T-65)"),
    ("dangle-outcome.csv", "AB τ=1km", "HUD mix, dangle-aware sprint AB (T-67)"),
    ("dangle-outcome.csv", "B", "HUD mix, dangle sprint B (T-67)"),
    ("max-evening/preds/form-win-p_form_own.npz", "hud", "HUD mix + own form (ME-2, held only)"),
    ("max-evening/preds/form-win-p_form_all.npz", "hud", "HUD mix + everyone's form (ME-2, held only)"),
]
RIDER = {
    "rm-v5a": ("Rider model v5a", ["model-v5a"]),
    "rm-v9": ("Rider model v9-dossier (3 seeds)", ["model-v9-dossier", "model-v9-dossier-s1", "model-v9-dossier-s2"]),
    "rm-v10": ("Rider model v10-cap (2 seeds)", ["model-v10-cap-s0", "model-v10-cap-s1"]),
}
CHAMP, SHIPPED = "hud_deployed_weights", "w1-scouted"


# ---------------------------------------------------------------- prep

def prep(out, digests_jsonl):
    out = Path(out)
    (out / "digests").mkdir(parents=True, exist_ok=True)
    z = np.load(ML / "t1/preds/winchance.npz", allow_pickle=True)
    races, splits = z["race"].astype(str), z["split"].astype(str)
    held = sorted({r for r, s in zip(races, splits) if s == "held" and (SHARES / f"{r}.zra").exists()})
    train = sorted({r for r, s in zip(races, splits) if s != "held" and (SHARES / f"{r}.zra").exists()})
    (out / "held.txt").write_text("\n".join(held) + "\n")
    (out / "train.txt").write_text("\n".join(train) + "\n")
    # Every rider's digests by day; each target race's riders: their last 5 in the 90 days before its day.
    by_rider, riders_of, day_of = defaultdict(list), {}, {}
    for line in open(digests_jsonl):
        r = json.loads(line)
        if "error" in r:
            continue
        d = r["date"][:10]
        day_of[r["race"]] = d
        riders_of[r["race"]] = [x["rider"] for x in r["digests"]]
        for x in r["digests"]:
            by_rider[x["rider"]].append((d, x))
    for v in by_rider.values():
        v.sort(key=lambda e: e[0], reverse=True)
    n_none, n_digests = 0, []
    for race in held + train:
        if race not in day_of:
            n_none += 1
            continue
        day = date.fromisoformat(day_of[race])
        lo = (day - timedelta(days=90)).isoformat()
        picked = []
        for rid in riders_of[race]:
            mine = [x for d, x in by_rider[rid] if lo <= d < day.isoformat()][:5]
            picked += mine
            n_digests.append(len(mine))
        (out / "digests" / f"{race}.json").write_text(json.dumps(picked))
    print(f"held {len(held)}, train {len(train)}; no digest of the race itself (typical behaviour): {n_none}; "
          f"digests per rider: mean {np.mean(n_digests):.2f}, none {np.mean(np.array(n_digests) == 0):.1%}")


# ---------------------------------------------------------------- predictions

def truth():
    return {x["race"]: float(x["home_win"]) for x in csv.DictReader(open(ML / "outcome-races.csv"))}


def from_npz():
    z = np.load(ML / "t1/preds/winchance.npz", allow_pickle=True)
    P = {k: {} for k in NPZ}
    for i, (r, c) in enumerate(zip(z["race"].astype(str), z["cp"].astype(int))):
        for k in NPZ:
            P[k][(r, c)] = float(z[k][i])
    return P


def from_lb_more():
    P = {}
    for f, col, label in LB_MORE:
        key, d = f"lb:{label}", {}
        if f.endswith(".csv"):
            for x in csv.DictReader(open(ML / f)):
                d[(x["race"], int(x["cp"]))] = float(x[col])
        else:
            z = np.load(ML / f, allow_pickle=True)
            if "names" in z.files:
                v = z[f"p_{list(z['names'].astype(str)).index(col)}"]
            else:
                v = z[col]
            for r, c, p in zip(z["race"].astype(str), z["cp"].astype(int), v):
                d[(r, int(c))] = float(p)
        P[key] = (label, d)
    return P


def from_wattson(out):
    """Per run: chances (race, cp) → p and the run count behind it; the vELO forecast at 0 %."""
    P, N, velo = {}, {}, {}
    for name, (_, nb, nl) in WATTSON.items():
        P[name], N[name] = {}, {}
        for part in ["held", "train"]:
            f = Path(out) / f"{name}-{part}.jsonl"
            if not f.exists():
                continue
            for line in open(f):
                r = json.loads(line)
                if "error" in r:
                    continue
                P[name][(r["race"], 0)] = r["base"]["pWin"] + 0.5 * r["base"]["pDraw"]
                N[name][(r["race"], 0)] = nb
                for c in r["live"]:
                    if c.get("t") is not None:
                        P[name][(r["race"], c["cp"])] = c["pWin"] + 0.5 * c["pDraw"]
                        N[name][(r["race"], c["cp"])] = nl
                if r.get("velo"):
                    velo[(r["race"], 0)] = r["velo"]["pWin"] + 0.5 * r["velo"]["pDraw"]
    return P, N, velo


def from_rider_model():
    P, N = {}, {}
    for name, (_, dirs) in RIDER.items():
        acc = defaultdict(list)
        for d in dirs:
            for f in glob.glob(str(ML / "bench-fresh" / d / "*.win.pkl")):
                o = pickle.load(open(f, "rb"))
                for cp, p, _fin, _h in o["win"]:
                    acc[(str(o["name"]), int(cp))].append((float(p), int(o["n"])))
        P[name] = {k: float(np.mean([p for p, _ in v])) for k, v in acc.items()}
        N[name] = {k: sum(n for _, n in v) for k, v in acc.items()}
    return P, N


# ---------------------------------------------------------------- fitted on training races

def logit(p):
    p = np.clip(np.asarray(p, float), EPS, 1 - EPS)
    return np.log(p / (1 - p))


def fit_logistic(X, y, l2=1e-3, iters=50):
    """Logistic regression with a soft label y in [0, 1] (Newton steps, small ridge)."""
    X = np.column_stack([np.ones(len(X)), X])
    w = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-X @ w))
        g = X.T @ (p - y) + l2 * w
        H = (X * (p * (1 - p))[:, None]).T @ X + l2 * np.eye(len(w))
        w -= np.linalg.solve(H, g)
    return w


def derived(P, Y, train, held):
    """Per checkpoint, fitted on the training races: Wattson recalibrated, Wattson + vELO, the HUD mix + Wattson."""
    specs = {
        "w1-scouted-recal": ("Wattson as shipped, recalibrated", [SHIPPED]),
        "w1-scouted+velo": ("Wattson as shipped + vELO forecast", [SHIPPED, "velo-forecast@0"]),
        "hud+w1-scouted": ("HUD mix + Wattson as shipped (stack)", [CHAMP, SHIPPED]),
        "hud+velo": ("HUD mix + vELO forecast (stack)", [CHAMP, "velo-forecast@0"]),
        "hud+w1-scouted+velo": ("HUD mix + Wattson as shipped + vELO forecast (stack)", [CHAMP, SHIPPED, "velo-forecast@0"]),
        "hud-recal": ("HUD mix, recalibrated (control)", [CHAMP]),
    }
    if W2_RAW in P:
        specs.update({
            "w2-recal": ("Wattson W2 (sim alone), recalibrated", [W2_RAW]),
            "w2+velo": ("Wattson W2 + vELO forecast (stack)", [W2_RAW, "velo-forecast@0"]),
            "hud+w2+velo": ("HUD mix + Wattson W2 + vELO forecast (stack)", [CHAMP, W2_RAW, "velo-forecast@0"]),
        })
    out, fits = {}, {}
    for eng, raw in RAW.items():
        if raw not in P:
            continue
        # The engine's vELO weight per checkpoint, as the HUD fits its own (ml/live.py fit_velo_weight):
        # the weight w in steps of 0.01 with the smallest Brier of (1 − w) · sim + w · forecast on the training races.
        name = f"{eng}-velo-weight"
        out[name] = {}
        grid = np.round(np.arange(0, 1.0001, 0.01), 2)
        for c in range(6):
            rows = [r for r in train if r in Y and (r, c) in P[raw] and (r, 0) in P["velo-forecast"]]
            if len(rows) < 100:
                continue
            y = np.array([Y[r] for r in rows]); a = np.array([P[raw][(r, c)] for r in rows]); v = np.array([P["velo-forecast"][(r, 0)] for r in rows])
            w = float(grid[np.argmin([np.mean(((1 - g) * a + g * v - y) ** 2) for g in grid])])
            fits[f"{name} {CPS[c]}"] = {"n_train": len(rows), "w": [w]}
            for r in held:
                if (r, c) in P[raw] and (r, 0) in P["velo-forecast"]:
                    out[name][(r, c)] = (1 - w) * P[raw][(r, c)] + w * P["velo-forecast"][(r, 0)]
        specs[name] = (f"Wattson {eng.upper()} + vELO, fitted weight (the engine's vELO runs)", None)
    for name, (_, srcs) in specs.items():
        if srcs is None:
            continue
        out[name] = {}
        for c in range(6):
            def col(s, r):
                if s.endswith("@0"):
                    return P[s[:-2]].get((r, 0))
                return P[s].get((r, c))
            rows = [r for r in train if r in Y and all(col(s, r) is not None for s in srcs)]
            if len(rows) < 100:
                continue
            X = np.column_stack([logit([col(s, r) for r in rows]) for s in srcs])
            w = fit_logistic(X, np.array([Y[r] for r in rows]))
            fits[f"{name} {CPS[c]}"] = {"n_train": len(rows), "w": [round(float(x), 3) for x in w]}
            for r in held:
                xs = [col(s, r) for s in srcs]
                if all(x is not None for x in xs):
                    out[name][(r, c)] = float(1 / (1 + np.exp(-(w[0] + logit(xs) @ w[1:]))))
    return out, {k: v[0] for k, v in specs.items()}, fits


# ---------------------------------------------------------------- scoring

def boot(vals, rng):
    vals = np.asarray(vals, float)
    idx = rng.integers(0, len(vals), (REPS, len(vals)))
    m = vals[idx].mean(1)
    return float(vals.mean()), [float(np.percentile(m, 2.5)), float(np.percentile(m, 97.5))]


def score(out, jout=None):
    rng = np.random.default_rng(0)
    Y = truth()
    held = Path(out, "held.txt").read_text().split()
    train = Path(out, "train.txt").read_text().split()
    P, N, labels = {}, {}, {}
    for k, v in from_npz().items():
        P[k], N[k], labels[k] = v, {}, NPZ[k]
    for k, (label, d) in from_lb_more().items():
        P[k], N[k], labels[k] = d, {}, label
    wp, wn, velo = from_wattson(out)
    for k in wp:
        if wp[k]:
            P[k], N[k], labels[k] = wp[k], wn[k], WATTSON[k][0]
    P["velo-forecast"], N["velo-forecast"], labels["velo-forecast"] = velo, {k: 4000 for k in velo}, "Wattson vELO forecast (scouting page)"
    rp, rn = from_rider_model()
    for k in rp:
        P[k], N[k], labels[k] = rp[k], rn[k], RIDER[k][0]
    base = float(np.mean([Y[r] for r in train if r in Y]))
    P["base-rate"] = {(r, c): base for r in held + train for c in range(6)}
    N["base-rate"], labels["base-rate"] = {}, f"Base rate of the training races ({base:.3f})"
    if SHIPPED in P and CHAMP in P:
        dp, dl, fits = derived(P, Y, train, held)
        for k in dp:
            if dp[k]:
                P[k], N[k], labels[k] = dp[k], {}, dl[k]
    else:
        fits = {}

    full = [k for k in P if k != "velo-forecast"]
    common = [r for r in held if r in Y and all((r, c) in P[k] for k in full for c in range(6))]
    rep = {"n_held": len(held), "n_common": len(common), "fits": fits, "candidates": {}}
    print(f"{len(common)} of {len(held)} held races have a chance from every candidate at every checkpoint\n")

    def per_race(k, c, mc=False):
        y = np.array([Y[r] for r in common])
        p = np.array([P[k][(r, c)] for r in common])
        b = (p - y) ** 2
        if mc:
            n = np.array([N[k].get((r, c), 0) for r in common], float)
            b = b - np.where(n > 1, p * (1 - p) / np.maximum(n - 1, 1), 0)
        return b

    def ll(k, c):
        y = np.array([Y[r] for r in common]); p = np.clip([P[k][(r, c)] for r in common], EPS, 1 - EPS)
        return float(np.mean(-(y * np.log(p) + (1 - y) * np.log(1 - p))))

    rows = []
    for k in P:
        cps = [0] if k == "velo-forecast" else range(6)
        e = {"label": labels[k], "brier": {}, "brier_mc": {}, "logloss": {}, "v_champ": {}, "v_shipped": {}}
        for c in cps:
            e["brier"][CPS[c]] = boot(per_race(k, c), rng)
            e["brier_mc"][CPS[c]] = float(per_race(k, c, True).mean())
            e["logloss"][CPS[c]] = ll(k, c)
            for ref, key in [(CHAMP, "v_champ"), (SHIPPED, "v_shipped")]:
                if ref in P and ref != k:
                    e[key][CPS[c]] = boot(per_race(k, c, True) - per_race(ref, c, True), rng)
        if len(cps) == 6:
            mean = lambda kk, mc: np.mean([per_race(kk, c, mc) for c in range(6)], 0)
            e["mean"] = boot(mean(k, False), rng)
            e["mean_mc"] = float(mean(k, True).mean())
            for ref, key in [(CHAMP, "v_champ"), (SHIPPED, "v_shipped")]:
                if ref in P and ref != k:
                    e[key]["mean"] = boot(mean(k, True) - mean(ref, True), rng)
        rep["candidates"][k] = e
        rows.append(k)

    rows.sort(key=lambda k: rep["candidates"][k].get("mean_mc", 9))
    print(f"{'candidate':52s} " + " ".join(f"{c:>7s}" for c in CPS) + "   mean   mean mc   v HUD mix (mean, mc)")
    for k in rows:
        e = rep["candidates"][k]
        cells = " ".join(f"{e['brier'][c][0]:7.3f}" if c in e["brier"] else "      ·" for c in CPS)
        m = f"{e['mean'][0]:.4f}  {e['mean_mc']:.4f}" if "mean" in e else "     ·        ·"
        d = e["v_champ"].get("mean") or e["v_champ"].get("0 %")
        ds = f"{d[0]:+.4f} [{d[1][0]:+.4f}, {d[1][1]:+.4f}]" if d else ""
        print(f"{e['label'][:52]:52s} {cells}   {m}   {ds}")
    if SHIPPED in rep["candidates"]:
        print(f"\nAgainst Wattson as shipped, mean Brier (mc), paired:")
        for k in rows:
            d = rep["candidates"][k]["v_shipped"].get("mean")
            if d:
                print(f"  {labels[k][:52]:52s} {d[0]:+.4f} [{d[1][0]:+.4f}, {d[1][1]:+.4f}]")
    if jout:
        Path(jout).write_text(json.dumps(rep, indent=1))


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    if a[0] == "prep":
        prep(a[1], a[2])
    else:
        score(a[1], sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None)
