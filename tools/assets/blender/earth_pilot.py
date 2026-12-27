# The Earth pilot's body (#3401): EricBlend's print of the CVR-3 suit (Cults3D, CC BY;
# CREDITS.md), a 3D printer's figure in one fused skin, painted, cut down and jointed. One GLB,
# standing as it was printed, that tools/pilot/suit.ts fits to both of the game's skeletons.
#
# Run with Blender 5.3 (assets/private.md), about two minutes:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/earth_pilot.py -- <the .3mf> <out dir> [triangles] [draft | bare]
# `draft` paints a small sheet; `bare` none, for work on the joints.
#
# What it does:
#  - **Reads the maker's colours** off the 3MF's triangles; one split between colours takes
#    the one it has most of.
#  - **Keeps the left half**, to be mirrored: the two sides are the same to 0.03 mm in the
#    middling case, and one half has the whole sheet to itself.
#  - **Finds its plates** along the creases between them. Which limb a plate is on goes by where
#    it is and what the maker painted it; `CAP`, `HELMET` and the rest name the few that do not.
#  - **Cuts free** the helmet, the shank and the knee's cap, which turn as hard shells, and closes
#    what that opens. The rest is one skin, that gives at the waist, shoulders, elbows and hips.
#  - **Paints** it as David asked, off his drawing: tools/pilot/suitPaint.json.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import json
import os
import re
import sys
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *WORDS = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(OUT)
DRAFT = 'draft' in WORDS
TRIANGLES = next((int(w) for w in WORDS if w.isdigit()), 28000)
SHEET = 512 if DRAFT else 2048
NAME = 'EarthPilot'
# The print is 170 mm high; printed.py's reaches are for a figure of 100.
MM = 100 / 170
HEIGHT = 1.8

with open(os.path.join(HERE, '../../pilot/suitPaint.json'), encoding='utf8') as file:
	PAINT = {k: np.array([int(x[i:i + 2], 16) for i in (1, 3, 5)], 'd') for k, x in json.load(file).items() if x[0] == '#'}

# ---- the print's plates, by number (`plates` counts them the same way every time) ----
COUNT = 171
KNOWN = ((38, (21.2, 140, -.7)), (65, (13.6, 77.1, 5)), (100, (20.3, 56.9, 10.4)))
HELMET, CAP, BEHIND_KNEE = (59, 41, 62, 69, 79, 118, 150), (100, 151, 130), (33, 42, 77)
PAD, SLEEVE, BALL, THIGH, HIP_SUIT, BELLY, BELT = 38, 47, 45, 65, 99, 148, 112
BLACK, BLUE, GREEN, SILVER, RED = 1, 2, 3, 4, 5

# joint: (its parent, where it turns, mm); a right side mirrors its left
JOINTS = {
	'hips': (None, (0, 100, 1)), 'spine': ('hips', (0, 107, 0)), 'chest': ('spine', (0, 116, -1)),
	'neck': ('chest', (0, 145, -4)), 'head': ('neck', (0, 149, -3)),
	'upper_arm_L': ('chest', (19, 138, -1)), 'lower_arm_L': ('upper_arm_L', (27, 119.5, -5)), 'hand_L': ('lower_arm_L', (33.5, 95, 2.5)),
	'upper_leg_L': ('hips', (10, 96, 2)), 'lower_leg_L': ('upper_leg_L', (17, 63.5, -1)), 'foot_L': ('lower_leg_L', (23, 15, -8)),
}
# Each piece's share of the triangles per area, and the square of the sheet each has: left, top, edge.
SHARE = {'helmet': 1.3, 'body': 1.1, 'shank': 1, 'cap': 1}
SQUARES = {'helmet': (0, .56, .44), 'trunk': (.56, 0, .44), 'arm': (.56, .44, .44), 'leg': (0, 0, .56)}


