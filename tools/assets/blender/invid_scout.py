# The Invid Scout (#3119): jaimezegpi's "INVID - Robotech version" (Thingiverse,
# CC BY 4.0; CREDITS.md), a plate of loose pieces for a 3D printer, put together
# and cut down to one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md):
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/invid_scout.py -- <invid-print-parts-v2.stl> <out dir>
#
# What it does:
#  - **Takes the pieces off the plate.** Every raft and strut is loose
#    from the pieces, so only the pieces named in PIECES are read. The two guns
#    are pieces of their own and are not among them.
#  - **Closes them.** Each piece is hollow with holes to drain it. The holes, the
#    pins' and the guns' are plugged, and nothing inside is kept.
#  - **Puts it together** by its own pegs, sockets and hinges (FITS were found by
#    sliding each piece's faces against the other's until they lay flush).
#  - **Joints.** A joint a moving piece, every corner held by one joint. A
#    hinge's own x is its pin. The left side is made and the right is its mirror.
#  - **The eye** is a mesh and a material of its own, on its own joint.
#  - **Paint.** The print has none: flat colours, darker in the creases, on one
#    small sheet. Normals come from the full piece, so slimming leaves no facets.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
NAME = 'InvidScout'
# Its height (Canon.md, official).
HEIGHT = 2.5
TRIANGLES = 9770

# ---- the pieces, by their triangles in the file and which side of the plate ----
# name: (triangles, side of x = 0, share of the budget per area)
PIECES = {
	'shell': (121920, 0, 2.0),
	'body': (150405, 0, 2.1),
	'eye': (20432, 0, 1.6),
	'engine': (16246, 0, 0.8),
	'arm': (40752, 1, 1.15),
	'claw': (64892, 1, 1.7),
	'pad': (10874, 1, 1.5),
	'thumb': (18036, 1, 0.7),
	'thigh': (3552, 1, .9),
	'link': (878, 1, .8),
	'shin': (43978, 1, 1),
	'plate': (23340, 1, 0.5),
	'thruster': (31670, 1, 0.55),
	'foot': (38456, 1, 1),
}
# Holes to plug: (a point on the hole's axis, the axis, radius, how far along it), print units.
PLUGS = {
	# The guns' pegs.
	'shell': [((s * 13.84, 0, 31.18), (0, 1, 0), 1.0, 2.2) for s in (1, -1)],
	'thigh': [((20, 16.34, 8.05), (1, 0, 0), 1.35, 4)],
	'shin': [((36.5, 15.47, 40.34), (1, 0, 0), 1.35, 7)],
	'link': [((26.7, 13.585, 15.58), (1, 0, 0), 1.35, 3), ((26.7, 14.55, 9.61), (1, 0, 0), 1.35, 3)],
	'thruster': [((52.45, 23.55, 6), (0, 0, 1), 1.1, 2), ((45.3, 26.7, 6), (0, 0, 1), 1.1, 2), ((48.75, 20.4, 6), (0, 0, 1), 1.1, 2)],
	'foot': [((12, 26, 30), (0, .87, .5), 1.2, 1.6), ((12, 19, 30.1), (0, 1, 0), 1.2, 1.6), ((12, 28.5, 17.4), (0, .97, .2), 1.2, 1.6)],
	'arm': [((29.15, -21, 19.26), (0, .8, .6), 1.1, 2), ((28.15, -24.9, 9.8), (0, -.6, -.8), 1.1, 2)],
	'claw': [((49.1, -17.5, 39.85), (0, .94, .35), 1.1, 2)],
}
# The round housing the eye sits in: the body's faces this near it are silver, so it is seen in shade.
HOUSING = 3.7
# What it is slimmed to by itself, in triangles, so it stays round (#3226).
HOUSING_TRIANGLES = 440
# Balls: a corner this near the middle is joint grey, not shell red.
BALLS = {'arm': ((25.16, -19.23, 27.28), 4.6), 'claw': ((43.72, -14.06, 44.95), 3.6), 'thigh': ((13.56, 6.69, 15.35), 4.05)}

