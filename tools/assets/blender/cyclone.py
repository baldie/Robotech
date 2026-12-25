# The Cyclone and its rider (#3068): danyelon's "Robotech Veritech Cyclone
# VR-052 Battler" (Superhive, CC BY 4.0; CREDITS.md), cut down to two GLBs the
# asset pipeline bakes (tools/assets/config.ts): the machine and the rider, one
# mesh, one material and one skeleton each, no morphs, both with the same clip.
#
# Run with Blender 5.3, never with a file's own scripts, on the download's
# Anim/transform.fbx as FBX2glTF converts it (assets/private.md has the steps:
# Blender's own FBX importers lose the rider's scale):
#   blender --background --disable-autoexec --factory-startup \
#     --python tools/assets/blender/cyclone.py -- <anim.glb> <textures dir> <out dir>
#
# What it does:
#  - **The change** is 55 rigid groups, each made one joint, and every vertex
#    is held by one of them. All in one skinned mesh, so one draw a pass.
#  - **Steer** turns the front (its y is the steering axis) and **Wheel.Front**
#    and **Wheel.Rear** spin (their x is the axle). The clip moves none of the
#    three, so the game may turn them whatever the clip is doing.
#  - **No face.** The head, eyes, teeth, brows and hair are never read into the
#    output; the visor is painted dark and a plain dark neck fills the collar.
#  - **The ground.** The maker's clip sinks the feet 0.5 m into the floor as it
#    stands up. Here the whole of it is lifted to stay on y = 0.
#  - Faces no pose of the change shows are left out, then each part is
#    decimated toward its share of the budget (by its area).
#  - **Smooth paint.** Decimating leaves facets, and cel bands show every one. So
#    each corner of the bike takes its normal from the maker's own surface there
#    (#2910): the light falls on it as on the original, for no more triangles.
# The bike's frame: y = 0 the road, the middle of its length at the origin,
# front +z. The rider rests arms out on its soles; its clip is in the bike's
# frame, so hung on the same node and played together they fit.
import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SRC, TEX, OUT = sys.argv[sys.argv.index('--') + 1:][:3]
CLIP = 'Change'
FPS = 24
FRAMES = list(range(70))
# The canon length as a motorcycle (Canon.md, official), nose to tail.
LENGTH = 2.4
BIKE_TRIANGLES = 30000
RIDER_TRIANGLES = 10000
# The poses a face may be seen in, and how many ways it is looked at.
POSES = (0, 10, 20, 28, 36, 44, 52, 60, 69)
RAYS = 26

# ---- the paint: the download's own sheets, set side by side on one atlas ----
# sheet: (file, left, top, size) in atlas pixels.
BIKE_ATLAS = 2048
BIKE_SHEETS = {
	'Fairing': ('Fairing_Color.png', 0, 0, 1024),
	'Engine': ('Engine_Color.png', 1024, 0, 1024),
	'Metal': ('Metal_Color.png', 0, 1024, 1024),
	'Wheel': ('Wheel_Color.png', 1024, 1024, 768),
	'Weapon': ('Weapon_Color.png', 1792, 1024, 256),
}
RIDER_ATLAS = 2048
RIDER_SHEETS = {
	'helmet1': ('helmet1_Diffuse.jpg', 0, 0, 1024),
	'Chest': ('Chest_Diffuse.jpg', 1024, 0, 1024),
	'Waist': ('Waist_Diffuse.jpg', 0, 1024, 512),
	'LEGS': ('LEGS_Diffuse.jpg', 512, 1024, 512),
	'Shoe': ('Shoe_Diffuse.jpg', 1024, 1024, 512),
	'Arms': ('Arms_Diffuse.jpg', 1536, 1024, 512),
	'Shoulders': ('Shoulders_Diffuse.jpg', 0, 1536, 256),
	'musles': ('musles_Diffuse.jpg', 256, 1536, 256),
	'Ribs': ('Ribs_Diffuse.jpg', 0, 1792, 256),
	'Std_Skin_Body': ('Std_Skin_Body_Diffuse.jpg', 512, 1536, 512),
	'Std_Skin_Arm': ('Std_Skin_Arm_Diffuse.jpg', 1024, 1536, 512),
	'Std_Skin_Leg': ('Std_Skin_Leg_Diffuse.jpg', 1536, 1536, 512),
	# Flat colours, sRGB: the gloves' own (their material has no sheet), and the neck.
	'Gloves': ((13, 15, 44), 256, 1792, 128),
	'Neck': ((22, 24, 30), 384, 1792, 128),
}
# Materials whose sheet the download lost: the bike's own file says which they are.
LOST = {'CARENADO': 'Fairing', 'ENGINE': 'Engine', 'Metal': 'Metal'}
# The visor on the helmet's sheet, below the brow groove (u, v from the top).
VISOR = [(.299, .318), (.393, .406), (.347, .496), (.343, .510), (.375, .616), (.270, .686),
	(.232, .667), (.163, .646), (.159, .611), (.141, .534), (.159, .517), (.163, .496),
	(.154, .449), (.150, .443), (.180, .359), (.184, .329), (.283, .320)]
VISOR_COLOR = np.array([12, 14, 19], 'f')

