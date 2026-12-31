# Turning a print file into a game model (#3246): what every 3D printer's model
# needs, whoever made it, for a script in this folder to import. A piece is a
# pair of arrays, corners and triangles, turned outwards. shock_trooper.py uses most of it.
import json
import math
import os
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


# ---- turning and placing ----
def turn(axis, degrees):
	"""About 'X', 'Y', 'Z' or any direction."""
	return np.array(Matrix.Rotation(math.radians(degrees), 4, axis if isinstance(axis, str) else Vector(axis)), 'd')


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


# ---- meshes ----
def stl(path):
	"""An STL, binary or saved as text, its corners joined."""
	with open(path, 'rb') as file:
		file.seek(80)
		count = int.from_bytes(file.read(4), 'little')
	if os.path.getsize(path) == 84 + 50 * count:
		raw = np.fromfile(path, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), offset=84)['v']
	else:
		raw = spelt(path)
	corner, index = np.unique(raw.reshape(-1, 3), axis=0, return_inverse=True)
	return tidy(corner.astype('d'), index.reshape(-1, 3))


def spelt(path):
	"""The corners of an STL saved as text, a slab at a time: one can be half a gigabyte."""
	slabs, lines = [], []
	with open(path, 'rb') as file:
		for line in file:
			line = line.strip()
			if line.startswith(b'vertex'):
				lines.append(line[6:])
			if len(lines) == 300000:
				slabs.append(np.array(b' '.join(lines).split(), '<f8').astype('<f4'))
				lines = []
	slabs.append(np.array(b' '.join(lines).split(), '<f8').astype('<f4'))
	return np.concatenate(slabs).reshape(-1, 3, 3)


def tidy(v, f):
	"""Without triangles that have no area, nor corners nothing uses."""
	f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
	u, i = np.unique(f, return_inverse=True)
	return v[u], i.reshape(-1, 3)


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


def decimated(v, f, count):
	"""Slimmed to `count` triangles."""
	if len(f) <= count:
		return v, f
	ob = bpy.data.objects.new('dec', mesh_of(v, f))
	bpy.context.scene.collection.objects.link(ob)
	mod = ob.modifiers.new('d', 'DECIMATE')
	mod.ratio = count / len(f)
	mod.use_collapse_triangulate = True
	out = arrays(bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())))
	bpy.data.objects.remove(ob)
	return tidy(*out)


def reskinned(v, f, size):
	"""
	One clean skin round a piece whose own is tangled (shells run through each other, as
	print files have them), in cells `size` wide: what cannot be slimmed as it is, then can.
	"""
	ob = bpy.data.objects.new('skin', mesh_of(v, f))
	bpy.context.scene.collection.objects.link(ob)
	mod = ob.modifiers.new('r', 'REMESH')
	mod.mode, mod.voxel_size = 'VOXEL', size
	v, f = arrays(bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())))
	bpy.data.objects.remove(ob)
	# Its outside alone, not the walls of any hollow within.
	label = np.arange(len(v))
	while True:
		low = label[f].min(1)
		fresh = label.copy()
		for k in range(3):
			np.minimum.at(fresh, f[:, k], low)
		fresh = fresh[fresh]
		if (fresh == label).all():
			break
		label = fresh
	names, counts = np.unique(label[f[:, 0]], return_counts=True)
	return tidy(v, f[label[f[:, 0]] == names[counts.argmax()]])


def flat(v, f):
	"""Each triangle's normal and area."""
	n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
	size = np.linalg.norm(n, axis=1)
	return n / np.maximum(size, 1e-12)[:, None], size / 2


def edges(f):
	"""Every edge two triangles share: its corners, and the two triangles."""
	e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
	face = np.tile(np.arange(len(f)), 3)
	key = np.sort(e, 1)
	order = np.lexsort((key[:, 1], key[:, 0]))
	same = (key[order[1:]] == key[order[:-1]]).all(1)
	a, b = order[:-1][same], order[1:][same]
	return key[a], np.stack([face[a], face[b]], 1)


