# The rider in Cyclone armour who isn't you (#3248): DREAMTOYS' "Cyclone Mospeada Robotech
# cartoon" (Cults, CC BY-NC-SA 4.0; CREDITS.md), a 3D printer's figure in one fused skin,
# taken apart, painted and cut down to one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/armoured_rider.py -- <the STL> <out dir> [draft]
#
# What it does:
#  - **Reads its left half**; the right is its mirror, paint and all.
#  - **Finds its plates.** The print is one skin, but every plate of the armour meets the
#    next in a crease. Cut along the creases it falls into 68 plates, and `PLATES` says which
#    limb each is on and what it is painted.
#  - **Cuts free** each limb along those creases, and closes what that opens. The shin is
#    cut from the kneecap and from the foot on a plane, where other plates hide it.
#  - **Fills** the round socket in the bottom of each tyre.
#  - **Joints** have the names of the player's own rider (cyclone.py), so the moves made for
#    that armour move this one. Every corner is held by one joint: the armour stays stiff.
#  - **Paint.** The print has none: mustard machine, bone-white body armour, a dark suit,
#    black tyres and a dark shut visor. Not the player's colours, so nobody mixes them up.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'ArmouredRider'
# To the top of the wheels with its legs straight: standing, knees bent (armouredRiderMoves.ts),
# that is the 1.97 m the player's armour stands in the game. Canon says 2.5 m, but nobody
# should tower over the player by accident (#3125, #3248).
HEIGHT = 2.065
TRIANGLES = 32000
SHEET = 512 if DRAFT else 2048
# The maker's figure is about 1 high; printed.py's reaches are for one of 100.
U = 100

# ---- paint: sRGB ----
MUSTARD, BONE, SUIT, STEEL = (206, 142, 44), (214, 206, 184), (62, 62, 66), (142, 146, 150)
GUNMETAL, RUBBER, INK, GLOVE = (84, 88, 96), (34, 34, 37), (22, 22, 26), (74, 56, 44)
LAMP, RUST, VISOR, GLINT = (255, 226, 150), (166, 58, 34), (20, 24, 34), (70, 92, 120)
FLASH = (255, 214, 130)

