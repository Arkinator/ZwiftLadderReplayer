"""TASK-101: scores scripts/route-panel-backtest.ts' output against the real results.

    python3 -I scripts/route-panel-backtest.py out-0.jsonl [out-1.jsonl …]

Margin = home points − away points. Per forecast (the panel: away line-ups guessed; the sim on the away side as it rode;
forecast.ts on vELO, actual line-ups): Pearson r, RMSE and sign accuracy of the margin, Brier and log-loss of the win
chance (a draw counts half), calibration by bins. Then: did the home side beat the panel's forecast when the screen
favoured the raced route for it (favour = the route's screen points minus the pool's mean)? 95 % CIs by fixture bootstrap.
"""
import json
import math
import random
import sys

rows = [json.loads(line) for f in sys.argv[1:] for line in open(f) if line.strip()]
print(f"{len(rows)} fixtures, {sum(r['held'] for r in rows)} held, {rows and min(r['at'] for r in rows)[:10]} .. {rows and max(r['at'] for r in rows)[:10]}")


def margin(f):
    return f['ours'] - f['theirs']


def real_m(r):
    return r['real'][0] - r['real'][1]


def outcome(r):
    m = real_m(r)
    return 1.0 if m > 0 else 0.0 if m < 0 else 0.5


def pearson(x, y):
    n = len(x)
    mx, my = sum(x) / n, sum(y) / n
    sxy = sum((a - mx) * (b - my) for a, b in zip(x, y))
    sx = math.sqrt(sum((a - mx) ** 2 for a in x))
    sy = math.sqrt(sum((b - my) ** 2 for b in y))
    return sxy / (sx * sy) if sx and sy else float('nan')


def stats(rs, key):
    x = [margin(r[key]) for r in rs]
    y = [real_m(r) for r in rs]
    w = [min(1 - 1e-3, max(1e-3, r[key]['win'])) for r in rs]
    o = [outcome(r) for r in rs]
    decided = [(a, b) for a, b in zip(x, y) if b != 0]
    return {
        'r': pearson(x, y),
        'rmse': math.sqrt(sum((a - b) ** 2 for a, b in zip(x, y)) / len(x)),
        'bias': sum(a - b for a, b in zip(x, y)) / len(x),
        'sign': sum((a > 0) == (b > 0) for a, b in decided) / len(decided),
        'brier': sum((p - t) ** 2 for p, t in zip(w, o)) / len(w),
        'logloss': -sum(t * math.log(p) + (1 - t) * math.log(1 - p) for p, t in zip(w, o)) / len(w),
    }


def boot(rs, fn, n=2000, seed=1):
    rnd = random.Random(seed)
    vals = sorted(fn([rs[rnd.randrange(len(rs))] for _ in rs]) for _ in range(n))
    return vals[int(0.025 * n)], vals[int(0.975 * n)]


def show(rs, keys, label):
    print(f"\n{label}: {len(rs)} fixtures")
    print(f"{'forecast':<10} {'r':>6} {'RMSE':>6} {'bias':>6} {'sign':>6} {'Brier':>6} {'logloss':>7}")
    for k in keys:
        s = stats(rs, k)
        print(f"{k:<10} {s['r']:6.3f} {s['rmse']:6.2f} {s['bias']:+6.2f} {s['sign']:6.3f} {s['brier']:6.3f} {s['logloss']:7.3f}")
    base = keys[0]
    for k in keys[1:]:
        for m in ('r', 'brier'):
            d = stats(rs, base)[m] - stats(rs, k)[m]
            lo, hi = boot(rs, lambda b: stats(b, base)[m] - stats(b, k)[m])
            print(f"  {base} − {k} {m}: {d:+.3f} [{lo:+.3f}, {hi:+.3f}]")


show(rows, ['panel', 'oracle'], 'All')
both = [r for r in rows if r['velo']]
show(both, ['panel', 'oracle', 'velo'], 'With vELO on both sides')

print('\nCalibration of the panel\'s win chance (a draw counts half):')
bins = [0, 0.2, 0.4, 0.6, 0.8, 1.0001]
for lo, hi in zip(bins, bins[1:]):
    b = [r for r in rows if lo <= r['panel']['win'] < hi]
    if b:
        print(f"  {lo:.1f}–{min(hi, 1):.1f}: n {len(b):4d}  said {sum(r['panel']['win'] for r in b) / len(b):.3f}  won {sum(outcome(r) for r in b) / len(b):.3f}")

sp = sum(r['panel']['spread'] for r in rows) / len(rows)
res = [real_m(r) - margin(r['panel']) for r in rows]
print(f"\nSpread (SD of the margin over their line-ups, sim noise included): mean {sp:.2f} pts; the real margin's RMSE around the forecast {math.sqrt(sum(x * x for x in res) / len(res)):.2f}")
size_off = [r for r in rows if r['sizes'] and r['sizes'][0] != r['n'][1]]
print(f"Their guessed size differs from the size they rode in {len(size_off)} of {len(rows)} fixtures")

print('\nDid the home side beat the panel\'s forecast where the screen favoured the raced route for it?')
fav = [r['favour'] for r in rows]
print(f"  corr(favour, real − panel margin) {pearson(fav, res):+.3f} {tuple(round(v, 3) for v in boot(rows, lambda b: pearson([r['favour'] for r in b], [real_m(r) - margin(r['panel']) for r in b])))}")
ranked = sorted(rows, key=lambda r: r['rank'])
third = len(ranked) // 3
for name, part in (('screen top third', ranked[:third]), ('middle third', ranked[third:2 * third]), ('bottom third', ranked[2 * third:])):
    rr = [real_m(r) - margin(r['panel']) for r in part]
    lo, hi = boot(part, lambda b: sum(real_m(r) - margin(r['panel']) for r in b) / len(b))
    print(f"  raced route in the pool's {name} for home: n {len(part)}, real − forecast {sum(rr) / len(rr):+.2f} [{lo:+.2f}, {hi:+.2f}]")
