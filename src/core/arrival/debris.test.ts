import { describe, expect, it } from 'vitest';
import { ARRIVAL, createArrival, stepArrival, type Arrival } from './arrival';
import { DEBRIS_SECONDS, debrisAt, debrisClock, looseDebris } from './debris';

const breach = {
	hole: { x: -1040, y: 440, z: 0 },
	half: { x: 55, z: 75 },
	heading: { x: 1, y: 0, z: 0 }
};

describe('looseDebris', () => {
	const pieces = looseDebris(breach);

	it('is the same every run', () => {
		expect(looseDebris(breach)).toEqual(pieces);
	});

	it('starts at the torn rim, just under the ceiling', () => {
		expect(pieces.length).toBeGreaterThan(8);
		for (const p of pieces) {
			const r = Math.hypot(
				(p.from.x - breach.hole.x) / breach.half.x,
				(p.from.z - breach.hole.z) / breach.half.z
			);
			expect(r).toBeGreaterThan(0.6);
			expect(r).toBeLessThan(1.1);
			expect(p.from.y).toBeLessThanOrEqual(breach.hole.y);
		}
	});
});

describe('debrisAt', () => {
	const piece = looseDebris(breach)[0]!;

	it('falls, and falls faster: weight, not drift', () => {
		const y = (t: number) => debrisAt(piece, t).position.y;
		const first = y(0) - y(1);
		const second = y(1) - y(2);
		expect(first).toBeGreaterThan(0);
		expect(second - first).toBeCloseTo(9.81, 1);
	});

	it('lands before the clock stops: no plate is hidden in mid-air (#253 review)', () => {
		for (const p of looseDebris(breach)) {
			expect(debrisAt(p, DEBRIS_SECONDS).position.y).toBeLessThanOrEqual(0);
		}
	});

	it('is still falling a few seconds in: the street is a long way down', () => {
		expect(looseDebris(breach).every((p) => debrisAt(p, 4).position.y > 0)).toBe(true);
	});

	it('tumbles', () => {
		expect(debrisAt(piece, 1).spin).not.toEqual(debrisAt(piece, 0).spin);
	});
});

describe('debrisClock', () => {
	const at = (until: (a: Arrival) => boolean) => {
		let { arrival, craft } = createArrival(breach, 150);
		while (!until(arrival)) ({ arrival, craft } = stepArrival(arrival, craft, 1000 / 60));
		return arrival;
	};

	it('has nothing loose until the fighter breaks through', () => {
		expect(debrisClock(at((a) => a.travelled > 10))).toBeNull();
		expect(debrisClock(at((a) => a.travelled > ARRIVAL.lead + 5))).toBeGreaterThan(0);
	});

	it('is done after a while: the pieces have landed', () => {
		const late = at((a) => a.ms > (ARRIVAL.lead / 150 + DEBRIS_SECONDS + 0.5) * 1000);
		expect(debrisClock(late)).toBeNull();
	});
});
