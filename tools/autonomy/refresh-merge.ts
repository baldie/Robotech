// The merge step of `npm run pr:refresh` (#1189), shared with the merge
// sweep's own refresh (#1415) and tested on temporary git repos.
//
// Merges `origin/main` (or `base`) into the checked-out branch, resolving only
// what needs no judgement: a baseline PNG takes main's, an append-only file
// keeps both sides (refresh.ts). Then runs ci:fast (pr:refresh) or its checks
// without the tests (the sweep, #3805) and commits. It never pushes.
//
// Note on GitHub's mergeability (#1415): `.gitattributes` gives Taste.md and
// CutList.md git's `union` merge driver, so a local merge keeps both sides'
// lines without stopping. GitHub's mergeable_state ignores merge drivers, so it
// calls such a PR `dirty` although `git merge` here is clean (PR #1412,
// 2026-12-14). That is why the sweep runs the real merge to decide, rather than
// trusting mergeable_state.
//
// Throws Stop (merge aborted, tree clean) on a code conflict or a red ci:fast;
// the message is the cause the sweep puts on the PR.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterCiFast } from './ci-retry.ts';
import { keepBothSides, planConflicts } from './refresh.ts';

/** A reason a follow-up builder is needed; exit 2 in the scripts. */
export class Stop extends Error {}

type Env = NodeJS.ProcessEnv;
const DEFAULT_ENV = (): Env => ({ ...process.env, GIT_LFS_SKIP_SMUDGE: '1' });

function gitIn(cwd: string, env: Env) {
	return (args: string[], allowFail = false): { status: number; out: string } => {
		const r = spawnSync('git', args, { cwd, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
		const status = r.status ?? 1;
		const all = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
		if (status !== 0 && !allowFail) throw new Error(`git ${args.join(' ')} failed: ${all}`);
		return { status, out: (r.stdout ?? '').trim() || all };
	};
}

/** Puts the PR's branch in the working tree, exactly as GitHub has it. */
export function checkOutBranch(cwd: string, ref: string, env: Env = DEFAULT_ENV()): void {
	const git = gitIn(cwd, env);
	if (git(['status', '--porcelain', '--untracked-files=no']).out !== '') {
		throw new Error('the working tree has changes; run from a clean checkout');
	}
	git(['fetch', 'origin', 'main', ref]);
	const current = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;
	if (current !== ref) {
		const local = git(['rev-parse', '--verify', '--quiet', `refs/heads/${ref}`], true).status === 0;
		git(local ? ['switch', ref] : ['switch', '-c', ref, '--track', `origin/${ref}`]);
	}
	git(['merge', '--ff-only', `origin/${ref}`]);
	if (git(['rev-list', '--count', `origin/${ref}..HEAD`]).out !== '0') {
		throw new Error(`local ${ref} has commits GitHub does not; push or drop them first`);
	}
}

/** Pushes HEAD to the branch, never forced: if it moved, someone else is on it. */
export function pushBranch(cwd: string, ref: string, env: Env = DEFAULT_ENV()): void {
	const git = gitIn(cwd, env);
	const r = git(['push', 'origin', `HEAD:refs/heads/${ref}`], true);
	if (r.status !== 0) {
		// The usual cause is the branch moving; a token without the
		// `workflows` permission is refused when the merge brings in a
		// change to .github/workflows. Git's own line says which.
		const why = r.out.split('\n').find((l) => /rejected|refusing|denied|error/i.test(l)) ?? '';
		throw new Stop(`push to ${ref} was refused; left as it was${why ? ` (${why.trim()})` : ''}`);
	}
}

export interface MergeOpts {
	/** The checkout, on the PR's branch, clean. */
	cwd: string;
	/** The branch name, for the commit message. */
	ref: string;
	/** What to merge in; default `origin/main`. A SHA pins the merge to the main head the sweep planned on. */
	base?: string;
	/** Runs `npm run ci:fast` on the merged tree, or the part of it `check` names. */
	ciFast(): { status: number; out: string };
	/** What `ciFast` runs, for the log and the reason it stopped; default `npm run ci:fast`. */
	check?: string;
	/** Runs one timed-out test file alone (#1356). */
	runAlone(file: string): { status: number; output: string };
	log(line: string): void;
	env?: Env;
}

export type MergeResult =
	{ merged: false } | { merged: true; resolved: string[]; retried: string[] };

export function mergeMain(o: MergeOpts): MergeResult {
	const base = o.base ?? 'origin/main';
	const check = o.check ?? 'npm run ci:fast';
	const git = gitIn(o.cwd, o.env ?? DEFAULT_ENV());

	if (git(['merge-base', '--is-ancestor', base, 'HEAD'], true).status === 0) {
		o.log(`${o.ref} already has ${base}`);
		return { merged: false };
	}
	const merge = git(['merge', '--no-ff', '--no-commit', base], true);
	const conflicted = git(['diff', '--name-only', '--diff-filter=U'])
		.out.split('\n')
		.filter(Boolean);
	if (merge.status !== 0 && conflicted.length === 0) {
		git(['merge', '--abort'], true);
		throw new Error(`git merge ${base} failed: ${merge.out}`);
	}
	// Whatever goes wrong from here (a Stop, or an install that fails inside
	// ciFast) leaves the tree clean for the next PR.
	try {
		const plan = planConflicts(conflicted);
		const abort = (reason: string): never => {
			git(['merge', '--abort'], true);
			throw new Stop(reason);
		};
		if (plan.code.length > 0) abort(`code conflicts with main: ${plan.code.join(', ')}`);
		for (const png of plan.baselines) {
			if (git(['checkout', '--theirs', '--', png], true).status !== 0) {
				abort(`${png} was deleted on one side`);
			}
			git(['add', '--', png]);
			o.log(`took main's ${png}`);
		}
		for (const file of plan.appendOnly) {
			const path = join(o.cwd, file);
			const out = keepBothSides(file, readFileSync(path, 'utf8'));
			if (!out.ok) abort(out.reason);
			else writeFileSync(path, out.text);
			git(['add', '--', file]);
			o.log(`kept both sides of ${file}`);
		}
		o.log(`${check} …`);
		const fast = o.ciFast();
		let retried: string[] = [];
		if (fast.status !== 0) {
			const verdict = afterCiFast(fast.out, (file) => {
				o.log(`ci:fast: ${file} only timed out; running it alone …`);
				return o.runAlone(file);
			});
			if (!verdict.ok) abort(`${check} failed on the merge: ${verdict.reason}`);
			else retried = verdict.retried;
			o.log(`ci:fast counted green: timed out under load, passed alone: ${retried.join(', ')}`);
		}
		const resolved = [...plan.baselines, ...plan.appendOnly];
		git([
			'commit',
			'-m',
			`Merge ${o.base ? `main (${base.slice(0, 7)})` : base} into ${o.ref} (pr:refresh, #1189)`,
			...(resolved.length
				? ['-m', `Resolved without a builder:\n${resolved.map((p) => `- ${p}`).join('\n')}`]
				: []),
			...(retried.length
				? [
						'-m',
						`ci:fast timed out under load on ${retried.join(', ')}; each passed alone (#1356).`
					]
				: [])
		]);
		return { merged: true, resolved, retried };
	} catch (e) {
		git(['merge', '--abort'], true);
		throw e;
	}
}
