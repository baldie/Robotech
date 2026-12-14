// The frame-time trend's store (#1431): `perf/main.jsonl` on the
// `decision-media` branch, one JSON line per measured `main` commit, never on
// `main` (CLAUDE.md "Images for cards"). Read and appended with git plumbing,
// as `npm run shot -- --upload` pushes (tools/shot/upload.ts), so the working
// tree, the index and the checked-out branch are left alone, and a runner's
// checkout token (contents: write) is all it needs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MEDIA_BRANCH } from '../shot/upload.ts';

export const STORE_PATH = 'perf/main.jsonl';
const REF = 'refs/perf/media';

/** A runner has no git identity: the commit is the trend's own. */
const IDENTITY = {
	GIT_AUTHOR_NAME: process.env['GIT_AUTHOR_NAME'] ?? 'robotech-perf',
	GIT_AUTHOR_EMAIL: process.env['GIT_AUTHOR_EMAIL'] ?? 'robotech-perf@users.noreply.github.com',
	GIT_COMMITTER_NAME: process.env['GIT_COMMITTER_NAME'] ?? 'robotech-perf',
	GIT_COMMITTER_EMAIL:
		process.env['GIT_COMMITTER_EMAIL'] ?? 'robotech-perf@users.noreply.github.com'
};

function git(args: string[], env: NodeJS.ProcessEnv = {}, input?: string): string {
	const run = spawnSync('git', args, {
		encoding: 'utf8',
		input,
		env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', ...IDENTITY, ...env }
	});
	if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr || run.stdout}`);
	return run.stdout;
}

function fetchMedia(): void {
	git(['fetch', '--depth=1', 'origin', `+refs/heads/${MEDIA_BRANCH}:${REF}`]);
}

function readAt(ref: string): string {
	const run = spawnSync('git', ['show', `${ref}:${STORE_PATH}`], { encoding: 'utf8' });
	// No store yet: the first run starts it.
	return run.status === 0 ? run.stdout : '';
}

/** The store as it is on the branch now ('' before the first run). */
export function readStore(): string {
	try {
		fetchMedia();
		return readAt(REF);
	} finally {
		spawnSync('git', ['update-ref', '-d', REF]);
	}
}

/** The store with one line more, newline-terminated. */
export function appendLine(store: string, line: string): string {
	const body = store && !store.endsWith('\n') ? `${store}\n` : store;
	return `${body}${line}\n`;
}

/** Appends `line` to the store in one commit on the branch's head; retried if the branch moved. */
export function appendRun(line: string, message: string): void {
	const dir = mkdtempSync(join(tmpdir(), 'perf-index-'));
	try {
		for (let attempt = 1; ; attempt++) {
			fetchMedia();
			const env = { GIT_INDEX_FILE: join(dir, `index-${attempt}`) };
			git(['read-tree', REF], env);
			const blob = git(['hash-object', '-w', '--stdin'], {}, appendLine(readAt(REF), line)).trim();
			git(['update-index', '--add', '--cacheinfo', `100644,${blob},${STORE_PATH}`], env);
			const tree = git(['write-tree'], env).trim();
			const commit = git(['commit-tree', tree, '-p', REF, '-m', message]).trim();
			try {
				git(['push', 'origin', `${commit}:refs/heads/${MEDIA_BRANCH}`]);
				return;
			} catch (e) {
				if (attempt >= 4) throw e;
			}
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
		spawnSync('git', ['update-ref', '-d', REF]);
	}
}
