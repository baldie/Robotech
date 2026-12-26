# The Invid Shock Trooper (#3246): BrunoJavierLorenzaLE3's "Invid Shocktrooper /
# Trooper, articulate" (Cults, MIT; CREDITS.md), a 3D printer's kit of 15 parts, put
# together and cut down to one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/shock_trooper.py -- <folder of its STLs> <out dir>
#
# What it does:
#  - **Reads the left of each pair**; the right is its mirror, to the last corner.
#    The maker's names are not the usual ones: `brazo` is the forearm and
#    `antebrazo` the upper arm, `ante pierna` the thigh and `pierna` the shin.
#  - **Puts it together.** Body, arms and thighs come already in place. The shins go
#    on by their knee pegs, the guns on their mounts' pegs, and the caps close the
#    mounts' holes when there are no guns, which makes it the plain Trooper.
#  - **Cuts free** what the print has in one piece and the game moves: each claw, the
#    toe and the heel spur of each foot, and the eye.
#  - **Joints.** A joint a moving piece, every corner held by one joint. A hinge's
#    own x is its pin.
#  - **Paint.** The print has none: a colour a part and the panels the sculpt has
#    engraved, paler along the edges and darker in the creases, on one sheet.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'InvidShockTrooper'
# With no guns, to the top of its shell (Canon.md, official); with them GUNS_UP makes it 4.8 m.
HEIGHT = 4.4
TRIANGLES = 16000
# A third word on the command line paints a quarter as much, for a quick look.
SHEET = 512 if DRAFT else 1024

# name: (file, triangles it is worked on at, share of the budget per area)
PIECES = {
	'body': ('iNVID TROOPER CUERPO', 40000, 1.25),
	'arm': ('iNVID TROOPER ANTEBRAZO IZQ', 24000, 1),
	'fore': ('INVID TROOPER BRAZO IZQ_', 30000, 1),
	'thigh': ('iNVID TROOPER ANTE PIERNA IZQ', 24000, 1),
	'shin': ('INVID TROOPER PIERNA _IZQ_', 30000, 1),
	'gun': ('INVID TROOPER ARMA (IZQ)-', 30000, .95),
	'mount': ('iNVID TROOPER SOPORTE ARMA IZQ', 8000, .5),
	'cap': ('TAPA INVID CUERPO LADO -IZQ-', 8000, .6),
}
# Cut out of the piece they are printed with.
CUT = {'muzzle': 'gun', 'claw1': 'fore', 'claw2': 'fore', 'claw3': 'fore', 'toe': 'shin', 'heel': 'shin', 'eye': 'body'}
SHARE = {'claw1': .8, 'claw2': .8, 'claw3': .8, 'toe': .9, 'heel': .8, 'eye': 1.5, 'muzzle': .2}

# Print shells that run through each other, and how fine a new skin each needs (print units).
TANGLED = {'body': .4, 'gun': .3}

# ---- as printed, in the maker's own frame (y up, front +z) ----
MIDDLE = -13.39
SHOULDER, ELBOW = (5.66, 128.67, -15.29), (31.9, 104.6, -3.12)
HIP = (-7.13, 108.87, -11.47)
# The knee is a ball in two halves: the ring on the thigh and the peg on the shin.
RING, RING_AXIS = (6.41, 87.07, -13.6), (.9749, .222, -.0182)
PEG, PEG_AXIS = (26.7, 90.25, -12.19), (.9945, -.0156, .104)
# The gun's mount: its peg, and the hole in the gun it goes in (both taper alike).
MOUNT_AXIS, MOUNT_TIP = (.851, .3786, -.3642), (24.83, 135.95, -43.5)
GUN_AXIS, GUN_FLOOR = (.82, .47, -.32), (25.47, 7.82, 109.44)
# The mount's hole in the body, and the end of the cap's stub that goes in it instead.
SOCKET_AXIS, SOCKET_FLOOR = (.8421, .4072, -.3536), (2.51, 126.5, -33.93)
CAP_AXIS, CAP_END = (.8444, .3558, -.4005), (2.6, 33.0, -125.8)
EYE, EYE_R = (MIDDLE, 122.1, 9.74), 4.29
CLAW_TIPS = ((14.3, 93, 12), (12.63, 76.01, 21.14), (8.17, 89.75, 30.75))
PALM = (-.907, -.023, -.421)
TOE_TIP, HEEL_TIP = (26.4, 1.5, 33), (26.4, 1.5, -41)

