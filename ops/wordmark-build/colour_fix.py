
import bpy
sc = bpy.data.scenes['wordmark']
vs = sc.view_settings
print('view transform was', vs.view_transform, 'look', vs.look, 'exposure', vs.exposure)
try: vs.view_transform = 'Standard'
except TypeError as e: print(e)
vs.look = 'None'; vs.exposure = 0.0
bpy.data.objects['wm_light_key'].data.energy = 1100
bpy.data.objects['wm_light_fill'].data.energy = 220
bpy.data.objects['wm_light_glow'].data.energy = 300
st = bpy.data.materials['wm_stone']; nt = st.node_tree
b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
src = b.inputs['Base Color'].links[0].from_node if b.inputs['Base Color'].links else None
print('slab base colour fed by', src.type if src else None, src.blend_type if src is not None and src.type == 'MIX' else '')
if src is not None and src.type == 'MIX': src.inputs[7].default_value = (0.13, 0.14, 0.18, 1)
e = bpy.data.materials['wm_stone_edge']; be = next(n for n in e.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
s2 = be.inputs['Base Color'].links[0].from_node
if s2.type == 'MIX': s2.inputs[7].default_value = (0.42, 0.43, 0.48, 1)
for name, col in (('wm_tablet', (0.8, 0.7, 0.58)), ('wm_tablet_well', (0.16, 0.13, 0.11))):
    mm = bpy.data.materials[name]; bb = next(n for n in mm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    s3 = bb.inputs['Base Color'].links[0].from_node
    if s3.type == 'MIX': s3.inputs[7].default_value = (*col, 1)
print('ok')
