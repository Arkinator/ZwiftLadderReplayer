"""The plan yardstick (TASK-38, doc-6 "TASK-38"): does the sim answer "what if this climb is ridden hard?" as real races do?

Real side. Per race, the decisive climb: the last ascent of the biggest climb (gain within max(3 m, 20 %) of the biggest,
10 m+). Its front group: the first group at the foot with 3+ riders with power (riders crossing the foot within 2 s).
I: the front group's median power / CP on it (the sim's CP for each rider, ZwiftPower bests). Its context: the climb
levers' L1 table (duration x grade x dominance x phase) times the route's habit on that climb, both fitted on the
training races (md5(race id) mod 5 != 0); the duration is the route's median front-group time on that climb in training
races (3+ needed). Hd = I - context (x CP). The front group's riders: relT = log of their best for the climb's duration
over the group's median; their real place; W3's pre-race expected place (ZwiftPower bests, before TASK-37).

Sim side: scripts/plan-yardstick.ts restarts the sim just before the climb's foot from the race as it stood and rides it
set to the context's intensity (ctx), the real one (real), the context's + 0.1 (hard), or its own pace (own).

  python scripts/plan-yardstick.py climbs GROUPS LEVERS ALLZP OUT   the real side: OUT = climbs.jsonl, one line per race
  python scripts/plan-yardstick.py real CLIMBS                      the real effect (held and all races)
  python scripts/plan-yardstick.py score CLIMBS SIM [SIM ...]       the sim's shift against the real one (held races)
  python scripts/plan-yardstick.py pair CLIMBS SIM_A SIM_B          two sim runs paired

GROUPS: every group on every climb of the crawled races (doc-6 "Climb levers", groups.ts); LEVERS: its fitted tables
(fit_tables.py); ALLZP: W3's pre-race expected places with ZwiftPower bests. All three and every output hold other
riders' data: scratch only, never in git. Places are in a 10-rider race (x 10 / riders); race bootstrap for every CI.
"""
import json, math, hashlib, collections, sys, numpy as np
from scipy.stats import spearmanr
rng = np.random.default_rng(7)
DUR = [5, 15, 30, 60, 120, 300, 600, 1200]
K = ('ctx', 'real', 'hard', 'own')
C = {}
fm = lambda t, d=3: f"{t[0]:+.{d}f} [{t[1]:+.{d}f}, {t[2]:+.{d}f}]"

def boot(n, stat, B=400):
    v = stat(np.arange(n)); bs = [stat(rng.integers(0, n, n)) for _ in range(B)]
    return v, np.nanpercentile(bs, 2.5), np.nanpercentile(bs, 97.5)

def lin(cv, s):
    pts = [(d, w) for d, w in zip(DUR, cv) if w and w > 0]
    if len(pts) < 2: return None
    if s <= pts[0][0]: return pts[0][1]
    for (t0, w0), (t1, w1) in zip(pts, pts[1:]):
        if s <= t1: return w0 + (w1 - w0) * math.log(s / t0) / math.log(t1 / t0)
    return pts[-1][1]
held_of = lambda rid: int(hashlib.md5(rid.encode()).hexdigest(), 16) % 5 == 0

