"""A stand-in for Ladder Buddy's model export (its T-73): its move classifier's MLP as the JSON
Wattson's move model reads (src/kernel/moves/model.ts, written down in analysis.md).

Reads Ladder Buddy's files and writes only the JSON here; Ladder Buddy is left as it is:
  classifier-<v>/mlp.pt     weights, feature normalisation, features, class names
  ml/moves.py               the detector thresholds (copied below; check them against it)
  physics/draft-fit.json    the draft fit, and draft-samples.npz for the side factor on a wheel
  ml/replay_physics.py, ml/actions.py   the physics constants (copied below)

  python3 -P scripts/move-model-convert.py [../zwiftLadderBuddy] [classifier-v0-v0]
Writes src/kernel/moves/model.json. Once T-73 exports this itself, this script goes.
"""

import json
import sys
from pathlib import Path

import numpy as np
import torch

LB = Path(sys.argv[1] if len(sys.argv) > 1 else "../zwiftLadderBuddy").resolve()
VERSION = sys.argv[2] if len(sys.argv) > 2 else "classifier-v0-v0"
OUT = Path(__file__).resolve().parent.parent / "src/kernel/moves/model.json"

ck = torch.load(LB / f"data/ladder/ml/moves/{VERSION}/mlp.pt", weights_only=False)
st = {k: v.numpy().astype(float) for k, v in ck["state"].items()}
vocab = json.loads((LB / "ml/moves_vocab.json").read_text())["version"]
df = json.loads((LB / "data/ladder/ml/physics/draft-fit.json").read_text())["all"]
z = np.load(LB / "data/ladder/ml/physics/draft-samples.npz")
on = (z["gap_m"] < df["g0_m"]) & np.isfinite(z["lat_m"])
side = float(np.mean(np.exp(-(z["lat_m"][on] / df["w_m"]) ** 2)))

r = lambda a, n=6: np.round(np.asarray(a, float), n).tolist()
layer = lambda k: {"w": r(st[f"{k}.weight"]), "b": r(st[f"{k}.bias"])}
model = {
    "schema": "wattson-move-model/1",
    "version": VERSION,
    "vocab": vocab,
    "export": "stand-in: converted from Ladder Buddy's mlp.pt by scripts/move-model-convert.py",
    "features": list(ck["features"]),
    "norm": {"mu": r(ck["mu"], 8), "sd": r(ck["sd"], 8), "clip": 1000},
    "body": [layer("body.0"), layer("body.3")],
    "heads": {
        "form": {"classes": list(ck["forms"]), **layer("form")},
        "tactic": {"classes": list(ck["tactics"]), **layer("tactic")},
    },
    # ml/moves.py
    "detect": {"hot": 1.2, "ease": 0.95, "sustain": 0.85, "mergeS": 4, "stretchS": 8, "minHotS": 3,
               "minSustainS": 30, "maxS": 600, "steadyEveryS": 120, "steadyS": 20, "quiet": 1.0,
               "hard": 1.3, "wattsonOverlap": 0.5, "roles": ["front", "wheel", "pack", "ahead", "between", "behind"]},
    # ml/replay_physics.py, ml/actions.py
    "physics": {"draft": {"s1": df["s1"], "s2": df["s2"], "s3": df["s3"], "fullM": df["g0_m"], "fallM": df["L_m"],
                          "side": round(side, 6), "aheadM": 20, "maxGapM": 50},
                "g": 9.81, "crr": 0.004, "bikeKg": 1, "winS": 5, "scales": [0.8, 3.5, 0.05],
                "c": {"min": 0.1, "max": 0.3, "fallback": 0.2, "minWindows": 40, "trim": 0.95},
                "wheelM": 6, "groupGapS": 2},
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(model, separators=(",", ":")))
print(f"{VERSION} ({len(model['features'])} features, side {side:.4f}) → {OUT} ({OUT.stat().st_size // 1024} kB)")
