
# The O as in C4-2 / the generated views: flat outer hoop + three interlocking orbit bands + glowing core,
# with runes on the rings (owner, 2026-12-10) and a strong core light as in D1-2. Replaces the gimbal gyroscope in wm2.
import bpy, bmesh, math
from mathutils import Matrix, Vector
sc = bpy.data.scenes['wm2']
kf = 2752/2576.0; SM = 6.07/((2360 - 290)*kf); CX, CY = 1325*kf, 790*kf
def m(x, y): return ((x - CX)*SM, -(y - CY)*SM)
for o in list(sc.objects):
    if o.name.startswith(('wm2_gyro', 'wm2_core', 'atom_')) and o.type != 'LIGHT' or o.name == 'wm2_core_light': bpy.data.objects.remove(o, do_unlink=True)
ox, oz = m(1656.3, 773.9); RO = 125.1*SM
TEX = 'D:/Claude/edh-lab-art/blender/tex/'
def brass(name, rune_img=None, glow=0.9):
    mm = bpy.data.materials.get(name) or bpy.data.materials.new(name); mm.use_nodes = True; nt = mm.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0], out.inputs['Surface'])
    tc = nt.nodes.new('ShaderNodeTexCoord'); noi = nt.nodes.new('ShaderNodeTexNoise'); noi.inputs['Scale'].default_value = 9.0; noi.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], noi.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(noi.outputs['Fac'], cr.inputs['Fac'])
    e = cr.color_ramp.elements; e[0].position = 0.35; e[0].color = (0.085, 0.058, 0.022, 1); e[1].position = 0.65; e[1].color = (0.27, 0.20, 0.085, 1)
    rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.85; rr.inputs['To Max'].default_value = 0.66; nt.links.new(noi.outputs['Fac'], rr.inputs['Value'])
    nt.links.new(rr.outputs[0], b.inputs['Roughness']); b.inputs['Metallic'].default_value = 1.0
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.003
    fine = nt.nodes.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 60.0; nt.links.new(tc.outputs['Object'], fine.inputs['Vector'])
    col = cr.outputs['Color']; hgt = fine.outputs['Fac']
    if rune_img:
        img = nt.nodes.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(TEX + rune_img, check_existing=True); img.image.colorspace_settings.name = 'Non-Color'
        uv = nt.nodes.new('ShaderNodeUVMap'); nt.links.new(uv.outputs[0], img.inputs['Vector'])
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; nt.links.new(img.outputs['Color'], mx.inputs['Factor']); nt.links.new(col, mx.inputs['A']); mx.inputs['B'].default_value = (0.03, 0.012, 0.004, 1)
        col = mx.outputs['Result']
        sub = nt.nodes.new('ShaderNodeMath'); sub.operation = 'MULTIPLY_ADD'; sub.inputs[1].default_value = -6.0; nt.links.new(img.outputs['Color'], sub.inputs[0]); nt.links.new(fine.outputs['Fac'], sub.inputs[2]); hgt = sub.outputs[0]
        bump.inputs['Strength'].default_value = 0.6
        em = nt.nodes.new('ShaderNodeMix'); em.data_type = 'RGBA'; nt.links.new(img.outputs['Color'], em.inputs['Factor']); em.inputs['A'].default_value = (0, 0, 0, 1); em.inputs['B'].default_value = (1.0, 0.50, 0.12, 1)
        nt.links.new(em.outputs['Result'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
    nt.links.new(col, b.inputs['Base Color']); nt.links.new(hgt, bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return mm
M_br = brass('atom_brass')
def revolve(name, prof, rune_segs, rune_mat, mat_world, reps=1, seg=220):
    # prof: closed list of (r, a); revolve around local Z; rune_segs: profile segment indices that carry the rune strip
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('uv'); n = len(prof); rows = []
    for i in range(seg):
        th = 2*math.pi*i/seg; c, s = math.cos(th), math.sin(th)
        rows.append([bm.verts.new((r*c, r*s, a)) for r, a in prof])
    for i in range(seg):
        A, B_ = rows[i], rows[(i + 1) % seg]
        for k in range(n):
            k2 = (k + 1) % n
            f = bm.faces.new((A[k], A[k2], B_[k2], B_[k]))
            f.material_index = 1 if k in rune_segs else 0; f.smooth = True
            u0, u1 = i/seg*reps, (i + 1)/seg*reps
            vv = {A[k]: (u0, 0.0), A[k2]: (u0, 1.0), B_[k2]: (u1, 1.0), B_[k]: (u1, 0.0)}
            for l in f.loops: l[uvl].uv = vv[l.vert] if k in rune_segs else (0.0, 0.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(M_br); me.materials.append(rune_mat); me.set_sharp_from_angle(angle=math.radians(35))
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.matrix_world = mat_world
    return o
RX90 = Matrix.Rotation(math.radians(90), 4, 'X')          # local Z -> world -Y (towards the camera)
# ---- outer hoop: thin flat band facing the viewer (C4-2 proportions), runes on its face ----
wd, d, lip, lw = RO*0.095, 0.026, 0.005, 0.005
hp = [(RO - wd, -d/2), (RO - wd, d/2 + lip), (RO - wd + lw, d/2 + lip), (RO - wd + lw, d/2), (RO - lw, d/2), (RO - lw, d/2 + lip), (RO, d/2 + lip), (RO, -d/2)]
HY = -0.022      # the hoop RESTS on the slab (views/sheet2.png side view), it does not float at letter height
revolve('atom_hoop', hp, {3}, brass('atom_runes_hoop', 'runes_hoop.png'), Matrix.Translation((ox, HY, oz)) @ RX90, reps=1, seg=260)
for k in range(4):
    a = k*math.pi/2; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=6, radius1=0.018, radius2=0.0, depth=0.032)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, 0.016)); g2 = bmesh.ops.mirror(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], axis='Z', merge_dist=1e-5)
    me = bpy.data.meshes.new('atom_finial'); bm.to_mesh(me); bm.free(); me.materials.append(M_br)
    o = bpy.data.objects.new('atom_finial_%d' % k, me); sc.collection.objects.link(o)
    o.matrix_world = Matrix.Translation((ox + (RO + 0.026)*math.cos(a), HY, oz + (RO + 0.026)*math.sin(a))) @ Matrix.Rotation(a - math.pi/2, 4, 'Y')
