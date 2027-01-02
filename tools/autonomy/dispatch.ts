// The dispatcher (#1161): the WIP cap and the start order, computed so Tower
// starts only what this prints under Next, never by judgement. David,
// 2026-12-13: "cap at 6", oldest tickets first.
//
//   npm run dispatch            # human-readable
//   npm run dispatch -- --json  # for machines
//
// Read-only on GitHub: it lists issues, comments, PRs and check runs as the
// Robotech Runner app and writes nothing. Exit 0 always.
//
// It keeps ticket comments between runs in `.dispatch-cache.json` and reads a
// ticket again only when it changed (ticket-cache.ts, #3488); the plan is the
// same with it or without. `--no-cache` neither reads nor writes it.
//
// Ticket state comes from each ticket's one status comment and its body
// (status.ts, #1414), outside code; old claim, release, hold and follow-up
// tags are still read until a status supersedes them.
//
// 1. In flight: open issues with `in-progress` and a live claim, open agent
//    PRs (`issue-*` heads) with a live follow-up lease (a follow-up builder
//    is running on them, #1182), plus open agent PRs that are stuck, red or
//    conflicting with neither (a follow-up builder will need a slot).
// 2. Free slots = builder slots - builders in flight; reviewers have slots of their own.
//    Keel sets the numbers in the `workers` block of pace.json on `keel-data`
//    (workers.ts, #3487); CAP, AGY_CAP and REVIEW_CAP stand in when it cannot be
//    read. An AGY builder (AGY_BUILDER) uses an AGY slot, never a Claude one, and
//    a PC slot. With both free, the first ready tickets are offered as `[agy]`,
//    bugs too, except those with a `Fits: Claude` line.
// 3. Next, in this order: follow-ups for those PRs (they already hold their
//    slot in the count, so they come first and only new work uses the free
//    slots), then PRs waiting on review (#1424: green, needing review, with no
//    `review` status on their head; Tower starts a reviewer on Opus or an
//    equivalent frontier model with tools/autonomy/review-brief.md, and a reviewer holds a slot by the
//    follow-up lease (#1182) Tower posts first, or while its
//    `pending` status is under REVIEW_LEASE_MS old), then `critical`, then
//    `high` issues, then `bug`, then every other `task`, each oldest (lowest
//    number) first. A `bug` labelled `low-priority` (#1809) is ranked as a task, oldest
//    first among them, and its line reads `[bug, low-priority]`. A review that requested changes sends the PR to a
//    follow-up, like a red check. An issue held by its status
//    (`npm run status -- <n> hold`, #1178, #1414), a hold tag in its body, or
//    the `held` label goes under Skipped with its reason, and so does a bug
//    labelled `repro-failed` (#1437: its builder could not reproduce it). At most LOCAL_CAP machine-only builders
//    run at once (#1316): a machine-only ticket past that is skipped as
//    `local cap full` and cloud-able work takes its slot. A follow-up counts
//    as local only while `tower-local` or `tower-agy` holds its lease.
// 3b. A red main (#1678): while an open red-ci bug (filed by the merge sweep,
//    red-main.ts) names failing tests, an agent PR whose only trouble is a
//    red `ci` failing just those tests is listed under Skipped as
//    `red main: waits on #<bug>`: no slot, no follow-up. The red-ci bug goes
//    first in Next, before follow-ups. It may take a slot counted for a waiting
//    follow-up, never one of running work.
// 3c. A broken live game (#2793): a trusted `bug` titled `Live game broken: …`
//    goes ahead of everything, the red-ci bug included, as do its fix PR's
//    follow-up and review. It may take a slot counted for a waiting follow-up.
// 4. Queue: the rest of the eligible list, same order, positions from 1.
// 5. Planned, not queued (#1293): closed `idea` cards answered A or C that
//    were never reopened, closed by a PR or marked overtaken (`npm run status -- <n> overtaken <N>`),
//    and `### Slice` / `### N<k>` spec headings with no issue number and no
//    CutList.md row (planned.ts). Tower files or reopens each one.
// 6. Waiting on David (#1354): everything that waits on his word, each with
//    how long it has waited and the one thing he must do: open decision
//    cards with no verdict, draft agent PRs, tickets held on him (flagged
//    `needs a card` when no open decision card links them), issues and PRs
//    whose latest release says `Waiting on #<card>` while that card is open,
//    and red PRs whose last builder comment says only David or Tower can unblock it.
//    Tower reads it every sweep and messages David when it changes.
//    Cards Tower is revising or that a revision overtook are left out (#1447).
// 6b. Tower owes (#1447), printed before Waiting on David: decision cards in
//    `revising` (David wants something no option offers), closed cards
//    answered with the "Something else: talk to Tower" letter, and closed
//    `decided:<letter>` cards that nothing follows up FOLLOW_UP_GRACE_MS after
//    the verdict, each until it is marked overtaken or `settled`. An issue or
//    PR filed after the verdict that names the card follows it up; an older one
//    does only when it waits on the card (`after #N`, or its status card),
//    since a mention from before the answer cannot act on it (#2513).
//    Tower clears it before new work.
//    Stale holds go there too (#2016): a held ticket whose every named
//    blocker (`hold --on`, its card, any `#N` in its reason) has closed, and
//    a hold naming no issue once STALE_HOLD_DAYS old. Flagged, never unheld:
//    a blocker can close as not planned or be replaced.
// 7. Toggles to settle (#1433): Experimental toggles (`EXPERIMENTS`) whose
//    issue is closed or `decided:<letter>`, or older than 14 days
//    (toggles.ts). Tower files a cleanup ticket for each, or a decision card
//    when the choice is still open.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { countCalls, plainFetch, type Send } from './github-calls.ts';
import { patientFetch } from './rate-limit.ts';
import {
	loadCache,
	saveCache,
	TicketReads,
	type RawComment,
	type TicketCache
} from './ticket-cache.ts';
import {
	checksGreen,
	githubDeps,
	readReviewGate,
	STUCK_LABEL,
	stuckCauses,
	type CheckRun
} from './merge-sweep.ts';
import { culpritShas, isCulprit } from './merge-batch.ts';
import { reviewRunning, type ReviewGate, type ReviewStatus } from './review-gate.ts';
import { plannedNotQueued, type ClosedIdea, type Orphan } from './planned.ts';
import { togglesToSettle, type ToggleIssue, type ToggleToSettle } from './toggles.ts';
import { EXPERIMENTS } from './experimentFiles.ts';
import { cardNotVisible } from './card-visible.ts';
import { parseOptions, talkLetter, TALK_TO_TOWER } from './verdict.ts';
import {
	codeSpans,
	liveLease,
	waitsOnOwner,
	prose,
	ticketView,
	TRUSTED_AUTHORS,
	type Lease,
	type TicketView
} from './status.ts';
import { HELD_LABEL, REPRO_FAILED } from './labels.ts';
import {
	PACE_BRANCH,
	PACE_FILE,
	USAGE_FILE,
	codeWorkers,
	readWorkers,
	withAgyUsage,
	type Workers
} from './workers.ts';
import { factoryStop, isCrewOwn, shutdownLine, type Stop } from './shutdown.ts';
import {
	failedTestsIn,
	failingRun,
	isTrustedAuthor,
	redBugFor,
	testsNamedBy,
	type RedBug
} from './red-main.ts';

/**
 * Claude's builder slots when the pace file gives none (#3487): Keel now sets
 * the live number there, with no PR. David set 6 on 2026-12-13 (#1161); Keel paced it to 4 on
 * 2026-12-20 (Keel H6-pool-pacing, David's "Yes" via Scout on Roundtable) so
 * the Claude weekly pool alone runs the crew all week, with a 15% floor, and
 * to 3 on 2026-12-21 (H6-pool-pacing/2: the 7d pool still burned ~0.9%/h at
 * CAP 4, which would run out about Dec 25, before the Dec 27 reset). Back to
 * 4 on 2026-12-27 (Keel H13-cap-4): tickets queued with every slot full, and
 * the pool burned ~0.36%/h at CAP 3. Back to 3 if it passes 0.5%/h.
 */
export const CAP = 4;
/** AGY's builder slots when the pace file gives none (#3487). */
export const AGY_CAP = 0;
/**
 * Of those, slots for local builders on David's PC (#1316, David 2026-12-13:
 * "cap local builders at two"): more at once made tests time out under load.
 * The pace file cannot change it.
 */
export const LOCAL_CAP = 2;
/**
 * Reviewers have their own slots (David, 2026-12-15): a review changes no
 * code, so it cannot conflict, and counting it against CAP left only 3 or 4
 * of the 6 slots building. A reviewer is a live `pending` review status, or a
 * follow-up lease whose run id starts `rv` (REVIEW_RUN). Fixers still count
 * against CAP. Paced from 3 to 2 with CAP (Keel H6-pool-pacing, 2026-12-20).
 * Used when the pace file gives none (#3487).
 */