# Every plate over 4 square cm of the print, by its middle: (middle, limb, paint).
PLATES = [
	((.109, .178, .071), 'lower_leg', BONE), ((.089, .816, .029), 'chest', MUSTARD), ((.117, .885, -.137), 'chest', RUBBER),
	((.113, .108, .054), 'foot', MUSTARD), ((.254, .573, .096), 'lower_arm', MUSTARD), ((.087, .307, .029), 'lower_leg', BONE),
	((.193, .803, -.189), 'chest', MUSTARD), ((.105, .601, .111), 'hips', MUSTARD), ((.074, .502, .094), 'upper_leg', SUIT),
	((.185, .025, .184), 'foot', GUNMETAL), ((.023, .587, .133), 'hips', BONE), ((.076, .687, .088), 'chest', SUIT),
	((.227, .874, -.115), 'chest', STEEL), ((.192, .622, .082), 'lower_arm', BONE), ((.186, .488, .132), 'lower_arm', GLOVE),
	((.168, .726, .069), 'upper_arm', SUIT), ((.028, .926, .069), 'head', BONE), ((.202, .79, .085), 'chest', BONE),
	((.176, .884, -.11), 'chest', GUNMETAL), ((.094, .759, .217), 'chest', BONE), ((.197, .54, .112), 'lower_arm', GUNMETAL),
	((.296, .488, .132), 'lower_arm', GUNMETAL), ((.292, .661, .062), 'lower_arm', STEEL), ((.169, .311, .024), 'lower_leg', MUSTARD),
	((.146, .608, .101), 'hips', GUNMETAL), ((.015, .295, .069), 'lower_leg', MUSTARD), ((.113, .457, .16), 'kneecap', MUSTARD),
	((.296, .576, .098), 'lower_arm', STEEL), ((.026, .165, .056), 'lower_leg', STEEL), ((.16, .174, .002), 'lower_leg', STEEL),
	((.037, .714, .195), 'chest', GUNMETAL), ((.303, .53, .115), 'lower_arm', MUSTARD), ((.063, .922, .064), 'head', MUSTARD),
	((.078, .618, .013), 'hips', GUNMETAL), ((.078, .611, .201), 'hips', GUNMETAL), ((.102, .782, -.198), 'chest', RUBBER),
	((.044, .608, .198), 'hips', GUNMETAL), ((.082, .698, .094), 'chest', INK), ((.19, .661, .069), 'upper_arm', GUNMETAL),
	((.028, .861, .065), 'chest', SUIT), ((.014, .699, .015), 'chest', SUIT), ((.139, .793, .059), 'upper_arm', SUIT),
	((.32, .56, .104), 'lower_arm', RUST), ((.117, .295, .126), 'lower_leg', GUNMETAL), ((.163, .176, .002), 'lower_leg', INK),
	((.068, .699, .168), 'chest', STEEL), ((.299, .513, .123), 'lower_arm', INK), ((.022, .167, .058), 'lower_leg', INK),
	((.094, .767, .215), 'chest', LAMP), ((.128, .499, .131), 'upper_leg', GUNMETAL), ((.152, .428, .068), 'kneecap', INK),
	((.019, .87, .062), 'chest', SUIT), ((.033, .414, .107), 'kneecap', INK), ((.138, .148, .142), 'foot', INK),
	((.193, .793, .105), 'chest', INK), ((.292, .497, .128), 'lower_arm', INK), ((.191, .795, .104), 'chest', RUST),
	((.057, .695, .039), 'chest', INK), ((.043, .975, .076), 'head', RUST), ((.017, .841, .144), 'chest', INK),
	((.014, .68, .181), 'chest', SUIT), ((.116, .148, .149), 'foot', INK), ((.16, .149, .132), 'foot', INK),
	((.066, .093, -.034), 'foot', INK), ((.006, .595, .253), 'hips', INK), ((.179, .142, .131), 'foot', INK),
	((.076, .455, .126), 'kneecap', INK), ((0, .281, .016), 'lower_leg', INK),
]
SHIN, SHELL, TYRE, SOCKET, HELMET, MOUTH = 0, 1, 2, 35, 16, 55
# The shin's plate goes on into the kneecap over this height, and into the foot under this one.
KNEECAP_AT, FOOT_AT = .3235, .121
CENTRE = ('hips', 'chest', 'head')
# limb: (its parent, where it turns, its share of the budget per area)
JOINTS = {
	'hips': (None, (0, .6, .1), .9),
	'spine': ('hips', (0, .645, .1), 0),
	'chest': ('spine', (0, .7, .09), 1.2),
	'neck': ('chest', (0, .85, .065), 0),
	'head': ('neck', (0, .885, .065), 1.5),
	'upper_arm': ('chest', (.137, .785, .07), .7),
	'lower_arm': ('upper_arm', (.192, .66, .074), 1.15),
	'hand': ('lower_arm', (.19, .515, .12), 0),
	'upper_leg': ('hips', (.085, .6, .1), .7),
	'lower_leg': ('upper_leg', (.09, .42, .085), 1),
	'kneecap': ('lower_leg', (.09, .42, .085), 1),
	'foot': ('lower_leg', (.1, .168, .02), .9),
}
MIRROR = np.diag([-1., 1, 1, 1])


# ---- its plates ----
bpy.ops.wm.read_factory_settings(use_empty=True)
v, f = stl(SRC)
v, f, left = sliced(v, f, (0, 0, 0), (1, 0, 0))
v[abs(v[:, 0]) < 2e-4, 0] = 0
v, f = tidy(v, f[left])
for cut in (KNEECAP_AT, FOOT_AT):
	v, f, _ = sliced(v, f, (0, cut, 0), (0, 1, 0), lambda m: m[:, 1] < .5)
of, (_, area), mid = plates(v, f), flat(v, f), v[f].mean(1)
middles = np.stack([np.bincount(of, area * mid[:, k]) for k in range(3)], 1) / np.bincount(of, area)[:, None]
away = np.linalg.norm(middles[:, None] - np.array([p[0] for p in PLATES]), axis=2)
print('rider: %d plates, the furthest %.4f from where it is expected' % (len(middles), away.min(1).max()))
if away.min(1).max() > .02 or len(set(away.argmin(1))) != len(PLATES):
	raise SystemExit('rider: these are not the plates PLATES describes')
of = away.argmin(1)[of]
limbs = list(JOINTS)
limb = np.array([limbs.index(p[1]) for p in PLATES])[of]
limb[(of == SHIN) & (mid[:, 1] > KNEECAP_AT)] = limbs.index('kneecap')
limb[(of == SHIN) & (mid[:, 1] < FOOT_AT)] = limbs.index('foot')
v = v * U
big = lambda p: np.array(p, 'd') * U  # noqa: E731


