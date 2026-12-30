// The budget's page and its files arrive over HTTP/2, as the host serves them (#3905).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, constants } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveH2, type ServedH2 } from './serveH2.ts';

let dir: string;
let served: ServedH2;
beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), 'serve-h2-'));
	mkdirSync(join(dir, 'bundle'));
	writeFileSync(join(dir, 'index.html'), '<!doctype html><title>x</title>');
	writeFileSync(join(dir, 'bundle', 'a.js'), 'export const a = 1;');
	writeFileSync(join(dir, 'bundle', 'b.ogg'), Buffer.from([1, 2, 3]));
	served = await serveH2(dir);
});
afterAll(async () => {
	await served.close();
	rmSync(dir, { recursive: true, force: true });
});

/** GET each path on one connection; the protocol the connection agreed on, and what came back. */
async function get(paths: string[], headers: Record<string, string> = {}) {
	const session = connect(served.url.replace(/^http:/, 'https:'), { rejectUnauthorized: false });
	session.on('error', () => {});
	try {
		const out = await Promise.all(
			paths.map(
				(path) =>
					new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>(
						(ok, bad) => {
							const req = session.request({
								[constants.HTTP2_HEADER_PATH]: path,
								'accept-encoding': 'gzip',
								...headers
							});
							const chunks: Buffer[] = [];
							let head: Record<string, unknown> = {};
							req.on('response', (h) => (head = h));
							req.on('data', (c: Buffer) => chunks.push(c));
							req.on('end', () =>
								ok({
									status: Number(head[':status']),
									headers: head,
									body: Buffer.concat(chunks)
								})
							);
							req.on('error', bad);
							req.end();
						}
					)
			)
		);
		return { alpn: session.alpnProtocol, out };
	} finally {
		session.close();
	}
}

describe('the budget server (#3905)', () => {
	it('is HTTPS, speaks h2, and hands Chromium the key to trust', async () => {
		expect(served.url).toMatch(/^https:\/\/localhost:\d+\/$/);
		expect(served.spki).toMatch(/^[A-Za-z0-9+/]{43}=$/);
		const { alpn } = await get(['/']);
		expect(alpn).toBe('h2');
	});

	it('sends the page and its files multiplexed on one connection, text gzipped', async () => {
		const before = served.state.full;
		const { out } = await get(['/', '/bundle/a.js', '/bundle/b.ogg', '/missing.js']);
		expect(out.map((o) => o.status)).toEqual([200, 200, 200, 404]);
		expect(out[0]!.headers['content-encoding']).toBe('gzip');
		expect(gunzipSync(out[1]!.body).toString()).toBe('export const a = 1;');
		expect(out[2]!.headers['content-encoding']).toBeUndefined();
		expect([...out[2]!.body]).toEqual([1, 2, 3]);
		expect(served.state.full - before).toBe(3);
	});

	it('answers a matching etag with a 304, as the return visit counts them', async () => {
		const first = await get(['/bundle/a.js']);
		const etag = String(first.out[0]!.headers['etag']);
		const again = await get(['/bundle/a.js'], { 'if-none-match': etag });
		expect(again.out[0]!.status).toBe(304);
		expect(served.state.checked).toBe(1);
	});
});
