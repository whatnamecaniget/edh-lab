
# Camera, lights, world and render settings for judging the D in PERSPECTIVE (restart, 2026-12-10).
import bpy, math
from mathutils import Vector
sc = bpy.data.scenes['wm2']
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
def ob(name, data):
    o = bpy.data.objects.get(name)
    if o is None: o = bpy.data.objects.new(name, data); sc.collection.objects.link(o)
    elif o.name not in sc.collection.objects: sc.collection.objects.link(o)
    return o
cx, cz = m(1376, 768); VW = 2752*SM; DIST = 6.9; DROP = 0.55; REG_Y = -0.08
cam = bpy.data.cameras.get('wm2_cam') or bpy.data.cameras.new('wm2_cam')
co = ob('wm2_cam', cam); co.location = (cx, REG_Y - DIST, cz - DROP); co.rotation_euler = (math.radians(90), 0, 0)
cam.sensor_width = 36; cam.lens = 36*DIST/VW; cam.shift_x = 0; cam.shift_y = DROP/VW; cam.clip_start = 0.1; cam.clip_end = 100
sc.camera = co
dx, dz = m(2380, 830)
def light(name, loc, target, energy, color, size, typ='AREA'):
    L = bpy.data.lights.get(name) or bpy.data.lights.new(name, typ); L.energy = energy; L.color = color
    if typ == 'AREA': L.shape = 'DISK'; L.size = size
    o = ob(name, L); o.location = loc
    d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return o
T = (cx, -0.06, cz)
light('wm2_key', (cx + 1.2, -13.0, cz + 10.5), T, 520, (1.0, 0.95, 0.86), 5.0)
light('wm2_glow', (cx, -3.4, cz - 3.6), T, 260, (1.0, 0.42, 0.10), 7.0)
light('wm2_rim', (cx + 5.0, 1.2, cz - 1.0), T, 160, (1.0, 0.5, 0.15), 2.0)
# world: camera sees near-black; reflections see a warm sky with a horizon just above eye level
w = bpy.data.worlds.get('wm2_world') or bpy.data.worlds.new('wm2_world'); sc.world = w; w.use_nodes = True
nt = w.node_tree; nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputWorld'); bg1 = nt.nodes.new('ShaderNodeBackground'); bg2 = nt.nodes.new('ShaderNodeBackground'); mix = nt.nodes.new('ShaderNodeMixShader')
lp = nt.nodes.new('ShaderNodeLightPath'); geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
rmp = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapRange')
nt.links.new(geo.outputs['Incoming'], sep.inputs[0])
mp.inputs['From Min'].default_value = -0.5; mp.inputs['From Max'].default_value = 0.5
tilt = nt.nodes.new('ShaderNodeMath'); tilt.operation = 'MULTIPLY_ADD'; tilt.inputs[1].default_value = 0.0
nt.links.new(sep.outputs['X'], tilt.inputs[0]); nt.links.new(sep.outputs['Z'], tilt.inputs[2]); nt.links.new(tilt.outputs[0], mp.inputs['Value']); nt.links.new(mp.outputs[0], rmp.inputs['Fac'])
el = rmp.color_ramp.elements
while len(el) < 8: el.new(0.5)
# Incoming at the world = view direction pointing AWAY from the surface towards the sky, negated: so high sky = negative z
for e, (p, c) in zip(el, [(0.0, (1.1, 0.95, 0.72)), (0.16, (1.2, 1.0, 0.75)), (0.22, (3.3, 3.0, 2.5)), (0.30, (3.0, 2.7, 2.1)), (0.36, (1.15, 0.9, 0.58)), (0.44, (1.0, 0.78, 0.48)), (0.53, (0.18, 0.08, 0.045)), (1.0, (0.05, 0.02, 0.01))]): e.position = p; e.color = (*c, 1)
bg1.inputs['Color'].default_value = (0.0055, 0.0045, 0.0038, 1); bg1.inputs['Strength'].default_value = 1
nt.links.new(rmp.outputs['Color'], bg2.inputs['Color']); bg2.inputs['Strength'].default_value = 1.0
gl = nt.nodes.new('ShaderNodeMath'); gl.operation = 'SUBTRACT'; gl.inputs[0].default_value = 1.0; nt.links.new(lp.outputs['Is Glossy Ray'], gl.inputs[1])
nt.links.new(gl.outputs[0], mix.inputs['Fac']); nt.links.new(bg2.outputs[0], mix.inputs[1]); nt.links.new(bg1.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs['Surface'])
try: sc.render.engine = 'CYCLES'
except TypeError as e: print(e)
sc.cycles.samples = SAMPLES if 'SAMPLES' in globals() else 64; sc.cycles.use_denoising = True
sc.render.resolution_x = 2752; sc.render.resolution_y = 1536; sc.render.resolution_percentage = PCT if 'PCT' in globals() else 100
sc.render.use_border = 'BOX' in globals(); sc.render.use_crop_to_border = True
BOX = BOX if 'BOX' in globals() else (2090, 470, 2630, 1250)
sc.render.border_min_x = BOX[0]/2752; sc.render.border_max_x = BOX[2]/2752; sc.render.border_min_y = 1 - BOX[3]/1536; sc.render.border_max_y = 1 - BOX[1]/1536
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
sc.render.film_transparent = False
sc.render.image_settings.file_format = 'PNG'
from bpy_extras.object_utils import world_to_camera_view
bpy.context.view_layer.update()
for px in ((1376, 768), (2380, 830)):
    x, z = m(*px); v = world_to_camera_view(sc, co, Vector((x, REG_Y, z))); print(px, '->', round(v.x*2752, 1), round((1 - v.y)*1536, 1))

