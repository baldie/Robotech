// One status per ticket (#1414). David, 2026-12-14: "Do all 3 workflow
// optimizations/simplifications".
//
// Ticket state used to live in about nine tags parsed out of free-text
// comments (claim, release, hold, unhold, follow-up, follow-up-done, stuck,
// overtaken), and that grammar failed: a quoted hold tag held #1354 by
// mistake. Now:
//
// - Labels carry the state you can see: `in-progress`, `held`, `stuck`.
// - One comment per ticket starts `<!-- status -->` and holds the rest, as one
//   JSON record in a second HTML comment: the state, the owner, the run id, the
//   lease expiry, the hold reason, the card it waits on, the follow-up lease
//   (on a PR) and the merge sweep's last stuck key. Scripts edit it in place
//   (`npm run status`, status-cli.ts), so nobody hand-writes a marker.
// - Only the status comment and the issue body are parsed, and only outside
//   code spans and code blocks.
//
// The old tags are still read, on tickets already open, so nothing in flight
// changes meaning. They are folded in time order with the status comment: a
// status written later supersedes every tag before it. Nothing writes them
// any more. Once no open ticket carries one, `legacyMarks` can go.
//
// The state is one field from an open list (STATES), and readers treat a
// state they do not know as holding nothing (no lease, no hold). #1447 added
// `revising` (a decision card Tower owes a revision, with a one-line `note` of
// what David asked for; `overtaken` clears it) and `settled` (an answered card
// that needs no follow-up ticket, with a note saying why).
//
// Runs inside GitHub Actions with plain Node 26 (merge-sweep.ts imports it):
// erasable TypeScript only, and no imports but sibling `.ts` files.

/** Issue and comment authors whose words count; anyone else is untrusted. */
export const TRUSTED_AUTHORS: readonly string[] = ['baldie', 'robotech-runner[bot]'];

/**
 * Who may write a status comment: the trusted authors, and the workflow token
 * the merge sweep falls back to when the app's secrets are missing.
 */
export const STATUS_WRITERS: readonly string[] = [...TRUSTED_AUTHORS, 'github-actions[bot]'];

/** The first line of every status comment, verbatim. */
export const STATUS_MARK = '<!-- status -->';

/**
 * The states a ticket's status can be in. `open`: nobody holds it;
 * `claimed`: a builder holds the lease; `released`: a builder stopped (with
 * the card it waits on, if any); `held`: it waits on David or a download;
 * `follow-up`: a follow-up builder or reviewer holds the PR's lease (#1182);
 * `revising`: a decision card David wants changed, which Tower owes a
 * revision (#1447); `settled`: an answered card that needs no follow-up
 * ticket (#1447).
 */
export const STATES = [
	'open',
	'claimed',
	'released',
	'held',
	'follow-up',
	'revising',
	'settled'
] as const;
export type KnownState = (typeof STATES)[number];

export interface Lease {
	who: string;
	run: string;
	until: string;
}

/** The record a status comment carries. Unknown fields are kept on rewrite. */
export interface StatusRecord {
	/** One of STATES, or a newer state this reader does not know. */
	state: string;
	/** Owner of the claim or follow-up lease. */
	who?: string;
	run?: string;
	/** The lease expiry, ISO-8601 UTC: labels cannot carry a time. */
	until?: string;
	/** Why it is held. */
	reason?: string;
	/** The open decision card it waits on (a hold or a release). */
	card?: number;
	/** Other issues or PRs a hold waits on (`hold --on`, #2016). */
	on?: number[];
	/** One line: why it was released, or what a revision must do (#1447). */
	note?: string;
	/** A later card or ticket that replaces this one (`planned.ts`). */
	overtaken?: number;
	/** The merge sweep's last stuck key on a PR: `<sha> <causes>`. */
	stuck?: string;
	/** When the current state began. */
	since?: string;
	/** When the record was last written; orders it against old tags. */
	updated?: string;
	[extra: string]: unknown;
}

// --- Code spans ---------------------------------------------------------------

