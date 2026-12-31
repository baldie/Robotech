# Vermilion Squadron's Veritech (#4281): Crusty Bread's fighter (CC BY 4.0) and CANDYBARS'
# battloid (after Southern Mountain, CC BY-NC-SA 4.0; CREDITS.md) in one paint, white with
# red trim, so the two read as one machine. Neither shape is changed: only paint, size and
# which way it faces.
#
# Run with Blender 5.3 (assets/private.md), about two minutes each:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/vf1j.py -- fighter assets/source/veritech/scene.gltf <out dir> [draft]
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/vf1j.py -- battloid assets/source/vf1j-battloid/print.stl <out dir> [draft]
#
# What it does:
#  - **One paint box and one set of marks** (`PAINT`, `bar`, `kite`) for both, each put where
#    the same part is: the chest's chevrons are the fighter's shoulders seen from above, the
#    band under the knee is round the same leg, and so on. From toys and the official picture
#    of Rick Hunter's VF-1J (Canon.md).
#  - **Three materials on one sheet.** `Vf1jPaint` is all the hull: its red, and nothing else
#    on it, is what turns into a player's colour (src/render/craftAccent.ts). `Vf1jGlass` is the
#    canopy and the visor. `Vf1jLamps` is what is lit, red lamps and nozzles' throats: never recoloured.
#
# The files' frame: metres, front +z, its left +x, up +y. The fighter's origin is its middle;
# the battloid's, the ground under it. The work is done in tenths of a metre, which is about
# the size printed.py expects of a print; `where` is told metres.
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

BEGAN = time.time()
WHICH, SRC, OUT, *DRAFT = sys.argv[sys.argv.index('--') + 1:]
UNIT = 10
SHEET = 1024 if DRAFT else 2048
# Nose to tail as a fighter (Canon.md); as a battloid, from its soles to the tips of its head's
# lasers, as tall as the battloid it is to stand in for.
LENGTH, HEIGHT = 14.23, 14.0

# sRGB. Nothing else in the paint may lean to red: that is how the red is found again.
PAINT = {
	'white': (232, 233, 232), 'red': (200, 34, 38), 'grey': (132, 139, 148), 'dark': (54, 58, 66), 'black': (26, 28, 33),
	'glass': (24, 40, 62), 'visor': (28, 190, 92), 'lamp': (214, 24, 22), 'throat': (255, 146, 58),
}
MATERIAL = {'glass': 'Vf1jGlass', 'visor': 'Vf1jGlass', 'lamp': 'Vf1jLamps', 'throat': 'Vf1jLamps'}


# ---- the shapes ----
def fighter():
	with open(SRC, encoding='utf8') as file:
		doc = json.load(file)
	with open(os.path.join(os.path.dirname(SRC), doc['buffers'][0]['uri']), 'rb') as file:
		data = file.read()
	part = next(m['primitives'][0] for m in doc['meshes'] if m['primitives'][0]['mode'] == 4)

	def read(i, kind, wide):
		a = doc['accessors'][i]
		return np.frombuffer(data, kind, a['count'] * wide, doc['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)
	p, f = read(part['attributes']['POSITION'], '<f4', 3).astype('d'), read(part['indices'], '<u4', 1).reshape(-1, 3)
	# As it comes: nose +y, top +z.
	p = p[:, [0, 2, 1]] * [-1, 1, 1]
	corner, index = np.unique(p.round(6), axis=0, return_inverse=True)
	v, f = tidy(corner, index.ravel()[f])
	return (v - (v.min(0) + v.max(0)) / 2) * LENGTH / np.ptp(v[:, 2]), f


def battloid():
	v, f = stl(SRC)
	# As printed: front -y, top z, its lasers' tips at 42.6.
	size = HEIGHT / 42.6
	return np.stack([v[:, 0] - 16.6, v[:, 2], v[:, 1].mean() - v[:, 1]], 1) * size, f


v, f = {'fighter': fighter, 'battloid': battloid}[WHICH]()
print('vf1j: %s, %d triangles, %s to %s m' % (WHICH, len(f), v.min(0).round(2), v.max(0).round(2)))

# ---- its loose shells: which each triangle is of, and the box round it ----
corner = spread(np.arange(len(v)), *np.concatenate([f[:, [0, 1]], f[:, [1, 2]]]).T)
shell = corner[f[:, 0]]
inside = np.einsum('ij,ij->i', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]]))
back_to_front = (np.bincount(shell, inside) < -1e-6)[shell]
f = np.where(back_to_front[:, None], f[:, ::-1], f)
print('vf1j: %d shells, %d triangles turned outwards' % (shell.max() + 1, back_to_front.sum()))
LO, HI = np.full((shell.max() + 1, 3), np.inf), np.full((shell.max() + 1, 3), -np.inf)
np.minimum.at(LO, np.repeat(shell, 3), v[f].reshape(-1, 3))
np.maximum.at(HI, np.repeat(shell, 3), v[f].reshape(-1, 3))


