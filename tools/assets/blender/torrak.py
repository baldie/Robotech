# The Torrak siege walker (#1836): Real2Render's "Orange Mecha" (Fab, free,
# AI-generated; CREDITS.md), from its Test_Mecha.fbx and four PBR maps in
# assets/private/orange_mecha/ (never committed: see assets/private.md), cut
# down to a foe's budget and exported as one GLB of one named item that
# `npm run assets` bakes into the `torrak` kit (tools/assets/kits.ts).
#
# Run with Blender 4.2 or later, never with the file's own scripts:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/torrak.py -- \
#     assets/private/orange_mecha assets/private/orange_mecha/torrak.glb
#
# The download is one mesh of about 500k triangles, no rig, no animation, no
# separate parts: a hunched two-legged walker with one red eye in its chest.
# Decimated (collapse, its UVs kept) to TRIANGLES, its base colour map kept and
# the other three maps dropped: the game draws foes in the city's cel bands,
# which read only a colour map (render/foeShade). Deterministic: the same
# download gives the same GLB.
import os
import sys

import bpy

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
# Miriya, the heaviest foe until now, is 6,270; the heavy walker a little more.
TRIANGLES = 8000
NAME = 'torrak'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, 'source', 'Test_Mecha.fbx'))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
assert len(meshes) == 1, [o.name for o in bpy.data.objects]
ob = meshes[0]
ob.name = NAME
ob.data.name = NAME

# The maps sit beside the fbx in textures/, not in the .fbm folder it names.
for img in bpy.data.images:
	img.filepath = os.path.join(SRC, 'textures', os.path.basename(img.filepath or img.name))
	img.reload()

bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

ob.data.calc_loop_triangles()
tris = len(ob.data.loop_triangles)
dec = ob.modifiers.new('decimate', 'DECIMATE')
dec.decimate_type = 'COLLAPSE'
dec.ratio = TRIANGLES / tris
dec.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=dec.name)
ob.data.calc_loop_triangles()
print('torrak: %d -> %d triangles' % (tris, len(ob.data.loop_triangles)))

# Only the base colour: unhook metal, roughness and normal from the shader.
mat = ob.active_material
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for socket in ('Metallic', 'Roughness', 'Normal'):
	for link in list(bsdf.inputs[socket].links):
		nt.links.remove(link)
bsdf.inputs['Metallic'].default_value = 0
bsdf.inputs['Roughness'].default_value = 0.6
for node in list(nt.nodes):
	if node.type in ('TEX_IMAGE', 'NORMAL_MAP') and not node.outputs[0].links:
		nt.nodes.remove(node)
mat.name = NAME

bpy.ops.export_scene.gltf(
	filepath=OUT,
	export_format='GLB',
	use_selection=True,
	export_apply=True,
	export_animations=False,
	export_image_format='AUTO',
	export_yup=True
)
