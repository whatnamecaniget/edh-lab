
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
            # local minima that are strong enough; take the outermost (bevel -> stone)
            cand = [i for i in range(1, len(d)-1) if d[i] <= d[i-1] and d[i] <= d[i+1] and d[i] < 0.45*dmin]
            k = max(cand) if cand else int(np.argmin(d))
            out.append((p + ts[k]*nn, -d[k]))
    return out
