# Rook's Cyclone armour (#3249): DREAMTOYS' print of the VR-038 (Cults, CC BY-NC-SA 4.0;
# CREDITS.md), a 3D printer's figure in one fused skin, taken apart, painted and cut down
# to one GLB the asset pipeline bakes (tools/assets/config.ts). Made as the other armoured
# rider is (armoured_rider.py), and jointed like him, so he and she share their moves.
#
# Run with Blender 5.3 (assets/private.md), about two minutes:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/rook_cyclone.py -- <the STL> <out dir> [draft]
#
# What it does:
#  - **Reads its left half**; the right is its mirror, but for the right hand.
#  - **Finds its plates** along the creases between them: `PLATES` says which limb each is
#    on and what it is painted.
#  - **Cuts free** each limb along those creases, and closes what that opens. The long guards
#    at her hips are cut from them on a plane and go with the thighs.
#  - **Rounds** the flat the print has on top of each tyre.
#  - **Closes the right hand** round the grip of the Gallant (#3245), which is a file of its
#    own: joint `gun` is where it goes. The print's hands are open and empty.
#  - **Paint**, off the two colour stills on robotech.com's VR-038 page: brick-red machine,
#    cream thighs and gauntlets, blue-grey arms and hubs, a pale helmet, a dark shut visor.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'RookCyclone'
# To the top of the wheels, legs straight. Standing, 6 cm down on its knees
# (armouredRiderMoves.ts), that is 1.66 m: the VR-038 is 2.1 m where the player's VR-052 is
# 2.5, and that stands 1.97 in the game.
HEIGHT = 1.717
TRIANGLES = 32000
SHEET = 512 if DRAFT else 2048
# The maker's figure is about 1 high; printed.py's reaches are for one of 100.
U = 100

# ---- paint: sRGB ----
RED, DEEP, CREAM, GREY = (170, 56, 40), (92, 30, 26), (226, 219, 194), (142, 152, 180)
PALE, STEEL, GUNMETAL, SUIT = (192, 198, 210), (170, 174, 182), (78, 82, 94), (50, 51, 62)
RUBBER, INK, VISOR, GLINT = (32, 32, 40), (22, 22, 28), (40, 34, 62), (124, 112, 164)
FLASH = (255, 214, 130)

