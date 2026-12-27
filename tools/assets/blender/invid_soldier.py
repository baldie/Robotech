# The Invid Soldier (#3255): BrunoJavierLorenzaLE3's "INVID ENFORCER FINAL" (Cults, MIT;
# CREDITS.md), a 3D printer's figure in one fused skin, taken apart, painted and cut down
# to one GLB the asset pipeline bakes (tools/assets/config.ts). The Enforcer of that name
# in the game is another machine (enforcer.py): this is the man-shaped one.
#
# Run with Blender 5.3 (assets/private.md), about a minute and a half:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/invid_soldier.py -- <the STL> <out dir> [draft]
#
# What it does:
#  - **Reads its left half**; the right is its mirror, but for the small stud high on the
#    left of its chest, which the drawings have on that side only.
#  - **Finds its plates** along the creases between them, coarsely and then finer in each
#    limb: `LIMBS` says which plate goes with which joint.
#  - **Cuts free** each limb along those creases, and closes what that opens: a ball where
#    the shoulder's was sunk in the body, a root in each socket so nothing shows as it bends.
#  - **Paint**, off robotech.com's two colour stills: dark green, with a pale blue-green
#    head, chest plate, upper arms and hips, and a red eye in a red band.
#  - **Joints.** One for each piece, every corner held by one: armour does not bend.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'InvidSoldier'
# With its legs dead straight. Standing, a little down on its knees and its feet forward
# (soldierMoves.ts), that is the official 2.3 m (Canon.md).
HEIGHT = 2.32
# Under the Scout's 9,780: there would be several at once.
TRIANGLES = 9300
SHEET = 512 if DRAFT else 1024
# It is worked on 100 high.
U = 100

# ---- paint: sRGB ----
GREEN, DEEP, PALE, MINT = (38, 124, 80), (22, 78, 56), (150, 216, 220), (112, 206, 178)
INK, HOLLOW, STEEL, LILAC = (14, 20, 24), (20, 30, 30), (104, 138, 140), (124, 118, 150)
RED, BAND, SPARK, FLASH = (232, 44, 26), (214, 40, 26), (255, 196, 150), (255, 246, 214)

# The plates, by their numbers (`plates` counts them the same way every time), as
# (coarse plate, finer one in it) once the arm, the leg, the body and the head are gone
# over again at a finer crease.
BODY, ARM, HEAD, EYE, LEG = (0, 1, 4, 6, 8, 9, 10, 11, 12, 13, 14), (2,), (5,), (7,), (15,)
FINER = {'body': (BODY, 3.5, 1.5), 'arm': (ARM, 5, 3), 'head': (HEAD, 4, 1), 'leg': (LEG, 4, 3)}
# limb: what of a finer group is on it, and which coarse plates are whole. The first of each group has the rest.
LIMBS = {'body': ('body', None, ()), 'head': ('head', None, ()), 'eye': (None, None, EYE),
	'upper_arm': ('arm', (0, 1, 2, 3), ()), 'lower_arm': ('arm', None, (3, 17)),
	'upper_leg': ('leg', (0, 1, 2, 4), ()), 'foot': ('leg', (11,), (19, 20)), 'lower_leg': ('leg', None, (16, 18))}
