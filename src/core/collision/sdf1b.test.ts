import { describe, expect, it } from 'vitest';
import { gearRules } from '../city/pick';
import { pickSdf1, SDF1_SCALE } from '../sdf1';
import { PROMETHEUS_DECK } from '../intro/launch';
import { sdf1Proxies, sdf1SealedProxies } from './sdf1';
import { hullProxies, sdf1bProxies, SDF1B_SPANS } from './sdf1b';

describe('which SDF-1 the run collides with (#282)', () => {
	it('is today’s unless the link (or Options > Experimental) says sdf1=new', () => {
		expect(pickSdf1('')).toBe('today');
		expect(pickSdf1('?sdf1=old')).toBe('today');
		expect(pickSdf1('?sdf1=new')).toBe('new');
		expect(hullProxies('today')).toEqual({ sealed: sdf1SealedProxies, open: sdf1Proxies });
		expect(hullProxies('new')).toEqual({ sealed: sdf1bProxies, open: sdf1bProxies });
	});

	it('lands the landing gear on the hull shown', () => {
		expect(gearRules('?sdf1=new', null)?.ground.open).toBe(sdf1bProxies);
		expect(gearRules('', null)?.ground.open).toBe(sdf1Proxies);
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
