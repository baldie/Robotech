# The Invid Enforcer (#3247): BrunoJavierLorenzaLE3's "Invid Enforcer, articulated
# (Robotech)" (Cults, MIT; CREDITS.md), a 3D printer's kit of 16 parts, put together and
# cut down to one GLB the asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about two minutes:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/enforcer.py -- <folder of its STLs> <out dir>
#
# What it does:
#  - **Reads the left of each pair**; the right is its mirror. The maker's names are not
#    the usual ones: "BODY FROM BEHIND" is the shoulders and both big guns in one arch,
#    "BODY" the head, "BODY BASE" the keel under it, "FORELEG" a hip, "FOREARM" the upper
#    arm and "ARM" the forearm. The thighs are named for the other side: the socket in
#    each faces in.
#  - **Puts it together.** Body, hips and arms come already in place. A thigh goes on by
#    the hip's ball, a shin by the thigh's peg, the side toes by their pin through the
#    foot. That makes it as wide and as deep for its height as the official figures say.
#  - **Cuts free** what the print has in one piece and the game moves: each big gun, each
#    claw, the front and the heel of each foot, and the eye. The knees' pegs and holes go.
#  - **Joints.** A joint a moving piece, every corner held by one joint. A hinge's own x
#    is its pin.
#  - **Paint.** The print has none: navy shell and ice-blue face, hands and feet, after
#    the official stills, with the panels the sculpt has drawn round in black.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
NAME = 'InvidEnforcer'
# Canon.md, official.
HEIGHT = 9.7
TRIANGLES = 26000
# A third word on the command line works on less and paints a sixteenth as much, for a quick look.
SHEET = 512 if DRAFT else 2048
# The maker's numbers are under 4 for the whole machine; printed.py's reaches are for one of over 100.
U = 35

# name: (file, triangles it is worked on at, share of the budget per area)
PIECES = {
	'arch': ('BODY FROM BEHIND INVID ENFORCER ', 130000, 1),
	'head': ('INVID ENFORCER-BODY', 50000, 1.35),
	'keel': ('BODY BASE INVID ENFORCER ', 12000, .5),
	'hip': ('LEFT FORELEG INVID ENFORCER', 12000, .6),
	'arm': ('LEFT FOREARM INVID ENFORCER ', 30000, .8),
	'fore': ('LEFT ARM INVID ENFORCER ', 60000, .95),
	'thigh': ('RIGHT UPPER LEG INVID ENFORCER _', 50000, .9),
	'shin': ('LEFT LOWER LEG INVID ENFORCER ', 50000, 1),
	'side1': ('LEFT FOOT X2 INVID ENFORCER', 12000, .7),
	'side2': ('RIGHT FOOT X2 INVID ENFORCER ', 12000, .7),
	'axle': ('UNION FOOT X2 INVID ENFORCER ', 60, .2),
}
SHARE = {'gun': 1.1, 'claw1': .9, 'claw2': .9, 'claw3': .9, 'toe': 1, 'heel': .8, 'eye': 1.2, 'port1': .25, 'port2': .25, 'port3': .25, 'chin': .4}

