// Prepares the Earth town's standing ruins (#3405): reads five models from
// EH98's Low Poly Post-Apocalyptic City pack (git-ignored in assets/private/eh98/),
// opens real walk-through gaps matching src/core/earth/ruinPlans.ts, drops flat
// ground slabs and floating decals that would z-fight or block openings, lifts
// every material into the Earth town's sunlit cel palette, and writes the source
// of the sealed `ruins` kit beside them (assets/private/eh98/WornRuins/), one
// glb per ruin and one coarse copy (`<id>.far.glb`).
//
//   npx tsx tools/assets/ruins.ts
//   npx tsx tools/assets/bake-one-kit.ts ruins
//
// Deterministic every run. Taste call (materials): every colour is a guess,
// not yet seen by David (Taste.md).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type Primitive } from '@gltf-transform/core';
import { RUIN_IDS, RUIN_MID_IDS, type RuinId } from '../../src/core/earth/ruinPlans';
import { EH98_PACKS } from './eh98';
import { middling } from './middling';
import { createIO } from './run';

type V3 = [number, number, number];
interface Tri {
	p: [V3, V3, V3];
	mat: string;
	/** Display colour, '#rrggbb'. */
	c: string;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const FILES: Readonly<Record<RuinId, string>> = {
	'ruin-shop': 'buildings/ruin_shop/ruin_shop.glb',
	'ruin-shell': 'buildings/ruin_shell/ruin_shell.glb',
	'ruin-warehouse': 'buildings/ruin_warehouse/ruin_warehouse.glb',
	'ruin-gas': 'landmarks/ruin_gas_station/ruin_gas_station.glb',
	'water-tower': 'landmarks/water_tower/water_tower.glb'
};

/**
 * Sun-bleached, lifted cel colours matching the Earth town's homes (#2912) and
 * sand-and-grass palette: warm sandstone/buff concrete, terracotta brick, faded
 * dusty blue plaster, sage corrugated steel, oxidized rust, weathered cedar and
 * fresh wild foliage (no muddy mid-greys).
 */
const PALETTE: Readonly<Record<string, string>> = {
	Concrete: '#c9bea8',
	ConcreteLight: '#ddd4c0',
	ConcreteDark: '#9e9586',
	ConcreteInner: '#b5aa96',
	PlasterBlue: '#8daec0',
	PlasterWhite: '#dfd7c5',
	Brick: '#b8725a',
	Soot: '#574a42',
	Stain: '#8a8272',
	Corrugated: '#b8b09c',
	CorrugatedGreen: '#7fa194',
	SteelOld: '#8a9496',
	SteelOldDark: '#697275',
	Rebar: '#7a5a48',
	Rust: '#b6724c',
	RustDark: '#8c553b',
	RustLight: '#cc9062',
	WoodDark: '#7c5d46',
	WoodOld: '#a88762',
	WoodGrey: '#a39988',
	Bark: '#7f624c',
	Dirt: '#a89676',
	Rubber: '#595552',
	GlassDirty: '#a4bcc2',
	SignRedFaded: '#c46456',
	SignWhiteFaded: '#e2dac7',
	Leaf: '#628f48',
	LeafDark: '#4d763a',
	LeafYellow: '#b8a252',
	Grass: '#6f964e',
	GrassDry: '#b3a368',
	Moss: '#7c9a52'
};

/** Per-ruin material overrides where the pack reuses one name for a distinct material. */
const OVERRIDES: Readonly<Partial<Record<RuinId, Readonly<Record<string, string>>>>> = {
	// Water tower tank is weathered cedar timber (pack labels it RustLight).
	'water-tower': {
		RustLight: '#be8d5e',
		Rust: '#a46446',
		RustDark: '#7a523e'
	},
	// Brick shell gets a warmer sunlit terracotta and dusty buff mortar/concrete.
	'ruin-shell': {
		Brick: '#b97157',
		ConcreteDark: '#a89e8c'
	}
};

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
	const min: V3 = [Infinity, Infinity, Infinity],
		max: V3 = [-Infinity, -Infinity, -Infinity];
	for (const t of tris)
		for (const v of t.p)
			for (let a = 0; a < 3; a++) {
				min[a] = Math.min(min[a]!, v[a]!);
				max[a] = Math.max(max[a]!, v[a]!);
			}
	return { min, max };
}

function overlaps(b: Bounds, min: V3, max: V3): boolean {
	return (
		b.max[0] > min[0] &&
		b.min[0] < max[0] &&
		b.max[1] > min[1] &&
		b.min[1] < max[1] &&
		b.max[2] > min[2] &&
		b.min[2] < max[2]
	);
}

