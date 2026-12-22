/**
 * Interiors streamed round the pilot (#410). David, 2026-12-09: "enables
 * players to enter more of those buildings. Once the building is enterable
 * its layout should be the same for the rest of that session. If the building
 * is far away, we don't need to have all that geometry loaded."
 *
 * Every building in Macross City has an inside and a street door to it
 * (interior.ts). What this adds is when they are built: every building whose
 * lot comes within `load` metres of the focus (the pilot on foot, or the
 * Veritech low over the street) is built ahead of need, a slice at a time
 * (interiorBuild), nearest first, within a few milliseconds a frame; it is
 * held until its lot is `drop` metres away, then let go. The gap between the
 * two is the hysteresis: walking to and fro across one line never rebuilds.
 *
 * The same inside comes back every time: a building's is built from the
 * city's seed and its own index alone (interiorSeed), so one let go at range
 * and built again on the way back is the same to the bit, for the session and
 * for any reload of the same city.
 *
 * Asked for a building it does not hold (a door just out of reach, a test),
 * it builds it there and then, as before #410, and keeps the last few of
 * those (`keep`). Engine-free.
 */
import {
	interiorBuild,
	walkDoor,
	type Interior,
	type Interiors,
	type StreetDoor
} from './interior';
import type { CityLayout, PrefabPlace } from './layout';

export interface StreamTuning {
	/** Metres from the focus to a lot: closer, and its inside is built ahead of need. */
	readonly load: number;
	/** Metres from the focus to a lot: farther, and a held inside is let go. */
	readonly drop: number;
	/** Insides built on demand outside the focus's reach, kept least recently used out first. */
	readonly keep: number;
}

/**
 * The stream's reach. A street is 20-odd metres kerb to kerb, so 45 m holds the
 * buildings across the street and the next along; 70 m lets go of them once
 * the pilot is well down the block. Pacing guess, not yet seen by David.
 */
export const INTERIOR_STREAM: StreamTuning = { load: 45, drop: 70, keep: 6 };

/** `?interiors=off` (#410): nothing ahead of need, the last six kept, as before. */
export const NO_STREAM: StreamTuning = { load: 0, drop: 0, keep: 6 };

/**
 * Every building's inside (#629, standard since #919): built out to where
 * a window still reads from the street (the haze starts at 90 m), and let go
 * a little past it. Low power reaches less far: fewer insides held and drawn.
 * Pacing guess, not yet seen by David; the PR measures what it costs.
 */
export const ALL_INTERIORS = {
	desktop: { load: 150, drop: 180, keep: 6 },
	lowPower: { load: 90, drop: 110, keep: 6 }
} as const satisfies Record<string, StreamTuning>;

export const allInteriors = (lowPower: boolean): StreamTuning =>
	lowPower ? ALL_INTERIORS.lowPower : ALL_INTERIORS.desktop;

/**
 * Of the held buildings, those whose whole inside is drawn with every building
 * inside on (#629): within `reach` of (x, z), nearest first; never a depot
 * (#446, its own prefab), and never a fallen one (the stream holds none).
 */
export function drawnAround(
	stream: Pick<InteriorStream, 'held' | 'lotDistance'>,
	layout: CityLayout,
	x: number,
	z: number,
	reach: number
): number[] {
	return (
		stream
			.held()
			// A sealed prefab has no inside; a walk-in one's (#1381) is drawn as any building's.
			.filter((id) => !layout.buildings[id]?.depot && !sealedPrefab(layout.buildings[id]?.prefab))
			.map((id) => ({ id, d: stream.lotDistance(id, x, z) }))
			.filter((n) => n.d <= reach)
			.sort((p, q) => p.d - q.d || p.id - q.id)
			.map((n) => n.id)
	);
}

/** A street door of a held building, `d` metres on plan from where it was asked. */
export interface NearDoor {
	readonly id: number;
	readonly door: StreetDoor;
	readonly d: number;
}

export interface InteriorStream extends Interiors {
	/** Stream round (x, z): queue what came into reach, let go of what left it. */
	focus(x: number, z: number): void;
	/** Stop streaming (the pilot back in the machine): what is held stays until the next focus moves away. */
	unfocus(): void;
	/**
	 * Build queued insides, nearest first, a slice at a time, until `budgetMs`
	 * is spent (by `now`, performance.now by default). At least one slice runs
	 * when anything waits. Returns the slices run.
	 */
	step(budgetMs: number, now?: () => number): number;
	/** Is this building's inside built and held? */
	has(id: number): boolean;
	/** The building's inside if it is held, else null: never builds. */
	peek(id: number): Interior | null;
	/** The buildings held now. */
	held(): number[];
	/** How many wait to be built. */
	readonly pending: number;
	/**
	 * The street doors of the held buildings within `reach` metres on plan of
	 * (x, z), nearest first. Where a shutter (#420) or a door cut goes. With
	 * them the party-wall doorways (#1065), which take a cut but no shutter.
	 */
	doorsNear(x: number, z: number, reach: number): NearDoor[];
	/** Metres on plan from (x, z) to a building's lot: 0 on it. */
	lotDistance(id: number, x: number, z: number): number;
	/** The longest slice so far, ms: what a frame can be asked to absorb. */
	readonly worstSliceMs: number;
	/**
	 * A building fallen (#454): rubble has no inside. Let go of it, never
	 * build it again, and offer none of its doors, until `reopen` (a new run).
	 */
	close(id: number): void;
	isClosed(id: number): boolean;
	/**
	 * A building badly hurt (#531): its offices are wrecked from now on
	 * (core/city/wreck), until `reopen` (a new run).
	 */
	wreck(id: number): void;
	isWrecked(id: number): boolean;
	/** A new run: every building stands, whole, and can be entered, again. */
	reopen(): void;
}