# To know the print by: how many coarse plates, and each finer group's.
COUNT = {'': 21, 'body': 54, 'arm': 9, 'head': None, 'leg': 12}
TINT = {
	('body', 11): PALE, ('body', 12): STEEL, ('body', 14): PALE, ('body', 0): STEEL, ('body', 23): INK, ('body', 21): STEEL, ('body', 7): DEEP,
	**{('body', n): INK for n in (3, 5, 8, 9, 10, 13, 16, 17, 18, 19, 20, 22, 25, 26, 27, 28, 30, 31, 33, 34)},
	('arm', 1): INK, ('arm', 2): PALE, ('arm', 3): PALE, ('arm', 5): INK, ('arm', 6): LILAC, ('arm', 7): INK, ('arm', 8): INK,
	('leg', 0): PALE, ('leg', 2): INK, ('leg', 4): INK, ('leg', 9): INK, ('leg', 10): INK, ('leg', 11): STEEL,
	('', 3): LILAC, ('', 17): LILAC, ('', 16): STEEL, ('', 18): STEEL, ('', 19): STEEL, ('', 20): STEEL, ('', 7): RED,
}
CENTRE = ('body', 'head', 'eye')
# joint: (its parent, where it turns, its piece, that piece's share of the budget per area)
JOINTS = {
	'Body': (None, (0, 65.6, 0), 'body', 1),
	'Head': ('Body', (0, 90, -1.5), 'head', 1.35),
	'Eye': ('Head', (0, 89.7, 10.9), 'eye', 1.1),
	'Arm': ('Body', (12.6, 78.4, -2.4), 'upper_arm', .95),
	'Fore': ('Arm', (17, 73, -1), 'lower_arm', 1.05),
	'Thigh': ('Body', (4.6, 65.6, -.2), 'upper_leg', .8),
	'Shin': ('Thigh', (8.4, 48.5, -1), 'lower_leg', .85),
	'Foot': ('Shin', (13, 7, 1), 'foot', .7),
}
# The stud on its left breast, as `flattened` finds it: its middle and how wide.
STUD, STUD_R = (2.05, 80.9), .95
# The two slots down the chest plate: half as wide as they are, and from where to where up it.
SLOTS = ((.82, 75.1, 80.6), (.72, 66.9, 70.6))
# The gun: over the hand, at the end of the forearm, and the way it points.
MUZZLE, BARREL = (15.4, 58.2, 17.2), unit((-.13, -.55, .82))
MIRROR = np.diag([-1., 1, 1, 1])

# ---- its plates ----
bpy.ops.wm.read_factory_settings(use_empty=True)
v, f = stl(SRC)
# The maker has it facing -y with z up.
v = v[:, [0, 2, 1]] * [1, 1, -1]
v[:, 1] -= v[:, 1].min()
v *= U / v[:, 1].max()
# Its one skin, without the two specks that float in it.
skin = spread(np.arange(len(f)), *edges(f)[1].T)
v, f = tidy(v, f[skin == np.bincount(skin).argmax()])
v, f = half(*decimated(v, f, 300000))
coarse = plates(v, f, 12, 3)
if coarse.max() + 1 != COUNT['']:
	raise SystemExit('soldier: %d plates, not the ones LIMBS describes' % (coarse.max() + 1))
limbs, limb, of = list(LIMBS), np.full(len(f), -1), coarse.copy()
tint = [TINT.get(('', n), GREEN) for n in range(COUNT[''])]
for name, (_, _, whole_ones) in LIMBS.items():
	limb[np.isin(coarse, whole_ones)] = limbs.index(name)
for group, (ids, crease, least) in FINER.items():
	those = np.flatnonzero(np.isin(coarse, ids))
	near = np.unique(f[those], return_inverse=True)
	fine_of = plates(v[near[0]], near[1].reshape(-1, 3), crease, least)
	if COUNT[group] not in (None, fine_of.max() + 1):
		raise SystemExit('soldier: %d plates in its %s, not the ones LIMBS describes' % (fine_of.max() + 1, group))
	of[those] = fine_of + len(tint)
	tint += [TINT.get((group, n), GREEN) for n in range(fine_of.max() + 1)]
	for name, (from_, some, _) in LIMBS.items():
		if from_ == group:
			took = np.isin(fine_of, some) if some else limb[those] < 0
			limb[those[took & (limb[those] < 0)]] = limbs.index(name)
	if any(LIMBS[n][0] == group and LIMBS[n][1] for n in limbs):
		# What the named ones left is the other's, whichever came first.
		rest = [n for n in limbs if LIMBS[n][0] == group and LIMBS[n][1] is None][0]
		for name, (from_, some, _) in LIMBS.items():
			if from_ == group and some:
				limb[those[np.isin(fine_of, some)]] = limbs.index(name)
