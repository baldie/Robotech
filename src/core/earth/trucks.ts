/**
 * The trucks of the Earth town (#2903; the design is #2746): three of them left
 * at the roadside, each beside a blue pole with a blue light on top. Wait at
 * the back of one, on foot, on the Cyclone or in its armor (#3847), and its tailgate
 * drops, and the scrap the pilot has on them (#3438, ./scrap) buys a bigger tank, or
 * mines.
 *
 * David: the poles are blue "so that we carry over that notion from the SDF-1
 * biome that here's where you go to do your purchasing." And no safe room:
 * "having like an underground bunker would just ruin the tension, I feel."
 *
 * Solid right through, open or shut, so nobody hides in one, and out in the
 * open. Nothing takes one away: they belong to no building, and stand clear of
 * every house, so none is ever under one that comes down. Laid last with
 * nothing drawn at random. What a run does with them is ./truckStep's.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import type { Rect } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import { BLASTER } from '../onfoot/blaster';
import { CELLS } from './cellTuning';
import {
	GARAGE,
	garageApron,
	garagePlan,
	once,
	moundRect,
	spotFrom,
	rectApart,
	rectFrom,
	toRect,
	within,
	type Garage,
	type GarageTown
} from './garage';
import { planGrid, type PlanGrid } from './openGround';

export const TRUCK = {
	/** How many stand in the town. */
	count: 3,
	/**
	 * Lunk's own (#3151), as its model measures (render/city/truckModel, m): across,
	 * end to end with its exhausts, its nose's length and height, its cab's to the
	 * roll bar, and how high the load stands in its bed.
	 */
	wide: 1.8,
	long: 4.37,
	nose: 0.8,
	noseTall: 1.3,
	cab: 1.46,
	cabTall: 1.6,
	tall: 1.35,
	/** Its bed's floor is this high: the tailgate turns there. */
	bed: 0.75,
	/** The blue pole: how tall, half its width, how far off the truck's side, and in from its tail (m). */
	pole: { tall: 16, half: 0.12, off: 0.7, in: 0.5 },
	/** This much is kept clear behind it (m), and this wide. */
	apron: 8,
	apronWide: 5.2,
	/** How far right of its paired garage's middle Lunk's truck parks, and forward from its middle (#3435, m). */
	besideGarage: { right: 6.1, out: 0.5 },
	/** No house stands nearer than this (m), nor any tree or heap, or light, than the next. */
	houses: 5,
	things: 1.5,
	lamps: 10,
	/** Nor does one stand this near where the pilot starts (m); the first is about `first` off, to be met early. */
	start: 25,
	first: 60,
	/** The Cyclone is at its back with its middle this near the tail, and this far either side of the middle (m). */
	pull: 5,
	pullWide: 1.6,
	/** A pilot off the Cyclone is there within this much more (m). */
	pilot: 1.5,
	/** Any faster (m/s) and it is only going by. */
	slow: 1.5,
	/** The tailgate drops, or shuts, in this long (ms). */
	gateMs: 900,
	/** The tanks, in ticks of the bar (#3439, Scout's picks): the start plus three bigger ones (10 -> 14 -> 18 -> 22). */
	sizes: [CELLS.tank, 14, 18, 22],
	/**
	 * Hand blaster damage per shot by level (#3439, Scout's picks): a Scout (6 HP) takes
	 * 60 -> 30 -> 18 -> 10 shots (two full charges of 6 at level 3, and no fewer).
	 * Levels 2 and 3 sit slightly above exact 6/18 and 6/10 so repeated IEEE-754 subtractions
	 * kill on the exact shot count (18 and 10) while 17 and 9 leave a Scout standing.
	 */
	blasterDamage: [BLASTER.damage, 0.2, 0.34, 0.605],
	/** Armour's gun damage multiplier per level (#3439): +1/3 each level, double at level 3. */
	gunScale: [1, 4 / 3, 5 / 3, 2],
	/** Armour's missile salvo count per level (#3439): 4 -> 5 -> 6 -> 8; reload stays 5 s and free. */
	salvos: [4, 5, 6, 8],
	/** In scrap (#3438, #3439): three levels each for the four upgrades, plus a canister and two mines. */
	prices: {
		tank: [6, 10, 14],
		blaster: [6, 10, 14],
		gun: [8, 12, 16],
		missiles: [8, 12, 16],
		canister: 3,
		mines: 3
	},
	/** Mines sold at a time. */
	pair: 2
} as const;

