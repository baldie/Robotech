import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mergeMain, Stop, type MergeOpts } from './refresh-merge';

const B = 'tools/visual/baselines/linux';
const ENV = {
	...process.env,
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@example.com',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@example.com',
	// Machine git config (signing, Windows core.autocrlf=true) must not reach the temp repos.
	GIT_CONFIG_COUNT: '2',
	GIT_CONFIG_KEY_0: 'commit.gpgsign',
	GIT_CONFIG_VALUE_0: 'false',
	GIT_CONFIG_KEY_1: 'core.autocrlf',
	GIT_CONFIG_VALUE_1: 'false'
};

let dir = '';
const git = (...args: string[]) => {
	const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: ENV });
	if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
	return r.stdout.trim();
};
const write = (path: string, text: string | Buffer) => {
	mkdirSync(dirname(join(dir, path)), { recursive: true });
	writeFileSync(join(dir, path), text);
};
const commit = (msg: string) => {
	git('add', '-A');
	git('commit', '-q', '-m', msg);
};

/** main and issue-1 forked from one base; each side's edits applied after. */
function fork(base: () => void, onMain: () => void, onPr: () => void): void {
	base();
	commit('base');
	git('switch', '-q', '-c', 'issue-1');
	onPr();
	commit('pr');
	git('switch', '-q', 'main');
	onMain();
	commit('main');
	git('switch', '-q', 'issue-1');
}

const logs: string[] = [];
function opts(over: Partial<MergeOpts> = {}): MergeOpts {
	return {
		cwd: dir,
		ref: 'issue-1',
		base: 'main',
		env: ENV,
		log: (l) => logs.push(l),
		ciFast: () => ({ status: 0, out: '' }),
		runAlone: () => ({ status: 0, output: '' }),
		...over
	};
}
const clean = () => git('status', '--porcelain') === '';

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'refresh-merge-'));
	git('init', '-q', '-b', 'main');
	logs.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('mergeMain on temp repos (#1415)', () => {
	it("merges PR #1412's case cleanly: both sides appended to Taste.md, which GitHub calls a conflict", () => {
		// The repo's own .gitattributes: Taste.md and CutList.md merge=union.
		copyFileSync(join(process.cwd(), '.gitattributes'), join(dir, '.gitattributes'));
		fork(
			() => {
				write('Taste.md', '# Taste\n\n- old verdict\n');
				write('src/a.ts', 'export const a = 1;\n');
			},
			() => write('Taste.md', '# Taste\n\n- old verdict\n- main verdict\n'),
			() => {
				write('Taste.md', '# Taste\n\n- old verdict\n- PR verdict\n');
				write('src/b.ts', 'export const b = 2;\n');
			}
		);
		// `resolved: []`: git merged it with no conflict at all. The next test
		// is the same edit without the union driver (GitHub's view): a conflict.
		const r = mergeMain(opts());
		expect(r).toEqual({ merged: true, resolved: [], retried: [] });
		expect(clean()).toBe(true);
		const taste = readFileSync(join(dir, 'Taste.md'), 'utf8');
		expect(taste).toContain('- main verdict');
		expect(taste).toContain('- PR verdict');
		expect(git('log', '-1', '--format=%P').split(' ')).toHaveLength(2);
	});

	it('keeps both sides itself when no union driver applies (append-only fallback)', () => {
		fork(
			() => write('CutList.md', '# Cut\n\n- old\n'),
			() => write('CutList.md', '# Cut\n\n- old\n- main cut\n'),
			() => write('CutList.md', '# Cut\n\n- old\n- PR cut\n')
		);
		const r = mergeMain(opts());
		expect(r).toEqual({ merged: true, resolved: ['CutList.md'], retried: [] });
		expect(readFileSync(join(dir, 'CutList.md'), 'utf8')).toBe(
			'# Cut\n\n- old\n- main cut\n- PR cut\n'
		);
		expect(clean()).toBe(true);
	});

	it("takes main's baseline PNG on a PNG conflict", () => {
		fork(
			() => write(`${B}/spawn.png`, Buffer.from([1, 2, 3])),
			() => write(`${B}/spawn.png`, Buffer.from([4, 5, 6])),
			() => write(`${B}/spawn.png`, Buffer.from([7, 8, 9]))
		);
		const r = mergeMain(opts());
		expect(r).toEqual({ merged: true, resolved: [`${B}/spawn.png`], retried: [] });
		expect([...readFileSync(join(dir, `${B}/spawn.png`))]).toEqual([4, 5, 6]);
	});

	it('stops on a code conflict, naming the file, and leaves the tree clean', () => {
		fork(
			() => write('src/a.ts', 'export const a = 1;\n'),
			() => write('src/a.ts', 'export const a = 2;\n'),
			() => write('src/a.ts', 'export const a = 3;\n')
		);
		const head = git('rev-parse', 'HEAD');
		let ran = false;
		const call = () => mergeMain(opts({ ciFast: () => ((ran = true), { status: 0, out: '' }) }));
		expect(call).toThrow(Stop);
		expect(call).toThrow('code conflicts with main: src/a.ts');
		expect(ran).toBe(false);
		expect(clean()).toBe(true);
		expect(git('rev-parse', 'HEAD')).toBe(head);
	});

	it('stops on a red ci:fast and leaves the tree clean', () => {
		fork(
			() => write('src/a.ts', 'export const a = 1;\n'),
			() => write('src/c.ts', 'export const c = 1;\n'),
			() => write('src/b.ts', 'export const b = 1;\n')
		);
		const red = 'FAIL typecheck (tools) (3.1s)\nsrc/b.ts: error';
		expect(() => mergeMain(opts({ ciFast: () => ({ status: 1, out: red }) }))).toThrow(
			/ci:fast failed on the merge: typecheck \(tools\) failed/
		);
		expect(clean()).toBe(true);
	});

	it('aborts the merge when ciFast throws (a failed install), not only on a Stop', () => {
		fork(
			() => write('a.md', 'a\n'),
			() => write('b.md', 'b\n'),
			() => write('c.md', 'c\n')
		);
		const failing = () => {
			throw new Error('npm ci failed (exit 1)');
		};
		expect(() => mergeMain(opts({ ciFast: failing }))).toThrow('npm ci failed');
		expect(clean()).toBe(true);
	});

	it('does nothing when the branch already holds main', () => {
		fork(
			() => write('a.md', 'a\n'),
			() => write('m.md', 'm\n'),
			() => write('b.md', 'b\n')
		);
		git('merge', '-q', 'main');
		expect(mergeMain(opts())).toEqual({ merged: false });
	});
});
