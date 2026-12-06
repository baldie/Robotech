/**
 * Everything the game fetches before a mech appears comes from this origin.
 *
 * Board card `task-1796451762198-7`. Two separate fetches of
 * `cdn.babylonjs.com`, both on the critical path to showing anything at all:
 *
 *  - **Geometry decoders.** `vermillion/slice` — the hero, and what the game
 *    loads — marks `KHR_draco_mesh_compression` as *required*, and
 *    `vermillion/rig` marks `EXT_meshopt_compression` the same way. Babylon
 *    defaults both decoder URLs to `https://cdn.babylonjs.com/…`. Verified in
 *    `@babylonjs/core` 9.38.1: `DracoDecoder.DefaultConfiguration` and
 *    `MeshoptCompression.Configuration`. The URLs work today, so this is an
 *    availability dependency on a third party rather than a break — corporate
 *    networks and blockers are the realistic failure, and `CONSTITUTION.md` §4's
 *    bar is a friend clicking a link on an unknown device.
 *  - **The loading screen's logo.** `DefaultLoadingScreen` sources its logo and
 *    spinner from `cdn.babylonjs.com/Assets/` wherever `window.SVGSVGElement`
 *    is missing, and `appendSceneAsync`/`ImportMeshAsync` raise it unless
 *    `SceneLoaderFlags.ShowLoadingScreen` is off. Off is also the right call on
 *    its own merits: on the comparison page the default overlay read as a large
 *    translucent shape sitting on the model, indistinguishable from a broken
 *    asset.
 *
 * The files themselves are already served from `public/decoders/`, copied out
 * of the installed `@babylonjs/core` by `tools/assets/decoders.ts` — the exact
 * bytes the CDN serves, so this is a path change and not a substitution. See
 * `Decisions/0007` (Ruling 2) and `src/compare/viewer.ts`, which does the same
 * thing for the comparison page.
 *
 * **Why the URLs are spelled out here** rather than imported from
 * `tools/assets/decoders.ts`: `src/` must not reach into `tools/`, which is a
 * build-time module (it imports `node:fs`). `decoderUrls()` there and
 * `DECODER_URLS` here are two statements of the same four filenames, so
 * `tools/assets/committed-output.test.ts` asserts they agree and that every one
 * of them exists under `public/decoders/`.
 *
 * **Not copied from the comparison page:** its `Tools.ScriptPreprocessUrl`
 * guard, which *throws* on any script URL outside the decoder directory. That
 * is right for a review page where a dead cell is the loud, correct outcome,
 * and wrong for the game, where it would turn a Babylon version that reaches
 * for an unconfigured helper into a run that cannot start. Noted on the board
 * card for the comparison page's deletion: adapt, do not copy.
 */
import { SceneLoaderFlags } from '@babylonjs/core/Loading/sceneLoaderFlags';
import { DracoDecoder } from '@babylonjs/core/Meshes/Compression/dracoDecoder';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';

/** Where `tools/assets/decoders.ts` writes the decoders, relative to the site root. */
export const DECODER_BASE = '/decoders';

/**
 * The four files a browser may fetch to decode our models.
 *
 * Draco needs three: the WebAssembly glue, the binary it loads, and the
 * pure-JavaScript build Babylon falls back to where WebAssembly is unavailable.
 * Only the hero slice needs Draco, and only the rig needs meshopt — meshopt is
 * configured anyway, because the alternative is discovering it on the day
 * something loads the rig.
 */
export const DECODER_URLS = {
	draco: {
		wasmUrl: `${DECODER_BASE}/draco_wasm_wrapper_gltf.js`,
		wasmBinaryUrl: `${DECODER_BASE}/draco_decoder_gltf.wasm`,
		fallbackUrl: `${DECODER_BASE}/draco_decoder_gltf.js`
	},
	meshopt: { url: `${DECODER_BASE}/meshopt_decoder.js` }
} as const;

/**
 * Points Babylon at this origin for both decoders and takes the default loading
 * screen out of the picture, so nothing on the path to a visible mech is fetched
 * from `cdn.babylonjs.com`.
 *
 * Call it once, before the first load. Idempotent: `ResetDefault` drops any
 * decoder instance built against the old configuration, so a later call still
 * takes effect rather than being silently ignored by a cached decoder.
 *
 * `numWorkers` is deliberately absent from the configuration we install —
 * `DracoCodec` falls back to its own default (`?? _GetDefaultNumWorkers()`), so
 * decoding stays on worker threads.
 */
export function removeCdnDependencies(): void {
	DracoDecoder.ResetDefault(true);
	DracoDecoder.DefaultConfiguration = { ...DECODER_URLS.draco };
	MeshoptCompression.Configuration = { decoder: { ...DECODER_URLS.meshopt } };
	SceneLoaderFlags.ShowLoadingScreen = false;
}
