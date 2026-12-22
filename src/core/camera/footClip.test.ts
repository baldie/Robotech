import { describe, it } from 'vitest';
import { bunkerCity } from '../depot/bunker.checks';
import { checkFootClip } from './footClip.checks';

// A sample of seeds (#472): every depot of each. footClip.sweep.test runs every seed.
describe('the shoulder camera stays in a bunker room (#1152)', () => {
	for (const seed of [0, 5])
		it(`city ${seed}: round the rack and over the room, every way round`, () => {
			checkFootClip(bunkerCity(seed), 3);
		});
});
