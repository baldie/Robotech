import { describe, expect, it } from 'vitest';
import {
	CAP,
	heldBack,
	issueOfBranch,
	liveClaim,
	plan,
	render,
	waitsOn,
	type AgentPr,
	type Issue,
	type IssueComment
} from './dispatch.ts';

const NOW = new Date('2026-12-13T04:00:00Z');
const LATER = '2026-12-13T07:00:00Z';
const EARLIER = '2026-12-13T03:00:00Z';
const APP = 'robotech-runner[bot]';

const claim = (until: string, who = 'tower-cloud', author = APP): IssueComment => ({
	author,
	body: `<!-- claim: ${who} run=ov-1 until=${until} -->`
});
const release = (author = APP): IssueComment => ({
	author,
	body: '<!-- release: tower-cloud run=ov-1 -->\nWaiting on nothing.'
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
const busy = (number: number): Issue =>
	issue(number, ['task', 'in-progress'], { comments: [claim(LATER)] });

const pr = (number: number, issueN: number, over: Partial<AgentPr> = {}): AgentPr => ({
	number,
	headRef: `issue-${issueN}`,
	labels: [],
	mergeableState: 'clean',
	runs: [
		{ id: 1, name: 'ci', status: 'completed', conclusion: 'success' },
		{ id: 2, name: 'visual', status: 'completed', conclusion: 'success' }
	],
	...over
});
const red = (number: number, issueN: number): AgentPr =>
	pr(number, issueN, {
		runs: [
			{ id: 1, name: 'ci', status: 'completed', conclusion: 'failure' },
			{ id: 2, name: 'visual', status: 'completed', conclusion: 'success' }
		]
	});

const run = (issues: Issue[], prs: AgentPr[] = [], open: number[] = []) =>
	plan({
		issues,
		prs,
		open: new Set([...issues.map((i) => i.number), ...prs.map((p) => p.number), ...open]),
		now: NOW
	});
const nums = (items: { number: number }[]) => items.map((i) => i.number);

describe('dispatch order', () => {
	it('is critical, high, bug, then task, each oldest first', () => {
		const p = run([
			issue(50, ['task']),
			issue(40, ['bug', 'medium']),
			issue(30, ['task', 'high']),
			issue(20, ['bug', 'critical']),
			issue(10, ['task']),
			issue(35, ['bug', 'high']),
			issue(45, ['bug'])
		]);
		expect(nums([...p.next, ...p.queue])).toEqual([20, 30, 35, 40, 45, 10, 50]);
	});

	it('starts follow-ups for stuck, red or conflicting PRs before any new work', () => {
		const p = run(
			[issue(1, ['bug', 'critical']), issue(70), issue(80), issue(90)],
			[red(101, 70), pr(102, 80, { mergeableState: 'dirty' }), pr(103, 90, { labels: ['stuck'] })]
		);
		expect(p.next.slice(0, 3).map((i) => [i.tier, i.number])).toEqual([
			['follow-up', 101],
			['follow-up', 102],
			['follow-up', 103]
		]);
		expect(p.next[0]!.detail).toBe('ci red');
		expect(p.next[2]!.detail).toBe('stuck');
		expect(nums(p.next.slice(3))).toEqual([1]);
	});

	it('leaves green, behind or still-running PRs alone, and does not restart their issues', () => {
		const p = run(
			[issue(70), issue(80), issue(90)],
			[
				pr(101, 70),
				pr(102, 80, { mergeableState: 'behind' }),
				pr(103, 90, { draft: true, mergeableState: 'draft', runs: [] })
			]
		);
		expect(p.inFlight).toEqual([]);
		expect(p.next).toEqual([]);
		expect(p.skipped.map((s) => s.reason)).toEqual([
			'has an open PR',
			'has an open PR',
			'has an open PR'
		]);
	});
});

describe('the cap', () => {
	it('is 6', () => expect(CAP).toBe(6));

	it('fills only the free slots and queues the rest with positions', () => {
		const p = run([busy(1), busy(2), ...[10, 11, 12, 13, 14, 15].map((n) => issue(n))]);
		expect(p.inFlight.length).toBe(2);
		expect(p.free).toBe(4);
		expect(nums(p.next)).toEqual([10, 11, 12, 13]);
		expect(p.queue.map((i) => [i.number, i.position])).toEqual([
			[14, 1],
			[15, 2]
		]);
	});

	it('counts a broken PR as in flight, so new work gets one slot fewer', () => {
		const p = run(
			[busy(1), issue(70), ...[10, 11, 12, 13, 14].map((n) => issue(n))],
			[red(101, 70)]
		);
		expect(p.inFlight.map((s) => s.kind)).toEqual(['claim', 'follow-up']);
		expect(p.free).toBe(4);
		expect(nums(p.next)).toEqual([101, 10, 11, 12, 13]);
	});

	it('starts nothing new when full, and queues follow-ups beyond the cap first', () => {
		const p = run([1, 2, 3, 4, 5].map(busy).concat([issue(70), issue(80), issue(10)]), [
			red(101, 70),
			red(102, 80)
		]);
		expect(p.inFlight.length).toBe(7);
		expect(p.free).toBe(0);
		expect(nums(p.next)).toEqual([101]);
		expect(p.queue.map((i) => [i.number, i.position])).toEqual([
			[102, 1],
			[10, 2]
		]);
	});

	it('does not count a broken PR whose issue is claimed: the claim holds its slot', () => {
		const p = run(
			[issue(70, ['task', 'in-progress'], { comments: [claim(LATER)] })],
			[red(101, 70)]
		);
		expect(p.inFlight.map((s) => [s.kind, s.number])).toEqual([['claim', 70]]);
		expect(p.next).toEqual([]);
	});
});

describe('claims and leases', () => {
	it('a lease is live until it runs out', () => {
		expect(liveClaim([claim(LATER)], NOW)?.until).toBe(LATER);
		expect(liveClaim([claim(EARLIER)], NOW)).toBeNull();
		expect(liveClaim([], NOW)).toBeNull();
	});

	it('the last marker wins: a release ends a claim, a renewal extends it', () => {
		expect(liveClaim([claim(LATER), release()], NOW)).toBeNull();
		expect(liveClaim([claim(EARLIER), claim(LATER)], NOW)?.until).toBe(LATER);
		expect(liveClaim([claim(LATER), release(), claim(LATER, 'tower-local')], NOW)?.who).toBe(
			'tower-local'
		);
	});

	it('ignores claims from untrusted authors', () => {
		expect(liveClaim([claim(LATER, 'x', 'stranger')], NOW)).toBeNull();
		expect(liveClaim([claim(LATER, 'x', 'baldie')], NOW)).not.toBeNull();
	});

	it('an expired lease is free: the issue is eligible again and not in flight', () => {
		const p = run([issue(5, ['task', 'in-progress'], { comments: [claim(EARLIER)] })]);
		expect(p.inFlight).toEqual([]);
		expect(nums(p.next)).toEqual([5]);
	});

	it('a live claim without the label is skipped but not counted', () => {
		const p = run([issue(5, ['task'], { comments: [claim(LATER)] })]);
		expect(p.inFlight).toEqual([]);
		expect(p.skipped).toEqual([{ number: 5, reason: 'claimed by tower-cloud' }]);
	});

	it('leaves in-progress with no claim comment alone (migrated cards)', () => {
		const p = run([issue(5, ['task', 'in-progress'])]);
		expect(p.skipped).toEqual([{ number: 5, reason: 'in-progress with no claim comment' }]);
	});
});

describe('skip rules', () => {
	it('skips decision cards, autonomy-control, non-work, and strangers', () => {
		const p = run([
			issue(1, ['task', 'decision']),
			issue(2, ['autonomy-control']),
			issue(3, ['playtest']),
			issue(4, ['task'], { author: 'stranger' }),
			issue(5, ['task'], { author: 'baldie' })
		]);
		expect(p.skipped).toEqual([
			{ number: 1, reason: 'decision card' },
			{ number: 2, reason: 'autonomy-control' },
			{ number: 3, reason: 'not a task or bug' },
			{ number: 4, reason: 'opened by stranger' }
		]);
		expect(nums(p.next)).toEqual([5]);
	});

	it("skips backlog and don't-start issues, from the title, body or a trusted comment", () => {
		const open = new Set<number>();
		const held = (over: Partial<Issue>) => heldBack(issue(9, ['task'], over), open);
		expect(held({ title: 'Backlog: the space biome' })).toBe('backlog');
		expect(held({ body: '**Backlog. Don’t start yet.** Later.' })).toBe('backlog');
		expect(held({ body: 'Keep that one in the backlog.' })).toBe('backlog');
		expect(held({ body: 'Not started until David starts it.' })).toBe("says don't start");
		expect(held({ comments: [{ author: 'baldie', body: "Don't start this yet." }] })).toBe(
			"says don't start"
		);
		expect(held({ comments: [{ author: 'stranger', body: "Don't start this." }] })).toBeNull();
		expect(held({ body: 'Fix the bug where the start screen flickers.' })).toBeNull();
	});

	it('skips an issue that says after #N only while #N is open', () => {
		const body = 'Depends on slice 0 (#1043) and on slice 2 (#1045). Ships as #2000.';
		expect(waitsOn(body)).toEqual([1043, 1045]);
		expect(waitsOn('Then it builds after city slice 2 (#1045).')).toEqual([1045]);
		const i = issue(9, ['task'], { body });
		expect(heldBack(i, new Set([1045, 2000]))).toBe('after #1045');
		expect(heldBack(i, new Set([2000]))).toBeNull();
		const p = run([issue(9, ['task'], { body })], [], [1043]);
		expect(p.skipped).toEqual([{ number: 9, reason: 'after #1043' }]);
	});

	it('reads the issue an agent branch builds', () => {
		expect(issueOfBranch('issue-1161')).toBe(1161);
		expect(issueOfBranch('issue-1150-footwork')).toBe(1150);
		expect(issueOfBranch('claude/x')).toBeNull();
	});
});

describe('render', () => {
	it('prints in flight, free slots, next and the queue', () => {
		const text = render(run([busy(1), issue(70), issue(10), issue(11)], [red(101, 70)]));
		expect(text).toContain('In flight: 2');
		expect(text).toContain('Free slots: 4');
		expect(text).toContain('1. PR #101 for #70: follow-up (ci red)');
		expect(text).toContain('2. #10 [task] issue 10');
		expect(text).toMatch(/Queue:\n {2}\(empty\)/);
	});
});