# ---- as printed, in the maker's own frame (y up, front +z) and numbers ----
HIP, HIP_SOCKET = (.3169, 2.4384, .6847), (.3309, 1.2242, 1.7173)
ELBOW, SHOULDER = (1.1967, 2.3547, .5821), (.9994, 2.96, .41)
# The thigh's peg, down and back into the top of the shin, and the hole it goes in; the faces that meet.
PEG, PEG_AXIS, PEG_FACE = (.6, .4315, 1.4318), (-.0401, -.7311, -.6811), (.5994, .5132, 1.4845)
HOLE, HOLE_AXIS, HOLE_FACE, HOLE_R = (.5938, 1.6825, -.3386), (.02, .7434, .6686), (.6161, 1.644, -.2614), .123
# The back edge of the shin's top, where the knee turns.
KNEE = (.555, 1.83, -.5)
# The pin through the foot, how far out the foot is turned, and the pin as the side toes have it.
PIN, SPLAY, AXLE = (.768, .3279, .69), 8.62, (-.8044, .3202, 1.4991)
TOE_TIP, HEEL_CUT, HEEL_WAY = (.83, .3, 1), (.55, .505, -.595), (.11, -.653, -.749)
# The middle of the heel's sole.
HEEL_SOLE = (.58, .012, -.7)
GUN_CUT, GUN_WAY = (1.33, 3.4, .99), (-.1, -.15, .98)
PORTS, PORT_R = ((1.207, 3.395, 1.765), (1.055, 3.305, 1.777), (1.209, 3.218, 1.768)), .0815
MOUTH_WAY = (-.2, -.2, .96)
EYE, EYE_R = (0, 3.0165, 1.403), .0806
CHIN, CHIN_R = (.1102, 2.6999, 1.0205), .033
# Each claw from the fat end it turns at to its tip, and the middle of the hand's ball.
CLAWS = (((.92, 1.99, 1.68), (1.01, 1.8, 1.84)), ((1.33, 1.88, 1.73), (1.11, 1.75, 1.82)), ((.93, 1.64, 1.55), (1.05, 1.7, 1.79)))
HAND = (1.13, 1.86, 1.52)

# ---- paint: sRGB ----
NAVY, NAVY_EDGE, INK = (64, 79, 130), (108, 130, 184), (17, 20, 36)
ICE, ICE_EDGE, CLAW = (172, 206, 220), (222, 240, 246), (146, 184, 204)
JOINT, HOLLOW = (40, 46, 70), (24, 27, 44)
RED, SPARK, PINK, AMBER = (255, 40, 30), (255, 150, 120), (255, 172, 226), (255, 206, 70)
PAINT = {'arch': NAVY, 'gun': NAVY, 'head': NAVY, 'keel': ICE, 'hip': ICE, 'arm': NAVY, 'fore': NAVY, 'thigh': NAVY, 'shin': NAVY,
	'toe': ICE, 'side1': ICE, 'side2': ICE, 'heel': ICE, 'axle': JOINT, 'claw1': CLAW, 'claw2': CLAW, 'claw3': CLAW,
	'eye': RED, 'port1': PINK, 'port2': PINK, 'port3': PINK, 'chin': AMBER}


def oval(cx, cy, long, wide, tilt, n=28):
	t, a = np.linspace(0, 2 * np.pi, n, endpoint=False), math.radians(tilt)
	x, y = np.cos(t) * long, np.sin(t) * wide
	return np.stack([cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)], 1).tolist()