def build(groups, levers, allzp, outp):
    """climbs.jsonl: one line per race with a decisive climb (see the top)."""
    L = json.load(open(levers)); T = L['table']; Sb, Gb = L['Sb'], L['Gb']
    EXP = {}
    for l in open(allzp):
        r = json.loads(l); EXP[r['race']] = r
    SR = collections.defaultdict(list)
    for l in open(groups):
        race = json.loads(l)
        if held_of(race['race']) or not race['climbs']: continue
        for g in race['groups']:
            if g['rank'] == 0 and g['climbS']: SR[((race['route'] or '').lower(), round(race['climbs'][g['ci']]['fromM'] / 200))].append(g['climbS'])
    out = open(outp, 'w'); n = 0
    for l in open(groups):
        race = json.loads(l); e = EXP.get(race['race'])
        if not e or not race['climbs']: continue
        cl = race['climbs']; gains = [c['gain'] or 0 for c in cl]; top = max(gains)
        if top < 10: continue
        same = lambda g: abs(g - top) <= max(3, .2 * top)
        k = max(i for i, g in enumerate(gains) if same(g)); c = cl[k]; gain = gains[k]
        ln = max(1, c['toM'] - c['fromM']); grade = gain / ln
        Ss = SR.get(((race['route'] or '').lower(), round(c['fromM'] / 200)), [])
        if len(Ss) < 3: continue
        S = float(np.median(Ss))
        others = [g for g in gains if abs(g - gain) > max(3, .2 * gain)]
        dom = gain / max(5, max(others) if others else 5)
        fin = c['toM'] > race['L'] - 1500
        ctx = T[int(np.digitize(S, Sb))][int(np.digitize(grade, Gb))][1 if dom >= 1.5 else 0][2 if fin else 1]
        spot = [s for s in L['route'].get((race['route'] or '').lower(), []) if abs(s[0] - c['fromM']) <= 200]
        habit = math.exp(spot[0][1]) if spot else 1.0
        rs = race['riders']
        gs = sorted([g for g in race['groups'] if g['ci'] == k], key=lambda g: g['rank'])
        front = None
        for g in gs:
            mem = [m for m in g['riders'] if m['pc'] and 0.2 < m['pc'] < 4]
            if len(mem) >= 3: front = g; break
        if not front: continue
        I = float(np.median([m['pc'] for m in front['riders'] if m['pc'] and 0.2 < m['pc'] < 4]))
        ex = {x['id']: x for x in e['riders']}
        pT = {m['i']: lin(rs[m['i']]['b'], S) for m in front['riders']}
        okT = [p for p in pT.values() if p]
        if len(okT) < 3: continue
        med = float(np.median(okT))
        riders = []
        for m in front['riders']:
            r = rs[m['i']]; x = ex.get(r['id']); p = pT[m['i']]
            riders.append(dict(id=r['id'], side=r['side'], relT=math.log(p / med) if p else 0.0, hasT=1 if p else 0, place=r['place'], w3=x['zSim'] if x else None, kept=m['kept'], pc=m['pc']))
        nf = sum(1 for r in rs if r['place'] is not None)
        rec = dict(race=race['race'], held=held_of(race['race']), route=race['route'], L=race['L'], n=len(rs), nf=nf, ci=k, fromM=c['fromM'], toM=c['toM'], gain=gain, grade=grade,
                   S=S, Sown=front['climbS'], dom=dom, fin=1 if fin else 0, rank=front['rank'], t0=front['t0'], I=I, ctx=ctx * habit, ctx0=ctx, habit=habit,
                   Hd=I - ctx * habit, H=math.log(I / (ctx * habit)), home=e['home'], away=e['away'], zWin=e['zWin'], riders=riders)
        out.write(json.dumps(rec) + '\n'); n += 1
    print(n, 'races with a decisive climb', file=sys.stderr)

CLS = [('all', lambda r: True), ('< 1 min', lambda r: r['S'] < 60 and not r['fin']), ('1-3 min', lambda r: 60 <= r['S'] < 180 and not r['fin']),
       ('3 min+', lambda r: r['S'] >= 180 and not r['fin']), ('finale', lambda r: r['fin'])]

def rider_rows(races, y):
    """X: 1, relT, Hd, relT*Hd, hasT; y(race, rider) -> value or None; groups: race index."""
    X, Y, G = [], [], []
    for k, r in enumerate(races):
        for x in r['riders']:
            v = y(r, x)
            if v is None: continue
            X.append([1, x['relT'], r['Hd'], x['relT'] * r['Hd'], x['hasT']]); Y.append(v); G.append(k)
    return np.array(X), np.array(Y), np.array(G)

def fit(X, Y, G, B=300):
    b = np.linalg.lstsq(X, Y, rcond=None)[0]
    idx = {}
    for i, g in enumerate(G): idx.setdefault(g, []).append(i)
    keys = list(idx); bs = []
    for _ in range(B):
        s = np.concatenate([idx[k] for k in rng.choice(keys, len(keys))]); bs.append(np.linalg.lstsq(X[s], Y[s], rcond=None)[0])
    bs = np.array(bs)
    return b, np.percentile(bs, [2.5, 97.5], axis=0)

def uphill(r):
    t = {}
    for s in ('home', 'away'):
        v = [x['relT'] for x in r['riders'] if x['side'] == s and x['hasT']]
        t[s] = np.mean(v) if v else None
    if t['home'] is None or t['away'] is None or t['home'] == t['away']: return None, 0
    up = 'home' if t['home'] > t['away'] else 'away'
    return up, abs(t['home'] - t['away'])

def team_res(r):
    up, edge = uphill(r)
    if not up: return None
    res = 1 if r['home'] > r['away'] else 0 if r['home'] < r['away'] else .5
    if up == 'away': res = 1 - res
    exp = r['zWin'] if up == 'home' else 1 - r['zWin']
    return res - exp, edge

