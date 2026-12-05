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
//      port matters, so that is the only thing killed, and only if it is node -
//      an unrelated program on 4173 is the user's business, not ours.
//   2. Vite's own command-lock refuses a second dev/preview for this project
//      even on a different port. That one is bypassed rather than resolved,
//      because identifying "a vite for this project" means matching process
//      working directories, which is fragile on every platform. Freeing the port
//      we actually want is the part that matters.

import { spawn, spawnSync } from 'node:child_process';
import process from 'node:process';

const MODE = process.argv[2] === 'dev' ? 'dev' : 'preview';
const PORT = MODE === 'dev' ? 5173 : 4173;

/** PIDs listening on `port`, by whatever the platform offers. */
function listenersOn(port) {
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
function imageName(pid) {
	if (process.platform === 'win32') {
		const out = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH', '/FO', 'CSV'], {
			encoding: 'utf8'
		}).stdout;
		return (out ?? '').split(',')[0]?.replace(/"/g, '').trim() ?? '';
	}
	const out = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).stdout;
	return (out ?? '').trim();
}

function kill(pid) {
	if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/F', '/T']);
	else {
		try {
			process.kill(pid, 'SIGTERM');
		} catch {
			// Already gone between listing and killing. Nothing to do.
		}
	}
}

const holders = listenersOn(PORT);
for (const pid of holders) {
	const name = imageName(pid);
	// Refuse anything that is not node. A stale vite is ours to clean up; an
	// unrelated program that happens to hold the port is not, and killing it
	// would be a nasty surprise.
	if (!/^node(\.exe)?$/i.test(name)) {
		console.error(
			`dev-server: port ${PORT} is held by PID ${pid} (${name || 'unknown'}), which is not node. ` +
				`Refusing to kill it - stop it yourself or change the port in vite.config.ts.`
		);
		process.exit(1);
	}
	console.log(`dev-server: freeing port ${PORT} from stale node PID ${pid}`);
	kill(pid);
}

// Killing is not instant on Windows: the socket lingers briefly after taskkill
// returns, and binding too early fails the same way a live server would.
if (holders.length > 0) {
	const deadline = Date.now() + 5000;
	while (listenersOn(PORT).length > 0 && Date.now() < deadline) {
		spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},150)']);
	}
	if (listenersOn(PORT).length > 0) {
		console.error(`dev-server: port ${PORT} is still held after 5s. Not starting.`);
		process.exit(1);
	}
}

const args = MODE === 'dev' ? ['--bypass-lock'] : ['preview', '--bypass-lock'];
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...args], {
	stdio: 'inherit',
	shell: false
});
vite.on('exit', (code, signal) => {
	process.exit(signal ? 1 : (code ?? 0));
});
