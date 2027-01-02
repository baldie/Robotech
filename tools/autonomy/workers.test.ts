import { describe, expect, it } from 'vitest';
import {
	AGY_BUILDER,
	AGY_CAP,
	CAP,
	fitsAgy,
	LOCAL_CAP,
	plan,
	readGithub,
	render,
	REVIEW_CAP,
	type AgentPr,
	type Issue,
	type IssueComment
} from './dispatch.ts';
import {
	AGY_FLOOR_FIVE_HOUR,
	AGY_FLOOR_WEEK,
	agyLowReason,
	GEMINI_WEEK_FLOOR_RESET_SOON,
	readWorkers,
	withAgyUsage
} from './workers.ts';

const NOW = new Date('2026-12-28T12:00:00Z');
const FRESH = '2026-12-28T02:25:00Z';
const LATER = '2026-12-28T18:00:00Z';
const APP = 'robotech-runner[bot]';
/** Unlike any number in a test's file, so a fallback shows. */
const CODE = { claude: 6, agy: 0, review: 4 };

const pace = (workers: unknown, changed_at: unknown = FRESH) =>
	JSON.stringify({ changed_at, reason: 'x', agents: {}, workers });
const read = (text: string | null) => readWorkers(text, NOW, CODE);

describe('worker numbers from the pace file (#3487)', () => {
	it('reads the numbers and says where they came from', () => {
		expect(read(pace({ claude: 3, agy: 1, review: 2 }))).toEqual({
			claude: 3,
			agy: 1,
			review: 2,
			from: `pace.json on keel-data, changed ${FRESH}`
		});
	});

	it.each([
		['no file', null, 'is missing'],
		['not JSON', '{ "workers": ', 'is not valid JSON'],
		['not an object', '[]', 'is not a JSON object'],
		['no block', JSON.stringify({ changed_at: FRESH, agents: {} }), 'has no workers block'],
		['a block that is not an object', pace(4), 'is not an object'],
		['a missing number', pace({ claude: 3, agy: 1 }), 'needs whole numbers'],
		['a number in quotes', pace({ claude: '3', agy: 1, review: 2 }), 'needs whole numbers'],
		['a fraction', pace({ claude: 3.5, agy: 1, review: 2 }), 'needs whole numbers'],
		['no date', pace({ claude: 3, agy: 1, review: 2 }, null), 'no valid changed_at'],
		[
			'a file over 24 hours old',
			pace({ claude: 3, agy: 1, review: 2 }, '2026-12-27T11:59:00Z'),
			'over 24 h old'
		],
		[
			'a date far ahead',
			pace({ claude: 3, agy: 1, review: 2 }, '2027-12-28T00:00:00Z'),
			'in the future'
		]
	])('uses the numbers in the code and says why: %s', (_, text, why) => {
		const w = read(text);
		expect(w).toMatchObject(CODE);
		expect(w.from).toContain('the code, because');
		expect(w.from).toContain(why);
	});

	it('still counts at exactly 24 hours old', () => {
		expect(read(pace({ claude: 3, agy: 1, review: 2 }, '2026-12-27T12:00:00Z')).claude).toBe(3);
	});

	it.each([
		// asked: claude, agy, review -> used
		[[9, 0, 2], [8, 0, 2], 'claude 9 to 8'],
		[[8, 1, 2], [7, 1, 2], 'claude 8 to 7'],
		[[1, 0, 2], [3, 0, 2], 'claude 1 to 3'],
		[[1, 1, 2], [2, 1, 2], 'claude 1 to 2'],
		[[4, 3, 2], [4, 2, 2], 'agy 3 to 2'],
		[[4, -1, 2], [4, 0, 2], 'agy -1 to 0'],
		[[4, 0, 1], [4, 0, 2], 'review 1 to 2'],
		[[4, 0, 9], [4, 0, 5], 'review 9 to 5']
	])('pulls %j back to %j', ([claude, agy, review], [c, a, r], said) => {
		const w = read(pace({ claude, agy, review }));
		expect(w).toMatchObject({ claude: c, agy: a, review: r });
		expect(w.from).toContain(`pulled back inside the limits: ${said}`);
	});

	it('leaves the limits themselves alone: 3 and 8 builders, 2 and 5 reviews', () => {
		for (const [claude, agy, review] of [
			[2, 1, 2],
			[3, 0, 5],
			[7, 1, 5],
			[8, 0, 2]
		]) {
			const w = read(pace({ claude, agy, review }));
			expect(w).toMatchObject({ claude, agy, review });
			expect(w.from).not.toContain('pulled back');
		}
	});
});

