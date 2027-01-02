// Wears down the Earth town's homes (#2912): reads the Low Poly Suburb pack's
// houses and the post-apocalyptic pack's `ruin_house` (EH98, git-ignored in
// assets/private/eh98/), and writes the source of the sealed `homes` kit beside
// them (assets/private/eh98/WornHomes/), one glb a home and one for its coarse
// copy. Then `npx tsx tools/assets/bake-one-kit.ts homes yards` bakes it.
//
//   npx tsx tools/assets/homes.ts
//
// What it does to each, by its plan (src/core/earth/homePlans.ts):
// - its rooms' insides come out (floors, partitions, stair, kitchen): the game
//   builds those, so what is walked is what is drawn;
// - its paint fades to a colour of its own, streaked, flaked down to the boards;
// - every window is boarded or knocked in, every door is off or hangs open,
//   shutters are gone or swing by a hinge;
// - ivy climbs a wall or two, moss sits on the roof, shingles are off it;
// - a hurt one's roof is cut open, its rafters bare and its broken edge lined.
//
// And the yards' things (the `yards` kit): fences with pickets gone or lying flat, a
// mailbox leaning, a bike on its side, a swing set and a trampoline in long grass.
//
// The same every run. Taste call (materials): every colour and count is a guess,
// not yet seen by David (Taste.md).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type Primitive } from '@gltf-transform/core';
import { seeded } from '../../src/core/breach/random';
import {
	HOME_HOLES,
	HOME_IDS,
	HOME_MID_IDS,
	CAPE_TREE,
	FARMHOUSE_TIN,
	HOME_PLANS,
	kindOf,
	windowFate,
	YARD_IDS,
	type HomeHole,
	type HomeId,
	type HomeKind,
	type HomePlan,
	type HomeSide,
	type YardId
} from '../../src/core/earth/homePlans';
import { EH98_PACKS } from './eh98';
import { middling } from './middling';
import { createIO } from './run';

type V3 = [number, number, number];
interface Tri {
	p: [V3, V3, V3];
	/** The pack's node and material; ours have none. */
	node: string;
	mat: string;
	/** Display colour, '#rrggbb'. */
	c: string;
}
type Rnd = () => number;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: V3, b: V3, t: number): V3 => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t
];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILES: Readonly<Record<HomeKind, string>> = {
	ranch: 'ranch',
	colonial: 'colonial',
	bungalow: 'bungalow',
	cape: 'cape_cod',
	farmhouse: 'farmhouse',
	mobile: 'mobile'
};

/** Each home's paint, trim, roof and door, all years in the sun. */
interface Coat {
	readonly wall: string;
	readonly trim: string;
	readonly roof: string;
	readonly door: string;
	readonly shutter: string;
}
const COATS: Readonly<Record<Exclude<HomeId, 'ruin'>, Coat>> = {
	'ranch-a': coat('#bda77f', '#d3ccb8', '#74594a', '#5f7480', '#5f7480'),
	'ranch-b': coat('#93a98f', '#d6cfb6', '#66615a', '#9a5a48', '#7a5b49'),
	'ranch-hurt': coat('#c08f6e', '#cfc5ae', '#5d4a40', '#6d7a5c', '#5b5148'),
	'colonial-a': coat('#d3cdb9', '#dcd6c4', '#5e656c', '#9c4b40', '#4f6a66'),
	'colonial-b': coat('#cdb26d', '#ddd5bd', '#73594a', '#4e6f74', '#5a6b52'),
	'colonial-hurt': coat('#a9bcc0', '#d8d3c4', '#5b5f68', '#a3673f', '#56606e'),
	'bungalow-a': coat('#8fa878', '#d9cda8', '#7a5847', '#94603a', '#6b5a44'),
	'bungalow-b': coat('#b97a5c', '#dccfae', '#5f6660', '#4f7470', '#6b5a44'),
	'bungalow-hurt': coat('#9fb6ae', '#d5c9a8', '#6d5a4c', '#8a5a44', '#6b5a44'),
	'cape-a': coat('#7f9fb0', '#d8d4c6', '#595f68', '#a24c40', '#46525c'),
	'cape-b': coat('#cbbd92', '#dcd6c2', '#7c5b49', '#567a62', '#6e4f42'),
	'cape-hurt': coat('#a3b18a', '#d6d0bb', '#676259', '#7b5a78', '#58604c'),
	'farmhouse-a': coat('#d0c9b4', '#8b8674', '#5b6b68', '#7c4a3c', '#7c4a3c'),
	'farmhouse-b': coat('#ab5d4c', '#d6cbb0', '#6d6a64', '#4d5f58', '#4d5f58'),
	'farmhouse-hurt': coat('#c6c39c', '#93876c', '#8a5a43', '#56707a', '#56707a'),
	'mobile-a': coat('#c7c6b2', '#d8d3c1', '#8d8f88', '#6f8b8c', '#6f8b8c'),
	'mobile-b': coat('#93b0a4', '#d8d3bd', '#9a7a62', '#b08a4c', '#8a6a4a'),
	'mobile-hurt': coat('#d0b98f', '#d5ccb3', '#8c8a80', '#8c5a4a', '#8c5a4a')
};
function coat(wall: string, trim: string, roof: string, door: string, shutter: string): Coat {
	return { wall, trim, roof, door, shutter };
}

const TIMBER = ['#8d7557', '#7d6a52', '#9a8767', '#86786a'] as const;
const BOARDS = ['#a08a66', '#8e7d63', '#94866f', '#b0986f'] as const;
const IVY = ['#5f8a45', '#4d7539', '#75a052', '#3f6432'] as const;
const MOSS = ['#7d9a4e', '#6a8743'] as const;
const GLASS = '#a9c3c8';
const DARK = '#4a4038';
const CHAR = '#3a322d';
const INSIDE = '#cfc6ae';

const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const hash = (s: string) => {
	let h = 0x2912;
	for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
	return h;
};
/** `c` made `by` lighter (or darker, under 1). */
function shade(c: string, by: number): string {
	return `#${[1, 3, 5]
		.map((i) => Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * by)))
		.map((v) => v.toString(16).padStart(2, '0'))
		.join('')}`;
}
function mix(a: string, b: string, t: number): string {
	return `#${[1, 3, 5]
		.map((i) => parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
		.map((v) => Math.round(v).toString(16).padStart(2, '0'))
		.join('')}`;
}

// ---------------------------------------------------------------- the pack's models

async function readTris(path: string): Promise<Tri[]> {
	const io = await createIO();
	const doc = await io.readBinary(new Uint8Array(await readFile(path)));
	const out: Tri[] = [];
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
			const mat = prim.getMaterial();
			const rgb = (mat?.getBaseColorFactor() ?? [1, 1, 1, 1]).slice(0, 3);
			const c = `#${rgb
				.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
				.map((v) => v.toString(16).padStart(2, '0'))
				.join('')}`;
			for (let k = 0; k + 2 < n; k += 3)
				out.push({
					p: [at(k), at(k + 1), at(k + 2)],
					node: node.getName(),
					mat: mat?.getName() ?? '',
					c
				});
		}
	}
	return out;
}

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