export const REVIEW_CAP = 2;
/** A follow-up lease run id that marks a reviewer, not a fixer. */
export const REVIEW_RUN = /^rv/;
/** The builder name a local (machine-only) claim or follow-up lease carries. */
export const LOCAL_BUILDER = 'tower-local';
/** The builder name an AGY (Antigravity) claim or lease carries (#3487); it runs on the PC too. */
export const AGY_BUILDER = 'tower-agy';
/** The builders that run on David's PC and hold its slots. */
const onPc = (who: string) => who === LOCAL_BUILDER || who === AGY_BUILDER;
/** Why a machine-only ticket past the local cap is not in Next. */
export const LOCAL_FULL = 'local cap full: waiting for a local slot';
export { TRUSTED_AUTHORS };

export interface IssueComment {
	author: string;
	body: string;
	/** ISO time it was posted; read for how long a thing has waited (#1354). */
	at?: string;
}

export interface Issue {
	number: number;
	title: string;
	author: string;
	labels: string[];
	body: string;
	/** Oldest first. */
	comments: IssueComment[];
	/** ISO time it was opened. */
	createdAt?: string;
	/** ISO time it was closed; only on closed decision cards (#1447). */
	closedAt?: string;
}

/** An open agent PR and what GitHub says about it now. */
export interface AgentPr {
	number: number;
	headRef: string;
	/** Held by Tower: it still covers its issue, but gets no follow-up. */
	draft?: boolean;
	labels: string[];
	mergeableState: string;
	runs: CheckRun[];
	/** Comments on the PR, oldest first; read for its status comment (#1182, #1414). */
	comments?: IssueComment[];
	/** ISO time it was opened. */
	createdAt?: string;
	/** The review gate on its head (#1424); absent when not read. */
	review?: ReviewGate;
	/** Head commit, and its statuses, for a review under way (#1424). */
	headSha?: string;
	statuses?: ReviewStatus[];
	/** Every test its red `ci` fails (#1678); absent when not read. */
	failingTests?: string[];
}

export type Claim = Lease;

/** The status a ticket's body, status comment and old tags add up to (#1414). */
function viewOf(issue: Pick<Issue, 'author' | 'body' | 'comments' | 'createdAt'>): TicketView {
	return ticketView(issue.comments, {
		author: issue.author,
		text: issue.body,
		at: issue.createdAt ?? null
	});
}

/**
 * The claim on an issue that is still live at `now`: its status comment, or
 * the last old claim or release tag in trusted comments (#1414), and a claim
 * is live until its lease runs out. Null when unclaimed, released or expired.
 */
export function liveClaim(comments: IssueComment[], now: Date): Claim | null {
	return liveLease(ticketView(comments).claim, now);
}

/**
 * The follow-up builder running on a PR (#1182): Tower sets the PR's status to
 * `follow-up` (`npm run status -- <pr> follow-up …`) when it starts one, the
 * builder renews it while it works and ends it with `follow-up-done`. The old
 * follow-up tags are still read. Live until it ends or the lease runs out.
 */
export function liveFollowUp(comments: IssueComment[], now: Date): Claim | null {
	return liveLease(ticketView(comments).followUp, now);
}

export { codeSpans };

/** The current hold on an issue, when it was put on, its card and what it waits on. */
export function holdMark(
	issue: Issue
): { reason: string; at: string | null; card?: number; on?: number[] } | null {
	const h = viewOf(issue).hold;
	if (h) return h;
	return issue.labels.includes(HELD_LABEL)
		? { reason: 'labelled held, no reason in the status comment', at: null }
		: null;
}

/**
 * Why Tower holds an issue back (#1178), or null: its status comment says
 * `held`, or the body or an old trusted comment carries a hold tag that no
 * later unhold or status lifted, or it carries the `held` label (#1414). A
 * tag quoted in backticks or a code block does not count (#1354).
 */
export function hold(issue: Issue): string | null {
	return holdMark(issue)?.reason ?? null;
}

const MACHINE_ONLY = /\bmachine[- ]only\b|\blocal builder\b/i;

/**
 * Whether a ticket must run on David's PC (#1316): its body or a trusted
 * comment says `Machine-only` or `Local builder` in plain text (a mention in
 * backticks, as when a ticket describes the rule, does not count).
 */