TINT = np.array(tint, 'd')


def flattened(v):
	"""The stud pressed flat into the plate it is on, so its mirror is not on the other breast too."""
	off = np.hypot(v[:, 0] - STUD[0], v[:, 1] - STUD[1])
	front = v[:, 2] > 6
	ring = front & (off > STUD_R * 1.15) & (off < STUD_R * 2) & (v[:, 0] > .95)
	under = lambda p: np.stack([np.ones(len(p)), p[:, 0], p[:, 1], p[:, 0] ** 2, p[:, 1] ** 2, p[:, 0] * p[:, 1]], 1)  # noqa: E731
	fit = np.linalg.lstsq(under(v[ring]), v[ring, 2], rcond=None)[0]
	inside = front & (off < STUD_R * 1.15)
	v = v.copy()
	v[inside, 2] = under(v[inside]) @ fit
	return v, (under(np.array([[*STUD, 0.]])) @ fit)[0]


v, stud_z = flattened(v)
whole_v, whole_f = v, f
whole = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
scale = HEIGHT / v[:, 1].max()


# ---- each limb by itself, closed ----
def ball_of(p):
	"""The ball nearest points `p`: its middle and how wide."""
	fit = np.linalg.lstsq(np.c_[2 * p, np.ones(len(p))], (p ** 2).sum(1), rcond=None)[0]
	return fit[:3], math.sqrt(fit[3] + fit[:3] @ fit[:3])


SHOULDER, SHOULDER_R = ball_of(v[np.unique(f[of == COUNT[''] + 54])])
EYEBALL, EYEBALL_R = ball_of(v[np.unique(f[coarse == EYE[0]])])
print('soldier: its shoulder is a ball at %s, %.2f; its eye at %s, %.2f' % (SHOULDER.round(2), SHOULDER_R, EYEBALL.round(2), EYEBALL_R))
place = {j: np.array(where, 'd') for j, (_, where, _, _) in JOINTS.items()}
place['Arm'], place['Eye'] = SHOULDER, EYEBALL * [0, 1, 1]


def rings(way, those):
	"""For `capped`: rings (how far along `way`, how wide), each as it is from the rim; it wants each from the last."""
	last = [(0, 1), *those]
	return np.array(way, 'd'), [(b[0] - a[0], b[1] / a[1]) for a, b in zip(last, last[1:])]


def root(way, deep, wide=((.45, .95), (.8, .75), (1, .4))):
	return rings(np.array(way, 'd') * deep, wide)


def lid(name):
	"""How each opening of a limb is closed, asked with its rim."""
	def each(rim):
		middle, r = rim.mean(0), np.linalg.norm(rim - rim.mean(0), axis=1).mean()
		near = lambda j, by: np.linalg.norm(middle - place[j]) < by  # noqa: E731
		small = (np.zeros(3), None)
		if r < 1.2:
			return small
		if name == 'upper_arm':
			if near('Fore', 4):
				return root(unit(place['Fore'] - SHOULDER), 3.4)
			# The rest of the ball.
			way = unit(middle - SHOULDER)
			d = min(.95 * SHOULDER_R, (middle - SHOULDER) @ way)
			steps = [d + (SHOULDER_R - d) * s for s in (.35, .7, .95)]
			return rings(way, [(s - d, math.sqrt(max(0, SHOULDER_R ** 2 - s ** 2) / (SHOULDER_R ** 2 - d ** 2))) for s in steps])
		if name == 'lower_arm':
			return root(unit(np.array((17, 66, 1.)) - middle), 4, ((.5, 1), (1, .8)))
		if name == 'upper_leg':
			return root((.05, -1, 0), 6) if middle[1] < 56 else small
		if name == 'lower_leg':
			return root((.05, -1, 0), 7, ((.5, .97), (1, .7))) if middle[1] > 40 else small
		if name == 'foot':
			# Up into the trouser leg, so none shows daylight as the ankle turns.
			return rings((0, 1, 0), [(1, .97), (6.5, .7)])
		if name == 'body' and middle[0] > 5 and r > 4:
			return rings(unit(SHOULDER * [0, 1, 1] - middle), [(max(1., SHOULDER_R - np.linalg.norm(middle - SHOULDER) + .6), .95)])
		return small
	return each


