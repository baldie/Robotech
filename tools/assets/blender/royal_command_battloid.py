# The Royal Command Battloid (#3427): ComunidadMacrossRT's "Royal Invid Commander (Sera)"
# (Sketchfab; used with the maker's permission, CREDITS.md), a painted statue of 2,164
# triangles, rounded, put on joints and given what it needs to move, as one GLB the asset
# pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), about a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/royal_command_battloid.py -- <its .glb> <out dir>
#
# What it does:
#  - **Reads the left of each pair**; the right is its mirror, but for the cannon, which is
#    on its right arm alone.
#  - **Rounds it.** Every piece is smoothed through the maker's own corners, so the shape
#    holds and the flats go; what the maker folded hard stays hard.
#  - **Cuts free** what the statue has in one piece: the knee, the soles, the eye, and the
#    pink covers of the pods on its back.
#  - **Adds**, all dark and mostly out of sight: a drum in each knee, a foot that slides in
#    the hollow of each shin, a ball in each elbow, a palm for the loose fingers, the bore
#    of the cannon, and the missiles and engines in the pods.
#  - **Paint.** The maker's own, read off their picture with its edges drawn clean, and
#    lifted, worn and shaded as the other Invid are.
#  - **Paints it twice**, on two sheets laid out alike: navy and pink, the maker's own and
#    Sera's; and dark green and orange, Corg's (#3429), the colours of the show.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(SRC), os.path.abspath(OUT)
NAME = 'RoyalCommandBattloid'
# Canon.md, official.
HEIGHT = 8.75
TRIANGLES = 21000
SHEET = 512 if DRAFT else 2048

# ---- where things are, in the maker's numbers turned y up, front +z (the ground is -90.6) ----
GROUND = -90.6
HIP, KNEE, ANKLE = (9, -31, 8.7), (12.5, -47.2, 13.7), (12.5, -83, 10.6)
SHOULDER, ELBOW = (24.4, -6.6, 1.5), (31.2, -24.8, 7.6)
WRIST, KNUCKLE = (25.4, -41.5, 4.9), (24.3, -44, 4.9)
NECK = (0, -4.5, 2)
EYE, BORE = (0, -5.6, 16.1), (-30.8, -68.8, 4.9)
POD, HINGE = 12.4, 3.7
# The slope at the foot of each pod, where its engine is, and the way it looks.
ENGINE, ENGINE_WAY = (12.4, -31.6, -11.2), (0, -.61, -.79)

# ---- paint: sRGB ----
JOINT, HOLLOW, STEEL = (44, 42, 60), (20, 18, 30), (122, 112, 118)
WARHEAD, SHOT, HEAT = (96, 104, 190), (255, 172, 226), (255, 226, 240)
# How much brighter, and plus what: its dark paint and its pale.
LIFT = (1.3, (9, 7, 15)), (1.05, (0, 0, 0))
# Corg's, as they must be for the game's light to show them as the show does.
GREEN, ORANGE, SLOT = (104, 126, 104), (242, 160, 92), (156, 84, 48)
NIGHT, SHINE, LILAC = (34, 37, 58), (196, 200, 232), (180, 174, 186)
IRIS, PUPIL = (150, 205, 250), (16, 26, 48)
# The maker's navy and pink, and the dark pink of the slots.
NAVY, PINK, DARK_PINK = (48, 41, 74), (218, 122, 164), (164, 90, 120)
# The shine on its cockpit plate: how far down, how far to its left, and how wide (half).
SHINES = (.1, .2, .3, .45, .6, .8, .92), (-1, .6, 1.6, .3, -.4, .5, .6), (0, 1.2, 1.1, .6, .8, .5, 0)
# How far round its joint the shoulder is bare.
SEAT = 7
# How much of the green the maker's black keeps: on these pieces the show has none.
BARE, PANEL = {'arm': 1, 'knee': 1, 'hip': .8, 'blade': 1, 'fore': .6, 'gun': .6}, .3
LIGHTS = ('eye', 'muzzle', 'rounds', 'thrust')


