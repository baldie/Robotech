# The Alpha and Beta Fighters' landing gear (#4336): shorter, smaller, and on joints so it
# can fold away. Works on the finished GLBs, not the prints they came from: run it after
# alpha_fighter.py or beta_fighter.py (assets/private.md), once on each file they write.
#
# Run with Blender 5.3, a few seconds:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/fighter_gear.py -- <alpha|beta> <in.glb> <out.glb>
#
# What it does:
#  - **Sets each fighter down lower** (`DROP`), so the lowest thing on each that is not
#    gear is about 0.3 m up, and the gear shrinks to reach: struts, wheels and braces.
#  - **Cuts the gear free.** The Alpha's legs are pieces of their own already. The Beta's
#    are one solid with its hull: its struts are cut off where they meet it and the holes
#    filled, and so are the two flaps hanging by its main ones, which are their doors.
#  - **Gives each a joint**, where it swings from. What folds where is the game's:
#    src/render/city/fighterGear.ts.
# Nothing else of either moves, nor is repainted.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import json
import os
import struct
import sys

import bpy  # noqa: F401  (before printed.py, for the pip build of Blender)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

WHO, SRC, OUT = sys.argv[sys.argv.index('--') + 1:]
# How much lower each stands, m.
DROP = {'alpha': .82, 'beta': .25}[WHO]


