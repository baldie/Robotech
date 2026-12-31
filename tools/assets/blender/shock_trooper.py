# The Invid Shock Trooper (#4289): IronBob's "Invid Trooper WIP" (Cults 583490, CC BY), with
# the two shoulder guns of the one before it (#3246), BrunoJavierLorenzaLE3's "Invid
# Shocktrooper / Trooper, articulate" (Cults, MIT). Both are 3D printer's models (CREDITS.md);
# this makes them one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/shock_trooper.py -- \
#     <InvidTrooper2STL_Rigged1.blend> <folder of the old one's STLs> <out dir>
#
# What it does:
#  - **Reads the left of each pair** off the maker's rigged file, never running anything in
#    it; the right is its mirror, to the last corner.
#  - **Stands it** with its knees bent, so its legs have length left to stride with.
#  - **Shortens each foot's claws**, which run far up inside the shin, to a root that turns there.
#  - **Fits the guns**: the old gun and its mount, sized to the new shell, either side of it.
#    Without them it is the plain Trooper.
#  - **Joints.** A joint a moving piece, every corner held by one joint. A hinge's
#    own x is its pin.
#  - **Paint.** The print has none: a colour a part, the panels the sculpt has engraved and
#    the ridges it has raised, paler along the edges and darker in the creases, on one sheet.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
RIG, SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'InvidShockTrooper'
# To the top of its guns, m. The game draws it to `TROOPER_TALL` (src/core/earth/scout.ts), whatever this is.
HEIGHT = 6.4
TRIANGLES = 16000
# A fourth word on the command line paints a quarter as much, for a quick look.
SHEET = 512 if DRAFT else 1024
# The maker's units to the ones the old print, and all of printed.py's distances, are in.
UNIT = 2.4

# name: (the rigged file's object, share of the budget per area)
PIECES = {
	'body': ('MainBody Placed', 1.3),
	'eye': ('Eye', 1.5),
	'shoulder': ('Shoulder Joint Left', .5),
	'pelvis': ('Hip Joint Left', .3),
	'arm': ('Upper Arm Left', 1),
	'bicep': ('Bicept Left', .7),
	'fore': ('Claw Shell Left', 1),
	'claw1': ('Claw.001', .8),
	'claw2': ('Claw 002', .8),
	'claw3': ('Claw.003', .8),
	'thigh': ('Upper Leg Hip Left', 1),
	'knee': ('Upper Leg Knee Left', .9),
	'shin': ('Leg Bottom Left', 1),
	'toe': ('Foot Claws.Left Front', .8),
	'heel': ('Foot Claws.Left. Back', .8),
}
# The old one's: (file, triangles it is worked on at, share)
GUNS = {'gun': ('INVID TROOPER ARMA (IZQ)-', 30000, .95), 'mount': ('iNVID TROOPER SOPORTE ARMA IZQ', 8000, .5)}
SHARE = {**{n: x[1] for n, x in PIECES.items()}, **{n: x[2] for n, x in GUNS.items()}, 'muzzle': .2}
# Print shells that run through each other, and how fine a new skin each needs.
TANGLED = {'gun': .3}

# ---- as made, in the maker's own units, turned to y up, front +z ----
SHOULDER, ELBOW = (12.42, 46.58, -1.24), (21.78, 35.02, 5.21)
HIP, KNEE = (2.41, 36.57, 3.72), (11.29, 17.72, -.02)
# The knee's pin: square to the shin, which leans out.
PIN = (.9755, .22, 0)
EYE = (0, 43.39, 12.12)
CLAWS = {'claw1': (17.46, 30.24, 21.83), 'claw2': (18.66, 22.81, 17.24), 'claw3': (19.99, 31.98, 12.41)}
# Where each foot claw is cut off inside the shin.
ROOTS = {'toe': (15, -1.5, 11.4), 'heel': (14.2, -1.5, -11.4)}