# Every plate over 3 square cm of the print, by its middle: (middle, limb, paint).
PLATES = [
	((.137, .919, -.114), 'chest', RUBBER), ((.090, .605, .099), 'hips', RED), ((.288, .598, .085), 'lower_arm', RED),
	((.067, .110, .034), 'foot', RED), ((.069, .326, .043), 'lower_leg', RED), ((.056, .670, -.126), 'chest', STEEL),
	((.130, .035, .135), 'foot', RED), ((.077, .519, .084), 'upper_leg', CREAM), ((.139, .864, .101), 'chest', RED),
	((.250, .572, .072), 'lower_arm', CREAM), ((.035, .954, .059), 'head', PALE), ((.088, .427, .119), 'kneecap', RED),
	((.103, .748, .028), 'chest', SUIT), ((.218, .775, -.115), 'chest', PALE), ((.046, .032, .011), 'foot', GUNMETAL),
	((.039, .870, -.118), 'chest', GUNMETAL), ((.249, .527, .088), 'hand', SUIT), ((.225, .901, -.094), 'chest', GREY),
	((.037, .800, .154), 'chest', RED), ((.191, .799, .059), 'upper_arm', GREY), ((.205, .642, .045), 'lower_arm', GREY),
	((.147, .813, .061), 'upper_arm', GREY), ((.191, .907, -.094), 'chest', STEEL), ((.113, .731, .126), 'chest', RED),
	((.173, .739, .046), 'upper_arm', SUIT), ((.270, .894, -.094), 'chest', GREY), ((.128, .545, .083), 'upper_leg', RED),
	((.288, .835, -.124), 'chest', PALE), ((.023, .986, -.080), 'chest', GUNMETAL), ((.191, .708, .031), 'upper_arm', CREAM),
	((.015, .435, .037), 'lower_leg', STEEL), ((.099, .748, .172), 'chest', GREY), ((.074, .229, .084), 'lower_leg', GREY),
	((.064, .427, .014), 'lower_leg', STEEL), ((.110, .858, .163), 'chest', RED), ((.289, .825, -.088), 'chest', PALE),
	((.069, .588, .089), 'hips', SUIT), ((.139, .438, .069), 'upper_leg', RED), ((.049, .211, -.025), 'lower_leg', STEEL),
	((.105, .207, .005), 'lower_leg', STEEL), ((.008, .206, .024), 'lower_leg', STEEL), ((.080, .948, -.103), 'chest', STEEL),
	((.046, .917, -.009), 'chest', GUNMETAL), ((.093, .686, -.071), 'chest', GUNMETAL), ((.284, .885, -.096), 'chest', GUNMETAL),
	((.029, .881, .071), 'head', SUIT), ((.198, .689, .009), 'upper_arm', SUIT), ((.129, .858, .060), 'chest', INK),
	((.272, .477, .107), 'hand', SUIT), ((.046, 1.010, .056), 'head', GREY), ((.273, .475, .088), 'hand', SUIT),
	((.004, .205, .022), 'lower_leg', INK), ((.139, .886, .078), 'chest', INK), ((.228, .763, -.117), 'chest', INK),
	((.051, .657, -.127), 'chest', INK), ((.024, .900, .041), 'head', SUIT), ((.119, .617, .087), 'hips', RED),
	((.108, .205, .008), 'lower_leg', INK), ((.260, .845, -.105), 'chest', INK), ((.093, .165, .098), 'foot', DEEP),
	((.082, .709, .049), 'chest', INK), ((.250, .603, .058), 'lower_arm', INK), ((.128, .813, .059), 'chest', INK),
	((.090, .114, .100), 'foot', INK), ((.025, .434, .035), 'lower_leg', STEEL), ((.132, .445, .072), 'kneecap', INK),
	((.034, .432, .037), 'lower_leg', STEEL), ((.320, .525, .100), 'lower_arm', DEEP), ((.079, .636, .171), 'hips', DEEP),
	((.087, .321, .106), 'lower_leg', DEEP), ((.110, .843, .176), 'chest', DEEP), ((.151, .623, .085), 'hips', DEEP),
	((.001, .427, .036), 'lower_leg', STEEL), ((.057, .410, .099), 'kneecap', INK), ((.040, .911, .088), 'head', INK),
	((.205, .551, .073), 'lower_arm', INK), ((.006, .808, .179), 'chest', DEEP),
]
TYRE, HIPS, HELMET = 0, 1, 10
# The long guards beside her thighs are cut from her hips here, further out and lower than
# this, and swing with the thigh: she could not step past them.
GUARD = (.112, .607)
CENTRE = ('hips', 'chest', 'head')
# limb: (its parent, where it turns, its share of the budget per area)
JOINTS = {
	'hips': (None, (0, .575, .08), .9),
	'spine': ('hips', (0, .66, .07), 0),
	'chest': ('spine', (0, .7, .06), 1.1),
	'neck': ('chest', (0, .86, .05), 0),
	'head': ('neck', (0, .885, .05), 1.5),
	'upper_arm': ('chest', (.165, .81, .058), .8),
	'lower_arm': ('upper_arm', (.198, .69, .02), 1),
	'hand': ('lower_arm', (.243, .545, .075), 1.6),
	'upper_leg': ('hips', (.072, .575, .085), .7),
	'lower_leg': ('upper_leg', (.07, .425, .085), 1),
	'kneecap': ('lower_leg', (.07, .425, .085), 1),
	'foot': ('lower_leg', (.07, .207, .01), .9),
}
MIRROR = np.diag([-1., 1, 1, 1])

