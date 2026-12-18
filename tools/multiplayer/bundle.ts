/**
 * The relay as one file (#1586, spec section 9): `src/server/main.ts` and
 * everything it imports (core/net, `ws`) bundled into `relay.mjs`, which needs
 * nothing but Node. The Dockerfile's build stage runs this; its run stage holds
 * that one file and no node_modules, so the image Cloud Run pulls on a cold
 * start stays small.
 *
 * `npm run relay:bundle` writes `dist-relay/relay.mjs`; `node dist-relay/relay.mjs`
 * runs it as `npm run mp:server` does.
 */
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

export const RELAY_FILE = 'relay.mjs';
export const RELAY_ENTRY = 'src/server/main.ts';
const ROOT = resolve(import.meta.dirname, '..', '..');

export interface RelayBundle {
	/** The bundled file. */
	readonly file: string;
	/** Every module it was built from, absolute. */
	readonly inputs: readonly string[];
}

/** Optional native speed-ups `ws` tries to load and runs without (it catches the miss). */
const OPTIONAL = ['bufferutil', 'utf-8-validate'];

export async function bundleRelay(outDir: string): Promise<RelayBundle> {
	const result = await build({
		configFile: false,
		root: ROOT,
		publicDir: false,
		logLevel: 'warn',
		build: {
			ssr: RELAY_ENTRY,
			outDir,
			emptyOutDir: true,
			target: 'node22',
			minify: false,
			copyPublicDir: false,
			rollupOptions: {
				external: OPTIONAL,
				output: { format: 'es', entryFileNames: RELAY_FILE, codeSplitting: false }
			}
		},
		ssr: { target: 'node', noExternal: true }
	});
	const outputs = (Array.isArray(result) ? result : [result]) as {
		output: { type: string; fileName: string; moduleIds?: string[] }[];
	}[];
	const chunk = outputs
		.flatMap((r) => r.output)
		.find((o) => o.type === 'chunk' && o.fileName === RELAY_FILE);
	if (!chunk) throw new Error(`bundleRelay: no ${RELAY_FILE} in the build`);
	return { file: join(outDir, RELAY_FILE), inputs: chunk.moduleIds ?? [] };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const out = resolve(process.argv[2] ?? join(ROOT, 'dist-relay'));
	const { file, inputs } = await bundleRelay(out);
	console.log(`Relay bundled: ${file} (${inputs.length} modules)`);
}
