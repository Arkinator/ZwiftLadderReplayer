"""TASK-100: fit and check the route screen (src/kernel/scout/routeScreen.ts).

  python -I scripts/route-screen-fit.py fit  SIM=train-*.jsonl FEATS=feats.json [REAL=real-train.jsonl] [L2=1e-3]
  python -I scripts/route-screen-fit.py cv   SIM=… FEATS=…   (4-fold by fixture on training fixtures: sim-fit vs real-fit)
  python -I scripts/route-screen-fit.py eval SIM=held-*.jsonl FEATS=… COEF=coef.json   (once, at the end)
  python -I scripts/route-screen-fit.py real REAL=real-held.jsonl                          (screen vs forecast.ts on raced routes)

SIM: route-screen-bench.ts MODE=sim output; FEATS: MODE=feats. The model is routeScreen.ts's: strength = traits ·
(A + B · course features); expected points 10 − Σ_j σ(s_j − s_i). Fitted by least squares on the sim's per-rider
mean points (each line-up sample, each route) or on real per-rider points (REAL).
"""
import glob, json, os, sys
import numpy as np
import torch
from scipy.stats import spearmanr

torch.set_default_dtype(torch.float64)
T, F, NMAX = 8, 6, 12
env = os.environ
rng = np.random.default_rng(1)


def load_sim(pattern):
    fx = {}
    for f in sorted(glob.glob(pattern)):
        for line in open(f):
            o = json.loads(line)
            if o['type'] == 'fixture':
                o['routes'] = {}
                fx[o['key']] = o
            else:
                fx[o['key']]['routes'][o['routeId']] = o['per']
                if 'samples' in o:
                    fx[o['key']].setdefault('rsamples', {})[o['routeId']] = o['samples']
    full = max(len(f['routes']) for f in fx.values())
    return [f for f in fx.values() if len(f['routes']) == full]  # a fixture still being ridden is left out


def tr(v):
    return np.array([np.nan if x is None else x for x in v], float)


def filled(ids, sides, traits):
    """routeScreen.ts filled(): unknown riders their side's average, missing traits the race's."""
    X = np.array([tr(traits[str(i)]) if i > 0 and str(i) in traits else np.full(T, np.nan) for i in ids])
    known = np.array([i > 0 and str(i) in traits for i in ids])
    out = X.copy()
    race = np.nanmean(np.where(known[:, None], X, np.nan), 0) if known.any() else np.full(T, np.nan)
    for s in (0, 1):
        m = (np.array(sides) == s) & known
        sm = np.nanmean(X[m], 0) if m.any() else np.full(T, np.nan)
        for i in np.where((np.array(sides) == s) & ~known)[0]:
            out[i] = sm
    out = np.where(np.isfinite(out), out, race[None, :])
    return np.where(np.isfinite(out), out, 0.0)


def tensors(fixtures, routes):
    """Per (fixture, sample): X [N, R, NMAX, T] (their line-up may differ by route), side, mask; Y [N, R, NMAX] the sim's mean points."""
    Xs, Ss, Ms, Ys, own = [], [], [], [], []
    for fi, f in enumerate(fixtures):
        rs = f.get('rsamples', {})
        for k in range(len(f['samples'])):
            smps = [rs[r][k] if r in rs else f['samples'][k] for r in routes]
            n = len(f['ours']) + len(smps[0])
            if n > NMAX:
                continue
            sides = [0] * len(f['ours']) + [1] * (n - len(f['ours']))
            X = np.zeros((len(routes), NMAX, T)); cache = {}
            for ri, smp in enumerate(smps):
                key = tuple(smp)
                if key not in cache:
                    cache[key] = filled(f['ours'] + smp, sides, f['traits'])
                X[ri, :n] = cache[key]
            S = np.zeros(NMAX); S[:n] = sides
            M = np.zeros(NMAX); M[:n] = 1
            Y = np.zeros((len(routes), NMAX))
            for ri, r in enumerate(routes):
                Y[ri, :n] = f['routes'][r][k]['pts']
            Xs.append(X); Ss.append(S); Ms.append(M); Ys.append(Y); own.append(fi)
    return (torch.tensor(np.array(Xs)), torch.tensor(np.array(Ss)), torch.tensor(np.array(Ms)), torch.tensor(np.array(Ys)), np.array(own))


