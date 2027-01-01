# The proximity mine on Earth (#4482): Oim's bomb from MOSPEADA (Cults, CC BY-SA;
# CREDITS.md), David's pick, a solid for a 3D printer made into one small painted GLB the
# asset pipeline bakes (tools/assets/config.ts).
#
# Run with Blender 5.3 (assets/private.md), under a minute:
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/mine.py -- assets/source/mine/raw/mospeadaBomb.stl assets/source/mine
#
# What it does:
#  - **No countdown.** The `30:00` on its display, six loose pieces, is left out: a mine
#    goes off when something comes near, never at a time.
#  - **The display is its light.** Its floor, deep in its frame, comes up to just under the
#    rim as a pane of dark glass, which the game lights red once it is armed
#    (render/city/mineView), so it is seen from the side too.
#  - **True size**: 30 cm long (MINE.across), its own proportions kept, lying on its foot.
#  - **Slimmed** from 11,212 triangles to under 1,500, its normals and its paint still the
#    whole one's: one mesh, one sheet.
# The file's frame: metres, y = 0 the ground, long along x, the way its display reads from
# toward -z (whoever plants it stands there), its middle at 0 on plan.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from printed import *  # noqa: E402,F403

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
OUT = os.path.abspath(OUT)
NAME, LENGTH, SHEET = 'Mine', .3, 512
# The pane: how far under the rim (the print's own units, about a centimetre).
PANE = .1
# Triangles for each kind of piece.
SLIM = {'body': 1000, 'strap': 130, 'foot': 12, 'button': 20, 'display': 90}
# sRGB, 0 to 255: worn olive-grey, darker ends, black straps, pale enough to find in grass. A guess (#4482).
OLIVE, ENDS, STRAP, FRAME = (158, 160, 124), (104, 106, 94), (44, 43, 42), (84, 87, 80)
GLASS, FOOT = (20, 15, 17), (74, 76, 70)
BUTTONS = ((190, 58, 42), (214, 172, 66), (206, 204, 186))
SCUFF, INK, DUST = (214, 210, 186), (18, 18, 18), (156, 138, 108)

bpy.ops.wm.read_factory_settings(use_empty=True)
v, f = stl(SRC)
# Each loose piece by its lowest corner.
label = np.arange(len(v))
while True:
	low = label[f].min(1)
	fresh = label.copy()
	for k in range(3):
		np.minimum.at(fresh, f[:, k], low)
	fresh = fresh[fresh]
	if (fresh == label).all():
		break
	label = fresh
loose = [tidy(v, f[label[f[:, 0]] == n]) for n in np.unique(label[f[:, 0]])]
long = np.ptp(v[:, 0])
mid_x, ground = (v[:, 0].min() + v[:, 0].max()) / 2, v[:, 2].min()
scale = LENGTH / long

named, digits = [], 0
for p, g in loose:
	lo, hi = p.min(0), p.max(0)
	size = hi - lo
	if size[0] > .9 * long:
		named.append(('body', p, g))
	elif hi[2] < -2.9:
		named.append(('foot', p, g))
	elif hi[2] > 4:
		named.append(('display', p, g))
	elif lo[2] > 3.6:
		digits += 1
	elif size[1] > 5:
		named.append(('strap', p, g))
	else:
		named.append(('button', p, g))
kinds = [k for k, _, _ in named]
assert digits == 6 and [kinds.count(k) for k in ('body', 'foot', 'display', 'strap', 'button')] == [1, 1, 1, 2, 3], (digits, kinds)

# The pane: the recess's floor, up to just under the rim.
frame = next(p for k, p, _ in named if k == 'display')
rim = frame[:, 2].max()
inside = (frame[:, 2] > 3.7) & (frame[:, 2] < 3.8)
frame[inside, 2] = rim - PANE
pane = frame[inside]
pane_lo, pane_hi = pane.min(0), pane.max(0)

# Blender's z up to the file's y up, its display read from -z.
to_file = lambda p: np.stack([-(p[:, 0] - mid_x), p[:, 2] - ground, p[:, 1]], 1) * scale * 100
button, fine, slim, paints = 0, [], [], []
for kind, p, g in named:
	m = p[g].mean(1)
	c = np.empty((len(g), 3))
	if kind == 'body':
		ends = (abs(m[:, 0] - mid_x) > 9.72)
		c[:] = np.where(ends[:, None], ENDS, OLIVE)
	elif kind == 'display':
		# Its shallow walls too, so the pane's edge is the rim's.
		glass = (m[:, 2] < rim - .001) & (m[:, 2] > rim - 1.5 * PANE)
		c[:] = np.where(glass[:, None], GLASS, FRAME)
	elif kind == 'button':
		c[:] = BUTTONS[button]
		button += 1
	else:
		c[:] = STRAP if kind == 'strap' else FOOT
	fine.append((to_file(p), g))
	paints.append(c)
	slim.append(decimated(to_file(p), g, SLIM[kind]))
	print('mine: %s, %d triangles to %d' % (kind, len(g), len(slim[-1][1])))


def joined(pieces):
	start = np.cumsum([0] + [len(p) for p, _ in pieces])
	return np.concatenate([p for p, _ in pieces]), np.concatenate([g + s for (_, g), s in zip(pieces, start)])