fine = {}
for n, name in enumerate(limbs):
	piece = tidy(v, ragged(f[limb == n]))
	if name in CENTRE:
		piece = both(*piece)
	holes = [len(r) for r in rims(piece[1])]
	piece = capped(*piece, each=lid(name))
	print('soldier: %-9s %6d triangles, openings closed %s, left %d' % (name, len(piece[1]), sorted(holes)[-6:], len([r for r in rims(piece[1]) if len(r) > 3])))
	fine[name] = piece


def ball(middle, r, fine_by=2, stretch=(1, 1, 1)):
	me = bpy.data.meshes.new('ball')
	bm = bmesh.new()
	bmesh.ops.create_icosphere(bm, subdivisions=fine_by, radius=1)
	bm.to_mesh(me)
	bv, bf = arrays(me)
	return bv * r * np.array(stretch) + middle, bf


# The eye whole, so it can turn in its socket.
fine['eye'] = ball(EYEBALL * [0, 1, 1], EYEBALL_R, 4)
fine['stud'] = ball(np.array((*STUD, stud_z)), STUD_R * .8, 2)
# The light at the end of the forearm: round, and a little longer the way it points.
light, light_f = ball(np.zeros(3), 3.3)
fine['flash'] = light + np.outer(light @ BARREL, BARREL) * .35 + MUZZLE, light_f
LIGHTS = ('eye', 'flash')
print('soldier: apart in %.0f s' % (time.time() - BEGAN))

# ---- slim: the left half of each, its cut edge kept on the middle ----
halves = {n: half(*fine[n]) if n in CENTRE else fine[n] for n in fine}
SHARE = {piece: s for _, _, piece, s in JOINTS.values()}
slim = {'stud': ball(np.array((*STUD, stud_z)), STUD_R * .8, 1), 'flash': fine['flash']}
slim['eye'] = half(*ball(EYEBALL * [0, 1, 1], EYEBALL_R, 3))
want = {n: SHARE[n] * flat(*halves[n])[1].sum() ** .8 for n in SHARE if n != 'eye'}
k = (TRIANGLES - 2 * sum(len(slim[n][1]) for n in slim)) / 2 / sum(want.values())
for n in want:
	sv, sf = decimated(*halves[n], int(want[n] * k))
	if n in CENTRE:
		rim = np.unique([i for loop in rims(sf) for i in loop]).astype(int)
		rim = rim[abs(sv[rim, 0]) < .6]
		sv[rim, 0] = 0
	slim[n] = sv, sf
print('soldier: %.0f s,' % (time.time() - BEGAN), {n: len(x[1]) for n, x in slim.items()})


# ---- paint ----
def tree_of(names):
	vs, fs, n0 = [], [], 0
	for n in names:
		for s in range(1 if n in CENTRE else 2):
			pv, pf = decimated(*fine[n], 20000)
			if s:
				pv, pf = mirrored(pv, pf)
			vs.append(pv)
			fs.append(pf + n0)
			n0 += len(pv)
	return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)


solid = tree_of([n for n in fine if n not in ('flash', 'stud')])
rays = sphere(48)


def drawn_lines():
	"""As printed.py's `seam_tree`, but close enough together to draw a line and not a row of dots."""
	e, pair, bend = bends(whole_v, whole_f)
	line = e[(of[pair[:, 0]] != of[pair[:, 1]]) | (bend < -24)]
	points = np.concatenate([whole_v[line[:, 0]] * (1 - s) + whole_v[line[:, 1]] * s for s in np.linspace(0, 1, 6)[:-1]])
	tree = KDTree(len(points))
	for i, p in enumerate(points):
		tree.insert(p, i)
	tree.balance()
	return tree


