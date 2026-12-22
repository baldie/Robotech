// Steps a page's frames without drawing them (#2593). Under SwiftShader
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

/** An init script: the page never fills a pixel, so the renderer has no backlog to wait out. */
export const UNDRAWN = `(() => {
	const gl = globalThis.WebGL2RenderingContext?.prototype;
	if (!gl) return;
	for (const name of ${JSON.stringify(FILL_CALLS)}) gl[name] = () => {};
})()`;