export type TruckTuning = typeof TRUCK;

/** The Earth pilot's bought weapon upgrades (#3439): tank size lives on `Run.tank.max`. */
export type TruckWeapon = 'blaster' | 'gun' | 'missiles';

/** Levels (0..3) of the Earth pilot's weapon upgrades (#3439). */
export interface TruckLevels {
	readonly blaster: number;
	readonly gun: number;
	readonly missiles: number;
}

export const NO_TRUCK_LEVELS: TruckLevels = { blaster: 0, gun: 0, missiles: 0 };

/** One truck: its middle on plan, the way its tail faces (radians, 0 = +z), square to the streets, and its blue pole's foot. */
export interface Truck {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	readonly pole: { readonly x: number; readonly z: number };
}

/** The trucks this run (#2903): how far down each one's tailgate is, 0 shut, 1 down, and the pilot's weapon levels (#3439). */
export interface Trucks {
	readonly gates: readonly number[];
	/** Last step's direction per gate (-1 closing, 0 still, 1 dropping), present only while any gate moves (#3460). */
	readonly moving?: readonly (-1 | 0 | 1)[];
	/** Weapon upgrades bought this run (#3439): survive the spare Cyclone and Victory into endless. Absent while all 0. */
	readonly levels?: TruckLevels;
}

export const shutTrucks = (n: number): Trucks => ({ gates: Array.from({ length: n }, () => 0) });

/** The Earth pilot's bought level (0..3) of `item` (#3439). */
export const truckLevel = (trucks: Trucks | undefined, item: TruckWeapon): number =>
	trucks?.levels?.[item] ?? 0;

/** Hand blaster damage at `trucks`'s level (#3439). */
export const blasterDamageOf = (
	trucks: Trucks | undefined,
	base: number = BLASTER.damage,
	t: TruckTuning = TRUCK
): number => {
	const lv = truckLevel(trucks, 'blaster');
	return lv > 0 ? (t.blasterDamage[lv] ?? t.blasterDamage.at(-1)!) : base;
};

/** Armour gun damage at `trucks`'s level (#3439): +1/3 per level, 2x at level 3. */
export const armourGunDamageOf = (
	trucks: Trucks | undefined,
	base: number,
	t: TruckTuning = TRUCK
): number => base * (t.gunScale[truckLevel(trucks, 'gun')] ?? t.gunScale.at(-1)!);

/** Armour missile salvo count at `trucks`'s level (#3439): 4 -> 5 -> 6 -> 8. */
export const armourSalvoOf = (
	trucks: Trucks | undefined,
	base: number,
	t: TruckTuning = TRUCK
): number => {
	const lv = truckLevel(trucks, 'missiles');
	return lv > 0 ? (t.salvos[lv] ?? t.salvos.at(-1)!) : base;
};

const HALF = { wide: TRUCK.wide / 2, long: TRUCK.long / 2 };

/** What `t` stands on, its pole with it. */
export const truckPlan = once((t: Truck): Rect => {
	const r = rectFrom(t, [-HALF.wide, HALF.wide], [-HALF.long, HALF.long]);
	const { x, z } = t.pole;
	const { half } = TRUCK.pole;
	return {
		x0: Math.min(r.x0, x - half),
		x1: Math.max(r.x1, x + half),
		z0: Math.min(r.z0, z - half),
		z1: Math.max(r.z1, z + half)
	};
});

