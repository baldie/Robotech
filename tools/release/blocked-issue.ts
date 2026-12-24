// The one open `release-blocked` issue (spec §4): created on the first failed
// boot check or promotion, updated in place on later ones, closed by the next
// good build.
import { execFileSync } from 'node:child_process';

export const LABEL = 'release-blocked';
const TITLES = {
	boot: 'Release blocked: the latest main build failed its boot check',
	promote: 'Release blocked: promotion to robocross.vercel.app failed'
} as const;
const MAX_ERRORS_CHARS = 20_000;

export interface Failure {
	ok: false;
	/** Which step failed. A promotion failure means the boot check passed. Default 'boot'. */
	stage?: 'boot' | 'promote';
	sha: string;
	url: string;
	reason: string;
	errors: string[];
	runUrl: string;
}
export type Outcome = { ok: true; sha: string } | Failure;

export interface IssueClient {
	findOpen(label: string): Promise<{ number: number } | null>;
	create(title: string, body: string, labels: string[]): Promise<number>;
	edit(n: number, title: string, body: string): Promise<void>;
	comment(n: number, body: string): Promise<void>;
	close(n: number): Promise<void>;
}

export function blockedBody(f: Failure, promoteEnabled: boolean): string {
	// A fence inside an error message would end ours early.
	let errors = f.errors.map((e) => e.replace(/`{3,}/g, "'''")).join('\n');
	if (errors.length > MAX_ERRORS_CHARS) {
		errors = `${errors.slice(0, MAX_ERRORS_CHARS)}\n… (${f.errors.length} errors, truncated)`;
	}
	const table = [
		`| | |`,
		`|---|---|`,
		`| Commit | \`${f.sha}\` |`,
		`| Deployment | ${f.url} |`,
		`| Run | ${f.runUrl} |`
	];
	if (f.stage === 'promote') {
		return [
			`Boot check passed; promotion to robocross.vercel.app failed: ${f.reason}`,
			'',
			'Production stays on whatever Vercel was serving before. The next passing `main` build tries the promotion again; check the Vercel project (token, Settings → Environments → Production) if it keeps failing.',
			'',
			...table,
			'',
			'This issue is updated in place on each failure and closed by the next build that passes and goes live.'
		].join('\n');
	}
	return [
		promoteEnabled
			? 'Production stays on the last good build until a newer `main` commit passes (once Vercel auto-assign is off: tools/autonomy/SETUP.md §4).'
			: '**Promotion is off, so this build is already live on robocross.vercel.app.** The gate only reports until auto-assign is handed to it (tools/autonomy/SETUP.md §4).',
		'',
		...table,
		'',
		`**Why:** ${f.reason}`,
		'',
		...(errors ? ['Console errors:', '', '```', errors, '```', ''] : []),
		'Reproduce locally: `npm run release:boot-check -- <url>`. This issue is updated in place on each failure and closed by the next passing build.'
	].join('\n');
}

export async function syncBlockedIssue(
	gh: IssueClient,
	outcome: Outcome,
	promoteEnabled = false
): Promise<'created' | 'updated' | 'closed' | 'none'> {
	const open = await gh.findOpen(LABEL);
	if (outcome.ok) {
		if (!open) return 'none';
		await gh.comment(
			open.number,
			promoteEnabled
				? `Fixed: \`${outcome.sha}\` passed the boot check and is live on robocross.vercel.app.`
				: `Fixed: \`${outcome.sha}\` passed the boot check.`
		);
		await gh.close(open.number);
		return 'closed';
	}
	const title = TITLES[outcome.stage ?? 'boot'];
	const body = blockedBody(outcome, promoteEnabled);
	if (open) {
		await gh.edit(open.number, title, body);
		return 'updated';
	}
	await gh.create(title, body, [LABEL]);
	return 'created';
}

/** Uses `gh` with GH_TOKEN and GH_REPO from the environment. */
export function ghIssueClient(): IssueClient {
	const gh = (args: string[], input?: string): string =>
		execFileSync('gh', args, { encoding: 'utf8', ...(input === undefined ? {} : { input }) });
	return {
		async findOpen(label) {
			const list = JSON.parse(
				gh([
					'issue',
					'list',
					'--label',
					label,
					'--state',
					'open',
					'--limit',
					'1',
					'--json',
					'number'
				])
			) as { number: number }[];
			return list[0] ?? null;
		},
		async create(title, body, labels) {
			const url = gh(
				['issue', 'create', '--title', title, '--body-file', '-', '--label', labels.join(',')],
				body
			).trim();
			return Number(url.split('/').pop());
		},
		async edit(n, title, body) {
			gh(['issue', 'edit', String(n), '--title', title, '--body-file', '-'], body);
		},
		async comment(n, body) {
			gh(['issue', 'comment', String(n), '--body-file', '-'], body);
		},
		async close(n) {
			gh(['issue', 'close', String(n), '--reason', 'completed']);
		}
	};
}
