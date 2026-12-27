# Rand's Cyclone armour (#3250): DREAMTOYS' print "Rand" (Cults, CC BY-NC-SA 4.0; CREDITS.md),
# a 3D printer's figure in one fused skin, taken apart, painted and cut down to one GLB the
# asset pipeline bakes (tools/assets/config.ts). Jointed as the other armoured riders are
# (armoured_rider.py, rook_cyclone.py), so all three share their moves.
#
# Run with Blender 5.3 (assets/private.md), about two minutes:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/rand_cyclone.py -- <the STL> <out dir> [draft]
#
# What it does:
#  - **Reads all of it.** He stands unevenly and his arms differ (a blade on the right, a
#    gun on the left), so unlike the other two no half is mirrored.
#  - **Finds its plates** along the creases between them: `LIMBS` says which limb each is on.
#  - **Cuts free** each limb along those creases, and closes what that opens. The thin guards
#    beside his thighs are cut from his hips and go with the thighs.
#  - **Paints** it blue off the drawing David chose (#3392; Reference/README.md, mecha/), part
#    by part: `PAINT` by plate, and `patched` where one plate is two colours there.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *WORDS = sys.argv[sys.argv.index('--') + 1:]
DRAFT = 'draft' in WORDS
NAME = 'RandCyclone'
# To the top of the wheels, legs straight: standing, as tall as the player's armour (#3125).
HEIGHT = 2.063
TRIANGLES = 32000
SHEET = 512 if DRAFT else 2048
# The maker's figure is about 1 high; printed.py's reaches are for one of 100. It is worked on
# `ASIDE` to its left, since printed.py takes what is right of the middle for a mirror image.
U, ASIDE = 100, 100
# The middle between his feet, in the maker's frame.
MIDDLE = (.032, 0, .06)

# ---- paint: sRGB ----
# The drawing's blue is (96, 114, 186); the Earth town's light deepens it, so it goes on softer.
BLUE, SKY, LAVENDER, WHITE = (110, 124, 184), (174, 197, 241), (187, 195, 228), (234, 238, 252)
ICE, RED, YELLOW, TAN = (179, 202, 222), (174, 66, 49), (242, 226, 84), (215, 192, 169)
STEEL, PANEL, VISOR = (217, 232, 239), (93, 62, 50), (82, 113, 83)
GUNMETAL, SUIT, INK = (74, 78, 94), (40, 42, 60), (22, 22, 28)
RUBBER, FLASH = (28, 31, 52), (255, 214, 130)

# Which limb each plate over 3 square cm of the print is on, by its number (`plates` counts
# them the same way every time); the chest has the rest.
LIMBS = {
	'head': [78, 79, 80, 81, 82, 83, 126, 155],
	'hips': [43, 46, 47, 48, 57, 131, 132, 133, 135, 137, 138, 140, 141, 142, 143],
	'upper_arm_L': [129, 130, 156, 172, 181], 'upper_arm_R': [28, 33, 34, 35, 36, 40],
	'lower_arm_L': [169, 170, 171, 176, 177, 180, 182, 183, 184],
	'lower_arm_R': [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 31, 32],
	'hand_L': [178, 179], 'hand_R': [9, 11],
	'upper_leg_L': [75, 173, 174, 175], 'upper_leg_R': [37, 38, 42, 45, 61],
	'kneecap_L': [72, 73, 74, 76, 77, 103], 'kneecap_R': [39, 44, 49, 58, 59, 62, 63, 64],
	'lower_leg_L': [70, 71, 98, 99, 100, 101, 102, 104, 105, 106, 107, 111],
	'lower_leg_R': [50, 51, 53, 54, 55, 56, 60, 65, 66, 67, 68, 69],
	'foot_L': [97, 108, 109, 110, 112], 'foot_R': [23, 24, 25, 26, 27, 52],
}
COUNT = 185
# Three to know the print by: (plate, its middle).
KNOWN = ((0, (-.289, .235, .093)), (43, (.026, .583, .115)), (109, (.229, .039, .130)))
# What is not here is blue. The back was not in the drawing: it carries on what the front has.
PAINT = [
	(SKY, [34, 172, 33, 181]), (WHITE, [45, 75, 61, 78, 79, 81, 83, 126, 155]),
	(LAVENDER, [3, 5, 6, 7, 10, 31, 32, 9, 11, 169, 176, 180, 171, 182, 178, 179, 177]),
	# The engines beside the wheels, and the pipes and boxes under them.
	(LAVENDER, [12, 13, 14, 15, 16, 17, 161, 162, 163, 164, 166, 167, 168, 84, 95, 147, 89, 145]),
	(ICE, [119, 124]), (RED, [44, 103]), (YELLOW, [66, 101, 40, 130]), (TAN, [118]),
	(STEEL, [0]), (INK, [1, 2, 183, 184, 4, 90, 149]), (VISOR, [80, 82]), (RUBBER, [22, 151]),
	(GUNMETAL, [8, 92, 116, 117, 148, 115, 150, 21, 157, 19, 159, 29, 160, 41, 87, 88, 136, 152]),
	(SUIT, [54, 102, 62, 71, 86, 134, 127, 128]),
]
PODS, WINDOWS, HELMET = (30, 123), (119, 124), 80
HIPS, GUN = 43, 177
CENTRE = ('hips', 'chest', 'head')
# joint: (its parent, where it turns)
JOINTS = {
	'hips': (None, (.026, .57, .06)), 'spine': ('hips', (.026, .645, .06)), 'chest': ('spine', (.025, .69, .055)),
	'neck': ('chest', (.025, .85, .045)), 'head': ('neck', (.025, .875, .045)),
	'upper_arm_L': ('chest', (.183, .81, .05)), 'upper_arm_R': ('chest', (-.133, .81, .045)),
	'lower_arm_L': ('upper_arm_L', (.204, .635, .025)), 'lower_arm_R': ('upper_arm_R', (-.157, .635, .035)),
	'hand_L': ('lower_arm_L', (.224, .5, .07)), 'hand_R': ('lower_arm_R', (-.172, .495, .072)),
	'upper_leg_L': ('hips', (.095, .565, .07)), 'upper_leg_R': ('hips', (-.043, .565, .06)),
	'lower_leg_L': ('upper_leg_L', (.128, .409, .069)), 'lower_leg_R': ('upper_leg_R', (-.058, .405, .055)),
	'kneecap_L': ('lower_leg_L', (.128, .409, .069)), 'kneecap_R': ('lower_leg_R', (-.058, .405, .055)),
	'foot_L': ('lower_leg_L', (.129, .179, .012)), 'foot_R': ('lower_leg_R', (-.06, .178, -.011)),
}
# Each limb's share of the budget per area.
SHARE = {'hips': .9, 'chest': 1.1, 'head': 1.5, 'upper_arm': .8, 'lower_arm': 1.1, 'hand': 1.5, 'upper_leg': .7, 'kneecap': 1, 'lower_leg': .9, 'foot': .9}
plain = lambda n: n[:-2] if n[-2:] in ('_L', '_R') else n  # noqa: E731

