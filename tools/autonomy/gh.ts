// The small slice of GitHub the autonomy tools need, behind an interface so
// tests can run against a fake. Backed by the `gh` CLI, which reads GH_TOKEN.
import { spawnSync } from 'node:child_process';
import type { IssueSpec } from './board.ts';
import type { LabelDef } from './labels.ts';

export interface GhClient {
	listLabels(): Promise<string[]>;
	createLabel(l: LabelDef): Promise<void>;
	listIssueBodies(): Promise<{ number: number; body: string }[]>;
	createIssue(s: IssueSpec): Promise<number>;
	closeIssue(n: number): Promise<void>;
}

function gh(args: string[], input?: string): string {
	const result = spawnSync('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
	if (result.error) throw result.error;
	if (result.status !== 0) {
		throw new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${result.stderr.trim()}`);
	}
	return result.stdout;
}

export function ghCli(repo: string): GhClient {
	return {
		listLabels: async () =>
			(
				JSON.parse(gh(['label', 'list', '--repo', repo, '--limit', '500', '--json', 'name'])) as {
					name: string;
				}[]
			).map((l) => l.name),
		createLabel: async (l) => {
			gh([
				'label',
				'create',
				l.name,
				'--repo',
				repo,
				'--color',
				l.color,
				'--description',
				l.description
			]);
		},
		listIssueBodies: async () =>
			JSON.parse(
				gh([
					'issue',
					'list',
					'--repo',
					repo,
					'--state',
					'all',
					'--limit',
					'5000',
					'--json',
					'number,body'
				])
			) as { number: number; body: string }[],
		createIssue: async (s) => {
			const args = ['issue', 'create', '--repo', repo, '--title', s.title, '--body-file', '-'];
			for (const label of s.labels) args.push('--label', label);
			const url = gh(args, s.body).trim();
			const number = Number(/\/issues\/(\d+)\s*$/.exec(url)?.[1]);
			if (!Number.isInteger(number)) throw new Error(`could not read issue number from: ${url}`);
			return number;
		},
		closeIssue: async (n) => {
			gh(['issue', 'close', String(n), '--repo', repo, '--reason', 'completed']);
		}
	};
}
