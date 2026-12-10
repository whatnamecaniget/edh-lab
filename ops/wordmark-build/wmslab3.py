
import pickle
def slab_polygon(res, tol=3.0, min_pts=3):
    arc = np.array([a for a, e in res if e is not None]); P_ = np.array([e for a, e in res if e is not None])
    # drop outliers against a running median (window 7)
    keep = np.ones(len(P_), bool)
    for i in range(len(P_)):
        j0, j1 = max(0, i - 3), min(len(P_), i + 4)
        med = np.median(P_[j0:j1], axis=0)
        if np.hypot(*(P_[i] - med)) > 4.0: keep[i] = False
    arc, P_ = arc[keep], P_[keep]
    idx = dp(P_, tol)
    # facets between DP corners; fit a line to each facet's samples
    lines = []
    for a, b in zip(idx, idx[1:]):
        S = P_[a:b+1]
        if len(S) >= min_pts: c, d = fit_line(S, np.ones(len(S)))
        else: c, d = (P_[a] + P_[b])/2, (P_[b] - P_[a])/max(np.hypot(*(P_[b] - P_[a])), 1e-9)
        lines.append((c, d, P_[a], P_[b]))
    corners = []
    n = len(lines)
    for i in range(n):
        (c1, d1, a1, b1), (c2, d2, a2, b2) = lines[i - 1], lines[i]
        ang = np.degrees(np.arccos(min(1.0, abs(float(np.dot(d1, d2))))))
        v = intersect((c1, d1), (c2, d2)) if ang > 6 else (b1 + a2)/2
        if np.hypot(*(v - a2)) > 12: v = (b1 + a2)/2
        corners.append(v)
    return np.array(corners), P_, idx
def merge_close(C, P_, min_d=10.0):
    # merge corners closer than min_d: keep the one farther from the chord of its neighbours (the real corner)
    C = [np.array(c) for c in C]
    changed = True
    while changed and len(C) > 4:
        changed = False
        for i in range(len(C)):
            j = (i + 1) % len(C)
            if np.hypot(*(C[i] - C[j])) < min_d:
                a, b = C[i - 1], C[(j + 1) % len(C)]
                def dev(p):
                    d = b - a; L_ = max(np.hypot(*d), 1e-9)
                    return abs(d[0]*(p[1] - a[1]) - d[1]*(p[0] - a[0]))/L_
                keep = C[i] if dev(C[i]) >= dev(C[j]) else C[j]
                C[i] = keep; del C[j]; changed = True; break
    return np.array(C)
def drop_flat(C, min_ang=4.0):
    C = [np.array(c) for c in C]; changed = True
    while changed and len(C) > 4:
        changed = False
        for i in range(len(C)):
            a, p, b = C[i - 1], C[i], C[(i + 1) % len(C)]
            u, v = p - a, b - p
            cosang = np.dot(u, v)/max(np.hypot(*u)*np.hypot(*v), 1e-9)
            if np.degrees(np.arccos(np.clip(cosang, -1, 1))) < min_ang:
                del C[i]; changed = True; break
    return np.array(C)
def poly_path(C):
    return [[['M', *C[0]]] + [['L', *c] for c in C[1:]] + [['Z']]]
