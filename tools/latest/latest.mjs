// `npm run latest` (#1378): a local server that always shows `main`'s head.
//
// David, 2026-12-14: "I want to keep a local server running on my machine that
// has all the changes, even the ones that have yet to be deployed via vercel."
// Since #1353 merges no longer deploy on their own, so production can trail
// `main`; this is the copy that does not.
//
// What it does, every POLL_SECONDS:
//   1. keeps its own detached worktree (`Robotech-latest`, a sibling of the main
//      checkout) and fetches `origin` in it, LFS skipped like `npm run build`;
//   2. on a new head, checks it out, runs `npm ci` only when the lockfile
//      changed (or node_modules is missing), then `npm run build` into a fresh
//      folder under `.latest/builds/`;
//   3. swaps that folder in only when the build succeeded and left an
//      index.html. A failed build keeps the last good one live, and the failed
//      head is not retried until the head moves again.
// It serves the live folder itself on PORT (4180), pinned: a busy port is
// cleared only when the holder is another copy of this script (node, with
// `tools/latest/latest.mjs` on its command line), else refused with its PID,
// the same rule as `tools/dev-server.mjs`. It never walks to another port, so
// the origin never changes. It listens on every interface, so David's phone on
// the same Wi-Fi can open the printed LAN URL: what that exposes is the static
// build of the game and `/__latest` (which commit is live), nothing else.
//
// Plain node on purpose, like dev-server.mjs: the logon task runs it with
// `node`, one hop, no loader, and the holder's command line names this file.
//
// Options (for testing; David needs none):
//   --ref <rev>        build <rev> instead of origin/main
//   --ref-file <path>  read the rev from this file on every poll (a test can
//                      move the target without restarting the watcher)
//   --interval <s>     poll every <s> seconds instead of POLL_SECONDS
//   --dir <path>       the worktree, instead of the sibling Robotech-latest

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { commandLine, imageName, isNodeImage, kill, listenersOn } from '../dev-server.mjs';

/** The one port, pinned (#1378). Not 4173/5173: builders use those. */
export const PORT = 4180;
/** How often it fetches. */
export const POLL_SECONDS = 120;
/** The worktree's folder name, beside the main checkout. Never swept. */
export const LATEST_DIR = 'Robotech-latest';
/** Inside the worktree, git-ignored: builds, state and the log. */
export const STATE_DIR = '.latest';
/** The status route. */
export const STATUS_PATH = '/__latest';

/** Repo root of the checkout this script runs from. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = fileURLToPath(import.meta.url);

// ---------------------------------------------------------------------------
// Pure decisions, tested in latest.test.ts.

/**
 * @typedef {{ sha: string, dir: string, subject: string, builtAt: string }} LiveBuild
 * @typedef {{
 *   live: LiveBuild | null,
 *   previous: LiveBuild | null,
 *   failed: { sha: string, at: string, reason: string } | null,
 *   installedLock: string | null
 * }} State
 */

/** @returns {State} */
export function emptyState() {
	return { live: null, previous: null, failed: null, installedLock: null };
}

/**
 * What to do about `target`, the head just resolved: build it, or nothing
 * because it is already live or already failed (retried only once the head
 * moves). Head detection, in one place.
 *
 * @param {string} target
 * @param {State} state
 * @returns {{ action: 'build' } | { action: 'idle', reason: 'live' | 'failed' }}
 */
export function decideHead(target, state) {
	if (state.live && state.live.sha === target) return { action: 'idle', reason: 'live' };
	if (state.failed && state.failed.sha === target) return { action: 'idle', reason: 'failed' };
	return { action: 'build' };
}

/** Whether `npm ci` must run before building. */
export function needsInstall(
	/** @type {string} */ lockHash,
	/** @type {State} */ state,
	/** @type {boolean} */ hasNodeModules
) {
	return !hasNodeModules || state.installedLock !== lockHash;
}

/**
 * The state after a build attempt. Success swaps the new build in and keeps
 * the old live one as `previous`; failure leaves `live` untouched. This is the
 * whole swap: the server reads `live.dir` per request, so the switch is one
 * assignment and a request never sees a half-written folder.
 *
 * @param {State} state
 * @param {{ ok: true, build: LiveBuild } | { ok: false, sha: string, reason: string, at: string }} result
 * @returns {State}
 */
