import { describe, expect, it } from 'vitest';
import type { RoundsLanded } from '../gun/gun';
import { STEP_MS } from '../loop';
import { HIT_RING, HIT_RING_IDLE, pickHitRing, stepHitRing, type HitRing } from './hitRing';

const ear = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const on = (kind: RoundsLanded['on'], z = 100, x = 0): RoundsLanded => ({
	at: { x, y: 0, z },
	on: kind
});

/** A second of ticks, `landed` on each. */
function second(landed: (tick: number) => readonly RoundsLanded[]) {
	let state = HIT_RING_IDLE;
	const rings: HitRing[] = [];
	for (let tick = 0; tick < 60; tick++) {
		const next = stepHitRing(state, landed(tick), ear, STEP_MS);
		state = next.state;
		if (next.ring) rings.push(next.ring);
	}
	return rings;
}

describe("the player's rounds heard on a foe (#3128)", () => {
	it('rings on the step they land, at most eight times a second', () => {
		// The gun's own rate: a round every three ticks.
		const rings = second((tick) => (tick % 3 ? [] : [on('hull')]));
		expect(rings.length).toBeGreaterThanOrEqual(6);
		expect(rings.length).toBeLessThanOrEqual(8);
		expect(stepHitRing(HIT_RING_IDLE, [on('shield')], ear, STEP_MS).ring?.on).toBe('shield');
		expect(second(() => [])).toEqual([]);
	});

	it("takes the clank's clips in turn", () => {
		const takes = second((tick) => (tick % 3 ? [] : [on('hull')])).map((r) => r.take);
		expect(takes.slice(0, 4)).toEqual([0, 1, 0, 1]);
	});

	it('of two foes in one step, the nearer', () => {
		const { ring } = stepHitRing(HIT_RING_IDLE, [on('hull', 300), on('shield', 50)], ear, STEP_MS);
		expect(ring?.on).toBe('shield');
	});

	it('is fainter further off, silent past its reach, and on its side', () => {
		const at = (z: number, x = 0) =>
			stepHitRing(HIT_RING_IDLE, [on('hull', z, x)], ear, STEP_MS).ring;
		expect(at(300)!.near).toBeLessThan(at(50)!.near);
		expect(at(HIT_RING.farthest + 1)).toBeNull();
		expect(at(100, 80)!.pan).toBeGreaterThan(0);
		expect(at(100, -80)!.pan).toBeLessThan(0);
		expect(stepHitRing(HIT_RING_IDLE, [on('hull')], null, STEP_MS).ring).toBeNull();
	});

	it('is off unless asked for', () => {
		expect([pickHitRing(''), pickHitRing('?hitring=on')]).toEqual([false, true]);
	});
});
