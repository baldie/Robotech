// The wait at each step from ticket to live game (#3860), for `flow:metrics`.
// Pure: plain records in (flow-reads.ts reads them), one plain block out.
//
// All times are minutes. A finished visit counts in the window it *ended* in;
// a test machine wait counts in the window its job was *created* in, as Keel's
// hand counts did. `now` is at the cutoff. Whatever GitHub did not show is
// counted under `unknown`, never estimated.
//
//   builderWait  ready → first claim. Ready is the latest of: opened, `held`
//                (or `decision`) removed, every ticket it waits for closed.
//   building     first claim → the first linked PR opened after it.
//   machineWait  job created → started. A job still queued counts at its wait
//                so far (`queued` says how many). Skipped jobs and jobs
//                cancelled before they started are left out.
//   testsRunning job started → finished, whatever the result; jobs cancelled
//                part way are counted apart (`cancelled`).
//   reviewWait   tests green → first verdict on that head; 0 if it came sooner.
//   fixing       first failed job or changes requested → next push. A push is
//                seen as its first CI run; a conflict has no start time, so it
//                is `unknown`.
//   mergeWait    tests green and any review passed → merged. PR holds are out.
//   liveWait     merged → verified live, without the night pause (`night`).
//   hold         `held` put on → taken off (tickets).
//   afterTicket  told to wait for another ticket → that ticket closed.
//   heldRuns     run created → its first job, when an earlier run on the same
//                branch held it back: such a run has no jobs to time yet.
import { isQuietHour, pacificHour } from '../release/quiet-hours.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** A run normally lists its jobs within seconds; later than this, it was held back. */
export const HELD_RUN_MS = 30_000;

export interface Job {
	createdAt: number;
	/** Null while queued, and for a job cancelled before it started. */
	startedAt: number | null;
	doneAt: number | null;
	/** Null while unfinished. */
	conclusion: string | null;
	/** The required check this job is, if it is one. */
	check?: 'ci' | 'visual';
}

export interface CiRun {
	id: number;
	sha: string;
	branch: string;
	event: string;
	createdAt: number;
	/** When the whole run ended; null while it is pending or running. */
	doneAt: number | null;
	/** Null when the read failed. Skipped jobs are already left out. */
	jobs: Job[] | null;
}

export interface LabelEvent {
	at: number;
	name: string;
	on: boolean;
}

export interface Ticket {
	number: number;
	createdAt: number;
	closedAt: number | null;
	labels: LabelEvent[];
	/** "after #N" in trusted text, and when it was said. */
	waitsOn: { number: number; since: number }[];
	/** Its text says `backlog` or "don't start". */
	parked: boolean;
	/** When each linked PR was opened. */
	prsAt: number[];
}

export interface PrFacts {
	number: number;
	branch: string;
	headSha: string;
	createdAt: number;
	mergedAt: number | null;
	closedAt: number | null;
	draft: boolean;
	labels: LabelEvent[];
	verdicts: { at: number; sha7: string; verdict: 'pass' | 'changes' }[];
	/** When a Pass was recorded on the head as a status (a carried one has no comment). */
	passAt: number | null;
	/** Open PRs only; null when unread. */
	needsReview: boolean | null;
	/** GitHub says it conflicts with main; open PRs only. */
	conflict: boolean;
}

export interface FlowInputs {
	/** Test runs created before this are not all read. */
	runsFrom: number;
	runs: CiRun[];
	tickets: Ticket[];
	/** Tickets waited for: when each closed, null while open; absent when unread. */
	blockers: Record<string, number | null>;
	prs: PrFacts[];
}

/** A merge and when it went live, from the release half of the snapshot. */
export interface LiveVisit {
	mergedAt: number;
	live: number | null;
}

export interface StepWindow {
	p50: number | null;
	p90: number | null;
	n: number;
	unknown: number;
}
export interface StepNow {
	n: number;
	oldest: number | null;
	unknown: number;
}
export const STEPS = [
	'builderWait',
	'building',
	'machineWait',
	'testsRunning',
	'reviewWait',
	'fixing',
	'mergeWait',
	'liveWait',
	'hold',
	'afterTicket',
	'heldRuns'
] as const;
export type Step = (typeof STEPS)[number];

