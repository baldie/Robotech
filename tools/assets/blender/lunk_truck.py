# Lunk's truck (#3151): RGriffin65's "ATT-30 Scout Utility" (Thingiverse,
# CC BY-SA 4.0; CREDITS.md), the open-bed file, a solid for a 3D printer with no
# colour, cut down to one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md):
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/lunk_truck.py -- <ATT-30_Truck.stl> <out dir>
#
# What it does:
#  - **Slims it.** The print is one body with thousands of slivers, which a
#    decimator tears. So it is skinned again first, finely, then slimmed.
#  - **Cuts the tailgate free**: the bed's sloping back wall, over the bed's floor
#    and between its side walls. Both cuts are closed. It turns on its lower outer
#    edge, and the exhausts are lowered a hand's breadth so that it clears them.
#  - **Loads the bed** with a few things of our own, so there is something to sell.
#  - **Paints it.** Olive, as in the show, gone pale in the sun: dust on
#    whatever faces up and low down, rust at the edges and in patches.
# The print's frame: x to the tail, z up. The file's: metres, y = 0 the ground, the
# tail +z, the truck's middle at 0. `Tailgate` is a node of its own, on its hinge.
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
# Its width (Canon.md, a fan figure): all the rest follows.
WIDTH = 1.8
TRIANGLES = 12000
SHEET = 768
VOXEL = 0.05

# ---- measured off the print ----
# The bed: its floor, half its width inside, and the line its back wall's outside lies on.
FLOOR, INSIDE = 5.25, 4.3
HINGE = (13.64, 5.25)
WALL = 0.916
# How far the exhausts go down, to be clear of the tailgate.
LOWER = 0.55
WHEELS = ((-6.75, 2.93), (6.45, 2.93))

# sRGB. Olive is the show's (its frames are dark; this is it by day, faded). taste:materials, a guess.
OLIVE, DARK, BLACK, STEEL, CANVAS, LAMP, WOOD, KHAKI, BLUE, RED = (
	(142, 144, 94), (88, 92, 64), (66, 62, 57), (112, 108, 100), (122, 104, 74), (226, 222, 196), (150, 118, 76), (146, 134, 92), (64, 116, 178), (150, 38, 30))
DUST, RUST = (190, 166, 124), (124, 66, 36)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def thing(name, me):
	ob = bpy.data.objects.new(name, me)
	scene.collection.objects.link(ob)
	return ob


def applied(ob):
	me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
	ob.modifiers.clear()
	ob.data = me
	return ob


def block(lo, hi):
	bm = bmesh.new()
	bmesh.ops.create_cube(bm, size=1)
	lo, hi = Vector(lo), Vector(hi)
	bm.transform(Matrix.Translation((lo + hi) / 2) @ Matrix.Diagonal((*(hi - lo), 1)))
	me = bpy.data.meshes.new('block')
	bm.to_mesh(me)
	bm.free()
	return thing('block', me)


def cut(ob, by, how):
	mod = ob.modifiers.new('cut', 'BOOLEAN')
	mod.operation, mod.object, mod.solver = how, by, 'MANIFOLD'
	applied(ob)
	bpy.data.objects.remove(by)
	return ob


def slimmed(ob, count):
	ob.data.calc_loop_triangles()
	mod = ob.modifiers.new('slim', 'DECIMATE')
	mod.ratio, mod.use_collapse_triangulate = min(1, count / len(ob.data.loop_triangles)), True
	applied(ob)
	# A sliver slimmed to nothing leaves a slit: shut it.
	bm = bmesh.new()
	bm.from_mesh(ob.data)
	bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
	bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
	bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
	print('truck: %s, %d edges open' % (ob.name, sum(e.is_boundary for e in bm.edges)))
	bm.to_mesh(ob.data)
	bm.free()
	return ob


def points(me):
	v = np.empty(len(me.vertices) * 3, 'f')
	me.vertices.foreach_get('co', v)
	return v.reshape(-1, 3)