def bends(v, f):
	"""Every shared edge, its triangles, and its bend in degrees: above 0 a ridge, below 0 a crease."""
	e, pair = edges(f)
	n, _ = flat(v, f)
	a, b = n[pair[:, 0]], n[pair[:, 1]]
	angle = np.degrees(np.arccos(np.clip((a * b).sum(1), -1, 1)))
	mid = v[f].mean(1)
	out = ((mid[pair[:, 1]] - mid[pair[:, 0]]) * a).sum(1) < 0
	return e, pair, np.where(out, angle, -angle)


def cut_free(v, f, seed, crease=25, within=None):
	"""
	The triangles reached from the one nearest `seed` without crossing a crease
	sharper than `crease` degrees, nor leaving `within` (a test on their middles):
	a claw out of the hand it grows from.
	"""
	_, pair, bend = bends(v, f)
	pair = pair[bend > -crease]
	mid = v[f].mean(1)
	ok = np.ones(len(f), bool) if within is None else within(mid)
	near = [[] for _ in range(len(f))]
	for a, b in pair.tolist():
		if ok[a] and ok[b]:
			near[a].append(b)
			near[b].append(a)
	took = np.zeros(len(f), bool)
	stack = [int(np.argmin(np.linalg.norm(mid - np.array(seed), axis=1) + 1e6 * ~ok))]
	took[stack[0]] = True
	while stack:
		for o in near[stack.pop()]:
			if not took[o]:
				took[o] = True
				stack.append(o)
	return took


def sliced(v, f, point, normal, within=None):
	"""
	Cut clean through on a plane: the piece, now with an edge all along the cut, and which
	of its triangles are beyond it, the way `normal` points. `within` (a test on their
	middles) keeps the knife off the rest.
	"""
	near = np.ones(len(f), bool) if within is None else within(v[f].mean(1))
	bm = bmesh.new()
	bm.from_mesh(mesh_of(v, f))
	bm.faces.ensure_lookup_table()
	faces = [bm.faces[i] for i in np.flatnonzero(near)]
	geom = [*{x for a in faces for x in a.verts}, *{x for a in faces for x in a.edges}, *faces]
	bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-4, plane_co=point, plane_no=normal)
	me = bpy.data.meshes.new('cut')
	bm.to_mesh(me)
	bm.free()
	v, f = tidy(*arrays(me))
	mid = v[f].mean(1)
	beyond = (mid - np.array(point, 'd')) @ np.array(normal, 'd') > 0
	return v, f, beyond if within is None else beyond & within(mid)


def rims(f):
	"""The loops round every hole, each the way round its own triangles have it."""
	e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
	there = {tuple(x) for x in e.tolist()}
	following = {}
	for a, b in e.tolist():
		if (b, a) not in there:
			following.setdefault(a, []).append(b)
	loops = []
	while following:
		first = next(iter(following))
		loop, here = [first], first
		while here in following:
			after = following[here].pop()
			if not following[here]:
				del following[here]
			if after == first:
				loops.append(loop)
				break
			loop.append(after)
			here = after
	return [x for x in loops if len(x) > 2]


def ragged(f):
	"""Without the triangles that hang on by one side only, so a rim is one clean loop."""
	for _ in range(6):
		e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
		there = {tuple(x) for x in e.tolist()}
		hangs = np.array([sum((t[(k + 1) % 3], t[k]) not in there for k in range(3)) > 1 for t in f.tolist()])
		if not hangs.any():
			break
		f = f[~hangs]
	return f


def capped(v, f, sink=(0, 0, 0), deep=None, each=None):
	"""
	Every hole closed with a fan from its middle, moved by `sink`. With `deep` (a
	list of (how far along `sink`, how wide)), the rim is first drawn in ring by ring:
	a root that stays in its socket as the piece turns. `each`, asked with a rim's
	corners, says what `sink` and `deep` are for that one.
	"""
	v, f = tidy(v, f)
	for loop in rims(f):
		if each:
			sink, deep = each(v[loop])
		if len(loop) > 8 and deep:
			for along, wide in deep:
				ring = v[loop]
				middle = ring.mean(0)
				fresh = middle + (ring - middle) * wide + np.array(sink) * along
				start = len(v)
				v = np.concatenate([v, fresh])
				new = list(range(start, start + len(loop)))
				quads = []
				for k in range(len(loop)):
					n = (k + 1) % len(loop)
					quads += [(loop[n], loop[k], new[k]), (loop[n], new[k], new[n])]
				f = np.concatenate([f, np.array(quads)])
				loop = new
		middle = v[loop].mean(0) + (0 if deep else np.array(sink))
		v = np.concatenate([v, [middle]])
		f = np.concatenate([f, [(b, a, len(v) - 1) for a, b in zip(loop, loop[1:] + loop[:1])]])
	return v, f


