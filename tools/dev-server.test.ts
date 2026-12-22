// The case that matters here is not a unit of logic, it is a real OS process
// holding a real port: before this, `npm run dev` killed any node on 5173, and
// 5173 is Vite's universal default. So these tests start actual node processes
// that listen, and drive the real `freePort` against them.

import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import process from 'node:process';
import { afterEach, describe, expect, it } from 'vitest';

import {
	ROOT,
	belongsToThisRepo,
	commandLine,
	freePort,
	isNodeImage,
	listenersOn
} from './dev-server.mjs';

/**
 * A node process that listens on `port`, with `marker` on its command line,
 * once it says it is listening (#472). Polling `netstat` for it instead spawned
 * a process every 100 ms, and on a busy machine each spawn took a second or
 * more: most of what made this file slow.
 */
async function holder(port: number, marker: string, spawned: ChildProcess[]) {
	// The marker is passed as an argv entry, so it lands on the command line
	// verbatim - which is exactly what `belongsToThisRepo` reads.
	const code = `require('net').createServer().listen(${port},'127.0.0.1',()=>console.log('listening'));setInterval(()=>{},1000);`;
	const child = spawn(process.execPath, ['-e', code, marker], {
		stdio: ['ignore', 'pipe', 'ignore']
	});
	spawned.push(child);
	await new Promise<void>((resolve, reject) => {
		child.stdout!.once('data', () => resolve());
		child.once('exit', (status) => reject(new Error(`holder exited (${status}) unheard`)));
	});
	return child;
}

async function freePortNumber(): Promise<number> {
	return await new Promise<number>((resolve, reject) => {
		const probe = net.createServer();
		probe.on('error', reject);
		probe.listen(0, '127.0.0.1', () => {
			const address = probe.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			probe.close(() => resolve(port));
		});
	});
}

function silentLog() {
	const lines: string[] = [];
	const record = (message: string): void => {
		lines.push(message);
	};
	return { lines, log: record, error: record };
}

describe('dev-server port guard', () => {
	const spawned: ChildProcess[] = [];
	afterEach(() => {
		for (const child of spawned.splice(0)) {
			try {
				child.kill('SIGKILL');
			} catch {
				// Already gone - that is the success path for one of these tests.
			}
		}
	});

	it('refuses a node holding the port whose command line is not this repo', async () => {
		const port = await freePortNumber();
		const child = await holder(port, 'some-other-vite-project', spawned);

		const log = silentLog();
		expect(freePort(port, log)).toBe(false);
		expect(log.lines.join('\n')).toMatch(/Refusing to kill it/);
		// The point of the whole fix: it is still running.
		expect(listenersOn(port)).toContain(child.pid);
		expect(child.killed).toBe(false);
	});

	it('kills a node holding the port whose command line is this repo', async () => {
		const port = await freePortNumber();
		const child = await holder(port, ROOT, spawned);

		const log = silentLog();
		const freed = freePort(port, log);
		expect(freed, log.lines.join('\n')).toBe(true);
		expect(log.lines.join('\n')).toContain(`freeing port ${port} from stale node PID ${child.pid}`);
		expect(listenersOn(port)).toHaveLength(0);
	});

	it('reads a real command line for a real pid', () => {
		// If this ever returns '' the guard refuses everything and `npm run dev`
		// stops clearing its own orphans, so it is worth one assertion.
		expect(commandLine(process.pid)).not.toBe('');
	});

	it('matches case and separator variants of the repo path', () => {
		const back = ROOT.replace(/\//g, '\\');
		expect(belongsToThisRepo(0, () => `node ${back}\\node_modules\\vite\\bin\\vite.js`)).toBe(true);
		if (process.platform === 'win32') {
			expect(belongsToThisRepo(0, () => `node ${ROOT.toUpperCase()}/x.js`)).toBe(true);
		}
		expect(belongsToThisRepo(0, () => 'node node_modules/vite/bin/vite.js')).toBe(false);
		expect(belongsToThisRepo(0, () => '')).toBe(false);
	});

	it('does not claim a sibling directory that merely starts with the repo name', () => {
		// A git worktree is conventionally a sibling named after the branch, and
		// its Vite must not be mistaken for ours. A bare substring match did.
		const fwd = ROOT.replace(/\\/g, '/');
		for (const sibling of ['-old', '-asset-pipeline', '2', '_x']) {
			expect(
				belongsToThisRepo(0, () => `node ${fwd}${sibling}/node_modules/vite/bin/vite.js`)
			).toBe(false);
			expect(belongsToThisRepo(0, () => `node "${fwd}${sibling}"`)).toBe(false);
		}
	});

	it('still matches the repo root named bare, quoted, or with a trailing separator', () => {
		const fwd = ROOT.replace(/\\/g, '/');
		expect(belongsToThisRepo(0, () => `node vite.js --root ${fwd}`)).toBe(true);
		expect(belongsToThisRepo(0, () => `node vite.js --root "${fwd}"`)).toBe(true);
		expect(belongsToThisRepo(0, () => `node vite.js --root=${fwd}/`)).toBe(true);
		expect(belongsToThisRepo(0, () => `node ${fwd}/node_modules/vite/bin/vite.js dev`)).toBe(true);
	});
});

describe('isNodeImage', () => {
	it('accepts the names node reports on each platform', () => {
		// Windows tasklist, Linux ps before Node 26, macOS ps (full path), and
		// Linux ps from Node 26 on, which reports the main thread's name.
		for (const name of [
			'node.exe',
			'NODE.EXE',
			'node',
			'/usr/local/bin/node',
			'C:\\nodejs\\node.exe',
			'node-MainThread'
		]) {
			expect(isNodeImage(name), name).toBe(true);
		}
	});

	it('refuses anything else', () => {
		for (const name of ['', 'python', 'nodemon', 'nginx', 'node-gyp', 'MainThread', 'nodexexe']) {
			expect(isNodeImage(name), name).toBe(false);
		}
	});
});