/** `t` less what lies inside the axis-aligned box [min, max]. */
function sliceOut(t: Tri, min: V3, max: V3): Tri[] {
	const b = boundsOf([t]);
	if (!overlaps(b, min, max)) return [t];
	const out: Tri[] = [];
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
		for (let k = 1; k + 1 < outside.length; k++)
			out.push({ ...t, p: [outside[0]!, outside[k]!, outside[k + 1]!] });
		rest = inside;
	}
	return out.filter((q) => area(q) > 1e-6);
}

function cutBox(tris: readonly Tri[], min: V3, max: V3): Tri[] {
	return tris.flatMap((t) => sliceOut(t, min, max));
}

function shift(t: Tri, dx: number, dy: number, dz: number): Tri {
	return {
		...t,
		p: t.p.map(([x, y, z]): V3 => [x + dx, y + dy, z + dz]) as Tri['p']
	};
}

/** Double-sided flat quad capping a cut jamb or concrete end. */
function quad(a: V3, b: V3, c: V3, d: V3, mat: string, col: string): Tri[] {
	return [
		{ p: [a, b, c], mat, c: col },
		{ p: [a, c, d], mat, c: col },
		{ p: [a, c, b], mat, c: col },
		{ p: [a, d, c], mat, c: col }
	];
}

async function readTris(path: string, id: RuinId): Promise<Tri[]> {
	const io = await createIO();
	const doc = await io.readBinary(new Uint8Array(await readFile(path)));
	const out: Tri[] = [];
	const over = OVERRIDES[id] ?? {};
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION')!;
			const idx = prim.getIndices();
			const n = idx ? idx.getCount() : pos.getCount();
			const at = (k: number): V3 => {
				const v: V3 = [0, 0, 0];
				pos.getElement(idx ? idx.getScalar(k) : k, v);
				return [0, 1, 2].map(
					(a) => m[a]! * v[0] + m[a + 4]! * v[1] + m[a + 8]! * v[2] + m[a + 12]!
				) as V3;
			};
			const mat = prim.getMaterial()?.getName() ?? '';
			const rgb = (prim.getMaterial()?.getBaseColorFactor() ?? [1, 1, 1, 1]).slice(0, 3);
			const fallback = `#${rgb
				.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
				.map((v) => v.toString(16).padStart(2, '0'))
				.join('')}`;
			const c = over[mat] ?? PALETTE[mat] ?? fallback;
			for (let k = 0; k + 2 < n; k += 3) out.push({ p: [at(k), at(k + 1), at(k + 2)], mat, c });
		}
	}
	return out;
}

/** Ensure every triangle lying flat on a ceiling underside (`y ≈ cy`) faces downward (`ny < 0`). */
function ensureCeilingDown(tris: readonly Tri[], cy: number): Tri[] {
	return tris.map((t) => {
		if (t.mat !== 'ConcreteInner') return t;
		const [a, b, c] = t.p;
		const my = (a[1] + b[1] + c[1]) / 3;
		if (Math.abs(my - cy) > 0.05) return t;
		const n = cross(sub(b, a), sub(c, a));
		const len = Math.hypot(...n) || 1;
		if (n[1] / len > 0.8) return { ...t, p: [a, c, b] };
		return t;
	});
}

