
import bpy, bmesh, math, json
from mathutils import Vector
sc = bpy.data.scenes['wordmark']; bpy.context.window.scene = sc
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
G = json.load(open(SPD + '/glyphs.json'))
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
# hide old versions
for c in ('A_font', 'B_traced'):
    lc = bpy.context.view_layer.layer_collection.children.get(c)
    if lc: lc.exclude = True
CC = bpy.data.collections.get('C_final') or bpy.data.collections.new('C_final')
if CC.name not in sc.collection.children: sc.collection.children.link(CC)
for o in [o for o in CC.objects if o.name.startswith('gl_')]: bpy.data.objects.remove(o, do_unlink=True)
root = bpy.data.objects.get('root_C') or bpy.data.objects.new('root_C', None)
if root.name not in sc.collection.objects: sc.collection.objects.link(root)
root.rotation_euler = (math.radians(90), 0, 0); root.location = (0, 0, 0)

def mat(name, base, metal, rough, emit=(0, 0, 0), es=0.0):
    mm = bpy.data.materials.get(name)
    if mm: return mm                     # keep tuned values (mat_pass.py) when rebuilding
    mm = bpy.data.materials.new(name); mm.use_nodes = True
    b = next(n for n in mm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*base, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = es
    return mm
M_face = bpy.data.materials['wm_gold_face']
M_bevel = mat('wm_gold_bevel', (1.0, 0.5, 0.12), 1.0, 0.18, (1.0, 0.45, 0.1), 0.25)
M_seam = mat('wm_gold_seam', (0.25, 0.1, 0.03), 1.0, 0.45)
M_side = mat('wm_gold_side', (0.75, 0.33, 0.08), 1.0, 0.3)

def curve_from_paths(name, paths):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.resolution_u = 14
    for p in paths:
        pts = []   # (co, kind_in, ctrl_in, kind_out, ctrl_out)
        cur = None
        segs = []
        for c in p:
            if c[0] == 'M': cur = m(c[1], c[2]); start = cur
            elif c[0] == 'L': segs.append(('L', cur, None, None, m(c[1], c[2]))); cur = m(c[1], c[2])
            elif c[0] == 'C': segs.append(('C', cur, m(c[1], c[2]), m(c[3], c[4]), m(c[5], c[6]))); cur = m(c[5], c[6])
        n = len(segs)
        # drop a closing zero-length segment
        segs = [s for s in segs if (Vector(s[1]) - Vector(s[4])).length > 1e-7]
        n = len(segs)
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(n - 1); sp.use_cyclic_u = True
        for i, s in enumerate(segs):
            bp = sp.bezier_points[i]; a = Vector((*s[1], 0)); b = Vector((*s[4], 0))
            bp.co = a; bp.handle_left_type = bp.handle_right_type = 'FREE'
            if s[0] == 'L': bp.handle_right = a + (b - a)/3
            else: bp.handle_right = Vector((*s[2], 0))
        for i, s in enumerate(segs):
            nb = sp.bezier_points[(i + 1) % n]; a = Vector((*s[1], 0)); b = Vector((*s[4], 0))
            if s[0] == 'L': nb.handle_left = b - (b - a)/3
            else: nb.handle_left = Vector((*s[3], 0))
    o = bpy.data.objects.new(name, cu); CC.objects.link(o)
    return o

BEV_W, BEV_H, SEAM_W, SEAM_D, SIDE_H = 10*SM, 0.018, 0.0025, 0.004, 0.035
def letter_mesh(name, paths, face_mat, bevel_mat, seam_mat, side_mat, bev_w=BEV_W, side_h=SIDE_H, bev_h=BEV_H):
    co = curve_from_paths(name + '_crv', paths)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(co.evaluated_get(dg))
    bpy.data.objects.remove(co, do_unlink=True)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    top = list(bm.faces)
    # side walls: extrude the outline down
    for v in bm.verts: v.co.z = side_h
    r = bmesh.ops.extrude_face_region(bm, geom=top)
    newv = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    # the extruded copy becomes the top; move originals down to z=0
    for v in bm.verts: v.co.z = 0.0
    for v in newv: v.co.z = side_h
    # delete the bottom faces (sit on the stone)
    bottom = [f for f in bm.faces if f.normal.z < -0.5 and abs(f.calc_center_median().z) < 1e-6]
    bmesh.ops.delete(bm, geom=bottom, context='FACES')
    for f in bm.faces: f.material_index = 3            # sides
    caps = [f for f in bm.faces if f.normal.z > 0.5]
    r = bmesh.ops.inset_region(bm, faces=caps, thickness=bev_w, depth=bev_h, use_even_offset=True, use_boundary=True)
    for f in r['faces']: f.material_index = 1           # bevel
    caps = [f for f in bm.faces if f.normal.z > 0.99 and f.calc_center_median().z > side_h + bev_h*0.5]
    r = bmesh.ops.inset_region(bm, faces=caps, thickness=SEAM_W, depth=-SEAM_D, use_even_offset=True, use_boundary=True)
    for f in r['faces']: f.material_index = 2           # seam
    for f in caps: f.material_index = 0                 # face
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # all side/bevel/face normals should point away from the stone (+z or outward); flip any cap pointing down
    for f in bm.faces:
        if f.material_index in (0, 2) and f.normal.z < 0: f.normal_flip()
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method='BEAUTY', ngon_method='BEAUTY')
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = False
        for l in f.loops: l[uv].uv = (l.vert.co.x*1.4, l.vert.co.y*1.4)
    me2 = bpy.data.meshes.new(name); bm.to_mesh(me2); bm.free(); bpy.data.meshes.remove(me)
    for mm in (face_mat, bevel_mat, seam_mat, side_mat): me2.materials.append(mm)
    ob = bpy.data.objects.new(name, me2); CC.objects.link(ob); ob.parent = root
    return ob
stats = {}
for k in 'PLAYGRUND':
    ob = letter_mesh('gl_' + k, G[k], M_face, M_bevel, M_seam, M_side)
    stats[k] = len(ob.data.polygons)
    # vertex-colour shade (top-to-bottom darkening read by wm_gold_face), as in mat_pass.py
    me = ob.data; ys = [v.co.y for v in me.vertices]; y0, y1 = min(ys), max(ys)
    ca = me.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        t = (v.co.y - y0)/(y1 - y0 + 1e-9); kk = 0.42 + 0.58*t**0.8
        ca.data[i].color = (kk, kk*(0.85 + 0.15*t), kk*(0.7 + 0.3*t), 1)
print(stats)
