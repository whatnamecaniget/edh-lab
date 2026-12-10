
LUM = REF @ np.array([0.3, 0.55, 0.15], np.float32)
def _blur(a, s):
    r = int(3*s) + 1; k = np.exp(-0.5*(np.arange(-r, r+1)/s)**2); k /= k.sum()
    a = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), 1, a)
    return np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), 0, a)
LB = None
def lum_at(x, y):
    global LB
    if LB is None: LB = _blur(LUM.astype(np.float64), 1.2)
    x0 = np.clip(np.floor(x).astype(int), 0, LB.shape[1]-2); y0 = np.clip(np.floor(y).astype(int), 0, LB.shape[0]-2)
    fx, fy = x - x0, y - y0
    return (LB[y0, x0]*(1-fx)*(1-fy) + LB[y0, x0+1]*fx*(1-fy) + LB[y0+1, x0]*(1-fx)*fy + LB[y0+1, x0+1]*fx*fy)
def poly_of(nodes):
    pts = []
    for i, nd in enumerate(nodes):
        pts.append(nd[:2])
        for v in (nd[3] if len(nd) > 3 else []): pts.append(v)
    return pts
def inside(pt, poly):
    x, y = pt; c = False; n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i+1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1)*(y - y1)/(y2 - y1 + 1e-12) + x1: c = not c
    return c
def edge_samples(pts, letter_poly, is_hole, search=9, every=3.0):
    # walk the guide polyline, find the bright->dark edge along the normal (away from gold)
    out = []
    for a, b in zip(pts, pts[1:]):
        a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a))
        if L < 1e-6: continue
        t = (b - a)/L; n = np.array([-t[1], t[0]])
        for s in np.arange(every/2, L, every):
            p = a + t*s
            # orient n so it points away from the gold
            probe = p + n*3
            gold_side_is_minus = inside(probe, letter_poly) != is_hole
            nn = -n if gold_side_is_minus is False else n
            # nn points from gold to outside when gold is at p - nn
            nn = n if not gold_side_is_minus else -n
            ts = np.arange(-search, search + 0.01, 0.5)
            q = p[None, :] + ts[:, None]*nn[None, :]
            prof = lum_at(q[:, 0], q[:, 1])
            d = np.gradient(prof)
            k = np.argmin(d)          # steepest drop going outward
            if d[k] < -0.012: out.append((p + ts[k]*nn, -d[k]))
    return out
def fit_line(P, W):
    P = np.array(P); W = np.array(W)
    for _ in range(3):
        c = (P*W[:, None]).sum(0)/W.sum(); U = P - c
        cov = (U*W[:, None]).T @ U; ev, evec = np.linalg.eigh(cov); dvec = evec[:, 1]; nvec = evec[:, 0]
        r = np.abs(U @ nvec); keep = r < max(1.5, np.median(r)*2.5)
        if keep.all(): break
        P, W = P[keep], W[keep]
    return c, dvec
def intersect(l1, l2):
    (c1, d1), (c2, d2) = l1, l2
    A = np.array([d1, -d2]).T
    if abs(np.linalg.det(A)) < 1e-6: return (c1 + c2)/2
    s = np.linalg.solve(A, c2 - c1); return c1 + d1*s[0]
def fit_bezier(P, p0, p3):
    P = np.array(P)
    if len(P) < 4: return p0 + (p3 - p0)/3, p0 + 2*(p3 - p0)/3
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.vstack([p0, P, p3]), axis=0).T))])
    t = d[1:-1]/d[-1]
    for _ in range(2):
        b0, b1, b2, b3 = (1-t)**3, 3*(1-t)**2*t, 3*(1-t)*t*t, t**3
        A = np.stack([b1, b2], 1); R = P - np.outer(b0, p0) - np.outer(b3, p3)
        sol, *_ = np.linalg.lstsq(A, R, rcond=None); p1, p2 = sol
        # reparametrise by nearest point
        T = np.linspace(0, 1, 400)
        C = np.outer((1-T)**3, p0) + np.outer(3*(1-T)**2*T, p1) + np.outer(3*(1-T)*T*T, p2) + np.outer(T**3, p3)
        t = T[np.argmin(((P[:, None, :] - C[None])**2).sum(-1), 1)]
    return p1, p2
def build(contours):
    # contours: list of (nodes, is_hole); node = (x, y, 'L'|'C', [via points]) segment goes to next node
    allpolys = [poly_of(n) for n, h in contours]
    outer_poly = allpolys[0]
    paths = []
    for (nodes, is_hole), gp in zip(contours, allpolys):
        n = len(nodes); segs = []
        for i in range(n):
            a = nodes[i]; b = nodes[(i+1) % n]
            guide = [a[:2]] + list(a[3] if len(a) > 3 else []) + [b[:2]]
            es = edge_samples(guide, outer_poly if not is_hole else gp, is_hole)
            segs.append({'type': a[2], 'pts': [e[0] for e in es], 'w': [e[1] for e in es], 'guide': guide})
        for s in segs:
            if s['type'] == 'L' and len(s['pts']) >= 2: s['line'] = fit_line(s['pts'], s['w'])
            elif s['type'] == 'L':
                g = np.array(s['guide'], float); s['line'] = (g.mean(0), (g[-1] - g[0])/np.hypot(*(g[-1] - g[0])))
        verts = []
        for i in range(n):
            prev, cur = segs[i-1], segs[i]
            if prev['type'] == 'L' and cur['type'] == 'L':
                v = intersect(prev['line'], cur['line'])
            else:
                guess = np.array(nodes[i][:2], float)
                cand = [np.array(p) for p in (prev['pts'][-2:] + cur['pts'][:2])] or [guess]
                v = min(cand, key=lambda p: np.hypot(*(p - guess)))
                for s in (prev, cur):
                    if s['type'] == 'L':
                        c, dv = s['line']; v = c + dv*np.dot(v - c, dv)
            verts.append(v)
        cmds = [('M', *verts[0])]
        for i in range(n):
            a, b = verts[i], verts[(i+1) % n]; s = segs[i]
            if s['type'] == 'L': cmds.append(('L', *b))
            else:
                p1, p2 = fit_bezier(s['pts'], a, b); cmds.append(('C', *p1, *p2, *b))
        cmds.append(('Z',))
        paths.append([list(c) for c in cmds])
    return paths
