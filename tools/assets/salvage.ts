// Prepares the Earth town's salvage props and removable parts (#3444): reads
// raw models from David's EH98 packs (git-ignored in assets/private/eh98/) and
// the game's own Alpha Fighter (public/assets/alpha-fighter/picked/alpha.glb),
// builds open/damaged housings and their removable good parts (so every spot
// reads unmistakably full vs emptied), lifts colours into the Earth town's
// sunlit cel palette, and writes assets/private/eh98/SalvageProps/*.glb for
// the sealed `salvage` kit:
//
//   npx tsx tools/assets/salvage.ts
//   npx tsx tools/assets/bake-one-kit.ts salvage
//
// Deterministic every run. Taste call (materials): every colour is a guess,
// not yet seen by David (Taste.md).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, simplifyPrimitive, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import { SALVAGE_ITEMS, type SalvageItem } from '../../src/core/earth/salvageKit';
import { EH98_PACKS } from './eh98';

type V3 = [number, number, number];
interface Tri {
	p: [V3, V3, V3];
	mat: string;
	/** Display hex colour '#rrggbb'. */
	c: string;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, EH98_PACKS.salvage);

// ---- Geometry helpers ----

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const lerp = (a: V3, b: V3, t: number): V3 => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t
];
const area = ({ p: [a, b, c] }: Tri) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;

interface Bounds {
	min: V3;
	max: V3;
}
function boundsOf(tris: readonly Tri[]): Bounds {
	const min: V3 = [Infinity, Infinity, Infinity];
	const max: V3 = [-Infinity, -Infinity, -Infinity];
	for (const t of tris)
		for (const v of t.p)
			for (let a = 0; a < 3; a++) {
				if (v[a]! < min[a]!) min[a] = v[a]!;
				if (v[a]! > max[a]!) max[a] = v[a]!;
			}
	return { min, max };
}

function centerOf(t: Tri): V3 {
	return [
		(t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3,
		(t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3,
		(t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3
	];
}

function mapVerts(tris: readonly Tri[], fn: (v: V3) => V3): Tri[] {
	return tris.map((t) => ({ ...t, p: [fn(t.p[0]), fn(t.p[1]), fn(t.p[2])] }));
}

const shift = (tris: readonly Tri[], dx: number, dy: number, dz: number): Tri[] =>
	mapVerts(tris, ([x, y, z]) => [x + dx, y + dy, z + dz]);

const scale = (tris: readonly Tri[], sx: number, sy = sx, sz = sx): Tri[] =>
	mapVerts(tris, ([x, y, z]) => [x * sx, y * sy, z * sz]);

const rotX = (tris: readonly Tri[], a: number): Tri[] => {
	const c = Math.cos(a),
		s = Math.sin(a);
	return mapVerts(tris, ([x, y, z]) => [x, y * c - z * s, y * s + z * c]);
};

const rotY = (tris: readonly Tri[], a: number): Tri[] => {
	const c = Math.cos(a),
		s = Math.sin(a);
	return mapVerts(tris, ([x, y, z]) => [x * c + z * s, y, -x * s + z * c]);
};

const rotZ = (tris: readonly Tri[], a: number): Tri[] => {
	const c = Math.cos(a),
		s = Math.sin(a);
	return mapVerts(tris, ([x, y, z]) => [x * c - y * s, x * s + y * c, z]);
};

const recolor = (tris: readonly Tri[], map: (t: Tri) => string): Tri[] =>
	tris.map((t) => ({ ...t, c: map(t) }));

/** Clip triangles to the half-space `dot(n, v) >= d`. */
function clipPlane(tris: readonly Tri[], n: V3, d: number): Tri[] {
	const out: Tri[] = [];
	const dist = (v: V3) => v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d;
	for (const t of tris) {
		const ds = t.p.map(dist);
		const kept: V3[] = [];
		for (let i = 0; i < 3; i++) {
			const j = (i + 1) % 3;
			if (ds[i]! >= 0) kept.push(t.p[i]!);
			if (ds[i]! * ds[j]! < 0) kept.push(lerp(t.p[i]!, t.p[j]!, ds[i]! / (ds[i]! - ds[j]!)));
		}
		for (let k = 1; k + 1 < kept.length; k++) {
			const tri: Tri = { ...t, p: [kept[0]!, kept[k]!, kept[k + 1]!] };
			if (area(tri) > 1e-7) out.push(tri);
		}
	}
	return out;
}

/** Remove what lies inside the axis-aligned box `[min, max]`. */
function cutBox(tris: readonly Tri[], min: V3, max: V3): Tri[] {
	const out: Tri[] = [];
	for (const t of tris) {
		const b = boundsOf([t]);
		if (
			b.max[0] <= min[0] ||
			b.min[0] >= max[0] ||
			b.max[1] <= min[1] ||
			b.min[1] >= max[1] ||
			b.max[2] <= min[2] ||
			b.min[2] >= max[2]
		) {
			out.push(t);
			continue;
		}
		let rest: V3[] = [...t.p];
		for (const [a, at, s] of [
			[0, min[0], 1],
			[0, max[0], -1],
			[1, min[1], 1],
			[1, max[1], -1],
			[2, min[2], 1],
			[2, max[2], -1]
		] as const) {
			if (rest.length < 3) break;
			const d = rest.map((v) => (v[a] - at) * s);
			const outside: V3[] = [],
				inside: V3[] = [];
			rest.forEach((v, k) => {
				const n = (k + 1) % rest.length;
				if (d[k]! <= 0) outside.push(v);
				if (d[k]! >= 0) inside.push(v);
				if (d[k]! * d[n]! < 0) {
					const x = lerp(v, rest[n]!, d[k]! / (d[k]! - d[n]!));
					outside.push(x);
					inside.push([...x] as V3);
				}
			});
			for (let k = 1; k + 1 < outside.length; k++) {
				const tri: Tri = { ...t, p: [outside[0]!, outside[k]!, outside[k + 1]!] };
				if (area(tri) > 1e-7) out.push(tri);
			}
			rest = inside;
		}
	}
	return out;
}

// ---- Procedural solid primitives (CCW outward winding) ----

function quad(a: V3, b: V3, c: V3, d: V3, col: string, mat = 'P'): Tri[] {
	return [
		{ p: [a, b, c], mat, c: col },
		{ p: [a, c, d], mat, c: col }
	];
}

function boxMesh(
	cx: number,
	cy: number,
	cz: number,
	w: number,
	h: number,
	d: number,
	col: string
): Tri[] {
	const [x0, x1] = [cx - w / 2, cx + w / 2];
	const [y0, y1] = [cy - h / 2, cy + h / 2];
	const [z0, z1] = [cz - d / 2, cz + d / 2];
	return [
		...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col), // +z
		...quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col), // -z
		...quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col), // +x
		...quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col), // -x
		...quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col), // +y
		...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col) // -y
	];
}

/** Open-front recessed dark cavity: back wall, top, bottom, left, right facing +z. */
function cavityBox(
	cx: number,
	cy: number,
	cz: number,
	w: number,
	h: number,
	d: number,
	col: string,
	thick = 0.025
): Tri[] {
	return [
		...boxMesh(cx, cy, cz - d / 2 + thick / 2, w, h, thick, col), // back
		...boxMesh(cx, cy + h / 2 - thick / 2, cz, w, thick, d, col), // top
		...boxMesh(cx, cy - h / 2 + thick / 2, cz, w, thick, d, col), // bottom
		...boxMesh(cx - w / 2 + thick / 2, cy, cz, thick, h, d, col), // left
		...boxMesh(cx + w / 2 - thick / 2, cy, cz, thick, h, d, col) // right
	];
}