export function afterBuild(state, result) {
	if (result.ok) return { ...state, live: result.build, previous: state.live, failed: null };
	return { ...state, failed: { sha: result.sha, at: result.at, reason: result.reason } };
}

/**
 * Build folders to delete: every one but the live and previous builds and the
 * one being built.
 *
 * @param {string[]} names folder names under builds/
 * @param {State} state
 * @param {string | null} building
 */
export function staleBuilds(names, state, building = null) {
	const keep = new Set(
		[state.live?.dir, state.previous?.dir, building]
			.filter((d) => typeof d === 'string')
			.map((d) => path.basename(/** @type {string} */ (d)))
	);
	return names.filter((n) => !keep.has(n));
}

/** Whether a command line is another copy of this watcher. */
export function isLatestCommandLine(/** @type {string} */ line) {
	// `npm run latest` spells it relative (`node tools/latest/latest.mjs`), the
	// logon task absolute: both count.
	return /(?:^|[\s"'\\/])tools[\\/]latest[\\/]latest\.mjs(?:$|[\s"'])/i.test(line);
}

/**
 * The URLs a phone on the same network can open, best first: private IPv4
 * addresses on real adapters, skipping loopback, link-local and the virtual
 * adapters of WSL, Hyper-V, VirtualBox and VMware.
 *
 * @param {NodeJS.Dict<os.NetworkInterfaceInfo[]>} interfaces
 * @param {number} port
 */
export function lanUrls(interfaces, port = PORT) {
	/** @type {{ url: string, rank: number }[]} */
	const found = [];
	for (const [name, infos] of Object.entries(interfaces)) {
		if (/vethernet|wsl|virtualbox|vmware|hyper-v|loopback|docker/i.test(name)) continue;
		for (const info of infos ?? []) {
			const v4 = info.family === 'IPv4' || /** @type {unknown} */ (info.family) === 4;
			if (!v4 || info.internal) continue;
			const a = info.address;
			if (a.startsWith('169.254.')) continue;
			const rank = a.startsWith('192.168.')
				? 0
				: a.startsWith('10.')
					? 1
					: /^172\.(1[6-9]|2\d|3[01])\./.test(a)
						? 2
						: 3;
			found.push({ url: `http://${a}:${port}/`, rank });
		}
	}
	return found.sort((x, y) => x.rank - y.rank).map((f) => f.url);
}

/**
 * The worktree's default home: beside the main checkout (the first entry of
 * `git worktree list`), so every checkout of the repo agrees on one folder.
 *
 * @param {string} porcelain `git worktree list --porcelain`
 */
export function defaultLatestDir(porcelain) {
	const first = /^worktree (.+)$/m.exec(porcelain.replace(/\r\n/g, '\n'));
	if (!first?.[1]) throw new Error('git worktree list named no main checkout');
	return path.join(path.dirname(path.resolve(first[1])), LATEST_DIR);
}

/** @param {string[]} argv */
export function parseArgs(argv) {
	/** @type {{ ref: string | null, refFile: string | null, interval: number, dir: string | null }} */
	const out = { ref: null, refFile: null, interval: POLL_SECONDS, dir: null };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = () => {
			const v = argv[++i];
			if (v === undefined) throw new Error(`${a} needs a value`);
			return v;
		};
		if (a === '--ref') out.ref = next();
		else if (a === '--ref-file') out.refFile = path.resolve(next());
		else if (a === '--interval') {
			const n = Number(next());
			if (!Number.isFinite(n) || n < 1) throw new Error('--interval needs seconds >= 1');
			out.interval = n;
		} else if (a === '--dir') out.dir = path.resolve(next());
		else if (a === '--port') throw new Error(`the port is pinned to ${PORT} (#1378)`);
		else throw new Error(`unknown option ${a}`);
	}
	return out;
}

// ---------------------------------------------------------------------------
// The port: pinned, our stale copy cleared, anything else refused.

/**
 * @typedef {{
 *   listeners: (port: number) => number[],
 *   image: (pid: number) => string,
 *   cmdline: (pid: number) => string,
 *   kill: (pid: number) => void,
 *   self: number
 * }} PortDeps
 */

/** @type {PortDeps} */
const realPortDeps = {
	listeners: listenersOn,
	image: imageName,
	cmdline: commandLine,
	kill,
	self: process.pid
};

/**
 * Frees `port` if an older watcher holds it. Returns null when it is free (or
 * was freed), else why not, naming the PID.
 *
 * @param {number} port
 * @param {PortDeps} deps
 * @param {(m: string) => void} log
 */
export async function clearPort(port, deps = realPortDeps, log = console.log) {
	const holders = deps.listeners(port).filter((pid) => pid !== deps.self);
	for (const pid of holders) {
		const name = deps.image(pid);
		if (!isNodeImage(name))
			return `port ${port} is held by PID ${pid} (${name || 'unknown'}), which is not node. Refusing to kill it: stop it yourself (taskkill /PID ${pid} /F).`;
		if (!isLatestCommandLine(deps.cmdline(pid)))
			return `port ${port} is held by node PID ${pid}, which is not npm run latest. Refusing to kill it: stop it yourself (taskkill /PID ${pid} /F).`;
		if (!deps.listeners(port).includes(pid)) continue;
		log(`freeing port ${port} from the older watcher, PID ${pid}`);
		deps.kill(pid);
	}
	if (holders.length === 0) return null;
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		if (deps.listeners(port).filter((pid) => pid !== deps.self).length === 0) return null;
		await new Promise((r) => setTimeout(r, 150));
	}
	return `port ${port} is still held after 5 s. Not starting.`;
}