# ---- its plates ----
bpy.ops.wm.read_factory_settings(use_empty=True)
v, f = stl(SRC)
v, f, left = sliced(v, f, (0, 0, 0), (1, 0, 0))
v[abs(v[:, 0]) < 2e-4, 0] = 0
v, f = tidy(v, f[left])
v, f, _ = sliced(v, f, (0, GUARD[1], 0), (0, 1, 0), lambda m: (m[:, 0] > GUARD[0]) & (m[:, 0] < .165) & (abs(m[:, 1] - GUARD[1]) < .05))
of, (_, area), mid = plates(v, f, 6, .0003), flat(v, f), v[f].mean(1)
middles = np.stack([np.bincount(of, area * mid[:, k]) for k in range(3)], 1) / np.bincount(of, area)[:, None]
away = np.linalg.norm(middles[:, None] - np.array([p[0] for p in PLATES]), axis=2)
print('rook: %d plates, the furthest %.4f from where it is expected' % (len(middles), away.min(1).max()))
if away.min(1).max() > .01 or len(set(away.argmin(1))) != len(PLATES):
	raise SystemExit('rook: these are not the plates PLATES describes')
of = away.argmin(1)[of]
limbs = list(JOINTS)
limb = np.array([limbs.index(p[1]) for p in PLATES])[of]
limb[(of == HIPS) & (mid[:, 0] > GUARD[0]) & (mid[:, 1] < GUARD[1])] = limbs.index('upper_leg')
v = v * U

# ---- the tyre, round on top ----
those = np.unique(f[of == TYRE])
p = v[those]
axle = np.linalg.svd(p - p.mean(0), full_matrices=False)[2][2]
ring, left = ring_fit(p[p[:, 1] < 102], (p.max(0) + p.min(0)) / 2, axle)
print('rook: the tyre is a ring %.2f by %.2f, out by %.2f at its worst tenth' % (ring[6], ring[7], np.percentile(left, 90)))
top = those[p[:, 1] > 101]
along, far, rim = ring_off(v[top], ring[:3], unit(ring[3:6]))
tube = ring[:3] + rim / far[:, None] * ring[6]
off = v[top] - tube
grown = tube + off * (ring[7] / np.linalg.norm(off, axis=1))[:, None]
v[top] += (grown - v[top]) * np.clip((v[top, 1] - 101) / 2, 0, 1)[:, None]
whole_v, whole_f = v, f
whole = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
scale = HEIGHT / whole_v[:, 1].max()

# ---- each limb by itself, closed ----
# What a lid is painted, where bent joints show it: as what it closes. The rest are dark.
LIDS = {'upper_leg': CREAM, 'lower_leg': GREY, 'hips': RED, 'kneecap': DEEP}
fine = {}
for n, name in enumerate(limbs):
	if not (limb == n).any():
		continue
	piece = tidy(v, ragged(f[limb == n]))
	if name in CENTRE:
		piece = both(*piece)
	holes = [len(r) for r in rims(piece[1])]
	piece = capped(*piece)
	print('rook: %-9s %6d triangles, openings closed %s, left %d' % (name, len(piece[1]), sorted(holes)[-6:], len([r for r in rims(piece[1]) if len(r) > 3])))
	fine[name] = piece

# ---- the right hand, closed round the Gallant's grip ----
# All in the left hand's frame, then mirrored. The fingers run out along `ALONG`, the palm
# looks along `PALM` and the first finger is on the `FRONT` side.
CM = .01 / scale
hand = fine['hand'][0]
KNUCKLE = np.array((25.6, 49.6, 9.2))
ALONG = unit(hand[hand[:, 1] < np.percentile(hand[:, 1], 8)].mean(0) - KNUCKLE)
FRONT = unit(np.array((0, 0, 1.)) - ALONG[2] * ALONG)
PALM = -np.cross(FRONT, ALONG)
PALM = PALM * -np.sign(PALM[0])
# How far the middle of a finger bends round the middle of the grip, and how far round.
ROUND, FURTHEST = 2.9 * CM, 2.75
GRIP = KNUCKLE + PALM * ROUND