function cylMesh(
	cx: number,
	cy: number,
	cz: number,
	r: number,
	long: number,
	col: string,
	axis: 'x' | 'y' | 'z' = 'y',
	segs = 8
): Tri[] {
	let tris: Tri[] = [];
	const y0 = -long / 2,
		y1 = long / 2;
	for (let i = 0; i < segs; i++) {
		const a0 = (i / segs) * Math.PI * 2;
		const a1 = ((i + 1) / segs) * Math.PI * 2;
		const [x0, z0] = [Math.cos(a0) * r, Math.sin(a0) * r];
		const [x1, z1] = [Math.cos(a1) * r, Math.sin(a1) * r];
		tris.push(
			{
				p: [
					[x0, y0, z0],
					[x1, y0, z1],
					[x1, y1, z1]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[x0, y0, z0],
					[x1, y1, z1],
					[x0, y1, z0]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[0, y1, 0],
					[x0, y1, z0],
					[x1, y1, z1]
				],
				mat: 'P',
				c: col
			},
			{
				p: [
					[0, y0, 0],
					[x1, y0, z1],
					[x0, y0, z0]
				],
				mat: 'P',
				c: col
			}
		);
	}
	if (axis === 'x') tris = rotZ(tris, -Math.PI / 2);
	else if (axis === 'z') tris = rotX(tris, Math.PI / 2);
	return shift(tris, cx, cy, cz);
}

/** Deterministic rock boulder centred at (cx, cy, cz). */
function rockMesh(
	cx: number,
	cy: number,
	cz: number,
	rx: number,
	ry: number,
	rz: number,
	seed: number,
	col: string
): Tri[] {
	const pts: V3[] = [];
	const ring = (lat: number, count: number, offset: number) => {
		const y = Math.sin(lat);
		const rr = Math.cos(lat);
		for (let i = 0; i < count; i++) {
			const a = (i / count) * Math.PI * 2 + offset;
			const jitter = 0.78 + 0.38 * Math.abs(Math.sin(seed * 17.3 + i * 5.7 + lat * 11.1));
			pts.push([
				cx + Math.cos(a) * rr * rx * jitter,
				cy + y * ry * jitter,
				cz + Math.sin(a) * rr * rz * jitter
			]);
		}
	};
	pts.push([cx, cy + ry * 0.95, cz]); // 0: top
	ring(0.35, 6, seed * 0.4); // 1..6: upper ring
	ring(-0.45, 6, seed * 0.4 + 0.5); // 7..12: lower ring
	pts.push([cx, cy - ry * 0.7, cz]); // 13: bottom
	const tris: Tri[] = [];
	for (let i = 0; i < 6; i++) {
		const n = (i + 1) % 6;
		tris.push({ p: [pts[0]!, pts[1 + n]!, pts[1 + i]!], mat: 'P', c: col });
		tris.push({ p: [pts[1 + i]!, pts[1 + n]!, pts[7 + n]!], mat: 'P', c: col });
		tris.push({ p: [pts[1 + i]!, pts[7 + n]!, pts[7 + i]!], mat: 'P', c: col });
		tris.push({ p: [pts[13]!, pts[7 + i]!, pts[7 + n]!], mat: 'P', c: col });
	}
	return tris;
}

// ---- Reading and lifting source GLBs ----

/** Lift a linear RGB triple into the Earth town's warm cel palette (never muddy black). */
function liftHex(linear: readonly number[], sat = 0.92, lift = 0.16): string {
	const disp = linear.slice(0, 3).map((v) => {
		const c = Math.min(1, Math.max(0, v));
		return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
	});
	const l = 0.299 * disp[0]! + 0.587 * disp[1]! + 0.114 * disp[2]!;
	const out = disp.map((c) => {
		const s = l + (c - l) * sat;
		return Math.min(1, Math.max(0, s + (1 - s) * lift));
	});
	return (
		'#' +
		out
			.map((v) =>
				Math.round(v * 255)
					.toString(16)
					.padStart(2, '0')
			)
			.join('')
	);
}

const PAL = {
	dark: '#222426',
	cavity: '#1d1f22',
	steel: '#8c949b',
	steelDark: '#5b6269',
	chrome: '#c2c8ce',
	copper: '#c57748',
	brass: '#c9a65a',
	red: '#be4f44',
	blue: '#537ea8',
	yellow: '#cfa648',
	green: '#5c8c5e',
	hose: '#36383c',
	rust: '#a86544',
	rustDark: '#7b4933',
	plaster: '#bfb49f',
	concrete: '#a8a090',
	dirt: '#a69272',
	dirtDark: '#8c795c',
	rockA: '#807a6f',
	rockB: '#6a645b',
	alphaLight: '#93999f',
	alphaMid: '#737980',
	alphaDark: '#4f545a',
	alphaSoot: '#35383d'
} as const;

let cachedIO: NodeIO | null = null;
async function getIO(): Promise<NodeIO> {
	if (!cachedIO) {
		cachedIO = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
	}
	return cachedIO;
}

async function readGlb(
	relPath: string,
	overrides: Readonly<Record<string, string>> = {},
	nodeFilter?: (name: string) => boolean
): Promise<Tri[]> {
	const io = await getIO();
	const doc = await io.readBinary(new Uint8Array(await readFile(join(ROOT, relPath))));
	const out: Tri[] = [];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		if (nodeFilter && !nodeFilter(node.getName())) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION');
			if (!pos) continue;
			const idx = prim.getIndices();
			const n = idx ? idx.getCount() : pos.getCount();
			const at = (k: number): V3 => {
				const v: V3 = [0, 0, 0];
				pos.getElement(idx ? idx.getScalar(k) : k, v);
				return [
					m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2] + m[12]!,
					m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2] + m[13]!,
					m[2]! * v[0] + m[6]! * v[1] + m[10]! * v[2] + m[14]!
				];
			};
			const mat = prim.getMaterial()?.getName() ?? '';
			const factor = prim.getMaterial()?.getBaseColorFactor() ?? [0.7, 0.7, 0.7, 1];
			const c = overrides[mat] ?? liftHex(factor);
			for (let k = 0; k + 2 < n; k += 3) {
				const tri: Tri = { p: [at(k), at(k + 1), at(k + 2)], mat, c };
				if (area(tri) > 1e-8) out.push(tri);
			}
		}
	}
	return out;
}

/** Simplify a triangle list using MeshoptSimplifier while keeping distinct colour buckets. */
async function simplifyTris(tris: readonly Tri[], ratio: number): Promise<Tri[]> {
	await MeshoptSimplifier.ready;
	const doc = trisToDoc('tmp', tris);
	await doc.transform(weld());
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const prim of mesh.listPrimitives()) {
			simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error: 0.04 });
			compactPrimitive(prim);
		}
	}
	const out: Tri[] = [];
	for (const mesh of doc.getRoot().listMeshes()) {
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION');
			const idx = prim.getIndices();
			if (!pos || !idx) continue;
			const mat = prim.getMaterial()?.getName() ?? 'P';
			const col = `#${mat.slice(-6)}`;
			for (let k = 0; k + 2 < idx.getCount(); k += 3) {
				const v = (i: number): V3 => {
					const a: V3 = [0, 0, 0];
					pos.getElement(idx.getScalar(i), a);
					return a;
				};
				const tri: Tri = { p: [v(k), v(k + 1), v(k + 2)], mat, c: col };
				if (area(tri) > 1e-7) out.push(tri);
			}
		}
	}
	return out;
}

