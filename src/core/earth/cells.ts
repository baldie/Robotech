/**
 * Protoculture on Earth (#2897; the design is #2734 and #2746): the Cyclone's
 * tank, and the cells found round the town that fill it. Riding burns the
 * tank. Dry, the bike rolls to a stop and its rider is on foot, looking for a
 * cell to bring back. They may get back on it dry (#4095), and go nowhere.
 *
 * It is power and nothing else: the trucks take scrap (#3438, ./scrap), David's
 * change of 2026-12-27 to "I like the simplicity of keeping it the same thing", so
 * that a pilot can save. It is not the
 * city's Protoculture, which is Minmei's dolls and a wallet (core/economy).
 *
 * A cell near the pilot flies to them (#3436, ./pickups): on to their belt, or
 * into the tank they ride on. The town's are laid as things lying dropped are
 * (core/hand), so marking one is the hand's code. A pod off a Flower of Life
 * (#3227) is held in the hand. What is here is where they turn up, and when.
 *
 * It can't run out for good (David): with none left lying about, one turns up at once.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import { seeded } from '../breach/random';
import { groundTop } from '../city/ground';
import { SIDEWALK, type CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { drop, type Hand } from '../hand/hand';
import type { Vec3 } from '../math';
import type { Bar } from '../meters/meters';
import type { Run } from '../run';
import { atAlphaWreck } from './alphaWreck';
import { CELLS } from './cellTuning';
import type { ThrownCell } from './decoy';
import { atOfficeStair } from './officeStair';
import type { Droplet, Flying } from './pickups';

export { CELLS };

export type CellTuning = { readonly [K in keyof typeof CELLS]: number };

/** Somewhere in the town a cell may lie. */
export interface CellSpot extends Vec3 {
	/** The house it lies against; null out in the open. */
	readonly building: number | null;
}

/** The run's cells, but for those lying about: `Hand.dropped` has them. */
export interface Cells {
	/** What the pilot has on their belt (#3436), in ticks of the tank: up to three canisters' worth. */
	readonly belt: number;
	/** ...and how much of that came in canisters, not droplets: pouring those still mends the Cyclone, till #3435. */
	readonly whole: number;
	/** The pod off a Flower of Life (#3227) in their hand, and the ticks left in it. */
	readonly pod?: number;
	/** The droplets lying about (#3436), and what is on its way to the pilot. */
	readonly droplets?: readonly Droplet[];
	readonly flying?: readonly Flying[];
	/** The Use is pouring into the tank (#3436): how long this canister has been at it (core/hold `fill`). */
	readonly pourMs?: number;
	/** The Use still down did something else (#3436): it pours nothing till it is let go. `held` once it is past a tap. */
	readonly deaf?: 'press' | 'held';
	/** The Use is down on a Flower of Life (#3227): which patch, and how long for (core/hold `pull`). */
	readonly pull?: { readonly patch: number; readonly heldMs: number };
	/** The Use went down to throw it (#2900), and has not been let go: its hold is running (core/hold `throw`). */
	readonly pressed?: true;
	/** Those thrown, calling or spent (#2900, ./decoy). Absent: none yet. */
	readonly thrown?: readonly ThrownCell[];
	/** Until the next turns up (ms); it waits while there are enough. */
	readonly nextMs: number;
	/** How many the town has laid so far: each one's place in the run's random stream. */
	readonly laid: number;
	/** The run's own seed for them. */
	readonly seed: number;
}

export function createTank(t: CellTuning = CELLS): Bar {
	return { level: t.start, max: t.tank };
}

/** What the screen says while the pilot is on the Cyclone with its tank empty (#4095, David's words); null when it says nothing. */
export const emptyWords = ({ drive, tank }: Pick<Run, 'drive' | 'tank'>): string | null =>
	tank && drive?.dry && !drive.dead ? 'Protoculture fuel empty' : null;

/** The tank after `dtMs` with the engine running. */
export function burn(tank: Bar, dtMs: number, t: CellTuning = CELLS): Bar {
	return { ...tank, level: Math.max(0, tank.level - (t.tank * dtMs) / t.rideMs) };
}

