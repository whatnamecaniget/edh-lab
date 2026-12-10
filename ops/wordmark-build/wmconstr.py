
# Shared-line constraints (owner review 2026-12-10): segments listed in one group are fitted as ONE line
# (e.g. all foot-bottom edges of a letter = its baseline, all top edges = its cap line); corners on those
# lines come from intersections, and curve ends that touch a group line are projected onto it.
# Usage: build(contours, groups=[[(contour, seg), ...], ...]); seg i runs from node i to node i+1.
_GROUPS = []
def edge_samples_steep(pts, in_gold, search=14, every=3.0):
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
            inner = q - 2.5*nn[None, :]
            ok = [i for i in range(1, len(d)-1) if d[i] <= d[i-1] and d[i] <= d[i+1] and d[i] < -0.012
                  and sat_at(inner[i, 0], inner[i, 1]) > 0.38 and lum_at(np.array([inner[i, 0]]), np.array([inner[i, 1]]))[0] > 0.25]
            if not ok: continue
            k = min(ok, key=lambda i: d[i])
            out.append((p + ts[k]*nn, -d[k]))
    return out
LAST_SAMPLES = {}
SEG_SAMPLES = {}
def _core_constr(contours):
    polys = [(poly_of(n), h) for n, h in contours]
    def in_gold(pt):
        g = False
        for P_, h in polys:
            if inside(pt, P_): g = not g
        return g
    allsegs = []
    for ci, (nodes, is_hole) in enumerate(contours):
        n = len(nodes); segs = []
        for i in range(n):
            a = nodes[i]; b = nodes[(i+1) % n]
            guide = [a[:2]] + list(a[3] if len(a) > 3 else []) + [b[:2]]
            glen = sum(np.hypot(*(np.array(q) - np.array(p))) for p, q in zip(guide, guide[1:]))
            es = edge_samples(guide, in_gold) if glen >= 8 else []
            segs.append({'type': a[2][0], 'pts': [e[0] for e in es], 'w': [e[1] for e in es], 'guide': guide, 'grp': None})
        for s in segs:
            if s['type'] == 'L' and len(s['pts']) >= 3: s['line'] = fit_line(s['pts'], s['w'])
            elif s['type'] == 'L':
                g = np.array(s['guide'], float); s['line'] = (g.mean(0), (g[-1] - g[0])/max(1e-9, np.hypot(*(g[-1] - g[0]))))
        allsegs.append(segs)
        for i, s in enumerate(segs): SEG_SAMPLES[(ci, i)] = np.array(s['pts']).reshape(-1, 2)
    for gi, grp in enumerate(_GROUPS):
        P_, W_ = [], []
        for ci, si in grp:
            # group lines (feet, caps) take the steepest gold->dark step: the bevel's own edge, not the
            # bottom of the dark side band that C4-2 shows under the feet
            es = edge_samples_steep(allsegs[ci][si]['guide'], in_gold)
            allsegs[ci][si]['pts'] = [e[0] for e in es]; allsegs[ci][si]['w'] = [e[1] for e in es]
            P_ += allsegs[ci][si]['pts']; W_ += allsegs[ci][si]['w']
        if len(P_) < 3: continue
        ln = fit_line(P_, W_)
        LAST_SAMPLES[gi] = (np.array(P_), ln)
        for ci, si in grp: allsegs[ci][si]['line'] = ln; allsegs[ci][si]['grp'] = gi
        # curve neighbours of a group line lose samples that lie beyond it (side band under a foot)
        c0, dv = ln; nrm = np.array([-dv[1], dv[0]])
        if in_gold(c0 + nrm*4): nrm = -nrm
        for ci, si in grp:
            m_ = len(allsegs[ci])
            for nb in (allsegs[ci][si - 1], allsegs[ci][(si + 1) % m_]):
                if nb['type'] == 'C' and nb['pts']:
                    keep = [k for k, p in enumerate(nb['pts']) if np.dot(np.array(p) - c0, nrm) <= 0.5]
                    nb['pts'] = [nb['pts'][k] for k in keep]; nb['w'] = [nb['w'][k] for k in keep]
    paths = []
    for ci, (nodes, is_hole) in enumerate(contours):
        segs = allsegs[ci]; n = len(nodes); verts = []
        for i in range(n):
            prev, cur = segs[i-1], segs[i]; guess = np.array(nodes[i][:2], float)
            lim = 25 if (prev['grp'] is not None or cur['grp'] is not None) else 12
            v = None
            if prev['type'] == 'L' and cur['type'] == 'L':
                v = intersect(prev['line'], cur['line'])
                if np.hypot(*(v - guess)) > lim: v = None
            if v is None:
                cand = [np.array(p) for p in (prev['pts'][-2:] + cur['pts'][:2])]
                v = min(cand, key=lambda p: np.hypot(*(p - guess))) if cand else guess
                if np.hypot(*(v - guess)) > 12: v = guess
                for s in (prev, cur):
                    if s['grp'] is not None: c, dv = s['line']; v = c + dv*np.dot(v - c, dv)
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
_core_prev = _core_constr
_build_f = build
def build(contours, groups=()):
    global _GROUPS
    _GROUPS = [list(g) for g in groups]; LAST_SAMPLES.clear(); SEG_SAMPLES.clear()
    try: return _build_f(contours)
    finally: _GROUPS = []
