/**
 * A thrown car in the air while the world is held still, on its thrower's own
 * page (#2870). Alone in a shared world, a Battloid that pitches a car and
 * reaches in for a window doll before it lands holds the world under the
 * punch-in cut (#1483): the room stops the car in the air, and the page has it
 * there too, tick for tick, until the room moves it on. The same throw and
 * reach in a real city: heldThrow.sweep.test.ts. The cases named `guard` passed
 * before the fix too: they keep it from holding a car the room flies on.
 */
import { describe, expect, it } from 'vitest';
import { DRIVE, type ParkedCar } from '../../drive/drive';
import * as driveCode from '../../drive';
import { defaultCarryTuning } from '../../guardian/carry';
import { CAR_THROW, releaseMs } from '../../guardian/carThrow';
import { defaultGrappleTuning } from '../../guardian/grapple';
import { defaultReachTuning, type ReachTarget } from '../../guardian/reach';
import { WINDOW_CUT } from '../../guardian/windowCut';
import { STEP_MS } from '../../loop';
import * as onFootCode from '../../onfoot';
import {
	createWorld,
	joinWorld,
	seatOf,
	stepWorld,
	withSeat,
	type PlayerId,
	type World
} from '../../players/world';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import { OPEN_AIR } from '../predict.checks';
import { createPredictor } from '../predict';
import { viewOf, type View } from '../view';
import { expectCarAsRoom, watchCar } from './heldThrow.checks';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const plain: RunRules = {
	...OPEN_AIR,
	guardian: {
		...OPEN_AIR.guardian!,
		tuning: {
			...OPEN_AIR.guardian!.tuning,
			grapple: defaultGrappleTuning,
			carry: defaultCarryTuning,
			reach: defaultReachTuning
		}
	},
	foot: {
		tuning: onFootCode.PILOT,
		world: { near: () => OPEN_AIR.guardian!.ground },
		code: onFootCode
	}
};

/** A Battloid stood on the street. */
const stood = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		hold: () => hold
	});
	let run = createRun(plain, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), plain).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
})();

const { position: spot } = stood.craft;
const car: ParkedCar = {
	id: 0,
	item: 'rivercars/sedan',
	cls: 'sedan',
	x: spot.x,
	y: 0,
	z: spot.z + 8,
	heading: 0,
	hw: 0.9,
	hd: 2.3,
	h: 1.5
};
const throwing: RunRules = {
	...plain,
	drive: { cars: [car], condition: () => 'whole', tuning: DRIVE, code: driveCode }
};

