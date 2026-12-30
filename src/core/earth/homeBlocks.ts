/**
 * The middle of the Earth town (#2912): four blocks of suburban homes round its
 * central crossing, every one worn and about a third badly hurt (./homePlans),
 * where the generated houses stood. David: "a green plush town. Like suburbs
 * basically".
 *
 * Two back lanes run along the main street, a block's depth off, from one outer
 * side street to the other. Each block has a row of homes on the main street and
 * a row on its lane, their back yards between them. All that is built round
 * them (./town `housesOf`, the ruins further out) keeps off `middleOf`.
 *
 * Every town has each of the pack's homes once, dealt so that no home has one of
 * its own kind beside it, over the road or round the corner. On a random stream
 * of its own. Engine-free; every number is a guess (taste:materials, pacing).
 */
import { seeded } from '../breach/random';
import { SIDEWALK, type Building, type Rect, type Street } from '../city/layout';
import { PREFAB, prefabBuilding } from '../city/prefabs';
import { HOME_IDS, isHurt, kindOf, type HomeId } from './homePlans';
import { homePrefab } from './homePrefabs';

export const BLOCKS = {
	/** How far the inner downtown/suburban cross streets run from main (m), and their width. */
	lane: 88,
	width: 7,
	/** How far the outer residential/outskirts dirt lanes run from main (m), and their width. */
	outerLane: 172,
	outerWidth: 6,
	/** Paved apron past the outer downtown cross streets before transitioning to dirt (m). */
	pavedPad: 10,
	/** Two homes of a row stand at least this far apart, and the end ones this far off the side street's pavement (m). */
	gap: 8,
	end: 2,
	/** How far back from the pavement a home stands (m). */
	back: [2.5, 5]
} as const;

type Rnd = () => number;
const cm = (v: number) => Math.round(v * 100) / 100;

/** The east-west cross streets between the outer two of `sides` (west to east): two inner streets (paved across downtown, dirt on the flanks) and two outer dirt lanes (#3815). */
export function lanesOf(sides: readonly Street[]): Street[] {
	const [west, east] = [sides[0]!, sides.at(-1)!];
	const dtWest = sides[1]!;
	const dtEast = sides.at(-2)!;
	const pavedX: readonly [number, number] = [
		dtWest.at - BLOCKS.pavedPad,
		dtEast.at + BLOCKS.pavedPad
	];
	const inner = [-1, 1].map((s): Street => ({
		axis: 'x',
		at: s * BLOCKS.lane,
		width: BLOCKS.width,
		median: 0,
		from: west.at,
		to: east.at,
		paved: pavedX
	}));
	const outer = [-1, 1].map((s): Street => ({
		axis: 'x',
		at: s * BLOCKS.outerLane,
		width: BLOCKS.outerWidth,
		median: 0,
		from: west.at,
		to: east.at,
		paved: null
	}));
	return [...inner, ...outer];
}

/** The ground the sixteen city blocks and their lanes take: standing ruins and the wrecked Alpha stay outside it (#3815). */
export function middleOf(sides: readonly Street[]): Rect {
	const z = BLOCKS.outerLane + BLOCKS.outerWidth / 2 + SIDEWALK;
	return { x0: sides[0]!.at, x1: sides.at(-1)!.at, z0: -z, z1: z };
}

/** The four central downtown blocks bounded by the inner paved grid (#3815). */
export function downtownOf(sides: readonly Street[]): Rect {
	const z = BLOCKS.lane + BLOCKS.width / 2 + SIDEWALK;
	return { x0: sides[1]!.at, x1: sides.at(-2)!.at, z0: -z, z1: z };
}

/** The west and east flanking residential zones holding the four suburban home blocks (#2912, #3815). */
export function homeZonesOf(sides: readonly Street[]): readonly [Rect, Rect] {
	const z = BLOCKS.lane + BLOCKS.width / 2 + SIDEWALK;
	return [
		{ x0: sides[0]!.at, x1: sides[1]!.at, z0: -z, z1: z },
		{ x0: sides.at(-2)!.at, x1: sides.at(-1)!.at, z0: -z, z1: z }
	];
}

/** One home and the yard that goes with it. */
export interface HomePlot {
	readonly building: Building;
	readonly id: HomeId;
	/** Pavement to back line, and halfway to the homes beside it. */
	readonly yard: Rect;
	/** The side of the yard on the street its door faces. */
	readonly front: 'z0' | 'z1';
	/** Whether each end of the yard, low x and high, is on a side street. */
	readonly corner: readonly [boolean, boolean];
}

/** A row of homes: the ground it has, and which way it faces. */
interface Row {
	readonly rect: Rect;
	readonly front: 'z0' | 'z1';
}

/** The blocks' rows: west and east suburban columns flanking downtown, each block's main street row then its lane's, the low z half first. */
function rowsOf(main: Street, sides: readonly Street[]): Row[] {
	const near = main.width / 2 + SIDEWALK;
	const far = BLOCKS.lane - BLOCKS.width / 2 - SIDEWALK;
	const mid = (near + far) / 2;
	const pairs: readonly (readonly [Street, Street])[] = [
		[sides[0]!, sides[1]!],
		[sides.at(-2)!, sides.at(-1)!]
	];
	return [-1, 1].flatMap((s) =>
		pairs.flatMap(([west, east]): Row[] => {
			const x0 = west.at + west.width / 2 + SIDEWALK;
			const x1 = east.at - east.width / 2 - SIDEWALK;
			const z = (a: number, b: number) => ({
				z0: Math.min(s * a, s * b),
				z1: Math.max(s * a, s * b)
			});
			return [
				{ rect: { x0, x1, ...z(near, mid) }, front: s > 0 ? 'z0' : 'z1' },
				{ rect: { x0, x1, ...z(mid, far) }, front: s > 0 ? 'z1' : 'z0' }
			];
		})
	);
}