/**
 * The spans of a markdown text that are code: fenced blocks and inline
 * backtick spans. A marker that starts inside one is quoted, not meant
 * (#1354: a scope comment quoting a hold tag held its own ticket).
 */
export function codeSpans(text: string): [number, number][] {
	const out: [number, number][] = [];
	for (const m of text.matchAll(/```[\s\S]*?(?:```|(?![\s\S]))/g)) {
		out.push([m.index, m.index + m[0].length]);
	}
	// Inline spans are read with the fences blanked, so a fence's own
	// backticks never pair with a stray one outside it.
	let rest = text;
	for (const [a, b] of out) rest = rest.slice(0, a) + ' '.repeat(b - a) + rest.slice(b);
	for (const m of rest.matchAll(/`[^`\n]*`/g)) out.push([m.index, m.index + m[0].length]);
	return out;
}

/** The matches of `re` (global) in `text` that are not inside code. */
export function proseMatches(text: string, re: RegExp): RegExpExecArray[] {
	const code = codeSpans(text);
	return [...text.matchAll(re)].filter((m) => !code.some(([a, b]) => m.index >= a && m.index < b));
}

/** The text with its code spans blanked out. */
export function prose(text: string): string {
	let out = text;
	for (const [a, b] of codeSpans(text)) out = out.slice(0, a) + ' '.repeat(b - a) + out.slice(b);
	return out;
}

// --- The status comment ---------------------------------------------------------

const DATA = /<!--\s*status-data\s+(\{[\s\S]*?\})\s*-->/;

/** Whether a comment body is a status comment: it starts with the mark. */
export function isStatusComment(body: string): boolean {
	return body.trimStart().startsWith(STATUS_MARK);
}

/** The record in a status comment, or null when it is not one or is unreadable. */
export function parseStatus(body: string): StatusRecord | null {
	if (!isStatusComment(body)) return null;
	const m = DATA.exec(body);
	if (!m) return null;
	try {
		const rec = JSON.parse(m[1]!) as unknown;
		if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return null;
		const r = rec as StatusRecord;
		return typeof r.state === 'string' ? r : null;
	} catch {
		return null;
	}
}

/** JSON that cannot close the HTML comment it sits in. */
function safeJson(rec: StatusRecord): string {
	return JSON.stringify(rec).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

const fmtTime = (iso: string | undefined) =>
	iso ? iso.replace(/:\d\d(\.\d+)?Z$/, 'Z').replace('T', ' ') : '?';

/** The one line a person reads at the top of the status comment. */
export function statusLine(rec: StatusRecord): string {
	const lease = rec.who ? ` by ${rec.who}` : '';
	const run = rec.run ? `, run \`${rec.run}\`` : '';
	const card = rec.card ? `, waiting on #${rec.card}` : '';
	const note = rec.note ? `: ${rec.note}` : '';
	switch (rec.state) {
		case 'claimed':
			return `**Claimed**${lease}${run}, lease until ${fmtTime(rec.until)}.`;
		case 'follow-up':
			return `**Follow-up running**${lease}${run}, lease until ${fmtTime(rec.until)}.`;
		case 'released':
			return `**Released**${lease}${run}${card}${note}.`;
		case 'held': {
			const on = rec.on?.length ? `, after ${rec.on.map((n) => `#${n}`).join(', ')}` : '';
			return `**Held**: ${rec.reason ?? 'no reason given'}${card}${on}.`;
		}
		case 'open':
			return `**Open**: nobody holds it${note}.`;
		case 'revising':
			return `**Revising**${note}.`;
		case 'settled':
			return `**Settled**${note}.`;
		default:
			return `**${rec.state}**${card}${note}.`;
	}
}

/** The whole status comment body for a record. */
export function renderStatus(rec: StatusRecord, opts: { footer?: string } = {}): string {
	const extra: string[] = [];
	if (rec.overtaken) extra.push(`Overtaken by #${rec.overtaken}.`);
	if (rec.stuck) extra.push(`Merge sweep last flagged it stuck at \`${rec.stuck}\`.`);
	return [
		STATUS_MARK,
		`<!-- status-data ${safeJson(rec)} -->`,
		statusLine(rec),
		...(extra.length ? ['', ...extra] : []),
		'',
		'_The one status comment for this ticket (#1414): `npm run status` edits it in place. Do not hand-edit it, and do not post claim, hold or follow-up tags._',
		...(opts.footer ? ['', opts.footer] : [])
	].join('\n');
}