const LIFT = 30;
const PULL = LIFT + Math.ceil(CAR_THROW.liftMs / STEP_MS) + 20;
const GONE = PULL + Math.ceil(releaseMs() / STEP_MS);
/** 20 ticks into the flight. */
const REACH = GONE + 20;
const CUT = Math.ceil(WINDOW_CUT.ms / STEP_MS);
const FLIGHT = Math.ceil(defaultCarryTuning.flightMs / STEP_MS);

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe('a car in the air under its thrower’s punch-in cut (#2870)', () => {
	/** The doll's window, on a facade across the Battloid's front. */
	const pane = { x: spot.x, y: 9, z: spot.z + 6 };
	const window = { pane: 'p', ...pane, out: [0, -1], width: 3, height: 2 } as const;
	const target: ReachTarget = {
		id: 'w',
		kind: 'protoculture',
		through: 'window',
		hand: pane,
		building: 0,
		window
	};
	const eye = { ...pane, z: pane.z + 4 };
	const doll = {
		id: 'w',
		kind: 'crystal' as const,
		building: 0,
		floor: 1,
		x: pane.x,
		y: 8,
		z: pane.z + 2,
		window,
		eye
	};
	const rules: RunRules = {
		...throwing,
		// Nothing to reach for till the car is gone: with the window in front, the Use would take that first.
		reach: { targets: (_, __, open) => (open(doll) ? [target] : []), windows: () => [doll] }
	};

	interface Played {
		/** The thrower presses the trigger on this tick, which ends the cut. */
		readonly skip?: number;
		/** The second seat's page goes silent and its line drops at the start; its seat is held from soon after. */
		readonly gone?: boolean;
		/** The second seat reaches for its own window doll on this tick. */
		readonly cutAt?: number;
		readonly rules?: RunRules;
	}
	const play = (
		pipe: SimOptions,
		players: number,
		{ skip = -1, gone = false, cutAt = -1, rules: by = rules }: Played = {}
	) => {
		let seated = 0;
		const h = createSharedRoom({
			players,
			rules: by,
			pipe,
			room: { dropCoastTicks: 10 },
			world: {
				start: () => {
					const x = spot.x + seated++ * 40;
					const craft = { ...stood.craft, position: { ...spot, x } };
					const lifted = {
						...stood,
						craft,
						craftBefore: craft,
						// The car is over the first seat's head from the start.
						mode: { ...stood.mode!, carry: { car: 0, ms: CAR_THROW.liftMs, armed: true } },
						cars: [{ ...car, health: 3, dead: false }]
					};
					return x === spot.x ? lifted : { ...stood, craft, craftBefore: craft };
				}
			},
			alive: false,
			script: (i, tick) =>
				gone && i === 1 && tick >= 5
					? null
					: record(tick, {
							presses: tick === (i === 0 ? REACH : cutAt) ? ['exit'] : [],
							fire: i === 0 && (tick === PULL || tick === skip)
						})
		});
		if (gone) {
			h.run(40);
			// The line drops: no goodbye, which would free the seat.
			h.room.leave(2);
		}
		return { h, seen: watchCar(h, 0, REACH + CUT + FLIGHT + 60) };
	};

	it.each(PIPES)('alone, on %s, it hangs where the room has it, and flies on after', (_, pipe) => {
		const { h, seen } = play(pipe, 1);
		expect(seen.held).toBeGreaterThan(CUT - 3);
		expectCarAsRoom(seen);
		expect(h.pages[0]!.client.drift!.cuts).toBe(0);
	});

	it.each(PIPES)('alone, on %s, it spirals on the page as in the room (#2886)', (_, pipe) => {
		const { seen } = play(pipe, 1);
		const turned = (at: typeof seen.page) => Math.max(...[...at.values()].map((c) => c.roll));
		expect(turned(seen.room)).toBeGreaterThan(2 * Math.PI);
		expect(turned(seen.page)).toBeCloseTo(turned(seen.room), 6);
	});

	it.each(PIPES)('alone, on %s, a press that skips the cut lets it fly on at once', (_, pipe) => {
		const { seen } = play(pipe, 1, { skip: REACH + 30 });
		expect(seen.held).toBeGreaterThan(20);
		expect(seen.held).toBeLessThan(40);
		expectCarAsRoom(seen);
	});

	it.each(PIPES)('guard on %s, a cut with another playing on never stops the car', (_, pipe) => {
		const { seen } = play(pipe, 2);
		expect(seen.held).toBe(0);
		expectCarAsRoom(seen);
	});

	describe('with a teammate up who does not move the world (#2939)', () => {
		/** The same doll again across the second seat's front, 40 m along. */
		const along = <T extends { readonly x: number }>(at: T): T => ({ ...at, x: at.x + 40 });
		const window2 = { ...along(window), pane: 'q' };
		const target2: ReachTarget = { ...target, id: 'v', hand: along(pane), window: window2 };
		const doll2 = { ...along(doll), id: 'v', window: window2, eye: along(eye) };
		const both: RunRules = {
			...rules,
			reach: {
				targets: (at, _, open) => {
					const [d, t] = at.x > spot.x + 20 ? [doll2, target2] : [doll, target];
					return open(d) ? [t] : [];
				},
				windows: () => [doll, doll2]
			}
		};

		it.each(PIPES)('on %s, their page gone and their seat held', (_, pipe) => {
			const { h, seen } = play(pipe, 2, { gone: true });
			expect(h.room.roster.map((p) => !!p.held)).toEqual([false, true]);
			expect(seen.held).toBeGreaterThan(CUT - 3);
			expectCarAsRoom(seen);
		});

		it.each(PIPES)('on %s, in a cut of their own that ends first', (_, pipe) => {
			const { seen } = play(pipe, 2, { rules: both, cutAt: REACH - 40 });
			// From the thrower's reach to the end of the teammate's cut.
			expect(seen.held).toBeGreaterThan(CUT - 40 - 3);
			expect(seen.held).toBeLessThan(CUT - 40 + 3);
			expectCarAsRoom(seen);
		});

		it.each(PIPES)('on %s, in a cut begun with the thrower’s: put back once', (_, pipe) => {
			const { seen } = play(pipe, 2, { rules: both, cutAt: REACH });
			expect(seen.held).toBeGreaterThan(CUT - 3);
			// The page flies it on till it hears of the teammate's cut, and then has it right for good.
			const wrong = [...seen.page]
				.filter(([clock]) => seen.room.has(clock))
				.map(([clock, a]) => Math.abs(a.z - seen.room.get(clock)!.z) > 1e-6);
			const last = wrong.lastIndexOf(true);
			expect(wrong.filter(Boolean).length).toBe(last < 0 ? 0 : last - wrong.indexOf(true) + 1);
			expect(wrong.filter(Boolean).length).toBeLessThan(20);
		});
	});
});

