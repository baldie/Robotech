# The Gallant H-90 (#3245): BrunoJavierLorenzaLE3's "MARS GALLANT H90 2" (Cults,
# CC BY 4.0; CREDITS.md), a 3D printer's solid of 40,834 triangles, made into the
# pilot's hand blaster on Earth: one small GLB the asset pipeline bakes
# (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), under a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/gallant.py -- <the STL> <out dir>
#
# What it does:
#  - **Fills in the name** engraved on its left side: 29,000 of those triangles, and a
#    smudge at the size it is seen. None of the stills has it.
#  - **Evens up its left side.** The print's panel is torn into wedges round the three
#    slashes there; the right side's is clean, and goes on the left as well.
#  - **Sets it straight.** On the print's bed it is turned 3 degrees and its barrel
#    points 8.5 down. The seams and the muzzle are level in the drawing.
#  - **True size**: 28 cm long as a pistol (Canon.md).
#  - **Paint.** The print has none: pale casing, the frame round the hand, the
#    finger grip and the seams dark, after the show's stills.
#  - **The one lit part** is the pane at the back of its sight, a material of its own.
# The file's frame: metres, its barrel +z, its left +x, its sight +y, and its origin
# in the middle of what the hand closes round.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
NAME = 'GallantH90'
LENGTH = .28
TRIANGLES = 2600
SHEET = 512

# ---- as printed, its middle at 0 and turned square: x to its back, z up, its left -y ----
MIDDLE, YAW, PITCH = (29.03, -115, 0), -3.07, 8.5
# The middle of its rear frame, where the fingers go round it (x, z).
GRIP = (48.5, 43)

# Seen from its side (x, z), in the print's units.
FRAME = [(-31.6, 47), (-27, 53), (8, 58.6), (31, 63.2), (36.5, 63.6), (43.9, 58.2), (44.7, 51.5), (45.4, 38), (44.3, 31), (36.5, 26.4), (30, 26.2), (4.5, 29.6), (-14, 33), (-24, 35.3), (-31, 41.4)]
FINGERS = [(-41.3, 27.4), (-22, 24), (0, 18.6), (17.6, 14.2), (17.6, 0), (-41.3, 0)]
SEAMS = [
	[(-53, 41), (-31, 44.4), (-31, 45.8), (-53, 42.8)],
	[(38, 51.2), (61, 53.6), (61, 57), (38, 53.7)],
]
MARKS = [
	[(-38.2, 61), (-36, 62.6), (-29.3, 54.9), (-31.2, 53.3)],
	[(-31.3, 63.6), (-29.6, 65), (-22.8, 57.2), (-24.7, 55.9)],
	[(-25, 66.3), (-23.4, 67.4), (-16.8, 59.6), (-18.6, 58.4)],
	[(24.6, 63.9), (31.3, 71.2), (34.8, 65.8)],
]
# The panel they are in.
SLASHED = [(-49, 57), (-46, 52.6), (-27, 55.6), (-9, 57.6), (-9, 63), (-20, 69.5), (-36, 65)]
# 0 to 255, as displayed.
CASING, DARK, STEEL, BLACK, EDGE, LIT = (198, 203, 200), (62, 67, 76), (128, 134, 140), (30, 32, 37), (232, 235, 230), (255, 190, 82)


def inside(points, outline):
	"""Which of `points` (x, z) are within `outline`."""
	x, z = points[:, 0], points[:, 1]
	odd = np.zeros(len(points), bool)
	for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1]):
		if z0 != z1:
			odd ^= ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / (z1 - z0) + x0)
	return odd