# ---- a figure in one skin, the same on both sides ----
def spread(names, a, b):
	"""Every face's name, once each pair (a, b) share the lower of theirs."""
	while True:
		low = np.minimum(names[a], names[b])
		fresh = names.copy()
		np.minimum.at(fresh, a, low)
		np.minimum.at(fresh, b, low)
		fresh = fresh[fresh]
		if (fresh == names).all():
			return np.unique(names, return_inverse=True)[1]
		names = fresh


def plates(v, f, crease=10, least=.0004):
	"""
	Which plate each triangle is of, the biggest first: what is reached without crossing a
	crease sharper than `crease` degrees. Crumbs under `least` go to the plate they share most edge with.
	"""
	e, pair, bend = bends(v, f)
	_, area = flat(v, f)
	long = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
	soft = pair[bend > -crease]
	of = spread(np.arange(len(f)), soft[:, 0], soft[:, 1])
	while True:
		size = np.bincount(of, area)
		a, b = of[pair[:, 0]], of[pair[:, 1]]
		between = np.concatenate([np.stack([a, b], 1), np.stack([b, a], 1)])
		edge = np.concatenate([long, long])
		small = (between[:, 0] != between[:, 1]) & (size[between[:, 0]] < least)
		if not small.any():
			break
		key, which = np.unique(between[small], axis=0, return_inverse=True)
		shared = np.bincount(which.ravel(), edge[small])
		order = np.lexsort((shared, key[:, 0]))
		last = np.append(key[order][1:, 0] != key[order][:-1, 0], True)
		crumb, into = key[order][last].T
		ok = (size[into] > size[crumb]) | ((size[into] == size[crumb]) & (into < crumb))
		if not ok.any():
			break
		goes = np.arange(len(size))
		goes[crumb[ok]] = into[ok]
		while (goes[goes] != goes).any():
			goes = goes[goes]
		of = np.unique(goes[of], return_inverse=True)[1]
	return of


def mirrored(v, f):
	return v * [-1, 1, 1], f[:, ::-1]


def both(v, f):
	"""A half and its mirror, joined down the middle."""
	w, g = mirrored(v, f)
	corner, index = np.unique(np.round(np.concatenate([v, w]), 6) + 0., axis=0, return_inverse=True)
	return tidy(corner, index.reshape(-1)[np.concatenate([f, g + len(v)])])


def half(v, f):
	"""The left half of a piece, cut on the middle and open there."""
	v, f, left = sliced(v, f, (0, 0, 0), (1, 0, 0))
	return tidy(v, f[left])


def ring_off(q, middle, axle):
	"""How far each point is along a ring's axle, how far from it, and which way."""
	off = q - middle
	along = off @ axle
	rim = off - np.outer(along, axle)
	return along, np.linalg.norm(rim, axis=1), rim


def ring_fit(p, middle, axle):
	"""The ring (a tyre) nearest points `p`: [its middle, its axle, how wide, how thick], and how far out each point is."""
	guess = np.array([*middle, *axle, 0, 0], 'd')

	def miss(g):
		along, far, _ = ring_off(p, g[:3], unit(g[3:6]))
		return np.hypot(along, far - g[6]) - g[7]
	_, far, _ = ring_off(p, middle, axle)
	guess[6], guess[7] = (far.max() + far.min()) / 2, (far.max() - far.min()) / 2
	for _ in range(30):
		base = miss(guess)
		slope = np.stack([(miss(guess + d) - base) / 1e-4 for d in np.eye(8) * 1e-4], 1)
		guess = guess - np.linalg.lstsq(slope, base, rcond=None)[0]
	return guess, abs(miss(guess))


