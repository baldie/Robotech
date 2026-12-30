import { describe, expect, it } from 'vitest';

import { DRAWING, FULL, IDLE_MS, IN_USE, mayNotStart, mustStop, type Look } from './guard.ts';

const free: Look = { idleMs: IDLE_MS, screen: 5, gpu: 1, builders: [] };

describe('starting', () => {
	it('waits for half an hour with no key or mouse', () => {
		expect(mayNotStart(free)).toBeNull();
		expect(mayNotStart({ ...free, idleMs: IDLE_MS - 1 })).toBe(IN_USE);
	});

	it('waits for a game, in full screen or in a window', () => {
		for (const screen of [2, 3, 4]) expect(mayNotStart({ ...free, screen })).toBe(FULL);
		expect(mayNotStart({ ...free, gpu: 60 })).toBe(DRAWING);
		// Windows would not say how busy the card is: the other signs decide.
		expect(mayNotStart({ ...free, gpu: null })).toBeNull();
	});

	it('waits for a builder, and names its ticket', () => {
		expect(mayNotStart({ ...free, builders: ['3865', 'rv-3900'] })).toBe(
			'builders were busy on #3865, rv-3900'
		);
	});
});

describe('stopping', () => {
	it('is for any key or mouse since it began', () => {
		expect(mustStop({ ...free, idleMs: IDLE_MS + 5000 }, 5000)).toBeNull();
		expect(mustStop({ ...free, idleMs: 300 }, 5000)).toBe('David came back');
	});

	it('is for a full-screen app and for a builder', () => {
		expect(mustStop({ ...free, screen: 3 }, 5000)).toBe('a full-screen app opened');
		expect(mustStop({ ...free, builders: ['12'] }, 5000)).toBe('a builder started: #12');
	});
});