/** `cells` with `changes`: one given as undefined is gone from it. */
export function withCells(
	cells: Cells,
	changes: { readonly [K in keyof Cells]?: Cells[K] | undefined }
): Cells {
	const out = { ...cells, ...changes } as Record<string, unknown>;
	for (const k in out) if (out[k] === undefined) delete out[k];
	return out as unknown as Cells;
}

/** `cells` with no pod in the hand. */
export const emptied = (cells: Cells): Cells => withCells(cells, { pod: undefined });

/** Room for less than this in the tank (ticks), about a second's riding, and it is full: nothing is poured in. */
const TOPPED = 0.1;

/** Whether the tank is full, but for a drop: it takes no more. */
export function tankFull(tank: Bar): boolean {
	return tank.max - tank.level < TOPPED;
}

const SPOTS = {
	/** Tries at a house's walls, and the most it keeps. */
	tries: 8,
	perHouse: 3,
	/** Off a wall (m): against it, and clear of its trim. */
	off: 0.45,
	/** Not this near a house's corner (m). */
	corner: 1,
	/** Tries out in the yards, and how far past the outermost house (m). */
	open: 60,
	past: 20,
	/** Nothing solid stands this near one (m). */
	clear: 0.3
} as const;

/** Whether nothing of `solid` stands within `r` of a cell at the spot asked. How far each reaches is worked out once: a town has thousands. */
export function clearOf(solid: readonly Box[], r: number): (at: Vec3) => boolean {
	const kept = solid.map((b) => {
		const e = reachOf(b);
		const { x, y, z } = b.center;
		return { x, z, byX: e.x + r, byZ: e.z + r, low: y - b.half.y, top: y + b.half.y };
	});
	return (at) => {
		for (const k of kept)
			if (
				Math.abs(at.x - k.x) < k.byX &&
				Math.abs(at.z - k.z) < k.byZ &&
				k.low <= at.y + 0.5 &&
				k.top >= at.y + 0.05
			)
				return false;
		return true;
	};
}

/**
 * Everywhere in `layout` a cell may lie, all of it outdoors and off the
 * streets: against the houses' walls, and out in the yards. On a random stream
 * of its own, so nothing else in the town moves.
 */
export function cellSpots(
	layout: CityLayout,
	solid: readonly Box[],
	/** Where none may lie though nothing solid stands there: in a garage or before its door (#2902). */
	taken: (x: number, z: number) => boolean = () => false
): CellSpot[] {
	const rnd = seeded((layout.seed ^ 0x2897_ce) >>> 0);
	const lots = layout.buildings.map((b) => b.lot);
	const clear = clearOf(solid, SPOTS.clear);
	const out: CellSpot[] = [];
	const offRoad = (x: number, z: number) =>
		layout.streets.every((s) => {
			const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
			return (
				Math.abs(across - s.at) > s.width / 2 + SIDEWALK + 0.2 || along < s.from || along > s.to
			);
		});
	const lay = (x: number, z: number, building: number | null): boolean => {
		const at = { x, y: groundTop(layout, x, z), z };
		if (
			!offRoad(x, z) ||
			!clear(at) ||
			taken(x, z) ||
			atOfficeStair(layout.officeStair, x, z, 0.5) ||
			atAlphaWreck(layout.alpha, x, z, 0.5)
		)
			return false;
		out.push({ ...at, building });
		return true;
	};
	lots.forEach((lot, building) => {
		for (let k = 0, kept = 0; k < SPOTS.tries && kept < SPOTS.perHouse; k++) {
			const side = Math.floor(rnd() * 4);
			const f = rnd();
			const along = (a: number, b: number) => a + SPOTS.corner + (b - a - 2 * SPOTS.corner) * f;
			const [x, z] =
				side < 2
					? [side ? lot.x1 + SPOTS.off : lot.x0 - SPOTS.off, along(lot.z0, lot.z1)]
					: [along(lot.x0, lot.x1), side === 2 ? lot.z0 - SPOTS.off : lot.z1 + SPOTS.off];
			if (lay(x, z, building)) kept++;
		}
	});
	const edge = (pick: (r: (typeof lots)[number]) => number, most: typeof Math.max) =>
		most(...lots.map(pick));
	const x0 = edge((r) => r.x0, Math.min) - SPOTS.past;
	const x1 = edge((r) => r.x1, Math.max) + SPOTS.past;
	const z0 = edge((r) => r.z0, Math.min) - SPOTS.past;
	const z1 = edge((r) => r.z1, Math.max) + SPOTS.past;
	for (let k = 0; k < SPOTS.open; k++) {
		const x = x0 + (x1 - x0) * rnd();
		const z = z0 + (z1 - z0) * rnd();
		const by = SPOTS.off;
		if (lots.every((r) => x < r.x0 - by || x > r.x1 + by || z < r.z0 - by || z > r.z1 + by))
			lay(x, z, null);
	}
	return out;
}

