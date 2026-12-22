# The grove (#632): Lux Art Studios' ten stylized trees, from their Trees.blend
# (assets/private/lux_vegetation/, never committed: see assets/private.md),
# cut down to the city's tree budget and exported as one GLB of named items
# that `npm run assets` bakes and seals (tools/assets/kits.ts, sealed.ts).
#
# Run with Blender 4.2, never with the file's own scripts:
#   blender --background --disable-autoexec --factory-startup \
#     assets/private/lux_vegetation/Trees.blend \
#     --python tools/assets/blender/grove.py -- assets/private/lux_vegetation/grove.glb
#
# Each tree keeps the pack's trunk and branches and the shape of its crown:
# the crown's leaf cards are clustered, and each cluster becomes a puff, the
# cel-shaded city's own low-poly look (the cards, untextured, read as a dark
# scribble under the city's ink). Per tree, three items, each no heavier than
# the lightest tree the city drew before (`trees/spruce`: 740, 129 and 24
# triangles), so no frame can cost more:
#   <id>      the trunk and branches (less those hidden in the crown)
#             decimated, under six eighty-sided puffs;
#   <id>.mid  the same puffs twenty-sided, on a four-sided trunk;
#   <id>.far  the crown as one capped square antiprism, on a three-sided trunk.
# Colours are material colours only (no texture of the pack is used: its maps
# are Oodle-packed Unreal assets this pipeline does not open). Deterministic:
# the same file gives the same GLB.
import math
import sys

import bmesh
import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1]

# The lightest of the trees the city drew before, by stand-in.
NEAR, MID, FAR = 740, 128, 24
CLUSTERS = 6
BARK = '#6e5545'
# The pack's crowns are broad for a kerb: drawn this much narrower, their height kept.
NARROW = 0.85

# id: (source object, height in metres, leaf colour in display sRGB). The
# pack's trees stand 4.7 to 8.4 m; the city's stood 8 to 10, so they are
# brought up to that, keeping their order. One tree in the ten turns gold.
TREES = {
	'a': ('S_Tree_A', 8.4, '#9bcf5e'),
	'b': ('S_Tree_B', 9.0, '#7cbc62'),
	'c': ('S_Tree_C', 9.6, '#a8d66c'),
	'd': ('S_Tree_D', 7.6, '#86c472'),
	'e': ('S_Tree_E', 8.0, '#bcd66a'),
	'f': ('S_Tree_F', 7.0, '#6aae6e'),
	'g': ('S_Tree_G', 8.8, '#92c656'),
	'h': ('S_Tree_H', 9.8, '#aed083'),
	'i': ('S_Tree_I', 8.2, '#e6bd5c'),
	'j': ('S_Tree_J', 11.0, '#84c286'),
}


def linear(hex_colour):
	out = []
	for k in range(3):
		c = int(hex_colour[1 + 2 * k:3 + 2 * k], 16) / 255
		out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
	return (*out, 1.0)


def material(name, hex_colour):
	m = bpy.data.materials.new(name)
	m.use_nodes = True
	bsdf = m.node_tree.nodes['Principled BSDF']
	bsdf.inputs['Base Color'].default_value = linear(hex_colour)
	bsdf.inputs['Metallic'].default_value = 0
	bsdf.inputs['Roughness'].default_value = 1
	return m


def parts_of(obj):
	"""The tree's trunk triangles and its leaf cards' corners, in world space (z up)."""
	me = obj.data.copy()
	me.transform(obj.matrix_world)
	bm = bmesh.new()
	bm.from_mesh(me)
	names = [m.name.lower() if m else '' for m in me.materials]
	leaf_faces = [f for f in bm.faces if names[f.material_index].startswith('mi_leaf')]
	trunk_faces = [f for f in bm.faces if not names[f.material_index].startswith('mi_leaf')]
	trunk = []
	for f in trunk_faces:
		vs = [l.vert.co.copy() for l in f.loops]
		for i in range(1, len(vs) - 1):
			trunk.append((vs[0], vs[i], vs[i + 1]))
	leaves = [l.vert.co.copy() for f in leaf_faces for l in f.loops]
	bm.free()
	bpy.data.meshes.remove(me)
	return trunk, leaves


