
import bpy, math
from mathutils import Vector
sc = bpy.data.scenes['wordmark']
exec(open('D:/Claude/edh-lab-art/blender/wordmark/wm_helpers.py').read())
root = bpy.data.objects['root_C']
for o in [o for o in CC.objects if o.name.startswith(('o_', 'gyro_C', 'core_'))]: bpy.data.objects.remove(o, do_unlink=True)
ox, oy = m(1663.4, 777.7); R = 136.7*SM
slot = bpy.data.objects.new('o_slot', None); CC.objects.link(slot); slot.parent = root
slot.location = (ox, oy, 0.07); slot['radius'] = R; slot.empty_display_size = R
inst = bpy.data.objects.new('gyro_C', None); CC.objects.link(inst)
inst.instance_type = 'COLLECTION'; inst.instance_collection = bpy.data.collections['gyro_asset']
inst.parent = slot; inst.rotation_euler = (math.radians(-90), 0, 0); inst.scale = [R/2.0]*3
# glowing core + its light
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.34*R/2.0*1.15, segments=32, ring_count=16)
core = bpy.context.active_object; core.name = 'core_sphere'
for c in list(core.users_collection): c.objects.unlink(core)
CC.objects.link(core); core.parent = slot; core.location = (0, 0, 0)
cm = bpy.data.materials.get('wm_core') or bpy.data.materials.new('wm_core'); cm.use_nodes = True
b = next(n for n in cm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
b.inputs['Base Color'].default_value = (1, 0.9, 0.7, 1); b.inputs['Emission Color'].default_value = (1.0, 0.78, 0.45, 1); b.inputs['Emission Strength'].default_value = 40
core.data.materials.append(cm)
ld = bpy.data.lights.new('core_light', 'POINT'); ld.energy = 90; ld.color = (1.0, 0.72, 0.4); ld.shadow_soft_size = 0.03
lo = bpy.data.objects.new('core_light', ld); CC.objects.link(lo); lo.parent = slot; lo.location = (0, 0, 0)
print('O at', round(ox, 3), round(oy, 3), 'radius', round(R, 3))