# ---- read ----
def read(path):
	"""Its corners in our frame, joined; its triangles; each corner's place on the picture."""
	with open(path, 'rb') as file:
		data = file.read()
	size = struct.unpack('<I', data[12:16])[0]
	doc, blob = json.loads(data[20:20 + size]), data[28 + size:]

	def column(i):
		a = doc['accessors'][i]
		view = doc['bufferViews'][a['bufferView']]
		wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
		kind = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
		return np.frombuffer(blob, kind, a['count'] * wide, view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)
	mesh = doc['meshes'][0]['primitives'][0]
	raw = column(mesh['attributes']['POSITION']).astype('d')
	f = column(mesh['indices']).reshape(-1, 3).astype(int)
	uv = column(mesh['attributes']['TEXCOORD_0']).astype('d')[f]
	v, index = np.unique(np.round(raw, 4), axis=0, return_inverse=True)
	return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1), index.reshape(-1)[f], uv


def loose(f, count):
	"""The pieces that share no corner."""
	name = np.arange(count)
	while True:
		low = name[f].min(1)
		fresh = name.copy()
		for k in range(3):
			np.minimum.at(fresh, f[:, k], low)
		fresh = fresh[fresh]
		if (fresh == name).all():
			return name[f[:, 0]]
		name = fresh


def kept(v, f, uv, took):
	f, uv = f[took], uv[took]
	u, i = np.unique(f, return_inverse=True)
	return v[u], i.reshape(-1, 3), uv


bpy.ops.wm.read_factory_settings(use_empty=True)
V, F, UV = read(SRC)
PIECE = loose(F, len(V))
WHOLE = {p: kept(V, F, UV, PIECE == p) for p in np.unique(PIECE)}


def piece(*middle):
	"""The one whose box has this for its middle."""
	far = {p: np.linalg.norm((v.min(0) + v.max(0)) / 2 - middle) for p, (v, _, _) in WHOLE.items()}
	best = min(far, key=far.get)
	assert far[best] < .3, (middle, far[best])
	return WHOLE[best]


def joined(*pieces):
	"""Several as one, their corners welded."""
	v, f, uv, n = [], [], [], 0
	for a, b, c in pieces:
		v.append(a), f.append(b + n), uv.append(c)
		n += len(a)
	corner, index = np.unique(np.round(np.concatenate(v), 2) + 0., axis=0, return_inverse=True)
	f, uv = index.reshape(-1)[np.concatenate(f)], np.concatenate(uv)
	ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
	return corner, f[ok], uv[ok]


# ---- round ----
def rounded(v, f, uv, hard=(48, 80), levels=2, hold=.8):
	"""
	Smoothed through its own corners: twice cut in four, then the corners it was cut from pushed
	out until the smooth skin passes through where they were. A fold of over `hard[1]` degrees
	stays as sharp as it is, one under `hard[0]` goes round.
	"""
	me = bpy.data.meshes.new('round')
	me.from_pydata(v.tolist(), [], f.tolist())
	me.uv_layers.new(name='uv').data.foreach_set('uv', uv.reshape(-1).astype('f'))
	bm = bmesh.new()
	bm.from_mesh(me)
	bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
	bmesh.ops.join_triangles(bm, faces=bm.faces, cmp_uvs=True, angle_face_threshold=math.radians(28), angle_shape_threshold=math.radians(50))
	crease = bm.edges.layers.float.new('crease_edge')
	for e in bm.edges:
		if len(e.link_faces) == 2:
			e[crease] = float(np.clip((math.degrees(e.calc_face_angle(0)) - hard[0]) / (hard[1] - hard[0]), 0, 1))
	bm.to_mesh(me)
	bm.free()
	ob = bpy.data.objects.new('round', me)
	bpy.context.scene.collection.objects.link(ob)
	mod = ob.modifiers.new('s', 'SUBSURF')
	mod.subdivision_type, mod.use_limit_surface, mod.quality = 'CATMULL_CLARK', True, 4

	def skin():
		me.update()
		return bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
	mod.levels, now = 1, v.copy()
	for _ in range(6):
		out = np.empty(len(skin_ := skin().vertices) * 3, 'f')
		skin_.foreach_get('co', out)
		now = now + hold * .8 * (v - out.reshape(-1, 3)[:len(v)])
		me.vertices.foreach_set('co', now.astype('f').ravel())
	mod.levels = levels
	done = skin()
	done.calc_loop_triangles()
	p, t = np.empty(len(done.vertices) * 3, 'f'), np.empty(len(done.loop_triangles) * 3, 'i')
	done.vertices.foreach_get('co', p)
	done.loop_triangles.foreach_get('vertices', t)
	loops, places = np.empty(len(t), 'i'), np.empty(len(done.loops) * 2, 'f')
	done.loop_triangles.foreach_get('loops', loops)
	done.uv_layers['uv'].data.foreach_get('uv', places)
	bpy.data.objects.remove(ob)
	p, t, places = p.reshape(-1, 3).astype('d'), t.reshape(-1, 3), places.reshape(-1, 2)[loops].reshape(-1, 3, 2).astype('d')
	ok = flat(p, t)[1] > 1e-7
	return p, t[ok], places[ok]