# ---- how the pieces fit, each in the frame of the piece it sits on ----
# A piece turned about x: (its own middle x, the other's, 1 or -1 for facing about,
# the point (y, z) it turns on, degrees, where that point lands (y, z)).
FITS = {
	'pad': {'sx': 23.645, 'tx': 43.67, 'face': -1, 'my': -21.717, 'mz': 21.031, 'rot': 33.175, 'y': -22.88, 'z': 21.406},
	'plate': {'sx': 50.18, 'tx': 36.5, 'face': 1, 'my': -0.151, 'mz': 17.537, 'rot': 137.101, 'y': 12.032, 'z': 17.691},
	'thumb': {'sx': 15.165, 'tx': 43.67, 'face': -1, 'my': 27.4, 'mz': 9.6, 'rot': 252.361, 'y': -8.425, 'z': 15.532},
	'thruster': {'sx': 46.93, 'tx': 50.18, 'face': -1, 'my': -14.7, 'mz': 14.3, 'rot': 20.313, 'y': -0.594, 'z': 13.427},
	'engine': {'sx': 0, 'tx': 0, 'face': 1, 'my': 8.0, 'mz': 12.0, 'rot': 331.695, 'y': -11.381, 'z': 8.13},
	'eye': {'sx': 0, 'tx': 0, 'face': 1, 'my': -14.2, 'mz': 7.55, 'rot': 71.2, 'y': -26.31, 'z': 7.24},
	'foot': {'sx': 12.04, 'tx': 36.5, 'face': 1, 'my': 23.0, 'mz': 28.0, 'rot': 303.45, 'y': 0.558, 'z': 10.62},
}
# The body hangs under the shell upside down to how it was printed.
BODY_TURN, BODY_AT = -166.3, (0, -38.18, 45.47)
# Joints as printed.
SHOULDER, ELBOW_ARM, ELBOW_CLAW = (25.16, -19.23, 27.28), (26.44, -19.59, 7.98), (43.72, -14.06, 44.95)
SOCKET_ARM, SOCKET_LEG = (6.73, -20.75, 12.99), (5.92, -18.14, 25.31)
# The middle of the ball the eye's lens is a cap of, as printed.
EYE = (0, -13.16, 7.55)
HIP, HIP_PIN = (13.56, 6.69, 15.35), (19.98, 16.34, 8.05)
LINK_TOP, LINK_FOOT = (26.705, 13.585, 15.58), (26.705, 14.55, 9.61)
KNEE, ANKLE = (36.5, 15.47, 40.34), (36.5, 2.0, 12.0)
THUMB_SEAT = (43.67, -9.3, 15.0)

# ---- how it stands: the pose it is bound in (degrees) ----
POSE = {
	# Like a crab's (#3176): each elbow high and out past the shell, the claw slanting
	# down and in from it, its pad out ahead and to the side, so its thumb points at the other's (#3226).
	'arm': ((.97, .22, .14), (-.20, -.12, 1)),
	'claw': ((-.40, -.83, .40), (.90, -.15, .42)),
	# Folded like a Z on flat feet (#3186): the thigh back and down to the knee, the shin
	# lying forward from it, the toe's tip and the whole heel on the ground. The hips let the
	# thigh turn out by `yaw` but not tip sideways: its top lies flat under the shell (#3226).
	# The shin and the foot point out by `toes`, the same, so the knee's pins sit true.
	'yaw': 15, 'toes': 15, 'thigh': -25, 'link': 0, 'shin': -30, 'foot': -4.66,
}

RED, DEEP, SALMON, GREY, JOINT, DARK, LENS, SILVER = range(8)
# sRGB. The first is the shell's cherry red (Canon.md). Salmon claws are David's word
# (#3176), painted brighter than it looks: the game's bands deepen it. Grey feet, heel and toe (#3186), and silver thumbs are the listing's.
COLORS = [(184, 20, 38), (122, 14, 28), (255, 166, 130), (132, 136, 144), (70, 72, 80), (44, 42, 50), (255, 52, 40), (178, 182, 190)]
PAINT = {'shell': RED, 'body': DEEP, 'eye': LENS, 'engine': DEEP, 'arm': RED, 'claw': RED, 'pad': SALMON, 'thumb': SILVER,
	'thigh': RED, 'link': JOINT, 'shin': RED, 'plate': DEEP, 'thruster': GREY, 'foot': GREY}
