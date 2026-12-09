// Starts `vite dev` or `vite preview` after clearing whatever is already
// holding the port.
//
// Why this exists: the ports are pinned with strictPort (see vite.config.ts), so
// a leftover server does not get politely stepped around - it stops the command
// dead. And a leftover is the normal case, because an agent that starts a server
// and is interrupted never gets to stop it. This repo collected six orphans in
// two days that way.
//
// Two different things can block a start, and they need different handling:
//
//   1. Something is listening on the port. Only a process actually holding the
//      port matters, and only if it is node *and* its command line names this
//      repo. 5173 is Vite's universal default, so "a node on 5173" is not
//      evidence that it is ours; before the command-line check this script
//      would kill any other Vite project on the machine with one console.log
//      and no prompt. Anything else is printed and refused.
//   2. Vite's own command-lock refuses a second dev/preview for this project
//      even on a different port. That one is bypassed rather than resolved.
//      Freeing the port we actually want is the part that matters.

import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Repo root, from this file's own location rather than cwd. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** PIDs listening on `port`, by whatever the platform offers. */
export function listenersOn(port) {
	if (process.platform === 'win32') {
		const out = spawnSync('netstat', ['-ano'], { encoding: 'utf8' }).stdout ?? '';
		const pids = new Set();
		for (const line of out.split('\n')) {
			// e.g.  TCP    [::1]:4173    [::]:0    LISTENING    31204
			if (!line.includes('LISTENING')) continue;
			const cols = line.trim().split(/\s+/);
			const local = cols[1] ?? '';
			if (!local.endsWith(`:${port}`)) continue;
			const pid = Number(cols[cols.length - 1]);
			if (Number.isInteger(pid) && pid > 0) pids.add(pid);
		}
		return [...pids];
	}
	const out = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
	return (out.stdout ?? '')
		.split('\n')
		.map((line) => Number(line.trim()))
		.filter((pid) => Number.isInteger(pid) && pid > 0);
}

/** The executable name for `pid`, or '' if it cannot be determined. */
export function imageName(pid) {
	if (process.platform === 'win32') {
		const out = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH', '/FO', 'CSV'], {
			encoding: 'utf8'
		}).stdout;
		return (out ?? '').split(',')[0]?.replace(/"/g, '').trim() ?? '';
	}
	const out = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).stdout;
	return (out ?? '').trim();
}

/**
 * Whether an `imageName` is node. Windows reports `node.exe`, macOS the full
 * path, and Linux `ps -o comm=` the name of the main thread, which Node 26
 * set to `node-MainThread` (it was `node` before).
 */
export function isNodeImage(name) {
	return /^node(\.exe|-MainThread)?$/i.test(name.split(/[\\/]/).pop() ?? '');
}

/** The full command line for `pid`, or '' if it cannot be determined. */
export function commandLine(pid) {
	if (process.platform === 'win32') {
		// Windows Script Host first: PowerShell takes one to five seconds to
		// start, most of `npm run dev`'s wait and of its test's (#472). Both
		// read the same WMI field; PowerShell only if WSH is missing or disabled.
		const wsh = spawnSync(
			'cscript',
			['//NoLogo', path.join(ROOT, 'tools', 'dev-server-cmdline.wsf'), String(Number(pid))],
			{ encoding: 'utf8' }
		);
		if (!wsh.error && wsh.status === 0) return (wsh.stdout ?? '').trim();
		const out = spawnSync(
			'powershell',
			[
				'-NoProfile',
				'-NonInteractive',
				'-Command',
				`(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`
			],
			{ encoding: 'utf8' }
		).stdout;
		return (out ?? '').trim();
	}
	const out = spawnSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' }).stdout;
	return (out ?? '').trim();
}

/** Compare paths the way the OS does: separator- and (on Windows) case-blind. */
function normalisePath(value) {
	const slashed = value.replace(/\\/g, '/');
	return process.platform === 'win32' ? slashed.toLowerCase() : slashed;
}

/**
 * Whether `pid`'s command line names this repo.
 *
 * A substring match on the repo root is enough to be *safe* even where it is
 * not enough to be *complete*: a false negative costs the user one manual
 * taskkill with the PID already printed, a false positive kills someone
 * else's work. That asymmetry is the whole argument for matching here rather
 * than trusting the port.
 *
 * It is complete for every process this script starts, because `start()`
 * passes vite's entry as an absolute path precisely so that the command line
 * identifies itself. A vite started some other way with only relative paths
 * on its command line is refused rather than killed.
 *
 * `cmdline` is injectable so the test can exercise the matching without
 * needing a process that holds a real port.
 */
/**
 * @param {number} pid
 * @param {(pid: number) => string} cmdline
 */
