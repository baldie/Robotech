# The Beta Fighter (#3252): BrunoJavierLorenzaLE3's "GUERRERO BETAFINAL" (Cults, CC-BY-4.0;
# CREDITS.md), one solid for a 3D printer, wheels down, made into one GLB the asset
# pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/beta_fighter.py -- <the STL> <out dir> [draft]
#
# What it does:
#  - **Stands it level.** As printed it leans 0.4 degrees to one side and 2.4 onto its nose
#    wheels, with the main ones in the air. All six are on the ground here.
#  - **One half, mirrored.** The two sides are the same to a centimetre, but for the beam
#    its nose wheels hang from, which is 5 cm off the middle: mirrored, it is not.
#  - **Three paints**, a sheet each on the same body, in the Alpha's own colours
#    (alpha_fighter.py): blue, red, green.
#  - **Its engines' light**, a mesh of its own, down in its three nozzles; one for each
#    paint, all alike, so each paint has a mesh and the baking keeps its sheet.
# The beam stays down: the nose wheels are on it, so it is a leg and not a ramp.
# fighter_gear.py, run after this, shortens the wheels' struts and puts them on joints (#4336).
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'BetaFighter'
# The official wingspan (m), and how many of this script's units to a metre: printed.py's
# reaches are for a print in millimetres, and the Alpha's is 14 to a metre.
SPAN, M = 19.5, 14
# Half the body's triangles, and the sheet's side, painted at twice that so its edges are soft.
BODY, SHEET = 8200, 512 if DRAFT else 1024

# ---- as printed: x across, y to its back, z up ----
# The plane its two sides mirror in, fitted to them.
ACROSS, MIDDLE = unit((.99998, .00171, .0062)), .0431
v, f = stl(SRC)
back = unit(np.array([0, 1, 0]) - ACROSS[1] * ACROSS)
v = v @ np.stack([ACROSS, back, np.cross(ACROSS, back)], 1) - [MIDDLE, 0, 0]


def lowest(where):
	return v[where][v[where][:, 2].argmin()]


nose, main = lowest(v[:, 1] < -2), lowest((v[:, 1] > 0) & (abs(v[:, 0]) < 3))
v = at(v, turn('X', -math.degrees(math.atan2(main[2] - nose[2], main[1] - nose[1]))))
v *= SPAN * M / np.ptp(v[:, 0])
v -= [0, (v[:, 1].min() + v[:, 1].max()) / 2, v[:, 2].min()]
print('beta: %s m wide, long, high' % (np.ptp(v, 0) / M).round(2))
fine = {'body': half(v, f)}
tree = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)

# ---- the light in its engines: a dish across each nozzle, part of the way in ----
# Each one's middle (x, z), how far back it is set (y) and how wide it is, m.
NOZZLES = {'main': ((1.644, 3.61), 4.42, .6), 'middle': ((0, 2.57), 3.3, .42)}


def dish(middle, y, r, first, last, n):
	"""A fan facing back, from angle `first` to `last`, a little hollow."""
	turns = np.linspace(first, last, n + 1)
	rim = np.stack([middle[0] + r * np.cos(turns), 0 * turns + y, middle[1] + r * np.sin(turns)], 1)
	p = np.concatenate([rim, [[middle[0], y - .06, middle[1]]]]) * M
	t = np.array([(k, k + 1, n + 1) for k in range(n)])
	return p, t if flat(p, t)[0][:, 1].mean() > 0 else t[:, ::-1]


a = dish(*NOZZLES['main'], 0, 2 * math.pi, 24)
# Its left half: the other is its mirror.
b = dish(*NOZZLES['middle'], -math.pi / 2, math.pi / 2, 10)
fine['light'] = np.concatenate([a[0], b[0]]), np.concatenate([a[1], b[1] + len(a[0])])

# ---- slim ----
p, t = decimated(*fine['body'], BODY)
rim = np.array(sorted({i for loop in rims(t) for i in loop}))
off = abs(p[rim, 0])
print('beta: %d corners down its middle, %.3f off it at most' % (len(rim), off.max()))
p[rim[off < .4], 0] = 0
slim = {'body': tidy(p, t), 'light': fine['light']}

# ---- paint: sRGB, a colour for each part of it and paint; the Alpha's own ----
WHITE, SLATE, DARK, BLACK, GLASS, TIP = (226, 228, 226), (104, 118, 134), (58, 64, 76), (26, 28, 34), (34, 48, 70), (150, 62, 42)
MAIN = {'Blue': (34, 78, 164), 'Red': (186, 32, 32), 'Green': (98, 122, 78)}
# What is in its main colour; all the rest is white. From the official stills of the
# Battloid: white body and arms, its shins, thighs and the panel on each forearm coloured.
COLOURED = ('leg', 'hip', 'arm', 'cap', 'knee')


