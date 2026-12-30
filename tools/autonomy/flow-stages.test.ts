import { describe, expect, it } from 'vitest';
import {
	nightMs,
	stages,
	type CiRun,
	type FlowInputs,
	type Job,
	type LiveVisit,
	type PrFacts,
	type Ticket
} from './flow-stages.ts';

const M = 60_000;
const H = 60 * M;
const CUT = Date.parse('2026-12-17T20:00:00Z');
const WINDOWS = { h6: 6 * H, h24: 24 * H };
/** `n` minutes before the cutoff. */
const ago = (n: number): number => CUT - n * M;

const job = (created: number, started: number | null, done: number | null, over = {}): Job => ({
	createdAt: created,
	startedAt: started,
	doneAt: done,
	conclusion: done === null ? null : 'success',
	...over
});
const run = (over: Partial<CiRun>): CiRun => ({
	id: 1,
	sha: 'a'.repeat(40),
	branch: 'issue-1',
	event: 'pull_request',
	createdAt: ago(100),
	doneAt: null,
	jobs: [],
	...over
});
/** A run whose `ci` and `visual` both finish at `done`. */
const tested = (sha: string, created: number, done: number, conclusion = 'success'): CiRun =>
	run({
		sha,
		createdAt: created,
		doneAt: done,
		jobs: [
			job(created, created, done, { check: 'ci', conclusion }),
			job(created, created, done, { check: 'visual' })
		]
	});
const ticket = (over: Partial<Ticket> = {}): Ticket => ({
	number: 1,
	createdAt: ago(300),
	closedAt: null,
	labels: [{ at: ago(300), name: 'task', on: true }],
	waitsOn: [],
	parked: false,
	prsAt: [],
	...over
});
const label = (at: number, name: string, on = true) => ({ at, name, on });
const pr = (over: Partial<PrFacts> = {}): PrFacts => ({
	number: 5,
	branch: 'issue-1',
	headSha: 'b'.repeat(40),
	createdAt: ago(200),
	mergedAt: null,
	closedAt: null,
	draft: false,
	labels: [],
	verdicts: [],
	passAt: null,
	needsReview: false,
	conflict: false,
	...over
});
const flow = (over: Partial<FlowInputs>): FlowInputs => ({
	runsFrom: ago(27 * 60),
	runs: [],
	tickets: [],
	blockers: {},
	prs: [],
	...over
});
const at = (over: Partial<FlowInputs>, live: LiveVisit[] = []) =>
	stages(flow(over), live, CUT, WINDOWS);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