def points(X, M, G, A, B):
    """Expected points [N, R, NMAX] for strengths X·(A + B g)."""
    W = A[None, :] + G @ B.T            # [R, T]
    s = torch.einsum('nrit,rt->nri', X, W)  # [N, R, NMAX]
    d = s[:, :, None, :] - s[:, :, :, None]  # [N,R,i,j] = s_j - s_i
    p = torch.sigmoid(d) * M[:, None, None, :] * M[:, None, :, None]
    eye = torch.eye(X.shape[2])[None, None]
    beaten = (p * (1 - eye)).sum(-1)
    return (10 - beaten) * M[:, None, :]


def fit_sim(X, M, Y, G, l2=1e-3, init=None):
    A = torch.zeros(T, requires_grad=True) if init is None else torch.tensor(init[0], requires_grad=True)
    B = torch.zeros(T, F, requires_grad=True) if init is None else torch.tensor(init[1], requires_grad=True)
    opt = torch.optim.LBFGS([A, B], lr=1, max_iter=300, line_search_fn='strong_wolfe')
    nm = M.sum() * G.shape[0]

    def closure():
        opt.zero_grad()
        P = points(X, M, G, A, B)
        loss = ((P - Y) ** 2 * M[:, None, :]).sum() / nm + l2 * (B ** 2).sum()
        loss.backward()
        return loss
    for _ in range(3):
        opt.step(closure)
    return A.detach().numpy(), B.detach().numpy()


def load_real(path, scale):
    rows = []
    for line in open(path):
        o = json.loads(line)
        rs = o['riders']
        if len(rs) > NMAX or len(rs) < 4:
            continue
        ids = [r['id'] for r in rs]
        traits = {str(r['id']): r['x'] for r in rs if r['x'] is not None}
        X = np.zeros((NMAX, T)); X[:len(rs)] = filled(ids, [r['side'] for r in rs], traits)
        M = np.zeros(NMAX); M[:len(rs)] = 1
        Y = np.zeros(NMAX); Y[:len(rs)] = [r['pts'] for r in rs]
        g = (np.array([o['raw'][k] for k in KEYS]) - scale[:, 0]) / scale[:, 1]
        rows.append((X, M, Y, g, o))
    return rows


KEYS = ['hill', 'bigClimb', 'fin500', 'fin2k', 'km', 'flat']
SCALE = np.array([[2.172, 0.403], [6, 3.8], [1, 1.5], [2.3, 3], [22, 4], [0, 1]], float)  # routeScreen.ts FEATURE_SCALE


def fit_real(rows, l2=1e-3):
    X = torch.tensor(np.array([r[0] for r in rows])); M = torch.tensor(np.array([r[1] for r in rows]))
    Y = torch.tensor(np.array([r[2] for r in rows])); G = torch.tensor(np.array([r[3] for r in rows]))
    A = torch.zeros(T, requires_grad=True); B = torch.zeros(T, F, requires_grad=True)
    opt = torch.optim.LBFGS([A, B], lr=1, max_iter=300, line_search_fn='strong_wolfe')

    def closure():
        opt.zero_grad()
        W = A[None, :] + G @ B.T                # per race [N, T]
        s = torch.einsum('nit,nt->ni', X, W)
        d = s[:, None, :] - s[:, :, None]
        p = torch.sigmoid(d) * M[:, None, :] * M[:, :, None] * (1 - torch.eye(NMAX))[None]
        P = (10 - p.sum(-1)) * M
        loss = ((P - Y) ** 2 * M).sum() / M.sum() + l2 * (B ** 2).sum()
        loss.backward()
        return loss
    for _ in range(3):
        opt.step(closure)
    return A.detach().numpy(), B.detach().numpy()


def per_fixture(fixtures, routes, X, S, M, own, G, A, B):
    """Per fixture: the screen's and the sim's points of our side per route, and the sim's two noise halves."""
    with torch.no_grad():
        P = points(X, M, G, torch.tensor(A), torch.tensor(B)).numpy()
    out = []
    for fi, f in enumerate(fixtures):
        rows = np.where(own == fi)[0]
        if not len(rows):
            continue
        ours = (S[rows].numpy() == 0) & (M[rows].numpy() == 1)   # [k, NMAX]
        scr = (P[rows] * ours[:, None, :]).sum(-1).mean(0)       # [R]
        ks = [int(k) for k in range(len(f['samples'])) if len(f['ours']) + len(f['samples'][k]) <= NMAX]
        if env.get('SCREEN'):
            scr = np.array([SCREENS[f['key']][str(r)] for r in routes])
        sim = np.array([np.mean([sum(f['routes'][r][k]['pts'][:len(f['ours'])]) for k in ks]) for r in routes])
        ha = np.array([np.mean([f['routes'][r][k]['he'] for k in ks]) for r in routes])
        hb = np.array([np.mean([f['routes'][r][k]['ho'] for k in ks]) for r in routes])
        out.append(dict(key=f['key'], scr=scr, sim=sim, ha=ha, hb=hb, actual=f['routeId']))
    return out


