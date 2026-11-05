# TASK-27 (doc-5 step 5): do the sim's gains for real moves hold up in real races? Reads attack-replay
# output run with the team outcomes (RUNS=40 MAX_MOVES=10 on the training races) and prints, by kind
# of move, the sim's predicted gain (with − without, from the second the move started) against the real
# one (real − sim without), with race-clustered bootstrap ranges; the slope of real on predicted, half
# the runs an instrument for the other half; and the moves the sim says gain or lose, scored on the
# other half. The numbers behind src/kernel/plan/realcheck.ts. Outputs hold no rider data; the input does.
#
#   python3 scripts/realcheck-calib.py ar-s5.jsonl
import json, sys, numpy as np

rows = []
for l in open(sys.argv[1]):
    r = json.loads(l)
    for m in r.get('moves', []):
        t = m.get('team')
        if not t or t['share0'] is None: continue
        if t.get('shareA') is None: continue
        # Half A and half B of the paired runs (equal halves): B = 2 · all − A.
        pA = lambda k: t[k + 'A'] - t[k + '0A']
        pB = lambda k: (2 * t[k] - t[k + 'A']) - (2 * t[k + '0'] - t[k + '0A'])
        rows.append(dict(race=r['race'], frac=m['frac'], dur=m['dur'], pct=m['pct'], grade=m['grade'] or 0, mates=m['mates'],
                         ps=t['share'] - t['share0'], rs=t['real']['share'] - t['share0'], psA=pA('share'), psB=pB('share'),
                         pw=t['win'] - t['win0'], rw=t['real']['win'] - t['win0'], pwA=pA('win'), pwB=pB('win'), w0=t['win0']))
print(f"{len(rows)} moves in {len(set(x['race'] for x in rows))} races")
TYPES = {
    'all': lambda m: True,
    'early (<15 %)': lambda m: m['frac'] < 0.15,
    'early hard, team on the wheel': lambda m: m['frac'] < 0.15 and m['pct'] >= 150 and m['mates'] >= 1,
    'climb (3 %+)': lambda m: m['grade'] >= 3,
    'climb with team': lambda m: m['grade'] >= 3 and m['mates'] >= 1,
    'long (2 min+)': lambda m: m['dur'] >= 120,
    'mid (15-75 %)': lambda m: 0.15 <= m['frac'] < 0.75,
    'late (75 %+)': lambda m: m['frac'] >= 0.75,
    'underdog (win <40 %)': lambda m: m['w0'] < 0.4,
    'favourite (win >60 %)': lambda m: m['w0'] > 0.6,
    'underdog, early hard, team': lambda m: m['w0'] < 0.4 and m['frac'] < 0.15 and m['pct'] >= 150 and m['mates'] >= 1,
}
rng = np.random.default_rng(0)
REPS = 1000

def clustered(sel, keys):
    races = sorted(set(m['race'] for m in sel))
    by = {r: [] for r in races}
    for m in sel: by[m['race']].append(m)
    arr = {r: np.array([[m[k] for k in keys] for m in by[r]]) for r in races}
    out = []
    for _ in range(REPS):
        pick = rng.integers(0, len(races), len(races))
        X = np.concatenate([arr[races[i]] for i in pick])
        out.append(X)
    return races, out

def stats(sel, p, r):
    # Columns: prediction (all runs), real gain, half A, half B. Slope: real on prediction, half B as the
    # instrument for half A (noise in a prediction would flatten a plain regression), scaled for the
    # full prediction's smaller noise being irrelevant to the slope's meaning (gain per unit predicted).
    keys = [p, r, p + 'A', p + 'B']
    X = np.array([[m[k] for k in keys] for m in sel])
    _, boots = clustered(sel, keys)
    def f(X):
        mp, mr = X[:, 0].mean(), X[:, 1].mean()
        c = np.cov(X[:, 3], X[:, 2])[0, 1]
        slope = np.cov(X[:, 3], X[:, 1])[0, 1] / c if abs(c) > 1e-12 else np.nan
        return mp, mr, slope
    est = f(X); B = np.array([f(b) for b in boots])
    lo, hi = np.nanpercentile(B, 2.5, 0), np.nanpercentile(B, 97.5, 0)
    gap = B[:, 1] - B[:, 0]
    return est, lo, hi, (est[1] - est[0], np.percentile(gap, 2.5), np.percentile(gap, 97.5))

