
# Look pass (owner: "everything is so flat"): perspective camera slightly low like C4-2, ray-traced AO/shadows,
# bright polished bevel, dark bronze sides, softer hammering.
import bpy, math
from mathutils import Vector
sc = bpy.data.scenes['wordmark']
cd = bpy.data.cameras.get('wm_cam_persp') or bpy.data.cameras.new('wm_cam_persp'); cd.lens = 35; cd.clip_start = 0.05
cam = bpy.data.objects.get('wm_cam_persp') or bpy.data.objects.new('wm_cam_persp', cd)
if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
cam.location = (0.0, -9.3, -1.6); tgt = Vector((0.0, 0.0, 0.05))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
for attr, val in (('use_raytracing', True), ('use_shadows', True), ('shadow_ray_count', 2), ('shadow_step_count', 8)):
    try: setattr(sc.eevee, attr, val)
    except Exception as e: print('skip', attr, e)
try:
    sc.eevee.ray_tracing_options.trace_max_roughness = 0.6
    sc.eevee.fast_gi_method = 'GLOBAL_ILLUMINATION'
except Exception as e: print('skip gi', e)
def P(name): mm = bpy.data.materials[name]; return next(n for n in mm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
b = P('wm_gold_bevel'); b.inputs['Base Color'].default_value = (1.0, 0.5, 0.12, 1); b.inputs['Roughness'].default_value = 0.22
b.inputs['Emission Color'].default_value = (1.0, 0.42, 0.08, 1); b.inputs['Emission Strength'].default_value = 1.4
s = P('wm_gold_side'); s.inputs['Base Color'].default_value = (0.42, 0.16, 0.035, 1); s.inputs['Roughness'].default_value = 0.35; s.inputs['Metallic'].default_value = 1.0
for o in sc.objects:
    if o.type == 'LIGHT' and o.data.type == 'AREA': o.data.use_shadow = True
k = bpy.data.objects['wm_light_key']; k.location = (-3.5, -5.0, 6.5); k.rotation_euler = (Vector((0, 0, 0)) - k.location).to_track_quat('-Z', 'Y').to_euler(); k.data.size = 2.5; k.data.energy = 1500
print('look pass done; camera', tuple(round(v, 2) for v in cam.location))
