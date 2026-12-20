import { describe, expect, it } from 'vitest';
import { decideNudge, lastNudgeAt, nudgeTarget } from './nudge.ts';

const NOW = '2026-12-10T15:00:00Z';
const d = (number: number, daysOld: number, blocking = false) => ({
	number,
	createdAt: new Date(Date.parse(NOW) - daysOld * 86_400_000).toISOString(),
	blocking
});

describe('decideNudge', () => {
	it('stays quiet for four fresh cards', () => {
		const r = decideNudge({
			decisions: [1, 2, 3, 4].map((n) => d(n, 1)),
			now: NOW,
			lastNudgeAt: null
		});
		expect(r.send).toBe(false);
	});

	it('nudges at five cards', () => {
		const r = decideNudge({
			decisions: [1, 2, 3, 4, 5].map((n) => d(n, 1)),
			now: NOW,
			lastNudgeAt: null
		});
		expect(r.send).toBe(true);
	});

	it('nudges when one card is seven days old', () => {
		expect(decideNudge({ decisions: [d(9, 7)], now: NOW, lastNudgeAt: null }).send).toBe(true);
		expect(decideNudge({ decisions: [d(9, 6.9)], now: NOW, lastNudgeAt: null }).send).toBe(false);
	});

	it('nudges for any blocking card', () => {
		expect(decideNudge({ decisions: [d(3, 0, true)], now: NOW, lastNudgeAt: null }).send).toBe(
			true
		);
	});

	it('nudges at most once per 24 hours', () => {
		const lastNudgeAt = new Date(Date.parse(NOW) - 3 * 3_600_000).toISOString();
		expect(decideNudge({ decisions: [d(9, 10)], now: NOW, lastNudgeAt }).send).toBe(false);
	});

	it('mentions David and lists cards oldest first, blocking ones flagged', () => {
		const r = decideNudge({
			decisions: [d(5, 1), d(2, 9), d(7, 0, true)],
			now: NOW,
			lastNudgeAt: null
		});
		expect(r.message).toContain('@baldie');
		expect(r.message.indexOf('#2')).toBeLessThan(r.message.indexOf('#5'));
		expect(r.message).toMatch(/#7.*blocking/);
	});

	it('stays quiet with nothing open', () => {
		expect(decideNudge({ decisions: [], now: NOW, lastNudgeAt: null }).send).toBe(false);
	});

	it('still nudges the next day when yesterday ran late (cron jitter)', () => {
		const lastNudgeAt = new Date(Date.parse(NOW) - 23 * 3_600_000).toISOString();
		expect(decideNudge({ decisions: [d(9, 10)], now: NOW, lastNudgeAt }).send).toBe(true);
	});
});

describe('lastNudgeAt', () => {
	const MARK = 'x <!-- autonomy-nudge -->';
	it('counts only the workflow bot’s own nudges, not a stranger’s marker', () => {
		expect(
			lastNudgeAt([
				{ author: 'github-actions', body: MARK, createdAt: '2026-12-08T16:00:00Z' },
				{ author: 'some-stranger', body: MARK, createdAt: '2026-12-10T14:00:00Z' },
				{ author: 'github-actions', body: 'unrelated', createdAt: '2026-12-10T14:30:00Z' }
			])
		).toBe('2026-12-08T16:00:00Z');
	});
	it('is null when the bot never nudged', () => {
		expect(lastNudgeAt([{ author: 'baldie', body: MARK, createdAt: NOW }])).toBeNull();
	});
});

it('sends the digest to one open decision, prioritizing old blockers', () => {
	expect(nudgeTarget([])).toBeUndefined();
	expect(nudgeTarget([d(1, 10), d(2, 2, true), d(3, 4, true)])).toBe(3);
	expect(nudgeTarget([d(1, 1), d(2, 2)])).toBe(2);
});

it('keeps the latest REST bot marker even when the previous target closed', () => {
	const body = '<!-- autonomy-nudge -->';
	const last = lastNudgeAt([
		{ author: 'github-actions[bot]', body, createdAt: NOW },
		{ author: 'github-actions[bot]', body, createdAt: d(1, 3).createdAt }
	]);
	expect(last).toBe(NOW);
	expect(decideNudge({ decisions: [d(5, 3, true)], now: NOW, lastNudgeAt: last }).send).toBe(false);
});