/** The runs of triangles sharing corners, a node and a material. */
function pieces(tris: readonly Tri[]): Tri[][] {
	const parent = tris.map((_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
		return i;
	};
	const seen = new Map<string, number>();
	tris.forEach((t, i) => {
		for (const v of t.p) {
			const k = `${t.node}|${t.mat}|${v.map((x) => Math.round(x * 1000)).join(',')}`;
			const j = seen.get(k);
			if (j === undefined) seen.set(k, i);
			else parent[find(i)] = find(j);
		}
	});
	const groups = new Map<number, Tri[]>();
	tris.forEach((t, i) => {
		const r = find(i);
		const g = groups.get(r);
		if (g) g.push(t);
		else groups.set(r, [t]);
	});
	return [...groups.values()];
}

const area = ({ p: [a, b, c] }: Tri) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
const normal = ({ p: [a, b, c] }: Tri): V3 => unit(cross(sub(b, a), sub(c, a)));

// ---------------------------------------------------------------- our own pieces

class Mesh {
	readonly tris: Tri[] = [];
	tri(a: V3, b: V3, c: V3, col: string, both = false) {
		this.tris.push({ p: [a, b, c], node: '', mat: '', c: col });
		if (both) this.tris.push({ p: [a, c, b], node: '', mat: '', c: col });
	}
	/** A flat polygon, its corners anticlockwise from its front. */
	fan(ps: readonly V3[], col: string, both = false) {
		for (let i = 1; i + 1 < ps.length; i++) this.tri(ps[0]!, ps[i]!, ps[i + 1]!, col, both);
	}
	/** A box of half sizes `h` round `mid`, along the unit axes `ax` (right-handed). */
	box(mid: V3, ax: readonly [V3, V3, V3], h: V3, col: string) {
		const at = (x: number, y: number, z: number): V3 =>
			[0, 1, 2].map(
				(a) => mid[a]! + ax[0][a]! * x * h[0] + ax[1][a]! * y * h[1] + ax[2][a]! * z * h[2]
			) as V3;
		const q = (a: V3, b: V3, c: V3, d: V3) => this.fan([a, b, c, d], col);
		q(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1));
		q(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1));
		q(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1));
		q(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1));
		q(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1));
		q(at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1));
	}
	/** A beam from `a` to `b`, `w` across and `t` deep. */
	beam(a: V3, b: V3, w: number, t: number, col: string) {
		const along = unit(sub(b, a));
		const side = unit(cross(Math.abs(along[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0], along));
		const half = Math.hypot(...sub(b, a)) / 2;
		this.box(lerp(a, b, 0.5), [side, cross(along, side), along], [w / 2, t / 2, half], col);
	}
}

/** A wall's own frame: `u` along it as the plan measures, `y` up, `out` from its face. */
function onWall(plan: HomePlan, side: HomeSide) {
	const { body } = plan;
	const face = body[side];
	const s = side[1] === '1' ? 1 : -1;
	const at = (u: number, y: number, out: number): V3 =>
		side[0] === 'z' ? [u, y, face + s * out] : [face + s * out, y, u];
	// Anticlockwise from outside runs u upward on z1 and x0, down on the others.
	const flip = side === 'z0' || side === 'x1';
	return { at, flip };
}
/** A polygon lying on a wall, its corners (u, y) anticlockwise as u runs right. */
function patch(
	m: Mesh,
	plan: HomePlan,
	side: HomeSide,
	ps: readonly [number, number][],
	out: number,
	c: string
) {
	const { at, flip } = onWall(plan, side);
	const q = ps.map(([u, y]) => at(u, y, out));
	m.fan(flip ? q.reverse() : q, c);
}
/** A plank nailed on a wall, its middle at (u, y), turned `roll`. */
function plank(
	m: Mesh,
	plan: HomePlan,
	side: HomeSide,
	u: number,
	y: number,
	long: number,
	wide: number,
	roll: number,
	out: number,
	c: string,
	thick = 0.03
) {
	const { at } = onWall(plan, side);
	const d = [Math.cos(roll) * (long / 2), Math.sin(roll) * (long / 2)] as const;
	const a = at(u - d[0], y - d[1], out),
		b = at(u + d[0], y + d[1], out);
	const along = unit(sub(b, a));
	const n = sub(at(0, 0, 1), at(0, 0, 0));
	m.box(lerp(a, b, 0.5), [along, cross(n, along), n], [long / 2, wide / 2, thick / 2], c);
}

const overlapsHole = (h: HomeHole, u0: number, u1: number, y0: number, y1: number, by = 0) =>
	h[1] < u1 + by && h[2] > u0 - by && h[3] < y1 + by && h[4] > y0 - by;

/** A window as the years left it. */
function wearWindow(m: Mesh, plan: HomePlan, id: HomeId, w: HomeHole, rnd: Rnd) {
	const [side, u0, u1, y0, y1] = w;
	const wide = u1 - u0,
		tall = y1 - y0;
	const mid = (u0 + u1) / 2;
	if (windowFate(id, w) === 'shut') {
		if (rnd() < 0.3) {
			// One sheet of ply, gone grey.
			plank(
				m,
				plan,
				side,
				mid,
				(y0 + y1) / 2,
				wide + 0.22,
				tall + 0.2,
				range(rnd, -0.03, 0.03),
				0.1,
				pick(rnd, BOARDS)
			);
			return;
		}
		// Behind the planks, dark: no gap to see in by.
		patch(
			m,
			plan,
			side,
			[
				[u0, y0],
				[u1, y0],
				[u1, y1],
				[u0, y1]
			],
			-0.02,
			DARK
		);
		const n = Math.max(3, Math.round(tall / 0.3));
		for (let i = 0; i < n; i++) {
			if (i && rnd() < 0.12) continue;
			const y = y0 + ((i + 0.5) / n) * tall;
			plank(
				m,
				plan,
				side,
				mid + range(rnd, -0.06, 0.06),
				y,
				wide + range(rnd, 0.15, 0.45),
				0.21,
				range(rnd, -0.09, 0.09),
				0.09 + (i % 2) * 0.012,
				pick(rnd, BOARDS)
			);
		}
		return;
	}
	// Splinters round the frame.
	const { at } = onWall(plan, side);
	const shard = (a: [number, number], b: [number, number], c: [number, number]) =>
		m.tri(at(a[0], a[1], -0.1), at(b[0], b[1], -0.1), at(c[0], c[1], -0.1), GLASS, true);
	for (let i = 0; i < 5; i++) {
		const edge = Math.floor(rnd() * 4);
		const s = range(rnd, 0.1, 0.9),
			w2 = range(rnd, 0.1, 0.28),
			deep = range(rnd, 0.15, 0.45);
		if (edge === 0)
			shard(
				[u0 + wide * s, y0],
				[Math.min(u1, u0 + wide * s + w2), y0],
				[u0 + wide * s + w2 * rnd(), y0 + tall * deep]
			);
		else if (edge === 1)
			shard(
				[u0 + wide * s, y1],
				[Math.max(u0, u0 + wide * s - w2), y1],
				[u0 + wide * s, y1 - tall * deep]
			);
		else if (edge === 2)
			shard(
				[u0, y0 + tall * s],
				[u0 + wide * deep, y0 + tall * s],
				[u0, Math.min(y1, y0 + tall * s + w2 * 1.6)]
			);
		else
			shard(
				[u1, y0 + tall * s],
				[u1, Math.min(y1, y0 + tall * s + w2 * 1.6)],
				[u1 - wide * deep, y0 + tall * s]
			);
	}
	// Now and then somebody got one board up.
	if (rnd() < 0.3)
		plank(
			m,
			plan,
			side,
			mid,
			y0 + tall * range(rnd, 0.3, 0.7),
			wide + 0.35,
			0.2,
			range(rnd, -0.3, 0.3),
			0.09,
			pick(rnd, BOARDS)
		);
}

/** The pack's own shutters (#4504), a panel with rails across it each, by the piece. */
const shutterPieces = (source: readonly Tri[]) =>
	pieces(source.filter((t) => /Shutter/.test(t.mat))).map((tris) => ({
		tris,
		...boundsOf(tris)
	}));

