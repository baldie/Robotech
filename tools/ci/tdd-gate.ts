// The TDD gate (#1557; multiplayer spec §11, rule 5). A PR that changes
// multiplayer code must hold a test-only commit (stubs allowed) before any code
// commit, and this proves it, so nobody has to be trusted:
//
//   1. The PR's own commits are its non-merge commits in base..head
//      (`pr:refresh` merges of main are skipped). CI checks out at depth 2, so
//      a shallow clone is deepened here until the merge base is in it.
//   2. The test phase starts at the first commit that touches a test file (it
//      may carry typed stubs) and runs through the test-only commits after it
//      (commits touching only prose are neutral); the first later commit that
//      changes code ends it. A commit before it that changes code is refused:
//      code before tests. The phase's last commit is the test commit.
//   3. The PR's changed test files run with Vitest's JSON reporter at the
//      merge base (to know which cases already existed), at the test commit
//      and at the head, each in a temporary worktree borrowing node_modules.
//   4. At the test commit: no collection or import error, and every case the
//      PR adds is there and fails on an assertion (`AssertionError`, not a
//      TypeError or a timeout). At the head: no error, and those cases pass.
//      A case first added later is refused unless the body has
//      `Late test: <name>: <reason>`.
//   5. A PR adding no behaviour says `No new behaviour: <reason>`. It then
//      needs a commit whose message holds `Mutation: <what it breaks>` and
//      `Pinned: <test file>`, changing one line of one non-test file, under
//      which the pinned test fails on an assertion; and a later commit putting
//      that file back, at which the pinned test passes.
//
// What it cannot see, whether a case failed for the *right* reason, is the
// reviewer's (tools/autonomy/review-brief.md): the failing messages are printed.
//
// A merge batch (#1776) is gated member by member, each with the lines its own
// body had, which the batch body carries (#1912): see runBatchGate.
//
// Runs inside `npm run ci:fast` only on a pull request in CI (the event file
// gives the base, head and body) or with `--tdd` locally, so the edit loop pays
// nothing. Standalone:
//
//   node tools/ci/tdd-gate.ts [--base origin/main] [--head HEAD] [--body-file f | --body text]
//
// Plain Node (erasable TypeScript, node: only, plus merge-batch.ts's batch helpers).
import { execFileSync, spawn } from 'node:child_process';
import {
	existsSync,
	lstatSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	unlinkSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

import { BATCH_PREFIX, parseBatchState, parseMemberTdd } from '../autonomy/merge-batch.ts';

export interface GateOptions {
	/** The repo to read. */
	cwd: string;
	/** The base branch or commit (the PR's target). */
	base: string;
	/** The PR's head commit. */
	head: string;
	/** The PR body: `Late test:` and `No new behaviour:` lines. */
	body: string;
	/** The node_modules the worktrees borrow; default `<cwd>/node_modules`. */
	nodeModules?: string;
}

export interface GateVerdict {
	status: 'skipped' | 'passed' | 'refused';
	lines: string[];
}

/** Multiplayer code: a change to a non-test file here puts the PR under the gate. */
export const MULTIPLAYER = [/^src\/core\/net\//, /^src\/server\//, /(^|\/)multiplayer(\/|\.|-|$)/i];

const isTest = (file: string) => /\.test\.[cm]?[jt]sx?$/.test(file);
/** Bakes read LFS and sweeps are slow: neither is where a behaviour's case lives. */
const isRunnable = (file: string) => isTest(file) && !/\.(bake|sweep)\.test\./.test(file);
const isProse = (file: string) =>
	/\.md$/i.test(file) || /^(docs|Decisions)\//.test(file) || file === 'CREDITS.md';
const isCode = (file: string) => !isTest(file) && !isProse(file);
const isGated = (file: string) => !isTest(file) && MULTIPLAYER.some((re) => re.test(file));

/** The pull request in CI's event file: the fields the gate reads. */
export interface PullRequestEvent {
	base?: { sha?: string; repo?: { full_name?: string } | null };
	head?: { sha?: string; ref?: string; repo?: { full_name?: string } | null };
	user?: { login?: string } | null;
	body?: string | null;
}

/** The app that opens merge batches (the sweep runs on Actions, so #1064's proxy does not apply). */
export const BATCH_AUTHOR = 'robotech-runner[bot]';

/**
 * A merge batch the sweep opened (#1776). Its base..head holds every member's
 * commits, so the gate would judge each member's tests against the first
 * member's test-only commit and refuse the batch, so a batch is gated member
 * by member instead (`gateFor`, `runBatchGate`, #1912).
 *
 * The branch name alone is not proof: anyone can push `batch/x` (or open one
 * from a fork) on a gate-red PR's commit, and the sweep reads checks by sha.
 * So it must also be same-repo, opened by the app, and carry the batch state.
 */
export function isBatchHead(pr: PullRequestEvent | null | undefined): boolean {
	if (!pr?.head?.ref?.startsWith(BATCH_PREFIX)) return false;
	const headRepo = pr.head.repo?.full_name;
	if (!headRepo || headRepo !== pr.base?.repo?.full_name) return false;
	if (pr.user?.login !== BATCH_AUTHOR) return false;
	return /<!-- merge-batch: \{.*?\} -->/.test(pr.body ?? '');
}

/** One case's result: file plus its describe titles and title, joined by ` > `. */
interface CaseResult {
	file: string;
	name: string;
	title: string;
	status: string;
	message: string;
}
interface Run {
	cases: Map<string, CaseResult>;
	/** Files that failed to collect or import, with the first line of the error. */
	errors: string[];
}

const key = (file: string, name: string) => `${file} > ${name}`;
const firstLine = (text: string) =>
	text
		.split('\n')
		.map((l) => l.trim())
		.find(Boolean) ?? '';
const short = (sha: string) => sha.slice(0, 7);
const ASSERTION = /^(AssertionError|Error: Snapshot)/;

export async function runTddGate(options: GateOptions): Promise<GateVerdict> {
	const { cwd, body } = options;
	const nodeModules = options.nodeModules ?? join(cwd, 'node_modules');
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
			maxBuffer: 64 * 1024 * 1024
		}).trim();
	const tryGit = (...args: string[]) => {
		try {
			return git(...args);
		} catch {
			return null;
		}
	};
	const lines = (text: string | null) => (text ? text.split('\n').filter(Boolean) : []);
	const refuse = (...why: string[]): GateVerdict => ({
		status: 'refused',
		lines: why.map((w) => `TDD gate: ${w}`)
	});

	// The event's base may be gone from the shallow checkout (GitHub built the
	// merge ref on a newer main, #1567), so nothing here may rev-parse it bare.
	const { base, head, notes } = resolveRange(tryGit, options.base, options.head);
	if (!base || !head) {
		return refuse(
			`cannot find ${!base ? `the base ${options.base}` : `the head ${options.head}`}, even after fetching it.`,
			'Merge main into the branch (`npm run pr:refresh`) or re-run the job.'
		);
	}
	const skipped: GateVerdict = {
		status: 'skipped',
		lines: [...notes, 'TDD gate: no multiplayer code changed, skipped']
	};

	// Cheap first look, before any deepening: two trees always diff, and the
	// two-dot diff holds everything the PR changed (plus main's changes since it forked).
	if (!lines(git('diff', '--name-only', base, head)).some(isGated)) return skipped;

	const mergeBase = deepenToMergeBase(git, tryGit, base, head);
	if (!mergeBase) return refuse(`no merge base between ${short(base)} and ${short(head)}`);
	const changed = lines(git('diff', '--name-only', mergeBase, head));
	if (!changed.some(isGated)) return skipped;

	const commits = lines(git('rev-list', '--reverse', '--no-merges', `${base}..${head}`)).map(
		(sha) => ({
			sha,
			subject: git('log', '-1', '--format=%s', sha),
			message: git('log', '-1', '--format=%B', sha),
			files: lines(git('diff-tree', '--root', '--no-commit-id', '--name-only', '-r', sha))
		})
	);
	const label = (c: { sha: string; subject: string }) => `${short(c.sha)} "${c.subject}"`;

	const worktrees: string[] = [];
	const runAt = async (sha: string, files: string[]): Promise<Run> => {
		const dir = mkdtempSync(join(tmpdir(), 'tdd-gate-wt-'));
		rmSync(dir, { recursive: true, force: true });
		git('worktree', 'add', '--detach', '--quiet', dir, sha);
		worktrees.push(dir);
		const present = files.filter((f) => existsSync(join(dir, f)));
		if (!present.length) return { cases: new Map(), errors: [] };
		if (existsSync(nodeModules) && !existsSync(join(dir, 'node_modules'))) {
			symlinkSync(nodeModules, join(dir, 'node_modules'), 'junction');
		}
		return runVitest(dir, join(nodeModules, 'vitest', 'vitest.mjs'), present);
	};

	try {
		const noNewBehaviour = /^\s*No new behaviou?r:\s*\S/im.test(body);
		if (noNewBehaviour) return await mutationProof(commits, git, tryGit, runAt, label, refuse);

		const testCommits = commits.findIndex((c) => c.files.some(isTest));
		if (testCommits < 0) {
			return refuse(
				'multiplayer code changed but no commit touches a test file.',
				'Commit the tests (with typed stubs) before the code, or say `No new behaviour: <reason>`.'
			);
		}
		const early = commits.slice(0, testCommits).find((c) => c.files.some(isCode));
		if (early) {
			return refuse(
				`code before tests: ${label(early)} changes ${early.files.filter(isCode).join(', ')} before the first test commit.`,
				'The test-only commit (stubs allowed) must come before any code commit.'
			);
		}
		let last = testCommits;
		for (let i = testCommits + 1; i < commits.length; i++) {
			// Only the first test commit may carry stubs: a later one with code ends the phase.
			const files = commits[i]!.files;
			if (files.some(isCode)) break;
			if (files.some(isTest)) last = i;
		}
		const testCommit = commits[last]!;
		const testFiles = changed.filter(isRunnable);
		if (!testFiles.length)
			return refuse('the PR changes no runnable test file (bakes and sweeps do not count).');

		const [before, atTest, atHead] = await Promise.all([
			runAt(mergeBase, testFiles),
			runAt(testCommit.sha, testFiles),
			runAt(head, testFiles)
		]);

		const why: string[] = [];
		for (const e of atTest.errors)
			why.push(`collection or import error at the test-only commit ${label(testCommit)}: ${e}`);
		for (const e of atHead.errors)
			why.push(`collection or import error at the head ${short(head)}: ${e}`);
		if (why.length) return refuse(...why);

		const added = [...atHead.cases].filter(([k]) => !before.cases.has(k)).map(([, c]) => c);
		if (!added.length) {
			return refuse(
				'the PR adds no test case. Add one that fails first, or say `No new behaviour: <reason>`.'
			);
		}

		const late = lines(body)
			.map((l) => /^\s*Late test:\s*(.+)$/.exec(l)?.[1] ?? '')
			.filter(Boolean);
		const namedLate = (c: CaseResult) =>
			[key(c.file, c.name), c.name, c.title].some((n) =>
				late.some((l) => l.startsWith(`${n}:`) && l.slice(n.length + 1).trim().length > 0)
			);

		const report: string[] = [];
		for (const c of added) {
			const id = key(c.file, c.name);
			if (c.status !== 'passed') why.push(`${id}: does not pass at the head (${c.status}).`);
			const t = atTest.cases.get(id);
			if (!t) {
				if (namedLate(c)) report.push(`late (named in the body): ${id}`);
				else
					why.push(
						`${id}: not in the test-only commit ${label(testCommit)}. Name it with \`Late test: ${c.name}: <reason>\` if it was found while writing the code.`
					);
			} else if (t.status === 'passed') {
				why.push(
					`${id}: passes at the test-only commit ${label(testCommit)}; it must fail there first.`
				);
			} else if (t.status !== 'failed') {
				why.push(
					`${id}: ${t.status} at the test-only commit ${label(testCommit)}; it must run and fail.`
				);
			} else if (!ASSERTION.test(t.message)) {
				why.push(
					`${id}: fails at the test-only commit but not on an assertion: ${firstLine(t.message)}`
				);
			} else {
				report.push(
					`red then green: ${id}\n    at ${short(testCommit.sha)}: ${firstLine(t.message)}`
				);
			}
		}
		if (why.length) return refuse(...why);
		return {
			status: 'passed',
			lines: [
				`TDD gate: passed. Test-only commit ${label(testCommit)}, head ${short(head)}, ${added.length} new case(s).`,
				'Reviewer: read each failing message and judge whether it failed for the right reason.',
				...report
			]
		};
	} finally {
		for (const dir of worktrees) {
			// The borrowed node_modules first, as a link: on Windows, git's worktree
			// removal follows the junction and deletes the packages it points at.
			unlinkBorrowed(join(dir, 'node_modules'));
			tryGit('worktree', 'remove', '--force', dir);
			rmSync(dir, { recursive: true, force: true });
		}
		tryGit('worktree', 'prune');
	}
}

