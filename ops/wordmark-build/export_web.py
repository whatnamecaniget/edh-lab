# Web export of the finished wordmark (scene "wm2"). Headless, never saves the .blend:
#   blender -b ../wordmark2.blend --python export_web.py
# Writes ../web/: wordmark.glb (Draco, no materials) and PNG atlases; to_webp.py turns those into the site files.
# Letters and stone: decimated copies with one atlas each; Combined bake (as seen from wm2_cam) and tangent
# normal map from the high-poly. Gyro: baked onto itself. Glows: rendered alone on black, added in three.js.
import bpy, bmesh, math, json, os, time
from mathutils import Vector, Matrix
OUT = 'D:/Claude/edh-lab-art/blender/web/'
os.makedirs(OUT, exist_ok=True)
sc = bpy.data.scenes['wm2']; bpy.context.window_manager; vl = sc.view_layers[0]
cam = bpy.data.objects['wm2_cam']; sc.camera = cam
T0 = time.time()
def log(*a): print('[export]', round(time.time() - T0), *a, flush=True)

sc.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
for d in prefs.devices: d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'
log('devices', [(d.name, d.type, d.use) for d in prefs.devices])
sc.render.use_border = False

def select(objs, active):
    for o in vl.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    vl.objects.active = active

def tris(o):
    o.data.calc_loop_triangles(); return len(o.data.loop_triangles)

def low_copy(name, target, drop_back):
    hi = bpy.data.objects[name]
    lo = hi.copy(); lo.data = hi.data.copy(); lo.name = 'low_' + name; sc.collection.objects.link(lo)
    me = lo.data
    for u in list(me.uv_layers): me.uv_layers.remove(u)
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    if drop_back:                      # faces turned away from the viewer are never seen
        bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.25], context='FACES')
        bm.to_mesh(me); bm.free()
    mod = lo.modifiers.new('dec', 'DECIMATE'); mod.ratio = min(1.0, target / max(1, tris(lo))); mod.use_collapse_triangulate = True
    select([lo], lo); bpy.ops.object.modifier_apply(modifier=mod.name)
    me = lo.data
    me.materials.clear()
    me.polygons.foreach_set('material_index', [0]*len(me.polygons))
    me.polygons.foreach_set('use_smooth', [True]*len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(42))
    return lo

def join(objs, name):
    select(objs, objs[0]); bpy.ops.object.join(); o = objs[0]; o.name = name; o.data.name = name
    return o

def unwrap(objs, margin):
    select(objs, objs[0])
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT');
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin, margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')

def image(name, size, data=False):
    im = bpy.data.images.new(name, size, size, alpha=False)
    if data: im.colorspace_settings.name = 'Non-Color'; im.generated_color = (0.5, 0.5, 1.0, 1.0)
    return im

def target_mat(name, im):
    mm = bpy.data.materials.new(name); mm.use_nodes = True; nt = mm.node_tree
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; nt.nodes.active = n
    return mm, n

def save(im, name):
    im.filepath_raw = OUT + name; im.file_format = 'PNG'; im.save(); log('saved', name)

bk = sc.render.bake
bk.view_from = 'ACTIVE_CAMERA'; bk.margin_type = 'EXTEND'

def bake_from(lo, highs, key, size):
    im = image(key, size); nim = image(key + '_n', size, True)
    mm, node = target_mat('bake_' + key, im); lo.data.materials.clear(); lo.data.materials.append(mm)
    lo.visible_shadow = lo.visible_diffuse = lo.visible_glossy = lo.visible_transmission = False
    lo.hide_render = False
    select(highs + [lo], lo)
    kw = dict(use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.03, margin=8)
    sc.cycles.samples = 192
    bpy.ops.object.bake(type='COMBINED', **kw); save(im, key + '.png')
    node.image = nim; sc.cycles.samples = 16
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', **kw); save(nim, key + '_n.png')
    lo.hide_render = True

# ---- letters and stone ----
LET = ['L2_' + k for k in 'PLAYGRUND']
total = sum(tris(bpy.data.objects[n]) for n in LET)
letters = join([low_copy(n, 68000 * tris(bpy.data.objects[n]) / total, False) for n in LET], 'wm_letters')
stone = join([low_copy('d2_slab', 30000, True), low_copy('d2_plate', 32000, True)], 'wm_stone')
for o in (letters, stone): o.hide_render = True
for o, key, highs in ((letters, 'letters', LET), (stone, 'stone', ['d2_slab', 'd2_plate'])):
    unwrap([o], 0.002); log(key, 'low tris', tris(o))
    bake_from(o, [bpy.data.objects[n] for n in highs], key, 2048)

