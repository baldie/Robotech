// The TDD gate's own tests (#1557), each on a throwaway git repo built here,
// with the real Vitest run inside the gate's temporary worktrees. The cases run
// concurrently: each spends its time in Vitest child processes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// The batch gate (#1912), its own line apart from the gate's.
import { gateFor, runBatchGate, type BatchGateMember } from './tdd-gate.ts';
import { batchBody } from '../autonomy/merge-batch.ts';

import { isBatchHead, runTddGate, type GateVerdict } from './tdd-gate.ts';

const NODE_MODULES = resolve('node_modules');
const roots: string[] = [];
afterAll(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const STUB = 'export const add = (a: number, b: number): number => 0;\n';
const CODE = 'export const add = (a: number, b: number): number => a + b;\n';
const MOD = 'src/core/net/sum.ts';
const TEST = 'src/core/net/sum.test.ts';

/** A test file of `add` cases, each `[name, call, expected]`. */
function cases(...list: [string, string, number][]): string {
	return [
		"import { expect, it } from 'vitest';",
		"import { add } from './sum.ts';",
		...list.map(([name, call, want]) => `it('${name}', () => expect(${call}).toBe(${want}));`)
	].join('\n');
}
const ADDS = ['adds two numbers', 'add(1, 2)', 3] as [string, string, number];
const NEGATIVE = ['adds a negative', 'add(2, -1)', 1] as [string, string, number];
const ZERO = ['adds zeros', 'add(0, 0)', 0] as [string, string, number];

type Files = Record<string, string | null>;

/** A throwaway repo with `main` holding a README, the feature branch checked out. */
function repo(mainFiles: Files = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'tdd-gate-'));
	roots.push(dir);
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim();
	const commit = (message: string, files: Files) => {
		for (const [file, text] of Object.entries(files)) {
			const at = join(dir, file);
			if (text === null) rmSync(at);
			else {
				mkdirSync(dirname(at), { recursive: true });
				writeFileSync(at, text);
			}
		}
		git('add', '-A');
		git('commit', '-q', '--allow-empty', '-m', message);
		return git('rev-parse', 'HEAD');
	};
	git('init', '-q', '-b', 'main');
	git('config', 'user.email', 'gate@example.invalid');
	git('config', 'user.name', 'gate');
	git('config', 'commit.gpgsign', 'false');
	commit('base', { 'README.md': 'base\n', ...mainFiles });
	git('checkout', '-q', '-b', 'feature');
	const gate = (body = '', at = dir, base = 'main', head = 'feature') =>
		runTddGate({ cwd: at, base, head, body, nodeModules: NODE_MODULES });
	return { dir, git, commit, gate };
}

const says = (verdict: GateVerdict, pattern: RegExp) =>
	expect(verdict.lines.join('\n')).toMatch(pattern);

