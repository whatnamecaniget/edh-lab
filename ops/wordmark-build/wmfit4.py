
_mx = REF.max(-1); _mn = REF.min(-1); SAT = (_mx - _mn)/(_mx + 1e-6)
def sat_at(x, y):
    xi = np.clip(np.round(x).astype(int), 0, SAT.shape[1]-1); yi = np.clip(np.round(y).astype(int), 0, SAT.shape[0]-1)
    return SAT[yi, xi]
def edge_samples(pts, in_gold, search=10, every=3.0):
    out = []
    for a, b in zip(pts, pts[1:]):
        a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a))
        if L < 1e-6: continue
        t = (b - a)/L; n = np.array([-t[1], t[0]])
        for s in np.arange(every/2, L, every):
            p = a + t*s
            nn = -n if in_gold(p + n*4) else n
            ts = np.arange(-search, search + 0.01, 0.5)
            q = p[None, :] + ts[:, None]*nn[None, :]
            d = np.gradient(lum_at(q[:, 0], q[:, 1]))
            dmin = d.min()
            if dmin > -0.012: continue
            cand = [i for i in range(1, len(d)-1) if d[i] <= d[i-1] and d[i] <= d[i+1] and d[i] < 0.4*dmin]
            inner = q[:, :] - 2.5*nn[None, :]
            cand = [i for i in cand if sat_at(inner[i, 0], inner[i, 1]) > 0.38 and lum_at(np.array([inner[i, 0]]), np.array([inner[i, 1]]))[0] > 0.25]
            if not cand: continue
            k = max(cand)
            out.append((p + ts[k]*nn, -d[k]))
    return out
