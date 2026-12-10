
# Materials from the Higgsfield textures (edh-lab-art/blender/matgen, made from C4-2 crops), rebuilt from scratch.
import bpy, os
TX = 'D:/Claude/edh-lab-art/blender/matgen'
def img(name, noncolor=False):
    p = f'{TX}/{name}.png'; im = bpy.data.images.load(p, check_existing=True)
    im.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'; return im
def build(name, color, tint=(1, 1, 1), rough=0.6, metal=0.0, normal=None, nstr=1.0, height=None, hstr=0.5, hdist=0.004,
          vcol=None, emit=None, es=0.0, uv_scale=1.0, spec=0.5):
    mm = bpy.data.materials.get(name) or bpy.data.materials.new(name); mm.use_nodes = True
    nt = mm.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    tc0 = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (uv_scale, uv_scale, 1)
    nt.links.new(tc0.outputs['UV'], mp.inputs['Vector'])
    class _TC: outputs = {'UV': mp.outputs['Vector']}
    tc = _TC
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(color); nt.links.new(tc.outputs['UV'], t.inputs['Vector'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    nt.links.new(t.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (*tint, 1)
    col = mx.outputs[2]
    if vcol:
        vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = vcol
        m2 = nt.nodes.new('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.blend_type = 'MULTIPLY'; m2.inputs['Factor'].default_value = 1.0
        nt.links.new(col, m2.inputs[6]); nt.links.new(vc.outputs['Color'], m2.inputs[7]); col = m2.outputs[2]
    nt.links.new(col, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    if emit is not None: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = es
    nrm = None
    if normal:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img(normal, True); nt.links.new(tc.outputs['UV'], tn.inputs['Vector'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nrm = nm.outputs['Normal']
    if height:
        th = nt.nodes.new('ShaderNodeTexImage'); th.image = img(height, True); nt.links.new(tc.outputs['UV'], th.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = hstr; bp.inputs['Distance'].default_value = hdist
        nt.links.new(th.outputs['Color'], bp.inputs['Height'])
        if nrm is not None: nt.links.new(nrm, bp.inputs['Normal'])
        nrm = bp.outputs['Normal']
        # dents hold darker, rougher grime: darken base colour where height is low
        ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['From Min'].default_value = 0.15; ramp.inputs['From Max'].default_value = 0.65
        ramp.inputs['To Min'].default_value = 0.72; ramp.inputs['To Max'].default_value = 1.0
        nt.links.new(th.outputs['Color'], ramp.inputs['Value'])
        m3 = nt.nodes.new('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.blend_type = 'MULTIPLY'; m3.inputs['Factor'].default_value = 1.0
        nt.links.new(col, m3.inputs[6]); nt.links.new(ramp.outputs['Result'], m3.inputs[7]); nt.links.new(m3.outputs[2], b.inputs['Base Color'])
    if nrm is not None: nt.links.new(nrm, b.inputs['Normal'])
    return mm
has_h = os.path.exists(f'{TX}/gold1_height_tile.png')
build('wm_gold_face', 'gold1_soft_tile', tint=(1.4, 1.6, 2.6), rough=0.42, metal=1.0, vcol='shade',
      height='gold1_height_tile' if has_h else None, hstr=0.4, hdist=0.004, uv_scale=2.2)
build('wm_stone', 'slate2_tile', tint=(0.13, 0.13, 0.145), rough=0.78, normal='slate2_normal', nstr=0.8, spec=0.08)
build('wm_stone_edge', 'slate2_tile', tint=(0.5, 0.5, 0.53), rough=0.6, normal='slate2_normal', nstr=0.8, spec=0.08)
build('wm_tablet', 'tablet1_tile', tint=(0.27, 0.26, 0.25), rough=0.85, normal='tablet1_normal', nstr=2.0, spec=0.08)
build('wm_tablet_well', 'tablet1_tile', tint=(0.045, 0.04, 0.036), rough=0.9, normal='tablet1_normal', nstr=1.0, spec=0.08)
print('materials rebuilt; gold height', has_h)
