// Which checks each refresh runs on the merged tree before it pushes (#3805):
// the sweep's own only typecheck, format and lint, `npm run pr:refresh` all of
// ci:fast. Both run for real on a temporary repo with its own origin; only
// `npm` and `npx` are stand-ins, first on PATH, that log what they were asked.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planTasks } from '../ci/fast-plan.mjs';
import { Stop } from './refresh-merge';
import { localRefresh } from './sweep-refresh';

const ROOT = process.cwd();
let tmp = '';
let work = '';
let mainSha = '';

const git = (...args: string[]) => {
	const r = spawnSync('git', args, { cwd: work, encoding: 'utf8' });
	if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
	return r.stdout.trim();
};
const commit = (file: string) => {
	writeFileSync(join(work, file), `${file}\n`);
	git('add', '-A');
	git('commit', '-q', '-m', file);
};
const pushed = () => git('ls-remote', 'origin', 'refs/heads/issue-7').split(/\s/)[0];
/** The npm commands run, but the install. */
const npmRuns = () => {
	const log = join(tmp, 'npm.log');
	const lines = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
	return lines.filter((l) => !l.startsWith('ci '));
};
/** The stages a logged `run ci:fast …` runs. */
const stages = (line: string) => {
	expect(line).toMatch(/^run ci:fast( |$)/);
	return (planTasks({ tests: !line.split(' ').includes('--no-tests') }) as string[][]).map(
		(t) => t[0]!
	);
};

// The stand-ins are shell scripts, which Windows cannot start by name.
describe.skipIf(process.platform === 'win32')('the checks a refresh runs (#3805)', () => {
	beforeEach(() => {
		tmp = mkdtempSync(join(tmpdir(), 'refresh-checks-'));
		work = join(tmp, 'work');
		const bin = join(tmp, 'bin');
		mkdirSync(work);
		mkdirSync(bin);
		writeFileSync(
			join(bin, 'npm'),
			'#!/bin/sh\necho "$*" >> "$FAKE_NPM_LOG"\n[ "$1" = ci ] && exit 0\nprintf "%s\\n" "$FAKE_NPM_OUT"\nexit "$FAKE_NPM_STATUS"\n',
			{ mode: 0o755 }
		);
		writeFileSync(join(bin, 'npx'), '#!/bin/sh\nprintf "%s" "$FAKE_PR"\n', { mode: 0o755 });
		for (const [k, v] of Object.entries({
			PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`,
			FAKE_NPM_LOG: join(tmp, 'npm.log'),
			FAKE_NPM_OUT: '',
			FAKE_NPM_STATUS: '0',
			FAKE_PR: JSON.stringify({
				state: 'open',
				base: { ref: 'main' },
				head: { ref: 'issue-7', repo: { full_name: 'baldie/Robotech' } }
			}),
			GIT_AUTHOR_NAME: 't',
			GIT_AUTHOR_EMAIL: 't@example.com',
			GIT_COMMITTER_NAME: 't',
			GIT_COMMITTER_EMAIL: 't@example.com',
			GIT_CONFIG_COUNT: '1',
			GIT_CONFIG_KEY_0: 'commit.gpgsign',
			GIT_CONFIG_VALUE_0: 'false'
		})) {
			vi.stubEnv(k, v);
		}
		// issue-7 and main each a commit past their fork; node_modules ignored, as here.
		git('init', '-q', '-b', 'main');
		writeFileSync(join(work, '.gitignore'), 'node_modules\n');
		commit('base.md');
		git('init', '-q', '--bare', join(tmp, 'origin.git'));
		git('remote', 'add', 'origin', join(tmp, 'origin.git'));
		git('switch', '-q', '-c', 'issue-7');
		commit('pr.md');
		git('switch', '-q', 'main');
		commit('main.md');
		git('push', '-q', 'origin', 'main', 'issue-7');
		mainSha = git('rev-parse', 'main');
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		rmSync(tmp, { recursive: true, force: true });
	});

	const sweep = () => localRefresh(work, () => undefined)('issue-7', mainSha);

	it("the sweep's refresh runs typecheck, format and lint, never the tests, then pushes", async () => {
		expect(await sweep()).toEqual({ merged: true, resolved: [] });
		expect(npmRuns()).toHaveLength(1);
		expect(stages(npmRuns()[0]!)).toEqual([
			'typecheck (game)',
			'typecheck (tools)',
			'prettier',
			'eslint'
		]);
		expect(pushed()).toBe(git('rev-parse', 'HEAD'));
		expect(git('log', '-1', '--format=%P').split(' ')).toContain(mainSha);
	});

	it.each(['typecheck (game)', 'typecheck (tools)', 'prettier', 'eslint'])(
		"a red %s still stops the sweep's refresh for a builder, with nothing pushed",
		async (stage) => {
			// The refresh echoes the check's output: keep these made-up FAILs out of the log.
			vi.spyOn(process.stdout, 'write').mockReturnValue(true);
			const before = pushed();
			vi.stubEnv('FAKE_NPM_STATUS', '1');
			vi.stubEnv('FAKE_NPM_OUT', `FAIL ${stage} (3.1s)`);
			const error: unknown = await sweep().catch((e: unknown) => e);
			expect(error).toBeInstanceOf(Stop);
			expect((error as Error).message).toContain(`failed on the merge: ${stage} failed`);
			expect(pushed()).toBe(before);
			expect(git('status', '--porcelain')).toBe('');
		}
	);

	it('npm run pr:refresh still runs all of ci:fast, the tests included', () => {
		const r = spawnSync(
			process.execPath,
			[
				'--import',
				import.meta.resolve('tsx'),
				resolve(ROOT, 'tools/autonomy/refresh-pr.ts'),
				'7',
				'--no-wait'
			],
			{ cwd: work, encoding: 'utf8' }
		);
		expect(r.stderr).toBe('');
		expect(r.status).toBe(0);
		expect(npmRuns()).toEqual(['run ci:fast']);
		expect(stages(npmRuns()[0]!)).toContain('tests (no bakes or sweeps)');
		expect(pushed()).toBe(git('rev-parse', 'issue-7'));
	});
});
