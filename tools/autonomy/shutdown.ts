// The 14-day silence timer and Keel's shutdown (#2794). David, 2026-12-23: "At
// 14 days Keel shuts down the factory". This file is the rules: `now` is always
// an argument, so tests run on a fake clock, and only the readers at the end
// touch GitHub. factory.ts is the command line.
//
// Everything lives on the control thread (#43), beside David's own `pause` and
// `resume`, so there is one place to look and nothing else to keep in step:
//
//   <!-- factory-timer {"startedAt":"…"} -->        one comment, edited in place
//   <!-- factory-reminder {"day":7,"timer":"…"} --> Scout's tries to reach David
//   <!-- factory-contact -->                        David spoke in chat (GitHub cannot see it)
//   <!-- factory-shutdown -->                       Keel stopped the factory
//
// A tag counts only at the very start of a comment by a trusted author. The
// shutdown tag needs no readable JSON: it stops work until David's `resume`.
//
// Runs with plain Node 26 (nudge.ts imports it in GitHub Actions): erasable
// TypeScript only, and no imports but sibling `.ts` files.
import {
	agentMarkerIn,
	DAVID_ID,
	isDavidsOwnWords,
	type AuthoredComment
} from './agent-comment.ts';
import { TRUSTED_AUTHORS, type RestApi } from './status.ts';

/** The closed control thread. */
export const CONTROL_ISSUE = 43;
export const SHUTDOWN_DAYS = 14;
/** The days Scout tries to reach David. */
export const REMINDER_DAYS = [7, 13] as const;
export type ReminderDay = (typeof REMINDER_DAYS)[number];
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Never shut down sooner than this after the last warning, however late that was. */
export const WARNING_MS = DAY;
/** How long Scout has to send a due reminder before Keel sends it. */
export const SCOUT_HOURS = 12;

export interface ControlComment extends AuthoredComment {
	author: string;
	/** ISO time it was posted. */
	at: string;
}

// --- Is work stopped? -----------------------------------------------------------

export interface Stop {
	kind: 'paused' | 'shutdown';
	at: string;
}

const isShutdown = (c: ControlComment) =>
	TRUSTED_AUTHORS.includes(c.author) && c.body.startsWith('<!-- factory-shutdown');

/**
 * What stops new work now, from the control thread oldest first: David's own
 * `pause`, or Keel's shutdown. Only David's own `resume` lifts either one. A
 * `pause` after a shutdown leaves it a shutdown, which stops more.
 */
export function factoryStop(comments: readonly ControlComment[]): Stop | null {
	let stop: Stop | null = null;
	for (const c of comments) {
		if (isShutdown(c)) stop = { kind: 'shutdown', at: c.at };
		else if (/^(pause|resume)$/i.test(c.body.trim()) && isDavidsOwnWords(c)) {
			if (c.body.trim().toLowerCase() === 'resume') stop = null;
			else stop ??= { kind: 'paused', at: c.at };
		}
	}
	return stop;
}

/** The line every stopped run prints. */
export const shutdownLine = (stop: Stop) =>
	`factory shut down ${stop.at}, after ${SHUTDOWN_DAYS} days without David; only his \`resume\` on #${CONTROL_ISSUE} restarts it`;

// --- The timer's record -----------------------------------------------------------

export interface Timer {
	/** When the silence began, or null when no timer runs. */
	startedAt: string | null;
	/** Reminders sent for this timer. */
	reminders: { day: ReminderDay; at: string }[];
}

const TAG = /^<!-- factory-(timer|reminder)\b(.*)$/m;

/**
 * Reads the timer off the control thread. Throws when a record is there but
 * cannot be read: the caller then shuts nothing down and says so.
 */
