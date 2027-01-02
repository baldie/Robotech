import { officePlanned } from '../city/office';
import { shopFitPlanned } from '../city/shopFit';
/**
 * What the pilot on foot (#222) stands on and runs into, in Macross City:
 * the city's own collision (core/city/biome cityProxies: buildings, cars,
 * terraces, stairs, the hold) and the raised ground the machines' collision
 * leaves out (core/city/ground footGround, #592: the sidewalks, the lawns, the
 * median), with one change. At a building's door its solid
 * shell gives way to its inside (core/city/interior): the outer walls with the
 * street doors cut through, the floors, the inner walls and the stair core, so
 * the pilot walks in through a door and up the stairs. And one more: every
 * flight out of doors (core/world/structure cityFlights) is the walk surface
 * every flight shares in place of its steps (#992), so the pilot climbs it as
 * smoothly as a building's stair; the machines still climb the steps.
 *
 * The city's boxes are bucketed on a grid once; the buildings' insides are
 * streamed round the pilot (#410, core/city/stream): built ahead of need as
 * the pilot nears, let go at range, the same every time. Engine-free.
 */
import type { Box } from '../collision/proxy';
import type { Interior } from '../city/interior';
import { footGround } from '../city/ground';
import type { CityLayout } from '../city/layout';
import {
	createInteriorStream,
	INTERIOR_STREAM,
	type InteriorStream,
	type StreamTuning
} from '../city/stream';
import { townRoofs } from '../earth/roofs';
import { rotateVector } from '../math';
import { walkSurface } from '../world/flight';
import { cityFlights, type CityFlight } from '../world/structure';
import { roomDoorways } from './camera';
import { boxOf, furnitureBoxes } from './furniture';
import type { Placement } from '../city/dressing';

/** Grid cell (m) for the city's boxes. */
const CELL = 16;
/** Boxes wider than this go on the always-list rather than the grid: the hold's slabs. */
const HUGE = 400;
/** How far past its lot a building's inside stands in for its shell (m). */
export const LOT_MARGIN = 1.5;

export interface FootWorld {
	readonly layout: CityLayout;
	/** The insides, streamed round a focus (#410). */
	readonly interiors: InteriorStream;
	/**
	 * Every box the pilot could touch within `reach` of (x, z), between heights
	 * y0 and y1: the city's, with the inside of any building it is at in place
	 * of its shell. The same array object is reused: copy what you keep.
	 */
	near(x: number, z: number, reach: number, y0: number, y1: number): readonly Box[];
	/** The doorways between the rooms of the buildings near, as the shoulder camera meets them (#3288). */
	doorways(x: number, z: number): readonly Box[];
	/** The buildings whose lot, grown by `margin` (LOT_MARGIN by default), holds (x, z). */
	at(x: number, z: number, margin?: number): readonly number[];
	/** A building's inside: held by the stream, or built there and then. */
	interior(id: number): Interior;
}

/** The world-axis half-size of a box (exact upright, generous turned). */
function extent(b: Box) {
	const r = (v: { x: number; y: number; z: number }) => {
		const w = rotateVector(b.orientation, v);
		return { x: Math.abs(w.x), y: Math.abs(w.y), z: Math.abs(w.z) };
	};
	const a = r({ x: b.half.x, y: 0, z: 0 });
	const c = r({ x: 0, y: b.half.y, z: 0 });
	const d = r({ x: 0, y: 0, z: b.half.z });
	return { x: a.x + c.x + d.x, y: a.y + c.y + d.y, z: a.z + c.z + d.z };
}

/** A box's place and size, to know a flight's step in the city's box set by. */
const keyOf = (b: Box) =>
	[b.center.x, b.center.y, b.center.z, b.half.x, b.half.y, b.half.z]
		.map((v) => v.toFixed(4))
		.join(',');

/**
 * The city's boxes without the flights' steps (#992): the pilot stands on
 * each flight's walk surface instead, up to the top step, which it keeps
 * (but for a smooth one's, whose slope runs on to its end, #2676). The buildings' parts lead and are kept
 * whatever they are, so their indices stay the shells'.
 */
export function withoutSteps(
	cityBoxes: readonly Box[],
	flights: readonly CityFlight[],
	layout: CityLayout
): Box[] {
	// All but the top step: level with the head, it is the floor past it, on to the end.
	const steps = new Set(
		flights.flatMap((f) =>
			f.steps
				.filter((b) => f.flight.smooth || b.center.y + b.half.y < f.flight.y1 - 1e-6)
				.map(keyOf)
		)
	);
	if (steps.size === 0) return [...cityBoxes];
	const parts = layout.buildings.reduce((n, b) => n + b.parts.length, 0);
	return cityBoxes.filter((b, i) => i < parts || !steps.has(keyOf(b)));
}

/**
 * `proxies` is `cityProxies(layout)`, whose first boxes are the buildings'
 * parts, building by building, part by part: those are the shells an inside
 * replaces. The raised ground goes on after them.
 */
/**
 * The building the pilot is at (render/city/footStage draws its inside, furnished):
 * of those whose lots hold the spot (`FootWorld.at`), the one whose door is near,
 * else the first; on no lot, the near door's building; -1 for none.
 */
