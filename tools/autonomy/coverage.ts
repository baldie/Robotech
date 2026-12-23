// The bug loop's scan order and flood cap (#1437). A nightly cloud task runs
// tools/autonomy/bug-producer.md; that brief asks this script which area to
// deep-scan, and stamps the area when the scan is done.
//
//   npm run coverage:next                    # one JSON line: the cap, then the area to scan
//   npm run coverage:next -- --no-cap        # skip the GitHub read (tests, a local look)
//   npm run coverage:next -- --all           # every area, ranked, one per line
//   npm run coverage:stamp -- <area> "<result>" [--sha <main sha scanned>]
//
// David, 2026-12-14 (#1437):
// - Cap: a run scans nothing and files nothing while BUG_CAP or more bugs are
//   open. The count is every open `bug` except those labelled `critical` or `low-priority` (#1809),
//   whoever filed them.
// - Shutdown (#2794): `next` answers skip while the factory is shut down.
// - Order: never-scanned areas first, then the most commits merged under the
//   area's paths since its last scan, the oldest scan breaking ties.
//
// The catalog (coverage-areas.json) is committed on main. The ledger, which
// says when each area was last scanned and at which main commit, lives on
// the `autonomy-ledger` branch so every cloud run shares it; `stamp` commits
// to it with git plumbing and leaves the working tree, the index and the
// checked-out branch alone (the way `shot --upload` pushes to decision-media).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP } from './app-token.ts';

/** Open non-critical bugs at which a run files nothing (David, #1437 question 1; raised from 5 to 8 by David, 2026-12-16: fixes land in about 2.5 h, so 5 idled 2 of 9 runs). */
export const BUG_CAP = 8;
export const LEDGER_BRANCH = 'autonomy-ledger';
export const LEDGER_FILE = 'coverage-ledger.json';
export const CATALOG = resolve(import.meta.dirname, 'coverage-areas.json');
/** The local ref a fetch of the ledger branch lands on. */
const LEDGER_REF = 'refs/coverage/ledger';

export interface Area {
	name: string;
	/** Git glob pathspecs, e.g. `src/core/flight/**`. */
	paths: string[];
	hint: string;
}

export interface Scan {
	/** ISO time the scan was stamped. */
	at: string;
	/** The main commit the scan read; commits after it count as new. */
	sha: string;
	/** One line: what the run found. */
	result: string;
	/** How many times the area has been scanned. */
	scans: number;
}

export interface Ledger {
	version: 1;
	areas: Record<string, Scan>;
}

export const emptyLedger = (): Ledger => ({ version: 1, areas: {} });

export interface Ranked {
	area: Area;
	last: Scan | null;
	/** Commits on main under the area's paths since its last scan (all of them if never scanned). */
	commits: number;
}

// --- Pure ---------------------------------------------------------------------

/** Reads and checks the catalog: unique names, at least one path each. */
export function parseCatalog(text: string): Area[] {
	const raw = JSON.parse(text) as { areas?: unknown };
	if (!Array.isArray(raw.areas)) throw new Error('catalog: no `areas` list');
	const seen = new Set<string>();
	return raw.areas.map((a: Partial<Area>, k: number) => {
		if (typeof a.name !== 'string' || !/^[a-z0-9-]+$/.test(a.name)) {
			throw new Error(`catalog: area ${k} needs a kebab-case name`);
		}
		if (seen.has(a.name)) throw new Error(`catalog: ${a.name} is listed twice`);
		seen.add(a.name);
		if (!Array.isArray(a.paths) || a.paths.length === 0) {
			throw new Error(`catalog: ${a.name} has no paths`);
		}
		return { name: a.name, paths: a.paths.map(String), hint: String(a.hint ?? '') };
	});
}

/** Reads a ledger, or an empty one for missing or unreadable text. */
export function parseLedger(text: string | null): Ledger {
	if (!text) return emptyLedger();
	try {
		const raw = JSON.parse(text) as Partial<Ledger>;
		return raw && typeof raw.areas === 'object' && raw.areas !== null
			? { version: 1, areas: raw.areas }
			: emptyLedger();
	} catch {
		return emptyLedger();
	}
}

