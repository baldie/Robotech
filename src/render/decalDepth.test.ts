import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import { DECAL_STEPS, decalDepth } from './decalDepth';

describe('decalDepth (#486)', () => {
	it('pulls a decal forward square on as well as at a slant', () => {
		const m = new StandardMaterial('decal', new Scene(new NullEngine()));
		decalDepth(m);
		expect(m.zOffset).toBe(-2);
		// The constant term: what a face seen square on gets, where the slope term is nothing.
		expect(m.zOffsetUnits).toBe(-DECAL_STEPS);
		decalDepth(m, 1);
		expect(m.zOffset).toBe(-1);
	});
});