interface Job {
	readonly id: number;
	readonly steps: Generator<readonly StreetDoor[] | null, Interior, void>;
}

export function createInteriorStream(
	layout: CityLayout,
	tuning: StreamTuning = INTERIOR_STREAM
): InteriorStream {
	const lots = layout.buildings.map((b) => b.lot);
	const held = new Map<number, Interior>();
	const jobs = new Map<number, Job>();
	/** Held, or queued, within `drop` of the focus: never evicted for `keep`. */
	const pinned = new Set<number>();
	/** Fallen (#454): no inside, no doors. */
	const closed = new Set<number>();
	/** Badly hurt (#531): wrecked inside. */
	const wrecked = new Set<number>();
	let focus: { x: number; z: number } | null = null;
	let built = 0;
	let worstSliceMs = 0;

	const lotDistance = (id: number, x: number, z: number) => {
		const l = lots[id]!;
		const dx = Math.max(l.x0 - x, 0, x - l.x1);
		const dz = Math.max(l.z0 - z, 0, z - l.z1);
		return Math.hypot(dx, dz);
	};

	/** Least recently used out first, of those the focus does not pin. */
	function evict() {
		let loose = 0;
		for (const id of held.keys()) if (!pinned.has(id)) loose++;
		for (const id of held.keys()) {
			if (loose <= tuning.keep) break;
			if (pinned.has(id)) continue;
			held.delete(id);
			loose--;
		}
	}

	function hold(id: number, inside: Interior) {
		held.delete(id);
		held.set(id, inside);
		evict();
	}

	function finish(job: Job): Interior {
		for (;;) {
			const r = job.steps.next();
			if (r.done) {
				jobs.delete(job.id);
				built++;
				hold(job.id, r.value);
				return r.value;
			}
		}
	}

	return {
		interiorFor(id) {
			const inside = held.get(id);
			if (inside) {
				hold(id, inside);
				return inside;
			}
			const job = jobs.get(id) ?? { id, steps: interiorBuild(layout, id) };
			jobs.set(id, job);
			return finish(job);
		},
		get built() {
			return built;
		},
		get size() {
			return held.size;
		},
		get pending() {
			return jobs.size;
		},
		get worstSliceMs() {
			return worstSliceMs;
		},
		focus(x, z) {
			focus = { x, z };
			pinned.clear();
			if (tuning.load <= 0) {
				evict();
				return;
			}
			lots.forEach((_, id) => {
				if (closed.has(id)) return;
				const d = lotDistance(id, x, z);
				if (d <= tuning.drop && (held.has(id) || jobs.has(id))) pinned.add(id);
				if (d <= tuning.load) {
					pinned.add(id);
					if (!held.has(id) && !jobs.has(id))
						jobs.set(id, { id, steps: interiorBuild(layout, id) });
				}
			});
			// What left the drop line: its build dropped, and the held let go.
			for (const id of [...jobs.keys()]) if (!pinned.has(id)) jobs.delete(id);
			for (const id of [...held.keys()])
				if (!pinned.has(id) && lotDistance(id, x, z) > tuning.drop) held.delete(id);
			evict();
		},
		unfocus() {
			focus = null;
			jobs.clear();
		},
		// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is built per frame
		step(budgetMs, now = () => performance.now()) {
			if (!jobs.size) return 0;
			const at = focus;
			const order = [...jobs.values()];
			if (at) order.sort((p, q) => lotDistance(p.id, at.x, at.z) - lotDistance(q.id, at.x, at.z));
			const start = now();
			let slices = 0;
			for (const job of order) {
				for (;;) {
					const t0 = now();
					if (slices > 0 && t0 - start >= budgetMs) return slices;
					const r = job.steps.next();
					slices++;
					worstSliceMs = Math.max(worstSliceMs, now() - t0);
					if (r.done) {
						jobs.delete(job.id);
						built++;
						hold(job.id, r.value);
						break;
					}
				}
			}
			return slices;
		},
		close(id) {
			closed.add(id);
			held.delete(id);
			jobs.delete(id);
			pinned.delete(id);
		},
		isClosed: (id) => closed.has(id),
		wreck(id) {
			wrecked.add(id);
		},
		isWrecked: (id) => wrecked.has(id),
		reopen() {
			closed.clear();
			wrecked.clear();
		},
		has: (id) => held.has(id),
		peek: (id) => held.get(id) ?? null,
		held: () => [...held.keys()],
		lotDistance,
		doorsNear(x, z, reach) {
			const out: NearDoor[] = [];
			for (const [id, inside] of held) {
				if (lotDistance(id, x, z) > reach) continue;
				for (const door of inside.doors) {
					// And the party-wall doorways (#1065): the lobby through one is drawn, its facade cut.
					if (!walkDoor(door) && door.party === undefined) continue;
					const d = distanceToDoor(door, x, z);
					if (d <= reach) out.push({ id, door, d });
				}
			}
			return out.sort((p, q) => p.d - q.d);
		}
	};
}