def gripped(p):
	off = p - KNUCKLE
	s, h, c = off @ ALONG, off @ PALM, off @ FRONT
	# The thumb and the palm stay; the fingers are what goes on past the knuckles on the back's side.
	finger = (s > -.6 * CM) & (h < 1.7 * CM + .15 * s)
	bent = np.clip((s + .6 * CM) / ROUND, 0, FURTHEST)
	on = s + .6 * CM - bent * ROUND
	r = ROUND - h
	# The frame they go through is open 75 mm, less than they are wide.
	c = c * (1 - .26 * np.clip((s + 1.5 * CM) / (3 * CM), 0, 1))
	q = GRIP - .6 * CM * ALONG + (r * np.sin(bent) + on * np.cos(bent))[:, None] * ALONG + (on * np.sin(bent) - r * np.cos(bent))[:, None] * PALM + c[:, None] * FRONT
	return np.where(finger[:, None], q, p)


fine['grip'] = mirrored(gripped(hand), fine['hand'][1])
RIGHT = ('grip', 'flash')
print('rook: apart in %.0f s' % (time.time() - BEGAN))

# ---- slim: the left half of each, its cut edge kept on the middle ----
halves = {n: half(*fine[n]) if n in CENTRE else fine[n] for n in fine}
share = {n: JOINTS['hand' if n == 'grip' else n][2] * flat(*halves[n])[1].sum() ** .8 for n in fine}
k = TRIANGLES / sum(share[n] * (1 if n in ('hand', 'grip') else 2) for n in fine)
slim = {}
for n, (pv, pf) in halves.items():
	sv, sf = decimated(pv, pf, int(share[n] * k))
	if n in CENTRE:
		rim = np.unique([i for loop in rims(sf) for i in loop]).astype(int)
		rim = rim[abs(sv[rim, 0]) < .6]
		sv[rim, 0] = 0
	slim[n] = sv, sf
print('rook: %.0f s,' % (time.time() - BEGAN), {n: len(x[1]) for n, x in slim.items()})

# ---- where the gun is, and the flash at its muzzle ----
# As its own file has it: barrel +z, its left +x, its sight +y (render/city/blasterModel.ts).
FLIP = np.array((-1., 1, 1))
gun = np.eye(4)
gun[:3, 2], gun[:3, 1] = ALONG * FLIP, FRONT * FLIP
gun[:3, 0] = np.cross(gun[:3, 1], gun[:3, 2])
gun[:3, 3] = (GRIP - .7 * CM * FRONT) * FLIP
MUZZLE = np.array((.0014, .048, .2513)) / scale
me = bpy.data.meshes.new('flash')
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
bm.to_mesh(me)
fv, ff = arrays(me)
fine['flash'] = slim['flash'] = at(fv * np.array((2.4, 2.4, 6.5)) * CM + MUZZLE + (0, 0, 5.5 * CM), gun), ff
print('rook: the gun points', ALONG.round(4).tolist())


# ---- paint ----
def tree_of(names):
	vs, fs, n0 = [], [], 0
	for n in names:
		for s in range(1 if n in (*CENTRE, *RIGHT, 'hand') else 2):
			pv, pf = decimated(*fine[n], 20000)
			if s:
				pv, pf = mirrored(pv, pf)
			vs.append(pv)
			fs.append(pf + n0)
			n0 += len(pv)
	return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)


solid = tree_of([n for n in fine if n != 'flash'])
rays = sphere(48)
TINT = np.array([p[2] for p in PLATES], 'd')
seams = seam_tree(whole_v, whole_f, of)
nowhere = seam_tree(whole_v[:3] + 1e6, np.array([(0, 1, 2), (1, 0, 2)]), np.array((0, 1)))
DOME = (0, 95.4, 5.9)