describe('a merge batch (#1776, #1912)', () => {
	const MUL = 'src/core/net/mul.ts';
	const MUL_TEST = 'src/core/net/mul.test.ts';
	const MUL_CODE = 'export const mul = (a: number, b: number): number => a * b;\n';
	const MUL_CASES = [
		"import { expect, it } from 'vitest';",
		"import { mul } from './mul.ts';",
		"it('multiplies', () => expect(mul(2, 3)).toBe(6));"
	].join('\n');
	const COMMENTED = '// The product.\n' + MUL_CODE;

	/**
	 * Main, then two PRs off it: #1 adds behaviour test-first, #2 is a
	 * restructure with `No new behaviour:` and its mutation pair. The batch
	 * branch merges both into main, as the sweep does server-side.
	 */
	function batch(extra?: (r: ReturnType<typeof repo>) => void) {
		const r = repo({ [MUL]: MUL_CODE, [MUL_TEST]: MUL_CASES });
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		const one = r.commit('code', { [MOD]: CODE });
		r.git('checkout', '-q', '-b', 'two', 'main');
		r.commit('comment', { [MUL]: COMMENTED });
		r.commit(`Mutation: add instead of multiply\n\nPinned: ${MUL_TEST}`, {
			[MUL]: COMMENTED.replace('a * b', 'a + b')
		});
		const two = r.commit('Revert the mutation', { [MUL]: COMMENTED });
		r.git('checkout', '-q', '-b', 'batch/m0-1-2', 'main');
		r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #1', one);
		r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #2', two);
		extra?.(r);
		const gate = (members: BatchGateMember[], head = 'batch/m0-1-2') =>
			runBatchGate({
				cwd: r.dir,
				base: 'main',
				head,
				members,
				nodeModules: NODE_MODULES
			});
		return { r, one, two, gate };
	}
	const RESTRUCTURE = 'No new behaviour: a comment only';

	it.concurrent(
		'a restructure batched alone fails the plain gate without its line (the bug, #1816)',
		async () => {
			const b = batch();
			// A batch of #2 alone, as batch/8e91d0b-1816 was: its base..head holds
			// only #2's commits, and the body carries its line prefixed.
			b.r.git('checkout', '-q', '-b', 'batch/m0-2', 'main');
			b.r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #2', b.two);
			const verdict = await b.r.gate(`- #2 tdd: ${RESTRUCTURE}\n`, b.r.dir, 'main', 'batch/m0-2');
			expect(verdict.status).toBe('refused');
			says(verdict, /no commit touches a test file/);
			const alone = await b.gate([{ number: 2, sha: b.two, body: RESTRUCTURE }], 'batch/m0-2');
			expect(alone.status).toBe('passed');
		}
	);

	it.concurrent('passes each member on its own commits with its own lines', async () => {
		const b = batch();
		const verdict = await b.gate([
			{ number: 1, sha: b.one, body: '' },
			{ number: 2, sha: b.two, body: RESTRUCTURE }
		]);
		expect(verdict.status).toBe('passed');
		says(verdict, /#1: TDD gate: passed\. Test-only commit/);
		says(verdict, /#2: TDD gate: passed \(no new behaviour\)/);
	});

	it.concurrent('refuses a member the gate refuses on its own: no lines carried', async () => {
		const b = batch();
		const verdict = await b.gate([
			{ number: 1, sha: b.one, body: '' },
			{ number: 2, sha: b.two, body: '' }
		]);
		expect(verdict.status).toBe('refused');
		says(verdict, /#2: TDD gate: multiplayer code changed but no commit touches a test file/);
		// Member #1's own line still prints, so the log names the culprit alone.
		says(verdict, /#1: TDD gate: passed/);
	});

	it.concurrent('refuses a commit in the batch that no member brought', async () => {
		const b = batch((r) => r.commit('stray', { [MUL]: COMMENTED + '// stray\n' }));
		const verdict = await b.gate([
			{ number: 1, sha: b.one, body: '' },
			{ number: 2, sha: b.two, body: RESTRUCTURE }
		]);
		expect(verdict.status).toBe('refused');
		says(verdict, /"stray" is in no member/);
	});

	it.concurrent('refuses members that miss a commit or name a head outside the batch', async () => {
		const b = batch();
		const verdict = await b.gate([
			{ number: 1, sha: b.one, body: '' },
			{ number: 2, sha: b.two, body: RESTRUCTURE },
			{ number: 3, sha: b.r.git('rev-parse', 'main'), body: '' }
		]);
		expect(verdict.status).toBe('passed');
		const missing = await b.gate([{ number: 1, sha: b.one, body: '' }]);
		expect(missing.status).toBe('refused');
		says(missing, /in no member/);
		const gone = await b.gate([
			{ number: 1, sha: b.one, body: '' },
			{ number: 2, sha: b.two, body: RESTRUCTURE },
			{ number: 4, sha: 'f'.repeat(40), body: '' }
		]);
		expect(gone.status).toBe('refused');
		says(gone, /#4: .*not in the batch/);
	});
});

describe('which gate a pull request gets (#1912 review)', () => {
	const MUL = 'src/core/net/mul.ts';
	const MUL_TEST = 'src/core/net/mul.test.ts';
	const MUL_CODE = 'export const mul = (a: number, b: number): number => a * b;\n';
	const MUL_CASES = [
		"import { expect, it } from 'vitest';",
		"import { mul } from './mul.ts';",
		"it('multiplies', () => expect(mul(2, 3)).toBe(6));"
	].join('\n');
	const COMMENTED = '// The product.\n' + MUL_CODE;

	/** Main, #1 test-first, #2 a restructure, merged into a batch branch. */
	function batch() {
		const r = repo({ [MUL]: MUL_CODE, [MUL_TEST]: MUL_CASES });
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		const one = r.commit('code', { [MOD]: CODE });
		r.git('checkout', '-q', '-b', 'two', 'main');
		r.commit('comment', { [MUL]: COMMENTED });
		r.commit(`Mutation: add instead of multiply\n\nPinned: ${MUL_TEST}`, {
			[MUL]: COMMENTED.replace('a * b', 'a + b')
		});
		const two = r.commit('Revert the mutation', { [MUL]: COMMENTED });
		r.git('checkout', '-q', '-b', 'batch/m0-1-2', 'main');
		r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #1', one);
		r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #2', two);
		const base = r.git('rev-parse', 'main');
		const body = batchBody(
			{
				base,
				members: [
					{ number: 1, sha: one },
					{ number: 2, sha: two }
				],
				suspects: []
			},
			{ 2: ['No new behaviour: a comment only'] }
		);
		const pr = {
			base: { sha: base, repo: { full_name: 'baldie/Robotech' } },
			head: { sha: 'h', ref: 'batch/m0-1-2', repo: { full_name: 'baldie/Robotech' } },
			user: { login: 'robotech-runner[bot]' },
			body
		};
		const gate = (event: typeof pr, head = 'batch/m0-1-2') =>
			gateFor({
				cwd: r.dir,
				base: 'main',
				head,
				body: event.body,
				pr: event,
				nodeModules: NODE_MODULES
			});
		return { r, pr, two, gate };
	}

	it.concurrent('a batch the sweep opened is gated member by member', async () => {
		const b = batch();
		const verdict = await b.gate(b.pr);
		expect(verdict.status).toBe('passed');
		says(verdict, /#2: TDD gate: passed \(no new behaviour\)/);
	});

	it.concurrent('a batch tag in any other PR gets the ordinary gate', async () => {
		const b = batch();
		// #2 alone, so the plain gate's verdict does not hang on commit order.
		b.r.git('checkout', '-q', '-b', 'batch/m0-2', 'main');
		b.r.git('merge', '-q', '--no-ff', '-m', 'Merge batch: #2', b.two);
		const body = batchBody(
			{ base: b.pr.base.sha, members: [{ number: 2, sha: b.two }], suspects: [] },
			{ 2: ['No new behaviour: a comment only'] }
		);
		const pr = { ...b.pr, body, head: { ...b.pr.head, ref: 'batch/m0-2' } };
		const real = await b.gate(pr, 'batch/m0-2');
		expect(real.status).toBe('passed');
		const forged = await b.gate({ ...pr, head: { ...pr.head, ref: 'issue-9' } }, 'batch/m0-2');
		expect(forged.status).toBe('refused');
		expect(forged.lines.join('\n')).not.toMatch(/merge batch/);
		const notApp = await b.gate({ ...pr, user: { login: 'baldie' } }, 'batch/m0-2');
		expect(notApp.status).toBe('refused');
	});

	it.concurrent('refuses gated code that only a merge commit brings', async () => {
		const r = repo();
		const side = r.commit('prose', { 'README.md': 'base\nmore\n' });
		r.git('checkout', '-q', '-b', 'batch/m0-1', 'main');
		r.git('merge', '-q', '--no-ff', '--no-commit', side);
		mkdirSync(join(r.dir, 'src/core/net'), { recursive: true });
		writeFileSync(join(r.dir, 'src/core/net/evil.ts'), 'export const evil = 1;\n');
		r.git('add', '-A');
		r.git('commit', '-q', '-m', 'Merge batch: #1');
		const verdict = await runBatchGate({
			cwd: r.dir,
			base: 'main',
			head: 'batch/m0-1',
			members: [{ number: 1, sha: side, body: '' }],
			nodeModules: NODE_MODULES
		});
		expect(verdict.status).toBe('refused');
		says(verdict, /src\/core\/net\/evil\.ts.*no member/);
	});
});

describe('the TDD gate (#1557)', () => {
	it.concurrent('passes a test-only commit (with a stub) before the code commit', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS, NEGATIVE), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE });
		const verdict = await r.gate();
		expect(verdict.status).toBe('passed');
		// The failing messages are printed for the reviewer to judge.
		says(verdict, /adds two numbers\n.*expected \+?0 to be 3/);
	});

	it.concurrent('refuses code committed before the tests', async () => {
		const r = repo();
		r.commit('code', { [MOD]: CODE });
		r.commit('tests', { [TEST]: cases(ADDS) });
		const verdict = await r.gate();
		expect(verdict.status).toBe('refused');
		says(verdict, /code before (the )?tests/i);
	});

	it.concurrent('refuses a case missing from the test-only commit', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE, [TEST]: cases(ADDS, NEGATIVE) });
		const verdict = await r.gate();
		expect(verdict.status).toBe('refused');
		says(verdict, /adds a negative.*not in the test-only commit/);
	});

	it.concurrent('refuses a case that already passes at the test-only commit', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS, ZERO), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE });
		const verdict = await r.gate();
		expect(verdict.status).toBe('refused');
		says(verdict, /adds zeros.*passes at the test-only commit/);
	});

	it.concurrent('refuses an import error at the test-only commit', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS) });
		r.commit('code', { [MOD]: CODE });
		const verdict = await r.gate();
		expect(verdict.status).toBe('refused');
		says(verdict, /collection or import error.*sum\.test\.ts/);
	});

	it.concurrent('allows a later case the body names with `Late test:`', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE, [TEST]: cases(ADDS, NEGATIVE) });
		const verdict = await r.gate(
			'Closes #1\n\nLate test: adds a negative: found while writing the sum\n'
		);
		expect(verdict.status).toBe('passed');
	});

	it.concurrent('ignores merge commits from main', async () => {
		const r = repo();
		r.git('checkout', '-q', 'main');
		r.commit('main moves on', { 'src/other.ts': 'export const other = 1;\n' });
		r.git('checkout', '-q', 'feature');
		r.git('merge', '-q', '--no-ff', '-m', 'Merge main', 'main');
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE });
		const verdict = await r.gate();
		expect(verdict.status).toBe('passed');
	});

	it.concurrent('skips a PR outside the multiplayer paths', async () => {
		const r = repo();
		r.commit('code', { 'src/ui/panel.ts': 'export const panel = 1;\n' });
		const verdict = await r.gate();
		expect(verdict.status).toBe('skipped');
	});

	it.concurrent('passes `No new behaviour:` with a pinned test red under a mutation', async () => {
		const r = repo({ [MOD]: CODE, [TEST]: cases(ADDS) });
		r.commit('rename', { [MOD]: '// The sum.\n' + CODE });
		r.commit(`Mutation: subtract instead of add\n\nPinned: ${TEST}`, {
			[MOD]: '// The sum.\n' + CODE.replace('a + b', 'a - b')
		});
		r.commit('Revert the mutation', { [MOD]: '// The sum.\n' + CODE });
		const verdict = await r.gate('No new behaviour: a comment only\n');
		expect(verdict.status).toBe('passed');
		says(verdict, /subtract instead of add/);
	});

	it.concurrent('refuses `No new behaviour:` without a mutation commit', async () => {
		const r = repo({ [MOD]: CODE, [TEST]: cases(ADDS) });
		r.commit('rename', { [MOD]: '// The sum.\n' + CODE });
		const verdict = await r.gate('No new behaviour: a comment only\n');
		expect(verdict.status).toBe('refused');
		says(verdict, /Mutation:/);
	});

	describe('a shallow clone missing the base commit (#1567)', () => {
		/**
		 * Main moves on after the PR's base, then a depth-1 clone: the base the
		 * event names is in neither tip's history, as on PR #1543.
		 */
		function behind(feature: (r: ReturnType<typeof repo>) => void) {
			const r = repo();
			feature(r);
			r.git('checkout', '-q', 'main');
			const base = r.git('rev-parse', 'HEAD');
			r.commit('main moves on', { 'src/other.ts': 'export const other = 1;\n' });
			r.git('config', 'uploadpack.allowAnySHA1InWant', 'true');
			const clone = mkdtempSync(join(tmpdir(), 'tdd-gate-clone-'));
			roots.push(clone);
			execFileSync(
				'git',
				['clone', '-q', '--depth=1', '--no-single-branch', `file://${r.dir}`, clone],
				{ stdio: 'pipe' }
			);
			const missing = () =>
				execFileSync('git', ['cat-file', '-e', `${base}^{commit}`], { cwd: clone, stdio: 'pipe' });
			expect(missing).toThrow();
			return { r, base, clone };
		}
		/** The verdict, or a throw turned into one so the assertion names it. */
		const settle = (p: Promise<GateVerdict>) =>
			p.catch((e: Error): GateVerdict => ({ status: 'threw' as never, lines: [e.message] }));

		it.concurrent('skips a PR outside the multiplayer paths', async () => {
			const { r, base, clone } = behind((r) =>
				r.commit('code', { 'src/ui/panel.ts': 'export const panel = 1;\n' })
			);
			const verdict = await settle(r.gate('', clone, base, 'origin/feature'));
			expect(verdict.status).toBe('skipped');
		});

		it.concurrent('fetches the base, then checks a multiplayer PR', async () => {
			const { r, base, clone } = behind((r) => {
				r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
				r.commit('code', { [MOD]: CODE });
			});
			const verdict = await settle(r.gate('', clone, base, 'origin/feature'));
			expect(verdict.status).toBe('passed');
		});

		it.concurrent('falls back to the merge ref when the base cannot be fetched', async () => {
			const { r, clone } = behind((r) =>
				r.commit('code', { 'src/ui/panel.ts': 'export const panel = 1;\n' })
			);
			// GitHub's checkout: a merge of the PR head into the newer main.
			const git = (...args: string[]) =>
				execFileSync('git', args, { cwd: clone, encoding: 'utf8', stdio: 'pipe' }).trim();
			git(
				'-c',
				'user.email=gate@example.invalid',
				'-c',
				'user.name=gate',
				'checkout',
				'-q',
				'origin/main'
			);
			git(
				'-c',
				'user.email=gate@example.invalid',
				'-c',
				'user.name=gate',
				'merge',
				'-q',
				'--no-ff',
				'--allow-unrelated-histories',
				'-m',
				'Merge',
				'origin/feature'
			);
			const gone = 'f'.repeat(40);
			const verdict = await settle(r.gate('', clone, gone, 'origin/feature'));
			expect(verdict.status).toBe('skipped');
			says(verdict, /merge ref/);
		});
	});

	it.concurrent('deepens a shallow clone to the merge base itself', async () => {
		const r = repo();
		r.commit('tests', { [TEST]: cases(ADDS), [MOD]: STUB });
		r.commit('code', { [MOD]: CODE });
		const clone = mkdtempSync(join(tmpdir(), 'tdd-gate-clone-'));
		roots.push(clone);
		execFileSync(
			'git',
			['clone', '-q', '--depth=1', '--no-single-branch', `file://${r.dir}`, clone],
			{ stdio: 'pipe' }
		);
		const verdict = await r.gate('', clone, 'origin/main', 'origin/feature');
		expect(verdict.status).toBe('passed');
	});
});

