import { describe, expect, it } from 'vitest';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import type { Awareness } from '../../core/guide/alert';
import {
	alertGlyph,
	createMarkAges,
	HEARD_SHOW_MS,
	scoutMarks,
	SPOTTED_SHOW_MS
} from './alertMark';

describe('the ? and ! over a Zentraedi (#449)', () => {
	it('shows ? while it searches, ! for a while once it has you, nothing unaware', () => {
		expect(alertGlyph('unaware', 0)).toBeNull();
		expect(alertGlyph(null, 0)).toBeNull();
		expect(alertGlyph('heard', 0)).toBe('?');
		expect(alertGlyph('spotted', 0)).toBe('!');
		expect(alertGlyph('spotted', SPOTTED_SHOW_MS + 1)).toBeNull();
	});
});

describe('the ? and ! over an Invid Scout (#2895)', () => {
	const { world } = townOf(5);
	const scout = scoutAt(world, { x: 0, z: 0 }, 0);
	const as = (state: Awareness, ms = 0): Scout => ({
		...scout,
		alert: { ...scout.alert, state, ms }
	});

	it('are the same marks: ! as it finds you, ? while it looks for you, none on its rounds or once down', () => {
		const glyphs = (...scouts: Scout[]) => scoutMarks(scouts).map((m) => m.glyph);
		expect(glyphs(as('spotted'), as('heard', 3000), as('unaware'))).toEqual(['!', '?']);
		expect(glyphs({ ...as('spotted'), health: { max: 6, left: 0 } })).toEqual([]);
		expect(scoutMarks(undefined)).toEqual([]);
	});
});

describe('how long the ? stays up (#3848)', () => {
	it('is timed from when it came up, so hearing you again does not keep it up', () => {
		const ages = createMarkAges();
		const at = (now: number, ms: number) => {
			ages.frame();
			return ages.glyph('s1', 'heard', ms, now);
		};
		expect(at(1000, 0)).toBe('?');
		// alert.ms restarts at 0 every tick a noise is heard; the mark still times out.
		expect(at(1000 + HEARD_SHOW_MS - 1, 0)).toBe('?');
		expect(at(1000 + HEARD_SHOW_MS, 0)).toBeNull();
		expect(at(1000 + HEARD_SHOW_MS + 500, 0)).toBeNull();
	});

	it('comes up afresh after it has been lost or spotted in between', () => {
		const ages = createMarkAges();
		const step = (now: number, state: 'heard' | 'unaware') => {
			ages.frame();
			return ages.glyph('s1', state, 0, now);
		};
		expect(step(0, 'heard')).toBe('?');
		expect(step(HEARD_SHOW_MS + 10, 'heard')).toBeNull();
		expect(step(HEARD_SHOW_MS + 20, 'unaware')).toBeNull();
		expect(step(HEARD_SHOW_MS + 30, 'heard')).toBe('?');
	});
});
