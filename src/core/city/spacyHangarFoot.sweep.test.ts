import { describe, it } from 'vitest';
import { cityLayout } from './simCity';
import { checkHangarOnFoot } from './spacyHangarFoot.checks';

/** The exhaustive case behind spacyHangarFoot.test.ts's sample (#472): the first 30 cities with the hangar. */
describe('the U.N. Spacy hangar depot on foot, every city (#1516)', () => {
	for (let seed = 1; seed <= 30; seed++)
		it(`city ${seed}`, () => {
			checkHangarOnFoot(cityLayout('?unhangar=on', seed), { room: 1, hall: 4, clip: 2 });
		});
});
