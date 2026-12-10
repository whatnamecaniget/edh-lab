
# Painted pass: C4-2 itself is projected through the registered camera (wm2_cam) into a real UV map "paint" on every
# letter and stone mesh, and each material is mixed towards that painting on faces that look at the viewer.
# Geometry, depth and the gyro stay real 3D; colour, grain and painted light come from the picture.
# Run AFTER build_wm2.py, build_atom.py and scene_wm2.py (materials are rebuilt by them).
import bpy, numpy as np
sc = bpy.data.scenes['wm2']; cam = bpy.data.objects['wm2_cam']
bpy.context.view_layer.update()
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
fr = cam.data.view_frame(scene=sc)
xs_ = [v.x/-v.z for v in fr]; ys_ = [v.y/-v.z for v in fr]; x0, x1, y0, y1 = min(xs_), max(xs_), min(ys_), max(ys_)
def paint_uv(ob):
    me = ob.data; n = len(me.vertices); co = np.empty(n*3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(cam.matrix_world.inverted() @ ob.matrix_world)
    c = co @ M[:3, :3].T + M[:3, 3]
    u = (c[:, 0]/-c[:, 2] - x0)/(x1 - x0); v = (c[:, 1]/-c[:, 2] - y0)/(y1 - y0)
    li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
    uvl = me.uv_layers.get('paint') or me.uv_layers.new(name='paint')
    uvl.data.foreach_set('uv', np.stack([u[li], v[li]], 1).ravel())
names = [o.name for o in sc.objects if o.type == 'MESH' and (o.name.startswith('L2_') or o.name in ('d2_slab', 'd2_plate'))]
for nme in names: paint_uv(bpy.data.objects[nme])
IMGP = bpy.data.images.load('D:/Claude/edh-lab-art/C/C4-2.png', check_existing=True)
K = PAINT_K if 'PAINT_K' in globals() else {'wm2_slate': 0.8, 'wm2_slate_edge': 0.75, 'wm2_slate_side': 0.45, 'wm2_plate': 0.93, 'wm2_plate_edge': 0.85,
     'wm2_plate_side': 0.45, 'wm2_face': 0.7, 'wm2_bevel': 0.55, 'wm2_lip': 0.55, 'wm2_seam': 0.5, 'wm2_wall': 0.4}
OX, OY = (1656.3 - CX)*SM, -(773.9 - CY)*SM; RO_ = 125.1*SM
def paint_mat(mm, k, mask_o):
    nt = mm.node_tree; N = nt.nodes.new; L = nt.links.new
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); src = out.inputs['Surface'].links[0].from_socket
    uvn = N('ShaderNodeUVMap'); uvn.uv_map = 'paint'; img = N('ShaderNodeTexImage'); img.image = IMGP; img.extension = 'EXTEND'; L(uvn.outputs[0], img.inputs['Vector'])
    em = N('ShaderNodeEmission'); L(img.outputs['Color'], em.inputs['Color'])
    geo = N('ShaderNodeNewGeometry'); vt = N('ShaderNodeVectorTransform'); vt.vector_type = 'NORMAL'; vt.convert_from = 'WORLD'; vt.convert_to = 'OBJECT'
    L(geo.outputs['Normal'], vt.inputs[0]); sp_ = N('ShaderNodeSeparateXYZ'); L(vt.outputs[0], sp_.inputs[0])
    rp = N('ShaderNodeMapRange'); rp.inputs['From Min'].default_value = 0.15; rp.inputs['From Max'].default_value = 0.6; rp.inputs['To Min'].default_value = 0.0; rp.inputs['To Max'].default_value = k
    L(sp_.outputs['Z'], rp.inputs['Value']); fac = rp.outputs[0]
    if mask_o:
        # C4-2 paints its own gyro on the stone here; keep our stone inside the O so no ghost shows behind the 3D gyro
        tc = N('ShaderNodeTexCoord'); sb = N('ShaderNodeVectorMath'); sb.operation = 'SUBTRACT'; sb.inputs[1].default_value = (OX, OY, 0.0); L(tc.outputs['Object'], sb.inputs[0])
        sx2 = N('ShaderNodeSeparateXYZ'); L(sb.outputs[0], sx2.inputs[0]); cb = N('ShaderNodeCombineXYZ'); L(sx2.outputs['X'], cb.inputs['X']); L(sx2.outputs['Y'], cb.inputs['Y'])
        ln = N('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L(cb.outputs[0], ln.inputs[0])
        mr = N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = RO_*1.10; mr.inputs['From Max'].default_value = RO_*1.24; L(ln.outputs['Value'], mr.inputs['Value'])
        mu = N('ShaderNodeMath'); mu.operation = 'MULTIPLY'; L(fac, mu.inputs[0]); L(mr.outputs[0], mu.inputs[1]); fac = mu.outputs[0]
    mx = N('ShaderNodeMixShader'); L(fac, mx.inputs['Fac']); L(src, mx.inputs[1]); L(em.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs['Surface'])
for nm_, k in K.items():
    mm = bpy.data.materials.get(nm_)
    if mm: paint_mat(mm, k, nm_.startswith('wm2_slate'))
print('paint pass', len(names), 'meshes')