function prepShop(source: readonly Tri[]): Tri[] {
	// Drop Void roof door plane and distant crumbs outside the ruin's footprint.
	let tris = source.filter((t) => {
		if (t.mat === 'Void') return false;
		const b = boundsOf([t]);
		if (b.max[0] > 8.1 || b.min[2] < -6.85) return false;
		// Drop floating exposed-brick decals placed over open windows and shopfront bays.
		if (t.mat === 'Brick') {
			if (b.min[2] > 3.9 && b.min[0] > -1.35 && b.max[0] < 1.35 && b.max[1] < 2.55) return false;
			if (b.min[0] > 4.9 && b.min[2] > 0.35 && b.max[2] < 3.65 && b.max[1] < 2.2) return false;
			if (b.max[0] < -4.9 && b.min[1] > 0.95 && b.max[1] < 2.5) {
				if ((b.max[2] > -3.0 && b.min[2] < -1.04) || (b.max[2] > 1.04 && b.min[2] < 3.0))
					return false;
			}
			if (b.max[2] < -3.9 && b.min[1] > 0.95 && b.max[1] < 2.5) {
				if ((b.max[0] > -4.15 && b.min[0] < -2.53) || (b.max[0] > -0.8 && b.min[0] < 0.8))
					return false;
			}
		}
		return true;
	});
	// Lift the hanging front sign slightly so it clears both open front bays (y >= 2.40).
	// Shift the interior wooden counter and rear shelf slightly left so the front-right walk-in
	// entrance has a clear 1.6 m corridor straight to the blown-out back-right corner.
	tris = tris.map((t) => {
		const b = boundsOf([t]);
		if (
			(t.mat === 'SignRedFaded' ||
				t.mat === 'SignWhiteFaded' ||
				(t.mat === 'Rust' && b.min[2] > 4.05)) &&
			b.min[2] > 4.0
		)
			return shift(t, 0, 0.72, 0);
		if (
			t.mat === 'WoodDark' &&
			b.min[0] > 1.7 &&
			b.max[0] < 4.3 &&
			b.min[2] > 0.3 &&
			b.max[2] < 1.7
		)
			return shift(t, -1.1, 0, 0);
		if (
			(t.mat === 'SteelOld' || t.mat === 'SteelOldDark') &&
			b.min[0] > 1.0 &&
			b.max[0] < 3.6 &&
			b.min[2] > -2.4 &&
			b.max[2] < -1.1
		)
			return shift(t, -0.8, 0, 0);
		return t;
	});
	// Cut the 35 cm threshold sill in the front-right bay flush to the 0.10 m floor and
	// clip the half-down roller shutter to y >= 2.40 so you walk straight in.
	tris = cutBox(tris, [2.0, 0.1, 3.7], [4.67, 2.4, 4.12]);
	// Clear any floating brick decals or shards inside every open bay and window so the
	// openings read cleanly as open air.
	tris = cutBox(tris, [-1.32, 0.36, 3.7], [1.32, 2.44, 4.12]);
	tris = cutBox(tris, [-5.08, 1.01, -2.99], [-4.7, 2.44, -1.05]);
	tris = cutBox(tris, [-5.08, 1.01, 1.05], [-4.7, 2.44, 2.99]);
	tris = cutBox(tris, [-4.14, 1.01, -4.08], [-2.54, 2.44, -3.7]);
	tris = cutBox(tris, [-0.79, 1.01, -4.08], [0.79, 2.44, -3.7]);
	tris = cutBox(tris, [4.7, 0.36, 0.41], [5.08, 2.07, 3.59]);
	return ensureCeilingDown(tris, 3.96);
}

function prepShell(source: readonly Tri[]): Tri[] {
	// Trim the two beams sticking past z < -4.65 and clear any loose floor chunks sitting in the
	// front and back doorway landing strips.
	let tris = source.filter((t) => {
		const b = boundsOf([t]);
		if (b.min[2] < -4.65 || b.max[2] > 4.65) return false;
		if (
			b.min[0] > -1.3 &&
			b.max[0] < 1.3 &&
			b.min[1] > 0.08 &&
			b.max[1] < 2.5 &&
			(b.min[2] > 2.2 || b.max[2] < -2.2) &&
			b.max[2] < 4.18 &&
			b.min[2] > -4.18
		)
			return false;
		return true;
	});
	// Cut flush walk-through doorways (-0.72..0.72, y 0.08..2.45) in both front (z1) and back (z0),
	// extending slightly past the front face so overhanging ivy stays off the doorway.
	tris = cutBox(tris, [-0.72, 0.08, 4.18], [0.72, 2.45, 4.78]);
	tris = cutBox(tris, [-0.72, 0.08, -4.65], [0.72, 2.45, -4.18]);
	// Line both doorways' cut jambs cleanly in terracotta brick.
	const brick = OVERRIDES['ruin-shell']!.Brick!;
	for (const [z0, z1] of [
		[4.22, 4.5],
		[-4.5, -4.22]
	] as const) {
		for (const x of [-0.72, 0.72]) {
			tris.push(
				...quad([x, 0.08, z0], [x, 0.08, z1], [x, 2.45, z1], [x, 2.45, z0], 'Brick', brick)
			);
		}
	}
	return tris;
}

function prepWarehouse(source: readonly Tri[]): Tri[] {
	// Slide the front sliding door (Rust + RustDark slats at x -5.85..-1.91, z 6.53..6.64) left
	// onto its open track beside the bay, leaving the 4 x 4.5 m front loading bay wide open.
	let tris = source.map((t) => {
		const b = boundsOf([t]);
		if (
			(t.mat === 'Rust' || t.mat === 'RustDark') &&
			b.min[2] > 6.52 &&
			b.max[2] < 6.66 &&
			b.min[0] > -5.9 &&
			b.max[0] < -1.85
		)
			return shift(t, -3.9, 0, 0.03);
		return t;
	});
	// Breach the back wall between portal columns x = 2..6 (y 0.06..4.20) so it is walk-through.
	tris = cutBox(tris, [2.0, 0.06, -6.65], [6.0, 4.2, -6.15]);
	// Cap the two cut concrete dado ends cleanly.
	const concrete = PALETTE.ConcreteDark!;
	for (const x of [2.0, 6.0]) {
		tris.push(
			...quad(
				[x, 0.06, -6.5],
				[x, 0.06, -6.22],
				[x, 1.7, -6.22],
				[x, 1.7, -6.5],
				'ConcreteDark',
				concrete
			)
		);
	}
	return tris;
}