# ---- normals ----
def corner_normals(v, f, angle=38):
	me = mesh_of(v, f)
	me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
	me.set_sharp_from_angle(angle=math.radians(angle))
	n = np.empty(len(me.loops) * 3, 'f')
	me.corner_normals.foreach_get('vector', n)
	return n.reshape(-1, 3, 3).astype('d')


def weights(p, a, b, c):
	w = np.array([np.linalg.norm(np.cross(c - b, p - b)), np.linalg.norm(np.cross(a - c, p - c)), np.linalg.norm(np.cross(b - a, p - a))])
	return w / max(1e-12, w.sum())


def settled(v, f, angle=14, rounds=12):
	"""Corner normals (as `corner_normals`) with a bumpy skin's small unevenness evened out, up to its edges."""
	n, area = flat(v, f)
	_, pair, bend = bends(v, f)
	a, b = pair[abs(bend) < angle].T
	own = n * area[:, None]
	for _ in range(rounds):
		total = own.copy()
		np.add.at(total, a, own[b])
		np.add.at(total, b, own[a])
		own = total / np.maximum(np.linalg.norm(total, axis=1), 1e-12)[:, None] * area[:, None]
	return np.repeat((own / np.maximum(area, 1e-12)[:, None])[:, None], 3, 1)


def smooth_from(v, f, fine_v, fine_f, source=None, alike=.8):
	"""
	Each corner's normal off the full piece, on the side its own face looks: slimming leaves no
	facets. `source`: the full piece's own corner normals, if not as they come. `alike`: how near
	(a cosine) two at one corner are before they are made one.
	"""
	source = corner_normals(fine_v, fine_f) if source is None else source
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
			n = weights(np.array(best[0]), *fine_v[fine_f[best[1]]]) @ source[best[1]]
			if np.linalg.norm(n) > 1e-9:
				own[i, k] = unit(n)
	# Corners of one vertex that come out nearly alike share one: no facet, no needless split.
	kinds = {}
	for i, tri in enumerate(f.tolist()):
		for k, vertex in enumerate(tri):
			for kind in kinds.setdefault(vertex, []):
				if unit(kind[0]) @ own[i, k] > alike:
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


# ---- light and paint ----
def sphere(n):
	k = np.arange(n) + .5
	phi, th = np.arccos(1 - 2 * k / n), math.pi * (1 + 5 ** .5) * k
	return np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)


def clear(tree, points, normals, rays, reach):
	"""For each point, the share of the rays leaving its face that get `reach` away."""
	out = np.zeros(len(points))
	for i, (p, n) in enumerate(zip(points, normals)):
		up = rays[rays @ n > .05]
		o = Vector(p + n * .1)
		out[i] = sum(tree.ray_cast(o, Vector(d), reach)[0] is None for d in up) / max(1, len(up))
	return out


def ridges(v, f, least=30):
	"""A tree of points along every ridge sharper than `least` degrees: where paint wears to its edge colour."""
	e, _, bend = bends(v, f)
	e = e[bend > least]
	points = np.concatenate([v[e[:, 0]], v[e].mean(1), v[e[:, 1]]]) if len(e) else np.array([[1e9] * 3])
	tree = KDTree(len(points))
	for i, p in enumerate(points):
		tree.insert(p, i)
	tree.balance()
	return tree


def skylight(solid, v, f, rays, reach, every):
	"""How open each corner of a piece is to the sky (`clear`), asked at one corner in `every`: light changes slowly."""
	normals = corner_normals(v, f, 180)
	vertex = np.zeros_like(v)
	np.add.at(vertex, f.ravel(), normals.reshape(-1, 3))
	vertex /= np.maximum(np.linalg.norm(vertex, axis=1, keepdims=True), 1e-9)
	some = np.arange(0, len(v), every)
	seen, spots = clear(solid, v[some], vertex[some], rays, reach), KDTree(len(some))
	for i, s in enumerate(some):
		spots.insert(v[s], i)
	spots.balance()
	return np.array([np.mean([seen[i] for _, i, _ in spots.find_n(p, 5) if vertex[some[i]] @ n > .3] or [.5]) for p, n in zip(v, vertex)])


