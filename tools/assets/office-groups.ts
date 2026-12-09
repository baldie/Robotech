// Reads the office pack's own Group arrangements (#356) and writes them as
// data: src/core/city/officeGroups.ts. Run by hand when the pack changes:
//
//   npx tsx tools/assets/office-groups.ts <pack folder holding Group/ and Prop/>
//
// The pack is David's, git-ignored (assets/private.md), so this never copies
// or commits it. Only the derived numbers are written: per template its
// footprint, and per piece the baked kit item it is, its offset, height and yaw.
// No geometry. A piece is matched to a kit item by its vertex count and size
// against the item's source prop; a piece with no kit item is reported and left out.
import { Document, NodeIO, type Node } from '@gltf-transform/core';
import { writeFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KITS } from './kits';

type V3 = [number, number, number];

interface Stats {
	verts: number;
	min: V3;
	max: V3;
}

const QUIET = { debug() {}, info() {}, warn() {}, error() {} };

function mul(a: number[], b: number[]): number[] {
	const o = new Array<number>(16).fill(0);
	for (let c = 0; c < 4; c++)
		for (let r = 0; r < 4; r++)
			for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
	return o;
}
const apply = (m: number[], p: V3): V3 => [
	m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
	m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
	m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!
];
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Vertex count and bounds of a node's meshes in its own frame (its own transform left off). */
function statsOf(root: Node, only?: ReadonlySet<string>): Stats {
	const s: Stats = {
		verts: 0,
		min: [Infinity, Infinity, Infinity],
		max: [-Infinity, -Infinity, -Infinity]
	};
	const visit = (n: Node, m: number[], isRoot: boolean) => {
		const here = isRoot ? m : mul(m, n.getMatrix());
		const mesh = n.getMesh();
		if (mesh && (!only || only.has(n.getName())))
			for (const prim of mesh.listPrimitives()) {
				const pos = prim.getAttribute('POSITION');
				if (!pos) continue;
				s.verts += pos.getCount();
				const v: number[] = [0, 0, 0];
				for (let i = 0; i < pos.getCount(); i++) {
					pos.getElement(i, v);
					const p = apply(here, v as V3);
					for (let k = 0; k < 3; k++) {
						s.min[k] = Math.min(s.min[k]!, p[k]!);
						s.max[k] = Math.max(s.max[k]!, p[k]!);
					}
				}
			}
		for (const c of n.listChildren()) visit(c, here, false);
	};
	visit(root, IDENT, true);
	return s;
}

const size = (s: Stats): V3 => [s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]];
const r3 = (n: number) => Math.round(n * 1000) / 1000 + 0;

export interface GroupPiece {
	readonly item: string;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly scale?: number;
}
export interface GroupTemplate {
	readonly name: string;
	/** Footprint in the template's frame (x right, z front), from the pieces' meshes. */
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly pieces: readonly GroupPiece[];
}

/** The kit items a Group piece can be, by its name in the pack. */
function familyOf(name: string): string[] | null {
	const n = name
		.toLowerCase()
		.replace(/[ _]?\d+( \d+)?$/, '')
		.trim();
	const table: Record<string, string[]> = {
		desk: ['desk', 'desk-wide', 'desk-booth', 'desk-corner'],
		shelf: ['shelf'],
		'desk pad': ['pad'],
		'desk stand': ['desk-stand'],
		chair: ['chair', 'chair-blue', 'chair-red', 'chair-plain', 'chair-stack'],
		cabinet: ['cabinet-low', 'cabinet-mid', 'cabinet-tall'],
		books: ['books', 'books-stack', 'files'],
		'file book': ['file', 'files'],
		'file books': ['files'],
		keyboard: ['keyboard'],
		keyboad: ['keyboard'],
		keyboar: ['keyboard'],
		monitor: ['monitor'],
		mouse: ['mouse'],
		notebook: ['notebook', 'laptop'],
		telephone: ['phone'],
		'takeout coffee': ['takeaway'],
		cup: ['cup', 'mug'],
		calculator: ['calculator'],
		flower: ['plant', 'flower'],
		sofa: ['armchair', 'armchair-wide', 'armchair-blue', 'armchair-green'],
		table: ['table-low', 'table-high', 'table-square', 'table-long'],
		speaker: ['speaker'],
		drawer: ['pedestal', 'pedestal-drawer']
	};
	return table[n] ?? null;
}