/** One member of a merge batch (#1776) as the gate checks it (#1912). */
export interface BatchGateMember {
	number: number;
	/** The member's head, merged into the batch. */
	sha: string;
	/** The member's own TDD gate lines, as its PR body holds them. */
	body: string;
}

export interface BatchGateOptions extends Omit<GateOptions, 'body'> {
	members: BatchGateMember[];
}

/**
 * A merge batch (#1776), gated member by member (#1912). The batch's
 * base..head holds every member's commits, so one gate over it would judge
 * each member's tests against the first member's test-only commit, and would
 * read none of their bodies. Instead each member is gated exactly as on its own
 * PR: base..its head, with its own `No new behaviour:` / `Late test:` lines.
 * Every commit the batch adds must come from a member, so nothing rides along
 * ungated. Refused when any member is.
 */
export async function runBatchGate(options: BatchGateOptions): Promise<GateVerdict> {
	const { cwd, members } = options;
	const tryGit = (...args: string[]) => {
		try {
			return execFileSync('git', args, {
				cwd,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'pipe'],
				env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' },
				maxBuffer: 64 * 1024 * 1024
			}).trim();
		} catch {
			return null;
		}
	};
	const git = (...args: string[]) => {
		const out = tryGit(...args);
		if (out === null) throw new Error(`git ${args.join(' ')} failed`);
		return out;
	};
	const refuse = (...why: string[]): GateVerdict => ({
		status: 'refused',
		lines: why.map((w) => `TDD gate: ${w}`)
	});
	const { base, head, notes } = resolveRange(tryGit, options.base, options.head);
	if (!base || !head) {
		return refuse(
			`cannot find ${!base ? `the base ${options.base}` : `the batch head ${options.head}`}, even after fetching it.`
		);
	}
	if (!deepenToMergeBase(git, tryGit, base, head)) {
		return refuse(`no merge base between ${short(base)} and ${short(head)}`);
	}
	const list = (text: string | null) => (text ? text.split('\n').filter(Boolean) : []);
	const why: string[] = [];
	const covered = new Set<string>();
	for (const m of members) {
		const sha = tryGit('rev-parse', '--verify', '--quiet', `${m.sha}^{commit}`);
		if (!sha || tryGit('merge-base', '--is-ancestor', sha, head) === null) {
			why.push(`#${m.number}: its head ${short(m.sha)} is not in the batch ${short(head)}.`);
			continue;
		}
		for (const c of list(tryGit('rev-list', '--no-merges', `${base}..${sha}`))) covered.add(c);
	}
	for (const c of list(tryGit('rev-list', '--reverse', '--no-merges', `${base}..${head}`))) {
		if (!covered.has(c)) {
			why.push(
				`${short(c)} "${git('log', '-1', '--format=%s', c)}" is in no member of the batch, so no PR's gate covered it.`
			);
		}
	}
	// A merge commit's own change (a conflict resolution, say) is in no
	// member's range, so no member's gate would see it: refuse it for gated code.
	const brought = new Set(members.flatMap((m) => list(tryGit('diff', '--name-only', base, m.sha))));
	for (const f of list(tryGit('diff', '--name-only', base, head))) {
		if (isGated(f) && !brought.has(f)) {
			why.push(`${f} changes in the batch but in no member, so no PR's gate covered it.`);
		}
	}
	if (why.length) return refuse(...why);

	// One at a time: each run borrows worktrees and node_modules.
	const lines = [
		...notes,
		`TDD gate: merge batch, ${members.length} PR(s), each on its own commits.`
	];
	const verdicts: GateVerdict[] = [];
	for (const m of members) {
		const v = await runTddGate({ ...options, head: m.sha, body: m.body });
		verdicts.push(v);
		lines.push(...v.lines.map((l) => `#${m.number}: ${l}`));
	}
	const status = verdicts.some((v) => v.status === 'refused')
		? 'refused'
		: verdicts.some((v) => v.status === 'passed')
			? 'passed'
			: 'skipped';
	return { status, lines };
}

