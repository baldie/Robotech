import { describe, expect, it } from 'vitest';
import { edgeTilt } from '../guardian/look';
import { aimLimits, arcAim, edgeTurn, screenToAim, type AimPoint, type Gunner } from './aim';
import { playArea } from './reticleDepth';
import { heldSight } from './sight';

/**
 * #1025, David: "in the veritech, city biome ... down is moving way too slow,
 * its almost not moving". The city Guardian's HUD as the city-guardian
 * baseline draws it at 1280 x 720: the top bar ends about 52 px down, the
 * bottom band (Get out, Fire, Transform) starts about 520 px down; the
 * reticle's half size at today's 2x is 22.4 px.
 */
const lens = { fov: 0.83, aspect: 1280 / 720, vertical: true };
const city = playArea({ width: 1280, height: 720 }, { top: 52, bottom: 520 }, 22.4);

describe('the mouse looks down as readily as up in the city (#1025)', () => {
	it('repro: measured against the cone, the bottom of the play area asks for no tilt at all', () => {
		// What #990 left: the reticle held above the bottom band, the tilt read
		// against the cone's own bottom, well below it.
		const limits = aimLimits(lens);
		const lowest = screenToAim({ x: 0, y: city.bottom }, lens);
		const highest = screenToAim({ x: 0, y: city.top }, lens);
		expect(edgeTilt(lowest, limits)).toBeCloseTo(0, 12);
		expect(edgeTilt(highest, limits)).toBeGreaterThan(0.2);
	});

	it('the cursor pushed to the bottom tilts down at the full rate, as the top tilts up', () => {
		const down = heldSight({ x: 0, y: 1 }, lens, city, null);
		const up = heldSight({ x: 0, y: -1 }, lens, city, null);
		expect(edgeTilt(down.point, down.reach!)).toBeCloseTo(-1, 9);
		expect(edgeTilt(up.point, up.reach!)).toBeCloseTo(1, 9);
	});

	it('the same share of the way to either edge asks for the same tilt', () => {
		const share = (y: number) => {
			const s = heldSight({ x: 0, y }, lens, city, null);
			return edgeTilt(s.point, s.reach!);
		};
		// 85% of the way from the centre to the play area's top, and to its bottom.
		const centre = heldSight({ x: 0, y: 0 }, lens, city, null);
		expect(centre.point.y).toBe(-0);
		const angle = (t: number) => Math.atan(t);
		const reach = centre.reach!;
		const at = (t: number) => -Math.tan(angle(t) * 0.85) / Math.tan(lens.fov / 2);
		expect(share(at(reach.up))).toBeCloseTo(-share(-at(reach.down)), 9);
	});

	it('the gun’s arc holding the reticle higher still: its edge is still the full tilt', () => {
		const g: Gunner = {
			// A seat high over a tall mount, looking well down at the street.
			eye: { x: 0, y: 40, z: -10 },
			target: { x: 0, y: 0, z: 25 },
			mount: { x: 0, y: 20, z: 0 },
			facing: { x: 0, y: 0, z: 1 },
			ground: 0
		};
		const limits = aimLimits(lens);
		const arc = (p: AimPoint) => arcAim(p, limits, g);
		const down = heldSight({ x: 0, y: 1 }, lens, city, arc);
		expect(down.reach!.down).toBeGreaterThan(0);
		expect(down.reach!.down).toBeLessThan(-screenToAim({ x: 0, y: city.bottom }, lens).y);
		expect(edgeTilt(down.point, down.reach!)).toBeCloseTo(-1, 6);
	});

	it('left and right, the same', () => {
		const right = heldSight({ x: 1, y: 0 }, lens, city, null);
		const left = heldSight({ x: -1, y: 0 }, lens, city, null);
		expect(edgeTurn(right.point, right.reach!)).toBeCloseTo(1, 9);
		expect(edgeTurn(left.point, left.reach!)).toBeCloseTo(-1, 9);
	});
});