def painted_print(path):
	"""The 3MF's corners, triangles and the colour (1 to 6) each triangle has most of."""
	with zipfile.ZipFile(path) as z:
		text = z.read('3D/Objects/object_1.model').decode()
	v = np.array(re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"', text), 'd')
	rows = re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([0-9A-F]*)")?', text)

	def most(code):
		# Read from its end: a leaf is its colour * 4 (12: 3 and the next digit more), else how many sides are split.
		digits, tally = iter([int(x, 16) for x in reversed(code)]), {}

		def walk(share):
			n = next(digits)
			if n & 3:
				for _ in range((n & 3) + 1):
					walk(share / ((n & 3) + 1))
				return
			colour = 3 + next(digits) if n == 12 else n >> 2
			tally[colour or 1] = tally.get(colour or 1, 0) + share
		walk(1)
		return max(tally, key=tally.get)
	known = {}
	colour = np.array([known.setdefault(r[3], most(r[3]) if r[3] else 1) if r[3] not in known else known[r[3]] for r in rows])
	return np.stack([v[:, 0], v[:, 2] - v[:, 2].min(), -v[:, 1]], 1), np.array([r[:3] for r in rows], 'i4'), colour


# ---- its left half, and its plates ----
bpy.ops.wm.read_factory_settings(use_empty=True)
v, f, colour_of = painted_print(SRC)
print('pilot: read %d triangles in %.0f s' % (len(f), time.time() - BEGAN))
tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
v, f = half(v, f)
mid, (_, area) = v[f].mean(1), flat(v, f)
colour_of = np.array([colour_of[tree.find_nearest(Vector(p))[2]] for p in mid])
of = plates(v, f, 5, 1.5)
size = np.bincount(of, area)
middle = np.stack([np.bincount(of, area * mid[:, k]) for k in range(3)], 1) / size[:, None]
if len(size) != COUNT or any(np.linalg.norm(middle[n] - p) > .3 for n, p in KNOWN):
	raise SystemExit('pilot: these are not the plates named here (%d)' % len(size))
own = np.stack([np.bincount(of, area * (colour_of == k)) for k in range(7)], 1).argmax(1)

# ---- each plate's piece, limb and paint ----
piece, limb, tint = [], [], np.zeros((COUNT, 3))
for n, ((x, y, z), c) in enumerate(zip(middle, own)):
	if n in HELMET or y > 151:
		where = 'helmet', 'helmet'
	elif x > (15.5 if y > 126 else 21.5) and y > 83:
		where = 'body', 'arm'
	elif n in CAP:
		where = 'cap', 'leg'
	elif n in (THIGH, HIP_SUIT) or y > 72:
		where = 'body', 'leg' if n in (THIGH, HIP_SUIT) else 'trunk'
	else:
		where = 'shank', 'leg'
	piece.append(where[0])
	limb.append(where[1])
	if where[1] == 'helmet':
		name = 'visor' if c == BLUE else 'helmetShell'
	elif where[1] == 'arm':
		name = {BLACK: 'plain' if y < 96 else 'dark', GREEN: 'upperBody' if y > 128 else 'lowerBody'}.get(c, 'undersuit')
	elif where[1] == 'trunk':
		waist = 107.5 < y < 118.5 and n not in (BELT, BELLY) and c == GREEN
		name = 'dark' if c == BLACK else 'undersuit' if waist or c == RED else 'upperBody'
	elif where[0] == 'cap':
		name = 'dark' if c == BLACK else 'kneeCap'
	else:
		name = 'dark' if n in BEHIND_KNEE else {SILVER: 'plain', RED: 'undersuit'}.get(c, 'lowerBody')
	tint[n] = PAINT[name]
piece, limb = np.array(piece), np.array(limb)

v = v * MM
whole = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)


def drawn_lines(v, f, of):
	"""Points close along every line between two plates, so the ink on it runs unbroken."""
	e, pair = edges(f)
	a, b = (v[e[of[pair[:, 0]] != of[pair[:, 1]]][:, k]] for k in (0, 1))
	points = np.concatenate([a + (b - a) * t for t in np.arange(0, 1, .125)])
	tree = KDTree(len(points))
	for i, p in enumerate(points):
		tree.insert(p, i)
	tree.balance()
	return tree


def nearest_plate(points):
	"""The plate nearest each point: a lid's corners go with the plates round it."""
	return np.array([of[whole.find_nearest(Vector(p))[2]] for p in points])


seams = drawn_lines(v, f, of)


def mid_line(v, f):
	"""Its open edge put back on the middle, where its mirror image meets it."""
	v = v.copy()
	for loop in rims(f):
		if abs(v[loop, 0]).max() < .6:
			v[loop, 0] = 0
	return v, f


def closed(v, f):
	"""Every hole closed but the one down the middle, where its mirror image joins on."""
	open_, v = [], v.copy()
	for loop in rims(f):
		if v[loop, 0].min() > 1e-4:
			open_.append(loop)
			continue
		# A rim that starts and ends on the middle: closed to a point there.
		off = [i for i in loop if v[i, 0] > 1e-4]
		if off:
			open_.append(loop)
	for loop in open_:
		ring = v[loop]
		centre = ring.mean(0)
		if ring[:, 0].min() < 1e-4:
			centre[0] = 0
		v = np.concatenate([v, [centre]])
		new = [(b, a, len(v) - 1) for a, b in zip(loop, loop[1:] + loop[:1]) if max(v[a, 0], v[b, 0]) > 1e-4]
		f = np.concatenate([f, np.array(new)])
	return v, f