def seam_tree(v, f, of, crease=38):
	"""Points along every line where one plate (`of`, each triangle's) meets another, or folds sharply."""
	e, pair, bend = bends(v, f)
	seam = e[(of[pair[:, 0]] != of[pair[:, 1]]) | (bend < -crease)]
	points = np.concatenate([v[seam[:, 0]], v[seam].mean(1)])
	tree = KDTree(len(points))
	for i, p in enumerate(points):
		tree.insert(p, i)
	tree.balance()
	return tree


def plate_under(whole, of, v, f):
	"""The plate each face of a piece came from, on the left half `whole`; -1 for a lid, which has none."""
	plate = np.full(len(f), -1)
	for i, p in enumerate(v[f].mean(1)):
		co, _, j, d = whole.find_nearest(Vector((abs(p[0]), p[1], p[2])))
		if d < .08:
			plate[i] = of[j]
	return plate


def inked(c, points, ridge, seams, open_sky, ink):
	"""Paint `c` (sRGB 0 to 255) worn pale along ridges, inked along seams (a left half's) and darker where little sky is seen: 0 to 1."""
	near = np.array([ridge.find(p)[2] for p in points])
	wear = np.clip(1.1 - near / .28, 0, 1)[:, None]
	dark = c.sum(1) < 230
	c = c + (np.minimum(255, c * 1.22 + 22) - c) * wear * np.where(dark, .3, .75)[:, None]
	line = np.array([seams.find(Vector((abs(p[0]), p[1], p[2])))[2] for p in points])
	drawn = np.clip(1.5 - line / .16, 0, 1)[:, None]
	c = c + (np.array(ink) - c) * drawn * .85
	return c / 255 * (.52 + .48 * np.clip(open_sky / .6, 0, 1) ** .8)[:, None]


def unwrapped(pieces, size, margin=3):
	"""One sheet for all of `pieces` ({name: (v, f)}): {name: each triangle's three (u, v)}."""
	obs = []
	for name, (v, f) in pieces.items():
		ob = bpy.data.objects.new(name, mesh_of(v, f))
		bpy.context.scene.collection.objects.link(ob)
		ob.data.uv_layers.new(name='uv')
		ob.select_set(True)
		obs.append(ob)
	bpy.context.view_layer.objects.active = obs[0]
	bpy.ops.object.mode_set(mode='EDIT')
	bpy.ops.mesh.select_all(action='SELECT')
	bpy.ops.uv.smart_project(angle_limit=math.radians(74), island_margin=0, area_weight=.6)
	bpy.ops.uv.select_all(action='SELECT')
	bpy.ops.uv.average_islands_scale()
	bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=margin / size, rotate=True)
	bpy.ops.object.mode_set(mode='OBJECT')
	out = {}
	for ob in obs:
		uv = np.empty(len(ob.data.loops) * 2, 'f')
		ob.data.uv_layers['uv'].data.foreach_get('uv', uv)
		out[ob.name] = uv.reshape(-1, 3, 2).astype('d')
		bpy.data.objects.remove(ob)
	return out


def charts(v, f, of, least=40):
	"""
	Which piece of the sheet each face goes on: faces of one plate (`of`) that look about the same
	way, any of under `least` faces joined to the neighbour it shares most edge with.
	"""
	e, pair = edges(f)
	long = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
	n, area = flat(v, f)
	a, b = pair.T
	own = n * area[:, None]
	for _ in range(6):
		total = own.copy()
		np.add.at(total, a, own[b])
		np.add.at(total, b, own[a])
		own = total
	way = np.argmax(np.concatenate([own, -own], 1), 1)
	alike = (way[a] == way[b]) & (of[a] == of[b])
	name = spread(np.arange(len(f)), a[alike], b[alike])
	while True:
		count = np.bincount(name)
		x, y = name[a], name[b]
		between = np.concatenate([np.stack([x, y], 1), np.stack([y, x], 1)])
		small = (between[:, 0] != between[:, 1]) & (count[between[:, 0]] < least)
		if not small.any():
			return name
		key, which = np.unique(between[small], axis=0, return_inverse=True)
		shared = np.bincount(which.ravel(), np.concatenate([long, long])[small])
		first = key[:, 0] == key[np.argmin(count[key[:, 0]]), 0]
		crumb, into = key[first][np.argmax(shared[first])]
		name[name == crumb] = into
		name = np.unique(name, return_inverse=True)[1]