/** Shutters either side of a window, the pack's own: both, one, one by its last hinge, or neither. */
function shutters(
	m: Mesh,
	plan: HomePlan,
	w: HomeHole,
	c: string,
	rnd: Rnd,
	pack: ReturnType<typeof shutterPieces>
) {
	const [side, u0, u1, y0, y1] = w;
	const wide = 0.36,
		tall = y1 - y0 + 0.1;
	const [along, off] = side[0] === 'z' ? ([0, 2] as const) : ([2, 0] as const);
	const out = side[1] === '1' ? 1 : -1;
	/** The leaf the pack hung on this side of the window: its panel and rails. */
	const leafAt = (s: number) =>
		pack.filter(({ min, max }) => {
			const u = (min[along] + max[along]) / 2,
				y = (min[1] + max[1]) / 2;
			return (
				Math.abs((min[off] + max[off]) / 2 - plan.body[side]) < 0.2 &&
				y > y0 - 0.1 &&
				y < y1 + 0.1 &&
				(s < 0 ? u < u0 && u > u0 - 0.8 : u > u1 && u < u1 + 0.8)
			);
		});
	for (const s of [-1, 1]) {
		const fate = rnd();
		if (fate < 0.38) continue;
		const hangs = fate < 0.55;
		const u = (s < 0 ? u0 : u1) + s * (0.14 + wide / 2);
		const roll = hangs ? s * range(rnd, 0.14, 0.28) : 0;
		const paint = shade(c, range(rnd, 0.9, 1.08));
		const [toU, toY] = [u + (hangs ? s * 0.1 : 0), (y0 + y1) / 2 - (hangs ? 0.14 : 0)];
		const leaf = leafAt(s);
		if (!leaf.length) {
			plank(m, plan, side, toU, toY, wide, tall, roll, 0.11, paint, 0.05);
			continue;
		}
		const whole = boundsOf(leaf.flatMap((l) => l.tris));
		const [midU, midY] = [
			(whole.min[along] + whole.max[along]) / 2,
			(whole.min[1] + whole.max[1]) / 2
		];
		const back = out > 0 ? whole.min[off] : whole.max[off];
		const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
		for (const t of leaf.flatMap((l) => l.tris).filter((q) => normal(q)[off] * out > -0.9))
			m.tris.push({
				p: t.p.map((v): V3 => {
					const [du, dy] = [v[along] - midU, v[1] - midY];
					const at: V3 = [0, toY + du * sin + dy * cos, 0];
					at[along] = toU + du * cos - dy * sin;
					// Its back just proud of the wall's wear.
					at[off] = plan.body[side] + out * 0.085 + (v[off] - back);
					return at;
				}) as Tri['p'],
				node: '',
				mat: '',
				c: paint
			});
	}
}

/** What is left of a door: nothing, the leaf swung back against the wall outside, or flat on the ground before it. */
function wearDoor(m: Mesh, plan: HomePlan, d: HomeHole, c: string, how: 'gone' | 'open' | 'down') {
	const [side, u0, u1, y0, y1] = d;
	const { at } = onWall(plan, side);
	const wide = u1 - u0,
		tall = y1 - y0 - 0.02;
	if (how === 'gone') return;
	if (how === 'down') {
		const a = at((u0 + u1) / 2 + 0.2, y0 + 0.03, 0.35),
			b = at((u0 + u1) / 2 - 0.15, y0 + 0.03, 0.35 + Math.min(tall, 1.2));
		m.beam(a, b, wide * 0.95, 0.05, c);
		return;
	}
	// Off its hinge side, nearly flat to the wall, its foot dropped a little.
	const hinge = at(u0, 0, 0.06),
		tip = at(u0 - wide * 0.86, 0, 0.42);
	const v = (p: V3, y: number): V3 => [p[0], y, p[2]];
	const [h0, h1] = [v(hinge, y0 + 0.02), v(hinge, y0 + tall)];
	const [t0, t1] = [v(tip, y0 - 0.02), v(tip, y0 + tall - 0.05)];
	m.fan([h0, t0, t1, h1], c, true);
}

/** Leaves climbing a wall from its foot: thick low down, thinning up, spreading as they go. */
function ivy(
	m: Mesh,
	plan: HomePlan,
	side: HomeSide,
	at: number,
	top: number,
	spread: number,
	count: number,
	rnd: Rnd
) {
	const w = onWall(plan, side);
	const [lo, hi] = side[0] === 'z' ? [plan.body.x0, plan.body.x1] : [plan.body.z0, plan.body.z1];
	const doors = plan.doors.filter((d) => d[0] === side);
	const stems = Array.from({ length: 4 }, () => ({
		u: at + range(rnd, -0.5, 0.5) * spread,
		lean: range(rnd, -0.35, 0.35) * spread,
		top: top * range(rnd, 0.55, 1)
	}));
	for (let i = 0; i < count; i++) {
		const s = pick(rnd, stems);
		const t = rnd() ** 1.25;
		const y = t * s.top;
		const u = s.u + s.lean * t + range(rnd, -1, 1) * spread * (0.16 + 0.22 * t);
		const r = range(rnd, 0.13, 0.27) * (1 - 0.25 * t);
		if (u < lo + 0.1 || u > hi - 0.1) continue;
		if (doors.some((d) => overlapsHole(d, u - r, u + r, y - r, y + r, 0.1))) continue;
		const turn = range(rnd, -0.9, 0.9);
		const out = range(rnd, 0.09, 0.2);
		const p = (a: number, l: number, o: number) =>
			w.at(u + Math.sin(turn + a) * l, Math.max(0.02, y + Math.cos(turn + a) * l), o);
		// A kite of a leaf, hanging point down, its tip lifted off the wall; only its face is drawn.
		const leaf = [
			p(0, r * 0.6, 0.07),
			p(-1.7, r * 0.75, out),
			p(Math.PI, r * 1.15, out + 0.06),
			p(1.7, r * 0.75, out)
		];
		const n = cross(sub(leaf[1]!, leaf[0]!), sub(leaf[2]!, leaf[0]!));
		const proud = dot(n, sub(w.at(0, 0, 1), w.at(0, 0, 0))) > 0;
		m.fan(proud ? leaf : leaf.reverse(), pick(rnd, IVY));
	}
}