def boxed(lo, hi, slack=.03):
	"""Every triangle of a shell that fits in this box, on either side of the craft."""
	near, far = LO.copy(), HI.copy()
	near[:, 0] = np.maximum(0, np.maximum(LO[:, 0], -HI[:, 0]))
	far[:, 0] = np.maximum(HI[:, 0], -LO[:, 0])
	return ((near >= np.array(lo) - slack) & (far <= np.array(hi) + slack)).all(1)[shell]


# ---- marks, in a flat view of the craft: `a` and `b` are the two ways across it ----
def bar(a, b, *line, half):
	"""Within `half` of a line through these points."""
	out = np.zeros(len(a), bool)
	p = np.stack([a, b], 1)
	for s, e in zip(line, line[1:]):
		s, e = np.array(s, 'd'), np.array(e, 'd')
		along = np.clip((p - s) @ (e - s) / ((e - s) @ (e - s)), 0, 1)
		out |= np.linalg.norm(p - s - along[:, None] * (e - s), axis=1) < half
	return out


def shape(a, b, *outline):
	"""Inside this outline."""
	odd = np.zeros(len(a), bool)
	for (a0, b0), (a1, b1) in zip(outline, outline[1:] + outline[:1]):
		if b0 != b1:
			odd ^= ((b0 > b) != (b1 > b)) & (a < (a1 - a0) * (b - b0) / (b1 - b0) + a0)
	return odd


def kite(say, on, a, b, middle, radius, up):
	"""The UN Spacy's kite in white on a red disc, ringed white; `up` is the way it flies."""
	up = np.array(up, 'd') / np.linalg.norm(up)
	x = ((a - middle[0]) * up[1] - (b - middle[1]) * up[0]) / radius
	y = ((a - middle[0]) * up[0] + (b - middle[1]) * up[1]) / radius
	off = np.hypot(x, y)
	say('white', on & (off < 1.16))
	say('red', on & (off < 1))
	wing = shape(abs(x), y, (-.01, .78), (.13, .1), (.62, -.42), (.12, -.3), (-.01, -.62))
	say('white', on & wing & ~((abs(x) < .035) & (y < .3)))