export interface TicketComment {
	author: string;
	body: string;
	/** ISO time it was posted. */
	at?: string;
	/** The comment id, when read from GitHub; needed to edit it. */
	id?: number;
	/** Set when the caller already knows: overrides the author check. */
	trusted?: boolean;
}

/** Whether a comment's words count. */
export function isTrusted(c: TicketComment): boolean {
	return c.trusted ?? STATUS_WRITERS.includes(c.author);
}

/**
 * The ticket's status comment: the trusted one whose record was written last
 * (a writer that could not edit the old one posts a new one). Null when none.
 */
export function findStatus<C extends TicketComment>(
	comments: readonly C[]
): { comment: C; record: StatusRecord } | null {
	let best: { comment: C; record: StatusRecord; t: number } | null = null;
	comments.forEach((c, k) => {
		if (!isTrusted(c)) return;
		const record = parseStatus(c.body);
		if (!record) return;
		const t = Date.parse(record.updated ?? '');
		const key = Number.isNaN(t) ? k : t;
		if (!best || key >= best.t) best = { comment: c, record, t: key };
	});
	const b = best as { comment: C; record: StatusRecord; t: number } | null;
	return b ? { comment: b.comment, record: b.record } : null;
}

// --- The old tags, still read -------------------------------------------------

const CLAIM = /<!--\s*claim:\s*(\S+)\s+run=(\S+)\s+until=(\S+?)\s*-->/g;
const RELEASE = /<!--\s*release:\s*(\S+)\s+run=(\S+?)\s*-->/g;
const FOLLOW_UP = /<!--\s*follow-up:\s*(\S+)\s+run=(\S+)\s+until=(\S+?)\s*-->/g;
const FOLLOW_UP_DONE = /<!--\s*follow-up-done:\s*(\S+)\s+run=(\S+?)\s*-->/g;
const HOLD = /<!--\s*hold:\s*([\s\S]*?)\s*-->/g;
const UNHOLD = /<!--\s*unhold\s*-->/g;
const OVERTAKEN = /<!--\s*overtaken:\s*#(\d+)\s*-->/g;
const STUCK = /<!-- stuck: ([0-9a-f]{7,40}) (\S+) -->/g;
const WAITING_ON = /\bWaiting on #(\d+)/i;

/** One old tag, in the order it appears. */
export type LegacyMark =
	| { kind: 'claim'; lease: Lease }
	| { kind: 'release'; who: string; run: string }
	| { kind: 'follow-up'; lease: Lease }
	| { kind: 'follow-up-done' }
	| { kind: 'hold'; reason: string }
	| { kind: 'unhold' }
	| { kind: 'overtaken'; by: number }
	| { kind: 'stuck'; key: string };

/** The old tags in a text, outside code, in order. */
export function legacyMarks(text: string): LegacyMark[] {
	const out: { at: number; mark: LegacyMark }[] = [];
	const add = (re: RegExp, f: (m: RegExpExecArray) => LegacyMark) => {
		for (const m of proseMatches(text, re)) out.push({ at: m.index, mark: f(m) });
	};
	add(CLAIM, (m) => ({ kind: 'claim', lease: { who: m[1]!, run: m[2]!, until: m[3]! } }));
	add(RELEASE, (m) => ({ kind: 'release', who: m[1]!, run: m[2]! }));
	add(FOLLOW_UP, (m) => ({ kind: 'follow-up', lease: { who: m[1]!, run: m[2]!, until: m[3]! } }));
	add(FOLLOW_UP_DONE, () => ({ kind: 'follow-up-done' }));
	add(HOLD, (m) => ({ kind: 'hold', reason: m[1]!.replace(/\s+/g, ' ') || 'held' }));
	add(UNHOLD, () => ({ kind: 'unhold' }));
	add(OVERTAKEN, (m) => ({ kind: 'overtaken', by: Number(m[1]) }));
	add(STUCK, (m) => ({ kind: 'stuck', key: `${m[1]} ${m[2]}` }));
	return out.sort((a, b) => a.at - b.at).map((o) => o.mark);
}

