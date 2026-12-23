// The slower cases of spareDeck.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { pickSpare } from '../spare/spare';
import { cityRules, hangars, onFootBy, lose } from './spareDeck.checks';

describe('the spare waits on the lowered deck of the furthest hangar (#1774)', () => {
	it('with no hangar (`?unhangar=off`) or `?sparehangar=off`, the spare rises at a street bay as before', () => {
		for (const q of ['&unhangar=off', '&unhangar=on&sparehangar=off']) {
			const r = cityRules(q);
			const lost = { ...hangars[0]!.at };
			const spare = lose(onFootBy(0, r), lost, r);
			expect(spare.hangar!.deck).toBeUndefined();
			expect(spare.hangar!.bay).not.toBeNull();
			expect(spare.craft.position.y).toBeLessThan(0);
		}
		expect(pickSpare('?sparehangar=off')!.hangar).toBe(false);
		expect(pickSpare('')!.hangar).toBe(true);
	});
});
