import { describe, expect, it } from 'vitest';
import { alertGlyph, pickAlertLook, SPOTTED_SHOW_MS } from './alertMark';

describe('the ? and ! over a Zentraedi (#449)', () => {
	it('shows ? while it searches, ! for a while once it has you, nothing unaware', () => {
		expect(alertGlyph('unaware', 0)).toBeNull();
		expect(alertGlyph(null, 0)).toBeNull();
		expect(alertGlyph('heard', 50_000)).toBe('?');
		expect(alertGlyph('spotted', 0)).toBe('!');
		expect(alertGlyph('spotted', SPOTTED_SHOW_MS + 1)).toBeNull();
	});

	it('is the tag unless the Options choice says plain', () => {
		expect(pickAlertLook('')).toBe('badge');
		expect(pickAlertLook('?alertmark=plain')).toBe('plain');
	});
});