def shape(bm_make):
	bm = bmesh.new()
	bm_make(bm)
	me = bpy.data.meshes.new('shape')
	bm.to_mesh(me)
	bm.free()
	return arrays(me)


def ball(middle, r, fine_by=3, wide=(1, 1, 1)):
	v, f = shape(lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=fine_by, radius=r))
	return v * wide + np.array(middle), f


def block(lo, hi, bevel, segments=3):
	"""A box with round edges."""
	lo, hi = np.array(lo, 'd'), np.array(hi, 'd')

	def make(bm):
		bmesh.ops.create_cube(bm, size=1)
		for v in bm.verts:
			v.co = Vector(np.array(v.co) * (hi - lo))
		bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, profile=.5, affect='EDGES')
	v, f = shape(make)
	return v + (lo + hi) / 2, f


def drum(middle, r, half, sides=28):
	"""A roller on an axle across the machine."""
	def make(bm):
		bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r, depth=2 * half)
		rim = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
		bmesh.ops.bevel(bm, geom=rim, offset=.7, segments=2, profile=.5, affect='EDGES')
	v, f = shape(make)
	return at(v, turn('Y', 90)) + np.array(middle), f


def merged(*parts):
	v, f, n = [], [], 0
	for a, b in parts:
		v.append(a), f.append(b + n)
		n += len(a)
	return np.concatenate(v), np.concatenate(f)


def mirrored_uv(v, f, uv):
	return v * [-1, 1, 1], f[:, ::-1], uv[:, ::-1]


# `fine`: each piece whole. `source`: the rounded skin of the maker's it is painted from.
fine, source = {}, {}


def take(name, skin, **close):
	source[name] = source.get(name, []) + [skin]
	fine[name] = capped(*tidy(skin[0], ragged(skin[1])), **close)



# The trunk: its left half and that in a mirror, made one down the middle.
v, f, uv = piece(12.712, -21.754, 7.54)
v = v.copy()
v[abs(v[:, 0]) < .35, 0] = 0
take('trunk', rounded(*joined((v, f, uv), mirrored_uv(v, f, uv))))
take('canopy', rounded(*piece(-.113, -23.609, 19.01)))
take('pack', rounded(*piece(-.218, -17.514, -7.96)))
take('chest', rounded(*piece(13.816, -15, 11.708)))
take('arm', rounded(*piece(26.927, -14.945, 3.917)))
take('hip', rounded(*piece(9.339, -34.30, 9.733)))

# The head: its eye set in the hood on its own, so it can light, and the blade on its crown given a thickness.
v, f, uv = piece(-.018, -3.52, 5.03)
lens = (abs(v[f][:, :, 2] - EYE[2]) < .12).all(1)
eye = np.unique(f[lens])
source['eye'] = [(v, f[lens], uv[lens])]
rest = kept(v, f, uv, ~lens)
rim = max(rims(rest[1]), key=lambda r: rest[0][r][:, 2].mean() + len(r))
skin = rounded(*rest)
source['head'], fine['head'] = [skin], capped(*tidy(skin[0], ragged(skin[1])), sink=(0, 0, -.4))
dome, faces = ball((0, 0, 0), 1)
front = faces[(dome[faces][:, :, 2] > -.01).all(1)]
fine['eye'] = tidy(dome * (2.2, 2.2, .7) + np.array((0, EYE[1], EYE[2] - .1)), front)
v, f, uv = piece(-.035, 3.507, -7.54)
v = v.copy()
thick = np.clip((v[:, 1] + 2) / 10, 0, 1)
v[:, 0] = np.sign(np.round(v[:, 0] + .035, 2)) * (.62 - .34 * thick)
take('blade', (v, f, uv))