/**
 * The gate a pull request gets (#1912). Only a batch the sweep opened
 * (`isBatchHead`: a `batch/*` ref in this repo, opened by the app, with the
 * batch state) is gated member by member, with the lines its body carries for
 * each. A batch tag in any other PR's body changes nothing: it gets the
 * ordinary gate over its whole range.
 */
export async function gateFor(
	options: GateOptions & { pr?: PullRequestEvent | null | undefined }
): Promise<GateVerdict> {
	const { pr, ...gate } = options;
	const batch = isBatchHead(pr) ? parseBatchState(pr?.body ?? '') : null;
	if (!batch) return runTddGate(gate);
	const tdd = parseMemberTdd(pr?.body ?? '');
	const { body: _body, ...rest } = gate;
	void _body;
	return runBatchGate({
		...rest,
		members: batch.members.map((m) => ({ ...m, body: (tdd[m.number] ?? []).join('\n') }))
	});
}

/** Removes a borrowed node_modules link itself, never what it points at. */
export function unlinkBorrowed(path: string): void {
	try {
		if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
	} catch {
		// Not there: nothing borrowed.
	}
}

type Git = (...args: string[]) => string;
type TryGit = (...args: string[]) => string | null;

/**
 * The base and head as commits, fetching either one the checkout lacks
 * (#1567). A base that cannot be fetched falls back to the main parent of
 * GitHub's merge ref, when the checkout is one merging the head: that is the
 * newer main the PR is being tested against. Never throws.
 */