# ---- which paint each point has ----
def fighter_paint(say, p, n, who):
	x, y, z = abs(p[:, 0]), p[:, 1], p[:, 2]
	out = n[:, 0] * np.sign(p[:, 0])
	of = lambda lo, hi: BOXES.setdefault((lo, hi), boxed(lo, hi))[who]
	# The nose: canopy, its frame and the ring ahead of it, and the bar along its side.
	nose = of((0, -.71, -1.26), (.61, .91, 7.12)) & (z > .3)
	say('red', nose & (out > .35) & (y > -.2) & (y < .13) & (z > 1.98) & (z < 4.26))
	kite(say, nose & (out > .35), z, y, (2.62, -.03), .19, (0, 1))
	say('black', nose & (z > 2.08) & (z < 4.3) & (y > np.interp(z, [2.1, 2.2, 2.72, 3.8, 4.3], [.9, .8, .26, .13, .2])))
	say('black', nose & (z > 4.26) & (z < 4.42))
	say('dark', nose & (np.hypot(z - 4.56, y + .04) < .1) & (out > .5))
	say('lamp', nose & (z > 4.78) & (z < 5.06) & (y < -.36) & (y > -.5) & (x > .4))
	say('glass', of((0, .19, 2.15), (.44, .94, 4.13)))
	# The shoulders: the vents, and the chevrons, which are the battloid's chest.
	glove = of((0, -.22, -3.03), (2.16, .35, 1.85))
	say('red', glove & (n[:, 1] > .3) & bar(x, z, (.3, .98), (1.0, .74), (1.95, -.62), half=.13))
	say('dark', glove & (n[:, 1] > .1) & shape(x, z, (.7, 1.66), (1.46, 1.1), (1.29, .9), (.84, 1.3)))
	say('black', of((1.69, .03, -.7), (2.2, .4, .2)))
	# The wings.
	wing = of((.93, -.21, -5.28), (5.98, -.08, -.48))
	say('red', wing & bar(x, z, (1.9, -1.3), (5.62, -4.88), half=.13))
	kite(say, wing, x, z, (4.05, -3.37), .36, (0, 1))
	say('red', wing & (x * .69 - z * .72 > 7.27))
	# The back: the hump's nozzles, its grille, its red disc.
	hump = of((0, .29, -2.97), (.68, 1.03, -.69))
	say('red', hump & (n[:, 1] > .5) & (np.hypot(p[:, 0] + .22, z + 1.95) < .19))
	say('dark', of((0, .62, -1.32), (.55, 1.0, -.68)))
	small = of((0, .33, -2.98), (.51, .71, -2.46))
	say('dark', small)
	say('throat', small & (n[:, 2] < -.6) & (np.minimum(np.hypot(x - .36, y - .56), np.hypot(x, y - .48)) < .065))
	say('grey', of((.4, -.1, -2.9), (1.12, 1.08, -1.05)) | of((0, -.68, -2.88), (.55, .3, -1.0)))
	# Under it: the head, folded down and back, and the arms, stowed between the legs.
	say('grey', of((0, -.67, .2), (.55, .12, 1.7)))
	say('white', of((0, -.99, .19), (.67, -.12, 1.06)) | of((0, -1.16, .29), (.43, .11, 1.7)) | of((0, -.99, 1.24), (.3, -.61, 1.7)))
	say('red', of((0, -1.16, .29), (.43, .11, 1.7)) & (x < .07) & (n[:, 1] < -.2))
	say('visor', of((0, -1.19, 1.01), (.16, -.79, 1.57)))
	say('black', of((.51, -.86, .6), (.73, -.32, 2.27)))
	forearm = of((.04, -1.76, -4.49), (.5, -1.26, -.67))
	say('red', forearm & (n[:, 1] < -.6) & (z < -3.0) & (z > -4.15) & (abs(x - .27) < .1))
	say('grey', of((.05, -1.76, -2.85), (.49, -1.56, -1.6)))
	say('dark', of((.14, -1.65, -4.65), (.4, -1.36, -4.07)))
	# The legs: the intakes, the band under the knee and the mark on it, the feet.
	intake = of((.78, -1.41, .06), (1.57, -.42, 2.56))
	say('dark', of((.84, -1.36, .6), (1.47, -.5, 2.3)) | (intake & (n[:, 2] > .55) & (z < 2.2)))
	calf = of((.56, -2.07, -6.22), (2.38, -.43, -.95))
	say('red', calf & (z < -1.58) & (z > -1.76) & (x < 1.74))
	say('red', calf & (n[:, 1] < -.6) & shape(x, z, (1.1, -1.9), (1.5, -1.9), (1.55, -2.06), (1.38, -2.48), (1.22, -2.48), (1.07, -2.06)))
	say('dark', of((.8, -1.89, -7.13), (1.59, -.62, -4.74)))
	say('grey', of((.93, -.86, -6.08), (1.32, -.54, -4.9)) | of((1.03, -1.95, -5.86), (1.45, -1.43, -4.7)))
	fin = of((1.6, -2.7, -4.84), (2.5, -1.66, -2.75))
	say('red', fin & (y < -2.12))
	# The boosters.
	plate = of((1.72, .44, -4.05), (1.95, 2.29, -.1))
	say('red', plate & (out > .3) & (abs(y - 1.5) < .075) & (z < -.35) & (z > -2))
	kite(say, plate & (out > .3), z, y, (-2.07, 1.5), .4, (1, 0))
	say('red', of((.95, .88, -.33), (1.63, 2.1, 2.9)) & (z > 1.0) & (z < 1.28))
	say('red', of((.98, 1.59, 2.34), (1.61, 1.99, 2.9)))
	say('dark', of((.95, .88, -.33), (1.63, 2.1, 2.9)) & (n[:, 2] > .5) & (z < 2.3))
	say('red', of((1.36, 2.04, -2.9), (1.71, 2.7, -2.2)) & (y > 2.4))
	say('black', of((1.34, 1.83, 2.75), (1.47, 1.96, 3.8)))
	bell = of((.94, .78, -4.41), (1.65, 2.19, -2.72))
	say('dark', bell)
	say('throat', bell & (n[:, 2] < -.5) & (np.minimum(np.hypot(x - 1.295, y - 1.83), np.hypot(x - 1.295, y - 1.14)) < .19) & (z > -4.2))
	# Every small round nozzle on the legs and boosters.
	for lo, hi in (((1.55, -1.28, -5.95), (2.37, -.87, -4.67)), ((1.77, -.79, -4.44), (2.1, -.53, -4.09)), ((1.94, -1.7, -4.46), (2.25, -1.39, -4.1)),
		((1.7, -1.25, -2.03), (2.12, -.97, -1.42)), ((1.72, .97, -3.15), (1.97, 1.34, -2.78)), ((1.72, 1.7, -3.09), (1.95, 1.95, -2.84))):
		say('dark', of(lo, hi))


