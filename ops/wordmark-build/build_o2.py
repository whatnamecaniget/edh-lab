
# The O = the approved rune gyroscope (collection gyro_asset), instanced into scene wm2 with a glowing core.
import bpy, math
sc = bpy.data.scenes['wm2']
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
for n in ('wm2_gyro', 'wm2_core', 'wm2_core_light'):
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)
ox, oz = m(1656.3, 773.9); R = 125.1*SM; OY = -0.33
g = bpy.data.objects.new('wm2_gyro', None); g.instance_type = 'COLLECTION'; g.instance_collection = bpy.data.collections['gyro_asset']
sc.collection.objects.link(g); g.location = (ox, OY, oz); s = R/1.995; g.scale = (s, s, s)
mm = bpy.data.materials.get('wm2_core') or bpy.data.materials.new('wm2_core'); mm.use_nodes = True; nt = mm.node_tree; nt.nodes.clear()
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); lw = nt.nodes.new('ShaderNodeLayerWeight'); cr = nt.nodes.new('ShaderNodeValToRGB')
lw.inputs['Blend'].default_value = 0.35; nt.links.new(lw.outputs['Facing'], cr.inputs['Fac'])
e = cr.color_ramp.elements; e[0].position = 0.0; e[0].color = (1.0, 0.92, 0.70, 1); e[1].position = 0.85; e[1].color = (1.0, 0.42, 0.08, 1)
nt.links.new(cr.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = 2.6; nt.links.new(em.outputs[0], o_.inputs['Surface'])
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=R*0.20, location=(ox, OY, oz))
c = bpy.context.active_object; c.name = 'wm2_core'; c.data.materials.append(mm)
for p in c.data.polygons: p.use_smooth = True
if c.name not in sc.collection.objects:
    for col in c.users_collection: col.objects.unlink(c)
    sc.collection.objects.link(c)
L = bpy.data.lights.get('wm2_core_light') or bpy.data.lights.new('wm2_core_light', 'POINT'); L.energy = 70; L.color = (1.0, 0.55, 0.18); L.shadow_soft_size = R*0.2
lo = bpy.data.objects.new('wm2_core_light', L); sc.collection.objects.link(lo); lo.location = (ox, OY, oz)
print('gyro', g.location[:], s)
