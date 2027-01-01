# The Alpha Fighter (#3251): Nico_3D's "LEGIOSS-AFC-01" Z, H and I (Cults, MIT;
# CREDITS.md), three solids for a 3D printer that are one aircraft with three heads,
# made into one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about two minutes:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/alpha_fighter.py -- <folder of the 3 STLs> <out dir> [draft]
#
# What it does:
#  - **One body, three heads.** What hangs under the nose is the Battloid's head, folded
#    away upside down: Z a broad fin, H a block with none, I a round one with a thin fin and
#    a box on its left. All else is the same in the three files, to a twentieth of a
#    millimetre, and the same on both sides. The heads are found by laying the files over
#    each other; the body is the Z's.
#  - **Landing legs.** The print has none. Three plain ones, as tall as makes the whole
#    4.6 m high, the official height, which the print is only two thirds of without them.
#    fighter_gear.py, run after this, shortens them and puts them on joints (#4336).
#  - **Three paints**, a sheet each on the same body: red, blue, green.
#  - **Its engines' light**, a mesh of its own: the round nozzles behind its arms and the
#    square ones between its feet.
# The canopy stays shut: the print is solid under it, with no cockpit.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'AlphaFighter'
LENGTH, HEIGHT = 10.25, 4.6
# Half the body, each head, and the sheet's side.
BODY, HEAD, SHEET = 7000, 900, 512 if DRAFT else 1024

# ---- as printed: x across, y to its back, z up; the middle of its length at 0, its fins' tops too ----
AHEAD, SCALE = 166.356, LENGTH / 142.496
GROUND = -HEIGHT / SCALE
KINDS = {'Z': 'Red', 'H': 'Blue', 'I': 'Green'}


def read(kind):
	v, f = stl(os.path.join(SRC, next(n for n in os.listdir(SRC) if '-01%s ' % kind in n)))
	return v + [0, AHEAD, -v[:, 2].max()], f


whole = {k: read(k) for k in KINDS}
trees = {k: BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True) for k, (v, f) in whole.items()}


def parted(kind):
	"""Which triangles are its own: off the surface of both the others, or shut in by those that are."""
	v, f = whole[kind]
	mid = v[f].mean(1)
	near = np.flatnonzero((abs(mid[:, 0]) < 9) & (mid[:, 1] > -31) & (mid[:, 1] < -8) & (mid[:, 2] < -26))
	own = np.zeros(len(f), bool)
	for i in near:
		own[i] = all(trees[o].find_nearest(Vector(mid[i]))[3] > .05 for o in KINDS if o != kind)
	return own


own = {k: parted(k) for k in KINDS}
fine = {'body': tidy(whole['Z'][0], ragged(whole['Z'][1][~own['Z']]))}
print('alpha: the body has %d corners open where its head was' % sum(map(len, rims(fine['body'][1]))))
fine['body'] = capped(*fine['body'])
for k in KINDS:
	fine['head' + k] = capped(whole[k][0], ragged(whole[k][1][own[k]]))
	p = fine['head' + k][0]
	print('alpha: head %s, %d triangles, %s to %s' % (k, own[k].sum(), p.min(0).round(1), p.max(0).round(1)))


# ---- what the print lacks ----
def ringed(rings, closed=True):
	"""A skin through rings of points, each as long as the last, its ends shut."""
	n = len(rings[0])
	v = np.concatenate(rings)
	f = []
	for r in range(len(rings) - 1):
		for k in range(n):
			a, b = r * n + k, r * n + (k + 1) % n
			f += [(a, b, b + n), (a, b + n, a + n)]
	v, f = np.array(v, 'd'), np.array(f)
	return capped(v, f) if closed else (v, f)


def rod(a, b, r, s=None, n=12):
	"""A round bar from `a` to `b`, `r` thick at one end and `s` at the other."""
	a, b = np.array(a, 'd'), np.array(b, 'd')
	along = unit(b - a)
	x = unit(np.cross(along, (0, 1, 0) if abs(along[1]) < .9 else (1, 0, 0)))
	y = np.cross(along, x)
	turns = np.arange(n) * 2 * math.pi / n
	return ringed([p + q * (np.outer(np.cos(turns), x) + np.outer(np.sin(turns), y)) for p, q in ((a, r), (b, r if s is None else s))])


def wheel(at_, r, wide, n=20):
	turns = np.arange(n) * 2 * math.pi / n
	rim = np.stack([0 * turns, np.cos(turns), np.sin(turns)], 1)
	return ringed([np.array(at_) + [x * wide / 2, 0, 0] + rim * r * k for x, k in ((-1, .56), (-1, .86), (-.6, 1), (.6, 1), (1, .86), (1, .56))])


