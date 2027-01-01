# The Alpha Fighter in all three forms (#4361): David's two models on one skeleton. His
# fighter (Nico_3D's, MIT, as alpha_fighter.py and fighter_gear.py painted it and stood it on
# its gear) and his Battloid (VertexNebula's, CC BY-SA; CREDITS.md), each cut at its joints.
#
# Run with Blender 5.3 (assets/private.md), a minute or two:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/alpha_veritech.py -- <alpha.glb> <alpha_battloid.stl> <out dir> [draft]
#
# What it does:
#  - **One skeleton, standing as the Battloid.** Both models are the same machine folded two
#    ways, so each joint carries the two versions of its part: `F.<joint>` the fighter's and
#    `B.<joint>` the Battloid's, one of them shown at a time (src/render/city/alphaChange.ts).
#    `FOLDED` says where each joint is in the fighter: unfolded from there, a fighter's part
#    lies over the Battloid's. The same table is in src/render/city/alphaForms.ts, and
#    alphaForms.test.ts holds the two together: folded, the file is David's fighter.
#  - **The fighter is not touched**: its own triangles, paint and gear, cut where they meet.
#  - **The Battloid** is cut at the neck, waist, shoulders, elbows, hips, knees and ankles, each
#    cut closed, with a ball in each joint that bends. The left half is used for both sides:
#    its right hand was one piece with the gun, which is cut off and closed.
#  - **Three paints** on the Battloid, laid out as the fighter's are.
# The file's frame: metres, y = 0 the ground, front +z, its left +x.
import json
import os
import struct
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403
from mathutils.geometry import tessellate_polygon  # noqa: E402
from new_veritech import corners, rims as open_rims, split  # noqa: E402

BEGAN = time.time()
FIGHTER, PRINT, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(OUT)
NAME = 'AlphaVeritech'
SHEET = 512 if DRAFT else 1024
# 8.75 m to the top of its shoulders, its highest solid part; its two fins stand 0.7 m over them.
SCALE, MIDDLE = 8.75 / 104.9, -79.0


def spot(x, y, z):
	"""A place on the print, in the file's frame."""
	return np.array([x, z, MIDDLE - y]) * (SCALE, SCALE, SCALE)


# ---- the skeleton: where each joint is as the Battloid stands (on the print), its lean, and what carries it ----
LEG, ARM = 9, 12
JOINTS = {
	'Body': (None, (0, -79, 72), 0),
	'Waist': ('Body', (0, -82, 70), 0),
	'Head': ('Body', (0, -80, 91), 0),
	'Nose': ('Body', (0, -66, 89), 0),
	'Sensor': ('Body', (-10.5, -79, 91), 0),
	'Wing.L': ('Body', (8, -65, 86), 0),
	'Arm.L': ('Body', (24.5, -79.5, 86), ARM),
	'Fore.L': ('Arm.L', (27.3, -79.5, 79.5), ARM),
	'Hand.L': ('Fore.L', (29.2, -83.5, 61.5), ARM),
	'Thigh.L': ('Body', (8, -84, 60), LEG),
	'Shin.L': ('Thigh.L', (15.5, -81, 46.5), LEG),
	'Toe.L': ('Shin.L', (21, -84, 11), 0),
	'Heel.L': ('Shin.L', (16.5, -74, 17), 0),
}
# ---- and where it is in the fighter: metres in the fighter's own frame, and turned (degrees): about x, then, first, about y ----
FOLDED = {
	'Body': ((0, .35, -.5), 0, 0),
	'Waist': ((0, 1.15, -.75), 90, 0),
	'Head': ((0, 1.78, 1.28), 180, 0),
	'Nose': ((0, 2.0, .5), -90, 0),
	'Sensor': ((-.6, 1.3, .2), 0, 0),
	'Wing.L': ((1.35, 1.9, -3.5), -90, 0),
	'Arm.L': ((.8, 2.47, -1.9), 90, 90),
	'Fore.L': ((.8, 2.47, -2.35), 90, 90),
	'Hand.L': ((.8, 2.4, -3.1), 90, 90),
	'Thigh.L': ((.82, 1.25, -.95), 90, 90),
	'Shin.L': ((.95, 1.25, -1.72), 90, 90),
	# The toes point back, their sole to the heel's.
	'Toe.L': ((1.2, 1.25, -3.75), (90, 90, 90), 0),
	'Heel.L': ((.95, 1.2, -3.75), 90, 90),
}


def folded(name):
	place, x, y = FOLDED[name]
	rot = turn('X', x[0]) @ turn('Y', x[1]) @ turn('X', x[2]) if isinstance(x, tuple) else turn('X', x) @ turn('Y', y)
	return move(place) @ rot