# ---- gyro: hoop (with its finials) fixed, three orbit rings separate; baked onto themselves ----
O = bpy.data.objects
parts = [O['atom_hoop']] + [O['atom_finial_%d' % i] for i in range(4)] + [O['atom_orbit_%d' % i] for i in range(3)]
for o in parts:
    me = o.data
    if not me.uv_layers: me.uv_layers.new(name='uv')
    me.uv_layers.new(name='atlas')
    me.uv_layers['uv'].active_render = True          # the rune materials read the render layer
    me.uv_layers.active = me.uv_layers['atlas']      # unwrap and bake write the active layer
unwrap(parts, 0.006)
gim = image('gyro', 1024)
for mm in {m for o in parts for m in o.data.materials}:
    n = mm.node_tree.nodes.new('ShaderNodeTexImage'); n.image = gim; mm.node_tree.nodes.active = n
sc.cycles.samples = 192
for i, o in enumerate(parts):
    for p in parts: p.visible_shadow = p is o or not (o.name.startswith('atom_orbit') or p.name.startswith('atom_orbit'))
    select([o], o)
    bpy.ops.object.bake(type='COMBINED', use_selected_to_active=False, use_clear=False, margin=3)
save(gim, 'gyro.png')

# ---- export meshes: origin = centre of the C4-2 frame, one node per thing the site moves ----
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
centre = Vector(((1376 - CX)*SM, -0.08, -(768 - CY)*SM))
bpy.context.view_layer.update()
def bake_transform(o, M):
    o.parent = None; o.data.transform(M); o.matrix_world = Matrix.Identity(4)
for o in (letters, stone):
    bake_transform(o, Matrix.Translation(-centre) @ o.matrix_world.copy())
for o in parts:
    me = o.data
    me.uv_layers.remove(me.uv_layers['uv']); me.materials.clear()
    me.polygons.foreach_set('material_index', [0]*len(me.polygons))
fixed = parts[:5]
for o in fixed: bake_transform(o, Matrix.Translation(-centre) @ o.matrix_world.copy())
hoop = join(fixed, 'hoop')
orbits = []
for i, o in enumerate(parts[5:]):
    M = o.matrix_world.copy(); o.name = 'orbit_%d' % i
    o.matrix_world = Matrix.Translation(-centre) @ M; orbits.append(o)
out = [letters, stone, hoop] + orbits
for o in out:
    o.hide_render = False
    if o.data.uv_layers: o.data.uv_layers[0].name = 'UVMap'
select(out, letters)
bpy.ops.export_scene.gltf(filepath=OUT + 'wordmark.glb', export_format='GLB', use_selection=True, export_materials='NONE',
    export_normals=True, export_texcoords=True, export_tangents=False, export_yup=True, export_animations=False,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
log('glb', os.path.getsize(OUT + 'wordmark.glb'), 'tris', {o.name: tris(o) for o in out})

# ---- glows: each rendered alone on black; the site adds them as flat additive planes ----
meta = {'unit': 'metres, three.js axes (x right, y up, z to viewer), origin = frame centre', 'frameWidth': 2752*SM, 'glows': {}}
def three(v): return [round(v.x - centre.x, 4), round(v.z - centre.z, 4), round(-(v.y - centre.y), 4)]
core = O['wm2_core']
meta['core'] = {'pos': three(core.matrix_world.translation), 'radius': round(max(core.dimensions)/2, 4)}
ocam = bpy.data.cameras.new('glowcam'); ocam.type = 'ORTHO'
oc = bpy.data.objects.new('glowcam', ocam); sc.collection.objects.link(oc); sc.camera = oc
sc.world = None; sc.render.film_transparent = False; sc.cycles.samples = 64; sc.cycles.use_denoising = False
sc.view_settings.view_transform = 'Standard'
for name, exposure, px in (('wm2_coreglow', -2.0, 256), ('wm2_corehalo', 0.0, 256), ('d2_halo_slab', 0.0, 1024)):
    o = O[name]
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid = (lo + hi)/2; w, h = hi.x - lo.x, hi.z - lo.z
    for p in sc.objects:
        if p.type in ('MESH', 'LIGHT'): p.hide_render = p is not o
    oc.location = (mid.x, mid.y - 5, mid.z); oc.rotation_euler = (math.radians(90), 0, 0); ocam.ortho_scale = max(w, h)
    sc.render.resolution_x = px if w >= h else round(px*w/h); sc.render.resolution_y = px if h >= w else round(px*h/w)
    sc.view_settings.exposure = exposure
    sc.render.filepath = OUT + name + '.png'; bpy.ops.render.render(write_still=True, scene=sc.name)
    meta['glows'][name] = {'pos': three(mid), 'size': [round(w, 4), round(h, 4)], 'gain': 2**-exposure}
    log('glow', name, w, h)
json.dump(meta, open(OUT + 'wordmark.json', 'w'), indent=1)
log('done', meta)
