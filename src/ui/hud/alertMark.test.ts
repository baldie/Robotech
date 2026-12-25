import { describe, expect, it } from 'vitest';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import type { Awareness } from '../../core/guide/alert';
import { alertGlyph, pickScoutMarks, scoutMarks, SPOTTED_SHOW_MS } from './alertMark';

describe('the ? and ! over a Zentraedi (#449)', () => {
	it('shows ? while it searches, ! for a while once it has you, nothing unaware', () => {
		expect(alertGlyph('unaware', 0)).toBeNull();
		expect(alertGlyph(null, 0)).toBeNull();
		expect(alertGlyph('heard', 50_000)).toBe('?');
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
		expect(glyphs(as('spotted'), as('heard', 5000), as('unaware'))).toEqual(['!', '?']);
		expect(glyphs({ ...as('spotted'), health: { max: 6, left: 0 } })).toEqual([]);
		expect(scoutMarks(undefined)).toEqual([]);
	});

	it('show unless turned off (#2909)', () => {
		expect(pickScoutMarks('')).toBe(true);
		expect(pickScoutMarks('?scoutmarks=off')).toBe(false);
	});
});
