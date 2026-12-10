
def edge_samples(pts, in_gold, search=9, every=3.0):
    out = []
    for a, b in zip(pts, pts[1:]):
        a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a))
        if L < 1e-6: continue
        t = (b - a)/L; n = np.array([-t[1], t[0]])
        for s in np.arange(every/2, L, every):
            p = a + t*s
            nn = -n if in_gold(p + n*4) else n          # nn points away from the gold
            ts = np.arange(-search, search + 0.01, 0.5)
            q = p[None, :] + ts[:, None]*nn[None, :]
            d = np.gradient(lum_at(q[:, 0], q[:, 1]))
            k = np.argmin(d)
            if d[k] < -0.012: out.append((p + ts[k]*nn, -d[k]))
    return out
def build(contours):
    polys = [(poly_of(n), h) for n, h in contours]
    def in_gold(pt):
        g = False
        for P_, h in polys:
            if inside(pt, P_): g = not g
        return g
    paths = []
    for (nodes, is_hole) in contours:
        n = len(nodes); segs = []
        for i in range(n):
            a = nodes[i]; b = nodes[(i+1) % n]
            guide = [a[:2]] + list(a[3] if len(a) > 3 else []) + [b[:2]]
            es = edge_samples(guide, in_gold)
            segs.append({'type': a[2], 'pts': [e[0] for e in es], 'w': [e[1] for e in es], 'guide': guide})
        for s in segs:
            if s['type'] == 'L' and len(s['pts']) >= 2: s['line'] = fit_line(s['pts'], s['w'])
            elif s['type'] == 'L':
                g = np.array(s['guide'], float); s['line'] = (g.mean(0), (g[-1] - g[0])/np.hypot(*(g[-1] - g[0])))
        verts = []
        for i in range(n):
            prev, cur = segs[i-1], segs[i]
            if prev['type'] == 'L' and cur['type'] == 'L': v = intersect(prev['line'], cur['line'])
            else:
                guess = np.array(nodes[i][:2], float)
                cand = [np.array(p) for p in (prev['pts'][-2:] + cur['pts'][:2])] or [guess]
                v = min(cand, key=lambda p: np.hypot(*(p - guess)))
                for s in (prev, cur):
                    if s['type'] == 'L': c, dv = s['line']; v = c + dv*np.dot(v - c, dv)
            verts.append(v)
        cmds = [('M', *verts[0])]
        for i in range(n):
            a, b = verts[i], verts[(i+1) % n]; s = segs[i]
            if s['type'] == 'L': cmds.append(('L', *b))
            else: p1, p2 = fit_bezier(s['pts'], a, b); cmds.append(('C', *p1, *p2, *b))
        cmds.append(('Z',)); paths.append([list(c) for c in cmds])
    return paths