# ---- what moves with what ----
WHEEL = {
	'Front': ('Gengon007', ['LLantaas011', 'Rueda_Front002', 'Tube012', 'LLantaas008', 'Turbs009',
		'Turbs008', 'Flap004', 'Object039', 'Object040', 'Object041']),
	'Rear': ('Gengon010', ['LLantaas009', 'Rueda_Back002', 'TubeRear002', 'LLantaas010', 'Turbs011',
		'Turbs010', 'Flap005', 'Object042', 'Object043', 'Object044']),
}
# Turned by the bars: the wheel, its fork, the launchers round it and the gun on one.
STEERED = ['Gengon007', 'Cylinder089', 'Cylinder090', 'suspencion_Der002', 'suspencion_Der003',
	'suspension_izq002', 'suspension_izq003', 'Misiles_LEFT002', 'Misiles_R002', 'Arma002',
	'Object045', 'Object046']
# The fork's top and foot (the download's frame, z up): the steering axis.
FORK = ((-0.573, 3.080), (-0.788, 2.618))

# The rider's joints, named as core/onfoot/pilotRig names the pilot's: ours <- the rig's.
SIDES = [('shoulder', 'Clavicle'), ('upper_arm', 'Upperarm'), ('lower_arm', 'Forearm'), ('hand', 'Hand'),
	('upper_leg', 'Thigh'), ('lower_leg', 'Calf'), ('foot', 'Foot'), ('toe', 'ToeBase')]
JOINTS = [('hips', 'CC_Base_Hip'), ('spine', 'CC_Base_Waist'), ('ribs', 'CC_Base_Spine01'),
	('chest', 'CC_Base_Spine02'), ('neck', 'CC_Base_NeckTwist01'), ('head', 'CC_Base_Head')] + [
	('%s_%s' % (ours, s), 'CC_Base_%s_%s' % (s, rig)) for s in 'LR' for ours, rig in SIDES]
BODY = ['Arms', 'Chest', 'Gloves', 'LEGS', 'Ribs', 'Shoe', 'Shoulders', 'Waist', 'helmet1', 'musles']
SUIT = 'CC_Base_Body'
SUIT_KEEP = ('Std_Skin_Body', 'Std_Skin_Arm', 'Std_Skin_Leg')

# Blender's z up, facing -y, to glTF's y up, facing +z.
TO_GLTF = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], 'd')


def at(v, m):
	return v @ m[:3, :3].T + m[:3, 3]


def clean(ob, matrix, keep=None):
	"""A copy of ob's mesh as a bmesh: moved by `matrix`, its split corners welded, `keep` its materials."""
	me = ob.data.copy()
	if me.shape_keys:
		holder = bpy.data.objects.new('tmp', me)
		holder.shape_key_clear()
		bpy.data.objects.remove(holder)
	bm = bmesh.new()
	bm.from_mesh(me)
	if keep:
		names = [m.name for m in me.materials]
		bmesh.ops.delete(bm, geom=[f for f in bm.faces if names[f.material_index] not in keep], context='FACES')
	bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
	if matrix.determinant() < 0:
		bmesh.ops.reverse_faces(bm, faces=bm.faces)
	bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
	bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
	bmesh.ops.triangulate(bm, faces=bm.faces)
	bm.to_mesh(me)
	bm.free()
	return me


def decimated(me, count, groups=None):
	me.calc_loop_triangles()
	n = len(me.loop_triangles)
	if n <= count:
		return me
	ob = bpy.data.objects.new('dec', me)
	bpy.context.scene.collection.objects.link(ob)
	for g in groups or []:
		ob.vertex_groups.new(name=g)
	mod = ob.modifiers.new('d', 'DECIMATE')
	mod.ratio = count / n
	mod.use_collapse_triangulate = True
	out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
	bpy.data.objects.remove(ob)
	return out


def verts_of(me):
	v = np.empty(len(me.vertices) * 3, 'f')
	me.vertices.foreach_get('co', v)
	return v.reshape(-1, 3).astype('d')


def faces_of(me):
	me.calc_loop_triangles()
	t = np.empty(len(me.loop_triangles) * 3, 'i')
	me.loop_triangles.foreach_get('vertices', t)
	return t.reshape(-1, 3)


def area_of(me):
	v, f = verts_of(me), faces_of(me)
	return np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() / 2


def sphere(n):
	k = np.arange(n) + .5
	phi, th = np.arccos(1 - 2 * k / n), math.pi * (1 + 5 ** .5) * k
	return [Vector(d) for d in np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)]


def cull(meshes, posed, rings):
	"""Leaves out every face no ray from which gets clear in any pose. `posed(i, pose)`: mesh i's corners then."""
	rays = sphere(RAYS)
	faces = [faces_of(m) for m in meshes]
	seen = [np.zeros(len(f), bool) for f in faces]
	for pose in range(len(POSES) + (1 if rings > 1 else 0)):
		vs = [posed(i, pose) for i in range(len(meshes))]
		off, allf = 0, []
		for v, f in zip(vs, faces):
			allf.append(f + off)
			off += len(v)
		tree = BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(allf).tolist(), all_triangles=True)
		for v, f, s in zip(vs, faces, seen):
			mid = v[f].mean(1)
			for k in np.nonzero(~s)[0]:
				c = Vector(mid[k])
				for d in rays:
					if tree.ray_cast(c + d * .002, d, 6)[0] is None:
						s[k] = True
						break
	for m, f, s in zip(meshes, faces, seen):
		for _ in range(rings):
			near = np.zeros(len(m.vertices), bool)
			near[f[s].ravel()] = True
			s |= near[f].any(1)
		bm = bmesh.new()
		bm.from_mesh(m)
		bm.faces.ensure_lookup_table()
		# After `triangulate`, a face is a loop triangle, in the same order.
		bmesh.ops.delete(bm, geom=[bm.faces[k] for k in np.nonzero(~s)[0]], context='FACES')
		bm.to_mesh(m)
		bm.free()