SWATCH, ROWS = 32, 64


# ---- turning and placing ----
def turn(axis, degrees):
	return np.array(Matrix.Rotation(math.radians(degrees), 4, axis), 'd')


def move(p):
	m = np.eye(4)
	m[:3, 3] = p
	return m


def on(rot, own, there):
	"""Turned by `rot`, its own point `own` landing on `there`."""
	return move(there) @ rot @ move(-np.array(own, 'd'))


def at(v, m):
	return np.asarray(v, 'd') @ m[:3, :3].T + m[:3, 3]


def unit(v):
	v = np.array(v, 'd')
	return v / np.linalg.norm(v)


def aim(a, b, to_a, to_b):
	"""The turn that takes direction `a` to `to_a`, and `b` as near `to_b` as it goes."""
	def basis(x, y):
		x = unit(x)
		y = unit(np.array(y) - np.dot(y, x) * x)
		return np.stack([x, y, np.cross(x, y)], 1)
	m = np.eye(4)
	m[:3, :3] = basis(to_a, to_b) @ basis(a, b).T
	return m


def fit(name):
	f = FITS[name]
	about = np.diag([f['face'], f['face'], 1., 1.])
	return move((f['tx'], f['y'], f['z'])) @ turn('X', f['rot']) @ move((0, -f['my'], -f['mz'])) @ about @ move((-f['sx'], 0, 0))


# ---- meshes ----
def mesh_of(v, f):
	me = bpy.data.meshes.new('m')
	me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist())
	return me


def arrays(me):
	me.calc_loop_triangles()
	v = np.empty(len(me.vertices) * 3, 'f')
	me.vertices.foreach_get('co', v)
	t = np.empty(len(me.loop_triangles) * 3, 'i')
	me.loop_triangles.foreach_get('vertices', t)
	return v.reshape(-1, 3).astype('d'), t.reshape(-1, 3)


def decimated(v, f, count, held=None):
	"""Slimmed to `count` triangles, all of them off the corners `held` does not mark."""
	if len(f) <= count:
		return v, f
	ob = bpy.data.objects.new('dec', mesh_of(v, f))
	bpy.context.scene.collection.objects.link(ob)
	mod = ob.modifiers.new('d', 'DECIMATE')
	mod.ratio = count / len(f)
	mod.use_collapse_triangulate = True
	if held is not None:
		ob.vertex_groups.new(name='held').add(np.flatnonzero(held).tolist(), 1, 'REPLACE')
		mod.vertex_group, mod.invert_vertex_group, mod.vertex_group_factor = 'held', True, 1
	out = arrays(bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())))
	bpy.data.objects.remove(ob)
	return out


def sphere(n):
	k = np.arange(n) + .5
	phi, th = np.arccos(1 - 2 * k / n), math.pi * (1 + 5 ** .5) * k
	return np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)


def flat(v, f):
	n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
	size = np.linalg.norm(n, axis=1)
	return n / np.maximum(size, 1e-12)[:, None], size / 2


def clear(tree, points, normals, rays, reach):
	"""For each point, the share of the rays leaving its face that get `reach` away."""
	out = np.zeros(len(points))
	for i, (p, n) in enumerate(zip(points, normals)):
		up = rays[rays @ n > .05]
		o = Vector(p + n * .02)
		out[i] = sum(tree.ray_cast(o, Vector(d), reach)[0] is None for d in up) / max(1, len(up))
	return out


def compact(v, f):
	u, i = np.unique(f, return_inverse=True)
	return v[u], i.reshape(-1, 3)