def decimated(tris, target):
	"""The trunk collapsed to at most `target` triangles: the ratio cut until it fits."""
	ratio = target / max(1, len(tris))
	while True:
		out = collapse(tris, ratio)
		if len(out) <= target or ratio < 0.01:
			return out
		ratio *= 0.85 * target / len(out)


def collapse(tris, ratio):
	"""The trunk collapsed by Blender's decimate at `ratio`."""
	me = bpy.data.meshes.new('tmp')
	bm = bmesh.new()
	for t in tris:
		vs = [bm.verts.new(v) for v in t]
		bm.faces.new(vs)
	bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
	bm.to_mesh(me)
	bm.free()
	obj = bpy.data.objects.new('tmp', me)
	bpy.context.scene.collection.objects.link(obj)
	if ratio < 1:
		mod = obj.modifiers.new('d', 'DECIMATE')
		mod.decimate_type = 'COLLAPSE'
		mod.ratio = ratio
		mod.use_collapse_triangulate = True
	dg = bpy.context.evaluated_depsgraph_get()
	ev = obj.evaluated_get(dg)
	m2 = ev.to_mesh()
	out = []
	for p in m2.polygons:
		vs = [m2.vertices[i].co.copy() for i in p.vertices]
		for i in range(1, len(vs) - 1):
			out.append((vs[0], vs[i], vs[i + 1]))
	ev.to_mesh_clear()
	bpy.data.objects.remove(obj)
	bpy.data.meshes.remove(me)
	return out


def kmeans(points, k):
	"""Deterministic: seeds by farthest point from the highest, ten rounds."""
	seeds = [max(points, key=lambda p: (p.z, p.x, p.y))]
	while len(seeds) < k:
		seeds.append(max(points, key=lambda p: min((p - s).length for s in seeds)))
	for _ in range(10):
		groups = [[] for _ in seeds]
		for p in points:
			groups[min(range(len(seeds)), key=lambda i: (p - seeds[i]).length)].append(p)
		seeds = [sum(g, Vector()) / len(g) if g else s for g, s in zip(groups, seeds)]
	return [g for g in groups if g]


def ellipsoid(points, shrink=0.8, floor=0.6):
	c = sum(points, Vector()) / len(points)
	r = Vector(
		tuple(max(floor, shrink * max(abs(p[k] - c[k]) for p in points)) for k in range(3))
	)
	return c, r


def ico(centre, radii, subdivisions=1):
	bm = bmesh.new()
	bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
	tris = []
	for f in bm.faces:
		tris.append(
			tuple(
				Vector((centre.x + v.co.x * radii.x, centre.y + v.co.y * radii.y, centre.z + v.co.z * radii.z))
				for v in (l.vert for l in f.loops)
			)
		)
	bm.free()
	return tris


def capped_antiprism(centre, radii):
	"""A square antiprism with a pyramid on each end: 16 triangles."""
	top = centre + Vector((0, 0, radii.z))
	bottom = centre - Vector((0, 0, radii.z))
	h = radii.z * 0.35

	def ring(z, turn):
		return [
			centre
			+ Vector(
				(
					radii.x * math.cos(turn + i * math.pi / 2),
					radii.y * math.sin(turn + i * math.pi / 2),
					z,
				)
			)
			for i in range(4)
		]

	up, down = ring(h, 0), ring(-h, math.pi / 4)
	tris = []
	for i in range(4):
		j = (i + 1) % 4
		tris.append((top, up[j], up[i]))
		tris.append((bottom, down[i], down[j]))
		tris.append((up[i], up[j], down[i]))
		tris.append((up[j], down[j], down[i]))
	return tris


def prism(base, top, radius, sides):
	"""A trunk's sides, no caps: 2 x sides triangles, tapering to 0.6 of its foot."""
	lo = [base + Vector((radius * math.cos(2 * math.pi * i / sides), radius * math.sin(2 * math.pi * i / sides), 0)) for i in range(sides)]
	hi = [top + Vector((0.6 * radius * math.cos(2 * math.pi * i / sides), 0.6 * radius * math.sin(2 * math.pi * i / sides), 0)) for i in range(sides)]
	tris = []
	for i in range(sides):
		j = (i + 1) % sides
		tris.append((lo[i], lo[j], hi[j]))
		tris.append((lo[i], hi[j], hi[i]))
	return tris


