import { describe, expect, it } from 'vitest';
import {
	CAP,
	codeSpans,
	heldBack,
	hold,
	isAgentBranch,
	issueOfBranch,
	liveClaim,
	liveFollowUp,
	LOCAL_CAP,
	REVIEW_CAP,
	LOCAL_FULL,
	machineOnly,
	plan,
	releasedWaitingOn,
	render,
	towerOwes,
	type Mention,
	FOLLOW_UP_GRACE_MS,
	waited,
	waitingOnDavid,
	waitsOn,
	type AgentPr,
	type Issue,
	type IssueComment
} from './dispatch.ts';
import { factoryStop } from './shutdown.ts';
import { renderStatus, type StatusRecord } from './status.ts';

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

/**
 * The fixtures below are sized for 6 builder and 3 review slots, so the
 * helper pins those; the shipped defaults are asserted on their own.
 */
const FIXTURE_CAP = 6;
const FIXTURE_REVIEW_CAP = 3;
const run = (issues: Issue[], prs: AgentPr[] = [], open: number[] = []) =>
	plan({
		issues,
		prs,
		open: new Set([...issues.map((i) => i.number), ...prs.map((p) => p.number), ...open]),
		now: NOW,
		cap: FIXTURE_CAP,
		reviewCap: FIXTURE_REVIEW_CAP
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

	it('ranks a low-priority bug as a task: behind an older task, ahead of a newer one (#1809)', () => {
		const p = run([
			issue(60, ['task']),
			issue(50, ['bug', 'low-priority']),
			issue(40, ['bug', 'medium']),
			issue(30, ['task'])
		]);
		expect(nums([...p.next, ...p.queue])).toEqual([40, 30, 50, 60]);
		expect(render(p)).toContain('#50 [bug, low-priority]');
		expect(render(p)).toContain('#40 [bug]');
	});

	it('still puts a medium bug ahead of every task (#1809)', () => {
		const p = run([issue(1, ['task']), issue(90, ['bug', 'medium'])]);
		expect(nums([...p.next, ...p.queue])).toEqual([90, 1]);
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
	it('is 4 (Keel H13-cap-4, 2026-12-27), review 2 (H6-pool-pacing)', () => {
		expect(CAP).toBe(4);
		expect(REVIEW_CAP).toBe(2);
	});

	it('uses CAP and REVIEW_CAP when no cap is passed', () => {
		const p = plan({ issues: [], prs: [], open: new Set(), now: NOW });
		expect(p.free).toBe(CAP);
		expect(p.reviewFree).toBe(REVIEW_CAP);
	});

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

	it('skips a bug labelled repro-failed (#1437), and takes it again once the label is off', () => {
		const p = run([issue(7, ['bug', 'medium', 'agent-proposed', 'repro-failed'])]);
		expect(p.skipped).toEqual([
			{ number: 7, reason: 'repro-failed: its builder could not reproduce it' }
		]);
		expect(p.next).toEqual([]);
		expect(nums(run([issue(7, ['bug', 'medium', 'agent-proposed'])]).next)).toEqual([7]);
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
		const body = 'Depends on #1043 (slice 0) and #1045 (slice 2). Ships as #2000.';
		expect(waitsOn(body)).toEqual([1043, 1045]);
		const i = issue(9, ['task'], { body });
		expect(heldBack(i, new Set([1045, 2000]))).toBe('after #1045');
		expect(heldBack(i, new Set([2000]))).toBeNull();
		const p = run([issue(9, ['task'], { body })], [], [1043]);
		expect(p.skipped).toEqual([{ number: 9, reason: 'after #1043' }]);
	});

	it('waits only on the issues a dependency word governs directly (#1825)', () => {
		expect(waitsOn('after #1586')).toEqual([1586]);
		expect(waitsOn('Depends on #12 and #13.')).toEqual([12, 13]);
		expect(waitsOn('It is blocked by #9 and #10 for now.')).toEqual([9, 10]);
		expect(waitsOn('This waits on #1799 (phase 1b), then ships.')).toEqual([1799]);
		expect(waitsOn('Tower sequences this after #1771, #1773 or #1774.')).toEqual([
			1771, 1773, 1774
		]);
		expect(waitsOn('Lands after PRs #1750 and #1753.')).toEqual([1750, 1753]);
		expect(waitsOn('Depends on: issue #5, and #6.')).toEqual([5, 6]);
		expect(waitsOn('after #20 (not #21)')).toEqual([20]);
		// Anything between the word and the reference breaks the link.
		expect(waitsOn('Before/after shots on card #1779')).toEqual([]);
		expect(
			waitsOn(
				'If it goes home after 90 s, whether dropped (#924) or carried below (#1771), it waits for its buyer at any depot'
			)
		).toEqual([]);
		expect(waitsOn('Then it builds after city slice 2 (#1045).')).toEqual([]);
		expect(waitsOn('The spare waits on the deck (#1771).')).toEqual([]);
		// A quoted or code word is mentioned, not meant.
		expect(
			waitsOn(
				'Dispatch: "after" counts only an issue it governs, not any #N later in the sentence (false waits on #1797, #1822)'
			)
		).toEqual([]);
		expect(
			waitsOn('The rule reads `after #3` literally, and \u201cblocked by #4\u201d too.')
		).toEqual([]);
	});

	it('reads the issue an agent branch builds', () => {
		expect(issueOfBranch('issue-1161')).toBe(1161);
		expect(issueOfBranch('issue-1150-footwork')).toBe(1150);
		expect(issueOfBranch('claude/x')).toBeNull();
	});
});

describe('hold markers (#1178)', () => {
	const held = (reason: string, author = APP): IssueComment => ({
		author,
		body: `Waiting on David.\n<!-- hold: ${reason} -->`
	});
	const unhold = (author = APP): IssueComment => ({ author, body: '<!-- unhold -->\nGo.' });

	it('skips a held issue with its reason, from the body or a trusted comment', () => {
		const p = run([
			issue(800, ['task'], { body: "Clean Downloads.\n<!-- hold: waiting on David's OK -->" }),
			issue(1061, ['bug'], { comments: [held('needs the Supermarket pack downloaded')] }),
			issue(1070)
		]);
		expect(p.skipped).toEqual([
			{ number: 800, reason: "held: waiting on David's OK" },
			{ number: 1061, reason: 'held: needs the Supermarket pack downloaded' }
		]);
		expect(nums(p.next)).toEqual([1070]);
	});

	it('unhold restores it, and the latest marker wins', () => {
		expect(hold(issue(1, ['task'], { comments: [held('a'), unhold()] }))).toBeNull();
		expect(hold(issue(1, ['task'], { comments: [held('a'), unhold(), held('b')] }))).toBe('b');
		expect(hold(issue(1, ['task'], { body: '<!-- hold: a -->', comments: [unhold()] }))).toBeNull();
		expect(
			hold(
				issue(1, ['task'], {
					comments: [{ author: APP, body: '<!-- hold: a --> <!-- unhold -->' }]
				})
			)
		).toBeNull();
		const p = run([issue(9, ['task'], { comments: [held('wait'), unhold()] })]);
		expect(nums(p.next)).toEqual([9]);
	});

	it('ignores holds and unholds from untrusted authors', () => {
		expect(hold(issue(1, ['task'], { comments: [held('x', 'stranger')] }))).toBeNull();
		expect(hold(issue(1, ['task'], { comments: [held('x'), unhold('stranger')] }))).toBe('x');
		expect(hold(issue(1, ['task'], { comments: [held('x', 'baldie')] }))).toBe('x');
	});

	it('render lists a held issue under Skipped', () => {
		const text = render(run([issue(800, ['task'], { body: '<!-- hold: waiting on David -->' })]));
		expect(text).toContain('Skipped:\n  #800: held: waiting on David');
	});
});

describe('follow-up markers (#1182)', () => {
	const follow = (until: string, author = APP): IssueComment => ({
		author,
		body: `<!-- follow-up: tower-cloud run=fu-1 until=${until} -->`
	});
	const done: IssueComment = {
		author: APP,
		body: 'Fixed it.\n<!-- follow-up-done: tower-cloud run=fu-1 -->'
	};

	it('a follow-up lease is live until it runs out or the builder is done', () => {
		expect(liveFollowUp([follow(LATER)], NOW)?.run).toBe('fu-1');
		expect(liveFollowUp([follow(EARLIER)], NOW)).toBeNull();
		expect(liveFollowUp([follow(LATER), done], NOW)).toBeNull();
		expect(liveFollowUp([follow(EARLIER), follow(LATER)], NOW)?.until).toBe(LATER);
		expect(liveFollowUp([follow(LATER, 'stranger')], NOW)).toBeNull();
		expect(liveFollowUp([claim(LATER)], NOW)).toBeNull();
	});

	it('counts a PR with a live marker as in flight and never lists it under Next', () => {
		const p = run(
			[issue(70), issue(80), ...[10, 11, 12, 13, 14, 15].map((n) => issue(n))],
			[
				pr(101, 70, { labels: ['stuck'], comments: [follow(LATER)] }),
				pr(102, 80, { comments: [follow(LATER)] })
			]
		);
		expect(p.inFlight.map((s) => [s.kind, s.number])).toEqual([
			['running', 101],
			['running', 102]
		]);
		expect(p.free).toBe(4);
		expect(nums(p.next)).toEqual([10, 11, 12, 13]);
		expect(nums(p.queue)).toEqual([14, 15]);
		expect(render(p)).toContain('PR #101 (#70) follow-up running: tower-cloud run=fu-1');
	});

	it('an expired or finished marker frees the PR for a new follow-up if it is still broken', () => {
		const p = run(
			[issue(70), issue(80), issue(90)],
			[
				red(101, 70),
				pr(102, 80, { labels: ['stuck'], comments: [follow(EARLIER)] }),
				pr(103, 90, { comments: [follow(LATER), done] })
			]
		);
		p.inFlight.forEach((s) => expect(s.kind).toBe('follow-up'));
		expect(nums(p.next)).toEqual([101, 102]);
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

describe('the local cap (#1316)', () => {
	const local = (number: number): Issue =>
		issue(number, ['task', 'in-progress'], { comments: [claim(LATER, 'tower-local')] });
	const machine = (
		number: number,
		labels: string[] = ['task'],
		body = 'Local builder: reads assets/private.'
	) => issue(number, labels, { body });

	it('is 2', () => expect(LOCAL_CAP).toBe(2));

	it('marks a ticket machine-only from plain trusted text, not a backticked mention', () => {
		expect(machineOnly(machine(1))).toBe(true);
		expect(machineOnly(machine(1, ['task'], '**Machine-only.** Needs Blender.'))).toBe(true);
		expect(
			machineOnly(
				issue(1, ['task'], { comments: [{ author: APP, body: 'Machine only: Downloads.' }] })
			)
		).toBe(true);
		expect(
			machineOnly(
				machine(1, ['task'], 'A ticket whose body says `Machine-only` or `Local builder`.')
			)
		).toBe(false);
		expect(machineOnly(machine(1, ['task'], 'Local builders all run on the PC.'))).toBe(false);
		expect(machineOnly(issue(1, ['task'], { author: 'stranger', body: 'Local builder.' }))).toBe(
			false
		);
		expect(
			machineOnly(issue(1, ['task'], { comments: [{ author: 'stranger', body: 'Machine-only.' }] }))
		).toBe(false);
	});

	it('two local in flight plus a machine-only high ticket: Next shows the next cloud-able ticket', () => {
		const p = run([local(1), local(2), machine(30, ['task', 'high']), issue(40), issue(41)]);
		expect(p.inFlight.filter((s) => s.local)).toHaveLength(2);
		expect(p.free).toBe(4);
		expect(nums(p.next)).toEqual([40, 41]);
		expect(p.skipped).toContainEqual({ number: 30, reason: LOCAL_FULL });
		expect(render(p)).toContain(`#30: ${LOCAL_FULL}`);
		expect(render(p)).toContain('In flight: 2 building, 0 reviewing (local 2 of 2)');
	});

	it('counts a cloud claim on a machine-only ticket as local too', () => {
		const p = run([
			local(1),
			issue(2, ['task', 'in-progress'], { body: 'Local builder.', comments: [claim(LATER)] }),
			machine(30),
			issue(40)
		]);
		expect(nums(p.next)).toEqual([40]);
	});

	it('with one local slot free, starts one machine-only ticket and skips the next', () => {
		const p = run([local(1), machine(30, ['task', 'high']), machine(31, ['bug']), issue(40)]);
		expect(nums(p.next)).toEqual([30, 40]);
		expect(p.next[0]!.local).toBe(true);
		expect(p.skipped).toContainEqual({ number: 31, reason: LOCAL_FULL });
		expect(render(p)).toContain('#30 [high] [local] issue 30');
	});

	it('with no local builders, starts up to two machine-only tickets', () => {
		const p = run([machine(30), machine(31), machine(32), issue(40)]);
		expect(nums(p.next)).toEqual([30, 31, 40]);
		expect(p.skipped).toContainEqual({ number: 32, reason: LOCAL_FULL });
	});

	it('counts a live tower-local follow-up lease as a local slot', () => {
		const lease: IssueComment = {
			author: APP,
			body: `<!-- follow-up: tower-local run=fu-2 until=${LATER} -->`
		};
		const p = run(
			[local(1), issue(70), machine(30), issue(40)],
			[pr(101, 70, { labels: ['stuck'], comments: [lease] })]
		);
		expect(p.inFlight.map((s) => [s.kind, s.local])).toEqual([
			['claim', true],
			['running', true]
		]);
		expect(nums(p.next)).toEqual([40]);
		expect(p.skipped).toContainEqual({ number: 30, reason: LOCAL_FULL });
	});

	it('a cloud fixer on a machine-only ticket holds no local slot, so AGY keeps its slot', () => {
		const lease: IssueComment = {
			author: APP,
			body: `<!-- follow-up: tower-cloud run=fx-101 until=${LATER} -->`
		};
		const issues = [
			issue(1, ['task', 'in-progress'], { comments: [claim(LATER, 'tower-agy')] }),
			machine(70),
			issue(40),
			issue(41)
		];
		const p = plan({
			issues,
			prs: [pr(101, 70, { labels: ['stuck'], comments: [lease] })],
			open: new Set([...issues.map((i) => i.number), 101]),
			now: NOW,
			workers: { claude: 1, agy: 2, review: 2, from: 'pace.json' }
		});
		expect(p.inFlight.map((s) => [s.kind, s.local])).toEqual([
			['claim', true],
			['running', false]
		]);
		expect(p.next.map((i) => [i.number, i.agy])).toEqual([[40, true]]);
		expect(render(p)).toContain('(local 1 of 2, AGY 1 of 2)');
	});

	it('a waiting follow-up on a machine-only ticket needs no local slot and takes none', () => {
		const full = run([local(1), local(2), machine(70), issue(40)], [red(101, 70)]);
		expect(nums(full.next)).toEqual([101, 40]);
		expect(full.skipped.map((s) => s.number)).not.toContain(101);

		const room = run([local(1), machine(70), machine(30)], [red(101, 70)]);
		expect(nums(room.next)).toEqual([101, 30]);
		expect(render(room)).not.toContain('#101 [local]');
	});

	it('leaves machine-only tickets in the queue while a local slot stays free', () => {
		const p = run([1, 2, 3, 4, 5].map((n) => busy(n)).concat([issue(40), machine(41)]));
		expect(nums(p.next)).toEqual([40]);
		expect(nums(p.queue)).toEqual([41]);
	});
});

describe('quoted markers (#1354)', () => {
	it('a hold or unhold quoted in backticks or a code block is not a marker', () => {
		const scope =
			'3. Held tickets (`<!-- hold: … -->`) whose reason names David.\n```\n<!-- hold: x -->\n```';
		expect(hold(issue(1354, ['task'], { comments: [{ author: APP, body: scope }] }))).toBeNull();
		const quotedUnhold = { author: APP, body: 'Lift it with `<!-- unhold -->`.' };
		expect(
			hold(
				issue(1, ['task'], { body: '<!-- hold: waiting on David -->', comments: [quotedUnhold] })
			)
		).toBe('waiting on David');
		expect(nums(run([issue(1354, ['task'], { body: scope })]).next)).toEqual([1354]);
	});

	it('a real marker with code inside its reason still counts', () => {
		expect(
			hold(issue(1, ['task'], { body: '<!-- hold: one line in `ci.yml` for David -->' }))
		).toBe('one line in `ci.yml` for David');
	});

	it('finds fenced and inline code spans', () => {
		const t = 'a `b` c\n```\nd `e\n```\nf `g`';
		expect(codeSpans(t).map(([a, b]) => t.slice(a, b))).toEqual(['```\nd `e\n```', '`b`', '`g`']);
	});
});

describe('waiting on David (#1354)', () => {
	const at = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
	const waits = (
		issues: Issue[],
		prs: (AgentPr & { title?: string })[] = [],
		open: number[] = []
	) =>
		waitingOnDavid({
			issues,
			prs,
			open: new Set([...issues.map((i) => i.number), ...prs.map((p) => p.number), ...open]),
			now: NOW
		});
	const builder = (body: string, h = 1): IssueComment => ({ author: 'baldie', body, at: at(h) });

	it('lists an open decision card with no verdict, not an answered one', () => {
		const w = waits([
			issue(1297, ['decision', 'taste:materials'], {
				title: 'Pod shading',
				body: '![A | B](https://raw.githubusercontent.com/baldie/Robotech/decision-media/pod-shading.png)',
				createdAt: at(16)
			}),
			issue(1298, ['decision', 'decided:a']),
			issue(1299, ['decision'], { author: 'stranger' })
		]);
		expect(w).toEqual([
			{
				kind: 'decision',
				number: 1297,
				pr: false,
				title: 'Pod shading',
				since: at(16),
				action: 'answer with a letter'
			}
		]);
	});

	it('lists draft PRs from issue-* and claude/* branches, not ready ones or other heads', () => {
		const w = waits(
			[issue(1258)],
			[
				pr(1300, 1258, { draft: true, mergeableState: 'draft', runs: [], createdAt: at(14) }),
				pr(429, 0, { headRef: 'claude/loop-note', draft: true, mergeableState: 'draft', runs: [] }),
				pr(431, 0, { headRef: 'dependabot/npm', draft: true, mergeableState: 'draft', runs: [] }),
				pr(1301, 1259)
			]
		);
		expect(w.map((x) => [x.kind, x.number, x.pr])).toEqual([
			['draft', 1300, true],
			['draft', 429, true]
		]);
		expect(w[0]!.since).toBe(at(14));
		expect(w[0]!.action).toMatch(/mark it ready for review/);
	});

	it('lists a ticket held on David, flagged needs a card unless an open card links it', () => {
		const held = (n: number, reason: string, h: number) =>
			issue(n, ['task'], {
				comments: [{ author: APP, body: `<!-- hold: ${reason} -->`, at: at(h) }]
			});
		const w = waits([
			held(800, "deletes David's files: waiting on his OK", 29),
			held(1190, 'one line in ci.yml: David', 30),
			held(1061, 'needs the Supermarket pack downloaded', 5),
			issue(1500, ['decision'], { body: 'For #1190: A or B.', createdAt: at(2) })
		]);
		const holds = w.filter((x) => x.kind === 'hold');
		expect(holds.map((x) => [x.number, x.needsCard ?? false, x.since])).toEqual([
			[1190, false, at(30)],
			[800, true, at(29)],
			[1061, true, at(5)]
		]);
		expect(holds[0]!.action).toBe('answer #1500 (held: one line in ci.yml: David)');
		expect(holds[1]!.action).toBe("held: deletes David's files: waiting on his OK");
		expect(render(run([held(800, 'waiting on his OK', 29)]))).toContain(
			'#800 [held] [needs a card] waited 1d 5h: issue 800\n    -> held: waiting on his OK'
		);
	});

	it('lists an issue or PR whose latest release waits on a card that is still open', () => {
		const rel = (card: number, h: number): IssueComment => ({
			author: APP,
			body: `<!-- release: tower-cloud run=ov-1 -->\nWaiting on #${card}: David picks the look.`,
			at: at(h)
		});
		expect(releasedWaitingOn([rel(1297, 3)])).toEqual({ card: 1297, at: at(3) });
		expect(releasedWaitingOn([rel(1297, 3), claim(LATER)])).toBeNull();
		expect(
			releasedWaitingOn([{ author: 'stranger', body: rel(1297, 3).body, at: at(3) }])
		).toBeNull();
		const w = waits(
			[
				issue(1297, ['decision'], { createdAt: at(16) }),
				issue(1256, ['task'], { comments: [rel(1297, 3)] }),
				issue(1257, ['task'], { comments: [rel(1111, 3)] })
			],
			[pr(1302, 1260, { comments: [rel(1297, 2)] })]
		);
		expect(w.filter((x) => x.kind === 'release').map((x) => [x.number, x.pr, x.action])).toEqual([
			[1256, false, 'answer #1297'],
			[1302, true, 'answer #1297']
		]);
	});

	it('lists a red PR whose last builder comment says only David or Tower can unblock it', () => {
		const ask = builder(
			"ci timed out. I'm not allowed to edit `.github/workflows/`. It needs Tower or David to raise `timeout-minutes`.",
			2
		);
		const w = waits(
			[issue(1255), issue(1256), issue(1257)],
			[
				{ ...red(1283, 1255), comments: [ask] },
				{ ...red(1284, 1256), comments: [ask, { author: APP, body: 'Merging main fixes it.' }] },
				{ ...pr(1285, 1257), comments: [ask] }
			]
		);
		expect(w.map((x) => [x.kind, x.number, x.since])).toEqual([['red', 1283, at(2)]]);
		expect(w[0]!.action).toMatch(/workflow change/);
	});

	it('render prints the section with how long each has waited', () => {
		const text = render(run([issue(1297, ['decision'], { createdAt: at(16) })]));
		expect(text).toContain(
			'Waiting on David (Tower messages him when this changes):\n  #1297 [decision card] waited 16h 0m: issue 1297\n    -> answer with a letter'
		);
		expect(render(run([]))).toMatch(/Waiting on David.*:\n {2}\(nothing\)/);
	});

	it('formats how long', () => {
		expect(waited(at(0.2), NOW)).toBe('12m');
		expect(waited(at(5.2), NOW)).toBe('5h 12m');
		expect(waited(at(52), NOW)).toBe('2d 4h');
		expect(waited(null, NOW)).toBe('?');
	});
});

describe('reviews (#1424)', () => {
	const needs = (state: 'none' | 'pending' | 'changes' | 'passed' | null = 'none') => ({
		review: { needed: true, why: ['built by Sonnet tier'], state }
	});
	const pending = (createdAt: string) => ({
		headSha: 'h',
		statuses: [
			{ id: 1, sha: 'h', context: 'review', state: 'pending', creator: 'baldie', createdAt }
		]
	});

	it('lists a green PR waiting on review under Next, after follow-ups and before new tickets', () => {
		const p = run(
			[issue(1, ['bug', 'critical']), issue(70), issue(80)],
			[red(101, 70), pr(102, 80, needs())]
		);
		expect(p.next.map((i) => [i.tier, i.number])).toEqual([
			['follow-up', 101],
			['review', 102],
			['critical', 1]
		]);
		expect(p.next[1]!.detail).toBe('built by Sonnet tier');
		expect(render(p)).toContain('PR #102 for #80: review, review-brief.md (built by Sonnet tier)');
	});

	it('does not list a PR that needs no review, already passed, is red, or is still running CI', () => {
		const p = run(
			[issue(70), issue(80), issue(90)],
			[
				pr(101, 70),
				pr(102, 80, needs('passed')),
				pr(103, 90, {
					...needs(),
					runs: [{ id: 1, name: 'ci', status: 'in_progress', conclusion: null }]
				})
			]
		);
		expect(p.next).toEqual([]);
		expect(p.inFlight).toEqual([]);
	});

	it('sends a PR whose review requested changes to a follow-up', () => {
		const p = run([issue(70)], [pr(101, 70, needs('changes'))]);
		expect(p.next.map((i) => [i.tier, i.number, i.detail])).toEqual([
			['follow-up', 101, 'review requested changes']
		]);
	});

	it('lists a PR named merge-batch culprit on its current head as a follow-up, until a push (#2340)', () => {
		const sha = 'abc1234def5678abc1234def5678abc1234def56';
		const note = {
			author: APP,
			at: LATER,
			body: `<!-- batch-culprit: ${sha} -->\nMerge batch culprit.`
		};
		const named = run([issue(70)], [pr(101, 70, { headSha: sha, comments: [note] })]);
		expect(named.next.map((i) => [i.tier, i.number, i.detail])).toEqual([
			['follow-up', 101, 'merge batch culprit']
		]);
		const pushed = run(
			[issue(70)],
			[pr(101, 70, { headSha: 'fff9999def5678abc1234def5678abc1234def56', comments: [note] })]
		);
		expect(pushed.next.map((i) => i.tier)).not.toContain('follow-up');
		const stranger = run(
			[issue(70)],
			[pr(101, 70, { headSha: sha, comments: [{ ...note, author: 'stranger' }] })]
		);
		expect(stranger.next.map((i) => i.tier)).not.toContain('follow-up');
	});

	it('a review under way holds a slot until its lease runs out, then is listed again', () => {
		const live = run([issue(70)], [pr(101, 70, { ...needs('pending'), ...pending(EARLIER) })]);
		expect(live.inFlight.map((s) => [s.kind, s.number])).toEqual([['reviewing', 101]]);
		expect(live.free).toBe(FIXTURE_CAP);
		expect(live.reviewFree).toBe(FIXTURE_REVIEW_CAP - 1);
		expect(live.next).toEqual([]);
		expect(render(live)).toContain('PR #101 (#70) review under way');
		const stale = run(
			[issue(70)],
			[pr(101, 70, { ...needs('pending'), ...pending('2026-12-12T00:00:00Z') })]
		);
		expect(stale.inFlight).toEqual([]);
		expect(stale.next.map((i) => [i.tier, i.number])).toEqual([['review', 101]]);
	});

	it('reviews have their own slots and leave every builder slot to new tickets (David, 2026-12-15)', () => {
		const tickets = [1, 2, 3, 4, 5, 6, 7].map((n) => issue(n));
		const p = run([...tickets, issue(70), issue(80)], [pr(101, 70, needs()), pr(102, 80, needs())]);
		expect(p.next.map((i) => i.number)).toEqual([101, 102, 1, 2, 3, 4, 5, 6]);
		expect(p.queue.map((i) => i.number)).toEqual([7]);
		expect(p.free).toBe(FIXTURE_CAP);
		expect(p.reviewFree).toBe(FIXTURE_REVIEW_CAP);
	});

	it('starts at most REVIEW_CAP reviews at once and queues the rest', () => {
		const prs = [70, 71, 72, 73].map((n, k) => pr(101 + k, n, needs()));
		const p = run(
			[70, 71, 72, 73].map((n) => issue(n)),
			prs
		);
		expect(p.next.map((i) => i.number)).toEqual([101, 102, 103]);
		expect(p.queue.map((i) => i.number)).toEqual([104]);
	});

	it('a reviewer lease (run=rv-*) takes a review slot, not a builder slot; a fixer lease takes a builder slot', () => {
		const lease = (run: string) => ({
			author: 'robotech-runner[bot]',
			body: `<!-- follow-up: tower-cloud run=${run} until=${LATER} -->`
		});
		const p = run(
			[issue(70), issue(80)],
			[
				pr(101, 70, { ...needs(), comments: [lease('rv-1')] }),
				pr(102, 80, { ...red(102, 80), comments: [lease('fx-2')] })
			]
		);
		expect(p.free).toBe(FIXTURE_CAP - 1);
		expect(p.reviewFree).toBe(FIXTURE_REVIEW_CAP - 1);
		expect(render(p)).toContain('Free slots: 5 building, 2 review');
	});

	it('a reviewer started under a follow-up lease holds its slot', () => {
		const lease = {
			author: 'robotech-runner[bot]',
			body: `<!-- follow-up: tower-cloud run=rv-1 until=${LATER} -->`
		};
		const p = run([issue(70)], [pr(101, 70, { ...needs(), comments: [lease] })]);
		expect(p.inFlight.map((s) => [s.kind, s.number])).toEqual([['running', 101]]);
		expect(p.next).toEqual([]);
	});

	it('lists claude/* PRs for review too', () => {
		const p = run([], [pr(101, 0, { headRef: 'claude/fix-x', ...needs() })]);
		expect(p.next.map((i) => [i.tier, i.number, i.issue])).toEqual([['review', 101, null]]);
	});

	it('recognises keel/*, codex/*, lark/*, and mach/* as agent branches (#2132)', () => {
		for (const ref of [
			'issue-2132',
			'claude/fix-x',
			'keel/daily-audit-2026-12-19',
			'codex/traversal-2112',
			'lark/ideas-2026-12-19',
			'mach/sweep-fix'
		]) {
			expect(isAgentBranch(ref)).toBe(true);
		}
		for (const ref of ['david/tweak', 'main', 'issue-abc']) {
			expect(isAgentBranch(ref)).toBe(false);
		}
	});

	it('routes keel/*, codex/*, lark/*, and mach/* PRs to review and follow-ups (#2132)', () => {
		const greenKeel = pr(2131, 0, { headRef: 'keel/daily-audit-2026-12-19', ...needs() });
		const greenLark = pr(2145, 0, { headRef: 'lark/ideas-2026-12-19', ...needs() });
		const greenMach = pr(2146, 0, { headRef: 'mach/sweep-fix', ...needs() });
		const redCodex = pr(2117, 0, {
			headRef: 'codex/traversal-2112',
			runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'failure' }]
		});
		const p = run([], [greenKeel, greenLark, greenMach, redCodex]);
		expect(p.next.map((i) => [i.tier, i.number, i.issue])).toEqual([
			['follow-up', 2117, null],
			['review', 2131, null],
			['review', 2145, null],
			['review', 2146, null]
		]);
	});
});

describe('the status comment (#1414)', () => {
	const st = (rec: StatusRecord, author = APP): IssueComment => ({
		author,
		body: renderStatus({ updated: EARLIER, ...rec })
	});

	it('counts a status claim in flight, and a lapsed one as free', () => {
		const live = issue(1, ['task', 'in-progress'], {
			comments: [st({ state: 'claimed', who: 'tower-cloud', run: 'r', until: LATER })]
		});
		const lapsed = issue(2, ['task', 'in-progress'], {
			comments: [st({ state: 'claimed', who: 'tower-cloud', run: 'r', until: EARLIER })]
		});
		const p = run([live, lapsed]);
		expect(nums(p.inFlight)).toEqual([1]);
		expect(nums(p.next)).toEqual([2]);
	});

	it('lets a status release end an old claim tag', () => {
		const i = issue(1, ['task', 'in-progress'], {
			comments: [
				{ ...claim(LATER), at: '2026-12-13T01:00:00Z' },
				st({ state: 'released', who: 'w' })
			]
		});
		expect(liveClaim(i.comments, NOW)).toBeNull();
		expect(nums(run([i]).next)).toEqual([1]);
	});

	it('skips a held ticket with its reason, from the status or the held label', () => {
		const held = issue(1, ['task'], {
			comments: [st({ state: 'held', reason: 'pack not downloaded' })]
		});
		const labelled = issue(2, ['task', 'held']);
		const p = run([held, labelled]);
		expect(p.skipped).toEqual([
			{ number: 1, reason: 'held: pack not downloaded' },
			{ number: 2, reason: 'held: labelled held, no reason in the status comment' }
		]);
	});

	it('lets a status unhold lift a hold in the body', () => {
		const i = issue(1, ['task'], {
			body: '<!-- hold: waits for #1354 -->',
			comments: [st({ state: 'open' })]
		});
		expect(hold(i)).toBeNull();
	});

	it('reads a follow-up lease from the PR status comment', () => {
		const comments = [st({ state: 'follow-up', who: 'tower-cloud', run: 'fu', until: LATER })];
		expect(liveFollowUp(comments, NOW)?.run).toBe('fu');
		const p = run(
			[issue(5)],
			[red(50, 5)].map((x) => ({ ...x, comments }))
		);
		expect(p.inFlight.map((s) => s.kind)).toEqual(['running']);
		const done = [st({ state: 'open' })];
		expect(liveFollowUp(done, NOW)).toBeNull();
	});

	it('links a hold on David to the card its status names, so it needs no new card', () => {
		const card = issue(9, ['decision'], { title: 'pick a look' });
		const held = issue(1, ['task'], {
			comments: [st({ state: 'held', reason: 'waits on David', card: 9 })]
		});
		const bare = issue(2, ['task'], {
			body: '<!-- hold: waits on David -->'
		});
		const w = waitingOnDavid({
			issues: [card, held, bare],
			prs: [],
			open: new Set([1, 2, 9]),
			now: NOW
		});
		const holds = w.filter((x) => x.kind === 'hold');
		expect(holds.map((x) => [x.number, x.needsCard ?? false, x.action])).toEqual([
			[1, false, 'answer #9 (held: waits on David)'],
			[2, true, 'held: waits on David']
		]);
	});

	it.each([
		'Needs download: low-poly-sci-fi-station-modular-kit not found on disk (assets/private/x)',
		'upload the screenshot',
		'provide the model file',
		'needs install of the toolchain',
		'must buy the asset pack',
		'sign in to Sketchfab',
		'create an account',
		'grant access to the bucket',
		'waiting for approval'
	])('lists an owner-only hold as needing a card: %s', (reason) => {
		const i = issue(1, ['task'], { comments: [st({ state: 'held', reason })] });
		const w = waitingOnDavid({ issues: [i], prs: [], open: new Set([1]), now: NOW });
		expect(w.filter((x) => x.kind === 'hold').map((x) => [x.number, x.needsCard])).toEqual([
			[1, true]
		]);
		const card = issue(9, ['decision'], { body: 'about #1' });
		const w2 = waitingOnDavid({ issues: [card, i], prs: [], open: new Set([1, 9]), now: NOW });
		expect(w2.find((x) => x.kind === 'hold')?.needsCard).toBeUndefined();
	});

	it.each(['after #12 merges', 'waiting on a perf measurement', 'ci is red', 'PR #5 in review'])(
		'does not list an agent-side hold: %s',
		(reason) => {
			const i = issue(1, ['task'], { comments: [st({ state: 'held', reason })] });
			const w = waitingOnDavid({ issues: [i], prs: [], open: new Set([1]), now: NOW });
			expect(w.filter((x) => x.kind === 'hold')).toEqual([]);
		}
	);

	it('lists a status release waiting on an open card', () => {
		const card = issue(9, ['decision']);
		const i = issue(1, ['task'], { comments: [st({ state: 'released', who: 'w', card: 9 })] });
		expect(releasedWaitingOn(i.comments)).toEqual({ card: 9, at: EARLIER });
		const w = waitingOnDavid({ issues: [card, i], prs: [], open: new Set([1, 9]), now: NOW });
		expect(w.filter((x) => x.kind === 'release').map((x) => [x.number, x.on])).toEqual([[1, 9]]);
	});

	it('ignores a status comment from an untrusted author', () => {
		const i = issue(1, ['task'], { comments: [st({ state: 'held', reason: 'x' }, 'mallory')] });
		expect(hold(i)).toBeNull();
	});
});

describe('toggles to settle (#1433)', () => {
	it('prints each toggle with its word, issue and why, or (none)', () => {
		expect(render(run([]))).toMatch(/Toggles to settle.*:\n {2}\(none\)/);
		const p = plan({
			issues: [],
			prs: [],
			open: new Set(),
			now: NOW,
			toggles: [
				{
					param: 'hazards',
					label: 'Car hazard lights',
					issue: 807,
					why: ['task closed, no verdict']
				}
			]
		});
		expect(render(p)).toContain('  Car hazard lights (?hazards=, #807): task closed, no verdict');
	});
});

describe('Tower owes (#1447)', () => {
	const at = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
	const st = (rec: StatusRecord, h = 1): IssueComment => ({
		author: APP,
		body: renderStatus({ updated: at(h), since: at(h), ...rec }),
		at: at(h)
	});
	const TALK = '<!-- options: A=Keep it | B=Darker | C=Something else: talk to Tower -->';
	const card = (n: number, labels: string[] = [], over: Partial<Issue> = {}): Issue =>
		issue(n, ['decision', ...labels], {
			title: `card ${n}`,
			body: TALK,
			createdAt: at(30),
			...over
		});
	const closed = (n: number, letter: string, h: number, over: Partial<Issue> = {}) =>
		card(n, [`decided:${letter}`], { closedAt: at(h), ...over });
	const owes = (input: { issues?: Issue[]; closedCards?: Issue[]; mentions?: Mention[] }) =>
		towerOwes({
			issues: input.issues ?? [],
			closedCards: input.closedCards ?? [],
			mentions: input.mentions ?? [],
			now: NOW
		});
	const both = (issues: Issue[], closedCards: Issue[] = []) => {
		const p = plan({
			issues,
			prs: [],
			open: new Set(issues.map((i) => i.number)),
			now: NOW,
			closedCards,
			mentions: []
		});
		return { owes: nums(p.owes), waiting: nums(p.waiting) };
	};

	it('lists a card answered with the talk-to-Tower letter, whichever letter it is', () => {
		const o = owes({
			closedCards: [
				closed(1297, 'c', 0.5),
				closed(1298, 'b', 5, { body: '<!-- options: A=Keep | B=Something else: talk to Tower -->' })
			]
		});
		expect(o.map((x) => [x.kind, x.number])).toEqual([
			['talk', 1298],
			['talk', 1297]
		]);
		expect(o[1]!.since).toBe(at(0.5));
		expect(o[1]!.action).toMatch(/overtaken/);
	});

	it('lists a card marked revising there and not under Waiting on David', () => {
		const revising = card(1297, [], {
			comments: [st({ state: 'revising', note: 'three new pod looks' }, 3)]
		});
		expect(both([revising])).toEqual({ owes: [1297], waiting: [] });
		const o = owes({ issues: [revising] })[0]!;
		expect(o).toMatchObject({ kind: 'revising', since: at(3) });
		expect(o.action).toContain('three new pod looks');
		expect(render(plan({ issues: [revising], prs: [], open: new Set([1297]), now: NOW }))).toMatch(
			/Tower owes[^\n]*\n {2}#1297 \[revising\] waited 3h 0m: card 1297/
		);
	});

	it('lists a closed card marked revising too', () => {
		const c = closed(1297, 'a', 5, { comments: [st({ state: 'revising', note: 'n' }, 4)] });
		expect(owes({ closedCards: [c] }).map((x) => x.kind)).toEqual(['revising']);
	});

	it('lists a card with an overtaking revision in neither', () => {
		const over = (n: number, labels: string[] = [], o: Partial<Issue> = {}) =>
			card(n, labels, { comments: [st({ state: 'open', overtaken: 1500 })], ...o });
		expect(both([over(1297)], [over(1298, ['decided:c'], { closedAt: at(5) })])).toEqual({
			owes: [],
			waiting: []
		});
		const tag = card(1299, ['decided:c'], {
			closedAt: at(5),
			comments: [{ author: APP, body: '<!-- overtaken: #1501 -->', at: at(1) }]
		});
		expect(owes({ closedCards: [tag] })).toEqual([]);
	});

	it('leaves an ordinary card alone: open waits on David, answered and followed up owes nothing', () => {
		expect(both([card(1297)])).toEqual({ owes: [], waiting: [1297] });
		expect(owes({ closedCards: [closed(1298, 'a', 5)] })).toHaveLength(1);
		expect(
			owes({
				closedCards: [closed(1298, 'a', 5)],
				mentions: [{ number: 1510, body: 'Builds the verdict on #1298.', createdAt: at(4) }]
			})
		).toEqual([]);
	});

	it('lists an answered card with no issue or PR naming it after the grace, until one does', () => {
		expect(FOLLOW_UP_GRACE_MS).toBe(2 * 3_600_000);
		const vercel = closed(1353, 'a', 3, { title: 'Vercel' });
		const o = owes({ closedCards: [vercel] });
		expect(o.map((x) => [x.kind, x.number])).toEqual([['verdict', 1353]]);
		expect(o[0]!.since).toBe(at(3));
		expect(o[0]!.action).toMatch(/A \(Keep it\)/);
		expect(o[0]!.action).toMatch(/settled/);
		// Inside the grace, not yet.
		expect(owes({ closedCards: [closed(1353, 'a', 1)] })).toEqual([]);
		// Named by an open issue, a closed one or a PR: done. #13530 is not #1353.
		for (const body of ['Fixes the deploy (#1353).', 'Closes #1534, from #1353']) {
			expect(
				owes({ closedCards: [vercel], mentions: [{ number: 1534, body, createdAt: at(2) }] })
			).toEqual([]);
		}
		expect(
			owes({
				closedCards: [vercel],
				issues: [issue(1534, ['task'], { body: 'per #1353', createdAt: at(2) })]
			})
		).toEqual([]);
		expect(
			owes({
				closedCards: [vercel],
				issues: [issue(1535, ['task'], { body: 'per #1353', author: 'stranger', createdAt: at(2) })]
			})
		).toHaveLength(1);
		expect(
			owes({
				closedCards: [vercel],
				mentions: [{ number: 1, body: 'see #13530', createdAt: at(2) }]
			})
		).toHaveLength(1);
		// The card naming itself does not count.
		expect(
			owes({ closedCards: [vercel], mentions: [{ number: 1353, body: '#1353', createdAt: at(2) }] })
		).toHaveLength(1);
	});

	it('does not let a mention from before the verdict clear an answered card (#2513)', () => {
		const answered = closed(2307, 'a', 3);
		const listed = (input: { issues?: Issue[]; mentions?: Mention[] }) =>
			nums(owes({ closedCards: [answered], ...input }));
		// The audit's own PR, merged before David answered the reopened card.
		const audit = { number: 2330, body: 'Closes #2307.', createdAt: at(30), closedAt: at(29) };
		expect(listed({ mentions: [audit] })).toEqual([2307]);
		// Open when he answered and merged later: it still named the card before the verdict.
		expect(listed({ mentions: [{ ...audit, closedAt: at(1) }] })).toEqual([2307]);
		// An older open ticket that only lists the card.
		const lists = issue(2513, ['task'], { body: 'such as #198 or #2307', createdAt: at(10) });
		expect(listed({ issues: [lists] })).toEqual([2307]);
		// Undated: nothing says it came after.
		expect(listed({ mentions: [{ number: 2330, body: 'See #2307.' }] })).toEqual([2307]);
		// A ticket or PR filed after the verdict clears it, beside the old mention.
		const after = { number: 2560, body: 'Builds #2307, A.', createdAt: at(2) };
		expect(listed({ mentions: [audit, after] })).toEqual([]);
		expect(
			listed({ issues: [issue(2560, ['task'], { body: 'per #2307', createdAt: at(2) })] })
		).toEqual([]);
	});

	it('lets an older ticket ordered after the card carry its verdict (#2513)', () => {
		const answered = closed(2307, 'a', 3);
		const listed = (input: { issues?: Issue[]; mentions?: Mention[] }) =>
			nums(owes({ closedCards: [answered], ...input }));
		const old = { createdAt: at(10) };
		expect(listed({ issues: [issue(2400, ['task'], { ...old, body: 'after #2307' })] })).toEqual(
			[]
		);
		const note = (author: string) =>
			issue(2400, ['task'], {
				...old,
				comments: [{ author, body: 'Waits on #2307.', at: at(9) }]
			});
		expect(listed({ issues: [note(APP)] })).toEqual([]);
		expect(listed({ issues: [note('stranger')] })).toEqual([2307]);
		// Closed since the verdict, it was carried out; closed before it, it was not.
		const dep = { number: 2400, body: 'after #2307', ...old };
		expect(listed({ mentions: [{ ...dep, closedAt: at(1) }] })).toEqual([]);
		expect(listed({ mentions: [dep] })).toEqual([]);
		expect(listed({ mentions: [{ ...dep, closedAt: at(5) }] })).toEqual([2307]);
	});

	it('lets a ticket held on the card count as naming it', () => {
		const held = issue(1400, ['task'], {
			comments: [st({ state: 'held', reason: 'waits on David', card: 1353 })]
		});
		expect(owes({ closedCards: [closed(1353, 'a', 3)], issues: [issue(1400)] })).toHaveLength(1);
		expect(owes({ closedCards: [closed(1353, 'a', 3)], issues: [held] })).toEqual([]);
	});

	it('clears an answered card Tower settled with a status note', () => {
		const kept = closed(1360, 'a', 5, {
			comments: [st({ state: 'settled', note: 'A keeps what shipped' })]
		});
		expect(owes({ closedCards: [closed(1360, 'a', 5)] })).toHaveLength(1);
		expect(owes({ closedCards: [kept] })).toEqual([]);
	});

	it('skips the verdict case for idea cards and options marked (no follow-up)', () => {
		const idea = closed(1100, 'b', 5, {
			labels: ['decision', 'idea', 'decided:b'],
			body: '<!-- options: A=Build | B=Drop | C=Change | D=Something else: talk to Tower -->'
		});
		const keep = closed(1360, 'a', 5, {
			body: '<!-- options: A=Kit colours (no follow-up) | B=Facade tint | C=Something else: talk to Tower -->'
		});
		expect(owes({ closedCards: [idea, keep] })).toEqual([]);
		const ideaTalk = closed(1101, 'd', 5, {
			...idea,
			number: 1101,
			labels: ['decision', 'idea', 'decided:d']
		});
		expect(owes({ closedCards: [ideaTalk] }).map((x) => x.kind)).toEqual(['talk']);
	});

	it('ignores cards from anyone untrusted', () => {
		expect(owes({ closedCards: [closed(1353, 'a', 3)] })).toHaveLength(1);
		expect(owes({ closedCards: [closed(1353, 'a', 3, { author: 'stranger' })] })).toEqual([]);
	});
});

// --- Follow-ups caused by a red main (#1678) ---------------------------------

describe('a red main parks the follow-ups it causes (#1678)', () => {
	const MAIN_TEST = 'src/core/net/mp/bytes.test.ts > budgets > 8 cost more than 2';
	const redBug = issue(1670, ['bug', 'high'], {
		title: 'Red ci on main: bytes',
		body: `Red.\n<!-- red-ci-test: ${encodeURIComponent(MAIN_TEST)} -->\n<!-- red-ci-test: ${encodeURIComponent('job: ci build')} -->`
	});
	const failing = (n: number, issueN: number, tests: string[], over: Partial<AgentPr> = {}) => ({
		...red(n, issueN),
		failingTests: tests,
		...over
	});

	it('skips a PR failing only main’s tests: no slot, no follow-up', () => {
		const p = run(
			[redBug, issue(70), issue(80)],
			[failing(101, 70, [MAIN_TEST]), failing(102, 80, [MAIN_TEST, 'job: ci build'])]
		);
		expect(p.inFlight).toEqual([]);
		expect(p.free).toBe(FIXTURE_CAP);
		expect(p.next.some((i) => i.tier === 'follow-up')).toBe(false);
		expect(p.skipped).toContainEqual({ number: 101, reason: 'red main: waits on #1670' });
		expect(p.skipped).toContainEqual({ number: 102, reason: 'red main: waits on #1670' });
	});
	it('parks a PR the sweep had labelled stuck for main’s failure', () => {
		const p = run([redBug, issue(70)], [failing(101, 70, [MAIN_TEST], { labels: ['stuck'] })]);
		expect(p.skipped).toContainEqual({ number: 101, reason: 'red main: waits on #1670' });
	});
	it('keeps a follow-up for a PR with failures of its own, a conflict, a red visual, or unread tests', () => {
		const visualRed: AgentPr['runs'] = [
			{ id: 1, name: 'ci', status: 'completed', conclusion: 'failure' },
			{ id: 2, name: 'visual', status: 'completed', conclusion: 'failure' }
		];
		const p = run(
			[redBug, issue(70), issue(80), issue(90), issue(95)],
			[
				failing(101, 70, [MAIN_TEST, 'src/own.test.ts > mine']),
				failing(102, 80, [MAIN_TEST], { mergeableState: 'dirty' }),
				failing(103, 90, [MAIN_TEST], { runs: visualRed }),
				red(104, 95)
			]
		);
		expect(p.next.filter((i) => i.tier === 'follow-up').map((i) => i.number)).toEqual([
			101, 102, 103, 104
		]);
	});
	it('parks nothing once the red bug is closed', () => {
		const p = run([issue(70)], [failing(101, 70, [MAIN_TEST])]);
		expect(p.next.map((i) => [i.tier, i.number])).toEqual([['follow-up', 101]]);
	});
	it('puts the red-main bug first in Next, before follow-ups and older critical work', () => {
		const p = run(
			[issue(5, ['bug', 'critical']), redBug, issue(80)],
			[pr(102, 80, { mergeableState: 'dirty' })]
		);
		expect(p.next.map((i) => [i.tier, i.number])).toEqual([
			['red-main', 1670],
			['follow-up', 102],
			['critical', 5]
		]);
		expect(render(p)).toContain('#1670 [red-main] Red ci on main: bytes');
	});
	it('starts the red-main bug even when stuck PRs fill the cap', () => {
		const nums = Array.from({ length: FIXTURE_CAP }, (_, k) => k);
		const p = run(
			[redBug, ...nums.map((k) => issue(70 + k)), issue(90)],
			nums.map((k) => pr(101 + k, 70 + k, { mergeableState: 'dirty' }))
		);
		expect(p.free).toBe(0);
		expect(p.next).toHaveLength(FIXTURE_CAP);
		expect(p.next[0]).toMatchObject({ tier: 'red-main', number: 1670 });
		// The last waiting PR gives up its place, and no new ticket starts.
		expect(p.queue.map((i) => i.number)).toEqual([100 + FIXTURE_CAP, 90]);
	});
	it('starts the live-game bug, then the red-main bug, when stuck PRs fill the cap', () => {
		const live = issue(2000, ['bug', 'critical'], { title: 'Live game broken: blank title' });
		const nums = Array.from({ length: FIXTURE_CAP }, (_, k) => k);
		const p = run(
			[redBug, live, ...nums.map((k) => issue(70 + k))],
			nums.map((k) => pr(101 + k, 70 + k, { mergeableState: 'dirty' }))
		);
		expect(p.next).toHaveLength(FIXTURE_CAP);
		expect(p.next.slice(0, 2).map((i) => i.number)).toEqual([2000, 1670]);
	});
	it('counts running follow-ups against the cap, for the red-main bug too', () => {
		const nums = Array.from({ length: FIXTURE_CAP }, (_, k) => k);
		const lease: IssueComment = {
			author: APP,
			body: `<!-- follow-up: tower-cloud run=fu-1 until=${LATER} -->`
		};
		const running = nums.map((k) => ({ ...red(101 + k, 70 + k), comments: [lease] }));
		const p = run([redBug, ...nums.map((k) => issue(70 + k))], running);
		expect(p.next).toEqual([]);
		expect(p.queue.map((i) => i.number)).toContain(1670);
	});
	it('puts a broken live game ahead of everything, the red-main bug too (#2793)', () => {
		const live = issue(2000, ['bug', 'critical'], { title: 'Live game broken: blank title' });
		const p = run(
			[issue(5, ['bug', 'critical']), redBug, live, issue(80)],
			[pr(102, 80, { mergeableState: 'dirty' })]
		);
		expect([...p.next, ...p.queue].map((i) => [i.tier, i.number])).toEqual([
			['live-broken', 2000],
			['red-main', 1670],
			['follow-up', 102],
			['critical', 5]
		]);
	});
	it('starts the live-game bug even when stuck PRs fill the cap (#2793)', () => {
		const live = issue(2000, ['bug', 'critical'], { title: 'Live game broken: blank title' });
		const nums = Array.from({ length: FIXTURE_CAP }, (_, k) => k);
		const p = run(
			[live, ...nums.map((k) => issue(70 + k))],
			nums.map((k) => red(101 + k, 70 + k))
		);
		expect(p.free).toBe(0);
		expect(p.next).toHaveLength(FIXTURE_CAP);
		expect(p.next[0]).toMatchObject({ tier: 'live-broken', number: 2000 });
		expect(p.queue.map((i) => i.number)).toContain(100 + FIXTURE_CAP);
	});
	it('counts running follow-ups against the cap, for the live-game bug too (#2793)', () => {
		const live = issue(2000, ['bug', 'critical'], { title: 'Live game broken: blank title' });
		const nums = Array.from({ length: FIXTURE_CAP }, (_, k) => k);
		const lease: IssueComment = {
			author: APP,
			body: `<!-- follow-up: tower-cloud run=fu-1 until=${LATER} -->`
		};
		const running = nums.map((k) => ({ ...red(101 + k, 70 + k), comments: [lease] }));
		const issues = [live, ...nums.map((k) => issue(70 + k)), issue(90)];
		expect(run(issues, running).next).toEqual([]);
		// One of them only waiting: its slot goes to the live-game bug, and it queues.
		const p = run(issues, [...running.slice(1), red(110, 90)]);
		expect(p.next.map((i) => i.number)).toEqual([2000]);
		expect(p.queue.map((i) => i.number)).toContain(110);
	});
	it('puts the follow-up on the live-game fix before older follow-ups (#2793)', () => {
		const live = issue(2000, ['bug', 'critical'], { title: 'Live game broken: blank title' });
		const p = run([live, issue(70)], [red(101, 70), red(2001, 2000)]);
		expect(p.next.map((i) => i.number)).toEqual([2001, 101]);
	});
	it('takes the live-game title only on a trusted bug (#2793)', () => {
		const title = 'Live game broken: x';
		const p = run([
			issue(5, ['bug', 'critical']),
			issue(6, ['task'], { title }),
			issue(7, ['bug'], { title, author: 'stranger' })
		]);
		expect([...p.next, ...p.queue].map((i) => [i.tier, i.number])).toEqual([
			['critical', 5],
			['task', 6]
		]);
	});
	it('reads only red-ci bugs filed by the app as the red-main bug', () => {
		const forged = { ...redBug, author: 'stranger' };
		const p = run([forged, issue(70)], [failing(101, 70, [MAIN_TEST])]);
		expect(p.next.map((i) => i.number)).toEqual([101]);
	});
});

describe('stale holds under Tower owes (#2016)', () => {
	const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
	const heldOn = (n: number, rec: Partial<StatusRecord>, h = 1): Issue =>
		issue(n, ['task', 'held'], {
			comments: [
				{
					author: APP,
					body: renderStatus({
						state: 'held',
						reason: 'x',
						since: ago(h),
						updated: ago(h),
						...rec
					}),
					at: ago(h)
				}
			]
		});
	const owesOf = (issues: Issue[], open: number[], closedAt: Record<number, string> = {}) =>
		plan({
			issues,
			prs: [],
			open: new Set([...issues.map((i) => i.number), ...open]),
			now: NOW,
			closedAt: new Map(Object.entries(closedAt).map(([k, v]) => [Number(k), v]))
		}).owes;

	it('lists a hold whose ticket has closed, with when it closed', () => {
		const o = owesOf([heldOn(1773, { reason: 'needs the rig', on: [1771] })], [], {
			1771: '2026-12-12T20:04:00Z'
		});
		expect(o).toHaveLength(1);
		expect(o[0]).toMatchObject({ kind: 'hold', number: 1773, since: '2026-12-12T20:04:00Z' });
		expect(o[0]!.action).toContain('stale hold: #1773 waited on #1771, closed 2026-12-12 20:04Z');
		expect(o[0]!.action).toContain('npm run status -- 1773 unhold');
	});

	it('leaves a hold on an open ticket alone', () => {
		expect(owesOf([heldOn(1773, { reason: 'needs the rig', on: [1771] })], [1771])).toEqual([]);
	});

	it('catches an old free-text hold that names a closed #N', () => {
		const old = issue(1586, ['task'], {
			comments: [{ author: APP, body: '<!-- hold: waits on #1799 landing -->', at: ago(30) }]
		});
		const o = owesOf([old], [], { 1799: '2026-12-12T05:00:00Z' });
		expect(o.map((x) => [x.kind, x.number])).toEqual([['hold', 1586]]);
		expect(o[0]!.action).toContain('waited on #1799');
	});

	it('waits until every ticket it names has closed, and counts its card', () => {
		const both = heldOn(5, { reason: 'after #1771', on: [1773] });
		expect(owesOf([both], [1773], { 1771: ago(5) })).toEqual([]);
		const o = owesOf([both], [], { 1771: ago(5), 1773: ago(2) });
		expect(o[0]!.since).toBe(ago(2));
		expect(o[0]!.action).toContain('waited on #1771, #1773');
		const card = heldOn(6, { reason: 'waits on David', card: 1890 });
		expect(owesOf([card], [1890])).toEqual([]);
		expect(owesOf([card], [], { 1890: ago(1) }).map((x) => x.number)).toEqual([6]);
	});

	it('lists a hold naming no issue only once it is 7 days old', () => {
		const young = heldOn(1688, { reason: 'waits on respawn' }, 6 * 24 + 23);
		const old = heldOn(1689, { reason: 'waits on respawn' }, 7 * 24 + 1);
		const o = owesOf([young, old], []);
		expect(o.map((x) => x.number)).toEqual([1689]);
		expect(o[0]!.action).toContain('hold names no issue');
		expect(o[0]!.since).toBe(ago(7 * 24 + 1));
	});

	it('drops the flag once unheld, and render shows it under Tower owes', () => {
		const unheld = issue(1773, ['task'], {
			comments: [
				{ author: APP, body: renderStatus({ state: 'open', updated: ago(1) }), at: ago(1) }
			]
		});
		expect(owesOf([unheld], [], { 1771: ago(5) })).toEqual([]);
		const text = render(
			plan({
				issues: [heldOn(1773, { reason: 'r', on: [1771] })],
				prs: [],
				open: new Set([1773]),
				now: NOW,
				closedAt: new Map([[1771, ago(5)]])
			})
		);
		expect(text).toMatch(/Tower owes[^\n]*\n {2}#1773 \[hold\] waited 5h 0m: issue 1773/);
	});
});

it('honors only direct owner commands on the archived control thread', () => {
	const stop = { userId: 3288637, author: 'baldie', at: NOW.toISOString(), body: 'pause' };
	const resume = { ...stop, body: 'resume' };
	expect(factoryStop([])).toBeNull();
	expect(
		factoryStop([
			stop,
			{ ...resume, userId: 1 },
			{ ...resume, viaApp: 'claude' },
			{ ...resume, body: 'resume later' }
		])
	).toMatchObject({ kind: 'paused' });
	expect(factoryStop([stop, resume])).toBeNull();
	const p = plan({
		issues: [issue(1)],
		prs: [],
		now: NOW,
		open: new Set([1]),
		stop: { kind: 'paused', at: NOW.toISOString() }
	});
	expect(p.next).toEqual([]);
	expect(p.free).toBe(0);
	expect(p.queue).toEqual([]);
	expect(render(p)).toContain('PAUSED');
});
