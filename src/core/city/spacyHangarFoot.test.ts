import { describe, it } from 'vitest';
import { cityLayout } from './simCity';
import { checkHangarOnFoot } from './spacyHangarFoot.checks';

// City 9 (#472): spacyHangarFoot.sweep.test runs cities 1 and 5 too, and many more at a finer step.
// City 9's hangar depot lost its room over most of its floor before #1516.
describe('the U.N. Spacy hangar depot on foot (#1516)', () => {
	for (const seed of [9])
		it(`city ${seed}: the room drawn wherever the pilot stands in it, the camera in the room and in the hall`, () => {
			checkHangarOnFoot(cityLayout('?unhangar=on', seed));
		});
});
