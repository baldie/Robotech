import { describe, expect, it } from 'vitest';
import { AGENT_MARKERS, CLOUD_FOOTER } from './agent-comment.ts';
import {
	bodyHash,
	DAVID_ID,
	isDavid,
	MAX_VERDICT_CHARS,
	MAX_VERDICT_LINES,
	parseOptions,
	parseVerdict,
	optionsMarker,
	screenComment,
	talkLetter,
	TALK_TO_TOWER
} from './verdict.ts';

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

describe('screenComment (#1064)', () => {
	const david = String(DAVID_ID);

	it.each(['A', 'b.', 'A\nlooks the same to me', 'C\nwarmer\nand less at night'])(
		'lets David’s hand-written verdict %j through',
		(body) => {
			expect(screenComment({ userId: david, body, viaApp: '' })).toEqual({ kind: 'verdict' });
		}
	);

	it('ignores a comment the claude app posted under David’s name', () => {
		expect(screenComment({ userId: david, body: 'A', viaApp: 'claude' })).toMatchObject({
			kind: 'ignored'
		});
	});

	it.each(AGENT_MARKERS.map((m) => [m] as const))(
		'ignores a lone-letter comment that carries %j',
		(marker) => {
			const s = screenComment({ userId: david, body: `A\nnote ${marker} 12`, viaApp: '' });
			expect(s).toMatchObject({ kind: 'ignored' });
			if (s.kind === 'ignored') expect(s.reason).toContain(marker);
		}
	);

	it('ignores a signed cloud builder comment that starts with a letter', () => {
		const body = `A\nRefreshed, visual accepted.\n\n${CLOUD_FOOTER}`;
		expect(screenComment({ userId: david, body })).toMatchObject({ kind: 'ignored' });
	});

	it('ignores a nightly review comment that starts with a letter (#1223)', () => {
		const body =
			'B\nReport.\n\n— posted by Tower’s nightly pipeline review (shows as baldie: #1064)';
		expect(screenComment({ userId: david, body })).toMatchObject({ kind: 'ignored' });
	});

	it('takes a verdict at the line limit and turns one past it down', () => {
		const at = ['A', ...Array.from({ length: MAX_VERDICT_LINES - 1 }, (_, i) => `n${i}`)];
		expect(screenComment({ userId: david, body: at.join('\n') })).toEqual({ kind: 'verdict' });
		const past = screenComment({ userId: david, body: [...at, 'one more'].join('\n') });
		expect(past).toMatchObject({ kind: 'rejected' });
	});

	it('does not count blank lines against the limit', () => {
		const body = ['A', ...Array.from({ length: 20 }, () => '')].join('\n') + 'x';
		expect(screenComment({ userId: david, body })).toEqual({ kind: 'verdict' });
	});

	it('turns down a verdict longer than the character limit', () => {
		const body = `A\n${'x'.repeat(MAX_VERDICT_CHARS)}`;
		expect(screenComment({ userId: david, body })).toMatchObject({ kind: 'rejected' });
	});

	it('ignores anyone but David', () => {
		expect(screenComment({ userId: '41898282', body: 'A' })).toMatchObject({ kind: 'ignored' });
	});
});

describe('the talk-to-Tower option (#1447)', () => {
	it('adds it last, with the next free letter', () => {
		expect(optionsMarker(['Keep today', 'No simplification'])).toBe(
			'<!-- options: A=Keep today | B=No simplification | C=Something else: talk to Tower -->'
		);
		expect(optionsMarker(['Only one'])).toBe(
			'<!-- options: A=Only one | B=Something else: talk to Tower -->'
		);
	});
	it('refuses more real options than leave a lockable letter for it', () => {
		expect(() => optionsMarker(['1', '2', '3', '4', '5'])).toThrow(/at most 4/);
		expect(() => optionsMarker([])).toThrow(/at least one/);
	});
	it('locks the talk-to-Tower letter like any other, whichever letter it is', () => {
		for (const real of [['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'c', 'd']]) {
			const options = parseOptions(optionsMarker(real))!;
			const letter = talkLetter(options)!;
			expect(letter).toBe('ABCDE'[real.length]);
			expect(parseVerdict(letter, options)).toMatchObject({
				ok: true,
				letter,
				title: TALK_TO_TOWER
			});
		}
	});
	it('finds no talk letter on a card without the option', () => {
		expect(
			talkLetter(parseOptions('<!-- options: A=one | B=Something else: talk to Tower -->')!)
		).toBe('B');
		expect(talkLetter(parseOptions('<!-- options: A=one | B=two -->')!)).toBeNull();
	});
});

describe('Lark screenshot request marker (#3871)', () => {
	const MARKER =
		'<!-- options: A=Picture is below (no follow-up) | B=Skip it (no follow-up) | C=Something else: talk to Tower -->';
	const PIC =
		'![image](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)';
	const david = String(DAVID_ID);

	it('matches optionsMarker and parses all three options', () => {
		expect(optionsMarker(['Picture is below (no follow-up)', 'Skip it (no follow-up)'])).toBe(
			MARKER
		);
		expect(parseOptions(`Screenshot request.\n${MARKER}`)).toEqual([
			{ letter: 'A', title: 'Picture is below (no follow-up)' },
			{ letter: 'B', title: 'Skip it (no follow-up)' },
			{ letter: 'C', title: TALK_TO_TOWER }
		]);
	});

	it.each([
		['one markdown image', `A\n\n${PIC}`, PIC],
		['two markdown images', `A\n${PIC}\n${PIC}`, `${PIC}\n${PIC}`],
		[
			'a GitHub HTML img tag',
			'A\n<img width="1280" height="720" alt="image" src="https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc" />',
			'<img width="1280" height="720" alt="image" src="https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc" />'
		]
	])('locks A with %s under it', (_label, body, note) => {
		const options = parseOptions(MARKER)!;
		expect(screenComment({ userId: david, body, viaApp: '' })).toEqual({ kind: 'verdict' });
		expect(parseVerdict(body, options)).toEqual({
			ok: true,
			letter: 'A',
			title: 'Picture is below (no follow-up)',
			note
		});
	});

	it('locks B to skip and does not lock a picture with no letter', () => {
		const options = parseOptions(MARKER)!;
		expect(parseVerdict('B', options)).toEqual({
			ok: true,
			letter: 'B',
			title: 'Skip it (no follow-up)',
			note: ''
		});
		expect(parseVerdict(PIC, options)).toMatchObject({ ok: false });
	});
});
