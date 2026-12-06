/**
 * `draco3dgltf` ships no type declarations. The pipeline encodes with it, and
 * the Babylon load check hands its *decoder* factory straight to Babylon as
 * `IDracoCodecConfiguration.jsModule` — the emscripten factory itself, not a
 * built module — which is how the decoder is obtained from `node_modules`
 * rather than from the Draco CDN. See `babylon.ts` and the plan's standing
 * ruling against that CDN.
 */
declare module 'draco3dgltf' {
	const draco3d: {
		createEncoderModule(options?: Record<string, unknown>): Promise<unknown>;
		createDecoderModule(options?: Record<string, unknown>): Promise<unknown>;
	};
	export default draco3d;
}