/**
 * The scan order (David, #1437 question 3): never-scanned areas first (most
 * commits, then catalog order, so the busiest unscanned code goes first and
 * the order is fixed); then most commits since the last scan; then the oldest
 * scan; then catalog order. Deterministic.
 */
export function rank(
	areas: readonly Area[],
	ledger: Ledger,
	commits: (area: Area, last: Scan | null) => number
): Ranked[] {
	const rows = areas.map((area, k) => {
		const last = ledger.areas[area.name] ?? null;
		return { area, last, commits: commits(area, last), k };
	});
	rows.sort((a, b) => {
		const never = Number(b.last === null) - Number(a.last === null);
		if (never) return never;
		if (b.commits !== a.commits) return b.commits - a.commits;
		const at = (r: typeof a) => (r.last ? Date.parse(r.last.at) || 0 : 0);
		return at(a) - at(b) || a.k - b.k;
	});
	return rows.map(({ area, last, commits }) => ({ area, last, commits }));
}

export interface OpenIssue {
	number: number;
	labels: string[];
	/** Set on pull requests, which the issues API also lists. */
	pull?: boolean;
}

/** The bugs the cap counts (David, #1437 question 2): open `bug`, not `critical`, not `low-priority` (they wait behind tasks, #1809), not a PR. */
export function countedBugs(issues: readonly OpenIssue[]): number[] {
	return issues
		.filter(
			(i) =>
				!i.pull &&
				i.labels.includes('bug') &&
				!i.labels.includes('critical') &&
				!i.labels.includes('low-priority')
		)
		.map((i) => i.number)
		.sort((a, b) => a - b);
}

export interface Cap {
	open: number;
	limit: number;
	/** True: scan nothing, file nothing, report the skip. */
	applies: boolean;
	bugs: number[];
}

export function cap(issues: readonly OpenIssue[], limit = BUG_CAP): Cap {
	const bugs = countedBugs(issues);
	return { open: bugs.length, limit, applies: bugs.length >= limit, bugs };
}

/** The ledger after a scan of `name` at main commit `sha`. Pure. */
export function stamped(
	ledger: Ledger,
	name: string,
	sha: string,
	result: string,
	now: Date
): Ledger {
	const prev = ledger.areas[name];
	return {
		version: 1,
		areas: {
			...ledger.areas,
			[name]: { at: now.toISOString(), sha, result, scans: (prev?.scans ?? 0) + 1 }
		}
	};
}

/** A catalog path as a git pathspec: globs match across `/` with `**`. */
export const pathspec = (p: string) => `:(glob)${p}`;

// --- Git ----------------------------------------------------------------------

export interface Git {
	(args: string[], env?: NodeJS.ProcessEnv): string;
}