describe('waiting for a builder', () => {
	it('runs from ready to the first claim; a renewed or second claim never moves it', () => {
		const s = at({
			tickets: [
				ticket({
					labels: [
						label(ago(300), 'task'),
						label(ago(200), 'in-progress'),
						label(ago(100), 'in-progress', false),
						label(ago(50), 'in-progress')
					]
				})
			]
		});
		expect(s.windows['h6']!.builderWait).toEqual({ p50: 100, p90: 100, n: 1, unknown: 0 });
	});

	it('a hold in the middle of the wait is its own number', () => {
		const labels = [
			label(ago(300), 'task'),
			label(ago(280), 'held'),
			label(ago(160), 'held', false),
			label(ago(150), 'in-progress')
		];
		const s = at({ tickets: [ticket({ labels })] }).windows['h6']!;
		expect(s.builderWait).toMatchObject({ p50: 10, n: 1 });
		expect(s.hold).toMatchObject({ p50: 120, n: 1 });
	});

	it('a ticket claimed while held never waited for a builder', () => {
		const labels = [
			label(ago(300), 'task'),
			label(ago(280), 'held'),
			label(ago(150), 'in-progress'),
			label(ago(150) + 2000, 'held', false)
		];
		expect(at({ tickets: [ticket({ labels })] }).windows['h6']!.builderWait.p50).toBe(0);
	});

	it('is ready only when every ticket it waits for closed', () => {
		const t = ticket({
			waitsOn: [
				{ number: 8, since: ago(300) },
				{ number: 9, since: ago(290) }
			],
			labels: [label(ago(300), 'task'), label(ago(100), 'in-progress')]
		});
		const s = at({ tickets: [t], blockers: { 8: ago(250), 9: ago(130) } }).windows['h6']!;
		expect(s.builderWait.p50).toBe(30);
		expect(s.afterTicket).toMatchObject({ n: 2, p90: 160 });
	});

	it('a blocker it could not read, or that closed after the claim, is unknown', () => {
		const t = ticket({
			waitsOn: [{ number: 8, since: ago(300) }],
			labels: [label(ago(300), 'task'), label(ago(100), 'in-progress')]
		});
		const unread = at({ tickets: [t] }).windows['h6']!.builderWait;
		expect(unread).toEqual({ p50: null, p90: null, n: 0, unknown: 1 });
		const late = at({ tickets: [t], blockers: { 8: ago(20) } }).windows['h6']!.builderWait;
		expect(late).toMatchObject({ n: 0, unknown: 1 });
	});

	it('counts who waits now, holds and dependencies apart', () => {
		const n = at({
			tickets: [
				ticket({ number: 1 }),
				ticket({ number: 2, labels: [label(ago(300), 'task'), label(ago(40), 'held')] }),
				ticket({ number: 3, waitsOn: [{ number: 9, since: ago(300) }] }),
				ticket({ number: 4, waitsOn: [{ number: 10, since: ago(300) }] }),
				ticket({ number: 5, parked: true }),
				ticket({ number: 6, closedAt: ago(5) }),
				ticket({ number: 7, labels: [label(ago(300), 'decision')] }),
				ticket({
					number: 8,
					labels: [
						label(ago(300), 'bug'),
						label(ago(200), 'in-progress'),
						label(ago(90), 'in-progress', false)
					]
				})
			],
			blockers: { 9: null }
		}).now;
		expect(n.builderWait).toEqual({ n: 1, oldest: 300, unknown: 1 });
		expect(n.hold).toMatchObject({ n: 1, oldest: 40 });
		expect(n.afterTicket).toMatchObject({ n: 1, oldest: 300 });
		expect(n.givenBack).toBe(1);
	});
});

describe('building', () => {
	it('runs from the first claim to the first PR after it, or is still going', () => {
		const labels = [label(ago(300), 'task'), label(ago(200), 'in-progress')];
		const s = at({
			tickets: [
				ticket({ number: 1, labels, prsAt: [ago(290), ago(140), ago(20)] }),
				ticket({ number: 2, labels })
			]
		});
		expect(s.windows['h6']!.building).toMatchObject({ p50: 60, n: 1 });
		expect(s.now.building).toEqual({ n: 1, oldest: 200, unknown: 0 });
	});
});

describe('test machines', () => {
	it('counts a queued job at its wait so far, by when it was created', () => {
		const s = at({
			runs: [
				run({
					jobs: [
						job(ago(30), ago(28), ago(10)),
						job(ago(20), null, null),
						job(ago(7 * 60), ago(7 * 60 - 60), ago(5 * 60))
					]
				})
			]
		});
		expect(s.windows['h6']!.machineWait).toEqual({
			p50: 2,
			p90: 20,
			n: 2,
			unknown: 0,
			queued: 1
		});
		expect(s.windows['h24']!.machineWait).toMatchObject({ n: 3, p90: 60 });
		expect(s.now.machineWait).toEqual({ n: 1, oldest: 20, unknown: 0 });
	});

	it('leaves out a job cancelled before it started, and times no cancelled run', () => {
		const s = at({
			runs: [
				run({
					jobs: [
						job(ago(30), null, ago(25), { conclusion: 'cancelled' }),
						job(ago(30), ago(29), ago(25), { conclusion: 'cancelled' }),
						job(ago(30), ago(29), ago(19))
					]
				})
			]
		}).windows['h6']!;
		expect(s.machineWait).toMatchObject({ n: 2, p90: 1, queued: 0 });
		expect(s.testsRunning).toMatchObject({ n: 1, p50: 10, cancelled: 1 });
	});

	it('shows how many ran and queued at once, now and at most', () => {
		const s = at({
			runs: [
				run({
					jobs: [
						job(ago(60), ago(50), ago(40)),
						job(ago(60), ago(45), ago(30)),
						job(ago(60), ago(40), null),
						job(ago(10), null, null)
					]
				})
			]
		});
		expect(s.windows['h6']!.peak).toEqual({ running: 2, queued: 3 });
		expect(s.now.testsRunning).toEqual({ n: 1, oldest: 40, unknown: 0 });
		expect(s.now.machineWait.n).toBe(1);
	});

	it('puts a run held back with no jobs on its own line', () => {
		const s = at({
			runs: [
				run({ id: 1, createdAt: ago(12) }),
				run({ id: 2, createdAt: ago(50), jobs: [job(ago(40), ago(40), ago(30))] }),
				run({ id: 3, createdAt: ago(60), doneAt: ago(55) })
			]
		});
		expect(s.now.heldRuns).toEqual({ n: 1, oldest: 12, unknown: 0 });
		expect(s.windows['h6']!.heldRuns).toMatchObject({ n: 1, p50: 10 });
		expect(s.windows['h6']!.machineWait.n).toBe(1);
	});

	it('a run whose jobs could not be read is unknown, not zero', () => {
		const s = at({ runs: [run({ jobs: null })] });
		expect(s.windows['h6']!.machineWait).toMatchObject({ n: 0, unknown: 1 });
		expect(s.windows['h6']!.testsRunning.unknown).toBe(1);
		expect(s.now.machineWait.unknown).toBe(1);
		expect(s.now.heldRuns.n).toBe(0);
	});
});