export interface StageWindow extends Record<Step, StepWindow> {
	machineWait: StepWindow & { queued: number };
	testsRunning: StepWindow & { cancelled: number };
	liveWait: StepWindow & { night: { p50: number | null; p90: number | null } };
	/** The most test jobs running, and queued, at one moment of the window. */
	peak: { running: number; queued: number };
}
export interface Stages {
	unit: 'minutes';
	windows: Record<string, StageWindow>;
	now: Record<Step, StepNow> & {
		liveWait: StepNow & { oldestNight: number | null };
		/** Tickets claimed once, given back with no PR, and unclaimed now. */
		givenBack: number;
		/** Open PRs whose step could not be told. */
		prsUnplaced: number;
	};
}

/** Nearest-rank percentile; null for no samples. */
export function percentile(values: number[], p: number): number | null {
	if (values.length === 0) return null;
	const s = [...values].sort((a, b) => a - b);
	const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
	return s[i] ?? null;
}

/** How much of `[from, to)` falls in the night pause, when nothing is deployed. */
export function nightMs(from: number, to: number): number {
	let total = 0;
	for (let t = from; t < to;) {
		// Pacific hours start on UTC hours, summer and winter.
		const next = Math.min(to, (Math.floor(t / HOUR) + 1) * HOUR);
		if (isQuietHour(pacificHour(new Date(t)))) total += next - t;
		t = next;
	}
	return total;
}

interface Visit {
	from: number;
	to: number;
}
/** One step's evidence, before it is cut into windows. */
class Evidence {
	readonly done: Visit[] = [];
	/** When each visit that could not be timed ended. */
	readonly lost: number[] = [];
	readonly open: number[] = [];
	openUnknown = 0;

	constructor(
		readonly cutoff: number,
		readonly within: (t: number, length: number) => boolean
	) {}
	window(length: number, endOf: (v: Visit) => number = (v) => v.to): StepWindow {
		return {
			...spread(this.done.filter((v) => this.within(endOf(v), length)).map((v) => v.to - v.from)),
			unknown: this.lost.filter((t) => this.within(t, length)).length
		};
	}
	now(): StepNow {
		return {
			n: this.open.length,
			oldest: this.open.length ? minutes(this.cutoff - Math.min(...this.open)) : null,
			unknown: this.openUnknown
		};
	}
}

const minutes = (ms: number): number => Math.round(ms / (MINUTE / 10)) / 10;
const minutesOrNull = (ms: number | null): number | null => (ms === null ? null : minutes(ms));
const spread = (ms: number[]): { p50: number | null; p90: number | null; n: number } => ({
	p50: minutesOrNull(percentile(ms, 50)),
	p90: minutesOrNull(percentile(ms, 90)),
	n: ms.length
});

/** When a label was on, oldest first; `to` is null while it still is. */
function labelled(events: LabelEvent[], name: string): { from: number; to: number | null }[] {
	const out: { from: number; to: number | null }[] = [];
	for (const e of events.filter((e) => e.name === name).sort((a, b) => a.at - b.at)) {
		const last = out.at(-1);
		if (e.on && (!last || last.to !== null)) out.push({ from: e.at, to: null });
		else if (!e.on && last && last.to === null) last.to = e.at;
	}
	return out;
}

/** What one pushed head's tests said, and when. */
interface Head {
	sha: string;
	/** Its first CI run, seconds after the push. */
	at: number;
	/** Every time it turned red, and green again if it did. */
	red: { from: number; to: number | null }[];
	/** When `ci` and `visual` were both green; null if they are not. */
	green: number | null;
	unread: boolean;
}