/** A git runner in `cwd`, throwing on failure. */
export function gitIn(cwd: string): Git {
	return (args, env = {}) => {
		const run = spawnSync('git', args, {
			cwd,
			encoding: 'utf8',
			env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', ...env }
		});
		if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr || run.stdout}`);
		return run.stdout.trim();
	};
}

/**
 * Commits reachable from `ref` that touch the area's paths and are newer than
 * the last scan: after its commit when the repo has it, else after its time
 * (a scan stamped from a commit this clone lacks, say). Merges are left out,
 * so a PR counts once per commit it brought, not again for its merge.
 */
export function commitsSince(git: Git, ref: string, area: Area, last: Scan | null): number {
	const specs = ['--', ...area.paths.map(pathspec)];
	if (last === null) return Number(git(['rev-list', '--count', '--no-merges', ref, ...specs]));
	let known = false;
	try {
		git(['merge-base', '--is-ancestor', last.sha, ref]);
		known = true;
	} catch {
		// not an ancestor, or not in this clone: fall back to the scan time
	}
	const range = known ? [`${last.sha}..${ref}`] : [`--since=${last.at}`, ref];
	return Number(git(['rev-list', '--count', '--no-merges', ...range, ...specs]));
}

/** The ledger on `origin`'s ledger branch, or an empty one if the branch does not exist yet. */
export function readLedger(git: Git, remote = 'origin'): Ledger {
	try {
		git(['fetch', '--quiet', '--depth=1', remote, `+refs/heads/${LEDGER_BRANCH}:${LEDGER_REF}`]);
	} catch (e) {
		if (/couldn't find remote ref|not found/i.test((e as Error).message)) return emptyLedger();
		throw e;
	}
	try {
		return parseLedger(git(['show', `${LEDGER_REF}:${LEDGER_FILE}`]));
	} catch {
		return emptyLedger();
	}
}

/** Areas whose entry differs between two ledgers. Pure. */
export function changedAreas(before: Ledger, after: Ledger): string[] {
	const names = new Set([...Object.keys(before.areas), ...Object.keys(after.areas)]);
	return [...names].filter(
		(n) => JSON.stringify(before.areas[n] ?? null) !== JSON.stringify(after.areas[n] ?? null)
	);
}

/**
 * Writes the ledger with `update` applied as one commit on the ledger branch
 * and pushes it, creating the branch on first use. Re-reads and retries when
 * another run pushed first. Leaves the working tree and index alone.
 *
 * A stamp lands or throws (#1675): after the push it reads the branch back and
 * throws unless every entry this update changed shows there as written. A push
 * that exits 0 without reaching the branch (a proxy that swallows it, a push
 * URL other than the fetch URL) never reports success.
 */
export function writeLedger(
	git: Git,
	update: (l: Ledger) => Ledger,
	message: string,
	remote = 'origin'
): Ledger {
	const dir = mkdtempSync(join(tmpdir(), 'coverage-index-'));
	try {
		for (let attempt = 1; ; attempt++) {
			const base = readLedger(git, remote);
			const ledger = update(base);
			let parent: string | null = null;
			try {
				parent = git(['rev-parse', '--verify', '--quiet', `${LEDGER_REF}^{commit}`]) || null;
			} catch {
				parent = null;
			}
			const env = { GIT_INDEX_FILE: join(dir, `index-${attempt}`) };
			if (parent) git(['read-tree', parent], env);
			else git(['read-tree', '--empty'], env);
			const blob = gitWithInput(git, ['hash-object', '-w', '--stdin'], json(ledger));
			git(['update-index', '--add', '--cacheinfo', `100644,${blob},${LEDGER_FILE}`], env);
			const tree = git(['write-tree'], env);
			const commit = git([
				'-c',
				'user.name=Robotech Runner',
				'-c',
				'user.email=robotech-runner@users.noreply.github.com',
				'commit-tree',
				tree,
				...(parent ? ['-p', parent] : []),
				'-m',
				message
			]);
			try {
				git(['push', '--quiet', remote, `${commit}:refs/heads/${LEDGER_BRANCH}`]);
			} catch (e) {
				if (attempt >= 4) throw e;
				continue;
			}
			const back = readLedger(git, remote);
			const lost = changedAreas(base, ledger).filter(
				(n) => JSON.stringify(back.areas[n] ?? null) !== JSON.stringify(ledger.areas[n] ?? null)
			);
			if (lost.length > 0) {
				throw new Error(
					`push of ${commit.slice(0, 7)} exited 0 but did not land: ${remote}/${LEDGER_BRANCH} ` +
						`does not show ${lost.join(', ')} as written`
				);
			}
			return ledger;
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
		try {
			git(['update-ref', '-d', LEDGER_REF]);
		} catch {
			// never fetched
		}
	}
}

const json = (l: Ledger) => `${JSON.stringify(l, null, '\t')}\n`;

/** `git` with text on stdin; Git above has no stdin, so this spawns its own. */
function gitWithInput(git: Git, args: string[], input: string): string {
	const cwd = git(['rev-parse', '--show-toplevel']);
	const run = spawnSync('git', args, { cwd, input, encoding: 'utf8' });
	if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr}`);
	return run.stdout.trim();
}

// --- GitHub, read-only --------------------------------------------------------

