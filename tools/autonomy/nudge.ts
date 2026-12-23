// The one buzz David gets (spec §3): when decision cards pile up, age, or block,
// at most once a day, as a comment on a pending decision.
// Runs in GitHub Actions with plain Node 26: erasable TypeScript, node: only.
//
// CLI: needs GH_TOKEN and GH_REPO; reads issues with `gh`, posts if due.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
	CONTROL_ISSUE,
	factoryStop,
	readTimer,
	recordedContact,
	shutdownAt,
	warning,
	type ControlComment
} from './shutdown.ts';

export interface OpenDecision {
	number: number;
	createdAt: string;
	blocking: boolean;
}

export const NUDGE_AT_COUNT = 5;
export const NUDGE_AT_DAYS = 7;
const DAY = 86_400_000;
/** Under 24h, so a late cron run yesterday cannot make today's skip. */
const MIN_GAP = 20 * 3_600_000;
const MARKER = '<!-- autonomy-nudge -->';
/** The login gh reports for comments made with a workflow's GITHUB_TOKEN. */
const BOT = 'github-actions';

/** When the workflow bot last nudged. Anyone else's marker is ignored. */
export function lastNudgeAt(
	comments: { author: string; body: string; createdAt: string }[]
): string | null {
	const own = comments.filter(
		(c) => (c.author === BOT || c.author === BOT + '[bot]') && c.body.includes(MARKER)
	);
	return (
		own
			.map((c) => c.createdAt)
			.sort()
			.at(-1) ?? null
	);
}

export function decideNudge(input: {
	decisions: OpenDecision[];
	now: string;
	lastNudgeAt: string | null;
}): { send: boolean; message: string } {
	const now = Date.parse(input.now);
	const ages = input.decisions.map((d) => ({ ...d, days: (now - Date.parse(d.createdAt)) / DAY }));
	const due =
		ages.length >= NUDGE_AT_COUNT ||
		ages.some((d) => d.days >= NUDGE_AT_DAYS) ||
		ages.some((d) => d.blocking);
	const recentlyNudged =
		input.lastNudgeAt !== null && now - Date.parse(input.lastNudgeAt) < MIN_GAP;
	const lines = [...ages]
		.sort((a, b) => b.days - a.days)
		.map((d) => `- #${d.number}, ${Math.floor(d.days)}d old${d.blocking ? ' — **blocking**' : ''}`);
	return {
		send: due && !recentlyNudged,
		message: [
			`@baldie ${ages.length} decision${ages.length === 1 ? '' : 's'} waiting. Answer each with a lone letter.`,
			'',
			...lines,
			'',
			MARKER
		].join('\n')
	};
}

/**
 * The shutdown warning (#2794), once on day 7 and once on day 13 of the silence
 * timer, or null. Scout sends its own; this one is the mention GitHub delivers,
 * since a cloud session posts as David and GitHub never notifies him of himself.
 */
export function shutdownNotice(comments: readonly ControlComment[], now: Date): string | null {
	const timer = readTimer(comments);
	if (timer.startedAt === null || factoryStop(comments)) return null;
	const contact = recordedContact(comments);
	if (contact && Date.parse(contact) > Date.parse(timer.startedAt)) return null;
	const days = (now.getTime() - Date.parse(timer.startedAt)) / DAY;
	if (days < 7) return null;
	const marker = `<!-- shutdown-notice ${days >= 13 ? 13 : 7} ${timer.startedAt} -->`;
	const sent = comments.some((c) => c.author === BOT + '[bot]' && c.body.includes(marker));
	return sent ? null : `${warning(shutdownAt(timer, now)!)}\n\n${marker}`;
}

function postShutdownNotice(): void {
	const rows = gh([
		'api',
		'--paginate',
		`repos/{owner}/{repo}/issues/${CONTROL_ISSUE}/comments?per_page=100`,
		'--jq',
		'.[] | {author:.user.login,userId:.user.id,viaApp:.performed_via_github_app.slug,body:.body,at:.created_at} | @json'
	]);
	const comments = rows
		.trim()
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line) as ControlComment);
	const body = shutdownNotice(comments, new Date());
	if (body) gh(['issue', 'comment', String(CONTROL_ISSUE), '--body', body]);
}

function gh(args: string[]): string {
	return execFileSync('gh', args, { encoding: 'utf8' });
}

// Keep one destination for the digest. Prefer a blocker, then the oldest card.
export function nudgeTarget(decisions: OpenDecision[]): number | undefined {
	return [...decisions].sort(
		(a, b) =>
			Number(b.blocking) - Number(a.blocking) ||
			Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
			a.number - b.number
	)[0]?.number;
}

function main(): void {
	try {
		postShutdownNotice();
	} catch (e) {
		// Never let the timer keep the daily digest from David.
		console.log(`shutdown notice skipped: ${(e as Error).message}`);
	}
	const decisions = (
		JSON.parse(
			gh([
				'issue',
				'list',
				'--label',
				'decision',
				'--state',
				'open',
				'--limit',
				'200',
				'--json',
				'number,createdAt,labels'
			])
		) as { number: number; createdAt: string; labels: { name: string }[] }[]
	).map((i) => ({
		number: i.number,
		createdAt: i.createdAt,
		blocking: i.labels.some((l) => l.name === 'blocking')
	}));
	const issue = nudgeTarget(decisions);
	const now = new Date().toISOString();
	if (issue === undefined || !decideNudge({ decisions, now, lastNudgeAt: null }).send) {
		console.log('no nudge due');
		return;
	}
	// The last destination may already be closed. Read recent bot markers across
	// the repo, keeping the existing cooldown even when the target changes.
	const since = new Date(Date.parse(now) - MIN_GAP).toISOString();
	const recent = gh([
		'api',
		'--paginate',
		`repos/{owner}/{repo}/issues/comments?since=${since}&per_page=100`,
		'--jq',
		`.[] | select(.user.login == "github-actions[bot]" and (.body | contains("${MARKER}"))) | {author:.user.login,body:.body,createdAt:.created_at} | @json`
	]);
	const last = lastNudgeAt(
		recent
			.trim()
			.split('\n')
			.filter(Boolean)
			.map((line) => JSON.parse(line))
	);
	const result = decideNudge({ decisions, now, lastNudgeAt: last });
	console.log(result.send ? `nudging on #${issue}` : 'no nudge due');
	if (result.send) gh(['issue', 'comment', String(issue), '--body', result.message]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main();
}