/**
 * Listens on `port` on every interface, never another port: a busy port
 * rejects (strictPort, the same rule vite.config.ts sets for dev and preview).
 *
 * @param {http.Server} server
 * @param {number} port
 * @returns {Promise<void>}
 */
export function listenPinned(server, port = PORT) {
	return new Promise((resolve, reject) => {
		const onError = (/** @type {NodeJS.ErrnoException} */ e) => {
			server.off('listening', onListening);
			reject(
				e.code === 'EADDRINUSE'
					? new Error(`port ${port} is in use; the port is pinned, so not starting`)
					: e
			);
		};
		const onListening = () => {
			server.off('error', onError);
			resolve();
		};
		server.once('error', onError);
		server.once('listening', onListening);
		server.listen({ port, exclusive: true });
	});
}

// ---------------------------------------------------------------------------
// The static server.

/** @type {Record<string, string>} */
const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.map': 'application/json; charset=utf-8',
	'.txt': 'text/plain; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
	'.avif': 'image/avif',
	'.ico': 'image/x-icon',
	'.ktx2': 'image/ktx2',
	'.glb': 'model/gltf-binary',
	'.gltf': 'model/gltf+json',
	'.bin': 'application/octet-stream',
	'.wasm': 'application/wasm',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.ttf': 'font/ttf',
	'.otf': 'font/otf',
	'.ogg': 'audio/ogg',
	'.opus': 'audio/ogg',
	'.oga': 'audio/ogg',
	'.webm': 'audio/webm',
	'.mp3': 'audio/mpeg',
	'.m4a': 'audio/mp4',
	'.mp4': 'video/mp4',
	'.wav': 'audio/wav'
};

/** The same security headers Vercel sends (vercel.json). */
const HEADERS = {
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'SAMEORIGIN',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()'
};

/**
 * The file under `root` a URL path names, or null when it escapes `root`.
 * Extensionless paths that are not files fall back to index.html, as
 * `vite preview` does.
 *
 * @param {string} root
 * @param {string} urlPath
 */
export function resolveFile(root, urlPath) {
	let rel;
	try {
		rel = decodeURIComponent(urlPath.split('?')[0] ?? '/');
	} catch {
		return null;
	}
	if (rel.includes('\0')) return null;
	const base = path.resolve(root);
	const full = path.resolve(base, `.${path.posix.normalize(`/${rel}`)}`);
	if (full !== base && !full.startsWith(base + path.sep)) return null;
	try {
		const st = fs.statSync(full);
		if (st.isDirectory()) return path.join(full, 'index.html');
		return full;
	} catch {
		return path.extname(full) ? full : path.join(base, 'index.html');
	}
}

