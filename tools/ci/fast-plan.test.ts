// `ci:fast --shard <n>/<count>` (#3680) and `--changed` (#4310).
import { execFileSync, spawnSync } from 'node:child_process';
import { globSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { dealShards } from './sweep-shards';
import {
	changedFiles,
	diskTests,
	parseChanged,
	parseNoTests,
	parseShard,
	planTasks
} from './fast-plan.mjs';

type Shard = { index: number; count: number };
const names = (tasks: string[][]) => tasks.map((t) => t[0]);
const plan = (shard: Shard | null, extra: object = {}) =>
	planTasks({ shard, ...extra }) as string[][];

describe('parseShard', () => {
	it('is null without the flag', () => {
		expect(parseShard([])).toBeNull();
		expect(parseShard(['--other'])).toBeNull();
	});

	it('reads both spellings', () => {
		expect(parseShard(['--shard', '2/3'])).toEqual({ index: 2, count: 3 });
		expect(parseShard(['--shard=1/2'])).toEqual({ index: 1, count: 2 });
	});

	it('fails on a bad value, never running fewer tests quietly', () => {
		for (const bad of ['0/2', '3/2', 'x', '1', '1/0', '1/2/3', '-1/2', '1.5/2', '', '1/x'])
			expect(() => parseShard(['--shard', bad]), bad).toThrow(/--shard/);
		expect(() => parseShard(['--shard'])).toThrow(/needs a value/);
	});
});

describe('parseNoTests (#3805)', () => {
	it('is off unless asked for', () => {
		expect(parseNoTests([])).toBe(false);
		expect(parseNoTests(['--shard', '1/2'])).toBe(false);
		expect(parseNoTests(['--no-tests'])).toBe(true);
	});

	it('refuses a shard with it: a shard is a slice of the tests it leaves out', () => {
		expect(() => parseNoTests(['--no-tests', '--shard', '2/2'])).toThrow(/--no-tests/);
		expect(() => parseNoTests(['--shard=1/2', '--no-tests'])).toThrow(/--no-tests/);
	});
});

describe('parseChanged (#4310)', () => {
	it('is off unless asked for', () => {
		expect(parseChanged([])).toBe(false);
		expect(parseChanged(['--shard', '1/2'])).toBe(false);
		expect(parseChanged(['--changed'])).toBe(true);
	});

	it('refuses a shard or --no-tests with it', () => {
		expect(() => parseChanged(['--changed', '--shard', '2/2'])).toThrow(/--changed/);
		expect(() => parseChanged(['--shard=1/2', '--changed'])).toThrow(/--changed/);
		expect(() => parseChanged(['--changed', '--no-tests'])).toThrow(/--changed/);
	});
});

describe('planTasks', () => {
	it('without a shard is the whole gate, as before', () => {
		expect(names(plan(null))).toEqual([
			'typecheck (game)',
			'typecheck (tools)',
			'prettier',
			'eslint',
			'tests (no bakes or sweeps)'
		]);
		const tests = plan(null).at(-1)!;
		expect(tests).not.toContain('--shard');
	});

	it('runs the other checks and the TDD gate on shard 1 only', () => {
		const pr = { pullRequest: true };
		expect(names(plan({ index: 1, count: 2 }, pr))).toEqual([
			'typecheck (game)',
			'typecheck (tools)',
			'prettier',
			'eslint',
			'tests 1/2 (no bakes or sweeps)',
			'tdd gate'
		]);
		expect(names(plan({ index: 2, count: 2 }, pr))).toEqual(['tests 2/2 (no bakes or sweeps)']);
		expect(names(plan({ index: 2, count: 2 }, { tdd: ['--base', 'x'] }))).toEqual([
			'tests 2/2 (no bakes or sweeps)'
		]);
	});

	it('without the tests is typecheck, format and lint (#3805)', () => {
		expect(names(plan(null, { tests: false }))).toEqual([
			'typecheck (game)',
			'typecheck (tools)',
			'prettier',
			'eslint'
		]);
	});

	it('hands the shard to vitest, still leaving out bakes and sweeps', () => {
		const tests = plan({ index: 2, count: 3 }).at(-1)!;
		expect(tests.slice(-2)).toEqual(['--shard', '2/3']);
		expect(tests).toContain('**/*.bake.test.ts');
		expect(tests).toContain('**/*.sweep.test.ts');
	});

	it('hands the files of --changed to vitest related, still leaving out bakes and sweeps (#4310)', () => {
		const files = ['src/a.ts', 'src/b.test.ts'];
		const tasks = plan(null, { related: files });
		expect(names(tasks).slice(0, 4)).toEqual(names(plan(null)).slice(0, 4));
		const tests = tasks.at(-1)!;
		expect(tests[0]!.startsWith('tests')).toBe(true);
		expect(tests.slice(1, 4)).toEqual(['tools/vitest.mjs', 'related', '--run']);
		expect(tests.slice(-2)).toEqual(files);
		expect(tests).toContain('**/*.bake.test.ts');
		expect(tests).toContain('**/*.sweep.test.ts');
	});

	it('plain and sharded runs still start every quick test (#4310)', () => {
		const run = ['tools/vitest.mjs', 'run', '--passWithNoTests'];
		const without = ['--exclude', '**/*.bake.test.ts', '--exclude', '**/*.sweep.test.ts'];
		expect(plan(null).at(-1)!.slice(1)).toEqual([...run, ...without]);
		expect(plan({ index: 1, count: 2 }).at(-1)!.slice(1)).toEqual([
			...run,
			...without,
			'--shard',
			'1/2'
		]);
	});

	it('keeps a stage name that ci-retry still reads as a test stage', () => {
		for (const s of [null, { index: 1, count: 2 }])
			expect(plan(s).at(-1)![0]!.startsWith('tests')).toBe(true);
	});
});

describe('the quick tests dealt over shards', () => {
	const quick = globSync('{src,tools}/**/*.test.ts').filter(
		(f) => !f.endsWith('.bake.test.ts') && !f.endsWith('.sweep.test.ts')
	);

	it('hold every quick test file exactly once', () => {
		for (const count of [2, 3]) {
			const dealt = dealShards(quick, count);
			expect(dealt.flat().sort(), `${count} shards`).toEqual([...quick].sort());
		}
	});
});

describe('the tests --changed always runs (#4310)', () => {
	const disk = diskTests();

	it('hold the four whose failures undid the first try', () => {
		for (const f of [
			'tools/claude-md.test.ts',
			'src/core/world/placement.registry.test.ts',
			'src/core/playerMode.test.ts',
			'src/ui/noFuel.test.ts'
		])
			expect(disk).toContain(f);
	});

	it('hold no bake or sweep, and no test twice', () => {
		expect(disk.filter((f) => /\.(bake|sweep)\.test\.ts$/.test(f))).toEqual([]);
		expect(new Set(disk).size).toBe(disk.length);
	});
});

describe('--changed in a small repo (#4310)', () => {
	let repo: string;
	const git = (...args: string[]) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
			cwd: repo,
			stdio: 'pipe'
		});
	const write = (path: string, text: string) => {
		mkdirSync(join(repo, path, '..'), { recursive: true });
		writeFileSync(join(repo, path), text);
	};

	beforeEach(() => {
		repo = mkdtempSync(join(tmpdir(), 'ci-fast-changed-'));
		git('init', '-q');
		for (const f of ['src/label.ts', 'src/old.ts', 'src/same.ts']) write(f, `// ${f}\n`);
		write('src/reads.test.ts', "readFileSync('style.css');\n");
		write('src/lists.test.ts', "git(['ls-files']);\n");
		write('src/awaits.test.ts', "await readFile('kit.glb');\n");
		write('src/pure.test.ts', "import './same';\n");
		write('src/reads.sweep.test.ts', "readFileSync('style.css');\n");
		git('add', '.');
		git('commit', '-qm', 'base');
	});
	afterEach(() => rmSync(repo, { recursive: true, force: true }));

	it('runs a disk-reading test when nothing it imports has changed', () => {
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		write('src/label.ts', '// new label\n');
		expect(changedFiles('origin/main', repo)).toEqual(['src/label.ts']);
		expect(diskTests(repo)).toEqual([
			'src/awaits.test.ts',
			'src/lists.test.ts',
			'src/reads.test.ts'
		]);
	});

	it('sees committed, staged, unstaged, untracked and moved files', () => {
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		git('mv', 'src/old.ts', 'src/moved.ts');
		git('commit', '-qm', 'move');
		write('src/staged.ts', '//\n');
		git('add', '.');
		write('src/label.ts', '// unstaged\n');
		write('src/untracked.ts', '//\n');
		expect(changedFiles('origin/main', repo)!.sort()).toEqual([
			'src/label.ts',
			'src/moved.ts',
			'src/old.ts',
			'src/staged.ts',
			'src/untracked.ts'
		]);
	});

	it('runs every quick test, and says so, when origin/main cannot be compared', () => {
		expect(changedFiles('origin/main', repo)).toBeNull();
		// No tool is installed in this repo, so each stage fails at once; its name shows the plan.
		const run = spawnSync(process.execPath, [resolve('tools/ci/fast.mjs'), '--changed'], {
			cwd: repo,
			encoding: 'utf8'
		});
		expect(run.stdout).toMatch(/cannot compare with origin\/main; running every quick test/);
		expect(run.stdout).toMatch(/FAIL tests \(no bakes or sweeps\)/);
	});
});

