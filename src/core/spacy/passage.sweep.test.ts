// The slower cases of passage.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { createLift } from './lift';
import { PASSAGE_DOOR, passageDoor } from './passage';
import { hangars, passageOf, run, ticks, before, past } from './passage.checks';

describe("the passage's door, each player's own (#1773)", () => {
	it(
		'slides open as the pilot comes near on foot, and shuts behind them once they are away',
		{ timeout: 60_000 },
		() => {
			const hs = hangars();
			const k = hs.length - 1;
			const p = passageOf(hs[k]);
			expect(p, 'the last hangar has a passage').toBeTruthy();
			if (!p) return;
			const far = before(p, 8);
			let lift = run(createLift(k), far, 5);
			expect(passageDoor(lift, k)).toBe(0);
			lift = run(lift, before(p, 1.5), ticks(PASSAGE_DOOR.doorMs));
			expect(passageDoor(lift, k)).toBe(1);
			lift = run(lift, past(p, 6), ticks(PASSAGE_DOOR.doorMs));
			expect(passageDoor(lift, k)).toBe(0);
		}
	);
});