# The leg: cut at the waist under the kneecap, hollow at the foot.
v, f, uv = piece(12.603, -59.51, 10.456)
above = (v[f][:, :, 1] > -47.36).all(1)
under = (v[f][:, :, 1] < -85.3).all(1) & (flat(v, f)[0][:, 1] < -.4)
take('knee', rounded(*kept(v, f, uv, above)), sink=(0, -1, 0))
UP = np.array((0, 1., 0))
take('shin', rounded(*kept(v, f, uv, ~above & ~under)), each=lambda rim: (UP, [(0, .9), (17, .8)]) if rim[:, 1].mean() < -70 else (UP * -1.5, None))
fine['drum'] = drum(KNEE, 7.4, 3.9)
# The foot: the maker's two soles, on a block that goes up into the shin.
soles = [piece(12.29, -87.98, z)[:2] for z in (19.43, 1.71)]
fine['sole'] = merged(*[block(v.min(0), v.max(0), .7) for v, _ in soles])
fine['foot'] = merged(block((8.4, -88.6, -1.6), (16.6, -84.6, 22.9), 1.2), block((8.9, -86, 2.2), (16.1, -73.5, 19), 1.6))

# The arm: a ball in the elbow, the hand's loose fingers on a palm, and on its right the cannon.
v, f, uv = piece(31.2, -26.551, 4.9)
take('fore', rounded(v, f, uv))
fine['elbow'] = ball((31.1, -24.6, 7.4), 3)
fine['thumb'] = rounded(*piece(23.91, -40.157, 5), hard=(20, 60), hold=1)[:2]
for name, z, y in (('finger1', 2.04, -46.91), ('finger2', 5.01, -46.99), ('finger3', 7.98, -47)):
	fine[name] = rounded(*piece(26.425, y, z), hard=(20, 60), hold=1)[:2]
v, f = drum((0, 0, 0), .9, 3.7, 14)
knuckles = at(v, turn('Y', 90)) + np.array((24.3, -43.8, 4.9)), f
fine['palm'] = merged(block((23.7, -46.2, .9), (27.4, -39.6, 8.9), 1), knuckles)
# The right forearm and the cannon are one: the arm's end off, and the cannon's rim on its.
v, f, uv = piece(-31.2, -26.561, 4.9)
wrist = kept(v, f, uv, ~(v[f][:, :, 1] < -50.4).all(1))
v, f, uv = piece(-32.69, -59.788, 4.9)
mouth = (v[f][:, :, 1] < -68.7).all(1)
v, f, uv = kept(v, f, uv, ~mouth)
rim = wrist[0][np.unique(max(rims(wrist[1]), key=len))]
near = np.linalg.norm(v[:, None] - rim[None], axis=2)
v = np.where((near.min(1) < .5)[:, None], rim[near.argmin(1)], v)
IN = np.array((0, 1., 0))
take('gun', rounded(*joined(wrist, (v, f, uv))), each=lambda rim: (IN, [(0, .72), (3.4, .66)]) if rim[:, 1].mean() < -65 else (IN * 0, None))
v, f = ball((0, 0, 0), 1)
fine['muzzle'] = tidy(v * (1.45, .8, 2.1) + np.array((BORE[0], BORE[1] + 2.1, BORE[2])), f[(v[f][:, :, 1] < .01).all(1)])

# The pod: its cover in two leaves, each on its outer edge; under them, two rows of missiles.
v, f, uv = piece(12.38, -13.609, -10.1)
cover = [(12.4, 3.6), (12.4, -29.4), (16.1, -3.2), (16.1, -22.6), (8.7, -3.2), (8.7, -22.6), (11.2, -4.2), (13.6, -4.2), (9.9, -12.9), (14.9, -12.9), (12.4, -12.9), (11.2, -21.6), (13.6, -21.6)]
ours = np.array([any(np.hypot(x - a, y - b) < .12 for a, b in cover) and z < -10.5 for x, y, z in v])
leaf = ours[f].all(1)
OUTWARD = np.array((0, 0, 1.))
take('pod', rounded(*kept(v, f, uv, ~leaf)), each=lambda rim: (OUTWARD, [(0, .97), (2.4, .94)]) if rim[:, 2].mean() < -9 else (OUTWARD * 0, None))
for name, side in (('leafo', 1), ('leafi', -1)):
	mine = leaf & ((v[f].mean(1)[:, 0] - POD) * side > 0)
	a, b, c = rounded(*kept(v, f, uv, mine), hard=(60, 90))
	source[name] = [(a, b, c)]
	# As thick as a plate: its inside is its outside, a little in.
	inside = a + np.array((0, 0, .55))
	edge = [(x, y) for loop in rims(b) for x, y in zip(loop, loop[1:] + loop[:1])]
	n = len(a)
	wall = np.array([t for x, y in edge for t in ((y, x, x + n), (y, x + n, y + n))])
	fine[name] = np.concatenate([a, inside]), np.concatenate([b, b[:, ::-1] + n, wall])