def real(climbs):
    """The real effect, held and all races."""
    R = [json.loads(l) for l in open(climbs)]
    for part in ['held', 'all']:
        rs = [r for r in R if r['held']] if part == 'held' else R
        print(f"\n== {part} races ({len(rs)})  rider: place against W3's pre-race expectation, 10-rider race")
        print(f"{'climb':10s} {'races':>6s} {'rows':>6s} {'Hd sd':>6s}  {'10% better, usual pace':>22s}  {'lever per 0.1 CP (95% CI)':>30s}  | team: uphill team's result - W3, slope per 0.1 CP; easy / mid / hard third")
        for nm, f in CLS:
            x = [r for r in rs if f(r)]
            X, Y, G = rider_rows(x, lambda r, q: (q['place'] - q['w3']) / r['n'] * 10 if q['place'] is not None and q['w3'] is not None else None)
            b, ci = fit(X, Y, G)
            tr = [(team_res(r), r['Hd']) for r in x]; tr = [(a[0], h) for a, h in tr if a]
            ty = np.array([a for a, _ in tr]); th = np.array([h for _, h in tr])
            A = np.c_[np.ones(len(th)), th]; tb = np.linalg.lstsq(A, ty, rcond=None)[0]
            bsl = []
            for _ in range(500):
                s = rng.integers(0, len(th), len(th)); bsl.append(np.linalg.lstsq(A[s], ty[s], rcond=None)[0][1])
            q = np.percentile(th, [33.3, 66.7])
            ter = [ty[(th >= lo) & (th < hi)].mean() for lo, hi in [(-9, q[0]), (q[0], q[1]), (q[1], 9)]]
            print(f"{nm:10s} {len(x):6d} {len(Y):6d} {np.std([r['Hd'] for r in x]):6.3f}  {b[1]*.1:+22.2f}  {b[3]*.01:+10.3f} [{ci[0][3]*.01:+.3f}, {ci[1][3]*.01:+.3f}]       |  {tb[1]*.1:+.3f} [{np.percentile(bsl,2.5)*.1:+.3f}, {np.percentile(bsl,97.5)*.1:+.3f}] (n {len(ty)});  {ter[0]:+.3f} / {ter[1]:+.3f} / {ter[2]:+.3f}")

    print("\n== selection on the decisive climb: kept (in the first cluster of 2+ at the top) ~ relT x Hd; change in the chance to be kept, 10 % better uphill, per 0.1 x CP harder")
    for part in ['held', 'all']:
        rs = [r for r in R if r['held']] if part == 'held' else R
        for nm, f in CLS:
            x = [r for r in rs if f(r)]
            X, Y, G = rider_rows(x, lambda r, q: q['kept'])
            b, ci = fit(X, Y, G, B=200)
            print(f"  {part:4s} {nm:9s} kept at usual pace, 10% better: {b[1]*.1:+.3f}   lever {b[3]*.01:+.3f} [{ci[0][3]*.01:+.3f}, {ci[1][3]*.01:+.3f}]")

def load(name):
    out = []
    for l in open(name):
        s = json.loads(l)
        if 'error' in s: continue
        c = C[s['race']]; n = c['n']; rows = []
        for x in c['riders']:
            if x['place'] is None: continue
            p = {k: s[k]['place'].get(str(x['id'])) for k in K}
            if any(v is None for v in p.values()): continue
            kp = {f'k_{k}': s[k].get('kept', {}).get(str(x['id'])) for k in K}; wt = {f'w_{k}': s[k].get('wTop', {}).get(str(x['id'])) for k in K}
            rows.append(dict(id=x['id'], side=x['side'], relT=x['relT'], hasT=x['hasT'], Hd=c['Hd'], real_place=x['place'] * 10 / n, real_kept=x['kept'], **kp, **wt,
                             w3=x['w3'] * 10 / n if x['w3'] is not None else None, **{k: v * 10 / n for k, v in p.items()}))
        out.append(dict(c=c, s=s, rows=rows))
    return out

def lever_of(rs, y):
    """Coefficient of relT x Hd (x 0.01: 10 % better, 0.1 x CP harder) in y ~ 1 + relT + Hd + relT Hd + hasT."""
    def st(ix):
        rows = [q for i in ix for q in rs[i]['rows'] if y(q) is not None]
        if len(rows) < 30: return np.nan
        X = np.array([[1, q['relT'], q['Hd'], q['relT'] * q['Hd'], q['hasT']] for q in rows]); Y = np.array([y(q) for q in rows])
        return np.linalg.lstsq(X, Y, rcond=None)[0][3] * .01
    return boot(len(rs), st)