/** Streaks under the sills, paint flaked to the boards, damp along the foot. */
function weather(m: Mesh, plan: HomePlan, id: HomeId, wall: string, rnd: Rnd) {
	const base = plan.sunk ?? 0;
	const top = plan.storeys.at(-1)!.ceiling;
	const holes = [...plan.storeys.flatMap((s) => s.windows), ...plan.doors];
	const damp = mix(wall, '#6f7a4c', 0.42),
		bare = mix(wall, '#8c7a62', 0.72),
		streak = mix(wall, '#6b5f50', 0.34);
	for (const side of ['x0', 'x1', 'z0', 'z1'] as const) {
		const [lo, hi] = side[0] === 'z' ? [plan.body.x0, plan.body.x1] : [plan.body.z0, plan.body.z1];
		const own = holes.filter((h) => h[0] === side);
		const free = (u0: number, u1: number, y0: number, y1: number) =>
			u0 > lo + 0.05 && u1 < hi - 0.05 && !own.some((h) => overlapsHole(h, u0, u1, y0, y1, 0.12));
		// Damp, in teeth.
		for (let u = lo + 0.1; u < hi - 0.5;) {
			const l = Math.min(range(rnd, 0.6, 1.8), hi - 0.1 - u);
			const h = range(rnd, 0.25, 0.75);
			if (!plan.doors.some((d) => d[0] === side && overlapsHole(d, u, u + l, 0, 1)))
				patch(
					m,
					plan,
					side,
					[
						[u, base + 0.24],
						[u + l, base + 0.24],
						[u + l * 0.8, base + 0.24 + h],
						[u + l * 0.45, base + 0.24 + h * 0.45],
						[u + l * 0.15, base + 0.24 + h * 0.85]
					],
					0.05,
					damp
				);
			u += l + range(rnd, 0.1, 0.9);
		}
		for (const h of own.filter((q) => q[3] > 0.5)) {
			const n = 1 + Math.floor(rnd() * 3);
			for (let i = 0; i < n; i++) {
				const u = range(rnd, h[1], h[2] - 0.15);
				const w = range(rnd, 0.07, 0.17),
					l = range(rnd, 0.35, 1);
				const y1 = h[3] - 0.13;
				if (y1 - l < base + 0.25 || !free(u, u + w, y1 - l, y1 - 0.05)) continue;
				patch(
					m,
					plan,
					side,
					[
						[u + w * 0.35, y1 - l],
						[u + w, y1],
						[u, y1]
					],
					0.04,
					streak
				);
			}
		}
		// Flakes: ragged ovals, a paler edge left hanging.
		const flakes = Math.round((hi - lo) * (top - base) * 0.13);
		for (let i = 0; i < flakes; i++) {
			const u = range(rnd, lo + 0.5, hi - 0.5),
				y = range(rnd, base + 0.6, top - 0.35);
			const rx = range(rnd, 0.15, 0.6),
				ry = range(rnd, 0.1, 0.32);
			if (!free(u - rx, u + rx, y - ry, y + ry)) continue;
			const n = 7;
			const ring = Array.from({ length: n }, (_, k): [number, number] => {
				const t = (k / n) * Math.PI * 2;
				const r = range(rnd, 0.6, 1);
				return [u + Math.cos(t) * rx * r, y + Math.sin(t) * ry * r];
			});
			patch(m, plan, side, ring, 0.024 + (i % 5) * 0.003, rnd() < 0.7 ? bare : shade(wall, 1.1));
		}
	}
	void id;
}

/** The roof's top over (x, z): the highest up-facing triangle of `tris`, its height and normal. */
function roofOver(tris: readonly Tri[], x: number, z: number): { y: number; n: V3 } | null {
	let best: { y: number; n: V3 } | null = null;
	for (const t of tris) {
		const n = normal(t);
		if (n[1] < 0.25) continue;
		const [a, b, c] = t.p;
		const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
		if (Math.abs(d) < 1e-9) continue;
		const s = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d;
		const r = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
		if (s < 0 || r < 0 || s + r > 1) continue;
		const y = a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * r;
		if (!best || y > best.y) best = { y, n };
	}
	return best;
}

/** Moss and bare patches on a roof, lying on its slope. */
function roofWear(
	m: Mesh,
	roof: readonly Tri[],
	plan: HomePlan,
	colour: string,
	rnd: Rnd,
	gone: Region | null
) {
	const { foot } = plan;
	const lay = (
		x: number,
		z: number,
		rx: number,
		rz: number,
		n: number,
		c: string,
		ragged: number,
		lift: number
	) => {
		const ring: V3[] = [];
		let up: V3 | null = null;
		for (let k = 0; k < n; k++) {
			const t = -(k / n) * Math.PI * 2 + Math.PI / 4;
			const r = 1 - ragged * rnd();
			const px = x + Math.cos(t) * rx * r,
				pz = z + Math.sin(t) * rz * r;
			const at = roofOver(roof, px, pz);
			if (!at || (gone && gone.near(px, pz, 0.2))) return;
			// All on the one slope.
			if (up && dot(up, at.n) < 0.999) return;
			up = at.n;
			ring.push([px + at.n[0] * lift, at.y + at.n[1] * lift, pz + at.n[2] * lift]);
		}
		m.fan(ring, c);
	};
	for (let i = 0; i < 26; i++) {
		// Each a hair over the last, so two that overlap never flicker.
		const lift = 0.02 + i * 0.002;
		const x = range(rnd, foot.x0 + 0.4, foot.x1 - 0.4),
			z = range(rnd, foot.z0 + 0.4, foot.z1 - 0.4);
		if (i % 3 === 0)
			lay(x, z, range(rnd, 0.35, 1), range(rnd, 0.25, 0.6), 8, pick(rnd, MOSS), 0.45, lift);
		else
			lay(
				x,
				z,
				range(rnd, 0.3, 0.85),
				range(rnd, 0.2, 0.45),
				4,
				i % 3 === 1 ? shade(colour, 0.68) : mix(colour, '#a99a80', 0.4),
				0.12,
				lift
			);
	}
}

// ---------------------------------------------------------------- a roof cut open

/** A ragged convex region on plan, walked round anticlockwise (seen from over it, x right and z down: clockwise). */
class Region {
	constructor(readonly ring: readonly [number, number][]) {}
	/** How far inside edge `i` a place is (m), negative outside it. */
	private inside(i: number, x: number, z: number) {
		const [ax, az] = this.ring[i]!,
			[bx, bz] = this.ring[(i + 1) % this.ring.length]!;
		const l = Math.hypot(bx - ax, bz - az);
		return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l;
	}
	near(x: number, z: number, by = 0): boolean {
		return this.ring.every((_, i) => this.inside(i, x, z) > -by);
	}
	/** `t` less what lies over the region. */
	cut(t: Tri): Tri[] {
		const out: Tri[] = [];
		let rest: V3[] = [...t.p];
		for (let i = 0; i < this.ring.length && rest.length > 2; i++) {
			const d = rest.map((v) => this.inside(i, v[0], v[2]));
			const outside: V3[] = [],
				inside: V3[] = [];
			rest.forEach((v, k) => {
				const n = (k + 1) % rest.length;
				if (d[k]! <= 0) outside.push(v);
				if (d[k]! >= 0) inside.push(v);
				if (d[k]! * d[n]! < 0) {
					const x = lerp(v, rest[n]!, d[k]! / (d[k]! - d[n]!));
					outside.push([...x] as V3);
					inside.push([...x] as V3);
				}
			});
			for (let k = 1; k + 1 < outside.length; k++)
				out.push({ ...t, p: [outside[0]!, outside[k]!, outside[k + 1]!] });
			rest = inside;
		}
		return out.filter((q) => area(q) > 1e-5);
	}
}

/** Bare rafters across an opening, from its ridge line to its eave, some snapped short. */
function rafters(
	m: Mesh,
	x: { from: number; to: number; every: number },
	line: { eave: V3; ridge: V3 },
	rnd: Rnd,
	keep: number,
	c: readonly string[]
) {
	for (let a = x.from; a <= x.to + 1e-6; a += x.every) {
		const foot: V3 = [a, line.eave[1], line.eave[2]],
			head: V3 = [a, line.ridge[1], line.ridge[2]];
		if (rnd() < keep) m.beam(foot, head, 0.09, 0.16, pick(rnd, c));
		else {
			// Snapped: a stub at the eave, and one from the ridge now and then.
			const s = range(rnd, 0.2, 0.55);
			m.beam(foot, lerp(foot, head, s), 0.09, 0.16, pick(rnd, c));
			if (rnd() < 0.5) m.beam(lerp(head, foot, 0.25), head, 0.09, 0.16, pick(rnd, c));
		}
	}
}

interface Hurt {
	readonly region: Region;
	/** What stands in the opening or hangs off its edge. */
	readonly dress: (m: Mesh, coat: Coat, rnd: Rnd) => void;
	readonly edge: string;
}
const ragged = (...ring: [number, number][]) => new Region(ring);