def unfolded(pieces, chart, size, margin=3):
	"""As `unwrapped`, each piece cut only where one of its `chart`s ends, so the sheet is in few, large islands."""
	obs = []
	for name, (v, f) in pieces.items():
		ob = bpy.data.objects.new(name, mesh_of(v, f))
		bpy.context.scene.collection.objects.link(ob)
		me = ob.data
		me.uv_layers.new(name='uv')
		e, pair = edges(f)
		cut = {tuple(x) for x in e[chart[name][pair[:, 0]] != chart[name][pair[:, 1]]].tolist()}
		keys = np.empty(len(me.edges) * 2, 'i')
		me.edges.foreach_get('vertices', keys)
		me.edges.foreach_set('use_seam', [tuple(sorted(x)) in cut for x in keys.reshape(-1, 2).tolist()])
		ob.select_set(True)
		obs.append(ob)
	bpy.context.view_layer.objects.active = obs[0]
	bpy.ops.object.mode_set(mode='EDIT')
	bpy.ops.mesh.select_all(action='SELECT')
	bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=False, margin=0)
	bpy.ops.uv.select_all(action='SELECT')
	bpy.ops.uv.average_islands_scale()
	bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=margin / size, rotate=True)
	bpy.ops.object.mode_set(mode='OBJECT')
	out = {}
	for ob in obs:
		uv = np.empty(len(ob.data.loops) * 2, 'f')
		ob.data.uv_layers['uv'].data.foreach_get('uv', uv)
		out[ob.name] = uv.reshape(-1, 3, 2).astype('d')
		bpy.data.objects.remove(ob)
	return out