# ---- its plates ----
bpy.ops.wm.read_factory_settings(use_empty=True)
v, f = stl(SRC)
of, (_, area), mid = plates(v, f, 6, .0003), flat(v, f), v[f].mean(1)
middles = np.stack([np.bincount(of, area * mid[:, k]) for k in range(3)], 1) / np.bincount(of, area)[:, None]
if len(middles) != COUNT or any(np.linalg.norm(middles[n] - p) > .003 for n, p in KNOWN):
	raise SystemExit('rand: these are not the plates LIMBS describes')
limbs = ['chest', *LIMBS]
of_limb = np.zeros(COUNT, int)
for name, ids in LIMBS.items():
	of_limb[ids] = limbs.index(name)
limb = of_limb[of]
out = mid[:, 0] - .026
low = (of == HIPS) & (mid[:, 1] < .535) & (abs(out) > .1)
limb[low & (out > 0)], limb[low & (out < 0)] = limbs.index('upper_leg_L'), limbs.index('upper_leg_R')
TINT = np.array([BLUE] * COUNT, 'd')
for colour_, ids in PAINT:
	TINT[ids] = colour_
v = v * U + [ASIDE, 0, 0]
whole = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
seams = seam_tree(v, f, of)
scale = HEIGHT / v[:, 1].max()

# ---- each limb by itself, closed ----
LIDS = {'upper_leg': WHITE, 'kneecap': BLUE, 'hips': BLUE}
fine = {}
for n, name in enumerate(limbs):
	piece = capped(*tidy(v, ragged(f[limb == n])))
	print('rand: %-12s %6d triangles, left open %d' % (name, len(piece[1]), len([r for r in rims(piece[1]) if len(r) > 3])))
	fine[name] = piece

# ---- slim ----
share = {n: SHARE[plain(n)] * flat(*fine[n])[1].sum() ** .8 for n in fine}
k = TRIANGLES / sum(share.values())
slim = {n: decimated(*fine[n], int(share[n] * k)) for n in fine}
print('rand: apart and slim in %.0f s,' % (time.time() - BEGAN), {n: len(x[1]) for n, x in slim.items()})