def shares(meshes, total, weight):
	"""Each mesh's triangles, by its area: small parts keep theirs, the rest divide what is left."""
	counts = np.array([len(faces_of(m)) for m in meshes], 'd')
	want = np.array([w * (area_of(m) if len(m.polygons) else 0) ** .55 for m, w in zip(meshes, weight)])
	lo, hi = 0., 1e7
	for _ in range(60):
		k = (lo + hi) / 2
		if np.minimum(counts, np.maximum(want * k, 24)).sum() > total:
			hi = k
		else:
			lo = k
	return np.minimum(counts, np.maximum(want * lo, 24)).astype(int)


def image(path, size):
	img = bpy.data.images.load(path)
	img.colorspace_settings.name = 'Non-Color'
	w, h = img.size
	px = np.empty(w * h * 4, 'f')
	img.pixels.foreach_get(px)
	px = px.reshape(h, w, 4)[::-1, :, :3] * 255
	return px, size


def shrunk(px, size):
	"""A box average down to size x size: any ratio, so a 1000 px sheet lands on 512 too."""
	for axis in (0, 1):
		n = px.shape[axis]
		edge = np.linspace(0, n, size + 1)
		total = np.concatenate([np.zeros_like(np.take(px, [0], axis)), np.cumsum(px, axis, dtype='d')], axis)
		lo = np.floor(edge).astype(int)
		frac = (edge - lo).reshape([-1 if a == axis else 1 for a in range(3)])
		cut = np.take(total, lo, axis) * (1 - frac) + np.take(total, np.minimum(lo + 1, n), axis) * frac
		px = np.diff(cut, axis=axis) / (n / size)
	return px


def inside(poly, u, v):
	hit = np.zeros(u.shape, bool)
	for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
		cross = ((y0 > v) != (y1 > v))
		hit ^= cross & (u < (x1 - x0) * (v - y0) / ((y1 - y0) or 1e-9) + x0)
	return hit


def atlas(sheets, size, uvs, path):
	"""Paints the atlas, each sheet's unused texels filled from the nearest paint so no edge bleeds black."""
	out = np.zeros((size, size, 3), 'f')
	for name, (src, left, top, edge) in sheets.items():
		if isinstance(src, tuple):
			out[top:top + edge, left:left + edge] = src
			continue
		px, _ = image(os.path.join(TEX, src), edge)
		if name == 'helmet1':
			h, w = px.shape[:2]
			vv, uu = np.meshgrid((np.arange(h) + .5) / h, (np.arange(w) + .5) / w, indexing='ij')
			m = inside(VISOR, uu, vv)
			lum = px[m].mean(1, keepdims=True) / 130
			px[m] = VISOR_COLOR * np.clip(lum, .45, 1.15)
		tile = shrunk(px, edge)
		used = np.zeros((edge, edge), bool)
		for tri in uvs.get(name, np.zeros((0, 3, 2))):
			p = tri * edge
			x0, y0 = np.maximum(np.floor(p.min(0)).astype(int), 0)
			x1, y1 = np.minimum(np.ceil(p.max(0)).astype(int) + 1, edge)
			if x1 <= x0 or y1 <= y0:
				continue
			gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
			(ax, ay), (bx, by), (cx, cy) = p
			det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
			if abs(det) < 1e-9:
				continue
			a = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / det
			b = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / det
			used[y0:y1, x0:x1] |= (a >= 0) & (b >= 0) & (a + b <= 1)
		# One texel in from an island's edge is clean paint; grow outward from there.
		for _ in range(24):
			grown, count = np.zeros_like(tile), np.zeros((edge, edge, 1), 'f')
			for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
				u = np.roll(used, (dy, dx), (0, 1))
				if dy:
					u[0 if dy > 0 else -1] = False
				else:
					u[:, 0 if dx > 0 else -1] = False
				grown += np.roll(tile, (dy, dx), (0, 1)) * u[..., None]
				count += u[..., None]
			new = ~used & (count[..., 0] > 0)
			tile[new] = grown[new] / count[new]
			used |= new
		out[top:top + edge, left:left + edge] = tile
	img = bpy.data.images.new('atlas', size, size, alpha=False)
	img.colorspace_settings.name = 'Non-Color'
	rgba = np.ones((size, size, 4), 'f')
	rgba[..., :3] = np.clip(out, 0, 255)[::-1] / 255
	img.pixels.foreach_set(rgba.ravel())
	img.filepath_raw = path
	img.file_format = 'PNG'
	img.save()
	with open(path, 'rb') as f:
		return f.read()


def corners(me, sheet_of, sheets, size, angle=40):
	"""Unshared corners: position, normal, atlas uv and mesh vertex of each, and each sheet's own uvs."""
	me.set_sharp_from_angle(angle=math.radians(angle))
	me.calc_loop_triangles()
	tris = me.loop_triangles
	loops = np.empty(len(tris) * 3, 'i')
	tris.foreach_get('loops', loops)
	mats = np.empty(len(tris), 'i')
	tris.foreach_get('material_index', mats)
	vi = np.empty(len(me.loops), 'i')
	me.loops.foreach_get('vertex_index', vi)
	nrm = np.empty(len(me.loops) * 3, 'f')
	me.corner_normals.foreach_get('vector', nrm)
	uv = np.empty(len(me.loops) * 2, 'f')
	me.uv_layers[0].data.foreach_get('uv', uv)
	uv = uv.reshape(-1, 2)[loops].reshape(-1, 3, 2).astype('d')
	# A body's sheets are laid out side by side, one to a unit square.
	uv -= np.floor(uv.mean(1, keepdims=True))
	uv = np.clip(uv, 0, 1)
	uv[..., 1] = 1 - uv[..., 1]
	own = {}
	for i, m in enumerate(me.materials):
		pick = mats == i
		if not pick.any():
			continue
		name = sheet_of(m)
		_, left, top, edge = sheets[name]
		own[name] = uv[pick]
		uv[pick] = (uv[pick] * (edge - 2) + 1 + np.array([left, top])) / size
	return verts_of(me)[vi[loops]], nrm.reshape(-1, 3)[loops], uv.reshape(-1, 2), vi[loops], own