def battloid_paint(say, p, n, who):
	x, y, z = abs(p[:, 0]), p[:, 1], p[:, 2]
	left = p[:, 0] > 0
	out = n[:, 0] * np.sign(p[:, 0])
	front, back = n[:, 2] > .15, n[:, 2] < -.3
	# The gun: near the line down its middle, or part of its grip. Nothing below may paint it.
	a, b = np.array((-2.75, 9.0, .75)), np.array((-3.4, 3.4, 3.95))
	along = (p - a) @ (b - a) / ((b - a) @ (b - a))
	off = np.linalg.norm(p - a - along[:, None] * (b - a), axis=1)
	gun = ~left & (x > 2.2) & (y < 9.9) & (((off < .62) & (along > .24)) | ((off < .6) & (z > .35) & (along > -.2) & (x < 3.3) & (y > 7.4)) | ((along > .3) & (z > 1.15)) | ((x < 2.72) & (y > 8.6) & (z > .2)))
	body = ~gun
	# The nose, which hangs down its middle: ring, lamps, the bar along its side, the canopy's shield.
	nose = body & (x < .72) & (y < 11.8) & (y > 6.7) & (z > .55)
	say('red', nose & (out > .4) & (y > 9.32) & (y < np.interp(x, [.5, .72], [10.42, 9.9])) & (x > .3) & (z > .8))
	kite(say, nose & (out > .4), z, y, (1.3, 9.86), .2, (0, 1))
	say('black', nose & (y > 9.02) & (y < 9.18))
	say('lamp', nose & (np.hypot(x - .41, y - 8.61) < .17) & (n[:, 2] > -.2))
	say('dark', nose & front & shape(x, y, (-.01, 9.93), (.245, 9.93), (.34, 10.41), (-.01, 10.41)))
	say('grey', nose & front & (x < .3) & (y > 11.0) & (y < 11.36))
	# The chest: chevrons and vents.
	chest = body & (x > .5) & (x < 2.05) & (y > 9.6) & (y < 12.12) & (z > -.1)
	say('red', chest & (z > .3) & (n[:, 2] > .2) & (x < 1.72) & bar(x, y, (.3, 11.25), (1.05, 11.42), (1.72, 12.2), half=.15))
	say('dark', chest & shape(x, y, (.75, 9.82), (.55, 10.16), (1.42, 10.52), (1.57, 10.34)))
	say('dark', body & front & shape(x, y, (1.05, 12.06), (1.36, 12.06), (1.29, 12.34), (1.13, 12.34)))
	# The head, turned a little to its left.
	head = body & (x < 1.02) & (y > 11.78) & (z > -.25) & (z < 1.6) & ~((y < 12.1) & (x > .5))
	turned = math.radians(27)
	across = (p[:, 0] - .11) * math.cos(turned) - (z - .64) * math.sin(turned)
	ahead = (p[:, 0] - .11) * math.sin(turned) + (z - .64) * math.cos(turned)
	faces = n[:, 0] * math.sin(turned) + n[:, 2] * math.cos(turned)
	say('grey', head & (y < 12.08))
	say('red', head & (abs(across) < .085) & (y > 12.5) & (n[:, 1] > -.2) & (ahead > -.55))
	say('visor', head & (abs(across) < .32) & (y > 12.27) & (y < 12.49) & (ahead > .2) & (faces > .1) & (n[:, 1] < .5))
	say('black', body & (x < 1.05) & (y > 13.02) & (z > -.25) & (z < 1.6) & ((abs(across) > .33) | (y > 13.15)))
	# The shoulders and arms: the marks front and back, and the bar down each forearm's outside.
	say('red', body & front & (x > 2.2) & shape(x, y, (2.42, 11.58), (2.75, 11.38), (2.3, 11.2)))
	say('red', body & back & (x > 2.2) & shape(x, y + .2 * left, (2.42, 12.08), (2.76, 11.88), (2.3, 11.68)))
	say('dark', body & front & (y > 9.4) & (y < 10.55) & (x > 2.6) & (x < 3.4) & (shape(x, y, (3.02, 9.58), (3.09, 9.6), (2.86, 10.38), (2.74, 10.34)) | shape(x, y, (3.2, 9.68), (3.3, 9.72), (3.11, 10.5), (2.99, 10.46))))
	# The right forearm swings forward: straightened, it is the left one the other way round.
	swing = math.radians(-26)
	down = np.where(left, y, 9.2 + (y - 9.2) * math.cos(swing) + (z + .72) * math.sin(swing))
	fore = np.where(left, z, -.36 - (y - 9.2) * math.sin(swing) + (z + .72) * math.cos(swing))
	below = np.where(left, n[:, 1], n[:, 1] * math.cos(swing) + n[:, 2] * math.sin(swing))
	arm = body & (x > 3.9)
	say('red', arm & (out > .6) & (down > 7.95) & (down < 10.6) & (abs(fore + .36) < .2))
	say('red', arm & (out > .6) & shape(fore + .36, down, (-.26, 7.85), (.26, 7.85), (0, 7.58)))
	say('dark', arm & (down < 7.62) & (below < -.5) & (x > 4.1))
	say('dark', arm & (down < 7.3) & (x > 4.15) & (abs(fore + .36) < .42))
	say('dark', body & ((front & (np.hypot(x - 3.63, y - np.where(left, 9.0, 9.42)) < .235)) | (back & (np.hypot(x - np.where(left, 3.69, 3.58), y - np.where(left, 8.93, 8.75)) < .235))) & (x > 3.3))
	say('grey', body & (x > 2.3) & (x < 3.85) & (y < 6.98 + .1 * left) & (y > 5.5) & (z < 1.3) & ~((x < 2.6) & (y < 5.5)))
	# Hips and legs.
	say('grey', body & (x > np.interp(y, [7.4, 8.5], [.3, .5])) & (x < .96) & (y > 7.5) & (y < 8.5) & (z < 1.35) & (z > -.3))
	say('dark', body & front & np.where(left, shape(x, y, (.96, 9.01), (1.51, 9.01), (1.56, 8.24), (1.69, 7.71), (1.23, 7.71), (1.04, 8.24)), shape(x, y, (.86, 9.01), (1.48, 9.01), (1.6, 8.24), (1.55, 7.71), (1.02, 7.71), (.88, 8.24))) & (z > 0))
	leg = body & (x > .1) & (y < 6.3)
	say('grey', leg & (y > 5.06) & (z < -.1) & (n[:, 2] < .3) & (x < 1.8))
	shin = np.where(front, 3.93 + .1 * np.clip((x - .9) / 1.2, 0, 1), 3.93 + .1 * np.clip((x - .6) / 1.4, 0, 1))
	pod = (x > np.interp(y, [1.2, 3.2, 4.2, 5.5], [2.35, 2.22, 2.12, 1.86])) & (z < .55) | ((x > np.interp(y, [1, 2.9, 5.4], [1.9, 1.9, 1.42])) & back)
	say('red', leg & ~pod & (y < shin - .06) & (y > shin - .28))
	say('red', leg & front & shape(x, y, (1.44, 4.84), (1.8, 4.86), (1.72, 4.4), (1.58, 4.4)))
	fin = leg & (y < 3.75) & (y > 1.5) & (np.where(left, z, z - .74) > np.interp(y, [1.5, 3.7], [-.15, .02])) & (x > np.interp(y, [1.45, 2, 3.75], [2.42, 2.36, 2.2]))
	say('red', fin & (x > 2.52))
	toe = leg & (y < 1.98) & (z > .12) & shape(x, y, (1.0, -.1), (1.0, .7), (1.2, .72), (1.56, 1.96), (2.27, 1.96), (2.45, 1.15), (3.1, -.1)) & (n[:, 1] > -.99)
	say('dark', toe & ((z > .55) | (y < .9) | ((x > 1.6) & (x < 2.3))))
	say('dark', leg & (y < np.where(z < -.4, 1.28, .84)) & ((z < -.95) & (y < 1.28) & (x < 2.22) | (y < .8)))
	# The boosters on its back.
	pack = body & (z < -1.0) & (x < 2.6)
	bell = pack & (y < 10.4) & (x > .6) & (z < -1.95) & (np.hypot(x - 1.5, 0) < 1) & (y < 10.38 + (z + 2.55) * -.28)
	say('dark', bell)
	aft = np.array((0, -.9, -.43))
	rest = np.stack([x - 1.48, y - 9.4, z + 3.02], 1)
	say('throat', bell & (y < 9.6) & (np.linalg.norm(rest - (rest @ aft)[:, None] * aft, axis=1) < .4) & (n @ aft > .8))
	say('red', pack & (y > 15.0) & (y < 15.28))
	say('red', pack & (y > 15.55))
	boost = pack & (out > .5) & (y > 10.05) & (y < 13.4) & (x > 1.6)
	say('red', boost & (abs(z + 2.12) < .085) & (y > 11.75) & (y < 13.0))
	kite(say, boost, z, y, (-2.12, 11.75), .4, (0, 1))
	for up, deep in ((10.88, -2.64), (10.82, -1.64), (9.7, -1.62)):
		say('dark', pack & (x > 1.9) & (np.hypot(y - up, z - deep) < .37) & (x > 2.13))
	# The hump, its nozzles and disc; the wings folded under it.
	spine = body & (x < .72) & (z < -.6)
	say('red', spine & (np.hypot(p[:, 0] + .26, y - 10.45) < .3) & back & (z < -1.2))
	say('dark', spine & (y < 9.86) & (y > 9.55) & (n[:, 1] < -.2))
	say('dark', spine & back & (x > .48) & ((abs(y - 11.45) < .035) | (abs(y - 11.32) < .035)))
	say('red', body & back & (z < -.3) & (y < 9.1) & (y > 7.55) & bar(x, y, (.3, 9.2), (.25, 7.0), half=.09))
	say('grey', body & back & (x < .08) & (y < 9.2) & (y > 7.55) & (z > -1.0))
	# The small nozzles on the legs' boosters.
	for a_, b_, c_ in ((3.0, -.36, .34), (3.3, -1.4, .38), (2.2, -1.0, .4), (1.27, -.98, .36)):
		deep = np.where(left, b_, b_ + .74)
		say('dark', leg & pod & (np.hypot(y - a_, z - deep) < c_ * .72) & (x > 2.15) & (out > .2))
	# The gun is all its own colour.
	say('black', gun)
	say('dark', gun & (along > .28) & (along < .44))
	say('dark', gun & (along > .93))