# ---- read, and skin again ----
raw = np.fromfile(SRC, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), offset=84)['v']
corner, index = np.unique(raw.reshape(-1, 3), axis=0, return_inverse=True)
me = bpy.data.meshes.new('print')
me.from_pydata(corner.tolist(), [], index.reshape(-1, 3).tolist())
body = thing('Truck', me)
span = corner.max(0) - corner.min(0)
scale = WIDTH / span[1]
print('truck: %.3f m long, %.3f wide, %.3f high' % tuple(span * scale))
mod = body.modifiers.new('skin', 'REMESH')
mod.mode, mod.voxel_size = 'VOXEL', VOXEL
applied(body)
# Hollows shut up inside it are seen by nobody.
bm = bmesh.new()
bm.from_mesh(body.data)
left, hollow = set(bm.verts), []
while left:
	stack, lump = [left.pop()], []
	while stack:
		v = stack.pop()
		lump.append(v)
		for e in v.link_edges:
			o = e.other_vert(v)
			if o in left:
				left.remove(o)
				stack.append(o)
	faces = {f for v in lump for f in v.link_faces}
	volume = sum(f.calc_center_median().dot(f.normal) * f.calc_area() for f in faces) / 3
	if volume < .05:
		hollow += lump
bmesh.ops.delete(bm, geom=hollow, context='VERTS')
bm.to_mesh(body.data)
bm.free()

# ---- the exhausts down, and the tailgate free ----
v = points(body.data)
out = (v[:, 0] > 12.9) & (abs(v[:, 1]) < .95) & (v[:, 2] < HINGE[1] + (v[:, 0] - HINGE[0]) * WALL - .08)
v[out, 2] -= LOWER
body.data.vertices.foreach_set('co', v.ravel())
body.data.update()
gate = thing('Tailgate', body.data.copy())
cut(gate, block((12, -INSIDE + .07, FLOOR + .07), (17, INSIDE - .07, 9)), 'INTERSECT')
cut(body, block((12, -INSIDE - .02, FLOOR + .02), (17, INSIDE + .02, 9)), 'DIFFERENCE')
# What the exhausts leave standing in the tailgate's way.
cut(body, block((HINGE[0] + .04, -INSIDE, FLOOR - .17), (17, INSIDE, 9)), 'DIFFERENCE')
slimmed(body, TRIANGLES)
# The wall is a plain slab: wrapped tight, it is shut and all but flat.
bm = bmesh.new()
bm.from_mesh(gate.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < HINGE[1] + (v.co.x - HINGE[0]) * WALL - .08], context='VERTS')
wrap = bmesh.ops.convex_hull(bm, input=bm.verts)
bmesh.ops.delete(bm, geom=list({v for v in wrap['geom_interior'] + wrap['geom_unused'] if isinstance(v, bmesh.types.BMVert)}), context='VERTS')
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in set(wrap['geom'])], context='FACES')
bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(6), verts=bm.verts, edges=bm.edges)
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(gate.data)
bm.free()


# ---- what is in the back, print units: (what, where its middle is, ...) ----
goods = []


def add(bm, color, bevel=.07):
	if bevel:
		bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', profile=.5)
	me = bpy.data.meshes.new('goods')
	bm.to_mesh(me)
	bm.free()
	goods.append((thing('goods', me), color))


def crate(x, y, z, size, turn=0, color=WOOD, slats=0, lid=None):
	"""A box standing on `z`, with battens round it, or a lid and two straps."""
	at = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')
	sx, sy, sz = size

	def part(lo, hi, c, bevel=.07):
		bm = bmesh.new()
		bmesh.ops.create_cube(bm, size=1)
		lo, hi = Vector(lo), Vector(hi)
		bm.transform(at @ Matrix.Translation((lo + hi) / 2) @ Matrix.Diagonal((*(hi - lo), 1)))
		add(bm, c, bevel)
	part((-sx / 2, -sy / 2, 0), (sx / 2, sy / 2, sz), color)
	if slats:
		for k in range(slats):
			h = (k + .5) * sz / slats
			part((-sx / 2 - .07, -sy / 2 - .07, h - .17), (sx / 2 + .07, sy / 2 + .07, h + .17), color, .03)
	if lid:
		part((-sx / 2 - .08, -sy / 2 - .08, sz - .45), (sx / 2 + .08, sy / 2 + .08, sz + .06), color)
		for s in (-1, 1):
			part((-sx / 2 - .13, s * sy * .28 - .16, -.0), (sx / 2 + .13, s * sy * .28 + .16, sz + .12), lid, .03)


def tube(x, y, z, radius, length, axis, color, sides=12):
	bm = bmesh.new()
	bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=radius, radius2=radius, depth=length)
	bm.transform(Matrix.Translation((x, y, z)) @ (Matrix.Rotation(math.pi / 2, 4, 'X') if axis == 'y' else Matrix.Identity(4)))
	add(bm, color, 0)


