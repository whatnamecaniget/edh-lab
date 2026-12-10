
def fill_mask(polys, H, W, ox, oy, sc):
    m = np.zeros((H, W), bool); edges = []
    for P in polys:
        Q = [((x - ox)*sc, (y - oy)*sc) for x, y in P]
        for (x0, y0), (x1, y1) in zip(Q, Q[1:] + Q[:1]):
            if y0 != y1: edges.append((x0, y0, x1, y1))
    E = np.array(edges) if edges else np.zeros((0, 4))
    for yy in range(H):
        yc = yy + 0.5
        sel = ((E[:, 1] <= yc) & (E[:, 3] > yc)) | ((E[:, 3] <= yc) & (E[:, 1] > yc))
        if not sel.any(): continue
        e = E[sel]; xs = np.sort(e[:, 0] + (yc - e[:, 1]) * (e[:, 2] - e[:, 0]) / (e[:, 3] - e[:, 1]))
        for a, b in zip(xs[0::2], xs[1::2]):
            lo = max(0, int(np.ceil(a - 0.5))); hi = min(W, int(np.floor(b - 0.5)) + 1)
            if hi > lo: m[yy, lo:hi] = True
    return m