function trisToDoc(name: string, tris: readonly Tri[]): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const mesh = doc.createMesh(name);
	const by = new Map<string, Tri[]>();
	for (const t of tris) {
		const list = by.get(t.c);
		if (list) list.push(t);
		else by.set(t.c, [t]);
	}
	for (const [c, list] of by) {
		const linear = [1, 3, 5]
			.map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
			.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
		const mat = doc
			.createMaterial(`Salvage_${c.slice(1)}`)
			.setBaseColorFactor([linear[0]!, linear[1]!, linear[2]!, 1])
			.setRoughnessFactor(1)
			.setMetallicFactor(0);
		const prim: Primitive = doc
			.createPrimitive()
			.setMaterial(mat)
			.setAttribute(
				'POSITION',
				doc
					.createAccessor()
					.setType('VEC3')
					.setArray(new Float32Array(list.flatMap((t) => t.p.flat())))
					.setBuffer(buffer)
			)
			.setIndices(
				doc
					.createAccessor()
					.setType('SCALAR')
					.setArray(new Uint32Array(list.length * 3).map((_, i) => i))
					.setBuffer(buffer)
			);
		mesh.addPrimitive(prim);
	}
	doc.createScene().addChild(doc.createNode(name).setMesh(mesh));
	return doc;
}

// =========================================================================
// 1. Open-hood car overlay + Kitbash engine block
// =========================================================================
// Origin is at the car's front ScrapPart (front bumper edge, bonnet height y = 0, facing +z).
// Everything sits back over the bonnet (z = -0.95..-0.05) so it rides cleanly over every
// River City car's bonnet and keeps the pilot's standing spot in front clear.

async function buildCarHood(): Promise<Tri[]> {
	const out: Tri[] = [];
	// Dark recessed engine-bay frame resting just over the bonnet (z = -0.92..-0.08).
	out.push(...boxMesh(0, 0.015, -0.5, 1.24, 0.03, 0.84, PAL.cavity));
	// Raised dark fender lip walls framing the open bay.
	out.push(...boxMesh(-0.6, 0.06, -0.5, 0.06, 0.09, 0.84, PAL.steelDark));
	out.push(...boxMesh(0.6, 0.06, -0.5, 0.06, 0.09, 0.84, PAL.steelDark));
	out.push(...boxMesh(0, 0.06, -0.9, 1.24, 0.09, 0.06, PAL.steelDark));
	out.push(...boxMesh(0, 0.055, -0.1, 1.24, 0.08, 0.06, PAL.steelDark));
	// Empty mounting rails + disconnected black hose left behind when emptied.
	out.push(...boxMesh(-0.26, 0.04, -0.5, 0.06, 0.03, 0.68, PAL.rustDark));
	out.push(...boxMesh(0.26, 0.04, -0.5, 0.06, 0.03, 0.68, PAL.rustDark));
	out.push(...cylMesh(-0.46, 0.07, -0.45, 0.022, 0.56, PAL.hose, 'z', 6));
	// Raised open hood hinged at z = -0.90, tilted 46° up toward the sky!
	let hood: Tri[] = [
		...boxMesh(0, 0.02, 0.44, 1.32, 0.04, 0.88, '#8a867e'), // outer faded hood skin
		...boxMesh(0, -0.005, 0.44, 1.22, 0.02, 0.78, PAL.steelDark), // dark underside frame
		...boxMesh(-0.42, 0.042, 0.52, 0.34, 0.012, 0.38, PAL.rust) // rust patch on hood
	];
	hood = rotX(hood, -0.82); // hinges up (+y) as z goes forward (+z)
	hood = shift(hood, 0, 0.09, -0.9);
	out.push(...hood);
	// Thin steel prop rod holding the open hood up on the right side.
	let rod = cylMesh(0, 0, 0, 0.012, 0.68, PAL.chrome, 'y', 6);
	rod = rotX(rod, -0.14);
	rod = shift(rod, 0.52, 0.39, -0.26);
	out.push(...rod);
	return out;
}

async function buildEngineBlock(): Promise<Tri[]> {
	const out: Tri[] = [];
	// Kitbash kb_cylinder_cluster (456 tris): scaled into a substantial V-engine cylinder block.
	let cyl = await readGlb(`${EH98_PACKS.kitbash}Greebles/kb_cylinder_cluster.glb`, {
		KB_Base: PAL.steel,
		KB_Dark: PAL.steelDark
	});
	cyl = await simplifyTris(cyl, 0.55);
	cyl = scale(cyl, 2.35, 2.8, 2.35);
	cyl = shift(cyl, 0, 0.14, -0.56);
	out.push(...cyl);
	// Lower engine block + brass/copper exhaust manifolds flanking the cylinder cluster.
	out.push(...boxMesh(0, 0.1, -0.56, 0.52, 0.16, 0.48, PAL.steelDark));
	out.push(...cylMesh(-0.31, 0.24, -0.56, 0.045, 0.44, PAL.copper, 'z', 6));
	out.push(...cylMesh(0.31, 0.24, -0.56, 0.045, 0.44, PAL.copper, 'z', 6));
	out.push(...cylMesh(0, 0.4, -0.56, 0.13, 0.06, PAL.brass, 'y', 8)); // air cleaner cap
	// Kitbash kb_radiator (220 tris): stood upright at the front of the engine bay.
	let rad = await readGlb(`${EH98_PACKS.kitbash}Vents_Exhausts/kb_radiator.glb`, {
		KB_Base: PAL.chrome,
		KB_Dark: PAL.steelDark
	});
	rad = rotX(rad, Math.PI / 2);
	rad = await simplifyTris(rad, 0.55);
	rad = scale(rad, 1.35, 0.85, 0.9);
	rad = shift(rad, 0, 0.22, -0.2);
	out.push(...rad);
	// Battery on the left + red/copper cable to starter.
	out.push(...boxMesh(-0.46, 0.14, -0.28, 0.18, 0.18, 0.22, PAL.dark));
	out.push(...boxMesh(-0.46, 0.24, -0.28, 0.16, 0.025, 0.2, PAL.red));
	out.push(...cylMesh(0.18, 0.3, -0.34, 0.025, 0.34, PAL.hose, 'z', 6));
	return out;
}

// =========================================================================
// 2. Wrecked grey Alpha Fighter poking out of a dirt/rock mound + core
// =========================================================================

