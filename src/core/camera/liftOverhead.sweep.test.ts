// The slower cases of liftOverhead.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/simCity';
import { deckTop } from '../spacy/lift';
import { cityVolume, HOLD_CLEARANCE, keepInHull } from './hull';
import { overheadView } from './liftOverhead';
import { facing } from './liftOverhead.checks';

describe('the camera overhead on the hangar lift (#2419)', () => {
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