def colours(name):
	fv, ff = fine[name]
	if name == 'flash':
		return lambda points, who, share: np.repeat(np.array(FLASH, 'd')[None] / 255, len(points), 0)
	sky = skylight(solid, fv, ff, rays, 22, 200 if DRAFT else 8)
	ridge = ridges(fv, ff)
	plate = np.full(len(ff), -1) if name == 'grip' else plate_under(whole, of, fv, ff)

	def colour(points, who, share):
		mine = plate[who]
		c = np.where((mine < 0)[:, None], np.array(LIDS.get(name, SUIT)) * (1. if name == 'grip' else .8), TINT[mine])
		q = np.abs(points) * [1, 0, 0] + points * [0, 1, 1]
		if name == 'upper_leg':
			# The guard's, not the thigh's.
			c[(mine < 0) & (q[:, 0] > GUARD[0] * U) & (q[:, 1] > 45)] = RED
		if name == 'head':
			off = q - DOME
			round_ = np.degrees(np.arctan2(off[:, 0], off[:, 2]))
			up = np.degrees(np.arctan2(off[:, 1], np.hypot(off[:, 0], off[:, 2])))
			dome = mine == HELMET
			# A shut visor, wide at the brow and down to a point at the chin, in a dark frame.
			inside = np.minimum(34 - round_ * .16 - up, 62 - round_ + np.minimum(0, up + 6) * 1.7)
			c[dome & (inside > -3.5)] = GUNMETAL
			c[dome & (inside > 0)] = VISOR
			c[dome & (inside > 5) & (up > 6) & (up < 24) & (abs(round_ - 27 - up * .5) < 7)] = GLINT
		drawn = inked(c, points, ridge, nowhere if name == 'grip' else seams, (sky[ff[who]] * share).sum(1), INK)
		# Glass has no worn edges, and the thigh's own lid is out in the light once a knee bends.
		clean = (c == VISOR).all(1) | (c == GLINT).all(1) | ((mine < 0) & (name == 'upper_leg'))
		drawn[clean] = c[clean] / 255 * (1. if name == 'head' else .86)
		return drawn
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('rook: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

# ---- the file ----
# The middle of its feet is the origin.
frame = np.diag([scale, scale, scale, 1.]) @ move((0, 0, -7))
joints = []
for s, tag in ((0, '_L'), (1, '_R')):
	for name, (parent, where, _) in JOINTS.items():
		centred = name in (*CENTRE, 'spine', 'neck')
		if s and centred:
			continue
		m = np.eye(4)
		m[:3, 3] = at(np.array(where, 'd') * U * [-1 if s else 1, 1, 1], frame)
		joints.append((name if centred else name + tag, parent if parent in (None, *CENTRE, 'spine', 'neck') else parent + tag, m))
m = gun.copy()
m[:3, 3] = at(gun[:3, 3], frame)
joints.append(('gun', 'hand_R', m))
order = {j[0]: i for i, j in enumerate(joints)}


def dressed(names):
	out = []
	for n in names:
		sv, sf = slim[n]
		normals = smooth_from(sv, sf, *fine[n], settled(*fine[n])).reshape(-1, 3)
		if n in CENTRE:
			# The two halves meet in one surface.
			on_it = abs(sv[sf.ravel(), 0]) < 1e-6
			normals[on_it, 0] = 0
			normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
		uv = uvs[n].reshape(-1, 2) * [1, -1] + [0, 1]
		for s in range(1 if n in (*RIGHT, 'hand') else 2):
			p, q, w = at(sv[sf.ravel()], frame), normals, uv
			if s:
				flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
				p, q, w = at(p, MIRROR)[flip], (q * [-1, 1, 1])[flip], w[flip]
			holder = {'grip': 'hand_R', 'flash': 'gun'}.get(n) or (n if n in CENTRE else n + ('_R' if s else '_L'))
			out.append((p, q, w, np.full(len(p), order[holder])))
	return [np.concatenate(x) for x in zip(*out)]


write_glb(os.path.join(OUT, 'rook.glb'), NAME, 'tools/assets/blender/rook_cyclone.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n != 'flash'])),
	(NAME + ' flash', NAME + 'Flash', *dressed(['flash'])),
], png(sheet, OUT))
print('rook: done in %.0f s' % (time.time() - BEGAN))
