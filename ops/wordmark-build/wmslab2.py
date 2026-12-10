
USE_LIP = False
def stone_edge_in(p_out, d_in, length=140):
    # walk inward from outside; return the first point where stone starts (score crosses 0.5 and stays for 3 px)
    S = _stone_score(); ts = np.arange(0, length, 0.5)
    q = p_out[None, :] + ts[:, None]*d_in[None, :]
    s = _bil(S, q[:, 0], q[:, 1]); l = lum_at(q[:, 0], q[:, 1]); sa = sat_at(q[:, 0], q[:, 1])
    if s[0] > 0.5: return None                      # started inside stone
    for k in range(1, len(ts) - 6):
        if l[k] > 0.38 and sa[k] > 0.4: return None   # hit gold first (letter overhang)
        if s[k] >= 0.5 and (s[k:k+6] >= 0.5).all():
            t = ts[k-1] + 0.5*(0.5 - s[k-1])/max(s[k] - s[k-1], 1e-6)
            return p_out + d_in*t
    return None
def slab_samples_in(paths, outside=40, length=150, every=3.0):
    P0 = np.array(flatten(paths[0], 20)[0], float)
    area = 0.5*np.sum(P0[:, 0]*np.roll(P0[:, 1], -1) - np.roll(P0[:, 0], -1)*P0[:, 1]); sg = 1.0 if area > 0 else -1.0
    Q = np.vstack([P0, P0[:1]]); res = []; arc = 0.0
    for a, b in zip(Q, Q[1:]):
        L_ = np.hypot(*(b - a))
        if L_ < 1e-6: continue
        t = (b - a)/L_; n = np.array([t[1], -t[0]])*sg
        for s in np.arange(0, L_, every):
            p = a + t*s
            e = None
            for off in (outside, outside*2, outside*3):          # old outline can sit deep inside the stone
                st = _bil(_stone_score(), np.array([p[0] + n[0]*off]), np.array([p[1] + n[1]*off]))[0]
                if st > 0.5: continue
                e = (stone_edge_in2 if USE_LIP else stone_edge_in)(p + n*off, -n, length + off); break
            res.append((arc + s, e))
        arc += L_
    return res
