
# Slab outline as a faceted polygon: the stone (low saturation, mid luminance) against the background
# (saturated orange glow or near-black). Edge = first place along an outward ray where the stone score
# drops below 0.5 with background (not gold) beyond it.
_SB = None
def _stone_score():
    global _SB
    if _SB is None:
        st = ((_mx - _mn)/(_mx + 1e-6) < 0.25) & (LUM > 0.1)
        _SB = _blur(st.astype(np.float64), 1.0)
    return _SB
def _bil(A, x, y):
    x0 = np.clip(np.floor(x).astype(int), 0, A.shape[1]-2); y0 = np.clip(np.floor(y).astype(int), 0, A.shape[0]-2)
    fx, fy = x - x0, y - y0
    return A[y0, x0]*(1-fx)*(1-fy) + A[y0, x0+1]*fx*(1-fy) + A[y0+1, x0]*(1-fx)*fy + A[y0+1, x0+1]*fx*fy
def stone_edge(p, d, length=40):
    S = _stone_score(); ts = np.arange(0, length, 0.5)
    q = p[None, :] + ts[:, None]*d[None, :]
    s = _bil(S, q[:, 0], q[:, 1])
    if s[0] < 0.5: return None
    k = np.argmax(s < 0.5)
    if s[k] >= 0.5: return None
    t = ts[k-1] + 0.5*(s[k-1] - 0.5)/max(s[k-1] - s[k], 1e-6)
    e = p + d*t
    beyond = e[None, :] + np.arange(1.5, 6, 1.0)[:, None]*d[None, :]
    if lum_at(beyond[:, 0], beyond[:, 1]).mean() > 0.3: return None      # ran into a gold letter, not background
    return e
def slab_samples(paths, inside=15, length=40, every=3.0):
    out = []
    for poly in flatten(paths[0], 20):
        P_ = np.array(poly + poly[:1], float)
        for a, b in zip(P_, P_[1:]):
            L_ = np.hypot(*(b - a))
            if L_ < 1e-6: continue
            t = (b - a)/L_; n = np.array([t[1], -t[0]])          # candidate outward normal
            for s in np.arange(0, L_, every):
                p = a + t*s
                out.append((p, n))
    # orient normals outward using the polygon's signed area
    P0 = np.array(flatten(paths[0], 20)[0], float)
    area = 0.5*np.sum(P0[:, 0]*np.roll(P0[:, 1], -1) - np.roll(P0[:, 0], -1)*P0[:, 1])
    sg = 1.0 if area > 0 else -1.0
    res = []
    for p, n in out:
        n = n*sg
        e = stone_edge(p - n*inside, n, length)
        res.append(e)
    return res
def dp(P_, tol):
    P_ = np.asarray(P_, float)
    if len(P_) < 3: return [0, len(P_) - 1]
    a, b = P_[0], P_[-1]; d = b - a; L_ = np.hypot(*d)
    if L_ < 1e-9: dist = np.hypot(*(P_ - a).T)
    else: dist = np.abs(d[0]*(P_[:, 1] - a[1]) - d[1]*(P_[:, 0] - a[0]))/L_
    k = int(np.argmax(dist))
    if dist[k] <= tol: return [0, len(P_) - 1]
    l = dp(P_[:k+1], tol); r = dp(P_[k:], tol)
    return l[:-1] + [i + k for i in r]
