import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';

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