const issue = (number: number, labels: string[] = ['task'], over: Partial<Issue> = {}): Issue => ({
	number,
	title: `issue ${number}`,
	author: APP,
	labels,
	body: '',
	comments: [],
	...over
});
const kept = (number: number, labels: string[] = ['task'], body = 'Do it.\n\nFits: Claude\n') =>
	issue(number, labels, { body });
const claimed = (number: number, who: string, body = ''): Issue =>
	issue(number, ['task', 'in-progress'], {
		body,
		comments: [{ author: APP, body: `<!-- claim: ${who} run=r${number} until=${LATER} -->` }]
	});
const nums = (items: { number: number }[]) => items.map((i) => i.number);
const agyOf = (items: { number: number; agy?: boolean }[]) => nums(items.filter((i) => i.agy));
const run = (
	issues: Issue[],
	workers = { claude: 3, agy: 1, review: 2 },
	prs: AgentPr[] = [],
	stop?: Parameters<typeof plan>[0]['stop']
) =>
	plan({
		issues,
		prs,
		open: new Set([...nums(issues), ...nums(prs)]),
		now: NOW,
		workers: { ...workers, from: 'a test' },
		...(stop ? { stop } : {})
	});

describe('what AGY may take (#3487)', () => {
	it('is any ticket, bugs included', () => {
		expect(fitsAgy(issue(1))).toBe(true);
		expect(fitsAgy(issue(1, ['bug', 'agent-proposed', 'low-priority']))).toBe(true);
		expect(fitsAgy(issue(1, ['task'], { body: 'Fits: AGY' }))).toBe(true);
	});

	it('is not one kept for Claude, by a line of its own from a trusted author', () => {
		expect(fitsAgy(kept(1))).toBe(false);
		expect(fitsAgy(kept(1, ['bug'], 'x\r\nFits: Claude\r\ny'))).toBe(false);
		expect(fitsAgy(kept(1, ['task'], '- **Fits: Claude.** It edits issues.'))).toBe(false);
		expect(fitsAgy(kept(1, ['task'], '**Fits:** Claude'))).toBe(false);
		expect(fitsAgy(issue(1, ['task'], { comments: [{ author: APP, body: 'Fits: Claude' }] }))).toBe(
			false
		);
		expect(fitsAgy(kept(1, ['task'], '`Fits: Claude`'))).toBe(true);
		expect(fitsAgy(kept(1, ['task'], 'A line that says Fits: Claude marks it.'))).toBe(true);
		expect(
			fitsAgy(issue(1, ['task'], { comments: [{ author: 'stranger', body: 'Fits: Claude' }] }))
		).toBe(true);
	});
});

