/**
 * A car that runs out of health burns before it blows (#1853, David
 * 2026-12-16: "when the car is ready to explode it should be on fire, and give
 * the player 5 seconds before it explodes to get out"). One rule for every car
 * that can blow: the driven car, a car the player moved and left (#810), and
 * a car the city parked (core/city/carBlast `CarDamage`, #479).
 *
 * The hit that empties a car lights its fuse, `burning: { until }`, on the
 * run's clock; at `until` it blows. Hits while it burns never shorten it: the
 * warning is honest. The fire is the only warning (no number on screen); the
 * view draws it from `burning` (render/city/driveView, breakablesView).
 *
 * State in core (CLAUDE.md "Loop features"): stepped on the fixed tick, sim
 * time only, so the fuse pauses when the game does; a cutscene, which the clock
 * runs on under, puts its `until` back a step at a time (#3202). Engine-free.
 */
import type { InvidKind } from '../earth/tremors';
import type { Vec3 } from '../math';

export const CAR_FUSE = {
	/**
	 * Ms of the run's clock an emptied car burns before it blows. Pacing knob: David
	 * asked for 5 s (#1853), then more (#2050: "i couldn't stop the car and get far
	 * enough away"). 12 s: the fastest car (the roof car at full boost, 31 m/s)
	 * coasts dead to a walk in about 10 s, then 2 to spare (drive/fuseEscape.test).
	 * taste:pacing, not yet seen by David.
	 */
	ms: 12_000
} as const;

/** A lit fuse: the car blows when the run's clock reaches `until` (ms). */
export interface Fuse {
	readonly until: number;
	/** The Invid that set this car off (#3571), carried onto its blast. Absent: the player or no Invid. */
	readonly by?: InvidKind;
}

/** What a car carries of its fire: lit and burning, or blown (a wreck, for good). */
export interface CarFire {
	readonly burning?: Fuse;
	readonly blown?: true;
	/** The Invid whose blow emptied this car before `stepFuse` lights its fuse (#3571). Absent: none. */
	readonly litBy?: InvidKind;
}

/** The fuse the emptying hit at `clock` lights. */
export function lightFuse(clock: number, ms: number = CAR_FUSE.ms, by?: InvidKind): Fuse {
	return { until: clock + ms, ...(by ? { by } : {}) };
}

/** `fuse` put back `ms` on the clock: a cutscene holds it as it holds the pilot (#3202). */
export function fuseDelayed(fuse: Fuse, ms: number): Fuse {
	return { ...fuse, until: fuse.until + ms };
}

/** Whether a lit fuse has burnt down at `clock`: the car blows on this step. */
export function fuseBurnt(fuse: Fuse, clock: number): boolean {
	return clock >= fuse.until;
}

/** A car's fire fields alone, to carry onto a record built afresh. */
export function fireOf(c: CarFire): CarFire {
	return {
		...(c.burning ? { burning: c.burning } : {}),
		...(c.blown ? { blown: true as const } : {}),
		...(c.litBy ? { litBy: c.litBy } : {})
	};
}

/** A car whose fire should change at `clock`: emptied and unlit, or lit and burnt down. */
function due(c: CarFire & { readonly health: number }, clock: number): boolean {
	if (c.blown) return false;
	return c.burning ? fuseBurnt(c.burning, clock) : c.health <= 0;
}

/**
 * One car's fire on at `clock`: emptied and unlit, it lights (burning, as
 * dead as it was, so it never starts again); lit and burnt down, it blows.
 * The same record when nothing changes.
 */
export function stepFuse<C extends CarFire & { readonly health: number; readonly dead: boolean }>(
	car: C,
	clock: number,
	ms: number = CAR_FUSE.ms
): { car: C; lit: boolean; blew: boolean; by?: InvidKind } {
	if (!due(car, clock)) return { car, lit: false, blew: false };
	if (!car.burning) {
		const next: C & { litBy?: InvidKind } = {
			...car,
			dead: true,
			burning: lightFuse(clock, ms, car.litBy)
		};
		delete next.litBy;
		return { car: next, lit: true, blew: false };
	}
	const { by } = car.burning;
	const next: C & { burning?: Fuse; litBy?: InvidKind } = { ...car, blown: true };
	delete next.burning;
	delete next.litBy;
	return { car: next, lit: false, blew: true, ...(by ? { by } : {}) };
}

/** A car that blew this step: which, where it stood, and which Invid set it off (#3571), if any. */
export interface CarBlew {
	readonly id: number;
	readonly at: Vec3;
	readonly who?: InvidKind;
}

type Fused = CarFire & {
	readonly id: number;
	readonly health: number;
	readonly dead: boolean;
	readonly x: number;
	readonly y: number;
	readonly z: number;
};

/**
 * Every fuse the run holds on at `clock` (#1853): the driven car's and each
 * moved car's. What lit, and what blew where. The same records (by
 * reference) when nothing changed, so a step with no fire costs nothing.
 */
export function stepFuses<D extends Fused, M extends Fused>(
	drive: D | null | undefined,
	cars: readonly M[] | undefined,
	clock: number,
	ms: number = CAR_FUSE.ms,
	/** The moved cars left alone (#2429): a shared world's, each burning in its driver's own step. */
	skip: (car: M) => boolean = () => false
): {
	drive: D | null | undefined;
	cars: readonly M[] | undefined;
	lit: number[];
	blew: CarBlew[];
} {
	const lit: number[] = [];
	const blew: CarBlew[] = [];
	const one = <C extends Fused>(c: C): C => {
		const s = stepFuse(c, clock, ms);
		if (s.lit) lit.push(c.id);
		if (s.blew)
			blew.push({ id: c.id, at: { x: c.x, y: c.y, z: c.z }, ...(s.by ? { who: s.by } : {}) });
		return s.car;
	};
	const nextDrive = drive && due(drive, clock) ? one(drive) : drive;
	// The driven car's own old record, if the list still holds one, is the drive's to step.
	const mine = (c: M) => c.id !== drive?.id && due(c, clock) && !skip(c);
	let nextCars = cars;
	if (cars?.some(mine)) nextCars = cars.map((c) => (mine(c) ? one(c) : c));
	return { drive: nextDrive, cars: nextCars, lit, blew };
}