// --- What a ticket's status says ------------------------------------------------

export interface TicketView {
	/** The last claim, live or not; check `until` against the time. */
	claim: Lease | null;
	/** When that claim began (a renewal keeps it), or null when unknown. */
	claimAt: string | null;
	/** The last follow-up lease on a PR, live or not. */
	followUp: Lease | null;
	/** The hold on it now, when it was put on, its card and the tickets it waits on. */
	hold: { reason: string; at: string | null; card?: number; on?: number[] } | null;
	/** Released waiting on a card: the latest claim or release says `Waiting on #n`. */
	waiting: { card: number; at: string | null } | null;
	overtaken: number | null;
	/** Stuck keys the merge sweep recorded, oldest first. */
	stuck: string[];
	/** It was ever claimed or released (a status naming an owner counts). */
	everClaimed: boolean;
	/** The status record, when the ticket has one. */
	status: StatusRecord | null;
	/** The state now: the status's, or what the old tags add up to. */
	state: string;
}

/**
 * What a ticket's body, status comment and old tags say, folded in time
 * order. The body comes first. Old tags count only in trusted comments
 * (stuck tags in any, as before: the merge sweep wrote them), and only
 * outside code. The status comment sits at its `updated` time and replaces
 * the claim, release, hold and follow-up state of everything before it.
 */
export function ticketView(
	comments: readonly TicketComment[],
	body?: { author: string; text: string; at?: string | null }
): TicketView {
	const v: TicketView = {
		claim: null,
		claimAt: null,
		followUp: null,
		hold: null,
		waiting: null,
		overtaken: null,
		stuck: [],
		everClaimed: false,
		status: null,
		state: 'open'
	};
	const apply = (mark: LegacyMark, at: string | null, text: string) => {
		switch (mark.kind) {
			case 'claim':
				v.claim = mark.lease;
				v.claimAt = at;
				v.waiting = null;
				v.everClaimed = true;
				break;
			case 'release': {
				v.claim = null;
				const on = WAITING_ON.exec(prose(text));
				v.waiting = on ? { card: Number(on[1]), at } : null;
				v.everClaimed = true;
				break;
			}
			case 'follow-up':
				v.followUp = mark.lease;
				break;
			case 'follow-up-done':
				v.followUp = null;
				break;
			case 'hold':
				v.hold = { reason: mark.reason, at };
				break;
			case 'unhold':
				v.hold = null;
				break;
			case 'overtaken':
				v.overtaken = mark.by;
				break;
			case 'stuck':
				v.stuck.push(mark.key);
				break;
		}
	};
	type Entry = { t: number; seq: number; run: () => void };
	const entries: Entry[] = [];
	if (body && TRUSTED_AUTHORS.includes(body.author)) {
		const marks = legacyMarks(body.text).filter((m) => m.kind === 'hold' || m.kind === 'unhold');
		entries.push({
			t: -Infinity,
			seq: -1,
			run: () => marks.forEach((m) => apply(m, body.at ?? null, body.text))
		});
	}
	const status = findStatus(comments);
	// A comment with no time takes the last time before it, so tests and
	// partial reads keep array order.
	let clock = -Infinity;
	comments.forEach((c, seq) => {
		const t = Date.parse(c.at ?? '');
		if (!Number.isNaN(t)) clock = t;
		if (status && c === status.comment) {
			const rec = status.record;
			const u = Date.parse(rec.updated ?? '');
			entries.push({ t: Number.isNaN(u) ? Infinity : u, seq, run: () => applyStatus(v, rec) });
			return;
		}
		if (isStatusComment(c.body)) return;
		const trusted = isTrusted(c);
		const marks = legacyMarks(c.body).filter((m) => trusted || m.kind === 'stuck');
		if (marks.length === 0) return;
		const at = c.at ?? null;
		entries.push({ t: clock, seq, run: () => marks.forEach((m) => apply(m, at, c.body)) });
	});
	entries.sort((a, b) => a.t - b.t || a.seq - b.seq).forEach((e) => e.run());
	if (!v.status) {
		v.state = v.hold
			? 'held'
			: v.claim
				? 'claimed'
				: v.followUp
					? 'follow-up'
					: v.everClaimed
						? 'released'
						: 'open';
	}
	return v;
}

