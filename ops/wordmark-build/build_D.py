
# Restart build (2026-12-10): ONE letter (D) + its piece of slab, from the approved cross-section
# (views/cross-section-D.png). Data: D_layers.json (contours.py: distance-field rings of the owner's SVG outline).
import bpy, bmesh, json, math, random
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
L = json.load(open(SPD + '/D_layers.json'))
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
sc = bpy.data.scenes.get('wm2') or bpy.data.scenes.new('wm2')
bpy.context.window.scene = sc
for o in list(sc.objects):
    if o.name.startswith(('d2_',)): bpy.data.objects.remove(o, do_unlink=True)
root = bpy.data.objects.get('root2') or bpy.data.objects.new('root2', None)
if root.name not in sc.collection.objects: sc.collection.objects.link(root)
root.rotation_euler = (math.radians(90), 0, 0)
def ccw(P):
    P = np.array(P, float); x, y = P[:, 0], P[:, 1]
    return P if np.sum(x*np.roll(y, -1) - np.roll(x, -1)*y) > 0 else P[::-1].copy()
def ring(P, z): return [(*m(x, y), z) for x, y in P]
def zipper(A, B, co):
    nA, nB = len(A), len(B)
    a0 = np.array(co[A[0]]); k = int(np.argmin([np.sum((np.array(co[b]) - a0)**2) for b in B])); B = B[k:] + B[:k]
    i = j = 0; tris = []
    d = lambda p, q: sum((co[p][t] - co[q][t])**2 for t in range(3))
    while i < nA or j < nB:
        a, b, an, bn = A[i % nA], B[j % nB], A[(i + 1) % nA], B[(j + 1) % nB]
        if i < nA and (j >= nB or d(an, b) <= d(a, bn)): tris.append((a, an, b)); i += 1
        else: tris.append((a, bn, b)); j += 1
    return tris
def mesh_obj(name, co, faces, mats, fmat, smooth_angle=None):
    me = bpy.data.meshes.new(name); me.from_pydata(co, [], faces); me.update()
    for mm in mats: me.materials.append(mm)
    me.polygons.foreach_set('material_index', fmat)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    uv = me.uv_layers.new(name='uv')
    for l in me.loops: v = me.vertices[l.vertex_index].co; uv.data[l.index].uv = (v.x, v.y)
    if smooth_angle is not None:
        me.polygons.foreach_set('use_smooth', [True]*len(me.polygons)); me.set_sharp_from_angle(angle=smooth_angle)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); ob.parent = root
    return ob
exec(open(SPD + '/mats_D.py').read())
# ---------------- letter ----------------
co = []; faces = []; fmat = []
def add_ring(P, z):
    i0 = len(co); co.extend(ring(P, z)); return list(range(i0, len(co)))
nloops = len(L['outline'])
levels = L['levels']
for li in range(nloops):
    out = ccw(L['outline'][li])
    r0 = add_ring(out, -0.004); r1 = add_ring(out, 0.070)
    t = zipper(r0, r1, co); faces += t; fmat += [3]*len(t)             # wall
    prev = r1; prev_d = 0.0
    for lv in levels:
        # match loop: same index after sorting by area (outer first)
        P = ccw(lv['loops'][li]); r = add_ring(P, lv['z']/1000.0)
        t = zipper(prev, r, co); faces += t
        mi = 1 if lv['d'] <= 29.7 else 2                                   # bevel / lip
        fmat += [mi]*len(t); prev = r
    if li == 0: top_outer = prev
    else: top_hole = prev
# face cap
from mathutils.geometry import delaunay_2d_cdt
FP = L['face_pts']; FH = L['face_h']
idx = top_outer + top_hole
i_face0 = len(co)
co.extend([(*m(x, y), 0.120 + h/1000.0) for (x, y), h in zip(FP, FH)])
idx += list(range(i_face0, len(co)))
v2 = [Vector(co[i][:2]) for i in idx]
nO, nH = len(top_outer), len(top_hole)
cedges = [(k, (k + 1) % nO) for k in range(nO)] + [(nO + k, nO + (k + 1) % nH) for k in range(nH)]
vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt(v2, cedges, [], 2, 1e-7)
remap = []
for k, o_ in enumerate(ov):
    if o_: remap.append(idx[o_[0]])
    else: co.append((vo[k].x, vo[k].y, 0.120)); remap.append(len(co) - 1)
setO = set(top_outer); setH = set(top_hole)
PO = np.array([co[i][:2] for i in top_outer]); PH = np.array([co[i][:2] for i in top_hole])
def inside(P, q):
    x1, y1 = P[:, 0], P[:, 1]; x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
    c = (y1 > q[1]) != (y2 > q[1]); xs_ = x1 + (q[1] - y1)*(x2 - x1)/np.where(y2 == y1, 1e-12, y2 - y1)
    return bool(np.count_nonzero(c & (q[0] < xs_)) % 2)
cap = []
for f in fo:
    if len(f) != 3: continue
    t = tuple(remap[a] for a in f)
    if all(i in setO for i in t) or all(i in setH for i in t) or all((i in setO or i in setH) for i in t):
        q = np.mean([co[i][:2] for i in t], axis=0)
        if not inside(PO, q) or inside(PH, q): continue
    cap.append(t)