def read(path):
	"""A GLB of write_glb's: its name, its meshes' corners (n, 3, [x y z, normal, u v]) and its sheets."""
	with open(path, 'rb') as file:
		data = file.read()
	size = struct.unpack('<I', data[12:16])[0]
	doc, blob = json.loads(data[20:20 + size]), data[28 + size:]

	def get(i):
		a = doc['accessors'][i]
		view = doc['bufferViews'][a['bufferView']]
		wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
		kind = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
		start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
		return np.frombuffer(blob, kind, a['count'] * wide, start).reshape(-1, wide)
	if len(doc['skins'][0]['joints']) > 1:
		sys.exit('gear: %s has been through here already' % path)
	meshes = {}
	for m in doc['meshes']:
		p = m['primitives'][0]
		a = p['attributes']
		corners = np.concatenate([get(a[k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')], 1).astype('d')
		meshes[m['name']] = doc['materials'][p['material']]['name'], corners[get(p['indices']).ravel()].reshape(-1, 3, 8)
	sheets = {}
	for m in doc['materials']:
		image = doc['images'][doc['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
		view = doc['bufferViews'][image['bufferView']]
		if image['name'] == m['name']:
			sheets[m['name']] = blob[view['byteOffset']:view['byteOffset'] + view['byteLength']]
	return doc['nodes'][0]['name'], meshes, sheets


def welded(c):
	"""Its corners joined by where they are: points, and triangles of them."""
	_, first, index = np.unique(np.round(c[:, :, :3].reshape(-1, 3), 4), axis=0, return_index=True, return_inverse=True)
	return c[:, :, :3].reshape(-1, 3)[first], index.reshape(-1, 3)


def reached(f, seed, ok):
	"""The triangles reached from `seed` through those that are `ok`."""
	near = [[] for _ in f]
	for a, b in edges(f)[1].tolist():
		near[a].append(b)
		near[b].append(a)
	took = np.zeros(len(f), bool)
	took[seed] = True
	stack = [seed]
	while stack:
		for o in near[stack.pop()]:
			if ok[o] and not took[o]:
				took[o] = True
				stack.append(o)
	return took


def pieces(f):
	"""Which loose piece each triangle is of."""
	of, every = np.full(len(f), -1), np.ones(len(f), bool)
	while (of < 0).any():
		of[reached(f, int(np.argmax(of < 0)), every)] = of.max() + 1
	return of


def knifed(c, point, normal, where):
	"""Every triangle `where` says, split where it crosses a plane, its paint carried along."""
	out = [c[~where]]
	for t in c[where]:
		d = (t[:, :3] - point) @ normal
		d[abs(d) < 1e-5] = 0
		if d.min() >= 0 or d.max() <= 0:
			out.append(t[None])
			continue
		for sign in (1, -1):
			ring = []
			for k in range(3):
				a, b = k, (k + 1) % 3
				if d[a] * sign >= 0:
					ring.append(t[a])
				if d[a] * d[b] < 0:
					# The same way round for both triangles on an edge, so their cuts meet.
					i, j = sorted((a, b), key=lambda q: tuple(t[q, :3]))
					ring.append(t[i] + (t[j] - t[i]) * d[i] / (d[i] - d[j]))
			out.extend(np.stack([ring[0], ring[k], ring[k + 1]])[None] for k in range(1, len(ring) - 1))
	return np.concatenate(out)


def lid(points, outward, uv):
	"""A flat lid over a ring of points, all of it the colour at `uv`."""
	p = np.array(points, 'd')
	ears, left = [], list(range(len(p)))
	n = unit(np.cross(p - p.mean(0), np.roll(p, -1, 0) - p.mean(0)).sum(0))

	def cross(a, b, q):
		return np.cross(p[b] - p[a], p[q] - p[b]) @ n
	while len(left) > 3:
		for k in range(len(left)):
			a, b, q = left[k - 1], left[k], left[(k + 1) % len(left)]
			if cross(a, b, q) <= 1e-9 or any(min(cross(a, b, o), cross(b, q, o), cross(q, a, o)) > 0 for o in left if o not in (a, b, q)):
				continue
			ears.append((a, b, q))
			left.pop(k)
			break
		else:
			left.pop(0)
	ears.append(tuple(left))
	if n @ np.array(outward) < 0:
		ears, n = [(a, q, b) for a, b, q in ears], -n
	t = p[np.array(ears)]
	return np.concatenate([t, np.broadcast_to(n, t.shape), np.broadcast_to(uv, (*t.shape[:2], 2))], 2)


def paint_near(c, point, normal):
	"""The colour (as a place on the sheet) of the flat skin nearest a point that faces `normal`."""
	n, area = flat(c[:, :, :3].reshape(-1, 3), np.arange(len(c) * 3).reshape(-1, 3))
	far = np.linalg.norm(c[:, :, :3].mean(1) - point, axis=1) + 9 * ((n @ unit(normal)) < .9) + 9 * (area < .01)
	return c[far.argmin(), :, 6:].mean(0)


def mirror(c):
	out = c[:, ::-1].copy()
	out[:, :, [0, 3]] *= -1
	return out


def sized(c, about, by):
	"""Scaled by `by` (one number or three) about a point."""
	c = c.copy()
	c[:, :, :3] = (c[:, :, :3] - about) * by + about
	return c


def along(c, was, now):
	"""Its heights from `was` (low, high) to `now`."""
	c = c.copy()
	c[:, :, 1] = now[0] + (c[:, :, 1] - was[0]) * (now[1] - now[0]) / (was[1] - was[0])
	return c


def put(c, by):
	c = c.copy()
	c[:, :, :3] += by
	return c


def box(c):
	p = c[:, :, :3].reshape(-1, 3)
	return p.min(0), p.max(0)


NAME, meshes, sheets = read(SRC)
whole = meshes[NAME + ' body'][1]


def alpha(c):
	"""Three legs, each a tube with a piston, axle and brace, all pieces of their own."""
	of = pieces(welded(c)[1])
	hull = [c[of == np.bincount(of).argmax()]]
	gear = {'NoseLeg': [], 'NoseBrace': [], 'MainLeg.L': [], 'MainBrace.L': []}
	# Of each leg: how big its wheels were and are, its tube's foot and its piston's head now,
	# and where its brace now meets the tube.
	LEGS = {'Nose': (.2517, .19, .46, .55, .72), 'Main': (.3165, .24, .44, .58, .52)}
	for k in range(of.max() + 1):
		t = c[of == k]
		lo, hi = box(t)
		if len(t) < 40 or len(t) > 400:
			if len(t) < 40:
				hull.append(t)
			continue
		if hi[0] < -.5:
			continue  # The right leg: the left one's mirror.
		leg = 'Nose' if lo[2] > 0 else 'Main'
		was, r, foot, head, meets = LEGS[leg]
		hub, mid = DROP + r, (lo + hi) / 2
		if len(t) == 240:
			t = put(sized(t, mid, r / was), [0, hub - mid[1], 0])
			part = 'Leg'
		elif len(t) == 96 or hi[1] - lo[1] < .15:
			t, part = put(t, [0, hub - mid[1] if len(t) == 48 else 0, 0]), 'Leg'
			if len(t) == 96:
				t = sized(along(t, (lo[1], hi[1]), (hub, DROP + head)), mid, [.85, 1, .85])
		elif hi[2] - lo[2] > .4:
			t, part = along(t, (lo[1], hi[1]), (DROP + meets, hi[1])), 'Brace'
		elif lo[1] < .5 and hi[1] < 1:
			t, part = sized(along(t, (lo[1], hi[1]), (hub, DROP + head)), mid, [.85, 1, .85]), 'Leg'
		else:
			t, part = sized(along(t, (lo[1], hi[1]), (DROP + foot, hi[1])), mid, [.85, 1, .85]), 'Leg'
		gear[leg + part + ('.L' if leg == 'Main' else '')].append(t)
	hinges = {'NoseLeg': (0, 2.16, 2.874), 'NoseBrace': (0, 2.1, 2.23), 'MainLeg.L': (1.049, 1.66, -2.371), 'MainBrace.L': (1.049, 1.66, -1.72)}
	return np.concatenate(hull), {k: np.concatenate(v) for k, v in gear.items()}, hinges


def beta(c):
	"""Two nose wheels on a strut, and a pair of wheels each side on a strut with a brace, one solid with the hull."""
	# ---- the nose strut, off the beam's flat underside, and the wheels on it ----
	LEVEL = .995
	v, f = welded(c)
	low, mid = v[f].min(1), v[f].mean(1)
	nose = (low[:, 1] < .9) & (abs(mid[:, 0]) < .5) & (low[:, 2] > 2.7) & (v[f].max(1)[:, 2] < 3.75)
	strut = reached(f, int(np.linalg.norm(mid - [.05, .6, 3.5], axis=1).argmin()), nose)
	loose = pieces(f)
	wheels = np.isin(loose, np.unique(loose[nose])) & (loose != np.bincount(loose).argmax())
	gear = {'NoseLeg': c[strut | wheels]}
	c = c[~(strut | wheels)]

	def joint(p):
		return abs(p[:, 1] - LEVEL).max() < .01
	c = closed(c, 'nose strut', joint, (0, -1, 0))

	# ---- a main strut: a round bar out of the side, off its flat walls ----
	parts = {}
	for side in (1, -1):
		v, f = welded(c)
		mid = c[:, :, :3].mean(1) * [side, 1, 1]
		n = flat(v, f)[0] * [side, 1, 1]
		flank = (mid[:, 0] > .28) & (mid[:, 1] < 2.3) & (mid[:, 2] > -2.6) & (mid[:, 2] < -.5)
		axis, off = np.array([.8, -.6, 0]), mid - [.38, 1.75, -1.7]
		out = np.linalg.norm(off - (off @ axis)[:, None] * axis, axis=1)
		bar = (abs(n @ axis) < .25) & (out < .27) & ~((mid[:, 0] < .4) & (mid[:, 1] < 1.56))
		tip = (mid[:, 1] > 2.24) & (mid[:, 2] > -1.82) & (mid[:, 2] < -1.66) & (n[:, 1] > .9)
		leg = reached(f, int((mid[:, 1] + 9 * ~flank).argmin()), flank & ((mid[:, 0] > .56) | bar | tip))
		white = paint_near(c * ([side, 1, 1] + [side, 1, 1] + [1, 1]), np.array([.3, 2, -1.3]), (1, 0, 0))
		own = c[leg]
		c = c[~leg]
		ring = opened(c, lambda p: (p[:, 0].max() * side < .9) & (p[:, 0].min() * side > .2) & (p[:, 2].max() < -1.4) & (p[:, 2].min() > -2.1))
		# The hole is in two walls, one set back from the other, and the ledge between.
		x = ring[:, 0] * side
		back = x < .4
		start = next(k for k in range(len(ring)) if back[k] and not back[k - 1])
		ring, back = np.roll(ring, -start, 0), np.roll(back, -start)
		deep, near = ring[back], ring[~back]
		print('gear: hole of %d corners, %d of them on the inner wall' % (len(ring), len(deep)))
		ledge = np.stack([deep[-1], near[0], near[-1], deep[0]])
		c = np.concatenate([c, lid(deep, (side, 0, 0), white), lid(near, (side, 0, 0), white), lid(ledge, (0, 1, 0), white)])
		parts[side] = [own]
		# ---- the door by it: a flap hanging from the sill ----
		point, normal = np.array([.44 * side, 1.15, 0]), unit((.82 * side, -.57, 0))
		mid = c[:, :, :3].mean(1)
		flap = (mid[:, 0] * side > .2) & (mid[:, 0] * side < .95) & (mid[:, 1] < 1.45) & (mid[:, 1] > .75) & (mid[:, 2] > -2.5) & (mid[:, 2] < -1)
		c = knifed(c, point, normal, flap)
		v, f = welded(c)
		mid = c[:, :, :3].mean(1)
		beyond = ((mid - point) @ normal > 0) & (mid[:, 0] * side < .95) & (mid[:, 1] < 1.45) & (mid[:, 2] > -2.6) & (mid[:, 2] < -.9)
		door = reached(f, int(np.linalg.norm(mid - [.85 * side, .87, -1.7], axis=1).argmin()), beyond)
		own = c[door]
		c = c[~door]

		def cut(p):
			return abs((p - point) @ normal).max() < .01
		c = closed(c, 'sill', cut, normal)
		parts[side].append(closed(own, 'door', cut, -normal))
	gear['MainLeg.L'], gear['Door.L'] = parts[1]
	gear['MainLeg.R'], gear['Door.R'] = parts[-1]

	# ---- smaller: about where each leaves the hull, a strut's root as it was so it still meets it ----
	def shrunk(t, about, rooted):
		low = box(t)[0][1]
		by = (about[1] - DROP) / (about[1] - low)
		x = np.clip(rooted(t[:, :, :3]), 0, 1)[:, :, None]
		x = x * x * (3 - 2 * x)
		small = sized(t, about, by)
		print('gear: %.2f the size' % by)
		t = t.copy()
		t[:, :, :3] += (small[:, :, :3] - t[:, :, :3]) * x
		return t
	gear['NoseLeg'] = shrunk(gear['NoseLeg'], np.array([0, LEVEL, 3.72]), lambda p: np.ones(p.shape[:2]))
	for side, end in ((1, '.L'), (-1, '.R')):
		gear['MainLeg' + end] = shrunk(gear['MainLeg' + end], np.array([.55 * side, 1.78, -1.7]), lambda p, side=side: (p[:, :, 0] * side - .52) / .4)
	return c, gear, {'NoseLeg': (0, LEVEL, 3.72), 'MainLeg.L': (.4, 1.78, -1.7), 'Door.L': (.45, 1.27, -1.7)}


def opened(c, want):
	"""The one hole whose rim `want` likes."""
	v, f = welded(c)
	found = [v[r] for r in rims(f) if want(v[r])]
	if len(found) != 1:
		sys.exit('gear: %d such holes: %s' % (len(found), [(len(r), v[r].min(0).round(2), v[r].max(0).round(2)) for r in rims(f)]))
	return found[0]


def closed(c, what, want, outward):
	ring = opened(c, want)
	print('gear: %s closed, %d corners' % (what, len(ring)))
	return np.concatenate([c, lid(ring, outward, paint_near(c, ring.mean(0), np.array(outward, 'd')))])


hull, gear, hinges = {'alpha': alpha, 'beta': beta}[WHO](whole)
joints = [('Body', None, np.eye(4))]
for name, where in hinges.items():
	sides = ((1, '.L'), (-1, '.R')) if name.endswith('.L') else ((1, ''),)
	for side, end in sides:
		own = name.removesuffix('.L') + end
		if own not in gear:
			gear[own] = mirror(gear[name])
		joints.append((own, 'Body', move(np.array(where) * [side, 1, 1] - [0, DROP, 0])))

numbers = {j[0]: i for i, j in enumerate(joints)}
body = [(put(hull, [0, -DROP, 0]), 0)] + [(put(t, [0, -DROP, 0]), numbers[k]) for k, t in gear.items()]
for k, t in gear.items():
	print('gear: %s, %d triangles, %s to %s' % (k, len(t), *(x.round(3) - [0, DROP, 0] for x in box(t))))
print('gear: the lowest of the hull is %.3f m up' % box(body[0][0])[0][1])


def dressed(parts):
	c = np.concatenate([t for t, _ in parts]).reshape(-1, 8)
	return c[:, :3], c[:, 3:6], c[:, 6:], np.concatenate([np.full(len(t) * 3, j) for t, j in parts])


write_glb(OUT, NAME, 'tools/assets/blender/%s_fighter.py, fighter_gear.py' % WHO, joints, [
	(label, material, *dressed(body if c is whole else [(put(c, [0, -DROP, 0]), 0)]))
	for label, (material, c) in meshes.items()
], sheets)