def unnamed(v, f):
	"""The engraved name taken out, and its panel closed level over it."""
	small = np.zeros(len(v), bool)
	small[np.unique(f[flat(v, f)[1] < .05])] = True
	near = inside(v[:, [0, 2]], [(-13, 57), (-12, 61.5), (24.2, 67.6), (24.9, 63), (0, 58.6)]) & (v[:, 1] < -3)
	those = np.flatnonzero(small & near)
	p = v[those]
	fit = np.ones(len(p), bool)
	# The panel: a plane through the outer of the two levels the letters have.
	for _ in range(12):
		a = np.c_[p[fit][:, [0, 2]], np.ones(fit.sum())]
		plane = np.linalg.lstsq(a, p[fit][:, 1], rcond=None)[0]
		off = p[:, 1] - np.c_[p[:, [0, 2]], np.ones(len(p))] @ plane
		fit = off < .12
	print('gallant: the name, %d corners up to %.2f deep' % (len(p), off.max()))
	v = v.copy()
	v[those, 1] -= off
	# Every triangle that is all lettering goes, and each hole that leaves is filled flat.
	named = np.zeros(len(v), bool)
	named[those] = True
	v, f = tidy(v, f[~named[f].all(1)])
	bm = bmesh.new()
	bm.from_mesh(mesh_of(v, f))
	bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
	bmesh.ops.triangulate(bm, faces=bm.faces)
	bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
	me = bpy.data.meshes.new('whole')
	bm.to_mesh(me)
	print('gallant: %d triangles without it, %d edges open' % (len(bm.faces), sum(e.is_boundary for e in bm.edges)))
	return tidy(*arrays(me))


