
# Gold letters from the owner's SVG (bevel outer edge) + distance-field inner line (glyphs.json inner10/inner11).
# Parts: side walls (outline extruded 0..SIDE_H), bevel ring sloping up to the inner line, thin flat dark seam,
# hammered face. One mesh per letter, material slots: 0 face, 1 bevel, 2 seam, 3 side.
import bpy, bmesh, math, json
from mathutils import Vector
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
exec(open(SPD + '/wm_helpers.py').read())
G = json.load(open(SPD + '/glyphs.json'))
# owner's layering (2026-12-10): bevel rises from the stone (outline, slightly sunk) to the face line;
# the hammered face is a separate plateau lifted a little above the bevel top, with its own short wall.
Z0, SIDE_TOP, BEV_TOP, FACE_TOP = -0.004, 0.07, 0.088, 0.095
INNER = 'inner13a'
def fill_mesh(paths, res_out=14, inner_from=None):
    cu = bpy.data.curves.new('tmp', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.resolution_u = res_out
    o = curve_from_paths('tmp_crv', paths); cu2 = o.data
    if inner_from is not None:
        for i, sp in enumerate(cu2.splines):
            sp.resolution_u = 1 if i >= inner_from else res_out
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o, do_unlink=True); bpy.data.curves.remove(cu)
    return me
def add_part(bm, me, z_of, mat_index, keep_caps=True):
    n0 = len(bm.faces); bm.verts.ensure_lookup_table()
    tmp = bmesh.new(); tmp.from_mesh(me); bpy.data.meshes.remove(me)
    for v in tmp.verts: v.co.z = z_of(v.co)
    for f in tmp.faces:
        if f.normal.z < 0: f.normal_flip()
        f.material_index = mat_index
    me2 = bpy.data.meshes.new('tmp2'); tmp.to_mesh(me2); tmp.free(); bm.from_mesh(me2); bpy.data.meshes.remove(me2)
def key(co): return (round(co.x, 6), round(co.y, 6))
def letter2(k):
    outer = G[k]; in10 = G[INNER][k]
    # side walls: outline extruded from the stone up to SIDE_TOP (dark bronze, material 3)
    me = fill_mesh(outer); t = bmesh.new(); t.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(t, verts=t.verts, dist=1e-7)
    caps = list(t.faces)
    for v in t.verts: v.co.z = Z0
    r = bmesh.ops.extrude_face_region(t, geom=caps)
    for e in r['geom']:
        if isinstance(e, bmesh.types.BMVert): e.co.z = SIDE_TOP
    top = [f for f in r['geom'] if isinstance(f, bmesh.types.BMFace)]
    bmesh.ops.delete(t, geom=caps + top, context='FACES_ONLY')
    for f in t.faces: f.material_index = 3
    me2 = bpy.data.meshes.new('tmp2'); t.to_mesh(me2); t.free(); bm.from_mesh(me2); bpy.data.meshes.remove(me2)
    bm = bmesh.new()
    # bevel ring: outer outline at SIDE_H, inner10 loops raised to SIDE_H + BEV_H
    inner_keys = set()
    for p in in10:
        for c in p:
            if c[0] in 'ML': x, y = m(c[1], c[2]); inner_keys.add((round(x, 6), round(y, 6)))
    me = fill_mesh(outer + in10, inner_from=len(outer))
    add_part(bm, me, lambda co: BEV_TOP if key(co) in inner_keys else SIDE_TOP, 1)
    # face plateau + its short wall (material 2 = face edge)
    me = fill_mesh(in10, inner_from=0); t = bmesh.new(); t.from_mesh(me); bpy.data.meshes.remove(me)
    for v in t.verts: v.co.z = BEV_TOP
    caps = list(t.faces)
    for f in caps:
        if f.normal.z < 0: f.normal_flip()
    r = bmesh.ops.extrude_face_region(t, geom=caps)
    for e in r['geom']:
        if isinstance(e, bmesh.types.BMVert): e.co.z = FACE_TOP
    bmesh.ops.delete(t, geom=caps, context='FACES_ONLY')
    for f in t.faces: f.material_index = 0 if f.normal.z > 0.5 else 2
    me2 = bpy.data.meshes.new('tmp2'); t.to_mesh(me2); t.free(); bm.from_mesh(me2); bpy.data.meshes.remove(me2)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.material_index in (0, 1) and f.normal.z < 0: f.normal_flip()
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = False
        for l in f.loops: l[uv].uv = (l.vert.co.x*1.4, l.vert.co.y*1.4)
    me3 = bpy.data.meshes.new('gl_' + k); bm.to_mesh(me3); bm.free()
    for nm in ('wm_gold_face', 'wm_gold_bevel', 'wm_gold_bevel', 'wm_gold_side'): me3.materials.append(bpy.data.materials[nm])
    ys = [v.co.y for v in me3.vertices]; y0, y1 = min(ys), max(ys)
    ca = me3.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me3.vertices):
        tt = (v.co.y - y0)/(y1 - y0 + 1e-9); kk = 0.42 + 0.58*tt**0.8
        ca.data[i].color = (kk, kk*(0.85 + 0.15*tt), kk*(0.7 + 0.3*tt), 1)
    ob = bpy.data.objects.new('gl_' + k, me3); CC.objects.link(ob); ob.parent = root
    return ob
for o in [o for o in CC.objects if o.name.startswith('gl_')]: bpy.data.objects.remove(o, do_unlink=True)
stats = {k: len(letter2(k).data.polygons) for k in 'PLAYGRUND'}
print(stats)
