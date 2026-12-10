
# Inner outline of a letter at a fixed distance w (C4-2 px) from its outer outline, via a distance field and
# marching squares: no miter spikes; tips thinner than 2w become pure bevel.
def _polys_px(paths, steps=24):
    return [np.array(p, float) for path in paths for p in flatten(path, steps)]
def _inside_mask(polys, X, Y):
    m = np.zeros(X.shape, bool)
    for P_ in polys:
        x1, y1 = P_[:, 0], P_[:, 1]; x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
        for a, b, c, d in zip(x1, y1, x2, y2):
            if b == d: continue
            cond = (b > Y) != (d > Y)
            xs = a + (Y - b)*(c - a)/(d - b)
            m ^= cond & (X < xs)
    return m
def offset_contours(paths, w, res=4.0, pad=4, adaptive=0.0):
    polys = _polys_px(paths)
    allp = np.vstack(polys); lo = allp.min(0) - pad; hi = allp.max(0) + pad
    xs = np.arange(lo[0], hi[0], 1.0/res); ys = np.arange(lo[1], hi[1], 1.0/res)
    X, Y = np.meshgrid(xs, ys)
    D = np.full(X.shape, 1e9)
    band = w + 2.0
    for P_ in polys:
        for a, b in zip(P_, np.roll(P_, -1, 0)):
            x0, x1 = min(a[0], b[0]) - band, max(a[0], b[0]) + band; y0, y1 = min(a[1], b[1]) - band, max(a[1], b[1]) + band
            i0, i1 = np.searchsorted(ys, y0), np.searchsorted(ys, y1); j0, j1 = np.searchsorted(xs, x0), np.searchsorted(xs, x1)
            if i1 <= i0 or j1 <= j0: continue
            px, py = X[i0:i1, j0:j1], Y[i0:i1, j0:j1]
            d = b - a; L2 = max(d @ d, 1e-12)
            t = np.clip(((px - a[0])*d[0] + (py - a[1])*d[1])/L2, 0, 1)
            dist = np.hypot(px - (a[0] + t*d[0]), py - (a[1] + t*d[1]))
            D[i0:i1, j0:j1] = np.minimum(D[i0:i1, j0:j1], dist)
    ins = _inside_mask(polys, X, Y)
    if adaptive:
        # thin parts (serifs, tips) get a thinner bevel so the face runs into them: w_eff = min(w, k * local half-width)
        Dm = np.where(ins, D, 0.0); r = int(w*res*1.6)
        M = Dm.copy()
        for ax in (0, 1):
            for sgn in (1, -1):
                s = 1; A = M.copy()
                while s <= r: A = np.maximum(A, np.roll(A, sgn*s, ax)); s *= 2
                M = A
        weff = np.minimum(w, adaptive*M)
        F = np.where(ins, np.minimum(D, band) - weff, -np.minimum(D, band) - w)
        return _march(F, xs, ys)
    F = np.where(ins, np.minimum(D, band), -np.minimum(D, band)) - w     # > 0 inside the inner outline
    return _march(F, xs, ys)
def _march(F, xs, ys):
    # marching squares for the 0 level; returns closed loops (arrays of x, y), outer loops CCW-agnostic
    H_, W_ = F.shape; segs = []
    def interp(p1, p2, f1, f2):
        t = f1/(f1 - f2); return (p1[0] + (p2[0] - p1[0])*t, p1[1] + (p2[1] - p1[1])*t)
    B = F > 0
    idx = np.argwhere((B[:-1, :-1] != B[1:, :-1]) | (B[:-1, :-1] != B[:-1, 1:]) | (B[:-1, :-1] != B[1:, 1:]))
    for i, j in idx:
        f = (F[i, j], F[i, j+1], F[i+1, j+1], F[i+1, j])
        p = ((xs[j], ys[i]), (xs[j+1], ys[i]), (xs[j+1], ys[i+1]), (xs[j], ys[i+1]))
        e = {}
        for k in range(4):
            a, b = k, (k + 1) % 4
            if (f[a] > 0) != (f[b] > 0):
                key = (('h' if k in (0, 2) else 'v'), i + (1 if k == 2 else 0), j + (1 if k == 1 else 0))
                e[k] = (key, interp(p[a], p[b], f[a], f[b]))
        ks = sorted(e)
        if len(ks) == 2: segs.append((e[ks[0]], e[ks[1]]))
        elif len(ks) == 4:
            c = sum(f)/4
            if (c > 0) == (f[0] > 0): segs += [(e[0], e[1]), (e[2], e[3])]
            else: segs += [(e[0], e[3]), (e[1], e[2])]
    adj = {}
    pos = {}
    for (k1, q1), (k2, q2) in segs:
        adj.setdefault(k1, []).append(k2); adj.setdefault(k2, []).append(k1); pos[k1] = q1; pos[k2] = q2
    seen = set(); loops = []
    for s0 in adj:
        if s0 in seen: continue
        loop = [s0]; seen.add(s0); prev = None; cur = s0
        while True:
            nxt = [n for n in adj[cur] if n != prev and n not in seen]
            if not nxt: break
            prev, cur = cur, nxt[0]; seen.add(cur); loop.append(cur)
        if len(loop) > 8: loops.append(np.array([pos[k] for k in loop]))
    return loops
def loops_to_paths(loops, tol=0.12):
    out = []
    for L_ in loops:
        keep = dp(np.vstack([L_, L_[:1]]), tol)[:-1]
        P_ = L_[keep]
        out.append([['M', *P_[0]]] + [['L', *q] for q in P_[1:]] + [['Z']])
    return out