/** What laying a cell reads. */
export interface CellTown {
	readonly spots: readonly CellSpot[];
	/** A house that has come down: what lay against it is under it. */
	readonly fallen: (building: number) => boolean;
	/** Where the pilot is. */
	readonly pilot: Vec3;
	/** The run's clock (ms). */
	readonly clock: number;
}

const far = (a: Vec3, b: Vec3, by: number) => Math.hypot(a.x - b.x, a.z - b.z) >= by;

/** The town's cells still lying where they turned up, and still to be had. One the pilot moved is theirs. */
export function cellsOut(hand: Hand, { spots, fallen }: Pick<CellTown, 'spots' | 'fallen'>) {
	return hand.dropped.filter(({ item }) => {
		if (item.kind !== 'cell' || item.spot === undefined) return false;
		const house = spots[item.spot]?.building ?? null;
		return house === null || !fallen(house);
	});
}

/** One more cell laid, away from the pilot and from the rest. The same when the town has nowhere at all. */
function layOne(cells: Cells, hand: Hand, town: CellTown, t: CellTuning) {
	const { spots, fallen, pilot, clock } = town;
	const lying = hand.dropped.filter((d) => d.item.kind === 'cell');
	const free = spots.flatMap((s, k) =>
		(s.building === null || !fallen(s.building)) && lying.every((d) => far(d.at, s, 1))
			? [{ s, k }]
			: []
	);
	const away = free.filter(({ s }) => far(s, pilot, t.away));
	const apart = away.filter(({ s }) => lying.every((d) => far(d.at, s, t.apart)));
	const from = [apart, away, free].find((l) => l.length);
	if (!from) return { cells, hand };
	const rnd = seeded((cells.seed ^ Math.imul(cells.laid + 1, 0x9e37_79b1)) >>> 0);
	const { s, k } = from[Math.floor(rnd() * from.length)]!;
	const { x, y, z } = s;
	return {
		cells: { ...cells, laid: cells.laid + 1, nextMs: t.everyMs },
		hand: drop(hand, { kind: 'cell', spot: k }, { x, y, z }, rnd() * Math.PI * 2, clock)
	};
}

/** The cells lying about as a run starts. */
export function firstCells(hand: Hand, town: CellTown, seed: number, t: CellTuning = CELLS) {
	let now: { cells: Cells; hand: Hand } = {
		cells: { belt: 0, whole: 0, nextMs: t.everyMs, laid: 0, seed },
		hand
	};
	for (let n = 0; n < t.out; n++) now = layOne(now.cells, now.hand, town, t);
	return now;
}

/** The town's cells `dtMs` on: another when one is due, or at once with none left to find. */
export function stepCells(
	cells: Cells,
	hand: Hand,
	town: CellTown,
	dtMs: number,
	t: CellTuning = CELLS
): { cells: Cells; hand: Hand } {
	const out = cellsOut(hand, town).length;
	if (out >= t.most) return { cells, hand };
	const nextMs = cells.nextMs - dtMs;
	if (out && nextMs > 0) return { cells: { ...cells, nextMs }, hand };
	return layOne(cells, hand, town, t);
}