def rims(f):
	"""The open edges, each the way round its own face has it."""
	e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
	there = {tuple(x) for x in e.tolist()}
	return [x for x in map(tuple, e.tolist()) if x[::-1] not in there]


def capped(v, f):
	"""Every hole closed: its rim tidied, then a fan from its middle."""
	for _ in range(4):
		# A face hanging on by one side only makes a ragged rim.
		rim = set(rims(f))
		hangs = np.array([sum((t[k], t[(k + 1) % 3]) in rim for k in range(3)) > 1 for t in f.tolist()])
		if not hangs.any():
			break
		f = f[~hangs]
	following = {}
	for a, b in rims(f):
		following.setdefault(a, []).append(b)
	new_v, new_f = [], []
	while following:
		first = next(iter(following))
		loop, here = [first], first
		while True:
			after = following[here].pop()
			if not following[here]:
				del following[here]
			if after == first:
				break
			loop.append(after)
			if after not in following:
				loop = []
				break
			here = after
		if len(loop) < 3:
			continue
		middle = len(v) + len(new_v)
		new_v.append(v[loop].mean(0))
		new_f += [(b, a, middle) for a, b in zip(loop, loop[1:] + loop[:1])]
	if new_v:
		v, f = np.concatenate([v, new_v]), np.concatenate([f, np.array(new_f)])
	return v, f


def closed(name, v, f):
	"""The piece's outside alone, its holes plugged."""
	mid = v[f].mean(1)
	gone = np.zeros(len(f), bool)
	for p, axis, radius, depth in PLUGS.get(name, []):
		d = mid - np.array(p)
		along = d @ unit(axis)
		gone |= (np.linalg.norm(d - along[:, None] * unit(axis), axis=1) < radius) & (abs(along) < depth)
	n, _ = flat(v, f)
	tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
	seen = clear(tree, mid, n, sphere(64), 200) > .045
	bm = bmesh.new()
	bm.from_mesh(mesh_of(v, f[seen & ~gone]))
	bmesh.ops.delete(bm, geom=[e for e in bm.verts if not e.link_faces], context='VERTS')
	# Crumbs left inside: any lump much smaller than the biggest.
	bm.faces.ensure_lookup_table()
	left, lumps = set(bm.faces), []
	while left:
		stack, lump = [left.pop()], []
		while stack:
			face = stack.pop()
			lump.append(face)
			for e in face.edges:
				for o in e.link_faces:
					if o in left:
						left.remove(o)
						stack.append(o)
		lumps.append(lump)
	most = max(sum(x.calc_area() for x in lump) for lump in lumps)
	for lump in lumps:
		if sum(x.calc_area() for x in lump) < .06 * most:
			bmesh.ops.delete(bm, geom=lump, context='FACES')
	me = bpy.data.meshes.new('c')
	bm.to_mesh(me)
	bm.free()
	v, f = capped(*compact(*arrays(me)))
	open_edges = len(rims(f))
	print('scout: %-9s %d lumps, %d triangles outside, %d open edges' % (name, len(lumps), len(f), open_edges))
	return v, f


def corner_normals(v, f, angle=38):
	me = mesh_of(v, f)
	me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
	me.set_sharp_from_angle(angle=math.radians(angle))
	n = np.empty(len(me.loops) * 3, 'f')
	me.corner_normals.foreach_get('vector', n)
	return n.reshape(-1, 3, 3).astype('d')


