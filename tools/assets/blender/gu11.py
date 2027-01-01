# The Veritech's gun (#4386): SianavaIV's GU-11, put where the old Veritech's gun hangs and
# repainted small, as one part that tools/assets/graft.ts hangs on the gun's own pivot.
#
# Only numpy and Pillow are used, so Blender's Python (with Pillow) or any other runs it, in seconds:
#   python tools/assets/blender/gu11.py assets/source/gu11
#
# What it does:
#  - **The place**: as long as the old gun from fins to muzzle, its barrels ending where that
#    one's do and along its axis. The two are drawn from the same design, so at that length the
#    grip comes out where the old one is, in the hand.
#  - **The lettering**: "U.N. Spacy" came upside down with the grip down. On each side it is
#    lifted off the paint, turned half a circle about its own middle (never mirrored) and put
#    back, on a patch of the sheet of its own: the maker's layout is pinched there.
#  - **The paint**: the grain is smoothed and the grey lifted, for the craft's flat drawn look.
#    Only the colour is kept: the other three maps are not used, so nothing of the old lettering
#    in the metal and roughness map reaches the game.
#
# The part's frame: new_veritech.py's, metres as baked, nose -z, its right +x, up +y.
import json
import os
import struct
import sys
from io import BytesIO

import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[-1]
PIVOT = 'Transform:GUN_Bone_8'
# The old gun as it rests: its barrels' end, its fins' end, and its axis.
MUZZLE_Z, TAIL_Z, AXIS = -.373, 3.538, (2.70, -.365)
# This one's own barrels' middle, up from its origin.
BARREL_Y = 13.518
# The sheet's side, and how much of it each lettered side has to itself, in pixels.
SHEET, PATCH = 1024, 160
# The box the lettering is in, along the barrel and up, the same on both sides.
LETTERS = (0., 62., 10.7, 21.7)
# Where the lettering's own middle is, by side (+z, -z), and how fine it is lifted off (a unit).
MIDDLE = {1: (30.95, 16.05), -1: (31.25, 16.05)}
FINE = 32
# How much lighter than the paint about it lettering starts, and is whole: the (-z) side's was worn fainter.
INK = {1: (28, 14), -1: (25, 14)}
WHITE = np.array((214., 217., 222.))


def read(path):
	data = open(path, 'rb').read()
	n = struct.unpack('<I', data[12:16])[0]
	doc, blob = json.loads(data[20:20 + n]), data[28 + n:]
	p = doc['meshes'][0]['primitives'][0]

	def of(i):
		a = doc['accessors'][i]
		v = doc['bufferViews'][a['bufferView']]
		wide = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
		kind = {5126: '<f4', 5123: '<u2', 5125: '<u4'}[a['componentType']]
		size = wide * np.dtype(kind).itemsize
		start, step = v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride', size)
		raw = np.frombuffer(blob, 'u1')[start + np.arange(a['count'])[:, None] * step + np.arange(size)]
		return np.frombuffer(raw.tobytes(), kind).reshape(-1, wide)
	at = p['attributes']
	# Its two nodes' turns undo each other: the mesh is as it is drawn.
	return of(at['POSITION']).astype('d'), of(at['NORMAL']).astype('d'), of(at['TEXCOORD_0']).astype('d'), of(p['indices']).ravel().astype(int).reshape(-1, 3)


def filled(flat, value, shape, slack=0.):
	"""`value` (n, 3, k) drawn over the flat triangles `flat` (n, 3, 2: column, row); with `slack`, that many pixels past their edges."""
	out, near = np.full((*shape, value.shape[2]), np.nan), np.full(shape, np.inf)
	for t, v in zip(flat, value):
		(ax, ay), (bx, by), (cx, cy) = t
		d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
		x0, y0 = np.maximum(np.floor(t.min(0) - slack), 0).astype(int)
		x1, y1 = np.minimum(np.ceil(t.max(0) + slack) + 1, shape[::-1]).astype(int)
		if abs(d) < 1e-9 or x0 >= x1 or y0 >= y1:
			continue
		x, y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
		a, b = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
		w = np.stack([a, b, 1 - a - b], 2)
		# How far past each edge, in pixels.
		edge = np.array([np.hypot(bx - cx, by - cy), np.hypot(ax - cx, ay - cy), np.hypot(ax - bx, ay - by)])
		past = np.maximum(-w * abs(d) / np.maximum(edge, 1e-9), 0).max(2)
		here = (past <= slack + 1e-6) & (past < near[y0:y1, x0:x1])
		near[y0:y1, x0:x1][here] = past[here]
		out[y0:y1, x0:x1][here] = (w @ v)[here]
	return out


def picked(image, x, y):
	"""`image` at these columns and rows, smoothly."""
	h, w = image.shape[:2]
	x, y = np.clip(x - .5, 0, w - 1.001), np.clip(y - .5, 0, h - 1.001)
	i, j = x.astype(int), y.astype(int)
	s, t = (x - i), (y - j)
	if image.ndim == 3:
		s, t = s[..., None], t[..., None]
	return (image[j, i] * (1 - s) + image[j, i + 1] * s) * (1 - t) + (image[j + 1, i] * (1 - s) + image[j + 1, i + 1] * s) * t