# ---- three orbit rings: chunky BAND hoops (views/sheet2.png side view, views/closeGyro.png): rounded bars about
# 0.11 R wide and 0.05 R thick, nearly equal in size and almost filling the hoop, so they pass through each other
# slightly where they cross (C4-2 paints them woven). One lies across, one leans "\" (56 deg), one "/" (46 deg);
# each is tipped 60 degrees with its LOWER half towards the viewer.
CYc = -0.268; RI = RO - wd      # ring cage just touches the slab behind it
for k, (rb, img, phi) in enumerate(((0.935, 'runes_a.png', 0.0), (0.875, 'runes_b.png', 56.0), (0.815, 'runes_c.png', -46.0))):
    Rb = RI*rb; t, w, c_ = RI*0.05, RI*0.165, 0.0035
    pr = [(Rb - t/2 + c_, -w/2), (Rb + t/2 - c_, -w/2), (Rb + t/2, -w/2 + c_), (Rb + t/2, w/2 - c_), (Rb + t/2 - c_, w/2), (Rb - t/2 + c_, w/2), (Rb - t/2, w/2 - c_), (Rb - t/2, -w/2 + c_)]
    M = Matrix.Translation((ox, CYc, oz)) @ Matrix.Rotation(math.radians(phi), 4, 'Y') @ Matrix.Rotation(math.radians(-60.0), 4, 'X') @ RX90
    revolve('atom_orbit_%d' % k, pr, {2, 6}, brass('atom_runes_%d' % k, img), M, reps=1, seg=240)