/** Open issues labelled `bug`, read as the app through `gh api` (works through a cloud proxy). */
function readOpenBugs(): OpenIssue[] {
	const run = spawnSync(
		process.execPath,
		[
			resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'),
			resolve(import.meta.dirname, 'app-token.ts'),
			'gh',
			'api',
			`repos/${APP.repo}/issues?state=open&labels=bug&per_page=100`
		],
		{ encoding: 'utf8' }
	);
	if (run.status !== 0) throw new Error(`reading open bugs: ${run.stderr || run.stdout}`);
	const rows = JSON.parse(run.stdout) as {
		number: number;
		labels: { name: string }[];
		pull_request?: unknown;
	}[];
	return rows.map((r) => ({
		number: r.number,
		labels: r.labels.map((l) => l.name),
		pull: r.pull_request !== undefined
	}));
}

/** Why the factory is shut down (#2794), or null. A failed read stops nothing. */
function factoryShutdown(): string | null {
	const run = spawnSync(
		process.execPath,
		[
			resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'),
			resolve(import.meta.dirname, 'factory.ts'),
			'check'
		],
		{ encoding: 'utf8' }
	);
	return /^exit: (.*)$/m.exec(run.stdout ?? '')?.[1] ?? null;
}

// --- CLI ----------------------------------------------------------------------

function flag(args: string[], name: string): string | undefined {
	const k = args.indexOf(name);
	return k === -1 ? undefined : args[k + 1];
}

function main(argv: string[]): number {
	const [verb, ...args] = argv;
	const git = gitIn(resolve(import.meta.dirname, '../..'));
	const ref = flag(args, '--ref') ?? 'origin/main';
	if (verb === 'next') {
		if (!args.includes('--no-cap')) {
			const stopped = factoryShutdown();
			if (stopped) {
				console.log(JSON.stringify({ skip: true, reason: stopped }));
				return 0;
			}
			const c = cap(readOpenBugs());
			if (c.applies) {
				console.log(JSON.stringify({ skip: true, reason: 'flood cap', cap: c }));
				return 0;
			}
		}
		if (ref === 'origin/main') {
			// A cloud clone is shallow: counts need main's whole history (once per clone).
			const shallow = git(['rev-parse', '--is-shallow-repository']) === 'true';
			git(['fetch', '--quiet', ...(shallow ? ['--unshallow'] : []), 'origin', 'main']);
		}
		const head = git(['rev-parse', ref]);
		const ranked = rank(
			parseCatalog(readFileSync(CATALOG, 'utf8')),
			readLedger(git),
			(area, last) => commitsSince(git, ref, area, last)
		);
		const line = (r: Ranked) => ({
			area: r.area.name,
			paths: r.area.paths,
			hint: r.area.hint,
			commits: r.commits,
			lastScan: r.last,
			head
		});
		if (args.includes('--all')) for (const r of ranked) console.log(JSON.stringify(line(r)));
		else console.log(JSON.stringify({ skip: false, ...line(ranked[0]!) }));
		return 0;
	}
	if (verb === 'stamp') {
		const [name, result] = args.filter((a, k) => !a.startsWith('--') && args[k - 1] !== '--sha');
		const areas = parseCatalog(readFileSync(CATALOG, 'utf8'));
		if (!name || !areas.some((a) => a.name === name)) {
			console.error(
				`stamp: unknown area ${name ?? '(none)'}; one of ${areas.map((a) => a.name).join(', ')}`
			);
			return 1;
		}
		if (!result) {
			console.error('stamp: give a one-line result, e.g. "2 filed (#1501, #1502), 1 dropped"');
			return 1;
		}
		let sha = flag(args, '--sha');
		if (!sha) {
			git(['fetch', '--quiet', 'origin', 'main']);
			sha = git(['rev-parse', 'origin/main']);
		}
		const now = new Date();
		const l = writeLedger(
			git,
			(ledger) => stamped(ledger, name, sha, result, now),
			`coverage: ${name} scanned at ${sha.slice(0, 7)} (#1437)`
		);
		console.log(JSON.stringify({ stamped: name, scan: l.areas[name] }));
		return 0;
	}
	console.error(
		'usage: coverage next [--no-cap] [--all] | coverage stamp <area> "<result>" [--sha <sha>]'
	);
	return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		process.exitCode = main(process.argv.slice(2));
	} catch (e) {
		console.error(`coverage failed: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