def evened(v, f):
	"""The left side round the slashes made as the right is there. `v`, `f`: a skin of small, even cells."""
	tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
	normal = np.zeros_like(v)
	each = flat(v, f)[0]
	for k in range(3):
		np.add.at(normal, f[:, k], each)
	outline = np.array(SLASHED, 'd')
	those = np.flatnonzero(inside(v[:, [0, 2]], SLASHED) & (v[:, 1] < -2) & (normal[:, 1] < 0))
	across = {}
	for i in those:
		hit = tree.ray_cast(Vector((v[i, 0], 20, v[i, 2])), Vector((0, -1, 0)))[0]
		if hit is not None and hit.y > 2:
			across[i] = hit.y
	# Its middle plane, from the two sides themselves.
	middle = np.median([(v[i, 1] + y) / 2 for i, y in across.items()])
	out = v.copy()
	for i, y in across.items():
		p, a, b = v[i, [0, 2]], outline, np.roll(outline, -1, 0)
		t = np.clip(((p - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
		near = np.linalg.norm(a + (b - a) * t[:, None] - p, axis=1).min()
		out[i, 1] += (2 * middle - y - v[i, 1]) * min(1, near / 1.2)
	moved = np.abs(out - v)[:, 1]
	print('gallant: %d corners of its left evened up, %.2f at most, about y = %.2f' % (len(across), moved.max(), middle))
	return out, f


fine = stl(SRC)
fine = unnamed(at(fine[0] - np.array(MIDDLE), turn('Z', YAW)), fine[1])
# Slivers in the print stop it slimming as it is.
sharp = fine
fine = evened(*reskinned(*fine, .3))
slim = decimated(*fine, TRIANGLES)
print('gallant: %d triangles, %d edges open' % (len(slim[1]), sum(map(len, rims(slim[1])))))


# ---- paint ----
def colours(v, f):
	normals, vertex = corner_normals(v, f, 180), np.zeros_like(v)
	np.add.at(vertex, f.ravel(), normals.reshape(-1, 3))
	vertex /= np.maximum(np.linalg.norm(vertex, axis=1, keepdims=True), 1e-9)
	tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
	ridge, face, rays = ridges(v, f), flat(v, f)[0], sphere(64)

	def colour(points, who, _):
		side, n = points[:, [0, 2]], face[who]
		x, z = side.T
		c = np.repeat(np.array(CASING, 'd')[None], len(points), 0)
		c[inside(side, FRAME)] = DARK
		c[inside(side, FINGERS)] = DARK
		# The grooved block under the muzzle, and the socket the stock goes in.
		c[(x < -49.5) & (z > 25) & (z < 40.4)] = DARK
		c[(x > 40) & (z < 35) & (n[:, 0] > .3) & (abs(points[:, 1]) < 3.6)] = DARK
		for seam in SEAMS:
			c[inside(side, seam)] = BLACK
		for mark in MARKS:
			c[inside(side, mark) & (abs(points[:, 1]) > 3)] = BLACK
		tube = (x < -52.2) & (z > 42.6) & (z < 53)
		c[tube] = STEEL
		# Its mouth: what in the tube looks inwards, or straight ahead from inside it.
		mouth = points[:, 1:] - np.array([MOUTH[1], MOUTH[2]])
		c[tube & (((mouth * n[:, 1:]).sum(1) < -.2) | (np.hypot(*mouth.T) < 2.4))] = BLACK
		c[(z > 81) & (x > -9.4) & (x < -.8) & (abs(points[:, 1]) < 3)] = BLACK
		near = np.array([ridge.find(p)[2] for p in points])
		wear = np.clip(1.2 - near / .5, 0, 1)[:, None] * np.where(c.sum(1) > 500, .8, .22)[:, None]
		c = c + (np.array(EDGE) - c) * wear
		sky = clear(tree, points, n, rays, 9)
		return c / 255 * (.45 + .55 * np.clip(sky / .8, 0, 1))[:, None]
	return colour


tip = fine[0][fine[0][:, 0] < -58.6]
MOUTH = (tip.min(0) + tip.max(0)) / 2
uv = unwrapped({NAME: slim}, SHEET)[NAME]
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
painted(sheet, done, uv, *slim, *fine, colours(*fine))
normal = flat(*slim)[0]
middle = slim[0][slim[1]].mean(1)
pane = (normal[:, 0] > .8) & (middle[:, 2] > 90.6) & (middle[:, 0] > 36)
print('gallant: %.0f%% of the sheet used, %d triangles lit' % (100 * (done > 0).mean(), pane.sum()))
# The pane's own texels, all of them.
rows, columns = np.mgrid[:SHEET, :SHEET]
texel = np.stack([columns.ravel() + .5, SHEET - rows.ravel() - .5], 1) / SHEET
for tri in uv[pane]:
	grown = tri + (tri - tri.mean(0)) * .02
	hit = inside(texel, [tuple(p) for p in grown]).reshape(SHEET, SHEET)
	sheet[hit], done[hit] = np.array(LIT) / 255, 2
sheet = bled(sheet, done)

# ---- the file ----
# To its own frame, then level and to size; Blender's exporter writes (x, y, z) as (x, z, -y).
own = np.array([[0, -1, 0, 0], [0, 0, 1, 0], [-1, 0, 0, 0], [0, 0, 0, 1]], 'd')
stands = own @ turn('Y', PITCH) @ move((-GRIP[0], 0, -GRIP[1]))
v = at(slim[0], stands)
scale = LENGTH / np.ptp(v[:, 2])
v *= scale
# Lit as the print is, but the panel it no longer has: that as slimmed.
smooth = smooth_from(*slim, *sharp).reshape(-1, 3)
corner = slim[0][slim[1].ravel()]
redone = inside(corner[:, [0, 2]], SLASHED) & (corner[:, 1] < -2)
smooth[redone] = corner_normals(*slim).reshape(-1, 3)[redone]
smooth = smooth @ stands[:3, :3].T
print('gallant: %.3f m long, %.3f high, %.3f wide, %.4f m a unit' % (*np.ptp(v, 0)[[2, 1, 0]], scale))
print('gallant: MUZZLE %s' % np.round(at(MOUTH, stands) * scale, 4).tolist())
to_blender = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], 'd')
me = mesh_of(v @ to_blender.T, slim[1])
me.uv_layers.new(name='uv').data.foreach_set('uv', uv.ravel().astype('f'))
me.polygons.foreach_set('use_smooth', np.ones(len(slim[1]), bool))
me.normals_split_custom_set((smooth @ to_blender.T).tolist())
image = os.path.join(OUT, NAME + '.png')
with open(image, 'wb') as file:
	file.write(png(sheet, OUT))
picture = bpy.data.images.load(image)
picture.pack()
os.remove(image)
for name in (NAME, NAME + 'Lit'):
	made = bpy.data.materials.new(name)
	made.use_nodes = True
	nodes = made.node_tree.nodes
	shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
	shader.inputs['Roughness'].default_value = .6
	shader.inputs['Metallic'].default_value = 0
	node = nodes.new('ShaderNodeTexImage')
	node.image = picture
	made.node_tree.links.new(node.outputs[0], shader.inputs['Base Color'])
	me.materials.append(made)
me.polygons.foreach_set('material_index', pane.astype('i'))
for ob in list(bpy.data.objects):
	bpy.data.objects.remove(ob)
bpy.context.scene.collection.objects.link(bpy.data.objects.new(NAME, me))
path = os.path.join(OUT, 'gallant.glb')
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_yup=True)
print('gallant: %d bytes' % os.path.getsize(path))