/** How much of a street front a home takes (m), and how deep it is. */
function sizeOf(id: HomeId): { wide: number; deep: number } {
	const { foot } = homePrefab(id);
	const room = 2 * PREFAB.margin;
	return { wide: foot.x1 - foot.x0 + room, deep: foot.z1 - foot.z0 + room };
}

/** Each row's homes, west to east: `HOME_IDS`, dealt until none has its own kind for a neighbour and each row has room. */
function deal(rnd: Rnd, rows: readonly Row[]): HomeId[][] {
	// Two to a row, and a third in as many as it takes.
	const counts = rows.map(() => 2);
	const order = rows.map((_, i) => i);
	for (let n = HOME_IDS.length - 2 * rows.length; n > 0; n--)
		counts[order.splice(Math.floor(rnd() * order.length), 1)[0]!]! += 1;
	const at = counts.flatMap((n, row) => Array.from({ length: n }, () => row));
	const homes = [...HOME_IDS];
	const shuffle = () => {
		for (let i = homes.length - 1; i > 0; i--) {
			const j = Math.floor(rnd() * (i + 1));
			[homes[i], homes[j]] = [homes[j]!, homes[i]!];
		}
	};
	shuffle();
	const byRow = () => rows.map((_, r) => homes.filter((_, i) => at[i] === r));
	const half = rows.length / 2;
	/** What is wrong with the deal: 0 when it will do. */
	const wrong = () => {
		const dealt = byRow();
		let bad = 0;
		const same = (a: HomeId | undefined, b: HomeId | undefined) => {
			if (a && b && kindOf(a) === kindOf(b)) bad += 1;
			// Two of the badly hurt side by side read as one ruin: spread out, where they can be.
			if (a && b && isHurt(a) && isHurt(b)) bad += 0.2;
		};
		dealt.forEach((row, r) => {
			row.forEach((id, i) => same(id, row[i + 1]));
			// Round the corner: the next block's row on the same street.
			if (r + 2 < half || (r >= half && r + 2 < rows.length)) same(row.at(-1), dealt[r + 2]![0]);
			const wide = row.reduce((w, id) => w + sizeOf(id).wide + BLOCKS.gap, -BLOCKS.gap);
			const { x0, x1 } = rows[r]!.rect;
			bad += Math.max(0, wide + 2 * BLOCKS.end - (x1 - x0));
		});
		// Over the main street: every home of the one row against every one of the other's.
		for (let r = 0; r < half; r += 2)
			for (const a of dealt[r]!)
				for (const b of dealt[r + half]!) if (kindOf(a) === kindOf(b)) bad += 1;
		return bad;
	};
	let now = wrong();
	for (let k = 1; k <= 6000 && now >= 0.5; k++) {
		// Stuck: dealt afresh, unless only two hurt ones are side by side.
		if (k % 600 === 0) {
			if (now < 1) break;
			shuffle();
			now = wrong();
		}
		const [i, j] = [Math.floor(rnd() * homes.length), Math.floor(rnd() * homes.length)];
		const swap = () => ([homes[i], homes[j]] = [homes[j]!, homes[i]!]);
		swap();
		const then = wrong();
		if (then <= now) now = then;
		else swap();
	}
	return byRow();
}

/** The middle's homes and their yards, for `seed`'s town. */
export function layHomes(seed: number, main: Street, sides: readonly Street[]): HomePlot[] {
	const rnd = seeded((seed ^ 0x2912_a0) >>> 0);
	const rows = rowsOf(main, sides);
	return deal(rnd, rows).flatMap((ids, r) => {
		const { rect, front } = rows[r]!;
		const sizes = ids.map(sizeOf);
		const taken = sizes.reduce((w, s) => w + s.wide + BLOCKS.gap, -BLOCKS.gap);
		const spare = Math.max(0, rect.x1 - rect.x0 - taken - 2 * BLOCKS.end);
		// What room is left, shared out unevenly between and beside them.
		const shares = Array.from({ length: ids.length + 1 }, () => 0.4 + rnd());
		const all = shares.reduce((a, b) => a + b, 0);
		let x = rect.x0 + BLOCKS.end;
		const lots = ids.map((_, i): Rect => {
			x += (spare * shares[i]!) / all;
			const [from, back] = BLOCKS.back;
			const off = from + (back - from) * rnd();
			const { wide, deep } = sizes[i]!;
			const z0 = front === 'z0' ? rect.z0 + off : rect.z1 - off - deep;
			const lot = { x0: cm(x), x1: cm(x + wide), z0: cm(z0), z1: cm(z0 + deep) };
			x += wide + BLOCKS.gap;
			return lot;
		});
		return ids.map((id, i): HomePlot => ({
			building: prefabBuilding({ lot: lots[i]! }, id, front, true),
			id,
			yard: {
				...rect,
				x0: i ? cm((lots[i - 1]!.x1 + lots[i]!.x0) / 2) : rect.x0,
				x1: i < ids.length - 1 ? cm((lots[i]!.x1 + lots[i + 1]!.x0) / 2) : rect.x1
			},
			front,
			corner: [i === 0, i === ids.length - 1]
		}));
	});
}