# orange halo behind the slab (C4-2's outer glow): emission card with a soft radial falloff
hm = bpy.data.materials.get('wm2_halo') or bpy.data.materials.new('wm2_halo'); hm.use_nodes = True; nt = hm.node_tree; nt.nodes.clear()
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); tcn = nt.nodes.new('ShaderNodeTexCoord'); gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'
cr = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tcn.outputs['Object'], gr.inputs[0]); nt.links.new(gr.outputs['Fac'], cr.inputs['Fac'])
e = cr.color_ramp.elements; e[0].position = 0.12; e[0].color = (0.012, 0.009, 0.007, 1); e[1].position = 0.85; e[1].color = (0.34, 0.17, 0.035, 1)
nt.links.new(cr.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = 1.0; nt.links.new(em.outputs[0], o_.inputs['Surface'])
pm = bpy.data.meshes.get('wm2_halo') or bpy.data.meshes.new('wm2_halo')
if not pm.vertices: pm.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
if not pm.materials: pm.materials.append(hm)
ho = ob('wm2_halo', pm); ho.location = (dx - 0.15, 0.30, dz - 0.05); ho.rotation_euler = (math.radians(90), 0, 0); ho.scale = (1.05, 1.3, 1)
ho.hide_render = True; ho.hide_viewport = True

# ---- stone-only key (light linking): top-left sun that shades slab and plate carving without adding sheen to the gold ----
sk = bpy.data.lights.get('wm2_stonekey') or bpy.data.lights.new('wm2_stonekey', 'SUN'); sk.energy = STONE_SUN if 'STONE_SUN' in globals() else 2.6; sk.color = (0.88, 0.94, 1.0); sk.angle = math.radians(3)
so = ob('wm2_stonekey', sk); so.location = (cx - 4, -6, cz + 6)
so.rotation_euler = (Vector((0.30, 0.78, -0.55))).to_track_quat('-Z', 'Y').to_euler()
col = bpy.data.collections.get('wm2_stone') or bpy.data.collections.new('wm2_stone')
for o in list(col.objects): col.objects.unlink(o)
o = bpy.data.objects.get('d2_slab')
if o: col.objects.link(o)
try:
    so.light_linking.receiver_collection = col
    print('light linking on', [o.name for o in col.objects])
except Exception as e: print('light linking failed', e)

# raking sun for the EDH plate only, so the carving reads (the slab keeps the more frontal sun: shorter letter shadows)
sk2 = bpy.data.lights.get('wm2_platekey') or bpy.data.lights.new('wm2_platekey', 'SUN'); sk2.energy = PLATE_SUN if 'PLATE_SUN' in globals() else 1.5; sk2.color = (1.0, 0.97, 0.93); sk2.angle = math.radians(4)
so2 = ob('wm2_platekey', sk2); so2.location = (cx - 3, -5, cz + 7)
so2.rotation_euler = (Vector((0.50, 0.42, -0.76))).to_track_quat('-Z', 'Y').to_euler()
col2 = bpy.data.collections.get('wm2_stone_plate') or bpy.data.collections.new('wm2_stone_plate')
for o in list(col2.objects): col2.objects.unlink(o)
o = bpy.data.objects.get('d2_plate')
if o: col2.objects.link(o)
try: so2.light_linking.receiver_collection = col2
except Exception as e: print('plate linking failed', e)

# warm glow on the lower middle of the plate (C4-2 paints it lit from the wordmark below), plate only
pg = bpy.data.lights.get('wm2_plateglow') or bpy.data.lights.new('wm2_plateglow', 'POINT'); pg.energy = 48; pg.color = (1.0, 0.80, 0.46); pg.shadow_soft_size = 0.35
pgo = ob('wm2_plateglow', pg); px_, pz_ = m(1380, 500); pgo.location = (px_, -0.85, pz_)
try: pgo.light_linking.receiver_collection = col2
except Exception as e: print(e)

# glow light off the plate: its bottom chisel must stay in shadow
try:
    gl_ = bpy.data.objects['wm2_glow']; cg = bpy.data.collections.get('wm2_glow_recv') or bpy.data.collections.new('wm2_glow_recv')
    for o in list(cg.objects): cg.objects.unlink(o)
    for o in sc.objects:
        if o.type == 'MESH' and not o.name.startswith('d2_plate'): cg.objects.link(o)
    gl_.light_linking.receiver_collection = cg
except Exception as e: print('glow linking failed', e)
