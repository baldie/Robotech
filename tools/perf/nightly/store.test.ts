import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { missed, type Night } from './judge.ts';
import { NIGHTS_PATH, readBranch, withNights } from './store.ts';

const root = mkdtempSync(join(tmpdir(), 'nights-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('the nights file', () => {
	it('holds one line a night, the newest word on it, in date order', () => {
		const ran: Night = { v: 1, date: '2027-01-02', state: 'ran' };
		const text = withNights(`${JSON.stringify(ran)}\n`, [
			missed('2027-01-01', 'nothing ran'),
			{ ...ran, minutes: 9 }
		]);
		const lines = text.trimEnd().split('\n');
		expect(lines.map((l) => (JSON.parse(l) as Night).date)).toEqual(['2027-01-01', '2027-01-02']);
		expect(text).toContain('"minutes":9');
	});

	it('is read from the branch, from a folder deep in the checkout', () => {
		const origin = join(root, 'origin');
		const clone = join(root, 'clone');
		const git = (cwd: string, ...args: string[]) => {
			const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
				cwd,
				encoding: 'utf8'
			});
			if (r.status !== 0) throw new Error(r.stderr);
		};
		mkdirSync(join(origin, 'nightly'), { recursive: true });
		git(origin, 'init', '-q', '-b', 'mach-data');
		git(origin, 'commit', '-q', '--allow-empty', '-m', 'empty');
		git(root, 'clone', '-q', origin, clone);
		const deep = join(clone, 'tools', 'perf');
		mkdirSync(deep, { recursive: true });
		expect(readBranch('mach-data', deep)).toEqual([]);
		const night = missed('2027-01-01', 'the PC was in use');
		writeFileSync(join(origin, NIGHTS_PATH), withNights('', [night]));
		git(origin, 'add', '.');
		git(origin, 'commit', '-q', '-m', 'a night');
		expect(readBranch('mach-data', deep)).toEqual([night]);
		expect(() => readBranch('no-such-branch', deep)).toThrow(/could not read/);
	});
});
