/**
 * The trucks' part of `stepRun` (#2903, #3847; they are ./trucks): the tailgate
 * that drops when the player waits at its back — on foot, riding the Cyclone, or
 * wearing Cyclone armor — and what is bought there, for the pilot's scrap (#3438).
 * `stepRun` calls `trucksStep`; the order is its own.
 *
 * Sold between waves alone, without requiring a dismount or transform.
 */
import type { TailgateKind } from '../audio/earthDoors';
import type { TruckItem } from '../economy/economy';
import { drop, HAND, settled } from '../hand/hand';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lyingWorld, type Run, type RunRules, type RunStep, type StoreRefusal } from '../run';
import { CELLS } from './cellTuning';
import { isBike } from './garageStep';
import { BELT, fits, PICKUP } from './pickups';
import { spilled } from './pickupStep';
import {
	behindTruck,
	NO_TRUCK_LEVELS,
	shutTrucks,
	truckLevel,
	truckTail,
	type Truck,
	type TruckTuning,
	type TruckWeapon
} from './trucks';

/** A truck's tailgate started dropping or closing this step (#3460). */
export interface TailgateEvent {
	readonly truck: number;
	readonly kind: TailgateKind;
	readonly at: Vec3;
}

/** The trucks' rules, on Earth alone. */
export interface TruckRules {
	readonly tuning: TruckTuning;
	/** Their own code, as the garages' is: only a run on Earth loads it. */
	readonly code: typeof TRUCK_CODE;
	readonly at: readonly Truck[];
}

/** One line of what they sell: a tank's size out of those above the first, and what it costs, or null with none bigger. */
export interface TruckLine {
	readonly item: TruckItem;
	readonly level: { readonly now: number; readonly of: number } | null;
	readonly price: number | null;
}

/** Whether the player waits at the back of `t`, whole and on the ground: on foot, riding the Cyclone, or wearing Cyclone armor (#2903, #3847). */
function waitsAt(run: Run, rules: RunRules, t: Truck, still = true): boolean {
	const { drive: d, foot: pilot } = run;
	const { slow, pilot: near, bed } = rules.trucks!.tuning;
	if (d) {
		if (d.dead || d.air || d.y > bed || !isBike(rules, d.id)) return false;
		const reach = rules.drive?.code.inArmour(d) ? near : 0;
		return behindTruck(t, d.x, d.z, reach) && (!still || Math.hypot(d.vx, d.vz) <= slow);
	}
	if (
		!pilot ||
		run.tramRide ||
		run.lift ||
		pilot.position.y > bed ||
		!behindTruck(t, pilot.position.x, pilot.position.z, near)
	)
		return false;
	return !!run.cars?.some((c) => isBike(rules, c.id) && !c.dead && !c.blown);
}

/** As the city's stores are: shut while a wave is on. A visit with no waves (#2906) finds them always open. */
const between = (run: Run, rules: RunRules): boolean =>
	!rules.waves || run.waves?.phase === 'quiet';

const serves = (run: Run, rules: RunRules, t: Truck): boolean =>
	!run.death.mia && between(run, rules) && waitsAt(run, rules, t);

/** The truck selling to the pilot now, by its place among them: its tailgate down. Null at none. */
export function truckNow(run: Run, rules: RunRules): number | null {
	const kit = rules.trucks;
	if (!kit || !run.trucks) return null;
	const { gates } = run.trucks;
	const k = kit.at.findIndex((t, i) => gates[i]! >= 1 && serves(run, rules, t));
	return k < 0 ? null : k;
}

/** Within shopping range of a truck during a wave, which is shut (#4165): the HUD says to come back. Speed does not matter, only the place. */
export function truckShut(run: Run, rules: RunRules): boolean {
	const kit = rules.trucks;
	if (!kit || !run.trucks || run.death.mia || between(run, rules)) return false;
	return kit.at.some((t) => waitsAt(run, rules, t, false));
}

