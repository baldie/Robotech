/**
 * Your last wreck (#4018, Experimental): lose a run on Earth and the next one has your
 * burnt-out Cyclone lying where you went down, with half of the scrap you had in it. It is
 * salvaged like any other spot (./scrapStep), and there is only ever one: lost again
 * before it is reached, the new one is there instead.
 *
 * It is one more of the town's Cyclones, nowhere until a run starts with it and blown from
 * then on, so all that knows a burnt-out one knows it: it is solid, drawn, and no use. One
 * run leaves it to the next as plain data (net/start `RunStart.wreck`), which the page
 * only carries: a reload may bring another town, and has none.
 *
 * Finding your own wreck is invented; salvaging them is David's rule for Earth (#3438).
 *
 * Engine-free. Every number is the card's or the builder's guess (taste:pacing), not yet
 * seen by David.
 */
import { groundTop } from '../city/ground';
import type { CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { ParkedCar } from '../drive';
import { clamp, type Vec3 } from '../math';
import type { Run, RunRules } from '../run';
import { atAlphaWreck } from './alphaWreck';
import { clearOf } from './cells';
import { atFlowers } from './flowers';
import { atGarage } from './garage';
import { outwards, RINGS } from './land';
import { atOfficeStair } from './officeStair';
import { shining, type ScrapPlace } from './scrap';
import { atTruck } from './trucks';

export const LAST_WRECK = {
	/** This much of the scrap the pilot had is in it, and never more than `most`: what one wave beaten puts in the town. */
	share: 0.5,
	most: 12,
	/** Nothing stands this near its middle (m): its own length, and room to walk round it. */
	clear: 1.7,
	/** It lies this far from a building's walls (m), from where a run starts and from anything else kept clear. */
	walls: 2,
	start: 5,
	off: 1.5,
	/** Clear ground is looked for in rings this far apart (m), as far out as this. */
	ring: 0.75,
	far: 150,
	/** What is worth having is this far up it (m): over it, lying on its side. */
	up: 0.62
} as const;

/** `?lastwreck=on`, Options > Experimental > Your last wreck. `sim`. */
export function pickLastWreck(search: string): boolean {
	return new URLSearchParams(search).get('lastwreck')?.trim().toLowerCase() === 'on';
}

/** What one run leaves the next (net/start `RunStart.wreck`): plain data. */
export interface LastWreck {
	/** Where they went down. */
	readonly x: number;
	readonly z: number;
	/** The way it lies (radians, 0 = +z). */
	readonly heading: number;
	/** The scrap in it. */
	readonly scrap: number;
}

/** One of the right shape, off the wire. */
export function isLastWreck(x: unknown): x is LastWreck {
	if (typeof x !== 'object' || x === null) return false;
	const { x: east, z, heading, scrap } = x as Record<string, unknown>;
	return (
		[east, z, heading].every((v) => typeof v === 'number' && Number.isFinite(v)) &&
		Number.isInteger(scrap) &&
		(scrap as number) >= 0 &&
		(scrap as number) <= LAST_WRECK.most
	);
}

/** The town's wreck, in its rules: which drivable car it is, and the clear ground nearest a spot. */
export interface WreckRules {
	readonly id: number;
	/** ...and off each of `starts`, where the run begins. */
	readonly clear: (at: Spot, starts: readonly Spot[]) => Vec3;
}
type Spot = { readonly x: number; readonly z: number };

/** Its place among those scrap can be in: on `car`, wherever that comes to lie. */
export const wreckPlace = ({ id, x, y, z }: ParkedCar): ScrapPlace => ({
	part: { kind: 'cyclone', x, y, z, yaw: 0, up: true, floor: y },
	car: { id, ahead: 0 },
	wreck: true
});
const placeIn = (rules: RunRules): number =>
	rules.scrap?.places.findIndex((p) => 'part' in p && p.wreck) ?? -1;

/** What `run` leaves the next one: where it was lost, or, not lost, the wreck it had and what is left in that. Null for nothing. */
export function lastWreck(run: Run, rules: RunRules): LastWreck | null {
	const { scrap } = run;
	if (!rules.scrap?.wreck || !scrap || run.opening) return null;
	const { id } = rules.scrap.wreck;
	const { mia } = run.death;
	if (!mia) {
		const was = run.cars?.find((c) => c.id === id);
		if (!was) return null;
		const place = placeIn(rules);
		const left = scrap.spots.some((s) => s.place === place && shining(s));
		return { x: was.x, z: was.z, heading: was.heading, scrap: left ? (scrap.wreck ?? 0) : 0 };
	}
	const had = (scrap.loose ?? []).reduce((n, p) => n + p.worth, scrap.have);
	const { share, most } = LAST_WRECK;
	return {
		x: mia.at.x,
		z: mia.at.z,
		heading: run.drive?.heading ?? run.foot?.yaw ?? 0,
		scrap: Math.min(most, Math.floor(had * share))
	};
}

/** `run`, just begun, with `wreck` lying in its town. */
export function layWreck(run: Run, rules: RunRules, wreck: LastWreck): Run {
	const kit = rules.scrap;
	if (!kit?.wreck || !run.scrap || run.opening) return run;
	const { id, clear } = kit.wreck;
	const begun = run.drive ?? run.foot?.position ?? run.craft.position;
	const at = { id, ...clear(wreck, [begun, ...(run.cars ?? [])]), heading: wreck.heading };
	const cars = [
		...(run.cars ?? []).filter((c) => c.id !== id),
		{ ...at, health: 0, dead: true, blown: true as const }
	];
	if (!wreck.scrap) return { ...run, cars };
	const place = placeIn(rules);
	const spots = [...run.scrap.spots.filter((s) => s.place !== place), { place }];
	return { ...run, cars, scrap: { ...run.scrap, spots, wreck: wreck.scrap } };
}

/**
 * The clear ground nearest any spot of the town, for the wreck to lie on: outdoors, off
 * everything of `solid`, out of the garages' and trucks' way, clear of where the run
 * begins, and never out on the bare sand. Worked out as it is asked for.
 */
export function clearGround(layout: CityLayout, solid: () => readonly Box[]): WreckRules['clear'] {
	const { clear, walls, start, off, ring, far } = LAST_WRECK;
	return (asked, starts) => {
		const stands = clearOf(solid(), clear);
		const free = (x: number, z: number) =>
			outwards(x, z) <= RINGS.sand[0] &&
			layout.buildings.every(
				({ lot: l }) => x < l.x0 - walls || x > l.x1 + walls || z < l.z0 - walls || z > l.z1 + walls
			) &&
			starts.every((s) => Math.hypot(s.x - x, s.z - z) >= start) &&
			!atGarage(layout.garages, x, z, off) &&
			!atTruck(layout.trucks, x, z, off) &&
			!atFlowers(layout.flowers, x, z, off) &&
			!atOfficeStair(layout.officeStair, x, z, off) &&
			!atAlphaWreck(layout.alpha, x, z, off) &&
			stands({ x, y: groundTop(layout, x, z), z });
		const from = offSand(asked);
		for (let r = 0; r <= far; r += ring) {
			const many = Math.max(1, Math.ceil((2 * Math.PI * r) / ring));
			for (let k = 0; k < many; k++) {
				const way = (k / many) * 2 * Math.PI;
				const [x, z] = [from.x + Math.sin(way) * r, from.z + Math.cos(way) * r];
				if (free(x, z)) return { x, y: groundTop(layout, x, z), z };
			}
		}
		return { ...from, y: groundTop(layout, from.x, from.z) };
	};
}

/** `p`, brought straight in to where the bare sand begins if it is out on it. */
function offSand({ x, z }: Spot): Spot {
	const k = Math.min(1, RINGS.sand[0] / Math.max(outwards(x, z), 1));
	const mid = clamp(x, -RINGS.spine, RINGS.spine);
	return { x: mid + (x - mid) * k, z: z * k };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Keeps what `run` leaves, and the town it is in, for the next page. */
export function keepWreck(store: Store | null, run: Run, rules: RunRules, seed: number): void {
	void [store, run, rules, seed];
}

/** The wreck waiting for a page of `search`, and the seed of its town; null for none. */
export function waitingWreck(
	store: Store | null,
	search: string
): { readonly seed: number; readonly wreck: LastWreck } | null {
	void [store, search];
	return null;
}