KS = [1, 3, 5, 8, 10, 12, 15, 20, 25, 30]


def metrics(pf):
    """Per fixture: Spearman (screen vs sim), hit@k (the sim's best route in the screen's top k), points lost
    (sim's best − sim's best within the screen's top k); noise: the sim's halves against each other."""
    rows = []
    for x in pf:
        scr, sim, ha, hb = x['scr'], x['sim'], x['ha'], x['hb']
        top = np.argsort(-scr)
        best = int(np.argmax(sim))
        rank_best = int(np.where(top == best)[0][0]) + 1
        half = spearmanr(ha, hb)[0]
        # Half A's top k catching half B's best: what the sim's own noise allows.
        topa = np.argsort(-ha); bestb = int(np.argmax(hb))
        rows.append(dict(
            rho=spearmanr(scr, sim)[0], half=half, rel=2 * half / (1 + half) if half > -1 else np.nan,
            rank_best=rank_best, spread=sim.std(),
            hit={k: rank_best <= k for k in KS}, lost={k: sim.max() - sim[top[:k]].max() for k in KS},
            hitnoise={k: int(np.where(topa == bestb)[0][0]) < k for k in KS},
            # Near-best: the screen's top k holds a route the sim can't tell from its best (within one SE of a route's sim points).
            se=np.std(ha - hb) / 2,
            near={k: sim[top[:k]].max() >= sim.max() - np.std(ha - hb) / 2 for k in KS},
            nearnoise={k: hb[topa[:k]].max() >= hb.max() - np.std(ha - hb) / np.sqrt(2) for k in KS},
            rand={k: k / len(sim) for k in KS},
        ))
    return rows


def boot(vals, n=2000):
    vals = np.asarray(vals, float)
    bs = [np.nanmean(vals[rng.integers(0, len(vals), len(vals))]) for _ in range(n)]
    return np.nanmean(vals), np.percentile(bs, 2.5), np.percentile(bs, 97.5)


def report(rows, title):
    f = lambda t: f'{t[0]:.3f} [{t[1]:.3f}, {t[2]:.3f}]'
    print(f'== {title}: {len(rows)} fixtures')
    print('  Spearman screen vs sim ', f(boot([r['rho'] for r in rows])))
    print('  sim split-half Spearman', f(boot([r['half'] for r in rows])), ' full-sim reliability (S-B)', f(boot([r['rel'] for r in rows])))
    print('  ceiling √rel           ', f(boot([np.sqrt(max(r['rel'], 0)) for r in rows])))
    print('  sim spread across routes (sd, pts)', f(boot([r['spread'] for r in rows])), ' median rank of sim best in screen', np.median([r['rank_best'] for r in rows]))
    print('  sim SE per route (pts)', f(boot([r['se'] for r in rows])))
    for k in KS:
        print(f'  k={k:2d} hit {f(boot([r["hit"][k] for r in rows]))}  near-best {f(boot([r["near"][k] for r in rows]))}  lost pts {f(boot([r["lost"][k] for r in rows]))}  | sim half vs half: hit {np.mean([r["hitnoise"][k] for r in rows]):.3f} near {np.mean([r["nearnoise"][k] for r in rows]):.3f} | random hit {rows[0]["rand"][k]:.3f}')


SCREENS = {}


def setup(pattern):
    if env.get('SCREEN'):
        for line in open(env['SCREEN']):
            o = json.loads(line)
            SCREENS[o['key']] = o['ours']
    fixtures = load_sim(pattern)
    feats = json.load(open(env['FEATS']))
    routes = sorted(set.intersection(*[set(f['routes']) for f in fixtures]))
    G = torch.tensor(np.array([feats[str(r)]['g'] for r in routes]))
    X, S, M, Y, own = tensors(fixtures, routes)
    return fixtures, routes, G, X, S, M, Y, own