# ---- the socket in the tyre, filled ----
def tyre_filled(v):
	"""The corners in and round the socket, put out to where a whole tyre would have them."""
	those = np.unique(f[of == TYRE])
	hole = np.unique(f[of == SOCKET])
	p = v[those]
	# The wheel leans in at its top and front: its axle is the way it is thinnest.
	out = v[np.unique(f[of == 12])].mean(0) - v[np.unique(f[of == 18])].mean(0)
	axle, middle = unit(out), (p.max(0) + p.min(0)) / 2

	hub = v[hole].mean(0)
	clear_of = np.linalg.norm(p - hub, axis=1) > 6
	guess, left = ring_fit(p[clear_of], middle, axle)
	print('rider: the tyre is a ring %.2f by %.2f, out by %.2f at its worst tenth' % (guess[6], guess[7], np.percentile(left, 90)))
	near = np.unique(np.concatenate([hole, those[~clear_of]]))
	along, far, rim = ring_off(v[near], guess[:3], unit(guess[3:6]))
	ring = guess[:3] + rim / far[:, None] * guess[6]
	off = v[near] - ring
	deep = np.linalg.norm(off, axis=1)
	v = v.copy()
	# In the socket a corner may sit past the tube's middle: what faces out is what it must do.
	face = unit(hub - guess[:3] - ((hub - guess[:3]) @ unit(guess[3:6])) * unit(guess[3:6]))
	span = np.linalg.norm(v[near] - hub, axis=1)
	flat_off = np.where((span < 3.4)[:, None], off - np.outer(off @ face, face) + face * np.sqrt(np.maximum(0, guess[7] ** 2 - (deep ** 2 - (off @ face) ** 2)))[:, None], off * (guess[7] / np.maximum(deep, 1e-6))[:, None])
	size = np.linalg.norm(flat_off, axis=1)
	fit = ring + flat_off * (guess[7] / size)[:, None]
	ease = np.clip((6 - span) / 1.5, 0, 1)[:, None]
	v[near] += (fit - v[near]) * ease
	return v


v = tyre_filled(v)
whole_v, whole_f = v, f
whole = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)


# ---- each limb by itself, closed ----
# Which way, and how far, the lid over each limb's openings sinks: into itself.
LID = {'lower_leg': (0, -3, 0), 'lower_arm': (0, -2, .5), 'foot': (0, 0, 0)}
fine = {}
for n, name in enumerate(limbs):
	if not (limb == n).any():
		continue
	piece = tidy(v, ragged(f[limb == n]))
	if name == 'lower_leg':
		# What the boot's cuff hides of the shin is drawn in, so it stays hidden as the ankle turns.
		pv = piece[0]
		lip = 13.2 + np.clip(pv[:, 2] - 3, 0, 10) * .4
		narrow = 1 - .5 * np.clip((lip - pv[:, 1]) / 4, 0, 1)
		axis = np.array((10, 0, 2.5))
		pv[:, (0, 2)] = axis[[0, 2]] + (pv[:, (0, 2)] - axis[[0, 2]]) * narrow[:, None]
	if name in CENTRE:
		piece = both(*piece)
	holes = [len(r) for r in rims(piece[1])]
	piece = capped(*piece, sink=LID.get(name, (0, 0, 0)))
	print('rider: %-9s %6d triangles, openings closed %s, left %d' % (name, len(piece[1]), sorted(holes)[-6:], len([r for r in rims(piece[1]) if len(r) > 3])))
	fine[name] = piece
print('rider: apart in %.0f s' % (time.time() - BEGAN))


# ---- slim: the left half of each, its cut edge kept on the middle ----
halves = {n: half(*fine[n]) if n in CENTRE else fine[n] for n in fine}
area_of = {n: flat(*halves[n])[1].sum() for n in fine}
k = TRIANGLES / 2 / sum(JOINTS[n][2] * area_of[n] ** .8 for n in fine)
slim = {}
for n, (pv, pf) in halves.items():
	sv, sf = decimated(pv, pf, int(JOINTS[n][2] * area_of[n] ** .8 * k))
	if n in CENTRE:
		rim = np.unique([i for loop in rims(sf) for i in loop]).astype(int)
		rim = rim[abs(sv[rim, 0]) < .6]
		sv[rim, 0] = 0
	slim[n] = sv, sf
print('rider: %.0f s,' % (time.time() - BEGAN), {n: len(x[1]) for n, x in slim.items()})