/** Metres on plan from (x, z) to the nearest point of a door's opening. */
export function distanceToDoor(d: StreetDoor, x: number, z: number): number {
	const ax = d.a[0],
		az = d.a[1];
	const dx = d.b[0] - ax,
		dz = d.b[1] - az;
	const l2 = dx * dx + dz * dz || 1;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
	return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/**
 * The lobbies drawn round the pilot (#410): the neighbours' ground floors,
 * seen through their street doors standing open. A door within `open` metres
 * opens; one open stays open out to `close`. Only doors within `height` of
 * the pilot's feet: from an upper floor or a roof, the street's doors stay
 * shut. Pacing guess, not yet seen by David.
 */
export const LOBBIES = {
	open: 35,
	close: 42,
	height: 6,
	max: 3,
	maxLowPower: 2,
	/**
	 * The lobbies' triangles at most, drawn together. The desktop's is what the
	 * heaviest city (436,079), the broken glass at its cap (9,912) and the
	 * effects' slice (2,000, core/city/fxBudget, #519) leave under the 450,000
	 * line; low power has room to spare, and keeps it.
	 * The street doors' shutters (#420) come out of it: a frame's lobbies
	 * and shutters together stay under it.
	 */
	triangles: { desktop: 2_000, lowPower: 4_000 }
} as const;

/**
 * Of `ids` (nearest first), those drawn: each whose triangles (`cost`, or
 * undefined while it is still being built) still fit under `cap` with the
 * nearer ones drawn. One too big is passed over for a smaller one farther on.
 */
export function fitLobbies(
	ids: readonly number[],
	cost: (id: number) => number | undefined,
	cap: number
): number[] {
	const out: number[] = [];
	let spent = 0;
	for (const id of ids) {
		const n = cost(id);
		if (n === undefined || spent + n > cap) continue;
		spent += n;
		out.push(id);
	}
	return out;
}

/**
 * Which neighbours' lobbies to draw from (x, y, z), nearest first: held
 * buildings with a street door in reach, not `current` (whose whole inside is
 * drawn), `before` those drawn last frame (the hysteresis).
 */
export function pickLobbies(
	stream: Pick<InteriorStream, 'doorsNear'>,
	x: number,
	y: number,
	z: number,
	current: number,
	before: readonly number[],
	lowPower: boolean
): number[] {
	const out: number[] = [];
	const max = lowPower ? LOBBIES.maxLowPower : LOBBIES.max;
	for (const n of stream.doorsNear(x, z, LOBBIES.close)) {
		if (out.length >= max) break;
		if (n.id === current || out.includes(n.id)) continue;
		// A door up a storey (#996) opens onto no lobby: its floor is no ground floor.
		if (n.door.onto) continue;
		if (Math.abs(n.door.y0 - y) > LOBBIES.height) continue;
		if (n.d <= LOBBIES.open || before.includes(n.id)) out.push(n.id);
	}
	return out;
}

/**
 * The street doors to cut open in the facade, at most `max`: `first` (the
 * door the pilot is at) first, then the drawn lobbies' doors, nearest first.
 */
export function pickCuts(
	stream: Pick<InteriorStream, 'doorsNear'>,
	x: number,
	z: number,
	first: StreetDoor | null,
	lobbies: readonly number[],
	max: number
): StreetDoor[] {
	const out: StreetDoor[] = first ? [first] : [];
	if (!lobbies.length) return out;
	for (const n of stream.doorsNear(x, z, LOBBIES.close)) {
		if (out.length >= max) break;
		if (lobbies.includes(n.id) && n.door !== first) out.push(n.door);
	}
	return out;
}

/** A pre-built building with no inside (#1295): sealed, not one you walk into (#1381). */
const sealedPrefab = (p: PrefabPlace | undefined): boolean => !!p && !p.open;