def sim_lever(rs):
    """The sim's own lever: (place at ctx + 0.1) - (place at ctx) ~ 1 + relT + hasT, relT's coefficient x 0.1."""
    def st(ix):
        rows = [q for i in ix for q in rs[i]['rows']]
        X = np.array([[1, q['relT'], q['hasT']] for q in rows]); Y = np.array([q['hard'] - q['ctx'] for q in rows])
        return np.linalg.lstsq(X, Y, rcond=None)[0][1] * .1
    return boot(len(rs), st)

def calib(rs, dx, y):
    """Slope of y on the sim's shift dx (through the race's own mean: both centred per race)."""
    def st(ix):
        xs, ys = [], []
        for i in ix:
            a = np.array([dx(q) for q in rs[i]['rows']]); b = np.array([y(q) for q in rs[i]['rows']])
            if len(a) < 2: continue
            xs.append(a - a.mean()); ys.append(b - b.mean())
        x = np.concatenate(xs); yy = np.concatenate(ys)
        return float(x @ yy / (x @ x)) if x @ x > 0 else np.nan
    return boot(len(rs), st)

def team_rows(rs):
    out = []
    for r in rs:
        up, edge = uphill(r['c'])
        if not up: continue
        c, s = r['c'], r['s']
        res = 1 if c['home'] > c['away'] else 0 if c['home'] < c['away'] else .5
        w = {k: s[k]['win'] for k in K}
        if up == 'away': res = 1 - res; w = {k: 1 - v for k, v in w.items()}
        out.append(dict(res=res, Hd=c['Hd'], edge=edge, zw=c['zWin'] if up == 'home' else 1 - c['zWin'], **w))
    return out