ROWS = np.arange(-2.4, -25, -3.5)
fine['rounds'] = merged(*[ball((POD + x, y, -9.6), 1.35, 2, (1, 1, 1.3)) for y in ROWS for x in (-1.5, 1.5)])
v, f = drum((0, 0, 0), 2.3, .9, 24)
fine['engine'] = at(v, on(aim((1, 0, 0), (0, 0, 1), ENGINE_WAY, (1, 0, 0)), (0, 0, 0), ENGINE)), f
fine['thrust'] = ball(np.array(ENGINE) + unit(ENGINE_WAY) * 2.6, 3.7)
print('battloid: shaped in %.0f s' % (time.time() - BEGAN))
for name, (v, f) in fine.items():
	print('battloid: %-7s %6d triangles, %d holes' % (name, len(f), len(rims(f))))

# ---- slim ----
MIRROR = np.diag([-1., 1, 1, 1])
ONCE = ('trunk', 'canopy', 'pack', 'head', 'eye', 'blade', 'fore', 'gun', 'muzzle')
sides = {n: 1 if n in ONCE else 2 for n in fine}
FEW = {'drum': .35, 'foot': .3, 'sole': .5, 'elbow': .6, 'palm': .5, 'rounds': .55, 'muzzle': .3, 'thrust': .6, 'engine': .5, 'canopy': .8, 'trunk': 1.25, 'head': 1.4, 'finger1': .6, 'finger2': .6, 'finger3': .6, 'thumb': .6}
area = {n: flat(*fine[n])[1].sum() for n in fine}
want = {n: FEW.get(n, 1) * area[n] ** .62 for n in fine}
k = TRIANGLES / sum(want[n] * sides[n] for n in fine)
slim = {n: decimated(*fine[n], min(len(fine[n][1]), max(60, int(want[n] * k)))) for n in fine}
print('battloid: %.0f s,' % (time.time() - BEGAN), {n: len(f) for n, (_, f) in slim.items()})
body = [n for n in slim if n not in ('thrust',)]
top, low = (pick(pick(slim[n][0][:, 1]) for n in body) for pick in (max, min))
scale = HEIGHT / (top - low)
frame = np.diag([scale, scale, scale, 1.]) @ move((0, -low, -HIP[2]))
wide = 2 * max(abs(slim[n][0][:, 0]).max() for n in body) * scale
deep = (max(slim[n][0][:, 2].max() for n in body) - min(slim[n][0][:, 2].min() for n in body)) * scale
print('battloid: %.3f m high, %.3f wide, %.3f deep, %.5f m to one of the maker\'s' % (HEIGHT, wide, deep, scale))


# ---- the maker's picture, its edges drawn clean ----
def blurred(a, sigma):
	"""Along both sides of a picture, by a bell `sigma` texels wide."""
	n = len(a)
	x = np.minimum(np.arange(n), n - np.arange(n))
	bell = np.exp(-.5 * (x / sigma) ** 2)
	spread_ = np.fft.rfft(bell / bell.sum())
	shape_ = (-1,) + (1,) * (a.ndim - 1)
	a = np.fft.irfft(np.fft.rfft(a, axis=0) * spread_.reshape(shape_), n, axis=0)
	a = np.swapaxes(a, 0, 1)
	a = np.fft.irfft(np.fft.rfft(a, axis=0) * spread_.reshape(shape_), n, axis=0)
	return np.swapaxes(a, 0, 1)


def larger(a, by):
	"""`by` times the size, each texel run smoothly into the next."""
	n = len(a)
	where = np.clip((np.arange(n * by) + .5) / by - .5, 0, n - 1)
	i, t = np.floor(where).astype(int), where % 1
	j = np.minimum(i + 1, n - 1)
	a = a[i] * (1 - t)[:, None, None] + a[j] * t[:, None, None]
	return a[:, i] * (1 - t)[None, :, None] + a[:, j] * t[None, :, None]