/**
 * @param {() => { live: LiveBuild | null, status: object }} current
 */
export function createServer(current) {
	return http.createServer((req, res) => {
		const url = req.url ?? '/';
		if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { ...HEADERS, Allow: 'GET, HEAD' }).end();
			return;
		}
		const { live, status } = current();
		if (url.split('?')[0] === STATUS_PATH) {
			res.writeHead(200, {
				...HEADERS,
				'Content-Type': 'application/json; charset=utf-8',
				'Cache-Control': 'no-store'
			});
			res.end(req.method === 'HEAD' ? undefined : JSON.stringify(status, null, 2));
			return;
		}
		if (!live) {
			res.writeHead(503, {
				...HEADERS,
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'no-store',
				Refresh: '15'
			});
			res.end(
				req.method === 'HEAD'
					? undefined
					: '<!doctype html><meta name="viewport" content="width=device-width"><title>Robotech latest</title>' +
							'<body style="font-family:system-ui;background:#111;color:#ddd;padding:2em">' +
							'<p>The first build of main is not ready yet. This page refreshes every 15 seconds.</p>' +
							`<p><a style="color:#8cf" href="${STATUS_PATH}">Status</a></p>`
			);
			return;
		}
		const file = resolveFile(live.dir, url);
		if (!file) {
			res.writeHead(400, HEADERS).end();
			return;
		}
		fs.stat(file, (err, st) => {
			if (err || !st.isFile()) {
				res.writeHead(404, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
				res.end(req.method === 'HEAD' ? undefined : 'Not found');
				return;
			}
			// The build's commit is in the tag, so a swap invalidates every file.
			const etag = `"${live.sha.slice(0, 12)}-${st.size}-${Math.floor(st.mtimeMs)}"`;
			const headers = {
				...HEADERS,
				'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
				'Cache-Control': 'no-cache',
				ETag: etag
			};
			if (req.headers['if-none-match'] === etag) {
				res.writeHead(304, headers).end();
				return;
			}
			res.writeHead(200, { ...headers, 'Content-Length': st.size });
			if (req.method === 'HEAD') {
				res.end();
				return;
			}
			const stream = fs.createReadStream(file);
			stream.on('error', () => res.destroy());
			stream.pipe(res);
		});
	});
}

// ---------------------------------------------------------------------------
// The watcher: git, npm, the build, the swap.

const GIT_ENV = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' };

/**
 * @param {string[]} args
 * @param {string} cwd
 */
function git(args, cwd) {
	const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: GIT_ENV, shell: false });
	return {
		ok: r.status === 0,
		out: (r.stdout ?? '').trim(),
		err: (r.stderr ?? r.error?.message ?? '').trim()
	};
}

/**
 * Runs npm in `cwd`, its output appended to the log. Resolves with whether it
 * exited 0 and the output's tail.
 *
 * @param {string[]} args
 * @param {string} cwd
 * @param {(chunk: string) => void} sink
 * @returns {Promise<{ ok: boolean, tail: string }>}
 */
function npm(args, cwd, sink) {
	const win = process.platform === 'win32';
	// npm is a .cmd shim on Windows, spawned only through a shell (see
	// tools/npm-spawn.ts); quote what holds whitespace.
	const quoted = win ? args.map((a) => (/\s/.test(a) ? `"${a}"` : a)) : args;
	return new Promise((resolve) => {
		const child = spawn(win ? `npm ${quoted.join(' ')}` : 'npm', win ? [] : args, {
			cwd,
			env: GIT_ENV,
			shell: win,
			stdio: ['ignore', 'pipe', 'pipe'],
			windowsHide: true
		});
		let tail = '';
		const take = (/** @type {Buffer} */ b) => {
			const s = b.toString();
			sink(s);
			tail = (tail + s).slice(-4000);
		};
		child.stdout.on('data', take);
		child.stderr.on('data', take);
		child.on('error', (e) => resolve({ ok: false, tail: e.message }));
		child.on('close', (code) => resolve({ ok: code === 0, tail }));
	});
}

