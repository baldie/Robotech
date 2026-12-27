// The null engine compiles nothing, so every shader is ready there and a scene that can
// never be ready in a browser says it is (#3412). These answer as WebGL does.
import type { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Effect } from '@babylonjs/core/Materials/effect';
import {
	InternalTexture,
	InternalTextureSource
} from '@babylonjs/core/Materials/Textures/internalTexture';
import { vi } from 'vitest';

/**
 * Shaders as a browser compiles them: not ready when first asked for, and never at all if
 * they cannot compile. One told of instance colours but not of instances cannot: it reads
 * `instanceColor`, which only an instanced shader declares. And one such holds the whole
 * scene for good, whatever its mesh wears by then: a scene asks its engine for every shader
 * it ever made (`areAllEffectsReady`), which the null engine skips. Returns the names of the
 * bad ones asked for so far. `vi.restoreAllMocks` undoes it.
 */
export function compileAsWebGL(engine: NullEngine): ReadonlySet<string> {
	// The null engine says it cannot draw instances: every ask there would be a plain one.
	engine.getCaps().instancedArrays = true;
	const refused = new Set<string>();
	const linked = new WeakMap<Effect, boolean>();
	const made = new Set<Effect>();
	const real = Effect.prototype.isReady;
	vi.spyOn(Effect.prototype, 'isReady').mockImplementation(function (this: Effect) {
		made.add(this);
		const words = new Set(this.defines.split(/\s+/));
		if (words.has('INSTANCESCOLOR') && !words.has('INSTANCES')) {
			refused.add(JSON.stringify(this.name));
			return false;
		}
		if (!linked.has(this)) {
			linked.set(this, false);
			setTimeout(() => linked.set(this, true), 0);
		}
		return linked.get(this)! && real.call(this);
	});
	vi.spyOn(engine, 'areAllEffectsReady').mockImplementation(() =>
		[...made].every((effect) => effect.isDisposed || effect.isReady())
	);
	return refused;
}

/** A canvas texture is not ready until its first upload (#3094). The null engine has none of its own. */
export function blankCanvases(engine: NullEngine): void {
	engine.createDynamicTexture = (width, height) => {
		const texture = new InternalTexture(engine, InternalTextureSource.Dynamic);
		Object.assign(texture, { width, height, baseWidth: width, baseHeight: height });
		return texture;
	};
	engine.updateDynamicTexture = (texture) => {
		if (texture) texture.isReady = true;
	};
}
