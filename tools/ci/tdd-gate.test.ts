// The TDD gate's own tests (#1557), each on a throwaway git repo built here,
// with the real Vitest run inside the gate's temporary worktrees. The cases run
// concurrently: each spends its time in Vitest child processes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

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
