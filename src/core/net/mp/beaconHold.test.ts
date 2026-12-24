/**
 * The targeting beacon's short hold in a shared world (#2935): the beacon is
 * the world's, and a teammate's step leaves the planter's press as it is. A
 * held Use plants it whoever joined first, on the planter's own page too, and
 * a tap plants nothing.
 */
import { describe, expect, it } from 'vitest';
import { createBeacon } from '../../beacon/beacon';
import { HOLDS } from '../../hold/hold';
import { STEP_MS } from '../../loop';
import { afoot, calm, start } from '../../players/stepWorld.checks';
import { createWorld, joinWorld, playerIdOf, stepWorld } from '../../players/world';
import { STAND_STILL } from '../../onfoot';
import type { Run } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import type { InputRecord } from '../messages';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

/** On an open roof of the city with the beacon in hand, nobody about to shell. */
const planter: Run = {
	...start(calm, { kind: 'beacon', pose: 'strike', fireIn: 1, shot: 'hatch' }),
	beacon: { ...createBeacon(), phase: 'carried' },
	lead: null,
	waves: null
};
/** The teammate, on foot on the street, their hands empty: the beacon is in the planter's. */
const mate: Run = {
	...afoot(calm),
	beacon: { ...planter.beacon!, heldBy: 'ada' },
	lead: null,
	waves: null
};

const PRESS = 5;
const HOLD = Math.ceil(HOLDS.beacon / STEP_MS);

/** The Use pressed on tick `from` and let go `ticks` later; nothing else touched. */
const uses =
	(...presses: { from: number; ticks: number }[]) =>
	(tick: number): InputRecord => {
		const r = record(tick, {
			foot: STAND_STILL,
			presses: presses.flatMap(({ from, ticks }) =>
				tick === from ? (['exit'] as const) : tick === from + ticks ? (['exitUp'] as const) : []
			)
		});
		const exitDown = presses.some(({ from, ticks }) => tick >= from && tick < from + ticks);
		return { ...r, held: { ...r.held, exitDown } };
	};
const idle = uses();

describe('the beacon planted with a teammate in the world (#2935)', () => {
	/** The ticks the beacon went down on, and the world after `n` of them. */
	function play(order: readonly ('ada' | 'ben')[], hands: (tick: number) => InputRecord, n = 90) {
		const runs = { ada: planter, ben: mate };
		let world = createWorld(runs[order[0]!], order[0]);
		for (const id of order.slice(1)) world = joinWorld(world, id, runs[id]);
		const latches = { ada: createLatch(), ben: createLatch() };
		const planted: number[] = [];
		for (let t = 0; t < n; t++) {
			const inputs = Object.fromEntries(
				order.map((id) => {
					const r = id === 'ada' ? hands(t) : idle(t);
					latch(latches[id], r);
					return [id, replayInput(latches[id], r)];
				})
			);
			const out = stepWorld(world, inputs, calm);
			world = out.world;
			if (out.steps['ada']?.beacon?.planted) planted.push(t);
		}
		return { world, planted };
	}

	it.each([
		['the planter joined first', ['ada', 'ben']],
		['the planter joined second', ['ben', 'ada']]
	] as const)('%s: a tap plants nothing, then a held Use plants it, once', (_, order) => {
		const tap = { from: PRESS, ticks: 4 };
		const tapped = play(order, uses(tap)).world;
		expect(tapped.beacon!.phase).toBe('carried');
		expect(tapped.beacon!.pressed).toBeUndefined();
		expect(tapped.players['ada']!.carries).toBe('beacon');

		const from = 40;
		const { world, planted } = play(order, uses(tap, { from, ticks: 40 }));
		// On the tick it plants for a player alone, 350 ms from the press.
		expect(planted).toEqual(play(['ada'], uses(tap, { from, ticks: 40 })).planted);
		expect(planted).toEqual([from + HOLD - 1]);
		expect(world.beacon).toMatchObject({ phase: 'planted', planted: { by: 'ada' } });
		expect(world.players['ada']!.carries).toBeNull();
	});
});

describe('the same in a hosted room (#2935)', () => {
	const PIPES: readonly [string, SimOptions][] = [
		['a perfect pipe', {}],
		['a 100 ms pipe', { delay: 100 }]
	];
	describe.each(PIPES)('on %s', (_, pipe) => {
		it.each([0, 1])('seat %i holds the Use: its page and the room both plant it', (seat) => {
			let seated = 0;
			const h = createSharedRoom({
				rules: calm,
				pipe,
				world: { start: () => (seated++ === seat ? planter : mate) },
				alive: false,
				script: (i, tick) => (i === seat ? uses({ from: 30, ticks: 40 }) : idle)(tick)
			});
			const page = h.pages[seat]!;
			const phases: string[] = [];
			h.run(0.5);
			for (let t = 0; t < 150; t++) {
				h.run(1);
				const phase = page.run?.beacon?.phase;
				if (phase && phase !== phases.at(-1)) phases.push(phase);
			}
			const me = playerIdOf(page.mp.token!);
			expect(h.inside.truth(page.mp.you!)!.beacon).toMatchObject({
				phase: 'planted',
				planted: { by: me }
			});
			// Down once on the planter's page, never taken back into the hand.
			expect(phases).toEqual(['carried', 'planted']);
			expect(h.pages[1 - seat]!.run!.beacon!.phase).toBe('planted');
			expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
		});
	});
});
