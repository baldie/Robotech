// The one buzz David gets (spec §3): when decision cards pile up, age, or block,
// at most once a day, as a comment on the pinned autonomy-control issue.
// Runs in GitHub Actions with plain Node 26: erasable TypeScript, node: only.
//
// CLI: needs GH_TOKEN and GH_REPO; reads issues with `gh`, posts if due.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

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
	const own = comments.filter((c) => c.author === BOT && c.body.includes(MARKER));
	return own.length > 0 ? own[own.length - 1]!.createdAt : null;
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

function gh(args: string[]): string {
	return execFileSync('gh', args, { encoding: 'utf8' });
}

function main(): void {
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
	const control = JSON.parse(
		gh([
			'issue',
			'list',
			'--label',
			'autonomy-control',
			'--state',
			'open',
			'--limit',
			'1',
			'--json',
			'number'
		])
	) as { number: number }[];
	if (control.length === 0) throw new Error('no open issue labelled autonomy-control');
	const issue = control[0]!.number;
	const comments = JSON.parse(gh(['issue', 'view', String(issue), '--json', 'comments'])) as {
		comments: { author: { login: string } | null; body: string; createdAt: string }[];
	};
	const result = decideNudge({
		decisions,
		now: new Date().toISOString(),
		lastNudgeAt: lastNudgeAt(
			comments.comments.map((c) => ({
				author: c.author?.login ?? '',
				body: c.body,
				createdAt: c.createdAt
			}))
		)
	});
	console.log(result.send ? `nudging on #${issue}` : 'no nudge due');
	if (result.send) gh(['issue', 'comment', String(issue), '--body', result.message]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main();
}
