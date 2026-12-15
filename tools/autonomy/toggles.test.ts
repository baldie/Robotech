import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../src/core/experiments';
import { togglesToSettle, verdicts, type ToggleIssue } from './toggles';

const now = new Date('2026-12-14T20:00:00Z');
const entry = (param: string, issue: number) => ({ param, label: param.toUpperCase(), issue });
const issues = (...rows: ToggleIssue[]) => new Map(rows.map((r) => [r.number, r]));

describe('toggles to settle (#1433)', () => {
	it('reads only decided:<letter> labels as verdicts', () => {
		expect(verdicts(['task', 'decided:a', 'decision', 'decided:'])).toEqual(['decided:a']);
	});

	it('lists an entry whose issue is closed or decided, and leaves a young open one', () => {
		const list = togglesToSettle(
			[entry('open', 1), entry('closed', 2), entry('decided', 3)],
			issues(
				{ number: 1, state: 'open', labels: ['task'], createdAt: '2026-12-10T00:00:00Z' },
				{ number: 2, state: 'closed', labels: ['task'], createdAt: '2026-12-10T00:00:00Z' },
				{ number: 3, state: 'open', labels: ['decided:b'], createdAt: '2026-12-10T00:00:00Z' }
			),
			now
		);
		expect(list).toEqual([
			{ param: 'closed', label: 'CLOSED', issue: 2, why: ['issue closed, no verdict'] },
			{ param: 'decided', label: 'DECIDED', issue: 3, why: ['decided:b'] }
		]);
	});

	it('lists an open entry older than 14 days, and says how old', () => {
		const list = togglesToSettle(
			[entry('old', 1), entry('edge', 2)],
			issues(
				{ number: 1, state: 'open', labels: [], createdAt: '2026-11-20T00:00:00Z' },
				{ number: 2, state: 'open', labels: [], createdAt: '2026-11-30T20:00:00Z' }
			),
			now
		);
		expect(list).toEqual([{ param: 'old', label: 'OLD', issue: 1, why: ['24 days old'] }]);
	});

	it('lists an entry whose issue could not be read, so a wrong number never hides it', () => {
		expect(togglesToSettle([entry('typo', 9)], issues(), now)[0]!.why).toEqual([
			'issue #9 not found'
		]);
	});

	it('says "issue closed" beside a verdict, without "no verdict"', () => {
		const list = togglesToSettle(
			[entry('done', 4)],
			issues({
				number: 4,
				state: 'closed',
				labels: ['decided:a'],
				createdAt: '2026-12-10T00:00:00Z'
			}),
			now
		);
		expect(list[0]!.why).toEqual(['decided:a', 'issue closed']);
	});

	it('lists a failed read with its error, not as not found', () => {
		const list = togglesToSettle(
			[entry('outage', 5)],
			issues(),
			now,
			14,
			new Map([[5, 'GET /issues/5: 503']])
		);
		expect(list[0]!.why).toEqual(['issue #5 unread: GET /issues/5: 503']);
	});

	it('Landmark towers, decided (A on #1310), is gone; the open choices stay', () => {
		// Its URL word `?landmarks=off` stays as a debug alias. Homes (#1290) and
		// pre-built buildings (#1295) ship as standard but David has not judged
		// them against the old look yet, so their choices stay (#1452 review).
		expect(EXPERIMENTS.some((e) => e.param === 'landmarks')).toBe(false);
		for (const param of ['rooms', 'prefabs', 'foeshade']) {
			expect(EXPERIMENTS.some((e) => e.param === param)).toBe(true);
		}
	});

	it('every registry entry names an issue to read', () => {
		for (const e of EXPERIMENTS) expect(e.issue).toBeGreaterThan(0);
	});
});
