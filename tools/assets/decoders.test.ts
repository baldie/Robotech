import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { copyBrowserDecoders, DECODER_DIR, DECODER_SOURCES, decoderUrls } from './decoders';

const require = createRequire(import.meta.url);

const made: string[] = [];
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

async function outDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'decoders-'));
	made.push(dir);
	return dir;
}

/** Every filename `decoderUrls` tells a browser to fetch. */
const referenced = (base: string): string[] => {
	const urls = decoderUrls(base);
	return [urls.draco.wasmUrl, urls.draco.wasmBinaryUrl, urls.draco.fallbackUrl, urls.meshopt.url];
};

describe('copyBrowserDecoders', () => {
	// This module outlives everything else Task 7 produced: public/compare/ is
	// deleted once David picks rungs, and the board card for the game's CDN
	// dependency points here. DECODER_SOURCES and decoderUrls are two independent
	// lists of the same filenames, so adding to one and not the other is the
	// mistake to catch.
	it('writes exactly the files decoderUrls tells the browser to fetch', async () => {
		const dir = await outDir();
		const written = await copyBrowserDecoders(dir);

		const wanted = referenced(`/${DECODER_DIR}`).map((url) => basename(url));
		expect(wanted).toHaveLength(4);
		for (const name of wanted) {
			expect(written).toContain(name);
			// Present and not a zero-byte stub.
			expect((await stat(join(dir, name))).size).toBeGreaterThan(1024);
		}

		// CC-BY is not the only licence in this repo: these are third-party
		// Apache-2.0 and MIT builds, and their credit travels with them.
		expect(written).toContain('draco.license');
		expect(written).toContain('meshopt.license');

		// And nothing else. A file copied but never referenced is either dead
		// weight or a URL somebody forgot to add.
		expect([...written].sort()).toEqual([...wanted, 'draco.license', 'meshopt.license'].sort());
	});

	it('copies the bytes @babylonjs/core ships, not a rewrite of them', async () => {
		const dir = await outDir();
		await copyBrowserDecoders(dir);
		for (const specifier of DECODER_SOURCES) {
			const from = require.resolve(specifier);
			const name = basename(from);
			expect(await readFile(join(dir, name))).toEqual(await readFile(from));
		}
	});

	it('is repeatable, so a rerun is never drift', async () => {
		const dir = await outDir();
		const first = await copyBrowserDecoders(dir);
		const before = await readFile(join(dir, 'meshopt_decoder.js'));
		const second = await copyBrowserDecoders(dir);
		expect(second).toEqual(first);
		expect(await readFile(join(dir, 'meshopt_decoder.js'))).toEqual(before);
	});
});

describe('decoderUrls', () => {
	it('hangs every url off the base it is given', () => {
		for (const url of referenced('/somewhere-else')) {
			expect(url.startsWith('/somewhere-else/')).toBe(true);
		}
		// The page's refusal guard is a prefix match on this base, so a url that
		// escaped it would be refused rather than fetched — but it would also stop
		// the decoder working, so the shape is pinned here too.
		expect(referenced('/d')).toEqual([
			'/d/draco_wasm_wrapper_gltf.js',
			'/d/draco_decoder_gltf.wasm',
			'/d/draco_decoder_gltf.js',
			'/d/meshopt_decoder.js'
		]);
	});

	it('defaults to the directory the copy step writes to', () => {
		for (const url of referenced(`/${DECODER_DIR}`)) {
			expect(url.startsWith(`/${DECODER_DIR}/`)).toBe(true);
		}
		expect(decoderUrls().draco.wasmBinaryUrl).toBe(`/${DECODER_DIR}/draco_decoder_gltf.wasm`);
	});
});
