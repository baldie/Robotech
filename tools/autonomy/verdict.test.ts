import { describe, expect, it } from 'vitest';
import { bodyHash, DAVID_ID, isDavid, parseOptions, parseVerdict } from './verdict.ts';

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
		['A\r\n\r\nfirst note line\nsecond', 'A', 'first note line\nsecond'],
		['\n\nA\nafter blank lines', 'A', 'after blank lines']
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

describe('isDavid', () => {
	it('accepts only David’s numeric id, as the workflow passes it', () => {
		expect(isDavid('3288637')).toBe(true);
		expect(isDavid('41898282')).toBe(false);
		expect(isDavid('')).toBe(false);
	});
});

describe('parseOptions limits', () => {
	it('keeps only letters A to E, which have decided: labels', () => {
		expect(parseOptions('<!-- options: A=one | F=six -->')).toEqual([
			{ letter: 'A', title: 'one' }
		]);
	});
	it('uses the last marker, so a quoted example earlier does not win', () => {
		const card =
			'`<!-- options: A=example -->`' +
			String.fromCharCode(10) +
			'<!-- options: A=real | B=other -->';
		expect(parseOptions(card)).toEqual([
			{ letter: 'A', title: 'real' },
			{ letter: 'B', title: 'other' }
		]);
	});
});