/** What they sell, as it stands for this run, in TRUCK_ITEMS order (#3439). */
export function truckLines(run: Run, rules: RunRules): TruckLine[] {
	const { sizes, prices } = rules.trucks!.tuning;
	const tankNow = Math.max(0, sizes.filter((s) => s <= (run.tank?.max ?? 0)).length - 1);
	const weapon = (item: TruckWeapon): TruckLine => {
		const now = truckLevel(run.trucks, item);
		const list = prices[item];
		return { item, level: { now, of: list.length }, price: list[now] ?? null };
	};
	return [
		{
			item: 'tank',
			level: { now: tankNow, of: sizes.length - 1 },
			price: prices.tank[tankNow] ?? null
		},
		weapon('blaster'),
		weapon('gun'),
		weapon('missiles'),
		{ item: 'canister', level: null, price: prices.canister },
		{ item: 'mines', level: null, price: prices.mines }
	];
}

/** Whether there is room for a bought canister (#3439): in the tank first, otherwise carried on the belt (#3436). */
function canisterFits(run: Run): boolean {
	const tankRoom = run.tank ? Math.max(0, run.tank.max - run.tank.level) : 0;
	const beltRoom = run.cells ? Math.max(0, BELT - run.cells.belt) : 0;
	return fits(CELLS.cell, true, tankRoom) || fits(CELLS.cell, true, beltRoom);
}

/** Delivers a bought canister (#3439): into the tank if there is room (overflow to belt), else onto the belt. What neither has room for is loose on the ground, as a found one's is (#3966). Never repairs (#3435). */
function deliverCanister(run: Run, rules: RunRules): Run {
	const tank = run.tank!;
	const tankRoom = Math.max(0, tank.max - tank.level);
	let level = tank.level;
	let toBelt: number;
	if (fits(CELLS.cell, true, tankRoom)) {
		const intoTank = Math.min(CELLS.cell, tankRoom);
		level = tank.max - (level + intoTank) < 1e-6 ? tank.max : level + intoTank;
		toBelt = CELLS.cell - intoTank;
	} else {
		toBelt = CELLS.cell;
	}
	const onBelt = run.cells ? Math.min(toBelt, Math.max(0, BELT - run.cells.belt)) : 0;
	const cells =
		run.cells && onBelt > 1e-6 ? { ...run.cells, belt: run.cells.belt + onBelt } : run.cells;
	const nextTank = level === tank.level ? tank : { ...tank, level };
	// Run dry and refuelled in the saddle: clear dry once enough is in the tank (same as pickupStep `caught`).
	const d = run.drive;
	const drive =
		d?.dry && nextTank.level >= PICKUP.catches
			? (() => {
					const { dry, ...rest } = d;
					void dry;
					return rest;
				})()
			: d;
	const filled: Run = {
		...run,
		tank: nextTank,
		...(cells ? { cells } : {}),
		...(drive !== d ? { drive } : {})
	};
	return spilled(filled, rules, toBelt - onBelt);
}

/** Where a pair of mines goes: on the ground either side of truck `k`'s back, off the Cyclone and all that lies there. */
function minePlaces(run: Run, rules: RunRules, k: number): Vec3[] | null {
	const { at, tuning } = rules.trucks!;
	const t = at[k]!;
	const bikes = [...(run.cars ?? []), ...(run.drive ? [run.drive] : [])];
	const off = (a: { x: number; z: number }, b: { x: number; z: number }, by: number) =>
		Math.hypot(a.x - b.x, a.z - b.z) >= by;
	const free = [-1, 1]
		.flatMap((side) =>
			[0.5, 1.1, 1.7, 2.3].map((out) => truckTail(t, out, side * (tuning.pullWide + 0.35)))
		)
		.filter(
			(p) => run.hand!.dropped.every((d) => off(d.at, p, 0.4)) && bikes.every((b) => off(b, p, 1.5))
		);
	if (free.length < tuning.pair) return null;
	const world = lyingWorld(run, rules);
	return free.slice(0, tuning.pair).map((p) => settled({ ...p, y: 0.5 }, world, HAND));
}