/** The heads of a PR in push order. Only jobs finished before the cutoff speak. */
function headsOf(pr: PrFacts, runs: CiRun[], cutoff: number): Head[] {
	const bySha = new Map<string, CiRun[]>();
	for (const r of runs) {
		// The branch name may be used again by a later PR.
		if (r.event !== 'pull_request' || r.createdAt >= cutoff) continue;
		if (r.createdAt < pr.createdAt - MINUTE || r.createdAt > (pr.closedAt ?? cutoff)) continue;
		bySha.set(r.sha, [...(bySha.get(r.sha) ?? []), r]);
	}
	const heads = [...bySha].map(([sha, own]): Head => {
		const done = own
			.flatMap((r) => r.jobs ?? [])
			.filter((j) => j.doneAt !== null && j.doneAt < cutoff)
			.sort((a, b) => a.doneAt! - b.doneAt!);
		const latest: Partial<Record<'ci' | 'visual', boolean>> = {};
		const red: Head['red'] = [];
		let green: number | null = null;
		for (const j of done) {
			const failed = j.conclusion === 'failure' || j.conclusion === 'timed_out';
			if (j.check) latest[j.check] = j.conclusion === 'success';
			if (failed) {
				green = null;
				if (!red.length || red.at(-1)!.to !== null) red.push({ from: j.doneAt!, to: null });
			} else if (j.check && latest.ci && latest.visual && green === null) {
				green = j.doneAt;
				if (red.length) red.at(-1)!.to ??= j.doneAt;
			}
		}
		return {
			sha,
			at: Math.min(...own.map((r) => r.createdAt)),
			red,
			green,
			unread: own.some((r) => r.jobs === null)
		};
	});
	return heads.sort((a, b) => a.at - b.at || a.sha.localeCompare(b.sha));
}

/** The most intervals open at one moment of `[from, to)`. */
function peak(visits: Visit[], from: number, to: number): number {
	const edges = visits
		.filter((v) => v.from < to && v.to > from && v.to > v.from)
		.flatMap((v) => [
			{ t: Math.max(v.from, from), d: 1 },
			{ t: v.to, d: -1 }
		])
		.sort((a, b) => a.t - b.t || a.d - b.d);
	let open = 0;
	let most = 0;
	for (const e of edges) most = Math.max(most, (open += e.d));
	return most;
}

/**
 * Every step for every window, and who is waiting at the cutoff. `windows`
 * gives each window's length; windows are half-open, `[cutoff − length, cutoff)`.
 */