describe('ci:fast --shard on the command line', () => {
	it('exits 2 with a message on a bad value, before running anything', () => {
		const run = spawnSync(process.execPath, ['tools/ci/fast.mjs', '--shard', '3/2'], {
			encoding: 'utf8'
		});
		expect(run.status).toBe(2);
		expect(run.stderr).toMatch(/ci:fast: --shard 3\/2/);
		expect(run.stdout).not.toMatch(/ok |FAIL/);
	});

	it('exits 2 on --no-tests with a shard, before running anything (#3805)', () => {
		const run = spawnSync(process.execPath, ['tools/ci/fast.mjs', '--no-tests', '--shard', '1/2'], {
			encoding: 'utf8'
		});
		expect(run.status).toBe(2);
		expect(run.stderr).toMatch(/ci:fast: --no-tests/);
		expect(run.stdout).not.toMatch(/ok |FAIL/);
	});

	it('exits 2 on --changed with a shard or --no-tests (#4310)', () => {
		for (const other of [['--shard', '1/2'], ['--no-tests']]) {
			const run = spawnSync(process.execPath, ['tools/ci/fast.mjs', '--changed', ...other], {
				encoding: 'utf8'
			});
			expect(run.status).toBe(2);
			expect(run.stderr).toMatch(/ci:fast: --changed/);
			expect(run.stdout).not.toMatch(/ok |FAIL/);
		}
	});
});
