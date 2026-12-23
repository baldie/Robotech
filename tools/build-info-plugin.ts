import { execFileSync } from 'node:child_process';
import process from 'node:process';
import type { Plugin } from 'vite';

import {
	buildInfo,
	changesGame,
	DEV_BUILD,
	LOG_FORMAT,
	parseLog,
	type BuildInfo,
	type RawCommit
} from '../src/core/build/builds.ts';

/** The global the bundle reads (`src/ui/settings/build.ts`). */
export const BUILD_GLOBAL = '__ROBOTECH_BUILD__';

/**
 * The define's source text: the build as a JSON string parsed at run time, not
 * an object literal, so the boot-chunk guard can find it in the bundle and
 * leave its bytes out of the budget (#2784). It starts `JSON.parse("{"known":`,
 * which `BAKED_BUILD` in tools/budget/bootChunk.ts matches.
 */
export const bakedBuild = (info: BuildInfo): string =>
	`JSON.parse(${JSON.stringify(JSON.stringify(info))})`;

/** How many builds the menu's panel lists (#936). */
const KEEP = 5;
/**
 * How far back it reads to find KEEP builds that changed the game (#2012):
 * pipeline-only merges are dropped from the list, so it reads past them.
 */
const SCAN = 60;

type Git = (args: string[], timeout?: number) => string;

const runGit =
	(cwd: string): Git =>
	(args, timeout = 10_000) =>
		execFileSync('git', args, {
			cwd,
			encoding: 'utf8',
			timeout,
			stdio: ['ignore', 'pipe', 'ignore']
		});

/**
 * Vercel clones shallow, which cuts the first-parent count short. Deepen the
 * history once when the build runs on Vercel or CI (never on a dev machine,
 * where a fetch would be a surprise). The repo is public, so the plain HTTPS
 * URL works when the clone has no `origin`. Returns whether the history is
 * whole now.
 */
function deepen(git: Git, env: NodeJS.ProcessEnv): boolean {
	if (git(['rev-parse', '--is-shallow-repository']).trim() !== 'true') return true;
	if (!env['VERCEL'] && !env['CI'] && !env['BUILD_INFO_DEEPEN']) return false;
	const owner = env['VERCEL_GIT_REPO_OWNER'] ?? 'baldie';
	const slug = env['VERCEL_GIT_REPO_SLUG'] ?? 'Robotech';
	for (const remote of ['origin', `https://github.com/${owner}/${slug}.git`]) {
		try {
			git(['fetch', '--quiet', '--no-tags', '--unshallow', remote, 'HEAD'], 120_000);
			if (git(['rev-parse', '--is-shallow-repository']).trim() !== 'true') return true;
		} catch {
			// Try the next remote; failing both, the count is unknown, not wrong.
		}
	}
	return false;
}

/**
 * A merge commit's body is the PR's title only; the "Closes #N" lines live on
 * the branch it merged. Adds those lines, so a PR closing two issues names both.
 */
function withBranchLines(git: Git, commit: RawCommit): RawCommit {
	if (!commit.subject.startsWith('Merge pull request #')) return commit;
	try {
		const branch = git(['log', '--format=%B', `${commit.commit}^1..${commit.commit}^2`]);
		const closing = branch
			.split('\n')
			.filter((line) => /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d+/i.test(line));
		return closing.length > 0 ? { ...commit, body: [commit.body, ...closing].join('\n') } : commit;
	} catch {
		return commit;
	}
}

/**
 * Adds the files a first-parent commit changed (#2012). A commit whose parent
 * the clone lacks (shallow, or the root) keeps `files` undefined, which counts
 * as a game change: the list falls back to today's, never an empty one.
 */
function withFiles(git: Git, commit: RawCommit): RawCommit {
	try {
		const out = git(['diff', '--name-only', '--no-renames', `${commit.commit}^1`, commit.commit]);
		return { ...commit, files: out.split('\n').filter((line) => line.length > 0) };
	} catch {
		return commit;
	}
}

/** Commits newest first, with files, up to the one that makes `keep` game builds. */
function readCommits(git: Git, log: string, keep: number): RawCommit[] {
	const out: RawCommit[] = [];
	let game = 0;
	for (const commit of parseLog(log)) {
		const read = withFiles(git, commit);
		out.push(read);
		if (changesGame(read.files) && ++game >= keep) break;
	}
	return out;
}

/**
 * Reads the build from `main`'s first-parent history at HEAD. Any failure
 * (no git, no repository, a detached export) is the dev build, never an error.
 */
export function readBuildInfo(cwd: string, env: NodeJS.ProcessEnv = process.env): BuildInfo {
	try {
		const git = runGit(cwd);
		const whole = deepen(git, env);
		const log = git([
			'log',
			'--first-parent',
			'--abbrev=7',
			`-${SCAN}`,
			`--format=${LOG_FORMAT}`,
			'HEAD'
		]);
		const commits = readCommits(git, log, KEEP).map((commit) => withBranchLines(git, commit));
		const total = whole
			? Number(git(['rev-list', '--first-parent', '--count', 'HEAD']).trim())
			: null;
		return buildInfo(commits, Number.isFinite(total) ? total : null, KEEP);
	} catch {
		return DEV_BUILD;
	}
}

/**
 * Bakes the build (#936) into the bundle as a define: `vite build` reads git,
 * `vite dev` shows `dev`. No runtime call reaches GitHub.
 */
export function buildInfoPlugin(): Plugin {
	return {
		name: 'robotech-build-info',
		config(config, { command }) {
			const info = command === 'build' ? readBuildInfo(config.root ?? process.cwd()) : DEV_BUILD;
			return { define: { [BUILD_GLOBAL]: bakedBuild(info) } };
		}
	};
}
