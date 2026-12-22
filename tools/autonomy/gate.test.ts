import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { larkGate, larkVerdict, machClear, machGate, machVerdict, runId, show } from './gate.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe('machVerdict', () => {
	it('runs with no lock and no last run', () => {
		expect(machVerdict(null, null, NOW)).toEqual({ run: true });
		expect(machVerdict({}, {}, NOW)).toEqual({ run: true });
	});
	it('exits on a live lock', () => {
		const v = machVerdict({ run: 'mach-x', started: ago(2) }, null, NOW);
		expect(show(v)).toMatch(/^exit: lock held by mach-x started 2 h ago/);
	});
	it('ignores a stale lock', () => {
		expect(machVerdict({ run: 'mach-x', started: ago(5.1) }, null, NOW)).toEqual({ run: true });
	});
	it('exits when the last run finished under 5.5 h ago', () => {
		expect(machVerdict(null, { ended: ago(5.4) }, NOW).run).toBe(false);
		expect(machVerdict(null, { ended: ago(5.6) }, NOW).run).toBe(true);
	});
});

describe('larkVerdict', () => {
	it('exits on an idea under 20 h old', () => {
		expect(show(larkVerdict(ago(19.9), NOW))).toMatch(/^exit: an idea was filed 19.9 h ago/);
	});
	it('runs on an older idea or none', () => {
		expect(larkVerdict(ago(20.1), NOW).run).toBe(true);
		expect(larkVerdict(null, NOW).run).toBe(true);
	});
	it('reads the newest idea issue through the API', async () => {
		const asked: string[] = [];
		const api = (async (path: string) => {
			asked.push(path);
			return [{ created_at: ago(3) }];
		}) as never;
		expect((await larkGate(api, NOW)).run).toBe(false);
		expect(asked[0]).toContain('labels=idea');
		expect((await larkGate((async () => []) as never, NOW)).run).toBe(true);
	});
});

describe('machGate against a local throwaway remote', () => {
	const dirs: string[] = [];
	afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
	const g = (cwd: string, ...a: string[]) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
			cwd,
			encoding: 'utf8'
		});

	function remote(files: Record<string, string> = {}) {
		const root = mkdtempSync(join(tmpdir(), 'gate-test-'));
		dirs.push(root);
		const bare = join(root, 'remote.git');
		const seed = join(root, 'seed');
		mkdirSync(seed);
		g(root, 'init', '-q', '--bare', bare);
		g(seed, 'init', '-q', '-b', 'mach-data');
		writeFileSync(join(seed, 'README'), 'x');
		for (const [k, v] of Object.entries(files)) writeFileSync(join(seed, k), v);
		g(seed, 'add', '.');
		g(seed, 'commit', '-q', '-m', 'seed');
		g(seed, 'push', '-q', bare, 'mach-data');
		return bare;
	}
	const lockOn = (bare: string) =>
		JSON.parse(g(bare, 'show', 'mach-data:lock.json')) as Record<string, string>;

	it('takes the lock, then the next caller exits', () => {
		const bare = remote();
		expect(machGate({ remote: bare, now: NOW, run: 'mach-a' })).toEqual({ run: true });
		expect(lockOn(bare)).toEqual({ run: 'mach-a', started: NOW.toISOString() });
		const second = machGate({ remote: bare, now: new Date(NOW.getTime() + 3_600_000) });
		expect(show(second)).toMatch(/^exit: lock held by mach-a/);
	});
	it('takes over a stale lock', () => {
		const bare = remote({ 'lock.json': JSON.stringify({ run: 'old', started: ago(6) }) });
		expect(machGate({ remote: bare, now: NOW, run: 'mach-b' }).run).toBe(true);
		expect(lockOn(bare)['run']).toBe('mach-b');
	});
	it('a dry run checks but writes nothing', () => {
		const bare = remote();
		expect(machGate({ remote: bare, now: NOW, dryRun: true }).run).toBe(true);
		expect(() => g(bare, 'show', 'mach-data:lock.json')).toThrow();
	});
	it('exits on a lost race', () => {
		const bare = remote();
		writeFileSync(
			join(bare, 'hooks', 'pre-receive'),
			'#!/bin/sh\necho "! [remote rejected] mach-data (fetch first)" >&2\nexit 1\n',
			{ mode: 0o755 }
		);
		const v = machGate({ remote: bare, now: NOW, run: 'mach-c' });
		expect(show(v)).toBe('exit: lost the lock race to another run');
	});
	it('resolves a remote name such as origin, and clearing twice is harmless', () => {
		const bare = remote();
		const work = join(dirs[0]!, 'work');
		mkdirSync(work);
		g(work, 'init', '-q');
		g(work, 'remote', 'add', 'origin', bare);
		const prev = process.cwd();
		process.chdir(work);
		try {
			expect(machGate({ remote: 'origin', now: NOW, run: 'mach-f' }).run).toBe(true);
			expect(machClear('origin', NOW)).toBe('cleared');
			expect(machClear('origin', NOW)).toBe('no lock');
		} finally {
			process.chdir(prev);
		}
	});
	it('clears the lock', () => {
		const bare = remote();
		machGate({ remote: bare, now: NOW, run: 'mach-d' });
		expect(machClear(bare, NOW)).toBe('cleared');
		expect(machGate({ remote: bare, now: NOW, run: 'mach-e' }).run).toBe(true);
	});
});

describe('runId', () => {
	it('stamps to the minute', () => {
		expect(runId(new Date('2026-12-22T03:07:09Z'))).toBe('mach-20261222T0307Z');
	});
});