def blurred(a, r):
	"""The mean of the square `r` each way."""
	for axis in (0, 1):
		a = np.moveaxis(a, axis, 0)
		s = np.cumsum(np.concatenate([np.zeros((1, a.shape[1])), np.pad(a, ((r, r), (0, 0)), 'edge')]), 0)
		a = np.moveaxis((s[2 * r + 1:] - s[:-2 * r - 1]) / (2 * r + 1), 0, axis)
	return a


def painted(place, normal, uv, faces, sheet):
	"""The model with the two lettered sides on a patch of their own, flat on, and the sheet for it: smoothed and lifted."""
	full = np.asarray(sheet, 'd')
	# The maker's sheet, squeezed up to make room under it for the two patches.
	tall = SHEET - 2 * PATCH
	smooth = np.asarray(sheet.resize((2 * SHEET, 2 * SHEET), Image.LANCZOS).filter(ImageFilter.MedianFilter(9)), 'd')
	lift = lambda c: np.clip(c * 1.35 + 8, 0, 255)
	out = np.zeros((SHEET, SHEET, 3))
	out[:tall] = np.asarray(Image.fromarray(lift(smooth).round().astype('u1')).resize((SHEET, tall), Image.LANCZOS), 'd')
	t = place[faces]
	flat_on = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
	flat_on /= np.maximum(np.linalg.norm(flat_on, axis=1), 1e-12)[:, None]
	x0, x1, y0, y1 = LETTERS
	# The round body alone: the scope and fins are narrow, and the grip is under it.
	body = (abs(t[..., 2]).max(1) > 4) & (t[..., 0].max(1) > x0) & (t[..., 0].min(1) < x1) & (t[..., 1].max(1) > y0) & (t[..., 1].min(1) < y1)
	squeezed = uv * (1, tall / SHEET)
	places, normals, uvs, shared = [place], [normal], [squeezed], faces.copy()
	for k, side in enumerate((1, -1)):
		mine = body & (flat_on[:, 2] * side > .2)
		corners = t[mine].reshape(-1, 3)
		lo, hi = corners.min(0), corners.max(0)
		top, edge = tall + k * PATCH, 3
		across, down = (SHEET - 2 * edge) / (hi[0] - lo[0]), (PATCH - 2 * edge) / (hi[1] - lo[1])
		print('gu11: side %+d: %d faces, %.1f by %.1f pixels a unit' % (side, mine.sum(), across, down))
		# Where each pixel of the patch was on the maker's sheet, and its paint there.
		spot = np.stack([(t[mine][..., 0] - lo[0]) * across + edge, (hi[1] - t[mine][..., 1]) * down + edge], 2)
		cut = lambda flat, shape, slack: filled(flat, uv[faces[mine]], shape, slack)
		# Drawn twice as fine, for the lettering's edges.
		where = cut(spot * 2, (PATCH * 2, SHEET * 2), 2. * edge + 2)
		paint = picked(smooth, *np.moveaxis(np.nan_to_num(where), 2, 0) * smooth.shape[0])
		# The lettering, lifted off in the gun's own units: what is lighter than the darker paint about it.
		wide, high = int((x1 - x0) * FINE), int((y1 - y0) * FINE)
		box = cut(np.stack([(t[mine][..., 0] - x0) * FINE, (y1 - t[mine][..., 1]) * FINE], 2), (high, wide), 1.)
		there = ~np.isnan(box[..., 0])
		grey = picked(full, *np.moveaxis(np.nan_to_num(box), 2, 0) * full.shape[0]).mean(2)
		grey = blurred(np.where(there, grey, np.median(grey[there])), 3)
		about = Image.fromarray(np.clip(grey, 0, 255).astype('u1')).resize((wide // 8, high // 8), Image.BOX).filter(ImageFilter.RankFilter(25, 25 * 25 // 5))
		about = np.asarray(about.resize((wide, high), Image.BILINEAR), 'd')
		ink = np.clip((grey - about - INK[side][0]) / INK[side][1], 0, 1)
		ys, xs = np.nonzero(blurred(ink, 6) > .6)
		print('gu11: its lettering from %.1f to %.1f along, %.1f to %.1f up' % (xs.min() / FINE + x0, xs.max() / FINE + x0, y1 - ys.max() / FINE, y1 - ys.min() / FINE))
		row, column = np.mgrid[0:PATCH * 2, 0:SHEET * 2] + .5
		x, y = (column / 2 - edge) / across + lo[0], hi[1] - (row / 2 - edge) / down
		inside = lambda x, y: (x > x0) & (x < x1) & (y > y0) & (y < y1)
		of = lambda x, y: np.where(inside(x, y), picked(ink, (x - x0) * FINE, (y1 - y) * FINE), 0)
		cx, cy = MIDDLE[side]
		old, new = of(x, y), of(2 * cx - x, 2 * cy - y)
		# Under the old letters: the paint round them, spread in, the nearest counting most.
		gone = blurred(blurred((old > .05).astype('d'), 1) * inside(x, y), 6) > .01
		under, weight = np.zeros_like(paint), np.zeros(gone.shape)
		for r, much in ((6, 1), (16, 1e-2), (40, 1e-4)):
			weight += blurred(blurred((~gone).astype('d'), r), r) * much
			for c in range(3):
				under[..., c] += blurred(blurred(paint[..., c] * ~gone, r), r) * much
		paint = np.where(gone[..., None], under / np.maximum(weight, 1e-12)[..., None], paint)
		done = lift(paint) * (1 - new[..., None]) + WHITE * new[..., None]
		out[top:top + PATCH] = np.asarray(Image.fromarray(done.round().astype('u1')).resize((SHEET, PATCH), Image.LANCZOS), 'd')
		# Its faces' corners, each once more, on the patch.
		used, index = np.unique(faces[mine], return_inverse=True)
		shared[mine] = index.reshape(-1, 3) + sum(map(len, places))
		places.append(place[used])
		normals.append(normal[used])
		uvs.append(np.stack([(place[used, 0] - lo[0]) * across + edge, (hi[1] - place[used, 1]) * down + edge + top], 1) / SHEET)
	# What no face shows of the maker's sheet any more goes grey, the old lettering with it.
	rest = (shared == faces).all(1)
	seen = ~np.isnan(filled(squeezed[faces[rest]] * SHEET, t[rest], (SHEET, SHEET), 6.)[:tall, :, 0])
	out[:tall][~seen] = np.median(out[:tall][seen], 0)
	# The corners no face has any more go.
	kept, index = np.unique(shared, return_inverse=True)
	return *(np.concatenate(a)[kept] for a in (places, normals, uvs)), index.reshape(-1, 3), Image.fromarray(out.round().astype('u1'))


def main():
	place, normal, uv, faces = read(os.path.join(OUT, 'howard.glb'))
	place, normal, uv, faces, sheet = painted(place, normal, uv, faces, Image.open(os.path.join(OUT, 'textures/howard_gun_albedo.jpg')).convert('RGB'))
	size = (TAIL_Z - MUZZLE_Z) / np.ptp(place[:, 0])
	# Muzzle +x to the nose, and its up to down: the gun hangs grip up under the Fighter, and the Battloid's hand turns it over.
	turn = np.array([[0, 0, -1.], [0, -1, 0], [-1, 0, 0]])
	from_ = np.array((place[:, 0].max(), BARREL_Y, 0))
	v = (place - from_) @ turn.T * size + (*AXIS, MUZZLE_Z)
	write(os.path.join(OUT, 'gun.glb'), v, normal @ turn.T, uv, faces, sheet)
	print('gu11: %d triangles at %.5f of their size, %s to %s' % (len(faces), size, v.min(0).round(3), v.max(0).round(3)))


def write(path, place, normal, uv, faces, sheet):
	"""One node, named as new_veritech.py names its own: `<pivot>|A|<part>|<material>`, A for the one both forms share."""
	blob, views, accessors = bytearray(), [], []

	def add(data, kind=None, comp=None, bounds=False):
		blob.extend(b'\0' * (-len(blob) % 4))
		data_ = data if isinstance(data, bytes) else data.tobytes()
		views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data_)})
		blob.extend(data_)
		if kind:
			accessors.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(data), 'type': kind, **({'min': data.min(0).tolist(), 'max': data.max(0).tolist()} if bounds else {})})
		return len(accessors if kind else views) - 1
	label = PIVOT + '|A|gun|Gu11Paint'
	prim = {'material': 0, 'indices': add(faces.ravel().astype('<u4'), 'SCALAR', 5125), 'attributes': {
		'POSITION': add(place.astype('<f4'), 'VEC3', 5126, True), 'NORMAL': add(normal.astype('<f4'), 'VEC3', 5126), 'TEXCOORD_0': add(uv.astype('<f4'), 'VEC2', 5126)}}
	png = BytesIO()
	sheet.save(png, 'PNG', optimize=True)
	doc = {
		'asset': {'version': '2.0', 'generator': 'tools/assets/blender/gu11.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
		'nodes': [{'name': label, 'mesh': 0}], 'meshes': [{'name': label, 'primitives': [prim]}],
		'images': [{'bufferView': add(png.getvalue()), 'mimeType': 'image/png', 'name': 'Gu11'}],
		'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], 'textures': [{'source': 0, 'sampler': 0}],
		'materials': [{'name': 'Gu11Paint', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .55}}],
		'accessors': accessors, 'bufferViews': views,
	}
	blob.extend(b'\0' * (-len(blob) % 4))
	doc['buffers'] = [{'byteLength': len(blob)}]
	head = json.dumps(doc, separators=(',', ':')).encode()
	head += b' ' * (-len(head) % 4)
	with open(path, 'wb') as file:
		file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))


main()
