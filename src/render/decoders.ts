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
 *    its own merits: on the (since deleted) comparison page the default overlay
 *    read as a large translucent shape sitting on the model, indistinguishable
 *    from a broken asset.
 *
 * The files themselves are already served from `public/decoders/`, copied out
 * of the installed `@babylonjs/core` by `tools/assets/decoders.ts` — the exact
 * bytes the CDN serves, so this is a path change and not a substitution. See
 * `Decisions/0007` (Ruling 2). `npm run assets` refreshes the copies on every run and `assets:verify` fails
 * if they drift from what is committed.
 *
 * **Two more CDN defaults exist and are not covered here**, because nothing in
 * the game reaches them: `KhronosTextureContainer2`'s `jsDecoderModule`
 * (`cdn.babylonjs.com/babylon.ktx2Decoder.js`) and `BasisToolsOptions`'
 * transcoder pair, both built from `Tools._DefaultCdnUrl`. Every committed
 * texture is `.webp`, so neither decoder is ever asked for. The day textures go
 * KTX2 this module needs a third entry — `Tools.ScriptBaseUrl` is the broad
 * lever, since `GetBabylonScriptURL` rewrites any URL starting with that default
 * host, but it preserves the path, so the files would have to be served at
 * Babylon's own paths. Recorded on the board card rather than solved blind.
 *
 * **Why the URLs are spelled out here** rather than imported from
 * `tools/assets/decoders.ts`: `src/` must not reach into `tools/`, which is a
 * build-time module (it imports `node:fs`). `decoderUrls()` there and
 * `DECODER_URLS` here are two statements of the same four filenames, so
 * `tools/assets/committed-output.test.ts` asserts they agree and that every one
 * of them exists under `public/decoders/`.
 *
 * **Not copied from the deleted comparison page** (#13): its
 * `Tools.ScriptPreprocessUrl` guard, which *throws* on any script URL outside
 * the decoder directory. That is right for a review page where a dead cell is the loud, correct outcome,
 * and wrong for the game, where it would turn a Babylon version that reaches
 * for an unconfigured helper into a run that cannot start. Adapt, do not copy.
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
 * The hero and SDF-1 slices need Draco, and only the rig needs meshopt — meshopt is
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
 * **Precondition: call this before the first load.** Four assignments, so
 * calling it again costs nothing and changes nothing — but neither decoder can
 * be re-pointed once its cached default exists. `DracoCodec`'s constructor
 * resolves `wasmBinaryUrl` and starts fetching it, and `MeshoptCompression`'s
 * calls `Tools.LoadBabylonScriptAsync(decoder.url)` outright; both capture the
 * configuration they were built with. `DracoDecoder.ResetDefault` would drop
 * Draco's instance, but it is not used here: meshopt has no equivalent (its
 * `_Default` is private with no reset), so the precondition holds either way,
 * and `ResetDefault(true)` would additionally orphan the old decoder's worker
 * pool and its `URL.createObjectURL` blob rather than dispose them. Stating the
 * precondition is honest; half-resetting would not be.
 *
 * `numWorkers` is deliberately absent from the configuration we install —
 * `DracoCodec` falls back to its own default (`?? _GetDefaultNumWorkers()`), so
 * decoding stays on worker threads.
 */
export function removeCdnDependencies(): void {
	DracoDecoder.DefaultConfiguration = { ...DECODER_URLS.draco };
	MeshoptCompression.Configuration = { decoder: { ...DECODER_URLS.meshopt } };
	SceneLoaderFlags.ShowLoadingScreen = false;
}