# ---- the old gun and its mount, in that maker's units ----
MOUNT_AXIS, MOUNT_TIP = (.851, .3786, -.3642), (24.83, 135.95, -43.5)
GUN_AXIS, GUN_FLOOR = (.82, .47, -.32), (25.47, 7.82, 109.44)

# ---- how it stands: the pose it is bound in (degrees, and this maker's units) ----
THIGH_AHEAD = 26
# Its arms, let out from its sides and ahead, so its claws swing clear of its legs.
ARM_OUT, ARM_AHEAD = 4, 8
# The guns: how much bigger than they were made, where each mount goes in the body and which way, and their tilt up.
GUN_SIZE, SEAT, SEAT_AXIS, GUNS_UP = 1.22, (20.8, 53, -15.5), (.82, .47, -.32), 12

# ---- paint: sRGB ----
VIOLET, DEEP, DARK = (106, 62, 154), (74, 44, 112), (44, 32, 66)
LILAC, EDGE = (196, 178, 226), (174, 150, 220)
GREY, TEAL, JOINT, STEEL = (150, 152, 176), (112, 146, 146), (72, 68, 94), (104, 102, 130)
RED, SPARK = (255, 44, 34), (255, 150, 120)
PAINT = {'body': VIOLET, 'arm': VIOLET, 'bicep': DEEP, 'fore': VIOLET, 'thigh': VIOLET, 'knee': VIOLET, 'shin': VIOLET, 'gun': VIOLET, 'mount': JOINT,
	'shoulder': JOINT, 'pelvis': JOINT, 'claw1': TEAL, 'claw2': TEAL, 'claw3': TEAL, 'toe': GREY, 'heel': GREY, 'eye': RED, 'muzzle': SPARK}
# Balls let into a piece: (piece, middle, radii).
BALLS = [('thigh', (8.26, 32.9, 3.21), (5.9, 5.1, 5.1)), ('knee', (11, 19.2, .28), (6.3, 6.2, 5.3))]


def ridge(ax, ay, bx, by, wide):
	"""A raised spindle's outline, from one tip to the other, in pixels of a view 700 across."""
	a, b = np.array([ax, ay]) / 700, np.array([bx, by]) / 700
	side = np.array([a[1] - b[1], b[0] - a[0]]) / np.linalg.norm(b - a) * wide / 700
	return [tuple(a + (b - a) * k + side * s * (4 * k * (1 - k)) ** .5) for s, ks in ((1, np.linspace(0, 1, 9)), (-1, np.linspace(1, 0, 9)[1:-1])) for k in ks]


SHELL_TOP = ((0, 1, 0), (0, 45.02, -8.08), 51.61)
ARM_SIDE = ((1, 0, 0), (14.22, 44.57, -2.84), 27.18)
FORE_SIDE = ((1, 0, 0), (22.53, 31.18, 13.45), 37.4)
SHIN_OUT, SHIN_IN = ((1, 0, 0), (13.99, 5.81, .34), 34.91), ((-1, 0, 0), (13.99, 5.81, .34), 34.91)
# Panels, each an outline drawn on a view of its piece: (piece, looking from, the
# view's middle, how wide it is, colour, corners as shares of it from the top left).
PANELS = [
	# Down the middle of the shell, and either side of it round the bulges.
	('body', *SHELL_TOP, DARK, [(x, 1 - y) for x, y in ((.471, .454), (.446, .54), (.437, .65), (.446, .771), (.466, .876), (.534, .876), (.554, .771), (.563, .65), (.554, .54), (.529, .454))]),
	*[('body', *SHELL_TOP, DEEP, [(.5 + s * (x - .5), 1 - y) for x, y in (
		(.326, .517), (.383, .407), (.471, .426), (.471, .454), (.446, .54), (.437, .65), (.446, .771), (.466, .876), (.46, .906), (.393, .889), (.362, .823), (.414, .714), (.414, .614), (.371, .536))]) for s in (1, -1)],
	('arm', *ARM_SIDE, DARK, [(.229, .447), (.286, .421), (.4, .417), (.543, .45), (.663, .517), (.543, .5), (.357, .469)]),
	*[('fore', *FORE_SIDE, DARK, ridge(*r)) for r in ((422, 206, 335, 310, 13), (363, 362, 500, 352, 15), (162, 462, 288, 370, 15))],
	*[('shin', *SHIN_OUT, DARK, ridge(*r)) for r in ((337, 362, 255, 530, 15), (394, 362, 478, 532, 15))],
	*[('shin', *SHIN_IN, DARK, ridge(*r)) for r in ((336, 422, 245, 580, 15), (392, 422, 470, 578, 15))],
]
# ...and the old gun's own.
GUN_PANEL = ('gun', (0, 1, -.4), (27.6, 12, 132), 84, DARK, [(.474, .609), (.535, .609), (.535, .782), (.474, .782)])