describe('reviews, fixes and merges', () => {
	it('two test runs on one PR: red to the new push, then green to merged', () => {
		const p = pr({ mergedAt: ago(10), closedAt: ago(10) });
		const s = at({
			prs: [p],
			runs: [tested(A, ago(200), ago(180), 'failure'), { ...tested(B, ago(150), ago(130)), id: 2 }]
		}).windows['h6']!;
		expect(s.fixing).toEqual({ p50: 30, p90: 30, n: 1, unknown: 0 });
		expect(s.mergeWait).toEqual({ p50: 120, p90: 120, n: 1, unknown: 0 });
	});

	it('a rerun that went green ended the trouble, so the next push fixed nothing', () => {
		const red = tested(A, ago(200), ago(180), 'failure');
		red.jobs!.push(job(ago(175), ago(175), ago(170), { check: 'ci' }));
		const s = at({ prs: [pr()], runs: [red, { ...tested(B, ago(150), ago(130)), id: 2 }] });
		expect(s.windows['h6']!.fixing.n).toBe(0);
	});

	it('a push that cancels its older run is not a fix', () => {
		const old = tested(A, ago(152), ago(149), 'failure');
		const s = at({ prs: [pr()], runs: [old, { ...tested(B, ago(150), ago(130)), id: 2 }] });
		expect(s.windows['h6']!.fixing).toMatchObject({ n: 0, unknown: 0 });
	});

	it('times the review from green, the fix from the verdict, the merge from the Pass', () => {
		const p = pr({
			mergedAt: ago(50),
			closedAt: ago(50),
			verdicts: [
				{ at: ago(160), sha7: 'aaaaaaa', verdict: 'changes' },
				{ at: ago(90), sha7: 'bbbbbbb', verdict: 'pass' }
			]
		});
		const s = at({
			prs: [p],
			runs: [tested(A, ago(200), ago(180)), { ...tested(B, ago(140), ago(120)), id: 2 }]
		}).windows['h6']!;
		expect(s.reviewWait).toEqual({ p50: 20, p90: 30, n: 2, unknown: 0 });
		expect(s.fixing.p50).toBe(20);
		expect(s.mergeWait.p50).toBe(40);
	});

	it('a merge whose green, or whose carried Pass, was not seen is unknown', () => {
		const merged = { mergedAt: ago(50), closedAt: ago(50) };
		const unseen = at({ prs: [pr(merged)] }).windows['h6']!.mergeWait;
		expect(unseen).toEqual({ p50: null, p90: null, n: 0, unknown: 1 });
		const verdicts = [{ at: ago(160), sha7: 'aaaaaaa', verdict: 'pass' as const }];
		const runs = [tested(B, ago(140), ago(120))];
		const lost = at({ runs, prs: [pr({ ...merged, verdicts })] }).windows['h6']!.mergeWait;
		expect(lost.unknown).toBe(1);
		const carried = at({ runs, prs: [pr({ ...merged, verdicts, passAt: ago(110) })] });
		expect(carried.windows['h6']!.mergeWait).toMatchObject({ p50: 60, n: 1, unknown: 0 });
	});

	it('places each open PR in one step now', () => {
		const sha = (c: string) => c.repeat(40);
		const open = (number: number, c: string, over: Partial<PrFacts> = {}) =>
			pr({ number, branch: `issue-${number}`, headSha: sha(c), ...over });
		const green = (n: number, c: string) => ({
			...tested(sha(c), ago(100), ago(80)),
			id: n,
			branch: `issue-${n}`
		});
		const n = at({
			prs: [
				open(1, '1', { needsReview: true }),
				open(2, '2'),
				open(3, '3'),
				open(4, '4', { conflict: true }),
				open(5, '5', { needsReview: null }),
				open(6, '6', { labels: [label(ago(90), 'held')] }),
				open(7, '7'),
				open(8, '8', { verdicts: [{ at: ago(60), sha7: '8888888', verdict: 'changes' }] })
			],
			runs: [
				green(1, '1'),
				green(2, '2'),
				{ ...tested(sha('3'), ago(100), ago(70), 'failure'), id: 3, branch: 'issue-3' },
				green(4, '4'),
				green(5, '5'),
				green(6, '6'),
				green(8, '8')
			]
		}).now;
		expect(n.reviewWait).toMatchObject({ n: 1, oldest: 80 });
		expect(n.mergeWait).toMatchObject({ n: 1, oldest: 80 });
		expect(n.fixing).toEqual({ n: 2, oldest: 70, unknown: 1 });
		expect(n.prsUnplaced).toBe(2);
	});

	it('a push whose earlier heads were not read is an unknown fix', () => {
		const p = pr({ createdAt: ago(40 * 60) });
		const s = at({ prs: [p], runs: [tested(B, ago(150), ago(130))] });
		expect(s.windows['h6']!.fixing).toMatchObject({ n: 0, unknown: 1 });
	});
});

