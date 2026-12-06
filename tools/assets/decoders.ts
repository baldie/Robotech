/**
 * Serving Babylon's geometry decoders from our own origin instead of its CDN.
 *
 * Babylon defaults both the Draco and the meshopt decoder URL to
 * `cdn.babylonjs.com`. In a browser that appears to work, which is why it needs
 * a ruling rather than a shrug: it makes a page depend on a third party being
 * up, and `CONSTITUTION.md` §7 makes the deployed build working a constraint
 * rather than a preference. `Decisions/0007` records the ruling for both the
 * headless pipeline (`tools/assets/babylon.ts`, solved with `jsModule`) and the
 * browser (this module).
 *
 * **`@babylonjs/core` already ships the exact files the CDN serves**, under
 * `assets/Draco/` and `assets/meshopt/`, so nothing is downloaded, nothing is
 * vendored into the repo by hand, and the files move in step with the Babylon
 * version in `package.json`. Copy them next to the page and point Babylon's two
 * configuration objects at the copies — see `src/compare/viewer.ts`, which also
 * installs a refusal so an unconfigured path fails loudly instead of silently
 * reaching the network.
 *
 * This is the pattern the game itself needs for board card
 * `task-1796451762198-7` ("Game depends on cdn.babylonjs.com to show any
 * mech"): same files, same destination, same two configuration objects.
 */
import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * Where the decoders are served from, relative to the site root. Deliberately
 * outside `public/compare/`: the comparison page is temporary (board card
 * `task-1796470638192-2` deletes it once the rungs are picked) and the game
 * will want these files after it is gone.
 */
export const DECODER_DIR = 'decoders';

/**
 * The files to copy, as specifiers inside `@babylonjs/core`.
 *
 * Draco needs three: the WebAssembly glue (`wasmUrl`), the binary it loads
 * (`wasmBinaryUrl`) and the pure-JavaScript build (`fallbackUrl`) that Babylon
 * falls back to where WebAssembly is unavailable. The licences come too — these
 * are third-party Apache-2.0 and MIT builds, and `CONSTITUTION.md` keeps every
 * credit reachable.
 */
export const DECODER_SOURCES: readonly string[] = [
	'@babylonjs/core/assets/Draco/draco_wasm_wrapper_gltf.js',
	'@babylonjs/core/assets/Draco/draco_decoder_gltf.wasm',
	'@babylonjs/core/assets/Draco/draco_decoder_gltf.js',
	'@babylonjs/core/assets/Draco/draco.license',
	'@babylonjs/core/assets/meshopt/meshopt_decoder.js',
	'@babylonjs/core/assets/meshopt/meshopt.license'
];

/**
 * The URLs a browser page configures Babylon with, given where the decoders are
 * served. Exported as one object so the page and the copy step cannot disagree
 * about a filename.
 */
export function decoderUrls(base = `/${DECODER_DIR}`): {
	draco: { wasmUrl: string; wasmBinaryUrl: string; fallbackUrl: string };
	meshopt: { url: string };
} {
	return {
		draco: {
			wasmUrl: `${base}/draco_wasm_wrapper_gltf.js`,
			wasmBinaryUrl: `${base}/draco_decoder_gltf.wasm`,
			fallbackUrl: `${base}/draco_decoder_gltf.js`
		},
		meshopt: { url: `${base}/meshopt_decoder.js` }
	};
}

/**
 * Copies the decoder files into `dir`, returning the filenames written.
 *
 * `require.resolve` rather than a hand-written path into `node_modules`: if a
 * future Babylon drops or renames one of these, this throws on the spot instead
 * of leaving a page that reaches for a file nobody noticed had gone.
 */
export async function copyBrowserDecoders(dir: string): Promise<string[]> {
	await mkdir(dir, { recursive: true });
	const written: string[] = [];
	for (const specifier of DECODER_SOURCES) {
		const from = require.resolve(specifier);
		const name = basename(from);
		await copyFile(from, join(dir, name));
		written.push(name);
	}
	return written.sort();
}