def seen_in(panel, points, normals):
	"""Which points a panel's outline holds, on the side it is drawn from."""
	_, look, middle, wide, _, outline = panel
	d = unit(look)
	x = unit(np.cross((0, 1, 0) if abs(d[1]) < .9 else (0, 0, 1), d))
	p = points - np.array(middle, 'd')
	px, py = p @ x / wide + .5, .5 - p @ np.cross(d, x) / wide
	inside = np.zeros(len(points), bool)
	for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
		cross = (ay > py) != (by > py)
		with np.errstate(divide='ignore', invalid='ignore'):
			inside ^= cross & (px < (bx - ax) * (py - ay) / (by - ay) + ax)
	return inside & (normals @ d > .15)


# ---- read ----
bpy.ops.wm.open_mainfile(filepath=RIG, load_ui=False, use_scripts=False)
fine = {}
for name, (ob, _) in PIECES.items():
	ob = bpy.data.objects[ob]
	v, f = arrays(ob.data)
	v = at(v, np.array(ob.matrix_world, 'd'))
	# Its z is up and its front -y.
	fine[name] = v[:, [0, 2, 1]] * [1, 1, -1], f
bpy.ops.wm.read_factory_settings(use_empty=True)
for name, (file, count, _) in GUNS.items():
	fine[name] = decimated(*stl(os.path.join(SRC, file + '.stl')), count)

# ---- the claws of its feet, without what runs up inside the shin ----
pivot = {**CLAWS}
for name, root in ROOTS.items():
	v, f = fine[name]
	tip = v[np.argmin(v[:, 1])]
	down = unit(tip - root)
	v, f, beyond = sliced(v, f, root, down)
	fine[name] = capped(*tidy(v, f[beyond]), sink=-down, deep=[(1, .9), (2, .6)])
	pivot[name] = np.array(root, 'd')
# The light in each gun's mouth, seen only as it fires: a disc just clear of the muzzle.
mouth = fine['gun'][0][fine['gun'][0][:, 2] > fine['gun'][0][:, 2].max() - .05]
middle, half = (mouth.max(0) + mouth.min(0)) / 2 + [0, 0, .25], (mouth.max(0) - mouth.min(0)) / 2
turns_round = np.linspace(0, 2 * np.pi, 24, endpoint=False)
rim = middle + np.stack([np.cos(turns_round) * half[0], np.sin(turns_round) * half[1], 0 * turns_round], 1) * .8
fine['muzzle'] = np.concatenate([[middle + [0, 0, .8]], rim]), np.array([(0, 1 + k, 1 + (k + 1) % 24) for k in range(24)])
for name, (v, f) in fine.items():
	print('trooper: %-8s %6d triangles, %d holes' % (name, len(f), len(rims(f))))