/** ...and what is kept clear behind it. */
export const truckApron = once((t: Truck) =>
	rectFrom(t, [-TRUCK.apronWide / 2, TRUCK.apronWide / 2], [HALF.long, HALF.long + TRUCK.apron])
);

/** The spot `off` m behind its tail, and `right` of its middle. */
export const truckTail = (t: Truck, off: number, right = 0) => spotFrom(t, right, HALF.long + off);

/** Whether (x, z) is at the back of `t`, where the Cyclone stands to buy, or within `by` m of that. */
export const behindTruck = (t: Truck, x: number, z: number, by = 0): boolean =>
	within(
		rectFrom(t, [-TRUCK.pullWide, TRUCK.pullWide], [HALF.long, HALF.long + TRUCK.pull]),
		x,
		z,
		by
	);

/** Whether (x, z) is under a truck of `trucks`, at its pole or behind it, by `by` m. */
export const atTruck = (
	trucks: readonly Truck[] | undefined,
	x: number,
	z: number,
	by = 0
): boolean =>
	!!trucks?.some((t) => within(truckPlan(t), x, z, by) || within(truckApron(t), x, z, by));

/** Lunk's truck parked beside garage `g` at a shared roadside stop (#3435): same facing, tailgate to the street, blue pole on the far side. */
export function truckBeside(g: Garage): Truck {
	const { right, out } = TRUCK.besideGarage;
	const at = { ...spotFrom(g, right, out), yaw: g.yaw };
	const { off, in: inward } = TRUCK.pole;
	const pole = spotFrom(at, HALF.wide + off, HALF.long - inward);
	return { ...at, pole };
}

/**
 * The town's three roadside stops (#3435): each pairs a garage (with its outdoor
 * repair kit workbench on its +right side) and Lunk's truck with its blue pole
 * parked right beside it. The first stands early from the start, along the main
 * street, or on a side street near it where the main one has no room (#4215); the other two are spread as far apart across town as they can be.
 */
