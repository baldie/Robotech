import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	BUG_CAP,
	cap,
	CATALOG,
	commitsSince,
	countedBugs,
	emptyLedger,
	gitIn,
	LEDGER_BRANCH,
	LEDGER_FILE,
	parseCatalog,
	parseLedger,
	pathspec,
	rank,
	readLedger,
	stamped,
	writeLedger,
	type Area,
	type Git,
	type Ledger
} from './coverage.ts';

const area = (name: string, ...paths: string[]): Area => ({ name, paths, hint: '' });
const scan = (at: string, sha = 'x') => ({ at, sha, result: 'ok', scans: 1 });

describe('rank (David, #1437 question 3)', () => {
	const areas = [area('a', 'a/**'), area('b', 'b/**'), area('c', 'c/**'), area('d', 'd/**')];

	it('puts never-scanned areas first, busiest first, then catalog order', () => {
		const ledger: Ledger = { version: 1, areas: { a: scan('2026-12-01T00:00:00Z') } };
		const commits = { a: 50, b: 1, c: 3, d: 1 } as Record<string, number>;
		const order = rank(areas, ledger, (x) => commits[x.name]!).map((r) => r.area.name);
		expect(order).toEqual(['c', 'b', 'd', 'a']);
	});

	it('then most commits since the last scan, the oldest scan breaking ties', () => {
		const ledger: Ledger = {
			version: 1,
			areas: {
				a: scan('2026-12-03T00:00:00Z'),
				b: scan('2026-12-01T00:00:00Z'),
				c: scan('2026-12-02T00:00:00Z'),
				d: scan('2026-12-01T00:00:00Z')
			}
		};
		const commits = { a: 4, b: 2, c: 2, d: 0 } as Record<string, number>;
		const ranked = rank(areas, ledger, (x) => commits[x.name]!);
		expect(ranked.map((r) => r.area.name)).toEqual(['a', 'b', 'c', 'd']);
		expect(ranked[0]!.commits).toBe(4);
	});

	it('is deterministic: the same input gives the same order', () => {
		const once = rank(areas, emptyLedger(), () => 0).map((r) => r.area.name);
		expect(once).toEqual(['a', 'b', 'c', 'd']);
		expect(rank(areas, emptyLedger(), () => 0).map((r) => r.area.name)).toEqual(once);
	});
});

describe('the flood cap (David, #1437 question 2)', () => {
	it('counts every open bug but critical and low-priority ones, and no PRs', () => {
		const issues = [
			{ number: 1, labels: ['bug', 'high'] },
			{ number: 2, labels: ['bug', 'critical'] },
			{ number: 3, labels: ['bug', 'medium', 'agent-proposed'] },
			{ number: 4, labels: ['task'] },
			{ number: 5, labels: ['bug'], pull: true },
			{ number: 6, labels: ['bug', 'playtest'] },
			{ number: 7, labels: ['bug', 'low-priority'] }
		];
		expect(countedBugs(issues)).toEqual([1, 3, 6]);
	});

	it('applies at 8 open, not at 7', () => {
		expect(BUG_CAP).toBe(8);
		const bugs = (n: number) =>
			Array.from({ length: n }, (_, k) => ({ number: k, labels: ['bug'] }));
		expect(cap(bugs(7)).applies).toBe(false);
		expect(cap(bugs(8))).toMatchObject({ open: 8, limit: 8, applies: true });
		expect(cap([...bugs(7), { number: 99, labels: ['bug', 'critical'] }]).applies).toBe(false);
	});
});

describe('the ledger', () => {
	it('counts scans and keeps other areas', () => {
		const now = new Date('2026-12-15T07:00:00Z');
		const one = stamped(emptyLedger(), 'a', 'abc', 'nothing found', now);
		const two = stamped(stamped(one, 'b', 'abc', 'x', now), 'a', 'def', '1 filed', now);
		expect(two.areas.a).toEqual({
			at: '2026-12-15T07:00:00.000Z',
			sha: 'def',
			result: '1 filed',
			scans: 2
		});
		expect(two.areas.b!.scans).toBe(1);
	});

	it('reads missing or broken text as empty', () => {
		expect(parseLedger(null)).toEqual(emptyLedger());
		expect(parseLedger('{not json')).toEqual(emptyLedger());
		expect(
			parseLedger('{"version":1,"areas":{"a":{"at":"t","sha":"s","result":"r","scans":1}}}').areas
				.a!.sha
		).toBe('s');
	});
});

