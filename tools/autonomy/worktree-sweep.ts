// `npm run worktrees:sweep [-- --dry-run]` (#1270): removes stale worktrees
// the same safe way on every queue sweep. David, 2026-12-13: "clean up the old
// worktrees and make that a part of normal practice".
//
// For every `git worktree list` entry it decides keep or remove (`decide`,
// pure, tested in worktree-sweep.test.ts). It never removes:
//   - the main checkout (David's own), `Robotech-refresh`, `Robotech-latest`
//     (the `npm run latest` server's checkout, #1378), `Robotech-nightly` (the
//     nightly perf run's builds, #3865), the worktree it runs
//     in, or anything outside David's Robotech folders (`~/.codex/...`);
//   - a locked worktree, or one whose status it cannot read;
//   - one with tracked changes or untracked files git does not ignore;
//   - one with commits on no `origin` branch (unpushed work);
//   - one whose branch has an open PR, or whose issue (`issue-<n>…`, else the
//     folder's `Robotech-<n>`) has a live claim, a live follow-up lease on any
//     of its open PRs, or the `in-progress` label: an agent may still be on it;
//   - one with a file modified in the last RECENT_HOURS (#1339): a builder
//     that has just made it may not have claimed or committed yet;
//   - one holding files under `assets/private/` (#1339): they are git-ignored
//     downloads (Sketchfab sources, #318), so removing it would lose them;
//   - anything at all when it cannot read GitHub (it keeps all and says so).
// Otherwise `git worktree remove --force`, and the local branch is deleted
// only when it is an ancestor of `origin/main`. `git worktree prune` at the
// end clears entries whose folder is already gone. It prints what it removed,
// what it kept and why. `--dry-run` prints the plan and changes nothing.
//
// Run it from any checkout of this repo. It fetches `origin` first (a failed
// fetch stops it: stale remote refs would make pushed work look unpushed, or
// the reverse). GitHub reads go through the Robotech Runner app, REST only.
// Plain `git` through spawnSync, no shell, so Git Bash on Windows and Linux
// behave the same. Exit 0 when it ran (whatever it kept), 1 when it could not.
import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { issueOfBranch, liveClaim, liveFollowUp, type IssueComment } from './dispatch.ts';

/** The worktree `pr:refresh` and the merge runner reuse; never swept. */
export const REFRESH_DIR = 'Robotech-refresh';
/** The worktree `npm run latest` builds and serves main from (#1378); never swept. */
export const LATEST_DIR = 'Robotech-latest';
/** The worktree the nightly perf run on David's PC builds in, old build and all (#3865); never swept. */
export const NIGHTLY_DIR = 'Robotech-nightly';
/** Branches never deleted, merged or not. */
const KEEP_BRANCHES: readonly string[] = ['main', 'master'];
/** A worktree with a file modified this recently is kept (#1339). */
export const RECENT_HOURS = 6;
/** Git-ignored downloads live here (#318); a worktree holding any is kept. */
export const PRIVATE_DIR = 'assets/private';
/** Folders not walked for modification times: only their own mtime counts. */
const NO_WALK: readonly string[] = ['.git', 'node_modules'];

/**
 * The issue a worktree builds: from its branch (`issue-1295`, `issue-1295-b`,
 * `issue-1295b`, through the dispatcher's `issueOfBranch`), else from its
 * folder (`Robotech-1295`, `Robotech-issue-1295-b`). Null when neither names one.
 */
export function issueOfWorktree(branch: string | null, path: string): number | null {
	const fromBranch = branch ? issueOfBranch(branch) : null;
	if (fromBranch !== null) return fromBranch;
	const m = /-(?:issue-)?(\d+)(?:b|-[^/\\]*)?$/.exec(path.replace(/[\\/]+$/, ''));
	return m ? Number(m[1]) : null;
}

/** One entry of `git worktree list --porcelain`. */
export interface WorktreeEntry {
	path: string;
	head: string | null;
	/** Short name (`issue-1270`), null when detached or bare. */
	branch: string | null;
	bare: boolean;
	locked: boolean;
	/** Git says its folder is gone. */
	prunable: boolean;
}

