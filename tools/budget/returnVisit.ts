// The return visit (#3257): how long the second start takes, and what the
// browser kept from the first. `npm run budget` turns the cache off, so it only
// ever sees a first visit; this keeps one browser profile between visits and
// closes the browser fully in between.
//
//   npm run budget:return -- --url https://…              (a live site, as it is)
//   npm run budget:return -- [--dist dist] [--before old-dist] [--keep none|bundle|all]
//   options: --profile pc|budget|phone  --gpu (a window on the real graphics card)
//            --no-draw (skip the drawing itself: a software renderer's is no player's)
//            --free (no network or CPU slowdown)  --visits 3  --json out.json  --cpu-profile name
//
// `--before` serves an older build for the first visits, then the new one: the
// first visit after a release. `--keep` picks the local server's headers: `none`
// revalidates everything (Vercel's documented default), `bundle` keeps the
// hashed /bundle/ files, `all` keeps every file but the page.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createSecureServer, type Http2SecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, type BrowserContextOptions } from 'playwright';
import { CHROMIUM_ARGS, chromiumPath } from '../release/chromium.ts';
import { DESKTOP, PHONE } from '../release/devices.ts';
import { PROFILE } from './budget.ts';
import { slowdownFor, timeCpu } from './cpu.ts';

const argv = process.argv.slice(2);
const arg = (name: string) => {
	const i = argv.indexOf(`--${name}`);
	return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name: string) => argv.includes(`--${name}`);

type Keep = 'none' | 'bundle' | 'all';
const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.gltf': 'model/gltf+json',
	'.wasm': 'application/wasm',
	'.webp': 'image/webp',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.ogg': 'audio/ogg',
	'.m4a': 'audio/mp4',
	'.woff2': 'font/woff2'
};
const TEXT = new Set(['.html', '.js', '.css', '.json', '.gltf', '.wasm']);

