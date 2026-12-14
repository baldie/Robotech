// `npm run latest` (#1378): head detection, the swap (a failed build keeps the
// old one live), the pinned port, the stale-copy rule and the static server.

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import {
	PORT,
	afterBuild,
	clearPort,
	createServer,
	decideHead,
	defaultLatestDir,
	emptyState,
	isLatestCommandLine,
	lanUrls,
	listenPinned,
	needsInstall,
	parseArgs,
	resolveFile,
	staleBuilds
} from './latest.mjs';

const build = (sha: string, dir = `/b/${sha}`) => ({
	sha,
	dir,
	subject: `commit ${sha}`,
	builtAt: '2026-12-14T00:00:00Z'
});

describe('head detection', () => {
	it('builds a head it has not seen, and nothing for the live one', () => {
		expect(decideHead('aaa', emptyState())).toEqual({ action: 'build' });
		const s = { ...emptyState(), live: build('aaa') };
		expect(decideHead('aaa', s)).toEqual({ action: 'idle', reason: 'live' });
		expect(decideHead('bbb', s)).toEqual({ action: 'build' });
	});
	it('does not retry a failed head until the head moves', () => {
		const s = { ...emptyState(), live: build('aaa'), failed: { sha: 'bbb', at: 't', reason: 'x' } };
		expect(decideHead('bbb', s)).toEqual({ action: 'idle', reason: 'failed' });
		expect(decideHead('ccc', s)).toEqual({ action: 'build' });
	});
	it('goes back to an older head when pointed at one', () => {
		const s = { ...emptyState(), live: build('new'), previous: build('old') };
		expect(decideHead('old', s)).toEqual({ action: 'build' });
	});
});

describe('npm ci only when the lockfile changed', () => {
	it('installs on a new lock hash or a missing node_modules, never otherwise', () => {
		const s = { ...emptyState(), installedLock: 'h1' };
		expect(needsInstall('h1', s, true)).toBe(false);
		expect(needsInstall('h2', s, true)).toBe(true);
		expect(needsInstall('h1', s, false)).toBe(true);
		expect(needsInstall('h1', emptyState(), true)).toBe(true);
	});
});

describe('the swap', () => {
	it('swaps a good build in and keeps the old one as previous', () => {
		const s = afterBuild(
			{ ...emptyState(), live: build('aaa') },
			{ ok: true, build: build('bbb') }
		);
		expect(s.live?.sha).toBe('bbb');
		expect(s.previous?.sha).toBe('aaa');
		expect(s.failed).toBeNull();
	});
	it('a failed build keeps the old one live', () => {
		const before = { ...emptyState(), live: build('aaa'), previous: build('zzz') };
		const s = afterBuild(before, { ok: false, sha: 'bbb', reason: 'tsc', at: 't' });
		expect(s.live).toEqual(before.live);
		expect(s.previous).toEqual(before.previous);
		expect(s.failed).toEqual({ sha: 'bbb', at: 't', reason: 'tsc' });
	});
	it('a good build after a failed one clears the failure', () => {
		const failed = afterBuild(
			{ ...emptyState(), live: build('aaa') },
			{ ok: false, sha: 'bbb', reason: 'x', at: 't' }
		);
		expect(afterBuild(failed, { ok: true, build: build('ccc') }).failed).toBeNull();
	});
	it('deletes only builds that are neither live, previous nor building', () => {
		const s = { ...emptyState(), live: build('b', '/x/b'), previous: build('a', '/x/a') };
		expect(staleBuilds(['old', 'a', 'b', 'c'], s, '/x/c')).toEqual(['old']);
	});
});

