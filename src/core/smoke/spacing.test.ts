import { describe, expect, it } from 'vitest';
import { createSpacing } from './spacing';

describe('smoke spacing across a retry (#2925)', () => {
	it('spaces puffs by the gap within a run', () => {
		const s = createSpacing(160);
		expect(s.due(1, 0)).toBe(true);
		expect(s.due(1, 100)).toBe(false);
		expect(s.due(1, 160)).toBe(true);
		expect(s.due(2, 100)).toBe(true);
	});

	it('puffs again at 60 s after a reset, though foe 1 last puffed at 300 s', () => {
		const s = createSpacing(160);
		expect(s.due(1, 300_000)).toBe(true);
		s.reset();
		expect(s.due(1, 60_000)).toBe(true);
	});
});