function prepGasStation(source: readonly Tri[]): Tri[] {
	// Drop the flat 4 cm outer asphalt slab (prevents z-fighting on the town ground) and Void quads.
	let tris = source.filter((t) => t.mat !== 'Asphalt' && t.mat !== 'Void');
	// Trim the 35 cm thresholds flush to the 0.10 m floor on both walk-in shop doorways
	// (front-left x -3.22..-1.40, right z -10.22..-8.25) and clear floating brick decals and
	// dangling ivy leaves in every open shop bay and window.
	tris = cutBox(tris, [-3.22, 0.1, -5.82], [-1.4, 2.89, -5.15]);
	tris = cutBox(tris, [-0.92, 0.36, -5.82], [0.92, 2.89, -5.42]);
	tris = cutBox(tris, [3.2, 0.1, -10.22], [3.56, 2.89, -8.25]);
	// Open back and left windows clear of floating decals.
	tris = cutBox(tris, [-2.88, 1.01, -10.55], [-1.79, 2.44, -10.2]);
	tris = cutBox(tris, [1.79, 1.01, -10.55], [2.88, 2.44, -10.2]);
	tris = cutBox(tris, [-3.55, 1.01, -9.83], [-3.2, 2.44, -8.67]);
	tris = cutBox(tris, [-3.55, 1.01, -7.33], [-3.2, 2.44, -6.17]);
	return ensureCeilingDown(tris, 3.16);
}

function prepWaterTower(source: readonly Tri[]): Tri[] {
	return source.filter((t) => t.mat !== 'Void');
}

const PREP: Readonly<Record<RuinId, (tris: readonly Tri[]) => Tri[]>> = {
	'ruin-shop': prepShop,
	'ruin-shell': prepShell,
	'ruin-warehouse': prepWarehouse,
	'ruin-gas': prepGasStation,
	'water-tower': prepWaterTower
};

const SMALL_MAT = /^(Grass|GrassDry|Leaf|LeafDark|LeafYellow|Moss|Rebar|Stain|Soot|GlassDirty)$/;

/** Coarse copy for distant draw (`180 m` to `1400 m`): structural silhouette only, no grass, leaves or tiny ribs. */
function coarse(id: RuinId, tris: readonly Tri[]): Tri[] {
	const minArea = id === 'water-tower' ? 0.05 : 0.18;
	return tris.filter((t) => {
		if (SMALL_MAT.test(t.mat)) return false;
		const b = boundsOf([t]);
		const dx = b.max[0] - b.min[0],
			dy = b.max[1] - b.min[1],
			dz = b.max[2] - b.min[2];
		// Skip narrow corrugation ribs on the warehouse walls for its distant stand-in.
		if (id === 'ruin-warehouse' && area(t) < 0.35 && Math.min(dx, dy, dz) < 0.08) return false;
		const span = Math.max(dx, dy, dz);
		return area(t) >= minArea || span >= 2.2;
	});
}

function write(name: string, tris: readonly Tri[]): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const mesh = doc.createMesh(name);
	const by = new Map<string, Tri[]>();
	for (const t of tris) by.set(t.c, [...(by.get(t.c) ?? []), t]);
	for (const [c, list] of by) {
		const linear = [1, 3, 5]
			.map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
			.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
		const mat = doc
			.createMaterial(`Ruin_${c.slice(1)}`)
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

async function main() {
	const out = join(ROOT, EH98_PACKS.wornRuins);
	await mkdir(out, { recursive: true });
	const io = await createIO();
	const only = process.argv.slice(2);
	for (const id of RUIN_IDS) {
		if (only.length && !only.includes(id)) continue;
		const source = await readTris(join(ROOT, EH98_PACKS.ruins, FILES[id]), id);
		const worn = PREP[id](source);
		const far = coarse(id, worn);
		await writeFile(join(out, `${id}.glb`), await io.writeBinary(write(id, worn)));
		await writeFile(join(out, `${id}.far.glb`), await io.writeBinary(write(`${id}.far`, far)));
		if (RUIN_MID_IDS.includes(id)) {
			const mid = middling(worn, { thick: 0.15, least: 0.045 });
			await writeFile(join(out, `${id}.mid.glb`), await io.writeBinary(write(`${id}.mid`, mid)));
			console.log(`${id}.mid: ${mid.length} tris`);
		}
		const b = boundsOf(worn);
		console.log(
			`${id}: ${source.length} tris in, ${worn.length} out, ${far.length} far | x:[${b.min[0].toFixed(2)},${b.max[0].toFixed(2)}] y:[${b.min[1].toFixed(2)},${b.max[1].toFixed(2)}] z:[${b.min[2].toFixed(2)},${b.max[2].toFixed(2)}]`
		);
	}
}
await main();