# ---- core: hot centre, softer shell, and a real light that reaches the letters around it ----
def emis(name, col, strength):
    # sun-like ball: swirling orange and yellow, hotter where it faces the viewer
    mm = bpy.data.materials.get(name) or bpy.data.materials.new(name); mm.use_nodes = True; nt = mm.node_tree; nt.nodes.clear()
    o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); lw = nt.nodes.new('ShaderNodeLayerWeight'); cr = nt.nodes.new('ShaderNodeValToRGB')
    tc = nt.nodes.new('ShaderNodeTexCoord'); no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 26.0; no.inputs['Detail'].default_value = 6.0; no.inputs['Roughness'].default_value = 0.7; no.inputs['Distortion'].default_value = 2.2
    nt.links.new(tc.outputs['Object'], no.inputs['Vector']); nt.links.new(no.outputs['Fac'], cr.inputs['Fac'])
    e = cr.color_ramp.elements; e[0].position = 0.25; e[0].color = (1.0, 0.74, 0.30, 1); e[1].position = 0.55; e[1].color = (1.0, 0.98, 0.88, 1)
    lw.inputs['Blend'].default_value = 0.5
    st = nt.nodes.new('ShaderNodeMapRange'); st.inputs['From Min'].default_value = 0.0; st.inputs['From Max'].default_value = 0.9; st.inputs['To Min'].default_value = strength; st.inputs['To Max'].default_value = strength*0.45
    nt.links.new(lw.outputs['Facing'], st.inputs['Value']); nt.links.new(cr.outputs['Color'], em.inputs['Color']); nt.links.new(st.outputs[0], em.inputs['Strength'])
    nt.links.new(em.outputs[0], o_.inputs['Surface']); return mm
def sphere(name, r, mat):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=r)
    for f in bm.faces: f.smooth = True
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.location = (ox, CYc, oz); o.visible_shadow = False; return o
sphere('wm2_core', RO*0.165, emis('wm2_core', (1.0, 0.78, 0.42), CORE_E if 'CORE_E' in globals() else 3.4))
Lc = bpy.data.lights.get('wm2_core_light') or bpy.data.lights.new('wm2_core_light', 'POINT'); Lc.energy = CORE_W if 'CORE_W' in globals() else 60; Lc.color = (1.0, 0.66, 0.34); Lc.shadow_soft_size = RO*0.165
lo = bpy.data.objects.new('wm2_core_light', Lc); sc.collection.objects.link(lo); lo.location = (ox, CYc - 0.12, oz)
print('atom built', RO)

