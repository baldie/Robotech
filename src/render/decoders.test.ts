import { SceneLoaderFlags } from '@babylonjs/core/Loading/sceneLoaderFlags';
import { DracoDecoder } from '@babylonjs/core/Meshes/Compression/dracoDecoder';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { describe, expect, it } from 'vitest';
import { DECODER_BASE, DECODER_URLS, removeCdnDependencies } from './decoders';

/**
 * Captured at import, before any test has run, so the "what Babylon ships"
 * assertions below describe the real defaults rather than something an earlier
 * test left behind. `removeCdnDependencies` replaces these objects instead of
 * mutating them, so holding the references is enough.
 */
const shipped = {
	draco: DracoDecoder.DefaultConfiguration,
	meshopt: MeshoptCompression.Configuration,
	showLoadingScreen: SceneLoaderFlags.ShowLoadingScreen
};

/**
 * The four urls Babylon would fetch as configured right now. Typed with
 * `undefined` included rather than filtered out: the Draco fields are optional,
 * and one of them going missing is a bug this should fail on, not hide.
 */
const configuredDecoderUrls = (): (string | undefined)[] => [
	DracoDecoder.DefaultConfiguration.wasmUrl,
	DracoDecoder.DefaultConfiguration.wasmBinaryUrl,
	DracoDecoder.DefaultConfiguration.fallbackUrl,
	MeshoptCompression.Configuration.decoder.url
];

describe('what @babylonjs/core 9.38.1 ships', () => {
	// The defect, asserted rather than quoted from a changelog. If a Babylon
	// upgrade ever stops defaulting to the CDN, this fails and says so — at which
	// point `removeCdnDependencies` is belt without braces instead of the fix.
	it('fetches both decoders from cdn.babylonjs.com by default', () => {
		for (const url of [
			shipped.draco.wasmUrl,
			shipped.draco.wasmBinaryUrl,
			shipped.draco.fallbackUrl,
			shipped.meshopt.decoder.url
		]) {
			expect(url).toContain('cdn.babylonjs.com');
		}
	});

	it('raises a loading screen during a load by default', () => {
		// Which is the second CDN fetch: DefaultLoadingScreen sources its logo
		// from cdn.babylonjs.com/Assets/ where inline SVG is unavailable.
		expect(shipped.showLoadingScreen).toBe(true);
	});
});

describe('removeCdnDependencies', () => {
	it('points both decoders at this origin and mentions no CDN', () => {
		removeCdnDependencies();

		expect(configuredDecoderUrls()).toEqual([
			'/decoders/draco_wasm_wrapper_gltf.js',
			'/decoders/draco_decoder_gltf.wasm',
			'/decoders/draco_decoder_gltf.js',
			'/decoders/meshopt_decoder.js'
		]);
		for (const url of configuredDecoderUrls()) {
			expect(url).toMatch(new RegExp(`^${DECODER_BASE}/`));
			expect(url).not.toContain('babylonjs.com');
		}
	});

	it('configures meshopt as well as draco, which no shipped slice needs yet', () => {
		// Only `vermillion/rig` requires EXT_meshopt_compression and the game loads
		// `slice`, so this one is configured ahead of the day it is needed rather
		// than after it.
		removeCdnDependencies();
		expect(MeshoptCompression.Configuration.decoder.url).toBe(DECODER_URLS.meshopt.url);
	});

	it('suppresses the loading screen, so its logo is never fetched', () => {
		SceneLoaderFlags.ShowLoadingScreen = true;
		removeCdnDependencies();
		expect(SceneLoaderFlags.ShowLoadingScreen).toBe(false);
	});

	it('leaves numWorkers unset, so Babylon picks its own worker count', () => {
		removeCdnDependencies();
		expect(DracoDecoder.DefaultConfiguration.numWorkers).toBeUndefined();
	});

	it('takes effect even if a decoder was already built from the old configuration', () => {
		// ResetDefault drops the cached instance. Without it, a decoder built
		// before this call keeps decoding against the configuration it captured in
		// its constructor, and `DefaultConfiguration` would read as local while the
		// network told a different story.
		//
		// Both decoders here are built from a stub module and no urls, for two
		// reasons found by running this: `DracoCodec`'s constructor fetches
		// `wasmBinaryUrl` immediately, so a test for the no-CDN fix must not be the
		// thing that calls the CDN — and it resolves urls through
		// `Tools.GetAbsoluteUrl`, which throws in Node because `/decoders/…` needs
		// a document to resolve against. So: build, configure, read what was
		// configured, then put the stub back to build the second one.
		const stub = { numWorkers: 0, jsModule: async () => ({}) };
		DracoDecoder.DefaultConfiguration = { ...stub };
		const stale = DracoDecoder.Default;

		removeCdnDependencies();
		const configured = configuredDecoderUrls();

		DracoDecoder.DefaultConfiguration = { ...stub };
		expect(DracoDecoder.Default).not.toBe(stale);
		expect(configured.every((url) => url?.startsWith(DECODER_BASE))).toBe(true);
	});
});
