
import bpy, math
from mathutils import Vector
sc = bpy.data.scenes['wordmark']
for o in [o for o in sc.objects if o.name.startswith(('cmp_', 'wm_light', 'wm_cam'))]: bpy.data.objects.remove(o, do_unlink=True)
w = bpy.data.worlds.get('wm_black') or bpy.data.worlds.new('wm_black'); w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs['Color'].default_value = (0.004, 0.0035, 0.003, 1); bg.inputs['Strength'].default_value = 1
sc.world = w
def L(name, kind, loc, energy, color, size=1.0, target=(0, 0, 0)):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    if kind == 'AREA': d.size = size
    o = bpy.data.objects.new(name, d); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
L('wm_light_key', 'AREA', (-2.5, -6, 5.5), 2600, (1.0, 0.86, 0.66), 5)
L('wm_light_fill', 'AREA', (3, -7, -1.5), 500, (0.75, 0.8, 1.0), 6)
L('wm_light_glow', 'AREA', (0, -3, -3.5), 450, (1.0, 0.55, 0.2), 6)
cd = bpy.data.cameras.new('wm_cam'); cd.lens = 85
cam = bpy.data.objects.new('wm_cam', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0.05, -24.0, -0.55); cam.rotation_euler = (Vector((0.05, 0, 0.0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y = 2752, 1536
sc.render.resolution_percentage = 50
sc.eevee.taa_render_samples = 48
print('ok')