export function machineOnly(issue: Issue): boolean {
	const texts = [
		...(TRUSTED_AUTHORS.includes(issue.author) ? [issue.body] : []),
		...issue.comments.filter((c) => TRUSTED_AUTHORS.includes(c.author)).map((c) => c.body)
	];
	return texts.some((t) => MACHINE_ONLY.test(t.replace(/`[^`\n]*`/g, '')));
}

const FITS_CLAUDE =
	/^[ \t]*(?:[-*+][ \t]+)?[*_]*fits:[*_]*[ \t]*Claude\b[*_]*[ \t]*(?:[.,;:(–—-].*)?$/im;

/**
 * Whether AGY may take a ticket: any of them, bugs included (David, 2026-12-28:
 * "AGY models are as good as Claude models - we should be using them to their
 * full extent"), unless its body or a trusted comment has a line `Fits: Claude`
 * in plain text, with a reason after it if any (code does not count, as for
 * `machineOnly`). The launcher adds that line when an AGY try did not finish.
 */
export function fitsAgy(issue: Issue): boolean {
	const texts = [
		...(TRUSTED_AUTHORS.includes(issue.author) ? [issue.body] : []),
		...issue.comments.filter((c) => TRUSTED_AUTHORS.includes(c.author)).map((c) => c.body)
	];
	return !texts.some((t) => FITS_CLAUDE.test(prose(t.replace(/\r\n/g, '\n'))));
}

/** Ever claimed or released, live or not, by a trusted author or the status. */
function everClaimed(comments: IssueComment[]): boolean {
	return ticketView(comments).everClaimed;
}

const BACKLOG = /(^|\n)\s*[*_]*backlog\b|\bin the backlog\b/i;
const DONT_START = /\b(?:don['’]t|do not)\s+(?:start|claim)\b|\bnot started until\b/i;
const AFTER = /\b(?:after|depends on|waits? (?:on|for)|blocked (?:on|by))\b/gi;
/** One reference a dependency word governs: `#N`, maybe named (`issue #N`, `PRs #N`). */
const DEP_REF = String.raw`(?:(?:issues?|tickets?|cards?|PRs?)\s+)?#\d+`;
/** The references right after the word: one, or a list joined by commas, "and" or "or". */
const DEP_LIST = new RegExp(
	String.raw`^:?\s+${DEP_REF}(?:(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)${DEP_REF})*`,
	'i'
);

/**
 * The text with code, quoted and bracketed spans blanked out: a quoted word is
 * mentioned, not meant, and an aside in brackets (`#N (phase 1b)`,
 * `(false waits on #N)`) neither names a dependency nor breaks a list.
 */
function unquoted(text: string): string {
	const blank = (s: string) => ' '.repeat(s.length);
	return prose(text)
		.replace(/"[^"\n]*"|“[^”\n]*”/g, blank)
		.replace(/\([^()\n]*\)/g, blank);
}

/**
 * Issue numbers a text says to wait for (#1825): only the references that
 * follow "after", "depends on", "waits on/for" or "blocked on/by" directly,
 * alone or as a list joined by commas, "and" or "or". Anything else between
 * the word and a reference (a time, a noun, a clause) breaks the link, and
 * neither the word nor a reference counts inside code, quotes or brackets.
 */
export function waitsOn(text: string): number[] {
	const out = new Set<number>();
	const plain = unquoted(text);
	for (const m of plain.matchAll(AFTER)) {
		const list = DEP_LIST.exec(plain.slice(m.index + m[0].length));
		if (!list) continue;
		for (const n of list[0].matchAll(/#(\d+)/g)) out.add(Number(n[1]));
	}
	return [...out];
}

/** Why the issue's own words hold it back, or null. Only trusted text counts. */
export function heldBack(issue: Issue, open: ReadonlySet<number>): string | null {
	const texts = [
		issue.title,
		issue.body,
		...issue.comments.filter((c) => TRUSTED_AUTHORS.includes(c.author)).map((c) => c.body)
	];
	for (const t of texts) {
		if (BACKLOG.test(t)) return 'backlog';
		if (DONT_START.test(t)) return "says don't start";
	}
	const blockers = texts
		.flatMap(waitsOn)
		.filter((n) => n !== issue.number && open.has(n))
		.sort((a, b) => a - b);
	if (blockers.length) return `after ${[...new Set(blockers)].map((n) => `#${n}`).join(', ')}`;
	return null;
}

/** The issue an agent branch builds: `issue-1161` and `issue-1161-foo` give 1161. */
export function issueOfBranch(ref: string): number | null {
	const m = /^issue-(\d+)/.exec(ref);
	return m ? Number(m[1]) : null;
}

/**
 * Whether the newest `batch-culprit` note from a trusted author names the PR's
 * current head (#2340). The merge sweep keeps such a PR out of batches and
 * merges until its head moves, so a fixer must start; a push clears it.
 */
export function namedBatchCulprit(pr: AgentPr): boolean {
	if (!pr.headSha) return false;
	const named = culpritShas(trusted(pr.comments));
	const newest = named.at(-1);
	return newest !== undefined && isCulprit(pr.headSha, [newest]);
}

/**
 * Why an agent PR needs a follow-up builder: the `stuck` label, a conflict, a
 * red check, or a review that requested changes on its head (#1424).
 */
export function prTrouble(pr: AgentPr): string[] {
	const out = stuckCauses(pr.mergeableState, pr.runs).map((c) => c.cause);
	if (namedBatchCulprit(pr)) out.push('merge batch culprit');
	if (pr.review?.needed && pr.review.state === 'changes') out.push('review requested changes');
	if (pr.labels.includes(STUCK_LABEL)) out.unshift(STUCK_LABEL);
	return out;
}

/** Open red-ci bugs the merge sweep filed (#1678): `bug`, a trusted author, a test marker. */
export function redMainBugs(issues: Issue[]): RedBug[] {
	return issues
		.filter(
			(i) =>
				i.labels.includes('bug') && isTrustedAuthor(i.author) && testsNamedBy(i.body).length > 0
		)
		.map((i) => ({ number: i.number, body: i.body }));
}

/**
 * The red-main bug a PR waits on (#1678), or null: its only trouble is a red
 * `ci` (a `stuck` label the sweep added for it aside), and every test that
 * run fails is one an open red-ci bug names.
 */
export function waitsOnRedMain(pr: AgentPr, bugs: RedBug[]): number | null {
	if (bugs.length === 0 || !pr.failingTests) return null;
	const trouble = prTrouble(pr).filter((t) => t !== STUCK_LABEL);
	if (trouble.length !== 1 || trouble[0] !== 'ci red') return null;
	return redBugFor(pr.failingTests, bugs);
}

/**
 * Why a PR waits on a reviewer (#1424), or null: it needs review, has no
 * `review` status on its head, nothing a builder must fix, and `ci` and
 * `visual` green, so the review is the last gate and its code will not change
 * under it.
 */
export function awaitsReview(pr: AgentPr): string | null {
	if (pr.draft || !pr.review?.needed || pr.review.state !== 'none') return null;
	if (prTrouble(pr).length > 0 || !checksGreen(pr.runs).green) return null;
	return pr.review.why.join('; ');
}

// --- Waiting on David (#1354) -------------------------------------------------

/** An agent branch: `issue-*` (a builder) or a named agent prefix (`claude/`, `keel/`, `codex/`, `lark/`, `mach/`). */
export function isAgentBranch(ref: string): boolean {
	return (
		/^issue-\d/.test(ref) ||
		ref.startsWith('claude/') ||
		ref.startsWith('keel/') ||
		ref.startsWith('codex/') ||
		ref.startsWith('lark/') ||
		ref.startsWith('mach/')
	);
}

/** A builder comment saying only David or Tower can unblock it. */
const NEEDS_DAVID =
	/\bneeds?\s+(?:David|Tower)(?:\s+or\s+(?:David|Tower))?\b|\b(?:David|Tower)\s+(?:must|needs? to|has to)\b|\bwaits?\s+(?:on|for)\s+(?:David|Tower)\b/i;

export type WaitKind = 'decision' | 'draft' | 'hold' | 'release' | 'red';
const WAIT_KINDS: readonly WaitKind[] = ['decision', 'draft', 'hold', 'release', 'red'];

export interface Wait {
	kind: WaitKind;
	number: number;
	/** True for a PR. */
	pr: boolean;
	title: string;
	/** ISO time it started waiting; null when GitHub did not say. */
	since: string | null;
	/** The one thing David must do. */
	action: string;
	/** A ticket held on David that no open decision card links. */
	needsCard?: boolean;
	/** A taste card with no decision-media image and no Experimental toggle (#1445). */
	notVisible?: boolean;
	/** The card or PR it waits on, for `release`. */
	on?: number;
}

const trusted = (comments: IssueComment[] = []) =>
	comments.filter((c) => TRUSTED_AUTHORS.includes(c.author));

/**
 * The card a thing waits on: its status is `released` with a card, or (old
 * tags) its latest claim or release tag is a release whose comment says
 * `Waiting on #<n>` outside code. With the time it began.
 */
export function releasedWaitingOn(
	comments: IssueComment[]
): { card: number; at: string | null } | null {
	return ticketView(comments).waiting;
}

/** Open decision cards whose body links `#n`. */
function cardsLinking(n: number, cards: Issue[]): number[] {
	const re = new RegExp(`#${n}(?!\\d)`);
	return cards.filter((c) => re.test(c.body)).map((c) => c.number);
}

/** Everything that waits on David now, oldest first within each kind. Pure. */
export function waitingOnDavid(input: {
	issues: Issue[];
	prs: (AgentPr & { title?: string })[];
	open: ReadonlySet<number>;
	now: Date;
}): Wait[] {
	const out: Wait[] = [];
	const own = input.issues.filter((i) => TRUSTED_AUTHORS.includes(i.author));
	// A card Tower is revising, or one a revision overtook, waits on Tower,
	// not David (#1447).
	const cards = own.filter((i) => {
		if (!i.labels.includes('decision') || i.labels.some((l) => l.startsWith('decided:'))) {
			return false;
		}
		const v = viewOf(i);
		return v.overtaken === null && v.state !== 'revising';
	});
	const isCard = new Set(cards.map((c) => c.number));
	for (const c of cards) {
		out.push({
			kind: 'decision',
			number: c.number,
			pr: false,
			title: c.title,
			since: c.createdAt ?? null,
			action: 'answer with a letter',
			...(cardNotVisible(
				c,
				EXPERIMENTS.map((e) => e.label)
			)
				? { notVisible: true }
				: {})
		});
	}
	const prs = input.prs.filter((p) => isAgentBranch(p.headRef));
	for (const p of prs) {
		if (!p.draft) continue;
		out.push({
			kind: 'draft',
			number: p.number,
			pr: true,
			title: p.title ?? '',
			since: p.createdAt ?? null,
			action: 'try it, then mark it ready for review (or say what to change)'
		});
	}
	for (const i of own) {
		if (i.labels.includes('decision')) continue;
		const h = holdMark(i);
		if (!h || !waitsOnOwner(h.reason)) continue;
		const linked = [
			...new Set([
				...(h.card !== undefined && isCard.has(h.card) ? [h.card] : []),
				...cardsLinking(i.number, cards)
			])
		];
		out.push({
			kind: 'hold',
			number: i.number,
			pr: false,
			title: i.title,
			since: h.at,
			action: linked.length
				? `answer ${linked.map((n) => `#${n}`).join(', ')} (held: ${h.reason})`
				: `held: ${h.reason}`,
			...(linked.length ? {} : { needsCard: true })
		});
	}
	const released: { number: number; pr: boolean; title: string; comments: IssueComment[] }[] = [
		...own.map((i) => ({ number: i.number, pr: false, title: i.title, comments: i.comments })),
		...prs.map((p) => ({
			number: p.number,
			pr: true,
			title: p.title ?? '',
			comments: p.comments ?? []
		}))
	];
	for (const r of released) {
		const w = releasedWaitingOn(r.comments);
		if (!w || w.card === r.number || !input.open.has(w.card)) continue;
		out.push({
			kind: 'release',
			number: r.number,
			pr: r.pr,
			title: r.title,
			since: w.at,
			action: isCard.has(w.card) ? `answer #${w.card}` : `act on #${w.card}`,
			on: w.card
		});
	}
	for (const p of prs) {
		if (p.draft || prTrouble(p).length === 0 || liveFollowUp(p.comments ?? [], input.now)) {
			continue;
		}
		const last = trusted(p.comments).at(-1);
		if (!last || !NEEDS_DAVID.test(prose(last.body))) continue;
		const workflow = /\.github\/workflows|\bworkflow\b|timeout-minutes/i.test(last.body);
		out.push({
			kind: 'red',
			number: p.number,
			pr: true,
			title: p.title ?? '',
			since: last.at ?? null,
			action: workflow
				? 'make the workflow change the last builder comment asks for'
				: 'act on the last builder comment'
		});
	}
	const t = (w: Wait) => (w.since === null ? Infinity : Date.parse(w.since) || Infinity);
	return out.sort(
		(a, b) =>
			WAIT_KINDS.indexOf(a.kind) - WAIT_KINDS.indexOf(b.kind) || t(a) - t(b) || a.number - b.number
	);
}

// --- Tower owes (#1447) --------------------------------------------------------

/** How long an answered card may go with no issue or PR naming it. */
export const FOLLOW_UP_GRACE_MS = 2 * 3_600_000;
/** How far back `readGithub` reads closed cards and tickets for Tower owes. */
export const OWES_WINDOW_DAYS = 14;

/** An option title saying its verdict needs no follow-up ticket (#1447). */
export const NO_FOLLOW_UP = /\(no follow-up\)\s*$/i;

export type OweKind = 'revising' | 'talk' | 'verdict' | 'hold';
const OWE_KINDS: readonly OweKind[] = ['revising', 'talk', 'verdict', 'hold'];

/** How old a hold naming no issue gets before Tower re-checks it (#2016). */
export const STALE_HOLD_DAYS = 7;

export interface Owe {
	/**
	 * `revising`: its status says Tower owes a revision; `talk`: David answered
	 * with the talk-to-Tower letter; `verdict`: answered, and nothing follows it
	 * up after FOLLOW_UP_GRACE_MS (#2513); `hold`: a stale hold (#2016).
	 */
	kind: OweKind;
	number: number;
	title: string;
	/** ISO time Tower began to owe it; null when GitHub did not say. */
	since: string | null;
	/** The one thing Tower must do. */
	action: string;
}

/** Whether a text names `#n` (not `#n0`). */
const names = (text: string, n: number) => new RegExp(`#${n}(?!\\d)`).test(text);

/** The text of a trusted issue or PR that may name a card (#1447). */
export interface Mention {
	number: number;
	/** Its title and body. */
	body: string;
	/** ISO time it was opened; without it, it cannot show it came after a verdict. */
	createdAt?: string;
	/** ISO time it was closed or merged; absent while open. */
	closedAt?: string;
}

/**
 * Whether an issue or PR follows up the verdict given on card `n` at `verdict`
 * (ms) (#2513): it names the card and was filed after the verdict, or it is
 * older, says it waits on the card (`after #n`) and was not closed before the
 * verdict. An older bare mention does not count, even if it merged later: the
 * PR that filed the card would hide the answer to it.
 */
function followsUp(m: Mention, n: number, verdict: number): boolean {
	if (m.number === n || !names(m.body, n)) return false;
	if (m.createdAt && Date.parse(m.createdAt) >= verdict) return true;
	const outlived = !m.closedAt || Date.parse(m.closedAt) >= verdict;
	return outlived && waitsOn(m.body).includes(n);
}

/**
 * Decision cards Tower owes work on, oldest first within each kind. Pure.
 * `issues` are the open ones, `closedCards` closed `decision` cards (with
 * `closedAt`, taken as the time of the verdict), `mentions` the other trusted
 * issues and PRs read, open or closed (a stranger's issue cannot clear a
 * card). A card marked overtaken (its revision exists) or `settled` owes
 * nothing.
 */
export function towerOwes(input: {
	issues: Issue[];
	closedCards: Issue[];
	mentions: Mention[];
	now: Date;
	/** Every open issue and PR; with it, stale holds are listed too (#2016). */
	open?: ReadonlySet<number>;
	/** When closed issues and PRs closed, for stale holds. */
	closedAt?: ReadonlyMap<number, string>;
}): Owe[] {
	const out: Owe[] = [];
	const views = new Map(input.issues.map((i) => [i.number, viewOf(i)]));
	const followedUp = (n: number, verdict: number): boolean =>
		input.mentions.some((m) => followsUp(m, n, verdict)) ||
		input.issues.some((i) => {
			if (i.number === n || !TRUSTED_AUTHORS.includes(i.author)) return false;
			if (followsUp(i, n, verdict)) return true;
			const waits = i.comments.some(
				(c) => TRUSTED_AUTHORS.includes(c.author) && waitsOn(c.body).includes(n)
			);
			if (waits) return true;
			const v = views.get(i.number)!;
			return v.hold?.card === n || v.waiting?.card === n || v.status?.card === n;
		});
	const seen = new Set<number>();
	for (const c of [...input.issues, ...input.closedCards]) {
		if (seen.has(c.number)) continue;
		seen.add(c.number);
		if (!c.labels.includes('decision') || !TRUSTED_AUTHORS.includes(c.author)) continue;
		const v = views.get(c.number) ?? viewOf(c);
		if (v.overtaken !== null || v.state === 'settled') continue;
		const base = { number: c.number, title: c.title };
		const replace = `then npm run status -- ${c.number} overtaken <new card>`;
		if (v.state === 'revising') {
			const note = v.status?.note ? ` (${v.status.note})` : '';
			out.push({
				...base,
				kind: 'revising',
				since: v.status?.since ?? v.status?.updated ?? null,
				action: `file the revised card${note} naming #${c.number}, ${replace}`
			});
			continue;
		}
		if (!c.closedAt) continue;
		const decided = c.labels.find((l) => l.startsWith('decided:'));
		if (!decided) continue;
		const letter = decided.slice('decided:'.length).toUpperCase();
		const options = parseOptions(c.body) ?? [];
		if (letter === talkLetter(options)) {
			out.push({
				...base,
				kind: 'talk',
				since: c.closedAt,
				action: `David chose ${letter} (${TALK_TO_TOWER}): ask him in chat, npm run status -- ${c.number} revising "<what he wants>", file the revised card, ${replace}`
			});
			continue;
		}
		// Idea cards have their own follow-up list (Planned, not queued, #1293),
		// and an option titled `… (no follow-up)` needs no ticket.
		const title = options.find((o) => o.letter === letter)?.title;
		if (c.labels.includes('idea') || (title && NO_FOLLOW_UP.test(title))) continue;
		const closed = Date.parse(c.closedAt);
		if (Number.isNaN(closed) || input.now.getTime() - closed < FOLLOW_UP_GRACE_MS) continue;
		if (followedUp(c.number, closed)) continue;
		out.push({
			...base,
			kind: 'verdict',
			since: c.closedAt,
			action: `file the ticket or PR that carries out ${letter}${title ? ` (${title})` : ''}, naming #${c.number}; or, if it needs none or an older ticket carries it, npm run status -- ${c.number} settled "<why>"`
		});
	}
	if (input.open) {
		out.push(
			...staleHolds({
				issues: input.issues,
				open: input.open,
				closedAt: input.closedAt ?? new Map(),
				now: input.now
			})
		);
	}
	const t = (o: Owe) => (o.since === null ? Infinity : Date.parse(o.since) || Infinity);
	return out.sort(
		(a, b) =>
			OWE_KINDS.indexOf(a.kind) - OWE_KINDS.indexOf(b.kind) || t(a) - t(b) || a.number - b.number
	);
}

/**
 * The issues and PRs a ticket's hold waits on (#2016): `hold --on`, its card,
 * and every `#N` in its reason outside code, so the holds written before
 * `--on` count too. Empty when it is not held or names none.
 */
export function holdRefs(issue: Issue): number[] {
	const h = holdMark(issue);
	if (!h) return [];
	const out = new Set<number>([...(h.on ?? []), ...(h.card ? [h.card] : [])]);
	for (const m of prose(h.reason).matchAll(/#(\d+)(?!\d)/g)) out.add(Number(m[1]));
	out.delete(issue.number);
	return [...out].sort((a, b) => a - b);
}

const fmtDay = (iso: string) => iso.replace(/:\d\d(\.\d+)?Z$/, 'Z').replace('T', ' ');

/**
 * Holds that nothing re-checks any more (#2016), for Tower owes. Pure. A hold
 * whose every named ticket is closed (not in `open`) is listed, dated by the
 * last of them to close; one naming no ticket is listed once STALE_HOLD_DAYS
 * old. Unholding or holding again clears it. Only trusted tickets count.
 */
export function staleHolds(input: {
	issues: Issue[];
	open: ReadonlySet<number>;
	closedAt: ReadonlyMap<number, string>;
	now: Date;
}): Owe[] {
	const out: Owe[] = [];
	for (const i of input.issues) {
		if (!TRUSTED_AUTHORS.includes(i.author)) continue;
		const h = holdMark(i);
		if (!h) continue;
		const refs = holdRefs(i);
		const base = { kind: 'hold' as const, number: i.number, title: i.title };
		const recheck = `npm run status -- ${i.number} unhold`;
		if (refs.length > 0) {
			if (refs.some((n) => input.open.has(n))) continue;
			const times = refs.map((n) => input.closedAt.get(n));
			const known = times.filter((t): t is string => !!t && !Number.isNaN(Date.parse(t)));
			const last =
				known.length === times.length
					? known.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
					: null;
			out.push({
				...base,
				since: last,
				action: `stale hold: #${i.number} waited on ${refs.map((n) => `#${n}`).join(', ')}, closed ${last ? fmtDay(last) : '(date unknown)'}; ${recheck}, or hold it again on what it waits for now`
			});
			continue;
		}
		const at = h.at === null ? NaN : Date.parse(h.at);
		if (Number.isNaN(at) || input.now.getTime() - at < STALE_HOLD_DAYS * 86_400_000) continue;
		out.push({
			...base,
			since: h.at,
			action: `hold names no issue (held ${waited(h.at, input.now)}: ${h.reason}); re-check it: ${recheck}, or hold it again with --on <N>, or order it "after #N" instead`
		});
	}
	return out;
}

/** How long since `since`, as `2d 4h`, `5h 12m` or `12m`; `?` when unknown. */
export function waited(since: string | null, now: Date): string {
	const at = since === null ? NaN : Date.parse(since);
	if (Number.isNaN(at)) return '?';
	const mins = Math.max(0, Math.floor((now.getTime() - at) / 60_000));
	const d = Math.floor(mins / 1440);
	const h = Math.floor((mins % 1440) / 60);
	const m = mins % 60;
	return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export type Tier =
	'live-broken' | 'red-main' | 'follow-up' | 'review' | 'critical' | 'high' | 'bug' | 'task';
const TIERS: readonly Tier[] = [
	'live-broken',
	'red-main',
	'follow-up',
	'review',
	'critical',
	'high',
	'bug',
	'task'
];

export function tierOf(
	labels: string[]
): Exclude<Tier, 'live-broken' | 'red-main' | 'follow-up' | 'review'> | null {
	if (labels.includes('critical')) return 'critical';
	if (labels.includes('high')) return 'high';
	if (labels.includes('bug')) return labels.includes('low-priority') ? 'task' : 'bug';
	if (labels.includes('task')) return 'task';
	return null;
}

/** A bug saying a release broke the live game (#2793, docs/deploy.md): Tower titles it so. */
export function liveBroken(issue: Pick<Issue, 'labels' | 'title'>): boolean {
	return issue.labels.includes('bug') && /^live game broken:/i.test(issue.title);
}

export interface Slot {
	/**
	 * `follow-up`: needs a builder; `running`: a follow-up builder holds a live
	 * marker; `reviewing`: a reviewer's `pending` status is live (#1424).
	 */
	kind: 'claim' | 'follow-up' | 'running' | 'reviewing';
	/** The PR for a follow-up, else the issue. */
	number: number;
	issue: number | null;
	detail: string;
	/** A local builder holds (or will hold) it (#1316). */
	local?: boolean;
	/** AGY holds it: counts against AGY's slots, not Claude's (#3487). */
	agy?: boolean;
	/** A reviewer holds it: counts against REVIEW_CAP, not CAP. */
	review?: boolean;
}

export interface Item {
	tier: Tier;
	/** A `low-priority` bug (#1809): ranked in the task tier, shown as `[bug, low-priority]`. */
	low?: boolean;
	/** The PR for a follow-up, else the issue. */
	number: number;
	issue: number | null;
	title: string;
	detail?: string;
	/** Machine-only: needs a local slot (#1316). */
	local?: boolean;
	/** Offered to AGY, on the PC (#3487); only on `next` items. */
	agy?: boolean;
	/** Position in the queue, from 1; only on queued items. */
	position?: number;
}

export interface Plan {
	/** David's `pause`, or Keel's shutdown (#2794): nothing new starts. */
	stop?: Stop;
	/**
	 * Non-bug tickets that could start now, whatever the caps say, without the
	 * ones Keel and Mach opened for themselves. Empty starts the silence timer.
	 */
	backlog: number[];
	/**
	 * Non-bug tickets under a live claim, without Keel's and Mach's own, and
	 * when each claim began (null if unknown). A claim made between two silence
	 * ticks never shows in `backlog`, so the timer reads this too (#3149).
	 */
	claimed: { number: number; since: string | null }[];
	/** Builder slots, Claude's and AGY's together. */
	cap: number;
	/** Of those, AGY's (#3487). */
	agyCap: number;
	localCap: number;
	reviewCap: number;
	/** Where the worker numbers came from (#3487); absent when the caller set them. */
	workersFrom?: string;
	/** AGY slots free. */
	agyFree: number;
	/** Review slots free: REVIEW_CAP less reviewers in flight. */
	reviewFree: number;
	at: string;
	inFlight: Slot[];
	/** Claude's builder slots free. */
	free: number;
	next: Item[];
	queue: Item[];
	skipped: { number: number; reason: string }[];
	/** Planned work with no ticket (#1293). */
	planned: Orphan[];
	/** Everything waiting on David's word (#1354). */
	waiting: Wait[];
	/** Experimental toggles to settle (#1433). */
	toggles: ToggleToSettle[];
	/** Decision cards Tower owes a revision or a follow-up (#1447). */
	owes: Owe[];
}

/** The whole dispatch, from what GitHub says now. Pure. */
export function plan(input: {
	/** From `factoryStop`, read off the control thread. */
	stop?: Stop | null;
	/** Every open issue (not PRs). */
	issues: Issue[];
	/** Open agent PRs: `issue-*` and `claude/*` heads in this repo, drafts included. */
	prs: (AgentPr & { title?: string })[];
	/** Numbers of every open issue and PR, for "after #N". */
	open: ReadonlySet<number>;
	now: Date;
	/** The worker numbers, from the pace file or the code (#3487). */
	workers?: Workers;
	/** Builder slots, AGY's included; over `workers`, for tests. */
	cap?: number;
	localCap?: number;
	reviewCap?: number;
	/** From `plannedNotQueued` (#1293). */
	planned?: Orphan[];
	/** From `togglesToSettle` (#1433). */
	toggles?: ToggleToSettle[];
	/** Closed decision cards, with `closedAt` (#1447). */
	closedCards?: Issue[];
	/** The other issues and PRs read, open or closed (#1447). */
	mentions?: Mention[];
	/** When the closed issues and PRs a hold names closed (#2016). */
	closedAt?: ReadonlyMap<number, string>;
}): Plan {
	const agyCap = input.workers?.agy ?? AGY_CAP;
	const cap = input.cap ?? (input.workers?.claude ?? CAP) + agyCap;
	const claudeCap = cap - agyCap;
	const localCap = input.localCap ?? LOCAL_CAP;
	const reviewCap = input.reviewCap ?? input.workers?.review ?? REVIEW_CAP;
	const byNumber = new Map(input.issues.map((i) => [i.number, i]));
	const claims = new Map<number, Claim>();
	for (const i of input.issues) {
		const c = liveClaim(i.comments, input.now);
		if (c) claims.set(i.number, c);
	}

	const inFlight: Slot[] = [];
	for (const i of input.issues) {
		const c = claims.get(i.number);
		if (c && i.labels.includes('in-progress')) {
			inFlight.push({
				kind: 'claim',
				number: i.number,
				issue: i.number,
				detail: `${c.who} run=${c.run} until ${c.until}`,
				local: onPc(c.who) || machineOnly(i),
				...(c.who === AGY_BUILDER ? { agy: true } : {})
			});
		}
	}
	const busy = inFlight.filter((s) => !s.agy).length;

	const redBugs = redMainBugs(input.issues);
	const redBugNumbers = new Set(redBugs.map((b) => b.number));
	const parked: { number: number; reason: string }[] = [];
	const followUps: Item[] = [];
	const withPr = new Set<number>();
	const builderPrs = input.prs.filter((p) => isAgentBranch(p.headRef));
	for (const pr of [...builderPrs].sort((a, b) => a.number - b.number)) {
		const issue = issueOfBranch(pr.headRef);
		if (issue !== null) withPr.add(issue);
		if (issue !== null && claims.has(issue)) continue;
		const running = liveFollowUp(pr.comments ?? [], input.now);
		if (running) {
			const review = REVIEW_RUN.test(running.run);
			inFlight.push({
				kind: 'running',
				number: pr.number,
				issue,
				detail: `${running.who} run=${running.run} until ${running.until}`,
				// By who runs it, not by its ticket: a machine-only ticket's fixer
				// works in the cloud and leaves the PC's slots alone.
				local: onPc(running.who),
				...(running.who === AGY_BUILDER && !review ? { agy: true } : {}),
				review
			});
			continue;
		}
		const trouble = pr.draft ? [] : prTrouble(pr);
		if (trouble.length === 0) continue;
		const bug = waitsOnRedMain(pr, redBugs);
		if (bug !== null) {
			parked.push({ number: pr.number, reason: `red main: waits on #${bug}` });
			continue;
		}
		const detail = trouble.join(', ');
		inFlight.push({ kind: 'follow-up', number: pr.number, issue, detail });
		followUps.push({
			tier: 'follow-up',
			number: pr.number,
			issue,
			title: pr.title ?? byNumber.get(issue ?? -1)?.title ?? '',
			detail
		});
	}

	// Reviews (#1424): every open agent PR, `claude/*` heads too. One under
	// way holds a slot; one waiting is started from the free slots before new
	// tickets.
	const reviews: Item[] = [];
	const slotted = new Set(inFlight.filter((s) => s.kind !== 'claim').map((s) => s.number));
	for (const pr of [...input.prs].sort((a, b) => a.number - b.number)) {
		if (slotted.has(pr.number) || pr.draft || !pr.review?.needed) continue;
		const issue = issueOfBranch(pr.headRef);
		if (issue !== null && claims.has(issue)) continue;
		if (
			pr.review.state === 'pending' &&
			pr.headSha &&
			reviewRunning(pr.statuses ?? [], pr.headSha, input.now)
		) {
			inFlight.push({
				kind: 'reviewing',
				number: pr.number,
				issue,
				detail: pr.review.why.join('; '),
				review: true
			});
			continue;
		}
		const why =
			pr.review.state === 'pending'
				? awaitsReview({ ...pr, review: { ...pr.review, state: 'none' } })
				: awaitsReview(pr);
		if (why === null) continue;
		reviews.push({
			tier: 'review',
			number: pr.number,
			issue,
			title: pr.title ?? byNumber.get(issue ?? -1)?.title ?? '',
			detail: why
		});
	}

	const skipped: { number: number; reason: string }[] = [...parked];
	const fresh: Item[] = [];
	for (const i of input.issues) {
		const base = tierOf(i.labels);
		const tier = liveBroken(i)
			? 'live-broken'
			: base !== null && redBugNumbers.has(i.number)
				? 'red-main'
				: base;
		const reason = !TRUSTED_AUTHORS.includes(i.author)
			? `opened by ${i.author}`
			: i.labels.includes('autonomy-control')
				? 'autonomy-control'
				: i.labels.includes('decision')
					? 'decision card'
					: i.labels.includes(REPRO_FAILED)
						? 'repro-failed: its builder could not reproduce it'
						: tier === null
							? 'not a task or bug'
							: hold(i) !== null
								? `held: ${hold(i)}`
								: claims.has(i.number)
									? `claimed by ${claims.get(i.number)!.who}`
									: i.labels.includes('in-progress') && !everClaimed(i.comments)
										? 'in-progress with no claim comment'
										: withPr.has(i.number)
											? 'has an open PR'
											: heldBack(i, input.open);
		if (reason) {
			skipped.push({ number: i.number, reason });
			continue;
		}
		fresh.push({
			tier: tier!,
			low: i.labels.includes('bug') && tier === 'task',
			number: i.number,
			issue: i.number,
			title: i.title,
			local: machineOnly(i)
		});
	}
	const backlog = fresh
		.map((f) => byNumber.get(f.number)!)
		.filter((i) => !i.labels.includes('bug') && !isCrewOwn(i.body))
		.map((i) => i.number)
		.sort((a, b) => a - b);
	const claimed = input.issues
		.filter(
			(i) =>
				claims.has(i.number) &&
				TRUSTED_AUTHORS.includes(i.author) &&
				!i.labels.includes('bug') &&
				!isCrewOwn(i.body)
		)
		.map((i) => ({ number: i.number, since: viewOf(i).claimAt }))
		.sort((a, b) => a.number - b.number);
	fresh.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.number - b.number);

	const reviewers = inFlight.filter((s) => s.review).length;
	const agyBusy = inFlight.filter((s) => s.agy).length;
	const free = Math.max(0, claudeCap - (inFlight.length - reviewers - agyBusy));
	const agyFree = Math.max(0, agyCap - agyBusy);
	const reviewFree = Math.max(0, reviewCap - reviewers);
	// Follow-ups already hold their slots in the count; they start first, up
	// to the cap less the builders at work (live claims and running follow-ups).
	// New work fills the free slots.
	const running = inFlight.filter((s) => s.kind === 'running' && !s.review && !s.agy).length;
	const followRoom = Math.max(0, claudeCap - busy - running);
	// Local builders already running hold local slots (#1316). A machine-only
	// item with no local slot left is skipped, so cloud-able work moves up.
	let localRoom = Math.max(0, localCap - inFlight.filter((s) => s.local).length);
	const next: Item[] = [];
	const queued: Item[] = [];
	const take = (items: Item[], room: number): number => {
		let taken = 0;
		for (const item of items) {
			if (item.local && localRoom <= 0) {
				skipped.push({ number: item.number, reason: LOCAL_FULL });
			} else if (!input.stop && taken < room) {
				next.push(item);
				taken++;
				if (item.local) localRoom--;
			} else queued.push(item);
		}
		return taken;
	};
	// A broken live game first (#2793): its fix PR's follow-up, else the bug. It
	// may take the slot a waiting follow-up holds in the count, so stuck PRs
	// never crowd it out; only running work does.
	const liveBug = (n: number | null) => {
		const i = byNumber.get(n ?? -1);
		return i !== undefined && TRUSTED_AUTHORS.includes(i.author) && liveBroken(i);
	};
	const liveFix = followUps.filter((i) => liveBug(i.issue));
	const live = fresh.filter((i) => i.tier === 'live-broken');
	const fixTaken = take(liveFix, followRoom);
	const liveTaken = take(live, followRoom - fixTaken);
	// Then the red-main bug (#1678): nothing merges until it is fixed, so it too
	// may take the slot a waiting follow-up holds.
	const redTaken = take(
		fresh.filter((i) => i.tier === 'red-main'),
		followRoom - fixTaken - liveTaken
	);
	take(
		followUps.filter((i) => !liveFix.includes(i)),
		followRoom - fixTaken - liveTaken - redTaken
	);
	take(
		[...reviews].sort((a, b) => Number(liveBug(b.issue)) - Number(liveBug(a.issue))),
		reviewFree
	);
	// AGY's own slots (#3487): the first ready tickets, past any kept for Claude,
	// while the PC has room. A ticket not taken here waits its turn below for a
	// Claude slot.
	const tickets = fresh.filter((i) => i.tier !== 'live-broken' && i.tier !== 'red-main');
	const forAgy = input.stop
		? []
		: tickets
				.filter((i) => fitsAgy(byNumber.get(i.number)!))
				.slice(0, Math.min(agyFree, localRoom));
	next.push(...forAgy.map((i) => ({ ...i, local: true, agy: true })));
	localRoom -= forAgy.length;
	take(
		tickets.filter((i) => !forAgy.includes(i)),
		free - liveTaken - redTaken
	);
	const queue = queued.map((item, k) => ({
		...item,
		position: k + 1
	}));
	return {
		cap,
		agyCap,
		localCap,
		reviewCap,
		...(input.workers ? { workersFrom: input.workers.from } : {}),
		agyFree: input.stop ? 0 : agyFree,
		reviewFree: input.stop ? 0 : reviewFree,
		at: input.now.toISOString(),
		inFlight,
		...(input.stop ? { stop: input.stop } : {}),
		backlog,
		claimed,
		free: input.stop ? 0 : free,
		next,
		queue: input.stop ? [] : queue,
		skipped: skipped.sort((a, b) => a.number - b.number),
		planned: input.planned ?? [],
		waiting: waitingOnDavid(input),
		toggles: input.toggles ?? [],
		owes: towerOwes({
			issues: input.issues,
			closedCards: input.closedCards ?? [],
			mentions: input.mentions ?? [],
			now: input.now,
			open: input.open,
			closedAt: input.closedAt ?? new Map()
		})
	};
}

/** `[agy]` for AGY's work, `[local]` for any other on David's PC. */
const pcTag = (x: { local?: boolean; agy?: boolean }) =>
	x.agy ? ' [agy]' : x.local ? ' [local]' : '';

function line(item: Item): string {
	if (item.tier === 'follow-up') {
		const on = item.issue === null ? '' : ` for #${item.issue}`;
		return `PR #${item.number}${on}: follow-up (${item.detail}) ${item.title}`.trimEnd();
	}
	if (item.tier === 'review') {
		const on = item.issue === null ? '' : ` for #${item.issue}`;
		return `PR #${item.number}${on}: review, review-brief.md (${item.detail}) ${item.title}`.trimEnd();
	}
	return `#${item.number} [${item.low ? 'bug, low-priority' : item.tier}]${pcTag(item)} ${item.title}`;
}

export function render(p: Plan): string {
	const local = p.inFlight.filter((s) => s.local).length;
	const reviewers = p.inFlight.filter((s) => s.review).length;
	const agy = p.inFlight.filter((s) => s.agy).length;
	// AGY is left out of the counts while it has no slot and no work.
	const showAgy = p.agyCap > 0 || agy > 0;
	const out = [
		...(p.stop
			? [
					p.stop.kind === 'shutdown'
						? `PAUSED: ${shutdownLine(p.stop)}. Start nothing, bugs included.`
						: 'PAUSED by David. No new starts until resume on #43.'
				]
			: []),
		`Dispatch at ${p.at}, CAP ${p.cap}, LOCAL_CAP ${p.localCap}, REVIEW_CAP ${p.reviewCap}`,
		...(p.workersFrom
			? [
					`Workers: Claude ${p.cap - p.agyCap}, AGY ${p.agyCap}, review ${p.reviewCap}, from ${p.workersFrom}`
				]
			: []),
		'',
		`In flight: ${p.inFlight.length - reviewers} building, ${reviewers} reviewing (local ${local} of ${p.localCap}${showAgy ? `, AGY ${agy} of ${p.agyCap}` : ''})`
	];
	for (const s of p.inFlight) {
		const pr = `  PR #${s.number}${s.issue === null ? '' : ` (#${s.issue})`}${pcTag(s)}`;
		out.push(
			s.kind === 'claim'
				? `  #${s.number}${pcTag(s)} claimed: ${s.detail}`
				: s.kind === 'running'
					? `${pr} ${s.review ? 'review' : 'follow-up'} running: ${s.detail}`
					: s.kind === 'reviewing'
						? `${pr} review under way: ${s.detail}`
						: `${pr} needs a follow-up: ${s.detail}`
		);
	}
	out.push(
		'',
		showAgy
			? `Free slots: ${p.free} Claude, ${p.agyFree} AGY, ${p.reviewFree} review`
			: `Free slots: ${p.free} building, ${p.reviewFree} review`,
		'',
		'Next (start these, nothing else):'
	);
	if (p.next.length === 0) out.push('  (nothing)');
	p.next.forEach((item, k) => out.push(`  ${k + 1}. ${line(item)}`));
	out.push('', 'Queue:');
	if (p.queue.length === 0) out.push('  (empty)');
	for (const item of p.queue) out.push(`  ${item.position}. ${line(item)}`);
	out.push('', 'Skipped:');
	for (const s of p.skipped) out.push(`  #${s.number}: ${s.reason}`);
	out.push('', 'Planned, not queued (file or reopen each):');
	if (p.planned.length === 0) out.push('  (none)');
	for (const o of p.planned) out.push(`  ${o.where}`, `    ${o.detail}`);
	out.push('', 'Tower owes (clear these before starting new work):');
	if (p.owes.length === 0) out.push('  (nothing)');
	const now = new Date(p.at);
	for (const o of p.owes) {
		out.push(
			`  #${o.number} [${o.kind}] waited ${waited(o.since, now)}: ${o.title}`.trimEnd(),
			`    -> ${o.action}`
		);
	}
	out.push('', 'Waiting on David (Tower messages him when this changes):');
	if (p.waiting.length === 0) out.push('  (nothing)');
	const label: Record<WaitKind, string> = {
		decision: 'decision card',
		draft: 'draft PR',
		hold: 'held',
		release: 'released',
		red: 'red PR'
	};
	for (const w of p.waiting) {
		const ref = `${w.pr ? 'PR ' : ''}#${w.number}`;
		const card =
			(w.needsCard ? ' [needs a card]' : '') + (w.notVisible ? ' [card not yet visible]' : '');
		out.push(
			`  ${ref} [${label[w.kind]}]${card} waited ${waited(w.since, now)}: ${w.title}`.trimEnd(),
			`    -> ${w.action}`
		);
	}
	out.push('', 'Toggles to settle (file a cleanup ticket, or a card if the choice is open):');
	if (p.toggles.length === 0) out.push('  (none)');
	for (const t of p.toggles) {
		out.push(`  ${t.label} (?${t.param}=, #${t.issue}): ${t.why.join(', ')}`);
	}
	return out.join('\n');
}

// --- GitHub, read-only --------------------------------------------------------

/** What the last run kept (null: nothing), and where this run's goes. */
export interface Remembered {
	cache: TicketCache | null;
	keep(cache: TicketCache): void;
}

export async function readGithub(
	repo: string,
	token: string,
	now: Date,
	raw: Send = plainFetch,
	remembered?: Remembered
): Promise<Plan> {
	const send = patientFetch(raw);
	/** GitHub's clock at its latest answer, so a wrong local one cannot matter. */
	let clock = 0;
	async function get<T>(path: string): Promise<T> {
		const res = await send(`https://api.github.com/repos/${repo}${path}`, {
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-dispatch'
			}
		});
		if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
		clock = Date.parse(res.headers.get('date') ?? '') || clock;
		return (await res.json()) as T;
	}
	async function pages<T>(path: string): Promise<T[]> {
		const out: T[] = [];
		const sep = path.includes('?') ? '&' : '?';
		for (let page = 1; page <= 10; page++) {
			const rows = await get<T[]>(`${path}${sep}per_page=100&page=${page}`);
			out.push(...rows);
			if (rows.length < 100) break;
		}
		return out;
	}

	type RawIssue = {
		number: number;
		title: string;
		body?: string | null;
		user: { login: string } | null;
		labels: { name: string }[];
		pull_request?: unknown;
		created_at?: string;
		updated_at?: string;
		closed_at?: string | null;
		/** How many comments it has. */
		comments?: number;
	};
	const toComment = (c: RawComment): IssueComment => ({
		author: c.user?.login ?? '',
		body: c.body ?? '',
		...(c.created_at ? { at: c.created_at } : {})
	});
	const rows = await pages<RawIssue>('/issues?state=open');
	const reads = new TicketReads(repo, pages, () => clock, remembered?.cache ?? null);
	await reads.start(rows);
	const byNumber = new Map(rows.map((r) => [r.number, r]));
	const open = new Set(rows.map((r) => r.number));
	const titles = new Map(rows.map((r) => [r.number, r.title]));
	const opened = new Map(rows.map((r) => [r.number, r.created_at]));
	const issues: Issue[] = [];
	for (const r of rows.filter((r) => !r.pull_request)) {
		const author = r.user?.login ?? '';
		const comments = TRUSTED_AUTHORS.includes(author)
			? (await reads.comments(r)).map(toComment)
			: [];
		issues.push({
			number: r.number,
			title: r.title,
			author,
			labels: r.labels.map((l) => l.name),
			body: r.body ?? '',
			comments,
			...(r.created_at ? { createdAt: r.created_at } : {})
		});
	}

	// PRs, mergeability and checks are read the way the merge sweep reads them.
	const sweep = githubDeps(repo, token, undefined, send);
	// A red main (#1678): with an open red-ci bug, read what each red PR fails.
	const redOpen = redMainBugs(issues).length > 0;
	async function failedTests(job: CheckRun): Promise<string[]> {
		const res = await raw(`https://api.github.com/repos/${repo}/actions/jobs/${job.id}/logs`, {
			headers: {
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-dispatch'
			}
		});
		if (!res.ok) throw new Error(`job log ${res.status}`);
		return failedTestsIn(await res.text());
	}
	const prs: (AgentPr & { title?: string })[] = [];
	for (const pr of await sweep.listOpenPrs()) {
		if (pr.headRepo !== repo || !isAgentBranch(pr.headRef ?? '')) continue;
		const title = titles.get(pr.number);
		const createdAt = opened.get(pr.number);
		const comments = (await reads.comments(byNumber.get(pr.number) ?? { number: pr.number })).map(
			toComment
		);
		const base = {
			number: pr.number,
			headRef: pr.headRef ?? '',
			labels: pr.labels ?? [],
			comments,
			...(title ? { title } : {}),
			...(createdAt ? { createdAt } : {})
		};
		const fresh = pr.draft ? null : await sweep.getPr(pr.number);
		if (!fresh || fresh.draft) {
			prs.push({ ...base, draft: true, mergeableState: 'draft', runs: [] });
			continue;
		}
		const statuses: ReviewStatus[] = [];
		const gate = await readReviewGate(
			{
				prFiles: (n) => sweep.prFiles(n),
				reviewStatuses: async (sha) => {
					statuses.push(...(await sweep.reviewStatuses(sha)));
					return statuses;
				}
			},
			pr,
			fresh.headSha
		);
		const runs = await sweep.checkRuns(fresh.headSha);
		const failing = redOpen ? await failingRun(runs, failedTests, () => {}) : null;
		prs.push({
			...base,
			...(failing ? { failingTests: failing.keys } : {}),
			mergeableState: fresh.mergeableState,
			runs,
			headSha: fresh.headSha,
			statuses,
			review: { needed: gate.needed, why: gate.why, state: gate.state }
		});
	}
	// Tower owes (#1447): closed decision cards and the closed tickets that
	// may name them, read back OWES_WINDOW_DAYS by last update. `pages` stops at
	// 1,000 rows, so the last updated come first: by creation, an old card
	// answered today would fall off the end (#2513). A follow-up filed after a
	// verdict was updated after it too, so it is read with its card.
	const since = new Date(now.getTime() - OWES_WINDOW_DAYS * 86_400_000).toISOString();
	const closedRows = await pages<RawIssue>(
		`/issues?state=closed&sort=updated&direction=desc&since=${since}`
	);
	const closedCards: Issue[] = [];
	for (const r of closedRows) {
		const author = r.user?.login ?? '';
		const labels = r.labels.map((l) => l.name);
		if (r.pull_request || !labels.includes('decision') || !TRUSTED_AUTHORS.includes(author)) {
			continue;
		}
		if (!labels.some((l) => l.startsWith('decided:'))) continue;
		closedCards.push({
			number: r.number,
			title: r.title,
			author,
			labels,
			body: r.body ?? '',
			comments: (await reads.comments(r)).map(toComment),
			...(r.created_at ? { createdAt: r.created_at } : {}),
			...(r.closed_at ? { closedAt: r.closed_at } : {})
		});
	}
	// Stale holds (#2016): when each closed ticket a hold names closed. The
	// window above has most of them; the rest are read one by one.
	const closedAt = new Map<number, string>();
	for (const r of closedRows) if (r.closed_at) closedAt.set(r.number, r.closed_at);
	for (const n of new Set(issues.flatMap(holdRefs))) {
		if (open.has(n) || closedAt.has(n)) continue;
		try {
			const r = await get<RawIssue & { state: string }>(`/issues/${n}`);
			if (r.state === 'closed' && r.closed_at) closedAt.set(n, r.closed_at);
		} catch {
			// Not found: listed with its date unknown.
		}
	}
	const mentions = [...rows.filter((r) => r.pull_request), ...closedRows]
		.filter((r) => TRUSTED_AUTHORS.includes(r.user?.login ?? ''))
		.map((r) => ({
			number: r.number,
			body: `${r.title}\n${r.body ?? ''}`,
			...(r.created_at ? { createdAt: r.created_at } : {}),
			...(r.closed_at ? { closedAt: r.closed_at } : {})
		}));
	const workers = await paceWorkers();
	const commands = await pages<{
		user: { login: string; id: number } | null;
		body: string;
		created_at: string;
		performed_via_github_app?: { slug: string } | null;
	}>('/issues/43/comments');
	const planned = plannedNotQueued(readPlans(await closedIdeas()));
	const toggles = await toggleIssues();
	const kept = reads.kept();
	if (kept) remembered?.keep(kept);
	return plan({
		stop: factoryStop(
			commands.map((c) => ({
				author: c.user?.login ?? '',
				at: c.created_at,
				userId: c.user?.id ?? 0,
				body: c.body,
				viaApp: c.performed_via_github_app?.slug ?? null
			}))
		),
		issues,
		prs,
		open,
		now,
		workers,
		closedCards,
		mentions,
		closedAt,
		planned,
		toggles
	});

	/** Keel's worker numbers (#3487); a failed read never stops dispatch. */
	async function paceWorkers(): Promise<Workers> {
		return withAgyUsage(await paceFile(), await usageText(), now);
	}

	/** Tower's usage.json on keel-data (#4512); null when it cannot be read. */
	async function usageText(): Promise<string | null> {
		try {
			const file = await get<{ content?: string }>(`/contents/${USAGE_FILE}?ref=${PACE_BRANCH}`);
			return Buffer.from(file.content ?? '', 'base64').toString('utf8');
		} catch {
			return null;
		}
	}

	async function paceFile(): Promise<Workers> {
		const code = { claude: CAP, agy: AGY_CAP, review: REVIEW_CAP };
		try {
			const file = await get<{ content?: string }>(`/contents/${PACE_FILE}?ref=${PACE_BRANCH}`);
			return readWorkers(Buffer.from(file.content ?? '', 'base64').toString('utf8'), now, code);
		} catch (e) {
			const message = (e as Error).message;
			if (/: 404 /.test(message)) return readWorkers(null, now, code);
			return codeWorkers(
				code,
				`${PACE_FILE} on ${PACE_BRANCH} could not be read (${message.split('\n')[0]!.slice(0, 120)})`
			);
		}
	}

	/** Each Experimental entry's issue, read as the app (#1433). */
	async function toggleIssues(): Promise<ToggleToSettle[]> {
		const read = new Map<number, ToggleIssue>();
		const unread = new Map<number, string>();
		const listed = new Map(closedRows.map((r) => [r.number, r]));
		for (const n of new Set(EXPERIMENTS.map((e) => e.issue))) {
			try {
				// The lists above answer most; only an older closed one takes a call.
				const row = byNumber.get(n) ?? listed.get(n);
				const r = row
					? { ...row, state: open.has(n) ? ('open' as const) : ('closed' as const) }
					: await get<RawIssue & { state: 'open' | 'closed' }>(`/issues/${n}`);
				read.set(n, {
					number: n,
					state: r.state,
					labels: r.labels.map((l) => l.name),
					...(r.created_at ? { createdAt: r.created_at } : {})
				});
			} catch (e) {
				// A 404 is listed as not found; anything else (rate limit, expired
				// token, 5xx, network) with its error, so it never reads as a typo.
				const message = (e as Error).message;
				if (!/: 404 /.test(message)) unread.set(n, message.slice(0, 120));
			}
		}
		return togglesToSettle(EXPERIMENTS, read, now, undefined, unread);
	}

	/** Closed `idea` cards answered A or C, with their events and comments. */
	async function closedIdeas(): Promise<ClosedIdea[]> {
		const out: ClosedIdea[] = [];
		for (const r of await pages<RawIssue>('/issues?state=closed&labels=idea')) {
			const labels = r.labels.map((l) => l.name);
			if (r.pull_request || !labels.some((l) => l === 'decided:a' || l === 'decided:c')) continue;
			const events = await reads.events(r);
			const comments = (await reads.comments(r)).map((c) => ({
				author: c.user?.login ?? '',
				userId: c.user?.id ?? 0,
				body: c.body ?? '',
				viaApp: c.performed_via_github_app?.slug ?? null
			}));
			out.push({
				number: r.number,
				title: r.title,
				labels,
				comments,
				reopened: events.some((e) => e.event === 'reopened'),
				closedByPr: events.some((e) => e.event === 'closed' && !!e.commit_id)
			});
		}
		return out;
	}
}

/** The specs and the cut list, read from this checkout. */
function readPlans(ideas: ClosedIdea[]) {
	const root = fileURLToPath(new URL('../../', import.meta.url));
	const dir = `${root}docs/superpowers/specs/`;
	const specs = readdirSync(dir)
		.filter((f) => f.endsWith('.md'))
		.map((file) => ({ file, text: readFileSync(dir + file, 'utf8') }));
	return { ideas, specs, cutList: readFileSync(`${root}CutList.md`, 'utf8') };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const json = process.argv.includes('--json');
	const file = fileURLToPath(new URL('../../.dispatch-cache.json', import.meta.url));
	const remembered: Remembered = {
		cache: loadCache(file, APP.repo),
		keep(cache) {
			try {
				saveCache(file, cache);
			} catch (e) {
				// The next run reads everything again.
				console.error(`dispatch cache not saved: ${(e as Error).message}`);
			}
		}
	};
	const noCache = process.argv.includes('--no-cache');
	const calls = countCalls();
	try {
		const { token } = await mintInstallationToken();
		const p = await readGithub(
			APP.repo,
			token,
			new Date(),
			calls.send,
			noCache ? undefined : remembered
		);
		console.log(json ? JSON.stringify(p, null, 2) : render(p));
	} catch (e) {
		const error = (e as Error).message;
		console.log(json ? JSON.stringify({ error }) : `dispatch failed: ${error}`);
	}
	// The calls it made (#2975); on stderr with --json, so stdout stays JSON.
	(json ? console.error : console.log)(`\n${calls.line()}`);
	process.exitCode = 0;
}