describe('AGY slots (#3487)', () => {
	it('offers the first ready ticket past those kept for Claude, and fills the Claude slots beside it', () => {
		const p = run([kept(10), kept(11), kept(12), kept(13), issue(20), issue(21)]);
		expect(agyOf(p.next)).toEqual([20]);
		expect(nums(p.next.filter((i) => !i.agy))).toEqual([10, 11, 12]);
		expect(nums(p.queue)).toEqual([13, 21]);
		const text = render(p);
		expect(text).toContain('#20 [task] [agy] issue 20');
		expect(text).toContain('Workers: Claude 3, AGY 1, review 2, from a test');
		expect(text).toContain('Free slots: 3 Claude, 1 AGY, 2 review');
	});

	it('takes both PC slots with agy 2, leaving the rest to Claude', () => {
		const p = run([issue(10, ['bug']), issue(11), issue(12)], { claude: 3, agy: 2, review: 2 });
		expect(agyOf(p.next)).toEqual([10, 11]);
		expect(nums(p.next.filter((i) => !i.agy))).toEqual([12]);
	});

	it('takes queue order: a high one before an older task', () => {
		expect(agyOf(run([issue(20), issue(30, ['task', 'high'])]).next)).toEqual([30]);
	});

	it('is offered with every Claude slot full', () => {
		const p = run([...[1, 2, 3].map((n) => claimed(n, 'tower-cloud')), kept(10), issue(20)]);
		expect(p.free).toBe(0);
		expect(nums(p.next)).toEqual([20]);
		expect(nums(p.queue)).toEqual([10]);
	});

	it('leaves tickets kept for Claude to Claude', () => {
		const p = run([kept(5, ['bug']), kept(10)]);
		expect(nums(p.next)).toEqual([5, 10]);
		expect(agyOf(p.next)).toEqual([]);
		expect(p.agyFree).toBe(1);
	});

	it('skips a ticket that is held', () => {
		const held = issue(20, ['task', 'held']);
		expect(agyOf(run([held, issue(21)]).next)).toEqual([21]);
	});

	it('with agy 0, a ticket waits its turn for a Claude slot', () => {
		const p = run([issue(10), issue(20), issue(30), issue(40)], { claude: 3, agy: 0, review: 2 });
		expect(nums(p.next)).toEqual([10, 20, 30]);
		expect(agyOf(p.next)).toEqual([]);
		expect(render(p)).toContain('Free slots: 3 building, 2 review');
	});

	it('offers nothing to AGY while the PC is full; Claude may take the ticket', () => {
		const p = run([claimed(1, 'tower-local'), claimed(2, 'tower-local'), issue(20)]);
		expect(p.agyFree).toBe(1);
		expect(agyOf(p.next)).toEqual([]);
		expect(nums(p.next)).toEqual([20]);
	});

	it('takes one of the two PC slots, so only one machine-only ticket starts beside it', () => {
		const pc = (n: number) => issue(n, ['task'], { body: 'Machine-only.\n\nFits: Claude' });
		const p = run([pc(10), pc(11), issue(20)]);
		expect(nums(p.next).sort()).toEqual([10, 20]);
		expect(p.next.filter((i) => i.local)).toHaveLength(LOCAL_CAP);
		expect(nums(p.skipped)).toEqual([11]);
	});

	it('counts an AGY claim once: against agy and the PC, not against Claude', () => {
		const p = run([
			claimed(1, AGY_BUILDER, 'Machine-only.'),
			...[10, 11, 12].map((n) => issue(n)),
			issue(20)
		]);
		expect(p.inFlight).toHaveLength(1);
		expect(p.free).toBe(3);
		expect(p.agyFree).toBe(0);
		expect(nums(p.next)).toEqual([10, 11, 12]);
		expect(nums(p.queue)).toEqual([20]);
		expect(render(p)).toContain('In flight: 1 building, 0 reviewing (local 1 of 2, AGY 1 of 1)');
		expect(render(p)).toContain('#1 [agy] claimed: tower-agy');
	});

	it('keeps an AGY claim off the Claude slots after Keel sets agy to 0', () => {
		const p = run([claimed(1, AGY_BUILDER), issue(10)], { claude: 3, agy: 0, review: 2 });
		expect(p.free).toBe(3);
		expect(p.agyFree).toBe(0);
	});

	it('counts an AGY fixer against agy, and leaves room for a Claude follow-up', () => {
		const lease: IssueComment = {
			author: APP,
			body: `<!-- follow-up: tower-agy run=fu-1 until=${LATER} -->`
		};
		const broken = (number: number, n: number, comments: IssueComment[] = []): AgentPr => ({
			number,
			headRef: `issue-${n}`,
			labels: ['stuck'],
			mergeableState: 'clean',
			runs: [],
			comments
		});
		const p = run(
			[...[1, 2].map((n) => claimed(n, 'tower-cloud')), issue(70), issue(80)],
			undefined,
			[broken(101, 70, [lease]), broken(102, 80)]
		);
		expect(p.agyFree).toBe(0);
		expect(nums(p.next)).toEqual([102]);
		expect(agyOf(p.next)).toEqual([]);
	});

	it('offers AGY nothing while dispatch is stopped', () => {
		const p = run([issue(20)], undefined, [], { kind: 'pause' } as never);
		expect(p.next).toEqual([]);
		expect(p.agyFree).toBe(0);
	});
});