export function resolveRange(
	tryGit: TryGit,
	baseRev: string,
	headRev: string
): { base: string | null; head: string | null; notes: string[] } {
	const commit = (rev: string) => tryGit('rev-parse', '--verify', '--quiet', `${rev}^{commit}`);
	const fetched = (rev: string) => {
		const found = commit(rev);
		if (found) return found;
		const shallow = tryGit('rev-parse', '--is-shallow-repository') === 'true';
		// Shallow stays shallow: deepenToMergeBase digs on from here if it must.
		tryGit('fetch', '--quiet', '--no-tags', ...(shallow ? ['--depth=50'] : []), 'origin', rev);
		return commit(rev);
	};
	const notes: string[] = [];
	const head = fetched(headRev);
	let base = fetched(baseRev);
	if (!base && head) {
		const parents = (tryGit('rev-parse', 'HEAD^@') ?? '').split('\n').filter(Boolean);
		if (parents.length === 2 && parents[1] === head) {
			base = parents[0]!;
			notes.push(
				`TDD gate: base ${baseRev} not found; using the merge ref's main parent ${short(base)}.`
			);
		}
	}
	return { base, head, notes };
}

/** Deepen a shallow clone until base and head share a merge base. */
function deepenToMergeBase(git: Git, tryGit: TryGit, base: string, head: string): string | null {
	const shallow = () => tryGit('rev-parse', '--is-shallow-repository') === 'true';
	const cut = () => {
		const file = git('rev-parse', '--git-path', 'shallow');
		const path = file.startsWith('/') ? file : join(git('rev-parse', '--show-toplevel'), file);
		return existsSync(path)
			? new Set(readFileSync(path, 'utf8').split('\n').filter(Boolean))
			: new Set();
	};
	const settled = () => {
		const mb = tryGit('merge-base', base, head);
		if (!mb) return null;
		if (!shallow()) return mb;
		// A commit of the PR at the shallow boundary hides its parents.
		const boundary = cut();
		const range = (tryGit('rev-list', `${mb}..${head}`) ?? '').split('\n').filter(Boolean);
		return range.some((c) => boundary.has(c)) || boundary.has(mb) ? null : mb;
	};
	let mb = settled();
	for (let i = 0; !mb && shallow() && i < 20; i++) {
		tryGit('fetch', '--quiet', '--no-tags', '--deepen=50', 'origin', base, head);
		mb = settled();
	}
	if (!mb && shallow()) {
		tryGit('fetch', '--quiet', '--no-tags', '--unshallow', 'origin', base, head);
		mb = settled();
	}
	return mb;
}