def smooth_from(v, f, fine_v, fine_f):
	"""Each corner's normal off the full piece, on the side its own face looks."""
	source = corner_normals(fine_v, fine_f)
	tree = BVHTree.FromPolygons(fine_v.tolist(), fine_f.tolist(), all_triangles=True)
	own, (faces, _) = corner_normals(v, f), flat(v, f)
	for i, tri in enumerate(f):
		# Asked a little in from the corner, so a hard edge keeps to its own side.
		mid = v[tri].mean(0)
		for k in range(3):
			p = v[tri[k]] * .94 + mid * .06
			best, score = None, .55
			near = tree.find_nearest(Vector(p))
			for co, n, j, d in tree.find_nearest_range(Vector(p), near[3] + .15):
				s = n.dot(Vector(faces[i])) - 1.5 * (d - near[3])
				if s > score:
					best, score = (co, j), s
			if best is None:
				continue
			a, b, c = fine_v[fine_f[best[1]]]
			q = np.array(best[0])
			w = np.array([np.linalg.norm(np.cross(c - b, q - b)), np.linalg.norm(np.cross(a - c, q - c)), np.linalg.norm(np.cross(b - a, q - a))])
			n = w @ source[best[1]]
			if np.linalg.norm(n) > 1e-9:
				own[i, k] = unit(n)
	# Corners of one vertex that come out nearly alike share one: no facet, no needless split.
	kinds = {}
	for i, tri in enumerate(f.tolist()):
		for k, vertex in enumerate(tri):
			for kind in kinds.setdefault(vertex, []):
				if unit(kind[0]) @ own[i, k] > .8:
					kind[0] = kind[0] + own[i, k]
					kind[1].append((i, k))
					break
			else:
				kinds[vertex].append([own[i, k].copy(), [(i, k)]])
	for all_of in kinds.values():
		for total, who in all_of:
			for i, k in who:
				own[i, k] = unit(total)
	return own


# ---- read ----
bpy.ops.wm.read_factory_settings(use_empty=True)
raw = np.fromfile(SRC, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), offset=84)['v']
corner, index = np.unique(raw.reshape(-1, 3), axis=0, return_inverse=True)
index = index.reshape(-1, 3)
label = np.arange(len(corner))
while True:
	# Every corner takes the lowest name among its triangles' until none changes.
	low = label[index].min(1)
	fresh = label.copy()
	for k in range(3):
		np.minimum.at(fresh, index[:, k], low)
	fresh = fresh[fresh]
	if (fresh == label).all():
		break
	label = fresh
lump, counts = np.unique(label[index[:, 0]], return_counts=True)
owner = label[index[:, 0]]
pieces = {}
for name, (count, side, _) in PIECES.items():
	found = [k for k in lump[counts == count] if side == 0 or corner[index[owner == k]][..., 0].mean() * side > 0]
	assert len(found) == 1, (name, len(found))
	pieces[name] = compact(corner.astype('d'), index[owner == found[0]])
del raw

# ---- where every piece goes, in the shell's own frame (print units, y up, front +z) ----
PRINT = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])
body = move(BODY_AT) @ turn('X', BODY_TURN)
# The shell sits right down on the body, its rim on the body's own flat top (#3226): BODY_AT is that fit.
place = {'shell': np.eye(4), 'body': body, 'eye': body @ fit('eye'), 'engine': fit('engine')}
reach = np.array(ELBOW_ARM) - SHOULDER
place['arm'] = on(aim(reach, (0, -1, 0), *POSE['arm']), SHOULDER, at(SOCKET_ARM, body))
place['claw'] = on(aim((0, 0, -1), (0, -1, 0), *POSE['claw']), ELBOW_CLAW, at(ELBOW_ARM, place['arm']))
place['pad'] = place['claw'] @ fit('pad')
place['thumb'] = place['claw'] @ fit('thumb')
leg = turn('Y', POSE['yaw'])
sole = turn('Y', POSE['toes'])
place['thigh'] = on(leg @ turn('X', POSE['thigh']) @ PRINT, HIP, at(SOCKET_LEG, body))
place['link'] = on(leg @ turn('X', POSE['link']) @ PRINT, LINK_TOP, at(HIP_PIN, place['thigh']))
place['shin'] = on(sole @ turn('X', POSE['shin']) @ PRINT, KNEE, at(LINK_FOOT, place['link']))
place['plate'] = place['shin'] @ fit('plate')
place['thruster'] = place['plate'] @ fit('thruster')
place['foot'] = place['shin'] @ on(turn('X', POSE['foot']), ANKLE, ANKLE) @ fit('foot')