fine, slim = {}, {}
for name in SHARE:
	fine[name] = closed(*tidy(v, ragged(f[(piece == name)[of]])))
share = {n: SHARE[n] * flat(*fine[n])[1].sum() ** .9 for n in fine}
for name in fine:
	slim[name] = mid_line(*decimated(*fine[name], int(TRIANGLES / 2 * share[name] / sum(share.values()))))
	loose = [r for r in rims(slim[name][1]) if abs(slim[name][0][r, 0]).max() > 1e-4]
	print('pilot: %-7s %6d triangles to %5d, holes %d' % (name, len(fine[name][1]), len(slim[name][1]), len(loose)))

# ---- paint ----
solid = BVHTree.FromPolygons(*(lambda a, b: (a.tolist(), b.tolist()))(*both(*decimated(v, f, 60000))), all_triangles=True)
rays = sphere(48)


def colours(name):
	fv, ff = fine[name]
	sky = skylight(solid, fv, ff, rays, 22, 200 if DRAFT else 12)
	ridge = ridges(fv, ff)
	plate = plate_under(whole, of, fv, ff)

	def colour(points, who, share):
		mine = plate[who]
		c = np.where((mine < 0)[:, None], PAINT['dark'], tint[mine])
		drawn = inked(c, points, ridge, seams, (sky[ff[who]] * share).sum(1), PAINT['ink'])
		# Glass has no worn edges.
		glass = (c == PAINT['visor']).all(1)
		drawn[glass] = c[glass] / 255
		return drawn
	return colour


# Each square of the sheet, unwrapped by itself: the helmet's is all the player's colour is looked for in.
# The lids, which nothing on the outside shows, all lie on one dark spot in the corner none of them has.
SPOT = (.98, 1 - .98)
plate_of = {n: plate_under(whole, of, *slim[n]) for n in slim}
faces = {n: np.where(k < 0, 'lid', limb[k]) for n, k in plate_of.items()}
uvs = {n: np.tile(np.array(SPOT), (len(slim[n][1]), 3, 1)) for n in slim}
for square, (left, top, edge) in SQUARES.items():
	parts = {n: (slim[n][0], slim[n][1][faces[n] == square]) for n in slim if (faces[n] == square).any()}
	cuts = {n: charts(*x, plate_of[n][faces[n] == square]) for n, x in parts.items()}
	print('pilot: the %s in %d pieces' % (square, sum(c.max() + 1 for c in cuts.values())))
	for n, uv in unfolded(parts, cuts, SHEET * edge).items():
		uvs[n][faces[n] == square] = uv * (edge - 6 / SHEET) + [left + 3 / SHEET, 1 - top - edge + 3 / SHEET]
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
spot = [int(SHEET * k) for k in (SPOT[0] - .015, SPOT[0] + .015)]
sheet[spot[0]:spot[1], spot[0]:spot[1]] = PAINT['dark'] / 255 * .6
done[spot[0]:spot[1], spot[0]:spot[1]] = 2
for name in slim if 'bare' not in WORDS else ():
	seen = faces[name] != 'lid'
	painted(sheet, done, uvs[name][seen], slim[name][0], slim[name][1][seen], *fine[name], colours(name))
	print('pilot: %s painted, %.0f s' % (name, time.time() - BEGAN))
print('pilot: %.0f%% of the sheet used' % (100 * (done > 0).mean()))
sheet = filled(sheet, done)

# ---- the joints, both sides, and what holds each corner ----
frame = np.diag([HEIGHT / (170 * MM)] * 3 + [1.])
joints, order = [], {}
sided = [(n, s) for n in JOINTS for s in (('L', 'R') if n.endswith('_L') else ('',))]
for name, s in sided:
	parent, where = JOINTS[name]
	flip = -1 if s == 'R' else 1
	right = lambda n: n[:-1] + 'R' if n and s == 'R' and n.endswith('_L') else n  # noqa: E731
	m = np.eye(4)
	m[:3, 3] = at(np.array(where, 'd') * MM * [flip, 1, 1], frame)
	order[right(name)] = len(joints)
	joints.append((right(name), right(parent), m))


