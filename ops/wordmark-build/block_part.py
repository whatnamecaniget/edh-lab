SMOOTH_Y = SMOOTH_Y if 'SMOOTH_Y' in globals() else None
# One stone block (slab or EDH plate): needs L (json), BLK (name), ZF (front z), BLK_MATS. exec'd by build_wm2.py
# ---------------- slab piece ----------------
random.seed(7)
R0 = np.array(L['ridge'], float); W0 = np.array(L['cw'], float)
if np.sum(R0[:, 0]*np.roll(R0[:, 1], -1) - np.roll(R0[:, 0], -1)*R0[:, 1]) < 0: R0 = R0[::-1].copy(); W0 = W0[::-1].copy()
pts = []; wid = []
for i in range(len(R0)):
    a, b = R0[i], R0[(i + 1) % len(R0)]; wa, wb = W0[i], W0[(i + 1) % len(R0)]
    n = max(1, int(round(np.hypot(*(b - a))/SEGL)))
    for k in range(n):
        p = a + (b - a)*k/n
        if k and min(wa, wb) > 2: nrm = np.array([-(b - a)[1], (b - a)[0]]); nrm /= np.hypot(*nrm); p = p + nrm*random.uniform(-JIT, JIT)*(0.0 if (SMOOTH_Y is not None and p[1] > SMOOTH_Y) else 1.0)
        pts.append(p); wid.append(wa + (wb - wa)*k/n)
R = np.array(pts); CW = np.array(wid)
def vnorm(P):
    e1 = P - np.roll(P, 1, 0); e2 = np.roll(P, -1, 0) - P
    n1 = np.c_[e1[:, 1], -e1[:, 0]]; n2 = np.c_[e2[:, 1], -e2[:, 0]]
    n1 /= np.hypot(*n1.T)[:, None]; n2 /= np.hypot(*n2.T)[:, None]
    n = n1 + n2; ln = np.maximum(np.hypot(*n.T)[:, None], 1e-6); n = n/ln
    miter = 1.0/np.clip(np.sum(n*n1, axis=1), 0.5, 1.0)          # keep corners sharp (up to 2x)
    return n, miter
N, MIT = vnorm(R)
if np.mean(np.sum(N*(R - R.mean(0)), axis=1)) < 0: N = -N
co = []; faces = []; fmat = []
top = [(*m(x, y), ZF) for x, y in R]; i_top = list(range(len(top))); co += top
def ringj(frac, z_per_px, zfix, jit_xy, jit_z):
    i0 = len(co)
    for (x, y), n, w, mt in zip(R, N, CW, MIT):
        s = w*frac*mt*random.uniform(1 - jit_xy, 1 + jit_xy)
        calm = SMOOTH_Y is not None and y > SMOOTH_Y          # the edge that rests on the slab stays clean
        if calm: s = w*frac*mt
        chip = (not calm and frac >= 0.99 and zfix is None and w > 6 and random.random() < CHIP_P)     # a chipped bite out of the chisel edge
        if chip: s *= random.uniform(0.35, 0.6)
        z = ZF + (zfix if zfix is not None else -w*z_per_px*SM)*random.uniform(1 - jit_z, 1 + jit_z)
        co.append((*m(x + n[0]*s, y + n[1]*s), z))
    return list(range(i0, len(co)))
r_mid = ringj(0.45, 0.33, None, 0.30*ROUGH, 0.35*ROUGH)
r_out = ringj(1.0, 1.0, None, 0.15*ROUGH, 0.2*ROUGH)
r_s1 = ringj(1.03, 0, -0.115, 0.06, 0.10)
r_s2 = ringj(1.0, 0, -0.185, 0.06, 0.06)
r_bk = ringj(0.97, 0, -0.240, 0.05, 0.0)
prev = i_top
for r, mi in ((r_mid, 1), (r_out, 1), (r_s1, 2), (r_s2, 2), (r_bk, 2)):
    t = zipper(prev, r, co); faces += t; fmat += [mi]*len(t); prev = r
# front face: dense points with undulation and carved cracks (contours_D.py), constrained Delaunay inside the ridge
SP = L['slab_pts']; SH = L['slab_h']; SCV = L['slab_cav']
i_s0 = len(co); co.extend([(*m(x, y), ZF + h/1000.0) for (x, y), h in zip(SP, SH)])
idx = i_top + list(range(i_s0, len(co)))
nT = len(i_top)
vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt([Vector(co[i][:2]) for i in idx], [(k, (k + 1) % nT) for k in range(nT)], [], 0, 1e-7)
remap = []
for k, o_ in enumerate(ov):
    if o_: remap.append(idx[o_[0]])
    else: co.append((vo[k].x, vo[k].y, ZF)); remap.append(len(co) - 1)
setT = set(i_top); PT = np.array([co[i][:2] for i in i_top]); ntop = 0
for f in fo:
    if len(f) != 3: continue
    t = tuple(remap[a] for a in f)
    if sum(1 for i in t if i in setT) >= 2:
        if not inside(PT, np.mean([co[i][:2] for i in t], axis=0)): continue
    faces.append(t); fmat.append(0); ntop += 1
s_ob = mesh_obj('d2_' + BLK, co, faces, BLK_MATS, fmat, math.radians(28))
me = s_ob.data
# down-facing chisel faces belong to the dark underside (orange rim light), not to the pale lit chisel edge
for p_ in me.polygons:
    if p_.material_index == 1 and p_.normal.y < -0.30: p_.material_index = 2
capn = [p.normal.z for p in me.polygons if p.material_index == 0]
if sum(capn) < 0: me.flip_normals()
for p in me.polygons:
    if p.material_index != 0: p.use_smooth = False
ca = me.color_attributes.new('cav', 'FLOAT_COLOR', 'POINT'); cv = [0.0]*len(co)
for k, c in enumerate(SCV): cv[i_s0 + k] = c
ca.data.foreach_set('color', [c for v in cv for c in (v, v, v, 1.0)])
CH = 12.0
print(BLK, len(s_ob.data.vertices), len(s_ob.data.polygons), 'top tris', ntop)
# ---------------- glow halo hugging the slab silhouette (emission, falls off outward) ----------------
co = []; faces = []; vals = []; hr = []
for hl in L['halo']:
    P = ccw(hl['loop']); i0 = len(co)
    for x, y in P: co.append((*m(x, y), ZF - (0.25 if BLK == 'slab' else 0.262))); vals.append(hl['val'])
    hr.append(list(range(i0, len(co))))
for a, b in zip(hr, hr[1:]): faces += zipper(a, b, co)
tl = tessellate_polygon([[Vector(co[i]) for i in hr[0]]]); faces += [(hr[0][a], hr[0][b], hr[0][c]) for a, b, c in tl]
h_ob = mesh_obj('d2_halo_' + BLK, co, faces, [M_halo], [0]*len(faces), None)
ca = h_ob.data.color_attributes.new('glow', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', [c for v in vals for c in (v, v, v, 1.0)])
h_ob.visible_shadow = False; h_ob.visible_diffuse = False; h_ob.visible_glossy = False