export function belongsToThisRepo(pid, cmdline = commandLine) {
	const line = cmdline(pid);
	if (!line) return false;
	return namesPath(normalisePath(line), normalisePath(ROOT));
}

/**
 * Whether `line` contains `root` as a whole path, not merely as a prefix of a
 * longer name. `c:/x/robotech` is a prefix of `c:/x/robotech-old/...`, and a
 * worktree for this repo is conventionally exactly that sort of sibling, so a
 * bare substring test would kill someone else's Vite.
 *
 * The root must be preceded by the start of the line or a delimiter (space,
 * quote, `=`), and followed by a separator, the end of the line, a space or a
 * quote. The latter two are the repo root named on its own, e.g. `--root "..."`
 * or as a final argument. A trailing separator on `root` (a drive root) is
 * stripped first so it cannot demand a second one.
 */
function namesPath(line, root) {
	const bare = root.replace(/\/+$/, '');
	const escaped = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(?:^|[\\s"'=])${escaped}(?:$|[\\s"'/])`).test(line);
}

export function kill(pid) {
	if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/F', '/T']);
	else {
		try {
			process.kill(pid, 'SIGTERM');
		} catch {
			// Already gone between listing and killing. Nothing to do.
		}
	}
}

function sleep(ms) {
	// Blocking sleep without a process launch. The previous version spawned a
	// whole node just to run setTimeout, up to ~30 launches for a 5s wait.
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Frees `port` if this repo is holding it. Returns true when the port is free.
 *
 * Residual risk, unclosed on purpose: a PID can be recycled between
 * `listenersOn` and `kill`, so in principle the kill lands on a different
 * process. The window is narrowed - the command line is read, and the port
 * holder re-confirmed, immediately before the kill rather than from the
 * original listing - but not closed, because no cross-platform way exists to
 * kill a PID conditional on its identity. For the recycled PID to be killed
 * it would have to be node *and* have this repo's path on its command line,
 * which makes the residual case very close to the intended one.
 *
 * @param {number} port
 * @param {{ log: (message: string) => void, error: (message: string) => void }} log
 */
export function freePort(port, log = console) {
	const holders = listenersOn(port);
	for (const pid of holders) {
		const name = imageName(pid);
		// Refuse anything that is not node. A stale vite is ours to clean up; an
		// unrelated program that happens to hold the port is not, and killing it
		// would be a nasty surprise.
		if (!isNodeImage(name)) {
			log.error(
				`dev-server: port ${port} is held by PID ${pid} (${name || 'unknown'}), which is not node. ` +
					`Refusing to kill it - stop it yourself or change the port in vite.config.ts.`
			);
			return false;
		}
		if (!belongsToThisRepo(pid)) {
			log.error(
				`dev-server: port ${port} is held by node PID ${pid}, whose command line does not ` +
					`mention ${ROOT}. ${port === 5173 ? '5173 is Vite’s default port, so this is ' : ''}` +
					`probably another project. Refusing to kill it - stop it yourself, or stop this one ` +
					`and start that one again from here.`
			);
			return false;
		}
		// Re-confirm the holder after the identity check, to narrow the TOCTOU
		// window rather than killing on the strength of the original listing.
		if (!listenersOn(port).includes(pid)) continue;
		log.log(`dev-server: freeing port ${port} from stale node PID ${pid}`);
		kill(pid);
	}

	// Killing is not instant on Windows: the socket lingers briefly after
	// taskkill returns, and binding too early fails the same way a live server
	// would.
	if (holders.length > 0) {
		// Every look is a process launch, a second or more on a busy machine
		// (#472): look again after the deadline only if the last look saw it held.
		const deadline = Date.now() + 5000;
		let held = listenersOn(port).length > 0;
		while (held && Date.now() < deadline) {
			sleep(150);
			held = listenersOn(port).length > 0;
		}
		if (held && listenersOn(port).length > 0) {
			log.error(`dev-server: port ${port} is still held after 5s. Not starting.`);
			return false;
		}
	}
	return true;
}

function start(mode) {
	const port = mode === 'dev' ? 5173 : 4173;
	if (!freePort(port)) process.exit(1);

	// Absolute, not `node_modules/vite/bin/vite.js`: the command line is what
	// `belongsToThisRepo` reads on the next run, so it has to name this repo.
	const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
	const args = mode === 'dev' ? ['--bypass-lock'] : ['preview', '--bypass-lock'];
	const vite = spawn(process.execPath, [viteBin, ...args], {
		cwd: ROOT,
		stdio: 'inherit',
		shell: false
	});
	vite.on('exit', (code, signal) => {
		process.exit(signal ? 1 : (code ?? 0));
	});
}

// Importable for tests; only the direct invocation starts a server.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	start(process.argv[2] === 'dev' ? 'dev' : 'preview');
}
