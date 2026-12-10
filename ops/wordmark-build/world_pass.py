
# Reflection environment for the polished gold: warm bright dome above, dark below (C4-2 is lit from above
# with an orange glow). Camera rays still see near-black (Light Path: Is Camera Ray -> black).
import bpy
w = bpy.data.worlds['wm_black']; nt = w.node_tree; nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
ramp = nt.nodes.new('ShaderNodeValToRGB'); cr = ramp.color_ramp
cr.elements[0].position = 0.35; cr.elements[0].color = (0.02, 0.012, 0.006, 1)
cr.elements[1].position = 0.75; cr.elements[1].color = (1.0, 0.78, 0.48, 1)
e = cr.elements.new(0.52); e.color = (0.35, 0.16, 0.05, 1)
nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
lp = nt.nodes.new('ShaderNodeLightPath'); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs['Factor']); nt.links.new(ramp.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (0.004, 0.0035, 0.003, 1)
nt.links.new(mx.outputs[2], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.6
nt.links.new(bg.outputs[0], out.inputs['Surface'])
bev = bpy.data.materials['wm_gold_bevel']; b = next(n for n in bev.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
b.inputs['Emission Strength'].default_value = 0.85; b.inputs['Roughness'].default_value = 0.16
print('world + bevel')