const HURTS: Readonly<Record<HomeKind, Hurt>> = {
	ranch: {
		region: ragged(
			[-9.7, -5.2],
			[-4.4, -5.2],
			[-3.6, -2.2],
			[-4.1, 0.4],
			[-3.5, 2.6],
			[-4.3, 5.2],
			[-9.7, 5.2]
		),
		edge: CHAR,
		dress(m, _, rnd) {
			const black = [CHAR, '#4a3f37', '#2f2925'];
			for (const s of [-1, 1])
				rafters(
					m,
					{ from: -8.6, to: -4.6, every: 0.8 },
					{ eave: [0, 2.72, s * 4.6], ridge: [0, 4.75, 0] },
					rnd,
					0.35,
					black
				);
			m.beam([-6.4, 4.8, 0], [-3.7, 4.78, 0], 0.12, 0.2, CHAR);
			// A fallen run of roof, one end on the floor.
			m.beam([-6.3, 0.35, 1.6], [-4.1, 2.7, 2.3], 1.1, 0.08, '#453a33');
			for (let i = 0; i < 7; i++)
				m.beam(
					[range(rnd, -8.5, -4), 0.3, range(rnd, -4, 4)],
					[range(rnd, -8.5, -4), range(rnd, 0.3, 1.2), range(rnd, -4, 4)],
					0.12,
					0.12,
					pick(rnd, black)
				);
		}
	},
	colonial: {
		region: ragged([1.8, 1.2], [3, 0.4], [5.9, 0.9], [5.9, 5], [2.6, 5], [1.6, 3.2]),
		edge: '#6d5f50',
		dress(m, _, rnd) {
			rafters(
				m,
				{ from: 2.3, to: 5, every: 0.6 },
				{ eave: [0, 5.55, 4.3], ridge: [0, 7.6, 0.9] },
				rnd,
				0.3,
				TIMBER
			);
			m.beam([2.6, 3.2, 1.2], [4.3, 5.4, 2.7], 0.8, 0.07, '#565a62');
		}
	},
	bungalow: {
		region: ragged([-5.6, -7], [5.6, -7], [5.6, 6.35], [-5.6, 6.35]),
		edge: '#8d7557',
		dress(m, _, rnd) {
			for (const z of [-5.9, -4, -1.6, 0.8, 3.4, 5.9]) {
				const whole = z !== -1.6 && z !== 3.4;
				m.beam(
					[-4.7, 2.75, z],
					[whole ? 0 : -2.2, whole ? 4.75 : 3.75, z],
					0.09,
					0.16,
					pick(rnd, TIMBER)
				);
				if (z !== 0.8) m.beam([4.7, 2.75, z], [0, 4.75, z], 0.09, 0.16, pick(rnd, TIMBER));
			}
			m.beam([0, 4.75, -6], [0, 4.7, 1], 0.08, 0.18, TIMBER[0]);
			m.beam([-4.4, 2.72, -5.9], [-4.4, 2.72, 5.9], 0.18, 0.08, TIMBER[1]);
			m.beam([4.4, 2.72, -5.9], [4.4, 2.72, 5.9], 0.18, 0.08, TIMBER[2]);
			// The tie beam that came down.
			m.beam([-3.6, 0.35, 3.2], [2.4, 2.6, 4.4], 0.12, 0.18, TIMBER[3]);
		}
	},
	cape: {
		region: ragged([0.9, -2.6], [1.7, -4.5], [3.4, -4.5], [3.9, -2.1], [3.2, -0.5], [1.5, -0.7]),
		edge: '#6d5f50',
		dress(m) {
			// The tree that did it: its trunk through the roof, its head on the floor inside.
			const bark = '#7a6a58';
			const limb = (a: V3, b: V3, w: number) => m.beam(a, b, w, w, bark);
			const { trunk, roots } = CAPE_TREE;
			limb([...trunk.from], [...trunk.to], trunk.w);
			limb([2.5, 3.3, -3.9], [2.1, 4.3, -2], 0.34);
			limb([2.1, 4.3, -2], [1.5, 5.8, -1.2], 0.16);
			limb([2.3, 3.8, -2.9], [3.5, 5.4, -2.4], 0.15);
			limb([2.4, 3.6, -3.3], [2.9, 1, -1.8], 0.17);
			limb([2.6, 2.8, -4.8], [1.1, 4.4, -5.4], 0.15);
			limb([2.8, 1.8, -6.5], [4.3, 3.2, -6.9], 0.14);
			// Its roots, torn up.
			for (const r of roots) limb([...r.from], [...r.to], r.w);
		}
	},
	farmhouse: {
		region: ragged(
			[-6.2, -5],
			[6.2, -5],
			[6.2, -0.25],
			[2.4, -0.4],
			[0.3, -0.12],
			[-3, -0.45],
			[-6.2, -0.2]
		),
		edge: '#7d6a52',
		dress(m, coat, rnd) {
			rafters(
				m,
				{ from: -5.3, to: 5.3, every: 0.76 },
				{ eave: [0, 5.6, -4.4], ridge: [0, 8.6, -0.1] },
				rnd,
				0.72,
				TIMBER
			);
			for (const [t, a, b] of [
				[0.25, -5.4, 1.5],
				[0.5, -2.4, 5.4],
				[0.78, -5.4, 3.2]
			] as const)
				m.beam(
					[a, 5.7 + 3 * t, -4.4 + 4.3 * t],
					[b, 5.7 + 3 * t, -4.4 + 4.3 * t],
					0.12,
					0.04,
					TIMBER[2]
				);
			// Two sheets of its tin that caught on the way down.
			const { hung, leant } = FARMHOUSE_TIN;
			m.beam([...hung.from], [...hung.to], hung.w, 0.05, coat.roof);
			m.beam([...leant.from], [...leant.to], leant.w, 0.05, shade(coat.roof, 0.85));
		}
	},
	mobile: {
		region: ragged([0.9, -2.8], [8.5, -2.8], [8.5, 2.8], [1.6, 2.8], [0.6, 1], [1.4, -0.7]),
		edge: '#77736a',
		dress(m, coat) {
			for (const x of [2.2, 3.4, 4.6, 5.8, 7])
				m.beam([x, 2.95, -2.2], [x, 2.95, 2.2], 0.07, 0.1, '#8b8375');
			// Its roof, rolled back on itself like a tin's lid.
			let a = 0,
				p: V3 = [1.1, 3.45, 0];
			for (let i = 0; i < 8; i++) {
				const next: V3 = [p[0] + Math.cos(a) * 0.62, p[1] + Math.sin(a) * 0.62, 0];
				const q = (v: V3, z: number): V3 => [v[0], v[1], z];
				m.fan(
					[q(p, 2.3), q(next, 2.3), q(next, -2.3), q(p, -2.3)],
					i % 2 ? coat.roof : shade(coat.roof, 0.9),
					true
				);
				p = next;
				a += i < 2 ? 0.75 : 0.6;
			}
		}
	}
};

/** The broken edge of a cut roof: a strip from its underside to its top all round, no hollow showing. */
function lineEdge(m: Mesh, before: readonly Tri[], region: Region, c: string) {
	const low = (x: number, z: number, under: number) => {
		let y = -Infinity;
		for (const t of before) {
			const n = normal(t);
			if (n[1] > -0.25) continue;
			const flipped = { ...t, p: [t.p[0], t.p[2], t.p[1]] as Tri['p'] };
			const at = roofOver([flipped], x, z);
			if (at && at.y < under && at.y > y) y = at.y;
		}
		return y > under - 0.6 ? y : under - 0.14;
	};
	const n = region.ring.length;
	for (let i = 0; i < n; i++) {
		const a = region.ring[i]!,
			b = region.ring[(i + 1) % n]!;
		const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3));
		let last: { x: number; z: number; y: number; u: number } | null = null;
		for (let k = 0; k <= steps; k++) {
			const x = a[0] + ((b[0] - a[0]) * k) / steps,
				z = a[1] + ((b[1] - a[1]) * k) / steps;
			const top = roofOver(before, x, z);
			const now = top ? { x, z, y: top.y, u: low(x, z, top.y - 0.02) } : null;
			if (last && now && Math.abs(last.y - now.y) < 0.6)
				m.fan(
					[
						[last.x, last.u, last.z],
						[now.x, now.u, now.z],
						[now.x, now.y, now.z],
						[last.x, last.y, last.z]
					],
					c,
					true
				);
			last = now;
		}
	}
}

