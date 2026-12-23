/**
 * One seat an Intruder in the Battloid's grapple (#2466): two pages in one
 * hosted room that steps one world, both Battloids stood before the same foe.
 * Whoever the room has first holds it, both pages are told which seat that is,
 * and the other's presses do nothing at all: they fill no ring, take no foe,
 * and never get their pilot out.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../../combat/damage';
import { defaultGrappleTuning as tuning } from '../../guardian/grapple';
import { STEP_MS } from '../../loop';
import * as onFootCode from '../../onfoot';
import { playerIdOf } from '../../players/world';
import { createRun, stepRun, useOffer, type Run, type RunInput, type RunRules } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import type { View } from '../view';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const rules: RunRules = {
	...OPEN_AIR,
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
	let run = createRun(rules, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), rules).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
})();

/** Seat `i`'s: 8 m apart, the one foe ahead of the pair of them, within both their arms' reach. */
function standoff(i: number): Run {
	const { position } = stood.craft;
	const craft = { ...stood.craft, position: { ...position, x: position.x + i * 8 } };
	const at = { x: position.x + 4, y: position.y - 2, z: position.z + 10 };
	return {
		...stood,
		craft,
		craftBefore: craft,
		foeSerial: 7,
		lead: {
			id: 7,
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 1, z: 0, w: 0 },
			moving: false,
			health: createHealth('heavy'),
			role: 'armour'
		}
	};
}

/** Both pages' first press, on one tick of theirs. */
const GRAB = 30;

/** Two pages, page `i` pressing the Use on the ticks `presses` says, and silent from when it is `gone`. */
function room(
	presses: (page: number, tick: number) => boolean,
	pipe: SimOptions = {},
	gone: (page: number, tick: number) => boolean = () => false
) {
	let seated = 0;
	const h = createSharedRoom({
		rules,
		pipe,
		world: { start: () => standoff(seated++) },
		alive: false,
		script: (i, tick) =>
			gone(i, tick) ? null : record(tick, { presses: presses(i, tick) ? ['exit'] : [] })
	});
	const ids = h.pages.map((p) => playerIdOf(p.mp.token!));
	const truth = (i: number): View => h.inside.truth(h.pages[i]!.mp.you!)!;
	/** The page whose Battloid has a grip, in the room. */
	const holders = () => [0, 1].filter((i) => truth(i).mode?.grip);
	/** Steps on until the room has a grip. */
	const untilHeld = () => {
		// Everybody in, and still short of the first press.
		h.run(GRAB - 5);
		expect(h.pages.map((p) => p.client.entries)).toEqual([1, 1]);
		expect(holders()).toEqual([]);
		for (let t = 0; t < 120 && !holders().length; t++) h.run(1);
		expect(holders()).toHaveLength(1);
		return holders()[0]!;
	};
	return { ...h, ids, truth, holders, untilHeld };
}

const held = (run: View | null) => run?.lead?.grappled;

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }],
	['a jittery pipe that drops and reorders', { delay: 80, jitter: 30, drop: 0.05, reorder: true }]
];

