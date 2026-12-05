/**
 * `draco3dgltf` ships no type declarations. The pipeline only ever encodes, so
 * this covers the encoder factory and nothing else. Babylon's *decoder* is
 * loaded locally at runtime and is not this module's concern — see the plan's
 * standing ruling against the Draco CDN.
 */
declare module 'draco3dgltf' {
	const draco3d: {
		createEncoderModule(options?: Record<string, unknown>): Promise<unknown>;
	};
	export default draco3d;
}