describe('the port', () => {
	it('is 4180, and no option moves it', () => {
		expect(PORT).toBe(4180);
		expect(() => parseArgs(['--port', '4181'])).toThrow(/pinned/);
		expect(parseArgs(['--interval', '5', '--ref', 'abc'])).toMatchObject({
			interval: 5,
			ref: 'abc'
		});
	});

	it('refuses a busy port rather than walking to another (strictPort)', async () => {
		const blocker = net.createServer();
		await new Promise<void>((r) => blocker.listen(0, () => r()));
		const port = (blocker.address() as net.AddressInfo).port;
		const server = http.createServer();
		try {
			await expect(listenPinned(server, port)).rejects.toThrow(/pinned/);
			expect(server.listening).toBe(false);
		} finally {
			blocker.close();
		}
	});

	it('knows its own command line from anyone else’s', () => {
		expect(
			isLatestCommandLine(
				'"C:\\nodejs\\node.exe" "C:\\Users\\D\\Robotech\\tools\\latest\\latest.mjs"'
			)
		).toBe(true);
		expect(isLatestCommandLine('node /home/d/Robotech/tools/latest/latest.mjs --interval 5')).toBe(
			true
		);
		expect(
			isLatestCommandLine('node C:\\x\\Robotech\\node_modules\\vite\\bin\\vite.js preview')
		).toBe(false);
		expect(isLatestCommandLine('node /x/tools/latest/latest.mjs.bak')).toBe(false);
		// What `npm run latest` itself puts on the command line.
		expect(
			isLatestCommandLine(
				'"C:\\Program Files\\nodejs\\node.exe" tools/latest/latest.mjs --interval 10'
			)
		).toBe(true);
		expect(isLatestCommandLine('node mytools/latest/latest.mjs')).toBe(false);
	});

	const deps = (holders: Record<number, { image: string; cmd: string }>) => {
		const live = new Set(Object.keys(holders).map(Number));
		const killed: number[] = [];
		return {
			killed,
			d: {
				listeners: () => [...live],
				image: (pid: number) => holders[pid]?.image ?? '',
				cmdline: (pid: number) => holders[pid]?.cmd ?? '',
				kill: (pid: number) => {
					killed.push(pid);
					live.delete(pid);
				},
				self: 1
			}
		};
	};
	it('clears an older watcher of its own', async () => {
		const { d, killed } = deps({
			7: { image: 'node.exe', cmd: 'node C:\\R\\tools\\latest\\latest.mjs' }
		});
		expect(await clearPort(4180, d, () => {})).toBeNull();
		expect(killed).toEqual([7]);
	});
	it('refuses any other holder and names its PID', async () => {
		const vite = deps({ 8: { image: 'node.exe', cmd: 'node vite.js preview' } });
		expect(await clearPort(4180, vite.d, () => {})).toMatch(/PID 8.*not npm run latest/);
		expect(vite.killed).toEqual([]);
		const other = deps({ 9: { image: 'python.exe', cmd: 'tools/latest/latest.mjs' } });
		expect(await clearPort(4180, other.d, () => {})).toMatch(/PID 9.*not node/);
		expect(other.killed).toEqual([]);
	});
	it('never counts itself as a holder', async () => {
		const { d, killed } = deps({ 1: { image: 'node.exe', cmd: 'tools/latest/latest.mjs' } });
		expect(await clearPort(4180, d, () => {})).toBeNull();
		expect(killed).toEqual([]);
	});
});

describe('the LAN URL', () => {
	it('prefers a private address on a real adapter', () => {
		const v4 = (address: string, internal = false) =>
			({
				address,
				family: 'IPv4',
				internal,
				netmask: '',
				mac: '',
				cidr: null
			}) as os.NetworkInterfaceInfo;
		const urls = lanUrls({
			'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
			'vEthernet (WSL)': [v4('172.20.0.1')],
			Ethernet: [v4('169.254.3.3'), v4('10.0.0.5')],
			'Wi-Fi': [v4('192.168.1.23')]
		});
		expect(urls).toEqual(['http://192.168.1.23:4180/', 'http://10.0.0.5:4180/']);
	});
});

describe('the worktree home', () => {
	it('is Robotech-latest beside the main checkout', () => {
		const porcelain =
			'worktree C:/Users/David/Robotech\nHEAD abc\nbranch refs/heads/main\n\nworktree C:/Users/David/Robotech-1378\n';
		expect(defaultLatestDir(porcelain)).toBe(
			path.join(path.resolve('C:/Users/David'), 'Robotech-latest')
		);
	});
});

describe('the static server', () => {
	const root = mkdtempSync(path.join(os.tmpdir(), 'latest-'));
	const dir = path.join(root, 'build');
	mkdirSync(path.join(dir, 'bundle'), { recursive: true });
	writeFileSync(path.join(dir, 'index.html'), '<!doctype html>game');
	writeFileSync(path.join(dir, 'bundle', 'a.js'), 'x');
	writeFileSync(path.join(root, 'secret.txt'), 'no');
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	it('resolves files inside the build only', () => {
		expect(resolveFile(dir, '/')).toBe(path.join(dir, 'index.html'));
		expect(resolveFile(dir, '/bundle/a.js?v=1')).toBe(path.join(dir, 'bundle', 'a.js'));
		expect(resolveFile(dir, '/some/route')).toBe(path.join(dir, 'index.html'));
		expect(resolveFile(dir, '/../secret.txt')).toBe(path.join(dir, 'secret.txt'));
		expect(resolveFile(dir, '/%2e%2e/secret.txt')).toBe(path.join(dir, 'secret.txt'));
		expect(resolveFile(dir, '/%E0%A4%A')).toBeNull();
	});

	it('serves the live build, swaps on one assignment, and reports the live commit', async () => {
		let live: ReturnType<typeof build> | null = null;
		const server = createServer(() => ({ live, status: { live: live && { commit: live.sha } } }));
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
		const port = (server.address() as net.AddressInfo).port;
		const get = async (p: string) => {
			const res = await fetch(`http://127.0.0.1:${port}${p}`);
			return { status: res.status, type: res.headers.get('content-type'), body: await res.text() };
		};
		try {
			expect((await get('/')).status).toBe(503);
			live = build('abc1234', dir);
			const page = await get('/');
			expect(page).toMatchObject({ status: 200, body: '<!doctype html>game' });
			expect(page.type).toMatch(/text\/html/);
			expect((await get('/bundle/a.js')).type).toMatch(/javascript/);
			expect((await get('/missing.js')).status).toBe(404);
			expect((await get('/../secret.txt')).body).not.toBe('no');
			expect(JSON.parse((await get('/__latest')).body)).toEqual({ live: { commit: 'abc1234' } });
		} finally {
			server.close();
		}
	});
});