describe('the catalog', () => {
	const catalog = parseCatalog(readFileSync(CATALOG, 'utf8'));
	const git = gitIn(join(dirname(CATALOG), '../..'));

	it('has about 25 to 35 areas', () => {
		expect(catalog.length).toBeGreaterThanOrEqual(25);
		expect(catalog.length).toBeLessThanOrEqual(35);
	});

	it('leaves out tools/autonomy and docs', () => {
		for (const a of catalog) {
			for (const p of a.paths) expect(p).not.toMatch(/^(tools\/autonomy|docs)\b/);
		}
	});

	it('every path matches a tracked file', () => {
		const dead: string[] = [];
		for (const a of catalog) {
			for (const p of a.paths) {
				if (git(['ls-files', '--', pathspec(p)]) === '') dead.push(`${a.name}: ${p}`);
			}
		}
		expect(dead).toEqual([]);
	});

	it('rejects duplicate names and empty paths', () => {
		expect(() =>
			parseCatalog('{"areas":[{"name":"a","paths":["x"]},{"name":"a","paths":["y"]}]}')
		).toThrow(/twice/);
		expect(() => parseCatalog('{"areas":[{"name":"a","paths":[]}]}')).toThrow(/no paths/);
	});
});

describe('git: commits since a scan, and stamping the ledger branch', () => {
	let root: string;
	let git: Git;
	let remote: Git;
	const commit = (file: string, msg: string) => {
		mkdirSync(join(root, 'work', dirname(file)), { recursive: true });
		writeFileSync(join(root, 'work', file), `${msg}\n`);
		git(['add', file]);
		git(['commit', '--quiet', '-m', msg]);
		return git(['rev-parse', 'HEAD']);
	};

	beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), 'coverage-test-'));
		mkdirSync(join(root, 'remote.git'));
		remote = gitIn(join(root, 'remote.git'));
		remote(['init', '--quiet', '--bare']);
		mkdirSync(join(root, 'work'));
		git = gitIn(join(root, 'work'));
		git(['init', '--quiet', '-b', 'main']);
		git(['config', 'user.name', 'Test']);
		git(['config', 'user.email', 'test@example.com']);
		git(['remote', 'add', 'origin', join(root, 'remote.git')]);
	});
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	it('counts the commits under an area since its last scan, merges left out', () => {
		const fly = area('flight', 'src/flight/**');
		commit('src/flight/a.ts', 'f1');
		commit('src/other/b.ts', 'o1');
		const scanned = commit('src/flight/c/deep.ts', 'f2');
		expect(commitsSince(git, 'HEAD', fly, null)).toBe(2);
		commit('src/flight/a.ts', 'f3');
		git(['checkout', '--quiet', '-b', 'side']);
		commit('src/flight/side.ts', 'f4');
		git(['checkout', '--quiet', 'main']);
		git(['merge', '--quiet', '--no-ff', '-m', 'merge side', 'side']);
		const last = { at: '2026-12-01T00:00:00Z', sha: scanned, result: 'ok', scans: 1 };
		expect(commitsSince(git, 'HEAD', fly, last)).toBe(2);
		expect(commitsSince(git, 'HEAD', area('other', 'src/other/**'), last)).toBe(0);
	});

	it('falls back to the scan time when the scanned commit is unknown', () => {
		const fly = area('flight', 'src/flight/**');
		const future = { at: '2090-01-01T00:00:00Z', sha: 'f'.repeat(40), result: 'ok', scans: 1 };
		expect(commitsSince(git, 'HEAD', fly, future)).toBe(0);
		const past = { ...future, at: '2000-01-01T00:00:00Z' };
		expect(commitsSince(git, 'HEAD', fly, past)).toBe(4);
	});

	it('reads an empty ledger before the branch exists, then stamps it without touching the work tree', () => {
		git(['push', '--quiet', 'origin', 'main']);
		expect(readLedger(git)).toEqual(emptyLedger());
		const head = git(['rev-parse', 'HEAD']);
		const status = git(['status', '--porcelain']);
		const now = new Date('2026-12-15T07:00:00Z');
		writeLedger(git, (l) => stamped(l, 'flight', head, '1 filed (#9)', now), 'first');
		writeLedger(git, (l) => stamped(l, 'other', head, 'nothing', now), 'second');
		const ledger = readLedger(git);
		expect(Object.keys(ledger.areas).sort()).toEqual(['flight', 'other']);
		expect(ledger.areas.flight).toMatchObject({ sha: head, result: '1 filed (#9)', scans: 1 });
		expect(git(['rev-parse', 'HEAD'])).toBe(head);
		expect(git(['status', '--porcelain'])).toBe(status);
		expect(git(['rev-parse', '--abbrev-ref', 'HEAD'])).toBe('main');
		expect(remote(['rev-list', '--count', LEDGER_BRANCH])).toBe('2');
		expect(remote(['ls-tree', '--name-only', LEDGER_BRANCH])).toBe(LEDGER_FILE);
	});

	// #1675: a stamp must land or fail. A push that exits 0 without reaching the
	// branch the ledger is read from (a proxy that swallows it, a push URL that
	// differs from the fetch URL) must not report success.
	it('fails loudly when a push exits 0 but the ledger branch does not change', () => {
		const sink = join(root, 'sink.git');
		// A copy of the remote, so the push has every parent and exits 0.
		git(['clone', '--quiet', '--bare', join(root, 'remote.git'), sink]);
		const before = remote(['rev-parse', LEDGER_BRANCH]);
		git(['remote', 'set-url', '--push', 'origin', sink]);
		try {
			const now = new Date('2026-12-15T08:19:00Z');
			expect(() =>
				writeLedger(git, (l) => stamped(l, 'flight', 'a'.repeat(40), 'lost', now), 'lost')
			).toThrow(/did not land/);
		} finally {
			git(['remote', 'set-url', '--push', 'origin', join(root, 'remote.git')]);
		}
		expect(remote(['rev-parse', LEDGER_BRANCH])).toBe(before);
		expect(readLedger(git).areas.flight?.result).toBe('1 filed (#9)');
	});

	it('fails when the remote rejects the push', () => {
		const hook = join(root, 'remote.git', 'hooks', 'pre-receive');
		writeFileSync(hook, '#!/bin/sh\necho refused by test >&2\nexit 1\n', { mode: 0o755 });
		try {
			const before = remote(['rev-parse', LEDGER_BRANCH]);
			const now = new Date('2026-12-15T09:00:00Z');
			expect(() =>
				writeLedger(git, (l) => stamped(l, 'flight', 'b'.repeat(40), 'no', now), 'no')
			).toThrow(/refused by test/);
			expect(remote(['rev-parse', LEDGER_BRANCH])).toBe(before);
		} finally {
			rmSync(hook);
		}
	});

	it('wins a race with another run: re-reads, keeps both stamps, and lands', () => {
		const now = new Date('2026-12-15T10:00:00Z');
		let raced = false;
		const ledger = writeLedger(
			git,
			(l) => {
				if (!raced) {
					raced = true;
					// Another run stamps between this run's read and its push.
					writeLedger(git, (m) => stamped(m, 'other', 'c'.repeat(40), 'rival', now), 'rival');
				}
				return stamped(l, 'flight', 'd'.repeat(40), 'mine', now);
			},
			'mine'
		);
		const back = readLedger(git);
		expect(back.areas.flight).toEqual(ledger.areas.flight);
		expect(back.areas.flight).toMatchObject({ result: 'mine', scans: 2 });
		expect(back.areas.other).toMatchObject({ result: 'rival', scans: 2 });
	});
});