def coef_json(A, B):
    names = ['cpkg', 'wpkg', 'p15kg', 'p5cda', 'cpcda', 's40', 's40all', 'velo']
    return {n: [round(float(A[t]), 4)] + [round(float(b), 4) for b in B[t]] for t, n in enumerate(names)}


def main():
    cmd = sys.argv[1]
    l2 = float(env.get('L2', 1e-3))
    if cmd == 'real':
        rows = [json.loads(l) for l in open(env['REAL'])]
        rows = [r for r in rows if r['velo'] and r['score']]
        real = np.array([r['score'][0] - r['score'][1] for r in rows], float)
        scr = np.array([r['screen'][0] - r['screen'][1] for r in rows]); vel = np.array([r['velo'][0] - r['velo'][1] for r in rows])
        win = (real > 0).astype(float); draw = real == 0
        from scipy.stats import pearsonr
        print(f'{len(rows)} raced fixtures (with vELO); real margin home−away')
        for name, v in (('screen', scr), ('forecast.ts', vel)):
            b = np.polyfit(v, real, 1)
            print(f'  {name:12s} r={pearsonr(v, real)[0]:.3f} rmse(raw)={np.sqrt(np.mean((v - real) ** 2)):.2f} rmse(lin)={np.sqrt(np.mean((np.polyval(b, v) - real) ** 2)):.2f} sign={np.mean(np.sign(v[~draw]) == np.sign(real[~draw])):.3f}')
        idx = np.arange(len(rows))
        d = []
        for _ in range(2000):
            s = rng.choice(idx, len(idx))
            d.append(pearsonr(scr[s], real[s])[0] - pearsonr(vel[s], real[s])[0])
        print(f'  Δr screen − forecast {np.mean(d):.3f} [{np.percentile(d, 2.5):.3f}, {np.percentile(d, 97.5):.3f}]')
        e1, e2 = (scr - real) ** 2, (vel - real) ** 2
        dd = [np.mean(e1[s] - e2[s]) for s in (rng.choice(idx, len(idx)) for _ in range(2000))]
        print(f'  Δ MSE screen − forecast {np.mean(e1 - e2):.2f} [{np.percentile(dd, 2.5):.2f}, {np.percentile(dd, 97.5):.2f}]')
        return
    fixtures, routes, G, X, S, M, Y, own = setup(env['SIM'])
    print(f'{len(fixtures)} fixtures × {len(routes)} routes, {X.shape[0]} line-ups')
    if cmd == 'fit':
        A, B = fit_sim(X, M, Y, G, l2)
        json.dump(coef_json(A, B), open(env.get('OUT', 'coef.json'), 'w'), indent=1)
        print(json.dumps(coef_json(A, B)))
        report(metrics(per_fixture(fixtures, routes, X, S, M, own, G, A, B)), 'in-sample')
        if env.get('REAL'):
            Ar, Br = fit_real(load_real(env['REAL'], SCALE), l2)
            json.dump(coef_json(Ar, Br), open(env.get('OUT', 'coef.json').replace('.json', '-real.json'), 'w'), indent=1)
            print('real-fit', json.dumps(coef_json(Ar, Br)))
            report(metrics(per_fixture(fixtures, routes, X, S, M, own, G, Ar, Br)), 'real-fit vs sim (training fixtures)')
    elif cmd == 'cv':
        folds = np.arange(len(fixtures)) % 4
        rng.shuffle(folds)
        pf = []
        for k in range(4):
            tr_ = np.isin(own, np.where(folds != k)[0]); te = np.isin(own, np.where(folds == k)[0])
            A, B = fit_sim(X[tr_], M[tr_], Y[tr_], G, l2)
            sub = [fixtures[i] for i in np.where(folds == k)[0]]
            remap = {fi: j for j, fi in enumerate(np.where(folds == k)[0])}
            pf += per_fixture(sub, routes, X[te], S[te], M[te], np.array([remap[o] for o in own[te]]), G, A, B)
        report(metrics(pf), f'4-fold CV sim-fit (L2={l2})')
    elif cmd == 'eval':
        c = json.load(open(env['COEF']))
        names = ['cpkg', 'wpkg', 'p15kg', 'p5cda', 'cpcda', 's40', 's40all', 'velo']
        A = np.array([c[n][0] for n in names]); B = np.array([c[n][1:] for n in names])
        report(metrics(per_fixture(fixtures, routes, X, S, M, own, G, A, B)), env.get('TITLE', 'eval'))


main()