# ---- how it stands: the pose it is bound in (degrees) ----
# Bent well forward at the hips; the thighs forward and a little in, so the shins, which the
# knees hold square to them, come down wide apart but not splayed; the guns up over its shoulders.
HUNCH, THIGH_AHEAD, THIGH_IN, GUNS_UP = 5, 30, 7, 19

# ---- paint: sRGB ----
VIOLET, DEEP, DARK = (108, 72, 162), (74, 50, 116), (42, 32, 66)
LILAC, EDGE = (196, 178, 226), (174, 150, 220)
GREY, TEAL, JOINT, STEEL = (150, 152, 176), (112, 146, 146), (72, 68, 94), (104, 102, 130)
RED, SPARK = (255, 44, 34), (255, 150, 120)
PAINT = {'body': VIOLET, 'arm': VIOLET, 'fore': VIOLET, 'thigh': VIOLET, 'shin': VIOLET, 'gun': VIOLET, 'mount': JOINT, 'cap': VIOLET,
	'claw1': TEAL, 'claw2': TEAL, 'claw3': TEAL, 'toe': GREY, 'heel': GREY, 'eye': RED, 'muzzle': SPARK}
# Balls and pegs, by where they are: (piece, middle, radius).
BALLS = [('arm', SHOULDER, 4.6), ('arm', ELBOW, 4.6), ('thigh', HIP, 4), ('thigh', RING, 6.9), ('shin', PEG, 6.6), ('fore', ELBOW, 5.9)]
# Engraved panels, each an outline drawn on a view of its piece: (piece, looking from,
# the view's middle, how wide it is, colour, corners as shares of it from the top left).
PANELS = [
	# Down the middle of the shell, and the four either side of it.
	('body', (0, 1, 0), (MIDDLE, 125, -28), 92, DARK, [(.4615, .1), (.5385, .1), (.555, .2), (.562, .31), (.557, .43), (.532, .553), (.468, .553), (.443, .43), (.438, .31), (.445, .2)]),
	*[('body', (0, 1, 0), (MIDDLE, 125, -28), 92, DEEP, [(.5 + s * (x - .5), y) for x, y in outline]) for s in (1, -1) for outline in (
		[(.381, .078), (.457, .072), (.4615, .1), (.445, .2), (.436, .28), (.42, .25), (.41, .18), (.357, .163)],
		[(.312, .49), (.38, .46), (.42, .38), (.436, .34), (.443, .43), (.468, .553), (.468, .58), (.37, .6)])],
	('fore', (1, .25, .15), (35, 90, 18), 56, DARK, [(.211, .492), (.397, .375), (.474, .523), (.288, .634)]),
	('fore', (1, .25, .15), (35, 90, 18), 56, DEEP, [(-.1, -.1), (.155, .22), (.145, .28), (.165, .37), (.211, .492), (.288, .634), (.37, .745), (.47, .81), (.4, 1), (-.1, 1)]),
	('shin', (1, 0, 0), (26, 45, -4), 90, DARK, [(.403, .477), (.48, .489), (.465, .577), (.454, .64), (.49, .659), (.577, .672), (.646, .654), (.677, .608), (.688, .515), (.778, .52), (.777, .6), (.754, .662), (.7, .715), (.615, .742), (.538, .735), (.462, .7), (.403, .646), (.382, .57)]),
	('shin', (-1, 0, 0), (26, 45, -4), 90, DARK, [(.212, .523), (.302, .515), (.308, .585), (.326, .654), (.346, .665), (.403, .672), (.485, .662), (.528, .623), (.52, .577), (.508, .489), (.591, .477), (.609, .554), (.597, .631), (.538, .708), (.446, .743), (.354, .738), (.269, .692), (.223, .615)]),
	('thigh', (0, .2, 1), (1, 100, -6), 42, DARK, [(.472, .308), (.577, .283), (.609, .406), (.508, .438)]),
	('thigh', (0, .2, 1), (1, 100, -6), 42, DARK, [(.534, .569), (.646, .545), (.663, .643), (.555, .668)]),
	('thigh', (0, .2, -1), (1, 100, -6), 42, DARK, [(.451, .272), (.558, .294), (.535, .418), (.426, .394)]),
	('thigh', (0, .2, -1), (1, 100, -6), 42, DARK, [(.403, .498), (.512, .518), (.492, .612), (.38, .591)]),
	('arm', (.8, .6, .1), (18, 117, -16), 50, DARK, [(.4, .305), (.688, .406), (.674, .465), (.372, .381)]),
	('arm', (.8, .6, .1), (18, 117, -16), 50, DARK, [(.354, .431), (.654, .505), (.623, .611), (.329, .511)]),
	('gun', (0, 1, -.4), (27.6, 12, 132), 84, DARK, [(.474, .609), (.535, .609), (.535, .782), (.474, .782)]),
	# Its face, pale from the brow down.
	('body', (0, 0, 1), (MIDDLE, 125, 0), 50, LILAC, [(.255, .49), (.36, .4), (.5, .37), (.64, .4), (.745, .49), (.66, .6), (.585, .75), (.56, 1.2), (.44, 1.2), (.415, .75), (.34, .6)]),
]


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