BOXES = {}
where = {'fighter': fighter_paint, 'battloid': battloid_paint}[WHICH]
NAMES = list(PAINT)


def named(points, who, normals):
	"""Which paint each point (in metres) has: a number into `NAMES`."""
	out = np.zeros(len(points), int)

	def say(name, those):
		out[those] = NAMES.index(name)
	where(say, points, normals, who)
	return out


# ---- the sheet ----
fine = v * UNIT, f
face, _ = flat(*fine)
uv = unwrapped({WHICH: fine}, SHEET)[WHICH]
print('vf1j: unwrapped, %.0f s' % (time.time() - BEGAN))
e, _, bend = bends(*fine)
fold = e[bend < -32]
seams = np.concatenate([np.linspace(fine[0][a], fine[0][b], 2 + int(np.linalg.norm(fine[0][a] - fine[0][b]) / .12)) for a, b in fold])
seam = KDTree(len(seams))
for i, q in enumerate(seams):
	seam.insert(q, i)
seam.balance()
solid = BVHTree.FromPolygons(fine[0].tolist(), f.tolist(), all_triangles=True)
sky = np.ones(len(v)) if DRAFT else skylight(solid, *fine, sphere(64), 11, 2)
print('vf1j: lit, %.0f s' % (time.time() - BEGAN))
RGB = np.array([PAINT[n] for n in NAMES], 'd')
LIT = np.isin(NAMES, ['lamp', 'throat', 'visor'])


