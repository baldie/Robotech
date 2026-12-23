// The slower cases of kit.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { LINE, worstFrame } from './budgetSweep';

describe('the frame budget with the kits', () => {
	// Evacuation signs on (#336): measured over the sweep, desktop 421,172 at seed 11 (60, 380),
	// low power 253,908 at seed 11 (-480, 380); its own meshes counted whole, as if all in view.
	it('holds the worst frame under the lines with the evacuation signs on (#336)', () => {
		const desktop = worstFrame(
			11,
			false,
			[
				[60, 380],
				[240, 80]
			],
			60,
			true
		);
		expect(desktop.triangles).toBeLessThan(LINE.desktop);
		expect(worstFrame(11, true, [[-480, 380]], 60, true).triangles).toBeLessThan(LINE.lowPower);
	});
});