def parts_of(q, n):
	"""The part each point is of (`q` in metres)."""
	x, y, z = abs(q[:, 0]), q[:, 1], q[:, 2]
	side = n[:, 0] * np.where(q[:, 0] < 0, -1, 1)
	part = np.full(len(q), 'body', dtype='U8')

	def say(name, where):
		part[where] = name
	# Below: the block the beam folds into, a leg's hip each side of it, the wheels' housing.
	say('steel', (x < .5) & (z > 1.8) & (z < 2.62) & (x < .32) & (y < -1.7) & (n[:, 1] < -.5))
	say('hip', (x > .93) & (x < 1.9) & (y > -.85) & (y < 1.45) & (z < np.where(y > .43, 2.6, 2.42)))
	say('lamp', (np.hypot(x - 1.36, z - 2.02) < .17) & (y < -.7) & (y > -1))
	# The two boxes over its front, and their caps.
	say('cap', (x > .5) & (y < -2.44) & (z > 2.55))
	say('steel', (x > .44) & (x < 1.08) & (y < -2.2) & (z > 2.84) & (z < 3.52) & (y > -2.75) & (n[:, 1] < -.3))
	say('gap', (x > .5) & (x < 2.7) & (y > -2.45) & (y < -2.26) & (z > 2.4))
	# The legs behind them, to the feet: three toes round each nozzle, one under the middle one.
	leg = (x > .74) & (x < 2.76) & (y > .5) & (z > 2.22)
	say('leg', leg)
	say('toe', (z > 4.0) & (((x < 1.16) & (y > 3.1)) | ((x > 2.1) & (y > np.where(x > 2.3, 3.24, 3.46)))) & (x < 3.05) & (x > .2))
	say('toe', (y > 2.5) & (z < np.where(y < 3.9, 3, 2.6)) & (z > 1.7) & (abs(x - 1.72) < np.where(y > 3.2, .43, .35)) & ~((n[:, 2] < -.5) & (z > 2.28)))
	say('toe', (y > 1.95) & (z < 1.89) & (x < .3) & (z > 1.1))
	say('knee', (x > 1.18) & (x < 2.06) & (y > -.12) & (y < 1.02) & (z > 4.46))
	# The arms along its sides: the panel is the top of each.
	arm = (x > np.where(y < .45, 2.86, 2.76)) & (y < 3.62) & (z < 4.3) & (z > 2.3) & (y > -2.2)
	say('body', arm)
	say('arm', arm & (n[:, 2] > .55) & (z > 3.4))
	say('wing', (x > np.where(y > 2.9, 4.5, 4.29 + .09 * (y - 1.2))) & (y > 1.1))
	# The guns in the back of each arm lie in a tray.
	say('gun', arm & (y > 2.76) & (y < 3.52) & (x < 4.1) & (n[:, 2] > -.5) & (z > 3.55))
	# The missiles on its back.
	say('gap', (x < .8) & (y > .92) & (y < 3.0) & (z > 3.55))
	for y0, x0 in ((1.32, .36), (2.0, .34), (2.7, .33)):
		say('missile', np.sqrt((x - x0) ** 2 + (y - y0) ** 2 + (z - 4.45) ** 2) < .33)
	nozzle = np.minimum(np.hypot(x - 1.644, z - 3.61) + 9 * (y < 3.78), np.hypot(x, z - 2.57) + .2 + 9 * (y < 2.6))
	say('nozzle', (nozzle < .92) & (part != 'toe'))
	# On its middle: the canopy, and the lamp each side of its nose.
	say('glass', (z > 4.44) & (np.hypot(x / .375, (y + .78) / .825) < 1))
	say('lamp', (np.hypot((y + 3.77) / .4, (z - 3.29) / .19) < 1.03) & (x > .27) & (abs(side) > .1))
	return part


def wheels(q):
	"""0 off its wheels and legs, 1 on a leg, 2 a hub, 3 a tyre."""
	x, y, z = abs(q[:, 0]), q[:, 1], q[:, 2]
	kind = np.zeros(len(q), int)
	kind[(z < .92) & (y < -2.3) & (y > -3.75)] = 1
	# The main ones' struts lie out from the middle, off its housing.
	kind[(y > .55) & (y < 2.5) & (z < .9) & (x > 1)] = 1
	kind[(y > 1.25) & (y < 2.02) & (x > .62) & (z < 2.3) & (z > 1.5 - .7 * (x > .88))] = 1
	for y0, z0, r, inner, outer in ((-3.09, .337, .345, .13, .7), (1.106, .46, .42, 1.76, 2.4), (1.98, .42, .42, 1.76, 2.4)):
		far = np.hypot(y - y0, z - z0)
		on_it = (far < r) & (x > inner) & (x < outer)
		kind[on_it] = np.where(far[on_it] > r * .55, 3, 2)
	return kind