export function readTimer(comments: readonly ControlComment[]): Timer {
	let startedAt: string | null = null;
	const sent: { day: ReminderDay; at: string; timer: string }[] = [];
	for (const c of comments) {
		if (!TRUSTED_AUTHORS.includes(c.author) || !/^<!-- factory-(timer|reminder)\b/.test(c.body)) {
			continue;
		}
		const m = TAG.exec(c.body)!;
		const bad = () => new Error(`unreadable ${m[1]} record on #${CONTROL_ISSUE}, posted ${c.at}`);
		let data: { startedAt?: unknown; day?: unknown; timer?: unknown };
		try {
			data = JSON.parse(m[2]!.replace(/-->\s*$/, '')) as typeof data;
		} catch {
			throw bad();
		}
		const time = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
		if (m[1] === 'timer') {
			if (data?.startedAt !== null && !time(data?.startedAt)) throw bad();
			startedAt = data.startedAt;
		} else {
			const day = REMINDER_DAYS.find((d) => d === data?.day);
			if (day === undefined || !time(data.timer) || !time(c.at)) throw bad();
			sent.push({ day, at: c.at, timer: data.timer });
		}
	}
	return {
		startedAt,
		reminders: sent.filter((r) => r.timer === startedAt).map(({ day, at }) => ({ day, at }))
	};
}

// --- Contact ---------------------------------------------------------------------

/** Ids alone (`PR #12`, `Closes #12`) do not make David's comment an agent's. */
const REFERENCES = /\b(?:PR|Closes) #/gi;

/**
 * David wrote this himself. Looser than `isDavidsOwnWords`, which also refuses
 * a comment naming a PR: missing his words here would end in a shutdown.
 */
export function isContact(c: AuthoredComment): boolean {
	return (
		String(c.userId) === String(DAVID_ID) &&
		!c.viaApp &&
		agentMarkerIn(c.body.replace(REFERENCES, '')) === null
	);
}

/** The newest chat contact an agent recorded, or null. */
export function recordedContact(comments: readonly ControlComment[]): string | null {
	return latest(
		comments
			.filter(
				(c) => TRUSTED_AUTHORS.includes(c.author) && c.body.startsWith('<!-- factory-contact -->')
			)
			.map((c) => c.at)
	);
}

/** The newest of some ISO times. */
export function latest(times: readonly (string | null)[]): string | null {
	return times.reduce(
		(a, b) => (b !== null && (a === null || Date.parse(b) > Date.parse(a)) ? b : a),
		null
	);
}

// --- Whose ticket -----------------------------------------------------------------