# ---- read, and cut free ----
bpy.ops.wm.read_factory_settings(use_empty=True)
raw = {}
for name, (file, count, _) in PIECES.items():
	v, f = stl(os.path.join(SRC, file + '.stl'))
	if name == 'cap':
		# Its two are exported turned about: the one named left fits the left hole front to back.
		v, f = v * [1, 1, -1], f[:, ::-1]
	raw[name] = decimated(v, f, count)

pivot, fine = {}, {}


def cut(name, whole, took, root):
	"""Takes `took` out of a piece as `name`, on a root that reaches `root` into what is left."""
	v, f = raw[whole]
	part, left = tidy(v, ragged(f[took])), tidy(v, ragged(f[~took]))
	loop = max(rims(part[1]), key=len)
	ring = part[0][loop]
	pivot[name] = ring.mean(0)
	inward = unit(pivot[name] - part[0].mean(0))
	fine[name] = capped(*part, sink=inward, deep=root)
	# Shut a little deeper than the root goes, so the two never show through each other.
	raw[whole] = capped(*left, sink=inward * (root[-1][0] + .6), deep=[(root[-1][0] + .6, .96)])


for i, tip in enumerate(CLAW_TIPS):
	cut('claw%d' % (i + 1), 'fore', cut_free(*raw['fore'], tip, 15), [(1, .92)])
cut('toe', 'shin', cut_free(*raw['shin'], TOE_TIP, 10), [(2.5, .95), (4.5, .75)])
cut('heel', 'shin', cut_free(*raw['shin'], HEEL_TIP, 10), [(2, .95), (4, .75)])

v, f = raw['body']
mid, off = v[f].mean(1), np.linalg.norm(v[f].mean(1) - EYE, axis=1)
lens = (off < EYE_R + .9) & (off > EYE_R - .9) & (mid[:, 2] > EYE[2] + 1) & (np.hypot(mid[:, 0] - EYE[0], (mid[:, 1] - EYE[1]) * 1.08) < 3.45)
front = tidy(v, ragged(f[lens]))
raw['body'] = capped(*tidy(v, ragged(f[~lens])), sink=(0, 0, -5))
ball = bpy.data.meshes.new('ball')
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=4, radius=EYE_R - .12)
bm.to_mesh(ball)
bv, bf = arrays(ball)
fine['eye'] = np.concatenate([front[0], bv + EYE]), np.concatenate([front[1], bf + len(front[0])])
pivot['eye'] = np.array(EYE)
# The light in each gun's mouth, seen only as it fires: a disc just clear of the muzzle.
mouth = raw['gun'][0][raw['gun'][0][:, 2] > raw['gun'][0][:, 2].max() - .05]
middle, half = (mouth.max(0) + mouth.min(0)) / 2 + [0, 0, .25], (mouth.max(0) - mouth.min(0)) / 2
turns_round = np.linspace(0, 2 * np.pi, 24, endpoint=False)
rim = middle + np.stack([np.cos(turns_round) * half[0], np.sin(turns_round) * half[1], 0 * turns_round], 1) * .8
fine['muzzle'] = np.concatenate([[middle + [0, 0, .8]], rim]), np.array([(0, 1 + k, 1 + (k + 1) % 24) for k in range(24)])
fine.update(raw)
del raw
for name, (v, f) in fine.items():
	print('trooper: %-6s %6d triangles, %d holes' % (name, len(f), len(rims(f))))