async function buildAlphaWreck(): Promise<Tri[]> {
	// Read the game's own Alpha Fighter (MIT, Nico_3D): body + engine nozzles only, no heads.
	const body = await readGlb(
		'public/assets/alpha-fighter/picked/alpha.glb',
		{ AlphaFighterRed: PAL.alphaLight },
		(n) => n === 'AlphaFighter body'
	);
	const engines = await readGlb(
		'public/assets/alpha-fighter/picked/alpha.glb',
		{ AlphaFighterEngines: PAL.alphaSoot },
		(n) => n === 'AlphaFighter engines'
	);
	// Drop landing legs (y < 1.48) and front nose/cockpit (z > -0.35), leaving the back half:
	// swept wing roots, fuselage aft, twin tail fins and twin engine nacelles.
	let aft = [...body, ...engines].filter((t) => {
		const [, cy, cz] = centerOf(t);
		return cy >= 1.46 && cz <= -0.35;
	});
	// Repaint in faded/burnt weathered grey: darker underneath and near the impact cut.
	aft = recolor(aft, (t) => {
		if (t.mat === 'AlphaFighterEngines') return PAL.alphaSoot;
		const [cx, cy, cz] = centerOf(t);
		if (cz > -1.05) return PAL.alphaSoot; // scorched impact edge
		if (cy > 3.65) return PAL.alphaLight; // upper tail fins (sun-faded grey)
		if (Math.abs(cx) > 2.2) return PAL.alphaMid; // swept wing tips
		if (cy < 2.05) return PAL.alphaDark; // belly/underside
		return Math.abs(cx) < 0.7 && cz < -3.6 ? PAL.alphaDark : PAL.alphaLight;
	});
	// Simplify cleanly so the sealed kit stays light while preserving sharp wings & tail fins.
	aft = await simplifyTris(aft, 0.08);
	// Turn so tail/engines face +z (toward the salvage approach) and nose points -z into the dirt.
	aft = shift(aft, 0, -2.35, 2.0);
	aft = rotY(aft, Math.PI);
	// Pitch nose down (-z buried into earth) so tail fins & twin engines stick high up at +z/+y,
	// with a 10° crash bank roll.
	aft = rotX(aft, -0.72);
	aft = rotZ(aft, 0.17);
	aft = shift(aft, 0, 1.85, -0.15);
	// Leave out everything buried underground (y < -0.04).
	aft = clipPlane(aft, [0, 1, 0], -0.04);

	// Build a jagged dirt & rock crash impact mound around the buried front half.
	const mound: Tri[] = [];
	// Main displaced dirt mound ridge piled up around the crash entry.
	const dirtClusters: readonly [number, number, number, number, number, number, number, string][] =
		[
			[0, 0.52, -0.45, 2.45, 0.95, 2.2, 1, PAL.dirt],
			[-1.4, 0.38, -0.75, 1.65, 0.75, 1.55, 2, PAL.dirtDark],
			[1.45, 0.38, -0.75, 1.65, 0.75, 1.55, 3, PAL.dirtDark],
			[0.15, 0.32, 1.05, 1.95, 0.62, 1.35, 4, PAL.dirt],
			[0, 0.22, -2.05, 2.15, 0.48, 1.25, 7, PAL.dirtDark]
		];
	for (const [x, y, z, rx, ry, rz, s, c] of dirtClusters) {
		mound.push(...clipPlane(rockMesh(x, y, z, rx, ry, rz, s, c), [0, 1, 0], 0));
	}
	// Angular rocks jutting out of the dirt mound.
	const rocks: readonly [number, number, number, number, number, number, number, string][] = [
		[-1.55, 0.42, 0.35, 0.58, 0.44, 0.52, 11, PAL.rockA],
		[1.52, 0.48, 0.25, 0.62, 0.48, 0.56, 12, PAL.rockB],
		[-0.85, 0.32, 1.52, 0.48, 0.34, 0.44, 13, PAL.rockB],
		[0.92, 0.34, 1.48, 0.52, 0.36, 0.46, 14, PAL.rockA],
		[0.05, 0.55, -1.85, 0.72, 0.48, 0.62, 17, PAL.rockA]
	];
	for (const [x, y, z, rx, ry, rz, s, c] of rocks) {
		mound.push(...clipPlane(rockMesh(x, y, z, rx, ry, rz, s, c), [0, 1, 0], 0));
	}

	// Open aft maintenance/turbine salvage bay mounted at pilot reach on the rear flank (0, 1.15, 2.38).
	const bay: Tri[] = [
		...cavityBox(0, 1.15, 2.22, 0.88, 0.66, 0.36, PAL.cavity, 0.035),
		// Bare scorched mounting brackets inside the empty bay.
		...boxMesh(-0.26, 1.15, 2.12, 0.05, 0.52, 0.14, PAL.alphaDark),
		...boxMesh(0.26, 1.15, 2.12, 0.05, 0.52, 0.14, PAL.alphaDark),
		// Torn-open grey inspection door hinged off to the left.
		...shift(rotY(boxMesh(0.22, 0, 0, 0.46, 0.62, 0.035, PAL.alphaMid), 1.9), -0.44, 1.15, 2.38),
		// Support strut down into the dirt mound so the bay sits solidly on the wreck.
		...boxMesh(0, 0.55, 2.02, 0.72, 0.62, 0.42, PAL.alphaDark)
	];
	return [...aft, ...mound, ...bay];
}

async function buildAlphaCore(): Promise<Tri[]> {
	// Protoculture/turbine core module sitting inside the Alpha's open maintenance bay (origin 0,0,0).
	let cyl = await readGlb(`${EH98_PACKS.kitbash}Greebles/kb_cylinder_cluster.glb`, {
		KB_Base: PAL.chrome,
		KB_Dark: PAL.steelDark
	});
	cyl = rotX(cyl, Math.PI / 2);
	cyl = await simplifyTris(cyl, 0.5);
	cyl = scale(cyl, 2.1, 2.1, 2.4);
	cyl = shift(cyl, 0, 0, -0.06);
	return [
		...cyl,
		// Copper cooling coils & brass power conduits wrapping the core.
		...cylMesh(-0.22, 0, 0.03, 0.045, 0.44, PAL.copper, 'y', 6),
		...cylMesh(0.22, 0, 0.03, 0.045, 0.44, PAL.copper, 'y', 6),
		...cylMesh(0, 0.18, 0.04, 0.035, 0.52, PAL.brass, 'x', 6),
		...cylMesh(0, -0.18, 0.04, 0.035, 0.52, PAL.brass, 'x', 6),
		...boxMesh(0, 0, 0.08, 0.22, 0.16, 0.06, '#5b9ea8') // protoculture core cell block
	];
}

// =========================================================================
// 3. Exposed wiring/pipes on a wall (cut from Sci-Fi Station wall_damaged.glb)
// =========================================================================