# joint: (its parent, where it turns, the frame its axes are taken from)
JOINTS = {
	'Body': (None, at((0, 0, 0), move(at(SOCKET_LEG, body) * [0, 1, 1])), None),
	'Eye': ('Body', at(EYE, place['eye']), None),
	'Arm': ('Body', at(SHOULDER, place['arm']), None),
	'Claw': ('Arm', at(ELBOW_CLAW, place['claw']), 'claw'),
	'Thumb': ('Claw', at(THUMB_SEAT, place['claw']), 'claw'),
	'Thigh': ('Body', at(HIP, place['thigh']), 'thigh'),
	'Knee': ('Thigh', at(LINK_TOP, place['link']), 'link'),
	'Shin': ('Knee', at(KNEE, place['shin']), 'shin'),
	'Foot': ('Shin', at(ANKLE, place['shin']), 'shin'),
}
HOLDS = {'shell': 'Body', 'body': 'Body', 'engine': 'Body', 'eye': 'Eye', 'arm': 'Arm', 'claw': 'Claw', 'pad': 'Claw',
	'thumb': 'Thumb', 'thigh': 'Thigh', 'link': 'Knee', 'shin': 'Shin', 'plate': 'Shin', 'thruster': 'Shin', 'foot': 'Foot'}

# ---- close, cull what its own neighbours hide for good, slim ----
fine = {}
for name, (v, f) in pieces.items():
	v, f = closed(name, *decimated(v, f, 16000))
	v = at(v, place[name])
	fine[name] = (v, f)
rays = sphere(48)
shown = {}
for joint in dict.fromkeys(HOLDS.values()):
	names = [n for n in fine if HOLDS[n] == joint]
	both = [fine[n] for n in names]
	if joint == 'Body':
		both.append(fine['eye'])
	off = np.cumsum([0] + [len(v) for v, _ in both])
	tree = BVHTree.FromPolygons(np.concatenate([v for v, _ in both]).tolist(),
		np.concatenate([f + o for (_, f), o in zip(both, off)]).tolist(), all_triangles=True)
	for n in names:
		v, f = fine[n]
		keep = np.ones(len(f), bool)
		if len(both) > 1:
			keep = clear(tree, v[f].mean(1), flat(v, f)[0], rays, 200) > .02
			# A ring more, so the cut edge stays under the neighbour.
			near = np.zeros(len(v), bool)
			near[f[keep].ravel()] = True
			keep |= near[f].any(1)
		shown[n] = compact(v, f[keep])
area = {n: flat(*shown[n])[1].sum() for n in shown}
sides = {n: 1 if PIECES[n][1] == 0 else 2 for n in shown}
want = {n: PIECES[n][2] * area[n] ** .6 for n in shown}
k = TRIANGLES / sum(want[n] * sides[n] for n in shown)


def by_the_eye(v):
	return np.linalg.norm(v - at(EYE, place['eye']), axis=1) < HOUSING


def slimmed(name, v, f):
	count = int(want[name] * k)
	if name != 'body':
		return decimated(v, f, count)
	# The housing first, then the rest with it held.
	near = by_the_eye(v)
	v, f = decimated(v, f, len(f) - near[f].any(1).sum() + HOUSING_TRIANGLES, ~near)
	return decimated(v, f, count, by_the_eye(v))


slim = {n: slimmed(n, *shown[n]) for n in shown}
print('scout:', {n: (len(shown[n][1]), len(slim[n][1])) for n in slim})

# ---- the whole thing, both sides ----
MIRROR = np.diag([-1., 1, 1, 1])
everything_v, everything_f = [], []
for n in slim:
	for s in range(sides[n]):
		v, f = slim[n]
		everything_f.append((f[:, ::-1] if s else f) + sum(map(len, everything_v)))
		everything_v.append(at(v, MIRROR) if s else v)