// ---------------------------------------------------------------- a home

const INNER =
	/InteriorWall|FloorWood|Carpet|^SB_Wood$|Cabinet|Countertop|Steel|Chrome|Black|SB_White$|ConcreteInner/;

/** The model without its rooms: what lies wholly between its outer walls, but for their own inside faces. */
function emptied(tris: readonly Tri[], plan: HomePlan): Tri[] {
	const { body, wall } = plan;
	const e = 0.012;
	const inner = { x0: body.x0 + wall, x1: body.x1 - wall, z0: body.z0 + wall, z1: body.z1 - wall };
	const top = plan.storeys.at(-1)!.ceiling + 0.32;
	const within = (b: Bounds, by: number) =>
		b.min[0] > inner.x0 - by &&
		b.max[0] < inner.x1 + by &&
		b.min[2] > inner.z0 - by &&
		b.max[2] < inner.z1 + by &&
		b.max[1] < top;
	const face = (t: Tri) =>
		([0, 2] as const).some((a) => {
			const [lo, hi] = a ? [inner.z0, inner.z1] : [inner.x0, inner.x1];
			return [lo, hi].some((w) => t.p.every((v) => Math.abs(v[a] - w) < 0.03));
		});
	const inside = /InteriorWall|ConcreteInner|Brick$/;
	return pieces(tris).flatMap((g) => {
		if (within(boundsOf(g), -0.03)) return [];
		return g.filter((t) => {
			if (!within(boundsOf([t]), e)) return true;
			// An outer wall's own face stays, whatever it is made of.
			if (face(t) && (inside.test(t.mat) || !INNER.test(t.mat))) return true;
			return !INNER.test(t.mat);
		});
	});
}

function colourOf(t: Tri, c: Coat): string {
	// A shade of its own for each part, not each triangle: neighbours of one colour pack small.
	const by = 0.965 + ((hash(t.node + t.mat) % 100) / 100) * 0.07;
	const m = t.mat;
	if (/Siding|TrailerWhite/.test(m))
		return m === 'SB_SidingCream' || m === 'SB_SidingGrey' ? c.trim : c.wall;
	if (/Shingles|MetalRoof|TrailerRoof/.test(m)) return shade(c.roof, by);
	if (/TrailerStripe/.test(m)) return mix(c.wall, c.door, 0.55);
	if (/Trim/.test(m)) return c.trim;
	if (/Door/.test(m)) return m === 'SB_GarageDoor' ? mix(c.trim, '#8a6f55', 0.25) : c.door;
	if (/InteriorWall/.test(m)) return INSIDE;
	if (/Brick/.test(m)) return '#9c6654';
	if (/Foundation|Concrete|Stone/.test(m)) return mix(t.c, '#7c8066', 0.35);
	if (/Wood/.test(m)) return shade('#8f7d66', by);
	if (/Lamp|Dark|Black|Chrome|Steel|White/.test(m)) return mix(t.c, '#7d6c5c', 0.4);
	return mix(t.c, '#8a8172', 0.35);
}

const mul = (n: number) => Math.imul(n, 2912) >>> 0;

function wearHouse(id: Exclude<HomeId, 'ruin'>, source: readonly Tri[]): Tri[] {
	const kind = kindOf(id) as HomeKind;
	const plan = HOME_PLANS[kind];
	const c = COATS[id];
	const rnd = seeded(mul(hash(id)));
	const windows = plan.storeys.flatMap((s) => s.windows);
	const openings = [...windows, ...plan.doors];
	const depth = plan.wall + 0.15;
	/** Whether a piece stands within an opening's frame: a pane, a bar. */
	const inOpening = (b: Bounds) =>
		openings.some((h) => {
			const a = h[0][0] === 'z' ? 0 : 2,
				d = a ? 0 : 2;
			const f = plan.body[h[0]];
			return (
				b.min[a]! > h[1] - 0.02 &&
				b.max[a]! < h[2] + 0.02 &&
				b.min[1] > h[3] - 0.03 &&
				b.max[1] < h[4] + 0.03 &&
				Math.max(Math.abs(b.min[d]! - f), Math.abs(b.max[d]! - f)) < depth
			);
		});
	let kept = emptied(
		source.filter(
			(t) =>
				!/WindowGlass|Shutter/.test(t.mat) &&
				!/_(front|back)_door$/.test(t.node) &&
				// The lamps, the letterbox flap: nothing left worth its triangles.
				!/LampLight/.test(t.mat)
		),
		plan
	);
	kept = pieces(kept).flatMap((g) => {
		const b = boundsOf(g);
		const big = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
		return big < 0.14 || inOpening(b) ? [] : g;
	});
	// A stripe a hair off its wall fights it far off: stood proud.
	for (const t of kept)
		if (/Stripe/.test(t.mat))
			t.p = t.p.map((v) => [v[0], v[1], v[2] + Math.sign(v[2]) * 0.03]) as Tri['p'];
	for (const t of kept) t.c = colourOf(t, c);

	const m = new Mesh();
	const isRoof = (t: Tri) =>
		/_roof$/.test(t.node) ||
		(/Siding|Trim/.test(t.mat) && t.p.every((v) => v[1] > plan.storeys.at(-1)!.ceiling + 0.15));
	const hurt = id.endsWith('-hurt') ? HURTS[kind] : null;
	const roof = kept.filter(isRoof);
	if (hurt) {
		// The roof's far side seen through the opening: its own back, in bare wood.
		for (const t of roof) {
			const n = normal(t);
			if (n[1] < -0.2) continue;
			const back = t.p.map((v) => [
				v[0] - n[0] * 0.05,
				v[1] - n[1] * 0.05,
				v[2] - n[2] * 0.05
			]) as Tri['p'];
			kept.push(...hurt.region.cut({ ...t, p: [back[0], back[2], back[1]], c: '#7a6853' }));
		}
		const chimney = /Brick|Stone|SidingWhite|Dark|Concrete/;
		kept = kept.flatMap((t) =>
			isRoof(t) && !(chimney.test(t.mat) && t.p.some((v) => v[1] < 2)) ? hurt.region.cut(t) : [t]
		);
		lineEdge(
			m,
			roof.filter((t) => /Shingles|Roof|Trim/.test(t.mat)),
			hurt.region,
			hurt.edge
		);
		hurt.dress(m, c, rnd);
	}
	roofWear(
		m,
		roof.filter((t) => /Shingles|MetalRoof|TrailerRoof/.test(t.mat)),
		plan,
		c.roof,
		rnd,
		hurt?.region ?? null
	);
	weather(m, plan, id, c.wall, rnd);
	const pack = shutterPieces(source);
	for (const w of windows) {
		wearWindow(m, plan, id, w, rnd);
		if (pack.length) shutters(m, plan, w, c.shutter, rnd, pack);
	}
	const fates = [
		['open', 'gone'],
		['gone', 'open'],
		['down', 'open']
	] as const;
	const fate = fates[id.endsWith('-a') ? 0 : id.endsWith('-b') ? 1 : 2]!;
	plan.doors.forEach((d, i) => wearDoor(m, plan, d, c.door, fate[i] ?? 'gone'));
	// Ivy on two walls, one of them the front's own corner, the other a side.
	const tall = plan.storeys.at(-1)!.ceiling;
	const right = id.endsWith('-b');
	const front = plan.body[right ? 'x1' : 'x0'] + (right ? -1 : 1);
	ivy(m, plan, 'z1', front, tall * 0.95, 1.7, 150, rnd);
	ivy(
		m,
		plan,
		right ? 'x0' : 'x1',
		range(rnd, plan.body.z0 + 1.5, plan.body.z1 - 1.5),
		tall * 1.05,
		2.4,
		190,
		rnd
	);
	ivy(m, plan, 'z0', range(rnd, plan.body.x0 + 1.5, plan.body.x1 - 1.5), tall * 0.6, 1.6, 90, rnd);
	if (hurt && kind === 'ranch') {
		// Soot over the windows of the burnt end.
		for (const h of windows.filter((w) => w[0] === 'x0' || w[2] < -3.9)) {
			const [side, u0, u1, , y1] = h;
			patch(
				m,
				plan,
				side,
				[
					[u0 - 0.05, y1 + 0.1],
					[u1 + 0.05, y1 + 0.1],
					[u1 + 0.2, 2.66],
					[u0 - 0.15, 2.66]
				],
				0.05,
				'#4f4239'
			);
		}
	}
	return [...kept, ...m.tris];
}

