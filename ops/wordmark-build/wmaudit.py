
# Audit: walk each outline, cast a ray along the outward normal from 14 px inside to 16 px outside,
# take the outermost gold->stone step; report signed offset (+ = real edge lies outside the outline).
def audit(paths, every=4.0, inside_px=14, outside_px=16):
    polys = [np.array(p, float) for path in paths for p in flatten(path, 40)]
    def in_gold(pt):
        g = False
        for P_ in polys:
            if inside(pt, P_.tolist()): g = not g
        return g
    res = []
    for P_ in polys:
        Q = np.vstack([P_, P_[:1]])
        seglen = np.hypot(*np.diff(Q, axis=0).T); cum = np.concatenate([[0], np.cumsum(seglen)])
        for s in np.arange(every/2, cum[-1], every):
            k = np.searchsorted(cum, s) - 1; k = min(max(k, 0), len(seglen) - 1)
            t = (s - cum[k])/max(seglen[k], 1e-9); p = Q[k] + (Q[k+1] - Q[k])*t
            tg = (Q[k+1] - Q[k])/max(seglen[k], 1e-9); n = np.array([-tg[1], tg[0]])
            if in_gold(p + n*2.0): n = -n                       # n points out of the gold
            e = _edge_on_ray(p - n*inside_px, n, inside_px + outside_px)
            off = None if e is None else float(np.dot(e - p, n))
            res.append((p, n, off))
    return res
def audit_img(box, sc, paths, path, res):
    hi = [r[0] + r[1]*r[2] for r in res if r[2] is not None]
    ov2(box, sc, paths, path, samples=[np.array(hi).reshape(-1, 2)], nodes=False)