describe('waiting to go live', () => {
	it('knows the night pause, 22:00 to 06:00 Pacific', () => {
		const t = (s: string) => Date.parse(s);
		expect(nightMs(t('2026-12-17T05:30Z'), t('2026-12-17T07:15Z'))).toBe(75 * M);
		expect(nightMs(t('2026-12-17T05:00Z'), t('2026-12-17T15:00Z'))).toBe(8 * H);
		expect(nightMs(t('2026-07-17T04:00Z'), t('2026-07-17T14:00Z'))).toBe(8 * H);
	});

	it('shows the pause apart from the wait', () => {
		// The cutoff is 12:00 Pacific; the pause ended 6 h before it.
		const s = at({}, [
			{ mergedAt: ago(7 * 60), live: ago(330) },
			{ mergedAt: ago(20), live: null }
		]);
		expect(s.windows['h6']!.liveWait).toEqual({
			p50: 30,
			p90: 30,
			n: 1,
			unknown: 0,
			night: { p50: 60, p90: 60 }
		});
		expect(s.now.liveWait).toEqual({ n: 1, oldest: 20, unknown: 0, oldestNight: 0 });
	});
});

it('nothing at or after the cutoff counts, and order does not matter', () => {
	const input = flow({
		runs: [
			tested(A, ago(200), ago(180), 'failure'),
			{ ...tested(B, ago(150), ago(130)), id: 2 },
			run({ id: 3, createdAt: CUT, jobs: [job(CUT, CUT, null)] })
		],
		tickets: [ticket({ labels: [label(ago(300), 'task'), label(CUT, 'in-progress')] })],
		prs: [pr({ mergedAt: CUT + H, closedAt: CUT + H })]
	});
	const s = stages(input, [], CUT, WINDOWS);
	expect(s.now.builderWait.n).toBe(1);
	expect(s.now.mergeWait.n).toBe(1);
	expect(s.now.testsRunning.n).toBe(0);
	const again = structuredClone(input);
	again.runs.reverse();
	again.runs.forEach((r) => r.jobs?.reverse());
	expect(JSON.stringify(stages(again, [], CUT, WINDOWS))).toBe(JSON.stringify(s));
});
