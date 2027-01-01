// The Earth town's trucks (#2903), played as the game plays them: the pilot's
// hands through `stepRun`, and every buy a press.
import { describe, expect, it } from 'vitest';
import { createArmour, inArmour, standsArmoured } from '../drive/armour';
import { STORE_ITEMS, TRUCK_ITEMS, type Goods } from '../economy/economy';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { calm, code, hands, use } from '../players/stepWorld.checks';
import { heldBy, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { WAVES } from '../waves/waves';
import { reachOf } from '../collision/reach';
import { MINE } from './mines';
import { apart, dataOf, townOf } from './scout.checks';
import { checkTrucks } from './trucks.checks';
import { truckLines, truckNow, truckRefusal } from './truckStep';
import { TRUCK, truckBoxes, truckTail } from './trucks';

const { sim } = townOf(5);
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&scout=off${more}`), code, { sim });
const rules = rulesFor();
const trucks = sim.layout.trucks ?? [];
const STILL = hands();
const RIDE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, gas: true }) });
const BRAKE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1 }) });
const buying = (...items: Goods[]): RunInput => {
	const asked = new Set<Goods>(items);
	return hands({ buy: (item) => asked.delete(item) });
};

function play(run: Run, ticks: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const OPENS = Math.ceil((TRUCK.gateMs / 1000) * 60) + 2;

/** The pilot beside the Cyclone, its tank full, stopped behind truck `k`: shut yet. */
function behind(k = 0, r = rules): Run {
	expect(trucks, 'the town has trucks').toHaveLength(TRUCK.count);
	const run = startRun(r, { from: 'deck', speed: 0, stages: [{ kind: 'truck', truck: k }] });
	expect(run.trucks).toEqual({ gates: trucks.map(() => 0) });
	return run;
}
/** ...and its tailgate down. */
const open = (k = 0, r = rules) => last(play(behind(k, r), OPENS, STILL, r));
/** ...in the saddle. */
const mounted = (run: Run, r = rules): Run => {
	const on = last(play(run, 1, use, r));
	expect(on.drive?.cls).toBe('cyclone');
	return on;
};
const tank = (run: Run, level: number, max = run.tank!.max): Run => ({
	...run,
	tank: { level, max }
});
/** `run` with `have` scrap on the pilot. */
const scrap = (run: Run, have: number): Run => ({ ...run, scrap: { ...run.scrap!, have } });
const mines = (run: Run) => run.hand!.dropped.filter((d) => d.item.kind === 'mine');

describe('where the trucks stand (#2903)', () => {
	it('is spread round the town, clear of every house and in reach, whatever has come down', () => {
		for (const seed of [1, 5, 42]) checkTrucks(seed);
	});

	it('is met early even where the main street has no room near the start (#4215)', () => {
		checkTrucks(83);
	});
});

describe('riding up to one (#2903)', () => {
	it('lowers its tailgate for the Cyclone stopped at its back, sells, and shuts behind it', () => {
		const at = trucks[0];
		let run = mounted(behind());
		const back = truckTail(at!, 7.5);
		run = {
			...run,
			trucks: { gates: trucks.map(() => 0) },
			drive: { ...run.drive!, ...back, heading: at!.yaw + Math.PI, vx: 0, vz: 0 }
		};
		expect(last(play(run, 60)).trucks!.gates[0]).toBe(0);
		// Up to it as a rider would, then the brake.
		const approach: RunStep[] = [];
		for (let t = 0; t < 300 && apart(run.drive!, truckTail(at!, 0)) > 4.4; t++) {
			const [s] = play(run, 1, RIDE);
			approach.push(s!);
			run = s!.run;
		}
		for (let t = 0; t < 120 && Math.hypot(run.drive!.vx, run.drive!.vz) > 0.3; t++) {
			const [s] = play(run, 1, BRAKE);
			approach.push(s!);
			run = s!.run;
		}
		const steps = play(run, OPENS);
		run = last(steps);
		expect(run.drive, 'still in the saddle').toBeTruthy();
		expect(run.trucks!.gates).toEqual([1, 0, 0]);
		// One core event as the tailgate starts dropping (#3460), at the truck's tail.
		const tail = truckTail(at!, 0);
		expect([...approach, ...steps].flatMap((s) => s.tailgates ?? [])).toEqual([
			{ truck: 0, kind: 'down', at: { x: tail.x, y: 1, z: tail.z } }
		]);
		// It comes down over a moment, and sells only once it is down.
		const falling = steps.find((s) => s.run.trucks!.gates[0]! > 0 && s.run.trucks!.gates[0]! < 1)!;
		expect(truckNow(falling.run, rules)).toBeNull();
		expect(truckNow(run, rules)).toBe(0);
		const bought = play({ ...run, scrap: { ...run.scrap!, have: 6 } }, 1, buying('tank'))[0]!;
		expect(bought.store).toEqual({ bought: 'tank' });
		// Off again, and it shuts with one closing event.
		const gone = { ...run, drive: { ...run.drive!, ...truckTail(at!, 20) } };
		const shutSteps = play(gone, OPENS);
		expect(last(shutSteps).trucks!.gates[0]).toBe(0);
		expect(shutSteps.flatMap((s) => s.tailgates ?? [])).toEqual([
			{ truck: 0, kind: 'up', at: { x: tail.x, y: 1, z: tail.z } }
		]);
		// Mid-travel reversal: leaving half-way down emits one closing event, returning emits one dropping event.
		const half = play(behind(0), Math.floor(OPENS / 3));
		expect(half.flatMap((s) => s.tailgates ?? [])).toEqual([
			{ truck: 0, kind: 'down', at: { x: tail.x, y: 1, z: tail.z } }
		]);
		const leaveMid = placePilot(last(half), rules, { ...truckTail(at!, 14), y: 0 }, 0);
		const reversed = play(leaveMid, 5);
		expect(reversed.flatMap((s) => s.tailgates ?? [])).toEqual([
			{ truck: 0, kind: 'up', at: { x: tail.x, y: 1, z: tail.z } }
		]);
		const backMid = placePilot(last(reversed), rules, { ...truckTail(at!, 2), y: 0 }, 0);
		expect(play(backMid, 5).flatMap((s) => s.tailgates ?? [])).toEqual([
			{ truck: 0, kind: 'down', at: { x: tail.x, y: 1, z: tail.z } }
		]);
	});

	it('does not open for one riding or running past its back, nor perched on top of it', () => {
		const run = mounted(behind());
		const past = { ...run, trucks: { gates: [0, 0, 0] }, drive: { ...run.drive!, vx: 9, vz: 9 } };
		expect(last(play(past, 1)).trucks!.gates[0]).toBe(0);
		// Jogging past in Cyclone armour or jumping onto the truck bed opens nothing either (#3847).
		const suit = {
			...run,
			trucks: { gates: [0, 0, 0] },
			drive: { ...run.drive!, armour: { ...createArmour(), k: 1, up: true }, vx: 9, vz: 9 }
		};
		expect(last(play(suit, 1)).trucks!.gates[0]).toBe(0);
		const aloft = {
			...run,
			trucks: { gates: [0, 0, 0] },
			drive: {
				...run.drive!,
				y: TRUCK.tall,
				air: true as const,
				armour: { ...createArmour(), k: 1, up: true }
			}
		};
		expect(last(play(aloft, 1)).trucks!.gates[0]).toBe(0);
		const onBed = placePilot(behind(), rules, { ...truckTail(trucks[0]!, -0.5), y: TRUCK.tall }, 0);
		expect(last(play({ ...onBed, trucks: { gates: [0, 0, 0] } }, OPENS)).trucks!.gates[0]).toBe(0);
	});

	it('shuts once the pilot walks off and leaves the Cyclone there, and one burnt out opens none', () => {
		const run = open();
		expect(truckNow(run, rules)).toBe(0);
		const off = truckTail(trucks[0]!, 12);
		const away = placePilot(run, rules, { ...off, y: 0 }, 0);
		expect(last(play(away, OPENS)).trucks!.gates[0]).toBe(0);
		const dead = { ...run, cars: run.cars!.map((c) => ({ ...c, health: 0, dead: true })) };
		expect(truckNow(last(play(dead, 1)), rules)).toBeNull();
	});
});

describe("Lunk's truck shop between waves on foot, on the bike and in Cyclone armor (#3847)", () => {
	const waving: RunRules = { ...rules, waves: WAVES };
	const inBreak = (run: Run): Run => ({
		...run,
		waves: { index: 0, phase: 'quiet', phaseMs: 0, escorts: [] }
	});
	const inWave = (run: Run): Run => ({
		...run,
		waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [] }
	});
	/** Enough for the first bigger tank and a pair of mines, and one over. */
	const HAVE = TRUCK.prices.tank[0] + TRUCK.prices.mines + 1;

	it('opens on foot even with the Cyclone parked elsewhere, buys once, closes on leaving and reopens', () => {
		const at = trucks[0]!;
		const parked = behind(0, waving);
		// Cyclone left far down the street; pilot approaches the tailgate on foot during the intermission.
		const onFoot = inBreak(
			scrap(
				{
					...parked,
					cars: parked.cars!.map((c) => ({ ...c, ...truckTail(at, 30) })),
					trucks: { gates: trucks.map(() => 0) }
				},
				HAVE
			)
		);
		const atGate = placePilot(onFoot, waving, { ...truckTail(at, 1.5), y: 0 }, at.yaw + Math.PI);
		// Closed during a wave; opens during the break.
		expect(truckNow(last(play(inWave(atGate), OPENS, STILL, waving)), waving)).toBeNull();
		const opened = last(play(atGate, OPENS, STILL, waving));
		expect(opened.drive).toBeFalsy();
		expect(opened.trucks!.gates[0]).toBe(1);
		expect(truckNow(opened, waving)).toBe(0);

		// Buy a bigger tank: granted and deducted once, stays on foot.
		const boughtTank = play(opened, 1, buying('tank'), waving)[0]!;
		expect(boughtTank.store).toEqual({ bought: 'tank' });
		expect(boughtTank.run.drive).toBeFalsy();
		expect(boughtTank.run.tank).toEqual({ level: opened.tank!.level, max: TRUCK.sizes[1] });
		expect(boughtTank.run.scrap!.have).toBe(HAVE - TRUCK.prices.tank[0]);

		// Buy mines: granted and deducted once.
		const boughtMines = play(boughtTank.run, 1, buying('mines'), waving)[0]!;
		expect(boughtMines.store).toEqual({ bought: 'mines' });
		expect(boughtMines.run.scrap!.have).toBe(1);
		expect(mines(boughtMines.run)).toHaveLength(TRUCK.pair);

		// Walk away: shop closes and movement controls stay active; walk back: reopens during the break.
		const walked = last(
			play(
				placePilot(boughtMines.run, waving, { ...truckTail(at, 12), y: 0 }, at.yaw),
				OPENS,
				STILL,
				waving
			)
		);
		expect(truckNow(walked, waving)).toBeNull();
		expect(walked.trucks!.gates[0]).toBe(0);
		const returned = last(
			play(
				placePilot(walked, waving, { ...truckTail(at, 1.5), y: 0 }, at.yaw + Math.PI),
				OPENS,
				STILL,
				waving
			)
		);
		expect(truckNow(returned, waving)).toBe(0);
	});

	it('opens while riding the Cyclone without dismounting, buys once, closes on riding off and reopens', () => {
		const at = trucks[0]!;
		const rider = inBreak(scrap(mounted(behind(0, waving), waving), HAVE));
		const stopped = {
			...rider,
			trucks: { gates: trucks.map(() => 0) },
			drive: { ...rider.drive!, ...truckTail(at, 3), heading: at.yaw + Math.PI, vx: 0, vz: 0 }
		};
		expect(truckNow(last(play(inWave(stopped), OPENS, STILL, waving)), waving)).toBeNull();
		const opened = last(play(stopped, OPENS, STILL, waving));
		expect(opened.drive?.cls).toBe('cyclone');
		expect(inArmour(opened.drive)).toBe(false);
		expect(truckNow(opened, waving)).toBe(0);

		const bought = play(opened, 1, buying('mines'), waving)[0]!;
		expect(bought.store).toEqual({ bought: 'mines' });
		expect(bought.run.drive?.cls).toBe('cyclone');
		expect(inArmour(bought.run.drive)).toBe(false);
		expect(mines(bought.run)).toHaveLength(TRUCK.pair);
		expect(bought.run.scrap!.have).toBe(HAVE - TRUCK.prices.mines);

		// Ride away and come back during the same break.
		const away = last(
			play(
				{ ...bought.run, drive: { ...bought.run.drive!, ...truckTail(at, 14) } },
				OPENS,
				STILL,
				waving
			)
		);
		expect(truckNow(away, waving)).toBeNull();
		const back = last(
			play(
				{ ...away, drive: { ...away.drive!, ...truckTail(at, 3), vx: 0, vz: 0 } },
				OPENS,
				STILL,
				waving
			)
		);
		expect(truckNow(back, waving)).toBe(0);
	});

	it('opens while wearing Cyclone armor without transforming, buys once, closes on leaving and reopens', () => {
		const at = trucks[0]!;
		const rider = inBreak(scrap(mounted(behind(0, waving), waving), HAVE));
		const spot = truckTail(at, 0.4, -1.8);
		const armour = { ...createArmour(), k: 1, up: true };
		const suited: Run = {
			...rider,
			trucks: { gates: trucks.map(() => 0) },
			drive: {
				...rider.drive!,
				x: spot.x,
				y: 0,
				z: spot.z,
				heading: at.yaw + Math.PI,
				vx: 0,
				vz: 0,
				armour
			},
			foot: {
				...rider.foot!,
				position: { x: spot.x, y: 0, z: spot.z },
				facing: at.yaw + Math.PI,
				yaw: at.yaw + Math.PI,
				vx: 0,
				vz: 0
			}
		};
		expect(standsArmoured(suited.drive)).toBe(true);
		expect(truckNow(last(play(inWave(suited), OPENS, STILL, waving)), waving)).toBeNull();
		const opened = last(play(suited, OPENS, STILL, waving));
		expect(standsArmoured(opened.drive)).toBe(true);
		expect(truckNow(opened, waving)).toBe(0);

		// Buy a bigger tank without transforming or dismounting.
		const boughtTank = play(opened, 1, buying('tank'), waving)[0]!;
		expect(boughtTank.store).toEqual({ bought: 'tank' });
		expect(standsArmoured(boughtTank.run.drive)).toBe(true);
		expect(boughtTank.run.tank!.max).toBe(TRUCK.sizes[1]);
		expect(boughtTank.run.scrap!.have).toBe(HAVE - TRUCK.prices.tank[0]);

		// Buy mines without transforming or dismounting.
		const boughtMines = play(boughtTank.run, 1, buying('mines'), waving)[0]!;
		expect(boughtMines.store).toEqual({ bought: 'mines' });
		expect(standsArmoured(boughtMines.run.drive)).toBe(true);
		expect(mines(boughtMines.run)).toHaveLength(TRUCK.pair);
		expect(boughtMines.run.scrap!.have).toBe(1);

		// Leave the tailgate in Cyclone armor, then walk back during the break.
		const far = truckTail(at, 12);
		const away = last(
			play(
				{
					...boughtMines.run,
					drive: { ...boughtMines.run.drive!, x: far.x, z: far.z, vx: 0, vz: 0 },
					foot: { ...boughtMines.run.foot!, position: { x: far.x, y: 0, z: far.z } }
				},
				OPENS,
				STILL,
				waving
			)
		);
		expect(truckNow(away, waving)).toBeNull();
		const backSpot = truckTail(at, 1.5);
		const back = last(
			play(
				{
					...away,
					drive: { ...away.drive!, x: backSpot.x, z: backSpot.z, vx: 0, vz: 0 },
					foot: { ...away.foot!, position: { x: backSpot.x, y: 0, z: backSpot.z } }
				},
				OPENS,
				STILL,
				waving
			)
		);
		expect(standsArmoured(back.drive)).toBe(true);
		expect(truckNow(back, waving)).toBe(0);
	});
});

describe('spending scrap (#3438)', () => {
	it('takes the price of a bigger tank out of the pilot’s scrap, twice, and then has none bigger', () => {
		let run = scrap(open(), 40);
		const [small, middle, big, biggest] = TRUCK.sizes;
		const [first, second, third] = TRUCK.prices.tank;
		expect([first, second, third]).toEqual([6, 10, 14]);
		expect(truckLines(run, rules)[0]).toEqual({
			item: 'tank',
			level: { now: 0, of: 3 },
			price: first
		});
		const was = run.tank!.level;
		run = last(play(run, 1, buying('tank')));
		expect(run.tank).toEqual({ level: was, max: middle });
		expect(small).toBeLessThan(middle);
		expect(run.scrap!.have).toBe(40 - first);
		run = last(play(run, 1, buying('tank')));
		expect(run.tank).toEqual({ level: was, max: big });
		expect(run.scrap!.have).toBe(40 - first - second);
		run = last(play(run, 1, buying('tank')));
		expect(run.tank).toEqual({ level: was, max: biggest });
		expect(run.scrap!.have).toBe(40 - first - second - third);
		const rich = scrap(run, 99);
		expect(truckRefusal(rich, rules, 'tank')).toBe('maxed');
		const none = play(rich, 1, buying('tank'))[0]!;
		expect(none.store).toEqual({ refused: { item: 'tank', why: 'maxed' } });
		expect(none.run.scrap!.have).toBe(99);
	});

	it('sells for the last piece, and nothing for one short, however full the tank', () => {
		const run = tank(open(), TRUCK.sizes[0]);
		const price = TRUCK.prices.tank[0];
		const short = play(scrap(run, price - 1), 1, buying('tank'))[0]!;
		expect(short.store).toEqual({ refused: { item: 'tank', why: 'short' } });
		expect(short.run.tank!.max).toBe(TRUCK.sizes[0]);
		const just = play(scrap(run, price), 1, buying('tank'))[0]!;
		expect(just.store).toEqual({ bought: 'tank' });
		expect(just.run.scrap!.have).toBe(0);
	});

	it('never touches the tank, whatever is sold, even a dry one', () => {
		for (const item of ['tank', 'mines'] as const) {
			const run = scrap(tank(open(), 0), 10);
			const step = play(run, 1, buying(item))[0]!;
			expect(step.store).toEqual({ bought: item });
			expect(step.run.tank!.level).toBe(0);
			expect(step.run.scrap!.have).toBeLessThan(10);
		}
	});

	it('sets a pair of mines down by the tail for scrap, to be picked up, and no more than there is room for', () => {
		const run = scrap(open(), 10);
		expect(mines(run)).toEqual([]);
		const step = play(run, 1, buying('mines'))[0]!;
		expect(step.store).toEqual({ bought: 'mines' });
		expect(step.run.scrap!.have).toBe(10 - TRUCK.prices.mines);
		const lying = mines(step.run);
		expect(lying).toHaveLength(TRUCK.pair);
		for (const { at } of lying) {
			expect(apart(at, truckTail(trucks[0]!, 0))).toBeLessThan(4);
			// Beside the wheels, never under them.
			expect(apart(at, run.cars![0]!)).toBeGreaterThan(1.2);
		}
		expect(apart(lying[0]!.at, lying[1]!.at)).toBeGreaterThan(MINE.across);
		// Pick the mine from the side away from the truck's repair kit rack.
		const picked = lying.find((m) => {
			const tail = truckTail(trucks[0]!, 0);
			const dx = m.at.x - tail.x,
				dz = m.at.z - tail.z;
			const l = Math.hypot(dx, dz) || 1;
			const beside = placePilot(
				step.run,
				rules,
				{ ...m.at, x: m.at.x + (dx / l) * 1.0, z: m.at.z + (dz / l) * 1.0 },
				0
			);
			return heldBy(last(play(beside, 1, use)), rules)?.kind === 'mine';
		});
		expect(picked, 'a bought mine can be picked up').toBeDefined();
		// Bought again and again: each pair has its own place, until there is none.
		let more = step.run;
		let sold = 1;
		for (; sold < 20; sold++) {
			const next = play(scrap(more, 10), 1, buying('mines'))[0]!;
			if (next.store?.refused) {
				expect(next.store.refused).toEqual({ item: 'mines', why: 'full' });
				expect(next.run.scrap!.have).toBe(10);
				break;
			}
			more = next.run;
		}
		expect(sold).toBeLessThan(20);
		const spots = mines(more).map((d) => `${d.at.x.toFixed(2)}:${d.at.z.toFixed(2)}`);
		expect(new Set(spots).size).toBe(sold * TRUCK.pair);
	});
});

// (The group's name is #2903's: it is scrap that pays now, above.)
describe('spending out of the tank (#2903)', () => {
	it('rides on for longer with a bigger tank full', () => {
		const run = mounted(tank(open(), TRUCK.sizes[2], TRUCK.sizes[2]));
		const burnt = last(play(run, 60));
		const small = mounted(tank(open(), TRUCK.sizes[0]));
		const used = (a: Run, b: Run) => a.tank!.level - b.tank!.level;
		expect(used(run, burnt)).toBeGreaterThan(0);
		expect(used(run, burnt)).toBeCloseTo(used(small, last(play(small, 60))), 6);
	});

	it('is where mines come from now: none lie about as a run starts', () => {
		expect(behind().mines).toEqual({ held: false, set: [], next: 0 });
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(mines(run)).toEqual([]);
	});

	it('is shut while a wave is on, and open in the quiet after it', () => {
		const run = open();
		const waving: RunRules = { ...rules, waves: WAVES };
		const during = (phase: 'fighting' | 'quiet'): Run => ({
			...run,
			waves: { index: 0, phase, phaseMs: 0, escorts: [] }
		});
		expect(truckNow(during('quiet'), waving)).toBe(0);
		expect(truckNow(during('fighting'), waving)).toBeNull();
		expect(truckRefusal(during('fighting'), waving, 'mines')).toBe('closed');
	});

	it('is gone with the run: a retry has the first tank back, and every truck shut', () => {
		const spent = last(play(scrap(open(), 6), 1, buying('tank')));
		expect(spent.tank!.max).toBe(TRUCK.sizes[1]);
		const again = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(again.tank!.max).toBe(TRUCK.sizes[0]);
		expect(again.trucks!.gates).toEqual([0, 0, 0]);
		expect(JSON.parse(JSON.stringify(spent.trucks))).toEqual(spent.trucks);
	});
});

describe('what a truck is not (#2903)', () => {
	const boxesOf = () => JSON.stringify(trucks.map((t) => truckBoxes(t)));
	const stood = () =>
		trucks.flatMap((t) => {
			const { body, pole } = truckBoxes(t);
			return [...body, pole!].map((b) =>
				sim.world.boxes.some((w) => JSON.stringify(w.box) === JSON.stringify(b))
			);
		});

	it('is destroyed by nothing: mines at its wheels, or every house near it coming down', () => {
		const run = open();
		const was = boxesOf();
		expect(stood().every(Boolean)).toBe(true);
		const tail = truckTail(trucks[0]!, 0.6);
		const mined: Run = {
			...placePilot(run, rules, { ...truckTail(trucks[0]!, 30), y: 0 }, 0),
			mines: {
				held: false,
				next: 6,
				set: Array.from({ length: 6 }, (_, id) => ({
					id,
					at: { ...tail, y: 0 },
					yaw: 0,
					setAt: 0,
					goesAt: 0
				}))
			}
		};
		const blew = play(mined, 60);
		expect(blew.flatMap((s) => s.mines?.blew ?? [])).toHaveLength(6);
		expect(boxesOf()).toBe(was);
		expect(stood().every(Boolean)).toBe(true);
		// The nearest house to it, brought down.
		const near = sim.layout.buildings
			.map(({ lot }, id) => ({
				id,
				d: apart({ x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 }, trucks[0]!)
			}))
			.reduce((a, b) => (b.d < a.d ? b : a));
		const falls = rulesFor(`&shotruin=${near.id}:falling`);
		const steps = play(behind(0, falls), 12 * 60, STILL, falls);
		expect(steps.some((s) => s.ruins?.events?.some((e) => e.kind === 'fall'))).toBe(true);
		const after = last(steps);
		expect(after.death.mia).toBeNull();
		expect(stood().every(Boolean)).toBe(true);
		expect(truckNow(after, falls), 'still in business').toBe(0);
	}, 30_000);

	it('is no hiding place: open, nobody walks or jumps into it', () => {
		const run = open();
		const t = trucks[0]!;
		// Off the Cyclone's line, so it is the truck that stops them.
		const from = placePilot(run, rules, { ...truckTail(t, 2, 0.9), y: 0 }, t.yaw + Math.PI);
		const jumps = hands({
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, jump: true })
		});
		for (const { run: r } of play(from, 180, jumps)) {
			const p = r.foot!.position;
			for (const b of truckBoxes(t).body) {
				const h = reachOf(b);
				const inside =
					Math.abs(p.x - b.center.x) < h.x &&
					Math.abs(p.z - b.center.z) < h.z &&
					p.y < b.center.y + h.y - 0.05;
				expect(inside).toBe(false);
			}
		}
	});

	it('is Earth’s only: Macross City has none, on a run or in its streets', () => {
		expect(rules.trucks?.at).toHaveLength(TRUCK.count);
		expect(calm.trucks ?? null).toBeNull();
		expect('trucks' in startRun(calm, { from: 'deck', speed: 0, stages: [] })).toBe(false);
	});
});

/** The model's own size (#3151, m): what the baked file measures (render/city/truckView.test.ts holds TRUCK to that). */
const REAL = { wide: 1.8, long: 4.37, tall: 1.6 };

describe('the size of the real one (#3151)', () => {
	const t = trucks[0]!;
	/** (across, along) of a spot, off the truck's middle: along to its tail. */
	const own = (p: { x: number; z: number }) => {
		const [dx, dz] = [p.x - t.x, p.z - t.z];
		const [s, c] = [Math.sin(t.yaw), Math.cos(t.yaw)];
		return { across: dx * c - dz * s, along: dx * s + dz * c };
	};
	const at = (along: number, across = 0) => truckTail(t, along - TRUCK.long / 2, across);
	/** Where a pilot goes, making for `aim` from `from`, walking or jumping all the way. */
	const going = (from: { x: number; z: number }, aim: { x: number; z: number }, jump: boolean) => {
		const facing = Math.atan2(aim.x - from.x, aim.z - from.z);
		const run = placePilot(open(), rules, { ...from, y: 0 }, facing);
		// The Cyclone out of the way, so it is the truck that stops them.
		const alone = { ...run, cars: run.cars!.map((c) => ({ ...c, ...truckTail(t, 30) })) };
		const on = hands({
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, jump })
		});
		return play(alone, 150, on).map((s) => s.run.foot!);
	};

	it('stops whoever walks up at its own side and tail, and no further out', () => {
		const side = going(at(0.4, 4), at(0.4), false);
		const nearest = Math.min(...side.map((p) => Math.abs(own(p.position).across)));
		expect(nearest).toBeGreaterThan(REAL.wide / 2);
		expect(nearest).toBeLessThan(REAL.wide / 2 + 0.55);
		const tail = going(at(REAL.long / 2 + 4), t, false);
		const close = Math.min(...tail.map((p) => own(p.position).along));
		expect(close).toBeGreaterThan(REAL.long / 2 - 0.05);
		expect(close).toBeLessThan(REAL.long / 2 + 0.55);
	});

	it('is no taller than its roll bar, and lower than that at both ends', () => {
		const { body } = truckBoxes(t);
		const tops = body.map((b) => b.center.y + reachOf(b).y);
		expect(Math.max(...tops)).toBeCloseTo(REAL.tall, 1);
		const topAt = (along: number) => {
			const p = at(along);
			return Math.max(
				0,
				...body
					.filter((b) => {
						const r = reachOf(b);
						return Math.abs(p.x - b.center.x) <= r.x && Math.abs(p.z - b.center.z) <= r.z;
					})
					.map((b) => b.center.y + reachOf(b).y)
			);
		};
		expect(topAt(-2)).toBeLessThan(1.4);
		expect(topAt(-0.7)).toBeCloseTo(REAL.tall, 1);
		expect(topAt(1.5)).toBeLessThan(1.4);
		// The load stands over the bed's sides, and is as solid.
		expect(topAt(1.5)).toBeGreaterThan(1.1);
	});

	it('lets nobody into its open cab or bed, over any side', () => {
		const spots = [-1.6, -0.7, 0.8, 1.7].flatMap((along) =>
			[-3.5, 3.5].map((across) => ({ along, across, to: along }))
		);
		for (const { along, across, to } of [
			...spots,
			{ along: -6, across: 0, to: 0 },
			{ along: 6, across: 0.4, to: 0 }
		]) {
			// Low enough to hop onto; but on top is in plain sight, and nobody gets down among the seats or the load.
			for (const p of going(at(along, across), at(to), true)) {
				const spot = own(p.position);
				// On its way up over the edge is not in.
				const within =
					p.grounded &&
					Math.abs(spot.across) < REAL.wide / 2 - 0.2 &&
					Math.abs(spot.along) < REAL.long / 2 - 0.2 &&
					p.position.y < 1.25;
				expect(
					within,
					`from ${along}, ${across}: ${JSON.stringify({ ...spot, y: p.position.y })}`
				).toBe(false);
			}
		}
	}, 30_000);
});

describe('a buy at a truck, as a press (#2903)', () => {
	it('crosses the wire like a depot’s, once', () => {
		const source = buying('tank', 'mines');
		const record = sampleInput(source, 0, { stick: false, skip: false });
		expect(record.presses).toEqual(['buyTank', 'buyMines']);
		const l = createLatch();
		latch(l, record);
		const replay = replayInput(l, record);
		expect(STORE_ITEMS.filter((i) => replay.buy!(i))).toEqual([]);
		expect(TRUCK_ITEMS.filter((i) => replay.buy!(i))).toEqual(['tank', 'mines']);
		expect(TRUCK_ITEMS.filter((i) => replay.buy!(i))).toEqual([]);
	});
});
