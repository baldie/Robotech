// When the nightly run may use David's PC (#3865): never while he does, never
// beside one of Tower's builders, and it stops at once if either changes.
import { spawn, spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const LOOK = join(import.meta.dirname, 'look.ps1');

/** One look at the PC (look.ps1). */
export interface Look {
	readonly idleMs: number;
	/** Windows' QUERY_USER_NOTIFICATION_STATE. */
	readonly screen: number;
	/** Percent of the graphics card in use; null when Windows would not say, or was not asked. */
	readonly gpu: number | null;
	/** The tickets Tower's local builders are on. */
	readonly builders: readonly string[];
}

export const IDLE_MS = 30 * 60_000;
/** Above this, something is drawing: a game in a window, a video. */
export const GPU_BUSY = 15;
/** A full-screen app, a full-screen game, a presentation. */
const FULL_SCREEN: readonly number[] = [2, 3, 4];

export const IN_USE = 'the PC was in use';
export const FULL = 'a game or full-screen app was open';
export const DRAWING = 'something else was using the graphics card';
const named = (l: Look) => l.builders.map((b) => (/^\d+$/.test(b) ? `#${b}` : b)).join(', ');
const buildersOn = (l: Look) => `builders were busy on ${named(l)}`;

/** Why the run may not start now, or null. */
export function mayNotStart(look: Look): string | null {
	if (look.idleMs < IDLE_MS) return IN_USE;
	if (FULL_SCREEN.includes(look.screen)) return FULL;
	if (look.builders.length) return buildersOn(look);
	if ((look.gpu ?? 0) > GPU_BUSY) return DRAWING;
	return null;
}

/** Why a run that began `sinceMs` ago must stop now, or null. A key or the mouse since then is David. */
export function mustStop(look: Look, sinceMs: number): string | null {
	if (look.idleMs < sinceMs) return 'David came back';
	if (FULL_SCREEN.includes(look.screen)) return 'a full-screen app opened';
	if (look.builders.length) return `a builder started: ${named(look)}`;
	return null;
}

const powershell = (args: readonly string[]) => [
	'-NoProfile',
	'-NonInteractive',
	'-ExecutionPolicy',
	'Bypass',
	'-File',
	LOOK,
	...args
];

export function lookOnce(): Look {
	const r = spawnSync('powershell.exe', powershell([]), {
		encoding: 'utf8',
		windowsHide: true,
		timeout: 60_000
	});
	if (r.status !== 0) throw new Error(`could not look at the PC: ${r.stderr || r.error?.message}`);
	return JSON.parse(r.stdout.trim()) as Look;
}

/**
 * Looks every second and calls `stop` once, the first time the run must end.
 * Not being able to look counts: a run that cannot see David must not go on.
 */
export function watchPc(stop: (why: string) => void): () => void {
	const began = Date.now();
	const child = spawn(
		'powershell.exe',
		powershell(['-Every', '1000', '-Parent', String(process.pid), '-KeepAwake']),
		{ stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }
	);
	let done = false;
	const end = (why: string) => {
		if (done) return;
		done = true;
		child.kill();
		stop(why);
	};
	createInterface({ input: child.stdout }).on('line', (line) => {
		try {
			const why = mustStop(JSON.parse(line) as Look, Date.now() - began);
			if (why) end(why);
		} catch {
			end('the PC could not be watched');
		}
	});
	child.on('error', () => end('the PC could not be watched'));
	child.on('exit', () => end('the PC could not be watched'));
	return () => {
		done = true;
		child.kill();
	};
}

/** Starts timing the processor; the answer is the share of it in use since, 0 to 1. */
export function processorSince(): () => number {
	const read = () =>
		cpus().reduce(
			(t, { times }) => {
				const all = times.user + times.nice + times.sys + times.idle + times.irq;
				return { all: t.all + all, idle: t.idle + times.idle };
			},
			{ all: 0, idle: 0 }
		);
	const a = read();
	return () => {
		const b = read();
		return 1 - (b.idle - a.idle) / Math.max(1, b.all - a.all);
	};
}

/** Share of the processor in use over `ms`. */
export async function processorUse(ms = 1000): Promise<number> {
	const use = processorSince();
	await new Promise((r) => setTimeout(r, ms));
	return use();
}
