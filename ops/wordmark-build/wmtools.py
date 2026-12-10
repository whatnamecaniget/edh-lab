
import bpy, numpy as np, json, os
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
REF = np.load(SPD + '/c42.npy')            # full res 2752x1536, row 0 = top
FONT = {'0': ['111','101','101','101','111'], '1': ['010','110','010','010','111'], '2': ['111','001','111','100','111'],
        '3': ['111','001','111','001','111'], '4': ['101','101','111','001','001'], '5': ['111','100','111','001','111'],
        '6': ['111','100','111','101','111'], '7': ['111','001','010','010','010'], '8': ['111','101','111','101','111'],
        '9': ['111','101','111','001','111']}
def text(img, s, x, y, sc, col):
    for i, ch in enumerate(s):
        g = FONT[ch]
        for r, row in enumerate(g):
            for c, v in enumerate(row):
                if v == '1':
                    y0, x0 = y + r*sc, x + (i*4 + c)*sc
                    img[y0:y0+sc, x0:x0+sc] = col
def save(img, path):
    hh, ww = img.shape[:2]
    o = bpy.data.images.get('tool_out') or bpy.data.images.new('tool_out', ww, hh, alpha=False); o.scale(ww, hh)
    p4 = np.ones((hh, ww, 4), np.float32); p4[..., :3] = np.clip(img, 0, 1); o.pixels.foreach_set(p4[::-1].ravel())
    o.filepath_raw = path; o.file_format = 'PNG'; o.save()
def flatten(path, steps=24):
    polys, cur, start = [], [], None
    for cmd in path:
        op = cmd[0]
        if op == 'M':
            if cur: polys.append(cur)
            cur = [tuple(cmd[1:3])]; start = cur[0]
        elif op == 'L': cur.append(tuple(cmd[1:3]))
        elif op == 'C':
            p0 = np.array(cur[-1]); p1, p2, p3 = np.array(cmd[1:3]), np.array(cmd[3:5]), np.array(cmd[5:7])
            for t in np.linspace(0, 1, steps)[1:]:
                q = (1-t)**3*p0 + 3*(1-t)**2*t*p1 + 3*(1-t)*t*t*p2 + t**3*p3; cur.append(tuple(q))
        elif op == 'Z':
            if cur: polys.append(cur); cur = []
    if cur: polys.append(cur)
    return polys
def fill_mask(polys, H, W, ox, oy, sc):
    # even-odd scanline fill in crop pixel space
    m = np.zeros((H, W), bool)
    edges = []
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
            m[yy, max(0, int(np.ceil(a - 0.5))):min(W, int(np.floor(b - 0.5)) + 1)] = True
    return m
def crop(box, sc):
    x0, y0, x1, y1 = box
    t = REF[y0:y1, x0:x1]
    hh, ww = int((y1 - y0)*sc), int((x1 - x0)*sc)
    yi = (np.arange(hh)/sc).astype(int); xi = (np.arange(ww)/sc).astype(int)
    return t[yi][:, xi].copy()
def gridcrop(box, sc, path, step=10, major=50):
    x0, y0, x1, y1 = box; img = crop(box, sc)*0.85
    hh, ww = img.shape[:2]
    pad = 26
    out = np.zeros((hh + pad, ww + pad*2, 3), np.float32); out[pad:, pad:pad+ww] = img
    for gx in range((x0 // step + 1)*step, x1, step):
        X = pad + int((gx - x0)*sc); maj = gx % major == 0
        out[pad:, X] = out[pad:, X]*0.4 + (np.array([0.2, 0.9, 1.0]) if maj else np.array([0.5, 0.5, 0.5]))*0.6 if maj else out[pad:, X]*0.75 + 0.25*np.array([0.6, 0.6, 0.6])
        if maj: text(out, str(gx), X - 6, 4, 3, (0.3, 1, 1))
    for gy in range((y0 // step + 1)*step, y1, step):
        Y = pad + int((gy - y0)*sc); maj = gy % major == 0
        out[Y, pad:pad+ww] = out[Y, pad:pad+ww]*0.4 + np.array([1.0, 0.6, 0.2])*0.6 if maj else out[Y, pad:pad+ww]*0.75 + 0.25*np.array([0.6, 0.6, 0.6])
        if maj:
            s = str(gy); text(out, s, 1 if len(s) < 4 else 0, Y - 7, 2, (1, 0.7, 0.3)); text(out, s, pad + ww + 1, Y - 7, 2, (1, 0.7, 0.3))
    save(out, path)
def overlay(box, sc, paths, path, show_pts=True):
    x0, y0, x1, y1 = box; img = crop(box, sc); hh, ww = img.shape[:2]
    m = np.zeros((hh, ww), bool)
    for p in paths: m ^= fill_mask(flatten(p), hh, ww, x0, y0, sc)
    edge = m ^ (np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1))
    img[m] = img[m]*0.55 + np.array([0.1, 0.4, 1.0])*0.45
    img[edge & m] = (0.2, 1.0, 1.0)
    if show_pts:
        for p in paths:
            for cmd in p:
                if cmd[0] in 'ML' or cmd[0] == 'C':
                    x, y = cmd[-2], cmd[-1]; X, Y = int((x - x0)*sc), int((y - y0)*sc)
                    img[max(0, Y-2):Y+3, max(0, X-2):X+3] = (1, 0.2, 0.9)
    save(img, path)