function wearRuin(source: readonly Tri[]): Tri[] {
	const plan = HOME_PLANS.ruin;
	const rnd = seeded(mul(hash('ruin')));
	const [front, back] = plan.doors as [HomeHole, HomeHole];
	const hole = HOME_HOLES.ruin!;
	const opening = new Region([
		[hole.x0, hole.z0],
		[hole.x1, hole.z0],
		[hole.x1, hole.z1],
		[hole.x0, hole.z1]
	]);
	const inDoor = (b: Bounds, d: HomeHole) =>
		b.min[0] > d[1] - 0.35 &&
		b.max[0] < d[2] + 0.35 &&
		b.max[1] < d[4] + 0.2 &&
		(d[0] === 'z1' ? b.min[2] > 3.4 && b.max[2] < 4 : b.max[2] < -3.4);
	let kept = pieces(source.filter((t) => t.mat !== 'Void')).flatMap((g) => {
		const b = boundsOf(g);
		const loose = /Wood|Glass|Corrugated|Rust|Leaf|Stain|Moss|Grass/.test(g[0]!.mat);
		// Both ways in cleared of the boards across them.
		if (loose && (inDoor(b, front) || inDoor(b, back))) return [];
		// The bricks strewn about are litter on the grass: the yard's, not the house's.
		if (
			/Brick/.test(g[0]!.mat) &&
			b.max[1] < 0.3 &&
			(b.min[0] < -4.6 || b.max[0] > 4.6 || b.min[2] < -3.9 || b.max[2] > 3.9)
		)
			return [];
		return g;
	});
	kept = emptied(kept, plan);
	// Its slabs go from wall to wall: the game lays its own.
	kept = kept.filter((t) => {
		const b = boundsOf([t]);
		const flat = b.max[1] - b.min[1] < 0.3;
		return !(
			/WoodDark|ConcreteInner/.test(t.mat) &&
			flat &&
			b.max[1] < 5.45 &&
			b.min[0] > -4.55 &&
			b.max[0] < 4.55 &&
			b.min[2] > -3.85 &&
			b.max[2] < 3.85
		);
	});
	// The stripped patch of its roof, opened to the sky between the rafters.
	kept = kept.flatMap((t) =>
		t.p.every((v) => v[1] > 5.3) && !/WoodOld|WoodGrey/.test(t.mat) ? opening.cut(t) : [t]
	);
	// Its back window made a way out.
	const cutDown = (t: Tri): Tri[] => {
		const b = boundsOf([t]);
		if (b.max[2] > -3.4 || b.min[1] > 1 || b.max[0] < back[1] || b.min[0] > back[2]) return [t];
		return sliceOut(t, [back[1], back[3], -4.4], [back[2], 1, -3.4]);
	};
	kept = kept.flatMap(cutDown);
	const m = new Mesh();
	for (const u of [back[1], back[2]]) {
		const s = u === back[1] ? 1 : -1;
		const q: V3[] = [
			[u, 0.1, -3.8],
			[u, 0.1, -3.52],
			[u, 1, -3.52],
			[u, 1, -3.8]
		];
		m.fan(s > 0 ? q.reverse() : q, '#9c6654', true);
	}
	ivy(m, plan, 'x0', 1, 5, 2.4, 160, rnd);
	return [...kept, ...m.tris];
}

/** `t` less what lies in a box. */
function sliceOut(t: Tri, min: V3, max: V3): Tri[] {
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

/** A home from far off: its walls, roof and boards, its openings dark, none of its leaves or flakes. */
function coarse(id: HomeId, tris: readonly Tri[]): Tri[] {
	const plan = HOME_PLANS[kindOf(id)];
	const m = new Mesh();
	for (const h of [...plan.storeys.flatMap((s) => s.windows), ...plan.doors])
		patch(
			m,
			plan,
			h[0],
			[
				[h[1], h[3]],
				[h[2], h[3]],
				[h[2], h[4]],
				[h[1], h[4]]
			],
			0.05,
			windowFate(id, h) === 'shut' ? BOARDS[1] : DARK
		);
	const big = tris.filter((t) => {
		if (t.mat === '') return area(t) > 0.3;
		const b = boundsOf([t]);
		return area(t) > 0.12 || Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) > 3;
	});
	return [...big.map((t) => ({ ...t })), ...m.tris];
}

/** ...and from down the street (#4504): its casings, shutters, boards and ivy still on it, its openings dark. */
function middle(id: HomeId, tris: readonly Tri[]): Tri[] {
	const plan = HOME_PLANS[kindOf(id)];
	const { body, wall } = plan;
	const top = plan.storeys.at(-1)!.ceiling;
	const m = new Mesh();
	for (const [side, u0, u1, y0, y1] of [...plan.storeys.flatMap((s) => s.windows), ...plan.doors])
		patch(
			m,
			plan,
			side,
			[
				[u0, y0],
				[u1, y0],
				[u1, y1],
				[u0, y1]
			],
			-0.02,
			DARK
		);
	// Its rooms' side of the walls: nobody sees past the dark, but where the roof is open.
	const indoors = (t: Tri) =>
		t.p.every(
			([x, y, z]) =>
				y < top &&
				x > body.x0 + wall / 2 &&
				x < body.x1 - wall / 2 &&
				z > body.z0 + wall / 2 &&
				z < body.z1 - wall / 2
		);
	// Ivy and broken glass are all single leaves and shards: every other leaf, half as big again in
	// area, holds the same green; the glass goes with the dark behind it.
	const leaves = tris.filter((t) => (IVY as readonly string[]).includes(t.c));
	const ivy: Tri[] = [];
	for (let k = 0; k + 1 < leaves.length; k += 4) {
		const leaf = [leaves[k]!, leaves[k + 1]!];
		const foot = leaf[0]!.p[0];
		for (const t of leaf)
			ivy.push({ ...t, p: t.p.map((v) => lerp(foot, v, MIDDLE.leaf)) as Tri['p'] });
	}
	const hurt = id.endsWith('-hurt');
	const rest = tris.filter(
		(t) =>
			!(IVY as readonly string[]).includes(t.c) &&
			t.c !== GLASS &&
			(!indoors(t) || (hurt && area(t) > MIDDLE.indoors))
	);
	return [...middling(rest, MIDDLE), ...ivy, ...m.tris];
}
/** What a middle copy keeps (./middling), how much its leaves grow, and the least of a room's triangles drawn (m²). */
const MIDDLE = { thick: 0.1, least: 0.03, leaf: 1.35, indoors: 0.12 } as const;

// ---------------------------------------------------------------- the yards

