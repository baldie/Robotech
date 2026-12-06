// A throwaway static server for a built `dist/`, on a port the OS picks. The
// dev and preview ports are pinned and shared (CLAUDE.md), so the visual check
// never touches them.
import { createReadStream, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.mjs': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.gltf': 'model/gltf+json',
	'.glb': 'model/gltf-binary',
	'.bin': 'application/octet-stream',
	'.wasm': 'application/wasm',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.webp': 'image/webp',
	'.ktx2': 'image/ktx2',
	'.ogg': 'audio/ogg',
	'.mp3': 'audio/mpeg',
	'.m4a': 'audio/mp4',
	'.txt': 'text/plain; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8'
};

export interface Served {
	url: string;
	close(): Promise<void>;
}

export async function serveDir(dir: string): Promise<Served> {
	const root = resolve(dir);
	const server: Server = createServer((req, res) => {
		const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
		let file = normalize(join(root, path));
		if (file !== root && !file.startsWith(root + sep)) {
			res.writeHead(403).end();
			return;
		}
		try {
			if (statSync(file).isDirectory()) file = join(file, 'index.html');
			const size = statSync(file).size;
			res.writeHead(200, {
				'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
				'content-length': size
			});
			createReadStream(file).pipe(res);
		} catch {
			res.writeHead(404).end();
		}
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;
	return {
		url: `http://127.0.0.1:${port}/`,
		close: () =>
			new Promise<void>((ok) => {
				server.closeAllConnections();
				server.close(() => ok());
			})
	};
}