interface Commit {
	sha: string;
	subject: string;
	message: string;
	files: string[];
}

async function mutationProof(
	commits: Commit[],
	git: Git,
	tryGit: TryGit,
	runAt: (sha: string, files: string[]) => Promise<Run>,
	label: (c: Commit) => string,
	refuse: (...why: string[]) => GateVerdict
): Promise<GateVerdict> {
	const ask =
		'`No new behaviour:` needs a commit whose message holds `Mutation: <what it breaks>` and `Pinned: <test file>`, changing one line of one non-test file, then a later commit putting it back.';
	const index = commits.findIndex((c) => /^Mutation:\s*\S/m.test(c.message));
	if (index < 0) return refuse(`no \`Mutation:\` commit. ${ask}`);
	const m = commits[index]!;
	const what = /^Mutation:\s*(.+)$/m.exec(m.message)![1]!.trim();
	const pinned = /^Pinned:\s*(\S+)/m.exec(m.message)?.[1];
	if (!pinned) return refuse(`${label(m)} names no \`Pinned: <test file>\`. ${ask}`);

	const numstat = git('diff', '--numstat', `${m.sha}^`, m.sha)
		.split('\n')
		.filter(Boolean)
		.map((l) => l.split('\t'));
	const [added, removed, file] = numstat[0] ?? [];
	if (numstat.length !== 1 || !file || isTest(file) || Number(added) > 1 || Number(removed) > 1) {
		return refuse(`${label(m)} is not a one-line change to one non-test file. ${ask}`);
	}
	const original = tryGit('rev-parse', `${m.sha}^:${file}`);
	const revert = commits
		.slice(index + 1)
		.find((c) => c.files.includes(file) && tryGit('rev-parse', `${c.sha}:${file}`) === original);
	if (!revert) return refuse(`no commit after ${label(m)} puts ${file} back. ${ask}`);

	const [red, green] = await Promise.all([runAt(m.sha, [pinned]), runAt(revert.sha, [pinned])]);
	const why: string[] = [];
	for (const e of red.errors)
		why.push(`collection or import error under the mutation ${label(m)}: ${e}`);
	for (const e of green.errors)
		why.push(`collection or import error at the revert ${label(revert)}: ${e}`);
	if (why.length) return refuse(...why);
	const failing = [...red.cases.values()].filter(
		(c) => c.status === 'failed' && ASSERTION.test(c.message)
	);
	if (!red.cases.size) return refuse(`the pinned test ${pinned} has no cases at ${label(m)}.`);
	if (!failing.length) {
		return refuse(
			`the pinned test ${pinned} does not fail on an assertion under the mutation ${label(m)}.`
		);
	}
	const notGreen = [...green.cases.values()].filter((c) => c.status !== 'passed');
	if (!green.cases.size || notGreen.length) {
		return refuse(
			`the pinned test ${pinned} is not green at the revert ${label(revert)}: ${notGreen.map((c) => c.name).join(', ')}`
		);
	}
	return {
		status: 'passed',
		lines: [
			`TDD gate: passed (no new behaviour). Mutation "${what}" in ${label(m)} turns ${pinned} red; ${label(revert)} turns it green.`,
			'Reviewer: read the failing message and judge whether the mutation is a fair one.',
			...failing.map((c) => `red under the mutation: ${c.name}\n    ${firstLine(c.message)}`)
		]
	};
}

