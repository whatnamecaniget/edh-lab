
def _seg_points(a, cmd, n):
    if cmd[0] == 'L':
        b = np.array(cmd[1:3], float); T = np.linspace(0, 1, n + 2)[1:-1]
        P_ = a[None] + (b - a)[None]*T[:, None]; D = np.repeat((b - a)[None], n, 0)
    else:
        p1, p2, b = np.array(cmd[1:3], float), np.array(cmd[3:5], float), np.array(cmd[5:7], float)
        T = np.linspace(0, 1, n + 2)[1:-1]
        P_ = np.outer((1-T)**3, a) + np.outer(3*(1-T)**2*T, p1) + np.outer(3*(1-T)*T*T, p2) + np.outer(T**3, b)
        D = np.outer(-3*(1-T)**2, a) + np.outer(3*(1-T)**2 - 6*(1-T)*T, p1) + np.outer(6*(1-T)*T - 3*T*T, p2) + np.outer(3*T*T, b)
    return P_, D, b
def audit_segs(paths, inside_px=14, outside_px=16):
    polys = [np.array(p, float) for path in paths for p in flatten(path, 40)]
    def in_gold(pt):
        g = False
        for P_ in polys:
            if inside(pt, P_.tolist()): g = not g
        return g
    rows = []
    for ci, path in enumerate(paths):
        a = np.array(path[0][1:3], float)
        for si, cmd in enumerate(path[1:-1]):
            b_ = np.array(cmd[-2:], float)
            L_ = np.hypot(*(b_ - a)); n = max(3, int(L_/4))
            P_, D, b = _seg_points(a, cmd, n)
            offs = []
            for p, d in zip(P_, D):
                d = d/max(np.hypot(*d), 1e-9); nn = np.array([-d[1], d[0]])
                if in_gold(p + nn*2.0): nn = -nn
                e = _edge_on_ray(p - nn*inside_px, nn, inside_px + outside_px)
                if e is not None: offs.append(float(np.dot(e - p, nn)))
            offs = np.array(offs)
            if len(offs): rows.append((ci, si, cmd[0], tuple(np.round(a).astype(int)), tuple(np.round(b).astype(int)), len(offs), n, round(float(np.median(offs)), 1), round(float(np.percentile(offs, 10)), 1), round(float(np.percentile(offs, 90)), 1)))
            else: rows.append((ci, si, cmd[0], tuple(np.round(a).astype(int)), tuple(np.round(b).astype(int)), 0, n))
            a = b
    return rows