# ---- where every piece goes, in the print's units ----
units = np.diag([UNIT, UNIT, UNIT, 1.])
place = {n: np.eye(4) for n in ('body', 'eye', 'shoulder', 'pelvis')}
out = on(turn('Z', ARM_OUT) @ turn('X', -ARM_AHEAD), SHOULDER, SHOULDER)
place.update({n: out for n in ('arm', 'bicep', 'fore', *CLAWS)})
place['thigh'] = place['knee'] = on(turn('X', -THIGH_AHEAD), HIP, HIP)
knee = at(KNEE, place['thigh'])
# Turned on its pin until the toe and the heel are both on the ground.
tips = np.stack([fine[n][0][np.argmin(fine[n][0][:, 1])] for n in ('toe', 'heel')]) - KNEE
low, high = -30., 30.
for _ in range(40):
	mid_turn = (low + high) / 2
	toe_y, heel_y = (tips @ turn(PIN, mid_turn)[:3, :3].T)[:, 1]
	low, high = (mid_turn, high) if toe_y > heel_y else (low, mid_turn)
place['shin'] = place['toe'] = place['heel'] = on(turn(PIN, low), KNEE, knee)
place = {n: units @ m for n, m in place.items()}
# The gun rides level and straight ahead on its mount's peg, then tilts up about it.
bigger = np.diag([GUN_SIZE, GUN_SIZE, GUN_SIZE, 1.])
peg = aim(MOUNT_AXIS, (0, 1, 0), SEAT_AXIS, (0, 1, 0))
seat = np.array(SEAT) * UNIT
place['mount'] = on(peg @ bigger, MOUNT_TIP, seat)
gun = aim(GUN_AXIS, (0, 0, 1), SEAT_AXIS, at((0, 0, 1), aim(GUN_AXIS, (0, 0, 1), SEAT_AXIS, (0, 0, 1))))
place['gun'] = place['muzzle'] = on(turn(SEAT_AXIS, -GUNS_UP) @ gun @ bigger, GUN_FLOOR, seat + .12 * unit(SEAT_AXIS))
fine = {n: (at(v, place[n]), f) for n, (v, f) in fine.items()}

MIRROR = np.diag([-1., 1, 1, 1])
sides = {n: 1 if n in ('body', 'eye') else 2 for n in fine}
EXTRA = ('gun', 'mount', 'muzzle')
everything = np.concatenate([v for n, (v, _) in fine.items() if n != 'muzzle'])
scale = HEIGHT / (everything[:, 1].max() - everything[:, 1].min())
frame = np.diag([scale, scale, scale, 1.]) @ move((0, -everything[:, 1].min(), -at(HIP, place['thigh'])[2]))
for label, without in (('with its guns', ('muzzle',)), ('without', EXTRA)):
	all_v = np.concatenate([v for n, (v, _) in fine.items() if n not in without])
	hi, lo = all_v.max(0), all_v.min(0)
	print('trooper: %s %.3f m high, %.3f wide, %.3f deep' % (label, (hi[1] - lo[1]) * scale, 2 * hi[0] * scale, (hi[2] - lo[2]) * scale))

# ---- slim ----
area = {n: flat(*fine[n])[1].sum() for n in fine}
want = {n: SHARE[n] * area[n] ** .62 for n in fine}
k = TRIANGLES / sum(want[n] * sides[n] for n in fine)
slim = {n: decimated(*(reskinned(*fine[n], TANGLED[n]) if n in TANGLED else fine[n]), int(want[n] * k)) for n in fine}
print('trooper: %.0f s,' % (time.time() - BEGAN), {n: len(f) for n, (_, f) in slim.items()})


# ---- paint ----
def tree_of(names):
	vs, fs, n0 = [], [], 0
	for n in names:
		for s in range(sides[n]):
			v, f = fine[n]
			vs.append(at(v, MIRROR) if s else v)
			fs.append((f[:, ::-1] if s else f) + n0)
			n0 += len(v)
	return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)


trees = {False: tree_of([n for n in fine if n not in EXTRA]), True: tree_of([n for n in fine if n != 'muzzle'])}
rays = sphere(48)