interface VitestJson {
	testResults?: {
		name: string;
		status: string;
		message?: string;
		assertionResults?: {
			ancestorTitles?: string[];
			title: string;
			status: string;
			failureMessages?: string[];
		}[];
	}[];
}

/** Runs the files with Vitest's JSON reporter in dir; never throws on red. */
async function runVitest(dir: string, vitest: string, files: string[]): Promise<Run> {
	const out = join(dir, '.tdd-gate.json');
	const output = await new Promise<string>((done) => {
		const child = spawn(
			process.execPath,
			[vitest, 'run', ...files, '--reporter=json', `--outputFile=${out}`],
			{ cwd: dir, env: { ...process.env, FORCE_COLOR: '0', CI: 'true' } }
		);
		let text = '';
		child.stdout.on('data', (d) => (text += d));
		child.stderr.on('data', (d) => (text += d));
		child.on('error', (e) => done(text + String(e)));
		child.on('close', () => done(text));
	});
	if (!existsSync(out)) {
		return {
			cases: new Map(),
			errors: [`Vitest wrote no report: ${firstLine(output.slice(-2000)) || 'no output'}`]
		};
	}
	const json = JSON.parse(readFileSync(out, 'utf8')) as VitestJson;
	const root = realpathSync(dir);
	const run: Run = { cases: new Map(), errors: [] };
	for (const result of json.testResults ?? []) {
		const file = relative(root, realpathSync(result.name)).split('\\').join('/');
		const asserts = result.assertionResults ?? [];
		if (result.message || (result.status === 'failed' && !asserts.length)) {
			run.errors.push(`${file}: ${firstLine(result.message ?? 'failed with no cases')}`);
		}
		for (const a of asserts) {
			const name = [...(a.ancestorTitles ?? []), a.title].join(' > ');
			run.cases.set(key(file, name), {
				file,
				name,
				title: a.title,
				status: a.status,
				message: (a.failureMessages ?? []).join('\n')
			});
		}
	}
	return run;
}

