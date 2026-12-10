
# Restart build (2026-12-10): ONE letter (D) + its piece of slab, from the approved cross-section
# (views/cross-section-D.png). Data: D_layers.json (contours.py: distance-field rings of the owner's SVG outline).
import bpy, bmesh, json, math, random
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
L = json.load(open(SPD + '/D_layers.json'))      # slab piece, cracks and halo of the D
G = json.load(open(SPD + '/glyphs.json'))
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
sc = bpy.data.scenes.get('wm2') or bpy.data.scenes.new('wm2')
bpy.context.window.scene = sc
for o in list(sc.objects):
    if o.name.startswith(('d2_', 'L2_')): bpy.data.objects.remove(o, do_unlink=True)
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
from mathutils.geometry import delaunay_2d_cdt
def inside(P, q):
    x1, y1 = P[:, 0], P[:, 1]; x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
    c = (y1 > q[1]) != (y2 > q[1]); xs_ = x1 + (q[1] - y1)*(x2 - x1)/np.where(y2 == y1, 1e-12, y2 - y1)
    return bool(np.count_nonzero(c & (q[0] < xs_)) % 2)
def build_letter(K):
    LL = json.load(open(SPD + '/layers_' + K + '.json'))
    co = []; faces = []; fmat = []
    def add_ring(P, z):
        i0 = len(co); co.extend(ring(P, z)); return list(range(i0, len(co)))
    tops = []
    for li in range(len(LL['outline'])):
        out = ccw(LL['outline'][li])
        r0 = add_ring(out, -0.004); r1 = add_ring(out, 0.070)
        t = zipper(r0, r1, co); faces.extend(t); fmat.extend([3]*len(t))
        prev = r1
        for lv in LL['levels']:
            r = add_ring(ccw(lv['loops'][li]), lv['z']/1000.0)
            t = zipper(prev, r, co); faces.extend(t); fmat.extend([1 if lv['d'] <= 27.1 else (4 if lv['d'] <= 29.6 else 2)]*len(t)); prev = r
        tops.append(prev)
    FP = LL['face_pts']; FH = LL['face_h']
    idx = [i for t in tops for i in t]; nb = len(idx)
    i_face0 = len(co); co.extend([(*m(x, y), 0.120 + h/1000.0) for (x, y), h in zip(FP, FH)])
    idx += list(range(i_face0, len(co)))
    cedges = []; o0 = 0
    for t in tops: cedges += [(o0 + k, o0 + (k + 1) % len(t)) for k in range(len(t))]; o0 += len(t)
    vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt([Vector(co[i][:2]) for i in idx], cedges, [], 0, 1e-7)
    remap = []
    for k, o_ in enumerate(ov):
        if o_: remap.append(idx[o_[0]])
        else: co.append((vo[k].x, vo[k].y, 0.120)); remap.append(len(co) - 1)
    setB = set(idx[:nb]); PO = np.array([co[i][:2] for i in tops[0]]); PHs = [np.array([co[i][:2] for i in t]) for t in tops[1:]]
    ncap = 0
    for f in fo:
        if len(f) != 3: continue
        t = tuple(remap[a] for a in f)
        if all(i in setB for i in t):
            q = np.mean([co[i][:2] for i in t], axis=0)
            if not inside(PO, q) or any(inside(PH, q) for PH in PHs): continue
        faces.append(t); fmat.append(0); ncap += 1
    ob_ = mesh_obj('L2_' + K, co, faces, [M_face, M_bevel, M_lip, M_wall, M_seam], fmat, math.radians(40))
    me = ob_.data
    if sum(p.normal.z for p in me.polygons if p.material_index == 0) < 0: me.flip_normals()
    ca = me.color_attributes.new('cav', 'FLOAT_COLOR', 'POINT'); cv = [0.0]*len(co)
    for k, h in enumerate(FH): cv[i_face0 + k] = max(0.0, min(1.0, (-h - 4.5)/3.0))
    ca.data.foreach_set('color', [c for v in cv for c in (v, v, v, 1.0)])
    return len(co), len(faces)
LETTERS = LETTERS if 'LETTERS' in globals() else 'PLAYGRUND'
for K in LETTERS: print(K, build_letter(K))

# ---------------- stone blocks ----------------
L = json.load(open(SPD + '/slab_all.json')); SMOOTH_Y = None; BLK = 'slab'; ZF = 0.0; BLK_MATS = [M_slate, M_slate_edge, M_slate_side]; CHIP_P = 0.16; JIT = 1.9; SEGL = 30.0; ROUGH = 1.0
exec(open(SPD + '/block_part.py').read())
# the plate stands ON the slab (views/close_jointFront.png, close_jointLow.png): it is 75 mm proud of the slab front, its wavy
# bottom edge overhangs the slab's top chamfer and throws a dark shadow into the joint; edge is chunky and chipped
L = json.load(open(SPD + '/plate_all.json')); SMOOTH_Y = 560.0; BLK = 'plate'; ZF = 0.0; BLK_MATS = [M_plate, M_plate_edge, M_plate_side]; CHIP_P = 0.14; JIT = 2.0; SEGL = 26.0; ROUGH = 1.0
exec(open(SPD + '/block_part.py').read())

# d2_halo_plate removed: it read as a second plane behind the slab; the plate gets its glow from the slab halo only
o = bpy.data.objects.get('d2_halo_plate')
if o: bpy.data.objects.remove(o, do_unlink=True)
