// Steps a page's early frames without drawing them (#2593). Under SwiftShader
// the pixels are most of a frame's cost, and a check that reads the scene (the
// shadow audit) needs none of them. Only the GL calls that fill pixels become
// no-ops, below Babylon: the game's own frame runs whole, so its observers,
// culling, streaming, shader compiles and shadow maps' render lists are what
// they are in a drawn frame. The game has no switch for it.

/** The WebGL calls that fill pixels, and only those: no state, upload, compile or query. */
export const FILL_CALLS = [
	'drawArrays',
	'drawArraysInstanced',
	'drawElements',
	'drawElementsInstanced',
	'drawRangeElements',
	'clear',
	'clearBufferfv',
	'clearBufferiv',
	'clearBufferuiv',
	'clearBufferfi',
	'blitFramebuffer'
] as const;

/** An init script: the page fills no pixel until it renders frame `frame`, then draws as ever. */
export function undrawnUntil(frame: number): string {
	return `(() => {
	const gl = globalThis.WebGL2RenderingContext?.prototype;
	if (!gl) return;
	for (const name of ${JSON.stringify(FILL_CALLS)}) {
		const fill = gl[name];
		gl[name] = function (...args) {
			// __robotechFrames counts the frames finished: during frame N it is N - 1.
			if ((globalThis.__robotechFrames ?? 0) >= ${frame - 1}) return fill.apply(this, args);
		};
	}
})()`;
}