async function buildWallHole(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.station}structure/wall_damaged.glb`, {
		SF_Dark: PAL.cavity,
		SF_PanelDark: PAL.steelDark,
		SF_Panel: PAL.plaster,
		SF_PanelLight: PAL.concrete,
		SF_Frame: PAL.steelDark
	});
	// Clip cleanly to the breach cavity (SF_Dark) and jagged torn surround, dropping the wires and outer wall.
	let hole = raw.filter((t) => !/^SF_(Red|Yellow|Blue|Black)$/.test(t.mat));
	hole = clipPlane(hole, [1, 0, 0], -0.78);
	hole = clipPlane(hole, [-1, 0, 0], -1.08);
	hole = clipPlane(hole, [0, 1, 0], 0.96);
	hole = clipPlane(hole, [0, -1, 0], -2.74);
	hole = clipPlane(hole, [0, 0, 1], -0.1);
	hole = clipPlane(hole, [0, 0, -1], -0.34);
	hole = await simplifyTris(hole, 0.45);
	// Center the breach at (0, 0, 0), scaled to a compact wall patch (~0.85 m wide x 0.92 m tall),
	// proud of the wall (+z >= 0.01) so it never z-fights.
	const centred = scale(shift(hole, -0.15, -1.85, 0.06), 0.52, 0.54, 0.35);
	const out: Tri[] = [
		...centred,
		// Clean torn plaster lip & dark recess framing the hole so it blends onto any town wall.
		...boxMesh(0, 0, 0.015, 0.82, 0.88, 0.025, PAL.cavity),
		...boxMesh(-0.42, 0, 0.03, 0.06, 0.92, 0.05, PAL.plaster),
		...boxMesh(0.42, 0, 0.03, 0.06, 0.92, 0.05, PAL.plaster),
		...boxMesh(0, 0.45, 0.03, 0.88, 0.06, 0.05, PAL.plaster),
		...boxMesh(0, -0.45, 0.03, 0.88, 0.06, 0.05, PAL.plaster),
		// Bare broken pipe/conduit stubs left behind when emptied.
		...cylMesh(-0.24, 0.35, 0.04, 0.024, 0.12, PAL.steelDark, 'y', 6),
		...cylMesh(0.08, 0.35, 0.04, 0.024, 0.12, PAL.steelDark, 'y', 6),
		...cylMesh(-0.24, -0.35, 0.04, 0.024, 0.12, PAL.steelDark, 'y', 6),
		...cylMesh(0.08, -0.35, 0.04, 0.024, 0.12, PAL.steelDark, 'y', 6)
	];
	return out;
}

async function buildWallWires(): Promise<Tri[]> {
	// Extract the coloured wires directly from Sci-Fi Station's wall_damaged.glb!
	const raw = await readGlb(`${EH98_PACKS.station}structure/wall_damaged.glb`, {
		SF_Red: PAL.red,
		SF_Yellow: PAL.yellow,
		SF_Blue: PAL.blue,
		SF_Black: PAL.hose
	});
	const wires = raw.filter((t) => /^SF_(Red|Yellow|Blue|Black)$/.test(t.mat));
	const placed = scale(shift(wires, -0.08, -2.1, 0.08), 0.72, 0.72, 0.55);
	// Add a copper junction terminal & brass relay block among the wires.
	return [
		...placed,
		...boxMesh(0.24, -0.14, 0.06, 0.14, 0.22, 0.06, PAL.steel),
		...boxMesh(0.24, -0.14, 0.095, 0.08, 0.12, 0.025, PAL.copper),
		...cylMesh(-0.08, -0.22, 0.07, 0.018, 0.36, PAL.copper, 'x', 6)
	];
}

function buildWallPipes(): Tri[] {
	// Copper & steel vertical pipes + cross manifold + red gate valve inside the torn wall hole.
	return [
		...cylMesh(-0.24, 0, 0.065, 0.032, 0.78, PAL.copper, 'y', 8),
		...cylMesh(-0.05, 0, 0.07, 0.038, 0.78, PAL.steel, 'y', 8),
		...cylMesh(0.14, 0, 0.065, 0.028, 0.78, PAL.copper, 'y', 8),
		...cylMesh(0.04, 0.12, 0.085, 0.03, 0.52, PAL.brass, 'x', 6),
		// Red valve wheel standing proud.
		...cylMesh(-0.05, 0.12, 0.14, 0.095, 0.025, PAL.red, 'z', 8),
		...cylMesh(-0.05, 0.12, 0.11, 0.024, 0.06, PAL.steelDark, 'z', 6),
		...boxMesh(0.26, -0.16, 0.065, 0.1, 0.16, 0.05, PAL.brass)
	];
}

// =========================================================================
// 4. Shallow torn-up floor patch + exposed floor pipes
// =========================================================================
// Lies flat on the floor (facing +y when upright; wait — scrapView pitches `up: true` by -PI/2
// around X, which maps local +z -> world +y! So we author floor-hole & floor-pipes in the same
// facing-+z plane as wall-hole & wall-pipes: thin along +z (0..0.06 m), spread in x/y!).

function buildFloorHole(): Tri[] {
	// Shallow broken-floor trench (~1.05 m x 0.78 m, max 2.5 cm proud so nobody trips).
	return [
		// Dark recessed subfloor trench.
		...boxMesh(0, 0, 0.01, 0.96, 0.68, 0.016, PAL.cavity),
		// Ragged broken concrete/plaster floor edges surrounding the trench.
		...boxMesh(-0.5, 0.02, 0.02, 0.1, 0.74, 0.028, PAL.concrete),
		...boxMesh(0.5, -0.02, 0.02, 0.1, 0.72, 0.028, PAL.concrete),
		...boxMesh(0, 0.37, 0.02, 1.06, 0.1, 0.028, PAL.concrete),
		...boxMesh(0, -0.37, 0.02, 1.04, 0.1, 0.028, PAL.concrete),
		// Small broken slab shards at corners.
		...boxMesh(-0.42, 0.3, 0.026, 0.16, 0.12, 0.022, PAL.plaster),
		...boxMesh(0.4, -0.28, 0.026, 0.18, 0.12, 0.022, PAL.plaster),
		// Bare empty pipe clips left behind when emptied.
		...boxMesh(-0.34, 0.12, 0.024, 0.06, 0.08, 0.022, PAL.steelDark),
		...boxMesh(0.34, 0.12, 0.024, 0.06, 0.08, 0.022, PAL.steelDark),
		...boxMesh(-0.34, -0.14, 0.024, 0.06, 0.08, 0.022, PAL.steelDark),
		...boxMesh(0.34, -0.14, 0.024, 0.06, 0.08, 0.022, PAL.steelDark)
	];
}

function buildFloorPipes(): Tri[] {
	// Exposed copper & steel pipes + brass elbow + red shutoff valve lying in the shallow trench.
	return [
		...cylMesh(0, 0.14, 0.042, 0.036, 0.88, PAL.copper, 'x', 8),
		...cylMesh(0, -0.02, 0.046, 0.042, 0.88, PAL.steel, 'x', 8),
		...cylMesh(0, -0.18, 0.04, 0.03, 0.88, PAL.copper, 'x', 8),
		// Cross tee & brass fittings.
		...cylMesh(0.14, -0.02, 0.052, 0.032, 0.42, PAL.brass, 'y', 6),
		...cylMesh(-0.18, -0.02, 0.072, 0.09, 0.024, PAL.red, 'z', 8)
	];
}

// =========================================================================
// 5. Server rack (Sci-Fi Station server_rack.glb) + removable server blades
// =========================================================================

async function buildServerRack(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.station}props/server_rack.glb`, {
		SF_Frame: PAL.steelDark,
		SF_PanelDark: '#4a5058',
		SF_StatusGreen: '#4f5d52', // power off: dim dead LEDs
		SF_Warning: '#634744',
		SF_ScreenBlue: '#485666'
	});
	// Cut out the mid front bay (y = 0.72..1.58, z > 0.14) so when emptied you see bare brackets!
	const shell = await simplifyTris(cutBox(raw, [-0.34, 0.72, 0.12], [0.34, 1.58, 0.52]), 0.55);
	// Dark recessed interior + bare steel mounting brackets in the open mid bay.
	const bay: Tri[] = [
		...cavityBox(0, 1.15, 0.28, 0.68, 0.84, 0.32, PAL.cavity, 0.025),
		...boxMesh(-0.31, 1.15, 0.38, 0.04, 0.82, 0.08, PAL.steel),
		...boxMesh(0.31, 1.15, 0.38, 0.04, 0.82, 0.08, PAL.steel)
	];
	for (const y of [0.84, 1.04, 1.24, 1.44]) {
		bay.push(...boxMesh(0, y, 0.22, 0.64, 0.02, 0.26, PAL.steelDark));
	}
	return [...shell, ...bay];
}