def colours(name):
	p, t = fine[name]
	face = flat(p, t)[0]
	if name == 'light':
		def lit(points, who, share):
			q = points / M
			main = q[:, 0] > .8
			middle = np.where(main[:, None], NOZZLES['main'][0], NOZZLES['middle'][0])
			off = np.linalg.norm(q[:, [0, 2]] - middle, axis=1) / np.where(main, NOZZLES['main'][2], NOZZLES['middle'][2])
			c = np.array((255, 252, 240.)) + (np.array((110, 190, 255.)) - (255, 252, 240)) * np.clip(off, 0, 1)[:, None] ** 1.6
			return np.tile(c / 255, (1, 3))
		return lit
	crease = bends(p, t)
	fold = crease[0][crease[2] < -32]
	# A point every so often along each, so a long line is drawn whole.
	along = np.concatenate([np.linspace(p[a], p[b], 2 + int(np.linalg.norm(p[a] - p[b]) / .15)) for a, b in fold])
	seam = KDTree(len(along))
	for i, s in enumerate(along):
		seam.insert(s, i)
	seam.balance()
	sky = skylight(tree, p, t, sphere(48), 12, 6)

	def colour(points, who, share):
		q, n = points / M, face[who]
		x, y, z = abs(q[:, 0]), q[:, 1], q[:, 2]
		light = (sky[t[who]] * share).sum(1)
		part, wheel = parts_of(q, n), wheels(q)
		line = np.array([seam.find(s)[2] for s in points])
		drawn = np.clip(1.3 - line / .22, 0, 1)[:, None] * .55
		out = []
		for own in MAIN.values():
			c = np.repeat(np.array(WHITE, 'd')[None], len(points), 0)
			c[np.isin(part, COLOURED)] = own
			for those, paint in (('steel', SLATE), ('gun', SLATE), ('lamp', SLATE), ('gap', DARK), ('nozzle', DARK), ('glass', GLASS), ('missile', TIP)):
				c[part == those] = paint
			# Two bands near the end of each wing, over and under, square to its leading edge.
			out_along = x * .907 + y * .421
			c[(part == 'wing') & ((abs(out_along - 9.0) < .17) | (abs(out_along - 8.42) < .17))] = own
			# The three slots cut in each arm, which see little sky.
			c[(x > 3.9) & (x < 4.36) & (y > .12) & (y < .98) & (z > 3.45) & (light < .62)] = BLACK
			# The band round each toe and the beam's end, and the triangle on each arm.
			c[(z < 1.7) & (abs(y + 4.02) < .08)] = own
			c[(part == 'toe') & (abs(y - np.where(x < .3, 3.2, 4.45)) < .13)] = own
			tri = (y > 2.03) & (y < 2.66) & (abs(x - 3.545) < .41 * (2.67 - y) / .64)
			c[(part == 'arm') & tri] = WHITE
			for kind, paint in ((1, SLATE), (2, SLATE), (3, BLACK)):
				c[wheel == kind] = paint
			c = c + (np.array(BLACK) - c) * drawn
			out.append(c / 255 * (.66 + .34 * np.clip(light / .6, 0, 1))[:, None])
		return np.concatenate(out, 1)
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((2 * SHEET, 2 * SHEET, 9)), np.zeros((2 * SHEET, 2 * SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
	print('beta: %s painted, %.0f s' % (name, time.time() - BEGAN))
print('beta: %.0f%% of the sheet used' % (100 * (done > 0).mean()))
sheet = bled(sheet, done, 12).reshape(SHEET, 2, SHEET, 2, 9).mean((1, 3))

# ---- the file ----
frame = np.array([[1 / M, 0, 0, 0], [0, 0, 1 / M, 0], [0, -1 / M, 0, 0], [0, 0, 0, 1]], 'd')
turned = frame[:3, :3] * M


def dressed(name):
	"""A half and its mirror, as `write_glb` takes them."""
	p, t = slim[name]
	normals = (corner_normals(p, t) if name == 'light' else smooth_from(p, t, *fine[name])).reshape(-1, 3) @ turned.T
	q, uv = at(p[t.ravel()], frame), uvs[name].reshape(-1, 2) * [1, -1] + [0, 1]
	flip = np.arange(len(q)).reshape(-1, 3)[:, ::-1].ravel()
	return (
		np.concatenate([q, (q * [-1, 1, 1])[flip]]), np.concatenate([normals, (normals * [-1, 1, 1])[flip]]),
		np.concatenate([uv, uv[flip]]), np.zeros(2 * len(q), int))


write_glb(os.path.join(OUT, 'beta.glb'), NAME, 'tools/assets/blender/beta_fighter.py', [('Body', None, np.eye(4))], [
	(NAME + ' body', NAME + 'Blue', *dressed('body')),
	*((NAME + ' engines' + paint, NAME + paint, *dressed('light')) for paint in MAIN),
], {NAME + paint: png(sheet[..., i * 3:i * 3 + 3], OUT) for i, paint in enumerate(MAIN)})
print('beta: %.0f s' % (time.time() - BEGAN))