KNEE_PLATE = [(.09, .72), (.07, .61), (0, .52), (-.1, .485), (-.22, .52), (-.36, .64), (-.52, .81), (-.67, 1), (-.78, 1.15), (-.815, 1.26), (-.78, 1.35), (-.7, 1.385), (-.58, 1.355), (-.42, 1.26), (-.22, 1.1), (-.03, .95), (.06, .83)]
HIP_PLATE = [(1.42, 1.4), (1.48, 1.45), (1.6, 1.46), (1.78, 1.44), (1.9, 1.38), (1.97, 1.26), (2, 1.1), (1.97, 1.0), (1.88, .965), (1.7, .99), (1.5, 1.05), (1.43, 1.1), (1.415, 1.22)]
# What is drawn on the sculpt, in its own numbers: (piece, seen along (its axis, the way the
# face looks), colour, how thick a black line goes round it, corners). Across, then up:
# z, y from a side; x, y from the front or the back; x, z from above.
PANELS = [
	('gun', 'x+', INK, 0, [(1.3, 3.43), (1.04, 3.51), (1.13, 3.26)]),
	('gun', 'x+', ICE, 0, oval(1.17, 3.4, .05, .05, 0)),
	('arch', 'x+', ICE, .022, oval(.47, 3.6, .43, .145, 14)),
	('arch', 'y+', ICE, .022, oval(.995, .48, .39, .125, 80)),
	('arch', 'y+', INK, 0, [(0, -.075), (-.125, .15), (.125, .15)]),
	('arch', 'y+', ICE, 0, oval(0, .08, .045, .045, 0)),
	('head', 'x+', INK, 0, [(.985, 2.78), (1.025, 2.78), (1.025, 3.02), (.985, 3.02)]),
	('head', 'x+', INK, 0, [(.9, 2.78), (.94, 2.78), (.94, 3.02), (.9, 3.02)]),
	('head', 'x+', INK, 0, [(1.28, 2.84), (1.34, 2.84), (1.315, 3.03), (1.275, 3.03)]),
	('head', 'z+', INK, 0, [(.1, 2.745), (.17, 2.69), (.08, 2.645)]),
	('thigh', 'x-', ICE, .028, HIP_PLATE),
	('thigh', 'x-', HOLLOW, 0, oval(1.725, 1.223, .137, .137, 0)),
	('thigh', 'z+', INK, 0, [(.515, 1.395), (.685, 1.405), (.62, 1.245)]),
	('thigh', 'z+', ICE, 0, oval(.607, 1.345, .046, .046, 0)),
	('shin', 'x+', ICE, .03, KNEE_PLATE),
	('shin', 'x-', ICE, .03, KNEE_PLATE),
	*((p, side, c, 0, o) for p in ('shin',) for side in ('x+', 'x-') for c, o in (
		(INK, [(-.09, .775), (-.285, .845), (-.235, .64)]), (ICE, oval(-.21, .75, .045, .045, 0)),
		(HOLLOW, [(.01, .33), (-.07, .33), (-.07, .455), (.01, .455)]), (HOLLOW, [(-.18, .33), (-.265, .33), (-.265, .46), (-.18, .46)]))),
	('fore', 'x+', INK, 0, [(1.63, 1.915), (1.4, 1.985), (1.05, 2.16), (.75, 2.345), (.71, 2.3), (1.03, 2.115), (1.38, 1.94), (1.62, 1.865)]),
	('fore', 'x-', INK, 0, [(1.46, 1.885), (1.2, 1.955), (.95, 2.085), (.72, 2.235), (.69, 2.195), (.93, 2.045), (1.19, 1.915), (1.45, 1.845)]),
	('arch', 'x+', INK, 0, [(.08, 3.52), (-.18, 3.29), (-.4, 3.06), (-.37, 3.03), (-.15, 3.25), (.1, 3.48)]),
	('gun', 'x+', INK, 0, [(1.46, 3.665), (1.2, 3.715), (.9, 3.71), (.9, 3.675), (1.2, 3.68), (1.46, 3.625)]),
]
# Balls, by where they are: (piece, middle, radius, colour).
BALLS = [('arch', (1.219, 3.156, .095), .262, ICE), ('arch', (.42, 2.946, -.4466), .238, ICE), ('hip', HIP, .078, JOINT), ('fore', ELBOW, .118, JOINT), ('arm', ELBOW, .148, JOINT)]
# Black bands round a piece: (piece, the way across the band, from, to, colour past it).
BANDS = [('gun', (-.192, -.263, .946), .108, .176, ICE), ('fore', (-.255, -.354, .9), .4, .467, ICE)]


def within(outline, px, py):
	inside = np.zeros(len(px), bool)
	for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
		cross = (ay > py) != (by > py)
		with np.errstate(divide='ignore', invalid='ignore'):
			inside ^= cross & (px < (bx - ax) * (py - ay) / (by - ay) + ax)
	return inside


def beside(outline, px, py):
	"""How far each point is from the outline."""
	far = np.full(len(px), 1e9)
	for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
		dx, dy = bx - ax, by - ay
		t = np.clip(((px - ax) * dx + (py - ay) * dy) / max(1e-12, dx * dx + dy * dy), 0, 1)
		far = np.minimum(far, np.hypot(px - ax - t * dx, py - ay - t * dy))
	return far