class Surface:
	"""A part as the maker shaped it: its triangles, and the normal at each of their corners."""

	def __init__(self, me, angle=40):
		me.set_sharp_from_angle(angle=math.radians(angle))
		me.calc_loop_triangles()
		loops = np.empty(len(me.loop_triangles) * 3, 'i')
		me.loop_triangles.foreach_get('loops', loops)
		nrm = np.empty(len(me.loops) * 3, 'f')
		me.corner_normals.foreach_get('vector', nrm)
		self.normals = nrm.reshape(-1, 3)[loops].reshape(-1, 3, 3).astype('d')
		self.points = verts_of(me)[faces_of(me)]
		self.tree = BVHTree.FromPolygons(verts_of(me).tolist(), faces_of(me).tolist(), all_triangles=True)

	def normal(self, p, facing, near=.006):
		"""The surface's normal nearest `p`, on the side that looks the way `facing` does; None where none does."""
		hit = self.tree.find_nearest(Vector(p))
		if hit[0] is None:
			return None
		best, score = None, .5
		for co, n, k, d in self.tree.find_nearest_range(Vector(p), hit[3] + near):
			s = n.dot(Vector(facing)) - 20 * (d - hit[3])
			if s > score:
				best, score = (co, k), s
		if best is None:
			return None
		a, b, c = self.points[best[1]]
		q = np.array(best[0])
		area = np.array([np.linalg.norm(np.cross(c - b, q - b)), np.linalg.norm(np.cross(a - c, q - c)), np.linalg.norm(np.cross(b - a, q - a))])
		n = area @ self.normals[best[1]]
		size = np.linalg.norm(n)
		return n / size if size > 1e-9 else None