describe('dispatch reads the pace file (#3487)', () => {
	/** A repo with nothing open; `file` answers the pace file's read. */
	const dispatch = (file: () => Response) =>
		readGithub('o/r', 't', NOW, async (url) => {
			if (url.includes('/contents/usage.json')) return new Response('Not Found', { status: 404 });
			if (url.includes('/contents/')) {
				expect(url).toBe('https://api.github.com/repos/o/r/contents/pace.json?ref=keel-data');
				return file();
			}
			return /\/issues\/\d+$/.test(url)
				? new Response('{}', { status: 404 })
				: new Response('[]', { status: 200 });
		});
	const content = (text: string) =>
		new Response(JSON.stringify({ content: Buffer.from(text).toString('base64') }));

	it('and prints its numbers', async () => {
		const p = await dispatch(() => content(pace({ claude: 5, agy: 1, review: 3 })));
		expect([p.free, p.agyFree, p.reviewFree, p.localCap]).toEqual([5, 1, 3, LOCAL_CAP]);
		expect(render(p)).toContain('CAP 6, LOCAL_CAP 2, REVIEW_CAP 3');
		expect(render(p)).toContain(
			`Workers: Claude 5, AGY 1, review 3, from pace.json on keel-data, changed ${FRESH}`
		);
	});

	it.each([
		['missing', () => new Response('Not Found', { status: 404 }), 'is missing'],
		['unreadable', () => new Response('boom', { status: 500 }), 'could not be read'],
		['without the block', () => content('{}'), 'has no workers block']
	])('and keeps the slots in the code when it is %s', async (_, file, why) => {
		const p = await dispatch(file);
		expect([p.free, p.agyFree, p.reviewFree]).toEqual([CAP, AGY_CAP, REVIEW_CAP]);
		expect(render(p)).toContain('Workers: Claude 4, AGY 0, review 2, from the code, because');
		expect(render(p)).toContain(why);
	});
});