def can(x, y, z, turn, color):
	"""A jerrycan: its body, a pressed cross each side, a handle and a cap."""
	at = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z')

	def part(lo, hi, c, roll=0, bevel=.05):
		bm = bmesh.new()
		bmesh.ops.create_cube(bm, size=1)
		lo, hi = Vector(lo), Vector(hi)
		bm.transform(at @ Matrix.Translation((lo + hi) / 2) @ Matrix.Rotation(roll, 4, 'X') @ Matrix.Diagonal((*(hi - lo), 1)))
		add(bm, c, bevel)
	part((-.55, -1.15, 0), (.55, 1.15, 2.75), color, 0, .2)
	for roll in (.72, -.72):
		part((-.61, -1.15, 1.18), (.61, 1.15, 1.42), color, roll, .03)
	part((-.12, -.75, 3.0), (.12, .45, 3.18), color)
	for y0 in (-.75, .25):
		part((-.12, y0, 2.7), (.12, y0 + .2, 3.05), color, 0, 0)
	part((-.3, .6, 2.7), (.3, 1.1, 3.05), BLACK)


HUMP = 6.15
crate(4.6, -2.05, HUMP, (3.0, 3.7, 2.7), 3, WOOD, slats=3)
crate(4.5, 2.15, HUMP, (2.9, 3.6, 1.45), -2, KHAKI, lid=BLACK)
crate(4.7, 2.0, HUMP + 1.55, (2.3, 3.1, 1.3), 6, OLIVE, lid=BLACK)
for k, (y, c) in enumerate(((-3.0, OLIVE), (-.45, RED), (2.1, KHAKI))):
	can(7.35 + .12 * (k % 2), y, HUMP, (4, -5, 2)[k], c)
tube(8.95, .1, HUMP + .72, .72, 7.6, 'y', CANVAS)
for y in (-2.3, 2.4):
	tube(8.95, y, HUMP + .72, .78, .3, 'y', BLACK)
crate(11.45, -2.6, FLOOR, (1.6, 2.6, 1.9), -3, WOOD, slats=2)
crate(11.4, .55, FLOOR, (1.5, 2.6, 1.35), 2, OLIVE, lid=BLACK)
for y in (2.55, 3.55):
	tube(11.5, y, FLOOR + 1.05, .42, 2.1, 'z', STEEL, 10)
	tube(11.5, y, FLOOR + 1.35, .46, .5, 'z', BLUE, 10)

# ---- one sheet for the lot ----
own = {'goods': 0, 'body': 1, 'gate': 2}
colors = []
for ob, name in [(o, 'goods') for o, _ in goods] + [(body, 'body'), (gate, 'gate')]:
	me = ob.data
	me.attributes.new('part', 'INT', 'FACE').data.foreach_set('value', np.full(len(me.polygons), own[name], 'i'))
for ob, color in goods:
	ob.data.attributes.new('tint', 'FLOAT_VECTOR', 'FACE').data.foreach_set('vector', np.tile(np.array(color, 'f') / 255, len(ob.data.polygons)))
print('truck: %d triangles of goods' % sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o, _ in goods))
# The gate waits well away, so its cut faces are not painted as if they were in the dark.
AWAY = 40
gate.location.x = AWAY
bpy.context.view_layer.update()
for ob in scene.objects:
	ob.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
