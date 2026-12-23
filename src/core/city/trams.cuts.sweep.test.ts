// Another city's train behind trams.cuts.test.ts (#2560, #2713).
import { describe, it } from 'vitest';
import { riding, rulesOf, wavePassed } from './trams.cuts.checks';

describe('riding a tram through a cutscene (#2560)', () => {
	it('city 7: a wave breaks in between stations, the pilot rides on', () => {
		const rules = rulesOf(7);
		wavePassed(riding(rules, 26), rules);
	});
});