def picture(path):
	"""The maker's paint, 0 to 255: the ragged edges of its pink made smooth."""
	img = bpy.data.images.load(path)
	img.colorspace_settings.name = 'Non-Color'
	size = img.size[0]
	raw = np.empty(size * size * 4, 'f')
	img.pixels.foreach_get(raw)
	raw = raw.reshape(size, size, 4)[::-1, :, :3].astype('d') * 255
	by = 2 if DRAFT else 3
	a = larger(raw, by)
	pink = np.clip((a[..., 0] - a[..., 2] - 0) / 18 * (a[..., 0] > 105), 0, 1)
	inside = np.clip((blurred(pink, 1.5 * by) - .5) * 2.2 * by + .5, 0, 1)
	fill = lambda m: blurred(a * m[..., None], .5 * by) / np.maximum(blurred(m, .5 * by), 1e-3)[..., None]  # noqa: E731
	far = lambda m: blurred(a * m[..., None], 5 * by) / np.maximum(blurred(m, 5 * by), 1e-3)[..., None]  # noqa: E731
	known = lambda m: np.clip(blurred(m, .5 * by) * 3, 0, 1)[..., None]  # noqa: E731
	of = lambda m: fill(m) * known(m) + far(m) * (1 - known(m))  # noqa: E731
	clean = of(pink) * inside[..., None] + of(1 - pink) * (1 - inside[..., None])
	# The swatches and the eye, top left, as they are.
	corner = np.zeros(len(a), bool)
	corner[:76 * by] = True
	keep = corner[:, None] & (np.arange(len(a)) < 168 * by)[None]
	return np.clip(np.where(keep[..., None], a, clean), 0, 255)


PICTURE = picture(os.path.join(os.path.dirname(SRC), 'textures', 'body.png'))
print('battloid: picture read, %.0f s' % (time.time() - BEGAN))


def seen(uv):
	"""The picture's colour at each place."""
	n = len(PICTURE)
	p = np.clip(uv * n - .5, 0, n - 1.001)
	i, t = np.floor(p).astype(int), p % 1
	at_ = lambda dx, dy: PICTURE[i[:, 1] + dy, i[:, 0] + dx]  # noqa: E731
	x, y = t[:, :1], t[:, 1:]
	return (at_(0, 0) * (1 - x) + at_(1, 0) * x) * (1 - y) + (at_(0, 1) * (1 - x) + at_(1, 1) * x) * y


# ---- paint ----
def tree_of(names):
	vs, fs, n0 = [], [], 0
	for n in names:
		for s in range(sides[n]):
			v, f = slim[n]
			vs.append(v * [-1, 1, 1] if s else v)
			fs.append((f[:, ::-1] if s else f) + n0)
			n0 += len(v)
	return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)


solid = tree_of([n for n in fine if n not in LIGHTS])
rays = sphere(48)
LAMP = {'muzzle': SHOT, 'rounds': WARHEAD, 'thrust': HEAT}
OWN = {'drum': JOINT, 'elbow': JOINT, 'foot': JOINT, 'palm': JOINT, 'engine': JOINT, 'sole': STEEL, 'thumb': STEEL, 'finger1': STEEL, 'finger2': STEEL, 'finger3': STEEL}


def lifted(c):
	"""The maker's paint as it must be to look the same in the game's light, which has more shade in it."""
	pale = np.clip((c.max(1) - 80) / 90, 0, 1)[:, None]
	dark, light = (c * by + np.array(plus) for by, plus in LIFT)
	return np.minimum(255, dark + (light - dark) * pale)