def colours(name):
	v, f = fine[name]
	back = np.linalg.inv(place[name])
	size = np.cbrt(np.linalg.det(place[name][:3, :3]))
	normals = corner_normals(v, f, 180)
	vertex = np.zeros_like(v)
	np.add.at(vertex, f.ravel(), normals.reshape(-1, 3))
	vertex /= np.maximum(np.linalg.norm(vertex, axis=1, keepdims=True), 1e-9)
	# Asked at one corner in eight: light changes slowly.
	some = np.arange(0, len(v), 8)
	seen, spots = clear(trees[name in ('gun', 'mount')], v[some], vertex[some], rays, 45), KDTree(len(some))
	for i, s in enumerate(some):
		spots.insert(v[s], i)
	spots.balance()
	sky = np.array([np.mean([seen[i] for _, i, _ in spots.find_n(p, 5) if vertex[some[i]] @ n > .3] or [.5]) for p, n in zip(v, vertex)])
	ridge, face = ridges(v, f), flat(v, f)[0]
	# The body's underside, that the sky straight above does not see.
	under = np.array([trees[False].ray_cast(Vector(p + n * .1), Vector((0, 1, 0)), 60)[0] is not None for p, n in zip(v, vertex)]) if name == 'body' else None

	def colour(points, who, share):
		own, facing = at(points, back), face[who] @ back[:3, :3].T * size
		c = np.repeat(np.array(PAINT[name], 'd')[None], len(points), 0)
		worn = np.ones(len(points))
		if name == 'body':
			dim = (under[f[who]] * share).sum(1) > .5
			c[dim] = DEEP
			# The ribs of its vents, and the wells its legs turn in.
			c[dim & (own[:, 2] < -11 - (own[:, 1] - 37) * .4)] = DARK
			c[dim & (own[:, 1] < 44) & (facing[:, 1] < -.5)] = DARK
			# Its face, pale from under the shell's edge down, and the post between its legs.
			brow = 43.9 + (15 - own[:, 2]) * .3
			c[(own[:, 2] > 8.5) & (own[:, 1] < brow) & (facing[:, 2] > .1)] = LILAC
			c[(own[:, 1] < 34.5) & (own[:, 2] < 8.5)] = DEEP
		if name == 'gun':
			# Its muzzle, the engine under its tail, and the pair of pods below it.
			c[own[:, 2] > 163.5] = STEEL
			c[(own[:, 2] > 172) & (np.hypot((own[:, 0] - 27.65) / 5.4, (own[:, 1] - 11.3) / 3) < 1)] = DARK
			c[(own[:, 2] < 123) & (own[:, 1] < 10.3)] = JOINT
			c[(own[:, 2] < 156) & (own[:, 2] > 123) & (own[:, 1] < 7.6) & (abs(own[:, 0] - 27.65) < 10)] = DEEP
			c[(abs(own[:, 0] - 27.65) > 11.6) & (own[:, 2] > 124) & (own[:, 2] < 142.5) & (own[:, 2] > 128)] = STEEL
		for panel in (*PANELS, GUN_PANEL):
			if panel[0] == name:
				c[seen_in(panel, own, facing)] = panel[4]
		if name == 'body':
			ring = (np.hypot(own[:, 0] / 3.6, (own[:, 1] - EYE[1] + .1) / 2.8) < 1) & (own[:, 2] > 6) & (own[:, 1] < 43.9 + (15 - own[:, 2]) * .3 + .6)
			c[ring] = DARK
		if name == 'fore':
			# The palm its claws stand in.
			c[facing[:, 0] < -.6] = DARK
		for piece, middle, r in BALLS:
			if piece == name:
				c[np.linalg.norm((own - middle) / r, axis=1) < 1] = JOINT
		if name == 'muzzle':
			return c / 255
		if name == 'eye':
			slot = (abs(own[:, 0]) < .5) & (own[:, 2] > EYE[2] + 1)
			c[slot] = SPARK
			return c / 255
		near = np.array([ridge.find(p)[2] for p in points])
		wear = np.clip(1.15 - near / .55, 0, 1)[:, None] * .75 * worn[:, None]
		pale = c.sum(1) > np.sum(EDGE)
		c = np.where(pale[:, None], c, c + (np.array(EDGE) - c) * wear)
		open_sky = (sky[f[who]] * share).sum(1)
		return c / 255 * (.4 + .6 * np.clip(open_sky / .6, 0, 1) ** .8)[:, None]
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	began = time.time()
	colour = colours(name)
	lit = time.time()
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colour)
	print('trooper: %s lit in %.1f s, painted in %.1f s' % (name, lit - began, time.time() - lit))