/** A status record replaces the lease and hold state of everything before it. */
function applyStatus(v: TicketView, rec: StatusRecord): void {
	const lease: Lease | null =
		rec.who && rec.run && rec.until ? { who: rec.who, run: rec.run, until: rec.until } : null;
	const at = rec.since ?? rec.updated ?? null;
	v.status = rec;
	v.state = rec.state;
	v.claim = rec.state === 'claimed' ? lease : null;
	v.claimAt = rec.state === 'claimed' ? at : null;
	v.followUp = rec.state === 'follow-up' ? lease : null;
	v.hold =
		rec.state === 'held'
			? {
					reason: rec.reason ?? 'held',
					at,
					...(rec.card ? { card: rec.card } : {}),
					...(onList(rec.on).length ? { on: onList(rec.on) } : {})
				}
			: null;
	v.waiting = rec.state === 'released' && rec.card ? { card: rec.card, at } : null;
	if (rec.who && (rec.state === 'claimed' || rec.state === 'released')) v.everClaimed = true;
	if (typeof rec.overtaken === 'number') v.overtaken = rec.overtaken;
	if (typeof rec.stuck === 'string' && rec.stuck) v.stuck.push(rec.stuck);
}

/** A record's `on` list, keeping only issue numbers (a hand-edit cannot break readers). */
function onList(on: unknown): number[] {
	return Array.isArray(on) ? on.filter((n): n is number => Number.isInteger(n) && n > 0) : [];
}

/** The lease if it is still live at `now`, else null. */
export function liveLease(lease: Lease | null, now: Date): Lease | null {
	if (!lease) return null;
	const until = Date.parse(lease.until);
	return Number.isNaN(until) || until <= now.getTime() ? null : lease;
}

// --- Changing it -----------------------------------------------------------------

/** A hold reason that waits on David himself, not a download or another ticket. */
export const NAMES_DAVID = /\bDavid\b|\bhis (?:OK|word|call|verdict|go-ahead)\b/i;

/**
 * Actions only the owner can do (#2423): a download, upload, a file he must
 * provide, an install, a purchase, signing in, an account, access, an approval,
 * or a file "not found on disk". Waiting on another ticket, a measurement, CI or
 * a PR is agent-side and matches none of these.
 */
export const OWNER_ONLY_ACTION = new RegExp(
	[
		String.raw`\b(?:down|up)load(?:s|ed|ing)?\b`,
		String.raw`\b(?:provide|supply|supplies|supplied|providing|supplying)\b[^.;]{0,40}\bfiles?\b`,
		String.raw`\bfiles?\b[^.;]{0,40}\b(?:provided|supplied|from him)\b`,
		String.raw`\binstall(?:s|ed|ing|ation)?\b`,
		String.raw`\b(?:buy|buys|bought|buying|purchase[sd]?|purchasing)\b`,
		String.raw`\bsign(?:s|ed|ing)?[ -]?in\b`,
		String.raw`\blog(?:s|ged|ging)?[ -]?in\b`,
		String.raw`\b(?:create|creates|created|creating|set ?up|sets up|setting up)\b[^.;]{0,20}\baccounts?\b`,
		String.raw`\bgrant(?:s|ed|ing)?\b[^.;]{0,20}\baccess\b`,
		String.raw`\baccess\b[^.;]{0,20}\bgranted\b`,
		String.raw`\bapprov(?:e|es|ed|al|ing)\b`,
		String.raw`\bnot found on disk\b`
	].join('|'),
	'i'
);

/** A hold reason that waits on David by name or on something only he can do. */
export function waitsOnOwner(reason: string): boolean {
	return NAMES_DAVID.test(reason) || OWNER_ONLY_ACTION.test(reason);
}