def corgs(name, points, paint, sera):
	"""
	Corg's paint where the maker's is `paint` (nan where there is none, and it is ours, `sera`):
	green for the navy, orange for the pink, each as light or dark as the maker has it there.
	"""
	if name == 'eye':
		# Blue, a dark bar up it, a dark rim round it.
		across, out = abs(points[:, 0]), np.hypot(points[:, 0], points[:, 1] - EYE[1])
		dark = np.maximum(np.clip((.62 - across) / .12, 0, 1), np.clip((out - 1.95) / .12, 0, 1))[:, None]
		return np.array(IRIS) * (1 - dark) + np.array(PUPIL) * dark
	if name in ('thumb', 'palm', 'finger1', 'finger2', 'finger3', 'elbow'):
		return np.repeat(np.array(LILAC, 'd')[None], len(points), 0)
	ours = np.isnan(paint[:, 0])
	p = np.where(ours[:, None], 0, paint)
	pink = np.clip((p[:, 0] - p[:, 1] - 14) / 40, 0, 1)[:, None]
	deep = np.clip((p[:, 0] - DARK_PINK[0]) / (PINK[0] - DARK_PINK[0]), 0, 1)[:, None]
	bright = np.clip(p.sum(1) / sum(NAVY), BARE.get(name, PANEL), 1.25)[:, None]
	c = np.array(GREEN) * bright * (1 - pink) + (np.array(SLOT) * (1 - deep) + np.array(ORANGE) * deep) * pink
	if name == 'canopy':
		# Near-black, with the one long shine the show draws down it.
		x, y = points[:, 0], points[:, 1]
		lo, hi = fine[name][0][:, 1].min(), fine[name][0][:, 1].max()
		down = (hi - y) / (hi - lo)
		middle, half = (np.interp(down, SHINES[0], k) for k in SHINES[1:])
		lit = np.clip((half - abs(x - middle)) / .2 + .5, 0, 1) * (half > 0)
		c = np.array(NIGHT) + (np.array(SHINE) - np.array(NIGHT)) * lit[:, None]
	if name == 'arm':
		cap = np.clip((SEAT - np.linalg.norm(points - np.array(SHOULDER), axis=1)) / .2 + .5, 0, 1)[:, None]
		c = c + (np.array(LILAC) - c) * cap
	c[ours] = sera[ours]
	return c


def colours(name):
	v, f = fine[name]
	if name in LAMP:
		def lamp(points, who, share):
			c = np.repeat(np.array(LAMP[name], 'd')[None], len(points), 0)
			if name == 'rounds':
				# Each a dark ring round a pale nose.
				c = c * np.clip((-points[:, 2] - 9.4) / 1.8, .35, 1)[:, None]
				c[points[:, 2] < -11.05] = (200, 206, 255)
			return np.concatenate([c, c], 1) / 255
		return lamp
	made, places, count = [], [], 0
	for a, b, c in source.get(name, []):
		made.append((a, b)), places.append(c)
	if made:
		a, b = made[0]
		skin, uv = BVHTree.FromPolygons(a.tolist(), b.tolist(), all_triangles=True), places[0]
	if name != 'eye':
		sky = skylight(solid, v, f, rays, 34, 3)
		ridge, seams = ridges(v, f, 34), seam_tree(v, f, np.zeros(len(f), int), 30)

	def colour(points, who, share):
		c = np.repeat(np.array(OWN.get(name, HOLLOW), 'd')[None], len(points), 0)
		theirs = np.full_like(c, np.nan)
		if made:
			hit = [skin.find_nearest(Vector(p)) for p in points]
			ok = np.array([d < (4 if name == 'eye' else .3) for _, _, _, d in hit])
			at_, tri = np.array([h[0] for h in hit]), np.array([h[2] for h in hit])
			corners = a[b[tri]]
			w = np.stack([np.linalg.norm(np.cross(corners[:, y] - at_, corners[:, z] - at_), axis=1) for y, z in ((1, 2), (2, 0), (0, 1))], 1)
			w /= np.maximum(w.sum(1), 1e-12)[:, None]
			paint = seen((uv[tri] * w[..., None]).sum(1))
			theirs[ok] = paint[ok]
			c[ok] = paint[ok] if name == 'eye' else lifted(paint[ok])
		corg = corgs(name, points, theirs, c)
		if name == 'eye':
			return np.concatenate([np.minimum(1, c / 255 * 1.35), corg / 255], 1)
		if name in ('leafo', 'leafi'):
			inner = flat(v, f)[0][who][:, 2] > .3
			c[inner] = corg[inner] = JOINT
		if name == 'engine':
			bore = np.linalg.norm(points - (np.array(ENGINE) + unit(ENGINE_WAY) * .9), axis=1) < 1.55
			c[bore] = corg[bore] = HOLLOW
		near = np.array([ridge.find(p)[2] for p in points])
		wear = np.clip(1.1 - near / .3, 0, 1)[:, None]
		dark = c.sum(1) < 150
		line = np.array([seams.find(p)[2] or 0 for p in points]) if len(made) else np.full(len(points), 9)
		# A piece with no fold in it has no seam to find, and Sera's is dark all over for it (#3427).
		folded = seams.find(points[0])[2] is not None
		open_sky = (sky[f[who]] * share).sum(1)

		def finished(c, line):
			c = c + (np.minimum(255, c * 1.25 + 24) - c) * wear * np.where(dark, .25, .7)[:, None]
			c = c + (np.array(HOLLOW) - c) * np.clip(1.5 - line / .16, 0, 1)[:, None] * .85
			return c / 255 * (.55 + .45 * np.clip(open_sky / .6, 0, 1) ** .8)[:, None]
		return np.concatenate([finished(c, line), finished(corg, line if folded else np.full(len(points), 9))], 1)
	return colour