MIRROR = np.diag([-1.0, 1, 1, 1])
rest = {n: move(spot(*p)) @ turn('Z', lean) for n, (_, p, lean) in JOINTS.items()}
wrapped = {n: folded(n) for n in JOINTS}
carried = {n: up for n, (up, _, _) in JOINTS.items()}
for n in [n for n in JOINTS if n.endswith('.L')]:
	r = n[:-1] + 'R'
	rest[r], wrapped[r] = MIRROR @ rest[n] @ MIRROR, MIRROR @ wrapped[n] @ MIRROR
	up = carried[n]
	carried[r] = up[:-1] + 'R' if up.endswith('.L') else up


# ---- the fighter, from its finished file ----
def read(path):
	with open(path, 'rb') as file:
		data = file.read()
	size = struct.unpack('<I', data[12:16])[0]
	doc, blob = json.loads(data[20:20 + size]), data[28 + size:]

	def get(i):
		a = doc['accessors'][i]
		view = doc['bufferViews'][a['bufferView']]
		wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
		return np.frombuffer(blob, {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']], a['count'] * wide, view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)
	meshes = {}
	for m in doc['meshes']:
		p = m['primitives'][0]
		a, i = p['attributes'], get(p['indices']).ravel().astype(int)
		meshes[m['name'].split()[-1]] = (
			np.concatenate([get(a[k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')], 1)[i].reshape(-1, 3, 8).astype('d'),
			get(a['JOINTS_0'])[i].reshape(-1, 3, 4)[:, 0, 0].astype(int))
	names = [doc['nodes'][j]['name'] for j in doc['skins'][0]['joints']]
	places = {doc['nodes'][j]['name']: np.array(doc['nodes'][j].get('translation', (0, 0, 0)), 'd') for j in doc['skins'][0]['joints']}
	sheets = {}
	for m in doc['materials']:
		im = doc['images'][doc['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
		v = doc['bufferViews'][im['bufferView']]
		sheets[m['name']] = blob[v['byteOffset']:v['byteOffset'] + v['byteLength']]
	return meshes, names, places, sheets


fighter, gear_names, gear_at, fighter_sheets = read(FIGHTER)
if len(gear_names) < 2:
	sys.exit('alpha_veritech: run fighter_gear.py on %s first' % FIGHTER)


def lid(loop):
	"""Triangles (numbers in `loop`) closing a hole of any outline, facing away from the piece it is in."""
	after = np.roll(loop, -1, 0)
	way = np.cross(loop, after).sum(0)
	out = np.array(tessellate_polygon([[Vector(p) for p in loop]]), int).reshape(-1, 3)
	n = np.cross(loop[out[:, 1]] - loop[out[:, 0]], loop[out[:, 2]] - loop[out[:, 0]]).sum(0)
	return out[:, ::-1] if n @ way > 0 else out


def knifed(t, cuts):
	"""Cut clean through on each plane, where `near` (a test on each triangle's middle) lets it."""
	for point, normal, near in cuts:
		ok = near(*t[..., :3].mean(1).T)
		(a, _), (b, _) = split(t[ok], np.zeros(ok.sum(), int), point, normal)
		t = np.concatenate([t[~ok], a, b])
	return t


def sorted_out(t, part):
	"""{part: its triangles}, by each one's middle."""
	names = part(*t[..., :3].mean(1).T)
	return {n: t[names == n] for n in np.unique(names)}


# Where the seam across each arm's box is, how high the legs reach, and where the wings meet them.
SEAM = lambda y: -2.6 + (y - 2.02) * .56
TOP = lambda z: np.where(z < -1.2, 1.8, 1.68)
NOSE = lambda y: .75 - (y - 1.6) * .77
UNDER_WING = lambda x: 1.94 - .143 * x
yes = lambda x, y, z: np.ones(len(x), bool)
aft = lambda x, y, z: z < -.3


def fighter_part(x, y, z):
	out = np.full(len(x), 'Body', object)
	out[(x < .43) & (z > NOSE(y))] = 'Nose'
	out[(x < .43) & (y < 1.66) & (z < -.72) & (z > -2.3)] = 'Waist'
	leg = (z < -.42) & (x < 1.85) & ((x > .43) | (z < -2.3)) & (y < np.where(x > 1.3, UNDER_WING(x), TOP(z)))
	out[leg] = np.select([z[leg] > -1.72, (x[leg] > .62) & ((z[leg] < -3.99) | ((z[leg] < -3.74) & (abs(y[leg] - 1.28) < .3)))], ['Thigh.L', 'Toe.L'], 'Shin.L')
	out[~leg & (((x > 1.3) & (z < .45)) | ((y > 1.66) & (z < -1.3)))] = 'Wing.L'
	arm = (y > 2.06) & (x > .325) & (z < -.6)
	out[arm] = np.where(z[arm] > SEAM(y[arm]), 'Arm.L', 'Fore.L')
	return out


hull, of = fighter['body']
hull = hull[of == gear_names.index('Body')]
hull = hull[hull[..., 0].mean(1) > 0]
hull = knifed(hull, [
	((.43, 0, 0), (1, 0, 0), lambda x, y, z: (z > -2.35) & ((z > .2) | (y < 1.7))),
	((0, 1.6, .75), (0, .77, 1), lambda x, y, z: x < .43),
	((0, 1.66, 0), (0, 1, 0), lambda x, y, z: (x < .43) & (z < .2)),
	((0, 0, -.72), (0, 0, 1), lambda x, y, z: (x < .43) & (y < 1.66)),
	((0, 0, -2.3), (0, 0, 1), lambda x, y, z: (x < .43) & (y < 1.8)),
	((1.3, 0, 0), (1, 0, 0), lambda x, y, z: (y > 1.5) & (y < 2.1)),
	((0, 0, .45), (0, 0, 1), lambda x, y, z: x > 1.3),
	((0, 1.94, 0), (.143, 1, 0), lambda x, y, z: (x > 1.3) & aft(x, y, z)),
	((0, 1.68, 0), (0, 1, 0), lambda x, y, z: (x < 1.3) & (x > .43) & aft(x, y, z) & (z > -1.3)),
	((0, 0, -1.2), (0, 0, 1), lambda x, y, z: (x < 1.3) & (y < 2)),
	((0, 1.8, 0), (0, 1, 0), lambda x, y, z: (x < 1.3) & (z < -1.1)),
	((0, 0, -.42), (0, 0, 1), lambda x, y, z: y < 1.75),
	((0, 0, -1.72), (0, 0, 1), lambda x, y, z: (y < 1.8)),
	((0, 0, -3.74), (0, 0, 1), lambda x, y, z: (y < 1.8) & (x < 1.85)),
	((0, 0, -3.99), (0, 0, 1), lambda x, y, z: (y < 1.8) & (x < 1.85)),
	((0, 1.58, 0), (0, 1, 0), lambda x, y, z: (z < -3.7) & (z > -4.01) & (x < 1.85)),
	((0, .98, 0), (0, 1, 0), lambda x, y, z: (z < -3.7) & (z > -4.01) & (x < 1.85)),
	((1.85, 0, 0), (1, 0, 0), lambda x, y, z: z < -.4),
	((0, 0, -1.3), (0, 0, 1), lambda x, y, z: (y > 1.6) & (y < 2.3)),
	((.43, 0, 0), (1, 0, 0), lambda x, y, z: (z < -1.2) & (y > 1.6) & (y < 2.1)),
	((.62, 0, 0), (1, 0, 0), lambda x, y, z: (y < 1.8) & (z < -3.6)),
	((0, 2.06, 0), (0, 1, 0), lambda x, y, z: z < -.5),
	((.325, 0, 0), (1, 0, 0), lambda x, y, z: (z < -.5) & (y > 2.06)),
	((0, 0, -.6), (0, 0, 1), lambda x, y, z: (y > 2.06) & (x > .325)),
	((0, 2.02, -2.6), (0, -.56, 1), lambda x, y, z: (y > 2.06) & (x > .325)),
])
cut = sorted_out(hull, fighter_part)


def sampled(name, uv):
	"""The colours of one of its sheets at places on it, 0 to 1."""
	path = os.path.join(OUT, 'sampled.png')
	with open(path, 'wb') as file:
		file.write(fighter_sheets[name])
	image = bpy.data.images.load(path)
	wide, high = image.size
	pixels = np.array(image.pixels[:]).reshape(high, wide, -1)[..., :3]
	os.remove(path)
	return pixels[((1 - uv[:, 1]) * high).astype(int) % high, (uv[:, 0] * wide).astype(int) % wide]


# What shows where it is cut: its main colour on the wings and the back, white under the hips, and elsewhere its frames' slate.
places = hull[..., 6:].mean(1)
tones = np.stack([sampled('AlphaFighter' + p, places) for p in ('Red', 'Blue', 'Green')], 1)


def tone(*wanted):
	"""The place on its sheets nearest to a colour on each of the three."""
	return places[np.argmin(np.abs(tones - np.array(wanted)).sum((1, 2)))]


top = hull[..., 4].mean(1) * (hull[..., 0].mean(1) > 2)
main = np.median(tones[top > .9], 0)
LID = {'Wing.L': tone(*main), 'Body': tone(*main), 'Waist': tone(*[(.85, .85, .85)] * 3)}
steel = tone(*[(.36, .4, .46)] * 3)
print('alpha: lids', [np.round(tones[np.argmin(abs(places - u).sum(1))], 2).tolist() for u in (*LID.values(), steel)])


def lidded(t, own):
	"""Its cuts closed, but not down its middle, where its other half is."""
	lids = [loop[lid(loop)] for loop in open_rims(t)]
	lids = [corners(p[abs(p[..., 0]).max(1) > 1e-3], LID.get(own, steel)) for p in lids]
	return np.concatenate([t, *lids])


cut = {n: lidded(t, n) for n, t in cut.items()}


def mirror_of(t):
	out = t[:, ::-1].copy()
	out[..., [0, 3]] *= -1
	return out


def put(t, m):
	"""Triangles carried by a matrix, turned no other way out."""
	out = t.copy()
	out[..., :3] = t[..., :3] @ m[:3, :3].T + m[:3, 3]
	out[..., 3:6] = t[..., 3:6] @ m[:3, :3].T
	return out


bones, numbers = [], {}


def bone(name, up, frame):
	numbers[name] = len(bones)
	bones.append((name, up, frame))


order = ['Body', 'Waist', 'Head', 'Nose', 'Sensor'] + [p + s for p in ('Wing', 'Arm', 'Fore', 'Hand', 'Thigh', 'Shin', 'Toe', 'Heel') for s in ('.L', '.R')]
for n in order:
	bone(n, carried[n], rest[n])
unfold = {n: rest[n] @ np.linalg.inv(wrapped[n]) for n in order}
made = {'fighter': [], 'engines': []}


def straight(n):
	"""A frame at the joint's place whose axes are the fighter's, as it is folded."""
	m = unfold[n].copy()
	m[:3, 3] = rest[n][:3, 3]
	return m


def holds(mesh, joint, t):
	made.setdefault(mesh, []).append((t, np.full(len(t) * 3, numbers[joint])))


for n in order:
	own = n[:-1] + 'L' if n.endswith('.R') else n
	if own in cut or n == 'Head':
		bone('F.' + n, n, straight(n))
	if own in cut:
		t = cut[own]
		if n.endswith('.R'):
			t = mirror_of(t)
		elif not n.endswith('.L'):
			t = np.concatenate([t, mirror_of(t)])
		holds('fighter', 'F.' + n, put(t, unfold[n]))
# Its gear, on joints of its own, as fighterGear.ts folds them.
for name in gear_names[1:]:
	on_ = 'Nose' if name.startswith('Nose') else 'Shin.' + name[-1]
	frame = unfold[on_] @ move(gear_at[name])
	bone(name, 'F.' + on_, frame)
	t, of = fighter['body']
	holds('fighter', name, put(t[of == gear_names.index(name)], unfold[on_]))
for paint in ('Red', 'Blue', 'Green'):
	holds('head' + paint, 'F.Head', put(fighter['head' + paint][0], unfold['Head']))
lamps = fighter['engines'][0]
mid = lamps[..., :3].mean(1)
for s, side in (('.L', 1), ('.R', -1)):
	for n, high in (('Fore', True), ('Shin', False)):
		t = lamps[(mid[:, 0] * side > 0) & ((mid[:, 1] > 2.05) == high)]
		holds('engines', 'F.' + n + s, put(t, unfold[n + s]))
print('alpha: the fighter in %d parts, %s' % (len(cut), {n: len(t) for n, t in cut.items()}))


# ---- the Battloid, from the print ----
whole = stl(PRINT)


def shells(v, f):
	e, pair = edges(f)
	return spread(np.arange(len(f)), *pair.T)


loose = shells(*whole)
box = {i: (whole[0][whole[1][loose == i]].reshape(-1, 3).min(0), whole[0][whole[1][loose == i]].reshape(-1, 3).max(0)) for i in range(loose.max() + 1)}


def shell(test):
	return tidy(whole[0], whole[1][np.isin(loose, [i for i, (lo, hi) in box.items() if test(lo, hi)])])


main = shell(lambda lo, hi: lo[2] < 1)
hand = shell(lambda lo, hi: lo[0] > 25 and lo[2] > 49)
gunned = shell(lambda lo, hi: hi[0] < -20)
sensor = shell(lambda lo, hi: hi[0] < -7 and lo[2] > 92)
head = shell(lambda lo, hi: lo[2] > 89 and hi[0] < 6 and lo[0] > -6)


def carved(v, f, cuts, part):
	"""{part: its own closed piece}: cut on each plane where `near` allows, then sorted by each triangle's middle."""
	for point, normal, near in cuts:
		v, f, _ = sliced(v, f, point, normal, lambda m, near=near: near(*m.T))
	names = part(*v[f].mean(1).T)
	out = {}
	for n in np.unique(names):
		if n:
			p, q = tidy(v, f[names == n])
			q = ragged(q)
			out[n] = tidy(p, np.concatenate([q, *(np.array(loop)[lid(p[loop])] for loop in rims(q))]))
	return out


NOSE_LINE = lambda z: np.where(z > 74, -74.7 + (z - 74) * .21, -74.2)
BESIDE = lambda z: np.minimum(3.4, 2.2 + (z - 60) * .3)
KNEE = lambda x: 49.4 + (x - 15) * .2
ELBOW = lambda x: 80.3 + (x - 27) * .38
INSTEP = lambda y: np.maximum(8.7, 8.7 + (-82.5 - y) * .44)
HEEL = lambda z: np.maximum(-77.6, -78.1 + (9.5 - z) * .24)


def battloid_part(x, y, z):
	out = np.full(len(x), 'Body', object)
	out[(x < 6.2) & (z < 68.9)] = 'Waist'
	out[(x < 6.6) & (y > NOSE_LINE(z))] = 'Nose'
	leg = (x > 6.2) & (z < 75)
	wing = (x > 6.4) & (((y > -67) & (z < 87.5) & (z > 49)) | ((x > 16.2) & (z > 64) & (z < 76) & (x < 20.2)) | ((y > -70) & (z > 50) & (z < 76)) | ((x > 17.6) & (x < 20.2) & (z > 55) & (z < 65) & (y > -72)))
	out[leg] = np.where(z[leg] > KNEE(x[leg]), 'Thigh.L', 'Shin.L')
	low = leg & (out == 'Shin.L')
	out[low & (z < INSTEP(y)) & (y < HEEL(z))] = 'Toe.L'
	out[low & (z < 16.4) & (y > HEEL(z))] = 'Heel.L'
	out[wing] = 'Wing.L'
	# The wings run in behind the nose, low down.
	out[(y > -66.7) & (x > BESIDE(z)) & (z < 70.5) & (z > 49)] = 'Wing.L'
	# The shoulder's point leans in over the chest.
	arm = ((x > 20.2) & (z > 50.5)) | ((x > 14) & (z > 92.5))
	out[arm] = np.where(z[arm] > ELBOW(x[arm]), 'Arm.L', 'Fore.L')
	return out


parts = carved(*half(*main), [
	((0, 0, 92.5), (0, 0, 1), lambda x, y, z: x > 14),
	((20.2, 0, 0), (1, 0, 0), lambda x, y, z: (z > 50.5) & (z < 92.5)),
	((27, 0, 80.3), (-.38, 0, 1), lambda x, y, z: x > 20.2),
	((6.2, 0, 0), (1, 0, 0), lambda x, y, z: (z < 75) & (y < -69)),
	((0, 0, 68.9), (0, 0, 1), lambda x, y, z: (x < 6.6) & (y < NOSE_LINE(z))),
	((0, -74.7, 74), (0, 1, -.21), lambda x, y, z: (x < 6.6) & (z > 74)),
	((0, -74.2, 0), (0, 1, 0), lambda x, y, z: (x < 6.6) & (z < 74.5)),
	((6.6, 0, 0), (1, 0, 0), lambda x, y, z: (y > -76) & (z > 66)),
	((0, -67, 0), (0, 1, 0), lambda x, y, z: (x > 6.4) & (z < 88) & (z > 49)),
	((0, -66.7, 0), (0, 1, 0), lambda x, y, z: (x < 6.7) & (z < 72) & (z > 49)),
	((3.4, 0, 0), (1, 0, 0), lambda x, y, z: (y > -66.7) & (z < 72) & (z > 63)),
	((2.2, 0, 60), (1, 0, -.3), lambda x, y, z: (y > -66.7) & (z < 65) & (z > 49)),
	((0, 0, 70.5), (0, 0, 1), lambda x, y, z: (x < 6.7) & (y > -66.7)),
	((0, 0, 87.5), (0, 0, 1), lambda x, y, z: (x > 6.4) & (x < 20.2) & (y > -67.1)),
	((0, 0, 76), (0, 0, 1), lambda x, y, z: (x > 16) & (x < 20.2)),
	((15, 0, 49.4), (-.2, 0, 1), lambda x, y, z: (x > 6.2) & (x < 30) & (y < -69)),
	((0, 0, 8.7), (0, 0, 1), lambda x, y, z: (x > 6.2) & (y > -83.5) & (y < -76)),
	((0, -82.5, 8.7), (0, .44, 1), lambda x, y, z: (x > 6.2) & (y < -81) & (z < 24)),
	((0, -77.6, 0), (0, 1, 0), lambda x, y, z: (x > 6.2) & (z > 7) & (z < 17)),
	((0, -78.1, 9.5), (0, 1, .24), lambda x, y, z: (x > 6.2) & (z < 9.5)),
	((0, 0, 16.4), (0, 0, 1), lambda x, y, z: (x > 6.2) & (y > -79)),
], battloid_part)


def solid(v, f, least=24):
	"""Without the crumbs a cut leaves."""
	of = shells(v, f)
	return tidy(v, f[np.bincount(of)[of] >= least])


parts = {n: solid(*p) for n, p in parts.items()}
parts['Hand.L'] = hand
parts['Head'] = half(*head)
parts['Sensor'] = sensor


def gun_part(x, y, z):
	stock = y < -82.5 - (79 - z) * .276
	return np.where(np.select([z > 62, z > 49.9 + (-87 - y) * -.2], [stock, y < -87.1], True), 'gun', '')


parts['gun'] = solid(*carved(*gunned, [
	((0, -82.5, 79), (0, 1, -.276), lambda x, y, z: z > 61),
	((0, 0, 62), (0, 0, 1), yes),
	((0, -87.1, 0), (0, 1, 0), lambda x, y, z: (z < 62) & (z > 48)),
	((0, -87, 49.9), (0, -.2, 1), yes),
], gun_part)['gun'], 60)
for n, (v, f) in parts.items():
	print('alpha: Battloid %s, %d triangles, %s to %s' % (n, len(f), v.min(0).round(1), v.max(0).round(1)))


def ball(p, size, rings=7, round_=12):
	"""A joint: an egg of these half widths, at a place on the print."""
	v = [np.array([math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)]) for a in np.linspace(0, math.pi, rings + 1) for b in np.arange(round_) * 2 * math.pi / round_]
	f = []
	for i in range(rings):
		for k in range(round_):
			a, b = i * round_ + k, i * round_ + (k + 1) % round_
			f += [(a, a + round_, b), (b, a + round_, b + round_)]
	v, index = np.unique(np.round(v, 6) + 0., axis=0, return_inverse=True)
	return tidy(v * size + p, index.reshape(-1)[np.array(f)])


BALLS = {'Fore.L': ('Fore.L', (2, 2.6, 2.2)), 'Hand.L': ('Hand.L', (1.7, 1.7, 2)), 'Shin.L': ('Shin.L', (2.8, 3.4, 3.2)), 'Toe.L': ('Toe.L', (2.8, 3.4, 2.8)), 'Thigh.L': ('Thigh.L', (2.4, 3, 3))}
slim, fine, where = {}, {}, {}
SIZES = {
	'Body': 2000, 'Waist': 500, 'Nose': 420, 'Wing.L': 420, 'Head': 620, 'Sensor': 420, 'gun': 1000,
	'Arm.L': 900, 'Fore.L': 1250, 'Hand.L': 700, 'Thigh.L': 750, 'Shin.L': 1150, 'Toe.L': 420, 'Heel.L': 260,
}
HALVES = ('Body', 'Waist', 'Nose', 'Head')
for n, (v, f) in parts.items():
	fine[n] = v, f
	s = decimated(v, f, SIZES[n])
	if n in HALVES:
		rim = np.array(sorted({i for loop in rims(s[1]) for i in loop} | set(np.flatnonzero(abs(s[0][:, 0]) < .02).tolist())), int)
		s[0][rim, 0] = np.where(abs(s[0][rim, 0]) < .4, 0, s[0][rim, 0])
		# The lid down its middle, where its other half is.
		middle = abs(s[0][s[1]][..., 0]).max(1) < 1e-3
		s = tidy(s[0], s[1][~middle])
	slim[n] = tidy(*s)
for n, (joint, size) in BALLS.items():
	slim['ball ' + n] = fine['ball ' + n] = ball(JOINTS[joint][1], size)
print('alpha: the Battloid slimmed, %.0f s' % (time.time() - BEGAN))

# ---- paint: sRGB, as alpha_fighter.py has it ----
WHITE, SLATE, DARK, BLACK, GLASS, YELLOW = (226, 228, 226), (104, 118, 134), (58, 64, 76), (26, 28, 34), (34, 48, 70), (240, 186, 44)
MAIN = {'Red': (186, 32, 32), 'Blue': (34, 78, 164), 'Green': (98, 122, 78)}
COLOURED = {
	'Red': {'Head', 'Nose', 'Wing.L', 'Waist', 'Arm.L', 'Fore.L', 'Thigh.L', 'Shin.L', 'Toe.L', 'Heel.L', 'Sensor'},
	'Blue': {'Head', 'Nose', 'Wing.L', 'Waist', 'Fore.L', 'Shin.L', 'Toe.L', 'Heel.L', 'Sensor'},
	'Green': {'Head', 'Nose', 'Wing.L', 'Waist', 'Arm.L', 'Fore.L', 'calf', 'Toe.L', 'Heel.L', 'Sensor'},
}
print_tree = BVHTree.FromPolygons(whole[0].tolist(), whole[1].tolist(), all_triangles=True)


def triangle(a, b, size):
	"""Point down, its middle at 0."""
	return (b < size * .55) & (b > -size) & (abs(a) < (b + size) * .62)


def colours(name):
	v, f = fine[name]
	face = flat(v, f)[0]
	e, _, bend = bends(v, f)
	along = [np.linspace(v[a], v[b], 2 + int(np.linalg.norm(v[a] - v[b]) / .15)) for a, b in e[bend < -32]]
	along = np.concatenate(along) if along else np.array([[1e6, 0, 0]])
	seam = KDTree(len(along))
	for i, p in enumerate(along):
		seam.insert(p, i)
	seam.balance()
	solid_ = BVHTree.FromPolygons(v.tolist(), f.tolist(), all_triangles=True)
	sky = skylight(solid_, v, f, sphere(48), 7, 4)

	def colour(points, who, share):
		n, (x, y, z) = face[who], points.T
		light = (sky[f[who]] * share).sum(1)
		inner = np.array([print_tree.find_nearest(Vector(p))[3] for p in points]) > .12
		line = np.array([seam.find(p)[2] for p in points])
		out = []
		for paint in MAIN:
			own, body = MAIN[paint], COLOURED[paint]
			c = np.repeat(np.array(own if name in body else WHITE, 'd')[None], len(points), 0)
			if name in ('Hand.L', 'gun') or name.startswith('ball'):
				c[:] = SLATE
			if name == 'gun':
				c[z > 61.5] = DARK
				c[(z < 47) & (y > -86)] = DARK
				c[z < 31.5] = BLACK
				c[(y < -90.5) & (z > 50) & (z < 62.5)] = DARK
			if name == 'Body':
				# The two deep intakes on its chest, and the struts under it.
				ring = np.hypot(x - 11.6, z - 82.6)
				c[(ring < 5.1) & (y < -93)] = SLATE
				c[(ring < 3.9) & (y < -90) & (light < .75)] = BLACK
				c[(x < 5.2) & (z < 76.5)] = SLATE
				c[(z > 91) & (x < 3) & (y > -84) & (y < -76)] = SLATE
				# Its deck, as the fighter's.
				c[(z > 87.5) & (x > 5.9) & (y > -91)] = own
				c[triangle(x, z - 82.3, 2.2) & (y < -96) & (n[:, 1] < -.7)] = own
			if name == 'Waist':
				c[(x > 4.9)] = SLATE
				c[(z < 55) & (light < .5) & (y < -92)] = BLACK
			if name == 'Nose':
				# White under, its own colour over, as the fighter's: the line runs down its side.
				c[(n[:, 1] > .12) & (y > -68)] = WHITE
			if name == 'Wing.L':
				c[(n[:, 1] < -.5) & (y > -69)] = WHITE
			if name == 'Arm.L':
				c[(z < 84) & (x < 29) & (light < .55)] = SLATE
				disc = np.hypot(x - 24.7, z - 87.1)
				on_ = (abs(n[:, 1]) > .8) & (disc < 2.75)
				c[on_] = BLACK
				c[on_ & triangle(x - 24.7, z - 87, 2.1)] = WHITE
				c[(n[:, 0] > .7) & (abs(y + 79.6) < 1.9) & (z > 84.5) & (z < 88.5)] = YELLOW
			if name == 'Fore.L':
				c[(z > 73.5 + (x - 27) * .3) & (x < 31)] = SLATE
				# The engine it has there as a fighter.
				c[(x > 36.5) & (n[:, 2] < -.4) & (light < .7)] = BLACK
				c[(x > 33) & (z < 61)] = WHITE
			if name == 'Thigh.L':
				c[z < KNEE(x) + 1.2] = SLATE
				c[(x < 8.2)] = SLATE
				disc = np.hypot(y + 80.1, z - 53.1)
				on_ = (n[:, 0] > .75) & (disc < 2.55)
				c[on_] = BLACK
				c[on_ & triangle(y + 80.1, z - 53, 2)] = WHITE
			if name == 'Shin.L':
				calf = (y > -84 + (z - 30) * -.1) & (z > 17)
				if paint == 'Green':
					c[calf] = own
				elif paint == 'Red':
					c[calf & (y > -79)] = WHITE
				knee = (y < -84) & (z > 31) & (z < 38.5) & (n[:, 1] < -.5)
				c[knee & (abs(x - 15.2 - (38 - z) * .16) < 1.9) & (light > .35)] = YELLOW
				c[(z > 42) & (y > -86)] = SLATE
				c[(z < 13.5) & (y < -84)] = SLATE
			if name == 'Toe.L':
				c[y < -97] = WHITE
				c[(y > -88)] = SLATE
				c[z < .6] = DARK
			if name == 'Heel.L':
				c[z < .6] = DARK
			if name == 'Head':
				c[(z < 92.4)] = SLATE
				# Its face: the plate over its mouth, the lens in its brow and the lamps in its cheeks.
				face_ = (y < -84.5) & (z < 99.9)
				c[face_ & (x < 2.1)] = WHITE
				c[face_ & (light < .45)] = BLACK
				c[face_ & (x < 1.05) & (z > 96.2) & (z < 99.9)] = GLASS
				c[(y > -69.5) & (z < 102) & (np.hypot(x, z - 97.6) < 2.1)] = SLATE
			if name == 'Sensor':
				c[(y < -85.5) & (z < 98.5)] = GLASS
				c[(y > -69) & (z < 98.5)] = SLATE
				c[z < 93.6] = SLATE
			if name in ('Arm.L', 'Fore.L', 'Thigh.L', 'Shin.L', 'Toe.L', 'Heel.L', 'Body', 'Waist', 'Wing.L', 'Nose', 'gun'):
				c[inner] = DARK
			drawn = np.clip(1.3 - line / .2, 0, 1)[:, None] * .55
			c = c + (np.array(BLACK) - c) * drawn
			out.append(c / 255 * (.66 + .34 * np.clip(light / .6, 0, 1))[:, None])
		return np.concatenate(out, 1)
	return colour


uvs = unwrapped(slim, SHEET)
sheet, done = np.zeros((SHEET, SHEET, 9)), np.zeros((SHEET, SHEET), int)
for n in slim:
	painted(sheet, done, uvs[n], *slim[n], *fine[n], colours(n))
print('alpha: painted, %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = bled(sheet, done)

frame = np.array([[SCALE, 0, 0, 0], [0, 0, SCALE, 0], [0, -SCALE, 0, MIDDLE * SCALE], [0, 0, 0, 1]], 'd')
turned = frame[:3, :3] / SCALE


def dressed(n):
	v, f = slim[n]
	normals = (corner_normals(v, f) if n.startswith('ball') else smooth_from(v, f, *fine[n])) @ turned.T
	return np.concatenate([at(v[f].reshape(-1, 3), frame).reshape(-1, 3, 3), normals, uvs[n] * [1, -1] + [0, 1]], 2)


looks = {n: dressed(n) for n in slim}
for n in order:
	own = n[:-1] + 'L' if n.endswith('.R') else n
	bone('B.' + n, n, rest[n])
	pieces = [looks[k] for k in (own, 'ball ' + own) if k in looks]
	t = np.concatenate(pieces)
	if n.endswith('.R'):
		t = mirror_of(t)
	elif n in HALVES:
		t = np.concatenate([t, mirror_of(t)])
	holds('visor' if n == 'Head' else 'battloid', 'B.' + n, t)
bone('Gun', 'Hand.R', move(spot(-28.5, -87.5, 54.5)) @ turn('Z', -ARM))
holds('gun', 'Gun', looks['gun'])

skins = {
	'fighter': 'AlphaFighterRed', 'engines': 'AlphaFighterEngines',
	'battloid': 'AlphaBattloidRed', 'gun': 'AlphaBattloidBlue', 'visor': 'AlphaBattloidGreen',
	**{'head' + p: 'AlphaFighter' + p for p in MAIN},
}
out = []
for label in ('fighter', 'headRed', 'headBlue', 'headGreen', 'engines', 'battloid', 'gun', 'visor'):
	t = np.concatenate([a for a, _ in made[label]]).reshape(-1, 8)
	out.append((NAME + ' ' + label, skins[label], t[:, :3], t[:, 3:6], t[:, 6:], np.concatenate([b for _, b in made[label]])))
pngs = {**fighter_sheets, **{'AlphaBattloid' + p: png(sheet[..., i * 3:i * 3 + 3], OUT) for i, p in enumerate(MAIN)}}
pngs.pop('AlphaFighterEngines', None)
write_glb(os.path.join(OUT, 'alpha.glb'), NAME, 'tools/assets/blender/alpha_veritech.py', bones, out, pngs)
print('alpha: %.0f s' % (time.time() - BEGAN))
