// Crew run gates as a script (#2628, item 5 of the crew tooling audit, #2307).
//
//   npm run gate -- mach [--run <id>] [--dry-run]   prints `run` or `exit: <why>`
//   npm run gate -- mach --clear                    removes the lock at the end of a run
//   npm run gate -- lark                            prints `run` or `exit: <why>`
//
// Mach (docs/direction/mach-ledger.md): exit when `lock.json` on `mach-data`
// holds a run started under 5 h ago, or `last-run.json` shows a run finished
// under 5.5 h ago. Otherwise push a new `lock.json` (a plain, non-forced push:
// a rejected push means another run won the slot, so exit). Lark: exit when an
// `idea` issue is under 20 h old. Exit code is 0 for both answers; only a
// tooling failure is non-zero, and then nothing is printed as `run`. After a
// shutdown (#2794) both exit; a failed read of that record stops nothing.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP, mintInstallationToken } from './app-token.ts';
import { readStop, shutdownLine } from './shutdown.ts';
import { restApi } from './status-cli.ts';
import type { RestApi } from './status.ts';

export const MACH_LOCK_HOURS = 5;
export const MACH_LAST_RUN_HOURS = 5.5;
export const LARK_IDEA_HOURS = 20;
const HOUR = 3_600_000;

export type Verdict = { run: true } | { run: false; why: string };

const exit = (why: string): Verdict => ({ run: false, why });

const hoursAgo = (iso: unknown, now: Date): number | null => {
	if (typeof iso !== 'string') return null;
	const t = Date.parse(iso);
	return Number.isNaN(t) ? null : (now.getTime() - t) / HOUR;
};

const fmt = (h: number) => `${Math.round(h * 10) / 10} h`;

/** Mach's two checks. A missing, cleared or unreadable file never blocks a run. */
export function machVerdict(
	lock: Record<string, unknown> | null,
	lastRun: Record<string, unknown> | null,
	now: Date
): Verdict {
	const lockAge = hoursAgo(lock?.['started'], now);
	if (lockAge !== null && lockAge < MACH_LOCK_HOURS) {
		return exit(`lock held by ${String(lock?.['run'] ?? 'a run')} started ${fmt(lockAge)} ago`);
	}
	const end = lastRun?.['ended'] ?? lastRun?.['end'] ?? lastRun?.['finished'] ?? lastRun?.['at'];
	const endAge = hoursAgo(end, now);
	if (endAge !== null && endAge < MACH_LAST_RUN_HOURS) {
		return exit(`last run finished ${fmt(endAge)} ago`);
	}
	return { run: true };
}

/** Lark's check: `createdAt` is the newest `idea` issue's creation time, if any. */
export function larkVerdict(createdAt: string | null, now: Date): Verdict {
	const age = hoursAgo(createdAt, now);
	if (age !== null && age < LARK_IDEA_HOURS) return exit(`an idea was filed ${fmt(age)} ago`);
	return { run: true };
}

export const runId = (now: Date) =>
	`mach-${now
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d+Z$/, 'Z')
		.slice(0, 13)}Z`;

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const readJson = (file: string): Record<string, unknown> | null => {
	if (!existsSync(file)) return null;
	try {
		const v: unknown = JSON.parse(readFileSync(file, 'utf8'));
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
	} catch {
		return null;
	}
};

export interface MachOptions {
	/** Any git remote with a `mach-data` branch; tests pass a local bare repo. */
	remote: string;
	now: Date;
	run?: string;
	dryRun?: boolean;
}

/** A remote name such as `origin` means nothing in a fresh temp repo: use its URL. */
export function resolveRemote(remote: string): string {
	if (/[/:\\]/.test(remote)) return remote;
	return git(process.cwd(), 'remote', 'get-url', remote).trim();
}