seams = drawn_lines()
# What a lid is painted, where a bent joint shows it: a ball or a root as what it is the end of.
LIDS = {'upper_arm': GREEN, 'upper_leg': DEEP, 'foot': STEEL}


def evened(seen, faces):
	"""Without the odd corner that `skylight` found nobody near to ask for: as light as those round it."""
	for _ in range(3):
		total, count = np.zeros(len(seen)), np.zeros(len(seen))
		for a, b in ((0, 1), (1, 2), (2, 0)):
			np.add.at(total, faces[:, a], seen[faces[:, b]])
			np.add.at(count, faces[:, a], 1)
		mean = total / np.maximum(count, 1)
		seen = np.where(seen < mean - .12, mean, seen)
	return seen


def colours(name):
	fv, ff = fine[name]
	if name == 'flash':
		return lambda points, who, share: np.repeat(np.array(FLASH, 'd')[None] / 255, len(points), 0)
	if name == 'eye':
		def eye(points, who, share):
			c = np.repeat(np.array(RED, 'd')[None], len(points), 0)
			off = points - EYEBALL * [0, 1, 1]
			round_ = np.degrees(np.arccos(np.clip(off[:, 2] / np.linalg.norm(off, axis=1), -1, 1)))
			c[(round_ > 27) & (round_ < 33)] *= .4
			c[round_ < 27] = (255, 84, 44)
			c[round_ < 12] = SPARK
			c[round_ > 72] *= .55
			return c / 255
		return eye
	if name == 'stud':
		return lambda points, who, share: np.where((np.hypot(points[:, 0] - STUD[0], points[:, 1] - STUD[1]) < STUD_R * .5)[:, None], np.array(PALE), np.array(INK)) / 255
	# Asked from just off the skin: `solid` is a slimmer copy, and may stand a little proud of it.
	normals = corner_normals(fv, ff, 180)
	off = np.zeros_like(fv)
	np.add.at(off, ff.ravel(), normals.reshape(-1, 3))
	off = fv + off / np.maximum(np.linalg.norm(off, axis=1, keepdims=True), 1e-9) * .3
	sky = evened(skylight(solid, off, ff, rays, 22, 200 if DRAFT else 6), ff)
	# Its folds: what little of the sky a point sees past what is right beside it.
	folds = evened(skylight(solid, off, ff, rays, 4.5, 200 if DRAFT else 6), ff)
	ridge = ridges(fv, ff)
	plate = plate_under(whole, of, fv, ff)

	def colour(points, who, share):
		mine = plate[who]
		c = np.where((mine < 0)[:, None], np.array(LIDS.get(name, HOLLOW), 'd'), TINT[mine])
		q = np.abs(points) * [1, 0, 0] + points * [0, 1, 1]
		if name == 'upper_arm':
			# The root of its neck, not the ball's.
			c[(mine < 0) & (q[:, 1] < 74)] = PALE
		if name == 'body':
			for wide, low, high in SLOTS:
				c[(q[:, 0] < wide) & (q[:, 1] > low) & (q[:, 1] < high) & (q[:, 2] > 4)] = INK
			boss = np.hypot(q[:, 0], q[:, 1] - 73.6)
			c[(q[:, 2] > 7) & (boss < 1.75) & (boss > 1.2)] = INK
		if name == 'head':
			# Mint above and pale below, parted along its side, where the red band runs back from the eye.
			parted = 91.6 + (11 - q[:, 2]) * .33
			c[:] = np.where((q[:, 1] > parted)[:, None], MINT, PALE)
			c[mine < 0] = HOLLOW
			band = (abs(q[:, 1] - parted + .55) < .62) & (q[:, 2] > .8) & (q[:, 0] > 1.2)
			c[(abs(q[:, 1] - parted + .55) < .95) & (q[:, 2] > .4) & (q[:, 0] > 1.2)] = INK
			c[band] = BAND
			c[(q[:, 2] < -1.4) & (q[:, 2] > -4.4) & (q[:, 1] < parted - 1) & (q[:, 0] > 2)] = INK
		if name == 'lower_arm':
			# In the hand's opening.
			ahead = (q - MUZZLE) @ BARREL
			c[(mine >= 0) & (c == GREEN).all(1) & (ahead > -4) & ((sky[ff[who]] * share).sum(1) < .3)] = HOLLOW
		fold = np.clip((.66 - (folds[ff[who]] * share).sum(1)) / .2, 0, 1)[:, None]
		c = c + (np.array(INK) - c) * fold * (.85 if name in ('lower_leg', 'lower_arm', 'body') else .4)
		open_sky = (sky[ff[who]] * share).sum(1)
		done_ = inked(c, points, ridge, seams, open_sky, INK)
		# The red band has no worn edge down its middle, nor the pressed-out stud a line round it.
		clean = np.zeros(len(points), bool)
		if name == 'head':
			clean = band
		if name == 'body':
			clean = (np.hypot(q[:, 0] - STUD[0], q[:, 1] - STUD[1]) < STUD_R * 1.6) & (q[:, 2] > 6) & (c == PALE).all(1)
		done_[clean] = c[clean] / 255
		return done_
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('soldier: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

# ---- the file ----
# The middle of its feet is the origin.
frame = np.diag([scale, scale, scale, 1.]) @ move((0, 0, -2.2))
HELD = {piece: j for j, (_, _, piece, _) in JOINTS.items()}
HELD.update(stud='Body', flash='Fore')
joints = []
for s, tag in ((0, '.L'), (1, '.R')):
	for name, (parent, _, piece, _) in JOINTS.items():
		centred = piece in CENTRE
		if s and centred:
			continue
		m = np.eye(4)
		m[:3, 3] = at(place[name] * [-1 if s else 1, 1, 1], frame)
		over = parent if parent in (None, 'Body', 'Head') else parent + tag
		joints.append((name if centred else name + tag, over, m))
order = {j[0]: i for i, j in enumerate(joints)}


def dressed(names, sides=(0, 1)):
	out = []
	for n in names:
		sv, sf = slim[n]
		normals = smooth_from(sv, sf, *fine[n], None if n in ('stud', 'eye', 'flash') else settled(*fine[n])).reshape(-1, 3)
		if n in CENTRE:
			# The two halves meet in one surface.
			on_it = abs(sv[sf.ravel(), 0]) < 1e-6
			normals[on_it, 0] = 0
			normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
		uv = uvs[n].reshape(-1, 2) * [1, -1] + [0, 1]
		for s in (0,) if n == 'stud' else sides:
			p, q, w = at(sv[sf.ravel()], frame), normals, uv
			if s:
				flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
				p, q, w = at(p, MIRROR)[flip], (q * [-1, 1, 1])[flip], w[flip]
			holder = HELD[n] if HELD[n] in order else HELD[n] + ('.R' if s else '.L')
			out.append((p, q, w, np.full(len(p), order[holder])))
	return [np.concatenate(x) for x in zip(*out)]


write_glb(os.path.join(OUT, 'soldier.glb'), NAME, 'tools/assets/blender/invid_soldier.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n not in LIGHTS])),
	(NAME + ' eye', NAME + 'Eye', *dressed(['eye'])),
	(NAME + ' flashL', NAME + 'FlashL', *dressed(['flash'], (0,))),
	(NAME + ' flashR', NAME + 'FlashR', *dressed(['flash'], (1,))),
], png(sheet, OUT))
print('soldier: the gun points', BARREL.round(4).tolist())
print('soldier: done in %.0f s' % (time.time() - BEGAN))
