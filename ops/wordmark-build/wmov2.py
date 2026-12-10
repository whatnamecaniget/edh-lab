
def _seg_pts(paths, steps=40):
    out = []
    for p in paths:
        for poly in flatten(p, steps): out.append(np.array(poly + poly[:1], float))
    return out
def ov2(box, sc, paths, path, step=10, major=50, nodes=True, extra_lines=(), samples=()):
    # grid crop with the outline drawn as a thin line and the corner nodes as dots; nothing outside the crop is drawn
    x0, y0, x1, y1 = box; img = crop(box, sc); hh, ww = img.shape[:2]
    pad = 26
    out = np.zeros((hh + pad, ww + pad*2, 3), np.float32); out[pad:, pad:pad+ww] = img
    for gx in range((x0 // step + 1)*step, x1, step):
        X = pad + int((gx - x0)*sc); maj = gx % major == 0
        out[pad:, X] = out[pad:, X]*0.55 + (np.array([0.2, 0.9, 1.0]) if maj else np.array([0.6, 0.6, 0.6]))*0.45
        if maj: text(out, str(gx), X - 6, 4, 3, (0.3, 1, 1))
    for gy in range((y0 // step + 1)*step, y1, step):
        Y = pad + int((gy - y0)*sc); maj = gy % major == 0
        out[Y, pad:pad+ww] = out[Y, pad:pad+ww]*0.55 + (np.array([1.0, 0.6, 0.2]) if maj else np.array([0.6, 0.6, 0.6]))*0.45
        if maj:
            s = str(gy); text(out, s, 0, Y - 7, 2, (1, 0.7, 0.3)); text(out, s, pad + ww + 1, Y - 7, 2, (1, 0.7, 0.3))
    def dot(x, y, col, r=1):
        X, Y = int(round((x - x0)*sc)), int(round((y - y0)*sc))
        if 0 <= X < ww and 0 <= Y < hh: out[pad + max(0, Y-r):pad + Y+r+1, pad + max(0, X-r):pad + X+r+1] = col
    for poly in _seg_pts(paths):
        for a, b in zip(poly, poly[1:]):
            n = max(2, int(np.hypot(*(b - a))*sc*1.5))
            for t in np.linspace(0, 1, n): q = a + (b - a)*t; dot(q[0], q[1], (0.1, 1.0, 0.3), 0)
    for (a, b) in extra_lines:
        a, b = np.array(a, float), np.array(b, float); n = max(2, int(np.hypot(*(b - a))*sc*1.5))
        for t in np.linspace(0, 1, n): q = a + (b - a)*t; dot(q[0], q[1], (1.0, 0.2, 0.2), 0)
    if nodes:
        for p in paths:
            for k, cmd in enumerate(p[1:-1]):
                dot(cmd[-2], cmd[-1], (1, 0.2, 0.9), 2)
                X, Y = int(round((cmd[-2] - x0)*sc)), int(round((cmd[-1] - y0)*sc))
                lbl = str((k + 1) % (len(p) - 2))
                if 4 <= X < ww - 12 and 4 <= Y < hh - 12: text(out, lbl, pad + X + 4, pad + Y + 3, 2, (1, 1, 0.2))
    for pts in samples:
        for q in pts: dot(q[0], q[1], (1, 0.15, 0.15), 1)
    save(out, path)