faces += cap; fmat += [0]*len(cap)
print('cap tris', len(cap), 'new verts', sum(1 for o_ in ov if not o_))
d_ob = mesh_obj('d2_letter', co, faces, [M_face, M_bevel, M_lip, M_wall], fmat, math.radians(40))
ca = d_ob.data.color_attributes.new('cav', 'FLOAT_COLOR', 'POINT')
cv = [0.0]*len(co)
for k, h in enumerate(FH): cv[i_face0 + k] = max(0.0, min(1.0, (-h - 4.5)/3.0))
ca.data.foreach_set('color', [c for v in cv for c in (v, v, v, 1.0)])
# cap must face +z (local)
me = d_ob.data
capn = [p.normal.z for p in me.polygons if p.material_index == 0]
if sum(capn) < 0: me.flip_normals()
# ---------------- slab piece ----------------
random.seed(7)
R0 = np.array(L['ridge'], float); W0 = np.array(L['cw'], float)
if np.sum(R0[:, 0]*np.roll(R0[:, 1], -1) - np.roll(R0[:, 0], -1)*R0[:, 1]) < 0: R0 = R0[::-1].copy(); W0 = W0[::-1].copy()
pts = []; wid = []
for i in range(len(R0)):
    a, b = R0[i], R0[(i + 1) % len(R0)]; wa, wb = W0[i], W0[(i + 1) % len(R0)]
    n = max(1, int(round(np.hypot(*(b - a))/38.0)))
    for k in range(n):
        p = a + (b - a)*k/n
        if k and min(wa, wb) > 2: nrm = np.array([-(b - a)[1], (b - a)[0]]); nrm /= np.hypot(*nrm); p = p + nrm*random.uniform(-1.2, 1.2)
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
top = [(*m(x, y), 0.0) for x, y in R]; i_top = list(range(len(top))); co += top
def ringj(frac, z_per_px, zfix, jit_xy, jit_z):
    i0 = len(co)
    for (x, y), n, w, mt in zip(R, N, CW, MIT):
        s = w*frac*mt*random.uniform(1 - jit_xy, 1 + jit_xy)
        z = (zfix if zfix is not None else -w*z_per_px*SM)*random.uniform(1 - jit_z, 1 + jit_z)
        co.append((*m(x + n[0]*s, y + n[1]*s), z))
    return list(range(i0, len(co)))
r_mid = ringj(0.45, 0.33, None, 0.30, 0.35)
r_out = ringj(1.0, 1.0, None, 0.15, 0.2)
r_s1 = ringj(1.03, 0, -0.115, 0.06, 0.10)
r_s2 = ringj(1.0, 0, -0.185, 0.06, 0.06)
r_bk = ringj(0.97, 0, -0.240, 0.05, 0.0)
prev = i_top
for r, mi in ((r_mid, 1), (r_out, 1), (r_s1, 2), (r_s2, 2), (r_bk, 2)):
    t = zipper(prev, r, co); faces += t; fmat += [mi]*len(t); prev = r
# front face: dense points with undulation and carved cracks (contours_D.py), constrained Delaunay inside the ridge
SP = L['slab_pts']; SH = L['slab_h']; SCV = L['slab_cav']
i_s0 = len(co); co.extend([(*m(x, y), h/1000.0) for (x, y), h in zip(SP, SH)])
idx = i_top + list(range(i_s0, len(co)))
nT = len(i_top)
vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt([Vector(co[i][:2]) for i in idx], [(k, (k + 1) % nT) for k in range(nT)], [], 0, 1e-7)
remap = []
for k, o_ in enumerate(ov):
    if o_: remap.append(idx[o_[0]])
    else: co.append((vo[k].x, vo[k].y, 0.0)); remap.append(len(co) - 1)
setT = set(i_top); PT = np.array([co[i][:2] for i in i_top]); ntop = 0
for f in fo:
    if len(f) != 3: continue
    t = tuple(remap[a] for a in f)
    if sum(1 for i in t if i in setT) >= 2:
        if not inside(PT, np.mean([co[i][:2] for i in t], axis=0)): continue
    faces.append(t); fmat.append(0); ntop += 1
s_ob = mesh_obj('d2_slab', co, faces, [M_slate, M_slate_edge, M_slate_side], fmat, math.radians(28))
me = s_ob.data
capn = [p.normal.z for p in me.polygons if p.material_index == 0]
if sum(capn) < 0: me.flip_normals()
for p in me.polygons:
    if p.material_index != 0: p.use_smooth = False
ca = me.color_attributes.new('cav', 'FLOAT_COLOR', 'POINT'); cv = [0.0]*len(co)
for k, c in enumerate(SCV): cv[i_s0 + k] = c
ca.data.foreach_set('color', [c for v in cv for c in (v, v, v, 1.0)])
CH = 12.0
print('letter', len(d_ob.data.vertices), len(d_ob.data.polygons), 'slab', len(s_ob.data.vertices), len(s_ob.data.polygons), 'top tris', ntop)
# ---------------- glow halo hugging the slab silhouette (emission, falls off outward) ----------------
co = []; faces = []; vals = []; hr = []
for hl in L['halo']:
    P = ccw(hl['loop']); i0 = len(co)
    for x, y in P: co.append((*m(x, y), -0.25)); vals.append(hl['val'])
    hr.append(list(range(i0, len(co))))
for a, b in zip(hr, hr[1:]): faces += zipper(a, b, co)
tl = tessellate_polygon([[Vector(co[i]) for i in hr[0]]]); faces += [(hr[0][a], hr[0][b], hr[0][c]) for a, b, c in tl]
h_ob = mesh_obj('d2_halo', co, faces, [M_halo], [0]*len(faces), None)
ca = h_ob.data.color_attributes.new('glow', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', [c for v in vals for c in (v, v, v, 1.0)])
h_ob.visible_shadow = False