def smoothed(pos, nrm, vi, surface, together=.9):
	"""
	Each corner's normal off `surface`. Corners of one vertex that come out
	nearly alike share one, so the vertex is not split for nothing.
	"""
	faces = pos.reshape(-1, 3, 3)
	flat = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
	flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-12)
	out = nrm.astype('d').copy()
	kinds = {}
	for i, p in enumerate(pos):
		n = surface.normal(p, flat[i // 3])
		if n is not None:
			out[i] = n
		for kind in kinds.setdefault(vi[i], []):
			mean = kind[0] / np.linalg.norm(kind[0])
			if mean @ out[i] > together:
				kind[0] += out[i]
				kind[1].append(i)
				break
		else:
			kinds[vi[i]].append([out[i].copy(), [i]])
	for ks in kinds.values():
		for total, who in ks:
			out[who] = total / np.linalg.norm(total)
	return out


def quat(m):
	from mathutils import Matrix
	q = Matrix(m[:3, :3].tolist()).to_quaternion().normalized()
	return np.array([q.x, q.y, q.z, q.w])


def write_glb(path, name, mesh, joints, tracks, png):
	"""
	One skinned mesh. `joints`: (name, parent or None, its rest in the world);
	`tracks`: name -> its place in its parent, a 4x4 a key.
	"""
	blob, views, accessors = bytearray(), [], []

	def add(a, kind, comp, target=None, bounds=False, normalized=False):
		while len(blob) % 4:
			blob.append(0)
		view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes}
		if target:
			view['target'] = target
		blob.extend(a.tobytes())
		views.append(view)
		acc = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': kind}
		if bounds:
			b = a.reshape(len(a), -1)
			acc['min'], acc['max'] = b.min(0).tolist(), b.max(0).tolist()
		if normalized:
			acc['normalized'] = True
		accessors.append(acc)
		return len(accessors) - 1

	pos, nrm, uv, ji, wt = mesh
	rows = np.concatenate([np.round(pos, 6), np.round(nrm, 3), np.round(uv, 6), ji, np.round(wt, 4)], 1)
	_, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
	index = index.ravel()
	tri = index.reshape(-1, 3)
	index = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])].ravel()
	nrm = nrm[first] / np.maximum(np.linalg.norm(nrm[first], axis=1, keepdims=True), 1e-9)
	attributes = {
		'POSITION': add(pos[first].astype('<f4'), 'VEC3', 5126, 34962, True),
		'NORMAL': add(nrm.astype('<f4'), 'VEC3', 5126, 34962),
		'TEXCOORD_0': add(uv[first].astype('<f4'), 'VEC2', 5126, 34962),
		'JOINTS_0': add(ji[first].astype('u1'), 'VEC4', 5121, 34962),
		'WEIGHTS_0': add(wt[first].astype('<f4'), 'VEC4', 5126, 34962),
	}
	indices = add(index.astype('<u2' if len(first) < 65535 else '<u4'), 'SCALAR', 5123 if len(first) < 65535 else 5125, 34963)
	ids = {j[0]: i + 2 for i, j in enumerate(joints)}
	rest = {j[0]: j[2] for j in joints}
	nodes = [{'name': name, 'children': [1] + [ids[j[0]] for j in joints if j[1] is None]},
		{'name': name + ' mesh', 'mesh': 0, 'skin': 0}]
	for n, parent, world in joints:
		local = np.linalg.inv(rest[parent]) @ world if parent else world
		node = {'name': n, 'translation': np.round(local[:3, 3], 6).tolist(), 'rotation': np.round(quat(local), 7).tolist()}
		kids = [ids[j[0]] for j in joints if j[1] == n]
		if kids:
			node['children'] = kids
		nodes.append(node)
	ibm = np.stack([np.linalg.inv(j[2]).T for j in joints]).astype('<f4').reshape(-1, 16)
	skin = {'joints': [ids[j[0]] for j in joints], 'inverseBindMatrices': add(ibm, 'MAT4', 5126)}
	times = add((np.array(FRAMES) / FPS).astype('<f4'), 'SCALAR', 5126, None, True)
	channels, samplers = [], []

	def channel(node, what, a, kind, comp, normalized=False):
		samplers.append({'input': times, 'output': add(a, kind, comp, None, False, normalized)})
		channels.append({'sampler': len(samplers) - 1, 'target': {'node': ids[node], 'path': what}})

	for n, ms in tracks.items():
		t = np.stack([m[:3, 3] for m in ms])
		q = np.stack([quat(m) for m in ms])
		for k in range(1, len(q)):
			if q[k] @ q[k - 1] < 0:
				q[k] = -q[k]
		if np.ptp(t, 0).max() > 1e-4:
			channel(n, 'translation', t.astype('<f4'), 'VEC3', 5126)
		if np.ptp(q, 0).max() > 1e-4:
			channel(n, 'rotation', np.round(q * 32767).astype('<i2'), 'VEC4', 5122, True)
	while len(blob) % 4:
		blob.append(0)
	views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(png)})
	blob.extend(png)
	while len(blob) % 4:
		blob.append(0)
	doc = {
		'asset': {'version': '2.0', 'generator': 'tools/assets/blender/cyclone.py'},
		'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'skins': [skin],
		'meshes': [{'name': name, 'primitives': [{'attributes': attributes, 'indices': indices, 'material': 0}]}],
		'materials': [{'name': name, 'doubleSided': True, 'pbrMetallicRoughness': {
			'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .6}}],
		'textures': [{'source': 0, 'sampler': 0}],
		'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
		'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/png', 'name': name}],
		'animations': [{'name': CLIP, 'channels': channels, 'samplers': samplers}],
		'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
	}
	head = json.dumps(doc, separators=(',', ':')).encode()
	head += b' ' * (-len(head) % 4)
	with open(path, 'wb') as f:
		f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)))
		f.write(struct.pack('<I4s', len(head), b'JSON') + head)
		f.write(struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
	print('cyclone: %s %d triangles, %d joints, %d bytes' % (name, len(index) // 3, len(joints), os.path.getsize(path)))


# ---- read ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=SRC)
objects = {o.name: o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('Icosphere')}
rigid = sorted(n for n, o in objects.items() if not any(m.type == 'ARMATURE' for m in o.modifiers))
arm = next(m.object for m in objects['helmet1'].modifiers if m.type == 'ARMATURE')
place, pose = {n: [] for n in rigid}, {b.name: [] for b in arm.data.bones}
for f in FRAMES:
	scene.frame_set(f)
	for n in rigid:
		place[n].append(np.array(objects[n].matrix_world, 'd'))
	for b in arm.pose.bones:
		pose[b.name].append(np.array(arm.matrix_world @ b.matrix, 'd'))
bind = {b.name: np.array(arm.matrix_world @ b.matrix_local, 'd') for b in arm.data.bones}


def sheet_of(m):
	for node in m.node_tree.nodes:
		if node.type == 'TEX_IMAGE' and node.image and '_Color' in node.image.name:
			return node.image.name.split('_Color')[0]
	return LOST[m.name]


# ---- the bike: its parts where they stand in the first frame ----
from mathutils import Matrix  # noqa: E402

parts = [clean(objects[n], Matrix(place[n][0].tolist())) for n in rigid]
moved = {n: [m @ np.linalg.inv(place[n][0]) for m in place[n]] for n in rigid}
groups = []
for n in rigid:
	d = np.stack(moved[n])
	for g in groups:
		e = np.abs(np.stack(moved[g[0]]) - d)
		if e[:, :3, :3].max() < .004 and e[:, :3, 3].max() < .006:
			g.append(n)
			break
	else:
		groups.append([n])
surfaces = [Surface(m.copy()) for m in parts]
before = sum(len(faces_of(m)) for m in parts)
parts = [decimated(m, max(300, int(len(faces_of(m)) * .45))) for m in parts]
cull(parts, lambda i, p: at(verts_of(parts[i]), moved[rigid[i]][POSES[p]]), 1)
shown = sum(len(faces_of(m)) for m in parts)
# Round things show their corners first; the grips' and lamps' hidden detail matters least.
weight = [1.7 if n.startswith(('Rueda', 'LLantaas')) else 1.25 if n.startswith(('Turbs', 'tanque', 'asiento')) else 1 for n in rigid]
parts = [decimated(m, c) for m, c in zip(parts, shares(parts, BIKE_TRIANGLES, weight))]
print('cyclone: bike %d -> %d shown -> %d, %d groups' % (before, shown, sum(len(faces_of(m)) for m in parts), len(groups)))

# ---- the rider, in the rig's own rest ----
kept = {rig: ours for ours, rig in JOINTS}
parent_of = {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
# Blender's importer re-poses every skinned mesh into a rest it guesses, and here
# it guesses the left arm and leg as they ride. The file's own bind matrices have
# the rider standing straight: read them, and undo what the importer did.
with open(SRC, 'rb') as f:
	raw = f.read()
size = struct.unpack('<I', raw[12:16])[0]
gltf, gbin = json.loads(raw[20:20 + size]), 28 + size
up_node = {c: i for i, n in enumerate(gltf['nodes']) for c in n.get('children', [])}


def floats(i, wide):
	a = gltf['accessors'][i]
	v = gltf['bufferViews'][a['bufferView']]
	return np.frombuffer(raw, '<f4', a['count'] * wide, gbin + v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, wide)


first = [dict(n) for n in gltf['nodes']]
for c in gltf['animations'][0]['channels']:
	path = c['target']['path']
	if path != 'weights':
		out = gltf['animations'][0]['samplers'][c['sampler']]['output']
		first[c['target']['node']][path] = floats(out, 4 if path == 'rotation' else 3)[0]


def first_world(i):
	from mathutils import Quaternion
	n = first[i]
	x, y, z, w = n.get('rotation', (0, 0, 0, 1))
	m = np.array(Matrix.LocRotScale(Vector(n.get('translation', (0, 0, 0))), Quaternion((w, x, y, z)), Vector(n.get('scale', (1, 1, 1)))), 'd')
	return first_world(up_node[i]) @ m if i in up_node else m


guessed, listed = dict(bind), {}
for s in gltf['skins']:
	for j, m in zip(s['joints'], floats(s['inverseBindMatrices'], 16)):
		listed.setdefault(gltf['nodes'][j]['name'], (j, np.linalg.inv(m.reshape(4, 4).T.astype('d'))))
Y_UP = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])
# Blender turns each bone about itself: how, from the first frame, the same in both.
true = {b: m @ np.linalg.inv(Y_UP @ first_world(j)) @ pose[b][0] for b, (j, m) in listed.items() if b in pose}
settle = bind['CC_Base_Hip'] @ np.linalg.inv(true['CC_Base_Hip'])
true = {b: settle @ m for b, m in true.items()}
bind.update(true)
# A joint no skin lists rests by one that is listed and rides on it, or by its parent.
for _, rig in JOINTS:
	if rig not in true:
		rider = next((b for b in (rig + 'Twist01', rig + 'Twist02', rig + 'ShareBone', parent_of[rig]) if b in true))
		bind[rig] = bind[rider] @ np.linalg.inv(pose[rider][0]) @ pose[rig][0]
		print('cyclone: %s rests by %s' % (rig, rider))


def joint_of(bone):
	while bone and bone not in kept:
		bone = parent_of[bone]
	return bone or 'CC_Base_Hip'


rider_names = BODY + [SUIT]
inv_arm = arm.matrix_world.inverted()
suits, vgroups = [], []
for n in rider_names:
	o = objects[n]
	suits.append(clean(o, o.matrix_world.copy(), SUIT_KEEP if n == SUIT else None))
	vgroups.append([g.name for g in o.vertex_groups])


def weights_of(me, names):
	w = np.zeros((len(me.vertices), len(names)))
	for v in me.vertices:
		for g in v.groups:
			w[v.index, g.group] = g.weight
	s = w.sum(1, keepdims=True)
	return w / np.where(s > 0, s, 1)


def skinned(v, w, names, mats):
	out = np.zeros_like(v)
	for k, b in enumerate(names):
		if w[:, k].any():
			out += w[:, k:k + 1] * at(v, mats[b])
	return out


for me, names in zip(suits, vgroups):
	w = weights_of(me, names)
	m = np.zeros((len(w), 4, 4))
	for k, b in enumerate(names):
		if w[:, k].any():
			m += w[:, k, None, None] * (guessed[b] @ np.linalg.inv(true[b]))
	v = np.c_[verts_of(me), np.ones(len(w))]
	me.vertices.foreach_set('co', np.linalg.solve(m, v[..., None])[:, :3, 0].astype('f').ravel())
	me.update()

# Hands closed on the bars, as the first frame holds them: the fingers are not joints.
grip = {}
for b in pose:
	j = joint_of(b)
	grip[b] = pose[b][0] @ np.linalg.inv(bind[b]) if j.endswith('Hand') else None
for i, n in enumerate(rider_names):
	if n not in ('Gloves', SUIT):
		continue
	me, names = suits[i], vgroups[i]
	v, w = verts_of(me), weights_of(me, names)
	mats = {b: (bind[joint_of(b)] @ np.linalg.inv(pose[joint_of(b)][0]) @ grip[b]) if grip.get(b) is not None else np.eye(4)
		for b in names}
	me.vertices.foreach_set('co', skinned(v, w, names, mats).astype('f').ravel())
	me.update()

skin_at = lambda f: {b: pose[joint_of(b)][f] @ np.linalg.inv(bind[joint_of(b)]) for b in pose}
posed_mats = [skin_at(f) for f in POSES] + [{b: np.eye(4) for b in pose}]
rider_before = sum(len(faces_of(m)) for m in suits)
suits = [decimated(m, max(300, int(len(faces_of(m)) * .5)), g) for m, g in zip(suits, vgroups)]
ws = [weights_of(m, g) for m, g in zip(suits, vgroups)]
cull(suits, lambda i, p: skinned(verts_of(suits[i]), ws[i], vgroups[i], posed_mats[p]), 2)
rider_shown = sum(len(faces_of(m)) for m in suits)
rweight = [{'helmet1': 2.6, 'Chest': 1.7, 'Gloves': 1.7, 'Shoulders': 1.3, 'Ribs': .8, SUIT: .8}.get(n, 1) for n in rider_names]
suits = [decimated(m, c, g) for m, c, g in zip(suits, shares(suits, RIDER_TRIANGLES - 48, rweight), vgroups)]
print('cyclone: rider %d -> %d shown -> %d' % (rider_before, rider_shown, sum(len(faces_of(m)) for m in suits)))
for b in sorted(pose):
	if b not in kept and any(b in g for g in vgroups):
		rel = [np.linalg.inv(pose[joint_of(b)][f] @ np.linalg.inv(bind[joint_of(b)])) @ pose[b][f] @ np.linalg.inv(bind[b]) for f in FRAMES]
		off = max(np.linalg.norm(at(bind[b][:3, 3][None] + .06, r) - bind[b][:3, 3] - .06) for r in rel)
		if off > .02 and not joint_of(b).endswith('Hand'):
			print('cyclone: %s is folded into %s, up to %.3f m off' % (b, kept[joint_of(b)], off))

# ---- one frame for both ----
v0 = np.concatenate([verts_of(m) for m in parts])
lo, hi = v0.min(0), v0.max(0)
# Its middle by its wheels' width, so a launcher or the gun on one side does not push it over.
tyres = np.concatenate([verts_of(parts[rigid.index(n)]) for n in ('Rueda_Front002', 'Rueda_Back002')])
scale = LENGTH / (hi[1] - lo[1])
middle = np.array([(tyres[:, 0].min() + tyres[:, 0].max()) / 2, (lo[1] + hi[1]) / 2, tyres[:, 2].min()])
S = np.diag([scale, scale, scale, 1.])
frame = TO_GLTF @ S @ np.array([[1, 0, 0, -middle[0]], [0, 1, 0, -middle[1]], [0, 0, 1, -middle[2]], [0, 0, 0, 1]])
# How far under the road the change goes, a key at a time, eased so the lift has no step in it.
under = []
rw = [weights_of(m, g) for m, g in zip(suits, vgroups)]
for f in FRAMES:
	low = min(at(verts_of(m), moved[n][f])[:, 2].min() for m, n in zip(parts, rigid))
	mats = skin_at(f)
	low = min([low] + [skinned(verts_of(m), w, g, mats)[:, 2].min() for m, w, g in zip(suits, rw, vgroups)])
	under.append(max(0, middle[2] - low))
under = np.array(under)
lift = np.convolve(np.pad(under, 3, 'edge'), np.array([1, 2, 3, 4, 3, 2, 1]) / 16, 'valid')
lift = np.maximum(lift, under)
print('cyclone: scale %.4f, lifted up to %.3f m, %s' % (scale, lift.max(), np.round(lift[::6], 2).tolist()))
raised = [np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, h], [0, 0, 0, 1.]]) for h in lift]
back = np.linalg.inv(frame)
delta = {n: [frame @ raised[f] @ moved[n][f] @ back for f in FRAMES] for n in rigid}