def painted(sheet, done, uv, v, f, fine_v, fine_f, colour):
	"""
	Paints a slim piece's texels on `sheet` (rows from the top) with what
	`colour(points, triangles, weights)` says of the full piece just under them.
	"""
	size = len(sheet)
	tree = BVHTree.FromPolygons(fine_v.tolist(), fine_f.tolist(), all_triangles=True)
	texel, points, sides, own = [], [], [], []
	normal, _ = flat(v, f)
	for t, tri in enumerate(uv * size):
		lo, hi = np.floor(tri.min(0) - 1).astype(int), np.ceil(tri.max(0) + 1).astype(int)
		gx, gy = np.meshgrid(np.arange(max(0, lo[0]), min(size, hi[0] + 1)), np.arange(max(0, lo[1]), min(size, hi[1] + 1)))
		p = np.stack([gx.ravel() + .5, gy.ravel() + .5], 1)
		(a, b, c) = tri
		det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
		if abs(det) < 1e-9:
			continue
		w1 = ((p[:, 0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[:, 1] - a[1])) / det
		w2 = ((b[0] - a[0]) * (p[:, 1] - a[1]) - (p[:, 0] - a[0]) * (b[1] - a[1])) / det
		w = np.stack([1 - w1 - w2, w1, w2], 1)
		# A texel whose middle is just outside still shows at the edge.
		far = np.array([np.linalg.norm(c - b), np.linalg.norm(a - c), np.linalg.norm(b - a)])
		inside = (w * abs(det) / far).min(1) > -1
		if inside.any():
			texel.append(p[inside].astype(int))
			points.append(np.clip(w[inside], 0, 1) @ v[f[t]])
			sides.append(np.repeat(normal[t][None], inside.sum(), 0))
			own.append(w[inside].min(1) >= 0)
	texel, points, sides, own = map(np.concatenate, (texel, points, sides, own))
	hit, who = np.empty_like(points), np.empty(len(points), int)
	for i, (p, n) in enumerate(zip(points, sides)):
		co, m, j, d = tree.find_nearest(Vector(p))
		if m.dot(Vector(n)) < .2:
			# Thin or folded there: the nearest that looks the same way.
			for o, om, oj, od in sorted(tree.find_nearest_range(Vector(p), d + 1.2), key=lambda x: x[3]):
				if om.dot(Vector(n)) > .2:
					co, j = o, oj
					break
		hit[i], who[i] = co, j
	a, b, c = (fine_v[fine_f[who, k]] for k in range(3))
	share = np.stack([np.linalg.norm(np.cross(q - p, hit - p), axis=1) for p, q in ((b, c), (c, a), (a, b))], 1)
	share /= np.maximum(share.sum(1), 1e-12)[:, None]
	rows, columns, paint = size - 1 - texel[:, 1], texel[:, 0], colour(hit, who, share)
	# An edge's texels never go over what lies inside another triangle: `done` is 2 there.
	for mark, those in ((1, ~own & (done[rows, columns] < 2)), (2, own)):
		sheet[rows[those], columns[those]] = paint[those]
		done[rows[those], columns[those]] = mark


def bled(sheet, done, by=6):
	"""The paint run out past every island's edge, so a smaller copy of the sheet does not pick up black."""
	done = done > 0
	for _ in range(by):
		total, count = np.zeros_like(sheet), np.zeros(done.shape)
		for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
			there = np.roll(done, (dy, dx), (0, 1))
			total += np.roll(sheet, (dy, dx), (0, 1)) * there[..., None]
			count += there
		fresh = ~done & (count > 0)
		sheet[fresh] = total[fresh] / count[fresh][:, None]
		done = done | fresh
	return sheet


def filled(sheet, done):
	"""
	Every texel no island has, in a blur of the paint nearest it: no copy of any size picks
	up black, and nothing hard is left between the islands for the picture's bytes to go on.
	"""
	if len(sheet) == 1:
		return sheet
	there = (done > 0).astype(float)[..., None]
	four = lambda a: a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]
	count = four(there)
	rough = filled(four(sheet * there) / np.maximum(count, 1), count[..., 0])
	wide = np.pad(rough, ((1, 1), (1, 1), (0, 0)), 'edge')
	size = len(sheet)
	at = (np.arange(size) + .5) / 2 + .5
	k, t = np.floor(at).astype(int), at % 1
	rows = wide[k] * (1 - t)[:, None, None] + wide[k + 1] * t[:, None, None]
	soft = rows[:, k] * (1 - t)[None, :, None] + rows[:, k + 1] * t[None, :, None]
	return np.where(there > 0, sheet, soft)


def png(sheet, out):
	"""`sheet` (sRGB 0 to 1, rows from the top) as a PNG's bytes."""
	img = bpy.data.images.new('sheet', sheet.shape[1], sheet.shape[0], alpha=False)
	img.colorspace_settings.name = 'Non-Color'
	full = np.ones((*sheet.shape[:2], 4), 'f')
	full[..., :3] = sheet
	img.pixels.foreach_set(full[::-1].ravel())
	img.filepath_raw = os.path.join(out, 'sheet.png')
	img.file_format = 'PNG'
	img.save()
	with open(img.filepath_raw, 'rb') as file:
		data = file.read()
	os.remove(img.filepath_raw)
	return data


# ---- the file ----
def quat(m):
	q = Matrix(m[:3, :3].tolist()).to_quaternion().normalized()
	return [q.x, q.y, q.z, q.w]