def build(name, faces, mats):
	"""A mesh object of (material index, corners) triangles: 0 the leaves, 1 the bark."""
	me = bpy.data.meshes.new(name)
	bm = bmesh.new()
	for mi, corners in faces:
		try:
			f = bm.faces.new([bm.verts.new(co) for co in corners])
		except ValueError:
			continue
		f.material_index = mi
	bm.to_mesh(me)
	bm.free()
	for m in mats:
		me.materials.append(m)
	obj = bpy.data.objects.new(name, me)
	return obj


def triangles(obj):
	return sum(len(p.vertices) - 2 for p in obj.data.polygons)


bark = material('bark', BARK)
made = []
for tid, (source, height, leaf_hex) in TREES.items():
	trunk, leaves = parts_of(bpy.data.objects[source])
	tverts = [v for t in trunk for v in t]
	allv = tverts + leaves
	z0 = min(v.z for v in tverts)
	foot = [v for v in tverts if v.z < z0 + 0.25]
	fx = sum(v.x for v in foot) / len(foot)
	fy = sum(v.y for v in foot) / len(foot)
	s = height / (max(v.z for v in allv) - z0)
	origin = Vector((fx, fy, z0))

	def place(v):
		d = (v - origin) * s
		return Vector((d.x * NARROW, d.y * NARROW, d.z))

	trunk = [tuple(place(v) for v in t) for t in trunk]
	points = [place(v) for v in leaves]
	foot_r = max(0.12, sum((Vector((v.x, v.y, 0)) - Vector((fx, fy, 0))).length for v in foot) / len(foot) * s)
	leaf = material(f'leaf {tid}', leaf_hex)
	mats = [leaf, bark]

	# The crown's shape, from every leaf card: a puff per cluster of them.
	crown = min(p.z for p in points)
	whole_c, whole_r = ellipsoid(points, shrink=0.75)
	puffs = [ellipsoid(group) for group in kmeans(points, CLUSTERS)]
	trunk_top = Vector((whole_c.x, whole_c.y, crown + 0.3 * (whole_c.z - crown)))

	# Near: the trunk, less the branches hidden in the puffs, decimated; the puffs eighty-sided.
	def hidden(t):
		m = sum(t, Vector()) / 3
		return any(
			sum(((m[k] - c[k]) / r[k]) ** 2 for k in range(3)) < 0.9 for c, r in puffs
		)

	shown = [t for t in trunk if not hidden(t)]
	faces = [(1, t) for t in decimated(shown, NEAR - 80 * len(puffs))]
	for c, r in puffs:
		faces += [(0, t) for t in ico(c, r, 2)]
	near = build(tid, faces, mats)

	# Mid: the same puffs twenty-sided, on a four-sided trunk.
	faces = []
	for c, r in puffs:
		faces += [(0, t) for t in ico(c, r)]
	faces += [(1, t) for t in prism(Vector(), trunk_top, foot_r, 4)]
	mid_obj = build(f'{tid}.mid', faces, mats)

	# Far: one capped antiprism on a three-sided trunk.
	faces = [(0, t) for t in capped_antiprism(whole_c, whole_r)]
	faces += [(1, t) for t in prism(Vector(), trunk_top, foot_r, 3)]
	far_obj = build(f'{tid}.far', faces, mats)

	for obj, cap in ((near, NEAR), (mid_obj, MID), (far_obj, FAR)):
		n = triangles(obj)
		print(f'grove: {obj.name} {n} triangles (cap {cap})')
		assert n <= cap, f'{obj.name}: {n} triangles, over {cap}'
		made.append(obj)

keep = {o.name for o in made}
for o in list(bpy.data.objects):
	if o.name not in keep:
		bpy.data.objects.remove(o)
for obj in made:
	bpy.context.scene.collection.objects.link(obj)
	obj.select_set(True)
bpy.ops.export_scene.gltf(
	filepath=OUT,
	export_format='GLB',
	use_selection=True,
	export_yup=True,
	export_texcoords=False,
	export_normals=False,
	export_materials='EXPORT',
	export_animations=False,
	export_extras=False,
)
print('grove: wrote', OUT)
