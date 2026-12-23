import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { defaultBattloidTuning, defaultGuardianTuning, level } from '../guardian/guardian';
import { macrossCity } from './levels';
import { RAMP_LENGTH, TUNNEL } from './tunnel';
import { battloid, stroll, t } from './tunnel.checks';

/** The exhaustive case behind tunnel.test.ts's sample (#472): every one of the first 200 cities lays its tunnel (#671). */
describe('every city lays a tunnel (#671)', () => {
	it('the first 200 seeds each have one, from near one end of town to near the other', () => {
		for (let seed = 1; seed <= 200; seed++) {
			const t = macrossCity(seed, { tunnel: true }).tunnel;
			expect(t, `seed ${seed}`).toBeTruthy();
			const [w, e] = t!.mouths;
			expect(w.x0).toBeLessThan(-600);
			expect(e.x1).toBeGreaterThan(480);
			expect(e.portal - w.portal).toBeGreaterThan(1000);
		}
	}, 240_000);
});

describe('every form walks down a mouth (#671)', () => {
	const B = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
	const w = t.mouths[0];
	const start = (foot: number): FlightState => ({
		position: { x: w.x0 - 6, y: foot, z: t.z - 10 },
		orientation: level(Math.PI / 2),
		speed: 0
	});

	it('Battloid, not designed for, goes down the ramp, is held at the portal, and walks back out', () => {
		const foot = B.battloid.footHeight;
		const down = stroll(B, battloid(), start(foot), 40, () => false);
		// Too tall for 16 m: the lintel stops it short of the portal, never through the roof.
		expect(down.craft.position.x).toBeLessThan(w.portal);
		expect(down.craft.position.x).toBeGreaterThan(w.x0 + RAMP_LENGTH / 2);
		expect(down.worst).toBeLessThanOrEqual(TUNNEL.riser + 0.05);
		const turned = { ...down.craft, orientation: level(-Math.PI / 2) };
		const up = stroll(B, down.m, turned, 40, (c) => c.position.x < w.x0 - 10);
		expect(up.craft.position.x).toBeLessThan(w.x0 - 10);
		expect(up.craft.position.y - foot).toBeCloseTo(0, 1);
		expect(up.worst).toBeLessThanOrEqual(TUNNEL.riser + 0.05);
	});
});
