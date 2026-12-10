
import bpy, bmesh, numpy as np, math
sc = bpy.data.scenes['wordmark']
# 1) hammer normal: flip x and y so dimples read as dents; save to disk and reload
img = bpy.data.images['hammer_normal']; W_, H_ = img.size
px = np.array(img.pixels[:], np.float32).reshape(H_, W_, 4)
px[..., 0] = 1 - px[..., 0]; px[..., 1] = 1 - px[..., 1]
img.pixels.foreach_set(px.ravel()); img.save(); img.reload(); img.update()
def bsdf(mm): return next(n for n in mm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
# 2) gold face: warm yellow, vertex-colour shading top to bottom
face = bpy.data.materials['wm_gold_face']; nt = face.node_tree; b = bsdf(face)
for n in [n for n in nt.nodes if n.type in ('VERTEX_COLOR', 'MIX') and n.label == 'vcol']: nt.nodes.remove(n)
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'shade'; vc.label = 'vcol'
mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0; mx.label = 'vcol'
mx.inputs[6].default_value = (1.0, 0.66, 0.2, 1)
nt.links.new(vc.outputs['Color'], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
nm = next(n for n in nt.nodes if n.type == 'NORMAL_MAP'); nm.inputs['Strength'].default_value = 0.55
mth = next((n for n in nt.nodes if n.type == 'MATH'), None)
if mth: mth.inputs[1].default_value = 1.25
bev = bsdf(bpy.data.materials['wm_gold_bevel']); bev.inputs['Base Color'].default_value = (1.0, 0.42, 0.06, 1); bev.inputs['Roughness'].default_value = 0.2
bev.inputs['Emission Strength'].default_value = 0.45
side = bsdf(bpy.data.materials['wm_gold_side']); side.inputs['Base Color'].default_value = (0.55, 0.22, 0.05, 1); side.inputs['Roughness'].default_value = 0.35
for o in bpy.data.collections['C_final'].objects:
    if not o.name.startswith('gl_'): continue
    me = o.data
    ys = [v.co.y for v in me.vertices]; y0, y1 = min(ys), max(ys)
    if 'shade' in me.color_attributes: me.color_attributes.remove(me.color_attributes['shade'])
    ca = me.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        t = (v.co.y - y0)/(y1 - y0 + 1e-9)          # 0 bottom .. 1 top
        k = 0.42 + 0.58*t**0.8
        ca.data[i].color = (k, k*(0.85 + 0.15*t), k*(0.7 + 0.3*t), 1)
# 3) slab: dark bluish slate, subtler cracks, pale chamfer faces
st = bpy.data.materials['wm_stone']; mixs = next(n for n in st.node_tree.nodes if n.type == 'MIX')
mixs.inputs[7].default_value = (0.13, 0.14, 0.18, 1)
next(n for n in st.node_tree.nodes if n.type == 'NORMAL_MAP').inputs['Strength'].default_value = 0.35
edge = bpy.data.materials.get('wm_stone_edge') or st.copy(); edge.name = 'wm_stone_edge'
next(n for n in edge.node_tree.nodes if n.type == 'MIX').inputs[7].default_value = (0.42, 0.43, 0.48, 1)
slab = bpy.data.objects['slab']; me = slab.data
if len(me.materials) < 2: me.materials.append(edge)
for p in me.polygons:
    p.material_index = 1 if 0.15 < p.normal.z < 0.95 else 0
# 4) tablet: EDH wells darker
well = bpy.data.materials['wm_tablet_well']; next(n for n in well.node_tree.nodes if n.type == 'MIX').inputs[7].default_value = (0.16, 0.13, 0.11, 1)
tab = bpy.data.materials['wm_tablet']; next(n for n in tab.node_tree.nodes if n.type == 'MIX').inputs[7].default_value = (0.8, 0.7, 0.58, 1)
print('ok')