export type Command =
	| { kind: 'claim'; who: string; run: string; until: string; takeOver?: boolean }
	| { kind: 'release'; who?: string; run?: string; card?: number; note?: string }
	| { kind: 'hold'; reason: string; card?: number; on?: number[] }
	| { kind: 'unhold' }
	| { kind: 'follow-up'; who: string; run: string; until: string; takeOver?: boolean }
	| { kind: 'follow-up-done'; run?: string }
	| { kind: 'overtaken'; by: number }
	| { kind: 'stuck'; key: string }
	| { kind: 'revising'; note: string }
	| { kind: 'settled'; note: string };

/**
 * Why a command may not be written, or null. Every wait on David is a
 * decision card (#1414): a hold whose reason names him must name the card.
 */
export function refuse(cmd: Command): string | null {
	if (cmd.kind === 'hold') {
		if (!cmd.reason.trim()) return 'a hold needs a reason';
		if (/-->/.test(cmd.reason)) return 'a hold reason cannot contain -->';
		if (waitsOnOwner(cmd.reason) && !cmd.card) {
			return 'this hold waits on David (or on something only he can do, like a download), and every wait on David is a decision card (#1414, #2423): file the card first (letters: A done, B Something else: talk to Tower, C still working on it, as in #1587), then pass --card <n>';
		}
	}
	if ((cmd.kind === 'revising' || cmd.kind === 'settled') && !cmd.note.trim()) {
		return cmd.kind === 'revising'
			? 'revising needs a one-line summary of what David asked for'
			: 'settled needs a one-line note saying why no follow-up is owed';
	}
	if ((cmd.kind === 'revising' || cmd.kind === 'settled') && /[\r\n]/.test(cmd.note)) {
		return `${cmd.kind} takes a one-line note`;
	}
	if ((cmd.kind === 'claim' || cmd.kind === 'follow-up') && Number.isNaN(Date.parse(cmd.until))) {
		return `lease expiry is not a time: ${cmd.until}`;
	}
	if ((cmd.kind === 'claim' || cmd.kind === 'follow-up') && (!cmd.who || !cmd.run)) {
		return 'a lease needs an owner and a run id';
	}
	return null;
}

/**
 * The record after a command. Pure. Fields that belong to no state
 * (`overtaken`, `stuck`, and any a newer writer added) carry over; the
 * state's own fields are replaced.
 */
export function applyCommand(prev: StatusRecord | null, cmd: Command, now: Date): StatusRecord {
	const iso = now.toISOString();
	const keep: StatusRecord = { state: prev?.state ?? 'open' };
	for (const [k, val] of Object.entries(prev ?? {})) {
		if (
			![
				'state',
				'who',
				'run',
				'until',
				'reason',
				'card',
				'on',
				'note',
				'since',
				'updated'
			].includes(k)
		) {
			keep[k] = val;
		}
	}
	const own = (state: string, fields: Partial<StatusRecord>): StatusRecord => ({
		...keep,
		state,
		...fields,
		since: prev?.state === state && prev.since ? prev.since : iso,
		updated: iso
	});
	const same = (): StatusRecord => ({ ...(prev ?? { state: 'open' }), ...keep, updated: iso });
	switch (cmd.kind) {
		case 'claim':
			return own('claimed', { who: cmd.who, run: cmd.run, until: cmd.until });
		case 'release': {
			const who = cmd.who ?? prev?.who;
			const run = cmd.run ?? prev?.run;
			return own('released', {
				...(who ? { who } : {}),
				...(run ? { run } : {}),
				...(cmd.card ? { card: cmd.card } : {}),
				...(cmd.note ? { note: cmd.note } : {})
			});
		}
		case 'hold':
			// A new hold is a fresh look at what it waits on (#2016): its clock
			// restarts, so dispatch's 7-day check on a hold naming no issue does too.
			return {
				...own('held', {
					reason: cmd.reason,
					...(cmd.card ? { card: cmd.card } : {}),
					...(cmd.on?.length ? { on: cmd.on } : {})
				}),
				since: iso
			};
		case 'unhold':
			return own('open', {});
		case 'follow-up':
			return own('follow-up', { who: cmd.who, run: cmd.run, until: cmd.until });
		case 'follow-up-done':
			return own('open', {});
		case 'overtaken':
			// The revision exists, so a card in `revising` is owed nothing more.
			return prev?.state === 'revising'
				? { ...own('open', {}), overtaken: cmd.by }
				: { ...same(), overtaken: cmd.by };
		case 'stuck':
			return { ...same(), stuck: cmd.key };
		case 'revising':
			return own('revising', { note: cmd.note.trim() });
		case 'settled':
			return own('settled', { note: cmd.note.trim() });
	}
}