export function layStops(town: GarageTown): { garages: Garage[]; trucks: Truck[] } {
	// Only what is near a spot can be in its way: every metre of every street is tried (#3815).
	const mounds = planGrid(town.land.map(moundRect), (r) => r);
	const houses = planGrid(town.houses, (r) => r);
	const props = planGrid(
		town.props.filter((p) => p.y <= 0),
		({ x, z }) => ({ x0: x, x1: x, z0: z, z1: z })
	);
	const fit = (g: Garage, t: Truck, planHouse: number, apronHouse: number) => {
		const plans = [garagePlan(g), truckPlan(t)];
		const aprons = [garageApron(g), truckApron(t)];
		const own = [...plans, ...aprons];
		const things = Math.max(GARAGE.things, TRUCK.things);
		const lamps = Math.max(GARAGE.lamps, TRUCK.lamps);
		const offPlan = (x: number, z: number) => Math.min(...plans.map((r) => toRect(r, x, z)));
		const off = (x: number, z: number) => Math.min(...own.map((r) => toRect(r, x, z)));
		/** Whether all of `grid` within `by` m of the spot is `ok`; what is further off always is. */
		const near = <T>(grid: PlanGrid<T>, by: number, ok: (it: T) => boolean): boolean => {
			let fits = true;
			grid.inRect(
				Math.min(...own.map((r) => r.x0)) - by,
				Math.max(...own.map((r) => r.x1)) + by,
				Math.min(...own.map((r) => r.z0)) - by,
				Math.max(...own.map((r) => r.z1)) + by,
				(it) => (fits &&= ok(it))
			);
			return fits;
		};
		return (
			off(town.start.x, town.start.z) >= Math.max(GARAGE.start, TRUCK.start) &&
			town.roads.every((r) => plans.every((p) => rectApart(r, p) >= 0)) &&
			near(
				houses,
				Math.max(planHouse, apronHouse),
				(r) =>
					plans.every((p) => rectApart(r, p) >= planHouse) &&
					aprons.every((p) => rectApart(r, p) >= apronHouse)
			) &&
			near(mounds, things, (r) => own.every((mine) => rectApart(r, mine) >= things)) &&
			near(
				props,
				Math.max(lamps, things + 1),
				(p) => off(p.x, p.z) >= things + 1 && (p.kind !== 'lamp' || offPlan(p.x, p.z) >= lamps)
			)
		);
	};
	const reach = (s: { width: number }) =>
		s.width / 2 + town.pavement + GARAGE.back + GARAGE.deep / 2;
	const scan = (streets: GarageTown['streets'], planHouse: number, apronHouse: number) =>
		streets.map((s) => {
			const out: { g: Garage; t: Truck }[] = [];
			const r = reach(s);
			const pad = GARAGE.wide / 2;
			for (let a = s.from + pad; a <= s.to - pad; a += 1)
				for (const side of [-1, 1]) {
					const across = s.at + side * r;
					const g: Garage =
						s.axis === 'x'
							? { x: a, z: across, yaw: side > 0 ? Math.PI : 0 }
							: { x: across, z: a, yaw: (-side * Math.PI) / 2 };
					const t = truckBeside(g);
					if (fit(g, t, planHouse, apronHouse)) out.push({ g, t });
				}
			return out;
		});
	const strict = Math.max(GARAGE.houses, TRUCK.houses);
	const along = scan(town.streets, strict, strict);
	const apart = (a: { x: number; z: number }, b: { x: number; z: number }) =>
		Math.hypot(a.x - b.x, a.z - b.z);
	const spots = along.flat();
	const best = (
		of: readonly { g: Garage; t: Truck }[],
		score: (s: { g: Garage; t: Truck }) => number
	) => of.reduce((a, b) => (score(b) > score(a) ? b : a));
	const early = (list: readonly { g: Garage; t: Truck }[]) =>
		list.filter(({ t }) => apart(t, town.start) < 125);
	// Prefer strict 5 m house clearance; only if the main street has no early stop, allow tighter clearance (still > GARAGE.crush 3 m / truck 2 m).
	let firstPool = early(along[0] ?? []);
	if (!firstPool.length) {
		const [relaxed] = scan(town.streets.slice(0, 1), GARAGE.crush + 0.2, 2.2);
		firstPool = early(relaxed ?? []);
	}
	// Still none: round the first corner, on a side street, sooner than far down the main one (#4215).
	if (!firstPool.length) firstPool = early(spots);
	const near = firstPool.length ? firstPool : along[0]?.length ? along[0] : spots;
	const kept = near.length
		? [best(near, ({ t }) => -Math.abs(apart(t, town.start) - TRUCK.first))]
		: [];
	while (kept.length && kept.length < TRUCK.count)
		kept.push(best(spots, ({ g }) => Math.min(...kept.map((k) => apart(k.g, g)))));
	return { garages: kept.map((s) => s.g), trucks: kept.map((s) => s.t) };
}

/** A truck's nose, cab and loaded bed, solid to the ground and right through though it is open, and its pole. */
export function truckBoxes(t: Truck): { body: Box[]; pole: Box } {
	const { nose, noseTall, cab, cabTall, tall, pole } = TRUCK;
	const front = -HALF.long;
	const made = (out: readonly [number, number], top: number): Box => {
		const r = rectFrom(t, [-HALF.wide, HALF.wide], out);
		return box(
			{ x: (r.x0 + r.x1) / 2, y: top / 2, z: (r.z0 + r.z1) / 2 },
			{ x: (r.x1 - r.x0) / 2, y: top / 2, z: (r.z1 - r.z0) / 2 }
		);
	};
	return {
		body: [
			made([front, front + nose], noseTall),
			made([front + nose, front + nose + cab], cabTall),
			made([front + nose + cab, HALF.long], tall)
		],
		pole: box(
			{ x: t.pole.x, y: pole.tall / 2, z: t.pole.z },
			{ x: pole.half, y: pole.tall / 2, z: pole.half }
		)
	};
}