uvs = unwrapped(slim, SHEET)
# Both paints at once: red, green and blue of Sera's, then of Corg's.
sheet, done = np.zeros((SHEET, SHEET, 6)), np.zeros((SHEET, SHEET), int)
for name in slim:
	painted(sheet, done, uvs[name], *slim[name], *fine[name], colours(name))
print('battloid: %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))


def without_specks(a):
	"""Each texel the middle one of the nine round it: slivers of a neighbour's paint, caught at the seams of the maker's picture, go."""
	round_it = np.stack([np.roll(a, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)])
	return np.partition(round_it, 4, axis=0)[4]


sheet = (filled(sheet, done) * 255).round().astype('u1')
for _ in range(3):
	sheet = without_specks(sheet)
sheet = sheet / 255

# ---- joints: (its parent, where it turns, the way its own x points if it is a hinge, its pieces) ----
JOINTS = {
	'Body': (None, (0, HIP[1], HIP[2]), None, ('trunk', 'canopy', 'pack', 'chest', 'pod', 'rounds', 'engine', 'thrust')),
	'Head': ('Body', NECK, None, ('head', 'eye', 'blade')),
	'Arm': ('Body', SHOULDER, None, ('arm',)),
	'Fore': ('Arm', ELBOW, None, ('elbow',)),
	'Hand': ('Fore', WRIST, None, ('thumb', 'palm')),
	'Fingers': ('Hand', KNUCKLE, (0, 0, -1), ('finger1', 'finger2')),
	'Index': ('Hand', KNUCKLE, (0, 0, -1), ('finger3',)),
	'LidO': ('Body', (POD + HINGE, -12.9, -11), (0, -1, 0), ('leafo',)),
	'LidI': ('Body', (POD - HINGE, -12.9, -11), (0, 1, 0), ('leafi',)),
	'Thigh': ('Body', HIP, None, ('hip', 'knee')),
	'Shin': ('Thigh', KNEE, None, ('shin', 'drum')),
	'Foot': ('Shin', ANKLE, None, ('sole', 'foot')),
}
HELD = {n: j for j, (_, _, _, names) in JOINTS.items() for n in names}
HELD.update(fore='Fore.L', gun='Fore.R', muzzle='Fore.R')
joints = []
for s, tag in ((0, '.L'), (1, '.R')):
	for name, (parent, where, axis, _) in JOINTS.items():
		pair = name not in ('Body', 'Head')
		if s and not pair:
			continue
		m = np.eye(4) if axis is None else aim((1, 0, 0), (0, 0, 1), axis, (0, 0, 1) if axis[1] else (0, 1, 0))
		m[:3, 3] = at(np.array(where, 'd'), frame)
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


# Corg's sheet rides on the thrust, whose own light is the same on both: the game gives
# whichever sheet it wants to every piece (src/render/city/royalModel.ts).
write_glb(os.path.join(OUT, 'battloid.glb'), NAME, 'tools/assets/blender/royal_command_battloid.py', joints, [
	(NAME + ' shell', NAME, *dressed([n for n in slim if n not in LIGHTS])),
	*((NAME + ' ' + n, NAME + n.capitalize(), *dressed([n])) for n in LIGHTS),
], {NAME: png(sheet[..., :3], OUT), NAME + 'Thrust': png(sheet[..., 3:], OUT)})
print('battloid: done in %.0f s' % (time.time() - BEGAN))
