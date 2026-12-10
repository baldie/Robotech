import { describe, expect, it } from 'vitest';
import { gearRules } from '../city/pick';
import { pickSdf1, SDF1_SCALE } from '../sdf1';
import { PROMETHEUS_DECK } from '../intro/launch';
import { sdf1Proxies, sdf1SealedProxies } from './sdf1';
import { cutSpan, hullProxies, sdf1bOpenProxies, sdf1bProxies, SDF1B_SPANS } from './sdf1b';

describe('which SDF-1 the run collides with (#282)', () => {
	it('is the new one unless the link (or Options > Experimental > Old SDF-1) says sdf1=old', () => {
		expect(pickSdf1('')).toBe('new');
		expect(pickSdf1('?sdf1=new')).toBe('new');
		expect(pickSdf1('?sdf1=old')).toBe('old');
		expect(pickSdf1('?sdf1=OLD')).toBe('old');
		expect(hullProxies('old')).toEqual({ sealed: sdf1SealedProxies, open: sdf1Proxies });
		expect(hullProxies('new')).toEqual({ sealed: sdf1bProxies, open: sdf1bOpenProxies });
	});

	it('lands the landing gear on the hull shown', () => {
		expect(gearRules('', null)?.ground.open).toBe(sdf1bOpenProxies);
		expect(gearRules('?sdf1=old', null)?.ground.open).toBe(sdf1Proxies);
	});

	it('has the new ship’s boxes scaled as today’s, nothing ahead of the bow and none over the runway', () => {
		expect(sdf1bProxies).toHaveLength(SDF1B_SPANS.length);
		const bow = Math.max(...sdf1bProxies.map((b) => b.center.x + b.half.x));
		expect(bow).toBeCloseTo(PROMETHEUS_DECK.bowX, 0);
		// The deck's own box tops out at the deck: the craft rides on it as on today's.
		const over = sdf1bProxies.filter(
			(b) =>
				b.center.x + b.half.x > PROMETHEUS_DECK.bowX - 70 * SDF1_SCALE &&
				Math.abs(b.center.z - PROMETHEUS_DECK.z) < b.half.z &&
				b.center.y + b.half.y > PROMETHEUS_DECK.top + SDF1_SCALE
		);
		expect(over).toEqual([]);
	});
});

describe('cutting the breach notch from a box (#589)', () => {
	it('leaves a box it misses whole', () => {
		expect(cutSpan([0, 10, 0, 10, 0, 10], [20, 30, 0, 10, 0, 10])).toEqual([[0, 10, 0, 10, 0, 10]]);
	});

	it('splits a box around a hole in its face into pieces that fill the rest exactly', () => {
		const pieces = cutSpan([0, 10, 0, 10, 0, 10], [4, 6, 4, 6, 8, Infinity]);
		const volume = (s: readonly number[]) => (s[1]! - s[0]!) * (s[3]! - s[2]!) * (s[5]! - s[4]!);
		expect(pieces.reduce((sum, p) => sum + volume(p), 0)).toBeCloseTo(1000 - 2 * 2 * 2, 9);
		// None reaches into the hole.
		for (const p of pieces) {
			const inside = p[0]! < 6 && p[1]! > 4 && p[2]! < 6 && p[3]! > 4 && p[5]! > 8;
			expect(inside).toBe(false);
		}
	});
});
