// The driver out at every tick from the passenger's Use until their page has
// heard of them (#2574), on three pipes: carLeft.test.ts runs a sample.
import { beforeAll, describe } from 'vitest';
import { leftUnheard, struckUnheard } from './carLeft.checks';
import { carPages, quietCity } from './carPages.checks';

let pages: ReturnType<typeof carPages>;
beforeAll(() => {
	pages = carPages(quietCity());
}, 60_000);

const GAPS = Array.from({ length: 16 }, (_, gap) => gap);

// `struck`: gaps with ticks left before the page hears; each tries every one of them.
describe.each([
	['a steady', { delay: 40 }, [0, 2, 4]],
	['a jittery', { delay: 60, jitter: 40 }, [0, 4, 8]],
	['a lossy', { delay: 50, jitter: 30, drop: 0.2, reorder: true }, [0, 4, 8, 12]]
])(
	'the car left before its driver has heard of the passenger (#2574), on %s pipe',
	(_, pipes, struck) => {
		leftUnheard(() => pages, pipes, GAPS, [2, 7]);
		describe('and hit then, empty on their page (#2600)', () => {
			struckUnheard(() => pages, pipes, struck);
		});
	}
);