/** The labels a command puts on and takes off, so they show the state. */
export function labelChanges(cmd: Command): { add: string[]; remove: string[] } {
	switch (cmd.kind) {
		case 'claim':
			return { add: ['in-progress'], remove: ['held'] };
		case 'release':
			// David (2026-12-15): `in-progress` shows from the start until the work
			// lands. A release that names its PR (`PR #n` in the note) keeps it; the
			// merge closes the issue. A release with no PR (given up) takes it off.
			return /\bPR #\d+/.test(cmd.note ?? '')
				? { add: [], remove: [] }
				: { add: [], remove: ['in-progress'] };
		case 'hold':
			return { add: ['held'], remove: ['in-progress'] };
		case 'unhold':
			return { add: [], remove: ['held'] };
		default:
			return { add: [], remove: [] };
	}
}

// --- Writing it over REST ---------------------------------------------------------

/**
 * A REST call relative to `/repos/<owner>/<repo>`. REST only: a claude.ai
 * cloud session's proxy refuses GraphQL.
 */
export type RestApi = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

type RawComment = {
	id: number;
	user: { login: string } | null;
	body?: string;
	created_at?: string;
};

/** Every comment on an issue or PR, oldest first. */
export async function readComments(api: RestApi, n: number): Promise<TicketComment[]> {
	const out: TicketComment[] = [];
	for (let page = 1; page <= 30; page++) {
		const rows = await api<RawComment[]>(`/issues/${n}/comments?per_page=100&page=${page}`);
		for (const r of rows) {
			out.push({
				id: r.id,
				author: r.user?.login ?? '',
				body: r.body ?? '',
				...(r.created_at ? { at: r.created_at } : {})
			});
		}
		if (rows.length < 100) break;
	}
	return out;
}

/** The #1064 footer line in a body, if it carries one. */
function footerIn(body: string): string | null {
	const m = /^[ \t]*[-‐‑‒–—―−][ \t]*posted by .*\(shows as baldie: #1064\)[ \t]*$/im.exec(body);
	return m ? m[0].trim() : null;
}

/**
 * Applies a command to a ticket's status comment: edits it in place, or posts
 * it when there is none (or the edit is refused: the newest record wins).
 * Returns the record written. Does not touch labels.
 */
export async function writeStatus(
	api: RestApi,
	n: number,
	cmd: Command,
	opts: { now: Date; footer?: string; comments?: TicketComment[] }
): Promise<{ record: StatusRecord; body: string; edited: boolean }> {
	const why = refuse(cmd);
	if (why) throw new Error(why);
	const comments = opts.comments ?? (await readComments(api, n));
	const found = findStatus(comments);
	const record = applyCommand(found?.record ?? null, cmd, opts.now);
	// Keep a #1064 footer the comment already has: an edit by another writer
	// must not unsign a cloud builder's comment.
	const footer = opts.footer ?? (found ? (footerIn(found.comment.body) ?? undefined) : undefined);
	const body = renderStatus(record, footer ? { footer } : {});
	if (found?.comment.id !== undefined) {
		try {
			await api(`/issues/comments/${found.comment.id}`, { method: 'PATCH', body: { body } });
			return { record, body, edited: true };
		} catch {
			// Fall through: a new comment with a later `updated` supersedes it.
		}
	}
	await api(`/issues/${n}/comments`, { method: 'POST', body: { body } });
	return { record, body, edited: false };
}