function buildServerBlades(): Tri[] {
	// Removable server blade modules sitting inside the mid bay (origin at 0, 1.15, 0.44).
	const out: Tri[] = [];
	const rows: readonly [number, number, string][] = [
		[0.28, 0.0, PAL.steel],
		[0.09, 0.1, PAL.chrome], // one blade half-pulled out!
		[-0.1, 0.02, PAL.steel],
		[-0.28, 0.0, PAL.steelDark]
	];
	for (const [y, pull, col] of rows) {
		out.push(...boxMesh(0, y, -0.06 + pull, 0.6, 0.13, 0.26, col));
		// Gold/copper circuit board edge & brushed front handles.
		out.push(...boxMesh(-0.22, y, 0.075 + pull, 0.03, 0.09, 0.025, PAL.brass));
		out.push(...boxMesh(0.22, y, 0.075 + pull, 0.03, 0.09, 0.025, PAL.brass));
		out.push(...boxMesh(0, y - 0.02, 0.074 + pull, 0.32, 0.035, 0.015, PAL.copper));
		out.push(...boxMesh(-0.1, y + 0.03, 0.074 + pull, 0.12, 0.02, 0.015, PAL.green));
	}
	return out;
}

// =========================================================================
// 6. Gas station petrol pumps (City Mega Kit) + open-panel pump guts
// =========================================================================

async function buildFuelPump(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.mega}gas_station/fuel_pump/fuel_pump.glb`, {
		Concrete: PAL.concrete,
		PumpWhite: '#d6d2c6',
		BrandGreen: '#4f7f62',
		BrandDark: '#395244',
		PumpScreen: PAL.dark,
		SteelGas: PAL.steel,
		Hose: PAL.hose,
		PaintWhite: '#d6d2c6'
	});
	// Rotate 180° around Y so its front faces +z.
	return simplifyTris(rotY(raw, Math.PI), 0.38);
}

async function buildFuelPumpOpen(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.mega}gas_station/fuel_pump_single/fuel_pump_single.glb`, {
		Concrete: PAL.concrete,
		PumpWhite: '#d6d2c6',
		BrandGreen: '#4f7f62',
		BrandDark: '#395244',
		PumpScreen: PAL.dark,
		SteelGas: PAL.steel,
		Hose: PAL.hose
	});
	const turned = rotY(raw, Math.PI);
	// Cut out the lower front access panel (x[-0.31, 0.31], y[0.24, 1.08], z[0.08, 0.35]).
	const shell = cutBox(turned, [-0.31, 0.24, 0.08], [0.31, 1.08, 0.36]);
	// Dark interior housing cavity + bare mount rails.
	const bay: Tri[] = [
		...cavityBox(0, 0.66, 0.1, 0.6, 0.82, 0.34, PAL.cavity, 0.025),
		...boxMesh(0, 0.34, 0.06, 0.52, 0.03, 0.24, PAL.steelDark)
	];
	// Detached sheet-metal front cover leaning against the pump's left side!
	let panel = [
		...boxMesh(0, 0, 0, 0.58, 0.78, 0.03, '#d6d2c6'),
		...boxMesh(0, 0.28, 0.018, 0.54, 0.16, 0.012, '#4f7f62')
	];
	panel = rotX(panel, -0.32);
	panel = rotY(panel, -0.55);
	panel = shift(panel, -0.58, 0.38, 0.24);
	return [...shell, ...bay, ...panel];
}

function buildFuelPumpGuts(): Tri[] {
	// Brass metering block, pump motor cylinder & copper fuel lines inside the open pump bay.
	return [
		...cylMesh(-0.08, -0.06, -0.06, 0.11, 0.36, PAL.steel, 'y', 8), // pump motor
		...boxMesh(0.11, 0.08, -0.04, 0.2, 0.24, 0.18, PAL.brass), // brass meter body
		...cylMesh(-0.18, 0.04, -0.02, 0.026, 0.58, PAL.copper, 'y', 6),
		...cylMesh(0.12, -0.18, -0.02, 0.028, 0.32, PAL.copper, 'y', 6),
		...cylMesh(0.02, 0.22, -0.02, 0.026, 0.34, PAL.copper, 'x', 6),
		...cylMesh(0.11, 0.08, 0.06, 0.06, 0.025, PAL.red, 'z', 8) // red shutoff valve
	];
}

// =========================================================================
// 7. Rooftop AC cluster (Utilities & Grime ac_unit.glb) + removable guts
// =========================================================================

async function buildAcGroup(): Promise<Tri[]> {
	const unitFull = await readGlb(
		`${EH98_PACKS.utilities}ducts/ac_unit.glb`,
		{
			UT_White: '#d2cec2',
			UT_BoxDark: '#4f555b',
			UT_DarkGrille: '#34383d',
			UT_PipeTrim: PAL.steel,
			UT_FanBlade: PAL.steelDark,
			UT_Copper: PAL.copper
		},
		(n) => n === 'ac_unit' || n === 'ac_unit_rotor'
	);
	const unitShell = await readGlb(
		`${EH98_PACKS.utilities}ducts/ac_unit.glb`,
		{
			UT_White: '#d2cec2',
			UT_BoxDark: '#4f555b',
			UT_DarkGrille: '#34383d',
			UT_PipeTrim: PAL.steel,
			UT_Copper: PAL.copper
		},
		(n) => n === 'ac_unit'
	);
	// Drop wall-mount brackets underneath (y < 0) so units stand cleanly on roof skid rails.
	const onFeet = (tris: readonly Tri[]) =>
		shift(
			tris.filter((t) => centerOf(t)[1] >= -0.01),
			0,
			0.14,
			-0.21
		);
	const sideUnit = scale(await simplifyTris(onFeet(unitFull), 0.25), 1.35, 1.35, 1.35);
	// Center hero unit: remove its front grille (UT_BoxDark / UT_DarkGrille at z > 0.34) so it is open!
	const openCenter = scale(
		await simplifyTris(
			onFeet(
				unitShell.filter((t) => {
					const [cx, , cz] = centerOf(t);
					if (
						(t.mat === 'UT_BoxDark' || t.mat === 'UT_DarkGrille') &&
						cz > 0.34 &&
						cx > -0.36 &&
						cx < 0.36
					)
						return false;
					return true;
				})
			),
			0.55
		),
		1.35,
		1.35,
		1.35
	);
	const out: Tri[] = [
		// Steel rooftop skid rails under all three units.
		...boxMesh(0, 0.08, -0.2, 4.1, 0.16, 0.14, PAL.steelDark),
		...boxMesh(0, 0.08, 0.2, 4.1, 0.16, 0.14, PAL.steelDark),
		// Three AC condenser units side by side (left intact, center open for salvage, right intact).
		...shift(sideUnit, -1.42, 0, 0),
		...openCenter,
		...shift(sideUnit, 1.42, 0, 0),
		// Dark hollow interior inside the open center unit.
		...cavityBox(0, 0.56, 0.12, 0.94, 0.68, 0.44, PAL.cavity, 0.025),
		// Connecting galvanized rooftop ductwork & copper refrigerant manifold behind the units.
		...boxMesh(0, 0.42, -0.52, 3.6, 0.38, 0.34, PAL.steel),
		...cylMesh(0, 0.72, -0.44, 0.032, 3.4, PAL.copper, 'x', 6),
		// Detached front grille panel leaning on the roof beside the center unit!
		...shift(rotX(boxMesh(0, 0, 0, 0.88, 0.64, 0.03, PAL.steelDark), -0.45), -0.64, 0.28, 0.64)
	];
	return out;
}