def slab(corners, thick):
	"""A flat plate: `corners` round one face, `thick` the way to the other."""
	a = np.array(corners, 'd')
	return ringed([a, a + np.array(thick, 'd')])


def outward(v, f):
	"""Turned so its outside is out."""
	inside_out = np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])).sum() < 0
	return v, f[:, ::-1] if inside_out else f


def together(parts):
	v, f, start = [], [], 0
	for p, q in parts:
		p, q = outward(p - p.mean(0), q)[0] + p.mean(0), outward(p - p.mean(0), q)[1]
		v.append(p)
		f.append(q + start)
		start += len(p)
	return np.concatenate(v), np.concatenate(f)


NOSE_LEG, MAIN_LEG = (0, -40), (14.6, 33)
R, r = 4.4, 3.5
fine['noseleg'] = together([
	rod((0, NOSE_LEG[1], -33), (0, NOSE_LEG[1], GROUND + r + 5.5), 1.15),
	rod((0, NOSE_LEG[1], GROUND + r + 7), (0, NOSE_LEG[1], GROUND + r), .75),
	rod((0, NOSE_LEG[1] + 9, -34.5), (0, NOSE_LEG[1], GROUND + r + 11), .6),
	rod((-2.1, NOSE_LEG[1], GROUND + r), (2.1, NOSE_LEG[1], GROUND + r), .6),
	wheel((-1.75, NOSE_LEG[1], GROUND + r), r, 1.9),
	wheel((1.75, NOSE_LEG[1], GROUND + r), r, 1.9),
])
x, y = MAIN_LEG
fine['mainleg'] = together([
	rod((x, y, -40), (x, y, GROUND + R + 5.5), 1.5),
	rod((x, y, GROUND + R + 7), (x, y, GROUND + R), 1),
	rod((x, y - 9, -41), (x, y, GROUND + R + 9), .7),
	rod((x, y, GROUND + R), (x + 3, y, GROUND + R), .8),
	wheel((x + 2.6, y, GROUND + R), R, 2.9),
])


# ---- the light in its engines: set just off the floor of each nozzle ----
def floor(x, z):
	"""How far back its skin is, seen from behind."""
	return trees['Z'].ray_cast(Vector((x, 200, z)), Vector((0, -1, 0)))[0].y


ROUND, SQUARE = (10.8, -17.05), (4.9, -33.65)
turns = np.arange(18) * 2 * math.pi / 18
# The round ones' floors slope.
disc = np.array([[ROUND[0] + a, floor(ROUND[0] + a, ROUND[1] + b) + .12, ROUND[1] + b] for a, b in zip(1.85 * np.cos(turns), 1.85 * np.sin(turns))])
back = floor(*SQUARE) + .12
pane = np.array([[SQUARE[0] + a, back, SQUARE[1] + b] for a, b in ((-2.1, -1.35), (2.1, -1.35), (2.1, 1.35), (-2.1, 1.35))])


def fan(p):
	n = len(p)
	v = np.concatenate([p, [p.mean(0)]])
	f = np.array([(k, (k + 1) % n, n) for k in range(n)])
	return v, f if flat(v, f)[0][:, 1].mean() > 0 else f[:, ::-1]


a, b = fan(disc), fan(pane)
fine['light'] = np.concatenate([a[0], b[0]]), np.concatenate([a[1], b[1] + len(a[0])])
print('alpha: nozzles at y %.1f and %.1f' % (disc[0, 1], back))


# ---- slim ----
slim = {}
for name, (v, f) in fine.items():
	if name == 'body':
		v, f = half(v, f)
		v, f = decimated(v, f, BODY)
		rim = np.array(sorted({i for loop in rims(f) for i in loop}))
		off = abs(v[rim, 0])
		print('alpha: %d corners down its middle, %.3f off it at most' % (len(rim), off.max()))
		v[rim[off < .4], 0] = 0
	elif name.startswith('head'):
		v, f = decimated(v, f, HEAD)
	slim[name] = tidy(v, f)
SIDES = {'body': 2, 'mainleg': 2, 'light': 2}

# ---- paint: sRGB, a colour for each part of it and paint ----
WHITE, SLATE, DARK, BLACK, GLASS, YELLOW = (226, 228, 226), (104, 118, 134), (58, 64, 76), (26, 28, 34), (34, 48, 70), (240, 186, 44)
MAIN = {'Red': (186, 32, 32), 'Blue': (34, 78, 164), 'Green': (98, 122, 78)}
# What is in its main colour, by the paint; all the rest is white. From the Battloids' pictures
# (official): the arms and wings of each are its own.
COLOURED = {
	'Red': {'back', 'box', 'end', 'fin', 'wing', 'thigh', 'shin', 'foot', 'waist', 'head'},
	'Blue': {'back', 'end', 'fin', 'wing', 'shin', 'foot', 'waist', 'head'},
	'Green': {'back', 'box', 'end', 'fin', 'wing', 'waist', 'pod', 'foot', 'head'},
}
WINDSCREEN = [(-37.3, -22), (-37.3, -14), (-27.9, -14), (-27.6, -17.2), (-24.8, -21.9), (-34.5, -23)]
CANOPY = [(-26.8, -16.6), (-20, -13), (-10.2, -13), (-13.5, -20.6), (-15, -21.5), (-23.9, -21.9)]


