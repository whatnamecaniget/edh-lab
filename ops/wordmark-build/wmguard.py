
def _bez_has_cusp(a, p1, p2, b):
    T = np.linspace(0, 1, 40)
    C = np.outer((1-T)**3, a) + np.outer(3*(1-T)**2*T, p1) + np.outer(3*(1-T)*T*T, p2) + np.outer(T**3, b)
    v = np.diff(C, axis=0); L = np.hypot(*v.T) + 1e-12
    cosang = (v[:-1]*v[1:]).sum(1)/(L[:-1]*L[1:])
    return (cosang < -0.2).any()
def _build_core(contours):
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
            glen = sum(np.hypot(*(np.array(q) - np.array(p))) for p, q in zip(guide, guide[1:]))
            es = edge_samples(guide, in_gold) if glen >= 8 else []
            segs.append({'type': a[2][0], 'pts': [e[0] for e in es], 'w': [e[1] for e in es], 'guide': guide})
        for s in segs:
            if s['type'] == 'L' and len(s['pts']) >= 3: s['line'] = fit_line(s['pts'], s['w'])
            elif s['type'] == 'L':
                g = np.array(s['guide'], float); s['line'] = (g.mean(0), (g[-1] - g[0])/max(1e-9, np.hypot(*(g[-1] - g[0]))))
        verts = []
        for i in range(n):
            prev, cur = segs[i-1], segs[i]; guess = np.array(nodes[i][:2], float)
            v = None
            if prev['type'] == 'L' and cur['type'] == 'L':
                v = intersect(prev['line'], cur['line'])
                if np.hypot(*(v - guess)) > 12: v = None
            if v is None:
                cand = [np.array(p) for p in (prev['pts'][-2:] + cur['pts'][:2])]
                v = min(cand, key=lambda p: np.hypot(*(p - guess))) if cand else guess
                if np.hypot(*(v - guess)) > 12: v = guess
            verts.append(v)
        cmds = [('M', *verts[0])]
        for i in range(n):
            a, b = verts[i], verts[(i+1) % n]; s = segs[i]
            if s['type'] == 'L': cmds.append(('L', *b)); continue
            ok = len(s['pts']) >= 5
            if ok:
                p1, p2 = fit_bezier(s['pts'], a, b)
                ok = not _bez_has_cusp(a, p1, p2, b)
            if not ok:
                g = [np.array(q, float) for q in s['guide'][1:-1]]
                p1, p2 = fit_bezier(g, a, b) if g else (a + (b - a)/3, a + 2*(b - a)/3)
                if _bez_has_cusp(a, p1, p2, b): p1, p2 = a + (b - a)/3, a + 2*(b - a)/3
            cmds.append(('C', *p1, *p2, *b))
        cmds.append(('Z',)); paths.append([list(c) for c in cmds])
    return paths
def build(contours):
    paths = _build_core(contours)
    for pi, (nodes, h) in enumerate(contours):
        cmds = paths[pi]; n = len(nodes)
        for i, nd in enumerate(nodes):
            if nd[2].endswith('f'):
                a = nodes[i]; b = nodes[(i+1) % n]
                cmds[i][-2:] = [a[0], a[1]]
                if i == 0: cmds[n][-2:] = [a[0], a[1]]
                j = (i+1) % n
                cmds[j if j else n][-2:] = [b[0], b[1]]
                if j == 0: cmds[0][-2:] = [b[0], b[1]]
    return paths
