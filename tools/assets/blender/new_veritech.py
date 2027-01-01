# The New Veritech's parts (#4282): Crusty Bread's fighter and CANDYBARS' battloid, both as
# vf1j.py painted them (#4281), cut into the pieces today's Veritech moves in, each fitted to
# the pivot that carries today's version of it. tools/assets/graft.ts hangs them there.
#
# Only numpy is used, so Blender 5.3's Python or any other runs it, in seconds:
#   python tools/assets/blender/new_veritech.py assets/source/vf1j-veritech
#
# What it does:
#  - **The fighter** is 741 loose shells: each goes whole to a pivot, by the box it is in.
#    It lies where today's Fighter does, so nothing is moved. Its solid canopy is left out:
#    today's cockpit, pilot and opening glass go there.
#  - **The battloid** is one fused shell: it is cut at the neck, shoulders, elbow, wrist, hips,
#    knee and ankle, every cut closed, with a ball in each joint so no gap shows as it bends.
#    The left arm and leg are used on both sides, turned over for the right: the right hand
#    was fused to a gun, and today's gun pod stays. Each piece is put where today's Battloid
#    has it, from joint to joint, then carried back to the pivot's rest.
#
# The parts' frame: today's as baked (public/assets/vermillion), metres, nose -z, its right +x, up +y.
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '../../..')
OUT = sys.argv[-1]
FLIP = np.array([-1.0, 1, -1])


# ---- today's rig ----
class Rig:
	def __init__(self, folder):
		doc = json.load(open(os.path.join(folder, 'scene.gltf'), encoding='utf8'))
		blob = open(os.path.join(folder, doc['buffers'][0]['uri']), 'rb').read()

		def read(i):
			a = doc['accessors'][i]
			v = doc['bufferViews'][a['bufferView']]
			wide = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
			return np.frombuffer(blob, '<f4', a['count'] * wide, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide).astype('d')
		root = next(n for n in doc['nodes'] if n['name'] == 'AssetRoot')
		self.scale, self.shift = root['scale'][0], np.array(root['translation'])
		self.rest = {n['name']: np.array(n.get('translation', (0, 0, 0))) * self.scale + self.shift for n in doc['nodes']}
		self.keys = {}
		clip = doc['animations'][0]
		for c in clip['channels']:
			s = clip['samplers'][c['sampler']]
			self.keys.setdefault(doc['nodes'][c['target']['node']]['name'], {})[c['target']['path']] = read(s['output'])
			self.times = read(s['input'])[:, 0]

	def name(self, start):
		return next(n for n in self.rest if n.startswith('Transform:' + start))

	def stood(self, pivot, time=None):
		"""The pivot's turn and place at the key nearest `time`; with none, in the Battloid pose, the clip's end."""
		k = self.keys[pivot]
		at = -1 if time is None else int(np.argmin(abs(self.times - time)))
		x, y, z, w = k['rotation'][at]
		return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]), k['translation'][at] * self.scale + self.shift

	def home(self, pivot, p, time=None):
		"""Points in that pose, carried back to where the pivot rests."""
		turn, at = self.stood(pivot, time)
		return (p - at) @ turn + self.rest[pivot]


