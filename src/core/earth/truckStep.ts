/**
 * The trucks' part of `stepRun` (#2903; they are ./trucks): the tailgate that
 * drops for the Cyclone stopped at its back, and what is bought there, out of
 * its tank. `stepRun` calls `trucksStep`; the order is its own.
 *
 * It is the Cyclone's tank that pays, so the Cyclone has to be there, and
 * getting it there runs the engine, which the Invid feel (./feel). Sold from the
 * saddle or beside it, between waves alone.
 */
import type { LiftDeckSample } from '../audio/liftDeck';
import type { TruckItem } from '../economy/economy';
import { drop, HAND, settled } from '../hand/hand';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lyingWorld, type Run, type RunRules, type RunStep, type StoreRefusal } from '../run';
import { isBike } from './garageStep';
import {
	behindTruck,
	shutTrucks,
	truckTail,
	type Truck,
	type Trucks,
	type TruckTuning
} from './trucks';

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

/** Whether the Cyclone stands at the back of `t`, whole and all but stopped, with the pilot on it or beside it. */
function waitsAt(run: Run, rules: RunRules, t: Truck): boolean {
	const { drive: d, foot: pilot } = run;
	const { slow, pilot: near } = rules.trucks!.tuning;
	const there = (c: { readonly id: number; readonly x: number; readonly z: number }) =>
		isBike(rules, c.id) && behindTruck(t, c.x, c.z);
	if (d) return !d.dead && there(d) && Math.hypot(d.vx, d.vz) <= slow;
	if (!pilot || !behindTruck(t, pilot.position.x, pilot.position.z, near)) return false;
	return !!run.cars?.some((c) => !c.dead && !c.blown && there(c));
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

/** What they sell, as it stands for this run. */
export function truckLines(run: Run, rules: RunRules): TruckLine[] {
	const { sizes, prices } = rules.trucks!.tuning;
	const now = sizes.filter((s) => s <= (run.tank?.max ?? 0)).length - 1;
	return [
		{
			item: 'tank',
			level: { now, of: sizes.length - 1 },
			price: prices.tank[now] ?? null
		},
		{ item: 'mines', level: null, price: prices.mines }
	];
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
	// Never the last of it: enough is left to ride off on.
	if (run.tank.level < price + rules.trucks!.tuning.left - 1e-9) return 'short';
	return item === 'mines' && (!run.hand || !minePlaces(run, rules, k)) ? 'full' : null;
}

/** `item` paid for and handed over; `truckRefusal` has said it can be. */
function sold(run: Run, rules: RunRules, item: TruckItem): Run {
	const line = truckLines(run, rules).find((l) => l.item === item)!;
	const tank = { ...run.tank!, level: run.tank!.level - line.price! };
	if (item === 'tank')
		return {
			...run,
			tank: { ...tank, max: rules.trucks!.tuning.sizes[line.level!.now + 1]! }
		};
	const { yaw } = rules.trucks!.at[truckNow(run, rules)!]!;
	const hand = minePlaces(run, rules, truckNow(run, rules)!)!.reduce(
		(h, at) => drop(h, { kind: 'mine' }, at, yaw, run.clock),
		run.hand!
	);
	return { ...run, tank, hand };
}

/** The trucks a step on, everybody having moved: their tailgates, then what was `asked` for. */
export function trucksStep(step: RunStep, asked: readonly TruckItem[], rules: RunRules): RunStep {
	const kit = rules.trucks;
	const was = step.run.trucks;
	if (!kit || !was) return step;
	const by = STEP_MS / kit.tuning.gateMs;
	const gates = kit.at.map((t, k) => {
		const to = was.gates[k]! + (serves(step.run, rules, t) ? by : -by);
		return Math.min(1, Math.max(0, to));
	});
	let run = gates.some((g, k) => g !== was.gates[k])
		? { ...step.run, trucks: { gates } }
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
	if (store) return { ...step, run, store };
	return run === step.run ? step : { ...step, run };
}

/** A tailgate on its way, or down, for the ear: a small one, heard only from near by. */
export function truckSample(run: Run, rules: RunRules): LiftDeckSample | null {
	const { at } = rules.trucks ?? {};
	const gates: Trucks['gates'] = run.trucks?.gates ?? [];
	const k = gates.findIndex((g) => g > 0);
	if (!at || k < 0) return null;
	const { x, z } = truckTail(at[k]!, 0);
	const progress = gates[k]!;
	return { phase: progress < 1 ? 'rising' : 'stopped', at: { x, y: 1, z }, progress, reach: 60 };
}

/** What `RunRules.trucks` brings with it, for `stepRun` and the page. */
export const TRUCK_CODE = {
	shutTrucks,
	truckTail,
	truckNow,
	truckLines,
	truckRefusal,
	trucksStep,
	truckSample
} as const;