# How high the nose's two colours meet.
NOSE_LINE = -30.2


def inside(points, outline):
	a, b = points.T
	odd = np.zeros(len(points), bool)
	for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1]):
		if z0 != z1:
			odd ^= ((z0 > b) != (z1 > b)) & (a < (x1 - x0) * (b - z0) / (z1 - z0) + x0)
	return odd


def parts_of(p, n):
	"""The part of the body each point is of."""
	x, y, z = abs(p[:, 0]), p[:, 1], p[:, 2]
	part = np.full(len(p), 'belly', dtype='U8')

	def say(name, where):
		part[where] = name
	leg = (z < np.where(y < 10, -28.6, -25.2)) & (x > 5) & (x < 25) & (y > -15) & ~((x > 18.5) & (z > -30.3))
	# The nose is parted along its side; decks and wings are white underneath alone.
	say('back', np.where((x < 6.4) & (y < -8), z > NOSE_LINE, (n[:, 2] > -.7) & (z > -31.5)))
	say('wing', (x > 18.8) & ~leg & (n[:, 2] > -.7) & (y > -9))
	say('chest', leg & (y < 9.8))
	say('intake', leg & (y < -8.4))
	say('thigh', leg & (y >= 9.8) & (y < 23.6))
	say('shin', leg & (y >= 23.6))
	say('foot', leg & (y > 52) & (x < 17.5))
	say('tip', leg & (y > 69.3))
	say('pod', leg & (z < -35) & (n[:, 2] < -.3) & (y > 9.8) & (y < 54))
	# The hollow its head is folded into.
	say('steel', (x < 4.7) & (y > -30) & (y < -9.5) & (z < -24) & (z > -31.5) & (n[:, 2] < -.2))
	say('chest', (x < 6) & (z < -28) & (y > -10) & (y < 9))
	say('waist', (x < 4.6) & (z < -30) & (y > 9) & (y < 29))
	say('steel', (x < 12.2) & (y > 10.4) & (y < 15) & (z < -36.5) & (x > 3.6))
	say('steel', (n[:, 1] > .5) & (x < 8.4) & (z < -29.7) & (z > -38) & (y > 49) & (y < 56))
	say('box', (z > -24.7) & (x > 5.6) & (x < 16.6) & (y > 7.8))
	# The forearm, from its joint with the shoulder on.
	say('end', (z > -24.7) & (x > 5.6) & (x < 16.6) & (y > 28 + (-13.9 - z) * .5))
	say('fin', (z > -11.9) & (y > 25))
	say('fintip', (z > -2.6) & (y > 25))
	return part


