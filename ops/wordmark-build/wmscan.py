
# Scanline edge measurement: from a point inside the gold, walk along +x/-x (rows) or +y/-y (columns)
# and return the outermost strong bright->dark step whose inner side is saturated gold.
def _edge_on_ray(p, d, length=40, min_drop=0.012):
    ts = np.arange(0, length + 0.01, 0.5)
    q = p[None, :] + ts[:, None]*d[None, :]
    g = np.gradient(lum_at(q[:, 0], q[:, 1]))
    if g.min() > -min_drop: return None
    cand = [i for i in range(1, len(g)-1) if g[i] <= g[i-1] and g[i] <= g[i+1] and g[i] < 0.4*g.min()]
    inner = q - 2.5*d[None, :]
    cand = [i for i in cand if sat_at(inner[i, 0], inner[i, 1]) > 0.38 and lum_at(np.array([inner[i, 0]]), np.array([inner[i, 1]]))[0] > 0.25]
    return q[cand[-1]] if cand else None   # outermost qualifying step (bevel -> stone)
def scan_rows(x_in, ys, sign, length=40):
    out = []
    for y in ys:
        e = _edge_on_ray(np.array([x_in, y], float), np.array([sign, 0.0]), length)
        if e is not None: out.append(e)
    return np.array(out).reshape(-1, 2)
def scan_cols(xs, y_in, sign, length=40):
    out = []
    for x in xs:
        e = _edge_on_ray(np.array([x, y_in], float), np.array([0.0, sign]), length)
        if e is not None: out.append(e)
    return np.array(out).reshape(-1, 2)