TEXEL = math.sqrt(flat(v, f)[1].sum() / (.4 * SHEET ** 2))


def colour(points, who, share):
	n = face[who]
	kind = named(points / UNIT, who, n)
	# Asked at four spots in each texel, so a mark's edge is not a stair.
	one = np.cross(n, np.where(abs(n[:, :1]) < .8, [[1, 0, 0]], [[0, 1, 0]]))
	one /= np.maximum(np.linalg.norm(one, axis=1), 1e-9)[:, None]
	two = np.cross(n, one)
	c = np.mean([RGB[named(points / UNIT + (a * one + b * two) * TEXEL / 4, who, n)] for a in (-1, 1) for b in (-1, 1)], 0)
	near = np.full(len(points), 9.) if DRAFT else np.array([seam.find(q)[2] for q in points])
	drawn = np.clip(1.4 - near / .16, 0, 1) * .5 * ~LIT[kind]
	c = c + (np.array(PAINT['black']) - c) * drawn[:, None]
	light = (sky[f[who]] * share).sum(1)
	light = np.where(LIT[kind], 1, .62 + .38 * np.clip(light / .6, 0, 1))
	return c / 255 * light[:, None]


def laid(uv):
	"""Every texel a triangle covers or touches: its row and column, the triangle, how near each corner, and whether its middle is inside."""
	rows, columns, tris, shares, own = [], [], [], [], []
	for t, (a, b, c) in enumerate(uv * SHEET):
		lo, hi = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int), np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
		det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
		if abs(det) < 1e-9:
			continue
		gx, gy = np.arange(max(0, lo[0]), min(SHEET, hi[0] + 1))[None], np.arange(max(0, lo[1]), min(SHEET, hi[1] + 1))[:, None]
		x, y = gx + .5 - a[0], gy + .5 - a[1]
		w1, w2 = (x * (c[1] - a[1]) - (c[0] - a[0]) * y) / det, ((b[0] - a[0]) * y - x * (b[1] - a[1])) / det
		w = np.stack([1 - w1 - w2, w1, w2], 2)
		far = np.array([math.dist(b, c), math.dist(a, c), math.dist(a, b)])
		j, i = np.nonzero((w * abs(det) / far).min(2) > -1)
		w = w[j, i]
		rows.append(SHEET - 1 - gy[j, 0])
		columns.append(gx[0, i])
		tris.append(np.full(len(j), t))
		shares.append(np.clip(w, 0, 1))
		own.append(w.min(1) >= 0)
	shares = np.concatenate(shares)
	return map(np.concatenate, (rows, columns, tris, own)), shares / shares.sum(1)[:, None]


