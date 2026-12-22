import { describe, it } from 'vitest';
import { cityLayout } from './simCity';
import { checkHangarOnFoot } from './spacyHangarFoot.checks';

// A sample of seeds (#472): spacyHangarFoot.sweep.test runs many more.
// City 9's hangar depot lost its room over most of its floor before #1516.
describe('the U.N. Spacy hangar depot on foot (#1516)', () => {
	for (const seed of [1, 5, 9])
		it(`city ${seed}: the room drawn wherever the pilot stands in it, the camera in the room and in the hall`, () => {
			checkHangarOnFoot(cityLayout('?unhangar=on', seed));
		});
});