# ---- where every piece goes ----
hip = np.array(HIP)
over = on(turn('X', HUNCH), (MIDDLE, hip[1], hip[2]), (MIDDLE, hip[1], hip[2]))
place = {'body': over, 'eye': over, 'arm': over, 'fore': over, 'mount': over}
gun = aim(GUN_AXIS, (0, 0, 1), MOUNT_AXIS, at((0, 0, 1), aim(GUN_AXIS, (0, 0, 1), MOUNT_AXIS, (0, 0, 1))))
place['gun'] = over @ on(turn(MOUNT_AXIS, -GUNS_UP) @ gun, GUN_FLOOR, np.array(MOUNT_TIP) + .12 * unit(MOUNT_AXIS))
place['cap'] = over @ on(aim(CAP_AXIS, (0, 1, 0), SOCKET_AXIS, (0, 1, 0)), CAP_END, SOCKET_FLOOR)
place['thigh'] = on(turn('Z', -THIGH_IN) @ turn('X', -THIGH_AHEAD), HIP, at(HIP, over))
knee, pin = at(RING, place['thigh']), place['thigh'][:3, :3] @ unit(RING_AXIS)
shin = aim(PEG_AXIS, (0, 1, 0), pin, (0, 1, 0))
# Turned on its pin until the toe and the heel are both on the ground.
tips = np.stack([fine[n][0][np.argmin(fine[n][0][:, 1])] for n in ('toe', 'heel')]) - PEG
low, high = -30., 30.
for _ in range(40):
	mid_turn = (low + high) / 2
	toe_y, heel_y = (tips @ (turn(pin, mid_turn) @ shin)[:3, :3].T)[:, 1]
	low, high = (mid_turn, high) if toe_y > heel_y else (low, mid_turn)
place['shin'] = on(turn(pin, low) @ shin, PEG, knee)
for name, whole in CUT.items():
	place.setdefault(name, place[whole])
centre = move((-MIDDLE, 0, 0))
place = {n: centre @ m for n, m in place.items()}
fine = {n: (at(v, place[n]), f) for n, (v, f) in fine.items()}

MIRROR = np.diag([-1., 1, 1, 1])
sides = {n: 1 if n in ('body', 'eye') else 2 for n in fine}
EXTRA_GUNS = ('gun', 'mount', 'muzzle')
EXTRA = ('gun', 'mount', 'cap', 'muzzle')
plain = np.concatenate([v for n, (v, _) in fine.items() if n not in EXTRA_GUNS])
scale = HEIGHT / (plain[:, 1].max() - plain[:, 1].min())
frame = np.diag([scale, scale, scale, 1.]) @ move((0, -plain[:, 1].min(), -at(HIP, place['thigh'])[2]))
for label, without in (('with its guns', ('cap', 'muzzle')), ('without', EXTRA_GUNS)):
	all_v = np.concatenate([v for n, (v, _) in fine.items() if n not in without])
	hi, lo = all_v.max(0), all_v.min(0)
	print('trooper: %s %.3f m high, %.3f wide, %.3f deep' % (label, (hi[1] - lo[1]) * scale, 2 * hi[0] * scale, (hi[2] - lo[2]) * scale))

# ---- slim ----
area = {n: flat(*fine[n])[1].sum() for n in fine}
want = {n: (PIECES[n][2] if n in PIECES else SHARE[n]) * area[n] ** .62 for n in fine}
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