function withClone<T>(remoteName: string, fn: (dir: string) => T): T {
	const remote = resolveRemote(remoteName);
	const dir = mkdtempSync(join(tmpdir(), 'mach-gate-'));
	try {
		git(dir, 'init', '-q');
		git(dir, 'remote', 'add', 'gate', remote);
		git(dir, 'fetch', '-q', '--depth', '1', 'gate', 'mach-data');
		git(dir, 'checkout', '-q', '-B', 'mach-data', 'FETCH_HEAD');
		return fn(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const pushFile = (dir: string, message: string): boolean => {
	try {
		git(
			dir,
			'-c',
			'user.name=mach-gate',
			'-c',
			'user.email=mach-gate@users.noreply.github.com',
			'commit',
			'-q',
			'-m',
			message
		);
		git(dir, 'push', '-q', 'gate', 'mach-data:mach-data'); // never forced
		return true;
	} catch (e) {
		const out = String((e as { stderr?: string }).stderr ?? e);
		if (/rejected|non-fast-forward|fetch first|failed to update ref|cannot lock ref/i.test(out)) {
			return false;
		}
		throw e;
	}
};

/** Checks the gate and, if it passes, takes the lock in the same call. */
export function machGate(o: MachOptions): Verdict {
	return withClone(o.remote, (dir) => {
		const v = machVerdict(
			readJson(join(dir, 'lock.json')),
			readJson(join(dir, 'last-run.json')),
			o.now
		);
		if (!v.run || o.dryRun) return v;
		const run = o.run ?? runId(o.now);
		writeFileSync(
			join(dir, 'lock.json'),
			JSON.stringify({ run, started: o.now.toISOString() }, null, 2) + '\n'
		);
		git(dir, 'add', 'lock.json');
		return pushFile(dir, `lock: ${run}`) ? v : exit('lost the lock race to another run');
	});
}

/** Clears the lock at the end of a run (the ledger's "clear the lock when you finish"). */
export function machClear(remote: string, now: Date): string {
	return withClone(remote, (dir) => {
		const file = join(dir, 'lock.json');
		if (!existsSync(file) || readFileSync(file, 'utf8').trim() === '{}') return 'no lock';
		writeFileSync(file, '{}\n');
		git(dir, 'add', 'lock.json');
		return pushFile(dir, `unlock ${now.toISOString()}`) ? 'cleared' : 'lost a push race';
	});
}

/** Lark: the newest `idea` issue, any state. */
export async function larkGate(api: RestApi, now: Date): Promise<Verdict> {
	const rows = await api<{ created_at?: string }[]>(
		'/issues?labels=idea&state=all&sort=created&direction=desc&per_page=1'
	);
	return larkVerdict(rows[0]?.created_at ?? null, now);
}

/** Why the factory is shut down (#2794), or null. */
async function shutDown(): Promise<string | null> {
	try {
		const { token } = await mintInstallationToken();
		const stop = await readStop(restApi(APP.repo, token));
		return stop?.kind === 'shutdown' ? shutdownLine(stop) : null;
	} catch (e) {
		console.error(`gate: could not read the shutdown record: ${(e as Error).message}`);
		return null;
	}
}

export const show = (v: Verdict) => (v.run ? 'run' : `exit: ${v.why}`);

const flag = (args: string[], name: string) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		const [who, ...rest] = process.argv.slice(2);
		const now = new Date();
		const stopped =
			(who === 'mach' || who === 'lark') && !rest.includes('--clear') ? await shutDown() : null;
		if (stopped) console.log(show(exit(stopped)));
		else if (who === 'mach') {
			const remote = process.env['GATE_REMOTE'] ?? 'origin';
			if (rest.includes('--clear')) console.log(machClear(remote, now));
			else {
				const run = flag(rest, '--run');
				console.log(
					show(
						machGate({ remote, now, dryRun: rest.includes('--dry-run'), ...(run ? { run } : {}) })
					)
				);
			}
		} else if (who === 'lark') {
			const { token } = await mintInstallationToken();
			console.log(show(await larkGate(restApi(APP.repo, token), now)));
		} else {
			throw new Error('usage: npm run gate -- mach [--run <id>] [--dry-run|--clear] | lark');
		}
	} catch (e) {
		console.error(`gate: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