async function buildAcGuts(): Promise<Tri[]> {
	// Extract the actual rotor node from Utilities & Grime ac_unit.glb + copper condenser coils!
	let rotor = await readGlb(
		`${EH98_PACKS.utilities}ducts/ac_unit.glb`,
		{ UT_FanBlade: PAL.chrome, UT_PipeTrim: PAL.steel },
		(n) => n === 'ac_unit_rotor'
	);
	rotor = scale(shift(rotor, 0.1, -0.34, -0.36), 1.35, 1.35, 1.35);
	const out: Tri[] = [...rotor];
	// Horizontal copper condenser coil tubes behind the fan.
	for (const y of [-0.22, -0.11, 0, 0.11, 0.22]) {
		out.push(...cylMesh(0.14, y, -0.14, 0.026, 0.66, PAL.copper, 'x', 6));
	}
	// Compressor drum on the right side of the open bay.
	out.push(...cylMesh(0.3, -0.06, -0.08, 0.1, 0.34, PAL.brass, 'y', 8));
	return out;
}

// =========================================================================
// 8. Overturned rusty dumpster + spilled rubbish + removable salvage hardware
// =========================================================================

async function buildDumpsterRusty(): Promise<Tri[]> {
	let dump = await readGlb(`${EH98_PACKS.ruins}debris/dumpster_rusty/dumpster_rusty.glb`, {
		CorrugatedBlue: '#566d84',
		Rust: PAL.rust,
		RustDark: PAL.rustDark,
		Rubber: '#34363a',
		TrashBag: '#3a3d40',
		TrashBagGreen: '#46614d'
	});
	// Tip it over onto its front/side (90° about X so its open top mouth faces +z!), sitting on y = 0.
	dump = await simplifyTris(rotX(dump, Math.PI / 2), 0.7);
	const db = boundsOf(dump);
	dump = shift(dump, 0, -db.min[1], -0.45);
	// Spill Post-Apocalyptic City's trash_bags.glb out on the ground in front of its open mouth!
	let bags = await readGlb(`${EH98_PACKS.ruins}debris/trash_bags/trash_bags.glb`, {
		TrashBag: '#3a3d40',
		TrashBagGreen: '#46614d',
		ClothFaded: '#9a8c76',
		SignWhiteFaded: '#c4bca9',
		WoodGrey: '#928775'
	});
	bags = await simplifyTris(bags, 0.55);
	bags = scale(bags, 0.85, 0.8, 0.85);
	const bb = boundsOf(bags);
	bags = shift(bags, 0.05, -bb.min[1], 1.15);
	return [...dump, ...bags];
}

function buildDumpsterScrap(): Tri[] {
	// Good salvageable motor, copper pipe coil & brass valve sticking out of the spilled rubbish.
	return [
		...cylMesh(0, 0.04, 0, 0.12, 0.36, PAL.steel, 'x', 8),
		...cylMesh(-0.18, 0.02, 0.14, 0.032, 0.46, PAL.copper, 'z', 6),
		...cylMesh(0.18, 0.05, -0.06, 0.036, 0.42, PAL.brass, 'z', 6),
		...boxMesh(0.05, 0.14, 0.08, 0.22, 0.14, 0.18, PAL.copper),
		...cylMesh(0.16, 0.16, 0.18, 0.075, 0.022, PAL.red, 'z', 8)
	];
}

// =========================================================================
// 9. Five extras: lawn mower, field radio table, forklift, air station, scooter
// =========================================================================

async function buildLawnMower(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.suburb}yard/lawn_mower.glb`, {
		SB_Red: PAL.red,
		SB_Black: '#3a3d42',
		SB_Tyre: '#303236',
		SB_Dark: PAL.steelDark
	});
	// Cut a dark engine mount recess on top of the red deck so removing the engine leaves a clear hole.
	const b = boundsOf(raw);
	const base = await simplifyTris(shift(raw, 0, -b.min[1], 0.22), 0.65);
	const trimmed = cutBox(base, [-0.14, 0.32, -0.14], [0.14, 0.56, 0.18]);
	return [...trimmed, ...boxMesh(0, 0.32, 0.02, 0.26, 0.04, 0.28, PAL.cavity)];
}

function buildMowerEngine(): Tri[] {
	// Compact air-cooled engine + brass fuel cap + spark plug sitting on the mower deck.
	return [
		...cylMesh(0, 0.02, 0, 0.12, 0.18, PAL.steel, 'y', 8),
		...cylMesh(0, 0.12, 0, 0.14, 0.04, PAL.chrome, 'y', 8),
		...boxMesh(0.1, 0.04, 0.06, 0.1, 0.1, 0.1, PAL.brass),
		...cylMesh(-0.08, 0.04, 0.08, 0.026, 0.16, PAL.copper, 'z', 6)
	];
}

async function buildRadioTable(): Promise<Tri[]> {
	// ONLY checkpoint/props/field_radio_table.glb from Zombies & Military Checkpoint!
	const raw = await readGlb(`${EH98_PACKS.checkpoint}checkpoint/props/field_radio_table.glb`, {
		CK_OliveDark: '#5b6344',
		CK_DarkMetal: PAL.steelDark,
		CK_Olive: '#6c774d',
		CK_RadioScreen: '#4a6b52',
		CK_Black: '#36383c',
		CK_Paper: '#cfc6ad',
		CK_Red: PAL.red
	});
	// Keep ONLY the table, legs, stool, papers & map (drop the radio unit & antenna above y = 0.76).
	const table = raw.filter((t) => {
		const [, cy] = centerOf(t);
		if (/^CK_(Olive|RadioScreen|Black)$/.test(t.mat) && cy > 0.745) return false;
		return true;
	});
	const b = boundsOf(table);
	return shift(table, 0, -b.min[1], -0.15);
}

async function buildRadioUnit(): Promise<Tri[]> {
	// Extract the actual radio transceiver, screen & whip antenna from field_radio_table.glb!
	const raw = await readGlb(`${EH98_PACKS.checkpoint}checkpoint/props/field_radio_table.glb`, {
		CK_Olive: '#6c774d',
		CK_RadioScreen: '#64a874',
		CK_Black: '#36383c'
	});
	const unit = raw.filter((t) => {
		const [, cy] = centerOf(t);
		return /^CK_(Olive|RadioScreen|Black)$/.test(t.mat) && cy > 0.745;
	});
	// Position relative to mount (0, 0.88, 0.05) -> local y = 0 is 0.88 m over ground.
	return [
		...shift(unit, 0, -0.875, -0.2),
		// Add a bright brass/copper tuning dial & handset cord so the good part pops.
		...cylMesh(-0.18, 0.03, 0.02, 0.03, 0.03, PAL.brass, 'z', 6),
		...cylMesh(-0.08, 0.03, 0.02, 0.03, 0.03, PAL.copper, 'z', 6)
	];
}

async function buildForklift(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.mega}industrial/forklift/forklift.glb`, {
		SafetyYellow: '#cfa138',
		SteelDark: PAL.steelDark,
		Rubber: '#303236'
	});
	// Rotate -90° around Y so forks point +z, counterweight is at -z; drop tyres onto y = 0.
	let turned = rotY(raw, -Math.PI / 2);
	const b = boundsOf(turned);
	turned = shift(turned, 0, -b.min[1], -0.25);
	// Cut open a rear engine/battery service bay at z = -1.35..-0.95, y = 0.72..1.38.
	const shell = await simplifyTris(cutBox(turned, [-0.42, 0.72, -1.45], [0.42, 1.38, -0.92]), 0.6);
	// Dark cavity facing -z (rear counterweight access) + swung-open yellow service hatch!
	const bay = rotY(cavityBox(0, 1.05, 1.06, 0.82, 0.62, 0.34, PAL.cavity, 0.03), Math.PI);
	const door = shift(
		rotY(boxMesh(0.36, 0, 0, 0.74, 0.58, 0.04, '#cfa138'), -1.9),
		-0.42,
		1.05,
		-1.26
	);
	return [...shell, ...bay, ...door];
}