# ---- read, and cut free ----
bpy.ops.wm.read_factory_settings(use_empty=True)
raw = {}
for name, (file, count, _) in PIECES.items():
	v, f = stl(os.path.join(SRC, file + '.stl'))
	raw[name] = decimated(v * U, f, count // 3 if DRAFT else count)
print('enforcer: read in %.0f s' % (time.time() - BEGAN))
big = lambda p: np.array(p, 'd') * U  # noqa: E731
pivot, fine = {}, {}


def parted(name, whole, v, f, took, root, deeper=.02):
	"""Takes `took` out of a piece as `name`, on a root like a ball's side that sinks `root` into what is left."""
	part, left = tidy(v, ragged(f[took])), tidy(v, ragged(f[~took]))
	loop = max(rims(part[1]), key=len)
	pivot[name] = part[0][loop].mean(0)
	inward = unit(pivot[name] - part[0].mean(0))
	# Rings of a ball: this far in, this wide.
	ball = [(math.sin(a), math.cos(a)) for a in np.radians((22, 45, 66))]
	fine[name] = capped(*part, sink=inward, deep=[(root * U * s, c) for s, c in ball])
	raw[whole] = capped(*left, sink=inward, deep=[(root * U * s + deeper * U, c) for s, c in ball])


def cut(name, whole, point, way, root, where=None):
	way = unit(way)
	v, f, took = sliced(*raw[whole], big(point), way, where)
	parted(name, whole, v, f, took, root)


# The big guns, each on a ball's side where its barrel leaves the shoulder; the right is the left's mirror.
v, f, took = sliced(*raw['arch'], big(GUN_CUT) * [-1, 1, 1], np.array(unit(GUN_WAY)) * [-1, 1, 1], lambda m: (m[:, 0] < -.5 * U) & (m[:, 2] > .7 * U))
raw['arch'] = v, f
other = tidy(v, ragged(f[took])), None
rest = tidy(v, ragged(f[~took]))
loop = max(rims(rest[1]), key=len)
inward = unit(rest[0][loop].mean(0) - other[0][0].mean(0))
raw['arch'] = capped(*rest, sink=inward, deep=[(.34 * U * s + .02 * U, c) for s, c in [(math.sin(a), math.cos(a)) for a in np.radians((22, 45, 66))]])
cut('gun', 'arch', GUN_CUT, GUN_WAY, .34, lambda m: (m[:, 0] > .5 * U) & (m[:, 2] > .7 * U))

# The claws: each is all of the hand within reach of a line from its root to its tip.
for i, (root, tip) in enumerate(CLAWS):
	a, b = big(root), big(tip)

	def near(m, a=a, b=b):
		t = np.clip((m - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
		# Bowed out as the ball it lies on is.
		line = a + t[:, None] * (b - a)
		out = line - big(HAND)
		line = line + out / np.linalg.norm(out, axis=1)[:, None] * (np.sin(np.pi * t) * .03 * U)[:, None]
		return np.linalg.norm(m - line, axis=1) < .062 * U
	v, f = raw['fore']
	took = cut_free(v, f, a + unit(a - big(HAND)) * .04 * U, 22, near)
	part, left = tidy(v, ragged(f[took])), tidy(v, ragged(f[~took]))
	inward = unit(big(HAND) - part[0].mean(0))
	fine['claw%d' % (i + 1)] = capped(*part, sink=inward * .025 * U)
	raw['fore'] = capped(*left, sink=inward * .05 * U)
	pivot['claw%d' % (i + 1)] = a + inward * .02 * U

# The foot: its front comes away at the ridge round it, its heel at the neck.
v, f = raw['shin']
parted('toe', 'shin', v, f, cut_free(v, f, big(TOE_TIP), 14), .16)
cut('heel', 'shin', HEEL_CUT, HEEL_WAY, .1, lambda m: (m[:, 2] < -.35 * U) & (m[:, 1] < .8 * U))


def without_peg(name, at_axis, axis, face, r, way):
	"""Without a round peg, or the hole for one, and its face made whole."""
	v, f = raw[name]
	mid, a = v[f].mean(1), unit(axis)
	off = mid - big(at_axis)
	round_it = np.linalg.norm(off - np.outer(off @ a, a), axis=1) < r * U
	past = (mid - big(face)) @ a * way > .004 * U
	raw[name] = capped(*tidy(v, ragged(f[~(round_it & past)])))


without_peg('thigh', PEG, PEG_AXIS, PEG_FACE, .118, 1)
without_peg('shin', HOLE, HOLE_AXIS, HOLE_FACE, HOLE_R + .004, -1)


def ball(middle, r, fine_by=3):
	me = bpy.data.meshes.new('ball')
	bm = bmesh.new()
	bmesh.ops.create_icosphere(bm, subdivisions=fine_by, radius=r * U)
	bm.to_mesh(me)
	v, f = arrays(me)
	return v + big(middle), f


# The eye: the ball the sculpt has half of behind its brow, whole, so it can look about.
v, f = raw['head']
mid = v[f].mean(1) - big(EYE)
lens = (np.linalg.norm(mid, axis=1) < (EYE_R + .012) * U) & (mid[:, 2] > 0) & (np.hypot(mid[:, 0], mid[:, 1]) < .07 * U)
raw['head'] = capped(*tidy(v, ragged(f[~lens])), sink=(0, 0, -.06 * U))
fine['eye'], pivot['eye'] = ball(EYE, EYE_R + .004), big(EYE)


def cap_of(middle, r, way, least):
	"""The side of a ball that looks along `way`: a light over a round the sculpt has."""
	v, f = ball(middle, r)
	return tidy(v, f[(v[f].mean(1) - big(middle)) @ unit(way) > least * r * U])


for i, port in enumerate(PORTS):
	fine['port%d' % (i + 1)] = cap_of(port, PORT_R + .014, MOUTH_WAY, .15)
fine['chin'] = cap_of(CHIN, CHIN_R + .003, (0, -.3, 1), 0)
fine.update(raw)
del raw
for name, (v, f) in fine.items():
	print('enforcer: %-6s %6d triangles, %d holes' % (name, len(f), len([r for r in rims(f) if len(r) > 3])))

# ---- where every piece goes ----
stay = np.eye(4)
thigh = move(big(HIP) - big(HIP_SOCKET))
down = thigh[:3, :3] @ unit(PEG_AXIS)
turned = aim(HOLE_AXIS, (1, 0, 0), -down, (1, 0, 0))
# On the peg's line, its face against the thigh's.
shin = on(turned, big(HOLE), at(big(PEG), thigh))
gap = (at(big(PEG_FACE), thigh) - at(big(HOLE_FACE), shin)) @ down
shin = move(down * gap) @ shin
# As the peg has it the heel hangs a hand's breadth off the ground: tipped back on to it.
sole = at(big(HEEL_SOLE), shin)
front = at(np.array([fine['side1'][0][np.argmin(fine['side1'][0][:, 1])]]), shin @ on(turn('Y', SPLAY), big(AXLE), big(PIN)))[0]
tip = math.degrees(math.atan2(front[1] - sole[1], front[2] - sole[2]))
shin = on(turn('X', tip), at(big(HOLE_FACE), shin), at(big(HOLE_FACE), shin)) @ shin
toes = shin @ on(turn('Y', SPLAY), big(AXLE), big(PIN))
place = {n: stay for n in fine}
place.update(thigh=thigh, shin=shin, toe=shin, heel=shin, side1=toes, side2=toes, axle=toes)
fine = {n: (at(v, place[n]), f) for n, (v, f) in fine.items()}

MIRROR = np.diag([-1., 1, 1, 1])
sides = {n: 1 if n in ('arch', 'head', 'keel', 'eye') else 2 for n in fine}
LIGHTS = ('eye', 'port1', 'port2', 'port3', 'chin')
all_v = np.concatenate([v for v, _ in fine.values()])
hi, lo = all_v.max(0), all_v.min(0)
scale = HEIGHT / (hi[1] - lo[1])
frame = np.diag([scale, scale, scale, 1.]) @ move((0, -lo[1], -HIP[2] * U))
print('enforcer: %.3f m high, %.3f wide, %.3f deep' % (HEIGHT, 2 * hi[0] * scale, (hi[2] - lo[2]) * scale))
for n in ('toe', 'side1', 'side2', 'heel'):
	print('enforcer: %s stands %.3f m off the ground' % (n, (fine[n][0][:, 1].min() - lo[1]) * scale))

# ---- slim ----
area = {n: flat(*fine[n])[1].sum() for n in fine}
want = {n: (PIECES[n][2] if n in PIECES else SHARE[n]) * area[n] ** .62 for n in fine}
k = TRIANGLES / sum(want[n] * sides[n] for n in fine)
slim = {n: decimated(*fine[n], max(12, int(want[n] * k))) for n in fine}
print('enforcer: %.0f s,' % (time.time() - BEGAN), {n: len(f) for n, (_, f) in slim.items()})


# ---- paint ----
def tree_of(names):
	vs, fs, n0 = [], [], 0
	for n in names:
		for s in range(sides[n]):
			v, f = decimated(*fine[n], 20000)
			vs.append(at(v, MIRROR) if s else v)
			fs.append((f[:, ::-1] if s else f) + n0)
			n0 += len(v)
	return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)


solid = tree_of([n for n in fine if n not in LIGHTS])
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
	seen, spots = clear(solid, v[some], vertex[some], rays, 45), KDTree(len(some))
	for i, s in enumerate(some):
		spots.insert(v[s], i)
	spots.balance()
	sky = np.array([np.mean([seen[i] for _, i, _ in spots.find_n(p, 5) if vertex[some[i]] @ n > .3] or [.5]) for p, n in zip(v, vertex)])
	ridge, face = ridges(v, f), flat(v, f)[0]

	def colour(points, who, share):
		own, facing = at(points, back) / U, face[who] @ back[:3, :3].T
		c = np.repeat(np.array(PAINT[name], 'd')[None], len(points), 0)
		if name in LIGHTS:
			if name == 'eye':
				c[(abs(own[:, 0]) < .017) & (own[:, 2] > EYE[2] + .04)] = SPARK
			return c / 255
		if name == 'arch':
			# Drawn on its left; its right is the same.
			own, facing = own * [1, 1, 1], facing.copy()
			right = own[:, 0] < 0
			own[right, 0] *= -1
			facing[right, 0] *= -1
		if name == 'head':
			own, facing = own.copy(), facing.copy()
			right = own[:, 0] < 0
			own[right, 0] *= -1
			facing[right, 0] *= -1
			# A navy cap over an ice-blue face; its brow runs out over the eye.
			c[own[:, 1] < 3.005] = ICE
			c[(own[:, 2] > 1.3) & (own[:, 1] < 3.06 + .12 * (own[:, 2] - 1.3))] = ICE
			c[(own[:, 1] < 3.045) & (own[:, 1] > 3.0) & (own[:, 2] < 1.3)] = INK
			c[(np.hypot(own[:, 0], own[:, 1] - 3.01) < .1) & (own[:, 2] > 1.35) & (own[:, 2] < 1.505)] = INK
			c[own[:, 2] < .47] = HOLLOW
		for piece, way, start, end, past in BANDS:
			if piece == name:
				along = own @ np.array(way)
				c[along > start] = INK
				c[along > end] = past
		if name == 'gun':
			# Its mouth: a black well with three pale rounds in it.
			middle = np.mean(PORTS, 0)
			off = own - middle
			ahead = off @ unit(MOUTH_WAY)
			beside_it = np.linalg.norm(off - np.outer(ahead, unit(MOUTH_WAY)), axis=1)
			c[(beside_it < .178) & (ahead > -.05)] = HOLLOW
			for port in PORTS:
				c[np.linalg.norm(own - port, axis=1) < PORT_R + .004] = ICE
			c[(own - GUN_CUT) @ unit(GUN_WAY) < -.004] = JOINT
		for piece, middle, r, paint in BALLS:
			if piece == name:
				c[np.linalg.norm(own - middle, axis=1) < r] = paint
		if name == 'arch':
			# The hole in each shoulder's ball, and the engines behind.
			c[(np.hypot(own[:, 2] - .0, own[:, 1] - 3.075) < .062) & (own[:, 0] > 1.3) & (facing[:, 0] < .9) | ((np.hypot(own[:, 2], own[:, 1] - 3.075) < .058) & (own[:, 0] > 1.3))] = HOLLOW
			deep = np.linalg.norm(own - (.42, 2.946, -.4466), axis=1) < .205
			c[deep & (own[:, 2] < -.44)] = HOLLOW
		if name == 'thigh':
			c[own[:, 1] * -.73 + own[:, 2] * -.68 > -1.462] = INK
		if name == 'shin':
			ahead = own @ np.array((.143, -.302, .942))
			c[ahead > .225] = INK
			c[facing[:, 1] < -.7] = HOLLOW
			c[(own - HEEL_CUT) @ unit(HEEL_WAY) > -.03] = INK
		if name == 'heel':
			c[(own - HEEL_CUT) @ unit(HEEL_WAY) < .035] = INK
			c[facing[:, 1] < -.9] = HOLLOW
		for piece, way, paint, line, outline in PANELS:
			if piece != name:
				continue
			axis, sign = 'xyz'.index(way[0]), 1 if way[1] == '+' else -1
			px, py = own[:, (2, 0, 0)[axis]], own[:, (1, 2, 1)[axis]]
			there = facing[:, axis] * sign > (.55 if axis == 1 else .12)
			if name == 'arch' and axis == 0:
				there &= own[:, 0] > .75
			if name == 'arch' and axis == 1:
				there &= own[:, 1] > 3.2
			holds = within(outline, px, py)
			c[there & holds] = paint
			if line:
				c[there & (beside(outline, px, py) < line / 2)] = INK
		# Paler along its edges, darker in its corners.
		near = np.array([ridge.find(p)[2] for p in points])
		wear = np.clip(1.15 - near / .5, 0, 1)[:, None]
		pale, dark = c.sum(1) > np.sum(NAVY_EDGE), c.sum(1) < 150
		edge = np.where(pale[:, None], ICE_EDGE, NAVY_EDGE)
		c = c + (edge - c) * wear * np.where(dark, .12, .6)[:, None]
		open_sky = (sky[f[who]] * share).sum(1)
		return c / 255 * (.5 + .5 * np.clip(open_sky / .6, 0, 1) ** .8)[:, None]
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('enforcer: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

# ---- joints: (its parent, where it turns, the way its own x points if it is a hinge, its pieces) ----
across = shin[:3, :3] @ turn('Y', SPLAY)[:3, :3] @ np.array((1., 0, 0))
JOINTS = {
	'Body': (None, (0, HIP[1] * U, HIP[2] * U), None, ('arch', 'head', 'keel', 'hip')),
	'Eye': ('Body', pivot['eye'], None, ('eye',)),
	'Gun': ('Body', pivot['gun'], None, ('gun', 'port1', 'port2', 'port3')),
	'Arm': ('Body', big(SHOULDER), None, ('arm',)),
	'Fore': ('Arm', big(ELBOW), None, ('fore',)),
	'Thigh': ('Body', big(HIP), None, ('thigh',)),
	'Shin': ('Thigh', at(big(KNEE), shin), across, ('shin',)),
	'Heel': ('Shin', at(pivot['heel'], shin), across, ('heel',)),
	'Toe': ('Shin', at(pivot['toe'], shin), across, ('toe', 'side1', 'side2', 'axle')),
}
for i, (root, tip) in enumerate(CLAWS):
	n = 'claw%d' % (i + 1)
	# About the pin that curls its tip into the hand.
	JOINTS['Claw%d' % (i + 1)] = ('Fore', pivot[n], np.cross(np.array(root) - HAND, np.array(tip) - HAND), (n,))
HELD = {n: j for j, (_, _, _, names) in JOINTS.items() for n in names}
HELD['chin'] = 'Body'
joints = []
for s, tag in ((0, '.L'), (1, '.R')):
	for name, (parent, where, axis, _) in JOINTS.items():
		pair = name not in ('Body', 'Eye')
		if s and not pair:
			continue
		m = np.eye(4) if axis is None else aim((1, 0, 0), (0, 1, 0), axis, (0, 1, 0))
		m[:3, 3] = at(np.array(where), frame)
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


write_glb(os.path.join(OUT, 'enforcer.glb'), NAME, 'tools/assets/blender/enforcer.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n not in LIGHTS])),
	*((NAME + ' ' + n, NAME + n.capitalize(), *dressed([n])) for n in LIGHTS),
], png(sheet, OUT))
print('enforcer: done in %.0f s' % (time.time() - BEGAN))