describe('two seats press Grab on one Intruder on the same tick (#2466)', () => {
	it.each(PIPES)('on %s both pages see one grip, held by the same seat', (_, pipe) => {
		const h = room((_i, t) => t === GRAB, pipe);
		const winner = h.untilHeld();
		const loser = 1 - winner;
		// Time for the word to reach both, and the loser's page to put right the grab it made.
		h.run(40);
		expect(h.holders()).toEqual([winner]);
		const by = h.ids[winner];
		expect(held(h.truth(0))).toEqual({ phase: 'held', by });
		for (const p of h.pages) expect(held(p.run)).toEqual({ phase: 'held', by });
		expect(h.pages[winner]!.run!.mode!.grip).toMatchObject({ foe: 7, presses: 0 });
		expect(h.pages[loser]!.run!.mode!.grip).toBeUndefined();
	});

	it("the other seat's mash counts for nothing: no ring, no foe, and its pilot stays in", () => {
		const mashed = (loser: number, pipe: SimOptions) => {
			// The loser mashes on; the holder never presses again.
			const h = room((i, t) => t === GRAB || (i === loser && t > GRAB && t % 4 === 0), pipe);
			const winner = h.untilHeld();
			expect(winner).toBe(1 - loser);
			const rings: number[] = [];
			// The ring drains from its start to nothing: the whole grip.
			for (let t = 0; t < 120; t++) {
				const { grip } = h.truth(winner).mode!;
				if (!grip) break;
				expect(grip.presses).toBe(0);
				rings.push(grip.fill);
				expect(h.truth(loser).mode!.grip).toBeUndefined();
				expect(h.truth(loser).foot).toBeNull();
				h.run(1);
			}
			expect(rings.length).toBeGreaterThan(40);
			expect(rings).toEqual([...rings].sort((a, b) => b - a));
			expect(h.pages[loser]!.heard.some((s) => s.foot?.exited)).toBe(false);
		};
		mashed(1, {});
		mashed(1, { delay: 100 });
	});

	it('neither does the end of that mash get its pilot out once the foe is thrown', () => {
		const quiet = Math.round(tuning.exitQuietMs / STEP_MS);
		// Both mash together; the loser stops soon after the throw, and presses afresh well after.
		let thrown = Infinity;
		const h = room((i, t) =>
			t < GRAB ? false : t === thrown + quiet + 60 ? i === 1 : t < thrown + 20 && t % 4 === 2
		);
		expect(h.untilHeld()).toBe(0);
		const aboard = () => [0, 1].map((i) => h.truth(i).foot);
		for (let t = 0; t < 200 && thrown === Infinity; t++) {
			h.run(1);
			expect(aboard()).toEqual([null, null]);
			if (h.truth(0).lead?.grappled?.phase === 'flying') thrown = h.pages[0]!.client.tick;
		}
		expect(held(h.truth(1))).toMatchObject({ phase: 'flying', by: h.ids[0] });
		for (let t = 0; t < quiet + 40; t++) {
			h.run(1);
			expect(aboard()).toEqual([null, null]);
		}
		h.run(60);
		expect(h.truth(1).foot).not.toBeNull();
		expect(h.truth(0).foot).toBeNull();
	});

	it('the seat that lost it is offered nothing while it is held, and may grab it once it is free', () => {
		const h = room((i, t) => t === GRAB || (i === 1 && t === 200));
		expect(h.untilHeld()).toBe(0);
		h.run(20);
		expect(useOffer(h.pages[0]!.run!, rules)).toBe('wrestle');
		expect(useOffer(h.pages[1]!.run!, rules)).toBeNull();
		// The holder never mashes: the foe breaks free, and is anybody's again.
		h.run(100);
		expect(h.holders()).toEqual([]);
		expect(h.truth(0).lead!.grappled ?? null).toBeNull();
		h.run(60);
		expect(h.holders()).toEqual([1]);
		for (const p of h.pages) expect(held(p.run)).toEqual({ phase: 'held', by: h.ids[1] });
	});

	it('a holder whose page has dropped lets it go, once they are no longer stepped', () => {
		// Seat 1 fills the ring most of the way, then is gone: it would outlast the two
		// seconds their last hands are flown on, and stay in them as long as the seat is kept.
		const gone = GRAB + 27;
		const h = room(
			(i, t) => (i === 0 ? t >= GRAB && (t - GRAB) % 4 === 0 : t === GRAB),
			{},
			(i, t) => i === 0 && t >= gone
		);
		expect(h.untilHeld()).toBe(0);
		h.run(30);
		const { you } = h.pages[0]!.mp;
		h.room.leave(1);
		h.run(110);
		expect(h.holders()).toEqual([0]);
		h.run(30);
		expect(h.room.roster.some((r) => r.id === you)).toBe(true);
		expect(h.holders()).toEqual([]);
		expect(held(h.pages[1]!.run) ?? null).toBeNull();
		expect(useOffer(h.pages[1]!.run!, rules)).toBe('grab');
	});
});