/** Whether Keel or Mach opened a ticket for themselves: the last signature in its body is theirs. */
export function isCrewOwn(body: string): boolean {
	const signed = [...body.matchAll(/^[ \t]*[-–—][ \t]*posted by (\w+)\b.*#1064\)[ \t]*$/gim)];
	return /^(keel|mach)$/i.test(signed.at(-1)?.[1] ?? '');
}

// --- What to do now ------------------------------------------------------------------

export type Decision =
	| { act: 'none'; why: string }
	| { act: 'start'; at: string; why: string }
	| { act: 'cancel'; why: string }
	| { act: 'remind'; day: ReminderDay; late: boolean; shutdownAt: string }
	| { act: 'shutdown'; why: string };

const iso = (ms: number) => new Date(ms).toISOString();

/** When the shutdown falls: day 14, but never within WARNING_MS of the last warning. */
export function shutdownAt(timer: Timer, now: Date): string | null {
	if (timer.startedAt === null) return null;
	const warned = timer.reminders.find((r) => r.day === 13);
	const day14 = Date.parse(timer.startedAt) + SHUTDOWN_DAYS * DAY;
	const day13 = Date.parse(timer.startedAt) + 13 * DAY;
	const warnedAt = warned ? Date.parse(warned.at) : Math.max(day13, now.getTime());
	return iso(Math.max(day14, warnedAt + WARNING_MS));
}

/** The one step due now. Pure: the caller writes it. */
export function decide(input: {
	stop: Stop | null;
	timer: Timer;
	/** Non-bug tickets an agent could start now, without Keel's and Mach's own. */
	backlog: readonly number[];
	/**
	 * Non-bug tickets under a live claim, without Keel's and Mach's own, and
	 * when each claim began. One begun after the timer did cancels it: it was
	 * freed and claimed between two ticks, so `backlog` never showed it (#3149).
	 */
	claimed?: readonly { number: number; since: string | null }[];
	/** David's newest contact, from GitHub or recorded from chat. */
	contactAt: string | null;
	now: Date;
}): Decision {
	const { stop, timer, backlog, contactAt, now } = input;
	const claimed = input.claimed ?? [];
	if (stop?.kind === 'shutdown') return { act: 'none', why: shutdownLine(stop) };
	const start = timer.startedAt;
	if (backlog.length > 0) {
		const why = `work is left to start: ${backlog.map((n) => `#${n}`).join(', ')}`;
		return start === null ? { act: 'none', why } : { act: 'cancel', why };
	}
	const since = (c: { since: string | null }) =>
		start !== null && c.since !== null && Date.parse(c.since) > Date.parse(start);
	const taken = claimed.filter(since);
	if (taken.length > 0) {
		return {
			act: 'cancel',
			why: `work was claimed since the timer started: ${taken.map((c) => `#${c.number}`).join(', ')}`
		};
	}
	if (start === null) {
		return { act: 'start', at: now.toISOString(), why: 'no non-bug work is left to start' };
	}
	if (contactAt !== null && Date.parse(contactAt) > Date.parse(start)) {
		return {
			act: 'start',
			at: contactAt,
			why: `David was in touch ${contactAt}: that timer is cancelled, and a new 14 days run from then`
		};
	}
	const age = now.getTime() - Date.parse(start);
	const due = shutdownAt(timer, now)!;
	const sent = (d: ReminderDay) => timer.reminders.some((r) => r.day === d);
	// Past day 13 the last warning is the one that matters: skip a missed day 7.
	const day = age >= 13 * DAY ? 13 : 7;
	if (age >= day * DAY && !sent(day)) {
		return { act: 'remind', day, late: age >= day * DAY + SCOUT_HOURS * HOUR, shutdownAt: due };
	}
	if (now.getTime() >= Date.parse(due)) {
		return { act: 'shutdown', why: `no contact from David since ${start}` };
	}
	return { act: 'none', why: `timer running since ${start}; shutdown due ${due}` };
}

// --- The comments ------------------------------------------------------------------

/** `Sat, Jan 9, 2:00 PM Pacific`: David reads these on his phone. */
export function pacific(at: string): string {
	const text = new Intl.DateTimeFormat('en-US', {
		timeZone: 'America/Los_Angeles',
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	}).format(new Date(at));
	return `${text} Pacific`;
}

/** When the shutdown happens and how to stop it: every try to reach David says both. */
export const warning = (at: string) =>
	`@baldie The crew has run out of approved work and has not heard from you. **It shuts itself down ${pacific(at)}.** ` +
	'To stop that, comment anything here, answer any card, or message an agent in chat. The game stays online either way.';

export function timerBody(startedAt: string | null, why: string): string {
	return [
		`<!-- factory-timer ${JSON.stringify({ startedAt })} -->`,
		startedAt === null
			? `**Silence timer: off.** ${why}`
			: `**Silence timer: running since ${pacific(startedAt)}.** ${why}`,
		'',
		'_Kept by `npm run factory` (#2794), edited in place. Do not hand-edit it._'
	].join('\n');
}

export const reminderBody = (day: ReminderDay, timer: string, at: string) =>
	[`<!-- factory-reminder ${JSON.stringify({ day, timer })} -->`, warning(at)].join('\n');

export const contactBody = (where: string) =>
	['<!-- factory-contact -->', `David was in touch: ${where}. The silence timer starts over.`].join(
		'\n'
	);

export const shutdownBody = (why: string) =>
	[
		'<!-- factory-shutdown -->',
		`@baldie **The factory is shut down:** ${why}. No new work starts, bugs included. The game stays online.`,
		'',
		'To start it again, comment `resume` here.'
	].join('\n');

// --- The scheduled runs ----------------------------------------------------------------

export interface ScheduledRun {
	name: string;
	/** What fires it. */
	where: string;
	/**
	 * `stops`: does no work after a shutdown; `keeps`: goes on, on purpose;
	 * `unreached`: nothing in this repo can stop it.
	 */
	reach: 'stops' | 'keeps' | 'unreached';
	how: string;
}

/** Every scheduled run, and what a shutdown does to it. A test checks the workflows against it. */
export const SCHEDULED_RUNS: readonly ScheduledRun[] = [
	{
		name: 'Tower queue sweep',
		where: 'scheduled agent run',
		reach: 'stops',
		how: '`npm run dispatch` prints PAUSED and nothing under Next'
	},
	{
		name: 'Keel, hourly',
		where: 'scheduled agent run',
		reach: 'stops',
		how: 'exits on `npm run factory -- check`, its first step'
	},
	{
		name: 'Mach, hourly',
		where: 'scheduled agent run',
		reach: 'stops',
		how: 'exits on `npm run factory -- check`, its first step'
	},
	{
		name: 'Lark, hourly',
		where: 'scheduled agent run',
		reach: 'stops',
		how: 'exits on `npm run factory -- check`, its first step'
	},
	{
		name: 'Bug producer',
		where: 'scheduled agent run',
		reach: 'stops',
		how: '`npm run coverage:next` answers skip'
	},
	{
		name: 'Bug consumers',
		where: 'scheduled agent runs',
		reach: 'stops',
		how: '`npm run dispatch` prints PAUSED, and new claims are refused'
	},
	{
		name: 'The schedules themselves',
		where: "David's Claude account",
		reach: 'unreached',
		how: 'they keep firing, and each run exits at once; turning them off needs his login'
	},
	{
		name: 'merge-sweep.yml',
		where: 'GitHub Actions, every 5 minutes',
		reach: 'keeps',
		how: 'lands work that was already under way; starts no agent'
	},
	{
		name: 'deploy-catch-up.yml',
		where: 'GitHub Actions, on a schedule',
		reach: 'keeps',
		how: 'ships what already merged, so the live game matches main; starts no agent'
	},
	{
		name: 'nudge.yml',
		where: 'GitHub Actions, daily',
		reach: 'keeps',
		how: 'only messages David; starts no agent'
	}
];

// --- GitHub, read-only ----------------------------------------------------------------

export interface RawRow {
	id: number;
	user: { login: string; id: number } | null;
	body?: string | null;
	created_at: string;
	performed_via_github_app?: { slug?: string } | null;
	labels?: { name: string }[];
	pull_request?: unknown;
}

/** Every page, or an error: a list cut short could hide David's one comment. */
export async function all(api: RestApi, path: string): Promise<RawRow[]> {
	const out: RawRow[] = [];
	for (let page = 1; page <= 100; page++) {
		const rows = await api<RawRow[]>(
			`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`
		);
		out.push(...rows);
		if (rows.length < 100) return out;
	}
	throw new Error(`more than 10,000 rows in ${path}`);
}

export const toControl = (r: RawRow): ControlComment & { id: number } => ({
	id: r.id,
	author: r.user?.login ?? '',
	userId: r.user?.id ?? 0,
	viaApp: r.performed_via_github_app?.slug ?? null,
	body: r.body ?? '',
	at: r.created_at
});

/** The control thread, oldest first. */
export async function readControl(api: RestApi): Promise<(ControlComment & { id: number })[]> {
	return (await all(api, `/issues/${CONTROL_ISSUE}/comments`)).map(toControl);
}

/** What stops new work now. Throws when GitHub cannot be read. */
export async function readStop(api: RestApi): Promise<Stop | null> {
	return factoryStop(await readControl(api));
}
