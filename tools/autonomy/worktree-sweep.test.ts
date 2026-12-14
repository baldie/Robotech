import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	decide,
	normPath,
	parseWorktreeList,
	scopeOf,
	sweep,
	type GithubFacts,
	type WorktreeFacts
} from './worktree-sweep.ts';

const clean: WorktreeFacts = {
	path: '/home/d/Robotech-issue-1',
	branch: 'issue-1',
	scope: 'ours',
	current: false,
	locked: false,
	prunable: false,
	dirty: false,
	unpushed: 0,
	merged: true,
	github: { openPr: null, claim: null, inProgress: false }
};
const keepReason = (f: Partial<WorktreeFacts>) => {
	const v = decide({ ...clean, ...f });
	return v.action === 'keep' ? v.reason : v.action;
};

describe('decide', () => {
	it('removes a clean, pushed, unclaimed worktree and deletes its merged branch', () => {
		expect(decide(clean)).toEqual({ action: 'remove', deleteBranch: true });
	});
	it('keeps the branch when it is not in origin/main, or is main, or there is none', () => {
		expect(decide({ ...clean, merged: false })).toEqual({ action: 'remove', deleteBranch: false });
		expect(decide({ ...clean, branch: 'main' })).toEqual({ action: 'remove', deleteBranch: false });
		expect(decide({ ...clean, branch: null })).toEqual({ action: 'remove', deleteBranch: false });
	});
	it("never touches David's checkout, the refresh worktree, others' folders or its own", () => {
		expect(keepReason({ scope: 'main' })).toBe('main checkout');
		expect(keepReason({ scope: 'refresh' })).toBe('Robotech-refresh');
		expect(keepReason({ scope: 'outside' })).toMatch(/outside/);
		expect(keepReason({ current: true })).toMatch(/runs in it/);
		expect(keepReason({ locked: true })).toBe('locked');
	});
	it('keeps uncommitted or unpushed work, and anything it cannot read', () => {
		expect(keepReason({ dirty: true })).toBe('uncommitted changes');
		expect(keepReason({ unpushed: 1 })).toBe('1 commit on no origin branch');
		expect(keepReason({ unpushed: 3 })).toBe('3 commits on no origin branch');
		expect(keepReason({ dirty: null })).toMatch(/git status/);
		expect(keepReason({ unpushed: null })).toMatch(/git status/);
		expect(keepReason({ github: null })).toBe('could not read GitHub');
	});
	it('keeps a worktree an agent may still be on', () => {
		const gh = clean.github!;
		expect(keepReason({ github: { ...gh, openPr: 12 } })).toBe('open PR #12');
		expect(keepReason({ github: { ...gh, claim: 'tower run=x' } })).toBe('live claim: tower run=x');
		expect(keepReason({ github: { ...gh, inProgress: true } })).toBe('issue is in-progress');
	});
	it('leaves a worktree whose folder is gone to git worktree prune', () => {
		expect(decide({ ...clean, prunable: true, dirty: null })).toEqual({ action: 'prune' });
	});
});

describe('scopeOf', () => {
	const main = '/home/d/Robotech';
	it('reads siblings named like the checkout, and folders inside it, as ours', () => {
		expect(scopeOf(main, main, false)).toBe('main');
		expect(scopeOf('/home/d/Robotech/', main, false)).toBe('main');
		expect(scopeOf('/home/d/Robotech-issue-12', main, false)).toBe('ours');
		expect(scopeOf('/home/d/Robotech/.claude/worktrees/a', main, false)).toBe('ours');
		expect(scopeOf('/home/d/Robotech-refresh', main, false)).toBe('refresh');
		expect(scopeOf('/home/d/.codex/worktrees/x/Robotech', main, false)).toBe('outside');
		expect(scopeOf('/home/d/Other', main, false)).toBe('outside');
		expect(scopeOf('/home/d/Robotech-a/b', main, false)).toBe('outside');
	});
	it('matches Windows and Git Bash spellings of the same folder', () => {
		const win = 'C:/Users/David/Robotech';
		expect(scopeOf('c:\\users\\david\\Robotech', win, true)).toBe('main');
		expect(scopeOf('/c/Users/David/Robotech-issue-3', win, true)).toBe('ours');
		expect(scopeOf('C:\\Users\\David\\robotech-refresh', win, true)).toBe('refresh');
		expect(scopeOf('C:/Users/David/.codex/w/Robotech', win, true)).toBe('outside');
		expect(normPath('/c/x/', true)).toBe('c:/x');
	});
});

describe('parseWorktreeList', () => {
	it('reads branch, detached, locked and prunable entries', () => {
		const out = [
			'worktree /r/Robotech',
			'HEAD aaa',
			'branch refs/heads/main',
			'',
			'worktree /r/Robotech-x',
			'HEAD bbb',
			'detached',
			'locked reason here',
			'',
			'worktree /r/Robotech-y',
			'HEAD ccc',
			'branch refs/heads/issue-9',
			'prunable gitdir file points to non-existent location',
			''
		].join('\r\n');
		expect(parseWorktreeList(out)).toEqual([
			{
				path: '/r/Robotech',
				head: 'aaa',
				branch: 'main',
				bare: false,
				locked: false,
				prunable: false
			},
			{
				path: '/r/Robotech-x',
				head: 'bbb',
				branch: null,
				bare: false,
				locked: true,
				prunable: false
			},
			{
				path: '/r/Robotech-y',
				head: 'ccc',
				branch: 'issue-9',
				bare: false,
				locked: false,
				prunable: true
			}
		]);
	});
});