print('trooper: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)


# ---- joints: (its parent, where it turns, the way its own x points if it is a hinge) ----
def there(name, p):
	return at(p, place[name])


def curl(name):
	"""The pin that curls a claw the way it already bends."""
	v = np.unique(fine[name][0], axis=0)
	base = there(name, pivot[name])
	tip = v[np.argmax(np.linalg.norm(v - base, axis=1))]
	along = (v - base) @ unit(tip - base) / np.linalg.norm(tip - base)
	mid = v[abs(along - .5) < .08].mean(0)
	return np.cross(mid - base, tip - mid)


hinge = place['shin'][:3, :3] @ unit(PIN)
JOINTS = {
	'Body': (None, there('body', HIP) * [0, 1, 1], None, ('body', 'shoulder', 'pelvis', 'mount')),
	'Eye': ('Body', there('eye', EYE), None, ('eye',)),
	'Arm': ('Body', there('arm', SHOULDER), None, ('arm', 'bicep')),
	'Fore': ('Arm', there('fore', ELBOW), None, ('fore',)),
	'Gun': ('Body', seat, unit(SEAT_AXIS), ('gun', 'muzzle')),
	'Thigh': ('Body', there('thigh', HIP), None, ('thigh', 'knee')),
	'Shin': ('Thigh', there('shin', KNEE), hinge, ('shin',)),
	'Toe': ('Shin', there('toe', pivot['toe']), hinge, ('toe',)),
	'Heel': ('Shin', there('heel', pivot['heel']), hinge, ('heel',)),
	**{'C' + n[1:]: ('Fore', there(n, pivot[n]), curl(n), (n,)) for n in CLAWS},
}
HELD = {n: j for j, (_, _, _, names) in JOINTS.items() for n in names}
joints = []
for s, tag in ((0, '.L'), (1, '.R')):
	for name, (parent, where, axis, _) in JOINTS.items():
		pair = name not in ('Body', 'Eye')
		if s and not pair:
			continue
		m = np.eye(4) if axis is None else aim((1, 0, 0), (0, 1, 0), axis, (0, 1, 0))
		m[:3, 3] = at(where, frame)
		if s:
			m = MIRROR @ m @ MIRROR
		joints.append((name + tag if pair else name, parent if parent in (None, 'Body') else parent + tag, m))
order = {j[0]: i for i, j in enumerate(joints)}


def dressed(names):
	out = []
	for n in names:
		v, f = slim[n]
		normals = smooth_from(v, f, *fine[n]).reshape(-1, 3)
		uv = uvs[n].reshape(-1, 2) * [1, -1] + [0, 1]
		for s in range(sides[n]):
			p, q, w = at(v[f.ravel()], frame), normals, uv
			if s:
				flip = np.arange(len(p)).reshape(-1, 3)[:, ::-1].ravel()
				p, q, w = at(p, MIRROR)[flip], (q * [-1, 1, 1])[flip], w[flip]
			joint = HELD[n] if HELD[n] in order else HELD[n] + ('.R' if s else '.L')
			out.append((p, q, w, np.full(len(p), order[joint])))
	return [np.concatenate(x) for x in zip(*out)]


write_glb(os.path.join(OUT, 'trooper.glb'), NAME, 'tools/assets/blender/shock_trooper.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n not in (*EXTRA, 'eye')])),
	(NAME + ' eye', NAME + 'Eye', *dressed(['eye'])),
	(NAME + ' guns', NAME, *dressed(['gun', 'mount'])),
	(NAME + ' muzzles', NAME + 'Muzzle', *dressed(['muzzle'])),
], png(sheet, OUT))