describe('a car in the air when its thrower goes down (#2870)', () => {
	const ME = 'a';
	const DELAY = 6;
	const rules = throwing;

	/** `id` MIA, as a killing blow leaves them. */
	function down(world: World, id: PlayerId): World {
		const run = seatOf(world, id);
		const mia = { atMs: run.clock, afoot: false, at: run.craft.position, from: null };
		return withSeat(world, id, { ...run, death: { ...run.death, mia } });
	}

	/**
	 * The thrower's page and the server of `ids`' world, a snapshot every
	 * `every` ticks, `DELAY` ticks late. 20 ticks into the flight those in
	 * `lost` go down. The seats of those in `still` are held.
	 */
	function play(
		ids: readonly PlayerId[],
		lost: readonly PlayerId[],
		every: number,
		still: ReadonlySet<PlayerId> = new Set()
	) {
		const at = (i: number): Run => {
			const craft = { ...stood.craft, position: { ...spot, x: spot.x + i * 40 } };
			return { ...stood, craft, craftBefore: craft };
		};
		let world = createWorld(at(0), ME);
		for (const id of ids.slice(1)) world = joinWorld(world, id, at(1));
		const page = createPredictor(ME);
		page.begin(viewOf(world, ME, rules), rules);
		const words: { tick: number; view: View }[] = [];
		const latches = Object.fromEntries(ids.map((id) => [id, createLatch()]));
		const along: number[] = [];
		const hands = (id: PlayerId, t: number) =>
			record(t, {
				presses: id === ME && t === LIFT ? ['exit'] : [],
				fire: id === ME && t === PULL
			});
		let airborne = 0;
		for (let t = 0; t < GONE + 150; t++) {
			while (words.length && words[0]!.tick <= t - DELAY) {
				const { tick, view } = words.shift()!;
				page.take({ through: { tick }, view });
			}
			const { run } = page.step(hands(ME, t), rules);
			if (run.hurled || along.length) along.push(run.cars!.find((c) => c.id === 0)!.z);
			const inputs: Record<PlayerId, RunInput> = {};
			for (const id of ids) {
				const r = hands(id, t);
				latch(latches[id]!, r);
				inputs[id] = replayInput(latches[id]!, r);
			}
			world = stepWorld(world, inputs, rules, still).world;
			if (world.hurled && ++airborne === 20) for (const id of lost) world = down(world, id);
			if (t % every === 0) words.push({ tick: t, view: viewOf(world, ME, rules, { still }) });
		}
		return { along, world, z: world.cars!.find((c) => c.id === 0)!.z };
	}

	describe.each([2, 3])('a snapshot every %i ticks', (every) => {
		it.each([
			['a player alone', [ME], [ME], []],
			['the last of two', [ME, 'b'], [ME, 'b'], []],
			['one whose only teammate’s seat is held (#2939)', [ME, 'b'], [ME], ['b']]
		])(
			'%s: put back once where the server has it, and still from then on',
			(_, ids, lost, held) => {
				const { along, world, z } = play(ids, lost, every, new Set(held));
				expect(world.hurled).toHaveLength(1);
				const back = along.findIndex((at, i) => i > 0 && at < along[i - 1]! - 1e-6);
				// The word of it is a few ticks behind, no more.
				expect(back).toBeGreaterThan(18);
				expect(back).toBeLessThan(20 + DELAY + 6);
				for (const at of along.slice(back)) expect(at).toBeCloseTo(z, 6);
			}
		);

		it('guard, a thrower down with another playing on never stops the car', () => {
			const { along, world, z } = play([ME, 'b'], [ME], every);
			expect(world.hurled).toBeUndefined();
			const went = along.slice(1).map((at, i) => at - along[i]!);
			expect(Math.min(...went)).toBeGreaterThan(-1e-6);
			expect(along.at(-1)).toBeCloseTo(z, 6);
		});
	});
});