# printed.py's `painted` looks for the full shape under a slim one; this one is not slimmed.
(rows, columns, tris, own), shares = laid(uv)
paint = colour(np.einsum('nij,ni->nj', fine[0][f[tris]], shares), tris, shares)
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
for those in (~own, own):
	sheet[rows[those], columns[those]] = paint[those]
	done[rows[those], columns[those]] = 1
print('vf1j: painted, %.0f%% of the sheet used, %.0f s' % (100 * (done > 0).mean(), time.time() - BEGAN))
sheet = filled(sheet, done)

# ---- the file ----
# What is lit or glass is so by the triangle: the paint most of it has.
spots = [np.einsum('tij,i->tj', v[f], np.array(w)) for w in ((1 / 3, 1 / 3, 1 / 3), (.6, .2, .2), (.2, .6, .2), (.2, .2, .6))]
votes = np.stack([named(s, np.arange(len(f)), face) for s in spots])
material = np.array([MATERIAL.get(n, 'Vf1jPaint') for n in NAMES])[votes]
of = np.where((material == 'Vf1jGlass').sum(0) >= 2, 'Vf1jGlass', np.where((material == 'Vf1jLamps').sum(0) >= 2, 'Vf1jLamps', 'Vf1jPaint'))
normals = corner_normals(*fine)
meshes = []
for name in ('Vf1jPaint', 'Vf1jGlass', 'Vf1jLamps'):
	those = of == name
	if those.any():
		meshes.append(('Vf1j ' + name[4:].lower(), name, v[f[those]].reshape(-1, 3), normals[those].reshape(-1, 3), uv[those].reshape(-1, 2) * [1, -1] + [0, 1], np.zeros(those.sum() * 3, int)))
write_glb(os.path.join(OUT, WHICH + '.glb'), 'Vf1j' + WHICH.capitalize(), 'tools/assets/blender/vf1j.py', [('Body', None, np.eye(4))], meshes, png(sheet, OUT), both_sides=True)
print('vf1j: %.0f s' % (time.time() - BEGAN))