def report(name):
    races = load(name)
    print(f"\n######## {name}: {len(races)} held races with a decisive climb")
    print("\n-- 1. The lever: places a rider 10 % better uphill than the front group gains when the climb is ridden 0.1 x CP harder (negative: gains), 10-rider race")
    print(f"{'climb':9s} {'races':>5s} {'rows':>5s} | {'real v W3 pre-race':>26s} | {'real v the sim at ctx':>26s} | {'sim: at real I v at ctx':>26s} | {'sim: ctx + 0.1 v ctx':>26s}")
    for nm, f in CLS:
        rs = [r for r in races if f(r['c'])]
        a = lever_of(rs, lambda q: q['real_place'] - q['w3'] if q['w3'] is not None else None)
        b = lever_of(rs, lambda q: q['real_place'] - q['ctx'])
        d = lever_of(rs, lambda q: q['real'] - q['ctx'])
        h = sim_lever(rs)
        print(f"{nm:9s} {len(rs):5d} {sum(len(r['rows']) for r in rs):5d} | {fm(a):>26s} | {fm(b):>26s} | {fm(d):>26s} | {fm(h):>26s}")
    print("\n-- 2. Calibration: the real place against the sim's at ctx, on the sim's shift (at the real I against ctx); slope 1: the sim's shift is the real one, 0: it says nothing")
    print(f"{'climb':9s} {'slope':>26s} | {'sd of the sim shift':>20s} | {'mean |shift|':>12s} | rank corr real order v sim: ctx / real I / own (front group) | real I - ctx better")
    for nm, f in CLS:
        rs = [r for r in races if f(r['c'])]
        sl = calib(rs, lambda q: q['real'] - q['ctx'], lambda q: q['real_place'] - q['ctx'])
        sh = np.concatenate([[q['real'] - q['ctx'] for q in r['rows']] for r in rs])
        def rc(k):
            v = []
            for r in rs:
                if len(r['rows']) < 3: v.append(np.nan); continue
                x = spearmanr([q['real_place'] for q in r['rows']], [q[k] for q in r['rows']])[0]; v.append(x)
            return np.array(v)
        R = {k: rc(k) for k in ('ctx', 'real', 'own')}
        ok = ~np.isnan(R['ctx']) & ~np.isnan(R['real'])
        dd = boot(ok.sum(), lambda ix: np.mean((R['real'][ok] - R['ctx'][ok])[ix]))
        print(f"{nm:9s} {fm(sl, 2):>26s} | {np.std(sh):20.3f} | {np.mean(np.abs(sh)):12.3f} | {np.nanmean(R['ctx']):.3f} / {np.nanmean(R['real']):.3f} / {np.nanmean(R['own']):.3f} (n {ok.sum()}) | {fm(dd)}")
    print("\n-- 3. Teams: the team better uphill in the front group; its result (1 / 0.5 / 0) against win chances; slope per 0.1 x CP of Hd, and the sim's shift")
    print(f"{'climb':9s} {'n':>5s} | {'real (res - W3 pre) on Hd':>26s} | {'real (res - sim ctx) on Hd':>26s} | {'sim (real I - ctx) on Hd':>26s} | {'sim ctx+0.1 - ctx':>8s} | {'calibration slope':>24s} | Brier ctx / real I / own")
    for nm, f in CLS:
        rs = team_rows([r for r in races if f(r['c'])])
        def slope(y):
            def st(ix):
                h = np.array([rs[i]['Hd'] for i in ix]); v = np.array([y(rs[i]) for i in ix])
                A = np.c_[np.ones(len(h)), h]; return np.linalg.lstsq(A, v, rcond=None)[0][1] * .1
            return boot(len(rs), st)
        a = slope(lambda t: t['res'] - t['zw']); b = slope(lambda t: t['res'] - t['ctx']); d = slope(lambda t: t['real'] - t['ctx'])
        hard = np.mean([t['hard'] - t['ctx'] for t in rs])
        def cal(ix):
            x = np.array([rs[i]['real'] - rs[i]['ctx'] for i in ix]); y = np.array([rs[i]['res'] - rs[i]['ctx'] for i in ix])
            x = x - x.mean(); y = y - y.mean(); return float(x @ y / (x @ x)) if x @ x > 0 else np.nan
        cl = boot(len(rs), cal)
        br = {k: np.mean([(t[k] - t['res']) ** 2 for t in rs]) for k in ('ctx', 'real', 'own')}
        print(f"{nm:9s} {len(rs):5d} | {fm(a):>26s} | {fm(b):>26s} | {fm(d):>26s} | {hard:+8.3f} | {fm(cl, 2):>24s} | {br['ctx']:.4f} / {br['real']:.4f} / {br['own']:.4f}")
    print("\n-- 4. Realism on the decisive climb (front group): intensity (median power / CP) and share dropped; real against the sim")
    print(f"{'climb':9s} | {'real I':>7s} {'ctx':>6s} {'sim own':>8s} {'sim at real I':>14s} | corr(real I, sim own I) | {'real dropped':>12s} {'sim own':>8s} {'sim at real I':>14s} {'ctx':>6s} {'ctx+0.1':>8s}")
    for nm, f in CLS:
        rs = [r for r in races if f(r['c'])]
        g = lambda k, key: np.array([r['s'][k][key] if r['s'][k][key] is not None else np.nan for r in rs], float)
        rI = np.array([r['c']['I'] for r in rs]); own = g('own', 'I')
        rd = np.mean([1 - np.mean([x['kept'] for x in r['c']['riders']]) for r in rs])
        ok = ~np.isnan(own)
        print(f"{nm:9s} | {np.median(rI):7.3f} {np.median([r['c']['ctx'] for r in rs]):6.3f} {np.nanmedian(own):8.3f} {np.nanmedian(g('real', 'I')):14.3f} | {np.corrcoef(rI[ok], own[ok])[0, 1]:+.3f} | {rd:12.3f} {np.nanmean(g('own', 'drop')):8.3f} {np.nanmean(g('real', 'drop')):14.3f} {np.nanmean(g('ctx', 'drop')):6.3f} {np.nanmean(g('hard', 'drop')):8.3f}")

