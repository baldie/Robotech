// The one HTTP/2 server of the budget tools (#3905): `npm run budget` and
// `npm run budget:return` both serve `dist/` the way our host does. Over
// HTTP/1.1's six connections a few hundred small files queue, so the check
// measured file count more than a player's visit.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createSecureServer, type Http2SecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

/** `none` revalidates everything (Vercel's default), `bundle` keeps /bundle/, `all` keeps all but the page. */
export type Keep = 'none' | 'bundle' | 'all';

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

export interface ServedH2 {
	url: string;
	/** For Chromium's --ignore-certificate-errors-spki-list. */
	spki: string;
	/** `root` may be pointed at another build between visits. */
	state: { root: string; full: number; checked: number };
	close(): Promise<void>;
}

export async function serveH2(dir: string, keep: Keep = 'none'): Promise<ServedH2> {
	const work = mkdtempSync(join(tmpdir(), 'serve-h2-'));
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
	const state = { root: resolve(dir), full: 0, checked: 0 };
	const files = new Map<string, { body: Buffer; etag: string; gzip: boolean }>();
	const server: Http2SecureServer = createSecureServer({
		key: readFileSync(key),
		cert: readFileSync(cert)
	});
	rmSync(work, { recursive: true, force: true });
	const sessions = new Set<{ destroy(): void }>();
	server.on('session', (x) => {
		sessions.add(x);
		x.on('close', () => sessions.delete(x));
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
	return {
		url: `https://localhost:${port}/`,
		spki,
		state,
		close: () =>
			new Promise<void>((ok) => {
				for (const x of sessions) x.destroy();
				server.close(() => ok());
			})
	};
}