whole = np.concatenate(everything_v)
lo, hi = whole.min(0), whole.max(0)
scale = HEIGHT / (hi[1] - lo[1])
frame = np.diag([scale, scale, scale, 1.]) @ move((0, -lo[1], -(lo[2] + hi[2]) / 2))
print('scout: %s m wide, high, deep; scale %.5f' % (np.round((hi - lo) * scale, 3), scale))
tree = BVHTree.FromPolygons(whole.tolist(), np.concatenate(everything_f).tolist(), all_triangles=True)

joints = []
for s, tag in ((0, '.L'), (1, '.R')):
	for name, (parent, where, axes) in JOINTS.items():
		pair = name not in ('Body', 'Eye')
		if s and not pair:
			continue
		turned = np.eye(4)
		if axes:
			turned[:3, :3] = place[axes][:3, :3] @ PRINT[:3, :3].T
		p = np.array(where)
		if s:
			p = p * [-1, 1, 1]
			turned = MIRROR @ turned @ MIRROR
		turned = turned.copy()
		turned[:3, 3] = at(p, frame)
		joints.append((name + tag if pair else name, (parent + tag if parent not in (None, 'Body', 'Eye') else parent), turned))
order = {j[0]: i for i, j in enumerate(joints)}


def dressed(names):
	"""Unshared corners of these pieces: position, normal, paint and joint."""
	out = []
	for n in names:
		v, f = slim[n]
		nr = smooth_from(v, f, *fine[n])
		vertex = np.zeros((len(v), 3))
		np.add.at(vertex, f.ravel(), nr.reshape(-1, 3))
		vertex /= np.maximum(np.linalg.norm(vertex, axis=1, keepdims=True), 1e-9)
		# Creases darker: how much sky each corner sees, the whole of it standing.
		sky = clear(tree, v + vertex * .15, vertex, sphere(80), 26)
		paint = np.full(len(f), PAINT[n])
		if n in BALLS:
			c, r = BALLS[n]
			paint[np.linalg.norm(v[f].mean(1) - at(c, place[n]), axis=1) < r] = JOINT
		if n == 'body':
			paint[np.linalg.norm(v[f].mean(1) - at(EYE, place['eye']), axis=1) < HOUSING] = SILVER
		uv = np.stack([np.repeat((paint + .5) * SWATCH / (len(COLORS) * SWATCH), 3), 1 - (np.clip(sky[f.ravel()], 0, 1) * (ROWS - 3) + 1.5) / ROWS], 1)
		for s in range(sides[n]):
			p, q, w = v[f.ravel()], nr.reshape(-1, 3), uv
			if s:
				flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
				p, q, w = (at(p, MIRROR))[flip], (q * [-1, 1, 1])[flip], w[flip]
			j = np.zeros((len(p), 4))
			name = HOLDS[n]
			j[:, 0] = order[name if name in order else name + ('.R' if s else '.L')]
			out.append((at(p, frame), q, w, j))
	return [np.concatenate(x) for x in zip(*out)]


# ---- the sheet: a swatch a colour, dark at the top where a crease is ----
sheet = np.zeros((ROWS, SWATCH * len(COLORS), 4), 'f')
sheet[..., 3] = 1
open_sky = np.clip(((ROWS - 1 - np.arange(ROWS)) - 1) / (ROWS - 3), 0, 1)
shade = .42 + .58 * np.clip(open_sky / .62, 0, 1) ** .8
for i, c in enumerate(COLORS):
	# Salmon in a deep crease would sink into the red round it.
	dark = np.maximum(shade, .9) if i == SALMON else shade
	sheet[:, i * SWATCH:(i + 1) * SWATCH, :3] = np.array(c) / 255 * dark[:, None, None]
img = bpy.data.images.new('sheet', sheet.shape[1], ROWS, alpha=False)
img.colorspace_settings.name = 'Non-Color'
# Rows run from the top in a glTF and from the bottom in Blender.
img.pixels.foreach_set(sheet[::-1].ravel())
img.filepath_raw = os.path.join(OUT, 'sheet.png')
img.file_format = 'PNG'
img.save()
with open(img.filepath_raw, 'rb') as file:
	png = file.read()
os.remove(img.filepath_raw)