def selection(name):
    races = load(name)
    if races[0]['rows'] and races[0]['rows'][0].get('k_ctx') is None: return
    print(f"\n######## {name}: selection on the climb (the front group's riders kept in the first cluster of 2+ at its top)")
    print("-- 5. The selection lever: change in the chance to be kept for a rider 10 % better uphill, per 0.1 x CP harder")
    print(f"{'climb':9s} | {'real (kept ~ relT x Hd)':>26s} | {'sim at real I v ctx':>26s} | {'sim ctx+0.1 v ctx':>26s} | AUC who is kept: real by relT / sim kept share at real I by real kept")
    from sklearn.metrics import roc_auc_score
    for nm, f in CLS:
        rs = [r for r in races if f(r['c'])]
        rs = [dict(r, rows=[q for q in r['rows'] if q['k_ctx'] is not None and q['k_real'] is not None and q['k_hard'] is not None]) for r in rs]
        if sum(len(r['rows']) for r in rs) < 50: continue
        a = lever_of(rs, lambda q: q['real_kept'])
        b = lever_of(rs, lambda q: q['k_real'] - q['k_ctx'])
        def st(ix):
            rows = [q for i in ix for q in rs[i]['rows']]
            X = np.array([[1, q['relT'], q['hasT']] for q in rows]); Y = np.array([q['k_hard'] - q['k_ctx'] for q in rows])
            return np.linalg.lstsq(X, Y, rcond=None)[0][1] * .1
        h = boot(len(rs), st)
        rows = [q for r in rs for q in r['rows']]
        yk = np.array([q['real_kept'] for q in rows])
        auc1 = roc_auc_score(yk, [q['relT'] for q in rows]); auc2 = roc_auc_score(yk, [q['k_real'] for q in rows])
        print(f"{nm:9s} | {fm(a):>26s} | {fm(b):>26s} | {fm(h):>26s} | {auc1:.3f} / {auc2:.3f}")
    print("\n-- 6. By how good uphill (fifths of relT in the front group), climbs of 3 min+ (not finale) and all: real kept; sim kept at ctx / ctx+0.1; W′ at the top ctx / ctx+0.1; place shift ctx+0.1 - ctx")
    for nm, f in [CLS[0], CLS[3]]:
        rows = [q for r in races if f(r['c']) for q in r['rows'] if q['k_ctx'] is not None and q['w_ctx'] is not None and q['w_hard'] is not None and q['k_hard'] is not None]
        if len(rows) < 50: continue
        a = np.array([[q['relT'], q['real_kept'], q['k_ctx'], q['k_hard'], q['w_ctx'], q['w_hard'], q['hard'] - q['ctx']] for q in rows], float)
        qs = np.percentile(a[:, 0], [20, 40, 60, 80])
        print(f"  {nm} ({len(rows)} rider rows)")
        for k, (lo, hi) in enumerate(zip([-9, *qs], [*qs, 9])):
            m = (a[:, 0] >= lo) & (a[:, 0] < hi); b = a[m].mean(0)
            print(f"    fifth {k + 1} (relT {np.median(a[m, 0]):+.3f}): real kept {b[1]:.2f} | sim kept {b[2]:.2f} / {b[3]:.2f} | W' at top {b[4]:.2f} / {b[5]:.2f} | place shift {b[6]:+.3f}")

def pair(a, b):
    """Two sim runs on the same races, paired: the calibration slope and the order's gain from the real intensity, a - b."""
    A = {r['c']['race']: r for r in load(a)}; B = {r['c']['race']: r for r in load(b)}
    ids = sorted(set(A) & set(B))
    def cal_parts(r):
        a = np.array([q['real'] - q['ctx'] for q in r['rows']]); b = np.array([q['real_place'] - q['ctx'] for q in r['rows']])
        if len(a) < 2: return 0., 0.
        a = a - a.mean(); b = b - b.mean(); return a @ b, a @ a
    def gain(r):
        if len(r['rows']) < 3: return np.nan
        rp = [q['real_place'] for q in r['rows']]
        x, y = spearmanr(rp, [q['real'] for q in r['rows']])[0], spearmanr(rp, [q['ctx'] for q in r['rows']])[0]
        return x - y
    for nm, f in CLS:
        ii = [i for i in ids if f(A[i]['c'])]
        def st(ix):
            s = [ii[k] for k in ix]
            pa = np.array([cal_parts(A[i]) for i in s]).sum(0); pb = np.array([cal_parts(B[i]) for i in s]).sum(0)
            return pa[0] / pa[1] - pb[0] / pb[1]
        ga = np.array([gain(A[i]) for i in ii]); gb = np.array([gain(B[i]) for i in ii]); ok = ~np.isnan(ga) & ~np.isnan(gb)
        d = boot(len(ii), st); g = boot(ok.sum(), lambda ix: np.mean((ga[ok] - gb[ok])[ix]))
        print(f"{nm:9s} calibration slope a - b {d[0]:+.2f} [{d[1]:+.2f}, {d[2]:+.2f}] | order gain from the real I, a - b {g[0]:+.4f} [{g[1]:+.4f}, {g[2]:+.4f}]")

if __name__ == '__main__':
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'climbs': build(*args)
    elif cmd == 'real': real(args[0])
    else:
        C.update({json.loads(l)['race']: json.loads(l) for l in open(args[0])})
        if cmd == 'score':
            for nm in args[1:]: report(nm); selection(nm)
        elif cmd == 'pair': pair(args[1], args[2])
