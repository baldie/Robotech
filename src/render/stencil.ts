import type { Scene } from '@babylonjs/core/scene';

/**
 * Whether the drawing buffer really has a stencil. `isStencilEnable` only
 * echoes what the engine asked for (yes, by default), so the context's own
 * attributes decide; an engine with no context (NullEngine) falls back to it.
 * The breach (#195) and the reticle (#983) both draw through it.
 */
export function hasStencil(scene: Scene): boolean {
	const engine = scene.getEngine();
	const gl = (engine as unknown as { _gl?: WebGLRenderingContext | null })._gl;
	const attributes = gl?.getContextAttributes?.();
	return attributes ? attributes.stencil === true : engine.isStencilEnable;
}
