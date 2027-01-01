/**
 * Losing the Cyclone (#2902), in `stepRun`: a house that comes down on it, its
 * end with its rider, and the garage that opens for the one lost without them
 * (the garages are ./garage). `stepRun` calls these; the order is its own.
 *
 * Three hits empty it, whatever they are (core/drive/fire `aimAtCars`), and it
 * burns before it blows as a car does (core/drive/fuse). The Invid never go for
 * one on purpose: nothing here is theirs to know.
 */
import type { MovedCar, ParkedCar } from '../drive';
import type { Vec3 } from '../math';
import { CYCLONE_LOOK } from '../onfoot/loot';
import { applyHit, type Run, type RunRules, type RunStep } from '../run';
import type { FallenBox } from '../worldStep';
import {
	garageFor,
	garageFront,
	shutGarages,
	spareSpot,
	within,
	type Garage,
	type Garages,
	type GarageTuning
} from './garage';

/** A spare's garage door started rolling up this step (#3460): which garage and its doorway. */
export interface GarageDoorEvent {
	readonly garage: number;
	readonly at: Vec3;
}

/** The garages' rules, on Earth alone. */
export interface GarageRules {
	readonly tuning: GarageTuning;
	/** Their own code, as `drive`'s is: only a run on Earth loads it. */
	readonly code: typeof GARAGE_CODE;
	readonly at: readonly Garage[];
	/** The spares, by the order they are called up: drivable cars that are nowhere until then. */
	readonly spares: readonly ParkedCar[];
	/** Building `id`'s plan, for one that comes down. */
	readonly house: (id: number) => FallenBox | null;
	/** Stands the doors where a run has them. */
	readonly stand: (garages: Garages | undefined, clock: number) => void;
}

/** Whether drivable car `id` is a Cyclone. */
export const isBike = (rules: RunRules, id: number): boolean => {
	const car = rules.drive?.cars[id];
	return !!car && !!rules.drive!.tuning.classes[car.cls].bike;
};

/** A house that starts to come down this step takes a Cyclone left against it, or under it: it blows as the walls land. */
export function cycloneCrushed(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.garages;
	const { run } = step;
	if (!kit || !step.ruins?.events || !run.cars?.length) return step;
	const falls = step.ruins.events.flatMap((e) =>
		e.kind === 'fall' ? (kit.house(e.building) ?? []) : []
	);
	const { crush, crushMs } = kit.tuning;
	const under = (c: MovedCar) =>
		c.id !== run.drive?.id &&
		!c.blown &&
		isBike(rules, c.id) &&
		falls.some((f) => c.y < f.top && within(f, c.x, c.z, crush));
	if (!run.cars.some(under)) return step;
	const due = run.clock + crushMs;
	const cars = run.cars.map((c) =>
		under(c)
			? {
					...c,
					health: 0,
					dead: true,
					burning: c.burning
						? { ...c.burning, until: Math.min(c.burning.until, due) }
						: { until: due }
				}
			: c
	);
	return { ...step, run: { ...run, cars } };
}

/**
 * A rider lost this step takes the Cyclone with them (David: "the cyclone is
 * mostly destroyed along with you"). `stepRun` asks again once the buildings
 * have come down (#4467): one that fell on the rider did it after `cycloneLost`.
 */
export function cycloneWithRider(was: Run, step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const d = run.drive;
	if (!rules.garages || !run.death.mia || was.death.mia) return step;
	if (!d || d.blown || !isBike(rules, d.id)) return step;
	const { litBy, ...rest } = d;
	const drive = { ...rest, health: 0, dead: true, blown: true as const };
	const blew = { id: d.id, at: { x: d.x, y: d.y, z: d.z }, ...(litBy ? { who: litBy } : {}) };
	return {
		...step,
		run: { ...run, drive },
		carBlasts: [...(step.carBlasts ?? []), blew],
		drive: { ...step.drive, lost: true }
	};
}

/**
 * Once the step's hits and fuses are done: a rider lost takes the Cyclone with
 * them (`cycloneWithRider`), and one that blew with nobody on it opens a
 * garage, or ends the run with no spare left.
 */
export function cycloneLost(was: Run, step: RunStep, rules: RunRules): RunStep {
	const kit = rules.garages;
	if (!kit) return step;
	const { run } = step;
	if (run.death.mia) return cycloneWithRider(was, step, rules);
	const lost = step.carBlasts?.find((b) => isBike(rules, b.id));
	let out = step;
	if (lost) {
		const spare = spareOpened(run, lost.at, kit, rules);
		if (spare) {
			out = { ...step, run: spare };
		} else {
			const ended = applyHit(
				run,
				{ victim: { kind: 'pilot' }, damage: 1, through: true, source: lost.at },
				rules
			).run;
			if (!ended.death.mia) return step;
			return { ...step, run: ended, death: { hull: !!step.death?.hull, mia: true } };
		}
	}
	const garageDoors = openedDoors(was, out.run, kit);
	return garageDoors.length ? { ...out, garageDoors } : out;
}