# ---- the flash at the gun's muzzle ----
gun = v[np.unique(f[of == GUN])]
axis = np.linalg.svd(gun - gun.mean(0), full_matrices=False)[2][0]
axis = axis * -np.sign(axis[1])
along = (gun - gun.mean(0)) @ axis
muzzle = gun[along > along.max() - 1].mean(0)
me = bpy.data.meshes.new('flash')
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
bm.to_mesh(me)
fv, ff = arrays(me)
fine['flash'] = slim['flash'] = fv * 2.1 + np.outer(fv @ axis, axis) * 5 + muzzle + axis * 5.5, ff
gun_end = gun[along > along.max() - 3].mean(0)
# The broad face of the gun's box, that the drawing has a dark panel on: its middle, which way
# is across it, and how far the panel goes each way.
BROAD = unit((.93, .19, .3))
ACROSS = unit(np.cross(BROAD, axis))
on_gun = f[of == GUN]
broad = v[np.unique(on_gun[flat(v, on_gun)[0] @ BROAD > .97])]
reach = [np.percentile(broad @ d, (2, 98)) for d in (axis, ACROSS)]
panel = [(lo + hi) / 2 for lo, hi in reach], [(hi - lo) / 2 - .7 for lo, hi in reach]
blade = v[np.unique(f[of == 0])]
edge = np.linalg.svd(blade - blade.mean(0), full_matrices=False)[2][0]
print('rand: the gun points', axis.round(4).tolist(), 'the blade', (edge * -np.sign(edge[1])).round(4).tolist())

# ---- paint ----
vs, fs, n0 = [], [], 0
for n in fine:
	if n != 'flash':
		pv, pf = decimated(*fine[n], 20000)
		vs.append(pv)
		fs.append(pf + n0)
		n0 += len(pv)
solid = BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)
rays = sphere(48)


def patched(c, points, normal, mine):
	"""`c` with the patches the drawing has within one plate, and how much of an ink line runs round them."""
	x, y, z = ((points - [ASIDE, 0, 0]) / U).T
	line = np.zeros(len(points))
	# The sloped plates on his chest and the ends they come to; the sides and the tops behind are blue.
	c[np.isin(mine, PODS) & (normal[:, 2] > .4) & (abs(normal[:, 0]) < .85) & (y < .834)] = ICE
	c[np.isin(mine, PODS) & (y < .757) & (z > .174) & (abs(abs(x - .017) - .092) < .034)] = ICE
	c[np.isin(mine, WINDOWS) & (abs(x - .017) > .106)] = YELLOW
	# The helmet closes behind the visor.
	c[(mine == HELMET) & (z < .03)] = WHITE
	box = mine == GUN
	off = np.max([abs(points @ d - m) - h for d, m, h in zip((axis, ACROSS), *panel)], 0)
	face = box & (normal @ BROAD > .9)
	c[face & (off < 0)] = PANEL
	line[face] = np.clip(1.5 - abs(off[face]) / .16, 0, 1)
	# Down its muzzle.
	c[box & ((points - gun_end) @ axis > -5) & (((points - gun_end) * normal).sum(1) - (normal @ axis) * ((points - gun_end) @ axis) < 0)] = INK
	return c, line


def colours(name):
	fv, ff = fine[name]
	if name == 'flash':
		return lambda points, who, share: np.repeat(np.array(FLASH, 'd')[None] / 255, len(points), 0)
	sky = skylight(solid, fv, ff, rays, 22, 200 if DRAFT else 8)
	ridge = ridges(fv, ff)
	plate = plate_under(whole, of, fv, ff)
	normal = settled(fv, ff)[:, 0]

	def colour(points, who, share):
		mine = plate[who]
		c = np.where((mine < 0)[:, None], np.array(LIDS.get(plain(name), SUIT)) * .8, TINT[mine])
		c, line = patched(c, points, normal[who], mine)
		drawn = inked(c, points, ridge, seams, (sky[ff[who]] * share).sum(1), INK)
		# Glass has no worn edges.
		glass = (c == VISOR).all(1)
		drawn[glass] = c[glass] / 255
		return drawn + (np.array(INK) / 255 - drawn) * line[:, None] * .85
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('rand: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

# ---- the file ----
frame = np.diag([scale, scale, scale, 1.]) @ move(-np.array(MIDDLE) * U - [ASIDE, 0, 0])
joints = []
for name, (parent, where) in JOINTS.items():
	m = np.eye(4)
	m[:3, 3] = at(np.array(where) * U + [ASIDE, 0, 0], frame)
	joints.append((name, parent, m))
order = {j[0]: i for i, j in enumerate(joints)}


def dressed(names):
	rows = []
	for n in names:
		sv, sf = slim[n]
		normals = smooth_from(sv, sf, *fine[n], settled(*fine[n])).reshape(-1, 3)
		uv = uvs[n].reshape(-1, 2) * [1, -1] + [0, 1]
		holder = 'lower_arm_L' if n == 'flash' else n
		rows.append((at(sv[sf.ravel()], frame), normals, uv, np.full(len(normals), order[holder])))
	return [np.concatenate(x) for x in zip(*rows)]


write_glb(os.path.join(OUT, 'rand.glb'), NAME, 'tools/assets/blender/rand_cyclone.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n != 'flash'])),
	(NAME + ' flash', NAME + 'Flash', *dressed(['flash'])),
], png(sheet, OUT))
print('rand: done in %.0f s' % (time.time() - BEGAN))