def write_glb(path, name, generator, joints, meshes, sheet_png, both_sides=False):
	"""
	One skinned glTF. `joints`: [(name, parent or None, its frame in the model's)], parents
	first. `meshes`: [(name, material, positions, normals, uvs from the top, joint numbers)],
	three corners a triangle, each corner held by one joint, or by up to four where the joint
	numbers are a pair (four joints, their four weights). All share one sheet, or
	`sheet_png` is {material: its sheet}, for one model in several paints. `both_sides` is
	for a shape with plates of no thickness, seen from behind too.
	"""
	blob, views, accessors = bytearray(), [], []

	def pad():
		while len(blob) % 4:
			blob.append(0)

	def add(a, kind, comp, target=None, bounds=False):
		pad()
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

	materials = list(dict.fromkeys(m[1] for m in meshes))
	sheets = sheet_png if isinstance(sheet_png, dict) else {None: sheet_png}
	own = {m: list(sheets).index(m) if m in sheets else 0 for m in materials}
	first_joint = 1 + len(meshes)
	ids = {j[0]: i + first_joint for i, j in enumerate(joints)}
	nodes = [{'name': name, 'children': [*range(1, first_joint), *(ids[j[0]] for j in joints if j[1] is None)]}]
	out = []
	for i, (label, material, pos, nrm, uv, ji) in enumerate(meshes):
		held = np.concatenate(ji, 1).round(4) if isinstance(ji, tuple) else ji[:, None]
		rows = np.concatenate([np.round(pos, 5), np.round(nrm, 2), np.round(uv, 5), held], 1)
		_, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
		tri = index.reshape(-1, 3)
		tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
		weight, bone = np.zeros((len(first), 4), '<f4'), np.zeros((len(first), 4), 'u1')
		if isinstance(ji, tuple):
			bone[:], weight[:] = ji[0][first], ji[1][first]
		else:
			weight[:, 0], bone[:, 0] = 1, ji[first]
		wide = len(first) > 65535
		print('model: %s %d triangles, %d corners' % (label, len(tri), len(first)))
		out.append({'name': label, 'primitives': [{'material': materials.index(material), 'indices': add(tri.ravel().astype('<u4' if wide else '<u2'), 'SCALAR', 5125 if wide else 5123, 34963), 'attributes': {
			'POSITION': add(pos[first].astype('<f4'), 'VEC3', 5126, 34962, True),
			'NORMAL': add(nrm[first].astype('<f4'), 'VEC3', 5126, 34962),
			'TEXCOORD_0': add(uv[first].astype('<f4'), 'VEC2', 5126, 34962),
			'JOINTS_0': add(bone, 'VEC4', 5121, 34962),
			'WEIGHTS_0': add(weight, 'VEC4', 5126, 34962)}}]})
		nodes.append({'name': label, 'mesh': i, 'skin': 0})
	rest = {j[0]: j[2] for j in joints}
	for n, parent, world in joints:
		local = np.linalg.inv(rest[parent]) @ world if parent else world
		node = {'name': n, 'translation': np.round(local[:3, 3], 6).tolist(), 'rotation': np.round(quat(local), 7).tolist()}
		kids = [ids[j[0]] for j in joints if j[1] == n]
		if kids:
			node['children'] = kids
		nodes.append(node)
	binds = np.stack([np.linalg.inv(j[2]).T for j in joints]).astype('<f4').reshape(-1, 16)
	skin = {'joints': [ids[j[0]] for j in joints], 'inverseBindMatrices': add(binds, 'MAT4', 5126)}
	pad()
	pictures = []
	for material, data in sheets.items():
		pad()
		views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)})
		blob.extend(data)
		pictures.append({'bufferView': len(views) - 1, 'mimeType': 'image/png', 'name': material or name})
	pad()
	doc = {
		'asset': {'version': '2.0', 'generator': generator},
		'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'skins': [skin], 'meshes': out,
		'materials': [{'name': m, 'pbrMetallicRoughness': {'baseColorTexture': {'index': own[m]}, 'metallicFactor': 0, 'roughnessFactor': .55}, **({'doubleSided': True} if both_sides else {})} for m in materials],
		'textures': [{'source': i, 'sampler': 0} for i in range(len(pictures))],
		'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
		'images': pictures,
		'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
	}
	head = json.dumps(doc, separators=(',', ':')).encode()
	head += b' ' * (-len(head) % 4)
	with open(path, 'wb') as file:
		file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
		file.write(struct.pack('<I4s', len(head), b'JSON') + head)
		file.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
	print('model: %d joints, %d bytes' % (len(joints), os.path.getsize(path)))