# ---- the flash in a launcher's mouth ----
mouth = v[np.unique(f[of == MOUTH])]
barrel = unit(v[np.unique(f[of == 21])].mean(0) - v[np.unique(f[of == 22])].mean(0))
flash_at = mouth.mean(0) + barrel * 1.2
me = bpy.data.meshes.new('flash')
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
bm.to_mesh(me)
fv, ff = arrays(me)
fv = fv * 2.1 + np.outer(fv @ barrel, barrel) * 5 + flash_at + barrel * 5
fine['flash'] = slim['flash'] = fv, ff
frame_scale = HEIGHT / U / (whole_v[:, 1].max() / U)
print('rider: launcher points', barrel.round(4).tolist())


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


solid = tree_of([n for n in fine if n != 'flash'])
rays = sphere(48)
TINT = np.array([p[2] for p in PLATES], 'd')
# Where one plate meets another: a drawn line.
seams = seam_tree(whole_v, whole_f, of)
DOME = (0, 93.2, 6.9)


def colours(name):
	fv, ff = fine[name]
	if name == 'flash':
		return lambda points, who, share: np.repeat(np.array(FLASH, 'd')[None] / 255, len(points), 0)
	sky = skylight(solid, fv, ff, rays, 22, 200 if DRAFT else 8)
	ridge = ridges(fv, ff)
	# The plate each face came from; a lid has none.
	plate = plate_under(whole, of, fv, ff)

	def colour(points, who, share):
		c = np.where((plate[who] < 0)[:, None], np.array(SUIT) * .6, TINT[plate[who]])
		mine = plate[who]
		q = np.abs(points) * [1, 0, 0] + points * [0, 1, 1]
		# The engine behind its back is not the shell in front.
		c[(mine == SHELL) & (q[:, 2] < .4)] = GUNMETAL
		if name == 'head':
			off = q - DOME
			round_ = np.degrees(np.arctan2(off[:, 0], off[:, 2]))
			up = np.degrees(np.arctan2(off[:, 1], np.hypot(off[:, 0], off[:, 2])))
			dome = mine == HELMET
			# A shut visor from ear to ear, lower in front, in a dark frame.
			top, low = 24 - round_ * .1, -30 + np.maximum(0, round_ - 30) * .35
			inside = np.minimum(np.minimum(top - up, up - low), (74 - round_) * 1.2)
			c[dome & (inside > -3.5)] = GUNMETAL
			c[dome & (inside > 0)] = VISOR
			shine = inside - 5
			c[dome & (shine > 0) & (up > 9) & (abs(round_ - 34) < 13)] = GLINT
			c[dome & (up > 20) & (q[:, 0] < .75)] = MUSTARD
			c[dome & (q[:, 1] < 89.4)] = GUNMETAL
		return inked(c, points, ridge, seams, (sky[ff[who]] * share).sum(1), INK)
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('rider: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

# ---- the file ----
scale = HEIGHT / whole_v[:, 1].max()
# Its hips stand a little ahead of its heels: the middle of its feet is the origin.
frame = np.diag([scale, scale, scale, 1.]) @ move((0, 0, -7))
joints = []
for s, tag in ((0, '_L'), (1, '_R')):
	for name, (parent, where, _) in JOINTS.items():
		centred = name in (*CENTRE, 'spine', 'neck')
		if s and centred:
			continue
		m = np.eye(4)
		m[:3, 3] = at(big(where) * [-1 if s else 1, 1, 1], frame)
		joints.append((name if centred else name + tag, parent if parent in (None, *CENTRE, 'spine', 'neck') else parent + tag, m))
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
		for s in range(2):
			p, q, w = at(sv[sf.ravel()], frame), normals, uv
			if s:
				flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
				p, q, w = at(p, MIRROR)[flip], (q * [-1, 1, 1])[flip], w[flip]
			holder = 'lower_arm' if n == 'flash' else n
			out.append((p, q, w, np.full(len(p), order[holder if n in CENTRE else holder + ('_R' if s else '_L')])))
	return [np.concatenate(x) for x in zip(*out)]


write_glb(os.path.join(OUT, 'rider.glb'), NAME, 'tools/assets/blender/armoured_rider.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n != 'flash'])),
	(NAME + ' flash', NAME + 'Flash', *dressed(['flash'])),
], png(sheet, OUT))
print('rider: done in %.0f s' % (time.time() - BEGAN))
