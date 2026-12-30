# The proximity mine on Earth (#3823): digitalsocietyschool's "Time Bomb" (Sketchfab,
# CC BY 4.0; CREDITS.md), David's pick, made into one small painted GLB the asset
# pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), a few seconds:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/mine.py -- assets/source/mine/raw/time_bomb.glb assets/source/mine
#
# What it does:
#  - **True size**: 30 cm long (MINE.across), its own proportions kept, level on its two
#    lower sticks.
#  - **One mesh, one paint.** Its six flat colours go on one small sheet, still its own,
#    scuffed pale along the edges and dark where things meet: a draw for all of them.
#  - **Two small things added**: a loop of the same black tape along the top, for the fist
#    that carries it, and a dark lamp seat, where the game lights its red light.
# The file's frame: metres, y = 0 the ground, long along x, its keypad toward -z (the
# way whoever plants it is), its middle at 0 on plan.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
OUT = os.path.abspath(OUT)
NAME, LENGTH, SHEET = 'Mine', .3, 512
# The loop: half its length along the top, how high its grip is over the sticks, half its width, its thickness (m).
LOOP = (.062, .042, .011, .005)
# The lamp seat: how far along, its radius, its height (m), on the outer tape.
SEAT = (.106, .017, .012)
# sRGB, 0 to 255.
SCUFF, INK, LAMP, DUST = (214, 196, 178), (22, 20, 22), (30, 28, 30), (122, 98, 80)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
pieces, paints = [], []
for ob in sorted((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: o.name):
	bm = bmesh.new()
	bm.from_mesh(ob.data)
	bm.transform(ob.matrix_world)
	# The file splits its corners at every facet.
	bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
	bmesh.ops.triangulate(bm, faces=bm.faces)
	colours = []
	for slot in ob.data.materials:
		linear = np.array(next(n for n in slot.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value[:3])
		colours.append(255 * np.where(linear < .0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - .055))
	bm.verts.index_update()
	# Blender's z up and front -y to the file's y up and front -z.
	v = np.array([(-p.co.x, p.co.z, p.co.y) for p in bm.verts])
	f = np.array([[c.index for c in face.verts] for face in bm.faces])
	paint = np.array([colours[face.material_index] for face in bm.faces])
	screen = paint.sum(1) < 200
	if screen.any() and not screen.all():
		# The keypad's display stands a hair off its face: a little more, to have paint of its own and not flicker.
		way, area = flat(v, f)
		face = way[np.argmax(area)]
		face *= np.sign((v[f[screen]].mean((0, 1)) - (v.min(0) + v.max(0)) / 2) @ face)
		v[np.unique(f[screen])] += face * .006
	pieces.append((v, f))
	paints.append(paint)
	print('mine: %s, %d triangles, %d open edges' % (ob.name, len(f), sum(e.is_boundary for e in bm.edges)))

every = np.concatenate([v for v, _ in pieces])
sticks = next(v for (v, f), p in zip(pieces, paints) if len(np.unique(p, axis=0)) == 1 and p[0, 0] > 100)
scale = LENGTH / np.ptp(sticks[:, 0])
low, high = every.min(0), every.max(0)
mid = np.array([(sticks[:, 0].min() + sticks[:, 0].max()) / 2, low[1], (low[2] + high[2]) / 2])
pieces = [((v - mid) * scale, f) for v, f in pieces]
sticks = (sticks - mid) * scale
top = sticks[:, 1].max()
# Between the two upper sticks.
upper = sticks[sticks[:, 1] > top - .002]
ridge_z = (upper[:, 2].min() + upper[:, 2].max()) / 2


def loft(rings):
	"""Closed skin through rings of as many points each, its two ends capped."""
	n, v = len(rings[0]), np.concatenate(rings)
	f = []
	for i in range(len(rings) - 1):
		for k in range(n):
			a, b = i * n + k, i * n + (k + 1) % n
			f += [(a, b, b + n), (a, b + n, a + n)]
	last = (len(rings) - 1) * n
	for k in range(1, n - 1):
		f += [(0, k + 1, k), (last, last + k, last + k + 1)]
	bm = bmesh.new()
	bm.from_mesh(mesh_of(v, f))
	bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
	me = bpy.data.meshes.new('l')
	bm.to_mesh(me)
	return arrays(me)


half_l, rise, half_w, thick = LOOP
# Down into the valley between the sticks at each end, level where the fist closes on it.
path = np.array([(-half_l, -.012), (-half_l * .93, rise * .5), (-half_l * .74, rise * .92), (-half_l * .45, rise), (half_l * .45, rise), (half_l * .74, rise * .92), (half_l * .93, rise * .5), (half_l, -.012)])
rings = []
for i, p in enumerate(path):
	way = unit(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
	out = np.array([-way[1], way[0]]) * thick / 2
	rings.append(np.array([(p[0] + s * out[0], top + p[1] + s * out[1], ridge_z + t * half_w) for s, t in ((1, 1), (1, -1), (-1, -1), (-1, 1))]))
strap = loft(rings)
along, radius, tall = SEAT
turned = [(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * math.pi, 10, endpoint=False)]
seat = loft([np.array([(along + r * x, y, ridge_z + r * z) for x, z in turned]) for r, y in ((radius, top - .02), (radius, top + tall * .6), (radius * .8, top + tall))])
tape = min((p[0] for p in paints), key=lambda c: c.sum())
for extra, colour in ((strap, tape), (seat, np.array(LAMP, 'd'))):
	pieces.append(extra)
	paints.append(np.repeat(colour[None], len(extra[1]), 0))

start = np.cumsum([0] + [len(v) for v, _ in pieces])
v = np.concatenate([v for v, _ in pieces])
f = np.concatenate([g + s for (_, g), s in zip(pieces, start)])
paint = np.concatenate(paints)
part = np.concatenate([np.full(len(g), i) for i, (_, g) in enumerate(pieces)])
print('mine: %d triangles, %.3f long, %.3f high (%.3f to the top of the sticks), %.3f deep' % (len(f), *np.ptp(v, 0)[[0, 1]], top, np.ptp(v, 0)[2]))
print('mine: GRIP %s, LAMP %s' % (np.round((0, top + rise, ridge_z), 4).tolist(), np.round((along, top + tall, ridge_z), 4).tolist()))

# ---- paint, in centimetres: Blender unwraps nothing this small in metres ----
cm = v * 100
tree = BVHTree.FromPolygons(cm.tolist(), f.tolist(), all_triangles=True)
face, rays = flat(cm, f)[0], sphere(64)
print('mine: bends %s' % np.unique(np.round(bends(cm, f)[2]), return_counts=True)[0].tolist())
soft = corner_normals(cm, f, 42).reshape(-1, 3, 3)
worn = ridges(cm, f, 45)
rng = np.random.default_rng(3823)
# Scratches and grime: soft lumps in the round, the same every run.
waves = rng.normal(size=(24, 3)) * .7
phase = rng.uniform(0, 2 * math.pi, 24)


def colour(points, who, share):
	c, n = paint[who].astype('d'), face[who]
	# Open to the sky as a round stick is, not facet by facet.
	round_ = (soft[who] * share[..., None]).sum(1)
	lump = np.sin(points @ waves.T + phase).sum(1) / 24 ** .5
	near = np.array([worn.find(p)[2] for p in points])
	pale = np.clip(1.15 - near / .22, 0, 1) * np.clip(.35 + .5 * lump, 0, 1)
	dark = c.sum(1) < 200
	c += (np.array(SCUFF) - c) * (pale * np.where(dark, .22, .7))[:, None]
	# Faded all over, and dustier in blotches.
	c += (np.array(DUST) - c) * np.where(dark, .06, np.clip(.16 + .14 * lump, .08, .42))[:, None]
	# Ink where one thing meets another, and grime in the gaps.
	sky = clear(tree, points + n * 1e-3, round_, rays, 3)
	c *= (.42 + .58 * np.clip(sky / .75, 0, 1))[:, None]
	ink = np.clip((.2 - sky) / .08, 0, 1)[:, None]
	return (c + (np.array(INK) - c) * ink * .85) / 255


uv = unwrapped({NAME: (cm, f)}, SHEET)[NAME]
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
painted(sheet, done, uv, cm, f, cm, f, colour)
print('mine: %.0f%% of the sheet used' % (100 * (done > 0).mean()))
sheet = filled(sheet, done)

# ---- the file ----
to_blender = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], 'd')
me = mesh_of(v @ to_blender.T, f)
me.uv_layers.new(name='uv').data.foreach_set('uv', uv.ravel().astype('f'))
me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
me.normals_split_custom_set((corner_normals(v, f, 42).reshape(-1, 3) @ to_blender.T).tolist())
image = os.path.join(OUT, NAME + '.png')
with open(image, 'wb') as file:
	file.write(png(sheet, OUT))
picture = bpy.data.images.load(image)
picture.pack()
os.remove(image)
made = bpy.data.materials.new(NAME)
made.use_nodes = True
nodes = made.node_tree.nodes
shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
shader.inputs['Roughness'].default_value = .6
shader.inputs['Metallic'].default_value = 0
node = nodes.new('ShaderNodeTexImage')
node.image = picture
made.node_tree.links.new(node.outputs[0], shader.inputs['Base Color'])
made.use_backface_culling = True
me.materials.append(made)
for ob in list(bpy.data.objects):
	bpy.data.objects.remove(ob)
bpy.context.scene.collection.objects.link(bpy.data.objects.new(NAME, me))
path = os.path.join(OUT, 'mine.glb')
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_yup=True)
print('mine: %d bytes' % os.path.getsize(path))