export function stages(
	flow: FlowInputs,
	live: LiveVisit[],
	cutoff: number,
	windows: Record<string, number>
): Stages {
	const within = (t: number, length: number): boolean => t < cutoff && t >= cutoff - length;
	const past = (t: number | null): t is number => t !== null && t < cutoff;
	const step = Object.fromEntries(
		STEPS.map((s) => [s, new Evidence(cutoff, within)])
	) as unknown as Record<Step, Evidence>;

	// --- Tickets: hold, dependency, builder wait, building ---
	let givenBack = 0;
	for (const t of flow.tickets) {
		if (t.createdAt >= cutoff) continue;
		const events = t.labels.filter((e) => e.at < cutoff);
		const on = (name: string): boolean => labelled(events, name).at(-1)?.to === null;
		const open = !past(t.closedAt);
		const claims = labelled(events, 'in-progress');
		const claim = claims[0]?.from ?? null;
		const end = claim ?? cutoff;
		const work = open && (on('task') || on('bug')) && !on('repro-failed') && !t.parked;

		for (const h of labelled(events, 'held')) {
			if (h.to !== null) step.hold.done.push({ from: h.from, to: h.to });
			else if (open) step.hold.open.push(h.from);
		}

		let ready = t.createdAt;
		let unknown = false;
		let blocked: number | null = null;
		for (const name of ['held', 'decision']) {
			for (const h of labelled(events, name)) {
				// Claimed while held: the claim is what ended the hold, so no wait.
				if (h.from < end) ready = Math.max(ready, Math.min(h.to ?? end, end));
			}
		}
		for (const w of t.waitsOn) {
			if (w.number === t.number || w.since >= end) continue;
			const closed = flow.blockers[w.number];
			if (closed === undefined) unknown = true;
			else if (past(closed)) {
				if (closed <= w.since) continue;
				step.afterTicket.done.push({ from: w.since, to: closed });
				// Claimed with the blocker still open: when it became ready cannot be told.
				if (closed > end) unknown = true;
				else ready = Math.max(ready, closed);
			} else {
				if (claim !== null) unknown = true;
				blocked = Math.min(blocked ?? w.since, w.since);
			}
		}

		if (claim !== null) {
			if (unknown) step.builderWait.lost.push(claim);
			else step.builderWait.done.push({ from: ready, to: claim });
			const opened = t.prsAt.filter((p) => p >= claim && p < cutoff);
			if (opened.length) step.building.done.push({ from: claim, to: Math.min(...opened) });
			else if (open && on('in-progress')) step.building.open.push(claim);
			else if (work && !on('held')) givenBack++;
		} else if (work && !on('held') && !on('decision')) {
			if (blocked !== null) step.afterTicket.open.push(blocked);
			else if (unknown) step.builderWait.openUnknown++;
			else step.builderWait.open.push(ready);
		}
	}

	// --- Test machines ---
	const waits: (Visit & { queued: boolean })[] = [];
	const cancelled: number[] = [];
	const spans: Visit[] = [];
	for (const r of flow.runs) {
		if (r.createdAt >= cutoff) continue;
		if (r.jobs === null) {
			step.machineWait.lost.push(r.createdAt);
			step.testsRunning.lost.push(r.doneAt ?? r.createdAt);
			if (!past(r.doneAt)) {
				step.machineWait.openUnknown++;
				step.testsRunning.openUnknown++;
			}
			continue;
		}
		const jobs = r.jobs.filter((j) => j.createdAt < cutoff);
		const first = jobs.length ? Math.min(...jobs.map((j) => j.createdAt)) : null;
		if (first === null) {
			if (!past(r.doneAt)) step.heldRuns.open.push(r.createdAt);
		} else if (first - r.createdAt >= HELD_RUN_MS) {
			step.heldRuns.done.push({ from: r.createdAt, to: first });
		}
		for (const j of jobs) {
			// Cancelled before it started: it waited for nothing.
			if (j.startedAt === null && j.doneAt !== null) continue;
			const started = past(j.startedAt) ? j.startedAt : null;
			waits.push({ from: j.createdAt, to: started ?? cutoff, queued: started === null });
			if (started === null) {
				step.machineWait.open.push(j.createdAt);
				continue;
			}
			const done = past(j.doneAt) ? j.doneAt : null;
			spans.push({ from: started, to: done ?? cutoff });
			if (done === null) step.testsRunning.open.push(started);
			else if (j.conclusion === 'cancelled') cancelled.push(done);
			else step.testsRunning.done.push({ from: started, to: done });
		}
	}
	step.machineWait.done.push(...waits);

	// --- PRs: review, fixing, merge ---
	let prsUnplaced = 0;
	const byBranch = new Map<string, CiRun[]>();
	for (const r of flow.runs) byBranch.set(r.branch, [...(byBranch.get(r.branch) ?? []), r]);
	for (const p of flow.prs) {
		if (p.createdAt >= cutoff) continue;
		const heads = headsOf(p, byBranch.get(p.branch) ?? [], cutoff);
		const verdicts = p.verdicts.filter((v) => v.at < cutoff).sort((a, b) => a.at - b.at);
		const on = (sha: string) => verdicts.filter((v) => sha.startsWith(v.sha7));
		/** When this head started to need a fix, if it still did at `t`. */
		const trouble = (h: Head, t: number): number | null => {
			const red = h.red.find((r) => r.from < t && (r.to === null || r.to > t));
			const said = on(h.sha).filter((v) => v.at < t);
			// The first of the last unbroken row of change requests.
			const pass = said.map((v) => v.verdict).lastIndexOf('pass');
			const since = [red?.from, said[pass + 1]?.at].filter((x) => x !== undefined);
			return since.length ? Math.min(...since) : null;
		};

		// Heads pushed before the runs we read: the first one seen may have been a fix.
		if (heads[0] && p.createdAt < flow.runsFrom && !on(heads[0].sha).length) {
			step.fixing.lost.push(heads[0].at);
		}
		heads.forEach((h, i) => {
			const next = heads[i + 1];
			if (!next) return;
			const since = trouble(h, next.at);
			if (since !== null) step.fixing.done.push({ from: since, to: next.at });
			else if (h.unread) step.fixing.lost.push(next.at);
		});

		const shas = new Set(verdicts.map((v) => v.sha7));
		for (const sha7 of shas) {
			const at = verdicts.find((v) => v.sha7 === sha7)!.at;
			const h = heads.find((h) => h.sha.startsWith(sha7));
			if (!h || h.unread) step.reviewWait.lost.push(at);
			else if (h.green !== null) {
				step.reviewWait.done.push({ from: Math.min(h.green, at), to: at });
			}
		}

		const held = labelled(
			p.labels.filter((e) => e.at < cutoff),
			'held'
		);
		const unheld = Math.max(p.createdAt, ...held.map((h) => h.to ?? 0));
		const head = heads.find((h) => h.sha === p.headSha);
		const passed = p.passAt !== null && p.passAt < cutoff ? p.passAt : null;
		const pass = head
			? (on(head.sha)
					.filter((v) => v.verdict === 'pass')
					.at(-1)?.at ?? passed)
			: passed;
		if (past(p.mergedAt)) {
			const green = head?.unread ? null : (head?.green ?? null);
			const from = green === null ? null : Math.max(green, pass ?? 0, unheld);
			if (from === null || (verdicts.length && pass === null) || from > p.mergedAt) {
				step.mergeWait.lost.push(p.mergedAt);
			} else step.mergeWait.done.push({ from, to: p.mergedAt });
			continue;
		}
		if (past(p.closedAt) || p.draft || held.at(-1)?.to === null) continue;
		const last = heads.at(-1);
		// The head GitHub gives now may be newer than a past cutoff: use the last one before it.
		const headNow =
			head ?? (flow.runs.some((r) => r.sha === p.headSha && r.createdAt >= cutoff) ? last : null);
		const since = headNow ? trouble(headNow, cutoff) : null;
		if (since !== null) step.fixing.open.push(since);
		else if (p.conflict) step.fixing.openUnknown++;
		else if (!headNow || headNow.unread) prsUnplaced++;
		else if (headNow.green === null)
			continue; // Its tests are running: counted by job.
		else if (pass !== null || p.needsReview === false) {
			step.mergeWait.open.push(Math.max(headNow.green, pass ?? 0, unheld));
		} else if (p.needsReview === null) prsUnplaced++;
		else step.reviewWait.open.push(headNow.green);
	}

	// --- Going live ---
	const nights: { live: number; ms: number }[] = [];
	const waiting: { ms: number; night: number }[] = [];
	for (const v of live) {
		if (v.mergedAt >= cutoff) continue;
		const to = v.live !== null && v.live < cutoff ? v.live : null;
		const night = nightMs(v.mergedAt, to ?? cutoff);
		if (to === null) waiting.push({ ms: cutoff - v.mergedAt - night, night });
		else {
			nights.push({ live: to, ms: night });
			step.liveWait.done.push({ from: v.mergedAt + night, to });
		}
	}
	const oldest = waiting.sort((a, b) => b.ms + b.night - (a.ms + a.night))[0];

	const out: Stages['windows'] = {};
	for (const [key, length] of Object.entries(windows)) {
		const plain = Object.fromEntries(STEPS.map((s) => [s, step[s].window(length)])) as Record<
			Step,
			StepWindow
		>;
		const { p50, p90 } = spread(nights.filter((n) => within(n.live, length)).map((n) => n.ms));
		out[key] = {
			...plain,
			machineWait: {
				...step.machineWait.window(length, (v) => v.from),
				queued: waits.filter((w) => w.queued && within(w.from, length)).length
			},
			testsRunning: {
				...plain.testsRunning,
				cancelled: cancelled.filter((t) => within(t, length)).length
			},
			liveWait: { ...plain.liveWait, night: { p50, p90 } },
			peak: {
				running: peak(spans, cutoff - length, cutoff),
				queued: peak(waits, cutoff - length, cutoff)
			}
		};
	}
	const now = Object.fromEntries(STEPS.map((s) => [s, step[s].now()])) as Record<Step, StepNow>;
	return {
		unit: 'minutes',
		windows: out,
		now: {
			...now,
			liveWait: {
				n: waiting.length,
				oldest: oldest ? minutes(oldest.ms) : null,
				unknown: 0,
				oldestNight: oldest ? minutes(oldest.night) : null
			},
			givenBack,
			prsUnplaced
		}
	};
}