bpy.ops.object.join()
whole = bpy.context.view_layer.objects.active
mod = whole.modifiers.new('t', 'TRIANGULATE')
applied(whole)
whole.data.polygons.foreach_set('use_smooth', np.ones(len(whole.data.polygons), bool))
whole.data.set_sharp_from_angle(angle=math.radians(32))
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(rotate=True, margin=.0015)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- what each texel is: where, which way it looks, how much sky it sees, how near an edge ----
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.seed = 3151
scene.render.bake.margin = 4
mat = bpy.data.materials.new('bake')
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
whole.data.materials.clear()
whole.data.materials.append(mat)
whole.data.polygons.foreach_set('material_index', np.zeros(len(whole.data.polygons), 'i'))
glow = nodes.new('ShaderNodeEmission')
links.new(glow.outputs[0], next(n for n in nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
picture = nodes.new('ShaderNodeTexImage')
nodes.active = picture


def baked(source, samples=1):
	img = bpy.data.images.new('b', SHEET, SHEET, alpha=True, float_buffer=True)
	img.colorspace_settings.name = 'Non-Color'
	picture.image = img
	scene.cycles.samples = samples
	links.new(source, glow.inputs['Color'])
	bpy.ops.object.bake(type='EMIT', use_clear=True)
	a = np.empty(SHEET * SHEET * 4, 'f')
	img.pixels.foreach_get(a)
	return a.reshape(-1, 4)


geometry = nodes.new('ShaderNodeNewGeometry')
where = baked(geometry.outputs['Position'])
filled = where[:, 3] > 0
where = where[:, :3]
looks = baked(geometry.outputs['Normal'])[:, :3]
ao = nodes.new('ShaderNodeAmbientOcclusion')
ao.inputs['Distance'].default_value = 3
ao.samples = 8
sky = baked(ao.outputs['AO'], 24)[:, 0]
bevel = nodes.new('ShaderNodeBevel')
bevel.samples = 8
bevel.inputs['Radius'].default_value = .16
dot = nodes.new('ShaderNodeVectorMath')
dot.operation = 'DOT_PRODUCT'
links.new(bevel.outputs[0], dot.inputs[0])
links.new(geometry.outputs['Normal'], dot.inputs[1])
edge = 1 - baked(dot.outputs['Value'], 16)[:, 0]
kind = nodes.new('ShaderNodeAttribute')
kind.attribute_name = 'part'
part = np.round(baked(kind.outputs['Fac'])[:, 0]).astype(int)
tint = nodes.new('ShaderNodeAttribute')
tint.attribute_name = 'tint'
tint = baked(tint.outputs['Vector'])[:, :3]
where[part == 2, 0] -= AWAY


# ---- paint ----
def noise(p, size, seed):
	"""Smooth noise, 0..1, `size` print units across."""
	q = p / size
	i = np.floor(q).astype('i8')
	f = q - i
	f = f * f * (3 - 2 * f)

	def at(dx, dy, dz):
		h = ((i[:, 0] + dx) * 374761393 + (i[:, 1] + dy) * 668265263 + (i[:, 2] + dz) * 2147483647 + seed * 1274126177) & 0xffffffff
		h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
		return ((h ^ (h >> 16)) & 0xffff) / 65535
	r = 0
	for dx in (0, 1):
		for dy in (0, 1):
			for dz in (0, 1):
				r = r + at(dx, dy, dz) * abs(1 - dx - f[:, 0]) * abs(1 - dy - f[:, 1]) * abs(1 - dz - f[:, 2])
	return r


def step(a, b, x):
	t = np.clip((x - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)


x, y, z = where.T
side = abs(y)
paint = np.tile(np.array(OLIVE, 'f') / 255, (len(x), 1))
bare = np.zeros(len(x))


def color(mask, c, metal=0):
	paint[mask] = np.array(c, 'f') / 255
	bare[mask] = metal


hull = part == 1
color(hull & (z < 3.3), DARK)
for wx, wz in WHEELS:
	r = np.hypot(x - wx, z - wz)
	color(hull & (side > 2.7) & (r < 3.02) & (z < 5.9), BLACK, -1)
	color(hull & (side > 4.4) & (r < 1.72), DARK)
# The roll bar, the cab's inside and its two seats.
color(hull & (z > 9.55) & (x > -8.6), DARK)
cab = hull & (x > -8.9) & (x < -1.0) & (side < 3.9) & (z < 9.4)
color(cab, DARK)
color(cab & (x > -6.2) & (side > .55) & (side < 3.3) & (z > 5.6), CANVAS, -1)
color(hull & (x < -13.6) & (abs(side - 4.4) < .62) & (abs(z - 7.65) < .62), LAMP, -1)
color(hull & (x > 12.9) & (side < 1.0) & (z < 5.12), STEEL, 1)
# The bed's floor and walls, scuffed.
bed = (part > 0) & (x > .7) & (x < 14) & (side < 4.4) & (z > 5.1) & (z < 6.9) & (looks[:, 2] > -.1)
color(bed, (104, 104, 74), .35)
loose = part == 0
paint[loose] = tint[loose]
bare[loose] = -.6

broad, mid, fine = noise(where, 3.1, 1), noise(where, .9, 2), noise(where, .28, 3)
up = np.clip(looks[:, 2], 0, 1)
# Bleached in blotches, most on top.
paint = paint * (.88 + .2 * mid)[:, None]
pale = (.16 + .26 * up) * (.5 + broad)
pale[paint.max(1) < .3] *= .4
paint = paint + (np.array((186, 180, 146), 'f') / 255 - paint) * pale[:, None]
# Rust: along worn edges, and in patches low down.
low = 1 - step(1.5, 6.5, z)
worn = step(.04, .2, edge) * step(.42, .68, .55 * mid + .45 * fine) * .8
patch = step(.70 - .1 * low, .82 - .1 * low, .6 * mid + .25 * broad + .15 * fine)
rust = np.clip(np.maximum(worn, patch * .8) * (bare > -.5) + np.maximum(bare, 0) * step(.4, .7, mid) * .7, 0, 1)
paint = paint + (np.array(RUST, 'f') / 255 * (.75 + .5 * fine)[:, None] - paint) * rust[:, None]
# Dust: lying on whatever looks up, thick in the corners, and thrown up from the road.
dust = np.clip(up ** 2 * (.22 + .5 * step(.35, .75, .6 * broad + .4 * mid)) + .5 * low ** 2 * (.5 + .6 * mid) + .3 * up * (1 - sky), 0, .72)
paint = paint + (np.array(DUST, 'f') / 255 - paint) * dust[:, None]
paint *= (.62 + .38 * step(.05, .7, sky))[:, None]
paint[~filled] = np.array(OLIVE, 'f') / 255 * .8
sheet = np.ones((SHEET * SHEET, 4), 'f')
sheet[:, :3] = np.clip(paint, 0, 1)
img = bpy.data.images.new('LunkTruck', SHEET, SHEET, alpha=False)
img.pixels.foreach_set(sheet.ravel())
img.filepath_raw = os.path.join(OUT, 'sheet.png')
img.file_format = 'PNG'
img.save()

# ---- the file ----
done = bpy.data.materials.new('LunkTruck')
done.use_nodes = True
shader = next(n for n in done.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
shader.inputs['Roughness'].default_value = .9
shader.inputs['Metallic'].default_value = 0
sheet_node = done.node_tree.nodes.new('ShaderNodeTexImage')
sheet_node.image = img
done.node_tree.links.new(sheet_node.outputs[0], shader.inputs['Base Color'])
whole.data.materials.clear()
whole.data.materials.append(done)
which = np.empty(len(whole.data.polygons), 'i')
whole.data.attributes['part'].data.foreach_get('value', which)


def taken(name, keep, origin):
	"""The faces `keep` marks as an object of their own, `origin` (print x, z) its own middle."""
	me = whole.data.copy()
	bm = bmesh.new()
	bm.from_mesh(me)
	bm.faces.ensure_lookup_table()
	bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~keep)], context='FACES')
	# The print's (x, y, z) is Blender's (y, -x, z) here, which its exporter writes as (y, z, x).
	turn = Matrix(((0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
	bm.transform(Matrix.Scale(scale, 4) @ turn @ Matrix.Translation((-origin[0], 0, -origin[1])))
	bm.to_mesh(me)
	bm.free()
	for a in ('part', 'tint'):
		me.attributes.remove(me.attributes[a])
	ob = thing(name, me)
	print('truck: %s, %d triangles, %d edges open' % (name, len(me.polygons), open_edges(me)))
	return ob


def open_edges(me):
	bm = bmesh.new()
	bm.from_mesh(me)
	n = sum(e.is_boundary for e in bm.edges)
	bm.free()
	return n


ground = corner[:, 2].min()
middle = (corner[:, 0].max() + corner[:, 0].min()) / 2
truck = taken('Truck', which < 2, (middle, ground))
hung = taken('Tailgate', which == 2, (HINGE[0] + AWAY, HINGE[1]))
hung.location = Vector((0, -(HINGE[0] - middle) * scale, (HINGE[1] - ground) * scale))
print('truck: hinge at %.4f behind the middle, %.4f up' % (-hung.location.y, hung.location.z))
bpy.data.objects.remove(whole)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'truck.glb'), export_format='GLB', export_animations=False, export_yup=True, export_attributes=False)
print('truck: %d bytes' % os.path.getsize(os.path.join(OUT, 'truck.glb')))
