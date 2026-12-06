import { describe, expect, it } from 'vitest';
import { bodyHash, DAVID_ID, parseOptions, parseVerdict } from './verdict.ts';

const CARD = `Some card text.\n<!-- options: A=Keep today's level | B=No simplification -->\nMore.`;
const OPTIONS = [
	{ letter: 'A', title: "Keep today's level" },
	{ letter: 'B', title: 'No simplification' }
];

describe('parseOptions', () => {
	it('reads the options marker', () => {
		expect(parseOptions(CARD)).toEqual(OPTIONS);
	});
	it('returns null for a card without the marker', () => {
		expect(parseOptions('A legacy card. Reply A or B.')).toBeNull();
	});
});

describe('parseVerdict', () => {
	it.each([
		['A', 'A', ''],
		['a.', 'A', ''],
		['  B —  ', 'B', ''],
		['b)', 'B', ''],
		['A\nlooks the same to me', 'A', 'looks the same to me'],
		['A\r\n\r\nfirst note line\nsecond', 'A', 'first note line\nsecond']
	])('locks %j as %s', (comment, letter, note) => {
		const v = parseVerdict(comment, OPTIONS);
		expect(v).toEqual({
			ok: true,
			letter,
			title: OPTIONS.find((o) => o.letter === letter)!.title,
			note
		});
	});

	it.each([
		'Actually neither',
		'Both look off',
		'b?',
		'A or B',
		'AB',
		'',
		'Can I see it in daylight?'
	])('does not lock %j', (comment) => {
		const v = parseVerdict(comment, OPTIONS);
		expect(v.ok).toBe(false);
		if (!v.ok) expect(v.reason).toContain('A, B');
	});

	it('rejects a letter the card does not offer', () => {
		const v = parseVerdict('C', OPTIONS);
		expect(v).toEqual({ ok: false, reason: expect.stringContaining('not an option') as string });
	});
});

describe('bodyHash', () => {
	it('is 12 hex chars and changes with the body', () => {
		expect(bodyHash(CARD)).toMatch(/^[0-9a-f]{12}$/);
		expect(bodyHash(CARD)).not.toBe(bodyHash(`${CARD}!`));
	});
});

describe('DAVID_ID', () => {
	it('is David’s numeric GitHub id', () => {
		expect(DAVID_ID).toBe(3288637);
	});
});
