
import bpy, bmesh, math, json, random
from mathutils import Vector
sc = bpy.data.scenes['wordmark']
SPD = 'D:/Claude/edh-lab-art/blender/wordmark'
exec(open('D:/Claude/edh-lab-art/blender/wordmark/wm_helpers.py').read())
root = bpy.data.objects['root_C']
G = json.load(open(SPD + '/glyphs.json'))
def flat_mesh(paths):
    co = curve_from_paths('tmp_crv', paths)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(co.evaluated_get(dg)); bpy.data.objects.remove(co, do_unlink=True)
    return me
def slab_mesh(name, paths, z_front, depth, chamfer_w, chamfer_d, mat, jitter=0.006, seed=1):
    me = flat_mesh(paths); bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    top = list(bm.faces)
    for v in bm.verts: v.co.z = z_front - chamfer_d - depth
    r = bmesh.ops.extrude_face_region(bm, geom=top)
    newv = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    for v in newv: v.co.z = z_front - chamfer_d
    for f in bm.faces:
        if f.normal.z < -0.5: pass
    caps = [f for f in bm.faces if f.normal.z > 0.5 and f.calc_center_median().z > z_front - chamfer_d - 1e-6]
    r = bmesh.ops.inset_region(bm, faces=caps, thickness=chamfer_w, depth=chamfer_d, use_even_offset=False, use_boundary=True)
    rnd = random.Random(seed)
    inner = set(v for f in caps for v in f.verts)
    for v in inner:
        v.co.x += rnd.uniform(-jitter, jitter); v.co.y += rnd.uniform(-jitter, jitter)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        f.smooth = False; n = f.normal
        for l in f.loops:
            c = l.vert.co
            l[uv].uv = (c.x*0.45, c.y*0.45) if abs(n.z) > 0.5 else ((c.x + c.z)*0.45, (c.y + c.z)*0.45)
    me2 = bpy.data.meshes.new(name); bm.to_mesh(me2); bm.free(); me2.materials.append(mat)
    ob = bpy.data.objects.new(name, me2); CC.objects.link(ob); ob.parent = root
    return ob
for n in ('slab', 'tablet_body'):
    if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
slab = slab_mesh('slab', G['slab'], 0.0, 0.12, 0.035, 0.025, bpy.data.materials['wm_stone'], seed=3)
print('slab faces', len(slab.data.polygons))