/** HTTP/2 as the host speaks it: over HTTP/1.1's six connections, hundreds of checks would queue. */
async function serve(first: string, keep: Keep, work: string) {
	const [key, cert] = [join(work, 'key.pem'), join(work, 'cert.pem')];
	execFileSync(
		'openssl',
		`req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -keyout ${key} -out ${cert}`.split(
			' '
		),
		{ stdio: 'ignore' }
	);
	const spki = createHash('sha256')
		.update(
			execFileSync('openssl', ['pkey', '-pubout', '-outform', 'DER', '-in', key], {
				stdio: ['ignore', 'pipe', 'ignore']
			})
		)
		.digest('base64');
	const state = { root: resolve(first), full: 0, checked: 0 };
	const files = new Map<string, { body: Buffer; etag: string; gzip: boolean }>();
	const server: Http2SecureServer = createSecureServer({
		key: readFileSync(key),
		cert: readFileSync(cert)
	});
	server.on('request', (req, res) => {
		const path = decodeURIComponent(new URL(req.url, 'https://x').pathname);
		let file = normalize(join(state.root, path));
		try {
			if (file !== state.root && !file.startsWith(state.root + sep)) throw new Error('outside');
			if (statSync(file).isDirectory()) file = join(file, 'index.html');
			const ext = extname(file);
			let f = files.get(file);
			if (!f) {
				const raw = readFileSync(file);
				const gzip = TEXT.has(ext);
				f = {
					body: gzip ? gzipSync(raw) : raw,
					etag: `"${createHash('md5').update(raw).digest('hex')}"`,
					gzip
				};
				files.set(file, f);
			}
			const kept =
				(keep === 'all' && ext !== '.html') || (keep === 'bundle' && path.startsWith('/bundle/'));
			const headers = {
				'content-type': TYPES[ext] ?? 'application/octet-stream',
				etag: f.etag,
				'cache-control': kept
					? 'public, max-age=31536000, immutable'
					: 'public, max-age=0, must-revalidate'
			};
			if (req.headers['if-none-match'] === f.etag) {
				state.checked++;
				res.writeHead(304, headers);
				res.end();
				return;
			}
			state.full++;
			res.writeHead(200, {
				...headers,
				...(f.gzip && { 'content-encoding': 'gzip' }),
				'content-length': f.body.length
			});
			res.end(f.body);
		} catch {
			res.writeHead(404);
			res.end();
		}
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;
	return { url: `https://localhost:${port}/`, spki, state, close: () => server.close() };
}

/**
 * In the page before its scripts. Two moments, ms from the start of the page
 * load: `fly`, the budget's (the loading line gone, the launch press armed), and
 * `play`, the biome card gone after a launch pressed at once. And each shader
 * program's build: `spans` from linkProgram until its status first reads done,
 * `blocked` the main thread's own time inside the calls that build or wait.
 */
const PAGE_SCRIPT = `((noDraw) => {
	performance.setResourceTimingBufferSize(10000);
	const v = (window.__visit = { fly: 0, play: 0, ready: '', blocked: [], spans: [] });
	const P = WebGL2RenderingContext.prototype;
	const open = new Map();
	const wrap = (name, after) => {
		const real = P[name];
		P[name] = function (...a) {
			const from = performance.now();
			const out = real.apply(this, a);
			const to = performance.now();
			if (!v.play && to > from) v.blocked.push([from, to]);
			if (!v.play && after) after(a, out, from, to);
			return out;
		};
	};
	for (const name of ['compileShader', 'getShaderParameter', 'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex']) wrap(name);
	wrap('linkProgram', (a, out, from) => open.set(a[0], from));
	wrap('getProgramParameter', (a, out, from, to) => {
		if ((a[1] !== 0x91b1 && a[1] !== 0x8b82) || !out || !open.has(a[0])) return;
		v.spans.push([open.get(a[0]), to]);
		open.delete(a[0]);
	});
	if (noDraw) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) P[name] = () => {};
	const t = setInterval(() => {
		if (document.readyState === 'loading') return;
		if (!v.fly && !document.getElementById('loading')) v.fly = performance.now();
		const ready = document.body.dataset.biomeReady;
		const up = !document.getElementById('biome-card').hidden;
		v.card = v.card || up;
		if (v.card && !up && ready) {
			v.play = performance.now();
			v.ready = ready;
			for (const from of open.values()) v.spans.push([from, v.play]);
			clearInterval(t);
		}
	}, 10);
})(__NO_DRAW__);`;

/** One file taking this long was held by Chrome's emulated line, not by its size (10 MB in all). */
const STALL_MS = 70_000;

/** Total length of the union of spans, ms. */
function union(spans: readonly (readonly number[])[]): number {
	let end = 0;
	let sum = 0;
	for (const [from, to] of [...spans].sort((a, b) => a[0]! - b[0]!)) {
		if (to! > end) {
			sum += to! - Math.max(from!, end);
			end = to!;
		}
	}
	return sum;
}

interface PageRead {
	fly: number;
	play: number;
	ready: string;
	blocked: number[][];
	spans: number[][];
	files: { path: string; sent: number; body: number; from: number; to: number }[];
}

const profile = arg('profile') ?? 'pc';
const free = has('free');
const gpu = has('gpu');
const work = mkdtempSync(join(tmpdir(), 'return-visit-'));
const live = arg('url');
const keep = (arg('keep') ?? 'none') as Keep;
const before = arg('before');
const dist = arg('dist') ?? 'dist';
const served = live ? null : await serve(before ?? dist, keep, work);
const url = live ?? served!.url;

const device: BrowserContextOptions =
	profile === 'phone'
		? PHONE
		: profile === 'budget'
			? { viewport: { width: 412, height: 915 } }
			: DESKTOP;
/** pc: a home line. phone: WebPageTest's "4G". budget: the first-play budget's Fast 3G. */
const LINES: Record<
	string,
	{ latency: number; downloadThroughput: number; uploadThroughput: number }
> = {
	pc: { latency: 20, downloadThroughput: 50e6 / 8, uploadThroughput: 10e6 / 8 },
	phone: { latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 9e6 / 8 },
	budget: PROFILE
};
const line = LINES[profile];
if (!line) throw new Error(`--profile wants ${Object.keys(LINES).join(', ')}, got "${profile}"`);

function launch(dir: string) {
	const executablePath = chromiumPath();
	return chromium.launchPersistentContext(join(work, dir), {
		...device,
		headless: !gpu,
		...(executablePath && { executablePath }),
		args: [
			...(gpu ? [] : CHROMIUM_ARGS),
			...(served ? [`--ignore-certificate-errors-spki-list=${served.spki}`] : [])
		]
	});
}

let slowdown = 1;
if (!free && profile !== 'pc') {
	const timing = await launch('timing');
	slowdown = slowdownFor(await timeCpu(await timing.newPage()));
	await timing.close();
}

async function visit(name: string) {
	const context = await launch('player');
	try {
		await context.addInitScript(PAGE_SCRIPT.replace('__NO_DRAW__', String(has('no-draw'))));
		const page = await context.newPage();
		const cdp = await context.newCDPSession(page);
		await cdp.send('Network.enable');
		await cdp.send('Performance.enable');
		if (!free) {
			await cdp.send('Network.emulateNetworkConditions', {
				offline: false,
				latency: line!.latency,
				downloadThroughput: line!.downloadThroughput,
				uploadThroughput: line!.uploadThroughput
			});
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
		}
		const [full, checked] = [served?.state.full ?? 0, served?.state.checked ?? 0];
		const cpu = arg('cpu-profile');
		if (cpu) await cdp.send('Profiler.enable').then(() => cdp.send('Profiler.start'));
		await page.goto(url, { waitUntil: 'commit', timeout: 240_000 });
		await page.waitForFunction('window.__visit && window.__visit.fly > 0', undefined, {
			timeout: 240_000,
			polling: 50
		});
		const { metrics: atFly } = await cdp.send('Performance.getMetrics');
		// The title can still be wiring its keys: press until it gives way.
		for (let i = 0; i < 200; i++) {
			await page.keyboard.press('Space');
			if (await page.evaluate("document.body.dataset.intro !== 'title'")) break;
			await page.waitForTimeout(50);
		}
		await page.waitForFunction('window.__visit.play > 0', undefined, {
			timeout: 240_000,
			polling: 50
		});
		if (cpu)
			writeFileSync(
				`${cpu}-${out.length + 1}.cpuprofile`,
				JSON.stringify((await cdp.send('Profiler.stop')).profile)
			);
		const { metrics } = await cdp.send('Performance.getMetrics');
		const busy = (m: typeof metrics) =>
			(m.find((x) => x.name === 'TaskDuration')?.value ?? 0) * 1000;
		const read = await page.evaluate<PageRead>(`(() => {
			const v = window.__visit;
			const files = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
				.filter((e) => e.name.startsWith(location.origin) && e.startTime < v.play)
				.map((e) => ({ path: new URL(e.name).pathname, sent: e.transferSize, body: e.encodedBodySize, from: e.startTime, to: Math.min(e.responseEnd || v.play, v.play) }));
			return { ...v, files };
		})()`);
		// transferSize: 0 never left the device; a 304 is Chrome's flat 300 for headers.
		const asked = read.files.filter((f) => f.sent > 0);
		const down = asked.filter((f) => f.sent > 300);
		const s = (ms: number) => Math.round(ms / 10) / 100;
		const upTo = (at: number, spans: number[][]) =>
			s(union(spans.filter((x) => x[0]! < at).map((x) => [x[0]!, Math.min(x[1]!, at)])));
		const wire = asked.map((f) => [f.from, f.to]);
		const row = {
			visit: name,
			flyS: s(read.fly),
			playS: s(read.play),
			ready: read.ready,
			// Chrome's emulated line sometimes sits on files the server sent at once: discard the visit.
			stalled: !free && asked.some((f) => f.to - f.from > STALL_MS),
			files: read.files.length,
			down: down.length,
			checked: asked.length - down.length,
			kept: read.files.length - asked.length,
			MB: Math.round(asked.reduce((n, f) => n + f.sent, 0) / 10_000) / 100,
			netFly: upTo(read.fly, wire),
			busyFly: s(busy(atFly)),
			busyPlay: s(busy(metrics)),
			programs: read.spans.length,
			shaderFly: upTo(read.fly, read.spans),
			shaderPlay: upTo(read.play, read.spans),
			blockedPlay: upTo(read.play, read.blocked),
			...(served && { server: `${served.state.full - full}+${served.state.checked - checked}` })
		};
		// Let the cache and the compiled-code cache reach the disk, as a player's would.
		await page.waitForTimeout(2500);
		return { row, down: down.map((f) => ({ path: f.path, sent: f.sent, from: f.from, to: f.to })) };
	} finally {
		await context.close();
	}
}

const out = [];
try {
	const visits = Number(arg('visits') ?? (before ? 2 : 3));
	for (let i = 1; i <= visits; i++) out.push(await visit(`visit ${i}`));
	if (before && served) {
		served.state.root = resolve(dist);
		out.push(await visit('after release'));
		out.push(await visit('and again'));
	}
} finally {
	served?.close();
	rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const setup = {
	noDraw: has('no-draw'),
	url: live ?? 'local',
	keep: live ? 'live' : keep,
	profile,
	free,
	gpu,
	slowdown
};
console.log(JSON.stringify(setup));
console.table(out.map((o) => o.row));
const json = arg('json');
if (json) writeFileSync(json, JSON.stringify({ setup, out }, null, '\t') + '\n');