def hidden(p, g, tree):
	"""Triangles of a piece with all of themselves inside another: nobody sees them."""
	spots = np.concatenate([p[g] * .9 + p[g].mean(1)[:, None] * .1, p[g].mean(1)[:, None]], 1)
	def within(q):
		co, n, _, d = tree.find_nearest(Vector(q))
		return d > .02 and (Vector(q) - co).dot(n) < 0
	return np.array([all(within(q) for q in tri) for tri in spots])


drum = BVHTree.FromPolygons(*(a.tolist() for a in fine[kinds.index('body')]), all_triangles=True)
slim = [s if k == 'body' else tidy(s[0], s[1][~hidden(*s, drum)]) for k, s in zip(kinds, slim)]
cm, f = joined(slim)
whole, whole_f = joined(fine)
paint = np.concatenate(paints)
v = cm / 100
lamp = to_file(((pane_lo + pane_hi) / 2)[None])[0] / 100
window = (pane_hi - pane_lo)[:2] * scale
top = (rim - ground) * scale
print('mine: %d triangles, %.3f long, %.3f high, %.3f deep' % (len(f), *np.ptp(v, 0)))
print('mine: LAMP %s, window %s, rim %.4f' % (np.round(lamp, 4).tolist(), np.round(window, 4).tolist(), top))

# ---- paint, in centimetres: Blender unwraps nothing this small in metres ----
tree = BVHTree.FromPolygons(whole.tolist(), whole_f.tolist(), all_triangles=True)
face, rays = flat(whole, whole_f)[0], sphere(64)
worn = ridges(whole, whole_f, 40)
soft = corner_normals(whole, whole_f, 30)
rng = np.random.default_rng(4482)
# Scratches and grime: soft lumps in the round, the same every run.
waves = rng.normal(size=(24, 3)) * .7
phase = rng.uniform(0, 2 * math.pi, 24)


def colour(points, who, share):
	c, n = paint[who].astype('d'), face[who]
	round_ = (soft[who] * share[..., None]).sum(1)
	glass = (c == GLASS).all(1)
	lump = np.sin(points @ waves.T + phase).sum(1) / 24 ** .5
	near = np.array([worn.find(p)[2] for p in points])
	pale = np.clip(1.15 - near / .16, 0, 1) * np.clip(.35 + .5 * lump, 0, 1)
	dark = c.sum(1) < 260
	c += (np.array(SCUFF) - c) * (pale * np.where(glass, 0, np.where(dark, .25, .7)))[:, None]
	# Faded and dustier in blotches, the glass wiped clean.
	c += (np.array(DUST) - c) * np.where(glass, 0, np.where(dark, .08, np.clip(.12 + .14 * lump, .04, .38)))[:, None]
	# Ink where one thing meets another, and grime in the gaps.
	sky = clear(tree, points + n * 1e-3, round_, rays, 2)
	sky[glass] = 1
	c *= (.42 + .58 * np.clip(sky / .75, 0, 1))[:, None]
	ink = np.clip((.25 - sky) / .1, 0, 1)[:, None]
	return (c + (np.array(INK) - c) * ink * .85) / 255


uv = unwrapped({NAME: (cm, f)}, SHEET)[NAME]
sheet, done = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET), int)
# Each piece off its own full one, so a strap takes no paint from the drum under it.
here = there = 0
for (p, g), (q, h) in zip(slim, fine):
	painted(sheet, done, uv[here:here + len(g)], p, g, q, h, lambda points, who, share, first=there: colour(points, who + first, share))
	here, there = here + len(g), there + len(h)
print('mine: %.0f%% of the sheet used' % (100 * (done > 0).mean()))
sheet = filled(sheet, done)

# ---- the file ----
# The drum as round as it came; the rest by its own faces.
round_off = np.concatenate([np.full(len(g), k == 'body') for k, (_, g) in zip(kinds, slim)])
crisp = np.concatenate([corner_normals(p, g, 70 if k == 'strap' else 20) for k, (p, g) in zip(kinds, slim)])
normals = np.where(round_off[:, None, None], smooth_from(cm, f, whole, whole_f, soft), crisp)
to_blender = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], 'd')
me = mesh_of(v @ to_blender.T, f)
me.uv_layers.new(name='uv').data.foreach_set('uv', uv.ravel().astype('f'))
me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
me.normals_split_custom_set((normals.reshape(-1, 3) @ to_blender.T).tolist())
image = os.path.join(OUT, NAME + '.png')
with open(image, 'wb') as file:
	file.write(png(sheet, OUT))
picture = bpy.data.images.load(image)
picture.pack()
os.remove(image)
made = bpy.data.materials.new(NAME)
made.use_nodes = True
nodes = made.node_tree.nodes
shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
shader.inputs['Roughness'].default_value = .6
shader.inputs['Metallic'].default_value = 0
node = nodes.new('ShaderNodeTexImage')
node.image = picture
made.node_tree.links.new(node.outputs[0], shader.inputs['Base Color'])
made.use_backface_culling = True
me.materials.append(made)
for ob in list(bpy.data.objects):
	bpy.data.objects.remove(ob)
bpy.context.scene.collection.objects.link(bpy.data.objects.new(NAME, me))
path = os.path.join(OUT, 'mine.glb')
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_yup=True)
print('mine: %d bytes' % os.path.getsize(path))
