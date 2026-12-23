import { describe, expect, it } from 'vitest';
import { driftLine } from './drift';

describe('the desync count beside the frame rate (#2432)', () => {
	it('says how many snapshots were off, and the worst of them', () => {
		expect(driftLine({ desyncs: 0, worst: { metres: 0, radians: 0 } })).toBe('desync 0');
		expect(driftLine({ desyncs: 3, worst: { metres: 0.021, radians: 0.0042 } })).toBe(
			'desync 3 · worst 2.1 cm, 4.2 mrad'
		);
	});
});