// End to end against real temp repos: an `origin` bare repo, a `Robotech`
// clone, and worktrees beside it in every state #1270 names.
describe('sweep on temp git repos', () => {
	let root: string;
	let repo: string;
	const git = (cwd: string, ...args: string[]) => {
		const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
		if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
		return r.stdout.trim();
	};
	// `git worktree list` spells paths with forward slashes on Windows too
	// (#1328), and the sweep reports them as git printed them; keep the test's
	// paths in the same spelling so they compare equal on both platforms.
	const fwd = (p: string) => p.replace(/\\/g, '/');
	const wt = (name: string, branch: string) => {
		const p = fwd(join(root, name));
		git(repo, 'worktree', 'add', '-q', '-b', branch, p, 'origin/main');
		return p;
	};
	const commit = (cwd: string, file: string) => {
		writeFileSync(join(cwd, file), file);
		git(cwd, 'add', file);
		git(cwd, 'commit', '-q', '-m', file);
	};
	const branches = () => git(repo, 'branch', '--format=%(refname:short)').split('\n');
	const paths: Record<string, string> = {};

	beforeAll(() => {
		root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-sweep-')));
		const origin = join(root, 'origin.git');
		git(root, 'init', '-q', '--bare', '-b', 'main', origin);
		repo = join(root, 'Robotech');
		git(root, 'clone', '-q', origin, repo);
		git(repo, 'config', 'user.name', 'test');
		git(repo, 'config', 'user.email', 'test@example.invalid');
		git(repo, 'config', 'commit.gpgsign', 'false');
		git(repo, 'checkout', '-q', '-b', 'main');
		commit(repo, 'a.txt');
		git(repo, 'push', '-q', '-u', 'origin', 'main');

		paths.merged = wt('Robotech-issue-1', 'issue-1');
		paths.pushed = wt('Robotech-issue-2', 'issue-2');
		commit(paths.pushed, 'b.txt');
		git(paths.pushed, 'push', '-q', 'origin', 'issue-2');
		paths.dirty = wt('Robotech-issue-3', 'issue-3');
		writeFileSync(join(paths.dirty, 'new.txt'), 'x');
		paths.ignored = wt('Robotech-issue-4', 'issue-4');
		writeFileSync(join(paths.ignored, '.gitignore'), '*.log\n');
		git(paths.ignored, 'add', '.gitignore');
		git(paths.ignored, 'commit', '-q', '-m', 'ignore');
		git(paths.ignored, 'push', '-q', 'origin', 'issue-4');
		writeFileSync(join(paths.ignored, 'build.log'), 'ignored, so not work');
		paths.unpushed = wt('Robotech-issue-5', 'issue-5');
		commit(paths.unpushed, 'c.txt');
		paths.pr = wt('Robotech-issue-6', 'issue-6');
		paths.refresh = wt('Robotech-refresh', 'refresh');
		mkdirSync(join(root, 'elsewhere'));
		paths.outside = wt('elsewhere/Robotech', 'codex');
		paths.gone = wt('Robotech-issue-7', 'issue-7');
		rmSync(paths.gone, { recursive: true, force: true });
		git(repo, 'fetch', '-q', 'origin');
		// ~40 git spawns: about 1 s alone, but slow on Windows under ci:fast's load.
	}, 60_000);
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	const github: GithubFacts = async (branch) => ({
		openPr: branch === 'issue-6' ? 66 : null,
		claim: null,
		inProgress: false
	});

	it('plans without changing anything on --dry-run', async () => {
		const r = await sweep({ repo, github, dryRun: true, caseless: false });
		expect(r.removed.map((x) => x.branch).sort()).toEqual(['issue-1', 'issue-2', 'issue-4']);
		expect(
			Object.values(paths)
				.filter((p) => p !== paths.gone)
				.every(existsSync)
		).toBe(true);
		expect(branches()).toContain('issue-1');
	});

	it('keeps it all when GitHub cannot be read', async () => {
		const r = await sweep({ repo, github: async () => null, dryRun: true, caseless: false });
		expect(r.removed).toEqual([]);
		expect(r.kept.find((k) => k.branch === 'issue-1')?.reason).toBe('could not read GitHub');
	});

	it('removes only the safe ones, deletes only merged branches, and says why it kept the rest', async () => {
		const r = await sweep({ repo, github, dryRun: false, caseless: false });
		expect(r.failed).toEqual([]);
		expect(r.removed).toEqual([
			{ path: paths.merged, branch: 'issue-1', branchDeleted: true },
			{ path: paths.pushed, branch: 'issue-2', branchDeleted: false },
			{ path: paths.ignored, branch: 'issue-4', branchDeleted: false }
		]);
		const why = Object.fromEntries(r.kept.map((k) => [k.branch ?? k.path, k.reason]));
		expect(why).toEqual({
			main: 'main checkout',
			'issue-3': 'uncommitted changes',
			'issue-5': '1 commit on no origin branch',
			'issue-6': 'open PR #66',
			refresh: 'Robotech-refresh',
			codex: "outside David's Robotech folders"
		});
		expect(r.pruned).toEqual([paths.gone]);
		expect([paths.merged, paths.pushed, paths.ignored].some((p) => existsSync(p!))).toBe(false);
		for (const k of ['dirty', 'unpushed', 'pr', 'refresh', 'outside'])
			expect(existsSync(paths[k]!)).toBe(true);
		expect(branches()).not.toContain('issue-1');
		expect(branches()).toContain('issue-2');
		expect(git(repo, 'worktree', 'list')).not.toContain('Robotech-issue-7');
	});

	it('never removes the worktree it runs in', async () => {
		const r = await sweep({
			repo,
			cwd: paths.pr!,
			github: async () => clean.github,
			dryRun: true,
			caseless: false
		});
		expect(r.kept.find((k) => k.branch === 'issue-6')?.reason).toBe('this sweep runs in it');
	});
});
