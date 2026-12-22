import { describe, it } from 'vitest';
import { HOLD_CLEARANCE } from './hull';
import { checkHullCases, hullCases, SHAPES } from './hull.checks';
import { CAMERA_NEAR } from '../sdf1';

// Every wall every 100 m or so (56 m on the end walls), every corner's arc, floor to girders, the boom every 15 degrees round at 5 pitches (#954).
describe('the camera inside the hold, every wall and corner (#954)', () => {
	for (const { name, shape } of SHAPES)
		it(
			name,
			() => {
				const cases = hullCases(
					shape,
					24,
					[2, 12, 120, 380, 418],
					[0.25, 2, 4, 8, 30],
					24,
					[-1.2, -0.4, 0, 0.4, 1.2],
					[8, 22, 32]
				);
				checkHullCases(shape, cases, HOLD_CLEARANCE.craft, CAMERA_NEAR);
			},
			120_000
		);

	it('on foot', () => {
		for (const { shape } of SHAPES)
			checkHullCases(
				shape,
				hullCases(shape, 20, [0.5, 1.7, 30], [0.05, 0.5, 2], 24, [-0.4, 0, 0.4], [2, 3.5]),
				HOLD_CLEARANCE.foot,
				0.1
			);
	}, 120_000);
});