trees = {False: tree_of([n for n in fine if n not in EXTRA_GUNS]), True: tree_of([n for n in fine if n not in ('cap', 'muzzle')])}
rays = sphere(48)


def colours(name):
	v, f = fine[name]
	back = np.linalg.inv(place[name])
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
		own, facing = at(points, back), face[who] @ back[:3, :3].T
		c = np.repeat(np.array(PAINT[name], 'd')[None], len(points), 0)
		worn = np.ones(len(points))
		if name == 'body':
			dim = (under[f[who]] * share).sum(1) > .5
			c[dim] = DEEP
			c[dim & (own[:, 2] < -38)] = DARK
			c[(abs(own[:, 0] - MIDDLE) < 4.6) & (own[:, 1] < 117) & (own[:, 2] < 16)] = LILAC
		if name == 'gun':
			# Its muzzle, the engine under its tail, and the pair of pods below it.
			c[own[:, 2] > 163.5] = STEEL
			c[(own[:, 2] > 172) & (np.hypot((own[:, 0] - 27.65) / 5.4, (own[:, 1] - 11.3) / 3) < 1)] = DARK
			c[(own[:, 2] < 123) & (own[:, 1] < 10.3)] = JOINT
			c[(own[:, 2] < 156) & (own[:, 2] > 123) & (own[:, 1] < 7.6) & (abs(own[:, 0] - 27.65) < 10)] = DEEP
			c[(abs(own[:, 0] - 27.65) > 11.6) & (own[:, 2] > 124) & (own[:, 2] < 142.5) & (own[:, 2] > 128)] = STEEL
		for panel in PANELS:
			if panel[0] == name:
				c[seen_in(panel, own, facing)] = panel[4]
		if name == 'body':
			ring = (np.hypot((own[:, 0] - EYE[0]) / 7.6, (own[:, 1] - EYE[1] + .4) / 5.2) < 1) & (own[:, 2] > 6) & (own[:, 2] < 14.6)
			c[ring] = DARK
		for piece, middle, r in BALLS:
			if piece == name:
				c[np.linalg.norm(own - middle, axis=1) < r] = JOINT
		if name == 'muzzle':
			return c / 255
		if name == 'eye':
			slot = (abs(own[:, 0] - EYE[0]) < 1.1) & (own[:, 2] > EYE[2] + 2)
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


def along(name, d):
	return place[name][:3, :3] @ unit(d)


hinge = place['shin'][:3, :3] @ unit(PEG_AXIS)
JOINTS = {
	'Body': (None, there('body', (MIDDLE, HIP[1], HIP[2])), None, ('body',)),
	'Eye': ('Body', there('eye', pivot['eye']), None, ('eye',)),
	'Arm': ('Body', there('arm', SHOULDER), None, ('arm',)),
	'Fore': ('Arm', there('fore', ELBOW), None, ('fore',)),
	'Gun': ('Body', there('mount', MOUNT_TIP), along('mount', MOUNT_AXIS), ('gun', 'muzzle')),
	'Thigh': ('Body', there('thigh', HIP), None, ('thigh',)),
	'Shin': ('Thigh', knee + [-MIDDLE, 0, 0], hinge, ('shin',)),
	'Toe': ('Shin', there('toe', pivot['toe']), hinge, ('toe',)),
	'Heel': ('Shin', there('heel', pivot['heel']), hinge, ('heel',)),
}
for i, tip in enumerate(CLAW_TIPS):
	n = 'claw%d' % (i + 1)
	# About the pin that curls its tip the way it already bends.
	JOINTS['Claw%d' % (i + 1)] = ('Fore', there(n, pivot[n]), along(n, np.cross(PALM, np.array(tip) - pivot[n])), (n,))
HELD = {n: j for j, (_, _, _, names) in JOINTS.items() for n in names}
HELD['mount'] = HELD['cap'] = 'Body'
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
	(NAME + ' caps', NAME, *dressed(['cap'])),
	(NAME + ' muzzles', NAME + 'Muzzle', *dressed(['muzzle'])),
], png(sheet, OUT))