/** What buying `item` would do now: null if it can, else why not, as a depot says it. */
export function truckRefusal(run: Run, rules: RunRules, item: TruckItem): StoreRefusal | null {
	const k = truckNow(run, rules);
	if (k === null || !run.tank) return 'closed';
	const price = truckLines(run, rules).find((l) => l.item === item)!.price;
	if (price === null) return 'maxed';
	if ((run.scrap?.have ?? 0) < price) return 'short';
	if (item === 'canister') return canisterFits(run) ? null : 'full';
	return item === 'mines' && (!run.hand || !minePlaces(run, rules, k)) ? 'full' : null;
}

/** `item` paid for and handed over; `truckRefusal` has said it can be. */
function sold(run: Run, rules: RunRules, item: TruckItem): Run {
	const line = truckLines(run, rules).find((l) => l.item === item)!;
	const scrap = { ...run.scrap!, have: run.scrap!.have - line.price! };
	if (item === 'tank')
		return {
			...run,
			scrap,
			tank: { ...run.tank!, max: rules.trucks!.tuning.sizes[line.level!.now + 1]! }
		};
	if (item === 'blaster' || item === 'gun' || item === 'missiles') {
		const prev = run.trucks!.levels ?? NO_TRUCK_LEVELS;
		const levels = { ...prev, [item]: prev[item] + 1 };
		return { ...run, scrap, trucks: { ...run.trucks!, levels } };
	}
	if (item === 'canister') return deliverCanister({ ...run, scrap }, rules);
	const { yaw } = rules.trucks!.at[truckNow(run, rules)!]!;
	const hand = minePlaces(run, rules, truckNow(run, rules)!)!.reduce(
		(h, at) => drop(h, { kind: 'mine' }, at, yaw, run.clock),
		run.hand!
	);
	return { ...run, scrap, hand };
}

/** The trucks a step on, everybody having moved: their tailgates, then what was `asked` for. */
export function trucksStep(step: RunStep, asked: readonly TruckItem[], rules: RunRules): RunStep {
	const kit = rules.trucks;
	const was = step.run.trucks;
	if (!kit || !was) return step;
	const by = STEP_MS / kit.tuning.gateMs;
	const gates: number[] = [];
	const moving: (-1 | 0 | 1)[] = [];
	const tailgates: TailgateEvent[] = [];
	let anyMoving = false;
	for (let k = 0; k < kit.at.length; k++) {
		const t = kit.at[k]!;
		const prev = was.gates[k]!;
		const next = Math.min(1, Math.max(0, prev + (serves(step.run, rules, t) ? by : -by)));
		gates.push(next);
		const dir: -1 | 0 | 1 = next > prev ? 1 : next < prev ? -1 : 0;
		moving.push(dir);
		if (dir !== 0) {
			anyMoving = true;
			const prevDir = was.moving?.[k] ?? 0;
			if (dir !== prevDir) {
				const { x, z } = truckTail(t, 0);
				tailgates.push({ truck: k, kind: dir > 0 ? 'down' : 'up', at: { x, y: 1, z } });
			}
		}
	}
	const gatesChanged = gates.some((g, k) => g !== was.gates[k]);
	const movingChanged = anyMoving
		? !was.moving || moving.some((d, k) => d !== was.moving![k])
		: was.moving !== undefined;
	const kept = was.levels ? { levels: was.levels } : {};
	let run =
		gatesChanged || movingChanged
			? { ...step.run, trucks: anyMoving ? { ...kept, gates, moving } : { ...kept, gates } }
			: step.run;
	let store: RunStep['store'];
	for (const item of asked) {
		const why = truckRefusal(run, rules, item);
		if (why) store = { ...store, refused: { item, why } };
		else {
			run = sold(run, rules, item);
			store = { ...store, bought: item };
		}
	}
	if (store || tailgates.length)
		return {
			...step,
			run,
			...(store ? { store } : {}),
			...(tailgates.length ? { tailgates } : {})
		};
	return run === step.run ? step : { ...step, run };
}

/** What `RunRules.trucks` brings with it, for `stepRun` and the page. */
export const TRUCK_CODE = {
	shutTrucks,
	truckTail,
	truckNow,
	truckShut,
	truckLines,
	truckRefusal,
	trucksStep
} as const;