/** Metres of ours to one of the pack's, out in the yard: a picket panel is 3 m. */
const YARD_SCALE = 1.2;

/** `t` turned `a` about the x axis (`x`) or z, then moved. */
function turned(t: Tri, axis: 'x' | 'z', a: number, by: V3 = [0, 0, 0]): Tri {
	const c = Math.cos(a),
		s = Math.sin(a);
	return {
		...t,
		p: t.p.map(([x, y, z]): V3 =>
			axis === 'x'
				? [x + by[0], y * c - z * s + by[1], y * s + z * c + by[2]]
				: [x * c - y * s + by[0], x * s + y * c + by[1], z + by[2]]
		) as Tri['p']
	};
}

/** Long grass round a thing nobody has moved in years: blades in tufts, over a ring or a box. */
function tufts(m: Mesh, at: () => [number, number], count: number, tall: number, rnd: Rnd) {
	for (let i = 0; i < count; i++) {
		const [x, z] = at();
		for (let k = 0; k < 3; k++) {
			const a = rnd() * Math.PI * 2,
				w = range(rnd, 0.03, 0.06),
				h = tall * range(rnd, 0.6, 1.1);
			const lean = range(rnd, 0.1, 0.35) * h;
			const dx = Math.cos(a),
				dz = Math.sin(a);
			m.tri(
				[x - dz * w, 0, z + dx * w],
				[x + dz * w, 0, z - dx * w],
				[x + dx * lean, h, z + dz * lean],
				pick(rnd, ['#8a9a55', '#7a8d4a', '#a3a865']),
				true
			);
		}
	}
}

const faded = (tris: readonly Tri[], to: string, by: number): Tri[] =>
	tris.map((t) => ({ ...t, c: mix(t.c, to, by) }));

/** A yard piece, from the suburb pack's own (its `yard/` and `fences/`). */
async function yard(id: YardId): Promise<Tri[]> {
	const read = (f: string) => readTris(join(ROOT, EH98_PACKS.suburb, `${f}.glb`));
	const rnd = seeded(mul(hash(id)));
	const m = new Mesh();
	const flat = -Math.PI / 2 + 0.07;
	switch (id) {
		case 'picket':
		case 'picket-gap':
		case 'picket-down': {
			const paint = faded(await read('fences/picket_fence'), '#8d8b6c', 0.24);
			const parts = pieces(paint).flatMap((g): Tri[][] => {
				const b = boundsOf(g);
				const mid = (b.min[0] + b.max[0]) / 2;
				const picket = b.max[0] - b.min[0] < 0.13 && Math.abs(mid) < 1.15;
				const c = mix(g[0]!.c, '#7f7a62', rnd() * 0.45);
				const own = g.map((t) => ({ ...t, c }));
				if (!picket) return [g];
				const r = rnd();
				// A picket or two gone from any panel, half of them from a broken one.
				if (r < (id === 'picket' ? 0.08 : id === 'picket-gap' ? 0.45 : 0.25)) return [];
				if (id === 'picket' || r > 0.7) return [own];
				const a = range(rnd, -0.2, 0.2);
				const to = own.map((t) => ({
					...t,
					p: t.p.map((v): V3 => [v[0] - mid, v[1], v[2]]) as Tri['p']
				}));
				return [to.map((t) => turned(t, 'z', a, [mid, 0, 0]))];
			});
			const tris = parts.flat();
			if (id === 'picket-down') {
				tufts(m, () => [range(rnd, -1.3, 1.3), range(rnd, -1.1, 0.2)], 16, 0.35, rnd);
				return [...tris.map((t) => turned(t, 'x', flat, [0, 0.1, 0])), ...m.tris];
			}
			return id === 'picket-gap' ? tris.map((t) => turned(t, 'x', 0.09)) : tris;
		}
		case 'privacy':
		case 'privacy-down': {
			const tris = faded(await read('fences/privacy_fence'), '#8b8470', 0.42);
			if (id === 'privacy') return tris;
			tufts(m, () => [range(rnd, -1.3, 1.3), range(rnd, -1.7, 0.2)], 16, 0.4, rnd);
			return [...tris.map((t) => turned(t, 'x', flat, [0, 0.12, 0])), ...m.tris];
		}
		case 'mailbox': {
			// Leaning, its flag still up.
			const tris = faded(await read('yard/mailbox'), '#8a7a66', 0.25);
			tufts(m, () => [range(rnd, -0.3, 0.3), range(rnd, -0.3, 0.3)], 7, 0.4, rnd);
			return [...tris.map((t) => turned(t, 'z', 0.24, [0, -0.04, 0])), ...m.tris];
		}
		case 'swings': {
			const tris = faded(await read('yard/swing_set'), '#8d6a50', 0.32).map((t) => ({
				...t,
				p: t.p.map((v): V3 => [v[0] - 1.3, v[1], v[2]]) as Tri['p']
			}));
			tufts(m, () => [range(rnd, -3, 3), range(rnd, -0.9, 0.9)], 34, 0.42, rnd);
			return [...tris, ...m.tris];
		}
		case 'trampoline': {
			const tris = faded(await read('yard/trampoline'), '#7d7f78', 0.3);
			tufts(
				m,
				() => {
					const a = rnd() * Math.PI * 2,
						r = range(rnd, 1.5, 2.15);
					return [Math.cos(a) * r, Math.sin(a) * r];
				},
				60,
				0.7,
				rnd
			);
			return [...tris, ...m.tris];
		}
		case 'bike': {
			// Dropped on its side.
			const tris = faded(await read('yard/kids_bike'), '#8d6a50', 0.25);
			tufts(m, () => [range(rnd, -0.8, 0.1), range(rnd, -0.7, 0.7)], 12, 0.3, rnd);
			return [...tris.map((t) => turned(t, 'z', 1.36, [0.38, 0.22, 0])), ...m.tris];
		}
	}
}

// ---------------------------------------------------------------- written out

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
			.createMaterial(`Home_${c.slice(1)}`)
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
	const out = join(ROOT, EH98_PACKS.homes);
	await mkdir(out, { recursive: true });
	const io = await createIO();
	const only = process.argv.slice(2);
	for (const id of HOME_IDS) {
		if (only.length && !only.includes(id)) continue;
		const kind = kindOf(id);
		const source = await readTris(
			kind === 'ruin'
				? join(ROOT, EH98_PACKS.ruins, 'buildings/ruin_house/ruin_house.glb')
				: join(ROOT, EH98_PACKS.suburb, `houses/house_${FILES[kind]}.glb`)
		);
		const worn =
			kind === 'ruin' ? wearRuin(source) : wearHouse(id as Exclude<HomeId, 'ruin'>, source);
		const far = coarse(id, worn);
		await writeFile(join(out, `${id}.glb`), await io.writeBinary(write(id, worn)));
		await writeFile(join(out, `${id}.far.glb`), await io.writeBinary(write(`${id}.far`, far)));
		if (HOME_MID_IDS.includes(id)) {
			const mid = middle(id, worn);
			await writeFile(join(out, `${id}.mid.glb`), await io.writeBinary(write(`${id}.mid`, mid)));
			console.log(`${id}.mid: ${mid.length} triangles`);
		}
		console.log(`${id}: ${source.length} triangles in, ${worn.length} out, ${far.length} far off`);
	}
	for (const id of YARD_IDS) {
		if (only.length && !only.includes(id)) continue;
		const tris = (await yard(id)).map((t) => ({
			...t,
			p: t.p.map((v) => v.map((x) => x * YARD_SCALE)) as Tri['p']
		}));
		await writeFile(join(out, `yard-${id}.glb`), await io.writeBinary(write(id, tris)));
		console.log(`yard ${id}: ${tris.length} triangles`);
	}
}
await main();
