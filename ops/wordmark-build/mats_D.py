
# Materials for the restart build (Cycles). Rebuilt from scratch on every run.
import bpy
def new_mat(name):
    mm = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mm.use_nodes = True; nt = mm.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return mm, nt, b
def nd(nt, t, **kw):
    n = nt.nodes.new(t)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]
def ramp(nt, fac, stops):
    n = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(fac, n.inputs['Fac'])
    el = n.color_ramp.elements
    while len(el) < len(stops): el.new(0.5)
    for e, (p, c) in zip(el, stops): e.position = p; e.color = (*c, 1) if len(c) == 3 else c
    return n.outputs['Color']
def setv(b, **kw):
    for k, v in kw.items(): b.inputs[k.replace('_', ' ')].default_value = v
# ---- hammered gold face ----
M_face, nt, b = new_mat('wm2_face')
tc = nd(nt, 'ShaderNodeTexCoord')
vor = nd(nt, 'ShaderNodeTexVoronoi', feature='F1'); vor.inputs['Scale'].default_value = 13.0; vor.inputs['Randomness'].default_value = 1.0
nt.links.new(tc.outputs['Object'], vor.inputs['Vector'])
# crisp round dimples in about a third of the cells
sel = ramp(nt, nd(nt, 'ShaderNodeSeparateColor').outputs[0], [(0.52, (0, 0, 0)), (0.56, (1, 1, 1))])
sepn = [n for n in nt.nodes if n.type == 'SEPARATE_COLOR'][0]; nt.links.new(vor.outputs['Color'], sepn.inputs[0])
dim = ramp(nt, vor.outputs['Distance'], [(0.0, (1, 1, 1)), (0.20, (0.9, 0.9, 0.9)), (0.30, (0, 0, 0))])
dimple = math_(nt, 'MULTIPLY', dim, sel)
# soft hammer facets everywhere (smooth F1 bowl) + cloud
vor2 = nd(nt, 'ShaderNodeTexVoronoi', feature='SMOOTH_F1'); vor2.inputs['Scale'].default_value = 9.0; vor2.inputs['Smoothness'].default_value = 0.6
nt.links.new(tc.outputs['Object'], vor2.inputs['Vector'])
noi = nd(nt, 'ShaderNodeTexNoise'); noi.inputs['Scale'].default_value = 4.2; noi.inputs['Detail'].default_value = 6.0; noi.inputs['Roughness'].default_value = 0.62; noi.inputs['Distortion'].default_value = 0.25
nt.links.new(tc.outputs['Object'], noi.inputs['Vector'])
h = math_(nt, 'ADD', math_(nt, 'MULTIPLY', vor2.outputs['Distance'], 0.55), math_(nt, 'MULTIPLY', noi.outputs['Fac'], 0.5))
cavn = nd(nt, 'ShaderNodeAttribute', attribute_name='cav'); dimple = cavn.outputs['Fac']
bump = nd(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25; bump.inputs['Distance'].default_value = 0.004
nt.links.new(h, bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
col = ramp(nt, noi.outputs['Fac'], [(0.30, (0.34, 0.19, 0.095)), (0.50, (0.76, 0.56, 0.29)), (0.70, (0.96, 0.86, 0.60))])
# painted top-to-bottom tone like C4-2 (bright yellow at the cap line, brown-red at the feet)
sx = nd(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sx.inputs[0])
mr = nd(nt, 'ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -0.73; mr.inputs['From Max'].default_value = 0.79; nt.links.new(sx.outputs['Y'], mr.inputs['Value'])
grad = ramp(nt, mr.outputs[0], [(0.0, (0.21, 0.085, 0.085)), (0.26, (0.44, 0.215, 0.15)), (0.58, (0.74, 0.60, 0.44)), (1.0, (1.0, 1.0, 0.97))])
mg = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mg.inputs['Factor'].default_value = 1.0
nt.links.new(col, mg.inputs['A']); nt.links.new(grad, mg.inputs['B']); col = mg.outputs['Result']
mixd = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
nt.links.new(math_(nt, 'MULTIPLY', dimple, 0.4), mixd.inputs['Factor']); nt.links.new(col, mixd.inputs['A']); mixd.inputs['B'].default_value = (0.16, 0.09, 0.04, 1)
nt.links.new(mixd.outputs['Result'], b.inputs['Base Color'])
rr = ramp(nt, noi.outputs['Fac'], [(0.30, (0.40, 0.40, 0.40)), (0.70, (0.24, 0.24, 0.24))])
nt.links.new(rr, b.inputs['Roughness']); setv(b, Metallic=1.0)
# ---- polished bevel ----
M_bevel, nt, b = new_mat('wm2_bevel'); setv(b, Metallic=1.0, Roughness=0.16); b.inputs['Base Color'].default_value = (1.0, 0.64, 0.24, 1)
b.inputs['Emission Color'].default_value = (1.0, 0.42, 0.08, 1); b.inputs['Emission Strength'].default_value = 0.22
# ---- lip of the face plate ----
M_lip, nt, b = new_mat('wm2_lip'); setv(b, Metallic=1.0, Roughness=0.5); b.inputs['Base Color'].default_value = (1.0, 0.93, 0.74, 1)
b.inputs['Emission Color'].default_value = (1.0, 0.82, 0.50, 1); b.inputs['Emission Strength'].default_value = 0.22
# ---- dark seam between bevel and face plate ----
M_seam, nt, b = new_mat('wm2_seam'); setv(b, Metallic=1.0, Roughness=0.75); b.inputs['Base Color'].default_value = (0.07, 0.022, 0.008, 1)
# ---- dark bronze wall ----
M_wall, nt, b = new_mat('wm2_wall'); setv(b, Metallic=1.0, Roughness=0.62); b.inputs['Base Color'].default_value = (0.24, 0.075, 0.025, 1)
# ---- slate ----
IMG = lambda p: bpy.data.images.load(p, check_existing=True)
def slate(name, base, edge, rough, cavcol=(0.006, 0.007, 0.012), cavf=0.9, glow=None, under=0.0, tex='slate2_tile.png', tscale=1.1, over=0.0, overcol=(0.75, 0.78, 0.86), edgek=1.0, overlo=0.58, overhi=0.80, aod=0.14, aomin=0.5, shade=None, shadek=1.0, downdark=None):
    mm, nt, b = new_mat(name)
    tc = nd(nt, 'ShaderNodeTexCoord')
    noi = nd(nt, 'ShaderNodeTexNoise'); noi.inputs['Scale'].default_value = 7.0; noi.inputs['Detail'].default_value = 8.0; noi.inputs['Roughness'].default_value = 0.65
    nt.links.new(tc.outputs['Object'], noi.inputs['Vector'])
    fine = nd(nt, 'ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 90.0; fine.inputs['Detail'].default_value = 3.0
    nt.links.new(tc.outputs['Object'], fine.inputs['Vector'])
    geo = nd(nt, 'ShaderNodeNewGeometry'); bev = nd(nt, 'ShaderNodeBevel', samples=6); bev.inputs['Radius'].default_value = 0.028
    dot = nd(nt, 'ShaderNodeVectorMath', operation='DOT_PRODUCT'); nt.links.new(bev.outputs[0], dot.inputs[0]); nt.links.new(geo.outputs['Normal'], dot.inputs[1])
    edgef = ramp(nt, dot.outputs['Value'], [(0.93, (1, 1, 1)), (0.9995, (0, 0, 0))])
    c0 = ramp(nt, noi.outputs['Fac'], [(0.3, tuple(v*0.7 for v in base)), (0.7, tuple(v*1.25 for v in base))])
    mx = nd(nt, 'ShaderNodeMix', data_type='RGBA'); nt.links.new(math_(nt, 'MULTIPLY', edgef, edgek), mx.inputs['Factor']); nt.links.new(c0, mx.inputs['A']); mx.inputs['B'].default_value = (*edge, 1)
    # painted slate texture (matgen/slate2_tile) for small-scale variation, 0.9 m per tile
    mp_ = nd(nt, 'ShaderNodeMapping'); mp_.inputs['Scale'].default_value = (tscale, tscale, tscale); nt.links.new(tc.outputs['Object'], mp_.inputs['Vector'])
    tx = nd(nt, 'ShaderNodeTexImage', image=IMG('D:/Claude/edh-lab-art/blender/matgen/' + tex), projection='BOX'); tx.projection_blend = 0.3
    nt.links.new(mp_.outputs[0], tx.inputs['Vector'])
    lum = nd(nt, 'ShaderNodeRGBToBW'); nt.links.new(tx.outputs['Color'], lum.inputs[0])
    tv = ramp(nt, lum.outputs[0], [(0.16, (0.35, 0.35, 0.35)), (0.44, (1.9, 1.9, 1.9))])
    mt = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mt.inputs['Factor'].default_value = 1.0
    nt.links.new(mx.outputs['Result'], mt.inputs['A']); nt.links.new(tv, mt.inputs['B'])
    # carved cracks are real geometry (build_D.py); their floors are darkened through the "cav" attribute
    cva = nd(nt, 'ShaderNodeAttribute', attribute_name='cav'); crack = cva.outputs['Fac']
    mk = nd(nt, 'ShaderNodeMix', data_type='RGBA'); nt.links.new(math_(nt, 'MULTIPLY', crack, cavf), mk.inputs['Factor']); nt.links.new(mt.outputs['Result'], mk.inputs['A']); mk.inputs['B'].default_value = (*cavcol, 1)
    # soft contact darkening near the letter
    ao = nd(nt, 'ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = aod
    aof = ramp(nt, ao.outputs['AO'], [(0.35, (aomin, aomin, aomin)), (0.9, (1, 1, 1))])
    ma = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); ma.inputs['Factor'].default_value = 1.0
    nt.links.new(mk.outputs['Result'], ma.inputs['A']); nt.links.new(aof, ma.inputs['B'])
    if downdark is not None:
        # faces that look down sit in shadow (the plate's bottom chisel in C4-2 is a deep shadow band, not a lit one)
        dz_ = nd(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], dz_.inputs[0])
        dd_ = ramp(nt, math_(nt, 'ADD', math_(nt, 'MULTIPLY', dz_.outputs['Z'], 0.5), 0.5), [(0.20, (downdark, downdark, downdark)), (0.52, (1, 1, 1))]); 
        mdd = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mdd.inputs['Factor'].default_value = 1.0
        nt.links.new(ma.outputs['Result'], mdd.inputs['A']); nt.links.new(dd_, mdd.inputs['B']); ma = mdd
    if shade:
        # painted light map (Higgsfield, aligned to C4-2 px): shade = (image path, (x0, y0, x1, y1) in C4-2 px, value scale)
        sx_ = nd(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sx_.inputs[0])
        u_ = math_(nt, 'MULTIPLY_ADD', sx_.outputs['X'], 1.0/(SM*(shade[1][2] - shade[1][0]))); u_.node.inputs[2].default_value = (CX - shade[1][0])/(shade[1][2] - shade[1][0])
        v_ = math_(nt, 'MULTIPLY_ADD', sx_.outputs['Y'], 1.0/(SM*(shade[1][3] - shade[1][1]))); v_.node.inputs[2].default_value = 1.0 - (CY - shade[1][1])/(shade[1][3] - shade[1][1])
        cb_ = nd(nt, 'ShaderNodeCombineXYZ'); nt.links.new(u_, cb_.inputs['X']); nt.links.new(v_, cb_.inputs['Y'])
        si_ = nd(nt, 'ShaderNodeTexImage', image=IMG(shade[0]), extension='EXTEND'); si_.image.colorspace_settings.name = 'Non-Color'; nt.links.new(cb_.outputs[0], si_.inputs['Vector'])
        sv_ = math_(nt, 'MULTIPLY', si_.outputs['Color'], shade[2])
        sm_ = math_(nt, 'ADD', math_(nt, 'MULTIPLY', sv_, shadek), 1.0 - shadek)
        scb = nd(nt, 'ShaderNodeCombineXYZ'); [nt.links.new(sm_, scb.inputs[k_]) for k_ in range(3)]
        msh = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); msh.inputs['Factor'].default_value = 1.0
        nt.links.new(ma.outputs['Result'], msh.inputs['A']); nt.links.new(scb.outputs[0], msh.inputs['B']); ma = msh
    nt.links.new(ma.outputs['Result'], b.inputs['Base Color'])
    bump = nd(nt, 'ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.9; bump.inputs['Distance'].default_value = 0.008
    hh = math_(nt, 'ADD', noi.outputs['Fac'], math_(nt, 'MULTIPLY', fine.outputs['Fac'], 0.25))
    hh = math_(nt, 'ADD', hh, math_(nt, 'MULTIPLY', lum.outputs[0], 0.8))
    nt.links.new(hh, bump.inputs['Height']); nt.links.new(bev.outputs[0], bump.inputs['Normal']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    setv(b, Roughness=rough); b.inputs['Specular IOR Level'].default_value = 0.3
    # painted light: optional flat glow, orange on faces that look down, pale highlight on faces that look up
    terms = []
    def scaled(col_socket, k):
        mxs = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mxs.inputs['Factor'].default_value = 1.0
        nt.links.new(col_socket, mxs.inputs['A']); mxs.inputs['B'].default_value = (k, k, k, 1); return mxs.outputs['Result']
    if glow: terms.append(scaled(ma.outputs['Result'], glow))
    if under or over:
        sz = nd(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sz.inputs[0])
    if under:
        uf = ramp(nt, sz.outputs['Z'], [(0.0, (1.0, 0.36, 0.05)), (0.10, (0.30, 0.08, 0.01)), (0.22, (0.0, 0.0, 0.0))])
        um = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); um.inputs['Factor'].default_value = 1.0
        nt.links.new(uf, um.inputs['A']); nt.links.new(tv, um.inputs['B'])
        # rim light from behind and below: strongest at the back edge of the block, fading towards the front
        oz_ = nd(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], oz_.inputs[0])
        dp_ = ramp(nt, math_(nt, 'MULTIPLY', oz_.outputs['Z'], -4.0), [(0.10, (0.03, 0.03, 0.03)), (0.62, (0.28, 0.28, 0.28)), (0.96, (1, 1, 1))])
        ud = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); ud.inputs['Factor'].default_value = 1.0
        nt.links.new(um.outputs['Result'], ud.inputs['A']); nt.links.new(dp_, ud.inputs['B']); terms.append(scaled(ud.outputs['Result'], under))
    if over:
        of_ = ramp(nt, sz.outputs['Z'], [(overlo, (0.0, 0.0, 0.0)), (overhi, overcol)])
        om = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); om.inputs['Factor'].default_value = 1.0
        nt.links.new(of_, om.inputs['A']); nt.links.new(tv, om.inputs['B']); terms.append(scaled(om.outputs['Result'], over))
    if terms:
        acc = terms[0]
        for t_ in terms[1:]:
            adn = nd(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='ADD'); adn.inputs['Factor'].default_value = 1.0
            nt.links.new(acc, adn.inputs['A']); nt.links.new(t_, adn.inputs['B']); acc = adn.outputs['Result']
        nt.links.new(acc, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
    return mm
M_slate = slate('wm2_slate', (0.020, 0.027, 0.058), (0.55, 0.60, 0.74), 0.72, edgek=0.22)
M_slate_edge = slate('wm2_slate_edge', (0.10, 0.12, 0.19), (0.9, 0.95, 1.0), 0.6, under=0.16, over=0.7, overcol=(0.62, 0.70, 0.90), aod=0.10, aomin=0.25, edgek=0.45)
M_slate_side = slate('wm2_slate_side', (0.022, 0.028, 0.055), (0.5, 0.56, 0.75), 0.8, under=1.6, edgek=0.10)

# ---- glow halo ----
M_halo = bpy.data.materials.get('wm2_halo2') or bpy.data.materials.new('wm2_halo2'); M_halo.use_nodes = True; nt = M_halo.node_tree; nt.nodes.clear()
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); at = nd(nt, 'ShaderNodeAttribute', attribute_name='glow')
pw = math_(nt, 'POWER', at.outputs['Fac'], 1.6)
cr = ramp(nt, pw, [(0.0, (0.0, 0.0, 0.0)), (1.0, (0.105, 0.048, 0.010))])
# additive, so the slab's and the plate's halos add up instead of hiding each other
trh = nt.nodes.new('ShaderNodeBsdfTransparent'); adh = nt.nodes.new('ShaderNodeAddShader')
nt.links.new(cr, em.inputs['Color']); nt.links.new(em.outputs[0], adh.inputs[0]); nt.links.new(trh.outputs[0], adh.inputs[1]); nt.links.new(adh.outputs[0], o_.inputs['Surface'])

