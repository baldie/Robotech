/**
 * A salvage let go starts again from nothing (#4332), in a world of two: each
 * player's own hands, as the input records a server reads, and nobody else's.
 */
import { expect, it } from 'vitest';
import { at, placeOf, rules } from '../earth/scrap.checks';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { createWorld, joinWorld, stepWorld } from '../players/world';
import { createLatch, handsOff, latch, replayInput } from './input';
import type { InputRecord } from './messages';

/** One player's device: the Use down or up at each tick, its edges on the record. */
function device() {
	const from = createLatch();
	let was = false;
	return (tick: number, down: boolean) => {
		const idle = handsOff(tick);
		const record: InputRecord = {
			...idle,
			presses: down === was ? [] : [down ? 'exit' : 'exitUp'],
			held: { ...idle.held, exitDown: down }
		};
		was = down;
		latch(from, record);
		return replayInput(from, record);
	};
}

it('resets for whoever let go, and not for the other at theirs (#4332)', () => {
	const [car, dumpster] = [placeOf('car'), placeOf('dumpster')];
	let world = joinWorld(createWorld(at(car), 'ada'), 'ben', at(dumpster));
	const [ada, ben] = [device(), device()];
	const ticks = (ms: number) => Math.round(ms / STEP_MS);
	const [off, on] = [ticks(1500), ticks(1700)];
	const done = (id: 'ada' | 'ben') => world.players[id]!.scrap!.spots[0]!.heldMs ?? 0;
	const out = { ada: -1, ben: -1 };
	for (let t = 0; t < on + ticks(HOLDS.salvage + 200); t++) {
		const hands = { ada: ada(t, t < off || t >= on), ben: ben(t, true) };
		({ world } = stepWorld(world, hands, rules));
		for (const id of ['ada', 'ben'] as const)
			if (out[id] < 0 && world.players[id]!.scrap!.spots.some((s) => s.emptiedAt !== undefined))
				out[id] = t;
		if (t === off - 1) expect(done('ada')).toBeGreaterThan(1300);
		if (t === on - 1) {
			expect(world.players['ada']!.scrap!.spots).toEqual([{ place: car }]);
			expect(world.players['ada']!.scrap!.have).toBe(0);
			expect(done('ben')).toBeGreaterThan(1500);
		}
	}
	expect(Math.abs(out.ben * STEP_MS - HOLDS.salvage)).toBeLessThan(60);
	expect(Math.abs((out.ada - on) * STEP_MS - HOLDS.salvage)).toBeLessThan(60);
});