# ---- a mesh: corners (n, 3, 8): place, normal, u, v ----
def read_glb(path):
	data = open(path, 'rb').read()
	n = struct.unpack('<I', data[12:16])[0]
	doc, blob = json.loads(data[20:20 + n]), data[28 + n:]

	def read(i):
		a = doc['accessors'][i]
		v = doc['bufferViews'][a['bufferView']]
		wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
		return np.frombuffer(blob, {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']], a['count'] * wide, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)
	out = {}
	for mesh in doc['meshes']:
		for p in mesh['primitives']:
			at = p['attributes']
			out[doc['materials'][p['material']]['name']] = np.concatenate([read(at[k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')], 1)[read(p['indices']).ravel().astype(int)].reshape(-1, 3, 8).astype('d')
	v = doc['bufferViews'][doc['images'][0]['bufferView']]
	return out, blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]


def whole(parts):
	"""One mesh and each triangle's material's number."""
	return np.concatenate(list(parts.values())), np.repeat(np.arange(len(parts)), [len(t) for t in parts.values()])


def welded(t):
	_, index = np.unique(t[..., :3].reshape(-1, 3).round(4), axis=0, return_inverse=True)
	return index.reshape(-1, 3)


def shells(t):
	"""Which loose shell each triangle is of."""
	f = welded(t)
	name = np.arange(f.max() + 1)
	while True:
		low = name[f].min(1)
		fresh = name.copy()
		np.minimum.at(fresh, f.ravel(), np.repeat(low, 3))
		fresh = fresh[fresh]
		if (fresh == name).all():
			return np.unique(name[f[:, 0]], return_inverse=True)[1]
		name = fresh


def split(t, m, point, normal):
	"""Cut on a plane: (beyond it, the way `normal` points), (the rest), each with its materials."""
	d = (t[..., :3] - np.array(point, 'd')) @ (np.array(normal, 'd') / np.linalg.norm(normal))
	d = np.where(abs(d) < 1e-6, 1e-6, d)
	over = (d > 0).sum(1)
	sides = {True: [(t[over == 3], m[over == 3])], False: [(t[over == 0], m[over == 0])]}
	for lone in (True, False):
		those = np.flatnonzero(over == (1 if lone else 2))
		if not len(those):
			continue
		k = np.argmax((d[those] > 0) == lone, 1)
		pick = lambda a, s: a[those, (k + s) % 3]
		a, b, c = (pick(t, s) for s in range(3))
		da, db, dc = (pick(d, s)[:, None] for s in range(3))
		ab, ac = a + (b - a) * da / (da - db), a + (c - a) * da / (da - dc)
		sides[lone].append((np.stack([a, ab, ac], 1), m[those]))
		sides[not lone] += [(np.stack([ab, b, c], 1), m[those]), (np.stack([ab, c, ac], 1), m[those])]
	return tuple(tuple(np.concatenate([s[i] for s in sides[k]]) for i in (0, 1)) for k in (True, False))


def take(t, m, *planes):
	"""What is beyond every one of these planes, and what is left."""
	left = []
	for point, normal in planes:
		(t, m), out = split(t, m, point, normal)
		left.append(out)
	return (t, m), tuple(np.concatenate([x[i] for x in left]) for i in (0, 1))


def rims(t):
	"""The loops of open edges, as corners' places, the way round the triangles beside them have it."""
	f = welded(t)
	at = np.zeros((f.max() + 1, 3))
	at[f.ravel()] = t[..., :3].reshape(-1, 3)
	f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
	count = {}
	for a, b in np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]).tolist():
		count[a, b] = count.get((a, b), 0) + 1
	following = {}
	for (a, b), n in count.items():
		for _ in range(n - count.get((b, a), 0)):
			following.setdefault(a, []).append(b)
	loops = []
	while following:
		first = next(iter(following))
		loop, here = [first], first
		while here in following:
			after = following[here].pop()
			if not following[here]:
				del following[here]
			if after == first:
				break
			loop.append(after)
			here = after
		if len(loop) > 2:
			loops.append(at[loop])
	return loops


def corners(p, uv):
	"""Flat triangles (n, 3, 3) in one spot of the sheet."""
	n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
	n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
	return np.concatenate([p, np.repeat(n[:, None], 3, 1), np.broadcast_to(uv, (len(p), 3, 2))], 2)


def closed(t, m, uv, before=()):
	"""Every rim made by a cut closed with a fan from its middle. `before`: middles of rims it always had."""
	fans = []
	for loop in rims(t):
		if any(np.linalg.norm(loop.mean(0) - b) < 1e-3 for b in before):
			continue
		after = np.roll(loop, -1, 0)
		fans.append(np.stack([after, loop, np.broadcast_to(loop.mean(0), loop.shape)], 1))
	if not fans:
		return t, m
	fan = corners(np.concatenate(fans), uv)
	return np.concatenate([t, fan]), np.concatenate([m, np.zeros(len(fan), int)])


def ball(middle, size, uv, rings=6, round_=10):
	"""A joint: an egg of these three half widths."""
	a, b = np.linspace(0, np.pi, rings + 1), np.linspace(0, 2 * np.pi, round_ + 1)
	p = np.stack([np.outer(np.sin(a), np.cos(b)), np.outer(np.cos(a), np.ones_like(b)), np.outer(np.sin(a), np.sin(b))], 2)
	q = [np.stack(x, 2).reshape(-1, 3, 3) for x in ((p[:-1, :-1], p[:-1, 1:], p[1:, 1:]), (p[:-1, :-1], p[1:, 1:], p[1:, :-1]))]
	n = np.concatenate(q)
	n = n[np.linalg.norm(np.cross(n[:, 1] - n[:, 0], n[:, 2] - n[:, 0]), axis=1) > 1e-6]
	t = np.concatenate([n * size + middle, n, np.broadcast_to(uv, (len(n), 3, 2))], 2)
	return t, np.zeros(len(t), int)


def joined(*pieces):
	return tuple(np.concatenate([p[i] for p in pieces]) for i in (0, 1))


def turned(t, linear, shift):
	"""Moved by a matrix (columns are where x, y and z go) and a shift, its faces still outwards."""
	out = t.copy()
	out[..., :3] = t[..., :3] @ linear.T + shift
	n = t[..., 3:6] @ np.linalg.inv(linear)
	out[..., 3:6] = n / np.maximum(np.linalg.norm(n, axis=2), 1e-12)[..., None]
	return out[:, ::-1] if np.linalg.det(linear) < 0 else out


def unit(v):
	return np.asarray(v, 'd') / np.linalg.norm(v)


def basis(y, x):
	y = unit(y)
	x = unit(np.asarray(x) - np.dot(x, y) * y)
	return np.stack([x, y, np.cross(x, y)], 1)


def bone(a, b, to_a, to_b, side, to_side, wide=1.0):
	"""What carries the bone from `a` to `b` onto `to_a`, `to_b`, drawn out along itself alone; `side` goes to `to_side`."""
	a, b, to_a, to_b = (np.array(p, 'd') for p in (a, b, to_a, to_b))
	long = np.linalg.norm(to_b - to_a) / np.linalg.norm(b - a)
	linear = basis(to_b - to_a, to_side) @ np.diag([wide, long, wide]) @ basis(b - a, side).T
	return linear, to_a - linear @ a


def under_glass(t, glass):
	"""The triangles that look up from under the canopy."""
	p = t[..., :3]
	n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
	n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
	lo, hi = glass.reshape(-1, 3).min(0), glass.reshape(-1, 3).max(0)
	mid = p.mean(1)
	return (n[:, 1] > .25) & (mid[:, 2] > lo[2]) & (mid[:, 2] < hi[2]) & (abs(p[..., 0]).max(1) < hi[0] + .02) & (mid[:, 1] < COCKPIT_RIM(mid[:, 2]))


# How high the canopy's own lower edge is along the nose: what is under it is the floor.
def COCKPIT_RIM(z):
	return np.interp(z, (2.15, 2.7, 3.95, 4.13), (.8, .3, .2, .3))


# ---- the fighter, by the boxes its shells are in (vf1j.py's frame: nose +z, either side) ----
def fighter_parts(parts):
	t, m = whole(parts)
	of = shells(t)
	p = t[..., :3]
	n = of.max() + 1
	lo, hi = np.full((n, 3), np.inf), np.full((n, 3), -np.inf)
	np.minimum.at(lo, np.repeat(of, 3), p.reshape(-1, 3))
	np.maximum.at(hi, np.repeat(of, 3), p.reshape(-1, 3))
	side = np.where((lo + hi)[:, 0] > 0, 'L', 'R')
	near = np.where((lo[:, 0] < 0) & (hi[:, 0] > 0), 0, np.minimum(abs(lo[:, 0]), abs(hi[:, 0])))
	far = np.maximum(abs(lo[:, 0]), abs(hi[:, 0]))
	name = np.full(n, '', object)

	def say(part, box, both=False, slack=.03):
		(x0, y0, z0), (x1, y1, z1) = box
		those = (name == '') & (near >= x0 - slack) & (far <= x1 + slack) & (lo[:, 1] >= y0 - slack) & (hi[:, 1] <= y1 + slack) & (lo[:, 2] >= z0 - slack) & (hi[:, 2] <= z1 + slack)
		for i in np.flatnonzero(those):
			name[i] = part + (side[i] if both else '')
	say('glass', ((0, .19, 2.15), (.44, .94, 4.13)))
	say('head', ((0, -1.19, .0), (.73, .19, 2.3)))
	# The intake's vanes and two lamps behind the cockpit ride with the body, not with the nose.
	say('hump', ((0, .63, -1.3), (.51, .99, -.7)))
	say('back', ((.27, .73, .09), (.38, .86, .48)))
	say('nose', ((0, -.72, -1.27), (.61, .92, 7.12)))
	say('footUp', ((.8, -1.23, -6.93), (1.6, -.5, -4.69)), True)
	say('footLow', ((.8, -1.95, -7.13), (1.6, -1.15, -4.69)), True)
	say('fore', ((0, -1.77, -4.83), (.51, -.48, .13)), True)
	say('hip', ((.77, -1.42, .0), (1.6, -.41, 2.57)), True)
	say('thigh', ((.77, -1.78, -2.2), (1.61, -.42, .4)), True)
	say('shin', ((.55, -2.71, -6.23), (2.51, -.2, -.94)), True)
	say('shoulder', ((1.35, -.9, -.65), (1.65, -.44, 1.02)), True)
	say('wing', ((.9, -.22, -5.29), (6.0, .0, -.47)), True)
	say('booster', ((.83, .3, -4.6), (2.05, 2.72, 3.85)))
	say('hump', ((0, .15, -3.95), (1.13, 1.1, .3)))
	say('fins', ((0, .06, -2.8), (1.1, .84, .75)))
	say('back', ((0, -.7, -3.5), (2.45, 1.1, 4.1)))
	for i in np.flatnonzero(name == ''):
		print('new_veritech: no part for a shell at', lo[i].round(2), hi[i].round(2), (of == i).sum())
	# The canopy was solid, over a flat floor: that goes too, for today's cockpit to show in the hole.
	floor = np.isin(of, np.flatnonzero(name == 'nose')) & under_glass(t, p[np.isin(of, np.flatnonzero(name == 'glass'))])
	# The fin under each leg reached 10 cm below the tyres of today's gear: half as long, it clears the street by 0.4 m.
	tip = np.isin(of, np.flatnonzero(np.char.startswith(name.astype(str), 'shin')))[:, None] & (abs(p[..., 0]) > 2.1) & (p[..., 1] < -2)
	foot = np.stack([np.sign(p[..., 0]) * 1.95, np.full(tip.shape, -1.7)], -1)
	p[..., :2] = np.where(tip[..., None], (p[..., :2] + foot) / 2, p[..., :2])
	out = {}
	for part in sorted(set(name) - {'glass', ''}):
		those = np.isin(of, np.flatnonzero(name == part)) & ~floor
		# Today's missile racks came up through these thinner wings: they go where today's wings are.
		out[part] = (turned(t[those], np.diag(FLIP), np.array((0, .13 * part.startswith('wing'), 0))), m[those])
	return out


# ---- the battloid, cut (vf1j.py's frame: front +z, its left +x, the ground at 0) ----
GREY, DARK = (132, 139, 148), (54, 58, 66)
KNEE, ANKLE, HIP = (1.3, 5.3, -.12), (1.62, .85, -.3), (1.2, 7.37, .45)
# Where the legs come off the body.
TOP = 7.6
ELBOW, WRIST = (3.28, 9.3, -.36), (3.25, 6.95, -.36)
ARM_TOP = (2.75, 11.2, -.3)


def solid(t, m, least=40):
	"""Without the crumbs a cut leaves: loose bits of fewer triangles than `least`."""
	of = shells(t)
	keep = np.bincount(of)[of] >= least
	return t[keep], m[keep]


def battloid_parts(parts, joint_uv):
	t, m = whole(parts)
	old = [r.mean(0) for r in rims(t)]
	print('new_veritech: the battloid had %d rims of its own' % len(old))
	of = shells(t)
	low = [t[of == i][..., 0].min() for i in range(of.max() + 1)]
	count = np.bincount(of)
	arm = [i for i in range(len(count)) if count[i] > 500 and low[i] > 2]
	fore = np.isin(of, arm)
	body, limb = (t[~fore], m[~fore]), (t[fore], m[fore])
	close = lambda piece: closed(*piece, joint_uv, old)
	out = {}
	hand, limb = take(*limb, ((0, WRIST[1], 0), (0, -1, 0)))
	out['hand'], out['fore'] = close(hand), joined(close(limb), ball(ELBOW, (.42, .42, .42), joint_uv))
	# The legs: outside the nose's tip, which hangs between them.
	leg, body = take(*body, ((0, TOP, 0), (0, -1, 0)), ((.66, TOP, 0), (1, -.46, 0)), ((.02, 0, 0), (1, 0, 0)), ((0, TOP, -.1), (0, -1.2, 1)))
	_, body = take(*body, ((0, TOP, 0), (0, -1, 0)), ((-.66, TOP, 0), (-1, -.46, 0)), ((-.02, 0, 0), (-1, 0, 0)), ((0, TOP, -.1), (0, -1.2, 1)))
	# Everything outside the chest, but the boosters' own nozzles.
	outer, body = take(*body, ((2.66, 0, 0), (1, 0, 0)))
	inner, body = take(*body, ((2.1, 0, 0), (1, 0, 0)), ((0, 0, -1.2), (0, 0, 1)))
	arm = joined(outer, inner)
	upper, cap = take(*arm, ((2.6, 10.62, 0), (.42, -1, 0)))
	out['upper'], out['cap'] = close(upper), close(cap)
	_, body = take(*body, ((-2.66, 0, 0), (-1, 0, 0)))
	_, body = take(*body, ((-2.1, 0, 0), (-1, 0, 0)), ((0, 0, -1.2), (0, 0, 1)))
	thigh, shin = take(*leg, ((0, KNEE[1] + .05, KNEE[2]), (0, 1, .55)))
	foot, shin = take(*shin, ((0, .84, 0), (0, -1, 0)))
	out['thigh'] = joined(close(thigh), ball(HIP, (.42, .42, .42), joint_uv))
	out['shin'] = joined(close(shin), ball(KNEE, (.42, .5, .5), joint_uv))
	out['foot'] = joined(close(foot), ball(ANKLE, (.5, .45, .55), joint_uv))
	head, body = take(*body, ((0, 11.86, 0), (0, 1, 0)), ((0, 0, -.3), (0, 0, 1)), ((1.03, 0, 0), (-1, 0, 0)), ((-1.03, 0, 0), (1, 0, 0)))
	out['head'], out['torso'] = close(solid(*head)), close(solid(*body))
	return out


# ---- the change from one to the other ----
# When each part changes over, in the clip's seconds (src/render/partSwap.ts reads the same
# times off the file): each as it swings fastest. Up to it, or from it, the part is drawn out or in
# so that both are one size there.
CHANGE = {'leg': 1.9, 'arm': 3.8, 'body': 8.1}
GROUP = {
	**dict.fromkeys(('thigh', 'shin', 'foot', 'footUp', 'footLow'), 'leg'), **dict.fromkeys(('upper', 'fore', 'hand', 'cap', 'shoulder'), 'arm'),
	**dict.fromkeys(('nose', 'head', 'back', 'hump', 'booster', 'fins', 'hip', 'torso'), 'body'),
}


def box_of(p):
	p = p.reshape(-1, 3)
	return p.min(0), p.max(0)


def to_box(a, b):
	"""The stretch and the shift (no turn) that take box `a` to box `b`."""
	stretch = (b[1] - b[0]) / (a[1] - a[0])
	return stretch, b[0] - a[0] * stretch


# ---- which pivot carries what ----
def main():
	rig = Rig(os.path.join(ROOT, 'public/assets/vermillion/battloid'))
	fighter, fighter_sheet = read_glb(os.path.join(ROOT, 'assets/source/vf1j-fighter/fighter.glb'))
	battloid, battloid_sheet = read_glb(os.path.join(ROOT, 'assets/source/vf1j-battloid/battloid.glb'))
	made = []

	def put(pivot, which, part, piece, names):
		t, m = piece
		for i, material in enumerate(names):
			if (m == i).any():
				made.append((pivot, which, part, material, t[m == i]))
	names = list(fighter)
	pivots = {
		'nose': 'Bone.CockPit-Nose', 'head': 'Bone.Head_1', 'back': 'Bone.Chest_', 'hump': 'Bone.JetPack', 'booster': 'Bone.Torsel_',
		'fins': 'Bone.JetPack',
		'footUpR': 'Exhaust.UPPER.R', 'footUpL': 'Exhaust.UPPERx.L', 'footLowR': 'Exhaust.LOWER.R', 'footLowL': 'Exhaust.LOWERx.L',
		'foreR': 'Right Shoulder.001', 'foreL': 'Left Shoulder.001', 'shoulderR': 'Shoulder_Joint_003_R', 'shoulderL': 'Shoulder_Joint_003_L',
		'hipR': 'Bone.Pelvis_R', 'hipL': 'Bone.Pelvis_L', 'thighR': 'Bone.LEG.UPPER.R', 'thighL': 'Bone.LEG.UPPER.L',
		'shinR': 'Bone.LEG.LOWER.R', 'shinL': 'Bone.LEG.LOWERx.L', 'wingR': 'Bone.Wing.R', 'wingL': 'Bone.Wing.L',
	}
	for part, piece in fighter_parts(fighter).items():
		put(rig.name(pivots[part]), 'F', part, piece, names)

	# The spot on the sheet the joints and the closed cuts are painted from: the hip's grey.
	names = ['Vf1jPaint', *[n for n in battloid if n != 'Vf1jPaint']]
	t = battloid['Vf1jPaint']
	mid = t[..., :3].mean(1)
	grey = (mid[:, 1] > 5.6) & (mid[:, 1] < 6.1) & (mid[:, 2] < -.6) & (mid[:, 0] > .9) & (mid[:, 0] < 1.6)
	joint_uv = t[grey][..., 6:].mean(1)[np.argmax(np.linalg.norm(np.cross(t[grey][:, 1, :3] - t[grey][:, 0, :3], t[grey][:, 2, :3] - t[grey][:, 0, :3]), axis=1))]
	cut = battloid_parts({n: battloid[n] for n in names}, joint_uv)
	where = lambda start: rig.stood(rig.name(start))[1]
	sole = -11.37
	stand = lambda p: np.array(p, 'd') * FLIP + (0, sole, 0)
	put_body = np.array((0, sole, -.7))
	wrists = {'R': (5.05, -1.35, -5.95), 'L': (-4.24, -1.5, -5.95)}

	def stood(part, pivot, linear, shift, piece=None):
		t, m = cut[piece or part.rstrip('RL')]
		t = turned(t, linear, shift)
		q = rig.name(pivot)
		turn, _ = rig.stood(q)
		at = rig.home(q, t[..., :3])
		put(q, 'B', part, (np.concatenate([at, t[..., 3:6] @ turn, t[..., 6:]], 2), m), names)
	stood('torso', 'Bone.Chest_', np.diag(FLIP), put_body)
	stood('head', 'Bone.Head_1', np.diag(FLIP), put_body)
	for side, over in (('R', 1), ('L', -1)):
		x = side == 'L' and 'x' or ''
		# From the print's left to this side, in the parts' frame.
		flip = np.diag([over, 1, -1.0])
		mine = lambda p: flip @ np.array(p, 'd')
		out = np.array((over, 0, 0.0))
		hip, knee, ankle = where('Bone.LEG.UPPER.' + side), where('Bone.LEG.LOWER%s.%s' % (x, side)), where('Exhaust.LOWER%s.%s' % (x, side))
		shoulder, elbow = where('%s Shoulder_' % {'R': 'Right', 'L': 'Left'}[side]), where('%s Shoulder.001' % {'R': 'Right', 'L': 'Left'}[side])
		wrist = np.array(wrists[side]) * rig.scale + rig.shift

		def limb(part, pivot, a, b, to_a, to_b, way=out):
			linear, shift = bone(mine(a), mine(b), to_a, to_b, out, way)
			stood(part + side, pivot, linear @ flip, shift)
		# The sole on the ground, under the ankle's own place.
		ankle = np.array((ankle[0], sole + ANKLE[1], -.55 - ANKLE[2]))
		limb('thigh', 'Bone.LEG.UPPER.' + side, HIP, KNEE, hip, knee)
		limb('shin', 'Bone.LEG.LOWER%s.%s' % (x, side), KNEE, ANKLE, knee, ankle)
		stood('foot' + side, 'Exhaust.LOWER%s.%s' % (x, side), flip, ankle - mine(ANKLE))
		arm = np.array(ELBOW) + unit(np.array(ARM_TOP) - ELBOW) * np.linalg.norm(shoulder - elbow)
		word = {'R': 'Right', 'L': 'Left'}[side]
		limb('upper', word + ' Shoulder_', arm, ELBOW, shoulder, elbow)
		limb('fore', word + ' Shoulder.001', ELBOW, WRIST, elbow, wrist)
		inward = np.array((-over * .24, 0, 0))
		limb('hand', 'Wrist_STATIC.' + side, ELBOW, WRIST, elbow + inward, wrist + inward)
		stood('cap' + side, 'Shoulder_Joint_003_' + side, flip, put_body + (over * .1, 0, 0))
	write(os.path.join(OUT, 'parts.glb'), made, fitted(rig, made), {'F': fighter_sheet, 'B': battloid_sheet})


def fitted(rig, made):
	"""Each part's own stretch and shift, in its pivot's rest, as it changes over; none for one that keeps its size."""
	pick = lambda which, part, those=None: [(pivot, t[..., :3] if those is None else t[those(t[..., :3].mean(1))][..., :3]) for pivot, w, p, _, t in made if (w, p) == (which, part)]
	out = {}

	def seen(pieces, pivot, time):
		"""Those pieces as they are at `time`, in the frame `pivot` has then."""
		there = []
		for q, p in pieces:
			turn, at = rig.stood(q, time)
			there.append(rig.home(pivot, ((p - rig.rest[q]) @ turn.T + at).reshape(-1, 3), time))
		return box_of(np.concatenate(there))

	def fit(which, part, pieces):
		mine = pick(which, part)
		pivot = mine[0][0]
		time = CHANGE[GROUP[part.rstrip('RL')]]
		out[pivot, which, part] = to_box(box_of(np.concatenate([p.reshape(-1, 3) for _, p in mine])), seen(pieces, pivot, time))

	def small(which, part, size):
		mine = pick(which, part)
		lo, hi = box_of(np.concatenate([p.reshape(-1, 3) for _, p in mine]))
		out[mine[0][0], which, part] = (np.full(3, size), (lo + hi) / 2 * (1 - size))
	chest = rig.name('Bone.Chest_')
	turn, at = rig.stood(chest)
	# The torso's middles as vf1j.py has them, to tell its nose and its boosters.
	print_of = lambda p: (((p - rig.rest[chest]) @ turn.T + at) - np.array((0, -11.37, -.7))) * FLIP

	def nose(p):
		x, y, z = print_of(p).T
		return (abs(x) < .72) & (y < 11.8) & (z > .55)

	def booster(p):
		x, y, z = print_of(p).T
		return (abs(x) > .75) & (z < -1.0)
	fit('F', 'nose', pick('B', 'torso', nose))
	fit('F', 'booster', pick('B', 'torso', booster))
	fit('F', 'back', pick('B', 'torso', lambda p: ~nose(p) & ~booster(p) & (print_of(p)[:, 1] > 8.6)))
	small('F', 'fins', .5)
	for side in 'RL':
		fit('F', 'thigh' + side, pick('B', 'thigh' + side))
		fit('F', 'shin' + side, pick('B', 'shin' + side))
		fit('B', 'foot' + side, pick('F', 'footUp' + side) + pick('F', 'footLow' + side))
		fit('B', 'fore' + side, pick('F', 'fore' + side))
		for part, size in (('upper', .4), ('hand', .4), ('cap', .4)):
			small('B', part + side, size)
	for (pivot, which, part), (stretch, shift) in out.items():
		print('new_veritech: %s %s changes over at %s of its size' % (which, part, stretch.round(2)))
	return out


def write(path, made, fits, sheets):
	"""One node for each piece, named `<today's pivot>|<F or B>|<part>|<material>`, in the parts' frame."""
	blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

	def add(data, kind=None, comp=None, bounds=False):
		blob.extend(b'\0' * (-len(blob) % 4))
		views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data) if isinstance(data, bytes) else data.nbytes})
		blob.extend(data if isinstance(data, bytes) else data.tobytes())
		if kind:
			accessors.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(data), 'type': kind, **({'min': data.min(0).tolist(), 'max': data.max(0).tolist()} if bounds else {})})
		return len(accessors if kind else views) - 1
	materials = list(dict.fromkeys((m[1], m[3]) for m in made))
	total = 0
	for pivot, which, part, material, t in made:
		rows = t.reshape(-1, 8)
		_, first, index = np.unique(np.concatenate([rows[:, :3].round(4), rows[:, 3:6].round(2), rows[:, 6:].round(5)], 1), axis=0, return_index=True, return_inverse=True)
		f = index.reshape(-1, 3)
		f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
		total += len(f)
		v = rows[first].astype('<f4')
		label = '|'.join((pivot, which, part, material))
		meshes.append({'name': label, 'primitives': [{'material': materials.index((which, material)), 'indices': add(f.ravel().astype('<u4'), 'SCALAR', 5125), 'attributes': {'POSITION': add(v[:, :3], 'VEC3', 5126, True), 'NORMAL': add(v[:, 3:6], 'VEC3', 5126), 'TEXCOORD_0': add(v[:, 6:], 'VEC2', 5126)}}]})
		nodes.append({'name': label, 'mesh': len(meshes) - 1})
	# An empty node for each part, `<pivot>|<F or B>|<part>|at`: its stretch and shift as it changes over, and when.
	for pivot, which, part in dict.fromkeys(m[:3] for m in made):
		group = GROUP.get(part.rstrip('RL'))
		if group:
			stretch, shift = fits.get((pivot, which, part), (np.ones(3), np.zeros(3)))
			nodes.append({'name': '|'.join((pivot, which, part, 'at')), 'scale': stretch.tolist(), 'translation': shift.tolist(), 'extras': {'at': CHANGE[group]}})
	images = [{'bufferView': add(data), 'mimeType': 'image/png', 'name': 'NewVeritech' + which} for which, data in sheets.items()]
	doc = {
		'asset': {'version': '2.0', 'generator': 'tools/assets/blender/new_veritech.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
		'nodes': nodes, 'meshes': meshes, 'images': images, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
		'textures': [{'source': i, 'sampler': 0} for i in range(len(images))],
		'materials': [{'name': m, 'doubleSided': w == 'F', 'pbrMetallicRoughness': {'baseColorTexture': {'index': list(sheets).index(w)}, 'metallicFactor': 0, 'roughnessFactor': .55}} for w, m in materials],
		'accessors': accessors, 'bufferViews': views,
	}
	blob.extend(b'\0' * (-len(blob) % 4))
	doc['buffers'] = [{'byteLength': len(blob)}]
	head = json.dumps(doc, separators=(',', ':')).encode()
	head += b' ' * (-len(head) % 4)
	os.makedirs(os.path.dirname(path), exist_ok=True)
	with open(path, 'wb') as file:
		file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
	print('new_veritech: %d pieces, %d triangles, %d bytes' % (len(made), total, os.path.getsize(path)))


if __name__ == '__main__':
	main()
