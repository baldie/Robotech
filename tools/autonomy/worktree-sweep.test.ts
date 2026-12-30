import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	decide,
	issueOfWorktree,
	normPath,
	RECENT_HOURS,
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
	ageHours: 48,
	privateFiles: 0,
	github: { openPr: null, claim: null, followUp: null, inProgress: false }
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
		expect(keepReason({ scope: 'latest' })).toBe('Robotech-latest (npm run latest)');
		expect(keepReason({ scope: 'nightly' })).toBe('Robotech-nightly (the nightly perf run)');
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
		expect(keepReason({ github: { ...gh, followUp: 'tower run=f' } })).toBe(
			'live follow-up: tower run=f'
		);
	});
	it('keeps a freshly touched worktree and one holding private downloads (#1339)', () => {
		expect(keepReason({ ageHours: 0.25 })).toBe(`modified 0.3 h ago (under ${RECENT_HOURS} h)`);
		expect(keepReason({ ageHours: RECENT_HOURS })).toBe('remove');
		expect(keepReason({ ageHours: null })).toMatch(/file times/);
		expect(keepReason({ privateFiles: 1 })).toBe('1 ignored file under assets/private/');
		expect(keepReason({ privateFiles: 3 })).toBe('3 ignored files under assets/private/');
		expect(keepReason({ privateFiles: null })).toMatch(/assets\/private/);
		// Kept even when GitHub says nobody holds it.
		expect(keepReason({ ageHours: 1, github: null })).toMatch(/modified/);
	});
	it('leaves a worktree whose folder is gone to git worktree prune', () => {
		expect(decide({ ...clean, prunable: true, dirty: null })).toEqual({ action: 'prune' });
	});
});

describe('issueOfWorktree', () => {
	it('reads the issue from the branch, else from the folder', () => {
		expect(issueOfWorktree('issue-1295', '/x/Robotech-a')).toBe(1295);
		expect(issueOfWorktree('issue-1295-b', '/x/Robotech-a')).toBe(1295);
		expect(issueOfWorktree('issue-1295b', '/x/Robotech-a')).toBe(1295);
		expect(issueOfWorktree(null, '/x/Robotech-1295')).toBe(1295);
		expect(issueOfWorktree('codex', 'C:\\x\\Robotech-issue-1295-b\\')).toBe(1295);
		expect(issueOfWorktree(null, '/x/Robotech-1295b')).toBe(1295);
		expect(issueOfWorktree('main', '/x/Robotech')).toBeNull();
		expect(issueOfWorktree(null, '/x/Robotech-refresh')).toBeNull();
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
		expect(scopeOf('/home/d/Robotech-latest', main, false)).toBe('latest');
		expect(scopeOf('/home/d/Robotech-latest-2', main, false)).toBe('ours');
		expect(scopeOf('/home/d/.codex/worktrees/x/Robotech', main, false)).toBe('outside');
		expect(scopeOf('/home/d/Other', main, false)).toBe('outside');
		expect(scopeOf('/home/d/Robotech-a/b', main, false)).toBe('outside');
	});
	it('matches Windows and Git Bash spellings of the same folder', () => {
		const win = 'C:/Users/David/Robotech';
		expect(scopeOf('c:\\users\\david\\Robotech', win, true)).toBe('main');
		expect(scopeOf('/c/Users/David/Robotech-issue-3', win, true)).toBe('ours');
		expect(scopeOf('C:\\Users\\David\\robotech-refresh', win, true)).toBe('refresh');
		expect(scopeOf('/c/Users/David/Robotech-latest', win, true)).toBe('latest');
		expect(scopeOf('/c/Users/David/Robotech-nightly', win, true)).toBe('nightly');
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
	// Every worktree here was just made; the #1270 cases read them on a clock
	// past RECENT_HOURS, so only the #1339 cases see them as fresh.
	const later = new Date(Date.now() + (RECENT_HOURS + 1) * 3_600_000);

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
		// Detached, clean and old: everything else about it says remove (#1378).
		paths.latest = fwd(join(root, 'Robotech-latest'));
		git(repo, 'worktree', 'add', '-q', '--detach', paths.latest, 'main');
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
		followUp: null,
		inProgress: false
	});

	it('plans without changing anything on --dry-run', async () => {
		const r = await sweep({ repo, github, dryRun: true, caseless: false, now: later });
		expect(r.removed.map((x) => x.branch).sort()).toEqual(['issue-1', 'issue-2', 'issue-4']);
		expect(
			Object.values(paths)
				.filter((p) => p !== paths.gone)
				.every(existsSync)
		).toBe(true);
		expect(branches()).toContain('issue-1');
	});

	it('keeps it all when GitHub cannot be read', async () => {
		const r = await sweep({
			repo,
			github: async () => null,
			dryRun: true,
			caseless: false,
			now: later
		});
		expect(r.removed).toEqual([]);
		expect(r.kept.find((k) => k.branch === 'issue-1')?.reason).toBe('could not read GitHub');
	});

	it('removes only the safe ones, deletes only merged branches, and says why it kept the rest', async () => {
		const r = await sweep({ repo, github, dryRun: false, caseless: false, now: later });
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
			[paths.latest!]: 'Robotech-latest (npm run latest)',
			codex: "outside David's Robotech folders"
		});
		expect(r.pruned).toEqual([paths.gone]);
		expect([paths.merged, paths.pushed, paths.ignored].some((p) => existsSync(p!))).toBe(false);
		for (const k of ['dirty', 'unpushed', 'pr', 'refresh', 'latest', 'outside'])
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
			caseless: false,
			now: later
		});
		expect(r.kept.find((k) => k.branch === 'issue-6')?.reason).toBe('this sweep runs in it');
	});
});