for p, r, name in [('ps', 'rs', 'points share'), ('pw', 'rw', 'win')]:
    print(f"\n{name}: predicted gain (sim with − without) against real (real − sim without), ×100")
    print(f"{'':32s} {'moves':>6s} {'races':>6s} {'predicted':>18s} {'real':>22s} {'real − predicted':>22s} {'slope':>18s}")
    for k, fn in TYPES.items():
        sel = [m for m in rows if fn(m)]
        if len(sel) < 30: print(f"{k:32s} {len(sel):6d}"); continue
        (mp, mr, sl), lo, hi, g = stats(sel, p, r)
        print(f"{k:32s} {len(sel):6d} {len(set(m['race'] for m in sel)):6d} {100*mp:+6.2f} [{100*lo[0]:+5.2f},{100*hi[0]:+5.2f}] {100*mr:+6.2f} [{100*lo[1]:+6.2f},{100*hi[1]:+6.2f}] {100*g[0]:+6.2f} [{100*g[1]:+6.2f},{100*g[2]:+6.2f}] {sl:+5.2f} [{lo[2]:+5.2f},{hi[2]:+5.2f}]")
    # Binned by half A's prediction; half B's (independent noise) and the real gain read off.
    A = np.array([m[p + 'A'] for m in rows]); Bp = np.array([m[p + 'B'] for m in rows]); R = np.array([m[r] for m in rows])
    qs = np.quantile(A, [0, .1, .25, .5, .75, .9, 1])
    print(f"  by predicted gain (binned on half A, predicted = half B):")
    for a, b in zip(qs[:-1], qs[1:]):
        s = (A >= a) & (A <= b)
        print(f"    {100*a:+6.2f} … {100*b:+6.2f}  n {s.sum():5d}  predicted {100*Bp[s].mean():+6.2f}  real {100*R[s].mean():+6.2f} ±{100*R[s].std()/np.sqrt(s.sum()):.2f}")

rng = np.random.default_rng(1)
def ci(sel, f):
    races = sorted(set(m['race'] for m in sel)); by = {r: [m for m in sel if m['race'] == r] for r in races}
    B = [f(sum((by[races[i]] for i in rng.integers(0, len(races), len(races))), [])) for _ in range(400)]
    return np.percentile(B, 2.5), np.percentile(B, 97.5)
for thr, lab in [(0.025, 'sim says gains (half A ≥ +2.5)'), (-0.025, 'sim says loses (half A ≤ −2.5)')]:
    print(f"\nwin, ×100 — moves the {lab}: half B's prediction, real gain, real − sim-without intercept of the type")
    for k, fn in TYPES.items():
        sel = [m for m in rows if fn(m) and (m['pwA'] >= thr if thr > 0 else m['pwA'] <= thr)]
        rest = [m for m in rows if fn(m)]
        if len(sel) < 40: print(f"  {k:32s} {len(sel):5d}"); continue
        b = np.mean([m['pwB'] for m in sel]); r = np.mean([m['rw'] for m in sel]); base = np.mean([m['rw'] for m in rest])
        lo, hi = ci(sel, lambda s: np.mean([m['rw'] for m in s]))
        print(f"  {k:32s} {len(sel):5d}  predicted {100*b:+6.2f}  real {100*r:+6.2f} [{100*lo:+6.2f},{100*hi:+6.2f}]  type's average real {100*base:+6.2f}")