export function parseWorktreeList(porcelain: string): WorktreeEntry[] {
	const out: WorktreeEntry[] = [];
	for (const block of porcelain.replace(/\r\n/g, '\n').split(/\n\n+/)) {
		const lines = block.split('\n').filter(Boolean);
		const first = lines[0];
		if (!first?.startsWith('worktree ')) continue;
		const e: WorktreeEntry = {
			path: first.slice('worktree '.length),
			head: null,
			branch: null,
			bare: false,
			locked: false,
			prunable: false
		};
		for (const l of lines.slice(1)) {
			if (l.startsWith('HEAD ')) e.head = l.slice(5);
			else if (l.startsWith('branch ')) e.branch = l.slice(7).replace(/^refs\/heads\//, '');
			else if (l === 'bare') e.bare = true;
			else if (l === 'locked' || l.startsWith('locked ')) e.locked = true;
			else if (l === 'prunable' || l.startsWith('prunable ')) e.prunable = true;
		}
		out.push(e);
	}
	return out;
}

/**
 * A path in one comparable form: forward slashes, no trailing slash, and on
 * Windows a lower-case drive letter and Git Bash's `/c/...` read as `c:/...`.
 * Case-folded whole when `caseless` (Windows file systems).
 */
export function normPath(p: string, caseless: boolean): string {
	let s = p.replace(/\\/g, '/').replace(/\/+$/, '');
	if (caseless) {
		const bash = /^\/([a-zA-Z])(\/|$)/.exec(s);
		if (bash) s = `${bash[1]}:/${s.slice(3)}`;
		s = s.toLowerCase();
	}
	return s || '/';
}

export type Scope = 'main' | 'refresh' | 'latest' | 'nightly' | 'outside' | 'ours';

/**
 * Where a worktree sits relative to the main checkout `main`. Ours: inside the
 * main checkout, or a sibling folder named like it (`Robotech-issue-1270`
 * beside `Robotech`). Everything else is someone else's (`~/.codex/...`).
 */
export function scopeOf(path: string, main: string, caseless: boolean): Scope {
	const p = normPath(path, caseless);
	const m = normPath(main, caseless);
	if (p === m) return 'main';
	const slash = m.lastIndexOf('/');
	const parent = m.slice(0, slash);
	const name = m.slice(slash + 1);
	const refresh = caseless ? REFRESH_DIR.toLowerCase() : REFRESH_DIR;
	if (p === `${parent}/${refresh}`) return 'refresh';
	const latest = caseless ? LATEST_DIR.toLowerCase() : LATEST_DIR;
	if (p === `${parent}/${latest}`) return 'latest';
	const nightly = caseless ? NIGHTLY_DIR.toLowerCase() : NIGHTLY_DIR;
	if (p === `${parent}/${nightly}`) return 'nightly';
	if (p.startsWith(`${m}/`)) return 'ours';
	if (p.startsWith(`${parent}/`)) {
		const sibling = p.slice(parent.length + 1);
		if (!sibling.includes('/') && sibling.startsWith(name)) return 'ours';
	}
	return 'outside';
}

/** Everything the decision reads about one worktree. Null means unreadable. */
export interface WorktreeFacts {
	path: string;
	branch: string | null;
	scope: Scope;
	/** The worktree this sweep runs in. */
	current: boolean;
	locked: boolean;
	prunable: boolean;
	/** Tracked changes or untracked files not ignored. */
	dirty: boolean | null;
	/** Commits on HEAD that no `origin/*` ref holds. */
	unpushed: number | null;
	/** The branch is an ancestor of `origin/main`. */
	merged: boolean;
	/** Hours since its newest file changed; null when unreadable (#1339). */
	ageHours: number | null;
	/** Files under `assets/private/`; null when unreadable (#1339). */
	privateFiles: number | null;
	/** GitHub facts; null when GitHub could not be read. */
	github: {
		openPr: number | null;
		/** `who run=<id>` of a live claim on the worktree's issue. */
		claim: string | null;
		/** `who run=<id>` of a live follow-up lease on one of its issue's PRs. */
		followUp: string | null;
		inProgress: boolean;
	} | null;
}

export type Verdict =
	| { action: 'keep'; reason: string }
	| { action: 'prune' }
	| { action: 'remove'; deleteBranch: boolean };

/** Keep or remove one worktree. Pure: every safety rule of #1270 lives here. */
export function decide(f: WorktreeFacts): Verdict {
	const keep = (reason: string): Verdict => ({ action: 'keep', reason });
	if (f.scope === 'main') return keep('main checkout');
	if (f.scope === 'refresh') return keep(REFRESH_DIR);
	if (f.scope === 'latest') return keep(`${LATEST_DIR} (npm run latest)`);
	if (f.scope === 'nightly') return keep(`${NIGHTLY_DIR} (the nightly perf run)`);
	if (f.scope === 'outside') return keep("outside David's Robotech folders");
	if (f.current) return keep('this sweep runs in it');
	if (f.locked) return keep('locked');
	if (f.prunable) return { action: 'prune' };
	if (f.dirty === null || f.unpushed === null) return keep('could not read its git status');
	if (f.dirty) return keep('uncommitted changes');
	if (f.unpushed > 0)
		return keep(`${f.unpushed} commit${f.unpushed === 1 ? '' : 's'} on no origin branch`);
	if (f.privateFiles === null) return keep(`could not read ${PRIVATE_DIR}/`);
	if (f.privateFiles > 0)
		return keep(
			`${f.privateFiles} ignored file${f.privateFiles === 1 ? '' : 's'} under ${PRIVATE_DIR}/`
		);
	if (f.ageHours === null) return keep('could not read its file times');
	if (f.ageHours < RECENT_HOURS)
		return keep(`modified ${f.ageHours.toFixed(1)} h ago (under ${RECENT_HOURS} h)`);
	if (f.github === null) return keep('could not read GitHub');
	if (f.github.openPr !== null) return keep(`open PR #${f.github.openPr}`);
	if (f.github.claim) return keep(`live claim: ${f.github.claim}`);
	if (f.github.followUp) return keep(`live follow-up: ${f.github.followUp}`);
	if (f.github.inProgress) return keep('issue is in-progress');
	const deleteBranch = f.branch !== null && f.merged && !KEEP_BRANCHES.includes(f.branch);
	return { action: 'remove', deleteBranch };
}

// ---------------------------------------------------------------------------
// The impure half: git and GitHub.

export interface Git {
	(args: string[], cwd?: string): { ok: boolean; out: string; err: string };
}

export function gitIn(repo: string): Git {
	return (args, cwd = repo) => {
		const r = spawnSync('git', args, {
			cwd,
			encoding: 'utf8',
			env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
			shell: false
		});
		return {
			ok: r.status === 0,
			out: (r.stdout ?? '').trim(),
			err: (r.stderr ?? r.error?.message ?? '').trim()
		};
	};
}

/** GitHub facts for one branch and its issue, or null when GitHub cannot be read. */
export type GithubFacts = (
	branch: string | null,
	issue: number | null
) => Promise<WorktreeFacts['github']>;

/**
 * Newest modification time (ms) of anything in the worktree: files, folders,
 * and the `.git` link, with `.git/` and `node_modules/` counted by their own
 * mtime only. Read before any `git status`, which can touch the index. Throws
 * on an unreadable folder; returns early once something is newer than `stopAt`.
 */
export function newestMtime(dir: string, stopAt = Infinity): number {
	let newest = lstatSync(dir).mtimeMs;
	const stack = [dir];
	while (stack.length && newest < stopAt) {
		const d = stack.pop()!;
		for (const ent of readdirSync(d, { withFileTypes: true })) {
			const p = join(d, ent.name);
			const t = lstatSync(p).mtimeMs;
			if (t > newest) newest = t;
			if (ent.isDirectory() && !NO_WALK.includes(ent.name)) stack.push(p);
		}
	}
	return newest;
}

/** Files under `<worktree>/assets/private/`, 0 when the folder is absent. */
export function countPrivate(worktree: string): number {
	const root = join(worktree, ...PRIVATE_DIR.split('/'));
	try {
		lstatSync(root);
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0;
		throw e;
	}
	let n = 0;
	const stack = [root];
	while (stack.length) {
		const d = stack.pop()!;
		for (const ent of readdirSync(d, { withFileTypes: true })) {
			if (ent.isDirectory()) stack.push(join(d, ent.name));
			else n++;
		}
	}
	return n;
}

/** The two #1339 file-system facts; null for whichever cannot be read. */
export function fileFacts(
	path: string,
	now: Date
): Pick<WorktreeFacts, 'ageHours' | 'privateFiles'> {
	const nowMs = now.getTime();
	let ageHours: number | null = null;
	let privateFiles: number | null = null;
	try {
		const newest = newestMtime(path, nowMs - RECENT_HOURS * 3_600_000);
		ageHours = Math.max(0, (nowMs - newest) / 3_600_000);
	} catch {
		/* unreadable: decide() keeps it */
	}
	try {
		privateFiles = countPrivate(path);
	} catch {
		/* unreadable: decide() keeps it */
	}
	return { ageHours, privateFiles };
}

/** Facts about one worktree, read with git. */
export function gitFacts(
	git: Git,
	e: WorktreeEntry
): Omit<WorktreeFacts, 'scope' | 'current' | 'github' | 'ageHours' | 'privateFiles'> {
	const base = { path: e.path, branch: e.branch, locked: e.locked, prunable: e.prunable };
	if (e.prunable) return { ...base, dirty: null, unpushed: null, merged: false };
	const status = git(['status', '--porcelain', '--untracked-files=all'], e.path);
	const ahead = git(['rev-list', '--count', 'HEAD', '--not', '--remotes=origin'], e.path);
	const merged =
		e.branch !== null &&
		git(['merge-base', '--is-ancestor', `refs/heads/${e.branch}`, 'refs/remotes/origin/main']).ok;
	const n = Number(ahead.out);
	return {
		...base,
		dirty: status.ok ? status.out.length > 0 : null,
		unpushed: ahead.ok && Number.isInteger(n) ? n : null,
		merged
	};
}

export interface SweepResult {
	removed: { path: string; branch: string | null; branchDeleted: boolean }[];
	kept: { path: string; branch: string | null; reason: string }[];
	pruned: string[];
	failed: { path: string; error: string }[];
}

/** Sweep the worktrees of the repo at `repo`. Fetch `origin` before calling. */
export async function sweep(opts: {
	repo: string;
	github: GithubFacts;
	dryRun: boolean;
	/** Where this runs; never removed. Defaults to `repo`. */
	cwd?: string;
	caseless?: boolean;
	/** The clock for file ages (#1339). Defaults to now. */
	now?: Date;
}): Promise<SweepResult> {
	const now = opts.now ?? new Date();
	const git = gitIn(opts.repo);
	const caseless = opts.caseless ?? process.platform === 'win32';
	const list = git(['worktree', 'list', '--porcelain']);
	if (!list.ok) throw new Error(`git worktree list failed: ${list.err}`);
	const entries = parseWorktreeList(list.out);
	const main = entries[0]?.path;
	if (!main) throw new Error('git worktree list printed no main checkout');
	const here = git(['rev-parse', '--show-toplevel'], opts.cwd ?? opts.repo);
	const current = here.ok ? normPath(real(here.out), caseless) : null;

	const res: SweepResult = { removed: [], kept: [], pruned: [], failed: [] };
	for (const e of entries) {
		const scope = scopeOf(e.path, main, caseless);
		const isCurrent = current !== null && normPath(real(e.path), caseless) === current;
		// Read nothing more about worktrees decide() keeps on scope alone.
		const early = decide({
			path: e.path,
			branch: e.branch,
			scope,
			current: isCurrent,
			locked: e.locked || e.bare,
			prunable: e.prunable,
			dirty: false,
			unpushed: 0,
			merged: false,
			ageHours: Infinity,
			privateFiles: 0,
			github: { openPr: null, claim: null, followUp: null, inProgress: false }
		});
		if (early.action === 'keep') {
			res.kept.push({ path: e.path, branch: e.branch, reason: early.reason });
			continue;
		}
		if (early.action === 'prune') {
			res.pruned.push(e.path);
			continue;
		}
		// File times first: git status may rewrite the index.
		const files = fileFacts(e.path, now);
		const facts = gitFacts(git, e);
		const needsGithub =
			facts.dirty === false &&
			facts.unpushed === 0 &&
			files.privateFiles === 0 &&
			files.ageHours !== null &&
			files.ageHours >= RECENT_HOURS;
		const v = decide({
			...facts,
			...files,
			scope,
			current: isCurrent,
			github: needsGithub ? await opts.github(e.branch, issueOfWorktree(e.branch, e.path)) : null
		});
		if (v.action === 'keep') {
			res.kept.push({ path: e.path, branch: e.branch, reason: v.reason });
			continue;
		}
		if (v.action === 'prune') {
			res.pruned.push(e.path);
			continue;
		}
		if (!opts.dryRun) {
			const rm = git(['worktree', 'remove', '--force', e.path]);
			if (!rm.ok) {
				res.failed.push({ path: e.path, error: rm.err });
				continue;
			}
		}
		let branchDeleted = false;
		if (v.deleteBranch && e.branch) {
			branchDeleted = opts.dryRun || git(['branch', '-D', e.branch]).ok;
		}
		res.removed.push({ path: e.path, branch: e.branch, branchDeleted });
	}
	if (!opts.dryRun) git(['worktree', 'prune']);
	return res;
}

function real(p: string): string {
	try {
		return realpathSync(p);
	} catch {
		return p;
	}
}

export function render(r: SweepResult, dryRun: boolean): string {
	const lines: string[] = [];
	const verb = dryRun ? 'would remove' : 'removed';
	const label = (path: string, branch: string | null) =>
		`${basename(path) || path}${branch ? ` [${branch}]` : ' [detached]'}`;
	lines.push(`${verb} ${r.removed.length}:`);
	for (const x of r.removed) {
		const b = x.branchDeleted ? ', branch deleted' : x.branch ? ', branch kept (not in main)' : '';
		lines.push(`  ${label(x.path, x.branch)}${b}  ${x.path}`);
	}
	lines.push(`kept ${r.kept.length}:`);
	for (const x of r.kept) lines.push(`  ${label(x.path, x.branch)}: ${x.reason}  ${x.path}`);
	if (r.pruned.length) {
		lines.push(`${dryRun ? 'would prune' : 'pruned'} ${r.pruned.length} (folder already gone):`);
		for (const p of r.pruned) lines.push(`  ${p}`);
	}
	if (r.failed.length) {
		lines.push(`failed ${r.failed.length}:`);
		for (const x of r.failed) lines.push(`  ${x.path}: ${x.error}`);
	}
	return lines.join('\n');
}

/** GitHub facts read once (open PR heads) and per issue, as the app. */
export function githubFacts(repo: string, token: string, now: Date): GithubFacts {
	async function get<T>(path: string): Promise<T> {
		const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-worktree-sweep'
			}
		});
		if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
		return (await res.json()) as T;
	}
	async function pages<T>(path: string): Promise<T[]> {
		const out: T[] = [];
		const sep = path.includes('?') ? '&' : '?';
		for (let page = 1; page <= 10; page++) {
			const rows = await get<T[]>(`${path}${sep}per_page=100&page=${page}`);
			out.push(...rows);
			if (rows.length < 100) break;
		}
		return out;
	}
	const comments = async (n: number): Promise<IssueComment[]> =>
		(await pages<{ user: { login: string } | null; body?: string }>(`/issues/${n}/comments`)).map(
			(c) => ({ author: c.user?.login ?? '', body: c.body ?? '' })
		);
	const lease = (c: { who: string; run: string; until: string } | null) =>
		c ? `${c.who} run=${c.run} until ${c.until}` : null;
	let heads: Promise<Map<string, number>> | null = null;
	const openHeads = () =>
		(heads ??= pages<{ number: number; head: { ref: string; repo: { full_name: string } | null } }>(
			'/pulls?state=open'
		).then(
			(rows) =>
				new Map(
					rows.filter((r) => r.head.repo?.full_name === repo).map((r) => [r.head.ref, r.number])
				)
		));
	return async (branch, issue) => {
		try {
			const open = await openHeads();
			const openPr = branch ? (open.get(branch) ?? null) : null;
			if (issue === null) return { openPr, claim: null, followUp: null, inProgress: false };
			const row = await get<{ state: string; labels: { name: string }[] }>(`/issues/${issue}`);
			const onIssue = await comments(issue);
			// A follow-up lease sits on a PR (#1182): any open PR for this issue,
			// whatever its head is called (`issue-1295` while this is `issue-1295-b`).
			let followUp = lease(liveFollowUp(onIssue, now));
			for (const [head, pr] of open) {
				if (followUp) break;
				if (issueOfBranch(head) === issue) followUp = lease(liveFollowUp(await comments(pr), now));
			}
			return {
				openPr,
				claim: lease(liveClaim(onIssue, now)),
				followUp,
				inProgress: row.state === 'open' && row.labels.some((l) => l.name === 'in-progress')
			};
		} catch (e) {
			console.error(`worktrees:sweep: GitHub: ${(e as Error).message}`);
			return null;
		}
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const dryRun = process.argv.includes('--dry-run');
	try {
		const repo = process.cwd();
		const fetched = gitIn(repo)(['fetch', '--quiet', '--prune', 'origin']);
		if (!fetched.ok) throw new Error(`git fetch origin failed: ${fetched.err}`);
		let github: GithubFacts;
		try {
			const { token } = await mintInstallationToken();
			github = githubFacts(APP.repo, token, new Date());
		} catch (e) {
			console.error(`worktrees:sweep: no app token (${(e as Error).message}); keeping all`);
			github = async () => null;
		}
		const r = await sweep({ repo, github, dryRun });
		console.log(render(r, dryRun));
		process.exitCode = r.failed.length ? 1 : 0;
	} catch (e) {
		console.error(`worktrees:sweep failed: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