# fiery corona around the core (as painted in C4-2): white-hot centre, yellow rim, ragged orange flame tongues
gm = bpy.data.materials.get('wm2_coreglow') or bpy.data.materials.new('wm2_coreglow'); gm.use_nodes = True; nt = gm.node_tree; nt.nodes.clear()
N_ = nt.nodes.new; Lk = nt.links.new
o_ = N_('ShaderNodeOutputMaterial'); em = N_('ShaderNodeEmission'); tr = N_('ShaderNodeBsdfTransparent'); ad = N_('ShaderNodeAddShader')
tcn = N_('ShaderNodeTexCoord'); ln = N_('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; nm = N_('ShaderNodeVectorMath'); nm.operation = 'NORMALIZE'
Lk(tcn.outputs['Object'], ln.inputs[0]); Lk(tcn.outputs['Object'], nm.inputs[0])
sc_ = N_('ShaderNodeVectorMath'); sc_.operation = 'SCALE'; sc_.inputs['Scale'].default_value = 2.3; Lk(nm.outputs['Vector'], sc_.inputs[0])
fl = N_('ShaderNodeTexNoise'); fl.inputs['Scale'].default_value = 3.6; fl.inputs['Detail'].default_value = 5.0; fl.inputs['Roughness'].default_value = 0.72; Lk(sc_.outputs['Vector'], fl.inputs['Vector'])
fl2 = N_('ShaderNodeTexNoise'); fl2.inputs['Scale'].default_value = 9.0; fl2.inputs['Detail'].default_value = 3.0; Lk(tcn.outputs['Object'], fl2.inputs['Vector'])
ed = N_('ShaderNodeMath'); ed.operation = 'MULTIPLY_ADD'; ed.inputs[1].default_value = 0.30; ed.inputs[2].default_value = 0.56; Lk(fl.outputs['Fac'], ed.inputs[0])      # flame reach per direction
ed2 = N_('ShaderNodeMath'); ed2.operation = 'MULTIPLY_ADD'; ed2.inputs[1].default_value = 0.16; Lk(fl2.outputs['Fac'], ed2.inputs[0]); Lk(ed.outputs[0], ed2.inputs[2])
tt = N_('ShaderNodeMath'); tt.operation = 'DIVIDE'; tt.use_clamp = True; Lk(ln.outputs['Value'], tt.inputs[0]); Lk(ed2.outputs[0], tt.inputs[1])
cr = N_('ShaderNodeValToRGB'); Lk(tt.outputs[0], cr.inputs['Fac']); e = cr.color_ramp.elements
while len(e) < 5: e.new(0.5)
for el_, (p_, c_) in zip(e, [(0.0, (1.0, 0.85, 0.40)), (0.50, (1.0, 0.78, 0.30)), (0.66, (1.0, 0.46, 0.07)), (0.86, (0.50, 0.11, 0.015)), (1.0, (0.0, 0.0, 0.0))]): el_.position = p_; el_.color = (*c_, 1)
st = N_('ShaderNodeValToRGB'); Lk(tt.outputs[0], st.inputs['Fac']); s_ = st.color_ramp.elements
while len(s_) < 4: s_.new(0.5)
for el_, (p_, v_) in zip(s_, [(0.0, 0.6), (0.50, 0.75), (0.72, 0.35), (1.0, 0.0)]): el_.position = p_; el_.color = (v_, v_, v_, 1)
mu = N_('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = GLOW_E if 'GLOW_E' in globals() else 3.2; Lk(st.outputs['Color'], mu.inputs[0])
Lk(cr.outputs['Color'], em.inputs['Color']); Lk(mu.outputs[0], em.inputs['Strength'])
Lk(em.outputs[0], ad.inputs[0]); Lk(tr.outputs[0], ad.inputs[1]); Lk(ad.outputs[0], o_.inputs['Surface'])
pm = bpy.data.meshes.new('wm2_coreglow'); pm.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); pm.materials.append(gm)
go = bpy.data.objects.new('wm2_coreglow', pm); sc.collection.objects.link(go); go.location = (ox, CYc + RO*0.05, oz); go.rotation_euler = (math.radians(90), 0, 0); go.scale = (RO*0.40, RO*0.40, 1)
go.visible_shadow = False; go.visible_diffuse = False; go.visible_glossy = False
# soft orange-brown halo on the stone behind the rings (C4-2 paints the core's glow there)
hm2 = bpy.data.materials.get('wm2_corehalo') or bpy.data.materials.new('wm2_corehalo'); hm2.use_nodes = True; nt = hm2.node_tree; nt.nodes.clear()
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); ad = nt.nodes.new('ShaderNodeAddShader')
tcn = nt.nodes.new('ShaderNodeTexCoord'); gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'; pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 1.7
nt.links.new(tcn.outputs['Object'], gr.inputs[0]); nt.links.new(gr.outputs['Fac'], pw.inputs[0])
cr = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(pw.outputs[0], cr.inputs['Fac']); e = cr.color_ramp.elements
e[0].position = 0.0; e[0].color = (0, 0, 0, 1); e[1].position = 1.0; e[1].color = (0.62, 0.24, 0.045, 1)
nt.links.new(cr.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = HALO_E if 'HALO_E' in globals() else 1.5
nt.links.new(em.outputs[0], ad.inputs[0]); nt.links.new(tr.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], o_.inputs['Surface'])
pm2 = bpy.data.meshes.new('wm2_corehalo'); pm2.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); pm2.materials.append(hm2)
gh = bpy.data.objects.new('wm2_corehalo', pm2); sc.collection.objects.link(gh); gh.location = (ox, -0.03, oz); gh.rotation_euler = (math.radians(90), 0, 0); gh.scale = (RO*0.74, RO*0.74, 1)
gh.visible_shadow = False; gh.visible_diffuse = False; gh.visible_glossy = False
# the core light reaches the gold letters and the gyro only (C4-2 keeps the stone behind the O dark)
cl = bpy.data.collections.get('wm2_corelit') or bpy.data.collections.new('wm2_corelit')
for o in list(cl.objects): cl.objects.unlink(o)
for o in sc.objects:
    if o.name.startswith(('L2_', 'atom_')): cl.objects.link(o)
try: lo.light_linking.receiver_collection = cl
except Exception as e: print('core linking failed', e)
Lc.energy = 60
