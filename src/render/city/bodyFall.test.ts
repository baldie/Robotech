// Each Invid is drawn lying down just as core has its body hit the ground (#4333).
import { describe, expect, it } from 'vitest';
import { BODY_FALL, overBy } from '../../core/earth/bodyFall';
import type { Scout } from '../../core/earth/scout';
import { poseAt as royalAt } from './royalMoves';
import { FALL } from './scoutMoves';
import { ACTS as TROOPER_ACTS } from './shockTrooperMoves';
import { SOLDIER_FALL } from './soldierView';

describe('down as its crash is heard (#4333)', () => {
	it('takes as long as core says', () => {
		expect(FALL.dropMs).toBe(BODY_FALL.scout.hitMs);
		expect(SOLDIER_FALL.dropMs).toBe(BODY_FALL.soldier.hitMs);
		expect(TROOPER_ACTS.down * 1000).toBeCloseTo(BODY_FALL.shockTrooper.hitMs, 6);
		// The Battloid's view goes through `down` in `hitMs / 0.88`: flat there, and not before.
		expect(royalAt('down', 0.88).fallen).toBeCloseTo(1, 5);
		expect(royalAt('down', 0.83).fallen).toBeLessThan(0.95);
	});

	it('goes over as it drops, no further than flat, and never behind core', () => {
		const s = {} as Scout;
		const { hitMs, air } = BODY_FALL.royalCommand;
		expect(overBy(100, s, 'royalCommand', true, 20)).toBe(100 + 20 * air);
		expect(overBy(hitMs - 1, s, 'royalCommand', true, 20)).toBe(hitMs);
		expect(overBy(hitMs, s, 'royalCommand', false, 20)).toBe(hitMs + 20);
		expect(overBy(0, { fall: { ms: 900, hit: false } } as Scout, 'scout', false, 16)).toBe(900);
	});
});
