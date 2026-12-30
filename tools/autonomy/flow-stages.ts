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

export function stages(
	_flow: FlowInputs,
	_live: LiveVisit[],
	_cutoff: number,
	_windows: Record<string, number>
): Stages {
	const none = (): StepWindow => ({ p50: null, p90: null, n: 0, unknown: 0 });
	const windows: Stages['windows'] = {};
	for (const key of Object.keys(_windows)) {
		windows[key] = {
			...(Object.fromEntries(STEPS.map((s) => [s, none()])) as Record<Step, StepWindow>),
			machineWait: { ...none(), queued: 0 },
			testsRunning: { ...none(), cancelled: 0 },
			liveWait: { ...none(), night: { p50: null, p90: null } },
			peak: { running: 0, queued: 0 }
		};
	}
	const now = Object.fromEntries(
		STEPS.map((s) => [s, { n: 0, oldest: null, unknown: 0 }])
	) as unknown as Stages['now'];
	return { unit: 'minutes', windows, now };
}