// #1339: a live builder's fresh worktree, and ignored downloads, are never swept.
describe('sweep keeps live and private worktrees (#1339)', () => {
	let root: string;
	let repo: string;
	const git = (cwd: string, ...args: string[]) => {
		const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
		if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
		return r.stdout.trim();
	};
	const fwd = (p: string) => p.replace(/\\/g, '/');
	const wt = (name: string, branch: string) => {
		const p = fwd(join(root, name));
		git(repo, 'worktree', 'add', '-q', '-b', branch, p, 'origin/main');
		return p;
	};
	const later = new Date(Date.now() + (RECENT_HOURS + 1) * 3_600_000);
	const paths: Record<string, string> = {};
	const asked: (number | null)[] = [];
	// GitHub as the dispatcher would read it: a live claim on 21 and 22, a live
	// follow-up lease on one of 23's PRs, nothing on the rest.
	const github: GithubFacts = async (_branch, issue) => {
		asked.push(issue);
		return {
			openPr: null,
			claim: issue === 21 || issue === 22 ? `tower-local run=ov-${issue} until later` : null,
			followUp: issue === 23 ? 'tower-cloud run=f-23 until later' : null,
			inProgress: false
		};
	};

	beforeAll(() => {
		root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-sweep-live-')));
		const origin = join(root, 'origin.git');
		git(root, 'init', '-q', '--bare', '-b', 'main', origin);
		repo = join(root, 'Robotech');
		git(root, 'clone', '-q', origin, repo);
		git(repo, 'config', 'user.name', 'test');
		git(repo, 'config', 'user.email', 'test@example.invalid');
		git(repo, 'config', 'commit.gpgsign', 'false');
		git(repo, 'checkout', '-q', '-b', 'main');
		writeFileSync(join(repo, '.gitignore'), 'assets/private/\n');
		git(repo, 'add', '.gitignore');
		git(repo, 'commit', '-q', '-m', 'ignore private');
		git(repo, 'push', '-q', '-u', 'origin', 'main');

		paths.fresh = wt('Robotech-issue-20', 'issue-20');
		paths.claimed = wt('Robotech-issue-21-b', 'issue-21-b');
		paths.folder = wt('Robotech-22', 'wip');
		paths.followUp = wt('Robotech-issue-23b', 'issue-23b');
		paths.private = wt('Robotech-issue-24', 'issue-24');
		mkdirSync(join(paths.private, 'assets', 'private', 'kit'), { recursive: true });
		writeFileSync(join(paths.private, 'assets', 'private', 'kit', 'model.glb'), 'download');
		writeFileSync(join(paths.private, 'assets', 'private', 'LICENSE.txt'), 'standard');
		paths.stale = wt('Robotech-issue-25', 'issue-25');
	}, 60_000);
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	const why = (r: Awaited<ReturnType<typeof sweep>>) =>
		Object.fromEntries(r.kept.map((k) => [k.branch ?? k.path, k.reason]));

	it('keeps a worktree made minutes ago, before its builder claims or commits', async () => {
		const r = await sweep({ repo, github, dryRun: true, caseless: false });
		expect(r.removed).toEqual([]);
		expect(why(r)['issue-20']).toMatch(/^modified 0\.\d h ago/);
		expect(why(r)['issue-25']).toMatch(/^modified/);
	});

	it('keeps the private one even when GitHub cannot be read, and keeps all then', async () => {
		const r = await sweep({
			repo,
			github: async () => null,
			dryRun: true,
			caseless: false,
			now: later
		});
		expect(r.removed).toEqual([]);
		expect(why(r)['issue-24']).toBe('2 ignored files under assets/private/');
		expect(why(r)['issue-25']).toBe('could not read GitHub');
	});

	it('keeps claimed, followed-up and private worktrees, reports why, and removes the stale one', async () => {
		const r = await sweep({ repo, github, dryRun: false, caseless: false, now: later });
		expect(r.failed).toEqual([]);
		// Past the recent window, the unclaimed fresh one is stale too.
		expect(r.removed).toEqual([
			{ path: paths.fresh, branch: 'issue-20', branchDeleted: true },
			{ path: paths.stale, branch: 'issue-25', branchDeleted: true }
		]);
		expect(why(r)).toEqual({
			main: 'main checkout',
			'issue-21-b': 'live claim: tower-local run=ov-21 until later',
			wip: 'live claim: tower-local run=ov-22 until later',
			'issue-23b': 'live follow-up: tower-cloud run=f-23 until later',
			'issue-24': '2 ignored files under assets/private/'
		});
		// The private worktree is never even asked about on GitHub.
		expect(asked).not.toContain(24);
		expect(asked).toEqual(expect.arrayContaining([20, 21, 22, 23, 25]));
		for (const k of ['claimed', 'folder', 'followUp', 'private'])
			expect(existsSync(paths[k]!)).toBe(true);
		expect(existsSync(join(paths.private!, 'assets', 'private', 'kit', 'model.glb'))).toBe(true);
		expect(existsSync(paths.stale!)).toBe(false);
	});
});