describe('a merge batch (#1776)', () => {
	const batch = {
		base: { sha: 'b', repo: { full_name: 'baldie/Robotech' } },
		head: { sha: 'h', ref: 'batch/733c339-1802-1814', repo: { full_name: 'baldie/Robotech' } },
		user: { login: 'robotech-runner[bot]' },
		body: '<!-- merge-batch: {"base":"733c339","members":[]} -->\nThe merge sweep (#1776) tests these PRs together'
	};
	it('skips a batch the sweep opened: same repo, the app, the batch state', () => {
		expect(isBatchHead(batch)).toBe(true);
	});
	it('gates a batch-named branch from a fork', () => {
		expect(
			isBatchHead({ ...batch, head: { ...batch.head, repo: { full_name: 'someone/Robotech' } } })
		).toBe(false);
		expect(isBatchHead({ ...batch, head: { ...batch.head, repo: null } })).toBe(false);
	});
	it('gates a batch-named branch opened by anyone but the app', () => {
		expect(isBatchHead({ ...batch, user: { login: 'baldie' } })).toBe(false);
		expect(isBatchHead({ ...batch, user: null })).toBe(false);
	});
	it('gates a batch-named branch whose body carries no batch state', () => {
		expect(isBatchHead({ ...batch, body: 'Merge batch: #1802' })).toBe(false);
		expect(isBatchHead({ ...batch, body: null })).toBe(false);
	});
	it('gates every ordinary branch, even one the app opened', () => {
		for (const ref of ['issue-1765', 'fix-main-1670', 'keel-batch', '']) {
			expect(isBatchHead({ ...batch, head: { ...batch.head, ref } })).toBe(false);
		}
		expect(isBatchHead(undefined)).toBe(false);
	});
});
