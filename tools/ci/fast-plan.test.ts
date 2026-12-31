// `ci:fast --shard <n>/<count>` (#3680).
import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { dealShards } from './sweep-shards';
import { parseChanged, parseNoTests, parseShard, planTasks } from './fast-plan.mjs';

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

describe('parseChanged (#4041)', () => {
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

	it('hands --changed to vitest: only tests whose imports reach a changed file (#4041)', () => {
		const tests = plan(null, { changed: 'origin/main' }).at(-1)!;
		expect(tests.slice(-2)).toEqual(['--changed', 'origin/main']);
		expect(tests).toContain('**/*.sweep.test.ts');
		expect(tests[0]!.startsWith('tests')).toBe(true);
		expect(names(plan(null, { changed: 'origin/main' }))).toHaveLength(5);
	});

	it('plain and sharded plans never carry --changed', () => {
		expect(plan(null).flat()).not.toContain('--changed');
		expect(plan({ index: 1, count: 2 }).flat()).not.toContain('--changed');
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

	it('exits 2 on --changed with a shard or --no-tests (#4041)', () => {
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