export function pickBuilding(on: readonly number[], door: number | null): number {
	if (!on.length) return door ?? -1;
	return door !== null && on.includes(door) ? door : on[0]!;
}

export function createFootWorld(
	layout: CityLayout,
	cityBoxes: readonly Box[],
	options: {
		readonly offices?: boolean;
		readonly stream?: StreamTuning;
		/** The raised ground (#592): the city world's GROUND layer (core/world/city), `footGround` when absent. */
		readonly ground?: readonly Box[];
		/** The flights out of doors (#992): `cityFlights(layout)` when absent. */
		readonly flights?: readonly CityFlight[];
		/**
		 * The shop shelves (#1061, standard since #1305): a
		 * floor's shelves, solid as furniture. None when absent.
		 */
		readonly shelves?: ((inside: Interior, k: number) => readonly Placement[]) | undefined;
	} = {}
): FootWorld {
	const flights = options.flights ?? cityFlights(layout);
	const proxies: readonly Box[] = [
		...withoutSteps(cityBoxes, flights, layout),
		...(options.ground ?? footGround(layout)),
		...flights.flatMap((f) => walkSurface(f.flight))
	];
	const interiors = createInteriorStream(layout, options.stream ?? INTERIOR_STREAM);
	// The index of each building's first part among the proxies.
	const first: number[] = [];
	let n = 0;
	for (const b of layout.buildings) {
		first.push(n);
		n += b.parts.length;
	}
	const shellOf = new Map<number, number>();
	layout.buildings.forEach((b, i) => b.parts.forEach((_, k) => shellOf.set(first[i]! + k, i)));

	const always: number[] = [];
	const grid = new Map<number, number[]>();
	const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
	const ext = proxies.map(extent);
	proxies.forEach((b, i) => {
		const e = ext[i]!;
		if (e.x > HUGE || e.z > HUGE) {
			always.push(i);
			return;
		}
		const x0 = Math.floor((b.center.x - e.x) / CELL),
			x1 = Math.floor((b.center.x + e.x) / CELL);
		const z0 = Math.floor((b.center.z - e.z) / CELL),
			z1 = Math.floor((b.center.z + e.z) / CELL);
		for (let cx = x0; cx <= x1; cx++)
			for (let cz = z0; cz <= z1; cz++) {
				const k = key(cx, cz);
				let list = grid.get(k);
				if (!list) grid.set(k, (list = []));
				list.push(i);
			}
	});

	const lotHolds = (id: number, x: number, z: number, margin: number) => {
		const l = layout.buildings[id]!.lot;
		return x >= l.x0 - margin && x <= l.x1 + margin && z >= l.z0 - margin && z <= l.z1 + margin;
	};
	// Each building on the grid by its whole lot (#1516), not by its shell's boxes: a
	// depot's bunker room runs under its apron, past the blockhouse, and found only by
	// the shell's cells the room was nobody's there, so its inside was not drawn.
	const lots = new Map<number, number[]>();
	layout.buildings.forEach((b, id) => {
		const l = b.lot;
		for (let cx = Math.floor(l.x0 / CELL); cx <= Math.floor(l.x1 / CELL); cx++)
			for (let cz = Math.floor(l.z0 / CELL); cz <= Math.floor(l.z1 / CELL); cz++) {
				const k = key(cx, cz);
				let list = lots.get(k);
				if (!list) lots.set(k, (list = []));
				list.push(id);
			}
	});
	/** The buildings whose lots, grown by `margin`, hold (x, z), by their lots' grid cells. */
	function at(x: number, z: number, margin = LOT_MARGIN): number[] {
		const out: number[] = [];
		// Every cell within the margin: a lot's edge may lie on a cell's.
		for (let cx = Math.floor((x - margin) / CELL); cx <= Math.floor((x + margin) / CELL); cx++)
			for (let cz = Math.floor((z - margin) / CELL); cz <= Math.floor((z + margin) / CELL); cz++)
				for (const id of lots.get(key(cx, cz)) ?? []) {
					// A fallen building (#454) is rubble: nothing to be at, nothing to open.
					if (!out.includes(id) && lotHolds(id, x, z, margin) && !interiors.isClosed(id))
						out.push(id);
				}
		return out;
	}
	/** Which parts of a building have floors: those are hollow; a sealed crown stays solid. */
	const hollows = new WeakMap<Interior, ReadonlySet<number>>();
	const hollow = (inside: Interior) => {
		let parts = hollows.get(inside);
		if (!parts) hollows.set(inside, (parts = new Set(inside.floors.map((f) => f.part))));
		return parts;
	};

	// Office interiors (#374): each floor's furniture, built the first time it is near.
	// A badly hurt building's are its wreck (#531): kept apart, so the change is seen at once.
	const furniture = new WeakMap<Interior, (readonly Box[] | undefined)[]>();
	const wreckage = new WeakMap<Interior, (readonly Box[] | undefined)[]>();
	const furnitureOf = (inside: Interior, k: number): readonly Box[] => {
		const wrecked = interiors.isWrecked(inside.id);
		const cache = wrecked ? wreckage : furniture;
		let floors = cache.get(inside);
		if (!floors) cache.set(inside, (floors = []));
		if (!floors[k]) {
			const t = (globalThis as any).__realNow?.() ?? 0, d = (globalThis as any).document?.body;
			const held = interiors.held().includes(inside.id), was = `${officePlanned(inside, k)}/${shopFitPlanned(inside, k)}`;
			floors[k] = furnitureBoxes(inside, k, wrecked);
			const l = layout.buildings[inside.id]!.lot;
			if (d) d.dataset['plan' + inside.id + '_' + k] = `held:${held} was:${was} ms:${(((globalThis as any).__realNow?.() ?? 0) - t).toFixed(1)} at:${l.x0 | 0},${l.z0 | 0}`;
		}
		return floors[k]!;
	};
	// The shop shelves (#1061): each floor's, built the first time it is near.
	const shelfBoxes = new WeakMap<Interior, (readonly Box[] | undefined)[]>();
	const shelvesOf = options.shelves;
	const shelvesAt = (inside: Interior, k: number): readonly Box[] => {
		if (!shelvesOf) return [];
		let floors = shelfBoxes.get(inside);
		if (!floors) shelfBoxes.set(inside, (floors = []));
		return (floors[k] ??= shelvesOf(inside, k).flatMap((p) => {
			const b = boxOf(p, inside.floors[k]!);
			return b ? [b] : [];
		}));
	};

	// The doorways between each building's rooms (#3288), made the first time it is near.
	const doorways = new WeakMap<Interior, readonly Box[]>();

	// What stands on a small town's roofs (#3299): nobody walks up to one, but the Cyclone's armour jumps.
	const roofs = townRoofs(layout);
	const out: Box[] = [];
	let stamp = 0;
	const seen = new Uint32Array(proxies.length);
	const overlapsY = (b: Box, e: { y: number }, y0: number, y1: number) =>
		b.center.y + e.y >= y0 && b.center.y - e.y <= y1;
	return {
		layout,
		interiors,
		at,
		interior: (id) => interiors.interiorFor(id),
		doorways(x, z) {
			return at(x, z).flatMap((id) => {
				const inside = interiors.interiorFor(id);
				let closed = doorways.get(inside);
				if (!closed) doorways.set(inside, (closed = roomDoorways(inside.floors)));
				return closed;
			});
		},
		near(x, z, reach, y0, y1) {
			out.length = 0;
			stamp++;
			// The insides that stand in for their shells here.
			const opened = new Map<number, ReadonlySet<number>>();
			for (const id of at(x, z)) {
				const inside = interiors.interiorFor(id);
				opened.set(id, hollow(inside));
				inside.floors.forEach((f, k) => {
					if (f.y - 0.5 > y1 || f.ceiling + 0.5 < y0) return;
					for (const b of f.boxes) out.push(b);
					if (options.offices)
						for (const b of furnitureOf(inside, k))
							if (
								Math.abs(b.center.x - x) < reach + b.half.x + b.half.z &&
								Math.abs(b.center.z - z) < reach + b.half.x + b.half.z
							)
								out.push(b);
					for (const b of shelvesAt(inside, k))
						if (
							Math.abs(b.center.x - x) < reach + b.half.x + b.half.z &&
							Math.abs(b.center.z - z) < reach + b.half.x + b.half.z
						)
							out.push(b);
				});
				for (const b of inside.stair.boxes)
					if (overlapsY(b, b.half, y0 - 0.5, y1 + 0.5)) out.push(b);
				// Open wells' flights and rails, and the roof the stair comes out on (#409).
				for (const w of inside.wells)
					for (const b of w.boxes) if (overlapsY(b, b.half, y0 - 0.5, y1 + 0.5)) out.push(b);
				for (const b of roofs[id] ?? []) if (overlapsY(b, b.half, y0, y1)) out.push(b);
				for (const b of inside.roof?.boxes ?? [])
					if (overlapsY(b, b.half, y0 - 0.5, y1 + 0.5)) out.push(b);
			}
			const cx0 = Math.floor((x - reach) / CELL),
				cx1 = Math.floor((x + reach) / CELL);
			const cz0 = Math.floor((z - reach) / CELL),
				cz1 = Math.floor((z + reach) / CELL);
			const take = (i: number) => {
				if (seen[i] === stamp) return;
				seen[i] = stamp;
				const b = proxies[i]!;
				const e = ext[i]!;
				if (!overlapsY(b, e, y0, y1)) return;
				if (Math.abs(b.center.x - x) > e.x + reach || Math.abs(b.center.z - z) > e.z + reach)
					return;
				const id = shellOf.get(i);
				if (id !== undefined && opened.get(id)?.has(i - first[id]!)) return;
				out.push(b);
			};
			for (let cx = cx0; cx <= cx1; cx++)
				for (let cz = cz0; cz <= cz1; cz++) for (const i of grid.get(key(cx, cz)) ?? []) take(i);
			for (const i of always) take(i);
			return out;
		}
	};
}
