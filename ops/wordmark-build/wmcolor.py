
# Compare C4-2 and a render inside face (inner10) and bevel (outline minus inner10) masks, per letter.
def region_masks(k, GG):
    lo, hi = bbox_of(GG[k]); x0, y0 = int(lo[0]) - 2, int(lo[1]) - 2; x1, y1 = int(hi[0]) + 3, int(hi[1]) + 3
    H_, W_ = y1 - y0, x1 - x0
    outer = np.zeros((H_, W_), bool)
    for p in GG[k]: outer ^= fill_mask(flatten(p), H_, W_, x0, y0, 1)
    face = np.zeros((H_, W_), bool)
    for p in GG['inner10'][k]: face ^= fill_mask(flatten(p), H_, W_, x0, y0, 1)
    # stay 1.5 px away from the boundaries so edge blur doesn't mix regions
    def erode(m, n=2):
        for _ in range(n): m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
        return m
    return (x0, y0, x1, y1), erode(face), erode(outer & ~face)
def stats(img, box, m):
    x0, y0, x1, y1 = box; px = img[y0:y1, x0:x1][m]
    ys = np.nonzero(m)[0]; top = px[ys < np.percentile(ys, 33)]; bot = px[ys > np.percentile(ys, 67)]
    return px.mean(0), px.std(0).mean(), top.mean(0), bot.mean(0)
def compare(R, GG, letters='PLAYGRUND'):
    acc = {'face': [], 'bevel': []}
    for k in letters:
        box, fm, bm_ = region_masks(k, GG)
        for nm, m in (('face', fm), ('bevel', bm_)):
            acc[nm].append((stats(REF, box, m), stats(R, box, m)))
    out = {}
    for nm, L in acc.items():
        ref = [np.mean([a[i] for a, b in L], 0) for i in range(4)]; ren = [np.mean([b[i] for a, b in L], 0) for i in range(4)]
        out[nm] = {'ref_mean': np.round(ref[0], 3).tolist(), 'ren_mean': np.round(ren[0], 3).tolist(), 'ref_std': round(float(ref[1]), 3), 'ren_std': round(float(ren[1]), 3),
                   'ref_top/bot': (np.round(ref[2], 2).tolist(), np.round(ref[3], 2).tolist()), 'ren_top/bot': (np.round(ren[2], 2).tolist(), np.round(ren[3], 2).tolist())}
    return out
