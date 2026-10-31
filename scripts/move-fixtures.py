"""Parity fixtures for the move model (TASK-17), a stand-in for Ladder Buddy's (its T-73): per race,
what Ladder Buddy's move pipeline read and what it got, for test/move-parity.test.ts.

Reads only (Ladder Buddy is left as it is):
  sim-spike/<event>.json/.bin       the inputs: riders, CP, kg, per-second distance, speed, power, grade
  moves/wattson/<stem>.json         Wattson's surges and sprints (the 'wattson' candidates)
  physics/replays/<event>.npz       draft share, effort over holding the spot (x), role
  ml/moves.py at MOVES_AT           the segments and their features, from the commit the classifier
                                    was trained on (run here on these races; Ladder Buddy's own
                                    segments.parquet moves on with its proposer, T-74)
  moves/<classifier>/mlp.pt         the MLP's prediction on each (Wattson runs the MLP only)

  python3 -P scripts/move-fixtures.py [../zwiftLadderBuddy] [classifier-v0-v0] [event…]
Writes test/moves/<event>.json, and the race's share as <event>.zra when Ladder Buddy has it
(for the end-to-end test from Wattson's own reading); gitignored: other riders' data.
"""

import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import torch

LB = Path(sys.argv[1] if len(sys.argv) > 1 else "../zwiftLadderBuddy").resolve()
VERSION = sys.argv[2] if len(sys.argv) > 2 else "classifier-v0-v0"
EVENTS = sys.argv[3:] or ["5757540", "5745628", "5687370", "5744291", "5642493"]
MOVES_AT = "e92afd6"   # T-72: ml/moves.py as classifier-v0 was trained on
OUT = Path(__file__).resolve().parent.parent / "test/moves"
sys.path.append(str(LB / "ml"))
import replay_physics as rp  # noqa: E402

ck = torch.load(LB / f"data/ladder/ml/moves/{VERSION}/mlp.pt", weights_only=False)
st = {k: v.float() for k, v in ck["state"].items()}
FEATURES = list(ck["features"])


def mlp(X):
    Z = np.clip(np.where(np.isfinite(X), X, np.nan), -1e3, 1e3)
    Z = torch.from_numpy(np.nan_to_num((Z - ck["mu"]) / ck["sd"]).astype(np.float32))
    h = torch.relu(Z @ st["body.0.weight"].T + st["body.0.bias"])
    h = torch.relu(h @ st["body.3.weight"].T + st["body.3.bias"])
    f = torch.softmax(h @ st["form.weight"].T + st["form.bias"], 1).numpy()
    t = torch.softmax(h @ st["tactic.weight"].T + st["tactic.bias"], 1).numpy()
    return f, t


def arr(a, n=None):
    """R × T as nested lists, null where NaN; exact unless rounded to n places."""
    return [[None if not np.isfinite(x) else float(x) if n is None else round(float(x), n) for x in row] for row in np.asarray(a, float)]


src = subprocess.run(["git", "-C", str(LB), "show", f"{MOVES_AT}:ml/moves.py"], check=True, capture_output=True, text=True).stdout
tmp = Path(tempfile.mkdtemp()) / "moves_v0.py"
tmp.write_text(src)
spec = importlib.util.spec_from_file_location("moves_v0", tmp)
mv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mv)
mv.ROOT, mv.MOVES, mv.PHYS = LB, LB / "data/ladder/ml/moves", LB / "data/ladder/ml/physics/replays"   # it finds them from its own path
assert list(mv.FEATURES) == FEATURES
OUT.mkdir(parents=True, exist_ok=True)
for ev in EVENTS:
    m, A = rp.load(ev)
    z = np.load(LB / f"data/ladder/ml/physics/replays/{ev}.npz")
    wf = next(p for p in (LB / f"data/ladder/ml/moves/wattson/{ev}.json", LB / f"data/ladder/ml/moves/wattson/replay-gist-{m['name']}.json") if p.exists())
    w = json.loads(wf.read_text())
    s = pd.DataFrame(mv.race(ev)).sort_values(["rider", "t0", "src"])
    pf, pt = mlp(s[FEATURES].to_numpy(np.float64)) if len(s) else (np.zeros((0, 5)), np.zeros((0, 10)))
    rows = []
    for k, (_, r) in enumerate(s.iterrows()):
        rows.append({"rider": int(r["rider"]), "t0": int(r["t0"]), "t1": int(r["t1"]), "onset": int(r["onset"]), "src": r["src"],
                     "features": [None if not np.isfinite(r[f]) else float(r[f]) for f in FEATURES],
                     "form": pf[k].round(6).tolist(), "tactic": pt[k].round(6).tolist()})
    fx = {"version": VERSION, "event": int(m["event"]), "name": m["name"], "date": m.get("date"), "era": str(z["era"]),
          "ids": [int(a) for a in m["ids"]], "cp": [float(c) for c in m["cp"]], "kg": [float(k) for k in m["kg"]], "T": m["T"],
          "input": {k: arr(A[k]) for k in ("d", "v", "power", "grade")},
          "surges": [{"rider": e["rider"], "t0": e["t0"], "t1": e["t1"]} for e in w["events"]],
          "physics": {"share": arr(z["share"], 4), "x": arr(z["x"], 3), "role": z["role"].astype(int).tolist(),
                      "c": [float(c) for c in z["c"]], "heightScale": float(z["height_scale"])},
          "segments": rows}
    (OUT / f"{ev}.json").write_text(json.dumps(fx, separators=(",", ":")))
    share = LB / f"data/ladder/shares/replay-gist-{m['name']}.zra"
    if share.exists():
        shutil.copyfile(share, OUT / f"{ev}.zra")
    print(f"{ev} ({m['name']}): {len(m['ids'])} riders, {m['T']} s, {len(rows)} segments")