/** @param {string} file */
function hashFile(file) {
	try {
		return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
	} catch {
		return 'missing';
	}
}

/** @param {string} file @returns {State} */
function readState(file) {
	try {
		return { ...emptyState(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
	} catch {
		return emptyState();
	}
}

/** @param {string} file @param {State} state */
function writeState(file, state) {
	const tmp = `${file}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
	fs.renameSync(tmp, file);
}

function stamp() {
	const d = new Date();
	return d.toISOString().replace('T', ' ').slice(0, 19) + 'Z';
}

/** @param {string[]} argv */
async function main(argv) {
	const opts = parseArgs(argv);
	const list = git(['worktree', 'list', '--porcelain'], ROOT);
	if (!list.ok) throw new Error(`git worktree list failed: ${list.err}`);
	const dir = opts.dir ?? defaultLatestDir(list.out);
	const stateDir = path.join(dir, STATE_DIR);
	const buildsDir = path.join(stateDir, 'builds');
	const stateFile = path.join(stateDir, 'state.json');
	const logFile = path.join(stateDir, 'latest.log');

	let logReady = false;
	const writeLog = (/** @type {string} */ s) => {
		if (!logReady) return;
		try {
			fs.appendFileSync(logFile, s);
		} catch {
			/* a log that cannot be written is not worth stopping for */
		}
	};
	const log = (/** @type {string} */ m) => {
		const line = `[latest ${stamp()}] ${m}`;
		console.log(line);
		writeLog(`${line}\n`);
	};

	// The port first: a second copy must not build anything while refusing.
	const refused = await clearPort(PORT, realPortDeps, log);
	if (refused) throw new Error(refused);

	/** @type {State} */
	let state = emptyState();
	/** @type {{ sha: string, since: string } | null} */
	let building = null;
	let lastPoll = /** @type {string | null} */ (null);
	let lastError = /** @type {string | null} */ (null);

	const server = createServer(() => ({
		live: state.live,
		status: {
			live: state.live && {
				commit: state.live.sha,
				subject: state.live.subject,
				builtAt: state.live.builtAt
			},
			building,
			failed: state.failed,
			lastPoll,
			lastError,
			pollSeconds: opts.interval
		}
	}));
	await listenPinned(server, PORT);

	// The worktree: made once, from origin/main, LFS skipped.
	if (!fs.existsSync(dir)) {
		console.log(`[latest] creating the worktree ${dir}`);
		git(['fetch', '--quiet', 'origin'], ROOT);
		const add = git(['worktree', 'add', '--detach', dir, 'origin/main'], ROOT);
		if (!add.ok) throw new Error(`git worktree add failed: ${add.err}`);
	} else if (!fs.existsSync(path.join(dir, '.git'))) {
		throw new Error(`${dir} exists but is not a git worktree; move it aside`);
	}
	fs.mkdirSync(buildsDir, { recursive: true });
	try {
		if (fs.statSync(logFile).size > 5_000_000) fs.truncateSync(logFile, 0);
	} catch {
		/* no log yet */
	}
	logReady = true;
	state = readState(stateFile);
	if (state.live && !fs.existsSync(path.join(state.live.dir, 'index.html'))) {
		log(`the recorded live build ${state.live.dir} is gone; building afresh`);
		state = { ...state, live: null, previous: null };
	}

	log(`serving on http://localhost:${PORT}/ (pinned)`);
	const lan = lanUrls(os.networkInterfaces());
	if (lan.length) log(`on your phone (same Wi-Fi): ${lan.join('  ')}`);
	else log('no LAN address found; only localhost will reach it');
	log(`worktree ${dir}, polling every ${opts.interval} s; status at ${STATUS_PATH}`);
	if (state.live) log(`live: ${state.live.sha.slice(0, 7)} ${state.live.subject}`);

	const target = () => {
		if (opts.refFile) {
			try {
				const v = fs.readFileSync(opts.refFile, 'utf8').trim();
				if (v) return v;
			} catch {
				/* no file: fall through */
			}
		}
		return opts.ref ?? 'origin/main';
	};

	let lastIdle = '';
	const step = async () => {
		lastPoll = new Date().toISOString();
		const fetched = git(['fetch', '--quiet', 'origin'], dir);
		if (!fetched.ok) {
			lastError = `git fetch failed: ${fetched.err}`;
			log(`${lastError}; keeping ${state.live ? state.live.sha.slice(0, 7) : 'nothing'} live`);
			return;
		}
		const ref = target();
		const rev = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], dir);
		if (!rev.ok || !rev.out) {
			lastError = `cannot resolve ${ref}`;
			log(lastError);
			return;
		}
		lastError = null;
		const sha = rev.out;
		const d = decideHead(sha, state);
		if (d.action === 'idle') {
			const note = `${sha}:${d.reason}`;
			if (note !== lastIdle && d.reason === 'failed')
				log(`${sha.slice(0, 7)} failed to build; waiting for a new head`);
			lastIdle = note;
			return;
		}
		lastIdle = '';
		const subject = git(['log', '-1', '--format=%s', sha], dir).out;
		const short = sha.slice(0, 7);
		const at = new Date().toISOString();
		building = { sha, since: at };
		log(`new head ${short} ${subject}: building`);
		const fail = (/** @type {string} */ reason) => {
			state = afterBuild(state, { ok: false, sha, reason, at });
			writeState(stateFile, state);
			log(
				`build of ${short} FAILED (${reason}); ${state.live ? `${state.live.sha.slice(0, 7)} stays live` : 'nothing live yet'}`
			);
		};
		try {
			const co = git(['checkout', '--quiet', '--force', '--detach', sha], dir);
			if (!co.ok) return fail(`git checkout: ${co.err}`);
			const lock = hashFile(path.join(dir, 'package-lock.json'));
			if (needsInstall(lock, state, fs.existsSync(path.join(dir, 'node_modules')))) {
				log('lockfile changed: npm ci');
				state = { ...state, installedLock: null };
				writeState(stateFile, state);
				const ci = await npm(['ci', '--no-audit', '--no-fund'], dir, writeLog);
				if (!ci.ok) return fail('npm ci failed; see .latest/latest.log');
				state = { ...state, installedLock: lock };
				writeState(stateFile, state);
			}
			const name = `${short}-${at.replace(/[-:.TZ]/g, '').slice(0, 14)}`;
			const out = path.join(buildsDir, name);
			const built = await npm(
				['run', 'build', '--', '--outDir', out, '--emptyOutDir'],
				dir,
				writeLog
			);
			if (!built.ok || !fs.existsSync(path.join(out, 'index.html'))) {
				fs.rmSync(out, { recursive: true, force: true });
				const last = built.tail.replace(/\r/g, '').trim().split('\n').slice(-3).join(' | ');
				return fail(built.ok ? 'no index.html in the output' : `npm run build: ${last}`);
			}
			state = afterBuild(state, {
				ok: true,
				build: { sha, dir: out, subject, builtAt: new Date().toISOString() }
			});
			writeState(stateFile, state);
			log(`LIVE: ${short} ${subject}`);
			for (const n of staleBuilds(fs.readdirSync(buildsDir), state)) {
				try {
					fs.rmSync(path.join(buildsDir, n), { recursive: true, force: true });
				} catch {
					// A file still being served (Windows holds it open); next swap retries.
				}
			}
		} finally {
			building = null;
		}
	};

	let stopping = false;
	const stop = () => {
		stopping = true;
		server.close();
		process.exit(0);
	};
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);

	while (!stopping) {
		try {
			await step();
		} catch (e) {
			lastError = /** @type {Error} */ (e).message;
			log(`poll failed: ${lastError}`);
		}
		await new Promise((r) => setTimeout(r, opts.interval * 1000));
	}
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
	main(process.argv.slice(2)).catch((e) => {
		console.error(`[latest] ${e.message}`);
		process.exit(1);
	});
}