/** Garages whose doors started rolling up on this sim tick (#3460). */
function openedDoors(was: Run, now: Run, kit: GarageRules): GarageDoorEvent[] {
	if (now.death.mia || !now.garages?.open.length) return [];
	const out: GarageDoorEvent[] = [];
	for (const o of now.garages.open) {
		if (o.atMs > now.clock) continue;
		const existed = was.garages?.open.some((w) => w.garage === o.garage) ?? false;
		if (!existed || was.clock < o.atMs) {
			const g = kit.at[o.garage];
			if (!g) continue;
			const { x, z } = garageFront(g, 0);
			out.push({ garage: o.garage, at: { x, y: 2, z } });
		}
	}
	return out;
}

/** The garage across town from `wreck` opening on the next spare, all but dry; null with none left. */
function spareOpened(run: Run, wreck: Vec3, kit: GarageRules, rules: RunRules): Run | null {
	const { tuning, at, spares } = kit;
	const now = run.garages ?? shutGarages(tuning);
	const garage = garageFor(at, wreck, now.open);
	const car = spares[tuning.spares - now.spares];
	const code = rules.drive?.code;
	if (now.spares <= 0 || garage === null || !car || !code) return null;
	const stood = code.standing({ ...car, ...spareSpot(at[garage]!) });
	return {
		...run,
		garages: {
			spares: now.spares - 1,
			open: [...now.open, { garage, atMs: run.clock + tuning.waitMs }]
		},
		cars: [...(run.cars ?? []), stood],
		// The tank is the bike's: what was in the old one went with it, and how big it is did not.
		...(run.tank ? { tank: { ...run.tank, level: Math.min(tuning.tank, run.tank.max) } } : {})
	};
}

/** The spare Cyclone's garage while it waits for its rider, for the radar: null before one opens and once it is ridden. */
export function waitingGarage(
	run: Run,
	rules: RunRules
): (Vec3 & { readonly shape: 'garage' }) | null {
	const kit = rules.garages;
	const last = run.garages?.open.at(-1);
	if (!kit || !last || run.clock < last.atMs || run.drive || run.death.mia) return null;
	const { x, y, z } = spareSpot(kit.at[last.garage]!);
	const id = kit.spares[run.garages!.open.length - 1]?.id;
	const bike = run.cars?.find((c) => c.id === id);
	return bike && !bike.blown && Math.hypot(bike.x - x, bike.z - z) < 1
		? { x, y, z, shape: 'garage' }
		: null;
}

/**
 * The player's parked Cyclone on Earth (#3730), for the radar while on foot:
 * null while riding, MIA, blown/burning, driven by another player, or still
 * behind a shut garage door before `waitMs` elapses.
 */
export function parkedCyclone(
	run: Run,
	rules: RunRules
): (Vec3 & { readonly shape: 'cyclone'; readonly colour: string }) | null {
	if (!rules.drive || run.drive || run.death.mia || !run.foot || !run.cars?.length) return null;
	const kit = rules.garages;
	const hidden = new Set<number>();
	if (kit && run.garages?.open.length) {
		for (let i = 0; i < run.garages.open.length; i++) {
			const opened = run.garages.open[i]!;
			const spareId = kit.spares[i]?.id;
			if (spareId !== undefined && run.clock < opened.atMs) hidden.add(spareId);
		}
	}
	const { position } = run.foot;
	let best: MovedCar | null = null;
	let bestD = Infinity;
	for (const car of run.cars) {
		if (!isBike(rules, car.id)) continue;
		if (car.blown || car.dead || car.burning || car.drivenBy !== undefined) continue;
		if (hidden.has(car.id)) continue;
		const d = Math.hypot(car.x - position.x, car.z - position.z);
		if (d < bestD) {
			bestD = d;
			best = car;
		}
	}
	return best
		? {
				x: best.x,
				y: best.y,
				z: best.z,
				shape: CYCLONE_LOOK.shape,
				colour: CYCLONE_LOOK.colour
			}
		: null;
}

/**
 * The Earth radar's vehicle mark while on foot: an opened spare garage (#2902)
 * while its Cyclone waits inside, else the player's parked Cyclone (#3730).
 */
export function earthBikeOnRadar(
	run: Run,
	rules: RunRules
): (Vec3 & { readonly shape: 'garage' | 'cyclone'; readonly colour?: string }) | null {
	return waitingGarage(run, rules) ?? parkedCyclone(run, rules);
}

/** What `RunRules.garages` brings with it, for `stepRun` and the page. */
export const GARAGE_CODE = {
	shutGarages,
	cycloneCrushed,
	cycloneWithRider,
	cycloneLost,
	waitingGarage,
	parkedCyclone,
	earthBikeOnRadar
} as const;