# ---- EDH plate (beige stone) ----
M_plate = slate('wm2_plate', (0.205, 0.19, 0.175), (1.0, 0.93, 0.76), 0.8, (0.022, 0.015, 0.018), 0.85, tex='tablet1_tile.png', tscale=1.6, edgek=0.5, aod=0.05, aomin=0.35, shade=('D:/Claude/edh-lab-art/blender/tex/plate_shade.png', (910, 310, 1830, 700), 1.6))
M_plate_edge = slate('wm2_plate_edge', (0.24, 0.22, 0.20), (1.0, 0.93, 0.75), 0.75, (0.085, 0.07, 0.055), 0.8, tex='tablet1_tile.png', tscale=1.6, over=0.55, overcol=(0.92, 0.88, 0.78), aod=0.10, aomin=0.2, shade=('D:/Claude/edh-lab-art/blender/tex/plate_shade.png', (910, 310, 1830, 700), 1.6), downdark=0.10)
M_plate_side = slate('wm2_plate_side', (0.20, 0.16, 0.115), (0.7, 0.62, 0.48), 0.85, (0.085, 0.07, 0.055), 0.8, tex='tablet1_tile.png', tscale=1.6, shade=('D:/Claude/edh-lab-art/blender/tex/plate_shade.png', (910, 310, 1830, 700), 1.6))