def colours(name):
	v, f = fine[name]
	face = flat(v, f)[0]
	if name == 'light':
		def lit(points, who, share):
			middle = np.where((points[:, 2] > -25)[:, None], np.array(ROUND), np.array(SQUARE))
			off = np.linalg.norm(points[:, [0, 2]] - middle, axis=1)[:, None] / 2.3
			c = np.array((255, 252, 240.)) + (np.array((110, 190, 255.)) - (255, 252, 240)) * np.clip(off, 0, 1) ** 1.6
			return np.tile(c / 255, (1, 3))
		return lit
	crease = bends(v, f)
	fold = crease[0][crease[2] < -32]
	# A point every so often along each, so a long line is drawn whole.
	along = [np.linspace(v[a], v[b], 2 + int(np.linalg.norm(v[a] - v[b]) / .15)) for a, b in fold]
	along = np.concatenate(along) if along else np.array([[1e6, 0, 0]])
	seam = KDTree(len(along))
	for i, p in enumerate(along):
		seam.insert(p, i)
	seam.balance()
	solid = trees['Z'] if name == 'body' else BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
	sky = skylight(solid, v, f, sphere(48), 9, 6 if name == 'body' else 2)

	def colour(points, who, share):
		n, x = face[who], abs(points[:, 0])
		y, z = points[:, 1], points[:, 2]
		side = points[:, [1, 2]]
		light = (sky[f[who]] * share).sum(1)
		out = []
		for paint in KINDS.values():
			own = MAIN[paint]
			c = np.repeat(np.array(WHITE, 'd')[None], len(points), 0)
			if name == 'body':
				part = parts_of(points, n)
				c[np.isin(part, list(COLOURED[paint]))] = own
				# The long line down the nose, softened over a texel or two so it has no teeth.
				nose = (x < 6.4) & (y < -8) & np.isin(part, ('back', 'belly'))
				c[nose] = np.array(WHITE) + (np.array(own) - WHITE) * np.clip((z[nose] - NOSE_LINE) / .5 + .5, 0, 1)[:, None]
				c[np.isin(part, ('intake', 'steel'))] = SLATE
				c[(part == 'intake') & (light < .42)] = BLACK
				# The marks in the show's yellow: beside each knee, and on top of each arm.
				c[(y > 25.4) & (y < 32.7) & (z > -35.2) & (z < -32.7) & (n[:, 0] * np.sign(points[:, 0]) > .7) & (x > 14)] = YELLOW
				c[(abs(y - 20.4) < 2.4) & (abs(x - 10.8) < 1.2) & (n[:, 2] > .8) & (z > -14)] = YELLOW
				# The roundel on each arm.
				off = np.hypot(y - 27.4, z + 19.65)
				c[np.isin(part, ('box', 'end')) & (off < 3.1) & (n[:, 0] * np.sign(points[:, 0]) > .7)] = BLACK
				tri = inside(side, [(25.9, -17.6), (29.7, -19.65), (25.9, -21.7)])
				c[np.isin(part, ('box', 'end')) & tri & (n[:, 0] * np.sign(points[:, 0]) > .7)] = WHITE
				nozzle = (np.hypot(x - ROUND[0], z - ROUND[1]) < 3.1) & (y > 46) & (y < 57)
				c[nozzle] = DARK
				glass = (x < 5.8) & (inside(side, WINDSCREEN) | inside(side, CANOPY))
				c[glass] = GLASS
				c[(x < 4.9) & (y > -5.6) & (y < -1) & (z > -21.5) & (n[:, 1] > .35)] = DARK
			elif name.startswith('head'):
				c[:] = own
				# Its face, which looks up into the nose, and the neck.
				c[z > -31.5] = WHITE
				c[(y > -13) & (z > -36)] = SLATE
			else:
				c[:] = SLATE
				hub = np.hypot(y - (NOSE_LEG if name == 'noseleg' else MAIN_LEG)[1], z - GROUND - (r if name == 'noseleg' else R))
				tyre = (z < GROUND + 2 * R + .1) & (hub > (r if name == 'noseleg' else R) * .56) & (x > .7)
				c[tyre] = BLACK
				c[(z > GROUND + 2 * R + .5)] = WHITE
			line = np.array([seam.find(p)[2] for p in points])
			drawn = np.clip(1.3 - line / .2, 0, 1)[:, None] * .55
			c = c + (np.array(BLACK) - c) * drawn
			out.append(c / 255 * (.66 + .34 * np.clip(light / .6, 0, 1))[:, None])
		return np.concatenate(out, 1)
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 9)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
	print('alpha: %s painted, %.0f s' % (name, time.time() - BEGAN))
print('alpha: %.0f%% of the sheet used' % (100 * (done > 0).mean()))
sheet = bled(sheet, done)

# ---- the file ----
frame = np.array([[SCALE, 0, 0, 0], [0, 0, SCALE, HEIGHT], [0, -SCALE, 0, 0], [0, 0, 0, 1]], 'd')
turned = frame[:3, :3] / SCALE


def dressed(names):
	out = []
	for n in names:
		v, f = slim[n]
		normals = (corner_normals(v, f) if n in ('noseleg', 'mainleg', 'light') else smooth_from(v, f, *fine[n])).reshape(-1, 3) @ turned.T
		p, uv = at(v[f.ravel()], frame), uvs[n].reshape(-1, 2) * [1, -1] + [0, 1]
		out.append((p, normals, uv, np.zeros(len(p), int)))
		if SIDES.get(n) == 2:
			flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
			out.append(((p * [-1, 1, 1])[flip], (normals * [-1, 1, 1])[flip], uv[flip], np.zeros(len(p), int)))
	return [np.concatenate(x) for x in zip(*out)]


body = dressed(['body', 'noseleg', 'mainleg'])
print('alpha: %s m wide, high, long' % np.ptp(body[0], 0).round(2))
write_glb(os.path.join(OUT, 'alpha.glb'), NAME, 'tools/assets/blender/alpha_fighter.py', [('Body', None, np.eye(4))], [
	(NAME + ' body', NAME + 'Red', *body),
	*((NAME + ' head' + paint, NAME + paint, *dressed(['head' + k])) for k, paint in KINDS.items()),
	(NAME + ' engines', NAME + 'Engines', *dressed(['light'])),
], {NAME + paint: png(sheet[..., i * 3:i * 3 + 3], OUT) for i, paint in enumerate(KINDS.values())})
print('alpha: %.0f s' % (time.time() - BEGAN))