def spot(p, turn=np.eye(3)):
	m = np.eye(4)
	m[:3, :3], m[:3, 3] = turn, p
	return m


# ---- the bike's joints ----
def centre(names):
	v = at(np.concatenate([verts_of(parts[rigid.index(n)]) for n in names]), frame)
	return (v.min(0) + v.max(0)) / 2


top, foot = [at(np.array([[middle[0], y, z]]), frame)[0] for y, z in FORK]
up = (top - foot) / np.linalg.norm(top - foot)
steer_turn = np.stack([[1, 0, 0], up, np.cross([1, 0, 0], up)], 1)
joints, tracks, joint_for = [('Steer', None, spot(top, steer_turn))], {}, {}
rests = {'Steer': joints[0][2]}
spinning = {n: 'Wheel.' + end for end, (_, ns) in WHEEL.items() for n in ns}


def world_at(j, f, lead):
	return delta[lead][f] @ rests[j]


def add_joint(name, parent, rest, lead, still=False):
	"""A joint that goes where the part `lead` goes. `still`: rides its parent exactly, so no track."""
	joints.append((name, parent, rest))
	rests[name] = rest
	leads[name] = lead
	if still:
		return
	if parent == 'Steer':
		tracks[name] = [np.linalg.inv(rests['Steer']) @ world_at(name, f, lead) for f in FRAMES]
	elif parent:
		tracks[name] = [np.linalg.inv(world_at(parent, f, leads[parent])) @ world_at(name, f, lead) for f in FRAMES]
	else:
		tracks[name] = [world_at(name, f, lead) for f in FRAMES]