function buildForkliftBattery(): Tri[] {
	// Heavy industrial battery pack & copper busbars sitting in the rear bay (mount faces -z).
	return [
		...boxMesh(0, -0.02, -0.06, 0.64, 0.44, 0.24, PAL.steelDark),
		...boxMesh(-0.18, 0.22, -0.04, 0.16, 0.06, 0.16, PAL.red),
		...boxMesh(0.18, 0.22, -0.04, 0.16, 0.06, 0.16, PAL.blue),
		...cylMesh(0, 0.24, -0.02, 0.026, 0.44, PAL.copper, 'x', 6),
		...cylMesh(0, 0.06, 0.07, 0.03, 0.52, PAL.brass, 'x', 6),
		...cylMesh(0, -0.1, 0.07, 0.03, 0.52, PAL.copper, 'x', 6)
	];
}

async function buildAirStation(): Promise<Tri[]> {
	const raw = (
		await readGlb(`${EH98_PACKS.mega}gas_station/air_station/air_station.glb`, {
			Concrete: PAL.concrete,
			SteelGas: PAL.steel,
			SignBlue: '#4d6f9e',
			Black: '#34363a',
			PaintWhite: '#d8d4c8',
			Hose: PAL.hose
		})
	).map(
		// Mirror X (and reverse winding) so the 3D "AIR" lettering reads forward after kitView's X-mirror.
		(t): Tri => ({
			...t,
			p: [
				[-t.p[0][0], t.p[0][1], t.p[0][2]],
				[-t.p[2][0], t.p[2][1], t.p[2][2]],
				[-t.p[1][0], t.p[1][1], t.p[1][2]]
			]
		})
	);
	// Cut open front panel of the steel pedestal (y = 0.26..1.06, z > 0.02).
	const shell = await simplifyTris(cutBox(raw, [-0.15, 0.26, 0.02], [0.15, 1.06, 0.24]), 0.55);
	const bay = cavityBox(0, 0.66, 0.04, 0.3, 0.78, 0.24, PAL.cavity, 0.02);
	// Detached steel panel leaning on the plinth to the left.
	const cover = shift(
		rotX(rotY(boxMesh(0, 0, 0, 0.3, 0.74, 0.022, PAL.steel), -0.4), -0.35),
		-0.36,
		0.36,
		0.14
	);
	return [...shell, ...bay, ...cover];
}

function buildAirCompressor(): Tri[] {
	// Compressor tank, copper manifold & brass gauge sitting inside the open air-station column.
	return [
		...cylMesh(0, -0.08, -0.06, 0.095, 0.42, PAL.copper, 'y', 8),
		...cylMesh(0, 0.2, -0.05, 0.065, 0.14, PAL.brass, 'z', 8),
		...cylMesh(0.08, 0.04, -0.03, 0.02, 0.46, PAL.chrome, 'y', 6),
		...cylMesh(-0.08, 0.04, -0.03, 0.02, 0.46, PAL.brass, 'y', 6)
	];
}

async function buildScooter(): Promise<Tri[]> {
	const raw = await readGlb(`${EH98_PACKS.japanese}props/scooter.glb`, {
		JS_Rubber: '#303236',
		JS_Steel: PAL.steel,
		JS_PlasticRed: PAL.red,
		JS_Black: '#36383c',
		JS_Lamp: '#dedad0',
		JS_Chrome: PAL.chrome,
		JS_PlasticWhite: '#dcd8cc'
	});
	// Rotate -90° around Y so headlamp faces +z; rear drive casing is at z = -0.58..-0.12.
	let turned = rotY(raw, -Math.PI / 2);
	const b = boundsOf(turned);
	turned = shift(turned, 0, -b.min[1], 0);
	// Cut open the right-rear fairing panel (x > 0.06, y = 0.24..0.64, z = -0.60..-0.12) to expose motor bay.
	const shell = await simplifyTris(cutBox(turned, [0.06, 0.24, -0.6], [0.3, 0.64, -0.12]), 0.65);
	const bay = rotY(cavityBox(0, 0.44, 0.1, 0.42, 0.34, 0.2, PAL.cavity, 0.02), Math.PI / 2);
	return [...shell, ...shift(bay, 0, 0, -0.36)];
}

function buildScooterMotor(): Tri[] {
	// Compact drive motor, copper stator & chrome exhaust pipe inside the open rear fairing.
	return [
		...cylMesh(0, 0, -0.04, 0.095, 0.24, PAL.steel, 'x', 8),
		...cylMesh(-0.08, 0.04, 0.01, 0.055, 0.12, PAL.copper, 'z', 8),
		...cylMesh(0.1, -0.08, 0.02, 0.03, 0.28, PAL.chrome, 'x', 6),
		...boxMesh(0.06, 0.08, -0.02, 0.12, 0.09, 0.09, PAL.brass)
	];
}

// ---- Build all items ----

const BUILDERS: Readonly<Record<SalvageItem, () => Promise<Tri[]> | Tri[]>> = {
	'car-hood': buildCarHood,
	'engine-block': buildEngineBlock,
	'alpha-wreck': buildAlphaWreck,
	'alpha-core': buildAlphaCore,
	'wall-hole': buildWallHole,
	'wall-wires': buildWallWires,
	'wall-pipes': buildWallPipes,
	'floor-hole': buildFloorHole,
	'floor-pipes': buildFloorPipes,
	'server-rack': buildServerRack,
	'server-blades': buildServerBlades,
	'fuel-pump': buildFuelPump,
	'fuel-pump-open': buildFuelPumpOpen,
	'fuel-pump-guts': buildFuelPumpGuts,
	'ac-group': buildAcGroup,
	'ac-guts': buildAcGuts,
	'dumpster-rusty': buildDumpsterRusty,
	'dumpster-scrap': buildDumpsterScrap,
	'lawn-mower': buildLawnMower,
	'mower-engine': buildMowerEngine,
	'radio-table': buildRadioTable,
	'radio-unit': buildRadioUnit,
	forklift: buildForklift,
	'forklift-battery': buildForkliftBattery,
	'air-station': buildAirStation,
	'air-compressor': buildAirCompressor,
	scooter: buildScooter,
	'scooter-motor': buildScooterMotor
};

async function main() {
	await mkdir(OUT, { recursive: true });
	const io = await getIO();
	const only = process.argv.slice(2);
	let totalTris = 0;
	for (const id of SALVAGE_ITEMS) {
		if (only.length && !only.includes(id)) continue;
		const tris = await BUILDERS[id]();
		const doc = trisToDoc(id, tris);
		await writeFile(join(OUT, `${id}.glb`), await io.writeBinary(doc));
		const b = boundsOf(tris);
		totalTris += tris.length;
		console.log(
			`${id.padEnd(18)} ${String(tris.length).padStart(4)} tris | ` +
				`size [${(b.max[0] - b.min[0]).toFixed(2)}, ${(b.max[1] - b.min[1]).toFixed(2)}, ${(b.max[2] - b.min[2]).toFixed(2)}] | ` +
				`y [${b.min[1].toFixed(2)}, ${b.max[1].toFixed(2)}]`
		);
	}
	console.log(`Total: ${totalTris} triangles across ${SALVAGE_ITEMS.length} items.`);
}

await main();