def ease(a, b, x):
	t = np.clip((x - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)


def along(p, a, b):
	"""How far past joint `b` a point is, on the way there from `a`."""
	a, b = np.array(JOINTS[a][1], 'd'), np.array(JOINTS[b][1], 'd')
	return (p - b) @ unit(b - a)


def stretched(p, ends):
	"""Cloth between hard plates, `ends` [(their numbers, their share)]: each edge has its plate's share, and the rest eases between."""
	total, weight = np.zeros(len(p)), np.zeros(len(p))
	for numbers, share in ends:
		corners = np.unique(f[np.isin(of, numbers)])
		tree = KDTree(len(corners))
		for i, c in enumerate(corners):
			tree.insert(v[c] / MM, i)
		tree.balance()
		near = np.array([1 / (tree.find(q)[2] + .05) ** 2 for q in p])
		total += near * share
		weight += near
	return total / weight


def held(name, p, plate):
	"""Each joint's share of points `p` (mm) of a piece, by the plate each is on: hard plates go with one joint."""
	w = {n: np.zeros(len(p)) for n in JOINTS}
	x, y, _ = p.T
	if name == 'helmet':
		w['head'][:] = 1
	elif name == 'cap':
		# Half as far as the shin, as a kneecap does (#2911).
		w['upper_leg_L'][:] = w['lower_leg_L'][:] = .5
	elif name == 'shank':
		w['foot_L'] = ease(18.5, 14.5, y)
		w['lower_leg_L'] = 1 - w['foot_L']
	else:
		on = limb[plate]
		spine, chest = ease(104, 110, y), ease(111, 117.5, y)
		neck, head = ease(145, 148, y), ease(149, 151.5, y)
		shoulder = stretched(p, [(np.flatnonzero(limb == 'trunk'), 0), ([PAD], .5), ([SLEEVE], 1)])
		arm = np.where(plate == PAD, .5 * ease(13.5, 18, x), np.where(plate == BALL, shoulder, 1)) * (on == 'arm')
		lower = np.where(own[plate] == GREEN, 1, ease(-2.5, 2.5, along(p, 'upper_arm_L', 'lower_arm_L')))
		lower = np.where(np.isin(plate, (PAD, SLEEVE, BALL)), 0, lower)
		hand = np.where(own[plate] == GREEN, 0, ease(-2, 1.5, along(p, 'lower_arm_L', 'hand_L')))
		leg = np.where(plate == THIGH, 1, stretched(p, [(np.flatnonzero(limb == 'trunk'), 0), ([THIGH], 1)]) * ease(0, 5, x)) * (on == 'leg')
		trunk = (1 - arm) * (1 - leg)
		w['hips'] = trunk * (1 - spine)
		w['spine'] = trunk * spine * (1 - chest)
		w['chest'] = trunk * spine * chest * (1 - neck)
		w['neck'] = trunk * spine * chest * neck * (1 - head)
		w['head'] = trunk * spine * chest * neck * head
		w['upper_leg_L'] = leg
		w['upper_arm_L'], w['lower_arm_L'], w['hand_L'] = arm * (1 - lower), arm * lower * (1 - hand), arm * lower * hand
	return np.stack([w[n] for n in JOINTS], 1)


rows = []
for name in slim:
	sv, sf = slim[name]
	corner = sv[sf.ravel()]
	normals = smooth_from(sv, sf, *fine[name], settled(*fine[name]), .6).reshape(-1, 3)
	uv = uvs[name].reshape(-1, 2) * [1, -1] + [0, 1]
	# Asked of the corner, not its face, so no corner is held two ways and the skin never parts.
	share = held(name, sv / MM, nearest_plate(sv))[sf.ravel()]
	four = np.argsort(-share, 1)[:, :4]
	weight = np.take_along_axis(share, four, 1)
	weight /= weight.sum(1)[:, None]
	names = list(JOINTS)
	for side in 'LR':
		number = np.array([order[n[:-1] + side if n.endswith('_L') else n] for n in names])
		pos, nrm, ij, uv_, w = at(corner, frame), normals.copy(), number[four] * (weight > 0), uv, weight
		if side == 'R':
			back = np.arange(len(pos)).reshape(-1, 3)[:, ::-1].ravel()
			pos, nrm, ij, uv_, w = pos[back] * [-1, 1, 1], nrm[back] * [-1, 1, 1], ij[back], uv[back], weight[back]
		# On the middle the two sides share one normal.
		nrm[abs(pos[:, 0]) < 1e-5, 0] = 0
		rows.append((pos, nrm / np.maximum(np.linalg.norm(nrm, axis=1), 1e-9)[:, None], uv_, ij, w))
pos, nrm, uv, ij, w = [np.concatenate(x) for x in zip(*rows)]
write_glb(os.path.join(OUT, 'suit.glb'), NAME, 'tools/assets/blender/earth_pilot.py', joints, [
	(NAME + ' suit', NAME, pos, nrm, uv, (ij, w)),
], png(sheet, OUT))
print('pilot: done in %.0f s' % (time.time() - BEGAN))