leads = {}
for end, (hub, spun) in WHEEL.items():
	axle = centre([spun[1]])
	add_joint('Hub.' + end, 'Steer' if hub in STEERED else None, spot(axle), hub)
	add_joint('Wheel.' + end, 'Hub.' + end, spot(axle), spun[0], still=True)
	joint_for[hub] = 'Hub.' + end
for g in groups:
	split = {}
	for n in g:
		if n in joint_for:
			continue
		split.setdefault(spinning.get(n), []).append(n)
	for wheel, ns in split.items():
		if wheel and any(n in g for n in WHEEL[wheel[6:]][1][:1]):
			for n in ns:
				joint_for[n] = wheel
			continue
		name = 'Part.' + ns[0].replace(' ', '')
		parent = wheel or ('Steer' if any(n in STEERED for n in ns) else None)
		add_joint(name, parent, spot(centre(ns)), ns[0])
		for n in ns:
			joint_for[n] = name
order = {j[0]: i for i, j in enumerate(joints)}
bits, own = [], {}
for n, me, surface in zip(rigid, parts, surfaces):
	p, nr, uv, vi, mine = corners(me, sheet_of, BIKE_SHEETS, BIKE_ATLAS)
	nr = smoothed(p, nr, vi, surface)
	ji = np.zeros((len(p), 4))
	ji[:, 0] = order[joint_for[n]]
	bits.append((at(p, frame), nr @ TO_GLTF[:3, :3].T, uv, ji, np.tile([1., 0, 0, 0], (len(p), 1))))
	for k, t in mine.items():
		own.setdefault(k, []).append(t)
