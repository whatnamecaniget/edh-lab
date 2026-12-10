
import bpy, bmesh, math, json, random
from mathutils import Vector
sc = bpy.data.scenes['wordmark']
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
exec(open('D:/Claude/edh-lab-art/blender/wordmark/wm_helpers.py').read())
exec(open('D:/Claude/edh-lab-art/blender/wordmark/build_slab.py').read().split("for n in ('slab', 'tablet_body'):")[0].split("root = bpy.data.objects['root_C']")[1].replace("G = json.load(open(SPD + '/glyphs.json'))", ""))
root = bpy.data.objects['root_C']
G = json.load(open(SPD + '/glyphs.json'))
for o in [o for o in CC.objects if o.name.startswith(('tablet', 'tab_'))]: bpy.data.objects.remove(o, do_unlink=True)
def mat2(name, base, rough, src='wm_stone'):
    mm = bpy.data.materials.get(name)
    if not mm:
        mm = bpy.data.materials[src].copy(); mm.name = name
    mix = next((n for n in mm.node_tree.nodes if n.type == 'MIX'), None)
    if mix: mix.inputs[7].default_value = (*base, 1)
    return mm
M_tab = mat2('wm_tablet', (0.95, 0.85, 0.72), 0.8)
M_tab_dark = mat2('wm_tablet_well', (0.35, 0.3, 0.26), 0.9)
ZB = -0.03
body = slab_mesh('tablet_body', G['tablet'], ZB, 0.10, 0.02, 0.015, M_tab, jitter=0.004, seed=7)
def rect(x0, y0, x1, y1): return [['M', x0, y0], ['L', x1, y0], ['L', x1, y1], ['L', x0, y1], ['Z']]
PANELS = [(1021, 356, 1098, 578), (1111, 356, 1650, 578), (1659, 356, 1733, 578)]
def tri(cx, cy, w, h, up=True, t=4.5):
    s = -1 if up else 1
    A = (cx, cy + s*h/2); B = (cx - w/2, cy - s*h/2); C = (cx + w/2, cy - s*h/2)
    # inner triangle by moving vertices toward the centroid
    gx, gy = cx, cy - s*h/6
    k = 1 - t*3/h
    inner = [(gx + (p[0] - gx)*k, gy + (p[1] - gy)*k) for p in (A, C, B)]
    return [['M', *A], ['L', *B], ['L', *C], ['Z']], [['M', *inner[0]], ['L', *inner[1]], ['L', *inner[2]], ['Z']]
def chevron(cx, cy, w, h, up=True, t=5):
    s = -1 if up else 1
    pts = [(cx - w/2, cy - s*h/2), (cx, cy + s*h/2), (cx + w/2, cy - s*h/2), (cx + w/2 - t, cy - s*h/2), (cx, cy + s*h/2 - s*t*1.6), (cx - w/2 + t, cy - s*h/2)]
    return [['M', *pts[0]]] + [['L', *p] for p in pts[1:]] + [['Z']]
runes = []
for i, y in enumerate([383, 422, 463, 504, 545]):
    if i == 1: runes.append([chevron(1059, y, 24, 20, up=True)])
    else: runes.append(list(tri(1059, y, 26, 22, up=True)))
for i, y in enumerate([383, 422, 463, 504, 545]):
    if i == 3: runes.append([chevron(1696, y, 24, 20, up=False)])
    else: runes.append(list(tri(1696, y, 26, 22, up=False)))
letters = [G['edh_E'], G['edh_D'], G['edh_H']]
carved = letters + runes
# frame: tablet outline (inset a little) with the three panel holes
frame_paths = G['tablet'] + [rect(*p) for p in PANELS]
def solid(name, paths, z0, z1, mat, bevel=0.0):
    me = flat_mesh(paths); bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    top = list(bm.faces)
    for v in bm.verts: v.co.z = z0
    r = bmesh.ops.extrude_face_region(bm, geom=top)
    for e in r['geom']:
        if isinstance(e, bmesh.types.BMVert): e.co.z = z1
    if bevel > 0:
        caps = [f for f in bm.faces if f.normal.z > 0.5 and f.calc_center_median().z > z1 - 1e-6]
        bmesh.ops.inset_region(bm, faces=caps, thickness=bevel, depth=0.0, use_even_offset=False, use_boundary=True)
        for v in set(v for f in caps for v in f.verts): pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = False
        for l in f.loops: c = l.vert.co; l[uv].uv = (c.x*0.45 + c.z, c.y*0.45 + c.z)
    me2 = bpy.data.meshes.new(name); bm.to_mesh(me2); bm.free(); me2.materials.append(mat)
    ob = bpy.data.objects.new(name, me2); CC.objects.link(ob); ob.parent = root
    return ob

ZP = ZB + 0.012
frame = solid('tab_frame', G['tablet'], ZB - 0.001, ZP + 0.012, M_tab)
pc = solid('tab_pcut', [rect(*p) for p in PANELS], ZB - 0.02, ZP + 0.03, M_tab)
md = frame.modifiers.new('panels', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; md.object = pc
for oo in bpy.context.selected_objects: oo.select_set(False)
bpy.context.view_layer.objects.active = frame; frame.select_set(True)
bpy.ops.object.modifier_apply(modifier='panels')
bpy.data.objects.remove(pc, do_unlink=True)
floors = solid('tab_panels', [rect(*p) for p in PANELS], ZB - 0.001, ZP, M_tab)
cut_paths = [p for c in carved for p in c]
cutter = solid('tab_cutter', cut_paths, ZB - 0.01, ZP + 0.01, M_tab)
md = floors.modifiers.new('carve', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; md.object = cutter
for oo in bpy.context.selected_objects: oo.select_set(False)
bpy.context.view_layer.objects.active = floors; floors.select_set(True)
bpy.ops.object.modifier_apply(modifier='carve')
bpy.data.objects.remove(cutter, do_unlink=True)

# wells: letter shapes at the panel level, inset going down into the stone
def well(name, paths, mat_wall, mat_floor, w=0.007, d=0.011):
    me = flat_mesh(paths); bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    for v in bm.verts: v.co.z = ZP
    caps = list(bm.faces)
    r = bmesh.ops.inset_region(bm, faces=caps, thickness=w, depth=-d, use_even_offset=False, use_boundary=True)
    for f in r['faces']: f.material_index = 0
    for f in caps: f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < -0.2: f.normal_flip()
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = False
        for l in f.loops: c = l.vert.co; l[uv].uv = (c.x*0.45, c.y*0.45)
    me2 = bpy.data.meshes.new(name); bm.to_mesh(me2); bm.free(); me2.materials.append(mat_wall); me2.materials.append(mat_floor)
    ob = bpy.data.objects.new(name, me2); CC.objects.link(ob); ob.parent = root
    return ob
we = well('tab_edh', [p for c in letters for p in c], M_tab, M_tab_dark, w=0.008, d=0.013)
wr = well('tab_runes', [p for c in runes for p in c], M_tab, M_tab_dark, w=0.003, d=0.006)
print('tablet parts', [(o.name, len(o.data.polygons)) for o in (body, frame, floors, we, wr)])