describe('AGY slots follow its allowances (#4512)', () => {
	const HOUR = 3_600_000;
	const ahead = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
	const win = (remaining: number, resetMs = 3 * 24 * HOUR) => ({
		remaining_percentage: remaining,
		resets_at: ahead(resetMs)
	});
	/** Every window healthy unless a test says otherwise. */
	const usage = (
		o: {
			gemini?: [unknown, unknown];
			claude?: [unknown, unknown];
			updated?: string;
			stale?: number;
		} = {}
	) =>
		JSON.stringify({
			updated_at: o.updated ?? NOW.toISOString(),
			stale_after_minutes: o.stale ?? 60,
			agy: {
				updated_at: o.updated ?? NOW.toISOString(),
				five_hour: (o.gemini ?? [win(90), win(90)])[0],
				seven_day: (o.gemini ?? [win(90), win(90)])[1],
				claude_models: {
					five_hour: (o.claude ?? [win(90), win(90)])[0],
					seven_day: (o.claude ?? [win(90), win(90)])[1]
				}
			}
		});
	const low = [win(3), win(3)];

	it('names the launcher floors', () => {
		expect([AGY_FLOOR_FIVE_HOUR, AGY_FLOOR_WEEK, GEMINI_WEEK_FLOOR_RESET_SOON]).toEqual([
			15, 15, 5
		]);
	});

	it('sets AGY to 0 when both allowances are low, and the held ticket takes the next Claude slot', () => {
		const text = usage({ gemini: [win(3), win(3)], claude: [win(100), win(3)] });
		const w = withAgyUsage({ claude: 3, agy: 1, review: 2, from: 'pace.json' }, text, NOW);
		expect(w.agy).toBe(0);
		expect(w.from).toContain(`AGY set to 0 at ${NOW.toISOString()}`);
		expect(w.from).toContain('Gemini 5 h 3% under 15%');
		expect(w.from).toContain('Claude models week 3% under 15%');
		const p = run([issue(10), issue(20), issue(30), issue(40)], w);
		expect(agyOf(p.next)).toEqual([]);
		expect(nums(p.next)).toEqual([10, 20, 30]);
	});

	it('leaves AGY alone when one allowance can start a job', () => {
		const pace1 = { claude: 3, agy: 1, review: 2, from: 'p' };
		expect(withAgyUsage(pace1, usage({ gemini: [win(3), win(3)] }), NOW)).toBe(pace1);
		expect(withAgyUsage(pace1, usage({ claude: [win(3), win(3)] }), NOW)).toBe(pace1);
		expect(agyLowReason(usage({ gemini: [win(90), win(14)], claude: low }), NOW)).toContain(
			'week 14%'
		);
	});

	it('does not count a window past its reset as low', () => {
		const text = usage({ gemini: [win(3, -HOUR), win(90)], claude: low });
		expect(agyLowReason(text, NOW)).toBeNull();
		const both = usage({ gemini: [win(3, -HOUR), win(3, -HOUR)], claude: [win(3, -1), win(3)] });
		expect(agyLowReason(both, NOW)).toBeNull();
	});

	it("lowers Gemini's weekly floor to 5% when its week resets within 48 h", () => {
		const soon = usage({ gemini: [win(90), win(8, 47 * HOUR)], claude: low });
		expect(agyLowReason(soon, NOW)).toBeNull();
		const veryLow = usage({ gemini: [win(90), win(4, 47 * HOUR)], claude: low });
		expect(agyLowReason(veryLow, NOW)).toContain('week 4% under 5%');
		// Not inside 48 h: the usual 15%.
		const later = usage({ gemini: [win(90), win(8, 49 * HOUR)], claude: low });
		expect(agyLowReason(later, NOW)).toContain('week 8% under 15%');
		// The five-hour floor stays 15%, and Claude models keep 15% on the week.
		const five = usage({ gemini: [win(10), win(90, 47 * HOUR)], claude: low });
		expect(agyLowReason(five, NOW)).toContain('5 h 10% under 15%');
		const claudeWeek = usage({
			gemini: [win(90), win(3, 47 * HOUR)],
			claude: [win(90), win(8, 47 * HOUR)]
		});
		expect(agyLowReason(claudeWeek, NOW)).toContain('Claude models week 8% under 15%');
	});

	it('keeps the pace number when the file is missing, broken or stale', () => {
		const base = { claude: 3, agy: 1, review: 2, from: 'p' };
		const stale = usage({ gemini: low, claude: low, updated: ahead(-61 * 60_000) });
		for (const text of [null, 'not json', '[]', '{}', JSON.stringify({ agy: 5 }), stale]) {
			expect(withAgyUsage(base, text, NOW)).toBe(base);
		}
		// Just inside its window it counts.
		const fresh = usage({ gemini: low, claude: low, updated: ahead(-59 * 60_000) });
		expect(withAgyUsage(base, fresh, NOW).agy).toBe(0);
	});

	it('leaves a pace file that already gives AGY 0 as it is', () => {
		const base = { claude: 4, agy: 0, review: 2, from: 'p' };
		expect(withAgyUsage(base, usage({ gemini: low, claude: low }), NOW)).toBe(base);
	});

	it('dispatch reads usage.json from keel-data and applies it', async () => {
		const text = usage({ gemini: low, claude: low });
		const enc = (t: string) =>
			new Response(JSON.stringify({ content: Buffer.from(t).toString('base64') }));
		const p = await readGithub('o/r', 't', NOW, async (url) => {
			if (url.includes('/contents/usage.json')) {
				expect(url).toContain('?ref=keel-data');
				return enc(text);
			}
			if (url.includes('/contents/pace.json')) return enc(pace({ claude: 3, agy: 2, review: 2 }));
			return /\/issues\/\d+$/.test(url) ? new Response('{}', { status: 404 }) : new Response('[]');
		});
		expect(p.agyCap).toBe(0);
		expect(p.cap).toBe(3);
		expect(render(p)).toContain('AGY set to 0');
	});
});