png = atlas(BIKE_SHEETS, BIKE_ATLAS, {k: np.concatenate(t) for k, t in own.items()}, os.path.join(OUT, 'cyclone_atlas.png'))
write_glb(os.path.join(OUT, 'cyclone.glb'), 'Cyclone', [np.concatenate(c) for c in zip(*bits)], joints, tracks, png)

# ---- the rider's joints: its soles on y = 0, its hips over the origin ----
rv = np.concatenate([verts_of(m) for m in suits])
stand = TO_GLTF @ S @ np.array([[1, 0, 0, -bind['CC_Base_Hip'][0, 3]], [0, 1, 0, -bind['CC_Base_Hip'][1, 3]],
	[0, 0, 1, -rv[:, 2].min()], [0, 0, 0, 1]])
rjoints, rtracks, rrest = [], {}, {}
for ours, rig in JOINTS:
	up_rig = parent_of[rig]
	while up_rig and up_rig not in kept:
		up_rig = parent_of[up_rig]
	# Rests square to the world, as the pilot's joints do; the scale is baked in.
	rest = spot((stand @ bind[rig])[:3, 3])
	rrest[rig] = rest
	rjoints.append((ours, kept.get(up_rig), rest))
standing = np.linalg.inv(stand)


def rider_world(rig, f):
	return frame @ raised[f] @ pose[rig][f] @ np.linalg.inv(bind[rig]) @ standing @ rrest[rig]


for (ours, rig), (_, parent, _) in zip(JOINTS, rjoints):
	over = dict(JOINTS).get(parent)
	rtracks[ours] = [(np.linalg.inv(rider_world(over, f)) if over else np.eye(4)) @ rider_world(rig, f) for f in FRAMES]
rorder = {ours: i for i, (ours, _) in enumerate(JOINTS)}
bits, own = [], {}
for n, me, names in zip(rider_names, suits, vgroups):
	p, nr, uv, vi, mine = corners(me, lambda m: m.name, RIDER_SHEETS, RIDER_ATLAS)
	w = weights_of(me, names)
	full = np.zeros((len(w), len(JOINTS)))
	for k, b in enumerate(names):
		full[:, rorder[kept[joint_of(b)]]] += w[:, k]
	best = np.argsort(-full, 1)[:, :4]
	bw = np.take_along_axis(full, best, 1)
	bw[bw < .01] = 0
	bw /= bw.sum(1, keepdims=True)
	best[bw == 0] = 0
	bits.append((at(p, stand), nr @ TO_GLTF[:3, :3].T, uv, best[vi].astype('d'), bw[vi]))
	for k, t in mine.items():
		own.setdefault(k, []).append(t)

# The neck: a plain dark tube from inside the collar to inside the helmet, which it fills.
neck, head = rrest['CC_Base_NeckTwist01'][:3, 3], rrest['CC_Base_Head'][:3, 3]
_, left, top_px, edge = RIDER_SHEETS['Neck']
flat = (np.array([left, top_px]) + edge / 2) / RIDER_ATLAS
SEG = 12
rings = [(neck + [0, -.03, 0], .070, 'neck'), (head + [0, .015, .005], .066, 'head'), (head + [0, .05, .01], .088, 'head')]
tube = []
for k in range(SEG):
	a, b = 2 * math.pi * k / SEG, 2 * math.pi * (k + 1) / SEG
	ring = lambda i, t: (rings[i][0] + np.array([math.sin(t), 0, math.cos(t)]) * rings[i][1], np.array([math.sin(t), 0, math.cos(t)]), rings[i][2])
	for i in (0, 1):
		tube += [ring(i, a), ring(i, b), ring(i + 1, b), ring(i, a), ring(i + 1, b), ring(i + 1, a)]
	cap = lambda t: (ring(2, t)[0], np.array([0, 1., 0]), 'head')
	tube += [cap(a), cap(b), (rings[2][0], np.array([0, 1., 0]), 'head')]
ji = np.zeros((len(tube), 4))
ji[:, 0] = [rorder[t[2]] for t in tube]
bits.append((np.array([t[0] for t in tube]), np.array([t[1] for t in tube]), np.tile(flat, (len(tube), 1)), ji,
	np.tile([1., 0, 0, 0], (len(tube), 1))))
png = atlas(RIDER_SHEETS, RIDER_ATLAS, {k: np.concatenate(t) for k, t in own.items()}, os.path.join(OUT, 'rider_atlas.png'))
write_glb(os.path.join(OUT, 'rider.glb'), 'Rider', [np.concatenate(c) for c in zip(*bits)], rjoints, rtracks, png)
