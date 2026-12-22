import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/simCity';
import { createLift, deckTop } from '../spacy/lift';
import type { ChaseView } from './chase';
import { cityVolume, HOLD_CLEARANCE, keepInHull } from './hull';
import { LIFT_CAM, liftOverhead, liftOverheadWeight, overheadView } from './liftOverhead';

const facing = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const riding = (ride: 'down' | 'up' | null, deck: number) => ({ ...createLift(), ride, deck });

describe('the camera overhead on the hangar lift (#2419)', () => {
	it('is the chase seat at a stop, overhead through the travel, easing in and out', () => {
		expect(liftOverheadWeight(null)).toBe(0);
		expect(liftOverheadWeight(riding(null, 0))).toBe(0);
		expect(liftOverheadWeight(riding(null, 1))).toBe(0);
		// The ride up waits under its door at the bottom: not yet.
		expect(liftOverheadWeight(riding('up', 1))).toBe(0);
		expect(liftOverheadWeight(riding('down', 0))).toBe(0);
		for (const d of [0.2, 0.5, 0.8]) {
			expect(liftOverheadWeight(riding('down', d))).toBe(1);
			expect(liftOverheadWeight(riding('up', d))).toBe(1);
		}
		const half = LIFT_CAM.ease / 2;
		expect(liftOverheadWeight(riding('down', half))).toBeCloseTo(0.5);
		expect(liftOverheadWeight(riding('up', half))).toBeCloseTo(0.5);
		expect(liftOverheadWeight(riding('down', 1 - half))).toBeCloseTo(0.5);
	});

	it('looks straight down on the machine, its nose at the top of the frame', () => {
		const at = { x: 10, y: -5, z: 20 };
		const v = overheadView(at, facing(Math.PI / 2));
		expect(v.eye).toEqual({ x: 10, y: -5 + LIFT_CAM.height, z: 20 });
		expect(v.target).toEqual(at);
		// Yaw +90 degrees turns +z to +x: the nose.
		expect(v.up.x).toBeCloseTo(1);
		expect(v.up.z).toBeCloseTo(0);
	});

	it('leaves the chase seat alone at weight 0 and replaces it at 1', () => {
		const chase: ChaseView = {
			eye: { x: 0, y: 8, z: -32 },
			target: { x: 0, y: 0, z: 0 },
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		expect(liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 0)).toBe(chase);
		expect(liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 1).eye).toEqual({
			x: 0,
			y: LIFT_CAM.height,
			z: 0
		});
		const halfway = liftOverhead(chase, { x: 0, y: 0, z: 0 }, facing(0), 0.5);
		expect(Math.hypot(halfway.up.x, halfway.up.y, halfway.up.z)).toBeCloseTo(1);
	});

	it('never meets the shaft or the hold on the way: the hold clamp leaves its eye where it is', () => {
		// A Guardian's pivot over the deck, from the street to the hall's floor, on real cities' hangars.
		for (const seed of [1, 2, 3, 7]) {
			const layout = cityLayout('?unhangar=on', seed);
			const volume = cityVolume(layout);
			for (const h of layout.spacyHangars ?? []) {
				for (let k = 0; k <= 20; k++) {
					const at = { x: h.at.x, y: deckTop(h, k / 20) + 4.5, z: h.at.z };
					const v = overheadView(at, facing(k));
					const kept = keepInHull(v, volume, HOLD_CLEARANCE.craft);
					expect(
						Math.hypot(kept.eye.x - v.eye.x, kept.eye.y - v.eye.y, kept.eye.z - v.eye.z)
					).toBeLessThan(0.01);
				}
			}
		}
	});
});
