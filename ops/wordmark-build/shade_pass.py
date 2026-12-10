
# top-to-bottom colour on the gold faces, measured from C4-2 (face top ~0.87/0.72/0.44, bottom ~0.61/0.41/0.25 sRGB)
import bpy
BOT = (0.36, 0.27, 0.19)
for o in bpy.data.collections['C_final'].objects:
    if not o.name.startswith('gl_'): continue
    me = o.data; ys = [v.co.y for v in me.vertices]; y0, y1 = min(ys), max(ys)
    if 'shade' in me.color_attributes: me.color_attributes.remove(me.color_attributes['shade'])
    ca = me.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        t = (v.co.y - y0)/(y1 - y0 + 1e-9); s = t**0.75
        ca.data[i].color = (BOT[0] + (1 - BOT[0])*s, BOT[1] + (1 - BOT[1])*s, BOT[2] + (1 - BOT[2])*s, 1)
bev = bpy.data.materials['wm_gold_bevel']; b = next(n for n in bev.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
b.inputs['Base Color'].default_value = (1.0, 0.4, 0.06, 1); b.inputs['Emission Color'].default_value = (1.0, 0.4, 0.07, 1)
b.inputs['Emission Strength'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.22
print('shade + bevel set')
