import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';

describe('the multiplayer tracer switch (#1556)', () => {
	it('is deleted (#1880 A, #1898): no Experimental switch reaches the tracer', () => {
		const params = EXPERIMENTS.map((e) => e.param);
		expect(params).not.toContain('mptabs');
		expect(params).not.toContain('mphost');
	});
});