/** The CLI: the PR's range and body from CI's event file, or from flags. */
async function main(argv: string[]) {
	const flag = (name: string) => {
		const i = argv.indexOf(name);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	let base = flag('--base');
	let head = flag('--head');
	let body =
		flag('--body') ??
		(flag('--body-file') ? readFileSync(flag('--body-file')!, 'utf8') : undefined);
	const event = process.env.GITHUB_EVENT_PATH;
	let eventPr: PullRequestEvent | undefined;
	if (process.env.GITHUB_EVENT_NAME?.startsWith('pull_request') && event && existsSync(event)) {
		const pr = (JSON.parse(readFileSync(event, 'utf8')) as { pull_request?: PullRequestEvent })
			.pull_request;
		eventPr = pr;
		base ??= pr?.base?.sha;
		head ??= pr?.head?.sha;
		body ??= pr?.body ?? '';
	}
	const verdict = await gateFor({
		cwd: process.cwd(),
		base: base ?? 'origin/main',
		head: head ?? 'HEAD',
		body: body ?? '',
		pr: eventPr
	});
	console.log(verdict.lines.join('\n'));
	process.exitCode = verdict.status === 'refused' ? 1 : 0;
}

if (
	process.argv[1] &&
	realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
	await main(process.argv.slice(2));
}