async function main() {
	const pack = resolve(process.argv[2] ?? 'assets/models/Office');
	const io = new NodeIO();
	io.setLogger(QUIET);
	const office = KITS.find((k) => k.id === 'office')!;

	// Each kit item's source stats, from its prop file and the nodes it is cut from.
	const cache = new Map<string, Document>();
	const read = async (file: string) => {
		let d = cache.get(file);
		if (!d) {
			d = await io.read(join(pack, 'Prop', file.replace(/^Prop\//, '')));
			cache.set(file, d);
		}
		return d;
	};
	const candidates: { id: string; stats: Stats }[] = [];
	for (const item of office.items) {
		if (!item.file?.startsWith('Prop/')) continue;
		const doc = await read(item.file);
		const sc = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
		const only = item.nodes ? new Set(item.nodes) : undefined;
		const tops = sc.listChildren();
		const agg: Stats = {
			verts: 0,
			min: [Infinity, Infinity, Infinity],
			max: [-Infinity, -Infinity, -Infinity]
		};
		for (const t of tops) {
			const st = statsOf(t, only);
			if (!st.verts) continue;
			agg.verts += st.verts;
			for (let k = 0; k < 3; k++) {
				agg.min[k] = Math.min(agg.min[k]!, st.min[k]!);
				agg.max[k] = Math.max(agg.max[k]!, st.max[k]!);
			}
		}
		if (agg.verts) candidates.push({ id: item.id, stats: agg });
	}

	const templates: GroupTemplate[] = [];
	const unmapped = new Map<string, number>();
	const loose: string[] = [];
	const files = readdirSync(join(pack, 'Group'))
		.filter((f) => f.endsWith('.glb'))
		.sort();
	for (const f of files) {
		const doc = await io.read(join(pack, 'Group', f));
		const sc = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
		const top = sc.listChildren()[0]!;
		const pieces: GroupPiece[] = [];
		const fp = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
		for (const piece of top.listChildren()) {
			const st = statsOf(piece);
			if (!st.verts) continue;
			const t = piece.getTranslation();
			const q = piece.getRotation();
			// Its heading: where the piece's +z points on the floor (tilt is dropped: a fallen book lies flat).
			const [qx, qy, qz, qw] = q;
			const yaw = r3(Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy)));
			const sc3 = piece.getScale();
			const scale = Math.abs(sc3[0] - sc3[1]) < 0.01 ? r3((sc3[0] + sc3[1]) / 2) : 1;
			// Which kit items make this piece: its family by name, then the closest size.
			// (The Group files' meshes are not the props' vertex for vertex.)
			const sz = size(st);
			const family = familyOf(piece.getName());
			let ids: string[] = [];
			// The Group's mesh can sit a quarter turn off the prop's own (the booth desk).
			let turn = 0;
			if (family?.length === 2 && family[0] === 'pedestal') ids = [...family];
			else if (family) {
				const dist = (c: { stats: Stats }, swap: boolean) => {
					const cs = size(c.stats);
					const a = swap ? [cs[2]!, cs[1]!, cs[0]!] : cs;
					return Math.hypot(...[0, 1, 2].map((k) => (a[k]! - sz[k]!) / Math.max(sz[k]!, 0.1)));
				};
				let best: { id: string; d: number; swap: boolean } | null = null;
				for (const c of candidates.filter((c) => family.includes(c.id)))
					for (const swap of [false, true]) {
						const d = dist(c, swap);
						if (!best || d < best.d - 1e-9) best = { id: c.id, d, swap };
					}
				if (best && best.d < 0.35) {
					ids = [best.id];
					if (best.swap) turn = Math.PI / 2;
				} else if (best)
					loose.push(`${f}: ${piece.getName()} is not like ${best.id} (${best.d.toFixed(2)})`);
			}
			if (ids.length === 0) {
				const base = piece.getName().replace(/[ _]?\d+( \d+)?$/, '');
				unmapped.set(base, (unmapped.get(base) ?? 0) + 1);
				continue;
			}
			for (const id of ids)
				pieces.push({
					item: `office/${id}`,
					x: r3(t[0]),
					y: r3(t[1]),
					z: r3(t[2]),
					yaw: r3(yaw + turn),
					...(scale !== 1 ? { scale } : {})
				});
			// Footprint from the piece's bounds, turned by its yaw, at its place.
			const c = Math.cos(yaw),
				sn = Math.sin(yaw);
			for (const x of [st.min[0], st.max[0]])
				for (const z of [st.min[2], st.max[2]]) {
					const px = t[0] + (c * x + sn * z) * scale;
					const pz = t[2] + (-sn * x + c * z) * scale;
					fp.x0 = Math.min(fp.x0, px);
					fp.x1 = Math.max(fp.x1, px);
					fp.z0 = Math.min(fp.z0, pz);
					fp.z1 = Math.max(fp.z1, pz);
				}
		}
		templates.push({
			name: f.replace(/^Group_/, '').replace(/\.glb$/, ''),
			x0: r3(fp.x0),
			x1: r3(fp.x1),
			z0: r3(fp.z0),
			z1: r3(fp.z1),
			pieces
		});
	}

	const body = `// GENERATED by tools/assets/office-groups.ts (#356): the office pack's own
// Group arrangements as data, no geometry. Each template's pieces are baked
// kit items with their offset, height over the floor and yaw in the template's
// frame (x right, z toward its front). Do not edit by hand.
import type { ItemRef } from './kits';

export interface GroupPiece {
	readonly item: ItemRef;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly scale?: number;
}

export interface GroupTemplate {
	readonly name: string;
	/** Footprint of the pieces' meshes, in the template's frame. */
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly pieces: readonly GroupPiece[];
}

export const OFFICE_GROUPS: readonly GroupTemplate[] = ${JSON.stringify(templates, null, '\t')};
`;
	writeFileSync(resolve('src/core/city/officeGroups.ts'), body);
	console.log(
		`${templates.length} templates, ${templates.reduce((n, t) => n + t.pieces.length, 0)} pieces`
	);
	console.log('unmapped pieces (no kit item):', Object.fromEntries(unmapped));
	if (loose.length) console.log('notes:', loose);
}

void main();