# ---- write ----
def quat(m):
	q = Matrix(m[:3, :3].tolist()).to_quaternion().normalized()
	return [q.x, q.y, q.z, q.w]


blob, views, accessors = bytearray(), [], []


def add(a, kind, comp, target=None, bounds=False):
	while len(blob) % 4:
		blob.append(0)
	view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes}
	if target:
		view['target'] = target
	blob.extend(a.tobytes())
	views.append(view)
	acc = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': kind}
	if bounds:
		acc['min'], acc['max'] = a.min(0).tolist(), a.max(0).tolist()
	accessors.append(acc)
	return len(accessors) - 1


def primitive(names, material):
	pos, nrm, uv, ji = dressed(names)
	rows = np.concatenate([np.round(pos, 5), np.round(nrm, 2), np.round(uv, 3), ji], 1)
	_, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
	tri = index.reshape(-1, 3)
	tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
	weight = np.zeros((len(first), 4), '<f4')
	weight[:, 0] = 1
	print('scout: %s %d triangles, %d corners' % (material, len(tri), len(first)))
	return {'material': material, 'indices': add(tri.ravel().astype('<u2'), 'SCALAR', 5123, 34963), 'attributes': {
		'POSITION': add(pos[first].astype('<f4'), 'VEC3', 5126, 34962, True),
		'NORMAL': add(nrm[first].astype('<f4'), 'VEC3', 5126, 34962),
		'TEXCOORD_0': add(uv[first].astype('<f4'), 'VEC2', 5126, 34962),
		'JOINTS_0': add(ji[first].astype('u1'), 'VEC4', 5121, 34962),
		'WEIGHTS_0': add(weight, 'VEC4', 5126, 34962)}}


meshes = [{'name': NAME, 'primitives': [primitive([n for n in slim if n != 'eye'], 0)]},
	{'name': NAME + ' eye', 'primitives': [primitive(['eye'], 1)]}]
ids = {j[0]: i + 3 for i, j in enumerate(joints)}
rest = {j[0]: j[2] for j in joints}
nodes = [{'name': NAME, 'children': [1, 2, ids['Body']]}, {'name': NAME + ' shell', 'mesh': 0, 'skin': 0},
	{'name': NAME + ' eye', 'mesh': 1, 'skin': 0}]
for n, parent, world in joints:
	local = np.linalg.inv(rest[parent]) @ world if parent else world
	node = {'name': n, 'translation': np.round(local[:3, 3], 6).tolist(), 'rotation': np.round(quat(local), 7).tolist()}
	kids = [ids[j[0]] for j in joints if j[1] == n]
	if kids:
		node['children'] = kids
	nodes.append(node)
binds = np.stack([np.linalg.inv(j[2]).T for j in joints]).astype('<f4').reshape(-1, 16)
skin = {'joints': [ids[j[0]] for j in joints], 'inverseBindMatrices': add(binds, 'MAT4', 5126)}
while len(blob) % 4:
	blob.append(0)
views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(png)})
blob.extend(png)
while len(blob) % 4:
	blob.append(0)
paint = {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .55}
doc = {
	'asset': {'version': '2.0', 'generator': 'tools/assets/blender/invid_scout.py'},
	'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'skins': [skin], 'meshes': meshes,
	'materials': [{'name': NAME, 'pbrMetallicRoughness': paint}, {'name': NAME + 'Eye', 'pbrMetallicRoughness': paint}],
	'textures': [{'source': 0, 'sampler': 0}],
	'samplers': [{'magFilter': 9729, 'minFilter': 9729, 'wrapS': 33071, 'wrapT': 33071}],
	'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/png', 'name': NAME}],
	'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
}
head = json.dumps(doc, separators=(',', ':')).encode()
head += b' ' * (-len(head) % 4)
path = os.path.join(OUT, 'scout.glb')
with open(path, 'wb') as file:
	file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
	file.write(struct.pack('<I4s', len(head), b'JSON') + head)
	file.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
print('scout: %d joints, %d bytes' % (len(joints), os.path.getsize(path)))
