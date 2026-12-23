// What build-info-plugin.test.ts and build-info-plugin.sweep.test.ts share (#2713).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A tiny main: each PR is a branch with one file, merged with --no-ff, so the
 * history has the shape GitHub's merge button gives.
 */
export function repoWith(prs: { n: number; file: string }[]): string {
	const dir = mkdtempSync(join(tmpdir(), 'build-info-repo-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: dir,
			stdio: 'ignore',
			env: {
				...process.env,
				GIT_AUTHOR_NAME: 't',
				GIT_AUTHOR_EMAIL: 't@t',
				GIT_COMMITTER_NAME: 't',
				GIT_COMMITTER_EMAIL: 't@t'
			}
		});
	git('init', '-q', '-b', 'main');
	writeFileSync(join(dir, 'README.md'), 'x');
	git('add', '.');
	git('commit', '-q', '-m', 'root');
	for (const { n, file } of prs) {
		git('checkout', '-q', '-b', `issue-${n}`);
		mkdirSync(join(dir, file, '..'), { recursive: true });
		writeFileSync(join(dir, file), String(n));
		git('add', '.');
		git('commit', '-q', '-m', `Work for ${n}`);
		git('checkout', '-q', 'main');
		git(
			'merge',
			'-q',
			'--no-ff',
			`issue-${n}`,
			'-m',
			`Merge pull request #${n} from baldie/issue-${n}`,
			'-m',
			`PR ${n}`
		);
	}
	return dir;
}
